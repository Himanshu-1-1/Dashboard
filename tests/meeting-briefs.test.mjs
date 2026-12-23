// Rules for the meeting briefs (scripts/meeting_brief_rules.mjs), on synthetic rows only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STALE_DAYS, bookingDomain, clean, freezeUsed, groupActions, heldDays, isTheMeetingItself, mergeMeetings, oneLine, pickTarget, prose, saysInPerson, scrub, validateActions, validateBrief, validateResearch, windowOf } from '../scripts/meeting_brief_rules.mjs';

const T = (iso) => Date.parse(iso);
const NOW = T('2026-12-09T15:00:00Z'); /* Wed, Dec 9, 2026, 9:00 AM Central */

test('the window is two days back through seven ahead, as Central-time days', () => {
  assert.deepEqual(windowOf(NOW), { today: '2026-12-09', from: '2026-12-07', to: '2026-12-16' });
  assert.equal(windowOf(T('2026-12-10T03:30:00Z')).today, '2026-12-09', 'late evening Central is still the same day');
});

test('one meeting seen in Zoho and on a calendar is one meeting; a cancelled copy never makes one', () => {
  const m = mergeMeetings([
    { zid: '1', t: T('2026-12-10T20:00:00Z'), end: T('2026-12-10T20:30:00Z'), src: 'Zoho', title: 'Intro call https://teams.example/join', mode: 'online' },
    { zid: '1', t: T('2026-12-10T20:05:00Z'), src: 'Outlook' },
    { zid: '1', t: T('2026-12-12T16:00:00Z'), src: 'Outlook', cancelled: true },
    { zid: '2', t: T('2026-12-10T20:00:00Z'), src: 'Outlook', mode: 'in_person', place: 'Coffee House, Plano' },
  ]);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0].src, ['Zoho', 'Outlook']);
  assert.equal(m[0].title, 'Intro call', 'a join link in a title is cut');
  assert.equal(m[0].end, T('2026-12-10T20:30:00Z'));
  assert.equal(m[1].place, 'Coffee House, Plano');
  assert.equal(m[1].end - m[1].t, 3600000, 'no end time means an hour');
});

test('the brief is for the first meeting that has not ended; with none it follows the latest one', () => {
  const ms = mergeMeetings([
    { zid: '1', t: T('2026-12-08T16:00:00Z'), src: 'Zoho' },
    { zid: '1', t: T('2026-12-09T14:30:00Z'), end: T('2026-12-09T15:30:00Z'), src: 'Zoho' },
    { zid: '1', t: T('2026-12-11T16:00:00Z'), src: 'Zoho' },
  ]);
  const a = pickTarget(ms, NOW);
  assert.equal(a.next.day, '2026-12-09', 'a meeting under way is still the one to prepare for');
  assert.equal(a.last.day, '2026-12-08');
  const b = pickTarget(ms.slice(0, 2), T('2026-12-09T18:00:00Z'));
  assert.equal(b.next, null);
  assert.equal(b.last.day, '2026-12-09');
});

test('a booking keeps only the company domain, never the address or a free mailbox', () => {
  assert.equal(bookingDomain('Customer Info\nName : Pat\nEmail : pat.lee@northwind-advisors.com\nContact Number : +1 555 010 0199'), 'northwind-advisors.com');
  assert.equal(bookingDomain('Email : someone@gmail.com'), '');
  assert.equal(bookingDomain('no address here'), '');
});

const ctx = () => ({
  first: 'Pat', name: 'Pat Lee',
  records: new Map([
    ['r1', { who: 'us', day: '2026-12-07', ch: 'WhatsApp' }],
    ['r2', { who: 'them', day: '2026-12-05', ch: 'Email' }],
    ['r3', { who: 'call', day: '2026-11-22', ch: 'Call' }],
    ['r4', { who: 'note', day: '2026-11-23', ch: 'Conversation note' }],
    ['r5', { who: 'other', day: '2026-11-20', ch: 'WhatsApp' }],
  ]),
  cands: new Map([
    ['a1', { kind: 'task', status: 'open', due: '2026-12-04', done_on: null, owner: 'Mack', text: 'Send the MNDA' }],
    ['a2', { kind: 'task', status: 'done', due: '2026-11-20', done_on: '2026-11-21', owner: '', text: 'Share the case study' }],
    ['a3', { kind: 'commitment', status: 'open', due: null, done_on: null, owner: 'Shruti', text: 'Introduce Pat to the delivery lead' }],
    ['a4', { kind: 'note', status: 'open', due: null, done_on: null, owner: 'Our side', text: 'We owe Pat a reply on pricing' }],
  ]),
});

test('an action keeps only what the records support', () => {
  const out = validateActions([
    { text: 'Send the MNDA to Pat', state: 'open', owner: 'mack akhani', due: '2026-12-04', src: ['a1'], v: 3, f: 3, i: 2, why: 'Blocks the first referral' },
    { text: 'Share the case study', state: 'done', owner: '', src: ['a2'], evidence: [], v: 9, f: 9, i: -4 },
    { text: 'Reply on pricing', state: 'done', owner: 'Hemang', src: ['a4'], evidence: ['r9'], due: '2026-12-25', v: 2, f: 2, i: 1 },
    { text: 'Book a workshop', state: 'open', owner: 'Mack', src: ['a77'], v: 4, f: 3, i: 3 },
    { text: 'send the mnda to pat', state: 'open', src: ['a1'] },
  ], ctx());
  const mnda = out.find((a) => a.text === 'Send the MNDA to Pat');
  assert.deepEqual([mnda.owner, mnda.due, mnda.score, mnda.state], ['Mack', '2026-12-04', 8, 'open']);
  const cs = out.find((a) => a.text === 'Share the case study');
  assert.deepEqual([cs.state, cs.done_on, cs.v, cs.f, cs.i], ['done', '2026-11-21', 4, 3, 0], 'done from the Zoho task, scores clamped');
  const price = out.find((a) => a.text === 'Reply on pricing');
  assert.equal(price.state, 'open', 'done without real evidence stays open');
  assert.equal(price.due, null, 'a due date no candidate carries is not kept');
  assert.equal(price.owner, 'Hemang');
  assert.ok(!out.some((a) => a.text === 'Book a workshop'), 'an action citing nothing on record is dropped');
  assert.equal(out.filter((a) => /mnda/i.test(a.text)).length, 1, 'the same action twice is one');
  const intro = out.find((a) => /Introduce Pat/.test(a.text));
  assert.ok(intro && intro.score === null && intro.owner === 'Shruti', 'an open promise the model left out is still listed, unscored');
});

test('actions group into Overdue, Open and Completed for the day they are read', () => {
  const list = [
    { text: 'b', state: 'open', due: '2026-12-04', score: 6 }, { text: 'a', state: 'open', due: '2026-12-01', score: 8 },
    { text: 'c', state: 'open', due: null, score: 9 }, { text: 'd', state: 'open', due: '2026-12-20', score: 9 }, { text: 'e', state: 'open', due: null, score: null },
    { text: 'f', state: 'done', done_on: '2026-11-21' }, { text: 'g', state: 'done', done_on: '2026-12-02' },
  ];
  const g = groupActions(list, '2026-12-09');
  assert.deepEqual(g.overdue.map((a) => a.text), ['a', 'b'], 'highest score first');
  assert.deepEqual(g.open.map((a) => a.text), ['d', 'c', 'e'], 'then the earliest due date; unscored last');
  assert.deepEqual(g.done.map((a) => a.text), ['g', 'f'], 'most recent first');
  assert.equal(groupActions(list, '2026-12-21').overdue.length, 3, 'an item turns overdue with the calendar, not with a new run');
});

test('a brief keeps "stated" and personal notes only from their own words', () => {
  const b = validateBrief({
    stage: 'Warm — exploring', who: 'Pat runs Northwind. Reach her at pat@northwind.com or +1 555 010 0199.', last_told: 'We asked about lunch.',
    why: { kind: 'stated', text: 'She wants help scoping', ask: '', src: ['r4'] },
    open: 'Pat, how was the trip?', lead: 'Lead with discovery', validate: 'Who owns discovery today?', ask: 'Pick one scenario', outcome: 'An agreed next step', attention: '',
    detail: { person: 'Introduced by JT', personal: [
      { text: 'Just back from a trip to India', src: ['r3'] }, { text: 'Her father is in hospital', src: ['r2'] }, { text: 'Likes cricket', src: ['r4'] }, { text: 'Team said she is moving', src: ['r5'] }],
      company: 'Northwind', ecosystem: '', priority: '', fit: '', mutual: '', questions: ['One?', 'Two?', 'Three?', 'Four?'], proof: 'A case' },
    actions: [], gaps: ['Their budget is not on record.'],
  }, ctx());
  assert.equal(b.stage, 'Warm, exploring', 'no long dashes');
  assert.ok(!/@|555/.test(b.who), 'no address or phone number');
  assert.equal(b.why.kind, 'inferred', 'our own note cannot make it stated');
  assert.deepEqual(b.detail.personal.map((p) => p.text), ['Just back from a trip to India'], 'only from their words, never health, never our note or a third party');
  assert.equal(b.detail.questions.length, 4, 'every question it asked');
  assert.equal(validateBrief({ why: { kind: 'stated', text: 'x', src: ['r2'] }, who: 'w' }, ctx()).why.kind, 'stated');
  assert.equal(validateBrief({ stage: 'x' }, ctx()), null, 'an answer with neither who nor an opening is not a brief');
  assert.equal(clean('a–b [link] c', 50), 'a, b c');
});

test('company research keeps only sources the search returned', () => {
  const urls = new Set(['https://northwind.example/about', 'https://news.example/northwind']);
  const r = validateResearch({ found: true, what: 'Advises manufacturers — on plant software.', person: 'Founder; call +1 555 010 0199', sources: [
    { title: 'About', url: 'https://northwind.example/about' }, { title: 'Made up', url: 'https://invented.example/x' }, { title: 'Plain', url: 'http://news.example/northwind' }] }, urls);
  assert.equal(r.found, true);
  assert.deepEqual(r.sources.map((s) => s.url), ['https://northwind.example/about']);
  assert.equal(r.what, 'Advises manufacturers, on plant software.');
  assert.ok(!/555/.test(r.person));
  assert.equal(validateResearch({ found: true, what: 'x', sources: [{ url: 'https://invented.example/x' }] }, urls).found, false, 'no real source means not found');
});

test('the brief used for a meeting is the last one written before it started, set once', () => {
  const ms = mergeMeetings([{ zid: '1', t: T('2026-12-09T20:00:00Z'), src: 'Zoho' }]);
  const morning = { at: '2026-12-09T11:40:00Z', who: 'morning' };
  assert.deepEqual(freezeUsed({}, morning, ms, T('2026-12-09T17:40:00Z')), {}, 'not started yet');
  const used = freezeUsed({}, morning, ms, T('2026-12-10T00:40:00Z'));
  assert.equal(used['2026-12-09'].who, 'morning');
  const later = freezeUsed(used, { at: '2026-12-10T00:40:00Z', who: 'after the call' }, ms, T('2026-12-10T11:40:00Z'));
  assert.equal(later['2026-12-09'].who, 'morning', 'a later brief never replaces it');
  assert.deepEqual(freezeUsed({}, { at: '2026-12-09T23:00:00Z', who: 'late' }, ms, T('2026-12-10T00:40:00Z')), {}, 'a brief written after the meeting started was not the one used');
  assert.deepEqual(freezeUsed({ '2026-11-01': morning }, null, [], NOW), {}, 'kept for two weeks');
});

test('a title that says in person wins over the calendar\'s online flag', () => {
  const [m] = mergeMeetings([{ zid: '1', t: T('2026-12-10T17:00:00Z'), src: 'Outlook', title: 'In Person: Sam and Akhani LLC', mode: 'online' }]);
  assert.equal(m.mode, 'in_person', 'Outlook adds a Teams link to every invite');
  const [z] = mergeMeetings([{ zid: '1', t: T('2026-12-10T17:00:00Z'), src: 'Zoho', title: 'In-person lunch', mode: null, place: 'Southlake', done: true }]);
  assert.deepEqual([z.mode, z.place, z.done], ['in_person', 'Southlake', true]);
  assert.equal(mergeMeetings([{ zid: '1', t: T('2026-12-10T17:00:00Z'), src: 'Outlook', title: 'Weekly sync', mode: 'online' }])[0].mode, 'online');
  assert.equal(saysInPerson('Teams call, not in person'), false);
  assert.equal(saysInPerson('Moved online instead of in person'), false);
  assert.equal(saysInPerson('Person of interest review'), false);
  assert.equal(saysInPerson(''), false);
});

test('held days: calendar entries that have started and recorded calls, one row a day, never the meeting the brief is for', () => {
  const target = { t: T('2026-12-15T14:30:00Z'), day: '2026-12-15', src: ['Outlook'] };
  const meetings = [
    { t: T('2026-11-20T16:00:00Z'), day: '2026-11-20', src: ['Zoho'] },
    { t: T('2026-12-03T16:00:00Z'), day: '2026-12-03', src: ['Zoho', 'Outlook'], done: true },
    { t: T('2026-12-12T16:00:00Z'), day: '2026-12-12', src: ['Outlook'] }, /* still ahead */
    target,
  ];
  const held = heldDays(meetings, ['2026-12-03T16:05:00Z', '2026-12-01T20:00:00Z', '2026-12-20T20:00:00Z', 'not a time'], NOW, target);
  assert.deepEqual(held, [
    { day: '2026-11-20', cal: ['Zoho'], rec: false, done: false },
    { day: '2026-12-01', cal: [], rec: true, done: false },
    { day: '2026-12-03', cal: ['Zoho', 'Outlook'], rec: true, done: true },
  ]);
  /* a meeting under way is the target, so it is never held before itself */
  const now2 = T('2026-12-15T14:45:00Z');
  assert.ok(!heldDays(meetings, [], now2, target).some((h) => h.day === '2026-12-15'));
  assert.deepEqual(heldDays([], [], NOW, null), []);
});

test('an open item more than 45 days past its date is clean-up, never overdue', () => {
  assert.equal(STALE_DAYS, 45);
  const list = [
    { text: 'old intro', state: 'open', due: '2026-09-24', score: 6 }, { text: 'older', state: 'open', due: '2026-09-10', score: 2 },
    { text: 'edge', state: 'open', due: '2026-10-26', score: 1 }, { text: 'just past', state: 'open', due: '2026-10-25', score: 9 },
    { text: 'late', state: 'open', due: '2026-12-01', score: 5 }, { text: 'done long ago', state: 'done', done_on: '2026-09-01', due: null },
  ];
  const g = groupActions(list, '2026-12-10');
  assert.deepEqual(g.overdue.map((a) => a.text), ['late', 'edge'], 'exactly 45 days overdue is still overdue');
  assert.deepEqual(g.stale.map((a) => a.text), ['older', 'old intro', 'just past'], 'oldest first, whatever the score');
  assert.equal(g.overdue.length + g.open.length + g.done.length + g.stale.length, list.length, 'every item is in exactly one group');
  assert.deepEqual(groupActions(list, '2026-10-01').stale, [], 'it becomes clean-up with the calendar, not with a new run');
});

test('turning up to the meeting the brief is for is not an action item', () => {
  const day = '2026-12-09';
  assert.equal(isTheMeetingItself('Join the Dec 9, 4 PM Central call', [{ kind: 'note' }], day), true);
  assert.equal(isTheMeetingItself('Attend the walkthrough on December 9th', [], day), true);
  assert.equal(isTheMeetingItself('Join the Dec 9, 4 PM Central call', [{ kind: 'note' }, { kind: 'task' }], day), false, 'a Zoho task for it is an agreed commitment and stays');
  assert.equal(isTheMeetingItself('Join the Dec 9 call', [{ kind: 'commitment' }], day), false);
  assert.equal(isTheMeetingItself('Join the Dec 19 call', [], day), false, 'another day is another meeting');
  assert.equal(isTheMeetingItself('Join the Dec 9 call and send the proposal', [], day), false, 'there is work in it');
  assert.equal(isTheMeetingItself('Send the deck before the Dec 9 call', [], day), false);
  assert.equal(isTheMeetingItself('Have the NDA signed before the Dec 9 call', [], day), false);
  assert.equal(isTheMeetingItself('Join the Dec 9 call', [], null), false, 'with nothing booked there is no meeting to be');
  const c = ctx(); c.meetingDay = '2026-12-09';
  const out = validateActions([
    { text: 'Join the Dec 9, 4 PM Central call', state: 'open', owner: 'Pat', src: ['a4'], v: 2, f: 2, i: 2 },
    { text: 'Send the MNDA to Pat', state: 'open', owner: 'Mack', src: ['a1'], v: 3, f: 3, i: 2 },
  ], c);
  assert.ok(!out.some((a) => /^Join/.test(a.text)));
  assert.ok(out.some((a) => a.text === 'Send the MNDA to Pat'));
});

test('a part of a brief keeps its paragraphs and lists, whatever its length; an action stays one line', () => {
  const long = 'Pat runs the plant side and has done so for nine years. '.repeat(60).trim();
  assert.equal(prose(long), long);
  assert.equal(prose('First.\r\n\r\n\r\n• one\n* two\n- three\n\n**Last** \u2014 a word'), 'First.\n\n- one\n- two\n- three\n\nLast, a word');
  assert.equal(prose('Open 9\u20135, call +1 555 010 0199 or see https://x.example/a'), 'Open 9 to 5, call or see');
  assert.equal(oneLine('- Send the plan\n- and the budget'), 'Send the plan and the budget');
});

test('a day written 2026-11-20 is a day, not a phone number', () => {
  assert.equal(scrub('Sent 2026-11-20, due 2026-12-09 14:00, call 555-010-0199'), 'Sent 2026-11-20, due 2026-12-09 14:00, call [number]');
  assert.equal(scrub('Call 2026-12-09 555 010 0199'), 'Call 2026-12-09 [number]');
  assert.equal(scrub('9999-99-99 99'), '[number]', 'only a real day');
});
