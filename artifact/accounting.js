/* Accounting on the Deals tab (Hemang, Dec 8, 2026, from Mack's Accounting Weekly call of Dec 7, 2026).
   One bookmarkable view (#accounting) for the accountant, who has no Zoho access: every signed client deal that is
   still being delivered, still billing, or completed and not yet settled, plus deals settled in the last 90 days.
   Public passcode-locked site only. Loaded after campaign90.js. Since Dec 11, 2026 (Hemang) it mounts on the Accounting
   tab (#acct), under the countdown to the 1st (roleday.js), and the Deals tab keeps one line pointing there; a page
   without that tab still gets it under the 90-day campaign card on Deals.

   Mack's rules, as given on the call:
   - Fixed Bid and Placement Fee are Delivery: billed on the payment schedule in the signed contract.
   - SaaS and Time & Material are Ongoing: billed every month until the work is completed.
   - Reseller/ Referral Partner and Platform Provider Agreement deals are not customer work and never show
     (rb_deals already leaves them out). Platform Solutions is a tag; the deal's other type decides.
   - Closed is signed. Work completed is the work delivered. Amount settled is work and money both resolved: being paid
     is not settled while delivery or a refund is still owed. Zoho holds these as stages (added Dec 8, 2026); the
     page's data layer reads both later stages as Closed everywhere else and keeps the stage as Zoho holds it in
     Stage_full, which is what this view reads.
   - Each deal links its signed contract or proposal from Zoho's Proposal URL field, so the accountant can read the
     payment terms in the original document.

   Decisions Hemang took on Dec 8, 2026: payment is read from the stage alone (no payment fields in Zoho); a deal's
   completion date is Zoho's Completion Date, else the day it entered Work completed (or Amount settled when it skipped
   that stage); a settled deal stays listed for 90 days after it entered Amount settled; a deal carrying both a Delivery
   and an Ongoing type is listed under Delivery and flagged to be split into two deals; the existing Deals tab look. */
(function () {
  'use strict';

  const SETTLED_DAYS = 90;
  const OWN_ACCOUNTS = /^(akhani\s+llc|tech\s*transpire|true\s+lean\s+solutions)\b/i;
  const DELIVERY_RE = /\b(fixed\s+bid|placement\s+fee)\b/i;
  const ONGOING_RE = /\b(saas|time\s*&\s*material)\b/i;
  /* Zoho stages renamed Dec 8, 2026; a source still carrying the old names reads the same. */
  /* Without regard to case: Zoho returns Work Completed and Amount Settled. */
  const OLD_STAGE = { 'closed completed': 'Work completed', 'settled up': 'Amount settled', 'work completed': 'Work completed', 'amount settled': 'Amount settled' };
  const canonStage = (st) => OLD_STAGE[String(st || '').trim().toLowerCase()] || st;
  const COMM_RE = /^(\d+(?:\.\d+)?)\s*%(?:\s+(?:on|of)\s+(?:the\s+)?(?:revenue|deal(?:\s+value)?|deal\s+amount|amount|contract(?:\s+value)?))?\.?$/i;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const DAY_MS = 86400000;

  const SECTIONS = [
    { key: 'delivery', label: 'Delivery', note: 'Signed, fixed fee or placement: bill on the payment schedule in the contract.' },
    { key: 'ongoing', label: 'Ongoing', note: 'Signed, SaaS or time and material: bill every month until the work is completed.' },
    { key: 'untyped', label: 'No billing type', note: 'Signed, but Deal Type in Zoho says neither Delivery nor Ongoing: set it so the deal is billed the right way.' },
    { key: 'completed', label: 'Completed, not settled', note: 'Work delivered. Collect what is still owed and pay any partner commission, then move the deal to Amount settled.' },
    { key: 'settled', label: 'Settled in the last ' + SETTLED_DAYS + ' days', note: 'Work and money both resolved.' },
  ];
  const STATUS = {
    Closed: { label: 'Signed', cls: '' },
    'Work completed': { label: 'Work completed', cls: 'cc-pill-warn' },
    'Amount settled': { label: 'Amount settled', cls: 'cc-pill-ok' },
  };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const moneyF = (v) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v || 0);
  const ctDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) : null);
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const noon = (ymd) => Date.parse(String(ymd).slice(0, 10) + 'T12:00:00Z');
  const fmtDate = (d) => (d ? new Date(noon(d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
  const plural = (n, one, many) => (n === 1 ? one : many);
  const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || '').trim());

  const commissionOf = (terms, amount) => {
    const m = String(terms || '').trim().match(COMM_RE);
    return m && amount > 0 ? Math.round(amount * Number(m[1])) / 100 : null;
  };
  const categoryOf = (type) => {
    const t = String(type || '');
    const del = DELIVERY_RE.test(t);
    const ong = ONGOING_RE.test(t);
    return { cat: del ? 'delivery' : ong ? 'ongoing' : 'untyped', both: del && ong };
  };

  dash.calc('acct_rows', {
    title: 'Signed client deals for accounting',
    description: 'Every client deal (rb_deals: Deal Types other than Reseller/ Referral Partner and Platform Provider Agreement) at stage Closed, Work completed or Amount settled, on any account but our own company. Section: Closed deals by Deal Type (Fixed Bid or Placement Fee = Delivery, SaaS or Time & Material = Ongoing, a deal with both = Delivery and flagged to split, neither = No billing type); Work completed = Completed, not settled; Amount settled = Settled, listed for 90 days after the deal entered Amount settled. Signed is the day the deal entered Closed in Zoho’s Stage History; completed is Zoho’s Completion Date, else the day it entered Work completed, else Amount settled; settled is the day it entered Amount settled. Contract is the Proposal URL field; a signed Zoho Sign document linked to the deal, or else on its account or contact (MNDAs, NDAs and referral agreements left out), is named beside it for the team, since the accountant cannot open Zoho Sign. Commission is worked out only when Commission Details is a plain percentage of the deal; other terms are shown as written. Gaps: no contract link (worded to say when Zoho Sign holds it), a signed document on the customer but not linked to the deal, no Amount, two billing types, no billing type, a referrer with no commission terms, commission terms with no referrer.',
    inputs: ['rb_deals', 'deal_stage_history', 'deal_won_steps', 'sign_docs', 'sign_done'],
    fn: (rb_deals, deal_stage_history, deal_won_steps, sign_docs, sign_done) => {
      const today = todayCT();
      const signedOn = new Map();
      deal_stage_history.forEach((h) => {
        if (String(h.Stage || '') !== 'Closed' || h.Moved_To__s || !h.Potential_Name_id || !h.Modified_Time) return;
        const k = String(h.Potential_Name_id);
        const at = String(h.Modified_Time);
        if (!signedOn.has(k) || Date.parse(at) > Date.parse(signedOn.get(k))) signedOn.set(k, at);
      });
      const stepOn = new Map();
      deal_won_steps.forEach((s) => {
        const k = String(s.deal_id) + '|' + canonStage(String(s.stage));
        if (!stepOn.has(k) || Date.parse(s.at) > Date.parse(stepOn.get(k))) stepOn.set(k, String(s.at));
      });
      /* Signed Zoho Sign documents that could be a client contract: linked to the deal itself, or, failing that,
         on the deal's account or contact. MNDAs, NDAs and referral agreements are never a client contract. */
      const NOT_CONTRACT = /(^|[^a-z])(m?nda|non[-_ ]?disclosure|referral)([^a-z]|$)/i;
      const signedDocs = (Array.isArray(sign_docs) ? sign_docs : [])
        .filter((g) => String(g.zohosign__Document_Status || '').toLowerCase() === 'signed')
        .map((g) => ({
          id: String(g.id), name: String(g.Name || 'Signed document'),
          on: g.zohosign__Date_Completed ? String(g.zohosign__Date_Completed).slice(0, 10) : g.Created_Time ? ctDay(g.Created_Time) : null,
          deal: g.zohosign__Deal_id ? String(g.zohosign__Deal_id) : null,
          account: g.zohosign__Account_id ? String(g.zohosign__Account_id) : null,
          contact: g.zohosign__Contact_id ? String(g.zohosign__Contact_id) : null,
        }));
      const newest = (a, b) => String(b.on || '').localeCompare(String(a.on || ''));
      const signDocOf = (d) => {
        const id = String(d.id);
        const onDeal = signedDocs.filter((g) => g.deal === id).sort(newest);
        if (onDeal.length) return { ...onDeal[0], by: 'deal' };
        const acc = d.Account_Name_id ? String(d.Account_Name_id) : null;
        const con = d.Contact_Name_id ? String(d.Contact_Name_id) : null;
        const near = signedDocs.filter((g) => !g.deal && !NOT_CONTRACT.test(g.name)
          && ((acc && g.account === acc) || (con && g.contact === con))).sort(newest);
        return near.length ? { ...near[0], by: 'customer' } : null;
      };
      /* Signed documents the e-signature service's completion emails name (sign_done, from the hourly ops scan), for a
         deal with no contract linked and nothing in Zoho's Zoho Sign module: matched when the document's name holds the
         client's name, a distinctive word of it, or a distinctive word of the deal's name. Hemang, Dec 15, 2026: contracts
         sent from the Zoho Sign app, not from the deal, never reach Zoho CRM. */
      const GENERIC = /^(llc|inc|corp|ltd|co|company|group|solutions|services|service|technology|technologies|tech|consulting|research|labs?|the|and|app|apps|application|project|proposal|final|signed|agreement|contract|sow|phase|html|clickeable|clickable|platform|custom|virtual|assistant|configuration|enhancements?|support|work|development|akhani|transpire|lean|true)$/;
      const letters = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
      const wordsOf = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !GENERIC.test(w));
      const mails = (Array.isArray(sign_done) ? sign_done : []).filter((m) => m && m.name && !NOT_CONTRACT.test(m.name))
        .map((m) => ({ ...m, flat: letters(m.name) }));
      const signMailOf = (d) => {
        const acct = letters(String(d.Account_Name || '').replace(/,?\s*\b(llc|inc|corp|ltd)\.?$/i, ''));
        const words = [...new Set([...wordsOf(d.Account_Name), ...wordsOf(d.Deal_Name)])];
        const hit = mails.filter((m) => (acct.length >= 4 && m.flat.includes(acct)) || words.some((w) => m.flat.includes(w)));
        return hit.length ? { name: hit[0].name, on: hit[0].day || null, svc: hit[0].svc || 'Zoho Sign', more: hit.length - 1 } : null;
      };
      const out = [];
      rb_deals.forEach((d) => {
        const stage = canonStage(String(d.Stage_full || d.Stage || ''));
        if (!STATUS[stage]) return;
        const account = d.Account_Name || null;
        if (account && OWN_ACCOUNTS.test(String(account).trim())) return;
        const id = String(d.id);
        const amount = Number(d.Amount) > 0 ? Number(d.Amount) : null;
        const type = String(d.Deal_Type || '').trim();
        const { cat, both } = categoryOf(type);
        const enteredCompleted = stepOn.get(id + '|Work completed') || null;
        const enteredSettled = stepOn.get(id + '|Amount settled') || null;
        const completed = d.Completion_Date ? String(d.Completion_Date).slice(0, 10)
          : enteredCompleted ? ctDay(enteredCompleted)
            : stage === 'Amount settled' && enteredSettled ? ctDay(enteredSettled) : null;
        const completedSrc = d.Completion_Date ? 'Completion Date in Zoho' : enteredCompleted ? 'day it moved to Work completed'
          : completed ? 'day it moved to Amount settled' : null;
        const settled = stage === 'Amount settled' && enteredSettled ? ctDay(enteredSettled) : null;
        let section;
        if (stage === 'Amount settled') {
          /* A deal settled before tracking of the stage began has no date; it is listed rather than silently lost. */
          if (settled && (noon(today) - noon(settled)) / DAY_MS > SETTLED_DAYS) return;
          section = 'settled';
        } else if (stage === 'Work completed') section = 'completed';
        else section = cat;
        const terms = String(d.Commission_Details || '').trim() || null;
        const partner = d.Referred_By_Contact || d.Referred_By_Account || null;
        const contract = isUrl(d.Proposal_URL) ? String(d.Proposal_URL).trim() : null;
        const sign_doc = signDocOf(d);
        const sign_mail = !contract && !sign_doc ? signMailOf(d) : null;
        const gaps = [];
        if (!contract) gaps.push(sign_doc ? 'Signed in Zoho Sign; put a link Accounting can open in Proposal URL'
          : sign_mail ? `Signed in ${sign_mail.svc} as ${sign_mail.name}${sign_mail.on ? ' on ' + sign_mail.on : ''}: save the signed copy from the completion email to the client’s Drive folder and put its link in Proposal URL`
          : 'No signed contract linked in Proposal URL');
        if (sign_doc && sign_doc.by === 'customer') gaps.push('Link the signed Zoho Sign document to this deal');
        if (!amount) gaps.push('No Amount in Zoho');
        if (both) gaps.push('Both a Delivery and an Ongoing type: split into two deals');
        if (cat === 'untyped') gaps.push('Deal Type is neither Delivery nor Ongoing');
        if (partner && !terms) gaps.push('Referred by ' + partner + ', but no commission terms');
        if (terms && !partner) gaps.push('Commission terms, but no Referred By recorded');
        out.push({
          id, deal: d.Deal_Name || 'Deal', account, account_id: d.Account_Name_id ? String(d.Account_Name_id) : null,
          contact: d.Contact_Name || null, type: type || 'No Deal Type', category: cat, both, stage, section,
          amount, signed: signedOn.has(id) ? ctDay(signedOn.get(id)) : null, completed, completed_src: completedSrc,
          settled, partner, partner_id: d.Referred_By_Contact_id ? String(d.Referred_By_Contact_id) : null,
          partner_module: d.Referred_By_Contact ? 'Contacts' : 'Accounts',
          partner_account_id: d.Referred_By_Account_id ? String(d.Referred_By_Account_id) : null,
          terms, commission: commissionOf(terms, amount), contract, sign_doc, sign_mail, next_step: String(d.Next_Step || '').trim() || null, gaps,
        });
      });
      const order = SECTIONS.map((s) => s.key);
      return out.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section)
        || String(b.signed || '').localeCompare(String(a.signed || ''))
        || String(a.deal).localeCompare(String(b.deal)));
    },
  });

  let host = null;
  let filter = 'all';
  const FILTERS = [['all', 'All'], ...SECTIONS.map((s) => [s.key, s.label]), ['gaps', 'With gaps']];
  const inFilter = (r) => (filter === 'all' ? true : filter === 'gaps' ? r.gaps.length > 0 : r.section === filter);

  const link = (href, text, title) => {
    const a = el('a', null, text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    if (title) a.title = title;
    return a;
  };

  const csv = (rows) => {
    const head = ['Section', 'Project', 'Customer', 'Deal Type', 'Status', 'Amount', 'Signed', 'Completed', 'Settled', 'Referred by', 'Commission terms', 'Commission', 'Contract', 'Zoho Sign document', 'Gaps'];
    const label = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label]));
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(',')].concat(rows.map((r) => [label[r.section], r.deal, r.account, r.type, STATUS[r.stage].label,
      r.amount || '', r.signed, r.completed, r.settled, r.partner, r.terms, r.commission == null ? '' : r.commission, r.contract, r.sign_doc ? r.sign_doc.name + (r.sign_doc.on ? ' (signed ' + r.sign_doc.on + ')' : '') : '', r.gaps.join('; ')].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'accounting-deals-' + todayCT() + '.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const verdict = (rows) => {
    const n = (k) => rows.filter((r) => r.section === k).length;
    const p = el('p', 'cc-acct-verdict');
    const parts = [];
    if (n('ongoing')) parts.push(intF(n('ongoing')) + ' ongoing ' + plural(n('ongoing'), 'deal', 'deals') + ' to bill this month');
    if (n('delivery')) parts.push(intF(n('delivery')) + ' delivery ' + plural(n('delivery'), 'deal', 'deals') + ' to bill on their contract schedule');
    if (n('completed')) parts.push(intF(n('completed')) + ' completed ' + plural(n('completed'), 'deal', 'deals') + ' still to settle');
    if (n('untyped')) parts.push(intF(n('untyped')) + ' signed ' + plural(n('untyped'), 'deal', 'deals') + ' with no billing type');
    if (!parts.length) {
      p.append(el('strong', null, 'Nothing to bill. '), document.createTextNode('No signed client deal is in delivery, ongoing or waiting to settle.'));
      return p;
    }
    p.append(el('strong', null, parts.join(', ') + '. '));
    const gapped = rows.filter((r) => r.gaps.length && r.section !== 'settled').length;
    if (gapped) p.append(document.createTextNode(intF(gapped) + ' of them ' + plural(gapped, 'needs', 'need') + ' something fixed in Zoho first.'));
    return p;
  };

  const table = (rows) => {
    const wrap = el('div', 'cc-acct-wrap');
    const t = el('table', 'cc-acct-table');
    const hr = el('tr');
    ['Project', 'Customer', 'Type', 'Status', 'Amount', 'Signed', 'Completed', 'Referred by', 'Commission', 'Contract', 'Fix in Zoho'].forEach((h) => {
      const c = el('th', null, h);
      c.scope = 'col';
      hr.append(c);
    });
    const thead = el('thead');
    thead.append(hr);
    const tb = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr', r.gaps.length && r.section !== 'settled' ? 'cc-acct-gap' : null);
      const name = el('td');
      name.append(link(ZOHO + 'Potentials/' + r.id, r.deal, 'Open the deal in Zoho CRM'));
      if (r.next_step) name.append(el('div', 'cc-acct-sub', 'Next: ' + r.next_step));
      const cust = el('td');
      if (r.account && r.account_id) cust.append(link(ZOHO + 'Accounts/' + r.account_id, r.account, 'Open the customer in Zoho CRM'));
      else cust.textContent = r.account || 'No account';
      if (r.contact) cust.append(el('div', 'cc-acct-sub', r.contact));
      const type = el('td', null, r.type);
      const st = el('td');
      st.append(el('span', 'cc-pill ' + STATUS[r.stage].cls, STATUS[r.stage].label));
      if (r.section === 'settled' && r.settled) st.append(el('div', 'cc-acct-sub', fmtDate(r.settled)));
      const amt = el('td', 'cc-acct-num', r.amount ? moneyF(r.amount) : 'Enter amount in CRM');
      if (!r.amount) amt.classList.add('cc-acct-missing');
      const signed = el('td', 'cc-acct-date', r.signed ? fmtDate(r.signed) : '');
      const done = el('td', 'cc-acct-date', r.completed ? fmtDate(r.completed) : '');
      if (r.completed_src) done.title = 'From the ' + r.completed_src;
      const by = el('td');
      if (r.partner) {
        const href = r.partner_id ? ZOHO + 'Contacts/' + r.partner_id : r.partner_account_id ? ZOHO + 'Accounts/' + r.partner_account_id : null;
        if (href) by.append(link(href, r.partner, 'Open the referring partner in Zoho CRM')); else by.textContent = r.partner;
      } else by.textContent = 'Direct';
      const comm = el('td');
      if (r.terms) {
        comm.append(el('div', null, r.terms));
        if (r.commission != null) comm.append(el('div', 'cc-acct-sub', moneyF(r.commission) + ' on the Amount'));
        else if (r.amount) comm.append(el('div', 'cc-acct-sub', 'Work out from the contract'));
      } else comm.textContent = r.partner ? 'Not recorded' : 'None';
      const doc = el('td');
      if (r.contract) doc.append(link(r.contract, 'Open contract', 'Open the signed contract or proposal'));
      else doc.append(el('span', 'cc-acct-missing', 'Not linked'));
      if (r.sign_doc) {
        const sd = el('div', 'cc-acct-sub');
        sd.append('Zoho Sign: ', link(ZOHO + 'CustomModule1/' + r.sign_doc.id, r.sign_doc.name, 'Open the signed document in Zoho Sign (team only; needs a Zoho login)'));
        if (r.sign_doc.on) sd.append(', signed ' + fmtDate(r.sign_doc.on));
        if (r.sign_doc.by === 'customer') sd.append(' (on the customer, not linked to this deal)');
        doc.append(sd);
      } else if (r.sign_mail) {
        doc.append(el('div', 'cc-acct-sub', `Likely contract: ${r.sign_mail.name}, signed in ${r.sign_mail.svc}${r.sign_mail.on ? ' ' + fmtDate(r.sign_mail.on) : ''}${r.sign_mail.more ? ` (and ${r.sign_mail.more} more)` : ''}. The signed copy is in the completion email.`));
      }
      const fix = el('td');
      if (r.gaps.length) {
        const ul = el('ul', 'cc-acct-gaps');
        r.gaps.forEach((g) => ul.append(el('li', null, g)));
        fix.append(ul);
      } else fix.textContent = 'Nothing';
      tr.append(name, cust, type, st, amt, signed, done, by, comm, doc, fix);
      tb.append(tr);
    });
    t.append(thead, tb);
    wrap.append(t);
    return wrap;
  };

  const render = () => {
    if (!host) return;
    const res = dash.data('acct_rows');
    if (res.status !== 'ok') {
      host.replaceChildren(el('p', res.status === 'error' ? 'cc-acct-bad' : 'cc-acct-note',
        res.status === 'error' ? 'Deals didn’t load from Zoho, so the accounting view can’t be built. Reload, or check the source in the dashboard menu.' : 'Loading deals from Zoho…'));
      return;
    }
    const rows = res.data;
    if (!FILTERS.some(([k]) => k === filter)) filter = 'all';
    const parts = [verdict(rows)];

    const chips = el('div', 'cc-acct-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Show deals');
    FILTERS.forEach(([k, label]) => {
      const count = k === 'all' ? rows.length : k === 'gaps' ? rows.filter((r) => r.gaps.length).length : rows.filter((r) => r.section === k).length;
      if (!count && k !== 'all' && k !== filter) return;
      const b = el('button', 'cc-chip', label + ' ' + intF(count));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(filter === k));
      b.addEventListener('click', () => { filter = k; render(); });
      chips.append(b);
    });
    const dl = el('button', 'cc-go cc-acct-csv', 'Download CSV');
    dl.type = 'button';
    dl.addEventListener('click', () => csv(rows.filter(inFilter)));
    const bar = el('div', 'cc-acct-bar');
    bar.append(chips, dl);
    parts.push(bar);

    const shown = rows.filter(inFilter);
    if (!shown.length) parts.push(el('p', 'cc-acct-note', rows.length ? 'No deal in this group.' : 'No signed client deal in Zoho yet.'));
    else {
      SECTIONS.forEach((s) => {
        const list = shown.filter((r) => r.section === s.key);
        if (!list.length) return;
        const block = el('section', 'cc-acct-section');
        const h = el('h4', 'cc-acct-h', s.label + ' · ' + intF(list.length));
        const total = list.reduce((sum, r) => sum + (r.amount || 0), 0);
        const missing = list.filter((r) => !r.amount).length;
        const note = el('p', 'cc-acct-note', s.note + (total ? ' ' + moneyF(total) + ' in Amounts' + (missing ? ', ' + intF(missing) + ' with no Amount, so a floor.' : '.') : ''));
        block.append(h, note, table(list));
        if (s.key === 'settled') {
          const fold = el('details', 'cc-acct-fold');
          fold.append(el('summary', null, s.label + ' · ' + intF(list.length)), note, table(list));
          parts.push(fold);
        } else parts.push(block);
      });
    }

    const how = el('details', 'cc-acct-how');
    how.append(el('summary', null, 'How this list is worked out'));
    const hb = el('div', 'cc-acct-howbody');
    [
      'Every signed client deal in Zoho: stage Closed, Work completed or Amount settled. Partner and platform agreements, and work for our own company, are left out.',
      'Closed means signed and in progress. Fixed Bid and Placement Fee deals are Delivery and bill on the schedule in the contract; SaaS and Time & Material deals are Ongoing and bill every month.',
      'Work completed means the work is delivered but money is still owed in one direction or the other, the customer’s payment or the partner’s commission. Amount settled means both are done; being paid is not settled while delivery or a refund is still owed.',
      'Signed is the day the deal entered Closed in Zoho. Completed is Zoho’s Completion Date, else the day the deal moved to Work completed. A settled deal stays here for ' + SETTLED_DAYS + ' days.',
      'Payment received and commission paid are not recorded in Zoho; the stage is the record. The payment schedule and commission basis are in each contract, linked from the deal’s Proposal URL.',
      'Employee and contractor pay is not part of this view.',
    ].forEach((t) => hb.append(el('p', null, t)));
    how.append(hb);
    parts.push(how);

    host.replaceChildren(...parts);
  };

  /* Where the card lives: its own tab when the page has one, else Deals as before. */
  const homeTab = () => (document.getElementById('acct') ? 'acct' : 'deals');
  const mount = () => {
    const tabId = homeTab();
    const sec = document.getElementById(tabId);
    if (!sec || document.getElementById('accounting')) return false;
    const card = el('article', 'cc-card cc-acct');
    card.id = 'accounting';
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, tabId === 'acct' ? 'Signed client deals to bill and settle' : 'Accounting: signed client deals'));
    head.append(el('p', null, 'What to bill and settle this month, with the signed contract for each deal. Bookmark this view: it opens straight here.'));
    host = el('div', 'cc-acct-body');
    card.append(head, host);
    if (tabId === 'acct') {
      /* under the month-end countdown, and under the finance mail and finished projects when the tab has them (ops.js) */
      const slot = document.getElementById('acct-finished') || document.getElementById('acct-month');
      if (slot) slot.after(card); else sec.append(card);
      /* one line on Deals where the card used to be, for whoever looks for it there */
      const deals = document.getElementById('deals');
      if (deals && !document.getElementById('cc-acct-moved')) {
        const moved = el('p', 'cc-acct-moved');
        moved.id = 'cc-acct-moved';
        const go = el('button', 'cc-md-go', 'Open the Accounting tab');
        go.type = 'button';
        go.dataset.go = 'acct';
        moved.append('The accounting view of signed client deals has moved to its own tab. ', go);
        const anchor = document.getElementById('cc-c90') || document.getElementById('dl-kpis');
        if (anchor) anchor.after(moved); else deals.prepend(moved);
        const sync = () => { moved.hidden = typeof window.CC_TAB_OK === 'function' && !window.CC_TAB_OK('acct'); };
        sync();
        document.addEventListener('cc-signin', () => setTimeout(sync, 0));
        document.addEventListener('cc-perms', sync);
      }
    } else {
      const anchor = document.getElementById('cc-c90') || document.getElementById('dl-kpis');
      if (anchor) anchor.after(card); else sec.prepend(card);
    }
    return true;
  };

  /* #accounting opens the card's tab on this card; the page's own hash handling runs before this card exists. */
  const jump = () => {
    if (location.hash !== '#accounting') return;
    const tab = document.getElementById('tab-' + homeTab());
    if (tab && !tab.hidden && tab.getAttribute('aria-selected') !== 'true') {
      tab.click();
      /* The tab click writes its own address; keep the bookmarkable one. replaceState fires no hashchange. */
      history.replaceState(null, '', '#accounting');
    }
    const card = document.getElementById('accounting');
    if (card && !card.closest('.cc-page[hidden]')) requestAnimationFrame(() => card.scrollIntoView({ block: 'start' }));
  };

  window.CC_ACCT = { render };
  const start = () => {
    if (!mount()) return;
    dash.onData(render, homeTab());
    jump();
    window.addEventListener('hashchange', jump);
    /* a remembered device signs in after this file has run: the tab may only now be allowed */
    document.addEventListener('cc-signin', () => setTimeout(jump, 0));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
