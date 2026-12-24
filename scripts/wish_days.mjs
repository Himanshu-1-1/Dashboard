/* Who has wished whom, and on which day, read from the bot's history (Dec 24, 2026; docs/notes/wishes.md).

   The Wishes tab needs three things no field in Zoho holds: who we have already wished this season (so nobody gets two),
   who wished us and is still waiting for an answer, and who keeps a festival, which is only ever known from having
   exchanged that wish with them. A birthday we wished someone on also tells the day of it.

   Only words between us and one person count: never a group, never an automatic reply (“we wish you a happy holiday
   season” from an out-of-office), and in a chat kept as a note (an export, or messages copied word for word from a
   screenshot) only the lines the person or our side wrote, on the day each was written. A birthday greeting that names somebody else (their child's) is left out.

   Rows: { z: Zoho contact id, k: occasion (artifact/wishes.js), d: Central-time day, by: 'us' | 'them', ch }, with ch ''
   when a note does not say where, and late: true on a belated birthday wish, whose day is not the birthday. No words are
   kept. Worked out in the lock step, so the rows exist only in the locked data. Node standard library only. */
import { ctDay, normName, OUR_REL } from './feed_derive.mjs';
import { bodyOf, stripSignature } from './mail_words.mjs';

const str = (v) => (v == null ? '' : String(v));
const NEAR = /ch?r?[iou]s?t?mas|x-?mas|holiday|new year|diwali|deewali|dee?pa?wali|dee?pa?vali|\bholi\b|thanks\s?giving|\beid\b|easter|birth\s?day|\bb-?day\b|happy returns|fourth of july|4th of july|independence day/i;
export const SAYS = {
  /* the way it is typed on a phone, too: “Merry Chrostmas” */
  christmas: /\b(?:merry|happy|blessed|joyful|joyous|wonderful|great|lovely|peaceful)\s+(?:ch?r?[iou]s?t?mas|x-?mas)\b|\b(?:happy|wonderful|joyful|joyous|safe|great|peaceful|gentle|restful|relaxing|blessed|lovely|warm)\s+holidays?\b/i,
  new_year: /\b(?:happy|wonderful|great|prosperous|blessed|successful|healthy|joyful)\s+(?:and\s+\w+\s+)?new year\b/i,
  thanksgiving: /\bhappy\s+thanks\s?giving\b/i,
  diwali: /\b(?:happy|shubh|blessed|joyous)\s+(?:diwali|deewali|dee?pa?wali|dee?pa?vali)\b|\b(?:diwali|deepavali)\s+(?:greetings|wishes)\b/i,
  holi: /\bhappy\s+holi\b|\bholi\s+(?:mubarak|hai|greetings|wishes)\b/i,
  eid: /\beid(?:\s+(?:al|ul)[\s-]\w+)?\s+mubarak\b|\bhappy\s+eid\b/i,
  easter: /\bhappy\s+easter\b/i,
  july4: /\bhappy\s+(?:4th|fourth)\b|\bhappy\s+(?:4th|fourth)\s+of\s+july\b|\bhappy\s+independence\s+day\b/i,
  birthday: /\bhappy\s+(?:belated\s+|early\s+)?(?:birth\s?day|b-?day)\b|\bmany\s+happy\s+returns\b/i,
};
const ABOUT_US = /\b(?:wish(?:ed|es|ing)?|told|sent|said)\s+(?:to\s+)?me\b[^.!?]{0,30}$/i; /* “the first person to wish me a happy birthday” */
const AWAY = /\bout of (?:the )?office\b|\bnon-urgent\b|\bautomatic reply\b|\bour offices? (?:is|are|will be) closed\b/i;
const CH = { linkedin: 'LinkedIn', m365_mail: 'Email', whatsapp: 'WhatsApp', telegram: 'Telegram' };
/* one line of a chat export kept as a note: “2026-11-08 13:05 UTC | A Name: the words” */
const LINE = /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC \| ([^:|\n]{2,60}): ([\s\S]*?)(?=\s*\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC \||$)/g;
/* one message copied into a note word for word: “A Name (Dec 23, 10:13 AM): "the words"”, one after the other */
const COPIED = /(?:^|[\s"”])(\p{Lu}[\p{L}.'’()-]*(?: [\p{L}.'’()-]+){0,4}) \((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})(?:, (?:(\d{4})|[^)]*))?\): ?["“]/gu;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* The messages of such a note: [{ who, day, words }]. A day without its year is the latest one not after the note; one that
   reads a day later than the note was written in India, and counts as the note's own day. */
export function copied(text, at) {
  const t = str(text); if (!/exact messages:/i.test(t)) return [];
  const noted = ctDay(at) || ''; if (!noted) return [];
  const heads = [...t.matchAll(COPIED)]; const y = Number(noted.slice(0, 4)); const soon = new Date(Date.parse(noted + 'T12:00:00Z') + 2 * 864e5).toISOString().slice(0, 10);
  return heads.map((m, i) => {
    const md = `${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}`; const d = m[4] ? `${m[4]}-${md}` : [`${y + 1}-${md}`, `${y}-${md}`].find((x) => x <= soon) || `${y - 1}-${md}`; const day = d > noted && d <= soon ? noted : d;
    const words = t.slice(m.index + m[0].length, i + 1 < heads.length ? heads[i + 1].index : t.length).replace(/["”]\s*(?:Logged from|Next:)[\s\S]*$/, '');
    return { who: m[1], day, words };
  });
}
/* who a birthday greeting names, when it names somebody: “Happy Birthday to Sam”, “Happy Birthday, Sam!” */
const NAMED = /(?:[Bb]irth\s?[Dd]ay|BIRTHDAY|[Bb]-?[Dd]ay)\s*,?\s*(?:to\s+)?(?:my\s+(?:dear\s+)?(?:friend|brother|sister)\s+)?([A-Z][\p{L}'’-]+)/u;
const CALLED = /^(?:sir|bhai|bhaiya|brother|bro|boss|buddy|dear|my|you|to|and|wishing|wish|hope|have|may|stay|enjoy|god|many|once|again|ji|madam|dr|mr|mrs|ms|thanks|thank|good)$/i;

export function wishDays(feed, match) {
  const person = new Map(((feed && feed.people) || []).map((p) => [p.id, p]));
  const ours = (pid) => { const p = person.get(pid); return Boolean(p && OUR_REL.has(p.rel)); };
  const team = new Set([...person.values()].filter((p) => OUR_REL.has(p.rel)).map((p) => normName(p.name)).filter(Boolean));
  const teamFirst = new Set([...team].map((n) => n.split(' ')[0]).filter((n) => n.length > 2));
  const nameOf = (pid) => normName((person.get(pid) || {}).name);
  const rows = new Map();
  const add = (pid, k, d, by, ch, late) => {
    const m = match.get(pid); if (!m || !d) return;
    const key = `${m.zid}|${k}|${d}|${by}`; const had = rows.get(key);
    if (!had || (!had.ch && ch)) rows.set(key, { z: str(m.zid), k, d, by, ch, ...(late ? { late: true } : {}) });
  };
  const read = (pid, by, words, day, ch) => {
    if (!NEAR.test(words) || AWAY.test(words)) return;
    for (const [k, re] of Object.entries(SAYS)) {
      const at = re.exec(words); if (!at) continue;
      if (k === 'birthday') {
        if (by !== 'us' || ABOUT_US.test(words.slice(0, at.index))) continue; /* a birthday wish from them is about one of us */
        const n = NAMED.exec(words); const own = nameOf(pid).split(' ');
        if (n && !CALLED.test(n[1]) && !own.some((w) => w && (w.startsWith(normName(n[1])) || normName(n[1]).startsWith(w)))) continue;
      }
      add(pid, k, day, by, ch, k === 'birthday' && /belated/i.test(at[0]));
    }
  };
  for (const it of (feed && feed.items) || []) {
    const text = str(it.text);
    if (it.crowd || it.auto || it.src === 'fireflies' || !NEAR.test(text)) continue;
    const parts = Array.isArray(it.p) ? it.p : [];
    const outside = [...new Set(parts.filter(([pid]) => person.has(pid) && !ours(pid)).map((x) => x[0]))];
    if (outside.length !== 1) continue; /* a note, a mail or a chat with several people is not a word to each of them */
    const pid = outside[0];
    if (it.src === 'zoho_activity') {
      const own = nameOf(pid); if (!own) continue;
      const side = (who) => { const n = normName(who); return n === own || (own.split(' ')[0] === n.split(' ')[0] && own.split(' ')[0].length > 2) ? 'them' : n === 'our side' || team.has(n) || teamFirst.has(n.split(' ')[0]) ? 'us' : ''; };
      const lines = [...text.matchAll(LINE)].map((l) => ({ who: l[3], words: l[4], day: ctDay(Date.parse(`${l[1]}T${l[2]}:00Z`)), ch: '' }));
      const by = /Logged from [^.]*?(LinkedIn|WhatsApp)/.exec(text); lines.push(...copied(text, it.at).map((l) => ({ ...l, ch: by ? by[1] : '' })));
      const alone = lines.every((l) => side(l.who) || /^unknown$/i.test(l.who)); /* nobody else writes in it: a chat between us and them */
      for (const l of lines) {
        const from = side(l.who); if (!from || (from === 'us' && !alone)) continue; /* in a group our words are to the group */
        read(pid, from, l.words.slice(0, 1200), l.day, l.ch);
      }
      continue;
    }
    const ch = CH[it.src]; if (!ch) continue;
    const sender = (parts.find((x) => x[1] === 'sender') || [])[0] || it.from || null; if (!sender) continue;
    const words = it.src === 'm365_mail' ? stripSignature(bodyOf(text)) : text;
    read(pid, ours(sender) ? 'us' : 'them', words.slice(0, 4000), ctDay(it.at), ch);
  }
  return [...rows.values()].sort((a, b) => a.z.localeCompare(b.z) || a.d.localeCompare(b.d) || a.k.localeCompare(b.k) || a.by.localeCompare(b.by));
}
