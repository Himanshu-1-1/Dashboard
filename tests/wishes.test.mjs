/* The Christmas and New Year wish buttons (artifact/wishes.js): when each is offered and what Claude is asked to write. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const W = createRequire(import.meta.url)('../artifact/wishes.js');
const at = (day, time = '15:00:00Z') => Date.parse(`${day}T${time}`);
const on = (day, time) => W.due(at(day, time)).map((w) => `${w.key} ${w.days}`);
const ask = (key, day) => W.ask(key, 'Jordan', at(day));

test('each wish is offered from a few days before its day to a few days after, the nearest day first', () => {
  assert.deepEqual(on('2026-12-19'), []);
  assert.deepEqual(on('2026-12-20'), ['christmas 5']);
  assert.deepEqual(on('2026-12-24'), ['christmas 1']);
  assert.deepEqual(on('2026-12-26'), ['christmas -1', 'new_year 6']);
  assert.deepEqual(on('2026-12-28'), ['christmas -3', 'new_year 4']);
  assert.deepEqual(on('2026-12-29'), ['new_year 3']);
  assert.deepEqual(on('2027-01-01'), ['new_year 0'], 'in January it is the day just past, not next year’s');
  assert.deepEqual(on('2027-01-07'), ['new_year -6']);
  assert.deepEqual(on('2027-01-08'), []); assert.deepEqual(on('2027-06-15'), []);
});

test('a day is a Central-time day', () => {
  assert.deepEqual(on('2026-12-25', '05:30:00Z'), ['christmas 1'], '11:30 PM on the 24th in Dallas');
  assert.deepEqual(on('2026-12-25', '06:30:00Z'), ['christmas 0']);
  assert.match(W.ask('christmas', 'Jordan', at('2026-12-25', '05:30:00Z')), /to send today, December 24, 2026\. Today is Christmas Eve\./);
});

test('the words follow the day: ahead of it, on it, and after it without calling it late', () => {
  assert.match(ask('christmas', '2026-12-21'), /Christmas is in 4 days, so wish it ahead of time\./);
  assert.match(ask('christmas', '2026-12-24'), /Today is Christmas Eve\. Say both merry Christmas and happy holidays\./);
  assert.match(ask('christmas', '2026-12-25'), /Today is Christmas Day\./);
  assert.match(ask('christmas', '2026-12-26'), /Christmas Day was yesterday: hope that they had a wonderful Christmas/);
  assert.match(ask('christmas', '2026-12-27'), /2 days ago.*Never write “belated”/);
  assert.match(ask('new_year', '2026-12-31'), /Today is New Year’s Eve\. Wish them a happy new year\./);
  assert.match(ask('new_year', '2027-01-03'), /New Year’s Day was 2 days ago: hope that their year has started well\..*Never write “belated”/);
  for (const d of ['2026-12-21', '2026-12-24', '2026-12-25']) assert.doesNotMatch(ask('christmas', d), /belated|ago/, d);
});

test('a wish is personal, asks for nothing, and never guesses what someone celebrates', () => {
  const t = ask('christmas', '2026-12-24');
  assert.match(t, /^Write a short Christmas wish for Jordan, for me to send today/);
  assert.match(t, /one warm detail from what we last talked about/); assert.match(t, /make nothing up/);
  assert.match(t, /Do not guess from a name what someone celebrates/); assert.match(t, /a loss or an illness/);
  assert.match(t, /No question, no request, no link, no offer/);
  assert.doesNotMatch(t, /[–—]/);
  assert.equal(W.ask('christmas', 'Jordan', at('2027-03-01')), '', 'nothing to ask out of season');
});

test('the buttons carry a short label, the whole request, and start from the newest part of the record alone', () => {
  const [b, ...rest] = W.buttons('Jordan', at('2026-12-24'));
  assert.equal(rest.length, 0); assert.equal(b.label, 'Christmas wish'); assert.equal(b.ask, ask('christmas', '2026-12-24')); assert.equal(b.quick, W.RECORD);
  assert.ok(b.tip); assert.ok(b.ask.length < 8000, 'the backend takes 8,000 characters');
  assert.deepEqual(W.buttons('Jordan', at('2027-02-01')), []);
});
