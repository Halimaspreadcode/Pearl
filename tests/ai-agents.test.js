// IA connectées : jetons, droits par domaine et par site, garde-fous,
// journal, API publique v1 et serveur MCP.
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
delete process.env.STORE;
delete process.env.PEARL_PLATFORM_ADMIN_EMAILS;
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { provisionTenant } = require('../server/platform/provision');

let srv, base, owner, tokAll, tokLyo, agentLyo;
const cookiesOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
const json = (cookie, method, body) => ({ method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const ai = (tok, method = 'GET', body) => ({ method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

async function loginOrg(email, password) {
  const org = cookiesOf(await fetch(`${base}/o/gamma`, { redirect: 'manual' }));
  const r = await fetch(`${base}/api/team/account-login`, json(org, 'POST', { email, password }));
  assert.equal(r.status, 200);
  return `${org}; ${cookiesOf(r)}`;
}

before(async () => {
  await provisionTenant({ name: 'Gamma', slug: 'gamma', owner: { email: 'own@gamma.test', password: 'motdepasse-gamma' },
    sites: [{ code: 'LYO', name: 'Lyon' }, { code: 'PAR', name: 'Paris' }] });
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
  owner = await loginOrg('own@gamma.test', 'motdepasse-gamma');
});
after(() => srv.close());

test("l'administrateur crée des IA connectées ; le jeton n'est montré qu'une fois", async () => {
  const r = await fetch(`${base}/api/ai-agents`, json(owner, 'POST', {
    name: 'Copilot RH', scopes: { teams: 'write', members: 'write', metrics: 'write', modules: 'read' }, sites: ['ALL'] }));
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.match(j.token, /^pear_gamma_[A-Za-z0-9_-]{40,}$/);
  assert.equal(j.agent.token_hash, undefined);
  tokAll = j.token;
  const r2 = await (await fetch(`${base}/api/ai-agents`, json(owner, 'POST', { name: 'Agent Lyon', scopes: { teams: 'write' }, sites: ['LYO'] }))).json();
  tokLyo = r2.token; agentLyo = r2.agent;
  const list = await (await fetch(`${base}/api/ai-agents`, { headers: { cookie: owner } })).json();
  assert.equal(list.agents.length, 2);
  assert.ok(list.agents.every(a => !a.token_hash && a.status === 'active'));
  assert.match(list.mcp_url, /\/api\/v1\/mcp$/);
  // Sans droit : refusé.
  assert.equal((await fetch(`${base}/api/ai-agents`, json(owner, 'POST', { name: 'Vide', scopes: {} }))).status, 400);
});

test("le jeton suffit : pas de cookie, l'organisation vient du jeton", async () => {
  const me = await (await fetch(`${base}/api/v1/me`, ai(tokAll))).json();
  assert.equal(me.agent.name, 'Copilot RH');
  assert.equal(me.scopes.modules, 'read');
  assert.equal((await fetch(`${base}/api/v1/me`, ai('pear_gamma_' + 'x'.repeat(43)))).status, 401);
  assert.equal((await fetch(`${base}/api/v1/me`)).status, 401);
});

test('équipes et personnes : ajout, équipe, périmètre par site', async () => {
  const add = await fetch(`${base}/api/v1/people`, ai(tokAll, 'POST', { name: 'Awa Diop', site: 'LYO' }));
  assert.equal(add.status, 200);
  assert.equal((await fetch(`${base}/api/v1/people`, ai(tokAll, 'POST', { name: 'Marc Petit', site: 'PAR' }))).status, 200);
  const t = await (await fetch(`${base}/api/v1/teams`, ai(tokAll, 'POST', { site: 'LYO', name: 'Matin', members: ['Awa Diop'] }))).json();
  assert.equal(t.team.site, 'LYO');
  assert.deepEqual(t.team.members, ['Awa Diop']);
  const people = await (await fetch(`${base}/api/v1/people`, ai(tokAll))).json();
  assert.equal(people.people.find(p => p.name === 'Awa Diop').teams[0].name, 'Matin');
  // L'IA de Lyon ne voit ni ne touche Paris.
  const vus = await (await fetch(`${base}/api/v1/people`, ai(tokLyo))).json();
  assert.deepEqual(vus.people.map(p => p.name), ['Awa Diop']);
  assert.equal((await fetch(`${base}/api/v1/people`, ai(tokLyo, 'POST', { name: 'Zoé', site: 'PAR' }))).status, 403);
  assert.equal((await fetch(`${base}/api/v1/people/Marc%20Petit`, ai(tokLyo, 'PATCH', { site: 'LYO' }))).status, 403);
  // Ni indicateurs ni membres pour elle.
  assert.equal((await fetch(`${base}/api/v1/metrics`, ai(tokLyo))).status, 403);
});

test('garde-fous : pas de suppression, pas de propriétaire ni d’administrateur', async () => {
  assert.equal((await fetch(`${base}/api/v1/people/Awa%20Diop`, ai(tokAll, 'DELETE'))).status, 403);
  const m = await (await fetch(`${base}/api/v1/members`, ai(tokAll))).json();
  const own = m.members.find(x => x.role === 'owner');
  assert.equal((await fetch(`${base}/api/v1/members/${own.user_id}`, ai(tokAll, 'PATCH', { role: 'agent' }))).status, 403);
  assert.equal((await fetch(`${base}/api/v1/members/${own.user_id}`, ai(tokAll, 'DELETE'))).status, 403);
  assert.equal((await fetch(`${base}/api/v1/members/invites`, ai(tokAll, 'POST', { email: 'x@gamma.test', role: 'admin' }))).status, 403);
  const inv = await fetch(`${base}/api/v1/members/invites`, ai(tokAll, 'POST', { email: 'lea@gamma.test', role: 'agent', send_email: false }));
  assert.equal(inv.status, 200);
  // Modules : lecture seulement.
  assert.equal((await fetch(`${base}/api/v1/modules`, ai(tokAll))).status, 200);
  assert.equal((await fetch(`${base}/api/v1/modules/ideas`, ai(tokAll, 'PUT', { active: false }))).status, 403);
});

test('indicateurs : création, saisie, journal avec avant et après', async () => {
  const c = await (await fetch(`${base}/api/v1/metrics`, ai(tokAll, 'POST', { label: 'Ventes', target: 100, freq: 'week' }))).json();
  const id = c.metric.id;
  assert.equal((await fetch(`${base}/api/v1/metrics/${id}/entries`, ai(tokAll, 'POST', { entries: [{ date: '2026-12-21', value: 42 }] }))).status, 200);
  const u = await (await fetch(`${base}/api/v1/metrics/${id}`, ai(tokAll, 'PATCH', { target: 120 }))).json();
  assert.equal(u.metric.target, 120);
  assert.equal((await fetch(`${base}/api/v1/metrics/${id}`, ai(tokAll, 'DELETE'))).status, 403);
  const log = await (await fetch(`${base}/api/ai-agents/activity`, { headers: { cookie: owner } })).json();
  const upd = log.find(e => e.action === 'metric.updated');
  assert.equal(upd.actor, 'IA · Copilot RH');
  assert.equal(upd.actor_kind, 'ia');
  assert.equal(upd.details.before.target, 100);
  assert.equal(upd.details.after.target, 120);
  assert.ok(log.some(e => e.action === 'person.added'));
  // Le journal de l'organisation le montre aussi.
  const org = await (await fetch(`${base}/api/platform/activity`, { headers: { cookie: owner } })).json();
  assert.ok(org.some(e => e.action === 'team.created' && e.actor_kind === 'ia'));
});

test('MCP : initialisation, outils selon les droits, appel', async () => {
  const rpc = (tok, body) => fetch(`${base}/api/v1/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) });
  const init = await (await rpc(tokAll, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })).json();
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'pear');
  assert.equal((await rpc(tokAll, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const tools = (await (await rpc(tokAll, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json()).result.tools.map(t => t.name);
  assert.ok(tools.includes('list_metrics'));
  assert.ok(!tools.includes('set_module'));          // modules en lecture seule
  const lyo = (await (await rpc(tokLyo, { jsonrpc: '2.0', id: 3, method: 'tools/list' })).json()).result.tools.map(t => t.name);
  assert.ok(!lyo.includes('list_metrics'));
  const call = await (await rpc(tokAll, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_teams', arguments: { site: 'LYO' } } })).json();
  assert.equal(call.result.isError, false);
  assert.equal(call.result.structuredContent.teams[0].name, 'Matin');
  const refus = await (await rpc(tokAll, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'set_module', arguments: { id: 'ideas', active: false } } })).json();
  assert.equal(refus.result.isError, true);
  assert.equal((await rpc('nope', { jsonrpc: '2.0', id: 6, method: 'tools/list' })).status, 401);
});

test('révocation : le jeton ne marche plus, tout de suite', async () => {
  const r = await fetch(`${base}/api/ai-agents/${agentLyo.id}`, json(owner, 'DELETE'));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).agent.status, 'revoked');
  assert.equal((await fetch(`${base}/api/v1/me`, ai(tokLyo))).status, 401);
  const log = await (await fetch(`${base}/api/ai-agents/activity`, { headers: { cookie: owner } })).json();
  assert.ok(log.some(e => e.action === 'ai.revoked' && e.actor === 'own@gamma.test'));
});

test("un manager n'administre pas les IA connectées", async () => {
  const add = await (await fetch(`${base}/api/platform/members`, json(owner, 'POST', { email: 'mgr@gamma.test', role: 'manager' }))).json();
  const mgr = await loginOrg('mgr@gamma.test', add.temp_password);
  assert.equal((await fetch(`${base}/api/ai-agents`, { headers: { cookie: mgr } })).status, 403);
});
