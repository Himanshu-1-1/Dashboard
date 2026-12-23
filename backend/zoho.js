/* Changes to Zoho CRM from the dashboard. One record and one field at a time (or one new deal), made only for a
   signed-in person who is allowed to, reread from Zoho right before writing, logged before and after, and undoable
   from the log. No deletes and no bulk edits exist here. The Zoho connection lives in this backend only. */

import { isFull } from './scope.js';
import { CAPS_KIND, undoCaps } from './caps.js';
import { createContact, linkContact, undoLink, NEW_PRIORITY } from './newcontact.js';

const str = (v) => (v == null ? '' : String(v));
const ZID_RE = /^[0-9]{6,24}$/;
const KEY_RE = /^[A-Za-z0-9-]{8,64}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TZ = 'America/Chicago';

export class ChangeRefused extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra || null; }
}

/* The values each field may take. Zoho's API stores any text it is sent in a picklist, so these lists are the guard. */
export const FIELDS = {
  priority: ['1', '3', '5', '9', '11', '33', '99'],
  li: ['Requested', 'Connected', 'Email Required'],
  assigned: ['Mack', 'Shruti', 'Hemang'],
  roles: ['Founder Network', 'Client', 'Referral Partner', 'Platform Provider', 'Employee/Contractor', 'Advisor', 'Private Advisor', 'Introducer', 'Vendor', 'Personal'],
  dealTypes: ['Fixed Bid', 'Time & Material', 'SaaS', 'Placement Fee', 'Platform Solutions', 'Reseller/ Referral Partner', 'Platform Provider Agreement'],
  branding: ['Tech Transpire', 'True Lean Solutions'],
  dealStage: 'Identify',
  /* The one stage move offered on the dashboard (Round 2, Dec 11, 2026): a signed deal the team confirms is finished,
     from Closed to Work Completed. Zoho's record API reads and writes stages by their display names ("Work Completed",
     checked on a real deal that day); the names behind them are kept so either spelling reads the same. */
  stageMoves: { 'Work Completed': ['Closed'] },
  /* Partner Tier on Accounts (Hemang, Dec 18, 2026): Mack's own judgment of a platform provider, set by anyone who may
     change Zoho; the dashboard only suggests. */
  tier: ['Premium', 'Second tier', 'Pursue', 'Not a platform provider'],
  /* Next Step on a deal holds 100 characters in Zoho (its field settings, read Dec 24, 2026); a longer one is refused. */
  nextMax: 100,
};
const STAGE_CANON = { 'negotiation/review': 'Closed', closed: 'Closed', 'closed completed': 'Work Completed', 'work completed': 'Work Completed', 'settled up': 'Amount Settled', 'amount settled': 'Amount Settled' };
const STAGE_ALIAS = { 'Work Completed': 'Closed Completed', Closed: 'Negotiation/Review', 'Amount Settled': 'Settled Up' };
const canonStage = (v) => (v == null || v === '' ? null : STAGE_CANON[str(v).trim().toLowerCase()] || str(v));

const listFrom = (env, name, fallback) => {
  const v = str(env[name]).split(',').map((s) => s.trim()).filter(Boolean);
  return v.length ? v : fallback;
};
const fieldsFor = (env) => ({ ...FIELDS, assigned: listFrom(env, 'CHANGE_ASSIGNED', FIELDS.assigned) });

export const realDay = (s) => { if (!DAY_RE.test(s)) return false; const d = new Date(s + 'T12:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
export const ctDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* kind -> where it writes and what it accepts. `value` returns the value to send, or throws. */
const KINDS = {
  contact_priority: { module: 'Contacts', field: 'Priority', label: 'Priority', value: (v, F) => { if (!F.priority.includes(str(v))) throw new ChangeRefused(400, 'bad', 'That is not one of the Priority values.'); return str(v); } },
  contact_li: { module: 'Contacts', field: 'LI_Connect', label: 'LI Connect', value: (v, F) => { if (v == null || v === '') return null; if (!F.li.includes(str(v))) throw new ChangeRefused(400, 'bad', 'That is not one of the LI Connect values.'); return str(v); } },
  contact_assigned: { module: 'Contacts', field: 'Assigned', label: 'Assigned', value: (v, F) => { if (v == null || v === '') return null; if (!F.assigned.includes(str(v))) throw new ChangeRefused(400, 'bad', 'That is not one of the Assigned names.'); return str(v); } },
  contact_roles: { module: 'Contacts', field: 'Relationship_Type', label: 'Relationship Type', multi: true, known: (F) => F.roles, value: (v, F) => {
    if (!Array.isArray(v) || v.length > F.roles.length) throw new ChangeRefused(400, 'bad', 'Relationship Type needs a list of values.');
    const out = [...new Set(v.map(str))];
    if (out.some((x) => !F.roles.includes(x))) throw new ChangeRefused(400, 'bad', 'That is not one of the Relationship Type values.');
    return F.roles.filter((x) => out.includes(x));
  } },
  task_done: { module: 'Tasks', field: 'Status', label: 'Status', who: true, value: () => 'Completed' },
  task_due: { module: 'Tasks', field: 'Due_Date', label: 'Due Date', who: true, value: (v, F, now) => {
    const s = str(v); const today = ctDay(now);
    if (!realDay(s)) throw new ChangeRefused(400, 'bad', 'That is not a real date.');
    if (s < addDays(today, -366) || s > addDays(today, 731)) throw new ChangeRefused(400, 'bad', 'That date is too far from today.');
    return s;
  } },
  account_tier: { module: 'Accounts', field: 'Partner_Tier', label: 'Partner Tier', value: (v, F) => { if (v == null || v === '') return null; if (!F.tier.includes(str(v))) throw new ChangeRefused(400, 'bad', 'That is not one of the Partner Tier values.'); return str(v); } },
  meeting_done: { module: 'Events', field: 'Meeting_Status', label: 'Meeting Status', who: true, past: true, value: () => 'Completed' },
  deal_stage: { module: 'Deals', field: 'Stage', label: 'Stage', canon: canonStage, alias: STAGE_ALIAS, value: (v, F) => {
    if (!Object.prototype.hasOwnProperty.call(F.stageMoves, str(v))) throw new ChangeRefused(400, 'bad', 'That stage cannot be set from the dashboard.');
    return str(v);
  }, from: (want, cur, F) => {
    if (cur === want || (F.stageMoves[want] || []).includes(cur)) return;
    throw new ChangeRefused(409, 'stage', cur ? `That deal is at ${cur} in Zoho, so it cannot be set to ${want} from here.` : `That deal has no stage in Zoho, so it cannot be set to ${want} from here.`, { current: cur });
  } },
  /* A deal's Amount and Next Step (Hemang, Dec 24, 2026): on that day 18 of the 23 client deals being worked on had
     neither, so nothing could say what the pipeline was worth. Empty clears the field. */
  deal_amount: { module: 'Deals', field: 'Amount', label: 'Amount', num: true, value: (v) => {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : NaN;
    if (!Number.isFinite(n) || n <= 0 || n > 50000000) throw new ChangeRefused(400, 'bad', 'Enter an amount in dollars above 0, or leave it empty to clear it.');
    return Math.round(n * 100) / 100;
  } },
  deal_next: { module: 'Deals', field: 'Next_Step', label: 'Next Step', words: true, value: (v, F) => {
    const s = str(v).replace(/\s+/g, ' ').trim();
    if (s.length > F.nextMax) throw new ChangeRefused(400, 'bad', `Next Step holds ${F.nextMax} characters in Zoho; that one has ${s.length}.`);
    return s || null;
  } },
};
/* Add to B2B (Hemang, Dec 17, 2026): the B2B tag added to a Founder Network contact, beside Founder Network and every
   other tag, which Zoho's tag call never touches. Undo takes that one tag off again. Owner and Priority stay as they are. */
export const B2B_TAG = 'May 2026 - 100 B2B';
const FN_TAG = 'Founder_Network';
const tagNames = (v) => (Array.isArray(v) ? v.map((t) => str(t && typeof t === 'object' ? t.name : t)) : []);
const b2bTagOf = (env) => str(env.B2B_TAG) || B2B_TAG;
KINDS.contact_b2b = {
  module: 'Contacts', field: 'Tag', label: 'B2B tag', tag: true, extra: ['Relationship_Type'],
  value: (v) => { if (v !== true) throw new ChangeRefused(400, 'bad', 'Add to B2B takes no other value.'); return true; },
  check: (rec, want) => {
    if (!want) return;
    const rt = Array.isArray(rec.Relationship_Type) ? rec.Relationship_Type.map(str) : str(rec.Relationship_Type).split(';').map((x) => x.trim());
    if (!rt.includes('Founder Network') && !tagNames(rec.Tag).includes(FN_TAG)) throw new ChangeRefused(409, 'bad', 'That contact is not in the Founder Network in Zoho, so Add to B2B is not offered for them.');
  },
};
const DEAL = { module: 'Deals', field: 'create', label: 'New deal' };
export const CHANGE_KINDS = [...Object.keys(KINDS), 'deal_create', 'contact_create', 'contact_link'];

const norm = (spec, v, env) => {
  if (spec.tag) return Array.isArray(v) ? tagNames(v).includes(b2bTagOf(env || {})) : v === true;
  if (spec.multi) return (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map(str).filter(Boolean).sort();
  if (spec.canon) return spec.canon(v);
  /* Zoho answers an empty Amount as null or 0; both mean nobody has entered one */
  if (spec.num) { const n = v == null || v === '' ? 0 : Number(v); return Number.isFinite(n) && n !== 0 ? Math.round(n * 100) / 100 : null; }
  if (spec.words) return str(v).replace(/\s+/g, ' ').trim() || null;
  return v == null || v === '' ? null : str(v);
};
/* One field written to Zoho. A field whose values Zoho may also know by another name (Stage) is tried once more by
   that name when Zoho calls the first one invalid. */
async function putField(env, now, spec, id, want) {
  if (spec.tag) return zoho(env, now, 'POST', `/${spec.module}/${id}/actions/${want ? 'add_tags' : 'remove_tags'}`, { tags: [{ name: b2bTagOf(env) }] });
  let r = await zoho(env, now, 'PUT', `/${spec.module}/${id}`, { data: [{ id, [spec.field]: want }] });
  const row = zohoRow(r);
  const other = spec.alias && typeof want === 'string' ? spec.alias[want] : null;
  if (other && row && str(row.code) === 'INVALID_DATA' && (!row.details || !row.details.api_name || row.details.api_name === spec.field)) {
    r = await zoho(env, now, 'PUT', `/${spec.module}/${id}`, { data: [{ id, [spec.field]: other }] });
  }
  return r;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- who may change ---------- */
/* Allowed on the person's login (backend/logins.js, the Logins screen); never the shared login or the deploy check. */
/* Only a login with all the data (backend/scope.js): the records a change names are not in a limited login's data. */
export const canChange = (env, who) => Boolean(who && !who.team && !who.deploy && who.perms instanceof Set && who.perms.has('zoho') && isFull(who));
export const zohoReady = (env) => Boolean(env.ZOHO_WRITE_CLIENT_ID && env.ZOHO_WRITE_CLIENT_SECRET && env.ZOHO_WRITE_REFRESH_TOKEN);
export const perDay = (env) => { const n = Number(env.CHANGE_PER_DAY); return Number.isFinite(n) && n > 0 ? Math.round(n) : 300; };

/* ---------- Zoho ---------- */
const accounts = (env) => (str(env.ZOHO_ACCOUNTS_URL) || 'https://accounts.zoho.com').replace(/\/+$/, '');
const apiBase = (env) => (str(env.ZOHO_API_DOMAIN) || 'https://www.zohoapis.com').replace(/\/+$/, '') + '/crm/v8';
let tokenMemo = null;

async function accessToken(env, now, fresh) {
  const t = now.getTime();
  if (!fresh && tokenMemo && tokenMemo.exp > t + 60000) return tokenMemo.v;
  if (!fresh) {
    const row = await env.DB.prepare("SELECT v, exp FROM kv WHERE k = 'zoho_token'").first();
    if (row && Number(row.exp) > t + 60000) { tokenMemo = { v: str(row.v), exp: Number(row.exp) }; return tokenMemo.v; }
  }
  let res; let body = null;
  try {
    res = await fetch(accounts(env) + '/oauth/v2/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: str(env.ZOHO_WRITE_CLIENT_ID), client_secret: str(env.ZOHO_WRITE_CLIENT_SECRET), refresh_token: str(env.ZOHO_WRITE_REFRESH_TOKEN) }).toString(),
    });
    body = await res.json();
  } catch (err) { throw new ChangeRefused(502, 'zoho', 'Zoho could not be reached. Nothing was changed.'); }
  if (!res.ok || !body || !body.access_token) throw new ChangeRefused(502, 'zoho', 'Zoho did not accept the dashboard’s connection. Nothing was changed. Tell Hemang.');
  const secs = Number(body.expires_in); const exp = t + (Number.isFinite(secs) && secs > 120 ? secs : 3600) * 1000;
  tokenMemo = { v: str(body.access_token), exp };
  await env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('zoho_token', ?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp").bind(tokenMemo.v, exp).run();
  return tokenMemo.v;
}

export async function zoho(env, now, method, path, payload) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await accessToken(env, now, attempt === 1);
    let res; let text = '';
    try {
      res = await fetch(apiBase(env) + path, { method, headers: { authorization: 'Zoho-oauthtoken ' + token, ...(payload ? { 'content-type': 'application/json' } : {}) }, body: payload ? JSON.stringify(payload) : undefined });
      text = await res.text();
    } catch (err) { throw new ChangeRefused(502, 'zoho', 'Zoho could not be reached. Check the record in Zoho before trying again.'); }
    if (res.status === 401 && attempt === 0) continue;
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (err) { body = null; }
    return { status: res.status, body };
  }
  throw new ChangeRefused(502, 'zoho', 'Zoho did not accept the dashboard’s connection. Nothing was changed. Tell Hemang.');
}

export async function readRecord(env, now, spec, id, extra) {
  const fields = [spec.field === 'create' ? 'id' : spec.field, ...(spec.who ? ['Who_Id'] : []), ...(spec.past ? ['Start_DateTime'] : []), ...(extra || [])];
  const r = await zoho(env, now, 'GET', `/${spec.module}/${id}?fields=${encodeURIComponent([...new Set(fields)].join(','))}`);
  const rec = r.status === 200 && r.body && Array.isArray(r.body.data) ? r.body.data[0] : null;
  if (!rec) throw new ChangeRefused(r.status === 204 || r.status === 404 || r.status === 400 ? 404 : 502, r.status >= 500 ? 'zoho' : 'gone', r.status >= 500 ? 'Zoho did not answer. Nothing was changed.' : 'That record is not in Zoho any more. Nothing was changed.');
  return rec;
}

export const zohoRow = (r) => (r.body && Array.isArray(r.body.data) ? r.body.data[0] : r.body && r.body.code ? r.body : null);
export const zohoWhy = (row) => {
  const code = str(row && row.code) || 'no reason given';
  const at = row && row.details && row.details.api_name;
  return at ? `${code} (${at})` : code;
};

/* ---------- the log ---------- */
export const rowOut = (r) => ({
  id: Number(r.id), at: str(r.at), by: str(r.user), kind: str(r.kind), module: str(r.module), record: str(r.record), about: r.about == null ? null : str(r.about), field: str(r.field),
  old: r.old == null ? null : JSON.parse(r.old), new: r.new == null ? null : JSON.parse(r.new), undo_of: r.undo_of == null ? null : Number(r.undo_of), undone_by: r.undone_by == null ? null : Number(r.undone_by),
});
const COLS = 'id, at, user, kind, module, record, about, field, old, new, undo_of, undone_by';

export async function begin(env, now, who, kind, spec, record, about, oldV, newV, key, undoOf) {
  const r = await env.DB.prepare('INSERT INTO changes (key, at, day, user, kind, module, record, about, field, old, new, state, undo_of) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)')
    .bind(key, now.toISOString(), ctDay(now), who.name, kind, spec.module, record, about, spec.field, oldV === undefined ? null : JSON.stringify(oldV), JSON.stringify(newV), 'pending', undoOf == null ? null : undoOf).run();
  return Number(r.meta.last_row_id);
}
export const finish = (env, id, state, error, record) => env.DB.prepare('UPDATE changes SET state = ?2, error = ?3, record = COALESCE(?4, record) WHERE id = ?1').bind(id, state, error || null, record || null).run();
export const loadChange = async (env, id) => { const r = await env.DB.prepare(`SELECT ${COLS}, state FROM changes WHERE id = ?1`).bind(id).first(); return r || null; };

async function guard(env, now, who) {
  if (!who || who.team) throw new ChangeRefused(403, 'who', 'Sign in with your own password to change Zoho. The shared login can only look.');
  if (!canChange(env, who)) throw new ChangeRefused(403, 'who', 'Your login can look at the dashboard but not change Zoho.');
  if (!zohoReady(env)) throw new ChangeRefused(503, 'zoho', 'The connection to Zoho is not set up yet.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM changes WHERE user = ?1 AND day = ?2').bind(who.name, ctDay(now)).first();
  if (Number((n && n.n) || 0) >= perDay(env)) throw new ChangeRefused(429, 'limit', 'You have reached today’s limit for changes from the dashboard. Make the rest in Zoho.');
}

export async function replay(env, who, key) {
  if (key == null) return null;
  if (!KEY_RE.test(key)) throw new ChangeRefused(400, 'bad', 'The request was not readable.');
  const r = await env.DB.prepare(`SELECT ${COLS}, state FROM changes WHERE key = ?1`).bind(key).first();
  if (!r) return null;
  if (str(r.user) !== who.name) throw new ChangeRefused(409, 'bad', 'That request was already used.');
  if (str(r.state) === 'done') return { ok: true, change: rowOut(r), repeated: true };
  throw new ChangeRefused(409, 'again', str(r.state) === 'pending' ? 'That change did not finish. Check the record in Zoho before trying again.' : 'That change did not go through. Try again.');
}

/* ---------- one field on one record ---------- */
async function setField(env, now, who, kind, id, value, expect, key, undoOf, reason) {
  const spec = KINDS[kind];
  const F = fieldsFor(env);
  const asked = norm(spec, spec.value(value, F, now), env);
  const rec = await readRecord(env, now, spec, id, spec.extra);
  const cur = norm(spec, rec[spec.field], env);
  /* A multi-select is written whole. A value the dashboard cannot set (one outside its list) is kept as Zoho holds it. */
  const want = spec.multi ? norm(spec, [...new Set([...asked, ...cur.filter((x) => !spec.known(F).includes(x))])], env) : asked;
  const about = spec.who ? (rec.Who_Id && ZID_RE.test(str(rec.Who_Id.id)) ? str(rec.Who_Id.id) : null) : id;
  if (spec.past && !(Date.parse(str(rec.Start_DateTime)) <= now.getTime())) throw new ChangeRefused(409, 'bad', 'That meeting has not happened yet, so it cannot be marked Completed.');
  if (expect !== undefined && !same(norm(spec, expect, env), cur)) throw new ChangeRefused(409, 'moved', `${spec.label} changed in Zoho since the dashboard last loaded. Nothing was changed.`, { current: cur });
  if (spec.from) spec.from(want, cur, F);
  if (spec.check) spec.check(rec, want);
  if (same(cur, want)) return { ok: true, unchanged: true, current: cur };
  /* Moving a signed partner out of Priority 99 needs a reason, kept beside the change in change_notes (Hemang, Dec 21, 2026). */
  let note = null;
  if (kind === 'contact_priority' && undoOf == null && str(cur) === '99' && str(want) !== '99') {
    note = str(reason).replace(/\S+@\S+\.\S+/g, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]').replace(/\s+/g, ' ').trim();
    if (note.length < 10) throw new ChangeRefused(400, 'reason', 'Say why they are leaving Priority 99 (at least 10 characters). Nothing was changed.');
    note = note.slice(0, 300);
  }
  const logId = await begin(env, now, who, kind, spec, id, about, cur, want, key, undoOf);
  if (note) await env.DB.prepare('INSERT INTO change_notes (change_id, note) VALUES (?1, ?2)').bind(logId, note).run();
  let r;
  try { r = await putField(env, now, spec, id, want); } catch (err) {
    await finish(env, logId, 'pending', 'no answer from Zoho');
    throw err;
  }
  const row = zohoRow(r);
  if (!row || str(row.code) !== 'SUCCESS') {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the change: ${zohoWhy(row)}. Nothing was changed.`);
  }
  await finish(env, logId, 'done', null);
  return { ok: true, change: { ...rowOut(await loadChange(env, logId)), ...(note ? { note } : {}) } };
}

/* ---------- a new deal ---------- */
export const text = (v, max, what, min) => { const s = str(v).replace(/\s+/g, ' ').trim(); if (s.length > max) throw new ChangeRefused(400, 'bad', `${what} is too long.`); if (min && s.length < min) throw new ChangeRefused(400, 'bad', `${what} is missing.`); return s; };
async function createDeal(env, now, who, value, key) {
  const F = fieldsFor(env);
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const name = text(v.name, 120, 'The deal name', 3);
  const types = Array.isArray(v.types) ? [...new Set(v.types.map(str))] : [];
  if (!types.length || types.length > 3 || types.some((t) => !F.dealTypes.includes(t))) throw new ChangeRefused(400, 'bad', 'Pick the Deal Type.');
  if (!F.branding.includes(str(v.branding))) throw new ChangeRefused(400, 'bad', 'Pick the Branding.');
  const account = str(v.account_id); const contact = v.contact_id == null || v.contact_id === '' ? null : str(v.contact_id);
  if (!ZID_RE.test(account)) throw new ChangeRefused(400, 'bad', 'A deal needs the company’s Account in Zoho.');
  if (contact && !ZID_RE.test(contact)) throw new ChangeRefused(400, 'bad', 'The contact is not readable.');
  const nextStep = text(v.next_step, F.nextMax, 'The next step'); const description = str(v.description).trim();
  if (description.length > 2000) throw new ChangeRefused(400, 'bad', 'The description is too long.');
  const twin = await env.DB.prepare("SELECT id, record, new FROM changes WHERE kind = 'deal_create' AND state IN ('done', 'pending') AND at >= ?1 ORDER BY id DESC LIMIT 200").bind(new Date(now.getTime() - 86400000).toISOString()).all();
  const dup = (twin.results || []).find((r) => { try { const n = JSON.parse(r.new); return str(n.account_id) === account && str(n.name).toLowerCase() === name.toLowerCase(); } catch (err) { return false; } });
  if (dup) throw new ChangeRefused(409, 'twin', 'A deal with that name was already created for this company today.', { record: str(dup.record) || null });
  await readRecord(env, now, { module: 'Accounts', field: 'create' }, account);
  if (contact) await readRecord(env, now, { module: 'Contacts', field: 'create' }, contact);
  const made = { name, types: F.dealTypes.filter((t) => types.includes(t)), branding: str(v.branding), stage: F.dealStage, account_id: account, contact_id: contact, next_step: nextStep || null, description: description || null };
  const logId = await begin(env, now, who, 'deal_create', DEAL, '', contact, undefined, made, key, null);
  const data = { Deal_Name: name, Stage: made.stage, Deal_Type: made.types, Branding: made.branding, Account_Name: { id: account } };
  if (contact) data.Contact_Name = { id: contact };
  if (nextStep) data.Next_Step = nextStep;
  if (description) data.Description = description;
  let r;
  try { r = await zoho(env, now, 'POST', '/Deals', { data: [data] }); } catch (err) {
    await finish(env, logId, 'pending', 'no answer from Zoho');
    throw err;
  }
  const row = zohoRow(r); const newId = row && row.details ? str(row.details.id) : '';
  if (!row || str(row.code) !== 'SUCCESS' || !ZID_RE.test(newId)) {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the new deal: ${zohoWhy(row)}. Nothing was created.`);
  }
  await finish(env, logId, 'done', null, newId);
  return { ok: true, change: rowOut(await loadChange(env, logId)) };
}

/* ---------- routes ---------- */
export async function makeChange(env, now, who, body) {
  await guard(env, now, who);
  const kind = str(body.kind);
  if (!CHANGE_KINDS.includes(kind)) throw new ChangeRefused(400, 'bad', 'That kind of change is not available from the dashboard.');
  const key = body.key == null ? null : str(body.key);
  const again = await replay(env, who, key);
  if (again) return again;
  if (kind === 'deal_create') return createDeal(env, now, who, body.value, key);
  if (kind === 'contact_create') return createContact(env, now, who, body.value, key, fieldsFor(env));
  if (kind === 'contact_link') return linkContact(env, now, who, str(body.id), body.value, key);
  const id = str(body.id);
  if (!ZID_RE.test(id)) throw new ChangeRefused(400, 'bad', 'The change is not tied to a record.');
  return setField(env, now, who, kind, id, body.value, Object.prototype.hasOwnProperty.call(body, 'expect') ? body.expect : undefined, key, null, body.reason);
}

export async function undoChange(env, now, who, body) {
  await guard(env, now, who);
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1) throw new ChangeRefused(400, 'bad', 'The request was not readable.');
  const c = await loadChange(env, id);
  if (!c || str(c.state) !== 'done') throw new ChangeRefused(404, 'gone', 'That change is not on record.');
  if (str(c.kind) === 'deal_create') throw new ChangeRefused(400, 'bad', 'A deal created from here cannot be removed from here. Close it or delete it in Zoho.');
  if (str(c.kind) === 'contact_create') throw new ChangeRefused(400, 'bad', 'A contact created from here cannot be removed from here. Delete it in Zoho if it was a mistake.');
  if (str(c.kind) === CAPS_KIND) return undoCaps(env, now, who, c);
  if (str(c.kind) === 'contact_link') return undoLink(env, now, who, c);
  if (!KINDS[str(c.kind)]) throw new ChangeRefused(400, 'bad', 'That change cannot be undone from here.');
  if (c.undo_of != null) throw new ChangeRefused(400, 'bad', 'That entry is itself an undo. Make the change again instead.');
  if (c.undone_by != null) throw new ChangeRefused(409, 'bad', 'That change was already undone.');
  const spec = KINDS[str(c.kind)];
  const made = JSON.parse(c.new); const before = c.old == null ? null : JSON.parse(c.old);
  const rec = await readRecord(env, now, spec, str(c.record));
  const cur = norm(spec, rec[spec.field], env);
  if (!same(cur, norm(spec, made, env))) throw new ChangeRefused(409, 'moved', `${spec.label} has changed in Zoho since then, so this cannot be undone from here.`, { current: cur });
  const want = norm(spec, before, env);
  const logId = await begin(env, now, who, str(c.kind), spec, str(c.record), c.about == null ? null : str(c.about), cur, want, null, id);
  let r;
  try { r = await putField(env, now, spec, str(c.record), want); } catch (err) {
    await finish(env, logId, 'pending', 'no answer from Zoho');
    throw err;
  }
  const row = zohoRow(r);
  if (!row || str(row.code) !== 'SUCCESS') {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the undo: ${zohoWhy(row)}. Nothing was changed.`);
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE changes SET state = 'done' WHERE id = ?1").bind(logId),
    env.DB.prepare('UPDATE changes SET undone_by = ?2 WHERE id = ?1').bind(id, logId),
  ]);
  return { ok: true, change: rowOut(await loadChange(env, logId)), undid: id };
}

export async function listChanges(env, now, since) {
  const floor = new Date(now.getTime() - 14 * 86400000).toISOString();
  const t = Date.parse(str(since));
  const from = Number.isFinite(t) && new Date(t).toISOString() > floor ? new Date(t).toISOString() : floor;
  /* Box Byte's changes (backend/boxbyte.js) have their own list, GET /bb/state, and their own undo. */
  const rows = await env.DB.prepare(`SELECT ${COLS} FROM changes WHERE state = 'done' AND kind NOT LIKE 'bb\\_%' ESCAPE '\\' AND at >= ?1 ORDER BY id ASC LIMIT 2000`).bind(from).all();
  const out = (rows.results || []).map(rowOut);
  const ids = out.filter((c) => c.kind === 'contact_priority').map((c) => c.id);
  if (ids.length) {
    const notes = await env.DB.prepare(`SELECT change_id, note FROM change_notes WHERE change_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    const by = new Map((notes.results || []).map((n) => [Number(n.change_id), str(n.note)]));
    for (const c of out) if (by.has(c.id)) c.note = by.get(c.id);
  }
  return out;
}

export const changeOptions = (env) => { const F = fieldsFor(env); return { priority: F.priority, li: F.li, assigned: F.assigned, roles: F.roles, deal_types: F.dealTypes, branding: F.branding, deal_stage: F.dealStage, stage_moves: F.stageMoves, b2b_tag: b2bTagOf(env), tier: F.tier, new_priority: NEW_PRIORITY, next_max: F.nextMax }; };

/* ---------- ask GitHub to rebuild the site, at most once every few minutes ---------- */
export async function maybeRebuild(env, now, changed) {
  const token = str(env.REFRESH_GH_TOKEN); const repo = str(env.REFRESH_REPO);
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return 'off';
  const gapMs = (Number(env.REFRESH_MIN_GAP) > 0 ? Number(env.REFRESH_MIN_GAP) : 5) * 60000;
  const t = now.getTime();
  if (changed) await env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('rebuild_due', '1', ?1) ON CONFLICT(k) DO UPDATE SET v = '1', exp = excluded.exp").bind(t).run();
  const [due, last] = await env.DB.batch([
    env.DB.prepare("SELECT v FROM kv WHERE k = 'rebuild_due'"),
    env.DB.prepare("SELECT exp FROM kv WHERE k = 'rebuild_at'"),
  ]);
  if (!(due.results[0] && str(due.results[0].v) === '1')) return 'none';
  if (last.results[0] && t - Number(last.results[0].exp) < gapMs) return 'wait';
  await env.DB.batch([
    env.DB.prepare("INSERT INTO kv (k, v, exp) VALUES ('rebuild_at', '1', ?1) ON CONFLICT(k) DO UPDATE SET exp = excluded.exp").bind(t),
    env.DB.prepare("UPDATE kv SET v = '0' WHERE k = 'rebuild_due'"),
  ]);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(str(env.REFRESH_WORKFLOW) || 'refresh.yml')}/dispatches`, {
      method: 'POST', headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'dash-ask' }, body: JSON.stringify({ ref: str(env.REFRESH_REF) || 'main' }),
    });
    if (res.status === 204) return 'sent';
  } catch (err) { /* falls through: put the flag back so the next request tries again */ }
  await env.DB.prepare("UPDATE kv SET v = '1' WHERE k = 'rebuild_due'").run();
  return 'failed';
}
