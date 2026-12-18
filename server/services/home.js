// ══════════════════════════════════════════════════════════════
// TABLEAU DE BORD COMPOSABLE
//
// L'accueil n'est plus le tableau des tickets : c'est une grille de blocs
// que l'organisation compose avec Pear, puis que chacun peut ajuster.
//   · catalogue  : blocs proposés selon les modules actifs (business,
//                  équipe, performance, tickets, formation…) ;
//   · disposition: celle de l'organisation (fixée par un administrateur),
//                  sinon le modèle du métier ; chaque personne peut en
//                  garder une à elle, et revenir à celle de l'organisation ;
//   · indicateurs business : ceux qui comptent pour le client (chiffre
//                  d'affaires, commandes, satisfaction…), avec une cible ;
//                  les valeurs sont saisies dans Pear ou importées.
// Les chiffres sont calculés ici, à partir des données de l'organisation.
//
// Fichier : home.json → { org_layout, users: { clé: layout }, metrics: [] }
// ══════════════════════════════════════════════════════════════
const crypto = require('crypto');
const { FILES } = require('../config/paths');
const store = require('../core/store');

const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, n = 120) => String(v == null ? '' : v).trim().slice(0, n);
const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const isoDay = d => d.toISOString().slice(0, 10);

// ── Catalogue des blocs ──
// module : le bloc n'est proposé que si le module est actif.
// size   : tailles permises (s = 1 colonne, m = 2, l = toute la ligne).
const WIDGETS = [
  { type: 'metric',        group: 'business',    module: 'core',       sizes: ['s', 'm'], needs: 'metric', label: 'Indicateur', desc: 'Une valeur clé, sa cible et sa tendance.' },
  { type: 'metric-trend',  group: 'business',    module: 'core',       sizes: ['m', 'l'], needs: 'metric', label: 'Évolution d’un indicateur', desc: 'Les dernières périodes, comparées à la cible.' },
  { type: 'metrics-table', group: 'business',    module: 'core',       sizes: ['m', 'l'], label: 'Tous les indicateurs', desc: 'Chaque indicateur business face à sa cible.' },
  { type: 'team-today',    group: 'team',        module: 'core',       sizes: ['s', 'm'], label: 'Équipe aujourd’hui', desc: 'Effectif, présents, absents, en formation.' },
  { type: 'absences',      group: 'team',        module: 'absences',   sizes: ['s', 'm'], label: 'Absences', desc: 'Taux d’absence de la période et absences imprévues.' },
  { type: 'upcoming-absences', group: 'team',    module: 'absences',   sizes: ['m', 'l'], label: 'Absences à venir', desc: 'Qui sera absent dans les 14 prochains jours.' },
  { type: 'tasks',         group: 'performance', module: 'objectives',   sizes: ['s', 'm'], label: 'Tâches de l’équipe', desc: 'Tâches réalisées, en cours et en retard.' },
  { type: 'team-performance', group: 'performance', module: 'objectives', sizes: ['m', 'l'], label: 'Performance par personne', desc: 'Tâches réalisées par personne sur la période.' },
  { type: 'training',      group: 'performance', module: 'academy',    sizes: ['s', 'm'], label: 'Formation', desc: 'Quiz passés, score moyen, taux de réussite.' },
  { type: 'tickets',       group: 'operations',  module: 'tickets',    sizes: ['s', 'm', 'l'], label: 'Demandes et tickets', desc: 'Ouverts, hors délai, résolus, respect des délais.' },
  { type: 'tickets-detail', group: 'operations', module: 'tickets',    sizes: ['l'], label: 'Détail des tickets', desc: 'Le tableau complet : volumes, derniers tickets, activité.' },
  { type: 'note',          group: 'other',       module: 'core',       sizes: ['s', 'm', 'l'], label: 'Note', desc: 'Un message de la direction : cap du trimestre, priorités…' },
  { type: 'shortcuts',     group: 'other',       module: 'core',       sizes: ['m', 'l'], label: 'Raccourcis', desc: 'Les pages que l’équipe ouvre le plus.' },
];
const GROUPS = { business: 'Business', team: 'Équipe', performance: 'Performance', operations: 'Opérations', other: 'Autres' };
const byType = Object.fromEntries(WIDGETS.map(w => [w.type, w]));

// ── Indicateurs business ──
const FORMATS = ['number', 'currency', 'percent'];
const AGG = ['sum', 'avg', 'last'];            // cumul sur la période, moyenne, dernière valeur
const FREQ = ['day', 'week', 'month'];

// D'où vient le chiffre d'un indicateur :
//   · saisie  : quelqu'un le relève et le saisit (le propriétaire, ou
//               l'équipe) ; « collecte » dit comment le relever simplement ;
//   · formule : calculé à partir de deux autres indicateurs (panier moyen =
//               chiffre d'affaires ÷ nombre de ventes) ;
//   · pear    : calculé par Pear à partir de ce qui y vit déjà (absences,
//               tâches, formation, demandes si le module est actif).
const SOURCES = ['saisie', 'formule', 'pear'];
const OPS = { '/': (a, b) => (b ? a / b : null), '*': (a, b) => a * b, '-': (a, b) => a - b, '+': (a, b) => a + b };
const PEAR = {
  absence_rate:   { module: 'absences',   label: 'Taux d’absence', format: 'percent', unit: '%', better: 'down', desc: 'Jours d’absence ÷ jours ouvrés de l’équipe.' },
  unplanned_days: { module: 'absences',   label: 'Jours d’absence imprévue', format: 'number', unit: 'j', better: 'down', desc: 'Absences non planifiées (maladie, imprévu…).' },
  tasks_done:     { module: 'objectives', label: 'Tâches réalisées', format: 'number', unit: '', better: 'up', desc: 'Tâches de l’équipe terminées sur la période.' },
  tasks_rate:     { module: 'objectives', label: 'Taux de tâches réalisées', format: 'percent', unit: '%', better: 'up', desc: 'Tâches terminées ÷ tâches prévues sur la période.' },
  quiz_people:    { module: 'academy',    label: 'Personnes formées', format: 'number', unit: '', better: 'up', desc: 'Personnes ayant passé au moins un quiz.' },
  quiz_pass_rate: { module: 'academy',    label: 'Taux de réussite aux quiz', format: 'percent', unit: '%', better: 'up', desc: 'Quiz réussis (70 % ou plus) ÷ quiz passés.' },
  requests_in:    { module: 'tickets',    label: 'Demandes reçues', format: 'number', unit: '', better: 'down', desc: 'Demandes ouvertes sur la période.' },
  requests_on_time: { module: 'tickets',  label: 'Demandes traitées dans les délais', format: 'percent', unit: '%', better: 'up', desc: 'Demandes dans le délai ÷ demandes notées.' },
};

function cleanMetric(m, prev = {}) {
  const label = str(m.label ?? prev.label, 60);
  if (label.length < 2) throw err("Nom d'indicateur trop court.");
  const source = SOURCES.includes(m.source) ? m.source : (prev.source || 'saisie');
  const extra = { source };
  if (source === 'saisie') {
    extra.saisie_par = ['admin', 'equipe'].includes(m.saisie_par) ? m.saisie_par : (prev.saisie_par || 'admin');
    extra.collecte = str(m.collecte ?? prev.collecte, 240);
  } else if (source === 'formule') {
    const f = m.formule && typeof m.formule === 'object' ? m.formule : (prev.formule || {});
    extra.formule = { a: str(f.a, 20), op: OPS[f.op] ? f.op : '/', b: str(f.b, 20), facteur: num(f.facteur) || 1 };
    if (f.a_label) extra.formule.a_label = str(f.a_label, 60);
    if (f.b_label) extra.formule.b_label = str(f.b_label, 60);
  } else {
    const k = PEAR[m.pear] ? m.pear : (PEAR[prev.pear] ? prev.pear : null);
    if (!k) throw err('Choisissez la donnée que Pear calcule.');
    extra.pear = k;
  }
  if (m.pourquoi !== undefined || prev.pourquoi) extra.pourquoi = str(m.pourquoi ?? prev.pourquoi, 240);
  return {
    id: prev.id || crypto.randomBytes(5).toString('hex'),
    label,
    unit: str(m.unit ?? prev.unit, 12),
    format: FORMATS.includes(m.format) ? m.format : (prev.format || 'number'),
    agg: AGG.includes(m.agg) ? m.agg : (prev.agg || 'sum'),
    freq: FREQ.includes(m.freq) ? m.freq : (prev.freq || 'month'),
    target: m.target !== undefined ? num(m.target) : (prev.target ?? null),
    better: m.better === 'down' ? 'down' : (m.better === 'up' ? 'up' : (prev.better || 'up')),
    ...extra,
    entries: Array.isArray(prev.entries) ? prev.entries : [],
    created_at: prev.created_at || new Date().toISOString(),
  };
}

// Formules proposées par l'assistant : elles citent les autres indicateurs
// par leur nom ; une fois les identifiants posés, on les relie.
function linkFormulas(metrics) {
  const byLabel = new Map(metrics.map(m => [m.label.toLowerCase(), m.id]));
  for (const m of metrics) {
    if (m.source !== 'formule') continue;
    const f = m.formule;
    if (!f.a && f.a_label) f.a = byLabel.get(f.a_label.toLowerCase()) || '';
    if (!f.b && f.b_label) f.b = byLabel.get(f.b_label.toLowerCase()) || '';
    delete f.a_label; delete f.b_label;
  }
  // Une formule ne s'appuie que sur des indicateurs qui ne sont pas eux-mêmes
  // des formules (pas de boucle) ; sinon elle redevient une saisie.
  const ok = id => metrics.some(x => x.id === id && x.source !== 'formule');
  for (const m of metrics) if (m.source === 'formule' && !(ok(m.formule.a) && ok(m.formule.b))) {
    m.source = 'saisie'; m.saisie_par = 'admin'; m.collecte = ''; delete m.formule;
  }
  return metrics;
}

function readHome() {
  const h = store.readJSON(FILES.home, null);
  return h && typeof h === 'object' ? { org_layout: null, users: {}, metrics: [], ...h } : null;
}
function writeHome(h) { store.writeJSON(FILES.home, h); }

// Première ouverture : modèle du métier (pack) ou modèle générique.
function seed(packHome) {
  const metrics = (packHome && Array.isArray(packHome.metrics) ? packHome.metrics : DEFAULT_METRICS).map(m => cleanMetric(m));
  return { org_layout: null, users: {}, metrics, seeded_at: new Date().toISOString() };
}
const DEFAULT_METRICS = [
  { label: "Chiffre d'affaires", format: 'currency', unit: '€', agg: 'sum', freq: 'month', better: 'up' },
  { label: 'Nouveaux clients', format: 'number', agg: 'sum', freq: 'month', better: 'up' },
  { label: 'Satisfaction client', format: 'percent', unit: '%', agg: 'avg', freq: 'month', better: 'up', target: 90 },
];

function ensureHome(packHome) {
  let h = readHome();
  if (!h) { h = seed(packHome); writeHome(h); }
  return h;
}

// Disposition par défaut : les blocs utiles selon les modules actifs.
function defaultLayout(mods, metrics, packLayout) {
  const on = t => mods.includes(byType[t].module);
  let items = Array.isArray(packLayout) && packLayout.length ? packLayout : null;
  if (!items) {
    items = [];
    metrics.slice(0, 3).forEach(m => items.push({ w: 'metric', size: 's', metric: m.id }));
    items.push({ w: 'team-today', size: 's' });
    if (mods.includes('tickets')) items.push({ w: 'tickets', size: 'm' });
    if (mods.includes('objectives')) items.push({ w: 'tasks', size: 's' });
    if (mods.includes('absences')) items.push({ w: 'absences', size: 's' });
    if (metrics[0]) items.push({ w: 'metric-trend', size: 'm', metric: metrics[0].id });
    if (mods.includes('objectives')) items.push({ w: 'team-performance', size: 'm' });
    if (mods.includes('academy')) items.push({ w: 'training', size: 's' });
    if (mods.includes('absences')) items.push({ w: 'upcoming-absences', size: 'm' });
  } else {
    // Modèle du pack : « metric:0 » désigne le premier indicateur.
    items = items.map(it => {
      const m = /^metric:(\d+)$/.exec(String(it.metric || ''));
      return m ? { ...it, metric: (metrics[Number(m[1])] || {}).id } : it;
    });
  }
  return cleanLayout(items.filter(it => byType[it.w] && on(it.w)), metrics, mods);
}

function cleanLayout(list, metrics, mods) {
  const ids = new Set(metrics.map(m => m.id));
  const out = [];
  for (const it of Array.isArray(list) ? list.slice(0, 40) : []) {
    const def = byType[it && it.w];
    if (!def) continue;
    if (mods && !mods.includes(def.module)) continue;
    const item = { id: str(it.id, 20) || crypto.randomBytes(4).toString('hex'), w: def.type, size: def.sizes.includes(it.size) ? it.size : def.sizes[0] };
    if (def.needs === 'metric') { if (!ids.has(it.metric)) continue; item.metric = it.metric; }
    if (def.type === 'note') { item.title = str(it.title, 80); item.text = str(it.text, 1200); }
    if (def.type === 'shortcuts') item.pages = (Array.isArray(it.pages) ? it.pages : []).map(p => str(p, 40)).filter(Boolean).slice(0, 8);
    out.push(item);
  }
  return out;
}

// ── Périodes ──
function periodBounds(period, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let from, prevFrom, prevTo;
  if (period === 'week') {
    const dow = (d.getUTCDay() + 6) % 7;
    from = new Date(d); from.setUTCDate(d.getUTCDate() - dow);
    prevFrom = new Date(from); prevFrom.setUTCDate(from.getUTCDate() - 7);
  } else if (period === 'quarter') {
    from = new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1));
    prevFrom = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 3, 1));
  } else if (period === 'year') {
    from = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    prevFrom = new Date(Date.UTC(d.getUTCFullYear() - 1, 0, 1));
  } else {
    from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    prevFrom = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  }
  prevTo = new Date(from); prevTo.setUTCDate(from.getUTCDate() - 1);
  // Période précédente comparée à date égale : 12 jours de mars contre les 12 premiers de février.
  const elapsed = Math.round((d - from) / 86400000);
  const prevSame = new Date(prevFrom); prevSame.setUTCDate(prevFrom.getUTCDate() + elapsed);
  return { from: isoDay(from), to: isoDay(d), prev_from: isoDay(prevFrom), prev_to: isoDay(prevSame < prevTo ? prevSame : prevTo) };
}

function aggregate(entries, agg, from, to) {
  const vals = entries.filter(e => e.date >= from && e.date <= to).sort((a, b) => a.date.localeCompare(b.date)).map(e => e.value);
  if (!vals.length) return null;
  if (agg === 'avg') return Math.round(vals.reduce((s, v) => s + v, 0) / vals.length * 100) / 100;
  if (agg === 'last') return vals[vals.length - 1];
  return Math.round(vals.reduce((s, v) => s + v, 0) * 100) / 100;
}

// Valeur d'un indicateur sur [from, to], quelle que soit sa source.
function valueOf(m, from, to, ctx) {
  if (m.source === 'formule') {
    const f = m.formule || {};
    const a = ctx.byId.get(f.a), b = ctx.byId.get(f.b);
    if (!a || !b || a.source === 'formule' || b.source === 'formule') return null;
    const va = valueOf(a, from, to, ctx), vb = valueOf(b, from, to, ctx);
    if (va == null || vb == null) return null;
    const v = OPS[f.op](va, vb);
    return v == null || !Number.isFinite(v) ? null : Math.round(v * (f.facteur || 1) * 100) / 100;
  }
  if (m.source === 'pear') return pearValue(m.pear, from, to, ctx.mods);
  return aggregate(m.entries, m.agg, from, to);
}

function pearValue(key, from, to, mods) {
  const def = PEAR[key];
  if (!def || !(mods || []).includes(def.module)) return null;
  const today = isoDay(new Date());
  const b = { from, to: to > today ? today : to, prev_from: from, prev_to: from };
  if (b.to < b.from) return null;
  try {
    if (key === 'absence_rate' || key === 'unplanned_days') {
      const t = teamData(['absences'], b, today);
      return key === 'absence_rate' ? t.absence_rate : t.unplanned_days;
    }
    if (key === 'tasks_done' || key === 'tasks_rate') { const t = tasksData(b, today); return key === 'tasks_done' ? t.done : t.rate; }
    if (key === 'quiz_people' || key === 'quiz_pass_rate') { const t = trainingData(b); return key === 'quiz_people' ? t.people : t.pass_rate; }
    if (key === 'requests_in' || key === 'requests_on_time') { const t = ticketsData(b); return key === 'requests_in' ? t.opened : t.on_time_rate; }
  } catch { return null; }
  return null;
}

// Les 12 dernières périodes de la fréquence de l'indicateur.
function series(m, now = new Date(), ctx = null) {
  const out = [];
  for (let i = 11; i >= 0; i--) {
    let from, to, label;
    if (m.freq === 'day') {
      const d = new Date(now); d.setUTCDate(d.getUTCDate() - i);
      from = to = isoDay(d); label = from.slice(5);
    } else if (m.freq === 'week') {
      const d = new Date(now); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - i * 7);
      const e = new Date(d); e.setUTCDate(d.getUTCDate() + 6);
      from = isoDay(d); to = isoDay(e); label = from.slice(5);
    } else {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      from = isoDay(d); to = isoDay(e); label = from.slice(0, 7);
    }
    out.push({ label, from, to, value: ctx ? valueOf(m, from, to, ctx) : aggregate(m.entries, m.agg, from, to) });
  }
  return out;
}

// Début de la période de saisie en cours (jour, semaine, mois).
function currentStart(freq, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (freq === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  else if (freq === 'month') d.setUTCDate(1);
  return isoDay(d);
}

function metricView(m, b, ctx = { byId: new Map(), mods: [] }, viewer = {}) {
  const source = m.source || 'saisie';
  const value = valueOf({ ...m, source }, b.from, b.to, ctx);
  const prev = valueOf({ ...m, source }, b.prev_from, b.prev_to, ctx);
  const last = [...m.entries].sort((a, c) => c.date.localeCompare(a.date))[0] || null;
  const v = {
    id: m.id, label: m.label, unit: m.unit, format: m.format, agg: m.agg, freq: m.freq, target: m.target, better: m.better,
    source, pourquoi: m.pourquoi || '',
    value, prev, delta: value != null && prev ? Math.round((value - prev) / Math.abs(prev) * 1000) / 10 : null,
    progress: value != null && m.target ? Math.round(value / m.target * 1000) / 10 : null,
    series: series({ ...m, source }, new Date(), ctx), last_entry: last, entries_count: m.entries.length,
  };
  if (source === 'saisie') {
    v.saisie_par = m.saisie_par || 'admin';
    v.collecte = m.collecte || '';
    // À saisir : aucune valeur depuis le début de la période en cours.
    v.due = !last || last.date < currentStart(m.freq);
    v.can_enter = !!viewer.isAdmin || (v.saisie_par === 'equipe' && !!viewer.identified);
  } else if (source === 'formule') {
    const f = m.formule || {};
    const n = id => (ctx.byId.get(id) || {}).label || '?';
    v.formule = { ...f, texte: `${n(f.a)} ${{ '/': '÷', '*': '×', '-': '−', '+': '+' }[f.op]} ${n(f.b)}${f.facteur && f.facteur !== 1 ? ` × ${f.facteur}` : ''}` };
  } else {
    const p = PEAR[m.pear] || {};
    v.pear = m.pear; v.pear_desc = p.desc || ''; v.pear_off = !!p.module && !(ctx.mods || []).includes(p.module);
  }
  return v;
}

// ── Données de l'équipe et des modules ──
function teamData(mods, b, today) {
  const cfg = store.readCfg();
  const people = [...new Set([...(cfg.fo_list || [])])];
  const out = { headcount: people.length };
  if (mods.includes('absences')) {
    let abs = [];
    try { abs = require('./absences').readAbsences(); } catch { abs = []; }
    const counted = abs.filter(a => a.status === 'Validée' || a.status === 'Demandée');
    const onDay = d => counted.filter(a => a.date_from <= d && a.date_to >= d);
    const todayList = onDay(today);
    out.absent_today = new Set(todayList.filter(a => a.type !== 'Formation').map(a => a.fo_name)).size;
    out.training_today = new Set(todayList.filter(a => a.type === 'Formation').map(a => a.fo_name)).size;
    // Jours ouvrés d'absence dans la période, rapportés à la capacité.
    let work = 0, absent = 0, unplanned = 0;
    const PLANNED = /cong|rtt|formation|planifi|site/i;
    for (let d = new Date(b.from + 'T00:00:00Z'); isoDay(d) <= b.to; d.setUTCDate(d.getUTCDate() + 1)) {
      const dow = d.getUTCDay(); if (dow === 0 || dow === 6) continue;
      work++;
      const list = onDay(isoDay(d)).filter(a => a.type !== 'Formation');
      absent += new Set(list.map(a => a.fo_name)).size;
      unplanned += new Set(list.filter(a => !PLANNED.test(a.type || '')).map(a => a.fo_name)).size;
    }
    const cap = work * (people.length || 1);
    out.absence_rate = cap ? Math.round(absent / cap * 1000) / 10 : 0;
    out.unplanned_days = unplanned;
    out.absent_days = absent;
    const in14 = new Date(today + 'T00:00:00Z'); in14.setUTCDate(in14.getUTCDate() + 14);
    out.upcoming = counted.filter(a => a.date_to >= today && a.date_from <= isoDay(in14))
      .sort((x, y) => x.date_from.localeCompare(y.date_from)).slice(0, 12)
      .map(a => ({ name: a.fo_name, type: a.type, from: a.date_from, to: a.date_to, status: a.status }));
  }
  out.present_today = out.absent_today != null ? Math.max(0, people.length - out.absent_today - (out.training_today || 0)) : null;
  return out;
}

function tasksData(b, today) {
  // Tâches de l'espace Tâches (weekly_progress) : la personne est celle
  // qui la porte (modified_by).
  const tasks = store.readWeeklyProgress().filter(t => t && typeof t === 'object')
    .map(t => ({ ...t, assigned_to: t.modified_by, due_date: t.due_date || t.week_start }));
  const inP = tasks.filter(t => (t.due_date || String(t.created_at || '').slice(0, 10)) >= b.from && (t.due_date || String(t.created_at || '').slice(0, 10)) <= b.to);
  const done = inP.filter(t => t.status === 'Done').length;
  const overdue = tasks.filter(t => t.status !== 'Done' && t.due_date && t.due_date < today).length;
  const per = {};
  for (const t of inP) {
    const who = String(t.assigned_to || '').trim() || '—';
    for (const name of who.split(/\s*,\s*/)) {
      per[name] = per[name] || { name, total: 0, done: 0, overdue: 0 };
      per[name].total++;
      if (t.status === 'Done') per[name].done++;
      else if (t.due_date && t.due_date < today) per[name].overdue++;
    }
  }
  const people = Object.values(per).map(p => ({ ...p, open: p.total - p.done - p.overdue, rate: p.total ? Math.round(p.done / p.total * 100) : 0 }))
    .sort((x, y) => y.rate - x.rate || y.done - x.done).slice(0, 12);
  return { total: inP.length, done, open: inP.length - done, overdue, rate: inP.length ? Math.round(done / inP.length * 100) : null, people };
}

function trainingData(b) {
  const res = store.readQuizResults().filter(r => String(r.created_at || '').slice(0, 10) >= b.from && String(r.created_at || '').slice(0, 10) <= b.to);
  const pct = r => (r.total ? r.score / r.total * 100 : 0);
  return {
    attempts: res.length,
    people: new Set(res.map(r => r.user)).size,
    avg: res.length ? Math.round(res.reduce((s, r) => s + pct(r), 0) / res.length) : null,
    pass_rate: res.length ? Math.round(res.filter(r => pct(r) >= 70).length / res.length * 100) : null,
  };
}

function ticketsData(b) {
  const { allEnriched, isOpen } = require('../core/enrich');
  const all = allEnriched(store.readCfg(), 'ALL');
  const d10 = t => String(t.open_date || t.occur_time || '').slice(0, 10);
  const opened = all.filter(t => d10(t) >= b.from && d10(t) <= b.to);
  const rated = opened.filter(t => !['N/A', 'On Hold'].includes(t.sla_status));
  const onTime = rated.filter(t => ['In SLA', 'Near Breach'].includes(t.sla_status)).length;
  const prevOpened = all.filter(t => d10(t) >= b.prev_from && d10(t) <= b.prev_to).length;
  return {
    open: all.filter(isOpen).length,
    overdue: all.filter(t => isOpen(t) && t.sla_status === 'Breach').length,
    opened: opened.length, prev_opened: prevOpened,
    resolved: opened.filter(t => ['Resolved', 'Closed'].includes(t.status)).length,
    on_time_rate: rated.length ? Math.round(onTime / rated.length * 100) : null,
  };
}

function build({ mods, period, userKey, isAdmin, packHome, full, identified }) {
  const h = ensureHome(packHome);
  const b = periodBounds(period);
  const today = b.to;
  const mine = userKey && h.users[userKey];
  const source = mine ? 'user' : (h.org_layout ? 'org' : 'default');
  const layout = cleanLayout(mine || h.org_layout || defaultLayout(mods, h.metrics, packHome && packHome.layout), h.metrics, mods);
  // full : toutes les données (studio de composition, qui montre chaque bloc).
  const need = new Set(full ? WIDGETS.map(w => w.type) : layout.map(x => x.w));
  const data = {};
  if (need.has('team-today') || need.has('absences') || need.has('upcoming-absences')) data.team = teamData(mods, b, today);
  if ((need.has('tasks') || need.has('team-performance')) && mods.includes('objectives')) data.tasks = tasksData(b, today);
  if (need.has('training') && mods.includes('academy')) data.training = trainingData(b);
  if (need.has('tickets') && mods.includes('tickets')) { try { data.tickets = ticketsData(b); } catch (e) { data.tickets = null; } }
  return {
    period, bounds: b, source, can_edit_org: !!isAdmin, layout,
    suggested: cleanLayout(defaultLayout(mods, h.metrics, packHome && packHome.layout), h.metrics, mods),
    metrics: h.metrics.map(m => metricView(m, b, { byId: new Map(h.metrics.map(x => [x.id, x])), mods }, { isAdmin, identified: identified || !!userKey })),
    pear_sources: Object.entries(PEAR).filter(([, p]) => mods.includes(p.module)).map(([k, p]) => ({ key: k, label: p.label, format: p.format, unit: p.unit, better: p.better, desc: p.desc })),
    catalog: WIDGETS.filter(w => mods.includes(w.module)).map(({ type, group, sizes, label, desc, needs }) => ({ type, group, sizes, label, desc, needs: needs || null })),
    groups: GROUPS, data,
  };
}

function saveLayout(scope, userKey, layout, mods) {
  const h = ensureHome();
  const clean = cleanLayout(layout, h.metrics, mods);
  if (scope === 'org') h.org_layout = clean;
  else { if (!userKey) throw err('Connexion nominative requise pour garder votre disposition.', 403); h.users[userKey] = clean; }
  writeHome(h);
  return clean;
}
function resetLayout(scope, userKey) {
  const h = ensureHome();
  if (scope === 'org') h.org_layout = null; else if (userKey) delete h.users[userKey];
  writeHome(h);
}

function upsertMetric(id, body) {
  const h = ensureHome();
  const i = id ? h.metrics.findIndex(m => m.id === id) : -1;
  if (id && i < 0) throw err('Indicateur introuvable.', 404);
  if (!id && h.metrics.length >= 40) throw err('40 indicateurs au plus.');
  const m = cleanMetric(body || {}, i >= 0 ? h.metrics[i] : {});
  if (m.source === 'formule') {
    const ok = x => x && x !== m.id && h.metrics.some(y => y.id === x && (y.source || 'saisie') !== 'formule');
    if (!ok(m.formule.a) || !ok(m.formule.b)) throw err('Une formule s’appuie sur deux indicateurs saisis ou calculés par Pear.');
  }
  if (i >= 0) h.metrics[i] = m; else h.metrics.push(m);
  writeHome(h);
  return m;
}
function deleteMetric(id) {
  const h = ensureHome();
  h.metrics = h.metrics.filter(m => m.id !== id);
  writeHome(h);
}

// Saisie de valeurs : une ou plusieurs { date, value }. Même date = remplacée.
function addEntries(id, list, by) {
  const h = ensureHome();
  const m = h.metrics.find(x => x.id === id);
  if (!m) throw err('Indicateur introuvable.', 404);
  if ((m.source || 'saisie') !== 'saisie') throw err('Cet indicateur est calculé : rien à saisir.');
  const items = (Array.isArray(list) ? list : [list]).slice(0, 1000);
  let n = 0;
  for (const it of items) {
    const date = str(it && it.date, 10), value = num(it && it.value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || value == null) continue;
    m.entries = m.entries.filter(e => e.date !== date);
    m.entries.push({ date, value, by: str(by, 80) || null, at: new Date().toISOString() });
    n++;
  }
  if (!n) throw err('Aucune valeur valable (date AAAA-MM-JJ et nombre).');
  m.entries.sort((a, b) => a.date.localeCompare(b.date));
  if (m.entries.length > 5000) m.entries = m.entries.slice(-5000);
  writeHome(h);
  return { added: n };
}
function deleteEntry(id, date) {
  const h = ensureHome();
  const m = h.metrics.find(x => x.id === id);
  if (!m) throw err('Indicateur introuvable.', 404);
  m.entries = m.entries.filter(e => e.date !== date);
  writeHome(h);
}

// Espace créé avec une proposition (inscription assistée) : indicateurs et
// disposition de l'organisation posés d'emblée.
function seedFrom(spec, mods) {
  const metrics = linkFormulas((spec.metrics || []).map(m => { try { return cleanMetric(m); } catch { return null; } }).filter(Boolean));
  const org_layout = defaultLayout(mods, metrics, spec.layout && spec.layout.length ? spec.layout : null);
  writeHome({ org_layout, users: {}, metrics, seeded_at: new Date().toISOString(), seeded_by: 'assistant' });
}

function findMetric(id) { const h = readHome(); return h ? h.metrics.find(m => m.id === id) || null : null; }

// Ajout de plusieurs indicateurs d'un coup (propositions de l'assistant).
function addMetrics(list) {
  const h = ensureHome();
  const room = 40 - h.metrics.length;
  if (room <= 0) throw err('40 indicateurs au plus.');
  const fresh = (Array.isArray(list) ? list : []).slice(0, room).map(m => { try { return cleanMetric(m); } catch { return null; } }).filter(Boolean);
  h.metrics = linkFormulas([...h.metrics, ...fresh]);
  writeHome(h);
  return fresh.map(m => h.metrics.find(x => x.id === m.id)).filter(Boolean);
}

module.exports = { PEAR, findMetric, addMetrics, linkFormulas, seedFrom, WIDGETS, build, saveLayout, resetLayout, upsertMetric, deleteMetric, addEntries, deleteEntry, periodBounds, ensureHome, readHome };
