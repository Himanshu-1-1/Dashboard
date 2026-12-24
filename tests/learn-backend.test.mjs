/* What the suggested messages learn from (backend/learn.js through backend/worker.js) against a fake database.
   Synthetic records only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins, ROOT } from './helpers/logins.mjs';
import { jobAuthOf } from '../scripts/lock_kdf.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://dash.example';
const C1 = '5000000000000000001';
const C2 = '5000000000000000002';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const shift = (n) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const WORDS = 'Jordan, how did the two demos go? Happy to adjust the build if anything came up.';

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv() };
  seedLogins(env.DB.sqlite, { Mack: ['zoho', 'manage'], Shruti: ['zoho'], Devjet: [], Team: [] });
  const call = async (method, path, { user = 'Shruti', body, job } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (job) headers['x-cc-job'] = job;
    else if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = authFor(user); }
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const rows = (table) => env.DB.sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  return { call, rows, env };
};
const JOB = jobAuthOf(ROOT);

test('words pasted with a sent mark are kept sealed, told to the page only as a length, and handed to the job alone', async () => {
  const { call, rows } = setup();
  assert.equal((await call('POST', '/sent/words', { body: { zid: C1, day: today, text: WORDS } })).json.code, 'no_mark', 'the words belong to a mark');
  await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${today}`, note: 'WhatsApp' } });
  const a = await call('POST', '/sent/words', { body: { zid: C1, day: today, text: '  ' + WORDS + '\r\n' } });
  assert.equal(a.status, 200);
  assert.deepEqual([a.json.words.zid, a.json.words.day, a.json.words.by, a.json.words.len], [C1, today, 'Shruti', WORDS.length]);
  const stored = rows('sent_words');
  assert.equal(stored.length, 1);
  assert.equal(stored[0].channel, 'WhatsApp');
  assert.ok(/^w1\./.test(stored[0].sealed) && !stored[0].sealed.includes('Jordan') && !JSON.stringify(stored[0]).includes('demos'), 'nothing readable in the database');
  /* the page is told that words are held, never what they say */
  const seen = await call('GET', '/marks', { user: 'Devjet' });
  assert.deepEqual(seen.json.words.map((w) => [w.zid, w.day, w.by, w.len]), [[C1, today, 'Shruti', WORDS.length]]);
  assert.ok(!JSON.stringify(seen.json).includes('demos'));
  /* pasting again for the same person and day replaces them */
  await call('POST', '/sent/words', { user: 'Mack', body: { zid: C1, day: today, text: 'A corrected paste of the message.' } });
  assert.equal(rows('sent_words').length, 1);
  assert.equal(rows('sent_words')[0].by, 'Mack');
  /* the job reads them, with its own proof and nothing else */
  assert.equal((await call('GET', '/learn/export', { user: 'Mack' })).status, 401);
  assert.equal((await call('GET', '/learn/export', { job: 'wrong' })).status, 401);
  const ex = await call('GET', '/learn/export?days=30', { job: JOB });
  assert.equal(ex.status, 200);
  assert.deepEqual(ex.json.words.map((w) => [w.zid, w.day, w.channel, w.by, w.text]), [[C1, today, 'WhatsApp', 'Mack', 'A corrected paste of the message.']]);
  assert.equal((await call('POST', '/learn/export', { job: JOB })).status, 404);
});

test('who may paste, what is refused, and the words leave with their mark', async () => {
  const { call, rows } = setup();
  await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${today}`, note: 'Email' } });
  for (const user of ['Devjet', 'Team', 'Deploy check']) assert.equal((await call('POST', '/sent/words', { user, body: { zid: C1, day: today, text: WORDS } })).status, 403, user);
  assert.equal((await call('POST', '/sent/words', { user: null, body: { zid: C1, day: today, text: WORDS } })).status, 401);
  const bad = async (body) => (await call('POST', '/sent/words', { body })).status;
  assert.equal(await bad({ zid: 'abc', day: today, text: WORDS }), 400);
  assert.equal(await bad({ zid: C1, day: shift(1), text: WORDS }), 400, 'a day that has not come');
  assert.equal(await bad({ zid: C1, day: shift(-9), text: WORDS }), 400, 'too far back');
  assert.equal(await bad({ zid: C1, day: '2026-02-31', text: WORDS }), 400);
  assert.equal(await bad({ zid: C1, day: today, text: ' ' }), 400);
  assert.equal(await bad({ zid: C1, day: today, text: 'x'.repeat(4001) }), 400);
  assert.equal(await bad({ zid: C1, day: today, text: { a: 1 } }), 400);
  assert.equal(rows('sent_words').length, 0);
  assert.equal(await bad({ zid: C1, day: today, text: WORDS }), 200);
  /* Undo on the mark takes the words too */
  await call('POST', '/marks/clear', { body: { kind: 'sent', ref: `${C1}|${today}` } });
  assert.equal(rows('sent_words').length, 0);
  /* and they can be removed on their own, leaving the mark */
  await call('POST', '/marks', { body: { kind: 'sent', ref: `${C2}|${today}`, note: 'LinkedIn' } });
  await call('POST', '/sent/words', { body: { zid: C2, day: today, text: WORDS } });
  assert.equal((await call('DELETE', `/sent/words?zid=${C2}&day=${today}`, { user: 'Devjet' })).status, 403);
  assert.equal((await call('DELETE', `/sent/words?zid=${C2}&day=${today}`)).status, 200);
  assert.equal(rows('sent_words').length, 0);
  assert.equal(rows('marks').length, 1);
  /* clearing another kind of mark never touches words */
  await call('POST', '/sent/words', { body: { zid: C2, day: today, text: WORDS } });
  await call('POST', '/marks', { body: { kind: 'noacct_dismiss', ref: C2 } });
  await call('POST', '/marks/clear', { body: { kind: 'noacct_dismiss', ref: C2 } });
  assert.equal(rows('sent_words').length, 1);
});

test('the job also reads the edits saved on the dashboard, never a discard', async () => {
  const { call } = setup();
  await call('POST', '/drafts', { body: { zid: C1, text: 'An edited message, saved for everyone.', base_at: '2026-12-17T10:45:00.000Z' } });
  await call('DELETE', `/drafts?zid=${C1}`);
  const ex = await call('GET', '/learn/export', { job: JOB });
  assert.deepEqual(ex.json.edits.map((e) => [e.zid, e.text, e.by, e.how]), [[C1, 'An edited message, saved for everyone.', 'Shruti', 'hand']]);
  assert.deepEqual(ex.json.switches, []);
});

test('switches: a rule or one person’s notes by a login that may change Zoho, everything only by a manager', async () => {
  const { call, rows } = setup();
  const key = 's:Mack@Email:greet:name';
  const off = await call('POST', '/learn/switch', { body: { key, off: true } });
  assert.equal(off.status, 200); assert.equal(off.json.by, 'Shruti');
  assert.equal((await call('POST', '/learn/switch', { body: { key, off: true } })).json.repeated, true);
  assert.equal((await call('POST', '/learn/switch', { user: 'Devjet', body: { key, off: false } })).status, 403);
  assert.equal((await call('POST', '/learn/switch', { user: 'Team', body: { key, off: false } })).status, 403);
  assert.equal((await call('POST', '/learn/switch', { body: { key: 'all', off: true } })).status, 403, 'everything needs a manager');
  assert.equal((await call('POST', '/learn/switch', { user: 'Mack', body: { key: 'all', off: true } })).status, 200);
  for (const k of ['c:client.follow_up:no_call_ask', `p:${C1}`]) assert.equal((await call('POST', '/learn/switch', { body: { key: k, off: true } })).status, 200, k);
  for (const k of ['', 'everything', 's:Mack:shorter', 'c:client:no_call_ask', 'p:12', "s:Mack@Email:x'; DROP TABLE marks;--", 'c:client.follow_up:' + 'a'.repeat(120)]) assert.equal((await call('POST', '/learn/switch', { body: { key: k, off: true } })).status, 400, k);
  assert.equal((await call('POST', '/learn/switch', { body: { key, off: 'yes' } })).status, 400);
  assert.equal((await call('POST', '/learn/switch', { body: { key: `p:${C2}`, off: false } })).json.repeated, true, 'switching on what was never off changes nothing');
  const list = await call('GET', '/learn/switches', { user: 'Devjet' });
  assert.equal(list.status, 200);
  assert.equal(list.json.can_switch, false); assert.equal(list.json.can_switch_all, false);
  assert.deepEqual(list.json.switches.map((s) => [s.key, s.off]).sort(), [['all', true], ['c:client.follow_up:no_call_ask', true], [`p:${C1}`, true], [key, true]].sort());
  const mine = await call('GET', '/learn/switches', { user: 'Mack' });
  assert.equal(mine.json.can_switch, true); assert.equal(mine.json.can_switch_all, true);
  await call('POST', '/learn/switch', { body: { key, off: false } });
  assert.deepEqual(rows('learn_log').map((r) => [r.key, r.what, r.by]).slice(0, 2), [[key, 'off', 'Shruti'], ['all', 'off', 'Mack']]);
  assert.equal(rows('learn_log').at(-1).what, 'on');
  const ex = await call('GET', '/learn/export', { job: JOB });
  assert.equal(ex.json.switches.find((s) => s.key === key).off, false);
  assert.equal(ex.json.switches.find((s) => s.key === 'all').off, true);
});

test('a login with part of the data, or a demo login, reaches none of it', async () => {
  const { call, env } = setup();
  seedLogins(env.DB.sqlite, { Ada: ['zoho'], Dana: [] });
  const id = (name) => Number(env.DB.sqlite.prepare('SELECT id FROM users WHERE name = ?').get(name).id);
  env.DB.sqlite.prepare('UPDATE users SET tabs = ? WHERE name = ?').run(JSON.stringify(['myday', 'acct']), 'Ada');
  env.DB.sqlite.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?, ?, ?, ?)').run(id('Ada'), JSON.stringify(['accounting']), '2026-12-01T12:00:00.000Z', 'Test');
  env.DB.sqlite.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?, ?, ?, ?)').run(id('Dana'), JSON.stringify(['demo']), '2026-12-01T12:00:00.000Z', 'Test');
  for (const user of ['Ada', 'Dana']) {
    assert.equal((await call('GET', '/learn/switches', { user })).status, 403, user);
    assert.equal((await call('POST', '/learn/switch', { user, body: { key: 'c:client.reply:no_call_ask', off: true } })).status, 403, user);
    assert.equal((await call('POST', '/sent/words', { user, body: { zid: C1, day: today, text: WORDS } })).status, 403, user);
    assert.equal((await call('GET', '/learn/export', { user })).status, 401, user);
  }
});

test('the job is told which messages were marked sent and which meetings did not take place, and no other mark', async () => {
  const { call } = setup();
  await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${today}`, note: 'LinkedIn' } });
  await call('POST', '/marks', { body: { kind: 'meeting_void', ref: `${C2}|${shift(-3)}` } });
  await call('POST', '/marks', { body: { kind: 'noacct_dismiss', ref: C2 } });
  const ex = await call('GET', '/learn/export', { job: JOB });
  assert.deepEqual(ex.json.marks.map((m) => [m.kind, m.ref, m.by, m.note]).sort(), [['meeting_void', `${C2}|${shift(-3)}`, 'Shruti', ''], ['sent', `${C1}|${today}`, 'Shruti', 'LinkedIn']]);
  await call('POST', '/marks/clear', { body: { kind: 'sent', ref: `${C1}|${today}` } });
  assert.deepEqual((await call('GET', '/learn/export', { job: JOB })).json.marks.map((m) => m.kind), ['meeting_void']);
});

test('the job is told which messages need no answer, and what was written on the spot and as what', async () => {
  const { call, env } = setup();
  await call('POST', '/marks', { body: { kind: 'missed_skip', ref: `reply:z:${C1}:${today}` } });
  await call('POST', '/marks', { body: { kind: 'missed_skip', ref: `met:z:${C2}:${shift(-4)}` } });
  const marks = (await call('GET', '/learn/export', { job: JOB })).json.marks;
  assert.deepEqual(marks.map((m) => [m.kind, m.ref]), [['missed_skip', `reply:z:${C1}:${today}`]], 'only the ones about a message of theirs');
  /* the backend writes this row when a message is written there (tests/ask-worker.test.mjs) */
  const log = (zid, how, ask, text) => env.DB.sqlite.prepare('INSERT INTO draft_log (zid, text, by, at, how, ask) VALUES (?, ?, ?, ?, ?, ?)').run(zid, text, 'Shruti', new Date().toISOString(), how, ask);
  log(C1, 'written', 'LinkedIn from Mack', 'Dana, how did the pilot go?');
  log(C2, 'written', 'Fax from Mack', 'A row nothing here could have written');
  log(C2, 'claude', 'Email from Mack: shorter', 'An edit, not a message written here');
  const ex = (await call('GET', '/learn/export', { job: JOB })).json;
  assert.deepEqual(ex.written.map((w) => [w.zid, w.text, w.by, w.channel, w.from]), [[C1, 'Dana, how did the pilot go?', 'Shruti', 'LinkedIn', 'Mack'], [C2, 'A row nothing here could have written', 'Shruti', '', '']]);
  assert.deepEqual(ex.edits.map((e) => e.how), ['claude'], 'and it is never counted as an edit');
});
