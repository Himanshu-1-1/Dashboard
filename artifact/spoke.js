/* "Who we spoke with recently" (Mack, Nov 30, 2026 sales engine call; built to Hemang's spec the same day).

   Mack's ask, at 1:17 and again at 1:18 of that call: a section beside "Who to talk to next" with a date picker
   defaulting to yesterday and back navigation, so he can click back through days and see who we spoke with.
   "That's it. Simple." It exists to retire columns N, O and P of the 90-day daily tracking sheet, which Shruti
   fills in by hand — and which cannot be tallied reliably as it stands: of the 88 people named in it to Nov 30,
   37 are first names only, 17 are not in Zoho at all and 6 are spelled differently there than in the sheet.

   **It reads `contact_notes`, the Chief of Staff bot's own notes in Zoho** (Hemang, Nov 30, 2026), through the
   shared `notes-engine.js`. That was the second answer, and it is the better one. The first build read the
   Chief of Staff feed, because the dashboard's mail and LinkedIn datasets carry `last_in` / `last_out` and counts
   but no dated list of exchanges, so stepping back a few days on those shows an empty, wrong list. The notes have
   the same per-day dating and more besides — the narrative and the Next: clause — and, unlike the feed, they come
   through `fetch_zoho.py` on the hourly GitHub Actions build rather than from a script on a laptop that has to be
   awake. That removes the one real operational risk in the first design: a quiet day and an asleep laptop looked
   the same on screen.

   The feed is gone from this section entirely. With the rows grouped by who owes the next move, which the engine
   derives from the clause, and the scope widened past B2B (Hemang, Nov 30, 2026), the feed's only remaining
   contribution was source chips, which is not worth a 10 MB fetch or the laptop dependency. The cost is stated on
   the card: a conversation the bot did not write a note about does not appear here.

   Grouping is by who owes the next move, from `directionOf`, so this section and the Chief of Staff action items
   can never disagree about a note — they run the same function over the same rows. Priority comes from
   `priorityOf` and is shown as a word in a pill, never as colour alone.

   One deliberate difference from the Action items panel: `actionItems` drops a clause once a later note exists on
   that contact, because a newer conversation supersedes it as *work*. This is a record of what happened on a day,
   so every note stands on its own day and nothing is suppressed.

   Read-only. Nothing here is written to Zoho and nothing is sent. */
(() => {
  if (window.CC_SPOKE) return;

  const CT = 'America/Chicago';
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
  /* 10 a working day, straight off the TLS 90-day tracking sheet: its Goal column reads 10 on every dated row,
     and its own header totals 190 against 19 working days. The sheet counts what Shruti typed by hand and this
     counts what the bot recorded, so the line is a reference, not the same measure — the card says so. */
  const DAILY_TARGET = 10;
  /* How many periods of history the trend shows. Twelve weeks is a quarter; six months is the campaign and the
     two before it. */
  const SPAN = { week: 12, month: 6 };
  /* Shruti only (Hemang, Nov 30, 2026): the section replaces columns N, O and P of the 90-day daily tracking sheet,
     which is her log. A note counts as hers when the contact's CRM Owner (Zoho Assigned) is Shruti. That is who
     owns the relationship, not who typed the message, so a conversation Mack had with one of her contacts counts
     here and one she had with an unassigned contact does not; the card says so. */
  const OWNER = 'Shruti';
  const isOwner = (n) => Boolean(n.z && n.z.assigned) && String(n.z.assigned).trim().split(/\s+/)[0].toLowerCase() === OWNER.toLowerCase();
  /* The count is people spoken with, once per person per day (Hemang, Nov 30, 2026: "every person with a note that
     day"). Two notes about one person on one day are one conversation for the tally, as they are in the sheet. */
  const personKey = (n) => (n.contactId ? 'id:' + n.contactId : 'name:' + String(n.name).toLowerCase());
  const byDay = (rows) => {
    const m = new Map();
    rows.forEach((n) => {
      if (!m.has(n.on)) m.set(n.on, new Map());
      const d = m.get(n.on);
      const k = personKey(n);
      if (!d.has(k)) d.set(k, n);
    });
    return m;
  };
  const spokeIn = (days, from, to) => {
    let c = 0;
    days.forEach((people, d) => { if (d >= from && d <= to) c += people.size; });
    return c;
  };
  const EMAILISH = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  /* The bot's own notes carry a handful of email addresses and the odd phone number in their text: measured
     Nov 30, 2026, 10 of 359 titles and 6 bodies. The whole reason `contact_notes` is filtered to
     `Conversation note:%` in the COQL is to keep contact details out of the published bundle, so the page does
     not print one even though the bundle is behind the passcode. This is a guard at the render layer, not a fix;
     the fix belongs in the bot, which should not write them into a note in the first place.
     The phone pattern requires separators on purpose: a bare run of digits would also match a 19-digit Zoho
     record id, which is exactly the false positive the LinkedIn PII scan hits. */
  const ADDRESS_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g;
  const scrub = (t) => String(t || '').replace(ADDRESS_RE, '[email address]').replace(PHONE_RE, '[phone number]');
  const PRI_LABEL = { urgent: 'Urgent', soon: 'Soon', backlog: 'Backlog', watch: 'Watching' };
  /* The narrative is the point of this section, but a 60-word paragraph in a table cell makes the rows unscannable,
     so it is clamped in CSS and opened in place. */
  const STORY_OPEN = new Set();

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const stampFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const stampF = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? null : stampFmt.format(d) + ' CT'; };

  /* Plain days are read at midday UTC throughout: new Date('2026-11-18') is UTC midnight and renders as Nov 17 in
     Chicago, and midday also keeps day arithmetic from tripping over a daylight-saving change. */
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const dowMon = (s) => (new Date(dayMs(s)).getUTCDay() + 6) % 7;
  const weekStart = (s) => addDays(s, -dowMon(s));
  const monthStart = (s) => s.slice(0, 7) + '-01';
  const monthEnd = (s) => { const [y, m] = s.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
  const todayCT = () => dayFmt.format(new Date());
  /* Today is never shown (Hemang, Nov 30, 2026). The bot writes a conversation up after the fact — measured that
     day, the newest note described Nov 23 while notes were still being filed on Nov 28 — so today is always
     incomplete and a zero on it would read as a quiet day rather than as a note not yet written. Everything
     stops at yesterday. */
  /* One exception (Hemang, Nov 30, 2026: "include 30/11/26 data also as it is updated"): Shruti fills the 90-day
     sheet the same day, so when the sheet already has entries for today, today is shown — its notes side reads as
     not written up yet, which is true. `sheetToday` is set from the data on every render. */
  let sheetToday = false;
  const lastDay = () => (sheetToday ? todayCT() : addDays(todayCT(), -1));
  /* The days the 90-day sheet tracks (Hemang, Nov 30, 2026: "remove the weekends … I want those dates only"). Its
     DAILY TRACKING tab has 61 dated rows, Nov 2, 2026 to Jan 29, 2027: every weekday except the four it skips
     below. Weekends are not tracked there, so a weekend conversation is not counted here either — the log, the
     totals and the chart all describe the same days the sheet does. Before Nov 2 the sheet did not exist, so
     earlier history falls back to plain weekdays. */
  const SHEET_OFF = new Set(['2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18']);
  const isSheetDay = (d) => Boolean(d) && dowMon(d) < 5 && !SHEET_OFF.has(d);
  const sheetDayAtOrBefore = (d) => { let x = d; while (!isSheetDay(x)) x = addDays(x, -1); return x; };
  const sheetDayStep = (d, n) => { let x = d; const s = n < 0 ? -1 : 1; for (let k = 0; k < Math.abs(n); k += 1) { x = addDays(x, s); while (!isSheetDay(x)) x = addDays(x, s); } return x; };
  const lastSheetDay = () => sheetDayAtOrBefore(lastDay());

  const wdF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const mdF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const myF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const dayLabel = (s) => wdF.format(new Date(dayMs(s)));
  const shortDay = (s) => mdF.format(new Date(dayMs(s)));

  const periodOf = (grain, anchor) => {
    if (grain === 'week') { const f = weekStart(anchor); return { from: f, to: addDays(f, 6) }; }
    if (grain === 'month') return { from: monthStart(anchor), to: monthEnd(anchor) };
    return { from: anchor, to: anchor };
  };
  const shift = (grain, anchor, n) => {
    if (grain === 'day') return sheetDayStep(anchor, n);
    if (grain === 'week') return addDays(anchor, 7 * n);
    const [y, m] = anchor.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
  };
  const periodLabel = (grain, anchor) => {
    const today = todayCT();
    if (grain === 'day') {
      if (anchor === today) return 'Today, ' + dayLabel(anchor);
      if (anchor === addDays(today, -1)) return 'Yesterday, ' + dayLabel(anchor);
      return dayLabel(anchor) + (anchor.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + anchor.slice(0, 4));
    }
    const p = periodOf(grain, anchor);
    if (grain === 'week') {
      const now = weekStart(today);
      const tag = p.from === now ? ' (this week)' : p.from === addDays(now, -7) ? ' (last week)' : '';
      return shortDay(p.from) + ' – ' + shortDay(p.to) + tag;
    }
    return myF.format(new Date(dayMs(p.from)));
  };

  /* Yesterday by default, which is what Mack asked for: he opens this in the morning to see what moved the day
     before, and today reads near zero at 8am. */
  const st = { grain: 'day', anchor: lastSheetDay(), list: false, moved: false };

  /* ---------- data ---------- */
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };
  /* Column P of the 90-day sheet's DAILY TRACKING tab, "Follow up B2B" (Hemang, Nov 30, 2026: "count them as it is
     separated by comma in a cell"). Dataset `sheet_followups`, one row per dated sheet row: `date` (YYYY-MM-DD) and
     `text`, the cell as typed. Counted here the way the sheet's own Follow up column (O) counts it: split on
     commas, trim, drop empty pieces and a bare "None". Measured Nov 30, 2026, that rule reproduces column O on
     every one of the 20 filled days, 99 in all. An entry is counted as written, so a task such as "crm work"
     counts as one, the same as it does in the sheet. Absent from a build, the section behaves as before. */
  const sheetItems = (t) => String(t || '').split(',').map((x) => x.trim()).filter((x) => x && x.toLowerCase() !== 'none');
  const sheetOf = () => {
    const rows = dataOf('sheet_followups');
    if (!rows || !rows.length) return null;
    const m = new Map();
    rows.forEach((r) => {
      const d = String(r.date || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      m.set(d, Array.isArray(r.entries) ? r.entries.map((x) => String(x).trim()).filter(Boolean) : sheetItems(r.text));
    });
    return m.size ? m : null;
  };
  const sheetIn = (sheet, from, to) => {
    let c = 0;
    if (sheet) sheet.forEach((e, d) => { if (d >= from && d <= to && isSheetDay(d)) c += e.length; });
    return c;
  };
  const cache = { key: null, notes: null };

  const build = () => {
    const eng = window.CC_NOTES;
    const raw = dataOf('contact_notes');
    const people = dataOf('qa_contact_rows');
    if (!eng || !raw || !people) return null;
    const key = raw.length + '|' + people.length;
    if (cache.key !== key) {
      const by = new Map(people.map((r) => [String(r.id), r]));
      const today = todayCT();
      cache.key = key;
      cache.notes = raw.filter((r) => eng.isBotNote(r)).map((r) => {
        const n = eng.parseNote(r);
        const z = by.get(String(n.contactId)) || null;
        const p = n.next ? eng.priorityOf(n, today) : null;
        return {
          ...n,
          z,
          /* The bot titles a handful of notes with the person's email address where it had no name for them. The
             whole point of filtering this dataset to `Conversation note:%` in the COQL is to keep raw addresses
             out of the published bundle, so one is never printed on screen: the local part stands in for the name
             and the row says the record is not a Zoho contact. */
          name: (z && z.name) || (EMAILISH.test(n.person || '') ? String(n.person).split('@')[0].replace(/[._]+/g, ' ') : n.person) || 'Someone',
          owner: (z && z.assigned) || 'Not assigned',
          priority: p ? p.priority : null,
          reasons: p ? p.reasons : [],
          /* 'ours' and 'theirs' come from the clause; a note with no Next: clause has neither. */
          side: n.direction === 'ours' ? 'ours' : n.direction === 'theirs' ? 'theirs' : 'none',
        };
      }).filter((n) => n.on);
    }
    return cache.notes;
  };

  /* ---------- skeleton ---------- */
  const card = el('section', 'cc-card cc-spk');
  card.id = 'b2-spk';
  card.setAttribute('aria-labelledby', 'b2-spk-title');
  const head = el('div', 'cc-spk-head');
  const title = el('h2', null, 'Who we spoke with recently');
  title.id = 'b2-spk-title';
  head.append(title, el('p', 'cc-b2-insight', 'Shruti’s follow-up log, filled from the Chief of Staff bot’s conversation notes in Zoho instead of by hand: who her contacts spoke with each day, against the goal of ' + DAILY_TARGET + ' on each day the sheet tracks (weekdays, less its four holidays). Pick a day, week or month and step back through them.'));
  const bar = el('div', 'cc-spk-bar');
  const owners = el('div', 'cc-pm-owners');
  const stats = el('div', 'cc-spk-stats');
  const body = el('div', 'cc-spk-body');
  body.setAttribute('aria-live', 'polite');
  const foot = el('p', 'cc-b2-insight cc-spk-foot');
  card.append(head, bar, owners, stats, body, foot);

  /* ---------- the period control ---------- */
  /* Built to the Outlook Arrange control Hemang sent: a glyph over a word, the chosen one boxed. Day, Week and
     Month only — Outlook's Work week earns a fourth segment there because a calendar grid changes shape, and here
     it would only drop two columns from a list. */
  const GLYPH = {
    day: '<rect x="2.5" y="3.5" width="13" height="11" rx="1.5"/><path d="M2.5 7h13"/>',
    week: '<rect x="2.5" y="3.5" width="13" height="11" rx="1.5"/><path d="M7 3.5v11M11 3.5v11"/>',
    month: '<rect x="2.5" y="3.5" width="13" height="11" rx="1.5"/><path d="M2.5 7h13"/><circle cx="6" cy="9.8" r=".9"/><circle cx="9" cy="9.8" r=".9"/><circle cx="12" cy="9.8" r=".9"/><circle cx="6" cy="12.3" r=".9"/><circle cx="9" cy="12.3" r=".9"/><circle cx="12" cy="12.3" r=".9"/>',
  };
  const glyph = (k) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 18 18');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    s.innerHTML = GLYPH[k];
    return s;
  };
  const drawBar = () => {
    bar.replaceChildren();
    const today = todayCT();
    const back = btn('cc-spk-step', '', () => { st.anchor = shift(st.grain, st.anchor, -1); st.moved = true; render(); });
    back.append(el('span', 'cc-spk-arrow', '‹'));
    back.title = 'Back one ' + st.grain;
    back.setAttribute('aria-label', 'Back one ' + st.grain);

    const group = el('div', 'cc-spk-grain');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Arrange by');
    GRAINS.forEach(([k, label]) => {
      const b = btn('cc-spk-gbtn', '', () => { if (st.grain !== k) { st.grain = k; render(); } });
      b.append(glyph(k), el('span', 'cc-spk-glabel', label));
      b.setAttribute('aria-pressed', String(st.grain === k));
      b.title = 'Arrange by ' + label.toLowerCase();
      group.append(b);
    });

    /* Forward stops at the period holding yesterday, since today is never shown. */
    const next = shift(st.grain, st.anchor, 1);
    const fwd = btn('cc-spk-step', '', () => { st.anchor = next; st.moved = true; render(); });
    fwd.append(el('span', 'cc-spk-arrow', '›'));
    fwd.title = 'Forward one ' + st.grain;
    fwd.setAttribute('aria-label', 'Forward one ' + st.grain);
    fwd.disabled = periodOf(st.grain, next).from > lastDay();

    const now = el('p', 'cc-spk-period', periodLabel(st.grain, st.anchor));
    const home = st.grain === 'day' ? lastSheetDay() : lastDay();
    const reset = btn('cc-go cc-spk-reset', st.grain === 'day' ? (home === todayCT() ? 'Today' : home === addDays(todayCT(), -1) ? 'Yesterday' : 'Latest day') : st.grain === 'week' ? 'Latest week' : 'Latest month', () => { st.anchor = home; st.moved = false; render(); });
    reset.disabled = periodOf(st.grain, st.anchor).from === periodOf(st.grain, home).from;

    bar.append(back, group, fwd, now, reset);
  };

  /* ---------- pieces ---------- */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const zLink = (text, mod, id) => {
    if (!id) return document.createTextNode(text || '—');
    const a = el('a', 'cc-spk-link', text || '—');
    a.href = ZOHO + mod + '/' + id;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };
  const personCell = (n) => {
    const td = el('td');
    /* The brief is the fuller answer to "who is this", so the name opens it where search.js is in the build. */
    if (typeof window.CC_BRIEF === 'function' && n.z) {
      const b = btn('cc-spk-name', n.name, () => window.CC_BRIEF(n.contactId));
      b.title = 'Open ' + n.name + '’s brief';
      td.append(b);
    } else if (n.z) td.append(zLink(n.name, 'Contacts', n.contactId));
    else td.append(el('span', null, n.name));
    const sub = [];
    if (st.grain !== 'day') sub.push(shortDay(n.on));
    if (n.z && n.z.campaign && n.z.campaign !== 'none') sub.push(n.z.campaign);
    if (sub.length) td.append(el('small', null, sub.join(' · ')));
    return td;
  };
  /* The bot opens each note with the conversation's own date. The row is already inside a chosen day or carries
     the date beside the name, so repeating it in every narrative is noise. */
  const DATE_OPEN = /^[A-Z][a-z]{2}\w*\s+\d{1,2},\s+\d{4}\s*:\s*/;
  const storyCell = (n) => {
    const td = el('td', 'cc-spk-storycell');
    const open = STORY_OPEN.has(n.id);
    const story = scrub((n.story || '').replace(DATE_OPEN, ''));
    const p = el('p', 'cc-spk-story' + (open ? ' cc-spk-story-open' : ''), story || '—');
    td.append(p);
    /* Only offer the toggle where there is something clamped to reveal. */
    if (story.length > 150) {
      td.append(btn('cc-spk-more', open ? 'Show less' : 'Show all', () => {
        if (open) STORY_OPEN.delete(n.id); else STORY_OPEN.add(n.id);
        render();
      }));
    }
    /* Where the date came from matters: the bot files some notes the evening before the day they describe. */
    if (n.onSrc === 'filed') td.append(el('small', null, 'Dated by when the bot filed it, ' + (stampF(n.filed) || 'unknown') + ' — the note names no date.'));
    return td;
  };
  const nextCell = (n) => {
    const td = el('td');
    if (!n.next) { td.append(el('span', 'cc-empty', 'No next step in the note')); return td; }
    td.append(el('span', 'cc-spk-next', scrub(n.next)));
    if (n.priority) {
      const pill = el('span', 'cc-spk-pri cc-spk-pri-' + n.priority, PRI_LABEL[n.priority] || n.priority);
      if (n.reasons && n.reasons.length) pill.title = n.reasons.join('; ');
      td.append(pill);
    }
    return td;
  };
  const tableFor = (list) => {
    const wrap = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl cc-spk-tbl');
    const thead = el('thead');
    const hr = el('tr');
    ['Person', 'Company', 'Priority', 'CRM Owner', 'What happened', 'Next step'].forEach((h) => hr.append(el('th', null, h)));
    thead.append(hr);
    const tb = el('tbody');
    list.forEach((n) => {
      const tr = el('tr');
      const co = el('td');
      const z = n.z;
      co.append(z && z.account ? zLink(z.account, 'Accounts', z.account_id)
        : document.createTextNode(z ? 'No Account in Zoho' : 'Not a Zoho contact'));
      /* With no contact row there is nothing to say about Priority or owner: "Not set" and "Not assigned" would
         assert a Zoho state nobody has read. */
      tr.append(personCell(n), co,
        el('td', null, z ? (z.priority ? 'P' + z.priority : 'Not set') : '—'),
        el('td', null, z ? n.owner : '—'),
        storyCell(n), nextCell(n));
      tb.append(tr);
    });
    t.append(thead, tb);
    wrap.append(t);
    if (window.CC_SORT) window.CC_SORT.wire(t);
    return wrap;
  };
  const group = (titleText, note, list) => {
    const box = el('section', 'cc-spk-group');
    box.append(el('h3', 'cc-spk-gtitle', titleText + ' (' + intF(list.length) + ')'));
    /* An empty group says only that it is empty: explaining what would have been in it is noise under a zero. */
    if (note && list.length) box.append(el('p', 'cc-b2-insight cc-spk-gnote', note));
    box.append(list.length ? tableFor(list) : el('p', 'cc-empty', 'Nothing.'));
    return box;
  };
  const stat = (n, label, hint) => {
    const b = el('div', 'cc-spk-stat');
    b.append(el('strong', null, intF(n)), el('span', 'cc-spk-statlab', label));
    if (hint) b.append(el('small', null, hint));
    return b;
  };


  /* ---------- the trend ---------- */
  /* Hemang, Nov 30, 2026: Week and Month open on the picture, not the table. The question those two answer is
     "are we keeping up", which is a shape over time, and a 60-row table does not show a shape. Day keeps the
     table, because a single day is a list of people, not a trend.

     Drawn as HTML boxes with percentage heights rather than SVG, the way the 90-day card is: responsive with no
     viewBox arithmetic, real selectable text, and every colour from the page's own tokens, so dark mode is the
     design system's chosen steps rather than an inversion. */
  const weekdaysIn = (p, until) => {
    let n = 0;
    let stop = p.to > lastDay() ? lastDay() : p.to;
    if (until && until < stop) stop = until;
    for (let d = p.from; d <= stop; d = addDays(d, 1)) if (isSheetDay(d)) n += 1;
    return n;
  };
  /* The window ends at the most recent period, not at the selected one, so clicking a column selects it where it
     stands instead of throwing it to the right edge and resliding everything under the cursor. Only a selection
     older than the window can drag it, and then the selection becomes the leftmost column. */
  const windowEnd = (grain, anchor) => {
    const latest = lastDay();
    const oldest = shift(grain, latest, -(SPAN[grain] - 1));
    return periodOf(grain, anchor).from < periodOf(grain, oldest).from ? shift(grain, anchor, SPAN[grain] - 1) : latest;
  };
  /* `rows` here is the person-day map from byDay, not a list of notes. */
  const series = (rows, grain, selected, coveredTo, since) => {
    const anchor = windowEnd(grain, selected);
    const out = [];
    for (let i = SPAN[grain] - 1; i >= 0; i -= 1) {
      const a = shift(grain, anchor, -i);
      const p = periodOf(grain, a);
      if (p.from > lastDay()) continue;
      /* A period that ended before the bot wrote its first note is not a miss, it is before the record began, so
         it is not drawn: on Nov 30, 2026 the month view otherwise opened on June and July at zero. */
      if (since && p.to < since) continue;
      out.push({
        anchor: a, p,
        label: grain === 'week' ? shortDay(p.from) : myF.format(new Date(dayMs(p.from))).replace(/ \d{4}$/, ''),
        total: spokeIn(rows, p.from, p.to),
        target: weekdaysIn(p) * DAILY_TARGET,
        /* Drawn as an outline, not a bar, when the period is not finished or the bot has not written it up yet.
           The second matters more: measured Nov 30, 2026, the newest note described Nov 23 while it was filed
           Nov 28, so the last full week read 1 against 27 the week before — a lag in write-up, drawn as a solid
           bar, reads as the team stopping work. */
        partial: p.to > lastDay() || (coveredTo != null && p.to > coveredTo),
        unrecorded: coveredTo != null && p.to > coveredTo,
      });
    }
    return out;
  };

  const drawChart = (rows, coveredTo, since) => {
    const data = series(rows, st.grain, st.anchor, coveredTo, since);
    const box = el('section', 'cc-spk-chart');
    const peak = Math.max(1, ...data.map((d) => Math.max(d.total, d.target)));
    const top = peak * 1.15;
    const cur = periodOf(st.grain, st.anchor).from;

    const head = el('div', 'cc-spk-charthead');
    head.append(el('h3', 'cc-spk-gtitle', st.grain === 'week' ? 'People spoken with, a week' : 'People spoken with, a month'));
    const legend = el('p', 'cc-spk-legend');
    const sk = el('span');
    sk.append(el('i', 'cc-spk-key cc-spk-key-ours'), document.createTextNode('Spoke with (each person once a day)'));
    legend.append(sk);
    const tk = el('span');
    tk.append(el('i', 'cc-spk-key cc-spk-key-target'), document.createTextNode('The sheet’s target, ' + DAILY_TARGET + ' a tracked day'));
    legend.append(tk);
    if (data.some((d) => d.partial)) {
      const pk = el('span');
      pk.append(el('i', 'cc-spk-key cc-spk-key-partial'), document.createTextNode('Not fully written up yet'));
      legend.append(pk);
    }
    head.append(legend);

    const plot = el('div', 'cc-spk-plot');
    plot.style.setProperty('--n', String(Math.max(data.length, 1)));
    data.forEach((d, i) => {
      const b = el('button', 'cc-spk-col');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(d.p.from === cur));
      if (d.partial) b.classList.add('cc-spk-col-partial');
      b.style.setProperty('--i', String(i));
      /* The number above each column is the content here, not decoration: the question is "how many". They are
         short integers and set in muted caption type so they recede until read. */
      b.append(el('span', 'cc-spk-colval', intF(d.total)));
      const bar = el('span', 'cc-spk-stack');
      if (d.total) {
        const sg = el('span', 'cc-spk-seg cc-spk-seg-ours');
        sg.style.setProperty('--h', (d.total / top * 100).toFixed(2) + '%');
        bar.append(sg);
      }
      b.append(bar, el('span', 'cc-spk-collab', d.label));
      b.title = 'Spoke with ' + d.total + '. Target ' + d.target
        + (d.unrecorded ? '. The bot has not written up every conversation in this period yet.' : d.partial ? '. Still running.' : '');
      b.setAttribute('aria-label', d.label + ': ' + b.title);
      b.addEventListener('click', () => { st.anchor = d.anchor; st.moved = true; render(); });
      plot.append(b);
    });
    /* One target line across the plot. Every period in view has the same number of weekdays bar the partial one,
       so a single line is honest here and a stepped line would read as data. */
    const full = data.filter((d) => !d.partial);
    const tgt = full.length ? full[full.length - 1].target : 0;
    if (tgt) {
      const line = el('div', 'cc-spk-target');
      line.style.setProperty('--y', (tgt / top * 100).toFixed(2) + '%');
      line.append(el('span', 'cc-spk-targetlab', intF(tgt)));
      plot.append(line);
    }

    box.append(head, plot);
    /* The one sentence that keeps the last bars from being misread. */
    if (coveredTo && data.some((d) => d.unrecorded)) {
      box.append(el('p', 'cc-b2-insight cc-spk-cover', 'The bot has written up conversations to ' + dayLabel(coveredTo)
        + '. Anything after that is not in these bars yet, so the outlined ' + (st.grain === 'week' ? 'weeks' : 'months') + ' will fill in as it catches up.'));
    }
    const done = data.filter((d) => !d.partial);
    if (done.length) {
      const hit = done.filter((d) => d.total >= d.target).length;
      const best = done.reduce((m, d) => (d.total > m.total ? d : m), done[0]);
      box.append(el('p', 'cc-b2-insight cc-spk-read', hit + ' of the ' + done.length + ' finished '
        + (st.grain === 'week' ? 'weeks' : 'months') + ' reached the target. The best was ' + best.label + ' with '
        + intF(best.total) + ' against ' + intF(best.target) + '.'));
    }
    return box;
  };


  /* ---------- the daily log ---------- */
  /* Columns N, O and P of the 90-day sheet, filled from the notes instead of by hand: the day, its goal, how many
     people Shruti's contacts spoke with, and who. Weekdays always get a row, as they do in the sheet; a weekend day
     gets one only when someone was spoken to, and carries no goal. A day after the bot's write-up reaches says so
     instead of showing 0, and is left out of the totals and the percentage, so a write-up lag never reads as a day
     with no work. */
  const nameNode = (n) => {
    if (typeof window.CC_BRIEF === 'function' && n.z) {
      const b = btn('cc-spk-name', n.name, () => window.CC_BRIEF(n.contactId));
      b.title = 'Open ' + n.name + '’s brief';
      return b;
    }
    return n.z ? zLink(n.name, 'Contacts', n.contactId) : el('span', null, n.name);
  };
  const dailyLog = (days, p, coveredTo, sheet) => {
    const stop = p.to > lastDay() ? lastDay() : p.to;
    const rowsOut = [];
    let goal = 0; let done = 0; let inSheet = 0;
    for (let d = stop; d >= p.from; d = addDays(d, -1)) {
      if (!isSheetDay(d)) continue;
      const people = days.get(d);
      const n = people ? people.size : 0;
      const pending = coveredTo != null && d > coveredTo;
      if (!pending) { goal += DAILY_TARGET; done += n; }
      const said = sheet ? sheet.get(d) : null;
      if (said) inSheet += said.length;
      rowsOut.push({ d, n, pending, people: people ? [...people.values()] : [], said });
    }
    const wrap = el('section', 'cc-spk-log');
    const pct = goal ? Math.round((done / goal) * 1000) / 10 : null;
    wrap.append(el('h3', 'cc-spk-gtitle', 'Day by day'));
    const tw = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl cc-spk-logtbl');
    t.setAttribute('data-nosort', '');
    const th = el('thead');
    const hr = el('tr');
    ['Date', 'Goal', 'Spoke with', 'Who'].concat(sheet ? ['Sheet: Follow up B2B', 'What the sheet says'] : [])
      .forEach((h, i) => hr.append(el('th', i === 1 || i === 2 || i === 4 ? 'cc-num' : null, h)));
    /* The sheet's own summary row sits above its header; here it heads the body, so it reads first and still sorts
       with nothing. */
    const sum = el('tr', 'cc-spk-logsum');
    sum.append(el('td', null, 'Total'), el('td', 'cc-num', intF(goal)), el('td', 'cc-num', intF(done)),
      el('td', null, pct == null ? '' : pct + '% of the goal' + (rowsOut.some((r) => r.pending) ? ', days the bot has written up' : '')));
    if (sheet) sum.append(el('td', 'cc-num', intF(inSheet)), el('td', null, 'Entries in the sheet’s Follow up B2B column, comma by comma'));
    th.append(hr);
    const tb = el('tbody');
    tb.append(sum);
    rowsOut.forEach((r) => {
      const tr = el('tr', r.pending ? 'cc-spk-logpend' : null);
      tr.append(el('td', null, dayLabel(r.d)), el('td', 'cc-num', String(DAILY_TARGET)));
      if (r.pending) {
        tr.append(el('td', 'cc-num', '—'), el('td', 'cc-empty', r.d === todayCT() ? 'Today: not written up by the bot yet' : 'Not written up yet'));
      } else {
        tr.append(el('td', 'cc-num', intF(r.n)));
        const who = el('td', 'cc-spk-who');
        if (!r.people.length) who.append(el('span', 'cc-empty', 'Nobody on record'));
        r.people.sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach((n, i) => {
          if (i) who.append(document.createTextNode(', '));
          who.append(nameNode(n));
        });
        tr.append(who);
      }
      if (sheet) {
        if (!r.said) tr.append(el('td', 'cc-num', '—'), el('td', 'cc-empty', 'Not in the sheet'));
        else tr.append(el('td', 'cc-num', intF(r.said.length)), el('td', r.said.length ? 'cc-spk-who' : 'cc-empty', r.said.length ? r.said.join(' · ') : 'Nothing entered'));
      }
      tb.append(tr);
    });
    t.append(th, tb);
    tw.append(t);
    wrap.append(tw);
    return wrap;
  };

  /* The sheet's entries for one day, as typed, one per line. */
  const sheetDay = (said) => {
    const box = el('section', 'cc-spk-group');
    box.append(el('h3', 'cc-spk-gtitle', 'In Shruti’s sheet, Follow up B2B (' + intF(said ? said.length : 0) + ')'));
    if (!said) { box.append(el('p', 'cc-empty', 'This day is not in the sheet.')); return box; }
    if (!said.length) { box.append(el('p', 'cc-empty', 'Nothing entered.')); return box; }
    const ul = el('ul', 'cc-spk-sheetlist');
    said.forEach((x) => ul.append(el('li', null, x)));
    box.append(ul);
    return box;
  };

  /* ---------- render ---------- */
  const render = () => {
    const all = build();
    const sheet = sheetOf();
    const today = todayCT();
    sheetToday = Boolean(sheet && isSheetDay(today) && (sheet.get(today) || []).length);
    if (!st.moved) st.anchor = lastSheetDay();
    drawBar();
    if (!all) {
      owners.replaceChildren();
      stats.replaceChildren();
      const loading = window.dash.data('contact_notes').status === 'loading' || window.dash.data('qa_contact_rows').status === 'loading';
      body.replaceChildren(el('p', 'cc-fail', loading ? 'Loading…'
        : !window.CC_NOTES ? 'The notes engine is not in this build, so this section cannot be drawn.'
          : 'The conversation notes did not load, so this section cannot be drawn.'));
      foot.textContent = '';
      return;
    }
    const p = periodOf(st.grain, st.anchor);
    const inPeriod = all.filter((n) => n.on >= p.from && n.on <= p.to);

    owners.replaceChildren();
    /* Shruti's contacts only; the whole history is kept for the bot's coverage edge, which belongs to the bot. */
    const mineAll = all.filter((n) => isOwner(n) && isSheetDay(n.on));
    const rows = inPeriod.filter((n) => isOwner(n) && isSheetDay(n.on));
    const coveredTo = all.reduce((m, n) => (n.on && n.on <= lastDay() && (!m || n.on > m) ? n.on : m), null);
    const since = all.reduce((m, n) => (n.on && (!m || n.on < m) ? n.on : m), null);
    const days = byDay(mineAll);
    const byDate = (a, b) => String(b.on).localeCompare(String(a.on)) || String(a.name).localeCompare(String(b.name));
    const ours = rows.filter((n) => n.side === 'ours').sort(byDate);
    const theirs = rows.filter((n) => n.side === 'theirs').sort(byDate);
    const none = rows.filter((n) => n.side === 'none').sort(byDate);
    const urgent = rows.filter((n) => n.priority === 'urgent').length;

    /* The tally covers only days the bot has written up, so the goal and the count always describe the same days. */
    const upto = coveredTo && coveredTo < p.to ? coveredTo : p.to;
    const spoke = spokeIn(days, p.from, upto);
    const goal = weekdaysIn(p, coveredTo || undefined) * DAILY_TARGET;
    const pending = coveredTo != null && p.to > coveredTo && p.from <= lastDay();
    stats.replaceChildren(
      stat(spoke, 'spoke with', pending ? 'To ' + shortDay(coveredTo) + ', as far as the bot has written up' : 'Each person once a day'),
      stat(goal, 'goal', goal ? DAILY_TARGET + ' a tracked day' : pending ? 'Counted once the bot writes it up' : 'No tracked day in range'),
      stat(goal ? Math.round((spoke / goal) * 100) : 0, '% of the goal', 'Days written up only'),
      stat(ours.length, 'we owe a move', 'The clause says it is ours'),
      stat(urgent, 'urgent', 'They are waiting, or a date has passed'),
    );
    if (sheet) stats.append(stat(sheetIn(sheet, p.from, p.to > lastDay() ? lastDay() : p.to), 'in the sheet', 'Shruti’s Follow up B2B entries'));

    const lists = [
      group('We owe the next move', 'The note’s Next: clause puts the move on us. Urgent means they are waiting or a moment named in the note has passed.', ours),
      group('Waiting on them', 'We have done our part; the clause puts the next move on them. These become chasing work once they go quiet.', theirs),
    ];
    if (none.length) lists.push(group('No next step recorded', 'The bot wrote the conversation down but named no next move, so nobody owns it yet.', none));

    if (st.grain === 'day') {
      body.replaceChildren(...(pending
        ? [el('p', 'cc-b2-insight cc-spk-cover', 'The bot has written up conversations to ' + dayLabel(coveredTo) + ', so this day is not in Zoho yet. It fills in once the screenshots are shared and approved.')]
        : []), ...(sheet ? [sheetDay(sheet.get(p.from))] : []), ...lists);
    } else {
      /* Week and Month open on the trend; the rows are one click away rather than gone. */
      const wrap = el('div', 'cc-spk-lists');
      wrap.hidden = !st.list;
      wrap.append(...lists);
      const toggle = btn('cc-go cc-spk-toggle', (st.list ? 'Hide' : 'Show') + ' the '
        + intF(rows.length) + (rows.length === 1 ? ' note' : ' notes') + ' in full', () => { st.list = !st.list; render(); });
      toggle.setAttribute('aria-expanded', String(st.list));
      body.replaceChildren(drawChart(days, coveredTo, since), dailyLog(days, p, coveredTo, sheet), toggle, wrap);
    }

    /* What the rows rest on, and what they cannot show. */
    foot.replaceChildren();
    const newest = all.reduce((m, n) => (n.filed && (!m || n.filed > m) ? n.filed : m), null);
    foot.append(document.createTextNode(
      'From the Chief of Staff bot’s conversation notes in Zoho, which arrive with the hourly build'
      + (newest ? '; the newest was filed ' + stampF(newest) : '') + '. '
      + 'Each note is dated by the day the conversation happened, read from the note itself, not by when the bot wrote it up. '
      + 'Counted: every person with a note that day, once, on contacts whose CRM Owner is ' + OWNER + ' — the owner of the relationship, not necessarily who sent the message. '
      + 'Who owes the next move is read from the note’s Next: clause by the same code the Chief of Staff action items use. '
    ));
    foot.append(el('span', 'cc-spk-warn', 'A note exists only when someone shares a screenshot of the conversation in the team’s Telegram groups, so an email, call or meeting nobody screenshotted is not counted here. '
      + 'A follow-up with a contact owned by Mack, or by nobody, is left out even when ' + OWNER + ' made it, so this reads lower than the hand-kept sheet.'));
  };

  /* ---------- mount ---------- */
  const mount = () => {
    const anchor = document.getElementById('b2-mp');
    if (!anchor || !window.dash) return false;
    /* Right below "Who to talk to next" (Hemang, Nov 30, 2026), so the question "who is next" is answered first and
       "who did we already reach" second. */
    anchor.after(card);
    return true;
  };

  window.CC_SPOKE = { render };
  const start = () => { if (mount()) { render(); window.dash.onData(render); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
