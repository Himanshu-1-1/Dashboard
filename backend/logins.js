/* Logins (Hemang, Dec 11, 2026: "a screen for user management"; his answers: Hemang, Mack and Himanshu manage them,
   a password is set by the manager for good, a person's tabs can be hidden, a person can be removed from the
   dashboard, and the shared passcode is retired once everyone has their own login).

   Who may open the dashboard used to be baked into the build from the DASH_USERS secret, and the backend never saw a
   password. Now this backend holds the people, their sessions and the key to the data:

   - A person signs in with their password. The browser turns it into a verifier (PBKDF2-SHA256, 600,000 rounds, see
     scripts/lock_kdf.mjs), so the password itself never leaves the browser; the backend keeps HMAC(pepper, verifier).
   - A sign-in starts a session: a random token the device keeps (kept for 12 hours when the person did not ask to stay
     signed in). Every call to this backend carries it, and every page load checks it.
   - The data is locked with the key for an epoch (scripts/lock_site.mjs asks /health which). A signed-in device gets
     that key from here. Removing someone, resetting a password, signing a person out of every device and retiring
     the shared passcode all move the epoch on, so the next build is locked with a key no signed-out device holds.
   - The shared passcode, while it is still open, signs in as Team: looks only, no settings.

   Nothing here touches Zoho or the dashboard's data. Every change is logged with who made it and when.

   Roles (Dec 11, 2026; backend/scope.js): each login is Sales, Accounting or Legal, or several. Sales, or a sales tab,
   gets all the data and the data key; anyone else is handed only the keys to their parts of the data. Narrowing what
   a person gets moves the epoch on, like removing them, so what their devices kept stops opening the next build. */
import { deviceOf } from './activity.js';
import { brandMeta, brandsFor, dropBrand } from './brand.js';
import { ROLES, ROLE_LABEL, PARTS, TAB_PARTS, ROLE_PARTS, rolesOf, scopeOf, narrowed, describeScope, tasksPart, payOf, PAY_PART, PAY_TAB, DEMO_ROLE, DEMO_PART, isDemoRole } from './scope.js';

const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
export const TEAM = 'Team';
export const DEPLOY = 'Deploy check';
/* `marks` (Dec 27, 2026): ticks a message or a wish off for everyone without being able to change Zoho (backend/marks.js
   LIGHT). Whoever changes Zoho has it already, so having `zoho` counts as having it. */
export const PERMS = ['zoho', 'marks', 'legal', 'activity', 'manage', 'views'];
export const PERM_LABEL = { zoho: 'Changes Zoho', marks: 'Marks things done', legal: 'Legal review', activity: 'Activity log', manage: 'Manages logins', views: 'Can change which tabs they see' };
const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;
const TAB_RE = /^[a-z][a-z0-9]{1,15}$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/;
const VERIFIER_RE = /^[A-Za-z0-9+/]{43}=$/;
const RESERVED = new Set([TEAM.toLowerCase(), DEPLOY.toLowerCase()]);
const SHORT_HOURS = 12;
const SEEN_EVERY_MS = 5 * 60000;
/* A wrong password is counted for everyone together (no address is kept): past FAIL_MAX in FAIL_WINDOW minutes,
   sign-in waits until the window ends. Devices already signed in are not affected. */
const FAIL_WINDOW = 15;
const FAIL_MAX = 30;
const KEEP_CLOSED_DAYS = 90;

export class LoginRefused extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; }
}

/* Whose settings are whose (Hemang, Dec 24, 2026: "Only me, Himanshu and Mack should be able to change settings for
   ourselves. Even if we give someone access, they should have a different checkbox"). The three are named in the
   backend's own configuration (LOGIN_OWNERS), never on the Logins screen, so nobody can be made one from the page.
   - One of the three changes any login, their own included.
   - Anyone else who manages logins changes other people's only: never their own, never one of the three's, never a
     login that can do or see more than theirs (a new password for it would let them sign in as that person), and they
     can never give what they do not have themselves.
   - "Can change which tabs they see" lets a person hide tabs they were given and bring them back (backend/prefs.js,
     hidden_tabs). It never adds a tab. */
const OWNERS = 'Hemang,Mack,Himanshu';
const ownerNames = (env) => str((env && env.LOGIN_OWNERS) || OWNERS).split(',').map((s) => s.trim()).filter(Boolean);
export const isOwner = (env, name) => ownerNames(env).some((n) => n.toLowerCase() === str(name).trim().toLowerCase());
const oneOf = (env) => { const n = ownerNames(env); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}`; };
const allOf = (env) => oneOf(env).replace(/ or (?=[^ ]+$)/, ' and ');
export const canChooseTabs = (env, who) => Boolean(who && !who.team && !who.deploy && !isDemoRole(who.roles) && (who.perms.has('views') || isOwner(env, who.name)));

/* ---------- keys (the same derivations as scripts/lock_kdf.mjs, with WebCrypto) ---------- */
const fromB64 = (s) => Uint8Array.from(atob(str(s)), (c) => c.charCodeAt(0));
const toB64 = (bytes) => { let out = ''; new Uint8Array(bytes).forEach((b) => { out += String.fromCharCode(b); }); return btoa(out); };
const b64url = (bytes) => toB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const rootOf = (env) => {
  let raw;
  try { raw = fromB64(env.DATA_ROOT); } catch (err) { raw = null; }
  if (!raw || raw.length !== 32) throw new LoginRefused(503, 'setup', 'Sign-in is not set up on the backend yet. Tell Hemang.');
  return raw;
};
const hmac = async (keyBytes, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), typeof data === 'string' ? enc.encode(data) : data));
export const sha256hex = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(str(s))));
export const dataKey = async (env, epoch) => toB64(await hmac(rootOf(env), 'cc-data-key-v1|' + Number(epoch)));
export const partKey = async (env, epoch, part) => toB64(await hmac(fromB64(await dataKey(env, epoch)), 'cc-part-key-v1|' + str(part)));
/* What a signed-in device is handed for an epoch: the data key, or for a login limited by role only its parts' keys.
   Every named login also gets the key to its own tasks part (backend/scope.js tasksPart) and no one else's: a full
   login's data key could work out any part key, but the page only ever asks for its own. */
const keysFor = async (env, epoch, view) => {
  const scope = view && view.scope;
  /* a demo login: the key to the made-up demo and to nothing else */
  if (scope && scope.demo) return { keys: { [DEMO_PART]: await partKey(env, epoch, DEMO_PART) } };
  const own = view && !view.team ? view.tasks : null;
  const keys = {};
  if (own) keys[own] = await partKey(env, epoch, own);
  /* payroll is never inside the whole data: a login that sees the Accounting tab is handed its key on top */
  if (view && !view.team && view.pay) keys[PAY_PART] = await partKey(env, epoch, PAY_PART);
  if (!scope || scope.full) return { key: await dataKey(env, epoch), keys };
  for (const p of scope.parts) keys[p] = await partKey(env, epoch, p);
  return { keys };
};
export const rootId = async (env) => hex(await crypto.subtle.digest('SHA-256', rootOf(env))).slice(0, 12);
const pepper = async (env) => hmac(rootOf(env), 'cc-signin-pepper-v1');
export const vhash = async (env, verifierB64) => hex(await hmac(await pepper(env), fromB64(verifierB64)));
const deployAuth = async (env) => b64url(await hmac(rootOf(env), 'cc-deploy-check-v1'));
/* A key worked out one way from the root for one use (the legal history's store key), never leaving this backend. */
export const rootKey = async (env, label) => hmac(rootOf(env), str(label));
/* The hourly ops job (scripts/ops_scan.mjs) proves itself with a value only MAIL_KEY leads to: it stores the reviews it
   makes of incoming documents here. It is not a login and opens nothing else. */
export const jobAuthOf = async (env) => b64url(await hmac(rootOf(env), 'cc-job-key-v1'));
export const isJob = async (req, env) => {
  const v = str(req.headers.get('x-cc-job')).trim();
  if (!v || v.length > 80 || !env.DATA_ROOT) return false;
  try { return sameStr(v, await jobAuthOf(env)); } catch (err) { return false; }
};
const sameStr = (a, b) => { const x = str(a); const y = str(b); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i += 1) d |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0); return d === 0; };
const newToken = () => { const a = new Uint8Array(32); crypto.getRandomValues(a); return b64url(a); };

/* ---------- state ---------- */
const stateGet = async (env, k) => { const r = await env.DB.prepare('SELECT v FROM login_state WHERE k = ?1').bind(k).first(); return r ? str(r.v) : null; };
const stateSet = (env, k, v) => env.DB.prepare('INSERT INTO login_state (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, str(v));
export const epochNow = async (env) => { const n = Number(await stateGet(env, 'epoch')); return Number.isInteger(n) && n >= 1 ? n : 1; };
const bumpEpoch = (env) => env.DB.prepare("INSERT INTO login_state (k, v) VALUES ('epoch', '2') ON CONFLICT(k) DO UPDATE SET v = CAST(CAST(v AS INTEGER) + 1 AS TEXT)");
/* The shared passcode: configured when the backend holds its verifier (TEAM_VHASH, from DASH_PASSCODE), open until a
   manager retires it. */
const teamState = async (env) => {
  const raw = await stateGet(env, 'team');
  let t = null;
  try { t = raw ? JSON.parse(raw) : null; } catch (err) { t = null; }
  const configured = /^[0-9a-f]{64}$/.test(str(env.TEAM_VHASH));
  return { configured, open: configured && !(t && t.retired_at), retired_at: t && t.retired_at ? str(t.retired_at) : null, retired_by: t && t.by ? str(t.by) : null };
};
export const teamOpen = async (env) => (await teamState(env)).open;
const log = (env, nowIso, by, action, target, detail) => env.DB.prepare('INSERT INTO login_log (at, by, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, by, action, target == null ? null : str(target), detail == null ? null : str(detail).slice(0, 300));

const list = (raw) => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.map(str) : null; } catch (err) { return null; } };
const permsOf = (raw) => (list(raw) || []).filter((p) => PERMS.includes(p));
const tabsOf = (raw) => (raw == null ? null : list(raw));
const userView = (env, name, perms, tabs, team, roles) => {
  const rs = rolesOf(roles);
  return { name, perms: [...perms], tabs: tabs || null, manage: perms.includes('manage'), owner: !team && isOwner(env, name), team: Boolean(team), roles: rs, scope: team ? { full: true, parts: [] } : scopeOf(rs, tabs || null), pay: !team && payOf(rs, tabs || null), tasks: team || isDemoRole(rs) ? null : tasksPart(name) };
};

/* ---------- who is asking ---------- */
/* Every request but /health and sign-in names a person (x-cc-user) and carries their session token (x-cc-auth). The
   deploy check carries a value only the deploy workflow can work out. Returns null for anything that does not hold. */
export async function identify(req, env, now) {
  const name = str(req.headers.get('x-cc-user')).trim();
  const auth = str(req.headers.get('x-cc-auth')).trim();
  if (!name || !auth || auth.length > 120) return null;
  if (name === DEPLOY) {
    if (!env.DATA_ROOT) return null;
    return sameStr(auth, await deployAuth(env)) ? { name: DEPLOY, id: -1, team: false, deploy: true, perms: new Set(), tabs: null, roles: [], scope: { full: true, parts: [] }, session: null } : null;
  }
  if (!TOKEN_RE.test(auth)) return null;
  const sid = await sha256hex(auth);
  const row = await env.DB.prepare('SELECT s.id, s.user_id, s.name, s.expires_at, s.revoked_at, s.last_seen, u.perms, u.tabs, u.removed_at, r.roles FROM sessions s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN user_roles r ON r.user_id = s.user_id WHERE s.id = ?1').bind(sid).first();
  if (!row || row.revoked_at || str(row.name) !== name) return null;
  if (row.expires_at && Date.parse(row.expires_at) <= now.getTime()) return null;
  if (Number(row.user_id) === 0) {
    if (!(await teamState(env)).open) return null;
    return { name: TEAM, id: 0, team: true, deploy: false, perms: new Set(), tabs: null, roles: ['sales'], scope: { full: true, parts: [] }, session: sid, lastSeen: str(row.last_seen) };
  }
  if (row.removed_at || row.perms == null) return null;
  const tabs = tabsOf(row.tabs);
  const roles = rolesOf(row.roles);
  return { name: str(row.name), id: Number(row.user_id), team: false, deploy: false, perms: new Set(permsOf(row.perms)), tabs, roles, scope: scopeOf(roles, tabs), pay: payOf(roles, tabs), session: sid, lastSeen: str(row.last_seen) };
}

/* Why a session no longer holds, so the page can say it plainly: the person was removed, the shared passcode was
   retired, or the device was signed out. */
export async function whySignedOut(req, env) {
  const auth = str(req.headers.get('x-cc-auth')).trim();
  if (!TOKEN_RE.test(auth)) return 'signed_out';
  const row = await env.DB.prepare('SELECT s.user_id, u.removed_at FROM sessions s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?1').bind(await sha256hex(auth)).first();
  if (!row) return 'signed_out';
  if (Number(row.user_id) === 0) return (await teamState(env)).open ? 'signed_out' : 'retired';
  return row.removed_at ? 'removed' : 'signed_out';
}

/* ---------- signing in ---------- */
const epochFor = async (env, asked) => epochFrom(await epochNow(env), asked);
const epochFrom = (now, asked) => {
  if (asked == null || asked === '') return now;
  const n = Number(asked);
  if (!Number.isInteger(n) || n < 1) throw new LoginRefused(400, 'bad', 'The request was not readable.');
  /* never a key for an epoch still to come: a device signed out later must not already hold it */
  if (n > now) throw new LoginRefused(409, 'epoch', 'This page is ahead of the sign-in service. Reload in a minute.');
  return n;
};
const failsNow = async (env, now) => {
  let f = null;
  try { f = JSON.parse((await stateGet(env, 'fails')) || 'null'); } catch (err) { f = null; }
  if (!f || !f.since || now.getTime() - Date.parse(f.since) > FAIL_WINDOW * 60000) return { since: now.toISOString(), n: 0 };
  return { since: str(f.since), n: Number(f.n) || 0 };
};

export async function signIn(env, now, req, body) {
  rootOf(env);
  const v = str(body && body.v);
  if (!VERIFIER_RE.test(v)) throw new LoginRefused(400, 'bad', 'The request was not readable.');
  const fails = await failsNow(env, now);
  if (fails.n >= FAIL_MAX) throw new LoginRefused(429, 'wait', 'Too many wrong passwords in the last few minutes. Try again in 15 minutes.');
  const vh = await vhash(env, v);
  const user = await env.DB.prepare('SELECT u.id, u.name, u.perms, u.tabs, r.roles FROM users u LEFT JOIN user_roles r ON r.user_id = u.id WHERE u.vhash = ?1 AND u.removed_at IS NULL').bind(vh).first();
  let team = false;
  if (!user) {
    const t = await teamState(env);
    if (t.open && sameStr(vh, env.TEAM_VHASH)) team = true;
    else {
      await stateSet(env, 'fails', JSON.stringify({ since: fails.since, n: fails.n + 1 })).run();
      throw new LoginRefused(401, 'wrong', 'That password didn’t open the dashboard. Check it and try again.');
    }
  }
  const epoch = await epochFor(env, body.epoch);
  const token = newToken();
  const nowIso = now.toISOString();
  const keep = body.remember !== false;
  const d = deviceOf(req.headers.get('user-agent'));
  const device = d.device === 'Not known' && d.browser === 'Not known' ? null : `${d.browser} on ${d.device}`;
  const closedBefore = new Date(now.getTime() - KEEP_CLOSED_DAYS * 86400000).toISOString();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id, user_id, name, created_at, last_seen, expires_at, device, revoked_at) VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, NULL)')
      .bind(await sha256hex(token), team ? 0 : Number(user.id), team ? TEAM : str(user.name), nowIso, keep ? null : new Date(now.getTime() + SHORT_HOURS * 3600000).toISOString(), device),
    /* sessions long signed out or run out are kept 90 days for the record, then dropped */
    env.DB.prepare('DELETE FROM sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?1) OR (expires_at IS NOT NULL AND expires_at < ?1)').bind(closedBefore),
  ]);
  const view = team ? userView(env, TEAM, [], null, true) : userView(env, str(user.name), permsOf(user.perms), tabsOf(user.tabs), false, user.roles);
  return { ok: true, token, user: view, ...(await keysFor(env, epoch, view)), epoch, epoch_now: await epochNow(env), remember: keep, brand: team ? null : await brandMeta(env, user.id, user.roles) };
}

/* A page load on a signed-in device: is the session still good, and the key for the build the page holds. */
export async function checkSession(env, now, who, body) {
  if (!who || who.deploy || !who.session) throw new LoginRefused(401, 'signed_out', 'Sign in again.');
  /* What this needs from the database is asked for together (Dec 26, 2026): each trip there and back takes about a tenth
     of a second, and a person waits for this answer every time the dashboard opens. */
  const late = !who.lastSeen || now.getTime() - Date.parse(who.lastSeen) > SEEN_EVERY_MS;
  const [current, brand] = await Promise.all([
    epochNow(env),
    who.team ? null : brandMeta(env, who.id, who.roles),
    late ? env.DB.prepare('UPDATE sessions SET last_seen = ?1 WHERE id = ?2').bind(now.toISOString(), who.session).run() : null,
  ]);
  const epoch = epochFrom(current, body && body.epoch);
  const view = userView(env, who.name, [...who.perms], who.tabs, who.team, who.roles);
  return { ok: true, user: view, ...(await keysFor(env, epoch, view)), epoch, epoch_now: current, brand };
}

export async function signOut(env, now, who) {
  if (who && who.session) await env.DB.prepare('UPDATE sessions SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL').bind(now.toISOString(), who.session).run();
  return { ok: true };
}

/* ---------- managing logins ---------- */
const mustManage = (who) => {
  if (!who || who.team || who.deploy || !who.perms.has('manage')) throw new LoginRefused(403, 'forbidden', 'Only someone who manages logins can do that.');
};
const cleanName = (v) => str(v).replace(/\s+/g, ' ').trim();
const cleanPerms = (v) => {
  if (!Array.isArray(v)) throw new LoginRefused(400, 'bad', 'Say what this person may do.');
  const out = [...new Set(v.map(str))];
  if (out.some((p) => !PERMS.includes(p))) throw new LoginRefused(400, 'bad', 'That is not something a login can be allowed to do.');
  return PERMS.filter((p) => out.includes(p));
};
const cleanTabs = (v) => {
  if (v == null) return null;
  if (!Array.isArray(v)) throw new LoginRefused(400, 'bad', 'The tabs were not readable.');
  const out = [...new Set(v.map(str))];
  if (!out.length) throw new LoginRefused(400, 'bad', 'Choose at least one tab, or every tab.');
  if (out.length > 40 || out.some((t) => !TAB_RE.test(t))) throw new LoginRefused(400, 'bad', 'The tabs were not readable.');
  return out;
};
/* null: not given (an update keeps the roles the person had). */
const cleanRoles = (v) => {
  if (v == null) return null;
  if (!Array.isArray(v)) throw new LoginRefused(400, 'bad', 'The roles were not readable.');
  const out = [...new Set(v.map(str))];
  if (!out.length) throw new LoginRefused(400, 'bad', 'Choose at least one role.');
  if (out.some((r) => !ROLES.includes(r))) throw new LoginRefused(400, 'bad', 'That is not a role a login can have.');
  return ROLES.filter((r) => out.includes(r));
};
/* A demo login stands alone: no second role and nothing it may change. */
const demoAlone = (roles, perms) => { if (roles.includes(DEMO_ROLE) && (roles.length > 1 || perms.length)) throw new LoginRefused(400, 'bad', 'A demo login opens the made-up demo only: it can hold no other role and nothing it may change.'); };
const describe = (perms, tabs, roles) => `${roles.map((r) => ROLE_LABEL[r]).join(' and ')}; ${perms.length ? perms.map((p) => PERM_LABEL[p]).join(', ') : 'Looks only'}; ${tabs ? `${tabs.length} tab${tabs.length === 1 ? '' : 's'}` : 'every tab'}; ${describeScope(scopeOf(roles, tabs))}${payOf(roles, tabs) ? ', with payroll' : ''}`;
/* What a login can do and see, and what of it another login does not have ('' when it has all of it). */
const reachOf = (perms, tabs, roles) => ({ perms: [...perms], tabs: Array.isArray(tabs) ? tabs : null, scope: scopeOf(roles, tabs), pay: payOf(roles, tabs) });
const holds = (perms, p) => perms.includes(p) || (p === 'marks' && perms.includes('zoho'));
const beyond = (mine, theirs) => {
  if (theirs.scope.demo) return '';
  const out = theirs.perms.filter((p) => !holds(mine.perms, p)).map((p) => `“${PERM_LABEL[p]}”`);
  if (theirs.pay && !mine.pay) out.push('the Accounting tab with payroll');
  if (!theirs.tabs && mine.tabs) out.push('every tab');
  else if (theirs.tabs && mine.tabs) { const n = theirs.tabs.filter((t) => t !== PAY_TAB && !mine.tabs.includes(t)).length; if (n) out.push(n === 1 ? 'a tab you don’t see' : `${n} tabs you don’t see`); }
  if (!mine.scope.full && (theirs.scope.full || theirs.scope.parts.some((p) => !mine.scope.parts.includes(p)))) out.push('data you don’t have');
  return out.length < 2 ? out.join('') : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`;
};
/* Why `who` may not change this login, or null. The Logins screen shows the same words on the row. */
const heldBack = (env, who, u) => {
  if (isOwner(env, who.name)) return null;
  if (str(u.name) === who.name) return { code: 'own', why: `Only ${allOf(env)} can change their own login. Ask one of them to change yours.` };
  if (isOwner(env, u.name)) return { code: 'owner', why: `${str(u.name)}’s login can be changed only by ${oneOf(env)}.` };
  const more = beyond(reachOf(who.perms, who.tabs, who.roles), reachOf(permsOf(u.perms), tabsOf(u.tabs), rolesOf(u.roles)));
  return more ? { code: 'more', why: `${str(u.name)} can do or see more than you can (${more}), so only ${oneOf(env)} can change this login.` } : null;
};
const mayChange = (env, who, u) => { const h = heldBack(env, who, u); if (h) throw new LoginRefused(403, h.code, h.why); };
const mayGive = (env, who, perms, tabs, roles) => {
  if (isOwner(env, who.name)) return;
  const more = beyond(reachOf(who.perms, who.tabs, who.roles), reachOf(perms, tabs, roles));
  if (more) throw new LoginRefused(403, 'give', `You can’t give ${more}, because your own login doesn’t have it. Ask ${oneOf(env)}.`);
};
const mayName = (env, who, name) => { if (isOwner(env, name) && !isOwner(env, who.name)) throw new LoginRefused(403, 'owner', `Only ${oneOf(env)} can set up a login called ${name}.`); };
const setRoles = (env, userId, roles, nowIso, by) => env.DB.prepare('INSERT INTO user_roles (user_id, roles, at, by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET roles = excluded.roles, at = excluded.at, by = excluded.by').bind(Number(userId), JSON.stringify(roles), nowIso, by);
const activeUser = async (env, id) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw new LoginRefused(400, 'bad', 'Which person?');
  const u = await env.DB.prepare('SELECT u.id, u.name, u.perms, u.tabs, u.vhash, r.roles FROM users u LEFT JOIN user_roles r ON r.user_id = u.id WHERE u.id = ?1 AND u.removed_at IS NULL').bind(n).first();
  if (!u) throw new LoginRefused(404, 'gone', 'That person is not on the list any more. Reload the list.');
  return u;
};
const managersLeft = async (env, exceptId) => {
  const rows = await env.DB.prepare('SELECT id, perms FROM users WHERE removed_at IS NULL').all();
  return (rows.results || []).filter((r) => Number(r.id) !== Number(exceptId) && permsOf(r.perms).includes('manage')).length;
};
const passwordFree = async (env, vh, exceptId) => {
  if (sameStr(vh, env.TEAM_VHASH)) return false;
  const r = await env.DB.prepare('SELECT id FROM users WHERE vhash = ?1').bind(vh).first();
  return !r || Number(r.id) === Number(exceptId);
};
const revokeAll = (env, userId, nowIso, keepSession) => env.DB.prepare('UPDATE sessions SET revoked_at = ?1 WHERE user_id = ?2 AND revoked_at IS NULL AND id != ?3').bind(nowIso, Number(userId), str(keepSession));

export async function listLogins(env, now, who) {
  mustManage(who);
  const nowIso = now.toISOString();
  const [users, sessions, logRows] = await env.DB.batch([
    env.DB.prepare('SELECT u.id, u.name, u.perms, u.tabs, u.created_at, u.created_by, u.pw_at, u.pw_by, u.removed_at, u.removed_by, r.roles FROM users u LEFT JOIN user_roles r ON r.user_id = u.id ORDER BY u.removed_at IS NOT NULL, u.name COLLATE NOCASE'),
    env.DB.prepare('SELECT id, user_id, device, created_at, last_seen, expires_at, revoked_at FROM sessions ORDER BY last_seen DESC'),
    env.DB.prepare('SELECT at, by, action, target, detail FROM login_log ORDER BY id DESC LIMIT 60'),
  ]);
  const live = (s) => !s.revoked_at && !(s.expires_at && s.expires_at <= nowIso);
  const byUser = new Map();
  (sessions.results || []).forEach((s) => {
    const k = Number(s.user_id);
    if (!byUser.has(k)) byUser.set(k, { devices: [], last: null });
    const b = byUser.get(k);
    if (!b.last || str(s.last_seen) > b.last) b.last = str(s.last_seen);
    if (live(s)) b.devices.push({ device: s.device ? str(s.device) : 'A browser', since: str(s.created_at), last_seen: str(s.last_seen), stays: !s.expires_at, this: s.id === who.session });
  });
  const brands = await brandsFor(env);
  const people = (users.results || []).map((u) => {
    const b = byUser.get(Number(u.id)) || { devices: [], last: null };
    const roles = rolesOf(u.roles);
    return {
      brand: !u.removed_at && isDemoRole(roles) ? brands.get(Number(u.id)) || null : null,
      id: Number(u.id), name: str(u.name), perms: permsOf(u.perms), tabs: tabsOf(u.tabs), roles, scope: scopeOf(roles, tabsOf(u.tabs)), pay: payOf(roles, tabsOf(u.tabs)), me: str(u.name) === who.name && !u.removed_at,
      owner: isOwner(env, u.name), held: u.removed_at ? null : (heldBack(env, who, u) || {}).why || null,
      created_at: str(u.created_at), created_by: str(u.created_by), pw_at: str(u.pw_at), pw_by: str(u.pw_by),
      removed_at: u.removed_at ? str(u.removed_at) : null, removed_by: u.removed_by ? str(u.removed_by) : null,
      devices: u.removed_at ? [] : b.devices, last_seen: b.last,
    };
  });
  const t = await teamState(env);
  const tb = byUser.get(0) || { devices: [], last: null };
  return {
    ok: true, me: who.name, people, perms: PERMS.map((k) => ({ key: k, label: PERM_LABEL[k] })),
    /* what this manager may give: everything for one of the three, otherwise what their own login has */
    give: isOwner(env, who.name) ? { all: true, owners: allOf(env) } : { all: false, owners: allOf(env), perms: PERMS.filter((p) => holds([...who.perms], p)), tabs: who.tabs || null, pay: Boolean(who.pay), full: !who.scope || Boolean(who.scope.full) },
    /* the rule the screen uses to say what data a person will get as the boxes are ticked (backend/scope.js) */
    roles: ROLES.map((k) => ({ key: k, label: ROLE_LABEL[k] })), rules: { parts: PARTS, tab_parts: TAB_PARTS, role_parts: ROLE_PARTS, pay_tab: PAY_TAB, pay_role: 'accounting', demo_role: DEMO_ROLE },
    team: { ...t, devices: t.open ? tb.devices.length : 0, last_seen: tb.last },
    log: (logRows.results || []).map((r) => ({ at: str(r.at), by: str(r.by), action: str(r.action), target: r.target == null ? null : str(r.target), detail: r.detail == null ? null : str(r.detail) })),
    epoch: await epochNow(env), now: nowIso,
  };
}

/* One change to the logins. `action` is the path's last part; what each needs is checked here, the rest refused.
   Returns the list as it now stands, plus `rotated` when the data key moves on at the next build. */
export async function changeLogin(env, now, who, action, body) {
  mustManage(who);
  rootOf(env);
  const b = body && typeof body === 'object' ? body : {};
  const nowIso = now.toISOString();
  let rotated = false;
  if (action === 'add') {
    const name = cleanName(b.name);
    if (!NAME_RE.test(name)) throw new LoginRefused(400, 'bad', 'Use letters for the name (40 characters at most).');
    if (RESERVED.has(name.toLowerCase())) throw new LoginRefused(400, 'bad', `${name} is a name the dashboard keeps for itself. Choose another.`);
    if (await env.DB.prepare('SELECT id FROM users WHERE name_key = ?1 AND removed_at IS NULL').bind(name.toLowerCase()).first()) throw new LoginRefused(409, 'taken', `${name} already has a login.`);
    if (!VERIFIER_RE.test(str(b.v))) throw new LoginRefused(400, 'bad', 'The password was not readable.');
    const perms = cleanPerms(b.perms);
    const tabs = cleanTabs(b.tabs);
    const roles = cleanRoles(b.roles) || ['sales'];
    demoAlone(roles, perms);
    mayName(env, who, name);
    mayGive(env, who, perms, tabs, roles);
    const vh = await vhash(env, b.v);
    if (!(await passwordFree(env, vh, null))) throw new LoginRefused(409, 'password', 'That password is already in use. Make another one.');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO users (name, name_key, vhash, perms, tabs, created_at, created_by, pw_at, pw_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6, ?7)')
        .bind(name, name.toLowerCase(), vh, JSON.stringify(perms), tabs ? JSON.stringify(tabs) : null, nowIso, who.name),
      env.DB.prepare('INSERT INTO user_roles (user_id, roles, at, by) SELECT id, ?2, ?3, ?4 FROM users WHERE name_key = ?1 AND removed_at IS NULL ON CONFLICT(user_id) DO UPDATE SET roles = excluded.roles, at = excluded.at, by = excluded.by')
        .bind(name.toLowerCase(), JSON.stringify(roles), nowIso, who.name),
      log(env, nowIso, who.name, 'add', name, describe(perms, tabs, roles)),
    ]);
  } else if (action === 'update') {
    const u = await activeUser(env, b.id);
    mayChange(env, who, u);
    const perms = cleanPerms(b.perms);
    const tabs = cleanTabs(b.tabs);
    const hadRoles = rolesOf(u.roles);
    const roles = cleanRoles(b.roles) || hadRoles;
    demoAlone(roles, perms);
    mayGive(env, who, perms, tabs, roles);
    const had = permsOf(u.perms);
    if (had.includes('manage') && !perms.includes('manage')) {
      if (str(u.name) === who.name) throw new LoginRefused(400, 'self', 'You can’t take away your own right to manage logins. Ask another manager.');
      if (!(await managersLeft(env, u.id))) throw new LoginRefused(400, 'last', `${u.name} is the last person who manages logins.`);
    }
    /* Giving someone less data than they had moves the data key on: their devices may hold the whole of the current
       build, and the next one must not open with anything they kept. */
    /* losing payroll counts as less data too: their devices hold the current build's payroll key */
    const less = narrowed(scopeOf(hadRoles, tabsOf(u.tabs)), scopeOf(roles, tabs)) || (payOf(hadRoles, tabsOf(u.tabs)) && !payOf(roles, tabs));
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET perms = ?1, tabs = ?2 WHERE id = ?3').bind(JSON.stringify(perms), tabs ? JSON.stringify(tabs) : null, Number(u.id)),
      setRoles(env, u.id, roles, nowIso, who.name),
      ...(less ? [bumpEpoch(env)] : []),
      log(env, nowIso, who.name, 'update', u.name, describe(perms, tabs, roles) + (less ? '; less data than before, so the data key moves on' : '')),
    ]);
    rotated = less;
  } else if (action === 'rename') {
    /* A demo login can be renamed (Hemang, Dec 21, 2026: a demo login was saved under the wrong name and there was no
       way to fix it). Only a demo login: a teammate's name keys their task list, their opening tab and the change log,
       so a teammate is removed and added again instead. Signs the demo login out, so its next visit shows the new name. */
    const u = await activeUser(env, b.id);
    if (!isDemoRole(u.roles)) throw new LoginRefused(400, 'bad', 'Only a demo login can be renamed. For a teammate, remove the login and add it again.');
    const name = cleanName(b.name);
    mayName(env, who, name);
    if (!NAME_RE.test(name)) throw new LoginRefused(400, 'bad', 'Use letters for the name (40 characters at most).');
    if (RESERVED.has(name.toLowerCase())) throw new LoginRefused(400, 'bad', `${name} is a name the dashboard keeps for itself. Choose another.`);
    if (name === str(u.name)) throw new LoginRefused(400, 'bad', 'That is already its name.');
    if (name.toLowerCase() !== str(u.name).toLowerCase() && await env.DB.prepare('SELECT id FROM users WHERE name_key = ?1 AND removed_at IS NULL').bind(name.toLowerCase()).first()) throw new LoginRefused(409, 'taken', `${name} already has a login.`);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET name = ?1, name_key = ?2 WHERE id = ?3').bind(name, name.toLowerCase(), Number(u.id)),
      revokeAll(env, u.id, nowIso, ''),
      log(env, nowIso, who.name, 'rename', name, `Renamed from ${str(u.name)}`),
    ]);
  } else if (action === 'password') {
    const u = await activeUser(env, b.id);
    mayChange(env, who, u);
    if (!VERIFIER_RE.test(str(b.v))) throw new LoginRefused(400, 'bad', 'The password was not readable.');
    const vh = await vhash(env, b.v);
    if (!(await passwordFree(env, vh, u.id))) throw new LoginRefused(409, 'password', 'That password is already in use. Make another one.');
    /* A demo login never held any of the real data, so signing it out or removing it leaves the data key alone. */
    const demo = isDemoRole(u.roles);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET vhash = ?1, pw_at = ?2, pw_by = ?3 WHERE id = ?4').bind(vh, nowIso, who.name, Number(u.id)),
      revokeAll(env, u.id, nowIso, str(u.name) === who.name ? who.session : ''),
      ...(demo ? [] : [bumpEpoch(env)]),
      log(env, nowIso, who.name, 'password', u.name, 'New password; signed out of every device'),
    ]);
    rotated = !demo;
  } else if (action === 'signout') {
    const u = await activeUser(env, b.id);
    /* signing your own other devices out takes nothing from anyone and gives you nothing: every manager may */
    if (str(u.name) !== who.name) mayChange(env, who, u);
    const demo = isDemoRole(u.roles);
    await env.DB.batch([
      revokeAll(env, u.id, nowIso, str(u.name) === who.name ? who.session : ''),
      ...(demo ? [] : [bumpEpoch(env)]),
      log(env, nowIso, who.name, 'signout', u.name, str(u.name) === who.name ? 'Signed out of every other device' : 'Signed out of every device'),
    ]);
    rotated = !demo;
  } else if (action === 'remove') {
    const u = await activeUser(env, b.id);
    if (str(u.name) === who.name) throw new LoginRefused(400, 'self', 'You can’t remove your own login. Ask another manager.');
    mayChange(env, who, u);
    if (permsOf(u.perms).includes('manage') && !(await managersLeft(env, u.id))) throw new LoginRefused(400, 'last', `${u.name} is the last person who manages logins.`);
    const demo = isDemoRole(u.roles);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET removed_at = ?1, removed_by = ?2, vhash = NULL WHERE id = ?3').bind(nowIso, who.name, Number(u.id)),
      revokeAll(env, u.id, nowIso, ''),
      dropBrand(env, u.id),
      ...(demo ? [] : [bumpEpoch(env)]),
      log(env, nowIso, who.name, 'remove', u.name, 'Removed; signed out of every device'),
    ]);
    rotated = !demo;
  } else if (action === 'retire-team') {
    const t = await teamState(env);
    if (!t.configured) throw new LoginRefused(400, 'bad', 'There is no shared passcode to retire.');
    if (!t.open) throw new LoginRefused(409, 'done', 'The shared passcode is already retired.');
    await env.DB.batch([
      stateSet(env, 'team', JSON.stringify({ retired_at: nowIso, by: who.name })),
      revokeAll(env, 0, nowIso, ''),
      bumpEpoch(env),
      log(env, nowIso, who.name, 'retire', TEAM, 'The shared passcode no longer opens the dashboard'),
    ]);
    rotated = true;
  } else {
    throw new LoginRefused(404, 'bad', 'Not found.');
  }
  return { ...(await listLogins(env, now, who)), rotated };
}
