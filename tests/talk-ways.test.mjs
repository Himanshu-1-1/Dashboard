// Where we talk with each person and how much (scripts/talk_ways.mjs). Everyone here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saidOn, talkWays, waysLine } from '../scripts/talk_ways.mjs';

const NOW = Date.parse('2026-12-29T18:00:00Z');
const people = [
  { id: 'u1', name: 'Mack Desk', rel: 'self' }, { id: 'u2', name: 'Shruti Desk', rel: 'internal' },
  { id: 'a', name: 'Dana Reyes', rel: 'partner', zoho_id: '100' }, { id: 'b', name: 'Priya Shah', rel: 'partner', zoho_id: '200' }, { id: 'c', name: 'Omar Beck', rel: 'partner' },
];
const contacts = [
  { id: '100', Full_Name: 'Dana Reyes', LinkedIn: 'https://www.linkedin.com/in/dana-reyes/' }, { id: '200', Full_Name: 'Priya Shah', LinkedIn: 'https://linkedin.com/in/Priya-Shah' },
  { id: '300', Full_Name: 'Lee Park', LinkedIn: null },
];
const match = new Map([['a', { zid: '100', by: 'bot' }], ['b', { zid: '200', by: 'bot' }]]);
let n = 0;
const item = (src, at, from, to, text = 'Some words here', more = {}) => ({ id: 'i' + (n += 1), src, kind: src === 'm365_mail' ? 'email' : 'message', at, from, p: [[from, 'sender'], ...[].concat(to).map((x) => [x, 'to'])], text, ...more });
const run = (o = {}) => talkWays({ match, contacts, nowMs: NOW, ...o, feed: { people, items: [], meetings: [], ...(o.feed || {}) } });
const of = (r, id) => (r.rows.find((x) => x.id === id) || { ways: [] }).ways;
const note = (id, zid, body, created = '2026-12-28T18:00:00Z') => ({ id, Parent_Id: { id: zid }, Note_Title: 'Conversation note: Somebody', Note_Content: body, Created_Time: created });

test('each platform has its own count, theirs apart from ours, and the newest stands first', () => {
  const r = run({ feed: { items: [
    item('whatsapp', '2026-12-20T17:00:00Z', 'u1', 'a', 'Are you around Thursday?'), item('whatsapp', '2026-12-20T17:05:00Z', 'a', 'u1', 'Yes, after two'), item('whatsapp', '2026-12-21T17:00:00Z', 'a', 'u1', 'Can we say three?'),
    item('m365_mail', '2026-12-28T17:00:00Z', 'u2', 'a', 'Here is the scope we spoke about.'),
    item('telegram', '2026-12-28T18:00:00Z', 'u1', 'a', 'Dana is a good fit'),
  ] } });
  assert.deepEqual(of(r, '100'), [{ k: 'email', n: 1, in: 0, on: '2026-12-28', by: 'us' }, { k: 'whatsapp', n: 3, in: 2, on: '2026-12-21', by: 'them' }], 'our own team chat is no contact with them');
});

test('what a calendar or a system sent, a community and a mailing are not messages, and two copies of one are one', () => {
  const same = { id: 'x', src: 'whatsapp', kind: 'message', at: '2026-12-22T17:00:30Z', p: [['a', 'sender']], text: 'Good morning all' };
  const r = run({ feed: { meetings: [{ id: 'm', title: 'Scope call', at: '2026-12-20T17:00:00Z', p: ['a'] }], items: [
    item('m365_mail', '2026-12-20T17:00:00Z', 'a', 'u1', 'x', { title: 'Automatic reply: Scope', auto: true }), item('m365_mail', '2026-12-20T17:00:00Z', 'u1', 'a', '', { title: 'Invitation: Scope call' }), item('m365_mail', '2026-12-20T17:00:00Z', 'u1', 'a', 'Where: online', { title: 'Scope call' }),
    { ...same, crowd: true, id: 'y', text: 'Hello everybody' }, same, { ...same, id: 'z', at: '2026-12-22T17:00:31Z' },
    item('m365_mail', '2026-12-23T17:00:00Z', 'a', 'u1', 'Thanks, reading it now'), item('m365_mail', '2026-12-23T17:00:00Z', 'a', 'u2', 'Thanks, reading it now'),
  ] } });
  assert.deepEqual(of(r, '100').map((w) => [w.k, w.n, w.in]), [['email', 1, 1], ['whatsapp', 1, 1]]);
});

test('one picture sent to several people in the same minute is a message to each of them, and one to a crowd of outsiders is to nobody', () => {
  const guests = ['g1', 'g2', 'g3'].map((id) => ({ id, name: `Guest ${id}`, rel: 'unknown' }));
  const r = talkWays({ match, contacts, nowMs: NOW, feed: { meetings: [], people: [...people, ...guests], items: [
    item('whatsapp', '2026-11-08T17:00:05Z', 'u1', 'a', ''), item('whatsapp', '2026-11-08T17:00:20Z', 'u1', 'b', ''),
    item('whatsapp', '2026-12-08T17:00:20Z', 'u1', ['a', 'g1', 'g2', 'g3'], 'Dinner is at seven'), item('whatsapp', '2026-12-09T17:00:20Z', 'u1', ['a', 'g1', 'g2'], 'Running late') ] } });
  assert.deepEqual(of(r, '100').map((w) => [w.n, w.on]), [[2, '2026-12-09']], 'three from outside is still a conversation, four is not, in Zoho or not'); assert.deepEqual(of(r, '200').map((w) => [w.n, w.on]), [[1, '2026-11-08']]);
});

test('one of our own people who is a contact too: what passes among us is our conversation with them, what they tell a client is ours', () => {
  const mate = { id: 'm', name: 'Lee Park', rel: 'internal', zoho_id: '300' }; const more = ['x1', 'x2', 'x3'].map((id) => ({ id, name: `Desk ${id}`, rel: 'internal' }));
  const r = talkWays({ match, contacts, nowMs: NOW, feed: { meetings: [], people: [...people, mate, ...more], items: [
    item('whatsapp', '2026-12-20T17:00:00Z', 'u1', 'm', 'Can you take the call?'), item('whatsapp', '2026-12-20T17:04:00Z', 'm', 'u1', 'Yes, joining now'),
    item('whatsapp', '2026-12-21T17:00:00Z', 'm', ['u1', 'u2', 'x1', 'x2', 'x3'], 'The deck is ready'), item('whatsapp', '2026-12-22T17:00:00Z', 'u1', ['m', 'u2', 'x1', 'x2', 'x3'], 'Thanks everyone'),
    item('whatsapp', '2026-12-23T17:00:00Z', 'm', ['a', 'u1'], 'Hello Dana, I will send the file'), item('m365_mail', '2026-12-24T17:00:00Z', 'm', 'u1', 'My notes from the call are attached.'), item('m365_mail', '2026-12-24T18:00:00Z', 'u1', 'm', '', { title: 'Accepted: Weekly' }),
    item('m365_mail', '2026-12-18T17:00:00Z', 'u1', ['a', 'm'], 'Hello Dana, copying Lee here.'), item('m365_mail', '2026-12-26T17:00:00Z', 'm', 'a', 'Hello Dana, nobody else is on this one.') ] } });
  assert.deepEqual(of(r, '300'), [{ k: 'email', n: 2, in: 1, on: '2026-12-24', by: 'them' }, { k: 'whatsapp', n: 4, in: 3, on: '2026-12-23', by: 'them' }], 'their messages in any chat we are in, our thanks to six people not');
  const phone = talkWays({ match, contacts, nowMs: NOW, feed: { meetings: [], people: [...people, mate], items: [{ ...item('whatsapp', '2026-12-20T17:00:00Z', 'm', [], 'In a group chat'), dir: 'inbound' }, { ...item('whatsapp', '2026-12-21T17:00:00Z', 'm', 'a', 'From their own phone'), dir: 'outbound' }] } });
  assert.deepEqual(of(phone, '300').map((w) => [w.n, w.on]), [[1, '2026-12-20']]);
  assert.deepEqual(of(r, '100'), [{ k: 'email', n: 2, in: 0, on: '2026-12-26', by: 'us' }, { k: 'whatsapp', n: 1, in: 0, on: '2026-12-23', by: 'us' }], 'what they told the client we said to the client');
});

test('LinkedIn is the export up to its day and the history after it, account by account', () => {
  const li = (day, from, to) => item('linkedin', `${day}T17:00:00Z`, from, to, `Said on ${day}`);
  const r = run({
    liDm: [{ contact_id: '100', msgs: 9, ours: 6, theirs: 3, last_in: '2026-12-01T10:00:00Z', last_out: '2026-12-02T10:00:00Z', as_of: '2026-12-21T22:00:00Z' }],
    twoway: [{ kind: 'export', who: 'mack', as_of: '2026-12-21' }, { kind: 'export', who: 'shruti', as_of: '2026-12-21' }, { kind: 'twoway', slug: 'dana-reyes', who: 'mack', n_in: 3, n_out: 5, last_in: '2026-12-01', last_out: '2026-12-02' }, { kind: 'twoway', slug: 'priya-shah', who: 'shruti', n_in: 2, n_out: 4, last_in: '2026-11-03', last_out: '2026-11-02' }],
    network: [{ url: 'https://www.linkedin.com/in/priya-shah', export_date: '2026-12-21', dm: JSON.stringify({ n_in: 2, n_out: 4, last_in: '2026-11-03', last_out: '2026-11-02' }) }],
    feed: { items: [li('2026-12-02', 'u1', 'a'), li('2026-12-23', 'u1', 'a'), li('2026-12-24', 'a', 'u1'), li('2026-12-24', 'u2', 'a')] },
  });
  assert.deepEqual(of(r, '100'), [{ k: 'linkedin', n: 12, in: 4, on: '2026-12-24', by: 'us', heard: '2026-12-24' }], '9 in the export, two of Mack’s since, and one from Shruti’s account');
  assert.deepEqual(of(r, '200'), [{ k: 'linkedin', n: 6, in: 2, on: '2026-11-03', by: 'them' }], 'one conversation in two lists is counted once');
});

test('the notes of a WhatsApp chat fill in where the history has less, and a community adds nobody', () => {
  const th = (o) => ({ zid: '100', group: false, one: true, internal: false, n: 9, ours_n: 5, theirs_n: 4, other_n: 0, last_ours: '2026-12-18T10:00:00Z', last_theirs: '2026-12-19T10:00:00Z', msgs: [], ...o });
  const r = run({ threads: [th({}), th({ zid: '200', group: true, one: false, ours_n: 20, theirs_n: 1, other_n: 400 }), th({ zid: '200', group: true, one: false, ours_n: 20, theirs_n: 3, other_n: 2 })], feed: { items: [item('whatsapp', '2026-12-20T17:00:00Z', 'a', 'u1')] } });
  assert.deepEqual(of(r, '100'), [{ k: 'whatsapp', n: 9, in: 4, on: '2026-12-20', by: 'them' }]);
  assert.deepEqual(of(r, '200'), [{ k: 'whatsapp', n: 3, in: 3, on: '2026-12-19', by: 'them' }], 'what we say in a group is not said to one person on it');
});

test('a note that names no app is placed by its words, then by its messages, then by the day', () => {
  assert.equal(saidOn('We texted Dana to ask about Thursday.'), 'text'); assert.equal(saidOn('Mack messaged Dana over RCS to reconnect.'), 'text'); assert.equal(saidOn('Liked “Thanks!”'), 'text');
  assert.equal(saidOn('On WhatsApp, we asked Dana for coffee.'), 'whatsapp'); assert.equal(saidOn('Dana messaged us on LinkedIn.'), 'linkedin'); assert.equal(saidOn('Shruti emailed the overview.'), 'email');
  assert.equal(saidOn('Dana sent a file by email and asked us to reply on WhatsApp.'), '', 'two platforms decide nothing'); assert.equal(saidOn('We asked for their email address.'), ''); assert.equal(saidOn('Dana asked what comes next.'), '');
  const shot = (day, text) => `Dec ${day}, 2026: Exact messages:\nDana Reyes (Dec ${day}): "${text}"\nLogged from a shared screenshot.`;
  const r = run({
    feed: { items: [item('whatsapp', '2026-12-04T17:00:00Z', 'a', 'u1', 'The second plant opens in the spring, we think'), item('linkedin', '2026-12-08T17:00:00Z', 'u1', 'b', 'Hello there')] },
    notes: [note('n1', '100', shot(9, 'The second plant opens in the spring')), note('n2', '200', 'Dec 8, 2026: Priya said the timing works.'), note('n3', '100', 'Dec 15, 2026: We texted Dana to confirm.'), note('n4', '200', shot(17, 'Sounds good to me')), note('n5', '300', 'Dec 3, 2026: We held a 30 minute call with Lee.')],
  });
  assert.deepEqual(r.rows.map((x) => [x.id, x.notes]), [['100', { n1: 'whatsapp', n3: 'text' }], ['200', { n2: 'linkedin', n4: 'chat' }]], 'a note of a call is no message');
  assert.deepEqual(of(r, '100').map((w) => [w.k, w.n, w.on, w.by]), [['text', 1, '2026-12-15', 'us'], ['whatsapp', 2, '2026-12-09', 'them']]);
  assert.deepEqual(of(r, '200').map((w) => [w.k, w.n, w.by]), [['chat', 1, 'them'], ['linkedin', 1, 'us']], 'a day the history already has is not counted again');
  assert.match(waysLine(r), /^Where we talk: 2 contacts \(.*\); 3 of the 4 notes that do not name their app/);
});

test('a note on LinkedIn adds nothing to an export that covers its day, and stands where there is none', () => {
  const li = (id, zid) => note(id, zid, 'Dec 10, 2026: Exact messages:\nOur side (Dec 9): "Hello Dana"\nDana Reyes (Dec 10): "Hello to you"\nLogged from Shruti’s LinkedIn messages.');
  const r = run({ liDm: [{ contact_id: '100', ours: 2, theirs: 1, last_in: '2026-12-10', last_out: '2026-12-09', as_of: '2026-12-21' }], notes: [li('n1', '100'), li('n2', '200')] });
  assert.deepEqual(of(r, '100').map((w) => [w.n, w.in]), [[3, 1]]); assert.deepEqual(of(r, '200'), [{ k: 'linkedin', n: 2, in: 1, on: '2026-12-10', by: 'them' }]);
});

test('the old Outlook search speaks only for people the history holds no mail with, and somebody gone from Zoho has no row', () => {
  const r = run({ outlook: [{ key: '100', email_count: 7, last_email: '2026-10-02' }, { key: '200', email_count: 40, last_email: '2026-10-02' }, { key: '999', email_count: 3, last_email: '2026-10-02' }, { key: 'Lee Park', email_count: 2, last_email: '2026-10-03' }], feed: { items: [item('m365_mail', '2026-12-20T17:00:00Z', 'b', 'u1')] } });
  assert.deepEqual(r.rows, [{ id: '100', ways: [{ k: 'email', n: 7, on: '2026-10-02' }] }, { id: '200', ways: [{ k: 'email', n: 1, in: 1, on: '2026-12-20', by: 'them' }] }, { id: '300', ways: [{ k: 'email', n: 2, on: '2026-10-03' }] }]);
  assert.deepEqual(talkWays({ contacts, nowMs: NOW }).rows, [], 'no history, no lists, no rows');
});
