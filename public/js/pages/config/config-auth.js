// ── CONFIG AUTH ───────────────────────────────────────────────
let configUnlocked = false;

// Override renderPage to intercept protected pages
const _origRenderPage = renderPage;
window.renderPage = function(page) {
  _origRenderPage(page);
  // Mémorise la page réellement affichée. La barre latérale ne fait pas
  // foi : les rubriques ouvertes depuis la Vue d'ensemble n'ont pas
  // d'entrée de menu, et .nav-item.active reste alors sur « Vue
  // d'ensemble ». Sans cette trace, tout ce qui relit la page courante —
  // le sélecteur Global/SN/CI, la présence — y renvoyait l'utilisateur.
  try { if (page) localStorage.setItem('pearl-last-page', page); } catch (_) {}
  // Signale la nouvelle page à la présence. Après _origRenderPage : la
  // classe .active de la barre latérale doit être posée avant la lecture.
  try { notePresencePage(); } catch (_) {}
};

function _renderConfigPage() {
  adminGate('config', () => { configUnlocked = true; renderConfigHub(); });
}

// L'accueil et le cadre des réglages : js/pages/config/settings-shell.js.

// Accents et casse ignorés : « securite » doit trouver « Accès & Sécurité »,
// personne ne tape les accents dans un champ de recherche.
function _cfgFold(s) {
  return String(s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// État vivant d'une rubrique : ce qui, aujourd'hui, demande une
// décision. Un sommaire qui ne dit que des titres oblige à ouvrir les
// dix-huit écrans pour découvrir lequel attendait quelque chose.
//
// Chaque état se calcule sur des données déjà chargées — aucun appel
// réseau n'est ajouté pour peindre le sommaire. Quand la donnée manque,
// on ne renvoie rien plutôt qu'un zéro : une pastille « 0 » se lit comme
// un constat, alors qu'on n'a simplement pas regardé.
function _cfgEtat(page) {
  const cfg = state.config || {};

  if (page === 'equipe') return typeof eqHubEtat === 'function' ? eqHubEtat() : null;

  if (page === 'rapports') {
    // L'état de la carte est celui de la Diffusion, seule partie de
    // Rapports qui puisse être en panne. Elle se règle ailleurs (mlState)
    // et n'est pas dans la config : on ne prétend pas savoir si elle est
    // prête tant que la page n'a pas été ouverte dans la session.
    // Un envoi programmé en échec prime sur tout : c'est un rapport qui
    // n'est pas parti. La santé est chargée au démarrage pour un admin.
    // `go` : la carte mène alors droit à l'onglet Diffusion.
    const echecs = (typeof mlState !== 'undefined' && mlState.health && mlState.health.failed) || [];
    if (echecs.length) return { t: 'bad', go: 'mailing',
      txt: `${echecs.length} envoi${echecs.length > 1 ? 's' : ''} en échec` };
    const sante = typeof mlState !== 'undefined' && mlState.health;
    if (sante && typeof sante.smtp_ready === 'boolean')
      return sante.smtp_ready ? { t: 'ok', txt: 'diffusion prête' } : { t: 'bad', go: 'mailing', txt: 'diffusion à compléter' };
    const st = (typeof mlState !== 'undefined' && mlState.smtp) || null;
    if (!st || !Object.keys(st).length) return null;
    const pret = !!(st.host && st.port && st.user && st.has_pass);
    return pret ? { t: 'ok', txt: 'diffusion prête' } : { t: 'bad', go: 'mailing', txt: 'diffusion à compléter' };
  }

  if (page === 'cfg-vues') {
    const prof = Object.keys(cfg.nav_profiles || {}).length;
    const res  = Object.keys(cfg.nav_reserved || {}).length;
    if (!prof && !res) return null;
    const bits = [];
    if (prof) bits.push(`${prof} profil${prof > 1 ? 's' : ''}`);
    if (res)  bits.push(`${res} réservée${res > 1 ? 's' : ''}`);
    return { t: '', txt: bits.join(' · ') };
  }

  if (page === 'shift-approvals') {
    const n = (state.shiftRequests || []).filter(r => r.status === 'pending').length;
    return n ? { t: 'warn', txt: `${n} en attente` } : { t: 'ok', txt: 'à jour' };
  }
  if (page === 'ai' && typeof aiUI !== 'undefined' && aiUI.conf) {
    const d = (aiUI.kb?.docs || []).length;
    return aiUI.conf.has_key ? { t: 'ok', txt: d ? `connecté · ${d} doc${d > 1 ? 's' : ''}` : 'connecté' } : { t: 'warn', txt: 'non connecté' };
  }
  if (page === 'cfg-general') {
    const n = (cfg.fo_list || []).length;
    const d = (cfg.domains || []).length;
    const tk = typeof pearlModuleOn !== 'function' || pearlModuleOn('tickets');
    if (!tk) return n ? { t: '', txt: `${n} personne${n > 1 ? 's' : ''}` } : null;
    const parts = [n && `${n} personne${n > 1 ? 's' : ''}`, d && `${d} domaine${d > 1 ? 's' : ''}`].filter(Boolean);
    return parts.length ? { t: '', txt: parts.join(' · ') } : null;
  }

  return null;
}

// Chaque rubrique partage le verrou admin, mais n'a pas son propre
// écran de connexion : sans session on renvoie vers la page
// Configuration, qui porte le formulaire.
async function _renderCfgSubPage(page) {
  const ok = await AdminSession.check();
  if (!ok) { window.renderPage('config'); return; }

  // renderConfig() remplit domaines, équipe, SLA, BO et rota d'un coup :
  // ces rubriques partagent la même passe de rendu.
  if (page === 'cfg-general' || page === 'cfg-sla' || page === 'cfg-rota') renderConfig();
  if (page === 'cfg-general' && typeof renderSitesAdmin === 'function') { _sitesDraft = null; renderSitesAdmin(); }
  if (page === 'cfg-general' && typeof renderOrgAdmin === 'function') renderOrgAdmin();
  if (page === 'cfg-goals')    renderGoalsConfig();
  if (page === 'cfg-vues')     renderNavProfiles();
  if (page === 'cfg-glossary') renderGlossaryConfig();
  if (page === 'cfg-quiz')     renderQuizManage();
  if (page === 'cfg-security') { renderConfig(); renderAbsenceAllowList(); renderFoAccess(); renderTeamAccess(); }
  if (page === 'cfg-annonces') { renderAnnoncesAdmin(); renderReglesRappels(); }
  if (page === 'cfg-sessions') startSessionsAdmin();
  if (page === 'cfg-ia' && typeof renderAiAgents === 'function') renderAiAgents();
  // cfg-perf, cfg-myteam, cfg-objectifs, cfg-o2o, cfg-assign et
  // cfg-training n'arrivent plus ici : page-dispatch.js les renvoie vers
  // les onglets de la page Équipe (voir eqLegacyRedirect).
}

