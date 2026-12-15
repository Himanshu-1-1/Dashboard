/* Payroll and TimeStation rules (Hemang, Dec 15, 2026). Pure functions over the payroll part's datasets and the
   signed client deals: no network, no page. window.CC_PAYROLL in the page, module.exports for the Node tests
   (tests/payroll.test.mjs, synthetic data only).

   Hemang's answers that day:
   - Pay comes from TimeStation for people paid by the hour (hours there times the rate) and from the accounting
     sheet's Pay Terms for everyone else (a monthly amount). Mack agreed to pay amounts on the dashboard.
   - Payroll is by calendar month.
   - Client billing shows hours only, never amounts.
   - A project is assigned once its client deal is signed: Closed in Zoho, or a later stage (Work completed, Amount
     settled). Every signed project counts, whatever its billing type.
   - Two ways a signed project is not visible on TimeStation: the client has no department there, or a person on it
     has not logged hours there.
   Decided here and said on the page: TimeStation's own rate wins for an hourly person (a department's rate first,
   then the person's), the sheet's rate is used only when TimeStation has none, and a difference between the two is
   flagged; the sheet gives the currency, since TimeStation stores none. "Not logging" is checked only while a deal is
   Closed (work in progress) and means no hours in that client's department for QUIET_DAYS. */
(function (root) {
  'use strict';

  const QUIET_DAYS = 7;
  const SETTLED_STAGES = new Set(['Closed', 'Work completed', 'Amount settled']);
  /* TimeStation departments that are our own teams, not clients (Hemang's TimeStation, Apr 2026: Tech, Sales and
     Marketting with its double t). Any department can be tied to a Zoho account or marked internal in DEPT_MAP. */
  const INTERNAL_RE = /^(tech|technology|legal|sales|market+ing|admin|administration|internal|operations|ops|hr|recruiting|recruitment|management|training|self)$/i;
  /* Department id to Zoho Account id, or 'internal'. Ids only: the repository is public. */
  const DEPT_MAP = {
    dpt_m82pjgegx6: 'internal', // Tech
    dpt_1xvnj35j83: '6988700000011796001', // the courier client's department (read Dec 15, 2026)
    dpt_3qdzm9d2xp: '6988700000001885001', // the Golang engagement's department (read Dec 15, 2026)
  };

  const str = (v) => (v == null ? '' : String(v).trim());
  const fold = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const LEGAL = new Set(['llc', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'ltd', 'limited', 'pllc', 'lp', 'llp', 'plc', 'pvt', 'private', 'the', 'and', 'dba']);
  const words = (s) => fold(s).replace(/&/g, ' and ').split(/[^a-z0-9]+/).filter((w) => w && !LEGAL.has(w));
  const nameKey = (s) => words(s).join(' ');
  const firstWord = (s) => (fold(s).split(/[^a-z]+/).filter(Boolean)[0] || '');

  /* ---------- periods ---------- */
  const monthOf = (day) => str(day).slice(0, 7);
  const monthLabel = (ym) => {
    const [y, m] = str(ym).split('-').map(Number);
    if (!y || !m) return str(ym);
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  };
  const prevMonth = (ym) => { let [y, m] = ym.split('-').map(Number); m -= 1; if (!m) { m = 12; y -= 1; } return `${y}-${String(m).padStart(2, '0')}`; };
  const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  /* The months to offer, newest first: this month so far, then every month with hours or payments. */
  const monthsOffered = (today, hours, paid) => {
    const set = new Set([monthOf(today), prevMonth(monthOf(today))]);
    (hours || []).forEach((h) => h && h.day && set.add(monthOf(h.day)));
    (paid || []).forEach((p) => p && p.period && set.add(str(p.period)));
    return [...set].filter((m) => /^\d{4}-\d{2}$/.test(m) && m <= monthOf(today)).sort().reverse();
  };

  /* ---------- people ---------- */
  /* Sheet names are first names ("Devjet"); TimeStation holds whole names. A sheet name matches a TimeStation person
     by the whole name, else by a first name only one TimeStation person has. */
  function matchPeople(tsPeople, terms) {
    const ts = (tsPeople || []).filter((p) => p && p.id);
    const byFull = new Map();
    const byFirst = new Map();
    ts.forEach((p) => {
      byFull.set(nameKey(p.name), p);
      const f = firstWord(p.name);
      if (f) byFirst.set(f, (byFirst.get(f) || []).concat(p));
    });
    const out = new Map();
    const ambiguous = [];
    (terms || []).forEach((t) => {
      const n = str(t && t.name);
      if (!n) return;
      const full = byFull.get(nameKey(n));
      if (full) { out.set(n, full); return; }
      const f = byFirst.get(firstWord(n)) || [];
      if (f.length === 1) out.set(n, f[0]);
      else if (f.length > 1) ambiguous.push(n);
    });
    return { byTerm: out, ambiguous };
  }

  const rateFor = (person, deptId) => {
    const d = (person && person.depts || []).find((x) => x.id === deptId);
    if (d && d.rate != null) return { rate: d.rate, src: 'department' };
    if (person && person.rate != null) return { rate: person.rate, src: 'person' };
    return null;
  };
  const round2 = (n) => Math.round(n * 100) / 100;

  /* One row per person for a month: hours from TimeStation, what is due, what the sheet says was paid, and what to
     check. Totals are kept per currency; nothing is converted. */
  function payroll({ people, terms, paid, hours, depts, period }) {
    const deptName = new Map((depts || []).map((d) => [d.id, d.name]));
    const { byTerm, ambiguous } = matchPeople(people, terms);
    const tsTaken = new Set([...byTerm.values()].map((p) => p.id));
    const minutes = new Map();
    const open = new Map();
    (hours || []).forEach((h) => {
      if (!h || monthOf(h.day) !== period) return;
      const k = h.e;
      const m = minutes.get(k) || new Map();
      m.set(h.d || '', (m.get(h.d || '') || 0) + (Number(h.min) || 0));
      minutes.set(k, m);
      if (h.open) open.set(k, (open.get(k) || 0) + h.open);
    });
    const paidOf = (name) => (paid || []).filter((p) => p && str(p.period) === period && fold(p.name) === fold(name));
    const rows = [];
    const build = (name, term, ts) => {
      const issues = [];
      const unit = term ? (term.unit === 'hour' || term.unit === 'month' ? term.unit : null) : ts && ts.rate != null ? 'hour' : null;
      const currency = term && term.currency ? term.currency : 'USD';
      if (!term) issues.push('No pay terms in the accounting sheet');
      else if (!unit) issues.push('The sheet gives no unit (per hour or per month)');
      if (!term && unit === 'hour') issues.push('Currency not in the sheet; read as USD');
      const byDept = ts ? minutes.get(ts.id) || new Map() : new Map();
      const lines = [...byDept].map(([d, min]) => {
        const r = rateFor(ts, d) || (term && term.unit === 'hour' && term.amount != null ? { rate: Number(term.amount), src: 'sheet' } : null);
        return { dept: d || null, dept_name: deptName.get(d) || (d ? 'Unknown department' : 'No department'), minutes: min, rate: r ? r.rate : null, rate_src: r ? r.src : null };
      }).sort((a, b) => b.minutes - a.minutes);
      const totalMin = lines.reduce((s, l) => s + l.minutes, 0);
      let due = null;
      if (unit === 'month') due = term.amount != null ? Number(term.amount) : null;
      if (unit === 'hour') {
        if (!ts) issues.push('Paid by the hour, but not on TimeStation, so no hours to pay');
        else if (lines.some((l) => l.rate == null)) issues.push('No hourly rate in TimeStation or the sheet');
        else due = round2(lines.reduce((s, l) => s + (l.minutes / 60) * l.rate, 0));
        if (ts && term && term.unit === 'hour' && term.amount != null) {
          const tsRates = [...new Set(lines.filter((l) => l.rate_src !== 'sheet').map((l) => l.rate))];
          const plain = ts.rate != null ? ts.rate : null;
          const seen = tsRates.length ? tsRates : plain != null ? [plain] : [];
          const off = seen.filter((r) => Math.abs(r - Number(term.amount)) > 0.005);
          const sym = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : '';
          if (off.length) issues.push(`TimeStation rate ${off.map((r) => sym + r).join(', ')} differs from the sheet’s ${sym}${term.amount}`);
          if (!seen.length) issues.push('No rate in TimeStation; the sheet’s rate is used');
        }
      }
      if (ts && open.get(ts.id)) issues.push(`${open.get(ts.id)} ${open.get(ts.id) === 1 ? 'shift' : 'shifts'} not clocked out`);
      const pr = paidOf(name);
      const paidRow = pr.length ? {
        usd: pr.reduce((s, p) => s + (Number(p.usd) || 0), 0) || null,
        inr: pr.reduce((s, p) => s + (Number(p.inr) || 0), 0) || null,
        paid: pr.every((p) => p.paid === true),
        bonus: pr.some((p) => p.bonus),
      } : null;
      let check = null;
      if (paidRow && due != null) {
        const got = currency === 'INR' ? paidRow.inr : currency === 'USD' ? paidRow.usd : null;
        if (got != null && Math.abs(got - due) >= 1 && !paidRow.bonus) check = { due, got };
      }
      return { name, ts: ts ? { id: ts.id, name: ts.name } : null, unit, currency, amount: term && term.amount != null ? Number(term.amount) : null, minutes: totalMin, lines, due, paid: paidRow, check, issues };
    };
    (terms || []).forEach((t) => {
      const n = str(t && t.name);
      if (!n) return;
      const row = build(n, t, byTerm.get(n) || null);
      if (ambiguous.includes(n)) row.issues.push('Two people on TimeStation share this first name');
      rows.push(row);
    });
    (people || []).forEach((p) => {
      if (!p || tsTaken.has(p.id) || !minutes.has(p.id)) return;
      rows.push(build(p.name, null, p));
    });
    /* A row for anyone with hours, a monthly amount or a payment that month. Hourly people in the sheet with no
       TimeStation login, and sheet rows with no unit, are named once beside the table instead of every month. */
    const keep = rows.filter((r) => r.minutes > 0 || r.unit === 'month' || r.paid);
    const kept = new Set(keep);
    const notOnTs = rows.filter((r) => !kept.has(r) && r.unit === 'hour' && !r.ts).map((r) => r.name);
    const noUnit = rows.filter((r) => !kept.has(r) && !r.unit && r.amount != null).map((r) => r.name);
    const totals = {};
    keep.forEach((r) => { if (r.due != null) totals[r.currency] = round2((totals[r.currency] || 0) + r.due); });
    return { rows: keep.sort((a, b) => (b.issues.length > 0) - (a.issues.length > 0) || a.name.localeCompare(b.name)), totals, notOnTs, noUnit };
  }

  /* ---------- departments and clients ---------- */
  /* The Zoho account a TimeStation department stands for, 'internal', or null. */
  function deptClient(dept, accounts) {
    const m = DEPT_MAP[dept.id];
    if (m === 'internal') return 'internal';
    if (m) return accounts.find((a) => a.id === m) || null;
    if (INTERNAL_RE.test(str(dept.name))) return 'internal';
    const k = nameKey(dept.name);
    if (!k) return null;
    const exact = accounts.filter((a) => nameKey(a.name) === k);
    if (exact.length === 1) return exact[0];
    /* one name holding the other whole, word for word ("Premier Courier" and "Premier Courier AZ") */
    const kw = k.split(' ');
    const near = accounts.filter((a) => {
      const aw = nameKey(a.name).split(' ');
      if (!aw[0]) return false;
      const [short, long] = aw.length <= kw.length ? [aw, kw] : [kw, aw];
      return short.length >= 1 && short.join(' ').length >= 5 && long.join(' ').startsWith(short.join(' '));
    });
    return near.length === 1 ? near[0] : null;
  }

  /* Hours per department for a month, with the client each stands for. No amounts (Hemang). */
  function hoursByClient({ depts, hours, people, period, accounts }) {
    const by = new Map();
    const names = new Map((people || []).map((p) => [p.id, p.name]));
    (hours || []).forEach((h) => {
      if (!h || monthOf(h.day) !== period) return;
      const k = h.d || '';
      const r = by.get(k) || { minutes: 0, people: new Map() };
      r.minutes += Number(h.min) || 0;
      r.people.set(h.e, (r.people.get(h.e) || 0) + (Number(h.min) || 0));
      by.set(k, r);
    });
    const dep = new Map((depts || []).map((d) => [d.id, d]));
    return [...by].map(([id, r]) => {
      const d = dep.get(id) || { id, name: id ? 'Unknown department' : 'No department' };
      const c = id ? deptClient(d, accounts || []) : null;
      return {
        dept: id || null, name: d.name, minutes: r.minutes, internal: c === 'internal', client: c && c !== 'internal' ? c : null,
        people: [...r.people].map(([e, min]) => ({ name: names.get(e) || 'Unknown', minutes: min })).sort((a, b) => b.minutes - a.minutes),
      };
    }).sort((a, b) => (a.internal - b.internal) || b.minutes - a.minutes);
  }

  /* Signed projects TimeStation does not show: the client has no department there, or (while the deal is Closed)
     nobody is on that department, or a person on it has logged no hours there for QUIET_DAYS. `deals` are the
     accounting card's rows (acct_rows): one per signed client deal. */
  function projectChecks({ deals, depts, people, hours, today, quietDays = QUIET_DAYS }) {
    const accounts = [];
    const seenAcct = new Set();
    (deals || []).forEach((d) => { const id = str(d.account_id) || 'n:' + nameKey(d.account); if (!seenAcct.has(id) && d.account) { seenAcct.add(id); accounts.push({ id: str(d.account_id) || null, name: d.account }); } });
    const clientDept = new Map();
    (depts || []).forEach((d) => {
      const c = deptClient(d, accounts);
      if (c && c !== 'internal') { const k = c.id || 'n:' + nameKey(c.name); clientDept.set(k, (clientDept.get(k) || []).concat(d)); }
    });
    const last = new Map();
    (hours || []).forEach((h) => { if (!h || !h.d || !(Number(h.min) > 0)) return; const k = h.e + '|' + h.d; if (!last.has(k) || h.day > last.get(k)) last.set(k, h.day); });
    const noDept = [];
    const quiet = [];
    (deals || []).forEach((d) => {
      /* Only work still in progress (Hemang, Dec 15, 2026: a finished project such as one already settled should not show). */
      if (d.stage !== 'Closed') return;
      const k = str(d.account_id) || 'n:' + nameKey(d.account);
      const ds = clientDept.get(k) || [];
      if (!ds.length) { noDept.push({ deal: d, reason: 'No department for this client in TimeStation' }); return; }
      const ids = new Set(ds.map((x) => x.id));
      const members = (people || []).filter((p) => (p.depts || []).some((x) => ids.has(x.id)));
      if (!members.length) { quiet.push({ deal: d, depts: ds, nobody: true, people: [] }); return; }
      const stale = members.map((p) => {
        const days = ds.map((x) => last.get(p.id + '|' + x.id)).filter(Boolean).sort();
        const lastDay = days.length ? days[days.length - 1] : null;
        return { name: p.name, last: lastDay, days: lastDay ? daysBetween(lastDay, today) : null };
      }).filter((p) => p.last == null || p.days >= quietDays)
        .sort((a, b) => (a.last == null ? -1 : b.last == null ? 1 : a.last.localeCompare(b.last)));
      if (stale.length) quiet.push({ deal: d, depts: ds, nobody: false, people: stale, members: members.length });
    });
    const used = new Set([...clientDept.values()].flat().map((d) => d.id));
    const loose = (depts || []).filter((d) => !used.has(d.id) && deptClient(d, accounts) !== 'internal');
    return { noDept, quiet, loose };
  }

  /* ---------- invoices to raise ---------- */
  /* Devjet, Dec 15, 2026: which invoices can be raised for a month. Client invoices go out on the 1st for the month
     before, so the list for month M is raised on the 1st of M+1. Hours only, never amounts (Hemang: client billing shows
     hours only). `deals` are the accounting card's rows (acct_rows); `invoices` (Zoho Books, from January 2027) mark a
     deal invoiced when an invoice tied to it is dated from the 1st of M to the end of M+1. */
  const TM_RE = /time\s*(?:&|and)\s*material/i;
  const SAAS_RE = /saas|subscription/i;
  const nextMonth = (ym) => { let [y, m] = ym.split('-').map(Number); m += 1; if (m > 12) { m = 1; y += 1; } return `${y}-${String(m).padStart(2, '0')}`; };
  const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };

  function invoiceList({ deals, depts, people, hours, month, invoices }) {
    const end = monthEnd(month);
    const raiseOn = nextMonth(month) + '-01';
    const until = monthEnd(nextMonth(month));
    const accounts = [];
    const seen = new Set();
    (deals || []).forEach((d) => { const k = str(d.account_id) || 'n:' + nameKey(d.account); if (d.account && !seen.has(k)) { seen.add(k); accounts.push({ id: str(d.account_id) || null, name: d.account }); } });
    const deptsOf = new Map();
    (depts || []).forEach((dp) => {
      const c = deptClient(dp, accounts);
      if (c && c !== 'internal') { const k = c.id || 'n:' + nameKey(c.name); deptsOf.set(k, (deptsOf.get(k) || []).concat(dp)); }
    });
    const names = new Map((people || []).map((p) => [p.id, p.name]));
    const inv = new Map();
    (invoices || []).forEach((v) => {
      const id = str(v && v.deal_id);
      const day = str(v && v.date).slice(0, 10);
      if (!id || !day || day < month + '-01' || day > until || str(v.status).toLowerCase() === 'void') return;
      inv.set(id, (inv.get(id) || []).concat(v));
    });
    const out = [];
    (deals || []).forEach((d) => {
      const sec = str(d.section);
      if (!['ongoing', 'delivery', 'untyped', 'completed'].includes(sec)) return;
      if (d.signed && str(d.signed) > end) return;
      const type = str(d.type);
      const tm = TM_RE.test(type);
      const saas = SAAS_RE.test(type);
      /* A deal billed both ways (a fixed bid and a monthly fee) is listed for its monthly part, with the schedule noted. */
      const both = sec === 'delivery' && (tm || saas);
      const kind = sec === 'completed' ? 'final' : sec === 'untyped' ? 'untyped' : sec === 'delivery' && !both ? 'schedule' : tm ? 'hours' : saas ? 'fee' : 'monthly';
      const k = str(d.account_id) || 'n:' + nameKey(d.account);
      const ds = deptsOf.get(k) || [];
      const ids = new Set(ds.map((x) => x.id));
      let minutes = 0;
      const per = new Map();
      (hours || []).forEach((h) => {
        if (!h || !ids.has(h.d) || monthOf(h.day) !== month) return;
        minutes += Number(h.min) || 0;
        per.set(h.e, (per.get(h.e) || 0) + (Number(h.min) || 0));
      });
      const action = {
        hours: 'Monthly invoice for the hours worked',
        fee: 'Monthly invoice at the fee in the contract',
        monthly: 'Monthly invoice, as the contract sets it',
        schedule: 'Invoice only if a payment falls due in the contract’s schedule',
        final: 'Final invoice, or collect what is still owed',
        untyped: 'Set the Deal Type in Zoho first, so it is billed the right way',
      }[kind] + (both ? ', plus any payment the contract’s schedule sets' : '');
      out.push({
        id: str(d.id), deal: d.deal, account: d.account, type, stage: d.stage, kind, action, contract: d.contract || null, sign_mail: d.sign_mail || null,
        both: Boolean(d.both), signed: d.signed || null,
        dept: ds.length > 0, dept_names: ds.map((x) => x.name),
        minutes: ds.length ? minutes : null,
        people: [...per].map(([e, m]) => ({ name: names.get(e) || 'Unknown', minutes: m })).sort((a, b) => b.minutes - a.minutes),
        invoiced: (inv.get(str(d.id)) || []).map((v) => ({ number: str(v.number), date: str(v.date).slice(0, 10), status: str(v.status) })),
      });
    });
    const order = ['hours', 'fee', 'monthly', 'schedule', 'final', 'untyped'];
    out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || str(a.account).localeCompare(str(b.account)) || str(a.deal).localeCompare(str(b.deal)));
    return { month, raise_on: raiseOn, rows: out };
  }

  const API = { QUIET_DAYS, DEPT_MAP, INTERNAL_RE, nameKey, firstWord, monthOf, monthLabel, prevMonth, addDays, daysBetween, monthsOffered, matchPeople, payroll, deptClient, hoursByClient, projectChecks, invoiceList, nextMonth };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (root) root.CC_PAYROLL = API;
})(typeof window !== 'undefined' ? window : null);
