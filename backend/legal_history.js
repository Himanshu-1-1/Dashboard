/* The legal history (Hemang, Dec 11, 2026: "a backlog of everything that has previously been reviewed", a new version
   uploaded against the old one so we have the history of how a document changed, every incoming document reviewed
   automatically, and all of it visible to everyone with Legal review).

   What is kept: each document (a thread of versions) and each version's text and review. The document's name, who it
   is from, their company, the notes, the text and the review are encrypted together with AES-256-GCM under a key
   worked out one way from this backend's root (backend/logins.js rootKey), so the database holds nothing readable; the
   score and the counts of findings by severity stay readable for the list. Nothing is ever deleted: a document is
   archived and restored (Hemang: anyone with Legal review can archive). Every save, archive, restore and sign-off is
   logged with who did it.

   Who: a login allowed Legal review, never the shared login or the deploy check. The hourly ops job (scripts/
   ops_scan.mjs) stores the reviews it makes of incoming documents through POST /legal/auto with its own proof
   (backend/logins.js isJob); those wait for a person to sign them off. */
import { rootKey } from './logins.js';
import { canLegal, LEGAL, MODES } from './legal.js';

const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
const dec = new TextDecoder();
export const HISTORY = { reviewMin: 50, reviewMax: 150000, perDay: 60, list: 500, srcKey: /^[A-Za-z0-9:_.|-]{6,120}$/, band: 40 };
export const AUTO_BY = 'Auto review';

export class HistoryRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

/* ---------- the store key and the envelope ---------- */
let memo = null;
async function storeKey(env) {
  if (memo && memo.root === env.DATA_ROOT) return memo.key;
  const raw = await rootKey(env, 'cc-legal-store-v1');
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  memo = { root: env.DATA_ROOT, key };
  return key;
}
const toB64 = (bytes) => {
  const u = new Uint8Array(bytes); let out = '';
  for (let i = 0; i < u.length; i += 32768) out += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return btoa(out);
};
const fromB64 = (s) => Uint8Array.from(atob(str(s)), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
/* gzip, then AES-GCM: "g1.<iv>.<ciphertext>" */
export async function sealDoc(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const packed = await pipe(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await storeKey(env), packed);
  return `g1.${toB64(iv)}.${toB64(ct)}`;
}
export async function openDoc(env, sealed) {
  const [v, iv, ct] = str(sealed).split('.');
  if (v !== 'g1' || !iv || !ct) throw new HistoryRefused(500, 'store', 'A stored review could not be read.');
  const packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, await storeKey(env), fromB64(ct));
  return JSON.parse(dec.decode(await pipe(new Uint8Array(packed), new DecompressionStream('gzip'))));
}

/* ---------- what a save carries ---------- */
const field = (body, k, max) => {
  if (body[k] != null && typeof body[k] !== 'string') throw new HistoryRefused(400, 'bad', 'The review could not be read.');
  const s = str(body[k]).replace(/\s+/g, ' ').trim();
  if (s.length > max) throw new HistoryRefused(400, 'bad', `Keep “${k === 'from' ? 'sent by' : k}” under ${max} characters.`);
  return s;
};
const int = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
function cleanSave(body) {
  const text = str(body.text).replace(/\r\n?/g, '\n').trim();
  if (text.length < LEGAL.minText || text.length > LEGAL.maxText) throw new HistoryRefused(400, 'bad', 'The document text is missing or too long to keep.');
  const review = str(body.review).trim();
  if (review.length < HISTORY.reviewMin || review.length > HISTORY.reviewMax || !/<review>/i.test(review)) throw new HistoryRefused(400, 'bad', 'There is no finished review to keep.');
  if (body.mode != null && !MODES.includes(body.mode)) throw new HistoryRefused(400, 'bad', 'The review could not be read.');
  const c = body.counts && typeof body.counts === 'object' ? body.counts : {};
  return {
    name: field(body, 'name', LEGAL.name), from: field(body, 'from', LEGAL.from), org: field(body, 'org', LEGAL.org),
    notes: str(body.notes).trim().slice(0, LEGAL.notes), mode: body.mode === 'ours' ? 'ours' : 'theirs', text, review,
    score: int(body.score, 0, 100), band: field(body, 'band', HISTORY.band) || null,
    crit: int(c.critical, 0, 99) || 0, high: int(c.high, 0, 99) || 0, med: int(c.medium, 0, 99) || 0, low: int(c.low, 0, 99) || 0,
  };
}

const log = (env, nowIso, by, action, docId, n) => env.DB.prepare('INSERT INTO legal_log (at, by, action, doc_id, n) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, by, action, docId == null ? null : Number(docId), n == null ? null : Number(n));
const ctDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
/* The instant the Central-time day began (05:00 or 06:00 UTC), so a day's count starts at midnight Central. */
const ctDayStart = (now) => {
  const day = ctDay(now);
  for (const h of ['05', '06']) {
    const t = new Date(`${day}T${h}:00:00.000Z`);
    if (ctDay(t) === day && ctDay(new Date(t.getTime() - 3600000)) !== day) return t.toISOString();
  }
  return `${day}T06:00:00.000Z`;
};

async function insertVersion(env, now, by, source, docId, n, s) {
  const body = await sealDoc(env, { name: s.name, from: s.from, org: s.org, notes: s.notes, text: s.text, review: s.review });
  await env.DB.prepare('INSERT INTO legal_versions (doc_id, n, created_at, created_by, source, score, band, crit, high, med, low, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)')
    .bind(docId, n, now.toISOString(), by, source, s.score, s.band, s.crit, s.high, s.med, s.low, body).run();
}

/* ---------- routes ---------- */
const mustLegal = (env, who) => { if (!canLegal(env, who)) throw new HistoryRefused(403, 'forbidden', 'The legal history is for logins allowed Legal review.'); };
const docRow = async (env, r) => {
  let meta = {};
  try { meta = await openDoc(env, r.meta); } catch (err) { meta = {}; }
  return {
    id: Number(r.id), name: str(meta.name), from: str(meta.from), org: str(meta.org), mode: str(r.mode), source: str(r.source),
    created_at: str(r.created_at), created_by: str(r.created_by), updated_at: str(r.updated_at), received_at: r.received_at == null ? null : str(r.received_at),
    latest: Number(r.latest), versions: Number(r.versions || r.latest),
    score: r.score == null ? null : Number(r.score), band: r.band == null ? null : str(r.band),
    counts: { critical: Number(r.crit || 0), high: Number(r.high || 0), medium: Number(r.med || 0), low: Number(r.low || 0) },
    reviewed_at: r.reviewed_at == null ? null : str(r.reviewed_at), reviewed_by: r.reviewed_by == null ? null : str(r.reviewed_by),
    archived_at: r.archived_at == null ? null : str(r.archived_at), archived_by: r.archived_by == null ? null : str(r.archived_by),
  };
};

export async function listHistory(env, now, who) {
  mustLegal(env, who);
  const rows = await env.DB.prepare(`SELECT d.*, v.score, v.band, v.crit, v.high, v.med, v.low,
      (SELECT COUNT(*) FROM legal_versions x WHERE x.doc_id = d.id) AS versions
    FROM legal_docs d LEFT JOIN legal_versions v ON v.doc_id = d.id AND v.n = d.latest
    ORDER BY d.updated_at DESC LIMIT ${HISTORY.list}`).all();
  return { ok: true, docs: await Promise.all((rows.results || []).map((r) => docRow(env, r))), now: now.toISOString() };
}

export async function readDoc(env, now, who, id) {
  mustLegal(env, who);
  const docId = int(id, 1, 1e9);
  if (!docId) throw new HistoryRefused(400, 'bad', 'That document could not be read.');
  const d = await env.DB.prepare(`SELECT d.*, v.score, v.band, v.crit, v.high, v.med, v.low FROM legal_docs d LEFT JOIN legal_versions v ON v.doc_id = d.id AND v.n = d.latest WHERE d.id = ?1`).bind(docId).first();
  if (!d) throw new HistoryRefused(404, 'gone', 'That document is not in the history.');
  const vs = await env.DB.prepare('SELECT n, created_at, created_by, source, score, band, crit, high, med, low, body FROM legal_versions WHERE doc_id = ?1 ORDER BY n ASC').bind(docId).all();
  const versions = [];
  for (const v of vs.results || []) {
    let b = {};
    try { b = await openDoc(env, v.body); } catch (err) { b = { review: '', text: '' }; }
    versions.push({ n: Number(v.n), created_at: str(v.created_at), created_by: str(v.created_by), source: str(v.source), score: v.score == null ? null : Number(v.score), band: v.band == null ? null : str(v.band),
      counts: { critical: Number(v.crit || 0), high: Number(v.high || 0), medium: Number(v.med || 0), low: Number(v.low || 0) },
      name: str(b.name), from: str(b.from), org: str(b.org), notes: str(b.notes), text: str(b.text), review: str(b.review) });
  }
  return { ok: true, doc: await docRow(env, { ...d, versions: versions.length }), versions };
}

export async function saveReview(env, now, who, body) {
  mustLegal(env, who);
  const s = cleanSave(body || {});
  const nowIso = now.toISOString();
  const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM legal_log WHERE by = ?1 AND action IN ('saved', 'version') AND at >= ?2").bind(who.name, ctDayStart(now)).first();
  if (Number((used && used.n) || 0) >= HISTORY.perDay) throw new HistoryRefused(429, 'day', 'That is the most reviews one person can keep in a day.');
  const meta = await sealDoc(env, { name: s.name, from: s.from, org: s.org });
  if (body.doc_id != null && body.doc_id !== '') {
    const docId = int(body.doc_id, 1, 1e9);
    const d = docId ? await env.DB.prepare('SELECT id, latest, archived_at FROM legal_docs WHERE id = ?1').bind(docId).first() : null;
    if (!d) throw new HistoryRefused(404, 'gone', 'That document is not in the history any more.');
    if (d.archived_at) throw new HistoryRefused(409, 'archived', 'That document is archived. Restore it before adding a version.');
    const n = Number(d.latest) + 1;
    await insertVersion(env, now, who.name, 'manual', docId, n, s);
    /* A person who ran the review has looked at it. */
    await env.DB.batch([
      env.DB.prepare('UPDATE legal_docs SET latest = ?2, updated_at = ?3, meta = ?4, mode = ?5, reviewed_at = ?3, reviewed_by = ?6 WHERE id = ?1').bind(docId, n, nowIso, meta, s.mode, who.name),
      log(env, nowIso, who.name, 'version', docId, n),
    ]);
    return { ok: true, doc_id: docId, n };
  }
  const ins = await env.DB.prepare('INSERT INTO legal_docs (created_at, created_by, source, src_key, mode, meta, latest, updated_at, received_at, reviewed_at, reviewed_by) VALUES (?1, ?2, ?3, NULL, ?4, ?5, 1, ?1, NULL, ?1, ?2)')
    .bind(nowIso, who.name, 'manual', s.mode, meta).run();
  const docId = Number(ins.meta.last_row_id);
  await insertVersion(env, now, who.name, 'manual', docId, 1, s);
  await log(env, nowIso, who.name, 'saved', docId, 1).run();
  return { ok: true, doc_id: docId, n: 1 };
}

export async function docAction(env, now, who, action, body) {
  mustLegal(env, who);
  const docId = int(body && body.id, 1, 1e9);
  if (!docId) throw new HistoryRefused(400, 'bad', 'That document could not be read.');
  const d = await env.DB.prepare('SELECT id, latest, archived_at, reviewed_at FROM legal_docs WHERE id = ?1').bind(docId).first();
  if (!d) throw new HistoryRefused(404, 'gone', 'That document is not in the history.');
  const nowIso = now.toISOString();
  const set = {
    archive: ['UPDATE legal_docs SET archived_at = ?2, archived_by = ?3 WHERE id = ?1 AND archived_at IS NULL', 'archived'],
    restore: ['UPDATE legal_docs SET archived_at = NULL, archived_by = NULL WHERE id = ?1', 'restored'],
    signoff: ['UPDATE legal_docs SET reviewed_at = ?2, reviewed_by = ?3 WHERE id = ?1', 'signed off'],
    reopen: ['UPDATE legal_docs SET reviewed_at = NULL, reviewed_by = NULL WHERE id = ?1', 'reopened'],
  }[action];
  if (!set) throw new HistoryRefused(404, 'bad', 'Not found.');
  const stmt = action === 'restore' || action === 'reopen' ? env.DB.prepare(set[0]).bind(docId) : env.DB.prepare(set[0]).bind(docId, nowIso, who.name);
  await env.DB.batch([stmt, log(env, nowIso, who.name, set[1], docId, Number(d.latest))]);
  return { ok: true, id: docId, action };
}

/* The ops job's review of a document that came in. Once per incoming file (src_key): a second post of the same file
   changes nothing and says which document it already is. */
export async function saveAuto(env, now, body) {
  const srcKey = str(body && body.src_key);
  if (!HISTORY.srcKey.test(srcKey)) throw new HistoryRefused(400, 'bad', 'The incoming document has no key.');
  const had = await env.DB.prepare('SELECT id FROM legal_docs WHERE src_key = ?1').bind(srcKey).first();
  if (had) return { ok: true, doc_id: Number(had.id), existing: true };
  const s = cleanSave(body || {});
  const nowIso = now.toISOString();
  const recv = str(body.received_at);
  const received = Number.isFinite(Date.parse(recv)) ? new Date(Date.parse(recv)).toISOString() : null;
  const meta = await sealDoc(env, { name: s.name, from: s.from, org: s.org });
  const ins = await env.DB.prepare('INSERT INTO legal_docs (created_at, created_by, source, src_key, mode, meta, latest, updated_at, received_at, reviewed_at, reviewed_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?1, ?7, NULL, NULL)')
    .bind(nowIso, AUTO_BY, 'auto', srcKey, s.mode, meta, received).run();
  const docId = Number(ins.meta.last_row_id);
  await insertVersion(env, now, AUTO_BY, 'auto', docId, 1, s);
  await log(env, nowIso, AUTO_BY, 'auto', docId, 1).run();
  return { ok: true, doc_id: docId, existing: false };
}

/* Which incoming files already have a stored review, so the job never pays for one twice. */
export async function autoKeys(env) {
  const rows = await env.DB.prepare("SELECT src_key FROM legal_docs WHERE source = 'auto' AND src_key IS NOT NULL ORDER BY id DESC LIMIT 5000").all();
  return { ok: true, keys: (rows.results || []).map((r) => str(r.src_key)) };
}
