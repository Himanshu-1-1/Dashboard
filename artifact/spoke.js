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
  /* 10 a working day, straight off the TLS 90-day tracking sheet: its Goal column reads 10 on every dated row,
     and its own header totals 190 against 19 working days. The sheet counts what Shruti typed by hand and this
     counts what the bot recorded, so the line is a reference, not the same measure — the card says so. */
  const DAILY_TARGET = 10;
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
     in CC_RULES.daysOff (index.html), the page's one list of days off. Weekends are not tracked there, so a weekend conversation is not counted here either — the log, the
     totals and the chart all describe the same days the sheet does. Before Nov 2 the sheet did not exist, so
     earlier history falls back to plain weekdays. */
  const SHEET_OFF = CC_RULES.daysOff;
  const isSheetDay = (d) => Boolean(d) && dowMon(d) < 5 && !SHEET_OFF.has(d);
  const sheetDayAtOrBefore = (d) => { let x = d; while (!isSheetDay(x)) x = addDays(x, -1); return x; };
  const sheetDayStep = (d, n) => { let x = d; const s = n < 0 ? -1 : 1; for (let k = 0; k < Math.abs(n); k += 1) { x = addDays(x, s); while (!isSheetDay(x)) x = addDays(x, s); } return x; };
  const lastSheetDay = () => sheetDayAtOrBefore(lastDay());

  const wdF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const mdF = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const dayLabel = (s) => wdF.format(new Date(dayMs(s)));
  const shortDay = (s) => mdF.format(new Date(dayMs(s)));

  /* A day, a week, a month or any range (Hemang, Dec 9, 2026; period.js). This replaces the day-only rule of
     Dec 1, 2026: the Week and Month views removed then were a chart and a log, where this is the same four cards
     totaled over the days chosen, each against its goal times the tracked days in them. */
  const periodLabel = (anchor) => {
    const today = todayCT();
    if (anchor === today) return 'Today, ' + dayLabel(anchor);
    if (anchor === addDays(today, -1)) return 'Yesterday, ' + dayLabel(anchor);
    return dayLabel(anchor) + (anchor.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + anchor.slice(0, 4));
  };

  /* Yesterday by default, which is what Mack asked for: he opens this in the morning to see what moved the day
     before, and today reads near zero at 8am. */
  const st = { per: { key: 'yesterday', from: null, to: null }, cal: false, calMonth: null, open: null };
  /* The days on screen. The first preset is the latest tracked day (yesterday on most mornings, Friday on a Monday);
     weeks and months run through the last day shown and keep their weekend days, since a meeting can fall on one.
     empty: the period has no finished day yet (this week on a Monday). */
  const periodNow = (min) => {
    const P = window.CC_PERIOD;
    const last = lastDay();
    const home = lastSheetDay();
    if (st.per.key === 'yesterday') return { from: home, to: home, empty: false };
    if (st.per.key !== 'custom' && P) return P.fit(P.rangeOf(st.per.key, todayCT(), last), min, last);
    const from = st.per.from || home;
    const to = st.per.to && st.per.to >= from ? st.per.to : from;
    return P ? P.fit({ from, to }, from === to ? null : min, last) : { from, to: to > last ? last : to, empty: false };
  };
  /* Which preset a range is, so the drop-down follows the arrows, the dates and the calendar. */
  const keyFor = (r) => {
    const home = lastSheetDay();
    if (r.from === home && r.to === home) return 'yesterday';
    const k = window.CC_PERIOD ? window.CC_PERIOD.keyOf(r, todayCT(), lastDay()) : 'custom';
    return k === 'yesterday' ? 'custom' : k;
  };
  const setPer = (r) => { st.per = { key: keyFor(r), from: r.from, to: r.to }; };
  const trackedIn = (from, to, ok) => { let c = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (isSheetDay(d) && (!ok || ok(d))) c += 1; return c; };

  /* ---------- data ---------- */
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };
  /* Shruti's and Mack's own log, column P of the 90-day sheet's DAILY TRACKING tab, imported through Nov 30, 2026, then extended through Dec 4, 2026 (Hemang, Dec 6, 2026)
     (Hemang, Dec 1, 2026: "till nov 30 add the names … as it is verified from our team members mack or shruti; if
     there is no text mention that no screen shot shared"). Dataset `sheet_followups`, sealed on the orphan
     `sheet-snapshot` branch: a `{date, day: true}` row for every dated sheet row, so a day the sheet records as None
     reads as zero rather than as not written up, and one row per person named in an entry — `entry` as typed, the
     Zoho `cid` and `mod` where the name resolves (by hand, with the Chief of Staff agent resolving the first names),
     `why` where the bot said what happened to that day's screenshot, and `note` on how the name was matched. A sheet
     entry counts as a follow-up on its own: the team logged it. After the import's last day the notes are the only source. */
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
          /* Awaiting approval in the Chief of Staff bot (dataset cos_pending; Hemang, Dec 4, 2026: count them, marked
             pending). `fresh` is a person the bot has proposed as a new Contact: no Zoho record yet. */
          pending: Boolean(r.Pending),
          fresh: Boolean(r.Pending_New),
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
          /* A follow-up is any message our side sent, answered or not (Mack, Dec 2, 2026 sales call: "one message
             we sent out is a follow up"). So a note counts when the bot tagged it Reach out or Follow-up, and also
             when it is tagged Reply or Meeting but itself shows our side writing: an exact-message note carrying one
             of our messages, or a prose note whose narrative says our side sent something. Asking for a call is
             tagged Meeting, and those were being left out. A note that is not a conversation still never counts. */
          /* Tags decide nothing (Hemang, Dec 3, 2026): an exact note counts when our side has a message in it, a
             prose note when its narrative says our side sent something. */
          out: n.exact ? Boolean(n.logOurs || (n.ourDays && n.ourDays.length)) : eng.isOutbound(n.kind),
          /* A note the bot tagged as ours may not phrase our side as the subject; its first sentence stands in. */
          /* An exact-message note (the bot's body since Dec 2, 2026) has no sentence to pick: its line is our
             side's last message in the note, or theirs with their name when we sent nothing. */
          line: n.exact ? n.logLine : (eng.ourLine && eng.ourLine(n.story)) || (eng.isOutbound(n.kind)
            ? (n.story || '').replace(DATE_OPEN, '').split(/(?<=[.!?])\s+/)[0] || null : null),
        };
      }).filter((n) => n.on);
      cache.notes.forEach((n) => {
        /* Every message our side sends is a follow-up (Mack, Dec 2, 2026 Sales Engine call, 39:20); the first-message
           label is gone (Hemang, Dec 3, 2026). */
        n.fu = n.out ? 'followup' : null;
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
  head.append(title, el('p', 'cc-b2-insight', 'The team’s follow-up log, read from the Chief of Staff bot’s conversation notes in Zoho instead of typed into the 90-day sheet: every B2B partner Mack, Shruti or anyone on the team sent something to each day, and anyone they talk with on LinkedIn who is not in Zoho yet, against the goal of 10 on each day the sheet tracks. Pick a day, a week, a month or any range; the arrows step back and forward.'));
  const bar = el('div', 'cc-spk-bar');
  const owners = el('div', 'cc-pm-owners');
  const stats = el('div', 'cc-spk-stats');
  /* Over more than one day: one line under the cards on how the totals are made. */
  const spanNote = el('p', 'cc-spk-span');
  spanNote.hidden = true;
  /* How far the bot has read each LinkedIn inbox (Shruti, Dec 9, 2026 Sales Engine call: she stopped sending
     screenshots because LinkedIn was said to update on its own, and her inbox had not been read for two days).
     Dataset `b2b_coverage` from the Chief of Staff feed: the last Central-time day each account is fully logged. */
  const covNote = el('p', 'cc-spk-cov');
  covNote.hidden = true;
  const sug = el('div', 'cc-spk-sug');
  const body = el('div', 'cc-spk-body');
  body.setAttribute('aria-live', 'polite');
  const calBox = el('div', 'cc-spk-cal');
  calBox.hidden = true;
  card.append(head, bar, calBox, owners, stats, spanNote, covNote, sug, body);

  const drawCov = (to) => {
    const rows = (dataOf('b2b_coverage') || []).filter((r) => r && r.source === 'linkedin' && /^[a-z]+$/.test(String(r.account || '')))
      .sort((a, b) => String(a.account).localeCompare(String(b.account)));
    covNote.hidden = !rows.length || !to;
    if (covNote.hidden) return;
    const who = (a) => a.charAt(0).toUpperCase() + a.slice(1) + '’s';
    const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? shortDay(d) : null);
    const behind = rows.filter((r) => !day(r.through) || r.through < to).map((r) => who(r.account));
    covNote.replaceChildren(el('b', null, 'LinkedIn read by the bot: '),
      document.createTextNode(rows.map((r) => `${who(r.account)} through ${day(r.through) || 'no day yet'}`).join(', ') + '.'));
    if (behind.length) covNote.append(document.createTextNode(' '), el('span', 'cc-spk-cov-warn',
      `${behind.join(' and ')} LinkedIn ${behind.length === 1 ? 'is' : 'are'} not read through ${shortDay(to)} yet, so a message sent there since then is here only if a screenshot was shared.`));
  };

  /* ---------- the period control ---------- */
  const drawBar = (per, since) => {
    bar.replaceChildren();
    const P = window.CC_PERIOD;
    const last = lastDay();
    const one = per.from === per.to;
    const shape = one ? 'day' : P ? P.shapeOf(per, last) : 'span';
    const unit = { day: 'day', week: 'week', month: 'month' }[shape];
    /* One day steps by tracked day; a week or a month steps by its own length; any other range does not step. */
    const stepTo = (dir) => {
      if (shape === 'day') { const d = sheetDayStep(per.from, dir); return d > last ? null : { from: d, to: d }; }
      return unit && P ? P.step(per, dir, last, since) : null;
    };
    const arrow = (dir, glyph, word) => {
      const to = stepTo(dir);
      const b = btn('cc-spk-step', '', () => { if (to) { setPer(to); render(); } });
      b.append(el('span', 'cc-spk-arrow', glyph));
      b.title = unit ? word + ' one ' + unit : 'Pick one day, a week or a month to step';
      b.setAttribute('aria-label', b.title);
      b.disabled = !to;
      return b;
    };
    /* Forward stops at the last day shown (yesterday, or today when the sheet import covers it). */
    const back = arrow(-1, '‹', 'Back');
    const fwd = arrow(1, '›', 'Forward');
    const days = one ? 0 : trackedIn(per.from, per.to);
    const now = el('p', 'cc-spk-period', per.empty
      ? 'No finished day in this period yet'
      : one ? periodLabel(per.from) : (P ? P.label(per) : dayLabel(per.from) + ' to ' + dayLabel(per.to)) + ' · ' + intF(days) + (days === 1 ? ' tracked day' : ' tracked days'));
    const home = lastSheetDay();
    /* The month at a glance (Hemang, Dec 1, 2026): which tracked days reached the goal and which did not. */
    const calBtn = btn('cc-spk-step cc-spk-calbtn', '', () => {
      st.cal = !st.cal;
      if (st.cal) st.calMonth = per.to.slice(0, 7);
      render();
    });
    calBtn.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true" focusable="false"><rect x="2.5" y="3.5" width="13" height="11.5" rx="1.5"/><path d="M2.5 7.2h13M6 2v3M12 2v3"/><circle cx="6" cy="10" r=".8"/><circle cx="9" cy="10" r=".8"/><circle cx="12" cy="10" r=".8"/><circle cx="6" cy="12.6" r=".8"/><circle cx="9" cy="12.6" r=".8"/></svg>';
    calBtn.title = st.cal ? 'Close the calendar' : 'Show the month: which days reached the goal';
    calBtn.setAttribute('aria-label', calBtn.title);
    calBtn.setAttribute('aria-expanded', String(st.cal));
    bar.append(back, fwd, calBtn);
    if (P) {
      bar.append(P.control({
        id: 'spk', key: st.per.key, from: per.from, to: per.to, min: since || null, max: last,
        first: home === todayCT() ? 'Today' : 'Last working day',
        onPreset: (key) => { st.per = { key, from: per.from, to: per.to }; render(); },
        onDates: (from, to) => { setPer({ from, to }); render(); },
      }));
    } else {
      /* Without period.js: one day at a time, as before. */
      const reset = btn('cc-go cc-spk-reset', 'Latest day', () => { st.per = { key: 'yesterday', from: null, to: null }; render(); });
      reset.disabled = st.per.key === 'yesterday';
      bar.append(reset);
    }
    bar.append(now);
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
  /* Followed up with, against the goal, in one card (Hemang, Dec 1, 2026): the count large, the goal small beside
     it, and the card edged and lit green when the goal is met, red when it is not. A day that carries no goal yet
     stays neutral. */
  /* Each card opens its own list under the cards and closes it again, the way every number on the dashboard opens
     the records behind it (Hemang, Dec 1, 2026: the cards only, the list one click away). */
  const card2 = (key, cls) => {
    const b = btn('cc-spk-stat cc-spk-statbtn' + (cls ? ' ' + cls : ''), '', () => { st.open = st.open === key ? null : key; render(); });
    b.setAttribute('aria-expanded', String(st.open === key));
    if (st.open === key) b.classList.add('cc-spk-stat-on');
    return b;
  };
  const goalStat = (n, goal, noGoalHint, o) => {
    const k = o || { key: 'all', label: 'followed up with', target: DAILY_TARGET, cls: '' };
    const b = card2(k.key, 'cc-spk-goalstat' + (k.cls ? ' ' + k.cls : '') + (goal ? (n >= goal ? ' cc-spk-goal-met' : ' cc-spk-goal-short') : ''));
    const fig = el('strong', 'cc-spk-goalfig');
    fig.append(document.createTextNode(intF(n)), el('span', 'cc-spk-goalof', '/' + intF(goal || k.target)));
    b.append(fig, el('span', 'cc-spk-statlab', k.label));
    if (k.hint) b.append(el('small', null, k.hint));
    /* Kept to the two numbers on screen (Hemang, Dec 1, 2026: as minimal as possible); the status stays in the
       tooltip and for screen readers, and 15/10 against 7/10 already says which side of the goal a day is on. */
    b.title = !goal ? noGoalHint : n >= goal ? 'Goal met' + (n > goal ? ', ' + intF(n - goal) + ' over' : '') : intF(goal - n) + ' short of the goal';
    b.setAttribute('aria-label', intF(n) + ' ' + k.label + ', goal ' + intF(goal || k.target) + '. ' + b.title);
    return b;
  };


  /* Marks a person's name with their Zoho contact id, so rowlinks.js can put the LinkedIn and Zoho icons beside it
     (Mack, Dec 3, 2026). A Lead has no Contacts record, so it is left unmarked. */
  const cidOf = (node, id, mod) => { if (id && (!mod || mod === 'Contacts') && node && node.dataset) node.dataset.cid = String(id); return node; };
  /* A person's name opens their brief where there is one, else their Zoho record, else it is plain text. */
  const nameNode = (n) => {
    if (typeof window.CC_BRIEF === 'function' && n.z) {
      const b = btn('cc-spk-name', n.name, () => window.CC_BRIEF(n.contactId));
      b.title = 'Open ' + n.name + '’s brief';
      return cidOf(b, n.contactId, n.mod);
    }
    return n.z || n.mod ? zLink(n.name, n.mod || 'Contacts', n.contactId) : el('span', null, n.name);
  };
  /* The notes that day that are not follow-ups, so nothing is dropped silently and a misread can be seen. */
  const NOT_COUNTED = { theirs: 'Their message', meeting: 'A meeting or call (listed under Meetings)', other: 'Not a conversation (a CRM screen, report or internal chat)' };
  const notCounted = (list, multi) => {
    const box = el('details', 'cc-spk-skip');
    box.append(el('summary', null, intF(list.length) + (list.length === 1 ? ' other note' : ' other notes') + (multi ? ' in these days' : ' that day') + ', not counted as follow-ups'));
    const ul = el('ul');
    list.forEach((n) => {
      const li = el('li');
      li.append(nameNode(n), document.createTextNode((multi ? ', ' + shortDay(n.on) : '') + ' — ' + (NOT_COUNTED[n.kind] || 'Not a follow-up') + ': '),
        el('span', 'cc-spk-skiptxt', scrub(n.exact ? n.logLine || '' : (n.story || '').replace(DATE_OPEN, '')).slice(0, 180)));
      ul.append(li);
    });
    box.append(ul);
    return box;
  };

  /* ---------- who a person is ---------- */
  /* Dec 17, 2026 (Hemang: "Everything in that section should only be B2B"): the chips below are no longer drawn and
     the lists hold B2B partners only; `segsOf` still says who is B2B. What the chips were, for the record:
     Hemang, Dec 1, 2026: filter the open list by who the person is. B2B partners carry the B2B tag, Founder Network is
     the Relationship Type, as everywhere else on the dashboard; someone with both shows under both. Everyone else lands
     in Not tagged -- ICP and untagged contacts, Leads, and sheet names that match no contact -- so the chips together
     never drop anyone, and All always shows the whole list. The chips filter the list only: the cards and the
     calendar stay the team's overall count against the goal. */
  const segsOf = (x) => {
    const c = (x && x.z && x.z.camps) || [];
    const out = [];
    if (c.includes('rp')) out.push('b2b');
    if (c.includes('fn')) out.push('fn');
    if (!out.length) out.push('none');
    return out;
  };

  /* ---------- the follow-up list ---------- */
  /* Hemang, Dec 1, 2026: the day reads like the sheet's own Follow up B2B cell, one short line per person
     ("sent email to phil on referral"), and the bot's note sits one click away under the name. One entry per person
     per day, so two notes about the same person that day open together. The line is the note's own sentence saying
     what our side did, never a paraphrase. */
  const FU_LABEL = { followup: 'Follow-up' };
  const LEAD_IN = /^(?:on|in|over|via|after|during|since|earlier|later|today|yesterday)\b[^.]*?,\s*(?=(?:we|our side|our team|shruti|mack)\b[^,.]*?\b(?:sent|messaged|emailed|wrote|asked|reminded|followed|nudged|pinged|replied|responded|proposed|offered|shared|told|checked|said|agreed|confirmed|invited|thanked|introduced|called|set up)\b)/i;
  const OPEN = new Set();
  const shortLine = (t) => {
    /* Drop a lead-in clause ("On LinkedIn,", "In a group chat with Wally, Mack, and Shruti,") up to the comma
       after which our side is the subject of a verb, so the line opens on what we did. */
    let x = scrub(String(t || '').replace(LEAD_IN, '')).replace(/\.$/, '');
    x = x.charAt(0).toUpperCase() + x.slice(1);
    return x.length > 120 ? x.slice(0, 117).replace(/\s+\S*$/, '') + '…' : x;
  };
  /* The bot's exact messages, one row each: who, when, and the words. Text only, never linked: the bot's phone filter
     can damage a link inside a message, so a link there is not something to click. */
  const transcript = (n) => {
    const eng = window.CC_NOTES;
    const ol = el('ol', 'cc-spk-msgs');
    n.messages.forEach((m) => {
      const li = el('li', 'cc-spk-msg' + (m.ours ? ' cc-spk-msg-ours' : ''));
      const who = el('span', 'cc-spk-msg-who', m.sender);
      const when = eng && eng.msgWhen ? eng.msgWhen(m) : '';
      li.append(who, el('span', 'cc-spk-msg-when', when), el('span', 'cc-spk-msg-text', scrub(m.text)));
      ol.append(li);
    });
    return ol;
  };
  const noteDetail = (n) => {
    const box = el('div', 'cc-spk-fu-note');
    const meta = [n.out ? (FU_LABEL[n.fu] || 'Sent') + (n.kind === 'meeting' || n.aboutMeeting ? ' (about a meeting)' : n.kind === 'theirs' ? ' (with their reply)' : '') : n.kind === 'meeting' ? 'Meeting' : n.aboutMeeting ? 'Their side (about a meeting)' : 'Their side', dayLabel(n.on)];
    if (n.z && n.z.account) meta.push(n.z.account);
    if (n.z) meta.push(n.z.priority ? 'P' + n.z.priority : 'Priority not set', 'Owner ' + n.owner);
    else meta.push('Not a Zoho contact');
    const chan = window.CC_NOTES && window.CC_NOTES.channelLabel ? window.CC_NOTES.channelLabel(n) : null;
    if (chan) meta.push('From ' + chan);
    box.append(el('p', 'cc-spk-fu-meta', meta.join(' · ')));
    if (n.exact && n.messages && n.messages.length) box.append(transcript(n));
    else box.append(el('p', 'cc-spk-fu-story', scrub((n.story || '').replace(DATE_OPEN, '')) || '—'));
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
    const foot = el('p', 'cc-spk-fu-src', n.pending ? (n.fresh
      ? 'Awaiting approval: the Chief of Staff bot has proposed this person as a new Zoho contact and logged their latest LinkedIn message, '
      : 'Awaiting approval in the Chief of Staff bot, so not in Zoho yet; proposed ') + (stampF(n.filed) || 'at an unknown time') + '. Counted from a snapshot of the approval queue taken Dec 4, 2026. '
      : 'From the Chief of Staff bot’s note, filed ' + (stampF(n.filed) || 'at an unknown time')
      + (n.onSrc === 'filed' ? '; the note names no date, so it is dated by its filing' : '') + '. ');
    if (n.z && typeof window.CC_BRIEF === 'function') foot.append(btn('cc-spk-name', 'Open their brief', () => window.CC_BRIEF(n.contactId)), document.createTextNode(' · '));
    if (n.z) foot.append(zLink('Open in Zoho', 'Contacts', n.contactId));
    box.append(foot);
    return box;
  };
  /* ---------- WhatsApp ---------- */
  /* Shruti, Dec 9, 2026 Sales Engine call: a follow-up sent on WhatsApp the day before was not in the list, because
     this section read only the bot's conversation notes. Dataset `wa_threads` (the bot's WhatsApp notes in Zoho, one
     row per thread per person; loader in follow-rank.js) is read too: a person counts on each Central-time day our
     side wrote to them there. In a one-to-one chat any message from our side counts. In a group chat a message is
     to everyone in it, and the bot files community and committee groups on the people in them, so a day counts
     only when one of our messages that day names the person by first name. Internal team threads never count. A
     message the phone recorded with no time zone is placed on the day it carries. The thread keeps its newest 40
     messages, so only recent days can come from here. */
  const waCache = { src: null, people: null, by: new Map() };
  const waDays = () => {
    const rows = dataOf('wa_threads');
    if (!rows || !rows.length || !cache.by) return new Map();
    if (waCache.src === rows && waCache.people === cache.by) return waCache.by;
    const by = new Map();
    rows.forEach((t) => {
      if (!t || t.internal || !t.zid || (t.mod && t.mod !== 'Contacts') || !Array.isArray(t.msgs)) return;
      const zid = String(t.zid);
      const z = cache.by.get(zid);
      if (!z) return;
      const first = String(z.first || z.name || '').trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}'-]/gu, '');
      const named = first.length >= 3 ? new RegExp('(^|[^\\p{L}])' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^\\p{L}])', 'iu') : null;
      const days = new Map();
      t.msgs.forEach((m) => {
        const at = String((m && m.at) || '');
        const exact = m.exact != null ? Boolean(m.exact) : /T/.test(at);
        const ms = exact ? Date.parse(at) : NaN;
        const on = exact ? (Number.isFinite(ms) ? ctDay(ms) : null) : (/^\d{4}-\d{2}-\d{2}/.test(at) ? at.slice(0, 10) : null);
        if (!on) return;
        if (!days.has(on)) days.set(on, []);
        days.get(on).push({ side: m.side, by: m.by || null, text: m.t || null, t: exact ? ms : null });
      });
      days.forEach((msgs, on) => {
        const ours = msgs.filter((m) => m.side === 'ours');
        if (!ours.length) return;
        const group = Boolean(t.group) || !t.one;
        const toThem = group ? ours.filter((m) => m.text && named && named.test(m.text)) : ours.filter((m) => m.text);
        if (group && !toThem.length) return;
        const key = on + '|' + zid;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push({ on, chat: t.chat || '', group, msgs, them: first || z.name, line: toThem.length ? toThem[toThem.length - 1].text : null });
      });
    });
    waCache.src = rows; waCache.people = cache.by; waCache.by = by;
    return by;
  };
  /* ---------- email ---------- */
  /* ---------- people not in Zoho ---------- */
  /* Hemang, Dec 22, 2026: the Chief of Staff bot lists everyone Mack or Shruti talks with on LinkedIn who has no Zoho
     Contact or Lead (dataset non_zoho, from its non_zoho_people). A message our side sent one of them is a follow-up on
     the Central-time day it went, and their first reply after our first message is a new two-way conversation, both
     counted toward the goals and marked not in Zoho. Rows the bot calls personal or teammate, and company pages, are
     listed on the card below but never counted. Only each message's time, direction and inbox are here; the words
     load when someone opens the conversation (nonzoho.js). For a row the bot added when it asked the team to add the
     person (not_in_zoho_when_seen), the times are when it asked, not when anyone wrote: checked against Mack's and
     Shruti's Dec 21, 2026 exports, Mack's 45 such rows read Dec 2 or 3 while the real last messages were Nov 10 to 30,
     and Shruti's 4 read Dec 18 while theirs were 2017 to 2022. So those rows never count (Hemang, Dec 22, 2026). */
  const nzCounts = (r) => r && (r.category === 'work' || r.category === 'unknown') && r.reason !== 'company_page' && r.reason !== 'not_in_zoho_when_seen';
  const NZ_INBOX = { mack: 'Mack’s inbox', shruti: 'Shruti’s inbox' };
  const nzCache = { rows: null, by: new Map(), list: [] };
  const nzDays = () => {
    const rows = dataOf('non_zoho') || [];
    if (nzCache.rows === rows) return nzCache.by;
    const by = new Map();
    const list = [];
    rows.forEach((r) => {
      if (!nzCounts(r) || !Array.isArray(r.m)) return;
      const msgs = r.m.map(([at, dir, acct]) => ({ t: Date.parse(at), dir, acct })).filter((x) => Number.isFinite(x.t) && x.t <= Date.now()).sort((a, b) => a.t - b.t);
      list.push({ r, msgs });
      msgs.forEach((x) => {
        const on = ctDay(x.t);
        const k = on + '|' + r.key;
        if (!by.has(k)) by.set(k, { on, r, msgs: [] });
        by.get(k).msgs.push(x);
      });
    });
    nzCache.rows = rows; nzCache.by = by; nzCache.list = list;
    return by;
  };
  const nzAccts = (msgs) => [...new Set(msgs.map((x) => NZ_INBOX[x.acct]).filter(Boolean))];
  const nzLine = (e) => {
    const ours = e.msgs.filter((x) => x.dir === 'out');
    const where = nzAccts(ours).join(' and ');
    return `Messaged them on LinkedIn${where ? ' from ' + where : ''}${ours.length > 1 ? ' (' + intF(ours.length) + ' messages)' : ''}`;
  };
  const nzBlock = (e) => {
    const box = el('div', 'cc-spk-fu-note');
    const approx = e.r.reason === 'not_in_zoho_when_seen';
    box.append(el('p', 'cc-spk-fu-meta', ['LinkedIn', dayLabel(e.on), 'Not in Zoho', e.r.company || 'Company unknown'].join(' · ')));
    const ol = el('ol', 'cc-spk-msgs');
    e.msgs.forEach((x) => {
      const li = el('li', 'cc-spk-msg' + (x.dir === 'out' ? ' cc-spk-msg-ours' : ''));
      li.append(el('span', 'cc-spk-msg-who', x.dir === 'out' ? 'Our side' : e.r.name), el('span', 'cc-spk-msg-when', timeFmt.format(new Date(x.t)) + ' CT' + (approx ? ' (when the bot saw it)' : '')),
        el('span', 'cc-spk-msg-text', NZ_INBOX[x.acct] || 'Inbox unknown'));
      ol.append(li);
    });
    box.append(ol);
    const foot = el('p', 'cc-spk-fu-src', (e.r.detail || 'The Chief of Staff bot found no Zoho record for them.') + ' ');
    if (window.CC_NZ && typeof window.CC_NZ.open === 'function') foot.append(btn('cc-spk-name', 'Open the conversation', () => window.CC_NZ.open(e.r.key)));
    box.append(foot);
    return box;
  };
  /* Hemang, Dec 17, 2026 (Dec 16 Sales Engine call: two follow-ups on the team's sheet that day were emails, and this
     section read none): an email our side sent a B2B partner is a follow-up on the Central-time day it went, once
     per person per day like every other channel. Dataset `mail_days` is worked out at the build from the team
     mailboxes in the Chief of Staff feed (scripts/feed_derive.mjs `mailDays`): the person, the day, how many, and
     whose mailbox wrote the last one. A mailing to more than three outside people and an invite with no words of
     its own are left out there. The words of an email never reach the page. */
  const mailCache = { rows: null, by: new Map() };
  const mailDays = () => {
    const rows = dataOf('mail_days') || [];
    if (mailCache.rows === rows) return mailCache.by;
    const by = new Map();
    rows.forEach((r) => { if (r && r.zid && /^\d{4}-\d{2}-\d{2}$/.test(String(r.day))) by.set(String(r.day) + '|' + String(r.zid), { on: String(r.day), n: Number(r.n) || 1, by: r.by ? String(r.by) : null }); });
    mailCache.rows = rows; mailCache.by = by;
    return by;
  };
  /* `by` is a teammate's first name, or a shared mailbox's short name ("info@"). */
  const mailFrom = (m) => (!m.by ? '' : /@$/.test(m.by) ? 'the ' + m.by + ' mailbox' : m.by);
  const mailLine = (m) => `${!m.by ? 'Our side emailed them' : /@$/.test(m.by) ? 'Emailed from ' + mailFrom(m) : m.by + ' emailed them'}${m.n > 1 ? ' (' + intF(m.n) + ' emails)' : ''}`;
  const mailBlock = (m) => {
    const box = el('div', 'cc-spk-fu-note');
    box.append(el('p', 'cc-spk-fu-meta', ['Email', dayLabel(m.on), m.n > 1 ? intF(m.n) + ' emails' : '1 email'].concat(m.by ? ['from ' + mailFrom(m)] : []).join(' · ')));
    box.append(el('p', 'cc-spk-fu-src', 'From the team mailboxes. Only the day and the sender are kept; the words of an email are not on the dashboard.'));
    return box;
  };
  /* The one-line entry: our side's last worded WhatsApp message to them that day. In a group chat that is the last
     one naming them, since a later message in the same chat can be meant for someone else (Dec 9, 2026: a note of
     thanks to a third person was shown as the follow-up). */
  const waLine = (it) => {
    const lines = (it.wa || []).map((w) => w.line).filter(Boolean);
    if (lines.length) return lines[lines.length - 1];
    const ours = (it.wa || []).flatMap((w) => w.msgs).filter((m) => m.side === 'ours' && m.text);
    return ours.length ? ours[ours.length - 1].text : null;
  };
  /* A follow-up a teammate marked as sent (marks.js): who, the channel and when it was marked. Never the words. */
  const markedLine = (m) => `${m.by} wrote to them on ${m.channel === 'In person' ? 'a visit in person' : m.channel === 'Other' ? 'another channel' : m.channel === 'Call' ? 'a call' : m.channel}`;
  const markedBlock = (m) => {
    const box = el('div', 'cc-spk-fu-note');
    box.append(el('p', 'cc-spk-fu-meta', ['Marked sent', dayLabel(m.day), m.channel, 'by ' + m.by].join(' · ')));
    box.append(el('p', 'cc-spk-fu-src', `${m.by} marked this on the dashboard${stampF(m.at) ? ' ' + stampF(m.at) : ''}. Nothing here read the message itself, so it counts on the team’s word; once the bot files a note for that day it shows beside this.`));
    return box;
  };
  const waBlock = (w) => {
    const box = el('div', 'cc-spk-fu-note');
    box.append(el('p', 'cc-spk-fu-meta', ['WhatsApp', dayLabel(w.on)].concat(w.group ? ['Group chat' + (w.chat ? ': ' + scrub(w.chat) : '')] : ['One-to-one chat']).join(' · ')));
    const ol = el('ol', 'cc-spk-msgs');
    w.msgs.forEach((m) => {
      const li = el('li', 'cc-spk-msg' + (m.side === 'ours' ? ' cc-spk-msg-ours' : ''));
      const who = m.side === 'ours' ? m.by || 'Our side' : m.side === 'theirs' ? w.them : 'Someone else in the chat';
      li.append(el('span', 'cc-spk-msg-who', who), el('span', 'cc-spk-msg-when', m.t != null ? timeFmt.format(new Date(m.t)) + ' CT' : 'Time not recorded'),
        el('span', 'cc-spk-msg-text', m.text ? scrub(m.text) : 'A photo, file or other message with no words'));
      ol.append(li);
    });
    box.append(ol, el('p', 'cc-spk-fu-src', 'From the Chief of Staff bot’s WhatsApp note in Zoho.'));
    return box;
  };
  /* The name in a list opens that person's brief, like every name on the dashboard (Hemang, Dec 9, 2026); the rest of
     the line still opens the notes behind the entry. Someone with no Zoho contact keeps a plain name. */
  const whoNode = (it) => {
    if (it.z && it.contactId && (!it.mod || it.mod === 'Contacts') && typeof window.CC_BRIEF === 'function') {
      const b = btn('cc-spk-fu-name cc-spk-fu-brief', it.name, (e) => { e.preventDefault(); e.stopPropagation(); window.CC_BRIEF(String(it.contactId)); });
      b.title = 'Open ' + it.name + '’s brief';
      return cidOf(b, it.contactId, it.mod);
    }
    return cidOf(el('span', 'cc-spk-fu-name', it.name), it.contactId, it.mod);
  };
  /* The bot dates a note by the conversation, and a LinkedIn note carries every message since the previous one, so the
     note behind a sheet entry can land a day or two either side of the day the sheet lists. Notes on that person within
     NEAR_DAYS of the sheet's day, nearest first (Hemang, Dec 2, 2026: entries read "no screenshot" when one was sent). */
  const NEAR_DAYS = 3;
  let notesNow = [];
  const nearNotes = (it) => {
    if (!it.contactId) return [];
    const id = String(it.contactId);
    const lo = addDays(it.on, -NEAR_DAYS);
    const hi = addDays(it.on, NEAR_DAYS);
    const dist = (d) => Math.abs(Date.parse(d + 'T12:00:00Z') - Date.parse(it.on + 'T12:00:00Z'));
    return notesNow.filter((n) => String(n.contactId) === id && n.on >= lo && n.on <= hi && n.on !== it.on)
      .sort((a, b) => dist(a.on) - dist(b.on) || String(a.on).localeCompare(String(b.on)));
  };
  /* A sheet entry with no note that day: the bot's note on them from a nearby day when there is one, otherwise say no
     screenshot was shared, and what the bot said about that day's screenshot if anything. */
  const noShot = (it) => {
    const near = nearNotes(it);
    if (near.length) {
      const wrap = el('div', 'cc-spk-fu-near');
      const days = [...new Set(near.map((n) => n.on))].map(shortDay);
      wrap.append(el('p', 'cc-spk-fu-src', 'Listed on the 90-day sheet ' + dayLabel(it.on) + '. The bot’s note on them is dated ' + days.join(' and ') + ', the day the messages in it carry.'));
      near.forEach((n) => wrap.append(noteDetail(n)));
      return wrap;
    }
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
  /* Over more than one day a list is cut into its days, newest first, each under its own date and count. */
  const dayGroups = (entries, multi) => {
    if (!multi) return [[null, entries]];
    const m = new Map();
    entries.slice().sort(byDayThen).forEach((it) => { if (!m.has(it.on)) m.set(it.on, []); m.get(it.on).push(it); });
    return [...m];
  };
  const dayHead = (on, n) => el('h4', 'cc-spk-dayhead', dayLabel(on) + ' (' + intF(n) + ')');
  const byDayThen = (a, b) => String(b.on).localeCompare(String(a.on)) || String(a.name).localeCompare(String(b.name));
  const fuList = (title, entries, emptyText, onClose, multi) => {
    const box = el('section', 'cc-spk-group cc-spk-drill');
    const head = el('div', 'cc-spk-fuhead');
    head.append(el('h3', 'cc-spk-gtitle', title + ' (' + intF(entries.length) + ')'));
    const tools = el('div', 'cc-spk-futools');
    head.append(tools);
    if (onClose) tools.append(btn('cc-go cc-spk-close', 'Close', onClose));
    box.append(head);
    if (!entries.length) { box.append(el('p', 'cc-empty', emptyText)); return box; }
    /* Back to the plain list (Hemang, Dec 1, 2026): closes every open note. Disabled while none is open. */
    const reset = btn('cc-go cc-spk-fureset', 'Reset view', () => {
      box.querySelectorAll('.cc-spk-fu details[open]').forEach((d) => { d.open = false; });
      OPEN.clear();
      reset.disabled = true;
    });
    const sync = () => { reset.disabled = !box.querySelector('.cc-spk-fu > li > details[open]'); };
    tools.prepend(reset);
    const row = (it) => {
      const li = el('li');
      const d = el('details');
      d.open = OPEN.has(it.key);
      d.addEventListener('toggle', () => { if (d.open) OPEN.add(it.key); else OPEN.delete(it.key); sync(); });
      const sm = el('summary');
      sm.append(whoNode(it));
      const wa = it.wa || [];
      /* The team's own words when the sheet has the entry, the note's sentence otherwise, else our WhatsApp message. */
      const noted = it.notes.some((n) => n.out);
      const line = it.line ? it.line : it.sheet.length ? it.sheet.map((r) => r.entry).filter((v, k, a) => a.indexOf(v) === k).join('; ')
        : (noted || !wa.length ? it.notes.map((n) => n.line).find(Boolean) : null) || waLine(it) || it.notes.map((n) => n.line).find(Boolean)
          || (it.nz && it.nz.length && !(it.mail || []).length && !(it.marked || []).length ? nzLine(it.nz[0]) : null);
      if (line) sm.append(document.createTextNode(' — ' + shortLine(line)));
      if (it.tail) sm.append(el('span', 'cc-spk-first', ' (' + it.tail + ')'));
      if (wa.length) sm.append(el('span', 'cc-spk-first', noted || it.sheet.length ? ' (also on WhatsApp)' : ' (WhatsApp)'));
      const marked = it.marked || [];
      const mails = it.mail || [];
      const nzs = it.nz || [];
      if (nzs.length && (noted || it.sheet.length || wa.length)) sm.append(el('span', 'cc-spk-first', ' (also on LinkedIn)'));
      const onlyMail = mails.length && !noted && !it.sheet.length && !wa.length;
      if (onlyMail && !line) sm.append(document.createTextNode(' — ' + mailLine(mails[0])));
      if (mails.length) sm.append(el('span', 'cc-spk-first', onlyMail ? ' (email)' : ' (also by email)'));
      const onlyMarked = marked.length && !noted && !it.sheet.length && !wa.length && !mails.length;
      if (onlyMarked && !line) sm.append(document.createTextNode(' — ' + markedLine(marked[0])));
      if (marked.length) sm.append(el('span', 'cc-spk-first', onlyMarked ? ' (marked sent, no note yet)' : ' (also marked sent)'));
      if (!it.notes.length && !wa.length && !marked.length && !mails.length && !nzs.length && !nearNotes(it).length) sm.append(el('span', 'cc-spk-first', ' (no screenshot)'));
      if (it.notes.some((n) => n.priority === 'urgent')) sm.append(document.createTextNode(' '), el('span', 'cc-spk-pri cc-spk-pri-urgent', 'Urgent'));
      /* A call with them the same day is the latest conversation, so its Fireflies summary leads (Hemang, Dec 2, 2026). */
      d.append(sm, ...ffFor(it.on, it.contactId).map(ffBlock), ...it.notes.map(noteDetail), ...wa.map(waBlock), ...mails.map(mailBlock), ...marked.map(markedBlock), ...nzs.map(nzBlock), ...(!it.notes.length && (it.sheet.length || (!wa.length && !marked.length && !mails.length && !nzs.length)) ? [noShot(it)] : []));
      li.append(d);
      return li;
    };
    dayGroups(entries, multi).forEach(([on, list]) => {
      if (on) box.append(dayHead(on, list.length));
      const ul = el('ul', 'cc-spk-fu');
      list.forEach((it) => ul.append(row(it)));
      box.append(ul);
    });
    reset.disabled = !entries.some((it) => OPEN.has(it.key));
    return box;
  };
  /* One item per person per day: our side's notes, that person's other notes the same day, and the sheet's entries
     for them. An item exists where a note says our side sent something or the sheet lists the person. */
  const itemsOf = (all, sheet, wa, sent, mail, nz) => {
    const items = new Map();
    const add = (on, key, base) => {
      if (!items.has(key)) items.set(key, { key, on, name: base.name, contactId: base.contactId || null, z: base.z || null, mod: base.mod || null, owner: base.owner, notes: [], sheet: [], wa: [], marked: [], mail: [], nz: [], fu: null });
      return items.get(key);
    };
    all.forEach((n) => { if (n.out && isSheetDay(n.on)) add(n.on, n.on + '|' + personKey(n), n).notes.push(n); });
    /* A WhatsApp message from our side is a follow-up like any other (Shruti, Dec 9, 2026 Sales Engine call). */
    if (wa) wa.forEach((list, key) => {
      const [on, zid] = key.split('|');
      const z = cache.by ? cache.by.get(zid) || null : null;
      if (!z || !isSheetDay(on)) return;
      add(on, on + '|id:' + zid, { name: z.name, contactId: zid, z, owner: z.assigned || 'Not assigned' }).wa.push(...list);
    });
    /* A message a teammate marked as sent on a channel nothing here reads (marks.js, Hemang, Dec 10, 2026) is a
       follow-up on the day it names: who, the day and the channel, on the team's word, with no note behind it. */
    if (sent) sent.forEach((m) => {
      const z = cache.by ? cache.by.get(String(m.zid)) || null : null;
      if (!z || !isSheetDay(m.day)) return;
      add(m.day, m.day + '|id:' + m.zid, { name: z.name, contactId: String(m.zid), z, owner: z.assigned || 'Not assigned' }).marked.push(m);
    });
    /* An email our side sent them (dataset mail_days; Hemang, Dec 17, 2026). */
    if (mail) mail.forEach((m, key) => {
      const zid = key.split('|')[1];
      const z = cache.by ? cache.by.get(zid) || null : null;
      if (!z || !isSheetDay(m.on)) return;
      add(m.on, m.on + '|id:' + zid, { name: z.name, contactId: zid, z, owner: z.assigned || 'Not assigned' }).mail.push(m);
    });
    /* A LinkedIn message our side sent someone not in Zoho (dataset non_zoho; Hemang, Dec 22, 2026). Keyed by name,
       so it joins a new contact the bot has proposed for approval under the same name instead of counting twice. */
    if (nz) nz.forEach((e) => {
      if (!isSheetDay(e.on) || !e.msgs.some((x) => x.dir === 'out')) return;
      add(e.on, e.on + '|name:' + String(e.r.name).toLowerCase(), { name: e.r.name, contactId: null, z: null, owner: 'Not in Zoho' }).nz.push(e);
    });
    if (sheet) sheet.entries.forEach((r) => {
      const on = String(r.date).slice(0, 10);
      if (!isSheetDay(on)) return;
      const z = r.cid && cache.by ? cache.by.get(String(r.cid)) || null : null;
      const key = on + '|' + (r.cid ? 'id:' + r.cid : 'name:' + String(r.name).toLowerCase());
      add(on, key, { name: (z && z.name) || r.name, contactId: r.cid, z, mod: r.mod, owner: (z && z.assigned) || 'Not assigned' }).sheet.push(r);
    });
    all.forEach((n) => { if (!n.out) { const it = items.get(n.on + '|' + personKey(n)); if (it) it.notes.push(n); } });
    items.forEach((it) => {
      const o = it.notes.find((n) => n.out); it.fu = o ? o.fu : 'followup';
      /* Counted, but said plainly: every note behind the entry is still waiting in the bot's approval queue. */
      if (it.notes.length && it.notes.every((n) => n.pending)) it.tail = it.notes.some((n) => n.fresh) ? 'not in Zoho yet, awaiting approval' : 'awaiting approval';
      else if (it.nz.length && !it.z) it.tail = 'not in Zoho';
    });
    return items;
  };
  const daysOf = (items) => {
    const m = new Map();
    items.forEach((it) => { if (!m.has(it.on)) m.set(it.on, new Map()); m.get(it.on).set(it.key, it); });
    return m;
  };
  const byItem = (a, b) => b.on.localeCompare(a.on) || String(a.name).localeCompare(String(b.name));

  /* ---------- meetings ---------- */
  /* Mack, Dec 1, 2026 sales call (52:00): the Lori meeting had the bot's write-up but did not show here, because a
     meeting is not a follow-up. Hemang the same night: meetings get a card of their own, from the bot's notes and
     the calendars together, and they never count toward the goal of 10 — the follow-up metric stays contacts we sent
     something to. One entry per person per day, from the calendars, with the bot's write-up attached:
       - a conversation note the bot tagged [Meeting], joined to the calendar entry that day (see below);
       - a Zoho Event linked to the contact whose start has passed, Completed or not — most held meetings are never
         marked (Dec 1, 2026: all three that day were blank), so status is shown, not used as a gate;
       - a past, uncancelled meeting on a team Outlook calendar (b2b_cal) and a Fireflies recording marked held
         (b2b_ff) — both cover B2B prospects only, and the list says so.
     A meeting with no note says the bot has no write-up, so a missing screenshot is visible rather than silent.

     Dec 17, 2026 (Hemang, after the Dec 16 Sales Engine call found people listed here who were never met):
       - B2B partners only, like everything else in this section;
       - the same rule as Pipeline movement (mtg_people in b2b-today.js): a meeting counts when a team-calendar
         entry that was not cancelled has passed, or a recording of MIN_CALL_MIN minutes or more exists, or Zoho says
         Completed. A past Zoho meeting that nothing else confirms is listed as not counted, with the button that
         says it did take place; a stale booking no longer reads as a meeting;
       - a day whose only recording is short and one-sided is a no-show (marks.js, dataset call_solo). */
  const ctDay = (t) => dayFmt.format(new Date(t));
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' });
  const SRC_ORDER = ['Zoho', 'Outlook', 'Fireflies'];
  const MIN_CALL_MIN = 5;
  const isB2B = (id) => { const z = id && cache.by ? cache.by.get(String(id)) : null; return Boolean(z && (z.camps || []).includes('rp')); };
  const meetingsIn = (all, from, to, withGone) => {
    const m = new Map();
    const now = Date.now();
    const add = (on, contactId, name) => {
      const key = on + '|' + (contactId ? 'id:' + contactId : 'name:' + String(name).toLowerCase());
      if (!m.has(key)) {
        const z = contactId && cache.by ? cache.by.get(String(contactId)) || null : null;
        m.set(key, { key: 'm|' + key, on, name: (z && z.name) || name || 'Someone', contactId: contactId || null, z, notes: [], cal: [] });
      }
      return m.get(key);
    };
    const past = (t) => Number.isFinite(t) && t <= now;
    (dataOf('meetings') || []).forEach((r) => {
      const t = Date.parse(r.Start_DateTime);
      if (!r.Who_Id_id || !past(t) || !isB2B(r.Who_Id_id)) return;
      const on = ctDay(t);
      if (on < from || on > to) return;
      add(on, String(r.Who_Id_id), r.Who_Id).cal.push({ src: 'Zoho', t, title: r.Event_Title || null, done: r.Meeting_Status === 'Completed', mode: r.Meet_Mode || null, place: r.Venue || null });
    });
    /* which person-days the bot's own calendar list speaks for; the build's list for everyone fills the rest, as in mtg_people */
    const calSeen = new Set();
    (dataOf('b2b_cal') || []).forEach((r) => {
      const t = Date.parse(r.at);
      if (r.at && r.Zoho_Id && Number.isFinite(t)) calSeen.add(String(r.Zoho_Id) + '|' + ctDay(t));
      if (!r.at || !r.Zoho_Id || !past(t) || r.cancelled === true || r.cancelled === 'true' || !isB2B(r.Zoho_Id)) return;
      const on = ctDay(t);
      if (on < from || on > to) return;
      add(on, String(r.Zoho_Id), null).cal.push({ src: 'Outlook', t, cals: r.cals || '', mode: r.mode === 'online' || r.mode === 'in_person' ? r.mode : null, place: r.mode === 'in_person' && r.place ? String(r.place) : null });
    });
    (dataOf('meet_days') || []).forEach((r) => {
      const t = Date.parse(r.at);
      if (!r.zid || !past(t) || r.day < from || r.day > to || calSeen.has(String(r.zid) + '|' + r.day) || !isB2B(r.zid)) return;
      add(r.day, String(r.zid), null).cal.push({ src: 'Outlook', t, cals: r.cals || '', mode: null, place: null });
    });
    /* Fireflies' own summary of each recorded call, for every Zoho contact on it (dataset ff_summaries, from the daily
       scheduled task in scripts/ff_summaries_task.md). b2b_ff only says a B2B prospect was on a call, so it adds an
       entry only where no summarised call already stands for that person that day. */
    ffByDay().forEach((list, key) => {
      const [on, zid] = key.split('|');
      if (on < from || on > to || !isB2B(zid)) return;
      /* a recording of a few minutes is a call that never started; it is not evidence of a meeting */
      const real = list.filter((r) => { const mins = Number(r.mins); return !(mins > 0 && mins < MIN_CALL_MIN); });
      if (!real.length) return;
      const it = add(on, zid, null);
      real.forEach((r) => it.cal.push({ src: 'Fireflies', t: r.t, title: r.title, ff: r }));
    });
    /* which person-days the Fireflies list has a row for, held or not: there its own flag decides */
    const ffSeen = new Set();
    (dataOf('b2b_ff') || []).forEach((r) => {
      const t = Date.parse(r.at);
      if (r.Zoho_Id && Number.isFinite(t)) ffSeen.add(String(r.Zoho_Id) + '|' + ctDay(t));
      if (!r.Zoho_Id || !past(t) || !(r.held === true || r.held === 'true') || !isB2B(r.Zoho_Id)) return;
      const on = ctDay(t);
      if (on < from || on > to) return;
      const it = add(on, String(r.Zoho_Id), null);
      if (!it.cal.some((c) => c.src === 'Fireflies')) it.cal.push({ src: 'Fireflies', t });
    });
    /* A call the build tied to this person by its own match (dataset call_days, scripts/feed_derive.mjs): the two
       lists above find someone by the email on their Zoho record, so a partner who joined from another address had no
       recording here (Dec 17, 2026). It fills gaps only, as in mtg_people. */
    (dataOf('call_days') || []).forEach((r) => {
      const t = Date.parse(r.at);
      if (!r.zid || !past(t) || !isB2B(r.zid)) return;
      const on = ctDay(t);
      if (on < from || on > to || ffSeen.has(String(r.zid) + '|' + on)) return;
      const it = add(on, String(r.zid), null);
      if (!it.cal.some((c) => c.src === 'Fireflies')) it.cal.push({ src: 'Fireflies', t });
    });
    /* The bot's [Meeting] tag marks a conversation *about* a meeting, not one that took place: it is applied when a
       call is set, confirmed, moved or held (measured Dec 2, 2026: 126 of 387 notes carry it and 93 of those are our
       side asking for or scheduling a call). So a calendar entry or a recording is the only evidence that a meeting
       happened, and a meeting note joins the entry for that person that day; it never stands on its own (Hemang,
       Dec 2, 2026). The wording test this replaced read quoted messages once the bot began filing exact messages,
       where “are you free for a call with us” is not a meeting. The cost, accepted: a meeting in person with no
       calendar entry and no recording does not show. */
    all.forEach((n) => {
      if (!(n.kind === 'meeting' || n.aboutMeeting) || n.on < from || n.on > to) return;
      const key = n.on + '|' + (n.contactId ? 'id:' + n.contactId : 'name:' + String(n.name).toLowerCase());
      if (m.has(key)) add(n.on, n.contactId, n.name).notes.push(n);
    });
    /* A meeting that did not take place is not a meeting (marks.js; Dec 9, 2026 Sales Engine call: a partner who never
       joined showed as met). `gone` says why; such a day is returned only to the caller that lists them. */
    const out = [...m.values()].filter((it) => it.name !== 'Someone' || it.notes.length);
    const M = window.CC_MARKS;
    out.forEach((it) => {
      it.gone = window.CC_MEET_VOID && it.contactId
        ? window.CC_MEET_VOID(it.contactId, it.on, { zoho: it.cal.some((c) => c.src === 'Zoho' && c.done), fireflies: it.cal.some((c) => c.src === 'Fireflies') }) : null;
      /* only Zoho holds it, and Zoho does not say Completed: nothing confirms it took place */
      const confirmed = it.cal.some((c) => c.src === 'Outlook' || c.src === 'Fireflies' || (c.src === 'Zoho' && c.done));
      if (!it.gone && !confirmed && !(M && typeof M.get === 'function' && it.contactId && M.get('meeting_held', it.contactId + '|' + it.on))) it.gone = { why: 'unconfirmed' };
    });
    return withGone ? out : out.filter((it) => !it.gone);
  };
  /* ---------- new two-way conversations ---------- */
  /* Hemang, Dec 2, 2026 (Mack's daily question to Shruti: which two new people did you start talking with): how many
     new people wrote back that day, against 2 a tracked day. Not how many were messaged. The rule is the engine's
     `firstTwoWay` (a person counts once, on the first day they write after our side has), narrowed here by Hemang's
     answers: B2B partners only, whoever owns them; new people only, so someone who had already met us (a calendar
     entry or a recording before that day) is an existing relationship and is left out; a prose [Meeting] note never
     counts; teammates and the bot's “unidentified contact” are skipped. A reply on a day the sheet does not track
     (a weekend, a holiday) rolls forward to the next tracked day, and the row says when it really came. */
  const TWO_TARGET = 2;
  /* Meetings against a daily goal (Hemang, Dec 9, 2026): 2 online and 1 in person each tracked day, green at the
     goal and red under it like the first two cards. Meetings come from the calendars and recordings, not the bot's
     write-up, so the goal applies on every tracked day up to yesterday. A meeting whose kind is not known counts
     toward neither. */
  const MEET_ON_TARGET = 2;
  const MEET_IN_TARGET = 1;
  const TWO_START = '2026-11-02';
  const OWN_ACCT = /tech ?transpire|true ?lean|akhani/i;
  /* Two people to start a conversation with today (Hemang, Dec 2, 2026: "i want 2 names everyday", so Shruti has
     somewhere to start). The pool is B2B partners at Priority 3 or 5 we are connected with on LinkedIn, so a message
     can go today, who have no conversation note, no meeting and no place on the sheet's two-way list, and are not Do
     Not Contact. Newest in Zoho first, Priority 3 before 5. The pair steps two down the list each tracked day, so the
     names change daily even when nobody acts, and anyone who gets a note drops out by themselves. It is always about
     today, whichever day the section is showing. */
  const SUG_START = '2026-12-02';
  const suggestOf = (all) => {
    const people = dataOf('qa_contact_rows');
    if (!people) return [];
    const noted = new Set(all.map((n) => String(n.contactId)));
    const sh = twoSheet();
    if (sh) sh.entries.forEach((r) => { if (r.cid) noted.add(String(r.cid)); });
    const pool = people.filter((z) => (z.camps || []).includes('rp') && !z.dnc && !z.staff && (z.priority === '3' || z.priority === '5')
      && !z.assigned && !z.meetings && !noted.has(String(z.id)) && z.name && z.name !== '—');
    pool.sort((a, b) => String(b.created || '').slice(0, 10).localeCompare(String(a.created || '').slice(0, 10))
      || Number(a.priority) - Number(b.priority) || String(a.name).localeCompare(String(b.name)) || String(a.id).localeCompare(String(b.id)));
    if (pool.length <= 2) return pool;
    let k = 0;
    for (let d = SUG_START; d < todayCT(); d = addDays(d, 1)) if (isSheetDay(d)) k += 1;
    const at = (k * 2) % pool.length;
    return [pool[at], pool[(at + 1) % pool.length]];
  };
  const drawSug = (all) => {
    const picks = suggestOf(all);
    sug.hidden = !picks.length;
    if (!picks.length) { sug.replaceChildren(); return; }
    const p = el('p', 'cc-spk-sugline');
    p.append(el('b', null, 'Start a conversation today: '));
    picks.forEach((z, i) => {
      if (i) p.append(document.createTextNode(' · '));
      const open = cidOf(typeof window.CC_BRIEF === 'function' ? btn('cc-spk-name', z.name, () => window.CC_BRIEF(z.id)) : zLink(z.name, 'Contacts', z.id), z.id);
      p.append(open, document.createTextNode([z.title, z.account].filter(Boolean).length ? ', ' + [z.title, z.account].filter(Boolean).join(' at ') : ''),
        el('span', 'cc-spk-first', ' (P' + z.priority + ', ' + (z.li === 'Connected' ? 'connected on LinkedIn' : z.li === 'Requested' ? 'LinkedIn request pending' : z.li ? 'LinkedIn: ' + z.li : 'send a LinkedIn request first') + ')'));
    });
    sug.replaceChildren(p, el('p', 'cc-spk-sugnote', 'Two B2B partners with no owner in Zoho and no conversation on record. New names each tracked day.'));
  };
  /* Dataset `sheet_twoway`, sealed beside `sheet_followups` in sheet.sealed.json: a `{date, day: true}` row for every
     sheet row that was filled in, and one row per name listed (`entry` as typed, `name`, and the Zoho `cid` where the
     name resolved, with `note` on how). */
  const twoSheet = () => {
    const rows = dataOf('sheet_twoway');
    if (!rows || !rows.length) return null;
    const through = rows.filter((r) => r.day).map((r) => String(r.date).slice(0, 10)).sort().pop() || null;
    if (!through) return null;
    return { through, entries: rows.filter((r) => !r.day && r.date && r.name).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.i || 0) - (b.i || 0)) };
  };
  const twoWayOf = (all) => {
    const eng = window.CC_NOTES;
    if (!eng || typeof eng.firstTwoWay !== 'function') return [];
    const firstMet = new Map();
    meetingsIn(all, '0000-00-00', todayCT()).forEach((it) => {
      if (!it.contactId || !it.cal.length) return;
      const k = String(it.contactId);
      if (!firstMet.has(k) || it.on < firstMet.get(k)) firstMet.set(k, it.on);
    });
    const base = new Map();
    all.forEach((n) => { if (n.contactId && !base.has(n.contactId)) base.set(n.contactId, n); });
    const team = new Set((eng.DEFAULTS.team || []).map((t) => String(t).toLowerCase()));
    const out = [];
    /* The team's own record first (Hemang, Dec 2, 2026: "use this data to enter as a two way communication content
       after that we will monitor notes"): column E of the 90-day sheet, New B2B Partners Introduced, through its
       last filled day. Every name the sheet lists counts on the day it lists it, as the sheet counted it; a name
       listed on an earlier day too says so. The notes take over the day after, and nobody the sheet already
       counted is counted again from a note. */
    const sh = twoSheet();
    const counted = new Set();
    if (sh) {
      const firstOn = new Map();
      sh.entries.forEach((r) => {
        const cid = r.cid ? String(r.cid) : null;
        const who = cid || 'n|' + String(r.name).toLowerCase();
        const z = cid && (!r.mod || r.mod === 'Contacts') && cache.by ? cache.by.get(cid) || null : null;
        let day = String(r.date).slice(0, 10);
        while (!isSheetDay(day)) day = addDays(day, 1);
        const notes = cid ? all.filter((n) => n.contactId === cid && n.on === String(r.date).slice(0, 10)) : [];
        const tail = [];
        if (firstOn.has(who)) tail.push('also listed ' + shortDay(firstOn.get(who)));
        else firstOn.set(who, day);
        if (!cid) tail.push('not in Zoho');
        if (cid) counted.add(cid);
        out.push({
          key: 'tws|' + r.date + '|' + r.i, on: day, repliedOn: day, ourOn: null, name: (z && z.name) || r.name, contactId: cid, mod: r.mod || 'Contacts',
          z, owner: (z && z.assigned) || 'Not assigned', sheet: [r], fu: null,
          line: 'Listed on the 90-day sheet as ' + String(r.entry).trim(), tail: tail.join('; ') || null, notes,
        });
      });
    }
    eng.firstTwoWay(all).forEach((t, id) => {
      if (sh && (t.on <= sh.through || counted.has(String(id)))) return;
      const b = base.get(id);
      const z = b && b.z;
      if (!z || !(z.camps || []).includes('rp')) return;
      if (/unidentified contact/i.test(b.person || '')) return;
      if (team.has(String(b.name).trim().split(/\s+/)[0].toLowerCase()) && (!z.account || OWN_ACCT.test(z.account))) return;
      const met = firstMet.get(String(id));
      if (met && met < t.on) return;
      let day = t.on;
      while (!isSheetDay(day)) day = addDays(day, 1);
      const theirs = t.note.exact ? t.note.messages.filter((m) => !m.ours && !m.unknown && (m.on || t.note.on) === t.on).map((m) => m.text).pop() : null;
      const tail = [];
      if (day !== t.on) tail.push('replied ' + dayLabel(t.on));
      if (t.ourOn !== t.on) tail.push('we first wrote ' + shortDay(t.ourOn));
      out.push({
        key: 'tw|' + id, on: day, repliedOn: t.on, ourOn: t.ourOn, name: b.name, contactId: id, z, owner: b.owner, sheet: [], fu: null,
        line: theirs || (t.note.story || '').replace(DATE_OPEN, '').split(/(?<=[.!?])\s+/)[0] || null,
        tail: tail.join('; ') || null,
        notes: all.filter((n) => n.contactId === id && n.on === t.note.on),
      });
    });
    /* Someone not in Zoho (Hemang, Dec 22, 2026): the first day they wrote on LinkedIn after our side's first message.
       A conversation the bot cut to its newest 50 messages began before what it kept, so it is not counted here. */
    nzDays();
    nzCache.list.forEach(({ r, msgs }) => {
      if (r.capped) return;
      const first = msgs.find((x) => x.dir === 'out');
      const reply = first && msgs.find((x) => x.dir === 'in' && x.t > first.t);
      if (!reply) return;
      const on = ctDay(reply.t);
      if (sh && on <= sh.through) return;
      let day = on;
      while (!isSheetDay(day)) day = addDays(day, 1);
      const tail = ['not in Zoho'];
      if (day !== on) tail.push('replied ' + dayLabel(on));
      const ourOn = ctDay(first.t);
      if (ourOn !== on) tail.push('we first wrote ' + shortDay(ourOn));
      if (r.reason === 'not_in_zoho_when_seen') tail.push('times are when the bot saw it');
      out.push({
        key: 'twn|' + r.key, on: day, repliedOn: on, ourOn, name: r.name, contactId: null, z: null, owner: 'Not in Zoho', sheet: [], fu: null,
        line: `Wrote back on LinkedIn${NZ_INBOX[reply.acct] ? ' (' + NZ_INBOX[reply.acct] + ')' : ''}`, tail: tail.join('; '), notes: [],
        nz: [{ on, r, msgs: msgs.filter((x) => ctDay(x.t) === on) }],
      });
    });
    return out.sort((x, y) => String(y.on).localeCompare(String(x.on)) || String(x.name).localeCompare(String(y.name)));
  };

  /* Calls with a Fireflies summary, by Central-time day and Zoho contact: "day|zid" -> rows, earliest first. */
  const ffCache = { rows: null, map: null };
  const ffByDay = () => {
    const rows = dataOf('ff_summaries') || [];
    if (ffCache.rows === rows) return ffCache.map;
    const map = new Map();
    rows.forEach((r) => {
      const t = Date.parse(r.at);
      if (!r.zid || !Number.isFinite(t) || t > Date.now()) return;
      const k = ctDay(t) + '|' + String(r.zid);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push({ ...r, t });
    });
    map.forEach((l) => l.sort((a, b) => a.t - b.t));
    ffCache.rows = rows;
    ffCache.map = map;
    return map;
  };
  const ffFor = (on, contactId) => (contactId ? ffByDay().get(on + '|' + contactId) || [] : []).filter((r) => r.summary || r.actions);
  /* Fireflies' summary of a call: when, how long, its own summary paragraph and, folded, its action items. */
  const ffBlock = (r) => {
    const box = el('div', 'cc-spk-fu-note cc-spk-ff');
    const meta = ['Fireflies summary', timeFmt.format(new Date(r.t)) + ' CT'];
    if (r.mins) meta.push(r.mins + ' min');
    if (r.title) meta.push('“' + scrub(r.title) + '”');
    box.append(el('p', 'cc-spk-fu-meta', meta.join(' · ')));
    box.append(el('p', 'cc-spk-fu-story', r.summary ? scrub(r.summary) : 'Fireflies did not summarize this call.'));
    if (r.actions) {
      const det = el('details', 'cc-spk-ffact');
      det.append(el('summary', null, 'Action items'));
      const lines = scrub(r.actions).split(/\n+/).map((x) => x.replace(/\*\*/g, '').replace(/^\s*-\s*/, '').trim()).filter(Boolean);
      const ul = el('ul', 'cc-spk-mtsrc');
      lines.forEach((x) => ul.append(el('li', /:$|^[A-Z][^()]*$/.test(x) && !/\(\d/.test(x) ? 'cc-spk-ffwho' : null, x)));
      det.append(ul);
      box.append(det);
    }
    if (r.ff) {
      const foot = el('p', 'cc-spk-fu-src');
      const a = el('a', 'cc-spk-link', 'Open in Fireflies');
      a.href = 'https://app.fireflies.ai/view/' + encodeURIComponent(r.ff);
      a.target = '_blank';
      a.rel = 'noopener';
      foot.append(a);
      box.append(foot);
    }
    return box;
  };
  /* Online or in person (Hemang, Dec 2, 2026). In person wins (Hemang, Dec 17, 2026): Outlook puts a Teams link on
     every invite, so a link says nothing about where people met, and a meeting in a room often has someone joining
     from Teams (the Dec 14 meeting that showed this did). A meeting is in person when its title says so (dataset
     cal_inperson, read from the team calendars at the build) or an entry carries a place; otherwise online when an
     entry has a join link or a recording exists; with none of these it is not known, and is listed as such under
     both cards so it is never guessed into one. */
  const inPersonCache = { rows: null, set: new Set() };
  const titledInPerson = (it) => {
    const rows = dataOf('cal_inperson') || [];
    if (inPersonCache.rows !== rows) { inPersonCache.rows = rows; inPersonCache.set = new Set(rows.map((r) => String(r.zid) + '|' + String(r.day))); }
    return Boolean(it.contactId) && inPersonCache.set.has(String(it.contactId) + '|' + it.on);
  };
  const modeOf = (it) => (it.cal.some((c) => c.mode === 'in_person') || titledInPerson(it) ? 'inperson'
    : it.cal.some((c) => c.mode === 'online') ? 'online'
      : it.cal.some((c) => c.src === 'Fireflies') ? 'online' : 'unknown');
  const seenIn = (it) => {
    const src = new Set(it.cal.map((c) => c.src));
    const summed = it.cal.some((c) => c.ff && (c.ff.summary || c.ff.actions));
    const out = SRC_ORDER.filter((s) => src.has(s)).map((s) => (s === 'Fireflies' && summed ? 'Fireflies summary' : s));
    if (it.notes.length) out.push('the bot’s note');
    return out.join(', ');
  };
  const calDetail = (it) => {
    const box = el('div', 'cc-spk-fu-note');
    /* With the bot's note above it, the note already carries the meeting's meta line; only the calendar entries add. */
    const meta = ['Meeting', dayLabel(it.on)];
    if (it.z && it.z.account) meta.push(it.z.account);
    if (it.z) meta.push(it.z.priority ? 'P' + it.z.priority : 'Priority not set', 'Owner ' + (it.z.assigned || 'Not assigned'));
    if (!it.notes.length) box.append(el('p', 'cc-spk-fu-meta', meta.join(' · ')));
    const ul = el('ul', 'cc-spk-mtsrc');
    [...it.cal].filter((c) => !(c.ff && (c.ff.summary || c.ff.actions))).sort((a, b) => a.t - b.t || SRC_ORDER.indexOf(a.src) - SRC_ORDER.indexOf(b.src)).forEach((c) => {
      const bits = [c.src, timeFmt.format(new Date(c.t)) + ' CT'];
      if (c.title) bits.push('“' + scrub(c.title) + '”');
      if (c.src === 'Zoho' && c.done) bits.push('Completed in Zoho');
      if (c.mode === 'online') bits.push(c.src === 'Zoho' ? 'online, join link on the meeting' : 'online');
      if (c.mode === 'in_person') bits.push('in person' + (c.place ? ' at ' + scrub(c.place) : ''));
      if (c.cals) bits.push('on ' + c.cals.split(',').filter(Boolean).map((x) => x + '@').join(', '));
      ul.append(el('li', null, bits.join(' · ')));
    });
    if (ul.children.length) box.append(ul);
    const hasFf = it.cal.some((c) => c.ff && (c.ff.summary || c.ff.actions));
    if (!it.notes.length && !hasFf) box.append(el('p', 'cc-spk-fu-story cc-spk-noshot', 'No write-up from the Chief of Staff bot for this meeting.'));
    if (it.contactId && it.z && !it.notes.length) {
      const foot = el('p', 'cc-spk-fu-src');
      if (typeof window.CC_BRIEF === 'function') foot.append(btn('cc-spk-name', 'Open their brief', () => window.CC_BRIEF(it.contactId)), document.createTextNode(' · '));
      foot.append(zLink('Open in Zoho', 'Contacts', it.contactId));
      box.append(foot);
    }
    return box;
  };
  const mtList = (title, entries, emptyText, onClose, multi) => {
    const box = el('section', 'cc-spk-group cc-spk-drill');
    const hd = el('div', 'cc-spk-fuhead');
    hd.append(el('h3', 'cc-spk-gtitle', title + ' (' + intF(entries.length) + ')'));
    const tools = el('div', 'cc-spk-futools');
    hd.append(tools);
    if (onClose) tools.append(btn('cc-go cc-spk-close', 'Close', onClose));
    box.append(hd);
    if (!entries.length) { box.append(el('p', 'cc-empty', emptyText)); return box; }
    const reset = btn('cc-go cc-spk-fureset', 'Reset view', () => {
      box.querySelectorAll('.cc-spk-fu details[open]').forEach((d) => { d.open = false; });
      [...OPEN].filter((k) => k.startsWith('m|')).forEach((k) => OPEN.delete(k));
      reset.disabled = true;
    });
    const sync = () => { reset.disabled = !box.querySelector('.cc-spk-fu > li > details[open]'); };
    tools.prepend(reset);
    const row = (it) => {
      const li = el('li');
      const d = el('details');
      d.open = OPEN.has(it.key);
      d.addEventListener('toggle', () => { if (d.open) OPEN.add(it.key); else OPEN.delete(it.key); sync(); });
      const sm = el('summary');
      sm.append(whoNode(it));
      const ffs = it.cal.filter((c) => c.ff && (c.ff.summary || c.ff.actions)).map((c) => c.ff);
      const ffLine = ffs.map((r) => (r.summary || '').split(/(?<=[.!?])\s+/)[0]).find(Boolean);
      const story = it.notes.map((n) => (n.exact ? n.logLine : (n.story || '').replace(DATE_OPEN, '').split(/(?<=[.!?])\s+/)[0])).find(Boolean);
      const titled = it.cal.map((c) => c.title).find(Boolean);
      const line = ffLine || story || titled;
      if (line) sm.append(document.createTextNode(' — ' + shortLine(line)));
      sm.append(el('span', 'cc-spk-first', ' (' + seenIn(it) + ')'));
      const M = window.CC_MARKS;
      if (it.gone) sm.append(el('span', 'cc-spk-first cc-spk-gone', ' (' + (M ? M.voidText(it.gone) : 'did not take place') + ')'));
      if (!it.notes.length && !ffs.length) sm.append(el('span', 'cc-spk-first', ' (no write-up)'));
      /* Anyone who may change Zoho can say a meeting did not take place, or that it did (marks.js). */
      const act = M && it.contactId ? M.meetingButtons(it.contactId, it.on, it.gone) : null;
      const actRow = act ? el('p', 'cc-spk-mtact') : null;
      if (actRow) actRow.append(act);
      /* The meeting is the latest conversation of its day, so Fireflies' summary of it leads and the bot's note on
         the exchanges around it follows (Hemang, Dec 2, 2026). */
      d.append(sm, ...ffs.map(ffBlock), ...it.notes.map(noteDetail), ...(it.cal.length || !it.notes.length ? [calDetail(it)] : []), ...(actRow ? [actRow] : []));
      li.append(d);
      return li;
    };
    dayGroups(entries, multi).forEach(([on, list]) => {
      if (on) box.append(dayHead(on, list.length));
      const ul = el('ul', 'cc-spk-fu');
      list.forEach((it) => ul.append(row(it)));
      box.append(ul);
    });
    if (onClose) box.append(el('p', 'cc-spk-fu-src', 'B2B partners only. A meeting counts when a team calendar entry that was not cancelled has passed, a recording of ' + MIN_CALL_MIN + ' minutes or more exists, or Zoho says Completed. In person when the title says so or the entry carries a place.'));
    reset.disabled = !entries.some((it) => OPEN.has(it.key));
    return box;
  };

  /* ---------- the month calendar ---------- */
  /* Every day of the month, Monday first. A tracked day that is written up is green when the team followed up with
     the goal or more people, red when it fell short; the count is printed in every cell, so the colour only repeats
     what the number says. A tracked day the bot has not written up yet is an outline, not a miss; weekends and the
     sheet's holidays are muted and carry no goal; days after the last one shown cannot be picked. Picking a day
     opens it below and closes the calendar. */
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const drawCal = (days, coveredTo, since, o, per) => {
    /* With the two-way card open the same calendar shows that measure (Hemang, Dec 2, 2026): new two-way
       conversations each day against 2, green at the goal and red under it. Otherwise follow-ups against 10. */
    const T = o ? o.target : DAILY_TARGET;
    const did = o ? o.did : 'followed up';
    if (!st.cal) { calBox.hidden = true; calBox.replaceChildren(); return; }
    calBox.hidden = false;
    const [y, m] = st.calMonth.split('-').map(Number);
    const first = st.calMonth + '-01';
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const lastShown = lastDay();
    const startMonth = (since || first).slice(0, 7);
    const head = el('div', 'cc-spk-calhead');
    const prev = btn('cc-spk-step', '', () => { st.calMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); render(); });
    prev.append(el('span', 'cc-spk-arrow', '‹'));
    prev.setAttribute('aria-label', 'Previous month');
    prev.disabled = st.calMonth <= startMonth;
    const next = btn('cc-spk-step', '', () => { st.calMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7); render(); });
    next.append(el('span', 'cc-spk-arrow', '›'));
    next.setAttribute('aria-label', 'Next month');
    next.disabled = st.calMonth >= lastShown.slice(0, 7);
    const title = el('p', 'cc-spk-caltitle', MONTHS[m - 1] + ' ' + y + (o ? ' · ' + o.name : ''));
    const close = btn('cc-go cc-spk-calclose', 'Close', () => { st.cal = false; render(); });
    head.append(prev, title, next, close);

    const grid = el('div', 'cc-spk-calgrid');
    grid.setAttribute('role', 'grid');
    grid.setAttribute('aria-label', MONTHS[m - 1] + ' ' + y + ': ' + (o ? o.name.toLowerCase() : 'follow-ups') + ' each day against the goal of ' + T);
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((d) => grid.append(el('span', 'cc-spk-calwd', d)));
    for (let k = 0; k < dowMon(first); k += 1) grid.append(el('span', 'cc-spk-calpad'));
    let met = 0; let short = 0;
    for (let d = first; d <= last; d = addDays(d, 1)) {
      const n = days.has(d) ? days.get(d).size : 0;
      const tracked = isSheetDay(d);
      const after = d > lastShown;
      const before = since && d < since;
      const pending = tracked && !after && coveredTo && d > coveredTo;
      const state = after ? 'later' : !tracked ? 'off' : before ? 'off' : pending ? 'pending' : n >= T ? 'met' : 'short';
      if (state === 'met') met += 1;
      if (state === 'short') short += 1;
      const cell = btn('cc-spk-calday cc-spk-cal-' + state + (per && !per.empty && d >= per.from && d <= per.to ? ' cc-spk-cal-sel' : ''), '', () => {
        setPer({ from: d, to: d }); st.cal = false; render();
      });
      cell.append(el('span', 'cc-spk-calnum', String(Number(d.slice(8)))));
      if (state !== 'later' && (tracked || n)) cell.append(el('span', 'cc-spk-calcount', state === 'pending' ? '—' : String(n)));
      cell.disabled = state === 'later' || (!tracked && !n);
      const what = { met: n + ' ' + did + ', goal met', short: n + ' ' + did + ', ' + (T - n) + ' short of the goal', pending: 'Not written up by the bot yet', off: tracked ? 'Before the record began' : 'Not a tracked day', later: 'Not yet' }[state];
      cell.setAttribute('aria-label', dayLabel(d) + ': ' + what);
      cell.title = what;
      grid.append(cell);
    }
    const sum = el('p', 'cc-spk-calsum', (met + short)
      ? 'Goal of ' + T + (o ? ' ' + o.unit : '') + ' met on ' + met + ' of ' + (met + short) + ' tracked days written up this month.'
      : 'No tracked day written up this month yet.');
    const key = el('p', 'cc-spk-calkey');
    [['met', 'Goal met (' + T + ' or more)'], ['short', 'Short of the goal'], ['pending', 'Not written up yet'], ['off', 'Not tracked']].forEach(([c, t]) => {
      const i = el('span');
      i.append(el('i', 'cc-spk-calsw cc-spk-cal-' + c), document.createTextNode(t));
      key.append(i);
    });
    calBox.replaceChildren(head, grid, sum, key);
  };

  /* ---------- render ---------- */
  const render = () => {
    const all = build();
    notesNow = all;
    const sheet = sheetOf();
    sheetUpto = sheet ? sheet.through : null;
    const since = all ? all.reduce((m, n) => (n.on && (!m || n.on < m) ? n.on : m), null) : null;
    const per = periodNow(since);
    st.per.from = per.from; st.per.to = per.to;
    drawBar(per, since);
    if (!all) {
      calBox.hidden = true;
      body.hidden = false;
      owners.replaceChildren();
      stats.replaceChildren();
      spanNote.hidden = true;
      covNote.hidden = true;
      sug.hidden = true;
      const loading = window.dash.data('contact_notes').status === 'loading' || window.dash.data('qa_contact_rows').status === 'loading';
      body.replaceChildren(el('p', 'cc-fail', loading ? 'Loading…'
        : !window.CC_NOTES ? 'The notes engine is not in this build, so this section cannot be drawn.'
          : 'The conversation notes did not load, so this section cannot be drawn.'));
      return;
    }
    /* A period with no finished day holds no day at all, so every count is 0 and carries no goal. */
    const p = per.empty ? { from: addDays(per.to, 1), to: per.to } : { from: per.from, to: per.to };
    const multi = p.from < p.to;
    const inPeriod = all.filter((n) => n.on >= p.from && n.on <= p.to && isSheetDay(n.on));

    owners.replaceChildren();
    /* Follow-ups only: notes where our side sent something, plus the people the sheet lists. */
    /* B2B partners only (Mack, Dec 6, 2026 Founder Network call: "उसके फॉलो-अप्स में सिर्फ B2B दिखाने हैं"). A sheet entry
       counts whatever the person's tags, because the sheet's column is Follow up B2B; everyone else our side wrote to
       that day is listed under the notes not counted, with the reason. */
    const itemsAll = itemsOf(all, sheet, waDays(), window.CC_SENT ? window.CC_SENT.all() : null, mailDays(), nzDays());
    const items = new Map([...itemsAll].filter(([, it]) => it.sheet.length || it.nz.length || segsOf(it).includes('b2b')));
    const notB2B = new Set([...itemsAll.keys()].filter((k) => !items.has(k)));
    const rows = [...items.values()].filter((it) => it.on >= p.from && it.on <= p.to).sort(byItem);
    /* Not counted: notes about someone our side sent nothing to that day and the sheet does not list. */
    /* B2B partners only (Dec 17, 2026): a note about anyone else is not listed here at all. */
    const skipped = inPeriod.filter((n) => !items.has(n.on + '|' + personKey(n)) && !notB2B.has(n.on + '|' + personKey(n)) && segsOf(n).includes('b2b'));
    /* The newest day anything was written up: a note the bot filed, or a message a teammate marked as sent (a marked
       day is the team's own record of it, so it carries the goal and its marks count without waiting for a note). */
    const notesTo = [...all.map((n) => n.on), ...(window.CC_SENT ? window.CC_SENT.all().filter((m) => isSheetDay(m.day)).map((m) => m.day) : [])]
      .reduce((m, on) => (on && on <= lastDay() && (!m || on > m) ? on : m), null);
    /* A day the sheet covers is written up, whatever the bot has reached. */
    const coveredTo = sheetUpto && (!notesTo || sheetUpto > notesTo) ? (sheetUpto > lastDay() ? lastDay() : sheetUpto) : notesTo;
    const days = daysOf(items);
    const byDate = (a, b) => String(b.on).localeCompare(String(a.on)) || String(a.name).localeCompare(String(b.name));

    /* The tally covers only days the bot has written up, so the goal and the count always describe the same days. */
    const upto = coveredTo && coveredTo < p.to ? coveredTo : p.to;
    const spoke = spokeIn(days, p.from, upto);
    /* A tracked day carries the goal once it is written up; a day still waiting on the bot carries none yet. */
    /* Over a period the goal is the daily goal times the tracked days in it that carry one. */
    const written = (d) => d <= lastDay() && !(coveredTo && d > coveredTo);
    const goal = DAILY_TARGET * trackedIn(p.from, p.to, written);
    const pending = !per.empty && coveredTo != null && p.to > coveredTo && p.from <= lastDay();
    const meetsAll = meetingsIn(all, p.from, p.to, true).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const meets = meetsAll.filter((it) => !it.gone);
    const meetGone = meetsAll.filter((it) => it.gone);
    const meetOn = meets.filter((it) => modeOf(it) === 'online');
    const meetIn = meets.filter((it) => modeOf(it) === 'inperson');
    const meetUn = meets.filter((it) => modeOf(it) === 'unknown');
    const two = twoWayOf(all);
    drawSug(all);
    /* A day the sheet's two-way column covers is written up whatever the notes have reached. */
    const twoSh = twoSheet();
    const twoCovered = !!twoSh && !per.empty && p.to <= twoSh.through;
    const twoOk = (d) => (twoSh && d <= twoSh.through && d <= lastDay()) || written(d);
    const twoDay = two.filter((it) => it.on >= p.from && it.on <= p.to && ((twoSh && it.on <= twoSh.through) || it.on <= upto));
    const twoGoal = TWO_TARGET * trackedIn(p.from, p.to, twoOk);
    if (st.open === 'two') {
      const byDay = new Map();
      two.forEach((it) => { if (!byDay.has(it.on)) byDay.set(it.on, new Set()); byDay.get(it.on).add(it.key); });
      const twoTo = twoSh && (!coveredTo || twoSh.through > coveredTo) ? (twoSh.through > lastDay() ? lastDay() : twoSh.through) : coveredTo;
      drawCal(byDay, twoTo, since && since > TWO_START ? since : TWO_START, { target: TWO_TARGET, did: 'new two-way', name: 'New two-way conversations', unit: 'new two-way conversations' }, per);
    } else if (st.open === 'meet_on' || st.open === 'meet_in') {
      /* The calendar follows the open meetings card (Hemang, Dec 9, 2026), as it does for the first two. */
      const mode = st.open === 'meet_on' ? 'online' : 'inperson';
      const byDay = new Map();
      meetingsIn(all, TWO_START, lastDay()).forEach((it) => {
        if (modeOf(it) !== mode) return;
        if (!byDay.has(it.on)) byDay.set(it.on, new Set());
        byDay.get(it.on).add(it.key);
      });
      drawCal(byDay, lastDay(), TWO_START, mode === 'online'
        ? { target: MEET_ON_TARGET, did: 'online meetings', name: 'Online meetings', unit: 'online meetings' }
        : { target: MEET_IN_TARGET, did: 'in-person meetings', name: 'In-person meetings', unit: 'in-person meeting' }, per);
    } else drawCal(days, coveredTo, since, null, per);
    /* Meetings come from calendars and recordings, so every tracked day up to the last one shown carries the goal. */
    const meetDays = trackedIn(p.from, p.to, (d) => d <= lastDay());
    /* A meeting that is not counted (it did not take place, or only Zoho holds it and nothing confirms it) is named
       on the card of its own kind; one whose kind is not known, on both. */
    const goneOf = (kind) => meetGone.filter((it) => { const k = modeOf(it); return k === kind || k === 'unknown'; });
    const hintOf = (kind) => [meetUn.length ? '+' + intF(meetUn.length) + ' not known' : null, goneOf(kind).length ? intF(goneOf(kind).length) + ' not counted' : null].filter(Boolean).join(' · ') || null;
    const noGoal = per.empty ? 'No finished day in this period yet' : multi ? 'No tracked day in these days' : 'No goal on a day the sheet does not track';
    const waiting = 'Counted once the bot writes it up, to ' + (coveredTo ? shortDay(coveredTo) : 'no day') + ' so far';
    stats.replaceChildren(
      goalStat(spoke, goal, pending ? waiting : noGoal),
      goalStat(twoDay.length, twoGoal, pending && !twoCovered ? waiting : noGoal,
        { key: 'two', label: 'new two-way conversations', target: TWO_TARGET, cls: 'cc-spk-twostat' }),
      goalStat(meetOn.length, MEET_ON_TARGET * meetDays, noGoal,
        { key: 'meet_on', label: 'online meetings', target: MEET_ON_TARGET, cls: 'cc-spk-meetstat', hint: hintOf('online') }),
      goalStat(meetIn.length, MEET_IN_TARGET * meetDays, noGoal,
        { key: 'meet_in', label: 'in-person meetings', target: MEET_IN_TARGET, cls: 'cc-spk-meetstat', hint: hintOf('inperson') }),
    );
    /* Over more than one day, say how the totals are made, once, under the cards. */
    spanNote.hidden = !multi;
    if (multi) {
      const tr = trackedIn(p.from, p.to);
      const done = trackedIn(p.from, p.to, written);
      spanNote.textContent = `Totals for ${intF(tr)} tracked ${tr === 1 ? 'day' : 'days'}, each against its daily goal times the days that carry one. Someone we wrote to on two days counts on both.`
        + (pending ? ` Follow-ups are written up to ${coveredTo ? shortDay(coveredTo) : 'no day yet'}, so ${intF(done)} of the ${intF(tr)} days count toward that goal so far.` : '');
    }

    drawCov(per.empty ? null : p.to);

    /* Nothing under the cards until one is opened. */
    const when = per.empty ? 'in this period yet' : multi ? 'in these days' : 'this day';
    const empty = per.empty ? 'No finished day in this period yet.' : pending && !spoke ? (multi ? 'Nothing written up for these days yet.' : 'Nothing written up for this day yet.') : 'Nothing on record ' + when + '.';
    const close = () => { st.open = null; render(); };
    const head = { all: 'Followed up with', two: 'New two-way conversations', meet_on: 'Online meetings', meet_in: 'In-person meetings' }[st.open];
    if (st.open === 'meet_on' || st.open === 'meet_in') {
      const mine = st.open === 'meet_on' ? meetOn : meetIn;
      const kind = st.open === 'meet_on' ? 'online' : 'in-person';
      const out = goneOf(st.open === 'meet_on' ? 'online' : 'inperson');
      body.replaceChildren(mtList(head, mine, 'No ' + kind + ' meetings with B2B partners on record ' + when + '.', close, multi),
        ...(meetUn.length ? [mtList('Not known: no join link, recording or place on record', meetUn, '', null, multi)] : []),
        ...(out.length ? [mtList('Not counted', out, '', null, multi)] : []));
    } else if (st.open === 'two') {
      /* The running total, as the sheet kept it: every tracked day from Nov 2 through the last day written up. */
      let end = coveredTo && coveredTo < lastDay() ? coveredTo : lastDay();
      if (twoSh && twoSh.through > end) end = twoSh.through < lastDay() ? twoSh.through : lastDay();
      let tracked = 0;
      for (let d = TWO_START; d <= end; d = addDays(d, 1)) if (isSheetDay(d)) tracked += 1;
      const total = two.filter((it) => it.on >= TWO_START && it.on <= end).length;
      const want = tracked * TWO_TARGET;
      const twoSrc = twoSh
        ? `Through ${shortDay(twoSh.through)} these are the names the team logged on the 90-day sheet; from the next day, B2B partners who wrote back for the first time after one of our messages, from the bot's notes.`
        : 'B2B partners who wrote back for the first time after one of our messages.';
      const sum = el('p', 'cc-spk-twosum', want
        ? `Since ${shortDay(TWO_START)}: ${intF(total)} new two-way ${total === 1 ? 'conversation' : 'conversations'} against a goal of ${intF(want)} (${TWO_TARGET} a tracked day, ${intF(tracked)} days), ${Math.round((total / want) * 100)}% of goal. ${twoSrc}`
        : twoSrc);
      body.replaceChildren(sum, fuList(head, twoDay, per.empty ? empty : pending && !twoCovered && !multi ? 'Nothing written up for this day yet.' : twoCovered ? 'The sheet lists no new B2B partner ' + when + '.' : 'No new B2B partner wrote back ' + when + '.', close, multi));
    } else if (head) {
      const skip = st.open === 'all' ? skipped : [];
      body.replaceChildren(fuList(head, rows, empty, close, multi), ...(skip.length ? [notCounted(skip.sort(byDate), multi)] : []));
    } else body.replaceChildren();
    body.hidden = !st.open;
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

  /* For the Sales process tab (artifact/gaps.js): the people behind each tracked day, from the same functions the
     cards above use, so the two can never disagree about a day. Null until the notes have loaded. */
  const series = () => {
    const all = build();
    if (!all) return null;
    const sheet = sheetOf();
    sheetUpto = sheet ? sheet.through : null;
    const marks = window.CC_SENT ? window.CC_SENT.all() : null;
    const pick = (it) => ({ day: it.on, id: it.contactId || null, name: it.name, owner: it.owner || (it.z && it.z.assigned) || null });
    const followed = [...itemsOf(all, sheet, waDays(), marks, mailDays(), nzDays()).values()].filter((it) => it.sheet.length || it.nz.length || segsOf(it).includes('b2b')).map(pick);
    const notesTo = [...all.map((n) => n.on), ...(marks || []).filter((m) => isSheetDay(m.day)).map((m) => m.day)].reduce((m, on) => (on && on <= lastDay() && (!m || on > m) ? on : m), null);
    const coveredTo = sheetUpto && (!notesTo || sheetUpto > notesTo) ? (sheetUpto > lastDay() ? lastDay() : sheetUpto) : notesTo;
    const twoSh = twoSheet();
    return {
      since: all.reduce((m, n) => (n.on && (!m || n.on < m) ? n.on : m), null), last: lastDay(), coveredTo, twoFrom: TWO_START, twoThrough: twoSh ? twoSh.through : null,
      followed, two: twoWayOf(all).map(pick),
      meetings: meetingsIn(all, TWO_START, lastDay(), false).map((it) => Object.assign(pick(it), { mode: modeOf(it) })),
      tracked: isSheetDay, goals: { follow: DAILY_TARGET, two: TWO_TARGET, online: MEET_ON_TARGET, inPerson: MEET_IN_TARGET },
    };
  };
  window.CC_SPOKE = { render, series };
  const start = () => { if (mount()) { window.dash.onData(render, 'today'); document.addEventListener('cc-marks', () => { if (window.dash.activeTab() === 'today') render(); else window.dash.stale('today'); }); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
