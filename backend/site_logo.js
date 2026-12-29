/* Finding a company's logo on its own website. Used in two places: by the dashboard's backend for a demo login a manager
   sets up (backend/brand.js), and by the free demo's own backend for somebody who signed up (free-demo/worker).

   It reads one public home page over https and lists the pictures most likely to be the logo, best first; then it passes
   one of them through, so the page that asked can draw it and keep a PNG of its own. A logo can be any kind of file a
   browser shows (PNG, JPG, SVG, WebP, GIF, ICO, AVIF), can stand in the page itself as an SVG drawing or a data address,
   or be named in the page's own description of the company (schema.org). No address inside a network is ever read, every
   redirect is checked, and a slow or a huge answer is cut off. */

const str = (v) => (v == null ? '' : String(v));

export const LIMITS = { html: 400000, image: 1500000, logo: 200000, candidates: 8, hops: 4, name: 60, timeoutMs: 9000, inPage: 40000 };
const UA = 'Mozilla/5.0 (compatible; SalesCommandCenter-Brand/1.0)';

export class SiteRefused extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const refuse = (status, code, message) => new SiteRefused(status, code, message);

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
const IS_LOGO = /logo|brand|wordmark/;
const NOT_LOGO = /partner|client|customer|sponsor|badge|award|payment|footer-|app-?store|google-?play/;
/* What the two elements something stands in call themselves: those opened shortly before it and not closed again. */
const wordsOf = (tag) => { const a = attrs(tag); return `${a.class || ''} ${a.id || ''} ${a['aria-label'] || ''} ${a.title || ''}`; };
function standsIn(text, at) {
  const open = [];
  (text.slice(Math.max(0, at - 600), at).match(/<\/?(?:a|div|span|h1|p|figure|picture|header|button|nav|section|ul|li)\b[^>]*>/gi) || []).forEach((t) => {
    const name = /^<\/?([a-z0-9]+)/i.exec(t)[1].toLowerCase();
    if (t[1] !== '/') { if (name !== 'picture') open.push({ name, t }); } else for (let i = open.length - 1; i >= 0; i -= 1) if (open[i].name === name) { open.length = i; break; }
  });
  return open.slice(-2).map((o) => wordsOf(o.t)).join(' ').toLowerCase();
}
/* A logo drawn in the page as an SVG: the drawing itself, or what stands right around it, is called a logo. It is only
   ever shown as a picture, where nothing in it can run; what could run or load something is taken out all the same. */
function drawnLogos(text) {
  const out = [];
  const start = /<svg\b/gi;
  let m;
  for (let n = 0; n < 60 && out.length < 3 && (m = start.exec(text)); n += 1) {
    const end = text.indexOf('</svg>', m.index);
    if (end < 0) break;
    start.lastIndex = end;
    const svg = text.slice(m.index, end + 6);
    if (svg.length > LIMITS.inPage || /<(?:use|image|foreignObject)\b/i.test(svg) || !/<(?:path|polygon|rect|circle|ellipse|text|line|polyline)\b/i.test(svg)) continue;
    const tag = (/^<svg\b[^>]*>/i.exec(svg) || [''])[0];
    const hay = `${wordsOf(tag)} ${standsIn(text, m.index)} ${str((/<title[^>]*>([^<]{0,80})</i.exec(svg) || [])[1])}`.toLowerCase();
    if (!IS_LOGO.test(hay) || NOT_LOGO.test(hay)) continue;
    let clean = svg.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/\s(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '');
    if (!/^<svg\b[^>]*\sxmlns\s*=/i.test(clean)) clean = clean.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    out.push({ svg: clean, at: m.index });
  }
  return out;
}
/* The logo a page names in its own description of the company (schema.org, in a JSON-LD block). */
function describedLogos(text) {
  const out = [];
  const walk = (v, depth) => {
    if (!v || typeof v !== 'object' || depth > 6 || out.length > 3) return;
    if (Array.isArray(v)) { v.slice(0, 40).forEach((x) => walk(x, depth + 1)); return; }
    const l = Array.isArray(v.logo) ? v.logo[0] : v.logo;
    const u = typeof l === 'string' ? l : l && typeof l === 'object' ? l.url || l.contentUrl || l['@id'] : '';
    if (typeof u === 'string' && u) out.push(u);
    Object.keys(v).slice(0, 60).forEach((k) => { if (k !== 'logo') walk(v[k], depth + 1); });
  };
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(text))) { try { walk(JSON.parse(m[1].trim()), 0); } catch (err) { /* not readable: the page's own pictures still count */ } }
  return out;
}
/* From a page's HTML: the images most likely to be its logo, best first, with the page's own name and theme color.
   Pure: no fetch. Order: the images the page itself calls a logo, linked or drawn in it, first to last; the one it names
   in its own description; then its touch icon and icons (largest first), then the image it shares on social sites. Each address
   is checked with safeUrl and listed once. */
export function candidatesFrom(html, baseUrl) {
  const text = str(html).slice(0, LIMITS.html);
  const found = [];
  const seen = new Set();
  const add = (kind, raw, rank, at) => {
    const url = safeUrl(unEnt(raw), baseUrl);
    if (!url || seen.has(url) || /\.(?:mp4|webm|pdf|css|js)(?:\?|$)/i.test(url)) return;
    seen.add(url);
    found.push({ kind, url, rank, at: at || 0 });
  };
  let name = '';
  let theme = '';
  /* a picture that stands in the page itself, as a data address */
  const addOwn = (kind, url, rank, at) => { if (seen.has(url) || url.length > LIMITS.inPage * 1.5) return; seen.add(url); found.push({ kind, url, rank, at: at || 0 }); };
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
      const own = !src && /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i.test(a.src || '') ? unEnt(a.src) : '';
      if (!src && !own) continue;
      /* it calls itself a logo, or stands in something that does; one among partners or clients is theirs, not the site's */
      const hay = `${a.class || ''} ${a.id || ''} ${a.alt || ''} ${src}`.toLowerCase(); const by = standsIn(text, m.index);
      if (!(IS_LOGO.test(hay) || IS_LOGO.test(by)) || NOT_LOGO.test(hay) || NOT_LOGO.test(by)) continue;
      if (src) add('logo', src, 1, m.index); else addOwn('logo', own, 1, m.index);
    }
  }
  drawnLogos(text).forEach((d) => addOwn('logo', 'data:image/svg+xml,' + encodeURIComponent(d.svg), 1, d.at));
  describedLogos(text).forEach((u) => add('logo', u, 1.2));
  if (!name) { const t = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(text); if (t) name = cleanText(t[1], 200).split(/\s+[|–—-]\s+/)[0].slice(0, LIMITS.name).trim(); }
  if (theme && theme.length === 4) theme = '#' + theme.slice(1).split('').map((c) => c + c).join('');
  add('icon', '/favicon.ico', 6);
  /* of the pictures a page calls its logo, the one that stands first: the one in its header */
  found.sort((x, y) => x.rank - y.rank || x.at - y.at);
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

/* A company's home page: its logo candidates, best first, with the name and color the page gives itself. */
export async function readSite(host) {
  let got;
  try { got = await fetchSafe(`https://${host}/`, 'text/html,application/xhtml+xml'); }
  catch (err) {
    /* a site that answers only on www */
    if (err instanceof SiteRefused && err.code === 'unreachable' && !host.startsWith('www.')) got = await fetchSafe(`https://www.${host}/`, 'text/html,application/xhtml+xml');
    else throw err;
  }
  if (!got.res.ok) throw refuse(502, 'unreachable', `That website answered with an error (${got.res.status}). Upload the logo instead.`);
  const type = str(got.res.headers.get('content-type')).toLowerCase();
  if (type && !/html|xml|text\/plain/.test(type)) throw refuse(502, 'unreachable', 'That address is not a web page. Type the company’s home page, or upload the logo.');
  const html = new TextDecoder('utf-8', { fatal: false }).decode(await readCapped(got.res, LIMITS.html));
  const out = candidatesFrom(html, got.url);
  return { site: host, page: got.url, name: out.name, theme: out.theme, candidates: out.candidates };
}

/* One candidate image, passed through to the page that asked (which draws it and keeps only its own PNG). */
export async function readPicture(rawUrl, corsHeaders) {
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

/* ------------------------------------------------------------------ what may be kept */
/* A PNG as a data address, or null: the right opening bytes, and no larger than a logo needs to be. */
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export function pngOk(dataUrl) {
  const s = str(dataUrl);
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(s);
  if (!m || m[1].length > Math.ceil(LIMITS.logo / 3) * 4 + 4) return null;
  let head;
  try { head = atob(m[1].slice(0, 12)); } catch (err) { return null; }
  if (PNG_HEAD.some((b, i) => head.charCodeAt(i) !== b)) return null;
  return s;
}
