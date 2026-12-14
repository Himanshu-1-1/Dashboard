/* A Close on every drop-down (Hemang, Dec 14, 2026: "add close button on the left top corner whenever the drop down
   section shows some content so that i can easily close and move to the next point instead of scrolling").
   Public passcode-locked site only; a self-contained add-on that watches the page, so undo is dropping closer.js and
   closer.css. Nothing here knows the dashboard's panels by name: an open panel is read from the page itself.
     own     a panel whose first row carries its own Close: ours replaces it at the top-left, theirs is hidden.
     toggle  a control with aria-expanded="true" that names its panel in aria-controls.
     row     a row toggle (aria-expanded="true", no aria-controls) whose detail row sits right under its row.
     fold    an open <details>; the Close goes right under its summary.
   Each Close works through the panel's own control, so every script keeps its own state. While a panel's top is
   scrolled out of view, the same Close floats at the top-left of the screen for the innermost panel being read.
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

  /* ---------- the Close at a panel's top-left ---------- */
  /* What a Close shuts, for its spoken label and the floating Close: a fold's summary, a list's own title, the heading
     beside a card's toggle, or a brief's heading with the name on its row. */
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
  const placed = (p, v) => Boolean(v.strip && v.strip.isConnected && (v.kind === 'fold' ? v.strip.previousElementSibling === v.op : v.strip.parentElement === p && p.firstElementChild === v.strip));
  const mount = (p, v) => {
    const s = doc.createElement('div');
    s.className = 'cc-closer';
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'cc-go cc-closer-btn';
    b.textContent = 'Close';
    b.addEventListener('click', () => shut(p));
    s.append(b);
    if (v.kind === 'fold') v.op.after(s); else p.prepend(s);
    v.strip = s;
    v.btn = b;
  };
  const unmount = (v) => {
    if (v.strip && v.strip.isConnected) v.strip.remove();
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
        else { n.strip = v.strip; n.btn = v.btn; }
      });
      next.forEach((v, p) => {
        if (!placed(p, v)) { if (v.strip && v.strip.isConnected) v.strip.remove(); mount(p, v); }
        if (v.twin) v.twin.classList.add('cc-closer-twin');
        const label = labelOf(p, v);
        v.label = label;
        if (label) v.btn.setAttribute('aria-label', 'Close ' + label); else v.btn.removeAttribute('aria-label');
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
    const focused = doc.activeElement && doc.activeElement.classList && doc.activeElement.classList.contains('cc-closer-btn');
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
      const left = Math.max(pr.left, sc ? sc.getBoundingClientRect().left : 0) + 4;
      f.style.top = Math.round(vt + GAP) + 'px';
      f.style.left = Math.round(Math.min(left, root.innerWidth - 120)) + 'px';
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
    root.addEventListener('resize', schedulePlace, { passive: true });
    doc.addEventListener('toggle', schedule, true);
    scan();
  };
  root.CC_CLOSER = { scan: () => scan(), panels: () => [...hosts.entries()].map(([p, v]) => ({ panel: p, kind: v.kind, label: v.label || '' })) };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
