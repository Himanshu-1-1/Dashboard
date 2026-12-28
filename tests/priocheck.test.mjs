// Tests for artifact/priocheck.js: who is in the wrong Priority (Dec 28, 2026). Made-up people and words only.
// Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.fetch = () => { throw new Error('the rules must not call the network'); };
const F = require('../artifact/follow-rank.js');
const P = require('../artifact/priocheck.js');

const at = (day, h = 18) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00Z`);
const msg = (day, text, ch = 'LinkedIn', more = {}) => ({ t: at(day), ch, text, ...more });
const sent = (day, by = 'Mack', ch = 'LinkedIn') => ({ t: at(day), ch, by });
const judge = (p) => P.judge({ since: { day: '2026-11-12' }, theirs: [], ours: [], met: [], ...p }, F);
const pick = (j) => (j ? `${j.to} ${j.kind} ${j.on}` : null);

test('the day of a Priority is the last change in Zoho’s history, else the day tracking began', () => {
  const day = F.ctDay;
  assert.deepEqual(P.sinceOf('9', [{ t: at('2026-11-02'), v: '3' }, { t: at('2026-11-12'), v: '9' }], null, day), { day: '2026-11-12', sure: true });
  assert.equal(P.sinceOf('3', [{ t: at('2026-11-12'), v: '9' }], { priority: '3', at: '2026-10-28T19:00:00Z' }, day), null, 'the history ends on another Priority, so the day is not known');
  assert.deepEqual(P.sinceOf('3', [], { priority: '3', at: '2026-10-28T19:00:00Z' }, day), { day: '2026-10-28', sure: false });
  assert.equal(P.sinceOf('3', null, { priority: '5', at: '2026-10-28T19:00:00Z' }, day), null);
  assert.equal(P.sinceOf('3', null, null, day), null);
});

test('from 9: whoever met us or talks both ways goes to 1, whoever wrote or accepted goes to 3', () => {
  const real = msg('2026-12-09', 'Tomorrow at 4 works, can you send the link?');
  assert.equal(pick(judge({ priority: '9', met: ['2026-10-05', '2026-12-10'] })), '1 met 2026-12-10');
  assert.equal(pick(judge({ priority: '9', theirs: [real], ours: [sent('2026-12-08')] })), '1 both 2026-12-09');
  const alone = judge({ priority: '9', theirs: [real], ours: [sent('2026-10-01')] });
  assert.equal(pick(alone), '3 wrote 2026-12-09'); assert.equal(alone.waits, true, 'nobody has written back since');
  const hello = judge({ priority: '9', theirs: [msg('2026-12-20', 'Thanks for connecting!')] });
  assert.equal(pick(hello), '3 wrote 2026-12-20'); assert.equal(hello.waits, false, 'a thank-you waits for nothing');
  const yes = judge({ priority: '9', accepted: { on: '2026-12-15', who: 'Shruti' } });
  assert.deepEqual([pick(yes), yes.by], ['3 accepted 2026-12-15', 'Shruti']);
});

test('only what came after the day the Priority was set counts', () => {
  const p = { priority: '9', theirs: [msg('2026-11-12', 'Can we talk next week?'), msg('2026-10-20', 'Let us meet')], ours: [sent('2026-12-01')], met: ['2026-11-12'], accepted: { on: '2026-11-12', who: 'Mack' } };
  assert.equal(judge(p), null, 'the same day was known to whoever set it');
  assert.equal(pick(judge({ ...p, theirs: [...p.theirs, msg('2026-11-13', 'Can we talk next week?')] })), '1 both 2026-11-13');
  assert.equal(judge({ priority: '9', since: null, theirs: [msg('2026-12-09', 'Can we talk?')] }), null, 'no day, no judgement');
  /* 11:30 PM in Dallas on the 12th is already the 13th in UTC */
  assert.equal(judge({ priority: '9', theirs: [{ t: Date.parse('2026-11-13T05:30:00Z'), ch: 'Email', text: 'Can we talk next week?' }] }), null);
});

test('from 5: starting on somebody makes them 3; a holiday wish does not', () => {
  const j = judge({ priority: '5', ours: [sent('2026-12-03', 'Shruti')] });
  assert.deepEqual([pick(j), j.by], ['3 started 2026-12-03', 'Shruti']);
  assert.equal(judge({ priority: '5', ours: [sent('2026-12-24')], wished: new Set(['2026-12-24']) }), null);
  assert.equal(pick(judge({ priority: '5', ours: [sent('2026-12-24'), sent('2026-12-15')], wished: new Set(['2026-12-24']) })), '3 started 2026-12-15');
  assert.equal(pick(judge({ priority: '5', li: 'Requested' })), '3 request 2026-11-12');
  assert.equal(judge({ priority: '5', li: 'Connected' }), null, 'a connection alone is still the backlog');
  assert.equal(pick(judge({ priority: '5', met: ['2026-12-02'] })), '1 met 2026-12-02');
  assert.equal(pick(judge({ priority: '5', theirs: [msg('2026-12-05', 'What kind of clients do you take on?')], ours: [sent('2026-11-01')] })), '1 both 2026-12-05');
  assert.equal(pick(judge({ priority: '5', theirs: [msg('2026-12-05', 'What kind of clients do you take on?')] })), '3 wrote 2026-12-05');
});

test('from 3: an answer makes 1, a greeting alone is kept apart', () => {
  const ours = [sent('2026-12-04')];
  assert.equal(pick(judge({ priority: '3', ours, theirs: [msg('2026-12-04', 'Open for a discovery call')] })), '1 answered 2026-12-04');
  for (const t of ['Happy Holidays', 'Thank you Mack. Wish you and yours a great New Year.', 'I’m happy to connect', '👍', 'Hi Mack Merry Christmas to you and your family as well']) {
    const j = judge({ priority: '3', ours, theirs: [msg('2026-12-26', t)] });
    assert.deepEqual([pick(j), j.only], ['1 greeting 2026-12-26', true], t);
  }
  assert.equal(pick(judge({ priority: '3', ours, theirs: [msg('2026-12-26', 'Merry Christmas!'), msg('2026-12-17', 'I would be happy to get together, does Friday work?')] })), '1 answered 2026-12-17', 'a greeting after it changes nothing');
  assert.equal(judge({ priority: '3', theirs: [msg('2026-12-04', 'Do you take on new partners?')] }), null, 'nobody has written to them yet: a reply we owe, on its own list');
  assert.equal(pick(judge({ priority: '3', met: ['2026-12-02'] })), '1 met 2026-12-02');
  assert.equal(judge({ priority: '3', ours }), null);
});

test('from 1: only somebody with nothing at all on record goes back to 3', () => {
  assert.equal(pick(judge({ priority: '1', ours: [sent('2026-12-24')] })), '3 silent 2026-11-12');
  assert.equal(judge({ priority: '1', theirs: [msg('2025-03-01', 'Thanks!')] }), null);
  assert.equal(judge({ priority: '1', met: ['2026-05-01'] }), null);
  assert.equal(judge({ priority: '1', theirs: [{ t: at('2026-01-05'), ch: 'Email' }] }), null, 'an email from them is on record, whatever it said');
  assert.equal(pick(judge({ priority: '1', since: null })), '3 silent null');
});

test('somebody who declined goes to 9, unless something newer came', () => {
  const no = { t: at('2026-12-01'), ch: 'LinkedIn', status: 'declined', need: false, note: 'Not looking for partners this year' };
  for (const priority of ['1', '3', '5']) assert.equal(pick(judge({ priority, theirs: [no], ours: [sent('2026-11-30')] })), '9 declined 2026-12-01', priority);
  assert.equal(pick(judge({ priority: '3', theirs: [no, msg('2026-12-10', 'Changed my mind, when can we talk?')], ours: [sent('2026-11-30')] })), '1 answered 2026-12-10');
  assert.equal(judge({ priority: '9', theirs: [no] }), null, 'at 9 a no is where it belongs');
});

test('at 9 because they said no: the goodbye does not bring them back, a new talk later does', () => {
  const no = { t: at('2026-11-12', 12), day: '2026-11-12', ch: 'LinkedIn', status: 'declined', need: false, note: 'Passed on the partnership' };
  const kind = msg('2026-11-13', 'Thank you for your kind note. I enjoyed meeting you as well and would certainly welcome staying in touch.');
  assert.equal(judge({ priority: '9', theirs: [no, kind], ours: [sent('2026-11-13')] }), null);
  assert.equal(pick(judge({ priority: '9', theirs: [no, kind, msg('2026-12-09', 'We have a client who needs this. Can we talk?')], ours: [sent('2026-11-13')] })), '1 both 2026-12-09');
  assert.equal(pick(judge({ priority: '9', theirs: [no, kind], met: ['2026-12-01'] })), '1 met 2026-12-01');
  assert.equal(pick(judge({ priority: '9', theirs: [{ ...no, t: at('2026-09-01'), day: '2026-09-01' }, kind] })), '3 wrote 2026-11-13', 'an old no is over');
});

test('a day with no hour may be the evening before in Dallas, so it counts from the second day', () => {
  const day = (d, more) => ({ t: at(d, 12), day: d, ch: 'LinkedIn', text: 'Can we talk next week?', ...more });
  assert.equal(judge({ priority: '9', theirs: [day('2026-11-13')] }), null); assert.equal(pick(judge({ priority: '9', theirs: [day('2026-11-14')] })), '3 wrote 2026-11-14');
  assert.equal(judge({ priority: '5', ours: [{ t: at('2026-11-13', 12), day: '2026-11-13', ch: 'LinkedIn', by: 'Mack' }] }), null);
  assert.equal(pick(judge({ priority: '9', theirs: [day('2026-12-29')], today: '2026-12-28' })), '3 wrote 2026-12-28', 'a note filed in India with tomorrow’s date is today’s');
});

test('one message on record twice is read once, by the copy that has its words', () => {
  const thanks = msg('2026-12-07', 'I’m happy to connect');
  const j = (theirs) => judge({ priority: '3', ours: [sent('2026-12-07')], theirs });
  assert.equal(j([thanks, { t: at('2026-12-07', 12), day: '2026-12-07', ch: 'LinkedIn' }]).only, true, 'the export has the day and no words');
  assert.equal(j([{ t: Date.parse('2026-12-08T02:00:00Z'), ch: 'LinkedIn', text: 'Likewise!' }, { t: at('2026-12-08', 12), day: '2026-12-08', ch: 'LinkedIn' }]).only, true, 'an export writes the UTC day');
  const alone = j([{ t: at('2026-12-12', 12), day: '2026-12-12', ch: 'LinkedIn' }]);
  assert.equal(pick(alone), '1 unread 2026-12-12');
  assert.match(P.whyOf(alone, (d) => d), /read them first/);
  assert.equal(j([{ t: at('2026-12-12'), ch: 'Email' }]), null, 'an email with no words kept is an acceptance or a notice');
  assert.equal(j([{ t: at('2026-12-12', 12), day: '2026-12-12', ch: 'Chat', label: 'Chat (note)', note: '' }]), null, 'a note that names no sender');
  assert.equal(j([{ t: at('2026-12-12', 12), day: '2026-12-12', ch: 'LinkedIn' }, { t: at('2026-12-12', 5), ch: 'LinkedIn', status: 'pleasantries', need: false, note: 'Thanked us for connecting' }]).only, true, 'the review of that message knows what it was');
  assert.equal(j([{ t: at('2026-12-12'), ch: 'Email', v: 'no' }]).only, true);
  assert.equal(pick(j([{ t: at('2026-12-12', 12), day: '2026-12-12', ch: 'Chat', note: 'Dana replied that Tuesday suits her and asked for the agenda.' }])), '1 answered 2026-12-12', 'a note that tells what they wrote');
  assert.equal(j([{ t: at('2026-12-12', 12), day: '2026-12-12', ch: 'Chat', note: 'Dana sent a Thanksgiving note.' }]).only, true);
});

test('a reviewed LinkedIn conversation carries its verdict: talk that needs no answer is still talk', () => {
  const r = (status) => P.readOf({ t: at('2026-12-01'), ch: 'LinkedIn', status, need: false }, F);
  assert.deepEqual(['talking', 'said_yes', 'they_wrote', 'pleasantries', 'pitching', 'declined'].map(r), ['real', 'real', 'real', 'greeting', 'greeting', 'declined']);
});

const contact = (id, priority, more = {}) => ({ id, name: 'Person ' + id, account: 'Firm ' + id, priority, camps: ['rp'], assigned: 'Shruti', ...more });
const world = (people, more = {}) => {
  const talk = more.talk || {};
  return P.check({ people, hist: new Map(people.map((c) => [c.id, [{ t: at('2026-11-12'), v: c.priority }]])), base: new Map(), talk: (id) => talk[id] || { theirs: [], ours: [] }, met: (id) => (more.met || {})[id] || [],
    accepted: new Map(), wished: new Map(), right: more.right || new Map(), owner: more.owner || 'All', F });
};
const came = { theirs: [msg('2026-12-09', 'Can you send the link?')], ours: [sent('2026-12-08')] };

test('who is looked at: the B2B tag at 1, 3, 5 or 9, never our own team or Do Not Contact', () => {
  const people = [contact('1', '9'), contact('2', '9', { camps: ['fn'] }), contact('3', '9', { dnc: true }), contact('4', '9', { staff: true }), contact('5', '9', { account: 'True Lean Solutions' }), contact('6', '11'), contact('7', '33'), contact('8', '99')];
  const d = world(people, { talk: Object.fromEntries(people.map((c) => [c.id, came])) });
  assert.deepEqual(d.rows.map((r) => r.id), ['1']); assert.equal(d.looked, 1);
});

test('the list: people who came back first, one owner at a time, moves counted, a day nobody knows left out', () => {
  const people = [contact('1', '1'), contact('2', '3', { assigned: 'Mack' }), contact('3', '9'), contact('4', '5'), contact('5', '9', { assigned: null })];
  const talk = { 2: came, 3: came, 4: { theirs: [], ours: [sent('2026-12-03')] }, 5: { theirs: [msg('2026-12-10', 'Are you still taking partners?')], ours: [] } };
  const d = world(people, { talk });
  assert.deepEqual(d.rows.map((r) => `${r.id} ${r.from}>${r.to}`), ['3 9>1', '5 9>3', '2 3>1', '4 5>3', '1 1>3']);
  assert.deepEqual(P.movesOf(d.rows).map((m) => `${m.from}>${m.to} ${m.n}`), ['9>1 1', '9>3 1', '3>1 1', '5>3 1', '1>3 1']);
  assert.deepEqual(world(people, { talk, owner: 'Mack' }).rows.map((r) => r.id), ['2']);
  assert.deepEqual(world(people, { talk, owner: 'Not assigned' }).rows.map((r) => r.id), ['5']);
  const lost = P.check({ people: [contact('9', '9')], hist: new Map([['9', [{ t: at('2026-11-12'), v: '3' }]]]), base: new Map(), talk: () => came, met: () => [], F });
  assert.deepEqual([lost.rows.length, lost.noDay], [0, 1]);
});

test('right as it is holds until something newer happens, and only for that Priority', () => {
  const people = [contact('1', '9')]; const talk = { 1: came };
  const right = (day, pr = '9') => new Map([[`1|${pr}`, { day, by: 'Mack', at: '2026-12-10T15:00:00Z', ref: `1|${day}|${pr}` }]]);
  const d = world(people, { talk, right: right('2026-12-09') });
  assert.deepEqual([d.rows.length, d.kept.length, d.kept[0].ok.by], [0, 1, 'Mack']);
  assert.equal(world(people, { talk, right: right('2026-12-08') }).rows.length, 1, 'they wrote after that');
  assert.equal(world(people, { talk, right: right('2026-12-09', '3') }).rows.length, 1, 'said of another Priority');
});

test('every reason reads as a sentence', () => {
  const day = (d) => ({ '2026-12-09': 'Dec 9', '2026-11-12': 'Nov 12' }[d] || d);
  const w = (r) => P.whyOf({ on: '2026-12-09', ch: 'LinkedIn', ...r }, day);
  assert.equal(w({ kind: 'met' }), 'Met on Dec 9');
  assert.equal(w({ kind: 'both' }), 'Both sides have written since. Their last message came on LinkedIn on Dec 9');
  assert.equal(w({ kind: 'answered', ch: 'Email' }), 'Answered by email on Dec 9');
  assert.equal(w({ kind: 'wrote', waits: true, ch: 'Chat' }), 'Wrote in a chat noted on Dec 9, and nobody has written back');
  assert.equal(w({ kind: 'accepted', ch: '', by: 'Shruti' }), 'Accepted Shruti’s LinkedIn request on Dec 9');
  assert.equal(w({ kind: 'started', by: 'Mack' }), 'Mack wrote to them on LinkedIn on Dec 9');
  assert.equal(w({ kind: 'started', by: 'info@' }), 'We wrote to them on LinkedIn on Dec 9');
  assert.equal(w({ kind: 'greeting', ch: '' }), 'Only a greeting or a thank-you, on Dec 9');
  assert.match(w({ kind: 'silent', on: null }), /^Nothing from them is on record/);
});
