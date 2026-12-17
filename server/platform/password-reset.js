// ══════════════════════════════════════════════════════════════
// MOT DE PASSE OUBLIÉ (libre-service)
//
// Un membre demande un lien par email, puis choisit un nouveau mot de
// passe. Servi sur le site et dans chaque espace (même compte partout) :
// les liens des pages de connexion restent relatifs.
//
// Deux façons d'envoyer le lien :
//   · serveur SMTP de la plateforme (SMTP_USER / SMTP_PASS, SMTP_HOST,
//     SMTP_FROM) : Pear envoie un lien signé, valable 30 minutes et
//     utilisable une seule fois ;
//   · sinon, comptes Supabase : Supabase envoie son propre email de
//     récupération, qui revient sur /mot-de-passe avec un jeton de session.
//
// La réponse à une demande ne dit jamais si l'email a un compte.
// ══════════════════════════════════════════════════════════════
const express = require('express');
const crypto  = require('crypto');
const path    = require('path');
const { authLimiter } = require('../http/security');
const { registry } = require('../core/backend');
const { isMultiTenant } = require('../core/tenant');
const accounts = require('./accounts');

const PAGE = path.join(__dirname, '../../public/platform/mot-de-passe.html');
const TTL_MS = 30 * 60 * 1000;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const enabled = () => isMultiTenant() || process.env.ACCOUNTS === '1';

function smtpConfig() {
  const e = process.env;
  const user = String(e.SMTP_USER || '').trim();
  const host = String(e.SMTP_HOST || (user ? 'smtp.gmail.com' : '')).trim();
  const from = String(e.SMTP_FROM || user).trim();
  if (!host || !from || (user && !e.SMTP_PASS)) return null;
  return { host, port: Number(e.SMTP_PORT) || 587, user, pass: e.SMTP_PASS || '', from, secure: e.SMTP_SECURE === '1' };
}
const canSupabase = () => typeof accounts.provider().recover === 'function';
const mode = () => (smtpConfig() ? 'smtp' : canSupabase() ? 'supabase' : null);

function originOf(req) {
  const host = String(req.headers.host || '').replace(/[^a-zA-Z0-9.:[\]-]/g, '');
  return `${req.protocol === 'https' || req.secure ? 'https' : 'http'}://${host}`;
}

async function sendLink(cfg, to, link) {
  const { smtpSend } = require('../services/mail/smtp');
  const subject = 'Pear · Choisir un nouveau mot de passe';
  const text = `Bonjour,\n\nVous avez demandé à changer le mot de passe de votre compte Pear.\nOuvrez ce lien pour en choisir un nouveau (valable 30 minutes, une seule fois) :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe reste le même.\n\n— Pear\n\n---\nYou asked to reset your Pear password. Open the link above within 30 minutes. If it wasn't you, ignore this email.`;
  await Promise.race([smtpSend(cfg, { to, subject, text }), new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), 10000))]);
}

const r = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => {
  if (!e.status) console.error('[password-reset]', e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Erreur interne' });
});

r.get(['/mot-de-passe-oublie', '/mot-de-passe', '/reset-password'], (req, res, next) => (enabled() ? res.sendFile(PAGE) : next()));

r.post('/api/platform/password/forgot', authLimiter, wrap(async (req, res) => {
  if (!enabled()) throw err('Not found', 404);
  const email = accounts.normEmail(req.body && req.body.email);
  if (!accounts.validEmail(email)) throw err('Adresse email invalide.');
  const how = mode();
  if (!how) throw err("L'envoi d'emails n'est pas encore configuré. Demandez à votre administrateur de réinitialiser votre mot de passe.", 503);
  const back = `${originOf(req)}/mot-de-passe`;
  if (how === 'supabase') {
    // Supabase ne dit pas non plus si le compte existe.
    await accounts.provider().recover(email, back);
    return res.json({ ok: true });
  }
  const u = await accounts.provider().findByEmail(email);
  if (u) {
    const token = accounts.signToken({ uid: u.id, email: u.email, purpose: 'reset', jti: crypto.randomBytes(9).toString('base64url') }, TTL_MS);
    try { await sendLink(smtpConfig(), u.email, `${back}?t=${encodeURIComponent(token)}`); }
    catch (e) { console.warn('[password-reset] envoi impossible :', e.message); throw err("Envoi de l'email impossible pour le moment. Réessayez plus tard.", 502); }
  }
  res.json({ ok: true });
}));

r.post('/api/platform/password/reset', authLimiter, wrap(async (req, res) => {
  if (!enabled()) throw err('Not found', 404);
  const b = req.body || {};
  const bad = accounts.validPassword(b.password);
  if (bad) throw err(bad);
  const expired = () => err('Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.', 400);
  if (b.token) {
    const p = accounts.verifyToken(b.token, 'reset');
    if (!p || !p.uid || !p.jti) throw expired();
    const key = `pwreset_used:${p.jti}`;
    if (await registry().getSetting(key)) throw expired();
    await accounts.provider().setPassword(p.uid, String(b.password));
    await registry().setSetting(key, { at: new Date().toISOString(), exp: p.exp });
    return res.json({ ok: true, email: p.email });
  }
  if (b.access_token && typeof accounts.provider().userFromAccessToken === 'function') {
    const u = await accounts.provider().userFromAccessToken(b.access_token);
    if (!u) throw expired();
    await accounts.provider().setPassword(u.id, String(b.password));
    return res.json({ ok: true, email: u.email });
  }
  throw expired();
}));

module.exports = r;
module.exports._mode = mode;
