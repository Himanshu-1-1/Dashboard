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
   - Logged in `changes` before the call to Zoho and closed after it. */

import { ChangeRefused, zoho, zohoRow, zohoWhy, rowOut, begin, finish, loadChange, ctDay, text, B2B_TAG } from './zoho.js';
import { findContact, accountFor, linkedinOf, search } from './boxbyte.js';

const str = (v) => (v == null ? '' : String(v));
const ZID_RE = /^[0-9]{6,24}$/;
const EMAIL_RE = /^[^\s@<>"(),;:]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
export const NEW_PRIORITY = ['1', '3', '5', '9'];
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

  const made = { first, last, company: company || null, linkedin: li ? li.url : null, email: email || null, b2b, tag: b2b ? tag : null, priority, owner };
  const logId = await begin(env, now, who, 'contact_create', { module: 'Contacts', field: 'create' }, '', null, undefined, made, key, null);
  let account = null; let r;
  try {
    if (company) account = await accountFor(env, now, who, company, 'for a contact the team talks with on LinkedIn');
    const data = {
      First_Name: first, Last_Name: last,
      Description: `Added from the dashboard by ${who.name} on ${dayF(ctDay(now))}: the team talks with them on LinkedIn${inbox.length ? ' (' + inbox.map((a) => INBOX[a]).join(' and ') + ' inbox)' : ''} and the Chief of Staff bot found no Zoho record.`,
    };
    if (li) data.LinkedIn = li.url;
    if (email) data.Email = email;
    if (account) data.Account_Name = { id: account.id };
    if (b2b) data.Tag = [{ name: tag }];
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
  return { ok: true, change: rowOut(await loadChange(env, logId)), record: newId, account: account ? { id: account.id, name: account.name, created: account.created } : null };
}
