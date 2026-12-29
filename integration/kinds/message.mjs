// What every chat message goes through, whichever app it came from (integration/kinds.mjs).
//
// A chat says who wrote a message and nobody else, so our half of every chat belonged to no one: 666 one-to-one WhatsApp
// messages of ours in December 2026, none of them tied to the person they were sent to. A message of ours now names whoever
// writes in that chat: the one other person of a one-to-one chat, the partner or client of a small group. A group where many
// people from outside write (CROWD) is a community, not a conversation with each of them, and its messages carry `crowd`.
// Left out: an app only our own people use (`inside: 'only'` in artifact/apps.js), and an item with no chat of its own (a
// LinkedIn message already names both sides, integration/connectors/linkedin.mjs).
//
// Chats are kept by the feed's own id for one (`ck`); `chat` is its title where the bot has one, else the phone's own name for
// it. In a one-to-one chat everyone from outside is the one person there, however many records the bot holds of them. In a
// group our messages are for the (at most three) people from outside who write there most, never for someone who said two
// things in two thousand: that is a group of our own they happen to sit in.
import { createRequire } from 'node:module';
import { senderOf } from './conversation.mjs';

const A = createRequire(import.meta.url)('../../artifact/apps.js');
const str = (v) => (v == null ? '' : String(v));
const ONE_TO_ONE = /@(?:s\.whatsapp\.net|lid|c\.us)$/i;
export const CROWD = { writers: 5, regular: 3 }; /* more people from outside than this and it is a community */
const REGULAR = 0.03; const BARELY = 0.01; const TO = 3;
const chatKey = (it) => str(it.ck) || str(it.chat);
const inChat = (it) => Boolean(it) && A.message(it) && !A.insideOnly(it) && Boolean(chatKey(it));

export function chatParties(items, ours) {
  const chats = new Map();
  for (const it of items || []) {
    if (!inChat(it)) continue;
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
  if (!inChat(it)) return '';
  const chat = str(it.chat); const name = str((names || {})[str(it.ck)]) || (/@/.test(chat) ? '' : chat);
  if (/@g\.us$/i.test(chat)) return name || `a ${A.name(it)} group`;
  return !/@/.test(chat) && /&|,|\band\b/i.test(chat) ? name : '';
}

export function whomItWentTo(it, { ours, chats, tidy }) {
  const c = inChat(it) ? chats.get(chatKey(it)) : null;
  if (!c) return it;
  if (c.crowd) { tidy.crowd += 1; return it.crowd ? it : { ...it, crowd: true }; }
  if (!c.to.length || !ours.has(senderOf(it))) return it;
  const p = Array.isArray(it.p) ? it.p : [];
  const have = new Set(p.map((x) => x[0]));
  const to = c.to.filter((pid) => !have.has(pid));
  if (!to.length) return it;
  tidy.addressed += 1;
  return { ...it, p: [...p, ...to.map((pid) => [pid, 'to'])] };
}
