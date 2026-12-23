// LinkedIn chats in the Chief of Staff feed, one item per message (Hemang, Dec 23, 2026). Pure functions, Node standard
// library, no network and no clock of their own; tests/li-chat.test.mjs runs them on made-up chats.
//
// The bot reads a LinkedIn conversation as one block a scan and files the block as one message from the other person,
// whoever wrote in it:
//
//   Chat with: Dana Reyes
//   LinkedIn headline of Dana Reyes: Operations lead
//   Date: 2026-12-22
//   Me: Hi Dana, here is the short video I mentioned. (12:28 AM)
//   Dana Reyes: Nice one, thank you (1:19 AM)
//
// Everything that reads the feed goes by an item's sender, so a chat that ends on our own message read as a message from
// them. On Dec 23, 2026 that was 553 of 674 chats: suggested messages thanked people for notes they never wrote, and the
// lists of who is waiting on us counted people who were not. Here each block becomes one item per message, sent by whoever
// wrote it, at the time it was written. An item that is not such a block passes through untouched, so running this twice,
// or on a feed that already comes apart, changes nothing.

const str = (v) => (v == null ? '' : String(v));
const OURS = new Set(['internal', 'self']);
const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- one block of text into its messages ---------- */
const HEAD = /^\s*Chat with:[ \t]*(.*)$/i;
const DATE = /^\s*Date:\s*(\d{4}-\d\d-\d\d)\s*$/;
const HEADLINE = /^\s*LinkedIn headline of [^:\n]{1,200}:\s*(.*)$/i;
const GROUP = /^\s*LinkedIn group conversation\b/i;
/* asked of the bot's builder in scripts/cos_note_contract.md: whose inbox "Me" is, and the clock its times are in */
const ACCOUNT = /^\s*Account:\s*(\p{L}+)\b(?:.*\btimes in ([A-Za-z]+(?:\/[A-Za-z_]+)+)\b)?/iu;
const STAMP = /\s*\((\d{1,2}):(\d\d)\s*([AP])\.?\s?M\.?\)\s*$/i;
const SPEAKER = /^(\p{Lu}[^:\n]{0,79}?):[ \t]+(?=\S)/u;

/* Returns { name, headline, group, account, tz, messages: [{ who: 'me' | 'them' | 'other', name, day, clock: [h, m] | null, text }] },
   or null when the text is not such a block. A message runs over several lines until its time closes it. */
export function parseChat(text) {
  const lines = str(text).replace(/\r\n?/g, '\n').split('\n');
  const head = HEAD.exec(lines[0] || '');
  if (!head) return null;
  const out = { name: head[1].trim(), headline: '', group: false, account: '', tz: '', messages: [] };
  let day = null; let cur = null;
  const close = () => {
    if (!cur) return;
    let body = cur.lines.join('\n').trim();
    const t = STAMP.exec(body); let clock = null;
    if (t) { body = body.slice(0, t.index).trim(); clock = [(Number(t[1]) % 12) + (/p/i.test(t[3]) ? 12 : 0), Number(t[2])]; }
    if (body) out.messages.push({ who: cur.who, name: cur.name, day: cur.day, clock, text: body });
    cur = null;
  };
  const open = (who, name, rest) => { close(); cur = { who, name, day, lines: [rest] }; };
  for (const l of lines.slice(1)) {
    const d = DATE.exec(l);
    if (d) { close(); day = d[1]; continue; }
    if (!cur && !out.messages.length) {
      const h = HEADLINE.exec(l);
      if (h) { out.headline = h[1].trim(); continue; }
      const a = ACCOUNT.exec(l);
      if (a) { out.account = a[1][0].toUpperCase() + a[1].slice(1).toLowerCase(); out.tz = a[2] || ''; continue; }
    }
    const ended = !cur || STAMP.test(cur.lines.join('\n'));
    if (ended && GROUP.test(l)) { close(); out.group = true; continue; }
    if (/^Me:(?:[ \t]|$)/.test(l)) { open('me', '', l.slice(3).trim()); continue; }
    if (out.name && l.startsWith(out.name + ':')) { open('them', out.name, l.slice(out.name.length + 1).trim()); continue; }
    const s = ended ? SPEAKER.exec(l) : null;
    if (s) { open('other', s[1].trim(), l.slice(s[0].length)); continue; }
    if (cur) cur.lines.push(l);
  }
  close();
  return out;
}

/* ---------- when each message was written ----------
   The block gives a day and a clock time with no time zone: it is whatever the scanned browser showed. One of the two
   machines is in Texas and one in India, so the times are read as Central, and as India time when Central would put a
   message after the scan that found it. A block that names its clock is read by it. The scan's own time is the ceiling
   either way, and the order in the block stands. */
const clocks = new Map();
const clockOf = (tz) => { if (!clocks.has(tz)) clocks.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return clocks.get(tz); };
const offsetAt = (ms, tz) => {
  const p = Object.fromEntries(clockOf(tz).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};
export function localMs(day, h, m, tz) {
  const wall = Date.parse(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  if (!Number.isFinite(wall)) return NaN;
  return wall - offsetAt(wall - offsetAt(wall, tz), tz);
}
const CT = 'America/Chicago'; const IST = 'Asia/Kolkata';
const SLACK = 10 * 60e3;
const knownClock = (tz) => { try { clockOf(tz); return Boolean(tz); } catch { return false; } };
export function timesOf(messages, scannedMs, tz = '') {
  const read = (tz) => messages.map((m) => (m.day && m.clock ? localMs(m.day, m.clock[0], m.clock[1], tz) : NaN));
  const fits = (ts) => ts.every((t) => !Number.isFinite(t) || t <= scannedMs + SLACK);
  const named = tz && knownClock(tz);
  let at = read(named ? tz : CT);
  if (!named && !fits(at)) { const ist = read(IST); if (fits(ist)) at = ist; }
  let last = NaN;
  const out = at.map((t, i) => {
    const m = messages[i];
    let v = Number.isFinite(t) ? t : m.day ? localMs(m.day, 12, 0, CT) : scannedMs;
    if (!Number.isFinite(v)) v = scannedMs;
    if (Number.isFinite(last) && v <= last) v = last + 1000;
    last = v;
    return v;
  });
  for (let i = out.length - 1, cap = scannedMs; i >= 0; i -= 1, cap -= 1000) out[i] = Math.min(out[i], cap);
  return out;
}

/* ---------- whose account "Me" is ----------
   The block never says. The bot's own conversation notes do ("Logged from Shruti's LinkedIn messages") and carry the
   same words; the list of people who are not in Zoho names the inbox; and failing both, the name our side signed with
   or they wrote to. With nothing to go by the message is ours, and whose stays open. */
const NOTE_RE = /\b(\p{L}+)[’']s LinkedIn (?:messages|group conversation)/iu;
const idOf = (v) => (v && typeof v === 'object' ? str(v.id) : str(v));
export function accountsFrom(notes, nonZoho) {
  const byContact = new Map(); const byName = new Map();
  for (const n of notes || []) {
    const text = str(n && n.Note_Content); const m = NOTE_RE.exec(text); const id = idOf(n && (n.Parent_Id_id || n.Parent_Id));
    if (!m || !id) continue;
    if (!byContact.has(id)) byContact.set(id, []);
    byContact.get(id).push({ who: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), text: norm(text) });
  }
  const rows = Array.isArray(nonZoho) ? nonZoho : nonZoho && Array.isArray(nonZoho.rows) ? nonZoho.rows : [];
  for (const r of rows) {
    const boxes = [...new Set([...(Array.isArray(r && r.accounts) ? r.accounts : []), ...(Array.isArray(r && r.messages) ? r.messages.map((x) => x && x.account) : [])].map((a) => str(a).toLowerCase()).filter(Boolean))];
    const k = norm(r && r.name);
    if (k && boxes.length === 1) byName.set(k, boxes[0][0].toUpperCase() + boxes[0].slice(1));
  }
  return { byContact, byName };
}
function accountOf(chat, person, known, team) {
  if (chat.account) return chat.account;
  const mine = chat.messages.filter((m) => m.who === 'me').map((m) => m.text);
  const noted = known.byContact.get(str(person && person.zoho_id)) || [];
  for (const t of mine) {
    const k = norm(t).slice(0, 60);
    const hit = k.length >= 12 && noted.find((n) => n.text.includes(k));
    if (hit) return hit.who;
  }
  const only = [...new Set(noted.map((n) => n.who))];
  if (only.length === 1) return only[0];
  const box = known.byName.get(norm(chat.name)) || known.byName.get(norm(person && person.name));
  if (box) return box;
  const names = [...team.keys()].join('|');
  if (!names) return '';
  const signed = new RegExp(`(?:^|[\\n.!,?]\\s*)(${names})\\s*$`, 'i');
  for (const t of mine) { const m = signed.exec(t); if (m) return m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); }
  const greeted = new RegExp(`\\b(?:hi|hey|hello|dear|thanks|thank you)[ ,]+(${names})\\b`, 'i');
  for (const m of chat.messages) { const g = m.who === 'them' ? greeted.exec(m.text) : null; if (g) return g[1][0].toUpperCase() + g[1].slice(1).toLowerCase(); }
  return '';
}

/* ---------- the feed ----------
   `opts.notes`: the bot's conversation notes as Zoho returns them; `opts.nonZoho`: its list of people not in Zoho.
   Returns { feed, split }, `split` counting what was done. The last message of a block keeps the block's id, so a promise
   the bot tied to the chat still finds it; the others carry the id with their place in the block. */
/* Our side of a chat whose account is not known. `self`, so the page's lists of people leave it out, as they do the owner. */
export const NOBODY = 'li-our-side';
export function splitChats(feed, opts = {}) {
  const split = { chats: 0, messages: 0, ours: 0, theirs: 0, others: 0, repeats: 0, whose_unknown: 0, unread: 0 };
  if (!feed || !Array.isArray(feed.items)) return { feed, split };
  const people = Array.isArray(feed.people) ? feed.people : [];
  const person = new Map(people.map((p) => [p.id, p]));
  const team = new Map(); /* first name -> the teammate's id, a whole name before a bare one */
  const named = new Map(); /* full name -> the one person who has it */
  for (const p of people) {
    const k = norm(p.name); if (!k || /@/.test(str(p.name)) || p.id === NOBODY) continue;
    named.set(k, named.has(k) ? null : p.id);
    if (!OURS.has(p.rel)) continue;
    const f = k.split(' ')[0];
    if (!team.has(f) || (norm((person.get(team.get(f)) || {}).name).split(' ').length < 2 && k.includes(' '))) team.set(f, p.id);
  }
  const known = accountsFrom(opts.notes, opts.nonZoho);
  const items = []; const kept = new Map(); const alias = new Map(); let usedNobody = false; let touched = false;
  for (const it of feed.items) {
    const chat = it && it.src === 'linkedin' ? parseChat(it.text) : null;
    if (!chat) { items.push(it); continue; }
    split.chats += 1;
    if (!chat.messages.length) { split.unread += 1; items.push(it); continue; }
    touched = true;
    const pid = (((Array.isArray(it.p) ? it.p : []).find((x) => x[1] === 'sender') || (it.p || [])[0] || [])[0]) || null;
    const who = accountOf(chat, person.get(pid), known, team);
    const mine = team.get(norm(who)) || null;
    if (!mine) { if (chat.messages.some((m) => m.who === 'me')) split.whose_unknown += 1; }
    const scanned = Date.parse(it.at); const times = timesOf(chat.messages, Number.isFinite(scanned) ? scanned : Date.now(), chat.tz);
    const fresh = [];
    chat.messages.forEach((m, i) => {
      const key = [pid, m.who, m.name, m.day || '', norm(m.text).slice(0, 160)].join('|');
      if (kept.has(key)) { split.repeats += 1; alias.set(it.id, kept.get(key)); return; }
      fresh.push({ m, t: times[i], key });
    });
    fresh.forEach(({ m, t, key }, i) => {
      const id = i === fresh.length - 1 ? it.id : `${it.id}.${i + 1}`;
      const them = pid ? [[pid, 'to']] : []; let p; let text = m.text;
      if (m.who === 'me') { if (!mine) usedNobody = true; p = [[mine || NOBODY, 'sender'], ...them]; split.ours += 1; }
      else if (m.who === 'them' || (pid && norm(m.name) === norm((person.get(pid) || {}).name))) { p = pid ? [[pid, 'sender'], ...(mine ? [[mine, 'to']] : [])] : []; split.theirs += 1; }
      else {
        /* someone else in a group chat: a teammate by name, a person the bot knows by one name, or a stranger */
        const mate = team.get(norm(m.name).split(' ')[0]); const same = mate && norm((person.get(mate) || {}).name) === norm(m.name) ? mate : null;
        const other = same || named.get(norm(m.name)) || null;
        p = [...(other ? [[other, 'sender']] : []), ...them.filter((x) => x[0] !== other)];
        if (!other) text = `${m.name}: ${m.text}`;
        split.others += 1;
      }
      kept.set(key, id); split.messages += 1;
      /* `from` and `dir` say who wrote it as much as the roles do, and half the page goes by them */
      const from = (p.find((x) => x[1] === 'sender') || [])[0] || undefined;
      items.push({ ...it, id, at: new Date(t).toISOString(), dir: m.who === 'me' ? 'outbound' : 'inbound', from, p, text });
    });
  }
  if (!touched) return { feed, split };
  items.sort((a, b) => str(b.at).localeCompare(str(a.at))); /* newest first, as the feed comes */
  const ids = new Set(items.map((i) => i.id));
  const commitments = Array.isArray(feed.commitments) ? feed.commitments.map((c) => (c && c.iid && !ids.has(c.iid) && alias.has(c.iid) ? { ...c, iid: alias.get(c.iid) } : c)) : feed.commitments;
  const like = people.find((p) => OURS.has(p.rel)) || {};
  const blank = Object.fromEntries(Object.entries(like).map(([k, v]) => [k, Array.isArray(v) ? [] : null]));
  const stats = feed.stats && typeof feed.stats === 'object' ? { ...feed.stats, items: items.length, ...(feed.stats.by_source ? { by_source: { ...feed.stats.by_source, linkedin: items.filter((i) => i.src === 'linkedin').length } } : {}) } : feed.stats;
  return { feed: { ...feed, items, ...(commitments ? { commitments } : {}), people: usedNobody && !person.has(NOBODY) ? [...people, { ...blank, id: NOBODY, name: 'Our side', rel: 'self' }] : people, ...(stats ? { stats } : {}) }, split };
}
/* ---------- the one line per person ----------
   The bot's digest gives the newest conversation with each contact in one line. For a LinkedIn chat that line was the top
   of the block ("Chat with: ... LinkedIn headline of ..."), 452 of 1,242 lines on Dec 23, 2026. It is written again from
   the newest message itself, with who wrote it. `feed` is the one splitChats returned. */
const DAY_CT = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
export function digestLines(digest, feed) {
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const newest = new Map();
  for (const it of (feed && feed.items) || []) if (it && it.src === 'linkedin') for (const x of it.p || []) if (!newest.has(x[0])) newest.set(x[0], it);
  let fixed = 0;
  const rows = (digest || []).map((r) => {
    const it = r && r.last && r.last.linkedin ? newest.get(r.pid) : null;
    if (!it || /^\s*Chat with:/i.test(str(it.text))) return r;
    const out = { ...r, last: { ...r.last, linkedin: { at: it.at, dir: it.dir } } };
    if (/^linkedin \d{4}-\d\d-\d\d\b/i.test(str(r.line))) {
      const by = person.get(it.from); const w = str(it.text).replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      out.line = `LinkedIn ${DAY_CT.format(new Date(it.at))}${by ? `, ${str(by.name)}` : ''}: ${w.length > 22 ? w.slice(0, 22).join(' ') + '…' : w.join(' ')}`; fixed += 1;
    }
    return out;
  });
  return { digest: rows, fixed };
}

export const splitLine = (s) => `LinkedIn chats: ${s.chats} read into ${s.messages} messages, ${s.ours} from our side, ${s.theirs} from them and ${s.others} from others in a group (${s.repeats} repeats dropped, ${s.whose_unknown} chats where whose account it was is not known${s.unread ? `, ${s.unread} with nothing readable` : ''}).`;
