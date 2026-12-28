/* Marks (backend/marks.js through backend/worker.js) against a fake database. Synthetic records only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../backend/worker.js';
import { fakeD1 } from './helpers/fake-d1.mjs';
import { authFor, loginEnv, seedLogins } from './helpers/logins.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TEAM_AUTH = authFor('Team');
const ORIGIN = 'https://dash.example';
const C1 = '5000000000000000001';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const shift = (n) => { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const setup = () => {
  const env = { DB: fakeD1(join(HERE, '..', 'backend', 'schema.sql')), ASK_ORIGINS: ORIGIN, ...loginEnv() };
  seedLogins(env.DB.sqlite, { Mack: ['zoho'], Shruti: ['zoho'], Hemang: ['zoho'], Himanshu: ['zoho'], Devjet: [], Team: [] });
  const call = async (method, path, { user = 'Shruti', body } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN };
    if (user) { headers['x-cc-user'] = user; headers['x-cc-auth'] = user === 'Team' ? TEAM_AUTH : authFor(user); }
    const res = await worker.fetch(new Request('https://ask.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const rows = (table) => env.DB.sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  return { call, rows, env };
};

test('a named login marks a meeting as not having happened, everyone reads it, and a repeat changes nothing', async () => {
  const { call, rows } = setup();
  const ref = `${C1}|${shift(-1)}`;
  const a = await call('POST', '/marks', { body: { kind: 'meeting_void', ref, note: 'Did not join, call 214-555-0100 or a@b.test' } });
  assert.equal(a.status, 200);
  assert.equal(a.json.mark.by, 'Shruti');
  assert.ok(!/555|@/.test(a.json.mark.note), 'a phone number or address never stays in the note');
  const again = await call('POST', '/marks', { user: 'Hemang', body: { kind: 'meeting_void', ref } });
  assert.equal(again.json.repeated, true);
  assert.equal(again.json.mark.by, 'Shruti');
  assert.equal(rows('marks').length, 1);
  assert.equal(rows('mark_log').length, 1);
  const seen = await call('GET', '/marks', { user: 'Devjet' });
  assert.equal(seen.status, 200);
  assert.equal(seen.json.can_mark, false);
  assert.deepEqual(seen.json.marks.map((m) => [m.kind, m.ref, m.by]), [['meeting_void', ref, 'Shruti']]);
  assert.equal((await call('GET', '/marks')).json.can_mark, true);
});

test('did happen and did not happen replace each other on the same day, and clearing is logged', async () => {
  const { call, rows } = setup();
  const ref = `${C1}|${today}`;
  await call('POST', '/marks', { body: { kind: 'meeting_void', ref } });
  await call('POST', '/marks', { user: 'Mack', body: { kind: 'meeting_held', ref } });
  assert.deepEqual(rows('marks').map((r) => [r.kind, r.by]), [['meeting_held', 'Mack']]);
  const c = await call('POST', '/marks/clear', { user: 'Hemang', body: { kind: 'meeting_held', ref } });
  assert.equal(c.status, 200);
  assert.equal(rows('marks').length, 0);
  assert.deepEqual(rows('mark_log').map((r) => [r.kind, r.what, r.by]), [['meeting_void', 'set', 'Shruti'], ['meeting_void', 'clear', 'Mack'], ['meeting_held', 'set', 'Mack'], ['meeting_held', 'clear', 'Hemang']]);
  assert.equal((await call('POST', '/marks/clear', { body: { kind: 'meeting_held', ref } })).json.repeated, true);
});

test('a look-only login, the shared login and a signed-out request cannot mark', async () => {
  const { call, rows } = setup();
  const body = { kind: 'noacct_dismiss', ref: C1 };
  assert.equal((await call('POST', '/marks', { user: 'Devjet', body })).status, 403);
  assert.equal((await call('POST', '/marks', { user: 'Team', body })).status, 403);
  assert.equal((await call('POST', '/marks/clear', { user: 'Devjet', body })).status, 403);
  assert.equal((await call('POST', '/marks', { user: null, body })).status, 401);
  assert.equal((await call('GET', '/marks', { user: null })).status, 401);
  assert.equal(rows('marks').length, 0);
  assert.equal((await call('POST', '/marks', { body })).status, 200);
  assert.equal(rows('marks').length, 1);
});

test('a mark needs a known kind, a record id, and for a meeting a real day that has come', async () => {
  const { call, rows } = setup();
  for (const body of [
    { kind: 'delete_everything', ref: C1 }, { kind: 'noacct_dismiss', ref: 'Ann Reply' }, { kind: 'noacct_dismiss', ref: `${C1}|${today}` },
    { kind: 'meeting_void', ref: C1 }, { kind: 'meeting_void', ref: `${C1}|2026-02-31` }, { kind: 'meeting_void', ref: `${C1}|${shift(2)}` }, { kind: '__proto__', ref: C1 }, {},
  ]) assert.equal((await call('POST', '/marks', { body })).status, 400, JSON.stringify(body));
  assert.equal(rows('marks').length, 0);
});

test('a sent mark holds who, the day and the channel, only for the last week, and never free text', async () => {
  const { call, rows } = setup();
  const ref = `${C1}|${shift(-1)}`;
  const a = await call('POST', '/marks', { body: { kind: 'sent', ref, note: 'linkedin' } });
  assert.equal(a.status, 200);
  assert.deepEqual([a.json.mark.by, a.json.mark.note], ['Shruti', 'LinkedIn']);
  assert.equal((await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${today}`, note: 'Told him about pricing, 214-555-0100' } })).status, 400, 'anything but a channel is refused');
  assert.equal((await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${today}` } })).status, 400, 'a channel is required');
  assert.equal((await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${shift(-8)}`, note: 'Email' } })).status, 400, 'too far back');
  assert.equal((await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${shift(1)}`, note: 'Email' } })).status, 400, 'not a day ahead');
  assert.equal((await call('POST', '/marks', { body: { kind: 'sent', ref: `${C1}|${shift(-7)}`, note: 'Call' } })).status, 200, 'seven days back is the edge');
  assert.equal((await call('POST', '/marks', { user: 'Team', body: { kind: 'sent', ref: `${C1}|${today}`, note: 'Email' } })).status, 403);
  assert.equal((await call('POST', '/marks', { user: 'Devjet', body: { kind: 'sent', ref: `${C1}|${today}`, note: 'Email' } })).status, 403);
  const seen = await call('GET', '/marks', { user: 'Devjet' });
  assert.deepEqual(seen.json.marks.filter((m) => m.kind === 'sent').map((m) => m.note).sort(), ['Call', 'LinkedIn']);
  assert.ok(seen.json.channels.includes('WhatsApp'));
  assert.equal(seen.json.sent_back, 7);
  /* a sent mark leaves the meeting marks on the same day alone, and undo is a logged clear */
  await call('POST', '/marks', { body: { kind: 'meeting_void', ref } });
  assert.equal(rows('marks').filter((r) => r.ref === ref).length, 2);
  assert.equal((await call('POST', '/marks/clear', { user: 'Mack', body: { kind: 'sent', ref } })).status, 200);
  assert.deepEqual(rows('marks').filter((r) => r.ref === ref).map((r) => r.kind), ['meeting_void']);
  assert.ok(rows('mark_log').some((r) => r.kind === 'sent' && r.what === 'clear' && r.by === 'Mack'));
});

test('sent marks older than the reading window are not listed, other marks always are', async () => {
  const { call, env } = setup();
  env.DB.sqlite.prepare('INSERT INTO marks (kind, ref, by, at, note) VALUES (?, ?, ?, ?, ?)').run('sent', `${C1}|${shift(-200)}`, 'Shruti', new Date().toISOString(), 'Email');
  env.DB.sqlite.prepare('INSERT INTO marks (kind, ref, by, at, note) VALUES (?, ?, ?, ?, ?)').run('meeting_void', `${C1}|${shift(-200)}`, 'Shruti', new Date().toISOString(), null);
  env.DB.sqlite.prepare('INSERT INTO marks (kind, ref, by, at, note) VALUES (?, ?, ?, ?, ?)').run('sent', `${C1}|${shift(-30)}`, 'Shruti', new Date().toISOString(), 'Email');
  const seen = await call('GET', '/marks');
  assert.deepEqual(seen.json.marks.map((m) => [m.kind, m.ref]).sort(), [['meeting_void', `${C1}|${shift(-200)}`], ['sent', `${C1}|${shift(-30)}`]]);
});

test('a Possibly missed flag can be marked not needed: one flag, for everyone, and only by a named login', async () => {
  const { call } = setup();
  const ref = `ask:z:${C1}:ab12cd34ef`;
  const set = await call('POST', '/marks', { body: { kind: 'missed_skip', ref } });
  assert.equal(set.status, 200);
  const other = await call('POST', '/marks', { body: { kind: 'missed_skip', ref: `met:p:01ABCDEF:2026-12-01` } });
  assert.equal(other.status, 200);
  const list = await call('GET', '/marks', { user: 'Mack' });
  assert.deepEqual(list.json.marks.filter((m) => m.kind === 'missed_skip').map((m) => m.ref).sort(), [ref, 'met:p:01ABCDEF:2026-12-01'].sort());
  assert.equal(list.json.marks.find((m) => m.ref === ref).by, 'Shruti');
  for (const bad of ['ask:', 'nope:z:1:2', 'ask:z:<script>', 'ask:' + 'x'.repeat(120)]) {
    const r = await call('POST', '/marks', { body: { kind: 'missed_skip', ref: bad } });
    assert.equal(r.status, 400, bad);
  }
  const team = await call('POST', '/marks', { user: 'Team', body: { kind: 'missed_skip', ref } });
  assert.equal(team.status, 403);
});

test('a Priority can be marked right as it is, up to a day that has come, by a login that may change Zoho', async () => {
  const { call, rows } = setup(); const ref = `${C1}|${shift(-3)}|9`;
  const a = await call('POST', '/marks', { body: { kind: 'prio_ok', ref } }); assert.equal(a.status, 200); assert.equal(a.json.mark.by, 'Shruti');
  assert.equal((await call('POST', '/marks', { user: 'Mack', body: { kind: 'prio_ok', ref } })).json.repeated, true);
  for (const bad of [C1, `${C1}|9`, `${C1}|${shift(-3)}`, `${C1}|${shift(-3)}|11`, `${C1}|${shift(-3)}|99`, `${C1}|${shift(2)}|9`, `${C1}|2026-02-31|9`]) assert.equal((await call('POST', '/marks', { body: { kind: 'prio_ok', ref: bad } })).status, 400, bad);
  assert.equal((await call('POST', '/marks', { user: 'Devjet', body: { kind: 'prio_ok', ref } })).status, 403);
  assert.deepEqual((await call('GET', '/marks', { user: 'Devjet' })).json.marks.map((m) => [m.kind, m.ref]), [['prio_ok', ref]], 'everyone signed in sees it');
  assert.equal((await call('POST', '/marks/clear', { user: 'Mack', body: { kind: 'prio_ok', ref } })).status, 200);
  assert.equal(rows('marks').length, 0);
});

/* ---------- wishes (Dec 24, 2026) ---------- */
test('a wish that was sent is ticked once for everyone, by person, occasion and year, with a channel only when one is known', async () => {
  const { call, rows } = setup(); const ref = `${C1}|christmas-2026`;
  const a = await call('POST', '/marks', { body: { kind: 'wish_sent', ref, note: 'WhatsApp' } }); assert.equal(a.status, 200); assert.equal(a.json.mark.note, 'WhatsApp');
  assert.equal((await call('POST', '/marks', { user: 'Mack', body: { kind: 'wish_sent', ref } })).json.repeated, true); assert.equal((await call('POST', '/marks', { body: { kind: 'wish_sent', ref: `${C1}|new_year-2027` } })).json.mark.note, null);
  assert.equal((await call('POST', '/marks', { body: { kind: 'wish_sent', ref: `${C1}|diwali-2026`, note: 'Pigeon' } })).status, 400);
  for (const bad of [`${C1}|christmas`, `${C1}|christmas-26`, 'x|christmas-2026', `${C1}|Christmas Day-2026`]) assert.equal((await call('POST', '/marks', { body: { kind: 'wish_sent', ref: bad } })).status, 400, bad);
  assert.deepEqual((await call('GET', '/marks', { user: 'Devjet' })).json.marks.map((m) => m.ref).sort(), [ref, `${C1}|new_year-2027`]); assert.equal((await call('POST', '/marks', { user: 'Devjet', body: { kind: 'wish_sent', ref } })).status, 403);
  assert.equal((await call('POST', '/marks/clear', { body: { kind: 'wish_sent', ref } })).status, 200); assert.equal(rows('marks').length, 1); assert.equal(rows('mark_log').length, 3);
});

test('someone is on an occasion’s list or left out of it, never both', async () => {
  const { call } = setup(); const ref = `${C1}|diwali`; await call('POST', '/marks', { body: { kind: 'wish_on', ref } }); await call('POST', '/marks', { body: { kind: 'wish_off', ref } });
  assert.deepEqual((await call('GET', '/marks')).json.marks.map((m) => m.kind), ['wish_off']);
});

test('wishes have a limit and a list of their own, so hundreds of them never crowd out or use up the other marks', async () => {
  const { call, env } = setup(); const log = env.DB.sqlite.prepare("INSERT INTO mark_log (kind, ref, by, at, what, note) VALUES ('wish_sent', ?, 'Shruti', ?, 'set', NULL)"); const put = env.DB.sqlite.prepare("INSERT INTO marks (kind, ref, by, at, note) VALUES ('wish_sent', ?, 'Shruti', ?, NULL)");
  const at = new Date().toISOString(); for (let i = 0; i < 400; i += 1) { log.run(`${7000000000 + i}|christmas-2026`, at); put.run(`${7000000000 + i}|christmas-2026`, at); }
  put.run('7999999999|christmas-2025', new Date(Date.now() - 200 * 864e5).toISOString());
  assert.equal((await call('POST', '/marks', { body: { kind: 'noacct_dismiss', ref: C1 } })).status, 200, 'four hundred wishes today leave the other marks alone'); assert.equal((await call('POST', '/marks', { body: { kind: 'wish_sent', ref: `${C1}|christmas-2026` } })).status, 200);
  const list = (await call('GET', '/marks')).json.marks; assert.equal(list.length, 402); assert.ok(!list.some((m) => /christmas-2025/.test(m.ref)), 'last year’s are not read any more');
});

test('a login that marks things done ticks messages and wishes off, and nothing else', async () => {
  const { call, rows, env } = setup();
  seedLogins(env.DB.sqlite, { Tess: ['marks'] });
  const as = (method, path, body) => call(method, path, { user: 'Tess', body });
  const got = (await as('GET', '/marks')).json;
  assert.equal(got.can_mark, true);
  assert.deepEqual([...got.mark_kinds].sort(), ['missed_skip', 'sent', 'wish_off', 'wish_on', 'wish_sent']);
  const mine = [
    { kind: 'sent', ref: `${C1}|${today}`, note: 'LinkedIn' }, { kind: 'wish_sent', ref: `${C1}|new_year-2027`, note: 'WhatsApp' },
    { kind: 'wish_off', ref: `${C1}|holi` }, { kind: 'missed_skip', ref: `reply:z:${C1}:${today}` },
  ];
  for (const body of mine) assert.equal((await as('POST', '/marks', body)).status, 200, body.kind);
  assert.deepEqual([...new Set(rows('marks').map((r) => r.by))], ['Tess']);
  /* a mark that changes a count, or a list of records to fix, is not theirs to make or to take away */
  for (const body of [{ kind: 'meeting_void', ref: `${C1}|${today}` }, { kind: 'meeting_held', ref: `${C1}|${today}` }, { kind: 'noacct_dismiss', ref: C1 }, { kind: 'nz_dismiss', ref: '0123456789abcdef' }]) {
    const r = await as('POST', '/marks', body);
    assert.equal(r.status, 403, body.kind);
    assert.match(r.json.error, /messages and wishes/);
  }
  await call('POST', '/marks', { body: { kind: 'meeting_void', ref: `${C1}|${today}` } });
  assert.equal((await as('POST', '/marks/clear', { kind: 'meeting_void', ref: `${C1}|${today}` })).status, 403);
  assert.equal((await as('POST', '/marks/clear', { kind: 'wish_off', ref: `${C1}|holi` })).status, 200);
  assert.equal((await as('POST', '/sent/words', { zid: C1, day: today, text: 'What went out, word for word.' })).status, 200, 'the words that went with it');
  /* and it opens no way into Zoho, nor to the messages saved for everyone */
  assert.equal((await as('GET', '/changes')).json.can_change, false);
  assert.equal((await as('POST', '/changes', { kind: 'priority', id: C1, to: '1' })).status, 403);
  assert.equal((await as('POST', '/drafts', { zid: C1, message: 'Hello' })).status, 403);
  assert.equal((await call('GET', '/marks')).json.mark_kinds, null, 'whoever changes Zoho may mark anything');
});
