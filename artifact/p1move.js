/* P1 Daily Pipeline Movement (Hemang, Dec 9, 2026). Replaces the stage cards of "P1 Meeting Frequency & Relationship
   Depth" on B2B Today, on the public passcode-locked site only (the private Claude Dashboard keeps the old section:
   its files/b2b-today.js has no room left).

   The question it answers, for one Central-time day (default yesterday, any earlier day by the date picker): how many
   Priority 1 partners were in each meeting stage when the day closed, how many came into each stage and how many went
   on to the next. A partner who moves from one stage to the next is ONE number, drawn on the arrow between the two
   stages: it is the exit of the stage on its left and the entry of the stage on its right, so nothing is shown twice.
   The arrow into Never Met is partners new to Priority 1; the arrow out of Met 4+ Times is partners signed to
   Priority 99. Someone who enters Priority 1 already met, or leaves it from any stage, never passes through an arrow,
   so that count sits on the stage's own card with where they went.

   Rules (pure functions, window.CC_P1MOVE and module.exports; tests/p1move.test.mjs, synthetic):
   - State at the end of a day: not in Zoho yet, not Priority 1 (with the Priority held), or Priority 1 at a stage =
     days with a meeting held up to that day, capped at 4. Meeting days are mtg_people's (Zoho Completed, team Outlook
     calendar, Fireflies), so a meeting logged late changes the day it happened, not the day it was logged.
   - Priority at the end of a day comes from Zoho's Priority History (calc p3_events): the last change on or before
     the day, else the value before the first later change, else today's Priority. History starts Oct 28, 2026
     (HISTORY_FROM), so the date picker stops there.
   - Movement on a day compares the end of the day before with the end of the day.
   - A period (Hemang, Dec 9, 2026: yesterday, a week, a month or any range, through period.js) shows the stage totals
     at the end of its last day and, on each arrow, everyone who made that move on any day in it. Someone who went
     from Never Met to Met Twice in one week is on both arrows; a person is counted once per arrow.
   Read-only. Loaded after b2b-today.js, which defines mtg_people and p3_events. */
(() => {
  const STAGES = [
    { k: 0, label: 'Never Met' },
    { k: 1, label: 'Met Once' },
    { k: 2, label: 'Met Twice' },
    { k: 3, label: 'Met Thrice' },
    { k: 4, label: 'Met 4+ Times' },
  ];
  const ARROWS = ['New to P1', 'First meeting', 'Second meeting', 'Third meeting', 'Fourth meeting', 'Signed to P99'];
  const HISTORY_FROM = '2026-10-28';
  const P1 = '1';
  const SIGNED = '99';
  const NO_OWNER = 'Not assigned';
  const CT = 'America/Chicago';

  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const ctDay = (t) => { const ms = typeof t === 'number' ? t : Date.parse(t); return Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-CA', { timeZone: CT }) : null; };
  const prOf = (v) => (v == null || v === '' || v === '-None-' ? null : String(v));

  /* Priority changes per contact, oldest first: [{day, from, to}]. */
  const priorityIndex = (events) => {
    const by = new Map();
    (events || []).forEach((e) => {
      if (!e || e.field !== 'Priority' || !e.contact_id) return;
      const day = ctDay(e.at);
      if (!day) return;
      const id = String(e.contact_id);
      if (!by.has(id)) by.set(id, []);
      by.get(id).push({ day, at: String(e.at), from: prOf(e.from), to: prOf(e.to) });
    });
    by.forEach((list) => list.sort((a, b) => a.at.localeCompare(b.at)));
    return by;
  };
  const priorityAt = (list, now, day) => {
    if (!list || !list.length) return prOf(now);
    let last = null;
    for (const e of list) { if (e.day <= day) last = e; else break; }
    return last ? last.to : list[0].from;
  };

  /* One person's state at the end of `day`: null (not in Zoho yet), {p1: false, pr}, or {p1: true, stage}. */
  const stateAt = (p, hist, day) => {
    if (!p.start || p.start > day) return null;
    const pr = priorityAt(hist, p.priority, day);
    if (pr !== P1) return { p1: false, pr };
    let n = 0;
    for (const d of p.days) { if (d <= day) n += 1; }
    return { p1: true, stage: Math.min(4, n) };
  };

  /* people: [{id, name, account, account_id, assigned, priority, start, days: [day...], next, sources}].
     The stage totals are those at the end of `to`; the moves are every day's from `from` through `to`, each row
     carrying the day it happened. from after to gives the totals alone. */
  const buildRange = (people, events, from, to, owner) => {
    const hist = priorityIndex(events);
    const who = owner && owner !== 'All' ? (people || []).filter((p) => (p.assigned || NO_OWNER) === owner) : (people || []);
    const out = {
      day: to, from, to, prev: addDays(from, -1), multi: from < to,
      close: STAGES.map(() => []),
      arrows: ARROWS.map(() => []),
      entered: STAGES.map(() => []),
      left: STAGES.map(() => []),
    };
    /* one row a person in each list: the latest time they made that move */
    const put = (list, row) => { const i = list.findIndex((r) => r.p === row.p); if (i < 0) list.push(row); else list[i] = row; };
    who.forEach((p) => {
      const h = hist.get(String(p.id));
      const end = stateAt(p, h, to);
      if (end && end.p1) out.close[end.stage].push({ p, since: end.stage ? p.days[end.stage - 1] : null });
      if (from > to) return;
      /* nothing can have moved before the person was in Zoho, so start there */
      let day = p.start && p.start > from ? p.start : from;
      let a = stateAt(p, h, addDays(day, -1));
      for (; day <= to; day = addDays(day, 1)) {
        const b = stateAt(p, h, day);
        const aIn = Boolean(a && a.p1);
        const bIn = Boolean(b && b.p1);
        if (aIn && bIn) {
          if (b.stage > a.stage) put(out.arrows[b.stage], { p, day, from: a.stage, to: b.stage });
        } else if (!aIn && bIn) {
          const how = a ? `Priority ${a.pr == null ? 'not set' : a.pr} to 1` : 'New in Zoho, Priority 1 by the end of the day';
          put(b.stage === 0 ? out.arrows[0] : out.entered[b.stage], { p, day, to: b.stage, how });
        } else if (aIn && !bIn && b) {
          const row = { p, day, from: a.stage, pr: b.pr };
          put(b.pr === SIGNED && a.stage === 4 ? out.arrows[5] : out.left[a.stage], row);
        }
        a = b;
      }
    });
    return out;
  };
  const build = (people, events, day, owner) => buildRange(people, events, day, day, owner);

  const ownersOf = (people, events, day) => {
    const hist = priorityIndex(events);
    const count = new Map();
    (people || []).forEach((p) => {
      const s = stateAt(p, hist.get(String(p.id)), day);
      if (!s || !s.p1) return;
      const o = p.assigned || NO_OWNER;
      count.set(o, (count.get(o) || 0) + 1);
    });
    const total = [...count.values()].reduce((x, y) => x + y, 0);
    const list = [...count.entries()].filter(([o]) => o !== NO_OWNER).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
    if (count.has(NO_OWNER)) list.push([NO_OWNER, count.get(NO_OWNER)]);
    return { total, list };
  };

  const API = { STAGES, ARROWS, HISTORY_FROM, NO_OWNER, priorityIndex, priorityAt, stateAt, build, buildRange, ownersOf, addDays, ctDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.CC_P1MOVE) return;
  window.CC_P1MOVE = API;

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: CT });
  const dayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const fullDayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
  const timeF = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT';
  const intF = (n) => Number(n).toLocaleString('en-US');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => (window.dash && window.dash.data(id)) || { status: 'loading' };
  const ok = (id) => dataOf(id).status === 'ok';
  const rowsOf = (id) => (ok(id) ? dataOf(id).data || [] : []);
  const zlink = (module, id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };

  const st = { per: { key: 'yesterday', from: null, to: null }, owner: 'All', sel: null };
  let root = null;

  /* Everyone the section can name: mtg_people (Priority 9 and 11 left out there), plus the rest of the B2B tag from
     b2b_all so a partner who left Priority 1 for 9 or 11 can still be listed, with meeting days from the same three
     sources mtg_people reads. */
  const peopleOf = () => {
    const list = rowsOf('mtg_people').map((p) => ({
      id: String(p.id), name: p.name, account: p.account || null, account_id: p.account_id || null, assigned: p.assigned || null,
      priority: prOf(p.priority), start: p.start || null, days: p.days || [], next: p.next || null, sources: p.sources || [],
    }));
    const seen = new Set(list.map((p) => p.id));
    const rest = rowsOf('b2b_all').filter((r) => r && r.id && !seen.has(String(r.id)));
    if (!rest.length) return list;
    const ids = new Set(rest.map((r) => String(r.id)));
    const now = Date.now();
    const held = new Map();
    const mark = (id, t, src) => {
      id = String(id || '');
      if (!ids.has(id) || !Number.isFinite(t) || t > now) return;
      const d = ctDay(t);
      if (!held.has(id)) held.set(id, new Map());
      const m = held.get(id);
      if (!m.has(d)) m.set(d, { day: d, zoho: false, outlook: false, fireflies: false });
      m.get(d)[src] = true;
    };
    rowsOf('b2b_meetings').forEach((m) => { if (m.Meeting_Status === 'Completed') mark(m.Who_Id_id, Date.parse(m.Start_DateTime), 'zoho'); });
    rowsOf('b2b_cal').forEach((r) => { if (r.at && r.cancelled !== true && r.cancelled !== 'true') mark(r.Zoho_Id, Date.parse(r.at), 'outlook'); });
    /* recordings by the same rule as mtg_people (b2b-today.js `ffHeld`): the Fireflies list, its summaries, and the
       build's own match of who was on each call */
    if (typeof window.CC_FF_HELD === 'function') window.CC_FF_HELD(rowsOf('b2b_ff'), rowsOf('ff_summaries'), rowsOf('call_days')).forEach((list, zid) => list.forEach((t) => mark(zid, t, 'fireflies')));
    else rowsOf('b2b_ff').forEach((r) => { if (r.held === true || r.held === 'true') mark(r.Zoho_Id, Date.parse(r.at), 'fireflies'); });
    rest.forEach((r) => {
      const id = String(r.id);
      /* A meeting that did not take place never counts (marks.js), as in mtg_people. */
      const src = [...(held.get(id) || new Map()).values()].filter((h) => !(window.CC_MEET_VOID && window.CC_MEET_VOID(id, h.day, h))).sort((x, y) => x.day.localeCompare(y.day));
      const days = src.map((h) => h.day);
      const created = ctDay(r.Created_Time);
      const start = created && days.length ? (created < days[0] ? created : days[0]) : created || days[0] || null;
      list.push({
        id, name: r.Full_Name || 'No name', account: r.Account_Name || null, account_id: r.Account_Name_id || null, assigned: r.Assigned || null,
        priority: prOf(r.Priority), start, days, next: null, sources: src,
      });
    });
    return list;
  };

  const seenIn = (p, day) => {
    const h = (p.sources || []).find((x) => x.day === day);
    if (!h) return 'Meeting held';
    const src = [h.zoho && 'Zoho', h.outlook && 'Outlook', h.fireflies && 'Fireflies'].filter(Boolean);
    return 'Meeting held' + (src.length ? ', seen in ' + src.join(', ') : '');
  };

  /* What a selection lists: {title, note, cols, rows} where a row is {p, cells: [text...]}. */
  const listFor = (d, sel) => {
    const [kind, i] = sel.split(':');
    const k = Number(i);
    const prLabel = (pr) => (pr == null ? 'no Priority' : 'Priority ' + pr);
    /* Over more than one day each row says when it happened, newest first. */
    const when = d.multi ? `between ${dayF(d.from)} and ${dayF(d.to)}` : `on ${dayF(d.day)}`;
    const moved = (rows, cols, cells) => {
      const list = d.multi ? rows.slice().sort((x, y) => y.day.localeCompare(x.day) || String(x.p.name).localeCompare(String(y.p.name))) : rows;
      return { cols: d.multi ? ['When', ...cols] : cols, rows: list.map((r) => ({ p: r.p, cells: d.multi ? [dayF(r.day), ...cells(r)] : cells(r) })) };
    };
    if (kind === 'arrow') {
      const rows = d.arrows[k];
      if (k === 0) return { title: `New to Priority 1: ${intF(rows.length)}`, note: `Joined Never Met ${when}.`, ...moved(rows, ['What changed', 'Next meeting'], (r) => [r.how, r.p.next ? timeF(r.p.next) : 'None booked']) };
      if (k === 5) return { title: `Signed to Priority 99: ${intF(rows.length)}`, note: `Left Met 4+ Times ${when}.`, ...moved(rows, ['What changed', 'Meetings held'], (r) => ['Priority 1 to 99', intF(r.p.days.filter((x) => x <= r.day).length)]) };
      return { title: `${ARROWS[k]}: ${intF(rows.length)} moved from ${STAGES[k - 1].label} to ${STAGES[k].label}`, note: `Meeting held ${when}.`, ...moved(rows, ['Evidence', 'Next meeting'], (r) => [seenIn(r.p, r.day), r.p.next ? timeF(r.p.next) : 'None booked']) };
    }
    if (kind === 'in') return { title: `Entered Priority 1 at ${STAGES[k].label}: ${intF(d.entered[k].length)}`, note: `Already met before the Priority changed ${when}.`, ...moved(d.entered[k], ['What changed', 'Last meeting'], (r) => [r.how, dayF(r.p.days.filter((x) => x <= r.day).pop())]) };
    if (kind === 'out') return { title: `Left Priority 1 from ${STAGES[k].label}: ${intF(d.left[k].length)}`, note: `Priority changed ${when}.`, ...moved(d.left[k], ['Went to', 'Meetings held'], (r) => [prLabel(r.pr), intF(r.p.days.filter((x) => x <= r.day).length)]) };
    const rows = d.close[k].slice().sort((x, y) => String(x.since || x.p.start).localeCompare(String(y.since || y.p.start)));
    return {
      title: `${STAGES[k].label}: ${intF(rows.length)} in stage at close`, note: `As of the end of ${dayF(d.day)}, longest in the stage first.`,
      cols: [k ? 'In stage since' : 'In Zoho since', 'Next meeting'],
      rows: rows.map((r) => ({ p: r.p, cells: [dayF(r.since || r.p.start), r.p.next ? timeF(r.p.next) : 'None booked'] })),
    };
  };

  const table = (list) => {
    const wrap = el('div', 'cc-b2-wrap');
    const tbl = el('table', 'cc-tbl cc-p1m-tbl');
    const thead = el('thead'); const hr = el('tr');
    ['Partner', 'Company', 'CRM owner', ...list.cols].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    thead.append(hr); tbl.append(thead);
    const tb = el('tbody');
    list.rows.forEach((r) => {
      const tr = el('tr');
      const name = el('td'); name.append(zlink('Contacts', r.p.id, r.p.name || 'No name'));
      const co = el('td');
      if (r.p.account && r.p.account_id) co.append(zlink('Accounts', r.p.account_id, r.p.account)); else co.textContent = r.p.account || '—';
      tr.append(name, co, el('td', r.p.assigned ? null : 'cc-p1m-muted', r.p.assigned || NO_OWNER));
      r.cells.forEach((c) => tr.append(el('td', null, c)));
      tb.append(tr);
    });
    tbl.append(tb); wrap.append(tbl);
    return wrap;
  };

  const pick = (sel) => { st.sel = st.sel === sel ? null : sel; render(); };
  const countBtn = (cls, n, label, sel, aria) => {
    const b = el('button', cls + (st.sel === sel ? ' cc-p1m-on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', st.sel === sel ? 'true' : 'false');
    b.setAttribute('aria-expanded', st.sel === sel ? 'true' : 'false');
    b.setAttribute('aria-controls', 'b2-p1m-list');
    b.setAttribute('aria-label', aria);
    b.append(el('b', null, intF(n)));
    if (label) b.append(el('span', null, label));
    b.addEventListener('click', () => pick(sel));
    return b;
  };

  const render = () => {
    if (!root) return;
    const today = todayCT();
    const yesterday = addDays(today, -1);
    const P = window.CC_PERIOD;
    /* Yesterday, a week, a month or any range (period.js). Without that file it is yesterday alone. */
    /* The first preset is the last working day (Hemang, Dec 21, 2026): on a Monday it opens on Friday, not Sunday.
       Weekend days still count in a week or a month; nothing is dropped or moved. */
    let lastWork = yesterday;
    while ([0, 6].includes(new Date(lastWork + 'T12:00:00Z').getUTCDay())) lastWork = addDays(lastWork, -1);
    const asked = st.per.key === 'yesterday' ? { from: lastWork, to: lastWork }
      : P && st.per.key !== 'custom' ? P.rangeOf(st.per.key, today, yesterday) : P && st.per.from && st.per.to ? { from: st.per.from, to: st.per.to } : { from: lastWork, to: lastWork };
    const per = P ? P.fit(asked, HISTORY_FROM, yesterday) : { ...asked, empty: false };
    st.per.from = per.from; st.per.to = per.to;
    if (!ok('mtg_people')) {
      const s = dataOf('mtg_people').status;
      root.replaceChildren(el('p', 'cc-b2-insight', s === 'loading' ? 'Loading Priority 1 partners…' : 'Priority 1 partners did not load, so the movement can’t be shown.'));
      return;
    }
    const people = peopleOf();
    const histOk = ok('p3_events');
    const events = histOk ? rowsOf('p3_events') : [];
    const owners = ownersOf(people, events, per.to);
    /* Opens on Everyone (Hemang, Dec 17, 2026). It used to open on whoever signed in, and on the Dec 16 Sales Engine
       call three partners met the day before looked missing because the card had opened on Mack and they are Shruti's. */
    if (st.owner !== 'All' && !owners.list.some(([o]) => o === st.owner)) st.owner = 'All';
    /* A period with no finished day yet (this week on a Monday) shows the stage totals and no movement. */
    const d = buildRange(people, events, per.empty ? addDays(per.to, 1) : per.from, per.to, st.owner);
    if (per.empty) { d.from = per.to; d.multi = false; }

    const bar = el('div', 'cc-p1m-bar');
    if (P) {
      bar.append(P.control({
        id: 'p1m', key: st.per.key, from: per.from, to: per.to, min: HISTORY_FROM, max: yesterday, first: lastWork === yesterday ? 'Yesterday' : 'Last working day',
        onPreset: (key) => { st.per.key = key; st.sel = null; render(); },
        onDates: (from, to) => { st.per = { key: P.keyOf({ from, to }, today, yesterday), from, to }; st.sel = null; render(); },
      }));
    }
    const oLab = el('label', 'cc-p1m-field'); oLab.append(el('span', null, 'CRM owner'));
    const oSel = el('select');
    [['All', `Everyone (${intF(owners.total)})`], ...owners.list.map(([o, n]) => [o, `${o} (${intF(n)})`])].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; if (v === st.owner) o.selected = true; oSel.append(o); });
    oSel.dataset.part = 'owner';
    oSel.addEventListener('change', () => { st.owner = oSel.value; render(); const n = root.querySelector('select[data-part="owner"]'); if (n) n.focus(); });
    oLab.append(oSel);
    bar.append(oLab);

    const sub = el('div', 'cc-p1m-sub');
    const nDays = P ? P.daysIn(per) : 1;
    sub.append(
      el('b', null, d.multi ? `${P.label(per)} · ${intF(nDays)} days` : fullDayF(per.to)),
      el('span', null, d.multi ? `Central Time · Stage totals at the end of ${dayF(per.to)} · Arrows count everyone who moved in these days · Select any number to drop its list down` : 'Central Time · Stage totals at end of day · Select any number to drop its list down'));
    if (per.empty) sub.append(el('span', 'cc-p1m-wait', `${(P.PRESETS.find(([k]) => k === st.per.key) || ['', 'This period'])[1]} has no finished day yet, so nothing has moved. The stage totals are as of ${dayF(per.to)}.`));

    const flow = el('div', 'cc-p1m-flow');
    const arrow = (i) => {
      const n = d.arrows[i].length;
      const a = el('div', 'cc-p1m-arrow' + (n ? '' : ' cc-p1m-zero'));
      const what = i === 0 ? 'new to Priority 1, joined Never Met' : i === 5 ? 'signed to Priority 99 from Met 4+ Times' : `moved from ${STAGES[i - 1].label} to ${STAGES[i].label}`;
      a.append(countBtn('cc-p1m-n', n, null, 'arrow:' + i, `${intF(n)} ${what}`), el('span', 'cc-p1m-lab', ARROWS[i]), el('span', 'cc-p1m-line'));
      a.lastChild.setAttribute('aria-hidden', 'true');
      return a;
    };
    STAGES.forEach((s) => {
      flow.append(arrow(s.k));
      const c = el('div', 'cc-p1m-card cc-mt-s' + s.k + (st.sel === 'stage:' + s.k ? ' cc-p1m-on' : ''));
      c.append(el('h3', null, s.label), countBtn('cc-p1m-total', d.close[s.k].length, null, 'stage:' + s.k, `${intF(d.close[s.k].length)} in ${s.label} at close, open the list`), el('span', 'cc-p1m-cap', 'In stage at close'));
      if (d.entered[s.k].length) c.append(countBtn('cc-p1m-side', d.entered[s.k].length, 'entered P1 here', 'in:' + s.k, `${intF(d.entered[s.k].length)} entered Priority 1 at ${s.label}`));
      if (d.left[s.k].length) {
        const dest = [...new Set(d.left[s.k].map((r) => (r.pr == null ? 'no Priority' : 'P' + r.pr)))].join(', ');
        c.append(countBtn('cc-p1m-side cc-p1m-out', d.left[s.k].length, 'left P1, to ' + dest, 'out:' + s.k, `${intF(d.left[s.k].length)} left Priority 1 from ${s.label}, to ${dest}`));
      }
      const q = el('button', 'cc-go cc-p1m-queue', 'View stage queue');
      q.type = 'button';
      q.setAttribute('aria-pressed', st.sel === 'stage:' + s.k ? 'true' : 'false');
      q.addEventListener('click', () => pick('stage:' + s.k));
      c.append(q);
      flow.append(c);
    });
    flow.append(arrow(5));
    const scroll = el('div', 'cc-p1m-scroll'); scroll.append(flow);

    const det = el('div', 'cc-p1m-det');
    det.id = 'b2-p1m-list';
    if (st.sel) {
      const list = listFor(d, st.sel);
      const head = el('div', 'cc-p1m-dethead');
      const close = el('button', 'cc-go', 'Close'); close.type = 'button'; close.addEventListener('click', () => pick(st.sel));
      head.append(el('h3', null, list.title), close);
      det.append(head, el('p', 'cc-b2-insight', list.note), list.rows.length ? table(list) : el('p', 'cc-p1m-empty', d.multi ? 'Nobody in these days.' : 'Nobody on this day.'));
    } else det.hidden = true;

    const moved = d.arrows.slice(1, 5).reduce((n, a) => n + a.length, 0);
    const note = el('p', 'cc-b2-insight cc-p1m-note',
      `A number on an arrow is counted once: those partners left the stage on its left and entered the stage on its right (${intF(moved)} moved forward ${d.multi ? `between ${dayF(per.from)} and ${dayF(per.to)}; someone who moved two stages in that time is on both arrows` : `on ${dayF(per.to)}`}). `
      + 'A partner who entered Priority 1 already met, or left it from any stage, is counted on that stage’s card with where they went. '
      + 'Stages count days with a meeting held: a team calendar entry that was not cancelled and has passed, a recorded call, or a Zoho meeting marked Completed. A booking that only Zoho holds does not count, and neither does a day whose only recording has just our side on it. A meeting logged late changes the day it happened. '
      + (histOk ? `Priority on a past day comes from Zoho’s Priority History, which starts ${dayF(HISTORY_FROM)}.` : 'Zoho’s Priority History did not load, so every day shows today’s Priority 1 partners and nobody is shown entering or leaving Priority 1.')
      + (st.owner === 'All' ? '' : ` Showing partners assigned to ${st.owner === NO_OWNER ? 'nobody' : st.owner} today.`));

    /* How to read the card, said on the card (Dec 16, 2026 Sales Engine call: the three kinds of number look alike). */
    const key = el('p', 'cc-p1m-key');
    [['cc-p1m-key-box', `In a box: partners in that stage at the end of ${d.multi ? 'the period' : 'the day'}`],
      ['cc-p1m-key-arrow', 'On an arrow: partners who moved from the left stage to the right one'],
      ['cc-p1m-key-dash', 'Dashed: partners who entered or left Priority 1 at that stage']]
      .forEach(([cls, text]) => { const item = el('span', 'cc-p1m-key-item'); item.append(el('i', cls), document.createTextNode(text)); key.append(item); });
    /* A filter that hides people says so where it is seen, not only in the note at the foot. */
    const scoped = st.owner === 'All' ? null : el('p', 'cc-p1m-scoped', `Showing only partners assigned to ${st.owner === NO_OWNER ? 'nobody' : st.owner}. Choose Everyone to see the whole team’s movement.`);
    root.replaceChildren(bar, ...(scoped ? [scoped] : []), sub, key, scroll, det, note);
    /* The list drops down under the count that opened it: the notch on its top edge points at that count. */
    const from = st.sel && flow.querySelector('button[aria-pressed="true"]');
    if (from) {
      const f = from.getBoundingClientRect(); const b = det.getBoundingClientRect();
      det.style.setProperty('--p1m-x', Math.max(18, Math.min(b.width - 18, f.left + f.width / 2 - b.left)) + 'px');
    }
  };

  const mount = () => {
    const sec = document.getElementById('b2-mtg');
    if (!sec) return false;
    if (root && sec.contains(root)) return true;
    sec.classList.add('cc-p1m-host');
    const title = document.getElementById('b2-mtg-title');
    if (title) {
      title.textContent = 'P1 Daily Pipeline Movement';
      const lede = title.parentNode && title.parentNode.querySelector('.cc-b2-insight');
      if (lede) lede.textContent = 'Priority 1 partners by meetings held: where each stage stood when the day or period closed, who came in and who moved on. Who to talk to next is right above.';
    }
    root = el('div', 'cc-p1m');
    root.id = 'b2-p1m';
    const gap = sec.querySelector('.cc-mt-gap');
    if (gap && gap.nextSibling) sec.insertBefore(root, gap.nextSibling); else sec.append(root);
    return true;
  };

  const start = () => {
    if (!window.dash || !mount()) return false;
    render();
    window.dash.onData(render, 'today');
    return true;
  };
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (start() || tries > 120) clearInterval(t); }, 500);
  }
})();
