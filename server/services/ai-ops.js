// ══════════════════════════════════════════════════════════════
// CE QU'UNE IA CONNECTÉE PEUT FAIRE
//
// Une seule liste d'opérations, servie deux fois : par l'API publique
// (routes/api-v1.js) et par le serveur MCP (routes/mcp.js). Chaque
// opération dit le droit qu'elle demande, ses paramètres (schéma JSON,
// repris tel quel par MCP) et ce qu'elle fait.
//
// Garde-fous, quel que soit le droit donné :
//   · une IA ne supprime pas de personne, de membre, d'indicateur ni de
//     valeur saisie ; elle ne touche ni aux propriétaires ni aux
//     administrateurs ; elle ne lit pas les absences (données RH) ;
//   · elle ne voit et ne modifie que les sites qui lui sont ouverts ;
//   · chaque écriture est journalisée avec l'état avant et après.
// ══════════════════════════════════════════════════════════════
const { FILES } = require('../config/paths');
const store = require('../core/store');
const { journal } = require('../core/journal');
const agents = require('../platform/ai-agents');

const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const SENSIBLE = 'Action réservée à une personne : une IA connectée ne peut pas la faire. Demandez à un administrateur de Pear.';
const AI_ROLES = ['manager', 'agent', 'observer'];

// ── Sites et périmètre ──
function sitesVus(agent, cfg) {
  return store.readSites(cfg).filter(s => agents.seesSite(agent, s.code));
}
function exigeSite(agent, code, cfg) {
  const c = String(code || '').toUpperCase();
  if (!store.siteByCode(c, cfg)) throw err(`Site inconnu : ${code || '(vide)'}. Sites : ${store.siteCodes(cfg).join(', ') || 'aucun'}.`, 400);
  if (!agents.seesSite(agent, c)) throw err(`Cette IA n'a pas accès au site ${c}.`, 403);
  return c;
}

// ── Équipes (rotations par site : cfg.rota_config.sites[].teams) ──
function rotaSites(cfg) {
  const rc = cfg.rota_config && typeof cfg.rota_config === 'object' ? cfg.rota_config : { sites: [] };
  if (!Array.isArray(rc.sites)) rc.sites = [];
  return rc;
}
function siteDeRota(rs, team, cfg) {
  const codes = store.siteCodes(cfg);
  const cands = [team && team.tracker, rs.site, rs.id, rs.name].map(x => String(x || '').toUpperCase());
  return cands.find(c => codes.includes(c)) || '';
}
function equipes(cfg) {
  const out = [];
  for (const rs of rotaSites(cfg).sites) for (const t of rs.teams || []) {
    out.push({ id: t.id, name: t.name, site: siteDeRota(rs, t, cfg), members: (t.members || []).filter(Boolean) });
  }
  return out;
}
function trouverEquipe(cfg, id) {
  for (const rs of rotaSites(cfg).sites) {
    const t = (rs.teams || []).find(x => x.id === id);
    if (t) return { rs, t };
  }
  return null;
}
function ecrireCfg(mut) {
  return store.withFileLock(FILES.config, () => {
    const cfg = store.readCfg();
    const r = mut(cfg);
    store.writeCfg(cfg);
    return r;
  });
}

// ── Personnes (liste de l'équipe : cfg.fo_list, site : cfg.fo_trackers) ──
function personnes(cfg) {
  const teams = equipes(cfg);
  return (cfg.fo_list || []).filter(Boolean).map(name => ({
    name,
    sites: store.personSiteCodes(name, cfg),
    teams: teams.filter(t => t.members.includes(name)).map(t => ({ id: t.id, name: t.name })),
  }));
}
const voitPersonne = (agent, p) => agents.allSites(agent) || p.sites.some(c => agents.seesSite(agent, c));
function trouverPersonne(cfg, name) {
  const n = norm(name);
  return (cfg.fo_list || []).find(x => norm(x) === n) || null;
}

// ── Comptes ──
function comptesActifs(req) {
  const on = require('../core/tenant').isMultiTenant() || process.env.ACCOUNTS === '1';
  if (!on || !req.tenant) throw err("Les comptes ne sont pas activés sur cette installation : il n'y a pas de membres à gérer.", 409);
  return req.tenant.slug;
}
const publicMember = m => ({ user_id: m.user_id, email: m.email, role: m.role, person_name: m.person_name || null });

// ── Indicateurs ──
function vueIndicateur(m) {
  const { entries, ...def } = m;
  const last = (entries || []).slice(-12);
  return { ...def, recent_entries: last.map(e => ({ date: e.date, value: e.value })), entries_count: (entries || []).length };
}

// ═════════════════════════════ OPÉRATIONS ═════════════════════════════
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const SITE = { type: 'string', description: 'Code du site (ex. LYO). Voir list_sites.' };

const OPS = [
  { name: 'whoami', scope: null, description: "Qui je suis pour Pear : nom de l'IA, droits, sites ouverts, garde-fous.",
    input: S({}),
    run: ({ req, agent }) => ({
      agent: { id: agent.id, name: agent.name }, organisation: req.tenant ? (req.tenant.name || req.tenant.slug) : null,
      scopes: agent.scopes, sites: agent.sites, expires_at: agent.expires_at,
      guardrails: ['Pas de suppression de personnes, membres, indicateurs ni valeurs saisies.',
        'Pas de changement des propriétaires ni des administrateurs.', 'Pas d’accès aux absences (données RH).',
        'Chaque écriture est enregistrée dans le journal de l’organisation.'],
    }) },

  // ── Équipes et personnes ──
  { name: 'list_sites', scope: 'teams:read', description: "Sites de l'organisation ouverts à cette IA.",
    input: S({}), run: ({ agent }) => ({ sites: sitesVus(agent, store.readCfg()) }) },

  { name: 'list_teams', scope: 'teams:read', description: 'Équipes, avec leur site et leurs membres.',
    input: S({ site: SITE }),
    run: ({ agent }, a) => {
      const cfg = store.readCfg();
      let list = equipes(cfg).filter(t => t.site ? agents.seesSite(agent, t.site) : agents.allSites(agent));
      if (a.site) list = list.filter(t => t.site === String(a.site).toUpperCase());
      return { teams: list };
    } },

  { name: 'create_team', scope: 'teams:write', description: "Crée une équipe sur un site, avec ou sans membres (noms de l'équipe, voir list_people).",
    input: S({ site: SITE, name: { type: 'string' }, members: { type: 'array', items: { type: 'string' } } }, ['site', 'name']),
    run: async ({ req, agent }, a) => {
      const name = str(a.name, 60);
      if (name.length < 2) throw err("Nom d'équipe trop court.");
      const team = await ecrireCfg(cfg => {
        const code = exigeSite(agent, a.site, cfg);
        const membres = verifierMembres(cfg, agent, a.members || []);
        const rc = rotaSites(cfg);
        let rs = rc.sites.find(s => siteDeRota(s, null, cfg) === code);
        if (!rs) {
          const site = store.siteByCode(code, cfg);
          rs = { id: code.toLowerCase(), site: code, name: site.name, shifts: [
            { id: 'morning', name: 'Matin', start: '06:00', end: '14:00' },
            { id: 'afternoon', name: 'Après-midi', start: '14:00', end: '22:00' },
            { id: 'night', name: 'Nuit', start: '22:00', end: '06:00' }], teams: [] };
          rc.sites.push(rs);
        }
        rs.teams = rs.teams || [];
        if (rs.teams.some(t => norm(t.name) === norm(name))) throw err(`L'équipe « ${name} » existe déjà sur ce site.`, 409);
        const t = { id: `team-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, tracker: code, members: membres };
        rs.teams.push(t);
        cfg.rota_config = rc;
        return { id: t.id, name: t.name, site: code, members: t.members };
      });
      await journal(req, 'team.created', { id: team.id, name: team.name, site: team.site }, { after: team });
      return { team };
    } },

  { name: 'update_team', scope: 'teams:write', description: "Renomme une équipe, ajoute ou retire des membres (une personne retirée reste dans l'organisation).",
    input: S({ id: { type: 'string' }, name: { type: 'string' }, add_members: { type: 'array', items: { type: 'string' } }, remove_members: { type: 'array', items: { type: 'string' } } }, ['id']),
    run: async ({ req, agent }, a) => {
      let before;
      const team = await ecrireCfg(cfg => {
        const f = trouverEquipe(cfg, a.id);
        if (!f) throw err('Équipe introuvable.', 404);
        const site = siteDeRota(f.rs, f.t, cfg);
        if (site ? !agents.seesSite(agent, site) : !agents.allSites(agent)) throw err("Cette IA n'a pas accès à cette équipe.", 403);
        before = { name: f.t.name, members: [...(f.t.members || [])] };
        if (a.name !== undefined) {
          const n = str(a.name, 60);
          if (n.length < 2) throw err("Nom d'équipe trop court.");
          f.t.name = n;
        }
        const plus = verifierMembres(cfg, agent, a.add_members || []);
        const moins = new Set((a.remove_members || []).map(norm));
        f.t.members = [...new Set([...(f.t.members || []).filter(m => !moins.has(norm(m))), ...plus])];
        return { id: f.t.id, name: f.t.name, site, members: f.t.members };
      });
      await journal(req, 'team.updated', { id: team.id, name: team.name, site: team.site }, { before, after: { name: team.name, members: team.members } });
      return { team };
    } },

  { name: 'delete_team', scope: 'teams:write', description: "Supprime une équipe (le regroupement seulement : ses membres restent dans l'organisation).",
    input: S({ id: { type: 'string' } }, ['id']),
    run: async ({ req, agent }, a) => {
      const gone = await ecrireCfg(cfg => {
        const f = trouverEquipe(cfg, a.id);
        if (!f) throw err('Équipe introuvable.', 404);
        const site = siteDeRota(f.rs, f.t, cfg);
        if (site ? !agents.seesSite(agent, site) : !agents.allSites(agent)) throw err("Cette IA n'a pas accès à cette équipe.", 403);
        f.rs.teams = f.rs.teams.filter(t => t !== f.t);
        return { id: f.t.id, name: f.t.name, site, members: f.t.members || [] };
      });
      await journal(req, 'team.deleted', { id: gone.id, name: gone.name, site: gone.site }, { before: gone });
      return { ok: true };
    } },

  { name: 'list_people', scope: 'teams:read', description: "Personnes de l'équipe, avec leurs sites et leurs équipes.",
    input: S({ site: SITE }),
    run: ({ agent }, a) => {
      const cfg = store.readCfg();
      let list = personnes(cfg).filter(p => voitPersonne(agent, p));
      if (a.site) list = list.filter(p => p.sites.includes(String(a.site).toUpperCase()));
      return { people: list };
    } },

  { name: 'add_person', scope: 'teams:write', description: "Ajoute une personne à l'équipe, sur un site, et éventuellement dans une équipe.",
    input: S({ name: { type: 'string' }, site: SITE, team_id: { type: 'string' } }, ['name', 'site']),
    run: async ({ req, agent }, a) => {
      const name = str(a.name, 80);
      if (name.length < 2 || /[<>"]/.test(name)) throw err('Nom invalide.');
      const p = await ecrireCfg(cfg => {
        const code = exigeSite(agent, a.site, cfg);
        if (trouverPersonne(cfg, name)) throw err(`${name} fait déjà partie de l'équipe.`, 409);
        const pp = require('./parties').lire(cfg).people;
        if (pp.some(x => norm(x.name) === norm(name))) throw err(`${name} existe déjà parmi les parties prenantes.`, 409);
        cfg.fo_list = [...(cfg.fo_list || []), name];
        cfg.fo_trackers = { ...(cfg.fo_trackers || {}), [name]: code };
        if (a.team_id) placerDansEquipe(cfg, agent, name, a.team_id);
        return personnes(cfg).find(x => x.name === name);
      });
      await journal(req, 'person.added', { name: p.name, site: p.sites[0] }, { after: p });
      return { person: p };
    } },

  { name: 'update_person', scope: 'teams:write', description: "Change le site d'une personne, ou la place dans une équipe (la retire alors de ses autres équipes du même site).",
    input: S({ name: { type: 'string' }, site: SITE, team_id: { type: 'string' } }, ['name']),
    run: async ({ req, agent }, a) => {
      let before;
      const p = await ecrireCfg(cfg => {
        const name = trouverPersonne(cfg, a.name);
        if (!name) throw err('Personne introuvable.', 404);
        const cur = personnes(cfg).find(x => x.name === name);
        if (!voitPersonne(agent, cur)) throw err("Cette IA n'a pas accès à cette personne.", 403);
        before = cur;
        if (a.site) {
          const code = exigeSite(agent, a.site, cfg);
          cfg.fo_trackers = { ...(cfg.fo_trackers || {}), [name]: code };
        }
        if (a.team_id) placerDansEquipe(cfg, agent, name, a.team_id);
        return personnes(cfg).find(x => x.name === name);
      });
      await journal(req, 'person.updated', { name: p.name }, { before, after: p });
      return { person: p };
    } },

  // ── Membres (comptes) ──
  { name: 'list_members', scope: 'members:read', description: "Comptes de l'organisation et leur rôle (owner, admin, manager, agent, observer).",
    input: S({}),
    run: async ({ req }) => {
      const slug = comptesActifs(req);
      const { registry } = require('../core/backend');
      const inv = await require('../platform/invites').listInvites(slug);
      return { members: (await registry().listMembers(slug)).map(publicMember),
        pending_invites: inv.map(i => ({ id: i.id, email: i.email, role: i.role, expires_at: i.expires_at })) };
    } },

  { name: 'invite_member', scope: 'members:write', description: 'Invite une personne par email, comme manager, agent (membre) ou observer (lecture seule). Pas d’administrateur ni de propriétaire.',
    input: S({ email: { type: 'string' }, role: { type: 'string', enum: AI_ROLES }, person_name: { type: 'string' }, send_email: { type: 'boolean' } }, ['email', 'role']),
    run: async ({ req }, a) => {
      const slug = comptesActifs(req);
      const accounts = require('../platform/accounts');
      const invites = require('../platform/invites');
      const billing = require('../platform/billing');
      const { registry } = require('../core/backend');
      if (!AI_ROLES.includes(a.role)) throw err(`Rôle refusé pour une IA : ${a.role}. ${SENSIBLE}`, 403);
      const email = accounts.normEmail(a.email);
      if (!accounts.validEmail(email)) throw err('Email invalide.');
      const [t, members, inv] = await Promise.all([registry().getTenant(slug), registry().listMembers(slug), invites.listInvites(slug)]);
      if (members.some(m => accounts.normEmail(m.email) === email)) throw err(`${email} est déjà membre.`, 409);
      if (!inv.some(i => i.email === email)) billing.assertSeat(t || req.tenant, members, inv, a.role);
      const r = await invites.createInvite(slug, { email, role: a.role, person_name: a.person_name, invited_by: `IA · ${req.aiAgent.name}` });
      const link = require('../platform/routes').tenantUrl(req, slug, `/invite?t=${encodeURIComponent(r.token)}`);
      const tt = t || req.tenant;
      const mailed = a.send_email === false ? false : await invites.sendInviteMail({ to: email, orgName: (tt.branding && tt.branding.name) || tt.name || 'Pear', link, role: a.role, by: `IA · ${req.aiAgent.name}` });
      await journal(req, 'invite.sent', { emails: [email], role: a.role });
      return { invite: { id: r.invite.id, email, role: a.role, expires_at: r.invite.expires_at }, link, mailed };
    } },

  { name: 'update_member', scope: 'members:write', description: "Change le rôle (manager, agent, observer) ou le nom affiché d'un membre. Les propriétaires et administrateurs ne sont pas modifiables par une IA.",
    input: S({ user_id: { type: 'string' }, role: { type: 'string', enum: AI_ROLES }, person_name: { type: 'string' } }, ['user_id']),
    run: async ({ req }, a) => {
      const slug = comptesActifs(req);
      const { registry } = require('../core/backend');
      const billing = require('../platform/billing');
      const invites = require('../platform/invites');
      const [t, list, inv] = await Promise.all([registry().getTenant(slug), registry().listMembers(slug), invites.listInvites(slug)]);
      const m = list.find(x => x.user_id === a.user_id);
      if (!m) throw err('Membre inconnu.', 404);
      if (['owner', 'admin'].includes(m.role)) throw err(`Ce membre est ${m.role === 'owner' ? 'propriétaire' : 'administrateur'}. ${SENSIBLE}`, 403);
      const role = a.role || m.role;
      if (!AI_ROLES.includes(role)) throw err(`Rôle refusé pour une IA : ${role}. ${SENSIBLE}`, 403);
      if (!billing.PAID_ROLES.includes(m.role)) billing.assertSeat(t || req.tenant, list, inv, role);
      const after = { ...m, role, person_name: a.person_name !== undefined ? (str(a.person_name, 80) || null) : m.person_name };
      await registry().upsertMember(after);
      require('../platform/bridge').forgetMember(m.user_id, slug);
      await journal(req, 'member.updated', { email: m.email }, { before: publicMember(m), after: publicMember(after) });
      return { member: publicMember(after) };
    } },

  // ── Indicateurs ──
  { name: 'list_metrics', scope: 'metrics:read', description: "Indicateurs métier de l'organisation : définition, cible, source, 12 dernières valeurs.",
    input: S({}),
    run: () => ({ metrics: (require('./home').ensureHome().metrics || []).map(vueIndicateur) }) },

  { name: 'create_metric', scope: 'metrics:write', description: "Crée un indicateur métier. source : saisie (quelqu'un relève le chiffre), formule (a op b entre deux indicateurs) ou pear (calculé par Pear).",
    input: S({
      label: { type: 'string' }, unit: { type: 'string' }, format: { type: 'string', enum: ['number', 'currency', 'percent'] },
      agg: { type: 'string', enum: ['sum', 'avg', 'last'] }, freq: { type: 'string', enum: ['day', 'week', 'month'] },
      target: { type: 'number' }, better: { type: 'string', enum: ['up', 'down'] },
      source: { type: 'string', enum: ['saisie', 'formule', 'pear'] }, saisie_par: { type: 'string', enum: ['admin', 'equipe'] },
      collecte: { type: 'string', description: 'Comment relever le chiffre.' }, pourquoi: { type: 'string' },
      formule: { type: 'object', properties: { a: { type: 'string' }, op: { type: 'string' }, b: { type: 'string' }, facteur: { type: 'number' } } },
      pear: { type: 'string', description: 'Donnée calculée par Pear (source pear).' },
    }, ['label']),
    run: async ({ req }, a) => {
      const m = require('./home').upsertMetric(null, a);
      await journal(req, 'metric.created', { id: m.id, label: m.label }, { after: vueIndicateur(m) });
      return { metric: vueIndicateur(m) };
    } },

  { name: 'update_metric', scope: 'metrics:write', description: "Modifie un indicateur (nom, cible, unité, fréquence, source…). Les valeurs déjà saisies sont gardées.",
    input: S({
      id: { type: 'string' }, label: { type: 'string' }, unit: { type: 'string' }, format: { type: 'string', enum: ['number', 'currency', 'percent'] },
      agg: { type: 'string', enum: ['sum', 'avg', 'last'] }, freq: { type: 'string', enum: ['day', 'week', 'month'] },
      target: { type: ['number', 'null'] }, better: { type: 'string', enum: ['up', 'down'] },
      source: { type: 'string', enum: ['saisie', 'formule', 'pear'] }, saisie_par: { type: 'string', enum: ['admin', 'equipe'] },
      collecte: { type: 'string' }, pourquoi: { type: 'string' },
      formule: { type: 'object', properties: { a: { type: 'string' }, op: { type: 'string' }, b: { type: 'string' }, facteur: { type: 'number' } } },
      pear: { type: 'string' },
    }, ['id']),
    run: async ({ req }, a) => {
      const home = require('./home');
      const prev = home.findMetric(a.id);
      if (!prev) throw err('Indicateur introuvable.', 404);
      const { id, ...body } = a;
      const m = home.upsertMetric(id, body);
      await journal(req, 'metric.updated', { id: m.id, label: m.label }, { before: vueIndicateur(prev), after: vueIndicateur(m) });
      return { metric: vueIndicateur(m) };
    } },

  { name: 'add_metric_entries', scope: 'metrics:write', description: 'Saisit des valeurs pour un indicateur saisi : [{ date: AAAA-MM-JJ, value }]. Une date déjà saisie est remplacée.',
    input: S({ id: { type: 'string' }, entries: { type: 'array', items: { type: 'object', properties: { date: { type: 'string' }, value: { type: 'number' } }, required: ['date', 'value'] } } }, ['id', 'entries']),
    run: async ({ req }, a) => {
      const home = require('./home');
      const prev = home.findMetric(a.id);
      if (!prev) throw err('Indicateur introuvable.', 404);
      const dates = new Set((a.entries || []).map(e => e && e.date));
      const avant = (prev.entries || []).filter(e => dates.has(e.date)).map(e => ({ date: e.date, value: e.value }));
      const r = home.addEntries(a.id, a.entries, `IA · ${req.aiAgent.name}`);
      await journal(req, 'metric.entries', { id: prev.id, label: prev.label, count: r.added },
        { before: avant, after: (a.entries || []).slice(0, 50).map(e => ({ date: e.date, value: e.value })) });
      return r;
    } },

  // ── Modules ──
  { name: 'list_modules', scope: 'modules:read', description: 'Modules de Pear, actifs ou non pour cette organisation, avec leurs dépendances.',
    input: S({}),
    run: ({ req }) => {
      const M = require('../platform/modules');
      const on = M.activeModules(req.tenant);
      return { modules: M.MODULES.map(m => ({ id: m.id, label: m.label, desc: m.desc, active: on.includes(m.id), always: !!m.always, depends: m.depends || [] })) };
    } },

  { name: 'set_module', scope: 'modules:write', description: "Active ou désactive un module. Désactiver masque les écrans du module sans effacer ses données.",
    input: S({ id: { type: 'string' }, active: { type: 'boolean' } }, ['id', 'active']),
    run: async ({ req }, a) => {
      if (!require('../core/tenant').isMultiTenant()) throw err('Sur cette installation, tous les modules sont actifs et ne se règlent pas par organisation.', 409);
      const M = require('../platform/modules');
      const mod = M.MODULES.find(m => m.id === a.id);
      if (!mod) throw err(`Module inconnu : ${a.id}.`, 404);
      if (mod.always) throw err('Le socle est toujours actif.', 400);
      const before = M.activeModules(req.tenant);
      let wanted = a.active ? [...before, mod.id] : before.filter(id => id !== mod.id);
      // Désactiver un module retire aussi ceux qui en dépendent.
      if (!a.active) {
        let changed = true;
        while (changed) {
          changed = false;
          for (const id of wanted) {
            const m = M.MODULES.find(x => x.id === id);
            if ((m.depends || []).some(d => !wanted.includes(d))) { wanted = wanted.filter(x => x !== id); changed = true; }
          }
        }
      }
      const v = M.validateModules(wanted);
      if (!v.ok) throw err(v.error);
      const { registry } = require('../core/backend');
      await registry().updateTenant(req.tenant.slug, { modules: v.modules });
      require('../platform/tenants').invalidate(req.tenant.slug);
      req.tenant.modules = v.modules;
      await journal(req, 'org.modules', { modules: v.modules, changed: mod.id, active: !!a.active }, { before, after: v.modules });
      return { modules: v.modules };
    } },
];

function verifierMembres(cfg, agent, noms) {
  const out = [];
  for (const n of (Array.isArray(noms) ? noms : []).slice(0, 200)) {
    const name = trouverPersonne(cfg, n);
    if (!name) throw err(`Personne inconnue : ${n}. Ajoutez-la d'abord (add_person).`, 400);
    const p = personnes(cfg).find(x => x.name === name);
    if (!voitPersonne(agent, p)) throw err(`Cette IA n'a pas accès à ${name}.`, 403);
    out.push(name);
  }
  return out;
}
function placerDansEquipe(cfg, agent, name, teamId) {
  const f = trouverEquipe(cfg, teamId);
  if (!f) throw err('Équipe introuvable.', 404);
  const site = siteDeRota(f.rs, f.t, cfg);
  if (site ? !agents.seesSite(agent, site) : !agents.allSites(agent)) throw err("Cette IA n'a pas accès à cette équipe.", 403);
  for (const t of f.rs.teams || []) if (t !== f.t) t.members = (t.members || []).filter(m => m !== name);
  f.t.members = [...new Set([...(f.t.members || []), name])];
}

const BY_NAME = new Map(OPS.map(o => [o.name, o]));

// Exécute une opération pour une IA : droit, puis paramètres, puis action.
async function run(name, req, args = {}) {
  const op = BY_NAME.get(name);
  if (!op) throw err(`Opération inconnue : ${name}.`, 404);
  const agent = req.aiAgent;
  if (op.scope && !agents.can(agent, op.scope)) {
    const [d, lvl] = op.scope.split(':');
    throw err(`Cette IA n'a pas le droit « ${lvl === 'write' ? 'modifier' : 'lire'} » sur « ${agents.DOMAINS[d].label} ». Un administrateur peut l'ajouter dans Paramètres › IA connectées.`, 403);
  }
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  return op.run({ req, agent }, a);
}

// Opérations visibles pour une IA (celles que ses droits permettent).
const opsFor = agent => OPS.filter(o => !o.scope || agents.can(agent, o.scope));

module.exports = { OPS, run, opsFor, SENSIBLE };
