/* A deal's Amount and Next Step, set from the dashboard (Hemang, Dec 24, 2026). On that day 18 of the 23 client deals
   being worked on had no Amount and 18 no Next Step, so no card could say what the pipeline was worth; every list told
   people to "Enter amount in CRM" and nobody left the page to do it.

   Where: a small pencil beside a deal's name in every list and on the Deals board, "Set amount" where a list prints a
   missing Amount, the contact brief's Change in Zoho panel, and Path to target. All open one dialog with both fields,
   what Zoho holds now beside each. Nothing is written before Change in Zoho is pressed; each field is its own change
   (backend/zoho.js deal_amount, deal_next), reread from Zoho right before writing, logged under the person's name and
   undoable. A login that only looks at Zoho sees no pencil. Lost deals carry none: their amount no longer matters.

   Rules are pure (`module.exports`; tests/deal-edit.test.mjs). Public passcode-locked site only. Needs zoho-change.js. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const one = (v) => str(v).replace(/\s+/g, ' ').trim();
  const MAX = 50000000;

  /* What a person types for an amount: 12500, $12,500, 12.5k, 1.2m. Empty clears the field. */
  function readMoney(text) {
    const t = str(text).trim();
    if (!t) return { value: null, error: null };
    const m = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*(k|m)?$/i.exec(t);
    if (!m) return { value: null, error: 'Enter a dollar amount, such as 12500, $12,500 or 12.5k.' };
    const n = Number(m[1].replace(/,/g, '') + (m[2] || '')) * (/k/i.test(m[3] || '') ? 1e3 : /m/i.test(m[3] || '') ? 1e6 : 1);
    if (!(n > 0)) return { value: null, error: 'Enter an amount above 0, or leave it empty.' };
    if (n > MAX) return { value: null, error: 'That amount is too large to be right.' };
    return { value: Math.round(n * 100) / 100, error: null };
  }
  const moneyF = (v) => (v == null || !(Number(v) > 0) ? 'Not set' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2, maximumFractionDigits: 2 }));
  const stepF = (v) => one(v) || 'Not set';

  /* A partner's or platform provider's own agreement: signing it earns no amount, so none is asked for. */
  const AGREEMENT = /referral partner|platform provider/i;
  /* A deal as Zoho holds it now: the build's row with changes made since laid over it. `now(id, field, fallback)`. */
  function dealNow(d, now) {
    const amt = now ? now(str(d.id), 'Amount', d.amount) : d.amount;
    const step = now ? now(str(d.id), 'Next_Step', d.next_step) : d.next_step;
    return { id: str(d.id), deal: one(d.deal) || 'Untitled deal', stage: d.stage || null, account: d.account || null, contact: d.contact || null, updated: d.updated || d.modified || null, type: d.deal_type || d.type || null, agreement: AGREEMENT.test(str(d.deal_type || d.type)), amount: Number(amt) > 0 ? Number(amt) : null, next_step: one(step) || null };
  }
  /* What the form would change, one entry per field. */
  function changesOf(d, form, max) {
    const out = []; const errors = {};
    const amt = readMoney(form.amount);
    if (amt.error) errors.amount = amt.error; else if (amt.value !== d.amount) out.push({ kind: 'deal_amount', field: 'Amount', label: 'Amount', from: d.amount, to: amt.value });
    const step = one(form.next) || null;
    if (step && step.length > max) errors.next = `Zoho keeps ${max} characters here; this is ${step.length}.`;
    else if (step !== d.next_step) out.push({ kind: 'deal_next', field: 'Next_Step', label: 'Next step', from: d.next_step, to: step });
    return { changes: out, errors };
  }
  const LOST = /^closed lost/i;
  /* What a deal being worked on is missing, in words. */
  const missing = (d) => [d.amount == null && !d.agreement && 'Amount', !d.next_step && 'Next step'].filter(Boolean);

  const api = { readMoney, moneyF, dealNow, changesOf, missing, isLost: (stage) => LOST.test(str(stage)) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document || !root.dash) return;
  if (root.CC_DEAL_EDIT) return;

  /* ---------- view ---------- */
  const document = root.document; const dash = root.dash;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const TZ = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const Z = () => root.CC_ZCHANGE;
  const can = () => Boolean(Z() && typeof Z().saveField === 'function' && Z().can());
  const maxStep = () => { const o = Z() && Z().options && Z().options(); return Number(o && o.next_max) || 100; };
  let src = null; let byId = new Map();
  const deals = () => {
    let d = null; try { d = dash.data('deals_tagged'); } catch (err) { d = null; }
    const rows = d && d.status === 'ok' && Array.isArray(d.data) ? d.data : null;
    if (rows && rows !== src) { src = rows; byId = new Map(rows.map((r) => [str(r.id), r])); }
    return byId;
  };
  const nowOf = (id) => { const r = deals().get(str(id)); return r ? dealNow(r, Z() ? Z().valueOf : null) : null; };
  const dayF = (iso) => { const t = new Date(iso); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' }); };
  const stampF = (iso) => { const t = new Date(iso); return Number.isNaN(t.getTime()) ? '' : t.toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'; };

  const st = { id: null, form: null, busy: false, msg: '', keys: {} };
  const dlg = el('dialog', 'cc-zc-dlg cc-de-dlg'); const panel = el('div', 'cc-zc-dpanel');
  dlg.append(panel);
  dlg.setAttribute('aria-labelledby', 'cc-de-title');
  dlg.addEventListener('click', (e) => { if (e.target === dlg && !st.busy) dlg.close(); });
  dlg.addEventListener('cancel', (e) => { if (st.busy) e.preventDefault(); });
  dlg.addEventListener('close', () => { st.id = null; st.form = null; });

  const draw = (focus) => {
    const d = st.id && nowOf(st.id);
    if (!d) { dlg.close(); return; }
    const max = maxStep();
    const head = el('header', 'cc-zc-dhead'); const title = el('div');
    const h = el('h2', null, d.deal); h.id = 'cc-de-title';
    title.append(h, el('p', 'cc-zc-dim', [d.account, d.contact, d.stage && `at ${d.stage}`, d.updated && `last changed ${dayF(d.updated)}`].filter(Boolean).join(' · ')));
    const acts = el('div', 'cc-zc-acts');
    const open = el('a', 'cc-chip', 'Open in Zoho ↗'); open.href = ZOHO + 'Potentials/' + d.id; open.target = '_blank'; open.rel = 'noopener';
    acts.append(open);
    head.append(title, acts);

    const form = el('form', 'cc-zc-form cc-de-form'); form.noValidate = true;
    const field = (key, label, node, was) => {
      const w = el('div', 'cc-de-field'); const id = 'cc-de-' + key;
      const lab = el('label', null, label); lab.htmlFor = id; node.id = id;
      const hint = el('p', 'cc-zc-dim'); hint.id = id + '-now'; hint.textContent = `In Zoho now: ${was}`;
      const err = el('p', 'cc-zc-cerr'); err.id = id + '-err'; err.hidden = true;
      node.setAttribute('aria-describedby', `${hint.id} ${err.id}`);
      w.append(lab, node, hint, err);
      return { w, err, hint };
    };
    const amt = el('input', 'cc-zc-in'); amt.type = 'text'; amt.inputMode = 'decimal'; amt.autocomplete = 'off'; amt.placeholder = 'For example 12,500'; amt.value = st.form.amount;
    const step = el('input', 'cc-zc-in'); step.type = 'text'; step.autocomplete = 'off'; step.placeholder = 'What happens next, and by when'; step.value = st.form.next;
    const A = field('amount', 'Amount, in dollars', amt, moneyF(d.amount));
    const N = field('next', 'Next step', step, stepF(d.next_step));
    const left = el('span', 'cc-zc-dim cc-de-left');
    N.w.querySelector('label').append(left);
    const go = el('button', 'cc-zc-go', 'Change in Zoho'); go.type = 'submit';
    const cancel = btn('cc-chip cc-zc-cancel', 'Cancel', () => { if (!st.busy) dlg.close(); });
    const msg = el('p', 'cc-zc-cerr', st.msg); msg.hidden = !st.msg; msg.setAttribute('role', 'alert');
    const sync = () => {
      const r = changesOf(d, st.form, max);
      [[A, r.errors.amount, amt], [N, r.errors.next, step]].forEach(([f, e, node]) => { f.err.hidden = !e; f.err.textContent = e || ''; if (e) node.setAttribute('aria-invalid', 'true'); else node.removeAttribute('aria-invalid'); });
      left.textContent = ` ${one(st.form.next).length} of ${max}`;
      go.disabled = st.busy || !r.changes.length || Object.keys(r.errors).length > 0;
      go.textContent = st.busy ? 'Changing Zoho…' : 'Change in Zoho';
      cancel.disabled = st.busy; amt.disabled = st.busy; step.disabled = st.busy;
      return r;
    };
    amt.addEventListener('input', () => { st.form.amount = amt.value; sync(); });
    step.addEventListener('input', () => { st.form.next = step.value; sync(); });
    const foot = el('div', 'cc-zc-cacts'); foot.append(cancel, go);
    const noAmount = d.agreement && d.amount == null;
    form.append(...(noAmount ? [] : [A.w]), N.w, msg, el('p', 'cc-zc-cnote', 'This changes the deal in Zoho now, under your name in the dashboard’s log. It can be undone from here.'), foot);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = sync();
      if (st.busy || !r.changes.length || Object.keys(r.errors).length) return;
      st.busy = true; st.msg = ''; sync();
      const id = st.id; const done = [];
      for (const c of r.changes) {
        const k = `${c.kind}|${c.to}`; /* the same request keeps its key until it is answered, so a retry never writes twice */
        st.keys[k] = st.keys[k] || Z().newKey();
        try {
          const j = await Z().saveField({ kind: c.kind, id, field: c.field, value: c.to, expect: c.from, key: st.keys[k] });
          delete st.keys[k];
          if (j && j.change) done.push({ c, change: j.change });
        } catch (err) {
          if (err && err.code !== 'net') delete st.keys[k];
          st.msg = `${done.length ? done.map((x) => x.c.label).join(' and ') + ' saved. ' : ''}${c.label}: ${(err && err.message) || 'The change could not be made.'}`;
          st.busy = false;
          if (st.id === id) draw(c.field === 'Amount' ? 'amount' : 'next');
          return;
        }
      }
      st.busy = false;
      if (st.id === id) dlg.close();
      if (!done.length) return;
      const extra = done.length > 1 ? done.map((x) => btn('cc-zc-tundo', `Undo ${x.c.label.toLowerCase()}`, () => Z().undo(x.change))) : [];
      const box = el('span', 'cc-de-undos'); box.append(...extra);
      Z().toast(`Changed in Zoho: ${d.deal}. ${done.map((x) => `${x.c.label}: ${x.c.field === 'Amount' ? moneyF(x.c.to) : stepF(x.c.to)}`).join('. ')}.`, done.length === 1 ? done[0].change : null, done.length > 1 ? box : null);
    });

    const parts = [head, form];
    const mine = Z().log().filter((c) => str(c.record) === d.id && c.kind !== 'deal_create').slice(-5).reverse();
    if (mine.length) {
      const ul = el('ul', 'cc-zc-list');
      mine.forEach((c) => {
        const li = el('li', 'cc-zc-item cc-zc-hist'); const hh = el('div', 'cc-zc-itemhead');
        hh.append(el('span', null, Z().describe(c)), el('small', null, `${c.by}, ${stampF(c.at)}${c.undone_by != null ? ' · undone since' : ''}`));
        li.append(hh);
        const u = Z().undoable(`${c.record}|${c.field}`);
        if (u && u.id === c.id) { const a = el('div', 'cc-zc-acts'); a.append(btn('cc-zc-undo', 'Undo', async () => { await Z().undo(c); if (st.id === d.id) { st.form = blank(nowOf(d.id)); draw(); } })); li.append(a); }
        ul.append(li);
      });
      const s = el('section', 'cc-zc-sec'); s.append(el('h4', null, 'Changed from the dashboard, last 14 days'), ul); parts.push(s);
    }
    panel.replaceChildren(...parts);
    sync();
    if (focus) { const n = focus === 'next' || noAmount ? step : amt; n.focus(); n.select(); }
  };
  const blank = (d) => ({ amount: d && d.amount != null ? String(d.amount) : '', next: (d && d.next_step) || '' });
  const open = (id, focus) => {
    const d = nowOf(id);
    if (!d || !can()) return false;
    Object.assign(st, { id: d.id, form: blank(d), busy: false, msg: '', keys: {} });
    if (!dlg.isConnected) document.body.append(dlg);
    draw();
    if (!dlg.open) dlg.showModal();
    draw(focus || (d.amount == null ? 'amount' : 'next'));
    return true;
  };

  /* ---------- the pencil, "Set amount" and what changed since the build, on every row that names a deal ---------- */
  const PENCIL = ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'];
  const icon = () => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    PENCIL.forEach((p) => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'path'); n.setAttribute('d', p); n.setAttribute('fill', 'none'); n.setAttribute('stroke', 'currentColor'); n.setAttribute('stroke-width', '2'); n.setAttribute('stroke-linejoin', 'round'); n.setAttribute('stroke-linecap', 'round'); s.append(n); });
    return s;
  };
  const pencil = (d) => {
    const b = btn('cc-de-pen', null, (e) => { e.preventDefault(); e.stopPropagation(); open(d.id); });
    b.append(icon()); b.dataset.de = d.id;
    const label = d.agreement ? `Set the next step of ${d.deal}` : `Set the amount and next step of ${d.deal}`;
    b.title = label; b.setAttribute('aria-label', label);
    return b;
  };
  /* "Now $5,000 · Next: …" beside a deal changed since the page was built */
  const markOf = (id) => {
    const log = Z().log().filter((c) => str(c.record) === id && (c.field === 'Amount' || c.field === 'Next_Step') && Z().isKnown(id, c.field));
    if (!log.length) return null;
    const d = nowOf(id); const has = (f) => log.some((c) => c.field === f); const last = log[log.length - 1];
    const bits = [has('Amount') && moneyF(d.amount), has('Next_Step') && (d.next_step ? 'Next: ' + d.next_step : 'No next step')].filter(Boolean);
    return { text: 'Now ' + bits.join(' · '), title: `Changed in Zoho from the dashboard by ${last.by}, ${stampF(last.at)}. The totals catch up at the next rebuild.` };
  };
  const HREF = /\/tab\/Potentials\/(\d{6,24})(?:[/?#]|$)/;
  const PICK = 'a[href*="/tab/Potentials/"]:not([data-de-seen])';
  const OUT = '#cc-pv, [data-nodeal], .cc-zc-dlg, .cc-zc-confirm, .cc-zc-toast, .cc-zc-panel, .cc-act-dlg';
  const scan = () => {
    const on = can(); const map = deals();
    if (!on || !map.size) return;
    document.querySelectorAll(PICK).forEach((a) => {
      const m = HREF.exec(a.getAttribute('href') || '');
      if (!m) { a.dataset.deSeen = '0'; return; }
      const d = map.get(m[1]);
      a.dataset.deSeen = '1';
      const cell = a.closest('td, .cc-bcard, [data-deal-row]');
      if (!d || !cell || LOST.test(str(d.stage)) || a.closest(OUT)) return;
      const row = a.closest('tr, li, [data-deal-row]') || cell;
      if (row.querySelector(`.cc-de-pen[data-de="${m[1]}"]`)) return;
      a.after(pencil(nowOf(m[1])));
      /* a cell that prints a missing Amount becomes the way to enter it; one deal a row, so there is no doubt which */
      if (row.tagName === 'TR' && row.querySelectorAll('.cc-de-pen').length === 1) {
        [...row.cells].filter((td) => td !== cell && one(td.textContent) === 'Enter amount in CRM').forEach((td) => { td.replaceChildren(btn('cc-de-set', 'Set amount', (e) => { e.stopPropagation(); open(m[1], 'amount'); })); td.dataset.deAmt = m[1]; });
      }
    });
    marks();
  };
  const marks = () => {
    document.querySelectorAll('.cc-de-pen').forEach((b) => {
      const id = b.dataset.de; const w = markOf(id); const nx = b.nextElementSibling; const has = nx && nx.classList.contains('cc-de-mark') ? nx : null;
      if (!w) { if (has) has.remove(); return; }
      if (has) { if (has.textContent !== w.text) { has.textContent = w.text; has.title = w.title; } return; }
      const n = el('span', 'cc-de-mark', w.text); n.title = w.title; b.after(n);
    });
    document.querySelectorAll('td[data-de-amt] > .cc-de-set').forEach((b) => { const d = nowOf(b.parentElement.dataset.deAmt); const t = d && d.amount != null ? moneyF(d.amount) : 'Set amount'; if (b.textContent !== t) b.textContent = t; });
  };
  let queued = false;
  const queue = () => { if (!queued) { queued = true; root.requestAnimationFrame(() => { queued = false; try { scan(); } catch (err) { /* the lists work without the pencil */ } }); } };
  const start = () => {
    new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !/\bcc-de-/.test(str(n.className && n.className.baseVal === undefined ? n.className : ''))))) queue(); }).observe(document.body, { childList: true, subtree: true });
    root.addEventListener('cc-zc-change', queue);
    if (typeof dash.onData === 'function') dash.onData(queue);
    queue();
  };
  root.CC_DEAL_EDIT = Object.assign(api, { open, can, now: nowOf });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
