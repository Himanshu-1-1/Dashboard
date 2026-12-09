/* The period control's rules (artifact/period.js): presets, cutting to a section's days, stepping. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../artifact/period.js');

/* Wednesday, Dec 9, 2026; the last finished day is Tuesday, Dec 8. */
const TODAY = '2026-12-09';
const LAST = '2026-12-08';

test('each preset names its days; weeks start on Monday', () => {
  assert.deepEqual(P.rangeOf('yesterday', TODAY, LAST), { from: LAST, to: LAST });
  assert.deepEqual(P.rangeOf('this_week', TODAY, LAST), { from: '2026-12-07', to: LAST });
  assert.deepEqual(P.rangeOf('last_week', TODAY, LAST), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(P.rangeOf('this_month', TODAY, LAST), { from: '2026-12-01', to: LAST });
  assert.deepEqual(P.rangeOf('last_month', TODAY, LAST), { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(P.rangeOf('custom', TODAY, LAST), null);
  /* across a year end */
  assert.deepEqual(P.rangeOf('last_month', '2027-01-05', '2027-01-04'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(P.rangeOf('last_week', '2027-01-05', '2027-01-04'), { from: '2026-12-28', to: '2027-01-03' });
});

test('a running week or month with no finished day is empty, never a backwards range', () => {
  const mon = P.fit(P.rangeOf('this_week', '2026-12-07', '2026-12-06'), null, '2026-12-06');
  assert.deepEqual(mon, { from: '2026-12-06', to: '2026-12-06', empty: true });
  const first = P.fit(P.rangeOf('this_month', '2026-12-01', '2026-11-30'), null, '2026-11-30');
  assert.equal(first.empty, true);
  assert.equal(P.daysIn({ from: '2026-12-07', to: '2026-12-06' }), 0);
});

test('a range is cut to the days a section holds', () => {
  assert.deepEqual(P.fit({ from: '2026-10-01', to: '2026-12-20' }, '2026-10-28', LAST), { from: '2026-10-28', to: LAST, empty: false });
  assert.equal(P.fit({ from: '2026-09-01', to: '2026-09-30' }, '2026-10-28', LAST).empty, true);
  assert.equal(P.daysIn({ from: '2026-11-01', to: '2026-11-30' }), 30);
  assert.equal(P.daysIn({ from: LAST, to: LAST }), 1);
});

test('the drop-down follows typed or stepped dates', () => {
  assert.equal(P.keyOf({ from: LAST, to: LAST }, TODAY, LAST), 'yesterday');
  assert.equal(P.keyOf({ from: '2026-12-07', to: LAST }, TODAY, LAST), 'this_week');
  assert.equal(P.keyOf({ from: '2026-11-30', to: '2026-12-06' }, TODAY, LAST), 'last_week');
  assert.equal(P.keyOf({ from: '2026-11-01', to: '2026-11-30' }, TODAY, LAST), 'last_month');
  assert.equal(P.keyOf({ from: '2026-11-03', to: '2026-11-19' }, TODAY, LAST), 'custom');
});

test('weeks and months step by their own length and stop at the last day', () => {
  const lastWeek = { from: '2026-11-30', to: '2026-12-06' };
  assert.equal(P.shapeOf(lastWeek, LAST), 'week');
  assert.deepEqual(P.step(lastWeek, -1, LAST), { from: '2026-11-23', to: '2026-11-29' });
  assert.deepEqual(P.step(lastWeek, 1, LAST), { from: '2026-12-07', to: LAST });
  assert.equal(P.shapeOf({ from: '2026-12-07', to: LAST }, LAST), 'week');
  assert.equal(P.step({ from: '2026-12-07', to: LAST }, 1, LAST), null);

  const nov = { from: '2026-11-01', to: '2026-11-30' };
  assert.equal(P.shapeOf(nov, LAST), 'month');
  assert.deepEqual(P.step(nov, -1, LAST), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(P.step(nov, 1, LAST), { from: '2026-12-01', to: LAST });
  assert.equal(P.step({ from: '2026-10-01', to: '2026-10-31' }, -1, LAST, '2026-10-28'), null);
  /* February in a common year, stepping in from January */
  assert.deepEqual(P.step({ from: '2027-01-01', to: '2027-01-31' }, 1, '2027-06-01'), { from: '2027-02-01', to: '2027-02-28' });

  assert.equal(P.shapeOf({ from: LAST, to: LAST }, LAST), 'day');
  assert.equal(P.shapeOf({ from: '2026-11-03', to: '2026-11-19' }, LAST), 'span');
  assert.equal(P.step({ from: '2026-11-03', to: '2026-11-19' }, -1, LAST), null);
});

test('dates are real calendar days and labels carry the year once', () => {
  assert.equal(P.isDay('2026-02-30'), false);
  assert.equal(P.isDay('2026-12-08'), true);
  assert.equal(P.isDay('12/08/2026'), false);
  assert.equal(P.label({ from: LAST, to: LAST }), 'Tue, Dec 8, 2026');
  assert.equal(P.label({ from: '2026-12-07', to: LAST }), 'Mon, Dec 7 to Tue, Dec 8, 2026');
  assert.equal(P.label({ from: '2026-12-28', to: '2027-01-03' }), 'Mon, Dec 28, 2026 to Sun, Jan 3, 2027');
});
