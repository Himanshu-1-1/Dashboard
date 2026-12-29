/* A visitor's logo: found on their website or read from a file, any kind of picture a browser shows (PNG, JPG, SVG, WebP,
   GIF, ICO), trimmed and drawn as a small PNG. Only that PNG is used and kept, so nothing in a file can run. */
(() => {
  'use strict';
  const R = window.CC_BRAND_RULES; const NET = window.FD_NET; const MAX = 88000;
  const draw = (blob) => new Promise((ok, no) => {
    const url = URL.createObjectURL(blob); const img = new Image(); const end = (fn, v) => { URL.revokeObjectURL(url); fn(v); };
    img.onerror = () => end(no, new Error('That file is not a picture this browser can show.'));
    img.onload = () => {
      try {
        const vector = /svg/i.test(blob.type || ''); let w = img.naturalWidth; let hh = img.naturalHeight; if (!(w > 0) || !(hh > 0)) { w = 480; hh = 160; }
        const k = Math.min(480 / w, 160 / hh); const fit = vector ? { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(hh * k)) } : R.fitLogo(w, hh);
        const c = document.createElement('canvas'); c.width = fit.w; c.height = fit.h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, fit.w, fit.h);
        let px = g.getImageData(0, 0, fit.w, fit.h); let x0 = fit.w; let y0 = fit.h; let x1 = -1; let y1 = -1;
        for (let y = 0; y < fit.h; y += 1) for (let x = 0; x < fit.w; x += 1) if (px.data[4 * (y * fit.w + x) + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) throw new Error('That picture is empty.');
        const copy = (from, sx, sy, sw, sh, dw, dh) => { const d = document.createElement('canvas'); d.width = Math.max(1, dw); d.height = Math.max(1, dh); d.getContext('2d', { willReadFrequently: true }).drawImage(from, sx, sy, sw, sh, 0, 0, d.width, d.height); return d; };
        let out = copy(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, x1 - x0 + 1, y1 - y0 + 1); px = out.getContext('2d').getImageData(0, 0, out.width, out.height);
        const pal = R.palette(px.data, out.width, out.height); let png = out.toDataURL('image/png');
        for (let i = 0; i < 6 && png.length > MAX; i += 1) { out = copy(out, 0, 0, out.width, out.height, Math.round(out.width * 0.75), Math.round(out.height * 0.75)); png = out.toDataURL('image/png'); }
        if (png.length > MAX) throw new Error('That picture has too much detail for a logo. Try a simpler file.');
        end(ok, { src: png, w: out.width, h: out.height, colors: pal.colors, tone: pal.boxed ? 'mid' : pal.tone });
      } catch (e) { end(no, e && e.name === 'SecurityError' ? new Error('This browser would not read that picture. Add the logo as a PNG.') : e); }
    };
    img.src = url;
  });
  /* a picture that stood in the page itself comes as a data address: nothing to fetch */
  const blobOf = (data) => { const m = /^data:(image\/[a-z.+-]+)((?:;[a-z0-9=-]+)*),([\s\S]*)$/i.exec(data); if (!m) throw new Error('not a picture'); const text = /;base64/i.test(m[2]) ? atob(m[3]) : decodeURIComponent(m[3]); return /;base64/i.test(m[2]) ? new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type: m[1] }) : new Blob([text], { type: m[1] }); };
  /* Every picture their home page offers that can really be drawn, the likeliest logo first. */
  const fromSite = async (host) => {
    const got = await NET.site(host);
    const all = await Promise.all(got.candidates.slice(0, 6).map(async (c) => { try { const r = await draw(/^data:/.test(c.url) ? blobOf(c.url) : await NET.picture(c.url)); return r.w >= 16 && r.h >= 12 ? r : null; } catch (e) { return null; } }));
    const found = []; all.forEach((r) => { if (r && !found.some((x) => x.src === r.src)) found.push(r); });
    return { name: got.name || '', found };
  };
  window.FD_LOGO = { draw, fromSite };
})();
