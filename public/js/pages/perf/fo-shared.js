// ══════════════════════════════════════════════════════════════
// AGENTS : helpers partagés
// Repris de l'ancien FO Dashboard et du Daily Check-up (supprimés) :
// avatars, score de livraison (My Team), Trust Matrix (Performance) et
// pastilles de choix (formulaire Weekly Progress).
// ══════════════════════════════════════════════════════════════

const AVATAR_COLORS_FO = ['#C7000B','#2563EB','#059669','#7C3AED','#D97706','#0891B2','#BE185D','#65A30D','#DC2626','#0D9488'];


// Un seul écouteur délégué par groupe : _initPills est rappelé à chaque
// ouverture de panneau et empilait auparavant un écouteur par chip et
// par ouverture. La garde `_pillsBound` rend l'appel idempotent.
function _initPills(containerId) {
  const container = document.getElementById(containerId);
  if (!container || container._pillsBound) return;
  container._pillsBound = true;
  container.setAttribute('role', 'radiogroup');

  const select = pill => {
    const radio = pill.querySelector('input[type=radio]');
    if (!radio) return;
    radio.checked = true;
    container.querySelectorAll('.fotask-pill').forEach(p => {
      const on = p === pill;
      p.classList.toggle('fotask-pill-active', on);
      p.setAttribute('aria-checked', String(on));
    });
    // Les aperçus / avatars branchés en `change` ne se déclenchaient pas :
    // cocher un radio par script n'émet pas l'évènement.
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  };

  container.addEventListener('click', e => {
    const pill = e.target.closest('.fotask-pill');
    if (pill && container.contains(pill)) select(pill);
  });

  // Flèches ← → pour parcourir le groupe, comme un radiogroup natif.
  container.addEventListener('keydown', e => {
    if (!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key)) return;
    const pills = [...container.querySelectorAll('.fotask-pill')];
    const cur = pills.findIndex(p => p.classList.contains('fotask-pill-active'));
    const step = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
    const next = pills[(Math.max(cur, 0) + step + pills.length) % pills.length];
    if (!next) return;
    e.preventDefault();
    select(next);
    next.querySelector('input[type=radio]')?.focus();
  });
}

function _setPill(containerId, value) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll('.fotask-pill').forEach(pill => {
    const radio = pill.querySelector('input[type=radio]');
    if (!radio) return;
    const match = radio.value === value;
    pill.classList.toggle('fotask-pill-active', match);
    pill.setAttribute('aria-checked', String(match));
    radio.checked = match;
  });
}

function _foFilterTickets(fo) {
  // Tous les tickets de l'agent, tous sites (le filtre de période vivait
  // dans l'ancien FO Dashboard).
  const period = 'all', tracker = 'both';

  let pool = [];
  pool = pool.concat(ticketsInScope(tracker === 'both' ? 'ALL' : tracker.toUpperCase()));
  pool = pool.filter(t => t.fo_owner === fo || t.assigned_to === fo);

  if (period !== 'all') {
    const now  = new Date();
    const from = new Date(now);
    if (period === 'today')      { from.setHours(0,0,0,0); }
    else if (period === 'week')  { from.setDate(now.getDate() - (now.getDay()===0?6:now.getDay()-1)); from.setHours(0,0,0,0); }
    else if (period === 'month') { from.setDate(1); from.setHours(0,0,0,0); }
    pool = pool.filter(t => {
      const d = t.created_at || t.open_date;
      return d && new Date(d) >= from;
    });
  }
  return pool;
}

function _calcFoStats(fo) {
  const mine      = _foFilterTickets(fo);
  const open      = mine.filter(t => !['Resolved','Closed'].includes(t.status)).length;
  const resolved  = mine.filter(t => ['Resolved','Closed'].includes(t.status)).length;
  const inProgress = mine.filter(t => t.status === 'In Progress').length;
  const p1        = mine.filter(t => t.priority === 'P1').length;
  const now       = Date.now();
  const breach    = mine.filter(t => {
    if (!t.sla_deadline) return false;
    return new Date(t.sla_deadline).getTime() < now && !['Resolved','Closed'].includes(t.status);
  }).length;
  const withSLA   = mine.filter(t => t.sla_status && !['N/A', 'On Hold'].includes(t.sla_status)).length;
  const inSLA     = mine.filter(t => t.sla_status === 'In SLA').length;
  const slaRate   = withSLA > 0 ? Math.round((inSLA / withSLA) * 100) : 100;
  const resolvedD = mine.filter(t => ['Resolved','Closed'].includes(t.status) && t.duration_ms > 0);
  const avgResMs  = resolvedD.length ? resolvedD.reduce((s,t) => s + (t.duration_ms||0), 0) / resolvedD.length : null;
  const avgResolution = avgResMs
    ? (avgResMs < 3600000 ? `${Math.round(avgResMs/60000)} min` : `${(avgResMs/3600000).toFixed(1)} h`)
    : 'N/A';
  return { total: mine.length, open, resolved, inProgress, p1, breach, slaRate, avgResMs, avgResolution };
}

// Quiz bonus = up to 10 pts per quiz attempt, scaled by the score obtained (e.g. 4/5 -> 8 pts).
function _foQuizBonus(fo) {
  const results = (state.quizResults || []).filter(r => r.user === fo);
  return results.reduce((s, r) => s + (r.total > 0 ? Math.round((r.score / r.total) * 10) : 0), 0);
}

// Score = points used to rank FOs, shown to users so they understand why someone is higher.
// Each resolved ticket = 10 pts, P1 handled = +5 bonus, each SLA breach = -8, every point of SLA rate = +1,
// quiz attempts give a bonus of up to 10 pts each based on the score obtained.
function _foScoreBreakdown(r) {
  const quizBonus = r.quizBonus || 0;
  const items = [
    { label: 'Resolved tickets',      detail: `${r.resolved} × 10`,  pts: r.resolved * 10 },
    { label: 'P1 handled bonus',     detail: `${r.p1} × 5`,         pts: r.p1 * 5 },
    { label: 'Taux SLA',             detail: `${r.slaRate}%`,       pts: r.slaRate },
    { label: 'SLA breach penalty',    detail: `${r.breach} × -8`,    pts: r.breach * -8 },
    { label: 'Bonus quiz',           detail: `quiz`,                pts: quizBonus },
  ];
  const score = items.reduce((s, it) => s + it.pts, 0);
  return { items, score: Math.max(0, score) };
}

// ── Avatars, scores et Trust Matrix ──
function foAvatarColor(fo) {
  const idx = (state.config.fo_list||[]).indexOf(fo);
  return AVATAR_COLORS_FO[(idx<0?0:idx) % AVATAR_COLORS_FO.length];
}
function foInitials(fo) {
  return fo.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
}
function computeFoScores(d) {
  // Même périmètre que le reste de l'application : la Trust Matrix
  // positionne les agents les uns par rapport aux autres, mêler deux pays
  // dans la même grille fausserait la comparaison.
  const scope = (typeof getActiveCountry === 'function') ? getActiveCountry() : 'ALL';
  const foList = (state.config.fo_list || []).filter(fo =>
    scope === 'ALL' || personInScope(fo, scope));
  const manualPerf = state.config.fo_performance || {};
  const manualEng  = state.config.fo_engagement  || {};
  const byFo = d.by_fo || {};
  return foList.map(fo => {
    const stats = byFo[fo] || { total:0, resolved:0, breach:0 };
    const autoSla  = stats.total > 0 ? Math.round((1 - stats.breach/stats.total) * 100) : 100;
    const autoVol  = stats.total > 0 ? Math.min(100, Math.round((stats.resolved/stats.total) * 100)) : 0;
    const autoScore = Math.round((autoSla + autoVol) / 2);
    // Le score du mois noté, s'il existe, prime sur la note libre :
    // c'est la mesure la plus complète dont on dispose sur l'agent.
    const cardScore = (typeof perfScore === 'function' && typeof perfUI === 'object')
      ? perfScore(_perfMonthData(perfUI.month || _perfMonthKey())[fo]).score
      : null;
    const manual = manualPerf[fo] ?? 50;
    const performance = cardScore !== null && cardScore !== undefined
      ? cardScore
      : Math.round(autoScore * 0.5 + manual * 0.5);
    const engagement = manualEng[fo] ?? 50;
    return { fo, total: stats.total||0, resolved: stats.resolved||0, breach: stats.breach||0, autoScore, manual, performance, engagement };
  });
}


function _renderTrustMatrixBody(el, d) {
  if (!el) return;
  const scores = computeFoScores(d);
  if (!scores.length) {
    const scope = (typeof getActiveCountry === 'function') ? getActiveCountry() : 'ALL';
    el.innerHTML = `<div class="perf-empty">${scope === 'ALL'
      ? 'No FO configured.'
      : `No FO assigned to ${esc(scope)}.`}</div>`;
    return;
  }

  // Quatre quadrants neutres : la position dans la grille porte déjà le
  // sens (haut = performance haute, droite = engagement haut). Une seule
  // case est mise en avant — celle qu'on vise — et le reste se distingue
  // par un simple repère de niveau, pas par un aplat de couleur.
  // Intitulés repris du plan trimestriel (Grow / Top performer / Watch /
  // Go). Les anciens noms — « Mercenaire brillant », « Poids mort » — ne
  // venaient d'aucun document de référence et ne sont pas des mots qu'on
  // peut poser devant l'agent concerné en entretien.
  const quadrants = [
    { key:'top',        label:'Top performer', sub:'Confiance haute · Performance haute', goal:true,
      hint:'Autonomy, referent roles, career milestones.' },
    { key:'developing', label:'Grow',          sub:'High trust · Results to build',
      hint:'Coaching, formation et immersion.' },
    { key:'mercenary',  label:'Watch',         sub:'Results without rigour',
      hint:'Refocus on process: notifications, escalations, handover.' },
    { key:'deadweight', label:'Go',            sub:'Neither trust nor results',
      hint:'Structured action plan, clear deadlines.' },
  ];
  function quadrantFor(s) {
    const highPerf = s.performance >= 50;
    const highEng  = s.engagement  >= 50;
    if (highPerf && highEng)  return 'top';
    if (highPerf && !highEng) return 'mercenary';
    if (!highPerf && highEng) return 'developing';
    return 'deadweight';
  }
  const grouped = { top:[], mercenary:[], developing:[], deadweight:[] };
  scores.forEach(s => grouped[quadrantFor(s)].push(s));

  el.innerHTML = `<div class="tmx">
    <div class="tmx-grid">
      ${quadrants.map(q => {
        const list = grouped[q.key];
        return `<section class="tmx-q${q.goal ? ' is-goal' : ''}">
          <header class="tmx-q-head">
            <div class="tmx-q-title">
              <span class="tmx-q-name">${q.label}</span>
              ${q.goal ? '<span class="tmx-q-tag">Cible</span>' : ''}
            </div>
            <span class="tmx-q-count">${list.length}</span>
          </header>
          <p class="tmx-q-sub">${q.sub}</p>
          <p class="tmx-q-hint">${q.hint}</p>
          <div class="tmx-q-list">
            ${list.map(s => `
              <div class="tmx-fo">
                <span class="tmx-fo-av" style="background:${foAvatarColor(s.fo)}">${foInitials(s.fo)}</span>
                <span class="tmx-fo-name" title="${esc(s.fo)}">${esc(s.fo)}</span>
                <span class="tmx-fo-stats">
                  <span class="tmx-fo-stat"><span class="tmx-fo-k">Perf</span>${s.performance}<span class="tmx-fo-u">%</span></span>
                  <span class="tmx-fo-stat"><span class="tmx-fo-k">Eng</span>${s.engagement}<span class="tmx-fo-u">%</span></span>
                </span>
              </div>`).join('') || '<div class="tmx-empty">No FO</div>'}
          </div>
        </section>`;
      }).join('')}
    </div>
    <div class="tmx-axes">
      <span>← Engagement bas</span><span>Engagement haut →</span>
    </div>
  </div>`;
}

