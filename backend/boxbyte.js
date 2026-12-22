/* Box Byte's own records in Zoho (Hemang, Dec 14, 2026: Akash, who runs Box Byte's outreach from our LinkedIn
   accounts, gets a login that sees only Box Byte and can create and maintain Box Byte's leads).

   His answers that day: a new lead goes straight into Zoho, never through an approval queue; on a lead already tagged
   BoxByte he may set Priority (1 wants to talk, 9 declined, 11 asked us to stop), the title, the company and the
   LinkedIn profile, record the day he handed the lead to Mack, and add a note.

   What holds whatever he types:
   - Every new contact carries the BoxByte tag and Introduced By Vivekanand Kirubanandan, set here, never from the
     request. Nothing else about tags is ever sent, so a tag a record already has (B2B or any other) is never removed.
   - Before a new contact is written, Zoho is searched for the same LinkedIn profile and the same full name. A match
     that is already a Box Byte lead is named so he can edit it; any other match is refused without saying who it is,
     because his login does not see the rest of the CRM.
   - Only a contact that carries the BoxByte tag, reread from Zoho at the moment of the change, can be edited or given a
     note or a handoff. Nothing is ever deleted: no route here removes a record, a note or a tag.
   - Every change is written to the same `changes` log as the rest of the dashboard's Zoho changes, with who and when,
     before the call to Zoho and closed after it. An edit can be undone once, while Zoho still holds what it wrote.
   - The day he hands a lead to Mack lives in that log (kind bb_handoff) and is also written to Zoho as a note.

   Who may: a login with the Box Byte role (backend/scope.js), or a named login with all the data that may change
   Zoho. Never the shared login or the deploy check. The Zoho connection needs, beyond what backend/zoho.js uses,
   contacts CREATE, accounts READ and CREATE, and notes CREATE; without them Zoho refuses and nothing is written. */

import { ChangeRefused, zoho, readRecord, zohoRow, zohoWhy, rowOut, begin, finish, loadChange, replay, zohoReady, ctDay, perDay, text, realDay } from './zoho.js';
import { isFull } from './scope.js';

const str = (v) => (v == null ? '' : String(v));
const ZID_RE = /^[0-9]{6,24}$/;
const TZ = 'America/Chicago';
export const BB_TAG = 'BoxByte';
/* Vivekanand Kirubanandan's Zoho contact: Box Byte's own introducer. BB_INTRODUCER_ID overrides it. */
const VIVEK_ID = '6988700000008322020';
const introducer = (env) => (ZID_RE.test(str(env.BB_INTRODUCER_ID)) ? str(env.BB_INTRODUCER_ID) : VIVEK_ID);
export const BB_PRIORITY = ['1', '9', '11'];
/* Box Byte began on Aug 18, 2026: no handoff is dated before it. */
const BB_START = '2026-08-18';
export const BB_KINDS = ['bb_create', 'bb_update', 'bb_note', 'bb_handoff'];
const FIELDS = 'First_Name,Last_Name,Title,LinkedIn,Priority,Account_Name,Tag';

export const canBB = (who) => Boolean(who && !who.team && !who.deploy && (
  (Array.isArray(who.roles) && who.roles.includes('boxbyte')) || (who.perms instanceof Set && who.perms.has('zoho') && isFull(who))));

const tagsOf = (rec) => (Array.isArray(rec && rec.Tag) ? rec.Tag.map((t) => str(t && typeof t === 'object' ? t.name : t)) : []);
export const isBB = (rec) => tagsOf(rec).some((t) => t.toLowerCase() === BB_TAG.toLowerCase());
const fullName = (rec) => [str(rec.First_Name), str(rec.Last_Name)].filter(Boolean).join(' ');
const acctOf = (rec) => (rec && rec.Account_Name && typeof rec.Account_Name === 'object' ? { id: str(rec.Account_Name.id) || null, name: str(rec.Account_Name.name) || null } : { id: null, name: null });

/* A LinkedIn profile as https://www.linkedin.com/in/<slug>/, and its slug lowercased for matching. */
export const linkedinOf = (v, required) => {
  const s = str(v).trim();
  if (!s) { if (required) throw new ChangeRefused(400, 'bad', 'Add their LinkedIn profile link.'); return null; }
  const m = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#\s]+)\/?(?:[?#].*)?$/i.exec(s);
  if (!m) throw new ChangeRefused(400, 'bad', 'That is not a LinkedIn profile link (it should look like linkedin.com/in/their-name).');
  let slug = m[1];
  try { slug = decodeURIComponent(slug); } catch (err) { /* kept as typed */ }
  slug = slug.trim();
  if (!slug || slug.length > 100 || /[\s/]/.test(slug)) throw new ChangeRefused(400, 'bad', 'That LinkedIn link is not readable.');
  return { url: `https://www.linkedin.com/in/${slug}/`, slug: slug.toLowerCase() };
};
const slugOf = (url) => { try { return linkedinOf(url, false); } catch (err) { return null; } };
const priorityOf = (v, fallback) => {
  const s = v == null || v === '' ? fallback : str(v);
  if (!BB_PRIORITY.includes(s)) throw new ChangeRefused(400, 'bad', 'Priority for a Box Byte lead is 1 (wants to talk), 9 (declined) or 11 (asked us to stop).');
  return s;
};
const dayF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
/* Zoho's search criteria: a value with brackets, commas or colons is escaped with a backslash. */
const crit = (v) => str(v).replace(/([\\(),:])/g, '\\$1');

async function guard(env, now, who) {
  if (!who || who.team) throw new ChangeRefused(403, 'who', 'Sign in with your own password to change Box Byte’s leads.');
  if (!canBB(who)) throw new ChangeRefused(403, 'who', 'Your login cannot change Box Byte’s leads.');
  if (!zohoReady(env)) throw new ChangeRefused(503, 'zoho', 'The connection to Zoho is not set up yet.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM changes WHERE user = ?1 AND day = ?2').bind(who.name, ctDay(now)).first();
  if (Number((n && n.n) || 0) >= perDay(env)) throw new ChangeRefused(429, 'limit', 'You have reached today’s limit for changes from the dashboard.');
}

export async function search(env, now, module, query) {
  const r = await zoho(env, now, 'GET', `/${module}/search?${query}`);
  if (r.status === 204) return [];
  if (r.status !== 200 || !r.body || !Array.isArray(r.body.data)) throw new ChangeRefused(502, 'zoho', 'Zoho did not answer the search. Nothing was changed.');
  return r.body.data;
}
/* A contact already in Zoho with this LinkedIn profile, or with this full name and no profile (or the same one).
   A namesake with a different profile is another person. */
export async function findContact(env, now, first, last, slug, exceptId) {
  const fields = encodeURIComponent(FIELDS);
  const hits = [];
  if (slug && slug.length >= 2) {
    const rows = await search(env, now, 'Contacts', `word=${encodeURIComponent(slug)}&fields=${fields}&per_page=50`);
    rows.forEach((r) => { const s = slugOf(r.LinkedIn); if (s && s.slug === slug) hits.push(r); });
  }
  if (!hits.length && first && last) {
    const rows = await search(env, now, 'Contacts', `criteria=${encodeURIComponent(`((First_Name:equals:${crit(first)})and(Last_Name:equals:${crit(last)}))`)}&fields=${fields}&per_page=50`);
    rows.forEach((r) => { const s = slugOf(r.LinkedIn); if (!s || !slug || s.slug === slug) hits.push(r); });
  }
  return hits.find((r) => str(r.id) !== str(exceptId)) || null;
}
/* The company's Account, found by its exact name or created. Returns { id, name, created }. */
export async function accountFor(env, now, who, company, why) {
  const rows = await search(env, now, 'Accounts', `criteria=${encodeURIComponent(`(Account_Name:equals:${crit(company)})`)}&fields=Account_Name&per_page=10`);
  const hit = rows.find((r) => str(r.Account_Name).trim().toLowerCase() === company.toLowerCase()) || rows[0];
  if (hit && ZID_RE.test(str(hit.id))) return { id: str(hit.id), name: str(hit.Account_Name) || company, created: false };
  const r = await zoho(env, now, 'POST', '/Accounts', { data: [{ Account_Name: company, Description: `Created from the dashboard by ${who.name} ${why || 'for a Box Byte lead'} on ${dayF(ctDay(now))}.` }] });
  const row = zohoRow(r); const id = row && row.details ? str(row.details.id) : '';
  if (!row || str(row.code) !== 'SUCCESS' || !ZID_RE.test(id)) throw new ChangeRefused(502, 'zoho', `Zoho refused the new company: ${zohoWhy(row)}. Nothing was created.`);
  return { id, name: company, created: true };
}
async function readLead(env, now, id) {
  if (!ZID_RE.test(str(id))) throw new ChangeRefused(400, 'bad', 'The change is not tied to a record.');
  const rec = await readRecord(env, now, { module: 'Contacts', field: 'First_Name' }, str(id), FIELDS.split(','));
  if (!isBB(rec)) throw new ChangeRefused(403, 'not_bb', 'That contact is not tagged BoxByte, so it cannot be changed from here.');
  return rec;
}
async function postNote(env, now, id, title, body) {
  const r = await zoho(env, now, 'POST', `/Contacts/${id}/Notes`, { data: [{ Note_Title: title, Note_Content: body }] });
  const row = zohoRow(r); const nid = row && row.details ? str(row.details.id) : '';
  if (!row || str(row.code) !== 'SUCCESS') throw new ChangeRefused(502, 'zoho', `Zoho refused the note: ${zohoWhy(row)}.`);
  return nid || null;
}

/* ---------- a new lead ---------- */
async function createLead(env, now, who, v, key) {
  const first = text(v.first, 60, 'The first name', 1);
  const last = text(v.last, 80, 'The last name', 1);
  const title = text(v.title, 100, 'The title');
  const company = text(v.company, 120, 'The company');
  const li = linkedinOf(v.linkedin, true);
  const priority = priorityOf(v.priority, '1');
  const note = str(v.note).trim();
  if (note.length > 2000) throw new ChangeRefused(400, 'bad', 'The note is too long.');
  const dup = await findContact(env, now, first, last, li.slug, null);
  if (dup) {
    if (isBB(dup)) throw new ChangeRefused(409, 'exists', `${fullName(dup) || 'This person'} is already a Box Byte lead in Zoho. Change that record instead.`, { record: str(dup.id) });
    throw new ChangeRefused(409, 'taken', 'This person is already in our CRM, so nothing was added. Tell Mack’s team, and they will credit the lead to Box Byte.');
  }
  const made = { first, last, title: title || null, company: company || null, linkedin: li.url, priority, tag: BB_TAG, introduced_by: introducer(env), note: note ? note.slice(0, 200) : null };
  const logId = await begin(env, now, who, 'bb_create', { module: 'Contacts', field: 'create' }, '', null, undefined, made, key, null);
  let account = null; let r;
  try {
    if (company) account = await accountFor(env, now, who, company);
    const data = {
      First_Name: first, Last_Name: last, LinkedIn: li.url, Priority: priority,
      Tag: [{ name: BB_TAG }], Introduced_By_People: [{ Introduced_By_People1: { id: introducer(env) } }],
      Description: `Box Byte lead, added from the dashboard by ${who.name} on ${dayF(ctDay(now))}.`,
    };
    if (title) data.Title = title;
    if (account) data.Account_Name = { id: account.id };
    r = await zoho(env, now, 'POST', '/Contacts', { data: [data], trigger: [] });
  } catch (err) {
    await finish(env, logId, err instanceof ChangeRefused && /refused|Nothing was/.test(err.message) ? 'failed' : 'pending', str(err.message).slice(0, 120));
    throw err;
  }
  const row = zohoRow(r); const newId = row && row.details ? str(row.details.id) : '';
  if (!row || str(row.code) !== 'SUCCESS' || !ZID_RE.test(newId)) {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the new lead: ${zohoWhy(row)}. Nothing was created.`);
  }
  await finish(env, logId, 'done', null, newId);
  let noteError = null;
  if (note) {
    try { await addNote(env, now, who, newId, note, null, `${first} ${last}`); } catch (err) { noteError = str(err.message); }
  }
  return { ok: true, change: rowOut(await loadChange(env, logId)), record: newId, account: account ? { id: account.id, name: account.name, created: account.created } : null, note_error: noteError };
}

/* ---------- details on a lead already tagged BoxByte ---------- */
const DETAIL = ['priority', 'title', 'company', 'linkedin'];
const valuesOf = (rec) => ({ priority: rec.Priority == null || rec.Priority === '' ? null : str(rec.Priority), title: str(rec.Title) || null, company: acctOf(rec).name, linkedin: str(rec.LinkedIn) || null });

async function writeDetails(env, now, who, id, rec, want) {
  const cur = valuesOf(rec);
  const put = { id };
  const oldV = {}; const newV = {};
  for (const k of DETAIL) {
    if (!Object.prototype.hasOwnProperty.call(want, k) || want[k] === cur[k]) continue;
    oldV[k] = cur[k]; newV[k] = want[k];
  }
  if (!Object.keys(newV).length) return null;
  if ('priority' in newV) put.Priority = newV.priority;
  if ('title' in newV) put.Title = newV.title || null;
  if ('linkedin' in newV) put.LinkedIn = newV.linkedin || null;
  let acct = null;
  if ('company' in newV) {
    oldV.account_id = acctOf(rec).id;
    if (newV.company) {
      acct = want.account_id && ZID_RE.test(str(want.account_id)) ? { id: str(want.account_id), name: newV.company } : await accountFor(env, now, who, newV.company);
      put.Account_Name = { id: acct.id }; newV.account_id = acct.id; newV.company = acct.name;
    } else { put.Account_Name = null; newV.account_id = null; }
  }
  return { put, oldV, newV, acct };
}

async function updateLead(env, now, who, id, v, expect, key, undoOf) {
  const rec = await readLead(env, now, id);
  const cur = valuesOf(rec);
  const want = {};
  /* an undo writes back the value Zoho held before, whatever it was (a Priority the team set, say) */
  if (Object.prototype.hasOwnProperty.call(v, 'priority')) want.priority = undoOf != null ? (v.priority == null || v.priority === '' ? null : str(v.priority)) : priorityOf(v.priority, null);
  if (Object.prototype.hasOwnProperty.call(v, 'title')) want.title = text(v.title, 100, 'The title') || null;
  if (Object.prototype.hasOwnProperty.call(v, 'company')) want.company = text(v.company, 120, 'The company') || null;
  if (Object.prototype.hasOwnProperty.call(v, 'linkedin')) { const li = linkedinOf(v.linkedin, false); want.linkedin = li ? li.url : null; }
  if (Object.prototype.hasOwnProperty.call(v, 'account_id')) want.account_id = v.account_id;
  if (!DETAIL.some((k) => k in want)) throw new ChangeRefused(400, 'bad', 'Nothing to change was sent.');
  if (expect && typeof expect === 'object') {
    for (const k of DETAIL) {
      if (!(k in want) || !Object.prototype.hasOwnProperty.call(expect, k)) continue;
      const e = expect[k] == null || expect[k] === '' ? null : str(expect[k]);
      if (e !== cur[k] && !(k === 'linkedin' && e && cur[k] && (slugOf(e) || {}).slug === (slugOf(cur[k]) || {}).slug)) {
        throw new ChangeRefused(409, 'moved', 'That lead changed in Zoho since the dashboard last loaded. Nothing was changed.', { current: cur });
      }
    }
  }
  if (want.linkedin && want.linkedin !== cur.linkedin) {
    const s = slugOf(want.linkedin);
    if (s && cur.linkedin && (slugOf(cur.linkedin) || {}).slug === s.slug) delete want.linkedin;
    else if (s) {
      const other = await findContact(env, now, null, null, s.slug, id);
      if (other) throw new ChangeRefused(409, 'taken', 'Another contact in our CRM already has that LinkedIn profile. Nothing was changed.');
    }
  }
  const plan = await writeDetails(env, now, who, id, rec, want);
  if (!plan) return { ok: true, unchanged: true, current: cur };
  const logId = await begin(env, now, who, 'bb_update', { module: 'Contacts', field: Object.keys(plan.newV).filter((k) => k !== 'account_id').join(',') }, id, id, plan.oldV, plan.newV, key, undoOf == null ? null : undoOf);
  let r;
  try { r = await zoho(env, now, 'PUT', `/Contacts/${id}`, { data: [plan.put], trigger: [] }); } catch (err) {
    await finish(env, logId, 'pending', 'no answer from Zoho');
    throw err;
  }
  const row = zohoRow(r);
  if (!row || str(row.code) !== 'SUCCESS') {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the change: ${zohoWhy(row)}. Nothing was changed.`);
  }
  await finish(env, logId, 'done', null);
  return { ok: true, change: rowOut(await loadChange(env, logId)), account: plan.acct };
}

/* ---------- a note, and the handoff to Mack ---------- */
async function addNote(env, now, who, id, note, key, name) {
  const body = `${note}\n\nAdded from the dashboard by ${who.name} on ${dayF(ctDay(now))} (Box Byte).`;
  const logId = await begin(env, now, who, 'bb_note', { module: 'Contacts', field: 'note' }, id, id, undefined, { note: note.slice(0, 200), name: name || null }, key, null);
  try { await postNote(env, now, id, 'Box Byte note', body); } catch (err) {
    await finish(env, logId, err instanceof ChangeRefused && err.code === 'zoho' && /refused/.test(err.message) ? 'failed' : 'pending', str(err.message).slice(0, 120));
    throw err;
  }
  await finish(env, logId, 'done', null);
  return logId;
}
async function noteLead(env, now, who, id, v, key) {
  const note = str(v.note).trim();
  if (!note) throw new ChangeRefused(400, 'bad', 'Write the note first.');
  if (note.length > 2000) throw new ChangeRefused(400, 'bad', 'The note is too long.');
  const rec = await readLead(env, now, id);
  const logId = await addNote(env, now, who, id, note, key, fullName(rec));
  return { ok: true, change: rowOut(await loadChange(env, logId)) };
}
async function lastHandoff(env, id) {
  const r = await env.DB.prepare("SELECT new FROM changes WHERE kind = 'bb_handoff' AND record = ?1 AND state = 'done' ORDER BY id DESC LIMIT 1").bind(id).first();
  if (!r || r.new == null) return null;
  try { const v = JSON.parse(r.new); return v && v.day ? str(v.day) : null; } catch (err) { return null; }
}
async function handoffLead(env, now, who, id, v, key) {
  const clear = v.day == null || v.day === '';
  const day = clear ? null : str(v.day);
  if (!clear) {
    if (!realDay(day)) throw new ChangeRefused(400, 'bad', 'That is not a real date.');
    if (day < BB_START || day > ctDay(now)) throw new ChangeRefused(400, 'bad', 'The handoff day has to be between Aug 18, 2026 and today.');
  }
  const rec = await readLead(env, now, id);
  const had = await lastHandoff(env, id);
  if (had === day) return { ok: true, unchanged: true };
  const logId = await begin(env, now, who, 'bb_handoff', { module: 'Contacts', field: 'handoff' }, id, id, had ? { day: had } : null, day ? { day, name: fullName(rec) } : null, key, null);
  try {
    await postNote(env, now, id, 'Box Byte: handed to Mack', day ? `${who.name} handed this lead to Mack on ${dayF(day)}.` : `${who.name} cleared the handoff to Mack${had ? ` recorded for ${dayF(had)}` : ''}.`);
  } catch (err) {
    await finish(env, logId, 'failed', str(err.message).slice(0, 120));
    throw err;
  }
  await finish(env, logId, 'done', null);
  return { ok: true, change: rowOut(await loadChange(env, logId)) };
}

/* ---------- undo an edit, once, while Zoho still holds what it wrote ---------- */
async function undoEdit(env, now, who, body) {
  const cid = Number(body.id);
  if (!Number.isInteger(cid) || cid < 1) throw new ChangeRefused(400, 'bad', 'The request was not readable.');
  const c = await loadChange(env, cid);
  if (!c || str(c.state) !== 'done' || str(c.kind) !== 'bb_update') throw new ChangeRefused(404, 'gone', 'That change is not on record, or it cannot be undone from here.');
  if (c.undone_by != null) throw new ChangeRefused(409, 'bad', 'That change was already undone.');
  if (c.undo_of != null) throw new ChangeRefused(400, 'bad', 'That entry is itself an undo. Make the change again instead.');
  const made = JSON.parse(c.new); const before = c.old == null ? {} : JSON.parse(c.old);
  const rec = await readLead(env, now, str(c.record));
  const cur = valuesOf(rec);
  const keys = DETAIL.filter((k) => k in made);
  if (keys.some((k) => (k === 'company' ? acctOf(rec).id !== (made.account_id || null) : cur[k] !== made[k]))) throw new ChangeRefused(409, 'moved', 'That lead has changed in Zoho since then, so this cannot be undone from here.', { current: cur });
  const v = {};
  keys.forEach((k) => { v[k] = before[k]; });
  if ('company' in v) v.account_id = before.account_id || null;
  const out = await updateLead(env, now, who, str(c.record), v, null, null, cid);
  if (out.change) await env.DB.prepare('UPDATE changes SET undone_by = ?2 WHERE id = ?1').bind(cid, Number(out.change.id)).run();
  return { ...out, undid: cid };
}

/* ---------- routes ---------- */
export async function bbChange(env, now, who, body) {
  await guard(env, now, who);
  const op = str(body.op);
  const key = body.key == null ? null : str(body.key);
  const again = await replay(env, who, key);
  if (again) return again;
  const v = body.value && typeof body.value === 'object' && !Array.isArray(body.value) ? body.value : {};
  if (op === 'create') return createLead(env, now, who, v, key);
  if (op === 'update') return updateLead(env, now, who, str(body.id), v, body.expect, key, null);
  if (op === 'note') return noteLead(env, now, who, str(body.id), v, key);
  if (op === 'handoff') return handoffLead(env, now, who, str(body.id), v, key);
  throw new ChangeRefused(400, 'bad', 'That kind of change is not available for Box Byte’s leads.');
}
export async function bbUndo(env, now, who, body) {
  await guard(env, now, who);
  return undoEdit(env, now, who, body);
}

/* What Box Byte's logins see of the log: their changes and the team's to Box Byte's leads (60 days), and every
   handoff recorded here, newest per lead. */
export async function bbState(env, now, who) {
  const floor = new Date(now.getTime() - 60 * 86400000).toISOString();
  const rows = await env.DB.prepare("SELECT id, at, user, kind, module, record, about, field, old, new, undo_of, undone_by FROM changes WHERE state = 'done' AND kind LIKE 'bb_%' AND at >= ?1 ORDER BY id DESC LIMIT 1000").bind(floor).all();
  const ho = await env.DB.prepare("SELECT c.id, c.at, c.user, c.record, c.new FROM changes c WHERE c.kind = 'bb_handoff' AND c.state = 'done' AND c.id = (SELECT MAX(d.id) FROM changes d WHERE d.kind = 'bb_handoff' AND d.state = 'done' AND d.record = c.record)").all();
  const handoffs = [];
  (ho.results || []).forEach((r) => { let n = null; try { n = r.new == null ? null : JSON.parse(r.new); } catch (err) { n = null; } if (n && n.day) handoffs.push({ record: str(r.record), day: str(n.day), name: n.name ? str(n.name) : null, by: str(r.user), at: str(r.at) }); });
  return { ok: true, can_bb: canBB(who) && zohoReady(env), ready: zohoReady(env), priority: BB_PRIORITY, start: BB_START, today: ctDay(now), changes: (rows.results || []).map(rowOut), handoffs, now: now.toISOString() };
}
export const BB_TZ = TZ;
