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
import { alike, behindUs, clumsy, recordOf, shapeFor, stands, unfit, wrongWith } from '../scripts/wishes.mjs';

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
  assert.match(asked[0], /already wished us well this season/); assert.doesNotMatch(asked[1], /already wished us/); assert.deepEqual(asked.map(nameOf), ['Gale', 'Blake', 'Devon', 'Avery'], 'not the one already wished, Do Not Contact or left out of the campaigns; a chat filed in Zoho is a conversation too');
  const [head, ...w] = r.rows; assert.equal(head.written, 4); assert.equal(head.waiting, 0); assert.equal(w.length, 4);
  assert.match(asked[2], /WhatsApp, from them\] We just got back from three weeks in Patagonia/);
  const blake = w.find((x) => x.zid === '4002'); assert.deepEqual([blake.k, blake.phase, blake.from, blake.channel, blake.basis], ['christmas-2026', 'on', 'Shruti', 'WhatsApp', 'a detail of Blake']);
  assert.match(asked[1], /Today is Thursday, December 24, 2026/); assert.match(asked[1], /- christmas: it goes out on the day or a little before it\. Say both merry Christmas and happy holidays\./); assert.doesNotMatch(asked[1], /Christmas Eve/); assert.match(asked[1], /Our note: Runs a bakery/);
  assert.doesNotMatch(r.log, /Avery|Blake|robotics|bakery/, 'the log names nobody');
});

test('nobody is written for twice, and only what changed is asked for again', async () => {
  inputs(); answer = fine; const first = await run(); inputs(first.rows); const again = await run(); assert.equal(asked.length, 0); assert.equal(again.rows.length, 5);
  const later = await run({ WISHES_NOW: '2026-12-26T11:00:00Z' }); assert.deepEqual(asked.map(nameOf), ['Gale', 'Casey', 'Blake', 'Devon', 'Avery'], 'the day has passed, so the words change, and the next occasion has come near'); assert.match(asked[0], /christmas: Christmas Day was yesterday/); assert.match(asked[0], /new_year: it goes out on the day or a little before it\. Wish them a happy new year/); assert.doesNotMatch(asked[1], /- christmas/, 'someone already wished for Christmas gets the New Year alone');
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

test('a message never says which day it goes out, since that may be the next one', () => {
  const at = { key: 'christmas', days: 1, call: 'Avery', kind: 'warm' }; const say = (x) => wrongWith(`Hi Avery, merry Christmas and happy holidays! ${x}`, at).join('; ');
  for (const x of ['I hope your Christmas Eve is a calm one.', 'I hope today is a good one.', 'Enjoy tonight and the days after.', 'Your demo yesterday was a joy.', 'It was good to talk last week.']) assert.match(say(x), /which day it is/, x);
  for (const x of ['It was good to talk earlier this month.', 'I hope your day is a good one.', 'I hope the evening market did well.', 'I hope the weeks ahead are good to you.']) assert.equal(say(x), '', x);
  assert.match(wrongWith('Happy new year, Avery! Enjoy New Year’s Eve.', { key: 'new_year', days: 4, call: 'Avery', kind: 'short' }).join(), /which day it is/);
});

test('a New Year wish reads right on January 1: the old year is over, and is not this year', () => {
  const at = { key: 'new_year', days: 4, call: 'Avery', kind: 'warm' }; const say = (x, o = at) => wrongWith(`Hi Avery, happy new year! ${x}`, o).join('; ');
  for (const x of ['Enjoy the last days of this one.', 'I hope the last days of the year are good ones.', 'Enjoy these last few days of 2026.', 'I hope you get a rest as the year wraps up.', 'Thank you for all the introductions this year.', 'Enjoy the rest of the year.']) assert.match(say(x), /old year as if it were not over/, x);
  for (const x of ['Enjoy the last days of the holidays.', 'Thank you for all the introductions this past year.', 'I enjoyed our talk this fall.', 'I wish you a wonderful year ahead.', 'I wish you all the best as the year turns.', 'I hope 2027 is a good one.']) assert.equal(say(x), '', x);
  assert.equal(wrongWith('Hi Avery, merry Christmas and happy holidays! Thank you for all the introductions this year.', { ...at, key: 'christmas', days: 1 }).join(), '', 'at Christmas this year is still this one');
});

test('what a wish never brings up: an interview, working with us, or everyone at a firm that is only them', () => {
  const at = { key: 'new_year', days: 4, call: 'Avery', kind: 'warm', own: 'Avery Quill' }; const say = (x) => wrongWith(`Hi Avery, happy new year! ${x}`, at).join('; ');
  assert.match(say('Congratulations again on clearing the first round of interviews.'), /interview of theirs/); assert.match(say('I hope the interviews lead to something great.'), /interview of theirs/);
  assert.equal(say('Thank you again for helping us find and interview candidates.'), '', 'thanks for their part in ours'); assert.equal(say('Thank you for the time you gave to the interviews with us.'), '');
  assert.match(say('Congratulations on the True Lean Solutions partnership.'), /on working with us/); assert.equal(say('I am glad we became partners this fall.'), '');
  assert.match(say('I wish you and everyone at Avery Quill a great year ahead.'), /only their own name/); assert.match(say('All the best to you and the Avery Quill Consulting team.'), /only their own name/);
  for (const x of ['I wish you and everyone at Quill Partners a great year.', 'All the best to you and the Quill team.']) assert.equal(say(x), '', x);
  for (const t of ['Thanks again for confirming that the parcel arrived.', 'Thank you for reacting to my posts.', 'Thank you for liking our post.']) assert.match(clumsy(t).join(), /errand or a click/, t);
});

test('a true detail that does not fit: written years ago, or from an application', () => {
  const record = '[2026-12-01, LinkedIn, from them] We open the second clinic in Reno this spring.\n[2019-04-16, LinkedIn, from them] Doing good! Robin is growing up, still in school.\n[2026-01-21, Call, summary of a call with our Mack] The candidate is moving from Boise to Reno and his contract has ended.';
  const say = (quote, about) => unfit({ quote, about, record, today: '2026-12-28' });
  assert.equal(say('open the second clinic in Reno', 'work'), ''); assert.match(say('Robin is growing up', 'person'), /from 2019/); assert.equal(say('Robin is growing up', 'moment'), '', 'something between us may be old');
  assert.match(say('moving from Boise to Reno', 'person'), /application, an interview or a move for a role/); assert.equal(say('', 'none'), '');
});

test('a wish written before a check was added is read by it once, while its day is ahead, and one can be asked for again by id', async () => {
  const old = (zid, name, warm, o = {}) => ({ kind_row: 'wish', zid, k: 'new_year-2027', day: '2027-01-01', phase: 'on', at: '2026-12-27T01:00:00Z', v: 'w5', from: 'Mack', channel: zid === '4004' ? 'WhatsApp' : 'LinkedIn', warm: `Hi ${name}, happy new year! ${warm}`, short: `Happy new year, ${name}!`, about: 'work', basis: 'x', ...o });
  const set = [old('4001', 'Avery', 'Enjoy the last days of this one.'), { ...old('4002', 'Blake', 'I hope the second shop is off to a great start.'), from: 'Shruti', channel: 'WhatsApp' }, old('4004', 'Devon', 'Enjoy the last days of this one.', { c: 2 }), old('4007', 'Gale', 'Enjoy the lake house.'), { ...old('4003', 'Casey', 'Thank you for everything this year.'), k: 'christmas-2026', day: '2026-12-25' }];
  inputs([{ kind_row: 'run' }, ...set]); answer = fine; const env = { WISHES_NOW: '2026-12-28T11:00:00Z' };
  let r = await run(env); const want = asked.map(nameOf); assert.ok(want.includes('Avery'), 'found wanting'); assert.ok(!asked.some((u) => /- new_year/.test(u) && ['Blake', 'Devon', 'Gale'].includes(nameOf(u))), 'the sound ones stand, and so does one that has been through these checks');
  assert.match(r.rows.find((x) => x.zid === '4001' && x.k === 'new_year-2027').warm, /What a year/); assert.equal(r.rows.find((x) => x.zid === '4001' && x.k === 'new_year-2027').c, 2);
  inputs(r.rows); r = await run(env); assert.equal(asked.length, 0, 'once');
  inputs(r.rows); await run({ ...env, WISHES_AGAIN: '4007 4004' }); assert.deepEqual(asked.map(nameOf).sort(), ['Devon', 'Gale']);
  inputs([{ kind_row: 'run' }, ...set]); r = await run({ ...env, WISHES_MAX_CALLS: '0' }); assert.equal(r.rows.find((x) => x.zid === '4001' && x.k === 'new_year-2027').warm, null, 'taken off until it is written again'); assert.match(r.rows.find((x) => x.zid === '4001' && x.k === 'new_year-2027').short, /Avery/);
});

test('on January 1 this fall is the fall to come: what is behind us says so, and a plan for the spring stays', () => {
  for (const [was, now] of [
    ['I enjoyed our talk this fall about school buses.', 'I enjoyed our talk this past fall about school buses.'], ['Glad we met this summer!', 'Glad we met this past summer!'], ['I hope the lake trip this fall was a lovely one.', 'I hope the lake trip this past fall was a lovely one.'],
    ['It was good to meet you this month, and I wish you a great year.', 'It was good to meet you in December, and I wish you a great year.'], ['Thank you for asking how the shop is doing this fall, I appreciated it.', 'Thank you for asking how the shop is doing, I appreciated it.'],
    ['Thank you for the tour this fall, and I hope the second shop opens well this spring.', 'Thank you for the tour this past fall, and I hope the second shop opens well this spring.'],
  ]) { assert.equal(behindUs(was), now); assert.equal(behindUs(now), now, 'once is enough'); }
  for (const t of ['I hope the wedding this summer is all you want it to be.', 'Good luck with the move this spring!', 'Thank you again. Your clinic opens this spring, how lovely.', 'I enjoyed our talk this past fall.', '']) assert.equal(behindUs(t), t);
});

test('one asked for again is off the page even when the new one cannot be sent, and a season is put right without asking', async () => {
  const old = (zid, name, k, warm, day) => ({ kind_row: 'wish', zid, k, day, phase: 'on', at: '2026-12-28T01:00:00Z', v: 'w5', c: 2, from: 'Mack', channel: zid === '4004' ? 'WhatsApp' : 'LinkedIn', warm, short: `Happy new year, ${name}! Glad we met this fall.`, about: 'moment', basis: 'x' });
  inputs([{ kind_row: 'run' }, old('4007', 'Gale', 'new_year-2027', 'Hi Gale, happy new year! Say hello to little Sam.', '2027-01-01'), old('4004', 'Devon', 'new_year-2027', 'Hi Devon, happy new year! I enjoyed our lunch this fall.', '2027-01-01'), old('4004', 'Devon', 'christmas-2026', 'Hi Devon, merry Christmas and happy holidays! I enjoyed our lunch this fall.', '2026-12-25')]);
  answer = (user) => ({ quote: '', about: 'none', detail: '', wishes: [...user.matchAll(/^- (\w+): /gm)].map(([, k]) => ({ occasion: k, warm: 'Shall we talk tomorrow?', short: 'Talk tomorrow?' })) });
  const r = await run({ WISHES_NOW: '2026-12-28T11:00:00Z', WISHES_AGAIN: '4007' }); const at = (zid, k) => r.rows.find((x) => x.zid === zid && x.k === k);
  assert.ok(asked.map(nameOf).includes('Gale')); assert.equal(at('4007', 'new_year-2027'), undefined, 'the ready wordings stand in for it');
  assert.ok(!asked.some((u) => nameOf(u) === 'Devon' && /- new_year/.test(u))); assert.match(at('4004', 'new_year-2027').warm, /our lunch this past fall/); assert.match(at('4004', 'new_year-2027').short, /met this past fall/); assert.match(at('4004', 'christmas-2026').warm, /our lunch this fall/, 'at Christmas it was still this fall');
});

test('a bare second contact of somebody gets no wish of its own, and what was said on it counts for them', async () => {
  const bare = { ...Z(4090, 'Avery', 'Quill'), Email: null, Title: null, Account_Name: null, Priority: null }; all.push(bare); people.push({ id: 'p4090', name: 'Avery Quill', rel: 'partner', zoho_id: '4090' });
  const chat = li('2026-12-21T15:00:00Z', 'p4090', 'u1', 'We are taking the whole family sledding in the Rockies.'); items.push(chat);
  try { inputs(); answer = fine; const r = await run(); assert.equal(asked.filter((u) => nameOf(u) === 'Avery').length, 1); assert.match(asked.find((u) => nameOf(u) === 'Avery'), /sledding in the Rockies/); assert.ok(!r.rows.some((x) => x.zid === '4090')); } finally { all.pop(); people.pop(); items.pop(); inputs(); }
});

test('clumsy ways to say it are named: a job title told back, still thinking about it, a toast, a date or a count from our records', () => {
  const has = (t, re) => assert.match(clumsy(t).join('; '), re, t);
  has('Leading Norwood as its managing partner is no small thing.', /their own job/); has('I admire the work you do with clinics.', /their own job/); has('I still think about the hello you sent in May.', /still think/); has('Your note stayed with me.', /still think/); has('Here’s to the new clinic in Reno.', /toast/); has('I hope the warehouses let you rest.', /lets them rest/); has('Wishing you a real rest from all the audits.', /lets them rest/);
  has('It was good to talk on the 14th.', /a date/); has('I enjoyed our call on March 3.', /a date/); has('Thank you for the 12 people you introduced to us.', /a count/);
  for (const t of ['Congratulations again on the award!', 'Thank you again for introducing us to Lena.', 'I really enjoyed hearing how you got three warehouses off paper.', 'I hope the new clinic is off to a great start.', 'It is good to be connected, and I wish you and everyone at Norwood a wonderful season.', 'Enjoy the time off, and the 20 years you have built.', 'It was great to meet you this fall.']) assert.deepEqual(clumsy(t), [], t);
});

test('a clumsy message goes back once, and stands when the second try is no better', async () => {
  inputs(); const stiff = (user) => { const f = fine(user); return { ...f, wishes: f.wishes.map((w) => ({ ...w, warm: w.warm.replace('What a year for you and yours.', 'I still think about it.') })) }; };
  answer = (user) => (/cannot be sent as it is/.test(user) && nameOf(user) !== 'Devon' ? fine(user) : stiff(user)); const r = await run();
  assert.equal(asked.length, 8); assert.match(asked.find((u) => /cannot be sent/.test(u)), /still think about it: say the thing itself/); const by = Object.fromEntries(r.rows.slice(1).map((x) => [x.zid, x.warm]));
  assert.match(by['4001'], /What a year/); assert.match(by['4004'], /I still think about it/, 'kept rather than lost');
});

test('where they work is the last resort when the record holds more', async () => {
  inputs(); const role = (user) => ({ ...fine(user), about: 'role' }); answer = (user) => (/cannot be sent as it is/.test(user) ? fine(user) : role(user)); const r = await run();
  assert.equal(asked.length, 4, 'one line of theirs is not much: where they work will do'); assert.equal(r.rows[0].personal, 0);
  answer = (user) => (/cannot be sent as it is/.test(user) ? fine(user) : { ...role(user), found: [{ about: 'person', quote: nameOf(user) === 'Avery' ? 'daughter starts at the robotics lab' : 'something nobody ever said' }] }); await run();
  assert.equal(asked.length, 5, 'what it found itself must not be left lying, if it is really in the record'); assert.match(asked.find((u) => /cannot be sent/.test(u)), /the record holds more \(“daughter starts at the robotics lab”\)/);
  answer = (user) => (/cannot be sent as it is/.test(user) ? fine(user) : role(user)); const more = Array.from({ length: 3 }, (_, i) => li(`2026-11-0${i + 1}T15:00:00Z`, 'p4001', 'u1', `The robotics lab took her on after a summer of building ${i} arms out of bicycle parts in our garage. ` + 'She talks about nothing else at dinner, and her brother has started to join in. '.repeat(3)));
  items.push(...more); inputs(); const back = await run(); items.splice(items.length - 3, 3);
  assert.equal(asked.length, 5); assert.match(asked.find((u) => /cannot be sent/.test(u)), /look again for something about them/); assert.equal(back.rows.find((x) => x.zid === '4001').about, 'person'); assert.equal(back.rows[0].personal, 1);
});

test('people at one firm are written for one after the other, and the writer sees what a colleague was sent', async () => {
  const was = all.map((z) => z.Account_Name); all[1].Account_Name = { id: '1', name: 'Fenwick & Co LLC' }; all[3].Account_Name = { id: '1', name: 'Fenwick & Co' };
  inputs(); const twin = 'The harvest dinner at the farm was the best night of the fall.'; answer = (user) => { const f = fine(user); return { ...f, wishes: f.wishes.map((w) => ({ ...w, warm: `Hi ${nameOf(user)}, merry Christmas and happy holidays! ${/cannot be sent/.test(user) ? 'Congratulations on the second shop.' : twin}` })) }; };
  const r = await run({ WISHES_PARALLEL: '4' }); all.forEach((z, i) => { z.Account_Name = was[i]; });
  const devon = asked.filter((u) => nameOf(u) === 'Devon'); assert.equal(devon.length, 2); assert.match(devon[0], /Colleagues of theirs at the same firm are sent these/); assert.match(devon[0], /harvest dinner at the farm/); assert.match(devon[1], /reads like the message to a colleague/);
  assert.ok(asked.filter((u) => nameOf(u) !== 'Devon').every((u) => !/Colleagues of theirs/.test(u)), 'nobody else hears of them'); assert.match(r.rows.find((x) => x.zid === '4004').warm, /second shop/);
  assert.ok(alike(`Hi Ann, merry Christmas and happy holidays! ${twin}`, `Hi Bo, ${twin} Merry Christmas and happy holidays!`)); assert.ok(!alike('Hi Ann, merry Christmas and happy holidays to you and your family! Enjoy the time off.', 'Hi Bo, merry Christmas and happy holidays to you and your family! Congratulations on the award.'));
});

test('the record says which of us wrote or was on the call, and the messages come in several shapes', () => {
  const r = recordOf([{ at: '2026-12-05T00:00:00Z', ch: 'LinkedIn', who: 'us', by: 'Mack', text: 'New one' }, { at: '2026-12-04T00:00:00Z', ch: 'Call', who: 'call', by: 'Mack and Shruti', text: 'They talked about boats' }, { at: '2026-12-03T00:00:00Z', ch: 'Email', who: 'them', by: 'Nobody', text: 'Hello' }]);
  assert.match(r, /LinkedIn, from our Mack\] New one/); assert.match(r, /summary of a call with our Mack and Shruti\] They talked/); assert.match(r, /Email, from them\] Hello/);
  const n = new Map(); for (let i = 0; i < 500; i += 1) { const k = shapeFor('63215000000' + (100000 + i * 37)); n.set(k, (n.get(k) || 0) + 1); } assert.equal(n.size, 5); assert.ok(Math.min(...n.values()) > 50, JSON.stringify([...n.values()])); assert.equal(shapeFor('4001'), shapeFor('4001'));
});

test('what older instructions wrote is taken off when it breaks today’s rules, until it is written again', async () => {
  const old = (zid, warm, short) => ({ kind_row: 'wish', zid, k: 'christmas-2026', day: '2026-12-25', phase: 'on', at: '2026-12-24T01:00:00Z', v: 'w2', from: 'Mack', channel: 'LinkedIn', warm, short, about: 'work', basis: 'x' });
  inputs([{ kind_row: 'run' }, old('4001', 'Hi Avery, merry Christmas and happy holidays! I hope your Christmas Eve is a calm one.', 'Merry Christmas and happy holidays, Avery!'), old('4002', 'Hi Blake, merry Christmas and happy holidays! I still think about the bakery.', 'Merry Christmas and happy holidays, Blake! Here is to the bakery.'), old('4004', 'Hi Devon, merry Christmas and happy holidays! Enjoy Patagonia.', 'Merry Christmas and happy holidays, Devon!')]);
  answer = fine; const r = await run({ WISHES_MAX_CALLS: '1' }); assert.deepEqual(asked.map(nameOf), ['Gale'], 'the three wait for a later run'); const by = Object.fromEntries(r.rows.slice(1).map((x) => [x.zid, x]));
  assert.equal(by['4001'].warm, null); assert.match(by['4001'].short, /Avery/); assert.ok(!by['4002'], 'nothing left of it: the ready wordings stand'); assert.match(by['4004'].warm, /Patagonia/);
});

test('on LinkedIn a wish is from the one they are assigned to, and one written from somebody else is written again, once', async () => {
  const wish = (zid, from, channel) => ({ kind_row: 'wish', zid, k: 'christmas-2026', day: '2026-12-25', phase: 'on', at: '2026-12-24T01:00:00Z', v: 'w5', from, channel, warm: 'Hi you, merry Christmas and happy holidays! What a year for you and yours.', short: 'Merry Christmas and happy holidays!', about: 'person', basis: 'x' });
  const avery = all.find((z) => z.id === '4001'); const blake = all.find((z) => z.id === '4002'); const devon = all.find((z) => z.id === '4004'); const were = [avery.Assigned, blake.Assigned, devon.Assigned];
  avery.Assigned = 'Shruti'; blake.Assigned = 'Mack'; devon.Assigned = 'Shruti';
  try {
    inputs([wish('4001', 'Mack', 'LinkedIn'), wish('4002', 'Shruti', 'WhatsApp'), wish('4004', 'Mack', 'WhatsApp'), wish('4007', 'Mack', 'LinkedIn')]); answer = fine; const r = await run(); assert.equal(r.code, 0, r.log);
    assert.deepEqual(asked.map(nameOf), ['Avery'], 'the ones in a WhatsApp chat stay with whoever is in it, and one assigned to nobody stands'); assert.match(asked[0], /^From: Shruti, who runs partner outreach/m); assert.match(asked[0], /Channel: LinkedIn/);
    assert.equal(r.rows.find((x) => x.zid === '4001').from, 'Shruti'); inputs(r.rows); await run(); assert.equal(asked.length, 0, 'and it stands from then on');
  } finally { [avery.Assigned, blake.Assigned, devon.Assigned] = were; }
});
