/* The free demo's own backend (Hemang, Dec 29, 2026): "they will enter their own like information, name and email. They
   will get a link to the dashboard and a password for the dashboard on their email, and once they open the dashboard they
   have the ability to like select their own process and change things based on what they like."

   A Cloudflare Worker of its own with a database of its own (schema.sql). It holds no key to the team's data, no Zoho
   connection and no Claude key, so nothing a stranger does here can reach any of them. The page (free-demo/page) works out
   a made-up company in the visitor's browser; this keeps who they are, what they set up and their logo.

   Routes (JSON; a signed-in page sends its token as "authorization: Bearer <token>"):
     POST /api/signup   {name, email, more, t}    makes a link and a password and emails them; the same answer for everybody
     POST /api/link     {k}                       who the link in the email is for, so the sign-in page can fill itself in
     POST /api/signin   {k} or {email, v}, keep   opens a session; v is a hash the page makes, so what somebody types here
                                                  by mistake (their real email password) never leaves their browser
     GET  /api/me                                 the setup kept for them
     POST /api/save     {setup, logo, changes, books, secs}
     POST /api/site     {site}                    logo candidates from their own home page (backend/site_logo.js)
     GET  /api/picture  ?u=<address>              one candidate, passed through so the page can draw it
     POST /api/signout
     GET  /health                                 whether it is up and whether it can send email

   Passwords: made here, put in that one email and kept only as a keyed hash. This is the one place where a password goes
   out by email (Hemang, Dec 29, 2026), because there is only made-up data behind it. */
import M from '../page/model.js';
import { SiteRefused, pngOk, readPicture, readSite, siteHost } from '../../backend/site_logo.js';
import { MailFailed, letterFor, mailReady, sendLetter } from './mail.js';

const DAY = 86400000; const QUARTER = 900000;
export const LIMITS = {
  body: 160000, setup: 24000, logo: 90000,
  mailsEach: 3, mailsNetwork: 8, mailsAll: 60, tries: 10, triesAll: 300,
  linkDays: 30, passes: 3, keepDays: 60,
  sitesEach: 12, sitesAll: 250, picturesEach: 120, savesEach: 1500,
};
const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
/* a hash only this backend can make */
const keyed = async (env, label, s) => {
  if (str(env.DEMO_KEY).length < 32) throw new Refuse(503, 'off', 'The demo is not set up yet.');
  const key = await crypto.subtle.importKey('raw', enc.encode(env.DEMO_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(label + '|' + s)));
};
class Refuse extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

/* ------------------------------------------------------------------ what was typed */
export const emailOf = (v) => { const s = str(v).trim().toLowerCase(); return s.length <= 120 && /^[a-z0-9._%+'-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(s) && !/\.\.|^\.|\.@/.test(s) ? s : ''; };
/* Letters only (any alphabet), with the marks a name can hold: the name goes into an email, so no address or advert can. */
export const nameOf = (v) => str(v).normalize('NFC').replace(/[^\p{L}\p{M}' ’-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 50).trim();
const firstOf = (name) => str(name).split(' ')[0].slice(0, 24) || 'there';
/* Twelve characters nobody can mistake for one another, in three groups. Read back without case, spaces or dashes. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newPassword = () => { const out = []; while (out.length < 12) { const b = crypto.getRandomValues(new Uint8Array(24)); for (const x of b) if (x < 248 && out.length < 12) out.push(LETTERS[x % 31]); } return [0, 4, 8].map((i) => out.slice(i, i + 4).join('')).join('-'); };
export const plainPass = (v) => str(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
/* what the page sends in place of a password: page/net.js makes the same */
export const proofOf = (email, password) => sha(`free-demo|${email}|${plainPass(password)}`);

/* ------------------------------------------------------------------ how often */
/* One more of something; false when that is more than `max` in the time given. */
async function within(env, now, k, max, ms, by = 1) {
  const t = now.getTime();
  const row = await env.DB.prepare('INSERT INTO counts (k, n, until) VALUES (?1, ?4, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN until <= ?3 THEN ?4 ELSE n + ?4 END, until = CASE WHEN until <= ?3 THEN ?2 ELSE until END RETURNING n')
    .bind(k, t + ms, t, by).first();
  return Number(row && row.n) <= max;
}
const tooMany = async (env, now, k, max) => { const row = await env.DB.prepare('SELECT n FROM counts WHERE k = ?1 AND until > ?2').bind(k, now.getTime()).first(); return Boolean(row && Number(row.n) >= max); };
/* One connection counts as one: an IPv6 address changes at will within its first four groups, so those are the network. */
export const networkIn = (ip) => { const s = str(ip).toLowerCase(); if (!s.includes(':')) return s || 'none'; const [a, b] = s.split('::').map((x) => (x ? x.split(':') : [])); return (b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a).slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':'); };
const networkOf = async (env, now, req) => (await keyed(env, 'network', now.toISOString().slice(0, 10) + '|' + networkIn(req.headers.get('cf-connecting-ip')))).slice(0, 24);

/* ------------------------------------------------------------------ asking for a demo */
async function signup(env, now, req, body) {
  if (!mailReady(env)) throw new Refuse(503, 'off', 'Sign-up is not open yet. Come back in a day or two.');
  const email = emailOf(body.email); const name = nameOf(body.name);
  if (!name) throw new Refuse(400, 'name', 'Type your name.');
  if (!email) throw new Refuse(400, 'email', 'Type an email address, like you@company.com.');
  /* a field no person sees, or a form sent the moment it opened: a script. It is told what everybody is told. */
  if (str(body.more).trim() || !(Number(body.t) > 700)) return { ok: true };
  const who = (await keyed(env, 'address', email)).slice(0, 24);
  const net = 'net:' + (await networkOf(env, now, req));
  if (!(await within(env, now, net, LIMITS.mailsNetwork, DAY))) throw new Refuse(429, 'many', 'That is a lot of requests from one place today. Try again tomorrow.');
  if (!(await within(env, now, 'mail:' + who, LIMITS.mailsEach, DAY))) throw new Refuse(429, 'many', 'Three emails went to this address today. Use the newest one, and look in the spam folder too.');
  if (!(await within(env, now, 'mail:all', Number(env.MAILS_PER_DAY) || LIMITS.mailsAll, DAY))) throw new Refuse(429, 'full', 'We sent all the emails we can for today. Try again tomorrow.');
  const at = now.toISOString(); const password = newPassword(); const link = b64url(crypto.getRandomValues(new Uint8Array(32)));
  /* somebody who has opened theirs keeps the name they gave: anyone can type anyone's address here */
  const v = await env.DB.prepare('INSERT INTO visitors (email, name, first_at, asked_at) VALUES (?1, ?2, ?3, ?3) ON CONFLICT(email) DO UPDATE SET asked_at = excluded.asked_at, asks = asks + 1, name = CASE WHEN opened_at IS NULL THEN excluded.name ELSE name END RETURNING id, name, asks')
    .bind(email, name, at).first();
  const linkId = await keyed(env, 'link', link);
  await env.DB.prepare('INSERT INTO passes (visitor, link, pass, at, link_until) VALUES (?1, ?2, ?3, ?4, ?5)').bind(v.id, linkId, await keyed(env, 'pass', `${v.id}|${await proofOf(email, password)}`), at, now.getTime() + LIMITS.linkDays * DAY).run();
  try {
    await sendLetter(env, now, email, letterFor({ first: firstOf(v.name), link: `${str(env.PAGE_URL)}#k=${link}`, password, brand: str(env.BRAND), site: str(env.BRAND_SITE), privacy: str(env.BRAND_PRIVACY), from: str(env.MAIL_FROM) }));
  } catch (err) {
    console.log('Email not sent: ' + (err instanceof MailFailed ? err.why : 'no answer from Microsoft'));
    await env.DB.batch([
      env.DB.prepare('DELETE FROM passes WHERE link = ?1').bind(linkId),
      env.DB.prepare('DELETE FROM visitors WHERE id = ?1 AND asks = 1 AND opened_at IS NULL').bind(v.id),
      ...[net, 'mail:' + who, 'mail:all'].map((k) => env.DB.prepare('UPDATE counts SET n = n - 1 WHERE k = ?1 AND n > 0').bind(k)),
    ]);
    throw new Refuse(502, 'mail', 'The email could not be sent. Try again in a few minutes.');
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM passes WHERE visitor = ?1 AND id NOT IN (SELECT id FROM passes WHERE visitor = ?1 ORDER BY id DESC LIMIT ' + LIMITS.passes + ')').bind(v.id),
    env.DB.prepare('DELETE FROM counts WHERE until <= ?1').bind(now.getTime()),
    env.DB.prepare('DELETE FROM sessions WHERE until <= ?1').bind(now.getTime()),
  ]);
  return { ok: true };
}

/* ------------------------------------------------------------------ signing in */
const byLink = async (env, now, k) => (/^[A-Za-z0-9_-]{43}$/.test(str(k)) ? env.DB.prepare('SELECT v.* FROM passes p JOIN visitors v ON v.id = p.visitor WHERE p.link = ?1 AND p.link_until > ?2').bind(await keyed(env, 'link', str(k)), now.getTime()).first() : null);
const RAN_OUT = 'This link has run out. Sign in with your password, or ask for a new email.';
async function link(env, now, body) {
  const v = await byLink(env, now, body.k);
  if (!v) throw new Refuse(401, 'link', RAN_OUT);
  return { ok: true, email: v.email, name: v.name, firm: v.firm || '', logo: v.logo || null };
}
async function signin(env, now, body) {
  let v = null;
  if (body.k) { v = await byLink(env, now, body.k); if (!v) throw new Refuse(401, 'link', RAN_OUT); } else {
    const email = emailOf(body.email); const proof = str(body.v).toLowerCase();
    const wrong = new Refuse(401, 'wrong', 'That email and password do not go together. The password is in the newest email from us.');
    if (!email || !/^[0-9a-f]{64}$/.test(proof)) throw wrong;
    const key = 'try:' + (await keyed(env, 'address', email)).slice(0, 24);
    if ((await tooMany(env, now, key, LIMITS.tries)) || (await tooMany(env, now, 'try:all', LIMITS.triesAll))) throw new Refuse(429, 'many', 'Too many wrong tries. Wait 15 minutes, or open the link in your email.');
    v = await env.DB.prepare('SELECT * FROM visitors WHERE email = ?1').bind(email).first();
    const mine = v ? await keyed(env, 'pass', `${v.id}|${proof}`) : await keyed(env, 'pass', `0|${proof}`);
    const hit = await env.DB.prepare('SELECT id FROM passes WHERE visitor = ?1 AND pass = ?2').bind(v ? v.id : 0, mine).first();
    if (!v || !hit) { await within(env, now, key, LIMITS.tries, QUARTER); await within(env, now, 'try:all', LIMITS.triesAll, QUARTER); throw wrong; }
  }
  const token = b64url(crypto.getRandomValues(new Uint8Array(32))); const at = now.toISOString();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id, visitor, at, until) VALUES (?1, ?2, ?3, ?4)').bind(await sha(token), v.id, at, now.getTime() + (body.keep === false ? 1 : LIMITS.keepDays) * DAY),
    env.DB.prepare('UPDATE visitors SET visits = visits + 1, seen_at = ?2, opened_at = COALESCE(opened_at, ?2) WHERE id = ?1').bind(v.id, at),
  ]);
  return { ok: true, token, ...view(v) };
}
const setupOf = (v) => { try { return M.tidy(JSON.parse(v.setup)); } catch (err) { return null; } };
const view = (v) => ({ email: v.email, name: v.name, setup: setupOf(v), logo: v.logo || null, changes: Number(v.changes) || 0 });
async function who(env, now, req) {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(str(req.headers.get('authorization')));
  const v = m ? await env.DB.prepare('SELECT v.*, s.id AS session FROM sessions s JOIN visitors v ON v.id = s.visitor WHERE s.id = ?1 AND s.until > ?2').bind(await sha(m[1]), now.getTime()).first() : null;
  if (!v) throw new Refuse(401, 'signin', 'Sign in again to go on.');
  return v;
}

/* ------------------------------------------------------------------ what they set up */
async function save(env, now, v, body) {
  if (!(await within(env, now, 'save:' + v.id, LIMITS.savesEach, DAY))) throw new Refuse(429, 'many', 'That is a lot of changes for one day. They stay on this page, but are not kept.');
  const whole = (x, max) => { const n = Math.round(Number(x)); return n > 0 ? Math.min(n, max) : 0; };
  const set = ['seen_at = ?2', 'secs = secs + ?3', 'changes = MAX(changes, ?4)', 'books = books + ?5']; const args = [v.id, now.toISOString(), whole(body.secs, 3600), whole(body.changes, 100000), whole(body.books, 20)];
  const put = (col, val) => { args.push(val); set.push(`${col} = ?${args.length}`); };
  if (body.setup !== undefined) {
    const s = M.tidy(body.setup); const text = s ? JSON.stringify(s) : '';
    if (!s || text.length > LIMITS.setup) throw new Refuse(400, 'bad', 'That could not be kept. Undo the last change and try again.');
    put('setup', text); put('firm', s.firm || null); put('site', s.site || null); put('typed', s.typed || null); put('how', s.steps.map((x) => x.name).join(', ').slice(0, 300));
  }
  if (body.logo === null) put('logo', null);
  else if (body.logo !== undefined) {
    const png = str(body.logo).length <= LIMITS.logo ? pngOk(body.logo) : null;
    if (!png) throw new Refuse(400, 'logo', 'That logo could not be kept. Try a simpler picture.');
    put('logo', png);
  }
  await env.DB.prepare(`UPDATE visitors SET ${set.join(', ')} WHERE id = ?1`).bind(...args).run();
  return { ok: true };
}
/* a page that opens again after half an hour away is a new visit */
async function me(env, now, v) {
  if (!(now.getTime() - Date.parse(v.seen_at) < 1800000)) await env.DB.prepare('UPDATE visitors SET visits = visits + 1, seen_at = ?2 WHERE id = ?1').bind(v.id, now.toISOString()).run();
  return { ok: true, ...view(v) };
}
async function site(env, now, v, body) {
  const host = siteHost(body.site);
  if (!host) throw new Refuse(400, 'site', 'Type the address of your website, like yourcompany.com.');
  if (!(await within(env, now, 'site:' + v.id, LIMITS.sitesEach, DAY)) || !(await within(env, now, 'site:all', LIMITS.sitesAll, DAY))) throw new Refuse(429, 'many', 'That is enough websites for today. Add the logo as a file.');
  const got = await readSite(host);
  return { ok: true, site: got.site, name: got.name, theme: got.theme, candidates: got.candidates };
}

/* ------------------------------------------------------------------ the way in */
async function route(req, env, now, headers) {
  const url = new URL(req.url); const path = url.pathname.replace(/\/+$/, '') || '/'; const at = req.method + ' ' + path;
  if (at === 'GET /health') {
    let db = false; try { await env.DB.prepare('SELECT COUNT(*) AS n FROM visitors').first(); db = true; } catch (err) { db = false; }
    return { ok: true, service: 'free-demo', build: env.BUILD || null, db, key: str(env.DEMO_KEY).length >= 32, mail: mailReady(env), page: str(env.PAGE_URL) };
  }
  if (at === 'GET /api/me') return me(env, now, await who(env, now, req));
  if (at === 'GET /api/picture') {
    const v = await who(env, now, req);
    if (!(await within(env, now, 'pic:' + v.id, LIMITS.picturesEach, DAY))) throw new Refuse(429, 'many', 'That is enough pictures for today. Add the logo as a file.');
    return readPicture(url.searchParams.get('u'), headers);
  }
  if (req.method !== 'POST') throw new Refuse(404, 'bad', 'Not found.');
  const raw = await req.text(); let body = null;
  if (raw.length > LIMITS.body) throw new Refuse(413, 'big', 'That is too much to send at once.');
  try { body = JSON.parse(raw || '{}'); } catch (err) { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refuse(400, 'bad', 'The request was not readable.');
  if (path === '/api/signup') return signup(env, now, req, body);
  if (path === '/api/link') return link(env, now, body);
  if (path === '/api/signin') return signin(env, now, body);
  const v = await who(env, now, req);
  if (path === '/api/save') return save(env, now, v, body);
  if (path === '/api/site') return site(env, now, v, body);
  if (path === '/api/signout') { await env.DB.prepare('DELETE FROM sessions WHERE id = ?1').bind(v.session).run(); return { ok: true }; }
  throw new Refuse(404, 'bad', 'Not found.');
}
const answer = (status, body, headers) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
export default {
  async fetch(req, env) {
    const origin = str(req.headers.get('origin')).toLowerCase(); const own = new URL(req.url).origin;
    const known = !origin || origin === own || str(env.PAGE_ORIGINS).toLowerCase().split(',').map((s) => s.trim()).includes(origin);
    if (!known) return answer(403, { ok: false, code: 'origin', error: 'This page is not part of the demo.' }, {});
    const headers = origin && origin !== own ? { 'access-control-allow-origin': origin, vary: 'origin', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const out = await route(req, env, new Date(), headers);
      return out instanceof Response ? out : answer(200, out, headers);
    } catch (err) {
      if (err instanceof Refuse || err instanceof SiteRefused) return answer(err.status, { ok: false, code: err.code, error: err.message }, headers);
      console.log('Failed: ' + str(err && err.message).slice(0, 200));
      return answer(500, { ok: false, code: 'error', error: 'Something went wrong on our side. Try again.' }, headers);
    }
  },
};
