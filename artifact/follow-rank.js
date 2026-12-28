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
   desperation): anyone our side wrote to in the last `pauseHours` with nothing back rests until it passes.

   Whether a reply is owed is one decision, made here once (`waitingOn`, Hemang, Dec 23, 2026: "This list never got
   updated", of Today's queue). The queue went by the date of the last email alone, the order below by dates on every
   channel, and neither read what was said, so an accepted invitation, a "Likewise" and a question all read as a message
   waiting on us, and one answered on another channel went on waiting. Today's queue, this order and My day now take the
   same answer. */
(function (root) {
  'use strict';
  const SET = {
    pauseHours: 24,
    replyDays: 30,
    /* a LinkedIn message the review of the export says needs an answer stays that long */
    askedDays: 120,
    /* "I will be back in the new year": left alone that long, then ready again */
    laterDays: 7,
    /* the same message reaches the page from several sources, each with its own clock */
    sameHours: 36,
    cadenceDays: 20,
    /* a partnership deal with a message either way this recently is alive: Zoho is what needs updating */
    dealDays: 14,
    weights: { reach: 0.30, reaction: 0.25, business: 0.45 },
    icp: ['united states', 'canada', 'united kingdom', 'australia', 'united arab emirates'],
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
  /* A promise for a day of its own ("resume on Monday, January 4") is on the lists from the day before that day, not from
     the day it was made. Only the day the bot holds for it counts: one named in the words may be the meeting's. */
  const notYet = (due, now) => { const t = due ? ms(due) : NaN; return Number.isFinite(t) && ctDay(t) > ctDay(now + D); };
  /* a line of somebody's words for a list: cut at a word, and said to be cut */
  const lineOf = (t, n) => { const x = str(t).replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1).replace(/[\s,;:.]*(?:\s\S*)?$/, '') + '…' : x; };
  const newest = (...xs) => { const v = xs.map(ms).filter(Number.isFinite); return v.length ? Math.max(...v) : NaN; };

  const agoF = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago');
  /* by the calendar, Central time: a message from last evening came yesterday, not "today" */
  const daysAgo = (e, now) => Math.max(0, Math.round((Date.parse(ctDay(now) + 'T12:00:00Z') - Date.parse(dayOf(e) + 'T12:00:00Z')) / D));
  /* The day they asked us to wait for, when it has not come and they have not written since it was read. The day
     starts at 6:00 UTC, midnight Central in winter, so it never opens late in the evening before. */
  function waitOf(p, now) {
    const day = str(p && p.waitUntil);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const until = Date.parse(day + 'T06:00:00Z');
    if (!Number.isFinite(until) || until <= now) return null;
    /* a courtesy since then does not end the wait; a message that asks something does */
    const read = ms(p.waitAt); const theirs = p.reply ? (p.reply.msg ? p.reply.msg.t : NaN) : ms(p.lastTheirs);
    if (Number.isFinite(read) && Number.isFinite(theirs) && theirs > read) return null;
    const words = 'on ' + new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
    return { until, day, words };
  }
  /* ---------- does a message of theirs still wait on us ----------
     Each message is { t, day, before, ch, by, label, text, v, need, note }:
       t        when. `day` too where a source gives the day and no hour (a conversation note, an export's row): the message
                then stands anywhere in that Central-time day, ours after theirs, unless `before` says they answered it the
                same day. `after`: a note shows ours came after theirs that day; `mark`: a teammate marked it sent
       text     the words, where a source holds them; `v` how the build read all of them (feed_derive.mjs): 'yes', 'no', 'later'
       need     what the review of a LinkedIn conversation says of its last message: an answer is wanted, or none is, and
                then nothing before it in that conversation is owed either (`upto`: how far the review reaches)
     waitingOn({ theirs, ours, settled, booked }, now):
       theirs   every message of theirs on record        ours     every message of ours
       settled  { t, day } moments we met or spoke       booked   { next, invited }: a meeting ahead, and when it was arranged
       closed   { day, t, by } a teammate said a message of that day needs no answer (closedIndex, below)
     Returns { state: 'owed' | 'later' | 'none', msg, why }: `msg` is their newest message that asks for something. */
  const dayStart = (d) => Date.parse(str(d) + 'T06:00:00Z'); /* midnight Central in winter */
  const startOf = (e) => (e.day ? dayStart(e.day) : e.t);
  const endOf = (e) => (e.day ? dayStart(e.day) + (e.before ? -1 : D - 1) : e.t);
  function verdictOf(e) {
    if (e.need === true) return 'yes';
    if (e.need === false) return 'no';
    if (e.v) return e.v;
    if (!str(e.text).trim()) return '';
    return saysLater(e.text) ? 'later' : isAck(e.text) ? 'no' : 'yes';
  }
  /* a source's day is Central time, or the plain date of an export, which is UTC */
  const onDay = (t, day) => ctDay(t) === day || new Date(t).toISOString().slice(0, 10) === day;
  /* How far a review of a LinkedIn conversation reaches: the message it read last, give or take the clocks, and never past
     the export it was read from. */
  const reviewedTo = (last, asOf) => { const a = ms(/^\d{4}-\d\d-\d\d$/.test(str(asOf)) ? str(asOf) + 'T23:59:59Z' : asOf); return Math.min(ms(last) + SET.sameHours * H, Number.isFinite(a) ? a : Infinity); };
  const sameCh = (a, b) => a.ch === b.ch || a.ch === 'Chat' || b.ch === 'Chat';
  const bare = (t) => str(t).toLowerCase().replace(/\[(?:link|email|number)\]|https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const sameWords = (a, b) => { const x = bare(a); const y = bare(b); return x.length >= 40 && y.length >= 40 ? x.slice(0, 40) === y.slice(0, 40) : x.length >= 8 && x === y; };
  function waitingOn(x, now) {
    const near = SET.sameHours * H;
    const all = (x.theirs || []).filter((e) => e && Number.isFinite(e.t)).map((e) => ({ e, v: verdictOf(e) }));
    const cleared = new Map();
    for (const r of all) if (r.e.need === false && r.e.upto) cleared.set(r.e.ch, Math.max(cleared.get(r.e.ch) || 0, r.e.upto));
    for (const r of all) if (r.e.need == null && r.e.t <= (cleared.get(r.e.ch) || 0)) r.v = 'no';
    /* the same words from a source with a clock: one message, read from there, whatever the other copy reads as */
    const clocked = all.filter((r) => !r.e.day && str(r.e.text).trim());
    for (const r of all) if (r.e.day && clocked.some((o) => Math.abs(o.e.t - r.e.t) <= near && sameWords(o.e.text, r.e.text))) r.copy = true;
    const read = all.filter((r) => r.v && !r.copy);
    /* A date with no words behind it takes the reading of the message whose words are known beside it. Where it is only a
       day, it is that message, seen by a source with no clock, and is left out. */
    const list = all.filter((r) => {
      if (r.copy) return false;
      if (r.v) return !r.e.day || !read.some((o) => o !== r && !o.e.day && sameCh(o.e, r.e) && o.v === r.v && onDay(o.e.t, r.e.day));
      const k = read.filter((o) => sameCh(o.e, r.e) && Math.abs(o.e.t - r.e.t) <= near).sort((a, b) => Math.abs(a.e.t - r.e.t) - Math.abs(b.e.t - r.e.t))[0];
      if (k && r.e.day) return false;
      r.v = k ? k.v : 'yes';
      if (k) r.e = Object.assign({}, r.e, { text: k.e.text, note: k.e.note, need: k.e.need });
      return true;
    }).sort((a, b) => b.e.t - a.e.t);
    const real = list.find((r) => r.v !== 'no');
    if (!real) return { state: 'none', msg: null, why: list.length ? 'asks nothing back' : 'nothing from them' };
    let m = real.e;
    /* the review of the conversation has its own row for this message, and another source may hold the words */
    const beside = (e) => e !== m && sameCh(e, m) && (e.day || m.day ? dayOf(e) === dayOf(m) : Math.abs(e.t - m.t) <= H / 6);
    const asked = m.need === true || all.some((r) => r.e.need === true && beside(r.e));
    const words = str(m.text).trim() ? null : all.find((r) => str(r.e.text).trim() && r.v !== 'no' && beside(r.e));
    /* and which of us it was written to, from whichever source says */
    const whom = (m.to || []).length ? null : all.find((r) => (r.e.to || []).length && beside(r.e));
    if (words || whom || (asked && m.need !== true)) m = Object.assign({}, m, words ? { text: words.e.text } : {}, whom ? { to: whom.e.to } : {}, asked ? { need: true } : {});
    const none = (why) => ({ state: 'none', msg: m, why });
    /* A review that read the whole conversation says an answer is wanted: one of ours known only by that same day came
       before their message, not after it, unless a note shows the order or a teammate marked it sent. */
    const before = (o) => asked && o.day && !o.after && !o.mark && sameCh(o, m) && (m.day ? o.day === m.day : onDay(m.t, o.day));
    if ((x.ours || []).some((o) => o && Number.isFinite(o.t) && endOf(o) >= startOf(m) && !before(o))) return none('answered');
    const shut = (x.closed || []).find((c) => covers(c, m));
    if (shut) return Object.assign(none('no answer needed'), { shut });
    if ((x.settled || []).some((w) => w && Number.isFinite(w.t) && startOf(w) > startOf(m) && w.t <= now)) return none('met or spoke since');
    const b = x.booked || {};
    if (b.next > now && b.invited >= m.t) return none('a meeting was arranged after it');
    const age = (now - m.t) / D;
    if (real.v === 'later') return age <= SET.laterDays ? { state: 'later', msg: m, why: 'they will come back to it' } : none('they said later');
    if (age > (asked ? SET.askedDays : SET.replyDays)) return none('too long ago');
    return { state: 'owed', msg: m, why: '' };
  }

  /* ---------- "No answer needed" ----------
     A teammate says a message needs no answer: it leaves every list, for everyone, and stays off. It is the mark Possibly
     missed already keeps for its reply flag (marks.js `missed_skip`; Hemang, Dec 10, 2026: "for that particular question or
     follow up never raise it again but anything else that the same contact said should be flagged"), so it names the
     person and the day of the message. It covers that message and what came before it, never one written after the mark
     was made. */
  const CLOSED_RE = /^reply:z:(\d{6,24}):(\d{4}-\d\d-\d\d)$/;
  const closedRef = (id, m) => `reply:z:${str(id)}:${dayOf(m)}`;
  function closedIndex(marks) {
    const out = new Map();
    for (const k of marks || []) {
      const x = CLOSED_RE.exec(str(k && k.ref)); if (!x) continue;
      if (!out.has(x[1])) out.set(x[1], []);
      out.get(x[1]).push({ day: x[2], t: ms(k.at), by: str(k.by) });
    }
    return out;
  }
  const covers = (c, m) => Boolean(c && m) && (dayOf(m) < c.day || (dayOf(m) === c.day && (Boolean(m.day) || !Number.isFinite(c.t) || m.t <= c.t)));

  /* ---------- when we last reached out ---------- */
  function reachOf(p, now) {
    const ours = ms(p.lastOurs); const theirs = ms(p.lastTheirs);
    /* `reply` is waitingOn's answer, where the caller has everything it needs; without it the two dates decide */
    const ownedReply = p.reply ? p.reply.state === 'owed'
      : Number.isFinite(theirs) && (!Number.isFinite(ours) || theirs > ours) && (now - theirs) / D <= SET.replyDays;
    const last = newest(p.lastOurs, p.lastTheirs, p.lastMeeting);
    const daysSince = Number.isFinite(last) ? Math.max(0, Math.floor((now - last) / D)) : null;
    const sinceOurs = Number.isFinite(ours) ? (now - ours) / D : null;
    /* with `reply`, whatever came back since then is a courtesy or already answered, so the day's pause stands */
    const resting = !ownedReply && Number.isFinite(ours) && (p.reply || !Number.isFinite(theirs) || theirs < ours) && now - ours < SET.pauseHours * H;
    /* A day they named themselves ("back on the 6th"), read with their own words by the daily drafts job and held to
       the record there (fn_drafts `sit.wait_until`): the row rests until that day and their message is not a reply
       owed, unless they have written since the draft was made. */
    const wait = waitOf(p, now);
    if (wait) return { v: 0, owed: false, resting: true, wait: true, daysSince, until: wait.until, why: `They asked us to come back ${wait.words}` };
    if (ownedReply) return { v: 1, owed: true, resting: false, daysSince, until: null, why: `They wrote ${agoF(daysAgo(p.reply ? p.reply.msg : { t: theirs }, now))}, we have not answered` };
    if (p.reply && p.reply.state === 'later') return { v: 0, owed: false, resting: true, wait: true, daysSince, until: p.reply.msg.t + SET.laterDays * D, why: 'They said they would come back to it: give it a week' };
    if (resting) return { v: 0, owed: false, resting: true, daysSince, until: ours + SET.pauseHours * H, why: 'We wrote in the last day; give it a day' };
    const v = sinceOurs == null ? 1 : Math.min(1, sinceOurs / SET.cadenceDays);
    return { v, owed: false, resting: false, daysSince, until: null,
      why: sinceOurs == null ? 'We have never written to them' : `Our last message was ${agoF(Math.floor(sinceOurs))}` };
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
  /* The kinds the LinkedIn review uses, in words for one person (network.js keeps the plural headings). */
  const KIND_NAME = { COACH: 'Business coach or peer group', SALES_BD: 'Sales or business development', MGMT_CONSULT: 'Management or operations consultant', ADVISOR_FIN: 'Finance, legal or M&A advisor', FRACTIONAL: 'Fractional or interim executive',
    STAFFING: 'Staffing or recruiting', IT_SERVICES: 'IT services, MSP or software firm', ERP_CRM: 'ERP or CRM consultant', AGENCY: 'Marketing or digital agency', VENDOR_ALLIANCE: 'Software vendor alliances', INVESTOR: 'Investor',
    ENTERPRISE_EXEC: 'Executive at an operating company', EMPLOYEE: 'Employee', OWNER_SMB: 'Owner of a smaller company', HEALTHCARE_EXEC: 'Healthcare executive', STUDENT: 'Student' };
  function kindName(k) {
    const t = str(k).trim(); if (!t) return '';
    if (KIND_NAME[t.toUpperCase()]) return KIND_NAME[t.toUpperCase()];
    if (!/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(t)) return t; /* words already */
    const w = t.replace(/_/g, ' ').toLowerCase(); return w[0].toUpperCase() + w.slice(1);
  }
  function businessOf(b) {
    const x = b || {}; let v = 0; const reasons = []; const kind = kindName(x.kind);
    const fit = str(x.fit).toUpperCase();
    if (fit === 'X') return { v: 0, band: 'Low', reasons: ['Graded not a prospect on LinkedIn'] };
    if (fit === 'A') { v += 0.30; reasons.push('LinkedIn grade A'); } else if (fit === 'B') { v += 0.18; reasons.push('LinkedIn grade B'); } else if (fit === 'C') { v += 0.05; reasons.push('LinkedIn grade C'); }
    const runs = RUNS.test(str(x.title)); const sells = SELLS.test(str(x.title));
    if (runs && sells) { v += 0.25; reasons.push('Runs a firm and sells'); } else if (sells) { v += 0.15; reasons.push('Sells for a living'); } else if (runs) { v += 0.15; reasons.push('Runs their firm'); }
    if (kind && PARTNER_KIND.test(kind)) { v += 0.10; reasons.push(kind); }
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
  const COURTESY_RE = /^(?:(?:and|but|so|yes|yeah|hey|hi|hello)[,!]? )?(?:thanks?|thank you|thx|ty|ok(?:ay)?|sure|got it|gotcha|understood|copy that|great|noted|done|perfect|cool|sounds (?:good|great)|will do|you(?:['’]re| are) welcome|welcome|same|likewise|you too|(?:(?:i|we) )?(?:(?:do|really|truly|greatly|also|so|just) )*(?:wish|hope|appreciate|look(?:ing)? forward|enjoyed)|wish(?:ing)?|happy (?:holidays?|christmas|xmas|hanukkah|holi|easter|eid|new year|diwali|thanksgiving|friday|birthday|to help|to connect|to be connected)|merry|here(?:['’]s| is) to (?:an?|the|you|your|us|all|many|another|good|more)|may (?:god|you|your|this|the (?:new|coming|year|season))|eid mubarak|congrat(?:s|z|ulations)?|much appreciated|awesome|nice|lovely|good (?:job|luck|one|to (?:connect|meet|hear|see|be connected))|well done|best|(?:kind|warm|warmest) regards|regards|sincerely|cheers|take care|have (?:a|an) (?:great|good|nice|wonderful|amazing|blessed|lovely)|(?:it(?:['’]s| is| was| has been) )?(?:(?:always|so|very|really|been|such|a|an|my) )*(?:great|nice|good|lovely|wonderful|pleasure) (?:to|meeting|connecting|talking|speaking|chatting)|(?:my )?pleasure|enjoy|season['’]?s greetings|alright|haha|lol|bye|see you|talk (?:soon|to you)|god bless|i(?:['’]m| am) (?:(?:so|truly|very|really) )?(?:excited|glad|happy|honou?red|delighted))\b/i;
  /* The name a message opens on is not what it says: "Hi Dana, nice job on the video" is a compliment, "Mack - thanks
     for the connection" is a thank-you. */
  const HELLO_RE = /^\s*(?:hi|hello|hey|hiya|dear|good\s+(?:morning|afternoon|evening|day))\b[^\n,!.:;–—-]{0,40}[,!.:;–—-]+\s*/i;
  const NAMED_RE = /^\s*[A-Z][A-Za-zÀ-ÿ'’]{1,20}(?:\s+(?:and|&)\s+[A-Z][A-Za-zÀ-ÿ'’]{1,20})?\s*(?:[,:!.](?=\s)|[-–—](?=\s))\s*/;
  /* "Hi Mack Merry Christmas to you and your family": no comma after the name (Dec 28, 2026) */
  const HI_NAME_RE = /^\s*(?:[Hh]i|[Hh]ello|[Hh]ey|[Hh]iya|[Dd]ear)\s+\p{Lu}[\p{L}'’-]{1,20}\s+/u;
  const saidOf = (t) => { const r = t.replace(HELLO_RE, '').trim() || t; const n = r.replace(NAMED_RE, '').trim() || r; const g = t.replace(HI_NAME_RE, '').trim(); return COURTESY_RE.test(r) ? r : COURTESY_RE.test(g) ? g : n; };
  /* A thank-you that also asks for something is not a closer: "Great, please send the deck", "Sure, let me know a time".
     "Let me know if you need anything" asks for nothing. */
  const REQUEST_RE = /\b(?:please (?!accept|have|enjoy|give (?:my|our)|find)|pls|kindly|let (?:me|us) know(?!\s+(?:if|of|should)\b)|(?:send|share|forward) (?:me|us|over|the|your|a|some|it|that|details)|call me|give me a|when (?:can|could|are|would|should|do|is)|(?:can|could|shall|should) we|schedule|set up a|book (?:a|some|time)|calendly|find (?:a )?time|pick (?:a )?time|i(?:['’]m| am) (?:free|available|open|interested)|available (?:on|at|this|next|tomorrow|any|for a)|works? (?:best|for me)|looking for|(?:happy|glad|love|like) to (?:chat|talk|discuss|meet|jump|hop|hear more|learn more|provide|introduce|share|explore|get together|set|schedule|catch up))\b/i;
  const piecesOf = (t) => t.split(/(?<=[.!…])\s+|\s*\n+\s*/).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
  /* Every sentence is a courtesy and none asks for anything. One that says something of its own ("Thanks for connecting.
     I run a staffing firm in Dallas.") is a message to answer. */
  /* "Reaching in 20 mins", "running a little late": said for that hour, and nobody answers it days later. */
  const ON_MY_WAY_RE = /^(?:(?:i(?:['’]m| am|['’]ll| will)|we(?:['’]re| are|['’]ll| will)) )?(?:reaching|on (?:my|our|the) way|almost (?:there|here)|running (?:[\w ]{1,16} )?late|parking|just parked|joining(?: now| in)?|be (?:there|here) (?:in|around|by|at|within|soon|shortly))\b/i;
  /* a file sent with no words shows as its name (Possibly missed read it this way from Dec 10, 2026; every list does now) */
  const FILE_RE = /^[^\n?]{1,140}\.(?:docx?|pdf|xlsx?|pptx?|csv|png|jpe?g|heic|zip|mp4|mov|opus|m4a|vcf)$/i;
  /* "Please ignore this email": they took it back */
  const IGNORE_RE = /^(?:(?:please|pls|kindly|just) )?(?:ignore|disregard) (?:this|that|it|my|the|above|previous|last|earlier)\b[^.!?\n]{0,60}[.!]?$/i;
  /* "oh..ok", "ah, thanks": the sound before the word, or on its own */
  const OH_RE = /^(?:o+h+|a+h+|h+m+|aha)(?:[\s.,!…-]+|$)/i;
  /* the lines a calendar copies for a call, pasted with nothing asked */
  const JOIN_RE = /^(?:to join the meeting on google meet|join zoom meeting|microsoft teams meeting|join the meeting now)\b/i;
  function isAck(text) {
    const t = str(text).replace(/\[(media|document|image|video|sticker|audio)[^\]]*\]/gi, '').trim().replace(OH_RE, '');
    if (!t) return true;
    if (/\?/.test(t)) return false;
    if (!/[\p{L}\p{N}]/u.test(t) || JOIN_RE.test(t)) return true;
    if (IGNORE_RE.test(saidOf(t))) return true;
    if (REQUEST_RE.test(t)) return false;
    if (FILE_RE.test(t) && t.split(/\s+/).length <= 14) return true;
    if (ON_MY_WAY_RE.test(t) && t.split(/\s+/).length <= 10) return true;
    let kind = 0;
    for (const p of piecesOf(saidOf(t))) {
      const n = p.split(/\s+/).length;
      if (n <= 22 && (COURTESY_RE.test(p) || COURTESY_RE.test(saidOf(p)))) kind += 1;
      else if (n > 2) return false; /* one or two words on their own are a name or a sign-off */
    }
    return kind > 0;
  }
  /* They put it off themselves: "I will reach out in early January", "hold on to this till I am back from vacation".
     Nothing is owed today. An offer of a time, or anything with a question in it, is not this, and neither is someone
     chasing us ("wanted to circle back on the proposal"): it takes a promise or a proposal to do it later. */
  const PUT_OFF_RE = /\b(?:after the (?:holidays?|new year|break)|in the new year|(?:when|once|till|until|after) (?:i|we)(?:['’]m| am|['’]re| are| get| come| return)? ?(?:back|return)|back from (?:my |our |the |a )?(?:vacation|holidays?|leave|trip|travels?))\b/i;
  const DEFER_RE = /\b(?:(?:i|we)(?:['’]ll| will| can)|let(?:['’]s| us| me)|please|you can|feel free to|happy to|(?:great|good|nice|better) to) (?:[\w'’]+ ){0,3}?(?:circle back|touch base|reach out|check (?:back )?in|follow up|reconnect|regroup|connect|catch up|talk|speak|meet|revisit|pick (?:this|it|things) (?:back )?up)\b[^.!\n]{0,40}\b(?:after|once i|when i(?:['’]m| am| get)|next (?:month|quarter|year)|in (?:a few|a couple|20\d\d|january|february|march|april|q[1-4])|early (?:january|february|next|in)|(?:mid|late)[- ](?:january|february|march)|(?:the )?new year)\b/i;
  /* The next move is theirs, with no day named: "I'll have to let you know", "let me check with my partner and get back to
     you", "I will be checking your portal". Short, and asking for nothing of ours. */
  const PROMISE_RE = /(?:\b(?:i|we)(?:['’]ll| will| shall)|(?:^|[.!,;\n]\s*)will) (?:(?:have|need) to )?(?:let you know|(?:get|come|circle) back (?:to|with) you|get back (?:soon|shortly|once)|be in touch|revert|follow up with you|reach (?:back )?out to you|keep you posted|(?:update|ping|call|text|message|email|inform) you|(?:send|share|forward) (?:you|it|this|that|the|them|over)|(?:be )?(?:check|review|go|look)(?:ing)? (?:it|this|that|these|them|the|your|at|into|over|through|out|with|and)|(?:take|have|give it) a look)|\blet me (?:check|review|think|confirm|discuss (?:it|this|with)|talk to|speak (?:to|with)|look (?:at|into|over|through)|get back|run (?:it|this) by|see (?:if|what|when|how))\b|^\s*not yet\b/i;
  /* "I will try again tomorrow and keep you posted" */
  const AND_TELL_RE = /\b(?:i|we)(?:['’]ll| will| shall) [^.!?\n]{2,70}? (?:and|then) (?:let you know|keep you (?:posted|updated|informed)|(?:get|come|circle) back (?:to|with) you|update you|revert)\b/i;
  /* a question typed without its mark: "Can they email it, I will take a look" */
  const ASKS_RE = /(?:^|[.!\n]\s*)(?:can|could|would|will|do|does|did|is|are|when|what|where|how|who|which|why)\s+(?:you|they|we|i|he|she|it|there|the|your|this|that)\b/i;
  const WANTS_RE = /\b(?:(?:i|we) (?:need|want|require|(?:would|['’]d) (?:like|love|want)|are waiting|am waiting)|waiting (?:for|on) you|asap|urgent(?:ly)?|by (?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|eod|end of day))\b/i;
  const OFFER_RE = /\b(?:i(?:['’]m| am) (?:free|available|open)|available (?:on|at|this|next|tomorrow|any|for a)|works? (?:best|for me)|let (?:me|us) know(?!\s+(?:if|of|should)\b)|calendly|pick (?:a )?(?:time|day)|send (?:me|us|over))\b/i;
  /* "Not right now, maybe in Q1. Keep me posted.": no for now, with when to come back */
  const WHEN = "(?:q[1-4]|new year|next (?:month|quarter|year)|month|quarter|year|spring|summer|fall|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december|20\\d\\d)\\b";
  const NOT_NOW_RE = new RegExp('\\b(?:(?:not (?:right )?now|not (?:at|for) (?:this|the) (?:time|moment|point)|not this|maybe|perhaps|possibly|probably)\\b[^.!?\\n]{0,60}\\b(?:in|next|after|early|mid|by|around|until|till)[ -](?:the )?' + WHEN + '|not (?:until|till|before) (?:the )?(?:early |mid[ -]|late )?' + WHEN + ')', 'i');
  function saysLater(text) {
    const t = str(text).trim();
    if (!t || /\?/.test(t) || OFFER_RE.test(t)) return false;
    const n = t.split(/\s+/).length;
    return (n <= 120 && (PUT_OFF_RE.test(t) || DEFER_RE.test(t))) || (n <= 45 && NOT_NOW_RE.test(t) && !REQUEST_RE.test(t) && !WANTS_RE.test(t)) || (n <= 45 && (PROMISE_RE.test(t) || AND_TELL_RE.test(t)) && !WANTS_RE.test(t) && !REQUEST_RE.test(t) && !ASKS_RE.test(t));
  }
  /* "Thanks Mack, I appreciate the introduction. Deepak, great to connect. Would a call in January work for you?" goes to
     the person we introduced them to, in a conversation we are on: nothing in it is ours to answer. It opens on a thank-you
     for an introduction, and then greets someone by name who is not one of ours (`team`: first names). */
  const FOR_INTRO_RE = /\b(?:thanks?|thank you|thx|appreciate|grateful)\b[^.!?\n]{0,80}\b(?:intro(?:duction|ductions|s|ducing)?|connecting (?:us|me)|connect(?:ion)?)\b/i;
  const GREETS_RE = /(?:^|[.!\n]\s*)(?:(?:[Hh]i|[Hh]ello|[Hh]ey|[Aa]nd)\s+)?(\p{Lu}[\p{L}'’-]+)\s*[,:!–—-]+\s*(?:[Ii]t(?:['’]s| is) )?(?:[Aa]n? )?(?:absolute |real |so |very |really )?(?:[Gg]reat|[Nn]ice|[Gg]ood|[Ll]ovely|[Pp]leasure|[Hh]appy|[Gg]lad|[Pp]leased|[Ee]xcited|[Ll]ooking forward|[Ww]onderful) (?:to (?:be (?:connected|introduced)|(?:e-?)?meet(?:ing)?|connect(?:ing)?|speak(?:ing)?|mak(?:e|ing) your|get(?:ting)? to know)|(?:e-?)?meeting|connecting)\b/gu;
  const NO_NAME_RE = /^(?:thanks?|yes|yeah|yep|sure|great|good|nice|happy|absolutely|definitely|certainly|likewise|also|well|so|okay|ok|perfect|awesome|cool|wonderful|excellent|hopefully|finally|again|and|but|all|both|everyone|team|folks|morning|afternoon|evening|cheers|regards|best|sincerely)$/i;
  function toOther(text, team) {
    const t = str(text); const intro = FOR_INTRO_RE.exec(t);
    if (!intro || intro.index > 160) return false;
    const own = new Set((team || []).map((x) => str(x).trim().split(/\s+/)[0].toLowerCase()).filter(Boolean));
    let last = null; GREETS_RE.lastIndex = 0;
    for (let m = GREETS_RE.exec(t); m; m = GREETS_RE.exec(t)) if (m.index + m[0].length > intro.index + intro[0].length && !NO_NAME_RE.test(m[1])) last = m[1].toLowerCase();
    return Boolean(last && own.size && !own.has(last));
  }

  /* A community or committee group is filed on the people in it: what is said there is not said to each of them. */
  const crowdThread = (t) => Boolean(t && t.group && Number(t.other_n || 0) > Number(t.ours_n || 0) + Number(t.theirs_n || 0));
  function waIndex(threads) {
    const out = new Map(); const theirs = new Map();
    for (const t of threads || []) {
      if (!t || t.internal || crowdThread(t)) continue;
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
  /* ---------- Today's queue, kept current ----------
     The queue's items come from Zoho, the email counts and the LinkedIn review, and each knew only its own source: a task
     stood open after we had written on another channel, and the same meeting asks stood in the same order for weeks. Here
     every item is read against what our side and theirs last said on any channel (Hemang, Dec 23, 2026: "This list never
     got updated").
       base   the items of b2b_queue (or b2b_actions) and b2b_li_queue
       who    Map of contact id to that person's row (scoreOne), for every B2B partner who may be contacted, with `sides`
              { ours, theirs } = the newest message either way
     Returns { open, done, rest }: `done` what a message of ours settled today, or a teammate said today needs no answer
     (`shut`); `rest` what waits because we wrote in the last day, or because they asked us to wait. A message row carries
     `skip`, the mark that says it needs no answer. */
  /* one formatter each, kept: building a new one for every date was most of what a redraw of the queue cost */
  const DAY_F = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
  const NICE_F = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  const NICE_YEAR_F = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const fmt = (f, d) => (Number.isFinite(d.getTime()) ? f.format(d) : 'Invalid Date');
  const ctDay = (t) => fmt(DAY_F, new Date(t));
  const dayOf = (e) => e.day || ctDay(e.t);
  const niceDay = (e, now) => { const d = dayOf(e); return fmt(d.slice(0, 4) === ctDay(now).slice(0, 4) ? NICE_F : NICE_YEAR_F, new Date(d + 'T12:00:00Z')); };
  const ON = { Email: 'by email', LinkedIn: 'on LinkedIn', WhatsApp: 'on WhatsApp', Telegram: 'on Telegram', Text: 'by text', Call: 'by phone', 'In person': 'in person' };
  const onCh = (ch) => ON[ch] || 'in a chat';
  const THEIRS = { Email: 'email', LinkedIn: 'LinkedIn message', WhatsApp: 'WhatsApp message', Telegram: 'Telegram message', Text: 'text' };
  const cutTo = (t, n) => lineOf(str(t).replace(/\[(?:link|email|number)\]/g, ''), n);
  const full = (t) => { const x = str(t).trim(); return !x || /[.!?…”]$/.test(x) ? x : x + '.'; };
  /* What a waiting message says, for a line on any card: “the words”, or the note on the conversation where the words are
     not on record. */
  const saidIn = (m, n) => (m && m.text ? `“${cutTo(m.text, n || 140)}”` : m && m.note ? cutTo(m.note, n || 140) : '');
  const byLine = (o) => `${onCh(o.ch)}${o.by ? ` (${o.by})` : ''}`;
  /* "We last wrote Dec 20 on LinkedIn (Shruti)." Beside a message of theirs from that same day: "earlier that day". */
  const lastLine = (w, now, m) => { const o = w.sides && w.sides.ours; return o ? `We last wrote ${m && dayOf(o) === dayOf(m) ? 'earlier that day' : niceDay(o, now)} ${byLine(o)}.` : 'Nothing from us on any channel on record.'; };
  const ASKS = ['Meeting ask', 'First introduction'];
  const CLOSE = 'Close in Zoho';
  function liveQueue(base, who, now) {
    const open = []; const done = []; const rest = [];
    const today = ctDay(now);
    const via = (o) => ({ day: niceDay(o, now), via: o.ch || 'Chat', by: o.by || '' });
    const plus = (a, w) => Object.assign({}, a, { why_now: `${full(a.why_now)} ${lastLine(w, now)}` });
    for (const a of base || []) {
      const w = who.get(str(a.id)) || null;
      if (!w) { open.push(a); continue; }
      /* whether a message waits on us is read from every channel at once, below */
      if (a.type === 'Reply' && (a.mail || a.li)) continue;
      const o = (w.sides && w.sides.ours) || null;
      if (a.type === CLOSE || a.type === 'Update Zoho') { open.push(a); continue; }
      if (a.task_id) {
        const since = a.task_created && o && dayOf(o) >= str(a.task_created);
        if (since && (a.task_kind === 'reply' || a.task_kind === 'follow-up')) {
          open.push(Object.assign({}, a, { order: 7, type: CLOSE, sop: 3, action: `Close “${a.action}” if it’s done`, probably_done: true,
            why_now: `We wrote ${niceDay(o, now)} ${byLine(o)}, after this task was created on ${niceDay({ day: str(a.task_created) }, now)}`,
            done: 'The task is closed, or re-dated if something is still owed', record: 'Task status; a new task if a next step is owed' }));
        } else open.push(plus(a, w));
        continue;
      }
      if (a.type === 'Agreement') { open.push(plus(a, w)); continue; }
      if (a.type === 'Revive deal') {
        const t = [w.sides && w.sides.ours, w.sides && w.sides.theirs].filter(Boolean).sort((x, y) => endOf(y) - endOf(x))[0] || null;
        if (!t || (now - endOf(t)) / D > SET.dealDays) { open.push(plus(a, w)); continue; }
        open.push(Object.assign({}, a, { talked: true, action: a.action.replace(/^Move the (.*) deal forward$/, 'Update the $1 deal in Zoho'),
          why_now: `${str(a.why_now)}, but ${t === o ? 'we' : 'they'} wrote ${niceDay(t, now)} ${onCh(t.ch)}: record the stage and next step`, done: 'Stage and next step match the conversation' }));
        continue;
      }
      if (ASKS.includes(a.type)) {
        if (w.band === 'Hold') continue; /* unhappy, or they declined: never chased */
        const next = ms(w.nextMeeting); const booked = Number.isFinite(next) && next > now;
        const why = full(str(a.why_now).replace(/^Two-way conversation, never met, nothing scheduled$/, 'Never met, nothing booked'));
        const item = Object.assign({}, a, { score: w.score, why_now: `${why} ${booked ? `You meet ${niceDay({ t: next }, now)}: ask then.` : lastLine(w, now)}` });
        if (o && dayOf(o) === today) done.push(Object.assign(item, { wa: via(o) }));
        else if (w.reach && w.reach.wait) rest.push(Object.assign(item, { why_now: w.reach.why }));
        else if (w.reach && w.reach.resting && o) rest.push(Object.assign(item, { why_now: `We wrote ${niceDay(o, now)} ${byLine(o)}: give it a day` }));
        else open.push(item);
        continue;
      }
      open.push(a);
    }
    for (const w of who.values()) {
      const r = w.reply; const m = r && r.msg; if (!m) continue;
      const o = (w.sides && w.sides.ours) || null;
      const waits = w.reach && w.reach.wait;
      const settled = r.why === 'answered' && o && (now - m.t) / D <= SET.laterDays && dayOf(o) === today;
      const shut = r.shut && Number.isFinite(r.shut.t) && ctDay(r.shut.t) === today;
      if (!(waits ? r.state !== 'none' : r.state === 'owed' || settled || shut)) continue;
      const words = saidIn(m); const said = words ? ': ' + words : '';
      const row = { key: 'Msg|' + w.id, order: 1, type: 'Reply', sop: 3, msg: true, ch: m.ch || 'Chat', id: str(w.id), name: w.name, account: w.account, in_at: new Date(m.t).toISOString(),
        action: `Answer their ${THEIRS[m.ch] || 'message'}, or close the loop`, why: w.biz && w.biz.signed ? 'Signed partner' : w.meetings ? `Met ${w.meetings === 1 ? 'once' : w.meetings + ' times'}` : w.priority ? `P${w.priority}` : 'Campaign contact',
        why_now: `${full(`They wrote ${niceDay(m, now)} ${onCh(m.ch)}${said}`)} ${lastLine(w, now, m)}`, words: str(m.text), about: str(m.note), to: m.to || [], late: Math.max(0, Math.floor((now - m.t) / D)), skip: closedRef(w.id, shut ? { day: r.shut.day } : m),
        done: 'Your reply is sent, or you said it needs none', record: 'The bot logs the reply. Sent where nothing reads it? Mark it with I sent it.' };
      if (waits) { rest.push(Object.assign(row, { why_now: `${w.reach.why}${said}` })); continue; }
      /* someone who declined is answered only when their message asks for something */
      const hold = w.reaction && w.reaction.hold;
      if (r.state === 'owed') { if (!hold || !/^Declined/.test(w.reaction.label) || m.need === true) open.push(hold ? Object.assign(row, { why_now: `${row.why_now} They sounded unhappy or declined, so read it before you answer.` }) : row); }
      else done.push(Object.assign(row, shut ? { shut: true } : { wa: via(o) }));
    }
    /* meetings they agreed to lately, then the follow-up order's own score, so the same names do not stand first for weeks */
    const agreed = (a) => (a.li && a.type === 'Meeting ask' && (a.late || 0) <= SET.askedDays ? 0 : 1);
    /* messages waiting on us, the newest first, as My day lists them: the longest wait on top left the same names there for
       weeks. Reply tasks from Zoho follow, the most overdue first. */
    const came = (a) => (a.msg ? ms(a.in_at) : -1);
    const by = (a, b) => a.order - b.order || came(b) - came(a) || (ASKS.includes(a.type) && ASKS.includes(b.type) ? agreed(a) - agreed(b) || (b.score || 0) - (a.score || 0) : 0) || (b.late || 0) - (a.late || 0) || str(a.name).localeCompare(str(b.name));
    const seen = new Set(); /* two asks of one person rest as one */
    return { open: open.sort(by), done: done.sort(by), rest: rest.sort(by).filter((a) => !seen.has(str(a.id)) && seen.add(str(a.id))) };
  }

  /* Whether a mailbox name reads as this person's, for an address the bot could tie to nobody: one of their last names with
     nothing beside it but pieces of their other names, their first name with nothing after it but a piece of the rest, or
     their initials. "john.rivers" is not John Marsh and "john.marsh" is not Jane Marsh: until Dec 23, 2026 a first name
     alone was enough, and two colleagues who share one were read as one person. The one copy of the rule, for the build
     (scripts/feed_derive.mjs, sameAsContact) and for Meetings today and coming up (upcoming.js). */
  const letters = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z]+/g, '');
  /* `left` is made of the openings of these names, in their order: "dmar" of Dana Marie */
  const pieces = (left, names) => !left || names.some((w, i) => {
    for (let k = Math.min(w.length, left.length); k > 0; k -= 1) if (left.startsWith(w.slice(0, k)) && pieces(left.slice(k), names.slice(i + 1))) return true;
    return false;
  });
  function mailboxReads(mailbox, name) {
    const box = letters(mailbox); const words = String(name || '').split(',')[0].split(/[\s-]+/).map(letters).filter(Boolean);
    if (!box || !words.length) return false;
    const [first, ...rest] = words;
    for (const last of rest) {
      if (last.length < 3 || !box.includes(last)) continue;
      const at = box.indexOf(last); const beside = box.slice(0, at) + box.slice(at + last.length);
      if (pieces(beside, words.filter((w) => w !== last)) || (first.length >= 3 && beside.startsWith(first))) return true;
    }
    if (first.length >= 3 && box.startsWith(first)) return pieces(box.slice(first.length), rest);
    return box === first[0] || (rest.length > 0 && (box === words.map((w) => w[0]).join('') || box === first[0] + rest[rest.length - 1][0]));
  }

  /* ---------- whose move it is, among us ----------
     Hemang, Dec 27, 2026, from the review of the dashboard: 26 promises he had made stood on Mack's page, because every row
     went by who owns the contact in Zoho, and his own page said nobody was owed anything. The one who has to act is, in this
     order: whoever made the promise; the teammate their message greets by name; the teammate our note names as the one to
     act; whoever of us the message was written to (the CRM owner when they are among them); and only then the CRM owner.
     Only teammates with a login of their own are named: a row on the page of someone who cannot open it is a row nobody
     sees. A new login needs its first name here. */
  const TEAM = ['Mack', 'Shruti', 'Hemang', 'Himanshu', 'Devjet'];
  const SPELLED = { devjit: 'Devjet' };
  const first = (v) => str(v).trim().split(/\s+/)[0] || '';
  const mate = (v) => { const k = first(v).toLowerCase().replace(/[^a-z]/g, ''); return SPELLED[k] || TEAM.find((n) => n.toLowerCase() === k) || ''; };
  const HELLO = /^\W*(?:hi|hey|hello|dear|good (?:morning|afternoon|evening|day)|thanks|thank you|thx)\b[\s,.!-]*(?:there\b[\s,.!-]*)?([a-z]+)/i;
  const CALLED = /^\W*([A-Z][a-z]+)\s*[,!:\u2013\u2014-]/;
  const greeted = (t) => { const s = str(t).slice(0, 120); const h = HELLO.exec(s); const c = CALLED.exec(s); return (h && mate(h[1])) || (c && mate(c[1])) || ''; };
  const WAITS = /^\W*(?:(?:we(?:['\u2019]re| are) )?waiting (?:on|for)|ask|have|get|remind)\s+([a-z]+)\b/i;
  const TODO = /^\W*([a-z]+)(?:\s*(?:,|&|\/|\band\b|\bor\b)\s*[a-z]+)?\s+(?:to|will|needs?|should|must|has to|is to|owes?)\b/i;
  const TAGGED = /^\W*([a-z]+)\s*:/i;
  const named = (t) => { const s = str(t).slice(0, 160); for (const re of [WAITS, TODO, TAGGED]) { const m = re.exec(s); const who = m && mate(m[1]); if (who) return who; } return ''; };
  /* `said` their words, `step` ours, `by` who promised, `to` who it was written to, `owner` the CRM owner */
  function doerOf({ said, step, by, to, owner } = {}) {
    const own = mate(owner) || first(owner);
    const told = (to || []).map(mate).filter(Boolean);
    return mate(by) || greeted(said) || named(step) || (told.length ? (told.includes(own) ? own : told[0]) : own);
  }

  const api = { TEAM, lineOf, notYet, mate, greeted, named, doerOf, SET, isAck, saysLater, toOther, mailboxReads, verdictOf, waitingOn, closedIndex, closedRef, covers, reviewedTo, liveQueue, ctDay, onDay, ms, reachOf, reactionOf, businessOf, kindName, scoreOne, rank, BANDS, waIndex, crowdThread, saidIn };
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
