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
  const lastDay = () => addDays(todayCT(), -1);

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
    if (grain === 'day') return addDays(anchor, n);
    if (grain === 'week') return addDays(anchor, 7 * n);
    const [y, m] = anchor.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
  };
  const periodLabel = (grain, anchor) => {
    const today = todayCT();
    if (grain === 'day') {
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
  const st = { grain: 'day', anchor: lastDay(), owner: 'All', list: false };

  /* ---------- data ---------- */
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };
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
  head.append(title, el('p', 'cc-b2-insight', 'Every conversation the Chief of Staff bot recorded in Zoho, on the day it happened, grouped by who owes the next move. Pick a day, week or month and step back through them.'));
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
    const back = btn('cc-spk-step', '', () => { st.anchor = shift(st.grain, st.anchor, -1); render(); });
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
    const fwd = btn('cc-spk-step', '', () => { st.anchor = next; render(); });
    fwd.append(el('span', 'cc-spk-arrow', '›'));
    fwd.title = 'Forward one ' + st.grain;
    fwd.setAttribute('aria-label', 'Forward one ' + st.grain);
    fwd.disabled = periodOf(st.grain, next).from > lastDay();

    const now = el('p', 'cc-spk-period', periodLabel(st.grain, st.anchor));
    const home = lastDay();
    const reset = btn('cc-go cc-spk-reset', st.grain === 'day' ? 'Yesterday' : st.grain === 'week' ? 'Latest week' : 'Latest month', () => { st.anchor = home; render(); });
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
  const weekdaysIn = (p) => {
    let n = 0;
    const stop = p.to > lastDay() ? lastDay() : p.to;
    for (let d = p.from; d <= stop; d = addDays(d, 1)) if (dowMon(d) < 5) n += 1;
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
      const mine = rows.filter((n) => n.on >= p.from && n.on <= p.to);
      out.push({
        anchor: a, p,
        label: grain === 'week' ? shortDay(p.from) : myF.format(new Date(dayMs(p.from))).replace(/ \d{4}$/, ''),
        total: mine.length,
        ours: mine.filter((n) => n.side === 'ours').length,
        theirs: mine.filter((n) => n.side !== 'ours').length,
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
    head.append(el('h3', 'cc-spk-gtitle', st.grain === 'week' ? 'Conversations a week' : 'Conversations a month'));
    const legend = el('p', 'cc-spk-legend');
    [['ours', 'We owe the next move'], ['theirs', 'Waiting on them']].forEach(([k, label]) => {
      const sp = el('span');
      sp.append(el('i', 'cc-spk-key cc-spk-key-' + k), document.createTextNode(label));
      legend.append(sp);
    });
    const tk = el('span');
    tk.append(el('i', 'cc-spk-key cc-spk-key-target'), document.createTextNode('The sheet’s target, ' + DAILY_TARGET + ' a weekday'));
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
      const seg = (k, v) => {
        if (!v) return;
        const sg = el('span', 'cc-spk-seg cc-spk-seg-' + k);
        sg.style.setProperty('--h', (v / top * 100).toFixed(2) + '%');
        bar.append(sg);
      };
      seg('theirs', d.theirs);
      seg('ours', d.ours);
      b.append(bar, el('span', 'cc-spk-collab', d.label));
      b.title = d.total + (d.total === 1 ? ' conversation' : ' conversations') + ' — ' + d.ours + ' we owe, '
        + d.theirs + ' waiting on them. Target ' + d.target
        + (d.unrecorded ? '. The bot has not written up every conversation in this period yet.' : d.partial ? '. Still running.' : '');
      b.setAttribute('aria-label', d.label + ': ' + b.title);
      b.addEventListener('click', () => { st.anchor = d.anchor; render(); });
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

  /* ---------- render ---------- */
  const render = () => {
    const all = build();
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

    /* CRM Owner, the same choice the sections above offer, so each person can read their own work. */
    const counts = new Map();
    inPeriod.forEach((n) => counts.set(n.owner, (counts.get(n.owner) || 0) + 1));
    const names = [...counts.keys()].sort((a, b) => (a === 'Not assigned') - (b === 'Not assigned') || counts.get(b) - counts.get(a) || a.localeCompare(b));
    if (st.owner !== 'All' && !counts.has(st.owner)) st.owner = 'All';
    owners.replaceChildren();
    if (inPeriod.length) {
      const chips = el('div', 'cc-tools cc-b2-chips');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'CRM Owner');
      [['All', inPeriod.length], ...names.map((n) => [n, counts.get(n)])].forEach(([n, c]) => {
        const b = btn('cc-chip', (n === 'All' ? 'Everyone' : n) + ' (' + intF(c) + ')', () => { if (st.owner !== n) { st.owner = n; render(); } });
        b.setAttribute('aria-pressed', String(st.owner === n));
        chips.append(b);
      });
      owners.append(el('span', 'cc-pm-ownlab', 'CRM Owner'), chips);
    }

    const rows = st.owner === 'All' ? inPeriod : inPeriod.filter((n) => n.owner === st.owner);
    /* How far the bot has written up, across everyone: coverage is a property of the bot, not of an owner. */
    const coveredTo = all.reduce((m, n) => (n.on && n.on <= lastDay() && (!m || n.on > m) ? n.on : m), null);
    const since = all.reduce((m, n) => (n.on && (!m || n.on < m) ? n.on : m), null);
    /* The trend needs every period, not just the one on screen: same owner choice, no period filter. */
    const history = st.owner === 'All' ? all : all.filter((n) => n.owner === st.owner);
    const byDate = (a, b) => String(b.on).localeCompare(String(a.on)) || String(a.name).localeCompare(String(b.name));
    const ours = rows.filter((n) => n.side === 'ours').sort(byDate);
    const theirs = rows.filter((n) => n.side === 'theirs').sort(byDate);
    const none = rows.filter((n) => n.side === 'none').sort(byDate);
    const peopleN = new Set(rows.map((n) => n.contactId || n.name)).size;
    const urgent = rows.filter((n) => n.priority === 'urgent').length;

    stats.replaceChildren(
      stat(rows.length, rows.length === 1 ? 'conversation' : 'conversations', 'Notes dated in this period'),
      stat(peopleN, peopleN === 1 ? 'person' : 'people', 'Counted once each'),
      stat(ours.length, 'we owe a move', 'The clause says it is ours'),
      stat(urgent, 'urgent', 'They are waiting, or a date has passed'),
    );
    if (st.grain !== 'day') {
      /* Weekdays only: Mack sets no weekend target, so a weekend would drag the average down for nothing. */
      let wd = 0;
      for (let d = p.from; d <= p.to && d <= lastDay(); d = addDays(d, 1)) if (dowMon(d) < 5) wd += 1;
      stats.append(stat(wd ? Math.round((rows.length / wd) * 10) / 10 : 0, 'a weekday, on average', intF(wd) + ' weekday' + (wd === 1 ? '' : 's') + ' so far'));
    }

    const lists = [
      group('We owe the next move', 'The note’s Next: clause puts the move on us. Urgent means they are waiting or a moment named in the note has passed.', ours),
      group('Waiting on them', 'We have done our part; the clause puts the next move on them. These become chasing work once they go quiet.', theirs),
    ];
    if (none.length) lists.push(group('No next step recorded', 'The bot wrote the conversation down but named no next move, so nobody owns it yet.', none));

    if (st.grain === 'day') {
      body.replaceChildren(...lists);
    } else {
      /* Week and Month open on the trend; the rows are one click away rather than gone. */
      const wrap = el('div', 'cc-spk-lists');
      wrap.hidden = !st.list;
      wrap.append(...lists);
      const toggle = btn('cc-go cc-spk-toggle', (st.list ? 'Hide' : 'Show') + ' the '
        + intF(rows.length) + (rows.length === 1 ? ' conversation' : ' conversations'), () => { st.list = !st.list; render(); });
      toggle.setAttribute('aria-expanded', String(st.list));
      body.replaceChildren(drawChart(history, coveredTo, since), toggle, wrap);
    }

    /* What the rows rest on, and what they cannot show. */
    foot.replaceChildren();
    const newest = all.reduce((m, n) => (n.filed && (!m || n.filed > m) ? n.filed : m), null);
    foot.append(document.createTextNode(
      'From the Chief of Staff bot’s conversation notes in Zoho, which arrive with the hourly build'
      + (newest ? '; the newest was filed ' + stampF(newest) : '') + '. '
      + 'Each note is dated by the day the conversation happened, read from the note itself, not by when the bot wrote it up. '
      + 'Who owes the next move is read from the note’s Next: clause by the same code the Chief of Staff action items use, so the two can never disagree. '
    ));
    foot.append(el('span', 'cc-spk-warn', 'A conversation the bot did not write a note about does not appear here, so this is a record of what was recorded, not of everything that was said.'));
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
