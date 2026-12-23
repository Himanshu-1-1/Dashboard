/* What is true about one person today, before a message to them is written (scripts/draft_facts.mjs). Made-up rows only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOf, agoWords, agreementLines, bareSubject, callName, factLines, firstPick, KIND_OF, meetingState, purposeOf, samePeople, settled, spoken, threadOf } from '../scripts/draft_facts.mjs';

const NOW = Date.parse('2026-12-23T16:00:00Z');
const T = (s) => Date.parse(s);
const out = (at, o = {}) => ({ t: T(at), end: T(at) + 36e5, src: 'Outlook', title: '', ...o });
const zoho = (at, o = {}) => out(at, { src: 'Zoho', ...o });
const days = (list) => list.map((x) => x.day);

test('how long ago, in words', () => {
  const t = '2026-12-23';
  assert.deepEqual(['2026-12-23', '2026-12-22', '2026-12-04', '2026-07-14', '2024-12-20', '2027-01-08'].map((d) => agoWords(d, t)), ['today', '1 day ago', '19 days ago', 'about 5 months ago', 'about 2 years ago', 'in 16 days']);
  const line = 'Held on December 4, 2026⟦2026-12-04⟧, and that is all.';
  assert.equal(spoken(line, t), 'Held on December 4, 2026 (19 days ago), and that is all.');
  assert.equal(settled(line), 'Held on December 4, 2026, and that is all.');
});

test('a meeting is held by the same rule as on the dashboard', () => {
  const state = (rows, x = {}) => meetingState(rows, x, NOW);
  assert.deepEqual(days(state([out('2026-12-18T16:00:00Z')]).held), ['2026-12-18'], 'a team calendar entry that has passed');
  assert.deepEqual(state([zoho('2026-12-18T16:00:00Z')]).held, [], 'one only Zoho holds is not');
  assert.deepEqual(days(state([zoho('2026-12-18T16:00:00Z')]).unsure), ['2026-12-18']);
  assert.deepEqual(days(state([zoho('2026-12-18T16:00:00Z', { done: true })]).held), ['2026-12-18'], 'marked Completed');
  assert.deepEqual(days(state([zoho('2026-12-18T16:00:00Z')], { calls: new Set(['2026-12-18']) }).held), ['2026-12-18'], 'a recording confirms it');
  assert.deepEqual(days(state([], { calls: new Set(['2026-12-11']) }).held), ['2026-12-11'], 'a recording alone');
  assert.deepEqual(state([out('2026-12-18T16:00:00Z')], { solo: new Set(['2026-12-18']) }).off.map((o) => [o.day, o.why]), [['2026-12-18', 'missed']], 'only our side on the recording');
  assert.deepEqual(state([out('2026-12-18T16:00:00Z')], { missed: new Set(['2026-12-18']) }).off.map((o) => o.why), ['missed'], 'a note says it did not take place');
  assert.deepEqual(days(state([out('2026-12-18T16:00:00Z')], { missed: new Set(['2026-12-18']), calls: new Set(['2026-12-18']) }).held), ['2026-12-18'], 'a recording outranks the note');
  assert.deepEqual(state([out('2026-12-18T16:00:00Z', { done: true })], { voided: new Set(['2026-12-18']) }).held, [], 'the team’s own word comes first');
  assert.deepEqual(days(state([out('2026-12-18T16:00:00Z')], { missed: new Set(['2026-12-18']), confirmed: new Set(['2026-12-18']) }).held), ['2026-12-18']);
  assert.deepEqual(state([out('2026-12-18T16:00:00Z', { cancelled: true })]).off.map((o) => o.why), ['called off']);
  assert.deepEqual(days(state([out('2026-12-18T16:00:00Z', { cancelled: true }), zoho('2026-12-18T16:05:00Z', { done: true })]).held), ['2026-12-18'], 'another copy still stands');
  assert.deepEqual(state([out('2026-12-18T16:00:00Z', { cancelled: true }), zoho('2026-12-18T16:05:00Z', { done: true })]).off, []);
  assert.deepEqual(state([out('2026-10-01T16:00:00Z', { cancelled: true })]).off, [], 'too long ago to matter');
  const next = state([out('2027-01-08T16:00:00Z', { title: 'Rollout' }), zoho('2027-01-08T16:00:00Z', { mode: 'online' }), out('2027-02-01T16:00:00Z')]);
  assert.deepEqual([next.next.day, next.next.title, next.next.mode, next.more.length, next.held.length], ['2027-01-08', 'Rollout', 'online', 1, 0]);
  assert.equal(state([out('2026-12-23T15:30:00Z')]).next.day, '2026-12-23', 'one that is still going on');
});

test('agreements: a signed copy settles it; otherwise the newest copy that went out decides', () => {
  const doc = (Name, status, o = {}) => ({ Name, zohosign__Document_Status: status, zohosign__Contact: { id: '1' }, ...o });
  const say = (docs) => agreementLines(docs, '1').map(settled);
  assert.deepEqual(say([doc('Referral Partner Agreement', 'Expired', { zohosign__Date_Sent: '2026-11-20' }), doc('Referral Partner Agreement', 'Signed', { zohosign__Date_Sent: '2026-10-01', zohosign__Date_Completed: '2026-10-03' })]),
    ['Signed: our referral partner agreement, on October 3, 2026. It is settled; there is nothing left to sign.']);
  assert.deepEqual(say([doc('Akhani_LLC_MNDA', 'Out for Signature', { zohosign__Date_Sent: '2026-12-10', zohosign__Document_Deadline: '2026-12-31' })]), ['Out for their signature: our mutual NDA, sent December 10, 2026, open until December 31, 2026. Not signed yet.']);
  assert.deepEqual(say([doc('Referral agreement', 'Recalled'), doc('Referral agreement', 'Draft')]), []);
  assert.match(say([doc('Referral agreement', 'Declined', { zohosign__Date_Sent: '2026-12-10' })])[0], /^Declined: our referral partner agreement, sent December 10, 2026\. No newer copy has gone out\.$/);
  assert.match(say([doc('Services_Agreement', 'Signed', { zohosign__Contact: { id: '2' }, Created_Time: '2026-11-30T10:00:00-06:00' })])[0], /^Signed: document titled "Services Agreement", on November 30, 2026, through a colleague of theirs\./);
});

test('what the message is for, in the order that matters', () => {
  const p = (o) => purposeOf({ held: [], next: null, lastUs: NaN, lastThem: NaN, lastAny: NaN, side: 'none', ...o }, NOW);
  const ago = (n) => NOW - n * 864e5;
  const next = { day: '2027-01-08', t: T('2027-01-08T16:00:00Z') };
  assert.equal(p({ next, lastUs: ago(2), lastAny: ago(2) }).k, 'meeting');
  assert.equal(p({ next, lastThem: ago(2), lastAny: ago(2) }).k, 'meeting+answer');
  assert.equal(p({ next: { day: '2027-03-01', t: T('2027-03-01T16:00:00Z') }, lastUs: ago(2), lastAny: ago(2) }).k, 'follow_up', 'too far ahead to be the subject');
  assert.equal(p({ lastThem: ago(3), lastUs: ago(9), lastAny: ago(3), themCh: 'by email' }).k, 'answer');
  assert.equal(p({ lastThem: ago(3), lastUs: ago(9), lastAny: ago(3), themAck: true }).k, 'follow_up', 'a thank-you waits for nothing');
  assert.equal(p({ lastThem: ago(50), lastUs: ago(60), lastAny: ago(50) }).k, 'follow_up', 'too old to answer as if it had just come');
  assert.equal(p({ lastThem: ago(9), lastUs: ago(20), held: [{ day: '2026-12-18', t: ago(5) }], lastAny: ago(5) }).k, 'after_meeting', 'we met after they wrote');
  assert.equal(p({ held: [{ day: '2026-12-18', t: ago(5) }], lastUs: ago(2), lastAny: ago(2) }).k, 'follow_up', 'the note after it has gone');
  assert.equal(p({ lastUs: ago(20), lastAny: ago(20), open: true }).k, 'open');
  assert.equal(p({ lastUs: ago(200), lastAny: ago(200), open: true }).k, 'reconnect', 'an old promise is history');
  assert.equal(p({}).k, 'first');
  assert.match(p({ lastUs: ago(200), lastAny: ago(200) }).text, /never write as if it were still going on/);
  assert.deepEqual([ageOf(ago(30), NOW), ageOf(ago(31), NOW), ageOf(ago(91), NOW), ageOf(NaN, NOW)], ['live', 'cooling', 'old', 'none']);
  for (const k of ['answer', 'meeting+answer', 'meeting', 'after_meeting', 'open', 'follow_up', 'reconnect', 'first']) assert.ok(KIND_OF[k], k);
});

test('the facts carry their dates; what decides a redraft does not change with the day', () => {
  const f = {
    zid: '1', meetings: meetingState([out('2027-01-08T16:00:00Z', { title: 'Rollout' }), out('2026-12-04T16:00:00Z'), out('2026-11-20T16:00:00Z')], {}, NOW), docs: [],
    tasks: [{ Subject: 'Send the case note to 214 555 0100', Due_Date: '2026-12-28' }, { Subject: 'Ancient', Due_Date: '2026-09-01' }],
    ours: [{ text: 'Send the "case note"', at: '2026-12-10T10:00:00Z' }, { text: 'Too old', at: '2026-08-01T10:00:00Z' }], theirs: [], nexts: [{ text: 'We owe them the case note', on: '2026-12-10' }],
    by: ['Casey Thorne'], brought: ['A One', 'B Two'], deals: [{ name: 'Shelf app', type: 'Fixed Bid', stage: 'Closed', next: '' }], links: [{ who: 'Mack', since: '2019-05-06' }], does: 'Runs clinics', told: [],
  };
  const today = factLines(f, NOW); const text = today.lines.join('\n');
  assert.match(text, /It has not happened yet\./);
  assert.match(text, /Meetings and calls held with them: 2, the last on December 4, 2026 \(19 days ago\); before that November 20, 2026\./);
  assert.match(text, /"Send the case note to \[number\]", due December 28, 2026/);
  assert.ok(!/Ancient|Too old/.test(text), 'clean-up and old promises are left out');
  assert.match(text, /Our side said we would, and nothing on record shows it done: "Send the 'case note'", said on December 10, 2026 \(13 days ago\)\./);
  assert.match(text, /They came to us through Casey Thorne\./);
  assert.match(text, /They have introduced 2 people to us: A One and B Two\./);
  assert.match(text, /Connected with Mack on LinkedIn since May 2019\./);
  const next = factLines({ ...f, meetings: meetingState([out('2027-01-08T16:00:00Z', { title: 'Rollout' }), out('2026-12-04T16:00:00Z'), out('2026-11-20T16:00:00Z')], {}, NOW + 864e5) }, NOW + 864e5);
  assert.deepEqual(next.sig, today.sig, 'the same facts a day later');
  assert.notDeepEqual(next.lines, today.lines, 'told with the new distance');
  assert.deepEqual(factLines({ meetings: meetingState([], {}, NOW) }, NOW).lines, ['No meeting with them is booked.']);
});

test('the thread an email belongs to', () => {
  const h = (title, at, who = 'them') => ({ ch: 'Email', who, title, at });
  assert.equal(bareSubject('RE: Fwd: re: Import samples'), 'Import samples');
  assert.deepEqual(threadOf([h('Re: Import samples', '2026-12-20T10:00:00Z'), h('Older', '2026-12-01T10:00:00Z', 'us')], NOW), { subject: 'Import samples', day: '2026-12-20' });
  assert.equal(threadOf([h('Import samples', '2026-08-01T10:00:00Z')], NOW), null, 'too old to answer in');
  assert.equal(threadOf([h('Accepted: Intro call', '2026-12-20T10:00:00Z')], NOW), null);
  assert.equal(threadOf([{ ch: 'LinkedIn', who: 'them', title: '', at: '2026-12-20T10:00:00Z' }], NOW), null);
});

test('who is written first after the instructions change: recent conversations, email three places in five', () => {
  const list = ['LinkedIn', 'LinkedIn', 'Email', 'LinkedIn', 'WhatsApp', 'Email', 'Email', 'LinkedIn', 'Email'].map((channel, i) => ({ i, s: { channel } }));
  assert.deepEqual(firstPick(list, 5).map((p) => p.i), [0, 1, 2, 5, 6]);
  assert.deepEqual(firstPick(list.filter((p) => p.s.channel !== 'Email'), 3).map((p) => p.i), [0, 1, 3], 'with no email the places go to the rest');
  assert.equal(firstPick(list, 40).length, list.length);
});

test('a bare second contact stands for the one the team works with, only when nothing says otherwise', () => {
  const r = (zid, o = {}) => ({ zid, name: 'Jordan Vale', core: false, priority: '', rel: '', slug: '', company: '', domains: [], made: '2026-09-10T10:00:00Z', ...o });
  const main = r('1', { core: true, priority: '1', rel: 'Founder Network', slug: 'jordan-vale', made: '2026-09-08T10:00:00Z' });
  const same = (...rows) => [...samePeople(rows)].map((x) => x.join('>'));
  assert.deepEqual(same(main, r('2', { domains: ['valeworks.example'] })), ['2>1'], 'the only two with that name, made two days apart');
  assert.deepEqual(same(main, r('2', { slug: 'jordan-vale', made: '2025-01-02T10:00:00Z', name: 'J Vale' })), ['2>1'], 'the same profile is enough on its own');
  assert.deepEqual(same(main, r('2', { slug: 'another-jordan' })), [], 'two profiles are two people');
  assert.deepEqual(same(main, r('2', { made: '2026-12-01T10:00:00Z' })), [], 'made months apart, the name alone proves nothing');
  assert.deepEqual(same(main, r('2', { made: '' })), []);
  assert.deepEqual(same(main, r('2'), r('3')), [], 'a name three contacts share proves nothing');
  assert.deepEqual(same({ ...main, company: 'Vale Works' }, r('2', { company: 'Other Firm' })), []);
  assert.deepEqual(same({ ...main, domains: ['valeworks.example'] }, r('2', { domains: ['other.example'] })), []);
  assert.deepEqual(same(main, r('2', { priority: '5' })), [], 'two worked records are left alone');
  assert.deepEqual(same(r('1'), r('2')), [], 'two bare ones as well');
  assert.deepEqual(same({ ...main, name: 'Jordan' }, r('2', { name: 'Jordan' })), [], 'a first name is no name to go by');
  /* what a booking files: a first name and an address, months after the real contact was made */
  const booking = (mail, o = {}) => r('2', { name: 'Jordan', mails: [mail], made: '2026-12-21T10:00:00Z', ...o });
  assert.deepEqual(same({ ...main, mails: ['jordan@valeworks.example', 'jv@home.example'] }, booking('jv@home.example')), ['2>1'], 'the same address is enough on its own');
  assert.deepEqual(same(main, booking('jordan.vale@home.example')), ['2>1'], 'the address spells the last name of the one Jordan we work with');
  assert.deepEqual(same(main, r('4', { core: true, name: 'Jordan Vale', slug: 'other-vale' }), booking('jordan.vale@home.example')), [], 'two people it could be');
  assert.deepEqual(same(main, booking('jordan@home.example')), [], 'an address that says no more than the name');
  assert.deepEqual(same(main, booking('jordan.vale@home.example', { priority: '3' })), [], 'a contact the team works with stands for itself');
  assert.deepEqual(same({ ...main, name: 'Jordan Li' }, booking('jordan.li@home.example')), [], 'three letters are too few to go by');
});

test('they are called what they sign, then what we call them, then the first word of their first name', () => {
  const them = (text) => ({ who: 'them', ch: 'Email', body: text, text }); const us = (text) => ({ who: 'us', ch: 'Email', body: text, text });
  const call = (first, name, ...h) => callName({ first, name, h });
  assert.equal(call('Michael', 'Michael Stone', them('Hi Mack,\n\nThat works for me.\n\nThanks,\nMike')), 'Mike');
  assert.equal(call('Robert', 'Robert Lane', them('Sounds good.\n\nBest,\nBob\n\nRobert Lane\nOwner, Lane Works')), 'Bob', 'the name they sign with, not the block under it');
  assert.equal(call('Jordan Lee', 'Jordan Lee Vale'), 'Jordan', 'two words in the first-name field');
  assert.equal(call('Mary Ann', 'Mary Ann Vale', them('That is fine.\n\nRegards,\nMary Ann')), 'Mary Ann', 'both, when that is how they sign');
  assert.equal(call('J Casey', 'J Casey Stone'), 'Casey', 'an initial is no name to open on');
  assert.equal(call('John', 'John David Reyes', them('See you then.\n\nThanks,\nJD')), 'JD');
  assert.equal(call('Rajesh', 'Rajesh Mehra', us('Hi Raj,\n\nHere is the outline.\n\nRegards,\nShruti'), us('Raj, did the outline land well?')), 'Raj', 'how our side greets them');
  assert.equal(call('Dana', 'Dana Reyes', us('Hi Lane,\n\nHere is the outline.\n\nRegards,\nShruti')), 'Dana', 'a name that belongs to someone else on the thread');
  assert.equal(call('Suresh', 'Suresh Iyer', them('Sure'), them('Let me check.\nSure')), 'Suresh', '"Sure" is an answer');
  assert.equal(call('Sam', 'Sam Olsen', us('Thanks so much for the notes.')), 'Sam');
  assert.equal(call('', 'dana reyes'), 'Dana'); assert.equal(call('DANA', 'DANA REYES'), 'Dana'); assert.equal(call('Dr. Dana', 'Dr. Dana Reyes'), 'Dana');
  assert.equal(call('J.', 'J. Reyes'), 'Reyes', 'a first name that is only an initial');
  assert.equal(call('Christopher (Chris)', 'Christopher (Chris) Vale'), 'Chris'); assert.equal(call('Ashton (Reyes)', 'Ashton (Reyes) Vale'), 'Ashton', 'another surname in brackets is no first name');
  assert.equal(call('(Dana)', '(Dana) Reyes'), 'Dana');
  assert.equal(call('Dana', 'Dana Reyes', us('Hi Dana..how did the walkthrough go?')), 'Dana');
  assert.equal(call('Danae', 'Danae Reyes', us('Hi Dana,\n\nHere it is.\n\nRegards,\nShruti')), 'Danae', 'one letter off is our slip');
  assert.equal(call('Danae', 'Danae Reyes', them('That works.\n\nThanks,\nDana')), 'Dana', 'unless it is how they sign');
  assert.equal(call('Zoë', 'Zoë Reyes', us('Hi Zoe,\n\nHere it is.\n\nRegards,\nShruti')), 'Zoë', 'their own spelling');
  assert.equal(call('', 'accounts@vale.example'), '', 'a mailbox has no name');
});
