/* A glass look for what floats above the page (Hemang, Dec 29, 2026: "something in the middle where it is similar to what
   we have currently, but the liquid glass feel").

   The page keeps its layout, its paper colors and its two typefaces. What changes is the layer of controls: the menu, the
   search, the buttons, the panels that open on top. They are glass, and they stay in sight: the menu rides along at the
   top of the window with the search beside it, and what passes under them bends at their edges.

   - The bend is real. In Chrome and Edge an SVG filter moves the pixels behind the glass the way a thick edge would
     (lens() below draws the map it needs, once per size). Other browsers get the same glass with a plain blur.
   - The chosen section, tab or view sits under a drop that runs to the next one when it is pressed.
   - Everything to read stays on solid cards. CC_LOOK.set('glass', 2) lets the page's color through the cards as well.

   Off unless somebody turns it on; that browser remembers. set('') puts every part back.
   A self-contained add-on. Undo: drop the two files. */
(() => {
  'use strict';
  if (window.CC_LOOK) return;
  const root = document.documentElement;
  const shell = document.querySelector('.cc-shell');
  const grid = document.getElementById('top');
  const head = grid && grid.querySelector('.cc-head');
  const find = document.getElementById('cc-find');
  const menu = document.getElementById('cc-tabs');
  if (!shell || !head || !find || !menu) return;
  const KEY = 'cc-look-v1';
  const WIDE = window.matchMedia('(min-width: 761px)');
  const el = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
  let on = false;

  /* ---------- moving a part, and putting it back ---------- */
  const home = new Map();
  const move = (n, to) => { if (n.parentElement === to) return; if (!home.has(n)) { const c = document.createComment(''); n.before(c); home.set(n, c); } to.append(n); };
  const back = (n) => { const c = home.get(n); if (c) { c.replaceWith(n); home.delete(n); } };
  const top = el('div', 'gl-top'); const dock = el('div', 'gl-dock'); const bar = el('div', 'gl-bar'); const veil = el('div', 'gl-veil');
  veil.setAttribute('aria-hidden', 'true');

  /* ---------- the bend at the edge ----------
     A map says, for every pixel of the glass, how far the light that reaches it was turned: red for left and right, green
     for up and down, the middle gray for not at all. The edge is a quarter circle a little flattened; the turn is Snell's
     law through it, so it is strongest at the very rim and gone a few pixels in. */
  const BENDS = Boolean(navigator.userAgentData && (navigator.userAgentData.brands || []).some((b) => /Chromium/.test(b.brand))) && typeof CSS !== 'undefined' && CSS.supports('backdrop-filter', 'url(#a)');
  const STEPS = 96;
  const TURN = (() => {
    const h = (x) => Math.pow(1 - Math.pow(1 - x, 4), 0.25); const out = [];
    for (let i = 0; i <= STEPS; i++) { const x = Math.max(0.004, i / STEPS); const a = Math.atan((h(Math.min(1, x + 0.002)) - h(x - 0.002)) / 0.004); out.push(Math.tan(a - Math.asin(Math.sin(a) / 1.5)) * h(x)); }
    const most = Math.max(...out); return out.map((v) => v / most);
  })();
  const drawMap = (W, H, R, E) => {
    const k = W * H > 220000 ? 0.5 : 1; const w = Math.max(2, Math.round(W * k)); const h = Math.max(2, Math.round(H * k)); const r = Math.min(R * k, w / 2, h / 2); const e = E * k;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    const im = g.getImageData(0, 0, w, h); const d = im.data; const depth = Math.ceil(e); const corner = Math.ceil(Math.max(e, r));
    for (let j = 0; j < h; j++) {
      const py = j + 0.5 - h / 2; const qy = Math.abs(py) - (h / 2 - r); const plain = j >= corner && j < h - corner;
      for (let i = 0; i < w; i++) {
        if (plain && i === depth && w - depth > i) i = w - depth; /* between the corners only the two ends are edge */
        const px = i + 0.5 - w / 2; const qx = Math.abs(px) - (w / 2 - r); let s; let nx = 0; let ny = 0;
        if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; s = l - r; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; } else if (qx > qy) { s = qx - r; nx = Math.sign(px); } else { s = qy - r; ny = Math.sign(py); }
        if (s > 0 || -s >= e) continue;
        const m = TURN[Math.round((-s / e) * STEPS)] * 127; const o = (j * w + i) * 4; d[o] = 128 - nx * m; d[o + 1] = 128 - ny * m;
      }
    }
    g.putImageData(im, 0, 0); return c.toDataURL();
  };
  const NS = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(NS, 'svg'); defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.setAttribute('aria-hidden', 'true'); defs.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  const channel = (n, v) => `<feColorMatrix in="${n}" values="${v}" result="${n}1"/>`;
  const lenses = new Map(); let count = 0;
  const cut = (e) => { const x = lenses.get(e); if (!x) return; clearTimeout(x.wait); if (x.node) x.node.remove(); x.node = null; x.key = ''; e.style.removeProperty('--gl-lens'); };
  const grind = (e) => {
    const x = lenses.get(e); if (!x || !on || !e.isConnected) return;
    const w = Math.round(e.offsetWidth); const h = Math.round(e.offsetHeight); if (w < 8 || h < 8) { cut(e); return; }
    const r = Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, h / 2); const key = [w, h, r].join('x'); if (key === x.key) return;
    cut(e); x.key = key; const { edge, bend, blur, split } = x.o; const id = 'gl-lens-' + (++count);
    const f = document.createElementNS(NS, 'filter'); f.id = id;
    for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
    const push = (n, s) => `<feDisplacementMap in="s" in2="m" scale="${s}" xChannelSelector="R" yChannelSelector="G" result="${n}"/>`;
    f.innerHTML = `<feImage href="${drawMap(w, h, r, edge)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="s"/>`
      + (split ? push('r', bend * (1 + split)) + channel('r', '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0') + push('g', bend) + channel('g', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0') + push('b', bend * (1 - split)) + channel('b', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')
        + '<feBlend in="r1" in2="g1" mode="screen" result="rg"/><feBlend in="rg" in2="b1" mode="screen"/>' : push('o', bend));
    defs.append(f); x.node = f; e.style.setProperty('--gl-lens', `url(#${id})`);
  };
  /* a map fits one size only: while a glass changes size it falls back to the blur, and gets a new map once it rests */
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver((list) => list.forEach(({ target: e }) => { const x = lenses.get(e); if (!x) return; const was = x.key; const now = [Math.round(e.offsetWidth), Math.round(e.offsetHeight)].join('x'); if (was && was.startsWith(now + 'x')) return; cut(e); x.wait = setTimeout(() => grind(e), was ? 160 : 0); })) : null;
  const lens = (e, o) => { if (!BENDS || !sizes || !e || lenses.has(e)) return; lenses.set(e, { o, key: '', node: null, wait: 0 }); sizes.observe(e); };
  const unlens = (e) => { if (!lenses.has(e)) return; cut(e); sizes.unobserve(e); lenses.delete(e); };

  /* ---------- the drop under what is chosen ---------- */
  const TRAYS = [['.cc-secs', '.cc-sec[aria-current="true"]'], ['.cc-tabgroup', '.cc-tab[aria-selected="true"]'], ['.cc-bw-bar', '.cc-bw-view[aria-selected="true"]']];
  const settle = (box, sel) => {
    const to = box.querySelector(sel); let d = box.querySelector(':scope > .gl-drop');
    if (!to || !to.offsetWidth) { if (d) d.hidden = true; return; }
    const fresh = !d || d.hidden; if (!d) { d = el('span', 'gl-drop'); d.setAttribute('aria-hidden', 'true'); box.prepend(d); } d.hidden = false;
    const l = to.offsetLeft; const at = [l, box.clientWidth - l - to.offsetWidth, to.offsetTop, to.offsetHeight]; const key = at.join(); if (d.dataset.at === key) return;
    d.classList.toggle('gl-now', fresh); d.classList.toggle('gl-right', !fresh && l > parseFloat(d.style.left)); d.dataset.at = key;
    d.style.left = at[0] + 'px'; d.style.right = at[1] + 'px'; d.style.top = at[2] + 'px'; d.style.height = at[3] + 'px';
    if (fresh) { d.getBoundingClientRect(); d.classList.remove('gl-now'); }
  };
  let frame = 0;
  const drops = () => { frame = 0; if (!on) return; TRAYS.forEach(([box, sel]) => shell.querySelectorAll(box).forEach((b) => { if (b.offsetWidth) settle(b, sel); })); measure(); };
  const soon = () => { if (!frame) frame = requestAnimationFrame(drops); };
  const watch = new MutationObserver(soon);
  const trays = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;

  /* ---------- the menu and the search, riding along ---------- */
  const secs = menu.querySelector('.cc-secs'); const name = head.querySelector('h1'); const lock = document.getElementById('cc-lock');
  function measure() {
    if (!WIDE.matches) return; const s = shell.style;
    s.setProperty('--gl-name', (name ? name.offsetWidth : 0) + 'px'); s.setProperty('--gl-menu', (secs ? secs.offsetWidth : 0) + 'px'); s.setProperty('--gl-lock', (lock && lock.offsetWidth ? lock.offsetWidth + 20 : 0) + 'px');
  }
  let ticking = 0; let slim = false; let turn = 0;
  const ride = () => {
    ticking = 0; if (!on) return; const y = Math.max(0, window.scrollY); const docked = shell.classList.contains('gl-docked'); if (docked ? y < 6 : y > 14) shell.classList.toggle('gl-docked', !docked);
    /* reading on puts the second row of the menu away; turning back, or reaching for the menu, brings it out again */
    if (slim ? y < turn - 36 || y < 140 : y > turn + 48 && y > 180) { slim = !slim; turn = y; shell.classList.toggle('gl-slim', slim); } else turn = slim ? Math.max(turn, y) : Math.min(turn, y);
  };
  const scrolled = () => { if (!ticking) ticking = requestAnimationFrame(ride); };
  /* the light on a glass follows the pointer */
  let lit = null; let glow = 0; let where = null;
  const light = () => { glow = 0; if (!where) return; const g = where.target.closest ? where.target.closest('.gl-bar .cc-secs, .gl-bar .cc-tabgroup, .gl-dock .cc-fd-row') : null; if (lit && lit !== g) lit.style.removeProperty('--gl-x'); lit = g; if (!g) return; const r = g.getBoundingClientRect(); g.style.setProperty('--gl-x', Math.round(where.clientX - r.left) + 'px'); };
  const pointed = (e) => { if (e.pointerType !== 'mouse') return; where = e; if (!glow) glow = requestAnimationFrame(light); };

  /* ---------- a panel that opens on top ---------- */
  const pane = (d) => (d.matches('.cc-fx-drawer') ? null : d.matches('.cc-nz-dlg, .cc-demo-dlg') ? d : d.firstElementChild);
  const panels = new MutationObserver((list) => list.forEach(({ target: d }) => { if (d.nodeName !== 'DIALOG') return; if (d.open) lens(pane(d), { edge: 22, bend: 46, blur: 7, split: 0 }); else [...lenses.keys()].filter((e) => d.contains(e) || !e.isConnected).forEach(unlens); }));

  /* ---------- on and off ---------- */
  const place = () => {
    if (!on) return;
    if (WIDE.matches) { if (!bar.isConnected) grid.before(veil, dock, top, bar); move(head, top); move(find, dock); move(menu, bar); } else { back(menu); back(find); back(head); [veil, dock, top, bar].forEach((n) => n.remove()); }
    drops(); ride();
  };
  const enter = (much) => {
    root.dataset.look = 'glass'; root.dataset.glass = much; if (on) return; on = true;
    document.body.append(defs); place();
    const row = find.querySelector('.cc-fd-row');
    lens(secs, { edge: 17, bend: 46, blur: 2.3, split: 0.09 }); menu.querySelectorAll('.cc-tabgroup').forEach((g) => lens(g, { edge: 14, bend: 38, blur: 2.3, split: 0.09 })); if (row) lens(row, { edge: 16, bend: 44, blur: 2.3, split: 0.09 });
    watch.observe(shell, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-current', 'hidden'] });
    panels.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    if (trays) { trays.observe(shell); trays.observe(menu); trays.observe(find); }
    window.addEventListener('scroll', scrolled, { passive: true }); document.addEventListener('pointermove', pointed, { passive: true }); WIDE.addEventListener('change', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(soon);
  };
  const leave = () => {
    if (!on) return; on = false; delete root.dataset.look; delete root.dataset.glass;
    watch.disconnect(); panels.disconnect(); if (trays) trays.disconnect(); window.removeEventListener('scroll', scrolled); document.removeEventListener('pointermove', pointed); WIDE.removeEventListener('change', place);
    [...lenses.keys()].forEach(unlens); shell.querySelectorAll('.gl-drop').forEach((d) => d.remove());
    back(menu); back(find); back(head); [veil, dock, top, bar, defs].forEach((n) => n.remove()); shell.classList.remove('gl-docked', 'gl-slim'); slim = false; turn = 0; ['--gl-name', '--gl-menu', '--gl-lock'].forEach((k) => shell.style.removeProperty(k)); if (lit) lit.style.removeProperty('--gl-x');
  };
  const set = (look, much) => {
    const n = String(much) === '2' ? '2' : '1'; if (look === 'glass') enter(n); else leave();
    try { if (look === 'glass') localStorage.setItem(KEY, 'glass' + n); else localStorage.removeItem(KEY); } catch (e) { /* private mode: it lasts the visit */ }
    window.dispatchEvent(new CustomEvent('cc-look'));
  };
  window.CC_LOOK = { set, get: () => (on ? 'glass' + root.dataset.glass : '') };
  let kept = ''; try { kept = localStorage.getItem(KEY) || ''; } catch (e) { /* none */ }
  const first = kept || root.dataset.lookstart || '';
  if (/^glass/.test(first)) enter(first.endsWith('2') ? '2' : '1');
})();
