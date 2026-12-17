// ── QUIZ ─────────────────────────────────────────────────────
let editingQuizQuestionId = null;
let editingQuizId = null;
let _quizActiveTab = 'play';
let _quizPlayingId = null; // id of the quiz currently selected/playing
let _quizManagingId = null; // id of the quiz being edited in Configuration
let _quizSession = null; // { quizId, questions:[...], current:0, score:0, answers:[], timeLeft, timer }
let _quizAwarenessAcked = false;
const QUIZ_TIME_PER_QUESTION = 30; // seconds

function _quizTimerLabel(quiz) {
  const mode = quiz.timer_mode || 'per_question';
  const value = quiz.timer_value || (mode === 'global' ? 10 : QUIZ_TIME_PER_QUESTION);
  return mode === 'global' ? `${value} min total` : `${value}s/question`;
}

function _quizRoundLabel(quiz) {
  const pool = (quiz.questions || []).length;
  const round = quiz.questions_per_round && quiz.questions_per_round > 0 ? Math.min(quiz.questions_per_round, pool) : pool;
  return round < pool ? `${round}/${pool} questions` : `${pool} question${pool>1?'s':''}`;
}

// ── Gamification ─────────────────────────────────────────────
// Le niveau d'un cours est sa difficulté, choisie par le manager en
// Configuration. Elle sert à trois choses : ordonner le parcours,
// doser la récompense, et fixer ce qu'il faut avoir réussi avant.
// Six paliers : c'est le découpage du cursus déjà en place côté
// données (bank-l1 à bank-l6), pas un choix arbitraire.
const QZ_LEVELS = [
  { n: 1, label: 'Fundamentals',  xp: 10, c: 'var(--g-green)',  cc: 'var(--g-green-c)'  },
  { n: 2, label: 'Beginner',      xp: 20, c: 'var(--g-blue)',   cc: 'var(--g-blue-c)'   },
  { n: 3, label: 'Intermediate', xp: 30, c: 'var(--g-purple)', cc: 'var(--g-purple-c)' },
  { n: 4, label: 'Advanced',      xp: 45, c: 'var(--g-gold)',   cc: 'var(--g-gold-c)'   },
  { n: 5, label: 'Expert',        xp: 60, c: 'var(--g-fire)',   cc: 'var(--g-fire-c)'   },
  { n: 6, label: 'Expert',        xp: 80, c: 'var(--g-red)',    cc: 'var(--g-red-c)'    },
];
const QZ_LEVEL_MAX = QZ_LEVELS.length;

// Les quiz créés avant l'ajout du champ n'ont pas de `level` : on les
// range en niveau 1 plutôt que de les exclure du parcours.
function _quizLevel(quiz) {
  const n = Number(quiz?.level);
  const i = Math.min(QZ_LEVEL_MAX, Math.max(1, Number.isFinite(n) && n ? Math.round(n) : 1));
  return QZ_LEVELS[i - 1];
}

// Le seuil de réussite. Les quiz du cursus le portent sous le nom
// `pass_mark` ; les quiz créés depuis Configuration sous
// `pass_threshold`. Ignorer le premier ferait passer un quiz à 60 %
// alors que sa fiche annonce 80 %.
function _quizThreshold(quiz) {
  const v = quiz?.pass_threshold ?? quiz?.pass_mark;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 60;
}

// Un cours vaut la récompense de son niveau ; l'admin peut la forcer
// via `xp_reward` quand un cours mérite plus que sa difficulté.
function _quizXp(quiz) {
  const forced = Number(quiz?.xp_reward);
  return Number.isFinite(forced) && forced > 0 ? Math.round(forced) : _quizLevel(quiz).xp;
}

// Meilleur score personnel, en pourcentage. `null` si jamais tenté :
// « jamais fait » et « fait, 0 % » ne se racontent pas pareil.
function _quizBest(quiz, user) {
  const me = user || currentUser?.name || 'Unknown';
  const mine = (state.quizResults || []).filter(r => r.quiz_id === quiz.id && r.user === me);
  if (!mine.length) return null;
  return Math.max(...mine.map(r => (r.total ? Math.round(r.score / r.total * 100) : 0)));
}

function _quizPassed(quiz, user) {
  const best = _quizBest(quiz, user);
  return best !== null && best >= _quizThreshold(quiz);
}

// Ordre du parcours : par niveau, puis par module, puis par date de
// création. Un ordre stable est indispensable : le déverrouillage
// dépend du rang.
// Le module passe avant la date parce que les 30 quiz de la banque
// portent tous la même `created_at` : sans lui, l'ordre à l'intérieur
// d'un palier retombait sur l'alphabet et le socle — le parcours
// principal — ne se présentait pas en premier.
function _quizPathOrder() {
  // Un quiz dépublié sort du parcours : il ne compte ni dans les cours
  // à faire, ni dans le déverrouillage des paliers suivants.
  return (state.quizzes || []).filter(q => q.published !== false).sort((a, b) =>
    _quizLevel(a).n - _quizLevel(b).n ||
    _quizModuleRank(a) - _quizModuleRank(b) ||
    String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
    String(a.name || '').localeCompare(String(b.name || '')));
}

// Palier verrouillé tant que le précédent n'est pas réussi. On ne
// verrouille qu'entre niveaux différents : à l'intérieur d'un même
// palier, l'ordre des cours est arbitraire et bloquer serait injuste.
// Un palier dont aucun cours n'a de question reste ouvert, sinon un
// cours vide en amont bloquerait tout le parcours.
function _quizPathState() {
  const ordered = _quizPathOrder();
  const byTier = new Map();
  ordered.forEach(qz => {
    const n = _quizLevel(qz).n;
    if (!byTier.has(n)) byTier.set(n, []);
    byTier.get(n).push(qz);
  });

  const tiers = [...byTier.keys()].sort((a, b) => a - b);
  const locked = new Set();
  let blocked = false;
  tiers.forEach(n => {
    const list = byTier.get(n);
    if (blocked) list.forEach(qz => locked.add(qz.id));
    // Le palier suivant s'ouvre quand tout ce qui est jouable ici
    // est réussi.
    const playable = list.filter(qz => (qz.questions || []).length);
    if (!blocked && playable.length && !playable.every(qz => _quizPassed(qz))) blocked = true;
  });

  // Le « cours du jour » : le premier ouvert et non réussi.
  const current = ordered.find(qz =>
    !locked.has(qz.id) && (qz.questions || []).length && !_quizPassed(qz)) || null;

  return { ordered, tiers, byTier, locked, currentId: current?.id || null };
}

// XP total : la somme des cours réussis. On ne cumule pas par
// tentative, sinon repasser un quiz déjà acquis ferait monter le
// score sans rien apprendre.
// La progression enregistrée de la personne, telle que le serveur l'a
// figée à chaque tentative (data/quiz_progress.json).
function _quizProgressEntry(user) {
  const me = user || currentUser?.name || 'Unknown';
  return (state.quizProgress || []).find(e => e && e.user === me) || null;
}

// XP total. On lit d'abord le total enregistré : il est figé au barème
// du jour de chaque réussite, donc changer le niveau d'un cours ne
// réécrit pas rétroactivement le score de tout le monde. Le calcul
// local ne sert que de repli, le temps que le serveur réponde.
function _quizXpTotal() {
  const saved = _quizProgressEntry();
  if (saved && Number.isFinite(Number(saved.xp_total))) return Number(saved.xp_total);
  return _quizPathOrder().reduce((s, qz) => s + (_quizPassed(qz) ? _quizXp(qz) : 0), 0);
}

// Niveau de l'apprenant : un palier tous les 100 XP. Simple à
// comprendre de tête, ce qui est tout l'intérêt.
const QZ_XP_PER_LEVEL = 100;
function _quizUserLevel() {
  const xp = _quizXpTotal();
  const level = Math.floor(xp / QZ_XP_PER_LEVEL) + 1;
  const into = xp % QZ_XP_PER_LEVEL;
  return { xp, level, into, need: QZ_XP_PER_LEVEL - into, pct: Math.round(into / QZ_XP_PER_LEVEL * 100) };
}

// Record de série. Celui-là ne peut qu'être lu : une série cassée ne
// laisse aucune trace dans l'historique des tentatives.
function _quizStreakBest() {
  return Number(_quizProgressEntry()?.streak_best) || 0;
}

// Série de jours consécutifs avec au moins une tentative, en partant
// d'aujourd'hui. Une tentative hier mais rien aujourd'hui garde la
// série vivante : la casser avant la fin de la journée serait faux.
function _quizStreak() {
  const me = currentUser?.name || 'Unknown';
  // La série enregistrée fait foi : c'est elle qui a suivi les jours
  // au fil de l'eau. Mais elle ne « périme » pas toute seule dans le
  // fichier — si la dernière activité est plus vieille qu'hier, la
  // série est morte même si le fichier affiche encore son compte.
  const saved = _quizProgressEntry(me);
  if (saved && saved.last_activity) {
    const at = k => Date.parse(`${k}T12:00:00Z`);
    const todayKey = new Date().toISOString().slice(0, 10);
    const gap = Math.round((at(todayKey) - at(saved.last_activity)) / 864e5);
    return gap <= 1 ? Number(saved.streak_current) || 0 : 0;
  }

  const days = new Set((state.quizResults || [])
    .filter(r => r.user === me && r.created_at)
    .map(r => String(r.created_at).slice(0, 10)));
  if (!days.size) return 0;

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const key = d => new Date(d).toISOString().slice(0, 10);
  const cursor = new Date(today);
  if (!days.has(key(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(key(cursor))) return 0;
  }
  let n = 0;
  while (days.has(key(cursor))) { n++; cursor.setDate(cursor.getDate() - 1); }
  return n;
}

function ackQuizAwareness() {
  _quizAwarenessAcked = true;
  renderQuizPlay();
}

function switchQuizTab(tab) {
  _quizActiveTab = tab;
  document.querySelectorAll('[data-quiz-tab]').forEach(el => el.classList.toggle('active', el.dataset.quizTab === tab));
  document.querySelectorAll('.quiz-tab-content').forEach(el => el.style.display = 'none');
  const el = document.getElementById(`quiz-tab-${tab}`);
  if (el) el.style.display = '';
  // La recherche ne filtre que la liste des quiz : l'afficher au-dessus
  // des résultats promettrait un filtrage qui n'existe pas.
  const search = document.querySelector('#page-quiz .qz-search');
  if (search) search.style.display = tab === 'play' ? '' : 'none';
  renderQuiz();
}

function renderQuiz() {
  if (_quizActiveTab === 'play') renderQuizPlay();
  if (_quizActiveTab === 'history') renderQuizHistory();
}

// - Take Quiz -
function _closeQuizFullscreen() {
  document.getElementById('quiz-fullscreen').style.display = 'none';
}

function _openQuizFullscreen(html) {
  document.getElementById('quiz-fullscreen-content').innerHTML = html;
  document.getElementById('quiz-fullscreen').style.display = 'block';
}

// Icônes du lecteur. Regroupées ici pour que les vues restent
// lisibles et que le jeu d'icônes soit cohérent d'un écran à l'autre.
const QZ_ICO = {
  check: '<svg class="ion" width="18" height="18" aria-hidden="true" viewBox="0 0 512 512"><path d="M416 128 192 384l-96-96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>',
  cross: '<svg class="ion" width="18" height="18" aria-hidden="true" viewBox="0 0 512 512"><path d="m289.94 256 95-95A24 24 0 0 0 351 127l-95 95-95-95a24 24 0 0 0-34 34l95 95-95 95a24 24 0 1 0 34 34l95-95 95 95a24 24 0 0 0 34-34Z"/></svg>',
  clock: '<svg class="ion" width="15" height="15" aria-hidden="true" viewBox="0 0 512 512"><path d="M256 48C141.13 48 48 141.13 48 256s93.13 208 208 208 208-93.13 208-208S370.87 48 256 48m96 240h-96a16 16 0 0 1-16-16V128a16 16 0 0 1 32 0v128h80a16 16 0 0 1 0 32"/></svg>',
  book: '<svg class="ion" width="22" height="22" aria-hidden="true" viewBox="0 0 512 512"><path d="M368 32H144a64.07 64.07 0 0 0-64 64v320a64.07 64.07 0 0 0 64 64h224a64.07 64.07 0 0 0 64-64V96a64.07 64.07 0 0 0-64-64M256 304h-80a16 16 0 0 1 0-32h80a16 16 0 0 1 0 32m80-80H176a16 16 0 0 1 0-32h160a16 16 0 0 1 0 32m0-80H176a16 16 0 0 1 0-32h160a16 16 0 0 1 0 32"/></svg>',
  play: '<svg class="ion" width="17" height="17" aria-hidden="true" viewBox="0 0 512 512"><path d="M133 440a35.37 35.37 0 0 1-17.5-4.67c-12-6.8-19.46-20-19.46-34.33V111c0-14.37 7.46-27.53 19.46-34.33a35.13 35.13 0 0 1 35.77.45l247.85 148.36a36 36 0 0 1 0 61l-247.89 148.4A35.5 35.5 0 0 1 133 440"/></svg>',
  // Jeu d'icônes du parcours. Elles portent l'état d'un cours à elles
  // seules (cadenas, étoile, coche), donc sans lire le texte.
  lock:  '<svg class="ion" width="26" height="26" aria-hidden="true" viewBox="0 0 512 512"><path d="M368 192h-16v-80a96 96 0 1 0-192 0v80h-16a64.07 64.07 0 0 0-64 64v176a64.07 64.07 0 0 0 64 64h224a64.07 64.07 0 0 0 64-64V256a64.07 64.07 0 0 0-64-64m-48 0H192v-80a64 64 0 1 1 128 0Z"/></svg>',
  star:  '<svg class="ion" width="26" height="26" aria-hidden="true" viewBox="0 0 512 512"><path d="M394 480a16 16 0 0 1-9.39-3L256 383.76 127.39 477a16 16 0 0 1-24.55-18.08L153 310.35 23 221.2a16 16 0 0 1 9-29.2h160.38l48.4-148.95a16 16 0 0 1 30.44 0l48.4 149H480a16 16 0 0 1 9.05 29.2L359 310.35l50.13 148.53A16 16 0 0 1 394 480"/></svg>',
  star14:'<svg class="ion" width="14" height="14" aria-hidden="true" viewBox="0 0 512 512"><path d="M394 480a16 16 0 0 1-9.39-3L256 383.76 127.39 477a16 16 0 0 1-24.55-18.08L153 310.35 23 221.2a16 16 0 0 1 9-29.2h160.38l48.4-148.95a16 16 0 0 1 30.44 0l48.4 149H480a16 16 0 0 1 9.05 29.2L359 310.35l50.13 148.53A16 16 0 0 1 394 480"/></svg>',
  done:  '<svg class="ion" width="30" height="30" aria-hidden="true" viewBox="0 0 512 512"><path d="M416 128 192 384l-96-96" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="32"/></svg>',
  fire:  '<svg class="ion" width="19" height="19" aria-hidden="true" viewBox="0 0 512 512"><path d="M394.23 197.56a300.4 300.4 0 0 0-53.37-90C301.2 61.65 249.05 32 208 32a16 16 0 0 0-15.48 20c13.87 53-14.88 97.07-45.31 143.72C122 234.36 96 274.27 96 320c0 88.22 71.78 160 160 160s160-71.78 160-160c0-43.3-7.32-84.49-21.77-122.44m-105.9 221.13C278 429.69 265.05 432 256 432s-22-2.31-32.33-13.31S208 390.24 208 368c0-25.14 8.82-44.28 17.34-62.78 4.95-10.74 10-21.67 13-33.37a8 8 0 0 1 12.49-4.51A126.5 126.5 0 0 1 275 292c18.17 24 29 52.42 29 76 0 22.24-5.42 39.77-15.67 50.69"/></svg>',
  gem:   '<svg class="ion" width="19" height="19" aria-hidden="true" viewBox="0 0 512 512"><path d="M121.72 32a4 4 0 0 0-3.72 5.56l2.3 5.43 40.7 94.9a4 4 0 0 0 6.88.82L243 38.4a4 4 0 0 0-3.2-6.4ZM419.93 58.06l-41.28 96.37a4 4 0 0 0 3.68 5.57h101a4 4 0 0 0 3.4-6.11L427 57.53a4 4 0 0 0-7.07.53M85 57.57l-59.71 96.32a4 4 0 0 0 3.4 6.11h101a4 4 0 0 0 3.67-5.58L92 58.1a4 4 0 0 0-7-.53M393.27 32H267.82a1.94 1.94 0 0 0-1.56 3.11l79.92 106.46a1.94 1.94 0 0 0 3.34-.4L391.6 43l3.4-8.34a1.92 1.92 0 0 0-1.7-2.66ZM239 448l-89.43-253.49A3.78 3.78 0 0 0 146 192H25.7a3.72 3.72 0 0 0-2.95 6l216 279.81a5.06 5.06 0 0 0 6.39 1.37 5 5 0 0 0 2.39-6.08ZM486.3 192H366a3.75 3.75 0 0 0-3.54 2.51l-98.2 278.16a5.21 5.21 0 0 0 2.42 6.31 5.22 5.22 0 0 0 6.61-1.39L489.25 198a3.72 3.72 0 0 0-2.95-6M259.2 78.93l56 74.67a4 4 0 0 1-3.2 6.4H200a4 4 0 0 1-3.2-6.4l56-74.67a4 4 0 0 1 6.4 0m-7 310.31-67.7-191.91a4 4 0 0 1 3.77-5.33h135.46a4 4 0 0 1 3.77 5.33l-67.73 191.91a4 4 0 0 1-7.54 0Z"/></svg>',
  crown: '<svg class="ion" width="24" height="24" aria-hidden="true" viewBox="0 0 512 512"><path d="M464 80h-60.1a4 4 0 0 1-4-4V63.92a32 32 0 0 0-32-31.92l-223.79.26a32 32 0 0 0-31.94 31.93V76a4 4 0 0 1-4 4H48a16 16 0 0 0-16 16v16c0 54.53 30 112.45 76.52 125.35a7.82 7.82 0 0 1 5.55 5.9c5.77 26.89 23.52 52.5 51.41 73.61 20.91 15.83 45.85 27.5 68.27 32.48a8 8 0 0 1 6.25 7.8V444a4 4 0 0 1-4 4h-59.55c-8.61 0-16 6.62-16.43 15.23A16 16 0 0 0 176 480h159.55c8.61 0 16-6.62 16.43-15.23A16 16 0 0 0 336 448h-60a4 4 0 0 1-4-4v-86.86a8 8 0 0 1 6.25-7.8c22.42-5 47.36-16.65 68.27-32.48 27.89-21.11 45.64-46.72 51.41-73.61a7.82 7.82 0 0 1 5.55-5.9C450 224.45 480 166.53 480 112V96a16 16 0 0 0-16-16M112 198.22a4 4 0 0 1-6 3.45c-10.26-6.11-17.75-15.37-22.14-21.89-11.91-17.69-19-40.67-19.79-63.63a4 4 0 0 1 4-4.15h40a4 4 0 0 1 4 4c-.02 27.45-.07 58.87-.07 82.22m316.13-18.44c-4.39 6.52-11.87 15.78-22.13 21.89a4 4 0 0 1-6-3.46c0-26.51 0-56.63-.05-82.21a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4.15c-.79 22.96-7.9 45.94-19.81 63.63Z"/></svg>',
  shield:'<svg class="ion" width="19" height="19" aria-hidden="true" viewBox="0 0 512 512"><path d="M479.07 111.35a16 16 0 0 0-13.15-14.75C379.89 81.18 343.69 69.12 266 34.16c-7.76-2.89-12.57-2.84-20 0-77.69 35-113.89 47-199.92 62.44a16 16 0 0 0-13.15 14.75c-3.85 61.1 4.34 118 24.36 169.15a348.9 348.9 0 0 0 71.43 112.41c44.67 47.43 94.2 75.12 119.74 85.6a20 20 0 0 0 15.11 0c27-10.92 74.69-37.82 119.71-85.62a348.9 348.9 0 0 0 71.43-112.39c20.02-51.14 28.21-108.05 24.36-169.15"/></svg>',
};

// ── Géométrie du serpentin ───────────────────────────────────
// Tous les ronds vivent dans une même voie à gauche du texte ; c'est
// leur décalage *à l'intérieur* de cette voie qui fait onduler le
// tracé. Faire passer les ronds d'un bord à l'autre du parcours
// obligerait les courbes à traverser le texte, ce qui le barre.
// Ces valeurs doivent rester d'accord avec le CSS (`--g-lane`,
// `.g-orb`), sinon la courbe ne tombe pas sur le centre des ronds.
const GX_LANE = 132, GX_ORB = 60;
const GX_ROW = 98; // hauteur d'une rangée : pas du tracé vertical
// Les positions du cycle, en centre de rond. L'amplitude reste faible
// et sans retour en arrière : le tracé glisse d'un bord à l'autre en
// quatre pas au lieu de faire des S serrés, qui donnaient au chemin
// l'allure d'un ressort plutôt que d'une pente.
const GX_SEATS = [42, 62, 82, 62];

function _gxCenter(step) { return GX_SEATS[step % GX_SEATS.length]; }

// La liaison, en deux segments qui se rejoignent aux frontières de
// rangée : `lead` monte du rond vers le haut de la rangée (où
// l'attend le segment du maillon précédent), `tail` descend du rond
// vers le bas. Découper ainsi est ce qui permet au tracé de rester
// continu alors que les rangées n'ont pas la même hauteur.
// Le viewBox est étiré verticalement par le CSS ; on raisonne donc
// en unités de 0 (haut de rangée) à 100 (bas), le rond étant à 50.
// `hasLead` / `hasTail` disent si le maillon a un voisin *dans le même
// palier*. Un chapitre est une unité : relier son dernier cours au
// premier du chapitre suivant ferait passer le tracé derrière le titre
// de palier et suggérerait une continuité qui n'existe pas — chaque
// palier se termine, puis un autre commence.
function _quizLinkSvg(step, nextStep, hasLead, hasTail) {
  const x = _gxCenter(step);
  const xNext = _gxCenter(nextStep);
  // Les deux demi-segments se rejoignent sur la frontière de rangée, et
  // doivent donc y arriver à la même abscisse. Le `tail` de la rangée
  // précédente s'est déjà déplacé jusqu'ici : il finit à l'aplomb de
  // *ce* rond, pas de celui d'avant. Le `lead` repart donc de `x`, et
  // toute l'inflexion se joue dans le `tail`. Faire partir le `lead` de
  // l'abscisse précédente rejouait le décalage une seconde fois : les
  // deux moitiés ne se touchaient plus et le tracé apparaissait coupé.
  const lead = `M ${x} 0 L ${x} 50`;
  const tail = `M ${x} 50 C ${x} 84, ${xNext} 66, ${xNext} 100`;
  return `<svg class="g-link" viewBox="0 0 ${GX_LANE} 100"
               preserveAspectRatio="none" aria-hidden="true">
      ${hasLead ? `<path class="lead" d="${lead}"/>` : ''}
      ${hasTail ? `<path class="tail" d="${tail}"/>` : ''}
    </svg>`;
}

// Bandeau de statut. Ce qu'on y met est ce qui se gagne en jouant
// (série, XP, niveau, cours acquis) et rien d'autre : c'est le
// tableau de bord de la personne, pas celui de la formation.
function _quizGamifyHeader(path) {
  const u = _quizUserLevel();
  const streak = _quizStreak();
  const best = _quizStreakBest();
  const playable = path.ordered.filter(qz => (qz.questions || []).length);
  const done = playable.filter(qz => _quizPassed(qz)).length;

  const stat = (ico, c, cc, v, k) => `
    <div class="g-stat">
      <span class="g-stat-ico" style="background:${cc};color:${c}">${ico}</span>
      <span><span class="g-stat-v">${esc(String(v))}</span><span class="g-stat-k">${esc(k)}</span></span>
    </div>`;

  return `<div class="g-bar">
    ${stat(QZ_ICO.fire,
        streak ? 'var(--g-fire)' : 'var(--g-lock)',
        streak ? 'var(--g-fire-c)' : 'var(--g-lock-c)',
        streak,
        // Le record n'apparaît que s'il dit quelque chose de plus que
        // la série en cours : sinon c'est deux fois le même chiffre.
        best > streak
          ? `day${streak > 1 ? 's' : ''} streak · best ${best}`
          : (streak === 1 ? 'day streak' : 'day streak'))}
    ${stat(QZ_ICO.gem, 'var(--g-blue)', 'var(--g-blue-c)', u.xp, 'XP earned')}
    ${stat(QZ_ICO.shield, 'var(--g-green)', 'var(--g-green-c)', `${done}/${playable.length}`, 'courses passed')}

    <div class="g-stat g-stat-wide">
      <span class="g-stat-ico" style="background:var(--g-gold-c);color:var(--g-gold-sh)">${QZ_ICO.star14}</span>
      <span class="g-stat-grow">
        <span class="g-stat-v">Level ${u.level}</span>
        <span class="g-xpbar"><i style="width:${u.pct}%"></i></span>
        <span class="g-stat-hint">${u.need} XP to level ${u.level + 1}</span>
      </span>
    </div>
  </div>`;
}

// Le parcours : un palier par niveau de difficulté, un maillon par
// cours. Chaque maillon dit trois choses : où j'en suis, ce que ça
// rapporte, et ce qui reste à faire pour l'ouvrir.
// Le tracé serpente à l'intérieur de chaque palier et s'interrompt à
// sa frontière : un chapitre est une unité qui se termine.
function _quizPathHtml(path, shown, filtering) {
  // Anneau de maîtrise : le viewBox doit coller à la boîte CSS de
  // l'anneau (orbe 60px + inset 6px de chaque côté = 72), sinon le
  // cercle est rogné et il n'en reste qu'un arc parasite.
  const RING_BOX = 72, R = 33, C = 2 * Math.PI * R;
  const html = [];
  // Le cycle de positions court sur tout le parcours, pas par palier :
  // sinon le serpentin repartirait du même point à chaque titre.
  let seat = 0;

  path.tiers.forEach(n => {
    const list = path.byTier.get(n);
    // Sous recherche, un palier dont aucun cours ne correspond n'a
    // rien à montrer : son titre seul serait du bruit.
    const kept = list.filter(qz => shown.has(qz.id));
    if (filtering && !kept.length) return;

    const lv = QZ_LEVELS[n - 1];
    const playable = list.filter(qz => (qz.questions || []).length);
    const passed = playable.filter(qz => _quizPassed(qz)).length;

    html.push(`<div class="g-tier" style="--g-tier:${lv.c};--g-tier-c:${lv.cc}">
      <div class="g-tier-n">${n}</div>
      <div style="min-width:0">
        <div class="g-tier-t">${esc(lv.label)}</div>
        <div class="g-tier-d">${playable.length
          ? `${passed}/${playable.length} courses passed · ${lv.xp} XP per course`
          : 'No playable course at this tier'}</div>
      </div>
      <div class="g-tier-stars" aria-hidden="true">
        ${QZ_LEVELS.map(l =>
          QZ_ICO.star14.replace('class="ion', `class="ion${l.n <= n ? ' on' : ''}`)).join('')}
      </div>
    </div>`);

    // Le cycle de positions redémarre à chaque palier : le tracé d'un
    // chapitre est indépendant de celui du précédent, il doit donc
    // toujours partir du même bord.
    seat = 0;
    const tierList = filtering ? kept : list;
    tierList.forEach((qz, idxInTier) => {
      const lvq = _quizLevel(qz);
      const qCount = (qz.questions || []).length;
      const threshold = _quizThreshold(qz);
      const best = _quizBest(qz);
      const passedQz = _quizPassed(qz);
      const locked = path.locked.has(qz.id);
      const attemptsLeft = _quizAttemptsLeft(qz);
      const exhausted = attemptsLeft !== null && attemptsLeft <= 0;
      const isCurrent = qz.id === path.currentId;
      const xp = _quizXp(qz);

      // Un rond ne peut être cliqué que si le cours est réellement
      // jouable : verrouillé, vide ou épuisé, il ne promet rien.
      const playableNow = qCount && !locked && !exhausted;

      // L'anneau montre la progression vers le seuil, pas le score
      // brut : à 55 % pour un seuil de 60, on veut voir qu'il ne
      // manque presque rien.
      const ringPct = best === null ? 0 : Math.min(100, Math.round(best / threshold * 100));

      const orbIco = locked ? QZ_ICO.lock : passedQz ? QZ_ICO.done : QZ_ICO.star;
      const orbC = locked ? 'var(--m3-surf-2)' : passedQz ? 'var(--g-green)' : lvq.c;

      // Le cours bloquant, nommé : « verrouillé » sans dire par quoi
      // est une impasse pour la personne.
      const blocker = locked
        ? path.ordered.find(o => _quizLevel(o).n < lvq.n
            && (o.questions || []).length && !_quizPassed(o))
        : null;

      const cta = locked
        ? `<div class="g-lockmsg">${QZ_ICO.lock}${blocker
            ? `Pass “${esc(blocker.name)}” to unlock`
            : 'Complete the previous tier to unlock'}</div>`
        : `<div class="g-node-cta">
             <button class="g-btn" style="--g-c:${orbC}"
                     ${playableNow ? '' : 'disabled'} onclick="selectQuiz('${qz.id}')">
               ${playableNow
                 ? `${QZ_ICO.play}${passedQz ? 'Retake' : best !== null ? 'Try again' : 'Start'}`
                 : (exhausted ? 'No attempts left' : 'No question')}
             </button>
           </div>`;

      // Position du rond dans sa voie. Le décalage suit un cycle de
      // quatre positions (proche, milieu, loin, milieu) : c'est ce qui
      // donne une ondulation plutôt qu'un zigzag brutal.
      const step = seat++ % GX_SEATS.length;
      const nextStep = (step + 1) % GX_SEATS.length;
      // Les liaisons ne franchissent pas les bornes du palier.
      const hasLead = idxInTier > 0;
      const hasTail = idxInTier < tierList.length - 1;

      html.push(`<div class="g-node ${passedQz ? 'done' : ''} ${locked ? 'locked' : ''}"
                      style="--g-x:${_gxCenter(step) - GX_ORB / 2}px">
        ${_quizLinkSvg(step, nextStep, hasLead, hasTail)}
        <div class="g-orb-slot">
          <div class="g-orb-wrap">
            ${best !== null && !locked ? `
              <svg class="g-orb-ring" width="${RING_BOX}" height="${RING_BOX}"
                   viewBox="0 0 ${RING_BOX} ${RING_BOX}" aria-hidden="true">
                <circle class="bg" cx="${RING_BOX / 2}" cy="${RING_BOX / 2}" r="${R}"/>
                <circle class="fg" cx="${RING_BOX / 2}" cy="${RING_BOX / 2}" r="${R}"
                  style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - ringPct / 100)).toFixed(1)}"/>
              </svg>` : ''}
            <button class="g-orb ${locked ? 'locked' : ''} ${isCurrent ? 'current' : ''}"
                    style="--g-c:${orbC}"
                    ${playableNow ? '' : 'disabled'}
                    onclick="selectQuiz('${qz.id}')"
                    aria-label="${esc(qz.name)}${locked ? ' (locked)' : ''}">
              ${isCurrent ? '<span class="g-orb-crown">Up next</span>' : ''}
              ${orbIco}
            </button>
          </div>
        </div>

        <div class="g-node-body">
          <div class="g-node-name">${esc(_quizModuleLabel(qz))}</div>
          ${qz.description ? `<div class="g-node-desc">${esc(qz.description)}</div>` : ''}
          <div class="g-node-chips">
            <span class="g-xp">${QZ_ICO.gem}+${xp} XP</span>
            <span class="qz-chip">${esc(_quizRoundLabel(qz))}</span>
            <span class="qz-chip">${QZ_ICO.clock}${esc(_quizTimerLabel(qz))}</span>
            <span class="qz-chip">Pass mark ${threshold}%</span>
            ${best !== null
              ? `<span class="qz-chip ${passedQz ? 'ok' : ''}">Meilleur ${best}%</span>`
              : ''}
            ${qz.max_attempts && !locked
              ? `<span class="qz-chip ${exhausted ? 'warn' : ''}">${exhausted
                  ? 'No attempts left'
                  : `${attemptsLeft} tentative${attemptsLeft > 1 ? 's' : ''} restante${attemptsLeft > 1 ? 's' : ''}`}</span>`
              : ''}
          </div>
          ${cta}
        </div>
      </div>`);
    });
  });

  // Parcours bouclé : le dire explicitement, sinon la dernière coche
  // verte ressemble à un cours de plus.
  const playableAll = path.ordered.filter(qz => (qz.questions || []).length);
  if (!filtering && playableAll.length && playableAll.every(qz => _quizPassed(qz))) {
    html.push(`<div class="g-crown">
      <div class="g-crown-ico">${QZ_ICO.crown}</div>
      <div>
        <div class="g-crown-t">Path complete · ${_quizXpTotal()} XP</div>
        <div class="g-crown-d">All available courses are completed. Retake one now and then: what is not revised is lost.</div>
      </div>
    </div>`);
  }

  return html.join('');
}

