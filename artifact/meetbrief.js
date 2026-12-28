/* Meeting brief (Hemang, Dec 9, 2026, from Mack's "Akhani Meeting Prep" handoff and the Partner Discovery Document
   sample): what a teammate reads before a call. Public passcode-locked site only. No part has a word limit (Hemang,
   Dec 23, 2026), so an answer can run to paragraphs and lists and is drawn that way; the most important thing comes
   first in each, for whoever has two minutes. The heading said The 3-minute brief until then.

   The briefs are dataset `meet_briefs`, written by scripts/meeting_briefs.mjs in .github/workflows/meeting-briefs.yml
   (Claude, from everything on record with the person, plus a web lookup of their company) for everyone with a meeting
   booked from two days back through the next seven. This file only shows them, in two places:
     - at the top of the contact brief (search.js), for a person who has one;
     - under that person's row in Meetings today and coming up (upcoming.js asks for `node(zid, {compact: true})`).
   Layout, as in the sample document: the brief (nine questions), the detailed brief, then the action items
   from earlier conversations grouped Overdue, Open and Completed with a score out of 10, and after them anything more
   than 45 days past its date as To close or re-date. Lines the teammate says aloud
   (the opening, the first question, the question that confirms an inferred reason) are set as speech, so what to say
   and what to know never read alike.
   Worked out here, not in the job: the meeting number (the days a meeting was held, as the contact brief counts them,
   and any day the job saw a recorded call or calendar entry with them that this page does not tie to them, plus one),
   which actions are overdue today, and what needs attention first (the top overdue action, else what the brief named,
   else the top open action; never an item more than 45 days past its date, which is clean-up). Nothing is written
   anywhere. */
(function (root) {
  const str = (v) => (v == null ? '' : String(v));

  /* ---------- rules (pure; tests/meetbrief-view.test.mjs) ---------- */
  /* Overdue and Open by score, then the earliest due date; Completed by the most recent. Same order as the job's.
     An open item more than STALE_DAYS past its due date is clean-up (close it or give it a new date), oldest first,
     as a task that far overdue is on B2B Today: it is never what to deal with first on a call. */
  const STALE_DAYS = 45;
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(str(v));
  const addDays = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  function groupActions(actions, today) {
    const rank = (a, b) => (b.score == null ? -1 : b.score) - (a.score == null ? -1 : a.score) || str(a.due || '9999').localeCompare(str(b.due || '9999')) || str(a.text).localeCompare(str(b.text));
    const list = Array.isArray(actions) ? actions : [];
    const cut = isDay(today) ? addDays(today, -STALE_DAYS) : '';
    const stale = (a) => a.state === 'open' && Boolean(a.due) && Boolean(cut) && a.due < cut;
    return {
      overdue: list.filter((a) => a.state === 'open' && a.due && a.due < today && !stale(a)).sort(rank),
      open: list.filter((a) => a.state === 'open' && !(a.due && a.due < today)).sort(rank),
      done: list.filter((a) => a.state === 'done').sort((a, b) => str(b.done_on).localeCompare(str(a.done_on))),
      stale: list.filter(stale).sort((a, b) => str(a.due).localeCompare(str(b.due)) || str(a.text).localeCompare(str(b.text))),
    };
  }
  /* The days a meeting was held: the contact brief's own days, and any day the job saw a recorded call, a team
     calendar entry or a Zoho meeting marked Completed with this person that the page's count does not carry (a call
     Fireflies ties to them by address, a calendar entry the page's datasets do not link). A Zoho meeting nobody marked
     Completed adds nothing here, as on the rest of the page. isVoid(h): the team marked that day did not take place. */
  function mergeHeld(pageDays, jobHeld, isVoid) {
    const days = new Set((pageDays || []).filter(Boolean));
    const extra = [];
    (Array.isArray(jobHeld) ? jobHeld : []).forEach((h) => {
      if (!h || !isDay(h.day) || days.has(h.day)) return;
      if (!(h.rec || h.done || (h.cal || []).indexOf('Outlook') >= 0)) return;
      if (isVoid && isVoid(h)) return;
      days.add(h.day); extra.push(h.day);
    });
    return { days: [...days].sort(), extra: extra.sort() };
  }
  /* The upcoming meeting is number (days a meeting was held before its day) + 1. */
  function numberOf(heldDays, meetingDay) {
    const days = [...new Set((heldDays || []).filter(Boolean))].sort();
    const before = meetingDay ? days.filter((d) => d < meetingDay) : days;
    return { held: before.length, upcoming: before.length + 1, last: before.length ? before[before.length - 1] : null };
  }
  function attentionOf(brief, today) {
    const g = groupActions(brief && brief.actions, today);
    const line = (a) => ({ text: a.text, owner: a.owner || '', due: a.due || '' });
    if (g.overdue.length) return { tone: 'bad', kind: 'overdue', ...line(g.overdue[0]) };
    if (brief && str(brief.attention).trim()) return { tone: 'warn', kind: 'named', text: str(brief.attention).trim(), owner: '', due: '' };
    if (g.open.length) return { tone: 'plain', kind: 'open', ...line(g.open[0]) };
    return null;
  }
  /* Founder Network people are the ones a core teammate vouches for, and most of them are Mack's own relationships,
     so what he knows about them is often not on record anywhere this brief reads. The brief says so (Hemang,
     Dec 10, 2026), whether or not the person is also in the B2B campaign. `z` is their qa_contact_rows row. */
  const FN_NOTE = 'Mack may know more about them than we have on record, so check with him before the meeting.';
  const fnNoteOf = (z) => (z && Array.isArray(z.camps) && z.camps.includes('fn') ? { label: z.camps.includes('rp') ? 'Founder Network and B2B' : 'Founder Network', text: FN_NOTE } : null);
  /* Until Dec 23, 2026 every part of a brief was cut at a number of characters, some in the middle of a word. One of those
     shows its whole sentences. Later ones are never cut, so they are left as they are. */
  const CUT_UNTIL = Date.parse('2026-12-23T11:33:00Z');
  const whole = (v) => {
    const t = str(v).trim();
    if (!t || /[.!?…:][”"')\]]*$/.test(t)) return t;
    /* a title, an initial or a short form with a full stop is not the end of a sentence */
    const ends = [...t.matchAll(/(?<!\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Prof|vs|No|Inc|Co|Corp|Ltd|etc|e\.g|i\.e|[A-Z]))[.!?][”"')]?(?=\s+[“"'(]?[A-Z0-9])/g)]; const last = ends[ends.length - 1];
    return last ? t.slice(0, last.index + last[0].length) : t.replace(/[\s,;]+\S*$/, '').replace(/[.,;:]+$/, '') + '…';
  };
  const PARTS = ['stage', 'who', 'last_told', 'open', 'lead', 'validate', 'ask', 'outcome', 'attention'];
  const MORE = ['person', 'company', 'ecosystem', 'priority', 'fit', 'mutual', 'proof'];
  const mend = (b) => {
    if (!b) return b;
    const used = Array.isArray(b.used) && b.used.length ? { used: b.used.map(mend) } : {};
    if (!(Date.parse(b.at) < CUT_UNTIL)) return { ...b, ...used };
    const out = { ...b, ...used }; PARTS.forEach((k) => { if (out[k]) out[k] = whole(out[k]); });
    if (b.why) out.why = { ...b.why, text: whole(b.why.text), ask: whole(b.why.ask) };
    if (b.detail) { out.detail = { ...b.detail }; MORE.forEach((k) => { if (out.detail[k]) out.detail[k] = whole(out.detail[k]); }); }
    return out;
  };
  const rules = { groupActions, numberOf, attentionOf, mergeHeld, fnNoteOf, mend, STALE_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  if (!root || !root.document || !root.dash || root.CC_MEETBRIEF) return;

  /* ---------- the view ---------- */
  const document = root.document;
  const CT = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: CT });
  const yearNow = () => todayCT().slice(0, 4);
  const dayF = (day, weekday) => {
    if (!/^\d{4}-\d\d-\d\d/.test(str(day))) return '';
    const d = new Date(str(day).slice(0, 10) + 'T12:00:00Z');
    return d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(weekday ? { weekday: 'short' } : {}), ...(str(day).slice(0, 4) === yearNow() ? {} : { year: 'numeric' }) });
  };
  const timeF = (iso, tz) => new Date(iso).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const ctDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: CT });
  const atF = (iso) => `${dayF(ctDay(iso))}, ${timeF(iso, CT)} CT`;
  const plural = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many || one + 's'}`;
  const safeUrl = (u) => (/^https:\/\//i.test(str(u)) ? str(u) : '');

  /* rebuilt whenever the page hands back a different list, so a redraw that runs before this file hears of new data
     never reads the old briefs */
  let byZid = new Map(); let lastList = null;
  const rows = () => {
    let d = null;
    try { d = root.dash.data('meet_briefs'); } catch (err) { d = null; }
    const list = d && d.status === 'ok' ? d.data || [] : null;
    if (list !== lastList) {
      lastList = list;
      byZid = new Map();
      (list || []).forEach((r) => { if (r && r.kind_row === 'brief' && r.zid) byZid.set(str(r.zid), mend(r)); });
    }
    return byZid;
  };
  const get = (zid) => rows().get(str(zid)) || null;
  let pplMemo = { src: null, map: new Map() };
  const personOf = (zid) => {
    let d;
    try { d = root.dash.data('qa_contact_rows'); } catch (err) { d = null; }
    const list = d && d.status === 'ok' ? d.data || [] : null;
    if (list !== pplMemo.src) pplMemo = { src: list, map: new Map((list || []).map((r) => [str(r.id), r])) };
    return pplMemo.map.get(str(zid)) || null;
  };
  const has = (zid) => rows().has(str(zid));
  const count = () => rows().size;

  /* which folds a person's brief has open, kept across the redraws the page does on its own */
  const openState = new Map();
  const stateOf = (key) => { if (!openState.has(key)) openState.set(key, {}); return openState.get(key); };

  const WHO = { us: (s) => `from ${s.mate || 'our side'}`, them: () => 'from them', call: () => '', note: () => 'our note', other: () => 'someone else in the chat', cand: () => '' };
  const srcLabel = (row, id) => {
    const s = row.src && row.src[id];
    if (!s) return '';
    return [dayF(s.day), s.ch, (WHO[s.who] || (() => ''))(s)].filter(Boolean).join(' · ');
  };
  const srcLine = (row, ids) => [...new Set((ids || []).map((id) => srcLabel(row, id)).filter(Boolean))].join('; ');

  const missing = (text) => el('span', 'cc-mb-none', text || 'Not on record');
  /* An answer as it was written: a paragraph per line, and the lines that start with a hyphen as a list. */
  const blocks = (text) => {
    const out = [];
    str(text).split('\n').map((x) => x.trim()).filter(Boolean).forEach((x) => {
      const it = /^- +(.+)$/.exec(x); const last = out[out.length - 1];
      if (!it) out.push({ p: x }); else if (last && last.li) last.li.push(it[1]); else out.push({ li: [it[1]] });
    });
    return out;
  };
  const listNode = (items) => { const ul = el('ul', 'cc-mb-list'); items.forEach((t) => ul.append(el('li', null, t))); return ul; };
  const para = (text, cls) => { const f = document.createDocumentFragment(); blocks(text).forEach((b) => f.append(b.li ? listNode(b.li) : el('p', cls || 'cc-mb-p', b.p))); return f; };
  /* the first paragraph goes into a line that already holds a pill; whatever follows comes back to go under it */
  const lead = (p, text) => { const [first, ...rest] = blocks(text); if (first) p.append(document.createTextNode(first.p || first.li.join('; '))); return rest.length ? para(rest.map((b) => (b.li ? b.li.map((t) => '- ' + t).join('\n') : b.p)).join('\n')) : null; };
  const say = (text) => { const box = el('div', 'cc-mb-say'); blocks(text).forEach((b) => (b.li || [b.p]).forEach((t) => { const p = el('p'); p.append(el('q', null, t)); box.append(p); })); return box; };
  const meta = (text) => el('span', 'cc-mb-meta', text);
  const item = (dl, label, ...content) => {
    const dt = el('dt', null, label); const dd = el('dd');
    content.filter(Boolean).forEach((c) => dd.append(c));
    if (!dd.childNodes.length) dd.append(missing());
    dl.append(dt, dd);
    return dd;
  };

  /* the brief: nine questions */
  const execOf = (row, brief, today) => {
    const dl = el('dl', 'cc-mb-rows');
    item(dl, 'Who am I meeting?', brief.who && para(brief.who));
    const out = brief.last_out;
    item(dl, 'What did we last tell them?',
      brief.last_told ? para(brief.last_told) : out ? null : missing('We have not written to them on any channel on record.'),
      out && meta(['Our last message: ' + dayF(out.day), out.ch, out.mate ? 'from ' + out.mate : ''].filter(Boolean).join(' · ')));
    const why = brief.why || {};
    const whyBox = [];
    if (why.text) {
      const p = el('p', 'cc-mb-p');
      p.append(el('span', 'cc-mb-pill cc-mb-pill-' + (why.kind === 'stated' ? 'stated' : 'inferred'), why.kind === 'stated' ? 'Stated' : 'Inferred'), document.createTextNode(' '));
      const more = lead(p, why.text);
      whyBox.push(p, more);
      const from = srcLine(brief, why.src);
      if (why.kind === 'stated' && from) whyBox.push(meta('They said so: ' + from));
    }
    if (why.kind !== 'stated' && why.ask) { whyBox.push(meta('Ask to confirm')); whyBox.push(say(why.ask)); }
    item(dl, 'Why are they coming?', ...whyBox);
    item(dl, 'How do I open?', brief.open && say(brief.open));
    item(dl, 'What should I lead with?', brief.lead && para(brief.lead));
    item(dl, 'What do I validate first?', brief.validate && say(brief.validate));
    item(dl, 'What’s my ask?', brief.ask && para(brief.ask));
    item(dl, 'What’s a good outcome?', brief.outcome && para(brief.outcome));
    const att = attentionOf(brief, today);
    if (att) {
      const p = el('p', 'cc-mb-p cc-mb-att cc-mb-att-' + att.tone);
      if (att.kind === 'overdue') p.append(el('span', 'cc-mb-pill cc-mb-pill-overdue', 'Overdue'), document.createTextNode(' '));
      const more = lead(p, att.text);
      const bits = [att.owner ? 'Owner: ' + att.owner : att.kind === 'named' ? '' : 'Owner not recorded', att.due ? 'Due ' + dayF(att.due) : att.kind === 'named' ? '' : 'No date agreed'].filter(Boolean).join(' · ');
      item(dl, 'What needs attention first?', p, more, bits && meta(bits));
    } else item(dl, 'What needs attention first?', missing('Nothing is overdue or waiting on record.'));
    return dl;
  };

  const SCORE_TIP = (a) => `${a.v} value to us (of 4) + ${a.f} fit (of 3) + ${a.i} direct impact (of 3). Proposed by Claude.`;
  const actionNode = (row, a, group) => {
    const li = el('li', 'cc-mb-act');
    const score = el('span', 'cc-mb-score' + (a.score == null ? ' cc-mb-score-none' : ''), a.score == null ? 'Not scored' : a.score + '/10');
    if (a.score != null) { score.title = SCORE_TIP(a); score.setAttribute('aria-label', `Score ${a.score} out of 10: ${SCORE_TIP(a)}`); }
    else score.title = 'On record as an open task or promise, so it is listed as written. Claude did not score it.';
    const body = el('div', 'cc-mb-actbody');
    body.append(el('p', 'cc-mb-acttext', a.text));
    const bits = [a.owner ? 'Owner: ' + a.owner : 'Owner not recorded'];
    if (group === 'done') bits.push(a.done_on ? 'Completed ' + dayF(a.done_on) : 'Completed');
    else bits.push(a.due ? 'Due ' + dayF(a.due) : 'No date agreed');
    if (a.score != null) bits.push(`${a.v} value + ${a.f} fit + ${a.i} impact`);
    body.append(meta(bits.join(' · ')));
    if (a.why) body.append(el('p', 'cc-mb-actwhy', a.why));
    const from = srcLine(row, [...(a.src || []), ...(a.evidence || [])]);
    if (from) body.append(meta('From: ' + from));
    li.append(score, body);
    return li;
  };
  const countsText = (g) => [g.overdue.length ? `${g.overdue.length} overdue` : '', `${g.open.length} open`, `${g.done.length} completed`, g.stale.length ? `${g.stale.length} to close or re-date` : ''].filter(Boolean).join(', ');
  const actionsOf = (row, brief, today) => {
    const g = groupActions(brief.actions, today);
    const box = el('div', 'cc-mb-acts');
    [['overdue', 'Overdue', 'No overdue item on record.'], ['open', 'Open', 'No open item on record.'], ['done', 'Completed', 'No completed item on record.']].forEach(([k, label, none]) => {
      const h = el('h5', 'cc-mb-acthead cc-mb-acthead-' + k, `${label} (${g[k].length})`);
      box.append(h);
      if (!g[k].length) { box.append(el('p', 'cc-mb-none cc-mb-actnone', none)); return; }
      const ul = el('ul', 'cc-mb-actlist');
      g[k].forEach((a) => ul.append(actionNode(brief, a, k)));
      box.append(ul);
    });
    if (g.stale.length) {
      box.append(el('h5', 'cc-mb-acthead cc-mb-acthead-stale', `To close or re-date (${g.stale.length})`));
      box.append(el('p', 'cc-mb-note cc-mb-stalenote', `More than ${STALE_DAYS} days past the date on record, so not something to raise on the call. Close it where it is recorded if it was done, or give it a new date.`));
      const ul = el('ul', 'cc-mb-actlist cc-mb-actlist-stale');
      g.stale.forEach((a) => ul.append(actionNode(brief, a, 'stale')));
      box.append(ul);
    }
    box.append(el('p', 'cc-mb-note', 'Score out of 10 = value to us (0 to 4) + fit (0 to 3) + direct impact (0 to 3), proposed by Claude. Highest score first, then the earliest due date. Owners, due dates and what counts as completed come from the records.'));
    return { node: box, g };
  };

  const factsOf = (zid) => { try { return typeof root.CC_BRIEF_FACTS === 'function' ? root.CC_BRIEF_FACTS(zid) : null; } catch (err) { return null; } };

  const detailOf = (row, brief, today, num) => {
    const d = brief.detail || {};
    const dl = el('dl', 'cc-mb-rows');
    item(dl, 'Person and relationship', d.person && para(d.person));
    const per = el('ul', 'cc-mb-list');
    (d.personal || []).forEach((p) => { const li = el('li', null, p.text); const from = srcLine(brief, p.src); if (from) li.append(meta(from)); per.append(li); });
    item(dl, 'Personal and relationship notes', per.childNodes.length ? per : missing('Nothing they have told us themselves is on record.'));
    let cnt = null;
    if (num) {
      const recs = row.n_rec ? `, ${plural(row.n_rec, 'recorded call')}` : '';
      cnt = para(row.meeting
        ? `Upcoming interaction #${num.upcoming}. ${num.held ? plural(num.held, 'meeting') + ' held before it, the last on ' + dayF(num.last) : 'No meeting held before it'}${recs}.`
        : `${num.held ? plural(num.held, 'meeting') + ' held, the last on ' + dayF(num.last) : 'No meeting held on record'}${recs}.`);
    }
    const extra = num ? (num.extra || []).length : 0;
    item(dl, 'Meeting interaction count', cnt, cnt && meta(extra
      ? `One per day, from Zoho, the team calendars and recordings. ${plural(extra, 'day')} ${extra === 1 ? 'comes' : 'come'} from a recorded call or calendar entry the brief job read that the Meetings line of this person’s brief does not show.`
      : 'Counted as the Meetings line of this person’s brief counts them: one per day, from Zoho, the team calendars and recordings.'));
    item(dl, 'Company and product', d.company && para(d.company));
    item(dl, 'Customers and ecosystem', d.ecosystem && para(d.ecosystem));
    item(dl, 'Current priority', d.priority && para(d.priority));
    item(dl, 'Potential fit and overlap', d.fit && para(d.fit));
    item(dl, 'Mutual value', d.mutual && para(d.mutual));
    const qs = el('ul', 'cc-mb-list cc-mb-qs');
    (d.questions || []).forEach((q) => { const li = el('li'); li.append(el('q', null, q)); qs.append(li); });
    item(dl, 'Questions to keep handy', qs.childNodes.length ? qs : null);
    item(dl, 'Proof point to prepare', d.proof && para(d.proof));
    const g = groupActions(brief.actions, today);
    item(dl, 'Commitments and follow-up', para((brief.actions || []).length ? `${countsText(g)}. They are listed under Action items.` : 'No commitment or follow-up is on record.'));
    return dl;
  };

  const fold = (key, name, summaryText, build, openByDefault) => {
    const st = stateOf(key);
    const det = el('details', 'cc-mb-fold');
    det.open = st[name] == null ? Boolean(openByDefault) : st[name];
    det.append(el('summary', null, summaryText), build());
    det.addEventListener('toggle', () => { st[name] = det.open; });
    return det;
  };

  /* The whole card folds to one line (Hemang, Dec 28, 2026: "Can you make this collapsible"), as Who to contact, in order
     does: open the first time, then the way this browser last left it, for whoever is opened next. */
  const SHUT = 'cc-brief-meeting-shut-v1';
  let shut = null;
  const isShut = () => { if (shut == null) { try { shut = root.localStorage.getItem(SHUT) === '1'; } catch (err) { shut = false; } } return shut; };
  const setShut = (v) => { shut = v; try { if (v) root.localStorage.setItem(SHUT, '1'); else root.localStorage.removeItem(SHUT); } catch (err) { /* private mode: the choice lasts the visit */ } };

  const whereOf = (m) => (m.mode === 'online' ? 'Online' : m.mode === 'in_person' ? 'In person' + (m.place ? ', ' + m.place : '') : '');

  /* One person's brief. opts.compact: the brief without the detail, for the row in Meetings today and coming up.
     opts.fold: the card can be put away, for the top of a person's page. */
  const node = (zid, opts) => {
    const row = get(zid);
    if (!row) return null;
    const o = opts || {};
    const key = str(zid) + (o.compact ? ':c' : '');
    const today = todayCT();
    const card = el('section', 'cc-mb' + (o.compact ? ' cc-mb-compact' : ''));
    card.dataset.zid = str(zid);
    card.dataset.norl = '1';
    card.setAttribute('aria-label', 'Meeting brief');
    const box = o.fold ? el('div', 'cc-mb-in') : card;
    const m = row.meeting;
    const facts = factsOf(zid);
    const held = mergeHeld(facts ? facts.days : [], row.held, (h) => (typeof root.CC_MEET_VOID === 'function' ? root.CC_MEET_VOID(str(zid), h.day, { zoho: Boolean(h.done), fireflies: Boolean(h.rec) }) : null));
    const num = facts || held.days.length ? numberOf(held.days, m ? m.day : null) : null;
    if (num) num.extra = held.extra.filter((d) => !m || d < m.day);

    /* a meeting further off than the job looks, or booked since it ran: the page knows of it, the brief does not */
    const coming = !m && facts && facts.next && new Date(facts.next).getTime() > Date.now() ? new Date(facts.next).toISOString() : null;
    const soon = coming ? `${dayF(ctDay(coming), true)}, ${timeF(coming, CT)} CT` : '';
    const g = groupActions(row.actions, today);
    const head = el(o.fold ? 'summary' : 'header', o.fold ? 'cc-mb-sum' : 'cc-mb-head');
    const h = el(o.compact ? 'h4' : 'h3', 'cc-mb-title', m ? 'Meeting brief' : row.last_meeting ? `Meeting brief, after the ${dayF(row.last_meeting)} meeting` : 'Meeting brief');
    head.append(h);
    if (num && m && (!facts || facts.exact || !o.compact)) {
      const badge = el('span', 'cc-mb-badge', 'Interaction #' + num.upcoming);
      badge.title = num.held ? `${plural(num.held, 'meeting')} held before this one, the last on ${dayF(num.last)}.` : 'No meeting held before this one on record.';
      head.append(' ', badge);
    }
    if (o.fold) {
      /* put away, the line still says which meeting it is for, or how old it is, and what is late */
      const late = g.overdue.length ? plural(g.overdue.length, 'action item') + ' overdue' : '';
      head.append(' ', el('span', 'cc-mb-glance', [m ? `${dayF(m.day, true)}, ${timeF(m.at, CT)} CT` : coming ? `Next meeting ${soon}` : `Written ${dayF(ctDay(row.at))}`, late].filter(Boolean).join(' · ')));
      const det = el('details', 'cc-mb-whole');
      det.open = !isShut();
      det.append(head, box);
      det.addEventListener('toggle', () => { if (det.isConnected && det.open === isShut()) setShut(!det.open); });
      card.append(det);
    } else box.append(head);
    if (m) {
      const when = el('p', 'cc-mb-when');
      const t = el('strong', null, `${dayF(m.day, true)}, ${timeF(m.at, CT)} CT`);
      t.title = `${timeF(m.at, 'Asia/Kolkata')} IST`;
      when.append(t);
      [whereOf(m), m.title ? '“' + m.title + '”' : '', row.by ? 'Led by ' + row.by : ''].filter(Boolean).forEach((x) => when.append(document.createTextNode(' · ' + x)));
      box.append(when);
    } else if (coming) box.append(el('p', 'cc-mb-when', `Next meeting ${soon}. This brief is from ${dayF(ctDay(row.at))}; a new one is written in the week before the meeting.`));
    else box.append(el('p', 'cc-mb-when', `Nothing is booked next. This is where things stand for the next conversation${row.by ? ', led by ' + row.by : ''}.`));
    if (row.stage) box.append(para(row.stage, 'cc-mb-stage'));

    const fnNote = row.nz ? null : fnNoteOf(personOf(zid));
    if (fnNote) {
      const p = el('p', 'cc-mb-flag cc-mb-flag-fn');
      p.append(el('span', 'cc-mb-pill', fnNote.label), document.createTextNode(' ' + fnNote.text));
      box.append(p);
    }
    if (row.nz) box.append(el('p', 'cc-mb-flag', 'Not a Zoho Contact, so this is written from the company and whatever the Chief of Staff bot holds. Add them in Zoho to keep their record.'));
    if (row.thin) box.append(el('p', 'cc-mb-flag', 'A new booking with nothing on record yet, so this is the standard opening for someone we do not know. Claude was not asked to write it.'));
    if (row.stale) box.append(el('p', 'cc-mb-flag', 'New records have arrived since this was written. It is rewritten on the next run.'));

    box.append(el(o.compact ? 'h5' : 'h4', 'cc-mb-sub', 'The brief'), execOf(row, row, today));

    if (o.compact) {
      const foot = el('p', 'cc-mb-foot');
      foot.append(document.createTextNode((row.actions || []).length ? `Action items: ${countsText(g)}. ` : 'No action items on record. '));
      /* someone who is not a Zoho Contact has no contact brief to open; their rows show the whole brief instead */
      if (typeof root.CC_BRIEF === 'function' && !/^p:/.test(str(zid))) {
        const b = el('button', 'cc-mb-open', 'Open the full brief');
        b.type = 'button';
        b.title = 'The detailed brief, the action items with their scores, and everything else on record';
        b.addEventListener('click', () => root.CC_BRIEF(str(zid)));
        foot.append(b);
      }
      box.append(foot);
      return card;
    }

    box.append(fold(key, 'detail', 'Detailed brief', () => detailOf(row, row, today, num), false));
    box.append(fold(key, 'actions', `Action items from earlier conversations (${(row.actions || []).length ? countsText(g) : 'none on record'})`, () => actionsOf(row, row, today).node, g.overdue.length > 0));

    if ((row.gaps || []).length) {
      const gp = el('div', 'cc-mb-gaps');
      gp.append(el('h5', 'cc-mb-gaphead', 'Not on record'));
      const ul = el('ul', 'cc-mb-list');
      row.gaps.forEach((x) => ul.append(el('li', null, x)));
      gp.append(ul);
      box.append(gp);
    }

    (row.used || []).forEach((u) => {
      box.append(fold(key, 'used:' + u.day, `The brief used for the ${dayF(u.day)} meeting (written ${atF(u.at)})`, () => {
        const w = el('div', 'cc-mb-used');
        if (u.stage) w.append(para(u.stage, 'cc-mb-stage'));
        w.append(execOf(row, u, u.day));
        return w;
      }, false));
    });

    const foot = el('p', 'cc-mb-foot');
    const parts = [`Written ${atF(row.at)}${row.thin ? '' : ' by Claude from ' + plural(row.records || 0, 'record') + (row.left ? ` (${plural(row.left, 'older one')} left out for length)` : '')}.`];
    if (!row.thin) parts.push('Dates, sources, owners and due dates come from the records; nothing is sent to anyone.');
    foot.append(document.createTextNode(parts.join(' ') + ' '));
    const web = row.web || {};
    if (web.state === 'ok' && (web.sources || []).length) {
      foot.append(document.createTextNode(`Company facts were looked up on the web on ${dayF(ctDay(web.at))}: `));
      web.sources.forEach((s, i) => {
        const u = safeUrl(s.url); if (!u) return;
        if (i) foot.append(document.createTextNode(', '));
        const a = el('a', 'cc-mb-link', (s.title || new URL(u).hostname) + ' ↗');
        a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer';
        foot.append(a);
      });
      foot.append(document.createTextNode('. '));
    } else if (!row.thin) {
      foot.append(document.createTextNode({ off: 'The company was not looked up on the web: web search is off for the job.', none: 'A web lookup found nothing reliable on the company.', not_run: 'The company has not been looked up on the web yet.', no_company: 'No company is on record to look up.' }[web.state] || ''));
      foot.append(document.createTextNode(' '));
    }
    if (row.last_ff && /^[A-Za-z0-9]+$/.test(str(row.last_ff.id))) {
      const a = el('a', 'cc-mb-link', `Open the ${dayF(ctDay(row.last_ff.at))} recording in Fireflies ↗`);
      a.href = 'https://app.fireflies.ai/view/' + row.last_ff.id; a.target = '_blank'; a.rel = 'noopener noreferrer';
      foot.append(a);
    }
    box.append(foot);
    return card;
  };

  /* ---------- the contact brief: first thing under the header ---------- */
  const mountBrief = () => {
    const pnl = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-panel');
    if (!pnl) return;
    const head = pnl.querySelector('.cc-fd-head');
    const link = head && head.querySelector('a[href*="/Contacts/"]');
    const m = link && /\/Contacts\/(\d+)/.exec(link.getAttribute('href'));
    const have = pnl.querySelector(':scope > .cc-mb');
    if (!m || !has(m[1])) { if (have) have.remove(); return; }
    if (have && have.dataset.zid === m[1]) return;
    if (have) have.remove();
    const n = node(m[1], { fold: true });
    if (!n) return;
    (pnl.querySelector(':scope > .cc-fd-reach') || head).after(n);
  };
  let queued = false;
  const scan = () => { queued = false; try { mountBrief(); } catch (err) { /* the contact brief still opens without it */ } };
  const queue = () => { if (!queued) { queued = true; (root.requestAnimationFrame || root.setTimeout)(scan); } };
  const start = () => {
    scan();
    new root.MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    root.dash.onData(() => {
      const have = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-panel > .cc-mb');
      if (have) have.remove();
      queue();
    });
  };
  root.CC_MEETBRIEF = { get, has, count, node, rules };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : null));
