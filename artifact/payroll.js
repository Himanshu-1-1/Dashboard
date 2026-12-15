/* Payroll and TimeStation on the Accounting tab (Hemang, Dec 15, 2026). Public passcode-locked site only; copied into
   site/ by the workflow (gitignored there); loaded after payroll-rules.js and accounting.js. Draws only when this login
   was handed the payroll part (window.CC_PAY.held: logins that see the Accounting tab, backend/scope.js payOf).

   One card under the month-end checklist, one month at a time (last month by default, since payroll for a month is
   paid on the 1st of the next):
   - Payroll: each person's hours from TimeStation, what is due (hours times the TimeStation rate, or the monthly
     amount in the accounting sheet's Pay Terms), what the sheet's PEOPLE tab says was paid, and what to check.
   - Hours by client: hours per TimeStation department, with the Zoho client each stands for. Hours only, no amounts.
   - Projects in progress TimeStation does not show: no department for the client, or nobody logging hours there.
   Read-only: nothing is written to TimeStation, the sheet or Zoho. */
(function () {
  'use strict';
  const P = window.CC_PAYROLL;
  if (!P) return;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const hoursF = (min) => { const h = (Number(min) || 0) / 60; return (h >= 100 ? Math.round(h).toString() : (Math.round(h * 10) / 10).toFixed(1)) + ' h'; };
  const moneyF = (v, cur) => (v == null ? '' : cur === 'INR'
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v)
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
  const rateF = (v, cur) => (v == null ? '' : moneyF(v, cur).replace(/\.00$/, '') + '/h');
  const noon = (d) => Date.parse(String(d).slice(0, 10) + 'T12:00:00Z');
  const dayF = (d) => (d ? new Date(noon(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
  const timeF = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }) + ' CT' : '');
  const plural = (n, one, many) => (n === 1 ? one : many);

  let host = null;
  let period = null;

  const table = (heads, rows, numCols = []) => {
    const wrap = el('div', 'cc-acct-wrap');
    const t = el('table', 'cc-acct-table cc-pay-table');
    const tr = el('tr');
    heads.forEach((h, i) => { const th = el('th', numCols.includes(i) ? 'cc-acct-num' : null, h); th.scope = 'col'; tr.append(th); });
    const thead = el('thead'); thead.append(tr);
    const tb = el('tbody');
    rows.forEach((cells) => {
      const r = el('tr');
      cells.forEach((c, i) => { const td = el('td', numCols.includes(i) ? 'cc-acct-num' : null); if (c instanceof Node) td.append(c); else td.textContent = c == null ? '' : String(c); r.append(td); });
      tb.append(r);
    });
    t.append(thead, tb);
    wrap.append(t);
    return wrap;
  };
  const stack = (main, sub, cls) => { const f = el('div'); f.append(el('div', cls || null, main)); if (sub) f.append(el('div', 'cc-acct-sub', sub)); return f; };

  const accountsFrom = (deals) => {
    const seen = new Set();
    const out = [];
    deals.forEach((d) => { const k = String(d.account_id || d.account || ''); if (d.account && !seen.has(k)) { seen.add(k); out.push({ id: d.account_id ? String(d.account_id) : null, name: d.account }); } });
    return out;
  };

  const payrollBlock = (r) => {
    const box = el('section', 'cc-acct-section');
    box.append(el('h4', 'cc-acct-h', 'Payroll'));
    const totals = Object.entries(r.totals).map(([c, v]) => moneyF(v, c));
    const unpaid = r.rows.filter((x) => x.due != null && !(x.paid && x.paid.paid)).length;
    const flagged = r.rows.filter((x) => x.issues.length || x.check).length;
    box.append(el('p', 'cc-acct-note', r.rows.length
      ? `${totals.length ? totals.join(' and ') + ' due' : 'Nothing due worked out'} across ${intF(r.rows.length)} ${plural(r.rows.length, 'person', 'people')}. ${unpaid ? intF(unpaid) + ' not marked paid in the sheet. ' : 'All marked paid in the sheet. '}${flagged ? intF(flagged) + ' to check.' : ''}`
      : 'Nobody with hours, a monthly amount or a payment this month.'));
    if (!r.rows.length) return box;
    const rows = r.rows.map((x) => {
      const terms = x.unit === 'month' ? stack(moneyF(x.amount, x.currency) + '/month', 'Accounting sheet')
        : x.unit === 'hour' ? stack(x.lines.length && x.lines.every((l) => l.rate != null) ? [...new Set(x.lines.map((l) => rateF(l.rate, x.currency)))].join(', ') : x.amount != null ? rateF(x.amount, x.currency) : 'No rate',
          x.lines.some((l) => l.rate_src === 'sheet') ? 'Sheet rate (none in TimeStation)' : 'TimeStation rate')
          : stack('Not set', x.amount != null ? 'Sheet amount ' + moneyF(x.amount, x.currency) + ', no unit' : 'No pay terms');
      const hrs = x.ts ? stack(x.minutes ? hoursF(x.minutes) : 'No hours', x.lines.length > 1 ? x.lines.map((l) => `${l.dept_name} ${hoursF(l.minutes)}`).join(' · ') : x.lines[0] ? x.lines[0].dept_name : null)
        : x.unit === 'month' ? stack('Not on TimeStation', 'Not needed: paid by the month') : stack('Not on TimeStation', null, 'cc-acct-missing');
      const due = x.due != null ? stack(moneyF(x.due, x.currency), x.unit === 'hour' ? 'Hours × rate' : 'Monthly amount') : el('span', 'cc-acct-missing', 'Not worked out');
      let paid;
      if (!x.paid) paid = el('span', 'cc-acct-sub', 'No entry in the sheet');
      else {
        const amt = [x.paid.usd != null ? moneyF(x.paid.usd, 'USD') : null, x.paid.inr != null ? moneyF(x.paid.inr, 'INR') : null].filter(Boolean).join(' · ');
        paid = stack(amt || 'No amount', (x.paid.paid ? 'Paid' : 'Not marked paid') + (x.paid.bonus ? ', bonus included' : ''), x.paid.paid ? null : 'cc-pay-wait');
      }
      const checks = x.issues.slice();
      if (x.check) checks.push(`The sheet shows ${moneyF(x.check.got, x.currency)} against ${moneyF(x.check.due, x.currency)} worked out here`);
      const chk = checks.length ? (() => { const ul = el('ul', 'cc-acct-gaps'); checks.forEach((c) => ul.append(el('li', null, c))); return ul; })() : el('span', 'cc-acct-sub', 'Nothing');
      return [x.name, terms, hrs, due, paid, chk];
    });
    box.append(table(['Person', 'Pay terms', 'Hours (TimeStation)', 'Due', 'Paid (sheet)', 'To check'], rows, []));
    const notes = [];
    if (r.notOnTs.length) notes.push(`Paid by the hour in the sheet but not on TimeStation, with no payment this month: ${r.notOnTs.join(', ')}.`);
    if (r.noUnit.length) notes.push(`In the sheet with no pay unit (per hour or per month): ${r.noUnit.join(', ')}.`);
    notes.forEach((t) => box.append(el('p', 'cc-acct-note', t)));
    return box;
  };

  const clientsBlock = (list) => {
    const box = el('section', 'cc-acct-section');
    box.append(el('h4', 'cc-acct-h', 'Hours by client'));
    if (!list.length) { box.append(el('p', 'cc-acct-note', 'No hours on TimeStation this month.')); return box; }
    const clientMin = list.filter((x) => x.client).reduce((s, x) => s + x.minutes, 0);
    box.append(el('p', 'cc-acct-note', `Hours only: billing amounts come from each contract. ${hoursF(clientMin)} on client departments this month.`));
    box.append(table(['TimeStation department', 'Zoho client', 'Hours', 'Who'], list.map((x) => [
      x.name,
      x.internal ? el('span', 'cc-acct-sub', 'Our own team') : x.client ? x.client.name : el('span', 'cc-acct-missing', 'Not tied to a Zoho client'),
      hoursF(x.minutes),
      x.people.map((p) => `${p.name} ${hoursF(p.minutes)}`).join(', '),
    ]), [2]));
    return box;
  };

  const checksBlock = (c, today) => {
    const box = el('section', 'cc-acct-section');
    box.append(el('h4', 'cc-acct-h', 'Projects in progress TimeStation does not show'));
    const n = c.noDept.length + c.quiet.length;
    box.append(el('p', 'cc-acct-note', n
      ? `${intF(c.noDept.length)} ${plural(c.noDept.length, 'project', 'projects')} in progress ${plural(c.noDept.length, 'has', 'have')} no client department in TimeStation, and ${intF(c.quiet.length)} ${plural(c.quiet.length, 'has', 'have')} someone not logging hours there in the last ${P.QUIET_DAYS} days.`
      : `Every project in progress has its client in TimeStation, and everyone on them logged hours in the last ${P.QUIET_DAYS} days.`));
    if (c.noDept.length) {
      box.append(el('p', 'cc-pay-sub', 'Client not set up in TimeStation'));
      box.append(table(['Project', 'Client', 'Stage', 'Signed', 'What to do'], c.noDept.map((x) => [
        x.deal.deal, x.deal.account || '', x.deal.stage === 'Closed' ? 'Signed, in progress' : x.deal.stage, dayF(x.deal.signed),
        'Add a department for this client in TimeStation and put the people on the project in it',
      ])));
    }
    if (c.quiet.length) {
      box.append(el('p', 'cc-pay-sub', 'Nobody logging hours on a project in progress'));
      box.append(table(['Project', 'Client', 'TimeStation department', 'Not logging'], c.quiet.map((x) => [
        x.deal.deal, x.deal.account || '', x.depts.map((d) => d.name).join(', '),
        x.nobody ? el('span', 'cc-acct-missing', 'Nobody is in this department') : (() => {
          const ul = el('ul', 'cc-acct-gaps');
          x.people.forEach((p) => ul.append(el('li', null, p.last ? `${p.name}: last hours ${dayF(p.last)}, ${p.days} days ago` : `${p.name}: no hours here yet`)));
          return ul;
        })(),
      ])));
    }
    if (c.loose.length) {
      const fold = el('details', 'cc-acct-fold');
      fold.append(el('summary', null, `TimeStation departments not tied to a signed client · ${intF(c.loose.length)}`));
      fold.append(el('p', 'cc-acct-note', 'A department whose name matches no signed client deal in Zoho. Rename it to the client’s Zoho account name, or tell Hemang which client or internal team it is.'));
      const ul = el('ul', 'cc-acct-gaps');
      c.loose.forEach((d) => ul.append(el('li', null, d.name)));
      fold.append(ul);
      box.append(fold);
    }
    return box;
  };

  const render = () => {
    if (!host) return;
    const pay = window.CC_PAY || {};
    const card = host.closest('.cc-card');
    if (card) card.hidden = !pay.held;
    if (!pay.held) { host.replaceChildren(); return; }
    if (!pay.inBuild) { host.replaceChildren(el('p', 'cc-acct-note', 'Payroll isn’t in this copy of the dashboard yet. It will be in the next build, within the hour; reload then.')); return; }
    if (pay.failed) { host.replaceChildren(el('p', 'cc-acct-bad', 'Payroll did not open on this device. Reload the page.')); return; }
    const ts = { depts: rowsOf('ts_depts'), people: rowsOf('ts_people'), hours: rowsOf('ts_hours') };
    const run = rowsOf('ts_run').find((r) => r && r.kind === 'run') || null;
    const terms = rowsOf('pay_terms');
    const paid = rowsOf('pay_paid');
    const imp = rowsOf('pay_import').find((r) => r && r.kind === 'run') || null;
    const today = todayCT();
    const months = P.monthsOffered(today, ts.hours, paid);
    if (!period || !months.includes(period)) period = months[1] || months[0];

    const parts = [];
    const bar = el('div', 'cc-acct-bar');
    const lab = el('label', 'cc-pay-period');
    lab.append(el('span', null, 'Month '));
    const sel = el('select');
    months.forEach((m) => { const o = el('option', null, m === P.monthOf(today) ? P.monthLabel(m) + ' so far' : P.monthLabel(m)); o.value = m; o.selected = m === period; sel.append(o); });
    sel.addEventListener('change', () => { period = sel.value; render(); });
    lab.append(sel);
    const src = el('p', 'cc-acct-note');
    src.append(run ? (run.ok === false ? `TimeStation could not be read (${run.error}). ` : `TimeStation read ${timeF(run.at)}. `) : 'TimeStation has not been read yet. ',
      imp ? `Pay terms and payments from the accounting sheet as of ${dayF(String(imp.sheet_modified || imp.at).slice(0, 10))}.` : 'The accounting sheet’s pay terms are not in this build.');
    bar.append(lab, src);
    parts.push(bar);

    if (!ts.people.length && !terms.length) {
      parts.push(el('p', 'cc-acct-note', 'Nothing from TimeStation or the accounting sheet yet.'));
      host.replaceChildren(...parts);
      return;
    }
    parts.push(payrollBlock(P.payroll({ people: ts.people, terms, paid, hours: ts.hours, depts: ts.depts, period })));

    let deals = [];
    const dr = (() => { try { return dash.data('acct_rows'); } catch (err) { return null; } })();
    if (dr && dr.status === 'ok' && Array.isArray(dr.data)) deals = dr.data;
    parts.push(clientsBlock(P.hoursByClient({ depts: ts.depts, hours: ts.hours, people: ts.people, period, accounts: accountsFrom(deals) })));
    if (!ts.people.length) parts.push(el('p', 'cc-acct-note', 'The TimeStation check needs TimeStation in the build.'));
    else if (dr && dr.status === 'ok') parts.push(checksBlock(P.projectChecks({ deals, depts: ts.depts, people: ts.people, hours: ts.hours, today }), today));
    else parts.push(el('p', 'cc-acct-note', 'Signed deals are still loading from Zoho.'));

    const how = el('details', 'cc-acct-how');
    how.append(el('summary', null, 'How this is worked out'));
    const hb = el('div', 'cc-acct-howbody');
    [
      'People paid by the hour: their hours in TimeStation for the month, times their TimeStation rate (a department’s own rate first, then the person’s). The accounting sheet’s rate is used only when TimeStation has none, and a difference between the two is flagged. The currency is the sheet’s; TimeStation keeps none.',
      'People paid by the month: the monthly amount in the accounting sheet’s Pay Terms.',
      'Paid is what the sheet’s PEOPLE tab records for that month. A payment that includes a bonus is not compared with what is due.',
      'Hours are counted on the Central-time day each shift started. A shift not clocked out counts the minutes TimeStation reports so far and is flagged.',
      'Hours by client shows hours only. A department is tied to the Zoho client whose account name it matches.',
      `A project is in progress while its client deal is signed and at Closed in Zoho; once it reaches Work completed or Amount settled it is finished and not checked. A project in progress is flagged when its client has no TimeStation department, or when someone in that department has logged no hours there for ${P.QUIET_DAYS} days.`,
      'TimeStation is read every hour. The accounting sheet is imported by hand until the dashboard can read it on its own; Data health shows how old each is.',
      'Only logins that see the Accounting tab receive this data.',
    ].forEach((t) => hb.append(el('p', null, t)));
    how.append(hb);
    parts.push(how);
    host.replaceChildren(...parts);
  };

  const mount = () => {
    const slot = document.getElementById('acct-pay');
    if (!slot || document.getElementById('cc-pay')) return Boolean(slot);
    const card = el('article', 'cc-card cc-acct cc-pay');
    card.id = 'cc-pay';
    card.hidden = true;
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, 'Payroll and TimeStation'), el('p', null, 'Hours and pay for the month, hours by client, and projects in progress TimeStation does not show yet.'));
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
  window.CC_PAYROLL_VIEW = { render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
