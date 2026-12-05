// ══════════════════════════════════════════════════════════════
// WEBHOOK STRIPE — POST /api/stripe/webhook
//
// Monté avant express.json : la signature porte sur le corps brut.
// Chaque événement n'est traité qu'une fois (identifiants gardés).
//   checkout.session.completed      → abonnement en place, organisation active
//   customer.subscription.updated   → sièges, offre, statut du paiement
//   customer.subscription.deleted   → abonnement résilié, organisation suspendue
//   invoice.paid / payment_failed   → statut du paiement
// ══════════════════════════════════════════════════════════════
// Montant Stripe (plus petite unité) → unité de la devise.
const minor = (n, cur) => (['xof', 'xaf'].includes(String(cur || '').toLowerCase()) ? n : n / 100);
const express = require('express');
const { registry } = require('../core/backend');
const stripe = require('./stripe');
const billing = require('./billing');
const activity = require('./activity');
const tenants = require('./tenants');

const SEEN_KEY = 'stripe_events';

async function alreadySeen(id) {
  const list = (await registry().getSetting(SEEN_KEY)) || [];
  if (list.includes(id)) return true;
  await registry().setSetting(SEEN_KEY, [id, ...list].slice(0, 500));
  return false;
}

async function tenantFor(obj) {
  const slug = (obj.metadata && obj.metadata.tenant) || obj.client_reference_id;
  if (slug) return registry().getTenant(slug);
  // Facture : retrouver l'organisation par son client Stripe.
  const cus = obj.customer;
  if (!cus) return null;
  const all = await registry().listTenants();
  return all.find(t => t.billing && t.billing.stripe_customer === cus) || null;
}

// Reporte l'état d'un abonnement Stripe sur l'organisation.
async function syncSubscription(t, sub, actor = 'stripe') {
  const item = sub.items && sub.items.data && sub.items.data[0];
  const meta = sub.metadata || {};
  const b = { ...(t.billing || {}) };
  b.stripe_customer = sub.customer;
  b.stripe_subscription = sub.id;
  b.payment_status = sub.status;
  b.cancel_at_period_end = !!sub.cancel_at_period_end;
  b.current_period_end = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
  if (item && item.quantity) b.seats = item.quantity;
  if (billing.planOf(meta.plan)) b.plan = meta.plan;
  if (meta.interval) b.interval = meta.interval === 'year' ? 'year' : 'month';
  const patch = { billing: b, plan: b.plan || t.plan };
  if (['active', 'trialing', 'past_due'].includes(sub.status)) { patch.status = 'active'; patch.trial_ends_at = null; }
  if (['canceled', 'unpaid', 'incomplete_expired'].includes(sub.status)) patch.status = 'suspended';
  await registry().updateTenant(t.slug, patch);
  tenants.invalidate(t.slug);
  return patch;
}

async function handle(evt) {
  const o = evt.data && evt.data.object;
  if (!o) return;
  if (evt.type === 'checkout.session.completed' && o.mode === 'subscription') {
    const t = await tenantFor(o);
    if (!t) return;
    const sub = await stripe.getSubscription(o.subscription);
    await syncSubscription(t, sub);
    await activity.log(t.slug, 'stripe', 'billing.subscribed', { seats: t.billing && t.billing.seats, plan: (sub.metadata || {}).plan });
    await activity.log(null, 'stripe', 'tenant.subscribed', { slug: t.slug });
    return;
  }
  if (evt.type === 'customer.subscription.updated' || evt.type === 'customer.subscription.created') {
    const t = await tenantFor(o);
    if (t) await syncSubscription(t, o);
    return;
  }
  if (evt.type === 'customer.subscription.deleted') {
    const t = await tenantFor(o);
    if (!t) return;
    await syncSubscription(t, { ...o, status: 'canceled' });
    await activity.log(t.slug, 'stripe', 'billing.canceled', {});
    await activity.log(null, 'stripe', 'tenant.canceled', { slug: t.slug });
    return;
  }
  if (evt.type === 'invoice.paid' || evt.type === 'invoice.payment_failed') {
    const t = await tenantFor(o);
    if (!t) return;
    const paid = evt.type === 'invoice.paid';
    const b = { ...(t.billing || {}), payment_status: paid ? 'active' : 'past_due' };
    if (paid) b.last_payment = { at: new Date().toISOString(), amount: minor(o.amount_paid || 0, o.currency), currency: o.currency, number: o.number };
    await registry().updateTenant(t.slug, { billing: b });
    tenants.invalidate(t.slug);
    await activity.log(t.slug, 'stripe', paid ? 'billing.paid' : 'billing.payment_failed', { amount: minor(o.amount_paid || o.amount_due || 0, o.currency), currency: o.currency });
  }
}

const router = express.Router();
router.post('/api/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  let evt;
  try { evt = stripe.verifyWebhook(req.body.toString('utf8'), req.get('stripe-signature')); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  try {
    if (!(await alreadySeen(evt.id))) await handle(evt);
    res.json({ received: true });
  } catch (e) {
    console.error('[stripe webhook]', evt.type, e.message);
    // 500 : Stripe renverra l'événement plus tard.
    res.status(500).json({ error: 'Traitement impossible' });
  }
});

module.exports = router;
