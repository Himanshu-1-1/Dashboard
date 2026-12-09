/* Marks: decisions the team makes on the dashboard that Zoho has no field for, shared by everyone who opens it
   (Hemang, Dec 9, 2026, from that day's Sales Engine call; backend/marks.js keeps them). Public site only.

   A meeting that did not take place. A past entry on a team calendar counts as a meeting held unless every copy was
   cancelled, so a partner who never joined, or a call that was booked again while the old entry stayed, showed as
   met. `window.CC_MEET_VOID(contactId, day, src)` answers for one person on one Central-time day, and every place
   that counts meetings held asks it (mtg_people and mt3_meetings in b2b-today.js, the rebuilt days in p1move.js, the
   meetings cards in spoke.js):
     - the team marked that day "did not take place": it never counts, whatever saw it;
     - the team marked it "did take place": it counts;
     - otherwise, when nothing but a calendar saw it (no recording, not marked Completed in Zoho) and one of that
       person's conversation notes shows, on that day, that it was missed or moved (notes-engine.js `missedDays`),
       it does not count.
   It answers null (counts) or why not: { why: 'mark', by, at } or { why: 'notes' }.

   Left off the no-Account list. `window.CC_GAP_SKIP(contactId)` is true for a person the team dismissed from the
   "No Account" check on B2B Today (b2b_account_gaps), so the same people stop reading red every day. This file adds
   a Dismiss button to each row of that list and, under the section, who was dismissed, by whom, and Restore.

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

  const ident = async () => {
    const u = window.CC_USER;
    if (u && u.name && u.auth) return { user: u.name, auth: u.auth };
    if (window.CC_TEAM_AUTH) { try { const t = await window.CC_TEAM_AUTH; if (t && typeof t === 'string') return { user: 'Team', auth: t }; } catch (err) { /* no login yet */ } }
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
  const state = { loaded: false, can: false, at: 0, loading: null, sig: '' };
  const marks = new Map();
  const key = (kind, ref) => kind + '\n' + ref;
  const get = (kind, ref) => marks.get(key(kind, str(ref))) || null;
  const listOf = (kind) => [...marks.values()].filter((m) => m.kind === kind);
  const settle = (can) => {
    const sig = [...marks.keys()].sort().join('|');
    const changed = sig !== state.sig;
    const canChanged = can !== state.can;
    state.sig = sig; state.can = can;
    if (changed && typeof dash.recalc === 'function') dash.recalc();
    else if (canChanged) { queue(); document.dispatchEvent(new Event('cc-marks')); }
  };
  const load = (force) => {
    if (state.loading) return state.loading;
    if (!force && state.loaded && Date.now() - state.at < REFRESH_MS) return Promise.resolve();
    state.loading = ident().then((id) => {
      if (!id) { setTimeout(() => load(false), 1500); return null; }
      return call('GET', '/marks').then((j) => {
        marks.clear();
        (Array.isArray(j.marks) ? j.marks : []).forEach((m) => { if (m && m.kind && m.ref) marks.set(key(m.kind, m.ref), { kind: str(m.kind), ref: str(m.ref), by: str(m.by), at: str(m.at), note: m.note || null }); });
        state.loaded = true; state.at = Date.now();
        settle(Boolean(j.can_mark) && id.user !== 'Team');
      });
    }).catch(() => { state.at = Date.now(); /* the page works without the team's marks */ }).finally(() => { state.loading = null; });
    return state.loading;
  };
  const set = async (kind, ref, note) => {
    const j = await call('POST', '/marks', { kind, ref: str(ref), note: note || undefined });
    const other = kind === 'meeting_void' ? 'meeting_held' : kind === 'meeting_held' ? 'meeting_void' : null;
    if (other) marks.delete(key(other, str(ref)));
    if (j.mark) marks.set(key(kind, str(ref)), { kind, ref: str(ref), by: str(j.mark.by), at: str(j.mark.at), note: j.mark.note || null });
    settle(state.can);
  };
  const clear = async (kind, ref) => {
    await call('POST', '/marks/clear', { kind, ref: str(ref) });
    marks.delete(key(kind, str(ref)));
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
  window.CC_MEET_VOID = (id, day, src) => {
    const ref = str(id) + '|' + str(day);
    const v = get('meeting_void', ref);
    if (v) return { why: 'mark', by: v.by, at: v.at };
    if (get('meeting_held', ref)) return null;
    if (src && (src.zoho || src.fireflies)) return null;
    return missedDays().has(ref) ? { why: 'notes' } : null;
  };
  /* The words for why a day does not count, and the two buttons, for any list that shows meetings. */
  const voidText = (why) => (!why ? '' : why.why === 'mark' ? `marked did not take place by ${why.by}${dayF(why.at) ? ', ' + dayF(why.at) : ''}` : 'that day’s notes show it was missed or moved');
  const meetingButtons = (id, day, why) => {
    if (!state.can || !id || !day) return null;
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
    if (state.can && NA_LISTS.includes(list.getAttribute('aria-label') || '')) {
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
    const sig = gone.map((x) => x.m.ref + x.m.at).join('|') + '#' + state.can;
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
      if (state.can) li.append(' ', actBtn('Restore', 'Put this person back on the no-Account list.', () => clear('noacct_dismiss', m.ref)));
      ul.append(li);
    });
    fold.append(ul);
    sec.append(fold);
  };

  /* ---------- start ---------- */
  let queued = false;
  const scan = () => { queued = false; try { mountNa(); } catch (err) { /* the list still works without the buttons */ } };
  function queue() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(scan); } }
  window.CC_MARKS = { can: () => state.can, loaded: () => state.loaded, get, list: listOf, set, clear, reload: () => load(true), voidText, meetingButtons };
  const start = () => {
    /* On a remembered device the data can arrive before this file has loaded, and the meeting counts are then already
       worked out without the notes rule: work them out again, once, when that rule has something to say. */
    try { if (missedDays().size && typeof dash.recalc === 'function') dash.recalc(); } catch (err) { /* nothing to redo */ }
    load(false);
    const sec = document.getElementById('b2-na');
    if (sec) new MutationObserver(queue).observe(sec, { childList: true, subtree: true });
    setInterval(() => { if (!document.hidden) load(false); }, 60000);
    if (typeof dash.onData === 'function') dash.onData(() => { queue(); if (!state.loaded) load(false); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
