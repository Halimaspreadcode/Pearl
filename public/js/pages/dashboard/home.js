// ══════════════════════════════════════════════════════════════
// TABLEAU DE BORD COMPOSABLE (serveur : services/home.js)
//
// L'accueil est une grille de blocs choisis par l'organisation :
// indicateurs business, équipe, performance, tickets si le module est
// actif… Un administrateur compose la disposition de l'organisation ;
// chacun peut ensuite garder la sienne (« Personnaliser »), et revenir
// à celle de l'organisation quand il veut.
//
// Le bloc « Détail des tickets » réutilise le tableau d'origine
// (.dash-panel), déplacé dans la grille : rien n'est recalculé deux fois.
// ══════════════════════════════════════════════════════════════
const HM = { data: null, period: 'month', edit: false, draft: null, dragId: null };
const _hmT = s => (window.pearTr ? window.pearTr(s) : s);
const _hmLoc = () => (globalThis.PEAR_LOCALE || 'fr-FR');

function _hmFmt(m, v) {
  if (v == null) return '—';
  if (m.format === 'currency') {
    const cur = /\$/.test(m.unit) ? 'USD' : /£/.test(m.unit) ? 'GBP' : /fcfa|xof/i.test(m.unit) ? 'XOF' : 'EUR';
    try { return new Intl.NumberFormat(_hmLoc(), { style: 'currency', currency: cur, maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 }).format(v); } catch (_) {}
  }
  const n = new Intl.NumberFormat(_hmLoc(), { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 }).format(v);
  if (m.format === 'percent') return `${n} %`;
  return m.unit ? `${n} ${m.unit}` : n;
}
const _hmPct = v => (v == null ? '—' : `${v} %`);

async function renderHome(period) {
  const box = document.getElementById('home');
  if (!box) return;
  if (period) HM.period = period;
  if (!HM.data) box.innerHTML = hmSkeleton();
  try {
    const r = await fetch(`/api/home?period=${HM.period}`, { cache: 'no-store' });
    // Session pas encore ouverte (écran de connexion) : on réessaie.
    if (r.status === 401) { HM.retry = (HM.retry || 0) + 1; if (HM.retry < 20) setTimeout(() => renderHome(), 1500); return; }
    HM.retry = 0;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    HM.data = await r.json();
  } catch (e) {
    box.innerHTML = `<div class="hm-empty">${esc(_hmT('Tableau de bord indisponible'))} (${esc(e.message)})</div>`;
    return;
  }
  if (!HM.edit) HM.draft = null;
  _hmPaint();
  _hmLoadAdvice();
  if (typeof hsMaybeWelcome === 'function') hsMaybeWelcome();
}

// Chargement : des blocs vides à la forme d'un tableau de bord, sans chiffres
// ni vocabulaire d'un métier (le contenu dépend de ce que l'organisation a choisi).
function hmSkeleton() {
  const b = (cls, inner) => `<div class="hm-w ${cls} hm-skel">${inner}</div>`;
  const line = (w, h = 10) => `<i style="width:${w};height:${h}px"></i>`;
  return `<div class="hm-bar"><div class="hm-bar-l">${'<span class="hm-skel-line" style="width:140px"></span>'}</div></div>
    <div class="hm-grid" aria-busy="true" aria-label="${esc(_hmT('Chargement'))}">
      ${[0, 1, 2, 3].map(() => b('s', line('46%') + line('62%', 26) + line('80%'))).join('')}
      ${b('m', line('34%') + `<div class="hm-skel-bars">${[38, 54, 46, 70, 58, 82, 64].map(h => `<i style="height:${h}%"></i>`).join('')}</div>`)}
      ${b('m', line('40%') + line('100%') + line('92%') + line('86%') + line('70%'))}
    </div>`;
}

const _hmLayout = () => HM.draft || HM.data.layout;
const _hmMetric = id => HM.data.metrics.find(m => m.id === id);
const _hmCat = t => HM.data.catalog.find(c => c.type === t) || { label: t, group: 'other', sizes: ['s'] };

function _hmPaint() {
  const box = document.getElementById('home');
  const d = HM.data;
  const src = { user: 'Votre disposition', org: "Disposition de l'organisation", default: 'Disposition proposée par Pear' }[d.source];
  const periods = [['week', 'Semaine'], ['month', 'Mois'], ['quarter', 'Trimestre'], ['year', 'Année']];
  box.innerHTML = `
    <div class="hm-bar">
      <div class="hm-bar-l"><span class="hm-title">${esc(_hmT('Tableau de bord'))}</span><span class="hm-src">${esc(_hmT(src))}</span></div>
      <div class="hm-bar-r">
        <div class="hm-seg" role="group" aria-label="${esc(_hmT('Période'))}">${periods.map(([k, l]) => `<button type="button" class="${HM.period === k ? 'on' : ''}" onclick="renderHome('${k}')">${esc(_hmT(l))}</button>`).join('')}</div>
        ${HM.edit ? '' : `<button type="button" class="hm-btn" onclick="hmStartEdit()"><svg class="ion" viewBox="0 0 512 512" aria-hidden="true"><path d="M384 224v184a40 40 0 0 1-40 40H104a40 40 0 0 1-40-40V168a40 40 0 0 1 40-40h167.48" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/><path d="M459.94 53.25a16.06 16.06 0 0 0-23.22-.56L424.35 65a8 8 0 0 0 0 11.31l11.34 11.32a8 8 0 0 0 11.34 0l12.06-12c6.1-6.09 6.67-16.01.85-22.38M399.34 90 218.82 270.2a9 9 0 0 0-2.31 3.93L208.16 299a3.91 3.91 0 0 0 4.86 4.86l24.85-8.35a9 9 0 0 0 3.93-2.31L422 112.66a9 9 0 0 0 0-12.66l-9.95-10a9 9 0 0 0-12.71 0"/></svg>${esc(_hmT('Personnaliser'))}</button>`}
      </div>
    </div>
    ${HM.edit ? `<div class="hm-edit-bar">
      <span>${esc(_hmT('Glissez les blocs pour les déplacer ; changez leur taille ou retirez-les.'))}</span><span class="sp"></span>
      ${d.can_edit_org ? `<button type="button" class="hm-btn" onclick="hmOpenMetrics()">${esc(_hmT('Indicateurs'))}</button>` : ''}
      <button type="button" class="hm-btn ghost" onclick="hmCancelEdit()">${esc(_hmT('Annuler'))}</button>
      ${d.source === 'user' ? `<button type="button" class="hm-btn ghost" onclick="hmReset('me')">${esc(_hmT("Revenir à celle de l'organisation"))}</button>` : ''}
      ${d.personal ? `<button type="button" class="hm-btn${d.can_edit_org ? '' : ' pri'}" onclick="hmSave('me')">${esc(_hmT('Enregistrer pour moi'))}</button>` : ''}
      ${d.can_edit_org ? `<button type="button" class="hm-btn pri" onclick="hmSave('org')">${esc(_hmT("Enregistrer pour toute l'organisation"))}</button>` : ''}
    </div>` : ''}
    ${HM.edit ? '' : _hmAdviceStrip() + _hmDueStrip()}
    <div class="hm-grid${HM.edit ? ' hm-editing' : ''}" id="hm-grid">
      ${_hmLayout().map(_hmWidget).join('')}
      ${HM.edit ? `<button type="button" class="hm-add" style="grid-column:span 1" onclick="hmOpenCatalog()">+ ${esc(_hmT('Ajouter un bloc'))}</button>` : ''}
      ${!_hmLayout().length && !HM.edit ? `<div class="hm-w l"><div class="hm-empty">${esc(_hmT('Aucun bloc pour l’instant.'))} <button class="hm-link" onclick="hmStartEdit();hmOpenCatalog()">${esc(_hmT('Ajouter un bloc'))}</button></div></div>` : ''}
    </div>`;
  _hmMountTickets();
  if (HM.edit) _hmBindDrag();
  else if (typeof hmBindWidgets === 'function') hmBindWidgets();
  if (typeof renderFirstSteps === 'function') renderFirstSteps();
}

function _hmTools(it) {
  const c = _hmCat(it.w);
  return `<div class="hm-tools">${c.sizes.length > 1 ? c.sizes.map(s => `<button type="button" class="${it.size === s ? 'on' : ''}" title="${esc(_hmT('Taille'))}" onclick="hmSize('${it.id}','${s}')">${s.toUpperCase()}</button>`).join('') : ''}
    ${it.w === 'note' || it.w === 'shortcuts' ? `<button type="button" title="${esc(_hmT('Modifier'))}" onclick="hmEditItem('${it.id}')">✎</button>` : ''}
    <button type="button" title="${esc(_hmT('Retirer'))}" onclick="hmRemove('${it.id}')">✕</button></div>`;
}

function _hmHead(it, title) {
  const c = _hmCat(it.w);
  return `<div class="hm-w-h"><div class="hm-w-t"><span>${esc(title || _hmT(c.label))}</span></div></div>`;
}

function _hmWidget(it) {
  const f = _hmRender[it.w];
  const inner = f ? f(it) : '';
  return `<div class="hm-w ${esc(it.size)}${it.w === 'tickets-detail' ? ' bare' : ''}" data-id="${esc(it.id)}" ${HM.edit ? 'draggable="true"' : ''}>${_hmTools(it)}${inner}</div>`;
}

function _hmDelta(m) {
  if (m.delta == null) return '';
  const good = m.better === 'down' ? m.delta < 0 : m.delta > 0;
  const cls = m.delta === 0 ? 'flat' : good ? 'up' : 'down';
  return `<span class="hm-delta ${cls}" title="${esc(_hmT('par rapport à la période précédente'))}">${m.delta > 0 ? '+' : ''}${m.delta} %</span>`;
}
function _hmSpark(series) {
  const vals = series.map(s => s.value).filter(v => v != null);
  const max = Math.max(...vals, 0) || 1;
  return `<div class="hm-spark">${series.map((s, i) => `<i class="${s.value == null ? 'nil' : i === series.length - 1 ? 'cur' : ''}" style="height:${s.value == null ? 4 : Math.max(6, Math.round(Math.abs(s.value) / max * 100))}%" title="${esc(s.label)} · ${s.value == null ? '—' : s.value}"></i>`).join('')}</div>`;
}
// D'où vient le chiffre, en une ligne : saisi (par qui, à quel rythme),
// calculé à partir d'autres indicateurs, ou calculé par Pear.
const _hmFreqTxt = f => _hmT({ day: 'chaque jour', week: 'chaque semaine', month: 'chaque mois' }[f] || 'chaque mois');
function _hmSourceTxt(m) {
  if (m.source === 'formule') return `${_hmT('Calculé')} : ${m.formule ? m.formule.texte : ''}`;
  if (m.source === 'pear') return m.pear_off ? _hmT('Calculé par Pear (module inactif)') : _hmT('Calculé par Pear');
  return `${_hmT(m.saisie_par === 'equipe' ? 'Saisi par l’équipe' : 'Saisi par la direction')}, ${_hmFreqTxt(m.freq)}`;
}
function _hmSourceTag(m) {
  const due = m.source === 'saisie' && m.due && m.can_enter;
  return `<div class="hm-src-tag${m.source !== 'saisie' ? ' calc' : ''}" title="${esc(m.source === 'saisie' ? (m.collecte || '') : (m.pear_desc || ''))}">${esc(_hmSourceTxt(m))}${due ? ` · <b>${esc(_hmT('à saisir'))}</b>` : ''}</div>`;
}

function _hmEntryForm(m) {
  if (!m.can_enter || m.source !== 'saisie' || HM.edit) return '';
  const today = new Date().toISOString().slice(0, 10);
  return `<button type="button" class="hm-link hm-addval" onclick="this.hidden=true;this.nextElementSibling.hidden=false;this.nextElementSibling.querySelector('[name=value]').focus()">+ ${esc(_hmT('Saisir une valeur'))}</button><form class="hm-entry" hidden onsubmit="hmAddEntry(event,'${m.id}')"><input type="date" name="date" value="${today}" aria-label="${esc(_hmT('Date'))}"><input type="number" step="any" name="value" placeholder="${esc(_hmT('Valeur'))}" aria-label="${esc(_hmT('Valeur'))}" required><button class="hm-btn" type="submit">${esc(_hmT('Saisir'))}</button></form>`;
}

const _hmRender = {
  metric(it) {
    const m = _hmMetric(it.metric);
    if (!m) return '';
    const nothing = m.source === 'saisie' ? m.entries_count === 0 : m.value == null && !m.series.some(x => x.value != null);
    const vide = m.source === 'saisie' ? (m.collecte || _hmT('Aucune valeur pour l’instant.')) : _hmT('Pas encore de données sur la période.');
    return _hmHead(it, m.label) + _hmSourceTag(m) + (nothing
      ? `<div class="hm-v nil">—</div><div class="hm-sub">${esc(vide)}</div>${_hmEntryForm(m)}`
      : `<div class="hm-vrow"><span class="hm-v">${esc(_hmFmt(m, m.value))}</span>${_hmDelta(m)}</div>
        <div class="hm-sub">${m.target != null ? `${esc(_hmT('Cible'))} ${esc(_hmFmt(m, m.target))}${m.progress != null ? ` · ${m.progress} %` : ''}` : esc(_hmT(m.source === 'saisie' ? { sum: 'Cumul de la période', avg: 'Moyenne de la période', last: 'Dernière valeur' }[m.agg] : 'Sur la période'))}</div>
        ${m.target != null && m.progress != null ? `<div class="hm-prog"><i style="width:${Math.min(100, Math.max(0, m.progress))}%"></i></div>` : ''}
        ${it.size !== 's' ? _hmEntryForm(m) : ''}${_hmSpark(m.series)}`);
  },
  'metric-trend'(it) {
    const m = _hmMetric(it.metric);
    if (!m) return '';
    const vals = m.series.map(s => s.value).filter(v => v != null);
    const max = Math.max(...vals, m.target || 0, 0) || 1;
    return _hmHead(it, `${_hmT(m.label)} · ${_hmT({ day: 'par jour', week: 'par semaine', month: 'par mois' }[m.freq])}`)
      + (vals.length ? `<div class="hm-trend">${m.target ? `<div class="tgt" style="bottom:${Math.round(m.target / max * 100 * 0.82 + 12)}%"><span>${esc(_hmT('Cible'))} ${esc(_hmFmt(m, m.target))}</span></div>` : ''}
        ${m.series.map((s, i) => `<div class="col"><div class="bar ${s.value == null ? 'nil' : i === m.series.length - 1 ? 'cur' : ''}" style="height:${s.value == null ? 2 : Math.max(3, Math.round(Math.abs(s.value) / max * 82))}%" title="${esc(_hmFmt(m, s.value))}"></div><span class="lab">${esc(_hmLabel(s, m.freq))}</span></div>`).join('')}</div>`
        : `<div class="hm-empty">${esc(_hmT('Aucune valeur pour l’instant.'))}</div>${_hmEntryForm(m)}`);
  },
  'metrics-table'(it) {
    const ms = HM.data.metrics;
    return _hmHead(it) + (ms.length ? `<table class="hm-tbl"><thead><tr><th>${esc(_hmT('Indicateur'))}</th><th class="num">${esc(_hmT('Période'))}</th><th class="num">${esc(_hmT('Évolution'))}</th><th class="num">${esc(_hmT('Cible'))}</th></tr></thead><tbody>
      ${ms.map(m => `<tr><td>${esc(m.label)}<div class="hm-src-tag sm${m.source !== 'saisie' ? ' calc' : ''}">${esc(_hmSourceTxt(m))}</div></td><td class="num">${esc(_hmFmt(m, m.value))}</td><td class="num">${_hmDelta(m) || '—'}</td><td class="num">${m.target != null ? `${esc(_hmFmt(m, m.target))}${m.progress != null ? ` <span class="muted">(${m.progress} %)</span>` : ''}` : '—'}</td></tr>`).join('')}</tbody></table>`
      : `<div class="hm-empty">${esc(_hmT('Aucun indicateur business.'))}</div>`);
  },
  'team-today'(it) {
    const t = HM.data.data.team || {};
    return _hmHead(it) + `<div class="hm-vrow"><span class="hm-v">${t.present_today != null ? t.present_today : t.headcount || 0}</span><small class="hm-unit">${esc(_hmT(t.present_today != null ? 'présents' : 'personnes'))}</small></div>
      <div class="hm-row">
        <div class="hm-mini"><small>${esc(_hmT('Effectif'))}</small><b>${t.headcount || 0}</b></div>
        ${t.absent_today != null ? `<div class="hm-mini"><small>${esc(_hmT('Absents'))}</small><b>${t.absent_today}</b></div><div class="hm-mini"><small>${esc(_hmT('En formation'))}</small><b>${t.training_today || 0}</b></div>` : ''}
      </div>${!t.headcount ? `<div class="hm-sub">${esc(_hmT('Ajoutez les personnes de l’équipe dans Paramètres › Général.'))}</div>` : ''}`;
  },
  absences(it) {
    const t = HM.data.data.team || {};
    return _hmHead(it) + `<div><span class="hm-v">${t.absence_rate != null ? t.absence_rate : 0}<small>%</small></span></div>
      <div class="hm-sub">${esc(_hmT('Taux d’absence de la période'))} · ${t.absent_days || 0} ${esc(_hmT('jours·personne'))}, ${t.unplanned_days || 0} ${esc(_hmT('imprévus'))}</div>`;
  },
  'upcoming-absences'(it) {
    const list = (HM.data.data.team || {}).upcoming || [];
    const day = iso => new Date(iso + 'T00:00:00').toLocaleDateString(_hmLoc(), { day: 'numeric', month: 'short' });
    return _hmHead(it) + (list.length ? `<ul class="hm-list">${list.map(a => `<li><span>${esc(a.name)} <span class="muted">· ${esc(_hmT(a.type || ''))}</span></span><span class="muted">${esc(day(a.from))}${a.to !== a.from ? ` → ${esc(day(a.to))}` : ''}</span></li>`).join('')}</ul>`
      : `<div class="hm-empty">${esc(_hmT('Aucune absence prévue dans les 14 prochains jours.'))}</div>`);
  },
  tasks(it) {
    const t = HM.data.data.tasks;
    if (!t) return _hmHead(it);
    return _hmHead(it) + `<div><span class="hm-v">${t.rate != null ? t.rate : '—'}<small>${t.rate != null ? '%' : ''}</small></span></div>
      <div class="hm-sub">${t.done}/${t.total} ${esc(_hmT('tâches réalisées'))}${t.overdue ? ` · <b class="hm-warn">${t.overdue} ${esc(_hmT('en retard'))}</b>` : ''}</div>
      ${t.total ? `<div class="hm-prog"><i style="width:${t.rate}%"></i></div>` : `<div class="hm-sub">${esc(_hmT('Aucune tâche sur la période.'))}</div>`}`;
  },
  'team-performance'(it) {
    const p = (HM.data.data.tasks || {}).people || [];
    if (!p.length) return _hmHead(it) + `<div class="hm-empty">${esc(_hmT('Aucune tâche confiée sur la période.'))}</div>`;
    const ini = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '—';
    const seg = (cls, n, tot) => n ? `<i class="${cls}" style="width:${(n / tot * 100).toFixed(2)}%"></i>` : '';
    const max = it.size === 'l' ? 12 : 6;
    const row = (x, extra) => {
      const open = x.open != null ? x.open : x.total - x.done - (x.overdue || 0);
      const late = x.overdue || 0;
      const sub = `${x.done} ${esc(_hmT('sur'))} ${x.total}${late ? ` · <span class="hm-warn">${late} ${esc(_hmT('en retard'))}</span>` : ''}`;
      return `<li class="hm-pp${extra ? ' more' : ''}"${extra ? ' hidden' : ''}>
        <span class="av" aria-hidden="true">${esc(ini(x.name))}</span>
        <span class="who"><b>${esc(x.name)}</b><small>${sub}</small></span>
        <span class="bar" role="img" aria-label="${esc(`${x.done} ${_hmT('réalisées')}, ${open} ${_hmT('en cours')}, ${late} ${_hmT('en retard')}`)}">${seg('d', x.done, x.total)}${seg('o', open, x.total)}${seg('l', late, x.total)}</span>
        <span class="pct">${x.rate}<small>%</small></span></li>`;
    };
    const rest = p.length - max;
    return _hmHead(it) + `<div class="hm-pp-legend"><span><i class="d"></i>${esc(_hmT('Réalisées'))}</span><span><i class="o"></i>${esc(_hmT('En cours'))}</span><span><i class="l"></i>${esc(_hmT('En retard'))}</span></div>
      <ul class="hm-pp-list">${p.map((x, i) => row(x, i >= max)).join('')}</ul>
      ${rest > 0 ? `<div class="hm-foot"><button type="button" class="hm-link" onclick="this.closest('.hm-w').querySelectorAll('.hm-pp.more').forEach(l => l.hidden = false); this.parentNode.remove()">+ ${rest} ${esc(_hmT(rest > 1 ? 'autres personnes' : 'autre personne'))}</button></div>` : ''}`;
  },
  training(it) {
    const t = HM.data.data.training || {};
    return _hmHead(it) + (t.attempts ? `<div><span class="hm-v">${t.pass_rate}<small>%</small></span></div>
      <div class="hm-sub">${esc(_hmT('de réussite'))} · ${t.attempts} ${esc(_hmT('quiz passés'))} ${esc(_hmT('par'))} ${t.people} ${esc(_hmT('personnes'))} · ${esc(_hmT('score moyen'))} ${t.avg} %</div>`
      : `<div class="hm-empty">${esc(_hmT('Aucun quiz passé sur la période.'))}</div>`);
  },
  tickets(it) {
    const t = HM.data.data.tickets;
    if (!t) return _hmHead(it) + `<div class="hm-empty">—</div>`;
    const delta = t.prev_opened ? Math.round((t.opened - t.prev_opened) / t.prev_opened * 100) : null;
    return _hmHead(it) + `<div class="hm-row">
      <div class="hm-mini"><small>${esc(_hmT('En cours'))}</small><b>${t.open}</b></div>
      <div class="hm-mini"><small>${esc(_hmT('Hors délai'))}</small><b class="${t.overdue ? 'hm-warn' : ''}">${t.overdue}</b></div>
      <div class="hm-mini"><small>${esc(_hmT('Ouverts sur la période'))}</small><b>${t.opened}${delta != null ? ` <span class="hm-delta ${delta > 0 ? 'down' : delta < 0 ? 'up' : 'flat'}">${delta > 0 ? '+' : ''}${delta} %</span>` : ''}</b></div>
      <div class="hm-mini"><small>${esc(_hmT('Respect des délais'))}</small><b>${_hmPct(t.on_time_rate)}</b></div>
    </div><div class="hm-foot"><button class="hm-link" onclick="renderPage('site')">${esc(_hmT('Voir les tickets'))} →</button></div>`;
  },
  'tickets-detail'() { return '<div class="hm-tickets-slot"></div>'; },
  note(it) {
    const can = HM.data.can_edit_org;
    return it.title || it.text
      ? `${it.title ? `<div class="hm-note-t">${esc(it.title)}</div>` : ''}<div class="hm-note">${esc(it.text || '')}</div>`
      : `${_hmHead(it)}<div class="hm-empty">${esc(_hmT(can ? 'Écrivez un message pour l’équipe : passez en mode Personnaliser, puis ✎.' : 'Rien pour l’instant.'))}</div>`;
  },
  shortcuts(it) {
    const pages = (it.pages && it.pages.length ? it.pages : ['site', 'shift-planning', 'absences', 'rapports', 'mon-espace', 'academy'])
      .filter(p => typeof pearlPageOn !== 'function' || pearlPageOn(p))
      .map(p => ({ p, l: (document.querySelector(`.nav-item[data-page="${CSS.escape(p)}"] .nav-item-label`) || {}).textContent }))
      .filter(x => x.l);
    return _hmHead(it) + `<div class="hm-sc">${pages.map(x => `<button type="button" onclick="renderPage('${esc(x.p)}')">${esc(x.l)}</button>`).join('')}</div>`;
  },
};

function _hmLabel(s, freq) {
  if (freq === 'month') return new Date(s.from + 'T00:00:00').toLocaleDateString(_hmLoc(), { month: 'short' });
  return new Date(s.from + 'T00:00:00').toLocaleDateString(_hmLoc(), { day: 'numeric', month: freq === 'day' ? undefined : 'numeric' });
}

// Le tableau des tickets d'origine, déplacé dans son bloc (ou rangé).
function _hmMountTickets() {
  const panel = document.querySelector('#page-dashboard .dash-panel');
  if (!panel) return;
  const slot = document.querySelector('#hm-grid .hm-tickets-slot');
  let park = document.getElementById('hm-park');
  if (!park) { park = document.createElement('div'); park.id = 'hm-park'; park.hidden = true; document.getElementById('page-dashboard').appendChild(park); }
  (slot || park).appendChild(panel);
}

// ── Mode édition ──
function hmStartEdit() { HM.edit = true; HM.draft = JSON.parse(JSON.stringify(HM.data.layout)); _hmPaint(); }
function hmCancelEdit() { HM.edit = false; HM.draft = null; _hmPaint(); }
function hmSize(id, s) { const it = HM.draft.find(x => x.id === id); if (it) { it.size = s; _hmPaint(); } }
function hmRemove(id) { HM.draft = HM.draft.filter(x => x.id !== id); _hmPaint(); }
async function hmSave(scope) {
  try {
    const r = await fetch('/api/home/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, layout: HM.draft }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.status);
    if (scope === 'org' && HM.data.source === 'user') await fetch('/api/home/layout?scope=me', { method: 'DELETE' });
    HM.edit = false; HM.draft = null;
    toast(_hmT(scope === 'org' ? "Disposition enregistrée pour toute l'organisation" : 'Disposition enregistrée'), 'success');
    renderHome();
  } catch (e) { toast(e.message, 'error'); }
}
async function hmReset(scope) {
  await fetch(`/api/home/layout?scope=${scope}`, { method: 'DELETE' });
  HM.edit = false; HM.draft = null; renderHome();
}
function _hmBindDrag() {
  document.querySelectorAll('#hm-grid .hm-w[draggable]').forEach(el => {
    el.addEventListener('dragstart', e => { HM.dragId = el.dataset.id; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
    el.addEventListener('dragend', () => { el.classList.remove('drag'); HM.dragId = null; });
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', e => {
      e.preventDefault(); el.classList.remove('over');
      const from = HM.draft.findIndex(x => x.id === HM.dragId), to = HM.draft.findIndex(x => x.id === el.dataset.id);
      if (from < 0 || to < 0 || from === to) return;
      const [it] = HM.draft.splice(from, 1); HM.draft.splice(to, 0, it); _hmPaint();
    });
  });
}

// ── Panneau latéral ──
function _hmDrawer(title, html) {
  let bg = document.getElementById('hm-dbg'), dr = document.getElementById('hm-drawer');
  if (!dr) {
    bg = document.createElement('div'); bg.id = 'hm-dbg'; bg.className = 'hm-dbg'; bg.onclick = _hmClose;
    dr = document.createElement('aside'); dr.id = 'hm-drawer'; dr.className = 'hm-drawer';
    document.body.append(bg, dr);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') _hmClose(); });
  }
  dr.innerHTML = `<div class="hm-dh"><h3>${esc(_hmT(title))}</h3><button type="button" class="hm-btn ghost" onclick="_hmClose()" aria-label="${esc(_hmT('Fermer'))}">✕</button></div><div class="hm-db">${html}</div>`;
  requestAnimationFrame(() => { bg.classList.add('on'); dr.classList.add('on'); });
  return dr;
}
function _hmClose() { const bg = document.getElementById('hm-dbg'), dr = document.getElementById('hm-drawer'); if (bg) bg.classList.remove('on'); if (dr) dr.classList.remove('on'); }

function hmOpenCatalog() {
  const d = HM.data;
  const groups = Object.keys(d.groups).filter(g => d.catalog.some(c => c.group === g));
  _hmDrawer('Ajouter un bloc', groups.map(g => `<div class="hm-cat-g">${esc(_hmT(d.groups[g]))}</div>` + d.catalog.filter(c => c.group === g).map(c => {
    if (c.needs === 'metric') {
      if (!d.metrics.length) return `<div class="hm-cat" style="cursor:default"><span><b>${esc(_hmT(c.label))}</b><small>${esc(_hmT('Créez d’abord un indicateur business.'))}</small></span></div>`;
      return d.metrics.map(m => `<button type="button" class="hm-cat" onclick="hmAdd('${c.type}','${m.id}')"><span><b>${esc(_hmT(c.label))} · ${esc(m.label)}</b><small>${esc(_hmT(c.desc))}</small></span></button>`).join('');
    }
    if (c.type === 'tickets-detail' && _hmLayout().some(x => x.w === 'tickets-detail')) return '';
    return `<button type="button" class="hm-cat" onclick="hmAdd('${c.type}')"><span><b>${esc(_hmT(c.label))}</b><small>${esc(_hmT(c.desc))}</small></span></button>`;
  }).join('')).join('')
    + (d.can_edit_org ? `<div style="margin-top:18px"><button type="button" class="hm-btn" onclick="hmOpenMetrics()">${esc(_hmT('Gérer les indicateurs business'))}</button></div>` : ''));
}
function hmAdd(type, metric) {
  const c = _hmCat(type);
  const it = { id: Math.random().toString(36).slice(2, 10), w: type, size: c.sizes[0] };
  if (metric) it.metric = metric;
  if (!HM.edit) hmStartEdit();
  HM.draft.push(it); _hmClose(); _hmPaint();
  if (type === 'note') hmEditItem(it.id);
}
function hmEditItem(id) {
  const it = HM.draft.find(x => x.id === id);
  if (!it) return;
  if (it.w === 'note') {
    _hmDrawer('Note', `<div class="hm-form"><label>${esc(_hmT('Titre'))}</label><input id="hm-n-t" maxlength="80" value="${esc(it.title || '')}"><label>${esc(_hmT('Message'))}</label><textarea id="hm-n-x" rows="6" maxlength="1200">${esc(it.text || '')}</textarea>
      <div style="margin-top:14px"><button type="button" class="hm-btn pri" id="hm-n-ok">${esc(_hmT('Appliquer'))}</button></div></div>`);
    document.getElementById('hm-n-ok').onclick = () => { it.title = document.getElementById('hm-n-t').value.trim(); it.text = document.getElementById('hm-n-x').value.trim(); _hmClose(); _hmPaint(); };
  } else if (it.w === 'shortcuts') {
    const all = [...document.querySelectorAll('.nav-item[data-page]')].map(n => ({ p: n.dataset.page, l: (n.querySelector('.nav-item-label') || {}).textContent }))
      .filter(x => x.l && (typeof pearlPageOn !== 'function' || pearlPageOn(x.p)));
    const sel = new Set(it.pages || []);
    _hmDrawer('Raccourcis', `<div class="hm-form">${all.map(x => `<label style="display:flex;gap:8px;align-items:center;margin:6px 0;color:var(--m3-on-surface)"><input type="checkbox" style="width:auto;height:auto" value="${esc(x.p)}" ${sel.has(x.p) ? 'checked' : ''}> ${esc(x.l)}</label>`).join('')}
      <div style="margin-top:14px"><button type="button" class="hm-btn pri" id="hm-s-ok">${esc(_hmT('Appliquer'))}</button></div></div>`);
    document.getElementById('hm-s-ok').onclick = () => { it.pages = [...document.querySelectorAll('#hm-drawer input:checked')].map(x => x.value).slice(0, 8); _hmClose(); _hmPaint(); };
  }
}

// ── Suggestions de la semaine ──
// Au plus deux, calculées chaque semaine à partir du profil de
// l'organisation et de l'usage réel (server/platform/advisor.js). Réservées
// aux administrateurs ; rien n'est appliqué sans « Oui ».
async function _hmLoadAdvice() {
  if (HM.adviceLoaded || !HM.data || !HM.data.can_edit_org) return;
  HM.adviceLoaded = true;
  try {
    const r = await fetch('/api/platform/advice', { cache: 'no-store' });
    if (!r.ok) return;
    HM.advice = (await r.json()).items || [];
    if (HM.advice.length && !HM.edit) _hmPaint();
  } catch (_) {}
}
function _hmAdviceStrip() {
  const list = HM.advice || [];
  if (!list.length) return '';
  return `<section class="hm-adv" aria-label="${esc(_hmT('Suggestions de la semaine'))}">
    <div class="hm-adv-h"><span class="hm-k">${esc(_hmT('Suggestions de la semaine'))}</span><span class="muted">${esc(_hmT('Selon votre métier et l’usage de l’espace'))}</span></div>
    ${list.map(x => `<div class="hm-adv-r" data-adv="${esc(x.id)}">
      <span class="hm-adv-ic">${typeof ion === 'function' ? ion(x.kind === 'module_off' ? 'eye-off-outline' : x.kind === 'open' ? 'people-outline' : 'sparkles-outline') : ''}</span>
      <div class="hm-adv-t"><b>${esc(x.title)}</b><span>${esc(x.why)}</span></div>
      <div class="hm-adv-a">
        <button type="button" class="hm-btn ghost" onclick="hmAdvice('${esc(x.id)}',false)">${esc(_hmT('Non merci'))}</button>
        <button type="button" class="hm-btn pri" onclick="hmAdvice('${esc(x.id)}',true)">${esc(_hmT(x.kind === 'open' ? 'Y aller' : x.kind === 'module_off' ? 'Masquer' : 'Activer'))}</button>
      </div></div>`).join('')}
  </section>`;
}
async function hmAdvice(id, yes) {
  const it = (HM.advice || []).find(x => x.id === id);
  if (!it) return;
  const row = document.querySelector(`.hm-adv-r[data-adv="${CSS.escape(id)}"]`);
  if (row) row.querySelectorAll('button').forEach(b => { b.disabled = true; });
  try {
    const r = await fetch(`/api/platform/advice/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer: yes ? 'yes' : 'no' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    HM.advice = HM.advice.filter(x => x.id !== id);
    _hmPaint();
    if (yes && it.kind === 'open') { if (window.PearSettings && PearSettings.get(it.page)) PearSettings.open(it.page); else if (window.renderPage) renderPage(it.page); }
    // Module activé ou masqué : la barre et les pages suivent tout de suite.
    if (yes && it.kind !== 'open' && typeof window.pearlReloadOrg === 'function') window.pearlReloadOrg();
    if (typeof toast === 'function') toast(_hmT(yes ? (it.kind === 'open' ? 'C’est parti' : 'C’est fait') : 'Compris, on n’en reparle pas avant trois mois'));
  } catch (e) {
    if (row) row.querySelectorAll('button').forEach(b => { b.disabled = false; });
    if (typeof toast === 'function') toast(e.message, 'error');
  }
}

// ── À saisir ──
// Ce que la personne connectée doit saisir pour la période en cours :
// une ligne par indicateur, avec la façon de relever le chiffre.
function _hmDueStrip() {
  const due = (HM.data.metrics || []).filter(m => m.source === 'saisie' && m.can_enter && m.due);
  if (!due.length) return '';
  const today = new Date().toISOString().slice(0, 10);
  return `<section class="hm-due" aria-label="${esc(_hmT('À saisir'))}">
    <div class="hm-due-h"><span class="hm-k">${esc(_hmT('À saisir'))}</span><span class="muted">${due.length} ${esc(_hmT(due.length > 1 ? 'indicateurs attendent une valeur' : 'indicateur attend une valeur'))}</span></div>
    ${due.map(m => `<form class="hm-due-r" onsubmit="hmAddEntry(event,'${m.id}')">
      <div class="hm-due-t"><b>${esc(m.label)}</b><span>${esc(m.collecte || _hmSourceTxt(m))}</span></div>
      <input type="date" name="date" value="${today}" aria-label="${esc(_hmT('Date'))}">
      <input type="number" step="any" name="value" placeholder="${esc(m.unit || _hmT('Valeur'))}" aria-label="${esc(_hmT('Valeur'))}" required>
      <button class="hm-btn" type="submit">${esc(_hmT('Saisir'))}</button></form>`).join('')}
  </section>`;
}

// ── Indicateurs ──
// Trois façons d'obtenir un chiffre : saisi (par la direction ou par
// l'équipe, avec la façon de le relever), calculé à partir de deux autres
// indicateurs, ou calculé par Pear à partir de ses modules.
const HMP = { busy: false, list: null, summary: '', err: '', added: new Set() };
function hmOpenMetrics(editId, draft) {
  const ms = HM.data.metrics;
  const m = draft || (editId ? ms.find(x => x.id === editId) : null);
  const src = (m && m.source) || 'saisie';
  const opt = (v, cur, l) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(_hmT(l))}</option>`;
  const others = ms.filter(x => x.source !== 'formule' && (!m || x.id !== m.id));
  const f = (m && m.formule) || {};
  const pear = HM.data.pear_sources || [];
  _hmDrawer('Indicateurs', `
    <div class="hm-how">
      <p>${esc(_hmT('Chaque indicateur dit d’où vient son chiffre :'))}</p>
      <ul>
        <li><b>${esc(_hmT('Saisi'))}</b> ${esc(_hmT('par la direction ou par l’équipe, au rythme choisi. Pear rappelle la saisie quand une valeur manque.'))}</li>
        <li><b>${esc(_hmT('Calculé'))}</b> ${esc(_hmT('à partir de deux autres indicateurs (panier moyen = chiffre d’affaires ÷ ventes) : rien à saisir.'))}</li>
        <li><b>${esc(_hmT('Calculé par Pear'))}</b> ${esc(_hmT('à partir de ce que vous faites déjà dans Pear : absences, tâches, formation.'))}</li>
      </ul>
    </div>
    <ul class="hm-mlist">${ms.map(x => `<li><div class="hm-ml-t"><b>${esc(x.label)}</b><span class="hm-src-tag sm${x.source !== 'saisie' ? ' calc' : ''}">${esc(_hmSourceTxt(x))}</span>${x.source === 'saisie' && x.collecte ? `<small>${esc(x.collecte)}</small>` : ''}</div>${x.source === 'saisie' ? `<span class="muted" style="font-size:12px">${x.entries_count} ${esc(_hmT('valeurs'))}</span>` : ''}<button class="hm-btn ghost" onclick="hmOpenMetrics('${x.id}')">${esc(_hmT('Modifier'))}</button></li>`).join('') || `<li class="muted">${esc(_hmT('Aucun indicateur pour l’instant.'))}</li>`}</ul>
    ${_hmProposeHtml()}
    <div class="hm-form" style="margin-top:10px">
      <div class="hm-cat-g">${esc(_hmT(m && m.id ? 'Modifier l’indicateur' : 'Nouvel indicateur'))}</div>
      <label>${esc(_hmT('Nom'))}</label><input id="hm-m-l" maxlength="60" value="${esc(m ? m.label : '')}" placeholder="${esc(_hmT('Ex. Chiffre d’affaires'))}">
      <label>${esc(_hmT('D’où vient le chiffre'))}</label>
      <div class="hm-seg hm-src-seg" role="radiogroup">${[['saisie', 'Saisi'], ['formule', 'Calculé'], ['pear', 'Calculé par Pear']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${src === k}" class="${src === k ? 'on' : ''}" ${k === 'formule' && others.length < 2 ? 'disabled title="' + esc(_hmT('Il faut deux indicateurs saisis')) + '"' : ''} ${k === 'pear' && !pear.length ? 'disabled' : ''} onclick="hmSrc('${k}')">${esc(_hmT(l))}</button>`).join('')}</div>
      <input type="hidden" id="hm-m-s" value="${src}">
      <div data-src="saisie" ${src === 'saisie' ? '' : 'hidden'}>
        <div class="two">
          <div><label>${esc(_hmT('Saisi par'))}</label><select id="hm-m-w">${opt('admin', m && m.saisie_par, 'La direction')}${opt('equipe', m && m.saisie_par, 'L’équipe')}</select></div>
          <div><label>${esc(_hmT('Fréquence de saisie'))}</label><select id="hm-m-q">${opt('month', m && m.freq, 'Mensuelle')}${opt('week', m && m.freq, 'Hebdomadaire')}${opt('day', m && m.freq, 'Quotidienne')}</select></div>
        </div>
        <label>${esc(_hmT('Comment relever le chiffre'))}</label><input id="hm-m-c" maxlength="240" value="${esc(m ? m.collecte || '' : '')}" placeholder="${esc(_hmT('Ex. Le total du ticket Z de caisse, chaque soir'))}">
        <label>${esc(_hmT('Calcul sur la période'))}</label><select id="hm-m-a">${opt('sum', m && m.agg, 'Cumul')}${opt('avg', m && m.agg, 'Moyenne')}${opt('last', m && m.agg, 'Dernière valeur')}</select>
      </div>
      <div data-src="formule" ${src === 'formule' ? '' : 'hidden'}>
        <div class="hm-formula">
          <select id="hm-m-fa" aria-label="${esc(_hmT('Premier indicateur'))}">${others.map(x => opt(x.id, f.a, x.label)).join('')}</select>
          <select id="hm-m-fo" aria-label="${esc(_hmT('Opération'))}">${[['/', '÷'], ['*', '×'], ['-', '−'], ['+', '+']].map(([k, l]) => `<option value="${k}"${(f.op || '/') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <select id="hm-m-fb" aria-label="${esc(_hmT('Second indicateur'))}">${others.map((x, i) => opt(x.id, f.b || (others[1] || {}).id, x.label)).join('')}</select>
          <span>×</span><input id="hm-m-ff" type="number" step="any" value="${f.facteur || 1}" aria-label="${esc(_hmT('Multiplicateur'))}" title="${esc(_hmT('100 pour un pourcentage'))}">
        </div>
      </div>
      <div data-src="pear" ${src === 'pear' ? '' : 'hidden'}>
        <label>${esc(_hmT('Donnée calculée par Pear'))}</label>
        <select id="hm-m-p">${pear.map(p => `<option value="${p.key}"${m && m.pear === p.key ? ' selected' : ''}>${esc(_hmT(p.label))} · ${esc(_hmT(p.desc))}</option>`).join('')}</select>
      </div>
      <div class="two">
        <div><label>${esc(_hmT('Format'))}</label><select id="hm-m-f">${opt('number', m && m.format, 'Nombre')}${opt('currency', m && m.format, 'Montant')}${opt('percent', m && m.format, 'Pourcentage')}</select></div>
        <div><label>${esc(_hmT('Unité'))}</label><input id="hm-m-u" maxlength="12" value="${esc(m ? m.unit || '' : '')}" placeholder="€, h, kg…"></div>
        <div><label>${esc(_hmT('Cible (facultatif)'))}</label><input id="hm-m-t" type="number" step="any" value="${m && m.target != null ? m.target : ''}"></div>
        <div><label>${esc(_hmT('Le mieux, c’est'))}</label><select id="hm-m-b">${opt('up', m && m.better, 'Plus haut')}${opt('down', m && m.better, 'Plus bas')}</select></div>
      </div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        <button type="button" class="hm-btn pri" onclick="hmSaveMetric(${m && m.id ? `'${m.id}'` : 'null'})">${esc(_hmT(m && m.id ? 'Enregistrer' : 'Créer l’indicateur'))}</button>
        ${m && m.id ? `<button type="button" class="hm-btn ghost" onclick="hmOpenMetrics()">${esc(_hmT('Annuler'))}</button><span style="flex:1"></span><button type="button" class="hm-btn ghost" style="color:#C2533F" onclick="hmDeleteMetric('${m.id}')">${esc(_hmT('Supprimer'))}</button>` : ''}
      </div>
      ${m && m.id && src === 'saisie' ? `<div class="hm-cat-g">${esc(_hmT('Importer des valeurs'))}</div>
        <p class="hm-sub" style="margin:0 0 6px">${esc(_hmT('Une ligne par valeur : date (AAAA-MM-JJ) puis valeur, séparées par une tabulation, un point-virgule ou une virgule.'))}</p>
        <textarea id="hm-m-imp" rows="5" placeholder="2026-10-01;125000&#10;2026-11-01;131500"></textarea>
        <div style="margin-top:8px"><button type="button" class="hm-btn" onclick="hmImport('${m.id}')">${esc(_hmT('Importer'))}</button></div>` : ''}
    </div>`);
}
function hmSrc(k) {
  document.getElementById('hm-m-s').value = k;
  document.querySelectorAll('.hm-src-seg button').forEach(b => { const on = b.getAttribute('onclick').includes(`'${k}'`); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  document.querySelectorAll('#hm-drawer [data-src]').forEach(d => { d.hidden = d.dataset.src !== k; });
  if (k === 'pear') {   // format et sens suivent la donnée choisie
    const p = (HM.data.pear_sources || []).find(x => x.key === document.getElementById('hm-m-p').value);
    if (p) { document.getElementById('hm-m-f').value = p.format; document.getElementById('hm-m-u').value = p.unit || ''; document.getElementById('hm-m-b').value = p.better; if (!document.getElementById('hm-m-l').value.trim()) document.getElementById('hm-m-l').value = _hmT(p.label); }
  }
}

// Propositions de Pear AI : à partir de l'activité décrite à l'inscription.
function _hmProposeHtml() {
  const card = (p, i) => {
    const done = HMP.added.has(i);
    return `<li class="hm-prop${done ? ' done' : ''}"><div class="hm-ml-t"><b>${esc(p.label)}</b>
      <span class="hm-src-tag sm${p.source !== 'saisie' ? ' calc' : ''}">${esc(_hmPropSrc(p))}</span>
      ${p.pourquoi ? `<small>${esc(p.pourquoi)}</small>` : ''}${p.source === 'saisie' && p.collecte ? `<small class="hm-collecte">${esc(_hmT('Relevé'))} : ${esc(p.collecte)}</small>` : ''}</div>
      <button class="hm-btn${done ? ' ghost' : ''}" ${done ? 'disabled' : ''} onclick="hmAddProposed([${i}])">${esc(_hmT(done ? 'Ajouté' : 'Ajouter'))}</button></li>`;
  };
  const rest = (HMP.list || []).map((_, i) => i).filter(i => !HMP.added.has(i));
  return `<section class="hm-propose">
    <div class="hm-propose-h"><div><div class="hm-cat-g" style="margin:0">${esc(_hmT('Proposés par Pear AI'))}</div>
      <p class="hm-sub" style="margin:4px 0 0">${esc(_hmT('À partir de l’activité décrite à l’inscription : ce qui compte dans votre métier, et comment l’obtenir sans effort.'))}</p></div>
      <button type="button" class="hm-btn${HMP.list ? '' : ' pri'}" onclick="hmPropose()" ${HMP.busy ? 'disabled' : ''}>${esc(_hmT(HMP.busy ? 'Pear AI réfléchit…' : HMP.list ? 'Autres idées' : 'Proposer'))}</button></div>
    ${HMP.err ? `<p class="hm-sub" style="color:#C2533F">${esc(HMP.err)}</p>` : ''}
    ${HMP.list ? `${HMP.summary ? `<p class="hm-sub">${esc(HMP.summary)}</p>` : ''}<ul class="hm-mlist">${HMP.list.map(card).join('')}</ul>
      ${rest.length > 1 ? `<button type="button" class="hm-btn" style="margin-top:8px" onclick="hmAddProposed([${rest.join(',')}])">${esc(_hmT('Tout ajouter'))}</button>` : ''}` : ''}
  </section>`;
}
function _hmPropSrc(p) {
  if (p.source === 'formule') return `${_hmT('Calculé')} : ${p.formule.a_label} ${{ '/': '÷', '*': '×', '-': '−', '+': '+' }[p.formule.op]} ${p.formule.b_label}${p.formule.facteur && p.formule.facteur !== 1 ? ` × ${p.formule.facteur}` : ''}`;
  if (p.source === 'pear') return _hmT('Calculé par Pear');
  return `${_hmT(p.saisie_par === 'equipe' ? 'Saisi par l’équipe' : 'Saisi par la direction')}, ${_hmFreqTxt(p.freq)}`;
}
async function hmPropose() {
  HMP.busy = true; HMP.err = ''; _hmRefreshPropose();
  try { const r = await _hmApi('/api/home/metrics/propose', 'POST', {}); HMP.list = r.metrics || []; HMP.summary = r.summary || ''; HMP.added = new Set(); if (!HMP.list.length) HMP.err = _hmT('Rien de nouveau à proposer : vos indicateurs couvrent déjà l’essentiel.'); }
  catch (e) { HMP.err = e.message; }
  HMP.busy = false; _hmRefreshPropose();
}
function _hmRefreshPropose() {
  const el = document.querySelector('#hm-drawer .hm-propose');
  if (el) el.outerHTML = _hmProposeHtml();
}
async function hmAddProposed(idx) {
  const list = idx.map(i => HMP.list[i]).filter(Boolean);
  try {
    await _hmApi('/api/home/metrics/batch', 'POST', { metrics: list });
    idx.forEach(i => HMP.added.add(i));
    toast(_hmT(list.length > 1 ? 'Indicateurs ajoutés' : 'Indicateur ajouté'), 'success');
    await renderHome(); hmOpenMetrics();
  } catch (e) { toast(e.message, 'error'); }
}
async function _hmApi(url, method, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
async function hmSaveMetric(id) {
  const v = k => document.getElementById(k).value;
  const source = v('hm-m-s');
  const body = { label: v('hm-m-l').trim(), format: v('hm-m-f'), unit: v('hm-m-u').trim(), agg: v('hm-m-a'), freq: v('hm-m-q'), target: v('hm-m-t') === '' ? null : Number(v('hm-m-t')), better: v('hm-m-b'), source };
  if (source === 'saisie') Object.assign(body, { saisie_par: v('hm-m-w'), collecte: v('hm-m-c').trim() });
  if (source === 'formule') body.formule = { a: v('hm-m-fa'), op: v('hm-m-fo'), b: v('hm-m-fb'), facteur: Number(v('hm-m-ff')) || 1 };
  if (source === 'pear') body.pear = v('hm-m-p');
  try {
    const m = await _hmApi(id ? `/api/home/metrics/${id}` : '/api/home/metrics', id ? 'PUT' : 'POST', body);
    toast(_hmT('Indicateur enregistré'), 'success');
    await renderHome(); hmOpenMetrics(m.id);
  } catch (e) { toast(e.message, 'error'); }
}
async function hmDeleteMetric(id) {
  if (!confirm(_hmT('Supprimer cet indicateur et toutes ses valeurs ?'))) return;
  try { await _hmApi(`/api/home/metrics/${id}`, 'DELETE'); await renderHome(); hmOpenMetrics(); } catch (e) { toast(e.message, 'error'); }
}
async function hmImport(id) {
  const rows = document.getElementById('hm-m-imp').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [date, value] = l.split(/\t|;|,(?=\s*-?\d)/).map(x => x.trim());
    return { date, value: Number(String(value || '').replace(/\s/g, '').replace(',', '.')) };
  });
  try { const j = await _hmApi(`/api/home/metrics/${id}/entries`, 'POST', { entries: rows }); toast(`${j.added} ${_hmT('valeurs importées')}`, 'success'); await renderHome(); hmOpenMetrics(id); }
  catch (e) { toast(e.message, 'error'); }
}
async function hmAddEntry(ev, id) {
  ev.preventDefault();
  const f = ev.target;
  try { await _hmApi(`/api/home/metrics/${id}/entries`, 'POST', { entries: [{ date: f.date.value, value: Number(f.value.value) }] }); toast(_hmT('Valeur enregistrée'), 'success'); renderHome(); }
  catch (e) { toast(e.message, 'error'); }
}

// Premier affichage : l'accueil est la page ouverte au chargement.
document.addEventListener('DOMContentLoaded', () => setTimeout(() => {
  const p = document.getElementById('page-dashboard');
  if (p && p.classList.contains('active') && !HM.data) renderHome();
}, 200));
