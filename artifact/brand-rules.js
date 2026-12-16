/* The rules behind a demo login's own look (Hemang, Dec 16, 2026): which website a person or company in the CRM
   points to, which colors a logo carries, and how one accent color is made safe to use on the dashboard's light and
   dark surfaces. Pure functions: no page, no network. Used by the Logins screen (artifact/brand.js), by the demo's
   frame when it applies a brand, and by tests/brand-rules.test.mjs. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_BRAND_RULES = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));

  /* ---------------------------------------------------------------- color */
  /* The page's own surfaces (site/index.html :root), which an accent has to be readable against. */
  const SURF = { light: { bg: '#eae8e1', panel: '#fcfcfb', ink: '#0b0b0b' }, dark: { bg: '#121211', panel: '#1a1a19', ink: '#ffffff' } };
  const HEX = /^#?([0-9a-f]{6})$/i;
  const rgbOf = (hex) => { const m = HEX.exec(str(hex).trim()); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hexOf = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const unlin = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const lum = (hex) => { const c = rgbOf(hex); if (!c) return 0; return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); };
  const contrast = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  /* sRGB to OKLCH and back (Björn Ottosson's OKLab), so lightness can move while the hue stays the brand's. */
  const toOklch = (hex) => {
    const c = rgbOf(hex); if (!c) return null;
    const r = lin(c[0]); const g = lin(c[1]); const b = lin(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { l: L, c: Math.sqrt(A * A + B * B), h: Math.atan2(B, A) };
  };
  const rawRgb = (o) => {
    const A = o.c * Math.cos(o.h); const B = o.c * Math.sin(o.h);
    const l = Math.pow(o.l + 0.3963377774 * A + 0.2158037573 * B, 3);
    const m = Math.pow(o.l - 0.1055613458 * A - 0.0638541728 * B, 3);
    const s = Math.pow(o.l - 0.0894841775 * A - 1.291485548 * B, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  /* Back to a color a screen can show: chroma is eased down until it fits, so the hue never shifts. */
  const fromOklch = (o) => {
    let c = Math.max(0, o.c);
    for (let i = 0; i < 40; i += 1) {
      const v = rawRgb({ l: o.l, c, h: o.h });
      if (v.every((x) => x >= -0.0005 && x <= 1.0005)) return hexOf(v.map((x) => unlin(Math.max(0, Math.min(1, x)))));
      c *= 0.94;
    }
    return hexOf(rawRgb({ l: o.l, c: 0, h: 0 }).map((x) => unlin(Math.max(0, Math.min(1, x)))));
  };
  const inkOn = (fill) => (contrast('#ffffff', fill) >= contrast('#0b0b0b', fill) ? '#ffffff' : '#0b0b0b');
  const NEUTRAL_C = 0.035;
  /* One accent, made usable. For each scheme: `fill` (a bar, a button, an underline: 3:1 against the page, and text
     set on it reads at 4.5:1), `ink` (that text) and `text` (the accent used as words on the page, 4.5:1). A color
     with almost no hue (a black, white or gray logo) is `neutral`: the dashboard keeps its own look. */
  function accentSet(hex) {
    const o = toOklch(hex);
    if (!o) return null;
    if (o.c < NEUTRAL_C) return { neutral: true, accent: hexOf(rgbOf(hex)) };
    const walk = (dir, ok) => {
      let l = o.l;
      for (let i = 0; i < 60; i += 1) {
        const h = fromOklch({ l, c: o.c, h: o.h });
        if (ok(h)) return h;
        l += dir * 0.015;
        if (l <= 0.12 || l >= 0.97) break;
      }
      return fromOklch({ l: Math.max(0.12, Math.min(0.97, l)), c: o.c, h: o.h });
    };
    const fillOk = (bg) => (h) => contrast(h, bg) >= 3 && contrast(inkOn(h), h) >= 4.5;
    const lf = walk(-1, fillOk(SURF.light.bg));
    const df = walk(+1, fillOk(SURF.dark.panel));
    return {
      neutral: false, accent: hexOf(rgbOf(hex)),
      light: { fill: lf, ink: inkOn(lf), text: walk(-1, (h) => contrast(h, SURF.light.bg) >= 4.5) },
      dark: { fill: df, ink: inkOn(df), text: walk(+1, (h) => contrast(h, SURF.dark.panel) >= 4.5) },
    };
  }

  /* What a logo's pixels say (RGBA bytes, as a canvas gives them): its strongest colors, most used first, and whether
     the mark itself is dark or light, which decides the plate it sits on. A logo with its own solid background is
     `boxed`: it is shown as it is. */
  function palette(data, width, height) {
    const n = Math.floor((data && data.length) / 4) || 0;
    if (!n || !width || !height) return { colors: [], tone: 'mid', boxed: false, neutral: true };
    const at = (x, y) => 4 * (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x)));
    const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
    const boxed = corners.every((i) => data[i + 3] > 245);
    const step = Math.max(1, Math.floor(Math.sqrt(n / 40000)));
    const BINS = 24;
    const bins = Array.from({ length: BINS }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    let seen = 0; let dark = 0; let light = 0;
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const i = 4 * (y * width + x);
        const a = data[i + 3];
        if (a < 128) continue;
        const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
        const mx = Math.max(r, g, b); const mn = Math.min(r, g, b);
        const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        seen += 1;
        if (L < 0.3) dark += 1; else if (L > 0.78) light += 1;
        const d = mx - mn;
        if (d < 46 || mx < 40) continue;                    /* gray, or too dark to carry a hue */
        const sat = d / mx;
        if (sat < 0.28) continue;
        let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        if (h < 0) h += 6;
        const bin = bins[Math.min(BINS - 1, Math.floor((h / 6) * BINS))];
        const w = sat * (a / 255);
        bin.w += w; bin.r += r * w; bin.g += g * w; bin.b += b * w;
      }
    }
    /* neighboring hue bins are one color */
    const groups = [];
    const used = new Set();
    bins.map((b, i) => ({ i, w: b.w })).sort((p, q) => q.w - p.w).forEach(({ i, w }) => {
      if (used.has(i) || w <= 0) return;
      const g = { w: 0, r: 0, g: 0, b: 0 };
      [i - 1, i, i + 1].forEach((k) => { const j = (k + BINS) % BINS; if (used.has(j)) return; used.add(j); g.w += bins[j].w; g.r += bins[j].r; g.g += bins[j].g; g.b += bins[j].b; });
      groups.push(g);
    });
    groups.sort((p, q) => q.w - p.w);
    const top = groups.length ? groups[0].w : 0;
    const colors = groups.filter((g) => g.w > 0 && g.w >= top * 0.12).slice(0, 4).map((g) => hexOf([g.r / g.w, g.g / g.w, g.b / g.w]));
    const tone = boxed || !seen ? 'mid' : dark / seen >= 0.6 ? 'dark' : light / seen >= 0.6 ? 'light' : 'mid';
    return { colors, tone, boxed, neutral: !colors.length };
  }
  /* The size a logo is kept at: no wider or taller than it needs to be for a header, never blown up. */
  function fitLogo(w, h, maxW, maxH) {
    const MW = maxW || 480; const MH = maxH || 160;
    if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
    const k = Math.min(1, MW / w, MH / h);
    return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  }

  /* ---------------------------------------------------------------- the website behind a person or a company */
  /* Mailbox providers: an address there says nothing about where someone works. */
  const FREE_MAIL = new Set(('gmail.com googlemail.com yahoo.com yahoo.co.in yahoo.co.uk ymail.com rocketmail.com outlook.com hotmail.com hotmail.co.uk live.com msn.com '
    + 'icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.net mail.com zoho.com zohomail.com yandex.com yandex.ru rediffmail.com '
    + 'comcast.net verizon.net att.net sbcglobal.net bellsouth.net cox.net charter.net earthlink.net fastmail.com hey.com duck.com qq.com 163.com').split(' '));
  const hostOf = (v) => {
    let s = str(v).trim().toLowerCase();
    if (!s || /\s/.test(s) || s.includes('@')) return '';
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#:].*$/, '').replace(/^www\./, '').replace(/\.$/, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) && /[a-z]{2,}$/.test(s) ? s : '';
  };
  const emailDomain = (email) => { const m = /^[^@\s]+@([^@\s]+)$/.exec(str(email).trim().toLowerCase()); return m ? hostOf(m[1]) : ''; };
  const freeMail = (domain) => FREE_MAIL.has(str(domain).toLowerCase());
  /* Where to look for a logo: the company's website in the CRM first; with none, the person's work email domain,
     never a mailbox provider's. `from` says which, so the screen can say so. Only the domain is ever returned. */
  function siteFor(pick) {
    const acct = pick && pick.account;
    const web = acct ? hostOf(acct.domain) || hostOf(acct.website) : '';
    if (web) return { site: web, from: 'website' };
    const mails = [];
    if (pick && pick.person) mails.push(pick.person.email);
    (pick && pick.people ? pick.people : []).forEach((p) => mails.push(p.email));
    const counts = new Map();
    mails.map(emailDomain).filter((d) => d && !freeMail(d)).forEach((d) => counts.set(d, (counts.get(d) || 0) + 1));
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) return { site: best[0], from: 'email' };
    return { site: '', from: null };
  }
  const fold = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  /* People and companies for what was typed, best first: the name starts with it, a word of it does, it holds it.
     Each row says where its logo would be looked for. People: {id, name, title, account, account_id, email};
     accounts: {id, name, website, domain}. */
  function suggest(q, people, accounts, max) {
    const needle = fold(q);
    if (needle.length < 2) return [];
    const byAcct = new Map((accounts || []).map((a) => [str(a.id), a]));
    const staff = new Map();
    (people || []).forEach((p) => { const k = str(p.account_id); if (!k) return; if (!staff.has(k)) staff.set(k, []); staff.get(k).push(p); });
    const rank = (name) => { const n = fold(name); if (!n) return 9; if (n.startsWith(needle)) return 0; if (n.split(/[\s,./&-]+/).some((w) => w.startsWith(needle))) return 1; return n.includes(needle) ? 2 : 9; };
    const out = [];
    (accounts || []).forEach((a) => {
      const r = rank(a.name);
      if (r > 2) return;
      const s = siteFor({ account: a, people: staff.get(str(a.id)) || [] });
      out.push({ kind: 'account', id: str(a.id), label: str(a.name), sub: 'Company', company: str(a.name), site: s.site, from: s.from, r, w: s.site ? 0 : 1 });
    });
    (people || []).forEach((p) => {
      const r = rank(p.name);
      if (r > 2) return;
      const a = byAcct.get(str(p.account_id)) || null;
      const s = siteFor({ account: a, person: p });
      out.push({ kind: 'person', id: str(p.id), label: str(p.name), sub: [p.title, p.account].filter(Boolean).join(', ') || 'Person', company: str((a && a.name) || p.account || ''), site: s.site, from: s.from, r: r + 0.5, w: s.site ? 0 : 1 });
    });
    out.sort((x, y) => x.r - y.r || x.w - y.w || x.label.localeCompare(y.label));
    return out.slice(0, max || 8).map(({ r, w, ...row }) => row);
  }
  const escapeRe = (s) => str(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return { SURF, rgbOf, hexOf, lum, contrast, toOklch, fromOklch, inkOn, accentSet, palette, fitLogo, hostOf, emailDomain, freeMail, siteFor, suggest, escapeRe };
});
