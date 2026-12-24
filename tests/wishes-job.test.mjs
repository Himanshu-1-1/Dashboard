/* The job that writes personal wishes (scripts/wishes.mjs), run for real against a stand-in Claude API on sealed made-up
   inputs. Nothing here touches a network beyond this machine, and every person, company and message is invented. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { constants, createCipheriv, generateKeyPairSync, publicEncrypt, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordOf, stands, wrongWith } from '../scripts/wishes.mjs';

const JOB = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'wishes.mjs');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' });
const dir = mkdtempSync(join(tmpdir(), 'wishes-'));
const seal = (name, obj) => {
  const k = randomBytes(32); const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final(), c.getAuthTag()]);
  writeFileSync(join(dir, 'in', name), JSON.stringify({ v: 1, alg: 'RSA-OAEP-256+A256GCM', key: publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k).toString('base64'), iv: iv.toString('base64'), data: body.toString('base64') }));
};
const rows = (list) => ({ status: 'success', data: { data: list } });
const Z = (id, first, last, o = {}) => ({ id: String(id), Full_Name: `${first} ${last}`, First_Name: first, Last_Name: last, Email: `${first.toLowerCase()}@${last.toLowerCase()}co.example`, Title: 'Owner', Account_Name: { id: '9' + id, name: o.co || `${last} Works` }, Relationship_Type: [], Contact_Types: [], Tag: [], Priority: o.pr || null, DO_NOT_CONTACT: Boolean(o.dnc), Assigned: o.owner || null, LinkedIn: null, LI_Connect: null });
const all = [Z(4001, 'Avery', 'Quill', { pr: '3' }), Z(4002, 'Blake', 'Marlow', { pr: '1' }), Z(4003, 'Casey', 'Thorne', { pr: '1' }), Z(4004, 'Devon', 'Hale', { pr: '1' }), Z(4005, 'Emery', 'Voss', { pr: '1', dnc: true }), Z(4006, 'Finley', 'Ward', { pr: '9' }), Z(4007, 'Gale', 'Ashby', { pr: '5' })];
const people = [{ id: 'u1', name: 'Mack Akhani', rel: 'self' }, ...all.map((z) => ({ id: 'p' + z.id, name: z.Full_Name, rel: 'partner', zoho_id: z.id }))];
let n = 0; const li = (at, from, to, text) => ({ id: 'i' + (n += 1), src: 'linkedin', kind: 'message', at, from, p: [[from, 'sender'], [to, 'to']], text });
const items = [
  li('2026-12-20T15:00:00Z', 'p4001', 'u1', 'My daughter starts at the robotics lab in January and I could not be prouder.'), li('2026-12-10T15:00:00Z', 'p4002', 'u1', 'The bakery finally opened its second shop on Elm Street.'),
  li('2026-12-12T15:00:00Z', 'u1', 'p4003', 'Merry Christmas to you and your family! Mack'), li('2026-12-11T15:00:00Z', 'p4005', 'u1', 'Thanks'), li('2026-12-11T15:00:00Z', 'p4006', 'u1', 'Thanks'),
  li('2026-12-23T15:00:00Z', 'p4007', 'u1', 'Merry Christmas Mack, enjoy the lake house!'),
].sort((a, b) => (a.at < b.at ? 1 : -1));
const inputs = (before = null) => {
  mkdirSync(join(dir, 'in'), { recursive: true });
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ datasets: { match_people: rows(all), contact_notes: rows([]), wish_people: rows([]), wa_threads: rows([{ zid: '4004', chat: 'Devon', group: false, internal: false, msgs: [{ at: '2026-11-02T15:00:00Z', side: 'theirs', by: 'Devon', t: 'We just got back from three weeks in Patagonia.' }, { at: '2026-11-03T15:00:00Z', side: 'ours', by: 'Mack', t: 'Send pictures!' }] }, { zid: '4005', group: true, msgs: [{ at: '2026-11-02T15:00:00Z', side: 'theirs', t: 'hello all' }] }]) } }));
  seal('cos.sealed.json', { datasets: {}, lazy: { cos_feed: gzipSync(Buffer.from(JSON.stringify({ v: 1, people, items, meetings: [], commitments: [], chat_names: {} }))).toString('base64') } });
  seal('drafts.sealed.json', { datasets: { fn_drafts: [{ kind_row: 'run' }, { kind_row: 'draft', zid: '4002', from: 'Shruti', channel: 'WhatsApp', message: 'x', sit: { who: 'Runs a bakery', stands: 'Waiting on the menu' } }] } });
  if (before) seal('wishes.sealed.json', { datasets: { wish_drafts: before } }); else rmSync(join(dir, 'in', 'wishes.sealed.json'), { force: true });
};
const asked = []; let answer = null;
const api = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { const j = JSON.parse(b); const user = j.messages[0].content; asked.push(user); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ model: j.model, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify(answer(user)) }] })); }); });
let port; before(async () => { port = await new Promise((r) => { api.listen(0, '127.0.0.1', () => r(api.address().port)); }); }); after(() => { api.close(); rmSync(dir, { recursive: true, force: true }); });
const run = (env = {}) => new Promise((resolve) => {
  asked.length = 0; rmSync(join(dir, 'out'), { recursive: true, force: true });
  const p = spawn(process.execPath, [JOB, '--zoho', join(dir, 'review.json'), '--in', join(dir, 'in'), '--out', join(dir, 'out')], { env: { ...process.env, ANTHROPIC_API_KEY: 'test', CLAUDE_CODE_OAUTH_TOKEN: '', MAIL_KEY: PEM, DEAL_SIGNALS_API: `http://127.0.0.1:${port}/v1/messages`, CLAUDE_RETRY_MS: '1', WISHES_NOW: '2026-12-24T11:00:00Z', WISHES_PARALLEL: '1', ...env } });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('close', (code) => { const f = join(dir, 'out', 'wish_drafts.json'); resolve({ code, log, rows: existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null }); });
});
const nameOf = (user) => (/Greet them as (\w+)/.exec(user) || [])[1];
const fine = (user) => {
  const who = nameOf(user); const quote = { Avery: 'daughter starts at the robotics lab', Blake: 'opened its second shop on Elm Street', Gale: 'enjoy the lake house', Devon: 'three weeks in Patagonia' }[who] || '';
  const wish = { christmas: 'merry Christmas and happy holidays', new_year: 'happy new year' };
  return { quote, about: quote ? 'person' : 'none', detail: quote ? 'a detail of ' + who : '', wishes: [...user.matchAll(/^- (\w+): /gm)].map(([, k]) => ({ occasion: k, warm: `Hi ${who}, ${wish[k]}! What a year for you and yours.`, short: `${wish[k][0].toUpperCase()}${wish[k].slice(1)}, ${who}!` })) };
};

test('it writes for the people on the list we have talked with, those who wished us first ahead, then by priority', async () => {
  inputs(); answer = fine; const r = await run(); assert.equal(r.code, 0, r.log);
  assert.deepEqual(asked.map(nameOf), ['Gale', 'Blake', 'Devon', 'Avery'], 'not the one already wished, Do Not Contact or left out of the campaigns; a chat filed in Zoho is a conversation too');
  const [head, ...w] = r.rows; assert.equal(head.written, 4); assert.equal(head.waiting, 0); assert.equal(w.length, 4);
  assert.match(asked[2], /WhatsApp, from them\] We just got back from three weeks in Patagonia/);
  const blake = w.find((x) => x.zid === '4002'); assert.deepEqual([blake.k, blake.phase, blake.from, blake.channel, blake.basis], ['christmas-2026', 'on', 'Shruti', 'WhatsApp', 'a detail of Blake']);
  assert.match(asked[1], /Today is Thursday, December 24, 2026/); assert.match(asked[1], /- christmas: Today is Christmas Eve\. Say both merry Christmas and happy holidays\./); assert.match(asked[1], /Our note: Runs a bakery/);
  assert.doesNotMatch(r.log, /Avery|Blake|robotics|bakery/, 'the log names nobody');
});

test('nobody is written for twice, and only what changed is asked for again', async () => {
  inputs(); answer = fine; const first = await run(); inputs(first.rows); const again = await run(); assert.equal(asked.length, 0); assert.equal(again.rows.length, 5);
  const later = await run({ WISHES_NOW: '2026-12-26T11:00:00Z' }); assert.deepEqual(asked.map(nameOf), ['Gale', 'Casey', 'Blake', 'Devon', 'Avery'], 'the day has passed, so the words change, and the next occasion has come near'); assert.match(asked[0], /christmas: Christmas Day was yesterday/); assert.match(asked[0], /new_year: New Year’s Day is in 6 days/); assert.doesNotMatch(asked[1], /- christmas/, 'someone already wished for Christmas gets the New Year alone');
  assert.deepEqual(later.rows.filter((x) => x.zid === '4002').map((x) => `${x.k} ${x.phase}`), ['christmas-2026 on', 'christmas-2026 after', 'new_year-2027 on']);
});

test('a detail that is not in the record, a question or business sends it back once; what still fails is left out', async () => {
  inputs(); let k = 0;
  answer = (user) => { k += 1; const f = fine(user); if (!/cannot be sent as it is/.test(user)) return { ...f, quote: 'you told me about your sailing trip', wishes: [{ occasion: 'christmas', warm: `Hi ${nameOf(user)}, merry Christmas and happy holidays! Shall we schedule a call?`, short: f.wishes[0].short }] }; return nameOf(user) === 'Avery' ? { ...f, quote: 'still made up words here' } : f; };
  const r = await run(); assert.equal(k, 8); const back = asked.find((u) => /cannot be sent/.test(u)); assert.match(back, /asks a question/); assert.match(back, /talks business/); assert.match(back, /does not stand in the record/);
  assert.ok(!r.rows.find((x) => x.zid === '4001'), 'nothing is kept that rests on made-up words'); assert.equal(r.rows.find((x) => x.zid === '4002').about, 'person');
});

test('a wish that could go to anyone goes back when the record holds words of theirs, and stands when they have none to give', async () => {
  inputs(); const plain = (user) => ({ ...fine(user), quote: '', about: 'none', detail: '' }); answer = (user) => (/cannot be sent as it is/.test(user) && nameOf(user) === 'Avery' ? fine(user) : plain(user)); const r = await run();
  assert.equal(asked.length, 8); assert.match(asked.find((u) => /cannot be sent/.test(u)), /could go to anyone/); const by = Object.fromEntries(r.rows.slice(1).map((x) => [x.zid, x.basis])); assert.equal(by['4001'], 'a detail of Avery'); assert.equal(by['4002'], '', 'a second plain answer is kept, and says it holds nothing of theirs'); assert.equal(r.rows[0].personal, 1); assert.match(r.log, /1 of them with a detail/);
});

test('with no occasion near nothing is asked and nothing is written', async () => {
  inputs(); answer = fine; const r = await run({ WISHES_NOW: '2027-02-10T11:00:00Z' }); assert.equal(asked.length, 0); assert.equal(r.rows, null); assert.match(r.log, /no occasion is near/);
});

test('a run has a limit, and the rest wait', async () => {
  inputs(); answer = fine; const r = await run({ WISHES_MAX_CALLS: '1' }); assert.equal(asked.length, 1); assert.equal(r.rows[0].waiting, 3);
});

test('what is wrong with a message', () => {
  const at = { key: 'christmas', days: 1, call: 'Avery', kind: 'warm' }; const ok = 'Hi Avery, merry Christmas and happy holidays! Enjoy the time off.';
  assert.deepEqual(wrongWith(ok, at), []); const has = (t, re, o = at) => assert.match(wrongWith(t, o).join('; '), re, t);
  has('Hi Avery, merry Christmas! Enjoy.', /wish itself/); has('Merry Christmas and happy holidays!', /greet them/); has(ok + ' Let’s reconnect in January.', /business/); has(ok + ' See https://x.example', /link/); has(ok.replace('! ', ' – '), /dash/); has('', /empty/);
  assert.deepEqual(wrongWith('Hi Avery, I hope you had a wonderful Christmas!', { ...at, days: -1 }), []); has('Happy belated birthday, Avery!', /belated/, { key: 'birthday', days: -1, call: 'Avery', kind: 'short' }); assert.deepEqual(wrongWith('Happy new year, Avery!', { key: 'new_year', days: 2, call: 'Avery', kind: 'short' }), []);
  assert.ok(stands('daughter starts at the robotics lab', 'My daughter starts at the robotics lab in January')); assert.ok(!stands('the lab', 'the lab')); assert.ok(!stands('she loves robotics a lot', 'the robotics lab'));
});

test('the record is newest first, without addresses and numbers, and stops at its size', () => {
  const r = recordOf([{ at: '2026-12-01T00:00:00Z', ch: 'Email', who: 'them', text: 'Old one, write to a@b.example or 214 555 0100' }, { at: '2026-12-05T00:00:00Z', ch: 'LinkedIn', who: 'us', text: 'New one' }]);
  assert.match(r, /^\[2026-12-05, LinkedIn, from our side\] New one\n\[2026-12-01, Email, from them\] Old one/); assert.doesNotMatch(r, /a@b|0100/); assert.equal(recordOf([{ at: '2026-12-01', ch: 'Email', who: 'them', text: 'x'.repeat(500) }], { max: 100 }), '');
});

test('an older personal word is kept when the latest business would crowd it out, and what they said on a call counts', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ at: `2026-12-${String(10 + (i % 10)).padStart(2, '0')}T0${i % 10}:00:00Z`, ch: 'Email', who: 'them', text: `Invoice line ${i} ` + 'x'.repeat(500) }));
  const r = recordOf([...many, { at: '2026-03-01T00:00:00Z', ch: 'LinkedIn', who: 'them', text: 'My son graduated from flight school and we are very proud.' }, { at: '2026-03-02T00:00:00Z', ch: 'LinkedIn', who: 'us', text: 'Our weekend was fine' }, { at: '2026-04-01T00:00:00Z', ch: 'Call', who: 'said', text: 'We are moving to the coast in the summer' }]);
  assert.match(r, /worth remembering:\n\[2026-04-01, Call, they said on a call\] We are moving/); assert.match(r, /My son graduated from flight school/); assert.doesNotMatch(r, /Our weekend/); assert.ok(r.length < 9500);
});
