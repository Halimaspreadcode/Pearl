/* Mode clair / sombre du site public (landing, Sécurité).
   Chargé dans <head>, avant les styles : la page s'affiche directement
   dans le bon mode, sans éclair blanc. Le choix est partagé avec
   l'application (même clé « fo-theme ») ; sans choix, on suit le système. */
(function () {
  'use strict';
  const KEY = 'fo-theme';
  const root = document.documentElement;
  const saved = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  const sys = () => (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const SUN = '<svg class="ion" aria-hidden="true" viewBox="0 0 512 512"><path d="M256 48v48M256 416v48M403.08 108.92l-33.94 33.94M142.86 369.14l-33.94 33.94M464 256h-48M96 256H48M403.08 403.08l-33.94-33.94M142.86 142.86l-33.94-33.94" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/><circle cx="256" cy="256" r="80" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/></svg>';
  const MOON = '<svg class="ion" aria-hidden="true" viewBox="0 0 512 512"><path d="M160 136c0-30.62 4.51-61.61 16-88C99.57 81.27 48 159.32 48 248c0 119.29 96.71 216 216 216 88.68 0 166.73-51.57 200-128-26.39 11.49-57.38 16-88 16-119.29 0-216-96.71-216-216" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>';

  function apply(mode) {
    root.setAttribute('data-theme', mode);
    root.style.colorScheme = mode;
    document.querySelectorAll('[data-theme-toggle]').forEach(b => {
      // L'icône montre le mode vers lequel on bascule.
      b.innerHTML = mode === 'dark' ? SUN : MOON;
      const l = T(mode === 'dark' ? 'Mode clair' : 'Mode sombre');
      b.setAttribute('aria-label', l); b.title = l;
    });
  }
  apply(saved() || sys());

  function wire() {
    apply(root.getAttribute('data-theme') || 'light');
    document.querySelectorAll('[data-theme-toggle]').forEach(b => b.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.classList.add('theme-anim');
      apply(next);
      try { localStorage.setItem(KEY, next); localStorage.setItem('pear-ui', '2'); } catch (_) {}
      setTimeout(() => root.classList.remove('theme-anim'), 450);
    }));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  // Sans choix enregistré, on suit le système s'il change.
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!saved()) apply(sys()); });
})();
