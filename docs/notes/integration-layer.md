# The integration layer: every source in one style

Files: `integration/kinds.mjs`, `integration/kinds/conversation.mjs`, `integration/kinds/email.mjs`, `integration/kinds/message.mjs`, `integration/kinds/call.mjs`, `integration/kinds/meeting.mjs`, `integration/connectors/linkedin.mjs`, `integration/connectors/outlook_calendar.mjs`, `integration/connectors/zoho_meetings.mjs`, `integration/connectors/fireflies_calls.mjs`, `integration/connectors/bot_notes.mjs`, `integration/meetings.mjs`, `integration/open.mjs`, `integration/people.mjs`, `integration/match.mjs`, `integration/common.mjs`, `integration/merged_contacts.json`, `artifact/apps.js`, `artifact/meetings.js`

Tests: `tests/meetings.test.mjs`, `tests/feed-tidy.test.mjs`, `tests/one-person.test.mjs`, `tests/li-chat.test.mjs`, `tests/feed-derive.test.mjs`

**How it stands** (Dec 29, 2026)

- A **connector** (`integration/connectors/`) turns what one app sends into our records and does nothing else. Everything after that is written once, for the **kind** of thing a record is, and never asks which app it came from.
- Kinds have parents. A record goes through its parent's steps first and then its own (`integration/kinds.mjs`): a record is a conversation (an email or a message), a call, a meeting, a note or an activity in the CRM.
- `artifact/apps.js` has one line an app: what kind it brings, its name, whether our own team talks to each other there, and what its word about a meeting is worth. The page, the build and the jobs read it. Outside the connectors never compare `it.src` with an app's name: ask `CC_APPS.email(it)`, `message`, `call`, `withThem`, `say`.
- Every meeting is one row of the dataset `all_meetings` (`integration/meetings.mjs`), with each app's own word beside the others. What counts as held is worked out from it in one place on the page, `artifact/meetings.js`.
- Through the layer: conversations (Outlook mail, WhatsApp, Telegram, LinkedIn chats, Fireflies calls, what somebody logged in Zoho) and meetings (the team calendars, Zoho, Fireflies, the conversation notes).
- Not through it yet, in the order to move them: the daily jobs' own lists of meetings and Box Byte's (`bb_meet.mjs`), the Founder Network's timeline of older calls, tasks, documents to sign, people and companies, hours and money.
- A record that lacks what its kind needs is left out and counted, and Data health names the app. A connector that fails costs its own records only. A build that cannot make the list of meetings publishes nothing, since without it everybody we have met would stand as someone to ask for a first meeting.

**To add a source**: a line in `artifact/apps.js`; a file in `integration/connectors/` with `app`, `takes` (the names of what it reads) and `read(raw, ctx)`, which returns records in the style below; its name in `CONNECTORS` (`integration/meetings.mjs`) when it brings meetings or calls; a made-up fixture in the tests. A new kind also needs its line in `KINDS`. Nothing else changes: `tests/meetings.test.mjs` adds a made-up calendar and a made-up recorder that way, and `tests/feed-tidy.test.mjs` a second mail app and a second chat app.

**Also changed by**

- [A contact merged away in Zoho, and one record per person](chief-of-staff-feed.md#a-contact-merged-away-in-zoho-and-one-record-per-person): how two records of one person become one
- [One meeting rule and one count on every tab](meetings-and-briefs.md#one-meeting-rule-and-one-count-on-every-tab): the rule itself

Oldest first below; where two entries disagree, the newer one stands.

## A system between the sources and the dashboard

**Asked** (Hemang, Dec 29, 2026, IST). 2:21 PM: "I wanted to start thinking of this as a platform. What I mean by that is in like a proper integration platform included in this. So any data source that we include needs to have certain number of things ... the storage that we do on our side will be a certain way. However, any number of data sources needs to be matched to that. So we need a system in between that. So that you convert the data from, let's say, Gmail and Outlook to emails, and from WhatsApp messages and normal messages or text messages to messages." 2:23 PM: "this will probably have some sort of like Inheritance. So some things will be same for from parent to child. Like for messages, any message that comes in may be processed in a certain manner, but how we get that message may be different." 3:32 PM: "What about other sources? It can be WhatsApp, like fireflies and like meeting notes ... I want to make it so that each and every source that we have goes through that integration layer first before being integrated with ... the data that the dashboard uses. And the dashboard uses a single point, like single type of data or single style of data." 9:24 PM, with that message attached: "What happened with this?" and "Go ahead".

**What it was.** The Chief of Staff bot has read its apps through connectors of one shape since the start, but what reached the dashboard was asked for by app: the page and the jobs named an app in 127 places in 22 files, 36 of them Outlook's mail, so a second mailbox app would have meant 36 changes. LinkedIn chats, the last app to arrive, had never reached three of the places that show messages. Meetings were worse: the build sent them as 14 lists made from what three apps hold, and a dozen files of the page each put one meeting together in their own way.

**One style.** Every record says the same things in the same words: `id`, `src` (the app), `kind`, `at` and `end`; `p`, who took part and as what (sender, to, cc, attendee); `title`, `text`, `sum`; `chat`, `ck` and `link`; `auto` when a system wrote it, `crowd` when it was said to a whole community. It is the bot's own style, so its history needed no conversion beyond the names of two kinds (`crm_activity` is `activity`, and a recording is a `call`, not a `meeting`).

**Kinds and their parents** (`KINDS`). `needs` is what a record must carry: every record an id, an app and a time; a meeting or a note somebody it is with. `steps` is what is done to it, the parent's first:

| Kind | Parent | What is done to it, whichever app it came from |
|---|---|---|
| conversation | record | It names who sent it, in one way (`kinds/conversation.mjs`) |
| email | conversation | An answer to an invitation keeps only the words a person added; a notice a system sent says so (`kinds/email.mjs`) |
| message | conversation | One of ours names whom it went to; a community is told from a conversation (`kinds/message.mjs`) |
| call | record | How long it ran, who from outside was on it, and whether anybody came (`kinds/call.mjs`) |
| meeting | record | What its title says of it: in person, internal, called off (`kinds/meeting.mjs`) |
| note, activity | record | Nothing of their own yet |

**Where things went.** `scripts/feed_tidy.mjs` is `integration/kinds.mjs` and the three files under it, `scripts/li_chat.mjs` is the LinkedIn connector, `scripts/open_feed.mjs` is `integration/open.mjs`, `scripts/one_person.mjs` is `integration/people.mjs`, and the matching of people came out of `scripts/feed_derive.mjs` into `integration/match.mjs`. Every job that opens the history goes through them as before.

**What a person sees differently** because the page now asks for a kind and not for an app: LinkedIn messages show on a provider's page and in the partner view beside the other channels, and the Chief of Staff tab counts them in its line of sources.

**The cost of the change**: none. The seven jobs that ask Claude were run on main and on the branch against a stand-in, on one made-up history of 700 items from all six apps: 361 requests each, the same word for word, so nothing already written is written again.

**Undo**: the merge as a whole. The files moved, so a part of it cannot be dropped alone.

## One list of meetings

**What it replaces.** `b2b_meetings`, `meetings` and `fn_events` from Zoho; `b2b_cal`, `cal_all`, `meet_days` and `cal_inperson` from the calendars; `b2b_ff`, `ff_summaries`, `call_days` and `call_solo` from the recordings; and the days a note tells of. On Dec 29, 2026, 425 of the 830 days we met somebody were seen by more than one app, each kept in its own list. The build no longer writes the lists it worked out itself, and leaves the ones only the page's meeting rule read out of the data. `meetings`, `fn_events` and `ff_summaries` still go out for what else reads them.

**One row a meeting**: `{ id, at, end, title, mode, place, internal, series, z, people, n, seen }`. `z` is every Zoho Contact on it. `seen` holds one entry an app: a calendar says whose calendars it is on and whether every copy was cancelled (`off`); Zoho its id, its status and whether somebody marked it Completed (`done`); a recording how long it ran, who did not come by what is said on it (`solo`) and its ids; a note whether the meeting was missed. In each entry `z` is the people it counts for, and `also` the people on it that it does not count for, such as the guests of a webinar.

**When two records are one meeting**: the same person or the same title within 15 minutes, or a recording that starts while the calendar says the two are meeting. A note belongs to a person and a day.

**What goes out.** A title only when a Zoho Contact is on the meeting, since the calendars also hold private entries. A meeting nobody from Zoho is on goes out from 3 days back to 14 ahead, with who is on it and no title. The log of the build prints numbers only.

**Checked on the live data** (Dec 29, 2026, 10:07 PM IST build, read-only: main and the branch in two frames of one page on the live site, the branch's modules run in the browser and their list handed to its frame as a build would). 112,107 items of history and 2,539 calendar entries: none was left out for lacking something. 1,061 calendar entries, 345 Zoho meetings, 539 recordings and 496 notes became 925 meetings, 454 of them seen by more than one app.

- 827 of the 830 days main counts as met stand. The 3 that went are calls the person was not on: one whose summary says the client never joined, and two of our own calls that a former colleague was invited to.
- 3 days came in: meetings marked Completed in Zoho before Aug 17 with B2B partners who have since left the campaign, which main read from no list.
- Two people have a next meeting that main did not show, on Jan 5 and Jan 19, 2027: one was booked under another address, the other is more than 14 days ahead.
- All 20 tabs, line by line: the same text but for what those meetings change (nine lines). The partner view is the same for all 15 signed partners, and the contact brief for 698 of 705 people.
- A provider's page now lists what is on the team calendars and what was said on LinkedIn. Ask Claude is given Zoho's meetings of the whole year for a person, not only those since Aug 17.
- The data is 25 KB larger than the lists it replaces, before it is compressed (401 KB for 376), and the rule takes 9 ms for everyone.

On made-up data, main beside the branch: the 36 page suites pass and fail the same checks, line for line, and the standalone demo shows the same text on all 20 tabs.

**Two faults the live data showed and the tests now hold.** Fireflies' own list of B2B partners on recordings does not travel in a sealed file but in `ff.js`, so the lock step reads a list from wherever the page would have. And a transcript is judged by the guests the history knows, while Fireflies can name somebody else on the same recording, so who did not come is checked person by person against the voices on it.

**Not known**: whether a second mail or calendar app holds a case ours do not. The first one read through a connector of its own will tell.
