/* The LinkedIn refresh: its rules (scripts/li_refresh_rules.mjs), the job around them (scripts/li_refresh.mjs) on sealed
   files made with a throwaway key, and the pack it reads (scripts/li_pack.py) from two tiny exports. Made-up people only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT, buildDm, companyIndex, firmKey, matchContacts, mergeMonths, mergeNetwork, mergePeople, namesFirm, pairRenamed, pendingInvites, personKey, problems, sameFirm, sameName, slugOf, standing, twowayRows, warmRows } from '../scripts/li_refresh_rules.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = '2026-12-21';
const url = (s) => `https://www.linkedin.com/in/${s}`;
const conn = (w, s, name, company, position, on = '2026-05-04') => { const [first, ...last] = name.split(' '); return { w, s, url: s ? url(s) : '', first: s ? first : '', last: s ? last.join(' ') : '', company, position, on }; };
const row = (k, s, name, company, x = {}) => { const [first, ...last] = name.split(' '); return { k, name, first: s ? first : '', last: s ? last.join(' ') : '', url: s ? url(s) : '', company, position: 'Owner', connected: '2026-05-04', fit: 'C', type: 'EMPLOYEE', client: false, why: 'Old reason', refer: '', export_date: '2026-10-15', ties: null, insider: null, calls: 0, last_call: null, co_zoho: null, rel: null, call_by: null, brief: null, outlook: null, ...x }; };
const grade = (w, s, fit = 'B', x = {}) => ({ w, s, fit, type: 'IT_SERVICES', client: false, why: 'New reason', refer: fit === 'A' || fit === 'B' ? 'Clients who need builds' : '', ...x });
const talk = (w, s, ours, theirs, last, x = {}) => ({ w, s, msgs: ours + theirs, ours, theirs, first: '2026-06-01T10:00:00Z', last, last_in: theirs ? last : null, last_out: ours ? last : null, last_from: theirs ? 'them' : 'us', ...x });
const by = (rows) => new Map(rows.map((r) => [slugOf(r.url), r]));

test('addresses, names and employers are read the same way whoever typed them', () => {
  assert.equal(slugOf('linkedin.com/in/Oona-Tarvik%C3%A9/?x=1'), 'oona-tarviké');
  assert.equal(slugOf('https://www.linkedin.com/sales/lead/ACwAA1'), null);
  assert.equal(personKey('Óona', 'Tarvik, PMP (Oonie)'), 'oona tarvik');
  assert.equal(sameName('oona tarvik', 'oona brell'), true, 'a married name');
  assert.equal(sameName('oona tarvik', 'jasper quillon'), false, 'a link pasted on the wrong record');
  assert.equal(firmKey('Quillon & Sons Holdings, LLC'), 'quillon and sons');
  assert.equal(sameFirm('Velmoor', 'Velmoor Technology Solutions'), true);
  assert.equal(sameFirm('Global Velmoor', 'Global Ostrand'), false, 'a common first word is no evidence');
  assert.equal(namesFirm('Self-Employed'), false);
});

test('someone whose address changed is the same person, and nobody is guessed when two fit', () => {
  const old = [row(0, 'oona-t', 'Oona Tarvik', 'Velmoor'), row(1, 'jq', 'Jasper Quillon', 'Ostrand'), row(2, 'br-1', 'Brin Halvey', 'Ostrand', { connected: '2026-05-05' }), row(3, 'br-2', 'Corin Halvey', 'Velmoor', { connected: '2026-05-05' }), row(4, 'here', 'Still Here', 'Velmoor')];
  const now = [conn('mack', 'oona-brell', 'Oona Brell', 'Velmoor', 'Owner'), conn('mack', 'j-q', 'J Q', 'Ostrand Inc.', 'Owner'), conn('mack', 'd-halvey', 'Dara Halvey', 'Elsewhere', 'Owner', '2026-05-05'), conn('mack', 'here', 'Still Here', 'Velmoor', 'Owner'), conn('mack', 'late', 'Oona Tarvik', 'Velmoor', 'Owner', '2026-11-02')];
  const m = pairRenamed(old, now, '2026-10-15');
  assert.equal(m.get('oona-brell').k, 0, 'a new last name, the same first name and employer');
  assert.equal(m.get('j-q').k, 1, 'a name cut to initials at the same employer');
  assert.equal(m.has('d-halvey'), false, 'two people of that day share the last name');
  assert.equal(m.has('late'), false, 'connected after the old export, so never in it');
});

test('a network keeps what a person decided and takes everything LinkedIn says from the new export', () => {
  const old = [
    row(0, 'stay', 'Oona Tarvik', 'Velmoor', { fit: 'A', refer: 'Owners', calls: 4, brief: '{"x":1}' }),
    row(1, 'moved-c', 'Jasper Quillon', 'Velmoor', { refer: '', why: 'Runs payroll at Velmoor', co_zoho: '{"name":"Velmoor","n":2,"camps":[]}' }),
    row(2, 'moved-a', 'Brin Halvey', 'Velmoor', { fit: 'A', refer: 'Owners' }),
    row(3, 'regraded', 'Corin Ashdell', 'Velmoor'),
    row(4, 'gone', 'Dara Mostyn', 'Velmoor'), row(5, 'gone-known', 'Ewan Pellar', 'Velmoor', { rel: 'works' }),
    row(6, '', '', '', { fit: 'X', why: 'Empty profile' }),
  ];
  const conns = [conn('mack', 'stay', 'Oona Tarvik', 'Velmoor Inc', 'Chief of Staff'), conn('mack', 'moved-c', 'Jasper Quillon', 'Ostrand', 'Analyst'), conn('mack', 'moved-a', 'Brin Halvey', 'Ostrand', 'Founder'),
    conn('mack', 'regraded', 'Corin Ashdell', 'Ostrand', 'Founder'), conn('mack', 'new', 'Fenna Larkspur', 'Ostrand', 'CEO', '2026-12-02'), conn('mack', 'new-unread', 'Garrick Thole', '', '', '2026-12-03'),
    conn('mack', null, '', '', '', '2026-05-09'), conn('mack', null, '', '', '', '2026-05-10'), conn('shruti', 'hers', 'Not Listed', 'Velmoor', 'Owner')];
  const companies = companyIndex([{ id: '1', Account_Name: { id: '9', name: 'Ostrand LLC' }, Tag: [{ name: 'May 2026 - 100 B2B' }] }, { id: '2', Account_Name: { id: '9', name: 'Ostrand LLC' }, Relationship_Type: ['Founder Network'] }]);
  const { rows, stats } = mergeNetwork({ who: 'mack', old, conns, grades: [grade('mack', 'regraded', 'B', { ind: 'tech' }), grade('mack', 'new', 'A')], day: DAY, companies });
  const r = by(rows);
  assert.deepEqual([r.get('stay').fit, r.get('stay').calls, r.get('stay').brief, r.get('stay').position, r.get('stay').export_date], ['A', 4, '{"x":1}', 'Chief of Staff', DAY]);
  assert.equal(r.get('stay').why, 'Old reason', 'a respelled employer is not a new job');
  assert.deepEqual([r.get('moved-c').why, r.get('moved-c').co_zoho], [TEXT.moved, '{"name":"Ostrand LLC","n":2,"camps":["B2B campaign","Founder Network"]}']);
  assert.deepEqual([r.get('moved-a').fit, r.get('moved-a').why], ['A', 'Old reason'], 'a strong fit is never downgraded by rule');
  assert.deepEqual([r.get('regraded').fit, r.get('regraded').why, 'ind' in r.get('regraded')], ['B', 'New reason', false]);
  assert.deepEqual([r.get('new').k, r.get('new').fit, r.get('new').calls, r.get('new').brief], [7, 'A', 0, null]);
  assert.equal(r.get('new-unread').why, TEXT.ungraded);
  assert.equal(r.has('gone'), false);
  assert.deepEqual([r.get('gone-known').k, r.get('gone-known').export_date], [5, '2026-10-15'], 'someone we work with stays, with the old date');
  assert.equal(rows.filter((x) => !x.name).length, 2, 'closed accounts still count as connections');
  assert.equal(new Set(rows.map((x) => x.k)).size, rows.length, 'every row has its own number');
  assert.deepEqual([stats.added, stats.moved, stats.regraded, stats.ungraded, stats.left, stats.kept_left], [2, 3, 1, 1, 2, 1]);
});

test('a conversation keeps its label until something new is written', () => {
  const label = { status: 'they_wrote', reply_needed: true, met_on: null, note: 'Asks for a call', respond: 'Offer two times' };
  const prev = { status: 'they_wrote', ours: 1, theirs: 2, label };
  const now = talk('mack', 'x', 1, 2, '2026-12-01T09:00:00Z');
  assert.deepEqual(standing({ t: now, prev }), { ...label, how: 'kept' });
  const answered = standing({ t: { ...now, ours: 2, last_out: '2026-12-04T09:00:00Z' }, prev });
  assert.deepEqual([answered.status, answered.reply_needed, answered.note, answered.respond, answered.how], ['talking', false, 'We answered December 4; nothing back since', '', 'rule']);
  assert.equal(standing({ t: { ...now, theirs: 3 }, prev }).how, 'unread', 'they wrote again and nobody has read it');
  assert.equal(standing({ t: { ...now, theirs: 3 }, prev }).status, null);
  const read = { last: '2026-12-01T09:00:00Z', status: 'said_yes', reply_needed: true, met_on: null, note: 'Wants a demo', respond: '' };
  assert.equal(standing({ t: { ...now, theirs: 3 }, prev, label: read }).status, 'said_yes');
  assert.equal(standing({ t: { ...now, last: '2026-12-09T09:00:00Z', theirs: 3 }, prev, label: read }).how, 'unread', 'a label for an earlier state does not count');
  assert.deepEqual([standing({ t: talk('mack', 'y', 2, 0, '2026-12-01T09:00:00Z') }).status, standing({ t: talk('mack', 'y', 2, 0, '2026-12-01T09:00:00Z') }).note], ['no_reply', TEXT.neverWrote]);
});

test('Shruti’s list takes Mack’s grade for people both know, and her conversations as she stands with them', () => {
  const mack = [row(0, 'both', 'Oona Tarvik', 'Velmoor', { fit: 'A', type: 'AGENCY', why: 'His reason', refer: 'Owners', brief: '{"b":1}', calls: 2, rel: 'talked' })];
  const old = [row(0, 'hers', 'Jasper Quillon', 'Ostrand', { shared: false, dm: JSON.stringify({ n_in: 1, n_out: 1, first: '2026-10-01', last: '2026-10-02', last_in: '2026-10-02', last_out: '2026-10-01', status: 'talking', reply_needed: false, met_on: null, note: 'Compared notes', respond: '' }) })];
  const conns = [conn('shruti', 'both', 'Oona Tarvik', 'Velmoor', 'CEO', '2026-12-01'), conn('shruti', 'hers', 'Jasper Quillon', 'Ostrand', 'Owner'), conn('shruti', null, '', '', '', '2026-05-09')];
  const threads = [talk('shruti', 'both', 1, 1, '2026-12-05T10:00:00Z'), talk('shruti', 'hers', 1, 1, '2026-10-02T10:00:00Z')];
  const labels = [{ w: 'shruti', s: 'both', last: '2026-12-05T10:00:00Z', status: 'they_wrote', reply_needed: true, met_on: null, note: 'Asks about rates', respond: 'Send the range' }];
  const { rows, stats } = mergeNetwork({ who: 'shruti', old, conns, threads, labels, day: DAY, mack });
  const r = by(rows); const dm = JSON.parse(r.get('both').dm);
  assert.deepEqual([r.get('both').shared, r.get('both').fit, r.get('both').why, r.get('both').calls, r.get('both').brief], [true, 'A', 'His reason', 2, '{"b":1}']);
  assert.deepEqual([dm.status, dm.reply_needed, dm.respond, dm.last, dm.n_in], ['they_wrote', true, 'Send the range', '2026-12-05', 1]);
  assert.equal(JSON.parse(r.get('hers').dm).note, 'Compared notes');
  assert.equal(rows.length, 2, 'closed accounts were never on her list');
  assert.deepEqual([stats.shared, stats.ungraded, stats.read, stats.kept], [1, 0, 1, 1]);
});

const contact = (id, name, link, account, x = {}) => { const [First_Name, ...l] = name.split(' '); return { id, First_Name, Last_Name: l.join(' '), LinkedIn: link, Account_Name: account ? { id: 'a' + account, name: account } : null, Tag: [{ name: 'May 2026 - 100 B2B' }], ...x }; };

test('a contact is a connection by profile, or by the same name at the same employer', () => {
  const conns = [conn('mack', 'oona-t', 'Oona Tarvik', 'Velmoor', 'Owner'), conn('mack', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner'), conn('mack', 'brin', 'Brin Halvey', 'Velmoor', 'Owner'), conn('mack', 'corin', 'Corin Ashdell', '', 'Owner'), conn('shruti', 'dara', 'Dara Mostyn', 'Velmoor', 'Owner')];
  const contacts = [contact('1', 'Oona Tarvik', url('Oona-T'), ''), contact('2', 'Jasper Quillon', url('ACwAAB12xyz'), 'Ostrand LLC'), contact('3', 'Fenna Larkspur', url('brin'), 'Velmoor'), contact('4', 'Corin Ashdell', '', 'Velmoor'), contact('5', 'Dara Mostyn', url('dara'), 'Velmoor')];
  const m = matchContacts({ contacts, conns });
  assert.deepEqual(m.map((x) => [x.id, x.conn.s, x.by]), [['1', 'oona-t', 'profile'], ['2', 'jq', 'name']]);
});

test('Mack’s history with campaign contacts: only what the export shows, and a request that is gone is not pending', () => {
  const contacts = [contact('100001', 'Oona Tarvik', url('oona-t'), 'Velmoor'), contact('100002', 'Jasper Quillon', url('ACwAAB12xyz'), 'Ostrand'), contact('100003', 'Brin Halvey', url('brin'), 'Velmoor'), contact('100004', 'Corin Ashdell', url('corin'), 'Velmoor'),
    contact('100005', 'Fenna Larkspur', url('oona-t'), 'Velmoor'), contact('100006', 'Garrick Thole', url('garrick'), 'Velmoor', { Tag: [], Relationship_Type: ['Client'] })];
  const conns = [conn('mack', 'oona-t', 'Oona Tarvik', 'Velmoor', 'Owner'), conn('mack', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner'), conn('mack', 'garrick', 'Garrick Thole', 'Velmoor', 'Owner')];
  const threads = [talk('mack', 'oona-t', 1, 1, '2026-12-02T10:00:00Z'), talk('mack', 'garrick', 1, 1, '2026-12-02T10:00:00Z')];
  const invites = [{ w: 'mack', s: 'corin', at: '2026-12-10T10:00:00Z', note: true }];
  const old = [{ contact_id: '100003', invited_at: '2026-05-01T10:00:00Z', invite_note: false, reviewed: false }];
  const matches = matchContacts({ contacts, conns });
  const { rows, stats, unread } = buildDm({ contacts, conns, threads, invites, old, matches, asOf: '2026-12-21T10:00:00Z' });
  const r = new Map(rows.map((x) => [x.contact_id, x]));
  assert.deepEqual([...r.keys()], ['100001', '100002', '100003', '100004'], 'not the wrong link, not a contact outside the campaigns');
  assert.deepEqual([r.get('100001').status, r.get('100001').reviewed, unread], [null, false, ['oona-t']], 'a new conversation nobody read says so');
  assert.deepEqual([r.get('100002').actual, r.get('100002').status, stats.by_name], ['connected', 'none', 1]);
  assert.deepEqual([r.get('100003').actual, r.get('100003').invited_at], ['none', '2026-05-01T10:00:00Z'], 'the day it was sent is still known');
  assert.deepEqual([r.get('100004').actual, r.get('100004').invite_note], ['pending', true]);
});

test('requests by month never shrink when an old one leaves the export', () => {
  const m = mergeMonths([{ month: '2026-06', sent: 250, sent_note: 9, accepted: 40, accepted_note: 2, opener_sent: 45, opener_replied: 3 }], [{ month: '2026-06', sent: 60, sent_note: 1, accepted: 41, accepted_note: 1, opener_sent: 45, opener_replied: 4 }, { month: '2026-12', sent: 12, sent_note: 0, accepted: 3, accepted_note: 0, opener_sent: 0, opener_replied: 0 }]);
  assert.deepEqual(m.map((r) => [r.month, r.sent, r.accepted, r.opener_replied]), [['2026-06', 250, 41, 4], ['2026-12', 12, 3, 0]]);
});

test('ways in: connections at companies we are trying to reach, never at a name that names no company', () => {
  const contacts = [contact('1', 'Oona Tarvik', '', 'Velmoor'), contact('2', 'Brin Halvey', '', 'Self-Employed')];
  const accounts = [{ id: 'a1', Account_Name: 'Ostrand Freight', Tag: [{ name: '2026MedicalCourier' }] }, { id: 'a2', Account_Name: 'Not a target', Tag: [] }];
  const conns = [conn('mack', 'one', 'Jasper Quillon', 'velmoor, inc.', 'Owner'), conn('mack', 'two', 'Corin Ashdell', 'Ostrand Freight', 'Owner'), conn('mack', 'three', 'Dara Mostyn', 'Self employed', 'Owner'), conn('mack', 'four', 'Ewan Pellar', 'Not a target', 'Owner')];
  const rows = warmRows({ contacts, accounts, conns, matches: [{ id: '77', conn: conns[1], by: 'profile' }] });
  assert.deepEqual(rows.map((r) => [r.Full_Name, r.Account_Name, r.Zoho_Id]), [['Jasper Quillon', 'Velmoor', null], ['Corin Ashdell', 'Ostrand Freight', '77']]);
});

test('Find a resource keeps the curated facts and re-places someone who changed jobs', () => {
  const old = [{ kind: 'export', who: 'mack', as_of: '2026-11-30', n: 3 }, { kind: 'unconnected', n: 'Fenna Larkspur', org: 'Larkspur Labs', grp: 'Delivery partner', caps: 'Apps' },
    { kind: 'person', s: 'oona-t', n: 'Oona Tarvik', p: 'Owner', c: 'Velmoor', m: '2026-05-04', h: null, grp: 'Advisor', caps: 'ERP', ci: 'mfg', lc: 'United States', ls: 'Texas', lw: 'hq' },
    { kind: 'person', s: 'jq', n: 'Jasper Quillon', p: 'Owner', c: 'Ostrand', m: '2026-05-04', h: null, ci: 'logi', lc: 'Canada', lw: 'hq' },
    { kind: 'person', s: 'left', n: 'Dara Mostyn', p: 'Owner', c: 'Mostyn Works', m: '2026-05-04', h: null, grp: 'Delivery partner', caps: 'Cloud' }];
  const conns = [conn('mack', 'oona-t', 'Oona Tarvik', 'Ostrand', 'COO'), conn('mack', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner'), conn('mack', 'fenna', 'Fenna Larkspur', 'Larkspur Labs', 'CEO', '2026-12-01'), conn('shruti', 'fenna', 'Fenna Larkspur', 'Larkspur Labs', 'CEO', '2026-12-02')];
  const { rows, stats } = mergePeople({ old, conns, grades: [grade('mack', 'fenna', 'A', { ind: 'tech' })], meta: [{ w: 'mack', day: DAY }, { w: 'shruti', day: DAY }] });
  const p = new Map(rows.filter((r) => r.kind === 'person').map((r) => [r.s, r]));
  assert.deepEqual([p.get('oona-t').caps, p.get('oona-t').ci, p.get('oona-t').lc, p.get('oona-t').ls], ['ERP', 'logi', 'Canada', undefined], 'the new employer’s industry and place, the same skills');
  assert.deepEqual([p.get('fenna').grp, p.get('fenna').ci, p.get('fenna').m, p.get('fenna').h], ['Delivery partner', 'tech', '2026-12-01', '2026-12-02']);
  assert.deepEqual(rows.filter((r) => r.kind === 'unconnected').map((r) => r.n), ['Dara Mostyn'], 'a partner who is no longer a connection is still named');
  assert.deepEqual(rows.filter((r) => r.kind === 'export').map((r) => [r.who, r.as_of, r.n]), [['mack', DAY, 3], ['shruti', DAY, 1]]);
  assert.deepEqual([stats.added, stats.moved, stats.left, stats.joined], [1, 1, 1, 1]);
});

test('a request is pending only while that account is not connected with them, whatever the file still lists', () => {
  const contacts = [contact('100001', 'Oona Tarvik', url('oona-t'), 'Velmoor'), contact('100002', 'Jasper Quillon', url('JQ'), 'Ostrand'), contact('100003', 'Jasper Quillon', url('jq'), 'Ostrand'), contact('100004', 'Brin Halvey', '', 'Ostrand')];
  const conns = [conn('shruti', 'oona-t', 'Oona Tarvik', 'Velmoor', 'CEO', '2026-11-12'), conn('mack', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner'), conn('mack', null, '', '', '')];
  const invites = [{ w: 'shruti', s: 'oona-t', at: '2026-11-09T14:25:00Z', note: false }, { w: 'shruti', s: 'jq', at: '2026-11-10T05:01:00Z', note: true }, { w: 'mack', s: 'not-in-zoho', at: '2026-12-01T00:00:00Z', note: false }];
  const meta = [{ w: 'mack', day: DAY, conns: 2 }, { w: 'shruti', day: '2026-12-20', conns: 1 }];
  const { rows, stats } = pendingInvites({ contacts, conns, invites, meta });
  assert.deepEqual(rows, [
    { kind: 'accepted', contact_id: '100001', who: 'Shruti', sent: '2026-11-09', on: '2026-11-12' },
    { kind: 'pending', contact_id: '100002', who: 'Shruti', sent: '2026-11-10' }, { kind: 'pending', contact_id: '100003', who: 'Shruti', sent: '2026-11-10' },
    { kind: 'export', who: 'Mack', as_of: DAY, connections: 2 }, { kind: 'export', who: 'Shruti', as_of: '2026-12-20', connections: 1 }],
  'connected with Mack is no answer to Shruti’s request, and two records of one person both get it');
  assert.deepEqual(stats, { pending: 2, accepted: 1, in_zoho: 2 });
  assert.deepEqual(problems({ li_invites: Array(40).fill(rows[1]) }, { li_invites: rows }), [], 'requests are accepted and withdrawn in bulk, so a shorter list is no fault');
  for (const bad of [{ ...rows[1], contact_id: 'jq' }, { ...rows[1], sent: 'Nov 10' }, { ...rows[1], who: 'Somebody' }]) assert.match(problems({}, { li_invites: [bad] })[0], /li_invites has a row with no account, no day or a bad contact id/);
  assert.deepEqual(twowayRows({ twoway: [{ w: 'shruti', s: 'oona-t', n_in: 2, n_out: 3, last_in: '2026-12-01', last_out: '2026-12-02' }], meta }), [
    { kind: 'twoway', slug: 'oona-t', who: 'shruti', n_in: 2, n_out: 3, last_in: '2026-12-01', last_out: '2026-12-02' }, { kind: 'export', who: 'mack', as_of: DAY }, { kind: 'export', who: 'shruti', as_of: '2026-12-20' }]);
  assert.deepEqual(problems({}, { li_twoway: [{ kind: 'twoway', slug: 'oona-t-1234567890', who: 'mack' }] }), [], 'the digits in a profile address are no phone number');
});

test('a refresh that lost people or carries an address stops', () => {
  const ten = Array.from({ length: 10 }, (_, i) => row(i, 's' + i, 'Oona Tarvik', 'Velmoor'));
  assert.deepEqual(problems({ mack_network: ten }, { mack_network: ten }), []);
  assert.match(problems({ mack_network: ten }, { mack_network: ten.slice(0, 8) })[0], /from 10 rows to 8/);
  assert.match(problems({}, { mack_network: [{ ...ten[0], why: 'Write to oona@velmoor.example' }] })[0], /1 place$/);
  assert.match(problems({}, { mack_network: [{ ...ten[0], position: 'Call +1 (555) 010-2030' }] })[0], /phone number/);
  assert.match(problems({}, { li_dm: [{ contact_id: 'x', note: '' }] })[0], /bad contact id/);
});

/* ---- the job, on sealed files ---- */
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const node = (args, env) => spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...env } });
function workspace() {
  const dir = mkdtempSync(join(tmpdir(), 'li-refresh-')); const inDir = join(dir, 'in'); mkdirSync(inDir);
  writeFileSync(join(dir, 'pub.pem'), publicKey);
  const seal = (name, sets, to = inDir) => {
    const pairs = Object.entries(sets).map(([k, rows]) => { const f = join(dir, k + '.json'); writeFileSync(f, JSON.stringify(rows)); return `${k}?=${f}`; });
    const r = node([join(ROOT, 'scripts/seal.mjs'), join(dir, 'pub.pem'), join(to, name + '.sealed.json'), ...pairs]); assert.equal(r.status, 0, r.stderr);
  };
  const months = [{ month: '2026-12', sent: 1, sent_note: 0, accepted: 1, accepted_note: 0, opener_sent: 0, opener_replied: 0 }];
  seal('liexport', { lix_meta: [{ w: 'mack', as_of: DAY + 'T10:00:00Z', day: DAY, conns: 2, threads: 1 }, { w: 'shruti', as_of: DAY + 'T09:00:00Z', day: DAY, conns: 1, threads: 1 }],
    lix_conns: [conn('mack', 'oona-t', 'Oona Tarvik', 'Velmoor', 'CEO'), conn('mack', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner', '2026-12-01'), conn('shruti', 'jq', 'Jasper Quillon', 'Ostrand', 'Owner', '2026-12-02')],
    lix_threads: [talk('mack', 'oona-t', 1, 1, '2026-12-02T10:00:00Z')], lix_invites: [{ w: 'mack', s: 'jq', at: '2026-11-30T10:00:00Z', note: false }, { w: 'mack', s: 'oona-t', at: '2026-05-01T10:00:00Z', note: false }], lix_months: months,
    lix_labels: [{ w: 'mack', s: 'oona-t', last: '2026-12-02T10:00:00Z', status: 'talking', reply_needed: false, met_on: null, note: 'Compared notes on ERP' }], lix_grades: [grade('mack', 'jq', 'A')] });
  seal('founder', { mack_network: [row(0, 'oona-t', 'Oona Tarvik', 'Velmoor', { fit: 'B', refer: 'Owners' })], fn_reach: [{ a: 1 }], fn_tg_log: [] });
  seal('shruti', { shruti_network: [row(0, 'jq', 'Jasper Quillon', 'Ostrand', { shared: false, dm: null })] });
  seal('lidm', { li_dm: [{ contact_id: '100001', invited_at: null }], li_outreach: months });
  seal('resources', { res_people: [{ kind: 'person', s: 'oona-t', n: 'Oona Tarvik', p: 'Owner', c: 'Velmoor', m: '2026-05-04', h: null }] });
  seal('linkedin', { wi_mack: [{ Full_Name: 'Oona Tarvik' }] });
  seal('invites', { li_invites: [{ kind: 'pending', contact_id: '100001', who: 'Mack', sent: '2026-05-01' }, { kind: 'export', who: 'Mack', as_of: '2026-11-30' }], li_twoway: [{ kind: 'twoway', slug: 'oona-t', who: 'mack', n_in: 1, n_out: 1, last_in: '2026-11-02', last_out: '2026-11-01' }] });
  writeFileSync(join(inDir, 'linksync.js'), 'window.__LINKSYNC__ = {"generated_at":"2026-10-26T00:00:00Z","source":"x","datasets":{"li_sync":[{"Zoho_Id":"100001","Connected_On":"2026-05-04"}]}};\n');
  const rows = (data) => ({ status: 'success', data: { data } });
  writeFileSync(join(dir, 'zoho.json'), JSON.stringify({ datasets: { li_people: rows([contact('100001', 'Oona Tarvik', url('oona-t'), 'Velmoor')]), li_accounts: rows([{ id: 'a1', Account_Name: 'Ostrand', Tag: [{ name: '2026ICP' }] }]) } }));
  const run = (out = 'out') => node([join(ROOT, 'scripts/li_refresh.mjs'), '--zoho', join(dir, 'zoho.json'), '--in', inDir, '--out', join(dir, out)], { MAIL_KEY: privateKey });
  return { dir, inDir, seal, run, read: (f, out = 'out') => JSON.parse(readFileSync(join(dir, out, f + '.json'), 'utf8')) };
}

test('the job opens the lists, merges them and writes every branch whole, and a second run changes nothing', () => {
  const w = workspace(); const r = w.run();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.deepEqual(readdirSync(join(w.dir, 'out')).sort(), ['founder', 'invites', 'lidm', 'linkedin', 'linksync.js', 'resources', 'shruti']);
  assert.deepEqual(readdirSync(join(w.dir, 'out/founder')).sort(), ['fn_reach.json', 'fn_tg_log.json', 'mack_network.json'], 'what else the file held goes back with it');
  assert.deepEqual(w.read('founder/mack_network').map((x) => [x.name, x.fit, x.export_date]), [['Oona Tarvik', 'B', DAY], ['Jasper Quillon', 'A', DAY]]);
  assert.deepEqual(w.read('shruti/shruti_network').map((x) => [x.name, x.shared, x.fit]), [['Jasper Quillon', true, 'A']]);
  assert.deepEqual(w.read('lidm/li_dm').map((x) => [x.contact_id, x.status, x.connected_on, x.as_of]), [['100001', 'talking', '2026-05-04', DAY + 'T10:00:00Z']]);
  assert.deepEqual(w.read('linkedin/wi_mack').map((x) => [x.Full_Name, x.Account_Name]), [['Oona Tarvik', 'Velmoor'], ['Jasper Quillon', 'Ostrand']]);
  assert.match(readFileSync(join(w.dir, 'out/linksync.js'), 'utf8'), /^window\.__LINKSYNC__ = \{.*"li_sync":\[\{"Zoho_Id":"100001","Connected_On":"2026-05-04"\}\]\}\};\n$/);
  assert.deepEqual(w.read('invites/li_invites'), [{ kind: 'accepted', contact_id: '100001', who: 'Mack', sent: '2026-05-01', on: '2026-05-04' }, { kind: 'export', who: 'Mack', as_of: DAY, connections: 2 }, { kind: 'export', who: 'Shruti', as_of: DAY, connections: 1 }]);
  assert.deepEqual(w.read('invites/li_twoway').map((x) => x.last_in), ['2026-11-02'], 'an older pack has no two-way rows, so those on file stand');
  assert.doesNotMatch(r.stdout, /Oona|Jasper|Velmoor|Ostrand|100001/, 'the log is public: counts only');
  for (const b of ['founder', 'shruti', 'lidm', 'resources', 'linkedin', 'invites']) w.seal(b, Object.fromEntries(readdirSync(join(w.dir, 'out', b)).map((f) => [f.slice(0, -5), w.read(b + '/' + f.slice(0, -5))])));
  cpSync(join(w.dir, 'out/linksync.js'), join(w.inDir, 'linksync.js'));
  const again = w.run('out2'); assert.equal(again.status, 0, again.stderr);
  for (const f of ['founder/mack_network', 'shruti/shruti_network', 'lidm/li_dm', 'lidm/li_outreach', 'resources/res_people', 'linkedin/wi_mack', 'invites/li_invites', 'invites/li_twoway']) assert.deepEqual(w.read(f, 'out2'), w.read(f), f);
});

test('the job writes nothing when a file is missing, the pack is older than the list, or a list collapses', () => {
  let w = workspace(); w.seal('founder', { mack_network: [row(0, 'oona-t', 'Oona Tarvik', 'Velmoor', { export_date: '2026-12-30' })] });
  let r = w.run(); assert.equal(r.status, 1); assert.match(r.stderr, /newer export/);
  w = workspace(); w.seal('founder', { mack_network: Array.from({ length: 30 }, (_, i) => row(i, 'p' + i, 'Oona Tarvik', 'Velmoor')) });
  r = w.run(); assert.equal(r.status, 1); assert.match(r.stderr, /Nothing was written: mack_network went from 30 rows to 2/);
  const newer = workspace(); newer.seal('invites', { li_invites: [{ kind: 'export', who: 'Shruti', as_of: '2026-12-30' }], li_twoway: [] });
  r = newer.run(); assert.equal(r.status, 1); assert.match(r.stderr, /requests on file for Shruti are from a newer export/);
  assert.throws(() => readdirSync(join(w.dir, 'out')));
  w = workspace(); r = node([join(ROOT, 'scripts/li_refresh.mjs'), '--zoho', join(w.dir, 'zoho.json'), '--in', w.dir, '--out', join(w.dir, 'out')], { MAIL_KEY: privateKey });
  assert.equal(r.status, 1); assert.match(r.stderr, /liexport\.sealed\.json is missing/);
});

/* ---- the pack ---- */
test('the pack reads two exports, says whose is whose and refuses what must not travel', () => {
  const dir = mkdtempSync(join(tmpdir(), 'li-pack-'));
  const make = (name, first, me, day) => {
    const d = join(dir, name); mkdirSync(d);
    writeFileSync(join(d, 'Profile.csv'), `First Name,Last Name\n${first},Example\n`);
    writeFileSync(join(d, 'Connections.csv'), `Notes:\n"About addresses"\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nOona,Tarvik,${url('Oona-T')},oona@velmoor.example,Velmoor,CEO,04 May 2026\n,,,,,,05 May 2026\n`);
    writeFileSync(join(d, 'messages.csv'), `CONVERSATION ID,FROM,TO,SENDER PROFILE URL,RECIPIENT PROFILE URLS,DATE,SUBJECT,CONTENT\nc1,Me,Oona,${url(me)},${url('oona-t')},${day} 10:00:00 UTC,,hello there\nc1,Oona,Me,${url('oona-t')},${url(me)},${day} 11:00:00 UTC,,secret words\nc2,Me,Two,${url(me)},"${url('oona-t')},${url('jq')}",${day} 12:00:00 UTC,,a group\nc1,Me,Oona,${url(me)},${url('oona-t')},2026-12-01 09:00:00 UTC,,first\nc3,Me,Both,${url(me)},"${url(me === 'me-m' ? 'me-s' : 'me-m')},${url('brin-h')}",2026-12-02 09:00:00 UTC,,the two of us and one more\nc3,Brin,Both,${url('brin-h')},"${url('me-m')},${url('me-s')}",2026-12-03 09:00:00 UTC,,answered\nc4,Me,Quiet,${url(me)},${url('quiet-q')},2026-12-04 09:00:00 UTC,,never answered\n`);
    writeFileSync(join(d, 'Invitations.csv'), `From,To,Sent At,Message,Direction,inviterProfileUrl,inviteeProfileUrl\nMe,Oona,"5/1/26, 3:28 PM",,OUTGOING,${url(me)},${url('oona-t')}\nJasper,Me,"5/2/26, 3:28 PM",,INCOMING,${url('jq')},${url(me)}\n`);
    return d;
  };
  const a = make('a', 'Mack', 'me-m', '2026-12-20'); const b = make('b', 'Shruti', 'me-s', '2026-12-19'); const out = join(dir, 'out');
  const py = (...args) => spawnSync('python3', [join(ROOT, 'scripts/li_pack.py'), ...args], { encoding: 'utf8' });
  let r = py('facts', b, a, out); assert.equal(r.status, 1); assert.match(r.stderr, /holds the export of Shruti, not mack/);
  r = py('facts', a, b, out); assert.equal(r.status, 0, r.stderr);
  const read = (n) => JSON.parse(readFileSync(join(out, n + '.json'), 'utf8')); const put = (n, rows) => writeFileSync(join(out, n + '.json'), JSON.stringify(rows));
  assert.deepEqual(read('lix_meta').map((m) => [m.w, m.day, m.conns, m.threads]), [['mack', '2026-12-20', 2, 2], ['shruti', '2026-12-19', 2, 2]]);
  assert.deepEqual(read('lix_threads')[0], { w: 'mack', s: 'oona-t', msgs: 3, ours: 2, theirs: 1, first: '2026-12-01T09:00:00Z', last: '2026-12-20T11:00:00Z', last_in: '2026-12-20T11:00:00Z', last_out: '2026-12-20T10:00:00Z', last_from: 'them' }, 'the group is not a conversation with one person');
  assert.deepEqual(read('lix_twoway'), [['mack', '2026-12-20'], ['shruti', '2026-12-19']].flatMap(([w, last]) => [{ w, s: 'brin-h', n_in: 1, n_out: 1, last_in: '2026-12-03', last_out: '2026-12-02' }, { w, s: 'oona-t', n_in: 1, n_out: 2, last_in: last, last_out: last }]),
    'a chat of the two of us with one more person is with that person; a group of three and an unanswered message are not');
  assert.deepEqual(read('lix_conns')[1], { w: 'mack', s: null, url: '', first: '', last: '', company: '', position: '', on: '2026-05-05' });
  assert.deepEqual([read('lix_invites').length, read('lix_months').map((m) => [m.month, m.sent, m.accepted])], [2, [['2026-05', 1, 1]]]);
  assert.doesNotMatch(readdirSync(out).map((f) => readFileSync(join(out, f), 'utf8')).join(''), /secret words|velmoor\.example/, 'no message text and no address leaves the export');
  const label = { w: 'mack', s: 'oona-t', last: '2026-12-20T11:00:00Z', status: 'they_wrote', reply_needed: true, met_on: null, note: 'Asks for a call' };
  put('lix_labels', [label]); put('lix_grades', [grade('mack', 'oona-t', 'A', { ind: 'tech' })]);
  r = py('pack', out); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /labels 1, grades 1/);
  for (const [bad, why] of [[{ ...label, last: '2026-12-01T09:00:00Z' }, /last, status or reply_needed/], [{ ...label, note: 'Write to oona@velmoor.example' }, /email address/], [{ ...label, note: 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen' }, /over 15 words/]]) {
    put('lix_labels', [bad]); r = py('pack', out); assert.equal(r.status, 1); assert.match(r.stderr, why);
  }
  put('lix_labels', [label]); put('lix_grades', [grade('mack', 'oona-t', 'C', { refer: 'Owners' })]);
  r = py('pack', out); assert.equal(r.status, 1); assert.match(r.stderr, /refer goes with fit A or B/);
});
