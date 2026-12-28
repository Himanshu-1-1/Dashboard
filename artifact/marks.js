/* Marks: decisions the team makes on the dashboard that Zoho has no field for, shared by everyone who opens it
   (Hemang, Dec 9, 2026, from that day's Sales Engine call; backend/marks.js keeps them). Public site only.

   A meeting that did not take place. A past entry on a team calendar counts as a meeting held unless every copy was
   cancelled, so a partner who never joined, or a call that was booked again while the old entry stayed, showed as
   met. `window.CC_MEET_VOID(contactId, day, src)` answers for one person on one Central-time day, and every place
   that counts meetings held asks it (mtg_people and mt3_meetings in b2b-today.js, the rebuilt days in p1move.js, the
   meetings cards in spoke.js):
     - the team marked that day "did not take place": it never counts, whatever saw it;
     - the team marked it "did take place": it counts;
     - otherwise, when the only recording with them that day is short and has one voice on it that is not theirs
       (dataset call_solo, worked out at the build from the transcripts), nobody came, so it does not count,
       unless Zoho says Completed (Hemang, Dec 17, 2026, from the Dec 16 Sales Engine call: a partner whose meeting
       had moved showed as met, because the old invite stood and the recorder sat in the empty call);
     - otherwise, when nothing but a calendar saw it (no recording, not marked Completed in Zoho) and one of that
       person's conversation notes shows, on that day, that it was missed or moved (notes-engine.js `missedDays`),
       it does not count.
   It answers null (counts) or why not: { why: 'mark', by, at }, { why: 'solo' } or { why: 'notes' }. A list may add
   its own { why: 'unconfirmed' } for a meeting that only Zoho holds and nothing confirms (spoke.js).

   Left off the no-Account list. `window.CC_GAP_SKIP(contactId)` is true for a person the team dismissed from the
   "No Account" check on B2B Today (b2b_account_gaps), so the same people stop reading red every day. This file adds
   a Dismiss button to each row of that list and, under the section, who was dismissed, by whom, and Restore.

   Sent on a channel nothing reads: see the section below (`window.CC_SENT`, the "I sent it" button).

   A message that needs no answer: the "No answer needed" button in any slot a list leaves for it (`data-noreply` = the
   mark's own name, follow-rank.js `closedRef`), the same mark Possibly missed keeps for "Not needed".

   Who: everyone signed in sees the marks and what they do; only a named login that may change Zoho can set or clear
   one. Nothing here changes Zoho. When marks arrive or change, `dash.recalc()` works the derived values out again.
   A backend that does not answer leaves the page working on the notes rule alone. Undo: drop this file and its
   stylesheet; the hooks in the other files do nothing without it. */
(() => {
  'use strict';
  if (window.CC_MARKS || !window.dash) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');
  const dash = window.dash;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const TZ = 'America/Chicago';
  const REFRESH_MS = 3 * 60 * 1000;
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dayF = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }); };

  /* who is asking: the signed-in person, or, while the data is still being opened, the one the backend has just let in */
  let ahead = null; let first = null;
  const ident = async () => {
    const u = window.CC_USER || ahead;
    if (u && u.name && u.auth) return { user: u.name, auth: u.auth };
    return null;
  };
  const call = async (method, path, body) => {
    const id = await ident();
    if (!id || !base()) throw new Error('Sign in to the dashboard with your own password to do this.');
    let res;
    try { res = await fetch(base() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
    catch (err) { throw new Error('No answer came back. Try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || `That could not be saved (HTTP ${res.status}).`);
    return j;
  };

  /* ---------- the marks ---------- */
  /* `can`: this login may mark at all; `kinds`: which kinds, or null for every one (a login with "Marks things done" may
     tick a message or a wish off, and not say that a meeting did not take place) */
  const state = { loaded: false, can: false, kinds: null, at: 0, loading: null, sig: '', wish: '' };
  const may = (kind) => state.can && (!kind || !state.kinds || state.kinds.includes(kind));
  const marks = new Map();
  /* which sent marks carry the words that were sent (zid|day): the page is told that words are held and how long
     they are, never what they say */
  const words = new Map();
  const key = (kind, ref) => kind + '\n' + ref;
  const get = (kind, ref) => marks.get(key(kind, str(ref))) || null;
  const listOf = (kind) => [...marks.values()].filter((m) => m.kind === kind);
  const settle = (can, kinds) => {
    /* a wish that was sent changes no count on any tab, so it never works the whole page out again (wishes-tab.js listens) */
    const all = [...marks.keys()].sort(); const wish = all.filter((k) => k.startsWith('wish_')).join('|');
    const sig = all.filter((k) => !k.startsWith('wish_')).join('|');
    const wished = wish !== state.wish; state.wish = wish;
    if (wished) setTimeout(() => document.dispatchEvent(new Event('cc-wishes')), 0);
    const changed = sig !== state.sig;
    const only = Array.isArray(kinds) ? kinds.map(str) : kinds === undefined ? state.kinds : null;
    const canChanged = can !== state.can || str(only) !== str(state.kinds);
    state.sig = sig; state.can = can; state.kinds = only;
    if (changed && typeof dash.recalc === 'function') dash.recalc();
    else if (canChanged) { queue(); document.dispatchEvent(new Event('cc-marks')); }
    /* the "I sent it" controls already on the page follow the marks without waiting for a redraw */
    try { if (typeof refresh === 'function') refresh(); } catch (err) { /* they are redrawn with their rows */ }
  };
  const load = (force) => {
    if (state.loading) return state.loading;
    if (!force && state.loaded && Date.now() - state.at < REFRESH_MS) return Promise.resolve();
    state.loading = ident().then((id) => {
      if (!id) { setTimeout(() => load(false), 1500); return null; }
      /* a login with only part of the data reads no marks: they are about people it does not hold, and the backend refuses it */
      if (window.CC_SCOPE && window.CC_SCOPE.full === false) { marks.clear(); state.loaded = true; state.at = Date.now(); settle(false); return null; }
      const got = first; first = null; /* the answer the page asked for before this file had arrived */
      return (got ? got.then((j) => (j && j.ok ? j : call('GET', '/marks'))) : call('GET', '/marks')).then((j) => {
        marks.clear();
        (Array.isArray(j.marks) ? j.marks : []).forEach((m) => { if (m && m.kind && m.ref) marks.set(key(m.kind, m.ref), { kind: str(m.kind), ref: str(m.ref), by: str(m.by), at: str(m.at), note: m.note || null }); });
        words.clear();
        (Array.isArray(j.words) ? j.words : []).forEach((w) => { if (w && w.zid && w.day) words.set(str(w.zid) + '|' + str(w.day), { by: str(w.by), at: str(w.at), len: Number(w.len) || 0 }); });
        if (Array.isArray(j.channels) && j.channels.length) sentMeta.channels = j.channels.map(str);
        if (Number(j.sent_back) > 0) sentMeta.back = Number(j.sent_back);
        rev += 1;
        state.loaded = true; state.at = Date.now();
        settle(Boolean(j.can_mark) && id.user !== 'Team', j.mark_kinds || null);
      });
    }).catch(() => { state.at = Date.now(); /* the page works without the team's marks */ }).finally(() => { state.loading = null; });
    return state.loading;
  };
  const set = async (kind, ref, note) => {
    const j = await call('POST', '/marks', { kind, ref: str(ref), note: note || undefined });
    const other = { meeting_void: 'meeting_held', meeting_held: 'meeting_void', wish_on: 'wish_off', wish_off: 'wish_on' }[kind];
    if (other) marks.delete(key(other, str(ref)));
    if (j.mark) marks.set(key(kind, str(ref)), { kind, ref: str(ref), by: str(j.mark.by), at: str(j.mark.at), note: j.mark.note || null });
    rev += 1;
    settle(state.can);
  };
  const clear = async (kind, ref) => {
    await call('POST', '/marks/clear', { kind, ref: str(ref) });
    marks.delete(key(kind, str(ref)));
    if (kind === 'sent') words.delete(str(ref)); /* the backend drops the words with their mark */
    rev += 1;
    settle(state.can);
  };
  /* A button that saves a mark: it waits while the request runs and says so beside itself when it fails. */
  const actBtn = (label, title, run) => {
    const b = el('button', 'cc-mk-btn', label);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (b.disabled) return;
      b.disabled = true;
      const old = b.parentElement && b.parentElement.querySelector(':scope > .cc-mk-err');
      if (old) old.remove();
      Promise.resolve().then(run).catch((err) => { b.disabled = false; b.after(el('span', 'cc-mk-err', ' ' + ((err && err.message) || 'That could not be saved.'))); });
    });
    return b;
  };

  /* ---------- a meeting that did not take place ---------- */
  let notesSrc = null;
  let missed = new Set();
  const missedDays = () => {
    const N = window.CC_NOTES;
    let d = null;
    try { d = dash.data('contact_notes'); } catch (err) { d = null; }
    if (!d || d.status !== 'ok' || !N || typeof N.missedDays !== 'function') return missed;
    if (d.data !== notesSrc) {
      notesSrc = d.data;
      missed = new Set();
      (d.data || []).forEach((r) => {
        try { if (!N.isBotNote(r)) return; const n = N.parseNote(r); if (n.contactId) N.missedDays(n).forEach((day) => missed.add(n.contactId + '|' + day)); } catch (err) { /* a note that cannot be read decides nothing */ }
      });
    }
    return missed;
  };
  /* Person-days whose only recording is short and one-sided (scripts/feed_derive.mjs `callSolo`): "zid|day". */
  let soloSrc = null;
  let solo = new Set();
  const soloDays = () => {
    let d = null;
    try { d = dash.data('call_solo'); } catch (err) { d = null; }
    if (!d || d.status !== 'ok') return solo;
    if (d.data !== soloSrc) { soloSrc = d.data; solo = new Set((d.data || []).map((r) => str(r.zid) + '|' + str(r.day))); }
    return solo;
  };
  window.CC_MEET_VOID = (id, day, src) => {
    const ref = str(id) + '|' + str(day);
    const v = get('meeting_void', ref);
    if (v) return { why: 'mark', by: v.by, at: v.at };
    if (get('meeting_held', ref)) return null;
    if (src && src.zoho) return null;
    if (soloDays().has(ref)) return { why: 'solo' };
    if (src && src.fireflies) return null;
    return missedDays().has(ref) ? { why: 'notes' } : null;
  };
  /* The words for why a day does not count, and the two buttons, for any list that shows meetings. */
  const voidText = (why) => (!why ? '' : why.why === 'mark' ? `marked did not take place by ${why.by}${dayF(why.at) ? ', ' + dayF(why.at) : ''}`
    : why.why === 'solo' ? 'only our side is on the recording, so nobody joined'
      : why.why === 'unconfirmed' ? 'in Zoho only: no calendar entry or recording confirms it'
        : 'that day’s notes show it was missed or moved');
  const meetingButtons = (id, day, why) => {
    if (!may('meeting_void') || !id || !day) return null;
    const ref = str(id) + '|' + str(day);
    if (!why) return actBtn('Did not take place', 'Take this meeting out of every count. Everyone sees it, and it can be put back.', () => set('meeting_void', ref));
    return actBtn('It did take place', 'Count this meeting again.', () => (why.why === 'mark' ? clear('meeting_void', ref) : set('meeting_held', ref)));
  };

  /* ---------- left off the no-Account list ---------- */
  window.CC_GAP_SKIP = (id) => Boolean(get('noacct_dismiss', str(id)));
  const NA_LISTS = ['No Account', 'Upcoming meeting, no Account'];
  const people = () => { let d = null; try { d = dash.data('qa_contact_rows'); } catch (err) { d = null; } return d && d.status === 'ok' ? new Map((d.data || []).map((r) => [str(r.id), r])) : new Map(); };
  const mountNa = () => {
    const sec = document.getElementById('b2-na');
    const list = document.getElementById('b2-na-list');
    if (!sec || !list) return;
    if (may('noacct_dismiss') && NA_LISTS.includes(list.getAttribute('aria-label') || '')) {
      list.querySelectorAll('table.cc-na-tbl > tbody > tr:not([data-mk])').forEach((tr) => {
        tr.dataset.mk = '1';
        const a = tr.querySelector('a[href*="/tab/Contacts/"]');
        const m = a && /\/tab\/Contacts\/(\d+)/.exec(a.getAttribute('href') || '');
        const cell = tr.lastElementChild;
        if (!m || !cell) return;
        const box = el('span', 'cc-mk-row');
        box.addEventListener('click', (e) => e.stopPropagation());
        box.append(actBtn('Dismiss', 'Leave this person off the no-Account list for everyone. It can be undone under the list.', () => set('noacct_dismiss', m[1])));
        cell.append(box);
      });
    }
    /* who was dismissed, under the section */
    const by = people();
    const gone = listOf('noacct_dismiss').map((m) => ({ m, p: by.get(m.ref) })).filter((x) => x.p && !x.p.account_id)
      .sort((a, b) => str(a.p.name).localeCompare(str(b.p.name)));
    const sig = gone.map((x) => x.m.ref + x.m.at).join('|') + '#' + may('noacct_dismiss');
    let fold = document.getElementById('cc-mk-na');
    if (!gone.length) { if (fold) fold.remove(); return; }
    if (fold && fold.dataset.sig === sig && sec.contains(fold)) return;
    const wasOpen = fold ? fold.open : false;
    if (fold) fold.remove();
    fold = el('details', 'cc-mk-fold');
    fold.id = 'cc-mk-na';
    fold.dataset.sig = sig;
    fold.open = wasOpen;
    fold.append(el('summary', null, `Dismissed from the no-Account list (${gone.length})`));
    fold.append(el('p', 'cc-mk-note', 'Left off the list and the count above by the team. They still have no Account in Zoho; once one is set there, the person leaves this list too.'));
    const ul = el('ul', 'cc-mk-list');
    gone.forEach(({ m, p }) => {
      const li = el('li');
      const a = el('a', 'cc-zlink', p.name || 'Contact');
      a.href = ZOHO + 'Contacts/' + m.ref; a.target = '_blank'; a.rel = 'noopener';
      li.append(a, el('span', 'cc-mk-who', ` dismissed by ${m.by}${dayF(m.at) ? ', ' + dayF(m.at) : ''}`));
      if (may('noacct_dismiss')) li.append(' ', actBtn('Restore', 'Put this person back on the no-Account list.', () => clear('noacct_dismiss', m.ref)));
      ul.append(li);
    });
    fold.append(ul);
    sec.append(fold);
  };

  /* ---------- sent, on a channel the dashboard does not read ---------- */
  /* Hemang, Dec 10, 2026: a teammate who has written to someone where nothing captures it (a call, a text, an email
     from a personal address, a LinkedIn message the scan has not reached) says so with one button, so the person
     stops reading as owed and the follow-up counts. The mark is who, the day and the channel, and never a Zoho note,
     because Zoho's record of a conversation comes from the source itself through the bot. Since Dec 17, 2026 (Hemang)
     the words that were sent can be pasted with it, optionally: they are kept sealed in the backend for the daily
     drafts job to learn from, and are never shown on the dashboard, to the person who pasted them included.
     `window.CC_SENT` is read by the follow-up order (follow.js), through it Today's queue (b2b-today.js), Who we spoke
     with (spoke.js), the 45-day quiet list (p3quiet.js), Founder Network Today, the contact brief and My day. A mark
     made on the day it names carries its own time; one made for an earlier day stands at the end of that day. */
  const sentMeta = { channels: ['LinkedIn', 'Email', 'WhatsApp', 'Call', 'Text', 'In person', 'Other'], back: 7 };
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDay = (d) => dayFmt.format(d);
  const shiftDay = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dayWords = (day) => { const t = ctDay(new Date()); return day === t ? 'today' : day === shiftDay(t, -1) ? 'yesterday' : new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  let rev = 0;
  let sentMemo = { rev: -1, by: new Map(), all: [] };
  const sentIdx = () => {
    if (sentMemo.rev === rev) return sentMemo;
    const by = new Map(); const all = [];
    listOf('sent').forEach((m) => {
      const cut = m.ref.indexOf('|');
      const zid = m.ref.slice(0, cut); const day = m.ref.slice(cut + 1);
      const at = Date.parse(m.at);
      const exact = Number.isFinite(at) && ctDay(new Date(at)) === day;
      const row = { zid, day, by: m.by, channel: m.note || 'Other', at: m.at, exact, t: exact ? at : Date.parse(shiftDay(day, 1) + 'T05:59:00Z') };
      all.push(row);
      if (!by.has(zid)) by.set(zid, []);
      by.get(zid).push(row);
    });
    by.forEach((list) => list.sort((a, b) => b.t - a.t));
    all.sort((a, b) => b.t - a.t);
    sentMemo = { rev, by, all };
    return sentMemo;
  };
  const sentOf = (zid) => sentIdx().by.get(str(zid)) || [];
  const sentOn = (zid, day) => sentOf(zid).find((m) => m.day === day) || null;
  const pick = { zid: null, day: null, text: '' };
  /* the words for a mark already made: which mark's box is open, what is typed in it, what went wrong */
  const wpick = { key: null, text: '', err: '' };
  const WORDS_MAX = 4000;
  const refresh = () => {
    document.querySelectorAll('.cc-sent[data-zid]').forEach((box) => fill(box));
    document.querySelectorAll('.cc-noans[data-ref]').forEach((box) => fillNo(box));
  };
  const saveWords = async (zid, day, text) => {
    const j = await call('POST', '/sent/words', { zid: str(zid), day: str(day), text });
    const w = j.words || {};
    words.set(str(zid) + '|' + str(day), { by: str(w.by), at: str(w.at), len: Number(w.len) || text.length });
  };
  const dropWords = async (zid, day) => {
    await call('DELETE', `/sent/words?zid=${encodeURIComponent(str(zid))}&day=${encodeURIComponent(str(day))}`);
    words.delete(str(zid) + '|' + str(day));
  };
  /* the suggested message shown beside this control, when there is one: what "Use the text above" copies */
  const draftNear = (box, zid) => {
    let n = box.parentElement;
    for (let i = 0; n && i < 7; i += 1, n = n.parentElement) {
      const ta = n.querySelector(`textarea.cc-ft-ta[data-zid="${zid}"], textarea.cc-fu-ta[data-zid="${zid}"]`);
      if (ta) return ta;
    }
    return null;
  };
  const wordsArea = (zid, value, onInput) => {
    const ta = el('textarea', 'cc-sent-words');
    ta.rows = 3; ta.maxLength = WORDS_MAX; ta.value = value || '';
    ta.placeholder = 'Paste what you sent (optional), then choose how it went out';
    ta.setAttribute('aria-label', 'What you sent, optional. Used only to improve the next drafts; never shown on the dashboard.');
    ta.addEventListener('input', () => onInput(ta.value));
    ta.addEventListener('click', (e) => e.stopPropagation());
    return ta;
  };
  /* copies the suggested message as it stands (edited or not) into the box, for a message that went out that way */
  const useBtn = (near, ta, onSet) => {
    const use = el('button', 'cc-mk-btn', 'Use the suggested message');
    use.type = 'button';
    use.title = 'Copy the suggested message as it stands now into this box, if that is what you sent.';
    use.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); ta.value = near.value.slice(0, WORDS_MAX); onSet(ta.value); ta.focus(); });
    return use;
  };
  const WORDS_HELP = 'Optional. The daily run compares it with the draft so the next ones read more like you. Kept sealed, never shown on the dashboard, never written to Zoho.';
  const WORDS_PH_LATER = 'Paste what you sent';
  function fill(box) {
    const zid = box.dataset.zid;
    const today = ctDay(new Date());
    const last = sentOf(zid)[0] || null;
    const recent = last && last.day >= shiftDay(today, -1) ? last : null;
    box.replaceChildren();
    if (recent) {
      const wkey = zid + '|' + recent.day;
      box.append(el('span', 'cc-sent-done', `Marked sent ${dayWords(recent.day)} · ${recent.channel} · by ${recent.by}`));
      if (may('sent')) box.append(' ', actBtn('Undo', 'Take this mark away for everyone.', () => clear('sent', wkey)));
      const held = words.get(wkey);
      if (held) {
        box.append(el('span', 'cc-sent-was', ` The words are kept for the drafts to learn from (${held.len} characters${held.by && held.by !== recent.by ? ', pasted by ' + held.by : ''}).`));
        if (may('sent')) box.append(' ', actBtn('Remove the words', 'Take the pasted words away. The mark stays.', () => dropWords(zid, recent.day).then(refresh)));
      } else if (may('sent') && wpick.key !== wkey) {
        const b = el('button', 'cc-mk-btn cc-sent-addwords', 'Add what you sent');
        b.type = 'button';
        b.title = WORDS_HELP;
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); wpick.key = wkey; wpick.text = ''; wpick.err = ''; refresh(); });
        box.append(' ', b);
      } else if (may('sent')) {
        const form = el('span', 'cc-sent-wform');
        const ta = wordsArea(zid, wpick.text, (v) => { wpick.text = v; });
        ta.placeholder = WORDS_PH_LATER;
        const near = draftNear(box, zid);
        const save = actBtn('Save the words', null, () => {
          const text = ta.value.trim();
          if (text.length < 2) throw new Error('Paste the message first.');
          return saveWords(zid, recent.day, text).then(() => { wpick.key = null; wpick.text = ''; wpick.err = ''; refresh(); });
        });
        const cancel = el('button', 'cc-mk-btn cc-sent-cancel', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); wpick.key = null; wpick.text = ''; wpick.err = ''; refresh(); });
        form.append(ta);
        if (near) form.append(useBtn(near, ta, (v) => { wpick.text = v; }));
        form.append(save, cancel);
        if (wpick.err) form.append(el('span', 'cc-mk-err', ' ' + wpick.err));
        form.append(el('span', 'cc-sent-help', WORDS_HELP));
        box.append(form);
      }
      return;
    }
    if (!may('sent')) return;
    if (pick.zid !== zid) {
      const b = el('button', 'cc-mk-btn cc-sent-open', 'I sent it');
      b.type = 'button';
      b.title = 'Say you wrote to them on a channel the dashboard does not read. Everyone sees it; nothing is written to Zoho.';
      b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pick.zid = zid; pick.day = today; pick.text = ''; refresh(); });
      box.append(b);
      if (last) box.append(el('span', 'cc-sent-was', ` Last marked ${dayWords(last.day)} (${last.channel}, ${last.by})`));
      return;
    }
    const row = el('span', 'cc-sent-pick');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'How and when it was sent');
    const sel = el('select', 'cc-sent-day');
    sel.setAttribute('aria-label', 'The day it was sent');
    for (let i = 0; i <= sentMeta.back; i += 1) { const d = shiftDay(today, -i); const o = el('option', null, i === 0 ? 'Today' : i === 1 ? 'Yesterday' : dayWords(d)); o.value = d; sel.append(o); }
    sel.value = pick.day && pick.day >= shiftDay(today, -sentMeta.back) ? pick.day : today;
    sel.addEventListener('change', () => { pick.day = sel.value; });
    sel.addEventListener('click', (e) => e.stopPropagation());
    row.append(el('span', 'cc-sent-lab', 'Sent'), sel, el('span', 'cc-sent-lab', 'on'));
    /* The mark is saved first. Words pasted with it follow; when they cannot be saved, the mark stands and the box
       for them reopens with what was typed and the reason. */
    sentMeta.channels.forEach((c) => row.append(actBtn(c, null, () => {
      const day = sel.value; const text = pick.text.trim();
      pick.zid = null; pick.text = '';
      return set('sent', zid + '|' + day, c).then(() => {
        if (text.length < 2) return null;
        return saveWords(zid, day, text).then(refresh).catch((err) => { wpick.key = zid + '|' + day; wpick.text = text; wpick.err = (err && err.message) || 'The words could not be saved.'; refresh(); });
      });
    })));
    const cancel = el('button', 'cc-mk-btn cc-sent-cancel', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); pick.zid = null; pick.text = ''; refresh(); });
    row.append(cancel);
    /* the words first, since choosing the channel is what saves */
    const wrow = el('span', 'cc-sent-wform');
    const ta = wordsArea(zid, pick.text, (v) => { pick.text = v; });
    wrow.append(ta);
    const near = draftNear(box, zid);
    if (near) wrow.append(useBtn(near, ta, (v) => { pick.text = v; }));
    wrow.append(el('span', 'cc-sent-help', WORDS_HELP));
    box.append(wrow, row);
  }
  /* The control for one person: the button, the small picker it opens, or who marked it and Undo. */
  const sentControl = (zid) => {
    const box = el('span', 'cc-sent');
    box.dataset.zid = str(zid);
    box.addEventListener('click', (e) => e.stopPropagation());
    fill(box);
    return box;
  };
  /* ---------- a message that needs no answer ---------- */
  /* Hemang, Dec 23, 2026 ("This list never got updated"): a tick on Today's queue lasts the day and one browser, so a
     message nobody needs to answer came back every morning. This says so once, for everyone; what they write next shows
     again, and Undo puts the message back. */
  const NOANS_RE = /^reply:z:\d{6,24}:\d{4}-\d\d-\d\d$/;
  function fillNo(box) {
    const ref = box.dataset.ref; const m = get('missed_skip', ref);
    box.replaceChildren();
    if (m) {
      box.append(el('span', 'cc-sent-done', `No answer needed${m.by ? ' · by ' + m.by : ''}`));
      if (may('missed_skip')) box.append(' ', actBtn('Undo', 'Put this message back on the lists, for everyone.', () => clear('missed_skip', ref)));
    } else if (may('missed_skip')) box.append(actBtn('No answer needed', 'Take this message off every list, for everyone. The next thing they write shows again.', () => set('missed_skip', ref)));
  }
  /* Under every suggested message (Founder Network Today, the B2B follow-up list) and wherever a file leaves a slot
     for it (`data-sent-zid`: the contact brief, My day). */
  const mountSent = () => {
    document.querySelectorAll('[data-noreply]:not([data-noans])').forEach((slot) => {
      slot.dataset.noans = '1';
      if (!NOANS_RE.test(slot.dataset.noreply || '')) return;
      const box = el('span', 'cc-noans');
      box.dataset.ref = slot.dataset.noreply;
      box.addEventListener('click', (e) => e.stopPropagation());
      fillNo(box);
      slot.append(box);
    });
    document.querySelectorAll('textarea.cc-ft-ta[data-zid]:not([data-sent]), textarea.cc-fu-ta[data-zid]:not([data-sent])').forEach((ta) => {
      ta.dataset.sent = '1';
      if (!/^\d{6,24}$/.test(ta.dataset.zid || '') || !ta.parentElement) return;
      const line = el('p', 'cc-sent-line');
      line.append(sentControl(ta.dataset.zid));
      ta.parentElement.append(line);
    });
    document.querySelectorAll('[data-sent-zid]:not([data-sent])').forEach((slot) => {
      slot.dataset.sent = '1';
      if (/^\d{6,24}$/.test(slot.dataset.sentZid || '')) slot.append(sentControl(slot.dataset.sentZid));
    });
  };
  window.CC_SENT = {
    of: sentOf, on: sentOn, all: () => sentIdx().all, rev: () => rev, can: () => may('sent'),
    channels: () => sentMeta.channels.slice(), back: () => sentMeta.back,
    set: (zid, day, channel) => set('sent', str(zid) + '|' + str(day), channel), clear: (zid, day) => clear('sent', str(zid) + '|' + str(day)),
    control: sentControl, hasWords: (zid, day) => words.has(str(zid) + '|' + str(day)),
  };

  /* ---------- start ---------- */
  let queued = false;
  const scan = () => { queued = false; try { mountNa(); } catch (err) { /* the list still works without the buttons */ } };
  function queue() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(scan); } }
  let sentQueued = false;
  const scanSent = () => { sentQueued = false; try { mountSent(); } catch (err) { /* a suggested message still works without the button */ } };
  const queueSent = () => { if (!sentQueued) { sentQueued = true; (window.requestAnimationFrame || setTimeout)(scanSent); } };
  window.CC_MARKS = { can: may, loaded: () => state.loaded, rev: () => rev, get, list: listOf, set, clear, reload: () => load(true), voidText, meetingButtons };
  const start = () => {
    /* On a remembered device the data can arrive before this file has loaded, and the meeting counts are then already
       worked out without the notes rule: work them out again, once, when that rule has something to say. */
    try { if (missedDays().size && typeof dash.recalc === 'function') dash.recalc(); } catch (err) { /* nothing to redo */ }
    load(false);
    const sec = document.getElementById('b2-na');
    if (sec) new MutationObserver(queue).observe(sec, { childList: true, subtree: true });
    /* the whole page: suggested messages and the slots for "I sent it" are drawn on several tabs and in the brief */
    new MutationObserver(queueSent).observe(document.body, { childList: true, subtree: true });
    queueSent();
    setInterval(() => { if (!document.hidden) load(false); }, 60000);
    if (typeof dash.onData === 'function') dash.onData(() => { queue(); if (!state.loaded) load(false); });
  };
  /* A login that holds all the data: the marks are asked for as soon as the backend has let the device in, so that the
     page is worked out once, with them, and not a second time when they arrive (Dec 26, 2026). */
  document.addEventListener('cc-session', (e) => {
    const d = e.detail || {};
    if (!d.name || !d.auth || state.loaded || state.loading) return;
    ahead = { name: str(d.name), auth: str(d.auth) }; first = d.marks || null;
    load(true);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
