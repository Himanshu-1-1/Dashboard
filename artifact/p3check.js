/* Priority 3 inactive check (Mack, Dec 2, 2026, Sri Harish MSA call, 21:23–24:52 and 27:54). Shruti clears
   unresponsive Priority 3 prospects to Priority 9 by hand; Mack: "Better than you change it for her, build her a
   quality check." So this lists them and changes nothing.

   Who: B2B prospects at Priority 3 whose LI Connect is Requested — p3_state, the Pursued / pending card's people.

   How old a request is (Hemang, Dec 3, 2026, replacing the same day's first rule): the day it was SENT, never Zoho's
   last-updated date. The first build read Modified_Time and showed 0, while 98 of the 246 had been waiting on
   LinkedIn 60 to 220 days: a bulk edit on Oct 21, the Nov 9 and Nov 19 rounds and the Dec 1 changes had reset it on
   every record. Sources, best first:
   - li_invites (sealed, invites.sealed.json on the orphan invites-snapshot branch): every pending outgoing invitation
     in Mack's and Shruti's LinkedIn exports matched to a Zoho contact by profile, with the day it was sent, plus one
     `export` row per account with its as-of date. An invitation in the list is still pending on that account.
   - Zoho's own tracking (calcs li_events and p3_base from p3_log): the day the contact last moved to Requested, or,
     when they were already Requested when tracking began (Oct 28, 2026), that day as a lower bound.
   Listed: requests still pending on LinkedIn for INACTIVE_DAYS = 45 or more, and requests Zoho still calls Requested
   that are on neither export's pending list although they predate both exports — withdrawn, expired or declined, so
   the Zoho value is stale whatever its age. A request made after the exports can't be checked yet and is counted,
   not listed. The exports are hand-made downloads, so the card names their dates.

   It follows the Priority 3 panel's CRM Owner tab (window.CC_P3_OWNER and the cc-p3-owner event from b2b-today.js).
   Public site only: loaded after b2b-today.js and qa.js, which define p3_state, li_events, p3_base and
   qa_contact_rows. Read-only. */
(() => {
  if (window.CC_P3CHECK) return;
  window.CC_P3CHECK = true;

  const INACTIVE_DAYS = 45;
  const NO_OWNER = 'Not assigned';
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const CT = 'America/Chicago';
  const ctDay = (t) => (t && Number.isFinite(Date.parse(t)) ? new Date(t).toLocaleDateString('en-CA', { timeZone: CT }) : null);
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: CT });
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const dayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const intF = (n) => Number(n).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;
  const nextOn = (x) => (x.n === 1 ? `the next one crosses the line on ${dayF(x.on)}` : `the next ${intF(x.n)} cross the line on ${dayF(x.on)}`);

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => (window.dash && window.dash.data(id)) || { status: 'loading' };
  const ok = (id) => dataOf(id).status === 'ok';
  const rowsOf = (id) => (ok(id) ? dataOf(id).data || [] : []);

  const liUrl = (v) => {
    const s = String(v || '').trim();
    if (!/linkedin\.com\/in\//i.test(s)) return null;
    return /^https?:\/\//i.test(s) ? s : 'https://' + s.replace(/^\/+/, '');
  };
  const zlink = (module, id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };

  let open = false;
  let root = null;
  let btn = null;
  let body = null;

  const mount = () => {
    const panel = document.getElementById('b2-p3');
    if (!panel) return false;
    if (root && panel.contains(root)) return true;
    root = el('div', 'cc-p3c');
    root.id = 'b2-p3-inactive';
    btn = el('button', 'cc-p3c-head');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'b2-p3-inactive-body');
    btn.addEventListener('click', () => { open = !open; render(); });
    body = el('div', 'cc-p3c-body');
    body.id = 'b2-p3-inactive-body';
    body.hidden = true;
    root.append(btn, body);
    const note = panel.querySelector('.cc-p3-note');
    if (note) panel.insertBefore(root, note); else panel.append(root);
    return true;
  };

  const WHO_LABEL = { Mack: 'Mack’s LinkedIn', Shruti: 'Shruti’s LinkedIn' };

  const build = () => {
    if (!ok('p3_state') || !ok('qa_contact_rows')) return null;
    const contacts = new Map(rowsOf('qa_contact_rows').map((r) => [String(r.id), r]));
    const owner = window.CC_P3_OWNER || 'All';
    const today = todayCT();

    /* Pending invitations per contact, and each export's as-of day. */
    const inv = rowsOf('li_invites');
    const exportsAsOf = new Map();
    const pend = new Map();
    inv.forEach((r) => {
      if (r.kind === 'export' && r.who && r.as_of) exportsAsOf.set(r.who, String(r.as_of).slice(0, 10));
      else if (r.kind === 'pending' && r.contact_id && r.sent) {
        const id = String(r.contact_id);
        if (!pend.has(id)) pend.set(id, []);
        pend.get(id).push({ who: r.who, sent: String(r.sent).slice(0, 10) });
      }
    });
    const exportDays = [...exportsAsOf.values()];
    const oldestExport = exportDays.length ? exportDays.slice().sort()[0] : null;

    /* Zoho's own record of when the contact moved to Requested: the latest such change, else the baseline. */
    const zSince = new Map();
    rowsOf('li_events').forEach((e) => {
      if (e.to !== 'Requested' || !e.at) return;
      const id = String(e.contact_id); const d = ctDay(e.at);
      if (d && (!zSince.has(id) || d > zSince.get(id).day)) zSince.set(id, { day: d, lower: false });
    });
    rowsOf('p3_base').forEach((b) => {
      const id = String(b.contact_id);
      if (b.li === 'Requested' && b.at && !zSince.has(id)) zSince.set(id, { day: ctDay(b.at), lower: true });
    });

    const all = rowsOf('p3_state')
      .filter((p) => p.priority === '3' && p.li === 'Requested')
      .map((p) => {
        const id = String(p.id);
        const c = contacts.get(id) || {};
        const ps = (pend.get(id) || []).slice().sort((a, b) => a.sent.localeCompare(b.sent));
        const z = zSince.get(id) || null;
        let status; let since; let sinceNote;
        if (ps.length) {
          status = 'pending'; since = ps[0].sent;
          sinceNote = `Sent on ${[...new Set(ps.map((x) => WHO_LABEL[x.who] || x.who))].join(' and ')}`;
        } else if (exportDays.length && z && z.day && z.day <= oldestExport) {
          status = 'gone'; since = z.day;
          sinceNote = z.lower ? 'Requested in Zoho before tracking began' : 'Requested in Zoho';
        } else if (exportDays.length && z && z.day) {
          status = 'newer'; since = z.day; sinceNote = 'Requested in Zoho';
        } else if (!exportDays.length && z && z.day) {
          status = 'zoho'; since = z.day; sinceNote = z.lower ? 'Requested in Zoho before tracking began' : 'Requested in Zoho';
        } else { status = 'unknown'; since = null; sinceNote = null; }
        return {
          id, name: p.name || c.name || 'Contact ' + id,
          account: p.account || c.account || null, account_id: p.account_id || c.account_id || null,
          assigned: c.assigned || null, linkedin: liUrl(c.linkedin), dnc: Boolean(c.dnc),
          status, since, sinceNote, lower: Boolean(z && z.lower && status !== 'pending'),
          days: since ? daysBetween(since, today) : null,
        };
      })
      .filter((r) => owner === 'All' || (r.assigned || NO_OWNER) === owner);

    const listed = (r) => (r.status === 'pending' && r.days >= INACTIVE_DAYS) || r.status === 'gone' || (r.status === 'zoho' && r.days >= INACTIVE_DAYS);
    const due = all.filter(listed).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
    const young = all.filter((r) => (r.status === 'pending' || r.status === 'zoho') && r.days < INACTIVE_DAYS);
    let next = null;
    if (young.length) {
      const oldest = young.reduce((m, r) => (r.since < m ? r.since : m), young[0].since);
      next = { on: addDays(oldest, INACTIVE_DAYS), n: young.filter((r) => r.since === oldest).length };
    }
    return {
      owner, all, due, young, next, exportsAsOf, invLoaded: exportDays.length > 0,
      pendingOld: due.filter((r) => r.status === 'pending').length,
      gone: due.filter((r) => r.status === 'gone').length,
      newer: all.filter((r) => r.status === 'newer'),
      unknown: all.filter((r) => r.status === 'unknown'),
    };
  };

  const STATUS = { pending: 'Still pending on LinkedIn', gone: 'No longer pending on LinkedIn', zoho: 'Requested in Zoho' };

  const table = (list) => {
    const tbl = el('table', 'cc-tbl cc-p3c-tbl');
    const thead = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Status', 'Request since', 'Days', 'LinkedIn', 'CRM Owner'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    thead.append(hr); tbl.append(thead);
    const tb = el('tbody');
    list.forEach((r) => {
      const tr = el('tr');
      const n = el('td'); n.append(zlink('Contacts', r.id, r.name));
      if (r.dnc) n.append(' ', el('span', 'cc-p3c-flag', 'Do Not Contact'));
      const a = el('td'); if (r.account_id) a.append(zlink('Accounts', r.account_id, r.account)); else a.textContent = r.account || 'No company';
      const st = el('td'); st.append(el('span', r.status === 'gone' ? 'cc-p3c-gone' : null, STATUS[r.status] || r.status));
      const since = el('td');
      since.append(document.createTextNode((r.lower ? 'Before ' : '') + dayF(r.since)));
      if (r.sinceNote) since.append(el('span', 'cc-p3c-src', r.sinceNote));
      const li = el('td');
      if (r.linkedin) { const l = el('a', 'cc-zlink', 'Open profile'); l.href = r.linkedin; l.target = '_blank'; l.rel = 'noopener'; l.title = 'Check the request on LinkedIn'; li.append(l); }
      else li.append(el('span', 'cc-p3c-missing', 'Not in Zoho'));
      tr.append(n, a, st, since, el('td', null, intF(r.days) + (r.lower ? '+' : '')), li, el('td', null, r.assigned || NO_OWNER));
      tb.append(tr);
    });
    tbl.append(tb);
    return tbl;
  };

  const TITLE = `Requests pending ${INACTIVE_DAYS}+ days, or no longer pending`;

  const render = () => {
    if (!mount()) return;
    const d = build();
    btn.replaceChildren();
    btn.append(el('span', 'cc-p3c-chev'));
    if (!d) {
      btn.append(el('span', 'cc-p3c-title', TITLE), el('span', 'cc-p3c-count', '…'));
      btn.disabled = true;
      body.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      const failed = dataOf('p3_state').status === 'error' || dataOf('qa_contact_rows').status === 'error';
      root.title = failed ? 'The Zoho contacts didn’t load, so this check can’t be worked out.' : '';
      return;
    }
    btn.disabled = false;
    root.title = '';
    const who = d.owner === 'All' ? '' : ` (${d.owner === NO_OWNER ? 'no CRM Owner' : d.owner})`;
    btn.append(el('span', 'cc-p3c-title', TITLE + who), el('span', 'cc-p3c-count', intF(d.due.length)));
    root.classList.toggle('cc-p3c-has', d.due.length > 0);
    btn.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    if (!open) return;

    const parts = [];
    const exp = [...d.exportsAsOf.entries()].map(([w, a]) => `${w}’s of ${dayF(a)}`).join(' and ');
    parts.push(el('p', 'cc-b2-insight', d.invLoaded
      ? `Priority 3 prospects at Requested whose connection request has been pending on LinkedIn for ${INACTIVE_DAYS} days or more, or is no longer pending at all, oldest first. The day a request was sent comes from the LinkedIn exports (${exp}); Zoho’s last-updated date is not used, because any edit resets it. Check each on LinkedIn, then move them to Priority 9 in Zoho or send a new request. Nothing here changes Zoho.`
      : `The LinkedIn invitations aren’t in this build, so the day a request was sent comes from Zoho’s own record of when the contact moved to Requested (tracked since Oct 28, 2026), and whether it is still pending can’t be checked. Nothing here changes Zoho.`));
    if (d.due.length) parts.push(table(d.due));
    else parts.push(el('p', 'cc-p3c-empty', `None: no request has been pending ${INACTIVE_DAYS} days or more.${d.next ? ' ' + nextOn(d.next).replace(/^t/, 'T') + '.' : ''}`));
    const notes = [];
    if (d.due.length) {
      const bits = [];
      if (d.pendingOld) bits.push(`${plural(d.pendingOld, 'request has', 'requests have')} been pending on LinkedIn ${INACTIVE_DAYS}+ days`);
      if (d.gone) bits.push(`${plural(d.gone, 'is', 'are')} no longer pending on either LinkedIn account although Zoho still says Requested: withdrawn, expired or declined, so ${d.gone === 1 ? 'that one is' : 'those are'} listed whatever ${d.gone === 1 ? 'its' : 'their'} age`);
      if (bits.length) notes.push(bits.join('; ') + '.');
    }
    if (d.young.length && d.due.length) notes.push(`${plural(d.young.length, 'more request is', 'more requests are')} under ${INACTIVE_DAYS} days${d.next ? '; ' + nextOn(d.next) : ''}.`);
    if (d.newer.length) notes.push(`${plural(d.newer.length, 'contact was', 'contacts were')} set to Requested after the exports were downloaded, so ${d.newer.length === 1 ? 'it' : 'they'} can be checked only from the next export.`);
    if (d.unknown.length) notes.push(`${plural(d.unknown.length, 'contact has', 'contacts have')} no request date anywhere and ${d.unknown.length === 1 ? 'is' : 'are'} left out.`);
    if (d.due.some((r) => r.lower)) notes.push('“Before” marks a request Zoho already showed as Requested when tracking began on Oct 28, 2026, so its real age is at least the days shown.');
    const noLi = d.due.filter((r) => !r.linkedin).length;
    if (noLi) notes.push(`${plural(noLi, 'row has', 'rows have')} no LinkedIn profile in Zoho, so ${noLi === 1 ? 'it has' : 'they have'} to be checked from the record.`);
    if (notes.length) parts.push(el('p', 'cc-b2-insight cc-p3c-note', notes.join(' ')));
    body.replaceChildren(...parts);
  };

  const start = () => {
    if (!window.dash || !mount()) return false;
    render();
    window.dash.onData(render);
    document.addEventListener('cc-p3-owner', () => render());
    return true;
  };
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (start() || tries > 120) clearInterval(t); }, 500);
  }
})();
