import test from 'node:test';
import assert from 'node:assert/strict';
import { calAll, deriveAll, matchPeople, rowsOf, showName, touchAll } from '../scripts/feed_derive.mjs';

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
