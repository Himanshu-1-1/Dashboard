/* Founder Network Today (Hemang, Dec 6, 2026; built as a preview, made public the same day). One action-first page for the Founder Network, built the way
   B2B Today works but with the lessons from it applied: the work sits at the top, one engine decides who to work next,
   and one owner filter drives every section. Layout, top to bottom:
     verdict line, owner filter and source freshness
     Do this next (one person, one action, with the reason and a draft)
     Today's queue (commitments first, then the best moves, at most 12 shown, done ticks kept in this browser)
     This week (lead measures against starting goals)
     Pace against Mack's scorecard (lag measures, required rate per weekday left)
     Where each person stands (Known to Met, with who has gone quiet in each), then progress by role
     Agreements and activation (out for signature, signed with no introduction yet)
     Introductions received
     Network health (cadence coverage by Priority, warmth, dormant strong fits)
   The rules are pure functions (`window.FN_TODAY`, `module.exports`) over FN_ENGINE's founder model plus the page's
   other datasets: the Chief of Staff digest (latest message each way per channel), the bot's conversation notes, both
   LinkedIn exports, Fireflies summaries, Zoho meetings, Introduced By and referred deals. Nothing is written anywhere:
   every action names the change and links to Zoho or the contact brief. Read-only. */
(function (root) {
  'use strict';

  /* ---------- settings: every threshold, weight and goal in one place ---------- */
  const SET = {
    tz: 'America/Chicago',
    /* Days between real touches before a founder is due, by Zoho Priority. P1 and P3 keep the tab's existing rule;
       P5 and unset extend it down the ladder (quarterly, then a little longer). */
    cadence: { 1: 30, 3: 60, 5: 90, 99: 30, '': 120 }, /* P99 signed partners: monthly, the activation work */
    halfLife: 90, /* days; warmth halves every 90 days without contact. A design choice, not an industry figure */
    touchWeight: { meeting: 30, call: 25, email_in: 15, msg_in: 10, out: 3 },
    warmBands: { warm: 60, cooling: 40 }, /* 60+ warm, 40-59 cooling, under 40 cold */
    replyDays: 30, /* a message from them with nothing back counts as owed this long */
    liReplyDays: 120, /* the reviewed LinkedIn reply_needed flag, as B2B Today */
    followUpMin: 2, followUpMax: 14, /* after a meeting: a follow-up is owed from day 2 until day 14 */
    nudgeDays: 21, /* we wrote and they haven't answered: nudge after this long */
    chaseWeekdays: 5, /* an agreement out this many weekdays gets chased */
    dormantDays: 180,
    queueCap: 12,
    /* owner buckets (Hemang, Dec 7, 2026); anyone else assigned counts with Not assigned */
    owners: ['Mack', 'Hemang', 'Shruti', 'Himanshu'],
    minMoves: 4,
    trendWeeks: 8,
    callActionDays: 60, /* a recorded call's action items on our side are proposed next steps this long */
    mentionDays: 14,
    staleCommitDays: 30, /* an open Chief of Staff commitment older than this asks to be closed or done */ /* the team discussing a founder on Telegram or WhatsApp counts as timely this long */
    keepDormant: 2, /* at least this many dormant strong fits in the shown queue, when there are any */
    /* `angles` is how many ways the person helps (Hemang, Dec 7, 2026): more roles rank higher, a client slightly above a
       referral partner because the business needs revenue now, an advisor low. Role weights are in ROLES below. */
    pauseHours: 24, // Hemang, Dec 8, 2026: "1 day pause then message is the general rule"
    happyBoost: 5,
    weights: { owed: 0.22, stage: 0.17, fit: 0.13, overdue: 0.10, timing: 0.08, urgency: 0.15, angles: 0.15 },
    /* Highest value first (Mack, Dec 6, 2026 call): within Priority 1 the order is urgency, then how many ways they help.
       Urgency is a need they voiced in the last `urgencyDays`, found by the daily review and not covered by an open deal;
       asked outright counts in full, only implied counts `impliedUrgency`. */
    urgencyDays: 30, impliedUrgency: 0.7,
    /* Founder Network is Priority 1, 3 or 5 (Hemang, Dec 18, 2026; 9 takes someone out): no Priority is a record to review */
    reviewPriorities: [''],
    /* Mack's review: the window for a meeting, a call or a business conversation to make someone Priority 1 (Dec 18, 2026) */
    reviewWindowDays: 90,
    reviewHelpDays: 365, /* an introduction or a referred deal this recent counts as helping us (Priority 1) */
    missedWithin: 365, /* a follow-up counts as missed for a year after the last contact; older silence is dormant, counted apart */
    /* When Mack should step back in on someone he handed to Shruti for B2B: silence only, since nobody says they are unhappy */
    stepIn: { unanswered: 14, noTwoWay: 30, window: 120 }, /* past `window` days it is a dormant relationship, not a handoff going cold */
    dealSignalDays: 90, /* a recorded call or note that talks about buying counts as a possible deal this long */
    /* Starting goals for the lead measures, derived from the scorecard (150 meetings over 18 weeks is about 8 a week).
       Assumptions to recalibrate on real ratios after a month, not benchmarks. */
    weekGoals: { touched: 40, twoWay: 15, meetings: 8, intros: 2 },
    stuck: { Reconnected: 21, 'Two-way': 30, Met: 30 },
  };

  /* The relationship stages only (Hemang, Dec 7, 2026). What comes after a meeting depends on the role a person is pursued
     for (client, referral partner, platform provider, employee or contractor, advisor), so it is read from their roles,
     never from one ladder that assumed everyone was a referral partner. */
  const STAGES = ['Known', 'Reconnected', 'Two-way', 'Met'];
  const STAGE_RULE = {
    Known: 'In the network; no real contact in the last 90 days, or never',
    Reconnected: 'We wrote in the last 90 days; nothing back from them since',
    'Two-way': 'They wrote back, or we spoke, in the last 90 days; never met',
    Met: 'At least one meeting or recorded call held',
    'Not a fit': 'Graded X on LinkedIn, or declined in a reviewed conversation',
  };
  /* Met with a role still to agree is the most leverage: the next step turns a relationship into an agreement */
  const LEVERAGE = { 'Met, role to agree': 0.95, Met: 0.7, 'Two-way': 0.6, Reconnected: 0.4, Known: 0.3, 'Not a fit': 0.1 };

  const str = (v) => (v == null ? '' : String(v));
  const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 864e5);
  const daysBetween = (a, b) => (a && b ? dayNum(b) - dayNum(a) : null);
  const addDays = (d, n) => new Date((dayNum(d) + n) * 864e5).toISOString().slice(0, 10);
  const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay(); /* 0 Sun .. 6 Sat */
  const mondayOf = (d) => addDays(d, -((weekday(d) + 6) % 7));
  const weekdaysBetween = (a, b) => { /* weekdays after a, up to and including b */
    if (!a || !b || b <= a) return 0;
    let n = 0; for (let d = addDays(a, 1); d <= b; d = addDays(d, 1)) { const w = weekday(d); if (w && w < 6) n += 1; }
    return n;
  };
  /* one formatter per time zone, kept: building one takes 40 times as long as using it, and this runs for every message */
  const DAY_FMT = {}; const dayFmtOf = (tz) => DAY_FMT[tz] || (DAY_FMT[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
  const ctDay = (v, tz = SET.tz) => {
    if (!v) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str(v))) return str(v);
    const t = new Date(v); if (Number.isNaN(t.getTime())) return null;
    return dayFmtOf(tz).format(t);
  };
  const maxDay = (ds) => ds.filter(Boolean).sort().pop() || null;
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : null; } catch (e) { return m ? m[1].toLowerCase() : null; } };

  /* ---------- indexes over the extra datasets, built once per run ---------- */
  /* ---------- the Chief of Staff history: every email, message and call with a founder ---------- */
  /* Read from the bot's full feed (`cos_feed`, the lazy part of the locked bundle), not its one-line digest, so every
     message counts and the direction of each is known. Telegram in the bot is the team's own chats, so a founder named
     there in full is a mention: a signal that the team is thinking about them, never contact. */
  const OUR_REL = new Set(['internal', 'self']);
  const A = root.CC_APPS || require('./apps.js'); /* what each app brings and what it is called */
  const TOUCH = { email: 'email', message: 'msg', call: 'call' };
  const normName = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\([^)]*\)/g, ' ').split(',')[0]
    .replace(/[^a-z' -]/g, ' ').replace(/\s+/g, ' ').trim();
  /* normName reads a text up to its first comma outside brackets. With no bracket before that comma the rest changes
     nothing, so it is cut off first: most messages are long and only their opening words are ever looked at. */
  const headOf = (v) => { const s = str(v); const c = s.indexOf(','); if (c < 0) return s; const b = s.indexOf('('); return b < 0 || b > c ? s.slice(0, c) : s; };
  const nameKeyOf = (first, last) => {
    const a = normName(first).split(/[ -]/).filter(Boolean); const b = normName(last).split(/[ -]/).filter(Boolean);
    const fi = a[0]; const la = b[b.length - 1];
    return fi && la && fi.length >= 2 && la.length >= 2 && fi !== la ? fi + ' ' + la : null;
  };
  /* a line of a message for a list: no links, addresses or numbers */
  const plain = (v) => str(v).replace(/https?:\/\/\S+|\S*linkedin\.com\S*/gi, '[link]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]').replace(/\s+/g, ' ').trim();
  const EMPTY_FEED = { touches: new Map(), mentions: new Map(), commitments: new Map(), newest: null, team: { zids: new Set(), keys: new Set() }, loaded: false };
  const feedCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  /* founders: [{ zid, keys: ['pat doe', ...] }] — a key shared by two founders is dropped, never guessed between */
  function feedIndex(feed, founders) {
    if (!feed || !Array.isArray(feed.items)) return EMPTY_FEED;
    const sig = founders.map((x) => x.zid).join(',');
    const hit = feedCache && feedCache.get(feed);
    if (hit && hit.sig === sig) return hit.idx;
    const fmt = dayFmtOf(SET.tz);
    /* All of a UTC hour falls on one Central day, so the day is worked out once an hour, not once a message. */
    const hours = new Map();
    const dayOf = (v) => {
      const s = typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:.*Z$/.test(v) ? v.slice(0, 13) : null;
      if (s && hours.has(s)) return hours.get(s);
      const t = new Date(v); const day = Number.isNaN(t.getTime()) ? null : fmt.format(t);
      if (s && day) hours.set(s, day);
      return day;
    };
    const zids = new Set(founders.map((x) => x.zid));
    const person = new Map((feed.people || []).map((p) => [p.id, p]));
    const zOf = (pid) => { const p = person.get(pid); const z = p && p.zoho_id ? str(p.zoho_id) : null; return z && zids.has(z) ? z : null; };
    const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
    const keyOwners = new Map();
    for (const f of founders) for (const k of new Set(f.keys)) { if (!keyOwners.has(k)) keyOwners.set(k, new Set()); keyOwners.get(k).add(f.zid); }
    const byLast = new Map();
    for (const [k, owners] of keyOwners) { if (owners.size !== 1) continue; const [fi, la] = k.split(' '); if (!byLast.has(la)) byLast.set(la, []); byLast.get(la).push({ fi, zid: [...owners][0] }); }
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    const touches = new Map(); const mentions = new Map(); const commitments = new Map();
    const itemById = new Map(); const wantItems = new Set((feed.commitments || []).map((c) => c.iid));
    let newest = null;
    for (const it of feed.items) {
      if (wantItems.has(it.id)) itemById.set(it.id, it);
      const how = TOUCH[A.kindOf(it)]; if (!how) continue;
      const ch = A.say(it);
      const day = dayOf(it.at); if (!day) continue;
      if (!newest || day > newest) newest = day;
      if (it.crowd) continue; /* a community group (integration/kinds/message.mjs): what is said there is said to nobody in particular */
      const parts = Array.isArray(it.p) ? it.p : [];
      const mine = parts.map(([pid, role]) => [zOf(pid), role]).filter((x) => x[0]);
      if (mine.length) {
        const sender = parts.find((x) => x[1] === 'sender');
        const fromUs = sender ? ours(sender[0]) : false;
        for (const [zid, role] of mine) {
          if (how === 'call') push(touches, zid, { day, ch, dir: 'both', kind: 'call', src: A.name(it) });
          else if (role === 'sender') {
            /* an accepted invitation, an automatic reply or a file with no words is contact, nothing to answer */
            const quiet = it.auto || (how === 'email' && !String(it.text || '').trim());
            /* in a chat, a thank-you, a wish or a picture with no words is contact and nothing to answer (an email's words
               are read by the build, without its signature) */
            const ack = !quiet && how !== 'email' && Boolean(FR() && FR().isAck(it.text));
            push(touches, zid, { day, at: it.at || null, ch, dir: quiet ? 'both' : 'in', kind: quiet ? 'response' : ack ? 'ack' : how, src: 'Chief of Staff', said: quiet || ack || how !== 'msg' ? '' : it.text });
          }
          else if (fromUs) push(touches, zid, { day, at: it.at || null, ch, dir: 'out', kind: how, src: 'Chief of Staff' });
        }
        continue;
      }
      if (A.inside(it) && it.text && byLast.size) { /* our own people talk there: a founder can be spoken of */
        const words = normName(headOf(it.text)).split(/[^a-z']+/);
        const seen = new Set();
        for (let i = 1; i < words.length; i += 1) {
          const c = byLast.get(words[i]); if (!c) continue;
          for (const x of c) if (words[i - 1] === x.fi) seen.add(x.zid);
        }
        /* a message naming four or more founders is a list (a roster, an attendee dump), not a conversation about one */
        if (seen.size && seen.size < 4) {
          const text = plain(it.text).slice(0, 160);
          for (const z of seen) push(mentions, z, { day, src: ch, text });
        }
      }
    }
    for (const c of feed.commitments || []) {
      if (str(c.status) !== 'open' || !ours(c.owner)) continue;
      const it = itemById.get(c.iid);
      const to = zOf(c.who) || (it && Array.isArray(it.p) ? (it.p.map(([pid]) => zOf(pid)).find(Boolean) || null) : null);
      if (!to) continue;
      const ow = person.get(c.owner);
      push(commitments, to, { id: str(c.id), day: dayOf(c.at), due: c.due ? dayOf(c.due) : null, text: str(c.text), quote: str(c.quote), owner: ow ? str(ow.name).split(' ')[0] : '' });
    }
    for (const m of mentions.values()) m.sort((a, b) => b.day.localeCompare(a.day));
    /* our own team as the bot knows it (relationship internal or self), so a teammate is never suggested as someone we vouch for */
    const team = { zids: new Set(), keys: new Set() };
    for (const p of feed.people || []) {
      if (!OUR_REL.has(p.rel)) continue;
      if (p.zoho_id) team.zids.add(str(p.zoho_id));
      const w = normName(p.name).split(' ').filter(Boolean); const k = w.length >= 2 ? nameKeyOf(w[0], w[w.length - 1]) : null; if (k) team.keys.add(k);
    }
    const idx = { touches, mentions, commitments, newest, team, loaded: true };
    if (feedCache) feedCache.set(feed, { sig, idx });
    return idx;
  }
  /* Fireflies action items come in blocks under a bold name; the lines under one of us are what we said we would do */
  const OUR_NAME_RE = /\b(mack|akhani|akani|hemang|shruti|himanshu|harsh|pulkit|tech ?transpire|true ?lean|tls)\b/i;
  const ourCallActions = (text) => {
    const out = []; let mineBlock = false;
    for (const raw of str(text).split('\n')) {
      const line = raw.trim(); if (!line) continue;
      const h = /^\*\*(.+?)\*\*$/.exec(line);
      if (h) { mineBlock = OUR_NAME_RE.test(h[1]); continue; }
      if (mineBlock) out.push(line.replace(/\s*\(\d{1,2}:\d{2}(?::\d{2})?\)\s*$/, '').replace(/^[-*•]\s*/, ''));
    }
    return out.filter(Boolean);
  };

  /* what counts as a courtesy and which WhatsApp group is a community are one rule, the follow-up order's */
  const FR = () => (root && root.CC_FOLLOW) || (typeof globalThis !== 'undefined' && globalThis.CC_FOLLOW) || null;

  function indexes(d, notesApi) {
    const by = (rows, key) => { const m = new Map(); for (const r of rows || []) { const k = str(key(r)); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
    const notesRows = d.contact_notes || [];
    return {
      digest: new Map((d.cos_digest || []).filter((r) => r.zoho_id).map((r) => [str(r.zoho_id), r])),
      ff: by(d.ff_summaries, (r) => r.zid),
      meetings: by(d.meetings, (r) => r.Who_Id_id || (r.Who_Id && r.Who_Id.id)),
      twoway: by((d.li_twoway || []).filter((r) => r.kind !== 'export'), (r) => r.slug),
      liExports: (d.li_twoway || []).filter((r) => r.kind === 'export'),
      introsBy: by(d.introductions, (r) => r.Introduced_By_Contact_id),
      referredBy: by(d.rb_rows, (r) => r.by_id),
      notesFor: (zid) => (notesApi && notesRows.length ? notesApi.timelineFor(notesRows, zid) : []),
      noteItems: notesApi && notesRows.length ? by(notesApi.actionItems(notesRows, { since: notesApi.sinceIndex ? notesApi.sinceIndex({ touch: d.touch_all, sent: d.sent_marks }) : null }), (r) => r.contactId) : new Map(),
      feed: EMPTY_FEED,
      dealsByContact: by(d.deals, (r) => r.Contact_Name_id || (r.Contact_Name && r.Contact_Name.id)),
      dealsByAccount: by((d.deals || []).filter((r) => !OWN_CO.test(str(r.Account_Name && r.Account_Name.name ? r.Account_Name.name : r.Account_Name))), (r) => r.Account_Name_id || (r.Account_Name && r.Account_Name.id)),
      accountOf: accountIndex(d),
      site: siteIndex(d.site_advisors),
      wa: by((d.wa_threads || []).filter((r) => !r.internal && !(FR() && FR().crowdThread(r))), (r) => r.zid),
      /* the build's own reading of their newest messages: which ask for something, which are a courtesy (feed_derive.mjs) */
      touch: new Map((d.touch_all || []).filter((r) => r.zid).map((r) => [str(r.zid), r])),
      drafts: new Map((d.fn_drafts || []).filter((r) => r.kind_row === 'draft' && r.zid).map((r) => [str(r.zid), r])),
      /* messages a teammate marked as sent on a channel nothing here reads (marks.js; the view passes them in) */
      sent: by(d.sent_marks, (r) => r.zid),
      /* and messages of theirs a teammate said need no answer (marks.js, follow-rank.js `closedIndex`) */
      closed: FR() && FR().closedIndex ? FR().closedIndex(d.closed_marks) : new Map(),
      /* the app of a screenshot that does not name it, where the build could tell (scripts/talk_ways.mjs) */
      shotOn: new Map((d.talk_ways || []).flatMap((r) => Object.entries(r.notes || {}))),
    };
  }
  const OWN_CO = /tech ?transpire|true ?lean/i;
  const CONTACT_SETS = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'];
  function accountIndex(d) {
    const m = new Map();
    for (const id of CONTACT_SETS) for (const r of d[id] || []) {
      if (!r || !r.id) continue;
      const a = r.Account_Name_id || (r.Account_Name && typeof r.Account_Name === 'object' ? r.Account_Name.id : null);
      const nm = r.Account_Name && typeof r.Account_Name === 'object' ? r.Account_Name.name : r.Account_Name;
      if (a && !OWN_CO.test(str(nm))) m.set(str(r.id), str(a));
    }
    return m;
  }

  /* the app of a screenshot that does not name it, in words; '' where the build could not tell */
  const shotApp = (k) => (k === 'text' ? 'Text message' : k === 'email' ? 'Email' : (k && k !== 'chat' && A.appOf(k).say) || '');
  /* ---------- every real touch with one founder ---------- */
  /* A touch is contact with the person: a meeting held, a recorded call, an email or message either way. A deal, a task or
     a Telegram mention is a record about them and never counts. Each touch says which way it went: `in` (they wrote),
     `out` (we wrote) or `both` (we spoke, or a thread both ways). */
  function touchesOf(f, X, today) {
    const zid = f.zoho ? str(f.zoho.id) : null;
    const t = [];
    /* a meeting or a call the page's one rule leaves out (a no-show, a booking nothing confirms) is not contact either */
    const metOn = f.met ? new Set(f.met.days) : null;
    const add = (day, ch, dir, kind, src, at, said, on) => { if (day && day <= today && !(metOn && (kind === 'meeting' || kind === 'call') && !metOn.has(day))) t.push({ day, ch, dir, kind, src, at: at || null, ...(said ? { said } : {}), ...(on ? { on } : {}) }); };
    for (const a of f.activities || []) {
      if (a.type === 'Meeting' && a.held) add(a.day, a.source === 'Fireflies' ? 'Call' : 'Meeting', 'both', a.source === 'Fireflies' ? 'call' : 'meeting', a.source);
      else if (a.type === 'Recorded call') add(a.day, 'Call', 'both', 'call', 'Fireflies');
      else if (a.type === 'Email') add(a.day, 'Email', a.twoWay ? 'both' : 'out', 'email', 'Outlook');
    }
    if (zid) {
      const dg = X.digest.get(zid);
      /* The digest's direction follows the mailbox, not the sender (our own email reads as inbound in every other team
         mailbox), so once the full history is loaded it decides and the digest is not read (Aaron Alaniz, Dec 7, 2026). */
      if (dg && dg.last && !(X.feed && X.feed.loaded)) {
        for (const [k, v] of Object.entries(dg.last)) {
          if (!v || !v.at) continue;
          if (A.call(k)) add(ctDay(v.at), A.say(k), 'both', 'call', A.name(k));
          else if (A.wrote(k)) add(ctDay(v.at), A.say(k), v.dir === 'inbound' ? 'in' : 'out', A.email(k) ? 'email' : 'msg', 'Chief of Staff', v.at);
        }
      }
      for (const r of X.ff.get(zid) || []) add(ctDay(r.at), 'Call', 'both', 'call', 'Fireflies');
      for (const x of ((X.feed || EMPTY_FEED).touches.get(zid) || [])) add(x.day, x.ch, x.dir, x.kind, x.src, x.at, x.said);
      for (const e of X.meetings.get(zid) || []) {
        const day = ctDay(e.Start_DateTime);
        if (str(e.Meeting_Status) === 'Completed') add(day, 'Meeting', 'both', 'meeting', 'Zoho');
      }
      /* WhatsApp from the bot's WhatsApp notes in Zoho (Hemang's and Mack's chats; Dec 8, 2026). A message in a group
         counts only when it is theirs or ours; a third party's message is neither. Phone-time messages carry a day only. */
      for (const th of (X.wa && X.wa.get(zid)) || []) for (const m of th.msgs || []) {
        if (m.side !== 'ours' && m.side !== 'theirs') continue;
        const exact = /T/.test(str(m.at));
        const ack = m.side === 'theirs' && Boolean(FR() && FR().isAck(m.t));
        add(exact ? ctDay(m.at) : str(m.at).slice(0, 10), 'WhatsApp', m.side === 'ours' ? 'out' : 'in', ack ? 'ack' : 'msg', 'WhatsApp note', exact ? m.at : null);
      }
      for (const m of (X.sent && X.sent.get(zid)) || []) add(str(m.day), str(m.channel || 'Other'), 'out', 'msg', 'Marked sent by ' + str(m.by), m.exact ? new Date(m.t).toISOString() : null);
      for (const n of X.notesFor(zid)) {
        if (!n.on) continue;
        const on = n.app ? '' : shotApp(X.shotOn && X.shotOn.get(str(n.id)));
        if (['sent', 'first', 'followup'].includes(n.kind)) add(n.on, n.app || 'Chat screenshot', 'out', 'msg', 'Conversation note', null, '', on);
        else if (n.kind === 'theirs') add(n.on, n.app || 'Chat screenshot', 'in', 'msg', 'Conversation note', null, '', on);
      }
    }
    const dms = [f.liDm ? [f.liDm, 'Mack'] : null, f.linkedinConn && f.linkedinConn.dm ? [f.linkedinConn.dm, f.linkedinConn.net || 'Shruti'] : null].filter(Boolean);
    for (const [dm] of dms) { add(ctDay(dm.last_in), 'LinkedIn', 'in', 'msg', 'LinkedIn export', dm.last_in); add(ctDay(dm.last_out), 'LinkedIn', 'out', 'msg', 'LinkedIn export', dm.last_out); }
    const slug = slugOf(f.linkedin) || slugOf(f.zoho && f.zoho.LinkedIn);
    if (slug) for (const r of X.twoway.get(slug) || []) { add(ctDay(r.last_in), 'LinkedIn', 'in', 'msg', 'LinkedIn export', r.last_in); add(ctDay(r.last_out), 'LinkedIn', 'out', 'msg', 'LinkedIn export', r.last_out); }
    /* One touch per day, channel and direction, keeping the latest exact time any source gave, so a reply sent later
       the same day is seen as a reply (Russell Riebeling, Dec 7, 2026: he wrote at 14:50 and Mack answered at 18:09 on
       Nov 11; compared by day alone that read as a reply owed). */
    const tms = (x) => (x.at ? Date.parse(x.at) : NaN);
    const byKey = new Map();
    for (const x of t) {
      const k = x.day + '|' + x.ch + '|' + x.dir;
      const was = byKey.get(k);
      /* a thank-you the same day neither hides what they asked nor moves its hour */
      if (!was || (was.kind === 'ack' && x.kind !== 'ack')) byKey.set(k, x);
      else if (x.kind === 'ack' && was.kind !== 'ack') continue;
      else if (!(tms(was) >= tms(x)) && Number.isFinite(tms(x))) byKey.set(k, Object.assign({}, was, { at: x.at }, x.said ? { said: x.said } : {}));
    }
    /* A thank-you, a wish or "I will come back to you" is contact and nothing to answer, on any channel (Dec 23, 2026):
       the build read the words of their newest messages (touch_all). An export's row holds the plain UTC date of the same
       message, which can be the day after. */
    const tc = zid && X.touch ? X.touch.get(zid) : null;
    if (tc) {
      const heard = [tc.in, tc.ask].filter((e) => e && e.v);
      const asked = heard.find((e) => e.v === 'yes') || null;
      const keys = (e) => [...new Set([ctDay(e.at), str(e.at).slice(0, 10)])].map((x) => x + '|' + e.ch + '|in');
      const asks = new Set(asked ? keys(asked) : []);
      for (const e of [...heard.filter((x) => x.v !== 'yes'), ...Object.entries(tc.quiet || {}).map(([ch, when]) => ({ ch, at: when }))]) {
        keys(e).forEach((k, i) => {
          const x = byKey.get(k);
          if (x && !asks.has(k) && (i === 0 || !/T/.test(str(x.at)))) byKey.set(k, Object.assign({}, x, { kind: 'ack' }));
        });
      }
      /* with both on one day, the touch stands at the hour they asked */
      const k = asked ? keys(asked)[0] : null; const x = k ? byKey.get(k) : null;
      if (x && tms(x) > Date.parse(asked.at)) byKey.set(k, Object.assign({}, x, { at: asked.at }));
    }
    /* the app a screenshot was on is put in last: it is what the page calls the touch, and moves no count and no score */
    return [...byKey.values()].sort((a, b) => b.day.localeCompare(a.day) || ((Number.isFinite(tms(b)) ? tms(b) : -1) - (Number.isFinite(tms(a)) ? tms(a) : -1)))
      .map((x) => (x.on ? Object.assign({}, x, { ch: x.on }) : x));
  }

  function warmthOf(touches, today) {
    const W = SET.touchWeight; let s = 0;
    for (const x of touches) {
      const w = x.kind === 'meeting' ? W.meeting : x.kind === 'call' ? W.call : x.dir === 'out' ? W.out : x.kind === 'email' ? W.email_in : W.msg_in;
      s += w * Math.pow(0.5, Math.max(0, daysBetween(x.day, today)) / SET.halfLife);
    }
    const score = Math.min(100, Math.round(s));
    return { score, band: score >= SET.warmBands.warm ? 'Warm' : score >= SET.warmBands.cooling ? 'Cooling' : 'Cold' };
  }

  /* ---------- roles: how each person can help (Hemang, Dec 7, 2026) ---------- */
  /* Relationship Type in Zoho is a multi-select; each value is a role. A role is agreed once the record shows it happened
     and pursued until then; Introducer and Personal are labels, never pursued or agreed. The B2B tag counts as the B2B
     role, since anyone who is a referral partner is a B2B contact. */
  const ROLES = {
    client: { label: 'Client', todo: 'no deal yet', weight: 0.6, agreed: 'A deal exists in Zoho for them or their company (any stage)' },
    b2b: { label: 'B2B partner', todo: 'not signed', weight: 0.5, agreed: 'Referral partner agreement signed in Zoho Sign' },
    platform: { label: 'Platform provider', todo: 'agreement not closed', weight: 0.4, agreed: 'Their Platform Provider Agreement deal is at Closed' },
    employee: { label: 'Employee or contractor', todo: 'no MNDA yet', weight: 0.25, agreed: 'An MNDA signed in Zoho Sign' },
    introducer: { label: 'Introducer', weight: 0.25, agreed: null },
    vendor: { label: 'Vendor', weight: 0.05, agreed: null },
    advisor: { label: 'Advisor', todo: 'not confirmed', weight: 0.1, agreed: 'Listed as an advisor on the Tech Transpire or True Lean Solutions website, or marked Private Advisor' },
    personal: { label: 'Personal', weight: 0, agreed: null },
  };
  const ROLE_ORDER = ['client', 'b2b', 'platform', 'employee', 'introducer', 'advisor', 'vendor', 'personal'];
  const RT_ROLE = { Client: 'client', 'Referral Partner': 'b2b', 'Platform Provider': 'platform', 'Employee/Contractor': 'employee', Introducer: 'introducer', Vendor: 'vendor', Advisor: 'advisor', 'Private Advisor': 'advisor', Personal: 'personal' };
  /* one main role per person, for the overview donut, so its slices add up to everyone: the first role held in
     ROLE_ORDER (client before partner, Mack, Dec 7, 2026), Personal only when it is the only one */
  const mainRoleOf = (r) => { if (r.f && r.f.inFN === false) return 'notfn'; const ks = (r.roles || []).map((x) => x.key); const k = ROLE_ORDER.find((x) => x !== 'personal' && ks.includes(x)) || (ks.includes('personal') ? 'personal' : null); return k || (r.needsRole ? 'none' : 'notfn'); };
  const rtList = (v) => (Array.isArray(v) ? v : str(v).split(/\s*[,;]\s*/)).map((x) => str(x).trim()).filter(Boolean);
  const dealKindOf = (t) => (/referral/i.test(str(t)) ? 'partner' : /platform provider/i.test(str(t)) ? 'platform' : 'client');
  const HONOR_RE = /^(dr|mr|mrs|ms|prof)\.?\s+/i;
  const advisorKey = (name) => { const p = normName(str(name).replace(HONOR_RE, '')).split(' ').filter(Boolean); return p.length >= 2 ? nameKeyOf(p[0], p[p.length - 1]) : null; };
  /* rows of site_advisors → { slugs: Map(slug → sites), names: Map(key → sites) }; null when the website check did not run */
  function siteIndex(rows) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const slugs = new Map(); const names = new Map();
    const add = (m, k, site) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(site); };
    for (const r of rows) { add(slugs, slugOf(r.linkedin), str(r.site)); add(names, advisorKey(r.name), str(r.site)); }
    return { slugs, names };
  }
  /* One person's roles. ctx: { deals: rows on the contact or their company, agreements: every Zoho Sign agreement on the
     contact (both kinds), site: siteIndex or null, b2bTagged, linkedin, name, inFN } */
  function rolesOf(z, ctx) {
    const vals = rtList(z && z.Relationship_Type);
    const keys = new Set(vals.map((v) => RT_ROLE[v]).filter(Boolean));
    if (ctx.b2bTagged) keys.add('b2b');
    const privateAdv = vals.includes('Private Advisor');
    const deals = ctx.deals || [];
    const clientDeals = deals.filter((d) => dealKindOf(d.Deal_Type) === 'client');
    const platformClosed = deals.filter((d) => dealKindOf(d.Deal_Type) === 'platform' && str(d.Stage) === 'Closed');
    const ags = ctx.agreements || [];
    const refSigned = ags.find((a) => a.kind === 'Referral agreement' && a.state === 'Signed') || null;
    const refAny = ags.filter((a) => a.kind === 'Referral agreement').sort((a, b) => str(b.sent).localeCompare(str(a.sent)))[0] || null;
    const mnda = ags.find((a) => a.kind === 'MNDA' && a.state === 'Signed') || null;
    const slug = slugOf(ctx.linkedin);
    const onSite = ctx.site ? [...new Set([...((slug && ctx.site.slugs.get(slug)) || []), ...((ctx.site.names.get(advisorKey(ctx.name))) || [])])] : null;
    const dealLine = (d) => `${str(d.Deal_Name) || 'Deal'} (${str(d.Stage) || 'no stage'})`;
    const out = [];
    for (const k of ROLE_ORDER) {
      if (!keys.has(k)) continue;
      const R = ROLES[k];
      let state = 'pursued'; let evidence = ''; let label = R.label;
      if (k === 'client') { if (clientDeals.length) { state = 'agreed'; evidence = clientDeals.slice(0, 3).map(dealLine).join('; '); } else evidence = 'No deal in Zoho yet'; }
      else if (k === 'b2b') { if (refSigned) { state = 'agreed'; evidence = 'Referral agreement signed' + (refSigned.completed ? ' ' + ctDay(refSigned.completed) : ''); } else evidence = refAny ? 'Referral agreement: ' + refAny.state : 'No referral agreement sent'; }
      else if (k === 'platform') { if (platformClosed.length) { state = 'agreed'; evidence = platformClosed.map(dealLine).join('; '); } else { const pd = deals.filter((d) => dealKindOf(d.Deal_Type) === 'platform'); evidence = pd.length ? pd.map(dealLine).join('; ') : 'No Platform Provider Agreement deal'; } }
      else if (k === 'employee') { if (mnda) { state = 'agreed'; evidence = 'MNDA signed' + (mnda.completed ? ' ' + ctDay(mnda.completed) : ''); } else evidence = 'No signed MNDA'; if (keys.has('personal')) label = 'Future employee'; }
      else if (k === 'advisor') {
        if (privateAdv) { state = 'agreed'; label = 'Advisor (private)'; evidence = 'Advises privately; never listed on a website'; }
        else if (onSite && onSite.length) { state = 'agreed'; evidence = 'On the ' + onSite.join(' and ') + ' website'; }
        else evidence = onSite ? 'Not on either website yet' : 'The website check did not run in this build';
      } else { state = 'label'; evidence = k === 'introducer' ? 'Expected to introduce us or bring business' : 'Family or well-wisher'; }
      out.push({ key: k, label, state, evidence, weight: R.weight });
    }
    /* what the records show that Relationship Type does not say yet */
    const fixes = [];
    if (clientDeals.length && !keys.has('client')) fixes.push({ role: 'client', text: 'Add Client to Relationship Type', why: 'Deal on record: ' + clientDeals.slice(0, 2).map(dealLine).join('; ') });
    if (refSigned && !keys.has('b2b')) fixes.push({ role: 'b2b', text: 'Add Referral Partner to Relationship Type', why: 'Referral agreement signed' });
    if (platformClosed.length && !keys.has('platform')) fixes.push({ role: 'platform', text: 'Add Platform Provider to Relationship Type', why: 'Platform Provider Agreement closed' });
    if (onSite && onSite.length && !keys.has('advisor')) fixes.push({ role: 'advisor', text: 'Add Advisor to Relationship Type', why: 'Listed on the ' + onSite.join(' and ') + ' website' });
    /* Referral Partner and Platform Provider each need their own deal in Zoho, at any stage (Hemang, Dec 7, 2026); Client
       does not, because Client marks someone we are aiming at, and a need they voiced shows under Possible deals instead.
       Judged on Relationship Type alone: the B2B tag is worked on B2B Today. */
    if (vals.includes('Referral Partner') && !deals.some((d) => dealKindOf(d.Deal_Type) === 'partner')) fixes.push({ role: 'b2bdeal', deal: 'partner', text: 'Create the Reseller/ Referral Partner deal', why: 'Referral Partner is in Relationship Type, and Zoho holds no Reseller/ Referral Partner deal on them or their company at any stage' });
    if (keys.has('platform') && !deals.some((d) => dealKindOf(d.Deal_Type) === 'platform')) fixes.push({ role: 'platformdeal', deal: 'platform', text: 'Create the Platform Provider Agreement deal', why: 'Platform Provider is in Relationship Type, and Zoho holds no Platform Provider Agreement deal on them or their company at any stage' });
    const angles = Math.min(1, out.reduce((n, r) => n + r.weight, 0));
    const qa = ctx.inFN && !out.length;
    return { roles: out, fixes, angles, qa, clientDeals };
  }
  const rolesLine = (roles) => roles.filter((r) => r.key !== 'personal' || roles.length === 1).map((r) => r.label + (r.state === 'pursued' ? ` (${(ROLES[r.key] && ROLES[r.key].todo) || 'not yet agreed'})` : '')).join(' + ');

  const clip = (t, n) => (FR() && FR().lineOf ? FR().lineOf(t, n) : str(t).replace(/\s+/g, ' ').trim().slice(0, n));
  const fmtDayE = (d) => { if (!d) return ''; const x = new Date(d + 'T12:00:00Z'); return x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  /* ---------- one founder, read ---------- */
  function readFounder(f, X, E, today) {
    const zid = f.zoho ? str(f.zoho.id) : null;
    const touches = touchesOf(f, X, today);
    const F = f.facts || {};
    const lastTouch = touches[0] || null;
    const lastIn = touches.find((x) => x.dir !== 'out') || null;
    const lastOut = touches.find((x) => x.dir !== 'in') || null;
    /* the page's one list of meetings held (met_days, on the engine's founder) when the build carries it */
    const meetDays = f.met ? f.met.days.filter((x) => x <= today) : [...new Set([...(F.meetingDays || []), ...touches.filter((x) => x.kind === 'meeting' || x.kind === 'call').map((x) => x.day)])].filter((x) => x <= today).sort();
    const lastMeet = meetDays[meetDays.length - 1] || null;
    const warmth = warmthOf(touches, today);

    /* introductions they made: Introduced By on another contact, or a client deal referred by them */
    const intros = [];
    if (zid) {
      for (const r of X.introsBy.get(zid) || []) intros.push({ day: ctDay(r.Created_Time), who: str(r.Full_Name), company: str(r.Account_Name && r.Account_Name.name ? r.Account_Name.name : r.Account_Name), kind: 'Introduced', id: str(r.id) });
      for (const r of X.referredBy.get(zid) || []) intros.push({ day: ctDay(r.created), who: str(r.account || r.contact), company: str(r.deal), kind: 'Referred a deal', id: str(r.id), deal: r });
    }
    intros.sort((a, b) => str(b.day).localeCompare(str(a.day)));

    /* the referral agreement only: an MNDA is the employee or contractor role's evidence, never a partner step */
    const refAgs = (F.agreements || []).filter((a) => !a.kind || /referral/i.test(str(a.kind)));
    const ag = refAgs.slice().sort((a, b) => str(b.sent).localeCompare(str(a.sent)))[0] || null;
    const signed = refAgs.find((a) => a.state === 'Signed') || null;
    const L = f.linkedinConn || {};
    const com = E.commercial(f);
    const dm = f.liDm || (L.dm || null);
    const declined = (f.liDm && f.liDm.status === 'declined') || (L.dm && L.dm.status === 'declined');
    let stage;
    if (L.fit === 'X' || declined) stage = 'Not a fit';
    else if (meetDays.length) stage = 'Met';
    else if (lastIn && daysBetween(lastIn.day, today) <= 90) stage = 'Two-way';
    else if (lastOut && daysBetween(lastOut.day, today) <= 90) stage = 'Reconnected';
    else stage = 'Known';

    /* Whose move it is. A message from them newer than anything from us is ours to answer; otherwise the newest
       conversation note's Next: clause decides, and the bot writes that clause for exactly this. */
    const msgs = touches.filter((x) => x.kind === 'msg' || x.kind === 'email');
    const newestMsg = msgs[0] || null;
    const inAt = newestMsg && newestMsg.at ? Date.parse(newestMsg.at) : NaN;
    /* Same day: a message from us counts as the reply unless both carry times and ours came first (conversation notes
       carry only the day, Priya Pandit, Dec 7, 2026). */
    const repliedSince = (day) => touches.some((x) => x.day > day && x.dir !== 'in')
      || touches.some((x) => x.day === day && x.dir !== 'in' && x !== newestMsg && !((x.kind === 'msg' || x.kind === 'email') && Number.isFinite(inAt) && x.at && Date.parse(x.at) < inAt));
    /* A LinkedIn message someone reviewed and marked as needing no reply is not owed by date alone (Kuntal Apte). */
    const reviewedNo = (m) => m && m.ch === 'LinkedIn' && [f.liDm, f.linkedinConn && f.linkedinConn.dm].some((dm) => dm && dm.reply_needed === false && dm.status && ctDay(dm.last_in || dm.last) === m.day);
    /* A day they named themselves, read with their own words by the daily drafts job (fn_drafts `sit.wait_until`):
       their message is not a reply owed and there is no next move until that day, unless they have written since the
       draft was made. A step a conversation note says we owe still stands. */
    const dr = zid && X.drafts ? X.drafts.get(zid) || null : null;
    const waitDay = dr && dr.sit && /^\d{4}-\d{2}-\d{2}$/.test(str(dr.sit.wait_until)) ? str(dr.sit.wait_until) : '';
    const wroteSince = Boolean(newestMsg && newestMsg.dir === 'in' && dr && (newestMsg.at ? Date.parse(newestMsg.at) > Date.parse(dr.at) : newestMsg.day > str(dr.at).slice(0, 10)));
    const waiting = waitDay && waitDay > today && !wroteSince ? { until: Date.parse(waitDay + 'T06:00:00Z'), ch: 'wait', day: waitDay } : null;
    /* A teammate said it needs no answer: that message and what came before it, never what they write next. An export's row
       holds the plain UTC date, which can be the day after the one the mark names. */
    const shut = (zid && X.closed && X.closed.get(zid)) || [];
    const noAnswer = (day, at) => { const clock = /T/.test(str(at)); return shut.some((c) => (clock ? c.day > day || (c.day === day && !(Date.parse(at) > c.t)) : daysBetween(c.day, day) <= 1 && !(Number.isFinite(c.t) && day > ctDay(new Date(c.t))))); };
    /* What that message said and which of us it was written to (Hemang, Dec 27, 2026: "They wrote yesterday and nothing has
       gone back" could be a thank-you or a question). From the build's reading of their newest messages, else the WhatsApp
       note, else what the review of the conversation or the note says about it. */
    const wordsOf = (m) => {
      const on = (at) => [ctDay(at), str(at).slice(0, 10)].includes(m.day);
      const tc = zid && X.touch ? X.touch.get(zid) : null;
      const e = tc ? [tc.in, tc.ask].filter((x) => x && x.ch === m.ch && on(x.at)).sort((a, b) => (a.v === 'yes' ? 0 : 1) - (b.v === 'yes' ? 0 : 1))[0] : null;
      const to = (e && e.to) || [];
      if (e && str(e.text).trim()) return { said: str(e.text), to };
      for (const th of m.ch === 'WhatsApp' && X.wa ? X.wa.get(zid) || [] : []) { const x = (th.msgs || []).filter((y) => y.side === 'theirs' && on(y.at) && str(y.t).trim()).pop(); if (x) return { said: str(x.t), to: to.length ? to : [str(th.last_ours_by).split(' ')[0]].filter(Boolean) }; }
      const lid = m.ch === 'LinkedIn' ? [[f.liDm, 'Mack'], [f.linkedinConn && f.linkedinConn.dm, (f.linkedinConn && f.linkedinConn.net) || 'Shruti']].find(([x]) => x && on(x.last_in || x.last)) : null;
      if (lid) return { said: '', about: str(lid[0].note), to: to.length ? to : [lid[1]] };
      /* the message itself, where the build read none for them (somebody the bot counts as one of us), else what a
         conversation note of that day tells of it */
      if (str(m.said).trim()) return { said: clip(plain(m.said), 240), to };
      const nt = zid && m.src === 'Conversation note' ? X.notesFor(zid).find((n) => n.on === m.day && n.kind === 'theirs') : null;
      if (nt) { const said = nt.exact ? (nt.messages || []).filter((y) => !y.ours && !y.unknown).pop() : null; return { said: said ? clip(plain(said.text), 240) : '', about: said ? '' : str(nt.story).replace(/^\s*[A-Za-z]{3,9}\.? \d{1,2}, \d{4}:\s*/, ''), to }; }
      return { said: '', to };
    };
    let owed = null;
    if (!waiting && newestMsg && newestMsg.dir === 'in' && !reviewedNo(newestMsg) && !noAnswer(newestMsg.day, newestMsg.at) && !repliedSince(newestMsg.day) && daysBetween(newestMsg.day, today) <= SET.replyDays) owed = { who: 'ours', why: `They wrote on ${newestMsg.ch} ${newestMsg.day}`, ch: newestMsg.ch, day: newestMsg.day, src: newestMsg.src, at: newestMsg.at || null, ...wordsOf(newestMsg) };
    const noteItem = zid ? (X.noteItems.get(zid) || [])[0] || null : null;
    if (!owed && noteItem) owed = { who: noteItem.direction === 'ours' ? 'ours' : 'theirs', why: 'Conversation note: ' + str(noteItem.next), note: noteItem, day: noteItem.on };
    const liOwed = (f.actions || []).find((a) => a.kind === 'reply' && a.status !== 'Done' && !(a.due && noAnswer(str(a.due), null))) || null;

    const pr = str(f.priority);
    const cadence = SET.cadence[pr] || SET.cadence[''];
    const sinceTouch = lastTouch ? daysBetween(lastTouch.day, today) : null;
    const overdue = sinceTouch == null ? 1 : Math.min(sinceTouch / cadence, 2) / 2;
    const due = sinceTouch == null || sinceTouch >= cadence;

    const fit = L.fit === 'A' ? 1 : L.fit === 'B' ? 0.6 : L.fit === 'C' ? 0.2 : L.fit === 'X' ? 0
      : pr === '1' ? 0.8 : pr === '3' ? 0.6 : pr === '5' ? 0.4 : 0.3;
    const fitAll = Math.min(1, fit + (com.verdict === 'Both' ? 0.1 : 0));
    const FD = X.feed || EMPTY_FEED;
    const mentions = zid ? (FD.mentions.get(zid) || []).filter((x) => x.day <= today) : [];
    const lastMention = mentions[0] || null;
    const commitments = zid ? (FD.commitments.get(zid) || []).slice().sort((a, b) => str(a.day).localeCompare(str(b.day))) : [];
    let callActions = null;
    if (zid) {
      const calls = (X.ff.get(zid) || []).map((x) => ({ day: ctDay(x.at), title: str(x.title), lines: ourCallActions(x.actions) }))
        .filter((x) => x.day && x.day <= today && x.lines.length && daysBetween(x.day, today) <= SET.callActionDays).sort((a, b) => b.day.localeCompare(a.day));
      callActions = calls[0] || null;
    }
    const upcoming = F.upcoming || null;
    const timingWhy = upcoming && daysBetween(today, upcoming) <= 7 ? `Meeting ${upcoming}`
      : L.connected && daysBetween(ctDay(L.connected), today) <= 30 ? 'Connected on LinkedIn in the last 30 days'
        : lastMeet && daysBetween(lastMeet, today) <= 14 ? `Met ${lastMeet}`
          : noteItem && noteItem.on && daysBetween(noteItem.on, today) <= 7 ? 'Conversation note this week'
            : lastMention && daysBetween(lastMention.day, today) <= SET.mentionDays ? `Team discussed on ${lastMention.src} ${fmtDayE(lastMention.day)}` : null;
    const acc = zid && X.accountOf ? X.accountOf.get(zid) : null;
    const seenDeal = new Set();
    const deals = [...((zid && X.dealsByContact && X.dealsByContact.get(zid)) || []), ...((acc && X.dealsByAccount && X.dealsByAccount.get(acc)) || [])].filter((x) => { const k = str(x.id); if (seenDeal.has(k)) return false; seenDeal.add(k); return true; });
    const RO = rolesOf(f.zoho, { deals, agreements: (f.activities || []).filter((a) => a.agreement).map((a) => a.agreement), site: X.site || null,
      b2bTagged: Boolean(f.zoho && E.isB2BTagged && E.isB2BTagged(f.zoho)), linkedin: f.linkedin || (f.zoho && f.zoho.LinkedIn), name: f.name, inFN: Boolean(f.inFN) });
    const owedV = owed ? (owed.who === 'ours' ? 1 : 0) : 0.5;
    const needs = (zid && X.signals && X.signals.byZid.get(zid)) || [];
    const urgent = needs.filter((x) => !x.covered && x.last && daysBetween(ctDay(x.last), today) != null && daysBetween(ctDay(x.last), today) <= SET.urgencyDays)
      .sort((a, b) => (a.implied ? 1 : 0) - (b.implied ? 1 : 0) || str(b.last).localeCompare(str(a.last)))[0] || null;
    const urgencyV = urgent ? (urgent.implied ? SET.impliedUrgency : 1) : 0;
    const W = SET.weights;
    const roleToAgree = RO.roles.some((x) => x.state === 'pursued');
    const lev = stage === 'Met' && roleToAgree ? LEVERAGE['Met, role to agree'] : (LEVERAGE[stage] || 0.3);
    const score = Math.round(100 * (W.owed * owedV + W.stage * lev + W.fit * fitAll + W.overdue * overdue + W.timing * (timingWhy ? 1 : 0) + W.urgency * urgencyV + W.angles * RO.angles));
    const dormant = (sinceTouch == null || sinceTouch >= SET.dormantDays) && (['A', 'B'].includes(L.fit) || pr === '1');
    /* Dec 8, 2026 (Hemang, after the Sushil & TT call): how they reacted, read by Claude in the daily run from their own
       words (fn_drafts mood), and a 1-day pause after we write. Unhappy holds the next move; happy ranks a little higher;
       anyone we wrote to in the last day with nothing back rests. A reply owed is never held or rested. */
    const mood = dr && ['happy', 'neutral', 'unhappy'].includes(dr.mood) ? { key: dr.mood, quote: str(dr.mood_quote), day: str(dr.mood_date) } : null;
    const lastSent = touches.find((x) => x.dir === 'out' && (x.kind === 'msg' || x.kind === 'email')) || null;
    const sentMs = lastSent ? (lastSent.at ? Date.parse(lastSent.at) : Date.parse(lastSent.day + 'T12:00:00Z')) : NaN;
    const nowMs = Math.min(Date.now(), Date.parse(today + 'T23:59:59-06:00'));
    const resting = Number.isFinite(sentMs) && nowMs - sentMs < SET.pauseHours * 3600e3 && !(newestMsg && newestMsg.dir === 'in' && newestMsg.day >= lastSent.day && newestMsg !== lastSent)
      ? { until: sentMs + SET.pauseHours * 3600e3, ch: lastSent.ch } : null;
    const held = Boolean(mood && mood.key === 'unhappy');
    const scoreM = Math.min(100, score + (mood && mood.key === 'happy' ? SET.happyBoost : 0));

    return { f, zid, name: f.name, company: f.company, owner: f.owner || null, priority: pr, touches, lastTouch, lastIn, lastOut, meetDays, lastMeet,
      warmth, intros, agreement: ag, signed, stage, owed, liOwed, noteItem, cadence, sinceTouch, due, fit: L.fit || null, commercial: com,
      score: scoreM, mood, resting: resting || waiting, held, dormant, upcoming, timingWhy, dm, mentions, lastMention, commitments, callActions, urgent,
      roles: RO.roles, roleFixes: RO.fixes, angles: RO.angles, needsRole: RO.qa, deals, clientDeals: RO.clientDeals, declined: Boolean(declined),
      talk: dr && ['business', 'personal', 'none'].includes(dr.talk) ? { key: dr.talk, day: /^\d{4}-\d{2}-\d{2}$/.test(str(dr.talk_date)) ? str(dr.talk_date) : null } : null };
  }

  /* ---------- actions ---------- */
  const fmtDay = (d) => { if (!d) return ''; const x = new Date(d + 'T12:00:00Z'); return x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  /* the next conversation, asked about the role they hold, first role in ROLE_ORDER wins */
  const TALK = {
    client: 'Book the next conversation: how the work is going and what they need next',
    b2b: 'Book the next conversation and ask who they know that we could help',
    platform: 'Book the next conversation about the platform partnership',
    employee: 'Book the next conversation about working together',
    introducer: 'Book the next conversation and ask who they could introduce us to',
    advisor: 'Book time for their advice on what we are working on',
    vendor: 'Check in on what we buy from them and whether it still fits',
    personal: 'Catch up: a personal conversation, no ask',
  };
  /* what the records suggest a person with no role might be: never set, only said, for the team to decide */
  function roleHint(r) {
    const c = [];
    const L = r.f.linkedinConn || {};
    if (r.clientDeals && r.clientDeals.length) c.push('a deal on record suggests Client');
    if (r.commercial && r.commercial.verdict === 'Client') c.push('the records read as a likely client');
    else if (r.commercial && r.commercial.verdict === 'Partner') c.push('the records read as a likely referral partner');
    else if (r.commercial && r.commercial.verdict === 'Both') c.push('the records read as a likely client and referral partner');
    if (L.type) c.push(`graded on LinkedIn as ${L.type}${L.fit ? ' (' + L.fit + ')' : ''}`);
    if (r.intros && r.intros.length) c.push(`${r.intros.length} introduction${r.intros.length === 1 ? '' : 's'} on record suggests Introducer`);
    return c.length ? 'What the records suggest: ' + c.join('; ') + '.' : 'Nothing on record suggests a role; ask the teammate who vouches for them.';
  }
  function actionsOf(r, E, today) {
    const out = [];
    const f = r.f;
    const add = (o) => out.push(Object.assign({ r, owner: r.owner, reasons: [] }, o));
    /* commitments: something we owe, oldest first */
    if (r.owed && r.owed.who === 'ours' && !r.owed.note) {
      const n = daysBetween(r.owed.day, today);
      add({ group: 'commit', type: 'Reply owed', key: 'reply:' + r.zid + ':' + r.owed.day, text: r.owed.ch === 'Chat screenshot' ? 'Reply to their message (from a chat screenshot)' : `Reply on ${r.owed.ch}`, why: `They wrote ${n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'} (${fmtDay(r.owed.day)})${r.owed.said ? `: “${clip(r.owed.said, 140)}”` : r.owed.about ? `. ${clip(r.owed.about, 160)}` : ' and nothing has gone back. What they wrote is not on record here'}`, said: r.owed.said || '', by: r.owed.to || [], at: r.owed.at || null, day: r.owed.day, age: n, reasons: [r.owed.ch, r.owed.src], skip: r.zid ? `reply:z:${r.zid}:${r.owed.day}` : null });
    } else if (r.liOwed) {
      add({ group: 'commit', type: 'Reply owed', key: 'lireply:' + r.zid, text: 'Reply on LinkedIn from ' + (r.liOwed.owner || 'Mack') + '’s account', why: r.liOwed.text + (((f.liDm && r.liOwed.owner === 'Mack' && f.liDm.note) || '') ? '. ' + clip(f.liDm.note, 160) : ''), by: [r.liOwed.owner || 'Mack'], day: r.liOwed.due || null, next: r.liOwed.next, age: r.liOwed.overdueDays || 0, reasons: ['LinkedIn export, reviewed'], skip: r.zid && r.liOwed.due ? `reply:z:${r.zid}:${r.liOwed.due}` : null });
    }
    /* The notes engine names its priorities in lower case (urgent, soon). This test compared them capitalized until
       Dec 10, 2026, so a step a note says we owe never reached the queue. */
    const notePri = r.noteItem ? str(r.noteItem.priority).toLowerCase() : '';
    if (r.noteItem && r.noteItem.direction === 'ours' && ['urgent', 'soon'].includes(notePri)) {
      add({ group: 'commit', type: 'We owe a step', key: 'note:' + r.noteItem.id, text: str(r.noteItem.next), why: `From the conversation note of ${fmtDay(r.noteItem.on)}`, age: r.noteItem.age || daysBetween(r.noteItem.on, today) || 0, day: r.noteItem.on, skip: r.zid ? `said:z:${r.zid}:n${r.noteItem.on}` : null, reasons: [notePri === 'urgent' ? 'Urgent' : 'Soon', 'Chief of Staff note'] });
    }
    for (const a of f.actions || []) {
      if (a.status === 'Done') continue;
      if (a.category === 'Prepare for a meeting' && a.status === 'Due soon') add({ group: 'commit', type: 'Prepare', key: a.key, text: a.text, why: 'Read their brief: last touches, open asks and the call summary', age: 0, reasons: ['Meeting ' + fmtDay(a.due)] });
      else if (a.category === 'Zoho task' && a.status === 'Overdue' && !a.stale) add({ group: 'commit', type: 'Zoho task', key: a.key, text: a.text, why: `Overdue ${a.overdueDays} days in Zoho`, by: [a.owner].filter(Boolean), age: a.overdueDays || 0, reasons: [a.owner ? 'Named: ' + a.owner : 'Zoho task'] });
      else if (['Record a meeting outcome', 'Log a meeting in Zoho'].includes(a.category) && !(a.overdueDays > 30)) add({ group: 'fix', type: 'Fix in Zoho', key: a.key, text: a.text, why: a.next, age: a.overdueDays || 0, reasons: [a.category] });
      else if (a.category === 'Fix in Zoho') add({ group: 'fix', type: 'Fix in Zoho', key: a.key, text: a.text, why: a.next, age: 0, reasons: ['Data quality'] });
    }
    /* what the records show that Relationship Type does not say yet. People with no role at all are one bulk clean-up
       (`needsRole` on the page), and needs someone voiced live under Possible deals, so neither repeats here. */
    for (const x of r.roleFixes || []) add({ group: 'fix', type: 'Fix in Zoho', key: 'rolefix:' + r.zid + ':' + x.role, text: x.text, why: x.why, age: 0, reasons: ['Relationship Type'], deal: x.deal || null });
    for (const c of r.commitments || []) {
      if (c.due && c.due > addDays(today, 1)) continue; /* for a day that has not come: on the list from the day before */
      const n = c.day ? daysBetween(c.day, today) : 0;
      /* an open promise more than a month old is usually done and never closed in the bot: ask, don't chase */
      if (n > SET.staleCommitDays) { add({ group: 'fix', type: 'Close in Chief of Staff', key: 'cos:' + c.id, text: c.text, why: `Still open in the Chief of Staff since ${fmtDay(c.day)} (${n} days). If it is done, close it in the bot; if not, it is overdue`, age: n, reasons: ['Chief of Staff commitment'] }); continue; }
      add({ group: 'commit', type: 'We promised', key: 'cos:' + c.id, text: c.text, why: `${c.owner ? c.owner + ' promised' : 'Promised'} ${c.day ? fmtDay(c.day) + (n > 1 ? `, ${n} days ago` : '') : ''}${c.quote ? `: “${c.quote.slice(0, 140)}”` : ''}`, age: n || 0, day: c.day || null, by: [c.owner].filter(Boolean), skip: `promise:${str(c.id).replace(/[^A-Za-z0-9_-]/g, '')}`, reasons: ['Chief of Staff commitment, open'] });
    }
    if (r.agreement && r.agreement.state === 'Out for signature') {
      const wd = weekdaysBetween(ctDay(r.agreement.sent), today);
      if (wd >= SET.chaseWeekdays) add({ group: 'commit', type: 'Chase signature', key: 'chase:' + r.zid, text: 'Chase the referral agreement signature', why: `Sent ${fmtDay(ctDay(r.agreement.sent))}, ${wd} weekdays ago, not signed`, age: wd, reasons: ['Zoho Sign'] });
    }
    if (r.lastMeet) {
      const gap = daysBetween(r.lastMeet, today);
      const after = r.touches.some((x) => x.day > r.lastMeet && x.dir !== 'in');
      const ca = r.callActions && r.callActions.day === r.lastMeet ? r.callActions.lines : null;
      if (!after && gap >= SET.followUpMin && gap <= SET.followUpMax) add({ group: 'commit', type: 'Follow up', key: 'fu:' + r.zid + ':' + r.lastMeet, text: `Follow up the meeting of ${fmtDay(r.lastMeet)}`, why: `${gap} days since the meeting and nothing has gone to them since`, next: ca ? 'From the call: ' + ca.slice(0, 4).join('; ') : undefined, age: gap, reasons: ['Meeting held'] });
    }

    /* the best next move, one per person, only when nothing above is owed to them. Before a meeting the move builds the
       relationship; after one it follows the role they are pursued for (Hemang, Dec 7, 2026). */
    if (!out.some((a) => a.group === 'commit') && !r.f.dnc && r.stage !== 'Not a fit' && !r.held && !r.resting) {
      const move = (type, text, why, group, extra) => add(Object.assign({ group: group || 'advance', type, key: 'move:' + r.zid + ':' + type, text, why, age: 0, score: r.score, move: true, reasons: reasonChips(r) }, extra || {}));
      const quiet = r.sinceTouch == null ? 'no contact on record' : `last contact ${r.sinceTouch} days ago (${r.lastTouch.ch})`;
      const theirMove = r.owed && r.owed.who === 'theirs';
      const ca = r.callActions;
      const roleOf = (k) => (r.roles || []).find((x) => x.key === k) || null;
      const met = `Met ${r.meetDays.length} time${r.meetDays.length === 1 ? '' : 's'}, last ${fmtDay(r.lastMeet)}`;
      if (ca && !r.touches.some((x) => x.day > ca.day && x.dir !== 'in')) {
        add({ group: 'advance', type: 'From the call', key: 'call:' + r.zid + ':' + ca.day, text: ca.lines[0], why: `Our side's action items from the call of ${fmtDay(ca.day)}${ca.lines.length > 1 ? ` (${ca.lines.length} in all)` : ''}; nothing has gone to them since. Proposed from the recording, not a promise on record`, next: ca.lines.length > 1 ? ca.lines.slice(1, 5).join('; ') : undefined, age: 0, score: r.score, move: true, reasons: ['Fireflies action items', ...reasonChips(r)] });
      } else if (r.stage === 'Met') {
        const b2b = roleOf('b2b'); const plat = roleOf('platform'); const emp = roleOf('employee'); const adv = roleOf('advisor');
        let done = false;
        const go = (...a) => { move(...a); done = true; };
        if (b2b) {
          if (r.intros.length && r.due) go('Thank and ask', 'Thank them for the introduction, tell them how it went, and ask who else they know', `${r.intros.length} introduction${r.intros.length === 1 ? '' : 's'} on record; ${quiet}`, 'warm');
          else if (b2b.state === 'agreed' && !r.intros.length && !(r.sinceTouch != null && r.sinceTouch < 14)) { const since = r.signed ? daysBetween(ctDay(r.signed.completed || r.signed.sent), today) : null; go('Activate', 'Ask for a first introduction: name the kind of client you want to meet', `Referral agreement signed${since != null ? ' ' + since + ' days ago' : ''}, no introduction yet; ${quiet}`); }
          else if (b2b.state === 'pursued' && r.agreement && /expired/i.test(str(r.agreement.state))) go('Re-send agreement', 'Re-send the referral agreement in Zoho Sign', 'Their agreement expired unsigned');
          else if (b2b.state === 'pursued' && !r.agreement) go('Send agreement', 'Send the referral agreement', `${met}; Referral Partner in Relationship Type, no agreement sent`);
        }
        if (!done && plat && plat.state === 'pursued') go('Platform agreement', /No Platform Provider/.test(plat.evidence) ? 'Open the Platform Provider Agreement deal in Zoho' : 'Move the Platform Provider Agreement deal to Closed', `${met}; Platform Provider in Relationship Type. ${plat.evidence}`);
        if (!done && emp && emp.state === 'pursued') go('Send the MNDA', 'Send the MNDA in Zoho Sign', `${met}; ${emp.label} in Relationship Type, no signed MNDA`);
        if (!done && adv && adv.state === 'pursued' && /Not on either website/.test(adv.evidence)) go('Confirm advisor', 'Add them to the Advisors page of the website, or mark them Private Advisor in Zoho', `${met}; Advisor in Relationship Type but not listed on either website`);
        if (!done && r.needsRole) go('Set their role', 'Set how they help in Relationship Type, then take the next step for that role', `${met}, but Founder Network is their only value. ${roleHint(r)}`);
        if (!done && (r.due || (r.sinceTouch != null && r.sinceTouch >= 21))) {
          const k = (r.roles || []).map((x) => x.key).find((x) => TALK[x]);
          move('Book the next talk', k ? TALK[k] : 'Book the next conversation', `${met}; ${quiet}`);
        }
      } else switch (r.stage) {
        case 'Two-way':
          if (!theirMove) move('Ask for a meeting', 'Ask for a first meeting: 20 minutes, a call or a coffee', `Talking (${r.lastIn ? r.lastIn.ch + ' ' + fmtDay(r.lastIn.day) : 'two-way'}) but never met`);
          break;
        case 'Reconnected':
          if (r.lastOut && daysBetween(r.lastOut.day, today) >= SET.nudgeDays) move('Nudge', 'Send a short nudge on a different channel', `We wrote ${fmtDay(r.lastOut.day)} on ${r.lastOut.ch}; no reply since`, 'warm');
          break;
        case 'Known':
          if (r.due) move('Reconnect', 'Reconnect: a personal note, no ask', quiet === 'no contact on record' ? 'No contact on record' : quiet.replace(/^last/, 'Last'), 'warm');
          break;
        default: break;
      }
    }
    return out;
  }
  function reasonChips(r) {
    const c = [];
    if (r.owed && r.owed.who === 'ours') c.push('Our move');
    if (r.mood && r.mood.key === 'happy') c.push('Reacted well');
    if (r.fit) c.push('LinkedIn grade ' + r.fit);
    else if (r.priority) c.push('P' + r.priority);
    if (r.dormant) c.push(r.sinceTouch == null ? 'Never contacted' : `Dormant ${r.sinceTouch} days`);
    else if (r.due) c.push('Due: every ' + r.cadence + ' days');
    if (r.urgent) c.push(`${r.urgent.implied ? 'Implied' : 'Asked for'} ${str(r.urgent.need).slice(0, 60)}, ${fmtDay(ctDay(r.urgent.last))}`);
    if (r.timingWhy) c.push(r.timingWhy);
    if ((r.roles || []).length) c.push(rolesLine(r.roles));
    if (r.lastMention && r.timingWhy && !/^Team discussed/.test(r.timingWhy) && daysBetween(r.lastMention.day, r.lastTouch ? r.lastTouch.day : r.lastMention.day) >= 0) c.push(`Mentioned on ${r.lastMention.src} ${fmtDay(r.lastMention.day)}`);
    c.push(r.warmth.band + ' ' + r.warmth.score);
    return c;
  }

  /* ---------- Mack stepping back in on a B2B handoff ---------- */
  /* Someone Mack vouches for who is also in the B2B campaign is worked by Shruti. Mack steps back in on silence only:
     our last message unanswered for two weeks, or nothing from them for a month after they had been talking, either
     within the last 120 days; older silence is a dormant relationship, counted apart (`dormantHandoff`). A no-show
     can't be read yet, because Zoho meetings have no no-show status. */
  function stepInOf(r, today) {
    const S = SET.stepIn; const out = [];
    const lo = r.lastOut; const li = r.lastIn;
    if (lo && (!li || lo.day > li.day)) { const n = daysBetween(lo.day, today); if (n >= S.unanswered && n <= S.window) out.push(`Our last message (${lo.ch}, ${fmtDay(lo.day)}) unanswered for ${n} days`); }
    if (li) { const n = daysBetween(li.day, today); if (n > S.noTwoWay && n <= S.window) out.push(`Nothing from them for ${n} days (last ${li.ch}, ${fmtDay(li.day)})`); }
    return out;
  }

  /* ---------- possible deals not in Zoho ---------- */
  /* A client role with no deal, or buying talk in a conversation note about them in the last 90 days with no open client
     deal. Recorded calls are not read for this: a call summary covers everyone on the call, and on Dec 7, 2026 most of
     its matches were a partner's deal or our own pipeline review, not the person buying. Buying talk is matched on
     words, so each one quotes the line it came from to be checked. */
  /* phrases about buying work, not the bare words: "proposal" alone matched meeting-time proposals and task proposals */
  /* ---------- possible deals: the daily review (scripts/deal_signals.mjs) ---------- */
  /* Needs Founder Network people voiced or implied in the last 90 days, found once a day by a Claude review of calls, their
     own emails and messages, the team's Telegram, conversation notes and Zoho meeting descriptions, each with their own words
     quoted and checked against the deals open in Zoho at review time. Rows: kind need (per person), unmatched (a need on a
     call nobody could be tied to) and run (what was reviewed). Never matched on words in the page. */
  const OPEN_STAGE = /^(identify|discovery|engagement brief|proposals?|hold|warm up)$/i;
  function signalIndex(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const run = list.find((x) => x && x.kind === 'run') || null;
    const byZid = new Map();
    for (const x of list) if (x && x.kind === 'need' && x.zid) { const k = str(x.zid); if (!byZid.has(k)) byZid.set(k, []); byZid.get(k).push(x); }
    for (const v of byZid.values()) v.sort((a, b) => str(b.last).localeCompare(str(a.last)));
    return { run, byZid, unmatched: list.filter((x) => x && x.kind === 'unmatched') };
  }
  /* one row per need still without an open deal, plus the ones a deal covers; a client deal created since the review is
     named on the row, because the review could not have weighed it */
  function dealSignalsOf(r, S, today) {
    const list = (r.zid && S.byZid.get(r.zid)) || [];
    if (!list.length) return { open: [], covered: [] };
    const runDay = S.run ? ctDay(S.run.at) : null;
    const since = (r.clientDeals || []).filter((d) => OPEN_STAGE.test(str(d.Stage)) && runDay && ctDay(d.Created_Time) && ctDay(d.Created_Time) >= runDay);
    const age = (x) => (x.last ? daysBetween(ctDay(x.last), today) : null);
    const open = list.filter((x) => !x.covered && (age(x) == null || age(x) <= SET.dealSignalDays)).map((x) => ({ r, sig: x, newDeal: since.length ? since[0] : null }));
    const covered = list.filter((x) => x.covered).map((x) => ({ r, sig: x }));
    return { open, covered };
  }

  /* ---------- suggested for Founder Network ---------- */
  /* Mack's or Shruti's LinkedIn connections who are not in Founder Network yet, suggested when the record shows a real
     relationship (Hemang, Dec 7, 2026): 5 or more messages from them and 3 or more replies from us, a recorded call, or a
     recommendation either way. Pleasantries alone never reach those counts. Left out: anyone already Founder Network or in
     the B2B campaign, Do Not Contact, Priority 9 or 11, our own team, and grade X. */
  const SUGGEST = { theirs: 5, ours: 3 };
  /* exclude(x) → a reason to leave someone out (a teammate, a client), or null. Left-out people are counted by reason. */
  function suggestions({ networks, twoway, liDm, today, exclude }) {
    const bySlug = new Map();
    for (const [net, rows] of networks) {
      for (const c of rows || []) {
        const slug = slugOf(c.url); if (!slug) continue;
        if (['fn', 'b2b'].includes(c.crm) || c.dnc === true || ['9', '11', '33'].includes(str(c.priority)) || c.insider || c.fit === 'X') continue;
        let dm = c.dm; if (typeof dm === 'string') { try { dm = JSON.parse(dm); } catch (e) { dm = null; } }
        let ties = c.ties; if (typeof ties === 'string') { try { ties = JSON.parse(ties); } catch (e) { ties = []; } }
        const x = bySlug.get(slug) || { slug, url: str(c.url), name: str(c.name).split(',')[0].trim(), title: str(c.position), company: str(c.company), nets: [], zid: null, crm: c.crm || null, fit: c.fit || null, theirs: 0, ours: 0, calls: 0, recs: [], src: [], lastDay: null };
        if (!x.nets.includes(net)) x.nets.push(net);
        if (!x.zid && c.zoho_id) x.zid = str(c.zoho_id);
        const seen = (d) => { const v = ctDay(d); if (v && v <= today && (!x.lastDay || v > x.lastDay)) x.lastDay = v; };
        const count = (a, b, label, last) => { if (a + b <= 0) return; if (a > x.theirs || b > x.ours) { x.theirs = Math.max(x.theirs, a); x.ours = Math.max(x.ours, b); } x.src.push(`${label}: ${a} from them, ${b} from us`); seen(last); };
        if (dm) count(Number(dm.n_in) || 0, Number(dm.n_out) || 0, `${net}'s LinkedIn (reviewed)`, dm.last || dm.last_in);
        for (const t of twoway.get(slug) || []) if (str(t.who).toLowerCase() === net.toLowerCase()) count(Number(t.n_in) || 0, Number(t.n_out) || 0, `${net}'s LinkedIn`, t.last_in);
        const ld = x.zid && liDm ? liDm.get(x.zid) : null;
        if (ld) count(Number(ld.theirs) || 0, Number(ld.ours) || 0, "Mack's LinkedIn (reviewed)", ld.last_in);
        if (Number(c.calls) > 0) { x.calls = Math.max(x.calls, Number(c.calls)); seen(c.last_call); }
        for (const t of Array.isArray(ties) ? ties : []) if (/recommend/i.test(str(t)) && !x.recs.includes(`${t} (${net})`)) x.recs.push(`${t} (${net})`);
        bySlug.set(slug, x);
      }
    }
    const out = []; const left = {};
    for (const x of bySlug.values()) {
      const no = exclude ? exclude(x) : null;
      if (no) { left[no] = (left[no] || 0) + 1; continue; }
      const why = [];
      if (x.theirs >= SUGGEST.theirs && x.ours >= SUGGEST.ours) why.push(`${x.theirs} messages from them, ${x.ours} replies from us`);
      if (x.calls > 0) why.push(`${x.calls} recorded call${x.calls === 1 ? '' : 's'}`);
      if (x.recs.length) why.push(x.recs.join('; '));
      if (!why.length) continue;
      out.push(Object.assign(x, { why, zohoStep: x.zid ? 'In Zoho: add Founder Network to Relationship Type' : 'Not in Zoho: add them as Founder Network' }));
    }
    /* the most reasons first, then whoever we heard from most recently, so live relationships lead old threads */
    out.sort((a, b) => b.why.length - a.why.length || str(b.lastDay).localeCompare(str(a.lastDay)) || (b.theirs + b.ours) - (a.theirs + a.ours));
    out.left = left;
    return out;
  }

  /* ---------- the queue: one engine, one order ---------- */
  function queueOf(actions) {
    /* by kind first (a reply or a meeting about to happen outranks a stale task). Replies are newest first, as on My day and
       the B2B tab (Hemang, Dec 27, 2026: oldest first put a message of 97 days ago at the top of this tab); the rest are
       oldest first. Someone who has gone quiet owes us an answer, not we them, so stepping back in comes after what is owed. */
    const RANK = { 'Reply owed': 0, Prepare: 1, 'We owe a step': 2, 'We promised': 2.5, 'Follow up': 3, 'Chase signature': 4, 'Zoho task': 5, 'Step in': 8 };
    const commits = actions.filter((a) => a.group === 'commit').sort((a, b) => (RANK[a.type] ?? 9) - (RANK[b.type] ?? 9) || (a.type === 'Reply owed' ? (a.age || 0) - (b.age || 0) : (b.age || 0) - (a.age || 0)));
    const owed = commits.filter((a) => a.type !== 'Step in');
    /* Mack, Dec 7, 2026: "founder with client is the best one to approach, then founder with partner". Clients are
       harder to reach than partners, so they lead; inside each tier the score decides. */
    const tier = (a) => { const ks = new Set(((a.r && a.r.roles) || []).map((x) => x.key)); return ks.has('client') ? 0 : ks.has('b2b') ? 1 : 2; };
    const moves = actions.filter((a) => a.group === 'advance' || a.group === 'warm')
      .sort((a, b) => tier(a) - tier(b) || (b.score || 0) - (a.score || 0) || (a.group === 'advance' ? -1 : 1) - (b.group === 'advance' ? -1 : 1) || str(a.r.name).localeCompare(str(b.r.name)));
    const fixes = actions.filter((a) => a.group === 'fix');
    /* Commitments first. Then the strongest moves, keeping room for dormant strong fits the team would not pick on its
       own: reconnecting a dormant strong tie is among the best-supported moves in the research. */
    /* At least `minMoves` places always go to next moves, so a long list of replies never hides the founders worth
       reaching out to; the commitments are all still listed. */
    const room = Math.max(SET.minMoves, SET.queueCap - owed.length);
    let shown = moves.slice(0, room);
    const dormant = moves.filter((a) => a.r.dormant && !shown.includes(a)).slice(0, Math.max(0, SET.keepDormant - shown.filter((a) => a.r.dormant).length));
    if (dormant.length && room >= SET.keepDormant) shown = [...shown.slice(0, room - dormant.length), ...dormant];
    const top = [...owed, ...shown];
    const rest = moves.filter((a) => !shown.includes(a));
    return { commits, owed, moves, shown, top, rest, fixes };
  }

  /* ---------- weeks: the lead measures ---------- */
  function weekMeasures(rows, today, X) {
    const mon = mondayOf(today);
    const wk = (from, to) => {
      const inR = (d) => d && d >= from && d <= to;
      const touched = rows.filter((r) => r.touches.some((x) => x.dir !== 'in' && inR(x.day)));
      const twoWay = rows.filter((r) => r.touches.some((x) => x.dir !== 'out' && inR(x.day)));
      const meetings = rows.flatMap((r) => r.meetDays.filter(inR).map((day) => ({ r, day })));
      const intros = rows.flatMap((r) => r.intros.filter((i) => inR(i.day)).map((i) => Object.assign({ r }, i)));
      return { from, to, touched, twoWay, meetings, intros };
    };
    const days = [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
    const per = (fn) => days.map((d) => (d > today ? null : fn(d)));
    const history = [];
    for (let i = SET.trendWeeks - 1; i >= 0; i -= 1) {
      const from = addDays(mon, -7 * i); const to = i ? addDays(from, 6) : today;
      const w = wk(from, to);
      history.push({ from, current: i === 0, touched: w.touched.length, twoWay: w.twoWay.length, meetings: w.meetings.length, intros: w.intros.length });
    }
    return {
      history,
      thisWeek: wk(mon, today),
      lastWeek: wk(addDays(mon, -7), addDays(mon, -1)),
      days,
      daily: {
        touched: per((d) => rows.filter((r) => r.touches.some((x) => x.dir !== 'in' && x.day === d)).length),
        twoWay: per((d) => rows.filter((r) => r.touches.some((x) => x.dir !== 'out' && x.day === d)).length),
        meetings: per((d) => rows.filter((r) => r.meetDays.includes(d)).length),
        intros: per((d) => rows.reduce((n, r) => n + r.intros.filter((i) => i.day === d).length, 0)),
      },
      booked: rows.filter((r) => r.upcoming && daysBetween(today, r.upcoming) <= 14).sort((a, b) => a.upcoming.localeCompare(b.upcoming)),
    };
  }

  /* ---------- pace against the scorecard ---------- */
  /* working days after today, the last one included, as Path to target and the 90-day card count them; holidays left out
     when the page's own list is there (CC_RULES.daysOff) */
  const workLeft = (today, end) => (today >= end ? 0 : typeof CC_RULES !== 'undefined' && CC_RULES.workdays ? CC_RULES.workdays(addDays(today, 1), end) : Math.max(0, weekdaysBetween(today, end)));
  function paceOf(targets, today, end) {
    const left = workLeft(today, end);
    return (targets || []).map((t) => {
      const gap = t.actual == null ? null : Math.max(0, t.target - t.actual);
      const expected = t.expected != null ? Math.round(t.expected) : null;
      const behind = expected != null && t.actual != null ? Math.max(0, expected - t.actual) : null;
      return Object.assign({}, t, { gap, expectedR: expected, behind, left, perDay: gap != null && left ? gap / left : null });
    });
  }

  /* ---------- network health ---------- */
  function healthOf(rows) {
    const tiers = ['1', '3', '5', '99', ''].map((p) => {
      const mine = rows.filter((r) => r.priority === p);
      const within = mine.filter((r) => !r.due);
      return { p, label: p === '99' ? 'Signed partners (P99)' : p ? 'Priority ' + p : 'No priority', cadence: SET.cadence[p] || SET.cadence[''], n: mine.length, within, due: mine.filter((r) => r.due) };
    }).filter((t) => t.n);
    const bands = ['Warm', 'Cooling', 'Cold'].map((b) => ({ band: b, list: rows.filter((r) => r.warmth.band === b) }));
    const dormant = rows.filter((r) => r.dormant).sort((a, b) => (b.sinceTouch == null ? 1e9 : b.sinceTouch) - (a.sinceTouch == null ? 1e9 : a.sinceTouch));
    return { tiers, bands, dormant };
  }

  /* ---------- one call builds the page's model ---------- */
  const ownerKeyOf = (o) => { const t = str(o).trim().split(/\s+/)[0].toLowerCase(); return SET.owners.find((x) => x.toLowerCase() === t) || null; };
  /* scope (Mack, Dec 6, 2026 call): who is in the Founder Network, split by the B2B campaign. 'fn' is Founder Network only
     (the default: the B2B people are worked by Shruti on B2B Today), 'b2b' the Founder Network people also in the B2B
     campaign, 'all' both. */
  const SCOPES = ['fn', 'b2b', 'all'];
  /* talks (Hemang, Dec 30, 2026): only the people it says yes to, by where we talk with them (ways.js); what is counted for
     the whole network, the scorecard's meetings and Mack's review for Quality Assurance, never goes through it */
  function build({ model, d, today, E, notesApi, owner, role, scope, talks }) {
    const X = indexes(d, notesApi);
    X.signals = signalIndex(d.deal_signals);
    const sc = SCOPES.includes(scope) ? scope : 'fn';
    const live = (f) => f.zoho && !f.dnc && !['9', '11', '33'].includes(String(f.priority || ''));
    const pool = model.all || model.founders;
    const fnOnlyAll = pool.filter((f) => live(f) && !E.isB2BTagged(f.zoho));
    const b2bAll = pool.filter((f) => live(f) && f.inFN && E.isB2BTagged(f.zoho));
    /* Signed partners (Priority 99) are hidden on the classic views but are exactly who the activation work is about,
       so they are in scope here; B2B-tagged people stay out unless the scope asks for them, and Priority 9 and 11 stay out. */
    const people = sc === 'fn' ? fnOnlyAll : sc === 'b2b' ? b2bAll : [...fnOnlyAll, ...b2bAll];
    const roster = new Map();
    for (const t of d.fn_tg_people || []) if (t.zoho_id) { const p = normName(t.name).split(' '); if (p.length >= 2) { const k = nameKeyOf(p[0], p[p.length - 1]); if (k) { const z = str(t.zoho_id); if (!roster.has(z)) roster.set(z, []); roster.get(z).push(k); } } }
    /* the feed is indexed for every Founder Network person in or out of the B2B campaign, whatever the scope, so the lists
       that ignore the scope chips (Founder Network + Client, the step-in list) read the same history */
    X.feed = feedIndex(d.cos_feed, [...fnOnlyAll, ...b2bAll].map((f) => { const zid = str(f.zoho.id); return { zid, keys: [nameKeyOf(f.zoho.First_Name || str(f.name).split(' ')[0], f.zoho.Last_Name || str(f.name).split(' ').slice(-1)[0]), ...(roster.get(zid) || [])].filter(Boolean) }; }));
    /* someone the team tagged Founder_Network or named on Telegram who does not hold Founder Network in Relationship Type:
       still worked from this page, and counted apart, so the network's size is the same number here, on the Overview and in
       the scorecard (Hemang, Dec 24, 2026) */
    const notMarked = (r) => !r.f.inFN;
    const all = people.map((f) => { const r = readFounder(f, X, E, today); if (E.isB2BTagged(f.zoho)) { r.handoff = true; r.stepIn = stepInOf(r, today); } return r; });
    for (const r of all) r.ownerKey = ownerKeyOf(r.owner);
    /* Mack's review covers every Founder Network person not handed over to B2B, whatever the scope chip says */
    const readOf = new Map(all.map((r) => [r.f, r]));
    const everyFN = fnOnlyAll.map((f) => readOf.get(f) || (() => { const r = readFounder(f, X, E, today); if (E.isB2BTagged(f.zoho)) r.handoff = true; r.ownerKey = ownerKeyOf(r.owner); return r; })());
    const review = Object.assign(reviewOf(everyFN, today), { people: everyFN.filter((r) => r.f.inFN) });
    const owners = SET.owners.slice();
    const ownerOf = (r) => (owner === '' || owner == null ? true : owner === '(none)' ? !r.ownerKey : r.ownerKey === owner);
    const reached = (r) => !talks || Boolean(talks(r));
    const inScopeAll = all.filter(ownerOf);
    const scoped = talks ? inScopeAll.filter(reached) : inScopeAll;
    /* role filter: a role held ('client'), a main role from the overview donut ('main:client'), no role set, not marked
       Founder Network, or Priority to review ('prio') */
    const roleOf = (r) => (!role ? true : role === 'notfn' || role === 'main:notfn' ? notMarked(r) : notMarked(r) ? false : role === 'none' ? r.needsRole
      : role === 'prio' ? SET.reviewPriorities.includes(r.priority)
        : role.startsWith('main:') ? mainRoleOf(r) === role.slice(5) : (r.roles || []).some((x) => x.key === role));
    const rows = scoped.filter(roleOf);
    const reach = talks ? inScopeAll.filter(roleOf) : rows; /* whom the filter chooses from */
    /* Founder Network people in the B2B campaign: Shruti works them, Mack sees them in his bucket to know when to step in */
    const readB2B = new Map(all.filter((r) => r.handoff).map((r) => [r.f, r]));
    const handoffRead = b2bAll.map((f) => { if (readB2B.has(f)) return readB2B.get(f); const r = readFounder(f, X, E, today); r.ownerKey = ownerKeyOf(r.owner); r.handoff = true; r.stepIn = stepInOf(r, today); return r; });
    const handoffAll = handoffRead.filter(reached);
    /* the step-in list is Mack's view of the B2B handoff; once the B2B people are in scope they are read like anyone else */
    const showHandoff = sc === 'fn' && (owner === '' || owner == null || owner === 'Mack') && (!role || role === 'b2b');
    const handoff = showHandoff ? handoffAll : [];
    for (const r of handoffAll) { const last = r.lastTouch ? daysBetween(r.lastTouch.day, today) : null; r.handoffDormant = !r.stepIn.length && (last == null || last > SET.stepIn.window); }
    /* a step or a promise a teammate said is not needed any more is left out, here and on My day (marks.js `missed_skip`) */
    const shut = new Set((d.closed_marks || []).map((m) => str(m && m.ref)));
    const actsOf = (r) => actionsOf(r, E, today).filter((a) => !a.skip || a.type === 'Reply owed' || !shut.has(a.skip));
    const actions = rows.flatMap(actsOf);
    for (const r of handoff) {
      if (!r.stepIn.length) continue;
      /* since the last word either way: the older of the two dates put "3,099 days" beside a message of two weeks ago */
      const said = [r.lastOut, r.lastIn].filter(Boolean).map((x) => x.day).sort().pop() || null; const age = said ? daysBetween(said, today) : 0;
      actions.push({ r, owner: r.owner, group: 'commit', type: 'Step in', key: 'stepin:' + r.zid + ':' + str(r.lastOut && r.lastOut.day) + ':' + str(r.lastIn && r.lastIn.day), text: 'Step back in: they have gone quiet with Shruti', why: r.stepIn.join('; '), age, day: said, reasons: ['With Shruti (B2B)', ...(r.roles || []).length ? [rolesLine(r.roles)] : []] });
    }
    /* roles across the owner's people, before the role filter, so every count stays put while a role is picked */
    /* the B2B partner row also counts the Founder Network people in the B2B campaign (worked on B2B Today), so it never
       reads as if nobody is a partner */
    const handoffScoped = handoffAll.filter(ownerOf);
    const marked = scoped.filter((r) => !notMarked(r));
    const roleSummary = ROLE_ORDER.map((k) => {
      const list = [...marked, ...(k === 'b2b' && sc === 'fn' ? handoffScoped : [])].filter((r) => (r.roles || []).some((x) => x.key === k));
      const st = (s0) => list.filter((r) => r.roles.find((x) => x.key === k).state === s0);
      return { key: k, label: ROLES[k].label, rule: ROLES[k].agreed, list, agreed: st('agreed'), pursued: st('pursued'), viaB2B: k === 'b2b' ? list.filter((r) => r.handoff).length : 0 };
    });
    /* Founder Network plus each combination of roles (Mack, Dec 6, 2026: founder plus B2B, plus client, plus advisor, plus
       platform provider), one bucket per person, so the buckets add up to everyone in scope */
    const combos = new Map();
    for (const r of marked) {
      const ks = (r.roles || []).filter((x) => x.key !== 'personal' || r.roles.length === 1).map((x) => ROLES[x.key].label);
      const k = ks.length ? ks.join(' + ') : 'No role set';
      if (!combos.has(k)) combos.set(k, []); combos.get(k).push(r);
    }
    const needsRole = marked.filter((r) => r.needsRole);
    /* how the role counts add up (Mack, Dec 7, 2026: "the math should match, and with people in two roles it should be
       more, never less"): everyone marked Founder Network is one role, two or more, or no role set, and the role counts are
       over the same people; whoever is not marked yet is counted beside them */
    const inScope = new Set(marked);
    const roleCounts = roleSummary.map((x) => ({ key: x.key, label: x.label, list: x.list.filter((r) => inScope.has(r)) })).filter((x) => x.list.length);
    const withRoles = marked.filter((r) => (r.roles || []).length);
    const tally = { people: marked.length, oneRole: withRoles.filter((r) => r.roles.length === 1), multiRole: withRoles.filter((r) => r.roles.length > 1), noRole: needsRole, notMarked: scoped.filter(notMarked), roleSum: roleCounts.reduce((n, x) => n + x.list.length, 0) };
    /* every Founder Network person, in the B2B campaign or not, whatever the scope chips say, for the owner chosen */
    const readAny = new Map([...all, ...handoffRead].map((r) => [r.f, r]));
    const everyoneR = [...fnOnlyAll, ...b2bAll].map((f) => {
      if (readAny.has(f)) return readAny.get(f);
      const r = readFounder(f, X, E, today); r.ownerKey = ownerKeyOf(r.owner);
      if (E.isB2BTagged(f.zoho)) { r.handoff = true; r.stepIn = stepInOf(r, today); }
      readAny.set(f, r); return r;
    }).filter(ownerOf);
    /* Founder Network + Client, Mack's master list (Dec 7, 2026): people who know him well and could buy from us directly.
       Client and Founder Network both in Relationship Type, the same as Mack's Zoho view (Relationship Type includes all
       Client, Founder Network; tag is not May 2026 - 100 B2B: 78 on Dec 7) under the default scope chip; Everyone adds the
       ones in the B2B campaign. Client marks someone we are aiming at; it needs no deal. Ordered by their best next move, then
       the warmest, so the one to approach today leads. Target: 200 (Mack). */
    /* each person's best next step: something we owe first, then the strongest move; clean-up items never stand in */
    const bestMoves = (list) => {
      const out = new Map();
      for (const a of list) { if (a.group === 'fix') continue; const cur = out.get(a.r); if (!cur || (a.group === 'commit' && cur.group !== 'commit') || ((a.group === 'commit') === (cur.group === 'commit') && (a.score || 0) > (cur.score || 0))) out.set(a.r, a); }
      return out;
    };
    const clientMove = bestMoves(scoped.flatMap(actsOf));
    /* everyone the chips select (Mack, Dec 7, 2026: "pick a filter and see the data"), each with their best next step */
    const rowMove = bestMoves(actions);
    const listed = rows.map((r) => ({ r, move: rowMove.get(r) || null }))
      .sort((a, b) => (a.move && a.move.group === 'commit' ? 0 : 1) - (b.move && b.move.group === 'commit' ? 0 : 1) || ((b.move && b.move.score) || 0) - ((a.move && a.move.score) || 0) || (b.r.warmth ? b.r.warmth.score : 0) - (a.r.warmth ? a.r.warmth.score : 0) || str(a.r.name).localeCompare(str(b.r.name)));
    const clients = scoped.filter((r) => r.f.inFN && (r.roles || []).some((x) => x.key === 'client'))
      .map((r) => ({ r, move: clientMove.get(r) || null }))
      /* latest contact first (Hemang, Dec 8, 2026); no contact on record last, warmest first among them */
      .sort((a, b) => {
        const ka = a.r.lastTouch ? a.r.lastTouch.day + (a.r.lastTouch.at || '') : ''; const kb = b.r.lastTouch ? b.r.lastTouch.day + (b.r.lastTouch.at || '') : '';
        return (kb > ka ? 1 : kb < ka ? -1 : 0) || (b.r.warmth ? b.r.warmth.score : 0) - (a.r.warmth ? a.r.warmth.score : 0) || str(a.r.name).localeCompare(str(b.r.name));
      });
    /* quality check (Mack, Dec 7, 2026): Referral Partner or Reseller in Relationship Type next to Founder Network, but no
       B2B tag, so the person never reached Shruti's campaign */
    const partnerNoB2B = everyoneR.filter((r) => r.f.inFN && !r.handoff && rtList(r.f.zoho && r.f.zoho.Relationship_Type).some((v) => /referral|reseller/i.test(v)))
      .sort((a, b) => str(a.name).localeCompare(str(b.name)));
    /* who a suggestion must never be: a teammate (the bot's own team list, or a Zoho record on our own company) or a client (a client deal on them or their
       company, or Client in Contact Type or Relationship Type), since a client is a role, not someone to vouch for */
    const contacts = new Map(); for (const id of CONTACT_SETS) for (const z of d[id] || []) if (z && z.id && !contacts.has(str(z.id))) contacts.set(str(z.id), z);
    const isClient = (zid) => {
      const z = contacts.get(zid); if (!z) return false;
      if (rtList(z.Relationship_Type).includes('Client') || /client/i.test(str(z.Contact_Type))) return true;
      const acc = X.accountOf.get(zid);
      return [...(X.dealsByContact.get(zid) || []), ...((acc && X.dealsByAccount.get(acc)) || [])].some((x) => dealKindOf(x.Deal_Type) === 'client');
    };
    const team = X.feed.team || { zids: new Set(), keys: new Set() };
    const suggestExclude = (x) => {
      const w = normName(x.name).split(' ').filter(Boolean); const k = w.length >= 2 ? nameKeyOf(w[0], w[w.length - 1]) : null;
      const z = x.zid ? contacts.get(x.zid) : null;
      const zAcc = z ? str(z.Account_Name && typeof z.Account_Name === 'object' ? z.Account_Name.name : z.Account_Name) : '';
      if ((x.zid && team.zids.has(x.zid)) || (k && team.keys.has(k)) || OWN_CO.test(zAcc)) return 'team';
      if (x.zid && isClient(x.zid)) return 'client';
      return null;
    };
    const S = X.signals;
    const sigs = rows.map((r) => dealSignalsOf(r, S, today));
    const dealsToCreate = sigs.flatMap((x) => x.open).sort((a, b) => (a.sig.conf === 'high' ? 0 : 1) - (b.sig.conf === 'high' ? 0 : 1) || str(b.sig.last).localeCompare(str(a.sig.last)));
    const dealsCovered = sigs.flatMap((x) => x.covered);
    const q = queueOf(actions);
    const stages = STAGES.concat(['Not a fit']).map((s) => {
      const list = rows.filter((r) => r.stage === s);
      const lim = SET.stuck[s];
      return { stage: s, rule: STAGE_RULE[s], list, quiet: lim ? list.filter((r) => r.sinceTouch == null || r.sinceTouch > lim) : [], limit: lim || null };
    });
    const agreementsOut = rows.filter((r) => r.agreement && !r.signed && r.stage !== 'Not a fit').map((r) => ({ r, sent: ctDay(r.agreement.sent), wd: weekdaysBetween(ctDay(r.agreement.sent), today), state: r.agreement.state }))
      .sort((a, b) => b.wd - a.wd);
    const signedNoIntro = rows.filter((r) => r.signed && !r.intros.length).map((r) => ({ r, on: ctDay(r.signed.completed || r.signed.sent), days: daysBetween(ctDay(r.signed.completed || r.signed.sent), today) }))
      .sort((a, b) => (b.days || 0) - (a.days || 0));
    const introducers = rows.filter((r) => r.intros.length).sort((a, b) => b.intros.length - a.intros.length || str(b.intros[0].day).localeCompare(str(a.intros[0].day)));
    /* Meetings held by everyone in the Founder Network since the scorecard began, in the B2B campaign or not, by the
       page's one meeting rule, so this is the scorecard's own number and the Overview's. */
    const start = E.DEFAULTS.campaign.start;
    const meetingsAll = everyoneR.filter((r) => r.f.inFN).flatMap((r) => r.meetDays.filter((x) => x >= start && x <= today).map((day) => ({ r, day })));
    /* Signed Founder Network partners who carry the B2B tag are worked on B2B Today by Mack's rule; counted so an
       empty activation board isn't read as nobody having signed. */
    const b2bSigned = (model.all || []).filter((f) => f.inFN && E.isB2BTagged(f.zoho) && ((f.facts && f.facts.agreements) || []).some((a) => a.state === 'Signed') && reached({ zid: f.zoho ? str(f.zoho.id) : null }));
    /* Follow-ups we missed, by Priority (Mack, Dec 6, 2026): everyone we have spoken with in the last year who is now past
       the contact window for their Priority, the most recent slip first (the easiest to pick back up). Silence longer than
       a year is a dormant relationship, counted apart, or decade-old LinkedIn threads would lead the list. */
    const PR_ORDER = ['1', '3', '99', '5', ''];
    const missed = PR_ORDER.map((p) => {
      const mine = rows.filter((r) => r.priority === p && r.lastTouch && r.stage !== 'Not a fit');
      const list = mine.filter((r) => r.due && r.sinceTouch <= SET.missedWithin).sort((a, b) => (a.sinceTouch || 0) - (b.sinceTouch || 0));
      const dormant = mine.filter((r) => r.sinceTouch > SET.missedWithin).sort((a, b) => (a.sinceTouch || 0) - (b.sinceTouch || 0));
      return { p, label: p === '99' ? 'Signed partners (P99)' : p ? 'Priority ' + p : 'No priority', cadence: SET.cadence[p] || SET.cadence[''], list, dormant, talked: mine.length - dormant.length };
    }).filter((x) => x.talked || x.dormant.length);
    /* no Priority on a Founder Network record is a review item: they are 1, 3 or 5 (Dec 18, 2026; 9 takes them out) */
    const priorityReview = scoped.filter((r) => r.f.inFN && SET.reviewPriorities.includes(r.priority));
    /* Platform providers: a company, not a person, so listed by the Founder Network people whose company has a Platform
       Provider Agreement deal at any stage */
    const platform = [...scoped, ...(sc === 'fn' ? handoffScoped : [])].map((r) => ({ r, deals: (r.deals || []).filter((x) => dealKindOf(x.Deal_Type) === 'platform') })).filter((x) => x.deals.length)
      .sort((a, b) => str(a.r.company).localeCompare(str(b.r.company)) || str(a.r.name).localeCompare(str(b.r.name)));
    /* Named in the team's Telegram, not in Zoho (Mack, Dec 6, 2026): the reviewed Telegram roster's people the engine
       found no Zoho contact for, newest mention first. Someone the review marked as not a person is left out. */
    const tgMissing = pool.filter((f) => !f.zoho && (f.identities || []).some((i) => i.source === 'Telegram') && !(f.issues || []).some((x) => x.severity === 'low'))
      .map((f) => {
        const ms = (f.activities || []).filter((a) => a.source === 'Telegram' && a.day).sort((a, b) => str(b.day).localeCompare(str(a.day)));
        const iss = (f.issues || []).find((x) => /Missing from Zoho|Needs a full name/.test(x.type));
        return { f, name: f.name, company: f.company || '', title: f.title || '', linkedin: f.linkedin || '', last: ms[0] ? ctDay(ms[0].day) : null, n: ms.length,
          mentions: ms.map((a) => ({ day: a.day, by: a.by || '', text: a.text || '', photo: /^photo (\d+)/.test(str(a.by)) ? Number(/^photo (\d+)/.exec(str(a.by))[1]) : null })), needsName: Boolean(iss && /full name/.test(iss.type)), fix: iss ? iss.fix : 'Add the contact in Zoho with Relationship Type Founder Network', telegramPriority: f.telegramPriority || null };
      })
      .sort((a, b) => str(b.last).localeCompare(str(a.last)) || str(a.name).localeCompare(str(b.name)));
    /* the scope counts, for the chosen owner */
    const scopeCounts = { fn: fnOnlyAll.filter((f) => f.inFN && ownerOf({ ownerKey: ownerKeyOf(f.owner) })).length, b2b: b2bAll.filter((f) => ownerOf({ ownerKey: ownerKeyOf(f.owner) })).length };
    scopeCounts.all = scopeCounts.fn + scopeCounts.b2b;
    return { review, today, scope: sc, scopeCounts, reach, listed, clients, partnerNoB2B, roleCounts, tally, missed, priorityReview, platform, tgMissing, rows, all, scoped, owners, actions, queue: q, meetingsAll, handoff, handoffAll, roleSummary, combos: [...combos.entries()].map(([label, list]) => ({ label, list })).sort((a, b) => b.list.length - a.list.length), needsRole, dealsToCreate, dealsCovered, signalsRun: S.run, signalsUnmatched: S.unmatched, suggestExclude, teamKnown: team.keys.size > 0, siteChecked: Boolean(X.site), b2bSigned, stages, agreementsOut, signedNoIntro, introducers,
      week: weekMeasures(rows, today, X), health: healthOf(rows), liExports: X.liExports, feed: X.feed,
      digestNewest: maxDay((d.cos_digest || []).flatMap((r) => Object.values((r.last || {})).map((v) => (v && v.at ? ctDay(v.at) : null))).filter((x) => x && x <= today)) };
  }

  /* Possibly in Zoho (Hemang, Dec 7, 2026): a Telegram name the engine could not join is often only a first name
     ("Pranav (COPE DFW)", "Sreekar P") for someone Zoho already holds. The engine never joins on a first name, so these
     are offered for a person to judge, never applied. Candidates share the normalized first name; ranked by a last-name
     start written after the first name, then a bracket or roster hint found in their company or title, then Founder
     Network. Strong = a last-name start or a hint matches, or exactly one Founder Network contact carries that first
     name. Our team is left out. */
  const TG_STOP = new Set(['with', 'name', 'cut', 'off', 'the', 'and', 'per', 'email', 'domain', 'relative', 'dad', 'mom', 'boss', 'startup', 'data', 'developer', 'security', 'cyber', 'supporting', 'executive', 'assistant']);
  const fold = (s) => str(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const tgNameParts = (raw) => {
    const s = fold(raw);
    const hints = [...s.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]).join(' ');
    const bare = s.replace(/\([^)]*\)/g, ' ').replace(/[“”"][^“”"]*[“”"]/g, ' ').replace(/[…]|\.{2,}/g, ' ').trim();
    const toks = bare.split(/\s+/).map((t) => t.replace(/[^a-z]/g, '')).filter(Boolean);
    return { first: toks[0] || '', lastStart: toks.length > 1 ? toks[toks.length - 1] : '', hints };
  };
  function tgCandidates(entry, contacts, opts) {
    const o = Object.assign({ limit: 3, isStaff: () => false }, opts || {});
    const p = tgNameParts(entry.name);
    if (p.first.length < 2) return { first: p.first, total: 0, fnCount: 0, cands: [], strong: false };
    const hintWords = [...new Set(fold([p.hints, entry.company, entry.title].join(' ')).split(/[^a-z]+/).filter((w) => w.length > 2 && !TG_STOP.has(w)))];
    const same = (contacts || []).filter((z) => {
      const f = fold(z.First_Name || '').split(/\s+/)[0].replace(/[^a-z]/g, '');
      return f === p.first && !o.isStaff(z);
    });
    const fnCount = same.filter((z) => /Founder Network/.test(Array.isArray(z.Relationship_Type) ? z.Relationship_Type.join(',') : str(z.Relationship_Type))).length;
    const scored = same.map((z) => {
      const reasons = []; let score = 0; let lastHit = false;
      const last = fold([str(z.First_Name).split(/\s+/).slice(1).join(' '), z.Last_Name].join(' ')).replace(/[^a-z ]/g, '');
      const fn = /Founder Network/.test(Array.isArray(z.Relationship_Type) ? z.Relationship_Type.join(',') : str(z.Relationship_Type));
      if (p.lastStart && last.split(/\s+/).some((w) => w.startsWith(p.lastStart))) { score += 50; lastHit = true; reasons.push('last name starts ' + p.lastStart.toUpperCase().slice(0, 1) + p.lastStart.slice(1)); }
      const hay = fold([z.Account_Name && typeof z.Account_Name === 'object' ? z.Account_Name.name : z.Account_Name, z.Title].join(' '));
      const hit = hintWords.filter((w) => hay.includes(w));
      if (hit.length) { score += 30; reasons.push('company or title has ' + hit.join(', ')); }
      if (fn) { score += 20; reasons.push('Founder Network'); }
      return { z, score, reasons, fn, lastHit, hintHit: hit.length > 0 };
    }).sort((a, b) => b.score - a.score || str(a.z.Last_Name).localeCompare(str(b.z.Last_Name)));
    /* a written last-name start that nobody matches rules the others out */
    const usable = p.lastStart && p.lastStart.length >= 1 && scored.some((x) => x.lastHit) ? scored.filter((x) => x.lastHit) : p.lastStart ? [] : scored;
    const top = usable[0];
    const strong = Boolean(top && (top.lastHit || top.hintHit || (fnCount === 1 && top.fn && !usable.slice(1).some((x) => x.score === top.score))));
    return { first: p.first, total: usable.length, fnCount, cands: usable.slice(0, o.limit), strong };
  }

  /* Mack's review (Hemang, Dec 8, 2026): people only in the Founder Network go to Mack first; anyone handed over to the
     B2B campaign (the B2B tag) is Shruti's and is never counted here, whatever their role. Two checks read communication,
     so they live here; the Zoho-only two (no role, missing details) are Quality Assurance checks. A signed partner
     (Priority 99) keeps 99.
     Priority follows where they stand (Hemang, Dec 18, 2026, Founder Network only):
       1  talked, and interested or helping us: an introduction or a referred deal in the last `reviewHelpDays`, a signed
          referral agreement, an advisor listed on either website (or marked Private Advisor), an open or won client deal,
          a meeting booked, a meeting or recorded call in the window, or a two-way conversation in the window that the
          daily drafts job reads as business (that last one never for someone who declined or reacted badly lately);
       3  talked about business, but nothing scheduled or less interested: a meeting or call ever, a business conversation
          on record, or a lost client deal. Declining alone decides nothing (Hemang: not always true);
       5  not talked about business yet: no meeting or call, and only a connection, pleasantries or one side writing. */
  const LOST = /closed lost/i;
  function wantOf(r, today, set = SET) {
    const win = set.reviewWindowDays;
    const within = (day, n) => { if (!day) return false; const d = daysBetween(day, today); return d != null && d >= 0 && d <= n; };
    const intro = (r.intros || []).find((x) => within(x.day, set.reviewHelpDays));
    const client = (r.deals || []).find((d) => dealKindOf(d.Deal_Type) === 'client' && !LOST.test(str(d.Stage)));
    const lastMeet = r.lastMeet || ((r.meetDays || []).slice(-1)[0] || null);
    const talkBiz = Boolean(r.talk && r.talk.key === 'business');
    const twoWay = Boolean(r.lastIn && r.lastOut && within(r.lastIn.day, win) && within(r.lastOut.day, win));
    const cold = Boolean(r.declined || (r.mood && r.mood.key === 'unhappy'));
    const advisor = (r.roles || []).find((x) => x && x.key === 'advisor' && x.state === 'agreed');
    if (intro) return { want: '1', why: `${intro.kind === 'Introduced' ? 'introduced ' + (intro.who || 'someone') : 'referred a deal'} ${fmtDay(intro.day)}` };
    if (r.signed) return { want: '1', why: 'signed the referral agreement' };
    if (advisor) return { want: '1', why: str(advisor.evidence) ? 'advisor: ' + str(advisor.evidence).slice(0, 80) : 'advisor listed on our website' };
    if (client) return { want: '1', why: `client deal${str(client.Deal_Name) ? ' ' + str(client.Deal_Name) : ''} (${str(client.Stage) || 'open'})` };
    if (r.upcoming && r.upcoming >= today) return { want: '1', why: `meeting booked ${fmtDay(r.upcoming)}` };
    if (within(lastMeet, win)) return { want: '1', why: `met ${fmtDay(lastMeet)}` };
    if (talkBiz && twoWay && !cold) return { want: '1', why: `talking business both ways, last from them ${fmtDay(r.lastIn.day)}` };
    if (lastMeet) return { want: '3', why: `last met ${fmtDay(lastMeet)}, nothing booked since` };
    if (talkBiz) return { want: '3', why: `talked business${r.talk.day ? ' ' + fmtDay(r.talk.day) : ''}${cold ? ', and they declined or reacted badly lately' : ', no meeting'}` };
    if ((r.deals || []).some((d) => dealKindOf(d.Deal_Type) === 'client')) return { want: '3', why: 'client deal lost' };
    return { want: '5', why: r.lastTouch ? `last contact ${fmtDay(r.lastTouch.day)} (${r.lastTouch.ch}), no business talk or meeting on record` : 'no conversation on record' };
  }
  function reviewOf(rows, today, set = SET) {
    const win = set.reviewWindowDays;
    const prio = []; const owed = [];
    for (const r of rows || []) {
      if (!r || !r.f || !r.f.inFN || r.handoff) continue;
      const p = str(r.priority);
      if (p !== '99') {
        const w = wantOf(r, today, set);
        if (p !== w.want) prio.push({ r, want: w.want, detail: `Priority ${p || 'none'} → ${w.want}: ${w.why}` });
      }
      if (r.owed && r.owed.who === 'ours') owed.push({ r, detail: str(r.owed.why) });
    }
    const rank = { 1: 0, 3: 1, 5: 2 };
    const byWant = (a, b) => rank[a.want] - rank[b.want] || (a.r.sinceTouch ?? 1e9) - (b.r.sinceTouch ?? 1e9) || str(a.r.name).localeCompare(str(b.r.name));
    prio.sort(byWant); owed.sort((a, b) => str(b.r.owed.day).localeCompare(str(a.r.owed.day)) || str(a.r.name).localeCompare(str(b.r.name)));
    return { at: today, windowDays: win, prio, owed };
  }

  /* Who introduced whom (Hemang, Dec 8, 2026): every Introduced By link in Zoho, Founder Network or not, so a chain such
     as Ketul -> Hemal -> the people Hemal brought in never breaks where it leaves the network. `rows` are the
     `introductions` loader's rows (id = the person introduced, Introduced_By_Contact[_id] = the introducer); `who(id)`
     returns what Zoho holds on a contact ({name, company, group}) or null. Pure: no page, no network. */
  function introGraph(rows, who = () => null) {
    const nodes = new Map(); const edges = []; const seen = new Set();
    const node = (id, name, company) => {
      const k = String(id);
      if (!nodes.has(k)) { const z = who(k) || {}; nodes.set(k, { id: k, name: z.name || name || '—', company: z.company || company || null, group: z.group || 'other', out: [], in: [] }); }
      const n = nodes.get(k); if (n.name === '—' && name) n.name = name; if (!n.company && company) n.company = company;
      return n;
    };
    for (const r of rows || []) {
      const to = r && r.id != null ? String(r.id) : ''; const from = r && r.Introduced_By_Contact_id != null ? String(r.Introduced_By_Contact_id) : '';
      if (!to || !from || to === from) continue;
      const key = from + '>' + to; if (seen.has(key)) continue; seen.add(key);
      const a = node(from, r.Introduced_By_Contact, null); const b = node(to, r.Full_Name, r.Account_Name);
      a.out.push(b.id); b.in.push(a.id);
      edges.push({ from: a.id, to: b.id, day: r.Created_Time ? String(r.Created_Time).slice(0, 10) : null });
    }
    /* reach: everyone downstream of a person, cycles guarded */
    const down = (id) => { const out = new Set(); const st = [String(id)]; while (st.length) { const k = st.pop(); for (const c of (nodes.get(k) || { out: [] }).out) if (!out.has(c) && c !== String(id)) { out.add(c); st.push(c); } } return out; };
    const up = (id) => { const out = new Set(); const st = [String(id)]; while (st.length) { const k = st.pop(); for (const c of (nodes.get(k) || { in: [] }).in) if (!out.has(c) && c !== String(id)) { out.add(c); st.push(c); } } return out; };
    const branch = (id) => new Set([String(id), ...up(id), ...down(id)]);
    /* longest chain of introductions (edges), counted from people nobody introduced */
    let longest = 0; const depth = new Map();
    const walk = (k, d, path) => { if (path.has(k)) return; path.add(k); if (d > (depth.get(k) ?? -1)) depth.set(k, d); longest = Math.max(longest, d); for (const c of nodes.get(k).out) walk(c, d + 1, path); path.delete(k); };
    const roots = [...nodes.values()].filter((n) => !n.in.length);
    for (const r0 of roots) walk(r0.id, 0, new Set());
    const introducers = [...nodes.values()].filter((n) => n.out.length).map((n) => ({ ...n, reach: down(n.id).size })).sort((a, b) => b.reach - a.reach || b.out.length - a.out.length || a.name.localeCompare(b.name));
    return { nodes: [...nodes.values()], edges, roots, introducers, longest, down, up, branch, byId: nodes };
  }
  const api = { reviewOf, wantOf, introGraph, mainRoleOf, rtList, tgNameParts, tgCandidates, SCOPES, roleHint, SET, STAGES, STAGE_RULE, LEVERAGE, ROLES, ROLE_ORDER, rolesOf, rolesLine, siteIndex, stepInOf, signalIndex, dealSignalsOf, suggestions, ownerKeyOf, build, readFounder, indexes, feedIndex, ourCallActions, nameKeyOf, touchesOf, warmthOf, actionsOf, queueOf, weekMeasures, paceOf, healthOf, weekdaysBetween, mondayOf, addDays, ctDay, slugOf };
  root.FN_TODAY = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ================================ the view ================================ */
(() => {
  if (typeof document === 'undefined') return;
  const T = window.FN_TODAY; const E = window.FN_ENGINE;
  const sec = document.getElementById('fn');
  if (!T || !E || !sec || typeof dash === 'undefined') return;
  const NOTES = () => window.CC_NOTES || null;
  /* messages a teammate said need no answer (marks.js) */
  const closedMarks = () => (window.CC_MARKS && typeof window.CC_MARKS.list === 'function' ? window.CC_MARKS.list('missed_skip') : []);
  const str = (v) => (v == null ? '' : String(v)); /* the rules' helper is not in this scope; the possible-deals row needs it */
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const CONTACT_IDS = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'];
  const IDS = [...CONTACT_IDS, 'met_days', 'fn_events', 'fn_tasks', 'deals', 'sign_docs', 'mack_network', 'shruti_network', 'li_dm', 'fn_tg_people', 'fn_ff_meetings', 'fn_ff_links', 'fn_outlook',
    'cos_digest', 'contact_notes', 'ff_summaries', 'meetings', 'li_twoway', 'introductions', 'rb_rows', 'site_advisors', 'deal_signals', 'fn_drafts', 'fn_tg_matches', 'wa_threads', 'touch_all', 'talk_ways'];
  const TICK_KEY = 'cc-fn-today-ticks-v1';
  const OWNER_KEY = 'cc-fn-today-owner-v1';
  const ROLE_KEY = 'cc-fn-today-role-v1';
  const SCOPE_KEY = 'cc-fn-today-scope-v1';
  const TGM_KEY = 'cc-fn-tg-match-v1';
  const tgOpen = { strong: false, rest: false, clients: false, listed: false };
  const readTgMatch = () => { try { return JSON.parse(localStorage.getItem(TGM_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const writeTgMatch = (v) => { try { localStorage.setItem(TGM_KEY, JSON.stringify(v)); } catch (e) { /* private mode: answers last the visit */ } };
  /* the team's reviewed answers (dataset fn_tg_matches, sealed; Hemang, Dec 8, 2026), in the same shape as this browser's */
  const sharedTgMatch = (rows) => {
    const out = {};
    for (const r of rows || []) {
      const k = String(r.tg || ''); if (!k) continue;
      const v = out[k] || (out[k] = { diff: [] });
      if (r.verdict === 'skip') v.skip = { why: r.name || '', at: r.at || '' }; /* not a person, or set aside for now: dropped from the roster */
      else if (r.verdict === 'same' && r.zid) v.same = { zid: String(r.zid), name: r.name || '', at: r.at || '', shared: true };
      else if (r.verdict === 'diff' && r.zid) v.diff.push(String(r.zid));
    }
    return out;
  };
  const tgVerdicts = (rows) => {
    const all = sharedTgMatch(rows); const mine = readTgMatch();
    for (const [k, v] of Object.entries(mine)) {
      const a = all[k] || (all[k] = { diff: [] });
      a.diff = [...new Set([...(a.diff || []), ...(v.diff || [])])];
      if (v.same && !a.same) a.same = v.same;
    }
    return all;
  };
  const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : '');
  let zcMemo = { key: null, val: null };
  const zohoContacts = (d) => {
    const key = CONTACT_IDS.map((id) => d[id]); const qa = rowsOf('qa_contact_rows'); key.push(qa);
    if (zcMemo.key && zcMemo.key.every((x, i) => x === key[i])) return zcMemo.val;
    if (CONTACT_IDS.every((id) => !d[id])) return null;
    const m = new Map(); for (const id of CONTACT_IDS) for (const r of d[id] || []) if (r && r.id && !m.has(String(r.id))) m.set(String(r.id), r);
    const staff = new Set((qa || []).filter((z) => z.staff).map((z) => String(z.id)));
    zcMemo = { key, val: { list: [...m.values()], staff } };
    return zcMemo.val;
  };
  /* the advisors named on the two websites, fetched by fetch_zoho.py from the public site repos (names and LinkedIn only) */
  dash.loader('site_advisors', {
    description: 'Advisors listed on the Tech Transpire and True Lean Solutions websites: site, name, LinkedIn URL.',
    fn: ({ answer }) => {
      const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
      const rows = Array.isArray(a) ? a : Array.isArray(a.data) ? a.data : a.data && Array.isArray(a.data.data) ? a.data.data : [];
      return { columns: ['site', 'name', 'linkedin'], rows };
    },
  });

  /* ---------- the same inputs fn.js gives the engine ---------- */
  const parse = (v, dflt) => { if (v == null || v === '') return dflt; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return dflt; } };
  const accName = (v) => (v && typeof v === 'object' ? v.name : v) || '';
  const isFN = (v) => String(v || '').split(',').map((x) => x.trim()).includes('Founder Network');
  const agreementsFrom = (sign) => {
    const g = new Map();
    for (const doc of sign || []) {
      const s = String(doc.zohosign__Document_Status || '');
      if (/recalled|draft/i.test(s) || /tech transpire|true lean solutions/i.test(doc.zohosign__Account || '')) continue;
      const party = doc.zohosign__Contact_id || doc.zohosign__Account_id; if (!party) continue;
      const kind = /referral/i.test(doc.Name || '') ? 'Referral agreement' : /^akhani/i.test(doc.Name || '') ? 'MNDA' : null;
      if (!kind) continue;
      const k = kind + '|' + party; if (!g.has(k)) g.set(k, []); g.get(k).push(doc);
    }
    return [...g.entries()].map(([k, l]) => {
      l.sort((a, b) => String(b.zohosign__Date_Sent || '').localeCompare(String(a.zohosign__Date_Sent || '')));
      const signed = l.find((x) => /signed|completed/i.test(x.zohosign__Document_Status || '')); const doc = signed || l[0];
      const s = String(doc.zohosign__Document_Status || '');
      return { kind: k.split('|')[0], contact_id: doc.zohosign__Contact_id || null, state: signed ? 'Signed' : /out for signature|in ?progress/i.test(s) ? 'Out for signature' : /expired|declined/i.test(s) ? 'Expired, not re-sent' : s, sent: doc.zohosign__Date_Sent || null, completed: doc.zohosign__Date_Completed || (signed && doc.Created_Time ? String(doc.Created_Time).slice(0, 10) : null), id: doc.id };
    });
  };
  const buildSrc = (d, now) => {
    const tgShared = sharedTgMatch(d.fn_tg_matches); /* the team's Same person answers join the Telegram name to that Zoho contact */
    const m = new Map(); for (const id of CONTACT_IDS) for (const r of d[id] || []) if (r && r.id && !m.has(String(r.id))) m.set(String(r.id), Object.assign({}, r, { Account_Name: accName(r.Account_Name) }));
    const contacts = [...m.values()];
    return {
      now, contacts, fn: contacts.filter((z) => isFN(z.Relationship_Type)), met: d.met_days || null, events: d.fn_events || [], tasks: d.fn_tasks || [], deals: d.deals || [], agreements: agreementsFrom(d.sign_docs),
      linkedin: [['Mack', d.mack_network], ['Shruti', d.shruti_network]].flatMap(([net, rows]) => (rows || []).map((c) => ({ first: c.first, last: c.last, url: c.url, position: c.position, company: c.company, connected: c.connected, ties: parse(c.ties, []), fit: c.fit || null, type: c.type || null, why: c.why || '', refer: c.refer || '', client: c.client === true || c.client === 'true', net, dm: parse(c.dm, null) }))),
      liDm: d.li_dm || [],
      tgPeople: (d.fn_tg_people || []).filter((t) => !(tgShared[String(t.name || '').trim()] || {}).skip).map((t) => { const sv = (tgShared[String(t.name || '').trim()] || {}).same; return Object.assign({}, t, sv && !t.zoho_id ? { zoho_id: sv.zid, zoho_by: 'Reviewed', zoho_dups: 0 } : {}, { relationship: parse(t.relationship, []), actions: parse(t.actions, []), mentions: parse(t.mentions, []), needs_name: t.needs_name === true || t.needs_name === 'true' }); }),
      ffMeetings: d.fn_ff_meetings || [], ffLinks: d.fn_ff_links || [],
      outlook: (d.fn_outlook || []).map((o) => Object.assign({}, o, { email_count: Number(o.email_count) || 0, meeting_count: Number(o.meeting_count) || 0, two_way: o.two_way === true || o.two_way === 'true' })),
      missing: { fn: CONTACT_IDS.some((id) => !d[id]), contacts: CONTACT_IDS.some((id) => !d[id]), events: !d.fn_events, deals: !d.deals, agreements: !d.sign_docs },
    };
  };
  const rowsOf = (id) => { const x = dash.data(id); return x && x.status === 'ok' ? x.data || [] : null; };

  let memo = { key: null, base: null };
  const getBase = () => {
    const d = {}; const key = [E.ctDay(new Date())];
    for (const id of IDS) { d[id] = rowsOf(id); key.push(d[id]); }
    if (memo.base && memo.key.every((x, i) => x === key[i])) return memo.base;
    if (!d.qa_contacts || !d.fn_events || !d.fn_tasks) return null;
    const src = buildSrc(d, new Date());
    const model = E.run(src);
    model.targets = E.targets(model, src);
    model.all = model.founders;
    model.founders = model.all.filter((f) => E.isShown(f));
    memo = { key, base: { model, d } };
    return memo.base;
  };

  /* ---------- small DOM helpers ---------- */
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn, title) => { const b = el('button', cls, text); b.type = 'button'; if (title) b.title = title; if (fn) b.addEventListener('click', fn); return b; };
  const intF = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
  const dayF = (d) => { if (!d) return '—'; const x = new Date(d + 'T12:00:00Z'); if (Number.isNaN(x.getTime())) return String(d); const yr = String(d).slice(0, 4) !== String(new Date().getFullYear()); return x.toLocaleDateString('en-US', yr ? { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' } : { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  const ago = (n) => (n == null ? 'never' : n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago');
  const readTicks = () => { try { return JSON.parse(localStorage.getItem(TICK_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const writeTicks = (t) => { try { localStorage.setItem(TICK_KEY, JSON.stringify(t)); } catch (e) { /* private mode: ticks last the visit */ } };
  let ticks = readTicks();
  /* the CRM owner chips are gone (Hemang, Dec 8, 2026): everyone is always in view, and the owner is a sortable column in People in this view */
  const owner = '';
  let listJump = false;
  let role = (() => { try { return localStorage.getItem(ROLE_KEY) || ''; } catch (e) { return ''; } })();
  /* who introduced whom: the focused person (their branch), and the laid-out web cached per link set so a redraw keeps the picture still */
  let webFocus = null; let webLayout = { sig: '', pos: new Map() };
  let scope = (() => { try { const v = localStorage.getItem(SCOPE_KEY); return T.SCOPES.includes(v) ? v : 'fn'; } catch (e) { return 'fn'; } })();

  /* Where we talk with each person (Hemang, Dec 30, 2026; ways.js): a column in every list of people and one filter for the
     whole tab. The filter lasts for the visit and is never kept: a list that leaves people out has to say so to whoever set it. */
  let way = ''; let wayOnly = false;
  const ways = () => { const C = window.CC_WAYS; return C && C.ready() ? C : null; };
  const wayHead = () => (ways() ? [ways().HEAD] : []);
  const wayCell = (p) => (ways() ? [ways().cell(p)] : []);
  const wayNote = (p) => (ways() ? [ways().note(p)] : []);
  const nameBtn = (r) => {
    const b = btn('cc-ft-name', r.name, () => { if (window.CC_BRIEF) window.CC_BRIEF(r.zid); else window.open(ZOHO + 'Contacts/' + r.zid, '_blank', 'noopener'); }, 'Open their brief');
    if (r.zid) b.dataset.cid = r.zid;
    return b;
  };
  const person = (r) => {
    const w = el('div', 'cc-ft-person'); const line = el('span', 'cc-ft-nameline'); line.append(nameBtn(r));
    if (r.handoff) line.append(el('span', 'cc-ft-tag', 'With Shruti'));
    w.append(line);
    const sub = [r.company, r.owner ? 'Owner ' + r.owner : 'No owner', r.priority ? 'P' + r.priority : null].filter(Boolean).join(' · ');
    w.append(el('small', null, sub));
    if (r.roles && r.roles.length) w.append(el('small', 'cc-ft-roles', T.rolesLine(r.roles)));
    else if (r.needsRole) w.append(el('small', 'cc-ft-roles cc-ft-warn', 'No role set'));
    else if (r.f && !r.f.inFN && !r.handoff) w.append(el('small', 'cc-ft-roles', 'Not Founder Network in Zoho'));
    return w;
  };
  const pill = (text, tone) => el('span', 'cc-ft-pill cc-ft-' + (tone || 'muted'), text);
  const cut = (t, n) => (window.CC_FOLLOW && window.CC_FOLLOW.lineOf ? window.CC_FOLLOW.lineOf(t, n) : str(t).replace(/\s+/g, ' ').trim().slice(0, n));
  /* red is kept for a day that has passed (Dec 27, 2026): a Zoho task past its due date. A reply or a promise we owe is not
     late by a date anyone set, and a list where every row is red has no red row. */
  const isLate = (a) => a.type === 'Zoho task';
  const warmPill = (w) => pill(`${w.band} ${w.score}`, w.band === 'Warm' ? 'ok' : w.band === 'Cooling' ? 'warn' : 'muted');
  /* ---------- charts: plain HTML boxes on the page's own tokens, so light and dark both follow ---------- */
  /* Columns with an optional dashed goal line. A column at or over the goal is green, under it neutral; a period still
     to come is an outline. Every column carries its value as text, so nothing is read from color alone. */
  /* any node that holds a count opens the records behind it (Hemang, Dec 6, 2026: everything that shows data is clickable) */
  const clickable = (node, fn, label) => {
    if (!fn) return node;
    node.classList.add('cc-ft-click'); node.tabIndex = 0; node.setAttribute('role', 'button');
    if (label) node.setAttribute('aria-label', label + '. List them.');
    node.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(); } });
    return node;
  };
  const columns = (vals, labels, goal, opts = {}) => {
    const w = el('div', 'cc-ft-cols' + (opts.small ? ' cc-ft-cols-s' : ''));
    const top = Math.max(1, goal ? goal * 1.25 : 0, ...vals.filter((v) => v != null));
    const plot = el('div', 'cc-ft-plot');
    if (goal) { const g = el('i', 'cc-ft-goal'); g.style.bottom = (100 * goal) / top + '%'; g.title = 'Goal ' + (Math.round(goal * 10) / 10); plot.append(g); }
    vals.forEach((v, i) => {
      const col = el('div', 'cc-ft-col');
      const bar = el('span', 'cc-ft-colbar' + (v == null ? ' cc-ft-colnone' : goal && v >= goal ? ' cc-ft-colok' : '') + (opts.current === i ? ' cc-ft-colcur' : ''));
      bar.style.height = v == null ? '100%' : Math.max(v ? 3 : 0, (100 * v) / top) + '%';
      bar.title = `${labels[i]}: ${v == null ? 'still to come' : v}${goal ? ' (goal ' + (Math.round(goal * 10) / 10) + ')' : ''}`;
      col.append(el('b', null, v == null ? '' : String(v)), bar);
      if (opts.pick && v != null) clickable(col, () => opts.pick(i), bar.title);
      plot.append(col);
    });
    const axis = el('div', 'cc-ft-axis'); labels.forEach((l) => axis.append(el('span', null, l)));
    w.append(plot, axis);
    return w;
  };
  /* one horizontal bar split into parts; each part is [value, class, label] */
  const stack = (parts, total) => {
    const b = el('div', 'cc-ft-stack');
    const sum = total || parts.reduce((n, p) => n + p[0], 0) || 1;
    parts.forEach(([v, cls, label, fn]) => { if (!v) return; const s = el('span', cls); s.style.width = (100 * v) / sum + '%'; s.title = `${label}: ${v}`; clickable(s, fn, `${label}: ${v}`); b.append(s); });
    return b;
  };
  /* each section carries a hue and a small mark so the page can be scanned by shape; status is always words, never these hues */
  const ICON = {
    'ft-week': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M7 15h2M11 15h2M15 15h2"/>',
    'ft-next': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    'ft-queue': '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11"/><circle cx="5" cy="18" r="1.2"/>',
    'ft-pace': '<path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4.5-6"/><circle cx="12" cy="18" r="1.3"/>',
    'ft-stages': '<path d="M3 5h18l-6.5 7.5V19l-5 2v-8.5z"/>',
    'ft-activation': '<path d="M4 17c3-1 4.5-4 6-4s1.5 3 3.5 3 3-3.5 6.5-4"/><path d="M4 21h16"/><path d="M15 4l5 5-8 8H7v-5z"/>',
    'ft-intros': '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6"/>',
    'ft-health': '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    'ft-roles': '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19c.7-3 2.8-4.5 5.5-4.5M21.5 19c-.7-3-2.8-4.5-5.5-4.5M8.5 19c.6-2.5 1.9-3.6 3.5-3.6s2.9 1.1 3.5 3.6"/>',
    'ft-deals': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
    'ft-handoff': '<path d="M4 12h11M11 7l5 5-5 5"/><path d="M20 4v16"/>',
    'ft-suggest': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M19 7v6M16 10h6"/>',
    'ft-list': '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    'ft-clients': '<path d="M4 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"/><circle cx="10" cy="8" r="3.5"/><path d="M17 4l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
    'ft-tg': '<path d="M21 4L3 11l6 2 2 6 3-4 4 3z"/><path d="M9 13l8-6"/>',
    'ft-missed': '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
    'ft-log': '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    'ft-web': '<circle cx="5" cy="6" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="7" r="2.2"/><circle cx="17" cy="19" r="2.2"/><circle cx="6" cy="18" r="2.2"/><path d="M6.8 7.4l3.5 3.2M13.9 11.2l3.3-2.7M13.4 13.8l2.4 3.4M10.2 13.3l-2.6 3.2"/>',
    'ft-review': '<path d="M9 4h6v3H9z"/><path d="M7 5H5v16h14V5h-2"/><path d="M8.5 13l2.2 2.2 4.8-4.8"/>',
  };
  const TONE = { 'ft-review': 'violet', 'ft-web': 'teal', 'ft-list': 'indigo', 'ft-clients': 'teal', 'ft-tg': 'violet', 'ft-missed': 'indigo', 'ft-log': 'teal', 'ft-roles': 'teal', 'ft-deals': 'violet', 'ft-handoff': 'indigo', 'ft-suggest': 'teal', 'ft-week': 'indigo', 'ft-next': 'indigo', 'ft-queue': 'violet', 'ft-pace': 'indigo', 'ft-stages': 'teal', 'ft-activation': 'violet', 'ft-intros': 'teal', 'ft-health': 'violet' };
  /* How a card is worked out sits behind a small info button beside its title (Hemang, Dec 7, 2026: fold, don't cut).
     `where` is the head the button joins; the explanation opens right under it. */
  let infoN = 0;
  const info = (where, text) => {
    const id = 'cc-ft-info-' + (infoN += 1);
    const b = btn('cc-ft-ibtn', 'i', null, 'How this is worked out'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', id); b.setAttribute('aria-label', 'How this is worked out');
    const p = el('div', 'cc-ft-info'); p.id = id; p.hidden = true;
    (Array.isArray(text) ? text : [text]).forEach((t) => p.append(typeof t === 'string' ? el('p', null, t) : t));
    b.addEventListener('click', () => { p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); b.classList.toggle('is-on', !p.hidden); });
    where.append(b); where.after(p);
    return p;
  };
  /* a section that is useful but not daily work, folded to one line that still carries its numbers */
  const fold = (summary, ...nodes) => {
    const d = el('details', 'cc-ft-fold'); const su = el('summary');
    if (typeof summary === 'string') su.textContent = summary; else su.append(summary);
    d.append(su, ...nodes);
    return d;
  };
  const card = (id, title, sub) => {
    const c = el('section', 'cc-card cc-ft-card cc-ft-tone-' + (TONE[id] || 'indigo')); c.id = id;
    const hd = el('div', 'cc-ft-cardhead');
    if (ICON[id]) { const ic = el('span', 'cc-ft-ico'); ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>`; hd.append(ic); }
    hd.append(el('h3', null, title)); c.append(hd);
    if (sub) info(hd, sub);
    return c;
  };

  /* ---------- mount ---------- */
  const fx = () => document.getElementById('fnx-root');
  const rootEl = el('div', 'cc-ft-root'); rootEl.id = 'fnt-root';
  const bar = el('div', 'cc-ft-bar');
  const body = el('div', 'cc-ft-body');
  rootEl.append(bar, body);
  let classic = false;
  window.CC_FN_CLASSIC = () => classic; /* fn.js draws the classic views only while they are asked for */
  /* Three views, as on the B2B tab (Hemang, Dec 27, 2026, from the review: the first person to act on was seven screens
     down, under who is in the network, who introduced whom and the scorecard). Work is who to write to, Meetings the week
     and its pace, Numbers who is in the network and how they stand. Every card is still here, under its own name; one that
     is not named in PLACE shows in every view. The view is kept on the device. */
  const VIEW_KEY = 'cc-fn-view-v1';
  const VIEWS = [['work', 'Work'], ['meetings', 'Meetings'], ['numbers', 'Numbers']];
  const PLACE = {
    work: ['ft-next', 'ft-queue', 'ft-missed', 'cc-ms-fn', 'ft-deals', 'ft-review', 'ft-handoff', 'ft-suggest', 'ft-tg'],
    meetings: ['ft-week', 'ft-log', 'ft-pace'],
    numbers: ['ft-ov', 'ft-clients', 'ft-web', 'ft-roles', 'ft-stages', 'ft-activation', 'ft-intros', 'ft-health'],
  };
  const viewOf = new Map(VIEWS.flatMap(([v]) => PLACE[v].map((id) => [id, v])));
  let view = (() => { try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.some(([k]) => k === v) ? v : 'work'; } catch (e) { return 'work'; } })();
  const views = el('div', 'cc-bw-bar cc-ft-views'); views.setAttribute('role', 'tablist'); views.setAttribute('aria-label', 'What to show on the Founder Network tab');
  const vb = {};
  VIEWS.forEach(([v, label]) => { const b = btn('cc-bw-view', '', () => setView(v)); b.setAttribute('role', 'tab'); const t = el('span', 'cc-bw-vstate'); b.append(el('span', 'cc-bw-vname', label), t); vb[v] = { b, t }; views.append(b); });
  views.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const at = VIEWS.findIndex(([v]) => v === view); const to = VIEWS[(at + (e.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length][0];
    setView(to); vb[to].b.focus();
  });
  const paintView = () => { rootEl.dataset.view = view; VIEWS.forEach(([v]) => { vb[v].b.setAttribute('aria-selected', String(v === view)); vb[v].b.tabIndex = v === view ? 0 : -1; }); };
  function setView(v, quiet) { /* quiet: a link that lands here does not change the choice */
    if (!vb[v] || v === view) { paintView(); return; }
    view = v; drill.hidden = true; paintView();
    if (!quiet) { try { if (v === 'work') localStorage.removeItem(VIEW_KEY); else localStorage.setItem(VIEW_KEY, v); } catch (e) { /* private mode: it lasts the visit */ } if (views.getBoundingClientRect().top < 0) views.scrollIntoView({ block: 'start' }); }
    window.dispatchEvent(new Event('resize')); /* what was drawn while its view was away takes its width now */
  }
  /* each card under its view, in the order of PLACE */
  const arrange = () => {
    const all = [...body.children]; all.forEach((n) => { const v = viewOf.get(n.id); if (v) n.dataset.v = v; });
    const foot = body.querySelector(':scope > .cc-ft-foot');
    VIEWS.forEach(([v]) => PLACE[v].forEach((id) => { const n = all.find((x) => x.id === id); if (n) body.insertBefore(n, foot); }));
    paintView();
  };
  window.CC_FN_VIEW = { get: () => view, set: (v) => setView(v), reveal: (what) => {
    const n = typeof what === 'string' ? document.getElementById(what) : what; if (!n || !body.contains(n)) return n || null;
    let c = n; while (c.parentElement && c.parentElement !== body) c = c.parentElement;
    if (c.dataset.v && c.dataset.v !== view) setView(c.dataset.v, true);
    return n;
  } };
  const place = () => {
    const r = fx(); if (!r) return false;
    if (rootEl.parentNode !== r) r.prepend(rootEl);
    r.classList.toggle('cc-ft-today', !classic);
    return true;
  };

  /* the shared list a number opens, placed right under the section that opened it */
  const drill = el('div', 'cc-ft-drill'); drill.hidden = true;
  /* `kind` marks one of Mack's review lists, so zoho-change.js and marks.js can put their controls on each row */
  const ZKIND = { prio: 'In Zoho', norole: 'In Zoho', owed: 'Sent' };
  const openList = (from, title, items, note, kind) => {
    const rows = items.map((x) => (x && x.r && !x.name ? Object.assign({}, x.r, { detail: x.detail, want: x.want || null }) : x));
    const zk = ZKIND[kind] ? kind : null;
    const hasD = rows.some((r) => r.detail);
    drill.replaceChildren();
    const h = el('div', 'cc-ft-drillhead'); h.append(el('h4', null, `${title} (${rows.length})`));
    if (zk === 'prio') {
      const all = rows.filter((r) => r.zid && r.want).map((r) => ({ zid: String(r.zid), want: String(r.want), why: str(r.detail).slice(0, 240) }));
      if (all.length) { const bulk = el('span', 'cc-ft-zbulk'); bulk.dataset.zbulk = 'prio'; bulk.dataset.zbulkList = JSON.stringify(all); h.append(bulk); }
    }
    h.append(btn('cc-chip', 'Close', () => { drill.hidden = true; }));
    drill.append(h);
    if (note) drill.append(el('p', 'cc-ft-sub', note));
    const wrap = el('div', 'cc-ft-tablewrap'); const t = el('table', 'cc-ft-tbl');
    if (zk) t.dataset.zrev = zk;
    const hr = el('tr'); ['Person', ...(hasD ? ['Detail'] : []), 'Roles', 'Stage', 'Warmth', 'Last contact', ...wayHead(), 'Next meeting', ...(zk ? [ZKIND[zk]] : [])].forEach((x) => { const th = el('th', null, x); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr); const tb = el('tbody');
    for (const r of rows.slice(0, 300)) {
      const tr = el('tr');
      const a = el('td'); if (r.zid && !r.light) a.append(person(r)); else if (r.zid) { const pw = el('div', 'cc-ft-person'); const ln = el('span', 'cc-ft-nameline'); ln.append(nameBtn(r)); pw.append(ln, el('small', null, r.company || '')); a.append(pw); } else { const pw = el('div', 'cc-ft-person'); pw.append(el('span', null, r.name || '—'), el('small', null, r.company || '')); a.append(pw); }
      const lt = r.lastTouch ? `${dayF(r.lastTouch.day)} · ${r.lastTouch.ch} ${r.lastTouch.dir === 'in' ? '(them)' : r.lastTouch.dir === 'out' ? '(us)' : ''}` : 'No contact on record';
      const ltd = el('td', null, lt); if (r.sinceTouch != null) ltd.append(el('small', null, ago(r.sinceTouch)));
      const w = el('td'); if (r.warmth) w.append(warmPill(r.warmth)); else w.textContent = '—';
      tr.append(a); if (hasD) tr.append(el('td', null, r.detail || ''));
      tr.append(el('td', null, r.roles && r.roles.length ? T.rolesLine(r.roles) : r.needsRole ? 'No role set' : r.f && !r.f.inFN ? 'Not Founder Network' : '—'), el('td', null, r.stage || '—'), w, ltd, ...wayCell(r.talk || r.zid), el('td', null, r.upcoming ? dayF(r.upcoming) : '—'));
      if (zk) {
        const zc = el('td', 'cc-ft-zcell');
        if (r.zid && /^\d+$/.test(String(r.zid))) {
          tr.dataset.zid = String(r.zid);
          if (zk === 'prio' && r.want) { tr.dataset.zwant = String(r.want); tr.dataset.zwhy = str(r.detail).slice(0, 240); }
          if (zk === 'owed') { const s = el('span', 'cc-ft-sent'); s.dataset.sentZid = String(r.zid); zc.append(s); }
        }
        tr.append(zc);
      }
      tb.append(tr);
    }
    if (!rows.length) { const tr = el('tr'); const td = el('td', 'cc-ft-empty', 'Nobody here.'); td.colSpan = hr.cells.length; tr.append(td); tb.append(tr); }
    t.append(thead, tb); wrap.append(t); drill.append(wrap);
    if (rows.length > 300) drill.append(el('p', 'cc-ft-sub', `First 300 of ${rows.length}.`));
    from.after(drill); drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const num = (n, from, title, rows, note, kind) => { const b = btn('cc-ft-num', intF(n), () => openList(from(), title, rows, note, kind), 'List them'); return b; };

  /* ---------- sections ---------- */
  const draftBox = (r) => {
    const dr = E.draftFor(r.f);
    const d = el('details', 'cc-ft-draft');
    d.append(el('summary', null, 'Draft: ' + dr.channel));
    const ta = el('textarea', 'cc-ft-ta'); ta.value = (dr.subject ? 'Subject: ' + dr.subject + '\n\n' : '') + dr.body; ta.rows = 6; ta.setAttribute('aria-label', 'Draft message');
    const cp = btn('cc-chip', 'Copy', () => { navigator.clipboard && navigator.clipboard.writeText(ta.value); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    d.append(ta, el('p', 'cc-ft-sub', dr.basis), cp);
    return d;
  };
  /* ---------- suggested message from the daily Claude run (scripts/fn_drafts.mjs; Hemang, Dec 7, 2026) ----------
     One draft per person, written from everything on record with them, in the voice of the teammate it should come from.
     Never sent from here: edit, copy, send yourself. A draft whose history has changed since is marked, not hidden. */
  let draftMemo = { src: null, map: new Map(), run: null };
  const aiDraftOf = (zid) => {
    const rows = rowsOf('fn_drafts');
    if (rows !== draftMemo.src) { draftMemo = { src: rows, map: new Map((rows || []).filter((x) => x.kind_row === 'draft' && x.zid).map((x) => [String(x.zid), x])), run: (rows || []).find((x) => x.kind_row === 'run') || null }; }
    return zid ? draftMemo.map.get(String(zid)) || null : null;
  };
  const KIND_LABEL = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
  /* where ask.js puts Write one now: for someone the daily run has not written for, or under a message that is out of date */
  const writeSlot = (zid, line, again) => { const s = el('div', 'cc-ask-slot'); s.dataset.writeZid = String(zid || ''); if (again) s.dataset.writeAgain = '1'; s.append(line); return s; };
  const noneYet = (r) => writeSlot(r.zid, el('p', 'cc-ft-sub', 'No message is written for them yet. Each day Claude writes up to 200 messages: first for the people we owe something, then by Priority.'));
  const aiBox = (dr) => {
    const d = el('div', 'cc-ft-ai');
    const h = el('p', 'cc-ft-aihead'); h.append(el('b', null, KIND_LABEL[dr.kind] || 'Suggested message'), document.createTextNode(` · ${dr.channel} from ${dr.from}`));
    if (dr.fromWhy) h.title = 'From ' + dr.from + ': ' + dr.fromWhy;
    d.append(h);
    const ta = el('textarea', 'cc-ft-ta'); ta.value = (dr.subject ? 'Subject: ' + dr.subject + '\n\n' : '') + dr.message; ta.rows = Math.min(18, Math.max(4, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1))); ta.setAttribute('aria-label', (KIND_LABEL[dr.kind] || 'Suggested message') + ', editable');
    const cp = btn('cc-chip', 'Copy', () => { if (navigator.clipboard) navigator.clipboard.writeText(ta.value); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    if (dr.zid) ta.dataset.zid = String(dr.zid); /* Ask Claude (ask.js) revises the draft for this contact */
    d.append(ta);
    if (dr.basis) d.append(el('p', 'cc-ft-sub', 'Based on: ' + dr.basis));
    if (dr.caution) d.append(el('p', 'cc-ft-sub cc-ft-warn', 'Check first: ' + dr.caution));
    const meta = el('p', 'cc-ft-sub', `Drafted ${dayF(String(dr.at || '').slice(0, 10))} by Claude from ${intF(dr.records || 0)} records on file. Nothing is sent from here.`);
    d.append(meta);
    if (dr.stale) d.append(writeSlot(dr.zid, el('p', 'cc-ft-sub cc-ft-warn', 'Something has happened since this was drafted. Read the latest exchange before sending, or have a new one written.'), true));
    d.append(cp);
    return d;
  };
  /* ---------- Create deal: copy the deal's details and open Zoho's New Deal page ----------
     The dashboard never writes to Zoho. "Create deal" copies the details (marked CCZOHODEAL1) and opens Zoho's own New
     Deal page; the "Fill deal from dashboard" bookmark, run on that page, fills it. The person picks the contact from
     Zoho's list (the Account follows from the contact), checks Deal Type and Amount, and presses Save. Field ids are this
     org's Deals layout, read Dec 7, 2026. */
  const DEAL_MARK = 'CCZOHODEAL1 ';
  async function ccZohoDealFill() {
    const ORG = 'org899412015';
    const MARK = 'CCZOHODEAL1 ';
    const toast = (msg, bad) => {
      let t = document.getElementById('cc-zfill-toast');
      if (!t) { t = document.createElement('div'); t.id = 'cc-zfill-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
      t.style.cssText = 'position:fixed;z-index:2147483647;right:20px;bottom:20px;max-width:440px;padding:12px 16px;border-radius:10px;font:13px/1.5 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28);white-space:pre-line;color:#fff;background:' + (bad ? '#b7373f' : '#1f6f43');
      t.textContent = msg; clearTimeout(t.ccTimer); t.ccTimer = setTimeout(() => { t.remove(); }, 20000);
    };
    if (location.hostname !== 'crm.zoho.com' || location.pathname.indexOf('/crm/' + ORG + '/tab/Potentials/create') !== 0) { toast('Open Zoho’s New Deal page first (Create deal on the dashboard opens it), then click this bookmark.', true); return; }
    let raw = '';
    try { raw = await navigator.clipboard.readText(); } catch (e) { toast('Chrome blocked reading the clipboard. Allow clipboard access for crm.zoho.com, then click the bookmark again.', true); return; }
    if (typeof raw !== 'string' || raw.indexOf(MARK) !== 0) { toast('Nothing to fill. Press Create deal on the dashboard first, then click this bookmark.', true); return; }
    let d; try { d = JSON.parse(raw.slice(MARK.length)); } catch (e) { toast('The copied details are damaged. Press Create deal again.', true); return; }
    const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const q = (sel) => document.querySelector(sel);
    for (let i = 0; i < 40 && !q('#Crm_Potentials_POTENTIALNAME_LInput'); i += 1) await sleep(250);
    if (!q('#Crm_Potentials_POTENTIALNAME_LInput')) { toast('The New Deal form didn’t finish loading. Wait a moment and click the bookmark again.', true); return; }
    const missed = [];
    const put = (sel, val, label, keepFocus) => {
      if (!val) return; const box = q(sel); if (!box) { missed.push(label); return; }
      box.focus(); if (box.select) box.select(); document.execCommand('insertText', false, String(val));
      box.dispatchEvent(new Event('change', { bubbles: true })); if (!keepFocus) box.blur();
      if (String(box.value).trim() !== String(val).trim()) missed.push(label);
    };
    const pick = async (id, vals, label) => {
      const dd = q('#' + id); const btn = dd && dd.querySelector('lyte-drop-button');
      if (!btn) { missed.push(label); return; }
      btn.click(); await sleep(450);
      const open = Array.prototype.slice.call(document.querySelectorAll('lyte-drop-box')).filter((b) => getComputedStyle(b).display !== 'none' && b.querySelector('lyte-drop-item'));
      const items = open.length ? Array.prototype.slice.call(open[open.length - 1].querySelectorAll('lyte-drop-item')) : [];
      const it = items.find((x) => vals.indexOf(x.getAttribute('data-value')) !== -1) || items.find((x) => vals.indexOf(x.textContent.trim()) !== -1);
      if (!it) { document.body.click(); missed.push(label); return; }
      it.click(); await sleep(300); document.body.click(); await sleep(150);
    };
    put('#Crm_Potentials_POTENTIALNAME_LInput', d.name, 'Deal Name');
    put('#Crm_Potentials_NEXTSTEP_LInput', d.next, 'Next Step');
    put('#Crm_Potentials_DESCRIPTION textarea', d.description, 'Description');
    await pick('Crm_Potentials_STAGE', ['Identify'], 'Stage');
    put('#Crm_Potentials_CONTACTID', d.contact, 'Contact Name', true);
    const lines = [missed.length ? 'Filled, except: ' + missed.join(', ') + '. Enter those by hand.' : 'Filled the deal for ' + (d.contact || 'them') + '.'];
    lines.push('Contact Name: pick ' + d.contact + ' from the list; the Account follows from the contact' + (d.account ? ' (' + d.account + ')' : '') + '.');
    if (d.referredBy) lines.push('Referred By Contact: pick ' + d.referredBy + '.');
    lines.push('Zoho also requires Deal Type, Branding and the Account: set those and the Amount, then Save.');
    toast(lines.join('\n'), missed.length > 0);
  }
  const DEAL_BOOKMARK = 'javascript:' + encodeURIComponent('(' + ccZohoDealFill.toString() + ')();');
  let introducedBy = new Map();
  const KIND_NAME = { partner: 'Reseller/ Referral Partner', platform: 'Platform Provider Agreement' };
  /* sig: { kind } for a role's own deal, or { sig } for a need from the daily review */
  const dealPayload = (r, sig) => {
    const today = dayF(E.ctDay(new Date()));
    const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
    const base = { contact: r.name, account: r.company || '', referredBy: (introducedBy.get(r.zid) || [])[0] || '' };
    if (sig && sig.kind) {
      const k = KIND_NAME[sig.kind];
      return Object.assign(base, { name: cut(`${r.name}${r.company ? ' (' + r.company + ')' : ''}: ${k}`, 120), referredBy: '',
        next: sig.kind === 'partner' ? 'Send the referral partner agreement' : 'Agree the platform provider terms',
        description: `From Founder Network Today, ${today}. ${sig.kind === 'partner' ? 'Referral Partner' : 'Platform Provider'} is in Relationship Type and Zoho has no ${k} deal on them. Set Deal Type to ${k}.` });
    }
    const n = sig && sig.sig;
    const ev = n ? n.ev || [] : [];
    return Object.assign(base, {
      name: cut(`${r.company || r.name}: ${n ? n.need : 'new opportunity'}`, 120),
      next: n ? cut('Follow up on: ' + n.need, 100) : '', /* Next Step holds 100 characters in Zoho */
      description: [`From Founder Network Today, ${today}: a need found by the daily review of what they said.`, n ? 'Need: ' + n.need : '',
        ...ev.slice(0, 3).map((e) => `${e.src}, ${dayF(E.ctDay(e.at))}${e.speaker ? ', ' + e.speaker : ''}: "${e.quote}"`)].filter(Boolean).join('\n'),
    });
  };
  const dealBtn = (r, sig) => {
    const b = btn('cc-chip cc-ft-deal', 'Create deal', async () => {
      const text = DEAL_MARK + JSON.stringify(dealPayload(r, sig));
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied: run the bookmark'; } catch (e) { b.textContent = 'Copy failed'; }
      window.open(ZOHO + 'Potentials/create', '_blank', 'noopener');
      setTimeout(() => { b.textContent = 'Create deal'; }, 4000);
    }, 'Copy the deal’s details and open Zoho’s New Deal page; then run the Fill deal from dashboard bookmark there');
    /* zoho-change.js reads this and, for a login that may change Zoho, offers to create the deal there directly */
    try { const p = dealPayload(r, sig); if (r.zid) b.dataset.zdeal = JSON.stringify({ zid: String(r.zid), kind: (sig && sig.kind) || '', name: p.name, next: p.next, description: p.description }); } catch (e) { /* the copy path still works */ }
    return b;
  };
  const bookmarkHelp = () => {
    const p = el('p', 'cc-ft-sub cc-ft-bm');
    const a = el('a', 'cc-ft-bmlink', 'Fill deal from dashboard'); a.href = DEAL_BOOKMARK; a.title = 'Drag this to your bookmarks bar';
    a.addEventListener('click', (e) => { e.preventDefault(); });
    p.append(document.createTextNode('Create deal copies the details and opens Zoho’s New Deal page. Drag '), a, document.createTextNode(' to your bookmarks bar once, then click it on that page to fill the form. You pick the contact (the Account follows from it), then set Deal Type, Branding and Amount, which Zoho requires; nothing is saved until you press Save in Zoho.'));
    return p;
  };
  const GROUP_LABEL = { commit: 'We owe', advance: 'Move forward', warm: 'Keep warm', fix: 'Fix in Zoho' };
  const actionRow = (a, today, i) => {
    const li = el('li', 'cc-ft-item cc-ft-g-' + a.group + (isLate(a) ? ' is-late' : ''));
    /* a row that says what to fix in Zoho: zoho-change.js adds the button that makes that fix */
    if (a.r && a.r.zid && (a.group === 'fix' || a.type === 'Set their role')) li.dataset.zfix = (a.type === 'Set their role' ? 'roles:' : 'any:') + a.r.zid;
    const key = a.key;
    const tickDay = ticks[key];
    const done = tickDay === today;
    if (done) li.classList.add('cc-ft-done');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = done; cb.setAttribute('aria-label', 'Done today: ' + a.r.name);
    cb.addEventListener('change', () => { if (cb.checked) ticks[key] = today; else delete ticks[key]; writeTicks(ticks); draw(); });
    const n = el('span', 'cc-ft-idx', String(i + 1));
    const main = el('div', 'cc-ft-main');
    const top = el('div', 'cc-ft-top'); top.append(pill(a.type, isLate(a) ? 'bad' : a.group === 'commit' ? 'ink' : a.group === 'advance' ? 'accent' : a.group === 'fix' ? 'warn' : 'muted'), person(a.r));
    main.append(top, el('p', 'cc-ft-what', a.text));
    /* what they wrote, so the reply can be weighed before anything is opened (Dec 27, 2026) */
    if (a.said) main.append(el('q', 'cc-ft-said', cut(a.said, 180)));
    else if (a.type === 'Reply owed' && a.r.owed && a.r.owed.about) main.append(el('p', 'cc-ft-said', cut(a.r.owed.about, 180)));
    if (ways() && a.r.zid) { main.classList.add('has-way'); main.append(ways().block(a.r.zid)); }
    /* the reasons, the how and the draft fold under the row, so the list reads as one line per founder */
    const more = el('div', 'cc-ft-more');
    more.id = 'ft-more-' + String(key).replace(/[^\w-]/g, '_');
    more.append(el('p', 'cc-ft-why', a.why));
    if (a.next && a.next !== a.text) more.append(el('p', 'cc-ft-why', 'How: ' + a.next));
    const chips = el('div', 'cc-ft-chips'); (a.reasons || []).filter(Boolean).forEach((c) => chips.append(el('span', 'cc-ft-chip', c)));
    if (chips.childNodes.length) more.append(chips);
    const ai = aiDraftOf(a.r.zid);
    if (ai) more.prepend(aiBox(ai));
    else if (a.group !== 'fix' && a.r.zid) more.prepend(noneYet(a.r));
    else if (['Reconnect', 'Ask for a meeting', 'Nudge', 'Book the next talk'].includes(a.type)) more.append(draftBox(a.r));
    if (a.type === 'Set their role' && a.r.zid) { const zl = el('a', 'cc-chip', 'Open in Zoho'); zl.href = ZOHO + 'Contacts/' + a.r.zid; zl.target = '_blank'; zl.rel = 'noopener'; more.append(zl); }
    if (a.deal) more.append(dealBtn(a.r, { kind: a.deal }));
    const isOpen = st.rowsOpen.has(key);
    more.hidden = !isOpen;
    if (isOpen) li.classList.add('is-open');
    if (tickDay && tickDay !== today) main.append(el('p', 'cc-ft-why cc-ft-warn', `Ticked ${dayF(tickDay)}, but the data still shows it open.`));
    main.append(more);
    const right = el('div', 'cc-ft-right');
    if (a.score != null) { const s = el('span', 'cc-ft-score', String(a.score)); s.title = 'Score out of 100'; right.append(s); }
    const ex = btn('cc-ft-exp', isOpen ? 'Hide' : 'Details', () => { if (st.rowsOpen.has(key)) st.rowsOpen.delete(key); else st.rowsOpen.add(key); const o = st.rowsOpen.has(key); more.hidden = !o; li.classList.toggle('is-open', o); ex.textContent = o ? 'Hide' : 'Details'; ex.setAttribute('aria-expanded', String(o)); ex.setAttribute('aria-label', (o ? 'Hide details for ' : 'Show details for ') + a.r.name); });
    ex.setAttribute('aria-expanded', String(isOpen)); ex.setAttribute('aria-controls', more.id); ex.setAttribute('aria-label', (isOpen ? 'Hide details for ' : 'Show details for ') + a.r.name);
    if (ai) {
      const sg = btn('cc-ft-sug', KIND_LABEL[ai.kind] || 'Suggested message', () => { if (!st.rowsOpen.has(key)) ex.click(); const t = more.querySelector('.cc-ft-ai textarea'); if (t) t.focus(); }, `${ai.channel} from ${ai.from}, drafted from their history`);
      right.append(sg);
    }
    if (a.skip) { const na = el('span', 'cc-ft-noans'); na.dataset.noreply = a.skip; right.append(na); } /* marks.js mounts "No answer needed" */
    right.append(ex);
    li.append(cb, n, main, right);
    return li;
  };

  /* Mack's review is shared with Quality Assurance (Hemang, Dec 8, 2026): the two checks that read communication are
     worked out here and handed over; the two Zoho-only ones (no role, missing details) are Quality Assurance's own
     `qa_checks` rows, read back here, so each number has one source. */
  const QA_FN = { prio: 'c-fn-prio', owed: 'c-fn-owed', norole: 'c-fn-norole', missing: 'c-fn-missing' };
  let reviewSig = '';
  const publishReview = (rv, feedLoaded) => {
    const out = (list) => list.map((x) => ({ id: x.r.zid, name: x.r.name, company: x.r.company || null, priority: x.r.priority ? String(x.r.priority) : null, assigned: x.r.owner || null, detail: x.detail }));
    const v = { at: rv.at, windowDays: rv.windowDays, feedLoaded: Boolean(feedLoaded), prio: out(rv.prio), owed: out(rv.owed) };
    const sig = JSON.stringify(v);
    window.CC_FN_REVIEW = v;
    if (sig === reviewSig) return;
    reviewSig = sig;
    try { window.dispatchEvent(new CustomEvent('cc-fn-review')); } catch (e) { /* ignore */ }
  };
  const openOnQA = (checkId) => {
    const tab = document.getElementById('tab-qa');
    if (!tab) return;
    tab.click();
    try { window.dispatchEvent(new CustomEvent('cc-qa-open', { detail: { id: checkId } })); } catch (e) { /* ignore */ }
  };

  const st = { showAll: false, pickOpen: null, rowsOpen: new Set(), logDay: null };
  /* the bot's full history is the 10 MB lazy part of the bundle: fetched once, then the page redraws with it */
  let feedObj = null; let feedState = 'idle';
  const loadFeed = () => {
    if (feedState !== 'idle' || typeof window.CC_LAZY !== 'function') return;
    feedState = 'loading';
    /* The history can be asked for from My day while this tab is closed: draw here only when it is the open tab. */
    const landed = () => {
      if (typeof dash.activeTab !== 'function' || dash.activeTab() === 'fn' || dash.activeTab() == null) draw(); else if (typeof dash.stale === 'function') dash.stale('fn');
      try { document.dispatchEvent(new Event('cc-fn-feed')); } catch (e) { /* nobody is waiting */ }
    };
    Promise.resolve().then(() => window.CC_LAZY('cos_feed')).then((f) => { feedObj = f; feedState = f ? 'ok' : 'failed'; landed(); }).catch(() => { feedState = 'failed'; landed(); });
  };
  /* My day (myday.js) reads the same model without this tab being opened: everyone in the Founder Network who is not
     in the B2B campaign, every role, whatever this tab's own chips say. Built once per data, history and set of
     sent marks. `loadFeed` fetches the bot's full history in the background; `cc-fn-feed` says when it has landed. */
  let dayMemo = { key: null, model: null };
  window.CC_FN_DAY = {
    feed: () => feedState,
    loadFeed: () => loadFeed(),
    draftOf: (zid) => aiDraftOf(zid),
    model: () => {
      const base = getBase();
      if (!base) return null;
      const today = E.ctDay(new Date());
      const key = [base, feedObj, window.CC_SENT ? window.CC_SENT.rev() : 0, today, NOTES()];
      if (dayMemo.key && dayMemo.key.every((x, i) => x === key[i])) return dayMemo.model;
      const model = T.build({ model: base.model, d: Object.assign({}, base.d, { sent_marks: window.CC_SENT ? window.CC_SENT.all() : [], closed_marks: closedMarks() }, feedObj ? { cos_feed: feedObj } : null), today, E, notesApi: NOTES(), owner: '', role: '', scope: 'fn' });
      dayMemo = { key, model };
      return model;
    },
  };
  const draw = () => {
    const base = getBase();
    bar.replaceChildren(); body.replaceChildren();
    if (!place()) return;
    const tog = btn(classic ? 'cc-chip' : 'cc-go cc-soft', classic ? 'Back to Founder Network Today' : 'Show the classic views', () => { classic = !classic; draw(); document.dispatchEvent(new CustomEvent('cc-fn-classic')); });
    bar.hidden = !classic;
    if (classic) { bar.append(tog); return; }
    if (!base) { body.append(el('p', 'cc-ft-sub', 'Loading the Founder Network from Zoho and the imported sources…')); return; }
    const today = E.ctDay(new Date());
    loadFeed();
    const sentMarks = window.CC_SENT ? window.CC_SENT.all() : [];
    const CW = ways(); if (!CW) { way = ''; wayOnly = false; }
    const talks = way ? (r) => Boolean(r) && CW.has(r.zid, way, wayOnly) : null;
    const m = T.build({ model: base.model, d: Object.assign({}, base.d, { sent_marks: sentMarks, closed_marks: closedMarks() }, feedObj ? { cos_feed: feedObj } : null), today, E, notesApi: NOTES(), owner, role, scope, talks });
    publishReview(m.review, m.feed.loaded);
    window.CC_FN_MODEL = m; /* Ask Claude (ask.js) reads the people and next moves from here */
    introducedBy = new Map();
    for (const x of base.d.introductions || []) { const k = String(x.id || ''); if (!k || !x.Introduced_By_Contact) continue; if (!introducedBy.has(k)) introducedBy.set(k, []); introducedBy.get(k).push(x.Introduced_By_Contact); }
    if (!way) { ticks = Object.fromEntries(Object.entries(ticks).filter(([k, v]) => v === today || m.actions.some((a) => a.key === k))); writeTicks(ticks); }
    /* every count opens its records: founders behind a scorecard row, a day, a week or a segment */
    const byF = new Map(m.all.map((r) => [r.f, r]));
    const rowOfF = (f) => byF.get(f) || { f, zid: f.zoho ? String(f.zoho.id) : null, name: f.name, company: f.company, owner: f.owner || null, priority: f.priority, stage: E.isB2BTagged(f.zoho) ? 'In the B2B campaign' : '—', light: true };
    const W0 = m.week;
    const inR = (from, to) => (d) => d && d >= from && d <= to;
    const listFor = (key, from, to) => {
      const ok = inR(from, to);
      if (key === 'touched') return m.rows.filter((r) => r.touches.some((x) => x.dir !== 'in' && ok(x.day))).map((r) => ({ r, detail: r.touches.filter((x) => x.dir !== 'in' && ok(x.day)).map((x) => `${dayF(x.day)} ${x.ch}`).join('; ') }));
      if (key === 'twoWay') return m.rows.filter((r) => r.touches.some((x) => x.dir !== 'out' && ok(x.day))).map((r) => ({ r, detail: r.touches.filter((x) => x.dir !== 'out' && ok(x.day)).map((x) => `${dayF(x.day)} ${x.ch}`).join('; ') }));
      if (key === 'meetings') return m.rows.filter((r) => r.meetDays.some(ok)).map((r) => ({ r, detail: r.meetDays.filter(ok).map(dayF).join(', ') }));
      return m.rows.flatMap((r) => r.intros.filter((i) => ok(i.day)).map((i) => ({ r, detail: `${i.kind}: ${i.who || i.company} (${dayF(i.day)})` })));
    };
    const introRows = (r) => r.intros.map((i) => (i.kind === 'Introduced'
      ? { name: i.who, company: i.company, zid: i.id, light: true, stage: 'Introduced by ' + r.name, detail: dayF(i.day) }
      : { name: i.who, company: i.company, light: true, stage: 'Deal referred by ' + r.name, detail: dayF(i.day) }));

    /* header: title, owner filter, freshness */
    const head = el('header', 'cc-ft-head');
    const headTop = el('div', 'cc-ft-headtop'); headTop.append(el('h2', null, 'Founder Network Today')); head.append(headTop);
    const li = m.liExports.map((x) => `${x.who === 'mack' ? 'Mack' : 'Shruti'} ${dayF(x.as_of)}`).join(', ');
    const allN = m.all.length; const fnN = m.all.filter((r) => r.f.inFN).length; const otherN = allN - fnN;
    const fresh = el('p', 'cc-ft-fresh', `${scope === 'b2b' ? 'Founder Network people also in the B2B campaign' : scope === 'all' ? 'Everyone in the Founder Network' : 'Founder Network people outside the B2B campaign'}: ${intF(fnN)} with Founder Network in Relationship Type${otherN ? ` and ${intF(otherN)} more in Zoho the team tagged Founder_Network or named on Telegram` : ''}; never Priority 9 or 11 or Do Not Contact. As of ${dayF(today)} CT. ${m.feed.loaded ? `Email, WhatsApp, Telegram and recorded calls read in full from the Chief of Staff history through ${dayF(m.feed.newest)}` : feedState === 'loading' ? 'Chief of Staff history loading; email and message counts read low until it arrives' : `Chief of Staff history not in this build, so only the newest message each way is read (${dayF(m.digestNewest)})`}; LinkedIn exports ${li || 'not in this build'}.`);
    /* who is in the Founder Network, split by the B2B campaign (Mack, Dec 6, 2026: how many, and filter B2B and non-B2B) */
    const sp = el('div', 'cc-ft-owners cc-ft-scope'); sp.setAttribute('role', 'group'); sp.setAttribute('aria-label', 'Who');
    const SC = m.scopeCounts;
    const scopeChip = (val, label, n, hint) => { const b = btn('cc-chip', `${label} (${intF(n)})`, () => { scope = val; role = ''; try { localStorage.setItem(SCOPE_KEY, val); localStorage.setItem(ROLE_KEY, ''); } catch (e) { /* ignore */ } draw(); }, hint); b.setAttribute('aria-pressed', String(scope === val)); return b; };
    sp.append(el('span', 'cc-ft-lbl', 'Founder Network'), scopeChip('all', 'Everyone', SC.all, 'Founder Network, in the B2B campaign or not'),
      scopeChip('fn', 'Founder Network only', SC.fn, 'Not in the B2B campaign: worked from this page'),
      scopeChip('b2b', 'Also in B2B', SC.b2b, 'Founder Network people who also carry the B2B tag: Shruti works them on the B2B tab'));
    /* Overview (Hemang, Dec 8, 2026: the B2B Partner Funnel's look, and it is the filter): a ring with one slice per
       person by their main role, so the slices add up to everyone; bars for every role held, which overlap; and the
       Zoho fixes. Selecting any part filters the whole page, selecting it again or Reset view clears it. */
    const setRole = (val) => { role = role === val ? '' : val; listJump = Boolean(role); try { localStorage.setItem(ROLE_KEY, role); } catch (e) { /* ignore */ } draw(); };
    const RLABEL = (k) => (k === 'none' ? 'No role set' : k === 'notfn' ? 'Not marked Founder Network' : k === 'prio' ? 'No Priority set' : (T.ROLES[k] || {}).label || k);
    const total = m.tally.people;
    const pct = (n) => (total ? (100 * n) / total : 0);
    const pctF = (n) => { const v = pct(n); return (v > 0 && v < 1 ? v.toFixed(1) : Math.round(v)) + '%'; };
    const MAIN = [...T.ROLE_ORDER, 'none'];
    const groups = MAIN.map((k) => ({ k, list: m.scoped.filter((r) => T.mainRoleOf(r) === k) })).filter((g) => g.list.length);
    const selKey = role.startsWith('main:') ? role.slice(5) : null;
    /* the slice to light: a slice picked on the ring, or the bar picked on the right that has a slice of its own */
    const ringKey = selKey || (groups.some((g) => g.k === role) ? role : null);
    const ov = el('section', 'cc-ft-ov' + (role ? ' cc-ft-ov-on' : '')); ov.id = 'ft-ov'; ov.setAttribute('aria-label', 'Founder Network overview');
    const ovh = el('div', 'cc-ft-ovhead');
    const ovt = el('div'); ovt.append(el('h3', null, 'Who is in the Founder Network'), el('p', 'cc-ft-sub', 'Select a slice or a bar to filter the whole page. Select it again, or Reset view, to see everyone.'));
    const reset = btn('cc-ft-ovreset', 'Reset view', () => setRole(role)); reset.disabled = !role;
    ovh.append(ovt, reset);
    /* the ring */
    const R0 = 74; const C = 2 * Math.PI * R0; const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 200 200'); svg.setAttribute('class', 'cc-ft-ring'); svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'People by main role');
    let at = 0; const gap = groups.length > 1 ? 2.2 : 0;
    for (const g of groups) {
      const len = (C * g.list.length) / (total || 1);
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', '100'); c.setAttribute('cy', '100'); c.setAttribute('r', String(R0)); c.setAttribute('fill', 'none');
      c.setAttribute('stroke', `var(--ft-r-${g.k})`); c.setAttribute('stroke-width', ringKey === g.k ? '30' : '24');
      c.setAttribute('stroke-dasharray', `${Math.max(0.6, len - gap)} ${C}`); c.setAttribute('stroke-dashoffset', String(-at));
      c.setAttribute('transform', 'rotate(-90 100 100)'); c.setAttribute('tabindex', '0'); c.setAttribute('role', 'button');
      c.setAttribute('class', 'cc-ft-slice' + (role && ringKey !== g.k ? ' cc-ft-dim' : '') + (ringKey === g.k ? ' cc-ft-slice-on' : ''));
      const lab = `${RLABEL(g.k)}: ${intF(g.list.length)} (${pctF(g.list.length)})`; c.setAttribute('aria-label', lab);
      const t = document.createElementNS(NS, 'title'); t.textContent = lab + '. Select to filter the page.'; c.append(t);
      c.addEventListener('click', () => setRole('main:' + g.k)); c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRole('main:' + g.k); } });
      svg.append(c); at += len;
    }
    const shown = role ? m.rows.length : total;
    const ctr = el('button', 'cc-ft-ringctr'); ctr.type = 'button'; ctr.title = role ? 'Reset view' : 'Everyone in view';
    const beside = role === 'notfn' || selKey === 'notfn';
    ctr.append(el('small', null, role ? RLABEL(selKey || role) : 'People'), el('b', null, intF(shown)), el('small', null, beside ? `beside the ${intF(total)}` : role ? `of ${intF(total)}` : 'in this view'));
    ctr.addEventListener('click', () => { if (role) setRole(role); });
    const ringWrap = el('div', 'cc-ft-ringwrap'); ringWrap.append(svg, ctr);
    const c1 = el('div', 'cc-ft-ovcol cc-ft-ovring'); c1.append(el('h4', null, 'Main role'), ringWrap);
    /* bars */
    const barRow = (key, label, n, opts) => {
      const o2 = opts || {};
      const on = role === key || selKey === key; /* a slice picked on the ring lights its own bar too */
      const b = btn('cc-ft-ovbar' + (role && !on ? ' cc-ft-dim' : '') + (selKey === key ? ' cc-ft-ovbar-mirror' : ''), null, () => setRole(key), 'Filter the page to them');
      b.setAttribute('aria-pressed', String(role === key));
      const top = el('span', 'cc-ft-ovbartop'); const sw = el('span', 'cc-ft-sw'); sw.style.background = o2.color;
      top.append(sw, el('span', 'cc-ft-ovlab', label), el('b', null, intF(n)), el('small', null, o2.beside ? '' : pctF(n)));
      const track = el('span', 'cc-ft-track'); const fill = el('span', 'cc-ft-fill'); fill.style.width = pct(n) + '%';
      if (o2.agreed != null && n) { fill.style.background = `color-mix(in oklab, ${o2.color} 38%, var(--color-panel))`; const ag = el('span', 'cc-ft-fillag'); ag.style.width = (100 * o2.agreed) / n + '%'; ag.style.background = o2.color; fill.append(ag); } else fill.style.background = o2.color;
      track.append(fill); b.append(top, track);
      if (o2.sub) b.append(el('small', 'cc-ft-ovsub', o2.sub));
      return b;
    };
    const c2 = el('div', 'cc-ft-ovcol'); c2.append(el('h4', null, 'Roles held'));
    for (const x of m.roleCounts) {
      const ag = x.list.filter((r) => ((r.roles || []).find((y) => y.key === x.key) || {}).state === 'agreed').length;
      const agreeable = T.ROLES[x.key] && T.ROLES[x.key].agreed;
      c2.append(barRow(x.key, x.label, x.list.length, { color: `var(--ft-r-${x.key})`, agreed: agreeable ? ag : null, sub: agreeable ? `${intF(ag)} agreed, ${intF(x.list.length - ag)} ${(T.ROLES[x.key] || {}).todo || 'not yet agreed'}` : 'A label, never agreed' }));
    }
    c2.append(el('p', 'cc-ft-ovnote', 'Everyone holding a role, so one person can sit in several bars. The solid part is agreed (a client deal, a signed agreement, a closed platform deal, a signed MNDA, a listing on our website); the light part is ticked in Relationship Type but not agreed yet.'));
    const c3 = el('div', 'cc-ft-ovcol'); c3.append(el('h4', null, 'To fix in Zoho'));
    c3.append(barRow('none', 'No role set', m.needsRole.length, { color: 'var(--ft-r-none)', sub: 'Founder Network is their only value: add a role' }));
    if (m.tally.notMarked.length) c3.append(barRow('notfn', 'Not marked Founder Network', m.tally.notMarked.length, { color: 'var(--ft-r-notfn)', beside: true, sub: 'Not in the count: tagged or named on Telegram, Founder Network not ticked in Relationship Type' }));
    c3.append(barRow('prio', 'No Priority set', m.priorityReview.length, { color: 'var(--ft-r-prio)', sub: 'Founder Network is Priority 1, 3 or 5: set one' }));
    const ovgrid = el('div', 'cc-ft-ovgrid'); ovgrid.append(c1, c2, c3);
    ov.append(ovh, ovgrid);
    ov.append(fresh);
    headTop.append(sp, tog); body.append(head, views, ov);

    /* verdict */
    const pace = T.paceOf(base.model.targets.map((t) => (t.id === 'meetings' && m.meetingsAll.length > (t.actual || 0)
      ? Object.assign({}, t, { actual: m.meetingsAll.length, classicActual: t.actual, status: E.metricStatus({ actual: m.meetingsAll.length, target: t.target, today }).status || t.status }) : t)), today, E.DEFAULTS.campaign.end);
    const q = m.queue;
    const replies = q.commits.filter((a) => a.type === 'Reply owed').length;
    const reading = feedState === 'loading' || (feedState === 'idle' && typeof window.CC_LAZY === 'function');
    const v = el('p', 'cc-ft-verdict');
    const bold = (t) => el('b', null, t);
    const aRows = (list) => list.map((a) => ({ r: a.r, detail: a.text }));
    const repl = q.commits.filter((a) => a.type === 'Reply owed');
    /* What we owe is worked out from every email, chat and call; until that history is in, the counts are of what little the
       page holds without it (49 things, then 128 four seconds later), so they wait for it (Hemang, Dec 24, 2026). */
    if (reading) v.append(el('span', 'cc-ft-reading', 'Reading the email, chat and call history. What we owe and the best next moves show here once it is in, usually within seconds. '));
    else {
      const one = q.owed.length === 1;
      v.append(clickable(bold(`${intF(q.owed.length)} ${one ? 'thing' : 'things'} we owe`), () => openList(v, 'Things we owe', aRows(q.owed)), 'Things we owe'), document.createTextNode(' ('), clickable(el('span', null, `${replies} ${replies === 1 ? 'reply' : 'replies'}`), () => openList(v, 'Replies we owe', aRows(repl)), 'Replies we owe'), document.createTextNode('), then '), clickable(bold(`${intF(q.moves.length)} ${q.moves.length === 1 ? 'person' : 'people'}`), () => openList(v, 'People with a next move', aRows(q.moves)), 'People with a next move'), document.createTextNode(' with a next move. '));
    }
    /* the week against its goals: what is met is said first, then what is still to go. The period's pace is under Meetings. */
    const WG = T.SET.weekGoals; const GO = [['touched', 'person to write to', 'people to write to'], ['twoWay', 'conversation both ways', 'conversations both ways'], ['meetings', 'meeting', 'meetings'], ['intros', 'introduction', 'introductions']];
    const wkN = (k) => (m.week.thisWeek[k] || []).length; const toGo = GO.filter(([k]) => wkN(k) < WG[k]); const hit = GO.length - toGo.length;
    const say = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
    if (!reading && !way) v.append(document.createTextNode(!toGo.length ? `All four goals for this week are met: ${wkN('touched')} people written to, ${wkN('twoWay')} conversations both ways, ${wkN('meetings')} meetings and ${wkN('intros')} introductions.`
      : `${hit ? `${hit} of the 4 goals for this week ${hit === 1 ? 'is' : 'are'} met. ` : ''}Still to go this week: ${say(toGo.map(([k, a, b]) => { const n = WG[k] - wkN(k); return `${n} ${n === 1 ? a : b}`; }))}.`));
    head.append(v);
    /* the filter counts the network as the page does: whoever is not marked Founder Network yet is listed and never counted */
    const reachFN = m.reach.filter((r) => r.f.inFN);
    if (CW) head.append(CW.bar({ id: 'ft-ways', people: (reachFN.length ? reachFN : m.reach).map((r) => r.zid), now: way, only: wayOnly, take: (k, only) => { way = k; wayOnly = Boolean(only); draw(); } }));
    if (role) { const flt = el('p', 'cc-ft-filter'); flt.append(document.createTextNode(`Only ${RLABEL(selKey || role)}: ${intF(m.rows.length)} of ${intF(total)}. `), btn('cc-go', 'Show everyone', () => setRole(role))); head.append(flt); }
    vb.work.t.textContent = reading ? 'Reading the history' : `${intF(q.owed.length)} owed, ${intF(q.moves.length)} next moves`;
    vb.meetings.t.textContent = `${intF(wkN('meetings'))} held this week, ${intF(m.week.booked.length)} booked`;
    vb.numbers.t.textContent = `${intF(total)} people, ${intF(m.clients.length)} clients to win`;

    /* ---------- Mack's view, in the order he asked for it on the Dec 6, 2026 call ---------- */
    const everyone = (owner === '' || owner == null) && !role && !way;
    /* 0. Founder Network + Client, first among all founders (Mack, Dec 7, 2026) */
    const csvOut = (rows, file) => {
      const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const blob = new Blob(['\ufeff' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    /* a row with no move says why instead of a dash (Hemang, Dec 8, 2026) */
    const noMove = (td, r) => {
      const t = r.lastTouch;
      if (r.resting && r.resting.ch === 'wait') { td.append(el('b', null, 'Waiting until ' + dayF(r.resting.day)), document.createTextNode(': they asked us to come back then')); return td; }
      if (t && t.dir === 'out') { td.append(el('b', null, 'Waiting on them'), document.createTextNode(` since ${dayF(t.day)}`)); return td; }
      if (t) { td.append(el('b', null, 'Nothing due yet'), document.createTextNode(`: last contact ${dayF(t.day)}`)); return td; }
      td.textContent = 'Nothing due yet'; return td;
    };
    const lastCell = (r) => { const td = el('td', null, r.lastTouch ? `${dayF(r.lastTouch.day)} · ${r.lastTouch.ch}${r.lastTouch.dir === 'in' ? ' (them)' : r.lastTouch.dir === 'out' ? ' (us)' : ''}` : 'No contact on record'); if (r.sinceTouch != null) td.append(el('small', null, ago(r.sinceTouch))); return td; };
    const peopleTable = (head, list, cells) => {
      const wrap = el('div', 'cc-ft-tablewrap'); const t = el('table', 'cc-ft-tbl');
      const hr = el('tr'); head.forEach((x) => { const th = el('th', null, x); th.scope = 'col'; hr.append(th); });
      const thead = el('thead'); thead.append(hr); const tb = el('tbody');
      for (const x of list) { const tr = el('tr'); tr.append(...cells(x)); tb.append(tr); }
      t.append(thead, tb); wrap.append(t); return wrap;
    };
    /* the people behind a slice or bar open under the overview, only once one is clicked (Hemang, Dec 8, 2026) */
    const drawListed = () => {
      const roleLab = !role ? '' : role.startsWith('main:') ? 'main role ' + ((T.ROLES[role.slice(5)] || {}).label || (role === 'main:none' ? 'No role set' : 'Not marked Founder Network')) : role === 'none' ? 'No role set' : role === 'notfn' ? 'Not marked Founder Network' : role === 'prio' ? 'No Priority set' : ((m.roleCounts.find((x) => x.key === role) || {}).label || role);
      const scopeLab = scope === 'b2b' ? 'Also in B2B' : scope === 'all' ? 'Everyone in the Founder Network' : 'Founder Network only';
      if (!role) return;
      const lc = el('div', 'cc-ft-ovlist'); lc.id = 'ft-list'; lc.setAttribute('role', 'region');
      const lh = el('div', 'cc-ft-ovlisthead');
      const lt0 = el('h4', null, (roleLab.startsWith('main role') ? roleLab.slice(10) : roleLab) + ' '); lt0.append(el('span', 'cc-ft-hcount', `(${intF(m.listed.length)})`));
      lc.setAttribute('aria-label', lt0.textContent);
      const closeB = btn('cc-chip', 'Close', () => setRole(role)); closeB.setAttribute('aria-label', 'Close this list and clear the selection');
      lh.append(lt0, closeB); lc.append(lh);
      lc.append(el('p', 'cc-ft-sub', [scopeLab, roleLab.startsWith('main role') ? 'main role, one slice per person' : 'anyone holding it'].join(' · ') + '. Click a column heading to sort.'));
      if (m.listed.length) {
        const fullDay = (d) => { const x = new Date(d + 'T12:00:00Z'); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); };
        const wrap = peopleTable(['Person', 'Company', 'Priority', 'CRM owner', 'Roles', 'Relationship Type', 'Last contact', 'Days quiet', ...wayHead(), 'Warmth', 'Next step'], m.listed, (x) => {
          const r = x.r;
          const p0 = el('td'); const nl = el('span', 'cc-ft-nameline'); nl.append(nameBtn(r)); if (r.handoff) nl.append(el('span', 'cc-ft-tag', 'With Shruti')); p0.append(nl);
          const lt = el('td'); if (r.lastTouch) { lt.append(document.createTextNode(fullDay(r.lastTouch.day))); lt.append(el('small', null, r.lastTouch.ch + (r.lastTouch.dir === 'in' ? ' (them)' : r.lastTouch.dir === 'out' ? ' (us)' : ''))); } else lt.textContent = 'No contact on record';
          const w = el('td'); if (r.warmth) { w.append(document.createTextNode(String(r.warmth.score))); w.append(el('small', null, r.warmth.band)); } else w.textContent = '—';
          const roles = (r.roles && r.roles.length) ? T.rolesLine(r.roles) : r.needsRole ? 'No role set' : (r.f && !r.f.inFN && !r.handoff) ? 'Not Founder Network in Zoho' : '—';
          const mv = el('td'); if (x.move) { const tx = x.move.text || ''; const dup = x.move.type && tx.toLowerCase().startsWith(String(x.move.type).toLowerCase()); mv.append(el('b', null, x.move.type && !dup ? x.move.type + ': ' : ''), document.createTextNode(tx)); } else noMove(mv, r);
          return [p0, el('td', null, r.company || '—'), el('td', null, r.priority ? String(r.priority) : '—'), el('td', null, r.owner || 'Not assigned'), el('td', null, roles),
            el('td', null, T.rtList(r.f.zoho && r.f.zoho.Relationship_Type).join(', ') || '—'), lt, el('td', null, r.sinceTouch != null ? String(r.sinceTouch) : '—'), ...wayCell(r.zid), w, mv];
        });
        wrap.classList.add('cc-ft-listwrap');
        lc.append(wrap);
        const row = el('div', 'cc-ft-btnrow');
        row.append(btn('cc-chip', 'Download CSV', () => csvOut([['Name', 'Company', 'Title', 'Priority', 'Owner', 'Relationship Type', 'Roles', 'In B2B campaign', 'Last contact', 'Channel', 'Days quiet', ...(CW ? CW.CSV : []), 'Warmth', 'Next step', 'Zoho']]
          .concat(m.listed.map((x) => [x.r.name, x.r.company || '', (x.r.f && x.r.f.title) || '', x.r.priority || '', x.r.owner || '', T.rtList(x.r.f.zoho && x.r.f.zoho.Relationship_Type).join('; '), T.rolesLine(x.r.roles || []), x.r.handoff ? 'Yes' : 'No', x.r.lastTouch ? x.r.lastTouch.day : '', x.r.lastTouch ? x.r.lastTouch.ch : '', x.r.sinceTouch != null ? x.r.sinceTouch : '', ...(CW ? CW.csv(x.r.zid) : []), x.r.warmth ? x.r.warmth.score : '', x.move ? x.move.text : '', ZOHO + 'Contacts/' + x.r.zid])), `founder-network-view-${today}.csv`)));
        lc.append(row);
      } else lc.append(el('p', 'cc-ft-sub', 'Nobody in this selection.'));
      ov.append(lc);
      if (listJump) { listJump = false; requestAnimationFrame(() => lc.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }
    };
    drawListed();
    /* Mack's review (Hemang, Dec 8, 2026): four checks across everyone only in the Founder Network (the B2B tag means
       handed over to Shruti, so never counted); each clears itself once Zoho is fixed */
    {
      const rv = m.review;
      const byZid = new Map(rv.people.map((r) => [String(r.zid), r]));
      const qa = rowsOf('qa_checks');
      const qaRows = (id) => { const c = (qa || []).find((x) => x.id === id); return c ? c.rows.map((x) => { const r = byZid.get(String(x.id)); return r ? { r, detail: x.detail || '' } : { name: x.name, company: x.company, zid: x.id, light: true, detail: x.detail || '' }; }) : null; };
      const rc0 = card('ft-review', "Mack's review", [`Everyone with Founder Network in Relationship Type who has not been handed over to the B2B campaign, whatever their role: someone carrying the B2B tag is Shruti's and is never counted here. Each check clears itself once Zoho is fixed, at the next hourly build. Priority 9, 11 and Do Not Contact are never here.`,
        `Priority follows where they stand. 1: talked, and interested or helping us (an introduction or a referred deal in the last year, a signed referral agreement, an advisor listed on our websites, an open or won client deal, a meeting booked, a meeting or recorded call in the last ${rv.windowDays} days, or a business conversation both ways in that time). 3: talked about business but nothing scheduled, or less interested (a meeting or call before that, a business conversation with no meeting, or a lost client deal). Going along to client meetings with us is not visible in the records yet, so that kind of help shows only through introductions, referrals or the advisor listing. 5: not talked about business yet. A signed partner keeps 99, and 9 takes someone out of the network. Whether a conversation was about business is read once a day by Claude from the messages themselves; until it has read someone, only meetings and calls count. A recent exchange on a channel nobody captured does not count.`,
        'Follow-up we owe: their message is newer than ours and still unanswered, or a conversation note says the next move is ours.',
        'No role and missing details are the same checks Quality Assurance lists under Contacts; Open on Quality Assurance shows them there with the rest of the data checks.']);
      const items = [
        ['prio', 'Priority doesn’t match where they stand', reading ? null : rv.prio, `Each row's button sets the suggested Priority in Zoho; Other picks 1, 3, 5 or 9 (9 takes them out of the network). The reason is in the Detail column.`],
        ['norole', 'No role beyond Founder Network', qaRows(QA_FN.norole), 'Set their role(s) in Relationship Type: Client, Referral Partner, Platform Provider, Advisor, Private Advisor, Employee/Contractor, Introducer, Vendor or Personal.'],
        ['missing', 'Missing email, phone, LinkedIn, Account or title', qaRows(QA_FN.missing), 'Add what is missing in Zoho; the Detail column names it.'],
        ['owed', 'We owe them a reply or a follow-up', reading ? null : rv.owed, 'Reply, or close the loop and record it.'],
      ];
      const ul = el('ul', 'cc-ft-review');
      for (const [k, label, listAll, fix] of items) {
        const list = listAll && talks ? listAll.filter((x) => talks(x.r || x)) : listAll;
        const li = el('li', 'cc-ft-revrow' + (list && !list.length ? ' is-clear' : ''));
        const n = list == null ? el('span', 'cc-ft-revn', '—') : list.length ? num(list.length, () => rc0, "Mack's review: " + label, list, fix, k) : el('span', 'cc-ft-revn', '0');
        if (list && list.length) n.classList.add('cc-ft-revn');
        const txt = el('span', 'cc-ft-revlbl', label);
        const tail = el('small', null, list == null ? (reading && (k === 'prio' || k === 'owed') ? 'Reading the history' : 'Quality Assurance has not loaded the Zoho records yet') : list.length ? '' : 'Clear');
        const go = btn('cc-chip cc-ft-revqa', 'Open on Quality Assurance', () => openOnQA(QA_FN[k]), 'Show this check on the Quality Assurance tab');
        li.append(n, txt, tail, go);
        ul.append(li);
      }
      rc0.append(ul);
      if (feedState !== 'ok' && !reading) rc0.append(el('p', 'cc-ft-sub', 'Chief of Staff history is not in this build, so email and messages count only through the newest message each way.'));
      body.append(rc0);
    }

    /* Who introduced whom (Hemang, Dec 8, 2026: "Ketul introduced Hemal Doshi, Hemal introduced N people"): a network web
       of every Introduced By link in Zoho, Founder Network or not, whatever the chips above say. Selecting a person
       shows their branch (who brought them in, and everyone downstream) and offers their brief. */
    {
      const OURS = ['mack akhani', 'hemang dwivedi', 'shruti', 'himanshu', 'vansh thakkar'];
      const ours = (n) => { const x = str(n).toLowerCase().trim(); return OURS.some((o) => x === o || x.startsWith(o + ' ')); };
      const zq = new Map((rowsOf('qa_contact_rows') || []).map((c) => [String(c.id), c]));
      const who = (id) => { const c = zq.get(id); if (!c) return null; const camps = c.camps || [];
        return { name: c.name, company: c.account, group: ours(c.name) ? 'team' : camps.includes('rp') ? 'b2b' : camps.includes('fn') ? 'fn' : 'other' }; };
      const G = T.introGraph(base.d.introductions || [], who);
      for (const n of G.nodes) if (n.group === 'other' && ours(n.name)) n.group = 'team';
      const GROUPS = [['fn', 'Founder Network'], ['b2b', 'In the B2B campaign'], ['team', 'Our team'], ['other', 'Neither, or not in this build']];
      const byZ = new Map(m.all.map((r) => [String(r.zid), r]));
      const itemOf = (n, detail) => { const r = byZ.get(n.id); return r ? { r, detail } : { zid: n.id, name: n.name, company: n.company, light: true, detail }; };
      const nameOf = (id) => (G.byId.get(id) || { name: '—' }).name;
      const edgeItems = (ids) => G.edges.filter((e) => !ids || ids.has(e.to)).map((e) => itemOf(G.byId.get(e.to), `Introduced by ${nameOf(e.from)}${e.day ? ', added ' + dayF(e.day) : ''}`));
      const wc = card('ft-web', 'Who introduced whom', ['Every Introduced By link in Zoho, on the old single field and the new Introduced By People field, for anyone: Founder Network, the B2B campaign, our team, or nobody yet. A chain keeps going wherever it leaves the network, so Ketul to Hemal to the people Hemal brought in reads as one line.',
        'Each dot is a person and each arrow runs from the introducer to the person they introduced; a bigger dot has brought in more people, counting everyone downstream. Names show on people who introduced someone; hover or select a dot for the rest. Select a person to see their branch: who introduced them, and everyone after them. Scroll or pinch to zoom, drag to pan.',
        'Only introductions recorded in Zoho show. Client deals referred by someone are in Introductions received below, not here, and the date is when the contact was added to Zoho, since Zoho records no date for the introduction itself.']);
      const wh = wc.querySelector('h3');
      wh.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${intF(G.edges.length)} introductions by ${intF(G.introducers.length)} people)`), () => openList(wc, 'Everyone introduced to us', edgeItems(null)), 'Every introduction'));
      if (!G.edges.length) { wc.append(el('p', 'cc-ft-empty', 'No introductions are recorded in Zoho in this build.')); body.append(wc); }
      else {
        if (webFocus && !G.byId.has(webFocus)) webFocus = null;
        const lead = G.introducers[0];
        const sub = el('p', 'cc-ft-sub');
        sub.append(document.createTextNode(`The longest chain runs ${G.longest} introduction${G.longest === 1 ? '' : 's'} deep. `));
        if (lead) { sub.append(document.createTextNode('The widest reach is '), btn('cc-ft-name', lead.name, () => setFocus(lead.id), 'Show their branch'), document.createTextNode(`, with ${lead.out.length} introduced directly and ${lead.reach} in all.`)); }
        const starts = el('div', 'cc-ft-webstarts'); starts.append(el('span', 'cc-ft-muted', 'Start from:'));
        G.introducers.slice(0, 8).forEach((n) => { const c = btn('cc-chip', `${n.name} · ${n.reach}`, () => setFocus(n.id), `${n.name}: ${n.out.length} introduced directly, ${n.reach} in all`); if (webFocus === n.id) c.classList.add('is-on'); starts.append(c); });
        const legend = el('ul', 'cc-ft-weblegend');
        for (const [k, label] of GROUPS) { const cnt = G.nodes.filter((n) => n.group === k).length; if (!cnt) continue; const li = el('li'); const sw = el('i', 'cc-ft-websw cc-ft-wg-' + k); sw.setAttribute('aria-hidden', 'true'); li.append(sw, document.createTextNode(`${label} ${cnt}`)); legend.append(li); }
        const fbar = el('div', 'cc-ft-webfocus');
        const wrap = el('div', 'cc-ft-webwrap');
        const resetB = btn('cc-chip', 'Reset view', () => { webFocus = null; paint(); if (zoomReset) zoomReset(); }, 'Show everyone and the whole web');
        const top = el('div', 'cc-ft-webtop'); top.append(legend, resetB);
        wc.append(sub, starts, top, fbar, wrap);
        let paint = () => {}; let zoomReset = null;
        const setFocus = (id) => { webFocus = webFocus === id ? null : id; paint(); starts.querySelectorAll('.cc-chip').forEach((c) => c.classList.toggle('is-on', c.title.startsWith(nameOf(webFocus) + ':'))); };
        const drawFocus = () => {
          fbar.replaceChildren(); fbar.hidden = !webFocus; if (!webFocus) return;
          const n = G.byId.get(webFocus); const down = G.down(n.id); const up = [...G.up(n.id)];
          const line = el('p');
          line.append(el('b', null, n.name), document.createTextNode(n.company ? ` (${n.company})` : ''), document.createTextNode(`: introduced ${n.out.length} directly, ${down.size} in all`));
          if (n.in.length) { line.append(document.createTextNode('; introduced by ')); n.in.forEach((k, i) => { if (i) line.append(document.createTextNode(', ')); line.append(btn('cc-ft-name', nameOf(k), () => setFocus(k), 'Show their branch')); }); }
          if (up.length > n.in.length) line.append(document.createTextNode(` (${up.length} people up the chain)`));
          line.append(document.createTextNode('.'));
          const acts = el('div', 'cc-ft-webacts');
          if (zq.has(n.id) && window.CC_BRIEF) acts.append(btn('cc-chip', 'Open their brief', () => window.CC_BRIEF(n.id)));
          else acts.append(btn('cc-chip', 'Open in Zoho', () => window.open(ZOHO + 'Contacts/' + n.id, '_blank', 'noopener')));
          if (down.size) acts.append(btn('cc-chip', `List the ${down.size} they brought in`, () => openList(wc, `Brought in through ${n.name}`, edgeItems(down))));
          acts.append(btn('cc-chip', 'Show everyone', () => setFocus(n.id)));
          fbar.append(line, acts);
        };
        /* the web needs d3 (loaded by the page); without it the nested list below is the whole card */
        if (window.d3) {
          const d3 = window.d3; const NS = 'http://www.w3.org/2000/svg';
          const sig = G.edges.map((e) => e.from + '>' + e.to).sort().join('|');
          const R = (n) => 5 + 3 * Math.sqrt(G.down(n.id).size);
          if (webLayout.sig !== sig) {
            const sn = G.nodes.map((n) => ({ id: n.id, r: R(n) })); const sl = G.edges.map((e) => ({ source: e.from, target: e.to }));
            const sim = d3.forceSimulation(sn).force('link', d3.forceLink(sl).id((d) => d.id).distance(46).strength(0.9))
              .force('charge', d3.forceManyBody().strength(-120)).force('collide', d3.forceCollide((d) => d.r + 7))
              .force('x', d3.forceX(0).strength(0.05)).force('y', d3.forceY(0).strength(0.08)).stop();
            for (let i = 0; i < 400; i += 1) sim.tick();
            webLayout = { sig, pos: new Map(sn.map((d) => [d.id, [d.x, d.y]])) };
          }
          const P = (id) => webLayout.pos.get(id) || [0, 0];
          const xs = G.nodes.map((n) => P(n.id)[0]); const ys = G.nodes.map((n) => P(n.id)[1]);
          const pad = 70; const x0 = Math.min(...xs) - pad; const y0 = Math.min(...ys) - pad; const w = Math.max(...xs) - x0 + pad; const h = Math.max(...ys) - y0 + pad;
          const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`); svg.setAttribute('class', 'cc-ft-websvg');
          svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', `Introductions web: ${G.nodes.length} people, ${G.edges.length} introductions`);
          const defs = document.createElementNS(NS, 'defs'); defs.innerHTML = '<marker id="cc-ft-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="cc-ft-webarrow"/></marker>';
          const gz = document.createElementNS(NS, 'g'); svg.append(defs, gz);
          const gE = document.createElementNS(NS, 'g'); const gN = document.createElementNS(NS, 'g'); gz.append(gE, gN);
          const lines = G.edges.map((e) => {
            const [ax, ay] = P(e.from); const [bx, by] = P(e.to); const dx = bx - ax; const dy = by - ay; const len = Math.hypot(dx, dy) || 1;
            const ra = R(G.byId.get(e.from)) + 1; const rb = R(G.byId.get(e.to)) + 3;
            const l = document.createElementNS(NS, 'line');
            l.setAttribute('x1', ax + (dx * ra) / len); l.setAttribute('y1', ay + (dy * ra) / len); l.setAttribute('x2', bx - (dx * rb) / len); l.setAttribute('y2', by - (dy * rb) / len);
            l.setAttribute('class', 'cc-ft-webedge'); l.setAttribute('marker-end', 'url(#cc-ft-arrow)');
            const t = document.createElementNS(NS, 'title'); t.textContent = `${nameOf(e.from)} introduced ${nameOf(e.to)}`; l.append(t);
            gE.append(l); return { e, l };
          });
          const dots = G.nodes.map((n) => {
            const [x, y] = P(n.id); const g = document.createElementNS(NS, 'g'); g.setAttribute('transform', `translate(${x},${y})`);
            g.setAttribute('class', 'cc-ft-webnode cc-ft-wg-' + n.group + (n.out.length ? ' is-intro' : '')); g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
            const reach = G.down(n.id).size;
            g.setAttribute('aria-label', `${n.name}${n.company ? ', ' + n.company : ''}: introduced ${n.out.length} directly, ${reach} in all. Show their branch.`);
            const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', R(n));
            const t = document.createElementNS(NS, 'title'); t.textContent = `${n.name}${n.company ? ' · ' + n.company : ''}\n${GROUPS.find((x) => x[0] === n.group)[1]}\nIntroduced ${n.out.length} directly, ${reach} in all${n.in.length ? '\nIntroduced by ' + n.in.map(nameOf).join(', ') : ''}`;
            const tx = document.createElementNS(NS, 'text'); tx.textContent = n.name; tx.setAttribute('y', -R(n) - 5); tx.setAttribute('text-anchor', 'middle');
            g.append(t, c, tx);
            g.addEventListener('click', (ev) => { ev.stopPropagation(); setFocus(n.id); });
            g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setFocus(n.id); } });
            gN.append(g); return { n, g };
          });
          svg.addEventListener('click', () => { if (webFocus) { webFocus = null; paint(); } });
          paint = () => {
            const br = webFocus ? G.branch(webFocus) : null;
            svg.classList.toggle('has-focus', Boolean(br));
            for (const { n, g } of dots) { g.classList.toggle('is-on', Boolean(br && br.has(n.id))); g.classList.toggle('is-sel', n.id === webFocus); }
            for (const { e, l } of lines) l.classList.toggle('is-on', Boolean(br && br.has(e.from) && br.has(e.to)));
            drawFocus();
          };
          wrap.append(svg);
          const zoom = d3.zoom().scaleExtent([0.4, 5]).on('zoom', (ev) => gz.setAttribute('transform', ev.transform));
          d3.select(svg).call(zoom).on('dblclick.zoom', null);
          zoomReset = () => d3.select(svg).call(zoom.transform, d3.zoomIdentity);
        } else {
          paint = drawFocus;
          wrap.append(el('p', 'cc-ft-sub', 'The web needs the chart library, which did not load; the list below has every introduction.'));
        }
        /* the same links as a nested list: readable without the picture, and by a screen reader */
        const tree = el('div', 'cc-ft-webtree');
        const branchList = (id, path) => {
          const ul = el('ul');
          for (const k of G.byId.get(id).out) {
            const n = G.byId.get(k); const li = el('li'); li.append(btn('cc-ft-name', n.name, () => { setFocus(k); wc.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 'Show their branch'));
            if (n.company) li.append(el('small', null, ' ' + n.company));
            if (n.out.length && !path.has(k)) li.append(branchList(k, new Set([...path, k]))); else if (n.out.length) li.append(el('small', null, ' (already shown above)'));
            ul.append(li);
          }
          return ul;
        };
        const tops = G.introducers.filter((n) => !n.in.length);
        const covered = new Set(tops.flatMap((n) => [n.id, ...G.down(n.id)]));
        const rest = G.introducers.filter((n) => !covered.has(n.id));
        const rootUl = el('ul');
        for (const n of [...tops, ...rest]) { const li = el('li'); li.append(btn('cc-ft-name', n.name, () => { setFocus(n.id); wc.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 'Show their branch'), el('small', null, ` ${n.out.length} directly, ${n.reach} in all`)); li.append(branchList(n.id, new Set([n.id]))); rootUl.append(li); }
        tree.append(rootUl);
        wc.append(fold(`As a list: ${tops.length + rest.length} chains`, tree));
        paint();
        body.append(wc);
      }
    }
    if (!role) {
      const CL_GOAL = 200; const CL_FIRST = 10;
      const cl = card('ft-clients', 'Founder Network + Client', ['People who know Mack well and could buy from us directly: Client and Founder Network both in Relationship Type, the same as the Zoho view Relationship Type includes all Client, Founder Network with tag is not May 2026 - 100 B2B. The Founder Network chips decide whether people in the B2B campaign are in; Priority 9 and 11 and Do Not Contact are never here.',
        'They come first among all founders: they are harder to reach than partners, so they are worked before anyone else. Nurture them first; anyone with a live project is activated right away. Within the list, the most recent contact comes first; people with no contact on record come last, warmest first.',
        `Mack's goal is ${CL_GOAL}, drawn from the Founder Network itself (people who have worked with him or seen his work), not from ICP research. To add someone, add Client to their Relationship Type in Zoho; they appear here after the next hourly build.`]);
      const ch = cl.querySelector('h3'); ch.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', way ? `(${intF(m.clients.length)})` : `(${intF(m.clients.length)} of ${CL_GOAL})`), () => openList(cl, 'Founder Network + Client', m.clients.map((x) => ({ r: x.r, detail: x.move ? x.move.text : '' }))), 'Founder Network + Client'));
      const never = m.clients.filter((x) => !x.r.lastTouch); const fresh30 = m.clients.filter((x) => x.r.sinceTouch != null && x.r.sinceTouch <= 30);
      const bar0 = el('div', 'cc-ft-clbar'); const fill = el('span'); fill.style.width = Math.min(100, (100 * m.clients.length) / CL_GOAL) + '%'; bar0.append(fill); bar0.setAttribute('role', 'img'); bar0.setAttribute('aria-label', `${m.clients.length} of ${CL_GOAL}`);
      const cs = el('p', 'cc-ft-sub');
      cs.append(num(fresh30.length, () => cl, 'Founder Network + Client: contact in the last 30 days', fresh30.map((x) => ({ r: x.r, detail: x.move ? x.move.text : '' }))), document.createTextNode(' in touch in the last 30 days, '),
        num(never.length, () => cl, 'Founder Network + Client: no contact on record', never.map((x) => ({ r: x.r, detail: x.move ? x.move.text : '' }))), document.createTextNode(` with no contact on record.${way ? '' : ` ${intF(Math.max(0, CL_GOAL - m.clients.length))} more to reach ${CL_GOAL}.`}`));
      if (!way) cl.append(bar0);
      cl.append(cs);
      if (m.clients.length) {
        const all = Boolean(tgOpen.clients); const list = all ? m.clients : m.clients.slice(0, CL_FIRST);
        cl.append(peopleTable(['Person', 'Last contact', ...wayHead(), 'Warmth', 'Next move'], list, (x) => {
          const w = el('td'); if (x.r.warmth) w.append(warmPill(x.r.warmth)); else w.textContent = '—';
          const mv = el('td'); if (x.move) { mv.append(el('b', null, x.move.type || ''), document.createTextNode(x.move.type ? ': ' : ''), document.createTextNode(x.move.text || '')); } else noMove(mv, x.r);
          const p0 = el('td'); p0.append(person(x.r));
          return [p0, lastCell(x.r), ...wayCell(x.r.zid), w, mv];
        }));
        const row = el('div', 'cc-ft-btnrow');
        if (m.clients.length > CL_FIRST) row.append(btn('cc-chip', all ? `Show the first ${CL_FIRST}` : `Show all ${m.clients.length}`, () => { tgOpen.clients = !all; draw(); }));
        row.append(btn('cc-chip', 'Download CSV', () => csvOut([['Name', 'Company', 'Priority', 'Owner', 'Roles', 'In B2B campaign', 'Last contact', 'Channel', ...(CW ? CW.CSV : []), 'Warmth', 'Next move', 'Zoho']]
          .concat(m.clients.map((x) => [x.r.name, x.r.company || '', x.r.priority || '', x.r.owner || '', T.rolesLine(x.r.roles || []), x.r.handoff ? 'Yes' : 'No', x.r.lastTouch ? x.r.lastTouch.day : '', x.r.lastTouch ? x.r.lastTouch.ch : '', ...(CW ? CW.csv(x.r.zid) : []), x.r.warmth ? x.r.warmth.score : '', x.move ? x.move.text : '', ZOHO + 'Contacts/' + x.r.zid])), `founder-network-client-${today}.csv`)));
        cl.append(row);
      } else cl.append(el('p', 'cc-ft-sub', way ? 'None of the people shown has Client in Relationship Type.' : 'Nobody in scope has Client and Founder Network in Relationship Type yet.'));
      body.append(cl);

    }

    /* 1. named on Telegram, not in Zoho */
    if (everyone && m.tgMissing.length) {
      const tg = card('ft-tg', 'Named on Telegram, not in Zoho', ['People named in the team’s Telegram chats (the export of Oct 20, 2026: the Founder Network group and the other team chats in it, messages and screenshots) with no Zoho contact found by LinkedIn profile, name or close spelling, newest mention first. Under each name: the latest mention, who posted it and what it said, so it can be found in Telegram. Add each in Zoho with Relationship Type Founder Network, or search Zoho first if the name is spelled differently there.',
        'Read from the reviewed Telegram roster taken at the last import, so someone named in the chats since then is not here yet. A name the review marked as not a person is left out; a first name alone says it needs the full name.',
        'Possibly in Zoho as: Zoho contacts with the same first name, up to three. A last-name start written on Telegram (Sreekar P) must match; a hint in brackets (COPE DFW, Fiserv) found in their company or title, and Founder Network, rank them higher. Probably already in Zoho, at the top, is a last-name start or hint that matches, or the only Founder Network contact with that first name. Nothing here is joined for you: Same person or Different is kept in this browser only, and Download confirmed matches gives the file that clears the row for everyone once it is folded into the Telegram roster.']);
      const th = tg.querySelector('h3');
      const verdicts = tgVerdicts(base.d.fn_tg_matches);
      const zc = zohoContacts(base.d);
      const rowsAll = m.tgMissing.map((x) => {
        const v = verdicts[x.name] || {};
        const diff = new Set(v.diff || []);
        const c = zc ? T.tgCandidates(x, zc.list.filter((z) => !diff.has(String(z.id))), { isStaff: (z) => zc.staff.has(String(z.id)) }) : null;
        return { x, v, c };
      });
      const confirmed = rowsAll.filter((r) => r.v.same && !r.v.same.shared);
      const open = rowsAll.filter((r) => !r.v.same);
      const strong = open.filter((r) => r.c && r.c.strong);
      const rest = open.filter((r) => !(r.c && r.c.strong));
      th.append(document.createTextNode(' '), el('span', 'cc-ft-hcount', `(${open.length})`));
      const setV = (name, fn) => { const all = readTgMatch(); const v = Object.assign({ diff: [] }, all[name] || {}); fn(v); if (!v.same && !(v.diff || []).length) delete all[name]; else all[name] = v; writeTgMatch(all); draw(); };
      const candCell = (r) => {
        const td = el('td', 'cc-ft-cands');
        if (!r.c) { td.append(el('small', null, 'Zoho contacts not loaded')); return td; }
        if (!r.c.cands.length) {
          const p = T.tgNameParts(r.x.name);
          td.append(el('small', null, !p.first || p.first.length < 2 ? 'No first name to search on' : p.lastStart ? `No ${cap(p.first)} in Zoho with a last name starting ${cap(p.lastStart)}` : `No ${cap(p.first)} in Zoho`));
          return td;
        }
        for (const k of r.c.cands) {
          const z = k.z; const w = el('div', 'cc-ft-cand');
          const nm = [z.First_Name, z.Last_Name].filter(Boolean).join(' ');
          const a = el('a', 'cc-ft-name', nm); a.href = ZOHO + 'Contacts/' + z.id; a.target = '_blank'; a.rel = 'noopener'; a.dataset.cid = String(z.id);
          const acct = z.Account_Name && typeof z.Account_Name === 'object' ? z.Account_Name.name : z.Account_Name;
          w.append(a, el('small', null, [z.Title, acct].filter(Boolean).join(' · ') || 'No title or company in Zoho'));
          if (k.reasons.length) w.append(el('small', 'cc-ft-candwhy', 'Matches: ' + k.reasons.join('; ')));
          const bs = el('div', 'cc-ft-candbtns');
          bs.append(btn('cc-chip', 'Same person', () => setV(r.x.name, (v) => { v.same = { zid: String(z.id), name: nm, at: new Date().toISOString() }; }), `${r.x.name} on Telegram is ${nm} in Zoho`),
            btn('cc-chip', 'Different', () => setV(r.x.name, (v) => { v.diff = [...new Set([...(v.diff || []), String(z.id)])]; }), `${r.x.name} on Telegram is not ${nm}`));
          w.append(bs); td.append(w);
        }
        if (r.c.total > r.c.cands.length) td.append(el('small', null, `+${r.c.total - r.c.cands.length} more ${cap(r.c.first)} in Zoho`));
        if ((r.v.diff || []).length) td.append(btn('cc-ft-linkbtn', `Undo ${r.v.diff.length} marked different`, () => setV(r.x.name, (v) => { v.diff = []; })));
        return td;
      };
      /* where the name came from (Hemang, Dec 8, 2026: an Oct 6 date sent him to the wrong Telegram group) */
      const photoBy = new Map((rowsOf('fn_tg_photos') || []).map((p) => [Number(p.n), p]));
      const mentionText = (mn) => {
        const ph = mn.photo != null ? photoBy.get(mn.photo) : null;
        const who = ph ? `screenshot posted by ${ph.from || 'the team'}${ph.kind ? ' (' + ph.kind + ')' : ''}` : mn.by ? `${mn.by} wrote` : 'named';
        const what = ph ? (ph.summary || mn.text) : mn.text;
        return `${mn.day ? dayF(String(mn.day).slice(0, 10)) : 'Undated'}, ${who}: ${what}`;
      };
      const mentionLine = (x) => {
        const ms = x.mentions || []; if (!ms.length) return null;
        const p = el('small', 'cc-ft-mention');
        const first = mentionText(ms[0]);
        p.append(document.createTextNode(first.length > 170 ? first.slice(0, 168) + '…' : first));
        if (ms.length > 1) p.append(el('span', 'cc-ft-mmore', ` +${ms.length - 1} earlier`));
        p.title = ms.map(mentionText).join('\n\n');
        return p;
      };
      const tableOf = (list) => {
        const t = el('table', 'cc-ft-tbl'); const hr = el('tr'); ['Person on Telegram', 'Last named', 'Times', 'Possibly in Zoho as', 'What to do'].forEach((x) => { const h = el('th', null, x); h.scope = 'col'; hr.append(h); });
        const tb = el('tbody');
        for (const r of list) {
          const x = r.x; const tr = el('tr'); const a = el('td'); const pw = el('div', 'cc-ft-person');
          if (x.linkedin) { const l = el('a', 'cc-ft-name', x.name); l.href = x.linkedin; l.target = '_blank'; l.rel = 'noopener'; l.dataset.liUrl = x.linkedin; pw.append(l); } else pw.append(el('b', null, x.name));
          pw.append(el('small', null, [x.title, x.company, x.telegramPriority].filter(Boolean).join(' · ')));
          const mline = mentionLine(x);
          if (mline) pw.append(mline);
          a.append(pw);
          const fix = r.c && r.c.strong ? 'Check the match. Same person: confirm it here and add the Telegram name to the roster; different: add them in Zoho' : x.fix;
          tr.append(a, el('td', null, x.last ? dayF(x.last) : '—'), el('td', null, String(x.n)), candCell(r), el('td', x.needsName && !(r.c && r.c.strong) ? 'cc-ft-warn' : null, fix));
          tb.append(tr);
        }
        const h0 = el('thead'); h0.append(hr); t.append(h0, tb);
        const w = el('div', 'cc-ft-tablewrap'); w.append(t); return w;
      };
      /* five rows a section at first (Hemang, Dec 7, 2026: the full list at once was too long), then all of it */
      const TG_FIRST = 5;
      const section = (list, title, key) => {
        if (!list.length) return;
        const all = Boolean(tgOpen[key]);
        tg.append(el('h4', 'cc-ft-subhead', `${title} (${list.length})`));
        tg.append(tableOf(all ? list : list.slice(0, TG_FIRST)));
        if (list.length > TG_FIRST) {
          const more = el('div', 'cc-ft-btnrow');
          more.append(btn('cc-chip', all ? `Show the first ${TG_FIRST}` : `Show all ${list.length}`, () => { tgOpen[key] = !all; draw(); }, all ? '' : `${list.length - TG_FIRST} more not shown`));
          tg.append(more);
        }
      };
      section(strong, 'Probably already in Zoho', 'strong');
      section(rest, strong.length ? 'Not found in Zoho' : 'Named on Telegram', 'rest');
      const row = el('div', 'cc-ft-btnrow');
      const dl = (rows, file) => {
        const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
        const blob = new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      };
      row.append(btn('cc-chip', 'Download CSV', () => {
        dl([['Name', 'Company', 'Title', 'LinkedIn', 'Last named on Telegram', 'Times named', 'Latest mention', 'Telegram priority', 'Possibly in Zoho as', 'What to do']]
          .concat(open.map((r) => [r.x.name, r.x.company, r.x.title, r.x.linkedin, r.x.last || '', r.x.n, (r.x.mentions || [])[0] ? mentionText(r.x.mentions[0]) : '', r.x.telegramPriority || '', r.c ? r.c.cands.map((k) => [k.z.First_Name, k.z.Last_Name].filter(Boolean).join(' ') + ' (' + k.z.id + ')').join('; ') : '', r.x.fix])), `founder-network-telegram-not-in-zoho-${today}.csv`);
      }, 'The whole list as a spreadsheet file'));
      const decided = Object.entries(tgVerdicts(base.d.fn_tg_matches));
      if (decided.length) row.append(btn('cc-chip', `Download confirmed matches (${decided.length})`, () => {
        const zn = new Map((zc ? zc.list : []).map((z) => [String(z.id), [z.First_Name, z.Last_Name].filter(Boolean).join(' ')]));
        dl([['Telegram name', 'Verdict', 'Zoho contact id', 'Zoho name', 'Decided at']]
          .concat(decided.flatMap(([n, v]) => [].concat(v.same ? [[n, 'Same person', v.same.zid, v.same.name, v.same.at]] : [], (v.diff || []).map((id) => [n, 'Different', id, zn.get(id) || '', ''])))), `founder-network-telegram-matches-${today}.csv`);
      }, 'Your Same person and Different answers, to fold into the Telegram roster'));
      tg.append(row);
      if (confirmed.length) {
        const d = el('details', 'cc-ft-fold'); d.append(el('summary', null, `Confirmed same person in this browser (${confirmed.length}), not yet in the Telegram roster`));
        const ul = el('ul', 'cc-ft-plain');
        for (const r of confirmed) {
          const li = el('li'); const a = el('a', null, r.v.same.name); a.href = ZOHO + 'Contacts/' + r.v.same.zid; a.target = '_blank'; a.rel = 'noopener'; a.dataset.cid = r.v.same.zid;
          li.append(el('span', null, r.x.name + ' is '), a, document.createTextNode(' '), btn('cc-ft-linkbtn', 'Undo', () => setV(r.x.name, (v) => { delete v.same; })));
          ul.append(li);
        }
        d.append(ul); tg.append(d);
      }
      body.append(tg);
    }

    /* 2. follow-ups we missed, by Priority */
    const ms = card('ft-missed', 'Follow-ups we missed, by Priority', [`Everyone we have spoken with in the last year who is now past the contact window for their Priority: every ${T.SET.cadence[1]} days for Priority 1, ${T.SET.cadence[3]} for 3, ${T.SET.cadence[99]} for signed partners, ${T.SET.cadence[5]} for 5 and ${T.SET.cadence['']} with none. Longest quiet first.`,
      'Contact means a meeting, a recorded call, an email or message either way, or a conversation note. Telegram mentions by the team do not count as contact. The most recent slip comes first, since it is the easiest to pick back up; anyone with no contact for over a year is counted apart as quiet over a year.',
      'Already followed up and it is not on record? Post it in the Founder Network Telegram group, by text or voice: “On Dec 4 I followed up with First Last. We talked about …”. No screenshot is needed. Once the Chief of Staff bot files the message as a conversation note on their record, they leave this list.']);
    const mt0 = m.missed.reduce((n, x) => n + x.list.length, 0); const tk0 = m.missed.reduce((n, x) => n + x.talked, 0);
    const mh = ms.querySelector('h3'); mh.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${mt0} of ${tk0})`), () => openList(ms, 'Follow-ups missed', m.missed.flatMap((x) => x.list.map((r) => ({ r, detail: `${x.label}: quiet ${r.sinceTouch} days (every ${x.cadence})` })))), 'Follow-ups missed'));
    const mg = el('div', 'cc-ft-missed');
    for (const x of m.missed) {
      const row = el('div', 'cc-ft-mrow' + (x.list.length ? '' : ' is-clear'));
      const lab = el('div'); lab.append(el('b', null, x.label), el('small', null, `every ${x.cadence} days`));
      const cnt = el('div', 'cc-ft-mcount');
      cnt.append(num(x.list.length, () => ms, `${x.label}: follow-up missed (every ${x.cadence} days)`, x.list.map((r) => ({ r, detail: `Quiet ${r.sinceTouch} days, last ${r.lastTouch.ch} ${dayF(r.lastTouch.day)}` }))), el('span', null, ` of ${x.talked} spoken with this year`));
      if (x.dormant.length) { const dm = el('small'); dm.append(num(x.dormant.length, () => ms, `${x.label}: no contact for over a year`, x.dormant.map((r) => ({ r, detail: `Last ${r.lastTouch.ch} ${dayF(r.lastTouch.day)}` }))), document.createTextNode(' quiet over a year')); cnt.append(dm); }
      const names = el('div', 'cc-ft-mnames');
      x.list.slice(0, 5).forEach((r, i) => { if (i) names.append(document.createTextNode(' · ')); const one = el('span', 'cc-ft-mname'); one.append(nameBtn(r), el('small', null, ` ${r.sinceTouch} days`), ...wayNote(r.zid)); names.append(one); });
      if (x.list.length > 5) names.append(document.createTextNode(` · ${x.list.length - 5} more`));
      if (!x.list.length) names.append(el('span', 'cc-ft-ok', 'Nobody missed'));
      row.append(lab, cnt, names);
      mg.append(row);
    }
    if (!m.missed.length) mg.append(el('p', 'cc-ft-sub', 'Nobody we have spoken with is in scope.'));
    ms.append(mg, el('p', 'cc-ft-sub', 'Followed up but not on record? Post it in the Founder Network Telegram group with the date and their full name; no screenshot needed.'));
    body.append(ms);
    /* Possibly missed (missed.js): what this queue does not show, for Founder Network people */
    if (window.CC_MISSED && typeof window.CC_MISSED.card === 'function') body.append(window.CC_MISSED.card('fn', { keep: talks ? (zid) => talks({ zid }) : null, head: wayHead(), cell: (zid) => wayCell(zid) }));

    /* 3. who we followed up with, day by day, like Shruti's log on B2B Today */
    const lg = card('ft-log', 'Who we followed up with', ['Everyone in scope our side wrote to, called or met on the day: emails and messages from the Chief of Staff history, conversation notes, LinkedIn exports, recorded calls and meetings. The Founder Network chips at the top decide who is in it.',
      'The bot writes conversations up after the fact, so a recent day can read low until it catches up. Telegram mentions by the team are not follow-ups.']);
    const yest = T.addDays(today, -1);
    const lday = st.logDay && st.logDay <= today ? st.logDay : yest;
    const ourOn = (r, d0) => r.touches.filter((x) => x.day === d0 && x.dir !== 'in');
    const onDay = m.rows.map((r) => ({ r, t: ourOn(r, lday) })).filter((x) => x.t.length)
      .sort((a, b) => (Number(a.r.priority || 999) - Number(b.r.priority || 999)) || str(a.r.name).localeCompare(str(b.r.name)));
    const nav = el('div', 'cc-ft-lognav');
    const go = (d0) => { st.logDay = d0; draw(); };
    const prev = btn('cc-chip', '‹', () => go(T.addDays(lday, -1)), 'Day before'); prev.setAttribute('aria-label', 'Day before');
    const nxt = btn('cc-chip', '›', () => go(T.addDays(lday, 1)), 'Day after'); nxt.setAttribute('aria-label', 'Day after'); nxt.disabled = lday >= today;
    const wd = new Date(lday + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
    nav.append(prev, el('b', 'cc-ft-logday', wd + (lday === yest ? ' (yesterday)' : lday === today ? ' (today, so far)' : '')), nxt);
    if (lday !== yest) nav.append(btn('cc-chip', 'Yesterday', () => go(yest)));
    const lc = el('p', 'cc-ft-big cc-ft-logbig'); lc.append(num(onDay.length, () => lg, `Followed up with on ${wd}`, onDay.map((x) => ({ r: x.r, detail: [...new Set(x.t.map((t) => t.ch))].join(', ') }))), el('span', null, onDay.length === 1 ? ' person' : ' people'));
    lg.append(nav, lc);
    if (onDay.length) lg.append(peopleTable(['Person', 'That day', ...wayHead(), 'Priority'], onDay, (x) => {
      const p0 = el('td'); p0.append(nameBtn(x.r)); if (x.r.handoff) p0.append(el('small', null, 'Also in B2B'));
      return [p0, el('td', null, [...new Set(x.t.map((t) => t.ch))].join(', ')), ...wayCell(x.r.zid), el('td', null, x.r.priority ? 'P' + x.r.priority : '—')];
    }));
    else lg.append(el('p', 'cc-ft-empty', 'Nobody on record this day.'));
    body.append(lg);

    /* this week: lead measures */
    const wk = card('ft-week', 'This week', ['What the team controls day to day. Goals are starting points worked out from the scorecard (150 meetings over 18 weeks is about 8 a week), to be recalibrated after a month of real numbers.',
      'Writing counts a message, email or note from our side; two-way counts a message from them or a meeting or call. Introductions given are not recorded anywhere yet.']);
    const W = m.week; const G = way ? {} : T.SET.weekGoals; /* the goals are for the whole network: a part of it is not measured against them */
    const tiles = el('div', 'cc-ft-tiles');
    const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const tile = (label, list, goal, lastList, daily, title, people, key) => {
      const c = el('article', 'cc-ft-tile');
      const n = list.length; const tone = n >= goal ? 'ok' : 'neutral'; /* the week is still open: short of it is not late */
      c.classList.add('cc-ft-t-' + tone);
      const big = el('p', 'cc-ft-big');
      const nb = num(n, () => wk, title + ' this week', people(list));
      big.append(nb); if (goal) big.append(el('span', null, ` / ${goal}`));
      c.append(el('h4', null, label), big);
      const lw = el('small'); lw.append(document.createTextNode('Last week '), clickable(el('span', null, String(lastList.length)), () => openList(wk, title + ' last week', listFor(key, W0.lastWeek.from, W0.lastWeek.to)), title + ' last week'), document.createTextNode(goal ? ` · goal ${goal} a week` : ''));
      c.append(columns(daily, DAYN, goal ? goal / 5 : null, { small: true, pick: (i) => openList(wk, `${title}, ${DAYN[i]} ${dayF(W0.days[i])}`, listFor(key, W0.days[i], W0.days[i])) }), lw);
      return c;
    };
    const uniq = (rs) => [...new Set(rs)];
    tiles.append(
      tile('People we wrote to', W.thisWeek.touched, G.touched, W.lastWeek.touched, W.daily.touched, 'People we wrote to', (l) => l, 'touched'),
      tile('Two-way conversations', W.thisWeek.twoWay, G.twoWay, W.lastWeek.twoWay, W.daily.twoWay, 'People who wrote back or spoke with us', (l) => l, 'twoWay'),
      tile('Meetings held', W.thisWeek.meetings, G.meetings, W.lastWeek.meetings, W.daily.meetings, 'People met', (l) => uniq(l.map((x) => x.r)), 'meetings'),
      tile('Introductions received', W.thisWeek.intros, G.intros, W.lastWeek.intros, W.daily.intros, 'People who introduced someone', (l) => uniq(l.map((x) => x.r)), 'intros'),
    );
    const bk = el('article', 'cc-ft-tile cc-ft-t-neutral');
    const bkb = el('p', 'cc-ft-big'); bkb.append(num(W.booked.length, () => wk, 'Meetings booked in the next 14 days', W.booked));
    const bks = el('small'); W.booked.slice(0, 3).forEach((r, i) => { if (i) bks.append(document.createTextNode(' · ')); bks.append(nameBtn(Object.assign({}, r, { name: `${r.name.split(' ')[0]} ${dayF(r.upcoming)}` }))); }); if (!W.booked.length) bks.textContent = 'Nothing booked';
    bk.append(el('h4', null, 'Booked, next 14 days'), bkb, bks);
    tiles.append(bk);
    wk.append(tiles);
    if (reading) wk.append(el('p', 'cc-ft-sub cc-ft-reading', 'Email and chats are still being read, so the first two counts go up in a few seconds.'));
    /* the last eight weeks, so this week reads against a trend rather than on its own */
    const rh = el('div', 'cc-ft-rhythm');
    const cur = W.history.length - 1;
    const MEAS = [['People we wrote to', 'touched', G.touched], ['Two-way conversations', 'twoWay', G.twoWay], ['Meetings held', 'meetings', G.meetings]];
    const dow = new Date(today + 'T12:00:00Z').getUTCDay();
    const ci = (dow === 0 || dow === 6) ? cur : cur - 1;
    const ciWord = ci === cur ? 'This week' : 'Last week';
    const avgOf = (key) => { const past = W.history.slice(0, Math.max(0, ci)); return past.length ? past.reduce((a, h) => a + (h[key] || 0), 0) / past.length : 0; };
    const lastFull = ci >= 1 ? W.history[ci] : null;
    const said = MEAS.map(([label, key]) => { const a = avgOf(key); const v = lastFull ? (lastFull[key] || 0) : 0; return { label, v, a, up: v > a * 1.15, down: v < a * 0.85 }; });
    const ups = said.filter((x) => x.up).map((x) => x.label.toLowerCase()), downs = said.filter((x) => x.down).map((x) => x.label.toLowerCase());
    const join = (xs) => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
    const rHead = !lastFull ? 'Not enough history yet to read a trend.' : ups.length && !downs.length ? `${ciWord} was above our usual on ${join(ups)}.` : downs.length && !ups.length ? `${ciWord} was below our usual on ${join(downs)}.` : ups.length ? `${ciWord}: up on ${join(ups)}, down on ${join(downs)}.` : `${ciWord} was close to our usual on all three.`;
    /* the verdict is against the goal first: "above usual" on a low base flatters a week that is well short */
    const gWk = lastFull ? MEAS.map(([label, key, goal]) => ({ label: label.toLowerCase(), v: lastFull[key] || 0, goal })) : [];
    const short = gWk.filter((x) => x.v < x.goal);
    const gHead = !lastFull ? '' : !short.length ? `${ciWord} met the goal on all three.` : `${ciWord} was short of the goal on ${join(short.map((x) => `${x.label} (${x.v} of ${x.goal})`))}.`;
    const vsGoal = way ? el('p', 'cc-ft-rhead', `${rHead} The goals are for the whole network, so they are left out while the filter is on.`) : el('p', 'cc-ft-rhead' + (short.length ? ' cc-ft-warn' : ''), gHead + (lastFull ? ' Compared with an average of the weeks before, it was ' + (ups.length && downs.length ? `higher on ${join(ups)} and lower on ${join(downs)}.` : ups.length ? `higher on ${join(ups)}.` : downs.length ? `lower on ${join(downs)}.` : 'about the same on all three.') : ''));
    const grid = el('div', 'cc-ft-rgrid');
    grid.style.setProperty('--ft-weeks', W.history.length);
    grid.append(el('span', 'cc-ft-rcorner', 'Week of'));
    W.history.forEach((h, i) => grid.append(el('span', 'cc-ft-rweek' + (i === cur ? ' is-cur' : ''), i === cur ? 'This week' : dayF(h.from))));
    grid.append(el('span', 'cc-ft-rcorner cc-ft-rright', ciWord + ' vs usual'));
    MEAS.forEach(([label, key, goal], mi) => {
      const lab = el('div', 'cc-ft-rlabel');
      lab.append(el('b', null, label)); if (goal) lab.append(el('span', null, `goal ${goal} a week`));
      grid.append(lab);
      const vals = W.history.map((h) => h[key] || 0);
      const max = Math.max(1, ...vals);
      W.history.forEach((h, i) => {
        const v = vals[i];
        const c = el('span', 'cc-ft-rcell' + (i === cur ? ' is-cur' : '') + (v === 0 ? ' is-zero' : ''), String(v));
        const pct = v === 0 ? 0 : Math.round(12 + 78 * (v / max));
        c.style.setProperty('--ft-fill', pct + '%');
        if (pct >= 55) c.classList.add('is-deep');
        const to = h.current ? today : T.addDays(h.from, 6);
        c.title = `${label}, week of ${dayF(h.from)}${h.current ? ' (so far)' : ''}: ${v}`;
        if (v > 0) clickable(c, () => openList(wk, `${label}, week of ${dayF(h.from)}${h.current ? ' (so far)' : ''}`, listFor(key, h.from, to)), c.title);
        grid.append(c);
      });
      const x = said[mi];
      const d = el('div', 'cc-ft-rdelta');
      if (!lastFull) d.append(el('span', 'cc-ft-rchip', 'No history'));
      else {
        const diff = x.v - x.a;
        const cls = x.up ? ' is-up' : x.down ? ' is-down' : '';
        const word = x.up ? 'Above usual' : x.down ? 'Below usual' : 'About usual';
        d.append(el('b', null, String(x.v)), el('span', 'cc-ft-rchip' + cls, `${word} (usual ${Math.round(x.a)})`));
        if (x.v > 0) clickable(d.querySelector('b'), () => openList(wk, `${label}, week of ${dayF(lastFull.from)}`, listFor(key, lastFull.from, lastFull.current ? today : T.addDays(lastFull.from, 6))), `${label}, ${ciWord.toLowerCase()}: ${x.v}`);
      }
      grid.append(d);
    });
    rh.append(grid);
    rh.append(el('p', 'cc-ft-rkey', 'Darker means more that week, compared with that row\'s own best week. This week is outlined because it is still running; on a weekend it counts as complete. Usual is the average of the weeks before it.' + (W.history.some((h) => h.from === '2026-11-23') ? ' Nov 23 was the holiday week, so it reads low.' : '') + ' Click any number for the people behind it.'));
    wk.append(vsGoal, fold('The last 8 weeks, week by week', rh));
    body.append(wk);

    /* do this next */
    const first = q.top.find((a) => ticks[a.key] !== today);
    const next = card('ft-next', 'Do this next');
    if (reading) next.append(el('p', 'cc-ft-sub cc-ft-reading', 'Reading the history first, so the person here is the right one.'));
    else if (first) {
      const r = first.r;
      const g = el('div', 'cc-ft-nextgrid');
      const l = el('div'); l.append(pill(first.type, isLate(first) ? 'bad' : first.group === 'commit' ? 'ink' : 'accent'), el('p', 'cc-ft-nextname'));
      l.lastChild.append(nameBtn(r));
      l.append(el('small', null, [r.company, r.owner ? 'Owner ' + r.owner : 'No owner'].filter(Boolean).join(' · ')));
      const rr = el('dl', 'cc-ft-dl');
      const row = (k, val) => { rr.append(el('dt', null, k), el('dd', null, val)); };
      row('What', first.text); row('Why now', first.why); row('Stage', r.stage + ' — ' + T.STAGE_RULE[r.stage]);
      row('Last contact', r.lastTouch ? `${dayF(r.lastTouch.day)} on ${r.lastTouch.ch}, ${ago(r.sinceTouch)}` : 'None on record');
      if (CW && r.zid) row(CW.HEAD, CW.words(r.zid));
      row('Warmth', `${r.warmth.band} (${r.warmth.score} of 100)`);
      g.append(l, rr);
      next.append(g);
      const aiN = aiDraftOf(r.zid);
      if (aiN) next.append(aiBox(aiN));
      else if (first.group !== 'fix' && r.zid) next.append(noneYet(r));
      else if (['Reconnect', 'Ask for a meeting', 'Nudge', 'Book the next talk'].includes(first.type)) next.append(draftBox(r));
    } else next.append(el('p', 'cc-ft-sub', 'Nothing left in the queue today.'));
    body.append(next);

    /* today's queue */
    const qc = card('ft-queue', 'Today’s queue', ['Everything we owe comes first: replies, the newest first, then steps and promises, the oldest first. Then the best next moves, one per person, scored on whose move it is, how far along they are, their fit, how overdue the contact is, anything timely and how many roles they hold.',
      'Before a meeting the move builds the relationship (reconnect, nudge, ask for a meeting). After one it follows the role they are pursued for: send the referral agreement, move the Platform Provider Agreement deal, send the MNDA, or confirm an advisor; with no role set, the move is to set one. A need someone voiced with no open deal behind it is under Possible deals; a Referral Partner or Platform Provider with no deal of that type is a Fix in Zoho item. Ticks stay in this browser and last the day.']);
    if (reading) qc.append(el('p', 'cc-ft-sub cc-ft-reading', 'Reading the history: the list follows in a few seconds.'));
    const doneAll = reading ? [] : [...q.commits, ...q.moves].filter((a) => ticks[a.key] === today);
    if (doneAll.length) { const dc = el('p', 'cc-ft-count'); dc.append(document.createTextNode('Done today: '), clickable(el('span', null, String(doneAll.length)), () => openList(qc, 'Done today', aRows(doneAll)), 'Done today')); qc.append(dc); }
    const ol = el('ol', 'cc-ft-list');
    /* eight rows by default: what we owe first, but at least four places for next moves so replies never hide them */
    const SHOW = 8;
    const openC = q.owed.filter((a) => ticks[a.key] !== today);
    const allM = st.showAll ? q.moves : q.top.filter((a) => a.group !== 'commit');
    const openM = allM.filter((a) => ticks[a.key] !== today);
    const mSlots = Math.min(SHOW >> 1, openM.length);
    const shownC = st.showAll ? openC : openC.slice(0, SHOW - mSlots);
    const shownM = st.showAll ? openM : openM.slice(0, SHOW - shownC.length);
    const doneL = [...q.commits, ...q.moves].filter((a) => ticks[a.key] === today);
    const totalOpen = openC.length + q.moves.filter((a) => ticks[a.key] !== today).length;
    const heads = { commit: `We owe: ${shownC.length} of ${openC.length}`, move: `Best next moves: ${shownM.length} of ${q.moves.filter((a) => ticks[a.key] !== today).length}`, done: `Done today (${doneL.length})` };
    let group = null; let idx = 0;
    for (const [gk, list] of [['commit', shownC], ['move', shownM], ['done', doneL]]) {
      for (const a of list) {
        if (gk !== group) { group = gk; ol.append(el('li', 'cc-ft-grouphead cc-ft-gh-' + gk, heads[gk])); }
        ol.append(actionRow(a, today, idx++));
      }
    }
    if (!idx) ol.append(el('li', 'cc-ft-empty', 'Nothing in the queue.'));
    if (!reading) qc.append(ol);
    const hiddenN = totalOpen - shownC.length - shownM.length;
    if (!reading && (hiddenN > 0 || st.showAll)) {
      const more = btn('cc-chip cc-ft-moreall', st.showAll ? `Show the top ${SHOW}` : `Show everything: ${openC.length} we owe and ${totalOpen - openC.length} next moves`, () => { st.showAll = !st.showAll; draw(); });
      more.setAttribute('aria-expanded', String(st.showAll));
      qc.append(more);
    }
    const quiet = q.commits.length - q.owed.length;
    if (!reading && quiet) { const p = el('p', 'cc-ft-sub'); p.append(document.createTextNode(`${intF(quiet)} more ${quiet === 1 ? 'has' : 'have'} gone quiet with Shruti in the B2B campaign: their turn, not ours. `), btn('cc-go cc-soft', 'See who, and where to step back in', () => { const n = document.getElementById('ft-handoff'); if (n) n.scrollIntoView({ block: 'start' }); })); qc.append(p); }
    if (q.fixes.length || m.needsRole.length) {
      const fd = el('details', 'cc-ft-fixes'); fd.append(el('summary', null, `Clean-up in Zoho and the Chief of Staff (${q.fixes.length + (m.needsRole.length ? 1 : 0)})`));
      if (m.needsRole.length) {
        /* one bulk task, not one row per person: the same change on every record */
        const bulk = el('div', 'cc-ft-bulk');
        bulk.append(el('b', null, 'Set a role on everyone who has none'), el('p', 'cc-ft-why', `${m.needsRole.length} people have Founder Network as their only Relationship Type value. Add one or more of Client, Referral Partner, Platform Provider, Employee/Contractor, Advisor, Private Advisor, Introducer, Vendor or Personal. The list shows what the records suggest for each.`),
          btn('cc-chip', `List the ${m.needsRole.length}`, () => openList(fd, 'No role set: Founder Network is their only value', m.needsRole.map((r) => ({ r, detail: T.roleHint(r) })))));
        fd.append(bulk);
      }
      const fl = el('ol', 'cc-ft-list'); q.fixes.forEach((a, i) => fl.append(actionRow(a, today, i))); fd.append(fl); qc.append(fd);
    }
    body.append(qc);

    /* roles: how each person helps, agreed against pursued (Hemang, Dec 7, 2026) */
    const rc = card('ft-roles', 'Roles in the network', 'How each person can help, from Relationship Type in Zoho (a person can hold several). A role is agreed once the record shows it (a client deal, a signed agreement, a closed platform deal, a signed MNDA, a listing on our website), and not yet agreed until then; Introducer and Personal are labels.');
    const rt = el('table', 'cc-ft-tbl cc-ft-rolet'); const rth = el('tr'); ['Role', 'Agreed', 'Not yet agreed', 'Agreed means'].forEach((x) => { const th = el('th', null, x); th.scope = 'col'; rth.append(th); });
    const rtb = el('tbody');
    const roleRows = (x, list, state) => list.map((r) => ({ r, detail: (r.roles.find((y) => y.key === x.key) || {}).evidence || '' }));
    for (const x of m.roleSummary) {
      const tr = el('tr');
      const lab = el('td'); lab.append(clickable(el('b', null, x.label), () => openList(rc, x.label, roleRows(x, x.list)), x.label));
      const isLabel = !x.rule;
      const ag = el('td'); const pu = el('td');
      if (isLabel) { ag.append(num(x.list.length, () => rc, x.label, roleRows(x, x.list))); pu.textContent = '—'; }
      else if (x.key === 'advisor' && !m.siteChecked) {
        /* without the website check, "agreed" can only mean Private Advisor, so 0 would read as a fact it is not */
        const priv = x.agreed.length; ag.append(priv ? num(priv, () => rc, 'Advisor: private', roleRows(x, x.agreed)) : el('span', 'cc-ft-warn', 'Not checked'));
        pu.append(num(x.pursued.length, () => rc, `${x.label}: ${(T.ROLES[x.key] || {}).todo || 'not yet agreed'}`, roleRows(x, x.pursued)));
      } else { ag.append(num(x.agreed.length, () => rc, `${x.label}: agreed`, roleRows(x, x.agreed))); pu.append(num(x.pursued.length, () => rc, `${x.label}: ${(T.ROLES[x.key] || {}).todo || 'not yet agreed'}`, roleRows(x, x.pursued))); }
      const rule = el('td', null, x.rule || (x.key === 'introducer' ? 'A label: someone we expect to introduce us or bring business' : 'A label: family or well-wisher'));
      if (x.viaB2B) rule.append(el('small', null, ` Includes ${x.viaB2B} in the B2B campaign, worked on the B2B tab.`));
      if (x.key === 'advisor' && !m.siteChecked) rule.append(el('small', 'cc-ft-warn', ' The website check has not run in this build yet.'));
      tr.append(lab, ag, pu, rule);
      rtb.append(tr);
    }
    const th0 = el('thead'); th0.append(rth); rt.append(th0, rtb);
    const rw = el('div', 'cc-ft-tablewrap'); rw.append(rt);
    const rq = el('p', 'cc-ft-rolesq');
    if (m.needsRole.length) { const nb = el('b', 'cc-ft-warn'); nb.append(num(m.needsRole.length, () => rc, 'No role set: Founder Network is their only value', m.needsRole.map((r) => ({ r, detail: T.roleHint(r) }))), document.createTextNode(` of ${m.scoped.length} have no role set`)); rq.append(nb, document.createTextNode(': Founder Network is their only Relationship Type value, so nothing on this page can say what to ask them for. One clean-up task under the queue. ')); }
    /* Founder Network plus each combination of roles, one bucket per person (Mack, Dec 6, 2026) */
    const cb = el('div', 'cc-ft-combos');
    cb.append(el('h4', null, 'Founder Network plus'));
    const cmax = Math.max(1, ...m.combos.map((c) => c.list.length));
    for (const c of m.combos) {
      const row = el('div', 'cc-ft-crow' + (c.label === 'No role set' ? ' cc-ft-cnone' : ''));
      const b = el('div', 'cc-ft-cbar'); const f0 = el('span'); f0.style.width = (100 * c.list.length) / cmax + '%'; b.append(f0);
      clickable(b, () => openList(rc, 'Founder Network + ' + c.label, c.list), c.label);
      row.append(el('span', 'cc-ft-clabel', c.label), b, num(c.list.length, () => rc, 'Founder Network + ' + c.label, c.list));
      cb.append(row);
    }
    if (!m.combos.length) cb.append(el('p', 'cc-ft-sub', 'Nobody in scope.'));
    /* platform providers are companies: the people whose company has a Platform Provider Agreement deal */
    const pf = el('div', 'cc-ft-combos');
    pf.append(el('h4', null, 'Platform providers in the network'));
    if (m.platform.length) {
      const ul = el('ul', 'cc-ft-plain');
      m.platform.forEach((x) => { const li = el('li'); li.append(nameBtn(x.r), ...wayNote(x.r.zid), document.createTextNode(` — ${x.r.company || 'no company'}: `)); x.deals.forEach((dl, i) => { if (i) li.append(document.createTextNode('; ')); const a = el('a', null, `${dl.Deal_Name || 'Platform Provider Agreement'} (${dl.Stage || 'no stage'})`); a.href = ZOHO + 'Potentials/' + dl.id; a.target = '_blank'; a.rel = 'noopener'; li.append(a); }); ul.append(li); });
      pf.append(ul);
    } else pf.append(el('p', 'cc-ft-sub', 'No Founder Network person in scope has a Platform Provider Agreement deal on their company yet.'));
    rc.append(rq, cb, pf, fold('Each role: agreed and not yet agreed', rw));
    body.append(rc);

    /* possible deals not in Zoho: needs from the daily review, each with their own words */
    const dc0 = card('ft-deals', 'Possible deals not in Zoho', [
      'Needs these people voiced or implied in the last 90 days that no deal in Zoho covers. A Claude review reads, once a day, the Fireflies calls and summaries they were on, their own emails and messages in the Chief of Staff feed, the team’s Telegram when it names them in full, the conversation notes and Zoho meeting descriptions. It counts a need they asked for and one only implied (work done by hand or in spreadsheets, something too slow, a system they struggle with, a role they cannot fill), and leaves out what we pitched, offers to refer or sell to us, and small talk.',
      'Every line quotes their own words, and a quote the review could not find in the record is dropped. A need counts as covered only when a deal on them or their company is for that same work: an open one, or a signed one we are still delivering; a partner agreement deal never covers a client need. New deals go in at Identify.',
      'A call where Fireflies joined late or ran on our own bridge has no invite to say who was there, so the review goes by the speaker names and what is said; a need it cannot tie to anyone is listed under the table with the call, for you to place.']);
    const run = m.signalsRun;
    if (!run) dc0.append(el('p', 'cc-ft-sub', 'The daily review has not run in this build. It runs in GitHub (Deal signals review) once the ANTHROPIC_API_KEY secret is added.'));
    else {
      const rl = el('p', 'cc-ft-sub');
      rl.append(document.createTextNode(`Reviewed ${dayF(E.ctDay(run.at))}: ${run.records} records about ${run.people} people.`));
      if (run.pending) rl.append(document.createTextNode(` ${run.pending} still waiting to be read; the review works through them over the next runs, newest first.`));
      if (!run.feed) rl.append(document.createTextNode(' The Chief of Staff feed was missing, so emails, messages and call transcripts were not read that day.'));
      dc0.append(rl);
      const quoteP = (e) => {
        const q = el('p', 'cc-ft-why');
        q.append(document.createTextNode(`${e.src}, ${dayF(E.ctDay(e.at))}${e.speaker ? ', ' + e.speaker : ''}: “${e.quote}”`));
        if (e.link && /^https:\/\//.test(e.link)) { const l = el('a', null, ' Open'); l.href = e.link; l.target = '_blank'; l.rel = 'noopener'; q.append(l); }
        return q;
      };
      if (m.dealsToCreate.length) {
        const dt = el('table', 'cc-ft-tbl'); const dh = el('tr'); ['Person', ...wayHead(), 'Need and their words', '', ''].forEach((x) => { const th = el('th', null, x); th.scope = 'col'; dh.append(th); });
        const dtb = el('tbody');
        for (const x of m.dealsToCreate.slice(0, st.pickOpen === 'deals' ? 80 : 8)) {
          const tr = el('tr'); const a = el('td'); a.append(person(x.r));
          const w = el('td'); const head = el('p', 'cc-ft-need'); head.append(el('b', null, x.sig.need), document.createTextNode(' '), pill(x.sig.implied ? 'Implied' : 'Asked', x.sig.implied ? 'muted' : 'accent'));
          if (x.sig.conf === 'low') head.append(document.createTextNode(' '), pill('Low confidence', 'warn'));
          w.append(head); x.sig.ev.slice(0, 2).forEach((e) => w.append(quoteP(e)));
          if (x.sig.ev.length > 2) w.append(fold(`${x.sig.ev.length - 2} more`, ...x.sig.ev.slice(2).map(quoteP)));
          if (x.newDeal) w.append(el('p', 'cc-ft-sub', `A client deal was created after the review: ${str(x.newDeal.Deal_Name)} (${str(x.newDeal.Stage)}). If it is for this need, tomorrow’s review will mark it covered.`));
          const z = el('td'); const zl = el('a', null, 'Open in Zoho'); zl.href = ZOHO + 'Contacts/' + x.r.zid; zl.target = '_blank'; zl.rel = 'noopener'; z.append(zl);
          const c = el('td'); c.append(dealBtn(x.r, x));
          tr.append(a, ...wayCell(x.r.zid), w, z, c); dtb.append(tr);
        }
        const dth = el('thead'); dth.append(dh); dt.append(dth, dtb);
        const dw = el('div', 'cc-ft-tablewrap'); dw.append(dt);
        const h3 = dc0.querySelector('h3'); h3.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${m.dealsToCreate.length})`), () => openList(dc0, 'Possible deals not in Zoho', m.dealsToCreate.map((x) => ({ r: x.r, detail: x.sig.need + ': “' + x.sig.ev[0].quote + '”' }))), 'Possible deals'));
        dc0.append(dw);
        if (m.dealsToCreate.length > 8) dc0.append(btn('cc-chip', st.pickOpen === 'deals' ? 'Show 8' : `Show all ${m.dealsToCreate.length}`, () => { st.pickOpen = st.pickOpen === 'deals' ? null : 'deals'; draw(); }));
        dc0.append(bookmarkHelp());
      } else dc0.append(el('p', 'cc-ft-sub', `Nothing for ${way ? 'the people shown' : 'this role'}: no need found in the last 90 days is without a deal.`));
      if (m.dealsCovered.length) {
        const ul = el('ul', 'cc-ft-plain');
        for (const x of m.dealsCovered) { const li = el('li'); li.append(el('b', null, x.r.name), ...wayNote(x.r.zid), document.createTextNode(`: ${x.sig.need}. Covered by `)); const l = el('a', null, x.sig.covered.name || 'a deal'); l.href = ZOHO + 'Potentials/' + x.sig.covered.id; l.target = '_blank'; l.rel = 'noopener'; li.append(l, document.createTextNode(` (${x.sig.covered.stage})`)); ul.append(li); }
        dc0.append(fold(`Needs a deal already covers (${m.dealsCovered.length})`, ul));
      }
      const um = everyone ? m.signalsUnmatched : [];
      if (um.length) {
        const ul = el('ul', 'cc-ft-plain');
        for (const u of um) { const li = el('li'); li.append(el('b', null, u.need), document.createTextNode(` (${u.src}${u.title ? ' “' + u.title + '”' : ''}, ${dayF(E.ctDay(u.at))}${u.speaker ? ', said by ' + u.speaker : ''}): “${u.quote}”`)); if (u.link && /^https:\/\//.test(u.link)) { const l = el('a', null, ' Open the call'); l.href = u.link; l.target = '_blank'; l.rel = 'noopener'; li.append(l); } ul.append(li); }
        dc0.append(fold(`Needs on calls nobody could be tied to (${um.length})`, el('p', 'cc-ft-sub', 'Fireflies had no invite naming the person, and the transcript did not say who spoke. Open the call, find who it was, and add the deal on them.'), ul));
      }
    }
    body.append(dc0);

    /* the B2B handoff: Founder Network people Shruti works for B2B, in Mack's bucket */
    if (m.handoff.length) {
      const hc0 = card('ft-handoff', 'With Shruti for B2B', 'People Mack vouches for who are also in the B2B campaign. Shruti works them on the B2B tab; they are here so Mack knows when to step back in. He steps in on silence within the last 120 days: our last message unanswered for 14 days, or nothing from them for 30 days after they had been talking. A missed meeting can’t be read yet, because Zoho meetings have no no-show status.');
      const newest = (r) => [r.lastOut && r.lastOut.day, r.lastIn && r.lastIn.day].filter(Boolean).sort().pop() || '';
      const need = m.handoff.filter((r) => r.stepIn.length).sort((a, b) => newest(b).localeCompare(newest(a)));
      const dorm = m.handoff.filter((r) => r.handoffDormant);
      const ok = m.handoff.filter((r) => !r.stepIn.length && !r.handoffDormant);
      const hp = el('p', 'cc-ft-sub'); hp.append(num(need.length, () => hc0, 'With Shruti: Mack to step in', need.map((r) => ({ r, detail: r.stepIn.join('; ') }))), document.createTextNode(' need Mack to step in, of '), num(m.handoff.length, () => hc0, 'With Shruti for B2B', m.handoff.map((r) => ({ r, detail: r.stepIn.join('; ') || 'Moving' }))), document.createTextNode(' with Shruti, most recently quiet first. '), num(ok.length, () => hc0, 'With Shruti: moving', ok), document.createTextNode(' are moving; '), num(dorm.length, () => hc0, 'With Shruti: no contact in 120+ days', dorm), document.createTextNode(' have had no contact for over 120 days, which reads as dormant rather than a handoff going cold.'));
      hc0.append(hp);
      const ul = el('ul', 'cc-ft-plain');
      need.slice(0, 10).forEach((r) => { const li = el('li'); li.append(nameBtn(r), ...wayNote(r.zid), el('span', null, ' — ' + r.stepIn.join('; '))); ul.append(li); });
      if (!need.length) ul.append(el('li', 'cc-ft-empty', 'Nobody has gone quiet.'));
      hc0.append(ul);
      body.append(hc0);
    }

    /* suggested for Founder Network (Hemang, Dec 7, 2026; replaces the founders-to-bring-in card) */
    const netRows = (id) => { const x = dash.data(id); const v = x && (x.data || x.rows || x); return Array.isArray(v) ? v : null; };
    const mnR = netRows('mn_rows'); const snR = netRows('sn_rows');
    if (mnR || snR) {
      const tw = new Map(); for (const r of (base.d.li_twoway || [])) { if (r.kind !== 'twoway') continue; if (!tw.has(r.slug)) tw.set(r.slug, []); tw.get(r.slug).push(r); }
      const ld = new Map((base.d.li_dm || []).map((r) => [String(r.contact_id), r]));
      const sAll = T.suggestions({ networks: [['Mack', mnR], ['Shruti', snR]], twoway: tw, liDm: ld, today, exclude: m.suggestExclude });
      const sc = card('ft-suggest', 'Suggested for Founder Network', [`Mack’s or Shruti’s LinkedIn connections who are not in Founder Network or the B2B campaign, suggested because the record shows a real relationship: 5 or more messages from them and 3 or more replies from us, a recorded call, or a recommendation either way. Short pleasantries never reach those counts. Founder Network is a team member vouching for someone, so this only suggests: add them if one of us does.`,
        `Left out: our own team${m.teamKnown ? '' : ' (the team list comes from the Chief of Staff history, which has not loaded yet)'} and clients, since a client is a role, not someone to vouch for. Reads LinkedIn only for now: email, WhatsApp and Telegram chats with people outside Zoho are not counted. Nothing here is written to Zoho.`]);
      const leftL = sAll.left || {};
      if (leftL.team || leftL.client) sc.append(el('p', 'cc-ft-sub', `Strongest relationships first. Left out: ${[leftL.team ? `${leftL.team} of our own team` : '', leftL.client ? `${leftL.client} clients` : ''].filter(Boolean).join(' and ')}.`));
      const liWay = (x) => ({ zid: x.zid, ways: x.theirs + x.ours > 0 && x.lastDay ? [{ k: 'linkedin', n: x.theirs + x.ours, in: x.theirs, on: x.lastDay }] : null, met: x.calls > 0 ? { n: x.calls, last: '', calls: true } : null });
      const S = talks ? Object.assign(sAll.filter((x) => CW.has(liWay(x), way, wayOnly)), { left: sAll.left }) : sAll;
      const plRow = (x) => ({ name: x.name, company: [x.title, x.company].filter(Boolean).join(', '), zid: x.zid, talk: liWay(x), light: true, stage: x.zohoStep, detail: x.why.join('; ') });
      const h3 = sc.querySelector('h3'); h3.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${S.length})`), () => openList(sc, 'Suggested for Founder Network', S.map(plRow)), 'Suggested for Founder Network'));
      const tb = el('table', 'cc-ft-tbl cc-ft-bring'); const hr = el('tr'); ['Person', 'Why suggested', ...wayHead(), 'In Zoho', 'Connected via'].forEach((x) => { const th = el('th', null, x); th.scope = 'col'; hr.append(th); });
      const th1 = el('thead'); th1.append(hr); const tbd = el('tbody');
      for (const x of (st.pickOpen === 'suggest' ? S.slice(0, 60) : S.slice(0, 8))) {
        const tr = el('tr');
        const a = el('td'); const pw = el('div', 'cc-ft-person'); const ln = el('a', 'cc-ft-name', x.name); ln.href = x.url; ln.target = '_blank'; ln.rel = 'noopener'; ln.title = 'Open their LinkedIn profile';
        if (x.zid) ln.dataset.cid = x.zid; else ln.dataset.liUrl = x.url;
        pw.append(ln, el('small', null, [x.title, x.company].filter(Boolean).join(' · '))); a.append(pw);
        const z = el('td'); if (x.zid) { const zl = el('a', null, 'Add Founder Network'); zl.href = ZOHO + 'Contacts/' + x.zid; zl.target = '_blank'; zl.rel = 'noopener'; z.append(zl); } else z.append(el('span', 'cc-ft-warn', 'Not in Zoho: add'));
        tr.append(a, el('td', null, x.why.join('; ')), ...wayCell(liWay(x)), z, el('td', null, x.nets.join(', ')));
        tbd.append(tr);
      }
      if (!S.length) { const tr = el('tr'); const td = el('td', 'cc-ft-empty', way ? 'Nobody suggested is under this filter.' : 'Nobody meets the rule right now.'); td.colSpan = hr.cells.length; tr.append(td); tbd.append(tr); }
      tb.append(th1, tbd); const wrap = el('div', 'cc-ft-tablewrap'); wrap.append(tb); sc.append(wrap);
      if (S.length > 8) sc.append(btn('cc-chip', st.pickOpen === 'suggest' ? 'Show 8' : `Show ${Math.min(60, S.length)} of ${S.length}`, () => { st.pickOpen = st.pickOpen === 'suggest' ? null : 'suggest'; draw(); }));
      body.append(sc);
    }

    /* pace */
    const mClassic = (pace.find((p) => p.id === 'meetings') || {}).classicActual;
    const pc = card('ft-pace', 'Pace against Mack’s scorecard', ['Aug 17, 2026 to Jan 31, 2027, counted for the whole network. Mack’s numbers were set for Dec 18 and carried on unchanged to the end of the 90-day campaign. Expected is where an even pace would be today.',
      'Everyone with Founder Network in Relationship Type counts, in the B2B campaign or not, Priority 9 and 11 left out: someone in both campaigns counts in each, so the agreements and deals here include partners Shruti works on the B2B tab. A meeting counts by the same rule as every other card, once per person per day.'
        + (mClassic != null ? ` The classic Founder Network tab counts ${intF(mClassic)} meetings, because the shared meeting list is not in this build.` : ''),
      'The referral agreement targets measure the partner model from before the roles existed.']);
    const bl = el('div', 'cc-ft-bullets');
    const hd = el('div', 'cc-ft-brow cc-ft-bhead'); ['Target', 'Actual against target (tick = expected by today)', 'Still to go', 'Needed a working day', 'Status'].forEach((x) => hd.append(el('span', null, x)));
    bl.append(hd);
    for (const p of pace) {
      const row = el('div', 'cc-ft-brow');
      const lab = el('div'); lab.append(el('b', null, p.label), el('small', null, `of ${intF(p.target)}`));
      const tone = /On track|Completed/.test(p.status) ? 'ok' : /At risk/.test(p.status) ? 'warn' : /Below|Critical/.test(p.status) ? 'bad' : 'muted';
      const chart = el('div', 'cc-ft-bullet');
      const track = el('div', 'cc-ft-btrack');
      const fill = el('span', 'cc-ft-bfill cc-ft-f-' + tone); fill.style.width = Math.min(100, p.actual != null ? (100 * p.actual) / p.target : 0) + '%';
      const tick = el('i', 'cc-ft-btick'); tick.style.left = Math.min(100, p.expectedR != null ? (100 * p.expectedR) / p.target : 0) + '%'; tick.title = 'Expected by today: ' + intF(p.expectedR);
      track.append(fill, tick);
      const pRows = p.id === 'meetings' && p.classicActual != null ? m.meetingsAll.map((x) => ({ r: x.r, detail: dayF(x.day) }))
        : (p.rows || []).map((x) => ({ r: rowOfF(x.f), detail: x.day ? dayF(x.day) : x.a ? `${x.a.name || 'Agreement'} · ${x.a.state}` : x.d ? (x.d.Deal_Name || x.d.name || '') : '' }));
      const openP = () => openList(pc, `${p.label}: ${intF(p.actual)} of ${intF(p.target)}`, pRows);
      clickable(track, openP, `${p.label}: ${intF(p.actual)}`);
      const bv = el('span', 'cc-ft-bval'); bv.append(clickable(el('span', null, intF(p.actual)), openP, p.label), document.createTextNode(` · expected ${intF(p.expectedR)}`));
      chart.append(track, bv);
      const st2 = el('div'); st2.append(pill(p.status || '—', tone));
      row.append(lab, chart, el('span', 'cc-ft-bn', intF(p.gap)), el('span', 'cc-ft-bn', p.perDay == null ? '—' : p.perDay.toFixed(1)), st2);
      bl.append(row);
    }
    const left = pace[0] ? pace[0].left : 0;
    const onT = pace.filter((p) => /On track|Completed/.test(p.status || '')).length;
    pc.append(el('p', 'cc-ft-sub', `${onT} of ${pace.length} on pace, ${left} working day${left === 1 ? '' : 's'} left. The period closes Jan 31, 2027, with the 90-day campaign.`));
    const WS = window.CC_WEEK_STEP; const ws = WS ? WS.stepOf(m.meetingsAll.map((x) => x.day), { today, off: typeof CC_RULES === 'undefined' ? null : CC_RULES.daysOff }) : null;
    if (ws) { const sp7 = el('p', 'cc-ft-step'); sp7.title = WS.why(ws); sp7.append(el('b', null, 'Step for this week: '), document.createTextNode(`${ws.step} meeting${ws.step === 1 ? '' : 's'} held with people in the network, ${ws.left ? `${ws.now} so far` : `reached with ${ws.now}`}. We have averaged ${ws.avg} a week over the last four.`)); pc.append(sp7); }
    pc.append(fold('Each target against an even pace', bl));
    body.append(pc);

    /* stages */
    const sg = card('ft-stages', 'Where each person stands', ['Worked out from the records every time, never typed in. A person sits in their furthest stage. Gone quiet means no contact for longer than that stage should wait.',
      'These are the relationship stages only. What comes after a meeting depends on the role a person holds, so that progress is in Roles in the network: agreed against not yet agreed, role by role.']);
    const flow = el('div', 'cc-ft-funnel');
    const maxN = Math.max(1, ...m.stages.map((x) => x.list.length));
    for (const s2 of m.stages) {
      const row = el('div', 'cc-ft-frow' + (s2.stage === 'Not a fit' ? ' cc-ft-stage-out' : ''));
      row.title = s2.rule;
      const name = el('span', 'cc-ft-fname', s2.stage);
      const track = el('div', 'cc-ft-ftrack');
      const n = s2.list.length; const qn = s2.quiet.length;
      const bar = el('div', 'cc-ft-fbar'); bar.style.width = (n ? Math.max(1.5, (100 * n) / maxN) : 0) + '%';
      if (qn) { const qs = el('span', 'cc-ft-fquiet'); qs.style.width = (100 * qn) / n + '%'; qs.title = `${qn} gone quiet ${s2.limit}+ days`; bar.append(qs); }
      if (qn) clickable(bar.lastChild, () => openList(sg, `${s2.stage}, gone quiet (${s2.limit}+ days)`, s2.quiet), `${s2.stage}, gone quiet: ${qn}`);
      if (n) clickable(bar, () => openList(sg, s2.stage, s2.list, s2.rule), `${s2.stage}: ${n}`);
      track.append(bar);
      const val = el('span', 'cc-ft-fval'); val.append(num(n, () => sg, s2.stage, s2.list, s2.rule));
      if (qn) { val.append(document.createTextNode(' · ')); const q = num(qn, () => sg, `${s2.stage}, gone quiet (${s2.limit}+ days)`, s2.quiet); q.classList.add('cc-ft-warn'); val.append(q, el('span', 'cc-ft-warn', ` quiet ${s2.limit}+ days`)); }
      row.append(name, track, val);
      flow.append(row);
    }
    const key = el('p', 'cc-ft-key'); key.append(el('i', 'cc-ft-kbar'), document.createTextNode(' people in the stage '), el('i', 'cc-ft-kquiet'), document.createTextNode(' of them gone quiet longer than the stage should wait'));
    sg.append(flow, key);
    body.append(sg);

    /* agreements and activation */
    const ac = card('ft-activation', 'Referral agreements and activation', ['For people pursued or agreed as referral partners. A signed agreement is where a partner starts, not where they finish: the work after signing is the first introduction.',
      'Signed Founder Network partners carry the B2B tag and are worked on the B2B tab, so this card is usually empty here; that is expected, not a gap.']);
    const two = el('div', 'cc-ft-two');
    const listBox = (title, rows, line) => {
      const b = el('div', 'cc-ft-box'); const h4 = el('h4', null, `${title} `); h4.append(clickable(el('span', null, `(${rows.length})`), () => openList(ac, title, rows.map((x) => ({ r: x.r, detail: line(x).replace(/^— /, '') }))), title)); b.append(h4);
      const ul = el('ul', 'cc-ft-plain');
      rows.slice(0, 10).forEach((x) => { const lis = el('li'); lis.append(nameBtn(x.r), ...wayNote(x.r.zid), el('span', null, ' ' + line(x))); ul.append(lis); });
      if (!rows.length) ul.append(el('li', 'cc-ft-empty', 'None.'));
      b.append(ul); if (rows.length > 10) b.append(btn('cc-chip', `All ${rows.length}`, () => openList(ac, title, rows.map((x) => x.r))));
      return b;
    };
    two.append(
      listBox('Out for signature', m.agreementsOut, (x) => `— ${/expired/i.test(x.state) ? 'expired, not re-sent' : 'sent ' + dayF(x.sent) + ', ' + x.wd + ' weekdays'}`),
      listBox('Signed, no introduction yet', m.signedNoIntro, (x) => `— signed ${dayF(x.on)}${x.days != null ? ', ' + x.days + ' days ago' : ''}${x.r.sinceTouch != null ? '; last contact ' + ago(x.r.sinceTouch) : ''}`),
    );
    const signedAll = m.rows.filter((r) => r.signed);
    const act = signedAll.filter((r) => r.intros.length);
    const actP = el('p', 'cc-ft-sub');
    actP.append(document.createTextNode(`${m.agreementsOut.length} out for signature, ${signedAll.length} signed here (${act.length} of them have made an introduction)`));
    if (m.b2bSigned.length) actP.append(document.createTextNode('; '), num(m.b2bSigned.length, () => ac, 'Signed Founder Network partners in the B2B campaign', m.b2bSigned.map(rowOfF)), document.createTextNode(' more signed partners are in the B2B campaign, on the B2B tab (Referral Partner Deals, Closed Won)'));
    actP.append(document.createTextNode('.'));
    ac.append(actP, fold('Out for signature, and signed with no introduction yet', two));
    body.append(ac);

    /* introductions */
    const ic = card('ft-intros', 'Introductions received', 'From Introduced By on a Zoho contact (a person introduced to us), and from client deals whose Referred By is them (a deal, named by the deal). Introductions we give are not recorded yet; logging them in Zoho would let the page show give and take.');
    const iul = el('ul', 'cc-ft-plain');
    const allIntros = m.introducers.flatMap((r) => introRows(r));
    const ich = ic.querySelector('h3'); ich.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${allIntros.length} from ${m.introducers.length})`), () => openList(ic, 'Everyone introduced or referred to us', allIntros), 'Introductions received'));
    m.introducers.slice(0, 12).forEach((r) => { const lis = el('li'); lis.append(nameBtn(r), ...wayNote(r.zid), document.createTextNode(' — '), num(r.intros.length, () => ic, `Introduced or referred by ${r.name}`, introRows(r)), el('span', null, `: ${r.intros.slice(0, 3).map((i) => `${i.kind === 'Referred a deal' ? `deal ${i.company || i.who}` : i.who || i.company}${i.day ? ', ' + dayF(i.day) : ''}`).join('; ')}${r.intros.length > 3 ? '…' : ''}`)); iul.append(lis); });
    if (!m.introducers.length) iul.append(el('li', 'cc-ft-empty', 'None on record.'));
    ic.append(iul);
    if (m.introducers.length > 12) ic.append(btn('cc-chip', `All ${m.introducers.length} introducers`, () => openList(ic, 'People who introduced someone', m.introducers.map((r) => ({ r, detail: r.intros.length + ' introduction' + (r.intros.length === 1 ? '' : 's') })))));
    body.append(ic);

    /* health */
    const hc = card('ft-health', 'Network health', ['Within cadence means a real contact inside the window for that Priority: every 30 days for Priority 1, 60 for 3, 90 for 5, 120 with none.',
      'Warmth is a score from 0 to 100 that halves every 90 days without contact; meetings and calls weigh most, a message from them more than one from us. 60 and up is warm, 40 to 59 cooling.']);
    const hg = el('div', 'cc-ft-health');
    for (const t of m.health.tiers) {
      const row = el('div', 'cc-ft-hrow');
      const pct = t.n ? Math.round((100 * t.within.length) / t.n) : 0;
      const lab = el('div'); lab.append(el('b', null, t.label), el('small', null, `every ${t.cadence} days`));
      const openW = () => openList(hc, `${t.label}: within cadence (every ${t.cadence} days)`, t.within);
      const openD = () => openList(hc, `${t.label}: due for contact (every ${t.cadence} days)`, t.due);
      const v = el('div', 'cc-ft-hval'); v.append(clickable(el('b', null, pct + '%'), openW, `${t.label} within cadence`), el('span', null, ' within · '), num(t.due.length, () => hc, `${t.label}: due for contact (every ${t.cadence} days)`, t.due), el('span', null, ' of '), num(t.n, () => hc, t.label, [...t.within, ...t.due]), el('span', null, ' due'));
      row.append(lab, stack([[t.within.length, 'cc-ft-s-ok', 'Within cadence', openW], [t.due.length, 'cc-ft-s-bad', 'Due for contact', openD]], t.n), v);
      hg.append(row);
    }
    const wrow = el('div', 'cc-ft-hrow');
    const wlab = el('div'); wlab.append(el('b', null, 'Warmth'), el('small', null, 'warm 60+, cooling 40–59'));
    const wv = el('div', 'cc-ft-hval');
    m.health.bands.forEach((b2, i) => { if (i) wv.append(el('span', null, ' · ')); wv.append(num(b2.list.length, () => hc, `${b2.band} relationships`, b2.list), el('span', null, ' ' + b2.band.toLowerCase())); });
    wrow.append(wlab, stack(m.health.bands.map((b2) => [b2.list.length, b2.band === 'Warm' ? 'cc-ft-s-ok' : b2.band === 'Cooling' ? 'cc-ft-s-warn' : 'cc-ft-s-cold', b2.band, () => openList(hc, `${b2.band} relationships`, b2.list)])), wv);
    hg.append(wrow);
    const dn = el('span'); dn.append(num(m.health.dormant.length, () => hc, 'Dormant strong fits: graded A or B, or Priority 1, no contact in 180+ days', m.health.dormant), document.createTextNode(' strong fits (LinkedIn grade A or B, or Priority 1) have had no contact in 180+ days. The queue always keeps room for two of them.'));
    const allT = m.health.tiers.reduce((n, t) => n + t.n, 0); const withinT = m.health.tiers.reduce((n, t) => n + t.within.length, 0);
    const hs = el('p', 'cc-ft-sub'); hs.append(document.createTextNode(`${allT ? Math.round((100 * withinT) / allT) : 0}% are within their contact cadence (${withinT} of ${allT}). `), dn);
    dn.className = ''; hc.append(hs, fold('Cadence by Priority, and warmth', hg));
    body.append(hc);

    body.append(el('p', 'cc-ft-foot', 'Read-only: every change is made in Zoho. The classic views (reconnect list, client or partner, Action Center, directory, Pipeline, Activity, Data quality, Sources, Targets and rules) are one click away at the top.'));
    arrange();
  };

  dash.onData(draw, 'fn');
  /* fn.js builds #fnx-root on its own data event; wait for it once if this loads first */
  if (!fx()) { const mo = new MutationObserver(() => { if (fx()) { mo.disconnect(); draw(); } }); mo.observe(sec, { childList: true, subtree: true }); }
  draw();
})();
