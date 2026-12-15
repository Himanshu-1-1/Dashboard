/* Invoices to raise, on the Accounting tab (Devjet and Hemang, Dec 15, 2026: which invoices can be processed next month).
   Client invoices go out on the 1st for the month before, so the list for a month is raised on the 1st of the next.
   Built from the accounting card's signed client deals (acct_rows) and TimeStation's hours by client department; hours
   only, never amounts. From January 2027, Zoho Books invoices (bk_invoices) mark each deal invoiced. Rules in
   payroll-rules.js (invoiceList); public passcode-locked site only. */
(function () {
  'use strict';
  const P = window.CC_PAYROLL;
  if (!P || !P.invoiceList) return;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : null; };
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const hoursF = (min) => { const h = (Number(min) || 0) / 60; return (h >= 100 ? Math.round(h).toString() : (Math.round(h * 10) / 10).toFixed(1)) + ' h'; };
  const noon = (d) => Date.parse(String(d).slice(0, 10) + 'T12:00:00Z');
  const dayF = (d, year) => (d ? new Date(noon(d)).toLocaleDateString('en-US', year ? { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
  const plural = (n, one, many) => (n === 1 ? one : many);

  let host = null;
  let month = null;

  const stack = (main, sub, cls) => { const f = el('div'); f.append(el('div', cls || null, main)); if (sub) f.append(el('div', 'cc-acct-sub', sub)); return f; };

  const render = () => {
    if (!host) return;
    const card = host.closest('.cc-card');
    const deals = rowsOf('acct_rows');
    if (!deals) { if (card) card.hidden = true; return; }
    if (card) card.hidden = false;
    const today = todayCT();
    const thisM = today.slice(0, 7);
    const lastM = P.prevMonth(thisM);
    if (!month) month = thisM;
    const pay = window.CC_PAY && window.CC_PAY.held;
    const books = rowsOf('bk_invoices');
    const r = P.invoiceList({
      deals, month,
      depts: pay ? rowsOf('ts_depts') || [] : [], people: pay ? rowsOf('ts_people') || [] : [], hours: pay ? rowsOf('ts_hours') || [] : [],
      invoices: books || [],
    });
    const parts = [];

    const chips = el('div', 'cc-acct-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Month');
    [[thisM, P.monthLabel(thisM) + ' (raise on ' + dayF(P.nextMonth(thisM) + '-01', true) + ')'], [lastM, P.monthLabel(lastM) + ' (raised on ' + dayF(thisM + '-01', true) + ')']].forEach(([m, label]) => {
      const b = el('button', 'cc-chip', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(m === month));
      b.addEventListener('click', () => { month = m; render(); });
      chips.append(b);
    });
    parts.push(chips);

    const n = (k) => r.rows.filter((x) => x.kind === k).length;
    const bits = [];
    if (n('hours')) bits.push(`${intF(n('hours'))} for hours worked`);
    if (n('fee') + n('monthly')) bits.push(`${intF(n('fee') + n('monthly'))} at a monthly fee`);
    if (n('schedule')) bits.push(`${intF(n('schedule'))} to check against the contract’s payment schedule`);
    if (n('final')) bits.push(`${intF(n('final'))} finished, to invoice in full or collect`);
    if (n('untyped')) bits.push(`${intF(n('untyped'))} with no billing type in Zoho`);
    const noHours = r.rows.filter((x) => x.kind === 'hours' && !x.dept).length;
    parts.push(el('p', 'cc-acct-note', r.rows.length
      ? `${intF(r.rows.length)} signed client ${plural(r.rows.length, 'deal', 'deals')} for ${P.monthLabel(month)}, invoiced on ${dayF(r.raise_on, true)}: ${bits.join(', ')}.${noHours ? ` ${intF(noHours)} billed by the hour ${plural(noHours, 'has', 'have')} no TimeStation department, so the hours are not known here.` : ''}`
      : `No signed client deal to invoice for ${P.monthLabel(month)}.`));

    if (r.rows.length) {
      const wrap = el('div', 'cc-acct-wrap');
      const t = el('table', 'cc-acct-table cc-pay-table cc-inv-table');
      const heads = ['Client and deal', 'What to invoice', 'Hours (TimeStation)', 'Contract'].concat(books ? ['In Zoho Books'] : []);
      const tr = el('tr');
      heads.forEach((h) => { const th = el('th', null, h); th.scope = 'col'; tr.append(th); });
      const thead = el('thead'); thead.append(tr);
      const tb = el('tbody');
      r.rows.forEach((x) => {
        const row = el('tr');
        const td = (node) => { const c = el('td'); c.append(node); row.append(c); };
        td(stack(x.account || 'No client in Zoho', x.deal));
        td(stack(x.action, x.type + (x.both ? ' · two billing types: split into two deals' : '') + (x.signed ? ' · signed ' + dayF(x.signed, true) : '')));
        if (!pay) td(stack('Not in your data', null, 'cc-acct-missing'));
        else if (!x.dept) td(x.kind === 'hours' ? stack('No TimeStation department', 'Add one for this client so its hours are counted', 'cc-acct-missing') : stack('Not tracked', null, 'cc-acct-sub'));
        else td(stack(x.minutes ? hoursF(x.minutes) : 'No hours', x.people.length ? x.people.map((p) => `${p.name} ${hoursF(p.minutes)}`).join(' · ') : x.dept_names.join(', ')));
        if (x.contract) { const a = el('a', null, 'Open the contract'); a.href = x.contract; a.target = '_blank'; a.rel = 'noopener'; td(a); }
        else td(stack('Not linked', x.sign_mail ? `Likely: ${x.sign_mail.name}, signed ${dayF(x.sign_mail.on, true)}. Save it to the client’s Drive folder and put its link in Proposal URL` : 'Put the signed contract in Proposal URL', 'cc-acct-missing'));
        if (books) td(x.invoiced.length ? stack(x.invoiced.map((v) => v.number || 'Invoice').join(', '), x.invoiced.map((v) => dayF(v.date) + (v.status ? ' · ' + v.status.replace(/_/g, ' ') : '')).join(', ')) : stack('Not yet', null, 'cc-acct-sub'));
        tb.append(row);
      });
      t.append(thead, tb);
      wrap.append(t);
      parts.push(wrap);
    }

    const how = el('details', 'cc-acct-how');
    how.append(el('summary', null, 'How this is worked out'));
    const hb = el('div', 'cc-acct-howbody');
    [
      'Every signed client deal still being delivered or still owed money: stage Closed or Work completed in Zoho. Amount settled is done and not listed.',
      'Time and material: a monthly invoice for the hours worked, from the TimeStation department tied to the client. SaaS: a monthly invoice at the fee in the contract. Fixed bid and placement: invoice only when the contract’s payment schedule says a payment falls due. Work completed: the final invoice, or collect what is still owed.',
      'Hours only, never amounts: rates and amounts come from each contract.',
      'Invoices for a month go out on the 1st of the next. Once invoices are in Zoho Books (from January 2027), each deal shows its invoice for the month.',
    ].forEach((s) => hb.append(el('p', null, s)));
    how.append(hb);
    parts.push(how);
    host.replaceChildren(...parts);
  };

  const mount = () => {
    const slot = document.getElementById('acct-inv');
    if (!slot || document.getElementById('cc-inv')) return Boolean(slot);
    const card = el('article', 'cc-card cc-acct cc-pay cc-inv');
    card.id = 'cc-inv';
    card.hidden = true;
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, 'Invoices to raise'), el('p', null, 'Which signed client deals to invoice for the month, and the hours worked on each.'));
    host = el('div', 'cc-acct-body');
    card.append(head, host);
    slot.append(card);
    return true;
  };

  const start = () => {
    if (!mount()) return;
    dash.onData(render, 'acct');
    document.addEventListener('cc-signin', () => setTimeout(render, 0));
    render();
  };
  window.CC_INVOICES_VIEW = { render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
