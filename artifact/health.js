/* Data health (Hemang, Dec 10, 2026): one indicator, top right on every tab, saying how current each source behind the
   page is. A number on the dashboard can be right for the data it was given and still be days old: stale sources
   were reported as bugs on Nov 13, Dec 4 and Dec 9, 2026, and nothing on the page showed their age. Each source has
   a limit; past it the indicator turns amber (red when Zoho itself is behind) and the list says which source, how
   old, what it feeds and how it is refreshed. Public passcode-locked site only. Read-only.

   Rules are pure (window.CC_HEALTH, module.exports; tests/health.test.mjs). */
(function (root) {
  'use strict';

  const H = 3600e3;
  const D = 24 * H;
  /* How old each source may be before it is called behind. Hours for sources with a time, days for sources that only
     carry a day. Hand-made exports get weeks, because nobody downloads one daily. */
  const LIMITS = {
    zohoH: 6, feedH: 26, notesH: 72, pendingH: 72, waH: 96, callsH: 96, reviewH: 36, draftsH: 36, briefsH: 24,
    coverageDays: 2, messagesDays: 14, networkDays: 45, timestationH: 3, paySheetDays: 35, opsH: 3,
  };
  /* Why Claude turned a job down partway (scripts/claude_api.mjs, `stopped` on the run row), for the list and the pill.
     The `plan_` ones are for a run that asked the API first and went on through the Claude plan once credit ran out. */
  const STOP = {
    credit: { why: 'the Claude account ran out of credit', pill: 'Claude is out of credit', fix: 'Someone has to add credit in the Claude Console, under Billing' },
    limit: { why: 'the Claude account reached its spend limit', pill: 'Claude is at its spend limit', fix: 'Someone has to raise the spend limit in the Claude Console' },
    key: { why: 'the Claude API key was refused', pill: 'Claude refused the key', fix: 'The key in GitHub has to be replaced' },
    access: { why: 'the Claude account refused the request', pill: 'Claude refused a job', fix: 'The run on GitHub says why' },
    plan_limit: { why: 'API credit ran out, and then the Claude plan reached its own limit', pill: 'Claude is out of credit', fix: 'Someone has to add credit in the Claude Console, under Billing; until then each run starts again when the plan’s limit resets' },
    plan_cap: { why: 'API credit ran out, and the run used the share of the Claude plan it may use', pill: 'API credit is out', fix: 'Each run now does its most pressing part on the Claude plan; someone has to add credit in the Claude Console, under Billing, for the rest' },
    plan_token: { why: 'API credit ran out, and the token for the Claude plan was refused', pill: 'Claude is out of credit', fix: 'Someone has to add credit in the Claude Console, under Billing, or replace the plan’s token in GitHub' },
    plan_start: { why: 'API credit ran out, and Claude Code could not be started for the plan', pill: 'Claude is out of credit', fix: 'Someone has to add credit in the Claude Console, under Billing; the run on GitHub says what went wrong' },
  };

  /* Since Dec 24, 2026 the plan writes first (`first` on the run row) and credit is kept for the buttons: a job stopped by the
     plan says so, and has nothing to do with credit. */
  const STOP_FIRST = {
    plan_limit: { why: 'the Claude plan reached its own limit', pill: 'Claude plan at its limit', fix: 'Nothing to do: each run goes on by itself once the plan’s limit resets' },
    plan_cap: { why: 'the run used the share of the Claude plan it may use', pill: 'Claude plan at its limit', fix: 'Nothing to do: the rest is done in the next run' },
  };
  const stopOf = (s) => (s.first && STOP_FIRST[s.stop]) || STOP[s.stop];
  /* What the hourly scan heard when it asked the API itself whether the account still pays. */
  const CREDIT = {
    credit: { pill: 'API credit is out', why: 'API credit has run out', fix: 'Someone has to add credit in the Claude Console, under Billing' },
    limit: { pill: 'API is at its spend limit', why: 'The Claude account has reached its spend limit for the month', fix: 'Someone has to raise it in the Claude Console, under Spend limits' },
    key: { pill: 'Claude refused the key', why: 'The Claude API key was refused', fix: 'The key has to be replaced' },
    access: { pill: 'Claude refused the account', why: 'The Claude account refuses requests', fix: 'The Claude Console says why' },
  };
  const OFF = { token: 'The Claude plan’s token was refused', start: 'Claude Code could not be started for the Claude plan' };

  const A = (root && root.CC_APPS) || (typeof require === 'function' ? require('./apps.js') : null);
  const str = (v) => (v == null ? '' : String(v));
  const ms = (v) => { const t = Date.parse(str(v)); return Number.isFinite(t) ? t : null; };
  const ctDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  /* A plain day is read at midday UTC, so it never slips to the day before in Central time. */
  const dayMs = (day) => ms(str(day).slice(0, 10) + 'T12:00:00Z');
  const daysBetween = (fromDay, toDay) => Math.round((dayMs(toDay) - dayMs(fromDay)) / D);
  const newest = (rows, pick) => {
    let best = null;
    for (const r of rows || []) { const t = ms(pick(r)); if (t != null && (best == null || t > best)) best = t; }
    return best;
  };
  const newestDay = (rows, pick) => {
    let best = '';
    for (const r of rows || []) { const d = str(pick(r)).slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > best) best = d; }
    return best || null;
  };

  /* One source with a time: behind when older than its limit. */
  const timed = (key, label, at, limitH, now, feeds, how) => {
    if (at == null) return { key, label, kind: 'time', at: null, state: 'unknown', age: null, limit: `${limitH} hours`, feeds, how };
    const ageH = (now - at) / H;
    return { key, label, kind: 'time', at, state: ageH > limitH ? 'behind' : 'ok', age: ageH, limit: limitH >= 48 ? `${Math.round(limitH / 24)} days` : `${limitH} hours`, feeds, how };
  };
  /* One source that only carries a day: behind when that day is more than `limitDays` before today (Central). */
  const dated = (key, label, day, limitDays, now, feeds, how) => {
    if (!day) return { key, label, kind: 'day', day: null, state: 'unknown', age: null, limit: `${limitDays} days`, feeds, how };
    const age = daysBetween(day, ctDay(now));
    return { key, label, kind: 'day', day, state: age > limitDays ? 'behind' : 'ok', age, limit: `${limitDays} days`, feeds, how };
  };

  const WHO = { mack: 'Mack', shruti: 'Shruti', team: 'the team' };
  const cap = (s) => str(s).charAt(0).toUpperCase() + str(s).slice(1);

  /* get(id) -> rows of a dataset ([] when the build does not carry it); gen = when Zoho was fetched; now = ms. */
  function sourcesOf(get, gen, now) {
    const out = [];
    const rows = (id) => { try { const r = get(id); return Array.isArray(r) ? r : []; } catch (e) { return []; } };
    const build = rows('build_sources');
    const sealedAt = (file) => { const b = build.find((x) => x && x.file === file); return b ? ms(b.sealed_at) : null; };
    const has = (id) => rows(id).length > 0;

    out.push(timed('zoho', 'Zoho CRM', ms(gen), LIMITS.zohoH, now, 'Every tab', 'The hourly build reads Zoho'));

    if (build.some((b) => b.file === 'cos.sealed.json') || has('cos_digest')) {
      out.push(timed('feed', 'Chief of Staff feed', sealedAt('cos.sealed.json'), LIMITS.feedH, now,
        'Email history, calendar meetings, the Chief of Staff tab, meeting briefs', 'Hourly from Hemang’s laptop, only while it is on'));
    }
    /* what the build could not use (integration/): an app that sends its records another way than it did. One that is read
       in full says nothing here. */
    for (const r of rows('source_apps')) {
      if (!r || !(r.failed || r.bad > 0)) continue;
      const what = r.where === 'meetings' ? 'meetings' : 'conversations';
      out.push({ key: `app-${r.where}-${r.app}`, label: `${A.name(str(r.app))}: ${what}`, kind: 'time', at: ms(r.newest), state: 'behind', age: null, limit: '',
        why: r.failed ? 'could not be read in this build' : `${r.bad} of ${r.n + r.bad} left out: no date, or nobody named on them`, feeds: 'Every list with ' + what + ' in it', how: 'The hourly build; the log on GitHub says what went wrong' });
    }
    const COV = { linkedin: 'LinkedIn messages read by the bot', email: 'Team email read by the bot', calendar: 'Team calendars read by the bot' };
    for (const c of rows('b2b_coverage')) {
      const src = str(c.source); const acct = str(c.account);
      if (src === 'screenshots') {
        out.push({ key: 'cov-screens', label: 'Last chat screenshot the team shared', kind: 'day', day: str(c.through).slice(0, 10) || null, state: 'info', age: c.through ? daysBetween(c.through, ctDay(now)) : null, limit: 'None', feeds: 'Follow-ups on channels the bot cannot read itself', how: 'Someone posts the screenshot in the Telegram group' });
        continue;
      }
      if (!COV[src]) continue;
      out.push(dated(`cov-${src}-${acct}`, COV[src] + (acct && acct !== 'team' ? `: ${WHO[acct] || cap(acct)}` : ''), str(c.through).slice(0, 10), LIMITS.coverageDays, now,
        src === 'linkedin' ? 'Who we spoke with, new two-way conversations' : src === 'email' ? 'Email history and replies owed' : 'Meetings held and booked', 'The bot’s own scan, on Hemang’s laptop'));
    }
    const notes = rows('contact_notes');
    if (notes.length) {
      out.push(timed('notes', 'Conversation notes in Zoho', newest(notes.filter((r) => !r.Pending), (r) => r.Created_Time), LIMITS.notesH, now,
        'Follow-up counts, action items, the contact brief', 'The bot files a note after its approval in Telegram'));
      const pend = notes.filter((r) => r.Pending);
      if (pend.length) {
        /* since Dec 23, 2026 the feed can carry the queue itself; before that it was a snapshot taken by hand */
        const live = build.some((b) => b && b.file === 'cos.sealed.json' && Array.isArray(b.datasets) && b.datasets.includes('cos_pending'));
        out.push(timed('pending', `Notes awaiting approval (${pend.length})`, live ? sealedAt('cos.sealed.json') : sealedAt('pending.sealed.json') || newest(pend, (r) => r.Created_Time), live ? LIMITS.feedH : LIMITS.pendingH, now,
          'Counted as follow-ups, marked awaiting approval', live ? 'The bot’s own approval queue, sent hourly with the feed' : 'A one-time snapshot of the bot’s approval queue; it is not refreshed until someone retakes it'));
      }
    }
    if (has('wa_threads')) out.push(timed('wa', 'WhatsApp notes', newest(rows('wa_threads'), (r) => r.last), LIMITS.waH, now, 'Follow up in this order, WhatsApp follow-ups', 'The bot writes a day note per chat, every 2 hours'));
    if (has('ff_summaries')) out.push(timed('calls', 'Fireflies call summaries', newest(rows('ff_summaries'), (r) => r.at), LIMITS.callsH, now, 'Meetings held, call summaries on the brief', 'A daily task'));
    const runOf = (id) => rows(id).find((r) => r && (r.kind === 'run' || r.kind_row === 'run')) || null;
    /* The jobs that ask Claude. One that was turned down partway is behind however recent it is: what it had not reached
       yet is waiting. `asked`: it sent Claude something, so the newest of these says how the account stands now. */
    const asks = (id, key, label, limitH, feeds, how) => {
      if (!has(id)) return;
      const run = runOf(id) || {}; const spend = run.spend || {};
      const s = timed(key, label, ms(run.at), limitH, now, feeds, how);
      if (Number(spend.calls) > 0) s.asked = true;
      if (spend.first) s.first = true; if (OFF[spend.off]) s.off = spend.off; if (run.credit) s.credit = str(run.credit);
      if (spend.stopped) { s.stop = STOP[spend.stopped] ? spend.stopped : 'access'; s.state = 'behind'; }
      else if (spend.plan && !spend.first && Number(spend.plan.answers) > 0) s.plan = true; /* finished, on the Claude plan, since credit is out */
      out.push(s);
    };
    asks('deal_signals', 'review', 'Daily review for possible deals', LIMITS.reviewH, 'Possible deals not in Zoho', 'A daily job on GitHub');
    asks('fn_drafts', 'drafts', 'Suggested messages', LIMITS.draftsH, 'The drafts, where things stand with each person and what the drafts have learned', 'A daily job on GitHub');
    asks('call_scores', 'callscores', 'Recorded calls scored', LIMITS.reviewH, 'On the call, on the Sales process tab', 'A daily job on GitHub');
    asks('coach_library', 'coach', 'Weekly sales research', LIMITS.reviewH, 'What the research found, on the Sales process tab', 'A daily job on GitHub; each topic is looked up once a week');
    asks('meet_briefs', 'briefs', 'Meeting briefs', LIMITS.briefsH, 'The brief for each meeting booked', 'A job on GitHub, three times a day');
    asks('ops_run', 'ops', 'Tasks, finance mail and legal items', LIMITS.opsH, 'Your tasks, Finance mail, projects that may be finished, legal items', 'A job on GitHub, every hour');

    if (has('ts_run')) out.push(timed('timestation', 'TimeStation', ms((runOf('ts_run') || {}).at), LIMITS.timestationH, now, 'Payroll hours, hours by client, the TimeStation check', 'A job on GitHub, every hour'));
    if (has('pay_import')) { const imp = runOf('pay_import') || {}; out.push(dated('pay-sheet', 'Accounting sheet: pay terms and payments', str(imp.sheet_modified || imp.at).slice(0, 10) || null, LIMITS.paySheetDays, now, 'Payroll', 'Imported by hand from the 2026 TT & TLS Accounting sheet')); }
    if (has('li_dm')) out.push(dated('li-dm', 'LinkedIn export: Mack’s reviewed conversations', newestDay(rows('li_dm'), (r) => r.as_of), LIMITS.messagesDays, now, 'LinkedIn replies owed, two-way conversations', 'Mack downloads an export, then the LinkedIn refresh runs'));
    const exp = new Map();
    for (const id of ['li_invites', 'li_twoway']) for (const r of rows(id)) if (r && r.kind === 'export' && r.who && r.as_of) { const k = str(r.who).toLowerCase(); const d = str(r.as_of).slice(0, 10); if (!exp.has(k) || d > exp.get(k)) exp.set(k, d); }
    for (const [who, day] of [...exp].sort()) out.push(dated(`li-exp-${who}`, `LinkedIn export: ${WHO[who] || cap(who)}’s messages and pending requests`, day, LIMITS.messagesDays, now, 'Pending requests check, two-way conversations', `${WHO[who] || cap(who)} downloads an export, then the LinkedIn refresh runs`));
    if (has('mack_network')) out.push(dated('net-mack', 'LinkedIn export: Mack’s connections', newestDay(rows('mack_network'), (r) => r.export_date), LIMITS.networkDays, now, 'Mack’s Network, the connections target, Founder Network', 'Mack downloads an export, then the LinkedIn refresh runs'));
    if (has('shruti_network')) out.push(dated('net-shruti', 'LinkedIn export: Shruti’s connections and conversations', newestDay(rows('shruti_network'), (r) => r.export_date), LIMITS.networkDays, now, 'Mack’s Network, two-way conversations', 'Shruti downloads an export, then the LinkedIn refresh runs'));
    const resExp = newestDay(rows('res_people').filter((r) => r && r.kind === 'export'), (r) => r.as_of);
    if (has('res_people')) out.push(dated('res', 'Find a resource: the people list', resExp, LIMITS.networkDays, now, 'Find a resource', 'The LinkedIn refresh, from both exports; a new capability map by hand'));
    return out;
  }

  /* The indicator's own state and words. Zoho behind is the one red state: every number on the page comes from it. */
  function summarize(sources) {
    const behind = sources.filter((s) => s.state === 'behind');
    const unknown = sources.filter((s) => s.state === 'unknown');
    const zoho = sources.find((s) => s.key === 'zoho');
    if (zoho && zoho.state === 'behind') return { level: 'bad', text: `Zoho data is ${ageWords(zoho)} old`, behind, unknown };
    if (zoho && zoho.state === 'unknown') return { level: 'warn', text: 'Data age not known', behind, unknown };
    const paid = creditOf(sources); /* newer than what an older run found out about credit, it is what counts */
    const said = (s) => paid && !s.first && paid.at >= s.at && (s.plan || /^(?:credit|limit|plan_\w+)$/.test(str(s.stop)));
    const last = sources.filter((s) => s.asked && s.at != null && !said(s)).sort((a, b) => b.at - a.at)[0];
    if (last && last.stop) return { level: 'warn', text: stopOf(last).pill, behind, unknown, stop: last.stop, about: stopOf(last), first: Boolean(last.first) };
    if (last && last.off) return { level: 'warn', text: 'Jobs are using API credit', behind, unknown, off: last.off };
    if (last && last.plan) return { level: 'warn', text: 'API credit is out', behind, unknown, plan: true };
    if (paid && CREDIT[paid.state]) return { level: 'warn', text: CREDIT[paid.state].pill, behind, unknown, credit: paid.state };
    if (behind.length) return { level: 'warn', text: `${behind.length} ${behind.length === 1 ? 'source' : 'sources'} behind`, behind, unknown };
    return { level: 'ok', text: 'Data current', behind, unknown };
  }
  /* { state, at } from the newest run that asked, or null when none has or it could not be told */
  function creditOf(sources) { const s = sources.filter((x) => x.credit && x.at != null).sort((a, b) => b.at - a.at)[0]; return s ? { state: s.credit, at: s.at } : null; }
  function ageWords(s) {
    if (s.age == null) return 'not known';
    if (s.kind === 'day') return s.age <= 0 ? 'today' : s.age === 1 ? '1 day' : `${s.age} days`;
    if (s.age < 1) return 'under an hour';
    if (s.age < 48) { const h = Math.round(s.age); return h === 1 ? '1 hour' : `${h} hours`; }
    return `${Math.round(s.age / 24)} days`;
  }

  const API = { LIMITS, STOP, STOP_FIRST, CREDIT, sourcesOf, summarize, creditOf, ageWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (!root || !root.document) return;
  root.CC_HEALTH = API;

  /* ---------- view ---------- */
  const doc = root.document;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = (t, tz) => new Date(t).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const dayF = (day) => new Date(dayMs(day)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const STATE = { ok: 'Current', behind: 'Behind', unknown: 'Not known', info: 'For reference' };
  let btn = null; let dlg = null; let last = [];

  const read = () => {
    const gen = root.__DASH_DATA__ && root.__DASH_DATA__.generated_at;
    const get = (id) => { const r = root.dash.data(id); return r && r.status === 'ok' ? r.data : []; };
    return sourcesOf(get, gen, Date.now());
  };
  const asOf = (s) => {
    if (s.kind === 'day') return s.day ? { text: dayF(s.day), title: '' } : { text: 'Not known', title: '' };
    return s.at != null ? { text: fmt(s.at, 'America/Chicago') + ' CT', title: fmt(s.at, 'Asia/Kolkata') + ' IST' } : { text: 'Not known', title: 'This build does not say when it last ran' };
  };
  const drawList = () => {
    if (!dlg) return;
    const body = dlg.querySelector('.cc-health-body');
    const sum = summarize(last);
    const order = { behind: 0, unknown: 1, ok: 2, info: 3 };
    const list = last.slice().sort((a, b) => order[a.state] - order[b.state]);
    const lede = el('p', 'cc-health-lede', !sum.behind.length && !sum.unknown.length
      ? `All ${last.filter((s) => s.state !== 'info').length} sources are inside their limits.`
      : `${sum.behind.length} of ${last.filter((s) => s.state !== 'info').length} sources are past their limit${sum.unknown.length ? `, and ${sum.unknown.length} do not say when they last ran` : ''}. Numbers that depend on them are missing whatever happened since.`);
    const table = el('table', 'cc-health-table');
    const head = el('tr');
    ['Source', 'As of', 'Age', 'Status', 'What it feeds', 'How it is refreshed'].forEach((h) => head.append(el('th', null, h)));
    const thead = el('thead'); thead.append(head); table.append(thead);
    const tb = el('tbody');
    list.forEach((s) => {
      const tr = el('tr', 'cc-health-row cc-health-' + s.state);
      const a = asOf(s);
      const when = el('td', null, a.text); if (a.title) when.title = a.title;
      const st = el('td'); st.append(el('span', 'cc-health-pill cc-health-pill-' + s.state, STATE[s.state]));
      if (s.state === 'behind') st.append(el('small', s.stop || s.why ? 'cc-health-why' : null, s.stop ? ` stopped early: ${stopOf(s).why}` : s.why ? ' ' + s.why : ` limit ${s.limit}`));
      else if (s.plan) st.append(el('small', 'cc-health-why', ' written through the Claude plan, since API credit is out'));
      tr.append(el('td', 'cc-health-src', s.label), when, el('td', null, s.age == null ? '' : ageWords(s)), st, el('td', null, s.feeds), el('td', null, s.how));
      tb.append(tr);
    });
    table.append(tb);
    const wrap = el('div', 'cc-health-wrap'); wrap.append(table);
    const stop = sum.stop && sum.about;
    /* what waits: everything that asks Claude, or, while the plan answers for the jobs, only what has no way round */
    const waits = sum.stop === 'access' || sum.first ? '' : sum.plan || sum.stop === 'plan_cap' ? ' Ask Claude and Legal review wait for credit, then start again by themselves.' : ' Ask Claude, Legal review, suggested messages, meeting briefs and the hourly scan wait for that, then start again by themselves.';
    const first = stop ? [el('p', 'cc-health-lede cc-health-stop', `${cap(stop.why)}. ${stop.fix}.${waits}`)]
      : sum.off ? [el('p', 'cc-health-lede cc-health-stop', `${OFF[sum.off]}, so the daily and hourly jobs are using API credit, which Ask Claude and Legal review need. ${sum.off === 'token' ? 'Make a new token with claude setup-token and put it in GitHub.' : 'The run on GitHub says what went wrong.'}`)]
      : sum.credit ? [el('p', 'cc-health-lede cc-health-stop', `${CREDIT[sum.credit].why}. ${CREDIT[sum.credit].fix}. Ask Claude, Write one now, Legal review and looking things up on the web wait for that. The daily and hourly jobs do not: they run on the Claude plan.`)]
      : sum.plan ? [el('p', 'cc-health-lede cc-health-stop', `API credit ran out, so the daily and hourly jobs go on through the Claude plan, each with a share of it. Someone has to add credit in the Claude Console, under Billing.${waits}`)] : [];
    body.replaceChildren(...first, lede, wrap, el('p', 'cc-health-foot', 'Times are Central; hover a time for India time. A source that only carries a day is compared by day.'));
  };
  const open = () => {
    if (!dlg) {
      dlg = el('dialog', 'cc-health-dlg');
      dlg.setAttribute('aria-label', 'How current the data is');
      const top = el('div', 'cc-health-top');
      const close = el('button', 'cc-health-close', 'Close'); close.type = 'button';
      close.addEventListener('click', () => dlg.close());
      top.append(el('h2', null, 'How current the data is'), close);
      dlg.append(top, el('div', 'cc-health-body'));
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      doc.body.append(dlg);
    }
    drawList();
    if (!dlg.open) dlg.showModal();
  };
  const render = () => {
    if (!root.dash) return;
    const st = root.dash.data('qa_contact_rows');
    if (!root.__DASH_DATA__ || (st && st.status === 'loading')) { if (btn) btn.hidden = true; return; }
    last = read(); API.paid = creditOf(last); /* Ask Claude says it before a question is typed */
    const sum = summarize(last);
    if (!btn) {
      btn = el('button', 'cc-health'); btn.type = 'button'; btn.id = 'cc-health';
      btn.append(el('i', 'cc-health-dot'), el('span', 'cc-health-text'));
      btn.addEventListener('click', open);
      doc.body.append(btn);
    }
    btn.hidden = false;
    btn.className = 'cc-health cc-health-' + sum.level;
    btn.querySelector('.cc-health-text').textContent = sum.text;
    const names = sum.behind.map((s) => s.label);
    btn.title = sum.level === 'ok' ? 'Every source is inside its limit. Select to see each one.' : `Behind: ${names.join('; ') || 'see the list'}. Select to see each source.`;
    btn.setAttribute('aria-label', `Data health: ${sum.text}. Open the list of sources.`);
    if (dlg && dlg.open) drawList();
  };
  const start = () => {
    if (!root.dash || typeof root.dash.onData !== 'function') return;
    root.dash.onData(render);
    /* Ages move while the page stays open. */
    setInterval(() => { if (!doc.hidden) render(); }, 10 * 60 * 1000);
  };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : null);
