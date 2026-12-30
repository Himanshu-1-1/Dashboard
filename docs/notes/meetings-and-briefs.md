# Meetings and meeting briefs

Files: `artifact/upcoming.js`, `artifact/upcoming.css`, `artifact/meetbrief.js`, `artifact/meetbrief.css`, `scripts/meeting_briefs.mjs`, `scripts/meeting_brief_rules.mjs`, `scripts/b2b_ff.py`, `scripts/b2b_briefs.py`, `scripts/b2b_briefs_task.md`, `scripts/ff_summaries.py`, `scripts/ff_summaries_task.md`, `jobs/meeting-briefs.yml`

Tests: `tests/meetings.test.mjs`, `tests/meeting-briefs.test.mjs`, `tests/meeting-briefs-job.test.mjs`, `tests/meetbrief-view.test.mjs`, `tests/feed-derive.test.mjs`

**How it stands** (Dec 29, 2026)

- A meeting is held when Zoho says Completed, a team-calendar entry nobody cancelled has passed, or a recorded call ran 5 minutes or more: once per person per Central-time day, and never on a day the team marked, or a recording or a note shows, as not having taken place.
- Every tab reads that from one calc, `met_days` (`window.CC_MET(id)`, `CC_METBY()`), which `artifact/meetings.js` works out from one list of meetings, `all_meetings`. Do not use Zoho's own meeting counter, and do not put a meeting together from its sources again.
- Briefs are written three times a day by Claude Opus 5.6, with no word limit on any part (version b3), for everyone with a meeting from 2 days back to 7 days ahead, people not in Zoho included.
- Which meeting, who leads it, every date and source, and what may read as Stated are decided in code, never by the model.
- On a person's page the brief folds to one line. It is open the first time, then the way that browser last left it.

**Also changed by**

- [Meetings for everyone, and Possibly missed](follow-up-lists.md#meetings-for-everyone-and-possibly-missed)
- [Sales Engine call, Dec 9, 2026: the other four changes](rounds.md#sales-engine-call-dec-9-2026-the-other-four-changes)
- [Sales Engine call, Dec 16, 2026: the first round of fixes](rounds.md#sales-engine-call-dec-16-2026-the-first-round-of-fixes)
- [Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card](rounds.md#shrutis-dec-17-review-meetings-met-recently-the-zoho-only-list-and-the-linkedin-card)
- [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups)
- [One list of meetings](integration-layer.md#one-list-of-meetings): where every meeting comes from

Oldest first below; where two entries disagree, the newer one stands.

## b2b_ff and b2b_briefs: recorded calls and the partner meeting briefs

Datasets `b2b_ff` and `b2b_briefs` (Fireflies): `b2b_ff` is one row per B2B prospect on a recorded call in 2026 (Zoho contact ID, start time, minutes, held flag, matched by email, domain or name, Fireflies ID; calls with anyone from asinpa.com left out), built by `scripts/b2b_ff.py` (`pages` joins fetched pages, `build`, `merge` for the daily window, `jsfile` writes `ff.js` without the Fireflies ID).
`b2b_briefs` is the Partner meeting briefs (talked about, still open, ask next, drive the next meeting; `calls` = Central-time days with a held call), kept current by `scripts/b2b_briefs.py` (`inputs` lists prospects whose held calls changed, agents follow `scripts/b2b_briefs_task.md`, `merge` validates and refuses email addresses and phone numbers).
Both are uploaded files on the private Claude Dashboard.
On the public site `b2b_ff` travels as `ff.js` on the orphan `ff-snapshot` branch and `b2b_briefs` sealed as `b2b.sealed.json` on `b2b-snapshot`.
Scheduled tasks refresh both, ahead of the 12:30 UTC site build: weekdays 5:19 AM CT for calls from the last 21 days, Sundays 4:13 AM CT rebuilding all of 2026.
Fetched pages, summaries and contact details stay in a scratch folder.

## Meetings today and coming up opens collapsed

**Meetings today and coming up opens collapsed** (Hemang, Dec 9, 2026: "keep this collapsed"; branch `upcoming-collapsed`).
The card is first on B2B Today and ran to a full screen, so on every visit it shows only its title, the count line and a button, Show the N meetings (`.cc-up-toggle`, `aria-expanded`, `st.open` in `upcoming.js`); the chips, the day tables and the note sit in `.cc-up-more`, which is not drawn while closed.
It stays as chosen for the visit and across redraws, and is not remembered between visits.
Tests (outside the repo): 4 assertions added to `/tmp/zc/t-se2.cjs` (44).

## Meeting briefs

**Meeting briefs** (no part has a word limit since Dec 23, 2026, and Claude Opus 5.6 writes them: see Claude Opus 5.6, email drafts, briefs and lookups. Hemang, Dec 9, 2026, from Mack's "Akhani Meeting Prep" handoff and the Partner Discovery Document sample; his answers that day: the dashboard writes them, shown in both Meetings today and coming up and the contact brief, for everyone with a meeting booked whoever owns them, personal notes in, NeoSapien out, company looked up on the web, the dashboard's own meeting count, scores proposed by Claude, the dialog's existing look; built on branch `meeting-brief-preview`).

*Job*: `scripts/meeting_briefs.mjs` with its pure rules in `scripts/meeting_brief_rules.mjs`, run by `jobs/meeting-briefs.yml` three times a day (11:40, 17:40 and 00:40 UTC = 5:40 AM, 11:40 AM and 6:40 PM Central in standard time; also by hand).
It reads `python scripts/fetch_zoho.py --set briefs` (new set: `brief_people` = every contact with no address or phone, `brief_events` = Meetings linked to a person from 400 days back, `brief_tasks` = tasks on people that are open or were closed in the last 180 days, `brief_accounts` = company websites, plus `review_deals`, `contact_notes`, `sign_docs` and `wa_threads`; a join link is turned into online or in person inside the fetch and never written out) and the sealed `cos` (feed, team calendars, `b2b_cal`), `ffsum`, `lidm` and `shruti` files.

**Who gets one**: a Zoho contact with a meeting from `BACK_DAYS` = 2 days back through `AHEAD_DAYS` = 7 ahead (Central-time days), from a Zoho Meeting linked to them, `b2b_cal`, or the feed's calendar meetings (so a non-B2B person whose meeting is only on Outlook gets a brief, though the Meetings card does not list that row); the same meeting in two sources within 15 minutes is one; a cancelled copy never counts.
Left out: Do Not Contact, our own team (the feed's internal people, or an Account that is Tech Transpire, True Lean or Akhani), and a Who that is a Lead.
The brief is for the first meeting that has not ended (`pickTarget`); with none ahead it is the after-call brief for the next conversation.

**Decided in code, never by the model**: which meeting, who leads it (Assigned when a teammate, else Mack; the spoken lines use that teammate's voice from `backend/voice.mjs`), our last message and theirs with date and channel (only messages actually on record, so a draft is never treated as sent), every date and source shown, that Why they are coming may read Stated only with their own message or a call behind it (else Inferred, with the question that confirms it), that a personal note is kept only from their own message or a call and never on health, money, legal or family trouble (`PERSONAL_BAN`), an action's due date (only one a cited task or promise carries), owner, and done (only with a Completed Zoho task, a done promise, or a cited record), that an open Zoho task or open promise the model left out is still listed (unscored), and that an action citing nothing on record is dropped.
Records: the feed's email, WhatsApp, Telegram, LinkedIn and Fireflies items the person takes part in (the latest call keeps the opening and the close of its transcript, 14,000 characters; a call Fireflies already summarized is not repeated), Fireflies summaries, the bot's conversation notes through `notes-engine.js` itself (an exact-message note becomes one record per message with its side), Zoho meeting descriptions once the meeting has left the window (until then the description rides with the meeting line, so a meeting passing never looks like a new record), WhatsApp threads (internal groups skipped), reviewed LinkedIn status lines; 42,000 characters, links, addresses and numbers scrubbed.
Action candidates: Zoho tasks, the feed's commitments (open or done), the live Next: clauses from `actionItems`, and Fireflies action items from the last 90 days.

**Company research** is a separate call with the web search tool (`web_search_20250305`, at most 4 searches; `pause_turn` continued): told only the company, its Zoho website (or, for a public booking, the booker's email domain, never the address and never a free mailbox) and the person's name and title; business facts only; kept 14 days per person; only sources the search itself returned are kept and shown as links; a 400 saying web search is not enabled turns it off for the run and the brief says so (`MEET_BRIEFS_WEB` = 0 turns it off on purpose).
A new booking with no company, no domain and nothing on record gets a standard brief written in code with no model call (`thin`).

**Incremental**: a person goes back to the model only when their records, facts, candidates or research changed (`hh`) or a new meeting is booked (`target`); `MEET_BRIEFS_MAX_CALLS` = 60 a run, soonest meeting first; model `MEET_BRIEFS_MODEL`, else `DEAL_SIGNALS_MODEL`, default `claude-sonnet-5-5`, 9,000 tokens at effort medium with one retry with the thinking off when no text comes back.

**The brief used for a meeting** (`freezeUsed`): the last brief written before the meeting started, set once when a run first sees it started, kept 14 days, never rewritten.
A brief stays published 30 days after the person's last meeting.
Output dataset `meet_briefs` (a `run` row and one `brief` row per person: `meeting`, `written_for`, `last_meeting`, `by`, `stage`, `who`, `last_told`, `last_out`, `last_in`, `why`, `open`, `lead`, `validate`, `ask`, `outcome`, `attention`, `detail`, `actions`, `gaps`, `src` for every cited id, `web`, `n_rec`, `last_ff`, `used`, `thin`, `stale`) sealed as `briefs.sealed.json`, with the cache as `briefs_state.sealed.json`, on the orphan `briefs-snapshot` branch; in `refresh.yml`'s sealed loop and leftover check and `DS_DEFAULTS`; the job starts a site build only when the published rows changed.

*Page* (`artifact/meetbrief.js`, `meetbrief.css`; **public passcode-locked site only**; script before `upcoming.js`, stylesheet beside `ask.css`; `window.CC_MEETBRIEF` `{get, has, count, node, rules}`): the document's layout, **The 3-minute brief** (nine questions: who, what we last told them, why they are coming, how to open, what to lead with, what to validate first, the ask, a good outcome, what needs attention first), **Detailed brief** (eleven rows, folded), **Action items from earlier conversations** grouped Overdue, Open and Completed with the score out of 10 = value to us 0 to 4 + fit 0 to 3 + direct impact 0 to 3 (open when something is overdue), Not on record (what the brief could not state), and the brief used for the last meeting.
Lines to say aloud are set as speech, so what to say and what to know never read alike; no tables, so `CC_SORT` and the row icons leave it alone.
Worked out in the page: **Interaction #N** = the days a meeting was held before the meeting's day, as the contact brief counts them (`window.CC_BRIEF_FACTS`, new in `search.js`), plus one, so it cannot disagree with the Meetings line; which actions are overdue today; and What needs attention first = the top overdue action, else what the brief named, else the top open action.
Shown (1) at the top of the contact brief, under the header and above Insights, where it replaces the older four-field Partner meeting brief for that person (`b2b_briefs` still shows for someone with no meeting brief), and (2) in Meetings today and coming up: each person with one has a Meeting brief button that opens the three-minute brief under the row, with Open the full brief, and the count line says how many of the people have one.
Ask Claude's `personPack` carries the brief's stage, why, ask and open actions, never its personal notes.
Not done: nothing reads LinkedIn profiles; NeoSapien is not a source; the Founder Network pages and the partner view do not show it; a brief is only as current as the last run (GitHub can start a scheduled run late, and the evening run already writes the next day's).
Tests: `tests/meeting-briefs.test.mjs` (9) and `tests/meetbrief-view.test.mjs` (3; 248 pass); outside the repo, `/tmp/mb` (the real script against a mock API on sealed synthetic inputs: 31 assertions on the first run plus caching, the frozen brief, web search off and empty answers) and `/tmp/pc/t-mb.cjs` (43 Playwright assertions, `SE=1 MB=1 bash rebuild.sh`), with every earlier suite rerun unchanged (53, 25, 4, 73, 32, 11, 44).
No real record has been through the job yet: the first real run is the first one after the workflow reaches `main`.

## Meeting briefs: the first real run and five fixes

**Meeting briefs: the first real run and five fixes** (Hemang, Dec 10, 2026; built on branch `brief-fixes-dec10`).
The first real run was started by hand on Dec 9, 2026 at 18:37 UTC (the 17:40 UTC scheduled slot never fired): 20 people with a meeting Dec 7 to Dec 16, 17 briefs written, 3 failed, 32 model calls, 12 company lookups, web search on for the key.
The site build the job dispatched deployed successfully two minutes after another build of the same commit, yet the published `data.lock.json` stayed the earlier one; a third Refresh dashboard run started by hand 14 minutes later carried the briefs (cause not found; when a build opens `briefs.sealed.json` and the page still says the dataset is not in the build, check the file's `last-modified` and run Refresh dashboard again).
Reading three briefs on the live page found six faults; Hemang approved five fixes and **declined blocking linkedin.com in the company web search** (a LinkedIn post can still come back as a web source; do not re-propose).

**1. A reply that does not parse** (the three failures: a double quote inside a text value): both prompts now say never to use the double quote character inside a value, and `writeBrief` asks once more when `JSON.parse` fails (the same request with the rule restated; with the thinking off when the first reply was cut off at the limit), never repairing the text by hand; twice unreadable is a failed brief, retried on the next run.
The run row and log line carry `reasked`.

**2. Interaction number** (one person read #1 while their own brief cited a recorded call; the contact brief's count for someone outside B2B reads Zoho Meetings and the feed, never `ff_summaries`, and misses a calendar entry the page's data does not link): the job publishes `held` on each brief row at publish time (`heldDays` in the rules: one row per Central-time day `{day, cal: [Zoho|Outlook], rec, done}` from calendar entries that have started, never the meeting the brief is for, and recorded calls the person took part in), and the page's `mergeHeld` adds a job day the contact brief does not have when it is a recorded call, a team-calendar entry or a Zoho meeting marked Completed (a Zoho meeting nobody marked Completed adds nothing, as on the rest of the page; a day `CC_MEET_VOID` says did not take place stays out).
So the number can now exceed the Meetings line of the contact brief, and the count row says how many days came from the job; the model is told the same count.
`search.js` is unchanged.

**3. Stale items** (a Zoho task due in September led What needs attention first): `groupActions` (the job's and the page's copy, kept identical by a test) has a fourth group, `stale`: an open item more than `STALE_DAYS` = 45 days past its due date (the same line as B2B Today's `TASK_STALE`; exactly 45 is still overdue), oldest first.
It is never Overdue, so never what `attentionOf` picks; the page lists it last as To close or re-date with one line saying to close it where it is recorded or give it a new date, and every count line adds "N to close or re-date".
The model sees such a candidate marked clean-up and is told never to name it as the attention item.

**4. In person** (a meeting titled "In Person: …" read Online, because Outlook puts a Teams link on every invite): `saysInPerson(title)` (in person or in-person; never "not in person", and never a title that also says online, virtual, remote or names a call app) sets the merged meeting's mode to in person in `mergeMeetings`, so the row and the prompt agree.
Meetings today and coming up applies the same rule to a row's own Zoho title, and follows the brief's meeting when that brief is for the same meeting (within 15 minutes), since the card never sees an Outlook subject.
Who we spoke with's online and in-person meeting cards are unchanged, so their goals still count such a meeting as the calendar has it.

**5. The meeting itself as an action** ("Join the Dec 9 call"): `isTheMeetingItself` drops an action that opens on join, attend, be on, show up for, dial into or take part in, names a meeting, names the brief's own meeting day (`namesDay`: Dec 9, December 9th, 12/9 or the ISO day), holds no further work (before, ahead of, and send …) and cites no Zoho task or recorded promise, which always stays; the prompt says the same.
`PROMPT_V` is `b2`, so the next run rewrites every brief once (about 20 model calls; company research is cached 14 days and is not repeated).
Not changed: Ask Claude's line about the brief still lists every open action with its due date.
Tests: 4 added to `tests/meeting-briefs.test.mjs` and 2 to `tests/meetbrief-view.test.mjs` (254 pass); outside the repo, `/tmp/mb` (45 assertions on the real job against a mock API, plus an unchanged second run making no call and a reply that never parses failing that one brief only) and `/tmp/pc/t-mb.cjs` (51), with every earlier suite rerun unchanged (53, 25, 4, 73, 32, 11, 44).

**Merged to `main` on Dec 9, 2026 at 23:17 UTC** (Hemang's go-ahead) and checked on the first real run with the fixes, started by hand at 23:21 UTC: 24 people, 24 briefs written, 0 failed, 1 reply asked for again and read the second time, 28 model calls; the three people whose briefs had failed have one; every row carries `held`; the person who read #1 beside a recorded call reads #2; the September tasks sit under To close or re-date and no brief leads on one; both meetings titled in person read In person.
The three actions left that open on Join or Attend are a different meeting and two completed items about past calls, which the rule keeps on purpose.
The scheduled slots have still never fired on their own (two runs, both by hand), so check Actions before trusting that the briefs are current.

## Both campaigns shown, and the Founder Network line in the meeting brief

**Both campaigns shown, and the Founder Network line in the meeting brief** (Hemang, Dec 10, 2026: someone in both B2B and Founder Network should show as both, and a Founder Network person's brief should say Mack may know more than we have; built on branch `both-campaigns-preview`).
Before this the label was one campaign, the B2B tag winning, so a Founder Network person in the B2B campaign read B2B alone.

**Display only**: which list a person is worked on is unchanged (`campOf`: the B2B tag wins; Possibly missed, the reply lists and Founder Network Today scope exactly as before).
A person whose `qa_contact_rows.camps` holds both `rp` and `fn` now shows both: My day draws two pills on every row (`campsOf(z, camp)` in the rules, `pills` in the view; a step-in row on a B2B person shows both too); Meetings today and coming up reads B2B and Founder Network in its Campaign column and lists the person under both the B2B partners and the Founder Network chips (`r.fnAny`; `r.fn` stays Founder Network only); Possibly missed and the search results and contact brief header (`campText` in `search.js`) read B2B and Founder Network.

**In the meeting brief** (`fnNoteOf` in `meetbrief.js`, pure, tested): anyone with `fn` in `camps`, in B2B or not, gets one line under the stage, in the row's three-minute brief and in the full brief: a Founder Network (or Founder Network and B2B) pill and "Mack may know more about them than we have on record, so check with him before the meeting."
It is worked out in the page from Zoho's Relationship Type, so it shows on briefs already written and the job and its prompt are unchanged; a person not in Zoho gets none.
Founder Network here is Relationship Type, as everywhere on the page; the `Founder_Network` tag alone does not count.
The two earlier branches of the day, `meeting-dupes-fix` and `follow-never-filter`, were merged to `main` (`db5d707`) and checked live: that day's meeting rows went from 13 to 10 and the Never messaged chips showed.
Tests: 1 added to `tests/myday.test.mjs` and 1 to `tests/meetbrief-view.test.mjs` (298 pass); outside the repo, `/tmp/pc/t-bf.cjs` (16 Playwright assertions, `SE=1 MB=1 BF=1 bash rebuild.sh`), with the earlier suites rerun unchanged (53, 25, 4, 51, 40, 9; `/tmp/zc/t-md.cjs` gives the same 47 of 49 on `main` at that hour).

**Merged to `main` on Dec 10, 2026 (`f8d82ad`; Hemang: "Yes and update the data as well")** and checked on the live page, read-only: 143 contacts are in both, the two B2B and Founder Network people with a meeting that day read both labels, and their brief carries the line.
No Zoho change was needed: the person he had pointed at already holds Founder Network in Relationship Type and the B2B tag.

## Meeting briefs have no word limits

*Part of [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups).*

**Meeting briefs have no word limits.** Every "at most N words" is gone from both prompts and every cut from `validateBrief`; the record read for a person went from 42,000 to 120,000 characters, and `scrub` keeps plain dates it used to blank.
The jobs now share one copy of that rule (`scripts/scrub_rules.mjs`, `tests/scrub-rules.test.mjs`): a range of years, a date with a time after it and a column of amounts are facts and stay, and a phone number goes whichever hyphen it was typed with.
The page (`meetbrief.js`) heads the part The brief (it was The 3-minute brief) and draws paragraphs and lists.
`PROMPT_V` b3 rewrites each brief once.

## One meeting rule and one count on every tab

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**One meeting rule and one count on every tab.**
Calc `met_days` (`b2b-today.js`; one row per Zoho contact: the days met, the last, the next, and what saw each day; `window.CC_MET(id)`, `CC_METBY()` in the page script): Zoho Completed, a team-calendar entry that passed and nobody cancelled, or a recorded call of 5+ minutes, once per person per Central-time day, unless marked or read as not having taken place.
New dataset `meet_days` (`meetDays` in `feed_derive.mjs`, `{zid, day, at, cals}`) brings the team calendars for everyone in Zoho; they had reached the page for B2B prospects only.
Overview, ICP, Founder Network (both engines), Sales process, the 90-day card, the networks, Possibly missed, the contact brief and Ask Claude read it.
`CC_RULES.period` (Aug 17, 2026 to Jan 31, 2027; `fn-engine.js` keeps its own copy) and `CC_RULES.daysOff` / `workdays` (Thanksgiving week, Dec 25, Jan 1, Jan 18) decide every pace and every "working days left"; a meeting on a day off still counts toward its week.
Signed partners are calc `signed_partners` (a signed agreement in Zoho Sign or a partnership deal at Closed, one row a partner).
The Closed Won card names who signed and has no deal at Closed.

## The brief on a person's page can be put away

**The brief on a person's page can be put away** (Hemang, Dec 28, 2026, 8:22 PM IST, with a picture of a person's page and a frame around the whole brief: "Can you make this collapsible"; branch `brief-fold-agent-copy`; `artifact/meetbrief.js`, `meetbrief.css`).

- The card's title is now a line that opens and closes it, as Send a New Year wish above it does. It works as [Who to contact, in order can be hidden](b2b-tab.md#who-to-contact-in-order-can-be-hidden) has since Dec 24: open the first time, then the way that browser last left it, for whoever is opened next (`cc-brief-meeting-shut-v1`, a flag and no name).
- Put away, the line still says when the next meeting is, or the day the brief was written when none is booked, and how many action items are overdue.
- Only there. Under a row of Meetings today and coming up and on My day the brief already opens and closes with its row.
- **"Nothing is booked next" beside a booked meeting**, seen in the same picture: the sentence came from the brief, and the job looks 7 days ahead. The page knows every booking (`CC_BRIEF_FACTS`), so it now names that meeting and says from which day the brief is and that a new one comes in the week before. On that day 4 of the 40 briefs without a meeting were wrong about it.
- **A word cut in half**, in the same picture too: until Dec 23 every part of a brief was cut at a number of characters, and those of people we met before then are not written again. `mend` shows the whole sentences of such a part (or the whole words, with an ellipsis, when it holds no whole sentence). A brief written since is never touched. What Ask Claude reads of it is mended too.
  9 of the 65 briefs on the page had such a part, each time the status under the title.

*Checked*: a unit test for `mend`; 14 page checks on made-up data (the mouse, the keyboard, the next person, new data, a reload, another browser, the folds inside), light and dark; the person in the picture on the live data, looking only.

**On `main` since Dec 28, 2026, 15:10 UTC** (`c0ca916`; Hemang: "Sure"), and checked on the live page, looking only.

**Undo**: `opts.fold` and what it draws in `node`, and `mend` where the rows are read, in `artifact/meetbrief.js`.
