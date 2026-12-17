// ══════════════════════════════════════════════════════════════
// PREMIERS PAS (après l'inscription)
//
// Une courte liste sur le tableau de bord, pour le propriétaire ou un
// administrateur d'un nouvel espace : composer son tableau de bord, saisir
// un indicateur, inviter l'équipe, créer un premier ticket (si le module
// est actif). Chaque étape se coche seule quand elle est faite, ou à la
// main ; « Masquer » range la liste pour de bon (mémorisé par espace).
// ══════════════════════════════════════════════════════════════
(function () {
  const T = s => (window.pearTr ? window.pearTr(s) : s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const org = () => window.PearlOrg || {};
  const key = k => `pear-fs-${k}:${(org().tenant && org().tenant.slug) || 'default'}`;
  const read = k => { try { return JSON.parse(localStorage.getItem(key(k)) || 'null'); } catch (_) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch (_) {} };
  const nav = page => { const n = document.querySelector(`.nav-item[data-page="${page}"]`); if (n) n.click(); };

  let team = null; // { members, invites } : chargé une fois

  function steps() {
    const d = (typeof HM !== 'undefined' && HM.data) || {};
    const metrics = d.metrics || [];
    const on = p => (typeof pearlPageOn === 'function' ? pearlPageOn(p) : true);
    const list = [
      { id: 'layout', title: 'Choisir vos widgets', desc: 'Gardez sur le tableau de bord les blocs qui comptent pour vous.',
        done: d.source && d.source !== 'default', cta: 'Personnaliser', go: () => { if (typeof hmStartEdit === 'function') hmStartEdit(); } },
      { id: 'metric', title: 'Saisir un premier indicateur', desc: "Chiffre d'affaires, satisfaction, production : une valeur suffit pour démarrer.",
        done: metrics.some(m => m.entries_count > 0), cta: 'Ouvrir les indicateurs',
        go: () => { if (typeof hmStartEdit === 'function') hmStartEdit(); if (typeof hmOpenMetrics === 'function') hmOpenMetrics(); }, hide: !d.can_edit_org },
      { id: 'team', title: 'Inviter votre équipe', desc: 'Chacun reçoit un lien pour rejoindre votre espace avec son rôle.',
        done: !!team && (team.members > 1 || team.invites > 0), cta: 'Inviter', go: () => nav('organisation') },
      { id: 'ticket', title: 'Créer un premier ticket', desc: 'Une demande, une intervention ou un incident, avec son délai.',
        done: typeof allTicketsRaw === 'function' && allTicketsRaw().length > 0, cta: 'Nouveau ticket',
        go: () => { nav('site'); if (typeof openNewTicket === 'function') setTimeout(() => openNewTicket('site'), 120); }, hide: !on('site') },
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

  window.renderFirstSteps = async function () {
    const box = document.getElementById('first-steps');
    if (!box) return;
    if (!eligible() || (typeof HM !== 'undefined' && HM.edit)) { box.innerHTML = ''; return; }
    await loadTeam();
    const list = steps();
    const n = list.filter(s => s.done).length;
    const all = n === list.length;
    box.innerHTML = `<section class="fs" aria-label="${esc(T('Premiers pas'))}">
      <div class="fs-head">
        <div><span class="fs-k">${esc(T('Premiers pas'))}</span>
          <h2>${esc(T(all ? 'Votre espace est prêt.' : 'Bien démarrer avec Pear'))}</h2></div>
        <div class="fs-r"><span class="fs-n">${n} ${esc(T('sur'))} ${list.length}</span>
          <button type="button" class="fs-hide" data-fs-hide>${esc(T('Masquer'))}</button></div>
      </div>
      <div class="fs-bar"><i style="width:${Math.round(n / list.length * 100)}%"></i></div>
      <ol class="fs-list">${list.map(s => `<li class="${s.done ? 'done' : ''}">
        <button type="button" class="fs-check" data-fs-tick="${s.id}" aria-pressed="${s.done}" aria-label="${esc(T(s.done ? 'Marquer comme à faire' : 'Marquer comme fait'))}">
          <svg class="ion" aria-hidden="true" viewBox="0 0 512 512"><path d="M416 128 192 384l-96-96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg></button>
        <div class="fs-t"><b>${esc(T(s.title))}</b><span>${esc(T(s.desc))}</span></div>
        ${s.done ? '' : `<button type="button" class="fs-go" data-fs-go="${s.id}">${esc(T(s.cta))} →</button>`}
      </li>`).join('')}</ol>
      <p class="fs-imp">${esc(T('Vos équipes ou vos tickets sont déjà dans Excel ?'))} <button type="button" data-fs-import>${esc(T('Demander un import à l’équipe Pear'))}</button></p>
    </section>`;
    box.querySelector('[data-fs-import]').onclick = () => { if (window.PearHelp) PearHelp.open('import'); };
    box.querySelector('[data-fs-hide]').onclick = () => { write('hidden', true); box.innerHTML = ''; };
    box.querySelectorAll('[data-fs-tick]').forEach(b => b.onclick = () => {
      const m = read('done') || {}; const id = b.dataset.fsTick;
      const cur = steps().find(s => s.id === id);
      m[id] = !(cur && cur.done); write('done', m); window.renderFirstSteps();
    });
    box.querySelectorAll('[data-fs-go]').forEach(b => b.onclick = () => { const s = list.find(x => x.id === b.dataset.fsGo); if (s) s.go(); });
  };
})();
