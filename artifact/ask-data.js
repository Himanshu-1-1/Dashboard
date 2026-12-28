/* What Ask Claude can look up while it answers, run on this page (Hemang, Dec 23, 2026: "Ask claude I think does not get
   the full context when I ask it anything"). Public passcode-locked site only.

   Until then a question went with one bundle of text and nothing else could be reached: in a contact brief the person's
   messages cut to 700 characters each and only as many as fitted, on most tabs just the words on the screen. Measured
   that day on the 60 partners with the most history: 11 of them lost items, only 48% of what was on record went in, and
   the transcript of a call never did. Now the backend (backend/lookups.js) tells Claude which lookups exist, this file
   answers them from the data the page has already unlocked, and ask.js carries the answers back until Claude can write.

   The six lookups: find_people, get_person, get_company, search_history, read_item, list_records. Everything here reads;
   nothing is sent anywhere but back to the question that asked, and a login limited to part of the data finds only that
   part. The brief's Ask box and Legal review start from the same person record (`record`), only longer.

   What never leaves the page, whatever is asked for: an email address, a phone number, a meeting's join link or passcode
   (`tidy`), the personal notes in a meeting brief, a conversation the bot marked personal, the title of a calendar entry
   with no Zoho Contact on it (the calendars hold private events), and anything about pay.

   The rules are pure: `create(env)` gets its data through `env`, so tests/ask-data.test.mjs runs every lookup on made-up
   rows. The page's own `env` is at the end. Undo: drop this file; ask.js then asks one round, as before. */
(function (root) {
  'use strict';
  const DAY = 864e5;
  const CT = 'America/Chicago';
  const SET = {
    result: 40000, /* one lookup's answer, in characters (the backend takes 42,000) */
    part: 37000, /* one part of a long item */
    pack: 120000, /* the person record a question starts from */
    merge: 15 * 60 * 1000, /* the same meeting on two calendars */
    guests: 6, /* more people from outside than this is an event, not a meeting with each of them */
    direct: 3, /* a message to more people from outside than this is a group thread */
  };
  const NONE = Object.freeze([]);
  const CANCELED = /^\s*cancell?ed:\s*/i;
  /* Mail a system sent in someone's name (a booking notice, an invite, an answer to one) is not a message anybody wrote:
     the rule of scripts/feed_derive.mjs, isAutoMail, on the words left once a meeting's join block is cut. */
  const AUTO_TITLE = /^\s*(?:\d+\s*-?\s*min(?:ute)?s?\b|reminder\s*:|invoice\s*-|your appointment\b|automatic reply\b|out of office\b|(?:canceled|cancelled|accepted|declined|tentative(?:ly accepted)?|new time proposed)\s*:)/i;
  const AUTO_TEXT = /^(?:customer info\b|_{8,})/i;
  /* The build leaves only the words a person added to their answer to an invitation (scripts/feed_tidy.mjs), so an answer
     with words in it is something they said. */
  const ANSWER = /^\s*(?:accepted|declined|tentative(?:ly accepted)?|new time propos(?:ed|al))\s*:/i;
  const JOIN_BLOCK = /(?:_{8,}|Microsoft Teams (?:meeting|Need help)|Join Zoom Meeting|Join with Google Meet)[\s\S]*$/i;
  const mailTitle = (t) => str(t).replace(/^\s*(?:canceled|cancelled|accepted|declined|tentative(?:ly accepted)?|updated|new time proposed)\s*:\s*/i, '').replace(/\s+/g, ' ').trim().toLowerCase();

  /* ---------- text ---------- */
  const str = (v) => (v == null ? '' : String(v));
  const one = (v) => str(v).replace(/\s+/g, ' ').trim();
  const esc = (v) => str(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const plural = (n, a, b) => `${intF(n)} ${n === 1 ? a : b || a + 's'}`;
  const first = (v) => one(v).split(' ')[0] || '';
  const cut = (v, n) => { const t = str(v).trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  const JOIN_HOST = '(?:[\\w-]+\\.)*(?:teams\\.(?:microsoft|live)\\.com|zoom\\.us|zoomgov\\.com|meet\\.google\\.com|tel\\.meet|webex\\.com|gotomeeting\\.com|gotomeet\\.me|(?:meeting|meet)\\.zoho\\.(?:com|in|eu)|join\\.zoho(?:meeting)?\\.(?:com|in)|(?:join|meet)\\.skype\\.com|bluejeans\\.com|(?:v|meetings|video)\\.ringcentral\\.com|chime\\.aws|whereby\\.com|meet\\.jit\\.si|dialin\\.[\\w.-]+|aka\\.ms/jointeamsmeeting)';
  const JOIN_RE = new RegExp('(?:/|=|%2F|%3A)' + JOIN_HOST, 'i'); /* the link itself, or a link that carries one inside it */
  const JOIN_BARE = new RegExp('\\b' + JOIN_HOST + '/[^\\s<>"\')\\]]+', 'gi'); /* the same, written without https:// */
  const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  /* What a link that is no meeting may still carry: an address, a number (a WhatsApp link is one), a PIN or a sign-in token. */
  const inLink = (s) => s.replace(EMAIL_RE, '[email]').replace(/[\w.+-]+%40[\w-]+(?:\.[\w-]+)+/gi, '[email]')
    .replace(/(?<!\d)\(?\d{3}\)?[-.]\d{3}[-.]\d{4}(?!\d)/g, '[number]').replace(/(\bwa\.me\/)(?:\+|%2B)?\d{7,}/gi, '$1[number]')
    .replace(/((?:[?&;]|%3F|%26)(?:phone|tel|mobile|cell|whatsapp)(?:=|%3D))(?:(?!%26)[^&#\s])+/gi, '$1[number]').replace(/%2B\d{9,15}(?!\d)/gi, '[number]')
    .replace(/((?:[?&;]|%3F|%26)(?:pin|pwd|pass|passcode|password|otp|token|access_token|auth|key|secret|sig|signature|code)(?:=|%3D))(?:(?!%26)[^&#\s])+/gi, '$1[removed]');
  const SECRET_RE = /\b(pass ?code|password|pin|otp|(?:access|verification|security|sign-?in|login|one[- ]time) code|(?:meeting|conference) (?:id|number))\b(\s*(?:\([^)\n]{0,30}\)\s*)?(?:is|:|=)\s*)\S+(?: \d{1,4}\b)*/gi;
  /* Marks nobody sees (a direction mark inside a pasted number) go first, and every kind of space and hyphen counts as one. */
  const seen = (v) => str(v).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/(?<=\d\)?)[\u2010-\u2015\u2212](?=\(?\d)/g, '-');
  const DAY_RE = /(?<!\d)(?:(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-.](?:0?[1-9]|[12]\d|3[01])[-.](?:19|20)\d\d)(?!\d)/g;
  const AMOUNT_RE = /(?<![\d.])\d{1,9}\.\d\d(?![\d.])/g; /* 200.00 300.00 400.00 is a column of figures */
  const hideDay = (m) => m.replace(/\d/g, (d) => String.fromCharCode(0xE000 + Number(d)));
  const showDay = (t) => t.replace(/[\uE000-\uE009]/g, (c) => String(c.charCodeAt(0) - 0xE000));
  /* Words from a record, without an address, a phone number, a join link or a passcode. Any other link stays, less what
     inLink takes out of it; a date written 2026-11-20 is not a phone number. */
  const tidy = (v) => seen(v).split(/(https?:\/\/[^\s<>"')\]]+)/gi).map((s, i) => (i % 2
    ? (JOIN_RE.test(s) ? '[meeting link]' : inLink(s))
    : showDay(s.replace(JOIN_BARE, '[meeting link]').replace(EMAIL_RE, '[email]').replace(SECRET_RE, '$1$2[removed]')
      .replace(DAY_RE, hideDay).replace(AMOUNT_RE, hideDay).replace(/\+?\(?\d[\d\s().-]{7,}\d/g, (m) => (m.replace(/\D/g, '').length < 9 ? m : m[0] === '(' && !m.includes(')') ? '([number]' : '[number]'))))).join('')
    .replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  /* The same for what is on the screen and for the dashboard's own lists, where a row of figures (56 16 11 4 93) must stay
     as it is: only what is written the way a phone number is counts as one, and the lines are left alone. */
  const PHONE_RE = /\+\d[\d ().-]{7,}\d|(?<![\d$]|\d[.,])(?:\+?\d{1,3}[ .-]{0,2})?(?:\(?\d{3}\)[ .-]{0,2}|\d{3}[ .-])\d{3}[ .-]\d{4}(?!\d)|(?<![\d$]|\d[.,])(?:91[ .-])?[6-9]\d{4}[ .-]\d{5}(?!\d)/g;
  const blank = (v) => seen(v).split(/(https?:\/\/[^\s<>"')\]]+)/gi).map((s, i) => (i % 2
    ? (JOIN_RE.test(s) ? '[meeting link]' : inLink(s))
    : showDay(s.replace(JOIN_BARE, '[meeting link]').replace(EMAIL_RE, '[email]').replace(SECRET_RE, '$1$2[removed]').replace(/(\bwa\.me\/)\+?\d{7,}/gi, '$1[number]')
      .replace(DAY_RE, hideDay).replace(AMOUNT_RE, hideDay).replace(PHONE_RE, '[number]').replace(/(?<![\w/.-])\d{10,13}(?![\w-])/g, '[number]')))).join('');
  const line = (v, n) => cut(one(tidy(v)), n || 400);
  /* A sender's name as it may be shown. Some are on record only as an address or a phone number: one of our own mailboxes
     reads by its short name ("info@"), anything else goes unnamed. */
  const nameSaid = (v) => {
    const t = one(v); const m = /^([\w.+-]+)@([\w.-]*)$/.exec(t);
    if (m) return !m[2] || /(?:^|\.)(?:techtranspire|trueleansolutions)\.com$/i.test(m[2]) ? m[1] + '@' : '';
    const q = one(tidy(t).replace(/\[(?:number|email)\]/g, ''));
    return /\p{L}/u.test(q) ? q : '';
  };
  /* The last look at everything a lookup hands over: no address and no international number leaves, wherever it was. */
  const seal = (t) => str(t).replace(EMAIL_RE, '[email]').replace(/\+\d[\d\s().-]{7,}\d/g, '[number]');
  const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/[^a-z0-9]+/g, ' ').trim();
  const words = (v) => str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const co = (v) => words(v).replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
  /* What a person is called: the name our side greets them by when it can be theirs, else the first whole word of their
     first name ("B. Ramesh" is Ramesh). `ours` is what we wrote to them, newest first. */
  const GREETS = [/^\s*(?:hi|hey|hello|dear|good (?:morning|afternoon|evening))[ ,]+(\p{L}[\p{L}'’-]+)/iu, /^\s*(\p{Lu}[\p{L}'’-]+),\s/u];
  const goesBy = (p, ours) => {
    const all = one(`${(p.z && p.z.first) || ''} ${str(p.name).split(',')[0]}`).split(' ').filter((a) => norm(a));
    const fits = (g) => all.some((a) => norm(a).startsWith(norm(g)) || (norm(a).length > 2 && norm(g).startsWith(norm(a))));
    for (const t of ours) for (const re of GREETS) { const m = re.exec(t); if (m && fits(m[1])) return m[1][0].toUpperCase() + m[1].slice(1); }
    return all.find((a) => a.replace(/[^\p{L}]/gu, '').length > 1) || one(p.name).split(' ')[0] || '';
  };
  const parse = (v) => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (err) { return null; } };
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase() : ''; } catch (err) { return m ? m[1].toLowerCase() : ''; } };

  /* ---------- days ---------- */
  const DAY_F = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const TIME_F = new Intl.DateTimeFormat('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' });
  const isDay = (v) => /^\d{4}-\d\d-\d\d$/.test(str(v)) && Number.isFinite(Date.parse(v + 'T12:00:00Z'));
  const time = (v) => { if (typeof v === 'number') return v; const s = str(v); if (!s) return NaN; return Date.parse(/^\d{4}-\d\d-\d\d$/.test(s) ? s + 'T18:00:00Z' : s); };
  const dayOf = (v) => { if (isDay(v)) return str(v); const t = time(v); return Number.isFinite(t) ? DAY_F.format(new Date(t)) : ''; };
  const stamp = (t) => `${dayOf(t)} ${TIME_F.format(new Date(t))} CT`;
  /* A due day: midnight UTC is how a plain day is written, not the evening before in Chicago (scripts/ops_rules.mjs, dueDay). */
  const dueDay = (v) => (/^\d{4}-\d\d-\d\dT00:00(?::00(?:\.0+)?)?(?:Z|\+00:00)$/.test(str(v)) ? str(v).slice(0, 10) : dayOf(v));
  const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: CT, weekday: 'short' });
  const stampW = (t) => `${WEEKDAY.format(new Date(t))} ${stamp(t)}`;
  /* A day, and the words of a search, as a person reads them under an answer. */
  const niceDay = (d) => (isDay(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : d);
  const quoted = (v) => { const t = one(v); return /["“”|]/.test(t) ? t : `“${t}”`; };
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);

  const CAMP = { rp: 'B2B', fn: 'Founder Network', icp: 'ICP', mc: 'Medical Courier' };
  const CAMP_KEY = { b2b: 'rp', founder_network: 'fn', icp: 'icp', medical_courier: 'mc' };
  const CH = { m365_mail: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', telegram: 'Telegram', fireflies: 'Call' };
  const SOURCE = { email: 'm365_mail', whatsapp: 'whatsapp', linkedin: 'linkedin', telegram: 'telegram', call: 'fireflies' };
  const PR_RANK = { 1: 0, 99: 1, 3: 2, 5: 3, '': 4, 33: 5, 9: 6, 11: 7 };
  const prRank = (p) => (p in PR_RANK ? PR_RANK[p] : 4);

  /* A question's words: alternatives split by |, each a set of words and "exact phrases" that must all appear. */
  function termsOf(text) {
    return str(text).split('|').map((alt) => {
      const out = [];
      alt.replace(/"([^"]+)"|(\S+)/g, (m, phrase, word) => { const t = one(phrase || word).replace(/^[^\p{L}\p{N}$#]+|[^\p{L}\p{N}%]+$/gu, ''); if (t) out.push(t); return ''; });
      return out.map((t) => ({ t, re: new RegExp((/^\w/.test(t) ? '\\b' : '') + esc(t).replace(/\s+/g, '\\s+'), 'i') }));
    }).filter((a) => a.length);
  }
  /* The words around each match, not the whole item. */
  function passage(alt, text, width) {
    const t = str(text); const w = width || 320;
    if (!alt || t.length <= w * 2.2) return cut(t, w * 2.2);
    const spots = alt.map((x) => t.search(x.re)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (!spots.length) return cut(t, w * 2.2);
    const spans = [];
    for (const i of spots) { const a = Math.max(0, i - w * 0.45); const b = Math.min(t.length, i + w * 0.75); const last = spans[spans.length - 1]; if (last && a <= last[1] + 60) last[1] = Math.max(last[1], b); else if (spans.length < 3) spans.push([a, b]); }
    return spans.map(([a, b]) => (a > 0 ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : '')).join(' ');
  }
  /* A head, as many lines as fit, and how many did not. */
  function fit(head, lines, rest, max) {
    const out = [head]; let room = (max || SET.result) - head.length - 200; let n = 0;
    for (const l of lines) { if (l.length + 1 > room) break; out.push(l); room -= l.length + 1; n += 1; }
    if (n < lines.length) out.push(`(${intF(lines.length - n)} more left out for length. ${rest || 'Narrow the lookup to see them.'})`);
    return out.join('\n');
  }

  function create(env) {
    const rows = (id) => { const r = env.rows(id); return Array.isArray(r) && r.length ? r : NONE; };
    const now = () => env.now();
    const today = () => dayOf(now());
    const N = () => env.notes || null;
    const kind = (k) => (env.kindName ? env.kindName(str(k)) : str(k)); /* what a LinkedIn review calls them, in words */
    const view = (name, ...args) => { try { const f = (env.view || {})[name]; return typeof f === 'function' ? f(...args) : null; } catch (err) { return null; } };

    /* ---------- everything indexed once per build of the data ---------- */
    const groupBy = (list, key) => { const m = new Map(); for (const r of list) { const k = str(key(r)); if (!k) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };
    const USED = ['qa_contact_rows', 'feed_ties', 'non_zoho', 'contact_notes', 'ff_summaries', 'wa_threads', 'mtg_people', 'met_days', 'meetings', 'b2b_cal', 'b2b_mail_people', 'mail_days', 'li_dm', 'li_twoway', 'touch_all'];
    let S = null;
    async function state() {
      const [feed, li] = await Promise.all([env.feed().catch(() => null), env.nonZoho ? env.nonZoho().catch(() => null) : null]);
      const refs = [feed, li, view('rev'), today(), ...USED.map(rows)];
      if (S && refs.every((x, i) => x === S.refs[i])) return S;
      const f = { items: [], people: [], commitments: [], partner_notes: [], meetings: [], chat_names: {}, ...(feed || {}) };
      const s = { refs, feed: f, noFeed: !feed, li: li || {} };
      const prop = (k, fn) => Object.defineProperty(s, k, { configurable: true, enumerable: true, get() { const v = fn(); Object.defineProperty(s, k, { value: v }); return v; } });
      prop('reg', () => registry(s));
      prop('notes', () => parsedNotes());
      prop('calls', () => callIndex(s));
      prop('byPerson', () => itemsByPerson(s));
      prop('cal', () => calendarByPerson(s));
      prop('zmeet', () => groupBy(rows('meetings'), (r) => r.Who_Id_id));
      prop('bcal', () => groupBy(rows('b2b_cal'), (r) => r.Zoho_Id));
      prop('open', () => openPromises(s));
      prop('titles', () => new Set(s.feed.meetings.map((m) => mailTitle(m.title)).filter(Boolean)));
      prop('touch', () => touches(s));
      S = s;
      return s;
    }

    /* Who is who: every Zoho Contact, everyone else the bot has met in a conversation or on a calendar, and the people on
       LinkedIn who are not in Zoho. The bot can hold one person under several records; all of them come back to the one
       Contact (its own link, or the build's match by address: dataset feed_ties). */
    function registry(s) {
      const list = []; const byId = new Map(); const byName = new Map(); const ofPid = new Map(); const ours = new Map();
      const add = (p) => { list.push(p); byId.set(p.id, p); const k = norm(p.name); if (k) { if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p); } return p; };
      for (const z of rows('qa_contact_rows')) add({ id: str(z.id), kind: 'contact', name: one(z.name), title: one(z.title), company: one(z.account), companyId: str(z.account_id), camps: z.camps || [], priority: str(z.priority), owner: first(z.assigned), rel: one(z.rel), dnc: Boolean(z.dnc), staff: Boolean(z.staff), z, pids: [] });
      const ties = new Map(rows('feed_ties').map((t) => [str(t.p), str(t.z)]));
      for (const p of s.feed.people) {
        if (str(p.rel) === 'personal') continue;
        if (/^(self|internal)$/.test(str(p.rel))) { ours.set(p.id, /@/.test(str(p.name)) ? str(p.name).split('@')[0] + '@' : first(nameSaid(p.name)) || 'a teammate'); continue; }
        const c = byId.get(str(p.zoho_id || ties.get(str(p.id)) || ''));
        if (c && c.kind === 'contact') { c.pids.push(p.id); ofPid.set(p.id, c); continue; }
        const m = /^([^@\s]+)@([\w.-]+)$/.exec(str(p.name));
        const shown = m ? `${m[1].split(/[._+-]/)[0]} at ${m[2]}` : tidy(p.name);
        ofPid.set(p.id, add({ id: 'p:' + p.id, kind: 'bot', name: !shown || shown === '[number]' ? 'someone known only by a phone number' : shown, title: one(p.title), company: one(p.org), companyId: '', camps: [], priority: '', owner: '', rel: str(p.rel) && p.rel !== 'unknown' ? `our bot labels them ${str(p.rel)}` : '', lead: Boolean(p.zoho_lead), pids: [p.id] }));
      }
      for (const r of rows('non_zoho')) {
        if (r.category === 'personal' || r.category === 'teammate' || r.reason === 'company_page') continue;
        const same = (byName.get(norm(r.name)) || []).filter((x) => x.kind === 'bot');
        if (same.length === 1) { same[0].li = r; if (!same[0].company) same[0].company = one(r.company); continue; }
        add({ id: 'l:' + r.key, kind: 'linkedin', name: one(r.name), title: '', company: one(r.company), companyId: '', camps: [], priority: '', owner: '', rel: '', li: r, pids: [] });
      }
      return { list, byId, byName, ofPid, ours };
    }
    /* Mack's and Shruti's LinkedIn connections who are in no other list, read only when they are asked for. */
    let connMemo = { a: null, b: null, list: [] };
    const connections = () => {
      const a = rows('mn_rows'); const b = rows('sn_rows');
      if (connMemo.a === a && connMemo.b === b) return connMemo.list;
      const by = new Map();
      [[a, 'Mack'], [b, 'Shruti']].forEach(([list, who]) => list.forEach((r) => {
        if (r.zoho_id || r.insider) return;
        const k = slugOf(r.url) || norm(r.name) + '|' + co(r.company);
        const had = by.get(k);
        if (had) { had.conn.push({ who, r }); return; }
        by.set(k, { id: `${who === 'Mack' ? 'm' : 's'}:${r.k}`, kind: 'connection', name: one(r.name), title: one(r.position), company: one(r.company), companyId: '', camps: [], priority: '', owner: '', rel: '', pids: [], conn: [{ who, r }] });
      }));
      connMemo = { a, b, list: [...by.values()] };
      return connMemo.list;
    };

    const parsedNotes = () => {
      const E = N(); if (!E) return [];
      const out = [];
      for (const r of rows('contact_notes')) { try { if (E.isBotNote(r)) { const n = E.parseNote(r); if (n && (n.on || n.filed)) out.push(n); } } catch (err) { /* one bad note never stops the rest */ } }
      return out;
    };

    /* ---------- the bot's history ---------- */
    const senderOf = (it) => it.from || ((it.p || []).find((x) => x[1] === 'sender') || [])[0] || null;
    const pidsOf = (it) => [...new Set((it.p || []).map((x) => (Array.isArray(x) ? x[0] : x)))];
    const isGroup = (it) => /@g\.us/.test(str(it.chat) + str(it.ck));
    const chatName = (s, it) => {
      if (it.src === 'telegram') return line(it.chat, 60);
      if (it.src !== 'whatsapp') return '';
      const n = s.feed.chat_names[it.ck] || s.feed.chat_names[it.chat] || '';
      return isGroup(it) ? line(n, 60) || 'a group' : '';
    };
    const isNotice = (s, it) => {
      if (it.src !== 'm365_mail') return false;
      const text = str(it.text).trim(); const title = str(it.title);
      if (it.auto) return true;
      if (text && ANSWER.test(title)) return !text.replace(JOIN_BLOCK, '').trim();
      return AUTO_TITLE.test(title) || AUTO_TEXT.test(text) || Boolean(text && !text.replace(JOIN_BLOCK, '').trim()) || s.titles.has(mailTitle(title));
    };
    const bodyOf = (it) => str(it.text) || (Array.isArray(it.img) ? it.img.map((i) => str(i && i.text)).filter(Boolean).map((t) => 'Image: ' + t).join('\n') : '');
    const sourceIs = (e, src) => ({ email: e.ch === 'Email', whatsapp: e.ch === 'WhatsApp', linkedin: e.ch === 'LinkedIn', telegram: e.ch === 'Telegram', call: e.side === 'call', note: e.id.startsWith('n:') }[src] || false);
    const nameOf = (s, pid) => (s.reg.ours.has(pid) ? s.reg.ours.get(pid) : (s.reg.ofPid.get(pid) || {}).name || '');
    const itemsByPerson = (s) => {
      const by = new Map();
      for (const it of s.feed.items) {
        if (it.src === 'zoho_activity') continue;
        const seen = new Set();
        for (const pid of [...pidsOf(it), it.from].filter(Boolean)) { const p = s.reg.ofPid.get(pid); if (p && !seen.has(p.id)) { seen.add(p.id); if (!by.has(p.id)) by.set(p.id, []); by.get(p.id).push(it); } }
      }
      return by;
    };
    /* Fireflies' own summary of a call and the bot's record of it (which holds the transcript) are one call. */
    const callIndex = (s) => {
      const ffs = new Map();
      for (const r of rows('ff_summaries')) { const k = str(r.ff); if (!ffs.has(k)) ffs.set(k, { ff: k, t: time(r.at), title: str(r.title), mins: r.mins, summary: str(r.summary), actions: str(r.actions), zids: [] }); ffs.get(k).zids.push(str(r.zid)); }
      const free = [...ffs.values()].filter((x) => Number.isFinite(x.t));
      const ofItem = new Map();
      for (const it of s.feed.items) {
        if (it.src !== 'fireflies') continue;
        const t = time(it.at);
        const near = free.filter((x) => Math.abs(x.t - t) <= SET.merge * 2 && !x.item);
        const x = near.find((q) => words(q.title) === words(it.title)) || near.find((q) => Math.abs(q.t - t) <= 3 * 6e4) || null;
        if (x) { x.item = it; ofItem.set(it.id, x); }
      }
      const of = new Map(); free.forEach((x) => x.zids.forEach((z) => { if (!of.has(z)) of.set(z, []); of.get(z).push(x); }));
      return { list: free, ofItem, of };
    };
    /* Who from outside is on each calendar entry. The calendars also hold private events, so an entry keeps its title only
       when a Zoho Contact is on it. */
    const calendarByPerson = (s) => {
      const by = new Map();
      for (const m of s.feed.meetings) {
        const guests = [...new Set((m.p || []).map((x) => s.reg.ofPid.get(Array.isArray(x) ? x[0] : x)).filter(Boolean))];
        if (!guests.length || guests.length > SET.guests) continue;
        const off = m.cancelled === true || m.cancelled === 'true' || CANCELED.test(str(m.title));
        const e = { t: time(m.at), off, title: guests.some((g) => g.kind === 'contact') ? str(m.title).replace(CANCELED, '') : '' };
        for (const g of guests) { if (!by.has(g.id)) by.set(g.id, []); by.get(g.id).push(e); }
      }
      return by;
    };

    /* One entry per message, call, note or meeting with a person, newest first, each said once: an email sits in every
       mailbox it reached, a message can be in the bot's history and in a note, a call in two lists. */
    const entryOf = (s, it, person) => {
      const t = time(it.at);
      if (it.src === 'fireflies') {
        const ff = s.calls.ofItem.get(it.id);
        const text = [ff && ff.summary && 'Summary: ' + ff.summary, ff && ff.actions && 'Action items: ' + ff.actions, it.sum && (ff && ff.summary ? 'Our bot’s summary: ' : 'Summary: ') + it.sum, Array.isArray(it.dec) && it.dec.length && 'Decided: ' + it.dec.map((d) => str(d && d.text ? d.text : d)).join('; ')].filter(Boolean).join('\n');
        return { id: 'f:' + it.id, t, exact: true, ch: 'Call', side: 'call', title: line(it.title, 120), text: text || cut(it.text, 1500), whole: str(it.text), more: str(it.text).length, with: pidsOf(it).map((p) => nameOf(s, p)).filter(Boolean) };
      }
      const from = senderOf(it); const text = bodyOf(it);
      const p = from ? s.reg.ofPid.get(from) : null;
      const us = Boolean(from && s.reg.ours.has(from));
      return { id: 'f:' + it.id, t, exact: true, ch: CH[it.src] || it.src, notice: isNotice(s, it), side: us ? 'us' : p && (!person || p === person) ? 'them' : 'other', by: nameOf(s, from), title: it.src === 'm365_mail' ? line(it.title, 120) : '', text, chat: chatName(s, it),
        to: pidsOf(it).filter((x) => x !== from).map((x) => nameOf(s, x)).filter(Boolean) };
    };
    const noteEntries = (n) => {
      const t0 = time(n.on || dayOf(n.filed));
      if (n.exact && n.messages && n.messages.length) return n.messages.map((m, i) => ({ id: 'n:' + n.id, t: time(m.on || n.on) + i, exact: false, ch: n.app || 'Chat', side: m.ours ? 'us' : m.unknown ? 'other' : 'them', by: m.unknown ? 'sender not shown' : one(m.sender), text: str(m.text), note: true, next: i === n.messages.length - 1 ? n.next : '' }));
      return [{ id: 'n:' + n.id, t: t0, exact: false, ch: 'Note', side: 'note', text: str(n.story || n.text), next: n.next }];
    };
    function timeline(s, p) {
      const out = []; const seen = new Set();
      const key = (e) => (e.text ? words(str(e.text).slice(0, 400)).slice(0, 70) : '');
      /* `how`: 'new' is kept as it comes, 'mail' is dropped when the same words went out that day (one copy a mailbox),
         'again' when another source already gave the same words */
      const put = (e, how) => {
        const k = key(e); const d = `${k}|${dayOf(e.t)}`;
        if (k && ((how !== 'new' && seen.has(d)) || (how === 'again' && k.length > 5 && seen.has(k)))) return;
        if (k) { seen.add(k); seen.add(d); }
        out.push(e);
      };
      for (const it of s.byPerson.get(p.id) || []) { const e = entryOf(s, it, p); if (e.text || e.title) put(e, it.src === 'm365_mail' ? 'mail' : 'new'); }
      const mine = p.kind === 'contact' ? s.notes.filter((n) => n.contactId === p.id) : [];
      mine.forEach((n) => { noteEntries(n).forEach((e) => { const k = key(e); if (e.next && k && seen.has(k)) { out.push({ ...e, side: 'note', ch: 'Note', text: '', by: '' }); return; } put(e, 'again'); }); });
      for (const x of s.calls.of.get(p.id) || []) if (!x.item) out.push({ id: 'c:' + x.ff, t: x.t, exact: true, ch: 'Call', side: 'call', title: line(x.title, 120), text: [x.summary && 'Summary: ' + x.summary, x.actions && 'Action items: ' + x.actions].filter(Boolean).join('\n'), more: 0, with: [] });
      for (const w of rows('wa_threads')) { if (str(w.zid) !== p.id || w.internal) continue; (w.msgs || []).forEach((m) => { if (m.t) put({ id: 'w:' + w.thread, t: time(m.at), exact: Boolean(m.exact), ch: 'WhatsApp', side: m.side === 'ours' ? 'us' : m.side === 'theirs' ? 'them' : 'other', by: one(m.by), text: str(m.t), chat: w.group ? line(w.chat, 60) : '' }, 'again'); }); }
      if (p.li) ((s.li || {})[p.li.key] || []).forEach((m) => put({ id: 'l:' + p.li.key, t: time(m.at), exact: true, ch: 'LinkedIn', side: m.dir === 'in' ? 'them' : 'us', by: m.dir === 'in' ? p.name : m.account ? m.account[0].toUpperCase() + m.account.slice(1) : 'our side', title: line(m.subject, 100), text: str(m.text) }, 'again'));
      if (p.kind === 'contact') for (const m of view('sent', p.id) || []) if (!out.some((e) => e.side === 'us' && dayOf(e.t) === dayOf(m.t))) out.push({ id: '', t: m.t, exact: false, ch: str(m.channel) || 'Message', side: 'us', by: first(m.by), text: '(a teammate marked this message as sent on the dashboard; the words are not on record)' });
      const callDays = new Set(out.filter((e) => e.side === 'call').map((e) => dayOf(e.t)));
      for (const m of meetingsOf(s, p)) if (m.t <= now() && m.state.startsWith('held') && !callDays.has(m.day)) out.push({ id: '', t: m.t, exact: true, ch: 'Meeting', side: 'call', title: m.title, text: 'Held; no recording is on record.', more: 0, with: [] });
      return out.filter((e) => Number.isFinite(e.t)).sort((a, b) => b.t - a.t);
    }
    const whoWords = (p, e, by = nameSaid(e.by)) => (e.side === 'us' ? `from our side${by && !/^our side$/i.test(by) ? ` (${by})` : ''}` : e.side === 'them' ? `from ${p ? 'them' : by || 'them'}` : e.side === 'note' ? 'written up by our bot' : e.side === 'call' ? (e.with && e.with.length ? `with ${e.with.slice(0, 6).join(', ')}` : '') : `from ${by || 'someone else'}`);
    const entryLine = (p, e, n, own) => {
      const text = tidy(e.text) || (e.ch === 'Email' && !e.notice ? '(no words kept: an attachment, an image or an answer to an invite)' : ''); const short = cut(text, e.notice ? 160 : n);
      const more = own ? (e.more > 0 ? ` (part of a transcript of ${intF(e.more)} characters)` : text.length > n ? ` (cut here, ${intF(text.length)} characters in full)` : '') : e.more > 0 ? ` (whole transcript, ${intF(e.more)} characters: read_item ${e.id})` : text.length > n && e.id ? ` (${intF(text.length)} characters in full: read_item ${e.id})` : '';
      return `[${e.exact ? stamp(e.t) : dayOf(e.t)}] ${e.ch}${e.notice ? ' (a booking or calendar notice, sent automatically)' : ''}${e.chat ? ` in “${e.chat}”` : ''}${whoWords(p, e) ? ', ' + whoWords(p, e) : ''}${e.title ? ` | ${e.title}` : ''}${short ? ': ' + short : ''}${e.notice ? '' : more}${e.next ? ` Next step noted then: ${line(e.next, 400)}` : ''}`;
    };

    /* ---------- meetings with one person ----------
       Held is the dashboard's own rule: a live entry on a team calendar whose time has passed, a recording, or a meeting
       marked Completed in Zoho, unless the team or a note says it did not take place (marks.js). */
    function meetingsOf(s, p) {
      const raw = []; const put = (x) => { if (Number.isFinite(x.t)) raw.push(x); };
      for (const m of s.cal.get(p.id) || []) put({ t: m.t, src: 'team calendar', title: m.title, off: m.off, cal: !m.off });
      if (p.kind === 'contact') {
        for (const m of s.zmeet.get(p.id) || []) put({ t: time(m.Start_DateTime), src: 'Zoho', title: str(m.Event_Title), done: m.Meeting_Status === 'Completed', zoho: true, mode: m.Meet_Mode });
        for (const m of s.bcal.get(p.id) || []) { const off = m.cancelled === true || m.cancelled === 'true'; put({ t: time(m.at || ''), src: 'team calendar', title: '', off, cal: !off, mode: m.mode }); }
      }
      for (const it of s.byPerson.get(p.id) || []) if (it.src === 'fireflies') put({ t: time(it.at), src: 'recording', title: str(it.title), rec: true });
      for (const x of s.calls.of.get(p.id) || []) if (!x.item) put({ t: x.t, src: 'recording', title: x.title, rec: true });
      const out = [];
      for (const m of raw.sort((a, b) => a.t - b.t)) {
        let q = out.find((x) => Math.abs(x.t - m.t) <= SET.merge);
        if (!q) { q = { t: m.t, day: dayOf(m.t), src: [], title: '', off: false, cal: false, rec: false, done: false, zoho: false, mode: '' }; out.push(q); }
        if (!q.src.includes(m.src)) q.src.push(m.src);
        if (m.title && !q.title) q.title = line(m.title, 100);
        if (m.mode && !q.mode) q.mode = m.mode;
        ['off', 'cal', 'rec', 'done', 'zoho'].forEach((k) => { q[k] = q[k] || Boolean(m[k]); });
      }
      for (const m of out) {
        const past = m.t <= now();
        const gone = past && p.kind === 'contact' ? view('isVoid', p.id, m.day, { zoho: m.done, fireflies: m.rec }) : null;
        m.state = !past ? (m.cal || (m.zoho && !m.off) ? 'booked' : 'called off')
          : gone ? 'did not take place' : m.rec ? 'held, recorded' : m.done || m.cal ? 'held' : m.off ? 'called off' : 'in Zoho only: no calendar entry or recording confirms it';
      }
      return out.reverse();
    }

    /* ---------- when each side last wrote, for everyone ---------- */
    function touches(s) {
      const by = new Map();
      const of = (id) => { let x = by.get(id); if (!x) { x = { in: null, out: null, met: 0, n: 0, next: 0 }; by.set(id, x); } return x; };
      const t1 = now();
      const put = (id, k, t, ch, who) => { if (!id || !Number.isFinite(t) || t > t1 + DAY) return; const x = of(id); if (!x[k] || t > x[k].t) x[k] = { t, ch, by: nameSaid(who) }; };
      const days = new Map(); /* every day we seem to have met them; the newest that took place stands */
      const met = (id, t, src) => { if (!id || !Number.isFinite(t)) return; const x = of(id); if (t > t1) { if (!x.next || t < x.next) x.next = t; return; } if (!days.has(id)) days.set(id, []); days.get(id).push([t, src || {}]); };
      for (const it of s.feed.items) {
        if (it.src === 'fireflies') { const g = [...new Set(pidsOf(it).map((p) => s.reg.ofPid.get(p)).filter(Boolean))]; if (g.length <= SET.guests) g.forEach((p) => met(p.id, time(it.at), { fireflies: true })); continue; }
        if (!CH[it.src] || it.src === 'telegram' || isGroup(it) || !bodyOf(it).trim() || isNotice(s, it)) continue;
        const from = senderOf(it); if (!from) continue;
        const out = [...new Set(pidsOf(it).concat(from).map((p) => s.reg.ofPid.get(p)).filter(Boolean))];
        if (!out.length || out.length > SET.direct) continue;
        if (s.reg.ours.has(from)) out.forEach((p) => put(p.id, 'out', time(it.at), CH[it.src], s.reg.ours.get(from)));
        else { const p = s.reg.ofPid.get(from); if (p) put(p.id, 'in', time(it.at), CH[it.src]); }
      }
      for (const [id, list] of s.cal) list.forEach((m) => { if (!m.off) met(id, m.t); });
      for (const r of rows('touch_all')) { const id = r.zid ? str(r.zid) : 'p:' + r.pid; if (r.in) put(id, 'in', time(r.in.at), r.in.ch); if (r.out) put(id, 'out', time(r.out.at), r.out.ch, r.out.by); met(id, time(r.next)); met(id, time(r.held)); met(id, time(r.call), { fireflies: true }); }
      for (const n of s.notes) { if (!n.contactId) continue; if (n.exact && n.messages) n.messages.forEach((m) => { if (!m.unknown) put(n.contactId, m.ours ? 'out' : 'in', time(m.on || n.on), n.app || 'Chat', m.ours ? one(m.sender) : ''); }); else if (['sent', 'first', 'followup'].includes(n.kind)) put(n.contactId, 'out', time(n.on), 'Chat'); else if (n.kind === 'theirs') put(n.contactId, 'in', time(n.on), 'Chat'); }
      for (const r of rows('b2b_mail_people')) { put(str(r.id), 'in', time(r.last_in), 'Email'); put(str(r.id), 'out', time(r.last_out), 'Email', r.last_out_by ? r.last_out_by + '@' : ''); }
      for (const r of rows('mail_days')) put(str(r.zid), 'out', time(r.day), 'Email', r.by);
      for (const r of rows('li_dm')) { put(str(r.contact_id), 'in', time(r.last_in), 'LinkedIn'); put(str(r.contact_id), 'out', time(r.last_out), 'LinkedIn', 'Mack'); }
      const bySlug = new Map(); for (const p of s.reg.list) if (p.z && p.z.li_slug) bySlug.set(p.z.li_slug, p.id);
      for (const r of rows('li_twoway')) { const id = r.slug && bySlug.get(str(r.slug).toLowerCase()); if (id) { put(id, 'in', time(r.last_in), 'LinkedIn'); put(id, 'out', time(r.last_out), 'LinkedIn', str(r.who)); } }
      for (const r of rows('wa_threads')) { if (r.internal || !r.one || r.group) continue; put(str(r.zid), 'in', time(r.last_theirs), 'WhatsApp'); put(str(r.zid), 'out', time(r.last_ours), 'WhatsApp', r.last_ours_by); }
      for (const p of s.reg.list) if (p.li) { put(p.id, 'in', time(p.li.last_in), 'LinkedIn'); put(p.id, 'out', time(p.li.last_out), 'LinkedIn'); }
      for (const m of view('allSent') || []) put(str(m.zid), 'out', m.t, m.channel, first(m.by));
      for (const r of rows('meetings')) { const t = time(r.Start_DateTime); const done = r.Meeting_Status === 'Completed'; if (r.Who_Id_id && (done || t > t1)) met(str(r.Who_Id_id), t, { zoho: done }); }
      for (const [id, list] of days) {
        const x = of(id); const own = /^\d+$/.test(id);
        const hit = list.sort((a, b) => b[0] - a[0]).find(([t, src]) => !(own && view('isVoid', id, dayOf(t), { zoho: Boolean(src.zoho), fireflies: Boolean(src.fireflies) })));
        x.met = hit ? hit[0] : 0;
      }
      /* the dashboard's own count of meetings held stands: for everyone in Zoho when its shared list is loaded, else for
         B2B partners */
      const shared = rows('met_days');
      if (shared.length) for (const [id, x] of by) if (/^\d+$/.test(id)) { x.n = 0; x.counted = true; x.met = 0; }
      for (const r of shared.length ? shared : rows('mtg_people')) { const x = of(str(r.id)); x.n = Number(r.n || 0); x.counted = true; x.met = r.last ? time(r.last) : 0; if (r.next) x.next = time(r.next); }
      return by;
    }
    const lastOf = (s, p) => { const x = s.touch.get(p.id); return x ? Math.max(x.in ? x.in.t : 0, x.out ? x.out.t : 0, x.met || 0) : 0; };

    /* ---------- finding people ---------- */
    const campWords = (p) => p.camps.map((c) => CAMP[c] || c).join(' and ');
    const kindWords = (p) => (p.kind === 'contact' ? '' : p.kind === 'connection' ? `not in Zoho; LinkedIn connection of ${p.conn.map((c) => c.who + (c.r.connected ? ' since ' + dayOf(c.r.connected) : '')).join(' and ')}` : p.lead ? 'not a Zoho Contact (there is a Lead)' : 'not in Zoho');
    const personLine = (s, p) => {
      const x = s.touch.get(p.id) || {};
      const side = (v) => `${dayOf(v.t)} (${v.ch}${v.by ? ', ' + v.by : ''})`;
      return '- ' + [`${p.name} [${p.id}]`, p.title || 'no title', p.company || 'no company', kindWords(p), campWords(p), p.kind === 'contact' ? (p.priority ? 'P' + p.priority : 'no Priority') : '', p.kind === 'contact' ? 'owner ' + (p.owner || 'nobody') : '', p.rel, p.dnc ? 'DO NOT CONTACT' : '', p.staff ? 'one of our own team' : '',
        p.kind === 'connection' ? [p.conn[0].r.fit && 'graded ' + p.conn[0].r.fit, kind(p.conn[0].r.type)].filter(Boolean).join(', ') : [x.met ? `last met ${dayOf(x.met)}${x.counted ? ` (${plural(x.n, 'meeting')} held)` : ''}` : 'never met', x.next ? 'next meeting ' + dayOf(x.next) : '', x.in ? 'they last wrote ' + side(x.in) : 'nothing from them on record', x.out ? 'we last wrote ' + side(x.out) : 'nothing from us on record'].filter(Boolean).join('; ')].filter(Boolean).join(' | ');
    };
    /* A person by id, or by name as someone would write it. `Pat Lee (Northwind)` settles two people of one name. */
    function resolve(s, text) {
      const raw = one(text).replace(/^\[|\]$/g, '');
      const id = s.reg.byId.get(raw) || (/^[ms]:/.test(raw) ? connections().find((c) => c.id === raw) : null);
      if (id) return { p: id };
      const m = /^(.+?)\s*(?:\(([^)]+)\)|,\s*(.+)|\s+(?:at|from|of)\s+(.+))$/.exec(raw);
      const name = m ? m[1] : raw; const hint = m ? co(m[2] || m[3] || m[4]) : '';
      const by = (list) => { const atCo = hint ? list.filter((p) => co(p.company).includes(hint) || hint.includes(co(p.company) || '\u0000') || words(p.title).includes(hint)) : []; return atCo.length ? atCo : list; };
      const w = norm(name).split(' ').filter(Boolean);
      if (!w.length) return { many: [] };
      const tries = [
        () => s.reg.byName.get(w.join(' ')) || [],
        () => s.reg.list.filter((p) => { const h = ' ' + norm(p.name); return w.every((x) => h.includes(' ' + x)); }),
        () => connections().filter((p) => { const h = ' ' + norm(p.name); return w.every((x) => h.includes(' ' + x)); }),
      ];
      for (const t of tries) {
        const list = by(t()).slice().sort((a, b) => (a.kind === 'contact' ? 0 : 1) - (b.kind === 'contact' ? 0 : 1) || prRank(a.priority) - prRank(b.priority) || lastOf(s, b) - lastOf(s, a));
        const own = list.filter((p) => p.kind === 'contact');
        if (list.length && (list.length === 1 || own.length === 1)) return { p: own[0] || list[0], also: list.filter((p) => p !== (own[0] || list[0])) };
        if (list.length) return { many: list };
      }
      const near = s.reg.list.filter((p) => { const h = norm(p.name).split(' '); return w.length > 1 ? h.includes(w[w.length - 1]) || (h[0] === w[0] && w[0].length > 3) : false; });
      return { none: true, near: near.slice().sort((a, b) => lastOf(s, b) - lastOf(s, a)).slice(0, 8) };
    }
    /* What an answer has to admit: a login limited to part of the data never holds the conversations, and nothing may read
       as "not on record" there; for everyone else, a history that failed to load is said. */
    const limited = () => env.full === false || Boolean(env.isFull && !env.isFull());
    const LIMITED = 'This login opens only part of the dashboard’s data, without the contact list’s conversations, calls and calendars, so this covers only that part.';
    const partial = (s) => (limited() ? LIMITED : s.noFeed ? 'The bot’s full history could not be loaded just now, so emails, chats, calendars and calls are missing from this.' : '');
    const unresolved = (s, r, text) => (r.many && r.many.length
      ? { text: fit(`${plural(r.many.length, 'person', 'people')} on record could be “${one(text)}”. Ask again with the id in brackets.`, r.many.slice(0, 25).map((p) => personLine(s, p))) }
      : limited() ? { text: `Nobody called “${one(text)}” is in the part of the data this login opens. ${LIMITED}`, empty: true }
      : { text: `Nobody called “${one(text)}” is on record: not in the CRM, not in our conversations or calendars, not among Mack’s or Shruti’s LinkedIn connections.${s.noFeed ? ' ' + partial(s) : ''}${r.near && r.near.length ? '\nClose by name:\n' + r.near.map((p) => personLine(s, p)).join('\n') : ''}`, empty: true });

    const tools = {
      async find_people(q) {
        const s = await state();
        const w = words(q.words).split(' ').filter(Boolean);
        const owner = one(q.owner).toLowerCase(); const role = one(q.role).toLowerCase(); const pr = [].concat(q.priority || []).map(str);
        const t0 = now(); const quiet = Number(q.quiet_days) || 0;
        const pool = q.linkedin_connections ? s.reg.list.concat(connections()) : s.reg.list;
        let never = 0; let booked = 0;
        const list = pool.filter((p) => {
          if (p.staff && !w.length) return false;
          if (q.campaign && (q.campaign === 'none' ? p.kind !== 'contact' || p.camps.length : !p.camps.includes(CAMP_KEY[q.campaign]))) return false;
          if (pr.length && !pr.includes(p.priority)) return false;
          if (owner && (/^(nobody|none|no one|unassigned)$/.test(owner) ? p.kind !== 'contact' || p.owner : p.owner.toLowerCase() !== first(owner))) return false;
          if (role && !p.rel.toLowerCase().includes(role.replace(/s$/, ''))) return false;
          if (w.length) { const h = ' ' + words([p.name, p.company, p.title, p.rel].join(' ')); if (!w.every((x) => h.includes(' ' + x))) return false; }
          if (q.met || quiet) { const x = s.touch.get(p.id) || {}; if (q.met === 'met' && !x.met) return false; if (q.met === 'never_met' && x.met) return false; if (quiet) { const l = lastOf(s, p); if (!l) { never += 1; return false; } if ((t0 - l) / DAY < quiet) return false; if (x.next) { booked += 1; return false; } } }
          return true;
        });
        const nameHit = (p) => { const n = norm(p.name); const k = w.join(' '); return n === k ? 0 : n.startsWith(k) ? 1 : w.every((x) => (' ' + n).includes(' ' + x)) ? 2 : 3; };
        const byPr = (a, b) => prRank(a.priority) - prRank(b.priority) || (a.kind === 'contact' ? 0 : 1) - (b.kind === 'contact' ? 0 : 1) || lastOf(s, b) - lastOf(s, a);
        const sort = q.sort || (quiet ? 'quiet' : 'priority');
        list.sort((a, b) => (w.length ? nameHit(a) - nameHit(b) : 0) || (sort === 'recent' ? lastOf(s, b) - lastOf(s, a) : sort === 'quiet' ? (lastOf(s, a) || Infinity) - (lastOf(s, b) || Infinity) : byPr(a, b)) || a.name.localeCompare(b.name));
        const n = Math.min(80, Math.max(1, Number(q.limit) || 25));
        const what = [q.words && quoted(q.words), q.campaign && q.campaign.replace(/_/g, ' '), pr.length && 'Priority ' + pr.join('/'), q.owner && 'owner ' + one(q.owner), q.role, q.met === 'never_met' ? 'never met' : q.met, quiet && `quiet ${quiet}+ days`].filter(Boolean).join(', ') || 'everyone';
        if (!list.length) return { text: `Nobody fits (${what}).${q.linkedin_connections ? '' : ' Mack’s and Shruti’s LinkedIn connections outside the CRM were not searched; set linkedin_connections to look there.'}${never || booked ? ` Set aside: ${intF(never)} never in contact on any channel on record, ${intF(booked)} quiet with a meeting booked.` : ''} ${partial(s)}`.trim(), what: `People: ${what} (none)`, empty: true };
        const owners = new Map(); list.forEach((p) => { if (p.kind === 'contact') owners.set(p.owner || 'nobody', (owners.get(p.owner || 'nobody') || 0) + 1); });
        const apart = quiet ? [never && `${intF(never)} more were never in contact with us on any channel on record`, booked && `${intF(booked)} quiet ones have a meeting booked`].filter(Boolean).join(', and ') : '';
        const head = [`${plural(list.length, 'person fits', 'people fit')} (${what})${list.length > n ? `; the first ${n} are below, ${w.length ? 'best name match first' : sort === 'recent' ? 'most recent contact first' : sort === 'quiet' ? 'longest quiet first' : 'by Priority, then most recent contact'}` : ''}.`, owners.size > 1 ? `CRM owners: ${[...owners].sort((a, b) => b[1] - a[1]).map(([o, c]) => `${o} ${intF(c)}`).join(', ')}.` : '', apart ? `Not listed: ${apart}.` : '', partial(s)].filter(Boolean).join(' ');
        return { text: fit(head, list.slice(0, n).map((p) => personLine(s, p)), 'Raise the limit or add a filter.'), what: `People: ${what} (${intF(list.length)})` };
      },

      async get_person(q) {
        const s = await state();
        const r = resolve(s, q.person);
        if (!r.p) return { ...unresolved(s, r, q.person), what: `Looked for ${one(q.person)}` };
        const also = (r.also || []).slice(0, 5);
        const note = also.length ? `Someone else of that name is also on record; ask by id if this is not who you mean:\n${also.map((p) => personLine(s, p)).join('\n')}\n\n` : '';
        const rec = recordOf(s, r.p, SET.result - note.length);
        return { text: note + rec.text, what: `${r.p.name}: ${rec.count}` };
      },

      async get_company(q) {
        const s = await state();
        const want = one(q.company); const k = co(want);
        const all = rows('qa_account_rows');
        let hit = all.filter((a) => str(a.id) === want);
        if (!hit.length && k) hit = all.filter((a) => co(a.name) === k);
        if (!hit.length && k) { const w = k.split(' '); hit = all.filter((a) => { const h = ' ' + co(a.name); return w.every((x) => h.includes(' ' + x)); }); }
        const outside = s.reg.list.filter((p) => p.kind !== 'contact' && k && co(p.company) && (co(p.company) === k || (' ' + co(p.company) + ' ').includes(' ' + k + ' ')));
        if (!hit.length && !outside.length) return { text: `No company called “${want}” is on record. ${partial(s)}`.trim(), what: `Looked for ${want}`, empty: true };
        if (hit.length > 1) return { text: fit(`${intF(hit.length)} companies on record could be “${want}”. Ask again with the id in brackets.`, hit.slice().sort((a, b) => Number(b.contacts || 0) - Number(a.contacts || 0)).slice(0, 30).map((a) => `- ${one(a.name)} [${a.id}] | ${a.industry || 'no industry'} | ${plural(Number(a.contacts || 0), 'contact')} | ${plural(Number(a.deals || 0), 'deal')}`)), what: `Companies like ${want}` };
        const a = hit[0] || null;
        const id = a ? str(a.id) : ''; const name = a ? one(a.name) : want;
        const ppl = s.reg.list.filter((p) => p.kind === 'contact' && id && p.companyId === id);
        const out = [`COMPANY: ${name}${a ? ` [${id}]` : ' (not an Account in Zoho)'}`];
        if (a) out.push(['Industry: ' + (one(a.industry) || 'not in Zoho'), a.employees && 'Employees: ' + a.employees, a.website && 'Website: ' + tidy(a.website), (a.camps || []).length && 'Campaign: ' + a.camps.map((c) => CAMP[c] || c).join(', '), a.priority && 'Priority: ' + a.priority, a.own ? 'This is one of our own companies' : ''].filter(Boolean).join(' | '));
        out.push(...doesLines(id, name));
        const zids = new Set(ppl.map((p) => p.id));
        const mine = (d) => (id && str(d.account_id) === id) || zids.has(str(d.contact_id));
        const deals = rows('deals_tagged').filter(mine);
        if (deals.length) out.push('Deals:', ...deals.slice(0, 20).map(dealLine));
        const ref = rows('rb_rows').filter((d) => (id && str(d.by_account_id) === id) || zids.has(str(d.by_id)));
        if (ref.length) out.push('Client deals they referred to us:', ...ref.slice(0, 15).map(refLine));
        const docs = docLines((d) => (id && str(d.zohosign__Account_id) === id) || zids.has(str(d.zohosign__Contact_id)));
        if (docs.length) out.push('Zoho Sign documents:', ...docs.slice(0, 12));
        const people = ppl.concat(outside).sort((x, y) => prRank(x.priority) - prRank(y.priority) || lastOf(s, y) - lastOf(s, x));
        out.push(`People (${intF(people.length)}):`, ...people.slice(0, 40).map((p) => personLine(s, p)));
        const mts = people.slice(0, 25).flatMap((p) => meetingsOf(s, p).map((m) => ({ ...m, p }))).sort((x, y) => y.t - x.t);
        if (mts.length) out.push('Meetings, newest first:', ...mts.slice(0, 12).map((m) => `- ${stamp(m.t)} | ${m.p.name}${m.title ? ` | ${m.title}` : ''} | ${m.state}`));
        const talk = people.slice(0, 25).flatMap((p) => timeline(s, p).slice(0, 12).map((e) => ({ e, p }))).sort((x, y) => y.e.t - x.e.t);
        if (talk.length) out.push('Latest conversations with them, newest first (get_person has each person’s whole record):');
        const note = partial(s); if (note) out.splice(1, 0, note);
        return { text: fit(out.join('\n'), talk.slice(0, 25).map(({ e, p }) => entryLine(null, { ...e, by: e.side === 'them' ? p.name : e.by }, 600)), 'Ask for one person instead.'), what: `${name}: ${plural(people.length, 'person', 'people')}` };
      },

      async search_history(q) {
        const s = await state();
        const alts = termsOf(q.words); const n = Math.min(40, Math.max(1, Number(q.limit) || 15));
        const from = isDay(q.from) ? q.from : ''; const to = isDay(q.to) ? q.to : '';
        let who = null;
        if (one(q.person)) { const r = resolve(s, q.person); if (!r.p) return { ...unresolved(s, r, q.person), what: `Looked for ${one(q.person)}` }; who = r.p; }
        if (!alts.length && !who && !q.source && !from && !to) return { text: 'Give words to look for, a person, a source or days.', error: true, what: 'A search with nothing to look for' };
        /* a day either side first, by the clock alone; the Central-time day settles what is left */
        const t0 = from ? Date.parse(from + 'T00:00:00Z') - DAY : -Infinity; const t1 = to ? Date.parse(to + 'T00:00:00Z') + 2 * DAY : Infinity;
        const inDays = (t) => { if (!Number.isFinite(t) || t < t0 || t > t1) return false; if (!from && !to) return true; const d = dayOf(t); return (!from || d >= from) && (!to || d <= to); };
        const has = (alt, parts) => alt.every((x) => parts.some((p) => x.re.test(p)));
        const sideOk = (side) => !q.from_side || side === q.from_side;
        const src = q.source && q.source !== 'note' ? SOURCE[q.source] : null;
        /* everything the filters allow, as its words in parts and a way to make the entry it is shown as */
        const each = async (visit) => {
          if (who) { for (const e of timeline(s, who)) if (inDays(e.t) && sideOk(e.side) && (!q.source || sourceIs(e, q.source))) visit([e.title, e.text, e.whole, e.next].filter(Boolean), () => e); return; }
          if (q.source !== 'note') {
            for (let i = 0; i < s.feed.items.length; i += 1) {
              if (i && i % 8000 === 0) await env.pause();
              const it = s.feed.items[i];
              if (it.src === 'zoho_activity' || (src && it.src !== src) || !inDays(time(it.at))) continue;
              const ff = it.src === 'fireflies' ? s.calls.ofItem.get(it.id) : null;
              const parts = [str(it.title), bodyOf(it), str(it.sum), ff ? ff.summary : '', ff ? ff.actions : ''].filter(Boolean);
              if (parts.length) visit(parts, () => entryOf(s, it, null));
            }
            if (!src || src === 'fireflies') for (const x of s.calls.list) if (!x.item && inDays(x.t)) visit([x.title, x.summary, x.actions].filter(Boolean), () => ({ id: 'c:' + x.ff, t: x.t, exact: true, ch: 'Call', side: 'call', title: line(x.title, 120), text: x.summary, with: x.zids.map((z) => (s.reg.byId.get(z) || {}).name).filter(Boolean) }));
            if (!src || src === 'linkedin') for (const p of s.reg.list) if (p.li) for (const m of (s.li || {})[p.li.key] || []) if (inDays(time(m.at))) visit([str(m.text)], () => ({ id: 'l:' + p.li.key, t: time(m.at), exact: true, ch: 'LinkedIn', side: m.dir === 'in' ? 'them' : 'us', by: m.dir === 'in' ? p.name : 'our side', to: [m.dir === 'in' ? '' : p.name].filter(Boolean), text: str(m.text) }));
          }
          if (!src || src === 'linkedin') for (const note of s.notes) {
            if (!inDays(time(note.on || dayOf(note.filed)))) continue;
            const p = s.reg.byId.get(str(note.contactId));
            for (const e of noteEntries(note)) if (!src || e.ch === 'LinkedIn') visit([e.text, e.next].filter(Boolean), () => ({ ...e, by: e.side === 'them' && p ? p.name : e.by, about: p ? p.name : one(note.person) }));
          }
          if (!q.source || q.source === 'note') for (const x of s.feed.partner_notes) if (inDays(time(x.at))) visit([str(x.text)], () => { const p = s.reg.ofPid.get(x.pid); return { id: '', t: time(x.at), exact: false, ch: 'Team’s own note', side: 'note', text: str(x.text), about: p ? p.name : '' }; });
        };
        /* one copy of an email sits in every mailbox it reached, and a message can be in the history and in a note */
        const found = []; const seen = new Set();
        await each((parts, make) => {
          const alt = alts.length ? alts.find((a) => has(a, parts)) : null;
          if (alts.length && !alt) return;
          const e = make(); if (!sideOk(e.side) || (!e.text && !e.title)) return;
          const k = `${dayOf(e.t)}|${words(str(e.text || e.title).slice(0, 400)).slice(0, 90)}`;
          if (k.length > 24 && e.side !== 'call') { if (seen.has(k)) return; seen.add(k); }
          found.push({ e, alt, parts });
        });
        found.sort((a, b) => b.e.t - a.e.t);
        const label = [q.words && quoted(q.words), who && `with ${who.name}`, q.source, q.from_side === 'us' ? 'from our side' : q.from_side === 'them' ? 'from the other side' : '', from && `from ${niceDay(from)}`, to && `to ${niceDay(to)}`].filter(Boolean).join(', ') || 'everything';
        if (!found.length) {
          /* when several words had to appear together, say how often each one does by itself */
          let each1 = '';
          if (alts.length === 1 && alts[0].length > 1) {
            const c = alts[0].map(() => 0);
            await each((parts) => { alts[0].forEach((x, i) => { if (parts.some((p) => x.re.test(p))) c[i] += 1; }); });
            each1 = alts[0].map((x, i) => `“${x.t}” alone: ${intF(c[i])}`).join('; ');
          }
          return { text: `Nothing on record matches ${label}.${each1 ? ` Taken one word at a time: ${each1}. Try fewer words, or alternatives separated by |.` : ''} ${partial(s)}`.trim(), what: `Searched ${label} (nothing)`, empty: true };
        }
        const lines = found.slice(0, n).map(({ e, alt, parts }) => {
          const said = tidy(alt ? passage(alt, (e.side === 'call' ? parts : [e.text || e.title]).join('\n'), 320) : cut(e.text, 560));
          const people = e.side === 'call' ? (e.with && e.with.length ? 'with ' + e.with.slice(0, 6).join(', ') : '') : e.side === 'note' ? (e.about ? 'about ' + e.about : '') : `${e.side === 'us' ? `our side${nameSaid(e.by) && !/^our side$/i.test(nameSaid(e.by)) ? ` (${nameSaid(e.by)})` : ''}` : nameSaid(e.by) || 'unknown sender'}${e.to && e.to.length ? ' to ' + e.to.slice(0, 4).join(', ') + (e.to.length > 4 ? ` and ${e.to.length - 4} more` : '') : e.about && e.about !== e.by ? ' to ' + e.about : ''}`;
          return `- ${e.id ? `[${e.id}] ` : ''}${e.exact ? stamp(e.t) : dayOf(e.t)} | ${e.ch}${e.ch === 'Telegram' ? ' (our team’s own chat: internal)' : e.notice ? ' (a booking or calendar notice, sent automatically)' : ''}${e.chat ? ` in “${e.chat}”` : ''}${people ? ' | ' + people : ''}${e.title ? ' | ' + e.title : ''}: ${said}${alt && e.next && has(alt, [e.next]) ? ` Next step noted: ${line(e.next, 300)}` : ''}`;
        });
        return { text: fit(`${plural(found.length, 'item matches', 'items match')} ${label}${found.length > n ? `; the newest ${n} are below` : ', newest first'}. ${partial(s)}`.trim(), lines, 'Lower the limit, or narrow by person, source or days.'), what: `Searched ${label} (${intF(found.length)})` };
      },

      async read_item(q) {
        const s = await state();
        const id = one(q.id).replace(/^\[|\]$/g, ''); const part = Math.max(1, Math.round(Number(q.part) || 1));
        const kind = id.slice(0, 2); const key = id.slice(2);
        let head = ''; let text = ''; let what = '';
        if (kind === 'f:') {
          const it = s.feed.items.find((x) => str(x.id) === key);
          if (it) {
            const e = entryOf(s, it, null);
            const names = pidsOf(it).map((p) => nameOf(s, p)).filter(Boolean);
            head = `${e.ch} of ${stamp(e.t)}${e.chat ? ` in “${e.chat}”` : ''}${e.title ? ` | ${e.title}` : ''}\n${it.src === 'fireflies' ? 'On the call: ' + (names.join(', ') || 'not recorded') : `From: ${e.side === 'us' ? 'our side, ' : ''}${e.by || 'unknown'}${e.to && e.to.length ? ` | To: ${e.to.join(', ')}` : ''}`}`;
            text = it.src === 'fireflies' ? [e.text, str(it.text) && 'Transcript:\n' + it.text].filter(Boolean).join('\n\n') : bodyOf(it);
            if (it.src === 'whatsapp' || it.src === 'telegram') {
              const chat = str(it.ck || it.chat);
              const near = s.feed.items.filter((x) => x.src === it.src && str(x.ck || x.chat) === chat && Math.abs(time(x.at) - e.t) <= 7 * DAY && bodyOf(x)).sort((a, b) => time(a.at) - time(b.at));
              const i = near.indexOf(it);
              text = near.slice(Math.max(0, i - 12), i + 13).map((x) => `${x === it ? '(this one) ' : ''}${stamp(time(x.at))} ${s.reg.ours.has(senderOf(x)) ? 'our side (' + nameOf(s, senderOf(x)) + ')' : nameOf(s, senderOf(x)) || 'someone else'}: ${bodyOf(x)}`).join('\n');
              head += '\nThe message with what was said around it in the same chat, oldest first:';
            }
            what = `${it.src === 'fireflies' ? 'The call' : e.ch === 'Email' ? 'The email' : 'The message'} of ${niceDay(dayOf(e.t))}${e.title ? `, ${e.title}` : ''}`;
          }
        } else if (kind === 'n:') {
          const n = s.notes.find((x) => str(x.id) === key);
          if (n) { const p = s.reg.byId.get(str(n.contactId)); head = `Conversation note of ${n.on || dayOf(n.filed)} on ${p ? p.name : one(n.person)}, written up by our bot${n.source ? ` from ${n.source}` : ''}`; text = n.exact && n.messages ? n.messages.map((m) => `${m.on || n.on} ${m.ours ? 'our side (' + one(m.sender) + ')' : m.unknown ? 'sender not shown' : one(m.sender)}: ${m.text}`).join('\n') + (n.next ? '\nNext step noted: ' + n.next : '') : n.text; what = `The note of ${niceDay(n.on || dayOf(n.filed))} on ${p ? p.name : one(n.person)}`; }
        } else if (kind === 'c:') {
          const x = s.calls.list.find((c) => c.ff === key);
          if (x) { head = `Call of ${stamp(x.t)} | ${line(x.title, 140)} (the transcript is not on record here)`; text = [x.summary && 'Summary: ' + x.summary, x.actions && 'Action items: ' + x.actions].filter(Boolean).join('\n\n'); what = `The call of ${niceDay(dayOf(x.t))}, ${line(x.title, 80)}`; }
        } else if (kind === 'w:') {
          const w = rows('wa_threads').find((t) => str(t.thread) === key && !t.internal);
          if (w) { head = `WhatsApp ${w.group ? 'group “' + line(w.chat, 60) + '”' : 'chat with ' + ((s.reg.byId.get(str(w.zid)) || {}).name || line(w.chat, 60))}, the last ${plural((w.msgs || []).length, 'message')} held`; text = (w.msgs || []).map((m) => `${m.exact ? stamp(time(m.at)) : dayOf(m.at)} ${m.side === 'ours' ? 'our side' + (m.by ? ` (${m.by})` : '') : one(m.by) || (m.side === 'theirs' ? 'them' : 'someone else')}: ${m.t}`).join('\n'); what = 'A WhatsApp thread'; }
        } else if (kind === 'l:') {
          const p = s.reg.list.find((x) => x.li && x.li.key === key); const ms = (s.li || {})[key] || [];
          if (p && ms.length) { head = `LinkedIn conversation with ${p.name}, newest first`; text = ms.map((m) => `${stamp(time(m.at))} ${m.dir === 'in' ? p.name : 'our side' + (m.account ? ` (${m.account[0].toUpperCase() + m.account.slice(1)})` : '')}: ${m.text}`).join('\n'); what = `The LinkedIn conversation with ${p.name}`; }
        }
        if (!head) return { text: `No item has the id “${id}”. Use an id exactly as another lookup gave it.`, error: true, what: 'An item that was not found' };
        const whole = tidy(text); const parts = Math.max(1, Math.ceil(whole.length / SET.part));
        if (part > parts) return { text: `That item has ${plural(parts, 'part')}.`, error: true, what };
        return { text: `${head}${parts > 1 ? `\nPart ${part} of ${parts}` : ''}\n\n${whole.slice((part - 1) * SET.part, part * SET.part) || '(no words on record)'}${part < parts ? `\n\n(continues: read_item ${id}, part ${part + 1})` : ''}`, what: parts > 1 ? `${what} (part ${part} of ${parts})` : what };
      },

      async list_records(q) {
        const s = await state();
        const f = LISTS[q.list];
        if (!f) return { text: `There is no list called “${one(q.list)}”.`, error: true, what: 'A list that does not exist' };
        let who = null; let comp = '';
        if (one(q.person)) { const r = resolve(s, q.person); if (!r.p) return { ...unresolved(s, r, q.person), what: `Looked for ${one(q.person)}` }; who = r.p; }
        if (one(q.company)) comp = co(q.company);
        const owner = first(q.owner).toLowerCase(); const camp = q.campaign ? CAMP_KEY[q.campaign] : '';
        /* one row's person, company and owner, against what was asked for */
        const ok = (x) => {
          const p = x.p || null;
          if (who && !(p && p.id === who.id) && !(x.ids || []).includes(who.id)) return false;
          if (comp) { const h = co(x.company || (p && p.company)); if (!h || !(` ${h} `.includes(` ${comp} `) || (` ${comp} `).includes(` ${h} `))) return false; }
          if (owner && first(x.owner != null ? x.owner : p ? p.owner : '').toLowerCase() !== owner) return false;
          if (camp && !(p && p.camps.includes(camp))) return false;
          return true;
        };
        const alts = termsOf(q.words);
        const ask = { ...q, from: isDay(q.from) ? q.from : '', to: isDay(q.to) ? q.to : '', status: one(q.status).toLowerCase(), ok, who };
        const r = f(s, ask);
        if (alts.length && r.lines) { r.lines = r.lines.filter((l) => alts.some((a) => a.every((x) => x.re.test(l)))); r.total = 0; }
        const n = Math.min(120, Math.max(1, Number(q.limit) || 40));
        const label = [q.list.replace(/_/g, ' '), one(q.words) && quoted(q.words), ask.status, q.owner && first(q.owner), who && who.name, q.company && one(q.company), q.campaign, ask.from && 'from ' + niceDay(ask.from), ask.to && 'to ' + niceDay(ask.to)].filter(Boolean).join(', ');
        if (r.missing) return { text: `${r.missing} ${partial(s)}`.trim(), what: `The list of ${label} (not here)`, empty: true };
        const note = [r.note, partial(s)].filter(Boolean).join(' ');
        if (!r.lines.length) return { text: `Nothing in that list (${label}). ${note}`.trim(), what: `The list of ${label} (nothing)`, empty: true };
        return { text: fit(`${intF(r.total || r.lines.length)} in the list of ${label}${r.lines.length > n ? `; the first ${n} are below` : ''}. ${note}`.trim(), r.lines.slice(0, n), 'Raise the limit or add a filter.'), what: `The list of ${label} (${intF(r.total || r.lines.length)})` };
      },
    };

    /* ---------- pieces of a record ---------- */
    const dealLine = (d) => `- ${line(d.deal, 90)} | ${one(d.deal_type || d.kind) || 'no Deal Type'} | stage ${d.stage_full || d.stage} | ${Number(d.amount) > 0 ? '$' + intF(d.amount) : 'no amount entered'}${d.account ? ' | ' + one(d.account) : ''}${d.contact ? ' | ' + one(d.contact) : ''} | created ${dayOf(d.created) || 'unknown'}, last changed ${dayOf(d.updated) || 'unknown'}${d.next_step ? ' | next step: ' + line(d.next_step, 200) : ''}${d.loss_reason ? ' | lost because: ' + line(d.loss_reason, 120) : ''}`;
    const refLine = (d) => `- ${line(d.deal, 90)} | client ${one(d.account) || 'not set'} | stage ${d.stage} | ${Number(d.amount) > 0 ? '$' + intF(d.amount) : 'no amount entered'} | created ${dayOf(d.created) || 'unknown'}${d.next_step ? ' | next step: ' + line(d.next_step, 160) : ''}`;
    const docLines = (is) => rows('sign_docs').filter((d) => is(d) && !/recall|draft/i.test(str(d.zohosign__Document_Status))).sort((a, b) => str(b.zohosign__Date_Sent || b.Created_Time).localeCompare(str(a.zohosign__Date_Sent || a.Created_Time)))
      .map((d) => `- ${line(str(d.Name).replace(/_/g, ' '), 120)}: ${str(d.zohosign__Document_Status) || 'no status'}${d.zohosign__Date_Completed ? ', completed ' + dayOf(d.zohosign__Date_Completed) : ''}${d.zohosign__Date_Sent ? ', sent ' + dayOf(d.zohosign__Date_Sent) : ''}${d.zohosign__Document_Deadline && !d.zohosign__Date_Completed ? ', deadline ' + dayOf(d.zohosign__Document_Deadline) : ''}`);
    /* What a company does: what we hold in the CRM, what it told us, and what public pages say, each named as such. */
    function doesLines(id, name) {
      const out = [];
      const c = id ? rows('account_caps').find((a) => str(a.id) === id) : null;
      if (c) {
        const l = (label, v, n) => (v && (!Array.isArray(v) || v.length) ? `${label}: ${line([].concat(v).join(', '), n || 700)}` : '');
        const x = [l('Partner tier', c.Partner_Tier), l('How they work with us', c.Sourcing_Model), l('Can deliver', c.Capability_Areas), l('Skills and tools', c.Skills_Tools, 1200), l('Certifications', c.Certifications), l('Rates and terms', c.Rate_Commercial_Terms), l('Availability', c.Availability), l('Coverage', c.Coverage), l('Jobs delivered with us', c.Jobs_Delivered_With_Us), l('Quality rating', c.Quality_Rating), l('Capability notes', c.Capability_Notes, 1200), l('Description', c.Description, 1200)].filter(Boolean);
        if (x.length) out.push(`From the CRM${c.Capability_Confidence ? ` (capabilities: ${one(c.Capability_Confidence)})` : ''}: ${x.join('. ')}`);
      }
      const intel = id ? rows('acct_intel').filter((r) => str(r.aid) === id) : [];
      if (intel.length) out.push('What they told us, and what we worked out:', ...intel.slice(0, 15).map((r) => `- ${r.kind === 'told' ? 'They said' : 'We worked out'} (${str(r.src)}${r.at ? ', ' + dayOf(r.at) : ''}): ${line(r.text, 400)}`));
      const web = name ? rows('res_firms').find((r) => co(r.co) === co(name)) : null;
      if (web && web.what) out.push(`From public web pages: ${line(web.what, 400)}`);
      return out;
    }

    /* Everything the systems hold about one person, before the conversations. */
    function factLines(s, p) {
      const out = []; const z = p.z || null; const t = s.touch.get(p.id) || {}; const id = p.id;
      const ix = (set, k) => rows(set).find((r) => str(r[k]) === id) || null;
      out.push(`Name: ${p.name} [${id}] | Title: ${p.title || 'not on record'} | Company: ${p.company || 'not on record'}${p.companyId ? ` [${p.companyId}]` : ''}`);
      if (z) {
        out.push(`Priority: ${p.priority || 'not set'} | CRM owner: ${one(z.assigned) || 'not assigned'} | Campaign: ${campWords(p) || 'none'} | Relationship Type: ${p.rel || 'not set'}${z.type ? ' | Contact Type: ' + one(z.type) : ''} | LinkedIn connection in Zoho: ${z.li || 'not set'}${[z.state, z.country].filter(Boolean).length ? ' | Place: ' + [z.state, z.country].filter(Boolean).join(', ') : ''} | In Zoho since ${dayOf(z.created) || 'unknown'}`);
        out.push(`On file in Zoho: email ${z.raw_email || z.email ? 'yes' : 'no'}, phone ${z.raw_phone || z.phone || z.raw_mobile ? 'yes' : 'no'}, LinkedIn profile ${z.li_slug ? 'yes' : 'no'} (addresses and numbers are not shown to you).`);
        if (p.dnc) out.push('DO NOT CONTACT: nobody should write to them.');
        if (p.staff) out.push('This is one of our own team.');
      } else {
        out.push([kindWords(p), p.rel].filter(Boolean).join('; ') + '. So the CRM holds no Priority, owner, deal or task for them.');
        for (const c of p.conn || []) { const r = c.r; const b = parse(r.brief); out.push([`${c.who}’s LinkedIn connection${r.connected ? ' since ' + dayOf(r.connected) : ''}`, r.fit && `graded ${r.fit} as a partner prospect`, kind(r.type), r.why && 'why: ' + line(r.why, 300), r.refer && 'could refer: ' + line(r.refer, 300)].filter(Boolean).join('; ') + '.'); if (b) out.push('Research on them: ' + line(typeof b === 'object' ? Object.entries(b).filter(([k, v]) => typeof v === 'string' && !/url|source/i.test(k)).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join('. ') : b, 1500)); }
      }
      const mts = meetingsOf(s, p); const held = mts.filter((m) => m.state.startsWith('held')); const next = mts.filter((m) => m.state === 'booked').reverse(); const other = mts.filter((m) => !m.state.startsWith('held') && m.state !== 'booked');
      const mt = (m) => `${dayOf(m.t)}${m.title ? ` “${m.title}”` : ''}${m.rec ? ' (recorded)' : ''}`;
      out.push(next.length ? `Booked: ${next.slice(0, 4).map((m) => `${stampW(m.t)}${m.title ? ` “${m.title}”` : ''}${m.mode ? (m.mode === 'online' ? ', online' : ', in person') : ''}`).join('; ')}.` : 'No meeting is booked.');
      out.push(`Meetings held: ${intF(t.counted ? t.n : new Set(held.map((m) => m.day)).size)}${held.length ? ` (${held.slice(0, 15).map(mt).join('; ')}${held.length > 15 ? '; and earlier ones' : ''})` : ''}.`);
      if (other.length) out.push(`Not counted as held: ${other.slice(0, 5).map((m) => `${mt(m)}: ${m.state}`).join('; ')}.`);
      out.push(`Last message from them: ${t.in ? `${dayOf(t.in.t)} by ${t.in.ch}` : 'none on record'}. Last message from us: ${t.out ? `${dayOf(t.out.t)} by ${t.out.ch}${t.out.by ? ' (' + t.out.by + ')' : ''}` : 'none on record'}.`);
      if (z) {
        const li = ix('li_dm', 'contact_id');
        if (li && li.status && li.status !== 'none') out.push(`LinkedIn with Mack, reviewed: ${li.status}${li.reply_needed === true || li.reply_needed === 'true' ? ', a reply was owed' : ''}${li.note ? '; ' + line(li.note, 240) : ''} (as of ${dayOf(li.as_of) || 'the last export'}).`);
        const slug = z.li_slug || '';
        const sn = slug ? rows('shruti_network').find((r) => slugOf(r.url) === slug) : null; const mn = slug ? rows('mack_network').find((r) => slugOf(r.url) === slug) : null;
        const dm = sn ? parse(sn.dm) : null;
        if (dm && dm.status) out.push(`LinkedIn with Shruti, reviewed: ${dm.status}${dm.reply_needed ? ', a reply was owed' : ''}${dm.note ? '; ' + line(dm.note, 240) : ''}.`);
        const conn = [mn && mn.connected && `Mack since ${dayOf(mn.connected)}`, sn && sn.connected && `Shruti since ${dayOf(sn.connected)}`].filter(Boolean);
        if (conn.length) out.push(`Connected on LinkedIn with ${conn.join(' and ')}.`);
        const g = mn || sn; if (g && g.fit) out.push(`Graded by hand from LinkedIn: ${g.fit}${g.type ? ', ' + kind(g.type) : ''}${g.why ? '; ' + line(g.why, 300) : ''}${g.refer ? '; could refer: ' + line(g.refer, 300) : ''}.`);
      }
      const by = rows('introductions').filter((r) => str(r.id) === id && r.Introduced_By_Contact); const to = rows('introductions').filter((r) => str(r.Introduced_By_Contact_id) === id);
      if (by.length) out.push(`Introduced to us by ${by.map((r) => one(r.Introduced_By_Contact)).join(' and ')}.`);
      if (to.length) out.push(`They introduced ${plural(to.length, 'person', 'people')} to us: ${to.slice(0, 20).map((r) => `${one(r.Full_Name)}${r.Account_Name ? ` (${one(r.Account_Name)})` : ''}`).join('; ')}.`);
      const deals = rows('deals_tagged').filter((d) => str(d.contact_id) === id); const at = p.companyId ? rows('deals_tagged').filter((d) => str(d.account_id) === p.companyId && str(d.contact_id) !== id) : [];
      if (deals.length) out.push('Deals on them:', ...deals.slice(0, 12).map(dealLine));
      if (at.length) out.push('Other deals on their company:', ...at.slice(0, 10).map(dealLine));
      const ref = rows('rb_rows').filter((d) => str(d.by_id) === id || (p.companyId && !d.by_id && str(d.by_account_id) === p.companyId));
      if (ref.length) out.push('Client deals they referred to us:', ...ref.slice(0, 12).map(refLine));
      const docs = docLines((d) => str(d.zohosign__Contact_id) === id || (p.companyId && !d.zohosign__Contact_id && str(d.zohosign__Account_id) === p.companyId));
      if (docs.length) out.push('Zoho Sign documents:', ...docs.slice(0, 10));
      const tasks = rows('open_tasks').filter((r) => str(r.Who_Id_id) === id);
      if (tasks.length) out.push('Open Zoho tasks:', ...tasks.slice(0, 15).map((r) => `- ${line(r.Subject, 220)} | due ${r.Due_Date || 'no date'}`));
      const pr = promises(s, { p }).slice(0, 15);
      if (pr.length) out.push('Said in a conversation and still open:', ...pr.map((x) => x.line));
      const missed = (view('missed') || []).find((x) => (x.zid && str(x.zid) === id) || (x.pid && 'p:' + x.pid === id));
      if (missed && missed.flags.length) out.push('Flagged as possibly missed:', ...missed.flags.slice(0, 8).map((f) => `- ${line(f.text, 400)}`));
      const need = rows('deal_signals').filter((r) => r.kind === 'need' && str(r.zid) === id);
      if (need.length) out.push('Needs they voiced:', ...need.slice(0, 8).map((r) => `- ${line(r.need, 240)}${r.covered ? ' (an open deal covers it)' : ' (no open deal covers it)'}${Array.isArray(r.ev) && r.ev[0] ? `: “${line(r.ev[0].quote || r.ev[0], 300)}”` : ''}`));
      const fu = (view('followUps') || []).find((r) => str(r.id) === id);
      if (fu) out.push(`B2B follow-up order: ${fu.band}${fu.band === 'Ready' ? `, score ${fu.score}` : ''}; ${fu.reach ? fu.reach.why : ''}${fu.reaction && fu.reaction.label ? `; reaction ${fu.reaction.label}` : ''}.`);
      const fn = p.camps.includes('fn') && !p.camps.includes('rp') ? view('fnDay') : null; const move = fn && fn.queue ? [...(fn.queue.commits || []), ...(fn.queue.moves || [])].find((a) => a && a.r && str(a.r.zid) === id) : null;
      if (move) out.push(`Next step on Founder Network Today: ${line(move.text, 240)}${move.why ? ' (' + line(move.why, 240) + ')' : ''}.`);
      const mb = view('brief', id);
      if (mb && !mb.thin) {
        const d = mb.detail || {};
        const part = (label, v) => (v ? `${label}: ${line(v, 1500)}` : '');
        out.push(`Meeting brief on file, written ${dayOf(mb.at)}${mb.meeting ? ` for the meeting on ${mb.meeting.day}` : ''}: ${[part('Where it stands', mb.stage), part('Who they are', mb.who), part(`Why they are coming (${mb.why && mb.why.kind === 'stated' ? 'they said so' : 'our reading'})`, mb.why && mb.why.text), part('Lead with', mb.lead), part('Ask', mb.ask), part('Good outcome', mb.outcome), part('Background', d.person), part('Company', d.company), part('Working toward', d.priority), part('Fit', d.fit)].filter(Boolean).join(' ')}`);
        const acts = (mb.actions || []).filter((a) => a.state === 'open');
        if (acts.length) out.push('Open action items in that brief:', ...acts.slice(0, 12).map((a) => `- ${line(a.text, 300)}${a.owner ? ` | ${a.owner}` : ''}${a.due ? ' | due ' + a.due : ''}`));
      }
      const pb = ix('b2b_briefs', 'zoho_id');
      if (pb) { const l = (v) => [].concat(v || []).filter(Boolean).map((x) => line(x, 300)).join(' / '); out.push(`From their recorded calls: talked about: ${l(pb.talked_about || pb.talked) || 'not noted'}. Still open: ${l(pb.still_open) || 'nothing noted'}. Ask next: ${l(pb.ask_next) || 'nothing noted'}.`); }
      const dr = rows('fn_drafts').find((r) => r.kind_row === 'draft' && str(r.zid) === id);
      if (dr && !p.dnc) {
        const st = dr.sit || {};
        const list = (v) => (Array.isArray(v) ? v.map((x) => line(x.what, 200)).filter(Boolean).join('; ') : '');
        const bits = [st.stands && line(st.stands, 500), st.who && 'Who they are to us: ' + line(st.who, 300), st.agreed && `Agreed: ${line(st.agreed, 300)}${st.agreed_quote ? ` (“${line(st.agreed_quote, 300)}”)` : ''}`, st.wait_until && `They asked us to wait until ${st.wait_until}${st.wait_quote ? ` (“${line(st.wait_quote, 240)}”)` : ''}`, list(st.works) && 'Lands with them: ' + list(st.works), list(st.avoid) && 'Avoid: ' + list(st.avoid)].filter(Boolean);
        if (bits.length) out.push(`Where things stand, as the daily run read it on ${dayOf(dr.at)}: ${bits.join('. ')}.`);
        if (dr.mood && dr.mood !== 'none') out.push(`How they have taken to us, from their own words: ${dr.mood}${dr.mood_quote ? ` (“${line(dr.mood_quote, 300)}”${dr.mood_date ? ', ' + dr.mood_date : ''})` : ''}.`);
        const open = (dr.open || []).map((o) => `- ${o.who === 'them' ? 'They asked' : 'We said we would'}: ${line(o.what, 240)}${o.quote ? ` (“${line(o.quote, 300)}”)` : ''}${o.date ? ', ' + o.date : ''}`);
        if (open.length) out.push('Left open, as the daily run read it:', ...open);
        out.push(`Suggested message on file (${dr.channel} from ${dr.from}, drafted ${dayOf(dr.at)}, not sent): “${cut(tidy((dr.subject ? 'Subject: ' + dr.subject + '\n' : '') + str(dr.message)), 2500)}”`);
        if (Array.isArray(dr.notes) && dr.notes.length) out.push('What the team changed in earlier drafts to them: ' + dr.notes.map((n) => line(n.text, 260)).join(' '));
      }
      if (dr && dr.provider && /yes|maybe/.test(str(dr.provider.could))) out.push(`Could deliver work for us (${dr.provider.could}): ${line(dr.provider.offers, 300)}${dr.provider.offers_quote ? ` (“${line(dr.provider.offers_quote, 300)}”)` : ''}.`);
      const does = doesLines(p.companyId, p.company);
      if (does.length) out.push(`ABOUT ${p.company.toUpperCase()}`, ...does);
      const notes = s.feed.partner_notes.filter((n) => p.pids.includes(n.pid)).sort((a, b) => str(b.at).localeCompare(str(a.at)));
      if (notes.length) out.push('THE TEAM’S OWN NOTES ON THEM (internal)', ...notes.slice(0, 25).map((n) => `- [${dayOf(n.at)}] ${line(n.text, 900)}`));
      return out;
    }

    /* Where our own team named them in its Telegram: said among us, so never for anyone outside. */
    function mentions(s, p) {
      const w = norm(p.name).split(' '); if (w.length < 2 || !s.feed.items.length) return [];
      if ((s.reg.byName.get(w.join(' ')) || []).length > 1) return []; /* two people of one name: nobody can say which */
      const re = new RegExp('\\b' + esc(w[0]) + '\\s+(?:\\S+\\s+)?' + esc(w[w.length - 1]) + '\\b', 'i');
      const out = [];
      for (const it of s.feed.items) if (it.src === 'telegram' && it.text && re.test(it.text)) out.push(it);
      return out.sort((a, b) => str(b.at).localeCompare(str(a.at)));
    }
    /* One person's record: what is known, then the conversations, the newest in full and older ones shorter, as many as
       fit in `max`. `own`: it is copied for an agent that has no lookups, so no ids and no word of them. */
    function recordOf(s, p, max, own) {
      const big = max > 60000;
      const sizes = big ? [[15, 6000], [50, 2000], [1e9, 700]] : [[8, 3000], [30, 900], [1e9, 350]];
      const facts = factLines(s, p); if (own) facts[0] = facts[0].replace(/ \[[^\]|]*\]/g, ''); let head = ['PERSON', ...facts].join('\n');
      const roomFor = Math.round(max * 0.5);
      if (head.length > roomFor) head = cut(head, roomFor) + '\n(the rest of what the systems hold is cut here for length)';
      const said = mentions(s, p); const tl = timeline(s, p);
      const team = said.length ? ['', `NAMED IN OUR TEAM’S OWN TELEGRAM (${plural(said.length, 'time')}, newest first; internal, never for anyone outside)`, ...said.slice(0, big ? 15 : 6).map((it) => `- [${stamp(time(it.at))}] ${nameOf(s, senderOf(it)) || 'a teammate'}: ${line(it.text, big ? 500 : 260)}`)].join('\n') : '';
      const lines = []; let room = max - head.length - team.length - 400;
      for (let i = 0; i < tl.length; i += 1) { const l = entryLine(p, tl[i], sizes.find(([k]) => i < k)[1], own); if (l.length + 1 > room) break; lines.push(l); room -= l.length + 1; }
      const left = tl.length - lines.length;
      const text = [head, partial(s), '', tl.length ? `CONVERSATIONS, newest first (${plural(tl.length, 'item')} on record${left ? `; the ${intF(left)} oldest are ${own ? 'left out for length' : 'not shown: search_history with this person reaches them'}` : ''})` : 'CONVERSATIONS: none on record on any channel.', ...lines].filter((x, i) => x || i === 2).join('\n') + team;
      const msgs = tl.filter((e) => e.side === 'them' || e.side === 'us' || e.side === 'other').length; const calls = tl.filter((e) => e.side === 'call').length;
      return { text, count: tl.length ? [msgs && plural(msgs, 'message'), calls && plural(calls, 'call or meeting', 'calls and meetings'), tl.length - msgs - calls > 0 && plural(tl.length - msgs - calls, 'note')].filter(Boolean).join(', ') : 'no conversation on record', items: tl.length, shown: lines.length };
    }

    /* Promises the bot found in conversations and still shows open, ours and theirs, each with the people from outside it
       is about. One said in the team's own chat, or in front of a crowd, is a task and not something owed to someone. */
    function openPromises(s) {
      const want = s.feed.commitments.filter((c) => c.status === 'open'); const out = [];
      if (!want.length) return out;
      const ids = new Set(want.map((c) => c.iid)); const item = new Map();
      for (const it of s.feed.items) if (ids.has(it.id)) item.set(it.id, it);
      for (const c of want) {
        const it = item.get(c.iid); const of = (x) => s.reg.ofPid.get(x);
        const mine = s.reg.ours.get(c.owner) || ''; const theirs = of(c.owner);
        if (!mine && !theirs) continue;
        const about = [...new Set([c.owner, c.who, ...(it ? pidsOf(it) : [])].map(of).filter(Boolean))];
        if (about.length) out.push({ t: time(c.at), day: dayOf(c.at), owner: mine, theirs, party: of(c.who) || null, about, text: line(c.text, 260), quote: c.quote ? line(c.quote, 240) : '', due: c.due ? dueDay(c.due) : '' });
      }
      return out.sort((a, b) => b.t - a.t);
    }
    function promises(s, { p, from, to } = {}) {
      return s.open.filter((x) => (p ? x.theirs === p || x.party === p || (x.about.includes(p) && x.about.length <= SET.direct) : x.about.length <= SET.direct) && (!from || x.day >= from) && (!to || x.day <= to))
        .map((x) => ({ owner: x.owner, p: p || x.about[0], ids: x.about.map((a) => a.id), line: `- ${x.owner ? x.owner + ' (our side)' : x.theirs.name} said they would: ${x.text}${x.due ? ' | due ' + x.due : ''} | said ${x.day}${p ? '' : ` | ${x.owner ? 'to ' + x.about.map((a) => `${a.name} [${a.id}]`).join(', ') : 'to us'}`}${x.quote ? ` | “${x.quote}”` : ''}` }));
    }

    /* ---------- the lists ---------- */
    const LISTS = {
      deals: (s, q) => {
        const open = (d) => !/^closed/i.test(str(d.stage)); const lost = (d) => /lost/i.test(str(d.stage));
        const list = rows('deals_tagged').filter((d) => (q.status === 'open' ? open(d) : q.status === 'won' ? !open(d) && !lost(d) : q.status === 'lost' ? lost(d) : true))
          .filter((d) => { const p = s.reg.byId.get(str(d.contact_id)) || null; const day = dayOf(d.created); return q.ok({ p, company: d.account, ids: [str(d.contact_id)] }) && (!q.from || day >= q.from) && (!q.to || day <= q.to); })
          .sort((a, b) => Number(open(b)) - Number(open(a)) || str(b.updated).localeCompare(str(a.updated)));
        return { lines: list.map(dealLine), note: 'Open deals first, then the most recently changed. A deal with no amount is not worth $0: nobody has entered it.' };
      },
      agreements: (s, q) => {
        const st = (d) => str(d.zohosign__Document_Status);
        const list = rows('sign_docs').filter((d) => !/recall|draft/i.test(st(d))).filter((d) => (q.status === 'signed' ? /sign(ed)?$|complete/i.test(st(d)) && !/out for/i.test(st(d)) : q.status === 'out' ? /out for|sent|progress/i.test(st(d)) : q.status === 'expired' ? /expire|declin/i.test(st(d)) : true))
          .filter((d) => q.ok({ p: s.reg.byId.get(str(d.zohosign__Contact_id)) || null, company: d.zohosign__Account, ids: [str(d.zohosign__Contact_id)] })).filter((d) => { const day = dayOf(d.zohosign__Date_Completed || d.zohosign__Date_Sent || d.Created_Time); return (!q.from || day >= q.from) && (!q.to || day <= q.to); })
          .sort((a, b) => str(b.zohosign__Date_Completed || b.zohosign__Date_Sent || b.Created_Time).localeCompare(str(a.zohosign__Date_Completed || a.zohosign__Date_Sent || a.Created_Time)));
        return { lines: list.map((d) => `- ${line(str(d.Name).replace(/_/g, ' '), 120)} | ${st(d) || 'no status'}${d.zohosign__Contact ? ` | ${one(d.zohosign__Contact)} [${d.zohosign__Contact_id}]` : ''}${d.zohosign__Account ? ' | ' + one(d.zohosign__Account) : ''}${d.zohosign__Date_Sent ? ' | sent ' + dayOf(d.zohosign__Date_Sent) : ''}${d.zohosign__Date_Completed ? ' | completed ' + dayOf(d.zohosign__Date_Completed) : ''}${d.zohosign__Document_Deadline && !d.zohosign__Date_Completed ? ' | deadline ' + dayOf(d.zohosign__Document_Deadline) : ''}`) };
      },
      meetings: (s, q) => {
        const from = q.from || addDays(today(), q.to ? -400 : -14); const to = q.to || addDays(today(), 14);
        const by = new Map();
        for (const p of q.who ? [q.who] : s.reg.list) {
          if (!q.who && !s.cal.has(p.id) && !s.touch.has(p.id)) continue;
          if (!q.ok({ p })) continue;
          for (const m of meetingsOf(s, p)) { if (m.day < from || m.day > to) continue; const k = `${Math.round(m.t / 9e5)}|${norm(m.title)}`; const had = by.get(k); if (had) { if (!had.who.includes(p)) had.who.push(p); if (m.rec) had.state = m.state; } else by.set(k, { ...m, who: [p] }); }
        }
        const list = [...by.values()].sort((a, b) => (q.from || q.to ? b.t - a.t : a.t - b.t));
        return { lines: list.map((m) => `- ${stampW(m.t)} | ${m.who.some((p) => p.kind === 'contact') ? m.title || 'no title' : '(title not shown: nobody on it is a Zoho contact)'} | with ${m.who.slice(0, 6).map((p) => `${p.name}${p.company ? `, ${p.company}` : ''} [${p.id}]`).join('; ')} | ${m.state} | seen in ${m.src.join(', ')}`), note: `From ${from} to ${to}. Only meetings with someone from outside are listed; internal and private calendar entries are not.` };
      },
      tasks: (s, q) => {
        const list = rows('open_tasks').map((t) => ({ t, p: s.reg.byId.get(str(t.Who_Id_id)) || null, own: (/^\s*(Mack|Shruti|Hemang|Himanshu|Vansh)\b/i.exec(str(t.Subject)) || [])[1] })).filter((x) => q.ok({ p: x.p, owner: x.own || undefined }))
          .filter((x) => (!q.from || str(x.t.Due_Date) >= q.from) && (!q.to || (x.t.Due_Date && x.t.Due_Date <= q.to))).sort((a, b) => str(a.t.Due_Date || '9999').localeCompare(str(b.t.Due_Date || '9999')));
        return { lines: list.map(({ t, p }) => `- ${line(t.Subject, 240)} | due ${t.Due_Date || 'no date'}${t.Due_Date && t.Due_Date < today() ? ' (overdue)' : ''} | on ${p ? `${p.name} [${p.id}], owner ${p.owner || 'nobody'}` : one(t.Who_Id) || 'nobody'} | ${t.Status || ''}`), note: 'Open tasks in the CRM, soonest due date first.' };
      },
      promises: (s, q) => { const list = promises(s, q).filter((x) => q.ok({ p: x.p, ids: x.ids, owner: q.owner ? x.owner : undefined })); return { lines: list.map((x) => x.line), note: 'Found by our bot in conversations and not marked done; some may have been done since without anyone closing them.' }; },
      owed: (s, q) => {
        const lines = []; const seen = new Set();
        for (const r of (view('myDay') || {}).owed || []) { const p = s.reg.byId.get(str(r.zid)) || null; if (!q.ok({ p, company: r.company, owner: r.owner })) continue; seen.add(str(r.zid)); lines.push(`- ${r.name} [${r.zid}]${r.company ? ', ' + one(r.company) : ''} | ${r.kind}: ${line(r.what, 260)}${r.why ? ` (${line(r.why, 260)})` : ''}${Number.isFinite(r.since) && r.since ? ' | since ' + dayOf(r.since) : ''} | ${r.owner || 'nobody'}${r.also && r.also.length ? ` | also: ${r.also.map((x) => line(x, 160)).join('; ')}` : ''}`); }
        for (const r of view('missed') || []) { const id = r.zid ? str(r.zid) : 'p:' + r.pid; const p = s.reg.byId.get(id) || null; if (!q.ok({ p, company: r.company, owner: r.owner, ids: [id] })) continue; const f = r.flags.filter((x) => !(x.kind === 'reply' && seen.has(id))); if (f.length) lines.push(`- ${r.name} [${id}]${r.company ? ', ' + one(r.company) : ''} | possibly missed: ${f.slice(0, 5).map((x) => line(x.text, 300)).join('; ')} | ${r.owner || 'nobody'}`); }
        return { lines, note: 'Who we owe something, as My day and Possibly missed work it out: replies first, newest first, then steps, oldest first, then what only Possibly missed shows. The last field is who should act.' };
      },
      follow_ups: (s, q) => {
        const list = view('followUps'); if (!list) return { missing: 'The B2B follow-up order is not part of what this login opens, or has not loaded yet.' };
        const L = list.map((r) => ({ r, p: s.reg.byId.get(str(r.id)) || null })).filter((x) => q.ok({ p: x.p, company: x.r.account, owner: x.r.owner, ids: [str(x.r.id)] }));
        return { lines: L.map(({ r }) => `- ${r.name} [${r.id}]${r.account ? ', ' + one(r.account) : ''} | P${r.priority} | ${r.owner || 'nobody'} | ${r.band}${r.band === 'Ready' ? `, score ${r.score}` : ''} | ${r.reach ? r.reach.why : ''}${r.reply && r.reply.state === 'owed' && r.reply.msg ? ` | waiting on us since ${dayOf(r.reply.msg.t)} by ${r.reply.msg.ch}${r.reply.msg.text || r.reply.msg.note ? `: “${line(r.reply.msg.text || r.reply.msg.note, 240)}”` : ''}` : ''}${r.lastTheirs ? ` | they last wrote ${dayOf(r.lastTheirs)}` : ''}${r.reaction && r.reaction.label ? ` | reaction ${r.reaction.label}` : ''}${r.business && r.business.reasons && r.business.reasons.length ? ` | ${r.business.reasons.join(', ')}` : ''}${r.nextMeeting ? ` | next meeting ${dayOf(r.nextMeeting)}` : ''}`), note: 'B2B partners at Priority 1, 3 and 99 in the order to write to them: a reply owed, ready, booked, resting (we wrote in the last day or they asked us to wait), then on hold.' };
      },
      possible_deals: (s, q) => {
        const list = rows('deal_signals').filter((r) => (r.kind === 'need' ? !r.covered : r.kind === 'unmatched')).map((r) => ({ r, p: s.reg.byId.get(str(r.zid)) || null })).filter((x) => q.ok({ p: x.p, company: x.r.company, ids: [str(x.r.zid)] })).sort((a, b) => str(b.r.last || b.r.at).localeCompare(str(a.r.last || a.r.at)));
        return { lines: list.map(({ r, p }) => `- ${p ? `${p.name} [${p.id}]` : one(r.name || r.speaker) || 'someone not in the CRM'}${r.company ? ', ' + one(r.company) : ''}: ${line(r.need, 260)}${r.implied ? ' (implied, not asked outright)' : ''}${r.last || r.at ? ' | last said ' + dayOf(r.last || r.at) : ''}${Array.isArray(r.ev) && r.ev.length ? ` | “${line(r.ev[0].quote || r.ev[0], 300)}”` : r.quote ? ` | “${line(r.quote, 300)}”` : ''}`), note: 'Needs found by a daily read of Founder Network conversations from the last 90 days with no open deal for them.' };
      },
      introductions: (s, q) => {
        const list = rows('introductions').filter((r) => r.Introduced_By_Contact).map((r) => ({ r, p: s.reg.byId.get(str(r.id)) || null })).filter((x) => q.ok({ p: x.p, company: x.r.Account_Name, ids: [str(x.r.id), str(x.r.Introduced_By_Contact_id)] })).filter(({ r }) => (!q.from || dayOf(r.Created_Time) >= q.from) && (!q.to || dayOf(r.Created_Time) <= q.to)).sort((a, b) => str(b.r.Created_Time).localeCompare(str(a.r.Created_Time)));
        return { lines: list.map(({ r }) => `- ${one(r.Introduced_By_Contact)} [${r.Introduced_By_Contact_id}] introduced ${one(r.Full_Name)} [${r.id}]${r.Title ? ', ' + one(r.Title) : ''}${r.Account_Name ? ', ' + one(r.Account_Name) : ''} | added to Zoho ${dayOf(r.Created_Time) || 'unknown'}`), note: 'As recorded in Zoho; the date is when the person was added, not when the introduction was made.' };
      },
      outreach: (s, q) => {
        const to = q.to || today(); const from = q.from || addDays(to, -6);
        const t0 = Date.parse(from + 'T00:00:00Z') - DAY; const t1 = Date.parse(to + 'T00:00:00Z') + 2 * DAY;
        const got = new Map();
        const put = (t, who, ch, p, name) => { const d = typeof t === 'string' ? t : dayOf(t); if (!d || d < from || d > to || !q.ok({ p, owner: who })) return; const k = `${d}|${who || 'our side'}|${ch}`; if (!got.has(k)) got.set(k, new Map()); got.get(k).set(p ? p.id : 'n:' + name, p ? p.name : name); };
        for (const it of s.feed.items) {
          const t = time(it.at);
          if (!CH[it.src] || it.src === 'telegram' || it.src === 'fireflies' || it.src === 'm365_mail' || !(t >= t0 && t <= t1) || isGroup(it) || !bodyOf(it).trim()) continue;
          const w = senderOf(it); if (!s.reg.ours.has(w)) continue;
          const d = dayOf(it.at); if (d < from || d > to) continue;
          const ppl = [...new Set(pidsOf(it).map((x) => s.reg.ofPid.get(x)).filter(Boolean))]; if (ppl.length <= SET.direct) ppl.forEach((p) => put(d, s.reg.ours.get(w), CH[it.src], p));
        }
        /* the build's own list of the days we emailed someone, which already leaves out booking notices and invites */
        for (const r of rows('mail_days')) { const p = s.reg.byId.get(str(r.zid)); if (p) put(str(r.day), first(str(r.by)), 'Email', p); }
        for (const n of s.notes) { const p = s.reg.byId.get(str(n.contactId)); if (!p) continue; if (n.exact && n.messages) n.messages.forEach((m) => { if (m.ours) put(m.on || n.on, first(/^our side$/i.test(one(m.sender)) ? '' : m.sender), n.app || 'Chat', p); }); else if (['sent', 'first', 'followup'].includes(n.kind)) put(n.on, '', 'Chat', p); }
        for (const p of s.reg.list) if (p.li) for (const m of (s.li || {})[p.li.key] || []) if (m.dir === 'out') put(time(m.at), m.account ? m.account[0].toUpperCase() + m.account.slice(1) : '', 'LinkedIn', p);
        for (const w of rows('wa_threads')) { const p = s.reg.byId.get(str(w.zid)); if (p && w.one && !w.internal) (w.msgs || []).forEach((m) => { if (m.side === 'ours') put(dayOf(m.at), first(m.by), 'WhatsApp', p); }); }
        for (const m of view('allSent') || []) { const p = s.reg.byId.get(str(m.zid)); if (p) put(m.day || dayOf(m.t), first(m.by), str(m.channel) || 'Marked sent', p); }
        const list = [...got].sort((a, b) => b[0].slice(0, 10).localeCompare(a[0].slice(0, 10)) || b[1].size - a[1].size);
        return { lines: list.map(([k, m]) => { const [d, who, ch] = k.split('|'); const names = [...m.values()]; return `- ${d} | ${who} | ${ch} | ${plural(names.length, 'person', 'people')}: ${names.slice(0, 40).join(', ')}${names.length > 40 ? ` and ${intF(names.length - 40)} more` : ''}`; }), note: `People our side wrote to, ${from} to ${to}, one line per teammate, channel and day. LinkedIn counts only what the bot captured, so it can read low. The B2B tab’s own daily count covers B2B partners only.` };
      },
      notes: (s, q) => {
        const list = s.notes.map((n) => ({ n, p: s.reg.byId.get(str(n.contactId)) || null })).filter((x) => q.ok({ p: x.p, ids: [str(x.n.contactId)] })).filter(({ n }) => (!q.from || str(n.on) >= q.from) && (!q.to || str(n.on) <= q.to)).sort((a, b) => str(b.n.on).localeCompare(str(a.n.on)));
        return { lines: list.map(({ n, p }) => `- [n:${n.id}] ${n.on || dayOf(n.filed)} | ${p ? `${p.name} [${p.id}]` : one(n.person)}: ${cut(one(tidy(n.exact && n.messages ? n.messages.map((m) => `${m.ours ? 'our side' : m.unknown ? 'sender not shown' : 'them'}: “${m.text}”`).join(' ') : n.story)), 500)}${n.next ? ` | next step noted: ${line(n.next, 300)}` : ''}`) };
      },
    };

    Object.assign(LISTS, {
      daily_counts: (s, q) => {
        const d = view('series'); if (!d || !d.last) return { missing: 'The B2B daily count is not part of what this login opens, or has not loaded yet.' };
        const to = q.to && q.to < d.last ? q.to : d.last; const from = q.from || addDays(to, -13); const own = first(q.owner).toLowerCase();
        const by = new Map(); const get = (day) => { if (!by.has(day)) by.set(day, { fu: [], two: [], on: [], inp: [], un: [] }); return by.get(day); };
        const put = (list, k) => (list || []).forEach((x) => { if (x.day >= from && x.day <= to && (!own || first(x.owner).toLowerCase() === own)) get(x.day)[typeof k === 'function' ? k(x) : k].push(one(x.name)); });
        put(d.followed, 'fu'); put(d.two, 'two'); put(d.meetings, (x) => (x.mode === 'online' ? 'on' : x.mode === 'in_person' ? 'inp' : 'un'));
        const g = d.goals || {}; const lines = [];
        for (let day = to; day >= from; day = addDays(day, -1)) {
          const x = by.get(day); if (!x && !(d.tracked && d.tracked(day))) continue;
          const part = (label, list, goal) => `${label} ${intF(list.length)}${goal ? ` (goal ${goal})` : ''}${list.length ? ': ' + list.slice(0, 30).join(', ') + (list.length > 30 ? ` and ${intF(list.length - 30)} more` : '') : ''}`;
          const v = x || { fu: [], two: [], on: [], inp: [], un: [] };
          lines.push(`- ${WEEKDAY.format(new Date(day + 'T18:00:00Z'))} ${day} | ${[part('followed up with', v.fu, g.follow), part('new two-way conversations', v.two, g.two), part('online meetings', v.on, g.online), part('in-person meetings', v.inp, g.inPerson), v.un.length ? part('meetings of an unknown kind', v.un) : ''].filter(Boolean).join(' | ')}`);
        }
        return { lines, note: `B2B partners only, as Who we spoke with on the B2B tab counts them. ${d.coveredTo ? `Follow-ups are written up through ${d.coveredTo}; a later day is not finished. ` : ''}The goals are the whole team’s for a working day.` };
      },
      targets: () => {
        const lines = []; const c = rows('c90')[0] || null;
        if (c && c.target) {
          lines.push(`90-day target, ${c.from} to ${c.to}: $${intF(c.revenue)} closed of $${intF(c.target.revenue)}; $${intF(c.openValue)} in ${plural(Number(c.openCount || 0), 'client deal')} being worked on (an amount nobody entered counts as nothing)${Number(c.holdCount || 0) ? `; another $${intF(c.holdValue)} in ${plural(Number(c.holdCount), 'deal')} on Hold, which nobody is working` : ''}.`);
          (c.tracks || []).forEach((t) => lines.push(`- ${t.label}: $${intF(t.revenue)} closed${t.target && t.target.revenue ? ` of $${intF(t.target.revenue)}` : ', no target'}; ${plural(Number(t.closed || 0), 'deal')} closed${t.target && t.target.closed ? ` of ${t.target.closed}` : ''}; $${intF(t.openValue)} open in ${plural(Number(t.openCount || 0), 'deal')}${Number(t.holdCount || 0) ? `, and ${t.holdCount} on Hold` : ''}.`));
        }
        const g = str(view('gaps')); if (g) lines.push(...g.split('\n').filter((l) => l.trim()));
        return lines.length ? { lines, note: 'The dashboard’s own figures.' } : { missing: 'The targets are not part of what this login opens, or have not loaded yet.' };
      },
      capabilities: (s, q) => {
        const lines = [];
        const told = groupBy(rows('acct_intel'), (r) => r.aid);
        const good = (company, id) => (!q.who || (q.who.companyId && q.who.companyId === id)) && q.ok({ company, ids: q.who ? [q.who.id] : [] });
        for (const a of rows('account_caps')) {
          const id = str(a.id); const l = (label, v, n) => (v && (!Array.isArray(v) || v.length) ? `${label}: ${line([].concat(v).join(', '), n || 500)}` : '');
          const x = [l('can deliver', a.Capability_Areas), l('skills', a.Skills_Tools, 700), l('certifications', a.Certifications), l('coverage', a.Coverage), l('availability', a.Availability), l('notes', a.Capability_Notes, 500), ...(told.get(id) || []).slice(0, 4).map((r) => `${r.kind === 'told' ? 'they said' : 'we worked out'}: ${line(r.text, 260)}`)].filter(Boolean);
          if (x.length && good(a.Account_Name, id)) lines.push([a.Partner_Tier === 'Premium' ? 0 : a.Partner_Tier ? 1 : 2, `- ${one(a.Account_Name)} [${id}]${a.Partner_Tier ? ` | tier ${a.Partner_Tier}` : ''} | ${x.join(' | ')}`]);
        }
        for (const d of rows('fn_drafts')) if (d.kind_row === 'draft' && d.provider && /^(yes|maybe)$/.test(str(d.provider.could))) { const p = s.reg.byId.get(str(d.zid)); if (p && q.ok({ p })) lines.push([1, `- ${p.name} [${p.id}]${p.company ? ', ' + p.company : ''} | could deliver work (${d.provider.could}): ${line(d.provider.offers, 300)}${Array.isArray(d.provider.skills) && d.provider.skills.length ? ` | skills: ${line(d.provider.skills.join(', '), 300)}` : ''}`]); }
        if (!q.who && !one(q.company)) for (const c of rows('res_candidates')) if (c.n) lines.push([3, `- Job candidate ${one(c.n)} | ${one(c.role) || 'role not given'}${c.yrs ? ` | ${c.yrs} years` : ''}${[c.city, c.st, c.ct].filter(Boolean).length ? ' | ' + [c.city, c.st, c.ct].filter(Boolean).join(', ') : ''}${c.skills ? ` | skills: ${line([].concat(c.skills).join(', '), 500)}` : ''}${c.sum ? ` | ${line(c.sum, 300)}` : ''}${c.mo ? ` | submitted ${c.mo}` : ''}`]);
        if (one(q.words)) for (const f of rows('res_firms')) if (f.what && good(f.co, '')) lines.push([4, `- ${one(f.co)} | from public web pages: ${line(f.what, 260)}`]);
        return { lines: lines.sort((a, b) => a[0] - b[0]).map((x) => x[1]), note: 'What each company and person can deliver, as recorded, told to us or read from public pages; tiered partners first. Nothing here says they are free to take work on.' };
      },
    });

    /* What to say while a lookup runs. */
    const doing = (name, q) => ({
      find_people: () => `Looking for ${q.words ? `“${cut(one(q.words), 60)}”` : 'people'}…`, get_person: () => `Reading ${/^[plms]:|^\d+$/.test(one(q.person)) ? 'a person’s record' : cut(one(q.person), 60) + '’s record'}…`, get_company: () => `Reading what we hold on ${/^\d+$/.test(one(q.company)) ? 'a company' : cut(one(q.company), 60)}…`,
      search_history: () => `Searching the history${q.words ? ` for “${cut(one(q.words), 60)}”` : ''}…`, read_item: () => 'Reading one item in full…', list_records: () => `Reading the list of ${one(q.list).replace(/_/g, ' ')}…`,
    }[name] || (() => 'Looking something up…'))();

    async function run(name, input) {
      const q = input && typeof input === 'object' ? input : {};
      const f = tools[name];
      if (!f) return { text: `There is no lookup called “${name}”.`, error: true, what: 'Something that cannot be looked up' };
      try { const r = await f(q); return { ...r, text: seal(cut(r.text, SET.result + 1500)) }; } catch (err) { return { text: `That lookup failed on the page (${str(err && err.message).slice(0, 160)}). Try another way, or answer from what you have and say what you could not check.`, error: true, what: 'A lookup that failed' }; }
    }
    /* The record a question about one person starts from. */
    async function record(id, max, own) {
      const s = await state(); const p = s.reg.byId.get(str(id)); if (!p) return null;
      const r = recordOf(s, p, max || SET.pack, own);
      return { name: p.name, first: first((p.z && p.z.first) || p.name), text: seal(r.text), count: r.count, items: r.items, shown: r.shown };
    }
    /* What a message written on the spot needs beside the record (ask.js, backend/write.js): what our side last said to
       them, word for word, so none of it is said again; the name they go by; whether we have talked and met. */
    async function forMessage(id, max) {
      const s = await state(); const p = s.reg.byId.get(str(id)); if (!p) return null;
      const rec = await record(id, max); const x = s.touch.get(p.id) || {};
      const before = timeline(s, p).filter((e) => e.side === 'us' && e.id && !e.notice && one(e.text)).slice(0, 8).map((e) => cut(seal(tidy(e.text)), 2400));
      return { ...rec, first: goesBy(p, before), before, known: Boolean(x.in || x.met), met: Boolean(x.met || x.n) };
    }
    /* The Zoho Contacts a question names in full, so their records can go with it. Read from the contact list alone, so a
       question about nobody does not wait for the bot's history. Two Contacts of one name are left for Claude to ask about. */
    let nameMemo = { src: null, map: new Map() };
    function namedIn(text, most) {
      const list = rows('qa_contact_rows');
      if (nameMemo.src !== list) {
        const map = new Map();
        for (const z of list) { const k = norm(z.name); if (k.includes(' ') && k.length > 5 && !z.staff) map.set(k, map.has(k) ? null : { id: str(z.id), name: one(z.name) }); }
        nameMemo = { src: list, map };
      }
      const h = ` ${words(text)} `; const out = [];
      for (const [k, p] of nameMemo.map) if (p && h.includes(` ${k} `)) out.push(p);
      return out.sort((a, b) => b.name.length - a.name.length).slice(0, most || 3);
    }
    return { run, record, forMessage, namedIn, doing, names: Object.keys(tools), lists: Object.keys(LISTS), state };
  }

  const api = { create, tidy, blank, termsOf, passage, norm, SET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document || !root.dash || root.CC_ASK_DATA) return;

  /* ---------- on the page ---------- */
  const lazy = {};
  /* a part that failed to load is asked for again at the next question */
  const part = (name) => { if (!lazy[name]) { lazy[name] = (typeof root.CC_LAZY === 'function' ? root.CC_LAZY(name) : Promise.resolve(null)).then((x) => { if (!x) lazy[name] = null; return x || null; }, () => { lazy[name] = null; return null; }); } return lazy[name]; };
  const call = (o, f, ...a) => (root[o] && typeof root[o][f] === 'function' ? root[o][f](...a) : null);
  const rowsOf = (id) => { try { const d = root.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : NONE; } catch (err) { return NONE; } };
  const data = create({
    rows: rowsOf,
    feed: () => part('cos_feed').then((f) => (f && Array.isArray(f.items) ? f : null)),
    /* their words are a file of their own, there only when the list has people */
    nonZoho: () => (rowsOf('non_zoho').length ? part('non_zoho_msgs') : Promise.resolve(null)),
    now: () => Date.now(),
    pause: () => new Promise((r) => { setTimeout(r, 0); }),
    notes: root.CC_NOTES,
    kindName: (k) => (root.CC_FOLLOW && root.CC_FOLLOW.kindName ? root.CC_FOLLOW.kindName(k) : k),
    isFull: () => !(root.CC_SCOPE && root.CC_SCOPE.full === false),
    view: {
      rev: () => call('CC_SENT', 'rev'),
      sent: (zid) => call('CC_SENT', 'of', zid),
      allSent: () => call('CC_SENT', 'all'),
      isVoid: (zid, day, src) => (typeof root.CC_MEET_VOID === 'function' ? root.CC_MEET_VOID(zid, day, src) : null),
      followUps: () => call('CC_FOLLOW_VIEW', 'people'),
      missed: () => call('CC_MISSED', 'people'),
      myDay: () => call('CC_MYDAY', 'everyone'),
      series: () => call('CC_SPOKE', 'series'),
      gaps: () => call('CC_GAPS_VIEW', 'text'),
      fnDay: () => call('CC_FN_DAY', 'model'),
      brief: (zid) => call('CC_MEETBRIEF', 'get', zid),
    },
  });
  root.CC_ASK_DATA = Object.assign({ tidy, blank }, data);
}(typeof window !== 'undefined' ? window : null));
