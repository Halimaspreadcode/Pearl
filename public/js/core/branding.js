// ══════════════════════════════════════════════════════════════
// MARQUE BLANCHE ET MODULES DE L'ORGANISATION
//
// Lit /api/platform/me (ou /api/platform/brand avant connexion) et
// applique : nom de l'organisation, logo, couleur principale, titre de
// l'onglet ; masque les entrées de menu des modules non activés.
// window.PearlOrg garde la réponse pour les autres écrans.
// ══════════════════════════════════════════════════════════════
(function () {
  window.PearlOrg = { tenant: null, modules: null, pages: null, all_pages: [], account: null, accounts: false, pret: false };

  const HEX = /^#[0-9a-f]{6}$/i;
  function appliquerMarque(name, b) {
    b = b || {};
    const nom = b.name || name;
    if (nom) {
      document.title = nom;
      document.querySelectorAll('.sidebar-brand-name').forEach(el => { el.textContent = nom; });
    }
    document.querySelectorAll('.sidebar-brand-sub').forEach(el => { el.textContent = b.tagline || ''; });
    // Sans logo importé : l'initiale de l'organisation, pas un pictogramme.
    if (nom) document.querySelectorAll('.sidebar-mono').forEach(el => { el.textContent = String(nom).trim().charAt(0).toUpperCase() || 'P'; });
    if (b.logo) {
      document.querySelectorAll('.sidebar-logo').forEach(svg => {
        const img = document.createElement('img');
        img.className = 'sidebar-logo'; img.alt = ''; img.src = b.logo;
        img.style.objectFit = 'contain';
        svg.replaceWith(img);
      });
    }
    if (HEX.test(b.primary || '')) {
      const r = document.documentElement.style;
      // Couleur de marque : tous les accents en découlent (pear-theme.css) ;
      // en sombre, une version éclaircie pour garder le contraste.
      r.setProperty('--pear-green', b.primary);
      r.setProperty('--pear-green-dk', `color-mix(in srgb, ${b.primary} 70%, #fff)`);
    }
  }

  // Pages des modules non activés : masquées dans la barre, quoi qu'en
  // disent les profils de navigation.
  function appliquerModules() {
    const o = window.PearlOrg;
    if (!o.pages || !o.all_pages) return;
    const off = new Set(o.all_pages.filter(p => !o.pages.includes(p)));
    let st = document.getElementById('pearl-mod-style');
    if (!st) { st = document.createElement('style'); st.id = 'pearl-mod-style'; document.head.appendChild(st); }
    // Blocs liés à un module inactif (data-module="tickets"…) : masqués
    // aussi par la feuille, même si l'écran s'est affiché avant la réponse
    // de /api/platform/me (ouverture directe d'une page de Configuration).
    const modsOff = Array.isArray(o.modules) && Array.isArray(o.all_modules) ? o.all_modules.filter(m => !o.modules.includes(m)) : [];
    const sel = [...[...off].map(p => `.nav-item[data-page="${CSS.escape(p)}"]`), ...modsOff.map(m => `[data-module="${CSS.escape(m)}"]`)];
    st.textContent = sel.length ? `${sel.join(',')}{display:none !important}` : '';
    // Gardée pour le prochain chargement : la barre s'affiche d'emblée juste.
    try { localStorage.setItem('pearl-org-pages', JSON.stringify({ css: st.textContent })); } catch (e) {}
    // Les titres de section restés sans item disparaissent avec eux.
    if (typeof window.applyNavMode === 'function') { try { window.applyNavMode(); } catch (e) {} }
  }
  window.pearlModuleOn = id => !window.PearlOrg.modules || window.PearlOrg.modules.includes(id);
  window.pearlPageOn = p => !window.PearlOrg.pages || !window.PearlOrg.all_pages.includes(p) || window.PearlOrg.pages.includes(p);

  function charger() {
    return fetch('/api/platform/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : fetch('/api/platform/brand', { credentials: 'same-origin' }).then(x => x.json()).then(j => ({ brandOnly: j }))))
      .then(j => {
        if (j.brandOnly) {
          Object.assign(window.PearlOrg, { accounts: !!j.brandOnly.accounts, switch_url: j.brandOnly.switch_url || null, pret: true });
          appliquerMarque(j.brandOnly.name, j.brandOnly.branding);
          return;
        }
        Object.assign(window.PearlOrg, j, { pret: true });
        appliquerMarque(j.tenant && j.tenant.name, j.tenant && j.tenant.branding);
        appliquerModules();
      })
      .catch(() => { window.PearlOrg.pret = true; })
      .then(() => {
        if (typeof window.applyNavMode === 'function') { try { window.applyNavMode(); } catch (e) {} }
        document.documentElement.classList.remove('org-loading');
      });
  }
  window.pearlReloadOrg = charger;
  const go = () => charger();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
