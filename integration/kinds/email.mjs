// What every email goes through, whichever mailbox it came from (integration/kinds.mjs).
//
// When someone accepts or declines an invitation, their calendar sends a mail in their name. Outlook's has no words in it and
// was already read as contact, not a message; Google's says "Dana Reyes has accepted this invitation. When ... Where ..." and
// read as an email waiting on our reply. The words a person added to their answer are kept and the rest goes, so an answer
// with nothing added has no text, like Outlook's. Other notices a system sends in someone's name (an automatic reply, an
// invitation, a cancellation, a booking tool's reminder) keep their text and carry `auto`: they are not messages to answer.
// Our own side's notices are left to the reader (isNoticeMail in scripts/feed_derive.mjs): telling one needs the titles on
// the team calendars.
import { senderOf } from './conversation.mjs';

const str = (v) => (v == null ? '' : String(v));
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

export function answersAndNotices(it, { ours, tidy }) {
  const said = addedWords(it.title, it.text);
  if (said != null) {
    tidy.answers += 1; if (said) tidy.answers_kept += 1;
    return said === str(it.text) ? it : { ...it, text: said };
  }
  if (it.auto || !isNotice(it.title) || ours.has(senderOf(it))) return it;
  tidy.notices += 1;
  return { ...it, auto: true };
}
