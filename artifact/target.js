/* Path to target (Hemang, Dec 10, 2026): one card, on My day and on the Deals tab, that says where the 90-day
   campaign stands and what would close the gap, in the order a person would ask it.

     1. the money: closed against the target, what is still needed, the working days left;
     2. what can close it, three lines that never run together (Hemang, Dec 24, 2026): the deals being worked on, the
        deals on Hold (that day $238,000 of the $264,650 the card called open), and the needs people voiced that have no
        deal. Each line opens its records inside the card, with the way to fix them there: a deal's Amount and Next Step
        (deal-edit.js), a deal created from a need in the person's own words (zoho-change.js);
     3. each campaign track against its own number, and the partner meetings that feed it all.
   Every figure is read from a calc or dataset the page already holds (c90, mt3_meetings, deal_signals), with amounts set
   from the dashboard since the last build laid over it; nothing is estimated beyond the arithmetic the card states.
   A need from someone whose signed work we are delivering is counted apart: it is most often part of that work.

   Rules are pure (`window.CC_TARGET`, `module.exports`; tests/target.test.mjs). Public passcode-locked site only. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const DAY = 864e5;
  const MEET_PER_DAY = 3;
  const MEET_FROM = '2026-11-01';
  const SIGNAL_DAYS = 90;
  const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  /* a day nobody works: a weekend, or one of the page's days off (CC_RULES.daysOff in index.html; none in the Node tests) */
  const isOff = (d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w === 0 || w === 6 || (typeof CC_RULES !== 'undefined' && Boolean(CC_RULES.daysOff) && CC_RULES.daysOff.has(d)); };
  const weekdaysBetween = (from, to) => { let n = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (!isOff(d)) n += 1; return n; };

  /* The working days the meetings line talks about: this week's, or next week's once this one is over. */
  function weekOf(today) {
    const dow = new Date(today + 'T12:00:00Z').getUTCDay();
    const of = (mon) => [0, 1, 2, 3, 4].map((i) => addDays(mon, i)).filter((d) => d >= MEET_FROM && !isOff(d));
    const mon = addDays(today, dow === 6 ? 2 : dow === 0 ? 1 : 1 - dow);
    const wk = of(mon);
    return dow && dow !== 6 && wk.length && wk[wk.length - 1] < today ? of(addDays(mon, 7)) : wk;
  }

  const one = (v) => str(v).replace(/\s+/g, ' ').trim();
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
  const STAGE_RANK = { Proposals: 0, Discovery: 1, Identify: 2 };

  /* c90 with amounts and next steps set from the dashboard since the build laid over it, so a gap somebody just filled
     leaves the list at once. `now(id, field, fallback)` (CC_ZCHANGE.valueOf); without it the row stands. */
  function laidOver(c, now) {
    if (!c || !now) return c;
    const lay = (list) => (list || []).map((d) => { if (d.id == null) return d; const a = now(str(d.id), 'Amount', d.amount); return { ...d, amount: Number(a) > 0 ? Number(a) : null, next_step: one(now(str(d.id), 'Next_Step', d.next_step)) || null }; });
    const sum = (list) => list.reduce((n, d) => n + (d.amount > 0 ? d.amount : 0), 0);
    const redo = (x, target) => {
      const openDeals = lay(x.openDeals); const holdDeals = lay(x.holdDeals); const openValue = sum(openDeals);
      const state = !target ? x.state : x.revenue >= target ? 'met' : openValue >= target - x.revenue ? 'reachable' : 'short';
      return { ...x, openDeals, holdDeals, openValue, holdValue: sum(holdDeals), state };
    };
    const out = redo(c, c.target && c.target.revenue);
    out.tracks = (c.tracks || []).map((t) => redo(t, t.target && t.target.revenue));
    return out;
  }

  /* The deals being worked on that lack an Amount or a Next step, closest to signing first, then newest change. */
  const missingOf = (d) => [!(d.amount > 0) && 'Amount', !one(d.next_step) && 'Next step'].filter(Boolean);
  const byStage = (a, b) => (STAGE_RANK[a.stage] ?? 3) - (STAGE_RANK[b.stage] ?? 3) || str(b.modified).localeCompare(str(a.modified)) || one(a.deal).localeCompare(one(b.deal));

  /* Needs with no deal, one group a person: what they asked for before what was only implied, then the newest.
     `delivering(zid, company)` names a signed deal of theirs we are still working on; `made(zid, name)` says a deal was
     already created from this need. */
  function needsOf(signals, { today, delivering, made }) {
    const fresh = (x) => { const t = Date.parse(str(x.last)); return !Number.isFinite(t) || (Date.parse(today + 'T23:59:59Z') - t) / DAY <= SIGNAL_DAYS; };
    const by = new Map();
    for (const x of Array.isArray(signals) ? signals : []) {
      if (!x || x.kind !== 'need' || x.covered || !fresh(x)) continue;
      const k = str(x.zid) || one(x.name).toLowerCase(); if (!k) continue;
      if (made && made(str(x.zid), needDeal(x, today).name)) continue;
      if (!by.has(k)) by.set(k, { zid: str(x.zid) || null, name: one(x.name), company: one(x.company) || null, needs: [], delivering: delivering ? delivering(str(x.zid), one(x.company)) || null : null });
      by.get(k).needs.push(x);
    }
    const rank = (a, b) => Number(Boolean(a.implied)) - Number(Boolean(b.implied)) || str(b.last).localeCompare(str(a.last));
    const people = [...by.values()];
    people.forEach((g) => { g.needs.sort(rank); g.asked = g.needs.filter((x) => !x.implied).length; });
    people.sort((a, b) => Number(Boolean(a.delivering)) - Number(Boolean(b.delivering)) || rank(a.needs[0], b.needs[0]));
    return people;
  }
  /* What a deal made from a need is prefilled with: the need as its name, their own words as its description. */
  function needDeal(x, today) {
    const day = (v) => { const t = new Date(v); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }); };
    return {
      name: cut(`${one(x.company) || one(x.name)}: ${one(x.need)}`, 120), next: cut('Follow up on: ' + one(x.need), 100),
      description: [`From Path to target on the dashboard, ${day(today + 'T18:00:00Z')}: a need found by the daily review of what they said.`, 'Need: ' + one(x.need),
        ...(x.ev || []).slice(0, 3).map((e) => `${one(e.src)}, ${day(e.at)}${e.speaker ? ', ' + one(e.speaker) : ''}: "${one(e.quote)}"`)].join('\n').slice(0, 2000),
    };
  }

  /* c: the c90 calc's one row; meetings: mt3_meetings rows; signals: deal_signals rows; skip: contact ids left out
     of the meeting count (Do Not Contact). Returns plain numbers and words, no nodes. */
  function pathOf({ c, meetings, signals, today, skip, delivering, made }) {
    if (!c) return null;
    const left = today > c.to ? 0 : weekdaysBetween(today < c.from ? c.from : addDays(today, 1), c.to);
    const gap = Math.max(0, c.target.revenue - c.revenue);
    const openNoAmount = (c.openDeals || []).filter((d) => !(d.amount > 0)).length;
    const toFix = (c.openDeals || []).filter((d) => missingOf(d).length).sort(byStage);
    const held = (c.holdDeals || []).slice().sort((a, b) => (b.amount || 0) - (a.amount || 0) || str(a.modified).localeCompare(str(b.modified)));
    const tracks = (c.tracks || []).filter((t) => t.target && t.target.revenue).map((t) => {
      const need = Math.max(0, t.target.revenue - t.revenue);
      const short = Math.max(0, need - t.openValue);
      return {
        key: t.key, label: t.label, target: t.target.revenue, revenue: t.revenue, need, open: t.openValue, openCount: t.openCount,
        openNoAmount: (t.openDeals || []).filter((d) => !(d.amount > 0)).length,
        short, state: t.state,
        /* how many more deals of the goal sheet's own average size the shortfall is */
        moreDeals: short > 0 && t.target.avg ? Math.ceil(short / t.target.avg) : 0, avg: t.target.avg || null,
        closed: t.closed, closedTarget: t.target.closed || null,
      };
    });
    const direct = (c.tracks || []).find((t) => t.key === 'dir') || null;
    const state = c.revenue >= c.target.revenue ? 'met' : tracks.some((t) => t.state === 'short') ? 'short' : c.state;

    /* needs voiced with no open deal, from the daily review */
    const rows = Array.isArray(signals) ? signals : [];
    const run = rows.find((x) => x && x.kind === 'run') || null;
    const groups = needsOf(rows, { today, delivering, made });
    const fresh = groups.filter((g) => !g.delivering); const inWork = groups.filter((g) => g.delivering);
    const count = (list) => list.reduce((n, g) => n + g.needs.length, 0);

    /* partner meetings this week */
    const out = new Set((skip || []).map(str));
    const week = weekOf(today);
    /* the target asks for the working days; a meeting on a day off that week still counts toward it, as on the B2B tab */
    const mon = week.length ? addDays(week[0], -((new Date(week[0] + 'T12:00:00Z').getUTCDay() + 6) % 7)) : null;
    const inWeek = (d) => Boolean(mon) && d >= mon && d >= MEET_FROM && d <= addDays(mon, 4);
    const live = (Array.isArray(meetings) ? meetings : []).filter((m) => m && (m.status === 'held' || m.status === 'scheduled') && inWeek(str(m.day)) && !out.has(str(m.key).split('|')[0]));
    const metN = live.filter((m) => m.status === 'held').length;
    const booked = live.filter((m) => m.status === 'scheduled').length;
    const meetTarget = week.length * MEET_PER_DAY;

    return {
      today, from: c.from, to: c.to, left, state,
      revenue: c.revenue, target: c.target.revenue, gap,
      open: c.openValue, openCount: c.openCount, openNoAmount, openNoNext: (c.openDeals || []).filter((d) => !one(d.next_step)).length, toFix,
      hold: c.holdValue || 0, holdCount: c.holdCount || held.length, held,
      perWeek: gap > 0 && left > 0 ? Math.ceil(gap / (left / 5) / 100) * 100 : 0,
      tracks, direct: direct ? { revenue: direct.revenue, open: direct.openValue, openCount: direct.openCount } : null,
      needs: count(fresh), needPeople: fresh.length, needsInWork: count(inWork), groups, reviewAt: run ? str(run.at) : null, reviewed: Boolean(run),
      meet: { held: metN, booked, target: meetTarget, short: Math.max(0, meetTarget - metN - booked), weekFrom: week[0] || null, weekTo: week[week.length - 1] || null, nextWeek: week.length ? week[0] > today : false },
    };
  }

  const api = { pathOf, weekOf, weekdaysBetween, laidOver, missingOf, needsOf, needDeal, MEET_PER_DAY, SIGNAL_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root) return;
  root.CC_TARGET = api;
  if (!root.document || !root.dash) return;

  /* ---------- the card ---------- */
  const dash = root.dash;
  const document = root.document;
  const CT = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const money = (v) => '$' + Math.round(Number(v) || 0).toLocaleString('en-US');
  const intF = (v) => Number(v || 0).toLocaleString('en-US');
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDay = (t) => dayFmt.format(new Date(t));
  const dayF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const shortF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' ? d.data || [] : null; };
  const STATE = { met: ['Target met', 'ok'], reachable: ['In reach if the open deals close', 'info'], short: ['Not in reach yet', 'dim'] }; /* far off is not late: red is kept for what is (Dec 27, 2026) */
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;

  const goTab = (id, anchor) => () => {
    const tab = document.getElementById('tab-' + id);
    if (tab) tab.click();
    if (anchor) requestAnimationFrame(() => { const n = root.CC_REVEAL ? root.CC_REVEAL(anchor) : document.getElementById(anchor); if (n) n.scrollIntoView({ block: 'start' }); });
  };
  /* a tab this login does not see gets no link, and data its role was not given says so (backend/scope.js) */
  const tabOk = (id) => { const t = document.getElementById('tab-' + id); return Boolean(t) && !t.hidden && (typeof root.CC_TAB_OK !== 'function' || root.CC_TAB_OK(id)); };
  const scoped = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return Boolean(d && d.scope); };
  const go = (label, id, anchor, title) => {
    if (!tabOk(id)) return '';
    const b = el('button', 'cc-tg-go', label);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', goTab(id, anchor));
    return b;
  };
  const line = (...parts) => { const p = el('p', 'cc-tg-line'); parts.forEach((x) => p.append(x instanceof Node ? x : document.createTextNode(str(x)))); return p; };
  const b = (text) => el('b', null, text);

  const btn = (cls, text, fn, title) => { const x = el('button', cls, text); x.type = 'button'; if (title) x.title = title; x.addEventListener('click', fn); return x; };
  const link = (mod, id, text) => { const a = el('a', 'cc-zlink', text); a.href = `https://crm.zoho.com/crm/org899412015/tab/${mod}/${id}`; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const canSet = () => Boolean(root.CC_DEAL_EDIT && root.CC_DEAL_EDIT.can());

  /* which of the three lists is open in each place, and which people's needs are unfolded; kept across redraws */
  const st = { myday: { open: null, all: {}, who: new Set() }, deals: { open: null, all: {}, who: new Set() } };
  const SHOW = 8;

  const build = (where) => {
    const card = el('section', 'cc-card cc-tg');
    card.id = 'cc-tg-' + where;
    card.setAttribute('aria-labelledby', card.id + '-title');
    return card;
  };
  const moreBtn = (where, key, total, noun) => {
    const S = st[where];
    if (total <= SHOW) return null;
    return btn('cc-go', S.all[key] ? `Show the first ${SHOW}` : `Show all ${intF(total)} ${noun}`, () => { S.all[key] = !S.all[key]; draw(where); });
  };
  const table = (label, heads, rows) => {
    const wrap = el('div', 'cc-tg-wrap'); const t = el('table', 'cc-tbl cc-tg-tbl'); t.setAttribute('aria-label', label);
    const hr = el('tr'); heads.forEach(([h, num]) => { const th = el('th', num ? 'cc-num' : null, h); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr); const tb = el('tbody'); rows.forEach((cells) => { const tr = el('tr'); cells.forEach((c) => tr.append(c)); tb.append(tr); });
    t.append(thead, tb); wrap.append(t);
    return wrap;
  };
  const td = (cls, ...kids) => { const c = el('td', cls); kids.forEach((k) => c.append(k instanceof Node ? k : document.createTextNode(str(k)))); return c; };
  const setBtn = (d, field, text) => btn('cc-de-set', text, () => root.CC_DEAL_EDIT.open(d.id, field), `Set it in Zoho for ${d.deal}`);
  const dealTable = (label, list) => table(label, [['Deal'], ['Client'], ['Stage'], ['Amount', true], ['Next step'], ['Last changed']], list.map((d) => [
    td(null, d.id ? link('Potentials', d.id, d.deal) : d.deal),
    td(null, d.contact && d.contact_id ? link('Contacts', d.contact_id, d.contact) : d.contact || '', ...(d.account ? [el('small', null, d.account)] : [])),
    td(null, d.stage || '—'),
    td('cc-num', d.amount > 0 ? money(d.amount) : canSet() ? setBtn(d, 'amount', 'Set amount') : 'Enter amount in CRM'),
    td('cc-tg-next', one(d.next_step) ? one(d.next_step) : canSet() ? setBtn(d, 'next', 'Set next step') : 'Not set'),
    td(null, d.modified ? shortF(d.modified) : '—'),
  ]));

  const quote = (e) => {
    const p = el('p', 'cc-tg-quote', `${one(e.src)}, ${shortF(ctDay(Date.parse(e.at)))}${e.speaker ? ', ' + one(e.speaker) : ''}: “${one(e.quote)}”`);
    if (e.link && /^https:\/\//.test(e.link)) { const a = el('a', 'cc-zlink', 'Open the call'); a.href = e.link; a.target = '_blank'; a.rel = 'noopener'; p.append(' ', a); }
    return p;
  };
  const needItem = (g, x, today) => {
    const li = el('li', 'cc-tg-need');
    const head = el('p', 'cc-tg-needhead'); head.append(b(one(x.need)), ' ', el('span', 'cc-tg-tag' + (x.implied ? '' : ' is-asked'), x.implied ? 'Implied' : 'Asked'));
    if (x.conf === 'low') head.append(' ', el('span', 'cc-tg-tag', 'Low confidence'));
    li.append(head);
    if (x.ev && x.ev[0]) li.append(quote(x.ev[0]));
    /* zoho-change.js puts Create deal in Zoho here, filled in from the need, for a login that may change Zoho */
    if (g.zid) { const slot = el('span', 'cc-tg-make'); slot.dataset.zneed = JSON.stringify({ zid: g.zid, ...needDeal(x, today) }); li.append(slot); }
    return li;
  };
  const needsList = (where, p) => {
    const S = st[where]; const box = el('div', 'cc-tg-people');
    const list = S.all.needs ? p.groups : p.groups.slice(0, SHOW);
    list.forEach((g) => {
      const k = g.zid || g.name; const sec = el('section', 'cc-tg-person'); const open = S.who.has(k);
      const h = el('h4'); h.append(g.zid ? link('Contacts', g.zid, g.name) : g.name);
      const sub = el('p', 'cc-tg-dim', [g.company, plural(g.needs.length, 'need', 'needs'), g.asked ? `${intF(g.asked)} asked outright` : 'none asked outright'].filter(Boolean).join(' · '));
      sec.append(h, sub);
      if (g.delivering) { const w = el('p', 'cc-tg-dim'); w.append('We are delivering ', g.delivering.id ? link('Potentials', g.delivering.id, g.delivering.deal) : g.delivering.deal, ' for them, so check first whether this is part of it.'); sec.append(w); }
      const ul = el('ul', 'cc-tg-needs'); (open ? g.needs : g.needs.slice(0, 2)).forEach((x) => ul.append(needItem(g, x, p.today))); sec.append(ul);
      if (g.needs.length > 2) sec.append(btn('cc-go', open ? 'Show 2' : `Show ${intF(g.needs.length - 2)} more from ${g.name.split(' ')[0]}`, () => { if (open) S.who.delete(k); else S.who.add(k); draw(where); }));
      box.append(sec);
    });
    const more = moreBtn(where, 'needs', p.groups.length, 'people'); if (more) box.append(more);
    return box;
  };

  const fill = (card, where) => {
    const c = rowsOf('c90');
    card.replaceChildren();
    const head = el('div', 'cc-tg-head');
    const title = el('h2', null, 'Path to target');
    title.id = card.id + '-title';
    head.append(title);
    card.append(head);
    if (!c || !c[0]) { card.append(el('p', 'cc-tg-line cc-tg-dim', 'Loading the deals from Zoho…')); return; }
    const S = st[where];
    const mt = rowsOf('mt3_meetings');
    const ppl = rowsOf('b2b_people');
    const Z = root.CC_ZCHANGE;
    /* a signed deal still being delivered (stage Closed, not Work Completed or Amount Settled), by its contact or company */
    const work = (rowsOf('rb_deals') || []).filter((d) => str(d.Stage) === 'Closed' && (!d.Stage_full || str(d.Stage_full) === 'Closed'));
    const inWork = new Map(); work.forEach((d) => { const v = { id: str(d.id), deal: one(d.Deal_Name) || 'their project' }; [d.Contact_Name_id && 'c' + d.Contact_Name_id, d.Account_Name && 'a' + one(d.Account_Name).toLowerCase()].filter(Boolean).forEach((k) => { if (!inWork.has(k)) inWork.set(k, v); }); });
    const made = new Set(Z && Z.log ? Z.log().filter((x) => x.kind === 'deal_create' && x.new).map((x) => `${str(x.about)}|${one(x.new.name)}`) : []);
    /* people and companies as Zoho names them now, whatever the review called them */
    const who = new Map((rowsOf('qa_contact_rows') || []).map((x) => [str(x.id), x]));
    const signals = (rowsOf('deal_signals') || []).map((x) => { const z = x && x.kind === 'need' ? who.get(str(x.zid)) : null; return z ? { ...x, name: z.name || x.name, company: z.account || x.company } : x; });
    const p = pathOf({
      c: laidOver(c[0], Z && Z.valueOf ? Z.valueOf : null), meetings: mt, signals, today: ctDay(Date.now()), skip: (ppl || []).filter((x) => x.dnc).map((x) => x.id),
      delivering: (zid, company) => inWork.get('c' + zid) || (company ? inWork.get('a' + company.toLowerCase()) : null), made: (zid, name) => made.has(`${zid}|${name}`),
    });
    const [word, tone] = STATE[p.state] || STATE.short;
    head.append(el('span', 'cc-tg-pill cc-tg-' + tone, word));

    /* 1. the money */
    const sum = el('div', 'cc-tg-sum');
    const fig = (big, small) => { const d = el('div', 'cc-tg-fig'); d.append(el('span', 'cc-tg-big', big), el('span', 'cc-tg-small', small)); return d; };
    sum.append(
      fig(money(p.revenue), `closed of ${money(p.target)}`),
      fig(money(p.gap), p.gap ? `still needed${p.perWeek ? `, about ${money(p.perWeek)} a week` : ''}` : 'nothing left to close'),
      fig(intF(p.left), `${p.left === 1 ? 'working day' : 'working days'} left, through ${shortF(p.to)}`),
    );
    card.append(sum);
    /* what this week can do about it (week-step.js): the money moves in single deals, so the step is counted in deals */
    const WS = root.CC_WEEK_STEP; const made7 = rowsOf('rb_rows');
    const step = WS && made7 && p.gap ? WS.stepOf(made7.map((d) => d.created), { today: ctDay(Date.now()), off: typeof CC_RULES === 'undefined' ? null : CC_RULES.daysOff }) : null;
    if (step) {
      const l = el('p', 'cc-tg-line cc-tg-step'); l.title = WS.why(step);
      l.append(b('Step for this week: '), `${plural(step.step, 'new client deal', 'new client deals')} logged, ${!step.left ? `reached with ${intF(step.now)}` : step.now ? `${intF(step.now)} so far` : 'none so far'} (we have averaged ${step.avg} a week)${p.openNoNext ? `, and a next step on ${p.openNoNext === 1 ? 'the open deal' : `the ${intF(p.openNoNext)} open deals`} that ${p.openNoNext === 1 ? 'has' : 'have'} none` : ''}.`);
      card.append(l);
    }
    /* My day is for today: the money and the step stand there, what can close it and each campaign's number open on request */
    if (where === 'myday') {
      const x = btn('cc-go cc-tg-whole', S.whole ? 'Hide the detail' : 'Show what can close it', () => { S.whole = !S.whole; draw(where); }); x.setAttribute('aria-expanded', String(Boolean(S.whole))); head.append(x);
      if (!S.whole) return;
    }

    /* 2. what can close it */
    card.append(el('h3', 'cc-tg-h', p.gap ? `What can close the ${money(p.gap)}` : 'What else is open'));
    const led = el('div', 'cc-tg-led');
    const row = (key, label, count, amount, note, action, list) => {
      const r = el('div', 'cc-tg-row' + (key === 'hold' ? ' is-hold' : ''));
      const open = S.open === key && Boolean(list);
      const a = el('p', 'cc-tg-rl'); a.append(b(label), el('span', 'cc-tg-rn', note));
      const n = el('p', 'cc-tg-rv'); n.append(el('b', null, amount), el('span', 'cc-tg-rn', count));
      r.append(n, a);
      if (list) { const x = btn('cc-chip cc-tg-open', open ? 'Hide the list' : action, () => { S.open = open ? null : key; draw(where); }); x.setAttribute('aria-expanded', String(open)); r.append(x); }
      led.append(r);
      if (open) { const box = el('div', 'cc-tg-list-in'); box.append(...list().filter(Boolean)); led.append(box); }
    };
    const hasN = (n, what) => `${intF(n)} ${n === 1 ? 'has' : 'have'} no ${what}`;
    const fixNote = [p.openNoAmount && `${hasN(p.openNoAmount, 'amount')}, so the real figure is higher.`, p.openNoNext && `${hasN(p.openNoNext, 'next step')}.`].filter(Boolean).join(' ');
    row('open', 'Deals being worked on', plural(p.openCount, 'deal', 'deals'), money(p.open), fixNote || 'Every one has an amount and a next step.',
      p.toFix.length ? `Fill in the ${intF(p.toFix.length)}` : 'See them', p.openCount ? () => {
        const list = p.toFix.length ? p.toFix : (laidOver(c[0], Z && Z.valueOf ? Z.valueOf : null).openDeals || []).slice().sort(byStage);
        return [dealTable(p.toFix.length ? 'Deals with no amount or next step' : 'Deals being worked on', S.all.open ? list : list.slice(0, SHOW)), moreBtn(where, 'open', list.length, 'deals')];
      } : null);
    if (p.holdCount) row('hold', 'On Hold', plural(p.holdCount, 'deal', 'deals'), money(p.hold), 'Not counted: nobody is working these. Revive one by moving it off Hold in Zoho, or close it.', 'See them', () => [dealTable('Deals on Hold', S.all.hold ? p.held : p.held.slice(0, SHOW)), moreBtn(where, 'hold', p.held.length, 'deals')]);
    if (!p.reviewed) row('needs', 'Needs with no deal', '', '—', scoped('deal_signals') ? 'The daily review of conversations is not part of this login’s data.' : 'The daily review of conversations is not in this build, so needs people voiced cannot be counted.', '', null);
    else {
      row('needs', 'Needs with no deal', p.needs ? `from ${plural(p.needPeople, 'person', 'people')}` : '', p.needs ? plural(p.needs, 'need', 'needs') : 'None', [p.needs ? `Said on calls, in email or in chats in the last ${SIGNAL_DAYS} days, and in no deal yet.` : `The daily review of ${shortF(ctDay(Date.parse(p.reviewAt)))} found none.`,
        p.needsInWork ? `Another ${intF(p.needsInWork)} may be part of work already signed.` : ''].filter(Boolean).join(' '), 'See them', p.groups.length ? () => [needsList(where, p)] : null);
    }
    card.append(led);

    /* 3. each campaign track against its own number, and the meetings that feed it */
    card.append(el('h3', 'cc-tg-h', 'Each campaign against its own number'));
    const ul = el('ul', 'cc-tg-list');
    p.tracks.forEach((t) => {
      const li = el('li');
      li.append(b(t.label + ': '));
      if (t.state === 'met') li.append(`${money(t.revenue)} closed, target of ${money(t.target)} met.`);
      else {
        li.append(`${money(t.revenue)} of ${money(t.target)}. Needs ${money(t.need)} more; its deals being worked on carry ${money(t.open)}`);
        if (t.openNoAmount) li.append(` (${plural(t.openNoAmount, 'has', 'have')} no amount)`);
        li.append(t.short > 0
          ? `, so it is ${money(t.short)} short even if every one closes${t.moreDeals ? `: about ${plural(t.moreDeals, 'more deal', 'more deals')} at the goal sheet’s average of ${money(t.avg)}` : ''}.`
          : ', which covers it if they close.');
      }
      ul.append(li);
    });
    if (p.direct && (p.direct.revenue || p.direct.openCount)) {
      const li = el('li');
      li.append(b('Direct: '), `${money(p.direct.revenue)} closed and ${money(p.direct.open)} being worked on across ${plural(p.direct.openCount, 'deal', 'deals')} with no referrer. It counts toward the total and toward neither campaign.`);
      ul.append(li);
    }
    const m = el('li');
    if (!mt) m.append(b('Partner meetings: '), scoped('mt3_meetings') ? 'not part of this login’s data.' : 'not loaded yet.');
    else if (!p.meet.target) m.append(b('Partner meetings: '), 'no weekday target applies this week.');
    else {
      m.append(b(`Partner meetings ${p.meet.nextWeek ? 'next week' : 'this week'}: `), `${intF(p.meet.held)} held and ${intF(p.meet.booked)} booked of ${intF(p.meet.target)} (3 a working day)`,
        p.meet.short ? `; ${plural(p.meet.short, 'more', 'more')} to book by ${new Date(p.meet.weekTo + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })}. ` : '; the week is covered. ');
      if (where !== 'today') m.append(go('Who to ask', 'today', 'b2-mt3', 'Partner meetings on the B2B tab'));
    }
    ul.append(m);
    card.append(ul);
    const note = el('p', 'cc-tg-note', `Campaign ${dayF(p.from)} to ${dayF(p.to)}, from the goal sheet. Revenue is the amount of client deals that entered Closed in that window; a deal with no amount counts as closed and adds no dollars. Weekends and the goal sheet’s days off are not working days. Needs come from the daily review and carry no dollars: nobody has priced them. `);
    if (where !== 'deals') note.append(go('Open the 90-day card', 'deals', 'cc-c90', 'The 90-day card on the Deals tab'));
    card.append(note);
  };

  /* Two places hold it: the slot My day leaves (#md-target), and the top of the Deals tab, above the 90-day card. */
  const cards = {};
  const place = () => {
    const md = document.getElementById('md-target');
    if (md && !cards.myday) { cards.myday = build('myday'); md.append(cards.myday); }
    if (md && cards.myday && !md.contains(cards.myday)) md.append(cards.myday);
    const kp = document.getElementById('dl-kpis');
    const host = kp && (kp.closest('.cc-card') || kp);
    if (host && !cards.deals) { cards.deals = build('deals'); host.after(cards.deals); }
    /* the 90-day card mounts itself after the same anchor, whenever it first draws: this card stays above it */
    const c90 = document.getElementById('cc-c90');
    if (cards.deals && c90 && cards.deals.nextElementSibling !== c90) c90.before(cards.deals);
  };
  const draw = (where) => {
    place();
    if (cards[where]) { try { fill(cards[where], where); } catch (err) { /* the tab still works without the card */ } }
  };
  root.CC_TARGET.render = () => draw('myday');
  /* one listener per tab, so each card is drawn when its own tab is opened */
  const start = () => {
    place(); dash.onData(() => draw('myday'), 'myday'); dash.onData(() => draw('deals'), 'deals');
    /* an amount, a next step or a deal set from here changes this card at once */
    let sig = '';
    root.addEventListener('cc-zc-change', () => {
      const Z = root.CC_ZCHANGE; const s = [Z && Z.can(), Z && Z.log().filter((x) => x.module === 'Deals').map((x) => x.id).pop()].join('|');
      if (s === sig) return;
      sig = s;
      const on = typeof dash.activeTab === 'function' ? dash.activeTab() : null;
      ['myday', 'deals'].forEach((w) => { if (on === w || on == null) draw(w); else if (typeof dash.stale === 'function') dash.stale(w); });
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
