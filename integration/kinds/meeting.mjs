// What a meeting's own title says, whichever calendar or CRM it is on (integration/kinds.mjs).
import { str } from '../common.mjs';

const CANCELLED = /^\s*cancell?ed:\s*/i;
const IN_PERSON = /\bin[\s-]person\b/i;
const NOT_IN_PERSON = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
const INTERNAL = /^\s*internal\b|\b(?:stand-?up|team sync|internal (?:call|meeting|review|sync))\b/i;

/* Outlook puts a Teams link on every invite, so a link says nothing about where people met (Dec 14, 2026: a meeting titled
   "In Person ..." counted as online; one teammate did join it from Teams). The title is the team's own word for it. */
export const saysInPerson = (title) => IN_PERSON.test(str(title)) && !NOT_IN_PERSON.test(str(title));
export const saysInternal = (title) => INTERNAL.test(str(title));
/* a cancelled entry: its calendar says so, or renamed it "Canceled: ..." */
export const isOff = (m) => m.cancelled === true || m.cancelled === 'true' || CANCELLED.test(str(m.title));
export const plainTitle = (t) => str(t).replace(CANCELLED, '');
/* the same for every copy and every answer to it, so copies in several mailboxes are one meeting */
export const titleKey = (t) => plainTitle(t).replace(/^\s*(?:fw|fwd|re):\s*/i, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* More people from outside than this and it is an event, not a meeting with each of them. */
export const MAX_GUESTS = 6;
