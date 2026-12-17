/* Follow-up ranking (Hemang, Dec 8, 2026, after the Sushil & TT call): one order for who to message next, shared by
   B2B Today's follow-up list and Founder Network Today's queue. Pure functions over plain rows the views assemble; no
   network, no writes. `window.CC_FOLLOW` in the page, `module.exports` for tests/follow-rank.test.mjs.

   Three things decide the order, the ones Hemang named:
   - when we last reached out (and whose move it is): a reply they are owed comes first; otherwise the longer since our
     last message, the higher, reaching full weight at `cadenceDays` (Sushil's "every 20 days, out of sight out of mind");
   - how they reacted: Claude's read of their own words in the daily job (fn_drafts `mood`), else the reviewed LinkedIn
     status; someone unhappy or who declined is held, never chased;
   - how likely they are to bring business, referral or direct: the proxies Hemang accepted (LinkedIn grade, a title that
     runs a firm or sells, partner type, introductions made, deals referred, client deals on their company, meetings
     held, a signed agreement), halved outside the ICP countries.
   A 1-day pause applies (Hemang: "1 day pause then message is the general rule"; Mack on the call: no pause reads as
   desperation): anyone our side wrote to in the last `pauseHours` with nothing back rests until it passes. */
(function (root) {
  'use strict';
  const SET = {
    pauseHours: 24,
    replyDays: 30,
    cadenceDays: 20,
    weights: { reach: 0.30, reaction: 0.25, business: 0.45 },
    icp: ['united states', 'canada', 'united kingdom', 'australia', 'united arab emirates'],
    /* a WhatsApp message from us clears these queue items; a signature chase, a deal or a Zoho fix needs more than a message */
    waClears: ['Reply', 'Follow-up', 'Meeting ask', 'First introduction'],
  };
  const str = (v) => (v == null ? '' : String(v));
  const H = 36e5;
  const D = 864e5;
  /* a WhatsApp time from a phone export carries only the day: read it at midday UTC */
  const ms = (v) => {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    const s = str(v);
    return Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + 'T12:00:00Z' : s);
  };
  const newest = (...xs) => { const v = xs.map(ms).filter(Number.isFinite); return v.length ? Math.max(...v) : NaN; };

  const agoF = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago');
  /* The day they asked us to wait for, when it has not come and they have not written since it was read. The day
     starts at 6:00 UTC, midnight Central in winter, so it never opens late in the evening before. */
  function waitOf(p, now) {
    const day = str(p && p.waitUntil);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const until = Date.parse(day + 'T06:00:00Z');
    if (!Number.isFinite(until) || until <= now) return null;
    const read = ms(p.waitAt); const theirs = ms(p.lastTheirs);
    if (Number.isFinite(read) && Number.isFinite(theirs) && theirs > read) return null;
    const words = 'on ' + new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    return { until, day, words };
  }
  /* ---------- when we last reached out ---------- */
  function reachOf(p, now) {
    const ours = ms(p.lastOurs); const theirs = ms(p.lastTheirs);
    const ownedReply = Number.isFinite(theirs) && (!Number.isFinite(ours) || theirs > ours) && (now - theirs) / D <= SET.replyDays;
    const last = newest(p.lastOurs, p.lastTheirs, p.lastMeeting, p.lastAck);
    const daysSince = Number.isFinite(last) ? Math.max(0, Math.floor((now - last) / D)) : null;
    const sinceOurs = Number.isFinite(ours) ? (now - ours) / D : null;
    const resting = !ownedReply && Number.isFinite(ours) && (!Number.isFinite(theirs) || theirs < ours) && now - ours < SET.pauseHours * H;
    /* A day they named themselves ("back on the 6th"), read with their own words by the daily drafts job and held to
       the record there (fn_drafts `sit.wait_until`): the row rests until that day and their message is not a reply
       owed, unless they have written since the draft was made. */
    const wait = waitOf(p, now);
    if (wait) return { v: 0, owed: false, resting: true, wait: true, daysSince, until: wait.until, why: `They asked us to come back ${wait.words}` };
    if (ownedReply) return { v: 1, owed: true, resting: false, daysSince, until: null, why: `They wrote ${agoF(Math.floor((now - theirs) / D))}, we have not answered` };
    if (resting) return { v: 0, owed: false, resting: true, daysSince, until: ours + SET.pauseHours * H, why: 'We wrote in the last day; give it a day' };
    const v = sinceOurs == null ? 1 : Math.min(1, sinceOurs / SET.cadenceDays);
    return { v, owed: false, resting: false, daysSince, until: null,
      why: sinceOurs == null ? 'We have never written to them' : `Our last message was ${Math.floor(sinceOurs)} days ago` };
  }

  /* ---------- how they reacted ---------- */
  const MOOD = { happy: [1, 'Happy'], neutral: [0.55, 'Neutral'], unhappy: [0, 'Unhappy'], none: [0.35, 'No reply on record'] };
  const LI = { said_yes: [0.9, 'Said yes (LinkedIn)'], talking: [0.85, 'Talking (LinkedIn)'], they_wrote: [0.75, 'Wrote to us (LinkedIn)'],
    pleasantries: [0.55, 'Pleasantries (LinkedIn)'], pitching: [0.3, 'Pitching us (LinkedIn)'], no_reply: [0.3, 'No reply (LinkedIn)'], declined: [0, 'Declined (LinkedIn)'] };
  function reactionOf(p) {
    /* "none" means Claude found nothing they wrote in the history it read (812 of 975 on the first run, Dec 8, 2026), which
       is no reading at all: the reviewed LinkedIn status, when there is one, says more. */
    const m = p.mood && p.mood !== 'none' && MOOD[p.mood];
    if (m) return { key: p.mood, v: m[0], label: m[1], quote: str(p.moodQuote), date: str(p.moodDate), src: 'Claude, from their own messages', hold: p.mood === 'unhappy' };
    const l = p.liStatus && LI[p.liStatus];
    if (l) return { key: p.liStatus === 'declined' ? 'unhappy' : l[0] >= 0.75 ? 'happy' : 'neutral', v: l[0], label: l[1], quote: '', date: '', src: 'LinkedIn review', hold: p.liStatus === 'declined' };
    if (p.mood === 'none') return { key: 'none', v: MOOD.none[0], label: 'No reply on record', quote: '', date: '', src: 'Claude found no message from them', hold: false };
    return { key: 'unread', v: 0.4, label: 'Not read yet', quote: '', date: '', src: '', hold: false };
  }

  /* ---------- how likely they are to bring business ---------- */
  const RUNS = /\b(owner|founder|co-?founder|ceo|chief executive|president|managing (partner|director)|principal)\b/i;
  const SELLS = /\b(sales|business development|biz ?dev|revenue|partnerships?|channel|account (executive|manager)|alliances?|go[- ]to[- ]market|growth)\b/i;
  const PARTNER_KIND = /consult|msp|managed|staffing|recruit|agency|reseller|integrator|advis|coach|connector|banker|accountant|\bcpa\b|attorney|lawyer|broker|fractional|implement/i;
  function businessOf(b) {
    const x = b || {}; let v = 0; const reasons = [];
    const fit = str(x.fit).toUpperCase();
    if (fit === 'X') return { v: 0, band: 'Low', reasons: ['Graded not a prospect on LinkedIn'] };
    if (fit === 'A') { v += 0.30; reasons.push('LinkedIn grade A'); } else if (fit === 'B') { v += 0.18; reasons.push('LinkedIn grade B'); } else if (fit === 'C') { v += 0.05; reasons.push('LinkedIn grade C'); }
    const runs = RUNS.test(str(x.title)); const sells = SELLS.test(str(x.title));
    if (runs && sells) { v += 0.25; reasons.push('Runs a firm and sells'); } else if (sells) { v += 0.15; reasons.push('Sells for a living'); } else if (runs) { v += 0.15; reasons.push('Runs their firm'); }
    if (x.kind && PARTNER_KIND.test(str(x.kind))) { v += 0.10; reasons.push(str(x.kind)); }
    if (x.intros > 0) { v += 0.15; reasons.push(`Introduced ${x.intros}`); }
    if (x.referred > 0) { v += 0.20; reasons.push(`Referred ${x.referred} deal${x.referred === 1 ? '' : 's'}`); }
    if (x.clientDeals > 0) { v += 0.15; reasons.push('Client deal on their company'); }
    if (x.meetings >= 2) { v += 0.10; reasons.push(`Met ${x.meetings} times`); }
    if (x.signed) { v += 0.10; reasons.push('Referral agreement signed'); }
    v = Math.min(1, v);
    const c = str(x.country).trim().toLowerCase();
    if (c && !SET.icp.includes(c)) { v *= 0.5; reasons.push(`Outside the ICP (${x.country})`); }
    return { v, band: v >= 0.5 ? 'High' : v >= 0.25 ? 'Medium' : 'Low', reasons };
  }

  /* ---------- one person ---------- */
  const BANDS = ['Reply owed', 'Ready', 'Booked', 'Resting', 'Hold'];
  function scoreOne(p, now) {
    const reach = reachOf(p, now); const reaction = reactionOf(p); const business = businessOf(p.biz);
    const W = SET.weights;
    const score = Math.round(100 * (W.reach * reach.v + W.reaction * reaction.v + W.business * business.v));
    const booked = Number.isFinite(ms(p.nextMeeting)) && ms(p.nextMeeting) > now;
    const band = reaction.hold ? 'Hold' : reach.owed ? 'Reply owed' : booked ? 'Booked' : reach.resting ? 'Resting' : 'Ready';
    return Object.assign({}, p, { reach, reaction, business, score, band });
  }
  function rank(people, now) {
    const t = Number.isFinite(now) ? now : Date.now();
    return people.map((p) => scoreOne(p, t)).sort((a, b) => BANDS.indexOf(a.band) - BANDS.indexOf(b.band) || b.score - a.score
      || (b.reach.daysSince == null ? 1e9 : b.reach.daysSince) - (a.reach.daysSince == null ? 1e9 : a.reach.daysSince) || str(a.name).localeCompare(str(b.name)));
  }

  /* ---------- WhatsApp ---------- */
  /* Our side's WhatsApp messages per contact from wa_threads (the bot's WhatsApp notes in Zoho, parsed by fetch_zoho.py).
     An internal team group filed on an outside contact never counts. */
  /* A closing message asks nothing back: thanks, wishes, ok, a thumbs-up, a file or photo with no words (Dec 8, 2026: on
     the live notes most WhatsApp threads where they wrote last end on "Thank you" after Mack's Thanksgiving note). It is
     contact, never a reply owed. Anything with a question mark is never a closer. */
  const ACK_RE = /^(thanks?|thank you|thx|ty|ok(ay)?|sure|got it|great|noted|done|perfect|cool|sounds good|will do|welcome|you're welcome|same|wish(ing)?|happy |congrat|appreciate|much appreciated|awesome|nice|yes sure|alright|haha|lol)/i;
  function isAck(text) {
    const t = str(text).replace(/\[(media|document|image|video|sticker|audio)[^\]]*\]/gi, '').trim();
    if (!t) return true;
    if (/\?/.test(t)) return false;
    if (!/[\p{L}\p{N}]/u.test(t)) return true;
    const words = t.split(/\s+/).length;
    return ACK_RE.test(t) && words <= 40;
  }

  function waIndex(threads) {
    const out = new Map(); const theirs = new Map();
    for (const t of threads || []) {
      if (!t || t.internal) continue;
      const z = str(t.zid);
      for (const m of t.msgs || []) {
        const at = ms(m.at); if (!Number.isFinite(at)) continue;
        const map = m.side === 'ours' ? out : m.side === 'theirs' ? theirs : null; if (!map) continue;
        if (!map.has(z)) map.set(z, []);
        map.get(z).push({ at, raw: m.at, exact: m.exact != null ? Boolean(m.exact) : /T/.test(str(m.at)), by: str(m.by), text: str(m.t), ack: m.side === 'theirs' && isAck(m.t), chat: str(t.chat), group: Boolean(t.group) });
      }
    }
    for (const m of [out, theirs]) for (const v of m.values()) v.sort((a, b) => b.at - a.at);
    return { ours: out, theirs };
  }
  /* A queue item is done once our side has written to them on WhatsApp after it was raised: after their message for a
     reply, after the task was created for a task, else within the pause window. */
  function waClear(item, idx, now) {
    if (!item || !idx || !SET.waClears.includes(item.type)) return null;
    const list = idx.ours.get(str(item.id)); if (!list || !list.length) return null;
    let ref = NaN;
    if (item.in_at) ref = ms(item.in_at);
    else if (item.task_created) ref = Date.parse(str(item.task_created) + 'T00:00:00-06:00');
    if (!Number.isFinite(ref)) ref = now - SET.pauseHours * H;
    const hit = list.find((m) => (m.exact ? m.at > ref : str(m.raw) >= new Date(ref).toISOString().slice(0, 10)));
    return hit ? { at: hit.at, day: str(hit.raw).slice(0, 10), exact: hit.exact, by: hit.by, chat: hit.group ? hit.chat : '' } : null;
  }

  /* The same for a message a teammate marked as sent on a channel the dashboard does not read (marks.js, kind `sent`):
     `list` is that person's marks, each { t, day, exact, by, channel }. A mark made the day it names carries its own
     time; one made for an earlier day compares by day, like a phone-time WhatsApp message. */
  function sentClear(item, list, now) {
    if (!item || !list || !list.length || !SET.waClears.includes(item.type)) return null;
    let ref = NaN;
    if (item.in_at) ref = ms(item.in_at);
    else if (item.task_created) ref = Date.parse(str(item.task_created) + 'T00:00:00-06:00');
    if (!Number.isFinite(ref)) ref = now - SET.pauseHours * H;
    const refDay = new Date(ref).toISOString().slice(0, 10);
    const hit = list.find((m) => (m.exact ? m.t > ref : str(m.day) >= refDay));
    return hit ? { at: hit.t, day: str(hit.day), exact: Boolean(hit.exact), by: str(hit.by), chat: '', via: str(hit.channel || 'Other') + ', marked sent' } : null;
  }

  const api = { SET, isAck, ms, reachOf, reactionOf, businessOf, scoreOne, rank, BANDS, waIndex, waClear, sentClear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CC_FOLLOW = api;
  /* wa_threads arrives in Zoho's answer shape from fetch_zoho.py ({status, data: {data: [...]}}); rows are already flat. */
  if (root && root.dash && typeof root.dash.loader === 'function') {
    root.dash.loader('wa_threads', {
      description: 'The Chief of Staff bot’s WhatsApp notes in Zoho, one row per thread per person (scripts/fetch_zoho.py parse_wa_threads).',
      fn: ({ answer }) => {
        if (Array.isArray(answer)) return answer;
        const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
        if (a.status === 'error') throw new Error(a.message || 'WhatsApp threads did not load');
        const body = a.data && !Array.isArray(a.data) ? a.data : a;
        return Array.isArray(body.data) ? body.data : [];
      },
    });
  }
}(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null)));
