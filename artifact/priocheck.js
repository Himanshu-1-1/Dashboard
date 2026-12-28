/* Who is in the wrong Priority (Hemang, Dec 28, 2026, with a picture of the Priority 3 panel: "Add something that tells us
   that these people are in the wrong priority. It could be p9-> p3" and the like). A folded row inside the panel, above the
   two 45-day checks, whose second line says how many should move from where to where. Public site only.

   What each Priority means is the team's own: the B2B Priority Definition sheet and SOP 002. 5 is kept and not worked yet;
   3 was picked and is being written to, with no real conversation yet; 1 is a conversation both ways; 99 has signed; 9 is
   not worth pursuing "unless information changes"; 11 is never contacted. A teammate chose somebody's Priority knowing what
   had happened by then, so only what came after counts, from the next Central-time day. Someone is listed when that does not
   fit the Priority any more:
     9 or 5 to 1   they met us, or both sides have written
     9 or 5 to 3   they wrote, or accepted our LinkedIn request; from 5 also when we have started writing to them
     3 to 1        they met us, or answered us with more than a greeting
     1 to 3        nothing from them is on record at all: no message, no call, no meeting
     1, 3, 5 to 9  they declined on LinkedIn
   An answer that is only a greeting, a thank-you or a thumbs-up does not make Priority 1 (SOP 002, step 6), so those people
   are counted under the list and one press away, never in the count. A holiday wish of ours is not outreach. Priority 3 to 9
   for silence is the two checks below this one, and signing is the Priority 99 card; neither is repeated here.
   Left out: Priority 11, 33 and 99, Do Not Contact, our own team, and anyone with no B2B tag (the Founder Network has its
   own meanings and its own review).

   Nothing moves by itself (Hemang, Dec 17, 2026): each row has the confirmed Set Priority button of zoho-change.js, and
   Right as it is, a mark everyone sees (backend/marks.js `prio_ok`) that takes the row away until something newer happens.

   Each side's messages come from CC_FOLLOW_VIEW.talk (follow.js), meetings from CC_MET, the day of the Priority from Zoho's
   Priority History (p3_hist), or, for someone who already had it when tracking began, that day (p3_base). It follows the
   panel's CRM Owner tab. The rules are pure (window.CC_PRIO, module.exports; tests/priocheck.test.mjs). Loaded after
   p3quiet.js and follow.js. Undo: drop this file and its stylesheet. */
(() => {
  'use strict';
  const NO_OWNER = 'Not assigned';
  const OWN = /tech\s*-?\s*transpire|true\s*lean|akhani/i;
  /* Whoever came back is first: no other list shows a person at Priority 9. */
  const MOVES = [['9', '1'], ['9', '3'], ['3', '1'], ['5', '1'], ['5', '3'], ['1', '3'], ['1', '9'], ['3', '9'], ['5', '9']];
  const str = (v) => (v == null ? '' : String(v));
  const one = (v) => str(v).replace(/\s+/g, ' ').trim();

  /* The Central-time day someone got the Priority they hold. `hist`: { t, v } per change in Zoho's Priority History; null
     when the history does not end on the Priority Zoho shows now, because then the day is not known. */
  function sinceOf(priority, hist, base, ctDay) {
    const last = (hist || []).reduce((a, b) => (!a || b.t >= a.t ? b : a), null);
    if (last) return str(last.v) === str(priority) ? { day: ctDay(last.t), sure: true } : null;
    return base && str(base.priority) === str(priority) && base.at ? { day: ctDay(base.at), sure: false } : null;
  }

  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

  /* One message can be on record several times: with its words in the bot's history, as a line about it in a review or a
     note, and as a bare day in an export. The copy that knows most speaks for its channel and day. With nothing but a day,
     only a LinkedIn export's row is a message: an email kept without words is an acceptance or a system's notice, and a note
     that names no sender may as well be ours. That somebody declined is never talked over. */
  const knows = (e) => (one(e.text) || e.v ? 2 : e.status || one(e.note) ? 1 : 0);
  /* A note filed in India may carry tomorrow's date by Dallas time: today is as late as a day gets. */
  const dayOf = (e, F, today) => { const d = e.day || F.ctDay(e.t); return today && d > today ? today : d; };
  const sameDay = (w, e, F) => (e.day ? (w.day ? w.day === e.day : F.onDay(w.t, e.day)) : w.day ? F.onDay(e.t, w.day) : F.ctDay(w.t) === F.ctDay(e.t));
  function tidy(list, F, today) {
    const all = (list || []).map((e) => Object.assign({}, e, { on: dayOf(e, F, today) })).filter((e) => e.on);
    const better = (e) => all.some((w) => knows(w) > knows(e) && (w.ch === e.ch || w.ch === 'Chat' || e.ch === 'Chat') && sameDay(w, e, F));
    return all.filter((e) => e.status === 'declined' || ((knows(e) || (e.ch === 'LinkedIn' && !/note/.test(str(e.label)))) && !better(e)));
  }
  /* What a message of theirs amounts to: 'real', 'greeting', 'declined', or 'unread' when its words are nowhere here. A
     reviewed LinkedIn conversation carries its own verdict; a note that tells what they wrote is read for what it tells. */
  const NOTE_GREETS = /\b(?:thanksgiving|christmas|holidays?|new year|diwali|birthday|happy to connect|accepted (?:our|mack|shruti)|thank(?:s|ed)?|well wishes|thumbs)\b/i;
  const NOTE_SAYS = /\b(?:ask(?:s|ed|ing)?|offer\w*|propos\w*|suggest\w*|call|meet\w*|interest\w*|agree\w*|review\w*|work\w*|project|client)\b/i;
  function readOf(e, F) {
    if (e.status === 'declined') return 'declined';
    if (/^(?:talking|they_wrote|said_yes)$/.test(str(e.status))) return 'real';
    if (/^(?:pleasantries|pitching)$/.test(str(e.status))) return 'greeting';
    const v = F.verdictOf(e);
    if (v) return v === 'no' ? 'greeting' : 'real';
    const note = one(e.note);
    return !note ? 'unread' : NOTE_GREETS.test(note) && !NOTE_SAYS.test(note) ? 'greeting' : 'real';
  }

  /* How long the goodbyes after a no may run: "Thank you for your kind note" the next day does not take the no back. */
  const NO_DAYS = 7;

  /* p: { priority, li, since: { day } or null, theirs, ours (follow.js talk), met: [days], accepted: { on, who } or null,
     wished: Set of the days we sent them a wish, today }. Returns null when the Priority still fits, else { to, kind, on, … }:
     `on` is the day of what does not fit; `only`: a greeting and no more, which stays where it is. */
  function judge(p, F) {
    const from = str(p.priority); const s = p.since ? p.since.day : null;
    const met = (p.met || []).slice().sort();
    if (from === '1' && !(p.theirs || []).length && !met.length) return { to: '3', kind: 'silent', on: s };
    if (!s) return null;
    const after = (d) => Boolean(d && d > s);
    /* a message with a day and no hour may have been the evening before in Dallas, so it counts from the second day */
    const next = addDays(s, 1); const came = (e) => (e.day ? e.on > next : after(e.on));
    const byDay = (a, b) => b.on.localeCompare(a.on) || (b.t || 0) - (a.t || 0);
    const heard = tidy(p.theirs, F, p.today);
    /* at 9 because they said no: what they wrote around that day is part of it */
    const noDay = from === '9' ? heard.filter((e) => e.status === 'declined' && e.on <= next).map((e) => e.on).sort().pop() : null; const past = noDay ? addDays(noDay, NO_DAYS) : '';
    const theirs = heard.filter((e) => came(e) && e.on > past).map((e) => Object.assign(e, { read: readOf(e, F) })).sort(byDay);
    const ours = (p.ours || []).map((e) => Object.assign({}, e, { on: dayOf(e, F, p.today) })).filter((e) => came(e) && !(p.wished && p.wished.has(e.on))).sort(byDay);
    const find = (k) => theirs.find((e) => e.read === k) || null;
    const metOn = met.filter(after).pop() || null;
    const real = find('real'); const no = find('declined'); const any = theirs.find((e) => e.read !== 'declined') || null;
    const say = (to, kind, on, e, more) => Object.assign({ to, kind, on, ch: e ? e.ch : '', text: e ? one(e.text) : '', note: e && !one(e.text) ? one(e.note) : '' }, more);

    if (no && from !== '9' && !(real && real.on > no.on) && !(metOn && metOn > no.on)) return say('9', 'declined', no.on, no);
    if (from === '1') return null;
    if (metOn) return say('1', 'met', metOn, real);
    if (from === '3') {
      if (!any || !(p.ours || []).length) return null; /* somebody who wrote to us first, unanswered, is a reply we owe */
      const x = real || find('unread');
      return x ? say('1', x === real ? 'answered' : 'unread', x.on, x) : say('1', 'greeting', any.on, any, { only: true });
    }
    if (real && (from === '5' ? (p.ours || []).length : ours.length)) return say('1', 'both', real.on, real);
    if (any) return say('3', 'wrote', any.on, any, { waits: any.read === 'real' && !ours.length });
    if (p.accepted && after(p.accepted.on)) return say('3', 'accepted', p.accepted.on, null, { by: str(p.accepted.who) });
    if (from === '5' && ours.length) return say('3', 'started', ours[0].on, ours[0], { by: str(ours[0].by) });
    if (from === '5' && p.li === 'Requested') return say('3', 'request', s);
    return null;
  }

  /* people: qa_contact_rows; hist, base, accepted, wished, right: Maps by contact id; talk(id), met(id): what is on record.
     `right`: "<id>|<Priority>" -> { day, by, at }, the newest day up to which a teammate said the Priority is right. */
  function check({ people, hist, base, talk, met, accepted, wished, right, owner = 'All', today, F }) {
    const rows = []; const greeting = []; const kept = []; let noDay = 0; let looked = 0;
    for (const c of people || []) {
      const from = str(c.priority);
      if (!/^[1359]$/.test(from) || !(c.camps || []).includes('rp') || c.dnc || c.staff || OWN.test(str(c.account))) continue;
      if (owner !== 'All' && (c.assigned || NO_OWNER) !== owner) continue;
      const id = str(c.id); looked += 1;
      const since = sinceOf(from, hist && hist.get(id), base && base.get(id), F.ctDay);
      if (!since) noDay += 1;
      const t = (talk && talk(id)) || {};
      const j = judge({ priority: from, li: c.li, since, theirs: t.theirs, ours: t.ours, met: met ? met(id) : [], accepted: accepted && accepted.get(id), wished: wished && wished.get(id), today }, F);
      if (!j) continue;
      const r = Object.assign({ id, name: c.name || 'Contact ' + id, account: c.account || null, account_id: c.account_id || null, owner: c.assigned || NO_OWNER, from, since: since ? since.day : null, sure: Boolean(since && since.sure) }, j);
      const ok = right && right.get(id + '|' + from);
      if (ok && r.on && ok.day >= r.on) kept.push(Object.assign(r, { ok })); else (r.only ? greeting : rows).push(r);
    }
    const rank = (r) => MOVES.findIndex((m) => m[0] === r.from && m[1] === r.to);
    const order = (a, b) => rank(a) - rank(b) || str(b.on).localeCompare(str(a.on)) || a.name.localeCompare(b.name);
    return { owner, looked, noDay, rows: rows.sort(order), greeting: greeting.sort(order), kept: kept.sort(order) };
  }
  const movesOf = (rows) => MOVES.map(([from, to]) => ({ from, to, n: rows.filter((r) => r.from === from && r.to === to).length })).filter((m) => m.n);

  /* The reason in plain words. `dayF` writes a day. */
  const VIA = { Email: 'by email', Text: 'by text', Chat: 'in a chat noted' };
  const via = (ch) => VIA[ch] || (ch ? `on ${ch}` : '');
  function whyOf(r, dayF) {
    const on = r.on ? dayF(r.on) : ''; const how = via(r.ch); const at = [how, `on ${on}`].filter(Boolean).join(' ');
    const by = /^[A-Z][a-z]+$/.test(str(r.by)) ? r.by : '';
    if (r.kind === 'met') return `Met on ${on}`;
    if (r.kind === 'both') return `Both sides have written since. Their last message came ${at}`;
    if (r.kind === 'answered') return `Answered ${at}`;
    if (r.kind === 'unread') return `Wrote ${at}. The words are not on the dashboard, so read them first`;
    if (r.kind === 'greeting') return `Only a greeting or a thank-you, ${at}`;
    if (r.kind === 'wrote') return `Wrote ${at}${r.waits ? ', and nobody has written back' : ''}`;
    if (r.kind === 'accepted') return `Accepted ${by ? by + '’s' : 'our'} LinkedIn request on ${on}`;
    if (r.kind === 'started') return `${by || 'We'} wrote to them ${at}`;
    if (r.kind === 'request') return 'A LinkedIn request to them is waiting for an answer';
    if (r.kind === 'declined') return `Declined ${at}`;
    return 'Nothing from them is on record: no message, call or meeting';
  }

  const API = { MOVES, sinceOf, tidy, readOf, judge, check, movesOf, whyOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.CC_PRIO) return;
  window.CC_PRIO = API;

  /* ---------- drawing ---------- */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const TITLE = 'In the wrong Priority';
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const yearFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const dayF = (d) => (d ? (d.slice(0, 4) === String(new Date().getFullYear()) ? dayFmt : yearFmt).format(new Date(d + 'T12:00:00Z')) : '');
  const intF = (n) => Number(n).toLocaleString('en-US');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, run) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => run(b)); return b; };
  const dataOf = (id) => (window.dash && window.dash.data(id)) || { status: 'loading' };
  const EMPTY = [];
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' ? d.data || EMPTY : EMPTY; };
  const zlink = (module, id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };

  const st = { open: false, move: '', greet: false, kept: false };
  let root = null; let head = null; let body = null;
  const mount = () => {
    const panel = document.getElementById('b2-p3');
    if (!panel) return false;
    if (root && panel.contains(root)) return true;
    root = el('div', 'cc-p3c cc-pw'); root.id = 'b2-p3-wrong';
    head = btn('cc-p3c-head', '', () => { st.open = !st.open; render(); });
    head.setAttribute('aria-controls', 'b2-p3-wrong-body');
    body = el('div', 'cc-p3c-body'); body.id = 'b2-p3-wrong-body'; body.hidden = true;
    root.append(head, body);
    panel.insertBefore(root, document.getElementById('b2-p3-inactive') || panel.querySelector('.cc-p3-note'));
    return true;
  };

  /* Zoho's own rows into maps, once for each load of the data. */
  const memo = (ids, make) => { let src = null; let out = null; return () => { const now = ids.map(rowsOf); if (!src || now.some((x, i) => x !== src[i])) { src = now; out = make(...now); } return out; }; };
  const histOf = memo(['p3_hist'], (rows) => { const m = new Map(); rows.forEach((h) => { const id = str(h.Full_Name_id); const t = Date.parse(h.Modified_Time); if (!id || !Number.isFinite(t)) return; const v = str(h.Priority); const had = m.get(id); if (!had || t >= had[0].t) m.set(id, [{ t, v: v === '-None-' ? '' : v }]); }); return m; });
  const baseOf = memo(['p3_base'], (rows) => new Map(rows.map((r) => [str(r.contact_id), r])));
  const yesOf = memo(['li_invites'], (rows) => { const m = new Map(); rows.forEach((r) => { if (r.kind !== 'accepted' || !r.contact_id || !r.on) return; const id = str(r.contact_id); const on = str(r.on).slice(0, 10); const who = str(r.who); if (!m.has(id) || on > m.get(id).on) m.set(id, { on, who: who && who[0].toUpperCase() + who.slice(1).toLowerCase() }); }); return m; });
  const marksOf = (kind) => (window.CC_MARKS ? window.CC_MARKS.list(kind) : []);
  /* the days we wished them: read from the messages at each build, and the ticks of the Wishes tab */
  const wishOf = (F) => {
    const m = new Map(); const put = (id, d) => { if (!id || !d) return; if (!m.has(id)) m.set(id, new Set()); m.get(id).add(d); };
    rowsOf('wish_days').forEach((r) => { if (r.by === 'us') put(str(r.z), str(r.d)); });
    marksOf('wish_sent').forEach((x) => put(str(x.ref).split('|')[0], F.ctDay(x.at)));
    return m;
  };
  const rightOf = () => { const m = new Map(); marksOf('prio_ok').forEach((x) => { const [id, day, pr] = str(x.ref).split('|'); const k = id + '|' + pr; if (!m.has(k) || day > m.get(k).day) m.set(k, { day, by: x.by, at: x.at, ref: x.ref }); }); return m; };

  const build = () => {
    const F = window.CC_FOLLOW; const V = window.CC_FOLLOW_VIEW;
    if (!F || !V || typeof V.talk !== 'function') return null;
    if (['qa_contact_rows', 'b2b_people', 'p3_hist', 'met_days'].some((id) => dataOf(id).status !== 'ok')) return null;
    return check({ people: rowsOf('qa_contact_rows'), hist: histOf(), base: baseOf(), talk: V.talk, met: (id) => ((window.CC_MET && window.CC_MET(id)) || {}).days || [], accepted: yesOf(), wished: wishOf(F), right: rightOf(),
      owner: window.CC_P3_OWNER || 'All', today: F.ctDay(Date.now()), F });
  };
  /* A Priority already changed from the page this hour: the row stays, with what was done, and leaves the count. */
  const moved = (r) => { const Z = window.CC_ZCHANGE; return Boolean(Z && typeof Z.valueOf === 'function' && str(Z.valueOf(r.id, 'Priority', r.from)) !== r.from); };
  const P = (v) => 'P' + v;

  const save = async (b, run) => {
    b.disabled = true;
    try { await run(); render(); } catch (err) { b.disabled = false; let n = b.parentNode.querySelector('.cc-mk-err'); if (!n) { n = el('span', 'cc-mk-err'); b.after(n); } n.textContent = ' ' + ((err && err.message) || 'That could not be saved.'); }
  };
  const table = (list) => {
    const F = window.CC_FOLLOW; const M = window.CC_MARKS; const may = Boolean(M && M.can('prio_ok'));
    const wrap = el('div', 'cc-b2-wrap'); const tbl = el('table', 'cc-tbl cc-p3c-tbl cc-pw-tbl'); tbl.dataset.zrev = 'prio';
    const hr = el('tr'); ['Name', 'Company', 'Now', 'Should be', 'Why', 'CRM Owner'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    const th = el('thead'); th.append(hr); const tb = el('tbody');
    list.forEach((r) => {
      const why = whyOf(r, dayF);
      const tr = el('tr'); tr.dataset.zid = r.id; tr.dataset.zwant = r.to; tr.dataset.zwhy = why.slice(0, 200);
      const n = el('td'); n.append(zlink('Contacts', r.id, r.name));
      const a = el('td'); if (r.account_id) a.append(zlink('Accounts', r.account_id, r.account)); else a.textContent = r.account || 'No company';
      const now = el('td', 'cc-pw-now'); now.append(el('b', null, P(r.from)));
      if (r.since) now.append(el('span', 'cc-p3c-src', r.sure ? `since ${dayF(r.since)}` : `since before ${dayF(r.since)}`));
      const fix = el('td', 'cc-pw-fix'); const slot = el('span', 'cc-pw-slot'); slot.dataset.zslot = '1';
      fix.append(el('b', null, P(r.to)), slot);
      if (may && r.on) {
        const b = btn('cc-go cc-soft cc-pw-right', 'Right as it is', (x) => save(x, () => M.set('prio_ok', `${r.id}|${r.on}|${r.from}`)));
        b.title = 'Take this person off the list for everyone. They come back only when something newer happens.';
        fix.append(b);
      }
      const w = el('td', 'cc-pw-why', why);
      const words = r.text ? `“${F.lineOf(r.text, 150)}”` : r.note ? F.lineOf(r.note, 170) : '';
      if (words) w.append(el('span', 'cc-p3c-src', words));
      tr.append(n, a, now, fix, w, el('td', null, r.owner));
      tb.append(tr);
    });
    tbl.append(th, tb); wrap.append(tbl);
    return wrap;
  };

  const render = () => {
    if (!mount()) return;
    const d = build();
    const title = el('span', 'cc-p3c-title');
    if (!d) {
      title.textContent = TITLE; head.replaceChildren(el('span', 'cc-p3c-chev'), title, el('span', 'cc-p3c-count', '…'));
      head.disabled = true; body.hidden = true; head.setAttribute('aria-expanded', 'false');
      root.title = ['qa_contact_rows', 'b2b_people', 'p3_hist', 'met_days'].some((id) => dataOf(id).status === 'error') ? 'Part of the Zoho data didn’t load, so this check can’t be worked out.' : '';
      return;
    }
    head.disabled = false; root.title = '';
    const left = d.rows.filter((r) => !moved(r)); const moves = movesOf(left);
    title.append(el('span', null, TITLE + (d.owner === 'All' ? '' : ` (${d.owner === NO_OWNER ? 'no CRM Owner' : d.owner})`)));
    if (moves.length) title.append(' ', el('span', 'cc-pw-moves', moves.map((m) => `${P(m.from)} → ${P(m.to)}: ${intF(m.n)}`).join('   ')));
    head.replaceChildren(el('span', 'cc-p3c-chev'), title, el('span', 'cc-p3c-count', intF(left.length)));
    root.classList.toggle('cc-pw-has', left.length > 0);
    head.setAttribute('aria-expanded', String(st.open)); body.hidden = !st.open;
    if (!st.open) { body.replaceChildren(); return; }

    if (st.move && !movesOf(d.rows).some((m) => m.from + m.to === st.move)) st.move = '';
    const parts = [el('p', 'cc-b2-insight', 'Read from what has happened since the day each person got their Priority. Someone at 9 or 5 comes back up when they write, meet us or accept a request, and 3 becomes 1 once they answer with more than a greeting. Zoho changes only when you press the button and confirm.')];
    if (d.rows.length) {
      const all = movesOf(d.rows);
      if (all.length > 1) {
        const bar = el('div', 'cc-chips cc-pw-bar'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Which move');
        const chip = (key, label) => { const b = btn('cc-chip', label, () => { st.move = key; render(); }); b.setAttribute('aria-pressed', String(st.move === key)); bar.append(b); };
        const todo = (m) => left.filter((r) => r.from === m.from && r.to === m.to).length; /* the same count as the line above */
        chip('', `All (${intF(left.length)})`);
        all.forEach((m) => chip(m.from + m.to, `${P(m.from)} → ${P(m.to)} (${intF(todo(m))})`));
        parts.push(bar);
      }
      parts.push(table(d.rows.filter((r) => !st.move || r.from + r.to === st.move)));
    } else parts.push(el('p', 'cc-p3c-empty', 'None: everybody’s Priority fits what is on record.'));

    const fold = (key, label, inside) => {
      const b = btn('cc-go cc-soft', st[key] ? 'Hide them' : 'Show them', () => { st[key] = !st[key]; render(); });
      b.setAttribute('aria-expanded', String(st[key]));
      const p = el('p', 'cc-b2-insight cc-pw-more', label); p.append(' ', b); parts.push(p);
      if (st[key]) parts.push(inside());
    };
    const n = d.greeting.length;
    if (n) fold('greet', `${intF(n)} more at Priority 3 ${n === 1 ? 'has' : 'have'} answered since, with only a greeting, a thank-you or a thumbs-up. SOP 002 keeps ${n === 1 ? 'that one' : 'those'} at 3.`, () => table(d.greeting));
    if (d.kept.length) fold('kept', `${intF(d.kept.length)} ${d.kept.length === 1 ? 'person was' : 'people were'} marked as right as ${d.kept.length === 1 ? 'it is' : 'they are'}.`, () => {
      const ul = el('ul', 'cc-pw-kept'); const M = window.CC_MARKS;
      d.kept.forEach((r) => {
        const li = el('li'); li.append(zlink('Contacts', r.id, r.name), document.createTextNode(` stays at ${P(r.from)}, not ${P(r.to)}${r.ok.by ? ', by ' + r.ok.by : ''}. ${whyOf(r, dayF)}.`));
        if (M && M.can('prio_ok')) li.append(' ', btn('cc-go cc-soft', 'Undo', (x) => save(x, () => M.clear('prio_ok', r.ok.ref))));
        ul.append(li);
      });
      return ul;
    });
    const notes = [];
    if (d.rows.some((r) => r.kind === 'silent')) notes.push('SOP 002 leaves a move from 1 back to 3 to the CRM owner, who may know of a talk nobody logged.');
    notes.push('People at Priority 3 who went silent are in the two checks below.');
    if (d.noDay) notes.push(`${intF(d.noDay)} could not be judged: Zoho has no day for their Priority.`);
    parts.push(el('p', 'cc-b2-insight cc-p3c-note', notes.join(' ')));
    body.replaceChildren(...parts);
  };

  const start = () => {
    if (!window.dash || !mount()) return false;
    render();
    window.dash.onData(render, 'today');
    const again = () => { if (window.dash.activeTab() === 'today') render(); else window.dash.stale('today'); };
    ['cc-p3-owner', 'cc-marks', 'cc-wishes'].forEach((name) => document.addEventListener(name, again));
    window.addEventListener('cc-zc-change', again);
    return true;
  };
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (start() || tries > 120) clearInterval(t); }, 500);
  }
})();
