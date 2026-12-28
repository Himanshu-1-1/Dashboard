/* Conversation-note engine (Hemang, Nov 20, 2026): turns the Chief of Staff bot's Zoho notes into a dated timeline per
   contact and a list of action items with a derived priority. Pure functions over rows the dashboard has already loaded,
   so the same code runs in the page (window.CC_NOTES) and in Node tests (module.exports). Nothing here calls a network
   or writes anywhere. Dates are compared as Central-time days.

   Only the bot's `Conversation note:` notes reach the dashboard (Hemang's decision, Nov 20, 2026). Zoho holds ~1,500
   contact notes but the other ~1,000 are `LinkedIn DM:` verbatim threads, Fireflies notes carrying raw addresses, and
   personal items; every note is created by the same shared Transpire login, so the title prefix is the only thing that
   tells them apart and `isBotNote` is the whole containment boundary. */
(function (root) {
  'use strict';

  const DEFAULTS = {
    tz: 'America/Chicago',
    titlePrefix: 'conversation note:',
    /* Ours and open this long is red whatever it says: a week is how long a partner waits before it costs us. */
    urgentDays: 7,
    /* Waiting on them stops being their move at some point; past this the chase is ours. */
    chaseDays: 10,
    /* Older than this is listed and counted separately, never mixed into this week's work. */
    staleDays: 45,
    /* A body date this far past the day the note was filed is a typo, not a date. One day, because the bot genuinely
       files a note late in the evening about the next day: a real note filed Nov 18 at 17:46 CT describes Nov 19, and
       rejecting that would throw away the thing the body date exists for. Anything further ahead -- a mistyped year or
       month -- would otherwise sort newest and supersede every real note on that contact, silently removing their
       actual work from the list. The bot validates this on its side too (its commit 95b96d9); this is the engine half,
       because 444 notes predate that and a hand-written note never passes through it at all. */
    maxAheadDays: 1,
    /* Our own people, for the one case where the bot files a note about a teammate. */
    team: ['Mack', 'Hemang', 'Shruti', 'Vansh', 'Himanshu', 'Harsh', 'Pulkit', 'Bilal', 'Sajeed'],
  };

  const PRIORITY = {
    urgent: { key: 'urgent', label: 'Urgent', tone: 'bad', rank: 0, why: 'Ours, and the note says they are waiting on us or the moment it names has passed' },
    soon: { key: 'soon', label: 'Soon', tone: 'warn', rank: 1, why: 'Ours to move, raised this week' },
    backlog: { key: 'backlog', label: 'Backlog', tone: 'muted', rank: 2, why: 'Ours, older than a week, with nothing saying anyone is waiting' },
    watch: { key: 'watch', label: 'Watching', tone: 'muted', rank: 3, why: 'Their move; nothing for us to do yet' },
  };

  const str = (v) => (v == null ? '' : String(v));
  const squash = (s) => str(s).replace(/\s+/g, ' ').trim();
  const ctDay = (iso, tz) => {
    if (!iso) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str(iso))) return str(iso);
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-CA', { timeZone: tz || DEFAULTS.tz });
  };
  const dayMs = (d) => (d ? Date.parse(d + 'T00:00:00Z') : NaN);
  const daysBetween = (from, to) => {
    const a = dayMs(from); const b = dayMs(to);
    return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 864e5);
  };

  /* ---------- which notes are ours to read ---------- */
  const isBotNote = (r, settings) => str(r && r.Note_Title).trim().toLowerCase()
    .startsWith((settings || DEFAULTS).titlePrefix);

  /* ---------- when the conversation happened ---------- */
  /* The body opens "Nov 18, 2026: ..." which is the day the exchange happened. `Created_Time` is when the bot filed the
     note, and the two differ by hours or a day in either direction (one note filed Nov 18 at 17:46 describes Nov 19).
     Sorting on the filing time orders notes by when the bot got to them rather than by when things happened, so the
     body's own date wins wherever it parses and the filing time is the fallback. `src` says which was used, because a
     date the page asserts has to be checkable. */
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  const DATE_RE = /^\s*([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\s*[:\-–]/;
  function conversationDate(text, createdTime, settings) {
    const filed = ctDay(createdTime, (settings || DEFAULTS).tz);
    const m = DATE_RE.exec(str(text));
    if (m) {
      const mon = MONTHS[m[1].slice(0, 4).toLowerCase()] || MONTHS[m[1].slice(0, 3).toLowerCase()];
      const day = Number(m[2]); const year = Number(m[3]);
      if (mon && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
        const iso = `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        /* A parsed date only wins if it is a real calendar day: "Feb 31, 2026" is a typo, not a date. */
        const d = new Date(iso + 'T00:00:00Z');
        const ahead = filed ? daysBetween(filed, iso) : 0;
        const sane = ahead == null || ahead <= ((settings || DEFAULTS).maxAheadDays);
        if (!Number.isNaN(d.getTime()) && d.getUTCDate() === day && d.getUTCMonth() + 1 === mon && sane) return { on: iso, src: 'body' };
      }
    }
    return { on: filed, src: filed ? 'filed' : null };
  }

  /* ---------- the Next: clause ---------- */
  /* The bot ends a note with "Next: ..." and writes it about the contact and for us ("We owe Greg a time and place").
     A note describing a screenshot that was not a conversation carries none, so its absence is normal, never an error. */
  /* ---------- HTML entities ---------- */
  /* Zoho returns note content with the entities still in it: "TT &amp; TLS Referral Partner Agreement", "IT &amp;
     Consulting", "TLS&amp;TT Sales Engine chat" are what the COQL answer actually carries. The page renders every
     string with textContent, deliberately, so an undecoded entity shows literally as "TT &amp; TLS" on the brief and
     in the action items. Decoded here, in the one place both readers go through, rather than asking the bot to avoid
     the character. One pass, so "&amp;lt;" decodes to "&lt;" and not to "<". */
  const ENTS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c' };
  const decodeEnts = (v) => str(v).replace(/&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,10});/g, (m, g) => {
    if (g[0] === '#') {
      const n = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      if (!Number.isFinite(n) || n < 9 || n > 0x10ffff) return m;
      try { return String.fromCodePoint(n); } catch (e) { return m; }
    }
    const k = Object.prototype.hasOwnProperty.call(ENTS, g.toLowerCase()) ? g.toLowerCase() : null;
    return k ? ENTS[k] : m;
  });

  /* The clause is the LAST "Next:" in the body, to the end (the bot's contract, Dec 2, 2026): a quoted message that
     says "Next:" is written "Next :" by the bot, and a prose narrative can mention the word before the real clause.
     The split keeps the sentence's full stop on the narrative side, so a timeline entry never ends mid-air. */
  const NEXT_G = /(^|\n|\.\s+)Next:\s*/g;
  const splitNext = (text) => {
    const t = str(text).trim();
    let last = null; let m;
    NEXT_G.lastIndex = 0;
    while ((m = NEXT_G.exec(t))) { last = m; if (m[0].length === 0) NEXT_G.lastIndex += 1; }
    if (!last) return { body: t, next: null };
    const clause = squash(t.slice(last.index + last[0].length));
    if (!clause) return { body: t, next: null };
    return { body: t.slice(0, last.index + (last[1].charAt(0) === '.' ? 1 : 0)).trimEnd(), next: clause };
  };
  const nextClause = (text) => splitNext(text).next;

  /* ---------- exact messages (the bot's body since Dec 2, 2026) ---------- */
  /* Line 1 ends "Exact messages:", then one line per message -- `<sender> (<Mon D>[, <time>]): "<text>"` -- then
     `Logged from <source>.` with the optional Next: clause. A message can hold double quotes, so the text runs to the
     LAST quote on its line. Message dates carry no year: line 1 is the latest day of the conversation, so each date
     takes line 1's year unless that would put it after line 1, in which case it belongs to the year before (a note that
     crosses New Year). Our side is "Our side", a teammate's first name, or the teammate named in the source line.
     A note that does not open this way is the prose shape -- every note before Dec 2, 2026 and the bot's fallback --
     and comes back null, so callers render it exactly as before. */
  const EXACT_HEAD = /^\s*([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4}):\s*Exact messages:\s*$/;
  const MSG_RE = /^(.+?) \(([A-Z][a-z]{2,8})\.? (\d{1,2})(?:, ([^)]+))?\): "(.*)"\s*$/;
  const SOURCE_RE = /^Logged from (.+?)\.(?=\s|$)/;
  const APP = { linkedin: 'LinkedIn', whatsapp: 'WhatsApp', text: 'Text message' };
  const monthOf = (w) => MONTHS[str(w).slice(0, 4).toLowerCase()] || MONTHS[str(w).slice(0, 3).toLowerCase()] || null;
  const isoDay = (y, mo, d) => {
    const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const t = new Date(iso + 'T00:00:00Z');
    return !Number.isNaN(t.getTime()) && t.getUTCDate() === d && t.getUTCMonth() + 1 === mo ? iso : null;
  };
  function parseExact(text, settings) {
    const s = settings || DEFAULTS;
    const lines = str(text).replace(/<br\s*\/?>/gi, '\n').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const head = lines.length ? EXACT_HEAD.exec(lines[0]) : null;
    if (!head) return null;
    const headMon = monthOf(head[1]); const headYear = Number(head[3]);
    const latest = headMon ? isoDay(headYear, headMon, Number(head[2])) : null;
    let source = null;
    const raw = [];
    for (const line of lines.slice(1)) {
      const src = SOURCE_RE.exec(line);
      if (src) { source = src[1].trim(); continue; }
      const m = MSG_RE.exec(line);
      if (m) raw.push({ sender: m[1].trim(), mon: monthOf(m[2]), day: Number(m[3]), time: m[4] ? m[4].trim() : null, text: m[5] });
      /* A line that is neither is a wrapped tail of the message above (the contract says one line each; be lenient). */
      else if (raw.length && !/^Next:/.test(line)) raw[raw.length - 1].text += ' ' + line.replace(/"\s*$/, '');
    }
    const owner = source && /^(.+?)(?:'|’)s LinkedIn messages$/i.exec(source);
    const ownerFirst = owner ? owner[1].trim().split(/\s+/)[0].toLowerCase() : null;
    const team = new Set((s.team || []).map((t) => str(t).toLowerCase()));
    const ours = (sender) => {
      const low = sender.toLowerCase();
      const first = low.split(/\s+/)[0];
      return low === 'our side' || team.has(first) || (ownerFirst !== null && first === ownerFirst);
    };
    const messages = raw.map((r) => {
      let on = null;
      if (r.mon && Number.isFinite(headYear)) {
        on = isoDay(headYear, r.mon, r.day);
        if (on && latest && on > latest) on = isoDay(headYear - 1, r.mon, r.day);
        /* Feb 29 only exists in one of the two candidate years. */
        if (!on) { const prev = isoDay(headYear - 1, r.mon, r.day); if (prev && (!latest || prev <= latest)) on = prev; }
      }
      /* "Unknown" is the bot's sender when a cropped screenshot does not show who wrote (Dec 2, 2026): not ours and not
         theirs, so it never makes a follow-up, a reply or a two-way conversation. */
      /* Except when the message itself ends on a teammate's sign-off ("… Regards Shruti"): a cropped screenshot hides
         the sender but not the signature, so that one is ours (Hemang, Dec 3, 2026). Only a sign-off word followed by
         a teammate's first name at the very end counts; a name anywhere else in the text never does. */
      const unknownSender = /^unknown$/i.test(r.sender.trim());
      return { sender: r.sender, ours: !unknownSender && ours(r.sender), on, time: r.time, text: r.text, ...(unknownSender ? { unknown: true } : {}) };
    });
    /* A run of consecutive Unknown messages is one cropped bubble the bot may have split line by line ("…each
       other." / "Regards" / "Shruti", Dustin Stucker, Dec 2, 2026), so the sign-off is read on the run joined up,
       and a signed run is ours as a whole. */
    for (let i = 0; i < messages.length;) {
      if (!messages[i].unknown) { i += 1; continue; }
      let j = i;
      while (j < messages.length && messages[j].unknown) j += 1;
      const run = messages.slice(i, j);
      const said = run.map((m) => str(m.text)).join(' ').replace(/["”\s]+$/, ''); const sig = SIGNOFF_RE.exec(said) || LONE_NAME_RE.exec(said);
      if (sig && team.has(sig[1].toLowerCase())) {
        run.forEach((m) => { delete m.unknown; m.ours = true; m.signed = sig[1]; });
        /* The log line shows the bubble whole, not its last line ("Shruti"). */
        if (run.length > 1) run[run.length - 1].run = run.map((m) => str(m.text)).join(' ');
      }
      i = j;
    }
    /* A screenshot names its app when the bot can tell ("a shared WhatsApp screenshot"); one that does not stays a screenshot. */
    const channel = !source ? null : /linkedin/i.test(source) ? 'linkedin' : /whats\s?app/i.test(source) ? 'whatsapp' : /\b(?:text message|sms|imessage)s?\b/i.test(source) ? 'text'
      : /screenshot/i.test(source) ? 'screenshot' : 'other';
    const mine = messages.filter((m) => m.ours);
    const lastOurs = mine.length ? mine[mine.length - 1] : null;
    const known = messages.filter((m) => !m.unknown);
    const lastTheirs = lastOurs ? null : (known.length ? known[known.length - 1] : null);
    return {
      messages,
      source,
      channel,
      /* One line for a log: our side's last message in the note (a LinkedIn note can span days), else theirs, named. */
      logLine: lastOurs ? squash(lastOurs.run || lastOurs.text) : lastTheirs ? `${lastTheirs.sender}: ${squash(lastTheirs.text)}` : null,
      logOurs: Boolean(lastOurs),
      ourDays: [...new Set(mine.map((m) => m.on).filter(Boolean))].sort(),
    };
  }

  /* ---------- whose move it is ---------- */
  /* Ours wherever the clause says we owe or need something, even when it opens with "Waiting on ...": the Cesar note
     reads "Waiting on Cesar to review the PDF ... We owe further case studies", and there is work for us in it. Only a
     clause that is purely about their move is theirs. "Waiting on us" is ours however it is phrased. */
  const OURS_RE = /\b(we|our side|i)\s+(owe|need|must|should|have to|still|will|owe them)\b|\bwe\s+\w+\s+(to send|to reply|to confirm)\b|\bno reply (to|from us)\b|\bour move\b/i;
  /* "Waiting on <a teammate>" is our move, not theirs. The bot wrote our own moves that way for weeks -- "Waiting on
     Mack to reply to Cesar", "Chris is waiting on Mack to call him", "Waiting on our reply to Lori" -- and all three
     read as Watching, so work we owed sat in the column for things we are waiting on. It writes "We owe ..." now
     (its commit 4a4c63f), but the notes already in Zoho keep the old wording and one phrasing slip must not hide an
     item again, so the engine recognizes the shape as well. `team` exists for exactly this and was dead config until
     now. One regex, shared by directionOf and priorityOf: two copies of this test drifted apart once already. */
  const esc = (w) => str(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const waitCache = new Map();
  const waitRe = (s) => {
    const key = (s.team || []).join('|');
    if (!waitCache.has(key)) {
      waitCache.set(key, new RegExp('\\bwaiting (?:on|for)\\s+(?:us|our|the team|ourselves'
        + (key ? '|' + (s.team || []).map(esc).join('|') : '') + ')\\b', 'i'));
    }
    return waitCache.get(key);
  };
  const waitingOnUs = (next, settings) => waitRe(settings || DEFAULTS).test(squash(next));
  const THEIRS_RE = /^\s*(waiting|pending|they|he|she|it)\b|\bwaiting (on|for)\b/i;
  /* Some clauses say outright that we owe nothing ("Friday booking made by them, nothing owed"), and the first cut
     still read them as ours and then called one of them Urgent for naming a weekday -- a list that tells you to act on
     something whose own text says nothing is owed is how a panel loses its reader. "Nothing owed by him" is the
     opposite statement and must not be caught: it means the ball is with us. */
  const NOTHING_BY_US = /\bnothing (?:is )?(?:owed|owing|outstanding|needed|required|to do|pending)\b|\bno (?:reply|action|response) (?:is )?(?:needed|required)\b|\bnothing on us\b/i;
  const NOTHING_BY_THEM = /\bnothing (?:is )?(?:owed|owing|outstanding|pending)\s+by\s+(?!us\b|our\b|the team\b)/i;
  function directionOf(next, settings) {
    const t = squash(next);
    if (!t) return null;
    if (NOTHING_BY_US.test(t) && !NOTHING_BY_THEM.test(t)) return 'theirs';
    if (waitingOnUs(t, settings)) return 'ours';
    if (OURS_RE.test(t)) return 'ours';
    if (THEIRS_RE.test(t)) return 'theirs';
    return 'ours';
  }

  /* ---------- is the clause pinned to a moment ---------- */
  /* Clauses like "the cancellation of today's 10:30 am CT meeting" or "finish our reply about tomorrow night" name a
     moment relative to the note's own day. The engine does not try to resolve them into a timestamp -- "Friday" from a
     Wednesday note is this Friday, from a Saturday note it is next Friday, and guessing wrong would date the work
     wrongly. It only records that the clause is pinned to a moment, which with the note's age is enough: a clause about
     today or tomorrow, read a day or more later, has passed. */
  const WHEN_RE = /\b(today|tonight|tomorrow|this (?:morning|afternoon|evening)|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\bby\s+(?:end of|close of)\b/i;
  const isTimeBound = (next) => WHEN_RE.test(squash(next));

  /* ---------- the derived priority ---------- */
  /* Nothing in a Zoho note carries a priority, so this is worked out from what the clause says and how old it is, and
     every item carries the reasons it landed where it did -- a wrong call has to be visible rather than plausible.

     Red means an explicit signal, never age alone (corrected Nov 20, 2026 against the real corpus). The first cut made
     anything of ours open a week red, and on the live data that was 74 of 178 items red, of which only 9 said anyone was
     waiting on us and 12 named a moment that had passed: 55 were red for being old. 140 of the 178 are 14 days or more
     old, so the honest shape of this data is a backlog, not an emergency, and a red that never clears itself is the
     "same reds every day" that Mack rejected on the partner-deals section on Nov 12. So age moves an item of ours out of
     Soon and into Backlog -- counted, listed, filterable, and not shouting. */
  function priorityOf(item, today, settings) {
    const s = settings || DEFAULTS;
    const age = item.on ? daysBetween(item.on, today) : null;
    const reasons = [];
    const stale = age != null && age > s.staleDays;
    const old = age != null && age >= s.urgentDays;
    if (item.direction === 'theirs') {
      if (age != null && age >= s.chaseDays) {
        reasons.push(`Their move ${age} days ago and nothing since, so the chase is ours now`);
        if (stale) reasons.push(`Older than ${s.staleDays} days: close it or raise it again`);
        /* chaseDays is longer than urgentDays, so a promoted item is always already in the backlog by age. */
        return { priority: 'backlog', reasons, age, stale };
      }
      reasons.push(age == null ? 'Their move' : `Their move, ${age} ${age === 1 ? 'day' : 'days'} ago`);
      return { priority: 'watch', reasons, age, stale };
    }
    let urgent = false;
    if (waitingOnUs(item.next || '', s)) {
      reasons.push('The note says they are waiting on us'); urgent = true;
    }
    /* A moment that passed yesterday is urgent; one that passed a month ago has decayed into a reconnect, and on the
       live corpus 6 of the 10 time-bound reds were 22 to 30 days past their moment. Being waiting-on-us does not decay
       the same way -- an unanswered person stays unanswered -- so only this trigger carries a window. */
    if (item.timeBound && age != null && age >= 1 && age <= s.urgentDays) {
      reasons.push(`Pinned to a moment in a note ${age} ${age === 1 ? 'day' : 'days'} old, so that moment has passed`); urgent = true;
    }
    if (urgent) {
      if (old) reasons.push(`Open ${age} days`);
      if (stale) reasons.push(`Older than ${s.staleDays} days: close it or raise it again`);
      return { priority: 'urgent', reasons, age, stale };
    }
    if (old) {
      reasons.push(`Ours, open ${age} days, and nothing says anyone is waiting`);
      if (stale) reasons.push(`Older than ${s.staleDays} days: close it or raise it again`);
      return { priority: 'backlog', reasons, age, stale };
    }
    reasons.push(age == null ? 'Ours to move' : `Ours to move, raised ${age === 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago'}`);
    return { priority: 'soon', reasons, age, stale };
  }

  /* ---------- has it been settled since ---------- */
  /* A note's step stands until a newer note replaces it, and the bot writes no note about every message. So "We owe Dana
     a reply" went on reading Urgent for weeks after we had written on another channel (Hemang's review, Dec 24, 2026:
     8 of the 50 urgent steps had been answered later). What our side has done with each person since is on the page: our
     newest message on any channel, the newest call and meeting (touch_all, worked out at each build), and the I sent it
     marks. A step a message settles (reply, follow up, confirm) then leaves Urgent and Soon and says why; a step about
     sending or making something (the deck, the agreement, an introduction) stands, because a later message does not
     show that it went out, and says when we wrote so the next person can check. */
  const MESSAGE_STEP = /\b(?:repl(?:y|ies|ied|ying)|respond|response|answer|get back|write back|note back|follow(?:ing)?[- ]?up|ping|nudge|message|confirm|let (?:him|her|them) know|touch(?:ing)? base|check(?:ing)? in|reach(?:ing)? (?:back )?out|reconnect|call (?:him|her|them) back)\b/i;
  const THING_STEP = /\b(?:send|share|forward|prepare|draft|write up|proposal|agreement|m?nda|contract|sow|invoice|quote|estimate|pricing|price|document|deck|case stud(?:y|ies)|pdf|profile|resume|list|intro(?:s|duce|ducing|duction|ductions)?|invite|calendar|link|demo|details)\b/i;
  const dayText = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(day)); return m ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) : str(day); };
  /* contact id -> { t, how }: the newest thing our side did with each person. `touch` = rows of touch_all, `sent` = the
     I sent it marks ({ zid, t, channel }). */
  function sinceIndex(src) {
    const out = new Map();
    const put = (id, t, how) => { const k = str(id); if (!k || !Number.isFinite(t)) return; const cur = out.get(k); if (!cur || t > cur.t) out.set(k, { t, how }); };
    ((src && src.touch) || []).forEach((r) => {
      if (!r || !r.zid) return;
      if (r.out && r.out.at) put(r.zid, Date.parse(r.out.at), 'wrote');
      if (r.call) put(r.zid, Date.parse(r.call), 'spoke');
      if (r.held) put(r.zid, Date.parse(r.held), 'met');
    });
    ((src && src.sent) || []).forEach((m) => { if (m && m.zid) put(m.zid, Number(m.t), 'wrote'); });
    return out;
  }
  const HOW = { wrote: 'We wrote to them on', spoke: 'We spoke on', met: 'We met on' };
  /* { day, how, settled } when our side did something with them on a later day than the note describes, else null */
  function sinceNote(item, since, settings) {
    const s = settings || DEFAULTS;
    const x = since && item && item.contactId ? since.get(str(item.contactId)) : null;
    if (!x || !item.on || item.direction !== 'ours') return null;
    const day = ctDay(new Date(x.t).toISOString(), s.tz);
    if (!day || day <= item.on) return null;
    const next = str(item.next);
    return { day, how: x.how, settled: (MESSAGE_STEP.test(next) || waitingOnUs(next, s)) && !THING_STEP.test(next) };
  }
  function afterNote(item, p, since, settings) {
    const x = sinceNote(item, since, settings);
    if (!x) return p;
    const line = `${HOW[x.how]} ${dayText(x.day)}, after this note`;
    if (!x.settled) return Object.assign({}, p, { since: x, reasons: [...p.reasons, `${line}: check whether it went out`] });
    return Object.assign({}, p, { since: x, priority: 'backlog', reasons: [`${line}, so it reads as settled`] });
  }

  /* ---------- what kind of exchange a note records ---------- */
  /* Hemang, Dec 1, 2026: the follow-up log is built from the notes, so each note has to say whether our side sent
     something. The bot writes no label, so this reads the narrative, one sentence at a time, and asks who the subject
     of each sentence is. A sentence is ours when its subject is our side (we, our side, our team, a teammate's name),
     optionally after a lead-in clause ("On LinkedIn, …", "Since we leave on Nov 22, …") or a partner named first
     ("Pranav and our side set up …"), and its verb is something sent — never a negated one, because "our side has not
     replied yet" is the opposite of a follow-up. "A LinkedIn outreach message addressed to Phil" is ours too: the bot
     writes that when the screenshot shows our message but not who sent it.
     Kinds: `followup` (ours, and the note says it is a reminder, check-in, chase, or after an earlier exchange),
     `first` (ours, and it reads as an opener), `sent` (ours, neither), `meeting`, `theirs` (only their side wrote),
     and `other` (a CRM screen, a dashboard, a flyer, a teammate asking a teammate — not a conversation with anyone).
     Measured on the 200 newest notes on Dec 1, 2026 and checked by hand: 136 ours, 55 theirs, 8 other, 1 meeting,
     with about one in twenty misread, mostly a teammate asking a teammate inside a partner chat. */
  const OUR_SUBJ = /^(?:[^,.]{0,90},\s*)?(?:(?:on|in) [\w ]{1,25}? (?=(?:we|our side|our team|shruti|mack)\b))?(?:(?:then|later|earlier|also|afterward|afterwards|today|yesterday|since then|so)\s+)?(?:(?!(?:we|our|shruti|mack)\b)[A-Z][\w.' -]{1,30}? and )?(?:our side|our team|we|shruti(?: shrivastava)?|mack(?: akhani)?|hemang|himanshu)\b(?:\s+(?:from|of|on)\s+(?:our side|our team|tech ?transpire|techtranspire))?(?:\s*\([^)]*\)|,[^,]{1,60},)?\s*([\s\S]*)$/i;
  const SENT_VERB = /\b(?:sent|messaged|emailed|wrote|asked|reminded|followed up|nudged|pinged|replied|responded|proposed|offered|shared|told|checked|apologi[sz]ed|reached (?:back )?out|reconnected|resurfaced|circled back|set up|connected|invited|thanked|congratulated|introduced|confirmed|suggested|said|agreed|acknowledged|greeted|called|forwarded|requested|promised|welcomed|traded|tried|texted|answered|accepted|scheduled|booked)\b/i;
  const NOT_SENT = /^(?:\w+\s+)?(?:(?:has|have|had|is|are|was|were|did|does|do)\s+not|hasn't|haven't|hadn't|didn't|doesn't|don't|never|(?:has|have) yet to|is yet to)\b/i;
  const OUR_MSG = /\b(?:our (?:message|reply|email|note|outreach)|a linkedin outreach message addressed to|message from (?:our side|shruti|mack))\b(?![^.]*\b(?:hidden|not clear|unclear|cut off)\b)/i;
  const NOT_CONV = /\b(?:this is (?:a|an) [^.]{0,40}?(?:screen|screenshot|card|queue|dashboard|event|list)|not a (?:chat|conversation)|is a crm|calendar (?:sidebar )?screenshot|prospect list|public (?:comment|post))\b|\b(?:mack|shruti|himanshu|hemang) asked (?:our side|us|the team|hemang|himanshu|shruti|mack|in the)\b|\bsomeone asked (?:hemang|himanshu|mack|shruti)\b|\ba (?:zoho )?(?:crm )?(?:report|flyer)\b[^.]{0,80}\b(?:was )?(?:shared|posted)\b|\ba screenshot of the zoho\b|\bzoho crm screen was shared\b/i;
  const MET = /\b(?:(?:we|our side|our team|mack|shruti|hemang) met|met (?:\w+ )?in person|on an? \d+-minute (?:call|meeting)|(?:was|were) on an? (?:[\w-]+ ){0,3}call with|we (?:had|held) (?:a|an|our) [\w -]{0,20}(?:call|meeting)|during the (?:call|meeting))\b/i;
  const AGAIN = /\b(?:follow(?:ed|ing)?[- ]?up|remind(?:ed|er)?|nudg\w*|chas(?:e|ed)|check(?:ed)?[- ](?:in|whether|if|back)|again|another|ping(?:ed)?|circl(?:e|ed) back|after (?:his|her|their|the) (?:reply|meeting|call)|reconnect\w*|resurfac\w*|reached back out|catch(?:ing)? up)\b/i;
  /* "No reply from Dana is visible yet." is how the bot closes a note on a message of ours, whatever word it used for the
     writing ("reached back out", "resurfaced"). "No reply from our side is visible" says the opposite (Dec 28, 2026:
     eleven such notes were read as the other person writing, and counted as a two-way conversation nobody had had). */
  const UNANSWERED = /\bno (?:reply|response|answer) from (?!(?:our|us|the team|mack|shruti|hemang|himanshu)\b)[^.]{1,40}? (?:is|was|has been) (?:visible|shown|seen|on record)\b/i;
  const OPENER = /\b(?:opener|intro(?:duction)? note|connection (?:message|request|note)|first message|cold (?:message|outreach)|get-to-know-you|introduc(?:ed|ing) (?:ourselves|us|our))\b/i;
  const sentences = (story) => squash(decodeEnts(str(story)).replace(/<[^>]+>/g, ' '))
    .replace(/^\s*[A-Za-z]{3,9}\.? \d{1,2}, \d{4}:\s*/, '')
    .split(/(?<=[.!?])\s+(?=[A-Z"])/).map((x) => x.trim()).filter(Boolean);
  const isOurs = (sentence) => {
    const m = OUR_SUBJ.exec(sentence);
    if (m && SENT_VERB.test(m[1]) && !NOT_SENT.test(m[1])) return true;
    return OUR_MSG.test(sentence);
  };
  const MEET_TALK = /\b(?:meeting|met|meet(?:ing)? (?:link|invite)|call|zoom|(?:ms |microsoft )?teams (?:call|meeting|link|invite)|on teams|google meet|calendly|calendar (?:invite|link)|invite|resched\w*|joined|joining|join (?:us|me|the)|dropping off|running (?:a few minutes )?late|waited \d+|are you (?:there|joining|available)|what time works|book(?:ed|ing)? (?:a|the|some) (?:time|slot)|coffee|lunch)\b/i;
  const kindOf = (story) => {
    const ss = sentences(story);
    if (NOT_CONV.test(ss.join(' '))) return 'other';
    const mine = ss.filter(isOurs);
    if (mine.length || UNANSWERED.test(ss.join(' '))) {
      const t = (mine.length ? mine : ss).join(' ');
      return AGAIN.test(t) ? 'followup' : OPENER.test(t) ? 'first' : 'sent';
    }
    return MET.test(ss.join(' ')) ? 'meeting' : 'theirs';
  };
  const isOutbound = (kind) => kind === 'followup' || kind === 'first' || kind === 'sent';
  /* The sentence that says what our side did, for a one-line log entry in the shape of the 90-day sheet's
     "sent email to phil on referral". The first of our sentences, as the bot wrote it; null when none is ours. */
  const ourLine = (story) => sentences(story).find(isOurs) || null;

  /* ---------- the bot's category tag ---------- */
  /* Since Dec 1, 2026 the bot writes one category in square brackets right after the date line,
     `Nov 19, 2026: [Follow-up] …`, and it retagged the older notes in place. The pattern is the bot's own, so the two
     sides cannot drift. A tag decides the kind outright; a note with no tag, or a tag outside the four, is unknown to
     the bot and falls back to kindOf. Reply means their message (Hemang, Dec 1, 2026), so it is never counted as ours.
     The tag is cut from the text before anything else reads it, so it never shows on screen and the date still parses. */
  const SIGNOFF_RE = /(?:^|[\s.!,])(?:warm regards|kind regards|best regards|regards|thanks|thank you|best|cheers|sincerely|warmly)[\s,.!:-]*([A-Za-z]+)[.!]?$/i;
  /* "... and get to know each other. Mack": a teammate's name on its own after the last sentence (Dec 28, 2026) */
  const LONE_NAME_RE = /[.!?]["”]?\s+([A-Z][a-z]+)[.!]?$/;
  const TAG_RE = /^([A-Z][a-z]{2} \d{1,2}, \d{4}: )\[([^\]]+)\] /;
  const TAG_KIND = { 'Reach out': 'first', 'Follow-up': 'followup', 'Reply': 'theirs', 'Meeting': 'meeting' };
  const tagOf = (text) => {
    const m = TAG_RE.exec(str(text));
    return m ? { tag: m[2], kind: TAG_KIND[m[2]] || null, text: m[1] + str(text).slice(m[0].length) } : { tag: null, kind: null, text: str(text) };
  };

  /* A note edited in Zoho's rich-text editor comes back as HTML (`<br><span style=…>Oct 23, 2026: …</span>`,
     found Dec 7, 2026 on Ashish Goenka): the tags hid the opening date, so the note was dated by its filing day and
     its clause ended in `</span>`. Line breaks are kept, since an exact-message body is read line by line. */
  const stripTags = (v) => str(v)
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');

  /* ---------- one note, parsed ---------- */
  /* A note is read once. A dozen cards ask for the same notes, and each used to read all of them again, every time the
     page worked itself out (Dec 26, 2026). What was read is kept by the row itself, so new data is always read afresh,
     and everyone gets a copy of their own. */
  const readNotes = typeof WeakMap === 'function' ? new WeakMap() : null;
  function parseNote(r, settings) {
    const keep = readNotes && r && typeof r === 'object' && (!settings || settings === DEFAULTS);
    if (!keep) return readNote(r, settings);
    let n = readNotes.get(r);
    if (!n) { n = readNote(r, settings); readNotes.set(r, n); }
    return Object.assign({}, n);
  }
  function readNote(r, settings) {
    const s = settings || DEFAULTS;
    const tagged = tagOf(decodeEnts(stripTags(r.Note_Content)));
    const text = tagged.text;
    const d = conversationDate(text, r.Created_Time, s);
    const title = squash(decodeEnts(r.Note_Title));
    const split = splitNext(text);
    const next = split.next;
    const exact = parseExact(split.body, s);
    return {
      id: str(r.id) || null,
      contactId: str(r.Parent_Id_id) || null,
      person: title.replace(/^conversation note:\s*/i, '') || null,
      on: d.on,
      onSrc: d.src,
      filed: r.Created_Time || null,
      text,
      /* The narrative without the Next: clause, for a timeline that does not repeat the action under it. For an
         exact-message note this is the messages run together, kept for search; views draw `messages` instead. */
      story: squash(split.body),
      next,
      direction: next ? directionOf(next) : null,
      timeBound: next ? isTimeBound(next) : false,
      /* The tag is kept for reference only and decides nothing (Hemang, Dec 3, 2026: disregard all tags in notes, as
         agreed on the Dec 2 Sales Engine call). Who wrote is read from the note itself: per message for an exact
         note, from the narrative for a prose one, whatever tag the bot put on it. */
      tag: tagged.tag,
      kindSrc: 'read',
      kind: exact ? (exact.logOurs ? 'sent' : 'theirs') : kindOf(split.body),
      exact: Boolean(exact),
      messages: exact ? exact.messages : null,
      source: exact ? exact.source : null,
      channel: exact ? exact.channel : null,
      app: exact ? APP[exact.channel] || null : null, /* the app the chat was on, or null when the note does not say */
      logLine: exact ? exact.logLine : null,
      logOurs: exact ? exact.logOurs : false,
      ourDays: exact ? exact.ourDays : null,
      /* Whether the exchange is about a meeting: arranging one, moving it, or the day itself ("I have joined, are
         you joining?"). From Dec 2, 2026 the bot stops tagging and files the messages as written, so this is read
         from the words: the messages of an exact note, the narrative of a prose one. A Meeting tag on an older note
         no longer counts for anything; a prose narrative that kindOf reads as a meeting ("Our side met Cara") does. It never means a meeting took place; a calendar entry or a recording says that. */
      aboutMeeting: (!exact && kindOf(split.body) === 'meeting') || MEET_TALK.test(exact ? exact.messages.map((m) => m.text).join(' ') : split.body),
    };
  }

  /* ---------- a contact's notes, newest conversation first ---------- */
  /* Sorted on the conversation date, then on the filing time so two notes from one day keep the order the bot read
     them in. Zoho's offsets move with daylight saving, so times are compared as parsed instants, never as strings. */
  const byNewest = (a, b) => str(b.on).localeCompare(str(a.on))
    || ((Date.parse(b.filed) || 0) - (Date.parse(a.filed) || 0))
    || str(a.id).localeCompare(str(b.id));

  function timelineFor(rows, contactId, settings) {
    const id = str(contactId);
    if (!id) return [];
    return (byContact(rows || [], settings).get(id) || []).map((r) => parseNote(r, settings)).sort(byNewest);
  }
  /* The rows of a list by contact, sorted out once per list: the Founder Network asks for hundreds of people in a row. */
  const shelves = typeof WeakMap === 'function' ? new WeakMap() : null;
  function byContact(rows, settings) {
    const keep = shelves && (!settings || settings === DEFAULTS);
    const had = keep ? shelves.get(rows) : null;
    if (had && had.n === rows.length) return had.m;
    const m = new Map();
    for (const r of rows) { if (!isBotNote(r, settings)) continue; const k = str(r.Parent_Id_id); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    if (keep) shelves.set(rows, { n: rows.length, m });
    return m;
  }

  /* ---------- the action items ---------- */
  /* An item is live unless a later note on the same contact exists: the conversation moved on, so its clause is history
     and belongs on the timeline rather than in a work list. Two notes sharing a conversation date are both live -- Greg
     has two from Nov 18, one about a meeting time and one about an unfinished reply, and they are different work.
     Supersession is not a claim that anything was done; it only says a newer note speaks for that contact. */
  function actionItems(rows, opts) {
    const o = opts || {};
    const settings = o.settings || DEFAULTS;
    const today = o.today || ctDay(new Date().toISOString(), settings.tz);
    const notes = (rows || []).filter((r) => isBotNote(r, settings)).map((r) => parseNote(r, settings));
    const newestOn = new Map();
    for (const n of notes) {
      if (!n.contactId || !n.on) continue;
      const cur = newestOn.get(n.contactId);
      if (!cur || n.on > cur) newestOn.set(n.contactId, n.on);
    }
    const out = [];
    for (const n of notes) {
      if (!n.next || !n.contactId) continue;
      const superseded = Boolean(n.on && newestOn.get(n.contactId) && newestOn.get(n.contactId) > n.on);
      if (superseded) continue;
      const p = afterNote(n, priorityOf(n, today, settings), o.since, settings);
      out.push(Object.assign({}, n, p, { key: 'note:' + n.id, superseded: false }));
    }
    /* One item per piece of work (Hemang, Dec 2, 2026): the bot files a screenshot note and a LinkedIn note for the
       same person on the same day, as separate evidence, and each carries its own wording of the same next step. They
       are one item citing both notes. Matched on the person plus a near-identical clause (`sameClause`), never exact
       text; the higher priority leads, then the note filed last, and the rest ride along in `also`. */
    const merged = [];
    for (const it of out.sort((a, b) => PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || byNewest(a, b))) {
      const twin = merged.find((m) => m.contactId === it.contactId && sameClause(m.next, it.next));
      if (twin) twin.also.push(it); else merged.push(Object.assign(it, { also: [] }));
    }
    return merged.sort((a, b) => PRIORITY[a.priority].rank - PRIORITY[b.priority].rank
      || Number(a.stale) - Number(b.stale)
      || (b.age || 0) - (a.age || 0)
      || str(a.person).localeCompare(str(b.person)));
  }

  /* ---------- does Zoho carry a task for this ---------- */
  /* The done state is a Zoho Task, by Hemang's decision (Nov 20, 2026), and the bot does not write them yet, so this
     only answers whether a task exists: `open_tasks` pulls Status != Completed, so a completed task is absent from the
     dataset and cannot be told apart from a task that never existed. Until the bot writes them, the honest readings are
     "tracked in Zoho, still open" and "not in Zoho" -- never "done". Matching is the wording-containment test the
     contact brief already uses for a commitment and a task that say the same thing. */
  const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'for', 'with', 'on', 'in', 'at', 'is', 'are', 'we', 'our', 'us', 'owe', 'need', 'next', 'his', 'her', 'their', 'them', 'it', 'be', 'by', 'from', 'that', 'this', 'about', 'so', 'yet']);
  const sig = (s) => squash(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
    .filter((w) => w && w.length > 2 && !STOP.has(w)).join(' ');
  function sameWork(a, b) {
    const x = sig(a); const y = sig(b);
    if (!x || !y || x.length < 8 || y.length < 8) return false;
    const [shortS, longS] = x.length <= y.length ? [x, y] : [y, x];
    return longS.includes(shortS) && shortS.length / longS.length > 0.5;
  }
  /* Two clauses written separately about the same step: one inside the other, or sharing most of their words. */
  function sameClause(a, b) {
    if (sameWork(a, b)) return true;
    const x = new Set(sig(a).split(' ').filter(Boolean)); const y = new Set(sig(b).split(' ').filter(Boolean));
    if (x.size < 3 || y.size < 3) return squash(a).toLowerCase() === squash(b).toLowerCase();
    let both = 0;
    for (const w of x) if (y.has(w)) both += 1;
    return both / (x.size + y.size - both) >= 0.6;
  }
  function taskFor(item, tasks) {
    const list = (tasks || []).filter((t) => str(t.Who_Id_id) === str(item.contactId));
    return list.find((t) => sameWork(t.Subject, item.next)) || null;
  }

  /* ---------- the roll-up the panel reads ---------- */
  function summary(items, settings) {
    const s = settings || DEFAULTS;
    const count = (k) => items.filter((i) => i.priority === k).length;
    return {
      urgent: count('urgent'),
      soon: count('soon'),
      backlog: count('backlog'),
      watch: count('watch'),
      /* Needs action is the pair worth looking at today; the backlog is a cleanup decision, not a morning list. */
      act: count('urgent') + count('soon'),
      stale: items.filter((i) => i.stale).length,
      people: new Set(items.map((i) => i.contactId)).size,
      ours: items.filter((i) => i.direction === 'ours').length,
      staleDays: s.staleDays,
      urgentDays: s.urgentDays,
    };
  }

  /* ---------- the day a person first wrote back ---------- */
  /* Hemang, Dec 2, 2026: the number that matters is new two-way conversations in a day, not how many people were
     messaged. A person becomes two-way on the first day they write after our side has written to them; outreach alone
     never counts, and neither does a message from them with nothing from us before it (a cold pitch sent to us).
     Judged per person across all their notes, never per note: a LinkedIn note carries only the messages since the
     previous note, so the usual shape is our message in one note and their reply, alone, in the next.
     Who wrote, and when: an exact-message note gives it per message. A prose note gives it by kind: Reach out and
     Follow-up are ours on the note's day; Reply is theirs, and ours too when its own narrative says our side sent
     something (the screenshot showed both). A prose [Meeting] note is never evidence either way (Hemang, Dec 2,
     2026: most of them are our side asking for a call), and a note that is not a conversation is ignored.
     Returns Map contactId -> { on, ourOn, note }: the day, the day of our first message, and the note with the reply. */
  function firstTwoWay(notes) {
    const by = new Map();
    for (const n of notes || []) {
      if (!n || !n.contactId || !n.on) continue;
      let ev = by.get(n.contactId);
      if (!ev) { ev = { ours: [], theirs: [] }; by.set(n.contactId, ev); }
      if (n.exact && n.messages) {
        for (const m of n.messages) if (!m.unknown) (m.ours ? ev.ours : ev.theirs).push({ on: m.on || n.on, note: n });
      } else if (isOutbound(n.kind)) ev.ours.push({ on: n.on, note: n });
      else if (n.kind === 'theirs') {
        ev.theirs.push({ on: n.on, note: n });
        if (ourLine(n.story)) ev.ours.push({ on: n.on, note: n });
      }
    }
    const out = new Map();
    for (const [id, ev] of by) {
      if (!ev.ours.length || !ev.theirs.length) continue;
      const ourOn = ev.ours.reduce((m, e) => (e.on < m ? e.on : m), ev.ours[0].on);
      const hit = ev.theirs.filter((e) => e.on >= ourOn).sort((x, y) => x.on.localeCompare(y.on) || byNewest(y.note, x.note))[0];
      if (hit) out.set(id, { on: hit.on, ourOn, note: hit.note });
    }
    return out;
  }

  /* The newest day each side wrote, per contact, read the same way as firstTwoWay: per message for an exact note, by
     kind for a prose one, an Unknown sender counted for neither side. For "we wrote, nothing back since" checks. */
  function lastSides(notes) {
    const by = new Map();
    /* `last`: their newest message as the note has it, its words (`said`) or what the note tells of it (`about`), and the app */
    const put = (id, side, on, x) => {
      let e = by.get(id);
      if (!e) { e = { ours: null, theirs: null, last: null }; by.set(id, e); }
      if (on && x && side === 'theirs' && (!e.theirs || on >= e.theirs)) e.last = x;
      if (on && (!e[side] || on > e[side])) e[side] = on;
    };
    for (const n of notes || []) {
      if (!n || !n.contactId || !n.on) continue;
      if (n.exact && n.messages) { for (const m of n.messages) if (!m.unknown) put(n.contactId, m.ours ? 'ours' : 'theirs', m.on || n.on, { said: squash(m.text), about: '', app: n.app || null }); }
      else if (isOutbound(n.kind)) put(n.contactId, 'ours', n.on);
      else if (n.kind === 'theirs') { put(n.contactId, 'theirs', n.on, { said: '', about: previewOf(n), app: n.app || null }); if (ourLine(n.story)) put(n.contactId, 'ours', n.on); }
    }
    return by;
  }

  /* A note that shows a meeting set for its day did not take place: someone did not join, it was moved, or the invite
     is being sent again (Dec 9, 2026 Sales Engine call: a partner who never joined showed as met, because the old
     calendar entry stayed when the call was booked again). Read over the messages of an exact note or the narrative
     of a prose one, plus the next step. The page uses it only against a meeting that nothing else confirms (no
     recording, not marked Completed in Zoho), and a person can overrule it either way. */
  const MISSED_RE = new RegExp([
    "\\bdid(?:n['’]?t| not) (?:join|show up|turn up|get on)\\b",
    "\\b(?:call|meeting) (?:did(?:n['’]?t| not)) (?:take place|happen)\\b",
    "\\b(?:could(?:n['’]?t| not)|can(?:['’]?t|not)|won['’]?t be able to|unable to|not able to) (?:make it|join|attend|make (?:the|our|today['’]?s) (?:call|meeting))\\b",
    "\\bno[- ]show\\b",
    "\\bmissed (?:the|our|today['’]?s|this morning['’]?s|this afternoon['’]?s) (?:call|meeting)\\b",
    "\\bre-?sen[dt](?:ing)? (?:(?:you|him|her|them) )?(?:the |an? |a new )?(?:calendar )?(?:invite|invitation)\\b",
    "\\bnew (?:calendar )?(?:invite|invitation)\\b",
    "\\bre-?schedul\\w*",
    "\\bwaiting (?:for|on) (?:you|him|her|them|[A-Z][a-z]+)(?: to join)? (?:on|in|at) (?:the|our) (?:call|meeting)\\b",
    "\\b(?:call|meeting|invite|invitation) did(?:n['’]?t| not) make it (?:to|on(?:to)?) (?:my|his|her|their|the) calendar\\b",
  ].join('|'), 'i');
  /* A prose note that tells of an earlier call being moved and then of the call set for its own day ("was rescheduled
     ... confirmed a call for today at 4") is about a meeting that is on, not one that was missed. */
  const STILL_ON_RE = /\b(?:call|meeting)\b[^.]{0,40}\b(?:for|is|at) today\b|\bconfirmed\b[^.]{0,60}\btoday\b|\bjoin the (?:call|meeting)\b[^.]{0,40}\btoday\b/i;
  /* "The rescheduled call" is a meeting that was moved to a new time, and "rescheduled to today at 4" says where it
     went. When the text puts that new time on the very day being judged, the meeting on that day is the one that is
     on, not one that was missed (Dec 17, 2026: a next step reading "waiting on him to join the rescheduled Teams call
     at 10:30 am CT on Dec 11", written on Dec 11, took that day's meeting out of every count, and a partner whose
     first meeting was held kept showing under Ask for a first meeting). A day that is not named leaves it a sign of a
     move, as before: nothing then says which day the new call is on. */
  const SET_AGAIN_RE = /\b(?:the|our|this|that|your|my|a|today['’]?s)\s+re-?scheduled\s+(?:[A-Za-z-]+\s+){0,2}?(?:call|meeting|session|appointment|catch-?up|chat|discussion|sync|demo|intro(?:duction)?|time|slot)\b|\bre-?scheduled\s+(?:to|for)\b/gi;
  const SAME_DAY_RE = /\b(?:today|now|this (?:morning|afternoon|evening)|tonight)\b/i;
  const MONTH_NAMES = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sept?(?:ember)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
  /* Whether a text names one calendar day: "Dec 11", "December 11th", "11 Dec", "12/11" or the day as YYYY-MM-DD. */
  function namesDay(text, iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
    if (!m) return false;
    const t = str(text).toLowerCase();
    if (t.includes(m[0])) return true;
    const mo = Number(m[2]); const d = Number(m[3]); const name = MONTH_NAMES[mo - 1];
    return new RegExp(`\\b(?:${name})\\.?\\s+0?${d}(?:st|nd|rd|th)?(?![\\d:a-z])`).test(t)
      || new RegExp(`(?<![\\d:/])0?${d}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${name})\\b`).test(t)
      || new RegExp(`(?<![\\d/])0?${mo}/0?${d}(?![\\d])`).test(t);
  }
  /* Whether a text shows the meeting set for `day` was missed or moved. */
  function movedOn(text, day) {
    const t = str(text);
    if (!MISSED_RE.test(t)) return false;
    const rest = t.replace(SET_AGAIN_RE, ' ');
    if (rest === t || MISSED_RE.test(rest)) return true;
    return !(SAME_DAY_RE.test(t) || namesDay(t, day));
  }
  /* The days a note shows a meeting was missed or moved: for an exact note the day of each message that says so (a
     LinkedIn note carries every message since the last one, so yesterday's "waiting for you on the call" must not
     void today's meeting), for a prose note and for the next step the note's own day. */
  function missedDays(n) {
    if (!n || !n.on) return [];
    const days = new Set();
    if (n.exact && n.messages) n.messages.forEach((m) => { const on = m.on || n.on; if (movedOn(m.text, on)) days.add(on); });
    else if (movedOn(n.story, n.on) && !STILL_ON_RE.test(str(n.story) + ' ' + str(n.next))) days.add(n.on);
    if (movedOn(n.next, n.on)) days.add(n.on);
    return [...days];
  }
  function missedMeeting(n) { return missedDays(n).length > 0; }

  /* For a transcript row and a source chip, so every view words them the same way. */
  const MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const msgWhen = (m) => {
    const d = m && m.on ? `${MON_SHORT[Number(m.on.slice(5, 7)) - 1]} ${Number(m.on.slice(8, 10))}` : '';
    return [d, m && m.time].filter(Boolean).join(', ');
  };
  const CHANNEL_LABEL = { ...APP, screenshot: 'Screenshot' };
  const channelLabel = (n) => (n && n.channel ? CHANNEL_LABEL[n.channel] || null : null);
  /* One line standing for a note: an exact-message note has no summary, so its log line is the preview. */
  const previewOf = (n) => (n && n.exact ? n.logLine || '' : str(n && n.story).replace(/^\s*[A-Za-z]{3,9}\.? \d{1,2}, \d{4}:\s*/, ''));

  const api = { stripTags, firstTwoWay, lastSides, missedMeeting, missedDays, namesDay, msgWhen, channelLabel, previewOf, parseExact, sameClause, tagOf, kindOf, isOutbound, ourLine, DEFAULTS, PRIORITY, ctDay, daysBetween, decodeEnts, waitingOnUs, isBotNote, conversationDate, nextClause, directionOf, isTimeBound, priorityOf, sinceIndex, sinceNote, parseNote, timelineFor, actionItems, sameWork, taskFor, summary };
  root.CC_NOTES = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
