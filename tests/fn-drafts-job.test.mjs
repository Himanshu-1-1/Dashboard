/* The daily drafts job (scripts/fn_drafts.mjs) run for real against a stand-in Claude API and a stand-in backend, on sealed
   made-up inputs. Nothing here touches a network beyond this machine, and every person, company and message is invented. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { constants, createCipheriv, createHash, createPrivateKey, generateKeyPairSync, publicEncrypt, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataRootFrom, jobAuthOf } from '../scripts/lock_kdf.mjs';

const JOB = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'fn_drafts.mjs');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pub = publicKey;
const PROOF = jobAuthOf(dataRootFrom(createPrivateKey(PEM)));
const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
const seal = (name, obj) => {
  const k = randomBytes(32); const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  writeFileSync(join(dir, 'in', name), JSON.stringify({ v: 1, alg: 'RSA-OAEP-256+A256GCM', key: publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k).toString('base64'), iv: iv.toString('base64'), data: body.toString('base64') }));
};
const B2B = 'May 2026 - 100 B2B';
const rows = (list) => ({ status: 'success', data: { data: list } });

/* ---------- the made-up people ---------- */
const Z = (id, first, last, o = {}) => ({ id: String(id), Full_Name: `${first} ${last}`, First_Name: first, Last_Name: last, Email: o.email === null ? null : o.email || `${first.toLowerCase()}@${last.toLowerCase()}co.example`, Personal_Email: null, Title: o.title || 'Owner',
  Account_Name: { id: '9' + id, name: o.co || `${last} Works` }, Relationship_Type: o.rel || [], Contact_Types: [], Tag: (o.tags || []).map((name) => ({ name })), Priority: o.pr || null, DO_NOT_CONTACT: Boolean(o.dnc), Assigned: o.owner || 'Mack Akhani', LI_Connect: o.li || null, LinkedIn: null });
const booked = Z(3001, 'Avery', 'Quill', { rel: ['Client'], co: 'Quillfield Foods' }); /* a meeting this week */
const asks = Z(3002, 'Blake', 'Marlow', { tags: [B2B], pr: '1' }); /* wrote last, with a question */
const quiet = Z(3003, 'Casey', 'Thorne', { rel: ['Founder Network'], pr: '3' }); /* nothing since spring */
const nothing = Z(3004, 'Devon', 'Hale'); /* no conversation, no campaign */
const dnc = Z(3005, 'Emery', 'Voss', { dnc: true });
const staffCo = Z(3006, 'Finley', 'Ward', { rel: ['Founder Network'], co: 'Tech Transpire' }); /* one of us, on a campaign list */
const staffId = Z(3007, 'Gale', 'Ashby', { tags: [B2B], pr: '1' }); /* one of us, known only by the team file */
const met = Z(3008, 'Harper', 'Lund', { tags: [B2B], pr: '1', owner: 'Shruti' }); /* met four days ago, nothing since */
const stranger = Z(3009, 'Indra', 'Moss', { tags: [B2B], pr: '3', email: null, li: 'Connected' }); /* nothing on record */
const stubborn = Z(3010, 'Jules', 'Penn', { tags: [B2B], pr: '3' }); /* the model keeps a fault */
const crowd = ['Kai Rowe', 'Lane Stroud', 'Morgan Tate', 'Noor Vale'].map((n, i) => Z(3011 + i, n.split(' ')[0], n.split(' ')[1], { tags: [B2B], pr: '3' })); /* all sent the same holiday words */
const everyone = [booked, asks, quiet, nothing, dnc, staffCo, staffId, met, stranger, stubborn, ...crowd];
const P = (id, name, rel, zoho_id) => ({ id, name, rel, zoho_id: zoho_id ? String(zoho_id) : null, org: '', ids: [] });
const people = [P('u1', 'Mack Akhani', 'self'), P('u3', 'Shruti Desk', 'internal'), P('u9', 'info@techtranspire.com', 'internal'), ...everyone.map((z) => P('p' + z.id, z.Full_Name, 'partner', z.id))];
const TEAM_FILE = { people: [{ show: 'Gale', logins: ['Gale'], bot: [createHash('sha256').update('cc-ops-team|p3007').digest('hex').slice(0, 16)], jira: [] }] };
let n = 0;
const mail = (at, from, to, title, text) => ({ id: 'i' + (n += 1), src: 'm365_mail', at, title, p: [[from, 'sender'], ...[].concat(to).map((t) => [t, 'to'])], text });
const li = (at, from, to, text) => ({ id: 'i' + (n += 1), src: 'linkedin', at, p: [[from, 'sender'], [to, 'to']], text });
const HOLIDAY = (first) => `Hi ${first}, wishing you and your family a peaceful holiday season and a strong start to the new year. Mack`;
const baseItems = () => [
  mail('2026-12-01T15:00:00Z', 'p3002', 'u1', 'NetSuite cleanup', 'Mack, thanks for the call. Our CFO asked whether you handle NetSuite cleanups. Could you send one example of that work? You can reach me at blake@marlowco.example or 214 555 0199.'),
  mail('2026-12-01T15:00:30Z', 'p3002', 'u9', 'NetSuite cleanup', 'Mack, thanks for the call. Our CFO asked whether you handle NetSuite cleanups. Could you send one example of that work? You can reach me at blake@marlowco.example or 214 555 0199.'), /* the same email in a second mailbox */
  mail('2026-11-20T15:00:00Z', 'u1', 'p3002', 'NetSuite cleanup', 'Hi Blake,\n\nThank you for walking me through the ledger today. We will send one example of a NetSuite cleanup this month.\n\nBest Regards,\nMack\nFounder, Tech Transpire\nhttps://techtranspire.com\n________________________________\nMicrosoft Teams meeting\nJoin the meeting now'),
  mail('2026-04-02T15:00:00Z', 'p3003', 'u1', 'Two ERP systems', 'We are choosing between two ERP systems and the data move worries me most.'),
  mail('2026-12-12T15:00:00Z', 'p3001', 'u1', 'Shelf app', 'Looks good. Let us go through the rollout when we meet.'),
  mail('2026-12-13T15:00:00Z', 'u1', 'p3001', 'Re: Shelf app', 'Hi Avery,\n\nAgreed. We will have the rollout plan ready.\n\nBest Regards,\nMack'),
  mail('2026-12-05T15:00:00Z', 'p3006', 'u1', 'Internal', 'A note between two of us about the plan for the quarter.'),
  li('2026-12-02T15:00:00Z', 'p3010', 'u1', 'Good to connect. We are looking at a new payroll provider for the spring.'),
  { id: 'c1', src: 'fireflies', at: '2026-12-19T16:00:00Z', end: '2026-12-19T16:30:00Z', title: 'Intro with Harper', p: [['u3', 'attendee'], ['p3008', 'attendee']], sum: 'Harper runs three warehouses from one shared spreadsheet and asked how others moved off it. Shruti agreed to share how the partnership works.', text: 'Shruti Desk: Welcome.\nHarper Lund: We run three warehouses from one shared spreadsheet.\nShruti Desk: I will share how the partnership works.\nHarper Lund: Thank you.' },
  ...crowd.map((z, i) => li(`2026-12-1${i}T15:00:00Z`, 'u1', 'p' + z.id, `${z.First_Name}, good to compare notes on ${['freight', 'payroll', 'billing', 'intake'][i]} at the breakfast. I would enjoy hearing how the ${['fleet', 'pay', 'claims', 'clinic'][i]} side goes this winter.`)),
];
const meetings = [
  { at: '2026-12-29T16:00:00Z', end: '2026-12-29T17:00:00Z', title: 'Shelf app rollout', p: ['u1', 'p3001'], cancelled: false },
  { at: '2026-12-19T16:00:00Z', end: '2026-12-19T16:30:00Z', title: 'Intro with Harper', p: ['u3', 'p3008'], cancelled: false },
];
const writeInputs = ({ items = baseItems(), notes = [], state = null, meets = meetings, fn = [], b2b = [], more = [], names = {}, folks = [] } = {}) => {
  const all = [...everyone, ...fn, ...b2b, ...more];
  mkdirSync(join(dir, 'in'), { recursive: true });
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ datasets: {
    fn_people: rows([quiet, staffCo, ...fn]), b2b_review_people: rows([asks, staffId, met, stranger, stubborn, ...crowd, ...b2b]), match_people: rows(all),
    review_deals: rows([{ id: 'd1', Deal_Name: 'Quillfield: shelf app', Deal_Type: ['Fixed Bid'], Stage: 'Closed', Account_Name: booked.Account_Name, Contact_Name: { id: '3001' }, Next_Step: 'Rollout after the holidays' }]),
    contact_notes: rows(notes), brief_events: rows([{ id: 'e1', Who_Id: { id: '3001' }, Event_Title: 'Shelf app rollout', Start_DateTime: '2026-12-29T10:00:00-06:00', End_DateTime: '2026-12-29T11:00:00-06:00', Meeting_Status: null, Meet_Mode: 'online', Description: 'Avery wants to see <b>the label screen</b> first.' }]),
    brief_tasks: rows([{ Subject: 'Send Blake the NetSuite example', Status: 'Not Started', Due_Date: '2026-12-20', Who_Id: { id: '3002' } }]),
    sign_docs: rows([{ id: 's1', Name: 'Referral Partner Agreement', zohosign__Document_Status: 'Signed', zohosign__Date_Sent: '2026-11-01', zohosign__Date_Completed: '2026-11-05', zohosign__Contact: { id: '3002' }, zohosign__Account: null }]),
    introductions: rows([{ id: '3009', Full_Name: 'Indra Moss', Introduced_By_Contact: { id: '3003', name: 'Casey Thorne' } }]), wa_threads: rows([]), account_sizes: rows([]),
  } }));
  const feed = { v: 1, built_at: '2026-12-23T10:00:00Z', people: [...people, ...all.slice(everyone.length).map((z) => P('p' + z.id, z.Full_Name, 'partner', z.id)), ...folks], items, partner_notes: [], meetings: meets, chat_names: names, stats: {},
    commitments: [{ id: 'k1', iid: 'x', owner: 'u1', who: 'p3002', status: 'open', due: null, text: 'Send one example of a NetSuite cleanup', quote: '', at: '2026-11-20T15:00:00Z', upd: '2026-11-20T15:00:00Z' }] };
  seal('cos.sealed.json', { datasets: { b2b_cal: [] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify(feed))).toString('base64') } });
  seal('firms.sealed.json', { datasets: { res_firms: [{ co: 'Moss Works LLC', what: 'Runs two veterinary clinics in north Texas' }] } });
  seal('partners.sealed.json', { datasets: { acct_intel: [{ aid: '93008', kind: 'told', src: 'call', text: 'They serve grocers across three states', at: '2026-12-19' }] } });
  if (state) seal('drafts_state.sealed.json', { datasets: { fn_drafts_state: state } }); else rmSync(join(dir, 'in', 'drafts_state.sealed.json'), { force: true });
};

/* ---------- the stand-ins ---------- */
let asked = []; let exported = { ok: true, words: [], edits: [], switches: [], marks: [] };
let credit = Infinity; /* how many requests the account can still pay for */
let echo = null; /* the same words for these people, unless they are asked for again: { Kai: '…', Lane: '…' } */
const GOOD = (first, from, email) => (email ? `Hi ${first},\n\nThank you for telling us what matters most to you here. It gives our side a clear place to begin, and it is good to know how your team works today.\n\nLooking forward to hearing how things move along on your side.\n\nBest Regards,\n${from}` : `${first}, thank you for telling us how things work on your side. What would make the biggest difference for your team this winter?`);
const api = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    if (asked.length >= credit) { asked.push({ turnedDown: true, first: '', user: '' }); res.statusCode = 400; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } })); return; }
    const j = JSON.parse(b); const user = j.messages[0].content; const system = Array.isArray(j.system) ? j.system[0].text : j.system;
    const learn = /handed as a draft/.test(system); const fix = /<your_last_version>/.test(user); const subj = /^You write the subject line/.test(system);
    const first = (/Address them as ([^.\n]+)\./.exec(user) || [])[1] || 'there'; const from = (/, from (\w+) to /.exec(user) || [])[1] || 'Mack'; const email = /Channel: Email/.test(user);
    asked.push({ learn, fix, subj, first, from, email, user, system, body: j });
    let out;
    if (subj) out = { same_thread: 'no', subject: 'Three warehouses and one shared spreadsheet' };
    else if (learn) out = { outcome: 'rewritten', tags: ['more_specific', 'made_up'], note: 'Ask about the season they are in.', why: 'Named the season.' };
    else {
      let message = GOOD(first, from, email); let subject = 'How your team works today'; let extra = {};
      if (first === 'Avery') message = `Hi Avery,\n\nThe rollout plan will be ready for our meeting on December 29, and we will start with the label screen, as you asked.\n\nLooking forward to going through it with you.\n\nBest Regards,\nMack`;
      if (first === 'Blake' && !fix) message = `Hi Blake,\n\nFounder Network folks like you matter to us. Here is the example: [link]. Can we talk next week? A quick yes is plenty.\n\nBest Regards,\nMack`;
      if (first === 'Blake' && fix) message = `Hi Blake,\n\nYou asked for one example of a NetSuite cleanup for your CFO. It is attached, with a page on how the ledger was put right.\n\nI hope it helps your CFO see what the work looks like.\n\nBest Regards,\nMack`;
      if (first === 'Blake') extra = { same_thread: 'yes', check: 'Attach the NetSuite example.', offer_quote: 'We will send one example of a NetSuite cleanup this month.' };
      if (first === 'Casey') { message = `Hi Casey,\n\nIt has been a while since we wrote in April. You were choosing between two ERP systems then, and the data move worried you most.\n\nWhere did you land, and how did the move go?\n\nBest Regards,\nMack`; subject = 'Where your ERP decision landed'; }
      if (first === 'Harper') subject = ''; /* written with no subject at all */
      if (first === 'Jules') message = 'Jules, happy to talk payroll. Shall we say 3 PM on Thursday?'; /* every time it is asked */
      out = { situation: { who: `${first} is someone we know`, stands: 'We were in touch and one thing is open.', agreed: '', agreed_quote: '', agreed_date: '', wait_until: '', wait_quote: '', works: [], avoid: [] }, kind: first === 'Avery' ? 'reply' : 'follow_up', same_thread: 'no', subject, message, offer_quote: '', check: '', basis: 'The last exchange',
        mood: 'neutral', mood_quote: first === 'Blake' ? 'Our CFO asked whether you handle NetSuite cleanups.' : 'nothing they ever said', mood_date: '2026-12-01', talk: 'business', talk_quote: first === 'Blake' ? 'Our CFO asked whether you handle NetSuite cleanups.' : '', talk_date: '2026-12-01',
        open: first === 'Blake' ? [{ who: 'them', what: 'An example of NetSuite cleanup work', quote: 'Could you send one example of that work?', date: '2026-12-01' }] : [], provider: { could: 'unknown' }, ...extra };
      if (echo && echo[first]) out.message = fix ? `${first}, how did the ${{ Kai: 'fleet', Lane: 'payroll' }[first]} side get through the first cold weeks?` : echo[first];
      if (fix) out = { subject: out.subject, message: out.message, offer_quote: out.offer_quote, check: out.check };
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: j.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 500 } }));
  });
});
const backend = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.headers['x-cc-job'] !== PROOF) { res.statusCode = 401; res.end('{"ok":false}'); return; }
  res.end(JSON.stringify(req.url.startsWith('/learn/export') ? exported : { ok: true, written: 0, results: [] }));
});
const listen = (s) => new Promise((r) => { s.listen(0, '127.0.0.1', () => r(s.address().port)); });
let ports;
before(async () => { ports = [await listen(api), await listen(backend)]; writeFileSync(join(dir, 'team.json'), JSON.stringify(TEAM_FILE)); });
after(() => { api.close(); backend.close(); rmSync(dir, { recursive: true, force: true }); });
const run = (now) => new Promise((resolve, reject) => {
  asked = [];
  const p = spawn(process.execPath, [JOB, '--zoho', join(dir, 'review.json'), '--in', join(dir, 'in'), '--out', join(dir, 'out'), '--team', join(dir, 'team.json')], { env: { ...process.env, ANTHROPIC_API_KEY: 'test', MAIL_KEY: PEM, DEAL_SIGNALS_API: `http://127.0.0.1:${ports[0]}`, DASH_BACKEND_URL: `http://127.0.0.1:${ports[1]}`, FN_DRAFTS_NOW: now, CAPS_AUTO: 'off', FN_DRAFTS_MODEL: '', DEAL_SIGNALS_MODEL: '', CLAUDE_RETRY_MS: '1' } });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('error', reject);
  p.on('close', (code) => {
    const load = (f) => (existsSync(join(dir, 'out', f)) ? JSON.parse(readFileSync(join(dir, 'out', f), 'utf8')) : []);
    resolve({ code, log, drafts: load('fn_drafts.json'), learn: load('draft_learn.json'), state: load('fn_drafts_state.json') });
  });
});
const of = (r, zid) => r.drafts.find((d) => d.kind_row === 'draft' && d.zid === String(zid));
const request = (first, fix = false) => (asked.find((a) => !a.learn && a.first === first && a.fix === fix) || {}).user || '';

let day1;
test('who gets a draft: nobody on our own team, whichever list they are on', async () => {
  writeInputs();
  day1 = await run('2026-12-23T16:00:00Z');
  assert.equal(day1.code, 0, day1.log);
  assert.deepEqual(day1.drafts.filter((d) => d.kind_row === 'draft').map((d) => d.zid).sort(), ['3001', '3002', '3003', '3008', '3009', '3010', '3011', '3012', '3013', '3014']);
  const r = day1.drafts[0];
  assert.equal(r.v, 'd6');
  assert.equal(r.own_left_out, 2, 'by the company on their record, and by the team file');
  assert.equal(r.failed, 0);
  assert.ok(r.spend.usd >= 0 && r.spend.tokens_in > 0 && r.spend.calls === asked.length, 'the run row carries what it used');
});

test('the writer is told what day it is, what our systems hold and what the message is for', () => {
  const a = request('Avery');
  assert.match(a, /^Today is Wednesday, December 23, 2026 \(Central time\)\./);
  assert.match(a, /A meeting with them is booked: Tuesday, December 29, 2026 \(in 6 days\), 10:00 AM Central, online, on the calendar as "Shelf app rollout"\. It has not happened yet\./);
  assert.match(a, /What the booking says: Avery wants to see the label screen first\./);
  assert.match(a, /They are a client: we have signed work with them/);
  assert.match(a, /<purpose>\nThe meeting booked for Tuesday, December 29, 2026/);
  assert.ok(!/<history[^>]*>[\s\S]*label screen/.test(a), 'what a meeting ahead of us says is never history');
  const b = request('Blake');
  assert.match(b, /Signed: our referral partner agreement, on November 5, 2026 \(48 days ago\)/);
  assert.match(b, /Our side said we would, and nothing on record shows it done: "Send one example of a NetSuite cleanup", said on November 20, 2026 \(33 days ago\)/);
  assert.match(b, /On our own list for them \(internal[^)]*\): "Send Blake the NetSuite example", due December 20, 2026/);
  assert.match(b, /<purpose>\nAn answer: their message of December 1, 2026 \(22 days ago\), sent by email, has none from us yet/);
  assert.match(b, /\[2026-11-20 · Email · from our side \(Mack\)\]\nSubject: NetSuite cleanup\nHi Blake,/, 'an email of ours with a join block under it is still our message');
  assert.match(b, /The latest email thread between us is titled "NetSuite cleanup"/);
  const c = request('Casey');
  assert.match(c, /<purpose>\nPicking a conversation back up\. The last exchange was on April 2, 2026 \(about 9 months ago\)/);
  assert.match(c, /They have introduced 1 person to us: Indra Moss/);
  const h = request('Harper');
  assert.match(h, /<purpose>\nThe note that should follow the meeting held on December 19, 2026 \(4 days ago\)/);
  assert.match(h, /What their company has told us about itself: They serve grocers across three states/);
  assert.match(h, /Harper Lund: We run three warehouses from one shared spreadsheet\./, 'the newest call keeps its transcript');
  const i = request('Indra');
  assert.match(i, /<purpose>\nA first note\./);
  assert.match(i, /They came to us through Casey Thorne\./);
  assert.match(i, /What their company does, from public sources: Runs two veterinary clinics in north Texas/);
});

test('nothing private or internal reaches the writer, and one email in two mailboxes is one email', () => {
  for (const a of asked) assert.ok(!/@marlowco|214 555|techtranspire\.com\b(?!.*zohobookings)/.test(a.user), a.first);
  const b = request('Blake');
  assert.equal((b.match(/Our CFO asked whether you handle NetSuite cleanups/g) || []).length, 1);
  assert.ok(!/Join the meeting now|_{8,}/.test(b), 'a meeting block under an email is not part of it');
  for (const a of asked) assert.ok(!/Founder Network|Priority \d|B2B/.test(a.user.replace(/<your_last_version>[\s\S]*?<\/your_last_version>[\s\S]*$/, '')), 'our filing words are not in the request for ' + a.first);
});

test('each channel has its own instructions, kept for the next request; the effort is set and thinking is left alone', () => {
  const b = asked.find((a) => a.first === 'Blake'); const j = asked.find((a) => a.first === 'Jules');
  assert.ok(b.email && !j.email);
  assert.match(b.system, /Subject: what this email is about, in 3 to 9 words/);
  assert.ok(!/what this email is about/.test(j.system) && /as people write on LinkedIn/.test(j.system));
  assert.equal(b.body.system[0].cache_control.type, 'ephemeral');
  for (const a of asked) { assert.ok(['low', 'medium'].includes(a.body.output_config.effort)); assert.equal(a.body.thinking, undefined); assert.equal(a.body.model, 'claude-sonnet-5-5'); }
});

test('a draft with faults goes back once, comes out clean and carries the thread’s own subject', () => {
  const again = request('Blake', true);
  for (const say of [/placeholder, "\[link\]"/, /our own filing words, "Founder Network"/, /how short their answer can be/, /"next week" will mean another day/]) assert.match(again, say);
  const d = of(day1, 3002);
  assert.ok(!/\[link\]|Founder Network|next week|plenty/.test(d.message));
  assert.equal(d.subject, 'Re: NetSuite cleanup');
  assert.equal(d.thread, true);
  assert.equal(d.caution, 'Attach the NetSuite example.', 'the check line is what only the sender can settle');
  assert.deepEqual(d.flags, []);
  assert.equal(d.kind, 'follow_up');
  assert.equal(d.mood, 'neutral');
  assert.equal(d.open.length, 1);
  assert.equal(day1.drafts[0].checks.checked, 10);
});

test('an email that comes back with no subject is asked for that line alone', () => {
  const d = of(day1, 3008); const line = asked.filter((a) => a.subj);
  assert.equal(d.subject, 'Three warehouses and one shared spreadsheet');
  assert.deepEqual([asked.filter((a) => a.first === 'Harper').length, line.length], [1, 1], 'the message is not written again');
  assert.ok(line[0].user.includes(d.message) && /Subject: what this email is about/.test(line[0].system));
  assert.deepEqual([line[0].body.output_config.effort, d.flags, d.caution], ['low', [], '']);
});

test('what the model will not fix is told to the person sending it, never hidden', () => {
  const d = of(day1, 3010);
  assert.equal(asked.filter((a) => a.first === 'Jules').length, 2, 'asked once more, not forever');
  assert.deepEqual([...d.flags].sort(), ['relative', 'time']);
  assert.match(d.caution, /^It names a day without its date; it names a time nobody has checked\.$/);
  assert.equal(day1.drafts[0].checks.left.time, 1);
});

test('the label and the situation follow the records, not the model', () => {
  const a = of(day1, 3001);
  assert.equal(a.kind, 'follow_up', 'our side wrote last, so it is no reply');
  assert.equal(a.purpose, 'meeting');
  assert.equal(a.sit.booked.at, '2026-12-29T16:00:00.000Z');
  assert.equal(of(day1, 3003).kind, 'reconnect', 'nothing since April');
  assert.equal(of(day1, 3008).from, 'Shruti');
  assert.equal(of(day1, 3009).channel, 'LinkedIn', 'no address on file');
  assert.equal(of(day1, 3002).words, 50, 'a short message of theirs never makes an email shorter than it needs');
  assert.match(of(day1, 3002).words_basis, /an email needs room for its point/);
});

test('one more day going by rewrites nobody; a meeting that has passed does', async () => {
  const state = day1.state;
  writeInputs({ state });
  const same = await run('2026-12-24T16:00:00Z');
  assert.equal(same.code, 0, same.log);
  assert.equal(asked.length, 0, 'the same records the next day');
  assert.equal(of(same, 3001).stale, false);
  writeInputs({ state });
  const later = await run('2026-12-30T16:00:00Z');
  const a = request('Avery');
  assert.match(a, /<purpose>\nThe note that should follow the meeting held on December 29, 2026 \(1 day ago\)/);
  assert.match(a, /Meetings and calls held with them: 1, the last on December 29, 2026/);
  assert.match(a, /What the calendar entry says: Shelf app rollout/, 'now it is history');
  assert.equal(of(later, 3001).purpose, 'after_meeting');
  assert.ok(!asked.some((x) => x.first === 'Casey'), 'an old thread stays old');
});

test('the same words to several people teach nothing, and rules from older instructions start again', async () => {
  const state = JSON.parse(JSON.stringify(day1.state));
  /* what an earlier version of the job had learned from a mailing */
  const sha = (v) => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex').slice(0, 16);
  const norm = (v) => String(v).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const text = HOLIDAY('Kai'); const id = sha('3011|m:' + sha('3011|' + norm(text).slice(0, 80)));
  const learn = state.find((s) => s.kind === 'learn');
  learn.pv = 'd4'; learn.held = { 's:Mack@LinkedIn:longer': { since: '2026-12-18T10:00:00.000Z' } };
  learn.pairs = [{ id, zid: '3011', by: 'Mack', dby: 'Mack', ch: 'LinkedIn', kind: 'follow_up', cls: 'partner.follow_up', t: Date.parse('2026-12-23T18:00:00Z'), at: '2026-12-23T18:00:00.000Z', src: 'record', sim: 0.1, ratio: 1.4, outcome: 'rewritten', tags: ['longer'], why: '', rules: [] }];
  state.find((s) => s.zid === '3011').notes = [{ at: '2026-12-23T18:00:00.000Z', text: 'Send a holiday greeting.', src: 'record' }];
  const items = [...baseItems(), ...crowd.map((z) => li('2026-12-23T18:00:00Z', 'u1', 'p' + z.id, HOLIDAY(z.First_Name))),
    li('2026-12-23T19:00:00Z', 'u1', 'p3010', 'Jules, spring is a good time to change payroll. What does your current provider get wrong?')];
  writeInputs({ items, state });
  exported = { ok: true, words: [], edits: [], switches: [], marks: [{ kind: 'sent', ref: '3003|2026-12-15', by: 'Mack', at: '2026-12-15T20:00:00Z', note: 'LinkedIn' }] };
  const r = await run('2026-12-24T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  const lr = r.learn.find((x) => x.kind_row === 'run');
  assert.equal(lr.mailings, 4);
  assert.equal(lr.dropped, 1, 'the comparison with the mailing is gone');
  assert.equal(lr.compared_new, 1, 'the one real message is compared');
  assert.deepEqual(asked.filter((a) => a.learn).map((a) => /Jules/.test(a.user)), [true]);
  assert.equal(r.learn.filter((x) => x.kind_row === 'rule').length, 0);
  assert.deepEqual(of(r, 3011).notes, [], 'and so is the note taken from it');
  const pair = r.state.find((s) => s.kind === 'learn').pairs[0];
  assert.deepEqual([pair.pv, pair.cls, pair.tags.includes('more_specific'), pair.tags.includes('made_up')], ['d6', 'partner.follow_up', true, false]);
  /* a message marked as sent with no words is known to have gone out */
  assert.match(request('Casey'), /Mack wrote to them on December 15, 2026 \(9 days ago\), by LinkedIn; what it said is not on record/);
  exported = { ok: true, words: [], edits: [], switches: [], marks: [] };
});

/* ---------- where we talk with someone, and what is really known about it ---------- */
const N = (id, zid, name, body, at) => ({ id, Note_Title: `Conversation note: ${name}`, Note_Content: body, Parent_Id: { id: String(zid), name, module: 'Contacts' }, Created_Time: at });
const kit = Z(3020, 'Kit', 'Arden', { tags: [B2B], pr: '1' }); /* a LinkedIn chat that ends on our own message */
const lee = { ...Z(3021, 'Lee', 'Brandt', { rel: ['Founder Network'], pr: '1', email: null }), Account_Name: null, Created_Time: '2026-09-08T09:00:00-05:00' };
const leeAgain = { ...Z(3022, 'Lee', 'Brandt', { email: 'lee@brandtfreight.example' }), Title: null, Account_Name: null, Created_Time: '2026-09-10T09:00:00-05:00' }; /* the contact a booking made for the same person */
const kitBooked = { ...Z(3027, 'Kit', 'Kit', { email: 'kit@ardenco.example' }), Full_Name: 'Kit', First_Name: null, Last_Name: 'Kit', Title: null, Account_Name: null, Created_Time: '2026-12-21T09:00:00-06:00' }; /* what a booking files: a first name and the same address, months later */
const max = Z(3023, 'Max', 'Ferro', { tags: [B2B], pr: '1' }); /* a call he never joined */
const nell = Z(3024, 'Nell', 'Osei', { rel: ['Client'] }); /* she texts */
const vale = { ...Z(3025, 'Jordan Lee', 'Vale', { tags: [B2B], pr: '3' }) }; /* two words in the first-name field */
const remy = Z(3026, 'Remy', 'Stone', { rel: ['Client'] }); /* a screenshot of a chat, and no word of which app */
const linked = [
  { id: 'L1', src: 'linkedin', at: '2026-12-22T14:00:00Z', p: [['p3020', 'sender']], text: 'Chat with: Kit Arden\nLinkedIn headline of Kit Arden: Runs the spring rollout\nDate: 2026-12-21\nKit Arden: The spring rollout is what we care about most this year. (9:10 AM)\nMe: That helps, Kit. I will come back to you once our team has read it. Mack (9:30 AM)' },
  mail('2026-12-10T15:00:00Z', 'p3027', 'u1', 'Booking', 'I would like to talk through the bakery rollout when we meet.'),
  mail('2026-11-18T15:00:00Z', 'p3022', 'u1', 'Freight audit', 'Mack, the freight audit found two double payments. Can you look at the third carrier too?\n\nThanks,\nLee'),
  mail('2026-11-19T15:00:00Z', 'u1', 'p3022', 'Re: Freight audit', 'Hi Lee,\n\nGood catch on the two double payments. We are going through the third carrier now.\n\nBest Regards,\nMack'),
  { id: 'c9', src: 'fireflies', at: '2026-12-18T16:00:00Z', end: '2026-12-18T16:12:00Z', title: 'Max and Mack', p: [['u1', 'attendee'], ['p3023', 'attendee']], sum: 'The meeting did not take place because Max never joined. Mack and Shruti went over the pipeline instead.', text: 'Mack Akhani: While we wait, let us go over the pipeline numbers.\nShruti Desk: The pipeline looks thin this month.' },
];
const metMax = [...meetings, { at: '2026-12-18T16:00:00Z', end: '2026-12-18T16:30:00Z', title: 'Max and Mack', p: ['u1', 'p3023'], cancelled: false }];
const shots = [
  N('n1', 3026, 'Remy Stone', 'Dec 22, 2026: Exact messages:\nOur side (Dec 22): "Remy, did the label printer arrive?"\nRemy Stone (Dec 22): "It did, and it prints fine. When do we start on the second line?"\nLogged from a shared screenshot. Next: We owe Remy a start date for the second line.', '2026-12-22T18:00:00-06:00'),
];

test('a LinkedIn chat is read a message at a time, so our own last word is never answered', async () => {
  exported = { ok: true, words: [{ zid: '3024', day: '2026-12-22', by: 'Mack', channel: 'Text', at: '2026-12-22T17:00:00Z', text: 'Nell, the invoice is fixed on our side. Tell me if the new one looks right.' }], edits: [], switches: [], marks: [] };
  writeInputs({ items: [...baseItems(), ...linked], notes: shots, meets: metMax, fn: [lee], b2b: [kit, max, vale], more: [leeAgain, kitBooked, nell, remy] });
  const r = await run('2026-12-30T16:00:00Z'); /* a week after our last word to Kit: written to again */
  assert.equal(r.code, 0, r.log);
  exported = { ok: true, words: [], edits: [], switches: [], marks: [] };
  day1.later = r;
  const k = request('Kit');
  assert.match(k, /\[2026-12-21 · LinkedIn · from our side \(Mack\)\]\nThat helps, Kit\./);
  assert.match(k, /\[2026-12-21 · LinkedIn · from them\]\nThe spring rollout is what we care about most this year\./);
  assert.match(k, /Our side wrote last, on December 21, 2026 \(LinkedIn, Mack\)/);
  assert.ok(!/An answer: their message/.test(k), 'nothing of theirs waits for an answer');
  assert.match(r.log, /LinkedIn chats: 1 read into 2 messages, 1 from our side, 1 from them/);
});

test('one person with two contacts gets one message, written from both, whichever contact is opened', () => {
  const r = day1.later;
  assert.equal(asked.filter((a) => a.first === 'Lee' && !a.fix).length, 1, 'written once');
  const l = request('Lee');
  assert.match(l, /the freight audit found two double payments/i);
  const a = of(r, 3021); const b = of(r, 3022);
  assert.equal(a.channel, 'Email', 'the address sits on the second contact');
  assert.deepEqual([b.message, b.same_as, b.core], [a.message, '3021', false]);
  assert.equal(b.provider, undefined); assert.equal(b.open, undefined);
  assert.match(request('Kit'), /talk through the bakery rollout when we meet/, 'a booking’s first-name contact with the same address is him too');
  assert.equal(of(r, 3027).same_as, '3020');
  assert.equal(r.drafts[0].joined, 2);
  assert.equal(r.state.filter((s) => s.zid === '3022').length, 0, 'one memory for one person');
});

test('a call nobody from their side joined is no meeting with them, and what was said on it stays with us', () => {
  const m = request('Max');
  assert.match(m, /The meeting set for December 18, 2026 \(12 days ago\) did not take place\./);
  assert.match(m, /· Call · a call they were not on\]/);
  assert.ok(!/pipeline/i.test(m), 'nothing of our own talk reaches a message to him');
  assert.ok(!/The note that should follow the meeting/.test(m));
  assert.equal(of(day1.later, 3023).pf, undefined, 'and he never talked with us');
});

test('a text message is a channel of its own, and a screenshot of a chat decides none', () => {
  const n = asked.find((a) => a.first === 'Nell');
  assert.equal(of(day1.later, 3024).channel, 'Text');
  assert.match(n.system, /in their voice, by text message\./); assert.match(n.system, /How it should read as a text message:/);
  assert.match(n.user, /Channel: Text\./);
  const s = request('Remy');
  assert.equal(of(day1.later, 3026).channel, 'LinkedIn', 'a chat goes on as a chat, not to their inbox');
  assert.match(s, /They wrote last, on December 22, 2026 \(Chat screenshot\)/, 'two messages of one day keep their order');
  assert.match(s, /has none from us yet/);
});

test('people are called by one name, and a draft nobody sent is not handed to the writer', async () => {
  assert.ok(asked.some((a) => a.first === 'Jordan') && !asked.some((a) => a.first === 'Jordan Lee'));
  writeInputs({ items: [...baseItems(), ...linked, mail('2026-12-30T18:00:00Z', 'p3022', 'u1', 'Freight audit', 'Any news on the third carrier?\n\nLee')], notes: shots.map((n) => ({ ...n, Note_Content: n.Note_Content.replace('a shared screenshot', 'a shared WhatsApp screenshot') })), meets: metMax, fn: [lee], b2b: [kit, max, vale], more: [leeAgain, kitBooked, nell, remy], state: day1.later.state });
  const next = await run('2026-12-31T16:00:00Z');
  assert.equal(next.code, 0, next.log);
  assert.equal(of(next, 3026).channel, 'WhatsApp', 'once the note says which app the screenshot shows, the message goes there');
  const l = request('Lee');
  assert.match(l, /Any news on the third carrier\?/);
  assert.ok(!/earlier_drafts|drafted 2026-12-30/.test(l));
  assert.equal(next.state.find((s) => s.zid === '3021').prev.length, 1, 'it is still kept, to be compared with what was sent');
});

test('after a change of instructions the first run writes a few, and the next one everyone else', async () => {
  /* what the instructions before these left: a draft for everyone, written by a job that kept no version on it */
  const old = JSON.parse(JSON.stringify(day1.state)).map((s) => { if (s.zid) { delete s.v; s.h = 'before'; } if (s.kind === 'learn') s.pv = 'd4'; return s; });
  const held = old.filter((s) => s.zid).length;
  const mineOf = (r) => r.drafts.filter((d) => d.kind_row === 'draft'); const headOf = (r) => r.drafts.find((d) => d.kind_row === 'run'); const today = (d) => d.at.startsWith('2026-12-24');
  try {
    process.env.FN_DRAFTS_FIRST_RUN = '3';
    writeInputs({ state: old });
    const first = await run('2026-12-24T16:00:00Z');
    assert.equal(first.code, 0, first.log);
    assert.deepEqual([headOf(first).first_run, headOf(first).drafted, headOf(first).pending], [true, 3, held - 3], first.log);
    assert.match(first.log, /the first run with new instructions writes 3, the next one goes on from there/);
    assert.equal(mineOf(first).length, held, 'nobody loses the draft they had');
    assert.ok(mineOf(first).filter((d) => today(d) && d.channel === 'Email').length >= 2, 'emails have three places in five');
    assert.ok(mineOf(first).every((d) => d.stale === false), 'a draft that only waits for the new instructions is not called out of date');
    writeInputs({ state: first.state });
    const next = await run('2026-12-25T16:00:00Z');
    assert.deepEqual([headOf(next).first_run, headOf(next).drafted, headOf(next).pending], [false, held - 3, 0], next.log);
    /* a message that came after an old draft does make it out of date */
    process.env.FN_DRAFTS_FIRST_RUN = '1';
    writeInputs({ state: old, items: [...baseItems(), mail('2026-12-24T09:00:00Z', 'p3003', 'u1', 'Two ERP systems', 'We chose the second system and move in March.'), li('2026-12-24T08:00:00Z', 'p3010', 'u1', 'We picked a payroll provider last week.')] });
    const busy = await run('2026-12-24T16:00:00Z');
    assert.deepEqual(mineOf(busy).filter(today).map((d) => d.zid), ['3003'], 'whoever wrote last is written first');
    assert.deepEqual(mineOf(busy).filter((d) => d.stale).map((d) => d.zid), ['3010']);
  } finally { delete process.env.FN_DRAFTS_FIRST_RUN; }
});

test('credit that runs out partway: what was written goes out, and the next run writes the rest', async () => {
  const mineOf = (r) => r.drafts.filter((d) => d.kind_row === 'draft').map((d) => d.zid).sort(); const headOf = (r) => r.drafts.find((d) => d.kind_row === 'run');
  process.env.FN_DRAFTS_PARALLEL = '2';
  try {
    writeInputs(); credit = 5;
    const cut = await run('2026-12-23T16:00:00Z');
    assert.equal(cut.code, 0, cut.log);
    const h = headOf(cut);
    assert.ok(h.drafted >= 2 && h.drafted < 10, cut.log);
    assert.equal(mineOf(cut).length, h.drafted); assert.equal(h.pending, 10 - h.drafted);
    assert.equal(h.failed, 0, 'a person not reached is waiting, not failed');
    assert.equal(h.spend.stopped, 'credit');
    assert.ok(asked.filter((a) => a.turnedDown).length <= 2, 'nothing is sent once the account has said no, beyond what was already on its way');
    assert.match(cut.log, /::error::Stopped early: the Claude account ran out of credit/);
    credit = Infinity; writeInputs({ state: cut.state });
    const rest = await run('2026-12-23T17:00:00Z');
    assert.deepEqual([headOf(rest).drafted, headOf(rest).pending], [10 - h.drafted, 0], rest.log);
    assert.equal(mineOf(rest).length, 10); assert.equal('stopped' in headOf(rest).spend, false);
    /* nothing at all was answered: the run fails and what is published stands */
    credit = 0; writeInputs(); rmSync(join(dir, 'out'), { recursive: true, force: true });
    const none = await run('2026-12-23T18:00:00Z');
    assert.equal(none.code, 1); assert.deepEqual(none.drafts, []);
    assert.match(none.log, /::error::Anthropic API 400/);
  } finally { credit = Infinity; delete process.env.FN_DRAFTS_PARALLEL; }
});

test('however the bot files who sent what, the writer is told the same story (Dec 23, 2026)', async () => {
  writeInputs();
  await run('2026-12-23T16:00:00Z');
  const usual = asked.filter((a) => !a.fix && !a.subj).map((a) => a.user).sort();
  writeInputs({ items: baseItems().map((it) => (it.src === 'fireflies' ? it : { ...it, p: it.p.map((x) => (x[1] === 'sender' ? [x[0], 'from'] : x)) })) });
  const r = await run('2026-12-23T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  assert.deepEqual(asked.filter((a) => !a.fix && !a.subj).map((a) => a.user).sort(), usual);
  assert.match(r.log, /The bot's history: 12 of 13 items named their sender another way/);
});

test('someone else who wrote on a thread is named, and said to be a colleague when they work at the same firm', async () => {
  const folks = [['q1', 'Rae Ito', 'rae@marlowco.example'], ['q2', 'Sol Wren', 'sol@elsewhere.example'], ['q3', 'lee@marlowco.example', 'lee@marlowco.example']].map(([id, name, e]) => ({ ...P(id, name, 'unknown'), ids: [['email', e]] }));
  const to = ['u1', 'p3002'];
  writeInputs({ folks, items: [...baseItems(), mail('2026-12-02T15:00:00Z', 'q1', to, 'Two profiles', 'Please find two profiles for your role attached.'), mail('2026-12-02T16:00:00Z', 'q2', to, 'Two profiles', 'Adding the rate sheet here.'), mail('2026-12-02T17:00:00Z', 'q3', to, 'Two profiles', 'One more for you both.')] });
  const r = await run('2026-12-23T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  const seen = request('Blake');
  assert.match(seen, /from Rae Ito, a colleague of theirs\]\nSubject: Two profiles\nPlease find two profiles/);
  assert.match(seen, /from Sol Wren, someone else on the thread\]/);
  assert.match(seen, /from a colleague of theirs\]/, 'an address is never shown as a name');
  assert.match(seen, /Channel: Email\. It goes to the address we already hold for them/);
});

test('an email that came back is a dead address, not a message: another channel, or a word to the sender', async () => {
  const tess = Z(3040, 'Tess', 'Arden', { tags: [B2B], pr: '1', li: 'Connected' }); const uma = Z(3041, 'Uma', 'Finch', { tags: [B2B], pr: '1' }); const vic = Z(3042, 'Vic', 'Lowe', { tags: [B2B], pr: '1' });
  const back = (z, day) => mail(`2026-12-${day}T15:01:00Z`, 'q9', ['u1', 'p' + z.id], 'Undeliverable: Open roles', `Delivery has failed to these recipients or groups: ${z.Email}. Your message wasn't delivered.`);
  const sent = (z) => mail('2026-12-09T15:00:00Z', 'u1', 'p' + z.id, 'Open roles', `Hi ${z.First_Name}, we have five open roles this month. Do you have people who fit?`);
  writeInputs({ folks: [P('q9', 'Microsoft Outlook', 'unknown')], b2b: [tess, uma, vic], items: [...baseItems(), ...[tess, uma, vic].flatMap((z) => [sent(z), back(z, '09')]), mail('2026-12-11T15:00:00Z', 'p3042', 'u1', 'Roles', 'New mailbox here, the old one was down. Two of ours could fit.')] });
  const r = await run('2026-12-23T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  assert.equal(of(r, 3040).channel, 'LinkedIn'); assert.equal(of(r, 3040).caution.includes('undelivered'), false);
  assert.match(request('Tess'), /The email we sent them on December 9[^\n]{0,40} came back undelivered/);
  for (const n of ['Tess', 'Uma', 'Vic']) assert.doesNotMatch(request(n), /Microsoft Outlook|Delivery has failed/, n);
  assert.equal(of(r, 3041).channel, 'Email'); assert.match(of(r, 3041).caution, /^Our email of December 9(?:, 2026)? came back undelivered: find an address that works first\./);
  assert.match(request('Uma'), /The address we hold does not work/);
  assert.equal(of(r, 3042).channel, 'Email'); assert.equal(of(r, 3042).caution.includes('undelivered'), false, 'they have written since'); assert.doesNotMatch(request('Vic'), /came back undelivered/);
});

test('our answer on WhatsApp is an answer, an accepted invitation asks for nothing, and a group is said to be one', async () => {
  const wes = Z(3030, 'Wes', 'Okafor', { tags: [B2B], pr: '1' }); const ida = Z(3031, 'Ida', 'Koch', { tags: [B2B], pr: '3' });
  const wa = (at, chat, ck, by, text) => ({ id: 'i' + (n += 1), src: 'whatsapp', at, chat, ck, p: [[by, 'sender']], text });
  writeInputs({ b2b: [wes, ida], names: { k2: 'Harbor build' }, items: [...baseItems(),
    wa('2026-12-20T15:00:00Z', '1@s.whatsapp.net', 'k1', 'p3030', 'Can you send the loading plan for the harbor?'),
    wa('2026-12-21T15:00:00Z', '1@s.whatsapp.net', 'k1', 'u1', 'Wes, the loading plan is in the folder we set up.'),
    wa('2026-12-17T15:00:00Z', '2@g.us', 'k2', 'p3030', 'The crane slot moved to Tuesday.'),
    wa('2026-12-18T15:00:00Z', '2@g.us', 'k2', 'p3031', 'Noted, I will tell the drivers about Tuesday.'),
    mail('2026-12-20T09:00:00Z', 'p3031', 'u1', 'Harbor drivers', 'Which day should the drivers hear about the crane?'),
    mail('2026-12-20T10:00:00Z', 'u1', 'p3031', 'Re: Harbor drivers', '________________________________________________________________________________\nMicrosoft Teams meeting\nJoin the meeting now\nMeeting ID: 123 456'),
    { ...mail('2026-12-22T15:00:00Z', 'p3030', 'u1', 'Accepted: Harbor walk', 'Wes Okafor has accepted this invitation.\n\nHarbor walk\nWhen\nTue Dec 29'), p: [['p3030', 'from'], ['u1', 'to']] },
  ] });
  const r = await run('2026-12-30T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  const w = request('Wes');
  assert.match(w, /Our side wrote last, on December 21, 2026 \(WhatsApp, Mack\)/);
  assert.match(w, /\[2026-12-21 · WhatsApp · from our side \(Mack\)\]\nWes, the loading plan is in the folder we set up\./);
  assert.match(w, /\[group "Harbor build"\] The crane slot moved to Tuesday\./);
  assert.ok(!/has accepted this invitation/.test(w));
  assert.ok(!/An answer: their message/.test(w), 'nothing of theirs waits for an answer');
  const ida1 = request('Ida'); const history = ida1.slice(ida1.indexOf('<history'), ida1.indexOf('</history>'));
  assert.ok(/I will tell the drivers about Tuesday/.test(history));
  /* a reply of ours that is nothing but a call link is an answer, with no words of ours in it */
  assert.match(ida1, /Our side wrote last, on December 20, 2026 \(Email, Mack\)/);
  assert.match(history, /Subject: Re: Harbor drivers\n\(A link to a call, with nothing written\.\)/);
  assert.ok(!/Microsoft Teams|Meeting ID/.test(history));
  assert.ok(!/loading plan/.test(history), 'what passed between us and one of them is not in the other’s history');
});

/* ---------- who is written to, and how often (Dec 24, 2026) ---------- */
const headRow = (r) => r.drafts.find((d) => d.kind_row === 'run');
const written = () => asked.filter((a) => !a.fix && !a.subj && !a.learn).map((a) => a.first);

test('the day’s messages go to the people someone is due to write to, in that order, up to the limit', async () => {
  process.env.FN_DRAFTS_MAX_CALLS = '2'; process.env.FN_DRAFTS_PARALLEL = '1';
  try {
    writeInputs();
    const one = await run('2026-12-23T16:00:00Z');
    assert.equal(one.code, 0, one.log);
    assert.equal(one.drafts.filter((d) => d.kind_row === 'draft').length, 2);
    assert.ok(of(one, 3010) && of(one, 3002), 'the two who wait for an answer');
    const h = headRow(one);
    assert.deepEqual([h.limit, h.drafted, h.pending, h.first_run], [2, 2, 8, false]);
    assert.deepEqual(h.due, { reply: 2, meeting: 2, promise: 0, due: 6 });
    assert.match(one.log, /due a message today and without a current one 10 \(a reply we owe 2, a meeting this week or just held 2, /);
    writeInputs({ state: one.state });
    const two = await run('2026-12-24T16:00:00Z');
    assert.deepEqual(written(), ['Harper', 'Avery'], 'then the nearest meeting, just held or ahead');
    writeInputs({ state: two.state });
    process.env.FN_DRAFTS_MAX_CALLS = '20';
    const three = await run('2026-12-24T17:00:00Z');
    assert.deepEqual(written(), ['Casey', 'Indra', 'Kai', 'Lane', 'Morgan', 'Noor'], 'then the rest by Priority, nobody twice');
    assert.deepEqual([headRow(three).drafted, headRow(three).pending], [6, 0]);
  } finally { delete process.env.FN_DRAFTS_MAX_CALLS; delete process.env.FN_DRAFTS_PARALLEL; }
});

test('someone we wrote to this week, or whose message needs no answer, is not written for; the draft they had stays', async () => {
  const quinn = Z('5000000000000003040', 'Quinn', 'Abel', { tags: [B2B], pr: '3' }); /* an id as long as Zoho's, which a mark names */
  const wrote = li('2026-12-22T15:00:00Z', 'u1', 'p3011', 'Kai, the freight notes you asked about are in the folder now.');
  writeInputs({ state: day1.state, b2b: [quinn], items: [...baseItems(), wrote, li('2026-12-02T15:00:00Z', 'p' + quinn.id, 'u1', 'Good to connect. We are looking at a new dock scheduler for the spring.')] });
  exported = { ok: true, words: [], edits: [], switches: [], marks: [{ kind: 'missed_skip', ref: `reply:z:${quinn.id}:2026-12-02`, by: 'Mack', at: '2026-12-23T15:00:00Z', note: '' }] };
  const r = await run('2026-12-23T18:00:00Z');
  assert.equal(r.code, 0, r.log);
  assert.ok(!written().includes('Kai'), 'written to yesterday');
  assert.deepEqual([of(r, 3011).message, of(r, 3011).stale], [of(day1, 3011).message, true], 'the older draft stays, and says it is out of date');
  assert.equal(headRow(r).pending, 0, 'nobody waits for a message they are not due');
  assert.ok(headRow(r).resting >= 1);
  assert.deepEqual(headRow(r).due, { reply: 0, meeting: 0, promise: 0, due: 1 }, 'everyone else has a current one');
  assert.match(request('Quinn'), /<purpose>\nA follow-up\. The last exchange was on December 2, 2026/, 'what a teammate said needs no answer is not answered');
  exported = { ok: true, words: [], edits: [], switches: [], marks: [] };
});

test('a message a teammate had written on the dashboard stands, is learned from, and is not written again until something happens', async () => {
  const text = 'Casey, in April you were weighing two ERP systems. Which one won, and did the data move behave?';
  exported = { ok: true, words: [], edits: [], switches: [], marks: [], written: [{ zid: '3003', text, by: 'Shruti', at: '2026-12-23T19:00:00Z', channel: 'LinkedIn', from: 'Mack' }] };
  writeInputs({ state: day1.state.filter((s) => s.zid !== '3003') });
  const r = await run('2026-12-24T16:00:00Z');
  assert.equal(r.code, 0, r.log);
  assert.ok(!written().includes('Casey'));
  assert.equal(headRow(r).asked, 1); assert.equal(headRow(r).pending, 0);
  assert.equal(of(r, 3003), undefined, 'the dashboard shows the one written there');
  /* it is sent as it stood: compared once, as sent, on the channel it was written for */
  writeInputs({ state: r.state, items: [...baseItems(), li('2026-12-26T15:00:00Z', 'u1', 'p3003', text)] });
  const sent = await run('2026-12-28T16:00:00Z');
  const pairs = sent.state.find((s) => s.kind === 'learn').pairs;
  assert.deepEqual(pairs.map((p) => [p.zid, p.outcome, p.ch, p.by, Boolean(p.dat)]), [['3003', 'as_is', 'LinkedIn', 'Mack', true]]);
  assert.ok(!written().includes('Casey'), 'written to two days ago');
  writeInputs({ state: sent.state, items: [...baseItems(), li('2026-12-26T15:00:00Z', 'u1', 'p3003', text), li('2026-12-29T15:00:00Z', 'p3003', 'u1', 'The second one. Could you look at how we moved the vendor list?')] });
  const back = await run('2026-12-30T16:00:00Z');
  assert.equal(back.state.find((s) => s.kind === 'learn').pairs.length, 1, 'never compared twice');
  assert.match(request('Casey'), /An answer: their message of December 29, 2026/);
  assert.equal(of(back, 3003).purpose, 'answer');
  exported = { ok: true, words: [], edits: [], switches: [], marks: [] };
});

test('two people are never handed the same words', async () => {
  const line = 'you told us at the breakfast that the hardest part of winter is getting four depots to agree on one plan.';
  echo = { Kai: `Kai, ${line}`, Lane: `Lane, ${line}` };
  process.env.FN_DRAFTS_PARALLEL = '1';
  try {
    writeInputs({ state: day1.state.filter((s) => !['3011', '3012'].includes(s.zid)) });
    const r = await run('2026-12-23T18:00:00Z');
    assert.equal(r.code, 0, r.log);
    assert.equal(headRow(r).checks.found.shared, 1, 'the second one is caught');
    assert.match(request('Lane', true), /somebody else/);
    assert.equal(of(r, 3011).message, `Kai, ${line}`);
    assert.equal(of(r, 3012).message, 'Lane, how did the payroll side get through the first cold weeks?');
    assert.equal(of(r, 3012).caution, '');
  } finally { echo = null; delete process.env.FN_DRAFTS_PARALLEL; }
});

test('a new rule reaches a set number of messages a day, however often the job runs (Dec 26, 2026)', async () => {
  const headOf = (r) => r.drafts.find((d) => d.kind_row === 'run'); const lessons = (r) => r.learn.find((d) => d.kind_row === 'run');
  const withRule = (state, at) => { const s = structuredClone(state); const learn = s.find((x) => x.kind === 'learn');
    learn.pairs = [1, 2, 3, 4, 5, 6].map((k) => ({ id: 'made' + k, zid: String(3010 + (k % 5)), by: 'Mack', dby: 'Mack', ch: 'Email', kind: 'follow_up', cls: `kind${k}.follow_up`, t: Date.parse(at) - k * 36e5, at, src: 'record', sim: 0.6, ratio: 0.7, outcome: 'edited', tags: ['shorter'], why: '', rules: [], pv: 'd6' })); return s; };
  process.env.DRAFT_LEARN_ROLL = '2';
  try {
    writeInputs();
    const first = await run('2026-12-23T16:00:00Z');
    assert.equal(first.code, 0, first.log);
    assert.equal(lessons(first).rolled, 0);
    /* a rule for how one teammate writes comes into force: every email of his could take it on */
    writeInputs({ state: withRule(first.state, '2026-12-23T18:00:00Z') });
    const taught = await run('2026-12-23T19:00:00Z');
    assert.equal(taught.learn.filter((x) => x.kind_row === 'rule').length, 1, taught.log);
    assert.deepEqual([headOf(taught).drafted, lessons(taught).rolled], [2, 2], taught.log);
    assert.match(taught.log, /2 of them only to take on a new rule/);
    /* the same evening the job starts again: nobody has come due, and nobody is written again for the rule alone */
    writeInputs({ state: taught.state });
    const again = await run('2026-12-24T01:00:00Z');
    assert.deepEqual([headOf(again).drafted, lessons(again).rolled, asked.length], [0, 0, 0], again.log);
    /* the next day it goes on from there */
    writeInputs({ state: again.state });
    const next = await run('2026-12-24T19:00:00Z');
    assert.equal(lessons(next).rolled, 1, 'the one that was left: ' + next.log);
  } finally { delete process.env.DRAFT_LEARN_ROLL; }
});
