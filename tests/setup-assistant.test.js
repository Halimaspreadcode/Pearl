// Mise en place assistée : proposition appliquée à l'inscription, besoins
// non couverts au backlog de la console, repli sans clé d'API.
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
process.env.PEARL_SETUP_CODE = 'CODE-AI-1';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
delete process.env.AI_API_KEY;
delete process.env.AI_BASE_URL;
delete process.env.STORE;
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { registry } = require('../server/core/backend');
const assistant = require('../server/platform/setup-assistant');

let srv, base;
const post = (url, body, cookie = '') => fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
const cookiesOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

before(async () => {
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());

test('nettoyage : seul ce que Pear sait faire est retenu', () => {
  const p = assistant._clean({ summary: 'ok', org_name: 'X', pack: 'inconnu', modules: ['reporting', 'nimporte'], sites: [{ code: 'ly-on', name: 'Lyon' }, { code: 'A', name: 'trop court' }],
    domains: ['A', 'B'], metrics: [{ label: 'CA', format: 'currency', unit: '€', agg: 'sum', freq: 'week', target: 1000, better: 'up' }],
    dashboard: ['metric', 'tickets', 'n-existe-pas'], unsupported: [{ need: 'Caisse', detail: 'Relier la caisse' }] });
  assert.equal(p.pack, 'generic');
  assert.ok(p.modules.includes('tickets'), 'dépendance de « Rapports » ajoutée');
  assert.ok(!p.modules.includes('nimporte'));
  assert.deepEqual(p.sites.map(s => s.code), ['LYON']);
  assert.deepEqual(p.dashboard, ['metric', 'tickets']);
});

test('sites nommés : signalés seulement s’il en reste après nettoyage', () => {
  const base = { summary: 's', org_name: '', pack: 'generic', modules: [], domains: [], metrics: [], dashboard: [], unsupported: [] };
  assert.equal(assistant._clean({ ...base, sites_named: true, sites: [{ code: 'LYON', name: 'Lyon' }] }).sites_named, true);
  assert.equal(assistant._clean({ ...base, sites_named: true, sites: [] }).sites_named, false);
  assert.equal(assistant._clean({ ...base, sites: [{ code: 'BOUL', name: 'Boulangerie' }] }).sites_named, false);
});

test('sans clé : l’inscription continue, la description va au backlog', async () => {
  const r = await (await post('/api/platform/setup/propose', { description: 'Nous gérons 3 hôtels et voulons suivre le taux d’occupation.' })).json();
  assert.equal(r.available, false);
  const b = await assistant.readBacklog();
  assert.equal(b[0].kind, 'description');
  assert.match(b[0].detail, /hôtels/);
});

test('proposition appliquée à l’inscription ; besoins rattachés à l’espace', async () => {
  const proposal = assistant._clean({ summary: 'Réseau de boutiques.', org_name: 'Boulangeries Martin', pack: 'retail-network', modules: ['tickets', 'planning', 'absences'],
    sites: [{ code: 'LYON', name: 'Lyon' }, { code: 'BRON', name: 'Bron' }], domains: ['Qualité', 'Accueil'],
    metrics: [{ label: 'CA hebdomadaire', format: 'currency', unit: '€', agg: 'sum', freq: 'week', target: 18000, better: 'up' }],
    dashboard: ['metric', 'team-today', 'tickets'], unsupported: [{ need: 'Connexion à la caisse', detail: 'Relier Lightspeed' }] });
  await registry().setSetting('setup_proposal:prop-test-1', { proposal, description: 'd', at: new Date().toISOString(), expires: Date.now() + 60000 });
  const list = await assistant.readBacklog();
  await registry().setSetting('backlog', [{ id: 'b1', at: new Date().toISOString(), kind: 'need', need: 'Connexion à la caisse', detail: 'Relier Lightspeed', proposal_id: 'prop-test-1', tenant: null, status: 'new' }, ...list]);

  const r = await post('/api/platform/signup', { org_name: 'Boulangeries Martin', slug: 'martin', pack: 'generic', sites: proposal.sites,
    email: 'own@martin.test', password: 'motdepasse-martin', proposal_id: 'prop-test-1' });
  assert.equal(r.status, 201);
  const t = await registry().getTenant('martin');
  assert.equal(t.pack, 'retail-network');
  assert.ok(t.modules.includes('absences') && !t.modules.includes('academy'));
  assert.equal(await registry().getSetting('setup_proposal:prop-test-1'), null, 'proposition consommée');

  const org = cookiesOf(await fetch(`${base}/o/martin`, { redirect: 'manual' }));
  const lr = await fetch(`${base}/api/team/account-login`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: org }, body: JSON.stringify({ email: 'own@martin.test', password: 'motdepasse-martin' }) });
  const cookie = `${org}; ${cookiesOf(lr)}`;
  const h = await (await fetch(`${base}/api/home`, { headers: { cookie } })).json();
  assert.equal(h.metrics[0].label, 'CA hebdomadaire');
  assert.equal(h.metrics[0].target, 18000);
  assert.equal(h.source, 'org');
  assert.deepEqual(h.layout.map(x => x.w), ['metric', 'team-today', 'tickets']);
  const cfg = await (await fetch(`${base}/api/config`, { headers: { cookie } })).json();
  assert.deepEqual(cfg.domains, ['Qualité', 'Accueil']);
  const b = (await assistant.readBacklog()).find(x => x.id === 'b1');
  assert.equal(b.tenant, 'martin');
});

test('console : backlog lisible et statut modifiable', async () => {
  const ok = await post('/api/platform/console/setup', { code: 'CODE-AI-1', email: 'root@pear.test', password: 'motdepasse-root' });
  const cookie = cookiesOf(ok);
  const j = await (await fetch(`${base}/api/platform/console/backlog`, { headers: { cookie } })).json();
  assert.equal(j.assistant, false);
  assert.ok(j.items.some(i => i.need === 'Connexion à la caisse'));
  const r = await fetch(`${base}/api/platform/console/backlog/b1`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ status: 'planned' }) });
  assert.equal((await r.json()).item.status, 'planned');
});

test('suggestions et questions nettoyées, modules choisis validés', () => {
  const p = assistant._clean({ summary: 's', org_name: '', pack: 'generic', modules: ['planning'], sites: [], domains: ['x'], metrics: [], dashboard: ['team-today', 'tickets'],
    suggestions: [{ module: 'planning', why: 'Rotations.', recommended: false }, { module: 'inconnu', why: 'x', recommended: true }, { module: 'planning', why: 'doublon', recommended: true }],
    questions: [{ question: 'Combien de personnes ?', options: ['10', '10', '50'] }, { question: '?', options: [] }, { question: 'Combien de sites ?', options: [] }, { question: 'Des plannings ?', options: [] }, { question: 'Des formations ?', options: [] }],
    unsupported: [] });
  const pl = p.suggestions.find(s => s.module === 'planning');
  assert.equal(pl.recommended, true);
  assert.equal(p.suggestions.filter(s => s.module === 'planning').length, 1);
  assert.ok(!p.suggestions.some(s => s.module === 'inconnu'));
  assert.ok(p.suggestions.some(s => s.module === 'tickets' && !s.recommended));
  assert.deepEqual(p.questions[0].options, ['10', '50']);
  assert.equal(p.questions.length, 3);
  const w = assistant.withModules({ ...p, dashboard: ['team-today', 'tickets'], domains: ['x'] }, ['planning', 'reporting']);
  assert.ok(w.modules.includes('tickets'));
  assert.ok(w.modules.includes('reporting'));
  const off = assistant.withModules({ ...p, dashboard: ['team-today', 'tickets'], domains: ['x'] }, ['planning']);
  assert.deepEqual(off.dashboard, ['team-today']);
  assert.deepEqual(off.domains, []);
});

test('clé de l’assistant de l’application (AI_API_KEY) reprise si elle vise Anthropic', () => {
  assert.equal(assistant.enabled(), false);
  process.env.AI_API_KEY = 'sk-ant-test';
  try {
    assert.equal(assistant.enabled(), true);
    process.env.AI_BASE_URL = 'https://api.anthropic.com/v1';
    assert.equal(assistant.enabled(), true);
    process.env.AI_BASE_URL = 'https://autre-fournisseur.example/v1';
    assert.equal(assistant.enabled(), false, 'clé d’un autre fournisseur ignorée');
  } finally { delete process.env.AI_API_KEY; delete process.env.AI_BASE_URL; }
});

test('indicateurs métier : source, saisie par l’équipe, formule reliée, Pear selon les modules', () => {
  const base = { summary: 's', org_name: '', pack: 'retail-network', modules: ['absences'], sites: [], domains: [], dashboard: [], unsupported: [] };
  const m = (o) => ({ label: '', format: 'number', unit: '', agg: 'sum', freq: 'day', target: null, better: 'up', source: 'saisie', saisie_par: 'admin', collecte: '', pourquoi: '', formule_a: '', formule_op: '', formule_b: '', facteur: null, pear: '', ...o });
  const p = assistant._clean({ ...base, metrics: [
    m({ label: 'Chiffre d’affaires', format: 'currency', unit: '€', saisie_par: 'equipe', collecte: 'Total du ticket Z, chaque soir' }),
    m({ label: 'Nombre de ventes', saisie_par: 'equipe' }),
    m({ label: 'Panier moyen', source: 'formule', formule_a: 'Chiffre d’affaires', formule_op: '/', formule_b: 'Nombre de ventes' }),
    m({ label: 'Panier fantôme', source: 'formule', formule_a: 'Inconnu', formule_op: '/', formule_b: 'Nombre de ventes' }),
    m({ label: 'Absentéisme', source: 'pear', pear: 'absence_rate' }),
    m({ label: 'Réussite quiz', source: 'pear', pear: 'quiz_pass_rate' }),   // module academy inactif
  ] });
  const by = l => p.metrics.find(x => x.label === l);
  assert.equal(by('Chiffre d’affaires').saisie_par, 'equipe');
  assert.match(by('Chiffre d’affaires').collecte, /ticket Z/);
  assert.equal(by('Panier moyen').source, 'formule');
  assert.equal(by('Panier fantôme').source, 'saisie');
  assert.equal(by('Absentéisme').source, 'pear');
  assert.equal(by('Absentéisme').format, 'percent');
  assert.equal(by('Réussite quiz').source, 'saisie');
  assert.deepEqual(p.indicators, [], 'pas d’indicateurs sur demandes sans le module Rapports');
});
