import test from 'node:test';
import assert from 'node:assert/strict';
import { calAll, calInPerson, callDays, callSolo, ctDay, deriveAll, mailDays, matchPeople, rowsOf, showName, speakersOf, touchAll } from '../scripts/feed_derive.mjs';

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
    { id: 'k1', iid: 'i8', owner: 'tm', text: 'Send the proposal to Ravi', status: 'open', at: at(9) },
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
  assert.deepEqual(ravi.promises.map((p) => p.id), ['k1']);
  assert.equal(by['z:104'].call, at(8));
  assert.equal(by['p:g0'], undefined, 'a group message and a party make no row');
});

test('deriveAll and the small helpers', () => {
  const d = deriveAll({ people, items: [], meetings: [], commitments: [] }, contacts, NOW);
  assert.deepEqual(d.cal_all, []);
  assert.deepEqual(d.touch_all, []);
  assert.equal(d.matched.email, 2);
  assert.equal(showName({ name: 'sanket.t@iconflux.test' }), 'Sanket at iconflux.test');
  assert.deepEqual(rowsOf({ data: { data: [{ id: 1 }] } }), [{ id: 1 }]);
  assert.deepEqual(rowsOf(null), []);
});

test('the bot\u2019s second copy of a person, under an address, is the same person only on a shared meeting at their company', () => {
  const contacts = [
    { id: '1', Full_Name: 'Katrina Lieber', Email: 'katrina@3ssuccess.example', Account_Name: { name: '3S Success Consulting' } },
    { id: '2', Full_Name: 'Hernan Squizziato', Email: null, Account_Name: { name: 'Quantivex' } },
    { id: '3', Full_Name: 'Hugo Other', Email: null, Account_Name: { name: 'Quantivex' } },
  ];
  const feed = { people: [
    { id: 'me', name: 'Mack', rel: 'self' },
    { id: 'a', name: 'Katrina Lieber', rel: 'partner', zoho_id: '1' }, { id: 'a2', name: 'klieber@3s-success.com', rel: 'unknown', zoho_lead: 'L1' },
    { id: 'b', name: 'Hernan Squizziato', rel: 'partner', zoho_id: '2' }, { id: 'b2', name: 'h@quantivex.com', rel: 'unknown' },
    { id: 'c', name: 'jane@quantivex.com', rel: 'unknown' }, { id: 'd', name: 'klieber@gmail.com', rel: 'unknown' }, { id: 'e', name: 'klieber@othercorp.com', rel: 'unknown' },
    { id: 'f', name: 'h@quantivex.com', rel: 'unknown' }, { id: 'g', name: 'Hugo Other', rel: 'partner', zoho_id: '3' },
  ], meetings: [
    { id: 'm1', at: '2026-12-10T15:30:00Z', p: ['a', 'a2', 'd', 'e'] },
    { id: 'm2', at: '2026-12-10T16:00:00Z', p: ['b', 'b2', 'c'] },
    { id: 'm3', at: '2026-12-11T16:00:00Z', p: ['b', 'g', 'f'] }, /* two Contacts the address could be: neither */
  ] };
  const m = matchPeople(feed, contacts);
  assert.deepEqual(m.get('a2'), { zid: '1', by: 'alias' });
  assert.deepEqual(m.get('b2'), { zid: '2', by: 'alias' });
  for (const k of ['c', 'd', 'e', 'f']) assert.equal(m.has(k), false, k);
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
  ] };
  assert.deepEqual(mailDays(auto, matchPeople({ people }, contacts), NOW), [{ zid: '100', day: '2026-12-08', n: 1, by: 'Shruti' }]);
  /* a shared mailbox the bot knows only by its address reads by its short name, never the address */
  const shared = [...people, { id: 'box', name: 'info@ourfirm.example', rel: 'internal' }];
  const one = mailDays({ people: shared, items: [mail('s1', 8, '15:00', 'box', ['a1'], 'A note from the shared mailbox.')] }, matchPeople({ people: shared }, contacts), NOW);
  assert.deepEqual(one, [{ zid: '100', day: '2026-12-08', n: 1, by: 'info@' }]);
});
