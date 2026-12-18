// ══════════════════════════════════════════════════════════════
// PREMIERS PAS (après l'inscription)
//
// Un guide de démarrage en tête du tableau de bord, pour le propriétaire
// ou un administrateur d'un nouvel espace. À gauche, la progression et les
// étapes ; à droite, l'étape en cours expliquée en détail avec une seule
// action principale. Les étapes se valident seules quand le travail est
// fait (disposition enregistrée, valeur saisie, invitation envoyée,
// ticket créé) ; on peut aussi les marquer à la main.
//
// « Réduire » replie le guide en une barre fine qui garde la reprise à
// portée de main ; « Ne plus afficher » le range pour de bon. Les deux
// sont mémorisés par espace.
// ══════════════════════════════════════════════════════════════
(function () {
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = (n, cls) => (typeof window.ion === 'function' ? window.ion(n, cls) : '');
  const org = () => window.PearlOrg || {};
  const key = k => `pear-fs-${k}:${(org().tenant && org().tenant.slug) || 'default'}`;
  const read = k => { try { return JSON.parse(localStorage.getItem(key(k)) || 'null'); } catch (_) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch (_) {} };
  const nav = page => { const n = document.querySelector(`.nav-item[data-page="${page}"]`); if (n) n.click(); };

  let team = null;     // { members, invites } : chargé une fois
  let focus = null;    // étape affichée à droite (null : la première à faire)
  let lastDone = null; // pour animer une étape qui vient d'être validée

  function steps() {
    const d = (typeof HM !== 'undefined' && HM.data) || {};
    const metrics = d.metrics || [];
    const on = p => (typeof pearlPageOn === 'function' ? pearlPageOn(p) : true);
    const list = [
      { id: 'ready', icon: 'sparkles-outline', time: '',
        title: 'Votre espace est créé',
        desc: 'Sites, modules et couleurs sont en place. Tout reste modifiable dans Configuration.',
        done: true },
      { id: 'layout', icon: 'grid-outline', time: '1 min',
        title: 'Composer votre tableau de bord',
        desc: 'Pear vous propose une disposition. Gardez les blocs qui comptent pour vous, dans l’ordre qui vous parle.',
        points: ['Ajoutez ou retirez des blocs', 'Déplacez-les par glisser-déposer', 'Revenez à la proposition de Pear à tout moment'],
        done: d.source && d.source !== 'default', cta: 'Personnaliser le tableau de bord',
        go: () => { if (typeof hmStartEdit === 'function') hmStartEdit(); } },
      { id: 'metric', icon: 'trending-up-outline', time: '2 min',
        title: 'Mettre en route vos indicateurs',
        desc: 'Certains chiffres se saisissent, par vous ou par l’équipe ; d’autres se calculent tout seuls. Voici qui fait quoi. Pear rappelle chaque saisie au bon moment, en tête du tableau de bord.',
        points: metrics.length ? metrics.slice(0, 4).map(m => `${m.label} : ${typeof _hmSourceTxt === 'function' ? _hmSourceTxt(m).toLowerCase() : ''}`)
          : ['Pear AI propose les indicateurs de votre métier', 'Gardez ceux qui vous parlent', 'Saisissez une première valeur'],
        done: metrics.some(m => m.entries_count > 0) || (metrics.length > 0 && !metrics.some(m => m.source === 'saisie')),
        cta: metrics.length ? 'Voir vos indicateurs' : 'Proposer des indicateurs', hide: !d.can_edit_org,
        go: () => { if (typeof hmOpenMetrics === 'function') hmOpenMetrics(); } },
      { id: 'team', icon: 'people-outline', time: '1 min',
        title: 'Inviter votre équipe',
        desc: 'Chaque personne reçoit un lien pour rejoindre l’espace, avec le rôle que vous choisissez.'
          + (metrics.some(m => m.source === 'saisie' && m.saisie_par === 'equipe') ? ` ${T('Une fois connectée, elle voit en tête de son accueil ce qu’elle doit saisir')} (${metrics.filter(m => m.source === 'saisie' && m.saisie_par === 'equipe').map(m => m.label).slice(0, 3).join(', ')}).` : ''),
        points: ['Une invitation par adresse email', 'Un rôle pour chacun, de l’administrateur à la lecture seule', 'Vous gardez la main sur les accès'],
        done: !!team && (team.members > 1 || team.invites > 0), cta: 'Inviter des personnes',
        go: () => nav('organisation') },
      { id: 'ticket', icon: 'ticket-outline', time: '1 min',
        title: 'Créer un premier ticket',
        desc: 'Une demande, une intervention ou un incident : le ticket suit son délai et toute l’équipe voit où il en est.',
        points: ['Décrivez la demande', 'Le délai démarre tout seul', 'Suivez-le jusqu’à sa résolution'],
        done: typeof allTicketsRaw === 'function' && allTicketsRaw().length > 0, cta: 'Créer un ticket', hide: !on('site'),
        go: () => { nav('site'); if (typeof openNewTicket === 'function') setTimeout(() => openNewTicket('site'), 120); } },
    ].filter(s => !s.hide);
    const manual = read('done') || {};
    list.forEach(s => { s.done = !!(s.done || manual[s.id]); });
    return list;
  }

  async function loadTeam() {
    if (team) return;
    try {
      const [m, i] = await Promise.all([fetch('/api/platform/members'), fetch('/api/platform/invites')]);
      const mj = m.ok ? await m.json() : [], ij = i.ok ? await i.json() : [];
      const n = x => (Array.isArray(x) ? x.length : Array.isArray(x && x.members) ? x.members.length : Array.isArray(x && x.invites) ? x.invites.length : 0);
      team = { members: n(mj), invites: n(ij) };
    } catch (_) { team = { members: 0, invites: 0 }; }
  }

  function eligible() {
    const a = org().account;
    return !!(a && ['owner', 'admin'].includes(a.role)) && !read('hidden');
  }

  // Anneau de progression (dessiné ici : ce n'est pas une icône).
  function ring(n, total, size) {
    const r = size / 2 - 4, c = 2 * Math.PI * r, p = total ? n / total : 0;
    return `<svg class="fs-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="fs-ring-t"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="fs-ring-v" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }

  function greeting() {
    const a = org().account || {};
    const full = (typeof currentUser !== 'undefined' && currentUser && currentUser.name) || a.person_name || a.name || '';
    const first = String(full).trim().split(/\s+/)[0];
    return first ? `${T('Bienvenue')}, ${first}.` : T('Bienvenue dans Pear.');
  }

  function remaining(list) {
    const mins = list.filter(s => !s.done).reduce((t, s) => t + (parseInt(s.time, 10) || 0), 0);
    return mins ? `${T('Encore')} ≈ ${mins} min` : '';
  }

  function renderMini(box, list, n) {
    const next = list.find(s => !s.done);
    box.innerHTML = `<section class="fs fs-mini" aria-label="${esc(T('Premiers pas'))}">
      <div class="fs-mini-ring">${ring(n, list.length, 36)}<span>${n}/${list.length}</span></div>
      <div class="fs-mini-t"><span class="fs-k">${esc(T('Premiers pas'))}</span>
        <b>${next ? esc(T(next.title)) : esc(T('Votre espace est prêt.'))}</b></div>
      ${next && next.go ? `<button type="button" class="fs-btn" data-fs-go="${next.id}">${esc(T('Continuer'))}${ico('arrow-forward')}</button>` : ''}
      <button type="button" class="fs-icon-btn" data-fs-expand aria-label="${esc(T('Afficher le guide'))}" title="${esc(T('Afficher le guide'))}">${ico('chevron-down')}</button>
    </section>`;
  }

  function renderDone(box, list) {
    box.innerHTML = `<section class="fs fs-end" aria-label="${esc(T('Premiers pas'))}">
      <div class="fs-end-badge">${ico('checkmark')}</div>
      <div class="fs-end-t"><span class="fs-k">${esc(T('Premiers pas'))} · ${list.length}/${list.length}</span>
        <h2>${esc(T('Votre espace est prêt.'))}</h2>
        <p>${esc(T('Tout est en place pour piloter avec votre équipe.'))}</p></div>
      <button type="button" class="fs-btn" data-fs-close>${esc(T('Fermer le guide'))}</button>
    </section>`;
  }

  window.renderFirstSteps = async function () {
    const box = document.getElementById('first-steps');
    if (!box) return;
    if (!eligible() || (typeof HM !== 'undefined' && HM.edit)) { box.innerHTML = ''; return; }
    await loadTeam();
    const list = steps();
    const n = list.filter(s => s.done).length;
    const todo = list.filter(s => !s.done);

    if (!todo.length) renderDone(box, list);
    else if (read('mini')) renderMini(box, list, n);
    else {
      const cur = list.find(s => s.id === focus) || todo[0];
      const idx = list.indexOf(cur);
      const nextTodo = todo.find(s => list.indexOf(s) > idx) || todo.find(s => s !== cur);
      box.innerHTML = `<section class="fs" aria-label="${esc(T('Premiers pas'))}">
        <aside class="fs-side">
          <div class="fs-top">
            <div class="fs-ring-w">${ring(n, list.length, 56)}<span><b>${n}</b>/${list.length}</span></div>
            <div><span class="fs-k">${esc(T('Premiers pas'))}</span>
              <h2>${esc(greeting())}</h2>
              <p class="fs-sub">${esc(remaining(list))}</p></div>
          </div>
          <ol class="fs-steps">${list.map((s, i) => `<li>
            <button type="button" class="fs-step${s.done ? ' done' : ''}${s === cur ? ' on' : ''}${s.id === lastDone ? ' just' : ''}" data-fs-focus="${s.id}" ${s === cur ? 'aria-current="step"' : ''}>
              <span class="fs-dot">${s.done ? ico('checkmark') : `<i>${i + 1}</i>`}</span>
              <span class="fs-step-t">${esc(T(s.title))}</span>
              ${s.time && !s.done ? `<span class="fs-time">${esc(s.time)}</span>` : ''}
            </button></li>`).join('')}</ol>
        </aside>
        <div class="fs-main" data-step="${cur.id}">
          <div class="fs-main-top">
            <span class="fs-k">${esc(T('Étape'))} ${idx + 1} ${esc(T('sur'))} ${list.length}</span>
            <div class="fs-tools">
              <button type="button" class="fs-icon-btn" data-fs-mini aria-label="${esc(T('Réduire'))}" title="${esc(T('Réduire'))}">${ico('chevron-up')}</button>
            </div>
          </div>
          <div class="fs-hero">
            <div class="fs-tile">${ico(cur.icon)}</div>
            <div class="fs-hero-t">
              <h3>${esc(T(cur.title))}</h3>
              <p>${esc(T(cur.desc))}</p>
            </div>
          </div>
          ${cur.points ? `<ul class="fs-points">${cur.points.map(p => `<li>${ico('checkmark-circle-outline')}<span>${esc(T(p))}</span></li>`).join('')}</ul>` : ''}
          <div class="fs-actions">
            ${cur.done
              ? (nextTodo ? `<button type="button" class="fs-btn" data-fs-focus="${nextTodo.id}">${esc(T('Étape suivante'))}${ico('arrow-forward')}</button>` : '')
              : `<button type="button" class="fs-btn" data-fs-go="${cur.id}">${esc(T(cur.cta))}${ico('arrow-forward')}</button>
                 <button type="button" class="fs-link" data-fs-tick="${cur.id}">${esc(T('C’est déjà fait'))}</button>`}
            ${!cur.done && nextTodo ? `<button type="button" class="fs-link fs-skip" data-fs-focus="${nextTodo.id}">${esc(T('Plus tard'))}</button>` : ''}
          </div>
          <div class="fs-foot">
            <button type="button" class="fs-imp" data-fs-import>${ico('cloud-upload-outline')}<span>${esc(T('Vos données sont déjà dans Excel ?'))} <u>${esc(T('L’équipe Pear les importe pour vous'))}</u></span></button>
            <button type="button" class="fs-link fs-never" data-fs-hide>${esc(T('Ne plus afficher'))}</button>
          </div>
        </div>
      </section>`;
    }
    lastDone = null;
    bind(box, list);
  };

  function bind(box, list) {
    const on = (sel, fn) => box.querySelectorAll(sel).forEach(b => { b.onclick = () => fn(b); });
    on('[data-fs-focus]', b => { focus = b.dataset.fsFocus; window.renderFirstSteps(); });
    on('[data-fs-go]', b => { const s = list.find(x => x.id === b.dataset.fsGo); if (s && s.go) s.go(); });
    on('[data-fs-tick]', b => {
      const m = read('done') || {}; m[b.dataset.fsTick] = true; write('done', m);
      lastDone = b.dataset.fsTick; focus = null; window.renderFirstSteps();
    });
    on('[data-fs-mini]', () => { write('mini', true); window.renderFirstSteps(); });
    on('[data-fs-expand]', () => { write('mini', false); window.renderFirstSteps(); });
    on('[data-fs-import]', () => { if (window.PearHelp) PearHelp.open('import'); });
    on('[data-fs-hide]', () => { write('hidden', true); box.innerHTML = ''; });
    on('[data-fs-close]', () => { write('hidden', true); box.innerHTML = ''; });
  }

  // Une étape peut être faite ailleurs (invitation envoyée depuis
  // Organisation…) : on relit l'équipe en revenant sur l'onglet.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.getElementById('first-steps') && eligible()) { team = null; window.renderFirstSteps(); }
  });
})();
