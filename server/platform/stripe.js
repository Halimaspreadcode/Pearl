// ══════════════════════════════════════════════════════════════
// PAIEMENTS — STRIPE
//
// Abonnement au siège payé par carte (ou prélèvement SEPA si activé dans
// Stripe) :
//   1. le propriétaire choisit offre + sièges, Pear ouvre une page de
//      paiement Stripe (Checkout, mode abonnement, quantité = sièges) ;
//   2. Stripe prévient Pear par webhook : l'organisation passe « active »,
//      Pear garde les identifiants client et abonnement ;
//   3. ensuite, un changement de sièges ou d'offre met à jour l'abonnement
//      Stripe (au prorata) ; carte, factures et résiliation se gèrent dans
//      le portail client Stripe ;
//   4. paiement en échec ou abonnement résilié : Pear le reflète
//      (past_due, puis suspension à la résiliation).
//
// Configuration (variables d'environnement) :
//   STRIPE_SECRET_KEY        sk_live_… ou sk_test_…
//   STRIPE_WEBHOOK_SECRET    whsec_… (point de terminaison /api/stripe/webhook)
//   STRIPE_CURRENCY          eur par défaut
//   STRIPE_API_BASE          (tests) autre adresse que https://api.stripe.com
// Pas de SDK : quelques appels HTTPS, signature des webhooks vérifiée ici.
// ══════════════════════════════════════════════════════════════
const crypto = require('crypto');
const { request } = require('../core/http-client');

const enabled = () => !!process.env.STRIPE_SECRET_KEY;
const base = () => String(process.env.STRIPE_API_BASE || 'https://api.stripe.com').replace(/\/+$/, '');
const billing = () => require('./billing');
// Devise de l'organisation (billing.currency), sinon STRIPE_CURRENCY.
const currency = cur => String(cur || process.env.STRIPE_CURRENCY || 'eur').toLowerCase();
const err = (msg, status = 502) => Object.assign(new Error(msg), { status });

// Encodage « form » imbriqué de l'API Stripe : a[b][0][c]=v
function form(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(x)}`)));
    else if (typeof v === 'object') form(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}

async function api(method, path, params, idem) {
  if (!enabled()) throw err('Paiement en ligne non configuré (STRIPE_SECRET_KEY absent).', 503);
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Stripe-Version': '2024-06-20' };
  let url = `${base()}/v1${path}`, body;
  const qs = params ? form(params).join('&') : '';
  if (method === 'GET') { if (qs) url += `?${qs}`; } else { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = qs; }
  if (idem) headers['Idempotency-Key'] = idem;
  const r = await request(url, { method, headers, body });
  if (r.status >= 300) {
    const m = (r.json && r.json.error && r.json.error.message) || `HTTP ${r.status}`;
    console.error('[stripe]', method, path, r.status, m);
    throw err(`Paiement : ${m}`, r.status === 402 ? 402 : 502);
  }
  return r.json;
}

// Prix unitaire dans la plus petite unité de la devise (centimes ; franc CFA
// sans centimes) et intervalle Stripe pour une offre.
function linePrice(plan, interval, cur) {
  const B = billing();
  const code = currency(cur).toUpperCase();
  const yearly = interval === 'year';
  const monthly = B.planPrice(plan, code);
  const major = yearly ? B.roundIn(monthly * (1 - 0.2), code) * 12 : monthly;
  const unit = (B.CURRENCIES[code] || {}).zero ? Math.round(major) : Math.round(major * 100);
  return { currency: currency(cur), unit_amount: unit, recurring: { interval: yearly ? 'year' : 'month' },
    product_data: { name: `Pear ${plan.label}`, metadata: { plan: plan.id } } };
}

// Page de paiement : abonnement, quantité = sièges.
async function createCheckout({ tenant, plan, seats, interval, currency: cur, email, customer, successUrl, cancelUrl }) {
  return api('POST', '/checkout/sessions', {
    mode: 'subscription',
    customer: customer || undefined,
    customer_email: customer ? undefined : email,
    // Client déjà connu (reprise d'abonnement) : Stripe met à jour son nom
    // et son adresse depuis la page de paiement (exigé avec la collecte TVA).
    customer_update: customer ? { name: 'auto', address: 'auto' } : undefined,
    client_reference_id: tenant.slug,
    line_items: [{ quantity: seats, price_data: linePrice(plan, interval, cur) }],
    subscription_data: { metadata: { tenant: tenant.slug, plan: plan.id, interval } },
    metadata: { tenant: tenant.slug, plan: plan.id, interval },
    allow_promotion_codes: 'true',
    billing_address_collection: 'required',
    tax_id_collection: { enabled: 'true' },
    locale: 'auto',
    success_url: successUrl,
    cancel_url: cancelUrl,
  });
}

async function portal({ customer, returnUrl }) {
  return api('POST', '/billing_portal/sessions', { customer, return_url: returnUrl });
}

async function getSubscription(id) { return api('GET', `/subscriptions/${encodeURIComponent(id)}`); }

// Changement de sièges ou d'offre : nouvel article au prix de l'offre,
// au prorata. Stripe ne modifie pas un prix existant : on en crée un.
async function updateSubscription(id, { plan, seats, interval, currency: cur }) {
  const sub = await getSubscription(id);
  const item = sub.items && sub.items.data && sub.items.data[0];
  if (!item) throw err('Abonnement Stripe sans article.');
  const params = { proration_behavior: 'create_prorations', metadata: { plan: plan.id, interval } };
  const samePrice = item.price && item.price.unit_amount === linePrice(plan, interval, cur).unit_amount
    && item.price.recurring && item.price.recurring.interval === (interval === 'year' ? 'year' : 'month');
  if (samePrice) params.items = [{ id: item.id, quantity: seats }];
  else {
    const price = await api('POST', '/prices', { currency: currency(cur), unit_amount: linePrice(plan, interval, cur).unit_amount,
      recurring: { interval: interval === 'year' ? 'year' : 'month' }, product: item.price.product, metadata: { plan: plan.id } });
    params.items = [{ id: item.id, price: price.id, quantity: seats }];
  }
  return api('POST', `/subscriptions/${encodeURIComponent(id)}`, params);
}

async function listInvoices(customer) {
  const r = await api('GET', '/invoices', { customer, limit: 12 });
  return (r.data || []).map(i => ({ id: i.id, number: i.number, status: i.status, total: ['xof', 'xaf'].includes(i.currency) ? i.total : i.total / 100, currency: i.currency,
    created: new Date(i.created * 1000).toISOString(), pdf: i.invoice_pdf, url: i.hosted_invoice_url }));
}

// Signature « Stripe-Signature: t=…,v1=… » (HMAC SHA-256 de « t.corps »).
function verifyWebhook(raw, header, secret = process.env.STRIPE_WEBHOOK_SECRET, toleranceS = 300) {
  if (!secret) throw err('STRIPE_WEBHOOK_SECRET absent.', 500);
  const parts = Object.fromEntries(String(header || '').split(',').map(p => p.split('=')).filter(p => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header || '').split(',').filter(p => p.trim().startsWith('v1=')).map(p => p.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) throw err('Signature absente.', 400);
  if (Math.abs(Date.now() / 1000 - t) > toleranceS) throw err('Signature expirée.', 400);
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  const ok = sigs.some(s => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok) throw err('Signature invalide.', 400);
  return JSON.parse(raw);
}
function signForTest(raw, secret, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
}

module.exports = { enabled, createCheckout, portal, getSubscription, updateSubscription, listInvoices, verifyWebhook, signForTest, linePrice };
