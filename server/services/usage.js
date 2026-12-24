// ── USAGE DES PAGES ───────────────────────────────────────────
// Pour chaque page de l'app, le dernier jour où quelqu'un l'a ouverte.
// Rien de plus : ni qui, ni combien de temps. Ça suffit à voir qu'un
// module ne sert pas (suggestions de la semaine, platform/advisor.js).
// Une écriture au plus par page et par jour.
const { FILES } = require('../config/paths');
const { readJSON, writeJSON } = require('../core/store');

const PAGE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function readUsage() {
  const u = readJSON(FILES.usage, null);
  return u && typeof u === 'object' && u.pages ? u : { since: null, pages: {} };
}

function touch(page, now = new Date()) {
  const p = String(page || '').toLowerCase();
  if (!PAGE_RE.test(p)) return false;
  const day = now.toISOString().slice(0, 10);
  const u = readUsage();
  if (u.pages[p] === day) return false;
  u.pages[p] = day;
  if (!u.since) u.since = day;
  writeJSON(FILES.usage, u);
  return true;
}

module.exports = { readUsage, touch };
