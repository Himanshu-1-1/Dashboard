/* What the page knows about meetings, from the build's one list of them (dataset `all_meetings`, integration/meetings.mjs;
   Hemang, Dec 29, 2026: "the dashboard uses a single point, like single type of data"). One row a meeting, with each app's own
   word beside the others: whose calendar it is on, what Zoho says, whether it was recorded, and which note tells about it.

   The one meeting rule (Hemang, Dec 24, 2026, after the same question had three answers, 26, 49 and 68, on three cards): a day
   counts when Zoho says Completed, an uncancelled team-calendar entry has passed, a call of five minutes or more was recorded,
   or the team said it took place; never a day that a mark, a no-show recording or a note rules out (marks.js). One
   Central-time day counts once. Every tab reads its answer from here and nothing else works a meeting out for itself.

   Pure functions over the rows. `window.CC_MEETINGS` in the page, `module.exports` for tests/meetings.test.mjs. */
(function (root) {
  'use strict';
  const A = root.CC_APPS || (typeof require === 'function' ? require('./apps.js') : null);
  const NONE = [];
  let memo = { rows: null, by: new Map() };
  /* everything any app says about one person, oldest first: Zoho id -> [{ t, m: the meeting, s: the app's word, on: counted }] */
  function byPerson(rows) {
    if (memo.rows === rows) return memo.by;
    const by = new Map();
    for (const m of rows || NONE) {
      for (const s of m.seen || NONE) {
        const t = Date.parse(s.at); if (!Number.isFinite(t)) continue;
        const put = (z, on) => { const k = String(z); if (!by.has(k)) by.set(k, []); by.get(k).push({ t, m, s, on }); };
        (s.z || NONE).forEach((z) => put(z, true));
        (s.also || NONE).forEach((z) => put(z, false));
      }
    }
    memo = { rows, by };
    return by;
  }
  /* The same sorted by what each app's word is worth: { log, cal, rec, notes }, each [{ t, m, s, on }].
     `hand`: count the calls imported by hand for the Founder Network too (everyone but the B2B partners). */
  function factsOf(rows, id, opt) {
    const out = { log: [], cal: [], rec: [], notes: [] }; const hand = Boolean(opt && opt.hand); const z = String(id);
    for (const x of byPerson(rows).get(z) || NONE) {
      const what = A.held(x.s);
      if (what === 'log') out.log.push(x); else if (what === 'calendar') out.cal.push(x);
      else if (what === 'recording') out.rec.push(!x.on && hand && (x.s.fn || NONE).includes(z) ? { t: x.t, m: x.m, s: x.s, on: true } : x);
      else out.notes.push(x);
    }
    return out;
  }
  /* The rule for one person. `o`: { now, day: a time's Central-time day, gone(day, { zoho, fireflies }): why a day does not count,
     said(day): the team marked that it took place }. Returns { held: Map day -> what saw it, list, next, off, log }, `log`
     being Zoho's own meetings with them: done, and open (past, and not marked Completed). */
  function meetingsOf(rows, id, o) {
    const f = factsOf(rows, id, o); const held = new Map(); const now = o.now;
    const mark = (x, src) => {
      const d = o.day(x.t);
      const h = held.get(d) || { day: d, t: x.t, zoho: false, outlook: false, fireflies: false, cals: new Set() };
      h.t = Math.min(h.t, x.t); h[src] = true;
      if (x.s.cals) x.s.cals.split(',').forEach((c) => c && h.cals.add(c));
      held.set(d, h);
    };
    const past = f.log.filter((x) => x.t <= now); const minute = (t) => Math.floor(t / 6e4);
    const done = new Map(past.filter((x) => x.s.done).map((x) => [minute(x.t), x])); const open = past.filter((x) => !x.s.done);
    done.forEach((x) => mark(x, 'zoho'));
    /* only Zoho holds it and nothing confirms it: it counts when the team said it took place */
    open.forEach((x) => { if (o.said && o.said(o.day(x.t))) mark(x, 'zoho'); });
    f.cal.forEach((x) => { if (x.on && !x.s.off && x.t <= now) mark(x, 'outlook'); });
    f.rec.forEach((x) => { if (x.on && x.t <= now) mark(x, 'fireflies'); });
    if (o.gone) held.forEach((h, d) => { if (o.gone(d, h)) held.delete(d); });
    /* booked: on a calendar or in Zoho, however many people are on it */
    const ahead = [...f.log.filter((x) => x.t > now), ...f.cal.filter((x) => !x.s.off && x.t > now)].map((x) => x.t);
    return { held, list: [...held.values()].sort((a, b) => a.t - b.t), next: ahead.length ? Math.min(...ahead) : null, off: f.cal.filter((x) => x.on && x.s.off && x.t <= now).length,
      log: { done: [...done.values()], open: open.filter((x) => !done.has(minute(x.t))), all: open } };
  }
  /* "zoho id|day" for every day whose only recordings with somebody say that they did not come; and for every day a
     note says a meeting with them was missed or moved */
  function rulesOut(rows, day) {
    const rec = new Map(); const missed = new Set();
    byPerson(rows).forEach((list, z) => list.forEach((x) => {
      const what = A.held(x.s); if (what && what !== 'recording') return;
      const k = z + '|' + day(x.t);
      if (!what) { if (x.s.missed) missed.add(k); return; }
      if (!x.s.call) return; /* only a recording whose transcript was read can say who was on it */
      const r = rec.get(k) || { n: 0, solo: 0 }; r.n += 1; if ((x.s.solo || NONE).includes(z)) r.solo += 1; rec.set(k, r);
    }));
    return { solo: new Set([...rec].filter(([, r]) => r.solo === r.n).map(([k]) => k)), missed };
  }
  const api = { byPerson, factsOf, meetingsOf, rulesOut, people: (rows) => [...byPerson(rows).keys()] };
  root.CC_MEETINGS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
