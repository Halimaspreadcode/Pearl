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
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/></svg>';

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
