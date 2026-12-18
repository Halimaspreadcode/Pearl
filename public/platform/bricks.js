// ══════════════════════════════════════════════════════════════
// BRIQUES : l'espace se construit brique par brique
//
// Pendant que Claude prépare la proposition, des briques sans nom tombent
// une à une dans un puits et s'empilent comme au Tetris. Quand une ligne
// est pleine, elle s'efface doucement. Dès que la proposition arrive, le
// puits se vide et les vrais modules tombent à leur tour : le socle d'abord,
// sur toute la largeur, puis chaque module choisi, deux par rangée.
//
//   PearBricks.start(el)                     → briques d'attente, en boucle
//   await PearBricks.build(el, items, onOne) → modules nommés ({ id, label,
//                                              icon }), onOne(i, n) à chaque
//                                              brique posée, puis rend la main
//   PearBricks.capture(el)                   → positions des briques nommées
//   PearBricks.fly(shots, target)            → chaque brique rejoint la carte
//                                              [data-m] de son module
//   PearBricks.stop(el)                      → arrêt net (erreur, retour)
//
// Mouvements doux, sans rebond. prefers-reduced-motion : le mur apparaît
// d'un coup, sans chute.
// ══════════════════════════════════════════════════════════════
(function () {
  const COLS = 8, ROWS = 6;
  const EASE = 'cubic-bezier(.22, 1, .36, 1)';
  const TONES = ['g', 'y', 'o'];
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const state = new WeakMap();

  function well(el) {
    let s = state.get(el);
    if (!s) {
      el.classList.add('pb-well');
      el.innerHTML = '';
      s = { timer: null, heights: Array(COLS).fill(0), run: 0 };
      state.set(el, s);
    }
    return s;
  }

  // Une brique : position en cellules (col, rangée depuis le bas, largeur).
  function brick(el, { col, row, w, tone, label, icon, id }) {
    const b = document.createElement('i');
    b.className = `pb-b pb-${tone}${label ? ' pb-named' : ''}`;
    b.style.left = `calc(${col} * var(--pb-cell-w))`;
    b.style.bottom = `calc(${row} * var(--pb-cell-h))`;
    b.style.width = `calc(${w} * var(--pb-cell-w))`;
    b.dataset.row = row; b.dataset.w = w;
    if (id) b.dataset.m = id;
    if (label) {
      const t = document.createElement('span');
      if (icon && window.ion) t.insertAdjacentHTML('beforeend', `<em class="pb-ic">${window.ion(icon)}</em>`);
      t.appendChild(document.createTextNode(label));
      b.appendChild(t);
    }
    el.appendChild(b);
    if (!reduce() && b.animate) {
      // Chute depuis le haut du puits jusqu'à sa place, en ralentissant.
      const fall = (ROWS - row) * 100;
      b.animate([{ transform: `translateY(-${fall}%)`, opacity: 0 }, { opacity: 1, offset: .25 }, { transform: 'none', opacity: 1 }],
        { duration: 380 + (ROWS - row) * 40, easing: EASE, fill: 'backwards' });
    }
    return b;
  }

  // Ligne pleine : elle s'efface et ce qui est au-dessus descend d'un cran.
  function clearFullRows(el, s) {
    const bricks = [...el.querySelectorAll('.pb-b:not(.pb-gone)')];
    for (let r = 0; r < ROWS; r++) {
      const inRow = bricks.filter(b => Number(b.dataset.row) === r);
      const filled = inRow.reduce((n, b) => n + Number(b.dataset.w), 0);
      if (filled < COLS) continue;
      inRow.forEach(b => { b.classList.add('pb-gone'); setTimeout(() => b.remove(), 500); });
      bricks.filter(b => Number(b.dataset.row) > r).forEach(b => {
        const nr = Number(b.dataset.row) - 1;
        b.dataset.row = nr; b.style.bottom = `calc(${nr} * var(--pb-cell-h))`;
      });
      s.heights = s.heights.map(h => Math.max(0, h - 1));
      return true;
    }
    return false;
  }

  // Briques d'attente : elles comblent la rangée la plus basse de gauche à
  // droite, en largeurs de 1 à 4, pour que les lignes se complètent.
  // Le mur monte jusqu'à 4 rangées, puis la rangée du bas s'efface.
  function dropOne(el, s) {
    const low = Math.min(...s.heights);
    const c = s.heights.indexOf(low);
    let run = 0;
    while (c + run < COLS && s.heights[c + run] === low) run++;
    let w = Math.min(run, 2 + Math.floor(Math.random() * 3));
    if (run - w === 1) w = w > 2 ? w - 1 : Math.min(run, w + 1);
    brick(el, { col: c, row: low, w, tone: TONES[Math.floor(Math.random() * TONES.length)] });
    for (let k = c; k < c + w; k++) s.heights[k] = low + 1;
    if (Math.min(...s.heights) >= 4) setTimeout(() => clearFullRows(el, s), 520);
  }

  function reset(el, s) {
    el.querySelectorAll('.pb-b').forEach(b => { b.classList.add('pb-gone'); setTimeout(() => b.remove(), 500); });
    s.heights = Array(COLS).fill(0);
  }

  function start(el) {
    const s = well(el);
    stop(el);
    reset(el, s);
    if (reduce()) return;
    s.timer = setInterval(() => dropOne(el, s), 520);
  }

  function stop(el) {
    const s = state.get(el);
    if (s) clearInterval(s.timer);
  }

  // Les vrais modules : socle sur toute la largeur, puis deux par rangée.
  async function build(el, items, onOne) {
    const s = well(el);
    const run = ++s.run;
    stop(el);
    reset(el, s);
    if (!reduce()) await wait(420);
    const [base, ...rest] = items;
    const plan = [{ col: 0, row: 0, w: COLS, tone: 'base', ...base }];
    rest.slice(0, (ROWS - 1) * 2).forEach((it, i) => {
      plan.push({ col: (i % 2) * (COLS / 2), row: 1 + Math.floor(i / 2), w: COLS / 2, tone: TONES[i % TONES.length], ...it });
    });
    for (let i = 0; i < plan.length; i++) {
      if (s.run !== run) return;
      brick(el, plan[i]);
      if (onOne) onOne(i + 1, plan.length);
      if (!reduce()) await wait(240);
    }
    // Le temps de voir le mur fini avant de passer à la proposition.
    await wait(reduce() ? 250 : 650);
  }

  // Photo des briques nommées, à prendre avant que l'écran ne change.
  function capture(el) {
    return [...el.querySelectorAll('.pb-named[data-m]')].map(b => {
      const r = b.getBoundingClientRect();
      return { id: b.dataset.m, rect: r, html: b.outerHTML, cls: b.className };
    });
  }

  // Chaque brique glisse jusqu'à la carte de son module, puis s'efface
  // pendant que la carte apparaît. Les cartes hors de vue arrivent seules.
  function fly(shots, root) {
    if (reduce() || !shots.length || !root) return;
    const view = root.getBoundingClientRect();
    shots.forEach((sh, i) => {
      const card = root.querySelector(`[data-m="${sh.id}"]`);
      if (!card) return;
      const to = card.getBoundingClientRect();
      if (to.bottom > Math.min(innerHeight, view.bottom + 40) || to.width === 0) return;
      card.classList.add('pb-target');
      const ghost = document.createElement('div');
      ghost.className = 'pb-ghost';
      ghost.innerHTML = sh.html;
      const inner = ghost.firstChild;
      inner.style.cssText = '';
      Object.assign(ghost.style, { left: `${sh.rect.left}px`, top: `${sh.rect.top}px`, width: `${sh.rect.width}px`, height: `${sh.rect.height}px` });
      document.body.appendChild(ghost);
      const dx = to.left - sh.rect.left, dy = to.top - sh.rect.top;
      const delay = i * 45;
      const a = ghost.animate([
        { transform: 'none', width: `${sh.rect.width}px`, height: `${sh.rect.height}px`, opacity: 1 },
        { opacity: 1, offset: .7 },
        { transform: `translate(${dx}px, ${dy}px)`, width: `${to.width}px`, height: `${to.height}px`, opacity: 0 },
      ], { duration: 620, delay, easing: EASE, fill: 'both' });
      setTimeout(() => card.classList.remove('pb-target'), delay + 360);
      a.onfinish = () => ghost.remove();
    });
  }

  window.PearBricks = { start, build, capture, fly, stop };
})();
