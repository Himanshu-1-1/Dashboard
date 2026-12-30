// The column and the filter for where we talk with people (artifact/ways.js). Everyone here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../artifact/apps.js'); /* what an app is called */
const W = require('../artifact/ways.js');
const row = (ways) => ({ id: '100', ways });
const keys = (e) => e.ways.map((w) => w.k);

test('the platform of the newest message leads, with its count, and the others stand beside it', () => {
  const e = W.combine(row([{ k: 'whatsapp', n: 34, in: 12, on: '2026-12-22', by: 'them' }, { k: 'email', n: 12, in: 0, on: '2026-12-02', by: 'us' }, { k: 'linkedin', n: 3, in: 1, on: '2026-10-05', by: 'us', heard: '2026-10-04' }]), [], { days: ['2026-11-02', '2026-12-01'] });
  assert.equal(W.short(e), 'WhatsApp 34'); assert.equal(W.amount(e.ways[0]), '34 messages'); assert.equal(W.rest(e), 'Also Email 12, LinkedIn 3, met or called on 2 days');
  assert.match(W.words(e), /^WhatsApp: 34 messages, 12 from them; last Dec 22(, 2026)?, from them\. Also Email 12, LinkedIn 3, met or called on 2 days\.$/);
  assert.match(W.tip(e), /^WhatsApp: 34 messages, 12 from them; last .*\nEmail: 12 emails, none from them; .*\nLinkedIn: 3 messages, 1 from them; last .*, from us, theirs .*\nMet or called on 2 days; last /);
  assert.equal(W.words(W.combine(row([{ k: 'email', n: 1, in: 0, on: '2026-12-02', by: 'us' }]))).startsWith('Email: 1 email, none from them'), true, 'one is said as one');
});

test('somebody we have only met has no place in writing, and somebody with nothing has none at all', () => {
  const met = W.combine(null, [], { days: ['2026-11-02'] }); const none = W.combine(null, [], null);
  assert.equal(W.short(met), 'Met or called, 1 day'); assert.match(W.words(met), /^Nothing written on record; met or called on 1 day, last Nov 2/); assert.equal(W.rest(met), '');
  assert.equal(W.short(none), 'No contact yet'); assert.equal(W.words(none), 'No contact on record');
});

test('a phone text and a chat that names no app are one place, called by what is known of it', () => {
  const text = { k: 'text', n: 2, in: 1, on: '2026-12-10', by: 'them' }; const chat = { k: 'chat', n: 5, in: 2, on: '2026-12-12', by: 'us', heard: '2026-12-11' };
  const both = W.combine(row([chat, text])); assert.deepEqual(both.ways.map((w) => [w.k, w.n, w.in, w.on, w.by, w.heard]), [['chat', 7, 3, '2026-12-12', 'us', '2026-12-11']]);
  assert.equal(W.short(both), 'Text or other chat 7'); assert.equal(W.short(W.combine(row([text]))), 'Text message 2'); assert.match(W.tip(both), /do not name the app/); assert.doesNotMatch(W.tip(W.combine(row([text]))), /do not name/);
});

test('a message marked as sent counts until the record has it, and a call marked as made is a day we spoke', () => {
  const had = row([{ k: 'whatsapp', n: 4, in: 2, on: '2026-12-20', by: 'them' }, { k: 'email', n: 2, in: 1, on: '2026-12-24', by: 'us', heard: '2026-12-23' }]);
  const e = W.combine(had, [{ day: '2026-12-26', channel: 'WhatsApp' }, { day: '2026-12-25', channel: 'Email' }, { day: '2026-12-19', channel: 'WhatsApp' }, { day: '2026-12-27', channel: 'Text' }, { day: '2026-12-28', channel: 'Call' }], { days: ['2026-12-01'] });
  assert.deepEqual(e.ways.map((w) => [w.k, w.n, w.on, w.by]), [['chat', 1, '2026-12-27', 'us'], ['whatsapp', 5, '2026-12-26', 'us'], ['email', 2, '2026-12-24', 'us']], 'an older mark, and one a day after our own last message, are that same message');
  assert.equal(W.short(e), 'Text message 1'); assert.deepEqual(e.met, { n: 2, last: '2026-12-28' });
});

test('the filter: on a platform at all, nowhere else, met, or no contact yet', () => {
  const one = W.combine(row([{ k: 'whatsapp', n: 4, in: 2, on: '2026-12-20', by: 'them' }]), [], { days: ['2026-12-01'] });
  const two = W.combine(row([{ k: 'linkedin', n: 4, in: 2, on: '2026-12-20', by: 'them' }, { k: 'whatsapp', n: 1, in: 0, on: '2026-12-01', by: 'us' }]));
  const met = W.combine(null, [], { days: ['2026-11-02'] }); const none = W.combine(null); const slack = W.combine(row([{ k: 'slack', n: 3, in: 1, on: '2026-12-20', by: 'them' }]));
  assert.deepEqual([one, two, met, none].map((e) => W.has(e, 'whatsapp')), [true, true, false, false]); assert.deepEqual([one, two].map((e) => W.has(e, 'whatsapp', true)), [true, false], 'a meeting is no second place to write');
  assert.deepEqual([one, two, met, none].map((e) => W.has(e, 'met')), [true, false, true, false]); assert.deepEqual([one, met].map((e) => W.has(e, 'met', true)), [false, true]);
  assert.deepEqual([one, two, met, none].map((e) => W.has(e, 'none')), [false, false, false, true]); assert.ok([one, two, met, none].every((e) => W.has(e, '')), 'no filter leaves everybody in');
  assert.deepEqual(W.tally([one, two, met, none, slack]).map((t) => [t.k, t.n, t.only]), [['linkedin', 1, 0], ['whatsapp', 2, 1], ['email', 0, 0], ['chat', 0, 0], ['slack', 1, 1], ['met', 2, 1], ['none', 1, 0]], 'an app the filter does not know yet has a place of its own');
  assert.deepEqual(keys(two), ['linkedin', 'whatsapp']); assert.equal(W.shows('slack'), 'have written with on slack');
});

test('a count nobody can split says how many and not whose', () => {
  const e = W.combine(row([{ k: 'email', n: 7, on: '2026-10-02' }])); assert.equal(W.words(e).replace(/, 2026/, ''), 'Email: 7 emails; last Oct 2.'); assert.equal(W.tip(e).replace(/, 2026/, ''), 'Email: 7 emails; last Oct 2');
});
