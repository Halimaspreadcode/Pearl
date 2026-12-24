// ══════════════════════════════════════════════════════════════
// SUGGESTIONS DE LA SEMAINE
//
// Chaque semaine, des règles comparent le profil de l'organisation et
// l'usage réel de l'espace, puis proposent au plus deux changements :
// activer un module, en masquer un, finir un réglage. Rien n'est appliqué
// sans un clic. Une suggestion refusée ne revient pas avant 90 jours ; les
// réponses sont gardées dans cfg.profile.history.
//
// suggest() est une fonction pure (testée) ; le reste lit et écrit l'espace.
// ══════════════════════════════════════════════════════════════
const { MODULES, validateModules, activeModules } = require('./modules');
const R = require('./recipes');

const DAY = 86400000;
const MAX = 2;
const REFUSAL_DAYS = 90;
const UNUSED_DAYS = 21;
const LABEL = Object.fromEntries(MODULES.map(m => [m.id, m.label]));
const RHYTHM_TXT = { shifts: 'par postes', '7d': '7 jours sur 7', '24_7': 'en continu, jour et nuit', on_call: 'avec des astreintes' };
const ABSENCE_WORDS = /\b(conges?|cp|malad(e|ie)|arret (de travail|maladie)|absen(t|ce)|vacances|rtt)\b/;
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Semaine ISO (lundi) : « 2026-W52 ».
function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

// Dernier jour où une page du module a été ouverte (ISO), ou null.
function lastVisit(moduleId, usage) {
  const m = MODULES.find(x => x.id === moduleId);
  const days = (m ? m.pages : []).map(p => usage.pages[p]).filter(Boolean).sort();
  return days.length ? days[days.length - 1] : null;
}

// ctx : { modules, profile, usage, cfg, tickets, absencesCount, createdAt, now }
function suggest(ctx) {
  const now = ctx.now ? new Date(ctx.now) : new Date();
  const mods = ctx.modules || [];
  const on = m => mods.includes(m);
  const p = ctx.profile || null;
  const cfg = ctx.cfg || {};
  const usage = ctx.usage || { since: null, pages: {} };
  const age = ctx.createdAt ? (now - new Date(ctx.createdAt)) / DAY : 0;
  const team = (cfg.fo_list || []).length;
  const out = [];

  // Planning : le rythme de travail dit qu'il servirait.
  const rhythm = p && p.rhythm && p.rhythm.value;
  if (!on('planning') && RHYTHM_TXT[rhythm]) {
    out.push({ id: 'on:planning', kind: 'module_on', module: 'planning', title: 'Activer le planning ?',
      why: `Vous travaillez ${RHYTHM_TXT[rhythm]} : Pear prépare les créneaux de votre métier, il ne reste qu’à placer l’équipe.` });
  }

  // Absences : des demandes ressemblent à des congés ou à des arrêts.
  if (!on('absences')) {
    const since = now - 30 * DAY;
    const n = (ctx.tickets || []).filter(t => {
      const d = Date.parse(t.open_date || t.created_at || '');
      return (!d || d >= since) && ABSENCE_WORDS.test(fold(`${t.title || ''} ${t.description || ''}`));
    }).length;
    if (n >= 3) out.push({ id: 'on:absences', kind: 'module_on', module: 'absences', title: 'Activer les absences ?',
      why: `${n} demandes de ce mois ressemblent à des congés ou à des arrêts. Le module les suit avec les soldes de chacun.` });
    else if (p && p.seasonal && p.seasonal.value === true && team >= 3)
      out.push({ id: 'on:absences', kind: 'module_on', module: 'absences', title: 'Activer les absences ?',
        why: 'Votre activité est saisonnière : suivre congés et arrêts évite les trous en haute saison.' });
  }

  // Objectifs : l'équipe a grandi.
  const hc = p && p.headcount && p.headcount.value;
  if (!on('objectives') && team >= 10 && (hc == null || hc < 10)) {
    out.push({ id: 'on:objectives', kind: 'module_on', module: 'objectives', title: 'Activer les objectifs et les entretiens ?',
      why: `Votre équipe compte maintenant ${team} personnes : des objectifs partagés aident à garder le cap.` });
  }

  // Planning prêt, mais sans équipe.
  const rota = cfg.rota_config && Array.isArray(cfg.rota_config.sites) ? cfg.rota_config.sites : [];
  if (on('planning') && rota.length && rota.every(s => !(s.teams || []).length) && age >= 7) {
    const sh = (rota[0].shifts || []).map(s => `${s.name} ${s.start}–${s.end}`).join(', ');
    out.push({ id: 'open:cfg-rota', kind: 'open', page: 'cfg-rota', title: 'Composer les équipes du planning',
      why: `Les créneaux sont prêts${sh ? ` (${sh})` : ''}. Il manque les équipes pour générer le planning.` });
  }

  // Module jamais ouvert depuis 3 semaines : le masquer allège le menu.
  if (age >= UNUSED_DAYS) {
    const needed = new Set(MODULES.filter(m => on(m.id)).flatMap(m => m.depends || []));
    const limit = new Date(now - UNUSED_DAYS * DAY).toISOString().slice(0, 10);
    for (const m of MODULES) {
      if (m.always || !on(m.id) || needed.has(m.id)) continue;
      const last = lastVisit(m.id, usage);
      if (!last || last < limit) {
        out.push({ id: `off:${m.id}`, kind: 'module_off', module: m.id, title: `Masquer « ${LABEL[m.id]} » ?`,
          why: last ? 'Personne ne l’a ouvert depuis trois semaines. Vous pourrez le remettre en un clic.' : 'Personne ne l’a encore ouvert. Le masquer allège le menu ; vous pourrez le remettre en un clic.' });
        break;
      }
    }
  }

  // Mémoire des réponses : refus récents et acceptations écartés.
  const hist = (p && Array.isArray(p.history)) ? p.history : [];
  const blocked = new Set(hist.filter(h => h.answer === 'yes' || (now - new Date(h.at)) / DAY < REFUSAL_DAYS).map(h => h.id));
  return out.filter(x => !blocked.has(x.id)).slice(0, MAX);
}

// ── Lecture et application dans l'espace ──
function context(tenant) {
  const store = require('../core/store');
  const cfg = store.readCfg();
  let tickets = [];
  const modules = activeModules(tenant);
  if (modules.includes('tickets')) { try { tickets = store.readAllTickets(cfg); } catch (_) {} }
  return { cfg, modules, profile: cfg.profile || null, usage: require('../services/usage').readUsage(), tickets,
    createdAt: tenant.created_at || (cfg.profile && cfg.profile.at) || null };
}

// Les suggestions de la semaine en cours : calculées une fois par semaine,
// puis seulement allégées de celles auxquelles on a répondu.
function weekly(tenant, now = new Date()) {
  const store = require('../core/store');
  const ctx = context(tenant);
  const week = isoWeek(now);
  const saved = ctx.cfg.advice;
  if (saved && saved.week === week && Array.isArray(saved.items)) {
    const answered = new Set(((ctx.profile && ctx.profile.history) || []).filter(h => h.week === week).map(h => h.id));
    return { week, items: saved.items.filter(x => !answered.has(x.id) && stillApplies(x, ctx.modules)) };
  }
  const items = suggest({ ...ctx, now });
  const cfg = store.readCfg();
  cfg.advice = { week, items, at: now.toISOString() };
  store.writeCfg(cfg);
  return { week, items };
}
function stillApplies(x, modules) {
  if (x.kind === 'module_on') return !modules.includes(x.module);
  if (x.kind === 'module_off') return modules.includes(x.module);
  return true;
}

// Réponse du client. « yes » applique le changement ; dans tous les cas la
// réponse est gardée, et le profil suit (désactiver le planning dit que
// l'équipe travaille en horaires de bureau).
async function answer(tenant, id, yes, { registry, invalidate } = {}) {
  const store = require('../core/store');
  const { week, items } = weekly(tenant);
  const it = items.find(x => x.id === id);
  if (!it) { const e = new Error('Suggestion introuvable.'); e.status = 404; throw e; }
  let modules = activeModules(tenant);
  if (yes && (it.kind === 'module_on' || it.kind === 'module_off')) {
    const next = it.kind === 'module_on' ? [...modules, it.module] : modules.filter(m => m !== it.module);
    const v = validateModules(next);
    if (!v.ok) { const e = new Error(v.error); e.status = 400; throw e; }
    modules = v.modules;
    await registry.updateTenant(tenant.slug, { modules });
    if (invalidate) invalidate(tenant.slug);
  }
  const cfg = store.readCfg();
  const profile = cfg.profile || { ...R.cleanProfile({}), source: 'usage', labels: { shifts: [], absence_types: [] }, at: new Date().toISOString() };
  profile.history = [...(profile.history || []), { id, answer: yes ? 'yes' : 'no', week, at: new Date().toISOString() }].slice(-100);
  if (yes && it.kind === 'module_off' && it.module === 'planning') profile.rhythm = { value: 'office', confidence: 'stated' };
  cfg.profile = profile;
  // Un module activé ici arrive réglé selon le métier, comme à l'inscription.
  if (yes && it.kind === 'module_on' && ['planning', 'absences'].includes(it.module)) {
    const rec = R.recipesFrom(profile, R.cleanLabels(profile.labels), { modules });
    if (it.module === 'absences' && Array.isArray(cfg.absence_types) && cfg.absence_types.length) delete rec.absences;
    R.applyRecipes(cfg, rec, [it.module], cfg.sites);
  }
  store.writeCfg(cfg);
  return { ok: true, modules, applied: !!yes, item: it };
}

module.exports = { suggest, weekly, answer, isoWeek, lastVisit };
