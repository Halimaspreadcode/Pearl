/* ══════════════════════════════════════════════
   WIDGETS DÉPLAÇABLES DU TABLEAU DE BORD
   ══════════════════════════════════════════════
   Chaque carte (#hm-grid .hm-w) se déplace directement, sans passer par
   « Personnaliser », dans l'esprit des widgets Apple :
   · souris / stylet : on attrape la carte et on la glisse (au-delà de
     quelques pixels, un simple clic reste un clic) ;
   · doigt : appui long (≈ 0,3 s) puis glisser, sinon la page défile ;
   · la carte se soulève et suit le pointeur, les autres glissent pour
     lui faire de la place (animation FLIP), elle se pose dans le trou ;
   · clavier : Alt + ← / → (ou ↑ / ↓) déplace la carte qui a le focus ;
   · Échap annule.
   Le nouvel ordre est enregistré aussitôt : pour la personne (disposition
   personnelle), ou pour l'organisation quand il n'y a pas de clé
   personnelle et que l'on administre. Tailles, ajout et retrait restent
   dans le studio « Personnaliser » (home-studio.js). */
(function () {
  'use strict';
  const LONG_PRESS = 320, MOUSE_START = 6, TOUCH_SLOP = 10;
  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  let st = null;          // geste en cours
  let skipClick = false;  // un glisser ne doit pas finir en clic

  const grid = () => document.getElementById('hm-grid');
  const cards = () => [...(grid() ? grid().querySelectorAll(':scope > .hm-w[data-id]') : [])];
  const enabled = () => typeof HM !== 'undefined' && HM.data && !HM.edit && cards().length > 1;
  const interactive = t => t.closest('button, a, input, select, textarea, label, summary, [contenteditable="true"], .hm-entry, .hm-tools');

  // ── FLIP : les cartes glissent de leur ancienne place vers la nouvelle ──
  function flip(mutate) {
    const els = cards();
    const first = new Map(els.map(el => [el, el.getBoundingClientRect()]));
    mutate();
    if (reduce()) return;
    for (const el of els) {
      const a = first.get(el), b = el.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) continue;
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.getBoundingClientRect();
      el.style.transition = `transform .34s ${EASE}`;
      el.style.transform = '';
      const done = () => { el.style.transition = ''; el.removeEventListener('transitionend', done); };
      el.addEventListener('transitionend', done);
    }
  }

  // Conteneur qui défile (la page ou .main selon la mise en page).
  function scroller(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement || document.documentElement;
  }

  function onDown(e) {
    if (!enabled() || e.button > 0 || st) return;
    const card = e.target.closest('#hm-grid > .hm-w[data-id]');
    if (!card || interactive(e.target)) return;
    st = { card, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', active: false };
    if (st.touch) {
      st.timer = setTimeout(() => { if (st && !st.active) begin(); }, LONG_PRESS);
      card.classList.add('hm-press');
    }
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }

  function begin() {
    const g = grid(), card = st.card;
    clearTimeout(st.timer);
    card.classList.remove('hm-press');
    // L'apparition des blocs (hs-in, remplissage « both ») figerait transform.
    cards().forEach(c => { c.classList.remove('hs-in'); c.style.animationDelay = ''; });
    const r = card.getBoundingClientRect();
    st.active = true;
    st.dx = st.x - r.left; st.dy = st.y - r.top;
    st.order0 = cards().map(c => c.dataset.id);
    st.scroll = scroller(g);
    const ghost = card.cloneNode(true);
    ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    ghost.classList.add('hm-ghost');
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    // Dans #home : le fantôme garde les styles des cartes (#home .hm-w…).
    document.getElementById('home').appendChild(ghost);
    requestAnimationFrame(() => ghost.classList.add('up'));
    st.ghost = ghost;
    card.classList.add('hm-slot');
    g.classList.add('hm-dragging');
    document.documentElement.classList.add('hm-grabbing');
    try { window.getSelection().removeAllRanges(); } catch (_) {}
    if (navigator.vibrate && st.touch) { try { navigator.vibrate(8); } catch (_) {} }
    autoScroll();
  }

  function onMove(e) {
    if (!st || e.pointerId !== st.id) return;
    st.x = e.clientX; st.y = e.clientY;
    const dist = Math.hypot(st.x - st.x0, st.y - st.y0);
    if (!st.active) {
      if (st.touch) { if (dist > TOUCH_SLOP) cancelPress(); return; }
      if (dist < MOUSE_START) return;
      begin();
    }
    e.preventDefault();
    st.ghost.style.left = (st.x - st.dx) + 'px';
    st.ghost.style.top = (st.y - st.dy) + 'px';
    target();
  }

  // Carte survolée → la carte déplacée prend sa place, les autres glissent.
  function target() {
    const g = grid();
    const over = cards().find(c => {
      if (c === st.card) return false;
      const r = c.getBoundingClientRect();
      return st.x >= r.left && st.x <= r.right && st.y >= r.top && st.y <= r.bottom;
    });
    if (!over) { st.over = null; return; }
    if (over === st.over) return;   // pas d'aller-retour tant qu'on reste dessus
    st.over = over;
    const list = cards(), from = list.indexOf(st.card), to = list.indexOf(over);
    flip(() => g.insertBefore(st.card, from < to ? over.nextSibling : over));
  }

  // Défilement automatique près des bords de l'écran.
  function autoScroll() {
    if (!st || !st.active) return;
    const edge = 70, h = window.innerHeight;
    const v = st.y < edge ? -(edge - st.y) / 4 : st.y > h - edge ? (st.y - (h - edge)) / 4 : 0;
    if (v) { st.scroll.scrollTop += v; target(); }
    st.raf = requestAnimationFrame(autoScroll);
  }

  function cancelPress() {
    if (!st) return;
    clearTimeout(st.timer);
    st.card.classList.remove('hm-press');
    cleanupListeners();
    st = null;
  }

  function cleanupListeners() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
  }

  function onUp(e) {
    if (!st || e.pointerId !== st.id) return;
    if (!st.active) { cancelPress(); return; }
    skipClick = true; setTimeout(() => { skipClick = false; }, 0);
    drop(false);
  }
  function onCancel() { if (st && st.active) drop(true); else cancelPress(); }

  // Pose : le fantôme rejoint la place libre puis disparaît.
  function drop(cancel) {
    const s = st; st = null;
    cleanupListeners();
    cancelAnimationFrame(s.raf);
    const g = grid();
    if (cancel) {
      flip(() => s.order0.forEach(id => { const c = g.querySelector(`:scope > .hm-w[data-id="${CSS.escape(id)}"]`); if (c) g.appendChild(c); }));
      // Les éléments hors cartes (bouton d'ajout…) restent à la fin.
    }
    const r = s.card.getBoundingClientRect();
    const end = () => {
      s.ghost.remove();
      s.card.classList.remove('hm-slot');
      g.classList.remove('hm-dragging');
      document.documentElement.classList.remove('hm-grabbing');
    };
    if (reduce()) end();
    else {
      s.ghost.classList.remove('up');
      s.ghost.style.transition = `left .26s ${EASE}, top .26s ${EASE}, transform .26s ${EASE}, box-shadow .26s ${EASE}`;
      s.ghost.style.left = r.left + 'px'; s.ghost.style.top = r.top + 'px';
      setTimeout(end, 270);
    }
    if (!cancel) commit(s.order0);
  }

  // Nouvel ordre : mis à jour tout de suite, enregistré en arrière-plan.
  async function commit(before) {
    const order = cards().map(c => c.dataset.id);
    if (order.join('|') === before.join('|')) return;
    const d = HM.data;
    const pos = new Map(order.map((id, i) => [id, i]));
    d.layout = [...d.layout].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    const scope = d.personal ? 'me' : (d.can_edit_org ? 'org' : null);
    if (!scope) return;
    try {
      const r = await fetch('/api/home/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, layout: d.layout }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      d.source = scope === 'me' ? 'user' : 'org';
      const src = document.querySelector('#home .hm-src');
      if (src) src.textContent = T(scope === 'me' ? 'Votre disposition' : "Disposition de l'organisation");
    } catch (err) {
      if (typeof toast === 'function') toast(T('Disposition non enregistrée') + ' : ' + err.message, 'error');
    }
  }

  // Clavier : Alt + flèche déplace la carte qui a le focus.
  function onKey(e) {
    if (e.key === 'Escape' && st) { if (st.active) drop(true); else cancelPress(); return; }
    if (!e.altKey || !enabled()) return;
    const card = e.target.closest && e.target.closest('#hm-grid > .hm-w[data-id]');
    if (!card || e.target !== card) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = cards(), i = list.indexOf(card), j = i + step;
    if (j < 0 || j >= list.length) return;
    const before = list.map(c => c.dataset.id);
    flip(() => grid().insertBefore(card, step > 0 ? list[j].nextSibling : list[j]));
    card.focus();
    commit(before);
  }

  // Après chaque rendu (home.js) : cartes focalisables et annoncées.
  window.hmBindWidgets = function () {
    if (!enabled()) return;
    const hint = T('Widget déplaçable : glissez-le, ou Alt + flèches');
    cards().forEach(c => {
      if (c.classList.contains('bare')) return;
      c.tabIndex = 0;
      c.setAttribute('aria-roledescription', T('widget'));
      c.setAttribute('aria-description', hint);
    });
  };

  document.addEventListener('pointerdown', onDown);
  document.addEventListener('keydown', onKey);
  // Doigt : une fois le widget soulevé, la page ne défile plus sous lui.
  document.addEventListener('touchmove', e => { if (st && st.active) e.preventDefault(); }, { passive: false });
  // Mobile : pas de menu contextuel pendant l'appui long.
  document.addEventListener('contextmenu', e => { if (st && st.touch) e.preventDefault(); });
  document.addEventListener('click', e => { if (skipClick) { e.preventDefault(); e.stopPropagation(); } }, true);
})();
