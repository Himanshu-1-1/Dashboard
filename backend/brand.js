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
   reaches is the public website a manager typed, over https, never an address inside a network. */
import { isDemoRole, rolesOf } from './scope.js';
import { LoginRefused } from './logins.js';

const str = (v) => (v == null ? '' : String(v));
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const LIMITS = { html: 400000, image: 1500000, logo: 200000, candidates: 8, hops: 4, name: 60, grabsPerDay: 80, timeoutMs: 9000 };
const HEX_RE = /^#[0-9a-f]{6}$/;
const TONES = ['dark', 'light', 'mid'];
const UA = 'Mozilla/5.0 (compatible; SalesCommandCenter-Brand/1.0)';

const refuse = (status, code, message) => new LoginRefused(status, code, message);
const mustManage = (who) => { if (!who || who.team || who.deploy || !who.perms || !who.perms.has('manage')) throw refuse(403, 'forbidden', 'Only someone who manages logins can do that.'); };

/* ------------------------------------------------------------------ which addresses may be read */
/* A public website's host: a name with a dot, never a bare number, never a name kept for private or test use. */
const BLOCKED_END = ['.local', '.localhost', '.internal', '.intranet', '.lan', '.home', '.corp', '.test', '.example', '.invalid', '.onion', '.arpa'];
export function safeHost(host) {
  const h = str(host).trim().toLowerCase().replace(/\.$/, '');
  if (!h || h.length > 120 || !/^[a-z0-9.-]+$/.test(h) || !h.includes('.')) return null;
  if (/^[0-9.]+$/.test(h) || h.startsWith('.') || h.includes('..') || h.startsWith('-')) return null;
  if (h === 'localhost' || BLOCKED_END.some((e) => h.endsWith(e))) return null;
  if (!/[a-z]{2,}$/.test(h.split('.').pop())) return null;
  return h;
}
/* What a manager typed (a domain, with or without https:// and a path) as a host, or null. */
export function siteHost(input) {
  let s = str(input).trim().toLowerCase();
  if (!s || s.length > 200 || /\s/.test(s) || s.includes('@')) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#].*$/, '');
  if (s.includes(':')) return null;
  return safeHost(s);
}
/* An address this file may fetch: https, a public host, the usual port, nobody's sign-in in it. */
export function safeUrl(input, base) {
  let u;
  try { u = base ? new URL(str(input), base) : new URL(str(input)); } catch (err) { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  if (!safeHost(u.hostname)) return null;
  u.hash = '';
  return u.href.length <= 600 ? u.href : null;
}

/* ------------------------------------------------------------------ reading a home page for its logo */
const attrs = (tag) => {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = (m[2] != null ? m[2] : m[3] != null ? m[3] : m[4] || '').trim();
  return out;
};
const unEnt = (s) => str(s).replace(/&amp;/g, '&').replace(/&#0*38;/g, '&').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const cleanText = (s, max) => unEnt(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/* The best of a srcset, or the src: sites often keep the real file in data-src. */
const imgSrc = (a) => {
  const direct = a.src && !/^data:/i.test(a.src) ? a.src : '';
  const lazy = a['data-src'] || a['data-lazy-src'] || a['data-original'] || '';
  const set = (a.srcset || a['data-srcset'] || '').split(',').map((p) => p.trim().split(/\s+/)[0]).filter(Boolean).pop() || '';
  return direct || lazy || set;
};
/* From a page's HTML: the images most likely to be its logo, best first, with the page's own name and theme color.
   Pure: no fetch. Order: an image the page itself calls a logo, then its touch icon and icons (largest first), then
   the image it shares on social sites. Each address is checked with safeUrl and listed once. */
export function candidatesFrom(html, baseUrl) {
  const text = str(html).slice(0, LIMITS.html);
  const found = [];
  const seen = new Set();
  const add = (kind, raw, rank) => {
    const url = safeUrl(unEnt(raw), baseUrl);
    if (!url || seen.has(url) || /\.(?:mp4|webm|pdf|css|js)(?:\?|$)/i.test(url)) return;
    seen.add(url);
    found.push({ kind, url, rank });
  };
  let name = '';
  let theme = '';
  const tagRe = /<(link|meta|img)\b[^>]*>/gi;
  let m;
  let imgs = 0;
  while ((m = tagRe.exec(text))) {
    const kind = m[1].toLowerCase();
    const a = attrs(m[0]);
    if (kind === 'meta') {
      const key = (a.property || a.name || '').toLowerCase();
      if (key === 'og:site_name' && a.content) name = cleanText(a.content, LIMITS.name);
      else if (key === 'application-name' && a.content && !name) name = cleanText(a.content, LIMITS.name);
      else if (key === 'theme-color' && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(a.content || '') && !theme) theme = a.content.toLowerCase();
      else if ((key === 'og:image' || key === 'twitter:image') && a.content) add('shared', a.content, 5);
    } else if (kind === 'link') {
      const rel = (a.rel || '').toLowerCase();
      if (!a.href || !/icon/.test(rel)) continue;
      const size = Number((/(\d+)x\d+/.exec(a.sizes || '') || [])[1]) || 0;
      if (/apple-touch-icon/.test(rel)) add('icon', a.href, 2);
      else if (/mask-icon/.test(rel)) continue;
      else add('icon', a.href, /svg/.test(a.type || '') || /\.svg(?:\?|$)/i.test(a.href) ? 2.5 : size >= 96 ? 3 : 4);
    } else if (kind === 'img' && imgs < 40) {
      imgs += 1;
      const src = imgSrc(a);
      if (!src) continue;
      const hay = `${a.class || ''} ${a.id || ''} ${a.alt || ''} ${src}`.toLowerCase();
      if (/logo|brand|wordmark/.test(hay) && !/partner|client|customer|sponsor|badge|award|payment|footer-|app-?store|google-?play/.test(hay)) add('logo', src, 1);
    }
  }
  if (!name) { const t = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(text); if (t) name = cleanText(t[1], 200).split(/\s+[|–—-]\s+/)[0].slice(0, LIMITS.name).trim(); }
  if (theme && theme.length === 4) theme = '#' + theme.slice(1).split('').map((c) => c + c).join('');
  add('icon', '/favicon.ico', 6);
  found.sort((x, y) => x.rank - y.rank);
  return { name, theme: theme || null, candidates: found.slice(0, LIMITS.candidates).map(({ kind, url }) => ({ kind, url })) };
}

/* One GET that follows redirects itself, checking every hop, and stops a slow site. */
async function fetchSafe(startUrl, accept) {
  let url = safeUrl(startUrl);
  if (!url) throw refuse(400, 'bad', 'That is not a public website address.');
  for (let hop = 0; hop <= LIMITS.hops; hop += 1) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), LIMITS.timeoutMs) : null;
    let res;
    try {
      res = await fetch(url, { method: 'GET', redirect: 'manual', headers: { accept, 'user-agent': UA, 'accept-language': 'en' }, signal: ctl ? ctl.signal : undefined });
    } catch (err) {
      throw refuse(502, 'unreachable', 'That website did not answer. Check the address, or upload the logo instead.');
    } finally { if (timer) clearTimeout(timer); }
    if (res.status >= 300 && res.status < 400) {
      const next = safeUrl(res.headers.get('location') || '', url);
      try { if (res.body) await res.body.cancel(); } catch (err) { /* nothing to close */ }
      if (!next) throw refuse(502, 'unreachable', 'That website sends visitors to an address the dashboard will not read. Upload the logo instead.');
      url = next;
      continue;
    }
    return { res, url };
  }
  throw refuse(502, 'unreachable', 'That website redirects too many times. Upload the logo instead.');
}
/* The first `max` bytes of a response, as bytes. */
async function readCapped(res, max) {
  if (!res.body || typeof res.body.getReader !== 'function') { const b = new Uint8Array(await res.arrayBuffer()); return b.length > max ? b.slice(0, max) : b; }
  const reader = res.body.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    if (n >= max) { try { await reader.cancel(); } catch (err) { /* closed */ } break; }
  }
  const out = new Uint8Array(Math.min(n, max));
  let at = 0;
  for (const c of chunks) { const take = Math.min(c.length, out.length - at); out.set(c.subarray(0, take), at); at += take; if (at >= out.length) break; }
  return out;
}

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
  let got;
  try { got = await fetchSafe(`https://${host}/`, 'text/html,application/xhtml+xml'); }
  catch (err) {
    /* a site that answers only on www */
    if (err instanceof LoginRefused && err.code === 'unreachable' && !host.startsWith('www.')) got = await fetchSafe(`https://www.${host}/`, 'text/html,application/xhtml+xml');
    else throw err;
  }
  if (!got.res.ok) throw refuse(502, 'unreachable', `That website answered with an error (${got.res.status}). Upload the logo instead.`);
  const type = str(got.res.headers.get('content-type')).toLowerCase();
  if (type && !/html|xml|text\/plain/.test(type)) throw refuse(502, 'unreachable', 'That address is not a web page. Type the company’s home page, or upload the logo.');
  const html = new TextDecoder('utf-8', { fatal: false }).decode(await readCapped(got.res, LIMITS.html));
  const out = candidatesFrom(html, got.url);
  return { ok: true, site: host, page: got.url, name: out.name, theme: out.theme, candidates: out.candidates };
}

/* One candidate image, passed through to the manager's page (which draws it and keeps only its own PNG). */
async function image(env, now, who, rawUrl, corsHeaders) {
  const url = safeUrl(rawUrl);
  if (!url) throw refuse(400, 'bad', 'That is not an image address the dashboard will read.');
  const { res } = await fetchSafe(url, 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8');
  if (!res.ok) throw refuse(502, 'unreachable', 'That image could not be read.');
  const type = str(res.headers.get('content-type')).toLowerCase().split(';')[0].trim();
  const byName = /\.(png|jpe?g|gif|webp|svg|ico|avif)(?:\?|$)/i.exec(url);
  const ok = /^image\//.test(type) || ((!type || type === 'application/octet-stream' || type === 'binary/octet-stream') && byName);
  if (!ok) throw refuse(502, 'unreachable', 'That address is not an image.');
  const bytes = await readCapped(res, LIMITS.image + 1);
  if (bytes.length > LIMITS.image) throw refuse(413, 'big', 'That image is too large to use as a logo.');
  const sent = /^image\//.test(type) ? type : `image/${byName[1].toLowerCase().replace('jpg', 'jpeg').replace('svg', 'svg+xml').replace('ico', 'x-icon')}`;
  return new Response(bytes, { status: 200, headers: { ...(corsHeaders || {}), 'content-type': sent, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
}

/* ------------------------------------------------------------------ what is kept */
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/* A PNG as a data address, or null: the right opening bytes, and no larger than a logo needs to be. */
export function pngOk(dataUrl) {
  const s = str(dataUrl);
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
  if (!m || m[1].length > Math.ceil(LIMITS.logo / 3) * 4 + 4) return null;
  let head;
  try { head = atob(m[1].slice(0, 12)); } catch (err) { return null; }
  if (PNG_HEAD.some((b, i) => head.charCodeAt(i) !== b)) return null;
  return s;
}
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
  if (req.method === 'GET' && action === '/image') return image(env, now, who, url.searchParams.get('u'), corsHeaders);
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
