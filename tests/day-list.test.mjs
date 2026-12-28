/* The day's list on My day (artifact/day-list.js), on synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../artifact/day-list.js');

const NOW = Date.parse('2026-12-10T18:00:00Z');
const dAgo = (n) => NOW - n * 864e5;
const Z = (n) => String(1000000 + n);
const reply = (n, days) => ({ zid: Z(n), name: 'Reply ' + n, kind: 'Reply owed', since: dAgo(days), skip: `reply:z:${Z(n)}:2026-12-0${n % 9}`, refs: [] });
const step = (n, days, o) => Object.assign({ zid: Z(n), name: 'Step ' + n, kind: 'We owe a step', since: dAgo(days), skip: `said:z:${Z(n)}:n2026-12-01`, refs: [] }, o);
const next = (n) => ({ zid: Z(n), name: 'Next ' + n, score: 100 - n });
const task = (k) => ({ key: k, title: 'Task ' + k });
const flag = (kind, n, days, key) => ({ p: { zid: Z(n), key: 'z:' + Z(n), name: 'Flag ' + n }, f: { kind, key: key || `${kind}:z:${Z(n)}:k`, t: dAgo(days) }, doer: 'Mack' });
const things = (o) => R.thingsOf(Object.assign({ now: NOW }, o));
const keys = (list) => list.map((x) => x.key);

test('seven things: three replies, two tasks, one promise and one new message first', () => {
  const t = things({ owed: [1, 2, 3, 4, 5].map((n) => reply(n, n)).concat(step(11, 3), step(12, 1)), tasks: ['a', 'b', 'c'].map(task), next: [21, 22, 23].map(next) });
  assert.deepEqual(R.pick(t, R.SET.n), ['r:' + Z(1), 'r:' + Z(2), 'r:' + Z(3), 't:a', 't:b', `said:z:${Z(12)}:n2026-12-01`, 'n:' + Z(21)], 'the newest of each kind');
});

test('a short day is filled from what is left, and work we owe comes before new messages', () => {
  const t = things({ owed: [reply(1, 1), reply(2, 20), step(11, 25)], tasks: [task('a'), task('b'), task('c')], next: [next(21), next(22), next(23)] });
  assert.deepEqual(R.pick(t, R.SET.n), ['r:' + Z(1), 't:a', 't:b', 'n:' + Z(21), 't:c', 'r:' + Z(2), `said:z:${Z(11)}:n2026-12-01`], 'the older reply and the older step come in before a second new message');
  assert.deepEqual(R.pick(things({ next: [next(1), next(2)] }), 7), ['n:' + Z(1), 'n:' + Z(2)], 'and it is never padded');
  assert.deepEqual(R.pick([], 7), []);
});

test('one line per person: a promise and a question ride along with the reply', () => {
  const t = things({ owed: [reply(1, 1)], flags: [flag('promise', 1, 2, 'promise:abc'), flag('ask', 1, 3), flag('ask', 2, 1), flag('met', 3, 4)], next: [next(1)] });
  assert.deepEqual(keys(t), ['r:' + Z(1), `ask:z:${Z(2)}:k`], 'a meeting with nothing after it stays in its own list');
  assert.deepEqual(keys(t[0].also), ['promise:abc', `ask:z:${Z(1)}:k`, 'n:' + Z(1)]);
});

test('an urgent step leads the steps, and the same promise from two lists is one', () => {
  const t = things({ owed: [step(11, 1), step(12, 9, { urgent: true }), step(13, 2, { kind: 'We promised', skip: 'promise:x1' })], flags: [flag('promise', 13, 2, 'promise:x1')] });
  assert.deepEqual(keys(t), [`said:z:${Z(12)}:n2026-12-01`, `said:z:${Z(11)}:n2026-12-01`, 'promise:x1']);
});

const day = '2026-12-10';
const list = (o, rec, ready = true) => R.listOf({ things: things(o), rec, day, ready });

test('nothing is picked until every list has loaded, and nothing missing reads as done', () => {
  const w = list({ owed: [reply(1, 1)] }, null, false);
  assert.equal(w.waiting, true); assert.equal(w.rec, null);
  const kept = { d: day, k: ['r:' + Z(1), 'r:' + Z(2)], out: [], nt: NOW };
  assert.deepEqual(list({ owed: [reply(1, 1)] }, kept, false).rows.map((x) => x.state), ['open', 'wait']);
  assert.deepEqual(list({ owed: [reply(1, 1)] }, kept, true).rows.map((x) => x.state), ['open', 'done']);
});

test('the picks stay all day: finishing one shortens the list and brings nothing up', () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => reply(n, n));
  const first = list({ owed: all });
  assert.equal(first.changed, true); assert.equal(first.total, 7); assert.equal(first.left, 2);
  const later = list({ owed: all.slice(1) }, first.rec);
  assert.deepEqual([later.open, later.done, later.total, later.changed], [6, 1, 7, false]);
  assert.equal(later.rows[later.rows.length - 1].state, 'done', 'what is done goes under what is open');
  assert.deepEqual(list({ owed: all }, { ...first.rec, d: '2026-12-09' }).rec.d, day, 'a new day makes a new list');
});

test('someone who writes after the list was made is added at the top, once', () => {
  const first = list({ owed: [reply(1, 1), reply(2, 2)], next: [next(3)] });
  const wrote = { ...reply(3, 0), since: NOW + 1000 };
  const now = list({ owed: [reply(1, 1), reply(2, 2), wrote] }, first.rec);
  assert.deepEqual([now.rows[0].key, now.rows[0].isNew, now.changed], ['r:' + Z(3), true, true]);
  assert.equal(now.rows.find((x) => x.key === 'n:' + Z(3)).state, 'done', 'the message we meant to send them is no longer the thing to do');
  const again = list({ owed: [reply(1, 1), reply(2, 2), wrote] }, now.rec);
  assert.equal(again.changed, false); assert.equal(again.rows.length, now.rows.length);
  /* an older reply that was there and not picked is not news */
  const nine = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => reply(n, n)); const f = list({ owed: nine });
  assert.equal(list({ owed: nine }, f.rec).rows.length, 7);
});

test('a step that rides under a reply since is not counted as done', () => {
  const first = list({ owed: [step(11, 1)] });
  const merged = { ...reply(11, 0), since: NOW + 1, refs: [`said:z:${Z(11)}:n2026-12-01`, reply(11, 0).skip] };
  const now = list({ owed: [merged] }, first.rec);
  assert.deepEqual(now.rows.map((x) => [x.key, x.state]), [['r:' + Z(11), 'open']]);
});

test('not today takes a line off the count, and five more come when they are asked for', () => {
  const o = { owed: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => reply(n, n)), next: [21, 22, 23, 24].map(next) };
  const first = list(o); const off = R.putOff(first.rec, 'r:' + Z(1));
  assert.deepEqual([list(o, off).total, list(o, off).done], [6, 0]);
  const more = list(o, R.addMore(off, things(o)));
  assert.equal(more.total, 11); assert.ok(!more.rows.some((x) => x.key === 'r:' + Z(1)), 'what was put off does not come back the same day');
});

test('what is kept on the device holds ids and days, never a word', () => {
  const t = things({ owed: [reply(1, 1)], tasks: [{ key: 'mack|cm:Say hello to Ann', title: 'x' }] });
  assert.deepEqual(keys(t), ['r:' + Z(1), 't:mack|cm:SayhellotoAnn'].map((k) => k), 'a key is cut down to the characters an id has');
  const rec = list({ owed: [reply(1, 1)], next: [next(2)] }).rec;
  assert.ok(rec.k.every((k) => /^[a-z]:[\w|:.-]+$|^[a-z]+:[\w|:.-]+$/.test(k)));
  assert.ok(!/Reply|Next/.test(JSON.stringify(rec)));
});

test('what got done: this week, and last week on a Monday and a Tuesday', () => {
  const done = [{ week: '2026-12-07', by: '', wrote: 30, back: 12 }, { week: '2026-12-07', by: 'Mack', wrote: 9, back: 4 }, { week: '2026-11-30', by: '', wrote: 44, back: 20 }];
  const met = [{ id: '1', days: ['2026-12-08'] }, { id: '2', days: ['2026-12-01', '2026-12-09'] }, { id: '3', days: ['2026-11-20'] }];
  const ownerOf = (id) => ({ 1: 'Mack', 2: 'Shruti' }[id]);
  assert.deepEqual(R.weekOf({ done, met, ownerOf, who: '', day }), { last: false, from: '2026-12-07', to: day, wrote: 30, back: 12, met: 2 });
  assert.deepEqual(R.weekOf({ done, met, ownerOf, who: 'mack', day }), { last: false, from: '2026-12-07', to: day, wrote: 9, back: 4, met: 1 });
  assert.deepEqual(R.weekOf({ done, met, ownerOf, who: '', day: '2026-12-08' }), { last: true, from: '2026-11-30', to: '2026-12-06', wrote: 44, back: 20, met: 1 });
  assert.deepEqual(R.weekOf({ who: 'Mack', day }), { last: false, from: '2026-12-07', to: day, wrote: 0, back: 0, met: 0 }, 'a build without the counts says nothing');
});

test('a line says what to do, in their words where there are any', () => {
  const flag = (f) => R.wordsOf({ kind: 'reply', flag: Object.assign({ kind: 'reply', said: '', about: '' }, f), p: {} }, true);
  assert.equal(flag({ ch: 'LinkedIn', said: 'Can we talk?' }).what, 'Reply on LinkedIn');
  const note = flag({ ch: 'Conversation note', about: 'Dana asked for a call.' });
  assert.deepEqual([note.what, note.note, note.none], ['Reply to their message', 'Dana asked for a call.', false], 'a note is where we read it, not where to answer');
  assert.equal(flag({ ch: 'WhatsApp' }).none, true, 'with neither on record the row says so');
  const promised = { kind: 'step', flag: { kind: 'promise', step: 'Send the form' }, p: {}, doer: 'Shruti' };
  assert.deepEqual([R.wordsOf(promised, false).what, R.wordsOf(promised, true).what], ['Shruti promised', 'You promised']);
  const row = { kind: 'reply', row: { what: 'Reply on Email', said: '', about: '' } };
  assert.deepEqual([R.wordsOf(row, true).what, R.wordsOf(row, true).none], ['Reply on Email', true]);
});
