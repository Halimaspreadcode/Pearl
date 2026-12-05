// ══════════════════════════════════════════════════════════════
// VITRINE DES ÉCRANS DE CONNEXION (css/showcase.css)
//
// window.pearShowcase(el, { brand, logo, tag, title, sub })
// Remplit `el` : nappe aux couleurs de la poire, cartes produit qui
// flottent (chiffre d'affaires, équipe, affiche, planning, citation,
// rapport envoyé) et suivent doucement la souris.
// ══════════════════════════════════════════════════════════════
(function () {
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Cartes : position (en % de la scène), angle, taille, profondeur.
  const CARDS = [
    { x: '4%', y: '6%', w: '46%', r: -4, depth: 26, d: 0.05, html: `<small>Chiffre d'affaires</small><div class="v">128 k€<span class="d">+6 %</span></div>
      <div class="sc-bars"><i style="height:42%"></i><i style="height:58%"></i><i style="height:50%"></i><i style="height:66%"></i><i style="height:61%"></i><i style="height:74%"></i><i style="height:70%"></i><i style="height:92%"></i></div>` },
    { x: '54%', y: '0%', w: '38%', h: '46%', r: 5, depth: 40, d: 0.18, cls: 'sc-poster', html: `<div class="ph"><small>Rapport mensuel</small><b>Bilan<br>du mois</b></div>` },
    { x: '0%', y: '52%', w: '34%', h: '40%', r: 3, depth: 34, d: 0.3, cls: 'sc-poster g', html: `<div class="ph"><small>Objectifs</small><b>82 %<br>atteints</b></div>` },
    { x: '37%', y: '44%', w: '40%', r: -3, depth: 18, d: 0.42, html: `<small>Équipe du jour</small><div class="v">24 / 26</div>
      <div class="sc-people"><span style="background:#7E9A35">CL</span><span style="background:#E0843A">MK</span><span style="background:#E3BD3A">AÏ</span><span style="background:#5E7A22">LU</span><span style="background:#C9672C">IN</span></div>` },
    { x: '72%', y: '52%', w: '27%', r: 6, depth: 30, d: 0.55, html: `<small>Planning</small><div class="sc-cal"><i class="a"></i><i class="b"></i><i class="a"></i><i class="o"></i><i class="b"></i><i class="y"></i><i></i>
      <i class="b"></i><i class="a"></i><i class="y"></i><i class="a"></i><i class="o"></i><i class="b"></i><i></i><i class="y"></i><i class="b"></i><i class="a"></i><i class="b"></i><i class="a"></i><i class="o"></i><i></i></div>` },
    { x: '44%', y: '80%', w: '44%', r: -2, depth: 22, d: 0.68, cls: 'sc-pill', html: `<i>✓</i><span>Rapport du jour envoyé · 8 h 00</span>` },
  ];

  function build(el, o) {
    o = o || {};
    const brand = o.logo ? `<img src="${esc(o.logo)}" alt="">${esc(o.brand || 'Pear')}` : esc(o.brand || 'Pear');
    el.classList.add('sc');
    el.innerHTML = `<div class="sc-wash" aria-hidden="true"></div><div class="sc-grain" aria-hidden="true"></div>
      <div class="sc-top"><a class="sc-brand" href="${esc(o.href || '/')}" translate="no">${brand}</a><span class="sc-tag">${esc(o.tag || '')}</span></div>
      <div class="sc-stage" aria-hidden="true">${CARDS.map((c, i) => `<div class="sc-card ${c.cls || ''}" data-depth="${c.depth}"
        style="left:${c.x};top:${c.y};width:${c.w};${c.h ? `height:${c.h};` : ''}--r:${c.r}deg;--d:${c.d}s;--dur:${6 + (i % 3)}s;--fd:${i * 0.4}s">${c.html}</div>`).join('')}</div>
      <div class="sc-bottom"><h2 class="sc-title">${o.title || 'Vos chiffres, vos équipes, <em>au même endroit.</em>'}</h2>${o.sub ? `<p class="sc-sub">${esc(o.sub)}</p>` : ''}</div>`;
    if (reduce()) return;
    const cards = [...el.querySelectorAll('.sc-card')];
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const loop = () => {
      cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
      cards.forEach(c => { const k = Number(c.dataset.depth) / 40; c.style.setProperty('--x', `${(cx * 18 * k).toFixed(2)}px`); c.style.setProperty('--y', `${(cy * 14 * k).toFixed(2)}px`); });
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(loop) : 0;
    };
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(loop);
    });
    el.addEventListener('pointerleave', () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(loop); });
  }
  window.pearShowcase = build;
  // Remplissage automatique : <aside data-showcase data-tag="…" data-title="…">
  const auto = () => document.querySelectorAll('[data-showcase]:not(.sc)').forEach(el => build(el, {
    tag: el.dataset.tag, title: el.dataset.title, sub: el.dataset.sub, href: el.dataset.href }));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();
