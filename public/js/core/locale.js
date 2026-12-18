// ── TIMEZONE + LANGUAGE ──────────────────────────────────────
// The platform always operates in UTC+0 - no per-user offset.
// L'interface est en anglais : dates, jours et mois doivent suivre, sinon
// le tableau de bord affiche « lundi 16 août » sous un titre anglais.
// Le sélecteur de langue n'existe plus dans la page ; on ignore donc une
// préférence « fr » qui traînerait encore dans localStorage — sans quoi
// les anciens postes resteraient en dates françaises indéfiniment.
const LOCALE_MAP = { fr: 'fr-FR', en: 'en-GB' };
let currentLang      = window.PEAR_LANG || 'fr';
const currentUTCOffset = '+0';

function _currentTZ() {
  return 'UTC';
}

function applyLang(val) {
  currentLang = val;
  localStorage.setItem('fo-lang2', val);
  ['lang-select', 'lang-select-sb'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = val;
  });
  const active = document.querySelector('.nav-item.active');
  if (active && active.dataset.page) window.renderPage(active.dataset.page);
}

// ── PÉRIMÈTRE (SITE ACTIF) ───────────────────────────────────
// Un code de site de l'organisation, ou 'ALL'. Le nom « country » est
// historique : un site peut être un pays, une ville, une agence…
let currentCountry = localStorage.getItem('pearl-active-country') || 'ALL';

function getActiveCountry() {
  // Un site retiré de la configuration ne reste pas sélectionné.
  if (currentCountry !== 'ALL' && typeof isSiteCode === 'function' && siteList().length && !isSiteCode(currentCountry)) currentCountry = 'ALL';
  return currentCountry;
}

function _applyCountryNav() {
  const siteLink   = document.querySelector('.nav-item[data-page="site"]');
  const globalLink = document.querySelector('.nav-item[data-page="global"]');
  const scope = getActiveCountry();
  // Un seul tracker dans la barre : celui du site choisi, ou la vue de
  // tous les sites. Avec un seul site, la vue globale n'apporte rien.
  const unSite = siteList().length <= 1;
  let cible = scope === 'ALL' && !unSite ? 'global' : 'site';
  if (typeof navAllowedPages === 'function' && typeof navPageVisible === 'function') {
    const canAdmin = typeof AdminSession !== 'undefined' && AdminSession.active;
    const allowed = navAllowedPages();
    const permis = ['site', 'global'].filter(t => navPageVisible(t, allowed, canAdmin));
    if (permis.length && !permis.includes(cible)) cible = permis[0];
  }
  if (siteLink)   siteLink.style.display   = cible === 'site' ? '' : 'none';
  if (globalLink) globalLink.style.display = cible === 'global' ? '' : 'none';
  const lbl = document.getElementById('sb-site-label');
  if (lbl) lbl.textContent = siteList().length > 1 ? `Tickets · ${siteName(activeSiteKey())}` : 'Tickets';
  const page = _currentPageId();
  if (['site', 'global'].includes(page) && page !== cible) window.renderPage(cible);
}

function _syncCountryDot() {
  const scope = getActiveCountry();
  document.querySelectorAll('#country-toggle .site-opt').forEach(btn => {
    const on = btn.dataset.scope === scope;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const v = document.getElementById('site-pick-v');
  if (v) v.textContent = scope === 'ALL' ? 'All sites' : siteName(scope);
}

// Sélecteur de site : un bouton qui dit le site affiché (« Site · Dakar »)
// et ouvre la liste des sites, nom et code écrits en clair. Plus de
// pastilles de couleur seules. Masqué avec un seul site.
function renderCountryToggle() {
  const box = document.getElementById('country-toggle');
  if (!box) return;
  const sites = siteList();
  // Visible dès qu'un site existe : on voit où l'on est, et on sait où
  // en ajouter un. Rien sans site du tout.
  box.style.display = sites.length ? '' : 'none';
  box.classList.add('site-picker');
  const opt = (scope, name, code) => `<button type="button" class="site-opt" role="option" data-scope="${esc(scope)}" onclick="pickSite('${esc(scope)}')">`
    + `<span class="so-name">${esc(name)}</span>${code ? `<span class="so-code">${esc(code)}</span>` : ''}`
    + '<svg class="ion so-check" aria-hidden="true" viewBox="0 0 512 512"><path d="M416 128 192 384l-96-96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg></button>';
  box.innerHTML = '<button type="button" class="site-pick" id="site-pick-btn" aria-haspopup="listbox" aria-expanded="false" onclick="toggleSitePicker(event)">'
    + '<svg class="ion sp-ico" aria-hidden="true" viewBox="0 0 512 512"><path d="M256 48c-79.5 0-144 61.39-144 137 0 87 96 224.87 131.25 272.49a15.77 15.77 0 0 0 25.5 0C304 409.89 400 272.07 400 185c0-75.61-64.5-137-144-137" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><circle cx="256" cy="192" r="48" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>'
    + '<span class="sp-txt"><span class="sp-k">' + 'Site' + '</span><span class="sp-v" id="site-pick-v"></span></span>'
    + '<svg class="ion sp-chev" aria-hidden="true" viewBox="0 0 512 512"><path d="m112 184 144 144 144-144" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="48"/></svg></button>'
    + '<div class="site-menu" id="site-menu" role="listbox" aria-label="Site" hidden>'
    + (sites.length > 1 ? opt('ALL', 'All sites', '') : '')
    + sites.map(s => { const n = siteName(s.code); return opt(s.code, n, n !== s.code ? s.code : ''); }).join('')
    + '<button type="button" class="site-manage" onclick="toggleSitePicker(null,false);window.PearSettings&&PearSettings.open(\'cfg-general\')">'
    + '<svg class="ion" aria-hidden="true" viewBox="0 0 512 512"><path d="M256 112v288M400 256H112" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>'
    + 'Manage sites' + '</button>'
    + '</div>';
  _syncCountryDot();
  _applyCountryNav();
}

function toggleSitePicker(e, force) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('site-menu'), btn = document.getElementById('site-pick-btn');
  if (!menu || !btn) return;
  const open = force != null ? force : menu.hidden;
  menu.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) { const a = menu.querySelector('.site-opt.active') || menu.querySelector('.site-opt'); if (a) a.focus(); }
}
function pickSite(scope) {
  toggleSitePicker(null, false);
  setActiveCountry(scope);
  const btn = document.getElementById('site-pick-btn');
  if (btn) btn.focus();
}
document.addEventListener('click', e => {
  const menu = document.getElementById('site-menu');
  if (menu && !menu.hidden && !e.target.closest('#country-toggle')) toggleSitePicker(null, false);
});
document.addEventListener('keydown', e => {
  const menu = document.getElementById('site-menu');
  if (!menu || menu.hidden) return;
  if (e.key === 'Escape') { toggleSitePicker(null, false); const b = document.getElementById('site-pick-btn'); if (b) b.focus(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const items = [...menu.querySelectorAll('.site-opt')];
    const i = items.indexOf(document.activeElement);
    const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    if (n) n.focus();
  }
});

function _syncCountryDropdowns() {
  const auditSel  = document.getElementById('audit-filter-tracker');
  const scope = getActiveCountry();
  if (scope === 'ALL') {
    if (auditSel)  { auditSel.value  = '';     auditSel.style.display  = 'none'; }
    return;
  }
  if (auditSel)  { auditSel.value  = scope; auditSel.style.display = 'none'; }
}

// Page réellement affichée. La classe .active de la barre latérale ne
// suffit pas : les rubriques de Configuration s'ouvrent depuis la Vue
// d'ensemble et n'ont pas d'entrée de menu, donc .active y reste sur
// « Vue d'ensemble ». On se fie d'abord à la page portant .page.active
// dans le document, puis à la dernière page mémorisée.
function _currentPageId() {
  const el = document.querySelector('.page.active');
  if (el && el.id && el.id.startsWith('page-')) return el.id.slice(5);
  try { return localStorage.getItem('pearl-last-page') || ''; } catch (_) { return ''; }
}

function setActiveCountry(val, opts) {
  const v = String(val || '').toUpperCase();
  currentCountry = isSiteCode(v) ? v : 'ALL';
  localStorage.setItem('pearl-active-country', currentCountry);
  if (opts && opts.silent) { _syncCountryDot(); return; }
  _applyCountryNav();
  _syncCountryDropdowns();
  _syncCountryDot();
  // On réaffiche la page en cours pour qu'elle recalcule avec le nouveau
  // périmètre — sans changer de page, ce qui renvoyait jusqu'ici
  // l'utilisateur sur « Vue d'ensemble » depuis toute rubrique admin.
  const page = _currentPageId();
  if (page) window.renderPage(page);
}

function getLangConfig() {
  const tz = _currentTZ() || 'UTC';
  return { locale: LOCALE_MAP[currentLang] || 'fr-FR', tz };
}

// Format a date ISO string in UTC
function _fmtWithOffset(iso, opts) {
  if (!iso) return '-';
  const locale = LOCALE_MAP[currentLang] || 'fr-FR';
  return new Date(iso).toLocaleString(locale, { timeZone: 'UTC', ...opts });
}

function fmtDate(iso, opts) {
  return _fmtWithOffset(iso, opts);
}
function fmtDtShort(iso) {
  return fmtDate(iso, { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

