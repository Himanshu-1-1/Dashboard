/* A Close on every drop-down (Hemang, Dec 14, 2026: "add close button ... whenever the drop down section shows some
   content so that i can easily close and move to the next point instead of scrolling"; the same day he moved it to the
   top right, where the contact brief keeps its own Close).
   Public passcode-locked site only; a self-contained add-on that watches the page, so undo is dropping closer.js and
   closer.css. Nothing here knows the dashboard's panels by name: an open panel is read from the page itself.
     own     a panel whose first row carries its own Close.
     toggle  a control with aria-expanded="true" that names its panel in aria-controls.
     row     a row toggle (aria-expanded="true", no aria-controls) whose detail row sits right under its row.
     fold    an open <details>.
   Where the Close sits, best first:
     theirs  the panel's own Close is already at its top right: it stays, and nothing is added.
     hang    ours hangs at the top right of the panel's first row (a fold's summary row, or the header row of a card that
             fills the panel), only when nothing a reader can see would be covered there.
     row     ours takes a row of its own at the top right, above the panel's content.
   Each Close works through the panel's own control, so every script keeps its own state. While a panel's top is
   scrolled out of view, the same Close floats at the top right of the screen for the innermost panel being read.
   Closing with the panel's top in view leaves the page where it is (Hemang's choice); closing from inside a panel
   brings what followed it up to where it began, because keeping the scroll position there would skip past it.
   Never: a dialog's own Close, search and pick lists, the partner view, anything under [data-nocloser]. */
(() => {
  'use strict';
  const root = window;
  if (root.CC_CLOSER) return;
  const doc = document;
  const GAP = 8;            // px between the top of the view and a floating Close
  const ROOM = 44;          // px of the panel that must still show below a floating Close
  const SKIP = '#cc-pv, [data-nocloser], .cc-closer, .cc-closer-float';
  const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const shown = (n) => Boolean(n && n.isConnected && !n.closest('[hidden]') && n.getClientRects().length);
  const picky = (n) => n.matches('input, select, textarea, [role="combobox"], [role="listbox"], [role="menu"], [role="option"], [role="tooltip"]');
  const ours = (n) => n.classList && (n.classList.contains('cc-closer') || n.classList.contains('cc-closer-float'));
  const firstReal = (p) => { let c = p.firstElementChild; while (c && ours(c)) c = c.nextElementSibling; return c; };
  const modalOpen = () => { try { return doc.querySelector('dialog:modal'); } catch (e) { return null; } };
  const num = (s, k) => parseFloat(s[k]) || 0;
  const contentBox = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return { l: r.left + num(s, 'borderLeftWidth') + num(s, 'paddingLeft'), r: r.right - num(s, 'borderRightWidth') - num(s, 'paddingRight'), t: r.top + num(s, 'borderTopWidth') + num(s, 'paddingTop') };
  };

  /* ---------- finding open panels ---------- */
  const HEAD_TITLE = 'h1, h2, h3, h4, h5, h6, strong, b, p';
  /* A Close that sits in a panel's first row: climb while each step is the first real child of its parent. */
  const ownPanel = (b) => {
    let e = b.parentElement;
    for (let i = 0; e && i < 4; i += 1) {
      const p = e.parentElement;
      if (!p || p === doc.body || p === doc.documentElement) return null;
      if (firstReal(p) === e && e.querySelector(HEAD_TITLE)) return p;
      e = p;
    }
    return null;
  };
  /* A panel whose own Close already sits at its top is offered once, by that Close. */
  const covered = (p, out) => {
    const top = p.getBoundingClientRect().top;
    for (const [k, v] of out) if (v.kind === 'own' && k !== p && p.contains(k) && k.getBoundingClientRect().top - top < 24) return true;
    return false;
  };
  const collect = () => {
    const out = new Map();
    const modal = modalOpen();
    const usable = (n) => shown(n) && !n.closest(SKIP) && n.tagName !== 'DIALOG' && n !== doc.body && (!modal || modal.contains(n));
    const add = (p, info) => { if (p && !out.has(p) && usable(p)) out.set(p, info); };
    doc.querySelectorAll('button').forEach((b) => {
      if (b.classList.contains('cc-closer-btn') || b.disabled || one(b.textContent) !== 'Close' || b.closest('dialog') || b.closest(SKIP)) return;
      const p = ownPanel(b);
      if (p) add(p, { kind: 'own', twin: b, close: () => b.click() });
    });
    doc.querySelectorAll('[aria-expanded="true"][aria-controls]').forEach((op) => {
      if (picky(op) || op.closest(SKIP)) return;
      const p = doc.getElementById(op.getAttribute('aria-controls'));
      if (!p || picky(p) || p.tagName === 'DIALOG' || covered(p, out)) return;
      add(p, { kind: 'toggle', op, close: () => op.click() });
    });
    doc.querySelectorAll('tr [aria-expanded="true"]:not([aria-controls])').forEach((op) => {
      if (picky(op) || op.closest(SKIP)) return;
      const tr = op.closest('tr');
      const nx = tr && tr.nextElementSibling;
      if (!nx || nx.tagName !== 'TR' || nx.cells.length !== 1 || nx.cells[0].colSpan < 2) return;
      const td = nx.cells[0];
      if (covered(td, out)) return;
      add(td, { kind: 'row', op, close: () => op.click() });
    });
    doc.querySelectorAll('details[open]').forEach((d) => {
      const s = d.querySelector(':scope > summary');
      if (!s || covered(d, out)) return;
      add(d, { kind: 'fold', op: s, close: () => s.click() });
    });
    return out;
  };

  /* ---------- what a Close shuts ---------- */
  /* For its spoken label and the floating Close: a fold's summary, a list's own title, the heading beside a card's
     toggle, or a brief's heading with the name on its row. */
  const HEADS = 'h1, h2, h3, h4, h5, h6';
  const noVerb = (s) => one(s).replace(/^(show|hide|open|close)\b\s*(the\s+)?/i, '').split(/[.:]\s/)[0];
  const labelOf = (p, info) => {
    const text = (n) => one(n && n.textContent);
    const inside = text(p.querySelector(HEADS));
    let t = '';
    if (info.kind === 'fold') t = text(info.op);
    else if (info.kind === 'own') t = inside;
    else if (info.kind === 'toggle') {
      const near = info.op.parentElement && info.op.parentElement.querySelector(`:scope > ${HEADS.split(', ').join(', :scope > ')}`);
      t = text(near) || noVerb(info.op.getAttribute('aria-label')) || inside || noVerb(info.op.textContent);
    } else {
      const row = info.op.closest('tr');
      const who = row && row.querySelector('[data-cid], a[href], strong');
      t = [inside, text(who)].filter(Boolean).join(', ') || noVerb(info.op.textContent);
    }
    return t.length > 60 ? t.slice(0, 59) + '…' : t;
  };

  /* ---------- where the Close sits ---------- */
  /* Their own Close already at the panel's top right stays where their script put it. */
  const theirsAtTopRight = (p, b) => {
    const r = b.getBoundingClientRect();
    if (!r.width) return false;
    const c = contentBox(p);
    return c.r - r.right <= 72 && r.top - c.t <= 56 && r.left > (c.l + c.r) / 2;
  };
  const CLEAR = /^(transparent|rgba\([^)]*,\s*0\))$/;
  const boxed = (e) => {
    const s = getComputedStyle(e);
    if (!CLEAR.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.boxShadow !== 'none') return true;
    return ['Top', 'Right', 'Bottom', 'Left'].some((d) => num(s, `border${d}Width`) > 0 && s[`border${d}Style`] !== 'none' && !CLEAR.test(s[`border${d}Color`]));
  };
  const SOLID = /^(BUTTON|INPUT|SELECT|TEXTAREA|IMG|SVG|CANVAS|VIDEO|IFRAME|PROGRESS|METER|OBJECT|EMBED)$/;
  const meets = (r, z) => r.width > 0 && r.height > 0 && r.right > z.l && r.left < z.r && r.bottom > z.t && r.top < z.b;
  /* Would a Close in the box z cover anything a reader can see: text, a control, a picture, a border or a fill? */
  const busy = (scope, z, skip) => {
    const range = doc.createRange();
    const walk = (e) => {
      let below = 0;
      for (let c = e.firstChild; c; c = c.nextSibling) {
        if (c === skip) continue;
        if (c.nodeType === 3) {
          if (!c.data.trim()) continue;
          range.selectNodeContents(c);
          for (const r of range.getClientRects()) if (meets(r, z)) return true;
          continue;
        }
        if (c.nodeType !== 1 || ours(c)) continue;
        const r = c.getBoundingClientRect();
        if (!r.width && !r.height) { if (getComputedStyle(c).display === 'contents' && walk(c)) return true; continue; }
        if (r.top > z.b) { below += 1; if (below > 4) break; continue; }
        below = 0;
        if (!meets(r, z) || getComputedStyle(c).visibility === 'hidden') continue;
        if (SOLID.test(c.tagName.toUpperCase()) || boxed(c) || walk(c)) return true;
      }
      return false;
    };
    return walk(scope);
  };
  /* Where a hanging Close may live, innermost first: a card that fills the panel's top and reaches its right side,
     then the panel itself. */
  const NOT_HOST = /^(TABLE|THEAD|TBODY|TR|UL|OL|DL|DETAILS|SUMMARY|A|LABEL)$/;
  const nests = (p) => {
    const list = [p];
    let h = p;
    for (let i = 0; i < 3; i += 1) {
      const c = firstReal(h);
      if (!c || NOT_HOST.test(c.tagName) || SOLID.test(c.tagName.toUpperCase()) || !shown(c) || !boxed(c)) break;
      const hb = contentBox(h);
      const cr = c.getBoundingClientRect();
      if (cr.top - hb.t > 12 || hb.r - cr.right > 12) break;
      list.unshift(c);
      h = c;
    }
    return list;
  };
  const setStyle = (n, k, val) => { if (n.style[k] !== val) n.style[k] = val; };
  /* A hanging Close is placed against its host's padding edge, so a host that is not positioned becomes relative while
     it holds one, and gets its own position back when the Close goes. */
  const pin = (v, h) => {
    if (v.pinned === h) return;
    unpin(v);
    if (getComputedStyle(h).position !== 'static') return;
    v.pinned = h;
    v.pinnedWas = h.style.position;
    h.style.position = 'relative';
  };
  function unpin(v) {
    if (!v.pinned) return;
    v.pinned.style.position = v.pinnedWas || '';
    v.pinned = null;
  }
  /* Where a hanging Close goes in its host: the top right of the content box (kept off a card's border), or level with
     a fold's summary and its right edge. */
  const hangAt = (v, h) => {
    const hs = getComputedStyle(h);
    const inset = boxed(h) ? 8 : 0;
    let top = Math.max(num(hs, 'paddingTop'), inset);
    let right = Math.max(num(hs, 'paddingRight'), inset);
    if (v.kind === 'fold') {
      const hr = h.getBoundingClientRect();
      const sm = v.op.getBoundingClientRect();
      const ss = getComputedStyle(v.op);
      top = Math.max(0, sm.top - hr.top - num(hs, 'borderTopWidth') + (sm.height - v.btn.getBoundingClientRect().height) / 2);
      right = Math.max(0, hr.right - num(hs, 'borderRightWidth') - (sm.right - num(ss, 'paddingRight') - num(ss, 'borderRightWidth')));
    }
    return { top: Math.round(top) + 'px', right: Math.round(right) + 'px' };
  };
  /* A hanging Close must sit wholly inside its host, and cover nothing a reader can see there. */
  const coversSomething = (v) => {
    const h = v.host;
    const br = v.btn.getBoundingClientRect();
    const hr = h.getBoundingClientRect();
    const hs = getComputedStyle(h);
    if (br.top < hr.top + num(hs, 'borderTopWidth') - 1 || br.bottom > hr.bottom - num(hs, 'borderBottomWidth') + 1
      || br.left < hr.left + num(hs, 'borderLeftWidth') - 1 || br.right > hr.right - num(hs, 'borderRightWidth') + 1) return true;
    const z = { l: br.left - 8, r: br.right + 2, t: br.top - 2, b: br.bottom + 2 };
    return v.kind === 'fold' ? busy(v.op, z) || busy(h, z, v.op) : busy(h, z);
  };
  const fit = (p, v) => {
    const s = v.strip;
    const tryHang = (h) => {
      if (v.kind !== 'fold' && h.firstElementChild !== s) h.prepend(s);
      v.host = h;
      pin(v, h);
      if (s.className !== 'cc-closer cc-closer-hang') s.className = 'cc-closer cc-closer-hang';
      const at = hangAt(v, h);
      setStyle(s, 'top', at.top);
      setStyle(s, 'right', at.right);
      return !coversSomething(v);
    };
    for (const h of (v.kind === 'fold' ? [p] : nests(p))) if (tryHang(h)) { v.mode = 'hang'; return; }
    unpin(v);
    if (v.kind !== 'fold' && p.firstElementChild !== s) p.prepend(s);
    v.host = p;
    v.mode = 'row';
    s.className = 'cc-closer cc-closer-row';
    setStyle(s, 'top', '');
    setStyle(s, 'right', '');
  };
  /* A hanging Close stays put while its place is still clear; a row of its own never moves. */
  const stillFits = (v) => {
    if (v.mode !== 'hang') return true;
    const at = hangAt(v, v.host);
    if (v.strip.style.top !== at.top || v.strip.style.right !== at.right) return false;
    return !coversSomething(v);
  };
  const placed = (p, v) => {
    const s = v.strip;
    if (!s || !s.isConnected) return false;
    if (v.kind === 'fold') return s.previousElementSibling === v.op;
    return Boolean(v.host) && s.parentElement === v.host && v.host.firstElementChild === s && (v.host === p || p.contains(v.host));
  };
  const mount = (p, v) => {
    const s = doc.createElement('div');
    s.className = 'cc-closer cc-closer-hang';   // out of the flow until fit() settles where it goes, so nothing moves while it measures
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'cc-go cc-closer-btn';
    b.textContent = 'Close';
    b.addEventListener('click', () => shut(p));
    s.append(b);
    if (v.kind === 'fold') v.op.after(s); else p.prepend(s);
    v.strip = s;
    v.btn = b;
    v.host = p;
  };
  const unmount = (v) => {
    if (v.keep) return;
    if (v.strip && v.strip.isConnected) v.strip.remove();
    unpin(v);
    if (v.twin) v.twin.classList.remove('cc-closer-twin');
  };

  let hosts = new Map();
  let mo = null;
  const apply = (next) => {
    if (mo) mo.disconnect();
    try {
      hosts.forEach((v, p) => {
        const n = next.get(p);
        if (!n || n.kind !== v.kind || n.twin !== v.twin || n.op !== v.op) unmount(v);
        else Object.assign(n, { strip: v.strip, btn: v.btn, keep: v.keep, host: v.host, mode: v.mode, pinned: v.pinned, pinnedWas: v.pinnedWas });
      });
      next.forEach((v, p) => {
        if (v.kind === 'own') {
          if (v.keep === undefined) v.keep = theirsAtTopRight(p, v.twin);
          if (v.keep) { v.btn = v.twin; v.label = labelOf(p, v); return; }
          v.twin.classList.add('cc-closer-twin');
        }
        if (!placed(p, v)) { if (v.strip && v.strip.isConnected) v.strip.remove(); unpin(v); mount(p, v); fit(p, v); }
        else if (!stillFits(v)) fit(p, v);
        const label = labelOf(p, v);
        v.label = label;
        const aria = label ? 'Close ' + label : null;
        if (v.btn.getAttribute('aria-label') !== aria) { if (aria) v.btn.setAttribute('aria-label', aria); else v.btn.removeAttribute('aria-label'); }
      });
      hosts = next;
    } finally {
      watch();
    }
    place();
  };

  /* ---------- where a panel scrolls ---------- */
  const scrollerOf = (p) => {
    for (let e = p.parentElement; e && e !== doc.body && e !== doc.documentElement; e = e.parentElement) {
      if (e.tagName === 'DIALOG') return e;
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) return e;
    }
    return null;
  };
  /* The contact brief keeps its header pinned inside the dialog; a floating Close sits below it, never on it. */
  const viewTop = (sc) => {
    let t = sc ? sc.getBoundingClientRect().top : 0;
    const head = sc && sc.querySelector('.cc-fd-head');
    if (head && getComputedStyle(head).position === 'sticky') t = Math.max(t, head.getBoundingClientRect().bottom);
    return t;
  };
  const viewBottom = (sc) => (sc ? sc.getBoundingClientRect().bottom : root.innerHeight);
  /* The right edge of what can be seen, inside any scroll bar. */
  const viewRight = (sc) => {
    if (!sc) return doc.documentElement.clientWidth;
    const r = sc.getBoundingClientRect();
    return r.left + sc.clientLeft + sc.clientWidth;
  };
  const viewLeft = (sc) => (sc ? sc.getBoundingClientRect().left + sc.clientLeft : 0);

  /* ---------- closing ---------- */
  function shut(p) {
    const v = hosts.get(p);
    if (!v) return;
    const sc = scrollerOf(p);
    const scTop = sc ? sc.getBoundingClientRect().top : 0;
    const vt = viewTop(sc);
    const top = p.getBoundingClientRect().top;
    const inside = top < vt - 1;
    const target = (sc ? sc.scrollTop : root.scrollY) + (top - scTop) - (vt - scTop) - GAP;
    const a = doc.activeElement;
    const focused = Boolean(a && a.closest && a.closest('.cc-closer-btn, .cc-closer-float'));
    v.close();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (inside) {
        const y = Math.max(0, Math.round(target));
        if (sc) { if (sc.isConnected) sc.scrollTop = y; } else root.scrollTo({ top: y, behavior: 'instant' });
      }
      if (focused && v.op && v.op.isConnected) v.op.focus({ preventScroll: true });
      scan();
    }));
  }

  /* ---------- the floating Close ---------- */
  const floats = new Map();   // panel -> button
  const floatFor = (p) => {
    let f = floats.get(p);
    if (!f) {
      f = doc.createElement('button');
      f.type = 'button';
      f.className = 'cc-go cc-closer-float';
      f.addEventListener('click', () => shut(p));
      floats.set(p, f);
    }
    const home = p.closest('dialog') || doc.body;
    if (f.parentElement !== home) home.append(f);
    return f;
  };
  function place() {
    const modal = modalOpen();
    const want = [];
    hosts.forEach((v, p) => {
      if (!v.btn || !shown(p) || (modal && !modal.contains(p))) return;
      const sc = scrollerOf(p);
      const vt = viewTop(sc);
      const ib = v.btn.getBoundingClientRect();
      const pr = p.getBoundingClientRect();
      if (ib.bottom >= vt + 2 || pr.bottom < vt + GAP + ROOM || pr.top > viewBottom(sc)) return;
      want.push({ p, v, sc, vt, pr });
    });
    /* Only the innermost panel being read floats: a brief inside a list floats the brief's Close, not the list's. */
    const leaves = want.filter((a) => !want.some((b) => b !== a && a.p.contains(b.p)));
    const keep = new Set(leaves.map((a) => a.p));
    floats.forEach((f, p) => { if (!keep.has(p)) { f.remove(); floats.delete(p); } });
    leaves.forEach(({ p, v, sc, vt, pr }) => {
      const f = floatFor(p);
      if (f.dataset.label !== (v.label || '') || !f.firstChild) {
        f.dataset.label = v.label || '';
        f.replaceChildren(doc.createTextNode('Close'));
        if (v.label) {
          const what = doc.createElement('span');
          what.className = 'cc-closer-what';
          what.textContent = v.label;
          f.append(what);
          f.setAttribute('aria-label', 'Close ' + v.label);
        } else f.removeAttribute('aria-label');
      }
      /* Top right of the panel as it shows, never past the visible edge; on the page, clear of the data-health pill. */
      const fw = f.offsetWidth;
      const fh = f.offsetHeight;
      const left = Math.max(viewLeft(sc) + 4, Math.min(pr.right, viewRight(sc)) - 4 - fw);
      let top = vt + GAP;
      const pill = sc ? null : doc.getElementById('cc-health');
      if (pill && shown(pill)) {
        const hr = pill.getBoundingClientRect();
        if (left < hr.right + 8 && left + fw > hr.left - 8 && top < hr.bottom + 4 && top + fh > hr.top - 4) top = hr.bottom + GAP;
      }
      f.style.left = Math.round(left) + 'px';
      f.style.top = Math.round(top) + 'px';
    });
  }

  /* ---------- watching ---------- */
  let queued = 0;
  function scan() { apply(collect()); }
  const schedule = () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; scan(); }); };
  let placing = 0;
  const schedulePlace = () => { if (placing) return; placing = requestAnimationFrame(() => { placing = 0; place(); }); };
  function watch() {
    /* Changes to our own buttons never start a scan. */
    const mine = (m) => (m.target && m.target.nodeType === 1 && (ours(m.target) || m.target.closest('.cc-closer, .cc-closer-float')))
      || (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && ours(n)));
    if (!mo) mo = new MutationObserver((list) => { if (!list.every(mine)) schedule(); });
    mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'open', 'hidden'] });
  }
  const start = () => {
    watch();
    doc.addEventListener('scroll', schedulePlace, { capture: true, passive: true });
    root.addEventListener('resize', schedule, { passive: true });
    doc.addEventListener('toggle', schedule, true);
    scan();
  };
  root.CC_CLOSER = {
    scan: () => scan(),
    panels: () => [...hosts.entries()].map(([p, v]) => ({ panel: p, kind: v.kind, label: v.label || '', at: v.keep ? 'theirs' : v.mode, button: v.btn || null })),
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
