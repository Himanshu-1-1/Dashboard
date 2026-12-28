/* Contact search (Hemang, Nov 6, 2026): a search bar above the tabs for recalling a person.
   Type a name, a company or an email and every Zoho contact is matched as you type, from `qa_contact_rows`, which is
   already in the locked bundle. Opening one assembles a brief for that person in the browser from everything the
   dashboard holds: Zoho (deals, tasks, meetings, agreements), the team Outlook mail and calendars, Fireflies calls, the
   partner meeting briefs, Mack's LinkedIn conversations, and the Chief of Staff feed (Telegram, WhatsApp, email, call
   transcripts, text read from images, commitments, partner notes and the bot's own notes on them).
   The feed is a 10 MB file, so it loads only when a brief is first opened (`window.CC_LAZY('cos_feed')`): the names match
   instantly, and the history fills in a moment later.
   Read-only, like the rest of the page. The draft message follows the same rule as the Founder Network tab: an email
   when there's mail on record, a LinkedIn message when they're connected, else a connection note.
   Loads after the page script; uses the page's `dash`. */
(() => {
  const host = document.getElementById('cc-find');
  if (!host) return;

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const MAX_HITS = 8;
  const PAGE = 12;
  /* Fewer notes than feed conversations at a time: each one carries a paragraph of narrative. */
  const NOTE_PAGE = 5;
  const QUIET_DAYS = 30;
  const SRC = { telegram: 'Telegram', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', m365_mail: 'Email', fireflies: 'Call', zoho_activity: 'Zoho', recording: 'Recording' };
  const SRC_ORDER = ['telegram', 'whatsapp', 'linkedin', 'm365_mail', 'fireflies', 'zoho_activity', 'recording'];
  const CAMP = { rp: 'B2B', icp: 'ICP', fn: 'Founder Network', mc: 'Medical Courier', none: '' };
  /* someone in the B2B campaign who is also Founder Network is labelled as both (Hemang, Dec 10, 2026) */
  const campText = (r) => { const c = (r && r.camps) || []; return c.includes('rp') && c.includes('fn') ? 'B2B and Founder Network' : CAMP[r && r.camp] || ''; };
  /* Priority order for ranking equal matches: live prospects first, restricted records last. */
  const PRI_RANK = { 1: 0, 99: 1, 3: 2, 5: 3, 11: 8, 9: 9 };

  /* ---------- helpers ---------- */
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick, label) => { const b = el('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', onClick); return b; };
  const D = (id) => { try { return dash.data(id); } catch (err) { return { status: 'error', data: [] }; } };
  const rows = (id) => D(id).data || [];
  const ok = (id) => D(id).status === 'ok';
  const okRows = (id) => (ok(id) ? rows(id) : []);
  /* The bot's conversation notes, straight from Zoho rather than through the Chief of Staff feed: the note is in
     Zoho either way, and the hourly fetch runs on a schedule where the feed runs only while the laptop is awake. */
  dash.loader('contact_notes', {
    description: 'Zoho\u2019s COQL answer as rows: a lookup becomes its name (and _id), a multi-select becomes text.',
    fn: ({ answer }) => {
      const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
      if (a.status === 'error' || (a.code && !a.data)) throw new Error(a.message || a.code || 'Zoho CRM refused the query');
      const body = a.data && !Array.isArray(a.data) ? a.data : a;
      const list = Array.isArray(body.data) ? body.data : [];
      const out = list.map((r) => {
        const o = {};
        for (const [k, v] of Object.entries(r)) {
          if (Array.isArray(v)) o[k] = v.map((x) => (x && typeof x === 'object' ? x.name : x)).filter((x) => x != null && x !== '').join(', ');
          else if (v && typeof v === 'object') { o[k] = v.name ?? null; o[k + '_id'] = v.id ?? null; }
          else o[k] = v;
        }
        return o;
      });
      return { columns: out.length ? Object.keys(out[0]) : [], rows: out, cut: Boolean(body.info && body.info.more_records) };
    },
  });

  /* The contact's conversation notes, newest conversation first, through the shared engine (artifact/notes-engine.js)
     so this and the Chief of Staff tab's action items read one implementation of the same rules. The engine dates each
     note by the day the exchange happened rather than the day the bot filed it, which is what "latest first" has to
     mean (Hemang, Nov 20, 2026); before this the brief showed the newest note alone and nothing else.
     `noteFor` keeps the shape `stepFor` and `draftFor` already expect: the newest note, its Next: clause, and whose
     move it is. A note describing a screenshot that was not a conversation carries no Next: at all, so its absence is
     normal and never an error. */
  const NE = () => (typeof window !== 'undefined' ? window.CC_NOTES : null);
  const timelineFor = (id) => {
    const eng = NE();
    if (!eng || !ok('contact_notes')) return [];
    try {
      const today = todayCT();
      /* The same derived priority the Chief of Staff tab shows, so one note never reads Urgent in one place and Soon
         in the other. Only the newest note's clause is live work; the rest are marked superseded where they render. */
      return eng.timelineFor(rows('contact_notes'), id).map((n) => (n.next
        ? Object.assign({}, n, { prio: eng.priorityOf(n, today).priority })
        : n));
    } catch (err) { return []; }
  };
  const noteFor = (id) => {
    const tl = timelineFor(id);
    if (!tl.length) return null;
    const n = tl[0];
    const waiting = n.direction === 'theirs';
    /* a step that a later message, call or meeting of ours has settled is not the next step (notes-engine.js) */
    const eng = NE(); let since = null;
    if (eng && eng.sinceNote) since = eng.sinceNote(n, eng.sinceIndex({ touch: okRows('touch_all').filter((r) => String(r.zid) === String(id)), sent: window.CC_SENT ? window.CC_SENT.of(id) : [] }));
    const settled = Boolean(since && since.settled);
    return { at: n.filed, on: n.on, onSrc: n.onSrc, text: n.text, story: n.story, next: n.next || null, waiting, settled, owed: Boolean(n.next) && !waiting && !settled };
  };

  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many || one + 's'}`;
  const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/[\s,;:.]*(?:\s\S*)?$/, '') + '…' : t; };

  const yearNow = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
  const ctDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); };
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const dayMs = (d) => (d ? Date.parse(d + 'T00:00:00Z') : NaN);
  const agoDays = (iso) => { const d = ctDay(iso); return d ? Math.round((dayMs(todayCT()) - dayMs(d)) / 864e5) : null; };
  const dayF = (iso) => {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? iso + 'T12:00:00Z' : iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    const y = d.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
    return d.toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', ...(y === yearNow ? {} : { year: 'numeric' }) });
  };
  const atF = (iso) => {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    const y = d.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
    return d.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', ...(y === yearNow ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit' }) + ' CT';
  };
  const monthF = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'long', year: 'numeric' }); };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9@. ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const firstName = (name) => String(name || '').split(',')[0].trim().split(/\s+/)[0] || 'there';
  /* Company names read better in a sentence without their legal ending. */
  const cleanCo = (s) => String(s || '').replace(/\s*(,?\s*(inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|pvt|private|gmbh|s\.a|pte)\.?)+$/i, '').trim();
  const zohoLink = (module, id, text, cls) => { const a = el('a', cls || 'cc-fd-zoho', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? u : null);
  /* Zoho holds some profiles typed without the scheme ("linkedin.com/in/…"); a browser reads those as relative
     links, so a LinkedIn profile is accepted with or without it and the scheme is added back (Dec 21, 2026). */
  const liUrl = (u) => {
    const t = String(u || '').trim();
    if (/^https?:\/\//i.test(t)) return t;
    return /^([a-z]{2,3}\.)?(www\.)?linkedin\.com\/(in|pub)\/[^/?#\s]+/i.test(t) ? 'https://' + t : null;
  };
  /* The numbers Zoho holds on someone: Phone, then Mobile (on the Contacts layout since Dec 24, 2026), the same number once. */
  const phonesOf = (z) => {
    const out = []; const seen = new Set();
    for (const [n, kind] of [[z.raw_phone || z.phone, ''], [z.raw_mobile, 'mobile']]) {
      const d = String(n || '').replace(/\D/g, '').slice(-10);
      if (d && !seen.has(d)) { seen.add(d); out.push({ n: String(n), kind }); }
    }
    return out;
  };
  /* Each as a link to call; the mobile says so. */
  const telsInto = (box, tels) => tels.forEach(({ n, kind }) => {
    if (box.childNodes.length) box.append(document.createTextNode(' \u00b7 '));
    const a = el('a', 'cc-fd-mail', n); a.href = 'tel:' + n.replace(/[^+\d]/g, ''); box.append(a);
    if (kind) box.append(el('span', 'cc-fd-dim2', ' ' + kind));
  });
  /* The bot's memory notes are markdown with front matter. */
  const memoryText = (s) => String(s || '').replace(/^---[\s\S]*?\n---\s*/, '').trim();
  const gistOf = (s) => String(s || '').replace(/^(?:\[[A-Z0-9_-]+:[^\]]*\]\s*)+/, '').replace(/\[cid:[^\]]*\]/g, '').replace(/<?https?:\/\/[^\s>]+>?/g, '').replace(/\s+/g, ' ').trim();

  /* ---------- the contact index ---------- */
  let idx = null;
  let byId = null;
  const buildIndex = () => {
    if (!ok('qa_contact_rows')) return null;
    const list = rows('qa_contact_rows').map((r) => {
      const name = String(r.name || '').replace(/^—$/, '').trim();
      const nn = norm(name);
      return {
        ...r,
        nn,
        toks: nn.split(' ').filter(Boolean),
        nacct: norm(r.account),
        nmail: norm(r.email || r.email2 || ''),
        ntitle: norm(r.title),
      };
    }).filter((r) => r.nn);
    byId = new Map(list.map((r) => [r.id, r]));
    return list;
  };
  const index = () => { if (!idx) idx = buildIndex(); return idx || []; };

  /* Per-contact evidence of recent activity, used only to break ties between equal name matches. */
  let weight = null;
  const weightOf = (id) => {
    if (!weight) {
      weight = new Map();
      okRows('cos_digest').forEach((c) => weight.set(String(c.zoho_id), Math.min(40, Number(c.n || 0))));
    }
    const r = byId && byId.get(id);
    return (weight.get(id) || 0) + (r ? Math.min(20, r.meetings * 4 + r.deals * 6) : 0);
  };

  /* Tiered match: the earlier the tier, the better the hit. Every query word must appear somewhere. */
  const search = (q) => {
    const nq = norm(q);
    if (nq.length < 2) return [];
    const parts = nq.split(' ').filter(Boolean);
    const out = [];
    for (const r of index()) {
      const hay = `${r.nn} ${r.nacct} ${r.nmail} ${r.ntitle}`;
      if (!parts.every((p) => hay.includes(p))) continue;
      let tier = 5;
      if (r.nn.startsWith(nq)) tier = 0;
      else if (r.toks.some((t) => t.startsWith(nq))) tier = 1;
      else if (r.nn.includes(nq)) tier = 2;
      else if (r.nacct.startsWith(nq)) tier = 3;
      else if (r.nacct.includes(nq) || r.nmail.includes(nq)) tier = 4;
      out.push({ r, tier });
    }
    out.sort((a, b) => a.tier - b.tier
      || (PRI_RANK[a.r.priority] ?? 5) - (PRI_RANK[b.r.priority] ?? 5)
      || weightOf(b.r.id) - weightOf(a.r.id)
      || a.r.nn.localeCompare(b.r.nn));
    return out.map((x) => x.r);
  };

  /* ---------- the Chief of Staff feed (loaded on first open) ---------- */
  let feed = null;
  let feedState = 'idle';
  let draftOpen = null; /* the contact whose draft is unfolded */
  /* where ask.js puts Write one now: for someone nobody has written to today, or under a message that is out of date */
  const writeSlot = (id, line, again) => { const s = el('div', 'cc-ask-slot'); s.dataset.writeZid = String(id); if (again) s.dataset.writeAgain = '1'; s.append(line); return s; };
  let feedMsg = '';
  const feedIndex = { byZoho: new Map(), items: new Map(), commits: new Map(), notes: new Map(), meets: new Map() };
  const indexFeed = () => {
    (feed.people || []).forEach((p) => { if (p.zoho_id) feedIndex.byZoho.set(String(p.zoho_id), p); });
    const push = (map, k, v) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
    (feed.items || []).forEach((it) => {
      const seen = new Set();
      (it.p || []).forEach(([pid]) => { if (!seen.has(pid)) { seen.add(pid); push(feedIndex.items, pid, it); } });
      if (it.from && !seen.has(it.from)) push(feedIndex.items, it.from, it);
    });
    (feed.commitments || []).forEach((c) => { [c.owner, c.who].forEach((pid) => push(feedIndex.commits, pid, c)); });
    (feed.partner_notes || []).forEach((n) => push(feedIndex.notes, n.pid, n));
    (feed.meetings || []).forEach((m) => (m.p || []).forEach((pid) => push(feedIndex.meets, pid, m)));
  };
  const loadFeed = () => {
    if (feedState !== 'idle') return Promise.resolve();
    if (typeof window.CC_LAZY !== 'function') { feedState = 'none'; feedMsg = 'The Chief of Staff history is on the passcode-locked site only.'; return Promise.resolve(); }
    feedState = 'loading';
    return window.CC_LAZY('cos_feed').then((f) => {
      if (!f || !Array.isArray(f.items)) { feedState = 'none'; feedMsg = 'The Chief of Staff history isn’t in this build yet.'; return; }
      feed = f;
      indexFeed();
      feedState = 'ok';
    }).catch((err) => { feedState = 'error'; feedMsg = `The Chief of Staff history didn’t load: ${err && err.message ? err.message : err}`; });
  };

  /* ---------- assembling one person's brief ---------- */
  const agreementFor = (z) => {
    if (!ok('agreements')) return null;
    const rank = { Signed: 4, 'Out for signature': 3, 'Expired, not re-sent': 2, Declined: 1 };
    let best = null;
    okRows('agreements').filter((a) => a.kind !== 'MNDA').forEach((a) => {
      const mine = (a.contact_id && String(a.contact_id) === z.id) || (!a.contact_id && z.account_id && String(a.account_id) === String(z.account_id));
      if (!mine) return;
      if (!best || (rank[a.state] || 0) > (rank[best.state] || 0)) best = a;
    });
    return best;
  };

  const hasMeetBrief = (id) => Boolean(window.CC_MEETBRIEF && window.CC_MEETBRIEF.has(id));
  const gather = (id) => {
    const z = byId.get(id);
    const b = { z, id };
    b.deals = okRows('deals_tagged').filter((d) => String(d.contact_id || '') === id)
      .sort((x, y) => String(y.updated || '').localeCompare(String(x.updated || '')));
    b.tasks = okRows('open_tasks').filter((t) => String(t.Who_Id_id || '') === id)
      .sort((x, y) => String(x.Due_Date || '9999').localeCompare(String(y.Due_Date || '9999')));
    b.ag = agreementFor(z);
    b.mtg = okRows('mtg_people').find((m) => String(m.id) === id) || null;
    b.mail = okRows('b2b_mail_people').find((m) => String(m.id) === id) || null;
    b.li = okRows('b2b_li_people').find((m) => String(m.id) === id && m.in_export) || null;
    /* Mack's reviewed LinkedIn export covers Founder Network people too, not only B2B prospects (Russell Riebeling,
       Dec 7, 2026: 24 messages on record, and the brief said no conversation). */
    if (!b.li) {
      const d = okRows('li_dm').find((r) => String(r.contact_id) === id && Number(r.msgs) > 0);
      if (d) b.li = { last_in: d.last_in, last_out: d.last_out, reply_needed: Boolean(d.reply_needed), reviewed: Boolean(d.reviewed && d.status), as_of: d.as_of || null, note: d.note || '', label: `${intF(d.msgs)} messages with Mack (${intF(d.theirs)} from them)`, mack: true };
    }
    b.brief = okRows('b2b_briefs').find((x) => String(x.zoho_id) === id) || null;
    b.note = noteFor(id);
    b.timeline = timelineFor(id);
    b.digest = okRows('cos_digest').find((c) => String(c.zoho_id) === id) || null;

    /* Meetings, one Central-time day each. Without the shared list, the Zoho Events list and the feed's calendar and calls
       are put together here. */
    const held = new Map();
    const mark = (iso, src) => { const d = ctDay(iso); if (!d) return; const h = held.get(d) || { day: d, srcs: new Set() }; h.srcs.add(src); held.set(d, h); };
    let next = null;
    const keepNext = (iso) => { if (iso && (!next || iso < next)) next = iso; };
    const now = new Date().toISOString();
    /* the page's one list of meetings held, for everyone in Zoho (met_days, b2b-today.js; Dec 24, 2026) */
    const shared = b.mtg || (typeof window.CC_MET === 'function' ? window.CC_MET(id) : null);
    if (shared) {
      (shared.sources || []).forEach((s) => { const h = { day: s.day, srcs: new Set() }; if (s.zoho) h.srcs.add('Zoho'); if (s.outlook) h.srcs.add('Outlook'); if (s.fireflies) h.srcs.add('Fireflies'); held.set(s.day, h); });
      next = shared.next || null;
    } else {
      okRows('meetings').filter((m) => String(m.Who_Id_id || '') === id).forEach((m) => {
        if (!m.Start_DateTime) return;
        if (m.Start_DateTime > now) keepNext(m.Start_DateTime); else mark(m.Start_DateTime, 'Zoho');
      });
      const p = feedIndex.byZoho.get(id);
      if (p) {
        (feedIndex.meets.get(p.id) || []).forEach((m) => { if (m.cancelled) return; if (m.at > now) keepNext(m.at); else mark(m.at, 'Outlook'); });
        (feedIndex.items.get(p.id) || []).forEach((it) => { if (it.src === 'fireflies') mark(it.at, 'Fireflies'); });
      }
    }
    b.days = [...held.values()].sort((x, y) => x.day.localeCompare(y.day));
    b.n = b.days.length;
    b.last = b.n ? b.days[b.n - 1].day : null;
    b.next = next;
    b.since = b.last ? Math.round((dayMs(todayCT()) - dayMs(b.last)) / 864e5) : null;

    /* The conversation history and everything the bot holds on them. */
    const p = feedIndex.byZoho.get(id);
    b.person = p || null;
    b.items = p ? (feedIndex.items.get(p.id) || []) : [];
    b.commits = p ? (feedIndex.commits.get(p.id) || []).slice().sort((x, y) => (x.status === 'open' ? 0 : 1) - (y.status === 'open' ? 0 : 1) || String(y.upd || y.at).localeCompare(String(x.upd || x.at))) : [];
    b.notes = p ? (feedIndex.notes.get(p.id) || []).slice().sort((x, y) => String(y.at).localeCompare(String(x.at))) : [];
    b.openCommits = b.commits.filter((c) => c.status === 'open');
    b.lastCall = b.items.find((it) => it.src === 'fireflies' && (it.sum || it.text)) || null;
    /* Who wrote an item is its sender, never the mailbox direction: our own email lands as "inbound" in every other
       team mailbox it was sent to (Aaron Alaniz, Dec 7, 2026: Hemang's Dec 3 email read as Aaron writing to us). */
    const ourIds = new Set(feed && feed.people ? feed.people.filter((x) => /^(self|internal)$/.test(String(x.rel || ''))).map((x) => x.id) : []);
    const senderOf = (it) => it.from || ((it.p || []).find((x) => x[1] === 'sender') || [])[0] || null;
    b.fromThem = (it) => p && senderOf(it) === p.id;
    b.fromUs = (it) => ourIds.has(senderOf(it));
    /* An email with no text kept is a meeting response or an attachment-only send ("Accepted: TT & Aaron sync",
       checked in Outlook Dec 7, 2026): contact, but nothing to answer. Nor is a notice a system sent, or what was said to
       a whole community group (feed_tidy.mjs). */
    const says = (it) => !it.auto && !it.crowd && !(it.src === 'm365_mail' && !String(it.text || '').trim());
    b.lastIn = b.items.find((it) => it.src !== 'zoho_activity' && b.fromThem(it) && says(it)) || null;
    b.lastOut = b.items.find((it) => it.src !== 'zoho_activity' && it.src !== 'fireflies' && b.fromUs(it)) || null;
    const mails = b.items.filter((it) => it.src === 'm365_mail');
    b.mailIn = mails.find((it) => b.fromThem(it) && says(it)) || mails.find(b.fromThem) || null;
    b.mailOut = mails.find(b.fromUs) || null;
    b.lastAny = b.items[0] || null;

    /* A teammate marked a message as sent on a channel nothing here reads (marks.js): whatever came before it is answered. */
    const marked = window.CC_SENT ? window.CC_SENT.of(b.id) : [];
    b.sent = marked[0] || null;
    b.reply = replyOwed(b, says, marked);
    return b;
  };

  /* Whether a message of theirs waits on us. For a B2B partner it is the answer Today's queue uses (follow.js); for everyone
     else the same rule (follow-rank.js `waitingOn`) over what this brief holds, so a thank-you or an accepted invitation is
     never a reply owed here either (Dec 23, 2026). */
  const CH_WORD = { Email: 'email', LinkedIn: 'LinkedIn message', WhatsApp: 'WhatsApp message', Telegram: 'Telegram message', Text: 'text' };
  const replyOwed = (b, says, marked) => {
    const F = window.CC_FOLLOW; const FV = window.CC_FOLLOW_VIEW;
    if (!F || typeof F.waitingOn !== 'function') return null;
    const known = FV && typeof FV.who === 'function' ? FV.who() : null;
    const row = known ? known.get(b.id) : null;
    let w = row ? (row.reach.wait ? null : row.reply) : null;
    if (!row) {
      const theirs = []; const ours = [];
      const put = (arr, at, ch, more) => { const t = F.ms(at); if (Number.isFinite(t)) arr.push(Object.assign({ t, ch }, /^\d{4}-\d\d-\d\d$/.test(String(at)) ? { day: String(at) } : {}, more)); };
      /* the build reads every message once, with its signature and its thread cut away, and says which one asks for
         something: only a build without that list falls back to the words the conversation history holds */
      const touch = okRows('touch_all'); const settled = b.days.map((d) => ({ t: F.ms(d.day), day: d.day }));
      const tc = touch.find((r) => String(r.zid || '') === b.id) || null;
      if (tc) {
        [tc.in, tc.ask].forEach((e) => { if (e) put(theirs, e.at, e.ch, { text: e.text, v: e.v }); });
        Object.entries(tc.quiet || {}).forEach(([ch, at]) => put(theirs, at, ch, { v: 'no' }));
        if (tc.out) put(ours, tc.out.at, tc.out.ch);
        const V = window.CC_MEET_VOID;
        [[tc.held, {}], [tc.call, { fireflies: true }]].forEach(([at, how]) => { const t = F.ms(at); if (Number.isFinite(t) && !(V && V(b.id, F.ctDay(t), how))) settled.push({ t }); });
      }
      if (!touch.length) b.items.filter((it) => SRC[it.src] && it.src !== 'zoho_activity' && it.src !== 'fireflies').slice(0, 40).forEach((it) => {
        if (b.fromThem(it)) { if (says(it)) put(theirs, it.at, SRC[it.src], it.src === 'm365_mail' ? {} : { text: it.text }); } else if (b.fromUs(it) && !it.crowd) put(ours, it.at, SRC[it.src]);
      });
      if (b.li) { put(ours, b.li.last_out, 'LinkedIn'); put(theirs, b.li.last_in, 'LinkedIn', b.li.reviewed ? { need: b.li.reply_needed, upto: F.ms(b.li.as_of), note: b.li.note } : {}); }
      marked.forEach((m) => put(ours, m.exact ? m.t : m.day, m.channel));
      w = F.waitingOn({ theirs, ours, settled, booked: { next: F.ms(b.next), invited: tc ? F.ms(tc.inv) : NaN },
        closed: F.closedIndex && window.CC_MARKS ? F.closedIndex(window.CC_MARKS.list('missed_skip')).get(b.id) || [] : [] }, Date.now());
    }
    return w && w.state === 'owed' ? { ch: CH_WORD[w.msg.ch] || 'message', at: new Date(w.msg.t).toISOString(), skip: F.closedRef ? F.closedRef(b.id, w.msg) : null } : null;
  };

  /* The one next step, first match wins — the same order the B2B Today plan uses, widened to contacts outside B2B. `key`
     names the step for whatever else follows it: what Copy for your own AI agent asks for (agent-copy.js). */
  const stepFor = (b) => {
    const ask = b.brief && Array.isArray(b.brief.ask_next) && b.brief.ask_next.length ? clip(b.brief.ask_next[0], 110) : '';
    const overdue = b.tasks.find((t) => t.Due_Date && t.Due_Date < todayCT());
    const openDeal = b.deals.find((d) => !/^Closed/i.test(String(d.stage || '')));
    if (b.z.dnc) return { key: 'dnc', text: 'Do not contact: this record is marked Do Not Contact in Zoho.', tone: 'bad' };
    if (b.reply) return { key: 'reply', text: `Reply to their ${b.reply.ch} of ${dayF(b.reply.at)}`, tone: 'now' };
    if (b.ag && b.ag.state === 'Out for signature') return { key: 'sign', text: `Chase the signature on the referral agreement${b.ag.sent ? ` sent ${dayF(b.ag.sent)}` : ''}`, tone: 'now' };
    if (b.next) return { key: 'meet', text: `Prepare for ${atF(b.next)}${hasMeetBrief(b.id) ? '; read the meeting brief above' : b.brief ? '; read their meeting brief below' : ''}`, tone: 'ok' };
    if (b.ag && b.ag.state === 'Expired, not re-sent') return { key: 'resend', text: 'Re-send the referral agreement; the last copy expired', tone: 'now' };
    if (overdue) return { key: 'task', text: `Close or re-date the overdue task: ${clip(overdue.Subject, 90)}`, tone: 'now' };
    const loose = b.openCommits.find((c) => !b.tasks.some((t) => sameWork(t.Subject, c.text)));
    if (loose) return { key: 'promise', text: `Settle the open commitment: ${clip(loose.text, 110)}`, tone: 'now' };
    /* The bot's own next action, where no CRM fact above it is more specific. It sits here rather than above the
       Zoho branches because a reply owed or an unsigned agreement is the harder commitment; both stay visible in the
       brief either way, which is what treating the note as intelligence means in practice. */
    if (b.note && b.note.next && !b.note.settled) return { key: 'note', text: clip(b.note.next, 130), tone: b.note.waiting ? 'ok' : 'now' };
    if (!b.n) return { key: 'first', text: b.z.li === 'Requested' ? 'The LinkedIn request is still pending: follow it up, or try email' : 'Ask for a first meeting', tone: 'ok' };
    if (openDeal && openDeal.next_step) return { key: 'deal', text: `${clip(openDeal.next_step, 110)} (from the deal ${openDeal.deal})`, tone: 'ok' };
    if (b.since != null && b.since >= QUIET_DAYS) return { key: 'quiet', text: `Suggest a follow-up call; last met ${dayF(b.last)}${ask ? `. Ask next: ${ask}` : ''}`, tone: 'ok' };
    return { key: 'follow', text: `Follow up on the meeting of ${dayF(b.last)}${ask ? `: ${ask}` : ''}`, tone: 'ok' };
  };

  /* A Zoho task and a commitment the bot found in a conversation are often the same promise written twice, so the
     shorter wording inside the longer counts as one item with both sources named. */
  const sig = (t) => norm(t).replace(/\b(the|a|an|to|for|and|with|on|of|in|our|their|his|her|them|please)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const sameWork = (x, y) => {
    const a = sig(x); const c = sig(y);
    if (!a || !c || a.length < 8 || c.length < 8) return false;
    const [shortS, longS] = a.length <= c.length ? [a, c] : [c, a];
    return longS.includes(shortS) && shortS.length / longS.length > 0.5;
  };

  /* Everything still open on this person, each with where it came from. */
  const todoFor = (b) => {
    const out = [];
    if (b.reply) out.push({ what: `A reply is owed on their ${b.reply.ch} of ${dayF(b.reply.at)}`, src: 'Conversations' });
    b.tasks.forEach((t) => {
      const late = t.Due_Date && t.Due_Date < todayCT();
      out.push({ key: 'task-' + t.id, what: clip(t.Subject, 120), when: t.Due_Date ? `${late ? 'Overdue since' : 'Due'} ${dayF(t.Due_Date)}` : 'No due date', late, src: 'Zoho task' });
    });
    b.openCommits.forEach((c) => {
      const twin = b.tasks.find((t) => sameWork(t.Subject, c.text));
      if (twin) {
        const row = out.find((o) => o.key === 'task-' + twin.id);
        if (row) { row.src = 'Zoho task, also found in a conversation'; return; }
      }
      out.push({
        what: clip(c.text, 140),
        when: c.due ? `${c.due.slice(0, 10) < todayCT() ? 'Overdue since' : 'Due'} ${dayF(c.due)}` : 'No date given',
        late: Boolean(c.due && c.due.slice(0, 10) < todayCT()),
        src: 'Found in a conversation',
      });
    });
    if (b.ag && b.ag.state === 'Out for signature') out.push({ what: `The referral agreement is out for signature${b.ag.sent ? `, sent ${dayF(b.ag.sent)}` : ''}`, when: b.ag.days_left != null ? `${plural(b.ag.days_left, 'day')} to the deadline` : '', late: b.ag.days_left != null && b.ag.days_left < 0, src: 'Zoho Sign' });
    if (b.ag && b.ag.state === 'Expired, not re-sent') out.push({ what: 'The referral agreement expired and hasn’t been re-sent', late: true, src: 'Zoho Sign' });
    /* Meetings Zoho does not show as Completed are no longer listed as work (Dec 17, 2026): nobody is asked to mark
       them, and the dashboard counts a meeting from the calendar or a recording. */
    b.deals.filter((d) => !/^Closed/i.test(String(d.stage || ''))).forEach((d) => out.push({ what: `Deal open at ${d.stage}: ${clip(d.deal, 90)}${d.next_step ? ` — ${clip(d.next_step, 80)}` : ''}`, when: d.updated ? `Last updated ${dayF(d.updated)}` : '', late: d.updated ? agoDays(d.updated) >= 14 : false, src: 'Zoho deal' }));
    return out;
  };

  /* The draft, by the same rule as the Founder Network tab: email when there's mail on record, a LinkedIn message when
     they're connected, else a connection note of 300 characters at most. What it says follows the evidence. */
  /* the daily draft for one person, when the build carries one with words in it */
  let draftMemo = { src: null, map: new Map() };
  const dailyDraft = (id) => {
    const src = rows('fn_drafts');
    if (draftMemo.src !== src) draftMemo = { src, map: new Map(src.filter((r) => r && r.kind_row === 'draft' && r.zid && r.message).map((r) => [String(r.zid), r])) };
    return draftMemo.map.get(String(id)) || null;
  };
  const draftFor = (b) => {
    const first = firstName(b.z.name);
    const co = cleanCo(b.z.account);
    const at = co ? ` at ${co}` : '';
    const owner = b.z.assigned ? String(b.z.assigned).trim().split(/\s+/)[0] : null;
    /* The sign-off is added per channel at the end, so a LinkedIn message never carries an email's "Best,". */
    const signOff = (ch) => (ch === 'Email' ? (owner ? `\n\nBest,\n${owner}` : '\n\nBest,') : owner ? `\n\n${owner}` : '');
    /* The note's Next: clause decides WHICH wording is used and never appears in the message. It is written about
       the contact and for us ("We owe Tavo a ping"), so pasting it into a message addressed to them talks about the
       recipient in the third person and leaks an internal note. The meeting brief's ask_next is different: it was
       written as a point to raise with them, so it still carries into the body. */
    const ask = b.brief && Array.isArray(b.brief.ask_next) && b.brief.ask_next.length ? clip(b.brief.ask_next[0], 140) : '';
    const hasMail = Boolean(b.z.email) && Boolean((b.mail && (b.mail.n_in || b.mail.n_out)) || (b.digest && b.digest.last && b.digest.last.m365_mail));
    const connected = b.z.li === 'Connected' || (b.li && b.li.actual === 'connected');

    let subject = null; let body = null; let why = '';
    if (b.reply) {
      subject = b.lastCall && b.lastCall.title ? `Re: ${clip(b.lastCall.title, 60)}` : 'Following up';
      body = `Hi ${first},\n\nThanks for your note of ${dayF(b.reply.at)}, and sorry for the slow reply.${ask ? `\n\n${ask}` : ''}\n\nWould a short call in the next few days work to pick this up?`;
      why = `They wrote last on ${dayF(b.reply.at)}, so this answers them.`;
    } else if (b.ag && b.ag.state === 'Out for signature') {
      subject = 'Referral agreement';
      body = `Hi ${first},\n\nJust a nudge on the referral agreement we sent${b.ag.sent ? ` on ${dayF(b.ag.sent)}` : ''} — it’s still waiting on a signature. Happy to walk through anything in it before you sign.\n\nAnything you’d like changed?`;
      why = 'The agreement is out for signature and unsigned.';
    } else if (b.next) {
      subject = 'Before we meet';
      body = `Hi ${first},\n\nLooking forward to our meeting on ${dayF(b.next)}.${ask ? ` I’d like to cover ${ask.charAt(0).toLowerCase() + ask.slice(1)}` : ''}\n\nIs there anything you’d like on the agenda?`;
      why = `A meeting is booked for ${dayF(b.next)}.`;
    } else if (b.note && b.note.waiting) {
      /* They owe us the move, so this is a nudge and never a chase. */
      subject = 'Checking in';
      body = `Hi ${first}, I hope all is well${at}. No rush at all — just keeping this on your radar.${ask ? ` ${ask}` : ''}\n\nAnything I can do to help it along?`;
      why = 'The latest conversation note says the next move is theirs.';
    } else if (b.note && b.note.owed) {
      subject = 'Following up';
      /* No date here: b.note.at is when the bot filed the note, not when the exchange happened, and the two differ. */
      body = `Hi ${first},\n\nPicking this back up where we left it.${ask ? ` ${ask}` : ''}\n\nWould a short call in the next few days work?`;
      why = 'The latest conversation note records something we owe them.';
    } else if (!b.n) {
      subject = 'A short call?';
      body = `Hi ${first}, I hope all is well${at}. I’d like to hear what you’re working on these days and see where we might be useful to each other.\n\nWould you be open to 20 minutes in the next couple of weeks?`;
      why = 'No meeting has been held or booked with them yet.';
    } else {
      subject = 'Picking this back up';
      const when = b.last ? ` since we spoke on ${dayF(b.last)}` : '';
      body = `Hi ${first},\n\nIt’s been a while${when}, and I’d like to pick the conversation back up.${ask ? ` Last time we left it that ${ask.charAt(0).toLowerCase() + ask.slice(1)}` : ''}\n\nWould 20 minutes in the next couple of weeks work?`;
      why = b.last ? `You last met on ${dayF(b.last)}${b.since != null ? `, ${plural(b.since, 'day')} ago` : ''}.` : 'You have met before, with nothing booked now.';
    }

    if (hasMail) {
      const last = b.mail && b.mail.last_out ? monthF(b.mail.last_out) : null;
      return { channel: 'Email', subject, body: body + signOff('Email'), to: b.z.email || null, basis: `${why} Email, because there’s mail with them on record${last ? `, last sent ${last}` : ''}.` };
    }
    if (connected) {
      return { channel: 'LinkedIn message', subject: null, body: body + signOff('LinkedIn'), to: liUrl(b.z.linkedin), basis: `${why} A LinkedIn message, because they’re connected and there’s no email with them on record.` };
    }
    if (b.z.email) {
      return { channel: 'Email', subject, body: body + signOff('Email'), to: b.z.email, basis: `${why} Email, because that’s the only address on the record.` };
    }
    let note = `Hi ${first}, I’d like to connect and hear what you’re working on${at}.${signOff('LinkedIn')}`;
    if (note.length > 300) note = `Hi ${first}, I’d like to connect and hear what you’re working on.${signOff('LinkedIn')}`;
    /* Nothing bounds a name in Zoho, and LinkedIn rejects anything over 300 on paste. */
    if (note.length > 300) note = `Hi ${first}, I’d like to connect and hear what you’re working on.`;
    if (note.length > 300) note = note.slice(0, 299).trimEnd() + '…';
    return { channel: 'LinkedIn connection note', subject: null, body: note, to: liUrl(b.z.linkedin), basis: `${why} A connection note of 300 characters at most, because there’s no email and no connection on record.` };
  };

  /* ---------- the search bar ---------- */
  const form = el('form', 'cc-fd-form');
  form.setAttribute('role', 'search');
  const input = el('input', 'cc-fd-input');
  input.type = 'search';
  input.id = 'cc-fd-input';
  input.placeholder = 'Find a person or company'; /* short enough to be read whole at laptop widths; the label below says the rest */
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', 'cc-fd-hits');
  input.setAttribute('aria-label', 'Search a contact by name, company or email');
  const hint = el('kbd', 'cc-fd-kbd', '/');
  const hits = el('ul', 'cc-fd-hits');
  hits.id = 'cc-fd-hits';
  hits.setAttribute('role', 'listbox');
  hits.hidden = true;
  const note = el('p', 'cc-fd-note');
  note.setAttribute('role', 'status');
  /* The list and the match count share one drop-down, so the count is readable while results are open. */
  const pop = el('div', 'cc-fd-pop');
  pop.hidden = true;
  pop.append(hits, note);
  /* The magnifier is an element, not a background image, so it follows the theme's text color. */
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('class', 'cc-fd-icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4.4-4.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  const row = el('div', 'cc-fd-row');
  row.append(icon, input, hint, pop);
  form.append(row);
  form.addEventListener('submit', (e) => { e.preventDefault(); if (shown[cursor]) open(shown[cursor].id); });
  host.replaceChildren(form);

  let shown = [];
  let cursor = 0;
  let total = 0;
  const closeHits = () => { pop.hidden = true; hits.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  /* The list scrolls to follow the keyboard, never the mouse: a pointer resting over the drop-down shouldn't move it. */
  const mark = (scroll) => {
    [...hits.children].forEach((li, i) => {
      const on = i === cursor;
      li.classList.toggle('cc-fd-on', on);
      li.setAttribute('aria-selected', String(on));
      if (!on) return;
      input.setAttribute('aria-activedescendant', li.id);
      if (!scroll) return;
      /* Scroll only when the row is actually out of view, so picking the first result never nudges the list. */
      const top = li.offsetTop - hits.scrollTop;
      if (top < 0) hits.scrollTop = Math.max(0, li.offsetTop - 4);
      else if (top + li.offsetHeight > hits.clientHeight) hits.scrollTop = li.offsetTop + li.offsetHeight - hits.clientHeight + 4;
    });
  };
  const render = () => {
    const q = input.value.trim();
    if (!ok('qa_contact_rows')) { shown = []; closeHits(); return; }
    if (q.length < 2) { shown = []; closeHits(); return; }
    const found = search(q);
    total = found.length;
    shown = found.slice(0, MAX_HITS);
    cursor = 0;
    hits.replaceChildren(...shown.map((r, i) => {
      const li = el('li', 'cc-fd-hit');
      li.id = 'cc-fd-hit-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.tabIndex = -1;
      const top = el('span', 'cc-fd-hitname', r.name);
      if (r.dnc) top.append(el('i', 'cc-fd-dnc', 'Do not contact'));
      const line = [r.title, r.account].filter(Boolean).join(' · ');
      const tags = el('span', 'cc-fd-hitmeta');
      if (line) tags.append(el('span', null, line));
      if (campText(r)) tags.append(el('span', 'cc-fd-camp', campText(r)));
      if (r.priority) tags.append(el('span', 'cc-fd-pri', 'P' + r.priority));
      li.append(top, tags);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); open(r.id); });
      li.addEventListener('mouseenter', () => { cursor = i; mark(false); });
      return li;
    }));
    note.textContent = !shown.length ? `No contact matches “${q}”.`
      : total > shown.length ? `Showing ${intF(shown.length)} of ${intF(total)} matches — keep typing to narrow it down.`
        : `${plural(total, 'match', 'matches')}.`;
    hits.hidden = !shown.length;
    pop.hidden = false;
    input.setAttribute('aria-expanded', String(shown.length > 0));
    hits.scrollTop = 0;
    mark(false);
  };
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 90); });
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; closeHits(); input.blur(); return; }
    if (hits.hidden || !shown.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); cursor = (cursor + 1) % shown.length; mark(true); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cursor = (cursor + shown.length - 1) % shown.length; mark(true); }
    else if (e.key === 'Enter') { e.preventDefault(); open(shown[cursor].id); }
  });
  document.addEventListener('click', (e) => { if (!form.contains(e.target)) closeHits(); });
  /* "/" or Cmd/Ctrl-K focuses the search from anywhere, unless you're already typing in a field. */
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if ((e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
      if (document.body.classList.contains('cc-locked')) return;
      e.preventDefault();
      input.focus();
      input.select();
    }
  });

  /* ---------- the brief panel ---------- */
  const dlg = el('dialog', 'cc-fd-dlg');
  dlg.setAttribute('aria-label', 'Contact brief');
  const panel = el('div', 'cc-fd-panel');
  dlg.append(panel);
  document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  let openId = null;
  let shownItems = PAGE;
  let shownNotes = NOTE_PAGE;
  let moreOpen = false;
  const open = (id) => {
    moreOpen = false;
    openId = id;
    shownItems = PAGE;
    shownNotes = NOTE_PAGE;
    closeHits();
    input.blur();
    if (!dlg.open) dlg.showModal();
    draw();
    if (feedState === 'idle') loadFeed().then(() => { if (openId === id) draw(); });
  };

  const kv = (dl, k, v) => { if (v == null || v === '') return; dl.append(el('dt', null, k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v; dl.append(dd); };

  const itemNode = (it) => {
    const a = el('article', 'cc-fd-item');
    a.dataset.src = it.src;
    const h = el('header', 'cc-fd-ihead');
    h.append(el('span', 'cc-fd-src cc-fd-src-' + it.src, SRC[it.src] || it.src));
    const t = el('time', 'cc-fd-when', atF(it.at)); t.dateTime = it.at || '';
    h.append(t);
    const from = it.from && feed ? (feed.people || []).find((p) => p.id === it.from) : null;
    if (from) h.append(el('span', 'cc-fd-from', from.name));
    if (it.chat) h.append(el('span', 'cc-fd-chat', it.chat));
    a.append(h);
    if (it.title) a.append(el('p', 'cc-fd-ititle', it.title));
    if (it.sum) {
      const s = el('div', 'cc-fd-sum');
      s.append(el('span', 'cc-fd-lab', it.src === 'fireflies' ? 'Call summary' : 'Summary'), el('p', null, it.sum));
      if (Array.isArray(it.dec) && it.dec.length) {
        const ul = el('ul', 'cc-fd-dec');
        it.dec.forEach((d) => ul.append(el('li', null, typeof d === 'string' ? d : (d && (d.text || d.decision)) || '')));
        s.append(el('span', 'cc-fd-lab', 'Decisions'), ul);
      }
      a.append(s);
    }
    if (it.text) a.append(el('div', 'cc-fd-text', it.text));
    (it.img || []).forEach((x) => {
      const d = el('div', 'cc-fd-img');
      d.append(el('span', 'cc-fd-lab', /pdf/i.test(x.mime) ? 'Text read from a PDF' : /image/i.test(x.mime) ? 'Text read from an image' : 'Text read from a file'), el('div', 'cc-fd-text', x.text));
      a.append(d);
    });
    if (!it.text && !it.sum && !(it.img || []).length) a.append(el('p', 'cc-fd-dim', it.kind ? `No text (${String(it.kind).replace(/_/g, ' ')})` : 'No text'));
    const url = safeUrl(it.link);
    if (url) { const l = el('a', 'cc-fd-link', it.src === 'm365_mail' ? 'Open in Outlook' : it.src === 'fireflies' ? 'Open in Fireflies' : 'Open the source'); l.href = url; l.target = '_blank'; l.rel = 'noopener'; a.append(l); }
    return a;
  };

  const copyBtn = (text, label) => {
    const b = btn('cc-fd-copy', label || 'Copy', () => {
      navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = label || 'Copy'; }, 1600); })
        .catch(() => { b.textContent = 'Press Ctrl-C'; });
    });
    return b;
  };

  /* The brief opens on what matters (Hemang, Dec 7, 2026: "too much data … i want insights, action items and anything
     which is important"). Insights are one line each, worked out from the records; everything else sits folded under
     Everything on record. */
  const lastContactOf = (b) => {
    const c = [];
    if (b.note && b.note.on) { const n0 = b.timeline && b.timeline[0]; const lab = n0 && NE() && NE().channelLabel ? NE().channelLabel(n0) : null; c.push({ at: b.note.on + 'T12:00:00Z', ch: lab || null }); }
    if (b.lastIn) c.push({ at: b.lastIn.at, ch: SRC[b.lastIn.src] || b.lastIn.src, dir: 'inbound' });
    if (b.lastOut) c.push({ at: b.lastOut.at, ch: SRC[b.lastOut.src] || b.lastOut.src, dir: 'outbound' });
    /* The digest's direction follows the mailbox, not the sender, so it is used only until the full history loads. */
    if (!b.items.length && b.digest && b.digest.last) SRC_ORDER.forEach((k) => { const x = b.digest.last[k]; if (x && x.at && k !== 'zoho_activity' && k !== 'm365_mail') c.push({ at: x.at, ch: SRC[k], dir: x.dir }); });
    if (b.mail) { if (b.mail.last_in) c.push({ at: b.mail.last_in, ch: 'Email', dir: 'inbound' }); if (b.mail.last_out) c.push({ at: b.mail.last_out, ch: 'Email', dir: 'outbound' }); }
    if (b.li && b.li.last_in) c.push({ at: b.li.last_in, ch: 'LinkedIn', dir: 'inbound' });
    if (b.li && b.li.last_out) c.push({ at: b.li.last_out, ch: 'LinkedIn', dir: 'outbound' });
    if (b.last) c.push({ at: b.last + 'T12:00:00Z', ch: 'Meeting' });
    return c.filter((x) => ctDay(x.at)).sort((x, y) => String(ctDay(y.at)).localeCompare(String(ctDay(x.at))))[0] || null;
  };
  const insightsFor = (b) => {
    const z = b.z; const out = [];
    const ago = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${intF(n)} days ago`);
    if (b.n) out.push({ t: `Met ${plural(b.n, 'time')}, last on ${dayF(b.last)} (${ago(b.since)}). ${b.next ? `Next meeting ${atF(b.next)}.` : 'Nothing booked.'}`, tone: b.next ? 'ok' : b.since >= QUIET_DAYS ? 'warn' : '' });
    else out.push({ t: b.next ? `First meeting booked for ${atF(b.next)}.` : `Never met.${z.li === 'Connected' ? ' Connected on LinkedIn.' : z.li === 'Requested' ? ' LinkedIn request still pending.' : ''}`, tone: b.next ? 'ok' : 'warn' });
    const lc = lastContactOf(b);
    if (lc) {
      const d = agoDays(lc.at);
      const who = lc.dir === 'inbound' ? ', from them' : lc.dir === 'outbound' ? ', from us' : '';
      const move = b.reply ? ' A reply is owed.' : b.note && b.note.next && !b.note.settled ? (b.note.waiting ? ' Their move.' : ' Our move.') : '';
      out.push({ t: `Last contact ${dayF(lc.at)} (${ago(d)})${lc.ch ? ` by ${lc.ch === 'LinkedIn' ? 'LinkedIn' : lc.ch.toLowerCase()}` : ''}${who}.${move}`, tone: b.reply ? 'bad' : d > QUIET_DAYS ? 'warn' : '' });
    } else out.push({ t: 'No conversation with them on record.', tone: 'warn' });
    const open = b.deals.filter((d) => !/^Closed/i.test(String(d.stage || '')));
    const won = b.deals.filter((d) => /^Closed$/i.test(String(d.stage || '')));
    if (open.length) out.push({ t: `${plural(open.length, 'open deal')}: ${open.slice(0, 2).map((d) => `${clip(d.deal, 40)} at ${d.stage}`).join('; ')}${open.length > 2 ? '…' : ''}.`, tone: '' });
    else if (won.length) out.push({ t: `${plural(won.length, 'deal')} won with them.`, tone: 'ok' });
    if (b.ag) out.push({ t: `Referral agreement: ${b.ag.state.toLowerCase()}${b.ag.completed ? `, signed ${dayF(b.ag.completed)}` : b.ag.sent ? `, sent ${dayF(b.ag.sent)}` : ''}.`, tone: /signed/i.test(b.ag.state) ? 'ok' : 'warn' });
    if (b.brief) {
      const so = [].concat(b.brief.still_open || []).filter(Boolean);
      if (so.length) out.push({ t: `Still open from the last call: ${clip(so[0], 140)}`, tone: '' });
    }
    const gaps = [];
    if (!(z.raw_email || z.email)) gaps.push('email');
    if (!phonesOf(z).length) gaps.push('phone');
    if (!liUrl(z.linkedin)) gaps.push('LinkedIn');
    if (!z.assigned) gaps.push('CRM owner');
    if (!z.priority) gaps.push('Priority');
    if (gaps.length) out.push({ t: `Missing in Zoho: ${gaps.join(', ')}.`, tone: 'warn', fix: true });
    return out;
  };

  const draw = () => {
    /* A data event clears the cached index (see the onData handler below), so rebuild it before deciding the
       contact is gone — otherwise a rebuild landing while a brief is open replaces it with "not in today's data". */
    if (openId && !byId) index();
    if (!openId || !byId || !byId.get(openId)) { panel.replaceChildren(el('p', 'cc-fd-dim', 'That contact isn’t in today’s data.')); return; }
    const b = gather(openId);
    const z = b.z;
    const parts = [];
    const more = [];

    /* Head */
    const head = el('header', 'cc-fd-head');
    const title = el('div', 'cc-fd-title');
    title.append(el('h2', null, z.name));
    if (z.dnc) title.append(el('span', 'cc-fd-flag', 'Do not contact'));
    if (campText(z)) title.append(el('span', 'cc-fd-camp', campText(z)));
    if (z.priority) title.append(el('span', 'cc-fd-pri', 'Priority ' + z.priority));
    head.append(title);
    const sub = el('p', 'cc-fd-sub');
    if (z.title) sub.append(el('span', null, z.title));
    if (z.title && z.account) sub.append(document.createTextNode(' · '));
    if (z.account) sub.append(z.account_id ? zohoLink('Accounts', z.account_id, z.account, 'cc-fd-acct') : el('span', null, z.account));
    head.append(sub);
    const acts = el('div', 'cc-fd-acts');
    acts.append(zohoLink('Contacts', z.id, 'Open in Zoho ↗', 'cc-fd-go'));
    if (liUrl(z.linkedin)) { const a = el('a', 'cc-fd-go', 'LinkedIn ↗'); a.href = liUrl(z.linkedin); a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
    else acts.append(el('span', 'cc-fd-go cc-fd-nogo', 'No LinkedIn in Zoho'));
    acts.append(btn('cc-fd-go cc-fd-close', 'Close', () => dlg.close()));
    head.append(acts);
    parts.push(head);

    /* How to reach them, before anything derived (Hemang, Nov 20, 2026). The brief used to show an email *status* and
       the LI Connect value under a row labelled LinkedIn, so the two things a person actually wants when they look
       someone up -- the address and the profile -- were either absent or mislabelled. A field Zoho does not hold says
       so rather than being left out, because "not in Zoho" is the thing worth seeing on a record you are about to use. */
    const facts = el('dl', 'cc-fd-facts');
    const mailTo = (addr, label) => { const a = el('a', 'cc-fd-mail', label || addr); a.href = 'mailto:' + addr; return a; };
    const addr = z.raw_email || z.email;
    if (addr || z.email2) {
      const box = el('span');
      if (addr) box.append(mailTo(addr));
      if (z.email2 && z.email2 !== z.email) {
        if (addr) box.append(document.createTextNode(' · '));
        box.append(mailTo(z.email2), el('span', 'cc-fd-dim2', ' personal'));
      }
      kv(facts, 'Email', box);
    } else kv(facts, 'Email', el('span', 'cc-fd-miss', 'Not in Zoho'));
    const tels = phonesOf(z);
    if (tels.length) { const box = el('span'); telsInto(box, tels); kv(facts, 'Phone', box); }
    else kv(facts, 'Phone', el('span', 'cc-fd-miss', 'Not in Zoho'));
    if (liUrl(z.linkedin)) {
      const a = el('a', 'cc-fd-mail', z.li_slug ? 'linkedin.com/in/' + z.li_slug : 'Profile');
      a.href = liUrl(z.linkedin); a.target = '_blank'; a.rel = 'noopener';
      kv(facts, 'LinkedIn', a);
    } else kv(facts, 'LinkedIn', el('span', 'cc-fd-miss', 'Not in Zoho'));
    if (z.rel) kv(facts, 'Relationship', z.rel);
    if (z.type) kv(facts, 'Contact type', z.type);
    if (z.created) kv(facts, 'In Zoho since', dayF(z.created));

    /* Where we stand */
    kv(facts, 'Meetings', b.n ? `${intF(b.n)} held, last ${dayF(b.last)}${b.since != null ? ` (${plural(b.since, 'day')} ago)` : ''}` : 'None held');
    kv(facts, 'Next meeting', b.next ? atF(b.next) : 'None booked');
    kv(facts, 'CRM owner', z.assigned || 'Not assigned');
    kv(facts, 'LI Connect', z.li || 'Not set');
    if (b.mail) kv(facts, 'Email history', `${b.mail.status}${b.mail.last_in ? `, they wrote ${dayF(b.mail.last_in)}` : ''}${b.mail.last_out ? `, we wrote ${dayF(b.mail.last_out)}` : ''}`);
    else if (b.digest && b.digest.last && b.digest.last.m365_mail) kv(facts, 'Email history', `Last ${b.digest.last.m365_mail.dir === 'inbound' ? 'from them' : 'exchanged'} ${dayF(b.digest.last.m365_mail.at)}`);
    else kv(facts, 'Email history', 'Nothing on record');
    if (b.li && b.li.label) kv(facts, 'LinkedIn messages', `${b.li.label}${b.li.note ? ` — ${b.li.note}` : ''}`);
    if (b.ag) kv(facts, 'Agreement', `${b.ag.state}${b.ag.completed ? `, signed ${dayF(b.ag.completed)}` : b.ag.sent ? `, sent ${dayF(b.ag.sent)}` : ''}`);
    if (b.deals.length) {
      const box = el('span', 'cc-fd-deals');
      b.deals.slice(0, 4).forEach((d, i) => { if (i) box.append(document.createTextNode(' · ')); box.append(zohoLink('Potentials', d.id, `${clip(d.deal, 48)} (${d.stage})`)); });
      if (b.deals.length > 4) box.append(document.createTextNode(` and ${intF(b.deals.length - 4)} more`));
      kv(facts, plural(b.deals.length, 'Deal'), box);
    }
    if (b.digest) {
      const last = SRC_ORDER.filter((s) => b.digest.last && b.digest.last[s]).sort((x, y) => String(b.digest.last[y].at).localeCompare(String(b.digest.last[x].at)));
      kv(facts, 'Conversations', `${plural(b.digest.n, 'message')} on record${last.length ? `, latest ${last.map((s) => `${SRC[s]} ${dayF(b.digest.last[s].at)}`).join(', ')}` : ''}`);
    }
    more.push(facts);

    /* Reach them: one line, only what Zoho holds (what it lacks is in the insights). */
    const reach = el('p', 'cc-fd-reach');
    const raddr = z.raw_email || z.email;
    if (raddr) { const a = el('a', 'cc-fd-mail', raddr); a.href = 'mailto:' + raddr; reach.append(a); }
    telsInto(reach, phonesOf(z));
    if (reach.childNodes.length) parts.push(reach);

    const ins = el('section', 'cc-fd-sec cc-fd-ins');
    ins.append(el('h3', null, 'Insights'));
    const iul = el('ul', 'cc-fd-inslist');
    insightsFor(b).forEach((x) => iul.append(el('li', x.tone ? 'cc-fd-ins-' + x.tone : null, x.t)));
    ins.append(iul);
    parts.push(ins);

    /* Next step and the draft */
    const step = stepFor(b);
    const next = el('section', 'cc-fd-next cc-fd-' + step.tone);
    next.append(el('span', 'cc-fd-lab', 'Action items'), el('p', 'cc-fd-steptext', step.text));
    /* "No answer needed" (marks.js) mounts here: the same mark Today's queue uses */
    if (b.reply && b.reply.skip && /^Reply to their /.test(step.text)) { const na = el('span', 'cc-noans-slot'); na.dataset.noreply = b.reply.skip; next.append(na); }
    if (b.note && b.note.next && step.text === clip(b.note.next, 130) && b.note.on) {
      const age = Math.round((dayMs(todayCT()) - dayMs(b.note.on)) / 864e5);
      if (age > 14) next.append(el('p', 'cc-fd-stale', `Written from the conversation of ${dayF(b.note.on)}, ${intF(age)} days ago. Check it still stands before acting on it.`));
    }
    const ai = z.dnc ? null : dailyDraft(b.id);
    if (ai) {
      /* The daily draft (scripts/fn_drafts.mjs): written from everything on record with this person, with where
         things stand, and adjusted by what the team actually sends. It carries the classes the follow-up lists use,
         so Ask Claude revises it, the team's edit is shared, and drafts-learn.js shows the situation above it. */
      const KIND = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
      const t0 = draftFor(b);
      const det = el('details', 'cc-fd-draft cc-fd-draft-ai');
      det.open = draftOpen === String(b.id);
      det.addEventListener('toggle', () => { if (det.open) draftOpen = String(b.id); else if (draftOpen === String(b.id)) draftOpen = null; });
      const sm = el('summary', null, `${KIND[ai.kind] || 'Suggested message'} · ${ai.channel} from ${ai.from}`);
      det.append(sm);
      const body = el('div', 'cc-fd-draftbody');
      const ta = el('textarea', 'cc-fd-text-area cc-fu-ta');
      ta.value = (ai.subject ? 'Subject: ' + ai.subject + '\n\n' : '') + String(ai.message || '');
      ta.rows = Math.min(18, Math.max(3, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1)));
      ta.setAttribute('aria-label', `${KIND[ai.kind] || 'Suggested message'} for ${z.name}, editable`);
      ta.dataset.zid = String(b.id);
      ta.dataset.sent = '1'; /* this fold has its own "I sent it" slot */
      body.append(ta);
      const row = el('div', 'cc-fd-draftacts');
      const cp = btn('cc-fd-copy', 'Copy the draft', () => {
        navigator.clipboard.writeText(ta.value).then(() => { cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy the draft'; }, 1600); }).catch(() => { cp.textContent = 'Press Ctrl-C'; });
      });
      row.append(cp);
      const split = () => { const m = /^Subject: ([^\n]*)\n+([\s\S]*)$/.exec(ta.value); return m ? { subject: m[1], text: m[2] } : { subject: '', text: ta.value }; };
      if (ai.channel === 'Email' && z.email) {
        const a = el('a', 'cc-fd-go', 'Open in your mail app');
        const href = () => { const x = split(); return `mailto:${encodeURIComponent(z.email)}?subject=${encodeURIComponent(x.subject)}&body=${encodeURIComponent(x.text)}`; };
        a.href = href();
        a.addEventListener('mousedown', () => { a.href = href(); });
        row.append(a);
      } else if (ai.channel === 'LinkedIn' && liUrl(z.linkedin)) {
        const a = el('a', 'cc-fd-go', 'Open LinkedIn ↗'); a.href = liUrl(z.linkedin); a.target = '_blank'; a.rel = 'noopener'; row.append(a);
      }
      row.append(el('span', 'cc-fd-dim', 'Nothing is sent from here: copy it into the app you write from.'));
      const sentSlot = el('span', 'cc-fd-sentslot'); sentSlot.dataset.sentZid = String(b.id); row.append(sentSlot);
      body.append(row);
      if (ai.basis) body.append(el('p', 'cc-fd-dim', 'Based on: ' + ai.basis));
      if (ai.caution) body.append(el('p', 'cc-fd-stale', 'Check first: ' + ai.caution));
      if (ai.stale) body.append(writeSlot(b.id, el('p', 'cc-fd-stale', 'Something has happened since this was drafted. Read the latest exchange before sending, or have a new one written.'), true));
      const when = new Date(ai.at);
      body.append(el('p', 'cc-fd-dim', `Drafted ${Number.isNaN(when.getTime()) ? 'earlier' : when.toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' })} by Claude from the records on file.`));
      /* the rule-based draft stays one click away: it follows the latest CRM facts even on a day the daily run is behind */
      const alt = el('details', 'cc-fd-draftalt');
      alt.append(el('summary', null, `Or start from the plain template (${t0.channel})`));
      const at = el('textarea', 'cc-fd-text-area'); at.value = t0.body; at.rows = Math.min(10, t0.body.split('\n').length + 2); at.setAttribute('aria-label', `Template ${t0.channel} to ${z.name}`);
      alt.append(el('p', 'cc-fd-dim', t0.basis), at, copyBtn((t0.subject ? `Subject: ${t0.subject}\n\n` : '') + t0.body, 'Copy the template'));
      body.append(alt);
      det.append(body);
      next.append(det);
    } else if (!z.dnc) {
      /* nobody has written to them today: Claude writes one here on request (ask.js), and the plain template stays below */
      next.append(writeSlot(b.id, el('p', 'cc-fd-dim', 'No message is written for them yet.')));
      const d = draftFor(b);
      const det = el('details', 'cc-fd-draft');
      /* stays as the person left it when the brief redraws (a mark or a change in Zoho redraws it) */
      det.open = draftOpen === String(b.id);
      det.addEventListener('toggle', () => { if (det.open) draftOpen = String(b.id); else if (draftOpen === String(b.id)) draftOpen = null; });
      const sm = el('summary', null, `Or start from the plain template (${d.channel})`);
      det.append(sm);
      const body = el('div', 'cc-fd-draftbody');
      body.append(el('p', 'cc-fd-dim', d.basis));
      if (d.subject) body.append(el('div', 'cc-fd-subject', `Subject: ${d.subject}`));
      const ta = el('textarea', 'cc-fd-text-area');
      ta.rows = Math.min(14, d.body.split('\n').length + 2);
      ta.value = d.body;
      ta.setAttribute('aria-label', `Draft ${d.channel} to ${z.name}`);
      body.append(ta);
      const row = el('div', 'cc-fd-draftacts');
      row.append(copyBtn((d.subject ? `Subject: ${d.subject}\n\n` : '') + d.body, 'Copy the draft'));
      if (d.channel === 'Email' && d.to) {
        const a = el('a', 'cc-fd-go', 'Open in your mail app');
        a.href = `mailto:${encodeURIComponent(d.to)}?subject=${encodeURIComponent(d.subject || '')}&body=${encodeURIComponent(ta.value)}`;
        a.addEventListener('mousedown', () => { a.href = `mailto:${encodeURIComponent(d.to)}?subject=${encodeURIComponent(d.subject || '')}&body=${encodeURIComponent(ta.value)}`; });
        row.append(a);
      } else if (d.to) {
        const a = el('a', 'cc-fd-go', 'Open LinkedIn ↗'); a.href = d.to; a.target = '_blank'; a.rel = 'noopener'; row.append(a);
      }
      row.append(el('span', 'cc-fd-dim', 'Nothing is sent from here — copy it into your mail or LinkedIn.'));
      /* "I sent it" (marks.js) mounts here: a shared mark, never a Zoho note */
      const sentSlot = el('span', 'cc-fd-sentslot'); sentSlot.dataset.sentZid = String(b.id); row.append(sentSlot);
      body.append(row);
      det.append(body);
      next.append(det);
    }
    parts.push(next);

    /* What's left to do */
    const todo = todoFor(b).filter((t) => !(t.src === 'Conversations' && /^Reply/.test(step.text)));
    const left = el('section', 'cc-fd-sec');
    if (todo.length) left.append(el('span', 'cc-fd-lab', 'Also open'));
    if (todo.length) {
      const ul = el('ul', 'cc-fd-todo');
      todo.forEach((t) => {
        const li = el('li', t.late ? 'cc-fd-late' : null);
        li.append(el('span', 'cc-fd-what', t.what));
        const m = [t.when, t.src].filter(Boolean).join(' · ');
        if (m) li.append(el('span', 'cc-fd-dim', m));
        ul.append(li);
      });
      left.append(ul);
    }
    if (todo.length && feedState === 'loading') left.append(el('p', 'cc-fd-dim', 'Still loading calls and chats, so commitments found there may be missing.'));
    if (todo.length) next.append(left);

    /* The latest conversation, as one short paragraph. */
    if (b.timeline && b.timeline.length) {
      const n0 = b.timeline[0];
      const lat = el('section', 'cc-fd-sec');
      lat.append(el('h3', null, 'Latest conversation'));
      const meta = [n0.on ? dayF(n0.on) : null, NE() && NE().channelLabel ? NE().channelLabel(n0) : null].filter(Boolean).join(' · ');
      if (meta) lat.append(el('span', 'cc-fd-dim', meta));
      let txt = '';
      if (n0.exact && n0.messages && n0.messages.length) txt = n0.messages.slice(-2).map((m) => `${m.sender}: ${m.text}`).join('  ');
      else txt = String(n0.story || '').replace(/^[A-Z][a-z]{2} \d{1,2}, \d{4}:\s*/, '');
      lat.append(el('p', 'cc-fd-latest', clip(txt, 320)));
      parts.push(lat);
    } else if (b.li && b.li.mack && b.li.note) {
      const lat = el('section', 'cc-fd-sec');
      lat.append(el('h3', null, 'Latest conversation'));
      const lastAt = [b.li.last_in, b.li.last_out].filter(Boolean).sort().pop();
      if (lastAt) lat.append(el('span', 'cc-fd-dim', `${dayF(lastAt)} · Mack's LinkedIn`));
      lat.append(el('p', 'cc-fd-latest', b.li.note));
      parts.push(lat);
    } else if (b.digest && b.digest.line && !/^Zoho\b/.test(b.digest.line)) {
      const lat = el('section', 'cc-fd-sec');
      lat.append(el('h3', null, 'Latest conversation'), el('p', 'cc-fd-latest', clip(b.digest.line, 320)));
      parts.push(lat);
    }

    /* The meeting brief, when the partner briefs hold one. A person with a written meeting brief (meetbrief.js, at the
       top of this panel) does not get the older four-field one as well. */
    if (b.brief && !hasMeetBrief(b.id)) {
      const sec = el('section', 'cc-fd-sec');
      sec.append(el('h3', null, 'Partner meeting brief'));
      const map = [['talked_about', 'Talked about'], ['still_open', 'Still open'], ['ask_next', 'Ask next'], ['drive_next', 'Drive the next meeting']];
      map.forEach(([k, label]) => {
        const v = b.brief[k];
        const list = Array.isArray(v) ? v : v ? [v] : [];
        if (!list.length) return;
        sec.append(el('span', 'cc-fd-lab', label));
        const ul = el('ul', 'cc-fd-bul');
        list.forEach((x) => ul.append(el('li', null, String(x))));
        sec.append(ul);
      });
      more.push(sec);
    }

    /* What the bot knows about them */
    const mem = b.person ? memoryText(b.person.memory) : '';
    if (mem) {
      const sec = el('section', 'cc-fd-sec');
      const det = el('details');
      det.append(el('summary', null, 'What the Chief of Staff bot knows about them'), el('div', 'cc-fd-text', mem));
      sec.append(det);
      more.push(sec);
    }

    /* Partner notes */
    if (b.notes.length) {
      const sec = el('section', 'cc-fd-sec');
      sec.append(el('h3', null, `Partner notes (${intF(b.notes.length)})`));
      const ul = el('ul', 'cc-fd-todo');
      b.notes.slice(0, 6).forEach((n) => {
        const li = el('li');
        li.append(el('span', 'cc-fd-what', n.text), el('span', 'cc-fd-dim', [dayF(n.at), n.group].filter(Boolean).join(' · ')));
        ul.append(li);
      });
      sec.append(ul);
      more.push(sec);
    }

    /* The bot's conversation notes, newest conversation first (Hemang, Nov 20, 2026). Above the feed history on
       purpose: these come out of the locked bundle with the rest of the page, so they are on screen while the 10 MB
       feed is still fetching, and they are the dated record of what happened. */
    if (b.timeline && b.timeline.length) {
      const sec = el('section', 'cc-fd-sec');
      sec.append(el('h3', null, `Conversation notes (${intF(b.timeline.length)})`));
      sec.append(el('p', 'cc-fd-dim', `What the Chief of Staff bot recorded, newest first. ${b.timeline.length > 1 ? 'The top one is the live note; the others are history.' : ''}`));
      const box = el('div', 'cc-fd-cnotes');
      b.timeline.slice(0, shownNotes).forEach((n, i) => {
        const row = el('article', 'cc-fd-cnote' + (i === 0 ? ' cc-fd-cnote-live' : ''));
        const head = el('div', 'cc-fd-cnhead');
        const when = el('time', null, n.on ? dayF(n.on) : 'Date unknown');
        /* Say which date this is wherever the note names none, so a date the page asserts can be checked. */
        if (n.onSrc === 'filed') when.title = 'The note names no date, so this is the day the bot filed it';
        else if (n.on) when.title = 'The day the conversation happened, from the note itself';
        head.append(when);
        const chan = NE() && NE().channelLabel ? NE().channelLabel(n) : null;
        if (chan) head.append(el('span', 'cc-fd-cnchan', 'From ' + chan));
        if (n.next) {
          const pr = (NE() && NE().PRIORITY[n.prio]) || null;
          head.append(el('span', 'cc-fd-dim', n.direction === 'theirs' ? 'Their move' : 'Ours to move'));
          if (i > 0) head.append(el('span', 'cc-fd-dim', 'superseded'));
          if (pr) head.append(el('span', null, pr.label));
        }
        row.append(head);
        /* Exact messages (the bot's body since Dec 2, 2026) are drawn one row each; a prose note as before. Text
           only, never linked: the bot's phone filter can damage a link inside a message. */
        if (n.exact && n.messages && n.messages.length) {
          const ol = el('ol', 'cc-fd-msgs');
          n.messages.forEach((m) => {
            const li = el('li', 'cc-fd-msg' + (m.ours ? ' cc-fd-msg-ours' : ''));
            li.append(el('span', 'cc-fd-msg-who', m.sender), el('span', 'cc-fd-msg-when', NE().msgWhen(m)), el('span', 'cc-fd-msg-text', m.text));
            ol.append(li);
          });
          row.append(ol);
        } else if (n.story) row.append(el('p', 'cc-fd-cntext', n.story));
        if (n.next) row.append(el('p', 'cc-fd-cnnext', n.next));
        box.append(row);
      });
      sec.append(box);
      if (b.timeline.length > shownNotes) {
        const leftN = b.timeline.length - shownNotes;
        sec.append(btn('cc-fd-go', leftN > NOTE_PAGE ? `Show ${intF(NOTE_PAGE)} more (${intF(leftN)} left)` : `Show the last ${intF(leftN)}`, () => { shownNotes += NOTE_PAGE; draw(); }));
      }
      more.push(sec);
    }

    /* What we talked about */
    const conv = el('section', 'cc-fd-sec');
    conv.append(el('h3', null, 'What we talked about'));
    if (feedState === 'loading') conv.append(el('p', 'cc-fd-dim', 'Loading the conversation history…'));
    else if (feedState === 'error' || feedState === 'none') conv.append(el('p', 'cc-fd-dim', feedMsg));
    else if (!b.person) conv.append(el('p', 'cc-fd-dim', 'No conversations on record for this contact. The Chief of Staff bot links people by email, so a contact with no address in Zoho, or one the team only emails from outside the four team mailboxes, won’t appear here.'));
    else if (!b.items.length) conv.append(el('p', 'cc-fd-dim', 'The bot knows this person but has no work conversations with them.'));
    else {
      conv.append(el('p', 'cc-fd-dim', `${plural(b.items.length, 'conversation')} on record, newest first.`));
      const box = el('div', 'cc-fd-items');
      b.items.slice(0, shownItems).forEach((it) => box.append(itemNode(it)));
      conv.append(box);
      if (b.items.length > shownItems) {
        const leftN = b.items.length - shownItems;
        conv.append(btn('cc-fd-go', leftN > PAGE ? `Show ${intF(PAGE)} more (${intF(leftN)} left)` : `Show the last ${intF(leftN)}`, () => { shownItems += PAGE; draw(); }));
      }
      const p = b.person;
      conv.append(btn('cc-fd-go cc-fd-tocos', 'Open the Chief of Staff tab', () => { dlg.close(); const t = document.getElementById('tab-cos'); if (t) t.click(); }));
      if (p && p.rel) conv.append(el('p', 'cc-fd-dim', `The bot files them as ${p.rel.replace(/_/g, ' ')}${p.org ? ` at ${p.org}` : ''}.`));
    }
    more.push(conv);

    /* Where it all came from */
    const srcs = [
      ['Zoho CRM', ok('qa_contact_rows')],
      ['Team Outlook mail', Boolean(b.mail)],
      ['Team calendars', Boolean(b.mtg && b.mtg.cal_checked)],
      ['Fireflies calls', b.days.some((d) => d.srcs.has('Fireflies'))],
      ['Partner meeting brief', Boolean(b.brief)],
      ['Conversation notes', Boolean(b.timeline && b.timeline.length)],
      ['LinkedIn messages', Boolean(b.li)],
      ['Chief of Staff feed', feedState === 'ok' && Boolean(b.person)],
    ];
    const foot = el('footer', 'cc-fd-foot');
    foot.append(el('span', 'cc-fd-lab', 'Built from'));
    foot.append(el('span', null, srcs.filter(([, on]) => on).map(([n]) => n).join(' · ') || 'Zoho CRM'));
    const missing = srcs.filter(([, on]) => !on).map(([n]) => n);
    if (missing.length) foot.append(el('span', 'cc-fd-dim', `Nothing on record from: ${missing.join(', ')}.`));
    if (feedState === 'ok' && feed && feed.built_at) foot.append(el('span', 'cc-fd-dim', `Conversations as of ${atF(feed.built_at)}.`));
    more.push(foot);

    /* Last email each way, with the words, and what it means (Hemang, Dec 7, 2026). Copies of one email in several
       team mailboxes are one email. */
    if (b.mailIn || b.mailOut) {
      const sec = el('section', 'cc-fd-sec');
      sec.append(el('h3', null, 'Email'));
      const intel = [];
      const inAt = b.mailIn ? b.mailIn.at : ''; const outAt = b.mailOut ? b.mailOut.at : '';
      const who = (it) => { const f = feed && (feed.people || []).find((x) => x.id === (it.from || ((it.p || []).find((y) => y[1] === 'sender') || [])[0])); return f && f.id !== 'li-our-side' ? f.name.split(/\s+/)[0] : 'Our side'; };
      const asks = (txt) => {
        const lines = String(txt || '').split(/\n+/).map((l) => l.trim());
        const i = lines.findIndex((l) => /(could you|can you|please|would you|need from you|to keep this moving)[^.]*:\s*$/i.test(l));
        const list = (i >= 0 ? lines.slice(i + 1) : lines).filter((l) => /^(\d+[.)]|[-•*])\s+/.test(l)).map((l) => l.replace(/^(\d+[.)]|[-•*])\s+/, ''));
        return list.slice(0, 4);
      };
      if (outAt > inAt) {
        const n = agoDays(outAt);
        intel.push(`${who(b.mailOut)} wrote last, on ${dayF(outAt)} (${n === 0 ? 'today' : n === 1 ? 'yesterday' : `${intF(n)} days ago`}). Waiting on ${firstName(z.name)}${n >= 7 ? '; time for a nudge' : ''}.`);
        const a = asks(b.mailOut.text);
        if (a.length) intel.push(`We asked for: ${a.map((x) => clip(x, 90)).join('; ')}.`);
      } else if (inAt) {
        const n = agoDays(inAt);
        intel.push(`${firstName(z.name)} wrote last, on ${dayF(inAt)} (${n === 0 ? 'today' : n === 1 ? 'yesterday' : `${intF(n)} days ago`}), and nothing has gone back by email.`);
      }
      if (intel.length) { const ul = el('ul', 'cc-fd-inslist'); intel.forEach((t) => ul.append(el('li', 'cc-fd-ins-' + (outAt > inAt ? 'ok' : 'bad'), t))); sec.append(ul); }
      const mailCard = (it, label) => {
        const d = el('details', 'cc-fd-mailcard');
        const sm = el('summary');
        const body = String(it.text || '').replace(/\s+/g, ' ').trim();
        sm.append(el('b', null, `${label} · ${dayF(it.at)}`), document.createTextNode(' '), el('span', 'cc-fd-dim2', body ? clip(body, 140) : 'No text kept (an invite or an attachment only)'));
        d.append(sm);
        if (it.text) d.append(el('div', 'cc-fd-text', it.text));
        return d;
      };
      if (b.mailIn) sec.append(mailCard(b.mailIn, `From ${firstName(z.name)}`));
      if (b.mailOut) sec.append(mailCard(b.mailOut, `From ${who(b.mailOut)}`));
      parts.splice(parts.indexOf(ins) + 1, 0, sec);
    } else if (feedState === 'loading') parts.splice(parts.indexOf(ins) + 1, 0, el('p', 'cc-fd-dim', 'Loading their email history…'));

    const fold = el('details', 'cc-fd-more');
    if (moreOpen) fold.open = true;
    fold.addEventListener('toggle', () => { moreOpen = fold.open; });
    fold.append(el('summary', null, 'Everything on record'));
    const mbox = el('div', 'cc-fd-morebody'); mbox.append(...more); fold.append(mbox);
    parts.push(fold);

    panel.replaceChildren(...parts);
    panel.scrollTop = 0;
  };

  dlg.addEventListener('close', () => { openId = null; });

  /* A redraw clears the cached index, since a new build can add or change contacts. */
  dash.onData(() => {
    idx = null; byId = null; weight = null;
    if (input.value.trim().length >= 2 && document.activeElement === input) render();
    if (openId) draw();
  });

  /* So another tab can open a person's brief by Zoho contact id (the Chief of Staff action items do, Nov 20, 2026).
     `cos.js` loads before this file, so it calls through this global at click time rather than holding a reference. */
  window.CC_BRIEF = (id) => { if (id) open(String(id)); };
  /* The days a meeting was held with someone, counted the way this brief counts them (meetbrief.js numbers the upcoming
     meeting from it, so the number can never disagree with the Meetings line here). `need` is where things stand with them,
     the page's own next step and the days it rests on, never anything somebody wrote (agent-copy.js). */
  window.CC_BRIEF_FACTS = (id) => {
    index();
    if (!byId || !byId.get(String(id))) return null;
    const b = gather(String(id));
    /* exact: nothing still to load can change the count (a B2B partner's days are already reconciled; anyone else's
       wait on the Chief of Staff history for calendar and recorded meetings) */
    return { days: b.days.map((d) => d.day), next: b.next || null, exact: Boolean(b.mtg) || feedState === 'ok' || feedState === 'none',
      need: { key: stepFor(b).key, turn: b.note && b.note.waiting ? 'theirs' : b.note && b.note.owed ? 'ours' : '', signed: String(b.z.priority) === '99', ch: b.reply ? b.reply.ch : '', at: b.reply ? dayF(b.reply.at) : '', sent: b.ag && b.ag.sent ? dayF(b.ag.sent) : '', next: b.next ? atF(b.next) : '', last: b.last ? dayF(b.last) : '',
        spoke: Boolean(b.n || b.lastIn || (b.mail && b.mail.n_in > 0) || (b.li && b.li.last_in)) } };
  };
})();
