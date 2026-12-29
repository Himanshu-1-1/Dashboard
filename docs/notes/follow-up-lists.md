# Who is waiting on us, and who to write to next

Files: `artifact/follow-rank.js`, `artifact/follow.js`, `artifact/follow.css`, `artifact/missed.js`, `artifact/missed.css`, `scripts/missed_read.mjs`

Tests: `tests/follow-rank.test.mjs`, `tests/missed.test.mjs`, `tests/feed-derive.test.mjs`, `tests/b2b-work.test.mjs`

**How it stands** (Dec 28, 2026)

- Whether a reply is owed is decided in one place, `waitingOn` in `follow-rank.js`, from every message, meeting and call on every channel. Every list reads that answer; never compare two last dates anywhere else.
- Whose move it is, is decided in one place too: `doerOf` in the same file. Never go by the CRM owner for that.
- Its settings: a message waits on us for 30 days (120 when the review of a LinkedIn conversation says an answer is wanted), one that puts us off rests for 7, a person rests 24 hours after we write, and the usual touch is every 20 days.
- On the B2B tab these lists are read together as Who to contact, in order (`b2b-work.js`), which has no rule of its own.
- No answer needed and Not needed set the same shared mark (`missed_skip` in `backend/marks.js`). It covers one message or one flag, never the person, and is never written to Zoho.
- `missed_read.mjs` (daily) has Claude judge people outside the two campaigns; without it only the rules speak.

**Also changed by**

- [The B2B tab in three views](b2b-tab.md#the-b2b-tab-in-three-views)
- [Sales Engine call, Dec 9, 2026: the other four changes](rounds.md#sales-engine-call-dec-9-2026-the-other-four-changes)
- [Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card](rounds.md#shrutis-dec-17-review-meetings-met-recently-the-zoho-only-list-and-the-linkedin-card)
- [The bot's history in one shape](chief-of-staff-feed.md#the-bots-history-in-one-shape)
- [Their words, once](chief-of-staff-feed.md#their-words-once)
- [One list of meetings](integration-layer.md#one-list-of-meetings)
- [Where we talk, on the Founder Network tab](founder-network.md#where-we-talk-on-the-founder-network-tab): Possibly missed takes that tab's column and filter (`card('fn', …)` in `missed.js`)

Oldest first below; where two entries disagree, the newer one stands.

## Follow up in this order, WhatsApp and reactions

**Follow up in this order, WhatsApp and reactions** (Hemang, Dec 8, 2026, after the Sushil & Tech Transpire call; his answers: both B2B Today and Founder Network Today from one ranking, a 1-day pause after we write, Claude reads the reaction, the business proxies below, raise the drafts cap, review the WhatsApp notes already filed).

**Dataset `wa_threads`**: `fetch_zoho.py` reads the Chief of Staff bot's WhatsApp notes in Zoho (`Note_Title like 'WhatsApp:%'`; Hemang's and Mack's WhatsApp), merges a thread's parts, and publishes one row per thread per person: `{zid, mod, thread, chat, first, last, group, one, internal, cat, filed, n, ours_n, theirs_n, other_n, last_ours, last_ours_by, last_theirs, their_words, msgs}` (`their_words` is how long their messages usually are, a number, never what they said) with the last `WA_KEEP` = 40 messages (`at` UTC or a day for phone time, `exact`, `side` ours/theirs/other, `by`, text capped at 400 and scrubbed of links, addresses and numbers).
The bot's overview text is never published (it names personal matters).
Our side is a team first name, a techtranspire.com address or a team phone held only as a SHA-256 prefix (`WA_TEAM_PHONES`); theirs is the contact's first and last name, their phone, or anyone in a one-to-one chat; a third party in a group is neither.
A thread whose Relationship line says internal or our own team is `internal` and never counts.
It travels only inside `data.lock.json`; loader in `follow-rank.js`, `wa_threads: []` in `DS_DEFAULTS`.

**Ranking** (`artifact/follow-rank.js`, `window.CC_FOLLOW`, tests `tests/follow-rank.test.mjs`): a reply owed first (their message newer than ours, within 30 days), then score = 100 × (0.30 reach + 0.25 reaction + 0.45 business).
Reach: days since our last message over `cadenceDays` = 20 (Mack's 20-day touch from the call).
Reaction: Claude's mood from the daily run (happy 1, neutral .55, unhappy holds, never wrote .35), else the reviewed LinkedIn status.
Business: LinkedIn grade, a title that runs a firm or sells, partner type, introductions made, deals referred, a client deal on their company, two or more meetings, a signed agreement, halved outside the ICP countries (Mack: cream-pick, drop India and the like).
A WhatsApp message from them that asks nothing back (thanks, wishes, ok, an emoji, a file with no words; `isAck`, never anything with a question mark) is contact, not a reply owed, on both pages: on Dec 8 most threads where they wrote last ended on a thank-you for Mack's Thanksgiving note.
Bands: Reply owed, Ready, Booked (meeting on the calendar), Resting (we wrote in the last `pauseHours` = 24 with nothing back), Hold (unhappy or declined).

**B2B Today card `#b2-fu`** (`artifact/follow.js`, `follow.css`, public site only, mounted above Who to talk to next): Priority chips (1 default, 3, 99, all; `cc-follow-pri-v1`), owner chips (`cc-follow-owner-v1`), meeting-count chips; replies owed and the ordered list shown (15, then Show all), Resting, Booked and Held folded; columns #, person (opens the brief), Priority, Met, Days since contact (sortable, Mack's oldest-first view), last from us and from them with channel, Reaction with Claude's quote, Business with reasons, Score, and the suggested message opened under the row, with its length basis and a warning when something happened after it was drafted.

**Today's queue** (`b2b-today.js` `queueSplit`, a few bytes): a Reply, Follow-up, Meeting ask or First introduction item is done when a WhatsApp message from our side came after the reason for it (replaced on Dec 23, 2026 by one reading of every channel: see Today's queue reads what was said, on every channel; it was `window.CC_WA_CLEAR`, defined in `follow.js`; their message time, else the task's creation day, else the last day); Done today says WhatsApp, the day and who instead of a tick.
A phone-time message compares by day, so one sent the same day before their email still clears it.
The private dashboard has no `follow.js`, so nothing changes there.

**Founder Network Today**: WhatsApp messages are touches (`indexes().wa`, `touchesOf`), Claude's mood is read from `fn_drafts` (`indexes().drafts`), unhappy holds the next move, happy adds `happyBoost` = 5, and anyone we wrote to in the last day rests with no next move (a reply owed is never held or rested).

**Drafts** (`scripts/fn_drafts.mjs`, `PROMPT_V` d2, which redrafts everyone once): people are Founder Network plus B2B partners at Priority 1, 3 and 99 (`b2b_review_people` in `fetch_zoho.py --set review`), minus Do Not Contact and Priority 9/11; WhatsApp notes join the history (internal threads skipped, deduped against the feed); each draft is written to a target length, the median of their own messages on that channel (else any channel; capped per channel, a channel default when they never wrote), and Claude returns `mood` happy / neutral / unhappy / none with a quote of their own words, kept only when the quote is found in what they sent; it must leave out personal matters and team-chat content.
`FN_DRAFTS_MAX_CALLS` default 1,500, `deal-signals.yml` timeout 180 minutes.

**WhatsApp note review (Dec 8, 2026), for the bot to fix, not the dashboard**: 56 notes, 47 threads; the internal TLS sales group is filed on Madhavi Parikh and TLS Management (company finances) on Elie Aboujawde; the LADFW client group sits on Ketul Thakker and a Legal Team group on a Lead; the Network Engineering Opportunity overview says only one message was visible and is duplicated on Wally Potts and Chandana; overviews carry personal details; about 13% of messages carry phone time (a day, no time).
The dashboard drops overviews and internal threads and counts only the contact's own messages in groups.
Tests: 13 + 1 in `tests/follow-rank.test.mjs`, 4 in `tests/fn-today.test.mjs` (172 pass); the card in `/tmp/fu/t.cjs` and the drafts against a mock API in `/tmp/fdm` (outside the repo).

## Meetings for everyone, and Possibly missed

**Meetings for everyone, and Possibly missed** (Hemang, Dec 10, 2026; built on branch `missed-meetings-preview`).
Two asks the same day.

**(A) "I have a meeting today with iConflux and with Umesh Shukla. Both of them are not showing up."**
Meetings today and coming up read only Zoho Meetings linked to a Contact and `b2b_cal`, which is B2B-tagged people only.
Umesh (Founder Network and Client) had his meeting only on Mack's Outlook calendar, so he had a brief and no row; the iConflux check-in was on three team calendars, but the bot holds its contact twice, the copy on the invite named by his email address and tied to a Lead flag instead of his Zoho Contact, and the second guest is not in Zoho at all.
His answers: everyone with a Zoho Contact shows their team-calendar meetings with a campaign label; people with no Zoho Contact are listed, marked Not in Zoho, and get a brief written from the company and whatever the bot holds; an internal or recurring call with an outside guest is listed and says so ("this is an internal call however today so and so is joining"), and a call with no outside guest stays off.

**(B) "Can you not also show potential follow-ups that we may be missing?"**
His answers: in all three places (My day, B2B Today, Founder Network Today); client people are flagged like everyone else; someone with no CRM owner sits under Not assigned; Claude's read of buried questions and promises is added now; Not needed means "for that particular question or follow up never raise it again but anything else that the same contact said should be flagged"; people not in Zoho: "be intelligent about it", so Claude judges who is worth a follow-up.

*Derived at the build* (`scripts/feed_derive.mjs`, pure, Node standard library; `tests/feed-derive.test.mjs`): `scripts/lock_site.mjs` already opens the sealed Chief of Staff feed, so at every build it also works out two small datasets and puts them in the locked core bundle (nothing new on the laptop, no feed download in the page, a failure only warns): `matchPeople(feed, contacts)` ties a feed person to a Zoho Contact by the bot's own link, else by an email address that exactly one Contact carries (Email, Personal_Email, Secondary_Email; from `qa_contacts` in the bundle), else by an exact full name at the same company; **`cal_all`** = one row per meeting on a team calendar from 3 days back through 14 ahead with at least one outside person (`{k, at, end, cals, internal, series, mode, title, n, people: [{zid, by, pid, name, org, rel, lead}]}`; copies across mailboxes joined on title and minute, cancelled only when every copy is; `internal` from the title (stand-up, team sync, internal call), `series` when the same title falls on 3+ days within 60 days either side; `mode` in person only from the title; **the title leaves only when a Zoho Contact is on the meeting**, scrubbed, since the calendars hold personal events; never a join link; at most 8 people named, a name that is only an email address reads "Sam at company.com"); **`touch_all`** (its shape since Dec 23, 2026: see Today's queue reads what was said, on every channel) = per person, Zoho Contact or not, with contact in the last 120 days: the last worded message from them (channel, time, 240 characters scrubbed of links, addresses and numbers), the last from our side (who), the last recorded call, the last calendar meeting held and the next booked (meetings with more than 6 outside people skipped), and open promises our side made in the last 45 days (the bot's commitments, in threads with 1 to 3 outside people).
Direct threads only (3 outsiders at most); Telegram is the team's own chat and is skipped; a wordless email is not a message from them.
Both are in `DS_DEFAULTS`.

*Meetings* (`artifact/upcoming.js`, `myday.js`): the card also reads `cal_all`: a matched Contact gets a row whatever their campaign (title, guests, calendars); someone not in Zoho gets a row keyed `p:<their id in the feed>` marked **Not in Zoho** (or A Lead, not a Contact), no brief link and no Zoho icon; more than three outsiders with no Contact among them is one row "N people from outside".
A Campaign column (B2B, Founder Network, ICP, Medical Courier, No campaign, Not in Zoho) and chips Everyone / B2B partners / Founder Network / Not in Zoho.
An internal call reads "Internal call; A and B are joining today" (every outside guest named), a series reads Recurring call.
My day's Meetings today follows (it reads `CC_UPCOMING.build()`).

*Briefs* (`scripts/meeting_briefs.mjs`): the job uses the same `matchPeople`, with addresses from new dataset `brief_emails` (`fetch_zoho.py --set briefs`: id, Email, Personal_Email, used only for matching and never published), so a meeting on a duplicate bot record reaches the right Contact; and an outside guest who matches no Contact on a meeting with at most `NZ_MAX_GUESTS` = 4 outside guests gets a brief keyed `p:<pid>` with `nz: true`, `name` and `company`, led by Mack, from the feed's records with them, the company researched by its name and their email domain (never the address, never a free mailbox).
The page shows the whole brief under their row (there is no contact brief to open) with a line saying they are not a Zoho Contact.

*Possibly missed* (`artifact/missed.js`, `missed.css`; **public passcode-locked site only**; script after `myday.js`, stylesheet beside `ask.css`; pure rules `flagsOf`, `window.CC_MISSED_RULES`, `tests/missed.test.mjs`; view `window.CC_MISSED` `{people, card, redraw}`).
It shows only what the other lists do not.
Per person it merges `touch_all` with the bot's notes per message (`CC_NOTES.lastSides`), Mack's `li_dm`, one-to-one `wa_threads`, the I sent it marks, Zoho meetings and `mtg_people` (a meeting marked or read as not having taken place is not a meeting, `CC_MEET_VOID`), then flags: **reply** (their last worded message is newer than anything from us, within `replyDays` = 30, no meeting after it, none booked; a thank-you is not one (`isAck`); **skipped for people already on a reply list** (every B2B partner and Founder Network person since Dec 23, 2026): B2B at Priority 1, 3 or 99 and Founder Network people not in B2B, so B2B at Priority 5, every other Contact and people not in Zoho are who it catches); **ask** and **said** (Claude's read, below: a question of theirs nothing later answers, something our side said it would do that nothing shows done; these do show for campaign people; an ask is hidden once we wrote after the read, and one whose quote is the message already flagged as a reply is not repeated); **promise** (the bot's open commitments, not for Founder Network people, whose own queue lists them); **met** (met or spoke 2 to 45 days ago, nothing from us since, nothing booked); **later** (their last message asked us to come back later (`LATER_RE`), 7 to 180 days ago; such a message is never a reply owed); **intro** (in `introductions`, no message from us and no meeting on record); **quiet** (an account with a client deal at Closed where nobody has heard from us or met us in 30 days, shown on the deal's contact).
Never Do Not Contact, Priority 9 or 11, or our own companies.

**Someone who is not a Zoho Contact shows only when Claude's read judged them worth a follow-up; before a read exists, only when the bot itself labels them partner, prospect, client or advisor or ties them to a Lead.**
One row per person, most pressing flag first (reply, ask, said and promise, met, later, intro, quiet), newest first.
The card: a count line, a chip per kind, columns Person, Campaign, CRM owner, What may be missed, and I sent it for people in Zoho; My day's copy sits between We owe and Message next, open, following the owner chip (Not assigned takes people with no owner and people not in Zoho; a reply already under We owe is not repeated; `myday.js` publishes `CC_MYDAY_STATE` and `cc-md-state`); B2B Today's sits under Follow up in this order, collapsed, B2B-tagged people only; Founder Network Today's follows Follow-ups we missed, collapsed, Founder Network people only (`fn-today.js` appends `CC_MISSED.card('fn')`).

**Not needed** is on each flag, not on the person: mark kind `missed_skip` in `backend/marks.js` (ref = the flag's key, which names the event: `reply:<who>:<day of their message>`, `met:<who>:<day>`, `later:…`, `ask:<who>:<hash of the quote>`, `said:…`, `promise:<the bot's commitment id>`, `intro:z:<id>`, `quiet:<account>:<day>`), shared by everyone, logged with who, set only by a named login in `CHANGE_ALLOW`; a new message, meeting or question from the same person has a new key and is flagged afresh.
There is no undo on this card (clearing the mark through `POST /marks/clear` restores it); since Dec 23, 2026 the same mark is set by No answer needed on Today's queue and the other reply lists, with Undo that day.

*Claude's read, two jobs, both in `deal-signals.yml`*: (1) `scripts/fn_drafts.mjs` (`PROMPT_V` d3, which redrafts everyone once, about 1,500 calls on its first run) now also returns `open`: at most three things nothing later settles, `{who: them|us, what, quote, date, k}`, each kept only when the quote is found in the history on the side it claims, is at least 8 characters, and is not older than 60 days; `k` is a hash of the quote.
(2) `scripts/missed_read.mjs` (new; `MISSED_READ_MAX_CALLS` 300 a run, newest first, cached by input hash so only a changed person is read again; `MISSED_READ_MODEL`) reads everyone the drafts job does not who wrote last in 30 days, met us in 45 with nothing since, or holds an open promise: other Zoho Contacts, B2B at Priority 5 and people not in Zoho (never Do Not Contact, Priority 9 or 11, our own companies); it sends their direct messages and calls from the last 90 days (14,000 characters, scrubbed) and gets back `relevant` (a client, partner, prospect, someone we met or promised something; not an unasked job application, a newsletter, an automated notice, a cold pitch, a group announcement or a personal matter), `label`, `why` (15 words) and the same `open` list under the same checks.
Dataset `missed_read` (a run row and `{kind_row: 'read', key: z:<zid>|p:<pid>, at, relevant, label, why, open, stale}`) sealed as `missed.sealed.json`, with the cache as `missed_state.sealed.json`, on the orphan `missed-snapshot` branch; in `refresh.yml`'s sealed loop and leftover check and `DS_DEFAULTS`; `fetch_zoho.py --set review` gained `match_people` for it.
Until the first run the card says Claude's read has not run, and shows the rule-based flags.
Limits: it is only as current as the feed and the last read; a LinkedIn message the bot never captured reads as nothing sent; `introductions` and client deals are whatever Zoho records; the bot's duplicate record of a person is matched around here, not fixed in the bot.
Tests: `tests/feed-derive.test.mjs` (4), `tests/missed.test.mjs` (7), 1 added to `tests/marks.test.mjs` (295 pass in all; a person with many open promises shows the newest `promiseShow` = 3 and a count of the rest, and a file sent with no words is not a reply owed); outside the repo, `/tmp/zc/t-ms.cjs` (38 Playwright assertions on the locked synthetic build with the real Worker code, `SE=1 MD=1 MS=1 bash rebuild.sh lock`: meeting rows for a Contact outside the campaigns, a person not in Zoho and their brief, the internal-call wording, the card in all three places, the owner chip, Not needed on one flag saved as a mark and gone for another login, nothing written to Zoho, a look-only login refused), `/tmp/mb/t-nz.mjs` (9, the briefs job against a mock API: the email match, the brief for a person not in Zoho, no address or number sent or published), `/tmp/mr` (the read job against a mock API: who is read, an invented quote and a wrong-side quote dropped, a second run making no call, one changed person read again) and a locked build whose sealed feed carries a meeting and a message (`/tmp/ld`, variant `m`: the lock step derived both datasets, matched by email).
Earlier suites rerun: 73, 32, 11, 53, 25, 4 unchanged; `/tmp/pc/t-mb.cjs` 51 after its positional check moved one column for Campaign; `/tmp/zc/t-md.cjs` 48 of 49 and `t-se2.cjs` 5 of 12, each the same on `main` at that hour (their fixtures place events from the real clock); every tab reads the same on `main` and the branch except the two tabs that gain the card.

**Checked on the live data** (Dec 10, 2026, 8:30 AM Central, read-only, the branch's `feed_derive.mjs` and `missed.js` rules evaluated inside the live page in Chrome; nothing saved, nothing mounted): deriving took half a second; 1,046 feed people tied to a Contact by the bot and 14 more by email address; 57 meetings in the window (8 that day), `cal_all` 25 KB and `touch_all` 249 KB of JSON for 500 people (172 Zoho Contacts); the iConflux check-in row carried its contact, matched by email, with the second guest marked not in Zoho, and the Founder Network client's meeting on Mack's calendar read in person.
Before any read by Claude the rules flagged 97 people: 14 replies with no answer, 43 met with nothing since, 50 open promises shown (6 people carry more than three), 21 introduced and never contacted, 1 asked to come back, 1 quiet client; 31 Contacts in no campaign, 21 Founder Network, 15 B2B, 30 not in Zoho (shown on the bot's own label or a Lead until the first read judges them); 40 under Mack, 6 under Shruti, 21 not assigned.
The first reply on that list was a recruiter's candidate submission, which is what the read is for.

**Merged to `main` on Dec 10, 2026 at 14:30 UTC** (Hemang: "Push it"); the site build and the backend deploy passed, the lock step logged 58 calendar meetings and 505 people with recent contact (1,047 matched by the bot's link, 14 by email), and the live page showed both rows he had asked about, 13 meetings that day where the card had listed a handful, and the card in all three places (96 people on My day under Everyone, 15 on B2B Today) with Claude's read still to run.

**One person shown twice, fixed the same hour** (branch `meeting-dupes-fix`): three of that day's thirteen rows were a second copy of someone already listed.
(1) The bot holds some people twice, the second copy under an address a booking or invite used; `matchPeople` now ties that copy to the Contact (`by: 'alias'`, `sameAsContact`) only when the two share a meeting, the address is at that Contact's company (one of the Contact's own email domains, or a domain that reads as the company name) and its mailbox name reads as theirs (last name, first name or initial); never a free mailbox, never when two Contacts on the meeting fit.
It applies to the calendar rows, the last-contact list, the briefs job and the daily read alike.
(2) Zoho itself holds some people twice (a booking made a second Contact): two Contacts with the same full name on the same meeting are one row in `upcoming.js`, on the record that carries a campaign, a Priority or an owner, marked "2 records in Zoho", keeping the brief whichever record it was written on (`bid`).
(3) Where the feed lists the two copies on separate meetings (the booking copy alone on the calendar entry, the Contact's row coming from Zoho or `b2b_cal`), `upcoming.js` applies the same rule on the page: a row named "Mailbox at company.com" within 15 minutes of exactly one Zoho row it fits joins that row.
Zoho is not changed; merging is done from Quality Assurance.
On the live feed the build-side rule tied 3 address-only copies to their Contacts.
Tests: 1 added to `tests/feed-derive.test.mjs` (296 pass) and 2 to `/tmp/zc/t-ms.cjs` (40).

## Never messaged filter on Follow up in this order

**Never messaged filter on Follow up in this order** (Hemang, Dec 10, 2026: "add a filter for never met or never message"; branch `follow-never-filter`).
Never met was already there as the first of the meeting chips (`MET`).
New beside them in `follow.js`: Any messages (the default), **Never messaged** and Messaged before (`MSG`, `st.msg`, not remembered between visits).
Never messaged is someone our side has never written to on any channel the list reads (`lastOurs` empty, the rows whose Last from us reads Never), whether or not they wrote to us and whether or not we met.
The two rows of chips combine, so Never met with Never messaged is everyone still untouched, and each chip's count is what choosing it will show given the other row's choice.
The verdict line, the replies owed, the ordered list and the folds all follow it.
Tests (outside the repo): `/tmp/zc/t-nm.cjs`, 9 Playwright assertions on the locked synthetic build.

## Today's queue reads what was said, on every channel

**Today's queue reads what was said, on every channel** (Hemang, Dec 23, 2026: "This list never got updated", with a picture of Today's queue; built on branch `queue-current`).
The data was current and the rule was wrong.
A reply was owed whenever the last *email* came from them, so an accepted invitation, a "Likewise" and a real question read alike, a message answered on another channel went on waiting, and "I will be back in January" read as owed.
The longest wait stood on top, the meeting asks stood in name order and a tick lasted one day in one browser, so he met the same names every morning.
Do this next, the follow-up order, My day, the Email and LinkedIn cards, Who to talk to next, Possibly missed, Founder Network Today, the contact brief and Ask Claude each had their own version of that rule.

**Supersedes** every older note that lets the newest date alone decide whether a reply is owed, `CC_WA_CLEAR` and `F.sentClear` (both gone), and the reply rules inside `b2b_queue` and `b2b_li_queue`, which still supply every other kind of item.

*Parts of it kept elsewhere: [The bot's history in one shape](chief-of-staff-feed.md#the-bots-history-in-one-shape); [Their words, once](chief-of-staff-feed.md#their-words-once).*

- **One answer** (`waitingOn` in `artifact/follow-rank.js`, pure): out of every message of theirs and ours, every meeting and every call, it finds their newest message that asks for something and says whether it is `owed`, `later` or settled.
  A message asks for nothing when every sentence in it is a courtesy (`isAck`: thanks, wishes, "on my way", a file with no words) or when it thanks us for an introduction and then greets somebody who is not ours (`toOther`).
  It is `later` when they put it off or the next step is theirs (`saysLater`: "after the new year", "let me check and get back to you"): it rests for `laterDays` = 7 and then nobody owes it.
  Everything else wants an answer.
  It is settled by anything from our side on any channel after it, by a meeting or a call after it, by a meeting arranged after it, and by age: `replyDays` = 30, or `askedDays` = 120 where the review of a LinkedIn conversation says an answer is wanted.
  Where a source knows the day and no hour, our message of that day counts as the answer, unless a note shows the order or that review says it still waits.
  The same words from two sources are one message.
- **Who reads it.** `follow.js` works it out once for every B2B partner at any Priority (`CC_FOLLOW_VIEW.who()`), from email, both LinkedIn accounts, conversation notes, WhatsApp, the I sent it marks, meetings and the build's last-contact list.
  `liveQueue` then reads the whole queue against it (`window.CC_B2B_QUEUE()`: `open`, `done`, `rest`).
  Replies stand newest first, then Zoho's reply tasks; a reply or follow-up task we wrote to them after becomes Close in Zoho; meeting asks and first introductions follow the follow-up order's score, the meetings they agreed to on LinkedIn in the last 120 days first; an ask we wrote to today shows under Done today with the channel and who, one we wrote to in the last day or who asked us to wait rests and is counted on a line below; a stalled deal with a message either way in `dealDays` = 14 asks for the deal to be updated in Zoho rather than revived.
  Each row says what they wrote, when and where, and what we last sent.
  Every other list named above takes the same answer; outside B2B, the contact brief and Founder Network Today read it from `touch_all`.
  Possibly missed leaves replies to all B2B partners (it had skipped Priority 1, 3 and 99 only) and to Founder Network people out, because their own lists carry them.
- **No answer needed** (every waiting message: Today's queue, Do this next, the follow-up order, My day, Founder Network Today, the contact brief).
  A tick on the queue lasts the day and one browser, so a message nobody had to answer came back every morning.
  The button is the mark Possibly missed already keeps for a reply (`missed_skip`, ref `reply:z:<contact id>:<Central-time day of the message>`; Hemang, Dec 10, 2026: never raise that one again, flag anything else they say), so the backend needed nothing: shared by everyone, logged with who, set by a login that may change Zoho, never written to Zoho.
  It covers that message and what came before it in the conversation, never one written after the mark was made (`closedIndex`, `covers`), and it takes the question Claude read from that same day's message off Possibly missed.
  That day it stands under Done today with who said so and Undo; afterwards it is simply gone.
  A list offers it by leaving a slot (`data-noreply` = `closedRef(id, message)`), which `marks.js` fills.
- **Measured on the live data** (the build of 16:37 UTC that day; the branch's files run inside the live page, read-only, nothing saved).
  8 of the 12 replies on the list he sent were not waiting on us and 8 that were did not show; the list went from 146 rows to 139, with 3 done that day by a message and 5 resting.
  All 21 people whose message is the newest and who are not listed were read one by one, and so were the 13 who left Possibly missed's reply flag: each had been answered or asked nothing.
  Founder Network Today went from 13 replies owed to 6, promises there from 18 to 22 and in Possibly missed from 93 to 113, because a promise made on WhatsApp now reaches the person it was made to.
  A redraw of the tab takes what it took before.
- **What the first build and run after a merge do once**: every month file of the history changes, so each device downloads it again; the briefs job rewrites most briefs; the drafts job writes from the corrected record, which is why this belongs in before the run that writes everyone's.
- **Limits.** It knows what reaches the bot: a message sent where nothing reads it is settled with I sent it.
  The readings are English patterns: a friendly statement that needs no answer can still be listed until somebody says No answer needed.
  A mail that only forwards their own older one has no words and is not listed.
  A request to one of us by name inside a community group is on no list (4 in the 30 days before, all answered).
  `lock_site.mjs` holds a third copy of the B2B tag (`B2B_TAG`): keep it in step with `fetch_zoho.py` and `CC_RULES`.
- Tests: 695 unit tests pass (`follow-rank`, `feed-tidy`, `feed-derive`, `missed`, `fn-today`, `ask-data`, `lock-site`, `notes-engine` and `fn-drafts-job` gained cases, all on made-up people); the five daily jobs against stand-in APIs send the same requests on a usual history and read a refiled one the live code could not; the page suites outside the repo give what `main` gives at the same hour, two of them with checks reworded for the new order and wording, and a new one covers the button on every list, for a second login and for one that only looks; the standalone demo builds and draws every tab.
- **Merged to `main` on Dec 23, 2026 at 17:33 UTC (`b960db5`; Hemang: "Yes go ahead")**; the site build and the leak guard passed.
  The first build's log: 700 LinkedIn chats read into 1,490 messages; 35,268 of 106,676 items named their sender another way; 1,616 answers to an invitation set aside (31 with words of their own) and 155 notices; 30,892 WhatsApp messages of ours now name who they went to and 18,303 sit in community groups; 80 of 305 B2B email rows corrected.
  On the live page (Chrome, read-only, nothing pressed): 137 rows, 14 replies newest first with what each person wrote, 8 done that day with the channel and who, 5 resting.

## Lists that settle themselves

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**Lists that settle themselves.** A step in a conversation note leaves Urgent and Soon once our side wrote to, spoke with or met the person on a later day, and says why; a step about sending or making something stands and says when we wrote (`sinceIndex`, `afterNote` in `notes-engine.js`).
A legal item is done once Zoho Sign or a service's notice shows its document signed after the item was raised (`signedList`, `signedFor` in `ops.js`; nothing is guessed from a first name two people share).
Expired and declined agreements nobody sent again are one line with a list and Let it go.
A document whose own notice says it was completed came in signed: it is not reviewed and waits for nobody (`arrivedSigned` in `legal.js`, read by `ops_scan.mjs` too).
Partnership deals in motion says what the meetings and the agreement call for, not what the stage suggests (`rp_motion`).
A message Box Byte sent from one of our LinkedIn accounts counts as ours in Possibly missed.
Founder Network Today waits for the bot's history before it counts what we owe.

## Whose move it is, and their words

**Whose move it is, and their words** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*Whose move* (`doerOf({said, step, by, to, owner})` in `artifact/follow-rank.js`), the first of these that names a teammate with a login (`TEAM`: Mack, Shruti, Hemang, Himanshu, Devjet, each known by the spellings in use):

1. whoever made the promise;
2. the teammate their message greets by name;
3. the teammate our conversation note names;
4. whoever of us the message was written to: the reader an email or a LinkedIn message names, or in a WhatsApp chat whoever of us wrote there last. The CRM owner, when among them;
5. the CRM owner.

Before, every row went by the CRM owner, so promises Hemang had made stood on Mack's page while his own said nobody was owed anything.

*Their words*: a reply we owe now shows what they wrote, or what the note says about it, on My day, on Founder Network Today and in its queue. With neither on record it says so and points to the chat. "Nothing has gone back" could be a thank-you or a question, and nobody could tell which without opening each one.

*Nothing to answer* (`isAck` in `follow-rank.js`, read by every list): a wish that comes back to ours ("Thanks, and here is to a healthy 2027") joins the thank-yous. In a chat, a picture or a sticker with no words does too, on Founder Network Today as everywhere else: two of the first three replies on Mack's day were of that kind. Anything that also asks for something is still a reply owed.
So does a file sent with no words (it shows as its name), "It was a pleasure meeting you", "gotcha" and "ignore this email". "I will try again tomorrow and keep you posted" is theirs to come back to (`saysLater`).

*Possibly missed takes the shared answer* (`waitingOn`, like every other list). It had kept a reading of its own, and on the live data that put a thank-you for a wish at the top of Mack's day with the words "19": the thank-you had been set aside for an older question, came back from the WhatsApp notes unread, and where its words should have been stood the usual length of that person's messages. The words now come from the messages themselves, and the review of a LinkedIn conversation, a file with no words and No answer needed count there as they do everywhere. Against the live site on the same data its replies went from 37 to 30 and none was added. The seven that left: four thank-yous or wishes, a picture and a file with no words, and one who said he would come back to us, now under Asked us to come back.

*Where their words come from*, in order: the build's reading of their newest messages, the WhatsApp note, the review of the LinkedIn conversation, the chat itself (for somebody the bot counts as one of us, whom the build does not read), and the conversation note, as a quote or as what the note tells of it (`lastSides` in `notes-engine.js`). A note or a screenshot is where we read a message, not a place to answer: such a row says Reply to their message. A long message is cut at a word and shown as cut (`lineOf` in `follow-rank.js`).

*Possibly missed*: its first line counts people, not flags ("27 people the other lists do not show"). On My day it shows only what that person has to do about, leaves out what the day's list already holds, starts folded, and is gone when there is nothing.

*Checked*: unit tests for `doerOf`, `readTo`, the courtesies and both lists, and the replies on Possibly missed before and after, each one that left looked up in its conversation. On the live data, looking only, over 45 days of one-to-one messages: email mostly names info@ or Mack, LinkedIn names Mack or Shruti, and WhatsApp names only the sender, which is why a chat goes to whoever of us wrote in it last.

*Not known*: a message to info@ names nobody, so it falls to the CRM owner. Vansh, Divya and Bilal have no login, so nothing is put on a page of theirs.

**Undo**: `doerOf` returning `owner` alone brings the old rule back everywhere.

## Not work for today

**Not work for today** (Dec 28, 2026, seen on the live lists within the hour after [Whose move it is, and their words](#whose-move-it-is-and-their-words) went live; branch `day-fixes`).

Three rows near the top of the day's lists asked for something nobody owed:

- *The lines a calendar copies for a Google Meet call*, sent on their own: the first reply on one page. `isAck` reads them as nothing to answer in a chat, and `isNoticeMail` (`scripts/feed_derive.mjs`) as a calendar's mail, so they count neither as a message from them nor as one of ours. The same lines under somebody's own words are still a message.
- *"oh..ok"*. The sound before the word ("oh", "ah", "hmm") is taken off before a courtesy is read, and asks for nothing on its own. "I'll be there in around 30 mins" joins the messages of somebody on their way.
- *A promise for a day still ahead* ("pick it up again on January 4"), listed from the day it was made. Where the bot holds a day for it (`due`, on 99 of the 554 promises open from the last 45 days), it is on the lists from the day before that day: `notYet` in `follow-rank.js`, read by Possibly missed and by Founder Network Today, and `touch_all` carries the day. A date that is only in the words is not read: "the invite for January 13" is owed now.

*Checked*: unit tests for each; the page tests of My day, No answer needed and Founder Network on made-up data; the branch on the live data, looking only: the three rows are gone, and a call to confirm for that Wednesday is back among one person's seven. Read over the 9,294 messages people sent us in the last 120 days, these readings change 19: the call link, one on the way, and 17 that begin with or are only "oh", "ah" or "hmm".

*Not known*: a chat that only states something ("No idea about that one") still reads as a reply owed for 30 days, below the day's seven. No answer needed clears it.

**On `main` since Dec 28, 2026, 6:25 PM IST** (Hemang: "Sure"). On the live page after it: none of the three rows on anybody's list, and no error on any of the twenty tabs.

**Undo**: take `JOIN_RE` and `OH_RE` out of `isAck`, and have `notYet` return false.

## Two greetings that were read as messages to answer

**Two greetings that were read as messages to answer** (found on Dec 28, 2026 with [Who is in the wrong Priority](b2b-tab.md#who-is-in-the-wrong-priority); branch `wrong-priority`; `isAck` in `artifact/follow-rank.js`). "Hi Mack Merry Christmas to you and your family", with no comma after the name, and "Congrats on the new role!" were not taken for a courtesy, so each counted as something we owe an answer to. Both are now; one that goes on to say or ask something still is not. The build reads messages with the same rule, so the lists follow with the next site build. Of the 648 messages the page holds the words of, eight are read differently, all of them greetings.

`CC_FOLLOW_VIEW.talk(id)` in `follow.js` is new: what the follow-up order gathers for one contact (each side's messages, the moments we met), for anyone in Zoho. The order is worked out from it as before. `sides()` also gives `heard`, their newest message without the notes that name no sender.

**On `main` since Dec 28, 2026, 17:07 UTC** (`f77f5b2`; Hemang: "Sure"), and checked on the live page, looking only.

**Undo**: `HI_NAME_RE` and the `congrat` part of `COURTESY_RE` as they were.
