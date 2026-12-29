/* What Ask Claude can look up (artifact/ask-data.js), on made-up people and the page's own notes engine. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { LISTS, LOOKUPS, LOOK_MAX } from '../backend/lookups.js';
import { allMeetings } from '../integration/meetings.mjs';

const require = createRequire(import.meta.url);
const { create, tidy, blank, termsOf, SET } = require('../artifact/ask-data.js');
const NOTES = require('../artifact/notes-engine.js');

const NOW = Date.parse('2026-12-23T16:00:00Z');
const PAT = '7000000000000000001'; const DEE = '7000000000000000002'; const SAM1 = '7000000000000000003'; const SAM2 = '7000000000000000004'; const OLD = '7000000000000000005'; const NEW = '7000000000000000006';
const NORTH = '8000000000000000001'; const CONT = '8000000000000000002';
const z = (id, name, x) => ({ id, name, first: name.split(' ')[0], last: name.split(' ')[1], title: '', account: '', account_id: '', camps: [], priority: '', assigned: '', rel: '', li: '', li_slug: '', dnc: false, staff: false, created: '2026-01-05', ...x });

const LONG = 'The rollout plan has four steps. ' + 'We start with the inventory module and then move to billing. '.repeat(40) + 'The last step is training in Tulsa.';
const TRANSCRIPT = Array.from({ length: 2600 }, (_, i) => (i === 1900 ? 'Patrice Lindqvist: The warehouse scanner fails every Monday morning.' : `Mack Example: line ${i} of the call about reporting.`)).join('\n');

const FEED = {
  people: [
    { id: 'm1', name: 'Mack Example', rel: 'self' }, { id: 's1', name: 'Shruti Example', rel: 'internal' }, { id: 'i1', name: 'info@ours.example', rel: 'internal' },
    { id: 'p1', name: 'Patrice Lindqvist', rel: 'partner', zoho_id: PAT, org: 'Northfen Supply' },
    { id: 'p2', name: 'plindqvist@northfen.example', rel: 'unknown' }, /* the same person under an address, tied by the build */
    { id: 'p3', name: 'Dorothea Quillby', rel: 'prospect', zoho_id: DEE, org: 'Contessa Labs' },
    { id: 'k1', name: 'Ravindra Oskolai', rel: 'prospect', org: 'Fabrillo Works' },
    { id: 'x1', name: 'Nobody Private', rel: 'personal' }, { id: 'n1', name: '+1 (214) 555-0123', rel: 'unknown' },
  ],
  items: [
    { id: 'e5', src: 'm365_mail', at: '2026-12-21T15:00:00Z', from: 'p2', title: 'Re: Rollout plan', p: [['p2', 'sender'], ['m1', 'to']], text: LONG + ' Call me on +1 (214) 555-0188 or write to pat.private@northfen.example. Due 2027-01-15.' },
    { id: 'e5b', src: 'm365_mail', at: '2026-12-21T15:00:02Z', from: 'p2', title: 'Re: Rollout plan', p: [['p2', 'sender'], ['m1', 'to']], text: LONG + ' Call me on +1 (214) 555-0188 or write to pat.private@northfen.example. Due 2027-01-15.' },
    { id: 'e4', src: 'm365_mail', at: '2026-12-20T15:00:00Z', from: 'm1', title: 'Rollout plan', p: [['m1', 'sender'], ['p1', 'to']], text: 'Patrice, here is the plan: https://ours.example/plan. Join at https://teams.microsoft.com/l/meetup-join/abc123 with passcode: 9xT2. Regards, Mack' },
    { id: 'e3', src: 'm365_mail', at: '2026-12-22T15:00:00Z', from: 'i1', title: '30-Min Meeting with Patrice', p: [['i1', 'sender'], ['p1', 'to']], text: 'Customer Info Name Patrice' },
    { id: 'w2', src: 'whatsapp', at: '2026-12-10T16:05:00Z', from: 'p1', ck: 'c1', chat: '91@c.us', p: [['p1', 'sender'], ['m1', 'to']], text: 'ok' },
    { id: 'w1', src: 'whatsapp', at: '2026-12-10T16:00:00Z', from: 'm1', ck: 'c1', chat: '91@c.us', p: [['m1', 'sender'], ['p1', 'to']], text: 'Can you send the invoice for October?' },
    { id: 't1', src: 'telegram', at: '2026-12-18T14:00:00Z', from: 's1', chat: 'Sales team', ck: 'g1', p: [], text: 'Patrice Lindqvist wants a discount, keep that between us.' },
    { id: 'c9', src: 'fireflies', at: '2026-11-12T17:00:00Z', end: '2026-11-12T17:45:00Z', title: 'Northfen review', p: [['m1', 'attendee'], ['p1', 'attendee']], text: TRANSCRIPT, sum: 'Bot summary of the review.' },
    { id: 'e2', src: 'm365_mail', at: '2026-08-01T15:00:00Z', from: 'p3', title: 'Budget', p: [['p3', 'sender'], ['s1', 'to']], text: 'We have no budget until spring.' },
    { id: 'k9', src: 'm365_mail', at: '2026-12-19T15:00:00Z', from: 'k1', title: 'Intro', p: [['k1', 'sender'], ['m1', 'to']], text: 'We build shelving and need an invoice tool.' },
    { id: 'z1', src: 'zoho_activity', at: '2026-12-22T10:00:00Z', title: 'x', p: [['p1', 'to']], text: 'invoice invoice' },
  ],
  meetings: [
    { id: 'g1', at: '2026-12-29T16:00:00Z', title: 'Northfen next steps', p: [['p1', 'to'], ['m1', 'to']] },
    { id: 'g2', at: '2026-12-01T16:00:00Z', title: 'Canceled: Northfen sync', cancelled: true, p: [['p1', 'to']] },
    { id: 'g3', at: '2026-12-26T18:00:00Z', title: 'Family dinner at the lake', p: [['k1', 'to']] },
  ],
  commitments: [
    { id: 'q1', iid: 'e4', owner: 'm1', who: 'p1', status: 'open', at: '2026-12-20T15:00:00Z', text: 'Send Patrice two case studies', quote: 'I will send two case studies', due: '2026-12-28T00:00:00Z' },
    { id: 'q2', iid: 't1', owner: 's1', status: 'open', at: '2026-12-18T14:00:00Z', text: 'Update the sheet' },
    { id: 'q3', iid: 'k9', owner: 'k1', who: 'm1', status: 'open', at: '2026-12-19T15:00:00Z', text: 'Share the shelving list' },
    { id: 'q4', iid: 'e4', owner: 'm1', who: 'p1', status: 'done', at: '2026-12-20T15:00:00Z', text: 'Book the room' },
  ],
  partner_notes: [{ pid: 'p1', at: '2026-10-01T10:00:00Z', text: 'Prefers mornings, reachable at 214 555 0188 4' }],
  chat_names: {},
};
const DATA = {
  qa_contact_rows: [
    z(PAT, 'Patrice Lindqvist', { account: 'Northfen Supply', account_id: NORTH, title: 'Owner', camps: ['rp'], priority: '1', assigned: 'Mack', rel: 'Referral Partner', li: 'Connected', raw_email: 'p@northfen.example' }),
    z(DEE, 'Dorothea Quillby', { account: 'Contessa Labs', account_id: CONT, title: 'Operations lead', camps: ['fn'], priority: '3', assigned: 'Shruti', rel: 'Founder Network, Client' }),
    z(SAM1, 'Samuel Brackenridge', { account: 'Contessa Labs', account_id: CONT, title: 'Analyst', priority: '5' }),
    z(SAM2, 'Samuel Brackenridge', { account: 'Northfen Supply', account_id: NORTH, title: 'Buyer', camps: ['icp'] }),
    z(OLD, 'Ottoline Vasquez-Hume', { account: 'Contessa Labs', account_id: CONT, camps: ['rp'], priority: '1', assigned: 'Shruti' }),
    z(NEW, 'Leopold Marchetti', { account: 'Northfen Supply', account_id: NORTH, camps: ['rp'], priority: '1', assigned: 'Shruti', dnc: true }),
  ],
  qa_account_rows: [{ id: NORTH, name: 'Northfen Supply, Inc.', industry: 'Wholesale', website: 'https://northfen.example', contacts: 3, deals: 1, camps: ['rp'] }, { id: CONT, name: 'Contessa Labs', industry: 'Biotech', contacts: 3, deals: 0, camps: [] }],
  feed_ties: [{ p: 'p2', z: PAT }],
  contact_notes: [
    { id: 'nt1', Note_Title: 'Conversation note: Patrice Lindqvist', Parent_Id_id: PAT, Created_Time: '2026-12-11T10:00:00Z', Note_Content: 'Dec 10, 2026: Exact messages:\nMack (Dec 10): "Can you send the invoice for October?"\nPatrice (Dec 10): "Sending it tonight, with the credit note."\nLogged from Screenshot. Next: We owe Patrice a case study.' },
    { id: 'nt2', Note_Title: 'Something else', Parent_Id_id: PAT, Created_Time: '2026-12-11T10:00:00Z', Note_Content: 'not a conversation note' },
  ],
  ff_summaries: [
    { key: 'a|1', ff: 'ffA', zid: PAT, at: '2026-11-12T17:00:00Z', title: 'Northfen review', mins: 45, summary: 'Reviewed reporting and the scanner.', actions: 'Mack to price the scanner fix.' },
    { key: 'b|1', ff: 'ffB', zid: PAT, at: '2026-09-02T17:00:00Z', title: 'First call', mins: 30, summary: 'Introductions and scope.', actions: '' },
  ],
  mtg_people: [{ id: PAT, name: 'Patrice Lindqvist', assigned: 'Mack', priority: '1', n: 2, last: '2026-11-12', next: '2026-12-29T16:00:00Z', sources: [] }, { id: OLD, n: 1, last: '2026-05-04', next: null, sources: [] }],
  deals_tagged: [
    { id: 'd1', deal: 'Northfen reporting', deal_type: 'Fixed Bid', kind: 'Client', stage: 'Proposals', account: 'Northfen Supply', account_id: NORTH, contact: 'Patrice Lindqvist', contact_id: PAT, amount: 0, created: '2026-11-15', updated: '2026-12-02', next_step: 'Send the price' },
    { id: 'd2', deal: 'Contessa portal', deal_type: 'SaaS', kind: 'Client', stage: 'Closed Lost', account: 'Contessa Labs', account_id: CONT, contact: 'Dorothea Quillby', contact_id: DEE, amount: 9000, created: '2026-03-15', updated: '2026-04-02', loss_reason: 'No budget' },
  ],
  sign_docs: [
    { id: 's1', Name: 'Referral_Partner_Agreement_Northfen', zohosign__Document_Status: 'Signed', zohosign__Date_Sent: '2026-10-01', zohosign__Date_Completed: '2026-10-03', zohosign__Contact: 'Patrice Lindqvist', zohosign__Contact_id: PAT, zohosign__Account: 'Northfen Supply', zohosign__Account_id: NORTH },
    { id: 's2', Name: 'Akhani_LLC_MNDA', zohosign__Document_Status: 'Out for signature', zohosign__Date_Sent: '2026-12-10', zohosign__Document_Deadline: '2027-01-02', zohosign__Contact: 'Dorothea Quillby', zohosign__Contact_id: DEE },
    { id: 's3', Name: 'Old copy', zohosign__Document_Status: 'Recalled', zohosign__Contact_id: DEE },
  ],
  open_tasks: [{ id: 't1', Subject: 'Shruti to call back', Due_Date: '2026-12-20', Who_Id: 'Dorothea Quillby', Who_Id_id: DEE, Status: 'Not Started' }],
  introductions: [{ id: DEE, Full_Name: 'Dorothea Quillby', Title: 'Operations lead', Account_Name: 'Contessa Labs', Introduced_By_Contact: 'Patrice Lindqvist', Introduced_By_Contact_id: PAT, Created_Time: '2026-07-01T00:00:00Z' }],
  deal_signals: [{ kind: 'need', zid: DEE, name: 'Dorothea Quillby', company: 'Contessa Labs', need: 'A patient portal', last: '2026-12-01', covered: null, ev: [{ quote: 'we still need that portal' }] }, { kind: 'need', zid: PAT, need: 'Reporting', covered: { id: 'd1' } }, { kind: 'run' }],
  non_zoho: [{ key: 'aaaabbbbccccdddd', name: 'Isolde Farraday', company: 'Quarrystone', category: 'work', reason: 'no_zoho_record', last_in: '2026-12-22T10:00:00Z', last_out: '2026-12-21T10:00:00Z', m: [] }, { key: 'eeeebbbbccccdddd', name: 'Private Friend', category: 'personal', reason: 'no_zoho_record' }],
  account_caps: [{ id: NORTH, Account_Name: 'Northfen Supply, Inc.', Partner_Tier: 'Premium', Capability_Areas: ['Data and BI'], Skills_Tools: 'Power BI, Tableau', Coverage: 'Texas' }],
  acct_intel: [{ aid: NORTH, kind: 'told', src: 'call', text: 'We staff two Power BI teams.', at: '2026-11-12' }],
  res_candidates: [{ kind: 'cand', n: 'Casimir Oduya', role: 'Network Engineer', yrs: 9, ct: 'Mexico', skills: ['Cisco', 'CCNP'], sum: 'Runs campus networks.', mo: '2026-10', flag: 'Overlapping dates' }],
  mn_rows: [{ k: 4, name: 'Gwendolyn Aske', position: 'Partner', company: 'Aske Advisory', url: 'https://www.linkedin.com/in/gaske', connected: '2021-02-03', fit: 'A', type: 'consultant', why: 'Advises owners', zoho_id: null }, { k: 5, name: 'Patrice Lindqvist', zoho_id: PAT }],
  c90: [{ from: '2026-11-01', to: '2027-01-31', revenue: 5200, openValue: 9000, openCount: 2, target: { revenue: 82500 }, tracks: [{ label: 'Referral Business', revenue: 5200, openValue: 9000, openCount: 1, closed: 1, target: { revenue: 60000, closed: 3 } }] }],
};
/* the one list of meetings, made from the calendars and calls above as the build makes it */
DATA.all_meetings = allMeetings({ history: FEED, ff_summaries: DATA.ff_summaries, contact_notes: DATA.contact_notes, meetings: [{ id: 'zm1', Who_Id: { id: DEE, name: 'Dorothea Quillby' }, Event_Title: 'Scoping', Start_DateTime: '2026-12-15T16:00:00Z', Meeting_Status: 'Scheduled' }] },
  { contacts: DATA.qa_contact_rows.map((r) => ({ id: r.id, Full_Name: r.name, Account_Name: { id: r.account_id, name: r.account } })), nowMs: NOW }).rows;
const NONZOHO = { aaaabbbbccccdddd: [{ at: '2026-12-22T10:00:00Z', dir: 'in', account: 'mack', text: 'Happy to talk about the quarry billing.' }] };
const make = (over = {}) => create({
  rows: (id) => (over.data && id in over.data ? over.data[id] : DATA[id]) || [],
  feed: async () => (over.feed === undefined ? FEED : over.feed),
  nonZoho: async () => NONZOHO, now: () => NOW, pause: async () => {}, notes: NOTES, full: over.full,
  view: over.view || {},
});
const ask = async (name, input, over) => { const r = await make(over).run(name, input); return r; };

test('every lookup Claude is offered is answered here, and every list', async () => {
  const d = make();
  assert.deepEqual([...d.names].sort(), LOOKUPS.map((t) => t.name).sort());
  assert.deepEqual([...d.lists].sort(), Object.keys(LISTS).sort());
  for (const list of Object.keys(LISTS)) { const r = await d.run('list_records', { list }); assert.ok(r.text && !r.error, list + ': ' + r.text); assert.ok(r.what.length < 200, list); }
  for (const t of LOOKUPS) assert.ok(d.doing(t.name, {}).endsWith('…'), t.name);
  assert.ok(SET.result + 1500 <= LOOK_MAX.result);
  const odd = await d.run('delete_everything', {}); assert.equal(odd.error, true);
  const none = await d.run('get_person', null); assert.equal(typeof none.text, 'string');
});

test('one person: both of the bot’s records of them, each message once and in full, and what the systems hold', async () => {
  const r = await ask('get_person', { person: 'Patrice Lindqvist' });
  const t = r.text;
  assert.equal(t.split('The rollout plan has four steps').length - 1, 1, 'one copy of an email that reached two mailboxes, from the record known only by an address');
  assert.ok(t.includes('The last step is training in Tulsa.'), 'a long email is not cut to its first lines');
  assert.match(t, /\[2026-12-21 9:00 AM CT\] Email, from them \| Re: Rollout plan/);
  assert.match(t, /Booked: Tue 2026-12-29 10:00 AM CT “Northfen next steps”/);
  assert.match(t, /Meetings held: 2 \(2026-11-12 “Northfen review” \(recorded\); 2026-09-02 “First call” \(recorded\)\)/);
  assert.match(t, /Not counted as held: 2026-12-01 “Northfen sync”: called off/);
  assert.match(t, /Last message from them: 2026-12-21 by Email\. Last message from us: 2026-12-20 by Email \(Mack\)/, 'a booking notice sent for us is not our last message');
  assert.match(t, /a booking or calendar notice, sent automatically/);
  assert.match(t, /Referral Partner Agreement Northfen: Signed, completed 2026-10-03/);
  assert.match(t, /Northfen reporting \| Fixed Bid \| stage Proposals \| no amount entered/);
  assert.match(t, /They introduced 1 person to us: Dorothea Quillby/);
  assert.match(t, /Mack \(our side\) said they would: Send Patrice two case studies \| due 2026-12-28/);
  assert.ok(!t.includes('Book the room'), 'a promise already kept is not open');
  assert.match(t, /Summary: Reviewed reporting and the scanner\./);
  assert.match(t, /whole transcript, [\d,]+ characters: read_item f:c9/);
  assert.match(t, /NAMED IN OUR TEAM’S OWN TELEGRAM \(1 time/);
  assert.ok(t.includes('Sending it tonight, with the credit note.'), 'a message only a note holds');
  assert.equal(t.split('Can you send the invoice for October?').length - 1, 1, 'the same message in the history and in a note is said once');
  assert.match(t, /Next step noted then: We owe Patrice a case study/);
  assert.match(r.what, /Patrice Lindqvist: \d+ messages, 3 calls and meetings|Patrice Lindqvist: \d+ messages, 2 calls and meetings/);
});

test('an address, a phone number, a join link and a passcode never leave the page; a date and a plain link do', async () => {
  const all = [];
  const d = make();
  for (const [n, q] of [['get_person', { person: PAT }], ['get_company', { company: 'Northfen Supply' }], ['search_history', { words: 'rollout | plan | mornings' }], ['read_item', { id: 'f:e5' }], ['read_item', { id: 'f:e4' }], ['find_people', { words: 'northfen' }], ['find_people', {}]]) all.push((await d.run(n, q)).text);
  const t = all.join('\n');
  for (const bad of ['555-0188', '555 0188', '555-0123', 'pat.private', '@northfen', '9xT2', 'meetup-join', 'p@northfen']) assert.ok(!t.includes(bad), bad);
  assert.ok(t.includes('2027-01-15') && t.includes('https://ours.example/plan') && t.includes('[meeting link]') && t.includes('[number]') && t.includes('[email]'));
  assert.equal(tidy('Between 2026 - 2027 we paid $12,500 on 2026-11-20.'), 'Between 2026 - 2027 we paid $12,500 on 2026-11-20.');
  assert.equal(tidy('Lines 200.00 300.00 400.00, total 900.00'), 'Lines 200.00 300.00 400.00, total 900.00');
  assert.match(t, /plindqvist at northfen\.example|Patrice Lindqvist/);
  assert.equal(tidy('It is teams.live.com/meet/943?p=ab or meeting.zoho.com/meeting/public/x now'), 'It is [meeting link] or [meeting link] now', 'a join link without https goes too');
  assert.equal(tidy('See https://www.google.example/url?q=https://meet.google.com%2Fabc-defg&x=1 and https://safe.example/?url=https%3A%2F%2Fteams.microsoft.com%2Fl%2Fmeetup'), 'See [meeting link] and [meeting link]', 'and one wrapped inside another link');
  assert.equal(tidy('Read https://ours.example/zoom-guide first'), 'Read https://ours.example/zoom-guide first');
  assert.equal(tidy('https://ours.example/call?tel=214-555-0188&id=2026-12-20'), 'https://ours.example/call?tel=[number]&id=2026-12-20');
  assert.equal(tidy('Meeting ID: 234 567 890 12 3 Passcode: aB3xY9 See you on the 4th'), 'Meeting ID: [removed] Passcode: [removed] See you on the 4th');
});

test('a link is cleaned of what it carries: a dial-in page, a number, an address, a PIN or a sign-in token', () => {
  assert.equal(tidy('More numbers: https://tel.meet/abc-defg-hij?pin=1234567890123&hs=1 and https://dialin.teams.microsoft.com/8b1c?id=555010199 or us02web.zoom.us/u/kd2x'), 'More numbers: [meeting link] and [meeting link] or [meeting link]');
  assert.equal(tidy('https://wa.me/12145550188?text=hi https://api.whatsapp.com/send?phone=%2B12145550188&text=hi'), 'https://wa.me/[number]?text=hi https://api.whatsapp.com/send?phone=[number]&text=hi');
  assert.equal(tidy('https://files.example/get?id=7&token=ab12cd&x=1 https://ours.example/in?u=pat%40northfen.example'), 'https://files.example/get?id=7&token=[removed]&x=1 https://ours.example/in?u=[email]');
  assert.equal(tidy('https://safe.example/?url=https%3A%2F%2Fours.example%2Fopen%3Fpwd%3Dab12cd%26page%3D2&z=1'), 'https://safe.example/?url=https%3A%2F%2Fours.example%2Fopen%3Fpwd%3D[removed]%26page%3D2&z=1', 'inside a wrapped link too');
  assert.equal(tidy('https://docs.example/document/d/1AbC/edit?usp=sharing#heading=h.2 and https://video.example/watch?v=x1y2'), 'https://docs.example/document/d/1AbC/edit?usp=sharing#heading=h.2 and https://video.example/watch?v=x1y2', 'an ordinary link stays whole');
  assert.equal(tidy('Call +1 (214) 555\u20110188 or 214\u2013555\u20130188, PIN: \u202a123 456 789 0123\u202c# before 12-20-2026 10:00'), 'Call [number] or [number], PIN: [removed]# before 12-20-2026 10:00', 'any hyphen, and marks nobody sees');
  assert.equal(tidy('Access code: 1234567 Meeting number (access code): 2345 678 9012 Your sign-in code is 482913.'), 'Access code: [removed] Meeting number (access code): [removed] Your sign-in code is [removed]');
});

test('blank: the screen and the lists lose addresses and numbers, and keep every figure', () => {
  const screen = 'Partner | Never Met | Met Once | Twice\nEveryone | 56 | 16 | 11\nTotals 56 16 11 4 6 93 8 2026 120 450\n$5,200 of $82,500 | 6.3% | 37 working days | 2026-12-20\n1,106 people, 2,784 rows, 105,731 items';
  assert.equal(blank(screen), screen);
  assert.equal(blank('Same phone | (214) 555-0188 | 214.555.0188 | 214 555 0188 | 2145550188 | +91 98765 00000'), 'Same phone | [number] | [number] | [number] | [number] | [number]');
  assert.equal(blank('Shared email | pat@northfen.example | Join https://teams.microsoft.com/l/meetup-join/19%3a | Passcode: aB3xY9 now'), 'Shared email | [email] | Join [meeting link] | Passcode: [removed] now');
  assert.equal(blank('1-214-555-0188 | +1-(214) 555-0188 | wa.me/12145550188 | 98765 00000 | 214\u2011555\u20110188 | (214)555-0188 | +1\u00a0(214)\u00a0555-0188 | 214) 555-0188'), '[number] | [number] | wa.me/[number] | [number] | [number] | [number] | [number] | [number]');
  assert.equal(blank('Week of Dec 7-13 | 2026-12-20 14 22 | 12-20-2026 10 | $5,200 - $82,500 | 1,234.555 678 9012 | 10-12 14-16'), 'Week of Dec 7-13 | 2026-12-20 14 22 | 12-20-2026 10 | $5,200 - $82,500 | 1,234.555 678 9012 | 10-12 14-16', 'dates, ranges and amounts stay');
  assert.equal(blank('[6988700000000000010] n:6988700000000000011 2026-12-20T10:00:00Z'), '[6988700000000000010] n:6988700000000000011 2026-12-20T10:00:00Z', 'a record id and a time stay');
});

test('the tidied history: an answer to an invitation is said only when a person wrote in it, and our half of a WhatsApp chat is said once', async () => {
  const { tidyFeed } = await import('../integration/kinds.mjs');
  const item = (id, at, p, o) => ({ id, src: 'm365_mail', at, title: 'x', text: '', p, ...o });
  const raw = { ...FEED, meetings: [...FEED.meetings, { id: 'g9', at: '2027-01-08T16:00:00Z', title: 'Yard walk', p: [['p1', 'to']] }], items: [
    item('a3', '2026-12-23T12:00:00Z', [['p1', 'from'], ['m1', 'to']], { title: 'Automatic reply: Rollout plan', text: 'I am on a boat until Monday.' }),
    item('a2', '2026-12-22T21:00:00Z', [['p1', 'from'], ['m1', 'to']], { title: 'Accepted: Yard walk', text: 'Patrice Lindqvist has accepted this invitation.\n\nYard walk\nWhen\nFri Jan 8' }),
    item('a1', '2026-12-22T20:00:00Z', [['p1', 'from'], ['m1', 'to']], { title: 'Tentative: Yard walk', text: 'Could we start an hour later?' }),
    { id: 'w9', src: 'whatsapp', at: '2026-12-22T18:00:00Z', ck: 'c1', chat: '91@c.us', p: [['m1', 'sender']], text: 'Bringing the scanner on Friday.' },
    ...FEED.items,
  ] };
  const thread = { zid: PAT, thread: 'th9', one: true, last_ours: '2026-12-22T18:00:00Z', msgs: [{ at: '2026-12-22T18:00:00Z', exact: true, side: 'ours', by: 'Mack', t: 'Bringing the scanner on Friday.' }] };
  const t = (await make({ feed: tidyFeed(raw).feed, data: { wa_threads: [thread] } }).record(PAT)).text;
  assert.equal(t.split('Bringing the scanner on Friday.').length - 1, 1, 'in the bot’s history and in its WhatsApp note, said once');
  assert.match(t, /WhatsApp, from our side \(Mack\): Bringing the scanner on Friday\./);
  assert.match(t, /Email, from them \| Tentative: Yard walk: Could we start an hour later\?/);
  assert.ok(!t.includes('has accepted this invitation'));
  assert.match(t, /Email \(a booking or calendar notice, sent automatically\), from them \| Automatic reply: Rollout plan/);
  assert.match(t, /Last message from them: 2026-12-22 by Email\. Last message from us: 2026-12-22 by WhatsApp \(Mack\)/);
});

test('a sender on record only under a phone number or an address is never named by it', async () => {
  const thread = { zid: DEE, thread: 'th1', one: true, last_ours: '2026-12-21T10:00:00Z', last_ours_by: '+91 98765 00000', last_theirs: '2026-12-20T10:00:00Z',
    msgs: [{ at: '2026-12-21T10:00:00Z', exact: true, side: 'ours', by: '+91 98765 00000', t: 'We can start in January.' }, { at: '2026-12-20T10:00:00Z', exact: true, side: 'theirs', by: 'Dorothea Quillby', t: 'When could you start?' }] };
  const touch = [{ key: 'z:' + PAT, zid: PAT, in: null, out: { at: '2026-12-22T19:00:00Z', ch: 'Email', by: 'someone.private@mail.example' }, promises: [] }];
  const d = make({ data: { wa_threads: [thread], touch_all: touch, mail_days: [{ zid: OLD, day: '2026-12-19', by: 'info@techtranspire.com' }] } });
  const dee = (await d.record(DEE)).text; const pat = (await d.record(PAT)).text; const old = (await d.record(OLD)).text;
  assert.match(dee, /WhatsApp, from our side: We can start in January\./); assert.match(dee, /Last message from us: 2026-12-21 by WhatsApp\./);
  assert.match(pat, /Last message from us: 2026-12-22 by Email\./);
  assert.match(old, /Last message from us: 2026-12-19 by Email \(info@\)/, 'our own mailbox by its short name');
  for (const bad of ['98765', 'someone.private', 'techtranspire']) assert.ok(!(dee + pat + old).includes(bad), bad);
  assert.ok(!(await d.run('find_people', {})).text.includes('98765'));
});

test('people: filters, who has gone quiet, names two people share, and nobody', async () => {
  const p1 = await ask('find_people', { campaign: 'b2b', priority: ['1'] });
  assert.match(p1.text, /^3 people fit \(b2b, Priority 1\)\. CRM owners: Shruti 2, Mack 1\./);
  assert.match(p1.text, /Leopold Marchetti .*DO NOT CONTACT/);
  assert.match(p1.text, /Patrice Lindqvist \[7000000000000000001\] \| Owner \| Northfen Supply \| B2B \| P1 \| owner Mack \| Referral Partner \| last met 2026-11-12 \(2 meetings held\); next meeting 2026-12-29; they last wrote 2026-12-21 \(Email\); we last wrote 2026-12-20 \(Email, Mack\)/);
  const quiet = await ask('find_people', { quiet_days: 60 });
  assert.match(quiet.text, /Dorothea Quillby/); assert.match(quiet.text, /Ottoline Vasquez-Hume/);
  assert.ok(!/Patrice Lindqvist \[/.test(quiet.text));
  assert.match(quiet.text, /Not listed: \d+ more were never in contact/);
  assert.match((await ask('find_people', { owner: 'nobody', met: 'never_met', campaign: 'icp' })).text, /1 person fits/);
  assert.match((await ask('find_people', { role: 'Clients' })).text, /Dorothea Quillby/);
  const two = await ask('get_person', { person: 'Samuel Brackenridge' });
  assert.match(two.text, /2 people on record could be “Samuel Brackenridge”\. Ask again with the id/);
  assert.match((await ask('get_person', { person: 'Samuel Brackenridge (Contessa)' })).text, /^PERSON\nName: Samuel Brackenridge \[7000000000000000003\]/);
  assert.match((await ask('get_person', { person: 'Patrice' })).text, /^PERSON\nName: Patrice Lindqvist/);
  const no = await ask('get_person', { person: 'Zebedee Nought' });
  assert.match(no.text, /Nobody called “Zebedee Nought” is on record/); assert.equal(no.empty, true);
  const near = await ask('get_person', { person: 'Patricia Lindqvist' });
  assert.match(near.text, /Close by name:\n- Patrice Lindqvist/);
});

test('people who are not in Zoho, and LinkedIn connections only when asked for', async () => {
  const k = await ask('get_person', { person: 'Ravindra Oskolai' });
  assert.match(k.text, /not in Zoho; our bot labels them prospect\. So the CRM holds no Priority, owner, deal or task/);
  assert.match(k.text, /We build shelving/);
  assert.ok(!k.text.includes('Family dinner'), 'a calendar entry with nobody from Zoho on it keeps its title to itself');
  assert.match(k.text, /Booked: Sat 2026-12-26/);
  const li = await ask('get_person', { person: 'Isolde Farraday' });
  assert.match(li.text, /Happy to talk about the quarry billing/);
  assert.match((await ask('get_person', { person: 'Private Friend' })).text, /Nobody called/);
  assert.match((await ask('find_people', { words: 'aske' })).text, /LinkedIn connections outside the CRM were not searched/);
  const conn = await ask('find_people', { words: 'aske', linkedin_connections: true });
  assert.match(conn.text, /Gwendolyn Aske \[m:4\] \| Partner \| Aske Advisory \| not in Zoho; LinkedIn connection of Mack since 2021-02-03/);
  assert.match((await ask('get_person', { person: 'm:4' })).text, /graded A as a partner prospect; consultant; why: Advises owners/);
});

test('search: words, phrases, alternatives, who wrote, days and whole transcripts', async () => {
  const inv = await ask('search_history', { words: 'invoice' });
  assert.match(inv.text, /^2 items match “invoice”, newest first/, inv.text);
  assert.ok(!inv.text.includes('invoice invoice'), 'a CRM activity line is not a message');
  const tr = await ask('search_history', { words: '"scanner fails"' });
  assert.match(tr.text, /\[f:c9\].*\| Call \| with Mack, Patrice Lindqvist \| Northfen review: .*scanner fails every Monday/s);
  assert.ok(tr.text.length < 2000, 'the passage, not the transcript');
  assert.match((await ask('search_history', { words: 'shelving | budget', from_side: 'them' })).text, /^2 items match/);
  assert.match((await ask('search_history', { words: 'budget', from: '2026-12-01' })).text, /Nothing on record matches “budget”, from Dec 1, 2026/);
  assert.match((await ask('search_history', { person: 'Patrice Lindqvist', source: 'whatsapp' })).text, /^2 items match with Patrice Lindqvist, whatsapp/);
  const tg = await ask('search_history', { words: 'discount' });
  assert.match(tg.text, /Telegram \(our team’s own chat: internal\) in “Sales team” \| our side \(Shruti\)/);
  const miss = await ask('search_history', { words: 'invoice shelving tractor' });
  assert.match(miss.text, /“invoice” alone: 3; “shelving” alone: 1; “tractor” alone: 0/);
  assert.equal((await ask('search_history', {})).error, true);
  assert.equal(termsOf('invoice | "net 30" credit').length, 2);
});

test('one item in full: a transcript in parts, a chat message with what was said around it, a note', async () => {
  const one = await ask('read_item', { id: 'f:c9' });
  assert.match(one.text, /^Call of 2026-11-12 11:00 AM CT \| Northfen review\nOn the call: Mack, Patrice Lindqvist\nPart 1 of \d/);
  assert.match(one.text, /continues: read_item f:c9, part 2/);
  const parts = []; for (let i = 1; i < 9; i += 1) { const r = await ask('read_item', { id: 'f:c9', part: i }); if (r.error) break; parts.push(r.text); }
  assert.ok(parts.join('').includes('scanner fails every Monday'), 'the middle of a long call can be reached');
  assert.ok(parts.every((p) => p.length <= LOOK_MAX.result));
  const chat = await ask('read_item', { id: 'f:w1' });
  assert.match(chat.text, /\(this one\) 2026-12-10 10:00 AM CT our side \(Mack\): Can you send the invoice for October\?\n2026-12-10 10:05 AM CT Patrice Lindqvist: ok/);
  assert.match((await ask('read_item', { id: 'n:nt1' })).text, /Conversation note of 2026-12-10 on Patrice Lindqvist[\s\S]*Next step noted: We owe Patrice a case study/);
  assert.match((await ask('read_item', { id: 'c:ffB' })).text, /Introductions and scope/);
  assert.equal((await ask('read_item', { id: 'f:nope' })).error, true);
});

test('lists: filtered by status, owner, person, company, days and words', async () => {
  const L = (q, over) => ask('list_records', q, over).then((r) => r.text);
  assert.match(await L({ list: 'deals', status: 'open' }), /^1 in the list of deals, open\.[\s\S]*Northfen reporting/);
  assert.match(await L({ list: 'deals', owner: 'Shruti' }), /Contessa portal[\s\S]*\$9,000[\s\S]*lost because: No budget/);
  assert.match(await L({ list: 'agreements', status: 'out' }), /^1 in the list[\s\S]*Akhani LLC MNDA \| Out for signature \| Dorothea Quillby/);
  assert.match(await L({ list: 'agreements', status: 'signed' }), /^1 in the list[\s\S]*Referral Partner Agreement/);
  const m = await L({ list: 'meetings' });
  assert.match(m, /Tue 2026-12-29 10:00 AM CT \| Northfen next steps \| with Patrice Lindqvist, Northfen Supply/);
  assert.match(m, /title not shown: nobody on it is a Zoho contact/); assert.ok(!m.includes('Family dinner'));
  assert.match(m, /Scoping[^\n]*in Zoho only: no calendar entry or recording confirms it/);
  assert.match(await L({ list: 'tasks', owner: 'Shruti' }), /Shruti to call back \| due 2026-12-20 \(overdue\)/);
  const pr = await L({ list: 'promises' });
  assert.match(pr, /^2 in the list of promises/); assert.ok(!pr.includes('Update the sheet'), 'a task said in the team chat is not a promise to anyone');
  assert.match(await L({ list: 'promises', owner: 'Mack' }), /^1 in the list/);
  assert.match(await L({ list: 'possible_deals' }), /A patient portal[^\n]*“we still need that portal”/);
  assert.ok(!(await L({ list: 'possible_deals' })).includes('Reporting'), 'a need an open deal covers is not a possible deal');
  assert.match(await L({ list: 'introductions', person: 'Patrice Lindqvist' }), /Patrice Lindqvist \[\d+\] introduced Dorothea Quillby/);
  assert.match(await L({ list: 'outreach', from: '2026-12-10', to: '2026-12-10' }), /2026-12-10 \| Mack \| WhatsApp \| 1 person: Patrice Lindqvist/);
  assert.match(await L({ list: 'notes', words: 'credit note' }), /\[n:nt1\] 2026-12-10 \| Patrice Lindqvist/);
  assert.match(await L({ list: 'capabilities', words: '"power bi"' }), /^1 in the list[\s\S]*Northfen Supply, Inc\. \[\d+\] \| tier Premium[\s\S]*they said: We staff two Power BI teams/);
  const cand = await L({ list: 'capabilities', words: 'network mexico' });
  assert.match(cand, /Job candidate Casimir Oduya \| Network Engineer \| 9 years \| Mexico/); assert.ok(!cand.includes('Overlapping'));
  assert.match(await L({ list: 'targets' }), /90-day target, 2026-11-01 to 2027-01-31: \$5,200 closed of \$82,500/);
  assert.match(await L({ list: 'daily_counts' }), /not part of what this login opens, or has not loaded yet/);
  assert.equal((await ask('list_records', { list: 'secrets' })).error, true);
});

test('the lists the page works out itself are passed on as it works them out', async () => {
  const series = { last: '2026-12-22', coveredTo: '2026-12-22', goals: { follow: 10, two: 2, online: 2, inPerson: 1 }, tracked: (d) => !['2026-12-19', '2026-12-20'].includes(d), followed: [{ day: '2026-12-22', id: PAT, name: 'Patrice Lindqvist', owner: 'Mack' }], two: [], meetings: [{ day: '2026-12-22', name: 'Dorothea Quillby', mode: 'online' }] };
  const view = {
    series: () => series, gaps: () => 'B2B PARTNERS: held back at Referred deals\n- Followed up: on target',
    myDay: () => ({ owed: [{ zid: PAT, name: 'Patrice Lindqvist', company: 'Northfen Supply', kind: 'Reply owed', what: 'Reply on Email', why: 'They wrote 2 days ago', since: Date.parse('2026-12-21T15:00:00Z'), owner: 'Mack', also: [] }] }),
    missed: () => [{ zid: DEE, name: 'Dorothea Quillby', company: 'Contessa Labs', owner: 'Shruti', flags: [{ kind: 'met', text: 'Met on Dec 15. Nothing since.' }] }],
    followUps: () => [{ id: PAT, name: 'Patrice Lindqvist', account: 'Northfen Supply', priority: '1', owner: 'Mack', band: 'Reply owed', score: 81, reach: { why: 'They wrote 2 days ago' }, reaction: { label: 'Happy' }, business: { reasons: ['Runs their firm'] } }],
  };
  const L = (q) => ask('list_records', q, { view }).then((r) => r.text);
  assert.match(await L({ list: 'daily_counts', from: '2026-12-18' }), /Tue 2026-12-22 \| followed up with 1 \(goal 10\): Patrice Lindqvist \| new two-way conversations 0 \(goal 2\) \| online meetings 1 \(goal 2\): Dorothea Quillby/);
  assert.match(await L({ list: 'targets' }), /held back at Referred deals/);
  const owed = await L({ list: 'owed' });
  assert.match(owed, /^2 in the list of owed[\s\S]*Reply owed: Reply on Email \(They wrote 2 days ago\) \| since 2026-12-21 \| Mack[\s\S]*possibly missed: Met on Dec 15/);
  assert.match(await L({ list: 'owed', owner: 'Shruti' }), /^1 in the list/);
  assert.match(await L({ list: 'follow_ups' }), /Patrice Lindqvist \[\d+\], Northfen Supply \| P1 \| Mack \| Reply owed \| They wrote 2 days ago \| reaction Happy \| Runs their firm/);
});

test('a company: its people, deals, papers and what it can do', async () => {
  const r = await ask('get_company', { company: 'northfen supply' });
  assert.match(r.text, /^COMPANY: Northfen Supply, Inc\. \[8000000000000000001\]/);
  assert.match(r.text, /Partner tier: Premium/); assert.match(r.text, /They said \(call, 2026-11-12\): We staff two Power BI teams/);
  assert.match(r.text, /People \(3\):/); assert.match(r.text, /Northfen reporting/); assert.match(r.text, /Referral Partner Agreement Northfen: Signed/);
  assert.match((await ask('get_company', { company: 'Fabrillo' })).text, /COMPANY: Fabrillo \(not an Account in Zoho\)[\s\S]*Ravindra Oskolai/);
  assert.match((await ask('get_company', { company: 'Nowhere Ltd' })).text, /No company called “Nowhere Ltd” is on record/);
});

test('a login with part of the data, and a history that did not load, are both said', async () => {
  assert.match((await ask('find_people', { words: 'northfen' }, { full: false })).text, /This login opens only part of the dashboard’s data/);
  const gone = await ask('get_person', { person: 'Nobody Atall' }, { full: false });
  assert.match(gone.text, /is in the part of the data this login opens/);
  assert.doesNotMatch(gone.text, /not in the CRM/, 'a login that cannot see the records never says someone is not in them');
  const no = await ask('get_person', { person: 'Patrice Lindqvist' }, { feed: null });
  assert.match(no.text, /The bot’s full history could not be loaded just now/); assert.match(no.text, /Sending it tonight/);
  const empty = await ask('find_people', { words: 'northfen' }, { feed: null, data: Object.fromEntries(Object.keys(DATA).map((k) => [k, []])) });
  assert.equal(empty.empty, true);
});

test('the record a question starts from, and the people a question names', async () => {
  const d = make();
  const r = await d.record(PAT);
  assert.equal(r.first, 'Patrice'); assert.ok(r.text.length <= SET.pack && r.text.includes('Tulsa'));
  const small = await d.record(PAT, 3500);
  assert.ok(small.text.length <= 3500, String(small.text.length)); assert.match(small.text, /oldest (?:is|are) not shown/);
  assert.equal(await d.record('123'), null);
  /* the same record for an agent of one's own: no ids and no word of the lookups, which it does not have */
  const mine = (await d.record(PAT, 0, true)).text; assert.ok(/read_item|\[\d{5,}\]/.test(r.text) && !/read_item|search_history|get_person|\[\d{5,}\]/.test(mine));
  const shorter = (await d.record(PAT, 3500, true)).text; assert.ok(!/search_history/.test(shorter)); assert.match(shorter, /oldest are left out for length/);
  const named = d.namedIn('What should Mack say to Patrice Lindqvist before the call with Dorothea Quillby?');
  assert.deepEqual(named.map((p) => p.name).sort(), ['Dorothea Quillby', 'Patrice Lindqvist']);
  assert.equal(d.namedIn('Where is Samuel Brackenridge?').length, 0, 'two people of one name: Claude asks which');
});

test('a message written on the spot goes with what we last said to them, the name they go by, and whether we have talked and met', async () => {
  const d = make();
  const pat = await d.forMessage(PAT);
  assert.equal(pat.name, 'Patrice Lindqvist'); assert.equal(pat.first, 'Patrice', 'the name our own message opens on');
  assert.ok(pat.text.startsWith('PERSON'), 'the same record every other question reads');
  assert.ok(pat.known); assert.ok(pat.met, 'a recorded call in November');
  assert.ok(pat.before.length >= 2 && pat.before.length <= 8);
  assert.match(pat.before[0], /here is the plan/, 'newest first');
  assert.ok(pat.before.some((t) => /invoice for October/.test(t)), 'on every channel');
  const all = pat.before.join('\n');
  assert.doesNotMatch(all, /Customer Info/, 'a booking notice is not something we said');
  assert.doesNotMatch(all, /The rollout plan has four steps/, 'nor are their words');
  assert.doesNotMatch(all, /teams\.microsoft\.com|@|555/, 'and no join link, address or number goes along');
  const none = await d.forMessage(SAM1);
  assert.deepEqual(none.before, []); assert.equal(none.known, false); assert.equal(none.met, false);
  assert.equal(await d.forMessage('123'), null);
});

test('the name to greet someone by: what we call them, else the first whole word of their first name', async () => {
  const called = async (name, first, said) => {
    const id = '7000000000000000900';
    const items = said ? [{ id: 'g0', src: 'linkedin', at: '2026-12-01T15:00:00Z', from: 'm1', p: [['m1', 'sender'], ['g', 'to']], text: said }] : [];
    const d = make({ feed: { ...FEED, people: [...FEED.people, { id: 'g', name, rel: 'prospect', zoho_id: id }], items }, data: { qa_contact_rows: [z(id, name, { first })] } });
    return (await d.forMessage(id)).first;
  };
  assert.equal(await called('Samuel Quillfeather', 'Samuel', 'Hi Sam, good to meet you.'), 'Sam');
  assert.equal(await called('Candace Orrowby', 'Candace', 'Can you send the plan?'), 'Candace', 'a question is not a greeting');
  assert.equal(await called('B. Rameshwari Tolk', 'B. Rameshwari', ''), 'Rameshwari', 'past an initial');
  assert.equal(await called('Dorrin Vask', 'Dorrin', 'Hi Lena, passing this to Dorrin.'), 'Dorrin', 'a greeting to someone else is not theirs');
});
