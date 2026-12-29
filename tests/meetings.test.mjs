/* Every meeting once, whichever apps saw it: the connectors, what joins their records (integration/meetings.mjs) and the one
   rule the page counts by (artifact/meetings.js). Synthetic records only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ctDay } from '../integration/common.mjs';
import { allMeetings, CONNECTORS, meetingsLine, NEAR } from '../integration/meetings.mjs';
import { matchPeople } from '../integration/match.mjs';

const require = createRequire(import.meta.url);
const A = require('../artifact/apps.js');
const M = require('../artifact/meetings.js');

const NOW = Date.parse('2026-12-10T12:00:00Z');
const at = (d, h = '15:00') => `2026-12-${String(d).padStart(2, '0')}T${h}:00.000Z`;
const contacts = [
  { id: '100', Full_Name: 'Ana Ruiz', Email: 'ana@northwind.test', Account_Name: { name: 'Northwind LLC', id: '9' } },
  { id: '101', Full_Name: 'Bo Chen', Email: null, Personal_Email: 'bo@personal.test', Account_Name: { name: 'Cedar Works', id: '8' } },
  { id: '104', Full_Name: 'Eli Stone', Email: null, Account_Name: { name: 'Granite Partners Inc', id: '6' } },
];
const people = [
  { id: 'me', name: 'Mack Akhani', rel: 'self' },
  { id: 'tm', name: 'Shruti S', rel: 'internal' },
  { id: 'a1', name: 'Ana Ruiz', rel: 'client', org: 'Northwind', zoho_id: '100', ids: [] },
  { id: 'a2', name: 'ana@northwind.test', rel: 'partner', zoho_lead: '555', ids: [['email', 'ana@northwind.test']] },
  { id: 'b1', name: 'Bo', rel: 'unknown', ids: [['email', 'BO@personal.test']] },
  { id: 'e1', name: 'Eli Stone', rel: 'prospect', org: 'Granite Partners', ids: [] },
  { id: 'r1', name: 'Ravi Stonebrook', rel: 'unknown', org: 'Northwind', ids: [['email', 'ravi@northwind.test']] },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'g' + i, name: 'Guest ' + i, rel: 'third_party_vendor', ids: [] })),
];
const quiet = { lines: [], log(l) { quiet.lines.push(l); } };
const make = (raw, opt = {}) => {
  const history = { people, items: [], meetings: [], ...(raw.history || {}) };
  quiet.lines = [];
  return allMeetings({ ...raw, history }, { contacts, match: matchPeople(history, contacts), nowMs: NOW, log: quiet.log, ...opt });
};
const mt = (id, box, title, when, p, extra = {}) => ({ id, box, title, at: when, p, external: true, ...extra });
const ev = (id, z, when, extra = {}) => ({ id, Who_Id: { id: z }, Start_DateTime: when, Meeting_Status: 'Scheduled', ...extra });
const rec = (id, title, when, min, p, text, extra = {}) => ({ id, src: 'fireflies', kind: 'call', at: when, end: new Date(Date.parse(when) + min * 6e4).toISOString(), title, p: p.map((x) => [x, 'attendee']), text, ...extra });
const talk = 'Mack Akhani: Good to see you, how is the yard?\nAna Ruiz: Busy, but good. Shall we start?\nMack Akhani: Yes, let us start with the plan.';
const alone = 'Mack Akhani: Hello? I will wait another minute.\nMack Akhani: They have not joined, so I will write to them.';
const note = (id, z, when, body) => ({ id, Parent_Id: { id: z }, Note_Title: 'Conversation note: Someone', Note_Content: body, Created_Time: when });
const rule = (rows, id, o = {}) => M.meetingsOf(rows, id, { now: NOW, day: ctDay, ...o });
const words = (row) => row.seen.map((s) => s.src);

test('one meeting on two calendars, in Zoho, on a recording and in a note is one row with each app’s word on it', () => {
  const { rows, brought } = make({
    history: {
      meetings: [mt('m1', 'mack@us.test', 'Northwind check in', at(3), ['a1', 'r1'], { end: at(3, '15:30') }), mt('m2', 'info@us.test', 'Northwind check in', at(3), ['a2'], { end: at(3, '15:30') })],
      items: [rec('f1', 'Northwind check in', at(3, '15:04'), 28, ['a1', 'me'], talk)],
    },
    meetings: [ev('z1', '100', '2026-12-03T09:00:00-06:00', { Event_Title: 'Check in with Ana', Meeting_Status: 'Completed' })],
    ff_summaries: [{ key: 'FF9|100', zid: '100', ff: 'FF9', at: at(3, '15:04'), title: 'Northwind check in', mins: 28 }],
    contact_notes: [note('n1', '100', '2026-12-03T17:00:00-06:00', 'Dec 3, 2026: We met Ana on a call and agreed the plan. Next: we send the plan.')],
  });
  assert.equal(rows.length, 1);
  const [m] = rows;
  assert.deepEqual(words(m).sort(), ['bot_note', 'fireflies', 'outlook', 'zoho']);
  assert.deepEqual(m.z, ['100'], 'the person the bot holds twice is one');
  assert.equal(m.at, '2026-12-03T15:00:00Z', 'the calendar’s own hour');
  assert.equal(m.title, 'Northwind check in');
  const by = Object.fromEntries(m.seen.map((s) => [s.src, s]));
  assert.equal(by.outlook.cals, 'info,mack');
  assert.deepEqual([by.zoho.id, by.zoho.state, by.zoho.done, by.zoho.title], ['z1', 'Completed', true, 'Check in with Ana']);
  assert.deepEqual([by.fireflies.ff, by.fireflies.call, by.fireflies.mins], ['FF9', 'f1', 28], 'the transcript and Fireflies’ own summary are one recording');
  assert.equal(by.bot_note.id, 'n1');
  const r = rule(rows, '100');
  assert.deepEqual([...r.held.keys()], ['2026-12-03']);
  assert.deepEqual([r.list[0].zoho, r.list[0].outlook, r.list[0].fireflies, [...r.list[0].cals]], [true, true, true, ['info', 'mack']]);
  assert.deepEqual(Object.fromEntries(Object.entries(brought).map(([k, b]) => [k, b.n])), { outlook: 1, zoho: 1, fireflies: 1, bot_note: 1 });
  assert.match(meetingsLine({ rows, brought }), /^Meetings: 1 from Outlook 1, Zoho 1, Fireflies 1, Conversation notes 1; 1 were seen by more than one of them\.$/);
  assert.doesNotMatch(meetingsLine({ rows, brought }), /Ana|Northwind/, 'the log is public');
});

test('a calendar: copies of one entry, a cancelled copy, a crowd, a title that goes out only with a Contact on it, and the days around today', () => {
  const { rows } = make({ history: { meetings: [
    mt('m1', 'mack@us.test', 'Northwind check in', at(10), ['a2', 'r1'], { end: at(10, '15:30') }),
    mt('m2', 'info@us.test', 'Canceled: Northwind check in', at(10), ['a2', 'r1'], { end: at(10, '15:30'), cancelled: true }),
    mt('m3', 'mack@us.test', 'Northwind check in', at(3), ['a1']),
    mt('m4', 'mack@us.test', 'Northwind check in', '2026-11-26T15:00:00.000Z', ['a1']),
    mt('m5', 'mack@us.test', 'Canceled: Lunch', at(11), ['e1'], { cancelled: true }),
    mt('m6', 'mack@us.test', 'Internal: Sales review', at(11, '14:00'), ['r1']),
    mt('m7', 'mack@us.test', 'In Person: coffee', at(12), ['r1']),
    mt('m8', 'mack@us.test', 'Holiday party', at(12, '23:00'), Array.from({ length: 9 }, (_, i) => 'g' + i)),
    mt('m9', 'mack@us.test', 'Team only', at(11, '16:00'), ['tm']),
    mt('m0', 'mack@us.test', 'Somebody else, far away', '2027-02-01T15:00:00.000Z', ['r1']),
    mt('mt', 'mack@us.test', 'Town hall', at(5), ['e1', 'g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6']),
  ] } });
  const on = (d, h = '15:00') => rows.filter((r) => r.at === at(d, h).slice(0, 19) + 'Z');
  assert.equal(on(10).length, 1, 'two copies are one meeting');
  const [today] = on(10);
  assert.deepEqual([today.title, today.series, today.seen[0].cals, today.seen[0].off], ['Northwind check in', true, 'info,mack', undefined], 'one copy still stands, and the same title on three days is a recurring call');
  assert.deepEqual(today.people.map((p) => [p.zid, p.name, p.lead]), [['100', 'Ana at northwind.test', false], [null, 'Ravi Stonebrook', false]]);
  assert.equal(on(11)[0].seen[0].off, true, 'cancelled on every copy');
  const inside = on(11, '14:00')[0];
  assert.deepEqual([inside.internal, inside.title, inside.z.length], [true, undefined, 0], 'no Contact on it, so no title leaves');
  assert.equal(on(12)[0].mode, 'in_person');
  assert.deepEqual([on(12, '23:00')[0].n, on(12, '23:00')[0].people.length], [9, 8]);
  assert.equal(on(11, '16:00').length, 0, 'nobody from outside');
  assert.equal(rows.some((r) => r.at.startsWith('2027')), false, `with nobody from Zoho on it a meeting is kept only ${NEAR.back} days back and ${NEAR.ahead} ahead`);
  assert.equal(rows.filter((r) => r.at.startsWith('2026-11-26')).length, 1, 'with a Contact on it, always');
  /* a crowd is a meeting with nobody in particular */
  const hall = on(5)[0];
  assert.deepEqual([hall.seen[0].z, hall.seen[0].also], [[], ['104']]);
  assert.equal(rule(rows, '104').held.size, 0);
  /* the whole of what one entry may say */
  const known = new Set(['id', 'at', 'end', 'title', 'mode', 'place', 'internal', 'series', 'z', 'people', 'n', 'seen']);
  rows.forEach((r) => Object.keys(r).forEach((k) => assert.ok(known.has(k), k)));
});

test('the bot’s own list of B2B meetings adds the place, and a partner named only in the subject', () => {
  const { rows } = make({
    history: { meetings: [mt('m1', 'mack@us.test', 'Coffee with Eli Stone', at(4), ['r1']), mt('m2', 'hemang@us.test', 'Northwind lunch', at(4, '18:00'), ['a1'])] },
    b2b_cal: [
      { Zoho_Id: '104', at: '2026-12-04T15:00:00Z', cancelled: false, cals: 'mack', by: 'name', mode: null, place: null },
      { Zoho_Id: '100', at: '2026-12-04T18:00:00Z', cancelled: false, cals: 'hemang', by: 'email', mode: 'in_person', place: 'Cafe on Elm' },
      { Zoho_Id: '101', at: null, cancelled: null, cals: 'mack', by: null },
      { Zoho_Id: '101', at: '2026-12-02T16:00:00Z', cancelled: 'true', cals: 'info', by: 'email' },
    ],
  });
  assert.deepEqual(rows.map((r) => [r.at, r.z]), [['2026-12-02T16:00:00Z', ['101']], ['2026-12-04T15:00:00Z', ['104']], ['2026-12-04T18:00:00Z', ['100']]], 'a partner checked with nothing found is no meeting');
  assert.equal(rule(rows, '104').held.size, 1, 'his entry holds only another guest, and the subject names him');
  assert.deepEqual([rows[2].mode, rows[2].place], ['in_person', 'Cafe on Elm']);
  /* the booking's own copy, with another title and nobody on it, stands on Mack's calendar after the other was cancelled */
  const two = make({ history: { meetings: [mt('m1', 'info@us.test', 'Canceled: Northwind lunch', at(4), ['a1', 'e1'], { cancelled: true }), mt('m2', 'mack@us.test', 'Ana Ruiz and Mack Akhani', at(4), ['me'])] }, b2b_cal: [{ Zoho_Id: '100', at: '2026-12-04T15:00:00Z', cancelled: false, cals: 'info,mack', by: 'email', mode: 'online' }] }).rows;
  assert.deepEqual([two.length, two[0].mode], [1, 'online']);
  assert.deepEqual([...rule(two, '100').held.keys()], ['2026-12-04'], 'hers stands');
  assert.equal(rule(two, '104').held.size, 0, 'and the other guest was only on the one that was cancelled');
  const off = rule(rows, '101');
  assert.deepEqual([off.held.size, off.off], [0, 1]);
});

test('Zoho’s three lists are one: each meeting once, with whatever any of the three says', () => {
  const one = ev('z1', '100', at(2), { Meeting_Status: 'Completed' });
  const { rows, brought } = make({
    meetings: [one, ev('z2', '101', at(8))],
    b2b_meetings: [{ Who_Id: { id: '100' }, id: 'z1', Start_DateTime: at(2), End_DateTime: at(2, '15:45'), Meeting_Status: 'Completed' }],
    fn_events: [{ id: 'z1', Who_Id_id: '100', Start_DateTime: at(2), Event_Title: 'Yard walk', Venue: 'North yard', Meet_Mode: 'in_person' }, { id: 'z3', Who_Id: null, Start_DateTime: at(2) }],
  });
  assert.equal(brought.zoho.n, 2, 'one with nobody linked is a meeting with nobody we know');
  assert.deepEqual([rows[0].end, rows[0].title, rows[0].place, rows[0].seen[0].done], ['2026-12-02T15:45:00Z', 'Yard walk', 'North yard', true]);
  /* only Zoho holds it and nobody marked it Completed: it counts once a teammate says it took place */
  assert.equal(rule(rows, '101').held.size, 0);
  assert.deepEqual(rule(rows, '101').log.open.map((x) => x.s.id), ['z2']);
  assert.equal(rule(rows, '101', { said: (d) => d === '2026-12-08' }).held.size, 1);
});

test('a recording: five minutes or more, joined to the meeting it began in, and Fireflies’ list decides over the history that day', () => {
  const { rows } = make({
    history: {
      meetings: [mt('m1', 'mack@us.test', 'Planning', at(3), ['a1'], { end: at(3, '16:00') })],
      items: [
        rec('f1', 'Zoom call', at(3, '15:40'), 20, ['a1', 'me'], talk), /* they started late, on another title */
        rec('f2', 'Short one', at(4), 3, ['a1', 'me'], talk),
        rec('f3', 'With Bo', at(5), 30, ['b1', 'me'], talk.replaceAll('Ana Ruiz', 'Bo')),
      ],
    },
    b2b_ff: [{ Zoho_Id: '101', at: '2026-12-05T15:01:00Z', held: false, minutes: 2, by: 'email' }],
    ff_summaries: [{ key: 'x|104', zid: '104', ff: 'x', at: at(6), title: 'Intro', mins: '' }, { key: 'y|104', zid: '104', ff: 'y', at: at(7), title: 'Dropped', mins: 2 }],
  });
  assert.equal(rows.filter((r) => r.at.startsWith('2026-12-03')).length, 1, 'a recording that starts while the calendar says they are meeting is that meeting');
  assert.deepEqual([...rule(rows, '100').held.keys()], ['2026-12-03'], 'three minutes are a call that never started');
  assert.equal(rule(rows, '101').held.size, 0, 'the list from Fireflies says it was not held');
  assert.deepEqual([...rule(rows, '104').held.keys()], ['2026-12-06'], 'with no length known, a call Fireflies summarized counts');
});

test('calls imported by hand count for everyone but the B2B partners, as they always have', () => {
  const { rows } = make({ fn_ff_meetings: [{ id: 'h1', date: at(1), title: 'Old intro', minutes: 25 }, { id: 'h2', date: at(2), title: 'Too short', minutes: 2 }], fn_ff_links: [{ meeting: 'h1', person: '104' }, { meeting: 'h2', person: '104' }, { meeting: 'h1', person: 'not an id' }] });
  assert.equal(rule(rows, '104').held.size, 0);
  assert.deepEqual([...rule(rows, '104', { hand: true }).held.keys()], ['2026-12-01']);
});

test('a day nobody came, a day a note says was missed, and what the team said', () => {
  const { rows } = make({
    history: {
      meetings: [mt('m1', 'mack@us.test', 'Intro', at(7), ['e1'], { end: at(7, '15:30') }), mt('m2', 'mack@us.test', 'Second try', at(8), ['e1'], { end: at(8, '15:30') }), mt('m3', 'mack@us.test', 'With Ana', at(8, '19:00'), ['a1'])],
      items: [rec('f1', 'Intro', at(7, '15:01'), 9, ['e1', 'me'], alone)],
    },
    contact_notes: [note('n1', '100', '2026-12-08T17:00:00-06:00', 'Dec 8, 2026: Ana asked us to reschedule and the call did not happen. Next: we send two new times.')],
  });
  const out = M.rulesOut(rows, ctDay);
  assert.deepEqual([...out.solo], ['104|2026-12-07'], 'one voice on it, and it is ours');
  assert.deepEqual([...out.missed], ['100|2026-12-08']);
  const gone = (z) => (day, h) => (h.zoho ? false : out.solo.has(`${z}|${day}`) || (!h.fireflies && out.missed.has(`${z}|${day}`)));
  assert.deepEqual([...rule(rows, '104', { gone: gone('104') }).held.keys()], ['2026-12-08']);
  assert.equal(rule(rows, '100', { gone: gone('100') }).held.size, 0);
  assert.deepEqual(rows.find((r) => r.at.startsWith('2026-12-07')).seen.find((s) => s.src === 'fireflies').solo, ['104']);
  /* Fireflies' own list can put more people on a recording than the history knows: one whose voice is on it was there */
  const more = make({ history: { items: [rec('f1', 'Planning', at(7), 30, ['e1', 'me'], 'Mack Akhani: Eli never joined.\nBo Chen: Then let us plan without him.', { sum: 'Eli Stone did not join the call. Mack and Bo planned the week.' })] },
    ff_summaries: ['100', '101', '104'].map((z) => ({ key: 'x|' + z, zid: z, ff: 'x', at: at(7), title: 'Planning', mins: 30 })) }).rows;
  assert.deepEqual(more[0].seen[0].solo.sort(), ['100', '104'], 'Bo spoke; nobody else from outside did');
  assert.deepEqual([...M.rulesOut(more, ctDay).solo].sort(), ['100|2026-12-07', '104|2026-12-07']);
  /* another recording with somebody on it that day settles it */
  const two = make({ history: { items: [rec('f1', 'Intro', at(7, '15:01'), 9, ['e1', 'me'], alone), rec('f2', 'Intro again', at(7, '18:00'), 20, ['e1', 'me'], talk.replaceAll('Ana Ruiz', 'Eli Stone'))] } });
  assert.equal(M.rulesOut(two.rows, ctDay).solo.size, 0);
});

test('what is next: booked in Zoho or on a calendar, however far, and never a cancelled one', () => {
  const { rows } = make({ history: { meetings: [mt('m1', 'mack@us.test', 'Canceled: Lunch', at(11), ['a1'], { cancelled: true }), mt('m2', 'mack@us.test', 'Review', '2027-02-01T15:00:00.000Z', ['a1'])] }, meetings: [ev('z1', '100', at(20))] });
  assert.equal(rule(rows, '100').next, Date.parse(at(20)));
  assert.equal(rule(rows, '100', { now: Date.parse(at(21)) }).next, Date.parse('2027-02-01T15:00:00Z'));
  assert.equal(rule(rows, '101').next, null);
});

test('two people met at the same hour are two meetings, and one title on two calendars is one', () => {
  const { rows } = make({ history: { meetings: [mt('m1', 'mack@us.test', 'Call with Ana', at(3), ['a1']), mt('m2', 'hemang@us.test', 'Call with Bo', at(3, '15:05'), ['b1']), mt('m3', 'info@us.test', 'Partner table', at(4), ['a1']), mt('m4', 'mack@us.test', 'Partner table', at(4, '15:10'), ['b1'])] } });
  assert.deepEqual(rows.map((r) => [r.at.slice(0, 10), r.z]), [['2026-12-03', ['100']], ['2026-12-03', ['101']], ['2026-12-04', ['100', '101']]]);
});

test('a new calendar and a new recorder need a line in apps.js and a connector, and nothing else', () => {
  /* the line in artifact/apps.js */
  A.APPS.madeup_calendar = { kind: 'meeting', say: 'Meeting', name: 'Madeup Calendar', held: 'calendar' };
  A.APPS.madeup_recorder = { kind: 'call', say: 'Call', name: 'Madeup Recorder', held: 'recording' };
  try {
    /* the connector: how it says things, in our words */
    const calendar = { app: 'madeup_calendar', read: () => [{ id: 'g1', src: 'madeup_calendar', kind: 'meeting', at: Date.parse(at(3)), end: Date.parse(at(3, '15:30')), title: 'Kickoff', who: ['104'], cals: ['mack'], off: false }] };
    const recorder = { app: 'madeup_recorder', read: () => [{ id: 'o1', src: 'madeup_recorder', kind: 'call', at: Date.parse(at(3, '15:02')), title: 'Kickoff', who: ['104'], mins: 25 }, { id: 'o2', src: 'madeup_recorder', kind: 'call', at: NaN, who: ['104'], mins: 25 }] };
    const { rows, brought } = make({ meetings: [ev('z1', '104', at(3))] }, { connectors: [...CONNECTORS, calendar, recorder] });
    assert.equal(rows.length, 1, 'joined to what Zoho holds of the same meeting');
    assert.deepEqual(words(rows[0]).sort(), ['madeup_calendar', 'madeup_recorder', 'zoho']);
    const r = rule(rows, '104');
    assert.deepEqual([r.held.size, r.list[0].outlook, r.list[0].fireflies], [1, true, true], 'its word is worth what any calendar’s and any recorder’s is');
    assert.deepEqual([brought.madeup_recorder.n, brought.madeup_recorder.bad], [1, 1], 'a record with no time is left out and counted');
    assert.match(meetingsLine({ rows, brought }), /Madeup Recorder 1 \(1 left out\)/);
  } finally { delete A.APPS.madeup_calendar; delete A.APPS.madeup_recorder; }
});

test('a source that fails costs its own records and nothing else, and the log says so', () => {
  const broken = { app: 'outlook', read: () => { throw new Error('the format changed'); } };
  const { rows, brought } = make({ meetings: [ev('z1', '100', at(3), { Meeting_Status: 'Completed' })] }, { connectors: CONNECTORS.map((c) => (c.app === 'outlook' ? broken : c)) });
  assert.equal(rows.length, 1);
  assert.equal(brought.outlook.failed, 'the format changed');
  assert.match(quiet.lines.join('\n'), /::warning::Meetings from Outlook could not be read \(the format changed\)/);
  /* nothing at all is an answer, not an error */
  assert.deepEqual(make({}).rows, []);
});

test('the same records in any order give the same list, and a row keeps its id from one build to the next', () => {
  const raw = {
    history: { meetings: [mt('m1', 'mack@us.test', 'Check in', at(3), ['a1']), mt('m2', 'info@us.test', 'Check in', at(3), ['a1']), mt('m3', 'mack@us.test', 'Lunch', at(4), ['e1'])], items: [rec('f1', 'Check in', at(3, '15:02'), 20, ['a1', 'me'], talk)] },
    meetings: [ev('z1', '100', at(3)), ev('z2', '104', at(4))],
  };
  const a = make(raw).rows;
  const b = make({ meetings: [...raw.meetings].reverse(), history: { meetings: [...raw.history.meetings].reverse(), items: raw.history.items } }).rows;
  assert.deepEqual(b.map((r) => [r.at, r.z, words(r).sort()]), a.map((r) => [r.at, r.z, words(r).sort()]));
  assert.equal(new Set(a.map((r) => r.id)).size, a.length);
  assert.deepEqual(make(raw).rows.map((r) => r.id), a.map((r) => r.id));
});
