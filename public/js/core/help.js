// ══════════════════════════════════════════════════════════════
// AIDE : panneau « Besoin d'aide ? » (site et application)
//
// Contacts réglés côté serveur (server/platform/support.js) : WhatsApp,
// email, centre d'aide. L'import de données existantes (agents, tickets,
// historiques Excel) n'est pas en libre-service : il passe par l'équipe
// Pear et demande un compte Business ; le panneau le dit et propose d'écrire.
//
// PearHelp.open() ouvre le panneau ; un élément [data-help-fab] reçoit le
// bouton flottant « Aide » (site).
// ══════════════════════════════════════════════════════════════
(function () {
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (n) => (window.ion ? window.ion(n) : '');
  let info = null, box = null, bg = null, lastFocus = null;

  async function load() {
    if (info) return info;
    try { const r = await fetch('/api/platform/support'); info = r.ok ? await r.json() : {}; } catch (_) { info = {}; }
    return info;
  }

  function mail(subject) {
    return info && info.email ? `mailto:${info.email}?subject=${encodeURIComponent(subject)}` : null;
  }

  function render() {
    const i = info || {};
    const ways = [];
    if (i.whatsapp) ways.push(`<a class="ph-way wa" href="https://wa.me/${esc(i.whatsapp)}?text=${encodeURIComponent(T('Bonjour, j’ai une question sur Pear.'))}" target="_blank" rel="noopener">${I('logo-whatsapp')}<span>${esc(T('WhatsApp'))}<small>${esc(T('Réponse rapide en journée'))}</small></span></a>`);
    if (i.email) ways.push(`<a class="ph-way" href="${esc(mail(T('Question sur Pear')))}">${I('mail-outline')}<span>${esc(T('Écrire à l’équipe Pear'))}<small translate="no">${esc(i.email)}</small></span></a>`);
    if (i.url) ways.push(`<a class="ph-way" href="${esc(i.url)}" target="_blank" rel="noopener">${I('book-outline')}<span>${esc(T('Centre d’aide'))}<small>${esc(T('Guides et questions fréquentes'))}</small></span></a>`);
    const imp = mail(T('Import de données existantes'));
    box.innerHTML = `<button type="button" class="ph-x" data-ph-close aria-label="${esc(T('Fermer'))}">${I('close')}</button>
      <h2 id="ph-title">${esc(T('Besoin d’aide ?'))}</h2>
      <p>${esc(T('L’équipe Pear vous répond et vous aide à bien démarrer.'))}</p>
      <div class="ph-ways">${ways.join('') || `<p>${esc(T('Contact indisponible pour le moment.'))}</p>`}</div>
      <div class="ph-imp" id="ph-import">
        <b>${I('cloud-upload-outline')}${esc(T('Importer vos données existantes'))} <span class="ph-tag" translate="no">Business</span></b>
        <p>${esc(T('Vos équipes, tickets ou historiques sont déjà dans Excel ? L’équipe Pear les importe pour vous. Cela nécessite un compte Business.'))}</p>
        ${imp ? `<a href="${esc(imp)}">${esc(T('Contacter l’équipe Pear'))} →</a>` : ''}
      </div>`;
    box.querySelector('[data-ph-close]').onclick = close;
  }

  function ensure() {
    if (box) return;
    bg = document.createElement('div'); bg.className = 'ph-bg'; bg.onclick = close;
    box = document.createElement('div'); box.className = 'ph'; box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'ph-title');
    document.body.append(bg, box);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && box.classList.contains('on')) close(); });
  }

  async function open(focus) {
    ensure();
    lastFocus = document.activeElement;
    await load();
    render();
    bg.classList.add('on'); box.classList.add('on');
    const target = focus === 'import' ? box.querySelector('#ph-import a') : box.querySelector('.ph-way, [data-ph-close]');
    if (target) target.focus();
  }
  function close() {
    if (!box) return;
    bg.classList.remove('on'); box.classList.remove('on');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  window.PearHelp = { open, close };

  function mountFab() {
    document.querySelectorAll('[data-help-fab]').forEach(el => {
      el.innerHTML = `<button type="button" class="ph-fab" aria-haspopup="dialog">${I('help-circle-outline')}<span>${esc(T('Aide'))}</span></button>`;
      el.querySelector('button').onclick = () => open();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountFab); else mountFab();
})();
