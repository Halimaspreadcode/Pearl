// Niveau de suivi des délais : « Pas de délai » neutralise le barème.
const test = require('node:test');
const assert = require('node:assert');
const { computeSLA } = require('../server/core/sla');

test('sla_style none : aucun délai suivi même avec un barème', () => {
  const t = { type: 'Demande', priority: 'P1', occur_time: new Date(Date.now() - 3600e3).toISOString(), status: 'Open' };
  const cfg = { sla_hours: { 'Demande P1': { hours: 4, mode: 'calendar' } } };
  assert.notStrictEqual(computeSLA(t, cfg).sla_status, 'N/A');
  assert.strictEqual(computeSLA(t, { ...cfg, sla_style: 'none' }).sla_status, 'N/A');
});
