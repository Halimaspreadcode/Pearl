// Mot de passe oublié : demande de lien (sans dire si le compte existe),
// lien signé à usage unique, nouveau mot de passe accepté à la connexion.
const { useTempDataDir } = require('./helpers/data-dir');
process.env.MULTI_TENANT = '1';
process.env.PEARL_TENANT_URLS = 'path';
process.env.PEARL_BASE_DOMAIN = 'pear-demo.vercel.app';
process.env.PEARL_SESSION_SECRET = 'test';
process.env.AUTH_PROVIDER = 'local';
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'SMTP_PORT', 'STORE']) delete process.env[k];
useTempDataDir({});

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { createApp } = require('../server/app');

let srv, base, smtp, mails = [];
const post = (url, body, cookie = '') => fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
const cookiesOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');

// Relais SMTP minimal : accepte tout et garde le corps des messages.
function fakeSmtp() {
  return net.createServer(sock => {
    let data = false, buf = '';
    sock.write('220 test ESMTP\r\n');
    sock.on('data', chunk => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') { data = false; sock.write('250 OK\r\n'); } else mails[mails.length - 1] += line + '\n';
          continue;
        }
        if (/^EHLO/i.test(line)) sock.write('250-test\r\n250 OK\r\n');
        else if (/^DATA/i.test(line)) { data = true; mails.push(''); sock.write('354 go\r\n'); }
        else if (/^QUIT/i.test(line)) { sock.write('221 bye\r\n'); sock.end(); }
        else sock.write('250 OK\r\n');
      }
    });
  });
}

before(async () => {
  const app = createApp();
  await new Promise(r => { srv = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${srv.address().port}`;
  smtp = fakeSmtp();
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  const r = await post('/api/platform/signup', { org_name: 'Oubli SA', slug: 'oubli', email: 'awa@oubli.test', password: 'ancien-motdepasse', full_name: 'Awa' });
  assert.equal(r.status, 201);
});
after(() => { srv.close(); smtp.close(); });

test('sans envoi d’emails configuré : réponse claire, pas de faux succès', async () => {
  const r = await post('/api/platform/password/forgot', { email: 'awa@oubli.test' });
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /administrateur/);
});

test('page servie sur le site et dans un espace', async () => {
  assert.equal((await fetch(`${base}/mot-de-passe-oublie`)).status, 200);
  const org = cookiesOf(await fetch(`${base}/o/oubli`, { redirect: 'manual' }));
  const r = await fetch(`${base}/mot-de-passe?t=x`, { headers: { cookie: org } });
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Nouveau mot de passe/);
});

test('lien par email, nouveau mot de passe, lien à usage unique', async () => {
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(smtp.address().port);
  process.env.SMTP_FROM = 'pear@test.local';
  try {
    // Compte inconnu : même réponse, aucun email.
    let r = await post('/api/platform/password/forgot', { email: 'personne@oubli.test' });
    assert.equal(r.status, 200);
    assert.equal(mails.length, 0);

    r = await post('/api/platform/password/forgot', { email: 'AWA@oubli.test' });
    assert.equal(r.status, 200);
    assert.equal(mails.length, 1);
    // Corps texte en base64 (mime.js) : décodé avant d'y chercher le lien.
    const b64 = /Content-Transfer-Encoding: base64\n\n([A-Za-z0-9+/=\n]+)/.exec(mails[0]);
    const body = b64 ? Buffer.from(b64[1].replace(/\n/g, ''), 'base64').toString('utf8') : mails[0];
    const m = /\/mot-de-passe\?t=([A-Za-z0-9_.%-]+)/.exec(body);
    assert.ok(m, 'lien présent dans l’email');
    const token = decodeURIComponent(m[1]);

    r = await post('/api/platform/password/reset', { token, password: 'court' });
    assert.equal(r.status, 400);
    r = await post('/api/platform/password/reset', { token, password: 'nouveau-motdepasse' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).email, 'awa@oubli.test');
    r = await post('/api/platform/password/reset', { token, password: 'encore-un-autre' });
    assert.equal(r.status, 400, 'lien déjà utilisé');

    assert.equal((await post('/api/platform/login', { email: 'awa@oubli.test', password: 'ancien-motdepasse' })).status, 401);
    assert.equal((await post('/api/platform/login', { email: 'awa@oubli.test', password: 'nouveau-motdepasse' })).status, 200);
  } finally { delete process.env.SMTP_HOST; delete process.env.SMTP_PORT; delete process.env.SMTP_FROM; }
});

test('jeton falsifié ou d’un autre usage refusé', async () => {
  const accounts = require('../server/platform/accounts');
  const handoff = accounts.signToken({ uid: 'x', email: 'awa@oubli.test', tenant: 'oubli', purpose: 'handoff' });
  assert.equal((await post('/api/platform/password/reset', { token: handoff, password: 'nouveau-motdepasse-2' })).status, 400);
  assert.equal((await post('/api/platform/password/reset', { token: 'abc.def', password: 'nouveau-motdepasse-2' })).status, 400);
});
