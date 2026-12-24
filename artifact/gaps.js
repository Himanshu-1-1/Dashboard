/* Sales process: where it falls short, and what to do about it (Hemang, Dec 16, 2026). The view.

   Public passcode-locked site only, for logins that hold all the data. Tab `gaps`, root `#gp-root`. The rules are
   artifact/gaps-rules.js (window.CC_GAPS): this file only gathers the rows the other tabs already work out, hands them
   to the three chain builders and draws what comes back. It adds no rule of its own, so a stage here can never
   disagree with the card it was read from: follow-ups and new two-way conversations are Who we spoke with's own lists
   (CC_SPOKE.series), partner meetings are `mt3_meetings`, Founder Network is Founder Network Today's own model
   (CC_FN_DAY.model), deals are `rb_rows` and the 90-day card's `c90`.

   What is drawn, per chain (B2B partners, Founder Network, ICP prospecting):
     the line        each stage as a length of pipe whose bore is the stage against its own target; the dashed outline
                     is the target; the narrowest stage with people waiting in front of it is the constraint
     what to do      for the constraint or the stage picked: where to start (from our own records), the rules the team
                     already set, what the weekly research found (each with its source), an outside figure beside ours
     work sitting    the lists already waiting on us, each opening its people
     on the call     recorded sales calls scored against the rubric by the daily job: what is met and missed, with the
                     sentence from the call behind every yes

   Datasets read beyond the other tabs': `coach_library` (the weekly research) and `call_scores` (the daily call
   scoring), both sealed, both empty until their job has run. Nothing is written anywhere from here. */
(function (root) {
  'use strict';
  if (!root || !root.document || !root.dash || !root.CC_GAPS) return;
  const G = root.CC_GAPS;
  const dash = root.dash;
  const document = root.document;
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; };
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const n = document.createElementNS(SVG, tag); Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  const intF = (v) => Math.round(Number(v) || 0).toLocaleString('en-US');
  const num = (v) => (v == null ? '' : (Math.abs(Number(v)) >= 20 ? Math.round(Number(v)) : Math.round(Number(v) * 10) / 10).toLocaleString('en-US'));
  const pct = (v) => (v == null ? '' : Math.round(v * 100) + '%');
  const dayF = (day) => (day ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) : '');
  const dayY = (day) => (day ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const plural = (n, one, many) => `${intF(n)} ${Number(n) === 1 ? one : many}`;
  const rowsOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d && d.status === 'ok' ? d.data || [] : null; };
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const MOD = { Deals: 'Potentials', Accounts: 'Accounts', Contacts: 'Contacts' };
  const TAB = 'gaps';
  const SHOW = 12;
  const tabOk = (id) => { const t = document.getElementById('tab-' + id); return Boolean(t) && !t.hidden && (typeof root.CC_TAB_OK !== 'function' || root.CC_TAB_OK(id)); };
  const fullData = () => !root.CC_SCOPE || root.CC_SCOPE.full !== false;

  const st = { chain: 'b2b', stage: {}, auto: {}, week: null, leak: null, all: {}, call: null, item: null, sym: null, how: false };

  /* ---------- gather: the rows the other tabs already hold ---------- */
  let memo = { key: null, model: null };
  const safe = (fn, fallback) => { try { const v = fn(); return v == null ? fallback : v; } catch (err) { return fallback; } };
  function gather() {
    const today = G.ctDay(new Date().toISOString());
    const contacts = new Map((rowsOf('qa_contact_rows') || []).map((c) => [str(c.id), { name: c.name, account: c.account || '', owner: c.assigned || '' }]));
    const c90 = (rowsOf('c90') || [])[0] || null;
    const rb = rowsOf('rb_rows') || [];
    const b2b = G.chainB2B({
      today, who: (id) => contacts.get(id) || null,
      people: (rowsOf('b2b_people') || []).map((p) => Object.assign({}, p, { priority: str(p.priority) })),
      added: rowsOf('b2b_added_rows') || [],
      li: rowsOf('p3_events') || [],
      spoke: safe(() => root.CC_SPOKE && root.CC_SPOKE.series && root.CC_SPOKE.series(), null),
      meetings: rowsOf('mt3_meetings') || [], meetingsFrom: '2026-11-01',
      plan: rowsOf('p1_meet_plan') || [],
      agreements: rowsOf('agreements') || [],
      rb, c90,
      follow: safe(() => root.CC_FOLLOW_VIEW && root.CC_FOLLOW_VIEW.people(), []),
    });
    const m = safe(() => root.CC_FN_DAY && root.CC_FN_DAY.model(), null);
    const person = (r, detail, day) => ({ id: str(r.zid), name: r.name, account: r.company || '', owner: r.owner || '', detail: detail || '', day: day || '' });
    const fnIn = m ? {
      rows: (m.rows || []).map((r) => ({ id: str(r.zid), name: r.name, company: r.company, owner: r.owner, touches: r.touches || [], meetDays: r.meetDays || [], intros: (r.intros || []).map((i) => ({ day: i.day, name: [i.kind === 'Referred a deal' ? 'a deal for ' + str(i.who) : str(i.who), i.kind === 'Referred a deal' ? '' : str(i.company)].filter(Boolean).join(', '), referred: i.kind === 'Referred a deal' })) })),
      goals: (root.FN_TODAY && root.FN_TODAY.SET && root.FN_TODAY.SET.weekGoals) || {},
      stages: Object.fromEntries((m.stages || []).map((s) => [s.stage, s.list.length])),
      lists: {
        owe: ((m.queue && m.queue.commits) || []).filter((a) => a.r && a.type !== 'Prepare').map((a) => person(a.r, a.type + (a.text ? ': ' + a.text : ''))),
        missed: (m.missed || []).flatMap((g) => g.list.map((r) => person(r, `${g.label}: ${r.sinceTouch} days since contact, due every ${g.cadence}`, r.lastTouch && r.lastTouch.day))),
        needs: (m.dealsToCreate || []).map((x) => person(x.r, str(x.sig && x.sig.need), x.sig && x.sig.last ? G.ctDay(x.sig.last) : '')),
        out: (m.agreementsOut || []).map((x) => person(x.r, `${x.state}; sent ${x.wd} weekdays ago`, x.sent)),
        idle: (m.signedNoIntro || []).map((x) => person(x.r, `Signed ${x.days} days ago, no introduction on record`, x.on)),
      },
      partial: safe(() => root.CC_FN_DAY.feed() !== 'ok', true),
    } : null;
    const fn = G.chainFN({ today, fn: fnIn, rb, c90 });
    if (!m) fn.note = 'Founder Network has not loaded yet. Open the Founder Network tab once, or wait a moment.';
    const isOpen = (d) => safe(() => CC_RULES.isOpen(d), !/closed/i.test(str(d.stage)));
    const cp = safe(() => CC_RULES.period, null); /* the campaign dates every scorecard is paced over (index.html) */
    const span = (a, b) => (Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5;
    const period = cp ? { share: Math.max(0, Math.min(1, span(cp.start, today) / span(cp.start, cp.end))), weeks: span(cp.start, cp.end) / 7, label: `${cp.startLabel} to ${cp.endLabel}, 2027`, by: 'by ' + cp.endLabel } : null;
    const icp = G.chainICP({
      today, period, funnel: rowsOf('funnel') || [],
      people: (rowsOf('campaign_people') || []).filter((p) => p.campaign === 'icp'),
      accounts: rowsOf('icp_account_list') || [],
      meetings: (rowsOf('meetings_tagged') || []).filter((x) => x.group === 'ICP Prospecting'),
      deals: (rowsOf('deals_tagged') || []).filter((d) => d.kind === 'Client' && d.campaign === 'ICP Prospecting').map((d) => Object.assign({}, d, { open: isOpen(d) })),
    });
    /* every held point goes through the source rule again here, so a row kept under an older rule never shows, and
       no more than SET.perVoice points from one person or site show for a weak point */
    const library = G.shownLibrary(rowsOf('coach_library') || []);
    const libRun = (rowsOf('coach_library') || []).find((e) => e && e.kind === 'run') || null;
    const libSyms = new Map((rowsOf('coach_library') || []).filter((e) => e && e.kind === 'sym').map((e) => [e.sym, e]));
    const scores = rowsOf('call_scores') || [];
    const calls = G.callPatterns(scores, today);
    const callRun = scores.find((c) => c && c.kind_row === 'run') || null;
    return { today, chains: [b2b, fn, icp], library, libRun, libSyms, calls, callRun, known: contacts };
  }
  const model = () => {
    const key = [safe(() => dash.rev && dash.rev(), 0), safe(() => root.CC_FN_DAY && root.CC_FN_DAY.feed(), ''), safe(() => root.CC_SENT && root.CC_SENT.rev(), 0), G.ctDay(new Date().toISOString())].join('|');
    if (memo.key === key && memo.model) return memo.model;
    memo = { key, model: gather() };
    return memo.model;
  };
  const drop = () => { memo = { key: null, model: null }; };

  /* ---------- small pieces ---------- */
  const TONE = { met: 'ok', near: 'warn', short: 'bad', down: 'muted', up: 'muted', ok: 'muted', thin: 'none', bare: 'none', none: 'none' };
  const stateWord = (s, isC) => { const w = el('span', 'cc-gp-state cc-gp-tone-' + (TONE[s.state] || 'none')); w.append(el('i'), document.createTextNode(isC ? 'Constraint' : G.STATE[s.state] || '')); return w; };
  const nameCell = (r, known) => {
    const td = el('td');
    const label = r.name || (r.mod === 'Deals' ? 'Deal' : 'Contact');
    if ((!r.mod || r.mod === 'Contacts') && r.id && known.has(r.id) && typeof root.CC_BRIEF === 'function') {
      const b = btn('cc-gp-name', label, () => root.CC_BRIEF(r.id));
      b.dataset.cid = r.id; b.title = `Open ${label}’s brief`;
      td.append(b);
    } else if (r.mod && r.mod !== 'Contacts' && r.id) {
      const a = el('a', 'cc-gp-name', label); a.href = ZOHO + MOD[r.mod] + '/' + encodeURIComponent(r.id); a.target = '_blank'; a.rel = 'noopener';
      td.append(a);
    } else td.append(el('span', null, label));
    return td;
  };
  function table(label, rows, known, opt) {
    const o = opt || {};
    const key = o.key || label;
    const wrap = el('div', 'cc-gp-list');
    const shown = st.all[key] ? rows : rows.slice(0, SHOW);
    const t = el('table', 'cc-tbl'); t.setAttribute('aria-label', label);
    /* a column nobody fills is left out */
    const has = { account: rows.some((r) => r.account), owner: rows.some((r) => !r.mod || r.mod === 'Contacts'), detail: rows.some((r) => r.detail), day: rows.some((r) => r.day) };
    const heads = [o.first || (rows.some((r) => r.mod === 'Deals') ? 'Deal' : rows.some((r) => r.mod === 'Accounts') ? 'Account' : 'Who'), has.account && 'Company', has.owner && 'CRM owner', has.detail && (o.detail || 'What'), has.day && (o.day || 'When')].filter(Boolean);
    const hr = el('tr'); heads.forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    shown.forEach((r) => {
      const tr = el('tr');
      tr.append(nameCell(r, known));
      if (has.account) tr.append(el('td', null, r.account || ''));
      if (has.owner) tr.append(el('td', null, r.owner || (r.mod && r.mod !== 'Contacts' ? '' : 'Not assigned')));
      if (has.detail) tr.append(el('td', 'cc-gp-detail', r.detail || ''));
      if (has.day) tr.append(el('td', 'cc-gp-day', dayY(r.day)));
      tb.append(tr);
    });
    t.append(tb);
    const sc = el('div', 'cc-b2-wrap'); sc.append(t); wrap.append(sc);
    if (rows.length > SHOW) { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st.all[key] ? `Show the first ${SHOW}` : `Show all ${intF(rows.length)}`, () => { st.all[key] = !st.all[key]; render(); })); wrap.append(bar); }
    return wrap;
  }
  const go = (label, id, anchor) => {
    if (!tabOk(id)) return null;
    return btn('cc-go', label, () => { const t = document.getElementById('tab-' + id); if (t) t.click(); if (anchor) root.requestAnimationFrame(() => { const n = root.CC_B2_VIEW ? root.CC_B2_VIEW.reveal(anchor) : document.getElementById(anchor); if (n) n.scrollIntoView({ block: 'start' }); }); });
  };
  const head = (title, sub) => { const h = el('div', 'cc-card-head'); h.append(el('h2', null, title)); if (sub) h.append(el('p', null, sub)); return h; };

  /* ---------- the line ---------- */
  const bore = (s) => {
    if (s.att != null) return Math.max(0.14, Math.min(1, s.att));
    if (s.state === 'down' && s.base > 0) return Math.max(0.14, Math.min(0.6, 0.6 * (s.recent / s.base)));
    if (s.state === 'ok' || s.state === 'up') return 0.6;
    return 0.3;
  };
  function pipe(chain) {
    const S = chain.stages; const N = S.length; const W = 100; const FULL = 72; const H = 92; const cy = H / 2;
    const h = S.map((s) => bore(s) * FULL);
    const v = svg('svg', { viewBox: `0 0 ${N * W} ${H}`, preserveAspectRatio: 'none', class: 'cc-gp-pipe', role: 'img', 'aria-label': `${chain.label}: each stage against its own target. ${G.verdictOf(chain)}` });
    const f = (x) => Math.round(x * 100) / 100;
    S.forEach((s, i) => {
      const x0 = i * W; const x1 = x0 + W; const a = x0 + W * 0.2; const b = x0 + W * 0.8;
      const up = (hh) => cy - hh / 2; const dn = (hh) => cy + hh / 2;
      const path = [];
      const edge = (y) => {
        /* left to right along one edge; y(h) gives the edge's height for a bore */
        const out = [];
        if (i > 0) { const A = x0 - W * 0.2; const y0 = y(h[i - 1]); const y1 = y(h[i]); out.push(['M', x0, (y0 + y1) / 2], ['C', (3 * A + 5 * a) / 8, (y0 + 3 * y1) / 4, (A + 3 * a) / 4, y1, a, y1]); } else out.push(['M', x0, y(h[i])], ['L', a, y(h[i])]);
        out.push(['L', b, y(h[i])]);
        if (i < N - 1) { const B = x1 + W * 0.2; const y0 = y(h[i]); const y1 = y(h[i + 1]); out.push(['C', (3 * b + B) / 4, y0, (5 * b + 3 * B) / 8, (3 * y0 + y1) / 4, x1, (y0 + y1) / 2]); } else out.push(['L', x1, y(h[i])]);
        return out;
      };
      const top = edge(up); const bot = edge(dn);
      top.forEach((c) => path.push(c[0] + c.slice(1).map(f).join(' ')));
      /* back along the bottom: the same edge, reversed */
      const rev = [];
      for (let k = bot.length - 1; k >= 1; k -= 1) {
        const c = bot[k]; const prev = bot[k - 1]; const px = prev[prev.length - 2]; const py = prev[prev.length - 1];
        if (c[0] === 'C') rev.push('C' + [c[3], c[4], c[1], c[2], px, py].map(f).join(' ')); else rev.push('L' + [px, py].map(f).join(' '));
      }
      const last = bot[bot.length - 1];
      path.push('L' + [last[last.length - 2], last[last.length - 1]].map(f).join(' '), ...rev, 'Z');
      const isC = chain.constraint && chain.constraint.key === s.key;
      if (s.att != null) {
        v.append(svg('line', { x1: x0 + 3, x2: x1 - 3, y1: up(FULL), y2: up(FULL), class: 'cc-gp-goal' }), svg('line', { x1: x0 + 3, x2: x1 - 3, y1: dn(FULL), y2: dn(FULL), class: 'cc-gp-goal' }));
      }
      v.append(svg('path', { d: path.join(' '), class: `cc-gp-seg cc-gp-seg-${TONE[s.state] || 'none'}${isC ? ' is-constraint' : ''}${st.stage[chain.key] === s.key ? ' is-open' : ''}` }));
    });
    return v;
  }
  function line(chain, M) {
    const wrap = el('div', 'cc-gp-linewrap');
    const inner = el('div', 'cc-gp-line');
    inner.style.setProperty('--gp-n', chain.stages.length);
    const flags = el('div', 'cc-gp-flags');
    chain.stages.forEach((s) => { const c = el('div', 'cc-gp-flag'); if (chain.constraint && chain.constraint.key === s.key) c.append(el('span', null, 'Held back here')); flags.append(c); });
    const row = el('div', 'cc-gp-stages');
    chain.stages.forEach((s) => {
      const isC = Boolean(chain.constraint && chain.constraint.key === s.key);
      const open = st.stage[chain.key] === s.key;
      const b = btn('cc-gp-stage' + (isC ? ' is-constraint' : ''), null, () => { st.stage[chain.key] = open ? '' : s.key; st.auto[chain.key] = false; st.week = null; st.sym = null; render(); });
      b.setAttribute('aria-expanded', String(open));
      b.append(el('span', 'cc-gp-slabel', s.label));
      const big = el('span', 'cc-gp-snum', s.type === 'pace' ? intF(s.value) : num(s.avg));
      if (s.type !== 'pace') big.append(el('small', null, ' a week'));
      b.append(big);
      b.append(el('span', 'cc-gp-ssub', s.type === 'pace' ? (s.target ? `of ${intF(s.target)}; ${num(s.expected)} due by today` : 'no target set') : s.goalWeek ? `target ${num(s.goalWeek)}` : 'no target set'));
      b.append(stateWord(s, isC));
      row.append(b);
    });
    inner.append(flags, pipe(chain), row);
    wrap.append(inner);
    return wrap;
  }

  /* ---------- one stage, opened ---------- */
  function weeks(chain, s) {
    const ser = (s.series || []).filter((w) => !w.before);
    if (!ser.length || (!ser.some((w) => w.n) && !(s.type === 'flow' && s.goalWeek))) return null;
    const goalOf = (w) => (s.type !== 'flow' || !s.goalWeek ? 0 : w.goal != null ? w.goal : s.goalWeek);
    const top = Math.max(1, ...ser.map((w) => w.n), ...ser.map(goalOf));
    const judged = new Set(s.type === 'flow' ? ser.filter((w) => !w.current && !w.pending && !w.off).slice(-G.SET.att).map((w) => w.from) : ser.filter((w) => !w.current).map((w) => w.from));
    const box = el('div', 'cc-gp-weeks');
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', `${s.label} by week`);
    ser.forEach((w) => {
      const pick = st.week === w.from;
      const col = btn('cc-gp-week' + (w.current ? ' is-current' : '') + (w.pending ? ' is-pending' : '') + (judged.has(w.from) ? ' is-judged' : '') + (pick ? ' is-picked' : ''), null, () => { st.week = pick ? null : w.from; render(); });
      col.title = w.pending ? `Week of ${dayF(w.from)}: not written up yet` : `Week of ${dayF(w.from)}: ${intF(w.n)}${w.current ? ' so far' : ''}${goalOf(w) ? `, target ${num(goalOf(w))}` : w.off ? ', no tracked day' : ''}${judged.has(w.from) ? '; one of the weeks judged' : ''}`;
      col.setAttribute('aria-pressed', String(pick));
      col.append(el('span', 'cc-gp-wn', w.pending ? '' : intF(w.n)));
      const track = el('span', 'cc-gp-wtrack');
      const bar = el('span', 'cc-gp-wbar'); bar.style.height = Math.round((w.n / top) * 100) + '%';
      track.append(bar);
      if (goalOf(w)) { const g = el('span', 'cc-gp-wgoal'); g.style.bottom = Math.round((goalOf(w) / top) * 100) + '%'; track.append(g); }
      col.append(track, el('span', 'cc-gp-wlab', w.current ? 'This week' : dayF(w.from)));
      box.append(col);
    });
    return box;
  }
  function benchLine(s, M) {
    if (!s.bench) return null;
    const b = M.library.find((e) => e.kind === 'bench' && e.metric === s.bench);
    if (!b) return null;
    const p = el('p', 'cc-gp-fact');
    p.append(el('b', null, 'Outside figure: '), document.createTextNode(`${num(b.low)} to ${num(b.high)}${b.unit} (${b.label.toLowerCase()}${b.note ? '; ' + b.note : ''}). `));
    const a = el('a', null, b.src.title || b.src.host); a.href = b.src.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    const kind = G.SRC_LABEL[b.src.kind] || '';
    p.append(document.createTextNode('Source: '), a, document.createTextNode(`${kind ? ` (${kind})` : ''}. For reference only: nobody outside measured our kind of sale, so it never colors a stage.`));
    return p;
  }
  function stagePanel(chain, s, M) {
    const box = el('div', 'cc-gp-panel');
    const isC = Boolean(chain.constraint && chain.constraint.key === s.key);
    const top = el('div', 'cc-gp-ptop');
    top.append(el('h3', null, s.label), stateWord(s, false));
    if (isC) top.append(el('span', 'cc-gp-ctag', 'The constraint'));
    top.append(btn('cc-go cc-gp-close', 'Close', () => { st.stage[chain.key] = ''; st.auto[chain.key] = false; st.week = null; render(); }));
    box.append(top, el('p', 'cc-gp-how', s.how));
    const facts = el('div', 'cc-gp-facts');
    const fact = (label, text) => { const p = el('p', 'cc-gp-fact'); p.append(el('b', null, label + ': '), document.createTextNode(text)); facts.append(p); };
    if (s.type === 'pace') {
      fact('Against the target', s.target ? `${intF(s.value)} of ${intF(s.target)} for ${s.period}; ${num(s.expected)} would be on pace by today (${pct(s.att)} of that).` : `${intF(s.value)} so far. No target was set for this step.`);
    } else if (s.goalWeek) {
      fact('Against our target', `${num(s.avg)} a week over the last ${plural(s.weeks, 'finished week', 'finished weeks')} (${dayF(s.judgedFrom)} to ${dayF(s.judgedTo)}), against ${num(s.goalWeek)} a week${s.goalText && s.goalText !== `${num(s.goalWeek)} a week` ? ` (${s.goalText})` : ''}. That is ${pct(s.att)}.`);
    } else fact('Against a target', 'No target was set for this step, so it is read against our own earlier weeks only.');
    if (s.series) fact('Against our own weeks', s.trend === 'thin' ? 'Too few on record to compare the last two weeks with the ones before.' : `${num(s.recent)} a week in the last two finished weeks, ${num(s.base)} a week in the six before: ${s.trend === 'down' ? 'falling' : s.trend === 'up' ? 'rising' : 'about level'}.`);
    if (s.conv) fact('From the stage before', s.conv.thin ? `${intF(s.conv.n)} against ${intF(s.conv.d)} ${s.conv.label}: too few to give a rate.` : `${intF(s.conv.n)} against ${intF(s.conv.d)} ${s.conv.label} (${plural(s.conv.weeks, 'finished week', 'finished weeks')}): ${pct(s.conv.pct)}.`);
    if (s.ours) fact('Our own rate', s.ours.thin ? `${intF(s.ours.n)} of ${intF(s.ours.d)} ${s.ours.label}: too few to give a rate.` : `${intF(s.ours.n)} of ${intF(s.ours.d)} ${s.ours.label}: ${pct(s.ours.pct)}.`);
    if (s.ahead != null) {
      const starved = chain.constraint && (chain.constraint.starved || []).includes(s.key);
      fact('Waiting in front of it', `${intF(s.ahead)}${s.aheadWhat ? ` (${s.aheadWhat})` : ''}.` + (starved ? ' That is too few for this stage to do its work, so it is short because the one before it sends too few.' : ''));
    }
    if (s.until && s.series && s.series.some((w) => w.pending)) fact('Not written up yet', `The follow-up log reaches ${dayY(s.until)}. Later weeks are left out, never counted as a miss.`);
    const b = benchLine(s, M); if (b) facts.append(b);
    box.append(facts);
    const wk = weeks(chain, s);
    if (wk) box.append(wk, el('p', 'cc-gp-fine', s.type === 'flow' ? `Dark bars are the weeks judged${s.goalWeek ? '; the dashed line is the target' : ''}; the outlined bar is this week so far. Pick a bar for that week’s records.` : 'By the week each was recorded; the outlined bar is this week so far. The stage itself is judged on the whole period, not on these weeks. Pick a bar for that week’s records.'));
    if (s.series) {
      const judged = s.type === 'flow' ? s.series.filter((w) => !w.before && !w.pending && !w.current && !w.off).slice(-G.SET.att) : s.series.filter((w) => !w.before);
      const picked = st.week ? s.series.filter((w) => w.from === st.week) : judged;
      const rows = picked.flatMap((w) => w.rows).slice().sort((a, c) => str(c.day).localeCompare(str(a.day)));
      const owners = new Map(); rows.forEach((r) => { if (!r.mod || r.mod === 'Contacts') { const k = r.owner || 'Not assigned'; owners.set(k, (owners.get(k) || 0) + 1); } });
      if (owners.size > 1 || (owners.size === 1 && !owners.has('Not assigned'))) {
        const p = el('p', 'cc-gp-fact'); p.append(el('b', null, 'By CRM owner: '), document.createTextNode([...owners.entries()].sort((a, c) => c[1] - a[1]).map(([k, n]) => `${k} ${intF(n)}`).join(', ') + '.'));
        box.append(p);
      }
      if (rows.length) {
        box.append(el('h4', 'cc-gp-h4', st.week ? `Week of ${dayF(st.week)} (${intF(rows.length)})` : s.type === 'flow' ? `The ${plural(judged.length, 'week', 'weeks')} judged (${intF(rows.length)})` : `Since ${dayF(judged[0].from)} (${intF(rows.length)})`));
        box.append(table(`${s.label}: the records`, rows, M.known, { key: chain.key + '|' + s.key + '|' + (st.week || ''), detail: 'Note' }));
      }
    }
    return box;
  }

  /* ---------- what to do ---------- */
  const START = {
    b2b: {
      added: (c, s) => ['The scorecard on the B2B tab lists this month’s additions and the ones that do not count yet, with what each is missing.', 'Open the scorecard', 'today', 'b2-score'],
      requested: (c, s) => [`${plural(s.ahead, 'partner', 'partners')} at Priority 3 or 5 have no connection request yet. The Priority 3 panel lists them.`, 'Open the Priority 3 panel', 'today', 'b2-p3'],
      connected: (c, s) => [`${plural(s.ahead, 'request is', 'requests are')} still pending. The 45-day check lists the ones to withdraw or send again.`, 'Open the pending requests', 'today', 'b2-p3-inactive'],
      followed: (c, s) => [`${plural(s.ahead, 'connected partner', 'connected partners')} can be written to${leakN(c, 'never') ? `, and ${intF(leakN(c, 'never'))} of the partners we work have never had a message from us` : ''}. Who to contact, in order, ranks who to write to first, with a message drafted for each.`, 'Open the list', 'today', 'b2-work'],
      twoway: (c, s) => [`${plural(s.ahead, 'person', 'people')} we wrote to in the last 28 days ${Number(s.ahead) === 1 ? 'has' : 'have'} not answered${leakN(c, 'reply') ? `, and ${plural(leakN(c, 'reply'), 'reply is', 'replies are')} waiting on us` : ''}. Answer the waiting replies first: each is a conversation already started.`, 'Open the list', 'today', 'b2-work'],
      met: (c, s) => [`${plural(s.ahead, 'Priority 1 partner has', 'Priority 1 partners have')} no meeting booked. Who to talk to next lists who to ask first and what to say.`, 'Open Who to talk to next', 'today', 'b2-mp'],
      sent: (c, s) => [`${plural(s.ahead, 'partner', 'partners')} we have met ${Number(s.ahead) === 1 ? 'has' : 'have'} no referral agreement on record. B2B Deals Created lists who is still moving.`, 'Open B2B Deals Created', 'today', 'b2-pm'],
      signed: (c, s) => [`${plural(s.ahead, 'agreement is', 'agreements are')} out for signature. The list below, under Work sitting, has each one with its deadline.`, 'Open the signed-partner check', 'today', 'b2-p99'],
      deals: (c, s) => [`${plural(leakN(c, 'idle'), 'signed partner has', 'signed partners have')} referred no client deal yet. Partner view shows what each has sent us.`, 'Open Referrals', 'ref', null],
      won: (c, s) => [`${plural(s.ahead, 'referred deal is', 'referred deals are')} open${leakN(c, 'stalled') ? `; ${intF(leakN(c, 'stalled'))} have not been updated in 14 days` : ''}${leakN(c, 'noamount') ? `; ${intF(leakN(c, 'noamount'))} carry no Amount` : ''}.`, 'Open Deals', 'deals', null],
    },
    fn: {
      touched: (c, s) => [`${plural(leakN(c, 'missed'), 'person is', 'people are')} past the contact window for their Priority. Founder Network Today lists them, most recent slip first.`, 'Open Founder Network', 'fn', null],
      twoway: (c, s) => [`${plural(s.ahead, 'person', 'people')} we wrote to in the last 28 days ${Number(s.ahead) === 1 ? 'has' : 'have'} not answered${leakN(c, 'owe') ? `, and we owe ${plural(leakN(c, 'owe'), 'reply or step', 'replies or steps')}` : ''}.`, 'Open Founder Network', 'fn', null],
      met: (c, s) => [`${plural(s.ahead, 'person is', 'people are')} in a two-way conversation and has not met us yet. Today’s queue on Founder Network Today has the next move for each.`, 'Open Founder Network', 'fn', null],
      intros: (c, s) => [`${plural(s.ahead, 'person has', 'people have')} met us. Each is someone to ask for one named introduction.`, 'Open Founder Network', 'fn', null],
      deals: (c, s) => [`${plural(leakN(c, 'needs'), 'need was', 'needs were')} voiced in the last 90 days with no open deal behind ${leakN(c, 'needs') === 1 ? 'it' : 'them'}.`, 'Open Founder Network', 'fn', null],
      won: (c, s) => [`${plural(s.ahead, 'Founder Network deal is', 'Founder Network deals are')} open.`, 'Open Deals', 'deals', null],
    },
    icp: {
      accounts: () => ['The ICP tab lists the target accounts and how well each fits.', 'Open ICP', 'icp', null],
      contacts: (c, s) => [`${plural(leakN(c, 'thin'), 'target account holds', 'target accounts hold')} one executive or none in the CRM.`, 'Open ICP', 'icp', 'ic-cov'],
      connected: (c, s) => [`${plural(s.ahead, 'executive is', 'executives are')} not connected yet${leakN(c, 'pending') ? `; ${intF(leakN(c, 'pending'))} requests are pending` : ''}.`, 'Open ICP', 'icp', null],
      meetings: (c, s) => [`${plural(s.ahead, 'connected executive has', 'connected executives have')} never met us. Who to ask for a meeting ranks them.`, 'Open ICP', 'icp', null],
      met4: (c, s) => [`${plural(s.ahead, 'executive has', 'executives have')} met us fewer than four times.`, 'Open ICP', 'icp', null],
      deals: (c, s) => [`${plural(s.ahead, 'executive has', 'executives have')} met us at least once. Each is a conversation that can be qualified.`, 'Open ICP', 'icp', null],
      won: (c, s) => [`${plural(s.ahead, 'ICP deal is', 'ICP deals are')} open.`, 'Open Deals', 'deals', null],
    },
  };
  function leakN(chain, key) { const l = chain.leaks.find((x) => x.key === key); return l ? l.rows.length : 0; }
  /* which sources the research keeps, in the page's own words (the rule itself is sourceKind and ownPage in the rules) */
  const KEPT = 'A point is kept only when the search itself returned the page and the page is a named practitioner’s own, an established business publication, a long-established sales training firm’s, or published research. A sales tool’s or an agency’s own blog, and someone else’s summary of a practitioner’s book, are left out.';
  function principle(e) {
    const li = el('li', 'cc-gp-pr');
    li.append(el('p', 'cc-gp-idea', e.idea));
    if (e.how) { const p = el('p', 'cc-gp-apply'); p.append(el('b', null, 'To apply it: '), document.createTextNode(e.how)); li.append(p); }
    const src = el('p', 'cc-gp-src');
    if (e.named && e.who) src.append(el('b', null, e.who), document.createTextNode(', '));
    const a = el('a', null, e.src.title || e.src.host); a.href = e.src.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    const kind = G.SRC_LABEL[e.src.kind] || '';
    src.append(a, document.createTextNode(` (${e.src.host})${kind ? ', ' : ''}`));
    if (kind) src.append(el('span', 'cc-gp-kind', kind));
    src.append(document.createTextNode(`; found ${dayF(e.last)}`));
    li.append(src);
    return li;
  }
  function plays(chain, M) {
    const card = el('article', 'cc-card cc-gp-plays');
    card.id = 'gp-plays';
    const open = chain.stages.find((s) => s.key === st.stage[chain.key]) || null;
    const cons = chain.constraint ? chain.stages.find((s) => s.key === chain.constraint.key) : null;
    const stage = open || cons;
    const leakSym = st.sym && G.SYM.has(st.sym) ? st.sym : null;
    if (!stage && !leakSym) {
      card.append(head('What to do about it', 'No stage is short of its target, and none is picked. Pick a stage on the line, or a list under Work sitting, to see what applies to it.'));
      return card;
    }
    const syms = leakSym ? [leakSym] : [stage.sym, stage.sym2].filter(Boolean);
    card.append(head('What to do about it', leakSym ? `For: ${G.SYM.get(leakSym).label.toLowerCase()}.` : `For ${stage.label}${stage === cons ? ', the constraint' : ''}: ${G.SYM.get(stage.sym).label.toLowerCase()}.`));
    if (!leakSym) {
      const fn = (START[chain.key] || {})[stage.key];
      if (fn) {
        const [text, label, tab, anchor] = fn(chain, stage);
        const box = el('div', 'cc-gp-start');
        box.append(el('h3', null, 'Start here'), el('p', null, text));
        const g = go(label, tab, anchor); if (g) box.append(g);
        card.append(box);
      }
    }
    const P = syms.map((k) => G.playsFor(k, M.library));
    const house = P.flatMap((p) => p.house);
    if (house.length) {
      const box = el('div', 'cc-gp-block');
      box.append(el('h3', null, 'What we already decided'));
      const ul = el('ul', 'cc-gp-house');
      house.forEach((h) => { const li = el('li'); li.append(document.createTextNode(h.rule + ' '), el('span', 'cc-gp-by', h.by)); ul.append(li); });
      box.append(ul); card.append(box);
    }
    const taught = P.flatMap((p) => p.taught);
    const box = el('div', 'cc-gp-block');
    box.append(el('h3', null, 'What the weekly research found'));
    if (taught.length) {
      const key = 'pr|' + syms.join(',');
      const ul = el('ul', 'cc-gp-prs');
      (st.all[key] ? taught : taught.slice(0, 4)).forEach((e) => ul.append(principle(e)));
      box.append(ul);
      if (taught.length > 4) box.append(btn('cc-go', st.all[key] ? 'Show the first 4' : `Show all ${taught.length}`, () => { st.all[key] = !st.all[key]; render(); }));
      box.append(el('p', 'cc-gp-fine', `Each point is Claude’s summary of the linked page. ${KEPT} Read the source before leaning on a point.`));
    } else {
      /* three different empty states: never run, not reached yet under the current source rule, and looked but kept nothing */
      const looked = syms.map((k) => M.libSyms.get(k)).filter((r) => r && r.last && Number(r.rv || 1) >= G.SET.srcRule);
      const last = looked.map((r) => r.last).sort().pop();
      box.append(el('p', 'cc-gp-fine', !M.libRun ? `The weekly research has not run yet. It runs with the daily review and looks each topic up on the web once a week. ${KEPT}`
        : last ? `The research looked on ${dayF(last)} and found nothing on this from a source it keeps. It looks again every week. ${KEPT}`
          : `The research has not reached this topic yet. It takes about ten topics a day and looks at each again every week. ${KEPT}`));
    }
    card.append(box);
    return card;
  }

  /* ---------- work sitting ---------- */
  function leaks(chain, M) {
    const card = el('article', 'cc-card cc-gp-leaks');
    card.append(head('Work sitting', chain.leaks.length ? 'Lists already waiting on us in this chain. Each number opens its people or deals.' : 'Nothing is waiting in the lists this chain reads.'));
    const ul = el('div', 'cc-gp-leaklist');
    chain.leaks.forEach((l) => {
      const open = st.leak === chain.key + '|' + l.key;
      const row = el('div', 'cc-gp-leak' + (open ? ' is-open' : ''));
      const b = btn('cc-gp-leakbtn', null, () => { st.leak = open ? null : chain.key + '|' + l.key; render(); });
      b.setAttribute('aria-expanded', String(open));
      b.append(el('span', 'cc-gp-leakn', intF(l.rows.length)), el('span', 'cc-gp-leakl', l.label), el('span', 'cc-gp-leakh', l.how));
      row.append(b);
      if (open) {
        const tools = el('div', 'cc-tools');
        tools.append(btn('cc-go', 'What to do about this', () => { st.sym = l.sym; st.stage[chain.key] = ''; st.auto[chain.key] = false; render(); const p = document.getElementById('gp-plays'); if (p) p.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
        tools.append(btn('cc-go', 'Close', () => { st.leak = null; render(); }));
        row.append(tools, table(l.label, l.rows, M.known, { key: 'leak|' + chain.key + '|' + l.key, day: 'Since' }));
      }
      ul.append(row);
    });
    card.append(ul);
    return card;
  }

  /* ---------- on the call ---------- */
  const ITEM_WORD = { yes: 'Met', no: 'Missed', unknown: 'Not judged', na: 'Did not come up' };
  function callRow(c, M) {
    const box = el('div', 'cc-gp-call');
    const open = st.call === c.id;
    const b = btn('cc-gp-callbtn', null, () => { st.call = open ? null : c.id; render(); });
    b.setAttribute('aria-expanded', String(open));
    b.append(el('span', 'cc-gp-callscore', c.score == null ? '·' : num(c.score)), el('span', 'cc-gp-callt', c.title || G.KIND_LABEL[c.kind] || 'Call'),
      el('span', 'cc-gp-callm', [dayY(c.day), G.KIND_LABEL[c.kind], c.mins ? `${intF(c.mins)} min` : '', (c.who || []).map((w) => w.name).filter(Boolean).slice(0, 3).join(', '), c.led ? `led by ${c.led}` : ''].filter(Boolean).join(' · ')));
    box.append(b);
    if (!open) return box;
    const dl = el('div', 'cc-gp-items');
    G.RUBRIC.forEach((r) => {
      const it = (c.items || {})[r.key] || { s: 'unknown' };
      const row = el('div', 'cc-gp-item cc-gp-item-' + it.s);
      row.append(el('span', 'cc-gp-itemw', ITEM_WORD[it.s] || ''), el('span', 'cc-gp-iteml', r.label));
      const extra = r.key === 'talk' && it.value != null ? `We spoke ${it.value}% of the words.` : r.key === 'questions' && it.value != null ? `${intF(it.value)} questions from our side; ${intF(it.want)} would be enough for a call this long.` : it.quote ? `“${it.quote}”` : it.s === 'unknown' ? (r.by === 'count' ? 'The transcript does not say who spoke, so this was not counted.' : 'Claude said yes but the sentence it gave is not in the call, so this is not counted either way.') : '';
      if (extra) row.append(el('span', 'cc-gp-itemq', extra));
      dl.append(row);
    });
    box.append(dl);
    if (c.best || c.fix) {
      const p = el('p', 'cc-gp-fine');
      if (c.best) p.append(el('b', null, 'Went well: '), document.createTextNode(c.best + ' '));
      if (c.fix) p.append(el('b', null, 'To change: '), document.createTextNode(c.fix + ' '));
      p.append(document.createTextNode('(Claude’s reading of the call; the quoted sentences above are the call’s own.)'));
      box.append(p);
    }
    if (c.link) { const a = el('a', 'cc-go', 'Open the recording'); a.href = c.link; a.target = '_blank'; a.rel = 'noopener'; box.append(a); }
    return box;
  }
  function calls(M) {
    const card = el('article', 'cc-card cc-gp-calls');
    const P = M.calls;
    if (!P.calls.length) {
      card.append(head('On the call', M.callRun ? `No recorded sales call in the last ${G.SET.callDays} days has been scored. Internal and delivery calls are read and left out.` : 'No call has been scored yet. The daily job reads each recorded call with someone outside the team, checks eight things against the transcript, and keeps a yes only with the sentence that shows it.'));
      return card;
    }
    card.append(head('On the call', `${plural(P.calls.length, 'recorded sales call', 'recorded sales calls')} in the last ${G.SET.callDays} days${P.avg != null ? `, ${num(P.avg)} out of 10 on average across the ${intF(P.scored)} with enough to score` : ''}. ${P.weakest ? `Missed most often: ${P.weakest.label.toLowerCase()} (met on ${intF(P.weakest.met)} of ${intF(P.weakest.of)}).` : 'Too few calls to name what is missed most.'}`));
    const grid = el('div', 'cc-gp-rubric');
    P.items.forEach((i) => {
      const open = st.item === i.key;
      const b = btn('cc-gp-rub' + (P.weakest && P.weakest.key === i.key ? ' is-weak' : '') + (open ? ' is-open' : ''), null, () => { st.item = open ? null : i.key; st.sym = open ? null : i.sym; render(); });
      b.setAttribute('aria-expanded', String(open));
      b.append(el('span', 'cc-gp-rubl', i.label));
      const track = el('span', 'cc-gp-rubtrack'); const bar = el('span', 'cc-gp-rubbar'); bar.style.width = i.pct == null ? '0%' : Math.round(i.pct * 100) + '%'; track.append(bar);
      b.append(track, el('span', 'cc-gp-rubn', i.of ? `${intF(i.met)} of ${intF(i.of)}${i.thin ? ' (too few to judge)' : ''}` : 'not judged on any call'));
      grid.append(b);
    });
    card.append(grid);
    const pickItem = P.items.find((i) => i.key === st.item);
    const list = pickItem ? pickItem.missed : P.calls;
    card.append(el('h3', 'cc-gp-h4', pickItem ? `Calls where this was missed (${intF(list.length)})` : 'The calls'));
    const key = 'calls|' + (st.item || '');
    const sorted = list.slice().sort((a, b) => str(b.day).localeCompare(str(a.day)));
    const wrap = el('div', 'cc-gp-calllist');
    (st.all[key] ? sorted : sorted.slice(0, 8)).forEach((c) => wrap.append(callRow(c, M)));
    card.append(wrap);
    if (sorted.length > 8) { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st.all[key] ? 'Show the first 8' : `Show all ${sorted.length}`, () => { st.all[key] = !st.all[key]; render(); })); card.append(bar); }
    return card;
  }

  /* ---------- the page ---------- */
  function how(M) {
    const d = el('details', 'cc-card cc-gp-howto');
    d.open = st.how;
    d.addEventListener('toggle', () => { st.how = d.open; });
    d.append(el('summary', null, 'How this is worked out'));
    const lines = [
      'Each stage is read from the card that already counts it, so a number here is the number on that card: follow-ups and new two-way conversations from Who we spoke with, partner meetings from the 3-a-weekday panel, Founder Network from Founder Network Today, deals from the 90-day card.',
      `A stage with a target of our own is judged over the last ${G.SET.att} finished weeks: on target at 100%, close at ${Math.round(G.SET.near * 100)}% or more, short below that. The running week is never judged.`,
      `A stage with no target is read against our own weeks: the last two finished weeks beside the six before. Below ${Math.round(G.SET.drop * 100)}% of the earlier weeks is falling. Fewer than ${G.SET.minN} on record is too few to judge, and no rate is given.`,
      `The constraint is the stage furthest below its target that still has people waiting in front of it. A stage with less than ${G.SET.starveWeeks} weeks of its target waiting (or, where it is judged on a whole period, less than half of what it is behind by) is short because the stage before it sends too few; it is named as that, not as the constraint.`,
      'A week with no tracked day (a holiday week) is not judged for follow-ups, new two-way conversations or partner meetings.',
      'An outside figure is shown beside ours when the weekly research found one in a publication, published research, a sales training firm’s site or one of a few large vendors’ own published studies, which is then labeled as a vendor’s own study. It never colors a stage: nobody outside measured a referral-partner sale like ours.',
      `The weekly research asks Claude to search the web for what established sales practitioners teach about each weak point. ${KEPT} Which kind a page is comes from its address, checked against fixed lists, and a page counts as a person’s own only when its address carries their name or is listed for them. Each source says which kind it is. No more than ${G.SET.perVoice} points for a weak point come from one person or one site, and the research is told to look past the people it already holds. A point that copies a passage is dropped. The rules the team already set are always listed first.`,
      `Recorded calls are scored by the daily job. Claude answers six yes-or-no questions and gives the sentence that shows each yes; the page keeps a yes only when that sentence is in the transcript, on the side it belongs to. How much we talked and how many questions we asked are counted from the transcript. The score is the share of judged items met, out of 10, and needs at least four judged items.`,
      'ICP prospecting is read from totals against its targets for Aug 17 to Jan 31, because the CRM keeps no dated history for most of its steps.',
    ];
    const ul = el('ul'); lines.forEach((t) => ul.append(el('li', null, t))); d.append(ul);
    const runs = [];
    if (M.libRun) runs.push(`Research last ran ${dayY(G.ctDay(M.libRun.at))}: ${plural(M.library.filter((e) => e.kind === 'principle').length, 'sourced point', 'sourced points')} kept.`);
    if (M.callRun) runs.push(`Calls last scored ${dayY(G.ctDay(M.callRun.at))}.`);
    if (runs.length) d.append(el('p', 'cc-gp-fine', runs.join(' ')));
    return d;
  }
  /* Founder Network's weeks are read from the full conversation history; fetch it the first time that chain is shown. */
  const needFeed = (key) => { if (key === 'fn') { try { if (root.CC_FN_DAY && root.CC_FN_DAY.feed() === 'idle') root.CC_FN_DAY.loadFeed(); } catch (err) { /* the chain says the history is not loaded */ } } };
  let host = null;
  function render() {
    host = host || document.getElementById('gp-root');
    if (!host) return;
    if (!fullData()) { host.replaceChildren(el('p', 'cc-gp-fine', 'This tab reads every campaign, so it needs a login that holds all the data.')); return; }
    let M = null;
    try { M = model(); } catch (err) { host.replaceChildren(el('p', 'cc-gp-fine', 'The sales process could not be worked out from this build: ' + str(err && err.message))); return; }
    const chain = M.chains.find((c) => c.key === st.chain) || M.chains[0];
    /* the constraint opens by itself, and keeps following the constraint as the data arrives, until a stage is picked or closed by hand */
    if (st.stage[chain.key] === undefined || st.auto[chain.key]) { const held = chain.constraint ? chain.constraint.key : ''; if (st.stage[chain.key] !== held) st.week = null; st.stage[chain.key] = held; st.auto[chain.key] = true; }
    const hero = el('article', 'cc-card cc-gp-hero');
    const hd = el('div', 'cc-gp-herohead');
    const ht = el('div'); ht.append(el('h2', null, 'Where the sale is held back'), el('p', 'cc-gp-sub', 'One line per campaign, from first touch to a closed deal. The dashed outline is our own target; the pipe is what got through. Pick a stage to see what is behind it.'));
    const chips = el('div', 'cc-tools'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Campaign');
    M.chains.forEach((c) => {
      const b = btn('cc-chip', c.label, () => { st.chain = c.key; st.week = null; st.leak = null; st.sym = null; needFeed(c.key); render(); });
      b.setAttribute('aria-pressed', String(c.key === chain.key));
      const cs = c.constraint && c.stages.find((s) => s.key === c.constraint.key);
      b.title = cs ? `Held back at ${cs.label}` : 'No constraint named';
      chips.append(b);
    });
    hd.append(ht, chips);
    hero.append(hd, el('p', 'cc-gp-verdict', G.verdictOf(chain)));
    if (chain.constraint && chain.constraint.starved && chain.constraint.starved.length) {
      hero.append(el('p', 'cc-gp-sub', `Short only because the stage before sends too few: ${chain.constraint.starved.map((k) => chain.stages.find((s) => s.key === k).label).join(', ')}.`));
    }
    hero.append(line(chain, M));
    const key = el('p', 'cc-gp-key');
    [['ok', 'On target'], ['warn', 'Close'], ['bad', 'Short'], ['muted', 'No target: read against our own weeks'], ['none', 'Too few to judge']].forEach(([t, w]) => { const s = el('span', 'cc-gp-state cc-gp-tone-' + t); s.append(el('i'), document.createTextNode(w)); key.append(s); });
    hero.append(key);
    if (chain.note) hero.append(el('p', 'cc-gp-fine', chain.note));
    const open = chain.stages.find((s) => s.key === st.stage[chain.key]);
    if (open) hero.append(stagePanel(chain, open, M));
    needFeed(chain.key);
    host.replaceChildren(hero, plays(chain, M), leaks(chain, M), calls(M), how(M));
  }

  /* ---------- for Ask Claude and My day ---------- */
  function text() {
    const M = model();
    const out = ['THE SALES PROCESS, STAGE BY STAGE (the same figures the Sales process tab shows; a stage is judged against our own target over the last four finished weeks, or against our own earlier weeks when it has no target)'];
    M.chains.forEach((c) => {
      out.push('', c.label.toUpperCase() + ': ' + G.verdictOf(c));
      c.stages.forEach((s) => out.push('- ' + G.stageLine(s) + (s.ahead != null ? ` Waiting in front of it: ${intF(s.ahead)}${s.aheadWhat ? ` (${s.aheadWhat})` : ''}.` : '') + (s.conv && !s.conv.thin ? ` From the stage before: ${pct(s.conv.pct)} (${intF(s.conv.n)} against ${intF(s.conv.d)} ${s.conv.label}).` : '') + (s.ours && !s.ours.thin ? ` ${intF(s.ours.n)} of ${intF(s.ours.d)} ${s.ours.label}.` : '')));
      if (c.leaks.length) out.push('Work sitting: ' + c.leaks.map((l) => `${l.label} ${intF(l.rows.length)}`).join('; ') + '.');
    });
    const P = M.calls;
    if (P.calls.length) out.push('', `RECORDED SALES CALLS, last ${G.SET.callDays} days: ${P.calls.length} scored${P.avg != null ? `, average ${num(P.avg)} of 10` : ''}. ` + P.items.filter((i) => i.of).map((i) => `${i.label}: met on ${i.met} of ${i.of}`).join('; ') + '.');
    return out.join('\n');
  }
  /* One line on My day, under Path to target, for logins that see this tab. */
  function myDayLine() {
    const slot = document.getElementById('md-target');
    /* never in the demo, where this tab is locked */
    if (!slot || !tabOk(TAB) || !fullData() || root.__DEMO_LIVE__ || root.__DEMO_USER__) return;
    let box = document.getElementById('md-gaps');
    if (!box) { box = el('section', 'cc-card cc-gp-md'); box.id = 'md-gaps'; slot.after(box); }
    let M = null;
    try { M = model(); } catch (err) { box.hidden = true; return; }
    const named = M.chains.filter((c) => c.constraint);
    box.hidden = !named.length;
    if (!named.length) return;
    const p = el('p', 'cc-gp-mdline');
    p.append(el('b', null, 'Where the sale is held back: '));
    named.forEach((c, i) => { const s = c.stages.find((x) => x.key === c.constraint.key); p.append(document.createTextNode(`${i ? '; ' : ''}${c.label} at ${s.label}`)); });
    p.append(document.createTextNode('. '));
    const g = go('Open Sales process', TAB, null);
    box.replaceChildren(p); if (g) p.append(g);
  }

  root.CC_GAPS_VIEW = { model, text, render };
  const start = () => {
    dash.onData(() => { drop(); render(); }, TAB);
    dash.onData(() => { drop(); root.setTimeout(() => { try { myDayLine(); } catch (err) { /* My day works without the line */ } }, 600); }, 'myday');
    document.addEventListener('cc-fn-feed', () => { drop(); if (!dash.activeTab || dash.activeTab() === TAB) render(); else if (dash.stale) dash.stale(TAB); });
    document.addEventListener('cc-marks', () => { drop(); if (dash.stale) dash.stale(TAB); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
