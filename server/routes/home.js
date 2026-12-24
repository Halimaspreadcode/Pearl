// Tableau de bord composable (services/home.js).
const express = require('express');
const home = require('../services/home');
const { estAdmin } = require('../auth/identity');
const { journal } = require('../core/journal');

const router = express.Router();
const send = (res, e) => res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur interne' });

function modsOf(req) {
  if (!req.tenant) return require('../platform/modules').MODULES.map(m => m.id);
  return require('../platform/modules').activeModules(req.tenant);
}
function packHome(req) {
  try { return req.tenant && req.tenant.pack ? (require('../platform/provision').getPack(req.tenant.pack).home || null) : null; }
  catch { return null; }
}
// La disposition personnelle suit la personne : compte, sinon ID employé.
function userKey(req) {
  const q = req.qui || {};
  const k = (req.account && req.account.email) || q.employeeId || (q.name && !q.lecture ? q.name : '');
  return String(k || '').trim().toLowerCase() || null;
}
const isAdmin = req => estAdmin(req) || !!(req.account && ['owner', 'admin', 'manager'].includes(req.account.role));
const requireAdmin = (req, res, next) => (isAdmin(req) ? next() : res.status(403).json({ error: 'Réservé aux administrateurs et managers.' }));
const who = req => (req.account && req.account.email) || (req.qui && req.qui.name) || null;

router.get('/api/home', (req, res) => {
  try {
    const period = ['week', 'month', 'quarter', 'year'].includes(req.query.period) ? req.query.period : 'month';
    res.json({ ...home.build({ mods: modsOf(req), period, userKey: userKey(req), isAdmin: isAdmin(req), identified: !!who(req), packHome: packHome(req), full: req.query.full === '1' }), personal: !!userKey(req) });
  } catch (e) { send(res, e); }
});

router.put('/api/home/layout', (req, res) => {
  try {
    const scope = req.body?.scope === 'org' ? 'org' : 'me';
    if (scope === 'org' && !isAdmin(req)) return res.status(403).json({ error: "Seuls les administrateurs modifient la disposition de l'organisation." });
    const layout = home.saveLayout(scope, userKey(req), req.body?.layout, modsOf(req));
    res.json({ ok: true, layout });
  } catch (e) { send(res, e); }
});
router.delete('/api/home/layout', (req, res) => {
  try {
    const scope = req.query.scope === 'org' ? 'org' : 'me';
    if (scope === 'org' && !isAdmin(req)) return res.status(403).json({ error: "Seuls les administrateurs modifient la disposition de l'organisation." });
    home.resetLayout(scope, userKey(req));
    res.json({ ok: true });
  } catch (e) { send(res, e); }
});

// Chaque changement d'indicateur est journalisé (core/journal.js), avec
// l'état avant et après, comme ceux des IA connectées.
const defn = m => { if (!m) return null; const { entries, ...d } = m; return d; };
router.post('/api/home/metrics', requireAdmin, (req, res) => {
  try { const m = home.upsertMetric(null, req.body); journal(req, 'metric.created', { id: m.id, label: m.label }, { after: defn(m) }); res.status(201).json(m); } catch (e) { send(res, e); }
});
router.put('/api/home/metrics/:id', requireAdmin, (req, res) => {
  try {
    const before = defn(home.findMetric(req.params.id));
    const m = home.upsertMetric(req.params.id, req.body);
    journal(req, 'metric.updated', { id: m.id, label: m.label }, { before, after: defn(m) });
    res.json(m);
  } catch (e) { send(res, e); }
});
router.delete('/api/home/metrics/:id', requireAdmin, (req, res) => {
  try {
    const before = defn(home.findMetric(req.params.id));
    home.deleteMetric(req.params.id);
    if (before) journal(req, 'metric.deleted', { id: before.id, label: before.label }, { before });
    res.json({ ok: true });
  } catch (e) { send(res, e); }
});
// Propositions de l'assistant : les indicateurs utiles au métier décrit,
// avec d'où vient le chiffre, qui le saisit et comment le relever. Rien
// n'est créé ici : l'administrateur choisit ceux qu'il garde.
router.post('/api/home/metrics/propose', requireAdmin, async (req, res) => {
  try {
    const assistant = require('../platform/setup-assistant');
    if (!assistant.enabled()) return res.status(503).json({ error: 'Assistant indisponible pour le moment.' });
    const cfg = require('../core/store').readCfg();
    const h = home.ensureHome(packHome(req));
    res.json(await assistant.proposeMetrics({
      description: cfg.activite, org_name: cfg.org_name, mods: modsOf(req), precision: req.body?.precision,
      existing: h.metrics.map(m => m.label),
    }));
  } catch (e) { send(res, e); }
});
router.post('/api/home/metrics/batch', requireAdmin, (req, res) => {
  try {
    const metrics = home.addMetrics(req.body?.metrics);
    if (metrics.length) journal(req, 'metric.created', { count: metrics.length, labels: metrics.map(m => m.label) });
    res.status(201).json({ metrics });
  } catch (e) { send(res, e); }
});

// Saisie : les administrateurs, et l'équipe pour les indicateurs qui lui
// reviennent (saisis par l'équipe), à condition d'être identifié.
const canEnter = (req, res, next) => {
  if (isAdmin(req)) return next();
  const m = home.findMetric(req.params.id);
  if (m && (m.source || 'saisie') === 'saisie' && m.saisie_par === 'equipe' && who(req)) return next();
  return res.status(403).json({ error: 'Cet indicateur est saisi par un administrateur.' });
};
router.post('/api/home/metrics/:id/entries', canEnter, (req, res) => {
  try {
    const r = home.addEntries(req.params.id, req.body?.entries || req.body, who(req));
    const m = home.findMetric(req.params.id);
    journal(req, 'metric.entries', { id: req.params.id, label: m && m.label, count: r.added });
    res.json(r);
  } catch (e) { send(res, e); }
});
router.delete('/api/home/metrics/:id/entries/:date', requireAdmin, (req, res) => {
  try {
    const m = home.findMetric(req.params.id);
    const e0 = m && (m.entries || []).find(e => e.date === req.params.date);
    home.deleteEntry(req.params.id, req.params.date);
    if (e0) journal(req, 'metric.entry_deleted', { id: req.params.id, label: m.label, date: e0.date }, { before: { date: e0.date, value: e0.value } });
    res.json({ ok: true });
  } catch (e) { send(res, e); }
});

module.exports = router;
