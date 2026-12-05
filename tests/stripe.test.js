// Paiement en ligne (Stripe) contre un faux serveur Stripe local :
// page de paiement, webhook signé, sièges synchronisés, portail, résiliation.
const http = require('http');
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
process.env.NO_PROXY = '127.0.0.1,localhost';
delete process.env.STORE;
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { provisionTenant } = require('../server/platform/provision');
const stripe = require('../server/platform/stripe');

let srv, mock, base, owner;
const calls = [];
const sub = { id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, current_period_end: 1893456000,
  metadata: { tenant: 'acme', plan: 'business', interval: 'month' },
  items: { data: [{ id: 'si_1', quantity: 8, price: { id: 'price_1', product: 'prod_1', unit_amount: 1900, recurring: { interval: 'month' } } }] } };
const cookiesOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
const j = (cookie, method, body) => ({ method, headers: { cookie, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

function webhook(evt) {
  const raw = JSON.stringify(evt);
  return fetch(`${base}/api/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': stripe.signForTest(raw, 'whsec_test') }, body: raw });
}

before(async () => {
  mock = http.createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      calls.push({ method: req.method, url: req.url, body: decodeURIComponent(body), auth: req.headers.authorization });
      const send = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/v1/checkout/sessions')) return send({ id: 'cs_1', url: 'https://checkout.stripe.test/cs_1' });
      if (req.url.startsWith('/v1/billing_portal/sessions')) return send({ url: 'https://billing.stripe.test/p_1' });
      if (req.url.startsWith('/v1/prices')) return send({ id: 'price_2' });
      if (req.url.startsWith('/v1/invoices')) return send({ data: [{ id: 'in_1', number: 'PEAR-0001', status: 'paid', total: 15200, currency: 'eur', created: 1764547200, invoice_pdf: 'https://x/pdf', hosted_invoice_url: 'https://x/i' }] });
      if (req.url.startsWith('/v1/subscriptions/sub_1')) return send(sub);
      res.statusCode = 404; send({ error: { message: 'inconnu' } });
    });
  });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  process.env.STRIPE_API_BASE = `http://127.0.0.1:${mock.address().port}`;
  await provisionTenant({ name: 'Acme', slug: 'acme', owner: { email: 'own@acme.test', password: 'motdepasse-acme' } });
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
  const org = cookiesOf(await fetch(`${base}/o/acme`, { redirect: 'manual' }));
  const r = await fetch(`${base}/api/team/account-login`, j(org, 'POST', { email: 'own@acme.test', password: 'motdepasse-acme' }));
  owner = `${org}; ${cookiesOf(r)}`;
});
after(() => { srv.close(); mock.close(); });

test('page de paiement : abonnement, quantité = sièges, retour vers l’espace', async () => {
  const r = await fetch(`${base}/api/platform/billing/checkout`, j(owner, 'POST', { plan: 'business', seats: 8, interval: 'month' }));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).url, 'https://checkout.stripe.test/cs_1');
  const c = calls.find(x => x.url.startsWith('/v1/checkout/sessions'));
  assert.equal(c.auth, 'Bearer sk_test_fake');
  assert.match(c.body, /mode=subscription/);
  assert.match(c.body, /line_items\[0\]\[quantity\]=8/);
  assert.match(c.body, /unit_amount\]=1900/);
  assert.match(c.body, /client_reference_id=acme/);
  assert.match(c.body, /success_url=http:\/\/127\.0\.0\.1:\d+\/o\/acme\/\?billing=ok/);
  const trop = await fetch(`${base}/api/platform/billing/checkout`, j(owner, 'POST', { plan: 'business', seats: 0 }));
  assert.equal(trop.status, 400);
});

test('webhook : signature exigée, abonnement activé une seule fois', async () => {
  const bad = await fetch(`${base}/api/stripe/webhook`, { method: 'POST', headers: { 'Stripe-Signature': 't=1,v1=00' }, body: '{}' });
  assert.equal(bad.status, 400);
  const evt = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', customer: 'cus_1', client_reference_id: 'acme', metadata: { tenant: 'acme' } } } };
  assert.equal((await webhook(evt)).status, 200);
  assert.equal((await webhook(evt)).status, 200);
  const b = await (await fetch(`${base}/api/platform/billing`, { headers: { cookie: owner } })).json();
  assert.equal(b.subscribed, true);
  assert.equal(b.payment_status, 'active');
  assert.equal(b.seats, 8);
  assert.equal(b.trial, false);
  assert.equal(b.stripe_customer, undefined, "l'identifiant client ne sort pas vers l'écran");
  const again = await fetch(`${base}/api/platform/billing/checkout`, j(owner, 'POST', { plan: 'business', seats: 8 }));
  assert.equal(again.status, 409);
});

test('sièges ajoutés : Stripe mis à jour au prorata ; portail et factures', async () => {
  const n = calls.length;
  const r = await fetch(`${base}/api/platform/billing`, j(owner, 'PUT', { seats: 12 }));
  assert.equal(r.status, 200);
  const up = calls.slice(n).find(x => x.method === 'POST' && x.url === '/v1/subscriptions/sub_1');
  assert.ok(up, 'abonnement Stripe mis à jour');
  assert.match(up.body, /items\[0\]\[quantity\]=12/);
  assert.match(up.body, /proration_behavior=create_prorations/);
  const p = await (await fetch(`${base}/api/platform/billing/portal`, j(owner, 'POST'))).json();
  assert.equal(p.url, 'https://billing.stripe.test/p_1');
  const inv = await (await fetch(`${base}/api/platform/billing/invoices`, { headers: { cookie: owner } })).json();
  assert.equal(inv[0].number, 'PEAR-0001');
  assert.equal(inv[0].total, 152);
});

test('paiement en échec puis résiliation : espace suspendu', async () => {
  await webhook({ id: 'evt_2', type: 'invoice.payment_failed', data: { object: { customer: 'cus_1', amount_due: 22800, currency: 'eur' } } });
  let b = await (await fetch(`${base}/api/platform/billing`, { headers: { cookie: owner } })).json();
  assert.equal(b.payment_status, 'past_due');
  await webhook({ id: 'evt_3', type: 'customer.subscription.deleted', data: { object: { ...sub } } });
  const { registry } = require('../server/core/backend');
  const t = await registry().getTenant('acme');
  assert.equal(t.status, 'suspended');
  assert.equal(t.billing.payment_status, 'canceled');
});

test('espace suspendu par résiliation : le propriétaire peut repayer depuis /reactiver', async () => {
  const org = cookiesOf(await fetch(`${base}/o/acme`, { redirect: 'manual' }));
  const home = await fetch(`${base}/`, { headers: { cookie: org }, redirect: 'manual' });
  assert.equal(home.status, 302);
  assert.equal(home.headers.get('location'), '/reactiver');
  assert.equal((await fetch(`${base}/reactiver`, { headers: { cookie: org } })).status, 200);
  assert.equal((await fetch(`${base}/api/tickets`, { headers: { cookie: owner } })).status, 402, 'le reste reste fermé');
  const lr = await fetch(`${base}/api/team/account-login`, j(org, 'POST', { email: 'own@acme.test', password: 'motdepasse-acme' }));
  assert.equal(lr.status, 200);
  const c2 = `${org}; ${cookiesOf(lr)}`;
  const b = await (await fetch(`${base}/api/platform/billing`, { headers: { cookie: c2 } })).json();
  assert.equal(b.payment_status, 'canceled');
  const n = calls.length;
  const co = await fetch(`${base}/api/platform/billing/checkout`, j(c2, 'POST', { plan: 'business', seats: 8, interval: 'month' }));
  assert.equal(co.status, 200);
  assert.match(calls.slice(n).find(x => x.url.startsWith('/v1/checkout/sessions')).body, /success_url=http:\/\/127\.0\.0\.1:\d+\/o\/acme\/reactiver\?billing=ok/);
  // Paiement confirmé : l'espace rouvre.
  await webhook({ id: 'evt_9', type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_1', customer: 'cus_1', client_reference_id: 'acme', metadata: { tenant: 'acme' } } } });
  assert.equal((await fetch(`${base}/`, { headers: { cookie: c2 }, redirect: 'manual' })).status, 200);
});
