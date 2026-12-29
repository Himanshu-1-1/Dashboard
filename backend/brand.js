/* A demo login's own look (Hemang, Dec 16, 2026): the prospect's logo, their company's name and one accent color, so
   the demo they open reads as theirs. Set on the Logins screen by someone who manages logins; shown only to that
   demo login. Every person and company in the demo's data stays made up.

   Routes (backend/worker.js):
     POST /logins/brand/grab   {site}                       managers: reads the site's home page and lists logo candidates
     GET  /logins/brand/image  ?u=<image address>           managers: passes one candidate image through, so the page can draw it
     GET  /logins/brand        ?id=<login>                  managers: the brand kept for a demo login, logo included
     POST /logins/brand/save   {id, name, site, accent, tone, logo}
     POST /logins/brand/clear  {id}
     GET  /brand                                            the signed-in login's own brand (a demo login's only read)

   What is kept (D1 table brands): the company's name as it should show, the site it came from, one accent color, whether
   the logo is dark or light, and the logo itself as a PNG the manager's browser drew (so no SVG or script is ever
   stored or served). Nothing here touches Zoho or the data the dashboard locks. The only outside address this file
   reaches is the public website a manager typed, over https, never an address inside a network (backend/site_logo.js,
   which the free demo uses as well). */
import { isDemoRole, rolesOf } from './scope.js';
import { LoginRefused } from './logins.js';
import { LIMITS as SITE, SiteRefused, candidatesFrom, pngOk, readPicture, readSite, safeHost, safeUrl, siteHost } from './site_logo.js';

export { candidatesFrom, pngOk, safeHost, safeUrl, siteHost };

const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const LIMITS = { ...SITE, grabsPerDay: 80 };
const HEX_RE = /^#[0-9a-f]{6}$/;
const TONES = ['dark', 'light', 'mid'];

const refuse = (status, code, message) => new LoginRefused(status, code, message);
/* a website that would not be read is told in this file's own kind of answer */
const fromSite = async (fn) => { try { return await fn(); } catch (err) { if (err instanceof SiteRefused) throw refuse(err.status, err.code, err.message); throw err; } };
const mustManage = (who) => { if (!who || who.team || who.deploy || !who.perms || !who.perms.has('manage')) throw refuse(403, 'forbidden', 'Only someone who manages logins can do that.'); };

const ctDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
async function countGrab(env, who, now) {
  const k = `brand_grab:${who.name}:${ctDay(now)}`;
  const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?1').bind(k).first();
  const n = row ? Number(row.v) || 0 : 0;
  if (n >= LIMITS.grabsPerDay) throw refuse(429, 'day', `That is ${LIMITS.grabsPerDay} websites read today, the most in one day. Upload the logo instead, or try again tomorrow.`);
  await env.DB.prepare('INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET v = excluded.v, exp = excluded.exp').bind(k, String(n + 1), now.getTime() + 2 * 86400000).run();
}

async function grab(env, now, who, body) {
  const host = siteHost(body && body.site);
  if (!host) throw refuse(400, 'bad', 'Type their website as a domain, such as example.com.');
  await countGrab(env, who, now);
  return { ok: true, ...(await fromSite(() => readSite(host))) };
}

/* ------------------------------------------------------------------ what is kept */
export const cleanBrandName = (v) => str(v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);

const demoUser = async (env, id) => {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw refuse(400, 'bad', 'Which login?');
  const u = await env.DB.prepare('SELECT u.id, u.name, r.roles FROM users u LEFT JOIN user_roles r ON r.user_id = u.id WHERE u.id = ?1 AND u.removed_at IS NULL').bind(n).first();
  if (!u) throw refuse(404, 'gone', 'That login is not on the list any more. Reload the list.');
  if (!isDemoRole(rolesOf(u.roles))) throw refuse(400, 'bad', 'A logo and colors can be set only for a demo login.');
  return u;
};
const view = (row, withLogo) => (row ? {
  rev: str(row.rev), name: str(row.name), site: row.site ? str(row.site) : null, accent: row.accent ? str(row.accent) : null, tone: row.tone ? str(row.tone) : null,
  has_logo: Boolean(row.logo), at: str(row.at), by: str(row.by), ...(withLogo ? { logo: row.logo ? str(row.logo) : null } : {}),
} : null);

/* The small part of a demo login's brand that rides with its sign-in and session check: which version it is. */
export async function brandMeta(env, userId, roles) {
  if (!isDemoRole(rolesOf(roles)) || !(Number(userId) > 0)) return null;
  const row = await env.DB.prepare('SELECT rev FROM brands WHERE user_id = ?1').bind(Number(userId)).first();
  return row ? { rev: str(row.rev) } : null;
}
/* Every brand, without its logo, for the Logins list. */
export async function brandsFor(env) {
  const rows = await env.DB.prepare('SELECT user_id, rev, name, site, accent, tone, at, by, logo IS NOT NULL AND logo != \'\' AS logo FROM brands').all();
  const out = new Map();
  (rows.results || []).forEach((r) => out.set(Number(r.user_id), view(r, false)));
  return out;
}
/* The signed-in login's own brand, logo included. Anyone signed in may ask; only a demo login has one. */
export async function ownBrand(env, who) {
  if (!who || who.team || who.deploy || !(who.id > 0) || !isDemoRole(who.roles)) return { ok: true, brand: null };
  const row = await env.DB.prepare('SELECT rev, name, site, accent, tone, logo, at, by FROM brands WHERE user_id = ?1').bind(who.id).first();
  const b = view(row, true);
  /* the prospect's page needs how it looks, not who set it or from where */
  return { ok: true, brand: b ? { rev: b.rev, name: b.name, accent: b.accent, tone: b.tone, logo: b.logo } : null };
}
/* Removing a login removes its brand (backend/logins.js adds this to its own batch). */
export const dropBrand = (env, userId) => env.DB.prepare('DELETE FROM brands WHERE user_id = ?1').bind(Number(userId));

/* The manager routes. `action` is what follows /logins/brand. */
export async function brandRoute(env, now, who, req, url, action, body, corsHeaders) {
  mustManage(who);
  const nowIso = now.toISOString();
  if (req.method === 'GET' && action === '') {
    const u = await demoUser(env, url.searchParams.get('id'));
    const row = await env.DB.prepare('SELECT rev, name, site, accent, tone, logo, at, by FROM brands WHERE user_id = ?1').bind(Number(u.id)).first();
    return { ok: true, id: Number(u.id), brand: view(row, true) };
  }
  if (req.method === 'GET' && action === '/image') return fromSite(() => readPicture(url.searchParams.get('u'), corsHeaders));
  if (req.method === 'POST' && action === '/grab') return grab(env, now, who, body);
  if (req.method === 'POST' && action === '/save') {
    const b = body && typeof body === 'object' ? body : {};
    const u = await demoUser(env, b.id);
    const name = cleanBrandName(b.name);
    if (!name) throw refuse(400, 'bad', 'Type the company’s name as it should show in their demo.');
    const site = b.site == null || str(b.site).trim() === '' ? null : siteHost(b.site);
    if (b.site != null && str(b.site).trim() !== '' && !site) throw refuse(400, 'bad', 'Type their website as a domain, such as example.com, or leave it empty.');
    const accent = b.accent == null || str(b.accent) === '' ? null : str(b.accent).toLowerCase();
    if (accent && !HEX_RE.test(accent)) throw refuse(400, 'bad', 'The color was not readable. Pick it again.');
    const tone = TONES.includes(str(b.tone)) ? str(b.tone) : null;
    let logo = null;
    if (b.logo != null && str(b.logo) !== '') {
      logo = pngOk(b.logo);
      if (!logo) throw refuse(400, 'bad', `The logo was not readable, or is larger than ${Math.round(LIMITS.logo / 1000)} KB. Choose it again.`);
    }
    const rev = hex(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([name, site, accent, tone, logo])))).slice(0, 16);
    await env.DB.batch([
      env.DB.prepare('INSERT INTO brands (user_id, rev, name, site, accent, tone, logo, at, by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT(user_id) DO UPDATE SET rev = excluded.rev, name = excluded.name, site = excluded.site, accent = excluded.accent, tone = excluded.tone, logo = excluded.logo, at = excluded.at, by = excluded.by')
        .bind(Number(u.id), rev, name, site, accent, tone, logo, nowIso, who.name),
      env.DB.prepare('INSERT INTO login_log (at, by, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, who.name, 'brand', str(u.name), `Their demo shows ${logo ? 'their logo' : 'no logo'}${accent ? ' and their color' : ''}, as ${name}`.slice(0, 300)),
    ]);
    return { ok: true, id: Number(u.id), brand: view({ rev, name, site, accent, tone, logo, at: nowIso, by: who.name }, false) };
  }
  if (req.method === 'POST' && action === '/clear') {
    const u = await demoUser(env, body && body.id);
    const had = await env.DB.prepare('SELECT rev FROM brands WHERE user_id = ?1').bind(Number(u.id)).first();
    if (had) {
      await env.DB.batch([
        dropBrand(env, u.id),
        env.DB.prepare('INSERT INTO login_log (at, by, action, target, detail) VALUES (?1, ?2, ?3, ?4, ?5)').bind(nowIso, who.name, 'brand', str(u.name), 'Their logo and colors were removed; the demo shows the made-up firm again'),
      ]);
    }
    return { ok: true, id: Number(u.id), brand: null };
  }
  throw refuse(404, 'bad', 'Not found.');
}
