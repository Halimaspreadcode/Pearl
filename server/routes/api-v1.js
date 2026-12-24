// ══════════════════════════════════════════════════════════════
// API PUBLIQUE v1 ET SERVEUR MCP — pour les IA connectées
//
//   Authorization: Bearer pear_<organisation>_<secret>
//
// L'IA n'a ni cookie ni session : le jeton suffit, il dit à quelle
// organisation elle parle (platform/tenants.js le lit pour choisir
// l'espace) et quels droits elle a (platform/ai-agents.js). Ce routeur est
// monté avant le verrou d'équipe : il fait sa propre authentification.
//
// Les opérations elles-mêmes vivent dans services/ai-ops.js, communes à
// l'API REST (ci-dessous) et au serveur MCP (POST /api/v1/mcp).
//
// Plus bas : les routes de gestion des IA connectées, pour les
// administrateurs (écran Paramètres › IA connectées).
// ══════════════════════════════════════════════════════════════
const express = require('express');
const agents = require('../platform/ai-agents');
const ops = require('../services/ai-ops');
const { journal } = require('../core/journal');

const router = express.Router();
const send = (res, e) => {
  if (!e.status) console.error('[api-v1]', e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur interne' });
};

function bearer(req) {
  const h = String(req.get('Authorization') || '');
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : String(req.get('X-Pear-Token') || '').trim() || null;
}

// ── Authentification de l'IA ──
async function requireAgent(req, res, next) {
  try {
    if (!req.tenant) return res.status(401).json({ error: 'Jeton manquant ou invalide. En-tête attendu : Authorization: Bearer pear_…' });
    const a = await agents.authenticate(req.tenant.slug, bearer(req));
    if (!a) {
      res.set('WWW-Authenticate', 'Bearer realm="pear"');
      return res.status(401).json({ error: 'Jeton manquant, invalide, expiré ou révoqué.' });
    }
    req.aiAgent = a;
    req.aiVia = 'api';
    next();
  } catch (e) { send(res, e); }
}

const op = (name, args) => async (req, res) => {
  try { res.json(await ops.run(name, req, args(req))); } catch (e) { send(res, e); }
};
const refus = (req, res) => res.status(403).json({ error: ops.SENSIBLE });

const v1 = express.Router();
v1.use(requireAgent);
v1.get('/', (req, res) => res.json({
  name: 'Pear API', version: 1, agent: req.aiAgent.name,
  operations: ops.opsFor(req.aiAgent).map(o => ({ name: o.name, scope: o.scope, description: o.description })),
  mcp: '/api/v1/mcp',
}));
v1.get('/me', op('whoami', () => ({})));
v1.get('/sites', op('list_sites', () => ({})));
v1.get('/teams', op('list_teams', req => ({ site: req.query.site })));
v1.post('/teams', op('create_team', req => req.body));
v1.patch('/teams/:id', op('update_team', req => ({ ...req.body, id: req.params.id })));
v1.delete('/teams/:id', op('delete_team', req => ({ id: req.params.id })));
v1.get('/people', op('list_people', req => ({ site: req.query.site })));
v1.post('/people', op('add_person', req => req.body));
v1.patch('/people/:name', op('update_person', req => ({ ...req.body, name: req.params.name })));
v1.delete('/people/:name', refus);
v1.get('/members', op('list_members', () => ({})));
v1.post('/members/invites', op('invite_member', req => req.body));
v1.patch('/members/:uid', op('update_member', req => ({ ...req.body, user_id: req.params.uid })));
v1.delete('/members/:uid', refus);
v1.get('/metrics', op('list_metrics', () => ({})));
v1.post('/metrics', op('create_metric', req => req.body));
v1.patch('/metrics/:id', op('update_metric', req => ({ ...req.body, id: req.params.id })));
v1.post('/metrics/:id/entries', op('add_metric_entries', req => ({ id: req.params.id, entries: Array.isArray(req.body) ? req.body : (req.body && req.body.entries) })));
v1.delete('/metrics/:id', refus);
v1.delete('/metrics/:id/entries/:date', refus);
v1.get('/modules', op('list_modules', () => ({})));
v1.put('/modules/:id', op('set_module', req => ({ id: req.params.id, active: !!(req.body && req.body.active) })));
v1.post('/mcp', require('./mcp').handler);
v1.get('/mcp', (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Le serveur MCP de Pear répond en POST (HTTP « streamable », sans flux).' }));
v1.delete('/mcp', (req, res) => res.status(405).set('Allow', 'POST').end());
v1.use((req, res) => res.status(404).json({ error: 'Route inconnue. Voir GET /api/v1 pour la liste des opérations.' }));

router.use('/api/v1', v1);

// ═══════════════════ GESTION DES IA CONNECTÉES (admins) ═══════════════════
// Avec des comptes : propriétaire et administrateurs seulement (pas les
// managers, qui ont pourtant la session admin). Sans comptes : la session
// admin.
function requireAiAdmin(req, res, next) {
  if (req.account) {
    if (['owner', 'admin'].includes(req.account.role)) return next();
    return res.status(403).json({ error: 'Réservé au propriétaire et aux administrateurs de l’organisation.' });
  }
  if (require('../auth/identity').estAdmin(req)) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}
const slugOf = req => (req.tenant && req.tenant.slug) || require('../core/tenant').currentTenant();
const who = req => (req.account && req.account.email) || 'Admin';
const knownSites = () => require('../core/store').siteCodes();

function baseUrl(req) {
  const proto = req.protocol || 'https';
  const host = req.headers.host || 'localhost';
  return `${proto}://${host}`;
}

router.get('/api/ai-agents', requireAiAdmin, async (req, res) => {
  try {
    const base = baseUrl(req);
    res.json({
      agents: await agents.list(slugOf(req)),
      domains: agents.DOMAINS, levels: agents.LEVELS, expiry_days: agents.EXPIRY_DAYS,
      sites: require('../core/store').readSites().map(s => ({ code: s.code, name: s.name })),
      api_url: `${base}/api/v1`, mcp_url: `${base}/api/v1/mcp`,
    });
  } catch (e) { send(res, e); }
});
router.post('/api/ai-agents', requireAiAdmin, async (req, res) => {
  try {
    const r = await agents.create(slugOf(req), req.body || {}, who(req), knownSites());
    await journal(req, 'ai.created', { id: r.agent.id, name: r.agent.name, scopes: r.agent.scopes, sites: r.agent.sites, expires_at: r.agent.expires_at });
    res.status(201).json(r);
  } catch (e) { send(res, e); }
});
router.patch('/api/ai-agents/:id', requireAiAdmin, async (req, res) => {
  try {
    const before = (await agents.list(slugOf(req))).find(a => a.id === req.params.id);
    const a = await agents.update(slugOf(req), req.params.id, req.body || {}, knownSites());
    await journal(req, 'ai.updated', { id: a.id, name: a.name },
      { before: before && { name: before.name, scopes: before.scopes, sites: before.sites }, after: { name: a.name, scopes: a.scopes, sites: a.sites } });
    res.json({ agent: a });
  } catch (e) { send(res, e); }
});
router.delete('/api/ai-agents/:id', requireAiAdmin, async (req, res) => {
  try {
    const a = await agents.revoke(slugOf(req), req.params.id, who(req));
    await journal(req, 'ai.revoked', { id: a.id, name: a.name });
    res.json({ agent: a });
  } catch (e) { send(res, e); }
});
router.get('/api/ai-agents/activity', requireAiAdmin, async (req, res) => {
  try {
    const activity = require('../platform/activity');
    const all = await activity.read(slugOf(req), { limit: 1000 });
    const limit = Math.min(500, Number(req.query.limit) || 200);
    // Ce que les IA ont fait, et ce que les personnes ont fait des accès.
    const list = all.filter(e => (e.actor_kind === 'ia' && (!req.query.agent || e.agent_id === req.query.agent))
      || (!req.query.agent && /^ai\./.test(e.action))).slice(0, limit);
    res.json(list);
  } catch (e) { send(res, e); }
});

module.exports = router;
