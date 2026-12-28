import test from 'node:test';
import assert from 'node:assert/strict';
import { calAll, calInPerson, callDays, callSolo, correctMail, ctDay, deriveAll, isAutoMail, isNoticeMail, mailDays, mailSides, matchPeople, meetDays, meetTitleSet, rowsOf, showName, speakersOf, touchAll, weekTally } from '../scripts/feed_derive.mjs';
import { tidyFeed } from '../scripts/feed_tidy.mjs';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const at = (d, h = '15:00') => `2026-12-${String(d).padStart(2, '0')}T${h}:00.000Z`;
const contacts = [
  { id: '100', Full_Name: 'Ana Ruiz', Email: 'ana@northwind.test', Account_Name: { name: 'Northwind LLC', id: '9' } },
  { id: '101', Full_Name: 'Bo Chen', Email: null, Personal_Email: 'bo@personal.test', Account_Name: { name: 'Cedar Works', id: '8' } },
  { id: '102', Full_Name: 'Cy Park', Email: 'shared@twins.test', Account_Name: { name: 'Twins Co', id: '7' } },
  { id: '103', Full_Name: 'Di Park', Email: 'shared@twins.test', Account_Name: { name: 'Twins Co', id: '7' } },
  { id: '104', Full_Name: 'Eli Stone', Email: null, Account_Name: { name: 'Granite Partners Inc', id: '6' } },
];
const people = [
  { id: 'me', name: 'Mack Akhani', rel: 'self' },
  { id: 'tm', name: 'Shruti S', rel: 'internal' },
  { id: 'a1', name: 'Ana Ruiz', rel: 'client', org: 'Northwind', zoho_id: '100', ids: [] },
  { id: 'a2', name: 'ana@northwind.test', rel: 'partner', zoho_lead: '555', ids: [['email', 'ana@northwind.test']] },
  { id: 'b1', name: 'Bo', rel: 'unknown', ids: [['email', 'BO@personal.test'], ['phone', '+15551234567']] },
  { id: 'c1', name: 'shared@twins.test', rel: 'unknown', ids: [['email', 'shared@twins.test']] },
  { id: 'e1', name: 'Eli Stone', rel: 'prospect', org: 'Granite Partners', ids: [] },
  { id: 'r1', name: 'Ravi Kumar', rel: 'unknown', org: 'Northwind', ids: [['email', 'ravi@northwind.test']] },
  { id: 'x1', name: 'Eli Stone', rel: 'unknown', org: 'Somewhere Else', ids: [] },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'g' + i, name: 'Guest ' + i, rel: 'third_party_vendor', ids: [] })),
];

test('matchPeople: the bot link, then one exact email, then an exact name at the same company', () => {
  const m = matchPeople({ people }, contacts);
  assert.deepEqual(m.get('a1'), { zid: '100', by: 'bot' });
  assert.deepEqual(m.get('a2'), { zid: '100', by: 'email' }, 'the address-only record is the same Contact');
  assert.deepEqual(m.get('b1'), { zid: '101', by: 'email' }, 'a personal address, any letter case');
  assert.equal(m.has('c1'), false, 'an address two Contacts share matches neither');
  assert.deepEqual(m.get('e1'), { zid: '104', by: 'name' });
  assert.equal(m.has('x1'), false, 'the same name at another company is not matched');
  assert.equal(m.has('r1'), false);
  assert.equal(m.has('me'), false);
});

test('matchPeople: a second record with no company is tied by a phone or a mailbox name, never by a name alone', () => {
  const cs = [{ id: '200', Full_Name: 'Kit Moreno', Email: 'kit.moreno@harbor.test', Phone: '+1 (555) 222-3333', Account_Name: { name: 'Harbor LLC', id: '5' } }, { id: '201', Full_Name: 'Lee Moreno', Mobile: '555-444-3333' }, { id: '202', Full_Name: 'Noa Field', Account_Name: { name: 'Bright Quarry Ltd', id: '4' } }];
  const ps = [
    { id: 'k1', name: 'Kit Moreno', rel: 'unknown', ids: [['email', 'Kit.Moreno@harbor-systems.test']] },
    { id: 'k2', name: 'Kit', rel: 'unknown', ids: [['phone', '15552223333']] },
    { id: 'k3', name: 'Ana Moreno', rel: 'unknown', ids: [['phone', '15552223333']] },
    { id: 'k4', name: 'Kit Moreno', rel: 'unknown', ids: [['email', 'support1@other.test']] },
    { id: 'k5', name: 'Kit Moreno', rel: 'unknown', ids: [] },
    { id: 'k6', name: 'Kit Moreno', rel: 'unknown', org: 'Somewhere Else', ids: [['email', 'moreno.k@else.test']] },
    { id: 'k7', name: 'Kit Moreno', rel: 'unknown', zoho_lead: '9', ids: [['email', 'kit@harbor-systems.test']] },
    { id: 'k8', name: 'Kim Moreno', rel: 'unknown', ids: [['email', 'kim@harbor-systems.test']] },
    { id: 'k9', name: 'Kit Moreno', rel: 'unknown', ids: [['email', 'kit@gmail.com']] },
    { id: 'k10', name: 'Kit Moreno', rel: 'unknown', ids: [['email', 'kit.moreno@tallpine.test']] },
    { id: 'n1', name: 'Noa Field', rel: 'unknown', ids: [['email', 'noa@brightquarry.test']] },
    { id: 'n2', name: 'Noa Field', rel: 'unknown', ids: [['email', 'noa.field@tallpine.test']] },
  ];
  const m = matchPeople({ people: ps }, cs);
  assert.deepEqual(m.get('k1'), { zid: '200', by: 'address' }); assert.deepEqual(m.get('k2'), { zid: '200', by: 'phone' });
  assert.deepEqual(m.get('k7'), { zid: '200', by: 'domain' }, 'a second mailbox at the firm of a record tied above');
  assert.deepEqual(m.get('n1'), { zid: '202', by: 'domain' }, 'a domain that spells the company Zoho has');
  for (const k of ['k3', 'k4', 'k5', 'k6', 'k8', 'k9', 'k10', 'n2']) assert.equal(m.has(k), false, k);
});

test('meetDays: one row a person a day for past calendar meetings, whatever mailbox and whatever campaign', () => {
  const mt = (id, box, title, when, p, extra = {}) => Object.assign({ id, box, title, at: when, p, external: true }, extra);
  const feed = { people, meetings: [
    mt('m1', 'mack@us.test', 'Check in', at(3), ['a1', 'a2']),
    mt('m2', 'info@us.test', 'Canceled: Check in', at(3), ['a1'], { cancelled: true }),
    mt('m3', 'mack@us.test', 'Second call', at(3, '20:00'), ['a1']),
    mt('m4', 'mack@us.test', 'Canceled: Lunch', at(4), ['e1'], { cancelled: true }),
    mt('m5', 'hemang@us.test', 'Canceled: Lunch', at(4), ['e1'], { cancelled: true }),
    mt('m6', 'mack@us.test', 'Town hall', at(5), ['e1', 'g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6']),
    mt('m7', 'mack@us.test', 'Next week', at(17), ['e1']),
    mt('m8', 'mack@us.test', 'Not in Zoho', at(6), ['r1']),
    mt('m9', 'mack@us.test', 'Team only', at(6, '16:00'), ['tm']),
  ] };
  const rows = meetDays(feed, matchPeople(feed, contacts), NOW);
  assert.deepEqual(rows.map((r) => [r.zid, r.day]), [['100', '2026-12-03']], 'one of the two copies stands, the second call that day is the same day, and the person the bot holds twice counts once');
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at', 'cals', 'day', 'zid'], 'never a title, a place or a name');
  assert.ok(/mack/.test(rows[0].cals));
  assert.deepEqual(deriveAll(feed, contacts, NOW).meet_days.length, 1);
});

test('calAll: one row a meeting, copies joined, cancelled only when every copy is, titles only with a Contact on it', () => {
  const feed = { people, meetings: [
    { id: 'm1', box: 'mack@us.test', title: 'Northwind check in', at: at(10), end: at(10, '15:30'), p: ['a2', 'r1'], external: true },
    { id: 'm2', box: 'info@us.test', title: 'Canceled: Northwind check in', at: at(10), end: at(10, '15:30'), p: ['a2', 'r1'], external: true, cancelled: true },
    { id: 'm3', box: 'mack@us.test', title: 'Northwind check in', at: at(3), p: ['a1'], external: true },
    { id: 'm4', box: 'mack@us.test', title: 'Northwind check in', at: '2026-11-26T15:00:00.000Z', p: ['a1'], external: true },
    { id: 'm5', box: 'mack@us.test', title: 'Canceled: Lunch', at: at(11), p: ['e1'], external: true, cancelled: true },
    { id: 'm6', box: 'mack@us.test', title: 'Internal: Sales review', at: at(11, '14:00'), p: ['r1'], external: true },
    { id: 'm7', box: 'mack@us.test', title: 'In Person: coffee', at: at(12), p: ['r1'], external: true },
    { id: 'm8', box: 'mack@us.test', title: 'Holiday party', at: at(12, '23:00'), p: Array.from({ length: 9 }, (_, i) => 'g' + i), external: true },
    { id: 'm9', box: 'mack@us.test', title: 'Team only', at: at(11, '16:00'), p: ['tm'], external: true },
    { id: 'm0', box: 'mack@us.test', title: 'Far away', at: '2027-02-01T15:00:00.000Z', p: ['a1'], external: true },
  ] };
  const rows = calAll(feed, matchPeople(feed, contacts), NOW);
  const by = Object.fromEntries(rows.map((r) => [r.k, r]));
  assert.equal(rows.filter((r) => r.at === at(10) + '' || r.at.startsWith('2026-12-10')).length, 1, 'two mailbox copies are one meeting');
  const m1 = rows.find((r) => r.at.startsWith('2026-12-10'));
  assert.deepEqual(m1.cals, ['info', 'mack']);
  assert.equal(m1.series, true, 'the same title on three days is a recurring call');
  assert.equal(m1.title, 'Northwind check in');
  assert.deepEqual(m1.people.map((p) => [p.zid, p.name, p.lead]), [['100', 'Ana at northwind.test', false], [null, 'Ravi Kumar', false]]);
  assert.equal(by.m5, undefined, 'cancelled on every copy');
  assert.equal(by.m6.internal, true);
  assert.equal(by.m6.title, null, 'no Contact on it, so no title leaves');
  assert.equal(by.m7.mode, 'in_person');
  assert.equal(by.m8.n, 9);
  assert.equal(by.m8.people.length, 8);
  assert.equal(by.m9, undefined, 'nobody from outside');
  assert.equal(by.m0, undefined, 'outside the window');
});

test('touchAll: who wrote last, calls, meetings and promises, never a group thread or a wordless email', () => {
  const feed = { people, items: [
    { id: 'i1', src: 'm365_mail', at: at(1), p: [['a2', 'sender'], ['me', 'to']], text: 'Can you send the deck? Call me on +1 555 123 4567' },
    { id: 'i2', src: 'm365_mail', at: at(2), p: [['me', 'sender'], ['a1', 'to']], text: 'Here it is' },
    { id: 'i3', src: 'm365_mail', at: at(5), p: [['a1', 'sender'], ['me', 'to']], text: '   ' },
    { id: 'i4', src: 'whatsapp', at: at(6), p: [['r1', 'sender'], ['me', 'to']], text: 'When can we start?' },
    { id: 'i5', src: 'whatsapp', at: at(7), p: [['g0', 'sender'], ['g1', 'to'], ['g2', 'to'], ['g3', 'to'], ['me', 'to']], text: 'Welcome all' },
    { id: 'i6', src: 'fireflies', at: at(8), p: [['e1', 'attendee'], ['me', 'attendee']], text: 'transcript' },
    { id: 'i7', src: 'telegram', at: at(9), p: [['tm', 'sender']], text: 'Ana Ruiz asked again' },
    { id: 'i8', src: 'm365_mail', at: at(9), p: [['tm', 'sender'], ['r1', 'to']], text: 'I will send the proposal tomorrow' },
  ], meetings: [
    { id: 'm1', box: 'mack@us.test', title: 'Sync', at: at(4), p: ['a1'], external: true },
    { id: 'm2', box: 'mack@us.test', title: 'Next', at: at(14), p: ['a1'], external: true },
    { id: 'm8', box: 'mack@us.test', title: 'Party', at: at(5), p: Array.from({ length: 9 }, (_, i) => 'g' + i), external: true },
  ], commitments: [
    { id: 'k1', iid: 'i8', owner: 'tm', text: 'Send the proposal to Ravi', status: 'open', at: at(9), due: at(12) },
    { id: 'k2', iid: 'i7', owner: 'tm', text: 'Internal task', status: 'open', at: at(9) },
    { id: 'k3', iid: 'i8', owner: 'tm', text: 'Done one', status: 'done', at: at(9) },
  ] };
  const rows = touchAll(feed, matchPeople(feed, contacts), NOW);
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  const ana = by['z:100'];
  assert.equal(ana.in.at, at(1), 'the wordless email is not a message to answer');
  assert.match(ana.in.text, /\[number\]/);
  assert.equal(ana.out.at, at(2));
  assert.equal(ana.out.by, 'Mack');
  assert.equal(ana.held, at(4));
  assert.equal(ana.next, at(14));
  const ravi = by['p:r1'];
  assert.equal(ravi.zid, null);
  assert.equal(ravi.in.ch, 'WhatsApp');
  assert.equal(ravi.out.by, 'Shruti');
  assert.deepEqual(ravi.promises.map((p) => [p.id, p.due]), [['k1', at(12).slice(0, 10)]], 'with the day it is for, where the bot holds one');
  assert.equal(by['z:104'].call, at(8));
  assert.equal(by['p:g0'], undefined, 'a group message and a party make no row');
});

test('touchAll: what their newest message asks, the question behind a thank-you, and a courtesy per channel', () => {
  const mail = (d, h, by, text, o) => Object.assign({ id: `m${d}${h}`, src: 'm365_mail', at: at(d, h), title: 'Pricing', p: by === 'me' ? [['me', 'sender'], ['a1', 'to']] : [[by, 'sender'], ['me', 'to']], text }, o);
  const feed = { people, meetings: [], commitments: [], items: [
    mail(1, '15:00', 'a1', 'Can you send the pricing?\n\nThanks,\nAna Ruiz\nDirector, Northwind LLC\nShall we build your next site?'),
    { id: 'w1', src: 'whatsapp', at: at(3), p: [['a1', 'sender']], text: 'Thank you!' },
    mail(4, '15:00', 'a2', 'Much appreciated.\n\nBest regards,\nAna'),
    { id: 'l1', src: 'linkedin', at: at(2), p: [['e1', 'sender'], ['me', 'to']], text: 'I will reach out in early January to set something up.' },
    { id: 'l2', src: 'linkedin', at: at(2), p: [['r1', 'sender'], ['me', 'to']], text: 'Likewise' },
  ] };
  const by = Object.fromEntries(touchAll(feed, matchPeople(feed, contacts), NOW).map((x) => [x.key, x]));
  const ana = by['z:100'];
  assert.deepEqual([ana.in.at, ana.in.ch, ana.in.v], [at(4), 'Email', 'no'], 'both of her records are one person');
  assert.deepEqual([ana.ask.at, ana.ask.v], [at(1), 'yes']);
  assert.doesNotMatch(ana.ask.text, /next site/, 'a line in a signature is not something she asked');
  assert.deepEqual(ana.quiet, { WhatsApp: at(3), Email: at(4) });
  assert.equal(by['z:104'].in.v, 'later');
  assert.equal(by['z:104'].ask, null, 'the newest message is the one that asks: it is said once');
  assert.deepEqual([by['p:r1'].in.v, by['p:r1'].ask], ['no', null]);
});

test('touchAll: thanking us for an introduction while greeting the other person asks us nothing', () => {
  const li = (id, d, from, text) => ({ id, src: 'linkedin', at: at(d), p: [[from, 'sender'], ['me', 'to']], text });
  const words = 'Thanks Mack, I appreciate the introduction. Dana, great to connect. Would a quick call in January work for you?';
  const feed = { people, commitments: [], meetings: [], items: [li('q1', 5, 'a1', words), li('q2', 5, 'e1', words.replace('Dana', 'Shruti')), li('q3', 6, 'b1', 'I’ll have to let you know, I am traveling')] };
  const by = Object.fromEntries(touchAll(feed, matchPeople(feed, contacts), NOW).map((x) => [x.key, x.in.v]));
  assert.deepEqual([by['z:100'], by['z:104'], by['z:101']], ['no', 'yes', 'later'], 'one of ours greeted by name is asked');
});

test('touchAll: an invitation says when a meeting was arranged and is a message from nobody; a crowd, a webinar and an empty call are not contact', () => {
  const inv = (id, d, title, by, to, o) => Object.assign({ id, src: 'm365_mail', at: at(d), title, text: '', p: [[by, 'sender'], [to, 'to']] }, o);
  const lines = (who, n) => Array.from({ length: n }, (_, i) => `[00:0${i % 10}] ${who}: hello, line ${i}`).join('\n');
  const feed = { people, commitments: [], meetings: [
    { id: 'm1', box: 'mack@us.test', title: 'Partner sync', at: at(14), p: ['a1'], external: true },
  ], items: [
    inv('1', 5, 'Partner sync', 'me', 'a1', { text: 'Join the meeting' }), /* our calendar's invitation, under the meeting's own title */
    inv('2', 6, 'Accepted: Partner sync', 'a1', 'me'),
    inv('3', 7, 'Declined: Coffee', 'e1', 'me'),
    inv('4', 8, 'Canceled: Coffee', 'me', 'e1', { text: 'Not needed any more' }),
    inv('5', 8, 'Automatic reply: Pricing', 'r1', 'me', { text: 'I am away, can it wait?', auto: true }),
    { id: '6', src: 'whatsapp', at: at(9), crowd: true, p: [['r1', 'sender']], text: 'Who is coming to the meetup?' },
    { id: '7', src: 'fireflies', at: at(9), end: at(9, '16:00'), p: [...Array.from({ length: 7 }, (_, i) => ['g' + i, 'attendee']), ['r1', 'attendee'], ['me', 'attendee']], text: lines('Host', 40) },
    { id: '8', src: 'fireflies', at: at(9, '17:00'), end: at(9, '17:08'), p: [['r1', 'attendee'], ['me', 'attendee']], text: lines('Mack Akhani', 20) },
    { id: '9', src: 'm365_mail', at: at(3), title: 'Deck', text: '', p: [['me', 'sender'], ['r1', 'to']] }, /* a file with nothing written is still something we sent */
  ] };
  const by = Object.fromEntries(touchAll(feed, matchPeople(feed, contacts), NOW).map((x) => [x.key, x]));
  const ana = by['z:100'];
  assert.deepEqual([ana.in, ana.out, ana.inv, ana.next], [null, null, at(6), at(14)]);
  assert.equal(by['z:104'], undefined, 'a declined coffee and its cancellation leave no contact');
  assert.equal(by['p:r1'], undefined, 'an automatic reply, a community group, a webinar and a call nobody joined are no recent contact');
  const kept = touchAll(feed, matchPeople(feed, contacts), NOW, { freshDays: 1000, days: 1000 });
  assert.equal(kept.some((x) => x.key === 'p:r1' && x.call), false);
});

test('mailSides: real emails each way, a copy in every mailbox counted once, and the lists it corrects', () => {
  const m = (id, d, by, to, title, text, o) => Object.assign({ id, src: 'm365_mail', at: at(d, (o && o.h) || '15:00'), title, text, p: [[by, 'sender'], ...to.map((t) => [t, 'to'])] }, o);
  const feed = { people: people.map((p) => (p.id === 'tm' ? { ...p, name: 'shruti@us.test' } : p)), meetings: [{ id: 'k', title: 'Partner sync', at: at(9), p: ['a1'] }], items: [
    m('1', 1, 'a1', ['me'], 'Pricing', 'Can you send the pricing?'),
    m('2', 1, 'a1', ['tm'], 'Pricing', 'Can you send the pricing?', { h: '15:02' }), /* the copy in another mailbox */
    m('3', 2, 'tm', ['a1'], 'Re: Pricing', 'Attached.'),
    m('4', 3, 'tm', ['a1'], 'Deck', ''), /* a file with no words is still sent */
    m('5', 4, 'me', ['a1'], 'Partner sync', 'Join the meeting'), /* our calendar */
    m('6', 5, 'a1', ['me'], 'Accepted: Partner sync', ''),
    m('7', 6, 'a1', ['me'], 'Automatic reply: Deck', 'I am away', { auto: true }),
    m('8', 6, 'b1', ['me'], 'Accepted: Partner sync', ''), /* someone whose only mail is an answer to an invitation */
    m('9', 7, 'e1', ['me'], 'Hello', 'Not asked for'),
  ] };
  const s = mailSides(feed, matchPeople(feed, contacts), NOW, new Set(['100', '101']));
  assert.deepEqual(s.people.get('100'), { zid: '100', n_in: 1, n_out: 2, last_in: '2026-12-01T15:02:00Z', last_out: '2026-12-03T15:00:00Z', last_out_by: 'shruti' });
  assert.deepEqual(s.people.get('101'), { zid: '101', n_in: 0, n_out: 0, last_in: null, last_out: null, last_out_by: null });
  assert.equal(s.people.has('104'), false, 'only the Contacts asked for');
  assert.deepEqual([...s.weeks.get('2026-11-30').people], ['100']);
  assert.deepEqual([s.weeks.get('2026-11-30').sent, s.weeks.get('2026-11-30').received], [2, 1]);
  const rows = [
    { Zoho_Id: '100', n_in: 4, n_out: 3, last_in: '2026-12-06T15:00:00Z', last_out: '2026-12-04T15:00:00Z', last_out_by: 'mack', bounced: false },
    { Zoho_Id: '101', n_in: 1, n_out: 0, last_in: '2026-12-06T15:00:00Z', last_out: null, last_out_by: null },
    { Zoho_Id: '999', n_in: 2, n_out: 0, last_in: '2026-12-06T15:00:00Z', last_out: null, last_out_by: null }, /* not in the bot's history */
  ];
  const c = correctMail(rows, [{ week: '2026-11-30', sent: 9, received: 9, people_sent: 9, _people: ['x'] }, { week: '2026-11-23', sent: 1, received: 1, people_sent: 1, _people: ['x'] }], s);
  assert.deepEqual(c.rows[0], { ...rows[0], n_in: 1, n_out: 2, last_in: '2026-12-01T15:02:00Z', last_out: '2026-12-03T15:00:00Z', last_out_by: 'shruti' });
  assert.deepEqual([c.rows[1].n_in, c.rows[1].last_in], [0, null]);
  assert.equal(c.rows[2], rows[2]);
  assert.deepEqual(c.weeks, [{ week: '2026-11-30', sent: 2, received: 1, people_sent: 1, _people: ['100'] }, { week: '2026-11-23', sent: 0, received: 0, people_sent: 0, _people: [] }]);
  assert.equal(c.changed, 2);
});

test('a notice and a mail with nothing written are told apart', () => {
  const titles = meetTitleSet({ meetings: [{ title: 'Partner sync' }] });
  assert.equal(isNoticeMail('Deck', '', titles), false);
  assert.equal(isAutoMail('Deck', '', titles), true);
  assert.equal(isNoticeMail('Updated: Partner sync', 'words', titles), isAutoMail('Updated: Partner sync', 'words', titles));
  assert.equal(isNoticeMail('Partner sync', 'Join', titles), true);
  /* a calendar's lines for a Google Meet call, whatever the title; not the same lines under somebody's own words */
  const meet = 'To join the meeting on Google Meet, click this link: https://meet.google.com/abc-defg-hij';
  assert.deepEqual([isNoticeMail('Catch up', meet, titles), isNoticeMail('Re: Catch up', meet, titles), isNoticeMail('Catch up', 'Can we move it to 4? ' + meet, titles)], [true, false, false]);
});

test('the tidied history says who we answered: a reply the bot filed under another role, and one on WhatsApp', () => {
  const raw = { people, meetings: [], commitments: [], items: [
    { id: '1', src: 'm365_mail', at: at(1), title: 'Pricing', text: 'Can you send the pricing?', p: [['a1', 'from'], ['me', 'to']] },
    { id: '2', src: 'm365_mail', at: at(2), title: 'Re: Pricing', text: 'Here it is', p: [['a1', 'to'], ['me', 'from']] },
    { id: '3', src: 'whatsapp', at: at(3), chat: '1@s.whatsapp.net', ck: 'k', text: 'When do we start?', p: [['r1', 'sender']] },
    { id: '4', src: 'whatsapp', at: at(4), chat: '1@s.whatsapp.net', ck: 'k', text: 'Monday', p: [['tm', 'sender']] },
  ] };
  const read = (feed) => Object.fromEntries(touchAll(feed, matchPeople(feed, contacts), NOW).map((x) => [x.key, [x.in && x.in.at, x.out && x.out.at]]));
  assert.deepEqual(read(raw), { 'p:r1': [at(3), null] }, 'as the bot files it, nobody wrote the emails and our answer went to no one');
  assert.deepEqual(read(tidyFeed(raw).feed), { 'p:r1': [at(3), at(4)], 'z:100': [at(1), at(2)] });
});

test('deriveAll and the small helpers', () => {
  const d = deriveAll({ people, items: [], meetings: [], commitments: [] }, contacts, NOW);
  assert.deepEqual(d.cal_all, []);
  assert.deepEqual(d.touch_all, []);
  assert.equal(d.matched.email, 2);
  assert.equal(showName({ name: 'dana.toll@northquay.test' }), 'Dana Toll at northquay.test', 'the last name is what tells two Danas apart');
  assert.equal(showName({ name: 'dana2+news@northquay.test' }), 'Dana at northquay.test');
  assert.equal(showName({ name: '4471@northquay.test' }), '4471 at northquay.test');
  assert.deepEqual(rowsOf({ data: { data: [{ id: 1 }] } }), [{ id: 1 }]);
  assert.deepEqual(rowsOf(null), []);
});

test('the bot\u2019s second copy of a person, under an address, is the same person only on a shared meeting at their company', () => {
  const contacts = [
    { id: '1', Full_Name: 'Dalia Reston', Email: 'dalia@northquay.example', Account_Name: { name: 'North Quay Consulting' } },
    { id: '2', Full_Name: 'Viktor Sandoval', Email: null, Account_Name: { name: 'Brightmoor' } },
    { id: '3', Full_Name: 'Vera Other', Email: null, Account_Name: { name: 'Brightmoor' } },
  ];
  const feed = { people: [
    { id: 'me', name: 'Mack', rel: 'self' },
    { id: 'a', name: 'Dalia Reston', rel: 'partner', zoho_id: '1' }, { id: 'a2', name: 'dreston@north-quay.com', rel: 'unknown', zoho_lead: 'L1' },
    { id: 'b', name: 'Viktor Sandoval', rel: 'partner', zoho_id: '2' }, { id: 'b2', name: 'v@brightmoor.com', rel: 'unknown' },
    { id: 'c', name: 'jane@brightmoor.com', rel: 'unknown' }, { id: 'd', name: 'dreston@gmail.com', rel: 'unknown' }, { id: 'e', name: 'dreston@othercorp.com', rel: 'unknown' },
    { id: 'f', name: 'v@brightmoor.com', rel: 'unknown' }, { id: 'g', name: 'Vera Other', rel: 'partner', zoho_id: '3' },
    { id: 'h', name: 'viktor.lamm@brightmoor.com', rel: 'unknown' }, /* a colleague with the same first name */
  ], meetings: [
    { id: 'm1', at: '2026-12-10T15:30:00Z', p: ['a', 'a2', 'd', 'e'] },
    { id: 'm2', at: '2026-12-10T16:00:00Z', p: ['b', 'b2', 'c', 'h'] },
    { id: 'm3', at: '2026-12-11T16:00:00Z', p: ['b', 'g', 'f'] }, /* two Contacts the address could be: neither */
  ] };
  const m = matchPeople(feed, contacts);
  assert.deepEqual(m.get('a2'), { zid: '1', by: 'alias' });
  assert.deepEqual(m.get('b2'), { zid: '2', by: 'alias' });
  for (const k of ['c', 'd', 'e', 'f', 'h']) assert.equal(m.has(k), false, k);
  /* and the meeting then lists the person once */
  const cal = calAll(feed, m, Date.parse('2026-12-10T12:00:00Z'));
  const m1 = cal.find((c) => c.k === 'm1');
  assert.equal(m1.people.filter((x) => x.zid === '1').length, 1);
  assert.equal(m1.people.length, 3);
});

test('callSolo: a short recording with one voice that is not the guest is a day nobody came', () => {
  const lines = (who, n) => Array.from({ length: n }, (_, i) => `[00:0${i % 10}] ${who}: are you able to join, line ${i}`).join('\n');
  const call = (id, d, h, mins, p, text) => ({ id, src: 'fireflies', at: at(d, h), end: new Date(Date.parse(at(d, h)) + mins * 60000).toISOString(), p, text });
  const feed = { people, items: [
    /* ten minutes, only our account speaks: nobody came */
    call('f1', 8, '19:15', 10, [['a1', 'attendee'], ['tm', 'attendee']], lines('Tech Transpire', 12)),
    /* the same pattern, but a real call with the same person later that day keeps the day */
    call('f2', 9, '15:00', 9, [['b1', 'attendee']], lines('Tech Transpire', 8)),
    call('f3', 9, '18:00', 40, [['b1', 'attendee']], lines('Tech Transpire', 20) + '\n' + lines('Bo', 20)),
    /* one voice for forty minutes is a call recorded in the room, not an empty one */
    call('f4', 7, '15:00', 40, [['e1', 'attendee']], lines('Tech Transpire', 30)),
    /* the one voice is the guest's: they came and we did not, which is not this case */
    call('f5', 6, '15:00', 8, [['e1', 'attendee']], lines('Eli Stone', 6)),
    /* no speaker labels at all: not judged */
    call('f6', 5, '15:00', 8, [['a1', 'attendee']], 'hello hello is anyone there\nwe will wait a few more minutes'),
    /* two voices in a short call is a short call */
    call('f7', 4, '15:00', 7, [['a1', 'attendee']], lines('Mack', 4) + '\n' + lines('Ana Ruiz', 4)),
    /* nobody from outside on it */
    call('f8', 3, '15:00', 6, [['tm', 'attendee']], lines('Tech Transpire', 6)),
  ] };
  const rows = callSolo(feed, matchPeople({ people }, contacts));
  assert.deepEqual(rows.map((r) => `${r.zid}|${r.day}`), ['100|2026-12-08']);
  assert.equal(rows[0].mins, 10);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at', 'day', 'mins', 'zid'], 'ids, a day and minutes only');
  assert.deepEqual(speakersOf('[1:47:01 - 1:47:23] Tech Transpire: one\n[1:47:30 - 1:47:35] Tech Transpire: two').speakers, ['tech transpire'], 'a time range in front of the label is read');
  assert.equal(ctDay('2026-12-16T03:30:00Z'), '2026-12-15', 'a late evening in Central time is still that day');
});

test('callSolo and callDays: the call’s own summary says nobody came, however long our side talked on the open line', () => {
  const said = (who, n) => Array.from({ length: n }, (_, i) => `[00:0${i % 10}] ${who}: line ${i}`).join('\n');
  const call = (id, d, title, p, text, sum) => ({ id, src: 'fireflies', at: at(d), end: new Date(Date.parse(at(d)) + 40 * 60000).toISOString(), title, p, text, sum });
  const ours = said('Hemang D', 30) + '\n' + said('Tech Transpire', 30);
  const feed = { people, items: [
    call('s1', 8, '30-Min Meeting with Ana', [['a1', 'attendee']], ours, 'The 30-minute meeting with Ana did not happen as planned: she was a no-show, and a call to her went to voicemail.'),
    call('s2', 7, '30-Min Meeting with Bo', [['b1', 'attendee']], ours, 'Internal call: a new teammate was welcomed, and the rest was a planning session.'),
    /* the guest is heard on it: the summary is about somebody else */
    call('s3', 6, 'Intro call', [['a1', 'attendee']], ours + '\n' + said('Ana Ruiz', 10), 'Pat never joined, so Ana and our side went through the plan.'),
    /* an internal meeting a guest was invited to is still a meeting */
    call('s4', 5, 'Daily Sales Standup', [['e1', 'attendee']], ours, 'Internal discussion of the week’s follow-ups.'),
    /* an ordinary call with nobody labeled as the guest */
    call('s5', 4, 'Project review', [['e1', 'attendee']], ours, 'The team went through the open items with the client.'),
  ] };
  const m = matchPeople({ people }, contacts);
  assert.deepEqual(callSolo(feed, m).map((r) => `${r.zid}|${r.day}`), ['101|2026-12-07', '100|2026-12-08']);
  assert.deepEqual(callDays(feed, m, NOW).map((r) => `${r.zid}|${r.day}`), ['104|2026-12-04', '104|2026-12-05', '100|2026-12-06']);
});
test('callDays: a recorded call counts for everyone on it the build can match, whatever address they joined from', () => {
  const lines = (who, n) => Array.from({ length: n }, (_, i) => `[00:0${i % 10}] ${who}: line ${i}`).join('\n');
  const call = (id, d, h, mins, p, text, sum) => ({ id, src: 'fireflies', at: at(d, h), end: new Date(Date.parse(at(d, h)) + mins * 60000).toISOString(), p, text, sum });
  const both = lines('Tech Transpire', 6) + '\n' + lines('Guest', 6);
  const all = [...people, { id: 'z1', name: 'Zed Other', rel: 'unknown', ids: [['email', 'zed@asinpa.com']] }];
  const feed = { people: all, items: [
    /* she joined from an address the bot holds apart from her named record: still her call */
    call('c1', 8, '17:00', 30, [['a2', 'attendee'], ['tm', 'attendee']], both),
    /* two calls with one person on one day are one row: the earliest start, the longest call */
    call('c2', 8, '21:00', 45, [['a1', 'attendee']], both),
    /* under five minutes is a call that never started */
    call('c3', 7, '15:00', 4, [['b1', 'attendee']], both),
    /* the summary says the guest did not join */
    call('c4', 6, '15:00', 20, [['e1', 'attendee']], both, 'Eli did not join; the team reviewed the deck among themselves.'),
    /* a short recording with only our voice on it is a no-show, and a real call later that day counts */
    call('c5', 5, '15:00', 10, [['b1', 'attendee']], lines('Tech Transpire', 10)),
    call('c6', 5, '19:00', 12, [['b1', 'attendee']], both),
    /* seven people from outside is a webinar, not a meeting with each of them */
    call('c7', 4, '15:00', 60, [['a1', 'attendee'], ...Array.from({ length: 7 }, (_, i) => ['g' + i, 'attendee'])], both),
    /* someone from an excluded company is on it */
    call('c8', 3, '15:00', 30, [['e1', 'attendee'], ['z1', 'attendee']], both),
    /* not yet held, and a guest the build cannot tie to a Contact */
    call('c9', 11, '15:00', 30, [['a1', 'attendee']], both),
    call('c10', 2, '15:00', 30, [['r1', 'attendee']], both),
    { id: 'm1', src: 'm365_mail', at: at(8, '10:00'), p: [['a1', 'sender']], text: 'not a call' },
  ] };
  const rows = callDays(feed, matchPeople({ people: all }, contacts), NOW);
  assert.deepEqual(rows.map((r) => `${r.zid}|${r.day}|${r.mins}`), ['101|2026-12-05|12', '100|2026-12-08|45']);
  assert.equal(rows[1].at, at(8, '17:00'), 'the earliest call that day');
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at', 'day', 'mins', 'zid'], 'ids, a day and minutes only');
  assert.equal(deriveAll(feed, contacts, NOW).call_days.length, 2, 'the build writes it with the other lists');
});

test('matchPeople: an additional email on the Contact is theirs too', () => {
  /* a partner who changed employer: Zoho keeps the old address in Email and the new one in Additional Email 1 */
  const cs = [...contacts, { id: '200', Full_Name: 'Hana Vale', Email: 'h@oldfirm.test', Additional_Email_1: 'Hana.Vale@newfirm.test', Additional_Email_2: 'hv@newfirm.test', Account_Name: { name: 'Newfirm', id: '5' } }];
  const ps = [...people, { id: 'h1', name: 'hana.vale@newfirm.test', rel: 'unknown', ids: [['email', 'hana.vale@newfirm.test']] }, { id: 'h2', name: 'hv@newfirm.test', rel: 'unknown', ids: [] }];
  const m = matchPeople({ people: ps }, cs);
  assert.deepEqual(m.get('h1'), { zid: '200', by: 'email' });
  assert.deepEqual(m.get('h2'), { zid: '200', by: 'email' });
});

test('calInPerson: the title says where people met, whatever link the invite carries', () => {
  const feed = { people, meetings: [
    { id: 'm1', box: 'mack@x.test', title: 'In Person meeting with Northwind and our team', at: at(14, '19:00'), p: ['a1', 'r1'] },
    { id: 'm2', box: 'info@x.test', title: 'In Person meeting with Northwind and our team', at: at(14, '19:00'), p: ['a1'], cancelled: true },
    { id: 'm3', box: 'mack@x.test', title: 'In-person lunch with Bo', at: at(12, '18:00'), p: ['b1'], cancelled: true },
    { id: 'm4', box: 'mack@x.test', title: 'Intro call with Eli (not in person)', at: at(11, '18:00'), p: ['e1'] },
    { id: 'm5', box: 'mack@x.test', title: 'Weekly sync with Eli', at: at(10, '18:00'), p: ['e1'] },
  ] };
  const rows = calInPerson(feed, matchPeople({ people }, contacts));
  assert.deepEqual(rows, [{ zid: '100', day: '2026-12-14' }], 'one copy still standing keeps it; a cancelled one and a title that says otherwise do not');
});

test('mailDays: a worded email from our side to at most three outside people, by Central-time day', () => {
  const mail = (id, d, h, from, to, text) => ({ id, src: 'm365_mail', at: at(d, h), from, p: [[from, 'sender'], ...to.map((x) => [x, 'to'])], text });
  const feed = { people, items: [
    mail('e1', 8, '15:00', 'tm', ['a1'], 'Following up on the proposal we discussed.'),
    mail('e2', 8, '21:00', 'me', ['a1'], 'One more thing on timing.'),
    mail('e3', 9, '03:30', 'me', ['a1'], 'Late evening Central is still the 8th.'),
    /* the same message as it sits in two more team mailboxes, seconds apart */
    mail('e3b', 9, '03:30', 'me', ['a1'], 'Late evening Central is  still the 8th.'),
    mail('e3c', 9, '03:31', 'me', ['a1'], 'Late evening Central is still the 8th.'),
    mail('e4', 7, '15:00', 'tm', ['b1'], ''),
    mail('e5', 7, '16:00', 'tm', ['b1'], 'Microsoft Teams meeting\nJoin the meeting now\nMeeting ID: 123'),
    mail('e6', 6, '15:00', 'a1', ['tm'], 'A message from them is not one of ours.'),
    mail('e7', 5, '15:00', 'tm', ['g0', 'g1', 'g2', 'g3', 'a1'], 'A mailing to a list.'),
    mail('e8', 4, '15:00', 'tm', ['r1'], 'To someone who is not a Contact.'),
    { id: 'w1', src: 'whatsapp', at: at(8, '15:00'), from: 'tm', p: [['tm', 'sender'], ['b1', 'to']], text: 'Not an email.' },
  ] };
  const rows = mailDays(feed, matchPeople({ people }, contacts), NOW);
  assert.deepEqual(rows, [{ zid: '100', day: '2026-12-08', n: 3, by: 'Mack' }]);
  assert.equal(mailDays(feed, matchPeople({ people }, contacts), NOW, { days: 1 }).length, 0, 'older than the window is left out');
  /* what a system sent in our name is not a message: a booking notice, an invite under the meeting's own title, a
     call's separator line; a reply under the same title is a person writing */
  const sys = (id, title, text) => ({ ...mail(id, 8, '15:00', 'tm', ['a1'], text), title });
  const auto = { people, meetings: [{ id: 'm1', box: 'mack', title: 'In person meeting with Acme', at: at(9, '15:00'), end: at(9, '16:00'), p: [['a1', 'attendee']] }], items: [
    sys('n1', '30-Min Meeting with Ann Reply', 'Customer Info Name : Ann'),
    sys('n2', 'In person meeting with Acme', '12 Main Street, Suite 4'),
    sys('n3', 'Canceled: In Person Meeting with Acme', 'Moving this one.'),
    sys('n4', 'Intro call', '________________________________________________ Join on your computer'),
    sys('n5', 'Reminder: Your appointment at 3 PM', 'See you then.'),
    sys('n6', 'Re: In person meeting with Acme', 'Thank you for hosting us today.'),
    sys('n7', 'RE: Pricing', '________________________________________________\nMicrosoft Teams meeting\nJoin the meeting now'),
  ] };
  assert.deepEqual(mailDays(auto, matchPeople({ people }, contacts), NOW), [{ zid: '100', day: '2026-12-08', n: 2, by: 'Shruti' }], 'a call link pasted into a reply is a person writing too');
  /* a shared mailbox the bot knows only by its address reads by its short name, never the address */
  const shared = [...people, { id: 'box', name: 'info@ourfirm.example', rel: 'internal' }];
  const one = mailDays({ people: shared, items: [mail('s1', 8, '15:00', 'box', ['a1'], 'A note from the shared mailbox.')] }, matchPeople({ people: shared }, contacts), NOW);
  assert.deepEqual(one, [{ zid: '100', day: '2026-12-08', n: 1, by: 'info@' }]);
});

/* Dec 27, 2026: whose move a message is, and what got done in a week */
const mail = (id, d, from, to, text, o = {}) => ({ id, src: 'm365_mail', at: at(d), from, p: [[from, 'sender'], ...to.map((x) => [x, 'to']), ...(o.cc || []).map((x) => [x, 'cc'])], title: o.title || 'Plans', text, ...o });
const chat = (id, d, h, from, ck, text) => ({ id, src: 'whatsapp', at: at(d, h), from, ck, p: [[from, 'sender']], text });
test('touchAll: a message names which of us it was written to', () => {
  const feed = { people, items: [
    mail('m1', 8, 'a1', ['me', 'tm'], 'Could you both look at this?', { cc: ['tm'] }), mail('m2', 8, 'e1', ['b1'], 'Any news on the draft?', { cc: ['me'] }),
    chat('w0', 7, '10:00', 'tm', 'k1', 'Sharing the outline now'), chat('w1', 8, '11:00', 'b1', 'k1', 'When can we talk about it?'),
  ] };
  const by = Object.fromEntries(touchAll(feed, matchPeople(feed, contacts), NOW).map((x) => [x.key, x.in && x.in.to]));
  assert.deepEqual(by['z:100'], ['Mack', 'Shruti'], 'an email names its readers');
  assert.equal(by['z:104'], undefined, 'being on copy is not being asked');
  assert.deepEqual(by['z:101'], ['Shruti'], 'a chat is with whoever of us wrote in it last');
});

test('weekTally: people and not messages, for each of us and the team, a week at a time', () => {
  const feed = { people, items: [
    mail('m1', 7, 'me', ['a1'], 'Here is the plan'), mail('m2', 8, 'me', ['a1'], 'And the figures'), mail('m3', 8, 'me', ['e1'], 'Hello again'), mail('m4', 9, 'tm', ['a1'], 'One more thing'),
    mail('m5', 9, 'a1', ['me'], 'Thank you both'), mail('m6', 2, 'me', ['e1'], 'The week before'),
    mail('n1', 9, 'me', ['b1'], 'Invitation', { title: 'Accepted: Plans' }), { ...mail('g1', 9, 'me', ['b1'], 'To everyone'), crowd: 1 }, mail('g2', 9, 'me', people.filter((p) => /^g/.test(p.id)).map((p) => p.id), 'To a list'),
  ] };
  const rows = weekTally(feed, matchPeople(feed, contacts), NOW);
  const of = (week, by) => { const r = rows.find((x) => x.week === week && x.by === by); return r ? [r.wrote, r.back] : null; };
  assert.deepEqual(of('2026-12-07', ''), [2, 1]); assert.deepEqual(of('2026-12-07', 'Mack'), [2, 1]); assert.deepEqual(of('2026-12-07', 'Shruti'), [1, 0]);
  assert.deepEqual(of('2026-11-30', 'Mack'), [1, 0]);
  assert.ok(rows.every((r) => Object.keys(r).sort().join() === 'back,by,week,wrote'), 'counts and first names, nothing else');
  assert.deepEqual(weekTally({ people, items: [] }, new Map(), NOW), []);
});
