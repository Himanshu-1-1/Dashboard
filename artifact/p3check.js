/* Priority 3 inactive check (Mack, Dec 2, 2026, Sri Harish MSA call, 21:23–24:52 and 27:54; rules set by Hemang,
   Dec 3, 2026). Shruti clears unresponsive Priority 3 prospects to Priority 9 by hand: she reads each contact's last
   update in Zoho, then opens LinkedIn to see whether the request is still pending. Mack: "Better than you change it
   for her, build her a quality check." So this lists them and changes nothing.

   The rules, each Hemang's answer on Dec 3, 2026:
   - Who: B2B prospects at Priority 3 whose LI Connect is Requested — the pending requests she is clearing. The set is
     p3_state, the same people as the panel's Pursued / pending card, so the two counts always agree.
   - Inactive: Zoho's Modified_Time (last updated) at least INACTIVE_DAYS = 45 Central-time days ago. Recommended
     instead was our own last contact; last-updated was chosen. Its known cost is said on the card: any field edit
     resets it, and a bulk edit moves a whole batch at once, so the list can fill in a single day.
   - Order: most inactive first. Each row carries a LinkedIn link so she can check the request without going through
     Zoho first, and the name opens the Zoho record, where she moves them to Priority 9.

   It follows the Priority 3 panel's CRM Owner tab (window.CC_P3_OWNER and the cc-p3-owner event from b2b-today.js).
   Public site only: loaded after b2b-today.js and qa.js, which define p3_state and qa_contact_rows. Read-only. */
(() => {
  if (window.CC_P3CHECK) return;
  window.CC_P3CHECK = true;

  const INACTIVE_DAYS = 45;
  const BULK_MIN = 10;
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

  const build = () => {
    if (!ok('p3_state') || !ok('qa_contact_rows')) return null;
    const contacts = new Map(rowsOf('qa_contact_rows').map((r) => [String(r.id), r]));
    const owner = window.CC_P3_OWNER || 'All';
    const today = todayCT();
    const pending = rowsOf('p3_state')
      .filter((p) => p.priority === '3' && p.li === 'Requested')
      .map((p) => {
        const c = contacts.get(String(p.id)) || {};
        const mod = c.modified || null;
        const day = ctDay(mod);
        return {
          id: String(p.id), name: p.name || c.name || 'Contact ' + p.id,
          account: p.account || c.account || null, account_id: p.account_id || c.account_id || null,
          assigned: c.assigned || null, linkedin: liUrl(c.linkedin), mod, day,
          idle: day ? daysBetween(day, today) : null, dnc: Boolean(c.dnc),
        };
      })
      .filter((r) => owner === 'All' || (r.assigned || NO_OWNER) === owner);
    const due = pending.filter((r) => r.idle != null && r.idle >= INACTIVE_DAYS)
      .sort((a, b) => b.idle - a.idle || a.name.localeCompare(b.name));
    const later = pending.filter((r) => r.idle != null && r.idle < INACTIVE_DAYS);
    const undated = pending.filter((r) => r.idle == null);
    /* The next day the list grows, and by how many: the oldest last-update still under the line. */
    let next = null;
    if (later.length) {
      const oldest = later.reduce((m, r) => (r.day < m ? r.day : m), later[0].day);
      next = { on: addDays(oldest, INACTIVE_DAYS), n: later.filter((r) => r.day === oldest).length };
    }
    /* Many records sharing one last-updated timestamp to the second is a bulk edit, not activity. */
    const stamps = new Map();
    pending.forEach((r) => { if (r.mod) stamps.set(r.mod, (stamps.get(r.mod) || 0) + 1); });
    const bulk = [...stamps.entries()].filter(([, n]) => n >= BULK_MIN).sort((a, b) => b[1] - a[1]);
    return { owner, pending, due, later, undated, next, bulk, contactsLoaded: contacts.size > 0 };
  };

  const table = (list) => {
    const tbl = el('table', 'cc-tbl cc-p3c-tbl');
    const thead = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Last updated in Zoho', 'Days since', 'LinkedIn', 'CRM Owner'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    thead.append(hr); tbl.append(thead);
    const tb = el('tbody');
    list.forEach((r) => {
      const tr = el('tr');
      const n = el('td'); n.append(zlink('Contacts', r.id, r.name));
      if (r.dnc) n.append(' ', el('span', 'cc-p3c-flag', 'Do Not Contact'));
      const a = el('td'); if (r.account_id) a.append(zlink('Accounts', r.account_id, r.account)); else a.textContent = r.account || 'No company';
      const li = el('td');
      if (r.linkedin) { const l = el('a', 'cc-zlink', 'Open profile'); l.href = r.linkedin; l.target = '_blank'; l.rel = 'noopener'; l.title = 'Check the request on LinkedIn'; li.append(l); }
      else li.append(el('span', 'cc-p3c-missing', 'Not in Zoho'));
      tr.append(n, a, el('td', null, dayF(r.day)), el('td', null, intF(r.idle)), li, el('td', null, r.assigned || NO_OWNER));
      tb.append(tr);
    });
    tbl.append(tb);
    return tbl;
  };

  const render = () => {
    if (!mount()) return;
    const d = build();
    btn.replaceChildren();
    btn.append(el('span', 'cc-p3c-chev'));
    if (!d) {
      btn.append(el('span', 'cc-p3c-title', `Pending requests with no update in ${INACTIVE_DAYS}+ days`), el('span', 'cc-p3c-count', '…'));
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
    btn.append(el('span', 'cc-p3c-title', `Pending requests with no update in ${INACTIVE_DAYS}+ days${who}`), el('span', 'cc-p3c-count', intF(d.due.length)));
    root.classList.toggle('cc-p3c-has', d.due.length > 0);
    btn.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    if (!open) return;

    const parts = [];
    parts.push(el('p', 'cc-b2-insight', `Priority 3 prospects whose LinkedIn request is still Requested and whose Zoho record hasn’t been updated in ${INACTIVE_DAYS} days or more, most inactive first. Check each on LinkedIn; if the request is still unanswered, move them to Priority 9 in Zoho. Nothing here changes Zoho.`));
    if (d.due.length) parts.push(table(d.due));
    else {
      const tail = d.next ? ` ${nextOn(d.next).replace(/^t/, 'T')}.` : '';
      parts.push(el('p', 'cc-p3c-empty', `None yet: all ${plural(d.pending.length, 'pending request has', 'pending requests have')} been updated in Zoho within the last ${INACTIVE_DAYS} days.${tail}`));
    }
    const notes = [];
    if (d.due.length && d.next) notes.push(`${plural(d.later.length, 'more pending request is', 'more pending requests are')} under ${INACTIVE_DAYS} days; ${nextOn(d.next)}.`);
    if (d.bulk.length) {
      const [stamp, n] = d.bulk[0];
      notes.push(`${plural(n, 'record was', 'records were')} last updated together at ${new Date(stamp).toLocaleString('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} CT, which is a bulk edit rather than activity, so ${n === 1 ? 'it crosses' : 'they cross'} the line on the same day.`);
    }
    notes.push('“Last updated” is Zoho’s own date: any edit to a record resets it, including a Priority or owner change, so a record edited for another reason drops off this list for another 45 days.');
    if (d.undated.length) notes.push(`${plural(d.undated.length, 'record has', 'records have')} no last-updated date in this build and ${d.undated.length === 1 ? 'is' : 'are'} left out.`);
    const noLi = d.due.filter((r) => !r.linkedin).length;
    if (noLi) notes.push(`${plural(noLi, 'row has', 'rows have')} no LinkedIn profile in Zoho, so ${noLi === 1 ? 'it has' : 'they have'} to be checked from the record.`);
    parts.push(el('p', 'cc-b2-insight cc-p3c-note', notes.join(' ')));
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
