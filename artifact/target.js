/* Path to target (Hemang, Dec 10, 2026): one card, on My day and on the Deals tab, that says where the 90-day
   campaign stands and what would close the gap, in the order a person would ask it.

   The 90-day card on the Deals tab already says whether each track's own open deals can cover its target. What it
   does not say is what else is in reach. This card puts the three things side by side:
     1. the money: closed against the target, what is still needed, and how much of that the open deals carry;
     2. where more deals could come from, as counts and never dollars: needs people voiced that have no deal yet (the
        daily review), open client deals with no Amount (so the pipeline reads low), and how many more deals each
        track needs at the goal sheet's own average deal;
     3. the meetings that feed it: partner meetings held and booked this week against 3 a weekday.
   Every figure is read from a calc or dataset the page already holds (c90, mt3_meetings, deal_signals); nothing is
   estimated beyond the arithmetic the card states. Each line opens the tab that holds its records.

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

  /* c: the c90 calc's one row; meetings: mt3_meetings rows; signals: deal_signals rows; skip: contact ids left out
     of the meeting count (Do Not Contact). Returns plain numbers and words, no nodes. */
  function pathOf({ c, meetings, signals, today, skip }) {
    if (!c) return null;
    const left = today > c.to ? 0 : weekdaysBetween(today < c.from ? c.from : addDays(today, 1), c.to);
    const gap = Math.max(0, c.target.revenue - c.revenue);
    const openNoAmount = (c.openDeals || []).filter((d) => !(d.amount > 0)).length;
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
    const fresh = (x) => { const t = Date.parse(str(x.last)); return !Number.isFinite(t) || (Date.parse(today + 'T23:59:59Z') - t) / DAY <= SIGNAL_DAYS; };
    const needs = rows.filter((x) => x && x.kind === 'need' && !x.covered && fresh(x));
    const needPeople = new Set(needs.map((x) => str(x.zid)).filter(Boolean)).size;

    /* partner meetings this week */
    const out = new Set((skip || []).map(str));
    const week = weekOf(today);
    const live = (Array.isArray(meetings) ? meetings : []).filter((m) => m && (m.status === 'held' || m.status === 'scheduled') && week.includes(str(m.day)) && !out.has(str(m.key).split('|')[0]));
    const held = live.filter((m) => m.status === 'held').length;
    const booked = live.filter((m) => m.status === 'scheduled').length;
    const meetTarget = week.length * MEET_PER_DAY;

    return {
      today, from: c.from, to: c.to, left, state,
      revenue: c.revenue, target: c.target.revenue, gap,
      open: c.openValue, openCount: c.openCount, openNoAmount,
      perWeek: gap > 0 && left > 0 ? Math.ceil(gap / (left / 5) / 100) * 100 : 0,
      tracks, direct: direct ? { revenue: direct.revenue, open: direct.openValue, openCount: direct.openCount } : null,
      needs: needs.length, needPeople, reviewAt: run ? str(run.at) : null, reviewed: Boolean(run),
      meet: { held, booked, target: meetTarget, short: Math.max(0, meetTarget - held - booked), weekFrom: week[0] || null, weekTo: week[week.length - 1] || null, nextWeek: week.length ? week[0] > today : false },
    };
  }

  const api = { pathOf, weekOf, weekdaysBetween, MEET_PER_DAY, SIGNAL_DAYS };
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
  const ctDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const dayF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const shortF = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' ? d.data || [] : null; };
  const STATE = { met: ['Target met', 'ok'], reachable: ['In reach if the open deals close', 'info'], short: ['Not in reach yet', 'bad'] };
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;

  const goTab = (id, anchor) => () => {
    const tab = document.getElementById('tab-' + id);
    if (tab) tab.click();
    if (anchor) requestAnimationFrame(() => { const n = document.getElementById(anchor); if (n) n.scrollIntoView({ block: 'start' }); });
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

  const build = (where) => {
    const card = el('section', 'cc-card cc-tg');
    card.id = 'cc-tg-' + where;
    card.setAttribute('aria-labelledby', card.id + '-title');
    return card;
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
    const mt = rowsOf('mt3_meetings');
    const ppl = rowsOf('b2b_people');
    const p = pathOf({ c: c[0], meetings: mt, signals: rowsOf('deal_signals'), today: ctDay(Date.now()), skip: (ppl || []).filter((x) => x.dnc).map((x) => x.id) });
    const [word, tone] = STATE[p.state] || STATE.short;
    head.append(el('span', 'cc-tg-pill cc-tg-' + tone, word));

    /* 1. the money */
    const sum = el('div', 'cc-tg-sum');
    const fig = (big, small) => { const d = el('div', 'cc-tg-fig'); d.append(el('span', 'cc-tg-big', big), el('span', 'cc-tg-small', small)); return d; };
    sum.append(
      fig(money(p.revenue), `closed of ${money(p.target)}`),
      fig(money(p.gap), p.gap ? 'still needed' : 'nothing left to close'),
      fig(intF(p.left), `${p.left === 1 ? 'working day' : 'working days'} left, through ${shortF(p.to)}`),
    );
    card.append(sum);
    if (p.gap && p.perWeek) card.append(line('That is about ', b(money(p.perWeek)), ' a week from here. Open client deals carry ', b(money(p.open)), ` across ${plural(p.openCount, 'deal', 'deals')}`,
      p.openNoAmount ? `, and ${plural(p.openNoAmount, 'of them has', 'of them have')} no Amount in Zoho, so the real figure is higher` : '', '. ',
      where === 'deals' ? '' : go('Open the deals', 'deals', 'cc-c90', 'The 90-day card on the Deals tab')));

    /* 2. each campaign track against its own number */
    const ul = el('ul', 'cc-tg-list');
    p.tracks.forEach((t) => {
      const li = el('li');
      li.append(b(t.label + ': '));
      if (t.state === 'met') li.append(`${money(t.revenue)} closed, target of ${money(t.target)} met.`);
      else {
        li.append(`${money(t.revenue)} of ${money(t.target)}. Needs ${money(t.need)} more; its open deals carry ${money(t.open)}`);
        if (t.openNoAmount) li.append(` (${plural(t.openNoAmount, 'has', 'have')} no Amount)`);
        li.append(t.short > 0
          ? `, so it is ${money(t.short)} short even if every one closes${t.moreDeals ? `: about ${plural(t.moreDeals, 'more deal', 'more deals')} at the goal sheet’s average of ${money(t.avg)}` : ''}.`
          : ', which covers it if they close.');
      }
      ul.append(li);
    });
    if (p.direct && (p.direct.revenue || p.direct.openCount)) {
      const li = el('li');
      li.append(b('Direct: '), `${money(p.direct.revenue)} closed and ${money(p.direct.open)} open across ${plural(p.direct.openCount, 'deal', 'deals')} with no referrer. It counts toward the total and toward neither campaign.`);
      ul.append(li);
    }
    card.append(ul);

    /* 3. where more could come from, as counts */
    const src = el('ul', 'cc-tg-list cc-tg-src');
    const needs = el('li');
    if (!p.reviewed) needs.append(b('Possible deals: '), scoped('deal_signals') ? 'the daily review of conversations is not part of this login’s data.' : 'the daily review of conversations is not in this build, so needs people voiced cannot be counted.');
    else {
      needs.append(b('Possible deals not in Zoho: '), p.needs
        ? `${plural(p.needs, 'need', 'needs')} voiced by ${plural(p.needPeople, 'person', 'people')} in the last ${SIGNAL_DAYS} days with no open deal, by the daily review of ${shortF(ctDay(Date.parse(p.reviewAt)))}. `
        : `none: the daily review of ${shortF(ctDay(Date.parse(p.reviewAt)))} found no need without an open deal. `);
      if (p.needs) needs.append(go('See them', 'fn', 'ft-deals', 'Possible deals on Founder Network'));
    }
    src.append(needs);
    const m = el('li');
    if (!mt) m.append(b('Partner meetings: '), scoped('mt3_meetings') ? 'not part of this login’s data.' : 'not loaded yet.');
    else if (!p.meet.target) m.append(b('Partner meetings: '), 'no weekday target applies this week.');
    else {
      m.append(b(`Partner meetings ${p.meet.nextWeek ? 'next week' : 'this week'}: `), `${intF(p.meet.held)} held and ${intF(p.meet.booked)} booked of ${intF(p.meet.target)} (3 a weekday)`,
        p.meet.short ? `; ${plural(p.meet.short, 'more', 'more')} to book by ${new Date(p.meet.weekTo + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })}. ` : '; the week is covered. ');
      if (where !== 'today') m.append(go('Who to ask', 'today', 'b2-mt3', 'Partner meetings on the B2B tab'));
    }
    src.append(m);
    card.append(el('h3', 'cc-tg-h', 'Where more can come from'), src);
    card.append(el('p', 'cc-tg-note', `Campaign ${dayF(p.from)} to ${dayF(p.to)}, from the goal sheet. Revenue is the Amount of client deals that entered Closed in that window; a deal with no Amount counts as closed and adds no dollars. Possible deals and meetings are counts, never dollars: nothing in Zoho says what they are worth.`));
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
  const start = () => { place(); dash.onData(() => draw('myday'), 'myday'); dash.onData(() => draw('deals'), 'deals'); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
