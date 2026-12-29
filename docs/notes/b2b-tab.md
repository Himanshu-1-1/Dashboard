# The B2B tab

Files: `artifact/b2b-today.js`, `artifact/b2b-today.css`, `artifact/b2b-work.js`, `artifact/b2b-work.css`, `artifact/p1move.js`, `artifact/p1move.css`, `artifact/p3check.js`, `artifact/p3check.css`, `artifact/p3quiet.js`, `artifact/priocheck.js`, `artifact/priocheck.css`, `artifact/p99check.js`, `artifact/p99check.css`, `artifact/period.js`, `artifact/period.css`, `scripts/p3_track.py`

Tests: `tests/b2b-work.test.mjs`, `tests/p1move.test.mjs`, `tests/p99check.test.mjs`, `tests/period.test.mjs`, `tests/priocheck.test.mjs`

**How it stands** (Dec 28, 2026)

- The tab's id is `today`. It has three views, Work, Meetings and Numbers. A new section needs its id and a short name in `PLACE` (`b2b-work.js`) or it shows in all three, and a link into the tab goes through `CC_B2_VIEW.reveal`.
- Work opens on Who to contact, in order: every partner once, under the most pressing thing open for them. It reads the other lists and has no rule of its own. Its list can be hidden, and that browser remembers it. Its first line names the three most pressing kinds and everyone else in one number; the filters used less often are under More filters.
- The old B2B Campaign tab (`rp`) was folded in; its links land here. B2B Campaign is still the campaign's name.
- Priority: 5 backlog, 3 building the relationship, 1 a two-way conversation, 99 a signed partner, 33 a partnership that ended, 9 and 11 out.
- In the wrong Priority (inside Priority 3) lists whoever something has happened with since the day they got their Priority that it does not allow for. It suggests; a person presses and confirms. An answer that is only a greeting is kept apart: SOP 002 does not count it for Priority 1.
- CRM owner filters open on Everyone, and the day filters on the last working day.
- Requests pending 45+ days, or no longer pending (inside Priority 3), is as new as the last LinkedIn export: each status names the day it was seen, and someone who accepted comes first, to be marked Connected.
- The private Claude Dashboard was retired on Dec 10, 2026. What the entries say about keeping its copy in step is history.

**Also changed by**

- [Today's queue reads what was said, on every channel](follow-up-lists.md#todays-queue-reads-what-was-said-on-every-channel)
- [One meeting rule and one count on every tab](meetings-and-briefs.md#one-meeting-rule-and-one-count-on-every-tab)
- [Changes to Zoho: the page side](zoho-changes.md#changes-to-zoho-the-page-side)
- [Sales Engine call, Dec 9, 2026: the other four changes](rounds.md#sales-engine-call-dec-9-2026-the-other-four-changes)
- [Sales Engine call, Dec 16, 2026: the first round of fixes](rounds.md#sales-engine-call-dec-16-2026-the-first-round-of-fixes)
- [Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card](rounds.md#shrutis-dec-17-review-meetings-met-recently-the-zoho-only-list-and-the-linkedin-card)
- [Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need](rounds.md#dec-21-2026-calls-priority-33-a-reason-to-leave-99-the-vendor-role-and-platform-providers-by-need)
- [The list of the open tab's sections, beside the page](page-shell.md#the-list-of-the-open-tabs-sections-beside-the-page)
- [A note that says nobody answered is ours](conversation-notes.md#a-note-that-says-nobody-answered-is-ours)
- [One list of meetings](integration-layer.md#one-list-of-meetings)

Oldest first below; where two entries disagree, the newer one stands.

## The B2B tab: its files

`artifact/b2b-today.js` and `artifact/b2b-today.css`: source of the B2B Today tab, shared by the private Claude Dashboard artifact (minified and uploaded as `files/b2b-today.js` and `files/b2b-today.css`) and the passcode-locked public site (the workflow copies them into `site/`; they are gitignored there).
The page script must load before them (they use `CC_RULES`, `CC_IND`).
On the public site `window.CC_MAIL_PRIVATE = true` makes the Email card say the history is on the private dashboard only.

## B2B Today: the base calcs and Today's queue

B2B Today (`artifact/b2b-today.js`): calcs `b2b_people`, `b2b_funnel`, `b2b_segments`, `b2b_actions`, `b2b_monday`, `b2b_weeks`, plus `b2b_mail_people` (email status per prospect: They wrote last, Gone quiet at 14+ days since our last email, No reply yet, Talking, Bounced, Never emailed, No address) and `b2b_queue` (the work queue plus a Reply item for each prospect who wrote last within 30 days and has no reply or follow-up task already queued; since Dec 23, 2026 the page takes replies from every channel instead: see Today's queue reads what was said, on every channel).
The page falls back to `b2b_actions` when the mail data is missing.
Queue checks, so the list shows only real work: an open task for a Do Not Contact record, or more than `TASK_STALE` = 45 days overdue, becomes a “Close in Zoho” item; a reply or follow-up task becomes “Close in Zoho” when the mail data shows we emailed the person after the task was created (`open_tasks` carries `Created_Time`; other task kinds just note the email); a meeting ask is Priority 1 only (two-way conversation, connected, never met, no open task) and is dropped when a meeting is already scheduled (`mtg_people.next`); agreement chases skip Do Not Contact, signed partners and lost partnership deals, and say when the deal is on Hold; a stale deal with email in the last 14 days asks for the deal to be updated, not revived; a task subject that starts with a teammate's name (Mack, Shruti, Harsh, Hemang, Pulkit) shows as Named in the task.
The view groups the queue to one row per person (`groupQueue`; clean-up items group on their own), with the rest listed under Also open on Do this next.
Each row has a Done tick (Hemang's decision, Oct 27, 2026): ticks are kept in each viewer's own browser (`localStorage` key `cc-b2-queue-ticks-v1`, keyed by `itemKey`: type, contact, then task ID, email time `in_at` or action), never in Zoho and never shared.
A ticked item leaves the table and the chip counts for the rest of that Central-time day and shows under Done today with an untick; the person's next open item moves up.
On a later day an item still in the queue comes back unticked with “Ticked on <date>, but Zoho still shows it open”; ticks and flags for items gone from the queue are dropped (only when the full queue loaded).
The verdict, tiles and counts elsewhere on the tab still count every open item, because they describe Zoho.

## Partner Funnel Overview

B2B Today Partner Funnel Overview (section `#b2-pf`, first on the tab; dataset `b2b_all`: every contact tagged “May 2026 - 100 B2B”, Priority 9 and 11 included, unlike the rest of the tab; calc `b2b_priority_all`; groups in `PF_GROUPS`): a donut on the left, Partner Funnel rows P5, P3, P1, P99 (light to dark green) in the middle, Inactive & Restricted rows P9 and P11 (amber, red) on the right; each contact sits in one group by current Priority, so the groups add up to the total (No Priority set and any undefined Priority value get their own row when present).
Priority 99 means signed partner, set by the team in Zoho.
Selecting a slice, a row or the center highlights the group (`pfPick`) and opens its list; Reset view in the header (`pfReset`, disabled when nothing is highlighted) clears the highlight and closes that list.
The SOP link (`PF_SOP_URL`) opens the B2B Priority Definition sheet; it reads “Priority definitions” rather than “SOP” (Mack, Nov 12, 2026, after hunting for what the Priorities mean — he ruled out printing them inline as too crowded and asked only for a findable link).

## Scorecard: new partner prospects this month

B2B Today scorecard (under the Partner Funnel Overview; dataset `b2b_added`, calcs `b2b_added_rows`, `b2b_scorecard`): new B2B partner prospects added to Zoho this calendar month (CT) against `ADD_TARGET` = 50.
A contact counts in the month Zoho created it when it carries the B2B tag, isn't labeled only Client, and isn't a repeat (same LinkedIn profile, or same name at the same company); missing name, company or LinkedIn doesn't stop it counting but puts it on the fix list.
Shows the count (red until the target is met, then green), a progress bar with a tick where the month should be by today (target × weekdays gone / weekdays in month), status (Behind, On track, Target met), still needed, pace per week over the remaining weekdays, this week vs last, last month's total, a Priority 5 backlog card at the top of the right column (`b2b_p5_backlog`: tagged contacts at Priority 5 now, separate from the target; red with Weak under `P5_WEAK` = 100, amber Building to `P5_STRONG` = 350, green Strong above), a four-month trend, and a fix list for additions that don't count.
The last-month card shows that month's total but compares this month with it **at the same day of the month** (Hemang, Dec 1, 2026): it used to set this month's count against last month's full total, so on the 1st it read “December is 159 behind” with nothing to be behind yet.
A day past the end of last month takes its whole month.
The SOP link is `ADD_SOP_URL`.
Zoho's Created By is a shared login, so who added a contact isn't shown.

## Priority 3 panel

B2B Today Priority 3 panel (under the scorecard; calcs `p3_state`, `p3_periods`; link `P3_SOP_URL`): six cards (backlog, untouched, pursued/pending, connected, Email Required, two-way conversations) from Zoho's current Priority and LI Connect (`b2b_people`).
Stages follow the approved meanings: P5 backlog, P3 relationship development (weekly transfer from P5), P1 two-way conversation; P2 and P4 unused.
Today / Week / Month come only from field-change history, calc `p3_events` (one row per change: `contact_id`, `field` Priority or LI_Connect, `from`, `to`, `at`); balances are rebuilt from those changes, events count unique contacts at Priority 3 (two-way: Priority 3 to 1 while Connected), counted from the baseline (partial before it).
Sources (Oct 28, 2026; Zoho tracks only one picklist per module): Priority from Zoho's Priority History (`p3_hist`, live COQL on module `Priority_History`: each row is the value a contact moved to and when, with LI Connect and Assigned at that moment; the value before is the previous row or the baseline), LI Connect from the daily snapshot (calc `li_events`) and, before the baseline, from Mack's LinkedIn export (`li_dm`, `src: 'linkedin'`: request sent as empty to Requested, acceptance as Requested to Connected, from Dec 1, 2025 (`LI_BACKFILL`), only where the baseline LI Connect agrees; Priority before the baseline is taken as it stood then), and calc `p3_base` (each contact's Priority and LI Connect when tracking began or when first seen), both from the uploaded file `p3_log`.
If the history doesn't load the cells show — and the panel says why; nothing is estimated.
Periods are Yesterday / Today / Week / Month (`PERIODS`).

**Yesterday is a closed window** (Mack, Nov 12, 2026: “This should be yesterday’s date only”) — he opens the dashboard each morning to see what moved the day before, and Today reads 0 at 8am, which is part of why the panel looked dead to him.
`starts` carries `{from, to}` per period: a closed window compares the state at both ends and counts only events inside it, an open one compares its start with now and `to` is null.
Tests: `/tmp/c90/p3.mjs`, 10 assertions on the shipped calc body.
The event lists are filtered on the Priority the contact held **at the moment of the change**, not their Priority now, so someone who connected at Priority 3 and was promoted soon after stays in “Newly connected (Priority 3)” while the Priority now column reads P1 — the funnel working, not a miscount (Hemang flagged J Greg Kelly, Insperity, connected 2026-11-12 09:01 and since promoted).
Excluding them would undercount real progress and shrink the week's number retroactively as people advance.
So each event row carries `pr_then` and the drill shows **Priority then** beside Priority now, amber when the two differ, so a correct row can explain itself instead of reading as a contradiction.
Reproduction: `/tmp/c90/greg.mjs`.
Untouched is red until 0, Email Required gray (tracking only), two-way green.
The two-way card is checked against replies (Hemang, Oct 29, 2026): its big number is the Priority 1 and Priority 3 prospects with a reply on record (a meeting held in `mtg_people`, an email from them in `b2b_mail_people`, or a LinkedIn conversation in `b2b_li_people` with status talking, they_wrote or said_yes), split Priority 1 / Priority 3 (move those to 1), plus Priority 1 with no reply found (confirm or move back to 3; the flag line's button lists them); each of the three cells opens only its own people (`kpi` rows take an optional third entry, a list opener), the card itself opens Priority 1 then 3, and every list shows the reply evidence for each person.
Its Today / Week / Month count new ones (Priority 3 to 1 while Connected) since tracking began.

**Shruti's LinkedIn conversations count too** (Hemang, Nov 13, 2026): `li_dm` is built from Mack's export alone, so until this the two-way count could not see the work of the person actually running B2B LinkedIn outreach — a prospect Shruti had been talking to for weeks sat under “Priority 1, no reply found” and the number looked frozen.
This is what Mack hit on Nov 12 when 71 had not moved in days and Guru Shukla, Surjit Biswas, Ishan Garg and Kavita Pai were missing from it: the panel was correct, its evidence was not.
Her reviewed DMs already exist in `shruti_network` for Mack's Network tab, and the view joins them by LinkedIn profile (`liKey`) through `b2b_added_rows`, which carries both the Zoho id and the profile URL — `b2b_people` has no URL to match on, and `sn_rows` lives in `network.js`, which loads after `b2b-today.js`.
Done in the view rather than inside `b2b_li_people` so a build without her export behaves exactly as before; on a repeated profile the newest conversation wins, so arbitrary row order never decides the count.

**Both LinkedIn sources are hand-made exports**, so the count silently stops moving when nobody downloads a new one.
The card now states how current each is (Mack's `as_of`, Shruti's newest message) and raises a flag past `LI_STALE_DAYS` = 7 saying replies since then are missing — ahead of the Priority-move flags, because staleness changes how the number itself should be read.
Meetings and email refresh hourly through the Chief of Staff feed and need no such note.
The real fix is teaching that feed to read LinkedIn; until then the exports are a standing chore.
Join tests: `/tmp/c90/join.mjs`.

## p3_track.py: the Priority 3 panel's history

`scripts/p3_track.py` (Python standard library): the Priority 3 panel's history outside Zoho.
`build` compares every B2B contact's LI Connect with the last run's and appends changes to `li_events` (at = the contact's Modified_Time when it falls since the last run, else the run time), and adds a `p3_base` row (Priority and LI Connect) the first time a contact is seen; it refuses when the contact list is under 80% of the last run's.
`build` also writes both lists as one file, `p3_log.json` (rows `{kind: base | li, contact_id, priority, li, from, to, at}`), because a dashboard can't load a file with no rows and the change list starts empty; the page splits it back with calcs `p3_base` and `li_events`.
`jsfile` writes `p3.js` (`window.__P3__`, dataset `p3_log`) and refuses anything but IDs, values and times.
The scheduled task (daily 5:47 AM CT) keeps `p3.js`, `p3_log.json`, `p3_base.json`, `li_events.json` and `p3_state.json` on the orphan `p3-snapshot` branch (the last three are the next run's input) and uploads `p3_log` to the private Claude Dashboard; the first baseline was taken Oct 28, 2026, 2:52 PM CT.
The workflow copies `p3.js` in and locks it with the other data files.

## Priority 3 queue

B2B Today Priority 3 queue (card `#b2-monday`, calc `b2b_p3_queue`; replaced the Monday P5 selection queue): everyone at Priority 3 with LI Connect and a next step, grouped untouched, connected (never met), met, requested, Email Required, Do Not Contact; within a group by partner evidence; filter chips per group, 10 a page.

## Account gaps

B2B Today account gaps (section `#b2-na`, between the Priority 3 panel and meeting frequency; calc `b2b_account_gaps`; SOP 002 link `PM_SOP_URL`): a Referral Partner deal needs an Account in Zoho, so it lists B2B prospects (not Do Not Contact) at Priority 1 or with any meeting (completed, scheduled, past and not marked Completed, or counted in Total Meetings) whose contact has no Account; an Account that is our own company (`OWN_CO`: Tech Transpire, True Lean) counts as none.
Three compact tiles, each target 0 and red above it, open and close the list shown inline (collapsed by default; the note shows only while a list is open): No Account, Upcoming meeting with no Account (the part with a meeting still to come), and Referral Partner deal on the wrong Account (a deal whose Contact Name is a B2B prospect and whose Account is missing, ours, or not the contact's, including a contact with no Account).
The section is red while anything is open and green at zero.
Each row says what to fix in Zoho, pointing at the Account on their Referral Partner deal, or at an unlinked Referral Partner deal whose Account carries their name.

## Meeting frequency, and Who to talk to next

B2B Today meeting frequency (under the Priority 3 panel and account gaps, right below Who to talk to next; datasets `b2b_meetings` (Events linked by Who_Id to a B2B-tagged contact) and `b2b_cal` (team Outlook calendars); calcs `mtg_people`, `mtg_depth`, `p1_meet_plan`; `MTG_STAGES`; titled “P1 Meeting Frequency & Relationship Depth”): covers B2B prospects at Priority 1 now only (`MTG_PRIORITY`; `mtg_people` keeps every prospect and carries `priority`, since the queue, account gaps and B2B Deals Created use all of them).
Each of them sits in one of Never Met, Met Once, Twice, Thrice, 4+ by days with a meeting held: Zoho Meeting Status Completed with start time passed, or a past uncancelled `b2b_cal` meeting; a Central-time day with a meeting from either source counts once, and each day keeps its source (Zoho, Outlook or both).
`mtg_people` feeds the whole tab, so the queue, account gaps and B2B Deals Created count Outlook meetings too.
Future meetings in either source feed "next meeting"; past Zoho meetings marked Scheduled or blank that no calendar confirms are listed in a banner (Zoho has no Cancelled or No-show value, and Check-In Status is always Planned).
Today / This week / This month count prospects newly entering a stage (Never Met on the contact's Created_Time, later stages on the date of the meeting that reached them; CT, weeks from Monday).
The change compares today's total with the same day last month (dash when that was 0); red when Never Met rises, green when 4+ rises, gray for the middle stages.
Sparklines are the stage size at the end of each of the last 12 weeks, rebuilt from meeting and creation dates for today's Priority 1 prospects (Zoho keeps no Priority history, so people who have moved on, P99 included, aren't in past weeks).
Drill tables show Assigned as the owner, since Contact Owner is the shared Transpire login; each Meetings count expands that prospect's meeting days in a row right under theirs and collapses it again (`daysBtn` with `mtgDaysInfo`: one line per Central-time day with where it was seen, the next meeting booked and any past Zoho meeting not counted; Hemang's decision, Oct 29, 2026, replacing the separate list).
CRM Owner tabs over the section (`mtgOwners`, shared with Who to talk to next as `planOwners`; state `mtgOwner`, helper `ownerTabs`: Everyone, then each Assigned name by count, Not assigned last; Mack, Oct 28, 2026) filter the stages, Today / This week / This month, last month's comparison, trends (`mtgDepthOf` on that owner's prospects), every list and the Who to talk to next tiles; a list open in the shared drill is rebuilt for the new owner (`mtgReopen`).
Who to talk to next (`#b2-mp`, its own section right above meeting frequency (Hemang, Nov 3, 2026; was below it since Oct 29); calc `p1_meet_plan`, `AGAIN_DAYS` = 30; reworked Nov 3, 2026 (Hemang)): one row of compact tiles sharing an inline list, collapsed by default (Hemang removed the Do first tiles and then the verdict line on Nov 3, 2026, keeping only the per-person next step worked out from `b2b_mail_people`, `b2b_li_people`, `b2b_briefs`, `b2b_partner_deals` and `agreements`, each used only when loaded; `planGap` names any that aren't).
Where each partner stands (`PLAN`): Ask for a first meeting (no meeting held or booked; ready ones first, those to check last), Meeting booked, Talk to again (last meeting 30+ days ago, nothing booked; the tile names how many are over `AGAIN_LONG` = 90 days), Met recently, plus two tiles that were one until Nov 30, 2026: **Mark Completed in Zoho** (`to_mark`) and **Not in Zoho at all** (`to_create`).
The single "Log in Zoho" tile was telling the team to create meetings that Zoho already held: `h.zoho` is set only from Events whose `Meeting_Status` is exactly `Completed`, so a record sitting at Scheduled or blank read as absent, and `unmarked`'s own `!held.has(ctDate(u.t))` filter dropped exactly those days out of the banner that would otherwise have shown them.
`mtg_people` now builds `openDays` from `b.unmarked` **without** the held filter and tags each `toLog` day `open`; `to_log` stays as the union because `search.js` reads it.
Measured on the live data that day: of 215 prospect-days across 67 prospects, 27 were already fine, 15 needed only the status, 42 were events sitting in Zoho with `Who_Id` empty, and 131 were genuinely absent — so 22% of the one combined list would have been duplicates.
The page cannot see the `Who_Id`-empty case at all, because unlinked meetings are published without titles (`redact_unlinked_meetings`) and the match needs the subject; the create tile's note says so, and finding them is an offline job against the Chief of Staff mirror.
Worked through once on Nov 30, 2026 at Hemang's instruction, via the write-capable Zoho MCP connector (not the dashboard's client, which stays read-only): 15 statuses set, 42 events linked, 123 created with the real subject, start and end read from the bot's calendar mirror; undo reference in the scratchpad's `logzoho/undo.md`.
Two rules came out of it.
Hemang ruled (Nov 30) that internal recurring meetings and internal-but-tagged people **do** count — 34 of the creates are Gregg Loughman, mostly the Daily Sales Standup, and 18 are Ketul Thakker — so the meeting metrics now include them by decision, not by accident.
Eight entries whose subjects are personal rather than work were held back and not written: the team calendars genuinely carry personal events (the same reason `redact_unlinked_meetings` exists), that category was never ruled on, and the list stays in the scratchpad's `logzoho/undo.md` rather than here, because this file is public and those subjects are named individuals' private affairs.
Tests: 13 assertions in the scratchpad's `logzoho/split_test.mjs` against the shipped file, including that `openDays` never regains the held filter.
Every list carries one Next step per person, first match wins: reply owed, chase the signature, prepare for the booked meeting (read the brief; re-send an expired agreement after it), re-send an expired agreement, create the Referral Partner deal, then by group (ask: LinkedIn pending, no reply on record, or ask with SOP 4; talk to again and met recently: follow up, with the first “ask next” point from their meeting brief when there is one).

## B2B Deals Created

B2B Today “B2B Deals Created” (section `#b2-pm`, under meeting frequency; calc `b2b_partner_deals`; SOP 002 link `PM_SOP_URL`, with a kanban icon under it that opens the Zoho Deals board, `PM_DEALS_URL`): Partners Met = B2B prospects with at least one completed meeting (`mtg_people`, unique contacts); Referral Partner Deal Created = those with a deal whose Deal Type is Reseller/ Referral Partner (`deals_tagged` kind Partnership) and whose Contact Name is that person, any stage, counted once; Not Created = the rest **whose relationship is still moving**, target 0 (red above 0, green at 0), except partners whose only deal is of another type (Platform Provider, client work and so on) linked to them or on their company: they sit in a grey "another kind of deal" group (a line under the two cards that opens their list, a grey part of the ring and of each chart column), so Created + Not created + Other = Met.
A Referral Partner deal on their company, or named after them, linked to another contact or none doesn't count and is shown on the row; such a partner stays in Not Created so the link gets fixed.
Deals listed in `PM_RP_EXCEPTIONS` (deal ID and reason) count as the partner's Referral Partner deal whatever their Deal Type, by the team's decision; the row says so.
Layout: Partners Met is a circle on the left, centered against the right column, and always shows all time; its ring is an SVG with one arc per group (green created, grey another kind of deal, red not created).
Hovering or focusing an arc, or the matching card or line (All time only), lights that arc, dims the others and turns the center into a readout of the group (count, share of partners met); selecting it opens its list and keeps it lit while that list is open (`pmSel`, cleared by a MutationObserver on the shared drill); the center opens everyone.
Chart colors dim the rest on hover and show a tip (`pmTip`, one floating tooltip that also follows keyboard focus); the right column holds the period chips, the two deal cards and the chart.
Period chips (This week, This month, This year, All time; `pmPeriod`, default All time) count partners whose first completed meeting falls in the period (CT, weeks from Monday) and their deals as they stand today, so Created + Not created = Met in every period.
With a period chosen, a column chart under the cards compares it with the four periods before it (`pmSeries`: weeks from Monday, calendar months or years, the current one to date): each column is the partners first met in that period, stacked green (deal created) over red (not created); the total, each color and the bar open their lists.
By Mack's decision (Oct 28, 2026) the section shows open work only and splits by CRM Owner: deals at Closed, Closed Lost or Closed Lost to Competition are dropped (`pmOpenDeal`), and a met partner whose Referral Partner deals (or, in the another-kind group, other deals) are all closed or lost leaves the section and its counts (`pmActive`; the note says how many, all owners; signed partners are in Closed Won below).
CRM Owner tabs over the section (`pmOwners`, `pmOwner`, helper `ownerTabs`; Everyone, then each Assigned name by count, Not assigned last) filter the circle, cards, chart and every list, and list titles start with the owner's name; changing owner or period rebuilds the list open in the shared drill without scrolling (`pmReopen`, `drillQuietly`), or closes it when that list no longer exists.
Each tile opens its list (Contact Name, Company, last completed Meeting Date, CRM Owner = Assigned, Referral Partner Deal link or Not created, and Why it is live), most recent meeting first.

**Who counts as Not Created** (Mack asked on Nov 12, 2026 that the red show only people we have met; rule picked by Hemang, Nov 13): having met someone once is not a reason to open a deal — Mack talked himself out of his own "one or more meetings" threshold in the same breath ("یہ سب کچرا ہو جائے گا پھر"), and the numbers agreed, since ~95 people have a Zoho meeting but only ~31 have two or more.
A meeting-count rule also creates reds that never clear themselves, which is the "same reds every day" complaint he made in that meeting.
So a deal is the container for chasing a signature, and the test is forward motion: met at least once **and** at least one of — a second meeting held, a next meeting booked (`mtg_people.next`, now carried through `b2b_partner_deals`), a Referral Partner Agreement in Zoho Sign (`agreements`), an open task on them (`open_tasks`), an email from them since the last meeting (`b2b_mail_people.last_in`), or a reviewed LinkedIn conversation at talking / they_wrote / said_yes (`b2b_li_people`).
Nothing there is typed into Zoho by anyone, so it needs no work from Shruti — Mack's other instruction that day — and the list is self-clearing: a partner who goes quiet drops off on his own.
`pmMotion()` builds the predicate in the view (not the calc) so mail and LinkedIn are used only when the build carries them, naming any that are missing in `pmMotionGap`; each row prints the reasons it qualified in the Why it is live column, so a wrong call is visible rather than plausible.
Partners met once with nothing since are **not** red: they are counted on their own line under the cards (`quietLine`) and one click away, and they move into the red count by themselves as soon as anyone reaches out.

## Referral Partner Deals, Closed Won

B2B Today “Referral Partner Deals — Closed Won” (section `#b2-rw`, right under B2B Deals Created; calc `rp_signed` from `deals`, `deals_tagged`, `sign_docs`, `mtg_people`): one panel with three boxes, Combined (grey), Other Partners (blue) and Founder Network (green), each with its signed-partner total and the 1 / 2 / 3 / 4+ meetings-before-signing breakdown (a 0 column appears only when a signed partner has none).
A partner counts once when their Referral Partner deal is at Closed and a Referral Partner Agreement is signed in Zoho Sign (matched by the deal's Contact Name, else its Account, else the agreement contact's name in the deal or Account name when the deal has no contact; our own company's test sends ignored); the earliest signed copy dates it.
Founder Network is the contact's Relationship Type.
Meetings are `mtg_people` days with a meeting held (Zoho Completed, team Outlook calendar, Fireflies) up to and including the signing day, so only B2B campaign contacts have meeting history.
Flags under the panel: Closed deals without a signed agreement (not counted) and signed partners with incomplete meeting history (no contact on the deal, not a B2B campaign contact, Outlook not searched, or past Zoho meetings before signing still Scheduled or blank that nothing confirms).
Every number opens its list in the shared drill (`showTable`): partner and company link to Zoho, the meeting count expands that partner's meeting dates and sources under their row (`rwDaysInfo`), the signed date links to the Zoho Sign record (`CustomModule1/<id>`), and the deal links to Zoho.

## Business from Referral Partners

B2B Today “Business from Referral Partners” (section `#b2-rb`, right under Closed Won; Mack, Oct 28, 2026; dataset `rb_deals`: every Deal with a Deal Type other than Reseller/ Referral Partner or Platform Provider Agreement, or none, with Referred By Contact, that contact's Relationship Type and Referred By Account; calc `rb_rows`): the Closed Won layout (Combined grey, Other Partners blue, Founder Network green), each box with its referred client deals, the Amount total where set, and Open / Closed Won / Closed Lost cells (open = any stage but Closed, Closed Lost or Closed Lost to Competition, so Warm Up and Hold count as open; Closed Lost includes Lost to Competition).
A deal is referred when Referred By Contact or Referred By Account is set; Founder Network is the referring contact's Relationship Type, and an Account-only referral counts under Other Partners.
Partner agreement deals are left out because their Referred By is the partner.
Every number opens its deals (`rbCols`: deal, stage, type, amount, client, referred by, source, created); a flag under the panel lists client deals with no referrer recorded, to fill in or leave empty when the deal came direct.
Most client deals had no Referred By when this was built, so the counts grow as the team fills it in.

## LinkedIn with B2B prospects, and the connection targets

B2B Today LinkedIn (Oct 29, 2026; datasets `li_dm`, `li_outreach`; calcs `b2b_li_people`, `b2b_li_queue`; `LI_STATUS`, `LI_REPLY_DAYS` = 120): `b2b_li_queue` adds to Today's queue (since Dec 23, 2026 everything but its replies, which come from every channel at once; merged in `queueRaw`, kept in the queue's order; on the public site too, since it doesn't need the mail data) a Reply on LinkedIn item when the reviewed conversation owes a reply within 120 days and no meeting was held or booked after their message (dropped when the mail data shows we emailed them after it), a Meeting ask “Book the meeting they agreed to” for said_yes with nothing held or booked since, and Update Zoho items (grouped with Close in Zoho as clean-up): Priority 3 to 1 for a real conversation, Priority 1/3/5 to 9 for a decline, a fit check for people pitching their own service at Priority 1 or 3, and a meeting the messages show (`met_on`, 2026) that Zoho and the calendars don't.
Do Not Contact and Priority 9/11 are left out.
Next steps and the verdict count LinkedIn replies and bookings separately.
The card “LinkedIn with B2B prospects” (`#b2-li`, after the Email card) shows messages waiting on us, said yes with nothing booked, reply rate to Mack's messages, prospects found in the export, status chips with a 12-row table (status, last message each way, counts, Priority, note), and the export date; then “Connections and connection requests” (`liOutHead`, `drawLiTargets`), hidden on Oct 29, 2026 and shown again with the connection targets on Nov 19, 2026 (Hemang).
The targets are the Partners Dashboard sheet's, photographed 31 Aug 2026 and kept nowhere else until now: `LI_CONN_TARGETS` sets Mack to 7,500 and Shruti to 1,000, each count being the row count of `mack_network` / `shruti_network` — one row per connection — dated to the newest `export_date` in it, because neither number is live and both move only when someone downloads a new export.
Neither opens a drill: 6,880 and 992 rows belong on Mack's Network, and the line says so.
The sheet's third row, “Requested, not connected with Mack” against 1,000, is stated in the insight as a count (`sent` minus `accepted` across every month) with no target, because nothing records whether 1,000 meant requests in flight or requests sent in total.

**A count older than `LI_STALE_DAYS` says so** (Nov 23, 2026): each row carries its own age and, past the threshold, an amber line (`.cc-b2-litgstale`) saying how many days old the export is and that anyone connected with since then is not counted.
The constant was declared inside the two-way card alone, which is how the two ended up contradicting each other on screen: on Nov 23 the two-way card read “Mack's is 13 days old” (`li_dm`, as of Nov 10) while the target block beside it stated “export of Oct 15” flatly — 39 days, no flag — same person, same tab, 26 days apart, with nothing saying which to trust.
`LI_STALE_DAYS` is now module scope and both read it.
The underlying split is real and is a standing chore, not a bug: `mack_network` is one coherent export (all 7,341 rows dated Oct 15) and `li_dm` is a different, later one (all 667 rows as of Nov 10), so a connection Mack made between those dates is in the reply queue but not in the target count.
The targets block and the monthly table hide themselves separately, so a build carrying one and not the other still shows what it has; `liOutHead`, `liTargets`, `liOut` and `liOutNote` were never appended to the card when they were hidden, so the table had been rendering into a detached node on every redraw.
Tests: `scratchpad/litg/litg.mjs`, 16 assertions on the shipped `drawLiTargets` (the five added Nov 23 cover the staleness line, its exclusive boundary at exactly `LI_STALE_DAYS`, and an export with no date, which must not be called stale since nothing says it is).
On the public site without the sealed file it says LinkedIn isn't in this build.
The card opens on the export's month (`liPeriod` month; Hemang, Oct 29, 2026), B2B prospects only with Do Not Contact and Priority 9/11 left out: Left to reply (they wrote that month and theirs is the latest message, not a pitch or pleasantry), We wrote, no answer yet, Talked both ways, Connected this month, Connected, never messaged (any time), Request not accepted yet (`LI_MONTH_GROUPS`); All time shows the reviewed statuses.

## Partner meetings: 3 a weekday

B2B Today “Partner meetings: 3 a weekday” (section `#b2-mt3`, right above the SOP library since Hemang moved it there on Nov 4, 2026; built Nov 3, 2026; calc `mt3_meetings` from `b2b_people`, `b2b_added`, `b2b_cal`, `b2b_meetings`, `b2b_ff`; `MT3_TARGET` = 3, `MT3_START` = 2026-11-01, `MT3_PRIORITIES` = 1 and 99 by current Priority; view `drawMt3`, drawn inside a try/catch so a failure can't stop the tab): one row per prospect per Central-time day with a meeting in any source (Hemang, Nov 3: all sources, once per prospect per day).
Held = a Fireflies recording marked held, a past uncancelled event on a team Outlook calendar, or a past Zoho Meeting marked Completed; scheduled = a future uncancelled Outlook event or a future Zoho Meeting (Zoho CRM Meetings, where Zoho Bookings appointments land); cancelled = only cancelled Outlook copies that day; not confirmed = only a past Zoho Meeting still Scheduled or blank.
Cancelled and not confirmed are listed but never counted; the list's Seen in column names the sources and calendars.
Target 3 held each weekday (15 a week, 3 × weekdays a month); weekends carry no target.
Layout (Hemang, Nov 3, 2026: concise, the first look says what to do): a verdict line for the focus week (this week, or next week at the weekend), green when held plus booked reaches 15 (Target met, On course) and red (Behind) otherwise, saying how many more to book by Friday; a Mon–Fri strip for that week (held of 3 for past days and today, booked of 3 ahead; red a weekday since `MT3_START` that ended short, which stays red; amber today; dashed days ahead, green once 3 are booked; each says what's left to book); one line naming yesterday's and tomorrow's meetings (Last / Next weekday when that isn't literally yesterday or tomorrow); then one collapsed drop-down (Hemang, Nov 3, 2026: only the verdict, strip and that line show; `mt3InfoOpen`, with its own Close button) holding “To turn this green” (or Next once the week is covered, aimed at next week): 1 book N meetings by Friday with the open slots per day and the make-up for missed days, 2 ask these Priority 1 partners first (top 5 of `p1_meet_plan` with nothing booked, via `planEnricher`, shared with Who to talk to next: replies we owe newest first, then partners last met 30+ days ago most recent first, then connected never met; people needing a check left out; Why now, Ask, Owner; a button lists all), 3 confirm past Zoho Meetings from the last 30 days still Scheduled or blank (they don't count until Completed).
History follows in the same drop-down: a line with the month against target and pace and the last three weeks, then the daily grid (8 weeks at most through next week), weekly (8 weeks, target line 15) and monthly (6 months) columns, held solid plus booked dashed, periods before `MT3_START` grey.
The verdict, every day and every column open their meetings in an inline list with a Close button (`mt3Open`, kept open across redraws; under the strip, or inside the drop-down when opened from there): time CT, partner and company (Zoho links), Priority, Owner (Assigned), Seen in, status.
No in-person/online split until Phase 2.
Because the calendar search covers prospects at Priority 1 or 99 when it runs, a prospect who leaves those Priorities drops out of past days too.
The calendar scheduled task runs every 2 hours on weekdays (6:07 AM to 6:07 PM CT) and dispatches `refresh.yml` after pushing `cal-snapshot`, so the public site rebuilds after each run.

## Priority 3 owner filter and inactive check

Priority 3 owner filter and inactive check (Mack, Dec 2, 2026, Sri Harish MSA call; rules Hemang, Dec 3, 2026).

**Owner tabs**: CRM Owner chips (Everyone / each Assigned / Not assigned, counted on Priority 3) over the Priority 3 panel in `drawP3` (`p3Owner`, `p3Pick`, reusing `ownerTabs` and `assignedOf`, i.e. `mtg_people`); every card, period cell and list follows it — balances are rebuilt from each period's `_in` / `_out` id lists filtered to the owner, events filtered by id — and every list title is prefixed with the owner.
Hidden when `mtg_people` has not loaded.
The choice is published as `window.CC_P3_OWNER` plus a `cc-p3-owner` event.

**Inactive check**: `artifact/p3check.js` and `p3check.css` (public site only, like `spoke.js`, so `files/b2b-today.js` on the private dashboard spends none of its remaining bytes; copied into `site/` by the workflow, gitignored there; script after `spoke.js`, stylesheet in the `#today` section), a collapsed row inside `#b2-p3` above the panel note, titled “Requests pending 45+ days, or no longer pending”: B2B prospects in `p3_state` at Priority 3 with LI Connect Requested (the Pursued / pending card's people), oldest first, with status, the day the request was sent and where that date came from, days, a LinkedIn profile link (non-`/in/` URLs read as Not in Zoho) and CRM Owner; the name opens the Zoho record, where Shruti moves them to Priority 9 or re-requests — nothing is written.
Follows the owner tab.

**Age is the day the request was sent, never Zoho's `Modified_Time`** (Hemang, Dec 3, 2026).
The first build that morning read last-updated (his first answer, against the recommendation) and showed 0, while a check of all 246 found 98 still pending on LinkedIn for 60 to 220 days (oldest Apr 27, 2026; all assigned to Shruti) and 40 Zoho still called Requested that were on neither account's pending list — the Oct 21, 2026 09:13:29 CT bulk edit (110 records), the Nov 9 and Nov 19 rounds and the Dec 1 changes had reset last-updated on nearly every record.
Sources, best first: dataset `li_invites` (sealed as `invites.sealed.json` on the orphan `invites-snapshot` branch, added to the workflow's sealed loop and its leftover check, and to `DS_DEFAULTS`): every pending outgoing invitation in Mack's and Shruti's LinkedIn exports (it was taken that `Invitations.csv` lists only pending ones; it does not, see [A status says the day it was seen](#a-status-says-the-day-it-was-seen)) matched to any Zoho contact by profile slug, `{kind: 'pending', contact_id, who, sent}`, plus `{kind: 'export', who, as_of}` per account; then Zoho's own tracking — the latest `li_events` change to Requested, else `p3_base` Requested at the Oct 28, 2026 baseline as a lower bound (shown “Before Oct 28, 2026”, days with a `+`).
Listed: still pending on LinkedIn `INACTIVE_DAYS` = 45+ days, and **no longer pending** (Requested in Zoho since before the older export, on neither pending list: withdrawn, expired or declined) at any age, since that Zoho value is stale.
Requested after the exports is counted as not checkable until the next export; no date anywhere is counted and left out.
Without `li_invites` the card falls back to Zoho's tracking dates and says pending status can't be checked.
First build of `li_invites` Dec 3, 2026 from the exports Hemang gave on Dec 2 (both as of Nov 30, 2026): Mack 1,496 pending invitations, 586 matched to Zoho contacts; Shruti 531, 495 matched; 1,083 rows.
Rebuilt Dec 22, 2026 from the exports of Dec 21: Shruti 747 pending, 708 matched; Mack 1,401 pending, 437 matched; 1,147 rows, and `li_twoway` 2,784.

**It goes stale with the exports.** Since Dec 28, 2026 the LinkedIn refresh builds it, and `li_twoway` beside it, with everything else a new export brings; nothing is matched by hand any more.

**Two-way conversations card reads two more sources** (Hemang, Dec 3, 2026: "check the contact if there is two way communication and check who is assigned to and then reflect this"; it showed 4 for Shruti).
Dataset `li_twoway`, sealed beside `li_invites` in the same `invites.sealed.json` (reseal both together): from Mack's and Shruti's latest exports' `messages.csv`, one row per profile slug per account where they wrote at least once and our side at least once, in a one-to-one conversation or a group with exactly one person outside the team (Shruti often writes in a group with Mack and the prospect), `{kind: 'twoway', slug, who, n_in, n_out, last_in, last_out}` plus `{kind: 'export', who, as_of}`; mechanical, no review labels, so a pitch they sent us that we answered counts.
Joined to contacts by slug through `b2b_added_rows`.
And the bot's conversation notes through `CC_NOTES.firstTwoWay` (they wrote after our side wrote), when `notes-engine.js` is loaded (public site only; the private copy skips it).
Staleness reads the newer of the reviewed and the mechanical export dates.
First build Dec 3, 2026 from the Nov 30 exports: Mack 2,596 two-way conversations, Shruti 98.

**Pleasantries count** (Hemang, Dec 4, 2026): a short reply such as “Sounds good” or “I'm happy to connect” is a two-way conversation.
A stricter rule (reply after our first message, and substantive) was built that morning and reverted at his call; it is kept as `work/litw/build.strict.py` in the scratch folder.
The build script lives there with the exports (`build.py`).
The owner filter is unchanged: Assigned decides whose card a person counts on.

## A status says the day it was seen

**A status says the day it was seen** (Hemang, Dec 28, 2026, 6:56 PM IST, with a picture of the card and an arrow at each of the two export dates: "Is this correct?"; branch `checked-day`).

*The answer*: the dates were. Both files were made on Dec 21 and the newest entry in each is of that day. The card's own words were not: "Still pending on LinkedIn" is a claim about today, a week after anybody had looked, and "has been pending for 45 days or more" was true of none of the 40 people when LinkedIn was read (the oldest had waited 42 days). It also said that nothing on it changes Zoho, above a button on every row that does.

*What was wrong underneath*: LinkedIn's `Invitations.csv` keeps a request after it was accepted. Of the requests in the exports of Dec 21, 472 of Mack's 1,401 and 257 of Shruti's 747 were to people that account was already connected with, and all of them were counted as pending. Nobody on the page was wrong because of it: the card lists only people Zoho still calls Requested, and none of the 1,035 contacts at Requested had accepted.

*The rule now* (`artifact/p3check.js`; the rules are `check`, `statusOf`, `introOf`, apart from the drawing):

- A status names the day it was seen: Pending on Dec 21, No longer pending on Dec 21, Accepted on Nov 12. Each account answers for its own export.
- The first lines say when LinkedIn was last checked and how long ago, and that someone who accepted since is still listed.
- Someone who accepted while Zoho still says Requested comes first, whatever the age, and the row's button sets LI Connect to Connected instead of Priority 9 (`data-zli` on the row, read in `artifact/zoho-change.js`).
- `li_invites` carries `accepted` rows, with the day, beside the `pending` ones. It is built by the LinkedIn refresh: [Requests and two-way conversations come with the refresh](linkedin-and-networks.md#requests-and-two-way-conversations-come-with-the-refresh).

*Checked*: each of the 40 against both exports by profile (sent on the day shown, not connected with either account), and the 71 younger ones; the card on the live data, looking only: 40 rows, no error; on the made-up firm in a browser, somebody who accepted (first in the list, offered Connected, confirmed, written) beside somebody who had not (offered Priority 9). Seven unit tests in `tests/p3check.test.mjs`.

*Not known*: whether any of the 40 accepted after Dec 21. It is unlikely: of 257 people who accepted Shruti, 5 took more than 40 days. Nothing the team has reads LinkedIn's list of sent requests between two exports.

**On `main` since Dec 28, 2026, 14:20 UTC** (`a033bda`; Hemang: "Sure"). Checked on the live page after the LinkedIn refresh: 40 rows, each Pending on Dec 21, and the first lines say 7 days ago.

**Undo**: `artifact/p3check.js` and `p3check.css` as they were, and the `pend` lines in `artifact/zoho-change.js`.

## Who is in the wrong Priority

**Who is in the wrong Priority** (Hemang, Dec 28, 2026, 9:17 PM IST, with a picture of the Priority 3 panel: "Add something that tells us that these people are in the wrong priority. It could be p9-> p3 93->p1 etc"; there is no Priority 93, so it was read as 3 to 1; branch `wrong-priority`; `artifact/priocheck.js`, `priocheck.css`).

*What it is*: a folded row in the Priority 3 panel, above the two 45-day checks. Its title line says how many should move from where to where, and its number is what is left to do. Open, it is one table: now and since when, what it should be with the confirmed Set Priority button, the reason with the day and their own words, the CRM owner, and Right as it is. It follows the panel's CRM Owner tabs. Amber, not red: no day has passed.

*The rule* (`check` and `judge`, apart from the drawing). What each Priority means is the team's own, in the B2B Priority Definition sheet and SOP 002. A person chose somebody's Priority knowing what had happened by then, so only what came after counts, from the next Central day:

| From | To | When |
|---|---|---|
| 9 or 5 | 1 | they met us, or both sides have written |
| 9 or 5 | 3 | they wrote or accepted our LinkedIn request; from 5 also when we wrote to them or a request is waiting |
| 3 | 1 | they met us, or answered with more than a greeting |
| 1 | 3 | no message, call or meeting of theirs is on record at all |
| 1, 3, 5 | 9 | they declined on LinkedIn |

- The day of a Priority is the last row of Zoho's Priority History (`p3_hist`), or, for whoever had it when tracking began, that day (`p3_base`, shown as "since before"). When the history does not end on the Priority Zoho shows, the person is counted as not judged.
- **A greeting is not an answer.** On Dec 4 Hemang decided that a short reply counts as a two-way conversation ("Pleasantries count" under [Priority 3 owner filter and inactive check](#priority-3-owner-filter-and-inactive-check), for the two-way card), and that stands there. SOP 002, step 6, does not count a like, an emoji, an automated message or "a generic acknowledgment" for Priority 1. So a "Merry Christmas" or a "Thank you" is counted under the list and opens on a press, with the same button. After the holiday wishes there would be dozens of them.
- Someone put at 9 because they declined does not come back for what they wrote in the week after ("Thank you for your kind note"): `NO_DAYS`.
- A wish we sent (`wish_days`, the ticks of the Wishes tab) is not outreach, or every backlog person wished a happy new year would be listed.
- A message with a day and no hour counts from the second day, because it may have been the evening before in Dallas. A note that names no sender says nothing. A LinkedIn export's row with no words is listed as "read them first".
- Not repeated here: Priority 3 to 9 for silence (the two checks below) and signing (the Priority 99 card). Left out: 11, 33 and 99, Do Not Contact, our own team, and anyone with no B2B tag; the Founder Network has its own meanings and its own review.
- **Right as it is** is a mark everyone sees (`prio_ok` in `backend/marks.js`: the person, the day of what was listed, the Priority), for a login that may change Zoho. It comes back when something newer happens, and has an Undo. SOP 002 leaves 1 to 3 to the CRM owner, and the list says so.
- Nothing moves by itself (Hemang, Dec 17, 2026). The button is the one Founder Network's review lists use, now for Priority 9 too, and a row may keep a place for it (`data-zslot`, read in `artifact/zoho-change.js`): here it stands beside what the Priority should be.

*Where the messages come from*: `CC_FOLLOW_VIEW.talk(id)` in `follow.js`, new: what the follow-up order gathers for one person, for anyone in Zoho. The follow-up order itself is as it was.

*The two-way card beside it*: its last lines, which told people to check those at 3 who replied and those at 1 who did not, are gone, since the row does that; without `priocheck.js` they come back. It also reads their newest message on any channel now, not only meetings, email, the LinkedIn exports and notes: a reply of Dec 26 stood under "older" as one of 2019.

*Checked*: 15 unit tests; 35 page checks on made-up people (every move, the confirmed change and the count after it, the mark and its undo, the owner tabs, a look-only login, a phone); on the live data of Dec 28, looking only, row by row: 46 people, 9 to 1: 4, 9 to 3: 4, 3 to 1: 13, 5 to 1: 2, 5 to 3: 15, 1 to 3: 8, with 8 more who only sent a greeting. The first look listed four who should not have been: one who had declined the day before, one from a screenshot of our own message, one reviewed as a thank-you, and one "Congrats on the new role!". The rules above are what came of it, and the finished code gives the same 46 on the build of 16:37 UTC. The two-way card, on the same data: 20 at Priority 3 in the last 30 days before and after, and not the same 20. Six left who had never answered ([A note that says nobody answered is ours](conversation-notes.md#a-note-that-says-nobody-answered-is-ours)) and six came in who had.

*Not known*: a chat noted from a screenshot carries the day it was noted, which can be long after it was written, so the reason says "in a chat noted on".

**On `main` since Dec 28, 2026, 17:07 UTC** (`f77f5b2`; Hemang: "Sure"), and checked on the live page, looking only: 45 people, 3 to 1 being 12, and 9 who only sent a greeting, because the first build with the new reading of a greeting moved one person across.

**Undo**: drop `priocheck.js` and `priocheck.css` from `refresh.yml`, `.gitignore`, `site/index.html` and `LEFT_OUT` in `demo/build.mjs`; the marks stay in the database and do nothing.

## Referral agreements are matched on "referral" in the Zoho Sign document name

**Referral agreements are matched on “referral” in the Zoho Sign document name** (Hemang, Dec 4, 2026).
Two signed copies were attached to Zoho Sign by hand on Nov 30, 2026 under their own names (“Spur Q Labs and TT referral partner”, “Wally Potts & TT referral Partner”), so the old `sign_docs` filter (`%Referral Partner Agreement%`) never fetched them and Closed Won listed Sandeep Garud and Wally Potts as unsigned.
So that a renamed copy can't hide again (Hemang: make sure this will not happen): `sign_docs` now fetches **every** Zoho Sign document (82 on Dec 4; small), and the page classifies by name — `/referral/i` is a referral agreement, `/^akhani/i` an MNDA, anything else (candidate and vendor MNDAs, client contracts) is left out of `agreements` exactly as before.
In `rp_signed`, a Closed partner with no signed referral agreement also gets the names of any other signed document on their record in What to fix, so an agreement filed under a name with no “referral” in it is found and renamed rather than chased.
A hand-attached copy has no Date Completed, so its `Created_Time` stands in as the signing day for `rp_signed` and `agreements`.
The private Claude Dashboard carries its own `sign_docs` COQL and needs the same change.

## Training playbook link

B2B Today training playbook link (Hemang, Dec 6, 2026): the first thing on the tab, `.cc-b2-train`, the animated SOP page icon (`SOP_ICON`) plus the title, both opening `TRAIN_URL` (B2B Sales Engine: New Employee Training Playbook, Google Doc) in a new tab.
Shared code, so the private Claude Dashboard gets it on its next upload of `files/b2b-today.js`.

## P1 Daily Pipeline Movement

**P1 Daily Pipeline Movement** (`artifact/p1move.js`, `artifact/p1move.css`; Hemang, Dec 9, 2026, from his reference image and brief: the person working the section must see, for the previous day or a picked day, how many came into each stage and how many went on, without showing a move twice).

**Public passcode-locked site only**: copied into `site/` by the workflow (gitignored there), script after `p3check.js`, stylesheet in the `#today` section.
It takes over `#b2-mtg`: retitles it, adds class `cc-p1m-host` (CSS hides the old owner tabs, stage bar, stage cards and method note; `b2b-today.js` is untouched and still draws into them, and the unmarked-meetings banner stays), and mounts `#b2-p1m` after the banner.
The private Claude Dashboard has no `p1move.js`, so it keeps P1 Meeting Frequency & Relationship Depth.
Controls: Yesterday, a date picker (max yesterday CT, min `HISTORY_FROM` = 2026-10-28, when Zoho's Priority History began) and a CRM owner select (Assigned today, counted on the day's Priority 1).
Five stage cards show partners in the stage at the end of the day; six arrows carry one count each: New to P1 into Never Met, First to Fourth meeting between stages, Signed to P99 out of Met 4+ Times.
A move between stages is one number, the exit of the left stage and the entry of the right.
Entering Priority 1 already met, or leaving it from any stage (other than signing from Met 4+), is a dashed count on that stage's card with the destination.
Every count and View stage queue opens its people (partner, company, CRM owner, what changed or evidence, next meeting) in Prospect details; the queue lists longest in the stage first.
Rules (pure, `window.CC_P1MOVE`, `tests/p1move.test.mjs`): state at the end of a day is not in Zoho yet, not Priority 1, or Priority 1 at stage = `mtg_people` meeting days up to that day capped at 4; Priority on a day comes from `p3_events` (last change on or before the day, else the value before the first later change, else today's); movement compares the end of the day before with the end of the day, so a meeting logged late changes the day it happened (decided without Hemang's answer: he dismissed the question).
People who left for Priority 9 or 11 are not in `mtg_people`, so they are added from `b2b_all` with meeting days rebuilt from `b2b_meetings`, `b2b_cal` and `b2b_ff`.
Without `p3_events` every day shows today's Priority 1 partners and the note says so.
Checked Dec 8, 2026 by injecting the branch's files into the live locked page: Dec 7 closed 56 / 16 / 11 / 4 / 6 = 93 with 8 new to P1, and the 6 Priority changes out of 1 on Dec 8 bring it to the 87 the old section showed.
Tests: 5 added (184 pass).

**Every number is a drop-down** (Hemang, Dec 9, 2026: everything that holds information is clickable and shows its data as a drop-down list): the stage total itself is a button like the arrow and side counts, the standing Prospect details box is gone, and the list (`#b2-p1m-list`) drops down under the row only while a count is selected, its notch pointing at the count that opened it; selecting the count again or Close shuts it.

## Period control on two B2B Today cards

**Period control on two B2B Today cards** (Hemang, Dec 9, 2026: "show me monthly / weekly / daily"; Mack pointed at QuickBooks' report period; built on branch `period-preview`).
`artifact/period.js` and `artifact/period.css`, **public passcode-locked site only**: copied into `site/` by the workflow (gitignored there), script loaded right before `spoke.js` (so before `p1move.js` too), stylesheet first in the `#today` section.
One drop-down, Yesterday (the default), This week, Last week, This month, Last month, Custom range, with From and To dates beside it; **each card keeps its own choice** (Hemang: both cards, the presets as proposed).
Rules are pure (`window.CC_PERIOD`, `module.exports`; `tests/period.test.mjs`): days are Central-time days, weeks run Monday to Sunday, This week and This month run through the last finished day, Last week and Last month are whole, a range is cut to the section's own first and last day (`fit`), and a running week or month with no finished day (this week on a Monday, this month on the 1st) is `empty`: the cards say so and show no movement, never a backwards range.
`keyOf` makes the drop-down follow typed or stepped dates, `step` moves a week or month by its own length and stops at the last day, and a From past To pulls To along.
`API.control` draws it and returns focus to the part that was used after the section redraws.
Without `period.js` both sections fall back to yesterday alone.

**Who we spoke with recently** (`spoke.js`; this supersedes the Dec 1, 2026 day-only rule, whose removed Week and Month views were a chart and a log): `st.per` replaces `st.anchor`; the same four cards are totaled over the days chosen (Hemang: "same things that are visible already"), each against its goal times the tracked days in the period that carry one: follow-ups 10 a tracked day written up, new two-way conversations 2 a tracked day written up or covered by the sheet import, online meetings 2 and in-person 1 a tracked day up to the last day shown.
Follow-ups over a period are person-days (someone we wrote to on two days counts on both), and a line under the cards says so and how many days count when the bot has not written the last ones up.
A period with no tracked day (the Nov 23 to 27 holiday week) carries no goal and is neither green nor red.
An open list is cut into its days, newest first, each under its date and count (`dayGroups`, `dayHead`); the not-counted notes carry their day.
The first preset is the latest tracked day and is worded Yesterday, Today or Latest day (Friday on a Monday morning).
The arrows step one tracked day for a single day and one week or month for those shapes, and are disabled on any other range; the Latest day button is gone, since the first preset does it.
The month calendar marks every day of the period, and picking a day there sets that one day.
The date inputs start at the first note.

**P1 Daily Pipeline Movement** (`p1move.js`; Hemang: "how many people moved during that time frame"): `buildRange(people, events, from, to, owner)` (the old `build` is the one-day case and returns the same object) gives the stage totals at the end of the period's last day and, on each arrow and each dashed side count, everyone who made that move on any day in it, one row per person per arrow carrying the day (the latest when it happened twice).
Someone who moved two stages in the period is on both arrows, and the note under the flow says so.
The Yesterday button and single date picker are replaced by the control (min `HISTORY_FROM`, max yesterday); over more than one day the lists gain a When column, newest first, and the evidence is read for the day of the move.
The CRM owner filter and its counts use the period's last day.
Tests: `tests/period.test.mjs` (6) and 2 added to `tests/p1move.test.mjs` (226 pass); `/tmp/pc` (outside the repo): the real `site/index.html` and every artifact file on a synthetic build with the clock pinned to Wed, Dec 9, 2026, 53 Playwright assertions (presets, each card's own period, lists by day, stepping, typed dates, the calendar, the owner filter, and a Monday with no finished day), with the earlier Zoho-change and activity-log harnesses rerun unchanged (73 and 32 pass).
Not asked and left as they were: the 3-a-weekday partner meetings panel, the Priority 3 panel's Yesterday / Today / Week / Month cells and Founder Network Today keep their own period controls.

## Signed referral agreements and Priority 99

**Signed referral agreements and Priority 99** (`artifact/p99check.js`, `p99check.css`; Hemang, Dec 12, 2026: a partner who has signed a referral agreement in Zoho Sign but is not at Priority 99 is reported on B2B Today; built on branch `p99-preview`).

**Public passcode-locked site only**: copied into `site/` by the workflow (gitignored there), script after `p3quiet.js`, stylesheet after `p3check.css` in the `#today` section; card `#b2-p99`, mounted right under the Partner Funnel Overview and drawn while B2B Today is open.
Pure rules `check(agreements, contacts, signDocs)` (`window.CC_P99`, `module.exports`; `tests/p99check.test.mjs`) over the page's own `agreements` calc, which now carries each row's Zoho Sign record id (`doc_id`), `qa_contact_rows` and `sign_docs`.
Two tiles, each with a target of 0 and red above it, open their list under the tiles and close it again; the card reads In step when both are 0.

**Signed, not at Priority 99**: a contact with a signed referral agreement whose Priority is anything but 99, newest signing first, the signed day linking to the Zoho Sign record; Priority 9 or 11 or Do Not Contact is called out with the step, and someone without the B2B tag is told to add it too.
A company-only agreement (signed for an Account with no contact) is listed only when nobody at that company is at 99, naming the people there with B2B first and no button, because Zoho Sign did not record who signed; an agreement whose contact is not in the build is named in plain text.

**At Priority 99, no signed agreement**: Priority 99 means signed partner, so the reverse is checked as well: a contact at 99 with no signed referral agreement on themselves or on a company-only agreement for their company, with what Zoho Sign holds for them (out for signature since a day, expired, a colleague at their company who signed, other signed documents such as an MNDA, or nothing).
Only a document the `agreements` rule calls a referral agreement counts, so an MNDA, a recalled copy, a draft or our own test sends never do; our own team (a work address, or an Account that is Tech Transpire, True Lean or Akhani) is never listed.
`zoho-change.js` recognizes both tables by their headers (tags `p99` and `p99no`): a signed row gets Set Priority 99 in Zoho and a reverse row the Priority picker, each confirmed and logged like every change, with nothing for a look-only login.
Against Zoho on Dec 12, 2026 both lists are empty: 14 partners have a signed referral agreement and all 14 are at 99, and every partner at 99 has one; one of our own records at 99 is left out.
Tests: 8 unit (381 pass in all); outside the repo, `/tmp/zc/t-p99.cjs` (26 Playwright assertions on the locked synthetic build with the real Worker code and a fake Zoho: placement, counts and color, order, the record link, the warning, the company row with no button, the change confirmed, written and shown done with Undo, the reverse row's holds and picker, and a look-only login), with `t.cjs` (73) and `t-tw.cjs` (11) rerun unchanged and every tab reading the same as `main` except B2B Today, which gains the card.

**Merged to `main` on Dec 12, 2026 at 19:49 UTC (`4807905`; Hemang: "Sure").**
The site build locked format 3 for epoch 1 and deployed with both files; the live page in Chrome (a remembered device signed in as Himanshu, looking only) showed the card right under the Partner Funnel Overview reading In step, 0 and 0, with 14 signed and 14 at Priority 99, matching the funnel's Priority 99 row, and no console error on a fresh load.

## One B2B tab

**One B2B tab** (Hemang, Dec 20, 2026: "Move them to B2B today and rename the tab toh just b2b"; branch `b2b-merge-tab`).
The B2B Campaign tab (`#rp`) is gone and B2B Today's tab button reads **B2B**.
Its four pieces with nothing like them on B2B Today moved there, in `#b2-camp` inside `#today`, mounted right after Business from Referral Partners (`#b2-rb`) by a short script after `b2b-today.js`: Partnership deals by month created (`#hero-rp`, the spark only), Outcomes vs target (`#rp-targets`), Partnership deals by stage (`#rp-stages`) and Partnership deals in motion (`#rp-deals-card`).
The card ids are kept because the drills, sparks and calcs find them by id; `redrawAll` is registered for `today` instead of `rp`.
Dropped with the tab, since B2B Today already carries them in its own form: the takeaway, the rings, Backlog, Funnel and Prospects by Priority.
`TAB_ALIAS` (`rp` → `today`) sends an old link, a saved opening tab or a `data-go="rp"` button to B2B; the Overview card's button reads Open B2B.
"B2B Campaign" stays the campaign's name in calcs, the Overview card and definitions; wording that pointed at "B2B Today" now says the B2B tab.
Checked on the made-up firm in light and dark (cards placed, all four drawn, a stage opens its deals, no page error) and on the synthetic build (`#rp` lands on B2B, Overview button), with the earlier page suites rerun unchanged.

## The B2B tab in three views

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**The B2B tab in three views** (`artifact/b2b-work.js`, `b2b-work.css`; rules `CC_B2_WORK_RULES`): Work, Meetings, Numbers (`window.CC_B2_VIEW` `set`, `reveal`, `list`, `text`; kept in `cc-b2-view-v1`).
Work opens on **Who to contact, in order**: every B2B partner once, under the most pressing thing open for them with the rest beside it, and people Mack or Shruti talk with who are not in Zoho.
It has no rule of its own; it reads the lists that were there (follow-up order, Today's queue, Possibly missed, Who to talk to next, the Priority 3 queue).
Those six lists stay unchanged behind one button.
Each reason is settled with its own shared control, never a tick in one browser.
Counts are people with that reason, so they overlap.

**A new section on this tab needs its id in `PLACE`** (since Dec 24, 2026 with a short name for the list beside the page) or it shows in all three views; a link into the tab goes through `reveal`.

## Who to contact, in order can be hidden

**Who to contact, in order can be hidden** (Hemang, Dec 24, 2026: "Make this collapsible", with a picture of the whole card; built on branch `b2b-list-fold`; `artifact/b2b-work.js`, `b2b-work.css`).
**Hide the list**, on the title's line, puts away the drop-downs, the table and How this list is worked out; the title and the line of counts stay, and the button reads **Show the list**.
It works as Follow up in this order has since Dec 16: open the first time, then the way that browser last left it (`cc-b2-work-shut-v1`).
A count in the line opens the list on its people, and that counts as leaving it open.
A link that lands on the list (My day, Sales process; `CC_B2_VIEW.reveal`) opens it for the visit and does not change the choice, as with the three views.
While it is hidden with a filter on, a line says the counts are filtered, since the drop-downs that show it are out of sight.
Nothing is rebuilt when it is hidden or shown, so a half-written message, the filters and the open rows are still there.
Checked on the made-up build with the real Worker code: 20 page checks of its own (`/tmp/zc/t-fold.cjs`, outside the repo: the button, the keyboard, new data, a reload, a count, a filter, a message being written, a link, a phone) and the 29 of the B2B list, in light and dark.
Undo: the `fold` button, `rest`, `narrowed` and `setShut` in `b2b-work.js`.
**Merged to `main` on Dec 24, 2026, 1:10 PM IST (`1ebeb22`; Hemang: "Go ahead")**, with the list of sections beside the page.

## The list first, and a week that has not begun

**The list first, and a week that has not begun** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*Who to contact, in order* (`artifact/b2b-work.js`): eleven numbers and six drop-downs stood above the first person.

- The first line names the three most pressing kinds with their counts, then everyone else in one number. The first drop-down still counts every kind.
- What to do and the name search stand in one row. Priority, CRM owner, Meetings and Messages are behind More filters. One that is set is never out of sight, and Fewer filters clears them.
- Reply or Message is the row's button, filled on the first row only. No answer needed and I sent it are quiet text beside it.
- The training playbook is still the first thing on the tab (Hemang, Dec 6), as one line.

*Partner meetings, 3 a weekday* (`drawMt3` in `artifact/b2b-today.js`): on a Sunday the card read "Behind, 0 of 12 held" for the week ahead.

- Behind is for a week under way whose past days held fewer than three each. A week that is still open reads Under way, and one that has not begun Next week, both in black: how many are booked, the step for the week and how many more to book for it ([A step for the week](deals-and-targets.md#a-step-for-the-week)).
- **Supersedes** the red of Nov 3, 2026 for any week whose held and booked meetings did not reach the target. Green is as it was, and so are the days.

*Checked*: the page on made-up data; unit tests for the step.

**Undo**: `TOP`, `st.more` and `moreB` in `b2b-work.js`; the `ahead` tone in `drawMt3`.
