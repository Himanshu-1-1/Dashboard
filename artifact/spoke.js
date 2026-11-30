/* "Who we spoke with recently" (Mack, Nov 30, 2026 sales engine call; built to Hemang's spec the same day).

   Mack's ask, at 1:17 and again at 1:18 of that call: a section beside "Who to talk to next" with a date picker
   defaulting to yesterday and back navigation, so he can click back through days and see the names we spoke with.
   "That's it. Simple." It exists to retire columns N, O and P of the 90-day daily tracking sheet, which Shruti
   fills in by hand: new engagements (someone replied to us for the first time), follow ups, and follow ups B2B.

   Where the data comes from, and why it is not the rest of the tab. The dashboard's own mail and LinkedIn datasets
   carry last_in / last_out and counts, never a dated list of exchanges, so on those a person can only ever appear
   on the day of their last inbound: click back three days and the list is empty and wrong. The Chief of Staff feed
   is the one source with a real per-day event log (cos_feed.items, each carrying `at`, `src` and its participants),
   so this section is built on it and therefore exists on the passcode-locked public site only — the private Claude
   Dashboard has no feed. Decided by Hemang, Nov 30, 2026.

   Two things follow from that and both are on the card rather than hidden:
   1. The feed is rebuilt hourly by a scheduled task on Hemang's laptop, so it stops at whatever hour the laptop was
      last awake. An empty day is therefore ambiguous — nobody wrote, or nothing was collected — and the card says
      which, by comparing the feed's built_at with the end of the period on screen. A section that cannot tell those
      two apart would be worse than no section.
   2. Meetings held come from mtg_people in the locked bundle (Zoho, the team's Outlook calendars and Fireflies),
      which is already loaded, so the section draws something immediately and the 10 MB feed only enriches it.

   What counts as speaking. The sender decides the direction: their message is "they came back to us", ours is
   "we followed up", and a recorded call is theirs because the conversation happened. A third party writing in a
   shared chat is neither, so it is dropped — counting it would credit us with a conversation we did not have.
   Zoho activity is dropped too: a CRM edit is not a conversation. Items the feed records with no sender at all
   cannot be placed, so they get a group of their own, shown only when there are any, rather than being guessed
   into one of the two that matter.

   Read-only. Nothing here is written to Zoho and nothing is sent. */
(() => {
  if (window.CC_SPOKE) return;

  const CT = 'America/Chicago';
  /* The feed only reaches back as far as the bot has been running; a first reply "on record" means on this record. */
  const SRC_LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', m365_mail: 'Email', fireflies: 'Call', recording: 'Call', call: 'Call', meeting: 'Meeting' };
  const SRC_ORDER = ['meeting', 'call', 'm365_mail', 'telegram', 'whatsapp'];
  const GRAINS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
  /* Past this many hours behind the period's end, the gap is called out in amber rather than left to be inferred. */
  const COVER_SLACK_H = 2;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' });
  const stampFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const ctDay = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? null : dayFmt.format(d); };
  const ctTime = (t) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? null : timeFmt.format(d); };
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

  /* ---------- state ---------- */
  /* Yesterday by default, which is what Mack asked for: he opens this in the morning to see what moved the day
     before, and today reads near zero at 8am. */
  const st = { grain: 'day', anchor: addDays(todayCT(), -1), owner: 'All' };

  /* ---------- the feed ---------- */
  let feed = null;
  let feedState = 'idle';
  let feedMsg = '';
  const loadFeed = () => {
    if (feedState !== 'idle') return;
    if (typeof window.CC_LAZY !== 'function') { feedState = 'none'; feedMsg = 'Conversation history is on the passcode-locked site only.'; render(); return; }
    feedState = 'loading';
    render();
    window.CC_LAZY('cos_feed').then((f) => {
      if (!f) { feedState = 'none'; feedMsg = 'Conversation history is not in this build.'; }
      else { feed = f; feedState = 'ok'; cache.key = null; }
    }).catch((e) => { feedState = 'error'; feedMsg = (e && e.message) || 'The conversation history did not load.'; })
      .then(() => render());
  };

  /* ---------- data ---------- */
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };

  /* One cell per prospect per Central-time day, so a person counts once a day however many messages they sent. */
  const cache = { key: null, cells: null, firstIn: null };
  const buildCells = (roster) => {
    const cells = new Map();
    const touch = (day, z, dir, src, at) => {
      const k = day + '|' + z;
      let c = cells.get(k);
      if (!c) { c = { day, z, in: 0, out: 0, unk: 0, srcs: new Set(), first: null, last: null }; cells.set(k, c); }
      c[dir] += 1;
      c.srcs.add(src);
      if (at) { if (!c.first || at < c.first) c.first = at; if (!c.last || at > c.last) c.last = at; }
    };
    /* Meetings held, from the locked bundle: Zoho Meetings marked Completed, past uncancelled team Outlook events
       and Fireflies recordings, already collapsed to one Central-time day each by mtg_people. */
    roster.forEach((r, z) => (r.days || []).forEach((d) => touch(d, z, 'in', 'meeting', null)));

    if (feed) {
      const pid2z = new Map();
      const team = new Set();
      (feed.people || []).forEach((p) => {
        if (p.rel === 'self' || p.rel === 'internal') team.add(p.id);
        const z = p.zoho_id == null ? null : String(p.zoho_id);
        if (z && roster.has(z)) pid2z.set(p.id, z);
      });
      (feed.items || []).forEach((it) => {
        if (!it || !it.at || it.src === 'zoho_activity') return;
        const day = ctDay(it.at);
        if (!day) return;
        const parts = [...new Set((it.p || []).map((x) => (Array.isArray(x) ? x[0] : x)).filter(Boolean))];
        const mine = parts.filter((pid) => pid2z.has(pid));
        if (!mine.length) return;
        /* A recorded call is a conversation with everyone on it, so it needs no sender to be theirs. */
        if (it.src === 'fireflies' || it.src === 'recording') { mine.forEach((pid) => touch(day, pid2z.get(pid), 'in', 'call', it.at)); return; }
        const from = it.from || ((it.p || []).find((x) => Array.isArray(x) && (x[1] === 'from' || x[1] === 'sender')) || [])[0] || null;
        if (from && pid2z.has(from)) { touch(day, pid2z.get(from), 'in', it.src, it.at); return; }
        if (from && team.has(from)) { mine.forEach((pid) => touch(day, pid2z.get(pid), 'out', it.src, it.at)); return; }
        /* No sender recorded: it cannot be placed, so it is shown apart rather than guessed into a group. A third
           party writing in a shared chat falls through here deliberately — that is not us talking to them. */
        if (!from) mine.forEach((pid) => touch(day, pid2z.get(pid), 'unk', it.src, it.at));
      });
    }
    return cells;
  };

  const model = () => {
    const roster = dataOf('mtg_people');
    if (!roster) return null;
    const by = new Map(roster.map((r) => [String(r.id), r]));
    const key = roster.length + '|' + (feed ? 'f' + (feed.built_at || '') : 'n');
    if (cache.key !== key) {
      cache.key = key;
      cache.cells = buildCells(by);
      /* The first day a prospect ever came back to us, across everything this section can see. A person whose first
         one falls inside the period on screen is the "new engagement" of column N. */
      const first = new Map();
      cache.cells.forEach((c) => { if (c.in > 0 && (!first.has(c.z) || c.day < first.get(c.z))) first.set(c.z, c.day); });
      cache.firstIn = first;
    }
    return { by, cells: cache.cells, firstIn: cache.firstIn };
  };

  const ownerOf = (r) => (r && r.assigned) || 'Not assigned';

  /* One row per prospect for the period on screen, carrying the days it is made of. */
  const rowsFor = (m, p) => {
    const acc = new Map();
    m.cells.forEach((c) => {
      if (c.day < p.from || c.day > p.to) return;
      const r = m.by.get(c.z);
      if (!r) return;
      let a = acc.get(c.z);
      if (!a) { a = { z: c.z, r, in: 0, out: 0, unk: 0, days: [], srcs: new Set(), last: null }; acc.set(c.z, a); }
      a.in += c.in; a.out += c.out; a.unk += c.unk;
      a.days.push(c.day);
      c.srcs.forEach((s) => a.srcs.add(s));
      const stamp = c.last || c.day;
      if (!a.last || String(stamp) > String(a.last)) a.last = stamp;
    });
    const out = [...acc.values()];
    out.forEach((a) => {
      a.days.sort();
      a.dir = a.in > 0 ? 'in' : a.out > 0 ? 'out' : 'unk';
      const f = m.firstIn.get(a.z);
      a.firstEver = a.in > 0 && Boolean(f) && f >= p.from && f <= p.to;
      a.owner = ownerOf(a.r);
    });
    return out.sort((x, y) => String(y.last).localeCompare(String(x.last)) || String(x.r.name).localeCompare(String(y.r.name)));
  };

  /* ---------- skeleton ---------- */
  const card = el('section', 'cc-card cc-sw');
  card.id = 'b2-sw';
  card.setAttribute('aria-labelledby', 'b2-sw-title');
  const head = el('div', 'cc-sw-head');
  const title = el('h2', null, 'Who we spoke with recently');
  title.id = 'b2-sw-title';
  head.append(title, el('p', 'cc-b2-insight', 'Every B2B prospect who came back to us, and every one we followed up with, on the day it happened. Meetings come from Zoho and the team’s Outlook calendars; messages and calls come from the Chief of Staff feed. Pick a day, week or month and step back through them.'));
  const bar = el('div', 'cc-sw-bar');
  const owners = el('div', 'cc-pm-owners');
  const stats = el('div', 'cc-sw-stats');
  const body = el('div', 'cc-sw-body');
  body.setAttribute('aria-live', 'polite');
  const foot = el('p', 'cc-b2-insight cc-sw-foot');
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
    const back = btn('cc-sw-step', '', () => { st.anchor = shift(st.grain, st.anchor, -1); render(); });
    back.append(el('span', 'cc-sw-arrow', '‹'));
    back.title = 'Back one ' + st.grain;
    back.setAttribute('aria-label', 'Back one ' + st.grain);

    const group = el('div', 'cc-sw-grain');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Arrange by');
    GRAINS.forEach(([k, label]) => {
      const b = btn('cc-sw-gbtn', '', () => { if (st.grain !== k) { st.grain = k; render(); } });
      b.append(glyph(k), el('span', 'cc-sw-glabel', label));
      b.setAttribute('aria-pressed', String(st.grain === k));
      b.title = 'Arrange by ' + label.toLowerCase();
      group.append(b);
    });

    /* Forward stops at the period holding today: there is nothing recorded after it. */
    const next = shift(st.grain, st.anchor, 1);
    const fwd = btn('cc-sw-step', '', () => { st.anchor = next; render(); });
    fwd.append(el('span', 'cc-sw-arrow', '›'));
    fwd.title = 'Forward one ' + st.grain;
    fwd.setAttribute('aria-label', 'Forward one ' + st.grain);
    fwd.disabled = periodOf(st.grain, next).from > today;

    const now = el('p', 'cc-sw-period', periodLabel(st.grain, st.anchor));
    const home = st.grain === 'day' ? addDays(today, -1) : today;
    const reset = btn('cc-go cc-sw-reset', st.grain === 'day' ? 'Yesterday' : st.grain === 'week' ? 'This week' : 'This month', () => { st.anchor = home; render(); });
    reset.disabled = periodOf(st.grain, st.anchor).from === periodOf(st.grain, home).from;

    bar.append(back, group, fwd, now, reset);
  };

  /* ---------- pieces ---------- */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const zLink = (text, mod, id) => {
    if (!id) return document.createTextNode(text || '—');
    const a = el('a', 'cc-sw-link', text || '—');
    a.href = ZOHO + mod + '/' + id;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  };
  const personCell = (a) => {
    const td = el('td');
    /* The brief is the fuller answer to "who is this", so the name opens it where search.js is in the build. */
    if (typeof window.CC_BRIEF === 'function') {
      const b = btn('cc-sw-name', a.r.name || 'Someone', () => window.CC_BRIEF(a.z));
      b.title = 'Open ' + (a.r.name || 'this contact') + '’s brief';
      td.append(b);
    } else td.append(zLink(a.r.name, 'Contacts', a.z));
    if (a.firstEver) td.append(el('span', 'cc-sw-first', 'First reply'));
    return td;
  };
  const srcCell = (a) => {
    const td = el('td');
    /* The chips go in a flex box inside the cell, not on the cell: a td that is itself a flex container stops
       behaving like a table cell and its bottom border breaks. */
    const box = el('div', 'cc-sw-srcs');
    const known = SRC_ORDER.filter((s) => a.srcs.has(s));
    const rest = [...a.srcs].filter((s) => !SRC_ORDER.includes(s));
    [...known, ...rest].forEach((s) => box.append(el('span', 'cc-sw-src', SRC_LABEL[s] || s)));
    if (!a.srcs.size) box.append(document.createTextNode('—'));
    td.append(box);
    return td;
  };
  const whenCell = (a) => {
    const td = el('td');
    if (st.grain === 'day') {
      /* A meeting carries a day and no clock time, so the day view says so rather than inventing one. */
      td.textContent = a.last && String(a.last).length > 10 ? ctTime(a.last) : 'Time not recorded';
      return td;
    }
    const days = [...new Set(a.days)];
    td.textContent = days.length === 1 ? shortDay(days[0]) : shortDay(days[days.length - 1]);
    if (days.length > 1) td.append(el('small', null, 'and ' + intF(days.length - 1) + ' other day' + (days.length === 2 ? '' : 's')));
    return td;
  };
  const tableFor = (list) => {
    const wrap = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl');
    const thead = el('thead');
    const hr = el('tr');
    ['Person', 'Company', 'Priority', 'CRM Owner', 'When', 'How'].forEach((h) => hr.append(el('th', null, h)));
    thead.append(hr);
    const tb = el('tbody');
    list.forEach((a) => {
      const tr = el('tr');
      const co = el('td');
      co.append(a.r.account ? zLink(a.r.account, 'Accounts', a.r.account_id) : document.createTextNode('No Account in Zoho'));
      tr.append(personCell(a), co, el('td', null, a.r.priority ? 'P' + a.r.priority : 'Not set'), el('td', null, a.owner), whenCell(a), srcCell(a));
      tb.append(tr);
    });
    t.append(thead, tb);
    wrap.append(t);
    if (window.CC_SORT) window.CC_SORT.wire(t);
    return wrap;
  };
  const group = (titleText, note, list) => {
    const box = el('section', 'cc-sw-group');
    box.append(el('h3', 'cc-sw-gtitle', titleText + ' (' + intF(list.length) + ')'));
    /* An empty group says only that it is empty: explaining what would have been in it is noise under a zero. */
    if (note && list.length) box.append(el('p', 'cc-b2-insight cc-sw-gnote', note));
    box.append(list.length ? tableFor(list) : el('p', 'cc-empty', 'Nobody.'));
    return box;
  };
  /* No colour on these: zero people coming back is not a failure state on a quiet day, and a green number would
     claim it is. The word under the figure carries the meaning. */
  const stat = (n, label, hint) => {
    const b = el('div', 'cc-sw-stat');
    b.append(el('strong', null, intF(n)), el('span', 'cc-sw-statlab', label));
    if (hint) b.append(el('small', null, hint));
    return b;
  };

  /* ---------- render ---------- */
  const render = () => {
    const m = model();
    drawBar();
    if (!m) {
      owners.replaceChildren();
      stats.replaceChildren();
      body.replaceChildren(el('p', 'cc-fail', window.dash.data('mtg_people').status === 'loading' ? 'Loading…' : 'The prospect list did not load, so this section cannot be built.'));
      foot.textContent = '';
      return;
    }
    const p = periodOf(st.grain, st.anchor);
    const all = rowsFor(m, p);

    /* CRM Owner, the same choice the sections above offer, so Shruti can read her own work. */
    const counts = new Map();
    all.forEach((a) => counts.set(a.owner, (counts.get(a.owner) || 0) + 1));
    const names = [...counts.keys()].sort((a, b) => (a === 'Not assigned') - (b === 'Not assigned') || counts.get(b) - counts.get(a) || a.localeCompare(b));
    if (st.owner !== 'All' && !counts.has(st.owner)) st.owner = 'All';
    owners.replaceChildren();
    if (all.length) {
      const chips = el('div', 'cc-tools cc-b2-chips');
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'CRM Owner');
      [['All', all.length], ...names.map((n) => [n, counts.get(n)])].forEach(([n, c]) => {
        const b = btn('cc-chip', (n === 'All' ? 'Everyone' : n) + ' (' + intF(c) + ')', () => { if (st.owner !== n) { st.owner = n; render(); } });
        b.setAttribute('aria-pressed', String(st.owner === n));
        chips.append(b);
      });
      owners.append(el('span', 'cc-pm-ownlab', 'CRM Owner'), chips);
    }

    const rows = st.owner === 'All' ? all : all.filter((a) => a.owner === st.owner);
    const came = rows.filter((a) => a.dir === 'in');
    const sent = rows.filter((a) => a.dir === 'out');
    const unknown = rows.filter((a) => a.dir === 'unk');
    const firsts = came.filter((a) => a.firstEver);

    stats.replaceChildren(
      stat(came.length, 'came back to us', st.grain === 'day' ? 'Replied, or met us' : 'People, not messages'),
      stat(sent.length, 'we followed up with', 'No reply from them yet'),
      stat(firsts.length, 'first replies on record', 'Column N of the tracker'),
    );
    if (st.grain !== 'day') {
      /* Weekdays only: Mack sets no weekend target, so a weekend would drag the average down for nothing. */
      let wd = 0;
      const today = todayCT();
      for (let d = p.from; d <= p.to && d <= today; d = addDays(d, 1)) if (dowMon(d) < 5) wd += 1;
      stats.append(stat(wd ? Math.round((came.length / wd) * 10) / 10 : 0, 'a weekday, on average', intF(wd) + ' weekday' + (wd === 1 ? '' : 's') + ' so far'));
    }

    const parts = [
      group('They came back to us', 'Their message, or a meeting or call held. This is the trigger Mack set on Nov 30: they talked to us.', came),
      group('We followed up', 'We wrote to them in this period and nothing has come back yet.', sent),
    ];
    if (unknown.length) parts.push(group('Direction not recorded', 'The feed holds an exchange with these people but not who wrote it, so it is not counted as either.', unknown));
    body.replaceChildren(...parts);

    /* What the numbers rest on, and where they stop. */
    foot.replaceChildren();
    const say = (t) => foot.append(document.createTextNode(t));
    if (feedState === 'ok' && feed) {
      say('Meetings come from Zoho, the team’s Outlook calendars and Fireflies. Messages and calls come from the Chief of Staff feed, built ' + (stampF(feed.built_at) || 'at an unrecorded time') + '. Zoho activity is left out: a CRM edit is not a conversation. ');
      /* Staleness is measured two ways, because the honest answer differs. A feed that stops before the period's
         last day leaves whole days uncollected, and the day to name is the one it stops on. A feed that reaches
         today is only ever a few hours behind, and hours since it ran is the figure that means something; it is
         taken from the clock rather than from an end-of-day timestamp, which would need Central's offset and get
         it wrong twice a year. */
      const builtDay = feed.built_at ? ctDay(feed.built_at) : null;
      const today = todayCT();
      const end = p.to > today ? today : p.to;
      const behind = feed.built_at ? (Date.now() - Date.parse(feed.built_at)) / 36e5 : null;
      if (builtDay && builtDay < end) {
        foot.append(el('span', 'cc-sw-warn', 'The feed stops on ' + shortDay(builtDay) + ', so nothing after that is in this period yet — an empty day here may mean the laptop was off, not that nobody wrote.'));
      } else if (builtDay && end === today && behind != null && behind > COVER_SLACK_H) {
        foot.append(el('span', 'cc-sw-warn', 'The feed last ran ' + Math.round(behind) + ' hours ago, so anything said since then is not in it yet.'));
      }
    } else if (feedState === 'loading') {
      say('Meetings are shown. Loading the conversation history (about 10 MB), which adds messages and calls…');
    } else if (feedState === 'error' || feedState === 'none') {
      say('Meetings from Zoho, the team’s Outlook calendars and Fireflies only. ');
      foot.append(el('span', 'cc-sw-warn', feedMsg || 'The conversation history is not in this build, so messages and calls are missing.'));
    } else {
      say('Meetings are shown; the conversation history loads when this section comes into view.');
    }
    if (typeof window.CC_BRIEF !== 'function' && feedState === 'ok') foot.append(document.createTextNode(' Names open in Zoho.'));
  };

  /* ---------- mount ---------- */
  const mount = () => {
    const anchor = document.getElementById('b2-mp');
    if (!anchor || !window.dash) return false;
    /* Right below "Who to talk to next" (Hemang, Nov 30, 2026), so the question "who is next" is answered first and
       "who did we already reach" second. */
    anchor.after(card);
    /* The feed is 10 MB, so it is fetched when the section is actually looked at rather than on every page load.
       CC_LAZY caches it, so a visitor who already opened a brief or the Chief of Staff tab pays nothing here. */
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); loadFeed(); } }, { rootMargin: '200px' });
      io.observe(card);
    } else loadFeed();
    return true;
  };

  window.CC_SPOKE = { render };
  const start = () => { if (mount()) { render(); window.dash.onData(render); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
