const test = require('node:test');
const assert = require('node:assert');
const R = require('../server/platform/recipes');
const A = require('../server/platform/advisor');

const prof = (text) => R.profileFromText(text);

test('profil par mots-clés : boulangerie 7 j/7 en France', () => {
  const p = prof('4 boulangeries à Lyon et Villeurbanne, 30 employés, ouvertes le dimanche, des saisonniers l’été');
  assert.equal(p.sector.value, 'bakery');
  assert.equal(p.headcount.value, 30);
  assert.equal(p.country.value, 'FR');
  assert.equal(p.rhythm.value, '7d');
  assert.equal(p.seasonal.value, true);
  assert.equal(p.source, 'keywords');
});

test('profil par mots-clés : centre de contact 24h/24 à Dakar', () => {
  const p = prof('Centre de contact à Dakar, 120 conseillers, ouvert 24h/24, réclamations clients');
  assert.equal(p.sector.value, 'contact_center');
  assert.equal(p.rhythm.value, '24_7');
  assert.equal(p.country.value, 'SN');
  assert.equal(p.inbound_requests.value, true);
});

test('profil par mots-clés : rien de reconnu → inconnu', () => {
  const p = prof('Nous faisons des choses formidables');
  assert.equal(p.rhythm.value, null);
  assert.equal(p.rhythm.confidence, 'unknown');
  assert.equal(p.headcount.value, null);
});

test('profil de Claude : valeurs hors liste écartées', () => {
  const p = R.cleanProfile({ sector: { value: 'spaceship', confidence: 'stated' }, headcount: { value: -4, confidence: 'stated' },
    rhythm: { value: '7d', confidence: 'weird' }, country: { value: 'FR', confidence: 'inferred' } });
  assert.equal(p.sector.value, null);
  assert.equal(p.headcount.value, null);
  assert.equal(p.rhythm.value, '7d');
  assert.equal(p.rhythm.confidence, 'inferred');
});

test('recette planning : boulangerie → créneaux du métier, week-end compris', () => {
  const r = R.recipesFrom(prof('Boulangerie de 12 personnes ouverte 7j/7 à Paris'), null);
  assert.equal(r.planning.on, true);
  assert.deepEqual(r.planning.recipe.shifts.map(s => s.name), ['Ouverture', 'Après-midi']);
  assert.equal(r.planning.recipe.shifts[0].start, '05:30');
  assert.equal(r.planning.recipe.weekend, true);
  assert.equal(r.planning.recipe.rota_mode, 'cycle');
});

test('recette planning : 24h/24 → trois postes dont la nuit', () => {
  const r = R.recipesFrom(prof('Clinique, 40 soignants, en continu jour et nuit'), null);
  assert.deepEqual(r.planning.recipe.shifts.map(s => s.name), ['Matin', 'Après-midi', 'Nuit']);
});

test('recette planning : horaires de bureau → module non conseillé, semaine seule', () => {
  const r = R.recipesFrom(prof('Cabinet comptable de 8 personnes, horaires de bureau'), null);
  assert.equal(r.planning.on, false);
  assert.equal(r.planning.recipe.weekend, false);
  assert.equal(r.planning.recipe.rota_mode, 'weekday_rotation');
});

test('recette planning : les créneaux nommés par Claude priment', () => {
  const labels = R.cleanLabels({ shifts: [{ name: 'Service du midi', start: '11h', end: '15:00' }, { name: 'Soir', start: '18:30', end: '23:30' }, { name: 'Bad', start: 'x', end: '1' }], absence_types: [] });
  const r = R.recipesFrom(prof('Restaurant 7j/7, 15 employés'), labels);
  assert.deepEqual(r.planning.recipe.shifts, [
    { id: 'service-du-midi', name: 'Service du midi', start: '11:00', end: '15:00' },
    { id: 'soir', name: 'Soir', start: '18:30', end: '23:30' },
  ]);
});

test('recette absences : types et congés selon le pays et le métier', () => {
  const fr = R.recipesFrom(prof('Agence de conseil à Paris, 20 salariés, horaires de bureau'), null).absences;
  assert.equal(fr.on, true);
  assert.ok(fr.recipe.types.includes('RTT'));
  assert.ok(!fr.recipe.types.includes('Accident travail'));
  assert.equal(fr.recipe.entitlement_days, 25);
  const sn = R.recipesFrom(prof('Entreprise de nettoyage à Dakar, 60 agents'), null).absences;
  assert.ok(!sn.recipe.types.includes('RTT'));
  assert.ok(sn.recipe.types.includes('Accident travail'));
  assert.equal(sn.recipe.entitlement_days, 24);
});

test('recette absences : types propres au métier ajoutés, doublons ignorés', () => {
  const labels = R.cleanLabels({ shifts: [], absence_types: ['Récupération', 'maladie', 'Congé saisonnier'] });
  const r = R.recipesFrom(prof('Camping, 25 saisonniers'), labels).absences;
  assert.deepEqual(r.recipe.custom.map(c => c.name), ['Récupération', 'Congé saisonnier']);
  assert.ok(r.recipe.types.includes('Récupération'));
});

test('applyRecipes : écrit types, congés et rotations par site, sans écraser un planning existant', () => {
  const p = prof('Boulangerie 7j/7 à Lyon, 10 employés');
  const rec = R.recipesFrom(p, null);
  const sites = [{ code: 'LYON', name: 'Lyon' }, { code: 'VLB', name: 'Villeurbanne' }];
  const cfg = R.applyRecipes({}, rec, ['core', 'planning', 'absences'], sites);
  assert.equal(cfg.rota_config.sites.length, 2);
  assert.equal(cfg.rota_config.sites[0].tracker, 'LYON');
  assert.equal(cfg.rota_config.sites[0].shifts[0].name, 'Ouverture');
  assert.deepEqual(cfg.rota_config.sites[0].teams, []);
  assert.ok(cfg.absence_types.includes('Congés payés'));
  const kept = R.applyRecipes({ rota_config: { sites: [{ id: 'x' }] } }, rec, ['planning'], sites);
  assert.deepEqual(kept.rota_config, { sites: [{ id: 'x' }] });
  const none = R.applyRecipes({}, rec, ['core'], sites);
  assert.equal(none.rota_config, undefined);
  assert.equal(none.absence_types, undefined);
});

// ── Suggestions de la semaine ──
const NOW = '2026-12-24T10:00:00Z';
const base = (over = {}) => ({ modules: ['core'], profile: null, usage: { since: null, pages: {} }, cfg: {}, tickets: [], createdAt: '2026-11-01T00:00:00Z', now: NOW, ...over });

test('suggestions : planning proposé quand le rythme le justifie', () => {
  const out = A.suggest(base({ profile: prof('Boulangerie ouverte 7j/7') }));
  assert.equal(out[0].id, 'on:planning');
});

test('suggestions : absences proposées quand des demandes parlent de congés', () => {
  const tickets = ['Congé de Paul', 'Arrêt maladie Awa', 'Malade demain', 'Imprimante'].map((title, i) => ({ title, open_date: '2026-12-1' + i }));
  const out = A.suggest(base({ modules: ['core', 'tickets'], tickets, usage: { pages: { site: '2026-12-20' } } }));
  assert.ok(out.some(x => x.id === 'on:absences' && /3 demandes/.test(x.why)));
});

test('suggestions : module jamais ouvert depuis 3 semaines → masquer, mais pas une dépendance', () => {
  const out = A.suggest(base({ modules: ['core', 'tickets', 'reporting', 'ideas'], usage: { pages: { site: '2026-12-22', rapports: '2026-12-22' } } }));
  assert.deepEqual(out.map(x => x.id), ['off:ideas']);
  const young = A.suggest(base({ modules: ['core', 'ideas'], createdAt: '2026-12-15T00:00:00Z' }));
  assert.deepEqual(young, []);
});

test('suggestions : équipes de planning manquantes', () => {
  const cfg = { rota_config: { sites: [{ id: 'lyon', shifts: [{ name: 'Ouverture', start: '05:30', end: '13:00' }], teams: [] }] } };
  const out = A.suggest(base({ modules: ['core', 'planning'], cfg, usage: { pages: { 'shift-planning': '2026-12-23' } } }));
  assert.equal(out[0].id, 'open:cfg-rota');
  assert.match(out[0].why, /Ouverture 05:30–13:00/);
});

test('suggestions : au plus deux, refus gardé 90 jours, acceptation définitive', () => {
  const profile = { ...prof('Boulangerie 7j/7, saisonniers'), history: [] };
  const cfg = { fo_list: Array.from({ length: 12 }, (_, i) => `P${i}`) };
  const all = A.suggest(base({ profile, cfg }));
  assert.equal(all.length, 2);
  const refused = A.suggest(base({ profile: { ...profile, history: [{ id: 'on:planning', answer: 'no', at: '2026-12-01T00:00:00Z' }] }, cfg }));
  assert.ok(!refused.some(x => x.id === 'on:planning'));
  const old = A.suggest(base({ profile: { ...profile, history: [{ id: 'on:planning', answer: 'no', at: '2026-08-01T00:00:00Z' }] }, cfg }));
  assert.ok(old.some(x => x.id === 'on:planning'));
});

test('semaine ISO', () => {
  assert.equal(A.isoWeek(new Date('2026-12-24T00:00:00Z')), '2026-W52');
  assert.equal(A.isoWeek(new Date('2027-01-01T00:00:00Z')), '2026-W53');
});
