/* What the suggested messages learn from (Hemang, Dec 17, 2026).

   Three things live here, and the daily drafts job (scripts/fn_drafts.mjs) reads all three through GET /learn/export
   with its own proof (backend/logins.js isJob), together with the marks that change what a draft may say: a message
   marked as sent, and a meeting the team says did or did not take place (backend/marks.js):

   1. What a teammate pasted when they marked a message sent. "I sent it" (backend/marks.js) holds who, the day and
      the channel. Since Dec 17, 2026 the teammate may also paste the words, so the next draft is compared with what
      was really sent. The words are for learning only: they are encrypted with AES-256-GCM under a key worked out
      one way from this backend's root, so the database holds nothing readable, and no route gives them back to a
      signed-in login. The page is told only that words are held, how long they are and who gave them. They belong to
      their mark: taking the mark away takes them away. Never written to Zoho.
   2. The edits teammates saved on the dashboard, and the messages they had written there on the spot (the drafts and
      draft_log tables, written by worker.js). The daily run leaves such a message standing while nothing has happened
      since, and compares what was sent with it.
   3. The switches: a learned rule, the notes on one person, or everything ("all"), switched off.

   Who: pasting and removing words, and switching one rule or one person's notes, need a named login allowed to change
   Zoho with all the data, as the marks do. The switch for everything needs a login that manages logins. Never the
   shared login, a look-only login, a login with part of the data or the deploy check. */
import { rootKey } from './logins.js';
import { readAsWritten } from './write.js';

const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
const dec = new TextDecoder();
const TZ = 'America/Chicago';
export const LEARN = { min: 2, max: 4000, perDay: 80, back: 7, exportDays: 90, keyMax: 90 };
/* all | one person's notes | one teammate's voice on one channel | one kind of situation */
const KEY_RE = /^(?:all|p:\d{6,24}|s:[A-Za-z][A-Za-z .'-]{0,23}@[A-Za-z][A-Za-z ]{1,19}:[a-z_]+(?::[a-z_]+)?|c:[a-z_]{2,20}\.[a-z_]{2,20}:[a-z_]+(?::[a-z_]+)?)$/;
const ZID_RE = /^\d{6,24}$/;

export class LearnRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const ctDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const realDay = (s) => { const d = new Date(s + 'T12:00:00Z'); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };

/* ---------- the store key and the envelope: "w1.<iv>.<ciphertext>" ---------- */
let memo = null;
async function storeKey(env) {
  if (memo && memo.root === env.DATA_ROOT) return memo.key;
  const key = await crypto.subtle.importKey('raw', await rootKey(env, 'cc-sent-words-v1'), 'AES-GCM', false, ['encrypt', 'decrypt']);
  memo = { root: env.DATA_ROOT, key };
  return key;
}
const toB64 = (bytes) => { const u = new Uint8Array(bytes); let out = ''; for (let i = 0; i < u.length; i += 32768) out += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(out); };
const fromB64 = (s) => Uint8Array.from(atob(str(s)), (c) => c.charCodeAt(0));
async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await storeKey(env), enc.encode(text));
  return `w1.${toB64(iv)}.${toB64(ct)}`;
}
async function open(env, sealed) {
  const [v, iv, ct] = str(sealed).split('.');
  if (v !== 'w1' || !iv || !ct) throw new Error('unreadable');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await storeKey(env), fromB64(ct)));
}

/* ---------- the words of a message marked sent ---------- */
const allowed = (may) => { if (!may) throw new LearnRefused(403, 'forbidden', 'This login can look, and cannot add to what the drafts learn from.'); };
const refOf = (body, now) => {
  const zid = str(body && body.zid); const day = str(body && body.day);
  if (!ZID_RE.test(zid)) throw new LearnRefused(400, 'bad', 'The message is not tied to a contact.');
  if (!realDay(day) || day > ctDay(now)) throw new LearnRefused(400, 'bad', 'Only a day that has come can be used.');
  return { zid, day };
};

export async function saveWords(env, now, who, may, body) {
  allowed(may);
  const { zid, day } = refOf(body, now);
  if (day < ctDay(new Date(now.getTime() - LEARN.back * 86400000))) throw new LearnRefused(400, 'bad', `That day is more than ${LEARN.back} days back.`);
  if (body.text != null && typeof body.text !== 'string') throw new LearnRefused(400, 'bad', 'The message could not be read.');
  const text = str(body.text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim();
  if (text.length < LEARN.min) throw new LearnRefused(400, 'bad', 'There is nothing to keep.');
  if (text.length > LEARN.max) throw new LearnRefused(400, 'bad', `Keep it under ${LEARN.max.toLocaleString('en-US')} characters: paste the message, not the whole thread.`);
  /* the words belong to a mark: the day this person was marked as written to */
  const mark = await env.DB.prepare("SELECT note FROM marks WHERE kind = 'sent' AND ref = ?1").bind(`${zid}|${day}`).first();
  if (!mark) throw new LearnRefused(409, 'no_mark', 'Mark the message as sent first, then add what you sent.');
  const at = now.toISOString();
  const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM sent_words WHERE by = ?1 AND substr(at, 1, 10) = ?2').bind(who.name, at.slice(0, 10)).first();
  if (today && Number(today.n) >= LEARN.perDay) throw new LearnRefused(429, 'limit', 'That is a lot for one day. Try again tomorrow, or ask Hemang.');
  await env.DB.prepare('INSERT INTO sent_words (zid, day, channel, by, at, len, sealed) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(zid, day) DO UPDATE SET channel = excluded.channel, by = excluded.by, at = excluded.at, len = excluded.len, sealed = excluded.sealed')
    .bind(zid, day, str(mark.note) || null, who.name, at, text.length, await seal(env, text)).run();
  return { ok: true, words: { zid, day, by: who.name, at, len: text.length } };
}

export async function dropWords(env, now, who, may, body) {
  allowed(may);
  const { zid, day } = refOf(body, now);
  await env.DB.prepare('DELETE FROM sent_words WHERE zid = ?1 AND day = ?2').bind(zid, day).run();
  return { ok: true, zid, day };
}
/* Taking a sent mark away takes its words with it (called by worker.js after the mark is cleared). */
export async function forgetWords(env, ref) {
  const cut = str(ref).indexOf('|');
  if (cut < 1) return;
  await env.DB.prepare('DELETE FROM sent_words WHERE zid = ?1 AND day = ?2').bind(str(ref).slice(0, cut), str(ref).slice(cut + 1)).run();
}
/* What the page is told: that words are held, never the words. */
export async function listWords(env) {
  const from = ctDay(new Date(Date.now() - 120 * 86400000));
  const rows = await env.DB.prepare('SELECT zid, day, by, at, len FROM sent_words WHERE day >= ?1 ORDER BY at DESC LIMIT 2000').bind(from).all();
  return (rows.results || []).map((r) => ({ zid: str(r.zid), day: str(r.day), by: str(r.by), at: str(r.at), len: Number(r.len) || 0 }));
}

/* ---------- switches ---------- */
export async function listSwitches(env) {
  const rows = await env.DB.prepare('SELECT key, off, by, at FROM learn_switch ORDER BY at DESC LIMIT 500').all();
  return (rows.results || []).map((r) => ({ key: str(r.key), off: Number(r.off) === 1, by: str(r.by), at: str(r.at) }));
}
export async function setSwitch(env, now, who, may, body) {
  const key = str(body && body.key);
  if (key.length > LEARN.keyMax || !KEY_RE.test(key)) throw new LearnRefused(400, 'bad', 'That is not something that can be switched.');
  if (typeof (body && body.off) !== 'boolean') throw new LearnRefused(400, 'bad', 'Say whether it is switched off or on.');
  if (key === 'all' ? !(who && who.perms && who.perms.has('manage')) : !may) throw new LearnRefused(403, 'forbidden', key === 'all' ? 'Only a login that manages logins can switch all of it off or on.' : 'This login can look, and cannot switch what the drafts learned.');
  const at = now.toISOString();
  const had = await env.DB.prepare('SELECT off FROM learn_switch WHERE key = ?1').bind(key).first();
  if (had ? (Number(had.off) === 1) === body.off : body.off === false) return { ok: true, repeated: true, key, off: body.off };
  await env.DB.batch([
    env.DB.prepare('INSERT INTO learn_switch (key, off, by, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key) DO UPDATE SET off = excluded.off, by = excluded.by, at = excluded.at').bind(key, body.off ? 1 : 0, who.name, at),
    env.DB.prepare('INSERT INTO learn_log (key, what, by, at) VALUES (?1, ?2, ?3, ?4)').bind(key, body.off ? 'off' : 'on', who.name, at),
  ]);
  return { ok: true, key, off: body.off, by: who.name, at };
}

/* ---------- what the daily job reads ---------- */
export async function exportLearn(env, now, days) {
  const n = Math.min(LEARN.exportDays, Math.max(1, Number(days) || 45));
  const sinceIso = new Date(now.getTime() - n * 86400000).toISOString();
  const w = await env.DB.prepare('SELECT zid, day, channel, by, at, sealed FROM sent_words WHERE at >= ?1 ORDER BY at ASC LIMIT 5000').bind(sinceIso).all();
  const words = [];
  for (const r of w.results || []) {
    try { words.push({ zid: str(r.zid), day: str(r.day), channel: str(r.channel), by: str(r.by), at: str(r.at), text: await open(env, r.sealed) }); } catch (err) { /* one that cannot be read is left out */ }
  }
  const e = await env.DB.prepare("SELECT zid, text, by, at, how FROM draft_log WHERE at >= ?1 AND how IN ('hand', 'claude') AND text <> '' ORDER BY at ASC LIMIT 5000").bind(sinceIso).all();
  const edits = (e.results || []).map((r) => ({ zid: str(r.zid), text: str(r.text), by: str(r.by), at: str(r.at), how: str(r.how) }));
  const g = await env.DB.prepare("SELECT zid, text, by, at, ask FROM draft_log WHERE at >= ?1 AND how = 'written' AND text <> '' ORDER BY at ASC LIMIT 5000").bind(sinceIso).all();
  const written = (g.results || []).map((r) => ({ zid: str(r.zid), text: str(r.text), by: str(r.by), at: str(r.at), ...readAsWritten(r.ask) }));
  /* ids, days, a channel and a teammate's name; a sent mark or a message that needs no answer for the days asked for, a
     meeting mark for as long as it stands */
  const m = await env.DB.prepare("SELECT kind, ref, by, at, note FROM marks WHERE kind IN ('meeting_void', 'meeting_held') OR (kind = 'sent' AND at >= ?1) OR (kind = 'missed_skip' AND ref LIKE 'reply:z:%' AND at >= ?1) ORDER BY at ASC LIMIT 5000").bind(sinceIso).all();
  const marks = (m.results || []).map((r) => ({ kind: str(r.kind), ref: str(r.ref), by: str(r.by), at: str(r.at), note: r.kind === 'sent' ? str(r.note) : '' }));
  return { ok: true, now: now.toISOString(), days: n, words, edits, written, marks, switches: await listSwitches(env) };
}
