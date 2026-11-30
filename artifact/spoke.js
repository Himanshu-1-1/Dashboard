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
  /* Whole team (Hemang, Dec 1, 2026), replacing the Shruti-only rule of Nov 30: the notes come from Mack's and
     Shruti's screenshots alike, so every follow-up the bot recorded counts, whoever owns the contact in Zoho. */
  /* The count is people followed up with, once per person per day: two notes about one person on one day are one
     follow-up for the tally, as they are in the sheet. */
  const personKey = (n) => (n.contactId ? 'id:' + n.contactId : 'name:' + String(n.name).toLowerCase());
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
  /* The sheet import (below) runs through a known date. When that date is today, today is shown: the team wrote it
     down the same day, so it is not a day still waiting on the bot. */
  let sheetUpto = null;
  const lastDay = () => {
    const y = addDays(todayCT(), -1);
    if (!sheetUpto || sheetUpto <= y) return y;
    return sheetUpto < todayCT() ? sheetUpto : todayCT();
  };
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
  /* Shruti's and Mack's own log, column P of the 90-day sheet's DAILY TRACKING tab, imported once through Nov 30, 2026
     (Hemang, Dec 1, 2026: "till nov 30 add the names … as it is verified from our team members mack or shruti; if
     there is no text mention that no screen shot shared"). Dataset `sheet_followups`, sealed on the orphan
     `sheet-snapshot` branch: a `{date, day: true}` row for every dated sheet row, so a day the sheet records as None
     reads as zero rather than as not written up, and one row per person named in an entry — `entry` as typed, the
     Zoho `cid` and `mod` where the name resolves (by hand, with the Chief of Staff agent resolving the first names),
     `why` where the bot said what happened to that day's screenshot, and `note` on how the name was matched. A sheet
     entry counts as a follow-up on its own: the team logged it. From Dec 1 the notes are the only source. */
  const sheetOf = () => {
    const rows = dataOf('sheet_followups');
    if (!rows || !rows.length) return null;
    const days = new Set(rows.filter((r) => r.day).map((r) => String(r.date).slice(0, 10)));
    const entries = rows.filter((r) => !r.day && r.date && r.name);
    const through = [...days].sort().pop() || null;
    return { days, entries, through };
  };
  const cache = { key: null, notes: null, by: null };

  const build = () => {
    const eng = window.CC_NOTES;
    const raw = dataOf('contact_notes');
    const people = dataOf('qa_contact_rows');
    if (!eng || !raw || !people) return null;
    const key = raw.length + '|' + people.length;
    if (cache.key !== key) {
      const by = new Map(people.map((r) => [String(r.id), r]));
      cache.by = by;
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
          out: eng.isOutbound(n.kind),
          line: eng.ourLine ? eng.ourLine(n.story) : null,
        };
      }).filter((n) => n.on);
      /* What the engine reads as plainly sent (no reminder or opener wording) is a follow-up when the bot has an
         earlier conversation with the same person on record, and a first message when it has none. */
      const firstOn = new Map();
      cache.notes.forEach((n) => { const k = personKey(n); if (!firstOn.has(k) || n.on < firstOn.get(k)) firstOn.set(k, n.on); });
      cache.notes.forEach((n) => {
        n.fu = !n.out ? null : n.kind === 'followup' ? 'followup' : n.kind === 'first' ? 'first'
          : n.on > firstOn.get(personKey(n)) ? 'followup' : 'first';
      });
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
  head.append(title, el('p', 'cc-b2-insight', 'The team’s follow-up log, read from the Chief of Staff bot’s conversation notes in Zoho instead of typed into the 90-day sheet: everyone Mack, Shruti or anyone on the team sent something to each day, against the goal of 10 on each day the sheet tracks. Pick a day, week or month and step back through them.'));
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
  /* The bot opens each note with the conversation's own date. The row is already inside a chosen day or carries
     the date beside the name, so repeating it in every narrative is noise. */
  const DATE_OPEN = /^[A-Z][a-z]{2}\w*\s+\d{1,2},\s+\d{4}\s*:\s*/;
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
  /* `rows` here is the person-day map from daysOf, not a list of notes. */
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
    head.append(el('h3', 'cc-spk-gtitle', st.grain === 'week' ? 'People followed up with, a week' : 'People followed up with, a month'));
    const legend = el('p', 'cc-spk-legend');
    const sk = el('span');
    sk.append(el('i', 'cc-spk-key cc-spk-key-ours'), document.createTextNode('Followed up with (each person once a day)'));
    legend.append(sk);
    const tk = el('span');
    tk.append(el('i', 'cc-spk-key cc-spk-key-target'), document.createTextNode('The target, ' + DAILY_TARGET + ' a tracked day'));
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
      b.title = 'Followed up with ' + d.total + '. Target ' + d.target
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
     people the team followed up with, and who. Only the days the sheet tracks get a row. A day after the bot's write-up reaches says so
     instead of showing 0, and is left out of the totals and the percentage, so a write-up lag never reads as a day
     with no work. */
  const nameNode = (n) => {
    if (typeof window.CC_BRIEF === 'function' && n.z) {
      const b = btn('cc-spk-name', n.name, () => window.CC_BRIEF(n.contactId));
      b.title = 'Open ' + n.name + '’s brief';
      return b;
    }
    return n.z || n.mod ? zLink(n.name, n.mod || 'Contacts', n.contactId) : el('span', null, n.name);
  };
  const dailyLog = (days, p, coveredTo) => {
    const stop = p.to > lastDay() ? lastDay() : p.to;
    const rowsOut = [];
    let goal = 0; let done = 0;
    for (let d = stop; d >= p.from; d = addDays(d, -1)) {
      if (!isSheetDay(d)) continue;
      const people = days.get(d);
      const n = people ? people.size : 0;
      const pending = coveredTo != null && d > coveredTo;
      if (!pending) { goal += DAILY_TARGET; done += n; }
      rowsOut.push({ d, n, pending, people: people ? [...people.values()] : [] });
    }
    const wrap = el('section', 'cc-spk-log');
    const pct = goal ? Math.round((done / goal) * 1000) / 10 : null;
    wrap.append(el('h3', 'cc-spk-gtitle', 'Day by day'));
    const tw = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl cc-spk-logtbl');
    t.setAttribute('data-nosort', '');
    const th = el('thead');
    const hr = el('tr');
    ['Date', 'Goal', 'Followed up', 'Who'].forEach((h, i) => hr.append(el('th', i === 1 || i === 2 ? 'cc-num' : null, h)));
    /* The sheet's own summary row sits above its header; here it heads the body, so it reads first and still sorts
       with nothing. */
    const sum = el('tr', 'cc-spk-logsum');
    sum.append(el('td', null, 'Total'), el('td', 'cc-num', intF(goal)), el('td', 'cc-num', intF(done)),
      el('td', null, pct == null ? '' : pct + '% of the goal' + (rowsOut.some((r) => r.pending) ? ', days the bot has written up' : '')));
    th.append(hr);
    const tb = el('tbody');
    tb.append(sum);
    rowsOut.forEach((r) => {
      const tr = el('tr', r.pending ? 'cc-spk-logpend' : null);
      tr.append(el('td', null, dayLabel(r.d)), el('td', 'cc-num', String(DAILY_TARGET)));
      if (r.pending) {
        tr.append(el('td', 'cc-num', '—'), el('td', 'cc-empty', 'Not written up yet'));
      } else {
        tr.append(el('td', 'cc-num', intF(r.n)));
        const who = el('td', 'cc-spk-who');
        if (!r.people.length) who.append(el('span', 'cc-empty', 'No follow-up on record'));
        r.people.sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach((n, i) => {
          if (i) who.append(document.createTextNode(', '));
          who.append(nameNode(n));
          if (n.fu === 'first') who.append(el('span', 'cc-spk-first', ' (first message)'));
        });
        tr.append(who);
      }
      tb.append(tr);
    });
    t.append(th, tb);
    tw.append(t);
    wrap.append(tw);
    return wrap;
  };

  /* The notes that day that are not follow-ups, so nothing is dropped silently and a misread can be seen. */
  const NOT_COUNTED = { theirs: 'Only their side wrote', meeting: 'A meeting or call', other: 'Not a conversation (a CRM screen, report or internal chat)' };
  const notCounted = (list) => {
    const box = el('details', 'cc-spk-skip');
    box.append(el('summary', null, intF(list.length) + (list.length === 1 ? ' other note' : ' other notes') + ' that day, not counted as follow-ups'));
    const ul = el('ul');
    list.forEach((n) => {
      const li = el('li');
      li.append(nameNode(n), document.createTextNode(' — ' + (NOT_COUNTED[n.kind] || 'Not a follow-up') + ': '),
        el('span', 'cc-spk-skiptxt', scrub((n.story || '').replace(DATE_OPEN, '')).slice(0, 180)));
      ul.append(li);
    });
    box.append(ul);
    return box;
  };

  /* ---------- the follow-up list ---------- */
  /* Hemang, Dec 1, 2026: the day reads like the sheet's own Follow up B2B cell, one short line per person
     ("sent email to phil on referral"), and the bot's note sits one click away under the name. One entry per person
     per day, so two notes about the same person that day open together. The line is the note's own sentence saying
     what our side did, never a paraphrase. */
  const FU_LABEL = { followup: 'Follow-up', first: 'First message' };
  const LEAD_IN = /^(?:on|in|over|via|after|during|since|earlier|later|today|yesterday)\b[^.]*?,\s*(?=(?:we|our side|our team|shruti|mack)\b[^,.]*?\b(?:sent|messaged|emailed|wrote|asked|reminded|followed|nudged|pinged|replied|responded|proposed|offered|shared|told|checked|said|agreed|confirmed|invited|thanked|introduced|called|set up)\b)/i;
  const OPEN = new Set();
  const shortLine = (t) => {
    /* Drop a lead-in clause ("On LinkedIn,", "In a group chat with Wally, Mack, and Shruti,") up to the comma
       after which our side is the subject of a verb, so the line opens on what we did. */
    let x = scrub(String(t || '').replace(LEAD_IN, '')).replace(/\.$/, '');
    x = x.charAt(0).toUpperCase() + x.slice(1);
    return x.length > 120 ? x.slice(0, 117).replace(/\s+\S*$/, '') + '…' : x;
  };
  const noteDetail = (n) => {
    const box = el('div', 'cc-spk-fu-note');
    const meta = [n.out ? FU_LABEL[n.fu] || 'Sent' : 'Their side', dayLabel(n.on)];
    if (n.z && n.z.account) meta.push(n.z.account);
    if (n.z) meta.push(n.z.priority ? 'P' + n.z.priority : 'Priority not set', 'Owner ' + n.owner);
    else meta.push('Not a Zoho contact');
    box.append(el('p', 'cc-spk-fu-meta', meta.join(' · ')));
    box.append(el('p', 'cc-spk-fu-story', scrub((n.story || '').replace(DATE_OPEN, '')) || '—'));
    if (n.next) {
      const nx = el('p', 'cc-spk-fu-next');
      nx.append(el('b', null, 'Next: '), document.createTextNode(scrub(n.next)));
      if (n.priority) {
        const pill = el('span', 'cc-spk-pri cc-spk-pri-' + n.priority, PRI_LABEL[n.priority] || n.priority);
        if (n.reasons && n.reasons.length) pill.title = n.reasons.join('; ');
        nx.append(document.createTextNode(' '), pill);
      }
      box.append(nx);
    }
    const foot = el('p', 'cc-spk-fu-src', 'From the Chief of Staff bot’s note, filed ' + (stampF(n.filed) || 'at an unknown time')
      + (n.onSrc === 'filed' ? '; the note names no date, so it is dated by its filing' : '') + '. ');
    if (n.z && typeof window.CC_BRIEF === 'function') foot.append(btn('cc-spk-name', 'Open their brief', () => window.CC_BRIEF(n.contactId)), document.createTextNode(' · '));
    if (n.z) foot.append(zLink('Open in Zoho', 'Contacts', n.contactId));
    box.append(foot);
    return box;
  };
  /* A sheet entry with no note behind it: say so, and what the bot said about that day's screenshot if anything. */
  const noShot = (it) => {
    const box = el('div', 'cc-spk-fu-note');
    box.append(el('p', 'cc-spk-fu-meta', ['From the 90-day sheet', dayLabel(it.on)].concat(it.z && it.z.account ? [it.z.account] : []).join(' · ')));
    const why = it.sheet.map((r) => r.why).find(Boolean);
    box.append(el('p', 'cc-spk-fu-story cc-spk-noshot', why || 'No screenshot shared, so the Chief of Staff bot has no note on this.'));
    const note = it.sheet.map((r) => r.note).find(Boolean);
    if (note) box.append(el('p', 'cc-spk-fu-src', note));
    if (it.contactId) {
      const foot = el('p', 'cc-spk-fu-src');
      if (it.z && typeof window.CC_BRIEF === 'function') foot.append(btn('cc-spk-name', 'Open their brief', () => window.CC_BRIEF(it.contactId)), document.createTextNode(' · '));
      foot.append(zLink('Open in Zoho', it.mod || 'Contacts', it.contactId));
      box.append(foot);
    }
    return box;
  };
  const fuList = (title, entries, emptyText) => {
    const box = el('section', 'cc-spk-group');
    box.append(el('h3', 'cc-spk-gtitle', title + ' (' + intF(entries.length) + ')'));
    if (!entries.length) { box.append(el('p', 'cc-empty', emptyText)); return box; }
    const ul = el('ul', 'cc-spk-fu');
    entries.forEach((it) => {
      const li = el('li');
      const d = el('details');
      d.open = OPEN.has(it.key);
      d.addEventListener('toggle', () => { if (d.open) OPEN.add(it.key); else OPEN.delete(it.key); });
      const sm = el('summary');
      sm.append(el('span', 'cc-spk-fu-name', it.name));
      /* The team's own words when the sheet has the entry, the note's sentence otherwise. */
      const line = it.sheet.length ? it.sheet.map((r) => r.entry).filter((v, k, a) => a.indexOf(v) === k).join('; ') : it.notes.map((n) => n.line).find(Boolean);
      if (line) sm.append(document.createTextNode(' — ' + shortLine(line)));
      if (it.fu === 'first') sm.append(el('span', 'cc-spk-first', ' (first message)'));
      if (!it.notes.length) sm.append(el('span', 'cc-spk-first', ' (no screenshot)'));
      if (it.notes.some((n) => n.priority === 'urgent')) sm.append(document.createTextNode(' '), el('span', 'cc-spk-pri cc-spk-pri-urgent', 'Urgent'));
      d.append(sm, ...(it.notes.length ? it.notes.map(noteDetail) : [noShot(it)]));
      li.append(d);
      ul.append(li);
    });
    box.append(ul);
    return box;
  };
  /* One item per person per day: our side's notes, that person's other notes the same day, and the sheet's entries
     for them. An item exists where a note says our side sent something or the sheet lists the person. */
  const itemsOf = (all, sheet) => {
    const items = new Map();
    const add = (on, key, base) => {
      if (!items.has(key)) items.set(key, { key, on, name: base.name, contactId: base.contactId || null, z: base.z || null, mod: base.mod || null, owner: base.owner, notes: [], sheet: [], fu: null });
      return items.get(key);
    };
    all.forEach((n) => { if (n.out && isSheetDay(n.on)) add(n.on, n.on + '|' + personKey(n), n).notes.push(n); });
    if (sheet) sheet.entries.forEach((r) => {
      const on = String(r.date).slice(0, 10);
      if (!isSheetDay(on)) return;
      const z = r.cid && cache.by ? cache.by.get(String(r.cid)) || null : null;
      const key = on + '|' + (r.cid ? 'id:' + r.cid : 'name:' + String(r.name).toLowerCase());
      add(on, key, { name: (z && z.name) || r.name, contactId: r.cid, z, mod: r.mod, owner: (z && z.assigned) || 'Not assigned' }).sheet.push(r);
    });
    all.forEach((n) => { if (!n.out) { const it = items.get(n.on + '|' + personKey(n)); if (it) it.notes.push(n); } });
    items.forEach((it) => { const o = it.notes.find((n) => n.out); it.fu = o ? o.fu : 'followup'; });
    return items;
  };
  const daysOf = (items) => {
    const m = new Map();
    items.forEach((it) => { if (!m.has(it.on)) m.set(it.on, new Map()); m.get(it.on).set(it.key, it); });
    return m;
  };
  const byItem = (a, b) => b.on.localeCompare(a.on) || String(a.name).localeCompare(String(b.name));

  /* ---------- render ---------- */
  const render = () => {
    const all = build();
    const sheet = sheetOf();
    sheetUpto = sheet ? sheet.through : null;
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
    const inPeriod = all.filter((n) => n.on >= p.from && n.on <= p.to && isSheetDay(n.on));

    owners.replaceChildren();
    /* Follow-ups only: notes where our side sent something, plus the people the sheet lists. */
    const items = itemsOf(all, sheet);
    const rows = [...items.values()].filter((it) => it.on >= p.from && it.on <= p.to).sort(byItem);
    /* Not counted: notes about someone our side sent nothing to that day and the sheet does not list. */
    const skipped = inPeriod.filter((n) => !items.has(n.on + '|' + personKey(n)));
    const notesTo = all.reduce((m, n) => (n.on && n.on <= lastDay() && (!m || n.on > m) ? n.on : m), null);
    /* A day the sheet covers is written up, whatever the bot has reached. */
    const coveredTo = sheetUpto && (!notesTo || sheetUpto > notesTo) ? (sheetUpto > lastDay() ? lastDay() : sheetUpto) : notesTo;
    const since = all.reduce((m, n) => (n.on && (!m || n.on < m) ? n.on : m), null);
    const days = daysOf(items);
    const byDate = (a, b) => String(b.on).localeCompare(String(a.on)) || String(a.name).localeCompare(String(b.name));

    /* The tally covers only days the bot has written up, so the goal and the count always describe the same days. */
    const upto = coveredTo && coveredTo < p.to ? coveredTo : p.to;
    const spoke = spokeIn(days, p.from, upto);
    const goal = weekdaysIn(p, coveredTo || undefined) * DAILY_TARGET;
    const pending = coveredTo != null && p.to > coveredTo && p.from <= lastDay();
    let repeat = 0; let first = 0;
    days.forEach((people, d) => { if (d >= p.from && d <= upto) people.forEach((n) => { if (n.fu === 'first') first += 1; else repeat += 1; }); });
    stats.replaceChildren(
      stat(spoke, 'followed up with', pending ? 'To ' + shortDay(coveredTo) + ', as far as the bot has written up' : 'Each person once a day'),
      stat(goal, 'goal', goal ? DAILY_TARGET + ' a tracked day' : pending ? 'Counted once the bot writes it up' : 'No tracked day in range'),
      stat(goal ? Math.round((spoke / goal) * 100) : 0, '% of the goal', 'Days written up only'),
      stat(repeat, 'follow-ups', 'Someone we had been in touch with'),
      stat(first, 'first messages', 'Nothing earlier on record'),
    );


    if (st.grain === 'day') {
      body.replaceChildren(...(pending
        ? [el('p', 'cc-b2-insight cc-spk-cover', 'The bot has written up conversations to ' + dayLabel(coveredTo) + ', so this day is not in Zoho yet. It fills in once the screenshots are shared and approved.')]
        : []), fuList('Followed up with', rows, pending ? 'Nothing written up for this day yet.' : 'No follow-up on record this day.'),
      ...(skipped.length ? [notCounted(skipped.sort(byDate))] : []));
    } else {
      /* Week and Month open on the trend; the rows are one click away rather than gone. */
      const wrap = el('div', 'cc-spk-lists');
      wrap.hidden = !st.list;
      const byOn = new Map();
      rows.forEach((e) => { if (!byOn.has(e.on)) byOn.set(e.on, []); byOn.get(e.on).push(e); });
      wrap.append(...[...byOn].map(([d, es]) => fuList(dayLabel(d), es, '')));
      const toggle = btn('cc-go cc-spk-toggle', (st.list ? 'Hide' : 'Show') + ' the '
        + intF(rows.length) + (rows.length === 1 ? ' follow-up' : ' follow-ups') + ' in full', () => { st.list = !st.list; render(); });
      toggle.setAttribute('aria-expanded', String(st.list));
      body.replaceChildren(drawChart(days, coveredTo, since), dailyLog(days, p, coveredTo), toggle, wrap);
    }

    /* What the rows rest on, and what they cannot show. */
    foot.replaceChildren();
    const newest = all.reduce((m, n) => (n.filed && (!m || n.filed > m) ? n.filed : m), null);
    foot.append(document.createTextNode(
      'From the Chief of Staff bot’s conversation notes in Zoho, which arrive with the hourly build'
      + (newest ? '; the newest was filed ' + stampF(newest) : '') + '. '
      + 'Each note is dated by the day the conversation happened, read from the note itself, not by when the bot wrote it up. '
      + 'Counted: every person our side sent something to that day — Mack, Shruti or anyone on the team — once, whoever owns the contact. '
      + 'A note counts when it says our side sent, asked, replied, reminded or followed up; one where only they wrote, a meeting, or a CRM screenshot does not, and those are listed under each day. '
      + 'A follow-up is to someone the bot already had a conversation with; a first message is to someone it had none with. '
      + (sheetUpto ? 'Through ' + shortDay(sheetUpto) + ', everyone Mack or Shruti logged in the 90-day sheet counts too, in the team’s own words; where the bot has no note, the entry says no screenshot was shared. ' : '')
    ));
    foot.append(el('span', 'cc-spk-warn', 'The bot writes no label saying a note is a follow-up, so this is read from the wording and about one note in twenty is misread. '
      + 'A note exists only when someone shares a screenshot in the team’s Telegram groups, so a follow-up nobody screenshotted is not counted here.'));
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
