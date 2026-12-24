/* A message written on the spot (Hemang, Dec 24, 2026: "Up to 200 but they shouldn't be repeated and the messages should be
   drafted based on priority"). The daily job writes for the people someone is due to write to first
   (scripts/draft_order.mjs). For anyone else a teammate asks for one on the dashboard, and gets it with the same voice, the
   same guide for the channel and the same checks as the daily ones (scripts/draft_check.mjs), from everything on record.

   The page says who it goes to, on which channel and from which teammate, and sends their record; this file holds what
   Claude is told and what is done with the answer. Nothing is sent from here, and nothing of the record is kept. */
import { examplesFor, styleFor, voiceOf, VOICE } from './voice.mjs';
import { checkLine, fixRequest, moneyLine, problems, says, tellSender } from '../scripts/draft_check.mjs';

const str = (v) => (v == null ? '' : String(v));
export const WAYS = ['LinkedIn', 'Email', 'WhatsApp', 'Text', 'Telegram'];
export const SENDERS = Object.keys(VOICE);
const BY = { Email: 'by email', Text: 'by text message' };
const byWay = (c) => BY[c] || `on ${c}`;

/* How the log names a message written here: "LinkedIn from Mack". The daily job reads it back (backend/learn.js). */
export const asWritten = (d) => `${d.channel} from ${d.from}`;
export function readAsWritten(text) {
  const m = /^([A-Za-z]+) from ([A-Za-z]+)/.exec(str(text));
  return m && WAYS.includes(m[1]) ? { channel: m[1], from: m[2] } : { channel: '', from: '' };
}

export const writeTask = (d) => {
  const email = d.channel === 'Email';
  return `Task: write the next message from one of our people to one person outside the team, so that the teammate can copy it, send it and mean it. It goes ${byWay(d.channel)} from ${d.from} to ${str(d.name) || 'the person in the records'}${str(d.first) ? `, who goes by ${str(d.first)}` : ''}. The reader should feel that someone who remembers them sat down and wrote to them.
<sender>
${voiceOf(d.from, d.channel)}
</sender>

First work out where things stand between us: the last thing each side said and when, what is open, what was agreed, what is booked. The facts at the top of the record are right; where an older conversation says otherwise, the facts win. Look up what matters and is cut short. Then write the one message that is due, the first of these that fits:
- What the teammate asked for, when they said more than to write the next message.
- A message of theirs with no answer from us: answer it, every point the records let you answer.
- A meeting that is booked and has not happened yet: the message is about it. Never thank them for it.
- A meeting or a call just held, with nothing sent since: one specific thing they said there that matters, what was agreed, and the next step with who does it.
- Something our side said it would do: hand it over, or say where it stands.
- A conversation that is going on: continue it with something that helps them move, never a reminder that they have not replied.
- A conversation that went quiet months ago: say plainly that it has been a while, name what you last talked about as something from then, and ask where it stands now.
- Nothing on record with them: say in one sentence why you are writing to them in particular, from what the records show, then ask one easy question about their work.

What may be in it:
- Only what the records show. Never invent a result, a price, a date, a meeting, a name, a reason or a commitment. When two records disagree, or do not say whether a thing was done, leave it out and write about what is certain.
- How old a thing is decides how you write about it. What was said in the last 30 days can be continued. Anything older is told as something from then, with its month, and never as still going on. Anything planned for a day that has gone by is past.
- When the next move is theirs (they said they will come back, they asked for time), do not ask for a call and do not press.
- Never say again what our side already sent them, not even one sentence of it.
- Never say that something is ready, finished, sent or done unless a record says so.
- A price, a rate or a share only when it is already in writing between us. What was only said on a call is "what we discussed", with no figure.
- The record also holds what is ours alone: Priority, campaigns, tasks, grades, scores, our notes, our team's Telegram. Use it to understand, and never put any of it in the message.
- Be as formal or informal as they are with us.
How it should read ${email ? 'as an email' : d.channel === 'Text' ? 'as a text message' : 'on ' + d.channel}:
${styleFor(d.channel)}

${examplesFor(d.channel)}

Reply in exactly this form and nothing else:
<message>
the message, ready to copy${email ? '. The first line is "Subject: " and the subject, then a blank line, then the email. When it goes on with the latest email thread between you, the subject is that thread\'s own title with "Re: " in front' : ''}
</message>
<offer>when the message offers or promises something on our behalf, the exact sentence from the records that shows we said we would; otherwise nothing</offer>
<note>one line for the sender, in at most 30 words, and most of the time nothing. It is for three things only: a question of theirs that the records do not answer; a document the message says is attached, named so that the sender can attach it; a choice only the sender can make. Whatever you would ask the sender to check or confirm is something you are not sure of: take it out of the message instead</note>`;
};

/* What the page says about the person, held to a shape. Null when it cannot be written as asked. */
export function readTarget(d) {
  const x = d && typeof d === 'object' ? d : {};
  const channel = WAYS.includes(str(x.channel)) ? str(x.channel) : '';
  const from = SENDERS.find((n) => n.toLowerCase() === str(x.from).trim().toLowerCase()) || '';
  if (!channel || !from) return null;
  return { zid: str(x.zid), name: str(x.name).slice(0, 120), first: str(x.first).slice(0, 60), channel, from, known: x.known === true, met: x.met === true,
    before: (Array.isArray(x.before) ? x.before : []).map((t) => str(t).slice(0, 2500)).filter((t) => t.trim()).slice(0, 8) };
}

const tag = (text, name) => { const m = new RegExp(`<${name}>\\s*([\\s\\S]*?)\\s*</${name}>`, 'i').exec(str(text)); return m ? m[1].trim() : ''; };
const none = (v) => (/^(?:\(?(?:empty|none|nothing|n\/a)\)?\.?|-)$/i.test(v) ? '' : v);
const SUBJECT = /^\s*subject:[ \t]*([^\n]*)\n+/i;
/* The answer, taken apart: the subject on its own, the message without it. `dashes` is the house rule on dashes. */
export function readWritten(text, d, dashes) {
  const whole = dashes(tag(text, 'message')).trim(); const m = SUBJECT.exec(whole);
  const subject = m ? m[1].trim() : '';
  return { subject, message: (m ? whole.slice(m[0].length) : whole).trim(), offer: none(tag(text, 'offer')).replace(/^["“]|["”]$/g, '').trim(), note: none(dashes(tag(text, 'note')).trim()).slice(0, 400), thread: d.channel === 'Email' && /^re:/i.test(subject) };
}
export function faultsOf(w, d, records) {
  return problems({ message: w.message, subject: w.subject, channel: d.channel, from: d.from, known: d.known, met: d.met, records, before: d.before, inThread: w.thread, check: w.note, to: d.first, offerOk: says(records, w.offer) });
}
const FORM = 'For this answer reply in the same form as before: <message>, <offer> and <note>, and nothing else.';
export const askAgain = (faults, w) => fixRequest(faults, w, FORM).trim();
const weigh = (list) => list.reduce((n, f) => n + (f.hard ? 10 : 1), 0);
export const better = (a, b) => weigh(a) < weigh(b);
/* What the page shows under it: what is still wrong, a figure to stand behind, and what only the sender can settle. */
export const tellOf = (w, left) => [tellSender(left), left.some((f) => f.k === 'amount') ? '' : moneyLine(w.message), checkLine(w.note)].filter(Boolean).join(' ');
export const wholeOf = (w) => (w.subject ? `Subject: ${w.subject}\n\n` : '') + w.message;
