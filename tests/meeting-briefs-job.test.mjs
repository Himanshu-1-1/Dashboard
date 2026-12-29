/* The meeting briefs job (scripts/meeting_briefs.mjs) run for real against a stand-in Claude API, on sealed made-up inputs.
   Every person, company and message here is invented. What it holds the job to: nothing in a brief is cut and nobody is
   asked for fewer words (Hemang, Dec 23, 2026), Claude Opus 5.6 writes it with Sonnet 5.5 behind it, and what the job
   decides in code stays decided in code. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { constants, createCipheriv, generateKeyPairSync, publicEncrypt, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const JOB = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'meeting_briefs.mjs');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
const dir = mkdtempSync(join(tmpdir(), 'briefs-'));
mkdirSync(join(dir, 'in'));
const seal = (name, obj) => {
  const k = randomBytes(32); const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  writeFileSync(join(dir, 'in', name), JSON.stringify({ v: 1, alg: 'RSA-OAEP-256+A256GCM', key: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k).toString('base64'), iv: iv.toString('base64'), data: body.toString('base64') }));
};
const lk = (name, id) => ({ name, id });
const D = (rows) => ({ status: 'success', data: { data: rows } });
const C = (id, first, last, o = {}) => ({ id, Full_Name: [first, last].filter(Boolean).join(' '), First_Name: first, Last_Name: last, Title: o.title || null, Account_Name: o.acct ? lk(o.acct, o.aid) : null, Relationship_Type: o.rel || null, Contact_Types: null, Tag: o.b2b ? [{ name: 'May 2026 - 100 B2B' }] : [], Priority: o.pr || null, DO_NOT_CONTACT: Boolean(o.dnc), Assigned: o.asg || null, LinkedIn: null, LI_Connect: null });
const people = [
  C('101', 'Pat', 'Lee', { title: 'Founder', acct: 'Northwind Advisors', aid: '901', b2b: true, pr: '1', asg: 'Mack' }),
  C('103', 'Zebedee', 'Nought'), C('104', 'Tess', 'Mate', { acct: 'Tech Transpire', aid: '902' }), C('105', 'Dan', 'Notcall', { acct: 'Quiet Co', aid: '903', dnc: true }),
  C('106', 'Old', 'Friend', { acct: 'Friendly LLC', aid: '904', rel: ['Founder Network'], pr: '3', asg: 'Shruti' }),
];
const ev = (id, who, start, end, o = {}) => ({ id, Event_Title: o.title || 'Meeting', Venue: null, Meet_Mode: o.mode || null, Start_DateTime: start, End_DateTime: end, Meeting_Status: o.status || null, Description: o.desc || null, Who_Id: lk('x', who) });
const LONG_AGENDA = 'Agenda\n' + Array.from({ length: 30 }, (_, i) => `Point ${i + 1}: the plant visit and what each side brings`).join('\n');
const events = [
  ev('e1', '101', '2026-12-10T14:00:00-06:00', '2026-12-10T14:30:00-06:00', { title: 'TT and Northwind: next steps', mode: 'online', desc: LONG_AGENDA }),
  ev('e2', '101', '2026-11-22T10:00:00-06:00', '2026-11-22T10:45:00-06:00', { status: 'Completed', title: 'Discovery call' }),
  ev('e4', '103', '2026-12-11T12:00:00-06:00', '2026-12-11T12:15:00-06:00', { title: '15-Min Meeting with Zebedee', desc: 'Name : Zebedee\nEmail : made_up_zebedee@gmail.com' }),
  ev('e5', '104', '2026-12-10T09:00:00-06:00', '2026-12-10T09:30:00-06:00'), ev('e6', '105', '2026-12-10T09:00:00-06:00', '2026-12-10T09:30:00-06:00'),
  ev('e7', '106', '2026-12-12T10:00:00-06:00', '2026-12-12T10:30:00-06:00', { title: 'Coffee' }),
];
const tasks = [{ Subject: 'Mack to send the MNDA to Pat', Due_Date: '2026-12-04', Status: 'Not Started', Created_Time: '2026-11-23T09:00:00-06:00', Closed_Time: null, Who_Id: lk('Pat Lee', '101') }];
/* many short messages and a long call: more than the old reading limit held */
const OLD = Array.from({ length: 60 }, (_, i) => ({ id: 'old' + i, src: 'm365_mail', at: new Date(Date.parse('2026-08-01T15:00:00Z') + i * 864e5).toISOString(), title: 'Notes ' + (i + 1), text: `Note number ${i + 1} from Pat. ` + 'We walked the line and wrote down what each station needs. '.repeat(20), p: [['p2', 'sender'], ['p1', 'to']] }));
const transcript = 'Mack Akhani: Thanks for making time, Pat.\n' + 'Pat Lee: We advise mid-size manufacturers on plant software. '.repeat(380) + '\nPat Lee: If you send the MNDA I can bring you into the Acme plant conversation.';
const feed = {
  people: [{ id: 'p1', name: 'Mack Akhani', rel: 'self' }, { id: 'p2', name: 'Pat Lee', rel: 'partner', zoho_id: '101' }, { id: 'p6', name: 'Old Friend', rel: 'network', zoho_id: '106' }],
  items: [{ id: 'it1', src: 'm365_mail', at: '2026-12-05T17:00:00Z', title: 'Re: next steps', text: 'Mack, two of our clients asked for process help on 2026-11-30. Reach me at pat@northwind.example or 214 555 0100.', p: [['p2', 'sender'], ['p1', 'to']] },
    { id: 'it2', src: 'fireflies', at: '2026-11-22T16:00:00Z', title: 'Discovery call', sum: 'Pat described Northwind.', text: transcript, p: [['p1', 'attendee'], ['p2', 'attendee']] },
    { id: 'it3', src: 'm365_mail', at: '2026-11-30T17:00:00Z', title: 'Hello again', text: 'Old, it has been a while. Coffee in December?', p: [['p1', 'sender'], ['p6', 'to']] }, ...OLD],
  meetings: [], commitments: [{ text: 'Introduce Pat to the delivery lead', quote: 'I will connect you with our delivery lead', owner: 'p1', who: 'p2', due: null, status: 'open', at: '2026-11-22T16:30:00Z' }],
};
const inputs = (extra = []) => {
  writeFileSync(join(dir, 'briefs.json'), JSON.stringify({ datasets: { brief_people: D(people), brief_emails: D([]), brief_events: D(events), brief_tasks: D(tasks), review_deals: D([]), contact_notes: D([]), brief_accounts: D([{ id: '901', Website: 'https://northwind.example/?utm=1' }]), sign_docs: D([]), wa_threads: D([]) } }));
  seal('cos.sealed.json', { datasets: { b2b_cal: [] }, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify({ ...feed, items: [...feed.items, ...extra] }))).toString('base64') } });
};

/* ---------- the stand-in ---------- */
const PARA = 'Pat runs Northwind Advisors, which helps mid-size manufacturers choose plant software and roll it out without stopping the line. ';
const STORY = [PARA.repeat(4).trim(), 'What matters to Pat this year:\n- reaching more plants\n- a partner who can do the build\n- keeping the client relationship', PARA.repeat(3).trim()].join('\n\n');
let asked = []; let mode = 'ok';
const api = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    const j = JSON.parse(b); asked.push(j);
    const send = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (mode === 'retention' && j.model === 'claude-opus-5-6') return send({ type: 'error', error: { type: 'invalid_request_error', message: 'claude-opus-5-6 requires 30-day data retention for this organization.' } }, 400);
    const usage = { input_tokens: 5000, output_tokens: 900 };
    if (j.tools) {
      const result = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://northwind.example/about', title: 'About' }] };
      return send({ model: j.model, stop_reason: 'end_turn', usage: { ...usage, server_tool_use: { web_search_requests: 1 } }, content: [result, { type: 'text', text: JSON.stringify({ found: true, what: PARA.repeat(6).trim(), products: '', customers: '', news: 'Opened a second office on 2026-10-02.', person: '', sources: [{ title: 'About', url: 'https://northwind.example/about' }, { title: 'Invented', url: 'https://made-up.example' }] }) }] });
    }
    const user = j.messages[0].content;
    if (mode === 'refuse' && /Person: Pat Lee/.test(user)) return send({ model: j.model, stop_reason: 'refusal', stop_details: { category: 'other' }, content: [], usage });
    const id = (re) => (re.exec(user) || [])[1] || 'r999';
    const mail = id(/\[(r\d+) · [\d-]+ · Email · from them\]/); const task = id(/\[(a\d+) · Zoho task · open/);
    const out = { stage: 'Warm — they want to start.', who: STORY, last_told: STORY, why: { kind: 'stated', text: STORY, ask: '', src: [mail] }, open: 'Pat, you said two of your clients asked for process help. Who are they?\n\nAnd which one worries you most?', lead: STORY, validate: 'Who owns discovery today?', ask: STORY, outcome: STORY, attention: STORY,
      detail: { person: STORY, personal: [{ text: PARA.repeat(3).trim(), src: [mail] }], company: STORY, ecosystem: STORY, priority: STORY, fit: STORY, mutual: STORY, questions: Array.from({ length: 7 }, (_, i) => `Question ${i + 1}: ${PARA.repeat(2).trim()}`), proof: STORY },
      actions: [{ text: `Send the MNDA to Pat. ${PARA.repeat(3).trim()}`, state: 'open', owner: 'Mack', due: '2026-12-04', src: [task], v: 3, f: 3, i: 2, why: PARA.repeat(3).trim() }, ...Array.from({ length: 14 }, (_, i) => ({ text: `Step ${i + 1} agreed on the call`, state: 'open', owner: 'Mack', src: [mail], v: 1, f: 1, i: 1, why: '' }))],
      gaps: Array.from({ length: 8 }, (_, i) => `Gap ${i + 1}: ${PARA.trim()}`) };
    send({ model: j.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }], usage });
  });
});
let port;
before(async () => { port = await new Promise((r) => { api.listen(0, '127.0.0.1', () => r(api.address().port)); }); });
after(() => { api.close(); rmSync(dir, { recursive: true, force: true }); });
const run = (now, env = {}) => new Promise((resolve, reject) => {
  asked = [];
  const p = spawn(process.execPath, [JOB, '--zoho', join(dir, 'briefs.json'), '--in', join(dir, 'in'), '--out', join(dir, 'out')], { env: { ...process.env, ANTHROPIC_API_KEY: 'test', MAIL_KEY: PEM, DEAL_SIGNALS_API: `http://127.0.0.1:${port}`, MEET_BRIEFS_NOW: now, MEET_BRIEFS_MODEL: '', DEAL_SIGNALS_MODEL: 'claude-sonnet-5-5', CLAUDE_RETRY_MS: '1', GITHUB_OUTPUT: '', ...env } });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('error', reject);
  p.on('close', (code) => {
    const load = (f) => { try { return JSON.parse(readFileSync(join(dir, 'out', f), 'utf8')); } catch (e) { return []; } };
    const rows = load('meet_briefs.json'); const state = load('meet_briefs_state.json');
    if (state.length) seal('briefs_state.sealed.json', { datasets: { meet_briefs_state: state } });
    resolve({ code, log, run: rows[0] || {}, by: Object.fromEntries(rows.slice(1).map((r) => [r.zid, r])) });
  });
});
const words = (t) => t.split(/\s+/).filter(Boolean).length;

test('nothing in a brief is cut: paragraphs, lists and every item reach the page as written', async () => {
  inputs();
  const r = await run('2026-12-09T14:00:00Z');
  assert.equal(r.code, 0, r.log);
  const pat = r.by['101'];
  for (const k of ['who', 'last_told', 'lead', 'ask', 'outcome', 'attention']) assert.equal(pat[k], STORY, k);
  assert.equal(pat.why.text, STORY);
  for (const k of ['person', 'company', 'ecosystem', 'priority', 'fit', 'mutual', 'proof']) assert.equal(pat.detail[k], STORY, k);
  assert.ok(words(pat.who) > 130);
  assert.match(pat.open, /Who are they\?\n\nAnd which one/, 'a spoken line keeps its paragraphs');
  assert.equal(pat.detail.questions.length, 7);
  assert.equal(words(pat.detail.personal[0].text), words(PARA.repeat(3)));
  assert.equal(pat.gaps.length, 8);
  assert.equal(pat.actions.filter((a) => a.state === 'open').length, 16, 'fifteen from the answer, and the open promise it left out');
  const mnda = pat.actions.find((a) => /MNDA/.test(a.text));
  assert.ok(words(mnda.text) > 55 && words(mnda.why) > 50 && mnda.score === 8 && mnda.due === '2026-12-04');
  assert.equal(pat.stage, 'Warm, they want to start.', 'still no long dash');
});

test('the instructions set no number of words, and the reading limit no longer hides what is on record', () => {
  for (const a of asked) assert.ok(!/\b(?:at most|up to|under|no more than|maximum)\s+[\w-]+\s+(?:words?|sentences?|questions?|sources?)\b/i.test(a.system), a.system.slice(0, 60));
  const brief = asked.find((a) => !a.tools && /Person: Pat Lee/.test(a.messages[0].content));
  assert.match(brief.system, /No part has a length limit/);
  const u = brief.messages[0].content;
  assert.match(u, /Records, newest first \(62\):/, 'all of them: sixty notes, an email and the call');
  assert.match(u, /bring you into the Acme plant conversation/);
  assert.match(u, /Point 30: the plant visit/, 'the whole agenda');
  assert.match(u, /asked for process help on 2026-11-30/, 'a date is not a phone number');
  assert.ok(!/northwind\.example|214 555/.test(u.replace(/Company research[\s\S]*?\n\n/, '')), 'no address, link or number');
  assert.match(u, /Opened a second office on 2026-10-02/);
});

test('Claude Opus 5.6 writes it, with room and an effort set, whatever the other jobs use; the row says what it cost', async () => {
  for (const a of asked) { assert.equal(a.model, 'claude-opus-5-6'); assert.equal(a.thinking, undefined); assert.ok(['low', 'medium'].includes(a.output_config.effort)); }
  const brief = asked.find((a) => !a.tools);
  assert.deepEqual([brief.max_tokens, brief.stream], [32000, true]);
  inputs([{ id: 'it4', src: 'm365_mail', at: '2026-12-09T14:30:00Z', title: 'One more', text: 'One more thing before we talk.', p: [['p2', 'sender'], ['p1', 'to']] }]);
  const r = await run('2026-12-09T15:00:00Z');
  assert.equal(asked.length, 1, 'only the person with something new, and no second lookup');
  assert.deepEqual([r.run.written, r.run.kept, r.run.model], [1, 1, 'claude-opus-5-6']);
  assert.ok(r.run.spend.tokens_in === 5000 && r.run.spend.usd > 0);
  assert.equal((await run('2026-12-09T16:00:00Z'), asked.length), 0, 'nothing new, nothing asked');
});

test('nobody who should not have a brief gets one, and a booking with nothing on record is written without the model', async () => {
  const r = await run('2026-12-09T16:00:00Z');
  assert.deepEqual(Object.keys(r.by).sort(), ['101', '103', '106']);
  assert.equal(r.by['103'].thin, true);
});

test('a refusal is named and leaves the last brief in place, marked', async () => {
  mode = 'refuse';
  inputs([{ id: 'it5', src: 'm365_mail', at: '2026-12-09T18:30:00Z', title: 'And another', text: 'And another thing.', p: [['p2', 'sender'], ['p1', 'to']] }]);
  const r = await run('2026-12-09T19:00:00Z');
  assert.match(r.log, /brief for 101 failed: Claude declined to answer/);
  assert.equal(asked.filter((a) => /Person: Pat Lee/.test(a.messages[0].content)).length, 1, 'not asked again');
  assert.deepEqual([r.by['101'].who, r.by['101'].stale, r.run.spend.refused], [STORY, true, 1]);
  mode = 'ok';
});

test('an account that cannot use Opus 5.6 gets its briefs from Sonnet 5.5, said once', async () => {
  mode = 'retention';
  const r = await run('2026-12-09T20:00:00Z');
  assert.equal(r.code, 0, r.log);
  assert.equal(r.run.model, 'claude-sonnet-5-5');
  assert.deepEqual(r.run.spend.fell, { from: 'claude-opus-5-6', to: 'claude-sonnet-5-5' });
  assert.equal((r.log.match(/cannot use claude-opus-5-6/g) || []).length, 1);
  assert.equal(r.by['101'].stale, false);
  mode = 'ok';
});
