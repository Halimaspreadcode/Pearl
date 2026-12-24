// ══════════════════════════════════════════════════════════════
// IA CONNECTÉES
//
// Dans les grandes entreprises, une IA (Copilot, Claude, un agent maison)
// pilote souvent les outils. Elle n'a pas de navigateur ni de mot de
// passe : l'administrateur lui crée ici un accès à part, avec
//   · un nom (« Copilot RH ») qui signe chacune de ses actions ;
//   · des droits par domaine (lire ou modifier les équipes, les membres,
//     les indicateurs, les modules) ;
//   · les sites qu'elle peut voir et toucher (tous, ou une liste) ;
//   · un jeton, montré une seule fois, qui expire et qu'on révoque d'un clic.
//
// Le jeton porte l'organisation (pear_<slug>_<secret>) : l'IA n'a pas de
// cookie, c'est lui qui dit à quel espace elle parle. Seule son empreinte
// SHA-256 est gardée (le secret fait 256 bits : un sel n'apporterait rien).
//
// Stockage : réglage `ai-agents:<slug>` du registre de la plateforme.
// ══════════════════════════════════════════════════════════════
const crypto = require('crypto');
const { registry } = require('../core/backend');

// Domaines et niveaux. « write » comprend « read ».
const DOMAINS = {
  teams:   { label: 'Équipes et personnes', desc: 'Sites, équipes, personnes et leur rattachement' },
  members: { label: 'Membres et rôles',     desc: 'Comptes de l’organisation, invitations, rôles' },
  metrics: { label: 'Indicateurs',          desc: 'Indicateurs métier et saisie des valeurs' },
  modules: { label: 'Modules',              desc: 'Modules activés pour l’organisation' },
};
const LEVELS = ['none', 'read', 'write'];
const EXPIRY_DAYS = [30, 90, 365];
const MAX_AGENTS = 20;
const TOKEN_RE = /^pear_([a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?)_([A-Za-z0-9_-]{40,})$/;
// L'heure de dernière utilisation n'est réécrite qu'au plus toutes les 5 min.
const TOUCH_MS = 5 * 60 * 1000;

const key = slug => `ai-agents:${slug}`;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (v, n) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, n);

// Les écritures d'une même organisation se suivent.
const chains = new Map();
function serial(slug, fn) {
  const prev = chains.get(slug) || Promise.resolve();
  const next = prev.then(fn, fn);
  chains.set(slug, next.catch(() => {}));
  return next;
}

async function readAll(slug) {
  const list = await registry().getSetting(key(slug));
  return Array.isArray(list) ? list : [];
}
const writeAll = (slug, list) => registry().setSetting(key(slug), list);

function cleanScopes(raw) {
  const out = {};
  for (const d of Object.keys(DOMAINS)) {
    const v = raw && raw[d];
    out[d] = LEVELS.includes(v) ? v : 'none';
  }
  return out;
}
function cleanSites(raw, known) {
  if (!Array.isArray(raw) || !raw.length || raw.includes('ALL')) return ['ALL'];
  const codes = [...new Set(raw.map(c => String(c || '').toUpperCase()).filter(c => known.includes(c)))];
  if (!codes.length) throw err('Choisissez au moins un site existant, ou tous les sites.');
  return codes;
}

const isActive = (a, now = Date.now()) => !a.revoked_at && (!a.expires_at || Date.parse(a.expires_at) > now);
const status = a => (a.revoked_at ? 'revoked' : (isActive(a) ? 'active' : 'expired'));

// Ce que l'écran et l'API montrent : jamais l'empreinte.
function publicAgent(a) {
  const { token_hash, ...rest } = a;
  return { ...rest, status: status(a) };
}

function tokenSlug(token) {
  const m = TOKEN_RE.exec(String(token || ''));
  return m ? m[1] : null;
}

async function create(slug, body, by, knownSites) {
  const name = str(body && body.name, 60);
  if (name.length < 2) throw err('Donnez un nom à cette IA (ex. « Copilot RH »).');
  const scopes = cleanScopes(body && body.scopes);
  if (!Object.values(scopes).some(v => v !== 'none')) throw err('Donnez au moins un droit à cette IA.');
  const sites = cleanSites(body && body.sites, knownSites);
  const days = EXPIRY_DAYS.includes(Number(body && body.expires_in_days)) ? Number(body.expires_in_days) : 90;
  const secret = crypto.randomBytes(32).toString('base64url');
  const token = `pear_${slug}_${secret}`;
  const now = new Date();
  const agent = {
    id: crypto.randomBytes(6).toString('hex'),
    name, description: str(body && body.description, 200),
    scopes, sites,
    token_hint: `${token.slice(0, slug.length + 6)}…${secret.slice(-4)}`,
    token_hash: sha(token),
    created_at: now.toISOString(), created_by: str(by, 120) || 'admin',
    expires_at: new Date(now.getTime() + days * 86400000).toISOString(),
    revoked_at: null, revoked_by: null, last_used_at: null,
  };
  await serial(slug, async () => {
    const list = await readAll(slug);
    if (list.filter(a => isActive(a)).length >= MAX_AGENTS) throw err(`${MAX_AGENTS} IA connectées au plus.`);
    if (list.some(a => isActive(a) && a.name.toLowerCase() === name.toLowerCase())) throw err(`Une IA s'appelle déjà « ${name} ».`, 409);
    list.unshift(agent);
    await writeAll(slug, list.slice(0, 200));
  });
  _cache.delete(slug);
  return { agent: publicAgent(agent), token };
}

async function update(slug, id, body, knownSites) {
  let out;
  await serial(slug, async () => {
    const list = await readAll(slug);
    const a = list.find(x => x.id === id);
    if (!a) throw err('IA introuvable.', 404);
    if (!isActive(a)) throw err('Cet accès est révoqué ou expiré : créez-en un nouveau.', 409);
    if (body.name !== undefined) {
      const name = str(body.name, 60);
      if (name.length < 2) throw err('Nom trop court.');
      a.name = name;
    }
    if (body.description !== undefined) a.description = str(body.description, 200);
    if (body.scopes !== undefined) {
      const s = cleanScopes(body.scopes);
      if (!Object.values(s).some(v => v !== 'none')) throw err('Donnez au moins un droit, ou révoquez l’accès.');
      a.scopes = s;
    }
    if (body.sites !== undefined) a.sites = cleanSites(body.sites, knownSites);
    await writeAll(slug, list);
    out = publicAgent(a);
  });
  _cache.delete(slug);
  return out;
}

async function revoke(slug, id, by) {
  let out;
  await serial(slug, async () => {
    const list = await readAll(slug);
    const a = list.find(x => x.id === id);
    if (!a) throw err('IA introuvable.', 404);
    if (!a.revoked_at) { a.revoked_at = new Date().toISOString(); a.revoked_by = str(by, 120) || 'admin'; }
    await writeAll(slug, list);
    out = publicAgent(a);
  });
  _cache.delete(slug);
  return out;
}

async function list(slug) { return (await readAll(slug)).map(publicAgent); }

// Jeton → IA active de cette organisation, ou null. Lecture gardée 10 s :
// une révocation faite sur cette instance prend effet tout de suite ; sur
// une autre instance (serverless), au plus 10 s après.
const _cache = new Map();   // slug → { at, list }
async function authenticate(slug, token) {
  if (!token || tokenSlug(token) !== slug) return null;
  let hit = _cache.get(slug);
  if (!hit || Date.now() - hit.at > 10000) { hit = { at: Date.now(), list: await readAll(slug) }; _cache.set(slug, hit); }
  const h = sha(token);
  const a = hit.list.find(x => x.token_hash && crypto.timingSafeEqual(Buffer.from(x.token_hash), Buffer.from(h)));
  if (!a || !isActive(a)) return null;
  if (!a.last_used_at || Date.now() - Date.parse(a.last_used_at) > TOUCH_MS) {
    a.last_used_at = new Date().toISOString();
    serial(slug, async () => {
      const all = await readAll(slug);
      const x = all.find(y => y.id === a.id);
      if (x) { x.last_used_at = a.last_used_at; await writeAll(slug, all); }
    }).catch(() => {});
  }
  return a;
}

// Droit demandé : « teams:read », « metrics:write »…
function can(agent, scope) {
  const [d, lvl] = String(scope).split(':');
  const has = (agent.scopes || {})[d] || 'none';
  return lvl === 'read' ? has === 'read' || has === 'write' : has === 'write';
}
const allSites = agent => !agent.sites || agent.sites.includes('ALL');
const seesSite = (agent, code) => allSites(agent) || agent.sites.includes(String(code || '').toUpperCase());

const _reset = () => { _cache.clear(); chains.clear(); };

module.exports = { DOMAINS, LEVELS, EXPIRY_DAYS, TOKEN_RE, tokenSlug, create, update, revoke, list, authenticate, can, allSites, seesSite, publicAgent, _reset };
