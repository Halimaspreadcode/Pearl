// Devise selon la localisation : détection du pays, prix par marché,
// devise fixée à l'inscription, montants Stripe (franc CFA sans centimes).
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
delete process.env.STORE;
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { registry } = require('../server/core/backend');
const billing = require('../server/platform/billing');
const stripe = require('../server/platform/stripe');

let srv, base;
before(async () => {
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => srv.close());

test('pays → devise', () => {
  assert.equal(billing.currencyForCountry('FR'), 'EUR');
  assert.equal(billing.currencyForCountry('SN'), 'XOF');
  assert.equal(billing.currencyForCountry('CM'), 'XAF');
  assert.equal(billing.currencyForCountry('GB'), 'GBP');
  assert.equal(billing.currencyForCountry('JP'), 'USD');
  assert.equal(billing.currencyForCountry(''), null);
  assert.equal(billing.detectCurrency({ headers: { 'accept-language': 'fr-CH,fr;q=0.9' } }).currency, 'CHF');
  assert.equal(billing.detectCurrency({ headers: {} }).currency, 'EUR');
});

test('offres publiques dans la devise du visiteur, choix possible', async () => {
  const sn = await (await fetch(`${base}/api/platform/plans`, { headers: { 'x-vercel-ip-country': 'SN' } })).json();
  assert.equal(sn.currency, 'XOF');
  assert.equal(sn.source, 'ip');
  assert.deepEqual(sn.plans.map(p => p.price), [5900, 12500, 19000]);
  assert.equal(sn.plans[1].year_unit, 10000);
  const us = await (await fetch(`${base}/api/platform/plans?currency=usd`, { headers: { 'x-vercel-ip-country': 'SN' } })).json();
  assert.equal(us.currency, 'USD');
  assert.equal(us.plans[1].price, 21);
  const eu = await (await fetch(`${base}/api/platform/plans`)).json();
  assert.equal(eu.currency, 'EUR');
  assert.equal(eu.plans[1].price, 19);
});

test('inscription : devise de l’organisation selon le pays, prix et Stripe cohérents', async () => {
  const r = await fetch(`${base}/api/platform/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vercel-ip-country': 'CI' },
    body: JSON.stringify({ org_name: 'Abidjan Services', slug: 'abidjan', pack: 'generic', email: 'own@abidjan.test', password: 'motdepasse-abidjan' }) });
  assert.equal(r.status, 201);
  const t = await registry().getTenant('abidjan');
  assert.equal(t.billing.currency, 'XOF');
  const b = billing.summary(t, [{ role: 'owner' }], []);
  assert.equal(b.currency, 'XOF');
  assert.equal(b.price.unit, 12500);
  assert.equal(b.price.monthly, 62500);
  assert.ok(b.price.monthly_eur > 90 && b.price.monthly_eur < 100);
  const plan = billing.planOf('business');
  assert.deepEqual([stripe.linePrice(plan, 'month', 'XOF').unit_amount, stripe.linePrice(plan, 'month', 'XOF').currency], [12500, 'xof']);
  assert.equal(stripe.linePrice(plan, 'year', 'XOF').unit_amount, 120000);
  assert.equal(stripe.linePrice(plan, 'month', 'USD').unit_amount, 2100);
  assert.equal(stripe.linePrice(plan, 'year', 'EUR').unit_amount, 18240);
});

test('devise modifiable tant qu’aucun abonnement n’est en cours', () => {
  const t = { slug: 'x', status: 'trial', billing: { currency: 'EUR' } };
  assert.equal(billing.applyChange(t, [], [], { currency: 'gbp' }).next.currency, 'GBP');
  assert.throws(() => billing.applyChange(t, [], [], { currency: 'JPY' }), /Devise/);
  const paid = { slug: 'y', status: 'active', billing: { currency: 'EUR', stripe_subscription: 'sub_1' } };
  assert.throws(() => billing.applyChange(paid, [], [], { currency: 'USD' }), e => e.status === 409);
});
