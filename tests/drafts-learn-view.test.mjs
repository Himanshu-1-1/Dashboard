/* What the page says about a draft (artifact/drafts-learn.js): whose move it is, what a draft was written with and the
   weekly number. Synthetic rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const V = require('../artifact/drafts-learn.js');

const TODAY = '2026-12-17';
const theirs = { at: '2026-12-08T15:10:00Z', ch: 'WhatsApp', text: 'I will ring you once the pilots are done.' };
const ours = { at: '2026-12-10T16:00:00Z', ch: 'Email', by: 'Mack', text: 'Sharing the two case notes.' };

test('whose move: a day they named wins, then who wrote last and the kind of message', () => {
  const wait = V.moveOf({ kind: 'follow_up', sit: { wait_until: '2027-01-06', wait_quote: 'Let us pick this up on the 6th', ball: { side: 'them', theirs } } }, TODAY);
  assert.equal(wait.side, 'wait');
  assert.equal(wait.head, 'Waiting until Jan 6, 2027');
  assert.ok(wait.text.includes('Let us pick this up on the 6th'));
  /* the day has come: back to who wrote last */
  const due = V.moveOf({ kind: 'reply', sit: { wait_until: '2026-12-17', ball: { side: 'them', theirs } } }, TODAY);
  assert.equal(due.side, 'ours');
  assert.equal(due.head, 'Our move: a reply');
  assert.ok(due.text.startsWith('They wrote last, Dec 8 on WhatsApp'));
  assert.equal(V.moveOf({ kind: 'follow_up', sit: { ball: { side: 'them', theirs } } }, TODAY).head, 'Our move');
  const their = V.moveOf({ kind: 'follow_up', sit: { ball: { side: 'us', ours, theirs } } }, TODAY);
  assert.equal(their.side, 'theirs');
  assert.ok(/We wrote last, Dec 10 on Email \(Mack\)/.test(their.text));
  assert.equal(V.moveOf({ sit: { ball: { side: 'none' } } }, TODAY).side, 'none');
  assert.equal(V.moveOf({}, TODAY).side, 'none');
  assert.equal(V.moveOf({ sit: { wait_until: 'soon', ball: { side: 'us', ours } } }, TODAY).side, 'theirs', 'a value that is not a day is ignored');
});

test('a booked meeting is the next step, unless something they wrote still waits for an answer', () => {
  const booked = { at: '2027-01-08T16:00:00.000Z', mode: 'online' };
  const about = V.moveOf({ purpose: 'meeting', kind: 'follow_up', sit: { booked, ball: { side: 'us', ours, theirs } } }, TODAY);
  assert.deepEqual([about.side, about.head, about.text, about.until], ['wait', 'Meeting booked for Jan 8, 2027', 'This message is about it.', '2027-01-08']);
  assert.equal(V.moveOf({ purpose: 'follow_up', kind: 'follow_up', sit: { booked, ball: { side: 'us', ours } } }, TODAY).text, 'That is the next step with them.');
  const owed = V.moveOf({ purpose: 'meeting+answer', kind: 'reply', sit: { booked, ball: { side: 'them', theirs } } }, TODAY);
  assert.deepEqual([owed.side, owed.head], ['ours', 'Our move: a reply']);
  assert.equal(V.moveOf({ purpose: 'meeting', sit: { booked: { at: '2026-12-10T16:00:00Z' }, ball: { side: 'us', ours } } }, TODAY).side, 'theirs', 'one that has passed is not ahead of us');
  assert.equal(V.moveOf({ purpose: 'meeting', sit: { wait_until: '2027-01-06', booked, ball: { side: 'us', ours } } }, TODAY).head, 'Waiting until Jan 6, 2027', 'a day they named comes first');
});

test('what a draft was written with: only rules still in the list, the notes and the models', () => {
  const rules = [{ key: 's:Mack@Email:greet:name', by: 'Mack', ch: 'Email', n: 5, of: 7 }, { key: 'c:client.follow_up:no_call_ask', cls_label: 'Clients, follow-ups', n: 3, of: 4, people: 2 }];
  const u = V.usedOf({ rules: ['s:Mack@Email:greet:name', 'c:client.follow_up:no_call_ask', 's:Mack@Email:gone'], notes: [{ at: '2026-12-10T10:00:00Z', text: 'He rings when ready.' }, { text: '' }], ex: 3, prev_n: 2 }, rules);
  assert.deepEqual(u.rules.map((r) => r.key), ['s:Mack@Email:greet:name', 'c:client.follow_up:no_call_ask']);
  assert.equal(u.notes.length, 1);
  assert.deepEqual([u.ex, u.prev], [3, 2]);
  assert.deepEqual(V.usedOf({}, rules), { rules: [], notes: [], ex: 0, prev: 0 });
  assert.equal(V.scopeLabel(rules[0]), 'Mack, Email');
  assert.equal(V.scopeLabel(rules[1]), 'Clients, follow-ups');
  assert.equal(V.evidence(rules[0]), '5 of 7 compared messages');
  assert.equal(V.evidence(rules[1]), '3 of 4 compared messages, 2 people');
});

test('the weekly number: one sender or everyone, in week order, with the sentence', () => {
  const weeks = [
    { week: '2026-12-14', by: '', as_is: 2, edited: 3, rewritten: 1, different: 0, n: 6 },
    { week: '2026-12-07', by: '', as_is: 1, edited: 0, rewritten: 0, different: 1, n: 2 },
    { week: '2026-12-14', by: 'Mack', as_is: 2, edited: 1, rewritten: 0, different: 0, n: 3 },
    { week: '2026-12-14', by: 'Shruti', as_is: 0, edited: 2, rewritten: 1, different: 0, n: 3 },
  ];
  const all = V.totals(weeks, '');
  assert.deepEqual(all.weeks.map((w) => w.week), ['2026-12-07', '2026-12-14']);
  assert.deepEqual(all.sum, { n: 8, as_is: 3, edited: 3, rewritten: 1, different: 1 });
  assert.deepEqual(all.senders, ['Mack', 'Shruti']);
  assert.equal(V.ledeOf(all.sum, ''), 'Of 8 drafts the team sent a message after, 3 went out as written, 3 were edited, 1 was rewritten and 1 was set aside for something else.');
  const mack = V.totals(weeks, 'Mack');
  assert.equal(mack.sum.n, 3);
  assert.equal(V.ledeOf(mack.sum, 'Mack'), 'Of 3 drafts Mack sent a message after, 2 went out as written, 1 was edited and 0 were rewritten.');
  assert.equal(V.ledeOf(V.totals([], '').sum, ''), 'No draft has been compared with a sent message yet.');
});
