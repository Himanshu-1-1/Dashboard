/* The hourly ops job's rules (scripts/ops_rules.mjs) on synthetic data: who a task belongs to, quotes checked against
   the record, call commitments, Jira, the finance and legal readings of a mail, and the finished-project check. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as R from '../scripts/ops_rules.mjs';

const L = createRequire(import.meta.url)('../artifact/legal.js');
const NOW = Date.parse('2026-12-11T18:00:00Z');
const TEAM = R.teamOf({ people: [
  { show: 'Ann Example', logins: ['Ann', 'Ann Example'], bot: ['P-ANN', 'P-ANN2'], jira: ['jira-ann'] },
  { show: 'Raj Sample', logins: ['Raj'], bot: ['P-RAJ'], jira: [] },
] });
const feed = {
  people: [
    { id: 'P-ANN', name: 'Ann E', rel: 'unknown' }, { id: 'P-ANN2', name: 'ann@example.test', rel: 'unknown' }, { id: 'P-MACK', name: 'Mack Akhani', rel: 'internal' },
    { id: 'P-RAJ', name: 'Raj Sample Extra Words', rel: 'internal' }, { id: 'P-NUM', name: '+1 555 010 9999', rel: 'unknown' },
    { id: 'P-CLIENT', name: 'Cara Client', rel: 'client', zoho_id: '5001', zoho_account: '9001' },
  ],
  chat_names: { ck1: 'Team Marketing', ck2: '+15550109999', ck3: 'Legal Team - Example' },
  items: [
    { id: 'i6', src: 'whatsapp', ck: 'ck3', at: '2026-12-10T15:00:00Z', from: 'P-MACK', p: [['P-MACK', 'from']], text: 'Raj please send the redlined NDA back to Example Co by Friday' },
    { id: 'i5', src: 'whatsapp', ck: 'ck1', at: '2026-12-10T14:00:00Z', from: 'P-ANN', p: [['P-ANN', 'from']], text: 'Done, the brochure is uploaded' },
    { id: 'i4', src: 'whatsapp', ck: 'ck1', at: '2026-12-09T14:00:00Z', from: 'P-MACK', p: [['P-MACK', 'from']], text: 'Ann can you upload the new brochure to the site today. Call me on +1 555 010 9999' },
    { id: 'i3', src: 'whatsapp', ck: 'ck2', at: '2026-12-08T14:00:00Z', from: 'P-NUM', p: [['P-NUM', 'from']], text: 'hello' },
    { id: 'i2', src: 'fireflies', at: '2026-12-05T16:00:00Z', title: 'Weekly sync with Cara', p: [['P-CLIENT', 'attendee']], sum: 'Cara confirmed the portal went live and the team accepted the delivery.' },
    { id: 'i1', src: 'm365_mail', at: '2026-12-04T16:00:00Z', from: 'P-CLIENT', p: [['P-CLIENT', 'from']], title: 'Re: MSA redlines', text: 'We still need your comments on clause 7 of the MSA before we can sign.' },
    { id: 'i0', src: 'whatsapp', ck: 'ck1', at: '2026-10-01T14:00:00Z', from: 'P-MACK', p: [['P-MACK', 'from']], text: 'Old message outside the window' },
  ],
  commitments: [
    { id: 'C1', iid: 'i2', owner: 'P-ANN', who: 'P-CLIENT', text: 'Send Cara the launch checklist', status: 'open', at: '2026-12-05T17:00:00Z', due: '2026-12-12T00:00:00Z', quote: 'I will send the checklist' },
    { id: 'C2', iid: 'i4', owner: 'P-ANN', text: 'Upload brochure', status: 'open', at: '2026-12-09T15:00:00Z' },
    { id: 'C3', owner: 'P-ANN', text: 'Old promise', status: 'open', at: '2026-09-01T15:00:00Z' },
    { id: 'C4', owner: 'P-ANN', text: 'Finished long ago', status: 'done', at: '2026-10-01T15:00:00Z', upd: '2026-10-02T15:00:00Z' },
    { id: 'C5', owner: 'P-MACK', text: 'Not a teammate on the list', status: 'open', at: '2026-12-09T15:00:00Z' },
  ],
};

test('the task list name comes from the whole login name, and the team reads its people', () => {
  assert.deepEqual(TEAM.map((p) => p.slugs), [['ann', 'ann-example'], ['raj']]);
  assert.equal(R.personSlug('Ann Example'), 'ann-example');
  assert.equal(R.chatLabel('+15550109999'), 'a direct chat', 'a chat named by a phone number never goes out');
  assert.equal(R.scrubKeep('Call +1 555 010 9999 by 2026-12-12 for $1,500.00 at a@b.co'), 'Call [number] by 2026-12-12 for $1,500.00 at [email]');
});

test('a teammate’s chats are read in their window, named without numbers, oldest first', () => {
  const ann = R.chatChunks(feed, TEAM[0], TEAM, NOW);
  assert.deepEqual(ann.map((c) => c.chat), ['Team Marketing']);
  const lines = ann[0].text.split('\n');
  assert.equal(lines.length, 2, 'the October message is outside the 30 days');
  assert.match(lines[0], /^\[2026-12-09 08:00\] Mack Akhani: Ann can you upload the new brochure/);
  assert.ok(!ann[0].text.includes('555'), 'numbers are scrubbed');
  assert.match(lines[1], /Ann Example: Done/, 'a teammate is named as the team file names them');
  assert.deepEqual(R.chatChunks(feed, TEAM[1], TEAM, NOW).map((c) => c.chat), ['Legal Team - Example']);
  assert.deepEqual(R.namedChats(feed, TEAM, NOW, /legal/i).map((c) => c.ck), ['ck3']);
});

test('a task is kept only where its quote is in the chat, and is done only with a quote that shows it', () => {
  const [chunk] = R.chatChunks(feed, TEAM[0], TEAM, NOW);
  const rows = R.tasksFromChat({ tasks: [
    { task: 'Upload the new brochure to the site', quote: 'Ann can you upload the new brochure to the site today.', date: '2026-12-09', due: '2026-12-09', status: 'done', done_quote: 'Done, the brochure is uploaded' },
    { task: 'Invent a task', quote: 'This sentence was never written in the chat at all', date: '2026-12-09', status: 'open' },
    { task: 'Claimed done without proof', quote: 'Ann can you upload the new brochure', date: '2026-12-09', status: 'done', done_quote: 'nothing like this' },
  ] }, chunk, 'ann', NOW);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].status, rows[0].due, rows[0].owner, rows[0].src, rows[0].chat], ['done', '2026-12-09', 'ann', 'whatsapp', 'Team Marketing']);
  assert.equal(rows[1].status, 'open', 'done needs a quote that is in the chat');
  assert.match(rows[0].key, /^ann\|wa:[0-9a-f]{10}:[0-9a-f]{10}$/);
  assert.ok(!rows[0].key.includes('ck1'), 'the chat key itself is never in a task key');
});

test('the bot’s commitments become tasks: calls and Telegram, open or done lately, never its WhatsApp ones', () => {
  const rows = R.commitmentTasks(feed, TEAM[0], 'ann', NOW);
  assert.deepEqual(rows.map((r) => [r.key, r.src, r.status, Boolean(r.stale)]), [['ann|cm:C1', 'call', 'open', false], ['ann|cm:C3', 'note', 'open', true]]);
  assert.deepEqual([rows[0].for, rows[0].about, rows[0].due], ['Cara Client', 'Weekly sync with Cara', '2026-12-12'], 'due at midnight UTC is that day');
});

test('Jira issues go to the teammate by account id or by name, under every login name', () => {
  const issues = [
    { key: 'TT-1', fields: { summary: 'Design the flyer', assignee: { accountId: 'jira-ann', displayName: 'Someone Else' }, status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }, duedate: '2026-12-15', created: '2026-12-01T10:00:00Z' } },
    { key: 'TT-2', fields: { summary: 'Review NDA', assignee: { accountId: 'x', displayName: 'Raj Sample' }, status: { name: 'Done', statusCategory: { key: 'done' } }, created: '2026-12-01T10:00:00Z', resolutiondate: '2026-12-10T10:00:00Z' } },
    { key: 'TT-3', fields: { summary: 'Not ours', assignee: { accountId: 'y', displayName: 'Mack Akhani' }, status: { statusCategory: { key: 'new' } } } },
  ];
  const rows = R.jiraTasks(issues, TEAM, 'example.atlassian.net');
  assert.deepEqual(rows.map((r) => [r.key, r.status, Boolean(r.prog)]), [['ann|jira:TT-1', 'open', true], ['ann-example|jira:TT-1', 'open', true], ['raj|jira:TT-2', 'done', false]]);
  assert.equal(rows[0].url, 'https://example.atlassian.net/browse/TT-1');
});

test('a mail reading gives a finance row, a legal row, or none; pay is never listed', () => {
  const mail = { id: 'm1', at: '2026-12-10T12:00:00Z', box: 'info@example.test', subject: 'Invoice 4432 due', dom: 'billing.example' };
  const fin = R.readInbox({ area: 'finance', party: 'Example Cloud', finance: { kind: 'bill_to_pay', amount: '$1,250.50', currency: 'USD', due: '2026-12-20', action: 'Pay before the 20th', summary: 'Monthly hosting bill' } }, mail);
  assert.deepEqual([fin.finance.kind, fin.finance.amount, fin.finance.due, fin.finance.box, fin.legal], ['bill_to_pay', 1250.5, '2026-12-20', 'info', null]);
  assert.equal(R.readInbox({ area: 'finance', finance: { kind: 'payment_sent', pay: true } }, mail).finance, null);
  const lg = R.readInbox({ area: 'legal', party: 'Example Co', direction: 'to_us', contract: true, legal: { kind: 'signature_requested', open: true, document: 'Mutual NDA', prio: 'urgent', action: 'Review and sign' } }, mail);
  assert.deepEqual([lg.legal.kind, lg.legal.prio, lg.contract, lg.direction], ['signature_requested', 'urgent', true, 'to_us']);
  assert.equal(R.readInbox({ area: 'legal', legal: { kind: 'signed', open: false } }, mail).legal, null, 'nothing left to do is not an open item');
  assert.equal(R.readInbox({ area: 'none' }, mail).finance, null);
});

test('legal items from an email thread keep only quoted, open matters', () => {
  const threads = R.legalThreads(feed, TEAM, NOW);
  assert.equal(threads.length, 1);
  assert.match(threads[0].text, /from outside · Cara Client/);
  const rows = R.legalFromText({ items: [
    { kind: 'redline', document: 'MSA', party: 'Cara Client', action: 'Send comments on clause 7', prio: 'urgent', why: 'They cannot sign until then', quote: 'We still need your comments on clause 7 of the MSA before we can sign.', date: '2026-12-04' },
    { kind: 'other', quote: 'An invented sentence nobody wrote anywhere', date: '2026-12-04' },
  ] }, threads[0], 'email', NOW);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].prio, rows[0].src, rows[0].where], ['urgent', 'email', 'Re: MSA redlines']);
});

test('a signed client deal is flagged finished only with a quoted record, and the accountant gets the conclusion alone', () => {
  const deals = [
    { id: 'D1', Deal_Name: 'Portal build', Stage: 'Closed', Account_Name: { id: '9001', name: 'Client Co' }, Contact_Name: { id: '5001', name: 'Cara Client' }, Deal_Type: ['Fixed Bid'], Amount: 12000 },
    { id: 'D2', Deal_Name: 'Referral agreement', Stage: 'Closed', Account_Name: { id: '9002', name: 'Partner Co' }, Deal_Type: ['Reseller/ Referral Partner'] },
    { id: 'D3', Deal_Name: 'Internal', Stage: 'Closed', Account_Name: { id: '9003', name: 'Tech Transpire' }, Deal_Type: ['Fixed Bid'] },
    { id: 'D4', Deal_Name: 'Still open', Stage: 'Discovery', Account_Name: { id: '9001', name: 'Client Co' } },
    { id: 'D5', Deal_Name: 'Done already', Stage: 'Work Completed', Account_Name: { id: '9001', name: 'Client Co' } },
  ];
  assert.deepEqual(R.closedClientDeals(deals).map((d) => d.id), ['D1']);
  const recs = R.dealRecords(feed, deals[0], [], [], TEAM, NOW);
  assert.equal(recs.n, 2);
  const yes = R.readFinished({ finished: 'yes', confidence: 'high', conclusion: 'The client confirmed go-live and accepted the delivery.', quotes: [{ date: '2026-12-05', text: 'Cara confirmed the portal went live and the team accepted the delivery.' }, { date: '2026-12-05', text: 'made up' }] }, deals[0], recs);
  assert.deepEqual([yes.flag.deal_id, yes.flag.conf, yes.flag.amount, yes.evidence.quotes.length], ['D1', 'high', 12000, 1]);
  assert.ok(!('quotes' in yes.flag), 'the flag itself carries no quotes');
  assert.equal(R.readFinished({ finished: 'yes', confidence: 'high', quotes: [{ text: 'made up entirely' }] }, deals[0], recs).flag, null, 'no quote in the record, no flag');
  assert.equal(R.readFinished({ finished: 'yes', confidence: 'low', quotes: [{ text: 'Cara confirmed the portal went live and the team accepted the delivery.' }] }, deals[0], recs).flag, null);
});

test('a stored review is scored as the page scores it; one document text is one review', () => {
  const review = `<review><doc>Mutual NDA</doc><status>Workable</status>${[[1, 6], [2, 15], [3, 12], [4, 12], [5, 10], [6, 10], [7, 8], [8, 9], [9, 5], [10, 3]].map(([n, p]) => `<cat n="${n}" pts="${p}">x</cat>`).join('')}<finding><title>Cap liability</title><severity>High</severity></finding><finding><title>Fix notice</title><severity>Low</severity></finding></review>`;
  const m = R.reviewMeta(L, review);
  assert.deepEqual([m.complete, m.score, m.band, m.counts.high, m.counts.low], [true, 90, 'Meets the minimum target', 1, 1]);
  assert.equal(R.docKey('Mutual  NDA text,  here'), R.docKey('mutual nda text here'));
  assert.equal(R.contractAttachments({ att: [{ name: 'Invoice.pdf', text: 'x'.repeat(2000) }, { name: 'Mutual NDA.pdf', text: 'y'.repeat(2000) }, { name: 'nda.pdf', text: 'short' }] }).length, 1);
});

test('My day groups a task: today when due, in progress or new; older when stale; otherwise the backlog', () => {
  assert.equal(R.taskGroup({ status: 'open', due: '2026-12-11' }, '2026-12-11'), 'today');
  assert.equal(R.taskGroup({ status: 'open', prog: true, date: '2026-11-01' }, '2026-12-11'), 'today');
  assert.equal(R.taskGroup({ status: 'open', date: '2026-12-10' }, '2026-12-11'), 'today');
  assert.equal(R.taskGroup({ status: 'open', date: '2026-12-01' }, '2026-12-11'), 'backlog');
  assert.equal(R.taskGroup({ status: 'open', date: '2026-09-01', stale: true }, '2026-12-11'), 'older');
  assert.equal(R.taskGroup({ status: 'done', due: '2026-12-01' }, '2026-12-11'), 'done');
});

test('a signature request and its reminders are one legal item, at its most pressing priority', () => {
  const rows = R.mergeEsign([
    { key: 'a', src: 'esign', at: '2026-12-08T12:00:00Z', document: 'Mutual NDA', party: 'Vendor Works', prio: 'soon', action: 'Review and sign' },
    { key: 'b', src: 'esign', at: '2026-12-07T12:00:00Z', document: 'Mutual  NDA', party: 'vendor works', prio: 'urgent', action: 'Sign' },
    { key: 'c', src: 'email', at: '2026-12-04', document: 'Mutual NDA', party: 'Vendor Works', prio: 'later' },
    { key: 'd', src: 'esign', at: '2026-12-06T12:00:00Z', document: 'MSA', party: 'Vendor Works', prio: 'later' },
  ]);
  assert.deepEqual(rows.map((r) => [r.key, r.prio, r.notices || 0]), [['a', 'urgent', 2], ['c', 'later', 0], ['d', 'later', 1]]);
});

test('the team file keeps ids only as hashes, and they are found among the feed’s people', () => {
  const raw = { people: [{ show: 'Ann', logins: ['Ann'], bot: [R.idHash('P-ANN'), R.idHash('P-GONE')], jira: [R.idHash('jira-ann')] }] };
  const [ann] = R.teamOf(raw, feed);
  assert.deepEqual([...ann.pids], ['P-ANN'], 'an id no longer in the feed is dropped');
  const rows = R.jiraTasks([{ key: 'TT-9', fields: { summary: 'x', assignee: { accountId: 'jira-ann', displayName: 'Someone' }, status: { statusCategory: { key: 'new' } } } }], [ann], '');
  assert.deepEqual(rows.map((r) => r.key), ['ann|jira:TT-9']);
  assert.match(R.idHash('x'), /^[0-9a-f]{16}$/);
});

test('a due date kept at midnight UTC is that day, never the evening before in Central time', () => {
  assert.equal(R.dueDay('2026-12-12'), '2026-12-12');
  assert.equal(R.dueDay('2026-12-12T00:00:00Z'), '2026-12-12');
  assert.equal(R.dueDay('2026-12-12T00:00:00.000Z'), '2026-12-12');
  assert.equal(R.dueDay('2026-12-12 00:00'), '2026-12-12');
  assert.equal(R.dueDay('2026-12-12T03:00:00Z'), '2026-12-11', 'a real time keeps its Central-time day');
  assert.equal(R.dueDay('2026-12-12T17:00:00-06:00'), '2026-12-12');
  assert.equal(R.dueDay('not a date'), '');
});

test('signDone: completed documents from e-signature notices, name and day only, newest copy once', () => {
  const inbox = [
    { id: '1', kind: 'esign', subject: 'Document 20261016_Pi_Couriers_Services_Agreement_Final has been completed', at: '2026-10-21T00:39:31Z', text: 'secret body' },
    { id: '2', kind: 'esign', subject: 'Document 20261016_Pi_Couriers_Services_Agreement_Final has been completed', at: '2026-10-21T00:39:30Z' },
    { id: '3', kind: 'esign', subject: 'Completed: Please DocuSign: Kappa SOW.pdf', at: '2026-11-02T15:00:00Z' },
    { id: '4', kind: 'esign', subject: 'Tech Transpire requests you to sign Kappa SOW', at: '2026-11-01T15:00:00Z' },
    { id: '5', kind: 'finance', subject: 'Document Invoice 9 has been completed', at: '2026-11-03T15:00:00Z' },
    { id: '6', kind: 'esign', subject: 'Mutual_NDA_-_Kappa_-_Us.pdf has been signed', at: '2026-10-11T15:26:45Z' },
    { id: '7', kind: 'esign', subject: 'Kappa MSA has been signed by Lee', at: '2026-10-12T15:26:45Z' },
  ];
  const r = R.signDone(inbox);
  assert.deepEqual(r.map((x) => [x.name, x.svc, x.day]), [['Kappa SOW.pdf', 'DocuSign', '2026-11-02'], ['20261016_Pi_Couriers_Services_Agreement_Final', 'Zoho Sign', '2026-10-20'], ['Mutual_NDA_-_Kappa_-_Us.pdf', 'E-signature', '2026-10-11']]);
  assert.equal(JSON.stringify(r).includes('secret'), false);
});
