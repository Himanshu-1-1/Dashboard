/* Priority 3 inactive check (Mack, Dec 2, 2026, Sri Harish MSA call, 21:23–24:52 and 27:54). Shruti clears
   unresponsive Priority 3 prospects to Priority 9 by hand; Mack: "Better than you change it for her, build her a
   quality check." So this lists them and changes nothing.

   Who: B2B prospects at Priority 3 whose LI Connect is Requested — p3_state, the Pursued / pending card's people.

   How old a request is (Hemang, Dec 3, 2026, replacing the same day's first rule): the day it was SENT, never Zoho's
   last-updated date. The first build read Modified_Time and showed 0, while 98 of the 246 had been waiting on
   LinkedIn 60 to 220 days: a bulk edit on Oct 21, the Nov 9 and Nov 19 rounds and the Dec 1 changes had reset it on
   every record. Sources, best first:
   - li_invites (sealed, invites.sealed.json on the orphan invites-snapshot branch; built by the LinkedIn refresh,
     scripts/li_refresh_rules.mjs): every request in Mack's and Shruti's LinkedIn exports matched to a Zoho contact by
     profile, with the day it was sent, as `pending` or, when that account was already connected with them, `accepted`
     with the day; plus one `export` row per account with the day it was taken.
   - Zoho's own tracking (calcs li_events and p3_base from p3_log): the day the contact last moved to Requested, or,
     when they were already Requested when tracking began (Oct 28, 2026), that day as a lower bound.
   Listed: requests still pending on LinkedIn for INACTIVE_DAYS = 45 or more, and requests Zoho still calls Requested
   that are on neither export's pending list although they predate both exports — withdrawn, expired or declined, so
   the Zoho value is stale whatever its age. Someone who accepted while Zoho still says Requested comes first: they
   are to be marked Connected, never Priority 9. A request made after the exports can't be checked yet and is counted,
   not listed.

   What LinkedIn says is only as new as the export (Hemang, Dec 28, 2026, pointing at the two dates: "Is this
   correct?"). The card said "Still pending on LinkedIn" a week after anybody had looked, and all 40 people listed had
   passed 45 days since. So every status names the day it was seen, and the first lines say how long ago that was.

   It follows the Priority 3 panel's CRM Owner tab (window.CC_P3_OWNER and the cc-p3-owner event from b2b-today.js).
   Public site only: loaded after b2b-today.js and qa.js, which define p3_state, li_events, p3_base and
   qa_contact_rows. Read-only. */
(() => {
  const INACTIVE_DAYS = 45;
  const NO_OWNER = 'Not assigned';
  const CT = 'America/Chicago';
  const str = (v) => (v == null ? '' : String(v));
  const ctDay = (t) => (t && Number.isFinite(Date.parse(t)) ? new Date(t).toLocaleDateString('en-CA', { timeZone: CT }) : null);
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const dayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  /* the year only when it is not this one: "Dec 21" in a table that already says when it was read */
  const dayShort = (s, today) => (str(s).slice(0, 4) === str(today).slice(0, 4) ? dayF(s).replace(/, \d{4}$/, '') : dayF(s));
  const intF = (n) => Number(n).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;
  const agoF = (n) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${intF(n)} days ago`);
  const nameOf = (w) => { const s = str(w).trim(); return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : ''; };
  const both = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

  /* people: p3_state rows; contacts: qa_contact_rows; invites: li_invites; events and base: Zoho's own tracking.
     Every person at Priority 3 and Requested gets one status; `due` is what the card lists, first things first. */
  function check({ people, contacts = [], invites = [], events = [], base = [], owner = 'All', today }) {
    const byId = new Map(contacts.map((r) => [str(r.id), r]));
    const exportsAsOf = new Map(); const pend = new Map(); const yes = new Map();
    const put = (map, r, x) => { const id = str(r.contact_id); if (!map.has(id)) map.set(id, []); map.get(id).push(x); };
    invites.forEach((r) => {
      const who = nameOf(r.who);
      if (r.kind === 'export' && who && r.as_of) exportsAsOf.set(who, str(r.as_of).slice(0, 10));
      else if (r.kind === 'pending' && r.contact_id && r.sent) put(pend, r, { who, sent: str(r.sent).slice(0, 10) });
      else if (r.kind === 'accepted' && r.contact_id && r.on) put(yes, r, { who, sent: str(r.sent).slice(0, 10), on: str(r.on).slice(0, 10) });
    });
    const seen = [...exportsAsOf.values()].sort(); const oldest = seen[0] || null;
    const seenBy = (who) => exportsAsOf.get(who) || oldest;

    /* Zoho's own record of when the contact moved to Requested: the latest such change, else the baseline. */
    const zSince = new Map();
    events.forEach((e) => {
      if (e.to !== 'Requested' || !e.at) return;
      const id = str(e.contact_id); const d = ctDay(e.at);
      if (d && (!zSince.has(id) || d > zSince.get(id).day)) zSince.set(id, { day: d, lower: false });
    });
    base.forEach((b) => { const id = str(b.contact_id); if (b.li === 'Requested' && b.at && !zSince.has(id)) zSince.set(id, { day: ctDay(b.at), lower: true }); });

    const all = people.filter((p) => p.priority === '3' && p.li === 'Requested').map((p) => {
      const id = str(p.id); const c = byId.get(id) || {}; const z = zSince.get(id) || null;
      const ok = (yes.get(id) || []).slice().sort((a, b) => b.on.localeCompare(a.on))[0];
      const ps = (pend.get(id) || []).slice().sort((a, b) => a.sent.localeCompare(b.sent));
      const inZoho = z && z.day ? (z.lower ? 'Requested in Zoho before tracking began' : 'Requested in Zoho') : null;
      const r = { id, name: p.name || c.name || 'Contact ' + id, account: p.account || c.account || null, account_id: p.account_id || c.account_id || null,
        assigned: c.assigned || null, linkedin: str(c.linkedin) || null, dnc: Boolean(c.dnc), status: 'unknown', since: null, sinceNote: null, checked: null, on: null, lower: false };
      if (ok) Object.assign(r, { status: 'accepted', since: ok.sent, on: ok.on, checked: seenBy(ok.who), sinceNote: `Sent on ${ok.who}’s LinkedIn` });
      else if (ps.length) {
        const whos = [...new Set(ps.map((x) => x.who))];
        Object.assign(r, { status: 'pending', since: ps[0].sent, checked: whos.map(seenBy).filter(Boolean).sort()[0] || null, sinceNote: `Sent on ${both(whos.map((w) => `${w}’s LinkedIn`))}` });
      } else if (z && z.day) {
        const status = !oldest ? 'zoho' : z.day <= oldest ? 'gone' : 'newer';
        Object.assign(r, { status, since: z.day, sinceNote: inZoho, lower: z.lower, checked: status === 'gone' ? oldest : null });
      }
      r.days = r.since ? daysBetween(r.since, today) : null;
      return r;
    }).filter((r) => owner === 'All' || (r.assigned || NO_OWNER) === owner);

    const listed = (r) => r.status === 'accepted' || r.status === 'gone' || ((r.status === 'pending' || r.status === 'zoho') && r.days >= INACTIVE_DAYS);
    const due = all.filter(listed).sort((a, b) => (b.status === 'accepted') - (a.status === 'accepted') || b.days - a.days || a.name.localeCompare(b.name));
    const young = all.filter((r) => (r.status === 'pending' || r.status === 'zoho') && r.days < INACTIVE_DAYS);
    const first = young.map((r) => r.since).sort()[0] || null;
    const n = (st, from = all) => from.filter((r) => r.status === st).length;
    return { owner, today, all, due, young, exportsAsOf, checked: oldest, next: first ? { on: addDays(first, INACTIVE_DAYS), n: young.filter((r) => r.since === first).length } : null,
      accepted: n('accepted', due), gone: n('gone', due), newer: n('newer'), unknown: n('unknown') };
  }

  /* What LinkedIn said, and on which day: never "still", which would be a claim about today. */
  function statusOf(r, today) {
    const on = r.checked ? ` on ${dayShort(r.checked, today)}` : '';
    if (r.status === 'accepted') return `Accepted on ${dayShort(r.on, today)}`;
    if (r.status === 'pending') return `Pending${on}`;
    if (r.status === 'gone') return `No longer pending${on}`;
    return 'Requested in Zoho';
  }
  /* "LinkedIn was last checked on Dec 21, 2026, 7 days ago", or each account on its own day */
  function checkedLine(d) {
    const days = [...d.exportsAsOf.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (!days.length) return null;
    const say = (day) => `${dayF(day)}, ${agoF(daysBetween(day, d.today))}`;
    if (new Set(days.map((x) => x[1])).size === 1) return `LinkedIn was last checked on ${say(days[0][1])}`;
    return `LinkedIn was last checked on ${both(days.map(([w, day]) => `${say(day)}, for ${w}`))}`;
  }
  function introOf(d) {
    const line = checkedLine(d);
    if (!line) return `Connection requests to Priority 3 prospects, sent ${INACTIVE_DAYS} days ago or more by Zoho’s own record, oldest first. Whether they were answered isn’t in this build, so open each profile first.`;
    return `Connection requests to Priority 3 prospects with no answer for ${INACTIVE_DAYS} days or more, oldest first. ${line}. Someone who accepted since then is still listed, so open the profile before you set Priority 9.`;
  }
  /* why a row is there, for the button that offers the fix (zoho-change.js) */
  const whyOf = (r, today) => (r.status === 'accepted' ? `Accepted the LinkedIn request on ${dayF(r.on)}` : `LinkedIn request sent ${dayF(r.since)}. ${statusOf(r, today)}`);
  const CC_P3PEND = { INACTIVE_DAYS, check, statusOf, checkedLine, introOf, whyOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = CC_P3PEND;
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.CC_P3CHECK) return;
  window.CC_P3CHECK = true;

  /* ---------- drawing ---------- */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => (window.dash && window.dash.data(id)) || { status: 'loading' };
  const ok = (id) => dataOf(id).status === 'ok';
  const rowsOf = (id) => (ok(id) ? dataOf(id).data || [] : []);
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
    return check({ people: rowsOf('p3_state'), contacts: rowsOf('qa_contact_rows'), invites: rowsOf('li_invites'), events: rowsOf('li_events'), base: rowsOf('p3_base'),
      owner: window.CC_P3_OWNER || 'All', today: new Date().toLocaleDateString('en-CA', { timeZone: CT }) });
  };

  const table = (list, today) => {
    const tbl = el('table', 'cc-tbl cc-p3c-tbl');
    const thead = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Status', 'Request since', 'Days', 'CRM Owner'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    thead.append(hr); tbl.append(thead);
    const tb = el('tbody');
    list.forEach((r) => {
      const tr = el('tr'); tr.dataset.zwhy = whyOf(r, today); if (r.status === 'accepted') tr.dataset.zli = 'Connected';
      const n = el('td'); n.append(zlink('Contacts', r.id, r.name));
      if (r.dnc) n.append(' ', el('span', 'cc-p3c-flag', 'Do Not Contact'));
      const a = el('td'); if (r.account_id) a.append(zlink('Accounts', r.account_id, r.account)); else a.textContent = r.account || 'No company';
      const st = el('td'); st.append(el('span', r.status === 'gone' ? 'cc-p3c-gone' : r.status === 'accepted' ? 'cc-p3c-yes' : null, statusOf(r, today)));
      const since = el('td');
      since.append(document.createTextNode((r.lower ? 'Before ' : '') + dayF(r.since)));
      if (r.sinceNote) since.append(el('span', 'cc-p3c-src', r.sinceNote));
      tr.append(n, a, st, since, el('td', null, intF(r.days) + (r.lower ? '+' : '')), el('td', null, r.assigned || NO_OWNER));
      tb.append(tr);
    });
    tbl.append(tb);
    return tbl;
  };

  const nextOn = (x) => (x.n === 1 ? `the next one crosses the line on ${dayF(x.on)}` : `the next ${intF(x.n)} cross the line on ${dayF(x.on)}`);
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

    const parts = [el('p', 'cc-b2-insight', introOf(d))];
    if (d.due.length) parts.push(table(d.due, d.today));
    else parts.push(el('p', 'cc-p3c-empty', `None: no request has been pending ${INACTIVE_DAYS} days or more.${d.next ? ' ' + nextOn(d.next).replace(/^t/, 'T') + '.' : ''}`));
    const notes = [];
    if (d.accepted) notes.push(`${plural(d.accepted, 'person', 'people')} accepted and Zoho still says Requested: set LI Connect to Connected, then write to them.`);
    if (d.gone) notes.push(`${plural(d.gone, 'request is', 'requests are')} on neither account any more although Zoho still says Requested (withdrawn, expired or declined), so ${d.gone === 1 ? 'it is' : 'they are'} listed whatever ${d.gone === 1 ? 'its' : 'their'} age.`);
    if (d.young.length && d.due.length) notes.push(`${plural(d.young.length, 'more request is', 'more requests are')} under ${INACTIVE_DAYS} days${d.next ? '; ' + nextOn(d.next) : ''}.`);
    if (d.newer) notes.push(`${plural(d.newer, 'contact was', 'contacts were')} set to Requested after that, so ${d.newer === 1 ? 'it' : 'they'} can be checked only from the next LinkedIn export.`);
    if (d.unknown) notes.push(`${plural(d.unknown, 'contact has', 'contacts have')} no request date anywhere and ${d.unknown === 1 ? 'is' : 'are'} left out.`);
    if (d.due.some((r) => r.lower)) notes.push('“Before” marks a request Zoho already showed as Requested when tracking began on Oct 28, 2026, so its real age is at least the days shown.');
    const noLi = d.due.filter((r) => !/linkedin\.com\/in\//i.test(r.linkedin || '')).length;
    if (noLi) notes.push(`${plural(noLi, 'row has', 'rows have')} no LinkedIn profile in Zoho, so ${noLi === 1 ? 'it has' : 'they have'} to be checked from the record.`);
    if (notes.length) parts.push(el('p', 'cc-b2-insight cc-p3c-note', notes.join(' ')));
    body.replaceChildren(...parts);
  };

  const start = () => {
    if (!window.dash || !mount()) return false;
    render();
    window.dash.onData(render, 'today');
    document.addEventListener('cc-p3-owner', () => render());
    return true;
  };
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (start() || tries > 120) clearInterval(t); }, 500);
  }
})();
