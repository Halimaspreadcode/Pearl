// Modules intelligents : à l'inscription, le profil tiré de la description
// règle Absences et Planning ; ensuite, suggestions de la semaine.
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
delete process.env.STORE;
delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN; delete process.env.AI_API_KEY;
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');

let srv, base, owner;
const cookiesOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
const json = (cookie, method, body) => ({ method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());

test('inscription sans assistant : le profil par mots-clés règle Absences et Planning', async () => {
  const p = await (await fetch(`${base}/api/platform/setup/propose`, json('', 'POST', { description: 'Trois boulangeries à Lyon, 18 employés, ouvertes 7j/7, des saisonniers en été.' }))).json();
  assert.equal(p.available, false);
  assert.ok(p.id);
  const r = await fetch(`${base}/api/platform/signup`, json('', 'POST', {
    org_name: 'Fournil', slug: 'fournil', proposal_id: p.id, modules: ['planning', 'absences'], pack: 'generic',
    sites: [{ code: 'LYON1', name: 'Lyon Centre' }, { code: 'LYON2', name: 'Lyon Est' }],
    email: 'own@fournil.test', password: 'motdepasse-fournil', full_name: 'Awa',
  }));
  assert.equal(r.status, 201, await r.clone().text());
  const org = cookiesOf(await fetch(`${base}/o/fournil`, { redirect: 'manual' }));
  const l = await fetch(`${base}/api/team/account-login`, json(org, 'POST', { email: 'own@fournil.test', password: 'motdepasse-fournil' }));
  assert.equal(l.status, 200);
  owner = `${org}; ${cookiesOf(l)}`;
});

test('espace créé : modules choisis', async () => {
  const me = await (await fetch(`${base}/api/platform/me`, { headers: { cookie: owner } })).json();
  assert.equal(me.tenant.slug, 'fournil');
});

test('planning : créneaux de boulangerie sur chaque site, sans équipe', async () => {
  const me = await (await fetch(`${base}/api/platform/me`, { headers: { cookie: owner } })).json();
  assert.ok(me.modules.includes('planning'), JSON.stringify(me.modules));
  const rota = await (await fetch(`${base}/api/rota/config`, { headers: { cookie: owner } })).json();
  assert.equal(rota.sites.length, 2);
  assert.equal(rota.sites[0].shifts[0].name, 'Ouverture');
  assert.equal(rota.sites[0].shifts[0].start, '05:30');
  assert.deepEqual(rota.sites[0].teams, []);
});

test('absences : types du métier et congés du pays, profil gardé', async () => {
  const { runAsTenant } = require('../server/core/tenant');
  const { activeTypes } = require('../server/services/absences');
  const { readCfg } = require('../server/core/store');
  await runAsTenant('fournil', async () => {
    const cfg = readCfg();
    const types = Object.keys(activeTypes(cfg));
    assert.ok(types.includes('Congés payés'), JSON.stringify(types));
    assert.ok(types.includes('Accident travail'));
    assert.ok(!types.includes('RTT'));
    assert.ok(!types.includes('On-Site (Delivery)'));
    assert.equal(cfg.leave_entitlement_days, 25);
    assert.equal(cfg.profile.sector.value, 'bakery');
    assert.equal(cfg.profile.rhythm.value, '7d');
    assert.equal(cfg.profile.source, 'keywords');
  });
});

test('suggestions de la semaine : réservées aux administrateurs, et la réponse est gardée', async () => {
  const a = await (await fetch(`${base}/api/platform/advice`, { headers: { cookie: owner } })).json();
  assert.match(a.week, /^\d{4}-W\d{2}$/);
  assert.ok(Array.isArray(a.items));
  assert.equal((await fetch(`${base}/api/platform/advice`)).status === 200, false);
  if (a.items.length) {
    const id = a.items[0].id;
    const r = await fetch(`${base}/api/platform/advice/${encodeURIComponent(id)}`, json(owner, 'POST', { answer: 'no' }));
    assert.equal(r.status, 200);
    const b = await (await fetch(`${base}/api/platform/advice`, { headers: { cookie: owner } })).json();
    assert.ok(!b.items.some(x => x.id === id));
  }
});
