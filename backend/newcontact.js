/* A new Zoho Contact for someone the team talks with on LinkedIn who is not in Zoho (Hemang, Dec 22, 2026: the
   Chief of Staff bot's Not in Zoho list gets a one-click Add to Zoho, confirmed first). Change kind contact_create,
   through POST /changes like every other change, for a login that may change Zoho.

   His answers that day: name, company, LinkedIn and email, with the B2B tag and Priority 5 offered and the CRM owner
   left empty, all three editable in the dialog before it writes, so a contact can also go in with none of them.
   What holds whatever the page sends:
   - Zoho is searched first for the same LinkedIn profile, the same full name and the same email address. A match is
     refused with its record id, so the person opens it instead of making a second record. Leads are not searched.
   - The company's Account is found by its exact name or created.
   - Nothing is deleted and a created contact cannot be removed from here, like a deal made from here.
   - Logged in `changes` before the call to Zoho and closed after it.

   Somebody who signed up for the free demo is added the same way (Dec 29, 2026; `demo` is their number on that list,
   artifact/free-demo.js). What Zoho is told about them, when they signed up and how they sell, is read from the free
   demo's own database here and never taken from the page. They may go in with the ICP tag instead of the B2B tag. */

import { ChangeRefused, zoho, zohoRow, zohoWhy, rowOut, begin, finish, loadChange, ctDay, text, B2B_TAG, readRecord } from './zoho.js';
import { findContact, accountFor, linkedinOf, search } from './boxbyte.js';
import { FreeDemoRefused, markAdded, signupOf } from './freedemo.js';

const str = (v) => (v == null ? '' : String(v));
const ZID_RE = /^[0-9]{6,24}$/;
const EMAIL_RE = /^[^\s@<>"(),;:]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
export const NEW_PRIORITY = ['1', '3', '5', '9'];
export const ICP_TAG = '2026ICP';
const INBOX = { mack: 'Mack’s', shruti: 'Shruti’s' };
const dayF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

export async function createContact(env, now, who, value, key, F) {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const first = text(v.first, 60, 'The first name', 1);
  const last = text(v.last, 80, 'The last name', 1);
  const company = text(v.company, 120, 'The company');
  const li = linkedinOf(v.linkedin, false);
  const email = str(v.email).trim();
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) throw new ChangeRefused(400, 'bad', 'That email address is not readable.');
  const priority = v.priority == null || v.priority === '' ? null : str(v.priority);
  if (priority && !NEW_PRIORITY.includes(priority)) throw new ChangeRefused(400, 'bad', 'Priority for a new contact is 1, 3, 5 or 9.');
  const owner = v.owner == null || v.owner === '' ? null : str(v.owner);
  if (owner && !F.assigned.includes(owner)) throw new ChangeRefused(400, 'bad', 'That is not one of the Assigned names.');
  const b2b = v.b2b === true;
  const inbox = Array.isArray(v.inbox) ? v.inbox.map(str).filter((a) => INBOX[a]) : [];
  const tag = str(env.B2B_TAG) || B2B_TAG;
  const icp = v.icp === true;
  let demo = null;
  if (v.demo != null) {
    try { demo = await signupOf(env, who, v.demo); } catch (err) { if (err instanceof FreeDemoRefused) throw new ChangeRefused(err.status, err.code, err.message); throw err; }
    if (demo.zoho) throw new ChangeRefused(409, 'exists', 'They were added to Zoho already, so nothing was added. Open that record instead.', { record: demo.zoho });
  }

  let dup = await findContact(env, now, first, last, li ? li.slug : null, null);
  if (!dup && email) {
    const rows = await search(env, now, 'Contacts', `email=${encodeURIComponent(email)}&fields=First_Name,Last_Name&per_page=10`);
    dup = rows[0] || null;
  }
  if (dup) {
    const nm = [str(dup.First_Name), str(dup.Last_Name)].filter(Boolean).join(' ') || 'This person';
    throw new ChangeRefused(409, 'exists', `${nm} is already a contact in Zoho, so nothing was added. Open that record instead.`, { record: str(dup.id) });
  }
  const twin = await env.DB.prepare("SELECT id, record, new FROM changes WHERE kind = 'contact_create' AND state IN ('done', 'pending') AND at >= ?1 ORDER BY id DESC LIMIT 200").bind(new Date(now.getTime() - 86400000).toISOString()).all();
  const again = (twin.results || []).find((r) => { try { const n = JSON.parse(r.new); return str(n.first).toLowerCase() === first.toLowerCase() && str(n.last).toLowerCase() === last.toLowerCase(); } catch (err) { return false; } });
  if (again) throw new ChangeRefused(409, 'exists', `${first} ${last} was already added from the dashboard today.`, { record: str(again.record) || null });

  const made = { first, last, company: company || null, linkedin: li ? li.url : null, email: email || null, b2b, tag: b2b ? tag : null, priority, owner, ...(icp ? { icp } : {}), ...(demo ? { demo: demo.id } : {}) };
  const logId = await begin(env, now, who, 'contact_create', { module: 'Contacts', field: 'create' }, '', null, undefined, made, key, null);
  let account = null; let r;
  try {
    if (company) account = await accountFor(env, now, who, company, demo ? 'for a contact who signed up for the free demo' : 'for a contact the team talks with on LinkedIn');
    const from = `Added from the dashboard by ${who.name} on ${dayF(ctDay(now))}: `;
    const data = {
      First_Name: first, Last_Name: last,
      Description: demo ? `${from}they signed up for the free demo on ${dayF(ctDay(new Date(demo.at)))}.${demo.how ? ` How they sell: ${demo.how}.` : ''}${demo.typed ? ` In their words: ${demo.typed}` : ''}`.slice(0, 1500)
        : `${from}the team talks with them on LinkedIn${inbox.length ? ' (' + inbox.map((a) => INBOX[a]).join(' and ') + ' inbox)' : ''} and the Chief of Staff bot found no Zoho record.`,
    };
    if (li) data.LinkedIn = li.url;
    if (email) data.Email = email;
    if (account) data.Account_Name = { id: account.id };
    if (b2b || icp) data.Tag = [...(b2b ? [tag] : []), ...(icp ? [ICP_TAG] : [])].map((name) => ({ name }));
    if (priority) data.Priority = priority;
    if (owner) data.Assigned = owner;
    r = await zoho(env, now, 'POST', '/Contacts', { data: [data], trigger: [] });
  } catch (err) {
    await finish(env, logId, err instanceof ChangeRefused && /refused|Nothing was/.test(err.message) ? 'failed' : 'pending', str(err.message).slice(0, 120));
    throw err;
  }
  const row = zohoRow(r); const newId = row && row.details ? str(row.details.id) : '';
  if (!row || str(row.code) !== 'SUCCESS' || !ZID_RE.test(newId)) {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the new contact: ${zohoWhy(row)}. Nothing was created.`);
  }
  await finish(env, logId, 'done', null, newId);
  /* the contact stands whether or not the list could be told */
  if (demo) { try { await markAdded(env, demo.id, newId, who.name); } catch (err) { /* it shows as in Zoho once the page finds their email there */ } }
  return { ok: true, change: rowOut(await loadChange(env, logId)), record: newId, account: account ? { id: account.id, name: account.name, created: account.created } : null };
}

/* ---------- link a LinkedIn person to a contact already in Zoho ----------
   Hemang, Dec 22, 2026: the Not in Zoho list also offers Link to existing contact. His answer: write their LinkedIn
   profile so the bot matches them on its next run, and their email and phone only into fields that are empty;
   never overwrite anything. Change kind contact_link, one record, logged, and undone by emptying again exactly the
   fields it filled, only while Zoho still holds what it wrote.
   - A contact that already holds a different LinkedIn profile is refused: linking could not make the bot match.
   - A LinkedIn profile already on another contact is refused, naming that record.
   - Email goes to the first empty one of Email, Additional Email 1, Additional Email 2, and only when the address is
     on none of the contact's email fields. Phone goes to Phone, else Mobile, when both are not already that number. */
const LINK_FIELDS = ['First_Name', 'Last_Name', 'LinkedIn', 'Email', 'Personal_Email', 'Additional_Email_1', 'Additional_Email_2', 'Phone', 'Mobile'];
const EMAIL_SLOTS = ['Email', 'Additional_Email_1', 'Additional_Email_2'];
const PHONE_RE = /^\+?[0-9][0-9 ().-]{5,23}$/;
const digits = (v) => str(v).replace(/\D/g, '');
const blank = (v) => v == null || str(v).trim() === '';
const LINK_SPEC = { module: 'Contacts', field: 'link', label: 'The link' };

export async function linkContact(env, now, who, id, value, key) {
  if (!ZID_RE.test(id)) throw new ChangeRefused(400, 'bad', 'Pick the contact to link them to.');
  const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const li = linkedinOf(v.linkedin, false);
  const email = str(v.email).trim();
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) throw new ChangeRefused(400, 'bad', 'That email address is not readable.');
  const phone = str(v.phone).trim();
  if (phone && !PHONE_RE.test(phone)) throw new ChangeRefused(400, 'bad', 'That phone number is not readable.');
  if (!li && !email && !phone) throw new ChangeRefused(400, 'bad', 'There is no LinkedIn profile, email or phone to write onto the contact.');

  const rec = await readRecord(env, now, { module: 'Contacts', field: 'LinkedIn' }, id, LINK_FIELDS);
  const nm = [str(rec.First_Name), str(rec.Last_Name)].filter(Boolean).join(' ') || 'That contact';
  const data = {}; const old = {}; const skipped = [];
  if (li) {
    const cur = blank(rec.LinkedIn) ? null : (() => { try { return linkedinOf(rec.LinkedIn, false); } catch (err) { return { slug: '?' }; } })();
    if (cur && cur.slug !== li.slug) throw new ChangeRefused(409, 'linkedin_differs', `${nm} already has a different LinkedIn profile in Zoho, so linking would not let the bot match them. Nothing was changed. Check which profile is right in Zoho.`, { current: str(rec.LinkedIn) });
    if (!cur) {
      const other = await findContact(env, now, null, null, li.slug, id);
      if (other) throw new ChangeRefused(409, 'exists', `That LinkedIn profile is already on another contact in Zoho, ${[str(other.First_Name), str(other.Last_Name)].filter(Boolean).join(' ')}. Nothing was changed.`, { record: str(other.id) });
      data.LinkedIn = li.url; old.LinkedIn = null;
    }
  }
  if (email) {
    const have = ['Email', 'Personal_Email', 'Additional_Email_1', 'Additional_Email_2'].some((f) => str(rec[f]).trim().toLowerCase() === email.toLowerCase());
    const slot = have ? null : EMAIL_SLOTS.find((f) => blank(rec[f]));
    if (slot) { data[slot] = email; old[slot] = null; } else if (!have) skipped.push('email (no empty email field)');
  }
  if (phone) {
    const have = ['Phone', 'Mobile'].some((f) => digits(rec[f]) && digits(rec[f]) === digits(phone));
    const slot = have ? null : ['Phone', 'Mobile'].find((f) => blank(rec[f]));
    if (slot) { data[slot] = phone; old[slot] = null; } else if (!have) skipped.push('phone (no empty phone field)');
  }
  if (!Object.keys(data).length) throw new ChangeRefused(409, 'nothing', `${nm} already holds this LinkedIn profile, email and phone, or has no empty field for them. Nothing was changed.`, { record: id });

  const logId = await begin(env, now, who, 'contact_link', LINK_SPEC, id, nm, old, data, key, null);
  let r;
  try { r = await zoho(env, now, 'PUT', `/Contacts/${id}`, { data: [{ id, ...data }], trigger: [] }); } catch (err) {
    await finish(env, logId, 'pending', 'no answer from Zoho');
    throw err;
  }
  const row = zohoRow(r);
  if (!row || str(row.code) !== 'SUCCESS') {
    await finish(env, logId, 'failed', zohoWhy(row).slice(0, 120));
    throw new ChangeRefused(502, 'zoho', `Zoho refused the link: ${zohoWhy(row)}. Nothing was changed.`);
  }
  await finish(env, logId, 'done', null, id);
  return { ok: true, change: rowOut(await loadChange(env, logId)), record: id, name: nm, wrote: Object.keys(data), skipped };
}

export async function undoLink(env, now, who, c) {
  if (c.undo_of != null) throw new ChangeRefused(400, 'bad', 'That entry is itself an undo.');
  if (c.undone_by != null) throw new ChangeRefused(409, 'bad', 'That change was already undone.');
  const made = JSON.parse(c.new) || {};
  const id = str(c.record);
  const rec = await readRecord(env, now, { module: 'Contacts', field: 'LinkedIn' }, id, LINK_FIELDS);
  const moved = Object.keys(made).filter((f) => (f === 'LinkedIn' ? (slugOfSafe(rec[f]) !== slugOfSafe(made[f])) : str(rec[f]).trim().toLowerCase() !== str(made[f]).trim().toLowerCase()));
  if (moved.length) throw new ChangeRefused(409, 'moved', 'The contact has changed in Zoho since it was linked, so this cannot be undone from here. Edit it in Zoho.');
  const back = Object.fromEntries(Object.keys(made).map((f) => [f, null]));
  const logId = await begin(env, now, who, 'contact_link', LINK_SPEC, id, c.about == null ? null : str(c.about), made, back, null, Number(c.id));
  let r;
  try { r = await zoho(env, now, 'PUT', `/Contacts/${id}`, { data: [{ id, ...back }], trigger: [] }); } catch (err) {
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
const slugOfSafe = (v) => { try { const s = linkedinOf(v, false); return s ? s.slug : ''; } catch (err) { return str(v); } };
