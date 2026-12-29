/* Who signed up for the free demo (free-demo/, Hemang, Dec 29, 2026: "we get their names and email IDs first"), for the
   team's list on the ICP Prospecting tab (artifact/free-demo.js).

   The free demo runs as a Worker of its own with a database of its own. This reads that database (binding FREE_DB) and
   writes only two things to it: the Zoho contact a teammate made of somebody, and a removal. It is read here, and not
   by the public Worker, so there is no route a stranger could ask for the list.

   Routes (backend/worker.js):
     GET  /free-demo                 everybody who signed up, newest first: a login that holds all the data
     POST /free-demo/remove  {id}    takes somebody off with everything kept of them: a login that manages logins */
import { isFull } from './scope.js';

const str = (v) => (v == null ? '' : String(v));
const LIMIT = 500;
export class FreeDemoRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const refuse = (status, code, message) => new FreeDemoRefused(status, code, message);
const mustSee = (who) => { if (!who || who.team || who.deploy || !isFull(who)) throw refuse(403, 'forbidden', 'The free demo’s sign-ups are for logins that hold all the data.'); };
const mayRemove = (who) => Boolean(who && !who.team && !who.deploy && who.perms && who.perms.has('manage'));

export async function listSignups(env, who) {
  mustSee(who);
  let rows = null;
  /* until the free demo has been deployed there is no database, or none with tables: nobody has signed up */
  try { rows = env.FREE_DB ? (await env.FREE_DB.prepare(`SELECT id, name, email, firm, site, how, typed, first_at, asked_at, opened_at, seen_at, visits, secs, changes, books, logo IS NOT NULL AS logo, zoho, zoho_by FROM visitors ORDER BY asked_at DESC LIMIT ${LIMIT}`).all()).results || [] : null; } catch (err) { rows = null; }
  return {
    ok: true, on: rows !== null, can_remove: mayRemove(who),
    people: (rows || []).map((r) => ({ id: Number(r.id), name: str(r.name), email: str(r.email), firm: r.firm ? str(r.firm) : null, site: r.site ? str(r.site) : null, how: r.how ? str(r.how) : null, typed: r.typed ? str(r.typed) : null,
      first: str(r.first_at), asked: str(r.asked_at), opened: r.opened_at ? str(r.opened_at) : null, seen: r.seen_at ? str(r.seen_at) : null, visits: Number(r.visits) || 0, secs: Number(r.secs) || 0, changes: Number(r.changes) || 0, books: Number(r.books) || 0, logo: Boolean(r.logo), zoho: r.zoho ? str(r.zoho) : null, zoho_by: r.zoho_by ? str(r.zoho_by) : null })),
  };
}
const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw refuse(400, 'bad', 'Which sign-up?'); return n; };
const gone = () => refuse(404, 'gone', 'That sign-up is not on the list any more. Reload the page.');

export async function removeSignup(env, who, body) {
  if (!mayRemove(who)) throw refuse(403, 'forbidden', 'Only someone who manages logins can remove a sign-up.');
  const id = idOf(body && body.id);
  const row = env.FREE_DB ? await env.FREE_DB.prepare('SELECT id FROM visitors WHERE id = ?1').bind(id).first() : null;
  if (!row) throw gone();
  await env.FREE_DB.batch(['DELETE FROM sessions WHERE visitor = ?1', 'DELETE FROM passes WHERE visitor = ?1', 'DELETE FROM visitors WHERE id = ?1'].map((sql) => env.FREE_DB.prepare(sql).bind(id)));
  return { ok: true, id };
}

/* One sign-up, for the contact a teammate is making of them (backend/newcontact.js), and the mark that it was made. */
export async function signupOf(env, who, id) {
  mustSee(who);
  const row = env.FREE_DB ? await env.FREE_DB.prepare('SELECT id, first_at, how, typed, zoho FROM visitors WHERE id = ?1').bind(idOf(id)).first() : null;
  if (!row) throw gone();
  return { id: Number(row.id), at: str(row.first_at), how: str(row.how), typed: str(row.typed), zoho: row.zoho ? str(row.zoho) : null };
}
export const markAdded = (env, id, zid, name) => env.FREE_DB.prepare('UPDATE visitors SET zoho = ?2, zoho_by = ?3 WHERE id = ?1').bind(Number(id), str(zid), str(name)).run();
