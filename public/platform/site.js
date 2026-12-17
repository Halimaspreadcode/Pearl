// Site public de Pear : étapes qui suivent le défilement, apparitions
// douces, grand « Pear » du pied de page, tarifs, métiers, ouverture d'un
// espace, sommaire de page.
(function () {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LOC = () => (globalThis.PEAR_LOCALE || 'fr-FR');

  // Apparitions douces
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.rv').forEach(el => io.observe(el));

  // Étapes numérotées : l'écran au centre de la vue désigne l'étape active.
  const steps = $$('.step'), screens = $$('[data-screen]');
  const setStep = i => steps.forEach(s => s.classList.toggle('on', s.dataset.step === String(i)));
  if (screens.length) {
    const so = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setStep(e.target.dataset.screen); }), { rootMargin: '-45% 0px -45% 0px' });
    screens.forEach(s => so.observe(s));
    steps.forEach(s => s.addEventListener('click', () => { const sc = $(`[data-screen="${s.dataset.step}"]`); if (sc) sc.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }); }));
  }

  // Grand « Pear » du pied de page : glisse doucement au défilement.
  const wm = $('.wordmark span');
  if (wm && !reduce) {
    let tick = false;
    const move = () => {
      tick = false;
      const r = wm.parentElement.getBoundingClientRect(), h = innerHeight;
      if (r.top > h || r.bottom < 0) return;
      const p = (h - r.top) / (h + r.height);          // 0 → 1 pendant la traversée
      wm.style.transform = `translateY(${((1 - p) * 18).toFixed(2)}%)`;
    };
    addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(move); } }, { passive: true });
    move();
  }

  // Tarifs
  const plans = $('#plans');
  // Devise : celle du pays du visiteur (détectée par le serveur), modifiable ;
  // le choix suit jusqu'à l'inscription.
  const CUR_KEY = 'pear_currency';
  const savedCur = () => { try { return localStorage.getItem(CUR_KEY) || ''; } catch (_) { return ''; } };
  function loadPlans(cur) {
    fetch('/api/platform/plans' + (cur ? '?currency=' + encodeURIComponent(cur) : '')).then(r => r.json()).then(d => {
      const list = Array.isArray(d) ? d : d.plans, code = d.currency || 'EUR';
      const money = n => new Intl.NumberFormat(LOC(), { style: 'currency', currency: code, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
      plans.innerHTML = list.map(p => `<div class="plan rv in${p.id === 'business' ? ' on' : ''}">
        <span class="tag-pill">${esc(T(p.label))}</span>
        <div class="price">${money(p.price)}<small>${esc(T('/ siège / mois'))}</small></div>
        <p>${esc(T(p.desc))}</p>
        <ul>${p.features.map(f => `<li>${esc(T(f))}</li>`).join('')}</ul>
        <a class="${p.id === 'business' ? 'b-black' : 'b-line'}" href="/signup?currency=${code}">${esc(T('Commencer l’essai'))}</a></div>`).join('');
      let pick = document.getElementById('cur-pick');
      if (!pick && d.currencies) {
        pick = document.createElement('div'); pick.className = 'cur-pick rv in'; pick.id = 'cur-pick';
        pick.innerHTML = `<span>${esc(T('Prix affichés en'))}</span><select aria-label="${esc(T('Devise'))}">${d.currencies.map(c => `<option>${c}</option>`).join('')}</select>`;
        plans.parentNode.insertBefore(pick, plans);
        pick.querySelector('select').addEventListener('change', e => { try { localStorage.setItem(CUR_KEY, e.target.value); } catch (_) {} loadPlans(e.target.value); });
      }
      if (pick) pick.querySelector('select').value = code;
    }).catch(() => {});
  }
  if (plans) loadPlans(savedCur());

  // Métiers (pied de page)
  const foot = $('#foot-packs');
  if (foot) fetch('/api/platform/packs').then(r => r.json()).then(list => {
    foot.innerHTML = list.map(p => `<li><a href="/signup?pack=${encodeURIComponent(p.id)}">${esc(T(p.label))}</a></li>`).join('');
  }).catch(() => {});

  // Ouvrir un espace
  const go = $('#go');
  if (go) go.addEventListener('submit', e => {
    e.preventDefault();
    const v = $('#go-slug').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^.*\/o\//, '').split(/[./?#\s]/)[0];
    if (v) location.href = '/o/' + encodeURIComponent(v); else $('#go-slug').focus();
  });
  const fo = $('#foot-open');
  if (fo) fo.addEventListener('click', e => { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); setTimeout(() => $('#go-slug') && $('#go-slug').focus(), 500); });
  const y = $('#year'); if (y) y.textContent = new Date().getFullYear();

  // Sommaire d'une page éditoriale : la rubrique lue est surlignée.
  const toc = $$('.toc a');
  if (toc.length) {
    const map = new Map(toc.map(a => [a.getAttribute('href').slice(1), a]));
    const to = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { toc.forEach(a => a.classList.remove('on')); const a = map.get(e.target.id); if (a) a.classList.add('on'); }
    }), { rootMargin: '-20% 0px -70% 0px' });
    $$('.doc section[id]').forEach(s => to.observe(s));
  }
})();
