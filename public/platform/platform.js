// Commun aux pages de la plateforme : thème (partagé avec l'app, clé
// fo-theme, sombre par défaut comme le tableau de bord), logo, échappement.
(function () {
  // Le site public est toujours clair (style éditorial).
  document.documentElement.setAttribute('data-theme', 'light');
})();

window.esc = function (v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

window.PEARL_LOGO = '';

document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('[data-logo]').forEach(function (el) { el.insertAdjacentHTML('afterbegin', window.PEARL_LOGO); });
  var btn = document.getElementById('theme-btn');
  if (!btn) return;
  var paint = function () {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.innerHTML = dark
      ? '<svg class="ion" viewBox="0 0 512 512" aria-hidden="true"><path d="M256 48v48M256 416v48M403.08 108.92l-33.94 33.94M142.86 369.14l-33.94 33.94M464 256h-48M96 256H48M403.08 403.08l-33.94-33.94M142.86 142.86l-33.94-33.94" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/><circle cx="256" cy="256" r="80" fill="none" stroke="currentColor" stroke-linecap="round" stroke-miterlimit="10" stroke-width="32"/></svg>'
      : '<svg class="ion" viewBox="0 0 512 512" aria-hidden="true"><path d="M160 136c0-30.62 4.51-61.61 16-88C99.57 81.27 48 159.32 48 248c0 119.29 96.71 216 216 216 88.68 0 166.73-51.57 200-128-26.39 11.49-57.38 16-88 16-119.29 0-216-96.71-216-216" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>';
    btn.setAttribute('aria-label', dark ? 'Thème clair' : 'Thème sombre');
  };
  paint();
  btn.addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('fo-theme', next); } catch (e) {}
    paint();
  });
});
