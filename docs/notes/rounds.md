# Rounds: calls and reviews that changed several parts at once

**How it stands** (Dec 27, 2026)

- Each entry is a call or a review and everything built from it. The files for the parts it changed point here.
- Dates in the titles are the day of the call; the build is usually the same night.

Oldest first below; where two entries disagree, the newer one stands.

## Dec 7, 2026 fixes

**Dec 7, 2026 fixes (Hemang), all live.**
B2B Today's five meeting stages sit in one card with chevron headers (the separate arrow strip is gone).
The contact brief (`search.js`) opens on Insights, Email, Action items and Latest conversation, with everything else folded under Everything on record (`insightsFor`, `lastContactOf`); a stale next step (from a conversation 14+ days old) says so.

**Who wrote an item is its sender, never the mailbox direction**: our own email lands as inbound in every other team mailbox, so `dir` is never read for that (`fromThem`, `fromUs` in the brief; Founder Network Today stops reading `cos_digest` directions once the feed loads).
An email from them with no text kept (a meeting acceptance, an attachment-only send) is contact, not a message to answer.
Across 322 contacts with mail this took reply-owed from 79 to 15, checked against Outlook.
Founder Network Today: touches carry exact times, so a reply later the same day counts; a same-day message from us counts as the reply unless both carry times and ours came first; a LinkedIn message reviewed as needing no reply is not owed by date alone; the engine's reviewed LinkedIn reply now ages out after `replyDays` (a full timestamp had made `dayNum` NaN).
The view defines its own `str` (a client deal created after the review threw).
`notes-engine.js` strips HTML from Zoho rich-text notes (`stripTags`), which had hidden the opening date.
The brief reads Mack's `li_dm` for everyone, not only B2B.
B2B Deals Created lists every Referral Partner deal at any stage, met or not, with its Referral Agreement status (`rpAgreement`), and every list there has a Referral Agreement column.

## Sales Engine call, Dec 9, 2026: the first changes

**Sales Engine call, Dec 9, 2026: the first changes** (Hemang: make the eight changes from the call, and a ninth, a name opens the brief everywhere; built on branch `sales-engine-dec9`; items 4 to 7 wait on his answers, see the end).
Checked first in Zoho and on a copy of the bot's `cos.db` (read-only).

**WhatsApp follow-ups count** (`spoke.js` `waDays`, `waLine`, `waBlock`; `itemsOf` takes a third argument): Who we spoke with read only the bot's conversation notes, so a follow-up on WhatsApp was missing (Shruti: Cary Bradford, Dec 8).
It now also reads `wa_threads`: a person counts on each tracked Central-time day our side wrote to them there, once, like any follow-up, and under the same B2B-only rule.
One-to-one chat: any message from our side.
Group chat (or a thread with no Source line): only on a day one of our messages names the person by first name, because the bot files community, committee and family groups on the people in them and a message to a group is not a follow-up with each member.
Internal threads, Leads and people not in the build never count.
A phone-time message is placed on the day it carries.
The entry's line is our last worded WhatsApp message that day, marked (WhatsApp), or (also on WhatsApp) when a note or the sheet already counted them, and its drop-down shows that day's messages (who, time CT, words; a third party reads Someone else in the chat).
It can only be as current as the bot's WhatsApp note in Zoho: on Dec 9 the Ergon thread's note still ended Nov 30 although the bot held the Dec 8 messages, so that follow-up appears once the bot rewrites the note.
Not counted toward new two-way conversations.

**LinkedIn coverage line** (`drawCov`, `.cc-spk-cov`, dataset `b2b_coverage`, now in `DS_DEFAULTS` and read for the first time): under the cards, the last Central-time day each LinkedIn account is fully logged by the bot, and in amber which account is not read through the period's last day, so a low day is not mistaken for a quiet one.
This is the dashboard's half of "Shruti's LinkedIn follow-ups are missing": the cause was the bot, whose scan of her inbox could not find a browser signed in to her LinkedIn on Dec 7 and Dec 8 (five runs `not_found` or `failed`, two that read it stopped at 10 conversations with 31 and 35 over the cap), while conversation notes kept arriving from Mack's inbox and screenshots (200 in four days).
The "wrong Craig" was the same thing: the Dec 8 entry on Craig Roth is right (the calendar and the recording are his intro call that morning); Shruti's follow-up was with Craig Gleason and was not captured.
Nothing in `C:\chief-of-staff` was changed.

**Priority 3 to 1 with one button** (`zoho-change.js`, tag `tw`): the two-way card's lists are recognized by their Reply on record column, and a row at Priority 3 with a reply on record carries Set Priority 1 in Zoho in the reply cell (so the Priority cell still sorts as a number), through the usual confirmation, log and Undo; Priority 1 rows and look-only logins get nothing.
Decided on the call at 34:34: a list and a button with a person checking each one, nothing moves on its own.

**A name opens the brief** (`rowlinks.js`): one capture-phase click handler on the document; a plain left click on a link to a Zoho Contact whose text contains a word of that person's name (`nameWords` from `qa_contact_rows`) opens `CC_BRIEF`, and the Zoho icon beside it is the way into Zoho.
Still Zoho: a link that does not read as the name (`NOT_A_NAME`: Open in Zoho, a campaign label), a contact not in the build, Ctrl, Cmd, Shift, Alt or middle click, anything under `data-nobrief`, a link inside another dialog, and the partner view (`#cc-pv`), which is shown to partners.
Such links get the tooltip Open <name>’s brief (`retitle`).
`rowOpens` in `b2b-today.js` opens the brief when `CC_BRIEF` exists (the private dashboard has none and keeps Zoho), and in Who we spoke with the name in a list is a button to the brief (`whoNode`) while the rest of the line still opens the notes.
Left as it was: the classic Founder Network views, whose names open that tab's own profile drawer.
Tests (outside the repo): `/tmp/pc/t-se.cjs`, 24 Playwright assertions on a synthetic build with WhatsApp threads and coverage rows (`SE=1 bash rebuild.sh`), and `/tmp/zc/t-tw.cjs`, 11 on the locked build with the real Worker code and a fake Zoho; the earlier suites rerun unchanged (53, 73, 32) and the unit tests pass (230).
The other four changes from the call are the next entry.

## Sales Engine call, Dec 9, 2026: the other four changes

**Sales Engine call, Dec 9, 2026: the other four changes** (Hemang, the same evening: "Do all and merge at once", taking the recommendation where a question had been asked; same branch).

**Marks** (`backend/marks.js`, routes `GET /marks`, `POST /marks`, `POST /marks/clear` in `worker.js`, D1 tables `marks` and `mark_log`; page `artifact/marks.js`, `marks.css`, public site only, script after `zoho-change.js`): decisions the team makes on the dashboard that Zoho has no field for, shared by everyone.
Three kinds: `meeting_void` and `meeting_held` (ref `<contact id>|<Central-time day>`, one replaces the other) and `noacct_dismiss` (ref the contact id).
Everyone signed in reads them; only a named login in `CHANGE_ALLOW` sets or clears one, never the shared login, a look-only login or the deploy check; every set and clear is logged with who and when; ids, days and teammates' names only, an optional note cut to 160 characters with addresses and numbers removed.
Nothing here touches Zoho.
When marks arrive or change the page calls `dash.recalc()` (new in the data layer of `site/index.html`: clear the derived values and redraw on the same data).
The activity log's What was changed does not list marks yet.

**A meeting that did not take place** (item 4: a partner who never joined showed as met, because a past calendar entry counts as held unless every copy was cancelled, and the old entry stayed when the call was booked again): `window.CC_MEET_VOID(contactId, day, src)` answers null (counts) or why not, and every place that counts meetings held asks it: `mtg_people` and `mt3_meetings` (`b2b-today.js`, a few bytes each; the private dashboard has no `marks.js`, so nothing changes there), the rebuilt days in `p1move.js`, and `meetingsIn` in `spoke.js`.
Order: the team marked the day did not take place (never counts, whatever saw it); the team marked it did take place (counts); otherwise, when nothing but a calendar saw it (no recording, not Completed in Zoho) and one of that person's conversation notes shows on that day that it was missed or moved, it does not count.
The reading is `missedDays` in `notes-engine.js` (`MISSED_RE`: did not join or show up, could not make it, no-show, missed the call, resend the invite, a new invite, reschedule, waiting for you on the call, the call did not make it to my calendar): for an exact note the day of each message that says so, because a LinkedIn note carries every message since the last one and yesterday's "waiting for you on the call" must not void today's meeting; for a prose note its own day, unless the same note says the call is on today (`STILL_ON_RE`).
Run over the 800 real notes on Dec 9 it marked 13 person-days, and against the bot's calendar only one of those had a calendar-only meeting still standing (the Dec 8 one that started this); the rest were already cancelled on every copy, had a recording, or had no entry.
In Who we spoke with a missed meeting leaves the count, the card of its kind says "N did not take place", and it is listed under Did not take place, not counted with the reason; each meeting row carries Did not take place, and each missed one It did take place, for a login that may mark.
Not covered: the Founder Network pages, the contact brief's own rebuild for people outside B2B, the partner view and the 90-day tracker still count such a day.

**Dismiss on the no-Account list** (item 7): `window.CC_GAP_SKIP(contactId)` drops a dismissed person from `b2b_account_gaps`' no_account rows, so both tiles and the section's red follow; `marks.js` adds Dismiss to each row of the two no-Account lists and, under the section, a fold Dismissed from the no-Account list (N) with who dismissed whom and Restore.
A dismissed person leaves the fold once Zoho holds an Account.
The wrong-deal tile has no dismiss.

**Connected at Priority 3 with no reply in 45+ days** (item 5; `artifact/p3quiet.js`, public site only, after `p3check.js`, reusing its styles; a second collapsed row in `#b2-p3` under the pending-requests check, following the same CRM Owner tab): Priority 3, LI Connect Connected, not Do Not Contact, our last message `QUIET_DAYS` = 45 or more days old, nothing from them since, no meeting held since and none booked; longest silence first.
Our last message and theirs are the newest across Mack's reviewed `li_dm`, `li_twoway` for both accounts, the bot's notes per message (`lastSides` in the engine), `b2b_mail_people` and one-to-one `wa_threads`, each only when loaded; the card names the LinkedIn export's date, since a reply after it that the bot missed is not there.
Counted, not listed: people written to inside the 45 days, people who answered or met us after our last message (they belong at Priority 1), and people never written to on any channel the dashboard reads.
`zoho-change.js` recognizes the table by its Days with no reply column (tag `quiet`) and adds Set Priority 9 in Zoho, confirmed, one person at a time.
Shruti's own one-way LinkedIn messages are seen only through the bot's notes, so her list reads low.

**Meetings today and coming up** (item 6; `artifact/upcoming.js`, `upcoming.css`, public site only, script after `p3quiet.js`; card `#b2-up`, first on B2B Today under the playbook link): from the start of today (CT) through `AHEAD_DAYS` = 7, every Zoho Meeting linked to a contact and every uncancelled `b2b_cal` meeting, one row per person per meeting (the same meeting in both, within 15 minutes, is one row naming both), grouped by day, with time CT (India time in the tooltip), person (opens the brief), company, Priority, CRM Owner, online or in person, and where it was seen; chips Everyone (the default) and B2B partners; a meeting earlier today stays, marked.
Not seen: a meeting with nobody linked in Zoho, a non-B2B person's meeting that is only on Outlook, and one booked through the other side's link until it reaches a team calendar.
The planned partner discovery document is not part of this.
Deploy: `backend.yml` creates the two tables and now also checks that `/marks` answers and that the deploy check may not set one.
Tests: `tests/marks.test.mjs` (4) and 3 added to `tests/notes-engine.test.mjs` (236 pass); outside the repo, `/tmp/zc/t-se2.cjs`, 40 Playwright assertions on the locked build with the real Worker code and a fake Zoho (each piece, the two meeting buttons both ways, restore, the Priority 9 confirmation, and a look-only login seeing the marks with no button and refused by the backend), with every earlier suite rerun unchanged (73, 32, 53, 24, 11).

## Live check in Chrome, Dec 9, 2026

**Live check in Chrome, Dec 9, 2026** (Hemang: check everything is working; signed in as Hemang on the live page, nothing changed in Zoho and no mark set).
Every tab drew with no page error and no failed dataset, the backend answered, and the day's pieces were all there on real data (WhatsApp follow-ups from the day notes, the coverage line, the missed meeting, Dismiss, the 45-day list, Set Priority 1 and 9 with their confirmation, upcoming meetings, a name opening the brief, Ask Claude, the activity log).
Two faults found and fixed on branch `check-fixes-dec9`.

**The two-way card never read the conversation notes**: `b2b-today.js` passed `CC_NOTES.isBotNote` and `parseNote` straight to `filter` and `map`, which hand them the row's index as `settings`, so every row after the first failed the title test, `ntBy` was empty since Dec 3, 2026 and the list's note said conversation notes were not in the build.
Each is now called with the row alone.
On the live data that day the fixed call found 85 people who wrote back, 14 of them Priority 3 people missing from the 73 listed, and 10 of the 20 under Priority 1 with no reply found.

**Never pass an engine function that takes a second argument straight to `filter` or `map`.**

**A group chat's follow-up line** in Who we spoke with is now our last message that day naming the person (`line` on each `waDays` entry), not our last message in the chat, which can be meant for someone else.
Tests (outside the repo): `/tmp/pc/t-twnotes.cjs` (4, failing on the old code) and one assertion added to `/tmp/pc/t-se.cjs` (25).

## Whole-dashboard review, Dec 10, 2026, and what Hemang chose from it

**Whole-dashboard review, Dec 10, 2026, and what Hemang chose from it.**
The activity log's first day (Dec 9, the day it shipped; one day, and Hemang's own time includes checking) showed 151 active minutes, 139 of them on B2B Today, mostly Follow up in this order, the contact brief and Meetings today; Today's queue, Do this next, the Priority 3 queue and the Chief of Staff action items got none, Founder Network one minute, Mack five in all.
B2B Today was 25 sections and about 20 screens tall.
Six improvements were proposed; his answers: **(1) My day**, a new first tab that opens by default for a named login, with the opening tab each person's own choice saved against the login; one list per owner with a campaign label; the dashboard's existing look.

**(2) Path to target** card on My day and the Deals tab, and the digest written as a spec for the bot.

**(3) "I sent it"** is a mark in the dashboard's own database, **never a Zoho note** (Hemang: everything logged in Zoho comes from the sources themselves through the bot).

**(4) Data health** indicator, top right, on every screen.

**(5) Load** what is used first.

**(6) No tab is pruned**, now or later (Hemang: a tab unused today may be used later; do not re-propose).

**The private Claude Dashboard is retired**: it is no longer updated and nothing is deleted, so notes above about keeping its copy in step are history.

**Kept in the back pocket, not built**: merging the TaskList board (repo `Himanshu-1-1/TaskList`, Supabase, per-person logins, a daily feed that already gathers tasks from Fireflies, the bot, Telegram and Jira) into the dashboard as a Tasks tab on the same database, with a tasks-only sign-in for people who should not see CRM data; never move its data into the dashboard's database.
Until then My day for someone who owns nobody opens on everyone with a person picker.

## Review of the whole app, Dec 16, 2026

**Review of the whole app, Dec 16, 2026** (Hemang: which secrets are missing, and is it complete).

**Secrets, confirmed from that day's runs**: `JIRA_EMAIL` and `JIRA_API_TOKEN` are not set (no Jira tasks in Your tasks); `ZOHO_WRITE_REFRESH_TOKEN` works but lacks contacts.CREATE, accounts.READ, accounts.CREATE and notes.CREATE (Box Byte adds and notes are refused by Zoho); `ZOHO_BOOKS_REFRESH_TOKEN` is set and opens 2 organizations with invoices, customerpayments, contacts and settings READ, and lacks bills, expenses, banking and vendorpayments READ, which the planned expense and bank review needs; `ZOHO_BOOKS_ORG_ID` is read by nothing yet, so whether it is set cannot be seen; `ANTHROPIC_WORKSPACE_ID` is empty and optional; `DASH_USERS` still holds the five original passwords and is read only by a carry-over step that no longer inserts anything, so it should be deleted; the rest are present and work.

**Found**: the `data-snapshot` branch (Oct 13, 2026) is a readable `data.js` on the public repo: 94 deals with names and amounts, about 1,000 people's names, titles and companies, 94 meeting titles and 55 task subjects, no email addresses; it predates the lock and should be deleted in GitHub, with the fallback to it removed from `refresh.yml`.

**Both done the same day**: Hemang deleted the branch in GitHub (it answers 404 and the repo has no forks) and the fallback was removed from the site build (branch `drop-data-snapshot`, merged to `main` as `72c8da8` on Dec 16, 2026 at 04:14 UTC at his go-ahead; the build on it passed and deployed).
What the deletion cannot undo: a copy anyone took while the branch was public, and GitHub can keep a deleted branch's commit reachable by its ID until its own clean-up runs or GitHub Support purges it on request.
Only 14 of 38 unit test files run in CI (the backend's), and about 20 browser suites live outside the repo on one workspace.
Google sign-in for the accounting sheet was proven on Dec 12 (branch `google-wif-check`) but no job uses it, so pay is still imported by hand.
The shared passcode still opens the dashboard (`team: true`).
86 remote branches, about 55 of them merged previews.
Still held or waiting: no demo login has been used on live, Akash has no login, `closer-preview` is unmerged, the Founder Network scorecard period ends Dec 18, 2026, and the private-repository plan is not started.

## Sales Engine call, Dec 16, 2026: the first round of fixes

**Sales Engine call, Dec 16, 2026: the first round of fixes** (Hemang, Dec 17, 2026 IST, after the team walked the accountant through the dashboard on that call and several numbers looked wrong; built on branch `sales-call-dec16`; live since Dec 17, 2026, see the end of this entry).
Read-only checks first, on the live build, the Chief of Staff feed, the call's recording and the team's Telegram notes; then his answers, one by one.

**Supersedes**: the Dec 2 rule that a past Zoho meeting counts in Who we spoke with on its own, the Dec 1 chips over that section's lists, the Dec 9 rule that B2B Today's owner filters open on the signed-in person, the Nov 30 Mark Completed in Zoho tile, and the Nov 19 LinkedIn connection targets block.

**What was wrong**: Who we spoke with and Pipeline movement counted meetings by different rules, so the same day read differently on two cards; a meeting titled in person read online because the invite carried a call link; a moved meeting counted on its old day from an invite nobody cancelled plus a ten-minute recording with only our own account speaking; a booking that only Zoho held counted as met; three partners were missing from Pipeline movement only because the card had opened on one CRM owner; emails were never follow-ups; Introduced a client counted a lost deal and listed the wrong deals.

**One meeting rule, on both cards** (Hemang: "Sure"): a meeting is held when an uncancelled team-calendar entry has passed, a recording of `FF_MIN_HELD` = 5 minutes or more exists, or Zoho says Completed.
`b2b-today.js`: `ffHeld(b2b_ff, ff_summaries)` (recordings from both lists, so a call the daily summaries hold counts for the stages too) and `teamSaysHeld(id, day)` (a day the team marked It did take place counts even when only Zoho holds it); `mtg_people` and `mt3_meetings` take `ff_summaries` as an input.
`spoke.js` `meetingsIn`: an entry with no calendar copy, no recording and no Completed status is listed under **Not counted** with "in Zoho only: no calendar entry or recording confirms it" (`gone.why` = `unconfirmed`), unless the team marked it held; a summarized recording under `MIN_CALL_MIN` = 5 minutes is not a meeting.
`marks.js` `CC_MEET_VOID` order: the team's Did not take place mark, then the team's It did take place mark, then Zoho Completed (counts), then a no-show recording, then any other recording (counts), then the notes rule for a day only a calendar saw.

**A no-show from the recording** (`scripts/feed_derive.mjs` `callSolo`, `speakersOf`, `SOLO_MAX_MIN` = 15; dataset `call_solo` `{zid, day, at, mins}`, written by `lock_site.mjs`, in `DS_DEFAULTS`): a recorded call with an outside guest where at least half the lines carry a speaker label, there is exactly one speaker, that speaker shares no word of three letters or more with a guest's name, and the call ran under 15 minutes; a person-day is a no-show only when every recording with them that day is one.
Shown as "only our side is on the recording, so nobody joined".

**Who we spoke with is B2B partners only** (Hemang: "Everything in that section should only be B2B"): follow-ups, two-way conversations, meetings and the not-counted notes; the All / B2B / Founder Network / Not tagged chips are gone (`segsOf` stays for the rule).

**In person wins** (Hemang: a title saying in person wins over a call link, and a place on the invite means in person): `modeOf` reads in person first, from the calendar's `mode`, from dataset `cal_inperson` (`calInPerson` in `feed_derive.mjs`: person-days whose live team-calendar entry is titled in person; `{zid, day}`), or from a Zoho venue that is a real place; `fetch_zoho.py` `classify_meeting_venue`, `says_in_person` and `real_place` do the same for Zoho (a place is what is left of the venue once links are taken out, when it is not a call service's name or a phone number); `scripts/cos_feed.mjs` `meetingPlace`, `saysInPerson` and `realPlace` do the same for `b2b_cal` (Outlook writes "Microsoft Teams Meeting" into Location, which is not a place).

**The feed script change runs only once the repo copy is copied to the laptop and compared by hash**, which needs Hemang; until then in person comes from the title and from Zoho.

**Emails count as a follow-up** (Hemang: "Yes"; `mailDays` in `feed_derive.mjs`, dataset `mail_days` `{zid, day, n, by}`): one row per person per Central-time day our side sent them a worded email, in threads with at most three outside people, over 120 days; `spoke.js` `itemsOf` takes it as a fifth argument, the entry reads "<name> emailed them (N emails)" marked (email), or (also by email) when a note already counted the person, and its drop-down says the day, the count and whose mailbox, never the words.
Decided in the rule after measuring the live feed: the feed holds one copy of a message per team mailbox it reached, so the same words from the same sender on the same day are one email; a shared mailbox the bot knows only by its address is shown by its short name ("info@"), never the address; and mail a system sent in our name is not a message: of 422 emails from our side to Zoho contacts in 120 days, 152 were a booking service's notices and 22 were calendar invites, which arrive as mail under the meeting's own title (`AUTO_TITLE`, `AUTO_TEXT`, a title equal to a team-calendar meeting's), while a reply under such a title still counts.

**Mark Completed in Zoho is gone** (Mack on the call: Zoho is a record and Outlook is a record, let the system work out which is true): the tile and its list on Who to talk to next, My day's rows for it, the two lines in the contact brief's What's left to do, the one-click button on that list (`zoho-change.js` tag `mark`), and the step in the 3-a-weekday drop-down; the banner over the meeting stages now reads "N past meetings are in Zoho only" and asks for nothing where a calendar or recording shows the meeting.
Kept: the contact brief's Change in Zoho fold can still mark a past meeting Completed, since that is one of the three ways a meeting counts.

**Owner filters on B2B Today open on Everyone** (Hemang: "Yes"; My day stays on the person): `ownerTabs` in `b2b-today.js`, `follow.js` (its remembered owner key is no longer read) and `p1move.js`; Pipeline movement says so in a line when an owner is chosen.

**Introduced a client** (Hemang: a lost deal does not count): `referral_links` now carries Deal Name, Stage and Account; `b2b_people` counts a partner's open and won referred deals (`REF_LOST`), keeps every referred deal in `intro_deals`, and the step opens Client deals referred by B2B partners: partner, their company, the referred deal, the client, stage and CRM owner, with a line counting partners whose only referral was lost.

**Priority 3 replies, still a manual check** (Hemang: never automated): the two-way card splits Priority 3 with a reply into the last `P3_RECENT_DAYS` = 30 days and older, each opening its own list, a Last reply column carries the day with its year, and the flag asks for a check instead of telling anyone to move people.

**Wording**: Pipeline movement has a key for its three kinds of number (in a box, on an arrow, dashed) and its note states the meeting rule; Possibly missed says in one line what it lists, per place; Follow up in this order has Hide the list / Show the list, remembered in `cc-follow-shut-v1`; the Connections and connection requests block is removed from the LinkedIn card (Mack: an old metric).
`demo/world.js` gives its referral rows the new fields.

**Checked on the live data** (Dec 16, 2026, evening Central; the branch's files and the three derived lists loaded into the live page in Chrome, read-only, nothing saved): the no-show rule found 4 person-days in the feed, the two recent ones being the two the call had questioned; 18 person-days are titled in person; 356 emailed person-days in 120 days, 126 of them B2B partners (39 people).
Dec 15 went from 9 meetings, all online, to 4 online with 2 listed as not counted, and 44 follow-ups to 46; Dec 14 went from 7 online and none in person to 3 online and 2 in person with 1 not counted, and 23 follow-ups to 26.
Pipeline movement under Everyone then shows the same people as Who we spoke with for both days.
Priority 3 with a reply read 15 in the last 30 days and 34 older.
Introduced a client stays at 7 until the first build with the new query, then 6.

**Limits**: a no-show is read only from a recording, so a guest who never joined a call nobody recorded still counts from the invite unless the team marks it; the speaker test needs speaker labels; an email sent from a mailbox the bot does not read is not seen (two emails the team had logged for Dec 14 are not in the feed as mail); the booking and invite filters are patterns and a new notice format would count until it is added; a meeting that took place in person with no calendar entry and no recording counts only when it is marked.

**Not built, waiting on Hemang**: counting a LinkedIn note on each day our side wrote (he asked what it means; explained, not answered), the LinkedIn connections trend (four accounts or six), a one-confirmation move of several people to Priority 9, the action items section under Who we spoke with (decided: every source, anyone with a login may mark Not doing or Done), a name check against LinkedIn in Quality Assurance, the two-angle B2B result card, the Platform Providers tab (renamed from Partners; he asked for an analysis and a recommendation first), and an Add to B2B button that adds the B2B tag in Zoho beside Founder Network and changes neither owner nor Priority (needs the Zoho write token reissued with a tag permission).
Tests: 5 unit tests added (`tests/feed-derive.test.mjs` 3, new `tests/cos-feed-place.test.mjs` 2; 480 pass in all); outside the repo, `/tmp/pc/t-d16.cjs` (38 Playwright assertions on the synthetic build, `SE=1 D16=1 bash rebuild.sh`), with the earlier suites rerun: 53, 25, 4, 51, 16 unchanged; on the locked build 72 (its Mark Completed section rewritten), 32, 11, 44 (wording), 40, 9, 26, and `t-md` main's own 48 of 49.

**Merged to `main` on Dec 17, 2026 at 01:48 UTC (`aaccd72`; Hemang: "Sure")**; the site build and the leak guard passed.
On the live page (Chrome, a remembered device signed in as Himanshu, read-only): the build carries `call_solo` 4, `cal_inperson` 18 and `mail_days` 355; Dec 15 reads 47 followed up with, 4 new two-way conversations and 4 online meetings with 2 not counted and none in person; Dec 14 reads 26 followed up with, 3 online and 2 in person; Pipeline movement opens on Everyone (98) and shows the same people for both days; Priority 3 with a reply reads 15 in the last 30 days and 32 older; **Introduced a client reads 5, not the 6 predicted**: two partners' only referred deals are lost, not one; all 20 tabs drew with no page or console error.

**The feed script reached the laptop the same hour** (his go-ahead): the copy in `C:\cos-dashboard-feed` matched the earlier repo copy (sha256 `034512ea…`), was kept beside it as `cos_feed.prev-dec17.mjs`, and now matches `main` (`f5e7126a…`, 75,334 bytes); `publish_cal_place` was already on there.
Before its first scheduled run both copies were run with `--dry-run` on a copy of the bot's database, writing to a scratch folder that was deleted afterwards: the same 335 meeting rows with no other field changed; 23 rows change how they read, 20 from online to in person (13 because the invite's Location holds a place, both rows of the Dec 14 meeting among them, and 7 by their title) and 3 cancelled rows from not known to in person by their title; no place holds a link or an email address.
One misfire: a Location saying that someone will call (one row, in July) reads as a place.
Fixed on branch `feed-place-call-fix` (`CALL_WORDS` in `cos_feed.mjs` and `fetch_zoho.py`: a part of a location that says call, phone, cell, WhatsApp or FaceTime is never a place; test extended), **not merged and not on the laptop when this was written**, so the two copies of the feed script still match.
Also done in Zoho through the connector at his go-ahead: a contact whose last name was only an initial was given the full last name, and a second Contact a booking had made for a partner on Dec 9 was merged into the original record (email and phone taken from the copy, its meeting moved across).

**The call-location fix was merged on Dec 17, 2026 at 14:08 UTC (`c02c9dd`; Hemang: "Sure")** and the feed script was copied to the laptop again the same hour: the copy there (kept first as `cos_feed.prev-dec17b.mjs`) now matches `main` (sha256 `626a7291…`, 75,571 bytes).
Old and new were first run with `--dry-run` on a copy of the bot's database: 1,193 rows, the same but for the run time each row carries and the one July meeting, which reads online again with no place (33 of 338 meetings in person, where the old copy gives 34).
The Dec 17 copy had run on schedule every hour that day, and the live build carried 34 meetings read in person where it had carried 10.

## Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card

**Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card** (Hemang, Dec 17, 2026; branch `meeting-fixes-dec17`).
His answers: Met recently lists everyone met in the last 30 days, so a person with a meeting booked shows in two tiles; past meetings in Zoho only move off B2B Today into Quality Assurance; the LinkedIn card stays, with the live number on Connected, never messaged and every other tile labeled as Mack's export; the US-English word rule for drafts is not built ("Not yet").

**A recording by the build's own match** (`callDays` in `scripts/feed_derive.mjs`, dataset `call_days` `{zid, day, at, mins}`, written by `lock_site.mjs`, in `DS_DEFAULTS`): a Fireflies call of `CALL_MIN_HELD` = 5 minutes or more counts for every outside guest `matchPeople` ties to a Zoho contact, whatever address they joined from; skipped: anyone from an excluded company (`CALL_EXCLUDED`, asinpa.com), more than 6 outside guests, a summary that says nobody joined, and a short call with one voice (`oneVoiceOf`, shared with `callSolo`).
`b2b_ff` and `ff_summaries` match by the Zoho record's email, so a partner joining from a new employer's address read as never met.
`ffHeld` (exported as `CC_FF_HELD`), `mtg_people`, `mt3_meetings`, `spoke.js` `meetingsIn` and `p1move.js` add a `call_days` day only where `b2b_ff` has none for that person that day.

**Additional Email 1 and 2** are now read (`fetch_zoho.py`: the four `qa_contacts*` queries, `match_people`, `brief_emails`; `EMAIL_FIELDS` in `matchPeople`).
Zoho's `Secondary_Email` is on no Contacts layout: the API answers success and saves nothing, so a second address goes in Additional Email 1.

**A call moved to the note's own day is on** (`movedOn`, `namesDay`, `SET_AGAIN_RE` in `notes-engine.js`): a rescheduled call that names that very day, or today, no longer voids the day in `missedDays`; one moved to another day, or with no day named, still does.

**One meeting rule for every "met" on B2B Today**: the old `b2b_people` calc is `b2b_base` (its `met` is Zoho's Total Meetings Created), and `b2b_people` sets `met` from `mtg_people.n`, keeping `met_zoho` and `met_src` (`zoho` only when the meeting lists did not load); the funnel, segments, queue, email and LinkedIn cards follow it, `b2b_account_gaps` keeps Zoho's counter.
So a partner a calendar or recording shows as met no longer gets an Ask for a first meeting item.

**Met recently** (`met_recent` on `p1_meet_plan`): everyone met within `AGAIN_DAYS`, booked or not, with a Next meeting column; `group` is unchanged, so the tiles overlap by design and the note says so.

**Past meeting in Zoho only** is Quality Assurance check `c-mtg-zohoonly` (low, rows from `mtg_people.unmarked`), with `zoho-change.js`'s Mark Completed in Zoho button (`QA_LEAD`, `only: 'zoho'`); the banner over the meeting stages is gone (its element stays hidden as p1move's anchor).

**Each side's last message** (`follow.js` `sides`, `CC_FOLLOW_VIEW.sides()`): built for every B2B partner who may be contacted, any Priority; reads `mail_days`; an exact-message note is read per message, unknown senders skipped, and on one day our message counts as the later one; a note with no known sender counts by its kind as before.
The Priority 3 two-way lists gain a sortable Last from us column; the LinkedIn card's Connected, never messaged tile is live (connected by LI Connect or on Mack's LinkedIn, no message from our side on any channel) and the other tiles carry `Mack’s export, <day>`, with a line saying how old the export is.

**Checked on the live data, Dec 17, 2026** (the branch's files run inside the live page in Chrome, read-only): `call_days` 313 person-days for 127 people (114 B2B, 17 not in `b2b_ff`), 361 ms, matches by the bot's link 1,113, email 19, alias 4; held B2B partners 64 to 65 and funnel Met at least once 56 to 65; Met recently 14 to 18 (3 also booked), Ask for a first meeting 69 to 68; missed meeting days 19 to 18; the Zoho-only check lists 6; Connected, never messaged 102 (export) to 93 live (P3 71, P5 13, P1 9); the follow-up list moved one person, to Reply owed on a reply that came days after our message.
One Priority 1 contact went from 3 meetings to 18, because he sat in on the team's daily sales standup for three weeks in March and April: by the Nov 30, 2026 ruling internal recurring calls count, so it stands.
The partner's Additional Email 1 was set in Zoho through the connector at Hemang's go-ahead.
Tests: 3 unit tests (510 pass); `/tmp/pc/t-d17.cjs` 32 and the earlier page suites unchanged; `/tmp/zc` suites pass (t 75, t-roles 90 after a selector made unique for the new Sales process tab, t-demo 30), t-md main's own 48 of 49.

**Merged to `main` on Dec 17, 2026 at 18:54 UTC (`ed9ba0a`; Hemang: "Yes and update the data")**; the site build and the leak guard passed, and that build fetched fresh Zoho data.
Its lock step worked out 313 person-days with a recorded call (matches by the bot's link 1,118, email 19, alias 4).
On the live page (Chrome, a remembered device signed in as Himanshu, read-only): funnel Met at least once 65, Met recently 18, Ask for a first meeting 70, Past meeting in Zoho only 6, the LinkedIn card's source line showing.

## Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need

**Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need** (Hemang, Dec 22, 2026 IST, from the Dec 21 Sales Engine call and his evening call with Mack; built on branch `dec21-partners`).

*Zoho Setup* (done in his browser at his go-ahead): Priority on Contacts gained value **33** (signed referral partner whose partnership has ended), between 11 and 99; the field label of `Introduced_By_People` now reads **Alternate introducer**, and its other side reads People introduced (alt), since Zoho refused a related label equal to an existing field's.
API names are unchanged, so no query moved.

**Priority 33** is left out everywhere 9 and 11 are (`ACTIVE` in `fetch_zoho.py`, `CC_RULES.excluded`, every `['9', '11']` list in the add-ons and scripts), offered by the backend's Priority list, and gets its own row in the Partner Funnel Overview (P33, partnership ended, beside P9 and P11).

**A reason is required to move anyone off Priority 99** (`setField` in `backend/zoho.js`: for `contact_priority` from 99 to anything else, not an undo, a reason of 10+ characters or 400 with code `reason`; addresses and numbers scrubbed, 300 characters kept; stored in D1 `change_notes` (`change_id`, `note`) and returned on the change and by `GET /changes`).
The confirmation dialog shows a box for it and keeps the button off until it is filled; the Other… Priority list offers 33 to someone at 99.
B2B's Signed referral agreements card gained a third tile, **Left Priority 99** (`leftP99` in `p99check.js`, `LEFT_DAYS` = 120, from `p3_events`): who moved off 99, to what, when, Priority now and the reason, or Changed in Zoho directly, no reason recorded; informational, never red.

**Vendor** is a Relationship Type role (`ROLES.vendor` in `fn-today.js`, weight 0.05, no agreed test; in the backend's role list and QA's Founder Network values).

**Rename a demo login** (`rename` action in `backend/logins.js`, demo logins only; signs it out, the password stays, the key does not move; a Name of this demo login box on the Logins screen).

**Follow up in this order** has four labelled drop-downs (Priority, CRM owner, Meetings, Messages) with counts, and Reset filters when any is off its default, in place of the four chip rows (Hemang: too many filters).

**Last working day**: Who we spoke with's first preset and Pipeline movement's open on the last weekday on or before yesterday, worded Last working day (Yesterday when that is yesterday).

**Platform Providers by need** (`NEEDS` in `partners.js`, from the evening call): with nothing typed, a box lists what we need partners for (managed IT services and cybersecurity with SOC 2 needed now, SAP can wait), each with the Premium firms that cover it, or how many others do, or nobody, and a button that searches it; with a search, Who to call first names the top three by tier, recommendation, score and warmth (never Not a platform provider) and who to call there; a search ranks a name match first, then tier and score.
The no-tier label reads No tier: in our network, not pursuing.
Tiers and two new Accounts for partners Mack named on the call were set in Zoho through the connector the same night; the tier answers still open are his to give.
Tests: 527 unit (reason, Priority 33 option, `leftP99`, demo rename); outside the repo `/tmp/zc/t-dec21.cjs` on the locked synthetic build with the real Worker code and a fake Zoho, with t, t-p99, t-tw, t-pp and t-users giving the same results as on `main`.

## The dashboard reviewed as a person would use it, and what was built from it

**The dashboard reviewed as a person would use it, and what was built from it** (Hemang, Dec 24, 2026: "go through it as a human. Suggest things and suggest what can be improved", then "Let's do 1, 2, and 3 right now … And then do the smaller fixes as well"; his answers: someone in both B2B and the Founder Network counts in both; the scorecard targets keep their numbers and run on to Jan 31, 2027; the own-tabs tick only puts away tabs a person was given and brings them back; up to 200 suggested messages a day, by priority and never repeated, everyone else from a button; built on branch `review-dec24`).

**Supersedes** Mack's Oct 24 rule that a B2B-tagged person is left out of the Founder Network scorecard (the work lists still leave them to Shruti), "Founder Network wins over tags" for the counts, the Dec 18 end of the scorecards, Zoho's own meeting counter wherever a card said "meetings logged", the B2B tab as one long page, My day with the tasks first, a suggested message for everyone with a conversation on record, "no fallback" when API credit runs out, and the chance printed beside each person in Mack's and Shruti's networks.

*Parts of it kept elsewhere: [Whose login settings are whose](logins-and-roles.md#whose-login-settings-are-whose); [The menu: five sections, and under them only the open one's tabs](page-shell.md#the-menu-five-sections-and-under-them-only-the-open-ones-tabs); [One meeting rule and one count on every tab](meetings-and-briefs.md#one-meeting-rule-and-one-count-on-every-tab); [Lists that settle themselves](follow-up-lists.md#lists-that-settle-themselves); [Money](deals-and-targets.md#money); [The B2B tab in three views](b2b-tab.md#the-b2b-tab-in-three-views); [My day and the phone](my-day-and-tasks.md#my-day-and-the-phone); [Suggested messages for whoever is due one](suggested-messages.md#suggested-messages-for-whoever-is-due-one); [Write one now](suggested-messages.md#write-one-now); [When API credit runs out](claude-and-jobs.md#when-api-credit-runs-out); [Dec 24, 2026: the shared passcode retired, and the repository private for 38 minutes](build-and-lock.md#dec-24-2026-the-shared-passcode-retired-and-the-repository-private-for-38-minutes); [What the Claude API costs](claude-and-jobs.md#what-the-claude-api-costs).*

- **Smaller**: kinds of partner read as words everywhere (`kindName` in `follow-rank.js`; IT firms and ERP consultants now count as partner kinds in the score, as the rule always said); the networks show a chance for each person only while their model holds on people it had not seen (`AUC_MIN` = 0.6; 0.54 and 0.51 that day), else they start with endorsements, a High fit on the web, the grade, then the longest connection; Deals opens on every Deal Type; "not right now, maybe in Q1" reads as come back later.
- **Measured on the live data that evening** (the branch run in Chrome, read-only, `meet_days` worked out in the page): the B2B tab went from 18.6 screens to 4.1; 673 rows are the 592 partners once each and 81 people not in Zoho; met reads 68 and signed 16 on every tab; the Founder Network 444 people and 159 meetings of 150 (140 before the calendars), the 90-day card 62 of 60 and 70 of 180; Possibly missed 283 people to 189; Path to target $7,875 of $82,500, $26,650 in 23 deals being worked on (18 with no Amount), $238,000 in 13 on Hold.
- **Not known until it runs**: no real run has used the new order, Write one now or the Claude plan (credit was still out on the day of the merge).
  Tests: 772 unit; outside the repo, every page suite on the synthetic build gives what `main` gives at the same hour (`/tmp/zc/day.sh` runs the clock-bound ones at a fixed hour), new ones cover the list, the money, the messages and the tabs, and the standalone demo builds and names nothing real.
- **Merged to `main` on Dec 24, 2026 at 02:48 UTC (`1e205bf`; Hemang: "Go ahead")**, the Mobile number in the contact brief included.
  The site build, the demo leak guard and the secrets check passed (Claude plan token: not set), and the first build worked out 509 person-days with a calendar meeting.
  The backend went up after its 196 tests, and its run is still marked failed: the deploy check's own test ask was refused because the credit was out, which skipped every check after it.
  The ones that need no secret were run by hand, and all of them against the same Worker code locally: they passed.
  On the live page (Chrome, signed in as Hemang, nothing pressed): 19 tabs with no page error, eight of them at 390 px with nothing sticking out, and the counts measured on the branch: 592 partners, 68 met, 16 signed, 444 people and 159 of 150 meetings in the Founder Network, 70 of 180 and 62 of 60 on the 90-day card, $7,875 of $82,500.
- **Found on the live page and fixed** (branch `after-review`): a copy Zoho still calls Out for Signature 45 days or more past its deadline stands with the expired ones (`RAN_OUT` in `roleday.js`; a year-old one led the legal list as urgent); somebody who already agreed to a meeting is not also asked for a first one (`listOf` in `b2b-work.js`); and the deploy check warns and goes on when Claude refuses only because the account cannot pay (`backend.yml`; it knows that by the words `has reached its spend limit` in `worker.js`, so keep the two in step).

## The dashboard as a person uses it, Dec 27, 2026

**The dashboard as a person uses it** (Hemang, Dec 27, 2026, 10:14 AM IST: "What I want you to do is look at it, look at the dashboard from a human perspective, and check and see what can be improved", and a minute later: "Also take a look at it from a psychology perspective. People may think that this is too much information, this is too little information, whatever of that sort"; to the seven points that came back, 11:16 AM: "Go ahead and do all 7."; branch `calmer`).

*What was found*, on the live page (all twenty tabs, at laptop size and on a phone) and in the activity log:

- My day opened for Mack with 82 people owed, 556 to message and 263 records to fix. Of the 82, 36 had stopped answering us and were waiting on nobody, and only 21 of the rest were from the last two weeks. Promises Hemang had made stood on Mack's page, because a row went by the CRM owner.
- The buttons that take something off a list were hardly ever pressed. A login without the right to change Zoho could press none of them, and the Christmas list was worked for hours on one of those.
- The header took about 250 of the 800 pixels of a laptop screen on every tab. On Founder Network the first person stood seven screens down.
- Every overdue-looking thing was red or amber: all 18 lines of the Overview's backlog, all four tasks on one page. A week that had not begun read "Behind, 0 of 12".
- Two tabs counted referred deals two ways and neither said so: 26 of 20 and ahead of pace on one, 1 against 8.9 on the other.
- Half of the replies Mack owed said only that nothing had gone back, not what the person had written.

*The seven, and where each one is written down*:

1. My day: [My day is a list one person can finish](my-day-and-tasks.md#my-day-is-a-list-one-person-can-finish).
2. Ticking things off, Wishes first: [Ten at a time](wishes.md#ten-at-a-time) and [The right to mark things done](logins-and-roles.md#the-right-to-mark-things-done), which does not reach Zoho.
3. Numbers that agree: [Two counts of referred deals, said on both tabs](referrals-partner-view.md#two-counts-of-referred-deals-said-on-both-tabs), [The list first, and a week that has not begun](b2b-tab.md#the-list-first-and-a-week-that-has-not-begun), the task counts on My day, and the figures cut off at laptop widths ([One line of header, and red only for what is late](page-shell.md#one-line-of-header-and-red-only-for-what-is-late)).
4. The first action on the first screen: the header (the same entry), the B2B list (the same entry) and [Founder Network in three views](founder-network.md#founder-network-in-three-views).
5. Red only for what is late: the entry of the header again.
6. What people wrote: [Whose move it is, and their words](follow-up-lists.md#whose-move-it-is-and-their-words).
7. [A step for the week](deals-and-targets.md#a-step-for-the-week) beside each big target.

*What it asks of every new card*:

- The first screen holds the first thing to do. Counts, filters and explanations come after it.
- One filled button on a list (`.cc-do-first`), an outlined one for the main action of each other row (`.cc-do`), and quiet underlined text for what settles a row or puts it away (`.cc-soft`).
- Red is for a day that has passed. A pool nobody can empty is plain ink, and so is a target that is far off.
- A list says how many it asks for today, not how many there are.
- A count and the button that opens it say the same number.

*Left as they were*: Sales process, which already says one thing first; the phone layout; every target ("keep them as the same", Dec 24); and the reds Hemang asked for in so many words: the follow-up goal and its calendar under Who we spoke with, the cards of the Numbers view of the B2B tab, the campaign bars, the partner funnel.

**On `main` since Dec 28, 2026, 6:01 PM IST** (Hemang: "Sure"; merge `adff282`). The live page that evening opened all twenty tabs without an error, on real data that carries the new readings (the week's count, and who a message was written to on 501 of 985 people). Three rows that asked for nothing were still near the top of the lists: [Not work for today](follow-up-lists.md#not-work-for-today).

*Not known*: whether people take to it. Look at the activity log after Jan 11: how often "I sent it", "Mark sent" and "No answer needed" are pressed, and how many of a day's seven are gone by evening.

**Undo**: each part has its own way back under the entry it points to.
