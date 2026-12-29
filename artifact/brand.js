/* A demo login's own look, set on the Logins screen (Hemang, Dec 16, 2026): find the prospect in the CRM, read their
   logo from their website (or from their work email's domain when the CRM has no website), or upload one; pick the
   accent color the logo carries; see it before saving. artifact/users.js shows this block inside Add a person and
   Change whenever the Demo role is ticked, and calls save() once the login itself is saved.

   The logo a manager chooses is drawn here, in this browser, and only that drawing (a PNG) is sent and kept: no file
   from another site is stored or shown to a prospect as it came. The search reads the contacts and companies already
   on this page; only a domain and a company name ever leave it. Rules in artifact/brand-rules.js; the backend's side
   in backend/brand.js. Public passcode-locked site only. */
(function () {
  'use strict';
  const R = window.CC_BRAND_RULES;
  if (!R) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');
  const MAX_LOGO_CHARS = 266000;            /* a 200 KB PNG as base64 */
  const MAX_UPLOAD = 2 * 1024 * 1024;
  const KIND_WORD = { logo: 'Logo on their site', icon: 'Site icon', shared: 'Image they share', upload: 'Uploaded', kept: 'Their logo now' };
  const capOf = (c) => (c.w > 0 && c.h > 0 ? `${KIND_WORD[c.kind] || 'Image'}, ${c.w} by ${c.h}` : KIND_WORD[c.kind] || 'Image');
  const FROM_WORD = {
    website: 'Website from the company’s record in the CRM.',
    email: 'The CRM has no website for them, so this is their work email’s domain.',
  };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const str = (v) => (v == null ? '' : String(v));
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();
  /* what the dashboard is called, as the page itself says it (demo/demo.js reads the same words) */
  const pageName = () => one((document.querySelector('.cc-head h1') || {}).textContent) || 'Command Center';
  let uid = 0;

  const authHeaders = () => { const u = window.CC_USER; if (!u || !u.name || !u.auth) throw new Error('Sign in again to manage logins.'); return { 'x-cc-user': u.name, 'x-cc-auth': u.auth }; };
  const call = async (method, path, body) => {
    let res;
    try { res = await fetch(base() + path, { method, cache: 'no-store', headers: { 'content-type': 'application/json', ...authHeaders() }, body: body ? JSON.stringify(body) : undefined }); }
    catch (err) { throw new Error('The sign-in service didn’t answer. Check the connection and try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) { const e = new Error((j && j.error) || 'That didn’t work. Try again.'); e.status = res.status; e.code = j && j.code; throw e; }
    return j;
  };
  const rows = (id) => { try { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };

  /* ---------------------------------------------------------------- drawing a logo here */
  /* Any image (a file, or a candidate passed through the backend) becomes a trimmed PNG no larger than a header
     needs, with what its pixels say. Throws a plain sentence when it can't be read. */
  const rasterize = (blob, kind) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const done = (fn, v) => { URL.revokeObjectURL(url); fn(v); };
    img.onerror = () => done(reject, new Error('That image could not be read. Try another one, or upload a PNG.'));
    img.onload = () => {
      try {
        const vector = /svg/i.test(blob.type || '');
        let w = img.naturalWidth; let h = img.naturalHeight;
        if (!(w > 0) || !(h > 0)) { w = 480; h = 160; }
        /* a vector logo is drawn at the size it is kept at; a bitmap is never blown up */
        const fit = vector ? (() => { const k = Math.min(480 / w, 160 / h); return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }; })() : R.fitLogo(w, h);
        const c = document.createElement('canvas'); c.width = fit.w; c.height = fit.h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, fit.w, fit.h);
        let data = g.getImageData(0, 0, fit.w, fit.h);
        /* trim the clear margin around the mark */
        let x0 = fit.w; let y0 = fit.h; let x1 = -1; let y1 = -1;
        for (let y = 0; y < fit.h; y += 1) for (let x = 0; x < fit.w; x += 1) if (data.data[4 * (y * fit.w + x) + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) throw new Error('That image is empty.');
        let out = c;
        if (x0 > 0 || y0 > 0 || x1 < fit.w - 1 || y1 < fit.h - 1) {
          out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
          out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
          data = out.getContext('2d').getImageData(0, 0, out.width, out.height);
        }
        const pal = R.palette(data.data, out.width, out.height);
        let png = out.toDataURL('image/png');
        for (let i = 0; i < 5 && png.length > MAX_LOGO_CHARS; i += 1) {
          const s = document.createElement('canvas'); s.width = Math.max(1, Math.round(out.width * 0.7)); s.height = Math.max(1, Math.round(out.height * 0.7));
          s.getContext('2d').drawImage(out, 0, 0, s.width, s.height);
          out = s; png = out.toDataURL('image/png');
        }
        if (png.length > MAX_LOGO_CHARS) throw new Error('That image is too detailed to keep as a logo. Try a simpler file.');
        done(resolve, { kind, png, w: out.width, h: out.height, colors: pal.colors, tone: pal.tone, boxed: pal.boxed });
      } catch (err) {
        done(reject, err && err.name === 'SecurityError' ? new Error('This browser would not read that image. Upload the logo as a PNG instead.') : err);
      }
    };
    img.src = url;
  });
  const fetchCandidate = async (c) => {
    const res = await fetch(`${base()}/logins/brand/image?u=${encodeURIComponent(c.url)}`, { cache: 'no-store', headers: authHeaders() });
    if (!res.ok) throw new Error('not an image');
    return rasterize(await res.blob(), c.kind);
  };

  /* ---------------------------------------------------------------- the block */
  const blank = () => ({ loaded: false, loading: false, had: null, q: '', from: null, name: '', site: '', theme: null, cands: [], chosen: -1, logo: null, tone: null, accent: '', busy: '', err: '', note: '', dirty: false, cleared: false, seq: 0 });
  const isDemo = (form, demoRole) => Boolean(demoRole && form.roles && form.roles.has(demoRole));
  const swatches = (b) => {
    const out = [];
    const add = (hex, why) => { const s = R.accentSet(hex); if (!s || s.neutral || out.some((o) => o.hex === s.accent)) return; out.push({ hex: s.accent, why }); };
    const c = b.chosen >= 0 ? b.cands[b.chosen] : null;
    (c ? c.colors : []).forEach((h) => add(h, 'From the logo'));
    if (b.theme) add(b.theme, 'Their site’s own color');
    if (b.accent) add(b.accent, 'Chosen');
    return out;
  };
  const choose = (b, i) => {
    b.chosen = i;
    const c = b.cands[i];
    b.logo = c ? c.png : null;
    b.tone = c ? c.tone : null;
    const first = c && c.colors.length ? c.colors[0] : b.theme && !R.accentSet(b.theme).neutral ? b.theme : '';
    const s = first ? R.accentSet(first) : null;
    b.accent = s && !s.neutral ? s.accent : '';
    b.dirty = true; b.cleared = false;
  };

  function block(form, person, demoRole) {
    if (!form.brand) form.brand = blank();
    const b = form.brand;
    const id = `cc-brd-${++uid}`;
    const fs = el('fieldset', 'cc-usr-fs cc-brd');
    fs.dataset.norl = '';
    const body = el('div', 'cc-brd-body');
    fs.append(el('legend', null, 'Their logo and colors'), body);

    const mini = (mode, set) => {
      const surf = R.SURF[mode];
      const m = set && !set.neutral ? set[mode] : { fill: surf.ink, ink: surf.bg, text: surf.ink };
      const box = el('div', 'cc-brd-mini');
      box.style.background = surf.bg; box.style.color = surf.ink;
      box.style.setProperty('--b-fill', m.fill); box.style.setProperty('--b-ink', m.ink); box.style.setProperty('--b-line', mode === 'light' ? 'rgba(11,11,11,.28)' : 'rgba(255,255,255,.16)');
      const bar = el('div', 'cc-brd-mini-bar');
      const row = el('div', 'cc-brd-mini-row');
      if (b.logo) {
        const plate = el('span', 'cc-brd-mini-plate');
        if (mode === 'dark' && b.tone === 'dark') { plate.style.background = '#ffffff'; plate.classList.add('cc-brd-plated'); }
        if (mode === 'light' && b.tone === 'light') { plate.style.background = '#16181d'; plate.classList.add('cc-brd-plated'); }
        const im = el('img'); im.src = b.logo; im.alt = '';
        plate.append(im); row.append(plate);
      }
      row.append(el('span', 'cc-brd-mini-title', `${one(b.name) || 'Their company'} ${pageName()}`));
      const tabs = el('div', 'cc-brd-mini-tabs');
      ['My day', 'B2B', 'Deals'].forEach((t, i) => tabs.append(el('span', i === 0 ? 'cc-brd-mini-tab cc-brd-on' : 'cc-brd-mini-tab', t)));
      const foot = el('div', 'cc-brd-mini-foot');
      foot.append(el('span', 'cc-brd-mini-btn', 'Ask AI'), el('span', 'cc-brd-mini-cap', mode === 'light' ? 'Light' : 'Dark'));
      box.append(bar, row, tabs, foot);
      return box;
    };

    const render = () => {
      body.replaceChildren();
      fs.hidden = !isDemo(form, demoRole);
      if (fs.hidden) return;
      body.append(el('p', 'cc-usr-hint', 'Optional. Their demo then carries their logo, their company’s name as the firm, and one accent color. Every person and company in the data stays made up.'));
      if (b.loading) { body.append(el('p', 'cc-usr-hint', 'Reading what is set for them…')); return; }

      /* find them in the CRM */
      const findLab = el('label', 'cc-usr-label', 'Find them in the CRM'); findLab.htmlFor = `${id}-q`;
      const wrap = el('div', 'cc-brd-find');
      const q = el('input', 'cc-usr-in'); q.type = 'search'; q.id = `${id}-q`; q.value = b.q; q.autocomplete = 'off'; q.placeholder = 'A person or a company'; q.setAttribute('role', 'combobox'); q.setAttribute('aria-expanded', 'false'); q.setAttribute('aria-controls', `${id}-list`); q.setAttribute('aria-autocomplete', 'list');
      const list = el('ul', 'cc-brd-list'); list.id = `${id}-list`; list.setAttribute('role', 'listbox'); list.hidden = true;
      let hits = []; let at = -1;
      const pick = (h) => {
        b.q = h.label; b.from = h.from; b.site = h.site || b.site; if (h.company) b.name = h.company; else if (h.kind === 'account') b.name = h.label;
        b.note = h.site ? FROM_WORD[h.from] : 'The CRM has no website or work email for them. Type their website, or upload the logo.';
        b.dirty = true; render();
        const go = body.querySelector('.cc-brd-grab'); if (go && h.site) go.focus();
      };
      const drawList = () => {
        list.replaceChildren();
        hits.forEach((h, i) => {
          const li = el('li', 'cc-brd-hit' + (i === at ? ' cc-brd-at' : '')); li.setAttribute('role', 'option'); li.id = `${id}-o${i}`; li.setAttribute('aria-selected', i === at ? 'true' : 'false');
          li.append(el('span', 'cc-brd-hit-name', h.label), el('span', 'cc-brd-hit-sub', h.sub), el('span', 'cc-brd-hit-site', h.site ? `${h.site}${h.from === 'email' ? ' (from their email)' : ''}` : 'No website on record'));
          li.addEventListener('mousedown', (e) => { e.preventDefault(); pick(h); });
          list.append(li);
        });
        list.hidden = !hits.length; q.setAttribute('aria-expanded', hits.length ? 'true' : 'false');
        if (at >= 0) q.setAttribute('aria-activedescendant', `${id}-o${at}`); else q.removeAttribute('aria-activedescendant');
      };
      q.addEventListener('input', () => { b.q = q.value; hits = R.suggest(q.value, rows('qa_contact_rows'), rows('qa_account_rows'), 8); at = -1; drawList(); });
      q.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); at = (at + 1) % hits.length; drawList(); }
        else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); at = (at - 1 + hits.length) % hits.length; drawList(); }
        else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); pick(hits[at]); }
        else if (e.key === 'Escape' && hits.length) { e.stopPropagation(); hits = []; at = -1; drawList(); }
      });
      q.addEventListener('blur', () => { setTimeout(() => { hits = []; at = -1; if (list.isConnected) drawList(); }, 120); });
      wrap.append(q, list);
      body.append(findLab, wrap);
      if (b.note) body.append(el('p', 'cc-usr-hint cc-brd-note', b.note));

      /* name and website */
      const two = el('div', 'cc-brd-two');
      const nWrap = el('div', 'cc-brd-field');
      const nLab = el('label', 'cc-usr-label', 'Company name in their demo'); nLab.htmlFor = `${id}-n`;
      const name = el('input', 'cc-usr-in'); name.type = 'text'; name.id = `${id}-n`; name.maxLength = 60; name.value = b.name; name.autocomplete = 'off';
      name.addEventListener('input', () => { b.name = name.value; b.dirty = true; body.querySelectorAll('.cc-brd-mini-title').forEach((t) => { t.textContent = `${one(b.name) || 'Their company'} ${pageName()}`; }); });
      nWrap.append(nLab, name);
      const sWrap = el('div', 'cc-brd-field');
      const sLab = el('label', 'cc-usr-label', 'Their website'); sLab.htmlFor = `${id}-s`;
      const srow = el('div', 'cc-brd-siterow');
      const site = el('input', 'cc-usr-in'); site.type = 'text'; site.id = `${id}-s`; site.value = b.site; site.placeholder = 'example.com'; site.autocomplete = 'off'; site.spellcheck = false;
      site.addEventListener('input', () => { b.site = site.value; b.dirty = true; });
      const grabBtn = btn('cc-go cc-brd-grab', b.busy === 'grab' ? 'Reading their site…' : 'Find their logo', () => grab());
      grabBtn.disabled = Boolean(b.busy);
      site.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); grab(); } });
      srow.append(site, grabBtn);
      sWrap.append(sLab, srow);
      two.append(nWrap, sWrap);
      body.append(two);

      /* candidates, or an upload */
      if (b.cands.length) {
        const grid = el('div', 'cc-brd-grid'); grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Logos found');
        b.cands.forEach((c, i) => {
          const t = btn('cc-brd-cand', null, () => { choose(b, i); render(); });
          t.setAttribute('aria-pressed', i === b.chosen ? 'true' : 'false');
          const plates = el('span', 'cc-brd-plates');
          ['light', 'dark'].forEach((mode) => { const p = el('span', `cc-brd-plate cc-brd-${mode}`); const im = el('img'); im.src = c.png; im.alt = ''; p.append(im); plates.append(p); });
          t.append(plates, el('span', 'cc-brd-cand-cap', `${i === b.chosen ? 'Chosen: ' : ''}${capOf(c)}`));
          t.setAttribute('aria-label', `${capOf(c)}${c.w > 0 ? ' pixels' : ''}${i === b.chosen ? ', chosen' : ''}`);
          grid.append(t);
        });
        body.append(el('p', 'cc-usr-label cc-brd-sub', 'Choose their logo'), grid);
      }
      const upRow = el('div', 'cc-brd-uprow');
      const file = el('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/svg+xml,image/webp,image/gif,image/x-icon,.ico'; file.hidden = true; file.id = `${id}-f`;
      file.addEventListener('change', () => { const f = file.files && file.files[0]; file.value = ''; if (f) upload(f); });
      const upBtn = btn('cc-go', b.busy === 'upload' ? 'Reading the file…' : 'Upload a logo', () => file.click());
      upBtn.disabled = Boolean(b.busy);
      upRow.append(file, upBtn, el('span', 'cc-usr-hint', 'PNG, JPG, SVG or WebP, 2 MB at most. A wide logo on a clear background works best.'));
      body.append(upRow);
      if (b.busy === 'cands') body.append(el('p', 'cc-usr-hint', 'Looking at the images on their site…'));
      const err = el('p', 'cc-usr-err', b.err); err.setAttribute('role', 'alert'); err.hidden = !b.err;
      body.append(err);

      /* accent */
      if (b.logo || b.accent || b.theme) {
        const sw = swatches(b);
        const row = el('div', 'cc-brd-colors'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Accent color');
        sw.forEach((s) => {
          const t = btn('cc-brd-sw', null, () => { b.accent = s.hex; b.dirty = true; render(); });
          t.setAttribute('aria-pressed', b.accent === s.hex ? 'true' : 'false'); t.title = `${s.why}: ${s.hex}`; t.setAttribute('aria-label', `${s.why}, ${s.hex}`);
          const dot = el('span', 'cc-brd-dot'); dot.style.background = s.hex; t.append(dot, el('span', null, s.hex));
          row.append(t);
        });
        const none = btn('cc-brd-sw', 'No color', () => { b.accent = ''; b.dirty = true; render(); });
        none.setAttribute('aria-pressed', b.accent ? 'false' : 'true'); none.title = 'Keep the dashboard’s own neutral look';
        const pickLab = el('label', 'cc-brd-pick'); pickLab.append(el('span', null, 'Another color'));
        const pick = el('input'); pick.type = 'color'; pick.value = b.accent || '#3366cc';
        pick.addEventListener('change', () => { const s = R.accentSet(pick.value); b.accent = s && !s.neutral ? s.accent : ''; b.dirty = true; render(); });
        pickLab.append(pick);
        row.append(none, pickLab);
        body.append(el('p', 'cc-usr-label cc-brd-sub', 'Accent color'), row);
        const set = b.accent ? R.accentSet(b.accent) : null;
        const why = !b.accent
          ? (b.logo && !sw.length ? 'Their logo is black, white or gray, so the dashboard keeps its own look unless you pick a color.' : 'No accent: the dashboard keeps its own look.')
          : set && (set.light.fill !== set.accent || set.dark.fill !== set.accent) ? 'The color is used a shade darker or lighter where it has to be, so it stays readable in light and dark mode. Green, red and amber on the dashboard keep their meaning.'
            : 'Used on the top bar, the open tab, the main buttons and the demo’s banner. Green, red and amber on the dashboard keep their meaning.';
        body.append(el('p', 'cc-usr-hint', why));
        const prev = el('div', 'cc-brd-prev'); prev.setAttribute('aria-label', 'How their demo’s header will look');
        prev.append(mini('light', set), mini('dark', set));
        body.append(el('p', 'cc-usr-label cc-brd-sub', 'How it will look'), prev);
      }
      if (b.had && !b.cleared) {
        body.append(btn('cc-go cc-brd-clear', 'Remove their logo and colors', () => { Object.assign(b, blank(), { loaded: true, had: b.had, cleared: true, dirty: true, note: 'Their demo will show the made-up firm again once you save.' }); render(); }));
      }
    };

    const fail = (msg) => { b.busy = ''; b.err = msg; render(); };
    const grab = async () => {
      if (b.busy) return;
      const host = R.hostOf(b.site);
      if (!host) { fail('Type their website as a domain, such as example.com.'); return; }
      const seq = ++b.seq;
      b.busy = 'grab'; b.err = ''; render();
      let j;
      try { j = await call('POST', '/logins/brand/grab', { site: host }); } catch (err) { if (seq === b.seq) fail(err.message); return; }
      if (seq !== b.seq) return;
      b.theme = j.theme || null;
      if (!one(b.name) && j.name) b.name = j.name;
      b.busy = 'cands'; render();
      const kept = b.cands.filter((c) => c.kind === 'upload' || c.kind === 'kept');
      const got = await Promise.all((j.candidates || []).map((c) => fetchCandidate(c).catch(() => null)));
      if (seq !== b.seq) return;
      /* the same picture found twice (an icon listed under two names) is offered once */
      const seen = new Set(kept.map((c) => c.png));
      const fresh = got.filter((c) => c && !seen.has(c.png) && seen.add(c.png));
      b.cands = [...fresh, ...kept];
      b.busy = '';
      if (!fresh.length) { b.err = 'No usable logo was found on that site. Upload one instead.'; b.chosen = kept.length ? b.cands.length - 1 : -1; if (b.chosen < 0) { b.logo = null; b.tone = null; } render(); return; }
      choose(b, 0);
      render();
    };
    const upload = async (f) => {
      if (b.busy) return;
      if (f.size > MAX_UPLOAD) { fail('That file is over 2 MB. Use a smaller one.'); return; }
      if (!/^image\//.test(f.type || '') && !/\.ico$/i.test(f.name || '')) { fail('That file is not an image.'); return; }
      const seq = ++b.seq;
      b.busy = 'upload'; b.err = ''; render();
      let c;
      try { c = await rasterize(f, 'upload'); } catch (err) { if (seq === b.seq) fail(err.message || 'That image could not be read.'); return; }
      if (seq !== b.seq) return;
      b.cands = [...b.cands.filter((x) => x.kind !== 'upload'), c];
      b.busy = '';
      choose(b, b.cands.length - 1);
      render();
    };

    /* an existing brand is read once, when Change is opened on a login that has one */
    if (!b.loaded && person && person.brand && isDemo(form, demoRole)) {
      b.loading = true;
      call('GET', `/logins/brand?id=${encodeURIComponent(person.id)}`).then((j) => {
        const x = j.brand;
        if (x) {
          Object.assign(b, { had: x.rev, name: x.name || '', site: x.site || '', accent: x.accent || '', tone: x.tone || null, logo: x.logo || null });
          if (x.logo) { b.cands = [{ kind: 'kept', png: x.logo, w: 0, h: 0, colors: x.accent ? [x.accent] : [], tone: x.tone || 'mid', boxed: false, kept: true }]; b.chosen = 0; }
        }
      }).catch((err) => { b.err = `What is set for them could not be read: ${err.message}`; }).then(() => { b.loaded = true; b.loading = false; if (fs.isConnected) render(); });
    } else b.loaded = true;
    render();
    /* a kept logo's size is not known until it is drawn */
    return { node: fs, update: render };
  }

  /* What stops a save, as a sentence, or ''. */
  function problem(form, demoRole) {
    const b = form && form.brand;
    if (!b || !b.dirty || b.cleared || !isDemo(form, demoRole)) return '';
    if (b.busy) return 'Their logo is still being read. Wait a moment, then save.';
    if (!b.logo && !b.accent) return '';
    if (!one(b.name)) return 'Type the company’s name as it should show in their demo.';
    if (one(b.site) && !R.hostOf(b.site)) return 'Type their website as a domain, such as example.com, or leave it empty.';
    return '';
  }
  /* Saves (or removes) the brand for a login that now exists. Resolves to a sentence saying what happened, or ''. */
  async function save(id, brand, stillDemo) {
    const b = brand;
    if (!b || !b.dirty) return '';
    if (!stillDemo || b.cleared || (!b.logo && !b.accent)) {
      if (!b.had) return '';
      await call('POST', '/logins/brand/clear', { id });
      return 'Their logo and colors were removed.';
    }
    await call('POST', '/logins/brand/save', { id, name: one(b.name), site: R.hostOf(b.site) || null, accent: b.accent || null, tone: b.tone || null, logo: b.logo || null });
    return 'Their demo now carries their logo and colors; an open demo picks it up within a few minutes.';
  }
  /* The small mark in the people list. */
  function chip(p) {
    if (!p || !p.brand) return null;
    const c = el('span', 'cc-brd-chip');
    c.title = `Their demo shows ${p.brand.has_logo ? 'their logo' : 'no logo'}${p.brand.accent ? ' and their color' : ''}, as ${p.brand.name}`;
    if (p.brand.accent) { const d = el('span', 'cc-brd-dot'); d.style.background = p.brand.accent; c.append(d); }
    c.append(el('span', null, `Branded as ${p.brand.name}`));
    return c;
  }

  window.CC_BRAND_UI = { block, problem, save, chip };
})();
