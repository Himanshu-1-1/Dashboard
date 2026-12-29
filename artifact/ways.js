/* Where we talk with a person, and how much there is on each platform (Hemang, Dec 30, 2026: "add one more column, and there
   we can see the source of communication, like in which platform we are recently communicated, and it should be the amount of
   communication done in that platform ... so we can figure it out where we have to reach out to them for each contacts").

   The build counts the messages, once for every Zoho Contact (scripts/talk_ways.mjs, the list `talk_ways`). This file adds the
   days we met or spoke (CC_MET) and what a teammate marked as sent since (CC_SENT), puts it in words, and draws the column and
   the filter, so any tab can have both. The Founder Network tab is the first (artifact/fn-today.js).

   The platform of the newest message leads and the others stand small beside it. A meeting is no place to write to, so it
   leads only for somebody we have written nothing to. "Text or other chat" is what came from a screenshot of a chat that does
   not name its app: most of those are phone texts, which no source of ours reads.

   A person here is { ways: [{ k, n, in, on, by, heard }], met: { n, last } | null }, the newest platform first. `in` is how
   many of the `n` are theirs, left out when nobody can say; `heard` is the day of their last one.

   `window.CC_WAYS` in the page, `module.exports` for tests/ways.test.mjs. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const SAY = { email: 'Email', chat: 'Text or other chat', met: 'Met or called', none: 'No contact yet' };
  const ORDER = ['linkedin', 'whatsapp', 'email', 'chat']; /* the filter's order; an app that is new to it follows them */
  /* the words of the I sent it button (marks.js) */
  const MARK = { linkedin: 'linkedin', email: 'email', whatsapp: 'whatsapp', text: 'text', call: 'met', 'in person': 'met' };
  const nameOf = (k) => SAY[k] || (root.CC_APPS && root.CC_APPS.say(k)) || k;
  const gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);

  /* ---------- one person ---------- */
  function combine(row, marks, met) {
    const by = new Map();
    /* a phone text and a chat whose app nobody named are one place: which of the two it was is seldom known */
    for (const w of (row && row.ways) || []) {
      const text = w.k === 'text'; const k = text ? 'chat' : w.k; const heard = w.by === 'them' ? w.on : str(w.heard); const had = by.get(k);
      if (!had) { by.set(k, { k, n: w.n, in: w.in, on: w.on, by: w.by, heard, text }); continue; }
      const last = w.on > had.on ? w : had;
      by.set(k, { k, n: had.n + w.n, in: had.in == null || w.in == null ? undefined : had.in + w.in, on: last.on, by: last.by, heard: later(had.heard, heard), text: had.text && text });
    }
    const days = new Set((met && met.days) || []);
    for (const m of (marks || []).slice().sort((a, b) => str(a.day).localeCompare(str(b.day)))) {
      const k0 = MARK[str(m.channel).toLowerCase()] || 'chat'; const day = str(m.day); if (!day) continue;
      if (k0 === 'met') { days.add(day); continue; }
      const text = k0 === 'text'; const k = text ? 'chat' : k0; const w = by.get(k);
      if (!w) by.set(k, { k, n: 1, in: 0, on: day, by: 'us', heard: '', text });
      /* newer than anything counted; a day after our own last one it is most likely that same message */
      else if (day > w.on && !(w.by === 'us' && gap(w.on, day) <= 1)) { w.n += 1; w.on = day; w.by = 'us'; w.text = w.text && text; }
    }
    const ways = [...by.values()].sort((a, b) => b.on.localeCompare(a.on) || b.n - a.n);
    return { ways, met: days.size ? { n: days.size, last: [...days].sort().pop() } : null };
  }

  /* ---------- the filter ---------- */
  /* `only`: nowhere else in writing. Having met them as well changes nothing about where to write. */
  function has(e, k, only) {
    if (!k) return true;
    if (k === 'none') return !e.ways.length && !e.met;
    if (k === 'met') return Boolean(e.met) && (!only || !e.ways.length);
    return e.ways.some((w) => w.k === k) && (!only || e.ways.length === 1);
  }
  const keysOf = (list) => { const more = new Set(); for (const e of list) for (const w of e.ways) if (!ORDER.includes(w.k)) more.add(w.k); return [...ORDER, ...[...more].sort(), 'met', 'none']; };
  function tally(list) { return keysOf(list).map((k) => ({ k, name: nameOf(k), n: list.filter((e) => has(e, k)).length, only: k === 'none' ? 0 : list.filter((e) => has(e, k, true)).length })); }
  /* the line under the filter: who is shown, and how many of them there is no other place for */
  const SHOWS = { linkedin: 'have written with on LinkedIn', whatsapp: 'have written with on WhatsApp', email: 'have written with by email', chat: 'have written with by text, or in a chat whose app the record does not name', met: 'have met or spoken with on a call', none: 'have no contact with on record' };
  const shows = (k) => SHOWS[k] || `have written with on ${nameOf(k)}`;

  /* ---------- in words ---------- */
  const count = (n) => Number(n || 0).toLocaleString('en-US');
  const many = (n, one, more) => `${count(n)} ${n === 1 ? one : more}`;
  const title = (w) => (w.text ? 'Text message' : nameOf(w.k));
  const amount = (w) => (w.k === 'email' ? many(w.n, 'email', 'emails') : many(w.n, 'message', 'messages'));
  /* days, by the page's one list of meetings; a list that only knows of recorded calls says calls (`calls`) */
  const span = (met) => (met.calls ? many(met.n, 'recorded call', 'recorded calls') : `on ${many(met.n, 'day', 'days')}`);
  const metOn = (met) => (!met ? '' : met.calls ? span(met) : `met or called ${span(met)}`);
  const quiet = (w) => (w.in === 0 ? 'None from them' : '');
  const dayF = (d) => { const x = new Date(d + 'T12:00:00Z'); if (Number.isNaN(x.getTime())) return str(d); const now = String(new Date().getFullYear()); return x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(d.slice(0, 4) === now ? {} : { year: 'numeric' }) }); };
  /* what stands beside the platform that leads */
  function rest(e) {
    const more = e.ways.slice(1).map((w) => `${title(w)} ${count(w.n)}`); const met = metOn(e.met);
    if (!e.ways.length) return '';
    if (more.length) return `Also ${more.concat(met || []).join(', ')}`;
    return met ? met[0].toUpperCase() + met.slice(1) : '';
  }
  const last = (w) => `last ${dayF(w.on)}${w.by === 'them' ? ', from them' : w.by === 'us' ? ', from us' : ''}`;
  /* the whole of it in one line, for a row that has no columns */
  function words(e) {
    const w = e.ways[0];
    if (!w) return e.met ? `Nothing written on record; ${metOn(e.met)}${e.met.last ? `, last ${dayF(e.met.last)}` : ''}` : 'No contact on record';
    return `${title(w)}: ${amount(w)}${w.in ? `, ${count(w.in)} from them` : w.in === 0 ? ', none from them' : ''}; ${last(w)}.${rest(e) ? ` ${rest(e)}.` : ''}`;
  }
  /* every platform on a line of its own, for the pointer */
  function tip(e) {
    const lines = e.ways.map((w) => `${title(w)}: ${amount(w)}${w.in == null ? '' : w.in ? `, ${count(w.in)} from them` : ', none from them'}; ${last(w)}${w.by === 'us' && w.heard ? `, theirs ${dayF(w.heard)}` : ''}`);
    if (e.ways.some((w) => w.k === 'chat' && !w.text)) lines.push('Text or other chat: from screenshots of a chat that do not name the app. Most look like phone texts.');
    if (e.met) lines.push(`Met or called ${span(e.met)}${e.met.last ? `; last ${dayF(e.met.last)}` : ''}`);
    return lines.join('\n') || 'No message, call or meeting with them is on record.';
  }
  /* the platform and its count, for a line in a list: "WhatsApp 34" */
  const short = (e) => { const w = e.ways[0]; return w ? `${title(w)} ${count(w.n)}` : e.met ? `${nameOf('met')}, ${e.met.calls ? span(e.met) : many(e.met.n, 'day', 'days')}` : nameOf('none'); };

  const rules = { combine, has, tally, keysOf, words, rest, tip, short, amount, title, shows, nameOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = rules; return; }

  /* ---------- in the page ---------- */
  const doc = root.document;
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const rowsOf = (id) => { const x = root.dash && root.dash.data(id); return x && x.status === 'ok' && Array.isArray(x.data) ? x.data : null; };
  let memo = { key: [], rows: new Map(), got: new Map() };
  const fresh = () => {
    const rows = rowsOf('talk_ways'); const key = [rows, rowsOf('met_days'), root.CC_SENT ? root.CC_SENT.rev() : 0];
    if (key.some((x, i) => x !== memo.key[i])) memo = { key, rows: new Map((rows || []).map((r) => [str(r.id), r])), got: new Map() };
    return memo;
  };
  const NONE = Object.freeze({ ways: Object.freeze([]), met: null });
  /* `p` is a contact's id, or { zid, ways, met } for somebody whose messages and calls a list counted itself (they may not be in
     Zoho) */
  function of(p) {
    const own = p && typeof p === 'object' ? p : null; const zid = str(own ? own.zid : p); const m = fresh();
    const said = own && (own.ways || own.met) ? { ...combine(own), met: own.met || null } : NONE;
    if (!zid) return said;
    if (!m.got.has(zid)) m.got.set(zid, combine(m.rows.get(zid), root.CC_SENT ? root.CC_SENT.of(zid) : [], typeof root.CC_MET === 'function' ? root.CC_MET(zid) : null));
    const e = m.got.get(zid);
    return said === NONE || e.ways.length ? e : { ways: said.ways, met: e.met || said.met };
  }
  const known = (p) => Boolean(p && (typeof p !== 'object' || p.zid || p.ways || p.met));
  /* the platform, how much of it, and what else there is */
  function parts(p) {
    const e = of(p); const w = e.ways[0]; const out = [];
    if (!w && !e.met) return [el('span', 'cc-way-none', nameOf('none'))];
    const top = el('span', 'cc-way-top'); top.append(el('b', 'cc-way-app', w ? title(w) : nameOf('met')), el('span', 'cc-way-n', w ? amount(w) : span(e.met))); out.push(top);
    const under = w ? quiet(w) : 'Nothing written on record'; if (under) out.push(el('small', 'cc-way-more', under));
    if (rest(e)) out.push(el('small', 'cc-way-more', rest(e)));
    return out;
  }
  function cell(p) {
    const td = el('td', 'cc-way'); if (!known(p)) { td.textContent = '—'; return td; }
    const e = of(p); td.append(...parts(p)); td.title = tip(e); td.dataset.sort = e.ways[0] ? String(e.ways[0].n) : ''; /* the column sorts by the amount */
    return td;
  }
  /* the same beside a row that has no columns */
  function block(p) { const n = el('div', 'cc-way cc-way-block'); if (!known(p)) return n; n.append(el('span', 'cc-way-label', 'Where we talk: '), ...parts(p)); n.title = tip(of(p)); return n; }
  function note(p) { const n = el('span', 'cc-way-note'); if (!known(p)) return n; const e = of(p); n.textContent = short(e); n.title = tip(e); if (!e.ways.length && !e.met) n.classList.add('is-none'); return n; }

  /* The filter. `people` is everyone it chooses from, `now` and `only` what is chosen, `take(key, only)` does the choosing. */
  function bar({ id, people, now, only, take }) {
    const box = el('div', 'cc-way-filter'); box.id = id; const list = people.map((p) => of(p)); const T = tally(list);
    const row = el('div', 'cc-way-bar'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Where we talk'); row.append(el('span', 'cc-way-lbl', 'Where we talk'));
    const pick = (k, o) => { take(k, o); const on = doc.querySelector(`#${id} [aria-pressed="true"]`); if (on) on.focus({ preventScroll: true }); };
    const chip = (k, name, n) => { const b = btn('cc-chip', `${name} (${count(n)})`, () => pick(now === k ? '' : k, false)); b.dataset.way = k || 'any'; b.setAttribute('aria-pressed', String(now === k)); return b; };
    row.append(chip('', 'Any', list.length), ...T.filter((t) => t.n || t.k === now).map((t) => chip(t.k, t.name, t.n))); box.append(row);
    const t = now ? T.find((x) => x.k === now) || { n: 0, only: 0 } : null;
    if (t) {
      const p = el('p', 'cc-way-says'); const one = t.only === 1; const wrote = now !== 'none' && now !== 'met';
      p.append(`Only people we ${shows(now)}${only ? (wrote ? ' and nowhere else' : ', and have written nothing to') : ''}: ${count(only ? t.only : t.n)} of ${count(list.length)}. `);
      if (!only && t.only && t.only < t.n) p.append(wrote ? `For ${count(t.only)} of them it is the only place we have written. ` : `${count(t.only)} of them ${one ? 'has' : 'have'} nothing in writing. `, btn('cc-go cc-soft', one ? 'Show only that one' : `Show only those ${count(t.only)}`, () => pick(now, true)), ' ');
      if (only) p.append(btn('cc-go cc-soft', `Show all ${count(t.n)}`, () => pick(now, false)), ' ');
      p.append(btn('cc-go cc-soft', 'Show everyone', () => pick('', false))); box.append(p);
    }
    return box;
  }
  /* for a spreadsheet: the platform of the newest message, then a number for each */
  const CSV = ['Where we talk', 'LinkedIn messages', 'WhatsApp messages', 'Emails', 'Text or other chat', 'Days met or called'];
  const csv = (p) => { const e = of(p); const n = (k) => (e.ways.find((w) => w.k === k) || { n: 0 }).n; return [e.ways[0] ? title(e.ways[0]) : '', n('linkedin'), n('whatsapp'), n('email'), n('chat'), e.met ? e.met.n : 0]; };

  root.CC_WAYS = { ready: () => Boolean((rowsOf('talk_ways') || []).length), of, has: (p, k, only) => has(of(p), k, only), cell, block, note, words: (p) => words(of(p)), bar, CSV, csv, HEAD: 'Where we talk' };
})(typeof window !== 'undefined' ? window : globalThis);
