/* The B2B tab in three views, and one list of who to contact (Hemang, Dec 24, 2026, from the review of the whole
   dashboard: the tab ran to 30 screens, and eight of its lists each named people to write to, by rules of their own).

   Views: Work (who to contact, who we spoke with, records to put right), Meetings and Numbers. Every section the tab had
   is still there, in one of the three; nothing was removed. A section keeps its id and stays a direct child of #b2-root,
   so the drill still opens right under the section it came from. A link from another tab to a section goes through
   `CC_B2_VIEW.reveal`, which turns to the view that holds it. The view and the fold are remembered in this browser.

   Who to contact: every B2B partner once, under the most pressing thing open for them, with the rest beside it. It has
   no rule of its own. It reads what the older lists read:
     CC_FOLLOW_VIEW.who()  what both sides last said on any channel, the follow-up order and its score (follow.js)
     CC_B2B_QUEUE()        Today's queue: replies, Zoho tasks, agreements, meeting asks, introductions, deals, clean-up
     CC_MISSED.people()    promises, open questions, meetings with nothing after them (missed.js)
     CC_B2B_PLAN()         the next step for each Priority 1 partner, from Who to talk to next
     b2b_p3_queue          Priority 3 by LI Connect
     CC_NZ.people()        people Mack or Shruti talk with on LinkedIn who are not in Zoho (nonzoho.js)
   The six lists it takes the place of stay under one button at the foot of the Work view. The list itself can be
   hidden too, down to its title and its line of counts (Hemang, Dec 24, 2026: "Make this collapsible").

   `CC_B2_WORK_RULES.listOf` is pure (tests/b2b-work.test.mjs). Read-only: every change goes through the controls the
   other files mount (No answer needed, I sent it, the Zoho buttons). Public passcode-locked site only. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_B2_WORK_RULES = api;
}(typeof window !== 'undefined' ? window : null, () => {
  const str = (v) => (v == null ? '' : String(v));
  const ms = (v) => { const t = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? t : 0; };

  /* What a person is on the list for, most pressing first. `pick` names it in the drop-down, `one`/`many` in the line
     above the list. */
  const KINDS = [
    { k: 'reply', pick: 'Replies we owe', one: 'reply we owe', many: 'replies we owe' },
    { k: 'promise', pick: 'Promises and open questions', one: 'promise or open question', many: 'promises and open questions' },
    { k: 'met', pick: 'Met, nothing sent since', one: 'met with nothing sent since', many: 'met with nothing sent since' },
    { k: 'task', pick: 'Follow-ups due', one: 'follow-up due', many: 'follow-ups due' },
    { k: 'sign', pick: 'Agreements to chase or re-send', one: 'agreement to chase or re-send', many: 'agreements to chase or re-send' },
    { k: 'meet', pick: 'Ask for a meeting', one: 'to ask for a meeting', many: 'to ask for a meeting' },
    { k: 'intro', pick: 'Ask for an introduction', one: 'signed partner to ask for an introduction', many: 'signed partners to ask for an introduction' },
    { k: 'deal', pick: 'Partnership deals to move', one: 'partnership deal to move', many: 'partnership deals to move' },
    { k: 'message', pick: 'Message next, in order', one: 'ready for a message', many: 'ready for a message' },
    { k: 'connect', pick: 'Connection requests to send', one: 'connection request to send', many: 'connection requests to send' },
    { k: 'nz', pick: 'Not in Zoho', one: 'not in Zoho', many: 'not in Zoho' },
    { k: 'fix', pick: 'Records to fix in Zoho', one: 'record to fix in Zoho', many: 'records to fix in Zoho' },
  ];
  /* Everyone else in the campaign: nothing to do about them today, and why. */
  const QUIET = [
    { k: 'resting', pick: 'Resting' },
    { k: 'booked', pick: 'Meeting booked' },
    { k: 'held', pick: 'Held: unhappy or declined' },
    { k: 'requested', pick: 'LinkedIn request not accepted yet' },
    { k: 'blocked', pick: 'Blocked: LinkedIn wants their email' },
    { k: 'backlog', pick: 'Priority 5 backlog' },
  ];
  const ORDER = new Map(KINDS.map((x, i) => [x.k, i]));
  const RP_TYPE = 'Reseller/ Referral Partner';
  /* what waits a day once we have written to someone, and what waits when they asked us to come back later */
  const PAUSED = new Set(['promise', 'met', 'sign', 'meet', 'intro', 'deal', 'message', 'connect']);
  const PUT_OFF = new Set(['met', 'meet', 'intro', 'deal', 'message', 'connect']);
  const HELD = new Set(['met', 'meet', 'intro', 'deal', 'message', 'connect']);
  const CH = { Email: 'Reply by email', LinkedIn: 'Reply on LinkedIn', WhatsApp: 'Reply on WhatsApp', Telegram: 'Reply on Telegram', Text: 'Reply by text' };
  const li = (v) => (v == null || v === '' || v === '-None-' ? '' : str(v));

  const full = (t) => { const x = str(t).trim(); return !x || /[.!?…”]$/.test(x) ? x : x + '.'; };
  const cap = (t) => { const x = str(t); return x ? x[0].toUpperCase() + x.slice(1) : x; };

  /* One queue item as a reason. */
  const ofQueue = (a, i) => {
    const base = { step: str(a.action), why: str(a.why_now), sop: a.sop, done: str(a.done), record: str(a.record), late: Number(a.late) || 0, i, item: a };
    if (a.type === 'Reply' && !a.task_id) return Object.assign(base, { kind: 'reply', step: CH[a.ch] || 'Reply in their chat', at: ms(a.in_at), skip: a.skip || '' });
    if (a.type === 'Reply' || a.type === 'Follow-up') return Object.assign(base, { kind: 'task', task: str(a.task_id) });
    if (a.type === 'Agreement') return Object.assign(base, { kind: 'sign', task: str(a.task_id) });
    if (a.type === 'Meeting ask') return Object.assign(base, { kind: 'meet' });
    if (a.type === 'First introduction') return Object.assign(base, { kind: 'intro' });
    if (a.type === 'Revive deal') return Object.assign(base, { kind: 'deal' });
    if (a.type === 'Close in Zoho') return Object.assign(base, { kind: 'fix', lead: a.task_id ? { t: 'task', id: str(a.task_id), redate: /^Re-date/.test(str(a.action)) } : null });
    if (a.type === 'Update Zoho') {
      const m = /^Move to Priority (\d+)$/.exec(str(a.action));
      return Object.assign(base, { kind: 'fix', to: m ? m[1] : '', lead: m ? { t: 'priority', to: m[1], why: str(a.why_now).slice(0, 200) } : /^Check the fit/.test(str(a.action)) ? { t: 'pick', field: 'priority' } : null });
    }
    return Object.assign(base, { kind: 'task' });
  };
  const FLAG = {
    ask: ['promise', 'Answer their question'],
    said: ['promise', 'Do what we said we would'],
    promise: ['promise', 'Keep the promise'],
    met: ['met', 'Follow up on the meeting'],
    later: ['task', 'Come back to them, as they asked'],
    intro: ['message', 'Write first: they were introduced to us'],
    quiet: ['message', 'Check in: their company has gone quiet'],
  };
  const ofFlag = (f) => { const m = FLAG[f.kind]; return m ? { kind: m[0], step: m[1], why: str(f.text), at: Number(f.t) || 0, flag: str(f.key), claude: Boolean(f.claude), first: f.kind === 'intro' || f.kind === 'quiet' } : null; };

  /* Why the follow-up order has them where they are, in one line. */
  const orderWhy = (w) => {
    const r = w.reaction || {}; const b = w.business || {};
    return [full((w.reach || {}).why), r.quote ? `They sounded ${str(r.label).toLowerCase()}: “${str(r.quote).slice(0, 90)}”.` : '', (b.reasons || []).length ? full(b.reasons.slice(0, 2).join('; ')) : ''].filter(Boolean).join(' ');
  };

  /* inp: { now, who: rows of CC_FOLLOW_VIEW.who(), base: b2b_people rows, queue, missed: B2B people, plan: Map or null,
            p3: b2b_p3_queue rows, nz: people not in Zoho }
     Returns { rows, done }: one row a person, with `reasons` (first the most pressing) and, for someone with none, `quiet`. */
  function listOf(inp) {
    const q = inp.queue || { open: [], done: [], rest: [] };
    const byId = (rows, k) => { const m = new Map(); (rows || []).forEach((r, i) => { const id = str(r[k]); if (!m.has(id)) m.set(id, []); m.get(id).push([r, i]); }); return m; };
    const open = byId(q.open, 'id'); const base = new Map((inp.base || []).map((p) => [str(p.id), p]));
    const missed = new Map((inp.missed || []).filter((p) => p.zid).map((p) => [str(p.zid), p])); const p3 = new Map((inp.p3 || []).map((r) => [str(r.id), r]));
    const rows = [];
    for (const w of inp.who || []) {
      const id = str(w.id); const p = base.get(id) || {}; const plan = inp.plan ? inp.plan.get(id) || null : null; const three = p3.get(id) || null;
      const reasons = [];
      const add = (r) => { if (r) reasons.push(r); };
      (open.get(id) || []).forEach(([a, i]) => add(ofQueue(a, i)));
      /* a flag this list's own reading of both sides has already settled is left out */
      const wrote = ms(w.lastOurs); const ahead = ms(w.nextMeeting) > (inp.now || Date.now());
      const settled = (f) => (f.kind === 'intro' ? Boolean(wrote || w.meetings) : f.kind === 'met' ? wrote > Number(f.t) || ahead : f.kind === 'later' ? wrote > Number(f.t) : false);
      ((missed.get(id) || {}).flags || []).filter((f) => !settled(f)).forEach((f) => add(ofFlag(f)));
      /* something particular to write about beats "message them next" */
      const particular = () => reasons.some((r) => r.kind !== 'fix' && r.kind !== 'message' && r.kind !== 'connect');

      const working = ['1', '3', '99'].includes(str(w.priority));
      const touched = Boolean(w.lastOurs || w.lastTheirs || w.meetings);
      let wait = '';
      if (w.band === 'Ready' && working) {
        const s = li(p.li);
        if (!touched && !p.connected && s === 'Requested') wait = 'requested';
        else if (!touched && !p.connected && s === 'Email Required') wait = 'blocked';
        else if (!touched && !p.connected) add({ kind: 'connect', step: 'Send a LinkedIn connection request', why: three && three.evidence && three.evidence.length ? three.evidence.join('; ') + '.' : 'No connection request yet, and nothing sent on any channel.', strength: three ? Number(three.strength) || 0 : 0, sop: 2, done: 'The request is sent and LI Connect reads Requested', lead: { t: 'li', to: 'Requested' } });
        else if (plan && plan.check) { if (!reasons.some((r) => r.kind === 'fix')) add({ kind: 'fix', step: str(plan.step), why: 'Priority 1 means a conversation both ways, and none is on record.', lead: { t: 'pick', field: 'priority' } }); if (!particular()) add({ kind: 'message', step: 'Restart the conversation', why: orderWhy(w), sop: 3 }); }
        else if (!particular() && !reasons.some((r) => r.kind === 'message')) {
          const again = plan && (plan.group === 'again' || plan.group === 'recent') && /^(Suggest|Follow up)/.test(str(plan.step));
          const since = w.lastMeeting ? ((inp.now || Date.now()) - ms(w.lastMeeting)) / 864e5 : null;
          add({ kind: 'message', step: again ? str(plan.step) : since != null ? (since < 30 ? 'Follow up on the last meeting' : 'Suggest a follow-up call') : wrote ? 'Follow up' : 'Start a conversation', why: orderWhy(w), sop: 3 });
        }
      }
      if (plan && plan.dealGap) add({ kind: 'fix', step: 'Create their Referral Partner deal', why: 'We have met, and there is no Referral Partner deal for them in Zoho.', lead: { t: 'deal', types: [RP_TYPE], name: `${str(w.name)}${w.account ? ' (' + str(w.account) + ')' : ''}: ${RP_TYPE}`.slice(0, 120), next: 'Send the referral partner agreement' }, sop: 5 });
      if (three && three.status === 'Met' && !reasons.some((r) => r.to === '1')) add({ kind: 'fix', step: 'Move to Priority 1 if it’s two-way', why: 'We have met, and they are still at Priority 3.', to: '1', lead: { t: 'priority', to: '1', why: 'Met, still at Priority 3' } });
      if (!str(w.priority)) add({ kind: 'fix', step: 'Set a Priority', why: 'Tagged B2B with no Priority in Zoho.', lead: { t: 'pick', field: 'priority' } });

      /* the pauses: a day after we write, until the day they named, and nobody chased who declined */
      const reach = w.reach || {};
      const drop = w.band === 'Hold' ? HELD : w.band === 'Resting' ? (reach.wait ? PUT_OFF : PAUSED) : null;
      /* somebody who already agreed to meet is not also asked for a first meeting */
      const agreed = reasons.some((r) => r.kind === 'meet' && /^Book /.test(r.step));
      const live = reasons.filter((r) => !(drop && drop.has(r.kind)) && !(agreed && r.kind === 'meet' && !/^Book /.test(r.step)));
      live.sort((a, b) => ORDER.get(a.kind) - ORDER.get(b.kind) || (b.at || 0) - (a.at || 0) || (a.i || 0) - (b.i || 0));

      const row = { key: 'z:' + id, id, nz: false, name: str(w.name), company: str(w.account), title: str(w.title), priority: str(w.priority), owner: str(w.owner), reasons: live, w, plan, met: Number(w.meetings) || 0,
        lastMeeting: w.lastMeeting || null, nextMeeting: w.nextMeeting || null, score: Number(w.score) || 0, quiet: '', quietWhy: '' };
      if (!live.length) {
        const k = w.band === 'Booked' ? 'booked' : w.band === 'Hold' ? 'held' : w.band === 'Resting' ? 'resting' : wait || 'backlog';
        row.quiet = k;
        row.quietWhy = k === 'resting' ? str(reach.why) : k === 'held' ? `${str((w.reaction || {}).label) || 'Declined'}: not chased.` : k === 'requested' ? 'The request is sent. Nothing to do until they accept.'
          : k === 'blocked' ? 'LinkedIn asks for their email address before it will send a request.' : k === 'backlog' ? 'Waiting to be picked for Priority 3.' : 'Prepare for the meeting rather than message.';
      }
      rows.push(row);
    }
    for (const n of inp.nz || []) {
      const r = n.reply ? { kind: 'reply', step: 'Reply on LinkedIn', why: str(n.why), at: ms(n.at) } : { kind: 'nz', step: 'Add them to Zoho, or dismiss', why: str(n.why), at: ms(n.at) };
      const reasons = n.reply ? [r, { kind: 'nz', step: 'Add them to Zoho', why: '', at: ms(n.at) }] : [r];
      rows.push({ key: 'n:' + str(n.key), id: '', nz: true, nzKey: str(n.key), name: str(n.name), company: str(n.company), title: '', priority: '', owner: str(n.owner), reasons, w: null, plan: null, met: 0, lastMeeting: null, nextMeeting: null, score: 0, quiet: '', quietWhy: '', lastIn: n.at || null, lastOut: n.out || null });
    }
    return { rows, done: q.done || [] };
  }

  /* The rows to show for one choice of `kind`, in order: '' = everything to do, a kind = everyone it is open for (led by
     that reason), a quiet kind = those people. `find` looks through everyone. */
  const inOrder = (k) => (a, b) => {
    const x = a.lead; const y = b.lead;
    if (k === 'reply' || k === 'promise' || k === 'met' || k === 'nz') return (y.at || 0) - (x.at || 0);
    if (k === 'message') return (y.first ? 1 : 0) - (x.first ? 1 : 0) || b.row.score - a.row.score;
    if (k === 'connect') return (y.strength || 0) - (x.strength || 0);
    if (k === 'task') return (y.late || 0) - (x.late || 0);
    return (x.i == null ? 1e6 : x.i) - (y.i == null ? 1e6 : y.i);
  };
  function pickRows(rows, kind) {
    const quiet = QUIET.some((x) => x.k === kind);
    if (quiet) return rows.filter((r) => r.quiet === kind).map((row) => ({ row, lead: null })).sort((a, b) => b.row.score - a.row.score || a.row.name.localeCompare(b.row.name));
    const list = rows.filter((r) => r.reasons.length).map((row) => ({ row, lead: kind ? row.reasons.find((x) => x.kind === kind) || null : row.reasons[0] })).filter((x) => x.lead);
    return list.sort((a, b) => ORDER.get(a.lead.kind) - ORDER.get(b.lead.kind) || inOrder(a.lead.kind)(a, b) || a.row.name.localeCompare(b.row.name));
  }
  const countsOf = (rows) => {
    const n = {}; KINDS.forEach((x) => { n[x.k] = 0; }); QUIET.forEach((x) => { n[x.k] = 0; });
    rows.forEach((r) => { if (r.quiet) n[r.quiet] += 1; new Set(r.reasons.map((x) => x.kind)).forEach((k) => { n[k] += 1; }); });
    n.all = rows.filter((r) => r.reasons.length).length;
    return n;
  };
  const fold = (t) => str(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const matches = (r, words) => { const hay = fold(r.name + ' ' + r.company + ' ' + r.title); return fold(words).split(/\s+/).filter(Boolean).every((w) => hay.includes(w)); };

  return { KINDS, QUIET, listOf, pickRows, countsOf, matches, cap, full };
}));

(() => {
  if (typeof document === 'undefined' || !window.dash || window.CC_B2_VIEW) return;
  const R = window.CC_B2_WORK_RULES; const dash = window.dash;
  const root = document.getElementById('b2-root');
  if (!root) return;
  const CT = 'America/Chicago';
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* private mode: the choice lasts the visit */ } };
  const rowsOf = (id) => { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const stateOf = (id) => dash.data(id).status;
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric' });
  const yearFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric' });
  const dayF = (v) => { const t = typeof v === 'number' ? v : Date.parse(/^\d{4}-\d\d-\d\d$/.test(str(v)) ? v + 'T18:00:00Z' : v); if (!Number.isFinite(t)) return ''; return (new Date(t).getUTCFullYear() === new Date().getFullYear() ? dayFmt : yearFmt).format(new Date(t)); };
  const ctDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: CT });
  const safe = (fn, or) => { try { return fn(); } catch (e) { return or; } };

  /* ---------- the three views ---------- */
  const VIEW_KEY = 'cc-b2-view-v1'; const OLD_KEY = 'cc-b2-old-v1'; const SHUT_KEY = 'cc-b2-work-shut-v1';
  const VIEWS = [['work', 'Work'], ['meetings', 'Meetings'], ['numbers', 'Numbers']];
  /* The view each section stands in, their order, and what the list beside the page calls it (rail.js). A section not
     named here shows in every view, under its own heading, so a new one is never lost. */
  const PLACE = {
    work: [['b2-work', 'Who to contact'], ['b2-spk', 'Who we spoke with'], ['b2-nz', 'Not in Zoho'], ['b2-p99', 'Signed and Priority 99'], ['b2-na', 'No Account'], ['b2-old', 'The older lists'], ['b2-fu', 'Follow up in this order'],
      ['cc-ms-b2b', 'Possibly missed'], ['b2-next', 'Do this next'], ['b2-queue', 'Today’s queue'], ['b2-steps', 'What to do next'], ['b2-monday', 'Priority 3 queue'], ['b2-sops', 'SOP library']],
    meetings: [['b2-up', 'Today and coming up'], ['b2-mt3', 'Three a weekday'], ['b2-mp', 'Who to talk to next'], ['b2-mtg', 'Pipeline movement'], ['b2-weeks', 'Last 12 weeks'], ['b2-br', 'Meeting briefs']],
    numbers: [['b2-pf', 'Partner funnel'], ['b2-score', 'New partners'], ['b2-p3', 'Priority 3'], ['b2-pm', 'Deals created'], ['b2-rw', 'Signed partners'], ['b2-rb', 'Referred business'], ['b2-camp', 'Partnership deals'], ['b2-mail', 'Email'], ['b2-li', 'LinkedIn'], ['b2-shape', 'Where it narrows'], ['b2-dq', 'Data gaps']],
  };
  const OLD = ['b2-fu', 'cc-ms-b2b', 'b2-next', 'b2-queue', 'b2-steps', 'b2-monday'];
  const viewOf = new Map(VIEWS.flatMap(([v]) => PLACE[v].map(([id]) => [id, v])));
  const placed = PLACE.work.concat(PLACE.meetings, PLACE.numbers);
  const known = placed.map(([id]) => id);
  let view = VIEWS.some(([v]) => v === load(VIEW_KEY)) ? load(VIEW_KEY) : 'work';
  let oldOpen = load(OLD_KEY) === '1';

  const bar = el('div', 'cc-bw-bar');
  bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'What to show on the B2B tab');
  const vb = {};
  VIEWS.forEach(([v, label]) => {
    const b = btn('cc-bw-view', '', () => setView(v));
    b.setAttribute('role', 'tab'); b.dataset.view = v;
    const s = el('span', 'cc-bw-vstate');
    b.append(el('span', 'cc-bw-vname', label), s);
    vb[v] = { b, s }; bar.append(b);
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const at = VIEWS.findIndex(([v]) => v === view); const to = VIEWS[(at + (e.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length][0];
    setView(to); vb[to].b.focus();
  });

  /* the Numbers view is long, so where the list beside the page is not on screen it opens on a line that names its sections */
  const index = el('nav', 'cc-bw-index'); index.dataset.v = 'numbers'; index.setAttribute('aria-label', 'Sections of the Numbers view');
  PLACE.numbers.forEach(([id, label]) => index.append(btn('cc-bw-count', label, () => { const n = document.getElementById(id); if (n) n.scrollIntoView({ block: 'start' }); })));

  /* the six lists the one list takes the place of */
  const old = el('section', 'cc-card cc-bw-old');
  old.id = 'b2-old';
  const oldText = el('p', 'cc-b2-insight', 'Everyone on them is in the list above, once, with the same next step. Open them to work one list on its own.');
  const oldBtn = btn('cc-go', '', () => { oldOpen = !oldOpen; save(OLD_KEY, oldOpen ? '1' : ''); paint(); });
  const oldHead = el('div', 'cc-bw-oldhead');
  const oldTitle = el('div'); oldTitle.append(el('h2', null, 'The lists this one is made from'), oldText);
  oldHead.append(oldTitle, oldBtn); old.append(oldHead);

  const paint = () => {
    root.dataset.view = view; root.toggleAttribute('data-old', oldOpen);
    VIEWS.forEach(([v]) => { const on = v === view; vb[v].b.setAttribute('aria-selected', String(on)); vb[v].b.tabIndex = on ? 0 : -1; });
    oldBtn.textContent = oldOpen ? 'Hide them' : `Show them (${OLD.length})`;
    oldBtn.setAttribute('aria-expanded', String(oldOpen));
  };
  /* Sections arrive from a dozen files, some of them late: each gets its view and its place when it turns up. */
  let arranging = false;
  const arrange = () => {
    if (arranging) return;
    arranging = true;
    [...root.children].forEach((n) => { const v = viewOf.get(n.id); if (v && n.dataset.v !== v) n.dataset.v = v; if (OLD.includes(n.id)) n.dataset.oldlist = '1'; });
    const have = [...root.children].filter((n) => viewOf.has(n.id));
    const want = known.map((id) => have.find((n) => n.id === id)).filter(Boolean);
    if (want.some((n, i) => n !== have[i])) {
      const drill = document.getElementById('b2-list'); const by = drill && drill.previousElementSibling;
      want.forEach((n) => root.append(n));
      if (drill && by && by.parentElement === root) by.after(drill);
    }
    arranging = false;
  };
  const closeDrill = () => { const d = document.getElementById('b2-list'); if (d) d.hidden = true; };
  function setView(v, quiet) {
    if (!vb[v]) return;
    const changed = v !== view; view = v;
    if (!quiet) save(VIEW_KEY, v === 'work' ? '' : v); /* a link that lands here does not change the choice */
    if (changed) closeDrill();
    paint();
    if (changed && dash.activeTab && dash.activeTab() === 'today') {
      dash.showTab('today'); /* charts drawn while their view was away take their width now */
      if (!quiet && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: 'start' });
    }
  }
  /* The section (or anything inside it), with the view that holds it on screen and the older lists open when it is one. */
  const reveal = (what) => {
    const n = typeof what === 'string' ? document.getElementById(what) : what;
    if (!n || !root.contains(n)) return n || null;
    let sec = n; while (sec.parentElement && sec.parentElement !== root) sec = sec.parentElement;
    if (sec.dataset.oldlist && !oldOpen) oldOpen = true;
    if (sec === card && st.shut) setShut(false, true);
    if (sec.dataset.v && sec.dataset.v !== view) setView(sec.dataset.v, true); else paint();
    return n;
  };

  /* ---------- the card ---------- */
  const SHOW = 15;
  const st = { kind: '', pri: '', owner: '', met: '', msg: '', q: '', n: SHOW, open: new Set(), shut: load(SHUT_KEY) === '1', more: false };
  const card = el('section', 'cc-card cc-bw');
  card.id = 'b2-work';
  card.setAttribute('aria-labelledby', 'b2-work-title');
  const title = el('h2', null, 'Who to contact, in order'); title.id = 'b2-work-title';
  /* Hidden, the card keeps its title and its counts. It opens the way this browser last left it, open the first time; a
     count opens it on its people. */
  const fold = btn('cc-go', '', () => setShut(!st.shut)); fold.hidden = true; fold.setAttribute('aria-controls', 'b2-work-rest');
  const head = el('div', 'cc-bw-head'); head.append(title, fold);
  const lede = el('p', 'cc-bw-lede');
  const narrowed = el('p', 'cc-b2-insight', 'Counted with the filters you set.'); narrowed.hidden = true;
  const tools = el('div', 'cc-bw-tools');
  const find = el('input', 'cc-bw-find'); find.type = 'search'; find.placeholder = 'Name or company'; find.autocomplete = 'off'; find.setAttribute('aria-label', 'Find someone in the B2B campaign by name or company');
  const body = el('div', 'cc-bw-body');
  const how = el('details', 'cc-fu-how');
  how.append(el('summary', null, 'How this list is worked out'));
  [
    'Every B2B partner is here once, under the most pressing thing open for them; anything else open is named beside it. In order: replies we owe, newest first; promises and open questions; meetings with nothing sent since; follow-ups due; agreements; meeting asks; introductions to ask signed partners for; partnership deals; then everyone ready for a message, by score.',
    'The score is out of 100: how long since we last wrote (30), how they reacted (25) and how likely they are to bring business (45). Open a row to see each part.',
    'Someone we wrote to in the last day rests until a day has passed, someone who asked us to wait rests until then, and nobody who declined is chased. They are under Nothing to do today in the first drop-down, with meetings already booked, LinkedIn requests not accepted yet and the Priority 5 backlog.',
    'It reads email, Mack’s and Shruti’s LinkedIn, the bot’s conversation notes, WhatsApp, meetings, Zoho tasks, deals and Zoho Sign. A message sent where none of them looks is settled with I sent it.',
  ].forEach((t) => how.append(el('p', 'cc-b2-insight', t)));
  const rest = el('div', 'cc-bw-rest'); rest.id = 'b2-work-rest'; rest.append(tools, body, how);
  card.append(head, lede, narrowed, rest);
  const applyShut = () => {
    rest.hidden = st.shut; fold.textContent = st.shut ? 'Show the list' : 'Hide the list'; fold.setAttribute('aria-expanded', String(!st.shut));
    narrowed.hidden = !(st.shut && (st.pri || st.owner || st.met || st.msg || st.q)); /* the drop-downs that say so are out of sight */
  };
  function setShut(shut, quiet) { st.shut = shut; if (!quiet) save(SHUT_KEY, shut ? '1' : ''); applyShut(); } /* quiet: a link that lands here does not change the choice */
  applyShut();

  /* ---------- what the list reads ---------- */
  const build = () => {
    const F = window.CC_FOLLOW_VIEW; const who = F && typeof F.who === 'function' ? safe(() => F.who(), null) : null;
    if (!who) return null;
    const missed = window.CC_MISSED && typeof window.CC_MISSED.people === 'function' ? safe(() => window.CC_MISSED.people(), []) || [] : [];
    const plan = typeof window.CC_B2B_PLAN === 'function' ? safe(() => window.CC_B2B_PLAN(), null) : null;
    const nz = window.CC_NZ && typeof window.CC_NZ.people === 'function' ? safe(() => window.CC_NZ.people(), []) || [] : [];
    return R.listOf({ now: Date.now(), who: [...who.values()], base: rowsOf('b2b_people'), queue: typeof window.CC_B2B_QUEUE === 'function' ? safe(() => window.CC_B2B_QUEUE(), null) : null,
      missed: missed.filter((p) => p.camp === 'b2b'), plan, p3: rowsOf('b2b_p3_queue'), nz });
  };

  /* ---------- a row, and what opens under it ---------- */
  const MET = ['Never met', 'Met once', 'Met twice', 'Met three times'];
  const slot = (name, value, cls) => { const s = el('span', cls || ''); s.dataset[name] = value; return s; };
  const canMark = () => Boolean(window.CC_MARKS && typeof window.CC_MARKS.can === 'function' && window.CC_MARKS.can('missed_skip'));
  const notNeeded = (key) => {
    if (!canMark()) return null;
    const b = btn('cc-bw-small', 'Not needed', async () => {
      b.disabled = true; b.textContent = 'Saving…';
      try { await window.CC_MARKS.set('missed_skip', key); render(); } catch (err) { b.disabled = false; b.textContent = 'Not needed'; b.title = str(err && err.message); }
    });
    b.title = 'Take this one thing off for everyone. Anything else they say or ask still shows.';
    return b;
  };
  /* the one thing that settles this reason without writing to them */
  const quick = (row, r) => {
    if (!r) return null;
    if (r.skip) return slot('noreply', r.skip, 'cc-noans-slot');
    if (r.flag) return notNeeded(r.flag);
    if (r.lead && row.id) return slot('zlead', JSON.stringify(Object.assign({ zid: row.id }, r.lead)), 'cc-bw-fix');
    if (r.kind === 'task' && r.task && row.id) return slot('zlead', JSON.stringify({ zid: row.id, t: 'task', id: r.task }), 'cc-bw-fix');
    return null;
  };
  const sopBtn = (n) => { const b = el('button', 'cc-bw-small', 'SOP ' + n); b.type = 'button'; b.dataset.sop = String(n); b.title = 'Open SOP ' + n; return b; };
  const kindName = new Map(R.KINDS.map((x) => [x.k, x.pick]));

  const facts = (row) => {
    const w = row.w; const dl = el('dl', 'cc-bw-facts');
    const pair = (k, v) => { if (v) dl.append(el('dt', null, k), el('dd', null, v)); };
    if (!w) return dl;
    const booked = row.nextMeeting && Date.parse(row.nextMeeting) > Date.now() ? `next ${dayF(row.nextMeeting)}` : '';
    pair('Meetings', row.met ? [`${intF(row.met)} held, last ${dayF(row.lastMeeting)}`, booked].filter(Boolean).join('; ') : booked ? `None held yet; ${booked}` : 'Never met');
    const ag = row.plan && row.plan.ag; if (ag) pair('Agreement', ag);
    const rp = row.plan && row.plan.rp && row.plan.rp.length ? row.plan.rp.map((x) => x.stage).join(', ') : ''; if (rp) pair('Partner deal', `At ${rp}`);
    const re = w.reaction || {}; pair('Reaction', [re.label, re.quote ? `“${str(re.quote).slice(0, 140)}”` : ''].filter(Boolean).join(': '));
    const bz = w.business || {}; pair('Business', [bz.band, (bz.reasons || []).join('; ')].filter(Boolean).join(': '));
    if (row.score) {
      const pt = (v, x) => Math.round(100 * v * Number((x || {}).v || 0));
      /* the public demo shows the result, never how it is weighed */
      pair('Score', window.__DEMO_USER__ ? `${row.score} of 100` : `${row.score} of 100: time since we wrote ${pt(0.3, w.reach)} of 30, reaction ${pt(0.25, re)} of 25, business ${pt(0.45, bz)} of 45`);
    }
    if (row.plan && row.plan.ctx) pair('Latest conversation', row.plan.ctx);
    return dl;
  };
  const kept = new Map(); /* what is open keeps its node across a redraw, so an edit in progress is never lost */
  const sheet = (row) => {
    const d = row.w && row.w.draft;
    const sig = JSON.stringify([d ? d.at : '', Boolean(d && d.stale), row.reasons.map((r) => [r.kind, r.step, r.why, r.flag || '', r.skip || '']), canMark(), row.quiet]);
    const was = kept.get(row.key); if (was && was.sig === sig) return was.node;
    const box = el('div', 'cc-bw-sheet');
    const left = el('div', 'cc-bw-draft'); const right = el('div', 'cc-bw-side');
    if (row.nz) {
      const say = el('div', 'cc-bw-nzacts');
      say.append(btn('cc-go', 'Open the conversation', () => window.CC_NZ.open(row.nzKey)));
      if (window.CC_ZCHANGE && typeof window.CC_ZCHANGE.can === 'function' && window.CC_ZCHANGE.can()) say.append(btn('cc-chip', 'Add to Zoho', () => window.CC_NZ.add(row.nzKey)));
      left.append(el('p', 'cc-b2-insight', 'Not a Zoho contact, so no message is drafted for them. The conversation shows what was said, with Add to Zoho, Link to an existing contact and Dismiss on the Not in Zoho list below.'), say);
    } else if (window.CC_FOLLOW_VIEW && typeof window.CC_FOLLOW_VIEW.draftBox === 'function') left.append(window.CC_FOLLOW_VIEW.draftBox(row.w));
    if (row.reasons.length) {
      right.append(el('h3', null, row.reasons.length === 1 ? 'Open for them' : `Open for them (${intF(row.reasons.length)})`));
      const ul = el('ul', 'cc-bw-reasons');
      row.reasons.forEach((r) => {
        const li = el('li'); li.append(el('b', null, r.step));
        if (r.why) li.append(el('span', 'cc-bw-why', r.why));
        const acts = el('span', 'cc-bw-racts'); const q = quick(row, r); if (q) acts.append(q);
        if (r.claude) { const c = el('span', 'cc-ms-claude', 'Claude’s read'); c.title = 'Found by Claude reading the history; the quoted sentence is in the record.'; acts.append(c); }
        if (r.sop && r.kind !== 'fix') acts.append(sopBtn(r.sop));
        if (acts.childNodes.length) li.append(acts);
        if (r.done && (r.kind === 'task' || r.kind === 'sign' || r.kind === 'deal')) li.append(el('span', 'cc-bw-done', `Done when: ${r.done[0].toLowerCase()}${r.done.slice(1)}${/[.]$/.test(r.done) ? '' : '.'}`));
        ul.append(li);
      });
      right.append(ul);
    } else right.append(el('p', 'cc-b2-insight', row.quietWhy));
    if (!row.nz) {
      right.append(facts(row));
      if (!(row.w && row.w.draft)) { const s = el('p', 'cc-bw-sent'); s.dataset.sentZid = row.id; right.append(s); }
      if (window.CC_BRIEF) right.append(btn('cc-chip', 'Open their brief', () => window.CC_BRIEF(row.id)));
    }
    box.append(left, right);
    kept.set(row.key, { sig, node: box });
    return box;
  };

  const sideLine = (who, t, label) => (t ? `${who} ${dayF(t)}${label ? ', ' + label : ''}` : '');
  /* what is settled by writing to them: the row opens a message, or the way to have one written */
  const TALK = new Set(['reply', 'promise', 'met', 'meet', 'intro', 'message', 'sign']);
  const tableOf = (list, offset, filterKind) => {
    const wrap = el('div', 'cc-b2-wrap cc-bw-wrap');
    const t = el('table', 'cc-tbl cc-bw-tbl'); t.setAttribute('aria-label', 'Who to contact, in order');
    const hr = el('tr');
    ['#', 'Person', 'Priority', 'What to do', 'Days since contact', 'Met', ''].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    list.forEach(({ row, lead }, i) => {
      const tr = el('tr', 'cc-bw-row' + (lead ? ' cc-bw-k-' + lead.kind : ' cc-bw-quiet'));
      const cell = (label, cls, text) => { const c = el('td', cls, text); if (label) c.dataset.l = label; return c; };
      const num = cell('', 'cc-bw-num', String(offset + i + 1));
      const person = cell('', 'cc-bw-person');
      if (row.nz) person.append(btn('cc-fu-name', row.name, () => window.CC_NZ.open(row.nzKey)), el('span', 'cc-up-nz', 'Not in Zoho'));
      else { const nb = btn('cc-fu-name', row.name, () => (window.CC_BRIEF ? window.CC_BRIEF(row.id) : null)); nb.dataset.cid = row.id; person.append(nb); }
      if (row.company) person.append(el('small', null, row.company));
      const pr = cell('Priority', 'cc-bw-pri', row.nz ? '—' : row.priority ? 'P' + row.priority : 'Not set');
      pr.append(el('small', null, row.owner || (row.nz ? '' : 'Not assigned')));
      const what = cell('', 'cc-bw-what');
      what.append(el('b', null, lead ? lead.step : (R.QUIET.find((x) => x.k === row.quiet) || {}).pick || ''));
      const why = lead ? lead.why : row.quietWhy; if (why) what.append(el('span', 'cc-bw-why', why));
      const rest = lead ? row.reasons.filter((r) => r !== lead) : [];
      if (rest.length) what.append(el('small', 'cc-bw-also', `Also: ${[...new Set(rest.map((r) => r.step))].slice(0, 3).map((x) => x[0].toLowerCase() + x.slice(1)).join('; ')}${rest.length > 3 ? `; ${intF(rest.length - 3)} more` : ''}`));
      /* whole days on the calendar, so a message of yesterday evening reads 1 and not 0 */
      const w = row.w; const newest = Math.max(...(w ? [w.lastOurs, w.lastTheirs, row.lastMeeting] : [row.lastOut, row.lastIn]).map((v) => (typeof v === 'number' ? v : Date.parse(/^\d{4}-\d\d-\d\d$/.test(str(v)) ? v + 'T18:00:00Z' : v)) || 0));
      const ds = newest > 0 ? Math.max(0, Math.round((Date.parse(ctDay(Date.now())) - Date.parse(ctDay(newest))) / 864e5)) : null;
      const days = cell('Days since contact', 'cc-bw-days', ds == null ? 'Never' : String(ds));
      if (w) [sideLine('Us', w.lastOurs, w.oursLabel), sideLine('Them', w.lastTheirs, str(w.theirsLabel).replace(/, nothing asked$/, ''))].filter(Boolean).forEach((x) => days.append(el('small', null, x)));
      else [sideLine('Us', Date.parse(row.lastOut), 'LinkedIn'), sideLine('Them', Date.parse(row.lastIn), 'LinkedIn')].filter(Boolean).forEach((x) => days.append(el('small', null, x)));
      const met = cell('Met', 'cc-bw-met', row.nz ? '—' : row.met ? String(row.met) : 'Never');
      if (row.met && row.lastMeeting) met.append(el('small', null, 'last ' + dayF(row.lastMeeting)));
      if (row.nextMeeting && Date.parse(row.nextMeeting) > Date.now()) met.append(el('small', null, 'next ' + dayF(row.nextMeeting)));
      const act = cell('', 'cc-bw-act'); const isOpen = st.open.has(row.key);
      const d = w && w.draft;
      const mb = btn('cc-chip cc-days-btn cc-do' + (offset + i === 0 && !isOpen ? ' cc-do-first' : ''), isOpen ? 'Close' : row.nz ? 'Open' : lead && lead.kind === 'reply' ? 'Reply' : d || (lead && TALK.has(lead.kind)) ? 'Message' : 'Details', () => {
        if (st.open.has(row.key)) { st.open.delete(row.key); kept.delete(row.key); } else st.open.add(row.key);
        render();
        const again = body.querySelector(`[data-rowkey="${row.key}"]`); if (again) again.focus({ preventScroll: true });
      });
      mb.dataset.rowkey = row.key; mb.setAttribute('aria-expanded', String(isOpen)); mb.setAttribute('aria-label', `${mb.textContent}: ${row.name}`);
      act.append(mb);
      const q = quick(row, lead); if (q) act.append(q);
      tr.append(num, person, pr, what, days, met, act);
      tb.append(tr);
      if (isOpen) { const dr = el('tr', 'cc-days-row cc-bw-open'); const c = el('td'); c.colSpan = 7; c.append(sheet(row)); dr.append(c); tb.append(dr); }
    });
    t.append(tb); wrap.append(t);
    return wrap;
  };

  const doneFold = (done) => {
    if (!done.length) return null;
    const d = el('details', 'cc-fu-fold'); d.append(el('summary', null, `Done today (${intF(done.length)})`));
    const ul = el('ul', 'cc-bw-donelist');
    done.forEach((a) => {
      const li = el('li');
      const n = btn('cc-fu-name', a.name, () => (window.CC_BRIEF ? window.CC_BRIEF(str(a.id)) : null)); n.dataset.cid = str(a.id);
      li.append(n, document.createTextNode(` ${a.type === 'Reply' ? 'answered' : a.type.toLowerCase()} `));
      if (a.shut) li.append(slot('noreply', a.skip)); else if (a.wa) li.append(el('span', 'cc-pill', `${a.wa.via || 'WhatsApp'}, ${a.wa.day}${a.wa.by ? ' by ' + a.wa.by : ''}`));
      ul.append(li);
    });
    d.append(ul);
    return d;
  };

  let keptList = null;
  const render = () => {
    states();
    /* never rebuild a message under someone's hands */
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA' && body.contains(a)) { a.addEventListener('blur', () => setTimeout(render, 0), { once: true }); return; }
    const b = build();
    if (!b) { lede.textContent = stateOf('b2b_people') === 'loading' ? 'Loading…' : 'The B2B partner list did not load, so there is nobody to list.'; tools.hidden = true; fold.hidden = true; narrowed.hidden = true; body.replaceChildren(); return; }
    keptList = b; tools.hidden = false; fold.hidden = false; applyShut();
    const wrote = (r) => Boolean(r.nz ? r.lastOut : r.w && r.w.lastOurs);
    const owners = [...new Set(b.rows.map((r) => r.owner).filter(Boolean))].sort((x, y) => b.rows.filter((r) => r.owner === y).length - b.rows.filter((r) => r.owner === x).length);
    if (st.owner && st.owner !== '-' && !owners.includes(st.owner)) st.owner = '';
    const F = {
      pri: (r) => !st.pri || (st.pri === '-' ? !r.priority : r.priority === st.pri),
      owner: (r) => !st.owner || (st.owner === '-' ? !r.owner : r.owner === st.owner),
      met: (r) => !st.met || (st.met === '0' ? !r.met : st.met === '4' ? r.met >= 4 : r.met === Number(st.met)),
      msg: (r) => !st.msg || (st.msg === 'never' ? !wrote(r) : wrote(r)),
      q: (r) => !st.q || R.matches(r, st.q),
    };
    const pass = (r, but) => Object.entries(F).every(([k, f]) => k === but || f(r));
    const mine = b.rows.filter((r) => pass(r));
    const n = R.countsOf(mine);
    if (st.kind && !(st.kind in n)) st.kind = '';

    /* one line that says what is waiting; each number shows its people */
    const go = (k) => () => { st.kind = k; st.n = SHOW; if (st.shut) setShut(false); render(); };
    const parts = R.KINDS.filter((x) => n[x.k]).map((x) => { const s = el('span'); s.append(btn('cc-bw-count', intF(n[x.k]), go(x.k)), document.createTextNode(' ' + (n[x.k] === 1 ? x.one : x.many))); return s; });
    const all = btn('cc-bw-count cc-bw-count-all', intF(n.all), go('')); all.title = 'Show everyone there is something to do for';
    /* the three most pressing kinds by name and everyone else in one number (Hemang, Dec 27, 2026: eleven numbers and six
       drop-downs stood above the first person). The first drop-down still counts every kind. */
    const TOP = 3; const lead3 = parts.slice(0, TOP); const restN = R.pickRows(mine, '').filter(({ lead }) => lead && !R.KINDS.filter((x) => n[x.k]).slice(0, TOP).some((x) => x.k === lead.kind)).length;
    lede.replaceChildren();
    lead3.forEach((p, i) => { lede.append(i ? (i === lead3.length - 1 && !restN ? ' and ' : ', ') : '', p); });
    if (restN) { all.textContent = intF(lead3.length ? restN : n.all); lede.append(lead3.length ? ', then ' : '', all, ` ${lead3.length ? 'more ' : ''}${restN === 1 ? 'person' : 'people'} with a next step`); }
    lede.append(lead3.length || restN ? '.' : 'Nobody to work right now.');

    const pick = (label, value, opts, onPick) => {
      const w = el('label', 'cc-fu-pick'); w.append(el('span', 'cc-fu-picklab', label));
      const sel = el('select', 'cc-fu-sel');
      const put = (to, [v, lab, c]) => { const o = new Option(c == null ? lab : `${lab} (${intF(c)})`, v); o.selected = v === value; to.append(o); };
      opts.forEach((o) => { if (o.group) { const g = document.createElement('optgroup'); g.label = o.group; o.items.forEach((x) => put(g, x)); sel.append(g); } else put(sel, o); });
      sel.addEventListener('change', () => { onPick(sel.value); st.n = SHOW; render(); const again = tools.querySelector(`[data-pick="${label}"]`); if (again) again.focus(); });
      sel.dataset.pick = label; w.append(sel);
      return w;
    };
    const cnt = (but, f) => b.rows.filter((r) => pass(r, but) && f(r)).length;
    const dirty = st.kind || st.pri || st.owner || st.met || st.msg || st.q;
    const had = document.activeElement === find; const at = had ? find.selectionStart : 0; /* before the box moves */
    const findBox = el('label', 'cc-fu-pick cc-bw-findbox'); findBox.append(el('span', 'cc-fu-picklab', 'Find'), find);
    const set = [st.pri, st.owner, st.met, st.msg].filter(Boolean).length; const more = st.more || set > 0; /* one that is set is never out of sight */
    const moreB = btn('cc-go cc-soft cc-bw-moref', more ? 'Fewer filters' : 'More filters', () => { st.more = !more; if (more) Object.assign(st, { pri: '', owner: '', met: '', msg: '', n: SHOW }); render(); const b2 = tools.querySelector('.cc-bw-moref'); if (b2) b2.focus(); });
    moreB.setAttribute('aria-expanded', String(more)); moreB.title = more ? 'Put Priority, CRM owner, Meetings and Messages away, and clear them' : 'Priority, CRM owner, Meetings and Messages';
    tools.replaceChildren(
      pick('What to do', st.kind, [['', 'Everything to do', n.all], { group: 'To do', items: R.KINDS.filter((x) => n[x.k] || st.kind === x.k).map((x) => [x.k, x.pick, n[x.k]]) }, { group: 'Nothing to do today', items: R.QUIET.filter((x) => n[x.k] || st.kind === x.k).map((x) => [x.k, x.pick, n[x.k]]) }], (v) => { st.kind = v; }),
      findBox, moreB,
      ...(more ? [pick('Priority', st.pri, [['', 'Any'], ...[['1', 'Priority 1'], ['99', 'Signed (99)'], ['3', 'Priority 3'], ['5', 'Priority 5'], ['-', 'None set']].map(([v, l]) => [v, l, cnt('pri', (r) => (v === '-' ? !r.priority : r.priority === v))])], (v) => { st.pri = v; }),
      pick('CRM owner', st.owner, [['', 'Everyone'], ...owners.map((o) => [o, o, cnt('owner', (r) => r.owner === o)]), ['-', 'Not assigned', cnt('owner', (r) => !r.owner)]], (v) => { st.owner = v; }),
      pick('Meetings', st.met, [['', 'Any'], ...[...MET, 'Met 4+ times'].map((l, i) => [String(i), l, cnt('met', (r) => (i === 0 ? !r.met : i === 4 ? r.met >= 4 : r.met === i))])], (v) => { st.met = v; }),
      pick('Messages', st.msg, [['', 'Any'], ['never', 'Never messaged', cnt('msg', (r) => !wrote(r))], ['some', 'Messaged before', cnt('msg', wrote)]], (v) => { st.msg = v; })] : []),
      ...(dirty ? [btn('cc-chip cc-fu-reset', 'Reset', () => { Object.assign(st, { kind: '', pri: '', owner: '', met: '', msg: '', q: '', n: SHOW }); find.value = ''; render(); })] : []),
    );
    if (had) { find.focus({ preventScroll: true }); try { find.setSelectionRange(at, at); } catch (e) { /* not a text field in this browser */ } }

    /* a name typed in finds people with nothing to do today as well */
    let list = R.pickRows(mine, st.kind);
    const also = st.q && !st.kind ? mine.filter((r) => !r.reasons.length).map((row) => ({ row, lead: null })) : [];
    list = list.concat(also);
    if (also.length) lede.append(document.createTextNode(` ${intF(also.length)} more with nothing to do today ${also.length === 1 ? 'matches' : 'match'} the name.`));
    const out = [];
    if (stateOf('wa_threads') !== 'ok') out.push(el('p', 'cc-b2-insight cc-fu-warn', 'WhatsApp is not in this build, so a WhatsApp message does not count yet.'));
    if (list.length) {
      out.push(tableOf(list.slice(0, st.n), 0, st.kind));
      if (list.length > SHOW) {
        const bar2 = el('div', 'cc-tools cc-bw-more');
        if (st.n < list.length) { bar2.append(btn('cc-go', `Show ${intF(Math.min(25, list.length - st.n))} more`, () => { st.n += 25; render(); })); if (list.length - st.n > 25) bar2.append(btn('cc-go', `Show all ${intF(list.length)}`, () => { st.n = list.length; render(); })); }
        if (st.n > SHOW) bar2.append(btn('cc-go', `Show the first ${SHOW}`, () => { st.n = SHOW; render(); card.scrollIntoView({ block: 'start' }); }));
        out.push(bar2);
      }
    } else out.push(el('p', 'cc-b2-insight', dirty ? 'Nobody matches these choices.' : 'Nobody in the campaign needs anything from us right now.'));
    if (!st.kind && !st.q) { const d = doneFold(b.done); if (d) out.push(d); }
    const F2 = window.CC_FOLLOW_VIEW; const run = F2 && typeof F2.run === 'function' ? F2.run() : null;
    if (run) out.push(el('p', 'cc-b2-insight', `Suggested messages were last written ${dayF(run.at)}. Each open row says when its own was drafted.`));
    for (const k of [...kept.keys()]) if (!st.open.has(k)) kept.delete(k);
    body.replaceChildren(...out);
  };
  let typing = null;
  find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { st.q = find.value.trim(); st.n = SHOW; render(); }, 180); });

  /* one line under each view's name: what is waiting there */
  const states = () => {
    const U = window.CC_UPCOMING; const today = ctDay(Date.now());
    const up = U && typeof U.build === 'function' ? safe(() => U.build(), null) : null;
    const nToday = up ? (up.rows || []).filter((r) => r.day === today).length : null;
    const M = rowsOf('mt3_meetings'); const mon = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
    const fri = (() => { const d = new Date(mon + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 4); return d.toISOString().slice(0, 10); })();
    const wk = M.filter((m) => m.day >= mon && m.day <= fri && (m.status === 'held' || m.status === 'scheduled')).length;
    vb.meetings.s.textContent = up ? `${nToday ? `${intF(nToday)} today` : 'None today'}, ${intF(wk)} with partners this week` : 'Today, this week, who to ask';
    const f = rowsOf('b2b_funnel'); const g = (k) => { const x = f.find((r) => r.key === k); return x ? x.value : null; };
    vb.numbers.s.textContent = f.length ? `${intF(g('all'))} partners, ${intF(g('met'))} met, ${intF(g('signed'))} signed` : 'The funnel, the targets, deals';
    const n = keptList ? R.countsOf(keptList.rows) : null;
    vb.work.s.textContent = n ? `${intF(n.all)} to work, ${intF(n.reply)} ${n.reply === 1 ? 'reply' : 'replies'} owed` : 'Who to contact, in order';
  };

  /* ---------- mount ---------- */
  const start = () => {
    const train = root.querySelector(':scope > .cc-b2-train');
    if (train) train.after(bar); else root.prepend(bar);
    bar.after(index);
    root.append(card, old);
    arrange(); paint();
    new MutationObserver(() => arrange()).observe(root, { childList: true });
    dash.onData(() => { render(); states(); }, 'today');
    document.addEventListener('cc-marks', () => { if (dash.activeTab() === 'today') { render(); states(); } else dash.stale('today'); });
  };
  window.CC_B2_VIEW = { set: (v) => setView(v), get: () => view, reveal, names: Object.fromEntries(placed), list: () => { const b = build(); return b ? b.rows : null; }, text: () => { const b = build(); return b ? textOf(b) : ''; } };
  /* The list in words, for Ask Claude (ask.js): the first 60 people with what is open for each. */
  const textOf = (b) => {
    const n = R.countsOf(b.rows);
    const head = `Who to contact on the B2B tab: ${n.all} people to work. ` + R.KINDS.filter((x) => n[x.k]).map((x) => `${x.pick}: ${n[x.k]}`).join('; ') + '. Nothing to do today: ' + R.QUIET.filter((x) => n[x.k]).map((x) => `${x.pick}: ${n[x.k]}`).join('; ') + '.';
    return head + '\n' + R.pickRows(b.rows, '').slice(0, 60).map(({ row, lead }, i) => `${i + 1}. ${row.name}${row.company ? ` (${row.company})` : ''}, ${row.nz ? 'not in Zoho' : row.priority ? 'P' + row.priority : 'no Priority'}, ${row.owner || 'not assigned'}: ${lead.step}. ${lead.why}${row.reasons.length > 1 ? ' Also: ' + row.reasons.filter((r) => r !== lead).map((r) => r.step).join('; ') + '.' : ''}`).join('\n');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
