/* Who has wished whom, and on which day, read from the bot's history (Dec 24, 2026; docs/notes/wishes.md).

   The Wishes tab needs three things no field in Zoho holds: who we have already wished this season (so nobody gets two),
   who wished us and is still waiting for an answer, and who keeps a festival, which is only ever known from having
   exchanged that wish with them. A birthday we wished someone on also tells the day of it.

   Only words between us and one person count: never a group, never an automatic reply (“we wish you a happy holiday
   season” from an out-of-office), and in a chat export kept as a note only the lines the person or our side wrote,
   on the day each was written. A birthday greeting that names somebody else (their child's) is left out.

   Rows: { z: Zoho contact id, k: occasion (artifact/wishes.js), d: Central-time day, by: 'us' | 'them', ch }, with ch ''
   when a note does not say where, and late: true on a belated birthday wish, whose day is not the birthday. No words are
   kept. Worked out in the lock step, so the rows exist only in the locked data. Node standard library only. */
import { ctDay, normName, OUR_REL } from './feed_derive.mjs';
import { bodyOf, stripSignature } from './mail_words.mjs';

const str = (v) => (v == null ? '' : String(v));
const NEAR = /christmas|x-?mas|holiday|new year|diwali|deewali|dee?pa?wali|dee?pa?vali|\bholi\b|thanks\s?giving|\beid\b|easter|birth\s?day|\bb-?day\b|happy returns|fourth of july|4th of july|independence day/i;
export const SAYS = {
  christmas: /\b(?:merry|happy|blessed|joyful|joyous|wonderful|great|lovely)\s+(?:christmas|x-?mas)\b|\b(?:happy|wonderful|joyful|joyous|safe|great)\s+holidays?\b/i,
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
      const lines = [...text.matchAll(LINE)]; if (!lines.length) continue;
      const own = nameOf(pid); if (!own) continue;
      const side = (who) => { const n = normName(who); return n === own || (own.split(' ')[0] === n.split(' ')[0] && own.split(' ')[0].length > 2) ? 'them' : team.has(n) || teamFirst.has(n.split(' ')[0]) ? 'us' : ''; };
      const alone = lines.every((l) => side(l[3])); /* nobody else writes in it: a chat between us and them */
      for (const l of lines) {
        const by = side(l[3]); if (!by || (by === 'us' && !alone)) continue; /* in a group our words are to the group */
        read(pid, by, l[4].slice(0, 1200), ctDay(Date.parse(`${l[1]}T${l[2]}:00Z`)), '');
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
