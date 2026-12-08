/* P1 Daily Pipeline Movement rules, on synthetic fixtures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../artifact/p1move.js');

const P = (id, over = {}) => Object.assign({ id, name: 'P' + id, account: null, account_id: null, assigned: 'Mack', priority: '1', start: '2026-11-01', days: [], next: null, sources: [] }, over);
const EV = (id, from, to, at) => ({ contact_id: id, field: 'Priority', from, to, at });
const DAY = '2026-12-08';
const ids = (list) => list.map((r) => r.p.id).sort();

test('a move between stages is counted once, on the arrow between them', () => {
  const people = [
    P('a'),
    P('b', { days: ['2026-12-08'] }),
    P('c', { days: ['2026-11-20', '2026-12-08'] }),
    P('d', { days: ['2026-11-20'] }),
  ];
  const d = M.build(people, [], DAY, 'All');
  assert.deepEqual(d.close.map((x) => x.length), [1, 2, 1, 0, 0]);
  assert.deepEqual(d.arrows.map((x) => x.length), [0, 1, 1, 0, 0, 0]);
  assert.deepEqual(ids(d.arrows[1]), ['b']);
  assert.deepEqual(ids(d.arrows[2]), ['c']);
  assert.ok(d.entered.every((x) => !x.length) && d.left.every((x) => !x.length));
});

test('new to Priority 1 joins Never Met; entering already met sits on that stage', () => {
  const people = [
    P('n', { priority: '1' }),
    P('m', { priority: '1', days: ['2026-11-10'] }),
    P('z', { priority: '1', start: '2026-12-08' }),
  ];
  const ev = [EV('n', '3', '1', '2026-12-08T16:00:00Z'), EV('m', '3', '1', '2026-12-08T17:00:00Z')];
  const d = M.build(people, ev, DAY, 'All');
  assert.deepEqual(ids(d.arrows[0]), ['n', 'z']);
  assert.equal(d.arrows[0].find((r) => r.p.id === 'z').how, 'New in Zoho, Priority 1 by the end of the day');
  assert.deepEqual(ids(d.entered[1]), ['m']);
  const before = M.build(people, ev, '2026-12-07', 'All');
  assert.deepEqual(before.close.map((x) => x.length), [0, 0, 0, 0, 0]);
});

test('signed from Met 4+ is the last arrow; any other exit names where they went', () => {
  const four = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'];
  const people = [P('s', { priority: '99', days: four }), P('q', { priority: '9' }), P('e', { priority: '99', days: ['2026-11-02'] })];
  const ev = [EV('s', '1', '99', '2026-12-08T20:00:00Z'), EV('q', '1', '9', '2026-12-08T20:00:00Z'), EV('e', '1', '99', '2026-12-08T20:00:00Z')];
  const d = M.build(people, ev, DAY, 'All');
  assert.deepEqual(ids(d.arrows[5]), ['s']);
  assert.deepEqual(d.left[0].map((r) => [r.p.id, r.pr]), [['q', '9']]);
  assert.deepEqual(d.left[1].map((r) => [r.p.id, r.pr]), [['e', '99']]);
  assert.deepEqual(d.close.map((x) => x.length), [0, 0, 0, 0, 0]);
  assert.equal(M.build(people, ev, '2026-12-07', 'All').close[4].length, 1);
});

test('a Central-time evening change belongs to that day, and the owner filter and counts follow Assigned', () => {
  const people = [P('a', { assigned: 'Shruti' }), P('b', { assigned: null }), P('c')];
  const ev = [EV('a', '3', '1', '2026-12-09T03:30:00Z')];
  assert.deepEqual(ids(M.build(people, ev, DAY, 'All').arrows[0]), ['a']);
  assert.deepEqual(ids(M.build(people, ev, DAY, 'Shruti').close[0]), ['a']);
  assert.deepEqual(ids(M.build(people, ev, DAY, M.NO_OWNER).close[0]), ['b']);
  const o = M.ownersOf(people, ev, DAY);
  assert.equal(o.total, 3);
  assert.deepEqual(o.list.map(([n]) => n), ['Mack', 'Shruti', M.NO_OWNER]);
});

test('with no history the Priority held today stands for every day', () => {
  assert.equal(M.priorityAt(undefined, '1', '2026-11-01'), '1');
  const list = M.priorityIndex([EV('x', '5', '3', '2026-11-10T18:00:00Z'), EV('x', '3', '1', '2026-11-20T18:00:00Z')]).get('x');
  assert.equal(M.priorityAt(list, '1', '2026-11-05'), '5');
  assert.equal(M.priorityAt(list, '1', '2026-11-15'), '3');
  assert.equal(M.priorityAt(list, '1', '2026-11-20'), '1');
});
