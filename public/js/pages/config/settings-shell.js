// ══════════════════════════════════════════════════════════════
// RÉGLAGES — le cadre commun de la Configuration
//
// La Configuration n'est plus une page de cartes : c'est un ensemble de
// pages, chacune avec son adresse (#configuration/<rubrique>), réunies
// dans un même cadre :
//   · à gauche, le menu des réglages (recherche, groupes, état de chaque
//     rubrique) ;
//   · en tête de chaque rubrique, le même en-tête (fil d'Ariane, titre,
//     description, état) ;
//   · « Configuration » elle-même devient l'accueil : l'espace en un coup
//     d'œil, ce qui attend une décision, et l'annuaire des rubriques.
//
// Tout part du registre ci-dessous. Ajouter une rubrique, c'est ajouter
// une entrée à PearSettings.sections (ou appeler PearSettings.register) :
// le menu, l'en-tête, la recherche, l'accueil et les liens directs
// suivent sans autre code.
// ══════════════════════════════════════════════════════════════
(function () {
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const E = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (n, cls) => (typeof window.ion === 'function' ? window.ion(n, cls) : '');
  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const groups = [
    { id: 'espace',   title: 'Espace de travail', desc: 'Identité, membres et structure de votre espace', icon: 'business-outline' },
    { id: 'ops',      title: 'Opérations',        desc: 'Les règles qui cadrent le travail de l’équipe',  icon: 'options-outline' },
    { id: 'outils',   title: 'Formation',         desc: 'La formation de l’équipe',                icon: 'school-outline' },
    { id: 'securite', title: 'Sécurité et accès', desc: 'Qui voit quoi, et qui est connecté',             icon: 'shield-checkmark-outline' },
  ];

  // `own: false` : la page existe aussi hors des réglages (elle a son
  // entrée dans la barre latérale) ; le cadre n'apparaît que si on y
  // arrive depuis les réglages.
  const sections = [
    { id: 'organisation', group: 'espace', title: 'Organisation', icon: 'business-outline', own: false,
      desc: 'Membres, invitations, sièges, abonnement, marque et modules', kw: 'membres invitation siege abonnement facturation logo marque modules journal' },
    { id: 'cfg-general', group: 'espace', title: 'Général', icon: 'options-outline',
      desc: 'Vos sites et les personnes de l’équipe', kw: 'sites domaines statuts fuseau equipe personnes' },

    { id: 'cfg-sla', module: 'tickets', group: 'ops', title: 'Délais de traitement', icon: 'stopwatch-outline',
      desc: 'Aucun, un délai unique, ou un délai par type et priorité', kw: 'SLA delai duree echeance priorite' },
    { id: 'cfg-goals', group: 'ops', title: 'Objectifs d’équipe', icon: 'locate-outline',
      desc: 'Les cibles que le tableau de bord compare', kw: 'objectifs cibles' },
    { id: 'cfg-rota', module: 'planning', group: 'ops', title: 'Rotations', icon: 'calendar-outline',
      desc: 'Créneaux par site et génération des rotations', kw: 'shift rota planning creneaux' },
    { id: 'cfg-annonces', group: 'ops', title: 'Annonces', icon: 'megaphone-outline',
      desc: 'Messages à l’équipe et rappels automatiques', kw: 'notification cloche bande rappels' },

    { id: 'cfg-quiz', module: 'academy', group: 'outils', title: 'Quiz', icon: 'help-circle-outline',
      desc: 'Banque de questions et quiz de l’équipe', kw: 'questions formation' },

    { id: 'cfg-vues', legacy: true, group: 'securite', title: 'Vues par profil', icon: 'eye-outline',
      desc: 'Les pages que chaque profil voit, et les pages réservées', kw: 'profil navigation pages reservees' },
    { id: 'cfg-security', legacy: true, group: 'securite', title: 'Accès et sécurité', icon: 'lock-closed-outline',
      desc: 'Mots de passe et identifiants autorisés', kw: 'mot de passe securite identifiants acces' },
    { id: 'cfg-ia', group: 'securite', title: 'IA connectées', icon: 'sparkles-outline',
      desc: 'Les IA de l’entreprise qui gèrent équipes, membres, indicateurs et modules', kw: 'ia intelligence artificielle agent copilot claude mcp api jeton token audit',
      visible: () => !(window.PearlOrg && PearlOrg.account) || ['owner', 'admin'].includes(PearlOrg.account.role) },
    { id: 'cfg-sessions', group: 'securite', title: 'Sessions actives', icon: 'desktop-outline',
      desc: 'Qui est connecté, depuis où, et déconnexion', kw: 'connexion presence deconnecter' },
  ];

  const S = window.PearSettings = {
    groups, sections,
    register(sec) { if (sec && sec.id && !sections.some(s => s.id === sec.id)) sections.push(sec); },
    get: id => sections.find(s => s.id === id) || null,
    // Une rubrique n'existe que si son module est actif pour l'espace :
    // pas de rotations sans planning, pas de délais sans tickets.
    moduleOn: m => !m || typeof pearlModuleOn !== 'function' || pearlModuleOn(m),
    // Accès « à l'ancienne » (mots de passe partagés, identifiants
    // autorisés, vues par profil) : seulement sans comptes. Avec des
    // comptes, les accès se règlent par les rôles, dans Organisation.
    visible: s => !(s.legacy && window.PearlOrg && PearlOrg.account) && S.moduleOn(s.module) && (typeof pearlPageOn !== 'function' || pearlPageOn(s.id)) && (!s.visible || s.visible()),
    status: id => { try { return typeof _cfgEtat === 'function' ? _cfgEtat(id) : null; } catch (_) { return null; } },
    open, pending: null,
  };

  // Compatibilité : libellés des rubriques lus par la présence et les
  // vues par profil.
  Object.defineProperty(window, 'CFG_RUBRIQUES', { configurable: true,
    get: () => sections.map(x => ({ page: x.id, titre: T(x.title), desc: T(x.desc), grp: x.group })) });

  let ctx = false;   // arrivé depuis les réglages (pour les pages own: false)
  let query = '';

  function open(id) {
    ctx = true;
    // La vue d'ensemble n'est montrée que si on la demande (lien « Vue
    // d'ensemble », fil d'Ariane). « Paramètres » ouvre une vraie rubrique.
    if (!id || id === 'config') S.hubAsked = true;
    window.renderPage(id || 'config');
  }

  // ── Menu latéral ───────────────────────────────────────────
  function navHtml(cur) {
    const q = fold(query).split(/\s+/).filter(Boolean);
    const match = s => !q.length || q.every(m => fold(`${T(s.title)} ${s.title} ${T(s.desc)} ${s.kw || ''}`).split(/[^a-z0-9]+/).some(t => t.startsWith(m)));
    const list = sections.filter(s => S.visible(s) && match(s));
    const item = s => {
      const e = S.status(s.id);
      const dot = e && (e.t === 'bad' || e.t === 'warn') ? `<i class="cfs-dot is-${e.t}" title="${E(T(e.txt))}"></i>` : '';
      return `<a href="#configuration/${s.id}" class="cfs-item${s.id === cur ? ' on' : ''}" data-cfs="${s.id}" ${s.id === cur ? 'aria-current="page"' : ''}>
        ${I(s.icon)}<span>${E(T(s.title))}</span>${dot}</a>`;
    };
    const body = q.length
      ? (list.length ? `<div class="cfs-grp">${list.map(item).join('')}</div>` : `<p class="cfs-none">${E(T('Aucune rubrique ne correspond.'))}</p>`)
      : groups.map(g => {
          const items = list.filter(s => s.group === g.id);
          return items.length ? `<div class="cfs-grp"><div class="cfs-gt">${E(T(g.title))}</div>${items.map(item).join('')}</div>` : '';
        }).join('');
    return `<div class="cfs-nav-in">
      <a href="#configuration" class="cfs-home${cur === 'config' ? ' on' : ''}" data-cfs="config">${I('home-outline')}<span>${E(T('Vue d’ensemble'))}</span></a>
      <label class="cfs-search">${I('search-outline')}
        <input type="search" id="cfs-q" placeholder="${E(T('Rechercher un réglage'))}" value="${E(query)}" autocomplete="off" aria-label="${E(T('Rechercher un réglage'))}">
      </label>
      ${body}
    </div>`;
  }

  function paintNav(cur) {
    const main = document.querySelector('.main');
    if (!main) return;
    let nav = document.getElementById('cfs-nav');
    if (!nav) {
      nav = document.createElement('nav');
      nav.id = 'cfs-nav';
      nav.setAttribute('aria-label', T('Réglages'));
      main.prepend(nav);
      nav.addEventListener('click', ev => {
        const a = ev.target.closest('[data-cfs]');
        if (!a) return;
        ev.preventDefault();
        open(a.dataset.cfs);
      });
      nav.addEventListener('input', ev => {
        if (ev.target.id !== 'cfs-q') return;
        query = ev.target.value;
        const pos = ev.target.selectionStart;
        nav.innerHTML = navHtml(currentId());
        const inp = document.getElementById('cfs-q');
        inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {}
      });
      nav.addEventListener('keydown', ev => {
        if (ev.target.id !== 'cfs-q') return;
        if (ev.key === 'Enter') { const f = nav.querySelector('.cfs-grp [data-cfs]'); if (f) { query = ''; open(f.dataset.cfs); } }
        if (ev.key === 'Escape') { query = ''; nav.innerHTML = navHtml(currentId()); }
      });
    }
    nav.innerHTML = navHtml(cur);
    const on = nav.querySelector('.cfs-item.on');
    if (on && on.scrollIntoView && window.matchMedia('(max-width: 900px)').matches) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // ── En-tête commun de chaque rubrique ──────────────────────
  function paintHead(id) {
    const s = S.get(id), page = document.getElementById('page-' + id);
    if (!s || !page) return;
    const g = groups.find(x => x.id === s.group);
    // L'ancien titre de la rubrique laisse la place à l'en-tête commun ;
    // ses boutons d'action, eux, restent où ils sont.
    const t = page.querySelector('.page-title');
    if (t && !t.closest('.cfs-head')) {
      t.classList.add('cfs-legacy');
      const sub = t.parentElement && t.parentElement.querySelector('.page-sub, .page-subtitle');
      if (sub) sub.classList.add('cfs-legacy');
    }
    // Les blocs d'une rubrique liés à un module (data-module="tickets"…)
    // disparaissent quand ce module est inactif.
    page.querySelectorAll('[data-module]').forEach(b => { b.hidden = !S.moduleOn(b.dataset.module); });
    const comptes = !!(window.PearlOrg && PearlOrg.account);
    page.querySelectorAll('[data-legacy-id]').forEach(b => { b.hidden = comptes; });
    let h = page.querySelector(':scope > .cfs-head');
    if (!h) { h = document.createElement('header'); h.className = 'cfs-head'; page.prepend(h); }
    const e = S.status(id);
    h.innerHTML = `<div class="cfs-crumb"><a href="#configuration" data-cfs-home>${E(T('Configuration'))}</a>${I('chevron-forward')}<span>${E(T(g ? g.title : ''))}</span></div>
      <div class="cfs-title"><span class="cfs-tile">${I(s.icon)}</span>
        <div><h1>${E(T(s.title))}</h1><p>${E(T(s.desc))}</p></div>
        ${e ? `<span class="cfs-badge${e.t ? ' is-' + e.t : ''}">${E(T(e.txt))}</span>` : ''}</div>`;
    h.querySelector('[data-cfs-home]').onclick = ev => { ev.preventDefault(); open('config'); };
  }

  // ── Accueil de la Configuration ────────────────────────────
  window.renderConfigHub = function () {
    const el = document.getElementById('cfg-home');
    if (!el) return;
    if (S.pending) { const p = S.pending; S.pending = null; if (p !== 'config' && S.get(p)) { open(p); return; } }
    if (!S.hubAsked) {
      const first = sections.find(s => S.visible(s) && s.own !== false);
      if (first) { open(first.id); return; }
    }
    S.hubAsked = false;
    const o = window.PearlOrg || {};
    const name = (o.tenant && o.tenant.name) || T('Votre espace');
    const slug = o.tenant && o.tenant.slug;
    const vis = sections.filter(S.visible);
    const alerts = vis.map(s => ({ s, e: S.status(s.id) })).filter(x => x.e && (x.e.t === 'bad' || x.e.t === 'warn'));
    el.innerHTML = `
      <header class="cfs-hero">
        <div class="cfs-hero-t"><span class="cfs-k">${E(T('Configuration'))}</span>
          <h1>${E(name)}</h1>
          <p>${E(T('Tous les réglages de votre espace, rangés par usage.'))}${slug ? ` <span class="cfs-slug">/o/${E(slug)}</span>` : ''}</p></div>
      </header>
      <section class="cfs-health${alerts.length ? '' : ' is-ok'}">
        <span class="cfs-health-ic">${I(alerts.length ? 'alert-circle-outline' : 'checkmark-circle-outline')}</span>
        <div class="cfs-health-t"><b>${E(T(alerts.length ? 'À regarder' : 'Tout est en ordre'))}</b>
          <span>${E(T(alerts.length ? 'Ces réglages attendent une décision.' : 'Aucune rubrique n’attend de décision.'))}</span></div>
        ${alerts.length ? `<div class="cfs-health-l">${alerts.map(({ s, e }) =>
          `<button type="button" class="cfs-chip is-${e.t}" data-cfs-open="${e.go || s.id}">${E(T(s.title))} · ${E(T(e.txt))}${I('chevron-forward')}</button>`).join('')}</div>` : ''}
      </section>
      <div class="cfs-dir">${groups.map(g => {
        const items = vis.filter(s => s.group === g.id);
        if (!items.length) return '';
        return `<section class="cfs-card">
          <header><span class="cfs-card-ic">${I(g.icon)}</span><div><h2>${E(T(g.title))}</h2><p>${E(T(g.desc))}</p></div></header>
          <div class="cfs-links">${items.map(s => {
            const e = S.status(s.id);
            return `<button type="button" class="cfs-link" data-cfs-open="${s.id}">
              <span class="cfs-link-t"><b>${E(T(s.title))}</b><small>${E(T(s.desc))}</small></span>
              ${e ? `<span class="cfs-badge${e.t ? ' is-' + e.t : ''}">${E(T(e.txt))}</span>` : ''}${I('chevron-forward', 'cfs-arrow')}</button>`;
          }).join('')}</div></section>`;
      }).join('')}</div>`;
    el.querySelectorAll('[data-cfs-open]').forEach(b => { b.onclick = () => open(b.dataset.cfsOpen); });
    // Le déverrouillage est asynchrone : le cadre s'affiche ici aussi.
    const main = document.querySelector('.main');
    if (main && document.getElementById('page-config')?.classList.contains('active')) { cur = 'config'; main.classList.add('cfs-on'); paintNav('config'); }
  };

  // ── Synchronisation avec la navigation ─────────────────────
  let cur = null;
  const currentId = () => cur;

  function sync(page) {
    const main = document.querySelector('.main');
    if (!main) return;
    const s = S.get(page);
    const isHome = page === 'config';
    const unlocked = typeof configUnlocked === 'undefined' || configUnlocked || (window.AdminSession && AdminSession.active);
    const show = (isHome && unlocked) || (s && (s.own !== false || ctx));
    if (!(isHome || s)) ctx = false;
    if (!show) {
      main.classList.remove('cfs-on'); cur = null;
      if (/^#configuration(\/|$)/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} }
      return;
    }
    cur = page;
    main.classList.add('cfs-on');
    paintNav(page);
    if (s) paintHead(page);
    const want = isHome ? '#configuration' : `#configuration/${page}`;
    if (location.hash !== want) { try { history.replaceState(null, '', location.pathname + location.search + want); } catch (_) {} }
    main.scrollTop = 0;
  }

  const prev = window.renderPage;
  window.renderPage = function (page) {
    const r = prev.apply(this, arguments);
    try { sync(page); } catch (e) { console.warn('settings', e); }
    return r;
  };
  window.addEventListener('hashchange', () => {
    const m = /^#configuration(?:\/([\w-]+))?$/.exec(location.hash);
    if (m && (m[1] || 'config') !== cur) open(m[1] || 'config');
  });
})();
