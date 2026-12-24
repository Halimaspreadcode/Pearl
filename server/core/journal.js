// ══════════════════════════════════════════════════════════════
// JOURNAL DES CHANGEMENTS
//
// Qui a changé quoi dans l'organisation, personne ou IA, avec l'état
// avant et après. Il s'appuie sur le journal d'activité de
// l'organisation (platform/activity.js), que l'écran Organisation lit déjà.
//
//   journal(req, 'metric.updated', { id, label }, { before, after })
//
// L'auteur vient de la requête, jamais du corps : l'IA connectée
// (req.aiAgent), sinon le compte, sinon l'identité de session.
// ══════════════════════════════════════════════════════════════
const activity = require('../platform/activity');
const { tenantOrNull } = require('./tenant');

function auteur(req) {
  const a = req && req.aiAgent;
  if (a) return { actor: `IA · ${a.name}`, meta: { actor_kind: 'ia', agent_id: a.id, via: req.aiVia || 'api' } };
  const acct = req && req.account;
  if (acct && acct.email) return { actor: acct.email, meta: { actor_kind: 'personne', via: 'app' } };
  const q = req && (req.qui || null);
  const name = q && q.name && !q.lecture ? q.name : (req && require('../auth/identity').estAdmin(req) ? 'Admin' : null);
  return { actor: name || 'inconnu', meta: { actor_kind: 'personne', via: 'app' } };
}

// Ne casse jamais la requête : un journal indisponible est signalé en
// console, l'action reste faite.
function journal(req, action, details = {}, diff = null) {
  try {
    const slug = (req && req.tenant && req.tenant.slug) || tenantOrNull();
    if (!slug) return Promise.resolve();
    const { actor, meta } = auteur(req);
    const d = { ...details };
    if (diff && diff.before !== undefined) d.before = diff.before;
    if (diff && diff.after !== undefined) d.after = diff.after;
    return activity.log(slug, actor, action, d, meta);
  } catch (e) {
    console.warn('[journal]', e.message);
    return Promise.resolve();
  }
}

module.exports = { journal, auteur };
