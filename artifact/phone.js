/* The dashboard on a phone (Hemang, Dec 24, 2026, from the whole-dashboard review: Mack opens it on his phone about one
   visit in four and spends most of that time on today's meetings, whose brief button sat off the right edge).

   Every list on the page is a table. Under 720 px a table is restacked: one block a row, the person first, then what it
   says, then the small facts on one line with their column's name, then the buttons. Nothing is dropped except empty
   cells, and nothing scrolls sideways. This file only labels the cells (what each one is, and its column's name); the
   layout is phone.css, so a wider screen is untouched, and a page that turns from wide to narrow restacks by itself.

   Left alone: a table that already has its own phone layout, one with data-nostack, one of two columns, and the partner
   view, which is shown on a call. The rules are pure (`window.CC_PHONE`, `module.exports`; tests/phone.test.mjs). */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const EMPTY = /^[—–-]?$/;
  const TIME = /^(?:time|when|day|date)\b/i;
  const WHO = /^(?:who|person|name|partner|contact|founder|company|customer|client|account|deal|project|document|title|prospect|introducer|department|function|skill|role)\b/i;
  /* a column whose text says for itself what it is */
  const PLAIN = /^(?:what|next step|why|reason|action|suggested|message|note|need|record)\b/i;
  const ACT = /^(?:|do it|brief|message|details|open|actions?|fix|change|sop|reply|done|mark|meeting brief|what to do|unit)$/i;
  const SHORT = 38;

  /* What each cell of a row is on a phone.
       heads  the column names
       cells  [{ text, control, lines, tick }]: its words, whether it holds a button or a field, whether it runs over several
              lines, whether it is nothing but a box to tick
     Returns one kind a cell: wide (a row that is one cell), hide (a row number), none (nothing in it), tick (beside the
     name), time, head (who or what the row is about), act (buttons), short, long. */
  function planOf(heads, cells) {
    if (cells.length === 1 && heads.length > 1) return ['wide'];
    const h = (i) => str(heads[i]).trim();
    const kinds = cells.map((c, i) => (h(i) === '#' ? 'hide' : EMPTY.test(str(c.text).trim()) && !c.control ? 'none' : c.tick ? 'tick' : null));
    let head = cells.findIndex((c, i) => !kinds[i] && WHO.test(h(i)));
    if (head < 0) head = cells.findIndex((c, i) => !kinds[i] && !TIME.test(h(i)) && !(c.control && ACT.test(h(i))));
    if (head >= 0) kinds[head] = 'head';
    return kinds.map((k, i) => {
      if (k) return k;
      const c = cells[i];
      if (i < head && TIME.test(h(i))) return 'time';
      if (c.control && ACT.test(h(i))) return 'act';
      return !c.lines && str(c.text).trim().length <= SHORT ? 'short' : 'long';
    });
  }
  const labelOf = (head, kind) => (kind === 'short' || (kind === 'long' && !PLAIN.test(str(head).trim())) ? str(head).trim() : '');

  const api = { planOf, labelOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document || !root.matchMedia) return;
  root.CC_PHONE = api;

  const MQ = root.matchMedia('(max-width: 720px)');
  const SKIP = '[data-nostack], .cc-bw-tbl, .cc-bbt-months, #cc-pv table, .cc-pv-table';
  const KINDS = ['wide', 'hide', 'none', 'tick', 'time', 'head', 'act', 'short', 'long'].map((k) => 'cc-stk-' + k);
  const headsOf = (t) => {
    const row = t.tHead && t.tHead.rows[t.tHead.rows.length - 1]; if (!row) return null;
    const out = [];
    [...row.cells].forEach((c) => { const s = c.querySelector('select, input'); const text = s ? str(s.getAttribute('aria-label') || s.options && s.options[0] && s.options[0].text) : c.textContent; for (let i = 0; i < (c.colSpan || 1); i += 1) out.push(str(text).replace(/\s+/g, ' ').trim()); });
    return out;
  };
  const wire = (t) => {
    if (!t.isConnected || t.matches(SKIP)) return;
    const heads = headsOf(t); if (!heads || heads.length < 3) return;
    let n = 0;
    [...t.tBodies].forEach((b) => [...b.rows].forEach((tr) => {
      const cells = [...tr.cells]; if (!cells.length) return;
      const at = []; let col = 0; cells.forEach((c) => { at.push(col); col += c.colSpan || 1; });
      const kinds = planOf(cells.length === 1 ? heads : at.map((i) => heads[i]), cells.map((c) => ({ text: c.textContent, control: Boolean(c.querySelector('button, select, textarea, input, [data-sent-zid], [data-noreply], [data-zlead]')), lines: Boolean(c.querySelector('small, p, ul, ol, div, br, table')), tick: !c.textContent.trim() && c.querySelectorAll('input[type="checkbox"]').length === 1 && !c.querySelector('button, select, textarea, a') })));
      cells.forEach((c, i) => {
        c.classList.remove(...KINDS); c.classList.add('cc-stk-' + kinds[i]);
        const l = labelOf(heads[at[i]], kinds[i]); if (l) c.dataset.l = l; else delete c.dataset.l;
      });
      if (cells.length > 1) n += 1;
    }));
    t.classList.add('cc-stk');
    /* the column names come back as sort buttons on a long list */
    t.classList.toggle('cc-stk-sorts', n > 12 && Boolean(t.tHead.querySelector('.cc-colsort')));
  };
  let pending = new Set(); let queued = false;
  const run = () => { queued = false; const list = [...pending]; pending = new Set(); if (MQ.matches) list.forEach((t) => { try { wire(t); } catch (err) { /* the table still scrolls sideways in its own box */ } }); };
  const later = () => { if (queued) return; queued = true; root.requestAnimationFrame(run); };
  const scan = (n) => {
    if (n.nodeType !== 1) return;
    const t = n.closest('table'); if (t) pending.add(t);
    n.querySelectorAll('table').forEach((x) => pending.add(x));
  };
  const all = () => { document.querySelectorAll('table').forEach((t) => pending.add(t)); if (pending.size) later(); };
  const document = root.document;
  const start = () => {
    new MutationObserver((list) => {
      if (!MQ.matches) return;
      list.forEach((m) => m.addedNodes.forEach(scan));
      if (pending.size) run(); /* before the browser paints, so a list never flashes past in its wide shape */
    }).observe(document.body, { childList: true, subtree: true });
    if (MQ.addEventListener) MQ.addEventListener('change', () => { if (MQ.matches) all(); });
    if (MQ.matches) all();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
