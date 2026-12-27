/* The step for a week (artifact/week-step.js). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const W = require('../artifact/week-step.js');

const today = '2026-12-09'; /* a Wednesday; its week began Dec 7 */
const days = (o) => Object.entries(o).flatMap(([d, n]) => Array.from({ length: n }, () => d));

test('the step is one better than the average of the last four full weeks', () => {
  const s = W.stepOf(days({ '2026-12-08': 2, '2026-12-01': 3, '2026-11-24': 1, '2026-11-17': 2, '2026-11-10': 3, '2026-11-03': 40 }), { today });
  assert.deepEqual(s, { from: '2026-12-07', now: 2, avg: 2.3, step: 3, left: 1, full: null });
  assert.equal(W.words(s), '2 of 3 this week');
  assert.match(W.why(s), /one better than our average of 2\.3 over the last four full weeks/);
});

test('nothing in four weeks asks for one, and a week already past its step has nothing left', () => {
  assert.deepEqual([W.stepOf([], { today }).step, W.stepOf(days({ '2026-12-07': 5 }), { today }).left], [1, 0]);
});

test('a week nobody works is passed over, and a full weekly goal is the most it asks for', () => {
  const off = new Set(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']);
  const d = days({ '2026-12-01': 4, '2026-11-17': 4, '2026-11-10': 4, '2026-11-03': 4 });
  assert.equal(W.stepOf(d, { today, off }).avg, 4); assert.equal(W.stepOf(d, { today }).avg, 3);
  assert.equal(W.stepOf(days({ '2026-12-01': 20, '2026-11-24': 20, '2026-11-17': 20, '2026-11-10': 20 }), { today, goal: 15 }).step, 15);
  assert.match(W.why(W.stepOf(days({ '2026-12-01': 20, '2026-11-24': 20, '2026-11-17': 20, '2026-11-10': 20 }), { today, goal: 15 })), /the whole goal/);
});

test('it can be asked for a week that has not begun: the one just over counts in the average', () => {
  const s = W.stepOf(days({ '2026-12-11': 6, '2026-12-04': 2, '2026-11-27': 2, '2026-11-20': 2 }), { today: '2026-12-13', from: '2026-12-14' });
  assert.deepEqual([s.from, s.now, s.avg, s.step], ['2026-12-14', 0, 3, 4]);
});

test('things with no date are not counted', () => {
  assert.equal(W.stepOf([null, '', 'soon', '2026-12-08'], { today }).now, 1);
});
