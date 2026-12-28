/* "Follow up in this order" on B2B Today (Hemang, Dec 8, 2026, after the Sushil & TT call): Shruti's prioritized list of
   B2B partners to message next, with a suggested message written for each person at the length they themselves write.

   The order comes from CC_FOLLOW (artifact/follow-rank.js), shared with Founder Network Today: a reply they are owed
   first; then by when we last reached out, how they reacted (Claude's read in the daily job, else the reviewed LinkedIn
   status) and how likely they are to bring business. Anyone our side wrote to in the last day with nothing back rests
   (Hemang: "1 day pause then message is the general rule"); anyone unhappy or who declined is held, never chased.
   Days since last contact is a column of its own and sorts, so Mack's oldest-first view from the same call is one click.

   Contact is read from every source the page holds: email (b2b_mail_people), Mack's and Shruti's LinkedIn (b2b_li_people,
   li_twoway, Shruti's reviewed chats), the bot's conversation notes (contact_notes through CC_NOTES), WhatsApp (wa_threads:
   the bot's WhatsApp notes in Zoho, Hemang's and Mack's chats), the last-contact list the build works out from the bot's
   own history (touch_all, with the words) and meetings (mtg_people). Public passcode-locked site only, like spoke.js, so
   the private dashboard's b2b-today.js spends none of its remaining bytes. Read-only: nothing is sent or written.

   `window.CC_FOLLOW_VIEW.who()` is the same answer for every B2B partner at any Priority (does a message of theirs wait on
   us, on which channel, and what did our side last send): Today's queue, the email and LinkedIn cards, Who to talk to
   next, My day and the contact brief all read it, so no two of them can disagree (Hemang, Dec 23, 2026).
   `talk(id)` is what it reads for one contact, whoever they are: each side's messages and the moments we met. */
(() => {
  if (typeof document === 'undefined' || window.CC_FOLLOW_VIEW) return;
  const F = window.CC_FOLLOW;
  if (!F) return;

  const CT = 'America/Chicago';
  const PRI_KEY = 'cc-follow-pri-v1';
  const SHOW = 15;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const str = (v) => (v == null ? '' : String(v));
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: the choice lasts the visit */ } };
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };
  const stateOf = (id) => window.dash.data(id).status;
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric' });
  const yearFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric' });
  const stampFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const thisYear = new Date().getFullYear();
  const dayF = (t) => { if (!Number.isFinite(t)) return '—'; const d = new Date(t); return (d.getUTCFullYear() === thisYear ? dayFmt : yearFmt).format(d); };
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : null; } catch (e) { return m ? m[1].toLowerCase() : null; } };
  const parse = (v) => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
  const MET = ['Never met', 'Met once', 'Met twice', 'Met three times', 'Met 4+ times'];
  const PRI = [['1', 'Priority 1'], ['3', 'Priority 3'], ['99', 'Signed (99)'], ['all', 'All three']];

  /* Never messaged (Hemang, Dec 10, 2026): people our side has never written to on any channel this list reads, the
     ones whose Last from us reads Never. It combines with the meeting chips, so Never met plus Never messaged is
     everyone still untouched. */
  const MSG = [['all', 'Any messages'], ['never', 'Never messaged'], ['some', 'Messaged before']];
  const st = { pri: load(PRI_KEY) || '1', owner: '', met: 'all', msg: 'all', open: new Set(), all: false };

  /* ---------- the card ---------- */
  const card = el('section', 'cc-card cc-fu');
  card.id = 'b2-fu';
  card.setAttribute('aria-labelledby', 'b2-fu-title');
  const head = el('div', 'cc-b2-scorehead');
  const titleBox = el('div');
  const title = el('h2', null, 'Follow up in this order');
  title.id = 'b2-fu-title';
  const verdict = el('p', 'cc-b2-insight cc-fu-verdict');
  titleBox.append(title, verdict);
  head.append(titleBox);
  const chips = el('div', 'cc-fu-chips');
  const body = el('div', 'cc-fu-body');
  /* Collapsible (Mack, Dec 16, 2026 Sales Engine call): the card keeps its title and its one-line count, and a button
     hides or shows the rest. It opens the way this browser last left it, open the first time. */
  const SHUT_KEY = 'cc-follow-shut-v1';
  const fold = btn('cc-go cc-fu-collapse', '', () => { st.shut = !st.shut; save(SHUT_KEY, st.shut ? '1' : ''); applyFold(); });
  fold.setAttribute('aria-controls', 'b2-fu-rest');
  head.append(fold);
  const how = el('details', 'cc-fu-how');
  how.append(el('summary', null, 'How the order is worked out'));
  [
    'A reply they are owed comes first: the latest thing they wrote that asks for something, on any channel, with nothing from us, no meeting and no call after it, within 30 days. A thank-you, a “Likewise”, an accepted invitation or “I will come back to you” is not one.',
    'Then everyone else by a score out of 100: when we last reached out (30%: the longer since our last message, the higher, full at 20 days), how they reacted (25%) and how likely they are to bring business, referral or direct (45%).',
    'Reaction: Claude reads their own messages and calls once a day and calls it happy, neutral or unhappy, quoting their words. Until it has read someone, the reviewed LinkedIn status stands in.',
    'Business: LinkedIn grade, a title that runs a firm or sells, partner type, introductions made, deals referred, a client deal on their company, two or more meetings, a signed agreement; halved outside the ICP countries.',
    'A 1-day pause: anyone we wrote to in the last day with nothing back rests until a day has passed. Anyone unhappy or who declined is held, never chased. Anyone with a meeting booked is listed apart.',
    'Contact counts from email, Mack’s and Shruti’s LinkedIn, the bot’s conversation notes, WhatsApp (Hemang’s and Mack’s) and meetings. A message nobody captured cannot be seen: mark it with I sent it.',
  ].forEach((t) => how.append(el('p', 'cc-b2-insight', t)));
  const rest = el('div', 'cc-fu-rest');
  rest.id = 'b2-fu-rest';
  rest.append(chips, body, how);
  card.append(head, rest);
  const applyFold = () => { rest.hidden = Boolean(st.shut); fold.textContent = st.shut ? 'Show the list' : 'Hide the list'; fold.setAttribute('aria-expanded', String(!st.shut)); };
  st.shut = load(SHUT_KEY) === '1';
  applyFold();

  const chip = (label, on, onClick, count) => {
    const b = btn('cc-chip', count == null ? label : `${label} (${intF(count)})`, onClick);
    b.setAttribute('aria-pressed', String(on));
    return b;
  };

  /* ---------- the people ---------- */
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(str(v));
  /* One message, either way (follow-rank.js waitingOn): a source that gives only a day keeps the day. */
  const put = (arr, at, ch, label, more) => {
    const t = F.ms(at); if (!Number.isFinite(t)) return;
    arr.push(Object.assign({ t, ch, label }, isDay(at) ? { day: str(at) } : {}, more));
  };
  const boxName = (v) => { const b = str(v); return !b ? '' : /^info$/i.test(b) ? 'info@' : b[0].toUpperCase() + b.slice(1); };
  /* One of ours with only a day on it is left out when a source with a clock saw the same teammate on that channel that
     day: "somewhere on the 20th" would otherwise hide their answer from later on the 20th. A screenshot that does not name
     its app may be any channel's. One a note shows coming after theirs, or a teammate marked sent, always stands. */
  const clocked = (list) => {
    const exact = list.filter((e) => !e.day);
    return list.filter((e) => !e.day || e.after || e.mark || !exact.some((x) => (x.ch === e.ch || e.ch === 'Chat') && F.onDay(x.t, e.day) && (!x.by || !e.by || x.by === e.by)));
  };
  const newestOf = (list) => list.reduce((a, b) => (!a || b.t > a.t ? b : a), null);
  let memo = null;
  const build = () => {
    const ppl = dataOf('b2b_people');
    if (!ppl) return null;
    const src = ['b2b_people', 'mtg_people', 'b2b_mail_people', 'b2b_li_people', 'qa_contact_rows', 'li_twoway', 'shruti_network', 'mack_network', 'introductions', 'deals_tagged', 'contact_notes', 'wa_threads', 'fn_drafts', 'mail_days', 'touch_all'].map(dataOf);
    /* messages a teammate marked as sent on a channel nothing here reads (marks.js); a change to them rebuilds the list */
    const SENT = window.CC_SENT || null;
    src.push(SENT ? SENT.rev() : 0);
    if (memo && memo.src.every((x, i) => x === src[i])) return memo.out;
    const [, mtgR, mailR, liR, qaR, twR, snR, mnR, inR, dealR, notesR, waR, drR, mdR, tcR] = src;
    const by = (rows, k) => new Map((rows || []).map((r) => [str(k(r)), r]));
    const mtg = by(mtgR, (r) => r.id); const mail = by(mailR, (r) => r.id); const li = by(liR, (r) => r.id); const qa = by(qaR, (r) => r.id); const touch = by(tcR, (r) => r.key);
    const tw = new Map(); for (const r of twR || []) { if (r.kind === 'export' || !r.slug) continue; const k = str(r.slug).toLowerCase(); if (!tw.has(k)) tw.set(k, []); tw.get(k).push(r); }
    const sn = new Map(); for (const r of snR || []) { const s = slugOf(r.url); if (s) sn.set(s, r); }
    const mn = new Map(); for (const r of mnR || []) { const s = slugOf(r.url); if (s) mn.set(s, r); }
    const intros = new Map(); for (const r of inR || []) { const k = str(r.Introduced_By_Contact_id); if (k) intros.set(k, (intros.get(k) || 0) + 1); }
    const clientAcct = new Set((dealR || []).filter((d) => d.kind === 'Client' && d.account_id).map((d) => str(d.account_id)));
    const N = window.CC_NOTES; const TEAM = N && N.DEFAULTS ? N.DEFAULTS.team : [];
    const notes = new Map();
    if (N && notesR) for (const r of notesR) { if (!N.isBotNote(r)) continue; const n = N.parseNote(r); if (!n.contactId || !n.on) continue; const k = str(n.contactId); if (!notes.has(k)) notes.set(k, []); notes.get(k).push(n); }
    const wa = F.waIndex(waR || []);
    /* the newest day our side emailed each person, by the build's own match of people (mail_days): an email to an
       address their Zoho record does not hold is still an email to them */
    const mailDay = new Map(); for (const r of mdR || []) { const k = str(r.zid); const prev = mailDay.get(k); if (r.day && (!prev || str(r.day) > str(prev.day))) mailDay.set(k, r); }
    const drafts = new Map((drR || []).filter((x) => x.kind_row === 'draft' && x.zid).map((x) => [str(x.zid), x]));
    const run = (drR || []).find((x) => x.kind_row === 'run') || null;
    const V = window.CC_MEET_VOID; /* a meeting that did not take place answers nothing (marks.js) */
    /* messages a teammate said need no answer (marks.js); `SENT.rev()` above follows every kind of mark */
    const closed = F.closedIndex(window.CC_MARKS ? window.CC_MARKS.list('missed_skip') : []);
    /* Every message of theirs and of ours on record for one contact, and the moments we met or spoke. The rows below are the
       B2B partners still worked; `talk` answers for anyone in Zoho (priocheck.js asks about the ones at Priority 9). */
    const talkOf = (id) => {
      const m = mtg.get(id) || {}; const ml = mail.get(id) || {}; const l = li.get(id) || {}; const q = qa.get(id) || {}; const tc = touch.get('z:' + id) || null;
      const slug = q.li_slug || null;
      const sdm = slug && sn.get(slug) ? parse(sn.get(slug).dm) : null;
      const ours = []; const theirs = []; const settled = [];
      const send = (at, ch, who, more) => put(ours, at, ch, ch + (who ? ` (${who})` : ''), Object.assign({ by: who || '' }, more));
      const get = (at, ch, more) => put(theirs, at, ch, ch, more);

      send(ml.last_out, 'Email', boxName(ml.last_out_by)); get(ml.last_in, 'Email');
      const md = mailDay.get(id); if (md) send(md.day, 'Email', str(md.by));

      const read = (status, need, last, asOf, note) => (status && status !== 'none' ? { status, need: Boolean(need), upto: F.reviewedTo(last, asOf), note } : { note });
      send(l.last_out, 'LinkedIn', 'Mack'); get(l.last_in, 'LinkedIn', { ...read(l.status, l.reply_needed, l.last_in, l.as_of, l.note), to: ['Mack'] });
      if (sdm) { send(sdm.last_out, 'LinkedIn', 'Shruti'); get(sdm.last_in, 'LinkedIn', { ...read(sdm.status, sdm.reply_needed, sdm.last_in, sn.get(slug).export_date, sdm.note), to: ['Shruti'] }); }
      for (const r of (slug && tw.get(slug)) || []) { send(r.last_out, 'LinkedIn', str(r.who)[0] ? boxName(r.who) : ''); get(r.last_in, 'LinkedIn', str(r.who)[0] ? { to: [boxName(r.who)] } : undefined); }

      for (const n of notes.get(id) || []) {
        const ch = n.app === 'Text message' ? 'Text' : n.app || 'Chat';
        /* An exact-message note says who wrote each message and on which day, in the order they were written, so each side
           is read from its own messages: one of ours that they answered the same day stands before theirs, not after. */
        const known = n.exact && n.messages ? n.messages.filter((x) => !x.unknown) : [];
        const onOf = (x) => x.on || n.on;
        known.forEach((x, i) => {
          const theirsOn = (list) => list.some((y) => !y.ours && onOf(y) === onOf(x));
          if (x.ours) {
            const before = theirsOn(known.slice(i + 1));
            send(onOf(x), ch, 'note', { by: boxName(x.signed) || (/^our side$/i.test(str(x.sender)) ? '' : str(x.sender).split(' ')[0]), before, after: !before && theirsOn(known.slice(0, i)) });
          } else get(onOf(x), ch, { text: str(x.text), label: `${ch} (note)`, v: F.toOther(x.text, TEAM) ? 'no' : undefined });
        });
        /* a note whose senders are all unknown (a cropped screenshot) says nothing per message: it counts by the note's
           own kind on its own day, so a reply it may hold is never dropped */
        if (!known.length) {
          if (['sent', 'first', 'followup'].includes(n.kind)) send(n.on, ch, 'note', { by: '' });
          else if (n.kind === 'theirs') get(n.on, ch, { note: N.previewOf ? N.previewOf(n) : '', label: `${ch} (note)` });
          else if (n.kind === 'meeting') settled.push({ t: F.ms(n.on), day: n.on }); /* "Our side was on a call with ..." */
        }
      }
      (wa.ours.get(id) || []).slice(0, 3).forEach((x) => send(x.raw, 'WhatsApp', x.by));
      const waWho = str(((wa.ours.get(id) || [])[0] || {}).by).split(' ')[0]; /* a chat is with whoever of us writes in it */
      (wa.theirs.get(id) || []).slice(0, 12).forEach((x) => get(x.raw, 'WhatsApp', { text: x.text, v: x.ack ? 'no' : undefined, to: waWho ? [waWho] : undefined }));
      (SENT ? SENT.of(id) : []).forEach((x) => send(x.exact ? x.t : x.day, x.channel, x.by, { label: `${x.channel} (${x.by}, marked sent)`, mark: true }));

      if (tc) {
        [tc.in, tc.ask].forEach((e) => { if (e) get(e.at, e.ch, { text: e.text, v: e.v, to: e.to }); });
        Object.entries(tc.quiet || {}).forEach(([ch, at]) => get(at, ch, { v: 'no' }));
        if (tc.out) send(tc.out.at, tc.out.ch, tc.out.by);
        [[tc.held, {}], [tc.call, { fireflies: true }]].forEach(([at, how]) => { const t = F.ms(at); if (Number.isFinite(t) && !(V && V(id, F.ctDay(t), how))) settled.push({ t }); });
      }
      /* A meeting day only a calendar saw is taken from the last-contact list, which leaves out a party or a webinar both of
         us were invited to: that is no answer to a message. */
      (m.sources || []).forEach((x) => { if (x.zoho || x.fireflies || !tcR) settled.push({ t: F.ms(x.day), day: x.day }); });
      const booked = { next: F.ms(tc ? tc.next : m.next), invited: tc ? F.ms(tc.inv) : NaN };
      return { m, q, l, slug, sdm, ours: clocked(ours), theirs, settled, booked };
    };
    const all = [];
    for (const p of ppl) {
      if (p.dnc) continue;
      const id = str(p.id);
      const { m, q, l, slug, sdm, ours, theirs, settled, booked } = talkOf(id);
      const sides = { ours: newestOf(ours), theirs: newestOf(theirs), heard: newestOf(theirs.filter((e) => str(e.text).trim() || e.v || e.note || e.status || !/note/.test(str(e.label)))) };
      const nothing = sides.theirs && F.verdictOf(sides.theirs) === 'no';
      const grade = (slug && (mn.get(slug) || sn.get(slug))) || null;
      const dr = drafts.get(id) || null;
      all.push({
        id, name: p.name, account: p.account, title: p.title, priority: str(p.priority), owner: str(m.assigned || q.assigned || '').split(' ')[0] || '',
        met: Math.min(4, Number(m.n || 0)), meetings: Number(m.n || 0),
        sides, talk: { theirs, ours, settled, booked, closed: closed.get(id) || [] },
        lastOurs: sides.ours ? sides.ours.t : null, oursLabel: sides.ours ? sides.ours.label : '',
        lastTheirs: sides.theirs ? sides.theirs.t : null, theirsLabel: sides.theirs ? sides.theirs.label + (nothing ? ', nothing asked' : '') : '',
        lastMeeting: m.last || null, nextMeeting: m.next || null,
        mood: dr && dr.mood ? dr.mood : null, moodQuote: dr ? dr.mood_quote : '', moodDate: dr ? dr.mood_date : '',
        /* a day they asked us to wait for, in their own words (the daily drafts job) */
        waitUntil: dr && dr.sit ? dr.sit.wait_until || null : null, waitAt: dr ? dr.at : null,
        liStatus: l.status && l.status !== 'none' ? l.status : (sdm && sdm.status ? sdm.status : null),
        biz: { fit: grade ? grade.fit : null, kind: grade ? grade.type : null, title: p.title, intros: (intros.get(id) || 0), referred: Number(p.intros || 0),
          clientDeals: p.account_id && clientAcct.has(str(p.account_id)) ? 1 : 0, meetings: Number(m.n || 0), signed: Boolean(p.signed), country: q.country || null },
        draft: dr,
      });
    }
    /* When each side last wrote, for every partner whatever their Priority: other cards read this, so "our last message" is
       one answer everywhere (Dec 17, 2026). `heard` leaves out a note that names no sender: it may as well be ours. The
       ordered list is Priority 1, 3 and 99. */
    const sides = new Map(all.map((r) => [r.id, { ours: r.lastOurs, oursLabel: r.oursLabel, theirs: r.lastTheirs, theirsLabel: r.theirsLabel, heard: r.sides.heard ? r.sides.heard.t : null, heardOn: r.sides.heard ? r.sides.heard.ch : '' }]));
    memo = { src, out: { all, talk: talkOf, people: all.filter((r) => ['1', '3', '99'].includes(r.priority)), sides, run, waN: (waR || []).filter((t) => !t.internal).length, moodN: (drR || []).filter((x) => x.kind_row === 'draft' && x.mood).length } };
    return memo.out;
  };
  /* whether a reply is owed depends on the time of day, so it is worked out when it is asked for */
  const answered = (r, now) => Object.assign({}, r, { reply: F.waitingOn(r.talk, now) });
  let whoMemo = { b: null, at: 0, map: null };
  const who = () => {
    const b = build(); if (!b) return null;
    const now = Date.now();
    if (whoMemo.b !== b || now - whoMemo.at > 30000) whoMemo = { b, at: now, map: new Map(b.all.map((r) => [r.id, F.scoreOne(answered(r, now), now)])) };
    return whoMemo.map;
  };

  /* ---------- rows ---------- */
  const DAYS_ROW = 'cc-days-row';
  const pill = (r) => {
    const k = r.reaction.key;
    const p = el('span', 'cc-pill cc-fu-mood ' + (k === 'happy' ? 'cc-pill-ok' : k === 'unhappy' ? 'cc-fu-bad' : ''), r.reaction.label);
    p.title = [r.reaction.src, r.reaction.quote ? `“${r.reaction.quote}”${r.reaction.date ? ' (' + r.reaction.date + ')' : ''}` : ''].filter(Boolean).join(': ');
    return p;
  };
  /* where ask.js puts Write one now: under the line that says why there is no message, or why it is out of date */
  const writeSlot = (id, line, again) => { const s = el('div', 'cc-ask-slot'); s.dataset.writeZid = id; if (again) s.dataset.writeAgain = '1'; s.append(line); return s; };
  const draftBox = (r) => {
    const d = r.draft;
    const box = el('div', 'cc-fu-draft');
    if (!d) { box.append(writeSlot(r.id, el('p', 'cc-b2-insight', 'No message is written for them yet. Each day Claude writes up to 200 messages: first for the people we owe something, then by Priority.'))); return box; }
    const KIND = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
    const h = el('p', 'cc-fu-dhead'); h.append(el('b', null, KIND[d.kind] || 'Suggested message'), document.createTextNode(` · ${d.channel} from ${d.from}`));
    const ta = el('textarea', 'cc-fu-ta'); ta.value = (d.subject ? 'Subject: ' + d.subject + '\n\n' : '') + str(d.message);
    ta.rows = Math.min(18, Math.max(3, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1))); ta.setAttribute('aria-label', `${KIND[d.kind] || 'Suggested message'} for ${r.name}, editable`);
    ta.dataset.zid = r.id; /* Ask Claude (ask.js) revises the draft for this contact */
    const cp = btn('cc-chip', 'Copy', () => { if (navigator.clipboard) navigator.clipboard.writeText(ta.value); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    box.append(h, ta, cp);
    if (d.words && d.channel !== 'Email') box.append(el('p', 'cc-b2-insight', `Length: about ${d.words} words, because ${str(d.words_basis)}.`));
    if (d.basis) box.append(el('p', 'cc-b2-insight', 'Based on: ' + d.basis));
    if (d.caution) box.append(el('p', 'cc-b2-insight cc-fu-warn', 'Check first: ' + d.caution));
    const drafted = F.ms(d.at);
    const newer = Math.max(r.lastOurs || 0, r.lastTheirs || 0);
    if (d.stale || (Number.isFinite(drafted) && newer > drafted)) box.append(writeSlot(r.id, el('p', 'cc-b2-insight cc-fu-warn', 'Something has happened since this was drafted. Read the latest exchange before sending, or have a new one written.'), true));
    box.append(el('p', 'cc-b2-insight', `Drafted ${dayF(drafted)} by Claude from ${intF(d.records || 0)} records on file. Nothing is sent from here.`));
    return box;
  };
  const table = (list, label) => {
    const wrap = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl cc-fu-tbl');
    t.setAttribute('aria-label', label);
    const hr = el('tr');
    ['#', 'Person', 'Priority', 'Met', 'Days since contact', 'Last from us', 'Last from them', 'Reaction', 'Business', 'Score', 'Message'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    list.forEach((r, i) => {
      const tr = el('tr');
      const who = el('td');
      const nb = btn('cc-fu-name', r.name, () => (window.CC_BRIEF ? window.CC_BRIEF(r.id) : null));
      nb.dataset.cid = r.id;
      who.append(nb);
      if (r.account) who.append(el('small', null, r.account));
      const last = (t0, lab) => { const c = el('td', null, Number.isFinite(t0) && t0 ? dayF(t0) : 'Never'); if (lab) c.append(el('small', null, lab)); return c; };
      const biz = el('td', null, r.business.band); if (r.business.reasons.length) biz.append(el('small', null, r.business.reasons.slice(0, 3).join('; ')));
      const re = el('td'); re.append(pill(r)); if (r.reaction.quote) re.append(el('small', 'cc-fu-quote', `“${r.reaction.quote.slice(0, 90)}${r.reaction.quote.length > 90 ? '…' : ''}”`));
      const msg = el('td');
      const open = st.open.has(r.id);
      const mb = btn('cc-chip cc-days-btn', (r.draft ? r.draft.kind === 'reply' : r.reach.owed) ? 'Reply' : 'Message', () => { if (st.open.has(r.id)) st.open.delete(r.id); else st.open.add(r.id); render(); });
      mb.setAttribute('aria-expanded', String(open));
      msg.append(mb);
      if (r.reach.owed && r.reply && r.reply.msg) { const na = el('span', 'cc-noans-slot'); na.dataset.noreply = F.closedRef(r.id, r.reply.msg); msg.append(na); }
      const why = el('small', null, r.band === 'Resting' && r.reach.until && !r.reach.wait ? `Rests until ${stampFmt.format(new Date(r.reach.until))} CT` : r.reach.why);
      /* a reply owed shows what they asked and when, which is not always the last thing they wrote */
      const ask = r.reach.owed ? r.reply.msg : null;
      const them = last(ask ? ask.t : r.lastTheirs, ask ? ask.label : r.theirsLabel);
      const words = ask ? str(ask.text || ask.note).replace(/\s+/g, ' ').trim() : '';
      if (words) them.append(el('small', 'cc-fu-quote', ask.text ? `“${F.lineOf(words, 120)}”` : F.lineOf(words, 120)));
      const days = el('td', null, r.reach.daysSince == null ? 'Never' : String(r.reach.daysSince)); days.append(why);
      tr.append(el('td', null, String(i + 1)), who, el('td', null, r.priority === '99' ? 'P99' : 'P' + r.priority), el('td', null, MET[r.met]), days,
        last(r.lastOurs, r.oursLabel), them, re, biz, el('td', null, String(r.score)), msg);
      tb.append(tr);
      if (open) { const dr = el('tr', DAYS_ROW); const c = el('td'); c.colSpan = 11; c.append(draftBox(r)); dr.append(c); tb.append(dr); }
    });
    t.append(tb); wrap.append(t);
    return wrap;
  };

  const render = () => {
    const b = build();
    if (!b) { verdict.textContent = stateOf('b2b_people') === 'loading' ? 'Loading…' : 'The B2B partner list did not load, so there is nothing to order.'; chips.replaceChildren(); body.replaceChildren(); return; }
    const now = Date.now();
    const inPri = (p) => (st.pri === 'all' ? true : p.priority === st.pri);
    const base = b.people.filter(inPri);
    const owners = [...new Set(base.map((p) => p.owner).filter(Boolean))].sort((x, y) => base.filter((p) => p.owner === y).length - base.filter((p) => p.owner === x).length);
    /* Opens on Everyone on every visit (Hemang, Dec 17, 2026): no owner is remembered and none is preset. */
    if (st.owner && st.owner !== '-' && !owners.includes(st.owner)) st.owner = '';
    const inOwner = (p) => (!st.owner ? true : st.owner === '-' ? !p.owner : p.owner === st.owner);
    const scoped = base.filter(inOwner);
    const wrote = (p) => Number.isFinite(F.ms(p.lastOurs)) && F.ms(p.lastOurs) > 0;
    const inMsg = (p) => (st.msg === 'all' ? true : st.msg === 'never' ? !wrote(p) : wrote(p));
    const inMet = (p) => st.met === 'all' || p.met === Number(st.met);
    const ranked = F.rank(scoped.filter((p) => inMet(p) && inMsg(p)).map((p) => answered(p, now)), now);

    /* Four dropdowns, not five rows of chips (Shruti, Dec 21, 2026: too many filters). Each option's count is what
       choosing it will show given the other choices, as the chips did. */
    const pick = (label, value, opts, onPick) => {
      const w = el('label', 'cc-fu-pick');
      w.append(el('span', 'cc-fu-picklab', label));
      const sel = el('select', 'cc-fu-sel');
      opts.forEach(([v, lab, n]) => { const o = new Option(n == null ? lab : `${lab} (${intF(n)})`, v); o.selected = v === value; sel.append(o); });
      sel.addEventListener('change', () => onPick(sel.value));
      w.append(sel);
      return w;
    };
    const nondefault = st.pri !== '1' || st.owner || st.met !== 'all' || st.msg !== 'all';
    chips.replaceChildren(
      pick('Priority', st.pri, PRI.map(([k, lab]) => [k, lab, b.people.filter((p) => (k === 'all' ? true : p.priority === k)).length]), (v) => { st.pri = v; save(PRI_KEY, v); st.all = false; render(); }),
      pick('CRM owner', st.owner, [['', 'Everyone', base.length], ...owners.map((o) => [o, o, base.filter((p) => p.owner === o).length]), ...(base.some((p) => !p.owner) ? [['-', 'Not assigned', base.filter((p) => !p.owner).length]] : [])], (v) => { st.owner = v; render(); }),
      pick('Meetings', st.met, [['all', 'Any meetings'], ...MET.map((lab, i) => [String(i), lab, scoped.filter((p) => p.met === i && inMsg(p)).length])], (v) => { st.met = v; st.all = false; render(); }),
      pick('Messages', st.msg, MSG.map(([k, lab]) => [k, lab, k === 'all' ? undefined : scoped.filter((p) => inMet(p) && (k === 'never' ? !wrote(p) : wrote(p))).length]), (v) => { st.msg = v; st.all = false; render(); }),
      ...(nondefault ? [btn('cc-chip cc-fu-reset', 'Reset filters', () => { st.pri = '1'; save(PRI_KEY, '1'); st.owner = ''; st.met = 'all'; st.msg = 'all'; st.all = false; render(); })] : []),
    );

    const g = (band) => ranked.filter((r) => r.band === band);
    const owed = g('Reply owed'); const ready = g('Ready'); const booked = g('Booked'); const resting = g('Resting'); const hold = g('Hold');
    verdict.textContent = `${intF(owed.length + ready.length)} to message: ${intF(owed.length)} ${owed.length === 1 ? 'reply' : 'replies'} we owe, then ${intF(ready.length)} in order. `
      + `${intF(resting.length)} resting (we wrote in the last day, or they asked us to wait), ${intF(booked.length)} with a meeting booked, ${intF(hold.length)} held (unhappy or declined).`;

    const notes = [];
    if (!b.moodN) notes.push('Reactions come from the LinkedIn review until the daily Claude run has read everyone with the new rules.');
    if (stateOf('wa_threads') !== 'ok' || !b.waN) notes.push('WhatsApp is not in this build, so a WhatsApp message does not count yet.');
    const parts = [];
    if (notes.length) parts.push(el('p', 'cc-b2-insight cc-fu-warn', notes.join(' ')));
    if (owed.length) { parts.push(el('h3', 'cc-fu-h', `Replies we owe (${intF(owed.length)})`)); parts.push(table(owed, 'Replies we owe')); }
    parts.push(el('h3', 'cc-fu-h', `Message next, in order (${intF(ready.length)})`));
    if (ready.length) {
      parts.push(table(st.all ? ready : ready.slice(0, SHOW), 'Message next, in order'));
      if (ready.length > SHOW) { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st.all ? `Show the first ${SHOW}` : `Show all ${intF(ready.length)}`, () => { st.all = !st.all; render(); })); parts.push(bar); }
    } else parts.push(el('p', 'cc-b2-insight', 'Nobody here is ready for a message right now.'));
    const fold = (label, list, note) => {
      if (!list.length) return;
      const d = el('details', 'cc-fu-fold');
      d.append(el('summary', null, `${label} (${intF(list.length)})`), el('p', 'cc-b2-insight', note), table(list, label));
      parts.push(d);
    };
    fold('Resting', resting, 'We wrote to them in the last day, they asked us to come back on a day they named, or they said they would come back to us. Each comes back once that time has passed.');
    fold('Meeting booked', booked, 'A meeting is on the calendar: prepare for it rather than message.');
    fold('Held', hold, 'They sounded unhappy or declined. Not chased; review whether to keep them at this Priority.');
    if (b.run) parts.push(el('p', 'cc-b2-insight', `Suggested messages and reactions from the daily Claude run of ${dayF(F.ms(b.run.at))}${b.run.pending ? `; ${b.run.pending === 1 ? 'one person due a message waits' : intF(b.run.pending) + ' people due a message wait'} for its next run` : ''}.`));
    body.replaceChildren(...parts);
  };

  /* ---------- mount: above "Who to talk to next", since this answers who to message first ---------- */
  const mount = () => {
    const anchor = document.getElementById('b2-mp');
    if (!anchor || !window.dash) return false;
    anchor.before(card);
    return true;
  };
  const talk = (id) => { const b = build(); return b ? b.talk(str(id)) : null; };
  window.CC_FOLLOW_VIEW = { render, who, talk, draftBox, run: () => { const b = build(); return b && b.run ? { at: F.ms(b.run.at), pending: b.run.pending || 0 } : null; }, people: () => { const b = build(); return b ? F.rank(b.people.map((r) => answered(r, Date.now())), Date.now()) : null; }, sides: () => { const b = build(); return b ? b.sides : null; } };
  const start = () => { if (mount()) { window.dash.onData(render, 'today'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
