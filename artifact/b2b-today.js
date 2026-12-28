/* B2B Today: the referral-partner operating view. Private Claude Dashboard only (named contacts); never deployed to
   the public site. Loaded after the page script; uses the page's CC_RULES and CC_IND. */
/* Sortable tables everywhere (CC_SORT; Hemang, Oct 29, 2026). This file loads on the private dashboard and the public
   site alike, so the helper lives here and serves every tab: any table with a header row gets a sort button in each
   named column header, unless it already sorts itself (a th with aria-sort) or carries data-nosort. Values sort as
   Priority (P1, Priority 3), numbers (commas, %, $, "3 / 4" by the first number), dates (Oct 21, Oct 21, 2026,
   2026-10-21) or text; blanks such as —, Never, None, Not set and Empty always go last. A detail row opened under a
   row (tr.cc-days-row) moves with its row. Sorting only reorders what is shown; it changes nothing in Zoho. */
(() => {
  if (window.CC_SORT) return;
  const BLANK = /^(—|-|–|never|none( found.*)?|not set|empty|n\/a|no company|unknown|not assigned)?$/i;
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
  const year = new Date().getFullYear();
  const keyOf = (raw) => {
    const t = String(raw || '').replace(/\s+/g, ' ').trim().replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? /i, '');
    if (BLANK.test(t)) return null;
    let m = t.match(/^(?:P|Priority )(\d+)\b/i);
    if (m) return { n: Number(m[1]) };
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return { n: Date.UTC(+m[1], +m[2] - 1, +m[3]) };
    m = t.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]* (\d{4})\b/i);
    if (m) return { n: Date.UTC(+m[2], MONTHS[m[1].toLowerCase()], 1) };
    m = t.match(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]* (\d{1,2})(?:, (\d{4}))?/i);
    if (m) {
      let v = Date.UTC(m[3] ? +m[3] : year, MONTHS[m[1].toLowerCase()], +m[2]);
      if (!m[3] && v > Date.now() + 60 * 864e5) v = Date.UTC(year - 1, MONTHS[m[1].toLowerCase()], +m[2]);
      return { n: v };
    }
    m = t.match(/^([−+-]?)[$]?(\d[\d,]*(?:\.\d+)?)%?/);
    if (m) { const v = Number(m[2].replace(/,/g, '')) * (m[1] === '-' || m[1] === '−' ? -1 : 1); if (Number.isFinite(v)) return { n: v }; }
    return { s: t.toLowerCase() };
  };
  const cmp = (a, b) => {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (a.n != null && b.n != null) return a.n - b.n;
    if (a.n != null) return -1;
    if (b.n != null) return 1;
    return a.s.localeCompare(b.s, 'en', { numeric: true });
  };
  const sortBy = (table, th, col) => {
    const tb = table.tBodies[0];
    if (!tb) return;
    const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
    const groups = [];
    [...tb.rows].forEach((tr) => { if (tr.classList.contains('cc-days-row') && groups.length) groups[groups.length - 1].rows.push(tr); else groups.push({ rows: [tr] }); });
    groups.forEach((g, i) => { const cell = g.rows[0].cells[col]; g.k = keyOf(cell ? cell.innerText : ''); g.i = i; });
    groups.sort((a, b) => { const c = cmp(a.k, b.k); if (a.k == null || b.k == null) return c || a.i - b.i; return c * dir || a.i - b.i; });
    const frag = document.createDocumentFragment();
    groups.forEach((g) => g.rows.forEach((r) => frag.append(r)));
    tb.append(frag);
    table.querySelectorAll('thead th[data-cc-sort]').forEach((h) => h.setAttribute('aria-sort', h === th ? (dir === 1 ? 'ascending' : 'descending') : 'none'));
  };
  const wire = (table) => {
    if (table.dataset.ccSorted || table.hasAttribute('data-nosort') || !table.tHead || !table.tBodies[0]) return;
    const hr = table.tHead.rows[table.tHead.rows.length - 1];
    if (!hr || hr.querySelector('th[aria-sort]')) return;
    table.dataset.ccSorted = '1';
    [...hr.cells].forEach((th, col) => {
      const label = th.textContent.trim();
      /* A header that holds its own control is left alone: wiring it would read every option as the label and then
         replace the control with a sort button, which is what happened to the drill's Stage filter (Hemang, Nov 10,
         2026). select and textarea were missing from this guard. */
      if (!label || label === '#' || label === 'Done' || th.querySelector('button, a, input, select, textarea')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cc-colsort';
      b.textContent = label;
      b.title = `Sort by ${label}`;
      th.replaceChildren(b);
      th.dataset.ccSort = '1';
      th.setAttribute('aria-sort', 'none');
      b.addEventListener('click', (e) => { e.stopPropagation(); sortBy(table, th, col); });
    });
  };
  const scan = (root) => { if (root.nodeType !== 1) return; if (root.tagName === 'TABLE') wire(root); else root.querySelectorAll('table').forEach(wire); };
  const start = () => {
    scan(document.body);
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
    const css = document.createElement('style');
    css.textContent = '.cc-colsort{font:inherit;font-weight:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:inherit;display:inline-flex;gap:4px;align-items:baseline}'
      + '.cc-colsort:hover{text-decoration:underline;text-underline-offset:3px}.cc-colsort:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:2px}'
      + 'th[aria-sort="none"] .cc-colsort::after{content:"↕";opacity:.35;font-size:.85em}th[aria-sort="ascending"] .cc-colsort::after{content:"↑"}th[aria-sort="descending"] .cc-colsort::after{content:"↓"}';
    document.head.append(css);
  };
  window.CC_SORT = { keyOf, wire };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

(() => {
  const R = CC_RULES;
  const IND = CC_IND;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const MONDAY = 10;
  const STALE_DAYS = 14;
  const SR = { Closed: 6, Proposals: 5, Discovery: 4, Identify: 3, Hold: 2, 'Closed Lost': 1, 'Closed Lost to Competition': 1 };
  const OPEN = ['Identify', 'Discovery', 'Proposals'];
  const TASK_STALE = 45;
  const CLOSE_ORDER = 7;
  const ctD = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const TASK_OWNER = /^\s*(mack|shruti|harsh|hemang|pulkit)\b/i;
  /* a day as people write it: Oct 14, with the year when it is not this one */
  const plainDay = (d) => (/^\d{4}-\d\d-\d\d$/.test(String(d)) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(String(d).slice(0, 4) === String(new Date().getUTCFullYear()) ? {} : { year: 'numeric' }) }) : String(d));
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T00:00:00Z');
  const tier = (t) => {
    const s = String(t || '').toLowerCase();
    if (!s.trim()) return 'No title';
    if (/\b(assistant|associate|intern|coordinator|executive assistant)\b/.test(s)) return 'Other title';
    if (/vice president|\bs?vp\b|\bevp\b/.test(s)) return 'Senior leader';
    if (/\b(co-?founder|founder|owner|ceo|chief executive|president|principal|managing partner|managing director)\b/.test(s)) return 'Founder, owner or CEO';
    if (/\b(director|head|chief|cto|cfo|coo|cio|cmo|partner)\b/.test(s)) return 'Senior leader';
    return 'Other title';
  };

  /* The people, before meetings are counted. `met` here is Zoho's own counter (Total Meetings Created); b2b_people
     below replaces it with the page's meeting rule. mtg_people reads this calc, never b2b_people, so the two do not
     depend on each other in a circle. */
  dash.calc('b2b_base', {
    title: 'B2B prospects, one row each, before meetings are counted',
    description: 'Every B2B campaign contact plus founder-network contacts tagged B2B (the campaign counts on the Overview leave those out), with role, company, LinkedIn status (Zoho, or Mack’s export where Zoho has not recorded it), Zoho’s own meeting counter, partnership deal, the client deals that name them as referrer (a lost one does not count as an introduction), signed agreement, client introductions and open tasks.',
    inputs: ['wi_b2b_people', 'wi_introducers', 'deals_tagged', 'referral_links', 'tasks_tagged', 'agreements', 'li_sync', 'wi_mack'],
    fn: (wi_b2b_people, wi_introducers, deals_tagged, referral_links, tasks_tagged, agreements, li_sync, wi_mack) => {
      const on = new Map();
      [...li_sync, ...wi_mack].forEach((m) => { if (m && m.Zoho_Id && m.Connected_On && !on.has(String(m.Zoho_Id))) on.set(String(m.Zoho_Id), String(m.Connected_On).slice(0, 10)); });
      const dnc = new Set(wi_introducers.filter((r) => r.DO_NOT_CONTACT).map((r) => String(r.id)));
      const base = wi_b2b_people.map((r) => ({ r, source: 'Source not recorded' }));
      const seen = new Set(base.map((x) => String(x.r.id)));
      wi_introducers.forEach((r) => {
        const id = String(r.id);
        if (seen.has(id) || !R.isFN(r.Relationship_Type) || !R.hasTag(r.Tag, R.tags.rp) || R.excluded(r.Priority)) return;
        seen.add(id);
        base.push({ r, source: 'Founder network' });
      });
      const byContact = (list) => { const m = new Map(); list.forEach((x) => { if (!x.k) return; const k = String(x.k); if (!m.has(k)) m.set(k, []); m.get(k).push(x.v); }); return m; };
      const partner = byContact(deals_tagged.filter((d) => d.kind === 'Partnership').map((d) => ({ k: d.contact_id, v: d })));
      const client = byContact(deals_tagged.filter((d) => d.kind === 'Client').map((d) => ({ k: d.contact_id, v: d })));
      const tasks = byContact(tasks_tagged.map((t) => ({ k: t.contact_id, v: t })));
      /* The client deals each partner is named on as referrer. A lost one is not an introduction that counts (Hemang,
         Dec 17, 2026; on the Dec 16 Sales Engine call a partner whose one referred deal was lost showed as having
         introduced a client). The deals themselves are kept, so the list can show them. */
      const REF_LOST = new Set(['Closed Lost', 'Closed Lost to Competition']);
      const refByContact = new Map();
      const refByAccount = new Map();
      const refPut = (m, k, l) => { const key = String(k); if (!m.has(key)) m.set(key, []); m.get(key).push({ id: l.id ? String(l.id) : null, deal: l.Deal_Name || 'Client deal', stage: l.Stage || null, account: l.Account_Name || null, lost: REF_LOST.has(String(l.Stage || '')) }); };
      referral_links.forEach((l) => {
        if (l.Referred_By_Contact_id) refPut(refByContact, l.Referred_By_Contact_id, l);
        else if (l.Referred_By_Account_id) refPut(refByAccount, l.Referred_By_Account_id, l);
      });
      const signedSign = new Set(agreements.filter((a) => a.kind === 'Referral agreement' && a.state === 'Signed' && a.contact_id).map((a) => String(a.contact_id)));
      const t0 = dayMs(todayCT());
      return base.map(({ r, source }) => {
        const id = String(r.id);
        const refDeals = [...(refByContact.get(id) || []), ...(r.Account_Name_id ? refByAccount.get(String(r.Account_Name_id)) || [] : [])];
        const pd = (partner.get(id) || []).slice().sort((a, b) => (SR[b.stage] || 0) - (SR[a.stage] || 0));
        const best = pd[0] || null;
        const open = tasks.get(id) || [];
        const overdue = open.filter((t) => t.overdue);
        const industry = r['Account_Name.Industries'] || r.Industry || null;
        const zli = r.LI_Connect || null;
        const liOn = on.get(id) || null;
        return {
          id, name: r.Full_Name || '—', title: r.Title || null, tier: tier(r.Title), account: r.Account_Name || null, account_id: r.Account_Name_id || null,
          industry, fit: IND.classify(industry).fit, priority: r.Priority ? String(r.Priority) : null, source,
          li: zli, li_on: liOn, connected: zli === 'Connected' || Boolean(liOn), li_only: zli !== 'Connected' && Boolean(liOn),
          mack_old: Boolean(liOn && liOn < '2026-01-01'), met: Number(r.Total_Meetings_Created || 0),
          deal_stage: best ? best.stage : null, deal_id: best ? best.id : null, deal_name: best ? best.deal : null,
          deal_age: best && best.updated ? Math.round((t0 - dayMs(best.updated)) / 864e5) : null,
          signed: (best && best.stage === 'Closed') || signedSign.has(id),
          intros: refDeals.filter((d) => !d.lost).length, intro_deals: refDeals,
          client_only: !pd.length && (client.get(id) || []).length > 0,
          tasks: open.length, overdue: overdue.length, oldest: overdue.reduce((m, t) => Math.max(m, t.days_overdue || 0), 0),
          dnc: dnc.has(id), complete: Boolean(r.Account_Name && r.Title),
        };
      });
    },
  });

  /* One meeting rule everywhere on this tab (Hemang, Dec 17, 2026). Until then `met` was Zoho's Total Meetings
     Created, which counts every Zoho meeting ever linked to the person and nothing a team calendar or a recording
     saw, so the funnel read 56 met while the meeting cards counted 64 (Shruti, Dec 17: "we have met a lot of people
     but they are not reflecting in this one"). `met` is now the days a meeting was held by the page's own rule
     (mtg_people.n), for every reader of this calc: the funnel, the segment table, the queue, the email and LinkedIn
     cards. `met_zoho` keeps Zoho's counter for the two places that mean it. When the meeting lists did not load,
     Zoho's counter stands in and `met_src` says so. */
  dash.calc('b2b_people', {
    title: 'B2B prospects, one row each',
    description: 'Every B2B campaign contact plus founder-network contacts tagged B2B (the campaign counts on the Overview leave those out), with role, company, LinkedIn status (Zoho, or Mack’s export where Zoho has not recorded it), meetings held (met: the days a meeting was held by the same rule as the meeting cards: a team-calendar entry that was not cancelled and has passed, a recording of 5+ minutes, or Zoho Meeting Status Completed; met_zoho: Zoho’s own counter), partnership deal, the client deals that name them as referrer (a lost one does not count as an introduction), signed agreement, client introductions and open tasks.',
    inputs: ['b2b_base'],
    fn: (b2b_base) => {
      const m = dash.data('mtg_people');
      const held = m && m.status === 'ok' ? new Map(m.data.map((r) => [String(r.id), Number(r.n || 0)])) : null;
      return b2b_base.map((p) => ({ ...p, met_zoho: p.met, met: held && held.has(String(p.id)) ? held.get(String(p.id)) : p.met, met_src: held && held.has(String(p.id)) ? 'rule' : 'zoho' }));
    },
  });

  dash.calc('b2b_funnel', {
    title: 'B2B partner funnel',
    description: 'Prospects at each step from campaign contact to a partner who has introduced a client. Steps are counted separately, so a person can show at a later step without a logged earlier one (for example, a signed partner with no meeting recorded). Met at least once is anyone with a meeting held by the same rule as the meeting cards (a team-calendar entry that was not cancelled and has passed, a recording of 5+ minutes, or Zoho Meeting Status Completed), not Zoho’s own meeting counter.',
    inputs: ['b2b_people'],
    fn: (b2b_people) => {
      const n = (keep) => b2b_people.filter(keep).length;
      return [
        { key: 'all', label: 'B2B prospects', value: b2b_people.length },
        { key: 'connected', label: 'Connected on LinkedIn', value: n((p) => p.connected) },
        { key: 'met', label: 'Met at least once', value: n((p) => p.met > 0) },
        { key: 'deal', label: 'In a partnership deal', value: n((p) => p.deal_stage && SR[p.deal_stage] > 1) },
        { key: 'agreement', label: 'Agreement sent or signed', value: n((p) => p.signed || p.deal_stage === 'Proposals') },
        { key: 'signed', label: 'Signed partner', value: n((p) => p.signed) },
        { key: 'introduced', label: 'Introduced a client', value: n((p) => p.intros > 0) },
      ];
    },
  });

  dash.calc('b2b_segments', {
    title: 'Where meetings and signings come from',
    description: 'For each kind of prospect: how many, how many are connected, have met us and have signed. Describes the past; small groups prove nothing on their own.',
    inputs: ['b2b_people'],
    fn: (b2b_people) => {
      const dims = [
        ['Priority', (p) => (p.priority === '1' ? 'P1' : p.priority === '3' ? 'P3' : p.priority === '5' ? 'P5' : 'Other or not set')],
        ['Source', (p) => p.source],
        ['Role', (p) => p.tier],
        ['Company on record', (p) => (p.account ? 'Yes' : 'No')],
        ['Partner-type industry', (p) => (p.fit === 'partner' ? 'Consulting or IT firm' : p.fit === 'unknown' ? 'Industry not set' : 'Other industry')],
        ['Connected with Mack before 2026', (p) => (p.mack_old ? 'Yes' : 'No')],
      ];
      const out = [];
      dims.forEach(([dim, f]) => {
        const g = new Map();
        b2b_people.forEach((p) => { const k = f(p); if (!g.has(k)) g.set(k, []); g.get(k).push(p); });
        [...g.entries()].forEach(([seg, list]) => out.push({ key: dim + '|' + seg, dim, seg, n: list.length, connected: list.filter((p) => p.connected).length, met: list.filter((p) => p.met > 0).length, signed: list.filter((p) => p.signed).length }));
      });
      return out;
    },
  });

  dash.calc('b2b_actions', {
    title: 'B2B work queue',
    description: 'Today’s B2B work in the proposed order: overdue replies, other overdue follow-ups, agreements awaiting signature, meeting asks for Priority 1 prospects (a two-way conversation, connected, never met), first-introduction asks for signed partners, and partnership deals untouched for 14 days or more.',
    inputs: ['b2b_people', 'tasks_tagged', 'agreements'],
    fn: (b2b_people, tasks_tagged, agreements) => {
      const ppl = new Map(b2b_people.map((p) => [p.id, p]));
      const rows = [];
      const add = (r) => rows.push({ key: r.type + '|' + r.id + '|' + rows.length, ...r });
      tasks_tagged.filter((t) => t.contact_id && ppl.has(String(t.contact_id)) && (t.overdue || t.due === todayCT())).forEach((t) => {
        const p = ppl.get(String(t.contact_id));
        const s = t.subject || '';
        const reply = /respon|repl|message|get back|answer/i.test(s);
        const agree = /agreement|mnda|sign|contract|\bpp\b/i.test(s);
        const who = TASK_OWNER.exec(s);
        const base = { id: p.id, name: p.name, account: p.account, task_id: t.id, task_created: t.created ? ctD(t.created) : null, task_kind: reply ? 'reply' : agree ? 'agreement' : 'follow-up',
          owner_hint: who ? who[1][0].toUpperCase() + who[1].slice(1).toLowerCase() : null,
          why: p.signed ? 'Signed partner' : p.met ? `Met ${p.met === 1 ? 'once' : p.met + ' times'}` : p.priority ? `P${p.priority}` : 'Campaign contact', late: t.days_overdue || 0 };
        if (p.dnc) {
          add({ ...base, order: CLOSE_ORDER, type: 'Close in Zoho', sop: 8, action: `Close “${s}”`, why_now: 'Marked Do Not Contact in Zoho, but this task is still open', done: 'The task is closed', record: 'Close the task; cancel any others for them' });
          return;
        }
        if (t.days_overdue > TASK_STALE) {
          add({ ...base, order: CLOSE_ORDER, type: 'Close in Zoho', sop: 3, action: `Re-date or close “${s}”`, why_now: `Due ${plainDay(t.due)}, ${t.days_overdue} days late: too old to be today’s work. Close it if it’s done or no longer needed; otherwise give it a new due date.`, stale: true, done: 'Closed, or re-dated with the real next step', record: 'Task status and due date' });
          return;
        }
        add({ ...base, order: reply ? 1 : agree ? 3 : 2, type: reply ? 'Reply' : agree ? 'Agreement' : 'Follow-up', sop: reply ? 3 : agree ? 5 : 3,
          action: s, why_now: t.days_overdue ? `Task due ${plainDay(t.due)}, ${t.days_overdue} ${t.days_overdue === 1 ? 'day' : 'days'} late` : 'Task due today',
          done: reply ? 'Your reply is sent' : agree ? 'The agreement step is done' : 'The follow-up is sent', record: 'Close the task; set the next one with a due date' });
      });
      agreements.filter((a) => a.kind === 'Referral agreement' && (a.state === 'Out for signature' || /^Expired/.test(a.state)) && a.contact_id && ppl.has(String(a.contact_id))).forEach((a) => {
        const p = ppl.get(String(a.contact_id));
        if (p.dnc || p.signed || (p.deal_stage && /^Closed Lost/.test(p.deal_stage))) return;
        add({ order: 3, type: 'Agreement', sop: 5, id: p.id, name: p.name, account: p.account, action: a.state === 'Out for signature' ? 'Chase the signature' : 'Re-send the agreement',
          why: 'Agreement in Zoho Sign', why_now: (a.state === 'Out for signature' ? (a.days_left != null ? `Deadline in ${a.days_left} days` : 'Out for signature') : 'Expired, not re-sent') + (p.deal_stage === 'Hold' ? '; the partnership deal is on Hold, so check it’s still wanted' : ''), late: a.days_left != null && a.days_left < 0 ? -a.days_left : 0,
          done: 'Signed, or a new copy sent', record: 'Partnership deal stage and next step' });
      });
      b2b_people.filter((p) => p.priority === '1' && p.connected && !p.met && !p.tasks && !p.signed && !p.dnc).forEach((p) => {
        add({ order: 4, type: 'Meeting ask', sop: 4, id: p.id, name: p.name, account: p.account, action: 'Ask for a first meeting', why: `P1, connected${p.li_only ? ' (Mack’s LinkedIn; Zoho not updated)' : ''}`,
          why_now: 'Two-way conversation, never met, nothing scheduled', late: 0, done: 'Booking link sent', record: 'Log the ask; a check-in task on the approved cadence' });
      });
      b2b_people.filter((p) => p.signed && !p.intros).forEach((p) => {
        add({ order: 5, type: 'First introduction', sop: 6, id: p.id, name: p.name, account: p.account, action: 'Ask for the first introduction', why: 'Signed partner',
          why_now: 'No client introduction recorded yet', late: 0, done: 'You asked, with one client problem they can spot', record: 'A task for the follow-up; Referred By on any deal that comes' });
      });
      b2b_people.filter((p) => OPEN.includes(p.deal_stage) && p.deal_age != null && p.deal_age >= STALE_DAYS && !p.tasks).forEach((p) => {
        add({ order: 6, type: 'Revive deal', sop: 5, id: p.id, name: p.name, account: p.account, action: `Move the ${p.deal_stage} deal forward`, why: `Partnership deal in ${p.deal_stage}`,
          why_now: `Not updated for ${p.deal_age} days`, late: p.deal_age, done: 'Next step agreed, or the deal closed', record: 'Deal stage and next step' });
      });
      return rows.sort((a, b) => a.order - b.order || b.late - a.late || String(a.name).localeCompare(String(b.name)));
    },
  });

  dash.calc('b2b_monday', {
    title: 'Monday selection candidates',
    description: 'P5 prospects not yet met, with no open task, not marked Do Not Contact and not client prospects, ordered by how much partner evidence their record shows (proposed order, awaiting approval): founder, owner or CEO role; consulting or IT firm; company on record; connected on LinkedIn; connected with Mack before 2026.',
    inputs: ['b2b_people'],
    fn: (b2b_people) => b2b_people
      .filter((p) => p.priority === '5' && !p.met && !p.tasks && !p.dnc && !p.client_only && p.source !== 'Founder network')
      .map((p) => {
        const ev = [];
        if (p.tier === 'Founder, owner or CEO') ev.push('Founder, owner or CEO');
        if (p.fit === 'partner') ev.push('Consulting or IT firm');
        if (p.account) ev.push('Company on record');
        if (p.connected) ev.push(p.li_only ? 'Connected (Mack’s LinkedIn)' : 'Connected');
        if (p.mack_old) ev.push('Known to Mack before 2026');
        return { ...p, evidence: ev, strength: ev.length };
      })
      .sort((a, b) => b.strength - a.strength || String(a.name).localeCompare(String(b.name))),
  });

  const P3Q_STEPS = [
    ['Untouched', 'Send a connection request', '2'],
    ['Connected', 'Start a conversation', '3'],
    ['Met', 'Move to Priority 1 if it’s two-way', '3'],
    ['Requested', 'Wait for them to accept', null],
    ['Email Required', 'Blocked: LinkedIn needs their email', null],
    ['Do not contact', 'Don’t contact', null],
  ];
  dash.calc('b2b_p3_queue', {
    title: 'Priority 3 queue',
    description: 'Every B2B prospect at Priority 3, grouped by what to do next from Zoho’s LI Connect: untouched (empty, send a request), connected and never met (start a conversation), connected and met (move to Priority 1 if two-way), requested (waiting), Email Required (blocked), and Do Not Contact last. Within a group, by the partner evidence on the record.',
    inputs: ['b2b_people'],
    fn: (b2b_people) => b2b_people
      .filter((p) => p.priority === '3')
      .map((p) => {
        const li = p.li == null || p.li === '' || p.li === '-None-' ? null : String(p.li);
        const status = p.dnc ? 'Do not contact' : li == null ? 'Untouched' : li === 'Connected' ? (p.met ? 'Met' : 'Connected') : li === 'Requested' ? 'Requested' : li === 'Email Required' ? 'Email Required' : 'Untouched';
        const ev = [];
        if (p.tier === 'Founder, owner or CEO') ev.push('Founder, owner or CEO');
        if (p.fit === 'partner') ev.push('Consulting or IT firm');
        if (p.account) ev.push('Company on record');
        if (p.mack_old) ev.push('Known to Mack before 2026');
        if (p.met) ev.push(`Met ${p.met === 1 ? 'once' : p.met + ' times'}`);
        const step = P3Q_STEPS.findIndex((x) => x[0] === status);
        return { id: p.id, name: p.name, title: p.title, account: p.account, li, status, order: step, next: P3Q_STEPS[step][1], sop: P3Q_STEPS[step][2], evidence: ev, strength: ev.length };
      })
      .sort((a, b) => a.order - b.order || b.strength - a.strength || String(a.name).localeCompare(String(b.name))),
  });

  dash.calc('b2b_weeks', {
    title: 'B2B meetings by week',
    description: 'Meetings held with B2B prospects in each of the last 12 weeks (Monday start, Central time), one per prospect per day, by the same rule as every other meeting count (mtg_people).',
    inputs: ['mtg_people'],
    fn: (mtg_people) => {
      const monday = (s) => { const d = new Date(String(s).slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
      const now = monday(todayCT());
      const weeks = Array.from({ length: 12 }, (_, i) => { const d = new Date(now + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 7 * (11 - i)); return d.toISOString().slice(0, 10); });
      const by = new Map(weeks.map((w) => [w, []]));
      mtg_people.forEach((p) => p.sources.forEach((x) => { const w = by.get(monday(x.day)); if (w) w.push({ id: p.id, name: p.name, account: p.account, account_id: p.account_id, assigned: p.assigned, day: x.day, seen: [x.zoho && 'Zoho', x.outlook && 'team calendar', x.fireflies && 'recording'].filter(Boolean).join(', ') }); }));
      return weeks.map((w) => ({ week: w, meetings: by.get(w).length, list: by.get(w) }));
    },
  });

  /* Email (dataset b2b_mail: one row per B2B contact with an address in Zoho; dates and counts only, from the
     info@ and hemang@ mailboxes, matched by address; b2b_mail_weeks: messages per week). Private dashboard only. */
  const MAIL_RECENT = 30;
  const MAIL_QUIET = 14;
  const MAIL_STATUS = ['They wrote last', 'Gone quiet', 'No reply yet', 'Talking', 'Bounced', 'Never emailed', 'No address'];
  dash.calc('b2b_mail_people', {
    title: 'B2B prospects by email status',
    description: 'Each B2B prospect with their email history from the team’s mailboxes (info@, hemang@, mack@, shruti@), matched to Zoho by email address: last email from them (automatic replies and meeting responses left out), last email from us, and counts. Status: they wrote last; gone quiet (they have written before, our last email was 14 or more days ago); no reply yet (we emailed, they never wrote); talking; bounced (our email to the address in Zoho came back undelivered and nothing has arrived from it since); never emailed; no address in Zoho. Mail sent from other mailboxes is not included.',
    inputs: ['b2b_people', 'b2b_mail'],
    fn: (b2b_people, b2b_mail) => {
      const m = new Map(b2b_mail.map((r) => [String(r.Zoho_Id), r]));
      const now = Date.now();
      const ago = (iso) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 864e5)) : null);
      return b2b_people.map((p) => {
        const r = m.get(p.id);
        const o = { id: p.id, name: p.name, account: p.account, account_id: p.account_id, priority: p.priority, met: p.met, signed: p.signed, dnc: p.dnc, tasks: p.tasks };
        if (!r) return { ...o, status: 'No address', n_in: 0, n_out: 0, last_in: null, last_out: null, last_out_by: null, in_days: null, out_days: null };
        const nIn = Number(r.n_in || 0);
        const nOut = Number(r.n_out || 0);
        const li = r.last_in || null;
        const lo = r.last_out || null;
        const inD = ago(li);
        const outD = ago(lo);
        let status = 'Talking';
        if (r.bounced) status = 'Bounced';
        else if (!nIn && !nOut) status = 'Never emailed';
        else if (li && (!lo || Date.parse(li) > Date.parse(lo))) status = 'They wrote last';
        else if (!nIn) status = 'No reply yet';
        else if (outD != null && outD >= MAIL_QUIET) status = 'Gone quiet';
        return { ...o, status, n_in: nIn, n_out: nOut, last_in: li, last_out: lo, last_out_by: r.last_out_by || null, in_days: inD, out_days: outD };
      });
    },
  });

  dash.calc('b2b_queue', {
    title: 'B2B work queue with email',
    description: 'The B2B work queue checked against email and meetings. A reply or follow-up task becomes “Close in Zoho” when we emailed the person after the task was created; other tasks note any email since. A meeting ask is dropped when a meeting is already scheduled. A stale deal with email in the last 14 days asks for the deal to be updated rather than revived. Plus one Reply item for each prospect whose email is the latest in the thread and arrived in the last 30 days, unless a reply or follow-up for them is already queued or they are marked Do Not Contact.',
    inputs: ['b2b_actions', 'b2b_mail_people', 'mtg_people'],
    fn: (b2b_actions0, b2b_mail_people, mtg_people) => {
      const mail = new Map(b2b_mail_people.map((m) => [m.id, m]));
      const nextMtg = new Map(mtg_people.filter((m) => m.next).map((m) => [m.id, m.next]));
      const day = (iso) => (iso ? ctD(iso) : null);
      const b2b_actions = b2b_actions0.flatMap((a) => {
        const m = mail.get(a.id) || {};
        const outDay = day(m.last_out);
        const inDay = day(m.last_in);
        if (a.task_id && !a.stale && a.type !== 'Close in Zoho' && a.task_created && outDay && outDay >= a.task_created) {
          if (a.task_kind === 'reply' || a.task_kind === 'follow-up') {
            return [{ ...a, order: CLOSE_ORDER, type: 'Close in Zoho', sop: 3, action: `Close “${a.action}” if it’s done`, probably_done: true,
              why_now: `We emailed them on ${plainDay(outDay)}${m.last_out_by ? ' (' + m.last_out_by + '@)' : ''}, after this task was created on ${plainDay(a.task_created)}${inDay && inDay > outDay ? `; they wrote again on ${plainDay(inDay)}` : ''}`,
              done: 'The task is closed, or re-dated if something is still owed', record: 'Task status; a new task if a next step is owed' }];
          }
          return [{ ...a, why_now: `${a.why_now}; we emailed them on ${plainDay(outDay)} since the task was created` }];
        }
        if (a.type === 'Meeting ask' && nextMtg.has(a.id)) return [];
        if (a.type === 'Revive deal') {
          const recent = [outDay, inDay].filter(Boolean).sort().pop();
          if (recent && (Date.parse(todayCT()) - Date.parse(recent)) / 864e5 <= STALE_DAYS) {
            return [{ ...a, action: `Update the ${a.action.replace(/^Move the | deal forward$/g, '')} deal in Zoho`, why_now: `${a.why_now}, but there was email on ${plainDay(recent)}: record the stage and next step`, done: 'Stage and next step match the conversation' }];
          }
        }
        return [a];
      });
      const has = new Set(b2b_actions.filter((a) => a.type === 'Reply' || a.type === 'Follow-up').map((a) => a.id));
      const add = b2b_mail_people
        .filter((p) => p.status === 'They wrote last' && p.in_days != null && p.in_days <= MAIL_RECENT && !p.dnc && !has.has(p.id))
        .map((p) => ({ key: 'Mail|' + p.id, order: 1, type: 'Reply', sop: 3, id: p.id, name: p.name, account: p.account,
          action: 'Read their last email and answer it, or close the loop',
          why: p.signed ? 'Signed partner' : p.met ? `Met ${p.met === 1 ? 'once' : p.met + ' times'}` : p.priority ? `P${p.priority}` : 'Campaign contact',
          why_now: `They emailed ${p.in_days === 0 ? 'today' : p.in_days === 1 ? 'yesterday' : p.in_days + ' days ago'}; ${p.last_out ? 'our last email was before that' : 'we have not emailed them'}`,
          late: p.in_days, mail: true, in_at: p.last_in, done: 'Your reply is sent, or no reply is needed', record: 'Log the email in Zoho; set the next task with a due date' }));
      return [...b2b_actions, ...add].sort((a, b) => a.order - b.order || b.late - a.late || String(a.name).localeCompare(String(b.name)));
    },
  });

  /* LinkedIn conversations on Mack's account (dataset li_dm, from his LinkedIn data export via scripts/li_export.py; the
     export is a snapshot, so as_of says how current it is). Every prospect with messages carries one reviewed status and a
     short note; requests and connections come from the same export. Message text never leaves the scratch folder. */
  const LI_STATUS = {
    talking: 'Talking', they_wrote: 'They wrote last', said_yes: 'Said yes, not booked', declined: 'Declined', no_reply: 'No reply yet',
    pitching: 'Pitching us', pleasantries: 'Pleasantries only', none: 'Never messaged',
  };
  const LI_REPLY_DAYS = 120;
  const truthy = (v) => v === true || v === 'true';
  dash.calc('b2b_li_people', {
    title: 'B2B prospects by LinkedIn conversation',
    description: 'Each B2B prospect with their LinkedIn history on Mack’s account (matched to Zoho by LinkedIn profile only): messages each way, last message from them and from us, the reviewed status (talking, they wrote last, said yes but not booked, declined, no reply yet, pitching us, pleasantries only, or never messaged), whether a reply is owed, a meeting the messages show, a short note, and what LinkedIn shows about the connection (connected, request pending, or none) against Zoho’s LI Connect.',
    inputs: ['b2b_people', 'li_dm'],
    fn: (b2b_people, li_dm) => {
      const by = new Map(li_dm.map((r) => [String(r.contact_id), r]));
      return b2b_people.map((p) => {
        const r = by.get(p.id) || null;
        const status = r && r.status ? String(r.status) : 'none';
        return {
          id: p.id, name: p.name, account: p.account, account_id: p.account_id, priority: p.priority, dnc: p.dnc, li: p.li,
          msgs: r ? Number(r.msgs || 0) : 0, ours: r ? Number(r.ours || 0) : 0, theirs: r ? Number(r.theirs || 0) : 0,
          last: r ? r.last || null : null, last_in: r ? r.last_in || null : null, last_out: r ? r.last_out || null : null,
          status, label: LI_STATUS[status] || status, reply_needed: Boolean(r && truthy(r.reply_needed)), met_on: r ? r.met_on || null : null,
          note: r ? r.note || null : null, actual: r ? r.actual || 'none' : 'none', invited_at: r ? r.invited_at || null : null,
          connected_on: r ? r.connected_on || null : null, as_of: r ? r.as_of || null : null, in_export: Boolean(r),
        };
      });
    },
  });
  /* What the conversations ask of the team: answer a message, book a meeting they agreed to, and Zoho updates the messages
     show (Priority 1 for a real conversation, 9 for a decline, a check on people selling to us, and meetings to log). A reply
     or meeting ask is dropped once a meeting was held or booked after their last message. */
  dash.calc('b2b_li_queue', {
    title: 'B2B work from LinkedIn conversations',
    description: 'Queue items from Mack’s LinkedIn messages: Reply (their message asks or offers something, unanswered, within 120 days), Meeting ask (they agreed to talk, nothing booked or held since), and Update Zoho (move a real conversation at Priority 3 to Priority 1; a decline at Priority 1, 3 or 5 to 9; review people pitching their own service; log a meeting the messages show that Zoho and the calendars don’t). Do Not Contact and Priority 9 or 11 are left out.',
    inputs: ['b2b_li_people', 'mtg_people'],
    fn: (b2b_li_people, mtg_people) => {
      const mtg = new Map(mtg_people.map((m) => [m.id, m]));
      const out = [];
      const ago = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5));
      b2b_li_people.forEach((p) => {
        if (p.dnc || ['9', '11', '33'].includes(p.priority) || p.status === 'none') return;
        const m = mtg.get(p.id) || { days: [], next: null };
        const inDay = p.last_in ? ctD(p.last_in) : null;
        const metSince = inDay && ((m.days || []).some((d) => d >= inDay) || Boolean(m.next));
        const base = { id: p.id, name: p.name, account: p.account, li: true, note: p.note };
        const dayLong = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
        const why = (lead) => `${lead}${p.note ? ': ' + p.note : ''}`;
        if (p.reply_needed && p.last_in && ago(p.last_in) <= LI_REPLY_DAYS && !metSince && p.status !== 'said_yes') {
          out.push({ ...base, in_at: p.last_in, key: 'LI|' + p.id, order: 1, type: 'Reply', sop: 3, action: 'Answer their LinkedIn message, or close the loop',
            why: p.priority ? `P${p.priority}` : 'Campaign contact', why_now: why(`They wrote on LinkedIn ${ago(p.last_in) === 0 ? 'today' : ago(p.last_in) === 1 ? 'yesterday' : ago(p.last_in) + ' days ago'}`), late: ago(p.last_in),
            done: 'Your reply is sent on LinkedIn', record: 'Note the reply in Zoho; set the next task with a due date' });
        }
        if (p.status === 'said_yes' && !metSince) {
          out.push({ ...base, key: 'LIyes|' + p.id, order: 4, type: 'Meeting ask', sop: 4, action: 'Book the meeting they agreed to',
            why: p.priority ? `P${p.priority}` : 'Campaign contact', why_now: why(`Said yes on LinkedIn${inDay ? ' on ' + new Date(inDay + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(inDay.slice(0, 4) === String(new Date().getUTCFullYear()) ? {} : { year: 'numeric' }) }) : ''}; nothing booked since`), late: p.last_in ? ago(p.last_in) : 0,
            done: 'A meeting is booked', record: 'Log the meeting in Zoho linked to the contact' });
        }
        const fix = (action, whyNow) => out.push({ ...base, key: 'LIfix|' + p.id + '|' + action, order: CLOSE_ORDER, type: 'Update Zoho', sop: 3, action,
          why: p.priority ? `P${p.priority}` : 'No Priority', why_now: whyNow, late: 0, done: 'Zoho matches the conversation', record: action });
        if (p.status === 'talking' && p.priority === '3') fix('Move to Priority 1', why('Two-way conversation on LinkedIn'));
        if (p.status === 'declined' && ['1', '3', '5'].includes(p.priority)) fix('Move to Priority 9', why('Declined on LinkedIn'));
        if (p.status === 'pitching' && ['1', '3'].includes(p.priority)) fix('Check the fit: Priority 9 unless a partner', why('They pitch their own service to Mack'));
        if (p.met_on && p.met_on >= '2026-01-01' && !(m.days || []).includes(p.met_on)) fix(`Log the meeting on ${dayLong(p.met_on)} in Zoho`, why('LinkedIn messages show the meeting; Zoho and the calendars don’t'));
      });
      return out.sort((a, b) => a.order - b.order || b.late - a.late || String(a.name).localeCompare(String(b.name)));
    },
  });
  /* Both LinkedIn sources are hand-made exports, so any count built on one silently stops moving when nobody
     downloads a new one. Module scope because two places need it: the two-way card's evidence flag and the
     connection-target counts below. It used to be declared inside the two-way card alone, which is how the two ended
     up disagreeing on screen — on Nov 23, 2026 the two-way card read "Mack's is 13 days old" (li_dm, as of Nov 10)
     while the target block beside it stated "export of Oct 15" flatly, 39 days old with no flag at all. Same person,
     same tab, 26 days apart, and nothing said which to trust. */
  const LI_STALE_DAYS = 7;

  /* Monthly acquisition scorecard: new partner prospects added to Zoho (dataset b2b_added). */
  const ADD_TARGET = 50;
  const ADD_SOP_URL = 'https://docs.google.com/document/d/1aM7zseZMzA-5N3OUFKW8tzAdXjXRnYSlyRwVfETHa3A/edit?tab=t.0#heading=h.xxylwzgeyofk';
  const ADD_MONTHS = 4;
  const P5_WEAK = 100;
  const P5_STRONG = 350;
  const ctDate = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const liKey = (u) => {
    const m = /linkedin\.com\/in\/([^/?#]+)/i.exec(String(u || ''));
    return m ? decodeURIComponent(m[1]).toLowerCase() : null;
  };
  const nameKey = (r) => String(r.Full_Name || [r.First_Name, r.Last_Name].filter(Boolean).join(' ')).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const workdays = (from, to) => CC_RULES.workdays(from, to); /* weekends and the page's days off left out */

  const coqlRows = ({ answer }) => {
    const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
    if (a.status === 'error' || (a.code && !a.data)) throw new Error(a.message || a.code || 'Zoho CRM refused the query');
    const body = a.data && !Array.isArray(a.data) ? a.data : a;
    const list = Array.isArray(body.data) ? body.data : [];
    const rows = list.map((r) => {
      const o = {};
      for (const [k, v] of Object.entries(r)) {
        if (Array.isArray(v)) o[k] = v.map((x) => (x && typeof x === 'object' ? x.name : x)).filter((x) => x != null && x !== '').join(', ');
        else if (v && typeof v === 'object') { o[k] = v.name ?? null; o[k + '_id'] = v.id ?? null; }
        else o[k] = v;
      }
      return o;
    });
    return { columns: rows.length ? Object.keys(rows[0]) : [], rows, cut: Boolean(body.info && body.info.more_records) };
  };
  dash.loader('b2b_added', { description: 'Zoho’s COQL answer as rows: a lookup becomes its name (and _id), a multi-select becomes text.', fn: coqlRows });
  dash.loader('b2b_meetings', { description: 'Zoho’s COQL answer as rows: the linked contact becomes Who_Id (name) and Who_Id_id.', fn: coqlRows });
  dash.loader('b2b_all', { description: 'Zoho’s COQL answer as rows: a lookup becomes its name (and _id), a multi-select becomes text.', fn: coqlRows });
  dash.loader('rb_deals', { description: 'Zoho’s COQL answer as rows: a lookup becomes its name (and _id), a multi-select becomes text.', fn: coqlRows });

  /* Partner funnel overview: every contact tagged for the campaign, Priority 9 and 11 included, one group each by Priority. */
  const PF_GROUPS = [
    { key: '5', label: 'P5 · Backlog / Future Outreach', short: 'P5 Backlog', side: 'funnel', tone: 1 },
    { key: '3', label: 'P3 · Priority Outreach', short: 'P3 Priority outreach', side: 'funnel', tone: 2 },
    { key: '1', label: 'P1 · Active Partnership Pursuit', short: 'P1 Active pursuit', side: 'funnel', tone: 3 },
    { key: '99', label: 'P99 · Signed Partners / Closed Won', short: 'P99 Signed', side: 'funnel', tone: 4 },
    { key: '9', label: 'P9 · Inactive / Disqualified', short: 'P9 Inactive', side: 'out', tone: 'warn' },
    { key: '11', label: 'P11 · Do Not Contact', short: 'P11 Do not contact', side: 'out', tone: 'bad' },
    { key: '33', label: 'P33 · Signed, partnership ended', short: 'P33 Partnership ended', side: 'out', tone: 'warn' },
    { key: 'none', label: 'No Priority set', short: 'No Priority', side: 'funnel', tone: 'none' },
  ];
  dash.calc('b2b_priority_all', {
    title: 'Campaign contacts by Priority',
    description: 'Every contact tagged “May 2026 - 100 B2B”, Priority 9 and 11 included, one row each with their Priority group (5, 3, 1, 99, 9, 11 or not set), company, LinkedIn status, Assigned and the day Zoho created them.',
    inputs: ['b2b_all'],
    fn: (b2b_all) => [...new Map(b2b_all.map((r) => [String(r.id), r])).values()].map((r) => {
      const pr = r.Priority != null && r.Priority !== '' && r.Priority !== '-None-' ? String(r.Priority) : null;
      return {
        id: String(r.id), name: r.Full_Name || '—', account: r.Account_Name || null, account_id: r.Account_Name_id || null,
        priority: pr, group: pr && PF_GROUPS.some((g) => g.key === pr) ? pr : pr ? 'other:' + pr : 'none',
        li: r.LI_Connect && r.LI_Connect !== '-None-' ? r.LI_Connect : null, assigned: r.Assigned || null, created: r.Created_Time ? ctD(r.Created_Time) : null,
      };
    }),
  });

  dash.calc('b2b_added_rows', {
    title: 'B2B prospects added to Zoho, one row each',
    description: 'Every contact tagged “May 2026 - 100 B2B” (Priority 9 and 11 left out), by the month Zoho created it (Central time). A contact counts toward the monthly target unless it is labeled only Client or repeats an earlier contact (same LinkedIn profile, or same name at the same company). Missing name, company or LinkedIn doesn’t stop it counting; it is listed so the record can be completed.',
    inputs: ['b2b_added'],
    fn: (b2b_added) => {
      const seen = new Map();
      return b2b_added
        .filter((r) => r.Created_Time)
        .slice()
        .sort((a, b) => String(a.Created_Time).localeCompare(String(b.Created_Time)))
        .map((r) => {
          const day = ctDate(r.Created_Time);
          const missing = [];
          if (!r.First_Name || !r.Last_Name) missing.push('full name');
          if (!r.Account_Name) missing.push('company');
          if (!liKey(r.LinkedIn)) missing.push('LinkedIn profile');
          const rel = String(r.Relationship_Type || '');
          const clientOnly = /client/i.test(rel) && !/referral partner|founder network|partner/i.test(rel);
          const keys = [liKey(r.LinkedIn) && 'li:' + liKey(r.LinkedIn), nameKey(r) && r.Account_Name && 'nm:' + nameKey(r) + '|' + String(r.Account_Name).toLowerCase()].filter(Boolean);
          const dupOf = keys.map((k) => seen.get(k)).find(Boolean) || null;
          keys.forEach((k) => { if (!seen.has(k)) seen.set(k, r.Full_Name || 'an earlier contact'); });
          const reason = dupOf ? 'Repeat of ' + dupOf : clientOnly ? 'Labeled Client, not a partner' : null;
          return {
            id: String(r.id), name: r.Full_Name || [r.First_Name, r.Last_Name].filter(Boolean).join(' ') || '—', account: r.Account_Name || null, account_id: r.Account_Name_id || null,
            day, month: day.slice(0, 7), linkedin: liKey(r.LinkedIn) ? r.LinkedIn : null, assigned: r.Assigned || null,
            source: /founder network/i.test(rel) ? 'Founder network' : 'Other sources', counted: !reason, reason,
            missing: missing.length ? 'Missing ' + missing.join(', ') : null,
          };
        });
    },
  });

  dash.calc('b2b_p5_backlog', {
    title: 'Priority 5 backlog',
    description: 'Every contact tagged “May 2026 - 100 B2B” whose current Priority is 5, one row per Zoho contact: the backlog available for future selection. Separate from the monthly target of new partner prospects.',
    inputs: ['b2b_added'],
    fn: (b2b_added) => [...new Map(b2b_added.filter((r) => String(r.Priority) === '5').map((r) => [String(r.id), r])).values()]
      .map((r) => ({ id: String(r.id), name: r.Full_Name || [r.First_Name, r.Last_Name].filter(Boolean).join(' ') || '—', account: r.Account_Name || null, account_id: r.Account_Name_id || null, created: r.Created_Time ? ctDate(r.Created_Time) : null, priority: String(r.Priority) }))
      .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')) || a.name.localeCompare(b.name)),
  });

  dash.calc('b2b_scorecard', {
    title: 'Monthly partner acquisition scorecard',
    description: 'This calendar month (Central time) against the target of 50 qualified B2B partner prospects added to Zoho: counted so far, this week (Monday start), last month, the pace needed over the remaining weekdays, and whether the month is on track (counted so far at least the target’s share of weekdays gone). Months are the last four.',
    inputs: ['b2b_added_rows'],
    fn: (rows) => {
      const today = todayCT();
      const month = today.slice(0, 7);
      const [y, m] = month.split('-').map(Number);
      const first = month + '-01';
      const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
      const t = new Date(today + 'T00:00:00Z');
      const monday = new Date(t); monday.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
      const weekStart = monday.toISOString().slice(0, 10);
      const lastWeekStart = new Date(monday.getTime() - 7 * 864e5).toISOString().slice(0, 10);
      const counted = rows.filter((r) => r.counted);
      const inMonth = counted.filter((r) => r.month === month);
      const actual = inMonth.length;
      const remaining = Math.max(0, ADD_TARGET - actual);
      const totalDays = workdays(first, lastDay);
      const elapsed = workdays(first, today);
      const tomorrow = new Date(t.getTime() + 864e5).toISOString().slice(0, 10);
      const daysLeft = today >= lastDay ? 0 : workdays(tomorrow, lastDay);
      const todayIsWork = workdays(today, today) === 1;
      const daysLeftIncl = daysLeft + (todayIsWork ? 1 : 0);
      const expected = totalDays ? Math.round((ADD_TARGET * elapsed) / totalDays) : ADD_TARGET;
      const status = actual >= ADD_TARGET ? 'Target met' : actual >= expected ? 'On track' : 'Behind';
      const months = Array.from({ length: ADD_MONTHS }, (_, i) => new Date(Date.UTC(y, m - ADD_MONTHS + i, 1)).toISOString().slice(0, 7));
      return [{
        key: month, month, today, target: ADD_TARGET, actual, remaining, pct: actual / ADD_TARGET,
        week: inMonth.filter((r) => r.day >= weekStart).length,
        last_week: counted.filter((r) => r.day >= lastWeekStart && r.day < weekStart).length,
        prev_month: prev, prev_actual: counted.filter((r) => r.month === prev).length,
        added_all: rows.filter((r) => r.month === month).length,
        not_counted: rows.filter((r) => r.month === month && !r.counted).length,
        workdays_total: totalDays, workdays_elapsed: elapsed, workdays_left: daysLeftIncl, expected, status,
        per_day: daysLeftIncl ? remaining / daysLeftIncl : null, per_week: daysLeftIncl ? Math.ceil((remaining / daysLeftIncl) * 5) : null,
        trend: months.map((mo) => ({ month: mo, actual: counted.filter((r) => r.month === mo).length, added: rows.filter((r) => r.month === mo).length })),
      }];
    },
  });

  /* Priority 3, relationship development. Current balances come from b2b_people (Zoho's Priority and LI Connect);
     Today / This week / This month come only from field-change history (dataset p3_events: one row per change,
     {contact_id, field: 'Priority' | 'LI_Connect', from, to, at}), never inferred from current values. */
  const PF_SOP_URL = 'https://docs.google.com/spreadsheets/d/1QFWrhHd5ZnbNn-UmdNVZ3KfqUGp4Ru9R84ztd5Mtx-0/edit?usp=drive_link';
  const PM_DEALS_URL = 'https://crm.zoho.com/crm/org899412015/tab/Potentials/custom-view/6988700000001932032/kanban?layout_id=6988700000000091023&kvId=6988700000000581518';
  const TRAIN_URL = 'https://docs.google.com/document/d/1LIhy6ALONovhuzRjo_FL5Z_yj7p2ExSJ4GJ0CCi7KrY/edit?tab=t.0#heading=h.bjadyyniap08';
  const PM_SOP_URL = 'https://docs.google.com/document/d/1fGux7OzBHHh6BB-zqMPMyeMG7fQ0oCA_oQEE3rxqHHc/edit?tab=t.0#heading=h.4iets7th6uj';
  const P3_SOP_URL = 'https://docs.google.com/document/d/1ocLD2VXVnVrZAVz91FaocBRpqU8Tm8w8-9qUKvMztu8/edit?tab=t.0#heading=h.2n9bebp463et';
  const liOf = (v) => (v == null || v === '' || v === '-None-' ? null : String(v));
  const prOf = (v) => (v == null || v === '' || v === '-None-' ? null : String(v));

  dash.calc('p3_state', {
    title: 'Priority 3 relationship development, now',
    description: 'B2B prospects by their current Zoho Priority and LI Connect: the Priority 3 backlog, untouched (LI Connect empty), pending (Requested), connected, Email Required, and Priority 1 contacts that are Connected.',
    inputs: ['b2b_people'],
    fn: (b2b_people) => b2b_people.map((p) => ({ id: p.id, name: p.name, account: p.account, account_id: p.account_id, priority: prOf(p.priority), li: liOf(p.li), met: p.met })),
  });

  /* Field-change history for the panel (Oct 28, 2026). Zoho tracks one picklist per module, so Priority comes from Zoho's
     Priority History (p3_hist, live; each row is the value a contact moved to and when) and LI Connect from the daily
     snapshot task (li_events, scripts/p3_track.py). p3_base holds each contact's Priority and LI Connect when tracking
     began (or when they were first seen), the value before their first recorded Priority change. A history row before a
     contact's baseline has no known earlier value and is used only as the starting point for the next one. */
  dash.loader('p3_hist', { description: 'Zoho’s COQL answer as rows: Full_Name is the contact (Full_Name_id), Priority the value it moved to, Modified_Time when.', fn: coqlRows });
  dash.loader('other_links', { description: 'Zoho’s COQL answer as rows: Other_Contacts is the contact, Other_Accounts the extra Account linked to them.', fn: coqlRows });
  /* The baseline and the LI Connect changes travel as one file, p3_log (a dashboard can't load a file with no rows, and
     the change list starts empty): kind "base" rows are p3_base, kind "li" rows are li_events. */
  dash.calc('p3_base', {
    title: 'Priority and LI Connect baseline',
    description: 'Each B2B contact’s Priority and LI Connect when tracking began (Oct 28, 2026) or when the daily check first saw them: the base rows of p3_log.',
    inputs: ['p3_log'],
    fn: (p3_log) => p3_log.filter((r) => r.kind === 'base').map((r) => ({ contact_id: String(r.contact_id), priority: prOf(r.priority), li: liOf(r.li), at: r.at })),
  });
  dash.calc('li_events', {
    title: 'LI Connect changes',
    description: 'One row per LI Connect change found by the daily check: the li rows of p3_log.',
    inputs: ['p3_log'],
    fn: (p3_log) => p3_log.filter((r) => r.kind === 'li').map((r) => ({ contact_id: String(r.contact_id), field: 'LI_Connect', from: liOf(r.from), to: liOf(r.to), at: r.at })),
  });
  dash.calc('p3_events', {
    title: 'Priority and LI Connect changes',
    description: 'One row per change, {contact_id, field: Priority or LI_Connect, from, to, at, src}. Priority from Zoho’s Priority History (the value before is the contact’s previous history row, or their baseline when the change came after it); LI Connect from the daily snapshot (at = the contact’s last edit when it falls since the previous snapshot, otherwise the snapshot time) and, before the baseline, from Mack’s LinkedIn export (src linkedin): a request he sent (empty to Requested) and its acceptance (Requested to Connected), since Dec 1, 2025, only where the baseline LI Connect agrees.',
    inputs: ['p3_hist', 'p3_base', 'li_events', 'li_dm'],
    fn: (hist, base, li, li_dm) => {
      const baseBy = new Map(base.map((r) => [String(r.contact_id), r]));
      const byContact = new Map();
      hist.forEach((h) => {
        const id = h.Full_Name_id ? String(h.Full_Name_id) : null;
        const t = Date.parse(h.Modified_Time);
        if (!id || !Number.isFinite(t)) return;
        if (!byContact.has(id)) byContact.set(id, []);
        byContact.get(id).push({ t, v: prOf(h.Priority) });
      });
      const out = [];
      byContact.forEach((list, id) => {
        list.sort((a, b) => a.t - b.t);
        const b0 = baseBy.get(id);
        let known = Boolean(b0 && Number.isFinite(Date.parse(b0.at)) && Date.parse(b0.at) <= list[0].t);
        let prev = known ? prOf(b0.priority) : null;
        list.forEach((r) => {
          if (known && prev !== r.v) out.push({ contact_id: id, field: 'Priority', from: prev, to: r.v, at: new Date(r.t).toISOString() });
          prev = r.v; known = true;
        });
      });
      li.forEach((e) => { if (e && e.contact_id && e.at) out.push({ contact_id: String(e.contact_id), field: 'LI_Connect', from: liOf(e.from), to: liOf(e.to), at: e.at, src: 'daily' }); });
      (li_dm || []).forEach((r) => {
        const id = String(r.contact_id);
        const b0 = baseBy.get(id);
        if (!b0 || !b0.at) return;
        const bLi = liOf(b0.li);
        const inv = r.invited_at && r.invited_at >= LI_BACKFILL && r.invited_at < b0.at ? r.invited_at : null;
        const con = r.actual === 'connected' && r.connected_on && r.connected_on >= LI_BACKFILL.slice(0, 10) ? r.connected_on + 'T12:00:00Z' : null;
        if (inv && (bLi === 'Requested' || (bLi === 'Connected' && (!con || con > inv)))) out.push({ contact_id: id, field: 'LI_Connect', from: null, to: 'Requested', at: inv, src: 'linkedin' });
        if (con && con < b0.at && bLi === 'Connected') out.push({ contact_id: id, field: 'LI_Connect', from: inv && con > inv ? 'Requested' : null, to: 'Connected', at: con, src: 'linkedin' });
      });
      return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    },
  });

  /* LinkedIn backfill starts with the Dec 2025 requests: older connections predate the campaign. */
  const LI_BACKFILL = '2025-12-01T00:00:00Z';
  const P3_KPIS = {
    backlog: (x) => x.pr === '3',
    untouched: (x) => x.pr === '3' && x.li == null,
    pending: (x) => x.pr === '3' && x.li === 'Requested',
    connected: (x) => x.pr === '3' && x.li === 'Connected',
    email: (x) => x.pr === '3' && x.li === 'Email Required',
  };

  dash.calc('p3_periods', {
    title: 'Priority 3 changes yesterday, today, this week and this month',
    description: 'From p3_events: Zoho’s Priority History and the daily LI Connect snapshot, counted from the baseline taken when tracking began (Central time; weeks start Monday). Balances: the count now minus the count at the start of the period, rebuilt from the recorded changes. Events: unique contacts that made the change in the period while at Priority 3: pursued (LI Connect empty to Requested), connected (Requested to Connected), Email Required (newly set), and two-way conversations (Priority 3 to 1 while Connected). Periods that began before tracking started are marked partial.',
    inputs: ['p3_state', 'p3_events', 'p3_base'],
    fn: (p3_state, p3_events, p3_base) => {
      const today = todayCT();
      const t = new Date(today + 'T00:00:00Z');
      const mon = new Date(t); mon.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
      /* Yesterday is a CLOSED window (Mack, Nov 12, 2026: "This should be yesterday's date only"). He opens the
         dashboard each morning to see what moved the day before, and Today reads 0 at 8am, which is what made the
         panel look dead. Every other period runs from its start to now, so `to` is null for those. */
      const yest = new Date(t); yest.setUTCDate(t.getUTCDate() - 1);
      const starts = {
        yesterday: { from: yest.toISOString().slice(0, 10), to: today },
        today: { from: today, to: null },
        week: { from: mon.toISOString().slice(0, 10), to: null },
        month: { from: today.slice(0, 8) + '01', to: null },
      };
      const ctOf = (iso) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).replace(' ', 'T');
      const ev = p3_events
        .filter((e) => e && e.contact_id && e.at && (e.field === 'Priority' || e.field === 'LI_Connect'))
        .map((e) => ({ id: String(e.contact_id), field: e.field, from: e.field === 'Priority' ? prOf(e.from) : liOf(e.from), to: e.field === 'Priority' ? prOf(e.to) : liOf(e.to), ct: ctOf(e.at), at: e.at, src: e.src || null }))
        .sort((a, b) => a.ct.localeCompare(b.ct));
      const baseFrom = p3_base.reduce((m, r) => (r && r.at && (!m || r.at < m) ? r.at : m), null);
      const tracked = baseFrom ? ctOf(baseFrom).slice(0, 10) : ev.length ? ev[0].ct.slice(0, 10) : null;
      const liFirst = ev.find((e) => e.src === 'linkedin');
      const liFrom = liFirst ? liFirst.ct.slice(0, 10) : null;
      const now = new Map(p3_state.map((p) => [p.id, { pr: p.priority, li: p.li }]));
      const byId = new Map();
      ev.forEach((e) => { if (!byId.has(e.id)) byId.set(e.id, []); byId.get(e.id).push(e); });
      const valueAt = (id, field, ct) => {
        const cur = now.get(id) || { pr: null, li: null };
        const list = (byId.get(id) || []).filter((e) => e.field === field);
        let v = field === 'Priority' ? cur.pr : cur.li;
        for (let i = list.length - 1; i >= 0; i -= 1) { if (list[i].ct >= ct) v = list[i].from; else break; }
        return v;
      };
      const stateAt = (id, ct) => ({ pr: valueAt(id, 'Priority', ct), li: valueAt(id, 'LI_Connect', ct) });
      const ids = new Set([...now.keys(), ...byId.keys()]);
      const out = [];
      Object.entries(starts).forEach(([period, span]) => {
        const day = span.from;
        const ct0 = day + 'T00:00:00';
        const ctEnd = span.to ? span.to + 'T00:00:00' : null;
        const partial = !tracked || tracked > day;
        const row = { key: period, period, start: day, end: span.to || null, partial, tracked, li_from: liFrom };
        Object.entries(P3_KPIS).forEach(([k, f]) => {
          let nowN = 0; let thenN = 0;
          const joined = []; const left = [];
          ids.forEach((id) => {
            /* A closed window compares the two ends of the window; an open one compares the start with now. */
            const c = ctEnd ? stateAt(id, ctEnd) : (now.get(id) || { pr: null, li: null });
            const a = f(c); const b = f(stateAt(id, ct0));
            if (a) nowN += 1; if (b) thenN += 1;
            if (a && !b) joined.push(id); if (b && !a) left.push(id);
          });
          row[k + '_net'] = nowN - thenN;
          row[k + '_in'] = joined;
          row[k + '_out'] = left;
        });
        const inP = ev.filter((e) => e.ct >= ct0 && (!ctEnd || e.ct < ctEnd));
        /* Each event carries the Priority the contact held at that moment (`pr_then`), which is what these lists are
           filtered on. Without it a row cannot explain itself: someone who connected at Priority 3 and was promoted
           soon after shows "Priority now P1" in a Priority 3 list and reads as a bug when it is the funnel working. */
        const uniq = (list) => [...new Map(list.map((e) => [e.id, { ...e, pr_then: stateAt(e.id, e.ct).pr }])).values()];
        const at3 = (e) => stateAt(e.id, e.ct).pr === '3';
        row.pursued = uniq(inP.filter((e) => e.field === 'LI_Connect' && e.from == null && e.to === 'Requested' && at3(e)));
        row.newly_connected = uniq(inP.filter((e) => e.field === 'LI_Connect' && e.from === 'Requested' && e.to === 'Connected' && at3(e)));
        row.newly_email = uniq(inP.filter((e) => e.field === 'LI_Connect' && e.to === 'Email Required' && e.from !== 'Email Required' && at3(e)));
        row.promoted = uniq(inP.filter((e) => e.field === 'Priority' && e.from === '3' && e.to === '1' && stateAt(e.id, e.ct).li === 'Connected'));
        out.push(row);
      });
      const all = ev.filter((e) => e.field === 'Priority' && e.from === '3' && e.to === '1' && stateAt(e.id, e.ct).li === 'Connected');
      out.push({ key: 'all', period: 'all', start: tracked, partial: false, tracked, promoted: [...new Map(all.map((e) => [e.id, e])).values()] });
      return out;
    },
  });

  /* Meeting frequency and relationship depth (dataset b2b_meetings: Zoho Events linked to a B2B contact by Who_Id).
     A meeting counts only when Meeting Status is Completed and it has started; one per contact per start minute.
     Everything over time is rebuilt from meeting dates and the day Zoho created each contact; nothing is estimated. */
  const MTG_STAGES = [
    { k: 0, label: 'Never Met', def: 'No meeting held', icon: 'person' },
    { k: 1, label: 'Met Once', def: 'One meeting held', icon: 'person' },
    { k: 2, label: 'Met Twice', def: 'Two meetings held', icon: 'group' },
    { k: 3, label: 'Met Thrice', def: 'Three meetings held', icon: 'group' },
    { k: 4, label: 'Met 4+ Times', def: '4 or more meetings held', icon: 'group' },
  ];
  const MTG_WEEKS = 12;
  /* The meeting-frequency section covers Priority 1 (two-way conversation) only. */
  const MTG_PRIORITY = '1';
  const minuteOf = (t) => Math.floor(t / 6e4);
  /* One rule for a meeting held, on every card (Hemang, Dec 17, 2026, after the Dec 16 Sales Engine call showed two
     cards disagreeing): a team-calendar entry that was not cancelled and has passed, or Zoho says Completed, or a
     recording exists. A recording is a Fireflies row marked held (b2b_ff) or a summarized call of FF_MIN_HELD minutes
     or more with the person on it (ff_summaries, which Who we spoke with already read). A past Zoho meeting that
     nothing else confirms never counts, unless the team marked that it did take place (marks.js). Nobody is asked to
     mark meetings Completed in Zoho any more (Mack on that call: Zoho is a record, Outlook is a record). */
  const FF_MIN_HELD = 5;
  /* A third list of recordings since Dec 17, 2026: call_days, worked out at the build from the same calls with the
     build's own match of people (scripts/feed_derive.mjs `callDays`). The first two find a person by the email on
     their Zoho record, so a partner who joined from another address had a calendar entry and no recording, and a note
     about the moved call then took the meeting out (Shruti, Dec 17: a first meeting held, still under Ask for a first
     meeting). It fills gaps only: where the Fireflies list has a row for that person that day, that row decides. */
  const ffHeld = (b2b_ff, ff_summaries, call_days) => {
    const ff = new Map();
    const known = new Set();
    const put = (zid, t) => { if (!zid || !Number.isFinite(t)) return; const k = String(zid); if (!ff.has(k)) ff.set(k, []); ff.get(k).push(t); };
    (b2b_ff || []).forEach((r) => { const t = Date.parse(r.at); if (r.Zoho_Id && Number.isFinite(t)) known.add(String(r.Zoho_Id) + '|' + ctDate(t)); if (r.held === true || r.held === 'true') put(r.Zoho_Id, t); });
    (ff_summaries || []).forEach((r) => { const mins = Number(r.mins); if (!(mins > 0 && mins < FF_MIN_HELD)) put(r.zid, Date.parse(r.at)); });
    (call_days || []).forEach((r) => { const t = Date.parse(r.at); if (r.zid && Number.isFinite(t) && !known.has(String(r.zid) + '|' + ctDate(t))) put(r.zid, t); });
    return ff;
  };
  /* the same rule for the cards drawn by other files (p1move.js) */
  window.CC_FF_HELD = ffHeld;
  const teamSaysHeld = (id, day) => { const M = window.CC_MARKS; return Boolean(M && typeof M.get === 'function' && M.get('meeting_held', String(id) + '|' + day)); };

  /* Meetings come from two places: Zoho Events (Meeting Status Completed counts once its start time has passed) and the
     team's Outlook calendars (dataset b2b_cal, synced on weekdays: a past, uncancelled event with the prospect as guest or
     booking customer, or named in the subject). A Central-time day with a meeting from either source counts once. */
  /* The one meeting rule (Hemang, Dec 24, 2026: the same question had three answers, 26, 49 and 68, on three cards).
     A day counts when Zoho says Completed, an uncancelled team-calendar entry has passed, a call of 5+ minutes was
     recorded, or the team said it took place; never a day CC_MEET_VOID rules out (a mark, a no-show recording, a note
     saying it was missed). One Central-time day counts once. mtg_people reads it for the B2B campaign and met_days for
     everyone else in Zoho; nothing else on the page works a meeting count out for itself. */
  const heldOf = (id, o) => {
    const held = new Map();
    const mark = (t, src, extra) => {
      const d = ctDate(t);
      const h = held.get(d) || { day: d, t, zoho: false, outlook: false, fireflies: false, cals: new Set() };
      h.t = Math.min(h.t, t);
      h[src] = true;
      if (extra) extra.split(',').forEach((x) => x && h.cals.add(x));
      held.set(d, h);
    };
    (o.done || []).forEach((t) => mark(t, 'zoho'));
    /* only Zoho holds it and nothing confirms it: it counts when the team said it took place */
    (o.open || []).forEach((t) => { if (teamSaysHeld(id, ctDate(t))) mark(t, 'zoho'); });
    let next = o.next == null ? null : o.next;
    let cancelled = 0;
    (o.cal || []).forEach((m) => {
      const t = Date.parse(m.at);
      if (!Number.isFinite(t)) return;
      if (m.cancelled === true || m.cancelled === 'true') { if (t <= o.now) cancelled += 1; return; }
      if (t > o.now) { if (next == null || t < next) next = t; return; }
      mark(t, 'outlook', m.cals);
    });
    (o.ff || []).forEach((t) => { if (t <= o.now) mark(t, 'fireflies'); });
    /* A meeting that did not take place never counts (marks.js on the public site; Dec 9, 2026). */
    const V = window.CC_MEET_VOID;
    if (V) held.forEach((h, d) => { if (V(id, d, h)) held.delete(d); });
    return { held, list: [...held.values()].sort((x, y) => x.t - y.t), next, cancelled };
  };
  /* The team calendars, by contact: the bot's own list of B2B prospects' meetings (b2b_cal), then the build's list for
     everyone in Zoho (meet_days, scripts/feed_derive.mjs) for a day the first one says nothing about. */
  const calByContact = (b2b_cal, meet_days) => {
    const cal = new Map(); const known = new Set();
    const of = (k) => { if (!cal.has(k)) cal.set(k, { as_of: null, checked: false, meetings: [] }); return cal.get(k); };
    (b2b_cal || []).forEach((r) => {
      const c = of(String(r.Zoho_Id));
      if (!c.checked) { c.checked = true; c.as_of = r.as_of || null; }
      if (r.at) { c.meetings.push(r); const t = Date.parse(r.at); if (Number.isFinite(t)) known.add(String(r.Zoho_Id) + '|' + ctDate(t)); }
    });
    (meet_days || []).forEach((r) => { if (r.zid && !known.has(String(r.zid) + '|' + r.day)) of(String(r.zid)).meetings.push({ at: r.at, cals: r.cals, cancelled: false }); });
    return cal;
  };

  dash.calc('mtg_people', {
    title: 'B2B prospects by meetings held',
    description: 'One row per B2B prospect: days with a meeting held (Zoho Meeting Status Completed, a past uncancelled meeting on the info@, mack@, hemang@ or shruti@ Outlook calendar, or a recorded call of 5+ minutes with them on it, from the Fireflies list, its summaries or the build’s own match of who was on each call; a past Zoho meeting nothing else confirms counts only when the team marked that it took place; a day whose only recording is short and one-sided does not count; one per Central-time day, with the source of each), the day they entered each meeting-count stage, the next meeting booked in Zoho or Outlook, meetings held that Zoho does not show as Completed, and past Zoho meetings not marked Completed that nothing else confirms.',
    inputs: ['b2b_base', 'b2b_added', 'b2b_meetings', 'b2b_cal', 'b2b_ff', 'ff_summaries', 'call_days', 'meet_days'],
    fn: (b2b_people, b2b_added, b2b_meetings, b2b_cal, b2b_ff, ff_summaries, call_days, meet_days) => {
      const ff = ffHeld(b2b_ff, ff_summaries, call_days);
      const now = Date.now();
      const added = new Map(b2b_added.map((r) => [String(r.id), r]));
      const cal = calByContact(b2b_cal, meet_days);
      const by = new Map();
      b2b_meetings.forEach((m) => {
        const id = m.Who_Id_id ? String(m.Who_Id_id) : null;
        const t = Date.parse(m.Start_DateTime);
        if (!id || !Number.isFinite(t)) return;
        const status = m.Meeting_Status && m.Meeting_Status !== '-None-' ? String(m.Meeting_Status) : null;
        if (!by.has(id)) by.set(id, { done: new Map(), next: null, unmarked: [] });
        const b = by.get(id);
        if (t > now) { if (b.next == null || t < b.next) b.next = t; return; }
        if (status === 'Completed') b.done.set(minuteOf(t), t);
        else b.unmarked.push({ t, status: status || 'Blank' });
      });
      return b2b_people.map((p) => {
        const b = by.get(p.id) || { done: new Map(), next: null, unmarked: [] };
        const c = cal.get(p.id);
        const { held, list, next, cancelled } = heldOf(p.id, { now, done: [...b.done.values()], open: b.unmarked.map((u) => u.t), next: b.next, cal: c ? c.meetings : [], ff: ff.get(p.id) });
        const days = list.map((h) => h.day);
        /* Every Central-time day on which Zoho already holds a meeting for this contact that isn't marked
           Completed. Unlike `unmarked` below this is NOT filtered by `held`: a day a calendar also saw is
           exactly the case that matters, because the Zoho record exists and only its status is wrong, so
           logging a new meeting there duplicates it. Splitting on this is what separates `to_mark` from
           `to_create` (Nov 30, 2026 — 15 of the 57 days the one combined list showed were this case). */
        const openDays = new Set(b.unmarked.filter((u) => !b.done.has(minuteOf(u.t))).map((u) => ctDate(u.t)));
        const unmarked = b.unmarked.filter((u) => !b.done.has(minuteOf(u.t)) && !held.has(ctDate(u.t))).sort((x, y) => x.t - y.t);
        const a = added.get(p.id) || {};
        const created = Date.parse(a.Created_Time);
        const hasCreated = Number.isFinite(created);
        const first = list.length ? list[0].t : null;
        const toLog = list.filter((h) => (h.outlook || h.fireflies) && !h.zoho)
          .map((h) => ({ day: h.day, cals: [...h.cals, ...(h.fireflies ? ['fireflies'] : [])].join(','), open: openDays.has(h.day) }));
        const startT = hasCreated ? (first != null ? Math.min(created, first) : created) : first;
        return {
          id: p.id, name: p.name, account: p.account, account_id: p.account_id, assigned: a.Assigned || null, priority: p.priority,
          li: p.li, connected: p.connected,
          n: days.length, cat: Math.min(4, days.length), days, last: days.length ? days[days.length - 1] : null,
          next: next == null ? null : new Date(next).toISOString(),
          start: startT == null ? null : ctDate(startT), created: hasCreated ? ctDate(created) : null,
          entered: [hasCreated && (first == null || created < first) ? ctDate(created) : null, days[0] || null, days[1] || null, days[2] || null, days[3] || null],
          unmarked: unmarked.map((u) => ({ at: new Date(u.t).toISOString(), day: ctDate(u.t), status: u.status })),
          sources: list.map((h) => ({ day: h.day, zoho: h.zoho, outlook: h.outlook, fireflies: h.fireflies, cals: [...h.cals].join(',') })),
          to_log: toLog, to_mark: toLog.filter((h) => h.open), to_create: toLog.filter((h) => !h.open),
          cal_checked: Boolean(c && c.checked), cal_as_of: c ? c.as_of || null : null, cal_cancelled: cancelled,
        };
      });
    },
  });

  /* Everyone in Zoho we have met, or are booked to meet, by the one meeting rule above. A B2B prospect's row is
     mtg_people's own, so the B2B tab, the Overview, the Founder Network and the 90-day card can never disagree. */
  dash.calc('met_days', {
    title: 'Meetings held, everyone in Zoho',
    description: 'One row per Zoho contact with a meeting held or booked: the Central-time days a meeting was held (Zoho Completed, a passed team-calendar entry nobody cancelled, a recorded call of 5+ minutes, or the team saying it took place), the last one and the next one booked. The same rule for every campaign; a B2B prospect’s row is the one the B2B tab counts.',
    inputs: ['mtg_people', 'meetings', 'fn_events', 'b2b_cal', 'b2b_ff', 'ff_summaries', 'call_days', 'meet_days', 'cal_all'],
    fn: (mtg_people, meetings, fn_events, b2b_cal, b2b_ff, ff_summaries, call_days, meet_days, cal_all) => {
      const now = Date.now();
      const out = [];
      const row = (id, n, days, last, next, sources) => out.push({ id, n, days, first: days[0] || null, last, next, sources });
      const done = new Set();
      mtg_people.forEach((p) => { const id = String(p.id); done.add(id); if (p.n || p.next) row(id, p.n, p.days, p.last, p.next, p.sources); });
      const by = new Map();
      const of = (id) => { if (!by.has(id)) by.set(id, { done: [], open: [], next: null }); return by.get(id); };
      const seenEvent = new Set();
      [...(meetings || []), ...(fn_events || [])].forEach((m) => {
        const id = m.Who_Id_id ? String(m.Who_Id_id) : null; const t = Date.parse(m.Start_DateTime);
        if (!id || done.has(id) || !Number.isFinite(t)) return;
        const k = m.id != null ? String(m.id) : id + '|' + t;
        if (seenEvent.has(k)) return; seenEvent.add(k);
        const b = of(id);
        if (t > now) { if (b.next == null || t < b.next) b.next = t; } else if (String(m.Meeting_Status || '') === 'Completed') b.done.push(t); else b.open.push(t);
      });
      /* booked on a team calendar (cal_all looks two weeks ahead) */
      (cal_all || []).forEach((m) => {
        const t = Date.parse(m.at);
        if (Number.isFinite(t) && t > now) (m.people || []).forEach((x) => { if (x.zid && !done.has(String(x.zid))) { const b = of(String(x.zid)); if (b.next == null || t < b.next) b.next = t; } });
      });
      const ff = ffHeld(b2b_ff, ff_summaries, call_days);
      /* the calls imported by hand for the Founder Network (fn.js): a few of their guests are people the bot does not know */
      const soft = (id) => { const d = dash.data(id); return d && d.status === 'ok' ? d.data || [] : []; };
      const calls = new Map(soft('fn_ff_meetings').map((m) => [String(m.id), m]));
      soft('fn_ff_links').forEach((l) => {
        const id = String(l.person || ''); const m = calls.get(String(l.meeting)); const t = m ? Date.parse(m.date) : NaN;
        if (!/^\d+$/.test(id) || done.has(id) || !Number.isFinite(t) || Number(m.minutes) < 5) return;
        ff.set(id, [...(ff.get(id) || []), t]);
      });
      const cal = calByContact(b2b_cal, meet_days);
      [ff, cal].forEach((m) => m.forEach((v, id) => { if (!done.has(id)) of(id); }));
      by.forEach((b, id) => {
        const h = heldOf(id, { now, done: b.done, open: b.open, next: b.next, cal: cal.has(id) ? cal.get(id).meetings : [], ff: ff.get(id) });
        const days = h.list.map((x) => x.day);
        if (days.length || h.next != null) row(id, days.length, days, days.length ? days[days.length - 1] : null, h.next == null ? null : new Date(h.next).toISOString(), h.list.map((x) => ({ day: x.day, zoho: x.zoho, outlook: x.outlook, fireflies: x.fireflies, cals: [...x.cals].join(',') })));
      });
      return out;
    },
  });
  /* contact id → its met_days row, for the scripts that ask about one person at a time */
  let metMemo = { src: null, map: new Map() };
  window.CC_MET = (id) => { const d = dash.data('met_days'); if (d.status !== 'ok') return null; if (metMemo.src !== d.data) metMemo = { src: d.data, map: new Map(d.data.map((r) => [r.id, r])) }; return metMemo.map.get(String(id)) || { id: String(id), n: 0, days: [], first: null, last: null, next: null, sources: [] }; };

  /* Partner meetings, 3 a weekday (Hemang, Nov 3, 2026): meetings with B2B prospects at Priority 1 or 99 from three
     sources, one row per prospect per Central-time day. Held: a Fireflies recording marked held, a past uncancelled
     event on a team Outlook calendar, or a past Zoho Meeting marked Completed. Scheduled: a future uncancelled Outlook
     event or a future Zoho Meeting. A weekday from MT3_START that ends with fewer than MT3_TARGET held is missed and
     stays red. */
  const MT3_TARGET = 3;
  const MT3_START = '2026-11-01';
  const MT3_PRIORITIES = ['1', '99'];
  dash.calc('mt3_meetings', {
    title: 'Partner meetings from Fireflies, Outlook and Zoho',
    description: `One row per B2B prospect at Priority ${MT3_PRIORITIES.join(' or ')} per Central-time day with a meeting in any source. Held: a recorded call (the Fireflies list, or a summarized call of 5+ minutes), a past uncancelled event on the info@, mack@, hemang@ or shruti@ Outlook calendar, or a past Zoho Meeting with Meeting Status Completed or that the team marked as having taken place. Scheduled: a future uncancelled Outlook event or a future Zoho Meeting. Cancelled: only cancelled Outlook copies that day. Not confirmed: a past Zoho Meeting still Scheduled or blank that nothing else confirms. Only held and scheduled count toward the target of ${MT3_TARGET} a weekday from ${MT3_START}.`,
    inputs: ['b2b_base', 'b2b_added', 'b2b_cal', 'b2b_meetings', 'b2b_ff', 'ff_summaries', 'call_days', 'meet_days'],
    fn: (b2b_people, b2b_added, b2b_cal, b2b_meetings, b2b_ff, ff_summaries, call_days, meet_days) => {
      const now = Date.now();
      const ppl = new Map(b2b_people.filter((p) => MT3_PRIORITIES.includes(String(p.priority))).map((p) => [String(p.id), p]));
      const own = new Map(b2b_added.map((r) => [String(r.id), r.Assigned || null]));
      const days = new Map();
      const add = (id, t, kind, extra) => {
        id = String(id || '');
        if (!ppl.has(id) || !Number.isFinite(t)) return;
        const day = ctDate(t);
        const k = id + '|' + day;
        if (!days.has(k)) days.set(k, { id, day, held: [], sched: [], off: [], unconf: [], cals: new Set(), src: new Set() });
        const d = days.get(k);
        d[kind].push(t);
        if (kind === 'held' || kind === 'sched') d.src.add(extra.src);
        if (extra.cals) extra.cals.split(',').filter(Boolean).forEach((c) => d.cals.add(c));
      };
      ffHeld(b2b_ff, ff_summaries, call_days).forEach((list, zid) => list.forEach((t) => { if (t <= now) add(zid, t, 'held', { src: 'Fireflies' }); }));
      calByContact(b2b_cal, meet_days).forEach((c, zid) => c.meetings.forEach((r) => {
        const t = Date.parse(r.at);
        if (!r.at || !Number.isFinite(t)) return;
        if (r.cancelled === true || r.cancelled === 'true') add(zid, t, 'off', { cals: r.cals });
        else add(zid, t, t <= now ? 'held' : 'sched', { src: 'Outlook', cals: r.cals });
      }));
      (b2b_meetings || []).forEach((m) => {
        const t = Date.parse(m.Start_DateTime);
        if (!m.Who_Id_id || !Number.isFinite(t)) return;
        if (t > now) add(m.Who_Id_id, t, 'sched', { src: 'Zoho' });
        else if (m.Meeting_Status === 'Completed' || teamSaysHeld(m.Who_Id_id, ctDate(t))) add(m.Who_Id_id, t, 'held', { src: 'Zoho' });
        else add(m.Who_Id_id, t, 'unconf', {});
      });
      const first = (a) => Math.min(...a);
      return [...days.values()].map((d) => {
        const gone = d.held.length && window.CC_MEET_VOID && window.CC_MEET_VOID(d.id, d.day, { zoho: d.src.has('Zoho'), fireflies: d.src.has('Fireflies') });
        const status = gone ? 'cancelled' : d.held.length ? 'held' : d.sched.length ? 'scheduled' : d.off.length ? 'cancelled' : 'unconfirmed';
        const t = gone ? first(d.held) : status === 'held' ? first(d.held) : status === 'scheduled' ? first(d.sched) : status === 'cancelled' ? first(d.off) : first(d.unconf);
        const p = ppl.get(d.id);
        const order = ['Outlook', 'Zoho', 'Fireflies'];
        return {
          key: d.id + '|' + d.day, at: new Date(t).toISOString(), day: d.day, status,
          seen: gone ? 'Did not take place' : [...d.src].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(', ') || (status === 'cancelled' ? 'Outlook (cancelled)' : status === 'unconfirmed' ? 'Zoho only, nothing confirms it' : ''),
          cals: [...d.cals].sort().join(','),
          people: [{ id: d.id, name: p.name, account: p.account || null, account_id: p.account_id || null, priority: p.priority || null, assigned: own.get(d.id) || null }],
        };
      }).sort((a, b) => a.at.localeCompare(b.at));
    },
  });

  /* Who to talk to next, Priority 1 only: ask for a first meeting, already booked, talk to again (last meeting
     AGAIN_DAYS+ ago and nothing booked), met recently, and Outlook meetings to log in Zoho. */
  const AGAIN_DAYS = 30;
  dash.calc('p1_meet_plan', {
    title: 'Priority 1 meeting plan',
    description: `One row per B2B prospect at Priority 1 now with its group: ask (no meeting held or booked), booked (a meeting is booked), again (last meeting ${AGAIN_DAYS}+ days ago, nothing booked), recent (met within ${AGAIN_DAYS} days, nothing booked); met_recent (met within ${AGAIN_DAYS} days, whether or not the next meeting is booked); plus days since the last meeting and Outlook meetings Zoho does not show as Completed.`,
    inputs: ['mtg_people'],
    fn: (mtg_people) => {
      const t0 = dayMs(todayCT());
      return mtg_people.filter((p) => p.priority === MTG_PRIORITY).map((p) => {
        const since = p.last ? Math.round((t0 - dayMs(p.last)) / 864e5) : null;
        const group = p.next ? 'booked' : !p.n ? 'ask' : since >= AGAIN_DAYS ? 'again' : 'recent';
        /* Met recently lists everyone met in the window, booked or not (Hemang, Dec 17, 2026: a partner met two days
           ago with the next call booked was missing from it, and the team read that as a meeting not counted). */
        return { ...p, since, group, met_recent: since != null && since < AGAIN_DAYS };
      });
    },
  });

  /* Stage totals, newly entered counts, last month's comparison and 12-week trend for any set of prospects (the whole
     of Priority 1, or one CRM Owner's share of it). */
  const mtgDepthOf = (ppl) => {
      const today = todayCT();
      const t = new Date(today + 'T00:00:00Z');
      const mon = new Date(t); mon.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
      const iso = (d) => d.toISOString().slice(0, 10);
      const starts = { today, week: iso(mon), month: today.slice(0, 8) + '01' };
      const [y, m, d] = today.split('-').map(Number);
      const prevDay = iso(new Date(Date.UTC(y, m - 2, Math.min(d, new Date(Date.UTC(y, m - 1, 0)).getUTCDate()))));
      const points = Array.from({ length: MTG_WEEKS }, (_, i) => (i === MTG_WEEKS - 1 ? today : iso(new Date(mon.getTime() - (MTG_WEEKS - 2 - i) * 7 * 864e5 - 864e5))));
      const catAt = (p, day) => (!p.start || p.start > day ? null : Math.min(4, p.days.filter((x) => x <= day).length));
      const from = ppl.reduce((mn, p) => (p.start && (!mn || p.start < mn) ? p.start : mn), null);
      return MTG_STAGES.map((s) => {
        const total = ppl.filter((p) => p.cat === s.k).length;
        const prev = from && from <= prevDay ? ppl.filter((p) => catAt(p, prevDay) === s.k).length : null;
        const entered = (day) => ppl.filter((p) => p.entered[s.k] && p.entered[s.k] >= day && p.entered[s.k] <= today).length;
        return {
          key: String(s.k), stage: s.k, label: s.label, total,
          today: entered(starts.today), week: entered(starts.week), month: entered(starts.month),
          prev_day: prevDay, prev, change: prev ? (total - prev) / prev : null, history_from: from,
          spark: points.map((day) => ({ day, n: from && from <= day ? ppl.filter((p) => catAt(p, day) === s.k).length : null })),
        };
      });
  };
  dash.calc('mtg_depth', {
    title: 'Meeting frequency stages, Priority 1',
    description: 'B2B prospects at Priority 1 now. For each stage (Never Met, Met Once, Twice, Thrice, 4+): prospects in it now; unique prospects who newly entered it today, this week (Monday start) and this calendar month (Central time); the count on the same day last month with the change since; and the count at the end of each of the last 12 weeks. Never Met is entered on the day Zoho created the contact; each later stage on the day of the meeting that reached it.',
    inputs: ['mtg_people'],
    fn: (everyone) => mtgDepthOf(everyone.filter((p) => p.priority === MTG_PRIORITY)),
  });

  /* Business from referral partners (Mack, Oct 28, 2026): client deals whose Referred By Contact or Referred By Account is
     set, split Founder Network (the referring contact's Relationship Type) against other partners, and Open (any stage but
     Closed, Closed Lost, Closed Lost to Competition) against Closed Won and Closed Lost. Partner agreement deals (Reseller/
     Referral Partner, Platform Provider) are left out by the query, since their Referred By is the partner themselves. */
  const RB_LOST = ['Closed Lost', 'Closed Lost to Competition'];
  const rbStatus = (stage) => (stage === 'Closed' ? 'won' : RB_LOST.includes(stage) ? 'lost' : 'open');
  dash.calc('rb_rows', {
    title: 'Client deals and who referred them',
    description: 'One row per client deal (every Deal Type except Reseller/ Referral Partner and Platform Provider Agreement): name, type, stage, status (open = any stage but Closed, Closed Lost or Closed Lost to Competition; won = Closed; lost = Closed Lost or Closed Lost to Competition), amount where set, the dates Zoho created it and last changed it (Central time), its Closing Date and the effective date it was won (Closing Date when Zoho holds one, otherwise the date the deal entered Closed in Zoho’s own Stage History, otherwise the last-changed date, with won_on_src naming which was used and won_on_est true only for that last resort), the deal’s Commission Details text, its Next Step, account, contact, the Referred By Contact and Referred By Account from the deal’s Commission Details, whether the referrer is Founder Network (the referring contact’s Relationship Type), and whether a referrer is recorded at all.',
    inputs: ['rb_deals', 'deal_stage_history'],
    fn: (rb_deals, deal_stage_history) => {
      /* When a deal entered Closed, from Zoho's own Stage History (module DealHistory). Each history row is one stage
         occupancy: Modified_Time is when the deal ENTERED that Stage, and Moved_To__s names where it went next, so the
         row with Stage Closed and no Moved_To__s is the one that still stands. This beats Modified_Time on the deal,
         which moves on any edit and was dragging deals closed back in June into the current month. A deal that went
         Closed, reopened and closed again has several Closed rows; the latest standing one wins. */
      const enteredClosed = new Map();
      deal_stage_history.forEach((h) => {
        if (String(h.Stage || '') !== 'Closed' || h.Moved_To__s || !h.Potential_Name_id || !h.Modified_Time) return;
        const k = String(h.Potential_Name_id);
        const at = String(h.Modified_Time);
        if (!enteredClosed.has(k) || at > enteredClosed.get(k)) enteredClosed.set(k, at);
      });
      return rb_deals.map((d) => {
      const by = d.Referred_By_Contact || null;
      const byAcct = d.Referred_By_Account || null;
      const rel = String(d['Referred_By_Contact.Relationship_Type'] || '');
      /* Closing_Date first (nobody fills it today, but it takes over with no code change), then the Stage History entry
         time, then Modified_Time as a last resort for a deal closed before stage tracking began (Feb 17, 2026 in this
         org — no deal in the CRM today falls there). won_on_est stays true only for that last case, so a page warns on
         a guess and not on a recorded fact; won_on_src names which of the three this row used. */
      const closing = d.Closing_Date ? String(d.Closing_Date).slice(0, 10) : null;
      const modified = d.Modified_Time ? ctDate(d.Modified_Time) : null;
      const entered = enteredClosed.has(String(d.id)) ? ctDate(enteredClosed.get(String(d.id))) : null;
      return {
        id: String(d.id), deal: d.Deal_Name || 'Deal', type: d.Deal_Type || 'No Deal Type', stage: d.Stage || null, status: rbStatus(d.Stage),
        closing, won_on: closing || entered || modified, won_on_est: !closing && !entered,
        won_on_src: closing ? 'Closing Date' : entered ? 'Zoho Stage History' : 'last changed (no stage history)',
        amount: Number(d.Amount) > 0 ? Number(d.Amount) : null, created: d.Created_Time ? ctDate(d.Created_Time) : null, modified, commission_terms: String(d.Commission_Details || '').trim() || null,
        next_step: String(d.Next_Step || '').trim() || null,
        account: d.Account_Name || null, account_id: d.Account_Name_id ? String(d.Account_Name_id) : null,
        contact: d.Contact_Name || null, contact_id: d.Contact_Name_id ? String(d.Contact_Name_id) : null,
        by, by_id: d.Referred_By_Contact_id ? String(d.Referred_By_Contact_id) : null,
        by_account: byAcct, by_account_id: d.Referred_By_Account_id ? String(d.Referred_By_Account_id) : null,
        referred: Boolean(by || byAcct), fn: /founder network/i.test(rel),
      };
      });
    },
  });

  /* B2B partner meetings: every prospect with a completed meeting (mtg_people) and the Referral Partner deals linked to
     them by the deal's Contact Name. A Referral Partner deal on their company but linked to another contact, or to no
     contact, doesn't count; it is shown on the row so the link can be fixed. */
  /* Deals of another type that the team has decided count as the partner's Referral Partner deal (deal ID: why). Each one
     is shown on its row as an exception, so the page and Zoho can be told apart. */
  const PM_RP_EXCEPTIONS = new Map([
    ['6988700000010324021', 'counted as the Referral Partner deal by the team’s decision (Oct 23, 2026)'],
  ]);
  dash.calc('b2b_partner_deals', {
    title: 'Met B2B prospects and their Referral Partner deals',
    description: 'One row per B2B prospect with at least one meeting held (Zoho Meeting Status Completed with start time passed, or a past uncancelled meeting on a team Outlook calendar): most recent meeting, Assigned, the Referral Partner deals whose Contact Name is this person (created), any Referral Partner deal on their company that is linked to someone else or to no contact (not counted, shown for fixing), and, when they have no Referral Partner deal, the deals of another type (Platform Provider, client work) linked to them or on their company (other true), which take them off the not-created list.',
    inputs: ['mtg_people', 'deals_tagged'],
    fn: (mtg_people, deals_tagged) => {
      const isRp = (d) => d.kind === 'Partnership' || PM_RP_EXCEPTIONS.has(String(d.id));
      const rp = deals_tagged.filter(isRp);
      const otherByContact = new Map();
      const otherByAccount = new Map();
      deals_tagged.filter((d) => !isRp(d)).forEach((d) => {
        if (d.contact_id) { const k = String(d.contact_id); if (!otherByContact.has(k)) otherByContact.set(k, []); otherByContact.get(k).push(d); }
        if (d.account_id && !OWN_CO.test(String(d.account || ''))) { const k = String(d.account_id); if (!otherByAccount.has(k)) otherByAccount.set(k, []); otherByAccount.get(k).push(d); }
      });
      const byContact = new Map();
      const byAccount = new Map();
      rp.forEach((d) => {
        if (d.contact_id) { const k = String(d.contact_id); if (!byContact.has(k)) byContact.set(k, []); byContact.get(k).push(d); }
        if (d.account_id) { const k = String(d.account_id); if (!byAccount.has(k)) byAccount.set(k, []); byAccount.get(k).push(d); }
      });
      const brief = (d) => ({ id: String(d.id), deal: d.deal || 'Referral Partner deal', stage: d.stage || null, contact: d.contact || null, exception: PM_RP_EXCEPTIONS.get(String(d.id)) || null });
      return mtg_people.filter((p) => p.n > 0).map((p) => {
        const mine = (byContact.get(p.id) || []).map(brief);
        const mineIds = new Set(mine.map((d) => d.id));
        const named = String(p.name || '').trim().toLowerCase();
        const companyOnly = [...new Map([
          ...(p.account_id ? byAccount.get(String(p.account_id)) || [] : []),
          ...(named.includes(' ') ? rp.filter((d) => !d.contact_id && String(d.deal || '').toLowerCase().includes(named)) : []),
        ].filter((d) => !mineIds.has(String(d.id))).map((d) => [String(d.id), d])).values()].map(brief);
        const otherRaw = mine.length || companyOnly.length ? [] : [...(otherByContact.get(p.id) || []), ...(p.account_id && !OWN_CO.test(String(p.account || '')) ? otherByAccount.get(String(p.account_id)) || [] : [])];
        const other = [...new Map(otherRaw.map((d) => [String(d.id), d])).values()].map((d) => ({ ...brief(d), type: d.deal_type || 'Not set' }));
        return { id: p.id, name: p.name, account: p.account, account_id: p.account_id, assigned: p.assigned, first: p.days[0] || null, last: p.last, next: p.next || null, meetings: p.n, deals: mine, company_deals: companyOnly, other_deals: other, created: mine.length > 0, other: other.length > 0 };
      });
    },
  });

  /* Referral Partner deals at Closed (Closed Won) and the meetings it took to sign each partner. A partner counts once
     their Referral Partner Agreement is signed in Zoho Sign (any signed copy, matched by the deal's Contact Name, else
     its Account); meetings are days with a meeting held (mtg_people) up to and including the signing day. */
  const RW_OWN = /tech\s*-?\s*transpire|true\s*lean/i;
  dash.calc('rp_signed', {
    title: 'Signed Referral Partners and meetings before signing',
    description: 'One row per partner with a Referral Partner deal at Closed: Founder Network or not (the contact’s Relationship Type), whether the Referral Partner Agreement is signed in Zoho Sign and when, the days with a meeting held up to and including the signing day (Zoho Completed, team Outlook calendar, Fireflies), and why the meeting history may be incomplete. Rows with signed false are Closed deals without a signed agreement and are not counted.',
    inputs: ['deals', 'deals_tagged', 'sign_docs', 'mtg_people'],
    fn: (deals, deals_tagged, sign_docs, mtg_people) => {
      const raw = new Map(deals.map((d) => [String(d.id), d]));
      const mtg = new Map(mtg_people.map((m) => [String(m.id), m]));
      const docs = sign_docs.filter((d) => /referral/i.test(d.Name || '') && !/recalled|draft/i.test(String(d.zohosign__Document_Status || '')) && !RW_OWN.test(d.zohosign__Account || ''));
      const isSigned = (d) => /signed|completed/i.test(String(d.zohosign__Document_Status || ''));
      const agreementFor = (contactId, accountId, nameHint) => {
        const mine = docs.filter((d) => (contactId && String(d.zohosign__Contact_id) === contactId) || (!contactId && accountId && String(d.zohosign__Account_id) === accountId));
        if (!mine.length && contactId && accountId) mine.push(...docs.filter((d) => !d.zohosign__Contact_id && String(d.zohosign__Account_id) === accountId));
        if (!mine.length && !contactId && nameHint) mine.push(...docs.filter((d) => d.zohosign__Contact && nameHint.includes(String(d.zohosign__Contact).toLowerCase())));
        /* A signed copy attached by hand (Nov 30, 2026: Spur Q Labs, Wally Potts) has no Date Completed; the day it was
           added to Zoho Sign stands in, so meetings before signing still count. */
        const doneOn = (d) => String(d.zohosign__Date_Completed || d.Created_Time || '').slice(0, 10);
        const signed = mine.filter(isSigned).sort((a, b) => doneOn(a).localeCompare(doneOn(b)));
        if (signed.length) return { state: 'Signed', on: doneOn(signed[0]) || null, doc_id: String(signed[0].id), sent: signed[0].zohosign__Date_Sent || null, contact: signed[0].zohosign__Contact || null };
        const newest = mine.slice().sort((a, b) => String(b.zohosign__Date_Sent || '').localeCompare(String(a.zohosign__Date_Sent || '')))[0];
        /* Any other signed document on their record (a copy attached under a name with no "referral" in it), named in
           the fix so a misfiled agreement is found rather than chased (Hemang, Dec 4, 2026). */
        const other = contactId ? sign_docs.filter((d) => String(d.zohosign__Contact_id) === contactId && isSigned(d) && !/referral/i.test(d.Name || '') && !/^akhani/i.test(d.Name || '')).map((d) => String(d.Name || 'Untitled')) : [];
        return newest ? { other, state: String(newest.zohosign__Document_Status || 'Not signed'), on: null, doc_id: String(newest.id), sent: newest.zohosign__Date_Sent || null, contact: newest.zohosign__Contact || null } : { other, state: 'None in Zoho Sign', on: null, doc_id: null, sent: null, contact: null };
      };
      const byPartner = new Map();
      deals_tagged.filter((d) => d.kind === 'Partnership' && d.stage === 'Closed').forEach((d) => {
        const r = raw.get(String(d.id)) || {};
        const cid = d.contact_id ? String(d.contact_id) : null;
        const aid = d.account_id && !RW_OWN.test(d.account || '') ? String(d.account_id) : null;
        const m = cid ? mtg.get(cid) : null;
        const ag = agreementFor(cid, aid, cid ? null : `${d.deal || ''} ${d.account || ''}`.toLowerCase());
        const signed = ag.state === 'Signed';
        const before = signed && m ? (m.sources || []).filter((x) => x.day <= ag.on) : [];
        const gaps = [];
        if (!cid) gaps.push('The deal has no Contact Name, so meetings can’t be matched');
        else if (!m) gaps.push('Not a B2B campaign contact, so calendars and recordings weren’t checked');
        else {
          const unmarked = (m.unmarked || []).filter((u) => !signed || u.day <= ag.on);
          if (unmarked.length) gaps.push(`${unmarked.length} past Zoho meeting${unmarked.length === 1 ? '' : 's'}${signed ? ' before signing' : ''} still ${[...new Set(unmarked.map((u) => u.status))].join(' or ')} (${unmarked.map((u) => new Date(u.day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })).join(', ')}) that no calendar or recording confirms`);
          if (!m.cal_checked) gaps.push('Team Outlook calendars weren’t searched for them');
        }
        const row = {
          key: cid || 'd' + d.id, deal_id: String(d.id), deal: d.deal || 'Referral Partner deal',
          contact_id: cid, name: d.contact || ag.contact || d.account || d.deal || 'No contact', fn: cid ? CC_RULES.isFN(r['Contact_Name.Relationship_Type']) : null,
          account: m && m.account && !RW_OWN.test(m.account) ? m.account : aid ? d.account : null,
          account_id: m && m.account_id && !RW_OWN.test(m.account || '') ? String(m.account_id) : aid,
          signed, agreement: ag.state, other_signed: ag.other || [], signed_on: ag.on, doc_id: ag.doc_id, sent: ag.sent,
          meetings: before.length, meeting_days: before, gaps,
        };
        const prev = byPartner.get(row.key);
        if (!prev || (row.signed && (!prev.signed || row.signed_on < prev.signed_on))) byPartner.set(row.key, row);
      });
      return [...byPartner.values()].sort((a, b) => Number(b.signed) - Number(a.signed) || String(a.name).localeCompare(String(b.name)));
    },
  });

  /* Account gaps: a Referral Partner deal needs an Account in Zoho, so every B2B prospect at Priority 1 or with any meeting
     (completed, scheduled or not marked) should have one. Our own company as the Account counts as none. Do Not Contact
     records are left out: no deal will follow. Separately, Referral Partner deals linked to a prospect whose Account is
     missing, ours, or not the prospect's. */
  const OWN_CO = /tech\s*-?\s*transpire|true\s*lean/i;
  dash.calc('b2b_account_gaps', {
    title: 'B2B prospects and deals with a missing or wrong Account',
    description: 'Rows of kind "no_account": B2B prospects (not Do Not Contact) at Priority 1 or with at least one meeting in Zoho (completed, scheduled, or past and not marked Completed, or counted in Total Meetings) whose contact has no Account, or has our own company as its Account; with why they are in the list, meetings, next scheduled meeting, Assigned and any Referral Partner deal. Rows of kind "wrong_deal": Referral Partner deals linked to a B2B prospect whose deal Account is missing, is our own company, or is neither the contact\'s Account nor one of their Other Accounts (including a contact with no Account).',
    inputs: ['b2b_people', 'mtg_people', 'deals_tagged', 'other_links'],
    fn: (b2b_people, mtg_people, deals_tagged, other_links) => {
      const mtg = new Map(mtg_people.map((m) => [m.id, m]));
      /* Other Accounts (multi-select lookup on Contacts, Oct 28, 2026): a deal on any of the contact's other companies is
         on the right Account. */
      const others = new Map();
      other_links.forEach((l) => { const c = l.Other_Contacts_id ? String(l.Other_Contacts_id) : null; const a = l.Other_Accounts_id ? String(l.Other_Accounts_id) : null; if (!c || !a) return; if (!others.has(c)) others.set(c, new Set()); others.get(c).add(a); });
      const rp = deals_tagged.filter((d) => d.kind === 'Partnership');
      const byContact = new Map();
      rp.forEach((d) => { if (!d.contact_id) return; const k = String(d.contact_id); if (!byContact.has(k)) byContact.set(k, []); byContact.get(k).push(d); });
      const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const loose = new Map();
      rp.filter((d) => !d.contact_id && d.account).forEach((d) => { const k = norm(d.account); if (!loose.has(k)) loose.set(k, []); loose.get(k).push(d); });
      const own = (name) => OWN_CO.test(String(name || ''));
      const brief = (d) => ({ id: String(d.id), deal: d.deal || 'Referral Partner deal', stage: d.stage || null, account: d.account || null, account_id: d.account_id ? String(d.account_id) : null });
      const out = [];
      b2b_people.forEach((p) => {
        const m = mtg.get(p.id) || { n: 0, next: null, unmarked: [], last: null, assigned: null };
        const accOk = Boolean(p.account_id) && !own(p.account);
        const deals = (byContact.get(p.id) || []).map(brief);
        if (!p.dnc) {
          const why = [];
          if (p.priority === '1') why.push('Priority 1');
          if (m.n) why.push(`${m.n} meeting${m.n === 1 ? '' : 's'} held`);
          if (m.next) why.push('meeting scheduled');
          if (m.unmarked.length) why.push(`${m.unmarked.length} past meeting${m.unmarked.length === 1 ? '' : 's'} not marked Completed`);
          if (!m.n && !m.next && !m.unmarked.length && p.met_zoho > 0) why.push(`Zoho counts ${p.met_zoho} meeting${p.met_zoho === 1 ? '' : 's'}`);
          if (why.length && !accOk && !(window.CC_GAP_SKIP && window.CC_GAP_SKIP(p.id))) {
            out.push({
              kind: 'no_account', key: 'n' + p.id, id: p.id, name: p.name, priority: p.priority, why,
              account: p.account_id ? p.account : null, account_id: p.account_id || null, own_account: Boolean(p.account_id) && own(p.account),
              meetings: m.n, last: m.last || null, next: m.next || null, unmarked: m.unmarked.length, assigned: m.assigned || null,
              deals, loose: (loose.get(norm(p.name)) || []).map(brief),
            });
          }
        }
        deals.forEach((d) => {
          let problem = null;
          if (!d.account_id) problem = 'Deal has no Account';
          else if (own(d.account)) problem = 'Deal is on our own company';
          else if (!accOk) problem = p.account_id ? 'Contact’s Account is our own company' : 'Contact has no Account';
          else if (String(d.account_id) !== String(p.account_id) && !(others.get(p.id) || new Set()).has(String(d.account_id))) problem = 'Deal and contact are on different Accounts';
          if (!problem) return;
          out.push({
            kind: 'wrong_deal', key: 'd' + d.id + '|' + p.id, id: p.id, name: p.name, priority: p.priority, problem,
            account: p.account_id ? p.account : null, account_id: p.account_id || null, deal: d, assigned: m.assigned || null,
          });
        });
      });
      return out;
    },
  });

  /* ---------- view ---------- */
  const root = document.querySelector('#b2-root');
  if (!root) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const intF = (v) => Number(v || 0).toLocaleString('en-US');
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '—');
  const link = (module, id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };
  const dayF = (s) => { const d = new Date(String(s).slice(0, 10) + 'T00:00:00Z'); return d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  const state = (ids) => { const st = ids.map((id) => dash.data(id).status); if (st.some((s) => s === 'loading')) return 'loading'; return st.every((s) => s === 'ok') ? 'ok' : 'error'; };
  const rows = (id) => { const d = dash.data(id); return d.status === 'ok' ? d.data || [] : []; };
  /* CRM owner (Zoho Assigned) for any B2B contact, from mtg_people, which carries every prospect. */
  let asgSrc = null; let asgMap = new Map();
  const assignedOf = (id) => {
    const src = rows('mtg_people');
    if (src !== asgSrc) { asgSrc = src; asgMap = new Map(src.map((r) => [String(r.id), r.assigned || null])); }
    return asgMap.get(String(id)) || 'Not assigned';
  };
  const sopBtn = (n, label) => { const b = el('button', 'cc-b2-sop', label || 'SOP ' + n); b.type = 'button'; b.dataset.sop = n; return b; };

  const SOPS = [
    ['1', 'Add and select a partner prospect', 'When you add someone to B2B, or work the Monday queue.', ['Check Zoho for the person and the company first. Never create a duplicate.', 'Fill company, title and source: Founder Network or Researched.', 'Founder network: set the starting stage the rules allow and write the reason. Researched: leave at P5 for the Monday queue.', 'From the Monday queue: select with one line of evidence per fit question and set P3, or skip and record the reason.'], null, 'The record is complete and the stage matches the rules.', 'The person works for a competitor or an existing client, or another rep already owns them.'],
    ['2', 'First outreach', 'A Priority 3 contact has LI Connect empty: no request sent yet.', ['Read their profile and company. Note one problem their clients deal with.', 'Send the connection note, or a message if you are already connected.', 'In Zoho, set LI Connect to Requested, or log the message.', 'Never send a second request while one is pending.'], 'Hi {first name}, your clients in {industry} seem to be wrestling with {problem}. I work on that side of things and would like to compare notes. Glad to connect.', 'The request or message is sent and recorded.', 'You are unsure whether someone already contacted them.'],
    ['3', 'Reply and follow up', 'They wrote back, or a follow-up task is due.', ['Read the whole thread and the Zoho notes.', 'Answer their actual point first, in a few lines. No sales pitch.', 'If they want to talk, use SOP 4.', 'Close the task, log the message and set the next task with a due date.'], null, 'Your reply is sent and the next task exists.', 'They ask about commission, exclusivity or agreement terms.'],
    ['4', 'Ask for a first meeting', 'A two-way conversation has started (P1) and no meeting has been asked for.', ['Send the approved booking link with the message below.', 'Log that you asked, and set a check-in task on the approved cadence.'], "Would a 20-minute call help? I'd like to hear which client problems come up most for you, and see whether we can help each other. Here's my booking link.", 'The link is sent and a check-in task exists.', 'They want to bring someone else, or talk terms first.'],
    ['5', 'Send and follow up on the agreement', 'After a meeting where the partner said yes to discussing a partnership, or an agreement is waiting.', ['Send the approved referral agreement through Zoho Sign with the company overview.', 'Move the partnership deal to Proposals.', 'Set a follow-up task on the approved cadence.'], null, 'The agreement is out (or signed) and the deal stage matches.', 'The partner asks for changes to the agreement.'],
    ['6', 'Introductions and partner updates', 'A signed partner has not introduced anyone yet, a partner introduces a client, or a referred deal changes stage.', ['No introduction yet: name one client problem we solve that their clients have, and ask whether anyone comes to mind.', 'An introduction: create the client deal and fill Referred By with the partner. A partnership deal never refers itself.', 'When the referred deal moves, send one short update. No internal detail, no request for their time.'], "Quick update on {client}: we've {met them / sent a proposal / started work}. Thanks again for the introduction.", 'Referred By is filled and the update is logged.', 'You are unsure which partner made the introduction.'],
    ['7', 'Log a meeting', 'On the day of the meeting.', ['Check whether the booking tool already created it. Do not add it twice.', 'Write the outcome the same day.', 'Change the stage only if the partner stated interest. A meeting alone never moves the stage.'], null, 'The outcome is in Zoho the same day.', 'The meeting raised commercial questions you cannot answer.'],
    ['8', 'Pause or close a prospect', 'No response after the approved cadence, they ask to stop, or they are not a fit.', ['Move the stage back, or close it out, with a reason.', 'Tick Do Not Contact if they asked you to stop.', 'Cancel open tasks that no longer apply.'], null, 'Nothing remains open on the contact.', 'Two reps claim the same contact.'],
  ];

  const card = (id, title, sub, extra) => {
    const c = el('article', 'cc-card' + (extra ? ' ' + extra : ''));
    c.id = id;
    const h = el('div', 'cc-card-head');
    h.append(el('h3', null, title));
    if (sub) h.append(el('p', null, sub));
    c.append(h);
    return c;
  };

  /* Static structure, built once. */
  root.replaceChildren();
  const mt3 = el('section', 'cc-card cc-mt3');
  mt3.id = 'b2-mt3';
  mt3.setAttribute('aria-labelledby', 'b2-mt3-title');
  const mt3Head = el('div', 'cc-b2-scorehead');
  const mt3TitleBox = el('div');
  const mt3Title = el('h2', null, 'Partner meetings: 3 a weekday');
  mt3Title.id = 'b2-mt3-title';
  const mt3Asof = el('span');
  const mt3Sub = el('p', 'cc-b2-insight');
  mt3Sub.append(document.createTextNode('Meetings with B2B prospects at Priority 1 or 99, one per prospect per day. '), mt3Asof);
  mt3TitleBox.append(mt3Title, mt3Sub);
  mt3Head.append(mt3TitleBox);
  const mt3Body = el('div', 'cc-mt3-body');
  const mt3List = el('div', 'cc-mt3-list');
  mt3List.id = 'b2-mt3-list';
  mt3List.hidden = true;
  mt3.append(mt3Head, mt3Body);
  const pf = el('section', 'cc-card cc-pf');
  pf.id = 'b2-pf';
  pf.setAttribute('aria-labelledby', 'b2-pf-title');
  const pfHead = el('div', 'cc-b2-scorehead');
  const pfTitleBox = el('div');
  const pfTitle = el('h2', null, 'Partner Funnel Overview');
  pfTitle.id = 'b2-pf-title';
  pfTitleBox.append(pfTitle, el('p', 'cc-b2-insight', 'Campaign: May 2026 - 100 B2B. Every tagged contact by Priority, Priority 9 and 11 included.'));
  const pfReset = el('button', 'cc-go cc-pf-reset', 'Reset view');
  pfReset.type = 'button';
  pfReset.title = 'Clear the highlighted priority and show the whole funnel';
  pfReset.addEventListener('click', () => {
    if (!pfPick) return;
    pfPick = null;
    if (drill.dataset.from === 'pf') drill.hidden = true;
    drawPf();
    pf.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  /* Labeled for what it is, not "SOP" (Mack, Nov 12, 2026). He went looking for what the Priorities mean, found them
     only after hunting, and decided against printing them inline here: "یہ بہت کراؤڈڈ ہو جائے گا... لنک ہی دے دو". A
     findable link in the first section's header is the whole ask. */
  const pfSop = el('a', 'cc-b2-soplink', 'Priority definitions');
  pfSop.href = PF_SOP_URL; pfSop.target = '_blank'; pfSop.rel = 'noopener'; pfSop.title = 'B2B Priority Definition: what each Priority means';
  pfSop.setAttribute('aria-label', 'SOP: B2B Priority Definition (opens in a new tab)');
  pfHead.append(pfTitleBox, pfReset, pfSop);
  const pfBody = el('div', 'cc-pf-body');
  const pfNote = el('p', 'cc-b2-insight cc-pf-note');
  pf.append(pfHead, pfBody, pfNote);
  const score = el('section', 'cc-card cc-b2-score');
  score.id = 'b2-score';
  score.setAttribute('aria-labelledby', 'b2-score-title');
  const scoreHead = el('div', 'cc-b2-scorehead');
  const scoreTitle = el('h2', null, 'New B2B partners added to Zoho');
  scoreTitle.id = 'b2-score-title';
  const sopLink = el('a', 'cc-b2-soplink', 'SOP');
  sopLink.href = ADD_SOP_URL; sopLink.target = '_blank'; sopLink.rel = 'noopener'; sopLink.title = 'B2B partner acquisition SOP: how to find and add partners';
  sopLink.setAttribute('aria-label', 'SOP: how to find and add partners (opens in a new tab)');
  const scoreState = el('span', 'cc-b2-state');
  scoreHead.append(scoreTitle, scoreState, sopLink);
  const scoreBody = el('div', 'cc-b2-scorebody');
  const scoreFoot = el('p', 'cc-b2-insight cc-b2-scorefoot');
  score.append(scoreHead, scoreBody, scoreFoot);

  const p3 = el('section', 'cc-card cc-p3');
  p3.id = 'b2-p3';
  p3.setAttribute('aria-labelledby', 'b2-p3-title');
  const p3Head = el('div', 'cc-b2-scorehead');
  const p3TitleBox = el('div');
  const p3Title = el('h2', null, 'Priority 3 — Relationship development');
  p3Title.id = 'b2-p3-title';
  p3TitleBox.append(p3Title, el('p', 'cc-b2-insight', 'Build relationships with selected B2B partner prospects.'));
  const p3Sop = el('a', 'cc-b2-soplink', 'SOP');
  p3Sop.href = P3_SOP_URL; p3Sop.target = '_blank'; p3Sop.rel = 'noopener'; p3Sop.title = 'Priority 3 relationship-development SOP';
  p3Head.append(p3TitleBox, p3Sop);
  const p3Grid = el('div', 'cc-p3-grid');
  const p3Note = el('p', 'cc-b2-insight cc-p3-note');
  const p3Owners = el('div', 'cc-pm-owners');
  p3.append(p3Head, p3Owners, p3Grid, p3Note);
  const na = el('section', 'cc-card cc-na');
  na.id = 'b2-na';
  na.setAttribute('aria-labelledby', 'b2-na-title');
  const naHead = el('div', 'cc-b2-scorehead');
  const naTitleBox = el('div');
  const naTitle = el('h2', null, 'Priority 1 and met partners without an Account');
  naTitle.id = 'b2-na-title';
  naTitleBox.append(naTitle, el('p', 'cc-b2-insight', 'A Referral Partner deal can only be created in Zoho on an Account, so every Priority 1 partner and everyone we have a meeting with needs one.'));
  const naState = el('span', 'cc-b2-state');
  const naSop = el('a', 'cc-b2-soplink', 'SOP');
  naSop.href = PM_SOP_URL; naSop.target = '_blank'; naSop.rel = 'noopener'; naSop.title = 'SOP 002: Referral Partner deal creation in Zoho';
  naSop.setAttribute('aria-label', 'SOP 002: Referral Partner deal creation (opens in a new tab)');
  naHead.append(naTitleBox, naState, naSop);
  const naTiles = el('div', 'cc-na-tiles');
  naTiles.setAttribute('role', 'group');
  naTiles.setAttribute('aria-label', 'Account gaps');
  const naList = el('div', 'cc-b2-wrap cc-na-list');
  naList.id = 'b2-na-list';
  naList.hidden = true;
  const naNote = el('p', 'cc-b2-insight cc-na-note');
  na.append(naHead, naTiles, naList, naNote);
  const head = el('div', 'cc-b2-head');
  const t = el('div', 'cc-wi-title');
  t.append(el('h2', null, 'B2B'), el('p', null, 'What the B2B referral-partner campaign needs next, who to work today, and how to do it right.'));
  const verdict = el('p', 'cc-b2-verdict');
  verdict.id = 'b2-verdict';
  head.append(t, verdict);
  const tiles = el('div', 'cc-b2-tiles');
  tiles.id = 'b2-tiles';
  const grid1 = el('div', 'cc-grid');
  const funnelCard = card('b2-funnel', 'From prospect to introduction', 'Each step counted on its own from Zoho. Select a step to list the people in it.');
  const funnelBody = el('div', 'cc-b2-funnel');
  const funnelNote = el('p', 'cc-b2-insight');
  funnelCard.append(funnelBody, funnelNote);
  const stepsCard = card('b2-steps', 'What to do next', 'Worked out from today’s data, most urgent first. Select a step for its list.');
  const stepsBody = el('ol', 'cc-b2-steps');
  stepsCard.append(stepsBody);
  /* the steps stand on their own and the funnel sits beside where meetings come from, so each can take its place in the
     tab's three views (b2b-work.js, Dec 24, 2026) */
  const nextCard = card('b2-next', 'Do this next', 'The first item in today’s queue, with everything needed to do it right.', 'cc-b2-nextcard');
  const nextBody = el('div', 'cc-b2-nextbody');
  nextCard.append(nextBody);
  const queueCard = card('b2-queue', 'Today’s queue', 'In order: replies (newest first), follow-ups, agreements, meeting asks, first introductions, stalled deals. Each is checked against the latest message either way by email, on LinkedIn and on WhatsApp, every time the page updates. Select a row to make it the next action; tick it when the work is done.');
  const queueTools = el('div', 'cc-tools cc-b2-chips');
  const queueBody = el('div', 'cc-b2-wrap');
  queueCard.append(queueTools, queueBody);
  const mailCard = card('b2-mail', 'Email with B2B prospects', 'From the team’s mailboxes, matched to Zoho by email address. Only dates and counts are kept; no subjects or message text.');
  const mailStats = el('div', 'cc-b2-mstats');
  const mailWeeks = el('div', 'cc-b2-mweeks');
  const mailKey = el('p', 'cc-b2-mkey');
  const mailTools = el('div', 'cc-tools cc-b2-chips');
  const mailBody = el('div', 'cc-b2-wrap');
  const mailNote = el('p', 'cc-b2-insight');
  const mailFoot = el('p', 'cc-b2-mfoot');
  mailCard.append(mailStats, mailWeeks, mailKey, mailNote, mailTools, mailBody, mailFoot);
  const liCard = card('b2-li', 'LinkedIn with B2B prospects', 'From Mack’s LinkedIn data export, matched to Zoho by LinkedIn profile. Each conversation was read once and given a status and a short note; message text isn’t kept.');
  const liPeriodBar = el('div', 'cc-tools cc-b2-chips');
  const liStats = el('div', 'cc-b2-mstats');
  /* which figures are live and which are as old as Mack's export (Dec 17, 2026) */
  const liSrc = el('p', 'cc-b2-insight cc-b2-lisrc');
  const liNote = el('p', 'cc-b2-insight');
  const liTools = el('div', 'cc-tools cc-b2-chips');
  const liBody = el('div', 'cc-b2-wrap');
  const liFoot = el('p', 'cc-b2-mfoot');
  liCard.append(liPeriodBar, liSrc, liStats, liNote, liTools, liBody, liFoot);
  const mtg = el('section', 'cc-card cc-mt');
  mtg.id = 'b2-mtg';
  mtg.setAttribute('aria-labelledby', 'b2-mtg-title');
  const mtgHead = el('div', 'cc-b2-scorehead');
  const mtgTitleBox = el('div');
  const mtgTitle = el('h2', null, 'P1 Meeting Frequency & Relationship Depth');
  mtgTitle.id = 'b2-mtg-title';
  mtgTitleBox.append(mtgTitle, el('p', 'cc-b2-insight', 'Priority 1 partners (two-way conversation): how often we have met each. Meetings come from Zoho and the team’s Outlook calendars. Who to talk to next is right above.'));
  mtgHead.append(mtgTitleBox);
  const mtgPath = el('div', 'cc-mt-path');
  const mtgBar = el('ol', 'cc-mt-bar');
  mtgBar.setAttribute('aria-label', 'Relationship stages, earliest first');
  const mtgCap = el('div', 'cc-mt-cap');
  mtgCap.append(el('span', null, 'Earlier in relationship'), el('span', null, 'Stronger relationship depth →'));
  mtgPath.append(mtgCap);
  const mtgGap = el('div', 'cc-mt-gap');
  mtgGap.hidden = true;
  const mtgGrid = el('div', 'cc-mt-grid');
  const mtgNote = el('p', 'cc-b2-insight cc-mt-note');
  const plan = el('section', 'cc-card cc-mp');
  plan.id = 'b2-mp';
  plan.setAttribute('aria-labelledby', 'b2-mp-title');
  const planHead = el('div', 'cc-b2-scorehead');
  const planTitleBox = el('div');
  const planTitle = el('h2', null, 'Who to talk to next');
  planTitle.id = 'b2-mp-title';
  planTitleBox.append(planTitle, el('p', 'cc-b2-insight', 'Priority 1 partners, from Zoho, the team’s Outlook calendars, email, LinkedIn and Zoho Sign: where each partner stands, with one next step per person. Select a count to list the people; select it again to close.'));
  planHead.append(planTitleBox);
  const planTiles = el('div', 'cc-mp-tiles');
  planTiles.setAttribute('role', 'group');
  planTiles.setAttribute('aria-label', 'Where each partner stands');
  const planList = el('div', 'cc-b2-wrap cc-mp-list');
  planList.id = 'b2-mp-list';
  planList.hidden = true;
  const planOwners = el('div', 'cc-pm-owners');
  const planGap = el('p', 'cc-b2-insight cc-mp-gap');
  planGap.hidden = true;
  plan.append(planHead, planOwners, planTiles, planList, planGap);
  const mtgOwners = el('div', 'cc-pm-owners');
  mtg.append(mtgHead, mtgOwners, mtgGap, mtgGrid, mtgPath, mtgNote);
  const br = el('section', 'cc-card cc-br');
  br.id = 'b2-br';
  br.setAttribute('aria-labelledby', 'b2-br-title');
  const brHead = el('div', 'cc-b2-scorehead');
  const brTitleBox = el('div');
  const brTitle = el('h2', null, 'Partner meeting briefs');
  brTitle.id = 'b2-br-title';
  brTitleBox.append(brTitle, el('p', 'cc-b2-insight', 'For every B2B partner we have met on a recorded call: what we talked about, what is still open, what to ask, and how to drive the next meeting. Written from the Fireflies summaries; check the recording before quoting anything.'));
  brHead.append(brTitleBox);
  const brTools = el('div', 'cc-br-tools');
  const brSearchLab = el('label', 'cc-b2-searchlab');
  const brSearch = el('input', 'cc-b2-search');
  brSearch.type = 'search'; brSearch.placeholder = 'Search a name, company or topic…'; brSearch.autocomplete = 'off';
  brSearchLab.append(el('span', 'cc-b2-sr', 'Search the briefs'), brSearch);
  const brCount = el('span', 'cc-br-count');
  brTools.append(brSearchLab, brCount);
  const brBody = el('div', 'cc-br-list');
  br.append(brHead, brTools, brBody);
  br.hidden = Boolean(window.CC_MAIL_PRIVATE);
  const pmCard = el('section', 'cc-card cc-pm');
  pmCard.id = 'b2-pm';
  pmCard.setAttribute('aria-labelledby', 'b2-pm-title');
  const pmHead = el('div', 'cc-b2-scorehead');
  const pmTitleBox = el('div');
  const pmTitle = el('h2', null, 'B2B Deals Created');
  pmTitle.id = 'b2-pm-title';
  pmTitleBox.append(pmTitle, el('p', 'cc-b2-insight', 'Campaign: May 2026 - 100 B2B. Every partner we have met should have a Referral Partner deal in Zoho.'));
  const pmSop = el('a', 'cc-b2-soplink', 'SOP');
  pmSop.href = PM_SOP_URL; pmSop.target = '_blank'; pmSop.rel = 'noopener'; pmSop.title = 'SOP 002: Referral Partner deal creation in Zoho';
  pmSop.setAttribute('aria-label', 'SOP 002: how to create a Referral Partner deal (opens in a new tab)');
  const pmCrm = el('a', 'cc-sop-btn cc-crm-btn');
  pmCrm.href = PM_DEALS_URL; pmCrm.target = '_blank'; pmCrm.rel = 'noopener'; pmCrm.title = 'Open the Deals board in Zoho CRM';
  pmCrm.setAttribute('aria-label', 'Deals board in Zoho CRM (opens in a new tab)');
  pmCrm.innerHTML = '<svg class="cc-crm-ico" viewBox="0 0 32 32" aria-hidden="true" focusable="false">'
    + '<rect class="cc-crm-board" x="2.5" y="4" width="27" height="24" rx="3.5"/>'
    + '<path class="cc-crm-rule" d="M11.5 8v16.5M20.5 8v16.5"/>'
    + '<rect class="cc-crm-card" x="5" y="8" width="4.5" height="3.6" rx="1"/><rect class="cc-crm-card" x="5" y="13.4" width="4.5" height="3.6" rx="1"/>'
    + '<rect class="cc-crm-card" x="14" y="8" width="4.5" height="3.6" rx="1"/>'
    + '<rect class="cc-crm-card" x="23" y="8" width="4.5" height="3.6" rx="1"/><rect class="cc-crm-card" x="23" y="13.4" width="4.5" height="3.6" rx="1"/>'
    + '<rect class="cc-crm-move" x="5" y="18.8" width="4.5" height="3.6" rx="1"/>'
    + '</svg><span class="cc-b2-sr">Deals in Zoho CRM</span>';
  const pmLinks = el('div', 'cc-link-stack');
  pmLinks.append(pmSop, pmCrm);
  pmHead.append(pmTitleBox, pmLinks);
  const pmBody = el('div', 'cc-pm-body');
  const pmNote = el('p', 'cc-b2-insight cc-pm-note');
  const pmTools = el('div', 'cc-tools cc-b2-chips cc-pm-chips');
  pmTools.setAttribute('role', 'group');
  pmTools.setAttribute('aria-label', 'Period');
  const pmOwners = el('div', 'cc-pm-owners');
  pmCard.append(pmHead, pmOwners, pmBody, pmNote);
  const rw = el('section', 'cc-card cc-rw');
  rw.id = 'b2-rw';
  rw.setAttribute('aria-labelledby', 'b2-rw-title');
  const rwHead = el('div', 'cc-b2-scorehead');
  const rwTitleBox = el('div');
  const rwTitle = el('h2', null, 'Referral Partner Deals — Closed Won');
  rwTitle.id = 'b2-rw-title';
  rwTitleBox.append(rwTitle, el('p', 'cc-b2-insight', 'Referral Partner deals at Closed in Zoho whose agreement is signed in Zoho Sign, by where the partner came from, and how many meetings we held before they signed. Select any number to list the partners.'));
  rwHead.append(rwTitleBox);
  const rwPanel = el('div', 'cc-rw-panel');
  rwPanel.setAttribute('role', 'group');
  rwPanel.setAttribute('aria-label', 'Signed partners by source');
  const rwFlags = el('div', 'cc-rw-flags');
  const rwNote = el('p', 'cc-b2-insight cc-rw-note');
  rw.append(rwHead, rwPanel, rwFlags, rwNote);
  const rb = el('section', 'cc-card cc-rw cc-rb');
  rb.id = 'b2-rb';
  rb.setAttribute('aria-labelledby', 'b2-rb-title');
  const rbHead = el('div', 'cc-b2-scorehead');
  const rbTitleBox = el('div');
  const rbTitle = el('h2', null, 'Business from Referral Partners');
  rbTitle.id = 'b2-rb-title';
  rbTitleBox.append(rbTitle, el('p', 'cc-b2-insight', 'Client deals a partner brought us, from Referred By on the deal in Zoho: Founder Network against other partners, open against closed won and closed lost. Select any number to list the deals.'));
  rbHead.append(rbTitleBox);
  const rbPanel = el('div', 'cc-rw-panel');
  rbPanel.setAttribute('role', 'group');
  rbPanel.setAttribute('aria-label', 'Referred client deals by source');
  const rbFlags = el('div', 'cc-rw-flags');
  const rbNote = el('p', 'cc-b2-insight cc-rw-note');
  rb.append(rbHead, rbPanel, rbFlags, rbNote);
  const monCard = card('b2-monday', 'Priority 3 queue', 'Everyone at Priority 3, grouped by what to do next from LI Connect: untouched first, then connected, then waiting. Within a group, the strongest partner evidence comes first.');
  const monTools = el('div', 'cc-tools cc-b2-chips');
  const monBody = el('div', 'cc-b2-wrap');
  const monMore = el('div', 'cc-tools');
  monCard.append(monTools, monBody, monMore);
  const segCard = card('b2-seg', 'Where meetings and signings come from', 'Share of each group that has met us, and how many signed. It describes the past; it does not prove a cause, and small groups can mislead.');
  const segBody = el('div', 'cc-b2-seg');
  const segNote = el('p', 'cc-b2-insight');
  segCard.append(segBody, segNote);
  const weekCard = card('b2-weeks', 'Meetings with B2B prospects, last 12 weeks', 'Meetings held, one per prospect per day, by the rule the rest of this tab uses: Zoho, the team calendars and recorded calls.');
  const weekBody = el('div', 'cc-b2-weeks');
  const weekNote = el('p', 'cc-b2-insight');
  weekCard.append(weekBody, weekNote);
  grid1.id = 'b2-shape';
  grid1.append(funnelCard, segCard);
  const dqCard = card('b2-dq', 'Data that limits this page', 'Missing data is shown as missing, never as zero. Fix these in Zoho and the counts above become trustworthy.');
  const dqBody = el('ul', 'cc-b2-dq');
  dqCard.append(dqBody);


  const sopCard = card('b2-sops', 'SOP library', 'Drafts, awaiting approval. Timings say “approved cadence” until Mack sets them.');
  const sl = el('label', 'cc-b2-searchlab');
  const sr = el('span', 'cc-b2-sr', 'Search the SOPs');
  const search = el('input', 'cc-b2-search');
  search.type = 'search'; search.placeholder = 'Search: reply, meeting, agreement…'; search.autocomplete = 'off';
  sl.append(sr, search);
  const sopList = el('div');
  SOPS.forEach(([n, title, when, steps, tpl, done, ask]) => {
    const d = el('details', 'cc-b2-sopd');
    d.id = 'b2-sop-' + n;
    const s = el('summary');
    s.append(el('b', null, 'SOP ' + n), document.createTextNode(' ' + title));
    const body = el('div', 'cc-b2-sopbody');
    const w = el('p'); w.append(el('span', 'cc-b2-k', 'When'), document.createTextNode(when)); body.append(w);
    const ol = el('ol'); steps.forEach((x) => ol.append(el('li', null, x))); body.append(ol);
    if (tpl) {
      const tp = el('div', 'cc-b2-tpl');
      const cb = el('button', 'cc-go', 'Copy message'); cb.type = 'button';
      cb.addEventListener('click', async () => { try { await navigator.clipboard.writeText(tpl); cb.textContent = 'Copied'; } catch (e) { cb.textContent = 'Select the text to copy'; } setTimeout(() => { cb.textContent = 'Copy message'; }, 1800); });
      tp.append(el('p', null, tpl), cb);
      body.append(tp);
    }
    const dn = el('p'); dn.append(el('span', 'cc-b2-k', 'Done when'), document.createTextNode(done)); body.append(dn);
    const ak = el('p'); ak.append(el('span', 'cc-b2-k', 'Ask a manager'), document.createTextNode(ask)); body.append(ak);
    d.append(s, body);
    sopList.append(d);
  });
  const empty = el('p', 'cc-b2-empty', 'No SOP matches. Try another word.'); empty.hidden = true;
  search.addEventListener('input', () => {
    const v = search.value.trim().toLowerCase();
    let shown = 0;
    sopList.querySelectorAll('.cc-b2-sopd').forEach((d) => { const hit = !v || d.textContent.toLowerCase().includes(v); d.hidden = !hit; if (hit) shown += 1; });
    empty.hidden = shown > 0;
  });
  sopCard.append(sl, sopList, empty);

  const drill = card('b2-list', 'People', null, 'cc-b2-drill');
  /* A ring selection in B2B Deals Created lasts only while its list is the one open. */
  new MutationObserver(() => {
    if (pmSel == null) return;
    const h = drill.querySelector('h3');
    if (drill.hidden || !h || h.textContent !== pmSelTitle) { pmSel = null; if (pmRefreshRing) pmRefreshRing(); }
  }).observe(drill, { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true, characterData: true });
  drill.hidden = true;
  const drillBody = el('div', 'cc-b2-wrap');
  const drillClose = el('button', 'cc-go', 'Close'); drillClose.type = 'button';
  drillClose.addEventListener('click', () => { drill.hidden = true; });
  drill.querySelector('.cc-card-head').append(drillClose);
  drill.append(drillBody);
  /* Lists open right under the section that was clicked, not in one fixed place further down. */
  let drillFrom = null;
  const noteFrom = (e) => {
    const t = e.target;
    if (!(t instanceof Element) || drill.contains(t)) return;
    let sec = t;
    while (sec && sec.parentElement !== root) sec = sec.parentElement;
    if (sec) drillFrom = sec;
  };
  const placeDrill = () => {
    if (drillFrom && drillFrom !== drill && drillFrom.parentElement === root && drillFrom.nextElementSibling !== drill) drillFrom.after(drill);
  };

  /* Partner meetings sits right above the SOP library (Hemang, Nov 4, 2026). */
  root.append(pf, score, p3, na, plan, mtg, pmCard, rw, rb, mailCard, liCard, grid1, drill, nextCard, queueCard, stepsCard, monCard, weekCard, mt3, sopCard, dqCard, br);
  /* SOP links: an animated playbook page instead of the word. The link keeps its title and aria-label. */
  const SOP_ICON = '<svg class="cc-sop-ico" viewBox="0 0 32 36" aria-hidden="true" focusable="false">'
    + '<g class="cc-sop-spark"><circle cx="27" cy="5" r="1.4"/><circle cx="4" cy="9" r="1"/><circle cx="29" cy="15" r="1"/><path d="M24 2.5v3M22.5 4h3"/></g>'
    + '<g class="cc-sop-page">'
    + '<path class="cc-sop-sheet" d="M7 3h12.5L27 10.5V30a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 30V5.5A2.5 2.5 0 0 1 7 3z"/>'
    + '<path class="cc-sop-fold" d="M19.5 3v5a2.5 2.5 0 0 0 2.5 2.5h5"/>'
    + '<path class="cc-sop-line cc-sop-l1" d="M8.5 14.5h11"/><path class="cc-sop-line cc-sop-l2" d="M8.5 19h13"/><path class="cc-sop-line cc-sop-l3" d="M8.5 23.5h7"/>'
    + '<g class="cc-sop-stamp"><circle cx="22.5" cy="26" r="5.2"/><path d="M20.2 26.1l1.6 1.6 3-3.3"/></g>'
    + '</g></svg>';
  /* New employee training playbook, first thing on the tab (Hemang, Dec 6, 2026). */
  const trainBar = el('div', 'cc-b2-train');
  const trainIco = el('a', 'cc-sop-btn');
  const trainTxt = el('a', 'cc-b2-traintxt', 'B2B Sales Engine: new employee training playbook');
  [trainIco, trainTxt].forEach((a) => { a.href = TRAIN_URL; a.target = '_blank'; a.rel = 'noopener'; });
  trainIco.innerHTML = SOP_ICON; trainIco.title = 'Open the training playbook'; trainIco.setAttribute('aria-label', 'Open the B2B Sales Engine training playbook');
  trainTxt.tabIndex = -1;
  trainBar.append(trainIco, trainTxt);
  root.prepend(trainBar);
  root.querySelectorAll('a.cc-b2-soplink').forEach((a) => {
    a.classList.add('cc-sop-btn');
    a.innerHTML = SOP_ICON + '<span class="cc-b2-sr">SOP</span>';
  });
  root.addEventListener('click', noteFrom, true);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') noteFrom(e); }, true);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sop]');
    if (!b) return;
    const d = root.querySelector('#b2-sop-' + b.dataset.sop);
    if (d && window.CC_B2_VIEW) window.CC_B2_VIEW.reveal(d); /* the library may be in another view of the tab */
    if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); const s = d.querySelector('summary'); if (s) s.focus({ preventScroll: true }); }
  });

  /* A list rebuilt because its section's filter changed stays where it is instead of scrolling into view. */
  let drillQuiet = false;
  const drillQuietly = (fn) => { drillQuiet = true; try { fn(); } finally { drillQuiet = false; } };
  const drillTitle = () => drill.querySelector('h3').textContent;
  /* Any list of rows (drill): cols are [header, (row) => text or Node]. */
  const showTable = (title, cols, list, note, empty) => {
    drill.querySelector('h3').textContent = title + ' (' + intF(list.length) + ')';
    drill.dataset.from = '';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    cols.forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.forEach((r) => { const tr = el('tr'); cols.forEach(([, f]) => { const v = f(r); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v; tr.append(td); }); tb.append(tr); });
    tbl.append(tb);
    drillBody.replaceChildren(list.length ? tbl : el('p', empty ? 'cc-pm-done' : 'cc-b2-insight', empty || 'Nobody here.'));
    if (note) drillBody.prepend(el('p', 'cc-b2-insight', note));
    placeDrill();
    drill.hidden = false;
    if (!drillQuiet) drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const rowOpens = (tr, id) => {
    if (!id) return tr;
    tr.classList.add('cc-b2-rowlink');
    /* Where the contact brief exists (public site), a row opens it, like the name in it (Hemang, Dec 9, 2026). */
    tr.title = window.CC_BRIEF ? 'Open their brief' : 'Open the contact in Zoho CRM';
    tr.addEventListener('click', (e) => { if (e.target.closest('a, button, input, select')) return; if (window.CC_BRIEF) window.CC_BRIEF(String(id)); else window.open(ZOHO + 'Contacts/' + id, '_blank', 'noopener'); });
    return tr;
  };
  const peopleById = () => new Map(rows('b2b_people').map((p) => [p.id, p]));

  /* People list (drill). */
  const showPeople = (title, list, note) => {
    drill.querySelector('h3').textContent = title + ' (' + intF(list.length) + ')';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Role', 'Priority', 'Assigned', 'LinkedIn', 'Met', 'Partnership deal'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach((p) => {
      const tr = el('tr');
      const n = el('td'); n.append(link('Contacts', p.id, p.name)); tr.append(n);
      const a = el('td'); if (p.account_id) a.append(link('Accounts', p.account_id, p.account)); else a.textContent = 'No company'; tr.append(a);
      tr.append(el('td', null, p.title || 'No title'), el('td', null, p.priority ? 'P' + p.priority : 'Not set'), el('td', null, assignedOf(p.id)), el('td', null, p.li_only ? 'Connected (Mack’s LinkedIn)' : p.li || 'Not set'), el('td', null, p.met ? intF(p.met) : '—'));
      const d = el('td'); if (p.deal_id) d.append(link('Potentials', p.deal_id, p.deal_stage)); else d.textContent = '—'; tr.append(d);
      tb.append(tr);
    });
    tbl.append(tb);
    drillBody.replaceChildren(tbl);
    if (note) drillBody.prepend(el('p', 'cc-b2-insight', note));
    placeDrill();
    drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const PEOPLE_KEEP = {
    all: (p) => true, connected: (p) => p.connected, met: (p) => p.met > 0, deal: (p) => p.deal_stage && SR[p.deal_stage] > 1,
    agreement: (p) => p.signed || p.deal_stage === 'Proposals', signed: (p) => p.signed, introduced: (p) => p.intros > 0,
  };
  /* The people behind a funnel step. "Introduced a client" lists the client deals each partner referred, one row per
     deal, since the plain people list showed each partner's own partnership deal and read as the wrong deals. */
  const showStep = (k, label, ppl, note) => {
    if (k !== 'introduced') { showPeople(label, ppl.filter(PEOPLE_KEEP[k]), note); return; }
    const list = ppl.filter(PEOPLE_KEEP.introduced).flatMap((p) => (p.intro_deals || []).filter((d) => !d.lost).map((d) => ({ p, d })))
      .sort((a, b) => String(a.p.name).localeCompare(String(b.p.name)) || String(a.d.deal).localeCompare(String(b.d.deal)));
    const lostOnly = ppl.filter((p) => !(p.intros > 0) && (p.intro_deals || []).length).length;
    showTable('Client deals referred by B2B partners', [
      ['Partner', (x) => link('Contacts', x.p.id, x.p.name)],
      ['Partner’s company', (x) => x.p.account || 'No company'],
      ['Referred deal', (x) => (x.d.id ? link('Potentials', x.d.id, x.d.deal) : x.d.deal)],
      ['Client', (x) => x.d.account || '—'],
      ['Stage', (x) => x.d.stage || 'Not set'],
      ['CRM Owner', (x) => assignedOf(x.p.id)],
    ], list, `${intF(new Set(list.map((x) => x.p.id)).size)} partners are named as referrer on a client deal that is open or won. A lost deal does not count${lostOnly ? ` (${intF(lostOnly)} more ${lostOnly === 1 ? 'partner has' : 'partners have'} only a lost one)` : ''}.`);
  };
  const press = (node, fn) => { node.tabIndex = 0; node.setAttribute('role', 'button'); node.addEventListener('click', fn); node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } }); };
  /* A number inside a sentence that opens its records; it doesn't trigger the row or card it sits in. */
  const nb = (text, fn, label) => {
    const n = el('b', 'cc-b2-num', text);
    n.tabIndex = 0; n.setAttribute('role', 'button');
    if (label) n.setAttribute('aria-label', label);
    n.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(); } });
    return n;
  };
  const fillParts = (node, parts) => { node.replaceChildren(...parts.filter((x) => x != null && x !== '').map((x) => (typeof x === 'string' ? document.createTextNode(x) : x))); return node; };
  /* Any set of queue items as a list: what to do, for whom, with Priority and CRM owner. */
  const showItems = (title, items, note) => {
    const pr = new Map(rows('b2b_people').map((p) => [p.id, p.priority]));
    showTable(title, [
      ['Type', (a) => typeLabel(a)],
      ['Who', (a) => link('Contacts', a.id, a.name)],
      ['Company', (a) => a.account || 'No company'],
      ['Priority', (a) => (pr.get(a.id) ? 'P' + pr.get(a.id) : 'Not set')],
      ['Assigned', (a) => assignedOf(a.id)],
      ['What to do', (a) => a.action],
      ['Why now', (a) => a.why_now || ''],
    ], items, note);
  };

  let queueFilter = 'All';
  let queueAll = false;
  let mailFilter = 'They wrote last';
  let mailAll = false;
  const mailMissing = () => Boolean(window.CC_MAIL_PRIVATE) && dash.data('b2b_mail').status === 'error';
  const mailOk = () => !mailMissing() && state(['b2b_mail_people']) === 'ok';
  /* One row per person and kind of work: the most urgent item leads, the rest ride along as “more”. Clean-up items group on their own. */
  const groupQueue = (list) => {
    const lead = new Map();
    const out = [];
    list.forEach((a) => {
      const k = a.id + (isCleanup(a) ? '|close' : '');
      const l = lead.get(k);
      if (l) { l.more.push(a); return; }
      const row = { ...a, more: [] };
      lead.set(k, row);
      out.push(row);
    });
    return out;
  };
  /* What the follow-up list knows of every partner (follow.js `who`): whether a message of theirs waits on us, on any
     channel, and what our side last sent. Null in a build without it. */
  const followWho = () => { const V = window.CC_FOLLOW_VIEW; try { return V && typeof V.who === 'function' ? V.who() : null; } catch (e) { return null; } };
  /* Today's queue: Zoho's items and the LinkedIn review's, read against what both sides last said on every channel
     (follow-rank.js `liveQueue`). `open` is what is left, `done` what a message of ours settled today, `rest` what waits a day. */
  const queueLive = () => {
    const base = [...(!mailMissing() && state(['b2b_queue']) === 'ok' ? rows('b2b_queue') : rows('b2b_actions')), ...(state(['b2b_li_queue']) === 'ok' ? rows('b2b_li_queue') : [])];
    const who = followWho(); const F = window.CC_FOLLOW;
    if (who && F && F.liveQueue) return F.liveQueue(base, who, Date.now());
    return { open: base.map((a, i) => [a, i]).sort((x, y) => x[0].order - y[0].order || x[1] - y[1]).map((x) => x[0]), done: [], rest: [] };
  };
  window.CC_B2B_QUEUE = queueLive;
  /* a message of theirs that waits on us, as opposed to a Zoho task to reply */
  const isMsg = (a) => Boolean(a.msg || a.mail || (a.li && a.type === 'Reply'));
  const CH_REPLY = { Email: 'Reply by email', LinkedIn: 'Reply on LinkedIn', WhatsApp: 'Reply on WhatsApp', Telegram: 'Reply on Telegram', Text: 'Reply by text' };
  const typeLabel = (a) => (a.msg ? CH_REPLY[a.ch] || 'Reply in their chat' : a.mail ? 'Reply by email' : a.li && a.type === 'Reply' ? 'Reply on LinkedIn' : a.type);
  const isCleanup = (a) => a.type === 'Close in Zoho' || a.type === 'Update Zoho';
  const queueRows = () => groupQueue(queueLive().open);
  /* Queue ticks live in this browser only (localStorage), never in Zoho. A tick lasts for the Central-time day it was made.
     On a later day an item still in the queue comes back unticked and flagged; an item gone from the queue drops its tick. */
  const TICK_KEY = 'cc-b2-queue-ticks-v1';
  const itemKey = (a) => [a.type, a.id, a.task_id || a.in_at || a.action].join('|');
  const tickLoad = () => {
    try {
      const v = JSON.parse(localStorage.getItem(TICK_KEY) || '{}') || {};
      const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
      return { done: obj(v.done), flag: obj(v.flag) };
    } catch (e) { return { done: {}, flag: {} }; }
  };
  let ticks = tickLoad();
  const tickSave = () => { try { localStorage.setItem(TICK_KEY, JSON.stringify(ticks)); } catch (e) { /* storage blocked: ticks last for this visit */ } };
  const tickSync = (raw, complete) => {
    const today = todayCT();
    const live = new Set(raw.map(itemKey));
    let changed = false;
    Object.keys(ticks.done).forEach((k) => {
      if (!live.has(k)) { if (complete) { delete ticks.done[k]; changed = true; } return; }
      if (String(ticks.done[k]) < today) { ticks.flag[k] = ticks.done[k]; delete ticks.done[k]; changed = true; }
    });
    if (complete) Object.keys(ticks.flag).forEach((k) => { if (!live.has(k)) { delete ticks.flag[k]; changed = true; } });
    if (changed) tickSave();
  };
  const queueSplit = () => {
    const q = queueLive();
    tickSync([...q.open, ...q.done, ...q.rest], (mailMissing() || state(['b2b_queue']) === 'ok') && state(['b2b_li_queue']) !== 'loading');
    const ticked = (a) => Boolean(ticks.done[itemKey(a)]);
    return {
      open: groupQueue(q.open.filter((a) => !ticked(a)).map((a) => ({ ...a, ticked_before: ticks.flag[itemKey(a)] || null }))),
      done: [...q.done, ...q.open.filter(ticked)],
      rest: q.rest,
    };
  };
  const setTick = (a, on) => {
    ticks = tickLoad();
    const k = itemKey(a);
    if (on) { ticks.done[k] = todayCT(); delete ticks.flag[k]; } else delete ticks.done[k];
    tickSave();
    drawQueue();
  };
  const ctDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) : null);
  const daysF = (n) => (n == null ? '—' : n === 0 ? 'today' : n === 1 ? '1 day ago' : intF(n) + ' days ago');
  let picked = 0;
  let monPage = 0;
  let monFilter = 'All';

  const drawNext = (a) => {
    nextBody.replaceChildren();
    if (!a) { nextBody.append(el('p', 'cc-b2-insight', 'Nothing is due today. Work the Priority 3 queue, then ask Priority 1 prospects for a first meeting.')); return; }
    const left = el('div');
    const act = el('p', 'cc-b2-action'); act.append(document.createTextNode(typeLabel(a) + ': '), link('Contacts', a.id, a.name));
    left.append(act, el('p', 'cc-b2-who', [a.account || 'No company on record', a.why].join('. ')));
    const dl = el('dl', 'cc-b2-dl');
    const pair = (k, v) => { dl.append(el('dt', null, k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v; dl.append(dd); };
    pair('What to do', a.action);
    pair('Why now', a.why_now);
    if (a.owner_hint) pair('Named in the task', a.owner_hint);
    if (a.more && a.more.length) {
      const ul = el('ul', 'cc-b2-more');
      a.more.forEach((m) => ul.append(el('li', null, `${m.type}: ${m.action}. ${m.why_now}`)));
      pair(`Also open for ${a.name.split(' ')[0]}`, ul);
    }
    pair('SOP', sopBtn(a.sop, 'SOP ' + a.sop + ' ' + (SOPS.find((s) => s[0] === String(a.sop)) || [])[1]));
    pair('Done when', a.done);
    pair('Record it', a.record);
    if (isMsg(a) || a.type === 'Meeting ask' || a.type === 'First introduction') { const slot = el('span'); slot.dataset.sentZid = a.id; pair('Sent it already?', slot); }
    if (a.skip) { const slot = el('span'); slot.dataset.noreply = a.skip; pair('Nothing to answer?', slot); }
    pair('Then', a.sop === 3 ? 'If they want to talk, ask for a first meeting (SOP 4).' : a.sop === 4 ? 'When they book, log the meeting the same day (SOP 7).' : a.sop === 5 ? 'Once signed, ask for the first introduction (SOP 6).' : 'Keep the partner informed as the deal moves (SOP 6).');
    nextBody.append(left, dl);
  };

  /* How old the Zoho data on this page is.
     Confirmed Nov 16, 2026: on Nov 13 the Priority 5 backlog listed the 53 contacts that Zoho had bulk-moved
     to Priority 3 on Nov 2 at 12:33 CT, and showed "Not assigned" for people assigned since. The calcs were
     right; the data behind them was eleven days old and nothing on the page said so. The public site carries
     the fetch time (generated_at) and rebuilds hourly. The private Claude Dashboard has no generated_at — its
     datasets are query results held by the artifact runtime — so there we fall back to the newest record
     timestamp in the build. That is a provable lower bound: the data cannot be newer than the newest edit it
     contains. Only past-only fields count; a meeting start time can be in the future and would make stale
     data look fresh. */
  const FRESH_STALE_H = 6;
  const FRESH_BOUND_D = 2;
  const FRESH_SRC = [
    ['qa_contacts', 'Modified_Time'], ['qa_contacts_2', 'Modified_Time'], ['qa_contacts_3', 'Modified_Time'],
    ['qa_contacts_4', 'Modified_Time'], ['deals', 'Modified_Time'], ['rb_deals', 'Modified_Time'],
    ['p3_hist', 'Modified_Time'], ['b2b_added', 'Created_Time'], ['b2b_all', 'Created_Time'],
    ['open_tasks', 'Created_Time'],
  ];
  let freshCache = null;
  const newestStamp = () => {
    let n = 0, best = 0;
    FRESH_SRC.forEach(([id, f]) => {
      const rs = rows(id); n += rs.length;
      rs.forEach((r) => { const v = r && r[f]; if (!v) return; const ms = Date.parse(v); if (ms && ms > best) best = ms; });
    });
    freshCache = { n, best };
    return best || null;
  };
  const freshAge = (ms, now) => {
    const h = (now - ms) / 36e5;
    return h < 1 ? 'less than an hour ago' : h < 48 ? Math.round(h) + ' hours ago' : Math.round(h / 24) + ' days ago';
  };
  const freshWhen = (ms) => {
    const d = new Date(ms);
    const f = (tz) => d.toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return f('Asia/Kolkata') + ' IST (' + f('America/Chicago') + ' CT)';
  };
  window.CC_FRESH = (now, gen, newest) => {
    const t = gen ? Date.parse(gen) : NaN;
    if (t && !Number.isNaN(t)) {
      const bad = (now - t) / 36e5 > FRESH_STALE_H;
      return { bad, exact: true, at: t,
        text: 'Zoho data fetched ' + freshWhen(t) + ', ' + freshAge(t, now) + '.'
          + (bad ? ' This build is stale: every number below describes Zoho as it was then, not as it is now.' : '') };
    }
    if (!newest) return null;
    const bad = (now - newest) / 864e5 > FRESH_BOUND_D;
    return { bad, exact: false, at: newest,
      text: 'This copy does not record when it last read Zoho. Nothing in it has changed since ' + freshWhen(newest)
        + ', so the data is at least ' + freshAge(newest, now) + '.'
        + (bad ? ' Treat every number below as out of date until the datasets are refreshed.' : '') };
  };
  /* How to pick up a new build (Hemang, Nov 19, 2026). GitHub Pages serves index.html and the scripts with
     cache-control: max-age=600, so for up to ten minutes after a deploy a normal reload can run the old page
     code. The data is never the problem: data.lock.json is fetched with cache: 'no-store', so any reload has
     the current build's figures. The note says exactly that, because telling the team a hard reload fixes
     stale numbers would have hidden the real fault found on Nov 16 — data that was eleven days old server
     side, which no amount of reloading would have changed. */
  /* A Reload button at the top right replaces the keyboard hint (Hemang, Dec 8, 2026). A page cannot force the
     browser's own hard reload, so the button does the equivalent: it refetches the page and every same-origin
     script and stylesheet with cache: 'reload', which replaces the cached copies, and then reloads. */
  const hardReload = async (b) => {
    b.disabled = true; b.textContent = 'Reloading…';
    const urls = new Set([location.pathname + location.search]);
    document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach((n) => {
      try { const u = new URL(n.getAttribute('src') || n.getAttribute('href'), location.href); if (u.origin === location.origin) urls.add(u.pathname + u.search); } catch (e) { /* skip */ }
    });
    const one = (u) => Promise.race([fetch(u, { cache: 'reload', credentials: 'same-origin' }).catch(() => null), new Promise((r) => setTimeout(r, 8000))]);
    try { await Promise.all([...urls].map(one)); } catch (e) { /* reload anyway */ }
    location.reload();
  };
  const drawReload = () => {
    /* GitHub Pages serves the page code with a ten-minute cache, which only the static build has; the private Claude
       Dashboard has no generated_at and is served fresh by the artifact runtime, so it gets no button. */
    if (!(window.__DASH_DATA__ && window.__DASH_DATA__.generated_at)) return;
    if (document.getElementById('cc-reload')) return;
    /* Fixed to the bottom right of the window, so it can be reached from anywhere on the page without scrolling up
       (Hemang, Dec 8, 2026). The partner view and the contact brief sit above it. */
    const b = document.createElement('button');
    b.type = 'button';
    b.id = 'cc-reload';
    b.className = 'cc-reloadfab';
    b.textContent = 'Reload dashboard';
    b.title = 'Load the newest version of the dashboard and the latest data';
    b.addEventListener('click', () => hardReload(b));
    document.body.append(b);
  };

  const drawFresh = () => {
    const node = document.getElementById('cc-refreshed');
    if (!node) return;
    const gen = window.__DASH_DATA__ && window.__DASH_DATA__.generated_at;
    const f = window.CC_FRESH(Date.now(), gen, newestStamp());
    if (!f) return;
    node.textContent = f.text;
    node.classList.toggle('cc-load-error', f.bad);
  };

  const draw = () => {
    try { drawFresh(); } catch (e) { /* freshness must never stop the tab */ }
    try { drawReload(); } catch (e) { /* the reload hint must never stop the tab */ }
    try { drawMt3(); } catch (e) { mt3Body.replaceChildren(el('p', 'cc-b2-bad', 'The meetings panel couldn’t be drawn: ' + e.message)); }
    drawPf();
    drawScore();
    drawP3();
    drawNa();
    drawMtg();
    drawPm();
    drawRw();
    drawRb();
    drawBriefs();
    const st = state(['b2b_people', 'b2b_actions', 'b2b_monday', 'b2b_funnel', 'b2b_segments']);
    if (st !== 'ok') {
      const msg = st === 'loading' ? 'Loading from Zoho…' : 'Some Zoho data did not load, so this page cannot be worked out. Reload, or check the source in the dashboard menu.';
      verdict.textContent = msg; verdict.classList.toggle('cc-b2-bad', st === 'error');
      [tiles, funnelBody, stepsBody, nextBody, queueBody, monBody, segBody, dqBody].forEach((n) => n.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'Unavailable' : 'Loading…')));
      return;
    }
    verdict.classList.remove('cc-b2-bad');
    const ppl = rows('b2b_people');
    const acts = queueRows();
    const mon = rows('b2b_monday');
    const fun = rows('b2b_funnel');
    const seg = rows('b2b_segments');
    const fv = (k) => (fun.find((r) => r.key === k) || {}).value || 0;
    const liFix = acts.flatMap((a) => [a, ...a.more]).filter((a) => a.type === 'Update Zoho');
    const closeItems = acts.filter((a) => a.type === 'Close in Zoho').flatMap((a) => [a, ...a.more]);
    const closeN = closeItems.length;
    const closeDone = closeItems.filter((a) => a.probably_done).length;
    const closeStale = closeItems.filter((a) => a.stale).length;
    const closeDnc = closeN - closeDone - closeStale;
    const strong = mon.filter((m) => m.strength >= 3).length;
    const fnN = ppl.filter((p) => p.source === 'Founder network').length;

    const allItems = acts.flatMap((a) => [a, ...a.more]);
    const itemsOf = (keep) => allItems.filter(keep);
    /* Every number below is the length of the list it opens. */
    const waitItems = itemsOf(isMsg);
    const waitN = waitItems.length;
    const lateItems = itemsOf((a) => (a.type === 'Reply' || a.type === 'Follow-up') && !isMsg(a));
    const lateN = lateItems.length;
    const liYesItems = itemsOf((a) => a.li && a.type === 'Meeting ask');
    const liYesN = liYesItems.length;
    const typeItems = (type) => itemsOf((a) => a.type === type && !a.li);
    const count = (type) => typeItems(type).length;
    const talkedDeals = typeItems('Revive deal').filter((a) => a.talked);
    const WAIT_NOTE = 'The latest thing they wrote that asks for something, by email, on LinkedIn, on WhatsApp or in a chat the bot has filed, with nothing from us on any channel, no meeting and no call after it, in the last 30 days. A thank-you, an accepted invitation or “I will come back to you” is left out.';
    const funPeople = (k, label) => nb(intF(fv(k)), () => showStep(k, label, ppl), 'Show ' + label.toLowerCase());
    const waitBtn = () => nb(intF(waitN), () => showItems('Messages waiting on our reply', waitItems, WAIT_NOTE));
    const lateBtn = () => nb(intF(lateN), () => showItems('Overdue reply and follow-up tasks', lateItems.slice().sort((a, b) => (b.late || 0) - (a.late || 0)), 'Open Zoho tasks past their due date, oldest first.'));
    fillParts(verdict, [funPeople('met', 'Met at least once'), ' of ', funPeople('all', 'Every B2B prospect'), ' B2B prospects have met us and ', funPeople('signed', 'Signed partners'), ' have signed, but only ', funPeople('introduced', 'Partners who introduced a client'), ` ${fv('introduced') === 1 ? 'partner has' : 'partners have'} introduced a client. The work is conversations and activation, not more names: `,
      ...(waitN ? [waitBtn(), ` ${waitN === 1 ? 'message waits' : 'messages wait'} on our reply, `] : []),
      lateBtn(), ` ${lateN === 1 ? 'follow-up task is' : 'follow-up tasks are'} overdue, `, nb(intF(count('Meeting ask')), () => showItems('Priority 1 prospects to ask for a first meeting', typeItems('Meeting ask'))), ' Priority 1 prospects in a conversation have never met us, and ', nb(intF(count('First introduction')), () => showItems('Signed partners to ask for a first introduction', typeItems('First introduction'))), ' signed partners have not been asked for an introduction.']);

    /* Tiles: Add, Select, Build relationships. */
    tiles.replaceChildren();
    const tile = (n, name, stateText, stateCls, big, bigLabel, lines, sops) => {
      const c = el('article', 'cc-card cc-b2-tile');
      const h = el('header', 'cc-b2-tilehead');
      h.append(el('span', 'cc-b2-n', n), el('h3', null, name), el('span', 'cc-b2-state ' + stateCls, stateText));
      const b = el('p', 'cc-b2-big');
      const bigB = el('b', null, big);
      if (typeof bigLabel === 'object' && bigLabel && bigLabel.go) { press(bigB, bigLabel.go); bigB.classList.add('cc-b2-bigbtn'); b.append(bigB, fillParts(el('span'), bigLabel.parts)); } else b.append(bigB, Array.isArray(bigLabel) ? fillParts(el('span'), bigLabel) : el('span', null, bigLabel));
      const ul = el('ul', 'cc-b2-lines'); lines.forEach((x) => ul.append(Array.isArray(x) ? fillParts(el('li'), x) : el('li', null, x)));
      const s = el('p', 'cc-b2-sops'); sops.forEach(([k, l]) => s.append(sopBtn(k, l)));
      c.append(h, b, ul, s);
      tiles.append(c);
    };
    const incomplete = ppl.filter((p) => !p.complete).length;
    const fixN = ppl.filter((p) => p.client_only || !p.complete).length;
    const clients = ppl.filter((p) => p.client_only).length;
    const scN = state(['b2b_scorecard']) === 'ok' ? (rows('b2b_scorecard')[0] || null) : null;
    const p5 = ppl.filter((p) => p.priority === '5');
    const monIds = new Set(mon.map((m) => m.id));
    const monPeople = (keep, title, note) => () => showPeople(title, ppl.filter((p) => monIds.has(p.id) && keep(mon.find((m) => m.id === p.id) || {})), note);
    tile('1', 'Add', `Target: ${ADD_TARGET} a month`, scN && scN.status !== 'Behind' ? 'cc-b2-ok' : 'cc-b2-wait', intF(ppl.length), { go: () => showPeople('Every B2B prospect', ppl), parts: ['B2B prospects, including ', nb(intF(fnN), () => showPeople('B2B prospects from the founder network', ppl.filter((p) => p.source === 'Founder network'))), ' from the founder network'] }, [
      scN ? [nb(intF(scN.actual), () => showAdded(`Added this month (${intF(scN.actual)} count)`, rows('b2b_added_rows').filter((r) => r.month === scN.month && r.counted))), ` of ${intF(ADD_TARGET)} added this month; ${intF(scN.remaining)} to go (scorecard above).`] : 'This month’s additions show in the scorecard above once Zoho loads.',
      [nb(intF(incomplete), () => showPeople('B2B prospects with no company or no title', ppl.filter((p) => !p.complete), 'Fill them so the person can be judged as a partner.')), ' have no company or no title, so they can’t be judged as partners yet.'],
      [nb(intF(clients), () => showPeople('Client prospects tagged B2B', ppl.filter((p) => p.client_only), 'Remove the B2B tag; they belong to a client campaign.')), ' tagged B2B are client prospects (a client deal, no partner deal). Partners refer buyers; they aren’t buyers.'],
    ], [['1', 'SOP 1 Add']]);
    tile('2', 'Select', `Confirmed: ${MONDAY} every Monday`, 'cc-b2-ok', intF(p5.length), { go: () => showPeople('Priority 5 backlog', p5), parts: ['in the P5 backlog'] }, [
      [nb(intF(mon.length), monPeople(() => true, 'Can be offered in the Monday queue')), ' can be offered in the Monday queue; ', nb(intF(strong), monPeople((m) => m.strength >= 3, 'Three or more signs of a good partner')), ' show three or more signs of a good partner.'],
      `At ${MONDAY} a week that is ${intF(Math.ceil(strong / MONDAY))} weeks of strong candidates.`,
      'Nobody advances by appearing in the queue: select with evidence, or skip with a reason.',
      'Selections per week can’t be counted until Zoho records when a stage changes.',
    ], [['1', 'SOP 1 Select']]);
    tile('3', 'Build relationships', 'Rules proposed', 'cc-b2-wait', intF(acts.length), { go: () => showItems('Every item in today’s queue', allItems), parts: ['items in today’s queue'] }, [
      [...(waitN ? [waitBtn(), ` ${waitN === 1 ? 'message' : 'messages'} waiting on a reply; `] : []), lateBtn(), ' reply and follow-up tasks overdue; ', nb(intF(count('Agreement')), () => showItems('Agreement steps waiting', typeItems('Agreement'))), ' agreement steps waiting.'],
      [nb(intF(ppl.filter((p) => p.connected && !p.met).length), () => showPeople('Connected, never met', ppl.filter((p) => p.connected && !p.met))), ' connected prospects have never met us.'],
      'An accepted LinkedIn connection is not a conversation; two-way contact means they wrote back or spoke with us.',
      mailWeekLine(),
    ], [['3', 'SOP 3'], ['4', 'SOP 4'], ['5', 'SOP 5'], ['6', 'SOP 6'], ['7', 'SOP 7']]);

    /* Funnel. */
    funnelBody.replaceChildren();
    const first = fv('all') || 1;
    let worst = null;
    fun.forEach((r, i) => {
      const prev = i ? fun[i - 1].value : null;
      const share = prev ? r.value / prev : null;
      if (i > 0 && prev && (worst == null || share < worst.share)) worst = { i, share, r, prev };
      const row = el('div', 'cc-b2-frow');
      const lab = el('span', 'cc-b2-flab', r.label);
      const bar = el('span', 'cc-b2-fbar');
      const fill = el('i'); fill.style.width = Math.max(0.6, (r.value / first) * 100) + '%'; bar.append(fill);
      const val = el('span', 'cc-b2-fval'); val.append(el('b', null, intF(r.value)));
      if (share != null) val.append(el('small', null, pct(r.value, prev) + ' of the step above'));
      row.append(lab, bar, val);
      row.dataset.key = r.key;
      press(row, () => showStep(r.key, r.label, ppl, r.key === 'connected' ? 'Includes connections found in Mack’s LinkedIn export that Zoho has not recorded.' : null));
      funnelBody.append(row);
    });
    if (worst) funnelBody.children[worst.i].classList.add('cc-b2-worst');
    const lc = (x) => x.charAt(0).toLowerCase() + x.slice(1);
    if (worst) fillParts(funnelNote, [`Biggest drop: ${lc(fun[worst.i - 1].label)} to ${lc(worst.r.label)}, ${pct(worst.r.value, worst.prev)} carry on. Steps are counted separately: `, nb(intF(ppl.filter((p) => p.signed && !p.met).length), () => showPeople('Signed partners with no meeting on record', ppl.filter((p) => p.signed && !p.met))), ' signed partners show no meeting on a team calendar, on a recording or marked Completed in Zoho. Met at least once uses the same rule as the meeting cards.']); else funnelNote.textContent = '';

    /* Next steps. */
    stepsBody.replaceChildren();
    const steps = [
      [waitN, `Answer ${intF(waitN)} ${waitN === 1 ? 'message' : 'messages'} waiting on us`, 'They asked or offered something, and nothing from us has gone out since, on any channel. Read it, answer, or close the loop.', () => showItems('Messages waiting on our reply', waitItems, WAIT_NOTE), '3'],
      [lateN, `Clear ${intF(lateN)} overdue replies and follow-ups`, `The oldest is ${intF(Math.max(0, ...lateItems.map((a) => a.late || 0)))} days late. Replies first: a conversation goes cold faster than a task.`, () => showItems('Overdue reply and follow-up tasks', lateItems.slice().sort((a, b) => (b.late || 0) - (a.late || 0))), '3'],
      [count('Agreement'), `Move ${intF(count('Agreement'))} agreement steps`, 'Signatures waiting and agreement tasks overdue. Each signed partner is a channel; an unsigned one is a conversation.', () => showItems('Agreement steps waiting', typeItems('Agreement')), '5'],
      [count('Meeting ask'), `Ask ${intF(count('Meeting ask'))} Priority 1 prospects for a first meeting`, 'Connected, never met and nothing booked, in the follow-up order. Anyone we wrote to in the last day rests first. Priority 3 contacts get a conversation first (Priority 3 queue), not a meeting ask.', () => showItems('Priority 1 prospects to ask for a first meeting', typeItems('Meeting ask')), '4'],
      [liYesN, `Book ${intF(liYesN)} ${liYesN === 1 ? 'meeting' : 'meetings'} prospects agreed to on LinkedIn`, 'They said yes to a call or meeting on LinkedIn, and nothing has been held or booked since. Send times or a booking link, then log it in Zoho.', () => showItems('Meetings prospects agreed to on LinkedIn', liYesItems), '4'],
      [count('First introduction'), `Ask ${intF(count('First introduction'))} signed partners for their first introduction`, 'A signed agreement earns nothing until it produces an introduction. Name one client problem we solve and ask who comes to mind.', () => showItems('Signed partners to ask for a first introduction', typeItems('First introduction')), '6'],
      [mon.length, `Move ${intF(Math.min(MONDAY, mon.length))} from the Priority 5 backlog to Priority 3`, [nb(intF(mon.length), monPeople(() => true, 'At Priority 5, not yet met')), ` ${mon.length === 1 ? 'prospect is' : 'prospects are'} at Priority 5 and not yet met; `, nb(intF(strong), monPeople((m) => m.strength >= 3, 'Three or more signs of a good partner')), ' show three or more partner signs. Select with evidence or skip with a reason.'], monPeople(() => true, 'At Priority 5, not yet met', 'Pick the strongest ' + MONDAY + ' with evidence (Priority 3 queue below shows the evidence).'), '1'],
      [count('Revive deal'), `Revive ${intF(count('Revive deal'))} stalled partnership deals`, [`Open deals untouched in Zoho for ${STALE_DAYS} days or more, with no task set. `, ...(talkedDeals.length ? [nb(intF(talkedDeals.length), () => showItems(`Deals to update: a message in the last ${STALE_DAYS} days`, talkedDeals)), ` ${talkedDeals.length === 1 ? 'has a message' : 'have a message'} in the last ${STALE_DAYS} days, so only Zoho needs updating.`] : [])], () => showItems('Stalled partnership deals', typeItems('Revive deal')), '5'],
      [closeN, `Close or re-date ${intF(closeN)} ${closeN === 1 ? 'task' : 'tasks'} in Zoho`, [nb(intF(closeDone), () => showItems('Tasks that look done', closeItems.filter((a) => a.probably_done))), ' look done (we wrote to them after the task was created), ', nb(intF(closeStale), () => showItems(`Tasks more than ${TASK_STALE} days overdue`, closeItems.filter((a) => a.stale))), ` are more than ${TASK_STALE} days overdue, `, nb(intF(closeDnc), () => showItems('Tasks on Do Not Contact records', closeItems.filter((a) => !a.probably_done && !a.stale))), ' belong to Do Not Contact records. Open tasks that are already done push real work down the queue.'], () => showItems('Tasks to close or re-date in Zoho', closeItems), '3'],
      [liFix.length, `Make ${intF(liFix.length)} Zoho ${liFix.length === 1 ? 'update' : 'updates'} the LinkedIn conversations show`, [nb(intF(liFix.filter((a) => /Priority 1$/.test(a.action)).length), () => showItems('Real conversations still at Priority 3', liFix.filter((a) => /Priority 1$/.test(a.action)))), ' real conversations still at Priority 3, ', nb(intF(liFix.filter((a) => /Priority 9$/.test(a.action)).length), () => showItems('Declines still in outreach', liFix.filter((a) => /Priority 9$/.test(a.action)))), ' declines still in outreach, ', nb(intF(liFix.filter((a) => /^Log the meeting/.test(a.action)).length), () => showItems('Meetings to log in Zoho', liFix.filter((a) => /^Log the meeting/.test(a.action)))), ' meetings to log, ', nb(intF(liFix.filter((a) => /^Check the fit/.test(a.action)).length), () => showItems('People pitching us to check', liFix.filter((a) => /^Check the fit/.test(a.action)))), ' people pitching us to check.'], () => showItems('Zoho updates the LinkedIn conversations show', liFix), '3'],
      [fixN, `Fix ${intF(fixN)} records`, [nb(intF(clients), () => showPeople('Client prospects tagged B2B', ppl.filter((p) => p.client_only))), ' client prospects tagged B2B and ', nb(intF(incomplete), () => showPeople('B2B prospects with no company or title', ppl.filter((p) => !p.complete))), ' prospects with no company or title.'], () => showPeople('Records to fix', ppl.filter((p) => p.client_only || !p.complete), 'Client prospects: remove the B2B tag. No company or title: fill them, or the person can’t be judged as a partner.'), null],
    ].filter(([n]) => n > 0);
    steps.forEach(([, title, desc, go, sop]) => {
      const li = el('li', 'cc-b2-step');
      const tx = el('div');
      tx.append(el('span', 'cc-b2-stept', title), Array.isArray(desc) ? fillParts(el('span', 'cc-b2-stepd'), desc) : el('span', 'cc-b2-stepd', desc));
      press(tx, go);
      li.append(tx);
      if (sop) li.append(sopBtn(sop));
      stepsBody.append(li);
    });

    drawQueue();
    drawMail();
    drawLi();
    drawMonday();

    /* Segments. */
    segBody.replaceChildren();
    const dims = [...new Set(seg.map((s) => s.dim))];
    let best = null;
    dims.forEach((dim) => {
      const list = seg.filter((s) => s.dim === dim).sort((a, b) => (dim === 'Priority' ? String(a.seg).localeCompare(String(b.seg)) : b.n - a.n));
      if (dim === 'Connected with Mack before 2026' && !list.some((s) => s.seg === 'Yes')) return;
      const total = list.reduce((t, s) => t + s.n, 0);
      if (total && Math.max(...list.map((s) => s.n)) / total > 0.95) return;
      const g = el('div', 'cc-b2-sgroup');
      g.append(el('h4', 'cc-b2-sdim', dim));
      const max = Math.max(...list.map((s) => (s.n ? s.met / s.n : 0)), 0.0001);
      list.forEach((s) => {
        const rate = s.n ? s.met / s.n : 0;
        if (s.n >= 10 && (!best || rate > best.rate)) best = { rate, s };
        const r = el('div', 'cc-b2-srow');
        const bar = el('span', 'cc-b2-sbar'); const f = el('i'); f.style.width = (rate / max) * 100 + '%'; bar.append(f);
        r.append(el('span', 'cc-b2-sseg', s.seg), bar, el('span', 'cc-b2-sval', `${pct(s.met, s.n)} met · ${intF(s.n)} people · ${intF(s.signed)} signed`));
        press(r, () => {
          const f2 = { Priority: (p) => (p.priority === '1' ? 'P1' : p.priority === '3' ? 'P3' : p.priority === '5' ? 'P5' : 'Other or not set'), Source: (p) => p.source, Role: (p) => p.tier, 'Company on record': (p) => (p.account ? 'Yes' : 'No'), 'Partner-type industry': (p) => (p.fit === 'partner' ? 'Consulting or IT firm' : p.fit === 'unknown' ? 'Industry not set' : 'Other industry'), 'Connected with Mack before 2026': (p) => (p.mack_old ? 'Yes' : 'No') }[dim];
          showPeople(dim + ': ' + s.seg, ppl.filter((p) => f2(p) === s.seg));
        });
        g.append(r);
      });
      segBody.append(g);
    });
    segNote.textContent = best ? `Highest meeting rate among groups of 10 or more: ${best.s.dim.toLowerCase()} “${best.s.seg}”, ${pct(best.s.met, best.s.n)} of ${intF(best.s.n)}. Use it to order the Monday queue, not as proof of a cause.` : '';

    /* Weeks. */
    weekBody.replaceChildren();
    const wk = rows('b2b_weeks');
    if (state(['b2b_weeks']) === 'ok' && wk.length) {
      const peak = Math.max(1, ...wk.map((w) => w.meetings));
      wk.forEach((w, i) => {
        const col = el('div', 'cc-b2-wcol' + (i === wk.length - 1 ? ' cc-b2-wnow' : ''));
        const b = el('i'); b.style.height = (w.meetings / peak) * 100 + '%';
        col.append(el('b', null, intF(w.meetings)), el('span', 'cc-b2-wbar'), el('small', null, dayF(w.week)));
        col.querySelector('.cc-b2-wbar').append(b);
        col.title = `Week of ${dayF(w.week)}: ${w.meetings} meetings. Select to list them.`;
        press(col, () => {
          showTable(`Meetings with B2B prospects, week of ${dayF(w.week)}`, [
            ['Day (CT)', (m) => fullDayF(m.day)],
            ['With', (m) => link('Contacts', m.id, m.name)],
            ['Company', (m) => (m.account_id ? link('Accounts', m.account_id, m.account) : m.account || 'No company')],
            ['CRM Owner', (m) => m.assigned || 'Not assigned'],
            ['Seen in', (m) => m.seen],
          ], w.list.slice().sort((a, b2) => a.day.localeCompare(b2.day) || String(a.name).localeCompare(String(b2.name))), 'Every meeting held with a B2B prospect that week, once per prospect per day.');
        });
        weekBody.append(col);
      });
      const last4 = wk.slice(-4).reduce((t, w) => t + w.meetings, 0);
      const prev4 = wk.slice(-8, -4).reduce((t, w) => t + w.meetings, 0);
      weekNote.textContent = `Last 4 weeks: ${intF(last4)} ${last4 === 1 ? 'meeting' : 'meetings'}; the 4 before: ${intF(prev4)}. This week is in progress.`;
    } else {
      weekBody.replaceChildren(el('p', state(['b2b_weeks']) === 'loading' ? 'cc-b2-insight' : 'cc-b2-bad', state(['b2b_weeks']) === 'loading' ? 'Loading…' : 'Unavailable'));
      weekNote.textContent = '';
    }

    /* Data quality. */
    dqBody.replaceChildren();
    const unverified = ppl.filter((p) => p.priority === '1' && p.li !== 'Connected').length;
    const liOnly = ppl.filter((p) => p.li_only).length;
    const p5Signed = ppl.filter((p) => p.signed && p.priority === '5').length;
    [
      [clients, 'client prospects tagged B2B', 'Remove the B2B tag; they belong to a client campaign.', (p) => p.client_only],
      [incomplete, 'prospects with no company or no title', 'Fill them so the person can be judged as a partner.', (p) => !p.complete],
      [unverified, 'Priority 1 prospects not Connected in Zoho', 'Priority 1 means a two-way conversation after a LinkedIn connection; set LI Connect, or move them back to Priority 3.', (p) => p.priority === '1' && p.li !== 'Connected'],
      [p5Signed, 'signed partners still at P5', 'Priority isn’t kept current; set the right stage.', (p) => p.signed && p.priority === '5'],
      [liOnly, 'connected on LinkedIn but not marked in Zoho', 'Set LI Connect to Connected so Zoho and this page agree.', (p) => p.li_only],
      [fnN, 'founder-network prospects tagged B2B', 'Counted here; the campaign counts on the Overview leave them out.', (p) => p.source === 'Founder network'],
      ...(mailOk() ? (() => {
        const mp = new Map(rows('b2b_mail_people').map((m) => [m.id, m]));
        const wrote = (p) => (mp.get(p.id) || {}).n_in > 0 && (p.priority === '5' || !p.priority) && !p.signed;
        const noAddr = (p) => (mp.get(p.id) || {}).status === 'No address';
        const bad = (p) => (mp.get(p.id) || {}).status === 'Bounced';
        return [
          [ppl.filter(bad).length, 'email addresses in Zoho that bounced', 'Our email came back undelivered. Find the current address, or clear the field.', bad],
          [ppl.filter(wrote).length, 'prospects who wrote back by email but are still P5 or have no Priority', 'They wrote back, which is a two-way conversation: once connected on LinkedIn they belong at Priority 1.', wrote],
          [ppl.filter(noAddr).length, 'prospects with no email address in Zoho', 'Email history can’t be matched without one. Add it when you have it.', noAddr],
        ];
      })() : []),
    ].forEach(([n, label, fix, keep]) => {
      const li = el('li', 'cc-b2-dqi' + (n ? '' : ' cc-b2-clear'));
      li.append(el('b', null, intF(n)), el('span', null, label), el('small', null, fix));
      if (n) press(li, () => showPeople(label[0].toUpperCase() + label.slice(1), ppl.filter(keep), fix));
      dqBody.append(li);
    });
    [['Not recorded', 'when a contact joined the campaign, when its stage changed, when a LinkedIn request was sent or accepted, and who did each piece of work.'], ['Awaiting Mack', 'per-rep targets, stage definitions, follow-up cadence, skip cooldown and status colors.']].forEach(([k, v]) => {
      const li = el('li', 'cc-b2-dqi cc-b2-note'); li.append(el('b', null, k), el('span', null, v)); dqBody.append(li);
    });
  };

  const drawQueue = () => {
    const split = queueSplit();
    const acts = split.open;
    const types = ['All', ...['Reply', 'Follow-up', 'Agreement', 'Meeting ask', 'First introduction', 'Revive deal', 'Close in Zoho', 'Update Zoho'].filter((t) => acts.some((a) => a.type === t) || split.done.some((a) => a.type === t))];
    if (!types.includes(queueFilter)) queueFilter = 'All';
    queueTools.replaceChildren(...types.map((t) => {
      const b = el('button', 'cc-chip', t === 'All' ? `All (${acts.length})` : `${t} (${acts.filter((a) => a.type === t).length})`);
      b.type = 'button'; b.setAttribute('aria-pressed', String(queueFilter === t));
      b.addEventListener('click', () => { queueFilter = t; picked = 0; queueAll = false; drawQueue(); });
      return b;
    }));
    const inView = (a) => queueFilter === 'All' || a.type === queueFilter;
    const list = acts.filter(inView);
    const doneList = split.done.filter(inView);
    if (picked >= list.length) picked = 0;
    drawNext(list[picked] || null);
    const box = (a, on) => {
      const cb = el('input', 'cc-b2-tick');
      cb.type = 'checkbox';
      cb.checked = on;
      cb.setAttribute('aria-label', `${on ? 'Mark not done' : 'Mark done'}: ${typeLabel(a)} for ${a.name}`);
      cb.addEventListener('change', () => setTick(a, cb.checked));
      return cb;
    };
    queueBody.replaceChildren();
    if (!list.length) queueBody.append(el('p', 'cc-b2-insight', doneList.length ? 'Everything in this part of the queue is ticked for today.' : 'Nothing in this part of the queue.'));
    else {
      const tbl = el('table', 'cc-tbl cc-b2-qtbl');
      const th = el('thead'); const hr = el('tr');
      const prOf = new Map(rows('b2b_people').map((p) => [p.id, p.priority]));
      ['Done', '#', 'Type', 'Who', 'Priority', 'Assigned', 'What to do', 'Why now', 'SOP'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      th.append(hr); tbl.append(th);
      const tb = el('tbody');
      list.slice(0, queueAll ? 200 : 12).forEach((a, i) => {
        const tr = el('tr', i === picked ? 'cc-b2-picked' : null);
        const tick = el('td', 'cc-b2-tickcell'); tick.append(box(a, false));
        const who = el('td'); who.append(link('Contacts', a.id, a.name)); if (a.account) who.append(el('small', null, a.account));
        const what = el('td', null, a.action);
        if (a.more && a.more.length) what.append(el('small', null, `+${intF(a.more.length)} more open for them`));
        if (a.skip) { const na = el('span', 'cc-noans-slot'); na.dataset.noreply = a.skip; what.append(na); }
        tr.append(tick, el('td', null, String(i + 1)), el('td', isCleanup(a) ? 'cc-b2-closecell' : null, typeLabel(a)), who, el('td', null, prOf.get(a.id) ? 'P' + prOf.get(a.id) : 'Not set'), el('td', null, assignedOf(a.id)), what);
        const why = el('td', a.late ? 'cc-b2-late' : null, a.why_now);
        if (a.ticked_before) why.append(el('small', 'cc-b2-reflag', isMsg(a) ? `Ticked on ${dayF(a.ticked_before)}, but no answer from us is on record. If one went out, mark it with I sent it; if it needs none, say so with No answer needed.` : `Ticked on ${dayF(a.ticked_before)}, but Zoho still shows it open. Close or update it in Zoho.`));
        tr.append(why);
        const s = el('td'); s.append(sopBtn(a.sop)); tr.append(s);
        tr.addEventListener('click', (e) => { if (e.target.closest('a, button, input, label')) return; picked = i; drawQueue(); nextCard.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        tb.append(tr);
      });
      tbl.append(tb);
      queueBody.append(tbl);
      if (list.length > 12) {
        const more = el('button', 'cc-go', queueAll ? 'Show the first 12' : `Show all ${intF(Math.min(list.length, 200))}`);
        more.type = 'button';
        more.addEventListener('click', () => { queueAll = !queueAll; drawQueue(); });
        const bar = el('div', 'cc-tools'); bar.append(more);
        queueBody.append(bar);
      }
    }
    if (doneList.length) {
      const sec = el('section', 'cc-b2-done');
      sec.setAttribute('aria-label', 'Done today');
      sec.append(el('h4', null, `Done today (${intF(doneList.length)})`));
      const ul = el('ul');
      doneList.forEach((a) => {
        const li = el('li');
        const lab = el('label');
        const txt = el('span');
        txt.append(document.createTextNode(`${typeLabel(a)}: `), link('Contacts', a.id, a.name), document.createTextNode(`. ${a.action}`));
        const na = a.shut ? el('span') : null;
        if (na) na.dataset.noreply = a.skip; /* who said it needs no answer, and Undo */
        lab.append(na || (a.wa ? el('span', 'cc-pill', `${a.wa.via || 'WhatsApp'}, ${a.wa.day}${a.wa.by ? ' by ' + a.wa.by : ''}`) : box(a, true)), txt);
        li.append(lab);
        ul.append(li);
      });
      sec.append(ul, el('p', 'cc-b2-donenote', 'A row with a channel and a day was settled by a message that went out; one that needs no answer stays off for everyone, until they write again. A ticked row is saved in this browser only and doesn’t change Zoho: close or update the task in Zoho too, or the item comes back tomorrow.'));
      queueBody.append(sec);
    }
    const restList = split.rest.filter(inView);
    if (restList.length) {
      queueBody.append(fillParts(el('p', 'cc-b2-insight cc-b2-qrest'), [nb(intF(restList.length), () => showItems('Resting today', restList, 'We wrote to them in the last day, or they asked us to wait. Each comes back by itself.')),
        ` more ${restList.length === 1 ? 'rests' : 'rest'} today: we wrote in the last day, or they asked us to wait.`]));
    }
  };

  /* Partners whose message on this channel waits on us (the same answer Today's queue uses). */
  const waitingOnCh = (ch) => { const who = followWho(); return who ? new Set([...who.values()].filter((w) => w.reply.state === 'owed' && w.reply.msg.ch === ch).map((w) => w.id)) : null; };
  const mailWeekLine = () => {
    const liTxt = liHas() && state(['b2b_li_people']) === 'ok' ? ` LinkedIn: ${intF(rows('b2b_li_people').filter((p) => p.status === 'talking').length)} prospects in a two-way conversation, ${intF(liWaitList().length)} LinkedIn ${liWaitList().length === 1 ? 'message waits' : 'messages wait'} on us (card below).` : ' LinkedIn messages are in the private dashboard only.';
    if (mailMissing()) return 'Email activity by week isn’t in this build of the page.' + liTxt;
    const wk = rows('b2b_mail_weeks');
    if (state(['b2b_mail_weeks']) !== 'ok' || wk.length < 2) return 'Email activity by week shows once the mailbox data loads.' + liTxt;
    const a = wk[wk.length - 1];
    const b = wk[wk.length - 2];
    return `Email: ${intF(a.people_sent)} prospects emailed this week (${intF(b.people_sent)} last week); ${intF(a.received)} emails from prospects this week (${intF(b.received)} last week).${liTxt}`;
  };

  const MAIL_COLS = [
    ['Name', (m) => link('Contacts', m.id, m.name)],
    ['Company', (m) => (m.account_id ? link('Accounts', m.account_id, m.account) : m.account || 'No company')],
    ['Their last email', (m) => (m.last_in ? dayF(ctDay(m.last_in)) : 'Never')],
    ['Our last email', (m) => (m.last_out ? dayF(ctDay(m.last_out)) + (m.last_out_by ? ', ' + m.last_out_by : '') : 'Never')],
    ['Emails out / in', (m) => intF(m.n_out) + ' / ' + intF(m.n_in)],
    ['Status', (m) => m.status],
    ['Assigned', (m) => assignedOf(m.id)],
  ];
  const showMailPeople = (title, list, note) => showTable(title, MAIL_COLS, list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))), note);
  const showMailWeek = (w) => {
    const ids = new Set((w._people || []).map(String));
    const list = rows('b2b_mail_people').filter((m) => ids.has(String(m.id)));
    showMailPeople(`Prospects we emailed, week of ${dayF(w.week)}`, list, `${intF(w.sent)} emails went to ${intF(w.people_sent)} prospects that week and ${intF(w.received)} came back. Who wrote to us in a given week isn’t kept, only the count; “They wrote last” lists who wrote most recently.`);
  };
  const drawMail = () => {
    if (mailMissing()) {
      [mailStats, mailWeeks, mailTools, mailBody].forEach((n) => n.replaceChildren());
      mailKey.textContent = '';
      mailFoot.textContent = '';
      mailNote.textContent = 'Email history isn’t on this page yet. The private Claude Dashboard has it.';
      return;
    }
    const st = state(['b2b_mail_people']);
    if (st !== 'ok') {
      [mailStats, mailWeeks, mailTools, mailBody].forEach((n) => n.replaceChildren());
      mailKey.textContent = '';
      mailFoot.textContent = '';
      mailNote.textContent = st === 'loading' ? 'Loading the mailbox data…' : 'The mailbox data did not load, so email history isn’t shown. The rest of this page doesn’t depend on it.';
      mailNote.classList.toggle('cc-b2-bad', st === 'error');
      return;
    }
    mailNote.classList.remove('cc-b2-bad');
    const mp = rows('b2b_mail_people');
    const by = (k) => mp.filter((m) => m.status === k);
    const withAddr = mp.filter((m) => m.status !== 'No address');
    const emailed = mp.filter((m) => m.n_out > 0);
    const wroteBack = emailed.filter((m) => m.n_in > 0);
    /* Someone whose email came last has not always asked for something, and may have been answered on LinkedIn. */
    const owedMail = waitingOnCh('Email');
    const lastMail = by('They wrote last');
    const waiting = owedMail ? mp.filter((m) => owedMail.has(String(m.id))) : lastMail.filter((m) => m.in_days != null && m.in_days <= MAIL_RECENT);
    const waitingIds = new Set(waiting.map((m) => m.id));
    const wk = state(['b2b_mail_weeks']) === 'ok' ? rows('b2b_mail_weeks') : [];
    const thisW = wk[wk.length - 1] || null;
    const lastW = wk[wk.length - 2] || null;

    /* Stats. */
    mailStats.replaceChildren();
    const stat = (big, label, sub, go, cls) => {
      const c = el('div', 'cc-b2-mstat' + (cls ? ' ' + cls : ''));
      c.append(el('b', null, big), el('span', null, label));
      if (sub) c.append(Array.isArray(sub) ? fillParts(el('small'), sub) : el('small', null, sub));
      if (go) press(c, go);
      mailStats.append(c);
    };
    const pick = (k) => () => { mailFilter = k; mailAll = false; drawMail(); mailTools.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    const closed = lastMail.filter((m) => !waitingIds.has(m.id));
    stat(intF(waiting.length), waiting.length === 1 ? 'email waits on our reply' : 'emails wait on our reply', [`It asks for something, and nothing has gone out since on any channel, in the last ${MAIL_RECENT} days. `, nb(intF(closed.length), () => showMailPeople('Their email came last, and no reply is owed', closed, 'Answered on another channel, met or spoke since, a thank-you or an answer that asks nothing back, or older than ' + MAIL_RECENT + ' days.')), ` more wrote last by email and ${closed.length === 1 ? 'needs' : 'need'} no reply.`], () => showMailPeople('Emails waiting on our reply', waiting), waiting.length ? 'cc-b2-mwarn' : null);
    if (thisW) {
      const d = lastW ? thisW.people_sent - lastW.people_sent : null;
      stat(intF(thisW.people_sent), 'prospects emailed this week', lastW ? `${intF(lastW.people_sent)} last week (${d > 0 ? '+' : ''}${intF(d)}). Week starts Monday, CT.` : null, () => showMailWeek(thisW));
    }
    stat(pct(wroteBack.length, emailed.length), 'of the prospects we emailed wrote back', [nb(intF(wroteBack.length), () => showMailPeople('Emailed by us and wrote back', wroteBack)), ' of ', nb(intF(emailed.length), () => showMailPeople('Prospects we emailed', emailed)), '. Automatic replies and meeting responses don’t count.'], () => showMailPeople('Emailed by us and wrote back', wroteBack, `${intF(wroteBack.length)} of the ${intF(emailed.length)} prospects we emailed have written back.`));
    stat(intF(withAddr.length), 'of ' + intF(mp.length) + ' prospects have an email address in Zoho', [nb(intF(mp.length - withAddr.length), pick('No address')), ' can’t be matched.'], () => showMailPeople('Prospects with an email address in Zoho', withAddr));

    /* Weeks: sent and received, paired bars. */
    mailWeeks.replaceChildren();
    if (wk.length) {
      /* the dataset keeps every week since the mailboxes were read; the chart is the last 12, one row of bars (Dec 24,
         2026: 39 weeks wrapped into four rows and no bar had room to show) */
      const wk12 = wk.slice(-12);
      const peak = Math.max(1, ...wk12.map((w) => Math.max(w.sent, w.received)));
      wk12.forEach((w, i) => {
        const col = el('div', 'cc-b2-mcol' + (i === wk12.length - 1 ? ' cc-b2-wnow' : ''));
        const bars = el('span', 'cc-b2-mbars');
        const bs = el('i', 'cc-b2-msent'); bs.style.height = (w.sent / peak) * 100 + '%';
        const br = el('i', 'cc-b2-mrecv'); br.style.height = (w.received / peak) * 100 + '%';
        bars.append(bs, br);
        const nums = el('span', 'cc-b2-mnums'); nums.append(el('b', null, intF(w.sent)), document.createTextNode(' / '), el('b', null, intF(w.received)));
        col.append(nums, bars, el('small', null, dayF(w.week)));
        col.title = `Week of ${dayF(w.week)}: ${w.sent} emails sent to ${w.people_sent} prospects, ${w.received} received. Select to list the prospects we emailed.`;
        press(col, () => showMailWeek(w));
        mailWeeks.append(col);
      });
      mailKey.replaceChildren();
      const k1 = el('span', 'cc-b2-mk cc-b2-mk-sent', 'Sent by us'); const k2 = el('span', 'cc-b2-mk cc-b2-mk-recv', 'Received from prospects');
      mailKey.append(k1, k2, document.createTextNode(' Emails per week, last 12 weeks. This week is in progress.'));
    } else {
      mailKey.textContent = '';
    }

    /* Insight: does an email reply go with meeting us? */
    const metRate = (list) => (list.length ? list.filter((m) => m.met > 0).length / list.length : null);
    const silent = emailed.filter((m) => !m.n_in);
    const a = metRate(wroteBack);
    const b = metRate(silent);
    const quiet = by('Gone quiet').length;
    const quietBtn = nb(intF(quiet), pick('Gone quiet'));
    const quietTxt = [quietBtn, ` threads have gone quiet: they wrote before, and our last email was ${MAIL_QUIET} or more days ago.`];
    fillParts(mailNote, a != null && b != null && wroteBack.length >= 5
      ? ['Of prospects who wrote back by email, ', nb(pct(wroteBack.filter((m) => m.met > 0).length, wroteBack.length), () => showMailPeople('Wrote back by email and met us', wroteBack.filter((m) => m.met > 0))), ' have met us; of those emailed who never wrote back, ', nb(pct(silent.filter((m) => m.met > 0).length, silent.length), () => showMailPeople('Emailed, never wrote back, but met us', silent.filter((m) => m.met > 0))), '. ', ...(quiet ? quietTxt : [])]
      : quietTxt);

    /* Chips and table. */
    const counts = new Map(MAIL_STATUS.map((k) => [k, by(k).length]));
    if (!counts.get(mailFilter)) mailFilter = MAIL_STATUS.find((k) => counts.get(k)) || MAIL_STATUS[0];
    mailTools.replaceChildren(...MAIL_STATUS.filter((k) => counts.get(k)).map((k) => {
      const b2 = el('button', 'cc-chip', `${k} (${intF(counts.get(k))})`);
      b2.type = 'button'; b2.setAttribute('aria-pressed', String(mailFilter === k));
      b2.addEventListener('click', () => { mailFilter = k; mailAll = false; drawMail(); });
      return b2;
    }));
    const list = by(mailFilter).slice().sort((x, y) => {
      if (mailFilter === 'They wrote last') return (x.in_days ?? 1e9) - (y.in_days ?? 1e9);
      if (mailFilter === 'Gone quiet' || mailFilter === 'No reply yet' || mailFilter === 'Talking') return (x.out_days ?? 1e9) - (y.out_days ?? 1e9);
      return String(x.name).localeCompare(String(y.name));
    });
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    const noMail = mailFilter === 'Never emailed' || mailFilter === 'No address';
    (noMail ? ['Name', 'Company', 'Priority', 'Assigned', 'Met'] : ['Name', 'Company', 'Their last email', 'Our last email', 'Emails out / in', 'Assigned', 'Met', '']).forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.slice(0, mailAll ? 300 : 12).forEach((m) => {
      const tr = rowOpens(el('tr'), m.id);
      const n = el('td'); n.append(link('Contacts', m.id, m.name)); tr.append(n);
      const ac = el('td'); if (m.account_id) ac.append(link('Accounts', m.account_id, m.account)); else ac.textContent = 'No company'; tr.append(ac);
      if (noMail) {
        tr.append(el('td', null, m.priority ? 'P' + m.priority : 'Not set'), el('td', null, assignedOf(m.id)), el('td', null, m.met ? intF(m.met) : '—'));
      } else {
        const li = el('td', waitingIds.has(m.id) ? 'cc-b2-late' : null);
        li.textContent = m.last_in ? dayF(ctDay(m.last_in)) : 'Never'; if (m.last_in) li.append(el('small', null, daysF(m.in_days)));
        const lo = el('td'); lo.textContent = m.last_out ? dayF(ctDay(m.last_out)) : 'Never';
        if (m.last_out) lo.append(el('small', null, daysF(m.out_days) + (m.last_out_by ? ', ' + m.last_out_by : '')));
        tr.append(li, lo, el('td', null, intF(m.n_out) + ' / ' + intF(m.n_in)), el('td', null, assignedOf(m.id)), el('td', null, m.met ? intF(m.met) : '—'));
        const s = el('td'); if (m.status !== 'Bounced') s.append(sopBtn(m.status === 'They wrote last' || m.status === 'Gone quiet' ? 3 : m.status === 'Talking' ? 4 : 2)); tr.append(s);
      }
      tb.append(tr);
    });
    tbl.append(tb);
    mailBody.replaceChildren(tbl);
    if (list.length > 12) {
      const more = el('button', 'cc-go', mailAll ? 'Show the first 12' : `Show all ${intF(Math.min(list.length, 300))}`);
      more.type = 'button';
      more.addEventListener('click', () => { mailAll = !mailAll; drawMail(); });
      const bar = el('div', 'cc-tools'); bar.append(more);
      mailBody.append(bar);
    }
    const first = rows('b2b_mail')[0] || {};
    const boxes = first.mailboxes || 'info@, hemang@';
    mailFoot.textContent = `Mail as of ${first.as_of ? dayF(ctDay(first.as_of)) + ' (CT)' : 'the last refresh'}. Covers ${boxes}; mail sent only from another mailbox or a personal address won’t show. “They wrote last” is about email alone; whether a reply is owed is read from every channel.`;
  };

  /* LinkedIn conversations and connection requests (datasets li_dm and li_outreach; calcs b2b_li_people, b2b_li_queue). */
  let liFilter = 'they_wrote';
  let liAll = false;
  /* The card opens on the export's month (Hemang, Oct 29, 2026: “keep it as October”): who is left to reply to, who we
     wrote to and are waiting on, who we talked with, who connected that month, and who we connected with but never
     messaged. B2B campaign prospects only; Do Not Contact and Priority 9 and 11 are left out. All time shows the
     reviewed status of every conversation. */
  let liPeriod = 'month';
  let liGroup = 'reply';
  const liLastFrom = (p) => (p.last_in && (!p.last_out || p.last_in > p.last_out) ? 'them' : p.last_out ? 'us' : null);
  const LI_MONTH_GROUPS = [
    ['reply', 'Left to reply', (p, inM) => inM(p.last_in) && liLastFrom(p) === 'them' && !['pitching', 'pleasantries'].includes(p.status), 'Their message that month is the latest in the thread, and it isn’t a sales pitch or a pleasantry. Answer on LinkedIn, or close the loop.'],
    ['awaiting', 'We wrote, no answer yet', (p, inM) => inM(p.last_out) && liLastFrom(p) === 'us', 'Mack wrote that month and they haven’t answered. Follow up after a week, or switch to email.'],
    ['talked', 'Talked both ways', (p, inM) => inM(p.last_in) && inM(p.last_out), 'Messages went both ways that month.'],
    ['connected', 'Connected this month', (p, inM) => inM(p.connected_on ? p.connected_on + 'T12:00:00Z' : null), 'Accepted Mack’s request (or he accepted theirs) that month. Send the first message.'],
    ['never', 'Connected, never messaged', (p) => p.actual === 'connected' && !p.msgs, 'Connected with Mack on LinkedIn at any time, with no message either way. Start the conversation.'],
    ['pending', 'Request not accepted yet', (p) => p.actual === 'pending', 'Mack’s connection request is still pending. Follow up by email, or withdraw and retry later.'],
  ];
  const LI_ORDER = ['they_wrote', 'said_yes', 'talking', 'no_reply', 'pitching', 'declined', 'pleasantries', 'none'];
  const liHas = () => state(['li_dm']) === 'ok' && rows('li_dm').length > 0;
  /* A LinkedIn message that waits on us: the same answer Today's queue uses; without the follow-up list, the export's own review. */
  const liWaitList = () => {
    const live = waitingOnCh('LinkedIn'); const all = rows('b2b_li_people');
    return live ? all.filter((p) => live.has(String(p.id))) : all.filter((p) => p.reply_needed && p.last_in && !p.dnc && !['9', '11', '33'].includes(p.priority) && (Date.now() - Date.parse(p.last_in)) / 864e5 <= LI_REPLY_DAYS);
  };
  let liWaitIds = new Set();
  const liWaiting = (p) => liWaitIds.has(p.id);
  const LI_COLS = [
    ['Name', (p) => link('Contacts', p.id, p.name)],
    ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account) : p.account || 'No company')],
    ['Status', (p) => p.label + (liWaiting(p) ? ' (reply owed)' : '')],
    ['Their last message', (p) => (p.last_in ? dayF(ctDay(p.last_in)) : 'Never')],
    ['Our last message', (p) => (p.last_out ? dayF(ctDay(p.last_out)) : 'Never')],
    ['Messages out / in', (p) => intF(p.ours) + ' / ' + intF(p.theirs)],
    ['Priority', (p) => (p.priority ? 'P' + p.priority : 'Not set')],
    ['Assigned', (p) => assignedOf(p.id)],
    ['Note', (p) => p.note || '—'],
  ];
  const liAsk = (p) => { const who = followWho(); const w = who ? who.get(String(p.id)) : null; return w && w.reply.msg ? w : null; };
  const LI_WAIT_COLS = [
    ...LI_COLS.filter(([h]) => ['Name', 'Company', 'Priority', 'Assigned'].includes(h)),
    ['They wrote', (p) => { const w = liAsk(p); const at = w ? w.reply.msg.t : p.last_in; return at ? dayF(ctDay(at)) : '—'; }],
    ['What they said', (p) => { const w = liAsk(p); const m = w ? w.reply.msg : null; return m && m.text ? `“${clip(m.text, 160)}”` : (m && m.note) || p.note || '—'; }],
    ['Last from us', (p) => { const w = liAsk(p); return w && w.lastOurs ? dayF(ctDay(w.lastOurs)) + (w.oursLabel ? ' · ' + w.oursLabel : '') : 'Never'; }],
  ];
  const LI_WAIT_NOTE = 'Live, not from the export: a LinkedIn message to Mack or Shruti that asks for something, with nothing from us since on any channel, no meeting and no call. Answer on LinkedIn, or close the loop.';
  const showLiPeople = (title, list, note) => showTable(title, LI_COLS, list.slice().sort((a, b) => String(b.last || '').localeCompare(String(a.last || ''))), note);
  /* The connections block (targets of 7,500 and 1,000, and the monthly request table) was removed on Dec 17, 2026.
     Mack on the Dec 16 Sales Engine call: an old metric, too much data; the partner campaign grows connections by
     itself. A small trend of connections per outreach account is to replace it once the accounts are agreed. */
  const drawLi = () => {
    const clear = () => { [liStats, liTools, liBody].forEach((n) => n.replaceChildren()); liFoot.textContent = ''; liSrc.textContent = ''; liSrc.hidden = true; };
    const st = state(['li_dm', 'b2b_li_people']);
    if (st === 'loading') { clear(); liNote.textContent = 'Loading Mack’s LinkedIn data…'; return; }
    if (!liHas() || st !== 'ok') {
      clear();
      liPeriodBar.replaceChildren();
      liNote.textContent = liHas() || state(['li_dm']) === 'error' && !window.CC_MAIL_PRIVATE
        ? 'Mack’s LinkedIn data didn’t load, so LinkedIn conversations aren’t shown. The rest of this page doesn’t depend on it.'
        : 'LinkedIn conversations aren’t in this build of the page.';
      return;
    }
    const ppl = rows('b2b_li_people');
    const inEx = ppl.filter((p) => p.in_export);
    const by = (k) => ppl.filter((p) => p.status === k);
    const messaged = ppl.filter((p) => p.ours > 0);
    const wroteBack = messaged.filter((p) => p.theirs > 0);
    const waiting = liWaitList();
    liWaitIds = new Set(waiting.map((p) => p.id));
    const yes = state(['b2b_li_queue']) === 'ok' ? rows('b2b_li_queue').filter((a) => a.type === 'Meeting ask') : [];
    const yesIds = new Set(yes.map((a) => a.id));
    const asOf = (inEx.find((p) => p.as_of) || {}).as_of || null;
    const month = asOf ? ctDay(asOf).slice(0, 7) : todayCT().slice(0, 7);
    const monthName = monthF(month) + ' ' + month.slice(0, 4);
    const inM = (iso) => Boolean(iso) && ctDay(iso).slice(0, 7) === month;
    liPeriodBar.replaceChildren(...[['month', monthName], ['all', 'All time']].map(([k, label]) => {
      const b = el('button', 'cc-chip', label); b.type = 'button'; b.setAttribute('aria-pressed', String(liPeriod === k));
      b.addEventListener('click', () => { liPeriod = k; liAll = false; drawLi(); });
      return b;
    }));

    liStats.replaceChildren();
    /* Every tile says where its number comes from (Hemang, Dec 17, 2026, after Shruti reported "connected, never
       messaged" as wrong: it read 105 from an export 17 days old, and most of those people had been written to since).
       That one tile is now live; the rest stay on Mack's export and say so, with its date. */
    const asOfDay = asOf ? fullDayF(ctDay(asOf)) : null;
    const exAge = asOf ? Math.round((dayMs(todayCT()) - dayMs(ctDay(asOf))) / 864e5) : null;
    const exTag = { text: asOfDay ? `Mack’s export, ${dayF(ctDay(asOf))}` : 'Mack’s export' };
    const stat = (big, label, sub, go, cls, src) => {
      const c = el('div', 'cc-b2-mstat' + (cls ? ' ' + cls : ''));
      c.append(el('b', null, big), el('span', null, label));
      if (sub) c.append(Array.isArray(sub) ? fillParts(el('small'), sub) : el('small', null, sub));
      if (src) c.append(el('em', 'cc-b2-msrc' + (src.live ? ' is-live' : ''), src.text));
      if (go) press(c, go);
      liStats.append(c);
    };
    /* Our last message to each partner on any channel, from the follow-up list (follow.js), so the two cannot disagree. */
    const FV = window.CC_FOLLOW_VIEW;
    const sidesBy = FV && typeof FV.sides === 'function' ? FV.sides() : null;
    const exLine = `Mack’s LinkedIn export${asOfDay ? ` of ${asOfDay}` : ''}${exAge != null && exAge > 0 ? ` (${intF(exAge)} ${exAge === 1 ? 'day' : 'days'} old)` : ''}`;
    liSrc.hidden = false;
    liSrc.classList.toggle('cc-b2-lisrc-old', exAge != null && exAge > LI_STALE_DAYS);
    if (liPeriod === 'month') {
      const eligible = ppl.filter((p) => !p.dnc && !['9', '11', '33'].includes(p.priority));
      const live = eligible.filter((p) => p.in_export);
      const groups = LI_MONTH_GROUPS.map(([k, label, keep, note]) => ({ k, label, note, list: live.filter((p) => keep(p, inM)) }));
      const g = (k) => groups.find((x) => x.k === k);
      /* Connected, never messaged, live: connected by Zoho's LI Connect or on Mack's LinkedIn, and no message from our
         side on any channel the dashboard reads. Without the follow-up list it falls back to the export and says so. */
      const zohoBy = state(['b2b_people']) === 'ok' ? new Map(rows('b2b_people').map((p) => [String(p.id), p])) : new Map();
      if (sidesBy) {
        const nv = g('never');
        nv.live = true;
        nv.list = eligible.filter((p) => { const z = zohoBy.get(String(p.id)); const sd = sidesBy.get(String(p.id)); return ((z && z.connected) || p.actual === 'connected') && !(sd && sd.ours); });
        nv.note = 'Live, not from the export. Connected on LinkedIn (Zoho’s LI Connect, or Mack’s LinkedIn) with no message from our side on any channel the dashboard reads: email, Mack’s and Shruti’s LinkedIn, the bot’s conversation notes, WhatsApp, or a message marked as sent. A message nobody captured cannot be seen. Start the conversation.';
      }
      if (sidesBy) Object.assign(g('reply'), { live: true, list: waiting, note: LI_WAIT_NOTE });
      const pickG = (k) => () => { liGroup = k; liAll = false; drawLi(); liTools.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
      stat(intF(g('reply').list.length), 'left to reply to', g('reply').live ? 'Their message asks for something, and nothing has gone out since on any channel.' : `They wrote in ${monthF(month)} and the thread waits on us.`, pickG('reply'), g('reply').list.length ? 'cc-b2-mwarn' : null, g('reply').live ? { live: true, text: 'Live' } : exTag);
      stat(intF(g('awaiting').list.length), 'we wrote, no answer yet', `Mack wrote in ${monthF(month)}; their reply hasn’t come.`, pickG('awaiting'), null, exTag);
      stat(intF(g('never').list.length), 'connected, never messaged', g('never').live ? 'Connected, and no message from us on any channel: not reached out yet.' : 'No message either way since connecting: not reached out yet.', pickG('never'), g('never').list.length ? 'cc-b2-mwarn' : null, g('never').live ? { live: true, text: 'Live' } : exTag);
      const anyM = live.filter((p) => inM(p.last_in) || inM(p.last_out));
      stat(intF(anyM.length), `prospects messaged in ${monthF(month)}`, [nb(intF(g('talked').list.length), pickG('talked')), ' talked both ways; ', nb(intF(g('connected').list.length), pickG('connected')), ' connected this month.'], () => showLiPeople(`Messaged on LinkedIn in ${monthName}`, anyM), null, exTag);
      liSrc.textContent = g('never').live
        ? `Left to reply to and Connected, never messaged are live. Everything else on this card comes from ${exLine}: a message or a connection since then is not in it.`
        : `Everything on this card comes from ${exLine}: a message or a connection since then is not in it.`;
      liNote.textContent = `${monthName}${asOfDay ? `, the month of Mack’s export` : ''}. B2B campaign prospects only (Do Not Contact and Priority 9 and 11 left out), matched to Zoho by LinkedIn profile. All time shows every conversation’s reviewed status.`;
      if (!groups.some((x) => x.k === liGroup && x.list.length)) liGroup = (groups.find((x) => x.list.length) || groups[0]).k;
      liTools.replaceChildren(...groups.map((x) => {
        const b = el('button', 'cc-chip', `${x.label} (${intF(x.list.length)})`);
        b.type = 'button'; b.setAttribute('aria-pressed', String(liGroup === x.k));
        b.addEventListener('click', () => { liGroup = x.k; liAll = false; drawLi(); });
        return b;
      }));
      const cur = g(liGroup);
      const lst = liGroup === 'reply' && cur.live ? cur.list.slice().sort((x, y) => (liAsk(y) ? liAsk(y).reply.msg.t : 0) - (liAsk(x) ? liAsk(x).reply.msg.t : 0)) : cur.list.slice().sort((x, y) => String(y.last || y.connected_on || '').localeCompare(String(x.last || x.connected_on || '')) || String(x.name).localeCompare(String(y.name)));
      const linkCol = ['On Mack’s LinkedIn', (p) => (p.actual === 'connected' ? 'Connected' + (p.connected_on ? ', ' + fullDayF(p.connected_on) : '') : p.actual === 'pending' ? 'Request pending' + (p.invited_at ? ' since ' + fullDayF(ctDay(p.invited_at)) : '') : p.in_export ? 'Not connected' : 'Not in his export')];
      const fromThem = ['Last from them', (p) => { const sd = sidesBy ? sidesBy.get(String(p.id)) : null; return sd && sd.theirs ? fullDayF(ctDay(sd.theirs)) + (sd.theirsLabel ? ' · ' + sd.theirsLabel : '') : 'Never'; }];
      const few = LI_COLS.filter(([h]) => ['Name', 'Company', 'Priority', 'Assigned'].includes(h));
      const mcols = liGroup === 'reply' && cur.live ? LI_WAIT_COLS : liGroup === 'never' && cur.live ? few.concat([['LI Connect in Zoho', (p) => p.li || 'Empty'], linkCol, fromThem])
        : ['never', 'pending', 'connected'].includes(liGroup) ? few.concat([linkCol]) : LI_COLS;
      const t2 = el('table', 'cc-tbl'); const th2 = el('thead'); const hr2 = el('tr');
      mcols.forEach(([h]) => { const c = el('th', null, h); c.scope = 'col'; hr2.append(c); });
      th2.append(hr2); t2.append(th2);
      const tb2 = el('tbody');
      lst.slice(0, liAll ? 300 : 12).forEach((p) => {
        const tr = rowOpens(el('tr'), p.id);
        mcols.forEach(([h, f]) => { const td = el('td', (h === 'Their last message' || h === 'They wrote') && liGroup === 'reply' ? 'cc-b2-late' : null); const v = f(p); if (v instanceof Node) td.append(v); else td.textContent = v; tr.append(td); });
        tb2.append(tr);
      });
      t2.append(tb2);
      liBody.replaceChildren(el('p', 'cc-b2-insight', cur.note), lst.length ? t2 : el('p', 'cc-b2-insight', 'Nobody here.'));
      if (lst.length > 12) {
        const more = el('button', 'cc-go', liAll ? 'Show the first 12' : `Show all ${intF(Math.min(lst.length, 300))}`);
        more.type = 'button';
        more.addEventListener('click', () => { liAll = !liAll; drawLi(); });
        const bar = el('div', 'cc-tools'); bar.append(more);
        liBody.append(bar);
      }
    } else {
    liSrc.textContent = `${sidesBy ? 'The messages waiting on us are live. Everything else in this view' : 'Everything in this view'} comes from ${exLine}: a message or a connection since then is not in it.`;
    if (sidesBy) stat(intF(waiting.length), 'LinkedIn messages waiting on us', 'Their message asks for something, and nothing has gone out since on any channel.', () => showTable('LinkedIn messages waiting on us', LI_WAIT_COLS, waiting, LI_WAIT_NOTE), waiting.length ? 'cc-b2-mwarn' : null, { live: true, text: 'Live' });
    else stat(intF(waiting.length), 'LinkedIn messages waiting on us', `Their message asks or offers something, unanswered, in the last ${LI_REPLY_DAYS} days.`, () => showLiPeople('LinkedIn messages waiting on us', waiting, 'Their latest message asks a question, offers a time, shares a contact or proposes something, and Mack hasn’t answered.'), waiting.length ? 'cc-b2-mwarn' : null, exTag);
    stat(intF(yes.length), 'said yes, nothing booked', 'They agreed to talk on LinkedIn; no meeting held or booked since.', () => showLiPeople('Said yes on LinkedIn, nothing booked', ppl.filter((p) => yesIds.has(p.id)), 'Book the meeting they agreed to (SOP 4), then log it in Zoho.'), yes.length ? 'cc-b2-mwarn' : null, exTag);
    stat(pct(wroteBack.length, messaged.length), 'of the prospects Mack messaged wrote back', `${intF(wroteBack.length)} of ${intF(messaged.length)}.`, () => showLiPeople('Messaged on LinkedIn and wrote back', wroteBack, `${intF(wroteBack.length)} of the ${intF(messaged.length)} prospects Mack messaged have written back at least once.`), null, exTag);
    stat(intF(inEx.length), `of ${intF(ppl.length)} prospects found in Mack’s LinkedIn`, `By LinkedIn profile; ${intF(ppl.length - inEx.length)} have no profile in Zoho or aren’t in his export.`, () => showLiPeople('B2B prospects found in Mack’s LinkedIn', inEx, 'Matched by the LinkedIn profile in Zoho. A connection, a request or a message puts them in the export.'), null, exTag);

    const talkP3 = by('talking').filter((p) => p.priority === '3').length;
    const declinedOpen = by('declined').filter((p) => ['1', '3', '5'].includes(p.priority)).length;
    fillParts(liNote, [nb(intF(by('talking').length), () => showLiPeople('Two-way conversations on LinkedIn', by('talking'))), ' prospects are in a real two-way conversation on LinkedIn',
      ...(talkP3 ? [', ', nb(intF(talkP3), () => showLiPeople('Talking on LinkedIn, still at Priority 3', by('talking').filter((p) => p.priority === '3'), 'Move them to Priority 1 in Zoho.')), ' of them still at Priority 3 (move them to 1)'] : []), '. ',
      ...(declinedOpen ? [nb(intF(declinedOpen), () => showLiPeople('Declined on LinkedIn, still at Priority 1, 3 or 5', by('declined').filter((p) => ['1', '3', '5'].includes(p.priority)), 'Move them to Priority 9 in Zoho.')), ' declined but are still at Priority 1, 3 or 5. '] : []), 'The queue’s Update Zoho items list each change.']);

    const counts = new Map(LI_ORDER.map((k) => [k, by(k).length]));
    if (!counts.get(liFilter)) liFilter = LI_ORDER.find((k) => counts.get(k)) || LI_ORDER[0];
    liTools.replaceChildren(...LI_ORDER.filter((k) => counts.get(k)).map((k) => {
      const b = el('button', 'cc-chip', `${LI_STATUS[k]} (${intF(counts.get(k))})`);
      b.type = 'button'; b.setAttribute('aria-pressed', String(liFilter === k));
      b.addEventListener('click', () => { liFilter = k; liAll = false; drawLi(); });
      return b;
    }));
    const list = by(liFilter).slice().sort((x, y) => String(y.last || '').localeCompare(String(x.last || '')) || String(x.name).localeCompare(String(y.name)));
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    const cols = liFilter === 'none' ? LI_COLS.filter(([h]) => ['Name', 'Company', 'Priority', 'Assigned'].includes(h)).concat([['On LinkedIn', (p) => (p.actual === 'connected' ? 'Connected' + (p.connected_on ? ', ' + dayF(p.connected_on) : '') : p.actual === 'pending' ? 'Request pending' : 'Not connected')]]) : LI_COLS;
    cols.forEach(([h]) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.slice(0, liAll ? 300 : 12).forEach((p) => {
      const tr = rowOpens(el('tr'), p.id);
      cols.forEach(([h, f]) => { const td = el('td', h === 'Their last message' && liWaiting(p) ? 'cc-b2-late' : null); const v = f(p); if (v instanceof Node) td.append(v); else td.textContent = v; tr.append(td); });
      tb.append(tr);
    });
    tbl.append(tb);
    liBody.replaceChildren(tbl);
    if (list.length > 12) {
      const more = el('button', 'cc-go', liAll ? 'Show the first 12' : `Show all ${intF(Math.min(list.length, 300))}`);
      more.type = 'button';
      more.addEventListener('click', () => { liAll = !liAll; drawLi(); });
      const bar = el('div', 'cc-tools'); bar.append(more);
      liBody.append(bar);
    }
    }

    liFoot.textContent = `LinkedIn as of ${asOf ? dayF(ctDay(asOf)) + ' (CT)' : 'the last export'}, from Mack’s account only: requests and messages sent from another teammate’s account aren’t in it. Refreshed when Mack downloads a new export.`;
  };

  const monthF = (mo, style) => new Date(mo + '-01T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: style || 'long' });
  const showAdded = (title, list, note) => {
    drill.querySelector('h3').textContent = title + ' (' + intF(list.length) + ')';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    const liCol = !window.CC_ROWLINKS;
    ['Name', 'Company', 'Added', liCol ? 'LinkedIn' : null, 'Source', 'Assigned to', 'Counts toward 50'].filter(Boolean).forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.slice().sort((a, b) => b.day.localeCompare(a.day) || String(a.name).localeCompare(String(b.name))).forEach((r) => {
      const tr = el('tr');
      const n = el('td'); n.append(link('Contacts', r.id, r.name)); tr.append(n);
      const a = el('td'); if (r.account_id) a.append(link('Accounts', r.account_id, r.account)); else a.textContent = 'No company'; tr.append(a);
      tr.append(el('td', null, dayF(r.day)));
      if (liCol) { const li = el('td'); if (r.linkedin) { const x = el('a', 'cc-zlink', 'Profile'); x.href = r.linkedin; x.target = '_blank'; x.rel = 'noopener'; li.append(x); } else li.textContent = 'Missing'; tr.append(li); }
      tr.append(el('td', null, r.source), el('td', null, r.assigned || 'Not assigned'), el('td', r.counted ? (r.missing ? 'cc-b2-wait' : null) : 'cc-b2-late', r.counted ? (r.missing ? 'Yes. ' + r.missing : 'Yes') : r.reason));
      tb.append(tr);
    });
    tbl.append(tb);
    drillBody.replaceChildren(tbl);
    if (note) drillBody.prepend(el('p', 'cc-b2-insight', note));
    placeDrill();
    drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const showP5 = (list) => {
    drill.querySelector('h3').textContent = 'Priority 5 backlog (' + intF(list.length) + ')';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Created in Zoho', 'Priority', 'Assigned'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.forEach((r) => {
      const tr = el('tr');
      const n = el('td'); n.append(link('Contacts', r.id, r.name)); tr.append(n);
      const a = el('td'); if (r.account_id) a.append(link('Accounts', r.account_id, r.account)); else a.textContent = 'No company'; tr.append(a);
      tr.append(el('td', null, r.created ? dayF(r.created) + ', ' + r.created.slice(0, 4) : '—'), el('td', null, 'P' + r.priority), el('td', null, r.assigned || assignedOf(r.id)));
      tb.append(tr);
    });
    tbl.append(tb);
    drillBody.replaceChildren(el('p', 'cc-b2-insight', 'Tagged “May 2026 - 100 B2B” with Priority 5 now: the backlog the weekly transfer to Priority 3 picks from. Newest first.'), tbl);
    placeDrill();
    drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const drawScore = () => {
    const st = state(['b2b_scorecard']);
    scoreBody.replaceChildren();
    scoreFoot.textContent = '';
    scoreState.className = 'cc-b2-state';
    scoreState.textContent = '';
    if (st !== 'ok') {
      scoreBody.append(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'The B2B contact list didn’t load from Zoho, so this month’s additions can’t be counted. Reload, or check the source in the dashboard menu.' : 'Counting this month’s additions from Zoho…'));
      return;
    }
    const sc = rows('b2b_scorecard')[0];
    const all = rows('b2b_added_rows');
    if (!sc || !all.length) {
      scoreBody.append(el('p', 'cc-b2-insight', 'No contacts carry the “May 2026 - 100 B2B” tag yet. Add the first one with the SOP; it shows here once Zoho has it.'));
      return;
    }
    const inMonth = all.filter((r) => r.month === sc.month);
    const counted = inMonth.filter((r) => r.counted);
    scoreState.textContent = sc.status;
    scoreState.classList.add(sc.status === 'Behind' ? 'cc-b2-wait' : 'cc-b2-ok');

    /* Focal number, bar and pace. */
    const main = el('div', 'cc-b2-scoremain');
    const big = el('p', 'cc-b2-scorebig');
    big.classList.add(sc.actual >= sc.target ? 'cc-b2-scoremet' : 'cc-b2-scoreshort');
    big.append(el('b', null, intF(sc.actual)), el('span', null, 'of ' + intF(sc.target)));
    const bigLabel = el('p', 'cc-b2-scorelabel', `qualified partner prospects added in ${monthF(sc.month)}`);
    press(big, () => showAdded(`Counted toward ${monthF(sc.month)}’s target`, counted, 'Tagged “May 2026 - 100 B2B” and created in Zoho this month, not labeled only Client and not a repeat.'));
    big.title = 'List the contacts in this count';
    const bar = el('div', 'cc-b2-scorebar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `${sc.actual} of ${sc.target} added; ${sc.expected} expected by today`);
    const fill = el('i'); fill.style.width = Math.min(100, sc.pct * 100) + '%'; bar.append(fill);
    const mark = el('span', 'cc-b2-scoremark'); mark.style.left = Math.min(100, (sc.expected / sc.target) * 100) + '%'; mark.title = `Where the month should be by today: ${sc.expected}`; bar.append(mark);
    const barKey = el('p', 'cc-b2-scorekey');
    barKey.textContent = `${Math.round(sc.pct * 100)}% of the target. The tick marks where the month should be by today: ${intF(sc.expected)} after ${intF(sc.workdays_elapsed)} of ${intF(sc.workdays_total)} weekdays.`;
    main.append(big, bigLabel, bar, barKey);

    const facts = el('dl', 'cc-b2-scorefacts');
    const fact = (k, v, sub, go) => {
      const d = el('div', 'cc-b2-scorefact');
      d.append(el('dt', null, k), el('dd', null, v));
      if (sub) d.append(el('small', null, sub));
      if (go) press(d, go);
      facts.append(d);
    };
    const soFar = () => showAdded(`Counted toward ${monthF(sc.month)}’s target`, counted, `${intF(sc.actual)} counted so far against ${intF(sc.target)}: ${sc.remaining ? intF(sc.remaining) + ' still needed over ' + intF(sc.workdays_left) + ' weekdays left, about ' + (sc.per_week != null ? intF(sc.per_week) : '—') + ' a week.' : 'the target is met.'}`);
    fact('Still needed', intF(sc.remaining), sc.remaining ? (sc.workdays_left ? `${intF(sc.workdays_left)} weekdays left` : 'The month is over') : 'Target met', soFar);
    fact('Pace needed', sc.remaining && sc.per_week != null ? intF(sc.per_week) + ' a week' : '—', sc.remaining && sc.per_day != null ? `About ${sc.per_day < 1 ? sc.per_day.toFixed(1) : intF(Math.ceil(sc.per_day))} each weekday` : 'No more needed this month', soFar);
    fact('This week', intF(sc.week), `${intF(sc.last_week)} last week. Weeks start Monday, CT.`, () => showAdded('Counted this week', counted.filter((r) => r.day >= (() => { const t = new Date(sc.today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); })())));
    /* Compared with last month at the same day of the month, never its full total (Hemang, Dec 1, 2026): on the 1st
       the whole of last month read as a deficit. A day past last month's end takes its whole month. */
    const dom = Number(String(sc.today || '').slice(8, 10)) || 31;
    const prevBy = all.filter((r) => r.month === sc.prev_month && r.counted && Number(String(r.day).slice(8, 10)) <= dom).length;
    const diff = sc.actual - prevBy;
    fact(monthF(sc.prev_month) + ' total', intF(sc.prev_actual), `${intF(prevBy)} by the same day; ${monthF(sc.month)} is ${diff === 0 ? 'level' : intF(Math.abs(diff)) + (diff > 0 ? ' ahead' : ' behind')}`, () => showAdded(`Counted toward ${monthF(sc.prev_month)}`, all.filter((r) => r.month === sc.prev_month && r.counted)));
    const p5st = state(['b2b_p5_backlog']);
    const p5 = p5st === 'ok' ? rows('b2b_p5_backlog') : [];
    const level = p5st !== 'ok' ? null : p5.length < P5_WEAK ? ['weak', '▼ Weak'] : p5.length <= P5_STRONG ? ['building', 'Building'] : ['strong', '▲ Strong'];
    const p5card = el('article', 'cc-b2-p5card' + (level ? ' cc-b2-p5-' + level[0] : ''));
    p5card.id = 'b2-p5';
    const p5head = el('header', 'cc-b2-p5head');
    const badgeIcon = el('span', 'cc-b2-p5icon');
    badgeIcon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/></svg>';
    const p5titles = el('div');
    p5titles.append(el('h3', null, 'Priority 5 Backlog'), el('p', null, 'Top-of-funnel strength'));
    p5head.append(badgeIcon, p5titles);
    if (level) p5head.append(el('span', 'cc-b2-p5badge', level[1]));
    const p5num = el('p', 'cc-b2-p5num', p5st === 'ok' ? intF(p5.length) : p5st === 'loading' ? '…' : 'Unavailable');
    const p5sub = el('p', 'cc-b2-p5sub', p5st === 'error' ? 'The contact list didn’t load from Zoho, so the backlog can’t be counted.' : p5st === 'loading' ? 'Counting from Zoho…' : 'Waiting for selection. Not part of the 50.');
    const p5legend = el('p', 'cc-b2-p5legend');
    p5legend.append(el('b', null, 'Backlog strength:'), document.createTextNode(` under ${P5_WEAK} = Weak, ${P5_WEAK}–${P5_STRONG} = Building, over ${P5_STRONG} = Strong`));
    p5card.append(p5head, p5num, p5sub, p5legend);
    if (p5st === 'ok') { press(p5card, () => showP5(p5)); p5card.setAttribute('aria-label', `Priority 5 backlog: ${p5.length}, ${level[1].replace(/[▼▲] /, '')}. Open the list.`); }
    const side = el('div', 'cc-b2-scoreside');
    side.append(p5card, facts);
    const top = el('div', 'cc-b2-scoretop');
    top.append(main, side);

    /* Supporting: the monthly trend. */
    const sub = el('div', 'cc-b2-scoresub');
    const trend = el('figure', 'cc-b2-trend');
    trend.append(el('figcaption', null, `Counted per month, last four months. The dashed line is the target of ${ADD_TARGET}.`));
    const cols = el('div', 'cc-b2-trendcols');
    cols.style.gridTemplateColumns = `repeat(${sc.trend.length}, minmax(0, 1fr))`;
    const scale = Math.max(ADD_TARGET * 1.25, ...sc.trend.map((t2) => t2.actual));
    sc.trend.forEach((t2) => {
      const c = el('div', 'cc-b2-trendcol' + (t2.month === sc.month ? ' cc-b2-trendnow' : '') + (t2.actual >= ADD_TARGET ? ' cc-b2-trendmet' : ''));
      const b = el('span', 'cc-b2-trendbar');
      const i = el('i'); i.style.height = Math.min(100, (t2.actual / scale) * 100) + '%';
      const tl = el('span', 'cc-b2-trendtl'); tl.style.bottom = (ADD_TARGET / scale) * 100 + '%';
      b.append(i, tl);
      if (t2.actual > scale) b.classList.add('cc-b2-trendclip');
      c.append(el('b', null, intF(t2.actual)), b, el('small', null, monthF(t2.month, 'short')));
      c.title = `${monthF(t2.month)}: ${t2.actual} counted of ${t2.added} added`;
      press(c, () => showAdded(`Added in ${monthF(t2.month)}`, all.filter((r) => r.month === t2.month)));
      cols.append(c);
    });
    trend.append(cols);
    sub.append(trend);

    scoreBody.append(top, sub);
    const notCounted = inMonth.filter((r) => !r.counted);
    const incomplete = counted.filter((r) => r.missing);
    const toFix = [...notCounted, ...incomplete];
    const foot = [];
    if (notCounted.length) foot.push(`${intF(notCounted.length)} more ${notCounted.length === 1 ? 'was' : 'were'} added this month but ${notCounted.length === 1 ? 'doesn’t' : 'don’t'} count (labeled Client or a repeat).`);
    if (incomplete.length) foot.push(`${intF(incomplete.length)} counted ${incomplete.length === 1 ? 'contact is' : 'contacts are'} missing a name, company or LinkedIn profile.`);
    foot.push('Counted by the date Zoho created the contact; contacts tagged later don’t count as new.');
    scoreFoot.replaceChildren(document.createTextNode(foot.join(' ') + ' '));
    if (toFix.length) {
      const fix = el('button', 'cc-go', 'List the ones to fix'); fix.type = 'button';
      fix.addEventListener('click', () => showAdded(`Added in ${monthF(sc.month)}: records to fix`, toFix, 'Remove the B2B tag from clients and merge repeats; those count once fixed. Fill missing names, companies and LinkedIn profiles so the record is usable.'));
      scoreFoot.append(fix);
    }
  };

  const P3_ICON = {
    backlog: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    untouched: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
    pursued: '<path d="M21 3 10 14"/><path d="m21 3-7 18-4-7-7-4z"/>',
    connected: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="m15.5 11 2 2 4-4"/>',
    email: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    twoway: '<path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M19 9h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-3.5-3H12"/>',
  };
  const svgIcon = (name) => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'cc-p3-icon');
    svg.innerHTML = P3_ICON[name];
    return svg;
  };
  /* Priority at the moment of the change, beside Priority now. They differ when someone has moved on since, which is
     the point of these lists; marking the cell when it changed stops a correct row reading as a contradiction. */
  const prThen = (r, p) => {
    const then = r.pr_then == null ? null : String(r.pr_then);
    const now = p && p.priority != null ? String(p.priority) : null;
    const cell = el('td', then && now && then !== now ? 'cc-b2-wait' : null, then ? 'P' + then : 'Not set');
    if (then && now && then !== now) cell.title = `Was P${then} when this changed; now P${now}`;
    return cell;
  };
  const showP3 = (title, list, note, trans) => {
    drill.querySelector('h3').textContent = title + ' (' + intF(list.length) + ')';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    (trans ? ['Name', 'Company', 'Changed (CT)', 'From', 'To', 'Priority then', 'Priority now', 'LI Connect now', 'Assigned'] : ['Name', 'Company', 'Priority', 'LI Connect', 'Assigned', 'Met']).forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    const people = new Map(rows('p3_state').map((p) => [p.id, p]));
    list.forEach((r) => {
      const p = trans ? people.get(r.id) || { id: r.id, name: 'Contact ' + r.id } : r;
      const tr = el('tr');
      const n = el('td'); n.append(link('Contacts', p.id, p.name)); tr.append(n);
      const a = el('td'); if (p.account_id) a.append(link('Accounts', p.account_id, p.account)); else a.textContent = 'No company'; tr.append(a);
      if (trans) tr.append(el('td', null, r.src === 'linkedin' ? r.ct.slice(0, 10) + ' (LinkedIn)' : r.ct.replace('T', ' ').slice(0, 16)), el('td', null, r.from || 'Empty'), el('td', null, r.to || 'Empty'), prThen(r, p), el('td', null, p.priority ? 'P' + p.priority : 'Not set'), el('td', null, p.li || 'Empty'), el('td', null, assignedOf(p.id)));
      else tr.append(el('td', null, p.priority ? 'P' + p.priority : 'Not set'), el('td', null, p.li || 'Empty'), el('td', null, assignedOf(p.id)), el('td', null, p.met ? intF(p.met) : '—'));
      tb.append(tr);
    });
    tbl.append(tb);
    drillBody.replaceChildren(tbl);
    if (note) drillBody.prepend(el('p', 'cc-b2-insight', note));
    placeDrill();
    drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* CRM Owner tabs on the Priority 3 panel (Mack, Dec 2, 2026, Sri Harish MSA call: "so Shruti can see what is
     hers"). The owner is Zoho's Assigned, read through assignedOf (mtg_people), the same source as every other owner
     tab on this tab. Every card, every period cell and every list follows the choice: balances are rebuilt from the
     period's joined and left lists, which hold contact ids, so filtering them gives the owner's own net change.
     The choice is published as window.CC_P3_OWNER with a cc-p3-owner event so the inactive check below the panel
     (p3check.js, public site) follows it too. */
  let p3Owner = 'All';
  const p3Pick = (o) => { p3Owner = o; drawP3(); };
  const drawP3 = () => {
    p3Grid.replaceChildren();
    const st = state(['p3_state']);
    if (st !== 'ok') {
      p3Owners.replaceChildren();
      p3Note.textContent = st === 'error' ? 'The B2B contacts didn’t load from Zoho, so the Priority 3 panel can’t be worked out. Reload, or check the source in the dashboard menu.' : 'Loading Priority 3 from Zoho…';
      p3Note.classList.toggle('cc-b2-bad', st === 'error');
      return;
    }
    p3Note.classList.remove('cc-b2-bad');
    const pplAll = rows('p3_state');
    const asgOk = state(['mtg_people']) === 'ok';
    const ownOf = (id) => { const a = assignedOf(id); return a === NO_OWNER ? null : a; };
    if (asgOk) p3Owner = ownerTabs(p3Owners, pplAll.filter((p) => p.priority === '3').map((p) => ({ assigned: ownOf(p.id) })), p3Owner, p3Pick);
    else { p3Owners.replaceChildren(); p3Owner = 'All'; }
    const own = (id) => p3Owner === 'All' || (ownOf(id) || NO_OWNER) === p3Owner;
    window.CC_P3_OWNER = p3Owner;
    document.dispatchEvent(new CustomEvent('cc-p3-owner', { detail: { owner: p3Owner } }));
    const ppl = p3Owner === 'All' ? pplAll : pplAll.filter((p) => own(p.id));
    const ownT = (t) => (p3Owner === 'All' ? t : `${p3Owner === NO_OWNER ? 'No CRM Owner' : p3Owner}: ${t}`);
    const p3Show = (t, ...rest) => showP3(ownT(t), ...rest);
    const p3Table = (t, ...rest) => showTable(ownT(t), ...rest);
    const per = state(['p3_periods']) === 'ok' ? rows('p3_periods') : null;
    const pr = (k) => {
      const r = per ? per.find((x) => x.key === k) : null;
      if (!r || p3Owner === 'All') return r;
      const o = { ...r };
      Object.keys(P3_KPIS).forEach((x) => {
        o[x + '_in'] = (r[x + '_in'] || []).filter(own);
        o[x + '_out'] = (r[x + '_out'] || []).filter(own);
        o[x + '_net'] = o[x + '_in'].length - o[x + '_out'].length;
      });
      ['pursued', 'newly_connected', 'newly_email', 'promoted'].forEach((x) => { if (Array.isArray(r[x])) o[x] = r[x].filter((e) => own(e.id)); });
      return o;
    };
    const list = (f) => ppl.filter((p) => f({ pr: p.priority, li: p.li }));
    const signed = (n) => (n > 0 ? '+' + intF(n) : n < 0 ? '−' + intF(-n) : '0');
    const cell = (v) => (per ? v : '—');
    const kpi = (opt) => {
      const c = el('article', 'cc-p3-kpi cc-p3-' + opt.theme);
      c.id = 'b2-p3-' + opt.key;
      const h = el('header', 'cc-p3-head');
      h.append(svgIcon(opt.icon), el('h3', null, opt.label));
      const big = el('p', 'cc-p3-big', opt.big);
      c.append(h, big, el('p', 'cc-p3-sub', opt.sub));
      (opt.blocks || [{ rows: opt.rows }]).forEach((b) => {
        const blk = el('div', 'cc-p3-block');
        if (b.title) {
          const bt = el('p', 'cc-p3-btitle'); bt.append(document.createTextNode(b.title));
          if (b.total != null) bt.append(el('b', null, b.total));
          blk.append(bt);
        }
        const dl = el('dl', 'cc-p3-periods');
        b.rows.forEach(([k, v, go]) => {
          const d = el('div', go ? 'cc-p3-cellgo' : null); d.append(el('dt', null, k), el('dd', null, v));
          if (go) {
            d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', `${k}: ${v}. Open the list.`);
            d.addEventListener('click', (e) => { e.stopPropagation(); go(); });
            d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); go(); } });
          }
          dl.append(d);
        });
        blk.append(dl);
        if (b.foot) blk.append(el('p', 'cc-p3-foot', b.foot));
        c.append(blk);
      });
      if (opt.flag) {
        const f = el('p', 'cc-p3-flag', opt.flag);
        if (opt.flagGo) { const b = el('button', 'cc-p3-flaggo', opt.flagLabel || 'Open the list'); b.type = 'button'; b.addEventListener('click', (e) => { e.stopPropagation(); opt.flagGo(); }); b.addEventListener('keydown', (e) => e.stopPropagation()); f.append(document.createTextNode(' '), b); }
        c.append(f);
      }
      press(c, opt.go);
      c.setAttribute('aria-label', opt.label + ': ' + opt.big + '. Open the list.');
      p3Grid.append(c);
    };
    const PERIODS = [['yesterday', 'Yesterday', 'yesterday'], ['today', 'Today', 'today'], ['week', 'Week', 'this week'], ['month', 'Month', 'this month']];
    const NET_NAME = { backlog: 'Priority 3 backlog', untouched: 'Untouched (Priority 3, LI Connect empty)', pending: 'Pending requests (Priority 3, Requested)', connected: 'Connected (Priority 3)', email: 'Email Required (Priority 3)' };
    const byIdP3 = new Map(ppl.map((p) => [p.id, p]));
    const showNet = (k, key, word) => {
      const r = pr(key) || {};
      const asRow = (id, how) => ({ ...(byIdP3.get(id) || { id, name: 'Contact ' + id, priority: null, li: null }), how });
      const list = [...(r[k + '_in'] || []).map((id) => asRow(id, 'Joined')), ...(r[k + '_out'] || []).map((id) => asRow(id, 'Left'))];
      p3Table(`${NET_NAME[k]}: who joined or left ${word}`, [
        ['Change', (p) => p.how],
        ['Name', (p) => link('Contacts', p.id, p.name)],
        ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account) : p.account || 'No company')],
        ['Priority now', (p) => (p.priority ? 'P' + p.priority : 'Not set')],
        ['LI Connect now', (p) => p.li || 'Empty'],
        ['Assigned', (p) => assignedOf(p.id)],
      ], list, `Net change ${signed((r[k + '_net']) || 0)}: ${intF((r[k + '_in'] || []).length)} joined and ${intF((r[k + '_out'] || []).length)} left ${word}, rebuilt from Zoho’s Priority History and the LI Connect changes.`, 'No one joined or left in this period.');
    };
    const net = (k) => PERIODS.map(([key, label, word]) => [label, cell(signed((pr(key) || {})[k + '_net'])), per ? () => showNet(k, key, word) : null]);
    const EVT_NAME = { pursued: 'New requests sent (Priority 3)', newly_connected: 'Newly connected (Priority 3)', newly_email: 'Newly Email Required (Priority 3)', promoted: 'New two-way conversations (Priority 3 to 1 while Connected)' };
    const evt = (k) => PERIODS.map(([key, label, word]) => [label, cell(intF(((pr(key) || {})[k] || []).length)), per ? () => p3Show(`${EVT_NAME[k]}, ${word}`, (pr(key) || {})[k] || [], 'Each contact once, with the change recorded (Priority from Zoho’s Priority History; LI Connect from the daily check, or from Mack’s LinkedIn export before tracking began, marked LinkedIn).', true) : null]);
    const evtList = (k, title) => () => {
      if (!per) { p3Show(title + ': this month', [], 'The change history didn’t load, so changes can’t be listed. Reload, or check the sources in the dashboard menu.', true); return; }
      p3Show(title + ' this month', (pr('month') || {})[k] || [], 'Each contact once, with the change recorded (Priority from Zoho’s Priority History; LI Connect from the daily check, or from Mack’s LinkedIn export before tracking began, marked LinkedIn).', true);
    };

    const backlog = list(P3_KPIS.backlog);
    const untouched = list(P3_KPIS.untouched);
    const pending = list(P3_KPIS.pending);
    const connected = list(P3_KPIS.connected);
    const email = list(P3_KPIS.email);
    const p1c = ppl.filter((p) => p.priority === '1' && p.li === 'Connected');

    kpi({ key: 'backlog', theme: 'neutral', icon: 'backlog', label: 'Priority 3 backlog', big: intF(backlog.length), sub: 'Current total', rows: net('backlog'), go: () => p3Show('Priority 3 backlog', backlog) });
    kpi({ key: 'untouched', theme: untouched.length ? 'bad' : 'good', icon: 'untouched', label: 'Untouched records', big: intF(untouched.length), sub: untouched.length ? 'LI Connect is empty: no request sent' : 'All contacts pursued', rows: net('untouched'), flag: untouched.length ? 'Action required until this reaches 0' : null, go: () => p3Show('Untouched: Priority 3, LI Connect empty', untouched, 'Send each one a connection request (SOP 2) and set LI Connect to Requested.') });
    kpi({ key: 'pursued', theme: 'progress', icon: 'pursued', label: 'Pursued / pending', big: intF(pending.length), sub: 'Requests pending now', blocks: [{ title: 'New requests sent', rows: evt('pursued') }, { title: 'Pending total ', total: intF(pending.length), rows: net('pending'), foot: 'Net change in pending requests' }], go: () => p3Show('Pending: Priority 3, LI Connect Requested', pending, 'Requests pending now. New requests sent today, this week or this month open from the cells below.') });
    kpi({ key: 'connected', theme: 'teal', icon: 'connected', label: 'Contacts connected', big: intF(connected.length), sub: 'Priority 3 at Connected now', rows: evt('newly_connected'), go: () => p3Show('Connected: Priority 3, LI Connect Connected', connected, 'An accepted connection isn’t a conversation yet. When they write back or talk with us, move them to Priority 1.') });
    kpi({ key: 'email', theme: 'gray', icon: 'email', label: 'Email Required', big: intF(email.length), sub: 'Blocked — No action available', rows: evt('newly_email'), go: () => p3Show('Email Required: Priority 3', email, 'Tracking only. LinkedIn needs their email to send a request, so there is nothing to do here for now.') });
    /* Two-way means they replied to us, not just a Priority: a meeting held (Zoho, Outlook or Fireflies), an email from
       them, or a reviewed LinkedIn conversation (talking, wrote last, said yes). Every Priority 1 prospect is checked, and
       Priority 3 prospects with a reply on record are named so they can be moved up. */
    const mtgBy = state(['mtg_people']) === 'ok' ? new Map(rows('mtg_people').map((x) => [x.id, x])) : new Map();
    const mailBy = mailOk() ? new Map(rows('b2b_mail_people').map((x) => [x.id, x])) : new Map();
    const liBy = state(['b2b_li_people']) === 'ok' ? new Map(rows('b2b_li_people').filter((x) => x.in_export).map((x) => [x.id, x])) : new Map();
    const LI_TWO = new Set(['talking', 'they_wrote', 'said_yes']);
    /* Shruti's LinkedIn conversations (Hemang, Nov 13, 2026). `li_dm` is built from Mack's export alone, and Shruti runs
       the B2B LinkedIn outreach, so until now her replies were invisible here: a prospect she had been talking to for
       weeks sat under "Priority 1, no reply found" and the two-way count could not move on her work. Her reviewed DMs
       already exist in `shruti_network` for Mack's Network tab; this joins them by LinkedIn profile (`liKey`) through
       `b2b_added_rows`, which carries both the Zoho id and the profile URL, because `b2b_people` has no URL to match on
       and `sn_rows` lives in network.js, which loads after this file. Done here in the view rather than inside
       `b2b_li_people` so a build without her export behaves exactly as before. */
    const snBy = new Map();
    const bySlug = new Map();
    if (state(['b2b_added_rows']) === 'ok') rows('b2b_added_rows').forEach((r) => { const k = liKey(r.linkedin); if (k && !bySlug.has(k)) bySlug.set(k, String(r.id)); });
    /* LinkedIn messages both ways, straight from Mack's and Shruti's latest exports (li_twoway, sealed beside
       li_invites; Hemang, Dec 3, 2026: "check the contact if there is two way communication"). Mechanical, no review:
       a one-to-one conversation, or a group with one person outside the team, where they wrote at least once and our
       side at least once. It is what keeps this card current between the reviewed rebuilds of li_dm and shruti_network. */
    const twBy = new Map();
    const twAsOf = {};
    if (state(['li_twoway']) === 'ok') rows('li_twoway').forEach((r) => {
      if (r.kind === 'export') { twAsOf[r.who] = r.as_of; return; }
      const id = bySlug.get(liKey('linkedin.com/in/' + r.slug));
      if (!id) return;
      const prev = twBy.get(id);
      if (!prev || String(r.last_in) > String(prev.last_in)) twBy.set(id, r);
    });
    /* The Chief of Staff bot's conversation notes: they wrote after our side had written (the engine's firstTwoWay,
       the same rule as New two-way conversations in Who we spoke with), so a reply sent on any channel the bot saw counts. */
    const ntBy = window.CC_NOTES && state(['contact_notes']) === 'ok'
      ? window.CC_NOTES.firstTwoWay(rows('contact_notes').filter((r) => window.CC_NOTES.isBotNote(r)).map((r) => window.CC_NOTES.parseNote(r))) : new Map();
    if (state(['shruti_network']) === 'ok' && bySlug.size) {
      rows('shruti_network').forEach((r) => {
        const k = liKey(r.url || r.linkedin);
        const id = k ? bySlug.get(k) : null;
        if (!id) return;
        let dm = r.dm;
        if (typeof dm === 'string') { try { dm = JSON.parse(dm); } catch (e) { dm = null; } }
        /* A profile should appear once in her export, but if it ever appears twice, keep the newest conversation
           rather than whichever row happened to be last — arbitrary order must not decide what the count shows. */
        if (!dm || !dm.status) return;
        const prev = snBy.get(id);
        if (!prev || String(dm.last || '') > String(prev.last || '')) snBy.set(id, dm);
      });
    }
    /* Every date says its year when it is not this year (Dec 16, 2026 Sales Engine call: a reply from last December
       and one from last week both read "Dec 3"), and each person carries the day of their newest reply, so the
       Priority 3 list can be split into recent and older. */
    const thisYear = todayCT().slice(0, 4);
    const dayYF = (d) => { const x = String(d || '').slice(0, 10); return !x ? '' : x.slice(0, 4) === thisYear ? dayF(x) : fullDayF(x); };
    /* Our newest message to each person, on any channel, beside their last reply (Dec 17, 2026 Sales Engine call: the
       Priority 3 lists showed a reply from months ago and nothing of the follow-up sent last week, so nobody could tell
       who was already being worked). From the follow-up list (follow.js), so the two cannot disagree. */
    const twFV = window.CC_FOLLOW_VIEW;
    const twSides = twFV && typeof twFV.sides === 'function' ? twFV.sides() : null;
    /* Their newest message on a channel the sources below do not read, or newer than all of them: a WhatsApp chat, a text, a
       LinkedIn message since the last export (Dec 28, 2026: a reply of Dec 26 stood under "older" as one of March). */
    const newestOfTheirs = (id) => { const sd = twSides && twSides.get(String(id)); const day = sd && sd.theirs ? ctDay(sd.theirs) : null; return day ? { day, ch: String(sd.theirsLabel || '').replace(/ \(note\)|, nothing asked/g, '') } : null; };
    const proofOf = (p) => {
      const out = []; const days = [];
      const add = (text, day) => { out.push(text); if (day && /^\d{4}-\d{2}-\d{2}/.test(String(day))) days.push(String(day).slice(0, 10)); };
      const mt = mtgBy.get(p.id); if (mt && mt.n > 0) add(`${intF(mt.n)} ${mt.n === 1 ? 'meeting' : 'meetings'} held, last ${dayYF(mt.last)}`, mt.last);
      const ml = mailBy.get(p.id); if (ml && ml.n_in > 0) add(`${intF(ml.n_in)} ${ml.n_in === 1 ? 'email' : 'emails'} from them, last ${dayYF(ctDay(ml.last_in))}`, ctDay(ml.last_in));
      const lk = liBy.get(p.id); if (lk && lk.theirs > 0 && LI_TWO.has(lk.status)) add(`LinkedIn: ${lk.label.toLowerCase()}${lk.last_in ? ', last ' + dayYF(ctDay(lk.last_in)) : ''}`, lk.last_in ? ctDay(lk.last_in) : null);
      const sn = snBy.get(p.id); if (sn && LI_TWO.has(sn.status)) add(`LinkedIn (Shruti): ${String(LI_STATUS[sn.status] || sn.status).toLowerCase()}${sn.last ? ', last ' + dayYF(ctDay(sn.last)) : ''}`, sn.last ? ctDay(sn.last) : null);
      const tw = twBy.get(p.id); if (tw && !out.some((x) => x.startsWith('LinkedIn'))) add(`LinkedIn messages both ways (${tw.who === 'shruti' ? 'Shruti' : 'Mack'}): ${intF(tw.n_in)} from them, last ${dayYF(tw.last_in)}`, tw.last_in);
      const nt = ntBy.get(String(p.id)); if (nt) add(`Conversation note: they wrote back ${dayYF(nt.on)}`, nt.on);
      const nw = newestOfTheirs(p.id); if (nw && !days.some((d) => d >= nw.day)) add(`${nw.ch || 'Message'}: they wrote ${dayYF(nw.day)}`, nw.day);
      return { proof: out, replied: days.sort().pop() || null };
    };
    const P3_RECENT_DAYS = 30;
    const recentFrom = new Date(dayMs(todayCT()) - P3_RECENT_DAYS * 864e5).toISOString().slice(0, 10);
    const byReply = (a, b) => String(b.replied || '').localeCompare(String(a.replied || '')) || String(a.name).localeCompare(String(b.name));
    const p1all = ppl.filter((p) => p.priority === '1').map((p) => ({ ...p, ...proofOf(p) }));
    const twoWay = p1all.filter((p) => p.proof.length);
    const unproven = p1all.filter((p) => !p.proof.length);
    const p3Talking = ppl.filter((p) => p.priority === '3').map((p) => ({ ...p, ...proofOf(p) })).filter((p) => p.proof.length).sort(byReply);
    /* Priority 3 to 1 stays a person's call (Hemang, Dec 17, 2026: never on its own). The list is split so the people
       who replied in the last P3_RECENT_DAYS days, the ones worth the check, are not buried under old threads. */
    const p3Recent = p3Talking.filter((p) => p.replied && p.replied >= recentFrom);
    const p3Older = p3Talking.filter((p) => !(p.replied && p.replied >= recentFrom));
    const srcGap = [mtgBy.size ? null : 'meetings', mailBy.size ? null : 'email', liBy.size || twBy.size ? null : 'LinkedIn', ntBy.size ? null : 'conversation notes'].filter(Boolean);
    /* How current the LinkedIn evidence is (Hemang, Nov 13, 2026). Both LinkedIn sources are hand-made exports, so this
       number silently stops moving when nobody downloads a new one — which is exactly how it read as a broken count for
       days. The card now says how old each export is and goes amber past LI_STALE_DAYS, so a frozen input announces
       itself instead of looking like a flat week. Meetings and email come from the hourly feed and need no such note. */
    const newest = (vals) => vals.filter(Boolean).map((v) => ctDay(v)).filter(Boolean).sort().pop() || null;
    const liAsOf = newest([...liBy.values()].map((x) => x.as_of).concat(twAsOf.mack || null));
    const snAsOf = newest([...snBy.values()].map((d) => d.last).concat(twAsOf.shruti || null));
    const agedays = (d) => (d ? Math.round((dayMs(todayCT()) - dayMs(d)) / 864e5) : null);
    const liAge = agedays(liAsOf);
    const snAge = agedays(snAsOf);
    const stale = [
      (liBy.size || twAsOf.mack) && liAge != null && liAge > LI_STALE_DAYS ? `Mack’s is ${intF(liAge)} days old` : null,
      (snBy.size || twAsOf.shruti) && snAge != null && snAge > LI_STALE_DAYS ? `Shruti’s is ${intF(snAge)} days old` : null,
    ].filter(Boolean);
    const liFresh = [
      liBy.size || twAsOf.mack ? `Mack’s export ${liAsOf ? 'as of ' + dayF(liAsOf) : 'date unknown'}` : null,
      snBy.size || twAsOf.shruti ? `Shruti’s ${snAsOf ? 'as of ' + dayF(snAsOf) : 'date unknown'}` : 'Shruti’s LinkedIn is not in this build',
    ].filter(Boolean).join('; ');
    const lastOursCol = twSides ? [['Last from us', (p) => { const sd = twSides.get(String(p.id)); return sd && sd.ours ? fullDayF(ctDay(sd.ours)) + (sd.oursLabel ? ' · ' + sd.oursLabel : '') : 'Never'; }]] : [];
    const TW_COLS = [
      ['Name', (p) => link('Contacts', p.id, p.name)],
      ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account) : p.account || 'No company')],
      ['Priority', (p) => (p.priority ? 'P' + p.priority : 'Not set')],
      ['LI Connect', (p) => p.li || 'Empty'],
      ['Assigned', (p) => assignedOf(p.id)],
      ['Last reply', (p) => (p.replied ? fullDayF(p.replied) : '—')],
      ...lastOursCol,
      ['Reply on record', (p) => (p.proof.length ? p.proof.join('; ') : 'None found: no meeting, email, LinkedIn reply or conversation note')],
    ];
    const twNote = `A two-way conversation means they replied: a meeting held (Zoho, Outlook or Fireflies), an email from them, LinkedIn messages both ways on Mack’s or Shruti’s account, a conversation note from the Chief of Staff bot showing they wrote back after we wrote, or a newer message on any channel the follow-up list reads.${srcGap.length ? ` Not in this build: ${srcGap.join(', ')}, so some replies may be missing.` : ''} LinkedIn comes from hand-made exports, not a live feed — ${liFresh}${stale.length ? `, so a reply since then is not here yet` : ''}. Meetings and email refresh hourly. Calls, texts or WhatsApp the team didn’t log can’t be seen.${twSides ? ' Last from us is our newest message on any channel the dashboard reads (email, both LinkedIn accounts, the bot’s conversation notes, WhatsApp, or one marked as sent); select the column to sort by it.' : ''}`;
    const since = (pr('all') || {}).tracked;
    kpi({ key: 'twoway', theme: 'good', icon: 'twoway', label: 'Two-way conversations', big: intF(twoWay.length + p3Talking.length),
      sub: 'Priority 1 and 3 prospects who replied: a meeting, or a message on any channel',
      blocks: [
        { title: 'Who replied', rows: [
          ['Priority 1', intF(twoWay.length), () => p3Table('Two-way conversations: Priority 1 who replied', TW_COLS, twoWay, twNote)],
          [`Priority 3, last ${P3_RECENT_DAYS} days`, intF(p3Recent.length), () => p3Table(`Two-way conversations: Priority 3 who replied in the last ${P3_RECENT_DAYS} days`, TW_COLS, p3Recent, twNote + ' Check each one: when it is a real conversation, move them to Priority 1 in Zoho. Nothing moves on its own.')],
          ['Priority 3, older', intF(p3Older.length), () => p3Table(`Two-way conversations: Priority 3 whose last reply is older than ${P3_RECENT_DAYS} days`, TW_COLS, p3Older, twNote + ' Their last reply on record is older, newest first. Many rest on an old thread, so check before moving anyone.')],
          ['P1, no reply', intF(unproven.length), () => p3Table('Priority 1 with no reply found', TW_COLS, unproven, twNote + ' Confirm the conversation and log it in Zoho, or move them back to Priority 3.')],
        ] },
        { title: since ? `New since ${dayF(since)} (Priority 3 to 1 while Connected)` : 'New (Priority 3 to 1 while Connected)', rows: evt('promoted') },
      ],
      /* Two things can be wrong at once: records needing a Priority move, and LinkedIn evidence too old to trust the
         count at all. The staleness warning comes first, because it changes how the number itself should be read. Who needs
         a move is the row under the cards since Dec 28, 2026 (priocheck.js); without it the card says it, as before. */
      flag: [
        stale.length ? `LinkedIn evidence is out of date (${stale.join(', ')}), so replies on LinkedIn since then are not in this count \u2014 download fresh exports before reading it as flat.` : null,
        window.CC_PRIO ? null : p3Recent.length ? `${intF(p3Recent.length)} at Priority 3 replied in the last ${P3_RECENT_DAYS} days: check them and move the real conversations to 1.` : null,
        window.CC_PRIO ? null : p3Older.length ? `${intF(p3Older.length)} more at Priority 3 rest on older replies.` : null,
        window.CC_PRIO ? null : unproven.length ? `${intF(unproven.length)} at Priority 1 show no reply: confirm or move back to 3.` : null,
      ].filter(Boolean).join(' ') || null,
      flagGo: unproven.length && !window.CC_PRIO ? () => p3Table('Priority 1 with no reply found', TW_COLS, unproven, twNote + ' Confirm the conversation and log it in Zoho, or move them back to Priority 3.') : null,
      flagLabel: unproven.length ? `List the ${intF(unproven.length)}` : null,
      go: () => p3Table('Two-way conversations: Priority 1 and 3 who replied', TW_COLS, [...twoWay, ...p3Talking],
        twNote + ` Listed: Priority 1 (${intF(twoWay.length)}), then Priority 3 (${intF(p3Talking.length)}; ${intF(p3Recent.length)} replied in the last ${P3_RECENT_DAYS} days), newest reply first. The ${intF(unproven.length)} at Priority 1 with no reply found open from the card’s flag line.`) });

    const m = pr('month');
    p3Note.textContent = (p3Owner === 'All' ? '' : `Showing B2B prospects ${ownerLabel(p3Owner)}. `) + (!per
      ? 'Today, Week and Month show — because the change history (Zoho’s Priority History and the daily LI Connect check) didn’t load. Reload, or check the sources in the dashboard menu; nothing is estimated.'
      : (m && m.partial ? (m.li_from
        ? `Priority changes are counted from ${dayF(m.tracked)}, when tracking began; before that Priority is taken as it stood then. LI Connect changes before ${dayF(m.tracked)} come from Mack’s LinkedIn export (requests he sent and their acceptances, from ${dayF(m.li_from)}); requests sent from another teammate’s account aren’t in it. `
        : `Changes are counted from ${dayF(m.tracked)}, when tracking began, so this week’s and this month’s figures are partial. `) : '') + 'Priority changes come from Zoho’s Priority History as they happen; LI Connect changes from a daily check, so they show up the next morning, dated at the contact’s last edit. Times are Central; weeks start Monday.');
  };

  const drawMonday = () => {
    const st = state(['b2b_p3_queue']);
    if (st !== 'ok') {
      monTools.replaceChildren(); monMore.replaceChildren();
      monBody.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'The B2B contacts didn’t load from Zoho, so the Priority 3 queue can’t be shown.' : 'Loading the Priority 3 queue…'));
      return;
    }
    const all = rows('b2b_p3_queue');
    const kinds = ['All', ...P3Q_STEPS.map((x) => x[0]).filter((k) => all.some((r) => r.status === k))];
    if (!kinds.includes(monFilter)) monFilter = 'All';
    monTools.replaceChildren(...kinds.map((k) => {
      const b = el('button', 'cc-chip', `${k} (${intF(k === 'All' ? all.length : all.filter((r) => r.status === k).length)})`);
      b.type = 'button'; b.setAttribute('aria-pressed', String(monFilter === k));
      b.addEventListener('click', () => { monFilter = k; monPage = 0; drawMonday(); });
      return b;
    }));
    const mon = all.filter((r) => monFilter === 'All' || r.status === monFilter);
    if (!mon.length) { monBody.replaceChildren(el('p', 'cc-b2-insight', 'Nobody is at Priority 3 right now. The weekly transfer from Priority 5 fills this queue.')); monMore.replaceChildren(); return; }
    const pages = Math.max(1, Math.ceil(mon.length / MONDAY));
    if (monPage >= pages) monPage = 0;
    const list = mon.slice(monPage * MONDAY, monPage * MONDAY + MONDAY);
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    ['#', 'Contact', 'Role', 'LI Connect', 'Next step', 'Why this person'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.forEach((m, i) => {
      const tr = rowOpens(el('tr'), m.id);
      const who = el('td'); who.append(link('Contacts', m.id, m.name)); if (m.account) who.append(el('small', null, m.account));
      const nx = el('td', m.status === 'Untouched' ? 'cc-b2-late' : null); nx.append(document.createTextNode(m.next + ' ')); if (m.sop) nx.append(sopBtn(m.sop));
      const ev = el('td'); const chips = el('span', 'cc-b2-ev'); m.evidence.forEach((x) => chips.append(el('span', null, x))); if (!m.evidence.length) chips.append(el('span', 'cc-b2-none', 'No evidence on record')); ev.append(chips);
      tr.append(el('td', null, String(monPage * MONDAY + i + 1)), who, el('td', null, m.title || 'No title'), el('td', null, m.li || 'Empty'), nx, ev);
      tb.append(tr);
    });
    tbl.append(tb);
    monBody.replaceChildren(tbl, el('p', 'cc-b2-insight', 'Untouched: send the connection request and set LI Connect to Requested. Connected: start a conversation; once they write back or talk with us, set Priority to 1.'));
    const prev = el('button', 'cc-go', 'Previous 10'); prev.type = 'button'; prev.disabled = monPage === 0; prev.addEventListener('click', () => { monPage -= 1; drawMonday(); });
    const next = el('button', 'cc-go', 'Next 10'); next.type = 'button'; next.disabled = monPage >= pages - 1; next.addEventListener('click', () => { monPage += 1; drawMonday(); });
    monMore.replaceChildren(prev, next, el('span', 'cc-b2-insight', `${intF(mon.length)} at Priority 3${monFilter === 'All' ? '' : ', ' + monFilter.toLowerCase()}, page ${monPage + 1} of ${pages}`));
  };

  /* Meeting frequency and relationship depth. */
  const MTG_ICON = {
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.9-4.2 4-6.5 8-6.5s7.1 2.3 8 6.5"/>',
    group: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.2 14.8c1.7.8 2.9 2.6 3.3 5.2"/>',
  };
  const mtgIcon = (name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'cc-mt-icon');
    svg.innerHTML = MTG_ICON[name];
    return svg;
  };
  const whenF = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT';
  const fullDayF = (s) => new Date(String(s).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  let sparkSeq = 0;
  const spark = (pts, label) => {
    const ns = 'http://www.w3.org/2000/svg';
    const W = 160; const H = 40; const P = 3;
    const vals = pts.map((p) => p.n);
    const max = Math.max(1, ...vals.filter((v) => v != null));
    const known = pts.map((p, i) => ({ i, n: p.n })).filter((p) => p.n != null);
    const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, pts.length - 1);
    const yv = (v) => H - P - (v / max) * (H - 2 * P);
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'cc-mt-spark');
    svg.setAttribute('role', 'img');
    const first = known[0]; const last = known[known.length - 1];
    svg.setAttribute('aria-label', `${label}, last ${MTG_WEEKS} weeks: ${intF(first.n)} on ${dayF(pts[first.i].day)}, ${intF(last.n)} now`);
    const line = known.map((p, j) => `${j ? 'L' : 'M'}${x(p.i).toFixed(1)} ${yv(p.n).toFixed(1)}`).join(' ');
    const area = document.createElementNS(ns, 'path');
    area.setAttribute('d', `${line} L${x(last.i).toFixed(1)} ${H} L${x(first.i).toFixed(1)} ${H} Z`); area.setAttribute('class', 'cc-mt-area');
    const gid = 'cc-mt-g' + (sparkSeq += 1);
    const defs = document.createElementNS(ns, 'defs');
    const lg = document.createElementNS(ns, 'linearGradient');
    lg.setAttribute('id', gid); lg.setAttribute('x1', '0'); lg.setAttribute('y1', '0'); lg.setAttribute('x2', '0'); lg.setAttribute('y2', '1');
    [['0', '0.42'], ['1', '0']].forEach(([o, a]) => { const st = document.createElementNS(ns, 'stop'); st.setAttribute('offset', o); st.setAttribute('class', 'cc-mt-stop'); st.style.stopOpacity = a; lg.append(st); });
    defs.append(lg);
    svg.append(defs);
    area.style.fill = `url(#${gid})`;
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', line); path.setAttribute('class', 'cc-mt-line'); path.setAttribute('vector-effect', 'non-scaling-stroke');
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', x(last.i).toFixed(1)); dot.setAttribute('cy', yv(last.n).toFixed(1)); dot.setAttribute('r', '2.6'); dot.setAttribute('class', 'cc-mt-dot');
    svg.append(area, path, dot);
    return svg;
  };

  const CAL_NAMES = { info: 'info@', mack: 'mack@', hemang: 'hemang@', shruti: 'shruti@', fireflies: 'Fireflies' };
  const calsF = (c) => String(c || '').split(',').filter(Boolean).map((x) => CAL_NAMES[x] || x).join(', ');
  /* Where a person's meetings come from: Zoho, Outlook or both. */
  const srcF = (p) => {
    const src = p.sources || [];
    if (!src.length) return '—';
    const names = [src.some((x) => x.zoho) && 'Zoho', src.some((x) => x.outlook) && 'Outlook', src.some((x) => x.fireflies) && 'Fireflies'].filter(Boolean);
    return names.length === 1 && names[0] !== 'Zoho' ? names[0] + ' only' : names.join(' + ');
  };

  /* CRM Owner tabs (Zoho's Assigned field, since Contact Owner is the shared Transpire login): Everyone first, then each
     owner by how many they hold, Not assigned last. Returns the owner in force (Everyone when the chosen one has nobody). */
  const NO_OWNER = 'Not assigned';
  const ownerOf = (r) => r.assigned || NO_OWNER;
  const ownerTabs = (box, list, cur, pick) => {
    const counts = new Map();
    list.forEach((r) => counts.set(ownerOf(r), (counts.get(ownerOf(r)) || 0) + 1));
    const owners = [...counts.keys()].sort((a, b) => (a === NO_OWNER) - (b === NO_OWNER) || counts.get(b) - counts.get(a) || a.localeCompare(b));
    /* Every owner filter on B2B Today opens on Everyone (Hemang, Dec 17, 2026); My day is where a person's own list opens. */
    const now = cur !== 'All' && !counts.has(cur) ? 'All' : cur;
    box.replaceChildren();
    if (!list.length) return now;
    const tabs = el('div', 'cc-tools cc-b2-chips');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'CRM Owner');
    [['All', list.length], ...owners.map((o) => [o, counts.get(o)])].forEach(([o, n]) => {
      const b = el('button', 'cc-chip', `${o === 'All' ? 'Everyone' : o} (${intF(n)})`);
      b.type = 'button'; b.setAttribute('aria-pressed', String(now === o));
      b.addEventListener('click', () => { if (now !== o) pick(o); });
      tabs.append(b);
    });
    box.append(el('span', 'cc-pm-ownlab', 'CRM Owner'), tabs);
    return now;
  };
  const ownerLabel = (o) => (o === NO_OWNER ? 'with no CRM Owner (Assigned) in Zoho' : `whose CRM Owner (Assigned) is ${o}`);

  /* A meeting count that opens that person's meeting days in a row right under theirs, and closes it again. */
  const DAYS_ROW = 'cc-days-row';
  const daysBtn = (n, aria, info) => {
    const b = el('button', 'cc-rw-link cc-days-btn');
    b.type = 'button';
    b.append(document.createTextNode(intF(n)), el('span', 'cc-days-chev'));
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const tr = b.closest('tr');
      if (!tr) return;
      const nx = tr.nextElementSibling;
      if (nx && nx.classList.contains(DAYS_ROW)) { nx.remove(); tr.classList.remove('cc-days-open'); b.setAttribute('aria-expanded', 'false'); return; }
      const x = info();
      const row = el('tr', DAYS_ROW);
      const td = el('td');
      td.colSpan = tr.children.length;
      const box = el('div', 'cc-days');
      box.append(el('p', 'cc-days-title', x.title));
      if (x.days.length) {
        const ul = el('ul', 'cc-days-list');
        x.days.forEach((d) => { const li = el('li'); li.append(el('b', null, fullDayF(d.day)), el('span', null, rwSeen(d))); ul.append(li); });
        box.append(ul);
      } else box.append(el('p', 'cc-b2-insight', x.empty));
      if (x.note) box.append(el('p', 'cc-days-note', x.note));
      td.append(box);
      row.append(td);
      tr.after(row);
      tr.classList.add('cc-days-open');
      b.setAttribute('aria-expanded', 'true');
    });
    return b;
  };
  /* Meeting days held (meeting-frequency lists), newest first. */
  const mtgDaysInfo = (p) => () => {
    const next = p.next ? ` Next meeting booked: ${whenF(p.next)}.` : '';
    const open = (p.unmarked || []).length ? ` Not counted: ${p.unmarked.length} past Zoho ${p.unmarked.length === 1 ? 'meeting' : 'meetings'} still ${[...new Set(p.unmarked.map((u) => u.status))].join(' or ')} (${p.unmarked.map((u) => fullDayF(u.day)).join(', ')}) that no calendar or recording confirms.` : '';
    return {
      title: `${p.name}: ${intF(p.n)} ${p.n === 1 ? 'day' : 'days'} with a meeting held`,
      days: (p.sources || []).slice().sort((a, b) => b.day.localeCompare(a.day)),
      note: (next + open).trim() || null,
      empty: 'No meetings held were found in Zoho, the team calendars or Fireflies.',
    };
  };

  /* Meeting frequency and Who to talk to next share one CRM Owner choice. A list open in the shared drill from the meeting
     frequency section is rebuilt for the new owner (or closed when it no longer exists). */
  let mtgOwner = 'All';
  let mtgOpenKey = null;
  let mtgOpenTitle = null;
  let mtgReopen = null;
  const mtgPick = (o) => {
    mtgReopen = mtgOpenKey && !drill.hidden && drillTitle() === mtgOpenTitle ? mtgOpenKey : null;
    mtgOwner = o;
    drawMtg();
  };

  /* Shared by Who to talk to next and the Partner meetings panel: one next step per Priority 1 prospect, worked out from
     email, LinkedIn, Zoho Sign, deals and meeting briefs (each used only when loaded). */
  const planEnricher = () => {
    const mail = mailOk() ? new Map(rows('b2b_mail_people').map((r) => [r.id, r])) : null;
    const li = liHas() && state(['b2b_li_people']) === 'ok' ? new Map(rows('b2b_li_people').filter((x) => x.in_export).map((x) => [x.id, x])) : null;
    const who = followWho();
    const brief = state(['b2b_briefs']) === 'ok' ? new Map(rows('b2b_briefs').map((b) => [String(b.zoho_id), b])) : null;
    const pdeal = state(['b2b_partner_deals']) === 'ok' ? new Map(rows('b2b_partner_deals').map((d) => [String(d.id), d])) : null;
    let agC = null; let agA = null;
    if (state(['agreements']) === 'ok') {
      agC = new Map(); agA = new Map();
      const keep = (m, k, a) => { if (!k) return; const prev = m.get(k); if (!prev || (agRank[a.state] || 1) > (agRank[prev.state] || 1)) m.set(k, a); };
      rows('agreements').filter((a) => a.kind !== 'MNDA').forEach((a) => { if (a.contact_id) keep(agC, String(a.contact_id), a); else keep(agA, String(a.account_id || ''), a); });
    }
    /* Chief of Staff bot: the latest work conversation with this person (Telegram, WhatsApp, email, calls), one concise line. */
    const cos = state(['cos_digest']) === 'ok' && rows('cos_digest').length ? new Map(rows('cos_digest').map((c) => [String(c.zoho_id), c])) : null;
    const LI_TWO = new Set(['talking', 'they_wrote', 'said_yes']);
    const enrich = (r) => {
      const m = mail ? mail.get(r.id) : null;
      const l = li ? li.get(r.id) : null;
      const b = brief ? brief.get(r.id) : null;
      const d = pdeal ? pdeal.get(r.id) : null;
      const a = agC ? agC.get(r.id) || (r.account_id ? agA.get(String(r.account_id)) : null) || null : null;
      const w = who ? who.get(String(r.id)) : null;
      const reply = w && w.reply.state === 'owed' ? { ch: { Email: 'email', LinkedIn: 'LinkedIn message', WhatsApp: 'WhatsApp message', Text: 'text' }[w.reply.msg.ch] || 'message', at: new Date(w.reply.msg.t).toISOString() } : null;
      const proof = r.n > 0 || (m && m.n_in > 0) || (l && l.theirs > 0 && LI_TWO.has(l.status));
      const known = Boolean(mail && li);
      const liPending = r.li === 'Connected' && l && l.actual === 'pending';
      const ag = a ? a.state : null;
      const rp = d ? (d.deals || []) : [];
      const dealGap = Boolean(r.n > 0 && d && !rp.length && !d.other && ag !== 'Signed');
      const check = r.group === 'ask' && (liPending || (known && !proof));
      const ask = b && Array.isArray(b.ask_next) && b.ask_next.length ? clip(b.ask_next[0], 110) : '';
      let step;
      if (reply) step = `Reply to their ${reply.ch} of ${dayF(ctDay(reply.at))}`;
      else if (ag === 'Out for signature') step = `Chase the signature on the referral agreement${a.sent ? ` sent ${dayF(a.sent)}` : ''}`;
      else if (r.next) step = `Prepare for ${whenF(r.next)}${b ? '; read their brief' : ''}${ag === 'Expired, not re-sent' ? '; re-send the expired agreement after it' : ''}`;
      else if (ag === 'Expired, not re-sent') step = 'Re-send the referral agreement; the last copy expired';
      else if (dealGap) step = 'Create their Referral Partner deal (SOP 002)';
      else if (r.group === 'ask') step = liPending ? 'LinkedIn request still pending: set LI Connect to Requested, or move back to Priority 3'
        : check ? 'No reply on record: confirm the conversation, or move back to Priority 3' : 'Ask for a first meeting (SOP 4)';
      else if (r.group === 'again') step = `Suggest a follow-up call${ask ? ': ' + ask : ''}`;
      else step = `Follow up on the last meeting${ask ? ': ' + ask : ''}`;
      const why = [r.n ? `${intF(r.n)} ${r.n === 1 ? 'meeting' : 'meetings'}, last ${dayF(r.last)}` : 'Never met',
        m && m.last_in ? `they emailed ${dayF(ctDay(m.last_in))}` : null,
        l && l.status !== 'none' ? `LinkedIn: ${String(l.label || '').toLowerCase()}` : null,
        ag ? `agreement ${ag.toLowerCase()}` : null,
        rp.length ? `deal at ${rp.map((x) => x.stage).join(', ')}` : null].filter(Boolean).join('; ');
      const cx = cos ? cos.get(String(r.id)) : null;
      return { ...r, m, l, a, ag, rp, reply, proof, liPending, dealGap, check, step, why, hasBrief: Boolean(b), ctx: cx && cx.line ? cx.line : '' };
    };
    return { mail, li, brief, pdeal, agC, cos, enrich };
  };

  /* Partner meetings, 3 a weekday. */
  let mt3Open = null;
  let mt3InfoOpen = false;
  const mt3Add = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const mt3Wk = (d) => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && !CC_RULES.daysOff.has(d); };
  /* the last working day of a week, for "by Friday" */
  const mt3Last = (from, to) => { let x = to; while (x > from && !mt3Wk(x)) x = mt3Add(x, -1); return x; };
  const mt3Mon = (d) => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return mt3Add(d, -((w + 6) % 7)); };
  const mt3Step = (d, dir) => { let x = mt3Add(d, dir); while (!mt3Wk(x)) x = mt3Add(x, dir); return x; };
  const mt3Days = (from, to) => { const out = []; for (let d = from; d <= to; d = mt3Add(d, 1)) out.push(d); return out; };
  const mt3Target = (days) => days.filter((d) => mt3Wk(d) && d >= MT3_START).length * MT3_TARGET;
  const mt3Time = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
  const mt3MonthF = (d) => new Date(d.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const mt3WeekF = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const MT3_STATE = {
    met: 'Target met', missed: 'Missed', now: 'On course', short: 'Short today', booked: 'Fully booked', open: 'Not fully booked', off: 'No target',
  };
  const drawMt3 = () => {
    const st = state(['mt3_meetings']);
    if (st !== 'ok') { mt3Body.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'The calendar meetings didn’t load. Reload, or check the source in the dashboard menu.' : 'Loading the calendar meetings…')); mt3Asof.textContent = ''; return; }
    const cal = rows('b2b_cal');
    const ffN = state(['b2b_ff']) === 'ok' ? rows('b2b_ff').length : 0;
    const miss = [cal.length ? null : 'Outlook calendars', ffN ? null : 'Fireflies'].filter(Boolean);
    mt3Asof.textContent = (miss.length ? `Not in this build: ${miss.join(' and ')}, so counts are floors.` : '');
    const all = rows('mt3_meetings');
    const live = all.filter((m) => m.status === 'held' || m.status === 'scheduled');
    const today = todayCT();
    const onDay = (d) => live.filter((m) => m.day === d);
    const held = (list) => list.filter((m) => m.status === 'held').length;
    const sched = (list) => list.filter((m) => m.status === 'scheduled').length;
    const inRange = (a, b) => live.filter((m) => m.day >= a && m.day <= b);
    const stateOf = (d) => {
      const l = onDay(d); const h = held(l); const s = sched(l);
      if (!mt3Wk(d) || d < MT3_START) return 'off';
      if (d < today) return h >= MT3_TARGET ? 'met' : 'missed';
      if (d === today) return h >= MT3_TARGET ? 'met' : h + s >= MT3_TARGET ? 'now' : 'short';
      return s >= MT3_TARGET ? 'booked' : 'open';
    };
    const tbl = (list) => {
      const t = el('table', 'cc-tbl');
      const th = el('thead'); const hr = el('tr');
      ['When (CT)', 'Partner', 'Company', 'Priority', 'Owner (Assigned)', 'Seen in', 'Status'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      th.append(hr); t.append(th);
      const tb = el('tbody');
      list.forEach((m) => {
        const tr = el('tr');
        const who = el('td'); m.people.forEach((p, i) => { if (i) who.append(document.createTextNode(', ')); who.append(p.id && p.name !== 'Not in the B2B campaign now' ? link('Contacts', p.id, p.name) : document.createTextNode(p.name)); });
        const co = el('td'); m.people.forEach((p, i) => { if (i) co.append(document.createTextNode(', ')); co.append(p.account_id ? link('Accounts', p.account_id, p.account) : document.createTextNode(p.account || 'No company')); });
        const stx = m.status === 'held' ? 'Held' : m.status === 'scheduled' ? 'Scheduled' : m.status === 'cancelled' ? 'Cancelled (not counted)' : 'Not confirmed (not counted)';
        tr.append(el('td', null, `${mt3WeekF(m.day)}, ${mt3Time(m.at)}`), who, co,
          el('td', null, [...new Set(m.people.map((p) => (p.priority ? 'P' + p.priority : '—')))].join(', ')),
          el('td', null, [...new Set(m.people.map((p) => p.assigned || 'Not assigned'))].join(', ')),
          el('td', null, [m.seen, m.cals ? calsF(m.cals) : ''].filter(Boolean).join('; ') || '—'), el('td', 'cc-mt3-st-' + m.status, stx));
        tb.append(tr);
      });
      t.append(tb);
      return t;
    };
    const closeList = () => {
      mt3Open = null; mt3List.hidden = true; mt3List.replaceChildren();
      mt3Body.querySelectorAll('[data-mt3]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    };
    const listHead = (title) => {
      const h = el('div', 'cc-mt3-lhead');
      const c = el('button', 'cc-go', 'Close'); c.type = 'button';
      c.setAttribute('aria-label', `Close the list: ${title}`);
      c.addEventListener('click', closeList);
      h.append(el('p', 'cc-na-cap', title), c);
      return h;
    };
    /* A list opens next to what opened it: under the week strip, or inside the details. */
    const placeList = (key) => {
      const src = mt3Body.querySelector(`[data-mt3="${key}"]`);
      const box = src && src.closest('.cc-mt3-infobody');
      if (box) box.insertBefore(mt3List, box.querySelector('.cc-mt3-inforow'));
      else { const a = mt3Body.querySelector('.cc-mt3-around'); if (a) a.after(mt3List); }
    };
    const showList = (key, title, list, note) => {
      mt3Body.querySelectorAll('[data-mt3]').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.mt3 === key && mt3Open !== key)));
      if (mt3Open === key) { closeList(); return; }
      mt3Open = key;
      placeList(key);
      mt3List.hidden = false;
      mt3List.replaceChildren(listHead(`${title} (${intF(list.length)})`));
      if (note) mt3List.append(el('p', 'cc-b2-insight', note));
      mt3List.append(list.length ? el('div', 'cc-b2-wrap') : el('p', 'cc-b2-insight', 'No meetings on the team calendars.'));
      if (list.length) mt3List.lastChild.append(tbl(list));
    };
    const openBtn = (node, key, title, list, note) => { node.type = 'button'; node.dataset.mt3 = key; node.setAttribute('aria-controls', 'b2-mt3-list'); node.addEventListener('click', () => showList(key, title, list, note)); return node; };
    /* Focus week: this week on a weekday, next week at the weekend. */
    const wFrom = mt3Wk(today) ? mt3Mon(today) : mt3Mon(mt3Step(today, 1));
    const wTo = mt3Add(wFrom, 4);
    const wDays = mt3Days(wFrom, wTo);
    const wList = inRange(wFrom, wTo);
    const wTarget = mt3Target(wDays);
    const wH = held(wList); const wS = sched(wList);
    const wGap = Math.max(0, wTarget - wH - wS);
    const thisWeek = wFrom <= today;
    /* Behind is for a day that has gone by short, not for a week that has not begun or is still open (Hemang, Dec 27, 2026:
       on a Sunday this read "Behind, 0 of 12" for the week ahead). Until then the week says what is booked and its step. */
    const wDue = wDays.filter((d) => d < today && mt3Wk(d) && d >= MT3_START).length * MT3_TARGET;
    const tone = !wTarget ? 'off' : wH >= wTarget ? 'met' : !wGap ? 'ok' : thisWeek && wH < wDue ? 'bad' : 'ahead';
    const WS = window.CC_WEEK_STEP; const wStep = WS && wTarget ? WS.stepOf(live.filter((m) => m.status === 'held').map((m) => m.day), { today, from: wFrom, goal: wTarget, off: CC_RULES.daysOff }) : null;
    const stepLeft = wStep ? Math.max(0, wStep.step - wH - wS) : 0;
    const fri = mt3WeekF(mt3Last(wFrom, wTo));
    const weekName = thisWeek ? 'this week' : `the week of ${dayF(wFrom)}`;
    mt3.classList.remove('cc-mt3-t-met', 'cc-mt3-t-ok', 'cc-mt3-t-bad', 'cc-mt3-t-off', 'cc-mt3-t-ahead');
    mt3.classList.add('cc-mt3-t-' + tone);
    /* Verdict: one line that says where the week stands and what turns it green. */
    const verdict = openBtn(el('button', 'cc-mt3-verdict'), 'week', `Meetings ${weekName}, ${mt3WeekF(wFrom)} to ${fri}`,
      all.filter((m) => m.day >= wFrom && m.day <= wTo).sort((a, b) => a.at.localeCompare(b.at)));
    const vPill = el('span', 'cc-mt3-vpill', { met: 'Target met', ok: 'On course', bad: 'Behind', off: 'No target', ahead: thisWeek ? 'Under way' : 'Next week' }[tone]);
    const vText = el('span', 'cc-mt3-vtext');
    if (tone === 'met') vText.textContent = `${intF(wH)} of ${intF(wTarget)} held ${weekName}. Weekly target met.`;
    else if (tone === 'ok') vText.textContent = `${intF(wH)} held and ${intF(wS)} booked ${weekName}: enough for ${intF(wTarget)} if every meeting happens.`;
    else if (tone === 'bad' || tone === 'ahead') {
      const now = thisWeek ? `${intF(wH)} of ${intF(wTarget)} held ${weekName}, ${intF(wS)} booked.` : `${intF(wS)} of ${intF(wTarget)} booked for ${weekName}.`;
      const next = !wStep || wStep.step >= wTarget ? `${intF(wGap)} more to book by ${fri}.` : stepLeft ? `The step for the week is ${intF(wStep.step)}, so ${intF(stepLeft)} more to book.` : `That covers the step for the week, ${intF(wStep.step)}; ${intF(wGap)} more would fill it.`;
      vText.textContent = `${now} ${next}`;
      if (wStep) vText.title = WS.why(wStep);
    }
    else vText.textContent = 'No weekday target this week.';
    verdict.append(vPill, vText);
    /* This week, one cell a weekday. */
    const strip = el('div', 'cc-mt3-week');
    strip.setAttribute('role', 'group'); strip.setAttribute('aria-label', `Meetings ${weekName}, ${MT3_TARGET} a weekday`);
    wDays.forEach((d) => {
      const l = onDay(d); const h = held(l); const sc = sched(l); const s = stateOf(d);
      const left = Math.max(0, MT3_TARGET - h - sc);
      const num = d < today ? h : d === today ? h : sc;
      const sub = s === 'off' ? (CC_RULES.daysOff.has(d) ? 'day off' : 'no target') : s === 'met' ? 'met' : s === 'missed' ? 'missed' : s === 'booked' ? 'fully booked'
        : d === today ? (left ? `${sc ? `${sc} booked, ` : ''}${left} to book` : `${sc} still to come`) : `${left} to book`;
      const b = openBtn(el('button', 'cc-mt3-day cc-mt3-' + s + (d === today ? ' is-today' : '')), 'day-' + d, `Meetings on ${mt3WeekF(d)}`, all.filter((m) => m.day === d));
      b.setAttribute('aria-label', `${mt3WeekF(d)}${d === today ? ', today' : ''}: ${h} held, ${sc} booked. ${MT3_STATE[s]}.`);
      b.append(el('span', 'cc-mt3-dd', d === today ? `Today, ${dayF(d)}` : mt3WeekF(d).replace(/,.*/, '') + ' ' + dayF(d).replace(/^\S+\s/, '')),
        el('span', 'cc-mt3-dn', `${num}/${MT3_TARGET}`), el('span', 'cc-mt3-dl', sub));
      strip.append(b);
    });
    /* Yesterday and tomorrow, by name. */
    const names = (l) => { const n = l.map((m) => `${m.people.map((p) => p.name).join(' & ')} (${mt3Time(m.at)})`); return n.length > 3 ? `${n.slice(0, 3).join(', ')} and ${n.length - 3} more` : n.join(', '); };
    const yd = mt3Step(today, -1); const td = mt3Step(today, 1);
    const ydL = onDay(yd).filter((m) => m.status === 'held'); const tdL = onDay(td);
    const around = el('p', 'cc-mt3-around');
    around.append(el('b', null, `${mt3Add(today, -1) === yd ? 'Yesterday' : 'Last weekday'}: `), document.createTextNode(ydL.length ? names(ydL) : 'no meetings held'), document.createTextNode('. '),
      el('b', null, `${mt3Add(today, 1) === td ? 'Tomorrow' : 'Next weekday'}: `), document.createTextNode(tdL.length ? names(tdL) : 'nothing booked'), document.createTextNode('.'));
    /* What to do: who to book, and meetings to confirm. Aimed at next week once this week is covered. */
    const aFrom = tone === 'bad' || tone === 'ahead' || !thisWeek ? wFrom : mt3Add(wFrom, 7);
    const aTo = mt3Add(aFrom, 4);
    const aList = inRange(aFrom, aTo);
    const aGap = Math.max(0, mt3Target(mt3Days(aFrom, aTo)) - held(aList) - sched(aList));
    const act = el('div', 'cc-mt3-act');
    const steps = el('ol', 'cc-mt3-steps');
    if (aGap) {
      const open = mt3Days(aFrom, aTo).filter((d) => d >= today && mt3Wk(d) && d >= MT3_START)
        .map((d) => ({ d, n: Math.max(0, MT3_TARGET - held(onDay(d)) - sched(onDay(d))) })).filter((x) => x.n);
      const openN = open.reduce((s, x) => s + x.n, 0);
      const makeUp = Math.max(0, aGap - openN);
      const slots = open.map((x) => `${x.d === today ? 'today' : mt3WeekF(x.d).replace(/,.*/, '')} ${x.n}`).join(', ');
      const li1 = el('li');
      const first = aFrom === wFrom && wStep && stepLeft && stepLeft < aGap ? stepLeft : 0;
      li1.append(el('b', null, first ? `Book ${intF(first)} ${first === 1 ? 'meeting' : 'meetings'} for this week’s step, ${intF(aGap)} to fill the week by ${mt3WeekF(mt3Last(aFrom, aTo))}` : `Book ${intF(aGap)} ${aGap === 1 ? 'meeting' : 'meetings'} by ${mt3WeekF(mt3Last(aFrom, aTo))}`),
        document.createTextNode(`${aFrom === wFrom ? '' : ' (this week is covered; this is next week)'}: ${slots}${makeUp ? `${slots ? ', plus ' : ''}${makeUp} to make up for days already missed` : ''}.`));
      steps.append(li1);
    } else {
      const li1 = el('li'); li1.append(el('b', null, 'Nothing left to book'), document.createTextNode(` for ${aFrom === wFrom ? weekName : 'next week'}. Keep each meeting, and confirm it in Zoho once held.`)); steps.append(li1);
    }
    let cands = null;
    if (aGap && state(['p1_meet_plan']) === 'ok') {
      const { enrich, cos } = planEnricher();
      const rank = (r) => (r.reply ? 0 : r.group === 'again' ? 1 : r.group === 'ask' ? 2 : 3);
      cands = rows('p1_meet_plan').filter((r) => !r.next && r.group !== 'booked').map(enrich).filter((r) => r.reply || !(r.check || r.liPending))
        .sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? String(b.reply.at).localeCompare(String(a.reply.at)) : rank(a) === 1 ? (a.since || 0) - (b.since || 0) : 0) || (b.li === 'Connected' ? 1 : 0) - (a.li === 'Connected' ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
      const whyNow = (r) => (r.reply ? `Waiting on our reply to their ${r.reply.ch} of ${dayF(ctDay(r.reply.at))}`
        : r.group === 'again' ? `Last met ${dayF(r.last)}, ${intF(r.since)} days ago`
          : r.group === 'ask' ? (r.li === 'Connected' ? 'Connected on LinkedIn, never met' : 'Never met')
            : `Met ${dayF(r.last)}; nothing booked`);
      const askOf = (r) => (r.reply ? `Reply to their ${r.reply.ch} and offer two times`
        : r.group === 'ask' ? 'Ask for a first meeting (SOP 4)' : r.group === 'again' ? 'Suggest a catch-up call' : 'Suggest the next call');
      const ctbl = (list) => {
        const t = el('table', 'cc-tbl');
        const th = el('thead'); const hr = el('tr');
        ['Partner', 'Company', 'Why now', 'Ask', 'Owner (Assigned)', ...(cos ? ['Latest conversation'] : [])].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
        th.append(hr); t.append(th);
        const tb = el('tbody');
        list.forEach((r) => {
          const tr = rowOpens(el('tr'), r.id);
          const n = el('td'); n.append(link('Contacts', r.id, r.name));
          const c = el('td'); c.append(r.account_id ? link('Accounts', r.account_id, r.account) : document.createTextNode(r.account || 'No company'));
          tr.append(n, c, el('td', null, whyNow(r)), el('td', null, askOf(r)), el('td', null, r.assigned || 'Not assigned'));
          if (cos) { const cx = el('td'); cx.append(el('span', 'cc-b2-ctx', r.ctx || '—')); tr.append(cx); }
          tb.append(tr);
        });
        t.append(tb);
        return t;
      };
      const li2 = el('li');
      li2.append(el('b', null, 'Ask these Priority 1 partners first'), document.createTextNode(': replies we owe, then partners last met 30+ days ago (most recent first, since they book most easily), then those connected but never met.'));
      if (cands.length) {
        const w = el('div', 'cc-b2-wrap'); w.append(ctbl(cands.slice(0, 5))); li2.append(w);
        if (cands.length > 5) {
          const more = el('button', 'cc-mt3-more', `All ${intF(cands.length)} Priority 1 partners with nothing booked`);
          more.type = 'button'; more.dataset.mt3 = 'cands'; more.setAttribute('aria-controls', 'b2-mt3-list');
          more.addEventListener('click', () => {
            mt3Body.querySelectorAll('[data-mt3]').forEach((x) => x.setAttribute('aria-expanded', String(x.dataset.mt3 === 'cands' && mt3Open !== 'cands')));
            if (mt3Open === 'cands') { closeList(); return; }
            mt3Open = 'cands'; placeList('cands'); mt3List.hidden = false;
            const w2 = el('div', 'cc-b2-wrap'); w2.append(ctbl(cands));
            mt3List.replaceChildren(listHead(`Priority 1 partners with nothing booked (${intF(cands.length)})`), w2);
          });
          li2.append(more);
        }
      } else li2.append(el('p', 'cc-b2-insight', 'No Priority 1 partner is ready to ask: everyone has a meeting booked or needs a check first (see Who to talk to next).'));
      steps.append(li2);
    }
    const unconf = all.filter((m) => m.status === 'unconfirmed' && m.day >= mt3Add(today, -30));
    if (unconf.length) {
      const li3 = el('li');
      const b = openBtn(el('button', 'cc-mt3-more'), 'unconf', 'Past Zoho Meetings nothing confirms (last 30 days)', unconf.slice().sort((a, b2) => b2.at.localeCompare(a.at)));
      b.textContent = `See the ${intF(unconf.length)}`;
      li3.append(el('b', null, `${intF(unconf.length)} past Zoho ${unconf.length === 1 ? 'meeting is' : 'meetings are'} not counted`), document.createTextNode(': no team calendar entry or recording confirms ' + (unconf.length === 1 ? 'it' : 'them') + '. If one took place, say so on its row in Who we spoke with. '), b);
      steps.append(li3);
    }
    act.append(el('p', 'cc-mt3-ct', tone === 'bad' ? 'To turn this green' : 'Next'), steps);
    /* History, collapsed: daily grid, weekly and monthly columns. */
    const hist = el('div', 'cc-mt3-hist');
    const mFrom = today.slice(0, 8) + '01';
    const mEnd = new Date(mFrom + 'T00:00:00Z'); mEnd.setUTCMonth(mEnd.getUTCMonth() + 1); mEnd.setUTCDate(0);
    const mTo = mEnd.toISOString().slice(0, 10);
    const mList = inRange(mFrom, mTo);
    const mH = held(mList); const mExp = mt3Target(mt3Days(mFrom, mt3Add(today, -1)));
    const lastW = [3, 2, 1].map((i) => { const a = mt3Add(mt3Mon(today), -7 * i); return held(inRange(a, mt3Add(a, 4))); });
    hist.append(el('p', 'cc-mt3-ct', `History: ${mt3MonthF(today).replace(/ \d{4}$/, '')} ${intF(mH)} of ${intF(mt3Target(mt3Days(mFrom, mTo)))} held, ${mH >= mExp ? 'on pace' : `behind pace (${intF(mExp)} by now)`}; the last three weeks held ${lastW.join(', ')} of ${MT3_TARGET * 5}.`));
    const lastMon = mt3Add(mt3Mon(today), 7);
    const firstMon = [mt3Mon(MT3_START), mt3Add(lastMon, -7 * 7)].sort().pop();
    const grid = el('div', 'cc-mt3-grid');
    grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Meetings by weekday');
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].forEach((d) => grid.append(el('span', 'cc-mt3-dh', d)));
    for (let w = firstMon; w <= lastMon; w = mt3Add(w, 7)) {
      for (let i = 0; i < 5; i += 1) {
        const d = mt3Add(w, i);
        const s = stateOf(d);
        const l = onDay(d); const h = held(l); const sc = sched(l);
        const b = openBtn(el('button', 'cc-mt3-day cc-mt3-sm cc-mt3-' + s + (d === today ? ' is-today' : '')), 'hday-' + d, `Meetings on ${mt3WeekF(d)}`, all.filter((m) => m.day === d));
        b.setAttribute('aria-label', `${mt3WeekF(d)}: ${h} held, ${sc} booked. ${MT3_STATE[s]}.`);
        b.append(el('span', 'cc-mt3-dd', dayF(d)), el('span', 'cc-mt3-dn', d > today ? `${sc}` : `${h}`));
        grid.append(b);
      }
    }
    const bars = (title, periods) => {
      const max = Math.max(1, ...periods.map((p) => Math.max(p.h + p.s, p.target || 0)));
      const box = el('div', 'cc-mt3-chart');
      box.append(el('p', 'cc-mt3-ct', title));
      const row = el('div', 'cc-mt3-bars');
      periods.forEach((p) => {
        const pt = !p.target ? 'off' : p.done ? (p.h >= p.target ? 'met' : 'missed') : 'now';
        const b = openBtn(el('button', 'cc-mt3-col cc-mt3-' + pt), p.key, p.title, p.list);
        b.setAttribute('aria-label', `${p.title}: ${p.h} held${p.s ? `, ${p.s} booked` : ''}${p.target ? ` of ${p.target}` : ''}.`);
        const track = el('span', 'cc-mt3-track');
        if (p.target) { const tl = el('span', 'cc-mt3-tline'); tl.style.bottom = `${(p.target / max) * 100}%`; track.append(tl); }
        const hb = el('span', 'cc-mt3-bh'); hb.style.height = `${(p.h / max) * 100}%`;
        if (p.s) { const sb = el('span', 'cc-mt3-bs'); sb.style.height = `${(p.s / max) * 100}%`; track.append(sb); }
        track.append(hb);
        b.append(el('span', 'cc-mt3-bv', p.s ? `${p.h}+${p.s}` : `${p.h}`), track, el('span', 'cc-mt3-bl', p.label));
        row.append(b);
      });
      box.append(row);
      return box;
    };
    const weeks = [];
    for (let i = 7; i >= 0; i -= 1) {
      const a = mt3Add(mt3Mon(today), -7 * i); const z = mt3Add(a, 4);
      const l = inRange(a, z);
      weeks.push({ key: 'wk-' + a, title: `Week of ${mt3WeekF(a)}`, label: dayF(a), h: held(l), s: sched(l), target: mt3Target(mt3Days(a, z)), done: z < today, list: l });
    }
    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(today.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i);
      const a = d.toISOString().slice(0, 10); const e = new Date(d); e.setUTCMonth(e.getUTCMonth() + 1); e.setUTCDate(0);
      const z = e.toISOString().slice(0, 10);
      const l = inRange(a, z);
      months.push({ key: 'mo-' + a, title: mt3MonthF(a), label: d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' }), h: held(l), s: sched(l), target: mt3Target(mt3Days(a, z)), done: z < today, list: l });
    }
    const dayBox = el('div', 'cc-mt3-chart');
    dayBox.append(el('p', 'cc-mt3-ct', `Each weekday since ${dayF(MT3_START)}: held, or booked for days ahead. Red days missed ${MT3_TARGET} and stay red.`), grid);
    const traj = el('div', 'cc-mt3-traj');
    traj.append(dayBox, bars(`Weekly, target ${MT3_TARGET * 5}`, weeks), bars(`Monthly, target ${MT3_TARGET} each weekday`, months));
    hist.append(traj);
    /* What to do and the history sit in one collapsed drop-down, with its own Close button. */
    const info = el('details', 'cc-mt3-info');
    info.open = mt3InfoOpen;
    info.addEventListener('toggle', () => { mt3InfoOpen = info.open; if (!info.open && mt3List.closest('.cc-mt3-info')) closeList(); });
    const infoSum = el('summary', null, tone === 'bad' ? 'What to do to turn this green, and the history' : 'What to do next, and the history');
    /* Record the choice on click too: a redraw while sources load can replace the element before its toggle event fires. */
    infoSum.addEventListener('click', () => { mt3InfoOpen = !info.open; });
    info.append(infoSum);
    const infoBody = el('div', 'cc-mt3-infobody');
    const infoRow = el('div', 'cc-mt3-inforow');
    const infoClose = el('button', 'cc-go', 'Close'); infoClose.type = 'button';
    infoClose.addEventListener('click', () => { mt3InfoOpen = false; info.open = false; infoSum.focus(); });
    infoRow.append(infoClose);
    infoBody.append(act, hist, infoRow);
    info.append(infoBody);
    mt3Body.replaceChildren(verdict, strip, around, mt3List, info);
    if (mt3Open) {
      const k = mt3Open; mt3Open = null;
      const btn = mt3Body.querySelector(`[data-mt3="${k}"]`);
      if (btn) btn.click(); else mt3List.hidden = true;
    } else mt3List.hidden = true;
  };

  /* Who to talk to next (Priority 1): tiles for where each partner stands (meetings), and one next step per person
     worked out from email, LinkedIn, Zoho Sign, deals and meeting briefs. */
  let planTab = null;
  const AGAIN_LONG = 90;
  const PLAN = [
    ['ask', 'Ask for a first meeting', 'No meeting held or booked', 'warn'],
    ['booked', 'Meeting booked', 'Next meeting on a calendar or in Zoho', 'ok'],
    ['again', 'Talk to again', `Last met ${AGAIN_DAYS}+ days ago, nothing booked`, 'warn'],
    ['recent', 'Met recently', `Met within ${AGAIN_DAYS} days`, 'none'],
  ];
  const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/[\s,;:.]+\S*$/, '') + '…' : t; };
  const agRank = { 'Out for signature': 3, 'Expired, not re-sent': 2, Signed: 4 };
  /* the next step for each Priority 1 partner, for the one list of who to contact (b2b-work.js) */
  window.CC_B2B_PLAN = () => { const E = planEnricher(); return new Map(rows('p1_meet_plan').map((r) => { const x = E.enrich(r); return [String(x.id), x]; })); };
  const drawPlan = () => {
    const st = state(['p1_meet_plan']);
    if (st !== 'ok') { planOwners.replaceChildren(); planTiles.replaceChildren(); planList.hidden = true; planGap.hidden = true; return; }
    const rowsAll = rows('p1_meet_plan');
    mtgOwner = ownerTabs(planOwners, rowsAll, mtgOwner, mtgPick);
    const { mail, li, brief, pdeal, agC, cos, enrich } = planEnricher();
    const rowsE = (mtgOwner === 'All' ? rowsAll : rowsAll.filter((r) => ownerOf(r) === mtgOwner)).map(enrich);
    const byName = (a, b) => String(a.name).localeCompare(String(b.name));
    const lists = {
      ask: rowsE.filter((r) => r.group === 'ask').sort((a, b) => (a.check ? 1 : 0) - (b.check ? 1 : 0) || (b.connected ? 1 : 0) - (a.connected ? 1 : 0)
        || (b.m && b.m.status === 'They wrote last' ? 1 : 0) - (a.m && a.m.status === 'They wrote last' ? 1 : 0) || byName(a, b)),
      booked: rowsE.filter((r) => r.group === 'booked').sort((a, b) => String(a.next).localeCompare(String(b.next))),
      again: rowsE.filter((r) => r.group === 'again').sort((a, b) => (b.since || 0) - (a.since || 0)),
      recent: rowsE.filter((r) => r.met_recent).sort((a, b) => (a.since || 0) - (b.since || 0) || byName(a, b)),
      log: rowsE.filter((r) => (r.to_create || []).length).sort((a, b) => b.to_create.length - a.to_create.length || byName(a, b)),
    };
    const nameC = ['Name', (r) => link('Contacts', r.id, r.name)];
    const coC = ['Company', (r) => (r.account_id ? link('Accounts', r.account_id, r.account) : r.account || 'No company')];
    const ownC = ['Owner (Assigned)', (r) => r.assigned || 'Not assigned'];
    const stepC = ['Next step', (r) => r.step];
    const lastC = ['Last met', (r) => (r.last ? fullDayF(r.last) : 'Not yet')];
    const mailC = mail ? [['Email', (r) => { const m = r.m; if (!m) return '—'; return m.status + (m.last_in ? `; they wrote ${dayF(ctDay(m.last_in))}` : '') + (m.last_out ? `; we wrote ${dayF(ctDay(m.last_out))}` : ''); }]] : [];
    const ctxC = cos ? [['Latest conversation', (r) => (r.ctx ? el('span', 'cc-b2-ctx', r.ctx) : '—')]] : [];
    const COLS = {
      ask: [nameC, coC, ['LinkedIn', (r) => r.li || 'Not set'], ...mailC, stepC, ownC, ...ctxC],
      booked: [nameC, coC, ['Next meeting', (r) => whenF(r.next)], ['Meetings so far', (r) => intF(r.n)], lastC, stepC, ownC, ...ctxC],
      again: [nameC, coC, lastC, ['Days since', (r) => intF(r.since)], ['Meetings', (r) => intF(r.n)], stepC, ownC, ...ctxC],
      recent: [nameC, coC, lastC, ['Days since', (r) => intF(r.since)], ['Meetings', (r) => intF(r.n)], ['Source', srcF], ['Next meeting', (r) => (r.next ? whenF(r.next) : 'None booked')], stepC, ownC, ...ctxC],
      log: [nameC, coC, ['Meetings to log (CT)', (r) => r.to_create.map((x) => fullDayF(x.day)).join(', ')], ['Calendars', (r) => calsF([...new Set(r.to_create.flatMap((x) => x.cals.split(',')))].join(','))], ownC],
    };
    const NOTE = {
      ask: 'Priority 1 prospects with no meeting held in Zoho or on any team calendar, and nothing booked. Ready to ask first (connected, then those who wrote last); those to check are at the bottom. Ask with SOP 4.',
      booked: 'A meeting is booked in Zoho or on a team calendar. Soonest first.',
      again: `Met before, last meeting ${AGAIN_DAYS} or more days ago, and nothing booked. Longest gap first; the step uses the “ask next” point from their meeting brief where there is one.`,
      recent: `Everyone met in the last ${AGAIN_DAYS} days, most recent first. Those with the next meeting already booked are listed here and under Meeting booked, so the four tiles can add up to more than the people. With nothing booked they move to Talk to again after ${AGAIN_DAYS} days.`,
      log: 'A meeting on a team calendar with no Zoho record linked to this contact that day. Log it in Zoho as a meeting linked to the contact with Meeting Status Completed (SOP 7). Check the contact’s day in Zoho first: an event can exist with no contact linked, and this list cannot see those (unlinked meetings are published without titles).',
    };
    const ALL = PLAN;
    const tiles = () => [...planTiles.querySelectorAll('.cc-mp-tile')];
    const show = (k) => {
      planTab = k;
      tiles().forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.k === k)));
      planList.hidden = !k;
      if (!k) { planList.replaceChildren(); return; }
      const [, label] = ALL.find((x) => x[0] === k);
      const list = lists[k];
      if (!list.length) { planList.replaceChildren(el('p', 'cc-pm-done', 'Nobody here right now.')); return; }
      const tbl = el('table', 'cc-tbl');
      const th = el('thead'); const hr = el('tr');
      COLS[k].forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      th.append(hr); tbl.append(th);
      const tb = el('tbody');
      list.forEach((r) => { const tr = rowOpens(el('tr'), r.id); COLS[k].forEach(([, f]) => { const v = f(r); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v; tr.append(td); }); tb.append(tr); });
      tbl.append(tb);
      planList.replaceChildren(el('p', 'cc-na-cap', `${mtgOwner === 'All' ? '' : mtgOwner + ': '}${label} (${intF(list.length)})`), el('p', 'cc-b2-insight', NOTE[k] + (mtgOwner === 'All' ? '' : ` Showing Priority 1 prospects ${ownerLabel(mtgOwner)}.`)), tbl);
      const sop = { ask: [4, 'SOP 4 Ask for a first meeting'], log: [7, 'SOP 7 Log a meeting'] }[k];
      if (sop) planList.insertBefore(sopBtn(sop[0], sop[1]), planList.children[2]);
    };
    const tile = ([k, label, sub, tone]) => {
      const n = lists[k].length;
      const cls = tone === 'none' ? 'cc-pm-none' : tone === 'ok' ? (n ? 'cc-pm-ok' : 'cc-pm-none') : n ? (tone === 'bad' ? 'cc-pm-bad' : 'cc-mp-warn') : 'cc-pm-ok';
      const b = el('button', 'cc-pm-tile cc-na-tile cc-mp-tile ' + cls);
      b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-controls', 'b2-mp-list');
      const txt = el('span', 'cc-na-txt');
      const long = k === 'again' ? lists.again.filter((r) => (r.since || 0) >= AGAIN_LONG).length : 0;
      const alsoBooked = k === 'recent' ? lists.recent.filter((r) => r.next).length : 0;
      txt.append(el('span', 'cc-pm-label', label), el('span', 'cc-pm-sub', sub + (long ? `; ${intF(long)} over ${AGAIN_LONG} days` : '') + (alsoBooked ? `; ${intF(alsoBooked)} with the next one booked` : '')));
      b.append(el('span', 'cc-pm-num', intF(n)), txt, el('span', 'cc-na-chev'));
      b.setAttribute('aria-label', `${label}: ${intF(n)}. ${planTab === k ? 'Hide' : 'Show'} the list.`);
      b.addEventListener('click', () => show(planTab === k ? null : k));
      return b;
    };
    planTiles.replaceChildren(...PLAN.map(tile));
    const gaps = [mail ? null : 'email', li ? null : 'LinkedIn', brief ? null : 'meeting briefs', pdeal ? null : 'deals', agC ? null : 'Zoho Sign agreements'].filter(Boolean);
    planGap.hidden = !gaps.length;
    planGap.textContent = gaps.length ? `Not loaded here: ${gaps.join(', ')}. Steps that need ${gaps.length === 1 ? 'it' : 'them'} are left out, so some counts above are floors.` : '';
    show(ALL.some(([k]) => k === planTab) ? planTab : null);
  };

  const showMtg = (title, list, note) => {
    drill.querySelector('h3').textContent = title + ' (' + intF(list.length) + ')';
    const tbl = el('table', 'cc-tbl');
    const th = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Owner (Assigned)', 'Last meeting', 'Meetings', 'Source', 'Next meeting'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    list.forEach((r) => {
      const p = r.p || r;
      const tr = el('tr');
      const n = el('td'); n.append(link('Contacts', p.id, p.name)); tr.append(n);
      const a = el('td'); if (p.account_id) a.append(link('Accounts', p.account_id, p.account)); else a.textContent = 'No company'; tr.append(a);
      tr.append(el('td', null, p.assigned || 'Not assigned'));
      const cnt = el('td');
      if (p.n) cnt.append(daysBtn(p.n, `${p.name}: ${intF(p.n)} ${p.n === 1 ? 'meeting' : 'meetings'} held. Show the dates under this row.`, mtgDaysInfo(p)));
      else cnt.textContent = intF(p.n);
      tr.append(el('td', null, p.last ? fullDayF(p.last) : 'None'), cnt, el('td', null, srcF(p)), el('td', null, p.next ? whenF(p.next) : 'None booked'));
      tb.append(tr);
    });
    tbl.append(tb);
    drillBody.replaceChildren(tbl);
    const hint = list.some((r) => (r.p || r).n) ? ' Select a meeting count to see that person’s meeting dates under their row; select it again to close.' : '';
    if (note || hint) drillBody.prepend(el('p', 'cc-b2-insight', (note || '').trim() + hint));
    placeDrill();
    drill.hidden = false;
    if (!drillQuiet) drill.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const drawMtg = () => {
    const st = state(['mtg_people', 'mtg_depth']);
    mtgNote.classList.toggle('cc-b2-bad', st === 'error');
    if (st !== 'ok') {
      mtgGap.hidden = true;
      mtgOwners.replaceChildren();
      mtgBar.replaceChildren(...MTG_STAGES.map((s) => { const li = el('li', 'cc-mt-step cc-mt-s' + s.k); li.append(el('span', null, s.label), el('b', null, st === 'loading' ? '…' : '—')); return li; }));
      mtgGrid.replaceChildren(...MTG_STAGES.map((s) => {
        const c = el('article', 'cc-mt-kpi cc-mt-s' + s.k + ' cc-mt-wait');
        const h = el('header', 'cc-mt-head'); h.append(mtgIcon(s.icon), el('h3', null, s.label));
        c.append(h, el('p', 'cc-mt-big', st === 'loading' ? '…' : '—'), el('p', 'cc-mt-def', st === 'loading' ? 'Loading' : 'Unavailable'));
        return c;
      }));
      mtgNote.textContent = st === 'loading' ? 'Loading meetings and B2B contacts from Zoho…' : 'Zoho meetings or B2B contacts didn’t load, so the stages can’t be worked out. Reload, or check the source in the dashboard menu.';
      return;
    }
    const allP1 = rows('mtg_people').filter((p) => p.priority === MTG_PRIORITY);
    mtgOwner = ownerTabs(mtgOwners, allP1, mtgOwner, mtgPick);
    const ppl = mtgOwner === 'All' ? allP1 : allP1.filter((p) => ownerOf(p) === mtgOwner);
    const stages = mtgOwner === 'All' ? rows('mtg_depth') : mtgDepthOf(ppl);
    const tag = mtgOwner === 'All' ? '' : mtgOwner + ': ';
    const op = {};
    const opener = (key, fn) => { op[key] = () => { mtgOpenKey = key; fn(); mtgOpenTitle = drillTitle(); }; return op[key]; };
    if (!ppl.length) {
      mtgGap.hidden = true;
      mtgBar.replaceChildren();
      mtgGrid.replaceChildren(el('p', 'cc-b2-insight', 'No B2B prospect is at Priority 1 yet. Contacts tagged “May 2026 - 100 B2B” appear here once Zoho sets them to Priority 1.'));
      mtgNote.textContent = '';
      return;
    }
    const byStage = (k) => stages.find((s) => s.stage === k) || { total: 0, today: 0, week: 0, month: 0, spark: [] };

    const stageList = (k) => ppl.filter((p) => p.cat === k).slice().sort((a, b) => (k === 0 ? String(a.name).localeCompare(String(b.name)) : String(b.last || '').localeCompare(String(a.last || '')) || String(a.name).localeCompare(String(b.name))));
    const ownerNote = ' Owner shows Zoho’s Assigned field, since Contact Owner is the shared Transpire login.';
    mtgBar.replaceChildren(...MTG_STAGES.map((s) => {
      const li = el('li', 'cc-mt-step cc-mt-s' + s.k);
      li.append(el('span', null, s.label), el('b', null, intF(byStage(s.k).total)));
      press(li, opener('stage:' + s.k, () => showMtg(tag + s.label, stageList(s.k), s.def + '.' + ownerNote)));
      li.setAttribute('aria-label', `${s.label}: ${intF(byStage(s.k).total)} Priority 1 prospects. Open the list.`);
      return li;
    }));
    const tday = todayCT();
    const tmon = (() => { const t = new Date(tday + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); })();
    const periodStart = { Today: tday, 'This week': tmon, 'This month': tday.slice(0, 8) + '01' };

    /* Past meetings that only Zoho holds moved to Quality Assurance on Dec 17, 2026 (Hemang: off B2B Today). The team
       read the banner here as a list of meetings to mark, and marked two that nobody could confirm; team calendars
       and recordings decide whether a meeting counts, and that list is a data question (qa.js, c-mtg-zohoonly). */
    mtgGap.hidden = true;

    const prevDay = (stages[0] || {}).prev_day;
    mtgGrid.replaceChildren(...MTG_STAGES.map((s) => {
      const r = byStage(s.k);
      const c = el('article', 'cc-mt-kpi cc-mt-s' + s.k);
      c.id = 'b2-mtg-' + s.k;
      const h = el('header', 'cc-mt-head'); h.append(mtgIcon(s.icon), el('h3', null, s.label));
      const top = el('div', 'cc-mt-top');
      top.append(el('p', 'cc-mt-big', intF(r.total)));
      const delta = el('span', 'cc-mt-delta');
      let spoken = 'no comparison';
      if (r.change == null) { delta.textContent = '—'; delta.classList.add('cc-mt-flat'); delta.title = r.prev === 0 ? `None here on ${fullDayF(prevDay)}, so there’s no percentage` : 'No history for the same day last month'; }
      else {
        const p = Math.round(r.change * 100);
        const up = p > 0; const down = p < 0;
        const tone = !up && !down ? 'flat' : s.k === 0 ? (up ? 'bad' : 'good') : s.k === 4 ? (up ? 'good' : 'bad') : 'flat';
        delta.textContent = (up ? '▲ ' : down ? '▼ ' : '') + Math.abs(p) + '%';
        delta.classList.add('cc-mt-' + tone);
        delta.title = `${intF(r.prev)} on ${fullDayF(prevDay)}` + (s.k > 0 && s.k < 4 ? '. A drop here can mean people moved up a stage.' : '');
        spoken = `${up ? 'up' : down ? 'down' : 'unchanged'} ${Math.abs(p)}% since ${dayF(prevDay)}`;
      }
      top.append(delta);
      if (prevDay && (r.change != null || r.prev === 0)) top.append(el('span', 'cc-mt-vs', 'vs ' + dayF(prevDay)));
      const dl = el('dl', 'cc-mt-periods');
      [['Today', r.today], ['This week', r.week], ['This month', r.month]].forEach(([k, v]) => {
        const d = el('div', 'cc-mt-pcell'); d.append(el('dt', null, k), el('dd', null, intF(v)));
        const from = periodStart[k];
        const show = opener(`cell:${s.k}:${k}`, () => {
          const list = ppl.filter((p) => p.entered[s.k] && p.entered[s.k] >= from && p.entered[s.k] <= tday).sort((a, b) => String(b.entered[s.k]).localeCompare(String(a.entered[s.k])) || String(a.name).localeCompare(String(b.name)));
          showMtg(`${tag}${s.label}: newly reached ${k.toLowerCase()}`, list, (s.k === 0 ? 'Added to Zoho in the period and not met yet.' : `Reached ${s.label.toLowerCase()} with a meeting held in the period.`) + ownerNote);
        });
        const go = (e) => { e.stopPropagation(); e.preventDefault(); show(); };
        d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', `${s.label}, ${k.toLowerCase()}: ${intF(v)} newly reached. Open the list.`);
        d.addEventListener('click', go); d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
        dl.append(d);
      });
      c.append(h, top, el('p', 'cc-mt-def', s.def), el('p', 'cc-mt-ptitle', s.k === 0 ? 'Newly added, not met yet' : 'Newly reached this stage'), dl);
      const pts = r.spark || [];
      const real = pts.filter((x) => x.n != null);
      const sp = el('div', 'cc-mt-sparkbox');
      if (real.length >= 2 && real.some((x) => x.n > 0)) { sp.append(spark(pts, s.label)); sp.append(el('p', 'cc-mt-sparkcap', `Last ${MTG_WEEKS} weeks, end of each week`)); }
      else sp.append(el('p', 'cc-mt-nospark', real.length >= 2 ? `Nobody at this stage in the last ${MTG_WEEKS} weeks` : 'Not enough history for a trend yet'));
      c.append(sp);
      if (s.k === 0 && r.total) c.append(el('p', 'cc-mt-flag', 'Action required: no meeting yet'));
      const members = ppl.filter((p) => p.cat === s.k).slice().sort((a, b) => (s.k === 0 ? String(a.name).localeCompare(String(b.name)) : String(b.last || '').localeCompare(String(a.last || '')) || String(a.name).localeCompare(String(b.name))));
      const notes = {
        0: 'No meeting held in Zoho or on a team calendar. Ask connected prospects for a first meeting (SOP 4); past meetings that only Zoho holds are listed above the cards.',
        1: 'One meeting held. Follow up and book the second.',
        2: 'Two meetings held: early repeat engagement.',
        3: 'Three meetings held: a developing relationship.',
        4: 'Four or more meetings held: our deepest relationships.',
      };
      press(c, opener('stage:' + s.k, () => showMtg(tag + s.label, members, notes[s.k] + ' Owner shows Zoho’s Assigned field, since Contact Owner is the shared Transpire login.')));
      c.setAttribute('aria-label', `${s.label}: ${intF(r.total)} prospects, ${spoken}. Today ${intF(r.today)}, this week ${intF(r.week)}, this month ${intF(r.month)} newly entered. Open the list.`);
      return c;
    }));
    const from = (stages[0] || {}).history_from;
    drawPlan();
    const calAsOf = ppl.reduce((m, p) => (p.cal_as_of && (!m || p.cal_as_of < m) ? p.cal_as_of : m), null);
    const calLine = ppl.some((p) => p.cal_checked) ? ` Outlook calendars (info@, mack@, hemang@, shruti@) checked ${calAsOf ? whenF(calAsOf) : ''}: an event counts when the prospect is a guest or the booking customer, or the subject names them, and it wasn’t cancelled.` : ' The Outlook calendar sync isn’t in this build, so only Zoho meetings count.';
    if (mtgReopen) { const k = mtgReopen; mtgReopen = null; if (op[k]) drillQuietly(op[k]); else drill.hidden = true; }
    mtgNote.textContent = (mtgOwner === 'All' ? '' : `Showing Priority 1 prospects ${ownerLabel(mtgOwner)}; the stages, counts, trends and Who to talk to next below follow the same choice. `) + `Counts B2B prospects at Priority 1 today (${intF(ppl.length)}) by days with a meeting held, from Zoho (Meeting Status Completed, start time passed) or a team Outlook calendar; a day with a meeting in both counts once, and each prospect sits in one stage.${calLine} Today, This week (from Monday) and This month count prospects who newly reached a stage, in Central time; Never Met is reached when Zoho creates the contact. The change compares today’s total with ${prevDay ? fullDayF(prevDay) : 'the same day last month'}. Trends are rebuilt from meeting dates and contact creation dates${from ? ' since ' + fullDayF(from) : ''}; Zoho doesn’t keep Priority history, so past weeks show today’s Priority 1 prospects only, and anyone who has since moved to another Priority (signed partners at P99 included) isn’t in them.`;
  };

  /* B2B Partner Meetings: met partners and their Referral Partner deals. */
  const PM_OWNER_NOTE = 'CRM Owner shows Zoho’s Assigned field, since Contact Owner is the shared Transpire login.';
  const pmDealCell = (r) => {
    if (r.deals.length) {
      const box = el('span', 'cc-pm-deals');
      r.deals.forEach((d, i) => { if (i) box.append(document.createTextNode(', ')); box.append(link('Potentials', d.id, d.deal + (d.stage ? ' (' + d.stage + ')' : ''))); if (d.exception) box.append(el('small', 'cc-pm-exception', ' Not a Referral Partner deal in Zoho; ' + d.exception + '.')); });
      return box;
    }
    if (r.other_deals && r.other_deals.length) {
      const box = el('span', 'cc-pm-deals cc-pm-otherdeal');
      box.append(document.createTextNode('Other deal: '));
      r.other_deals.forEach((d, i) => { if (i) box.append(document.createTextNode(', ')); box.append(link('Potentials', d.id, d.deal + ' (' + [d.type, d.stage].filter(Boolean).join(', ') + ')')); });
      return box;
    }
    const box = el('span', 'cc-pm-missing');
    box.append(el('b', null, 'Not created'));
    if (r.company_deals.length) {
      const why = el('small');
      why.append(document.createTextNode('A Referral Partner deal on this company isn’t linked to this contact: '));
      r.company_deals.forEach((d, i) => { if (i) why.append(document.createTextNode(', ')); why.append(link('Potentials', d.id, d.deal), document.createTextNode(d.contact ? ' (linked to ' + d.contact + ')' : ' (no contact)')); });
      box.append(why);
    }
    return box;
  };
  /* Referral agreement status for a person (Hemang, Dec 7, 2026: every Referral Partner deal, with where its agreement
     stands). Their own copy first, then a company-only copy on their Account. */
  const rpAgreement = (cid, aid) => {
    if (state(['agreements']) !== 'ok') return { label: 'Not checked', k: 'unk' };
    const list = rows('agreements').filter((a) => a.kind === 'Referral agreement');
    const a = list.find((x) => cid && String(x.contact_id || '') === String(cid)) || list.find((x) => !x.contact_id && aid && String(x.account_id || '') === String(aid));
    if (!a) return { label: 'Not sent', k: 'none' };
    if (a.state === 'Signed') return { label: `Signed${a.completed ? ' ' + fullDayF(String(a.completed).slice(0, 10)) : ''}`, k: 'signed', a };
    if (a.state === 'Out for signature') return { label: `Out for signature${a.sent ? ', sent ' + fullDayF(String(a.sent).slice(0, 10)) : ''}${a.days_left != null ? (a.days_left < 0 ? ', past its deadline' : `, ${intF(a.days_left)} days left`) : ''}`, k: 'out', a };
    if (/expired|declined/i.test(a.state)) return { label: 'Expired or declined, not re-sent', k: 'expired', a };
    return { label: String(a.state), k: 'other', a };
  };
  const rpAgrCell = (r) => {
    const g = rpAgreement(r.id, r.account_id);
    const span = el('span', g.k === 'signed' ? 'cc-b2-ok' : g.k === 'none' || g.k === 'expired' ? 'cc-b2-bad' : null, g.label);
    if (g.a && g.a.key) span.title = 'From Zoho Sign';
    return span;
  };
  const pmCols = [
    ['Contact Name', (r) => link('Contacts', r.id, r.name)],
    ['Company', (r) => (r.account_id ? link('Accounts', r.account_id, r.account) : r.account || 'No company')],
    ['Meeting Date', (r) => (r.last ? fullDayF(r.last) : '—')],
    ['Priority', (r) => { const pp = rows('b2b_people').find((p) => p.id === r.id); return pp && pp.priority ? 'P' + pp.priority : 'Not set'; }],
    ['CRM Owner', (r) => r.assigned || 'Not assigned'],
    ['Referral Partner Deal', pmDealCell],
    ['Referral Agreement', rpAgrCell],
    ['Why it is live', (r) => (r.done ? 'their deal is signed or ended' : r.motion && r.motion.length ? r.motion.join('; ') : 'nothing since the meeting')],
  ];
  const PM_PERIODS = [['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time']];
  /* Open work only (Mack, Oct 28, 2026): a deal at Closed, Closed Lost or Closed Lost to Competition isn't shown here, and a
     met partner whose deals are all closed or lost leaves the section; signed partners are in Closed Won below. A deal with
     no stage is treated as open. CRM Owner tabs (Zoho's Assigned field) filter the whole section. */
  const pmOpenDeal = (d) => !d.stage || CC_RULES.openStages.includes(d.stage);
  /* Who belongs on the not-created list (Mack, Nov 12, 2026; rule picked by Hemang, Nov 13). Having met someone once
     is not a reason to open a deal — Mack said so himself in the same breath he proposed it ("یہ سب کچرا ہو جائے گا
     پھر"), because everyone we have ever met would sit there forever until a human cleared them, which is exactly the
     "same reds every day" complaint. A deal is the container for chasing a signature, so the test is whether the
     relationship is still moving: met at least once AND at least one sign of motion since. Nothing here is typed by
     anyone into Zoho, so it needs no work from Shruti, and it is self-clearing — a partner who goes quiet drops off
     the list on his own. Each row carries the reasons it qualified, so a wrong call is visible rather than plausible.
     Mail and LinkedIn are used only when the build carries them (pmMotionGap names any that are missing). */
  const PM_MOTION_TALK = new Set(['talking', 'they_wrote', 'said_yes']);
  let pmMotionGap = [];
  const pmMotion = () => {
    const gap = [];
    const mail = mailOk() ? new Map(rows('b2b_mail_people').map((r) => [String(r.id), r])) : (gap.push('email'), null);
    const li = liHas() && state(['b2b_li_people']) === 'ok'
      ? new Map(rows('b2b_li_people').filter((x) => x.in_export).map((x) => [String(x.id), x]))
      : (gap.push('LinkedIn'), null);
    const task = new Set();
    if (state(['open_tasks']) === 'ok') rows('open_tasks').forEach((t) => { if (t.Who_Id_id) task.add(String(t.Who_Id_id)); });
    else gap.push('open tasks');
    const agr = new Map();
    if (state(['agreements']) === 'ok') {
      rows('agreements').filter((a) => a.kind !== 'MNDA').forEach((a) => { if (a.contact_id) agr.set(String(a.contact_id), a); });
    } else gap.push('agreements');
    pmMotionGap = gap;
    return (p) => {
      const why = [];
      if (p.meetings > 1) why.push(`met ${intF(p.meetings)} times`);
      /* p.next and last_in are UTC timestamps; slicing to 10 characters would read an evening Central meeting as the
         next day, so both go through ctDay first. */
      if (p.next) why.push(`next meeting ${fullDayF(ctDay(p.next))}`);
      const a = agr.get(String(p.id));
      if (a && a.state && a.state !== 'None in Zoho Sign') why.push(`agreement ${String(a.state).toLowerCase()}`);
      if (task.has(String(p.id))) why.push('open task in Zoho');
      const m = mail ? mail.get(String(p.id)) : null;
      const inDay = m && m.last_in ? ctDay(m.last_in) : null;
      if (inDay && (!p.last || inDay >= String(p.last).slice(0, 10))) why.push(`emailed us ${fullDayF(inDay)}`);
      const l = li ? li.get(String(p.id)) : null;
      if (l && PM_MOTION_TALK.has(l.status)) why.push(`LinkedIn: ${String(l.status).replace(/_/g, ' ')}`);
      return why;
    };
  };
  const pmActive = (r) => {
    const deals = r.deals.filter(pmOpenDeal);
    const otherDeals = (r.other_deals || []).filter(pmOpenDeal);
    const companyDeals = (r.company_deals || []).filter(pmOpenDeal);
    if (r.created && !deals.length) return null;
    if (!r.created && r.other && !otherDeals.length) return null;
    return { ...r, deals, other_deals: otherDeals, company_deals: companyDeals };
  };
  let pmOwner = 'All';
  /* The list open in the shared drill from this section, so a new owner or period rebuilds it instead of leaving the old
     one showing (Mack, Oct 28, 2026). */
  let pmOpenKey = null;
  let pmOpenTitle = null;
  let pmReopen = null;
  const pmOpenNow = () => (pmOpenKey && !drill.hidden && drillTitle() === pmOpenTitle ? pmOpenKey : null);
  let pmPeriod = 'all';
  let pmSel = null;
  let pmSelTitle = null;
  let pmRefreshRing = null;
  const pmStart = (k) => {
    const t = todayCT();
    if (k === 'week') { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
    if (k === 'month') return t.slice(0, 8) + '01';
    if (k === 'year') return t.slice(0, 5) + '01-01';
    return null;
  };
  /* The last five periods of a kind, oldest first: [start, end, short label]; the last one is the current period to date. */
  const pmSeries = (k) => {
    const t = todayCT();
    const iso = (d) => d.toISOString().slice(0, 10);
    const out = [];
    for (let i = 4; i >= 0; i -= 1) {
      if (k === 'week') {
        const m = new Date(new Date(pmStart('week') + 'T00:00:00Z').getTime() - i * 7 * 864e5);
        out.push([iso(m), i ? iso(new Date(m.getTime() + 6 * 864e5)) : t, i ? 'Week of ' + dayF(iso(m)) : 'This week']);
      } else if (k === 'month') {
        const [y, mo] = t.split('-').map(Number);
        const f = new Date(Date.UTC(y, mo - 1 - i, 1));
        out.push([iso(f), i ? iso(new Date(Date.UTC(y, mo - i, 0))) : t, f.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' })]);
      } else if (k === 'year') {
        const y = Number(t.slice(0, 4)) - i;
        out.push([y + '-01-01', i ? y + '-12-31' : t, String(y)]);
      }
    }
    return out;
  };
  const pmPrev = (k) => {
    const t = todayCT();
    const iso = (d) => d.toISOString().slice(0, 10);
    if (k === 'week') { const m = new Date(pmStart('week') + 'T00:00:00Z'); return [iso(new Date(m.getTime() - 7 * 864e5)), iso(new Date(m.getTime() - 864e5)), 'Last week']; }
    if (k === 'month') { const [y, mo] = t.split('-').map(Number); return [iso(new Date(Date.UTC(y, mo - 2, 1))), iso(new Date(Date.UTC(y, mo - 1, 0))), 'Last month']; }
    if (k === 'year') { const y = Number(t.slice(0, 4)) - 1; return [y + '-01-01', y + '-12-31', 'Last year']; }
    return null;
  };
  const pmSort = (list) => list.slice().sort((a, b) => String(b.last || '').localeCompare(String(a.last || '')) || String(a.name).localeCompare(String(b.name)));
  /* Referral Partner Deals — Closed Won: three boxes (Combined, Other Partners, Founder Network), each with its signed
     total and the 1 / 2 / 3 / 4+ meetings breakdown (0 only when a signed partner has none). Every number opens its list. */
  const RW_GROUPS = [['all', 'Combined', () => true], ['other', 'Other Partners', (p) => p.fn !== true], ['fn', 'Founder Network', (p) => p.fn === true]];
  const rwSrc = (p) => (p.fn === true ? 'Founder Network' : p.fn === false ? 'Other' : 'Not known (no contact on the deal)');
  const rwDayF = (d) => (d ? fullDayF(d) : '—');
  const rwSeen = (x) => [x.zoho && 'Zoho (Completed)', x.outlook && ('Outlook' + (x.cals ? ' (' + String(x.cals).split(',').filter(Boolean).map((c) => CAL_NAMES[c] || c).join(', ') + ')' : '')), x.fireflies && 'Fireflies recording'].filter(Boolean).join(', ');
  /* Meeting days before signing (Closed Won lists), newest first. */
  const rwDaysInfo = (p) => () => ({
    title: `${p.name}: ${intF(p.meetings)} ${p.meetings === 1 ? 'day' : 'days'} with a meeting held before signing on ${rwDayF(p.signed_on)}`,
    days: p.meeting_days.slice().sort((a, b) => b.day.localeCompare(a.day)),
    note: p.gaps.length ? 'Incomplete: ' + p.gaps.join('; ') + '.' : null,
    empty: 'No meetings held before signing were found in Zoho, the team calendars or Fireflies.',
  });
  const rwList = (title, list) => {
    const open = () => {
      showTable(title, [
        ['Partner', (p) => { const w = el('span'); if (p.contact_id) w.append(link('Contacts', p.contact_id, p.name)); else w.textContent = p.name; if (p.gaps.length) { const f = el('span', 'cc-rw-flagmark', ' ⚑'); f.title = p.gaps.join('; '); w.append(f); } return w; }],
        ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account || 'Account') : p.account || 'No Account')],
        ['Source', (p) => { const w = el('span', 'cc-rw-src ' + (p.fn ? 'cc-rw-fn' : 'cc-rw-other')); w.append(el('i'), document.createTextNode(rwSrc(p))); return w; }],
        ['Assigned', (p) => (p.contact_id ? assignedOf(p.contact_id) : '—')],
        ['Meetings before signing', (p) => (p.meetings ? daysBtn(p.meetings, `${p.name}: ${p.meetings} meetings before signing. Show the dates under this row.`, rwDaysInfo(p)) : '0')],
        ['Agreement signed', (p) => (p.doc_id ? link('CustomModule1', p.doc_id, rwDayF(p.signed_on)) : rwDayF(p.signed_on))],
        ['Deal', (p) => link('Potentials', p.deal_id, p.deal)],
      ], list.slice().sort((a, b) => b.meetings - a.meetings || String(a.name).localeCompare(String(b.name))), 'Meetings are days with a meeting held (Zoho Completed, team Outlook calendar or Fireflies), up to and including the signing day. Select a meeting count to see the dates under that partner’s row; select it again to close. ⚑ marks incomplete meeting history.');
      drill.querySelectorAll('a.cc-zlink[href*="CustomModule1"]').forEach((a) => { a.title = 'Open the agreement in Zoho CRM'; });
    };
    return open;
  };
  const rwFix = (title, list, kind) => () => {
    showTable(title, [
      ['Partner', (p) => (p.contact_id ? link('Contacts', p.contact_id, p.name) : p.name)],
      ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account || 'Account') : p.account || 'No Account')],
      ['Source', (p) => rwSrc(p)],
      [kind === 'unsigned' ? 'Agreement in Zoho Sign' : 'Meetings before signing', (p) => (kind === 'unsigned' ? (p.doc_id ? link('CustomModule1', p.doc_id, p.agreement + (p.sent ? ', sent ' + fullDayF(p.sent) : '')) : p.agreement) : (p.meetings ? daysBtn(p.meetings, `${p.name}: ${p.meetings} meetings before signing. Show the dates under this row.`, rwDaysInfo(p)) : '0'))],
      ['What to fix', (p) => (kind === 'unsigned' ? (p.agreement === 'None in Zoho Sign' ? 'Deal is Closed but Zoho Sign has no Referral Partner Agreement for them: send it, or attach the signed copy' : 'Deal is Closed but the agreement isn’t signed: chase the signature, or move the deal back from Closed') + (p.other_signed && p.other_signed.length ? '. Zoho Sign also holds a signed “' + p.other_signed.join('”, “') + '” on their record: if that is the referral agreement, rename it to include “Referral Partner”' : '') + (p.contact_id ? '' : '; the deal also has no Contact Name') : p.gaps.join('; '))],
      ['Deal', (p) => link('Potentials', p.deal_id, p.deal)],
    ], list, kind === 'unsigned' ? 'Not counted above until the agreement is signed in Zoho Sign.' : 'Counted above with the meetings found; the count may be low until these are fixed.');
  };
  const drawRw = () => {
    const st = state(['rp_signed']);
    if (st !== 'ok') {
      rwPanel.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'Deals, Zoho Sign or meeting data didn’t load, so signed partners can’t be counted. Reload, or check the sources in the dashboard menu.' : 'Loading deals, agreements and meetings…'));
      rwFlags.replaceChildren(); rwNote.textContent = '';
      return;
    }
    const all = rows('rp_signed');
    const signed = all.filter((p) => p.signed);
    const unsigned = all.filter((p) => !p.signed);
    const incomplete = signed.filter((p) => p.gaps.length);
    /* signed in Zoho Sign, and no partnership deal at Closed: on no box above, so the card says so */
    const held = new Set(all.map((p) => String(p.contact_id || '')));
    const noDeal = rows('b2b_people').filter((p) => p.signed && !held.has(String(p.id)));
    const cats = [...(signed.some((p) => p.meetings === 0) ? [[0, '0 meetings', (n) => n === 0]] : []), [1, '1 meeting', (n) => n === 1], [2, '2 meetings', (n) => n === 2], [3, '3 meetings', (n) => n === 3], [4, '4+ meetings', (n) => n >= 4]];
    rwPanel.replaceChildren(...RW_GROUPS.map(([g, label, keep]) => {
      const mine = signed.filter(keep);
      const box = el('div', 'cc-rw-box cc-rw-' + g);
      const top = el('button', 'cc-rw-top'); top.type = 'button';
      top.setAttribute('aria-label', `${label}: ${mine.length} signed partners. List them.`);
      const name = el('span', 'cc-rw-name'); name.append(el('i'), document.createTextNode(label));
      top.append(name, el('b', null, intF(mine.length)), el('small', null, `signed partner${mine.length === 1 ? '' : 's'}${g === 'all' || !signed.length ? '' : `, ${Math.round((mine.length / signed.length) * 100)}% of all`}`));
      if (mine.length) top.addEventListener('click', rwList(`${label}: signed partners`, mine)); else top.disabled = true;
      const cells = el('div', 'cc-rw-cells'); cells.style.setProperty('--n', cats.length);
      cats.forEach(([, cl, f]) => {
        const r = mine.filter((p) => f(p.meetings));
        const c = el('button', 'cc-rw-cell'); c.type = 'button';
        const bar = el('em'); const fill = el('s'); fill.style.width = (mine.length ? (r.length / mine.length) * 100 : 0) + '%'; bar.append(fill);
        c.append(el('b', null, intF(r.length)), bar, el('span', null, cl));
        c.setAttribute('aria-label', `${label}, ${cl} before signing: ${r.length} partners${r.length ? '. List them.' : ''}`);
        if (r.length) c.addEventListener('click', rwList(`${label}, ${cl} before signing`, r)); else c.disabled = true;
        cells.append(c);
      });
      box.append(top, el('p', 'cc-rw-by', 'Meetings before signing'), cells);
      return box;
    }));
    const flag = (n, text, fn) => { const b = el('button', 'cc-rw-flag'); b.type = 'button'; b.append(el('b', null, intF(n)), document.createTextNode(' ' + text)); b.addEventListener('click', fn); return b; };
    rwFlags.replaceChildren(
      ...(unsigned.length ? [flag(unsigned.length, `Closed deal${unsigned.length === 1 ? '' : 's'} without a signed agreement (not counted)`, rwFix('Closed Referral Partner deals without a signed agreement', unsigned, 'unsigned'))] : []),
      ...(noDeal.length ? [flag(noDeal.length, `signed partner${noDeal.length === 1 ? '' : 's'} with no partnership deal at Closed (not counted above)`, () => showTable('Signed in Zoho Sign, with no partnership deal at Closed', [
        ['Partner', (p) => link('Contacts', p.id, p.name)],
        ['Company', (p) => (p.account_id ? link('Accounts', p.account_id, p.account || 'Account') : p.account || 'No Account')],
        ['Assigned', (p) => assignedOf(p.id)],
        ['Partnership deal', (p) => (p.deal_id ? link('Potentials', p.deal_id, p.deal_stage || p.deal_name || 'Deal') : 'None in Zoho')],
        ['What to fix', (p) => (p.deal_id ? 'Move the deal to Closed: the agreement is signed' : 'Create their Reseller/ Referral Partner deal at Closed: the agreement is signed')],
      ], noDeal, 'They count as signed partners everywhere else on this dashboard.'))] : []),
      ...(incomplete.length ? [flag(incomplete.length, `signed partner${incomplete.length === 1 ? '' : 's'} with incomplete meeting history`, rwFix('Signed partners with incomplete meeting history', incomplete, 'gaps'))] : []),
    );
    rwFlags.hidden = !unsigned.length && !incomplete.length && !noDeal.length;
    rwNote.textContent = 'A meeting counts when Zoho marks it Completed, it is an uncancelled event on a team Outlook calendar, or Fireflies recorded 5+ minutes with the partner; one per day (Central time), up to and including the day the agreement was signed. Founder Network is the partner’s Relationship Type in Zoho. Each partner counts once.';
  };

  /* Business from Referral Partners: the same three boxes as Closed Won (Combined, Other Partners, Founder Network), each
     with its referred client deals split Open / Closed Won / Closed Lost. Every number opens its deals. */
  const RB_CELLS = [['open', 'Open'], ['won', 'Closed Won'], ['lost', 'Closed Lost']];
  const usdF = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const rbBy = (d) => {
    const w = el('span');
    if (d.by) w.append(d.by_id ? link('Contacts', d.by_id, d.by) : document.createTextNode(d.by));
    if (d.by_account) { if (d.by) w.append(document.createTextNode(', ')); w.append(d.by_account_id ? link('Accounts', d.by_account_id, d.by_account) : document.createTextNode(d.by_account)); }
    return w;
  };
  const rbBase = [
    ['Deal', (d) => link('Potentials', d.id, d.deal)],
    ['Stage', (d) => d.stage || 'No stage'],
    ['Deal Type', (d) => d.type],
    ['Amount', (d) => (d.amount ? usdF(d.amount) : 'Not set')],
    ['Client', (d) => (d.account_id ? link('Accounts', d.account_id, d.account) : d.account || 'No Account')],
  ];
  const rbCols = [...rbBase,
    ['Referred by', rbBy],
    ['Source', (d) => { const w = el('span', 'cc-rw-src ' + (d.fn ? 'cc-rw-fn' : 'cc-rw-other')); w.append(el('i'), document.createTextNode(d.fn ? 'Founder Network' : 'Other partner')); return w; }],
    ['Created', (d) => (d.created ? fullDayF(d.created) : '—')],
  ];
  const rbFixCols = [...rbBase,
    ['Created', (d) => (d.created ? fullDayF(d.created) : '—')],
    ['What to do', () => 'If a partner brought this deal, set Referred By Contact (and Referred By Account) in the deal’s Commission Details; leave both empty if it came to us directly.'],
  ];
  const RB_ORDER = { open: 0, won: 1, lost: 2 };
  const rbSort = (list) => list.slice().sort((a, b) => RB_ORDER[a.status] - RB_ORDER[b.status] || String(b.created || '').localeCompare(String(a.created || '')) || String(a.deal).localeCompare(String(b.deal)));
  const rbAmount = (list) => {
    const set = list.filter((d) => d.amount);
    return set.length ? `${usdF(set.reduce((t, d) => t + d.amount, 0))} where Amount is set (${intF(set.length)} of ${intF(list.length)})` : 'No Amount set';
  };
  const RB_NOTE = 'Open is any stage but Closed, Closed Lost or Closed Lost to Competition (Warm Up and Hold included). Amounts show only where set on the deal, so totals are floors.';
  const drawRb = () => {
    const st = state(['rb_rows']);
    if (st !== 'ok') {
      rbPanel.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'Deals didn’t load from Zoho, so referred business can’t be counted. Reload, or check the source in the dashboard menu.' : 'Loading deals from Zoho…'));
      rbFlags.replaceChildren(); rbFlags.hidden = true; rbNote.textContent = '';
      return;
    }
    const all = rows('rb_rows');
    const referred = all.filter((d) => d.referred);
    const blank = all.filter((d) => !d.referred);
    rbPanel.replaceChildren(...RW_GROUPS.map(([g, label, keep]) => {
      const mine = referred.filter(keep);
      const box = el('div', 'cc-rw-box cc-rw-' + g);
      const top = el('button', 'cc-rw-top'); top.type = 'button';
      top.setAttribute('aria-label', `${label}: ${mine.length} referred client deals. List them.`);
      const name = el('span', 'cc-rw-name'); name.append(el('i'), document.createTextNode(label));
      top.append(name, el('b', null, intF(mine.length)), el('small', null, `referred client deal${mine.length === 1 ? '' : 's'}${mine.length ? '; ' + rbAmount(mine) : ''}`));
      if (mine.length) top.addEventListener('click', () => showTable(`${label}: referred client deals`, rbCols, rbSort(mine), RB_NOTE)); else top.disabled = true;
      const cells = el('div', 'cc-rw-cells'); cells.style.setProperty('--n', RB_CELLS.length);
      RB_CELLS.forEach(([k, cl]) => {
        const r = mine.filter((d) => d.status === k);
        const c = el('button', 'cc-rw-cell cc-rb-' + k); c.type = 'button';
        const bar = el('em'); const fill = el('s'); fill.style.width = (mine.length ? (r.length / mine.length) * 100 : 0) + '%'; bar.append(fill);
        c.append(el('b', null, intF(r.length)), bar, el('span', null, cl));
        c.setAttribute('aria-label', `${label}, ${cl}: ${r.length} referred client deals${r.length ? '. List them.' : ''}`);
        if (r.length) c.addEventListener('click', () => showTable(`${label}: ${cl.toLowerCase()} referred client deals`, rbCols, rbSort(r), `${RB_NOTE} ${rbAmount(r)}.`)); else c.disabled = true;
        cells.append(c);
      });
      box.append(top, el('p', 'cc-rw-by', 'Deals by status'), cells);
      return box;
    }));
    rbFlags.replaceChildren();
    if (blank.length) {
      const b = el('button', 'cc-rw-flag'); b.type = 'button';
      b.append(el('b', null, intF(blank.length)), document.createTextNode(` client deal${blank.length === 1 ? ' has' : 's have'} no referrer recorded: check whether a partner brought ${blank.length === 1 ? 'it' : 'them'}`));
      b.addEventListener('click', () => showTable('Client deals with no referrer recorded', rbFixCols, rbSort(blank), `Referred By Contact and Referred By Account are both empty on these deals, so they can’t be credited to a partner. Open deals first. ${RB_NOTE}`));
      rbFlags.append(b);
    }
    rbFlags.hidden = !blank.length;
    rbNote.textContent = `Client deals are every Deal Type except Reseller/ Referral Partner and Platform Provider Agreement (those are the partner agreements themselves). A deal counts as referred when Referred By Contact or Referred By Account is set in its Commission Details in Zoho: ${intF(referred.length)} of ${intF(all.length)} client deals so far. Founder Network means the referring contact’s Relationship Type includes Founder Network; a deal referred by an Account alone counts under Other Partners. ${RB_NOTE}`;
  };

  /* One floating tip for B2B Deals Created: follows the pointer, or sits by the element on keyboard focus. */
  const pmTipEl = el('div', 'cc-pm-tip');
  pmTipEl.hidden = true;
  pmTipEl.setAttribute('role', 'tooltip');
  document.body.append(pmTipEl);
  const pmTipAt = (x, y) => {
    const w = pmTipEl.offsetWidth; const h = pmTipEl.offsetHeight;
    pmTipEl.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px';
    pmTipEl.style.top = Math.max(8, y - h - 12 < 8 ? y + 18 : y - h - 12) + 'px';
  };
  const pmTip = (node, color, title, lines) => {
    const fill = () => {
      pmTipEl.replaceChildren();
      const t = el('b'); const dot = el('i'); dot.style.setProperty('--k', color); t.append(dot, document.createTextNode(title));
      pmTipEl.append(t, ...lines.map((l) => el('div', null, l)));
      pmTipEl.hidden = false;
    };
    node.addEventListener('pointerenter', (e) => { fill(); pmTipAt(e.clientX, e.clientY); });
    node.addEventListener('pointermove', (e) => pmTipAt(e.clientX, e.clientY));
    node.addEventListener('pointerleave', () => { pmTipEl.hidden = true; });
    node.addEventListener('focus', () => { fill(); const r = node.getBoundingClientRect(); pmTipAt(r.right, r.top); });
    node.addEventListener('blur', () => { pmTipEl.hidden = true; });
    node.addEventListener('click', () => { pmTipEl.hidden = true; });
  };
  window.addEventListener('scroll', () => { pmTipEl.hidden = true; }, { passive: true });

  const drawPm = () => {
    const st = state(['b2b_partner_deals']);
    pmNote.classList.toggle('cc-b2-bad', st === 'error');
    if (st !== 'ok') {
      pmOwners.replaceChildren();
      pmBody.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'Meetings or deals didn’t load from Zoho, so this can’t be worked out. Reload, or check the source in the dashboard menu.' : 'Loading meetings and deals from Zoho…'));
      pmNote.textContent = '';
      return;
    }
    const raw = rows('b2b_partner_deals');
    const motionOf = pmMotion();
    const active = raw.map(pmActive).filter(Boolean).map((r) => ({ ...r, motion: motionOf(r) }));
    /* met, and their deals are all signed or ended: nothing to do here, but they are met, so the count of partners met is
       the same number as on the funnel and the Overview (Hemang, Dec 24, 2026) */
    const ended = raw.filter((r) => !pmActive(r)).map((r) => ({ ...r, motion: [], done: true }));
    const leftOut = ended.length;
    pmOwner = ownerTabs(pmOwners, [...active, ...ended], pmOwner, (o) => { pmReopen = pmOpenNow(); pmOwner = o; pmSel = null; drawPm(); });
    const ownerTag = pmOwner === 'All' ? '' : pmOwner + ': ';
    const mine = (r) => pmOwner === 'All' || ownerOf(r) === pmOwner;
    const everyone = active.filter(mine);
    const finished = ended.filter(mine);
    const metAll = [...everyone, ...finished];
    const op = {};
    const opener = (key, fn) => { op[key] = () => { pmOpenKey = key; fn(); pmOpenTitle = drillTitle(); }; return op[key]; };
    const from = pmStart(pmPeriod);
    const periodName = (PM_PERIODS.find(([k]) => k === pmPeriod) || [])[1];
    const inPeriod = (r) => !from || (r.first && r.first >= from && r.first <= todayCT());
    pmTools.replaceChildren(...PM_PERIODS.map(([k, label]) => {
      const n = metAll.filter((r) => { const f = pmStart(k); return !f || (r.first && r.first >= f && r.first <= todayCT()); }).length;
      const b = el('button', 'cc-chip', `${label} (${intF(n)})`);
      b.type = 'button'; b.setAttribute('aria-pressed', String(pmPeriod === k));
      b.addEventListener('click', () => { if (pmPeriod === k) return; pmReopen = pmOpenNow(); pmPeriod = k; drawPm(); });
      return b;
    }));
    const all = everyone.filter(inPeriod);
    const scope = from ? ` first met ${periodName.toLowerCase()} (since ${fullDayF(from)})` : '';
    const made = all.filter((r) => r.created);
    const others = all.filter((r) => !r.created && r.other);
    /* Not created counts only partners the relationship is still moving with (see pmMotion). The rest met us once and
       went quiet: they are counted on their own line, never as red, so the number Mack acts on is work that is live. */
    const missing = all.filter((r) => !r.created && !r.other && r.motion.length);
    const quiet = all.filter((r) => !r.created && !r.other && !r.motion.length);
    if (!everyone.length) {
      pmTools.replaceChildren();
      if (pmReopen) { pmReopen = null; drill.hidden = true; }
      pmBody.replaceChildren(el('p', 'cc-b2-insight', leftOut ? `All ${intF(leftOut)} met ${leftOut === 1 ? 'partner has' : 'partners have'} only closed or lost deals, so nothing is open here. Signed partners are in Referral Partner Deals — Closed Won below.` : 'No campaign contacts have been recorded as met yet. A contact counts once a meeting with them is marked Completed in Zoho.'));
      pmNote.textContent = '';
      return;
    }
    const tile = (cls, label, value, sub, go, aria) => {
      const c = el('div', 'cc-pm-tile ' + cls);
      c.append(el('p', 'cc-pm-label', label), el('p', 'cc-pm-num', intF(value)));
      if (sub) c.append(el('p', 'cc-pm-sub', sub));
      press(c, go);
      c.setAttribute('aria-label', aria);
      return c;
    };
    /* Partners Met ring: one arc per group (created, another kind of deal, not created), all time. Hovering or focusing an
       arc (or the matching card) lights it up and the center reads out that group; selecting it opens its list. */
    const allMadeL = everyone.filter((r) => r.created);
    const allOtherL = everyone.filter((r) => !r.created && r.other);
    const allMissL = everyone.filter((r) => !r.created && !r.other);
    const ringGroups = [
      { k: 'made', cls: 'ok', label: 'Referral Partner Deal Created', list: allMadeL, title: 'Referral Partner deal created', note: 'Met partners whose Referral Partner deal names them as the contact. ' + PM_OWNER_NOTE },
      { k: 'other', cls: 'other', label: 'Another kind of deal', list: allOtherL, title: 'Met partners with another kind of deal', note: 'Met partners with no Referral Partner deal but a deal of another type linked to them or on their company (Platform Provider, client work and so on). ' + PM_OWNER_NOTE },
      { k: 'done', cls: 'done', label: 'Signed or Ended', list: finished, title: 'Met partners whose deals are signed or ended', note: 'Met partners whose deals are all at Closed (signed), Closed Lost or Closed Lost to Competition, so there is nothing to open here. Signed partners are in Referral Partner Deals — Closed Won below. ' + PM_OWNER_NOTE },
      { k: 'miss', cls: 'bad', label: 'Referral Partner Deal Not Created', list: allMissL, title: 'Referral Partner deal not created', note: 'Met partners with no Referral Partner deal linked to them. Create the deal in Zoho as SOP 002 sets out (Deal Type Reseller/ Referral Partner, Stage Identify, Amount $0.00, their company as Account Name and this person as Contact Name); they drop off this list at the next refresh. ' + PM_OWNER_NOTE },
    ];
    const pctOf = (n) => (metAll.length ? Math.round((n / metAll.length) * 100) : 0);
    const met = el('div', 'cc-pm-ring');
    const R = 108; const C = 2 * Math.PI * R; const GAP = ringGroups.filter((g) => g.list.length).length > 1 ? 3 : 0;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 240 240'); svg.setAttribute('class', 'cc-pm-ringsvg'); svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Partners met, split by deal');
    const track = document.createElementNS(NS, 'circle');
    track.setAttribute('cx', '120'); track.setAttribute('cy', '120'); track.setAttribute('r', String(R)); track.setAttribute('class', 'cc-pm-arc-track');
    svg.append(track);
    const arcs = {};
    let at = 0;
    ringGroups.forEach((g) => {
      const n = g.list.length;
      if (!n) return;
      const len = (n / metAll.length) * C;
      const a = document.createElementNS(NS, 'circle');
      a.setAttribute('cx', '120'); a.setAttribute('cy', '120'); a.setAttribute('r', String(R));
      a.setAttribute('class', 'cc-pm-arc cc-pm-arc-' + g.cls);
      a.setAttribute('stroke-dasharray', `${Math.max(0.5, len - GAP)} ${C}`);
      a.setAttribute('stroke-dashoffset', String(-(at + GAP / 2)));
      a.setAttribute('tabindex', '0'); a.setAttribute('role', 'button');
      a.setAttribute('aria-label', `${g.label}: ${intF(n)} of ${intF(metAll.length)} partners met (${pctOf(n)}%). Open the list.`);
      a.dataset.k = g.k;
      at += len;
      arcs[g.k] = a;
      svg.append(a);
    });
    const center = el('button', 'cc-pm-center');
    center.type = 'button';
    const cLabel = el('span', 'cc-pm-clab'); const cNum = el('b', 'cc-pm-cnum'); const cSub = el('span', 'cc-pm-csub'); const cSplit = el('span', 'cc-pm-csplit');
    center.append(cLabel, cNum, cSub, cSplit);
    const splitLine = () => {
      cSplit.replaceChildren();
      ringGroups.forEach((g) => {
        if (!g.list.length && (g.k === 'other' || g.k === 'done')) return;
        const w = el('span', 'cc-pm-ckey cc-pm-ckey-' + g.cls); w.dataset.k = g.k; w.title = 'Show this group'; w.append(el('i'), document.createTextNode(`${intF(g.list.length)} ${g.k === 'made' ? 'with a deal' : g.k === 'miss' ? 'without' : g.k === 'done' ? 'signed or ended' : 'other deal'}`));
        cSplit.append(w);
      });
    };
    let hoverK = null;
    const readout = () => {
      const k = hoverK || pmSel;
      const g = ringGroups.find((x) => x.k === k);
      met.dataset.focus = g ? g.cls : '';
      Object.entries(arcs).forEach(([key, a]) => { a.classList.toggle('cc-pm-arc-on', key === k); a.classList.toggle('cc-pm-arc-sel', key === pmSel); });
      [['made', ok], ['miss', gap], ['other', otherLine]].forEach(([key, node]) => { if (node) node.classList.toggle('cc-pm-linked', key === k && !from); });
      if (!g) {
        cLabel.textContent = 'Partners Met'; cNum.textContent = intF(metAll.length);
        cSub.textContent = 'Unique contacts with a meeting held, all time' + (pmOwner === 'All' ? '' : `; CRM Owner ${pmOwner}`); splitLine();
        center.setAttribute('aria-label', `Partners met, all time: ${intF(metAll.length)}. Open the list.`);
        return;
      }
      cLabel.textContent = g.label; cNum.textContent = intF(g.list.length);
      cSub.textContent = `${pctOf(g.list.length)}% of ${intF(metAll.length)} partners met`;
      cSplit.replaceChildren(document.createTextNode(pmSel === g.k ? 'Selected: its list is open below' : 'Select to list them'));
    };
    pmRefreshRing = readout;
    ringGroups.forEach((g) => opener('ring:' + g.k, () => {
      pmSel = g.k;
      readout();
      showTable(ownerTag + g.title, pmCols, pmSort(g.list), g.note);
      pmSelTitle = drillTitle();
    }));
    const pick = (g) => op['ring:' + g.k]();
    Object.values(arcs).forEach((a) => {
      const g = ringGroups.find((x) => x.k === a.dataset.k);
      const on = () => { hoverK = g.k; readout(); };
      const off = () => { hoverK = null; readout(); };
      a.addEventListener('pointerenter', on); a.addEventListener('pointerleave', off);
      a.addEventListener('focus', on); a.addEventListener('blur', off);
      a.addEventListener('click', () => pick(g));
      a.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(g); } });
    });
    center.addEventListener('click', (e) => {
      const key = e.target.closest && e.target.closest('.cc-pm-ckey');
      if (key && key.dataset.k && op['ring:' + key.dataset.k]) { e.stopImmediatePropagation(); op['ring:' + key.dataset.k](); }
    });
    center.addEventListener('click', opener('center', () => {
      pmSel = null; readout();
      showTable(ownerTag + 'Partners met', pmCols, pmSort(metAll), 'Every May 2026 - 100 B2B contact with at least one meeting held (Completed in Zoho, on a team calendar, or a recorded call), most recent meeting first. ' + PM_OWNER_NOTE);
    }));
    met.append(svg, center);
    const metWrap = el('div', 'cc-pm-left');
    metWrap.append(met);
    const ok = tile('cc-pm-ok', 'Referral Partner Deal Created', made.length, 'Met, with a Referral Partner deal linked to the contact',
      opener('made', () => showTable(ownerTag + 'Referral Partner deal created' + (from ? ', ' + periodName.toLowerCase() : ''), pmCols, pmSort(made), `${from ? 'Partners' : 'Met partners'}${scope} whose Referral Partner deal names them as the contact. ` + PM_OWNER_NOTE)),
      `Referral Partner deal created: ${intF(made.length)}. Open the list.`);
    const gap = tile(missing.length ? 'cc-pm-bad' : all.length ? 'cc-pm-ok' : 'cc-pm-none', 'Referral Partner Deal Not Created', missing.length, null,
      opener('miss', () => (missing.length
        ? showTable(ownerTag + 'Referral Partner deal not created' + (from ? ', ' + periodName.toLowerCase() : ''), pmCols, pmSort(missing), `${from ? 'Partners' : 'Met partners'}${scope} with no Referral Partner deal linked to them, where the relationship is still moving — a second meeting held or booked, an agreement, an open task, or a reply by email or LinkedIn since the meeting. The Why it is live column says which, and partners who met us once and went quiet are on their own line under the cards rather than here.${pmMotionGap.length ? ` Not in this build: ${pmMotionGap.join(', ')}.` : ''}` + ' Create the deal in Zoho as SOP 002 sets out (Deal Type Reseller/ Referral Partner, Stage Identify, Amount $0.00, their company as Account Name and this person as Contact Name); they drop off this list at the next refresh. ' + PM_OWNER_NOTE)
        : showTable(ownerTag + 'Referral Partner deal not created' + (from ? ', ' + periodName.toLowerCase() : ''), pmCols, [], null, from ? `All partners first met ${periodName.toLowerCase()} have Referral Partner Deals created.` : 'All met partners have Referral Partner Deals created.'))),
      `Referral Partner deal not created: ${intF(missing.length)}, target 0. Open the list.`);
    const tgt = el('p', 'cc-pm-target', 'Target: 0');
    gap.insertBefore(tgt, gap.children[2] || null);
    if (!missing.length) gap.append(el('p', 'cc-pm-sub', all.length ? (from ? `All partners first met ${periodName.toLowerCase()} have Referral Partner Deals created.` : 'All met partners have Referral Partner Deals created.') : `Nobody was met for the first time ${periodName.toLowerCase()}.`));
    const pair = el('div', 'cc-pm-pair');
    pair.append(ok, gap);
    const otherLine = el('p', 'cc-pm-period cc-pm-others');
    if (others.length) {
      const ob = el('button', 'cc-pm-prev', `${intF(others.length)} met ${others.length === 1 ? 'partner has' : 'partners have'} another kind of deal`);
      ob.type = 'button';
      ob.addEventListener('click', opener('other', () => showTable(ownerTag + 'Met partners with another kind of deal' + (from ? ', ' + periodName.toLowerCase() : ''), pmCols, pmSort(others), `${from ? 'Partners' : 'Met partners'}${scope} with no Referral Partner deal but a deal of another type linked to them or on their company (Platform Provider, client work and so on). They aren’t counted as missing a Referral Partner deal. ` + PM_OWNER_NOTE)));
      otherLine.append(ob, document.createTextNode(' (Platform Provider, client work and so on), so ' + (others.length === 1 ? 'isn’t' : 'aren’t') + ' counted as missing a Referral Partner deal.'));
    }
    otherLine.hidden = !others.length;
    /* Met once and quiet since. Not red, because there is nothing to chase and the row would never clear itself;
       counted here so the number above is live work and this group is still one click away. */
    const quietLine = el('p', 'cc-pm-period cc-pm-others');
    if (quiet.length) {
      const qb = el('button', 'cc-pm-prev', `${intF(quiet.length)} met ${quiet.length === 1 ? 'partner has' : 'partners have'} gone quiet`);
      qb.type = 'button';
      qb.addEventListener('click', opener('quiet', () => showTable(ownerTag + 'Met partners who have gone quiet' + (from ? ', ' + periodName.toLowerCase() : ''), pmCols, pmSort(quiet), `${from ? 'Partners' : 'Met partners'}${scope} with no Referral Partner deal and nothing since the meeting — no second meeting or one booked, no agreement, no open task, no reply by email or LinkedIn. A deal is for chasing a signature, so these aren’t counted as missing one. Reach out and they move to the red count on their own.${pmMotionGap.length ? ` Not in this build: ${pmMotionGap.join(', ')}, so some may have replied without it showing here.` : ''} ` + PM_OWNER_NOTE)));
      quietLine.append(qb, document.createTextNode(' since the meeting, so ' + (quiet.length === 1 ? 'is' : 'are') + ' not counted as missing a Referral Partner deal.'));
    }
    quietLine.hidden = !quiet.length;
    /* Every Referral Partner deal, met or not, with its agreement (Hemang, Dec 7, 2026, after Tony Kernan's deal at
       Accion Labs was invisible here because nobody had recorded a meeting with him). Not limited to met partners or
       open stages; the owner tab still applies. */
    const allLine = el('p', 'cc-pm-period cc-pm-others cc-pm-allrp');
    if (state(['deals_tagged']) === 'ok') {
      const mtgBy = new Map((state(['mtg_people']) === 'ok' ? rows('mtg_people') : []).map((m) => [String(m.id), m]));
      const qaBy = new Map((state(['qa_contact_rows']) === 'ok' ? rows('qa_contact_rows') : []).map((z) => [String(z.id), z]));
      const isRp = (d) => d.kind === 'Partnership' || PM_RP_EXCEPTIONS.has(String(d.id));
      const SO = ['Identify', 'Hold', 'Discovery', 'Proposals', 'Closed', 'Closed Lost', 'Closed Lost to Competition'];
      const rpAll = rows('deals_tagged').filter(isRp).map((d) => {
        const cid = d.contact_id ? String(d.contact_id) : null;
        const m = cid ? mtgBy.get(cid) : null;
        const z = cid ? qaBy.get(cid) : null;
        return { id: cid, name: d.contact || 'No contact on the deal', account: d.account || null, account_id: d.account_id || null, deal: d, stage: d.stage || 'Not set', meetings: m ? m.n : 0, last: m ? m.last : null, assigned: (m && m.assigned) || (z && z.assigned) || null, agr: rpAgreement(cid, d.account_id) };
      }).filter((r) => pmOwner === 'All' || ownerOf(r) === pmOwner)
        .sort((a, b) => (SO.indexOf(a.stage) < 0 ? 99 : SO.indexOf(a.stage)) - (SO.indexOf(b.stage) < 0 ? 99 : SO.indexOf(b.stage)) || String(a.name).localeCompare(String(b.name)));
      const allCols = [
        ['Partner', (r) => (r.id ? link('Contacts', r.id, r.name) : el('span', 'cc-b2-bad', r.name))],
        ['Company', (r) => (r.account_id ? link('Accounts', r.account_id, r.account) : r.account || 'No company')],
        ['Deal', (r) => link('Potentials', r.deal.id, r.deal.deal || 'Referral Partner deal')],
        ['Stage', (r) => r.stage],
        ['Meetings held', (r) => (r.meetings ? `${intF(r.meetings)}, last ${fullDayF(r.last)}` : 'None recorded')],
        ['Referral Agreement', (r) => { const sp = el('span', r.agr.k === 'signed' ? 'cc-b2-ok' : r.agr.k === 'none' || r.agr.k === 'expired' ? 'cc-b2-bad' : null, r.agr.label); return sp; }],
        ['CRM Owner', (r) => r.assigned || 'Not assigned'],
      ];
      const note = 'Every deal with Deal Type Reseller/ Referral Partner in Zoho, at any stage, whether or not a meeting is recorded, open stages first. The agreement is the person’s own Referral Partner Agreement in Zoho Sign, or a company-only copy on their Account. ' + PM_OWNER_NOTE;
      const show = (title, list) => showTable(ownerTag + title, allCols, list, note);
      const notMet = rpAll.filter((r) => !r.meetings);
      const by = (k) => rpAll.filter((r) => r.agr.k === k);
      const parts = [];
      const add = (n, text, fn) => { if (!n) return; if (parts.length) parts.push(document.createTextNode(', ')); parts.push(nb(intF(n), fn), document.createTextNode(' ' + text)); };
      allLine.append(nb(`${intF(rpAll.length)} Referral Partner ${rpAll.length === 1 ? 'deal' : 'deals'}`, opener('allrp', () => show('Every Referral Partner deal', rpAll))), document.createTextNode(' in Zoho at any stage'));
      if (notMet.length) allLine.append(document.createTextNode(', '), nb(intF(notMet.length), opener('allrp-nomtg', () => show('Referral Partner deals with no meeting recorded', notMet))), document.createTextNode(` with no meeting recorded`));
      allLine.append(document.createTextNode('. Agreements: '));
      add(by('signed').length, 'signed', opener('allrp-signed', () => show('Referral Partner deals, agreement signed', by('signed'))));
      add(by('out').length, 'out for signature', opener('allrp-out', () => show('Referral Partner deals, agreement out for signature', by('out'))));
      add(by('expired').length, 'expired or declined', opener('allrp-exp', () => show('Referral Partner deals, agreement expired or declined', by('expired'))));
      add(by('none').length, 'not sent', opener('allrp-none', () => show('Referral Partner deals, agreement not sent', by('none'))));
      add(by('other').length + by('unk').length, 'other', opener('allrp-other', () => show('Referral Partner deals, agreement in another state', [...by('other'), ...by('unk')])));
      allLine.append(...parts, document.createTextNode('.'));
    }
    allLine.hidden = state(['deals_tagged']) !== 'ok';
    if (!from) {
      [['made', ok], ['miss', gap], ['other', otherLine]].forEach(([key, node]) => {
        node.addEventListener('pointerenter', () => { hoverK = key; readout(); });
        node.addEventListener('pointerleave', () => { hoverK = null; readout(); });
        node.addEventListener('focusin', () => { hoverK = key; readout(); });
        node.addEventListener('focusout', () => { hoverK = null; readout(); });
        node.addEventListener('click', () => { pmSel = key; readout(); pmSelTitle = drill.querySelector('h3').textContent; });
      });
    }
    readout();
    const right = el('div', 'cc-pm-right');
    const periodLine = el('p', 'cc-pm-period');
    const metIn = metAll.filter(inPeriod);
    if (from) {
      const b = el('button', 'cc-pm-prev', `${intF(metIn.length)} ${metIn.length === 1 ? 'partner' : 'partners'} first met ${periodName.toLowerCase()}`);
      b.type = 'button';
      b.addEventListener('click', opener('period', () => showTable(ownerTag + 'Partners met, ' + periodName.toLowerCase(), pmCols, pmSort(metIn), `Partners${scope}, most recent meeting first. ` + PM_OWNER_NOTE)));
      periodLine.append(b, document.createTextNode(` (since ${fullDayF(from)}). Their deals as they stand today:`));
    } else periodLine.textContent = 'Every partner met so far. Their deals as they stand today:';
    right.append(pmTools, periodLine, pair, otherLine, quietLine, allLine);
    pmBody.replaceChildren(metWrap, right);
    if (from) {
      const series = pmSeries(pmPeriod).map(([a, b, label], i, arr) => {
        const list = metAll.filter((r) => r.first && r.first >= a && r.first <= b);
        const live = list.filter((r) => !r.done);
        return { a, b, label, now: i === arr.length - 1, list, made: live.filter((r) => r.created), other: live.filter((r) => !r.created && r.other), miss: live.filter((r) => !r.created && !r.other), done: list.filter((r) => r.done) };
      });
      const peak = Math.max(1, ...series.map((x) => x.list.length));
      const chart = el('div', 'cc-pm-chart');
      chart.setAttribute('role', 'group');
      chart.setAttribute('aria-label', `Partners first met in each of the last five ${pmPeriod === 'week' ? 'weeks' : pmPeriod === 'month' ? 'months' : 'years'}, split by Referral Partner deal`);
      const head = el('div', 'cc-pm-chead');
      const key = el('p', 'cc-pm-key');
      key.append(el('span', 'cc-pm-k cc-pm-k-ok', 'Deal created'), el('span', 'cc-pm-k cc-pm-k-bad', 'Deal not created'), ...(series.some((x) => x.other.length) ? [el('span', 'cc-pm-k cc-pm-k-other', 'Other deal type')] : []), ...(series.some((x) => x.done.length) ? [el('span', 'cc-pm-k cc-pm-k-done', 'Signed or ended')] : []));
      head.append(el('h3', null, `${periodName} against the four before it`), key);
      const cols = el('div', 'cc-pm-cols');
      series.forEach((x, xi) => {
        const range = `${fullDayF(x.a)} – ${fullDayF(x.b)}`;
        const col = el('div', 'cc-pm-col' + (x.now ? ' cc-pm-now' : ''));
        const total = el('button', 'cc-pm-total', intF(x.list.length));
        total.type = 'button';
        total.setAttribute('aria-label', `${x.label}: ${intF(x.list.length)} partners first met (${range}). Open the list.`);
        pmTip(total, 'var(--b2-c1)', `${x.label}: ${intF(x.list.length)} first met`, [range, `${intF(x.made.length)} created, ${intF(x.miss.length)} not created` + (x.other.length ? `, ${intF(x.other.length)} another kind of deal` : '') + (x.done.length ? `, ${intF(x.done.length)} signed or ended` : ''), 'Select to list them']);
        total.addEventListener('click', opener(`col:${xi}:total`, () => showTable(ownerTag + `Partners met, ${x.label.toLowerCase()}`, pmCols, pmSort(x.list), `Partners first met ${range}, most recent meeting first. ` + PM_OWNER_NOTE)));
        const bar = el('div', 'cc-pm-bar');
        bar.style.height = (x.list.length / peak) * 100 + '%';
        [['miss', 'cc-pm-seg-bad', 'without a Referral Partner deal', 'not created'], ['other', 'cc-pm-seg-other', 'with another kind of deal', 'other deal type'], ['done', 'cc-pm-seg-done', 'whose deals are signed or ended', 'signed or ended'], ['made', 'cc-pm-seg-ok', 'with a Referral Partner deal', 'created']].forEach(([k, cls, words, short]) => {
          const n = x[k].length;
          if (!n) return;
          const seg = el('button', 'cc-pm-seg ' + cls);
          seg.type = 'button';
          seg.style.flexGrow = String(n);
          seg.setAttribute('aria-label', `${x.label}: ${intF(n)} ${words}. Open the list.`);
          pmTip(seg, k === 'made' ? 'var(--color-ok)' : k === 'miss' ? 'var(--color-bad)' : 'var(--color-fg-muted)', k === 'made' ? 'Referral Partner deal created' : k === 'miss' ? 'Referral Partner deal not created' : k === 'done' ? 'Signed or ended' : 'Another kind of deal',
            [`${x.label} (${range})`, `${intF(n)} of ${intF(x.list.length)} partners first met (${Math.round((n / x.list.length) * 100)}%)`, 'Select to list them']);
          if (n && x.list.length / peak > 0.25) seg.textContent = intF(n);
          seg.addEventListener('click', opener(`col:${xi}:${k}`, () => showTable(ownerTag + (k === 'other' ? `Other deal type, ${x.label.toLowerCase()}` : k === 'done' ? `Signed or ended, ${x.label.toLowerCase()}` : `Referral Partner deal ${short}, ${x.label.toLowerCase()}`), pmCols, pmSort(x[k]), `Partners first met ${range} ${words}. ` + PM_OWNER_NOTE)));
          bar.append(seg);
        });
        const track = el('div', 'cc-pm-track');
        track.append(bar);
        const lab = el('p', 'cc-pm-clabel', x.label);
        const sub = el('small', null, x.list.length ? `${intF(x.made.length)} created, ${intF(x.miss.length)} not` + (x.other.length ? `, ${intF(x.other.length)} other` : '') + (x.done.length ? `, ${intF(x.done.length)} signed or ended` : '') : 'Nobody met');
        lab.append(sub);
        col.append(total, track, lab);
        cols.append(col);
      });
      chart.append(head, cols);
      const prevX = series[series.length - 2];
      const nowX = series[series.length - 1];
      const d = nowX.list.length - prevX.list.length;
      chart.append(el('p', 'cc-b2-insight', `${periodName}: ${intF(nowX.list.length)} first met against ${intF(prevX.list.length)} in ${prevX.label.toLowerCase().startsWith('week') ? 'the ' + prevX.label.toLowerCase() : prevX.label} (${d === 0 ? 'no change' : (d > 0 ? '+' : '−') + intF(Math.abs(d))}). ${periodName} runs to today, so it can read low until the period ends. Select a bar, a color or a total for its list.`));
      right.append(chart);
    }
    const loose = missing.filter((r) => r.company_deals.length).length;
    const ownerLine = pmOwner === 'All' ? '' : `Showing partners ${ownerLabel(pmOwner)}. `;
    const closedParts = [' The two cards count open deals only. Partners whose deals are all signed or ended are in the ring and nowhere else here; signed partners are in Referral Partner Deals — Closed Won below.'];
    const closedLine = '';
    pmNote.textContent = ownerLine + `Met means at least one meeting held: Completed in Zoho, a passed team-calendar entry nobody cancelled, or a recorded call${from ? `; ${periodName.toLowerCase()} counts partners whose first meeting falls in it (Central time${pmPeriod === 'week' ? ', weeks start Monday' : ''}), and their deals as they stand today` : ''}; ${intF(metIn.length)} = ${intF(made.length)} created + ${intF(missing.length)} not created${quiet.length ? ` + ${intF(quiet.length)} gone quiet` : ''}${others.length ? ` + ${intF(others.length)} with another kind of deal` : ''}${metIn.length - all.length ? ` + ${intF(metIn.length - all.length)} signed or ended` : ''}. A deal counts only when its Deal Type is Referral Partner and its Contact Name is the person we met; a deal on the same company linked to someone else, or to no contact, doesn’t count; a met partner whose only deal is of another type (Platform Provider, client work) isn’t counted as missing one${loose ? ` (${intF(loose)} met ${loose === 1 ? 'partner has' : 'partners have'} one; the list shows it so the link can be fixed)` : ''}.` + closedLine;
    closedParts.forEach((x) => pmNote.append(typeof x === 'string' ? document.createTextNode(x) : x));
    if (pmReopen) {
      const k = pmReopen;
      pmReopen = null;
      if (!op[k]) drill.hidden = true;
      else {
        drillQuietly(op[k]);
        if (!from && ['made', 'miss', 'other'].includes(k)) { pmSel = k; readout(); pmSelTitle = drillTitle(); }
      }
    }
  };

  /* Account gaps: Priority 1 and met partners without an Account, and Referral Partner deals on the wrong Account. */
  let naTab = null;
  const NA_FIX = {
    'Deal is on our own company': (r) => 'Change the deal’s Account Name to ' + (r.account_id ? r.account : 'the partner’s company') + '.',
    'Deal has no Account': (r) => 'Set the deal’s Account Name to ' + (r.account_id ? r.account : 'the partner’s company') + '.',
    'Contact has no Account': (r) => `Set the contact’s Account to ${r.deal.account} if that is their company; otherwise move the deal to the right Account.`,
    'Contact’s Account is our own company': (r) => `Set the contact’s Account to ${r.deal.account} if that is their company.`,
    'Deal and contact are on different Accounts': () => 'Point the contact and the deal at the same Account: the partner’s company. If they really belong to both companies, add the deal’s Account to the contact’s Other Accounts instead.',
  };
  const NA_ORDER = Object.keys(NA_FIX);
  const naPriority = (r) => (r.priority ? 'P' + r.priority : 'Not set');
  const naFix = (r) => {
    const box = el('span', 'cc-na-fix');
    const before = r.next ? ` Before the meeting on ${whenF(r.next)}.` : '';
    if (r.own_account) { box.append(document.createTextNode('The Account is our own company. Set it to the partner’s company.' + before)); return box; }
    const onAcc = r.deals.filter((d) => d.account_id && !OWN_CO.test(String(d.account || '')));
    if (onAcc.length) {
      box.append(document.createTextNode('Their Referral Partner deal is on '), link('Accounts', onAcc[0].account_id, onAcc[0].account), document.createTextNode('. Set that as the contact’s Account if it is their company.' + before));
      return box;
    }
    if (r.deals.length) {
      box.append(document.createTextNode('Their Referral Partner deal is on our own company or no Account. Find or create their company’s Account, then set it on the contact and on the deal.' + before));
      return box;
    }
    if (r.loose.length) {
      const d = r.loose[0];
      box.append(document.createTextNode('A Referral Partner deal with their name has no contact: '), link('Potentials', d.id, d.deal), document.createTextNode('. Link this contact to it and set its Account on the contact.' + before));
      return box;
    }
    box.append(document.createTextNode('Find or create their company’s Account and set it on the contact.' + before));
    return box;
  };
  const naDealCell = (r) => {
    if (!r.deals.length) return 'None';
    const box = el('span', 'cc-pm-deals');
    r.deals.forEach((d, i) => { if (i) box.append(document.createTextNode(', ')); box.append(link('Potentials', d.id, d.deal + (d.stage ? ' (' + d.stage + ')' : ''))); });
    return box;
  };
  const NA_PEOPLE_COLS = [
    ['Contact Name', (r) => link('Contacts', r.id, r.name)],
    ['Priority', naPriority],
    ['Why listed', (r) => r.why.join(', ')],
    ['Last meeting', (r) => (r.last ? fullDayF(r.last) : 'None')],
    ['Next meeting', (r) => (r.next ? whenF(r.next) : 'None scheduled')],
    ['CRM Owner', (r) => r.assigned || 'Not assigned'],
    ['Referral Partner deal', naDealCell],
    ['Fix in Zoho', naFix],
  ];
  const NA_DEAL_COLS = [
    ['Contact Name', (r) => link('Contacts', r.id, r.name)],
    ['Contact’s Account', (r) => (r.account_id ? link('Accounts', r.account_id, r.account) : 'None')],
    ['Priority', (r) => (r.priority ? 'P' + r.priority : 'Not set')],
    ['Assigned', (r) => r.assigned || assignedOf(r.id)],
    ['Referral Partner deal', (r) => link('Potentials', r.deal.id, r.deal.deal + (r.deal.stage ? ' (' + r.deal.stage + ')' : ''))],
    ['Deal’s Account', (r) => (r.deal.account_id ? link('Accounts', r.deal.account_id, r.deal.account) : 'None')],
    ['What’s wrong', (r) => { const b = el('b', 'cc-na-problem', r.problem); return b; }],
    ['Fix in Zoho', (r) => (NA_FIX[r.problem] || (() => ''))(r)],
  ];
  const naSortPeople = (list) => list.slice().sort((a, b) =>
    (a.next ? 0 : 1) - (b.next ? 0 : 1) || String(a.next || '').localeCompare(String(b.next || ''))
    || (a.priority === '1' ? 0 : 1) - (b.priority === '1' ? 0 : 1)
    || String(b.last || '').localeCompare(String(a.last || '')) || String(a.name).localeCompare(String(b.name)));
  /* Partner meeting briefs. On the public site they arrive sealed (b2b.sealed.json); without them the section stays hidden. */
  let brQuery = '';
  brSearch.addEventListener('input', () => { brQuery = brSearch.value.trim().toLowerCase(); drawBriefs(); });
  const drawBriefs = () => {
    const briefsStatus = dash.data('b2b_briefs').status;
    if (window.CC_MAIL_PRIVATE && briefsStatus !== 'ok') { br.hidden = true; return; }
    br.hidden = false;
    const st = state(['b2b_briefs', 'b2b_people']);
    if (st !== 'ok') {
      brCount.textContent = '';
      brBody.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'The briefs didn’t load. Reload, or check the source in the dashboard menu.' : 'Loading the briefs…'));
      return;
    }
    const people = new Map(rows('b2b_people').map((p) => [String(p.id), p]));
    const lastRec = new Map();
    if (dash.data('b2b_ff').status === 'ok') rows('b2b_ff').forEach((r) => { if ((r.held === true || r.held === 'true') && r.ff_id) { const k = String(r.Zoho_Id); const prev = lastRec.get(k); if (!prev || r.at > prev.at) lastRec.set(k, r); } });
    const all = rows('b2b_briefs').map((b) => ({ ...b, p: people.get(String(b.zoho_id)) || null })).filter((b) => b.p)
      .sort((a, b) => String(b.last_call || '').localeCompare(String(a.last_call || '')) || String(a.p.name).localeCompare(String(b.p.name)));
    const hay = (b) => [b.p.name, b.p.account, b.talked_about, ...(b.open_points || []), ...(b.ask_next || []), b.next_meeting].join(' ').toLowerCase();
    const list = brQuery ? all.filter((b) => hay(b).includes(brQuery)) : all;
    brCount.textContent = brQuery ? `${intF(list.length)} of ${intF(all.length)} partners` : `${intF(all.length)} partner${all.length === 1 ? '' : 's'}`;
    if (!list.length) { brBody.replaceChildren(el('p', 'cc-b2-empty', all.length ? 'No brief matches. Try another word.' : 'No briefs yet.')); return; }
    brBody.replaceChildren(...list.map((b) => {
      const d = el('details', 'cc-br-item');
      const sm = el('summary');
      const who = el('span', 'cc-br-who');
      who.append(el('b', null, b.p.name), el('span', null, b.p.account || 'No company'));
      const meta = el('span', 'cc-br-meta');
      meta.append(el('span', 'cc-br-chip', b.p.priority ? 'P' + b.p.priority : 'No Priority'), el('span', null, b.last_call ? 'Last call ' + fullDayF(b.last_call) : 'No call held'), el('span', null, `${intF(b.calls)} call${b.calls === 1 ? '' : 's'}`));
      sm.append(who, meta);
      const body = el('div', 'cc-br-body');
      body.append(el('p', 'cc-br-talk', b.talked_about));
      const cols = el('div', 'cc-br-cols');
      const block = (title, items, cls) => { const c = el('div', 'cc-br-col ' + cls); c.append(el('h4', null, title)); if (Array.isArray(items)) { if (items.length) { const ul = el('ul'); items.forEach((x) => ul.append(el('li', null, x))); c.append(ul); } else c.append(el('p', 'cc-b2-insight', 'Nothing open.')); } else c.append(el('p', null, items || '—')); return c; };
      cols.append(block('Still open', b.open_points || [], 'cc-br-open'), block('Ask next', b.ask_next || [], 'cc-br-ask'), block('Drive the next meeting', b.next_meeting, 'cc-br-next'));
      body.append(cols);
      const foot = el('div', 'cc-br-foot');
      foot.append(link('Contacts', b.p.id, 'Open in Zoho'));
      const rec = lastRec.get(String(b.zoho_id));
      const ffId = rec ? rec.ff_id : b.last_ff_id;
      if (ffId) { const a = el('a', 'cc-zlink', 'Open the last recording'); a.href = 'https://app.fireflies.ai/view/' + encodeURIComponent(ffId); a.target = '_blank'; a.rel = 'noopener'; foot.append(a); }
      body.append(foot);
      d.append(sm, body);
      return d;
    }));
  };

  const drawNa = () => {
    const st = state(['b2b_account_gaps']);
    na.classList.remove('cc-na-bad', 'cc-na-good');
    naState.className = 'cc-b2-state';
    naState.textContent = '';
    naNote.classList.toggle('cc-b2-bad', st === 'error');
    if (st !== 'ok') {
      naTiles.replaceChildren();
      naList.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'B2B contacts, meetings or deals didn’t load from Zoho, so the Account check can’t be worked out. Reload, or check the source in the dashboard menu.' : 'Loading contacts, meetings and deals from Zoho…'));
      naNote.textContent = '';
      return;
    }
    const all = rows('b2b_account_gaps');
    const none = naSortPeople(all.filter((r) => r.kind === 'no_account'));
    const soon = none.filter((r) => r.next);
    const wrong = all.filter((r) => r.kind === 'wrong_deal').sort((a, b) => NA_ORDER.indexOf(a.problem) - NA_ORDER.indexOf(b.problem) || String(a.name).localeCompare(String(b.name)));
    const open = none.length + wrong.length;
    na.classList.add(open ? 'cc-na-bad' : 'cc-na-good');
    naState.textContent = open ? `${intF(open)} to fix` : 'All linked';
    naState.classList.add(open ? 'cc-b2-bad' : 'cc-b2-ok');
    const TABS = [
      ['none', 'No Account', none, 'Priority 1, or any meeting in Zoho, and the contact has no Account', 'Every Priority 1 and met partner has an Account.'],
      ['soon', 'Upcoming meeting, no Account', soon, 'Meeting scheduled; set the Account before it', 'Nobody with a scheduled meeting is missing an Account.'],
      ['wrong', 'Referral Partner deal on the wrong Account', wrong, 'Deal Account missing, ours, or not the contact’s', 'Every Referral Partner deal sits on its partner’s Account.'],
    ];
    const show = (k) => {
      naTab = k;
      naTiles.querySelectorAll('.cc-na-tile').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.k === k)));
      naList.hidden = !k;
      naNote.hidden = !k;
      if (!k) { naList.replaceChildren(); return; }
      const [, label, list, , ok] = TABS.find((x) => x[0] === k);
      naList.setAttribute('aria-label', label);
      if (!list.length) { naList.replaceChildren(el('p', 'cc-pm-done', ok)); return; }
      const cols = k === 'wrong' ? NA_DEAL_COLS : NA_PEOPLE_COLS;
      const tbl = el('table', 'cc-tbl cc-na-tbl');
      const th = el('thead'); const hr = el('tr');
      cols.forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      th.append(hr); tbl.append(th);
      const tb = el('tbody');
      list.forEach((r) => { const tr = rowOpens(el('tr'), r.id); cols.forEach(([, f]) => { const v = f(r); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v; tr.append(td); }); tb.append(tr); });
      tbl.append(tb);
      naList.replaceChildren(el('p', 'cc-na-cap', `${label} (${intF(list.length)})`), tbl);
    };
    naTiles.replaceChildren(...TABS.map(([k, label, list, sub]) => {
      const b = el('button', 'cc-pm-tile cc-na-tile ' + (list.length ? 'cc-pm-bad' : 'cc-pm-ok'));
      b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-controls', 'b2-na-list');
      const txt = el('span', 'cc-na-txt');
      txt.append(el('span', 'cc-pm-label', label), el('span', 'cc-pm-sub', sub + '. Target 0.'));
      b.append(el('span', 'cc-pm-num', intF(list.length)), txt, el('span', 'cc-na-chev'));
      b.setAttribute('aria-label', `${label}: ${intF(list.length)}, target 0. ${naTab === k ? 'Hide' : 'Show'} the list.`);
      b.title = sub + '. Target 0. Select to show or hide the list.';
      b.addEventListener('click', () => show(naTab === k ? null : k));
      return b;
    }));
    show(TABS.some((x) => x[0] === naTab) ? naTab : null);
    const dnc = rows('b2b_people').filter((p) => p.dnc && (p.priority === '1' || p.met > 0 || p.met_zoho > 0) && !p.account_id).length;
    naNote.textContent = 'Counts B2B prospects (May 2026 - 100 B2B, Priority 9 and 11 left out) at Priority 1 or with any meeting in Zoho: completed, scheduled, past and not marked Completed, or counted in Total Meetings. An Account that is our own company (Tech Transpire, True Lean) counts as none. Upcoming is the part of No Account with a meeting still to come. The deal check covers every Referral Partner deal whose Contact Name is a B2B prospect, any stage.'
      + (dnc ? ` ${intF(dnc)} Do Not Contact ${dnc === 1 ? 'record is' : 'records are'} left out, since no deal will follow.` : '') + ' Fix it in Zoho and it drops off at the next refresh.';
  };

  /* Partner Funnel Overview. */
  let pfPick = null;
  const pfCols = [
    ['Name', (r) => link('Contacts', r.id, r.name)],
    ['Company', (r) => (r.account_id ? link('Accounts', r.account_id, r.account) : r.account || 'No company')],
    ['Priority', (r) => (r.priority ? 'P' + r.priority : 'Not set')],
    ['LI Connect', (r) => r.li || 'Empty'],
    ['Assigned', (r) => r.assigned || 'Not assigned'],
    ['Added to Zoho', (r) => (r.created ? fullDayF(r.created) : '—')],
  ];
  const pfOpen = (g, list, total) => {
    pfPick = g ? g.key : null;
    drawPf();
    showTable(g ? g.label : 'All campaign contacts', pfCols, list.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))),
      g ? `${intF(list.length)} of ${intF(total)} contacts tagged “May 2026 - 100 B2B” (${total ? Math.round((list.length / total) * 1000) / 10 : 0}%). Select a name to open it in Zoho CRM.` : 'Every contact tagged “May 2026 - 100 B2B”, Priority 9 and 11 included. Select a name to open it in Zoho CRM.');
    drill.dataset.from = 'pf';
  };
  const pfArc = (cx, cy, r0, r1, a0, a1) => {
    const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = p(r1, a0); const [x1, y1] = p(r1, a1); const [x2, y2] = p(r0, a1); const [x3, y3] = p(r0, a0);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}A${r0} ${r0} 0 ${large} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`;
  };
  const drawPf = () => {
    const st = state(['b2b_priority_all']);
    pfReset.disabled = !pfPick || st !== 'ok';
    pfReset.setAttribute('aria-label', pfPick ? 'Reset view: clear the highlighted priority and show the whole funnel' : 'Reset view: nothing is highlighted');
    pfNote.classList.toggle('cc-b2-bad', st === 'error');
    if (st !== 'ok') {
      pfBody.replaceChildren(el('p', st === 'error' ? 'cc-b2-bad' : 'cc-b2-insight', st === 'error' ? 'Campaign contacts didn’t load from Zoho, so the funnel can’t be drawn. Reload, or check the source in the dashboard menu.' : 'Loading campaign contacts from Zoho…'));
      pfNote.textContent = '';
      return;
    }
    const all = rows('b2b_priority_all');
    if (!all.length) { pfBody.replaceChildren(el('p', 'cc-b2-insight', 'No contacts carry the “May 2026 - 100 B2B” tag yet.')); pfNote.textContent = ''; return; }
    const total = all.length;
    const other = [...new Set(all.filter((r) => r.group.startsWith('other:')).map((r) => r.priority))];
    const groups = [...PF_GROUPS, ...other.map((k) => ({ key: 'other:' + k, label: 'P' + k + ' · Not a defined stage', short: 'P' + k, side: 'out', tone: 'none' }))]
      .map((g) => ({ ...g, list: all.filter((r) => r.group === g.key) }))
      .filter((g) => g.list.length || ['5', '3', '1', '99', '9', '11'].includes(g.key));
    const pctF = (n) => (total ? (Math.round((n / total) * 1000) / 10).toFixed(1) : '0.0') + '%';
    const toneVar = (t) => `var(--pf-${t})`;

    /* Donut. */
    const ns = 'http://www.w3.org/2000/svg';
    const S = 240; const R1 = 116; const R0 = 76;
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${S} ${S}`); svg.setAttribute('class', 'cc-pf-donut'); svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', `${intF(total)} campaign contacts by Priority`);
    let a = 0;
    groups.filter((g) => g.list.length).forEach((g) => {
      const span = (g.list.length / total) * Math.PI * 2;
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', pfArc(S / 2, S / 2, R0, R1, a, a + span));
      path.setAttribute('class', 'cc-pf-slice' + (pfPick && pfPick !== g.key ? ' cc-pf-dim' : '') + (pfPick === g.key ? ' cc-pf-on' : ''));
      path.style.fill = toneVar(g.tone);
      path.setAttribute('tabindex', '0'); path.setAttribute('role', 'button');
      path.setAttribute('aria-label', `${g.label}: ${intF(g.list.length)}, ${pctF(g.list.length)}. Open the list.`);
      const tt = document.createElementNS(ns, 'title'); tt.textContent = `${g.label}: ${intF(g.list.length)} (${pctF(g.list.length)})`; path.append(tt);
      const go = () => pfOpen(g, g.list, total);
      path.addEventListener('click', go);
      path.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      svg.append(path);
      a += span;
    });
    const pickG = pfPick ? groups.find((g) => g.key === pfPick) : null;
    const center = el('button', 'cc-pf-center');
    center.type = 'button';
    center.append(el('span', null, pickG ? pickG.short : 'Total contacts'), el('b', null, intF(pickG ? pickG.list.length : total)), el('small', null, pickG ? `${pctF(pickG.list.length)} of campaign` : '100% of campaign'));
    center.addEventListener('click', () => (pickG ? pfOpen(pickG, pickG.list, total) : pfOpen(null, all, total)));
    const donut = el('div', 'cc-pf-left');
    const ring = el('div', 'cc-pf-ring');
    const gloss = document.createElementNS(ns, 'g');
    gloss.setAttribute('class', 'cc-pf-gloss'); gloss.setAttribute('aria-hidden', 'true');
    const gdefs = document.createElementNS(ns, 'defs');
    const rg = document.createElementNS(ns, 'linearGradient');
    rg.setAttribute('id', 'cc-pf-shine'); rg.setAttribute('x1', '0'); rg.setAttribute('y1', '0'); rg.setAttribute('x2', '0'); rg.setAttribute('y2', '1');
    [['0', '0.38'], ['0.45', '0.06'], ['1', '0']].forEach(([o, a]) => { const st = document.createElementNS(ns, 'stop'); st.setAttribute('offset', o); st.setAttribute('stop-color', '#fff'); st.setAttribute('stop-opacity', a); rg.append(st); });
    gdefs.append(rg);
    const shine = document.createElementNS(ns, 'path');
    shine.setAttribute('d', pfArc(S / 2, S / 2, R0, R1, 0, Math.PI * 2));
    shine.setAttribute('fill', 'url(#cc-pf-shine)');
    const inner = document.createElementNS(ns, 'circle');
    inner.setAttribute('cx', S / 2); inner.setAttribute('cy', S / 2); inner.setAttribute('r', R0 + 0.5); inner.setAttribute('class', 'cc-pf-inner');
    gloss.append(gdefs, shine, inner);
    svg.append(gloss);
    ring.append(svg, center);
    donut.append(ring, el('p', 'cc-pf-hint', pfPick ? 'Reset view, or select the same priority again, to show everyone.' : 'Select a slice or a priority to highlight it and list the contacts.'));

    /* Rows. */
    const rowsFor = (side, title, sub) => {
      const box = el('div', 'cc-pf-col');
      const h = el('div', 'cc-pf-colhead'); h.append(el('h3', null, title)); if (sub) h.append(el('span', null, sub));
      box.append(h);
      groups.filter((g) => g.side === side).forEach((g) => {
        const r = el('div', 'cc-pf-row' + (pfPick === g.key ? ' cc-pf-on' : '') + (pfPick && pfPick !== g.key ? ' cc-pf-dim' : ''));
        r.style.setProperty('--pf-c', toneVar(g.tone));
        const top = el('div', 'cc-pf-rtop');
        top.append(el('i', 'cc-pf-sw'), el('span', 'cc-pf-name', g.label), el('b', null, intF(g.list.length)), el('small', null, pctF(g.list.length)), el('span', 'cc-pf-chev', '›'));
        const bar = el('div', 'cc-pf-bar'); const fill = el('i'); fill.style.width = (total ? (g.list.length / total) * 100 : 0) + '%'; bar.append(fill);
        r.append(top, bar);
        press(r, () => (pfPick === g.key ? (pfPick = null, drawPf(), drill.dataset.from === 'pf' && (drill.hidden = true)) : pfOpen(g, g.list, total)));
        r.setAttribute('aria-label', `${g.label}: ${intF(g.list.length)} contacts, ${pctF(g.list.length)}. Open the list.`);
        r.setAttribute('aria-pressed', String(pfPick === g.key));
        box.append(r);
      });
      return box;
    };
    pfBody.replaceChildren(donut, rowsFor('funnel', 'Partner Funnel', 'Light to dark green'), rowsFor('out', 'Inactive & Restricted', null));
    const p99 = groups.find((g) => g.key === '99');
    pfNote.textContent = `${intF(total)} contacts carry the “May 2026 - 100 B2B” tag. Each sits in exactly one group by its current Zoho Priority, so the groups add up to the total.${p99 && !p99.list.length ? ' No contact is at Priority 99 yet: set it on signed partners in Zoho and they move here at the next refresh.' : ''} Other campaign figures on this tab leave Priority 9 and 11 out.`;
  };

  /* The freshness line and the Reload button sit outside the tab, so they follow every data event; the tab itself is
     drawn only while it is open (the data layer runs a listener registered for a tab when that tab is shown). */
  dash.onData(() => {
    try { drawFresh(); } catch (e) { /* freshness must never stop the page */ }
    try { drawReload(); } catch (e) { /* nor the reload button */ }
  });
  dash.onData(draw, 'today');
})();
