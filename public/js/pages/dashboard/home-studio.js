// ══════════════════════════════════════════════════════════════
// STUDIO DU TABLEAU DE BORD — composer son accueil en glisser-déposer
//
// S'ouvre tout seul la première fois qu'un administrateur arrive sur un
// tableau de bord jamais composé, puis depuis « Personnaliser ».
//   · à gauche, la réserve de blocs (avec un aperçu dessiné) ;
//   · à droite, la toile : les vrais blocs, avec les vraies données.
// On glisse un bloc de la réserve vers la toile, on réordonne sur la toile,
// on le renvoie vers la réserve pour le retirer. Un clic ajoute aussi.
// Glisser au pointeur (souris, doigt, stylet) : un fantôme suit le pointeur,
// une place se creuse dans la grille et les voisins glissent (FLIP).
// ══════════════════════════════════════════════════════════════
const HS = { open: false, draft: [], q: '', drag: null };
const _hsT = s => (window.pearTr ? window.pearTr(s) : s);
const _hsReduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const _hsSeenKey = () => `pear-home-studio:${(window.PearlOrg && PearlOrg.tenant && PearlOrg.tenant.slug) || 'local'}`;

// Aperçus dessinés de chaque type de bloc (traits fins, couleur poire).
const _hsArt = {
  metric: '<text x="10" y="34" class="n">128k</text><path class="a" d="M74 36l10-8 8 4 12-12 10 6"/><rect class="r" x="10" y="44" width="104" height="4" rx="2"/><rect class="g" x="10" y="44" width="70" height="4" rx="2"/>',
  'metric-trend': [14, 22, 18, 28, 24, 34, 30, 40].map((h, i) => `<rect class="${i === 7 ? 'g' : 'r'}" x="${10 + i * 13}" y="${50 - h}" width="8" height="${h}" rx="2"/>`).join('') + '<path class="d" d="M8 18h108"/>',
  'metrics-table': [14, 26, 38, 50].map(y => `<rect class="r" x="10" y="${y - 4}" width="54" height="4" rx="2"/><rect class="r" x="84" y="${y - 4}" width="30" height="4" rx="2"/>`).join(''),
  'team-today': [0, 1, 2, 3].map(i => `<circle class="${i ? 'r' : 'g'}" cx="${22 + i * 16}" cy="24" r="9"/>`).join('') + '<rect class="r" x="10" y="44" width="60" height="4" rx="2"/>',
  absences: '<text x="10" y="34" class="n">4%</text><rect class="r" x="10" y="44" width="104" height="4" rx="2"/><rect class="o" x="10" y="44" width="22" height="4" rx="2"/>',
  'upcoming-absences': [16, 30, 44].map((y, i) => `<circle class="${i ? 'r' : 'g'}" cx="16" cy="${y}" r="5"/><rect class="r" x="28" y="${y - 2}" width="${50 - i * 8}" height="4" rx="2"/><rect class="r" x="96" y="${y - 2}" width="18" height="4" rx="2"/>`).join(''),
  tasks: '<circle class="ring" cx="34" cy="30" r="16"/><path class="ga" d="M34 14a16 16 0 1 1-15.2 21"/><rect class="r" x="62" y="22" width="50" height="4" rx="2"/><rect class="r" x="62" y="34" width="34" height="4" rx="2"/>',
  'team-performance': [14, 28, 42].map((y, i) => `<rect class="r" x="10" y="${y - 3}" width="28" height="4" rx="2"/><rect class="r" x="46" y="${y - 3}" width="68" height="5" rx="2.5"/><rect class="g" x="46" y="${y - 3}" width="${60 - i * 16}" height="5" rx="2.5"/>`).join(''),
  training: '<text x="10" y="34" class="n">86%</text><path class="a" d="M80 40l8-14 8 8 10-18"/>',
  tickets: [0, 1, 2, 3].map(i => `<rect class="r" x="${10 + i * 27}" y="16" width="22" height="4" rx="2"/><text x="${10 + i * 27}" y="40" class="s">${[12, 2, 31, '94%'][i]}</text>`).join(''),
  'tickets-detail': '<rect class="r" x="10" y="12" width="104" height="10" rx="3"/>' + [30, 40, 50].map(y => `<rect class="r" x="10" y="${y - 3}" width="104" height="4" rx="2"/>`).join(''),
  note: '<rect class="g" x="10" y="14" width="40" height="5" rx="2.5"/>' + [28, 37, 46].map((y, i) => `<rect class="r" x="10" y="${y}" width="${104 - i * 22}" height="4" rx="2"/>`).join(''),
  shortcuts: [[10, 14], [52, 14], [10, 34], [62, 34]].map(([x, y], i) => `<rect class="${i ? 'r' : 'g'}" x="${x}" y="${y}" width="${[36, 50, 44, 46][i]}" height="12" rx="6"/>`).join(''),
};
const _hsSvg = t => `<svg viewBox="0 0 124 60" class="hs-art" aria-hidden="true">${_hsArt[t] || _hsArt.note}</svg>`;

// ── Ouverture / fermeture ──
async function hsOpen(opts = {}) {
  if (!HM.data) return;
  // Le studio montre chaque bloc avec ses vraies données : on les charge toutes.
  try { const r = await fetch(`/api/home?period=${HM.period}&full=1`, { cache: 'no-store' }); if (r.ok) HM.data = await r.json(); } catch (_) {}
  HS.open = true; HS.welcome = !!opts.welcome;
  HS.draft = JSON.parse(JSON.stringify(opts.empty ? [] : HM.data.layout));
  let el = document.getElementById('hs');
  if (!el) { el = document.createElement('div'); el.id = 'hs'; el.className = 'hs'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
  document.documentElement.classList.add('hs-lock');
  _hsPaint();
  requestAnimationFrame(() => el.classList.add('on'));
}
function hsClose(later) {
  const el = document.getElementById('hs');
  if (later) { try { localStorage.setItem(_hsSeenKey(), '1'); } catch (_) {} }
  HS.open = false;
  if (el) { el.classList.remove('on'); setTimeout(() => { if (!HS.open) el.innerHTML = ''; }, 400); }
  document.documentElement.classList.remove('hs-lock');
}

function _hsPaint() {
  const el = document.getElementById('hs'), d = HM.data;
  const n = HS.draft.length;
  el.innerHTML = `
    <div class="hs-top">
      <div class="hs-top-l"><span class="hs-k">${esc(_hsT(HS.welcome ? 'Bienvenue' : 'Tableau de bord'))}</span>
        <h2>${esc(_hsT('Composez votre'))} <em>${esc(_hsT('tableau de bord'))}</em>.</h2>
        <p>${esc(_hsT('Glissez les blocs qui comptent pour vous. Vous pourrez tout changer plus tard.'))}</p></div>
      <div class="hs-top-r">
        <button type="button" class="hs-b ghost" onclick="hsClose(true)">${esc(_hsT(HS.welcome ? 'Plus tard' : 'Annuler'))}</button>
        ${d.personal && !d.can_edit_org ? `<button type="button" class="hs-b dark" onclick="hsSave('me')" ${n ? '' : 'disabled'}>${esc(_hsT('Enregistrer'))}</button>` : ''}
        ${d.can_edit_org ? `${d.personal ? `<button type="button" class="hs-b" onclick="hsSave('me')" ${n ? '' : 'disabled'}>${esc(_hsT('Pour moi'))}</button>` : ''}<button type="button" class="hs-b dark" onclick="hsSave('org')" ${n ? '' : 'disabled'}>${esc(_hsT('Enregistrer pour l’équipe'))}</button>` : ''}
      </div>
    </div>
    <div class="hs-body">
      <aside class="hs-tray" id="hs-tray">
        <div class="hs-tray-h">
          <input type="search" id="hs-q" placeholder="${esc(_hsT('Chercher un bloc'))}" value="${esc(HS.q)}" autocomplete="off">
          <div class="hs-quick">
            <button type="button" class="hs-chip" onclick="hsSuggest()">✦ ${esc(_hsT('Suggestion Pear'))}</button>
            ${n ? `<button type="button" class="hs-chip" onclick="hsClear()">${esc(_hsT('Tout retirer'))}</button>` : ''}
          </div>
        </div>
        <div class="hs-tray-list" id="hs-list">${_hsTray()}</div>
        <div class="hs-tray-f">${esc(_hsT('Glissez un bloc vers la droite, ou cliquez pour l’ajouter. Ramenez-le ici pour le retirer.'))}</div>
      </aside>
      <section class="hs-canvas" id="hs-canvas">
        <div class="hs-canvas-h"><span class="hs-k">${esc(_hsT('Aperçu'))} · ${n} ${esc(_hsT(n > 1 ? 'blocs' : 'bloc'))}</span><span class="hs-k">${esc(_hsT('Données réelles'))}</span></div>
        <div class="hs-grid hm-grid" id="hs-grid">${HS.draft.map(_hsCard).join('')}${n ? '' : `<div class="hs-drop">${_hsSvg('metric-trend')}<b>${esc(_hsT('Déposez vos premiers blocs ici'))}</b><span>${esc(_hsT('ou partez de la suggestion Pear'))}</span><button type="button" class="hs-b dark" onclick="hsSuggest()">✦ ${esc(_hsT('Suggestion Pear'))}</button></div>`}</div>
      </section>
    </div>`;
  const q = document.getElementById('hs-q');
  q.oninput = () => { HS.q = q.value; document.getElementById('hs-list').innerHTML = _hsTray(); _hsBindTray(); };
  _hsBindTray(); _hsBindCanvas();
}

// ── Réserve ──
function _hsTray() {
  const d = HM.data, q = (HS.q || '').toLowerCase().trim();
  const used = new Set(HS.draft.map(x => x.w + ':' + (x.metric || '')));
  const groups = Object.keys(d.groups).filter(g => d.catalog.some(c => c.group === g));
  let html = '';
  for (const g of groups) {
    const cards = [];
    for (const c of d.catalog.filter(c => c.group === g)) {
      const variants = c.needs === 'metric' ? d.metrics.map(m => ({ c, metric: m.id, label: `${_hsT(c.label)} · ${m.label}` })) : [{ c, label: _hsT(c.label) }];
      for (const v of variants) {
        if (q && !`${v.label} ${_hsT(c.desc)}`.toLowerCase().includes(q)) continue;
        const on = used.has(c.type + ':' + (v.metric || ''));
        if (c.type === 'tickets-detail' && on) continue;
        cards.push(`<div class="hs-tc${on ? ' used' : ''}" tabindex="0" role="button" data-type="${esc(c.type)}" data-metric="${esc(v.metric || '')}" title="${esc(_hsT(c.desc))}">
          ${_hsSvg(c.type)}<div class="hs-tc-t"><b>${esc(v.label)}</b><small>${esc(_hsT(c.desc))}</small></div>${on ? `<span class="hs-tc-on">${esc(_hsT('ajouté'))}</span>` : ''}</div>`);
      }
      if (c.needs === 'metric' && !d.metrics.length && !q && c.type === 'metric') {
        cards.push(`<button type="button" class="hs-tc hs-tc-new" onclick="hmOpenMetrics()">${_hsSvg('metric')}<div class="hs-tc-t"><b>${esc(_hsT('Créer un indicateur business'))}</b><small>${esc(_hsT('Chiffre d’affaires, commandes, satisfaction…'))}</small></div></button>`);
      }
    }
    if (cards.length) html += `<div class="hs-g">${esc(_hsT(d.groups[g]))}</div>${cards.join('')}`;
  }
  return html || `<div class="hs-none">${esc(_hsT('Aucun bloc ne correspond.'))}</div>`;
}

// ── Toile ──
function _hsCard(it) {
  const c = _hmCat(it.w), f = _hmRender[it.w];
  let inner = '';
  if (it.w === 'tickets-detail') inner = `${_hmHead(it)}${_hsSvg('tickets-detail')}<div class="hm-sub">${esc(_hsT('Le tableau complet des tickets s’affichera ici.'))}</div>`;
  else { const e0 = HM.edit; HM.edit = true; try { inner = f ? f(it) : ''; } catch (_) { inner = _hmHead(it); } HM.edit = e0; }
  return `<div class="hm-w hs-w ${esc(it.size)}" data-id="${esc(it.id)}" tabindex="0">
    <div class="hs-w-tools">${c.sizes.length > 1 ? `<span class="hs-sizes">${c.sizes.map(s => `<button type="button" class="${it.size === s ? 'on' : ''}" data-size="${s}" aria-label="${esc(_hsT('Taille'))} ${s.toUpperCase()}">${s.toUpperCase()}</button>`).join('')}</span>` : ''}
      ${it.w === 'note' || it.w === 'shortcuts' ? `<button type="button" data-edit="1" aria-label="${esc(_hsT('Modifier'))}">✎</button>` : ''}
      <button type="button" data-rm="1" aria-label="${esc(_hsT('Retirer'))}">✕</button></div>
    <div class="hs-w-in">${inner}</div></div>`;
}

function _hsAddItem(type, metric, at) {
  const c = _hmCat(type);
  const it = { id: Math.random().toString(36).slice(2, 10), w: type, size: c.sizes[c.sizes.length > 1 && ['metric-trend', 'metrics-table', 'team-performance', 'upcoming-absences', 'shortcuts'].includes(type) ? 1 : 0] || c.sizes[0] };
  if (metric) it.metric = metric;
  if (at == null || at < 0 || at > HS.draft.length) HS.draft.push(it); else HS.draft.splice(at, 0, it);
  return it;
}
function _hsRepaintKeep(focusId) {
  const before = _hsRects();
  _hsPaint();
  _hsFlip(before);
  const card = focusId && document.querySelector(`#hs-grid [data-id="${focusId}"]`);
  if (card) { card.classList.add('hs-new'); setTimeout(() => card.classList.remove('hs-new'), 700); }
}
function hsSuggest() {
  const d = HM.data;
  // La disposition proposée par Pear (modules de l'organisation) ; à défaut, l'actuelle.
  const base = (d.suggested && d.suggested.length ? d.suggested : d.layout) || [];
  HS.draft = JSON.parse(JSON.stringify(base.length ? base : d.catalog.filter(c => !c.needs && c.type !== 'tickets-detail').slice(0, 5).map(c => ({ id: Math.random().toString(36).slice(2, 10), w: c.type, size: c.sizes[0] }))));
  _hsRepaintKeep();
  document.querySelectorAll('#hs-grid .hs-w').forEach((el, i) => { el.style.animationDelay = `${i * 45}ms`; el.classList.add('hs-in'); });
}
function hsClear() { HS.draft = []; _hsRepaintKeep(); }

async function hsSave(scope) {
  try {
    const r = await fetch('/api/home/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, layout: HS.draft }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status);
    if (scope === 'org' && HM.data.source === 'user') await fetch('/api/home/layout?scope=me', { method: 'DELETE' });
    try { localStorage.setItem(_hsSeenKey(), '1'); } catch (_) {}
    hsClose();
    HM.edit = false; HM.draft = null;
    if (typeof toast === 'function') toast(_hsT(scope === 'org' ? 'Tableau de bord enregistré pour toute l’équipe' : 'Tableau de bord enregistré'), 'success');
    await renderHome();
    document.querySelectorAll('#hm-grid .hm-w').forEach((el, i) => { el.style.animationDelay = `${i * 40}ms`; el.classList.add('hs-in'); });
  } catch (e) { if (typeof toast === 'function') toast(e.message, 'error'); }
}

// ── Animations FLIP : chaque bloc glisse de son ancienne place à la nouvelle ──
function _hsRects() {
  const m = new Map();
  document.querySelectorAll('#hs-grid > [data-id], #hs-grid > .hs-ph').forEach(el => m.set(el.dataset.id || 'ph', el.getBoundingClientRect()));
  return m;
}
function _hsFlip(before) {
  if (_hsReduce()) return;
  document.querySelectorAll('#hs-grid > [data-id]').forEach(el => {
    const a = before.get(el.dataset.id); if (!a) return;
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) return;
    el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}

// ── Glisser au pointeur ──
function _hsBindTray() {
  document.querySelectorAll('#hs-list .hs-tc[data-type]').forEach(el => {
    el.addEventListener('pointerdown', e => _hsDown(e, el, { from: 'tray', type: el.dataset.type, metric: el.dataset.metric || null }));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const it = _hsAddItem(el.dataset.type, el.dataset.metric || null); _hsRepaintKeep(it.id); } });
  });
}
function _hsBindCanvas() {
  document.querySelectorAll('#hs-grid .hs-w').forEach(el => {
    const id = el.dataset.id;
    el.addEventListener('pointerdown', e => { if (e.target.closest('button, a, input, textarea, select, form')) return; _hsDown(e, el, { from: 'canvas', id }); });
    el.querySelectorAll('[data-size]').forEach(b => b.onclick = () => { const it = HS.draft.find(x => x.id === id); it.size = b.dataset.size; _hsRepaintKeep(); });
    const rm = el.querySelector('[data-rm]'); if (rm) rm.onclick = () => _hsRemove(id);
    const ed = el.querySelector('[data-edit]'); if (ed) ed.onclick = () => _hsEdit(id);
    // Clavier : Alt + ← → pour déplacer, Suppr pour retirer.
    el.addEventListener('keydown', e => {
      const i = HS.draft.findIndex(x => x.id === id);
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); const j = i + (e.key === 'ArrowLeft' ? -1 : 1); if (j < 0 || j >= HS.draft.length) return;
        const [it] = HS.draft.splice(i, 1); HS.draft.splice(j, 0, it); _hsRepaintKeep(); document.querySelector(`#hs-grid [data-id="${id}"]`).focus();
      } else if (e.key === 'Delete' || e.key === 'Backspace') { if (e.target === el) { e.preventDefault(); _hsRemove(id); } }
    });
  });
}
function _hsRemove(id) {
  const el = document.querySelector(`#hs-grid [data-id="${id}"]`);
  const go = () => { HS.draft = HS.draft.filter(x => x.id !== id); _hsRepaintKeep(); };
  if (el && !_hsReduce()) { el.classList.add('hs-out'); setTimeout(go, 180); } else go();
}
function _hsEdit(id) {
  // Réutilise l'éditeur du tableau de bord (note, raccourcis) sur le brouillon du studio.
  const keep = HM.draft; HM.draft = HS.draft;
  hmEditItem(id);
  const dr = document.getElementById('hm-drawer');
  const ok = dr && dr.querySelector('.hm-btn.pri');
  if (ok) { const run = ok.onclick; ok.onclick = () => { run(); HM.draft = keep; _hsRepaintKeep(); }; }
}

function _hsDown(e, el, src) {
  if (e.button !== 0) return;
  e.preventDefault();   // pas de sélection de texte pendant le glisser
  const r = el.getBoundingClientRect();
  HS.drag = { src, el, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, started: false, pid: e.pointerId };
  el.setPointerCapture && el.setPointerCapture(e.pointerId);
  el.addEventListener('pointermove', _hsMove);
  el.addEventListener('pointerup', _hsUp, { once: true });
  el.addEventListener('pointercancel', _hsUp, { once: true });
}
function _hsStart() {
  const D = HS.drag; D.started = true;
  document.documentElement.classList.add('hs-dragging');
  // Fantôme : copie du bloc qui suit le pointeur.
  const g = D.el.cloneNode(true);
  g.className = (D.src.from === 'tray' ? 'hs-tc' : D.el.className.replace(/\bhs-(in|new|lifted)\b/g, '')) + ' hs-ghost';
  g.style.animation = 'none';
  const w = D.src.from === 'tray' ? Math.min(300, D.w) : D.w;
  Object.assign(g.style, { width: w + 'px', height: D.src.from === 'tray' ? 'auto' : D.h + 'px' });
  if (D.src.from === 'tray') { D.dx = Math.min(D.dx, w - 20); }
  g.style.transform = `translate(${D.x0 - D.dx}px, ${D.y0 - D.dy}px)`;
  document.body.appendChild(g); D.ghost = g;
  // Place réservée dans la grille.
  const ph = document.createElement('div'); ph.className = 'hs-ph'; D.ph = ph;
  const size = D.src.from === 'canvas' ? (HS.draft.find(x => x.id === D.src.id) || {}).size : (() => { const c = _hmCat(D.src.type); return c.sizes[0]; })();
  ph.classList.add(size || 's');
  if (D.src.from === 'canvas') { D.el.classList.add('hs-lifted'); D.el.after(ph); D.el.style.display = 'none'; }
  const drop = document.querySelector('#hs-grid .hs-drop'); if (drop) drop.classList.add('hot');
}
function _hsMove(e) {
  const D = HS.drag; if (!D) return;
  if (!D.started) { if (Math.hypot(e.clientX - D.x0, e.clientY - D.y0) < 5) return; _hsStart(); }
  D.ghost.style.transform = `translate(${e.clientX - D.dx}px, ${e.clientY - D.dy}px) rotate(${Math.max(-2, Math.min(2, (e.clientX - (D.lx || e.clientX)) * .15))}deg)`;
  D.lx = e.clientX;
  const canvas = document.getElementById('hs-canvas').getBoundingClientRect();
  const inCanvas = e.clientX >= canvas.left && e.clientX <= canvas.right && e.clientY >= canvas.top && e.clientY <= canvas.bottom;
  const tray = document.getElementById('hs-tray').getBoundingClientRect();
  D.overTray = e.clientX <= tray.right && D.src.from === 'canvas';
  document.getElementById('hs-tray').classList.toggle('hs-bin', D.overTray);
  D.ghost.classList.toggle('bin', D.overTray);
  const grid = document.getElementById('hs-grid');
  if (!inCanvas) { if (D.ph.parentNode && D.src.from === 'tray') { const b = _hsRects(); D.ph.remove(); _hsFlip(b); } return; }
  // Le bloc le plus proche du pointeur décide de la place.
  const cards = [...grid.querySelectorAll(':scope > [data-id]')].filter(c => c.style.display !== 'none');
  let target = null, after = false, best = Infinity;
  for (const c of cards) {
    const b = c.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const dist = Math.hypot((e.clientX - cx) / Math.max(1, b.width / 2), (e.clientY - cy) / Math.max(1, b.height / 2));
    if (dist < best) { best = dist; target = c; after = e.clientY > b.bottom - b.height * .25 || (e.clientX > cx && e.clientY > b.top); }
  }
  const before = _hsRects();
  if (!target) { if (D.ph.parentNode !== grid) grid.appendChild(D.ph); }
  else if (after) { if (target.nextElementSibling !== D.ph) target.after(D.ph); else return; }
  else { if (target.previousElementSibling !== D.ph) target.before(D.ph); else return; }
  _hsFlip(before);
  const drop = grid.querySelector('.hs-drop'); if (drop) drop.remove();
}
function _hsUp(e) {
  const D = HS.drag; HS.drag = null;
  if (!D) return;
  D.el.removeEventListener('pointermove', _hsMove);
  document.documentElement.classList.remove('hs-dragging');
  document.getElementById('hs-tray') && document.getElementById('hs-tray').classList.remove('hs-bin');
  if (!D.started) {
    // Simple clic sur une carte de la réserve : ajout en fin de toile.
    if (D.src.from === 'tray') { const it = _hsAddItem(D.src.type, D.src.metric); _hsRepaintKeep(it.id); }
    return;
  }
  const grid = document.getElementById('hs-grid');
  const placed = D.ph.parentNode === grid;
  const index = placed ? [...grid.children].filter(c => c.dataset.id && c.style.display !== 'none' || c === D.ph).indexOf(D.ph) : -1;
  const target = placed ? D.ph.getBoundingClientRect() : null;
  const finish = () => {
    D.ghost.remove();
    if (D.src.from === 'canvas') {
      const i = HS.draft.findIndex(x => x.id === D.src.id);
      if (D.overTray) { HS.draft.splice(i, 1); }
      else if (placed) { const [it] = HS.draft.splice(i, 1); HS.draft.splice(index, 0, it); }
      _hsRepaintKeep(D.src.id);
    } else if (placed) { const it = _hsAddItem(D.src.type, D.src.metric, index); _hsRepaintKeep(it.id); }
    else _hsPaint();
  };
  if (_hsReduce()) return finish();
  if (placed && !D.overTray) {
    // Le fantôme se pose à sa place avant de redevenir un bloc.
    D.ghost.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1), width .28s, height .28s, opacity .28s';
    D.ghost.style.transform = `translate(${target.left}px, ${target.top}px)`;
    D.ghost.style.width = target.width + 'px'; D.ghost.style.height = target.height + 'px';
    setTimeout(finish, 260);
  } else {
    D.ghost.style.transition = 'transform .25s ease, opacity .25s ease'; D.ghost.style.opacity = '0';
    D.ghost.style.transform += ' scale(.9)';
    setTimeout(finish, 200);
  }
}

document.addEventListener('keydown', e => { if (e.key === 'Escape' && HS.open && !document.querySelector('#hm-drawer.on')) hsClose(); });

// « Personnaliser » ouvre le studio ; première visite d'un administrateur : studio d'accueil.
window.hmStartEdit = function () { hsOpen(); };
window.hsMaybeWelcome = function () {
  const d = HM.data;
  if (!d || HS.open || d.source !== 'default' || !d.can_edit_org) return;
  let seen = false; try { seen = localStorage.getItem(_hsSeenKey()) === '1'; } catch (_) {}
  if (!seen) setTimeout(() => hsOpen({ welcome: true, empty: true }), 450);
};
