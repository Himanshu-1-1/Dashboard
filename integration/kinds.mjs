// The kinds of things the dashboard reads, and what every record of a kind goes through, whichever app it came from (Hemang,
// Dec 29, 2026: "some things will be same for from parent to child. Like for messages, any message that comes in may be
// processed in a certain manner, but how we get that message may be different").
//
//   record ── conversation ── email
//     │            └───────── message
//     ├────── call
//     ├────── meeting
//     ├────── note
//     └────── activity
//
// A kind has a parent (`of`), what a record must carry to be one (`needs`), and `steps`. A record goes through its parent's
// steps first and then its own, so a rule is written once, at the highest kind it holds for: who wrote it belongs to every
// conversation, an answer to an invitation to every email. How a record is got from an app is not decided here: that is the
// app's connector (integration/connectors/). Which kind an app brings is in artifact/apps.js, which the page reads too.
//
// Every record is written in one style, the bot's own:
//   id, src, kind, at (and end)   what it is, from which app, and when
//   p: [[person id, role], ...]   who took part: sender, to, cc, attendee
//   title, text, sum, img         the words, a summary, what was read from a picture
//   chat, ck, link                the chat it was written in, and the original
//   auto, crowd                   a system wrote it; it was said to a whole community
//
// A record that is right already passes through untouched, so running this twice changes nothing.
import { createRequire } from 'node:module';
import { namesItsSender } from './kinds/conversation.mjs';
import { answersAndNotices } from './kinds/email.mjs';
import { chatParties, whomItWentTo } from './kinds/message.mjs';

const A = createRequire(import.meta.url)('../artifact/apps.js');
const isTime = (v) => Number.isFinite(Date.parse(v));
const NEEDS = {
  id: (r) => Boolean(r.id),
  src: (r) => Boolean(r.src),
  at: (r) => (typeof r.at === 'number' ? Number.isFinite(r.at) : isTime(r.at)),
  who: (r) => Array.isArray(r.who) && r.who.length > 0,
};
export const KINDS = {
  record: { needs: ['id', 'src', 'at'] },
  conversation: { of: 'record', steps: [namesItsSender] },
  email: { of: 'conversation', steps: [answersAndNotices] },
  message: { of: 'conversation', steps: [whomItWentTo] },
  call: { of: 'record' },
  meeting: { of: 'record', needs: ['who'] },
  note: { of: 'record', needs: ['who'] },
  activity: { of: 'record' },
};
/* A kind and everything above it, the parent first. One nobody has described is a plain record. */
export const lineage = (kind) => { const out = []; for (let k = Object.prototype.hasOwnProperty.call(KINDS, kind) ? kind : 'record'; k; k = KINDS[k].of) out.unshift(k); return out; };
const memo = new Map();
const ruleOf = (kind) => {
  if (!memo.has(kind)) { const line = lineage(kind).map((k) => KINDS[k]); memo.set(kind, { needs: line.flatMap((k) => k.needs || []), steps: line.flatMap((k) => k.steps || []) }); }
  return memo.get(kind);
};
/* What a record lacks to be one of its kind: a list of names, empty when nothing. */
export const lacks = (r, kind = A.kindOf(r)) => (r && typeof r === 'object' ? ruleOf(kind).needs.filter((n) => !NEEDS[n](r)) : ['everything']);

/* The bot files a recording as a meeting and what somebody logged in the CRM as crm_activity. An app it reads before
   artifact/apps.js has a line for it keeps the kind the bot gave it, said our way. */
const OUR_WORD = { meeting: 'call', crm_activity: 'activity' };
const named = (it) => A.appOf(it).kind || OUR_WORD[it.kind] || (KINDS[it.kind] ? it.kind : 'record');

const OURS = new Set(['internal', 'self']);
/* The bot's history with every item in one style. Returns { feed, tidy, apps }: `tidy` counts what was done, and `apps` what
   each app brought and what of it could not be used, for the page's list of sources (artifact/health.js). */
export function tidyFeed(feed) {
  const tidy = { items: 0, senders: 0, answers: 0, answers_kept: 0, notices: 0, addressed: 0, crowd: 0, left_out: 0 }; const apps = {};
  if (!feed || !Array.isArray(feed.items)) return { feed, tidy, apps };
  tidy.items = feed.items.length;
  const ours = new Set((Array.isArray(feed.people) ? feed.people : []).filter((p) => p && OURS.has(p.rel)).map((p) => p.id));
  const ctx = { ours, tidy, chats: chatParties(feed.items, ours) };
  let touched = false; const items = [];
  for (const it of feed.items) {
    const kind = it ? named(it) : ''; const src = (it && it.src) || 'unknown'; const app = apps[src] || (apps[src] = { n: 0, bad: 0, newest: '' });
    if (!it || lacks(it, kind).length) { tidy.left_out += 1; app.bad += 1; touched = true; continue; }
    app.n += 1; if (it.at > app.newest) app.newest = it.at;
    let out = it.kind === kind ? it : { ...it, kind };
    for (const step of ruleOf(kind).steps) out = step(out, ctx);
    if (out !== it) touched = true;
    items.push(out);
  }
  return { feed: touched ? { ...feed, items } : feed, tidy, apps };
}
export const tidyLine = (t) => `The bot's history: ${t.senders} of ${t.items} items named their sender another way and now say it the usual way; ${t.answers} emails are answers to an invitation (${t.answers_kept} with words of their own, kept); ${t.notices} more are notices a system sent; ${t.addressed} chat messages of ours now name who they went to, and ${t.crowd} sit in community groups${t.left_out ? `; ${t.left_out} without an id, an app or a time were left out` : ''}.`;
