// Revue hebdo : semaine sans activité (quietWeek). Un deck à « 0 / 0 / 0 »
// se lit comme une panne de l'outil : il doit dire que les zéros sont
// mesurés.
//
// fmtDate (weekly-pptx.js) formate dans le fuseau du process : on le fige.
process.env.TZ = 'UTC';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { quietWeek } = require('../server/documents/weekly-pptx');

function week({ kpis = {}, ...rest } = {}) {
  return {
    week_start: '2026-06-15T00:00:00Z',
    kpis: { opened_this_week: 0, resolved_this_week: 0, overall_total: 12, overall_open: 2, ...kpis },
    // Trois semaines précédentes + la semaine courante (dernière, ignorée).
    trend_history: [{ opened: 2, closed: 1 }, { opened: 0, closed: 0 }, { opened: 4, closed: 3 }, { opened: 0, closed: 0 }],
    activity_context: {
      last_opened_before: '2026-06-08T10:00:00Z',
      holidays: ['2026-06-16'],
      shifts_covered: 10, agents_on_shift: 4,
    },
    weekly_progress: [{ status: 'Done' }, { status: 'open' }],
    ...rest,
  };
}

describe('quietWeek — détection', () => {
  // Une seule ouverture ou clôture suffit : la semaine n'est pas « calme ».
  test('semaine active → null', () => {
    assert.equal(quietWeek(week({ kpis: { opened_this_week: 3 } })), null);
    assert.equal(quietWeek(week({ kpis: { resolved_this_week: 1 } })), null);
  });

  // Semaine calme : uniquement des faits tirés des données, dans l'ordre.
  test('semaine calme → constats mesurés', () => {
    const q = quietWeek(week());
    assert.equal(q.title, 'Quiet week: no ticket activity');
    assert.equal(q.visibility_risk, false);
    assert.match(q.lead, /not missing data/);
    assert.deepEqual(q.points, [
      'The figures are measured, not missing: the tracker holds 12 ticket(s) in total, none of them opened or closed during this week.',
      'The last ticket was opened on 08 Jun 2026, 7 day(s) before this week started.',
      'Usual pace: 2 new ticket(s) per week on average over the previous 3 weeks, with activity in 2 of them.',
      '2 ticket(s) opened in earlier weeks remain open and are still followed up; none of them was closed this week.',
      'The week included 1 public holiday(s) (16 Jun 2026).',
      'The Front Office was staffed as planned: 10 shift(s) covered by 4 agent(s). No incident reached the team during those shifts.',
      'Activity outside the ticket queue: 1 item(s) completed in Weekly Progress.',
    ]);
  });

  // Tracker vide : les zéros sont « par construction », pas une panne.
  test('tracker vide et file vide', () => {
    const q = quietWeek(week({ kpis: { overall_total: 0, overall_open: 0 } }));
    assert.match(q.points[0], /no ticket yet/);
    assert.ok(q.points.includes('No ticket is waiting in the queue: the backlog is clear.'));
  });
});
