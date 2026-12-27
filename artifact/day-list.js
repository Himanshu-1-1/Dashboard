/* The day's list, at the top of My day (Hemang, Dec 27, 2026: "Go ahead and do all 7", of the review he had asked for
   "from a human perspective" and "from a psychology perspective").

   My day opened with everything at once: 82 people owed something, 556 to message, 263 records to fix. Nobody can finish
   that, so nobody starts it. This card picks about seven things one person can do today and leaves the rest folded
   under it. The picks stay the same all day on that device, so finishing one shortens the list instead of bringing
   the next one up, and there is an end to reach.

   What is picked (SET): first up to three replies, two of the person's own tasks, one thing we said we would do and one
   new message, so a day is never all of one kind; then whatever is left, in this order: replies, tasks, promises and
   steps, questions left open, older ones of those, messages. Newest first in each. One line per person.

   How it moves during the day (`listOf`): something that is no longer open on the lists counts as done, whoever did it
   and however (a message the bot read, "I sent it", "No answer needed", a tick). Someone who writes after the list was
   made is added at the top as new. "Not today" takes a line off until tomorrow. With everything done it offers five more.
   A new Central-time day makes a new list.

   What is kept on the device is the day and the keys of the picks (`cc-md-today-v1`): Zoho ids, the bot's ids and dates,
   never a name or a word of anyone's.

   Rules are pure (`CC_DAY_RULES`, tests/day-list.test.mjs). My day calls the drawing half (myday.js). Undo: drop the two
   files; My day then shows its lists without the card. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_DAY_RULES = api;
}(typeof window !== 'undefined' ? window : null, () => {
  const DAY = 864e5;
  const str = (v) => (v == null ? '' : String(v));
  const SET = {
    n: 7, more: 5, freshDays: 14,
    first: [['reply', 3], ['task', 2], ['step', 1], ['next', 1]],
    fill: ['reply', 'task', 'step', 'ask'],
    shown: ['reply', 'step', 'ask', 'task', 'next'],
  };
  /* a key goes into the browser's storage: ids and days only */
  const clean = (v) => str(v).replace(/[^A-Za-z0-9:_|.-]/g, '').slice(0, 120);
  const FLAG = { reply: 'reply', promise: 'step', said: 'step', ask: 'ask' };

  /* Every open thing this person could do today, one line per person, best first within each kind.
       owed    My day's rows for them (`dayOf`): replies, steps, promises    next    who to message next, by score
       flags   Possibly missed, one per flag ({ p, f, doer }, missed.js)     tasks   their own tasks for today, in order */
  function thingsOf({ owed, next, flags, tasks, now } = {}) {
    const all = []; const keys = new Map();
    const put = (kind, key, at, x) => {
      const had = keys.get(key); if (had) { had.refs.push(...(x.refs || [])); return; }
      const t = Number.isFinite(at) ? at : null;
      const one = Object.assign({ kind, key, at: t, old: t != null && Number.isFinite(now) && now - t > SET.freshDays * DAY, also: [], refs: [] }, x);
      keys.set(key, one); all.push(one);
    };
    (owed || []).forEach((r) => {
      const reply = r.kind === 'Reply owed';
      put(reply ? 'reply' : 'step', reply ? 'r:' + clean(r.zid) : clean(r.skip || 's:' + r.zid), r.since, { who: str(r.zid), row: r, urgent: Boolean(r.urgent), refs: (r.refs || []).map(clean) });
    });
    (flags || []).forEach(({ p, f, doer }) => {
      const kind = FLAG[f.kind]; if (!kind) return;
      const who = str(p.zid || p.key);
      put(kind, kind === 'reply' ? 'r:' + clean(who) : clean(f.key), f.t, { who, flag: f, p, doer: doer || '' });
    });
    (tasks || []).forEach((x) => put('task', 't:' + clean(x.key), null, { who: '', task: x }));
    (next || []).forEach((r) => put('next', 'n:' + clean(r.zid), null, { who: str(r.zid), row: r }));
    const order = { reply: 0, task: 1, step: 2, ask: 3, next: 4 };
    const at = new Map(all.map((x, i) => [x, i]));
    all.sort((a, b) => order[a.kind] - order[b.kind] || (a.kind === 'task' || a.kind === 'next' ? at.get(a) - at.get(b) : Number(Boolean(b.urgent)) - Number(Boolean(a.urgent)) || (b.at || 0) - (a.at || 0) || at.get(a) - at.get(b)));
    const lead = new Map(); const out = [];
    for (const x of all) {
      const had = x.who ? lead.get(x.who) : null;
      if (had) { had.also.push(x); continue; }
      if (x.who) lead.set(x.who, x);
      out.push(x);
    }
    return out;
  }

  /* `n` keys out of the things, leaving out what is there already */
  function pick(things, n, have) {
    const took = new Set(have || []); const out = [];
    const take = (kind, max, ok) => { let c = 0; for (const x of things) { if (c >= max || out.length >= n) return; if (x.kind !== kind || took.has(x.key) || !ok(x)) continue; took.add(x.key); out.push(x.key); c += 1; } };
    const young = (x) => !x.old; const any = () => true;
    SET.first.forEach(([kind, max]) => take(kind, max, young));
    SET.fill.forEach((kind) => take(kind, n, young));
    SET.fill.forEach((kind) => take(kind, n, any));
    take('next', n, any);
    return out;
  }

  /* The list as it stands now. `rec` is what the device kept: { d: the day, k: keys, out: put off, came: keys that came later,
     nt: the newest reply known }. `ready` once every list has loaded: until then nothing is picked, and nothing that is
     missing counts as done. Returns the rows to show, what to keep (`rec`, with `changed`), and how many are done. */
  function listOf({ things, rec, day, ready }) {
    const by = new Map(); const moved = new Set();
    (things || []).forEach((x) => { by.set(x.key, x); x.also.forEach((y) => by.set(y.key, y)); });
    (things || []).forEach((x) => [x, ...x.also].forEach((y) => (y.refs || []).forEach((k) => { if (!by.has(k)) moved.add(k); })));
    const replies = (things || []).filter((x) => x.kind === 'reply');
    const newest = replies.reduce((t, x) => Math.max(t, x.at || 0), 0);
    let r = rec && rec.d === day && Array.isArray(rec.k) ? rec : null; let changed = false;
    if (!r) {
      if (!ready) return { waiting: true, rows: [], open: 0, done: 0, total: 0, left: 0, rec: null, changed: false };
      r = { d: day, k: pick(things || [], SET.n), out: [], came: [], nt: newest }; changed = true;
    } else if (ready) {
      const have = new Set([...r.k, ...(r.out || [])]);
      const came = replies.filter((x) => (x.at || 0) > (r.nt || 0) && !have.has(x.key)).map((x) => x.key);
      if (came.length || newest > (r.nt || 0)) { r = Object.assign({}, r, { k: [...came, ...r.k], came: [...(r.came || []), ...came], nt: Math.max(newest, r.nt || 0) }); changed = true; }
    }
    const out = new Set(r.out || []); const came = new Set(r.came || []);
    const rows = r.k.filter((k) => !out.has(k) && !(moved.has(k) && !by.has(k))).map((key) => { const thing = by.get(key) || null; return { key, thing, state: thing ? 'open' : ready ? 'done' : 'wait', isNew: Boolean(thing) && came.has(key) }; });
    const place = (x) => (x.state === 'open' ? (x.isNew ? 0 : 1 + SET.shown.indexOf(x.thing.kind)) : x.state === 'wait' ? 8 : 9);
    const at = new Map(rows.map((x, i) => [x, i]));
    rows.sort((a, b) => place(a) - place(b) || at.get(a) - at.get(b));
    const n = (s) => rows.filter((x) => x.state === s).length;
    const used = new Set([...r.k, ...out]);
    return { waiting: false, rows, open: n('open'), done: n('done'), total: rows.length, left: (things || []).filter((x) => !used.has(x.key)).length, rec: r, changed };
  }
  const putOff = (rec, key) => Object.assign({}, rec, { out: [...new Set([...(rec.out || []), key])] });
  const addMore = (rec, things) => Object.assign({}, rec, { k: [...rec.k, ...pick(things, SET.more, [...rec.k, ...(rec.out || [])])] });

  /* What got done, for the line on top: this week, or last week on a Monday and a Tuesday, when this one has only begun.
       done    week_done: { week, by, wrote, back }, people and not messages (scripts/feed_derive.mjs)
       met     met_days: { id, days }        ownerOf(id)   the CRM owner's first name
       who     '' for the whole team */
  function weekOf({ done, met, ownerOf, who, day } = {}) {
    const shift = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const dow = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const mon = shift(day, -dow); const last = dow < 2; const from = last ? shift(mon, -7) : mon; const to = last ? shift(mon, -1) : day;
    const same = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
    const row = (done || []).find((r) => r && r.week === from && same(r.by, who)) || null;
    const people = (met || []).filter((r) => r && (r.days || []).some((d) => d >= from && d <= to) && (!who || same(ownerOf ? ownerOf(r.id) : '', who)));
    return { last, from, to, wrote: row ? Number(row.wrote) || 0 : 0, back: row ? Number(row.back) || 0 : 0, met: people.length };
  }

  const KIND = { reply: 'Reply', step: 'We owe a step', ask: 'A question of theirs is open', next: 'Message next' };
  /* The words of one line: what to do, what they wrote or what we said, and why it is here. */
  const wordsOf = (x, mine) => {
    const r = x.row; const f = x.flag; const by = x.doer || (r && r.owner) || '';
    const did = (verb) => (mine ? `You ${verb}` : `${by || 'We'} ${verb}`);
    if (r) {
      if (x.kind === 'reply') return { what: r.what || KIND.reply, said: str(r.said), note: str(r.about), none: !r.said && !r.about };
      if (x.kind === 'next') return { what: r.what || KIND.next, note: r.why || '' };
      return { what: r.kind === 'We promised' ? did('promised') : r.kind, step: r.what, note: r.kind === 'We promised' ? '' : r.why || '' };
    }
    /* a conversation note or a screenshot is where we read it, not where to answer */
    if (f.kind === 'reply') return { what: !f.ch || /^(?:conversation note|chat|chat screenshot|other)$/i.test(f.ch) ? 'Reply to their message' : `Reply on ${f.ch}`, said: str(f.said), note: str(f.about), none: !f.said && !f.about };
    if (f.kind === 'promise') return { what: did('promised'), step: f.step };
    if (f.kind === 'said') return { what: 'We said we would', step: f.step, said: str(f.said) };
    return { what: 'They asked', step: f.step, said: str(f.said) };
  };
  return { SET, thingsOf, pick, listOf, putOff, addMore, weekOf, wordsOf, clean };
}));

(() => {
  if (typeof document === 'undefined' || !window.dash || window.CC_DAYLIST) return;
  const R = window.CC_DAY_RULES;
  const KEY = 'cc-md-today-v1';
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const numF = (n) => (n < WORDS.length ? WORDS[n] : Number(n).toLocaleString('en-US'));
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  /* a second thing open with someone is a reminder, not a second row: cut at a word */
  const brief = (t) => { const s = str(t).replace(/\s+/g, ' ').trim().replace(/[.;,\s]+$/, ''); return s.length > 96 ? s.slice(0, 95).replace(/\s+\S*$/, '') + '…' : s; };

  /* what the device kept, by whose day it is; in a private window it lasts until the page is closed */
  let kept = null;
  const read = () => { if (!kept) { try { kept = JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch (err) { kept = {}; } } return kept; };
  const keep = (who, rec) => {
    const all = read(); all[who || '*'] = rec;
    Object.keys(all).forEach((k) => { if (!all[k] || all[k].d !== rec.d) delete all[k]; }); /* yesterday's lists go */
    try { window.localStorage.setItem(KEY, JSON.stringify(all)); } catch (err) { /* the day still works in this tab */ }
  };

  const called = new Map(); /* what a line was called while it was open, for the line that says it is done; never stored */
  const DONE = { r: 'answered', n: 'written to', t: 'done' };

  /* `cx`: { who, mine, day, now, things, ready, doneTasks, name(zid), nameNode(row), camps(row), draftBox(row, key), sinceF(t),
     open: Set of keys whose message is open, redraw(), other: 'tasks' note } */
  function draw(slot, cx) {
    const L = R.listOf({ things: cx.things, rec: read()[cx.who || '*'], day: cx.day, ready: cx.ready });
    if (L.changed) keep(cx.who, L.rec);
    const c = el('section', 'cc-card cc-md-card cc-dy'); c.id = 'md-day-card';
    const h = el('h2'); h.id = 'md-day-title'; c.setAttribute('aria-labelledby', h.id);
    const whose = cx.mine ? '' : cx.who === '-' ? ' for whoever is not assigned' : cx.who ? ` for ${cx.who}` : ' for the team';
    const head = el('div', 'cc-dy-head'); head.append(h); c.append(head);
    if (L.waiting) {
      h.textContent = `Today’s list${whose}`;
      const p = el('p', 'cc-md-sub', 'Putting it together: reading the last emails and chats, so nothing you have answered is on it.'); p.setAttribute('role', 'status');
      c.append(p, el('div', 'cc-dy-ghost')); slot.replaceChildren(c); return L;
    }
    const left = L.rows.filter((x) => x.state !== 'done').length;
    h.textContent = !L.total ? `Nothing to do${whose} today` : !left ? `All done${whose}` : L.done ? `${cap(numF(left))} left${whose} today` : `${cap(numF(left))} thing${left === 1 ? '' : 's'}${whose} today`;
    if (L.total) {
      const bar = el('span', 'cc-done-bar'); const i = el('i'); i.style.width = Math.round((100 * L.done) / L.total) + '%'; bar.append(i);
      bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `${L.done} of ${L.total} done`);
      head.append(bar, el('span', 'cc-dy-count', `${L.done} of ${L.total} done`));
    }
    const ul = el('ul', 'cc-dy-list'); let first = true;
    const nameFor = (x) => str((x.row && x.row.name) || (x.p && x.p.name) || (x.task && x.task.title));
    L.rows.forEach((line) => {
      const x = line.thing;
      if (line.state === 'wait') { ul.append(el('li', 'cc-dy-row cc-dy-wait', 'Checking whether this one is still open…')); return; }
      if (line.state === 'done') { ul.append(doneRow(line.key, cx)); return; }
      called.set(line.key, nameFor(x));
      const li = el('li', 'cc-dy-row' + (first ? ' cc-dy-now' : '')); li.dataset.key = line.key; first = false;
      ul.append(li); (x.task ? taskRow : personRow)(li, x, line, cx);
    });
    if (L.rows.length) c.append(ul);
    const foot = el('div', 'cc-dy-foot');
    if (L.left && L.rec) {
      const more = Math.min(R.SET.more, L.left);
      if (!left) foot.append(el('p', 'cc-dy-end', L.total ? 'That is the day’s list. The rest can wait, and it is all below.' : 'Nothing new came in.'));
      const b = btn('cc-go' + (left ? ' cc-soft' : ' cc-do'), `${left ? 'Add' : 'Show'} ${numF(more)} more`, () => { keep(cx.who, R.addMore(L.rec, cx.things)); cx.redraw(); }); foot.append(b);
    } else if (!left) {
      foot.append(el('p', 'cc-dy-end', cx.mine && !L.total ? 'Nothing here is waiting on you.' : 'Nothing else is open either.'));
      if (cx.everyone && !L.total) foot.append(btn('cc-go cc-do', 'See what is open for everyone', cx.everyone));
    }
    if (cx.other) foot.append(el('p', 'cc-md-sub', cx.other));
    if (foot.childNodes.length) c.append(foot);
    slot.replaceChildren(c);
    return L;
  }

  const notToday = (key, cx) => { const b = btn('cc-go cc-soft', 'Not today', () => { const rec = read()[cx.who || '*']; if (rec) { keep(cx.who, R.putOff(rec, key)); cx.redraw(); } }); b.title = 'Off this list until tomorrow, on this device. It stays open on the lists below.'; return b; };
  function personRow(li, x, line, cx) {
    const w = R.wordsOf(x, cx.mine); const r = x.row || { zid: x.p.zid, name: x.p.name, company: x.p.company, camp: x.p.camp, priority: x.p.priority, kind: x.kind === 'reply' ? 'Reply owed' : '' };
    const who = el('div', 'cc-dy-who'); const nm = el('span', 'cc-dy-name'); nm.append(cx.nameNode(r)); who.append(nm); if (r.company) who.append(el('small', null, r.company));
    const place = x.p && x.p.nz ? (x.p.lead ? 'A Lead, not a Contact' : 'Not in Zoho') : cx.camps(r); if (place) who.append(el('small', null, place));
    const what = el('div', 'cc-dy-what'); const top = el('p', 'cc-dy-top');
    if (line.isNew) top.append(el('span', 'cc-pill cc-dy-new', 'New'), ' ');
    top.append(el('b', null, w.what)); const since = x.kind === 'next' ? '' : cx.sinceF(x.at); if (since) top.append(el('span', 'cc-dy-when', since)); what.append(top);
    if (w.step) what.append(el('p', 'cc-dy-step', w.step));
    if (w.said) what.append(el('q', 'cc-dy-said', w.said));
    if (w.note) what.append(el('p', 'cc-dy-note', w.note));
    if (w.none) what.append(el('p', 'cc-dy-note', 'What they wrote is not on record here. Open the chat to read it.'));
    if (!cx.mine && !cx.who) { const d = x.doer || (r && r.owner); what.append(el('p', 'cc-dy-note', d ? `For ${d}` : 'Nobody is assigned')); }
    const also = [...((r && r.also) || []), ...x.also.map((y) => { const o = R.wordsOf(y, cx.mine); return o.step || o.what; })].filter(Boolean).map(brief);
    if (also.length) what.append(el('p', 'cc-dy-note', `Also open: ${also.slice(0, 2).join('; ')}${also.length > 2 ? `; and ${also.length - 2} more` : ''}`));
    const acts = el('div', 'cc-dy-acts'); const known = Boolean(r.zid);
    if (known) {
      const on = cx.open.has(line.key);
      const b = btn('cc-go cc-do', on ? 'Close the message' : x.kind === 'reply' ? 'Reply' : 'Message', () => { if (on) cx.open.delete(line.key); else cx.open.add(line.key); cx.redraw(line.key); }); b.setAttribute('aria-expanded', String(on)); acts.append(b);
      const s = el('span', 'cc-md-sent'); s.dataset.sentZid = r.zid; acts.append(s);
    }
    const skip = x.flag ? x.flag.key : r.skip; const M = window.CC_MARKS;
    if (skip && x.kind === 'reply' && !x.flag) { const n = el('span', 'cc-dy-na'); n.dataset.noreply = skip; acts.append(n); }
    else if (skip && M && M.can && M.can('missed_skip')) acts.append(btn('cc-go cc-soft', x.kind === 'reply' ? 'No answer needed' : 'Not needed', async (b) => {
      b.disabled = true;
      try { await M.set('missed_skip', skip); } catch (err) { b.disabled = false; b.after(el('span', 'cc-mk-err', ' ' + ((err && err.message) || 'That could not be saved.'))); }
    }));
    acts.append(notToday(line.key, cx));
    li.append(who, what, acts);
    if (known && cx.open.has(line.key)) { const d = el('div', 'cc-dy-draft'); d.append(cx.draftBox(x.row || r, line.key)); li.append(d); }
  }
  function taskRow(li, x, line, cx) {
    const O = window.CC_OPS; const t = x.task;
    const who = el('div', 'cc-dy-who'); who.append(el('b', 'cc-dy-kind', 'Your task'), el('small', null, t.label));
    const what = el('div', 'cc-dy-what'); const top = el('p', 'cc-dy-top'); const pill = O.prioPill(t, cx.day); if (pill) top.append(pill, ' ');
    top.append(el('b', null, t.title)); what.append(top); const meta = O.metaOf(t, cx.day); if (meta) what.append(el('p', 'cc-dy-note', meta));
    if (t.quote) what.append(el('q', 'cc-dy-said', t.quote));
    const acts = O.actsOf(t); acts.classList.add('cc-dy-acts'); const main = acts.querySelector('button, a'); if (main) { main.classList.remove('cc-chip'); main.classList.add('cc-go', 'cc-do'); }
    acts.append(notToday(line.key, cx)); li.append(who, what, acts);
  }
  /* settled: a quiet line, with who marked it and Undo where a teammate did it by hand */
  function doneRow(key, cx) {
    const li = el('li', 'cc-dy-row cc-dy-done'); li.dataset.key = key;
    const zid = (/(?:^|:)(\d{6,24})(?::|$)/.exec(key) || [])[1] || ''; const kind = key.slice(0, 2);
    const task = kind === 't:' ? (cx.doneTasks || []).find((t) => 't:' + R.clean(t.key) === key) : null;
    const name = (task && task.title) || (zid && cx.name(zid)) || called.get(key) || 'One thing';
    li.append(el('span', 'cc-dy-tick', '✓'), el('span', 'cc-dy-dname', name));
    const M = window.CC_MARKS; const S = window.CC_SENT;
    const shut = M && M.get ? M.get('missed_skip', kind === 'r:' ? `reply:z:${zid}:${cx.replyDay ? cx.replyDay(zid) : ''}` : key) : null;
    const sent = zid && S && (kind === 'r:' || kind === 'n:') ? S.of(zid)[0] : null;
    if (shut) li.append(el('span', 'cc-dy-dnote', `not needed${shut.by ? ', by ' + shut.by : ''}`), btn('cc-go cc-soft', 'Undo', async (b) => { b.disabled = true; try { await M.clear('missed_skip', shut.ref); } catch (err) { b.disabled = false; } }));
    else if (sent && sent.day >= cx.day) { const s = el('span', 'cc-md-sent'); s.dataset.sentZid = zid; li.append(s); }
    else if (task) { li.append(el('span', 'cc-dy-dnote', 'done')); if (task.doneHow === 'ticked') li.append(window.CC_OPS.actsOf(task)); }
    else li.append(el('span', 'cc-dy-dnote', DONE[key[0]] && key[1] === ':' ? DONE[key[0]] : 'done or no longer needed'));
    return li;
  }

  window.CC_DAYLIST = { draw };
})();
