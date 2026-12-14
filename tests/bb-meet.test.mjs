import test from 'node:test';
import assert from 'node:assert/strict';
import { bbMeetings, firstLast, BB_TITLE } from '../scripts/bb_meet.mjs';

const NOW = Date.parse('2026-12-14T18:00:00Z');
const bbTrack = [
  { kind: 'lead', s: 'ann-lee-1', n: 'Ann Lee, MBA', acc: 'hemang', lab: 'yes' },
  { kind: 'lead', s: 'zed-quorrim', n: 'Zed Quorrim', acc: 'arjun', lab: 'yes' },
  { kind: 'lead', s: 'pat-ruiz', n: 'Pat Ruiz', acc: 'deep', lab: 'ask' },
  { kind: 'lead', s: 'kim-oro', n: 'Dr. Kim Oro, PhD', acc: 'sneha', lab: 'yes' },
  { kind: 'handoff', s: 'ann-lee-1', n: 'Ann Lee', at: '2026-11-01' },
  { kind: 'month', acc: 'hemang', m: '2026-11', inv: 3 },
];
const contacts = [
  /* the lead's own record, by LinkedIn */
  { id: 'z-ann', Full_Name: 'Ann Lee', LinkedIn: 'https://www.linkedin.com/in/ann-lee-1/', Email: null },
  /* a booking's second record: whole name in Last Name, no LinkedIn */
  { id: 'z-pat-book', Full_Name: 'Pat Ruiz', First_Name: null, Last_Name: 'Pat Ruiz', Email: 'patr77@gmail.com' },
  /* Box Byte's own person */
  { id: 'z-own', Full_Name: 'Aaron Testa', Account_Name: { name: 'BoxByte', id: 'a1' }, Email: 'aaron@hugoleads.com' },
];
const feed = {
  people: [
    { id: 'p-us', name: 'Mack', rel: 'self' },
    { id: 'p-ann', name: 'Ann Lee', rel: 'prospect', ids: [['email', 'ann@acme.io']], zoho_id: 'z-ann' },
    { id: 'p-zed', name: 'zq.alpha@gmail.com', rel: 'unknown', ids: [['email', 'quorrim.z@gmail.com']] },
    { id: 'p-own', name: 'Aaron Testa', rel: 'partner', ids: [['email', 'aaron@hugoleads.com']] },
    { id: 'p-kim', name: 'Kim Oro', rel: 'unknown', ids: [['email', 'k@oro.health']] },
  ],
  meetings: [
    /* Ann: held, two copies of one meeting */
    { box: 'mack@techtranspire.com', title: 'BB: 30 - Min Meeting with Ann Lee', at: '2026-11-06T18:00:00Z', p: ['p-ann'] },
    { box: 'info@techtranspire.com', title: 'BB: 30 - Min Meeting with Ann Lee', at: '2026-11-06T18:00:00Z', p: ['p-ann'] },
    /* Ann: a later one cancelled on every copy */
    { box: 'info@techtranspire.com', title: 'Canceled: BB: 30 - Min Meeting with Ann Lee', at: '2026-11-10T20:00:00Z', p: ['p-ann'], cancelled: true },
    /* Zed: first name only in the title, a mailbox that reads as the last name */
    { box: 'mack@techtranspire.com', title: 'BB: 30 - Min Meeting with Zed', at: '2026-12-01T22:30:00Z', p: ['p-zed'] },
    /* Box Byte's own person: never a lead, never unmatched */
    { box: 'mack@techtranspire.com', title: 'BB: 30 - Min Meeting with Aaron Testa', at: '2026-11-10T20:00:00Z', p: ['p-own'] },
    /* a BB booking nobody in the records matches */
    { box: 'info@techtranspire.com', title: 'BB: 30 - Min Meeting with Someone Else', at: '2026-12-02T16:00:00Z', p: [] },
    /* Kim: ahead, matched by her own name on the invite */
    { box: 'mack@techtranspire.com', title: 'Intro call', at: '2026-12-17T22:30:00Z', p: ['p-kim'] },
  ],
  items: [
    { src: 'fireflies', title: 'BB: 30 - Min Meeting with Ann Lee', at: '2026-11-06T18:01:00Z', p: [['p-ann', 'attendee']] },
  ],
};
const zohoMeetings = [
  /* Pat: on the booking's second record, past, not marked Completed, nothing else saw it */
  { Who_Id: { id: 'z-pat-book', name: 'Pat Ruiz' }, Event_Title: 'BB: 30 - Min Meeting with Pat Ruiz', Start_DateTime: '2026-12-07T10:00:00-06:00', Meeting_Status: null },
  /* Box Byte's own person in Zoho */
  { Who_Id: { id: 'z-own', name: 'Aaron Testa' }, Event_Title: 'BB: 30 - Min Meeting with Aaron Testa', Start_DateTime: '2026-11-09T14:30:00-06:00', Meeting_Status: 'Completed' },
];

const rows = bbMeetings({ feed, contacts, zohoMeetings, ffSummaries: [], bbTrack, nowMs: NOW });
const of = (s) => rows.filter((r) => r.s === s);

test('names: degrees, honorifics and nicknames left out', () => {
  assert.equal(firstLast('Dr. Kim Oro, PhD'), 'kim oro');
  assert.equal(firstLast('Heather "Hezzie" Sell'), 'heather sell');
  assert.equal(firstLast('Ziad'), null);
  assert.ok(BB_TITLE.test('Canceled: BB: 30 - Min'));
  assert.ok(!BB_TITLE.test('BBQ with the team'));
});

test('one row per person per day, copies and the recording joined', () => {
  const ann = of('ann-lee-1');
  assert.equal(ann.length, 2);
  const held = ann.find((r) => r.day === '2026-11-06');
  assert.equal(held.state, 'held');
  assert.deepEqual(held.src, ['fireflies', 'outlook']);
  assert.deepEqual(held.cals, ['info', 'mack']);
  assert.equal(held.bb, true);
  assert.equal(ann.find((r) => r.day === '2026-11-10').state, 'cancelled');
});

test('a Box Byte booking is matched by a mailbox that reads as the last name', () => {
  const z = of('zed-quorrim');
  assert.equal(z.length, 1);
  assert.equal(z[0].state, 'held');
});

test('a meeting on a booking record matches the lead by name, and is not counted unconfirmed', () => {
  const p = of('pat-ruiz');
  assert.equal(p.length, 1);
  assert.equal(p[0].state, 'unconfirmed');
  assert.equal(p[0].zid, 'z-pat-book');
});

test('a meeting ahead is booked', () => {
  const k = of('kim-oro');
  assert.equal(k.length, 1);
  assert.equal(k[0].state, 'booked');
});

test('Box Byte’s own people are never a lead, and a stray BB booking is listed as unmatched', () => {
  assert.ok(!rows.some((r) => /aaron/i.test(String(r.name))));
  const u = rows.filter((r) => r.kind === 'unmatched');
  assert.equal(u.length, 1);
  assert.equal(u[0].name, 'Someone Else');
});

test('no title, address or link leaves the build', () => {
  const text = JSON.stringify(rows);
  assert.ok(!/@|https?:|Min Meeting|Intro call/.test(text));
});

test('the tab counts met and booked, and asks for Priority 1 after a meeting', async () => {
  globalThis.window = globalThis.window || {};
  const mod = await import('../artifact/bbtrack.js').catch(() => null);
  const API = (mod && (mod.default || mod)) || globalThis.window.CC_BBTRACK;
  if (!API || !API.build) return; /* the view is browser-only where no module export exists */
  const qa = [{ id: 'z-ann', name: 'Ann Lee', li_slug: 'ann-lee-1', tags: 'BoxByte', priority: '3' }];
  const d = API.build(bbTrack.map((r) => (r.kind === 'lead' ? { ...r, no: 1, ni: 1, li: '2026-11-01T00:00:00Z' } : r)), qa, [], [], NOW, rows);
  assert.equal(d.metList.length, 2); /* Pat's meeting is unconfirmed, so not counted */
  assert.equal(d.bookedList.length, 1);
  const ann = d.prio.find((p) => p.s === 'ann-lee-1');
  assert.equal(ann.want, '1');
  assert.equal(d.metNoZoho.map((p) => p.s).sort().join(','), 'zed-quorrim');
});

test('names keep first and last word when credentials follow, in capitals or after a comma', () => {
  assert.equal(firstLast('Andrew D. Nguyen DC, MSPH, BCNCₙ'), 'andrew nguyen');
  assert.equal(firstLast('Santos Alcaraz Exec MBA, LSSMBB, CSSBB'), 'santos alcaraz');
  assert.equal(firstLast('Wesley (Wes) Stanfield'), 'wesley stanfield');
  assert.equal(firstLast('JOHN SMITH'), 'john smith');
});

test('meetings count only from Box Byte\'s first touch, and someone met before it is known, not Box Byte\'s', () => {
  const track = [
    { kind: 'lead', s: 'old-friend', n: 'Dana Velm', acc: 'hemang', fo: '2026-10-15T18:00:00Z', lab: 'yes' },
    { kind: 'lead', s: 'new-lead', n: 'Ravi Ostrander, PMP', acc: 'arjun', inv: '2026-10-01', fo: '2026-10-03T08:00:00Z', lab: 'yes' },
    { kind: 'lead', s: 'booked-lead', n: 'Santos Alcaraz Exec MBA, LSSMBB', acc: 'arjun', fo: '2026-12-04T10:00:00Z', lab: 'yes' },
  ];
  const fd = {
    people: [
      { id: 'p-dana', name: 'Dana Velm', rel: 'friend', ids: [['email', 'dana@velm.co']] },
      { id: 'p-ravi', name: 'Ravi Ostrander', rel: 'prospect', ids: [['email', 'ravi@ost.io']] },
      { id: 'p-santos', name: 'santosalcaraz17@gmail.com', rel: 'unknown', ids: [['email', 'santosalcaraz17@gmail.com']] },
    ],
    meetings: [
      { box: 'mack@techtranspire.com', title: 'Catch up', at: '2026-03-12T15:00:00Z', p: ['p-dana'] },
      { box: 'mack@techtranspire.com', title: 'Catch up', at: '2026-11-20T15:00:00Z', p: ['p-dana'] },
      { box: 'success@techtranspire.com', title: 'Canceled: Intro', at: '2026-09-20T15:00:00Z', p: ['p-ravi'], cancelled: true },
      { box: 'info@techtranspire.com', title: 'Intro', at: '2026-10-28T15:00:00Z', p: ['p-ravi'] },
      { box: 'mack@techtranspire.com', title: 'BB: 30 - Min Meeting with Santos Alcaraz', at: '2026-12-17T22:30:00Z', p: ['p-santos'] },
    ],
    items: [],
  };
  const rows = bbMeetings({ feed: fd, contacts: [], zohoMeetings: [], ffSummaries: [], bbTrack: track, nowMs: NOW });
  const meets = rows.filter((r) => r.kind === 'meet');
  assert.deepEqual(rows.filter((r) => r.kind === 'known').map((r) => [r.s, r.day, r.touch]), [['old-friend', '2026-03-12', '2026-10-15']]);
  assert.ok(!meets.some((r) => r.s === 'old-friend'), 'an existing relationship is not counted');
  assert.deepEqual(meets.filter((r) => r.s === 'new-lead').map((r) => r.day), ['2026-10-28'], 'a meeting before the first touch is left out');
  assert.deepEqual(meets.filter((r) => r.s === 'booked-lead').map((r) => [r.day, r.state]), [['2026-12-17', 'booked']]);
  assert.equal(rows.filter((r) => r.kind === 'unmatched').length, 0, 'a name with credentials still matches its BB booking');
  assert.ok(meets.every((r) => r.cals.every((c) => ['info', 'mack', 'hemang', 'shruti'].includes(c))), 'only team mailboxes are calendars');
});
