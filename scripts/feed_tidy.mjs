// The Chief of Staff bot's history in one shape, before anything reads it (Hemang, Dec 23, 2026: "This list never got
// updated", of Today's queue). Pure functions, Node standard library; tests/feed-tidy.test.mjs on made-up mail. Three
// faults sat under every list that asks who wrote last:
//
// 1. Who sent it. The bot names a sender in three ways: a person with the role `sender`, a person with the role `from`,
//    or only the item's own `from`. Some readers knew the first alone, and that is how most of their mail comes and how
//    most of ours does not: in December, 673 of the 1,089 emails our side sent had no `sender`. To the daily drafts job and
//    to Founder Network Today those emails were nobody's, so a thread we had answered read as waiting on us. Every item
//    leaves here with its sender in the role `sender`.
//
// 2. Answers to an invitation. When someone accepts or declines, their calendar sends a mail in their name. Outlook's has
//    no words in it and was already read as contact, not a message; Google's says "Dana Reyes has accepted this invitation.
//    When ... Where ..." and read as an email waiting on our reply. The words a person added to their answer are kept and
//    the rest goes, so an answer with nothing added has no text, like Outlook's. Other notices a system sends in someone's
//    name (an automatic reply, an invitation, a cancellation, a booking tool's reminder) keep their text and carry `auto`:
//    they are not messages to answer.
//
// 3. Who a WhatsApp message went to. The bot names who wrote it and nobody else, so our half of every chat belonged to no
//    one: 666 one-to-one messages of ours in December, none of them tied to the person they were sent to. A message of ours
//    now names whoever writes in that chat: the one other person of a one-to-one chat, the partner or client of a small
//    group. A group where many people from outside write (CROWD) is a community, not a conversation with each of them,
//    and its messages carry `crowd`.
//
// An item that is right already passes through untouched, so running this twice changes nothing.

const str = (v) => (v == null ? '' : String(v));
const OURS = new Set(['internal', 'self']);

/* ---------- who sent it ---------- */
export const senderOf = (it) => {
  const p = Array.isArray(it && it.p) ? it.p : [];
  return (p.find((x) => x && x[1] === 'sender') || p.find((x) => x && x[1] === 'from') || [])[0] || (it && it.from) || null;
};
function withSender(it) {
  const p = Array.isArray(it.p) ? it.p : [];
  if (it.src === 'fireflies' || p.some((x) => x && x[1] === 'sender')) return null;
  const by = senderOf(it);
  if (!by) return null;
  /* someone copied on their own message is its sender, once */
  return [[by, 'sender'], ...p.filter((x) => x && x[0] !== by)];
}

/* ---------- answers to an invitation ---------- */
const RESPONSE = /^\s*(?:accepted|declined|tentative(?:ly accepted)?|new time propos(?:ed|al))\s*:/i;
const NOTICE = /^\s*(?:auto(?:matic)?[- ]?reply\b|out of (?:the )?office\b|(?:updated )?invitation\s*:|cancell?ed(?: event)?\s*:|appointment cancell?ed\b|you booked a meeting\b|meeting forward notification\b|(?:a |your )?(?:meeting )?reminder (?:for|about|of) (?:our|your|the) (?:upcoming )?(?:meeting|call|appointment)\s*$)/i;
/* "Dana Reyes has accepted this invitation", "... has replied "Maybe" to this invitation", "... has accepted the event" */
const STOCK = /\bhas (?:accepted|declined|tentatively accepted|replied\s+["“']?\w+["”']?\s+to)\s+(?:this|the|your)\s+(?:invitation|event|meeting|appointment)\b/i;
const NOTE = /\bwith (?:this|a) note\s*:?\s*["“]([\s\S]*?)["”]\s*(?:\n|$)/i;
/* what a mail program puts under someone's words: a disclaimer, the meeting's join block, an earlier mail, a phone's line */
const TAIL = /(?:^|\n)\s*[*_>]*\s*(?:disclaimer\b|confidential(?:ity)?(?:\s+notice)?\s*[:.]|this (?:e-?mail|message|communication)\b[^\n]{0,80}\b(?:confidential|intended|privileged)|_{6,}|-{3,}\s*original|from:\s|sent from my |get outlook for |microsoft teams (?:meeting|need help)|join (?:zoom|microsoft teams|with google)|when\s*[:\n]|where\s*[:\n])[\s\S]*$/i;
const PICTURE = /\[(?:cid:|[^\]\n]{0,80}\b(?:logo|image)\b)[^\]]*\]/gi;
const LINK = /<?\bhttps?:\/\/[^\s<>]+>?/gi;

/* The words a person added to their answer to an invitation: '' when there are none, null when the mail is no such answer. */
export function addedWords(title, text) {
  if (!RESPONSE.test(str(title))) return null;
  const body = str(text).replace(/\r\n?/g, '\n').trim();
  if (!body) return '';
  const note = NOTE.exec(body);
  if (note) return note[1].trim();
  if (STOCK.test(body) || RESPONSE.test(body)) return ''; /* the stock sentence, or the title said again */
  const own = body.replace(PICTURE, ' ').replace(LINK, ' ').replace(TAIL, '').replace(/[ \t]+/g, ' ').trim();
  return (own.match(/[\p{L}\p{N}]+/gu) || []).length < 2 ? '' : own;
}
export const isNotice = (title) => NOTICE.test(str(title));

/* ---------- who a WhatsApp message went to ----------
   Keyed by the feed's own id for a chat (`ck`); `chat` is its title where the bot has one, else the phone's own name for
   it. In a one-to-one chat everyone from outside is the one person there, however many records the bot holds of them. In a
   group our messages are for the (at most three) people from outside who write there most, never for someone who said two
   things in two thousand: that is a group of our own they happen to sit in. */
const ONE_TO_ONE = /@(?:s\.whatsapp\.net|lid|c\.us)$/i;
export const CROWD = { writers: 5, regular: 3 }; /* more people from outside than this and it is a community */
const REGULAR = 0.03; const BARELY = 0.01; const TO = 3;
const chatKey = (it) => str(it.ck) || str(it.chat);
export function chatParties(items, ours) {
  const chats = new Map();
  for (const it of items || []) {
    if (!it || it.src !== 'whatsapp' || !chatKey(it)) continue;
    const k = chatKey(it);
    let c = chats.get(k); if (!c) { c = { n: 0, one: false, by: new Map() }; chats.set(k, c); }
    const s = senderOf(it); c.n += 1;
    if (ONE_TO_ONE.test(str(it.chat))) c.one = true;
    if (s && !ours.has(s)) c.by.set(s, (c.by.get(s) || 0) + 1);
  }
  const out = new Map();
  for (const [k, c] of chats) {
    const by = [...c.by].sort((x, y) => y[1] - x[1]);
    if (!c.one && (by.length > CROWD.writers || by.filter(([, n]) => n / c.n >= REGULAR).length > CROWD.regular)) { out.set(k, { crowd: true, to: [] }); continue; }
    out.set(k, { crowd: false, to: by.filter(([, n]) => c.one || n / c.n >= BARELY).slice(0, TO).map(([pid]) => pid) });
  }
  return out;
}

/* The name of the group a message was written in, or '' in a one-to-one chat. An imported chat carries its title and not
   whether it is a group, so a title naming two sides ("Northwind & Tech Transpire") is read as one. */
export function groupName(it, names) {
  const chat = str(it && it.chat); const name = str((names || {})[str(it && it.ck)]) || (/@/.test(chat) ? '' : chat);
  if (/@g\.us$/i.test(chat)) return name || 'a WhatsApp group';
  return !/@/.test(chat) && /&|,|\band\b/i.test(chat) ? name : '';
}

/* ---------- the feed ----------
   Returns { feed, tidy }, `tidy` counting what was done. Our own side's notices are left to the reader (isOurNotice in
   feed_derive.mjs): telling one needs the titles on the team calendars. */
export function tidyFeed(feed) {
  const tidy = { items: 0, senders: 0, answers: 0, answers_kept: 0, notices: 0, addressed: 0, crowd: 0 };
  if (!feed || !Array.isArray(feed.items)) return { feed, tidy };
  tidy.items = feed.items.length;
  const ours = new Set((Array.isArray(feed.people) ? feed.people : []).filter((p) => p && OURS.has(p.rel)).map((p) => p.id));
  const chats = chatParties(feed.items, ours);
  let touched = false;
  const items = feed.items.map((it) => {
    if (!it) return it;
    let out = it;
    const p = withSender(it);
    if (p) { out = { ...out, p }; tidy.senders += 1; }
    if (it.src === 'm365_mail') {
      const said = addedWords(it.title, it.text);
      if (said != null) {
        tidy.answers += 1; if (said) tidy.answers_kept += 1;
        if (said !== str(it.text)) out = { ...out, text: said };
      } else if (!it.auto && isNotice(it.title) && !ours.has(senderOf(out))) { out = { ...out, auto: true }; tidy.notices += 1; }
    }
    if (it.src === 'whatsapp') {
      const c = chats.get(chatKey(it));
      if (c && c.crowd) { tidy.crowd += 1; if (!it.crowd) out = { ...out, crowd: true }; }
      else if (c && c.to.length && ours.has(senderOf(out))) {
        const have = new Set((Array.isArray(out.p) ? out.p : []).map((x) => x[0]));
        const to = c.to.filter((pid) => !have.has(pid));
        if (to.length) { out = { ...out, p: [...(Array.isArray(out.p) ? out.p : []), ...to.map((pid) => [pid, 'to'])] }; tidy.addressed += 1; }
      }
    }
    if (out !== it) touched = true;
    return out;
  });
  return { feed: touched ? { ...feed, items } : feed, tidy };
}
export const tidyLine = (t) => `The bot's history: ${t.senders} of ${t.items} items named their sender another way and now say it the usual way; ${t.answers} emails are answers to an invitation (${t.answers_kept} with words of their own, kept); ${t.notices} more are notices a system sent; ${t.addressed} WhatsApp messages of ours now name who they went to, and ${t.crowd} sit in community groups.`;
