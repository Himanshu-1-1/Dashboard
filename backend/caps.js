/* Capabilities Claude adds to a company's Zoho Account (Hemang, Dec 18, 2026: "Directly update don't wait for approval",
   then: it never overwrites, it can add things at the bottom, Capability Confidence reads Inferred by Claude, every write
   is logged and can be undone).

   The daily drafts job (scripts/fn_drafts.mjs) reads each person's conversations and, where they or their firm could
   deliver work for our clients, sends what it found here with the job's own proof (backend/logins.js isJob). This file
   rereads the Account from Zoho, adds only what is not there yet, and writes it:
     Capability Areas      - values from the Zoho picklist that the Account does not carry yet, added to the ones it does
     Skills and Tools      - terms the field does not mention yet, on a new line at the bottom, marked as Claude's
     Capability Notes      - one line at the bottom saying what they offer and from whose conversations
     Capability Confidence - Inferred by Claude, only when it is empty or Not recorded; a person's judgment is never replaced
   Nothing is removed or rewritten. Each Account written is one row in the changes log, under "Claude (daily review)",
   and a person allowed to change Zoho can undo it from the dashboard while Zoho still holds what was written. */

import { ChangeRefused, begin, finish, loadChange, readRecord, rowOut, zoho, zohoRow, zohoWhy, zohoReady, ctDay } from './zoho.js';

export const CAPS_KIND = 'acct_caps';
export const CAPS_BY = 'Claude (daily review)';
export const CONF = 'Inferred by Claude';
export const AREAS = ['Tech Strategy & Advisory', 'Program & Project Mgmt', 'Lean, Process, Fractional', 'Custom Software', 'Integration & Automation', 'ERP & CRM Platforms', 'Enterprise AI', 'Data & Analytics', 'QA & Test Automation', 'Security & Compliance', 'IT Infrastructure/Network', 'Cloud & DevOps', 'Design & UX', 'Marketing & Content', 'Sales & Business Dev', 'Recruiting & Staffing', 'Accounting, Tax & Finance', 'Legal', 'Healthcare Domain', 'Insurance & Fin Services', 'Manufacturing Domain', 'Logistics Domain'];
const FIELDS = ['Capability_Areas', 'Skills_Tools', 'Capability_Notes', 'Capability_Confidence'];
const SPEC = { module: 'Accounts', field: 'Capabilities', label: 'Capabilities' };
const TEXT_MAX = 2000; /* both text fields are small text areas in Zoho */
const ZID_RE = /^[0-9]{6,24}$/;
const str = (v) => (v == null ? '' : String(v));
const clean = (v, n) => str(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const perDay = (env) => { const n = Number(env.CAPS_PER_DAY); return Number.isFinite(n) && n > 0 ? Math.round(n) : 150; };

/* the four fields as one comparable value: empty is null, areas are a sorted list */
export const normCaps = (rec) => {
  const areas = (Array.isArray(rec.Capability_Areas) ? rec.Capability_Areas : str(rec.Capability_Areas) ? str(rec.Capability_Areas).split(';') : []).map((x) => str(x).trim()).filter(Boolean).sort();
  const t = (v) => (str(v).trim() ? str(v).replace(/\r\n/g, '\n').trim() : null);
  const conf = t(rec.Capability_Confidence);
  return { Capability_Areas: areas, Skills_Tools: t(rec.Skills_Tools), Capability_Notes: t(rec.Capability_Notes), Capability_Confidence: conf === '-None-' ? null : conf };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const has = (hay, term) => str(hay).toLowerCase().includes(str(term).toLowerCase());

/* What the Account would hold once Claude's additions are on it, or null when there is nothing new to add. */
export function mergeCaps(cur, add, stamp) {
  const next = { ...cur, Capability_Areas: [...cur.Capability_Areas] };
  const areas = (Array.isArray(add.areas) ? add.areas : []).map(str).filter((a) => AREAS.includes(a) && !next.Capability_Areas.includes(a));
  next.Capability_Areas = [...next.Capability_Areas, ...new Set(areas)].sort();
  const terms = [...new Set((Array.isArray(add.skills) ? add.skills : []).map((x) => clean(x, 40)).filter((x) => x.length >= 2))].filter((x) => !has(cur.Skills_Tools, x)).slice(0, 15);
  if (terms.length) {
    const line = `Added by Claude, ${stamp}: ${terms.join(', ')}`;
    const v = cur.Skills_Tools ? cur.Skills_Tools + '\n' + line : line;
    if (v.length <= TEXT_MAX) next.Skills_Tools = v;
  }
  const note = clean(add.note, 400);
  if (note && !has(cur.Capability_Notes, note)) {
    const line = `Claude, ${stamp}: ${note}`;
    const v = cur.Capability_Notes ? cur.Capability_Notes + '\n' + line : line;
    if (v.length <= TEXT_MAX) next.Capability_Notes = v;
  }
  const changedAny = !same({ ...next, Capability_Confidence: null }, { ...cur, Capability_Confidence: null });
  if (!changedAny) return null;
  if (!cur.Capability_Confidence || cur.Capability_Confidence === 'Not recorded') next.Capability_Confidence = CONF;
  return next;
}

const toZoho = (v) => ({ Capability_Areas: v.Capability_Areas, Skills_Tools: v.Skills_Tools, Capability_Notes: v.Capability_Notes, Capability_Confidence: v.Capability_Confidence });
const stampOf = (now) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }).format(now);
/* Zoho's answer to a token that cannot touch Accounts: no point in trying the rest of the list today */
const scopeRefusal = (row) => /OAUTH_SCOPE_MISMATCH|NO_PERMISSION|INVALID_TOKEN|AUTHENTICATION_FAILURE/i.test(str(row && row.code));

/* POST /caps/auto (the job's proof only). items: [{ account_id, areas, skills, note }] */
export async function saveCaps(env, now, body) {
  if (!zohoReady(env)) throw new ChangeRefused(503, 'zoho', 'The connection to Zoho is not set up yet.');
  const items = Array.isArray(body && body.items) ? body.items.slice(0, 60) : [];
  const out = { ok: true, written: 0, nothing_new: 0, skipped: 0, failed: 0, stopped: null, limit: false, changes: [], results: [] };
  const done = await env.DB.prepare('SELECT COUNT(*) AS n FROM changes WHERE kind = ?1 AND day = ?2').bind(CAPS_KIND, ctDay(now)).first();
  let left = perDay(env) - Number((done && done.n) || 0);
  const who = { name: CAPS_BY };
  const stamp = stampOf(now);
  for (const it of items) {
    const id = str(it && it.account_id);
    if (!ZID_RE.test(id)) { out.skipped += 1; out.results.push({ account_id: id, r: 'skipped' }); continue; }
    if (left <= 0) { out.limit = true; break; }
    let rec;
    try { rec = await readRecord(env, now, { module: 'Accounts', field: 'Capability_Areas' }, id, FIELDS); } catch (err) {
      if (err instanceof ChangeRefused && err.code === 'gone') { out.skipped += 1; out.results.push({ account_id: id, r: 'skipped' }); continue; }
      out.failed += 1; out.stopped = 'Zoho did not answer while reading an Account'; break;
    }
    const cur = normCaps(rec);
    const next = mergeCaps(cur, it, stamp);
    if (!next) { out.nothing_new += 1; out.results.push({ account_id: id, r: 'nothing_new' }); continue; }
    const logId = await begin(env, now, who, CAPS_KIND, SPEC, id, null, cur, next, null, null);
    let r;
    try { r = await zoho(env, now, 'PUT', `/Accounts/${id}`, { data: [{ id, ...toZoho(next) }] }); } catch (err) {
      await finish(env, logId, 'pending', 'no answer from Zoho');
      out.failed += 1; out.stopped = 'Zoho did not answer'; break;
    }
    const row = zohoRow(r);
    if (!row || str(row.code) !== 'SUCCESS') {
      await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
      out.failed += 1; out.results.push({ account_id: id, r: 'failed' });
      if (scopeRefusal(row)) { out.stopped = `Zoho refused writes to Accounts (${zohoWhy(row)})`; break; }
      continue;
    }
    await finish(env, logId, 'done', null);
    out.written += 1; left -= 1;
    out.changes.push(Number(logId)); out.results.push({ account_id: id, r: 'written' });
  }
  return out;
}

/* Undo of one Account's additions: only while Zoho still holds exactly what Claude wrote. */
export async function undoCaps(env, now, who, c) {
  if (c.undo_of != null) throw new ChangeRefused(400, 'bad', 'That entry is itself an undo.');
  if (c.undone_by != null) throw new ChangeRefused(409, 'bad', 'That change was already undone.');
  const made = JSON.parse(c.new); const before = c.old == null ? null : JSON.parse(c.old);
  if (!before) throw new ChangeRefused(400, 'bad', 'That change has no earlier value on record.');
  const id = str(c.record);
  const rec = await readRecord(env, now, { module: 'Accounts', field: 'Capability_Areas' }, id, FIELDS);
  const cur = normCaps(rec);
  if (!same(cur, made)) throw new ChangeRefused(409, 'moved', 'The capabilities on this Account have changed in Zoho since Claude added to them, so this cannot be undone from here. Edit them in Zoho.', { current: cur });
  const logId = await begin(env, now, who, CAPS_KIND, SPEC, id, null, cur, before, null, Number(c.id));
  let r;
  try { r = await zoho(env, now, 'PUT', `/Accounts/${id}`, { data: [{ id, ...toZoho(before) }] }); } catch (err) {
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
    env.DB.prepare('UPDATE changes SET undone_by = ?2 WHERE id = ?1').bind(Number(c.id), logId),
  ]);
  return { ok: true, change: rowOut(await loadChange(env, logId)), undid: Number(c.id) };
}
