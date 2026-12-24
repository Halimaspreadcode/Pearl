// ══════════════════════════════════════════════════════════════
// PROFIL DE L'ORGANISATION ET RECETTES DE MODULES
//
// Claude comprend la description, des règles décident du réglage.
//
//   · cleanProfile : le profil rendu par Claude, ramené à des valeurs
//     fermées (rythme de travail, effectif, pays…) avec une confiance :
//     « stated » (dit), « inferred » (déduit) ou « unknown ».
//   · profileFromText : le même profil, en moins fin, par mots-clés. Il
//     sert quand Claude n'est pas disponible : l'espace reste adapté.
//   · recipesFrom : à partir du profil, comment régler l'intérieur des
//     modules Absences et Planning, et pourquoi (« because »). Fonction
//     pure : même profil, même résultat, d'où des tests simples.
//   · applyRecipes : écrit ces réglages dans la configuration de l'espace.
// ══════════════════════════════════════════════════════════════

const RHYTHMS = ['office', 'shifts', '7d', '24_7', 'on_call', 'unknown'];
const CONFIDENCES = ['stated', 'inferred', 'unknown'];
const TRAINING = ['onboarding', 'regulatory', 'skills', 'none', 'unknown'];
const COUNTRIES = ['FR', 'BE', 'CH', 'LU', 'CA', 'SN', 'CI', 'MA', 'TN', 'CM', 'GB', 'US', 'DE', 'ES', 'IT'];
const SECTORS = ['bakery', 'restaurant', 'retail', 'contact_center', 'field_service', 'health', 'logistics', 'hospitality',
  'construction', 'cleaning', 'security', 'office', 'education', 'other'];

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const conf = c => (CONFIDENCES.includes(c) ? c : 'inferred');
const sig = (value, confidence) => ({ value, confidence: value == null ? 'unknown' : conf(confidence) });

// ── Profil rendu par Claude ──
function profileSchema() {
  const c = { type: 'string', enum: CONFIDENCES };
  const field = (value, description) => ({ type: 'object', additionalProperties: false, required: ['value', 'confidence'], description,
    properties: { value, confidence: c } });
  const nul = t => ({ anyOf: [t, { type: 'null' }] });
  return {
    type: 'object', additionalProperties: false,
    required: ['sector', 'headcount', 'country', 'rhythm', 'inbound_requests', 'training_need', 'seasonal', 'tools', 'pains'],
    properties: {
      sector: field({ type: 'string', enum: SECTORS }, 'Secteur le plus proche.'),
      headcount: field(nul({ type: 'integer' }), 'Nombre de personnes dans l’équipe, ou null.'),
      country: field(nul({ type: 'string', enum: COUNTRIES }), 'Pays principal (ville, devise, langue), ou null.'),
      rhythm: field({ type: 'string', enum: RHYTHMS }, 'office = horaires de bureau en semaine ; shifts = postes ou équipes successives en semaine (2×8, 3×8) ; 7d = ouvert 7 j/7 ou le week-end ; 24_7 = continu jour et nuit ; on_call = astreintes ; unknown sinon.'),
      inbound_requests: field(nul({ type: 'boolean' }), 'Le client traite-t-il des demandes, réclamations, interventions ?'),
      training_need: field({ type: 'string', enum: TRAINING }, 'Besoin de formation : nouveaux arrivants, réglementaire, compétences, aucun, inconnu.'),
      seasonal: field(nul({ type: 'boolean' }), 'Activité saisonnière ou renforts saisonniers ?'),
      tools: { type: 'array', items: { type: 'string' }, description: 'Outils cités (caisse, Excel, paie…), 0 à 5.' },
      pains: { type: 'array', items: { type: 'string' }, description: 'Difficultés citées, en quelques mots chacune, 0 à 4.' },
    },
  };
}

// Libellés propres au métier : Claude choisit les mots, les règles
// gardent la structure.
function labelsSchema() {
  return {
    type: 'object', additionalProperties: false, required: ['shifts', 'absence_types'],
    properties: {
      shifts: { type: 'array', description: 'Seulement si le planning sert : 1 à 4 créneaux du métier, avec horaires (HH:MM). Liste vide sinon.',
        items: { type: 'object', additionalProperties: false, required: ['name', 'start', 'end'],
          properties: { name: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' } } } },
      absence_types: { type: 'array', items: { type: 'string' }, description: 'Types d’absence propres au métier en plus des types courants (ex. « Récupération », « Congé saisonnier »), 0 à 3.' },
    },
  };
}

function cleanProfile(raw, source = 'ai') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const v = (k) => (r[k] && typeof r[k] === 'object' ? r[k] : {});
  const hc = Number(v('headcount').value);
  const bool = x => (x === true || x === false ? x : null);
  return {
    sector: sig(SECTORS.includes(v('sector').value) ? v('sector').value : null, v('sector').confidence),
    headcount: sig(Number.isInteger(hc) && hc > 0 && hc < 1000000 ? hc : null, v('headcount').confidence),
    country: sig(COUNTRIES.includes(v('country').value) ? v('country').value : null, v('country').confidence),
    rhythm: sig(RHYTHMS.includes(v('rhythm').value) && v('rhythm').value !== 'unknown' ? v('rhythm').value : null, v('rhythm').confidence),
    inbound_requests: sig(bool(v('inbound_requests').value), v('inbound_requests').confidence),
    training_need: sig(TRAINING.includes(v('training_need').value) && v('training_need').value !== 'unknown' ? v('training_need').value : null, v('training_need').confidence),
    seasonal: sig(bool(v('seasonal').value), v('seasonal').confidence),
    tools: (Array.isArray(r.tools) ? r.tools : []).map(x => str(x, 40)).filter(Boolean).slice(0, 5),
    pains: (Array.isArray(r.pains) ? r.pains : []).map(x => str(x, 80)).filter(Boolean).slice(0, 4),
    source: source === 'keywords' ? 'keywords' : 'ai',
  };
}

function cleanLabels(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const shifts = (Array.isArray(r.shifts) ? r.shifts : []).map(s => ({ name: str(s && s.name, 30), start: hhmm(s && s.start), end: hhmm(s && s.end) }))
    .filter(s => s.name && s.start && s.end && s.start !== s.end).slice(0, 4);
  const absence_types = [...new Set((Array.isArray(r.absence_types) ? r.absence_types : []).map(x => str(x, 30)).filter(x => x.length >= 3))].slice(0, 3);
  return { shifts, absence_types };
}
function hhmm(v) {
  const m = /^(\d{1,2})[:hH](\d{2})?$/.exec(String(v || '').trim());
  if (!m) return '';
  const h = Number(m[1]), mi = Number(m[2] || 0);
  return h < 24 && mi < 60 ? `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` : '';
}

// ── Profil par mots-clés (sans Claude) ──
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const SECTOR_WORDS = [
  ['bakery', /boulang|patisser|viennoiser|bakery/],
  ['restaurant', /restaura|brasserie|cuisine|traiteur|\bbar\b|cafe |snack|fast.?food/],
  ['contact_center', /centre (de )?contact|centre d.appels|call.?cent|plateau|teleconseil|relation client/],
  ['field_service', /maintenance|intervention|technicien|depannage|installat|sav\b/],
  ['health', /clinique|ehpad|hopital|soins|infirmi|cabinet medical|pharmac|aide a domicile/],
  ['logistics', /entrepot|logisti|livraison|transport|preparat(eur|ion) de commandes|chauffeur/],
  ['hospitality', /hotel|hebergement|camping|reception/],
  ['construction', /chantier|btp|batiment|maconn|plomb|electricien|renovation/],
  ['cleaning', /nettoyage|proprete|menage/],
  ['security', /securite|gardiennage|agents? de surete|vigile/],
  ['education', /ecole|creche|formation continue|centre de formation|enseign/],
  ['retail', /boutique|magasin|commerce|point de vente|agence|enseigne|supermarche|retail/],
  ['office', /cabinet|agence (web|de communication)|bureau d.etudes|conseil|startup|saas|comptab/],
];
const COUNTRY_WORDS = [
  ['SN', /senegal|dakar|thies|saint.louis/], ['CI', /cote d.ivoire|abidjan|yamoussoukro/], ['MA', /maroc|casablanca|rabat|marrakech/],
  ['TN', /tunisie|tunis\b|sfax/], ['CM', /cameroun|douala|yaounde/], ['BE', /belgique|bruxelles|liege|namur/],
  ['CH', /suisse|geneve|lausanne|zurich/], ['LU', /luxembourg/], ['CA', /canada|quebec|montreal/],
  ['FR', /france|paris|lyon|marseille|toulouse|bordeaux|lille|nantes|villeurbanne|strasbourg|rennes|nice/],
];

function profileFromText(text) {
  const t = fold(text);
  const out = {};
  const put = (k, value, confidence) => { out[k] = { value, confidence }; };
  const sector = SECTOR_WORDS.find(([, re]) => re.test(t));
  put('sector', sector ? sector[0] : 'other', sector ? 'inferred' : 'unknown');
  const hc = /(\d{1,5})\s*(?:employes|salaries|personnes|collaborateurs|agents|membres|vendeurs|techniciens|conseillers|people|employees|staff)/.exec(t);
  put('headcount', hc ? Number(hc[1]) : null, 'stated');
  const country = COUNTRY_WORDS.find(([, re]) => re.test(t));
  put('country', country ? country[0] : null, 'inferred');
  let rhythm = null, rc = 'stated';
  if (/24 ?h ?\/ ?24|24 ?\/ ?7|\bh24\b|jour et nuit|en continu/.test(t)) rhythm = '24_7';
  else if (/astreinte|on.call/.test(t)) rhythm = 'on_call';
  else if (/7 ?j ?\/ ?7|7 jours sur 7|week.?end|dimanche|samedi/.test(t)) rhythm = '7d';
  else if (/[23] ?x ?8|equipes? (du )?(matin|soir|nuit)|postes? (du )?(matin|soir|nuit)|roulement|rotation|shifts?\b|par postes/.test(t)) rhythm = 'shifts';
  else if (/horaires de bureau|du lundi au vendredi|9 ?h ?- ?1[78] ?h|en semaine/.test(t)) rhythm = 'office';
  else if (sector && ['bakery', 'restaurant', 'hospitality', 'retail'].includes(sector[0])) { rhythm = '7d'; rc = 'inferred'; }
  else if (sector && ['health', 'security'].includes(sector[0])) { rhythm = '24_7'; rc = 'inferred'; }
  else if (sector && ['office'].includes(sector[0])) { rhythm = 'office'; rc = 'inferred'; }
  put('rhythm', rhythm, rc);
  put('inbound_requests', /reclamation|intervention|ticket|demandes? (de |des )?clients?|incident|sav\b|depannage/.test(t) ? true : null, 'inferred');
  let tn = null;
  if (/nouveaux? (arrivants|salaries|embauches)|integration|onboarding|turn.?over|recrut/.test(t)) tn = 'onboarding';
  else if (/reglementaire|haccp|habilitation|certification|obligatoire/.test(t)) tn = 'regulatory';
  else if (/formation|competence|monter en/.test(t)) tn = 'skills';
  put('training_need', tn, 'inferred');
  put('seasonal', /saison|ete charge|haute saison|renforts?|seasonal|extras?\b/.test(t) ? true : null, 'stated');
  const tools = [];
  if (/caisse/.test(t)) tools.push('caisse');
  if (/excel|tableur|google sheet/.test(t)) tools.push('Excel');
  if (/\bpaie\b/.test(t)) tools.push('paie');
  out.tools = tools;
  out.pains = [];
  return cleanProfile(out, 'keywords');
}

// ── Recettes ──
// Créneaux de départ par rythme, ajustés pour quelques métiers.
const SHIFTS = {
  office: [['Journée', '09:00', '17:00']],
  shifts: [['Matin', '06:00', '14:00'], ['Après-midi', '14:00', '22:00']],
  '7d': [['Ouverture', '07:00', '14:00'], ['Fermeture', '14:00', '21:00']],
  '24_7': [['Matin', '06:00', '14:00'], ['Après-midi', '14:00', '22:00'], ['Nuit', '22:00', '06:00']],
  on_call: [['Journée', '08:00', '17:00'], ['Astreinte', '17:00', '08:00']],
};
const SECTOR_SHIFTS = {
  bakery: [['Ouverture', '05:30', '13:00'], ['Après-midi', '13:00', '20:00']],
  restaurant: [['Midi', '10:00', '15:00'], ['Soir', '18:00', '23:00']],
  retail: [['Matin', '09:00', '14:30'], ['Après-midi', '14:30', '20:00']],
  hospitality: [['Matin', '07:00', '15:00'], ['Soir', '15:00', '23:00'], ['Nuit', '23:00', '07:00']],
};
const RHYTHM_TXT = { office: 'horaires de bureau', shifts: 'travail par postes', '7d': 'ouvert 7 j/7', '24_7': 'activité en continu', on_call: 'astreintes' };

// Droits annuels à congés payés par défaut (jours ouvrés), à ajuster.
const LEAVE_DAYS = { FR: 25, BE: 20, CH: 20, LU: 26, CA: 10, SN: 24, CI: 26, MA: 18, TN: 12, CM: 18, GB: 28, US: 10, DE: 20, ES: 22, IT: 20 };
const PHYSICAL = ['bakery', 'restaurant', 'field_service', 'health', 'logistics', 'construction', 'cleaning', 'security', 'hospitality'];
const BASE_TYPES = ['Congés payés', 'Maladie', 'Maternité', 'Paternité', 'Sans solde', 'Absence injustifiée', 'Autre'];

const slugId = s => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'creneau';

function planningRecipe(p, labels) {
  const rhythm = p.rhythm.value;
  const sector = p.sector.value;
  const because = [];
  let on = null;
  if (rhythm && rhythm !== 'office') { on = true; because.push(RHYTHM_TXT[rhythm]); }
  else if (rhythm === 'office') { on = false; because.push(RHYTHM_TXT.office); }
  if (p.seasonal.value === true) because.push('renforts saisonniers');
  let src = labels.shifts.length ? labels.shifts.map(s => [s.name, s.start, s.end]) : null;
  if (!src) src = (rhythm !== '24_7' && rhythm !== 'on_call' && SECTOR_SHIFTS[sector]) || SHIFTS[rhythm || 'office'];
  const seen = new Set();
  const shifts = src.map(([name, start, end]) => {
    let id = slugId(name); while (seen.has(id)) id += '-2'; seen.add(id);
    return { id, name, start, end };
  });
  // Semaine seule : les équipes tournent sur les créneaux du lundi au
  // vendredi. Sinon cycle 5 jours travaillés / 2 de repos, week-end compris.
  const weekend = !['office', 'shifts'].includes(rhythm || 'office');
  return { on, because, recipe: { shifts, weekend, rota_mode: weekend ? 'cycle' : 'weekday_rotation' } };
}

function absencesRecipe(p, labels, modules) {
  const hc = p.headcount.value, sector = p.sector.value, country = p.country.value;
  const because = [];
  let on = null;
  if (hc != null && hc >= 3) { on = true; because.push(`${hc} personnes`); }
  else if (hc != null) { on = false; because.push(`${hc} personne${hc > 1 ? 's' : ''}`); }
  if (p.seasonal.value === true) { on = true; because.push('activité saisonnière'); }
  const types = [...BASE_TYPES];
  if (country === 'FR' && (p.rhythm.value === 'office' || sector === 'office' || sector === 'contact_center')) types.splice(1, 0, 'RTT');
  if (PHYSICAL.includes(sector)) types.splice(types.indexOf('Maladie') + 1, 0, 'Accident travail');
  if ((modules || []).includes('academy') || p.training_need.value) types.splice(types.indexOf('Sans solde'), 0, 'Formation');
  const known = new Set([...types, 'Formation', 'RTT', 'Accident travail', 'On-Site (Delivery)'].map(fold));
  const custom = labels.absence_types.filter(x => !known.has(fold(x))).map(name => ({ name, deducts: false, paid: true, planned: true }));
  const entitlement_days = LEAVE_DAYS[country] || 25;
  if (country) because.push(`${entitlement_days} jours de congés (${country})`);
  return { on, because, recipe: { types: [...types, ...custom.map(c => c.name)], custom, entitlement_days } };
}

function recipesFrom(profile, labels, opts = {}) {
  const p = profile || cleanProfile({});
  const l = labels || { shifts: [], absence_types: [] };
  return {
    planning: planningRecipe(p, l),
    absences: absencesRecipe(p, l, opts.modules),
  };
}

// Modules conseillés par les règles quand Claude ne propose rien : le
// socle, plus Planning et Absences si le profil les justifie.
function modulesFrom(profile, recipes) {
  const out = ['core'];
  if (recipes.planning.on) out.push('planning');
  if (recipes.absences.on) out.push('absences');
  if (profile.inbound_requests.value === true) out.push('tickets');
  if (profile.training_need.value && profile.training_need.value !== 'none') out.push('academy');
  if (profile.headcount.value != null && profile.headcount.value >= 10) out.push('objectives');
  return out;
}

// ── Écriture dans la configuration de l'espace ──
function rotaFor(recipe, sites) {
  return { sites: (sites || []).map(s => ({
    id: String(s.code).toLowerCase(), name: s.name || s.code, tracker: s.code,
    shifts: recipe.shifts.map(x => ({ ...x })), teams: [],
    ...(recipe.rota_mode === 'weekday_rotation' ? { rota_mode: 'weekday_rotation' } : {}),
  })) };
}

function applyRecipes(cfg, recipes, modules, sites) {
  const mods = modules || [];
  if (mods.includes('absences') && recipes.absences) {
    const r = recipes.absences.recipe;
    cfg.absence_types = r.types.slice();
    cfg.absence_custom_types = r.custom.map(c => ({ ...c }));
    cfg.leave_entitlement_days = r.entitlement_days;
  }
  if (mods.includes('planning') && recipes.planning) {
    const has = cfg.rota_config && Array.isArray(cfg.rota_config.sites) && cfg.rota_config.sites.length;
    if (!has) cfg.rota_config = rotaFor(recipes.planning.recipe, sites || cfg.sites);
  }
  return cfg;
}

// Ce que l'écran de proposition affiche sous chaque module.
function recipeSummary(recipes) {
  const pl = recipes.planning, ab = recipes.absences;
  return {
    planning: { because: pl.because, detail: pl.recipe.shifts.map(s => `${s.name} ${s.start}–${s.end}`).join(' · ') + (pl.recipe.weekend ? ' · week-end compris' : ' · du lundi au vendredi') },
    absences: { because: ab.because, detail: `${ab.recipe.types.filter(t => !['Absence injustifiée', 'Autre', 'Maternité', 'Paternité', 'Sans solde'].includes(t)).slice(0, 5).join(', ')} · ${ab.recipe.entitlement_days} jours de congés par an` },
  };
}

module.exports = {
  RHYTHMS, SECTORS, COUNTRIES, profileSchema, labelsSchema, cleanProfile, cleanLabels, profileFromText,
  recipesFrom, modulesFrom, applyRecipes, rotaFor, recipeSummary, hhmm,
};
