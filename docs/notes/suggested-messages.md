# Suggested messages: the daily drafts, and Write one now

Files: `scripts/fn_drafts.mjs`, `scripts/draft_order.mjs`, `scripts/draft_facts.mjs`, `scripts/draft_learn.mjs`, `scripts/draft_check.mjs`, `backend/voice.mjs`, `backend/learn.js`, `backend/write.js`, `artifact/drafts-learn.js`, `artifact/drafts-learn.css`

Tests: `tests/fn-drafts-job.test.mjs`, `tests/draft-order.test.mjs`, `tests/draft-facts.test.mjs`, `tests/draft-learn.test.mjs`, `tests/draft-check.test.mjs`, `tests/drafts-learn-view.test.mjs`, `tests/learn-backend.test.mjs`

**How it stands** (Dec 26, 2026)

- A run (`fn_drafts.mjs`, a step of `deal-signals.yml`) writes for at most 200 people, in the order of `draft_order.mjs`: a reply we owe, a meeting near, something we promised, then follow-ups. Everyone else keeps the message they had, or gets one from Write one now.
- Started by hand with `until`, a run goes on after those who are due to everyone whose message is out of date (see The daily jobs by hand in `claude-and-jobs.md`).
- Code decides who it comes from, the channel, what the message is for and how long it is; Claude writes it; `draft_check.mjs` reads it afterwards and sends it back once. Among other things it sends back a feeling nobody had, a word about our records or notes, and an email that asks for the address it goes to; a message that already stands and would fail one of those three is written again once (`mustGoBack`).
- `backend/voice.mjs` is the one copy of each teammate's voice and of the guide for each channel. The daily job, Write one now and Ask Claude's revisions all read it.
- The instructions are version d6 (`PROMPT_V`). Raising it has everyone's message written again, at about 3.5 cents each: say what it will cost first. The first run after it writes 40, so they can be read before the rest (`FN_DRAFTS_FIRST_RUN`).
- A new rule reaches at most 60 messages a day (`DRAFT_LEARN_ROLL`), however many runs the day has; those who are due come first and are not counted in it.
- It learns per teammate and per channel from what was really sent. A message sent to three or more people teaches nothing. What had been learned before Dec 23, 2026 was dropped.
- Nothing is ever sent from the page.

**Also changed by**

- [When API credit runs out](claude-and-jobs.md#when-api-credit-runs-out)
- [A fault under everything that reads the feed](chief-of-staff-feed.md#a-fault-under-everything-that-reads-the-feed)
- [My day, "I sent it" and Path to target](my-day-and-tasks.md#my-day-i-sent-it-and-path-to-target)
- [Platform Providers](platform-providers.md#platform-providers)

Oldest first below; where two entries disagree, the newer one stands.

## Suggested messages on Founder Network Today

**Suggested messages on Founder Network Today** (Hemang, Dec 7, 2026; `scripts/fn_drafts.mjs`, a step of `.github/workflows/deal-signals.yml` after the deal review, `continue-on-error` so neither blocks the other).
Once a day Claude reads everything on record with each Founder Network person the queue can show (not B2B-tagged, not Priority 9/11, not DNC): Chief of Staff feed email, WhatsApp, Telegram, LinkedIn and Fireflies calls they took part in (who wrote each, by sender; an email with no text is skipped), `ff_summaries`, the bot's conversation notes (LinkedIn messages word for word since Dec 2), Zoho meeting descriptions, Mack's reviewed `li_dm` and Shruti's reviewed `dm` (status and note only), and their deals; newest first, 24,000 characters a person.
Every queue row was Hemang's choice.

**Who it comes from is decided in code, not by the model**: a LinkedIn reply Mack owes comes from Mack, one Shruti owes from Shruti, else the teammate in the latest exchange, else Assigned (Mack when none); the channel follows.
Voices per teammate in `VOICE` (Mack's from his style guide: recipient first, short, one ask, no dashes).
The model returns kind (reply, follow-up, reconnect), subject for email, message, basis and a caution, and is told to use only facts in the history.
Cached by a hash of each person's input, so only someone whose history or owner changed is redrafted; `FN_DRAFTS_MAX_CALLS` (default 400) a run, most recent conversations first, a backlog carrying over; a cached draft whose history has changed since is shown marked stale.
Output `fn_drafts` sealed as `drafts.sealed.json` and the cache as `drafts_state.sealed.json` on the orphan `drafts-snapshot` branch; `refresh.yml` copies `drafts.sealed.json`.
`fetch_zoho.py --set review` now also reads Assigned and LinkedIn on `fn_people`.
The page (`aiDraftOf`, `aiBox`) shows a Suggested reply / follow-up / message button on each queue row and the draft first under Details and in Do this next: editable, Copy, what it is based on, when drafted; the rule-based `draftBox` remains only where no AI draft exists.
Nothing is sent from the page.
Tested on synthetic sealed inputs against a mock API (`/tmp/fd`, outside the repo): scope, sender rule, empty-email skip, cache hit with no calls.

## Suggested messages that know where things stand and learn from what is sent

**Suggested messages that know where things stand and learn from what is sent** (rebuilt on Dec 23, 2026: today's date, the facts, a purpose, a guide for each channel and a check in code; see Claude Opus 5.6, email drafts, briefs and lookups.
Hemang, Dec 17, 2026: "the bot should remember what the last drafted message or last few drafted messages were and it should compare it against what was actually sent … just tweaks here and there … The bot should be aware of everyone and what they are doing, what the prior communication with them was, what they like, what they don't like … It should also look at what the team has been sending them"; built on branch `drafts-learn-preview`; live since Dec 17, 2026, see the end of this entry).
His answers the same day: the bot is the dashboard's suggested messages; a draft for **every Zoho contact with any conversation on record** ("Go ahead with this"); learn from what the dashboard can read and from saved edits **and** from an optional paste box on I sent it ("Both"), the pasted words used "Just for learning right now", so never shown; what it learns applies on its own, with an off switch; when the next move is theirs, still "Draft a follow up"; look "Surprise me".
Stated to him and not objected to: the thresholds below, a rule is listed under every draft it shaped, one switch per rule and one for everything, the 24-hour rest after we write stays, and a day they named holds the row.

**Supersedes**: the Dec 10 rule that an I sent it mark never holds the words (the mark still does not; pasted words are a sealed record of their own), the Dec 7/8 coverage of the drafts job (Founder Network and B2B at Priority 1, 3, 99 only), and the contact brief always showing the rule-based template.

*Rules* (`scripts/draft_learn.mjs`, pure, `tests/draft-learn.test.mjs`, constants in `SET`): a sent message pairs with the newest draft written before it for that person, within `pairDays` = 14, once per draft, never when they wrote in between and never under 4 words; `as_is` is decided in code (word-level likeness ≥ 0.9 after the greeting, sign-off and signature block are set aside), otherwise the model says edited, rewritten or something else and which changes it sees, only from a fixed list (`TAGS`; anything else is dropped), plus a note of at most 25 words about that one person.

**Three layers, so one message never rewrites the whole thing**: (1) **notes on one person** after one message (4 at most, a year); (2) **how one teammate writes on one channel** (key `s:<teammate>@<channel>:<tag>`; style only: shorter, longer, greeting, sign-off, emoji, one paragraph, warmer, plainer, more formal) once the same change shows in `senderMin` = 5 compared messages and a quarter of them, and twice as often as its opposite; (3) **what fits a situation** (key `c:<class>.<kind>:<tag>`; content only: no call ask, call ask, closing question or none, more specific, less recap, lighter or firmer ask; class client, partner, network or other, kind reply, follow-up or reconnect) after `sitMin` = 3 messages to `sitPeople` = 2 different people.
A draft sent on another channel teaches content only.
A rule stays while drafts written with it go out unchanged, lapses after 120 days with nothing new behind it or three messages the other way, and at most 20 are in force.

*Job* (`scripts/fn_drafts.mjs`, `PROMPT_V` d4, so the first run rewrites everyone): people are the two campaigns as before plus every other contact tied to a conversation in the feed, a conversation note or a WhatsApp thread (never Do Not Contact, Priority 9 or 11, or our own companies); the history is the feed in threads with at most 3 outside people (a booking notice or calendar invite is labeled automatic and is never our last message), conversation notes read per message, Zoho meeting descriptions (`draft_meeting_notes`, new in `fetch_zoho.py --set review`; `match_people` gained Contact Types, Assigned and LinkedIn; both queries checked against Zoho read-only), WhatsApp threads, and pasted words as our message.
Each request carries who wrote last and our last message (read in code, `standing`), the person's notes, the rules for that sender, channel and situation, a target length moved by the sender's usual ratio, the last 3 drafts for the person, and up to 3 **real messages the same teammate sent to three other people**, names masked, mass sends left out; a draft that carries a proper noun found only in those examples is written once more without them.
The model returns the **situation** (`sit`: who they are to us, where things stand, what was agreed, a day they asked us to wait for, what lands with them, what to avoid), kept only where the quote behind a line is in the record on the right side; a wait day must be ahead of today, within 180 days, and theirs.
Rules and examples are not part of a draft's input hash, so a new rule reaches at most `DRAFT_LEARN_ROLL` = 60 drafts a run; switching a rule off rewrites the drafts that list it.
Budgets `FN_DRAFTS_MAX_CALLS` 1,500 drafts and `DRAFT_LEARN_MAX_CALLS` 150 comparisons a run.
Outputs: `fn_drafts` (rows add `sit`, `cls`, `rules`, `notes`, `prev_n`, `ex`, `core`; `open` only for campaign people, so Possibly missed is unchanged) and new dataset `draft_learn` (a run row, `rule` rows with what each rests on, `week` rows = drafts sent as written, edited, rewritten or set aside by week and sender, the last 80 `pair` rows), sealed together in `drafts.sealed.json`; `draft_learn: []` in `DS_DEFAULTS`.

*Backend* (`backend/learn.js`; D1 `sent_words`, `learn_switch`, `learn_log`): `POST /sent/words {zid, day, text}` needs an existing sent mark for that person and day, 2 to 4,000 characters, within 7 days, 80 a person a day, and seals the words (AES-256-GCM under a key only the backend holds); `DELETE /sent/words`; clearing the mark removes them; `GET /marks` adds `words` as who, day and length, never the text.
`GET /learn/switches`, `POST /learn/switch {key, off}`: a rule or one person's notes (`p:<zid>`) by a login that may change Zoho, `all` only by a login that manages logins; logged.
`GET /learn/export` answers only the job's proof (`x-cc-job`) and hands it the words, the saved edits (`draft_log`) and the switches.
Limited, shared, look-only and demo logins are refused.

*Page*: `artifact/drafts-learn.js`, `drafts-learn.css` (public site only, after `marks.js`; pure rules `moveOf`, `usedOf`, `totals`, `ledeOf`, tests `tests/drafts-learn-view.test.mjs`) put **Where things stand** above every suggested message (one sentence, a track naming both sides with the marker on whoever holds the move, what was agreed in their words, what lands, what to avoid) and under it what the draft was written with, each rule and the person's notes with a switch; one dialog, **What the drafts have learned** (also `#learned`): the weekly number, every rule with its evidence and switch, the last comparisons.
A switch takes effect at the next daily run and says so.
`marks.js`: the I sent it picker has an optional box for the words (Use the suggested message copies the draft as it stands), and a mark already made offers Add what you sent and Remove the words.
`search.js`: the contact brief shows the daily draft when one exists (Ask Claude and the team's saved edit work there too), with the plain template one click away.
`follow-rank.js` and `fn-today.js`: a day they named rests the row until it comes and their message is not a reply owed, unless they have written since the draft was made; a step a conversation note says we owe still stands.
Ask Claude's person pack carries the situation and the notes.
In the demo these routes are answered in the browser and only a length is kept.

*Measured on the live data, Dec 17* (read-only): 858 contacts have a conversation on record by the bot's own link, 715 are eligible, 495 already had a draft, so **220 more people** (157 in no campaign, 45 clients); with the 909 drafts of that day the first run is about 1,130 draft calls.
Cost is an estimate, not a measurement: 3 to 4 cents a draft, so roughly $35 to $45 once, then only people whose records changed.

**When this was written the job had only met a stand-in API** (its first real run is at the end of this entry), and no pasted word has been saved on the live backend.
Limits: it learns only from what reaches the dashboard, so a LinkedIn or WhatsApp message nobody pastes and the bot never captures teaches nothing; the model's read of what changed is held to a fixed list but is still a read; the situation is as current as the last daily run; Today's queue and Possibly missed do not read the wait day; the demo's made-up drafts carry no situation.
A merge runs `backend.yml` (three new tables) and the first real run is the next daily job.
Tests: 507 unit tests pass (17 rules, 5 backend, 3 view, 2 for the wait day); outside the repo, the real job against a stand-in API on sealed synthetic inputs (`/tmp/dl`: 24 + 24 checks over two days, then an unchanged run making no call, the comparison budget carried to the next run, a switch rewriting the drafts that used it, and the leak redo) and `/tmp/zc/t-dl.cjs` (55 Playwright assertions on the locked synthetic build with the real Worker code: the situation, the rules and switches, the dialog, the words sealed and never returned, the brief, the wait day, a manager's switch for everything, a look-only login refused), with the earlier suites rerun unchanged (72, 32, 11, 9, 25, 4, 51, 38, 53; `t-md` main's own 48 of 49) and the demo build opening with no page error and no request leaving the page.

**Merged to `main` on Dec 17, 2026 at 16:27 UTC (`9034516`; Hemang: "Yes go ahead").**
The backend deploy passed every check (125 tests; the job's export refuses a wrong proof, the words and the switches refuse the deploy check), and the site build and the leak guard passed.

**The first real run** (the daily job started by hand at 16:29 UTC, 21 minutes in all): 1,098 people, 903 in the two campaigns and 195 others with a conversation on record (the morning's estimate was 220); 1,097 drafted, 1 reply that did not parse and is tried again at the next run, 1,103 model calls.
Learning: 5 sent messages compared with the draft before them, 4 new notes on people, no rule in force yet (a teammate's habit needs five compared messages), no pasted words, 1 saved edit read from the backend, examples drawn from 2,308 messages our side really sent, no draft written again for a leaked name.
The job prints no token counts, so the cost of the run was not measured.
On the live page after the build the job started (Chrome, a remembered device signed in as Himanshu, read-only): 1,097 of 1,098 drafts carry a situation; by who wrote last, 296 are waiting on them, 86 on us and 715 have no dated message from either side on record; 196 carry an agreed line and 3 a day the person named; 902 carry an earlier draft to compare with what gets sent; the situation, the written-with line, the message box and the I sent it control show under a row of Follow up in this order.
The client whose case started this reads as a client selling with the demo we built, and his draft answers his last update with a question about it and asks for no call; no agreed line was written for him, because no message on record says he will call when ready.

## Email drafts, what was wrong

*Part of [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups).*

**Email drafts, what was wrong** (the 247 on the live page that morning read beside the 402 emails our side had really sent people outside in 150 days; counts only are kept here).
125 ended on how short the reply could be; every one of the 247 asked its sender to check something, mostly things the dashboard already held; 96 had nothing newer than 90 days behind them and many wrote as if it were going on; one thanked someone for a meeting still two weeks ahead, because the job never told Claude what day it was or which meetings were booked, held or called off; 78 email and LinkedIn drafts named Founder Network to the person it files; 18 opened on who we are; 45 promised to send something nobody had offered; 13 were held to 20 words because that was the length of someone's chats; some went to our own people.
Of 85 drafts compared with what was sent since Dec 17, none had gone out as written, and 16 rules had been learned almost entirely from two holiday mailings.
The team's own emails are warmer and more specific (median 49 words from Mack, 88 from Shruti), carry the link or the next steps and close on a statement.

## Email drafts, what changed

*Part of [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups).*

**Email drafts, what changed.** `scripts/draft_facts.mjs` (pure, `tests/draft-facts.test.mjs`): each request opens with today's date and dated facts from our own systems (meetings booked, held, missed or called off, agreements, open tasks and promises, deals, who introduced them, what their company does and told us) and says what the message is **for** (answer, confirm a booked meeting, follow a meeting, continue, reconnect, and so on), worked out in code.
`fetch_zoho.py --set review` therefore also reads `brief_events`, `brief_tasks`, `sign_docs`, `introductions` and `intro_links`, and the drafts step gets the sealed `firms` and `partners` files.
`backend/voice.mjs`: an email voice per teammate apart from the short-message one, a guide per channel, what no message may do, the only three links a message may carry (the booking page, akhani.us, careers), and worked examples with made-up people; Ask Claude's revisions read the same file.
`scripts/draft_check.mjs` (pure, `tests/draft-check.test.mjs`): every message is read in code after it is written (a placeholder, an invented link, a day or time nobody agreed, a relative day, an offer with no sentence behind it, an internal label, a reply-size formula, an opening about us, a generic subject, a repeat of what we last sent, length) and goes back **once** with the faults named; what is left is told to the sender.
The check line is empty unless only the sender can settle it.
A reply by email carries its thread's own subject (`same_thread`).
Nobody on our own team gets a draft.
History per person 45,000 characters.
`PROMPT_V` is d5, so everyone's draft is rewritten, in two steps: **the first run after a change of instructions writes only `FN_DRAFTS_FIRST_RUN` = 40** (the most recent conversations, email given three places in five, `firstPick`), so they can be read before the next day's run writes everyone else's; until then a person keeps the draft they had, and it is called out of date only when something was said since (`outdated`).
Setting the repo variable `FN_DRAFTS_MAX_CALLS` low holds the second step back.

**Learning starts clean**: a message sent to three or more people teaches nothing (`massOpenings`), the rules learned before are dropped, notes on one person stay, and `GET /learn/export` also gives the job the I sent it marks.
Test team file: `--team`.

## Suggested messages by channel, and LinkedIn chats read a message at a time

**Suggested messages by channel, and LinkedIn chats read a message at a time** (Hemang, Dec 23, 2026: "Is learning (for drafts) using the different sources? Based on where we talk with someone (texts, email, linkedin etc) we may have different kind of message that we send"; built on branch `drafts-by-channel` from that question and from reading the first 40 drafts under the new instructions; merged, see the end of this entry).

**Supersedes**, in the two entries above it on drafts: content lessons shared between LinkedIn and WhatsApp, a chat screenshot learned as LinkedIn, the earlier unsent drafts handed to the writer, the check line as a free sentence, and `PROMPT_V` d5.

*Parts of it kept elsewhere: [A fault under everything that reads the feed](chief-of-staff-feed.md#a-fault-under-everything-that-reads-the-feed).*

- **Every channel is its own school** (`draft_learn.mjs`).
  How a teammate writes (length, greeting, sign-off, tone) was already learned per teammate and channel; what a message says (asks for a call, ends on a question, more specific, …) is now learned per channel too: situations end in `_email`, `_whatsapp`, `_text`, `_telegram`, `_chat`, LinkedIn plain.
  The real messages shown as examples come from the draft's own channel when it has two or more, another chat only as a fallback, and email never mixes with chats.
  **Text** is a channel of its own, with its guide, example and length; the bot reads no phone texts, so it learns only from words pasted with I sent it (none yet).
  A screenshot that does not name its app is channel `Chat`: it decides no channel and teaches none unless it is plainly the draft itself.
  **A screenshot that names its app counts for that app** (`app` on every parsed note: LinkedIn, WhatsApp, Text message; used wherever a card names one); none of the 129 screenshot notes does yet, so the bot's builder is asked for it in `scripts/cos_note_contract.md` §4, with the account and clock at the top of a LinkedIn block, which `li_chat.mjs` already reads.
- **What the sources held that day** (our own messages in 240 days, approximate): email 216 to 78 people, LinkedIn 763 to 446, WhatsApp 1,300 to 66, screenshots 148 to 63.
  Comparisons of a draft with what was sent: 37 on record, 26 LinkedIn, 7 email, 4 WhatsApp, and no rule in force since learning restarted, so email learning is thin until more goes out.
- **What reading the 40 drafts showed, and what changed.**
  (1) A subject said "today's 10:45 meeting": today, tonight, last night and by today are caught in the subject and the text.
  (2) 36 of the 40 carried a check line and 29 of them only passed the writer's doubt to the sender (on all 1,097 live drafts: 857 doubts, 213 remarks, 23 fine, 4 empty): anything uncertain is now left out of the message, a doubt sends it back once, a remark is dropped, and the line is only for a question of theirs nothing answers, a file to attach, a choice or a figure to confirm (`checkKind`, `checkLine`, `moneyLine`).
  (3) Two calls nobody from their side joined were written about as held: `saidEmpty` reads the call's own summary, the call becomes one they were not on, and nothing said on it reaches the message; `call_solo` and `call_days` use the same test.
  (4) One person with two Zoho contacts got two drafts that contradicted each other, and three Priority 1 Founder Network people have a second bare contact holding their emails, so theirs was written blind: `samePeople` joins a bare copy to the worked contact (same LinkedIn profile, or the only two with that name made within 31 days with nothing against it), one message is written from both and shown on either, and a copy of someone excluded gets none.
  Zoho is not changed; merging is done from Quality Assurance.
  (5) Some were greeted by the wrong name: `callName` takes what they sign, then how we have greeted them, then the first word of the first name (1,082 of 1,097 unchanged).
  (6) A teammate was named in the third person in their own message, our partner portal was not recognized as ours, and three carried a price only said on a call: each is caught (`own_name`, `amount`, `amount_heard`).
  (7) Two messages of one day keep their order, and one known only by its day counts on that day.
  (8) Drafts nobody sent are no longer shown to the writer; they are still kept, to be compared with what goes out.
- `PROMPT_V` is d6, so **the first run after a merge writes 40 again and the next one everyone else** (about $37 at the measured price).
  Checks: 629 unit tests pass; the five daily jobs run against stand-in APIs with a LinkedIn block in the feed (each message on its own side, no block left in any request); the page suites give what `main` gives at the same hour (the few that fail there have fixtures from before the drop-downs, the Vendor role or the date); the standalone demo builds; no invented test name matches any of 31,447 contact and connection rows, and no existing note changes how it reads.
  Undo: the splitter is one call in the lock step and one in each job.
- **Merged to `main` on Dec 23, 2026 at 12:30 UTC (`35aa12c`; Hemang: "Sure")**; both deploys and the leak guard passed.
  **The first real run** (the daily job started by hand the same minute): 674 LinkedIn chats read into 1,272 messages, 40 drafts written and 1,054 waiting for the next run, $1.37, 14 sent back once with their faults, 4 second contacts joined, 38 comparisons and still no rule in force.
  The 40 were read against their records: 4 ask the sender to settle something, where 36 of the 40 before them did.
  Two faults were left, both fixed in the next entry: one email with no subject, and one person who got two messages because a booking had made a second contact holding only a first name.

## An email always has a subject

*Part of [The LinkedIn refresh, and two draft fixes](linkedin-and-networks.md#the-linkedin-refresh-and-two-draft-fixes).*

**An email always has a subject** (`fn_drafts.mjs`, `draft_check.mjs`): when the only thing wrong is a missing or generic subject, that one line is asked for on its own (`SUBJECT_SYSTEM`, effort low) and the message stays as it is; one that is still missing is told to the sender (`no_subject`), and an email kept from an earlier run with no subject is written again.
The rule for a subject has one copy (`SUBJECT_RULE` in `backend/voice.mjs`), so the instructions are unchanged and `PROMPT_V` stays d6.

## A booking's contact is the person we already work with

*Part of [The LinkedIn refresh, and two draft fixes](linkedin-and-networks.md#the-linkedin-refresh-and-two-draft-fixes).*

**A booking's contact is the person we already work with** (`samePeople`): a bare contact is joined to the worked one when both carry the same email address, however long ago they were made, or when it holds only a first name and its address spells the last name of the one person with that first name.
In Zoho that day 7 of the 17 contacts holding a single word fit one of the two.
Zoho is not changed; merging them is still done by hand.

## Suggested messages for whoever is due one

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**Suggested messages for whoever is due one** (`scripts/draft_order.mjs`, tests `draft-order`): at most `SET.aDay` = 200 a run (`FN_DRAFTS_MAX_CALLS`), in this order: a reply we owe (newest first), a meeting in the next 7 days or held in the last 10 with nothing since, something we said we would do in the last 30 days, then follow-ups by Priority (1 and clients, 99, 3, 5, none) and the follow-up order's own score.
Nobody we wrote to in the last 7 days, who asked us to wait, declined, or no channel reaches.
A message whose situation has not changed stands; one that repeats what we sent them, or a sentence two other people already have in theirs, goes back once (`draft_check.mjs` `sharedWith`, `wrong_sign`).
Everyone else keeps the message they had.

## Everyone's message written in one afternoon

**Everyone's message written in one afternoon, and what reading them showed** (Hemang, Dec 24, 2026: "draft any and all messages that you can"; and his standing request of Dec 23, to focus on the drafts "and how those should and can be improved"; branch `plan-by-hand`, merged that day at about 8:10 PM IST).
Eight runs between 1:27 and 2:21 PM IST wrote 1,193 messages; each of the 1,087 people on the list has one written by the rules in force (version d6), and none was left waiting or failed.
The daily run on `main` at 4:15 PM then wrote 46 of them again by the old rules, because this branch was not merged yet; it was merged that evening and the messages were run once more (see The daily jobs by hand in `claude-and-jobs.md`).
Before that afternoon, 198 people nobody is about to write to still had one written by older rules.
More than 150 were read in full afterwards, every reply we owe and every message around a meeting among them.
Most were good: they answer what was asked, name the right day and say what they rest on.
These faults were found and put right:

- **A feeling nobody had.** About 40 of the first 887 said that something the person said "has stayed with me", or that the sender had "followed" their work.
  The cause was one of our own worked examples in `backend/voice.mjs`; it now opens on what was said and when.
  `FEELING` in `draft_check.mjs` sends such a line back.
- **Our own records.** 8 told the person what we do or do not have "on record"; `FILED` now covers records and notes.
- **An email that asked for the person's email address** (`ASKS_ADDRESS`). A chat may ask for it.
- **A verb after a day read as a date.** "December 9 may have" was taken for May 9 and reported as a day not on record; a month in small letters after a number no longer counts (`daysNamed`).
- **A company whose name looks like a website** was reported as a link nobody had checked; the person's title and company are now part of what a message is held to.
- **Half of someone's history.** One message said sorry for a silence of three weeks to someone met the week before: the bot knew that person three times, and only one record was tied to their contact.
  See [One person with several mailboxes](chief-of-staff-feed.md#one-person-with-several-mailboxes).
- **Who else wrote on a thread was not said.** A colleague of theirs had sent us two candidates, and the message asked as if the role were theirs.
  Anyone else on an email thread is now named, and said to be a colleague when they write from the same firm's domain (`otherOn`).
- **An email that came back.** Twelve messages were suggested by email to addresses that had just sent one back, and told the person so.
  A notice that an email was not delivered is now no message from anybody (`BOUNCED`): it says that the address it names does not work.
  Until Zoho holds another address or they write by email again (`deadMail`), the message goes by LinkedIn when one of us is connected with them; otherwise it stays an email, with "find an address that works first" under it.
  This one was built after the last run, so those twelve are written again by the first run after the merge.

**`FN_DRAFTS_ALSO=all`**, set by `until`: after everyone who is due come those we wrote to in the last week, then everyone else whose message is out of date.
The run's log now says why people are not due, in numbers.

*Not solved*: a contact that holds two people gives one of them the other's words (one such contact, in Zoho), and a contact made as a test gets a message like anybody.
A role someone sent us candidates for is still asked about as if it were theirs in one message: nothing on record says whose role it is.

*Tests*: `draft-check` (2 new and more cases), `fn-drafts-job` (2 new), `feed-derive`, `feed-tidy`; 793 pass.

*To undo*: take `FEELING`, the last three lines of `FILED`, `ASKS_ADDRESS` and `mustGoBack` out of `draft_check.mjs`, and the line that calls it out of `fn_drafts.mjs`; take `BOUNCED`, `deadMail` and the wrapper around `usualSender` out of `fn_drafts.mjs`.
A message already written stays.

## Write one now

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**Write one now** (`ask.js`; `/ask` kind `write`, `backend/write.js`, table `draft_made`): in the contact brief and in every list, wherever there is no message or the one there is out of date.
A host leaves `<div class="cc-ask-slot" data-write-zid="<contact id>">` (`data-write-again="1"` under an old message, `data-write-sent="1"` where the row already carries I sent it).
The teammate can pick the channel and the sender; it opens on whoever on our side was last in touch, else the CRM owner.
Same voice, channel guide and checks as the daily ones, with lookups, sent back once with its faults; one of the 100 asks a day; saved for everyone by a login that may change Zoho.
The daily run leaves it standing until something happens (14 days) and learns from what was then sent.

## Two reasons messages were written twice

**Two reasons messages were written twice** (found on Dec 26, 2026, while measuring where the Claude plan goes; Hemang had asked "can you take a look at how we can improve the system to be more efficient?"; built on branch `faster`).

**On `main` since Dec 26, 2026, 5:05 PM IST** (Hemang: "Go ahead").

On Dec 25 the two daily runs wrote 180 messages, 60 of them for people who were due.

- **A new rule was meant to reach 60 messages a day and reached 60 a run.** The daily job starts twice (Cloudflare's timer, and GitHub's own schedule as a backup), so 120 messages were rewritten only because the team's edits had taught it something. The day's count is now kept with what it has learned (`rolled`, for 20 hours), and the second run writes only for those who are due.
- **A holiday word was read as somebody's name.** A finished message is checked for words carried over from the examples it was shown, such as another person's name. In the days before Christmas nearly every example said Christmas, so 55 of 109 messages, and 40 of 71 in the second run, came back as if they had taken a name, and were written again without any example: twice the cost, and further from how the team writes. On an ordinary day it is none to two of fifty. Holidays, time zones and the ordinary words around them are now known (`EVERYDAY`, `scripts/draft_learn.mjs`), and so is the ending of a company's name.

Which words set the check off is now written down in the sealed run row (`carried`), never in the log, because until now nobody could see them. That the words were holiday words is the likely reading of the numbers; the first run after the merge shows them.
**The first run on it** (Dec 26, 2026, 10:09 PM IST): 66 messages, 6 of them due and 60 only for a new rule. None was written again without examples, where the run of that afternoon, still on the old code, had 19 of 62; `carried` is empty. A message took 8,400 tokens read and 600 written, where the second run of Dec 25 took 13,400 and 1,350.
The count of 60 began with this run, so the runs of that day together wrote 120 for a new rule once more; from the next day on it is 60.
Tests: `tests/draft-learn.test.mjs`, `tests/fn-drafts-job.test.mjs` (three days in a row on made-up people).
Undo: `DRAFT_LEARN_ROLL` (60) is how many a day; the holiday words are one list in `scripts/draft_learn.mjs`.
