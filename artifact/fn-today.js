/* Founder Network Today (Hemang, Dec 6, 2026; built as a preview, made public the same day). One action-first page for the Founder Network, built the way
   B2B Today works but with the lessons from it applied: the work sits at the top, one engine decides who to work next,
   and one owner filter drives every section. Layout, top to bottom:
     verdict line, owner filter and source freshness
     Do this next (one person, one action, with the reason and a draft)
     Today's queue (commitments first, then the best moves, at most 12 shown, done ticks kept in this browser)
     This week (lead measures against starting goals)
     Pace against Mack's scorecard (lag measures, required rate per weekday left)
     Founder stages (Known to Repeat referrer, with who has gone quiet in each)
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
    minMoves: 4,
    trendWeeks: 8,
    keepDormant: 2, /* at least this many dormant strong fits in the shown queue, when there are any */
    weights: { owed: 0.30, stage: 0.25, fit: 0.20, overdue: 0.15, timing: 0.10 },
    /* Starting goals for the lead measures, derived from the scorecard (150 meetings over 18 weeks is about 8 a week).
       Assumptions to recalibrate on real ratios after a month, not benchmarks. */
    weekGoals: { touched: 40, twoWay: 15, meetings: 8, intros: 2 },
    stuck: { Reconnected: 21, 'Two-way': 30, Met: 30, 'Partner-qualified': 21, 'Agreement sent': 14, Signed: 90 },
  };

  const STAGES = ['Known', 'Reconnected', 'Two-way', 'Met', 'Partner-qualified', 'Agreement sent', 'Signed', 'Activated', 'Repeat referrer'];
  const STAGE_RULE = {
    Known: 'On the list; no real contact in the last 90 days, or never',
    Reconnected: 'We wrote in the last 90 days; nothing back from them since',
    'Two-way': 'They wrote back, or we spoke, in the last 90 days; never met',
    Met: 'At least one meeting or recorded call held',
    'Partner-qualified': 'Met, and graded a partner fit (LinkedIn grade A or B, a referral note, or a partner score of 40+)',
    'Agreement sent': 'A referral agreement is out (or expired) in Zoho Sign, not signed',
    Signed: 'Referral agreement signed; no introduction from them on record yet',
    Activated: 'One introduction on record: Introduced By in Zoho, or a client deal they referred',
    'Repeat referrer': 'Two or more introductions on record',
    'Not a fit': 'Graded X on LinkedIn, or declined in a reviewed conversation',
  };
  const LEVERAGE = { Signed: 1, 'Agreement sent': 0.95, 'Partner-qualified': 0.9, Met: 0.7, 'Two-way': 0.6, Activated: 0.5, 'Repeat referrer': 0.5, Reconnected: 0.4, Known: 0.3, 'Not a fit': 0.1 };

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
  const ctDay = (v, tz = SET.tz) => {
    if (!v) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str(v))) return str(v);
    const t = new Date(v); if (Number.isNaN(t.getTime())) return null;
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
    return p;
  };
  const maxDay = (ds) => ds.filter(Boolean).sort().pop() || null;
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : null; } catch (e) { return m ? m[1].toLowerCase() : null; } };

  /* ---------- indexes over the extra datasets, built once per run ---------- */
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
      noteItems: notesApi && notesRows.length ? by(notesApi.actionItems(notesRows, {}), (r) => r.contactId) : new Map(),
    };
  }

  /* ---------- every real touch with one founder ---------- */
  /* A touch is contact with the person: a meeting held, a recorded call, an email or message either way. A deal, a task or
     a Telegram mention is a record about them and never counts. Each touch says which way it went: `in` (they wrote),
     `out` (we wrote) or `both` (we spoke, or a thread both ways). */
  function touchesOf(f, X, today) {
    const zid = f.zoho ? str(f.zoho.id) : null;
    const t = [];
    const add = (day, ch, dir, kind, src) => { if (day && day <= today) t.push({ day, ch, dir, kind, src }); };
    for (const a of f.activities || []) {
      if (a.type === 'Meeting' && a.held) add(a.day, 'Meeting', 'both', 'meeting', a.source);
      else if (a.type === 'Recorded call') add(a.day, 'Call', 'both', 'call', 'Fireflies');
      else if (a.type === 'Email') add(a.day, 'Email', a.twoWay ? 'both' : 'out', 'email', 'Outlook');
    }
    if (zid) {
      const dg = X.digest.get(zid);
      const CH = { m365_mail: 'Email', telegram: 'Telegram', whatsapp: 'WhatsApp' };
      if (dg && dg.last) {
        for (const [k, v] of Object.entries(dg.last)) {
          if (!v || !v.at) continue;
          if (k === 'fireflies') add(ctDay(v.at), 'Call', 'both', 'call', 'Fireflies');
          else if (CH[k]) add(ctDay(v.at), CH[k], v.dir === 'inbound' ? 'in' : 'out', k === 'm365_mail' ? 'email' : 'msg', 'Chief of Staff');
        }
      }
      for (const r of X.ff.get(zid) || []) add(ctDay(r.at), 'Call', 'both', 'call', 'Fireflies');
      for (const e of X.meetings.get(zid) || []) {
        const day = ctDay(e.Start_DateTime);
        if (str(e.Meeting_Status) === 'Completed') add(day, 'Meeting', 'both', 'meeting', 'Zoho');
      }
      for (const n of X.notesFor(zid)) {
        if (!n.on) continue;
        if (['sent', 'first', 'followup'].includes(n.kind)) add(n.on, n.channel === 'linkedin' ? 'LinkedIn' : 'Message', 'out', 'msg', 'Conversation note');
        else if (n.kind === 'theirs') add(n.on, n.channel === 'linkedin' ? 'LinkedIn' : 'Message', 'in', 'msg', 'Conversation note');
      }
    }
    const dms = [f.liDm ? [f.liDm, 'Mack'] : null, f.linkedinConn && f.linkedinConn.dm ? [f.linkedinConn.dm, f.linkedinConn.net || 'Shruti'] : null].filter(Boolean);
    for (const [dm] of dms) { add(ctDay(dm.last_in), 'LinkedIn', 'in', 'msg', 'LinkedIn export'); add(ctDay(dm.last_out), 'LinkedIn', 'out', 'msg', 'LinkedIn export'); }
    const slug = slugOf(f.linkedin) || slugOf(f.zoho && f.zoho.LinkedIn);
    if (slug) for (const r of X.twoway.get(slug) || []) { add(ctDay(r.last_in), 'LinkedIn', 'in', 'msg', 'LinkedIn export'); add(ctDay(r.last_out), 'LinkedIn', 'out', 'msg', 'LinkedIn export'); }
    const seen = new Set();
    return t.filter((x) => { const k = x.day + '|' + x.ch + '|' + x.dir; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b.day.localeCompare(a.day));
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

  /* ---------- one founder, read ---------- */
  function readFounder(f, X, E, today) {
    const zid = f.zoho ? str(f.zoho.id) : null;
    const touches = touchesOf(f, X, today);
    const F = f.facts || {};
    const lastTouch = touches[0] || null;
    const lastIn = touches.find((x) => x.dir !== 'out') || null;
    const lastOut = touches.find((x) => x.dir !== 'in') || null;
    const meetDays = [...new Set([...(F.meetingDays || []), ...touches.filter((x) => x.kind === 'meeting' || x.kind === 'call').map((x) => x.day)])].filter((x) => x <= today).sort();
    const lastMeet = meetDays[meetDays.length - 1] || null;
    const warmth = warmthOf(touches, today);

    /* introductions they made: Introduced By on another contact, or a client deal referred by them */
    const intros = [];
    if (zid) {
      for (const r of X.introsBy.get(zid) || []) intros.push({ day: ctDay(r.Created_Time), who: str(r.Full_Name), company: str(r.Account_Name && r.Account_Name.name ? r.Account_Name.name : r.Account_Name), kind: 'Introduced', id: str(r.id) });
      for (const r of X.referredBy.get(zid) || []) intros.push({ day: ctDay(r.created), who: str(r.account || r.contact), company: str(r.deal), kind: 'Referred a deal', id: str(r.id), deal: r });
    }
    intros.sort((a, b) => str(b.day).localeCompare(str(a.day)));

    const ag = (F.agreements || []).slice().sort((a, b) => str(b.sent).localeCompare(str(a.sent)))[0] || null;
    const signed = (F.agreements || []).find((a) => a.state === 'Signed') || null;
    const L = f.linkedinConn || {};
    const com = E.commercial(f);
    const dm = f.liDm || (L.dm || null);
    const declined = (f.liDm && f.liDm.status === 'declined') || (L.dm && L.dm.status === 'declined');
    const qualified = ['A', 'B'].includes(L.fit) || Boolean(str(L.refer).trim()) || com.partner >= 40;

    let stage;
    if (L.fit === 'X' || declined) stage = 'Not a fit';
    else if (intros.length >= 2) stage = 'Repeat referrer';
    else if (intros.length === 1) stage = 'Activated';
    else if (signed) stage = 'Signed';
    else if (ag) stage = 'Agreement sent';
    else if (meetDays.length && qualified) stage = 'Partner-qualified';
    else if (meetDays.length) stage = 'Met';
    else if (lastIn && daysBetween(lastIn.day, today) <= 90) stage = 'Two-way';
    else if (lastOut && daysBetween(lastOut.day, today) <= 90) stage = 'Reconnected';
    else stage = 'Known';

    /* Whose move it is. A message from them newer than anything from us is ours to answer; otherwise the newest
       conversation note's Next: clause decides, and the bot writes that clause for exactly this. */
    const msgs = touches.filter((x) => x.kind === 'msg' || x.kind === 'email');
    const newestMsg = msgs[0] || null;
    const repliedSince = (day) => touches.some((x) => x.day > day && x.dir !== 'in') || touches.some((x) => x.day === day && x.dir !== 'in' && x !== newestMsg && x.kind !== 'msg' && x.kind !== 'email');
    let owed = null;
    if (newestMsg && newestMsg.dir === 'in' && !repliedSince(newestMsg.day) && daysBetween(newestMsg.day, today) <= SET.replyDays) owed = { who: 'ours', why: `They wrote on ${newestMsg.ch} ${newestMsg.day}`, ch: newestMsg.ch, day: newestMsg.day, src: newestMsg.src };
    const noteItem = zid ? (X.noteItems.get(zid) || [])[0] || null : null;
    if (!owed && noteItem) owed = { who: noteItem.direction === 'ours' ? 'ours' : 'theirs', why: 'Conversation note: ' + str(noteItem.next), note: noteItem, day: noteItem.on };
    const liOwed = (f.actions || []).find((a) => a.kind === 'reply' && a.status !== 'Done') || null;

    const pr = str(f.priority);
    const cadence = SET.cadence[pr] || SET.cadence[''];
    const sinceTouch = lastTouch ? daysBetween(lastTouch.day, today) : null;
    const overdue = sinceTouch == null ? 1 : Math.min(sinceTouch / cadence, 2) / 2;
    const due = sinceTouch == null || sinceTouch >= cadence;

    const fit = L.fit === 'A' ? 1 : L.fit === 'B' ? 0.6 : L.fit === 'C' ? 0.2 : L.fit === 'X' ? 0
      : pr === '1' ? 0.8 : pr === '3' ? 0.6 : pr === '5' ? 0.4 : 0.3;
    const fitAll = Math.min(1, fit + (com.verdict === 'Both' ? 0.1 : 0));
    const upcoming = F.upcoming || null;
    const timingWhy = upcoming && daysBetween(today, upcoming) <= 7 ? `Meeting ${upcoming}`
      : L.connected && daysBetween(ctDay(L.connected), today) <= 30 ? 'Connected on LinkedIn in the last 30 days'
        : lastMeet && daysBetween(lastMeet, today) <= 14 ? `Met ${lastMeet}`
          : noteItem && noteItem.on && daysBetween(noteItem.on, today) <= 7 ? 'Conversation note this week' : null;
    const owedV = owed ? (owed.who === 'ours' ? 1 : 0) : 0.5;
    const W = SET.weights;
    const score = Math.round(100 * (W.owed * owedV + W.stage * (LEVERAGE[stage] || 0.3) + W.fit * fitAll + W.overdue * overdue + W.timing * (timingWhy ? 1 : 0)));
    const dormant = (sinceTouch == null || sinceTouch >= SET.dormantDays) && (['A', 'B'].includes(L.fit) || pr === '1');

    return { f, zid, name: f.name, company: f.company, owner: f.owner || null, priority: pr, touches, lastTouch, lastIn, lastOut, meetDays, lastMeet,
      warmth, intros, agreement: ag, signed, stage, owed, liOwed, noteItem, cadence, sinceTouch, due, fit: L.fit || null, commercial: com,
      score, dormant, upcoming, timingWhy, qualified, dm };
  }

  /* ---------- actions ---------- */
  const fmtDay = (d) => { if (!d) return ''; const x = new Date(d + 'T12:00:00Z'); return x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  function actionsOf(r, E, today) {
    const out = [];
    const f = r.f;
    const add = (o) => out.push(Object.assign({ r, owner: r.owner, reasons: [] }, o));
    /* commitments: something we owe, oldest first */
    if (r.owed && r.owed.who === 'ours' && !r.owed.note) {
      const n = daysBetween(r.owed.day, today);
      add({ group: 'commit', type: 'Reply owed', key: 'reply:' + r.zid + ':' + r.owed.day, text: `Reply on ${r.owed.ch}`, why: `They wrote ${n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'} (${fmtDay(r.owed.day)}) and nothing has gone back`, age: n, reasons: [r.owed.ch, r.owed.src] });
    } else if (r.liOwed) {
      add({ group: 'commit', type: 'Reply owed', key: 'lireply:' + r.zid, text: 'Reply on LinkedIn from ' + (r.liOwed.owner || 'Mack') + '’s account', why: r.liOwed.text, next: r.liOwed.next, age: r.liOwed.overdueDays || 0, reasons: ['LinkedIn export, reviewed'] });
    }
    if (r.noteItem && r.noteItem.direction === 'ours' && ['Urgent', 'Soon'].includes(r.noteItem.priority)) {
      add({ group: 'commit', type: 'We owe a step', key: 'note:' + r.noteItem.id, text: str(r.noteItem.next), why: `From the conversation note of ${fmtDay(r.noteItem.on)}`, age: r.noteItem.age || daysBetween(r.noteItem.on, today) || 0, reasons: [r.noteItem.priority, 'Chief of Staff note'] });
    }
    for (const a of f.actions || []) {
      if (a.status === 'Done') continue;
      if (a.category === 'Prepare for a meeting' && a.status === 'Due soon') add({ group: 'commit', type: 'Prepare', key: a.key, text: a.text, why: 'Read their brief: last touches, open asks and the call summary', age: 0, reasons: ['Meeting ' + fmtDay(a.due)] });
      else if (a.category === 'Zoho task' && a.status === 'Overdue' && !a.stale) add({ group: 'commit', type: 'Zoho task', key: a.key, text: a.text, why: `Overdue ${a.overdueDays} days in Zoho`, age: a.overdueDays || 0, reasons: [a.owner ? 'Named: ' + a.owner : 'Zoho task'] });
      else if (['Record a meeting outcome', 'Log a meeting in Zoho'].includes(a.category) && !(a.overdueDays > 30)) add({ group: 'fix', type: 'Fix in Zoho', key: a.key, text: a.text, why: a.next, age: a.overdueDays || 0, reasons: [a.category] });
      else if (a.category === 'Fix in Zoho') add({ group: 'fix', type: 'Fix in Zoho', key: a.key, text: a.text, why: a.next, age: 0, reasons: ['Data quality'] });
    }
    if (r.agreement && r.agreement.state === 'Out for signature') {
      const wd = weekdaysBetween(ctDay(r.agreement.sent), today);
      if (wd >= SET.chaseWeekdays) add({ group: 'commit', type: 'Chase signature', key: 'chase:' + r.zid, text: 'Chase the referral agreement signature', why: `Sent ${fmtDay(ctDay(r.agreement.sent))}, ${wd} weekdays ago, not signed`, age: wd, reasons: ['Zoho Sign'] });
    }
    if (r.lastMeet) {
      const gap = daysBetween(r.lastMeet, today);
      const after = r.touches.some((x) => x.day > r.lastMeet && x.dir !== 'in');
      if (!after && gap >= SET.followUpMin && gap <= SET.followUpMax) add({ group: 'commit', type: 'Follow up', key: 'fu:' + r.zid + ':' + r.lastMeet, text: `Follow up the meeting of ${fmtDay(r.lastMeet)}`, why: `${gap} days since the meeting and nothing has gone to them since`, age: gap, reasons: ['Meeting held'] });
    }

    /* the best next move, one per founder, only when nothing above is owed to them */
    if (!out.some((a) => a.group === 'commit') && !r.f.dnc) {
      const move = (type, text, why, group) => add({ group: group || 'advance', type, key: 'move:' + r.zid + ':' + type, text, why, age: 0, score: r.score, move: true, reasons: reasonChips(r) });
      const quiet = r.sinceTouch == null ? 'no contact on record' : `last contact ${r.sinceTouch} days ago (${r.lastTouch.ch})`;
      const theirMove = r.owed && r.owed.who === 'theirs';
      switch (r.stage) {
        case 'Repeat referrer':
        case 'Activated':
          if (r.due) move('Thank and ask', 'Thank them for the introduction, tell them how it went, and ask who else they know', `${r.intros.length} introduction${r.intros.length === 1 ? '' : 's'} on record; ${quiet}`, 'warm');
          break;
        case 'Signed': {
          const since = daysBetween(ctDay(r.signed.completed || r.signed.sent), today);
          if (!(r.sinceTouch != null && r.sinceTouch < 14)) move('Activate', 'Ask for a first introduction: name the kind of client you want to meet', `Signed ${since != null ? since + ' days ago' : ''} with no introduction yet; ${quiet}`);
          break;
        }
        case 'Agreement sent':
          if (/expired/i.test(str(r.agreement.state))) move('Re-send agreement', 'Re-send the referral agreement in Zoho Sign', 'Their agreement expired unsigned');
          break;
        case 'Partner-qualified':
          move('Send agreement', 'Send the referral agreement', `Met ${r.meetDays.length} time${r.meetDays.length === 1 ? '' : 's'} and graded a partner fit; no agreement yet`);
          break;
        case 'Met':
          if (r.due || (r.sinceTouch != null && r.sinceTouch >= 21)) move('Book the next talk', 'Book the next conversation and ask whether referrals would work for them', `Met ${r.meetDays.length} time${r.meetDays.length === 1 ? '' : 's'}, last ${fmtDay(r.lastMeet)}; ${quiet}`);
          break;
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
    if (r.fit) c.push('LinkedIn grade ' + r.fit);
    else if (r.priority) c.push('P' + r.priority);
    if (r.dormant) c.push(r.sinceTouch == null ? 'Never contacted' : `Dormant ${r.sinceTouch} days`);
    else if (r.due) c.push('Due: every ' + r.cadence + ' days');
    if (r.timingWhy) c.push(r.timingWhy);
    c.push(r.warmth.band + ' ' + r.warmth.score);
    return c;
  }

  /* ---------- the queue: one engine, one order ---------- */
  function queueOf(actions) {
    /* by kind first (a reply or a meeting about to happen outranks a stale task), then oldest first */
    const RANK = { 'Reply owed': 0, Prepare: 1, 'We owe a step': 2, 'Follow up': 3, 'Chase signature': 4, 'Zoho task': 5 };
    const commits = actions.filter((a) => a.group === 'commit').sort((a, b) => (RANK[a.type] ?? 9) - (RANK[b.type] ?? 9) || (b.age || 0) - (a.age || 0));
    const moves = actions.filter((a) => a.group === 'advance' || a.group === 'warm')
      .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.group === 'advance' ? -1 : 1) - (b.group === 'advance' ? -1 : 1) || str(a.r.name).localeCompare(str(b.r.name)));
    const fixes = actions.filter((a) => a.group === 'fix');
    /* Commitments first. Then the strongest moves, keeping room for dormant strong fits the team would not pick on its
       own: reconnecting a dormant strong tie is among the best-supported moves in the research. */
    /* At least `minMoves` places always go to next moves, so a long list of replies never hides the founders worth
       reaching out to; the commitments are all still listed. */
    const room = Math.max(SET.minMoves, SET.queueCap - commits.length);
    let shown = moves.slice(0, room);
    const dormant = moves.filter((a) => a.r.dormant && !shown.includes(a)).slice(0, Math.max(0, SET.keepDormant - shown.filter((a) => a.r.dormant).length));
    if (dormant.length && room >= SET.keepDormant) shown = [...shown.slice(0, room - dormant.length), ...dormant];
    const top = [...commits, ...shown];
    const rest = moves.filter((a) => !shown.includes(a));
    return { commits, moves, shown, top, rest, fixes };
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
  function paceOf(targets, today, end) {
    const left = Math.max(0, weekdaysBetween(addDays(today, -1), end));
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
  function build({ model, d, today, E, notesApi, owner }) {
    const X = indexes(d, notesApi);
    /* Signed partners (Priority 99) are hidden on the classic views but are exactly who the activation work is about,
       so they are in scope here; B2B-tagged people stay out by Mack's rule, and Priority 9 and 11 stay out. */
    const people = (model.all || model.founders).filter((f) => f.zoho && !f.dnc && !E.isB2BTagged(f.zoho) && !['9', '11'].includes(String(f.priority || '')));
    const all = people.map((f) => readFounder(f, X, E, today));
    const owners = [...new Set(all.map((r) => r.owner).filter(Boolean))].sort();
    const ownerOf = (r) => (owner === '' || owner == null ? true : owner === '(none)' ? !r.owner : r.owner === owner);
    const rows = all.filter(ownerOf);
    const actions = rows.flatMap((r) => actionsOf(r, E, today));
    const q = queueOf(actions);
    const stages = STAGES.concat(['Not a fit']).map((s) => {
      const list = rows.filter((r) => r.stage === s);
      const lim = SET.stuck[s];
      return { stage: s, rule: STAGE_RULE[s], list, quiet: lim ? list.filter((r) => r.sinceTouch == null || r.sinceTouch > lim) : [], limit: lim || null };
    });
    const agreementsOut = rows.filter((r) => r.agreement && r.stage === 'Agreement sent').map((r) => ({ r, sent: ctDay(r.agreement.sent), wd: weekdaysBetween(ctDay(r.agreement.sent), today), state: r.agreement.state }))
      .sort((a, b) => b.wd - a.wd);
    const signedNoIntro = rows.filter((r) => r.stage === 'Signed').map((r) => ({ r, on: ctDay(r.signed.completed || r.signed.sent), days: daysBetween(ctDay(r.signed.completed || r.signed.sent), today) }))
      .sort((a, b) => (b.days || 0) - (a.days || 0));
    const introducers = rows.filter((r) => r.intros.length).sort((a, b) => b.intros.length - a.intros.length || str(b.intros[0].day).localeCompare(str(a.intros[0].day)));
    /* Meetings held by Founder Network contacts since the scorecard began, from every source this page reads (the
       classic scorecard counts Zoho, the Outlook hand check and the imported Fireflies list only). */
    const start = E.DEFAULTS.campaign.start;
    const meetingsAll = all.filter((r) => r.f.inFN).flatMap((r) => r.meetDays.filter((x) => x >= start && x <= today).map((day) => ({ r, day })));
    /* Signed Founder Network partners who carry the B2B tag are worked on B2B Today by Mack's rule; counted so an
       empty activation board isn't read as nobody having signed. */
    const b2bSigned = (model.all || []).filter((f) => f.inFN && E.isB2BTagged(f.zoho) && ((f.facts && f.facts.agreements) || []).some((a) => a.state === 'Signed'));
    return { today, rows, all, owners, actions, queue: q, meetingsAll, b2bSigned, stages, agreementsOut, signedNoIntro, introducers,
      week: weekMeasures(rows, today, X), health: healthOf(rows), liExports: X.liExports,
      digestNewest: maxDay((d.cos_digest || []).flatMap((r) => Object.values((r.last || {})).map((v) => (v && v.at ? ctDay(v.at) : null))).filter((x) => x && x <= today)) };
  }

  const api = { SET, STAGES, STAGE_RULE, LEVERAGE, build, readFounder, touchesOf, warmthOf, actionsOf, queueOf, weekMeasures, paceOf, healthOf, weekdaysBetween, mondayOf, addDays, ctDay, slugOf };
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
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const CONTACT_IDS = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4'];
  const IDS = [...CONTACT_IDS, 'fn_events', 'fn_tasks', 'deals', 'sign_docs', 'mack_network', 'shruti_network', 'li_dm', 'fn_tg_people', 'fn_ff_meetings', 'fn_ff_links', 'fn_outlook',
    'cos_digest', 'contact_notes', 'ff_summaries', 'meetings', 'li_twoway', 'introductions', 'rb_rows'];
  const TICK_KEY = 'cc-fn-today-ticks-v1';
  const OWNER_KEY = 'cc-fn-today-owner-v1';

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
    const m = new Map(); for (const id of CONTACT_IDS) for (const r of d[id] || []) if (r && r.id && !m.has(String(r.id))) m.set(String(r.id), Object.assign({}, r, { Account_Name: accName(r.Account_Name) }));
    const contacts = [...m.values()];
    return {
      now, contacts, fn: contacts.filter((z) => isFN(z.Relationship_Type)), events: d.fn_events || [], tasks: d.fn_tasks || [], deals: d.deals || [], agreements: agreementsFrom(d.sign_docs),
      linkedin: [['Mack', d.mack_network], ['Shruti', d.shruti_network]].flatMap(([net, rows]) => (rows || []).map((c) => ({ first: c.first, last: c.last, url: c.url, position: c.position, company: c.company, connected: c.connected, ties: parse(c.ties, []), fit: c.fit || null, type: c.type || null, why: c.why || '', refer: c.refer || '', client: c.client === true || c.client === 'true', net, dm: parse(c.dm, null) }))),
      liDm: d.li_dm || [],
      tgPeople: (d.fn_tg_people || []).map((t) => Object.assign({}, t, { relationship: parse(t.relationship, []), actions: parse(t.actions, []), mentions: parse(t.mentions, []), needs_name: t.needs_name === true || t.needs_name === 'true' })),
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
  const dayF = (d) => { if (!d) return '—'; const x = new Date(d + 'T12:00:00Z'); return Number.isNaN(x.getTime()) ? String(d) : x.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }); };
  const ago = (n) => (n == null ? 'never' : n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago');
  const readTicks = () => { try { return JSON.parse(localStorage.getItem(TICK_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const writeTicks = (t) => { try { localStorage.setItem(TICK_KEY, JSON.stringify(t)); } catch (e) { /* private mode: ticks last the visit */ } };
  let ticks = readTicks();
  let owner = (() => { try { const v = localStorage.getItem(OWNER_KEY); return v == null ? '' : v; } catch (e) { return ''; } })();

  const nameBtn = (r) => {
    const b = btn('cc-ft-name', r.name, () => { if (window.CC_BRIEF) window.CC_BRIEF(r.zid); else window.open(ZOHO + 'Contacts/' + r.zid, '_blank', 'noopener'); }, 'Open their brief');
    if (r.zid) b.dataset.cid = r.zid;
    return b;
  };
  const person = (r) => { const w = el('div', 'cc-ft-person'); const line = el('span', 'cc-ft-nameline'); line.append(nameBtn(r)); w.append(line); const sub = [r.company, r.owner ? 'Owner ' + r.owner : 'No owner', r.priority ? 'P' + r.priority : null].filter(Boolean).join(' · '); w.append(el('small', null, sub)); return w; };
  const pill = (text, tone) => el('span', 'cc-ft-pill cc-ft-' + (tone || 'muted'), text);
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
  const card = (id, title, sub) => { const c = el('section', 'cc-card cc-ft-card'); c.id = id; const h = el('h3', null, title); c.append(h); if (sub) c.append(el('p', 'cc-ft-sub', sub)); return c; };

  /* ---------- mount ---------- */
  const fx = () => document.getElementById('fnx-root');
  const rootEl = el('div', 'cc-ft-root'); rootEl.id = 'fnt-root';
  const bar = el('div', 'cc-ft-bar');
  const body = el('div', 'cc-ft-body');
  rootEl.append(bar, body);
  let classic = false;
  const place = () => {
    const r = fx(); if (!r) return false;
    if (rootEl.parentNode !== r) r.prepend(rootEl);
    r.classList.toggle('cc-ft-today', !classic);
    return true;
  };

  /* the shared list a number opens, placed right under the section that opened it */
  const drill = el('div', 'cc-ft-drill'); drill.hidden = true;
  const openList = (from, title, items, note) => {
    const rows = items.map((x) => (x && x.r && !x.name ? Object.assign({}, x.r, { detail: x.detail }) : x));
    const hasD = rows.some((r) => r.detail);
    drill.replaceChildren();
    const h = el('div', 'cc-ft-drillhead'); h.append(el('h4', null, `${title} (${rows.length})`), btn('cc-chip', 'Close', () => { drill.hidden = true; }));
    drill.append(h);
    if (note) drill.append(el('p', 'cc-ft-sub', note));
    const wrap = el('div', 'cc-ft-tablewrap'); const t = el('table', 'cc-ft-tbl');
    const hr = el('tr'); ['Founder', ...(hasD ? ['Detail'] : []), 'Stage', 'Warmth', 'Last contact', 'Next meeting'].forEach((x) => { const th = el('th', null, x); th.scope = 'col'; hr.append(th); });
    const thead = el('thead'); thead.append(hr); const tb = el('tbody');
    for (const r of rows.slice(0, 300)) {
      const tr = el('tr');
      const a = el('td'); if (r.zid && !r.light) a.append(person(r)); else if (r.zid) { const pw = el('div', 'cc-ft-person'); const ln = el('span', 'cc-ft-nameline'); ln.append(nameBtn(r)); pw.append(ln, el('small', null, r.company || '')); a.append(pw); } else { const pw = el('div', 'cc-ft-person'); pw.append(el('span', null, r.name || '—'), el('small', null, r.company || '')); a.append(pw); }
      const lt = r.lastTouch ? `${dayF(r.lastTouch.day)} · ${r.lastTouch.ch} ${r.lastTouch.dir === 'in' ? '(them)' : r.lastTouch.dir === 'out' ? '(us)' : ''}` : 'No contact on record';
      const ltd = el('td', null, lt); if (r.sinceTouch != null) ltd.append(el('small', null, ago(r.sinceTouch)));
      const w = el('td'); if (r.warmth) w.append(warmPill(r.warmth)); else w.textContent = '—';
      tr.append(a); if (hasD) tr.append(el('td', null, r.detail || ''));
      tr.append(el('td', null, r.stage || '—'), w, ltd, el('td', null, r.upcoming ? dayF(r.upcoming) : '—'));
      tb.append(tr);
    }
    if (!rows.length) { const tr = el('tr'); const td = el('td', 'cc-ft-empty', 'Nobody here.'); td.colSpan = hasD ? 6 : 5; tr.append(td); tb.append(tr); }
    t.append(thead, tb); wrap.append(t); drill.append(wrap);
    if (rows.length > 300) drill.append(el('p', 'cc-ft-sub', `First 300 of ${rows.length}.`));
    from.after(drill); drill.hidden = false;
    drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const num = (n, from, title, rows, note) => { const b = btn('cc-ft-num', intF(n), () => openList(from(), title, rows, note), 'List them'); return b; };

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
  const GROUP_LABEL = { commit: 'We owe', advance: 'Move forward', warm: 'Keep warm', fix: 'Fix in Zoho' };
  const actionRow = (a, today, i) => {
    const li = el('li', 'cc-ft-item cc-ft-g-' + a.group);
    const key = a.key;
    const tickDay = ticks[key];
    const done = tickDay === today;
    if (done) li.classList.add('cc-ft-done');
    const cb = el('input'); cb.type = 'checkbox'; cb.checked = done; cb.setAttribute('aria-label', 'Done today: ' + a.r.name);
    cb.addEventListener('change', () => { if (cb.checked) ticks[key] = today; else delete ticks[key]; writeTicks(ticks); draw(); });
    const n = el('span', 'cc-ft-idx', String(i + 1));
    const main = el('div', 'cc-ft-main');
    const top = el('div', 'cc-ft-top'); top.append(pill(a.type, a.group === 'commit' ? 'bad' : a.group === 'advance' ? 'accent' : a.group === 'fix' ? 'warn' : 'muted'), person(a.r));
    main.append(top, el('p', 'cc-ft-what', a.text), el('p', 'cc-ft-why', a.why));
    if (a.next && a.next !== a.text) main.append(el('p', 'cc-ft-why', 'How: ' + a.next));
    if (tickDay && tickDay !== today) main.append(el('p', 'cc-ft-why cc-ft-warn', `Ticked ${dayF(tickDay)}, but the data still shows it open.`));
    const chips = el('div', 'cc-ft-chips'); (a.reasons || []).filter(Boolean).forEach((c) => chips.append(el('span', 'cc-ft-chip', c)));
    main.append(chips);
    if (['Reconnect', 'Ask for a meeting', 'Nudge', 'Book the next talk'].includes(a.type)) main.append(draftBox(a.r));
    const right = el('div', 'cc-ft-right');
    if (a.score != null) right.append(el('span', 'cc-ft-score', String(a.score)));
    li.append(cb, n, main, right);
    return li;
  };

  const st = { showAll: false };
  const draw = () => {
    const base = getBase();
    bar.replaceChildren(); body.replaceChildren();
    if (!place()) return;
    const tog = btn('cc-chip', classic ? 'Back to Founder Network Today' : 'Show the classic views', () => { classic = !classic; draw(); });
    bar.append(tog);
    if (classic) return;
    if (!base) { body.append(el('p', 'cc-ft-sub', 'Loading the Founder Network from Zoho and the imported sources…')); return; }
    const today = E.ctDay(new Date());
    const m = T.build({ model: base.model, d: base.d, today, E, notesApi: NOTES(), owner });
    ticks = Object.fromEntries(Object.entries(ticks).filter(([k, v]) => v === today || m.actions.some((a) => a.key === k)));
    writeTicks(ticks);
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
    head.append(el('h2', null, 'Founder Network Today'));
    const ow = el('div', 'cc-ft-owners'); ow.setAttribute('role', 'group'); ow.setAttribute('aria-label', 'Owner');
    const allN = m.all.length;
    const ownChip = (val, label, n) => { const b = btn('cc-chip', `${label} (${n})`, () => { owner = val; try { localStorage.setItem(OWNER_KEY, val); } catch (e) { /* ignore */ } draw(); }); b.setAttribute('aria-pressed', String(owner === val)); return b; };
    ow.append(el('span', 'cc-ft-lbl', 'CRM owner'), ownChip('', 'Everyone', allN), ...m.owners.map((o) => ownChip(o, o, m.all.filter((r) => r.owner === o).length)), ownChip('(none)', 'Not assigned', m.all.filter((r) => !r.owner).length));
    const li = m.liExports.map((x) => `${x.who === 'mack' ? 'Mack' : 'Shruti'} ${dayF(x.as_of)}`).join(', ');
    const fresh = el('p', 'cc-ft-fresh', `Founders in Zoho, not in the B2B campaign, not Priority 9 or 11, not Do Not Contact; signed partners (Priority 99) included, since activating them is the work. As of ${dayF(today)} CT. Chief of Staff feed newest ${dayF(m.digestNewest)}; LinkedIn exports ${li || 'not in this build'}; Outlook history is the hand check.`);
    head.append(ow, fresh);
    body.append(head);

    /* verdict */
    const pace = T.paceOf(base.model.targets.map((t) => (t.id === 'meetings' && m.meetingsAll.length > (t.actual || 0)
      ? Object.assign({}, t, { actual: m.meetingsAll.length, classicActual: t.actual, status: E.metricStatus({ actual: m.meetingsAll.length, target: t.target, today }).status || t.status }) : t)), today, E.DEFAULTS.campaign.end);
    const mt = pace.find((p) => p.id === 'meetings');
    const q = m.queue;
    const replies = q.commits.filter((a) => a.type === 'Reply owed').length;
    const v = el('p', 'cc-ft-verdict');
    const vb = (t) => el('b', null, t);
    const aRows = (list) => list.map((a) => ({ r: a.r, detail: `${a.type}: ${a.text}` }));
    const repl = q.commits.filter((a) => a.type === 'Reply owed');
    v.append(clickable(vb(`${intF(q.commits.length)} things we owe`), () => openList(v, 'Things we owe', aRows(q.commits)), 'Things we owe'), document.createTextNode(' ('), clickable(el('span', null, `${replies} ${replies === 1 ? 'reply' : 'replies'}`), () => openList(v, 'Replies we owe', aRows(repl)), 'Replies we owe'), document.createTextNode('), then '), clickable(vb(`${intF(q.moves.length)} founders`), () => openList(v, 'Founders with a next move', aRows(q.moves)), 'Founders with a next move'), document.createTextNode(' with a next move (the best are in the queue). '));
    if (mt && mt.actual != null) { v.append(document.createTextNode('Meetings '), clickable(el('span', null, intF(mt.actual)), () => openList(v, 'Meetings held in the scorecard period', m.meetingsAll.map((x) => ({ r: x.r, detail: dayF(x.day) }))), 'Meetings held'), document.createTextNode(` of ${intF(mt.target)}${mt.behind ? `, ${intF(mt.behind)} behind pace` : ''}; ${mt.left} weekday${mt.left === 1 ? '' : 's'} left in the scorecard period.`)); }
    body.append(v);

    /* this week: lead measures */
    const wk = card('ft-week', 'This week', 'What the team controls day to day. Goals are starting points worked out from the scorecard (150 meetings over 18 weeks is about 8 a week), to be recalibrated after a month of real numbers.');
    const W = m.week; const G = T.SET.weekGoals;
    const tiles = el('div', 'cc-ft-tiles');
    const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const tile = (label, list, goal, lastList, daily, title, people, key) => {
      const c = el('article', 'cc-ft-tile');
      const n = list.length; const tone = n >= goal ? 'ok' : 'bad';
      c.classList.add('cc-ft-t-' + tone);
      const big = el('p', 'cc-ft-big');
      const nb = num(n, () => wk, title + ' this week', people(list));
      big.append(nb, el('span', null, ` / ${goal}`));
      c.append(el('h4', null, label), big);
      const lw = el('small'); lw.append(document.createTextNode('Last week '), clickable(el('span', null, String(lastList.length)), () => openList(wk, title + ' last week', listFor(key, W0.lastWeek.from, W0.lastWeek.to)), title + ' last week'), document.createTextNode(` · goal ${Math.round((goal / 5) * 10) / 10} a weekday`));
      c.append(columns(daily, DAYN, goal / 5, { small: true, pick: (i) => openList(wk, `${title}, ${DAYN[i]} ${dayF(W0.days[i])}`, listFor(key, W0.days[i], W0.days[i])) }), lw);
      return c;
    };
    const uniq = (rs) => [...new Set(rs)];
    tiles.append(
      tile('Founders we wrote to', W.thisWeek.touched, G.touched, W.lastWeek.touched, W.daily.touched, 'Founders we wrote to', (l) => l, 'touched'),
      tile('Two-way conversations', W.thisWeek.twoWay, G.twoWay, W.lastWeek.twoWay, W.daily.twoWay, 'Founders who wrote back or spoke with us', (l) => l, 'twoWay'),
      tile('Meetings held', W.thisWeek.meetings, G.meetings, W.lastWeek.meetings, W.daily.meetings, 'Founders met', (l) => uniq(l.map((x) => x.r)), 'meetings'),
      tile('Introductions received', W.thisWeek.intros, G.intros, W.lastWeek.intros, W.daily.intros, 'Founders who introduced someone', (l) => uniq(l.map((x) => x.r)), 'intros'),
    );
    const bk = el('article', 'cc-ft-tile cc-ft-t-neutral');
    const bkb = el('p', 'cc-ft-big'); bkb.append(num(W.booked.length, () => wk, 'Meetings booked in the next 14 days', W.booked));
    const bks = el('small'); W.booked.slice(0, 3).forEach((r, i) => { if (i) bks.append(document.createTextNode(' · ')); bks.append(nameBtn(Object.assign({}, r, { name: `${r.name.split(' ')[0]} ${dayF(r.upcoming)}` }))); }); if (!W.booked.length) bks.textContent = 'Nothing booked';
    bk.append(el('h4', null, 'Booked, next 14 days'), bkb, bks);
    tiles.append(bk);
    wk.append(tiles);
    /* the last eight weeks, so this week reads against a trend rather than on its own */
    const rh = el('div', 'cc-ft-rhythm');
    const cur = W.history.length - 1;
    const MEAS = [['Founders we wrote to', 'touched', G.touched], ['Two-way conversations', 'twoWay', G.twoWay], ['Meetings held', 'meetings', G.meetings]];
    const dow = new Date(today + 'T12:00:00Z').getUTCDay();
    const ci = (dow === 0 || dow === 6) ? cur : cur - 1;
    const ciWord = ci === cur ? 'This week' : 'Last week';
    const avgOf = (key) => { const past = W.history.slice(0, Math.max(0, ci)); return past.length ? past.reduce((a, h) => a + (h[key] || 0), 0) / past.length : 0; };
    const lastFull = ci >= 1 ? W.history[ci] : null;
    const said = MEAS.map(([label, key]) => { const a = avgOf(key); const v = lastFull ? (lastFull[key] || 0) : 0; return { label, v, a, up: v > a * 1.15, down: v < a * 0.85 }; });
    const ups = said.filter((x) => x.up).map((x) => x.label.toLowerCase()), downs = said.filter((x) => x.down).map((x) => x.label.toLowerCase());
    const join = (xs) => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
    const rHead = !lastFull ? 'Not enough history yet to read a trend.' : ups.length && !downs.length ? `${ciWord} was above our usual on ${join(ups)}.` : downs.length && !ups.length ? `${ciWord} was below our usual on ${join(downs)}.` : ups.length ? `${ciWord}: up on ${join(ups)}, down on ${join(downs)}.` : `${ciWord} was close to our usual on all three.`;
    rh.append(el('p', 'cc-ft-rhead', rHead));
    const grid = el('div', 'cc-ft-rgrid');
    grid.style.setProperty('--ft-weeks', W.history.length);
    grid.append(el('span', 'cc-ft-rcorner', 'Week of'));
    W.history.forEach((h, i) => grid.append(el('span', 'cc-ft-rweek' + (i === cur ? ' is-cur' : ''), i === cur ? 'This week' : dayF(h.from))));
    grid.append(el('span', 'cc-ft-rcorner cc-ft-rright', ciWord + ' vs usual'));
    MEAS.forEach(([label, key, goal], mi) => {
      const lab = el('div', 'cc-ft-rlabel');
      lab.append(el('b', null, label), el('span', null, `goal ${goal} a week`));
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
        d.append(el('b', null, String(x.v)), el('span', 'cc-ft-rchip' + cls, `${word} (${diff >= 0 ? '+' : ''}${Math.round(diff * 10) / 10} vs avg ${Math.round(x.a * 10) / 10})`));
        if (x.v > 0) clickable(d.querySelector('b'), () => openList(wk, `${label}, week of ${dayF(lastFull.from)}`, listFor(key, lastFull.from, lastFull.current ? today : T.addDays(lastFull.from, 6))), `${label}, ${ciWord.toLowerCase()}: ${x.v}`);
      }
      grid.append(d);
    });
    rh.append(grid);
    rh.append(el('p', 'cc-ft-rkey', 'Darker means more that week, compared with that row\'s own best week. This week is outlined because it is still running; on a weekend it counts as complete. Usual is the average of the weeks before it.' + (W.history.some((h) => h.from === '2026-11-23') ? ' Nov 23 was the holiday week, so it reads low.' : '') + ' Click any number for the founders behind it.'));
    wk.append(rh);
    wk.append(el('p', 'cc-ft-sub', 'Writing counts a message, email or note from our side; two-way counts a message from them or a meeting or call. The Chief of Staff feed keeps only the newest message each way per channel, so a busy week reads low, never high. Introductions given are not recorded anywhere yet.'));
    body.append(wk);

    /* do this next */
    const first = q.top.find((a) => ticks[a.key] !== today);
    const next = card('ft-next', 'Do this next');
    if (first) {
      const r = first.r;
      const g = el('div', 'cc-ft-nextgrid');
      const l = el('div'); l.append(pill(first.type, first.group === 'commit' ? 'bad' : 'accent'), el('p', 'cc-ft-nextname'));
      l.lastChild.append(nameBtn(r));
      l.append(el('small', null, [r.company, r.owner ? 'Owner ' + r.owner : 'No owner'].filter(Boolean).join(' · ')));
      const rr = el('dl', 'cc-ft-dl');
      const row = (k, val) => { rr.append(el('dt', null, k), el('dd', null, val)); };
      row('What', first.text); row('Why now', first.why); row('Stage', r.stage + ' — ' + T.STAGE_RULE[r.stage]);
      row('Last contact', r.lastTouch ? `${dayF(r.lastTouch.day)} on ${r.lastTouch.ch}, ${ago(r.sinceTouch)}` : 'None on record');
      row('Warmth', `${r.warmth.band} (${r.warmth.score} of 100)`);
      g.append(l, rr);
      next.append(g);
      if (['Reconnect', 'Ask for a meeting', 'Nudge', 'Book the next talk'].includes(first.type)) next.append(draftBox(r));
    } else next.append(el('p', 'cc-ft-sub', 'Nothing left in the queue for this owner today.'));
    body.append(next);

    /* today's queue */
    const qc = card('ft-queue', 'Today’s queue', 'Everything we owe comes first, oldest first. Then the best next moves, one per founder, scored on whose move it is, how far along they are, their fit, how overdue the contact is and anything timely. Ticks stay in this browser and last the day.');
    const doneN = q.top.filter((a) => ticks[a.key] === today).length;
    const dc = el('p', 'cc-ft-count'); dc.append(document.createTextNode('Done today '), clickable(el('span', null, String(doneN)), () => openList(qc, 'Done today', aRows(q.top.filter((a) => ticks[a.key] === today))), 'Done today'), document.createTextNode(' of '), clickable(el('span', null, String(q.top.length)), () => openList(qc, 'In today’s queue', aRows(q.top)), 'In today’s queue'));
    qc.append(dc);
    const ol = el('ol', 'cc-ft-list');
    const listed = st.showAll ? [...q.commits, ...q.moves] : q.top;
    const open = listed.filter((a) => ticks[a.key] !== today); const doneL = listed.filter((a) => ticks[a.key] === today);
    let group = null;
    [...open, ...doneL].forEach((a, i) => {
      const gk = ticks[a.key] === today ? 'done' : a.group === 'commit' ? 'commit' : 'move';
      if (gk !== group) { group = gk; const h = el('li', 'cc-ft-grouphead', gk === 'done' ? 'Done today' : gk === 'commit' ? `We owe (${q.commits.filter((x) => ticks[x.key] !== today).length})` : 'Best next moves'); ol.append(h); }
      ol.append(actionRow(a, today, i));
    });
    if (!listed.length) ol.append(el('li', 'cc-ft-empty', 'Nothing in the queue.'));
    qc.append(ol);
    if (q.rest.length || st.showAll) qc.append(btn('cc-chip', st.showAll ? 'Show the top 12 only' : `Show all ${q.commits.length + q.moves.length}`, () => { st.showAll = !st.showAll; draw(); }));
    if (q.fixes.length) {
      const fd = el('details', 'cc-ft-fixes'); fd.append(el('summary', null, `Fix in Zoho (${q.fixes.length}): meetings to mark or log, and data to correct`));
      const fl = el('ol', 'cc-ft-list'); q.fixes.forEach((a, i) => fl.append(actionRow(a, today, i))); fd.append(fl); qc.append(fd);
    }
    body.append(qc);


    /* pace */
    const pc = card('ft-pace', 'Pace against Mack’s scorecard', `Aug 17 to Dec 18, 2026, counted for the whole network (the owner filter does not split targets). Expected is where an even pace would be today.`);
    const bl = el('div', 'cc-ft-bullets');
    const hd = el('div', 'cc-ft-brow cc-ft-bhead'); ['Target', 'Actual against target (tick = expected by today)', 'Still to go', 'Needed a weekday', 'Status'].forEach((x) => hd.append(el('span', null, x)));
    bl.append(hd);
    for (const p of pace) {
      const row = el('div', 'cc-ft-brow');
      const lab = el('div'); lab.append(el('b', null, p.label), el('small', null, `of ${intF(p.target)}${p.classicActual != null ? ` · ${intF(p.classicActual)} on the classic count, which reads fewer sources` : ''}`));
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
    pc.append(bl);
    const left = pace[0] ? pace[0].left : 0;
    pc.append(el('p', 'cc-ft-sub', `${left} weekday${left === 1 ? '' : 's'} left. The period closes Dec 18; the next scorecard period and its targets need setting before then, or this panel will have nothing to measure from Dec 21.`));
    body.append(pc);

    /* stages */
    const sg = card('ft-stages', 'Where each founder stands', 'Worked out from the records every time, never typed in, so the counts can be trusted. A founder sits in their furthest stage. Gone quiet means no contact for longer than that stage should wait.');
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
    const key = el('p', 'cc-ft-key'); key.append(el('i', 'cc-ft-kbar'), document.createTextNode(' founders in the stage '), el('i', 'cc-ft-kquiet'), document.createTextNode(' of them gone quiet longer than the stage should wait'));
    sg.append(flow, key);
    body.append(sg);

    /* agreements and activation */
    const ac = card('ft-activation', 'Agreements and activation', 'A signed agreement is where a partner starts, not where they finish: the work after signing is the first introduction.');
    const two = el('div', 'cc-ft-two');
    const listBox = (title, rows, line) => {
      const b = el('div', 'cc-ft-box'); const h4 = el('h4', null, `${title} `); h4.append(clickable(el('span', null, `(${rows.length})`), () => openList(ac, title, rows.map((x) => ({ r: x.r, detail: line(x).replace(/^— /, '') }))), title)); b.append(h4);
      const ul = el('ul', 'cc-ft-plain');
      rows.slice(0, 10).forEach((x) => { const lis = el('li'); lis.append(nameBtn(x.r), el('span', null, ' ' + line(x))); ul.append(lis); });
      if (!rows.length) ul.append(el('li', 'cc-ft-empty', 'None.'));
      b.append(ul); if (rows.length > 10) b.append(btn('cc-chip', `All ${rows.length}`, () => openList(ac, title, rows.map((x) => x.r))));
      return b;
    };
    two.append(
      listBox('Out for signature', m.agreementsOut, (x) => `— ${/expired/i.test(x.state) ? 'expired, not re-sent' : 'sent ' + dayF(x.sent) + ', ' + x.wd + ' weekdays'}`),
      listBox('Signed, no introduction yet', m.signedNoIntro, (x) => `— signed ${dayF(x.on)}${x.days != null ? ', ' + x.days + ' days ago' : ''}${x.r.sinceTouch != null ? '; last contact ' + ago(x.r.sinceTouch) : ''}`),
    );
    ac.append(two);
    const signedAll = m.rows.filter((r) => r.signed);
    const act = signedAll.filter((r) => r.intros.length);
    const actP = el('p', 'cc-ft-sub');
    actP.append(document.createTextNode('Activation: '), num(act.length, () => ac, 'Signed founders who have made an introduction', act), document.createTextNode(' of '), num(signedAll.length, () => ac, 'Signed founders', signedAll), document.createTextNode(' signed founders here have made an introduction on record.'));
    if (m.b2bSigned.length) actP.append(document.createTextNode(' '), num(m.b2bSigned.length, () => ac, 'Signed Founder Network partners in the B2B campaign', m.b2bSigned.map(rowOfF)), document.createTextNode(' more Founder Network partners have signed but carry the B2B tag, so they are worked on B2B Today (Referral Partner Deals, Closed Won).'));
    ac.append(actP);
    body.append(ac);

    /* introductions */
    const ic = card('ft-intros', 'Introductions received', 'From Introduced By on a Zoho contact, and from client deals whose Referred By is the founder. Introductions we give are not recorded yet; logging them in Zoho would let the page show give and take.');
    const iul = el('ul', 'cc-ft-plain');
    const allIntros = m.introducers.flatMap((r) => introRows(r));
    const ich = ic.querySelector('h3'); ich.append(document.createTextNode(' '), clickable(el('span', 'cc-ft-hcount', `(${allIntros.length} from ${m.introducers.length})`), () => openList(ic, 'Everyone introduced or referred to us', allIntros), 'Introductions received'));
    m.introducers.slice(0, 12).forEach((r) => { const lis = el('li'); lis.append(nameBtn(r), document.createTextNode(' — '), num(r.intros.length, () => ic, `Introduced or referred by ${r.name}`, introRows(r)), el('span', null, `: ${r.intros.slice(0, 3).map((i) => `${i.who || i.company}${i.day ? ' (' + dayF(i.day) + ')' : ''}`).join('; ')}${r.intros.length > 3 ? '…' : ''}`)); iul.append(lis); });
    if (!m.introducers.length) iul.append(el('li', 'cc-ft-empty', 'None on record for this owner.'));
    ic.append(iul);
    if (m.introducers.length > 12) ic.append(btn('cc-chip', `All ${m.introducers.length} introducers`, () => openList(ic, 'Founders who introduced someone', m.introducers.map((r) => ({ r, detail: r.intros.length + ' introduction' + (r.intros.length === 1 ? '' : 's') })))));
    body.append(ic);

    /* health */
    const hc = card('ft-health', 'Network health', 'Within cadence means a real contact inside the window for that Priority. Warmth decays by half every 90 days without contact; meetings and calls weigh most, a message from them more than one from us.');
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
    const dn = el('p', 'cc-ft-sub'); dn.append(num(m.health.dormant.length, () => hc, 'Dormant strong fits: graded A or B, or Priority 1, no contact in 180+ days', m.health.dormant), document.createTextNode(' strong fits (LinkedIn grade A or B, or Priority 1) have had no contact in 180+ days. The queue always keeps room for two of them.'));
    hc.append(hg, dn);
    body.append(hc);

    body.append(el('p', 'cc-ft-foot', 'Read-only: every change is made in Zoho. The classic views (reconnect list, client or partner, Action Center, Founders, Pipeline, Activity, Data quality, Sources, Targets and rules) are one click away at the top.'));
  };

  dash.onData(draw);
  /* fn.js builds #fnx-root on its own data event; wait for it once if this loads first */
  if (!fx()) { const mo = new MutationObserver(() => { if (fx()) { mo.disconnect(); draw(); } }); mo.observe(sec, { childList: true, subtree: true }); }
  draw();
})();
