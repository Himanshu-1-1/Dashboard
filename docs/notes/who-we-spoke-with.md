# Who we spoke with recently, and people not in Zoho

Files: `artifact/spoke.js`, `artifact/spoke.css`, `artifact/nonzoho.js`, `artifact/nonzoho.css`, `scripts/nonzoho.mjs`

Tests: `tests/nonzoho.test.mjs`, `tests/notes-engine.test.mjs`

**How it stands** (Dec 24, 2026)

- It counts B2B partners only, and people not in Zoho, who are marked so. The goals for a tracked day: 10 people followed up with, 2 new two-way conversations, 2 online meetings, 1 in person.
- A follow-up is any message our side sent, answered or not: from the conversation notes, WhatsApp, email and the I sent it mark. Once per person per day.
- It opens on the last working day, with a period control (`period.js`). The Week and Month charts, the chips and the first-messages card described below are gone.
- The imports from the 90-day sheet only describe days up to Dec 4, 2026. Build nothing new that reads the sheet.
- Meetings follow the one rule in meetings-and-briefs.md.

**Also changed by**

- [Exact-message notes](conversation-notes.md#exact-message-notes)
- [Tags in notes decide nothing](conversation-notes.md#tags-in-notes-decide-nothing)
- [Period control on two B2B Today cards](b2b-tab.md#period-control-on-two-b2b-today-cards)
- [Chief of Staff notes awaiting approval count, marked pending](chief-of-staff-feed.md#chief-of-staff-notes-awaiting-approval-count-marked-pending)
- [Sales Engine call, Dec 9, 2026: the first changes](rounds.md#sales-engine-call-dec-9-2026-the-first-changes)
- [Sales Engine call, Dec 16, 2026: the first round of fixes](rounds.md#sales-engine-call-dec-16-2026-the-first-round-of-fixes)
- [Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need](rounds.md#dec-21-2026-calls-priority-33-a-reason-to-leave-99-the-vendor-role-and-platform-providers-by-need)
- [A note that says nobody answered is ours](conversation-notes.md#a-note-that-says-nobody-answered-is-ours)
- [A free demo on the visitor's own process](free-demo.md#a-free-demo-on-the-visitors-own-process): its list uses the Add to Zoho dialog of the Not in Zoho card (`CC_NZ.addPerson`)
- [One list of meetings](integration-layer.md#one-list-of-meetings)

Oldest first below; where two entries disagree, the newer one stands.

## Who we spoke with recently

`artifact/spoke.js` and `artifact/spoke.css`: “Who we spoke with recently” (Mack asked for it on the Nov 30, 2026 sales engine call; built to Hemang's spec the same day).

**Public passcode-locked site only** — it is not in the private Claude Dashboard's file list, which is why it costs `files/b2b-today.js` none of its remaining ~8.6 KB.
The workflow copies both into `site/` (gitignored there); the script loads last, after `campaign90.js`, and the stylesheet is linked in the `#today` section.
It mounts itself **directly below** `#b2-mp` (“Who to talk to next”; Hemang, Nov 30, 2026), so neither copy of `index.html` needs new markup.
Its classes are prefixed `cc-spk`, **not `cc-sw`**: `.cc-sw` is the page's legend swatch (`width: 10px; display: inline-block`, used in ten places in `site/index.html`), so the first build both squashed itself to 42px and overrode every legend on the page.
The collision only showed on the live site — the test harness has a plain container and no page stylesheet — which is why a new section is injected into the real page before it is called done.
Mack's words at 1:17 and 1:18 of that call: a date picker defaulting to yesterday, click back through days, see the names.
“That's it. Simple.”
It exists to retire columns N, O and P of the 90-day daily tracking sheet, which Shruti fills in by hand — **and which cannot be tallied reliably as it stands**: measured Nov 30, 2026, the sheet names 88 distinct people across its 61 dated rows, of whom 37 are first names only, 17 are not in Zoho at all (Mayur Thakkar, Mayur Mehta, Pankaj Kumar, Sam Thakkar, Nicole Bond, Ivan Softon, Vandana Sitroya, Shaker S, Rinkesh Desai, Mansi Kohari, Chrig Patel, Santvana, Lali, Nageshwar, Felesia, plus “karthik” which matches several Karthiks and no Kartik Shah, and “brander” which is a truncated word) and 6 are spelled differently in Zoho than in the sheet (Abby Shelf → Abby Self, Darrell Brar → Darell Barr, jeet chakraborthy → Jeet Chakarborty, Matt Haterman → Matthew Hatterman, Andrew Nyugen → Andrew Nguyen, Pratik Desai → Prateek Desai).
Half its name cells are sentences (“follow up with cesar for mnda”), so extracting them needs a verb-phrase stripper and an alias map; `scratchpad/tracking/extract.py` does that and `sheet_vs_crm.csv` holds the tally.

**The source is `contact_notes`, the Chief of Staff bot's own notes in Zoho** (Hemang, Nov 30, 2026), read through the shared `notes-engine.js`.
The first build read the Chief of Staff feed, because the dashboard's mail and LinkedIn datasets carry `last_in` / `last_out` and counts but no dated list of exchanges, so stepping back a few days on those shows an empty, wrong list.
The notes have the same per-day dating and more besides — the narrative and the Next: clause — and they arrive through `fetch_zoho.py` on the hourly GitHub Actions build rather than from a script on a laptop that has to be awake, which removes the one real operational risk in the first design: a quiet day and an asleep laptop looked identical on screen.

**The feed was then dropped from this section entirely**, because with the rows grouped by who owes the next move and the scope widened past B2B (both Hemang, Nov 30, 2026) its only remaining contribution was source chips, which is not worth a 10 MB fetch or the laptop dependency; the cost is stated on the card, in amber — a conversation the bot wrote no note about does not appear.
Grouping is **We owe the next move / Waiting on them / No next step recorded**, from the engine's `directionOf`, so this section and the Chief of Staff action items run the same function over the same rows and can never disagree about a note.
Priority comes from `priorityOf` and shows as a word in a pill (Urgent red, Soon amber, Watching and Backlog grey), with the reasons in its tooltip; the word is always present, so colour only reinforces.
The roster is `qa_contact_rows`, not `mtg_people`, since the scope is every contact with a note rather than B2B prospects.
One deliberate difference from the Action items panel: `actionItems` drops a clause once a later note exists on that contact, because a newer conversation supersedes it as *work*; this is a record of what happened on a day, so every note stands on its own day and two notes on one contact on one day both show.

**`waitingOnUs` reads the Next: clause, never the narrative** — a note whose story says “she is waiting on us” but whose clause does not will read Soon, not Urgent.
That is the engine's design and the bot writes it into the clause (“Next: We owe Nick a reply… He is waiting on us.”); a fixture that put it in the narrative is what first made this look like a bug.
Granularity is Day / Week / Month, built to the Outlook Arrange control Hemang sent — a glyph over a word, the chosen one boxed with an outline rather than a tint, so it survives forced-colours mode.
Outlook's Work week was dropped: it earns a segment there because a calendar grid changes shape, and here it would only drop two columns from a list.
Default anchor is **yesterday**, forward stops at the period holding today, and the reset reads Yesterday / This week / This month.
Weeks start Monday, so on a Monday the week holding today is almost empty — correct, not a bug.
Week and Month add a weekdays-only average, since Mack sets no weekend target.
The narrative is clamped to three lines and opened in place, and the clamp strips the note's own `Mon D, YYYY:` opening, which the period already states.
A note the engine had to date by its filing time says so under the story, because the bot files some notes the evening before the day they describe.
Plain days are read at midday UTC throughout (`new Date('2026-11-18')` is UTC midnight and renders as Nov 17 in Chicago, and midday also keeps ±1-day arithmetic off a daylight-saving boundary).
A `td` is never itself a flex container — one stops behaving like a table cell and its bottom border breaks.
Names open the contact brief through `window.CC_BRIEF`, falling back to a Zoho link.
Read-only.  **Week and Month open on a trend, not a table** (Hemang, Nov 30, 2026): the question those two answer is “are we keeping up”, a shape over time.
A column chart of the last 12 weeks or 6 months, each column split into we owe / waiting on them (two lightness steps of `--color-fg`, the tint mixed with `color-mix` so dark mode follows), against a dashed amber line at the 90-day sheet's target of **10 a working day** (its Goal column reads 10 on every dated row; 190 over 19 working days, 93 done, 48.95%).
Clicking a column selects that period; the rows sit behind a Show the N conversations toggle rather than being gone.
Day keeps the table.
The window is pinned to the latest period so a clicked column stays under the cursor instead of resliding.
Columns rise once on draw (one orchestrated moment, `prefers-reduced-motion` respected).
Under the chart, one line says how many finished periods reached the target and which was best — on Nov 30, 2026: **0 of 11 finished weeks, best Oct 26 with 41 against 50; 0 of 3 finished months, best October with 145 against 220.**

**Today is never shown** (Hemang, Nov 30, 2026): the bot writes conversations up after the fact, so every control stops at yesterday.
And a period that ends after the bot's newest conversation date draws as a dashed outline with “Not fully written up yet” in the legend and a line naming the date the write-up reaches, because on Nov 30 the newest note described Nov 23 — the last full week read 1 against 27 the week before, and as a solid bar that says the team stopped working.
Periods that ended before the bot's first note are not drawn at all; they are before the record began, not misses (the month view otherwise opened on June and July at zero).

**The measure is conversations recorded, not follow-ups sent.**
A note records a conversation and who owes the *next* move; it has no field for who acted last, so “follow-ups we have done” cannot be derived from it.
A true outbound count needs the bot to record direction when it writes the note.

**Rebuilt as Shruti's follow-up log** (Hemang, Nov 30, 2026, after showing columns N, O and P of the DAILY TRACKING tab and asking for exactly those, filled automatically): the count is **every person with a note dated that day, once per person per day**, on contacts whose CRM Owner (Zoho Assigned) is **Shruti** (`OWNER`, `isOwner`), across every campaign.
The owner is who holds the relationship, not who sent the message, so Mack's chat with one of her contacts counts and her chat with an unassigned contact does not; the footer says so.
Owner chips are gone.
Week and Month show the chart (one series now, people spoken with, against 10 a weekday) and under it **Day by day**, the sheet's own shape: Date, Goal, Spoke with, Who, with a Total row first; **only the dates the sheet tracks get a row** (Hemang, Nov 30, 2026: “remove the weekends … I want those dates only”): its 61 dated rows run Nov 2, 2026 to Jan 29, 2027, every weekday except Nov 26, Dec 25, Jan 1 and Jan 18 (`SHEET_OFF`, `isSheetDay`), and Nov 23–27, 2026 is also off as a holiday week (Hemang, Dec 1, 2026), so it is muted on the calendar and counts toward no total, and a conversation on any other day is left out of the rows, the totals and the chart alike, so the total always equals the rows shown; before Nov 2 the sheet did not exist and plain weekdays apply.
Day view opens on the newest tracked day on or before yesterday and the arrows step over untracked days (`sheetDayStep`), so it never opens on an empty Sunday; a day after the bot's write-up reaches reads Not written up yet and is left out of the total and the percentage.
The full notes sit behind a toggle.
Day shows spoke with, goal, % of goal, we owe a move and urgent, then the notes.

**This does not measure the same thing as the sheet**, measured Nov 30 against Nov 2-30: the sheet's Follow up column totals 99, notes give 77 person-days for the whole team, and day by day they disagree (Nov 3: sheet 0, notes 8; Nov 20: 9 vs 1; Nov 30: 15 vs 0) because the sheet is what Shruti sent while a note exists only when someone screenshots a conversation into the Telegram groups, emails and calls included only if screenshotted, and reaches Zoho ~4 days later (late sharing, then ~23 h approval; the bot's own figures).

**Rebuilt as the team's follow-up log from notes** (Hemang, Dec 1, 2026), superseding the Shruti-only rule and the sheet column of Nov 30: the count is people our side **sent something to** that day, once per person per day, across the **whole team** whoever owns the contact, and the sheet's Follow up B2B column is no longer shown (`sheet_followups` and the service-account question are dropped).
The bot writes no label, so `notes-engine.js` gained `kindOf(story)`: it reads the narrative sentence by sentence and calls a note ours when a sentence's subject is our side (we, our side, our team, a teammate's name, optionally after a lead-in clause or a partner named first) with a sent-type verb that is not negated — `our side has not replied yet` is the opposite of a follow-up.
Kinds: `followup` (reminder, check-in, chase wording), `first` (opener wording), `sent`, `meeting`, `theirs`, `other` (CRM screens, reports, flyers, a teammate asking a teammate); `parseNote` carries `kind` and `isOutbound` covers the first three.
In the section a plain `sent` is a follow-up when the bot has an earlier note on that person and a first message when it has none (`fu`).
Measured on the 200 newest notes, Dec 1, 2026: 136 ours, 49 theirs, 16 other, 1 meeting; hand review put the misreads at about one in twenty, and the card says so.

**Each day reads like the sheet's own cell** (Hemang, Dec 1, 2026): a bullet per person, the name then the note's own sentence saying what our side did (`ourLine` in the engine, lead-ins like "On LinkedIn," dropped, capped at 120 characters), marked first message or Urgent where it applies; clicking the name opens a `<details>` dropdown with the bot's note in full — kind, date, company, Priority, owner, narrative, Next step with its priority pill, when it was filed, and links to the brief and to Zoho.
That person's other notes the same day (their reply) ride in the same dropdown; open dropdowns survive a redraw (`OPEN`), and a **Reset view** button beside the list heading (Hemang, Dec 1, 2026) closes them all at once, greyed out while none is open.
The We owe / Waiting on them tables were removed from this section (the Chief of Staff action items still carry that split).
Week and Month show the same list per day behind the toggle.
Notes about someone our side sent nothing to that day are listed under the day as not counted, with why, so a misread is visible.
Stats: followed up with against the goal in **one card** (`goalStat`; Hemang, Dec 1, 2026: the count large, `/10` small beside it, filled and edged green when the goal is met and red when it is not, with the status in the tooltip only, by Hemang's call to keep the card to its two numbers; a day carrying no goal yet stays neutral), then follow-ups and first messages (the % of goal card was removed the same day, Hemang: the 15/10 card already says it).

**Day only since Dec 1, 2026** (Hemang: the Week and Month views were "of no use"): the Day / Week / Month control, the column chart, the Day by day log and the show-in-full toggle are gone from the script and the stylesheet, so the trend, log and grain notes elsewhere in this entry describe what was removed.
The toolbar is back, forward, the day and a jump to the latest day; a day's goal is 10 when it is a tracked day already written up, else 0.

**A month calendar** sits behind a calendar button in the toolbar (Hemang, Dec 1, 2026: see which days reached the goal): every day of the month, Monday first, each written-up tracked day green at 10 or more people followed up and red below it, the count printed in every cell so colour only repeats the number; a tracked day the bot has not written up yet is a dashed outline, weekends, holidays and days before the first note are muted and unpickable, and days after the last one shown cannot be picked.

**The cards are the controls** (Hemang, Dec 1, 2026: "keep those cards only"): nothing shows under the cards until one is clicked, the way every number on the dashboard opens the records behind it.
The 15/10 card opens everyone followed up with (and the notes not counted that day), follow-ups opens only follow-ups, first messages only first messages; clicking the open card again or Close shuts it, and the choice holds while stepping between days (`st.open`).
The bot-coverage notice above the list is gone; a day not written up yet says so inside the list.
The explanatory footer under the section was removed (Hemang, Dec 1, 2026: keep it minimal); how the count works lives here, not on the card.
A line counts the days the goal was met that month, and a key names the four states.
Picking a day opens it in the section and closes the calendar; it opens on the month of the day shown and steps back to the first note's month (`drawCal`, `st.cal`, `st.calMonth`).
Green and red are the page's own `--color-ok` / `--color-bad`.

**The sheet counts too, through Nov 30, 2026** (Hemang, Dec 1, 2026: names the team logged are verified by Mack or Shruti, so they count even with no note, and an entry with no note says no screenshot was shared).
The bot's builder confirmed that day that most missing follow-ups were never screenshotted (on Nov 30, 3 screenshots against 15 sheet entries), so notes alone undercount by design.
Dataset `sheet_followups`, a one-time import of column P (Nov 2–30), sealed as `sheet.sealed.json` on the orphan `sheet-snapshot` branch and added to the workflow's sealed loop: a `{date, day: true}` row per dated sheet row (so a None day reads 0, not unwritten) and one row per person named (`entry` as typed, `cid`/`mod` where the name resolved — the Chief of Staff agent resolved Lori → Lori Blad, a **Lead**, Tony → Tony Antonino Azzizzo, Aaron → Aaron Alaniz — `why` where the bot reported that day's screenshot held, skipped, waiting or kept local, `note` on the match).
Built from `scratchpad/sheetfu/` (`entries.json`, the match map, the bot's verdicts).
In the page an **item** is one person on one day (`itemsOf`): our side's notes, that person's other notes that day, and the sheet's entries for them; it exists when a note says we sent something or the sheet lists them.
The line uses the team's own words where the sheet has the entry and the note's sentence otherwise; with no note the summary is marked `(no screenshot)` and the dropdown says no screenshot was shared, or the bot's own reason.
A sheet item counts as a follow-up.
`sheetUpto` lets `lastDay()` reach today when the import runs through today, and days the sheet covers are never called unwritten.
From Dec 1 the notes are the only source; extending the import is a new sealed file, not a page change.
The goal stays 10 a tracked day on the sheet's dates.
Engine tests: 4 cases added to `tests/notes-engine.test.mjs` (85 pass).

**The bot now tags every conversation note** (Dec 1, 2026): `<Mon D, YYYY>: [<category>] <text>. Next: <clause>`, the category exactly one of Reach out, Follow-up, Reply, Meeting, read with the bot's own pattern `^[A-Z][a-z]{2} \d{1,2}, \d{4}: \[([^\]]+)\] ` (`tagOf`, `TAG_KIND` in `notes-engine.js`), and it retagged the older notes in place (same note id; 322 of 362 by Dec 1).
A tag decides the kind outright (`kindSrc: 'tag'`): Reach out is a first message, Follow-up a follow-up, **Reply is their message and never counts** (Hemang, Dec 1, 2026), Meeting does not count.
An untagged note, or a tag outside the four, is unknown to the bot and falls back to `kindOf` (`kindSrc: 'read'`).
The tag is cut from the text before anything reads it, so it never shows and the date still parses.
A tagged outbound note whose narrative does not name our side as subject uses its first sentence as the log line.
1 engine test added (86 pass).

**Chips over the open list** (Hemang, Dec 1, 2026; Mack asked on that day's sales call to see B2B partners apart from everyone else, after spotting James Lumby, Founder Network, in the list): All (the default, so nothing is hidden), B2B partners (the B2B tag), Founder Network (Relationship Type) and Not tagged (neither, which takes ICP and untagged contacts, Leads, and sheet names that match no contact).
Membership comes from `qa_contact_rows.camps`, so someone carrying both shows under both chips, and every person in All appears under at least one other chip.
The chips filter the list and its not-counted notes only (`SEGS`, `segsOf`, `inSeg`, `st.seg`); the goal card, the follow-up and first-message counts and the calendar stay the team's overall figures against the goal of 10, by Hemang's decision.
Tests 67 (7 added for the chips; the calendar case now steps back a month when the sheet import reaches today).

**A Meetings card** (Mack, Dec 1, 2026 sales call at 52:00: the Lori meeting had the bot's write-up but did not show, because a meeting is not a follow-up; built Dec 2, 2026 to Hemang's answers): a fourth card beside the three, `meetingsIn`, one entry per person per Central-time day from the calendars — a Zoho Event linked to the contact whose start has passed (`meetings` dataset; `Meeting_Status` added to its query in `fetch_zoho.py` the same day), a past uncancelled `b2b_cal` meeting and a held `b2b_ff` recording. with the bot's write-up attached: a `[Meeting]` note joins the calendar entry for that person that day, and stands on its own only when its narrative says a meeting took place (`HELD_RE`: “we met”, “in a 30-minute call”, “during the call”), never on wording that asks for, moves or books one — `kindOf` reads only 1 of the 126 as a meeting, so it could not serve, and without this a note like “We met Greg in person today” (Nov 19) had no calendar entry and vanished.

**The `[Meeting]` tag does not mean a meeting happened**: on the live notes Dec 2, 2026, 126 of 387 carry it and 93 of those are our side asking for or scheduling a call; the first build trusted the tag and listed eight “meetings” for Nov 30 where the calendars show one (Lori).

**The same finding is an open undercount in the follow-up count**: under the Dec 1 tag rule a `[Meeting]` note never counts, so since the sheet import ended (Nov 30) every follow-up the bot tags Meeting — asking for a call is most of them — is left out of the 10.
Not changed yet; it reverses Hemang's Dec 1 rule, so it waits on his call or on the bot tagging those notes Follow-up.

**Fireflies summaries lead** (Hemang, Dec 2, 2026, after seeing Lori's Nov 30 entry show the bot's note while the call itself was the latest conversation): dataset `ff_summaries`, one row per recorded call per Zoho contact on it (`key` = Fireflies id | Zoho id, `zid`, `ff`, `at`, `title`, `mins`, and Fireflies' own `summary` and `actions` copied as returned, emails and phone numbers scrubbed, capped at 1,500 and 1,200 characters).
Backfilled Dec 2, 2026 for Nov 5 – Dec 1 (100 calls: 49 internal, 9 personal, 7 unmatched; 44 rows across 28 contacts; Nov 2–4 not backfilled).
Built daily by a Claude scheduled task following `scripts/ff_summaries_task.md` — Hemang's choice over an API-key secret in the hourly build — through the Fireflies connector's `fireflies_get_transcripts`, which already returns the summary and every attendee address in one call, then `scripts/ff_summaries.py build`, which matches attendees to Contacts by Email or Secondary_Email and drops a call with anyone at asinpa.com, a title saying interview, a personal call with Mack's family (`FAMILY`: an outside address carrying the surname — his children's class is recorded and they are Zoho contacts, so this is not hypothetical), and any call whose only outside attendees are teammates on personal addresses (`TEAM_HASHES`, stored as SHA-256 prefixes so the public repo never carries the addresses; an internal accounting call on Dec 1 would otherwise have attached to a teammate's Zoho record — add a teammate there when one joins).
The cos feed was no substitute: it carries raw transcripts only (Lori's call is 17,700 characters), no summaries.

**Append dataset**: the task holds only the public key, so it cannot read back the previous sealed file to extend it; each run seals its window as one more part under `parts/` on the orphan `ffsum-snapshot` branch (never force-pushed), the workflow copies every part in, and `lock_site.mjs` joins datasets named in `APPEND` by `key`, a later sealing winning.
A call becomes a Meetings entry for every contact on it, B2B or not, and `b2b_ff` adds a bare Fireflies source only where no summarised call stands for that person that day.
In an entry the summary comes first (meta line, paragraph, action items folded, an Open in Fireflies link), then the bot's notes, then the calendar lines; a summarised call is not repeated among the calendar lines and the entry stops saying “no write-up”.
The follow-up list does the same for a person met that day: the call's summary heads their entry, above the notes.
Tests: section 15 of the harness, now 18 assertions (84 pass), and `/tmp/ffs` fixtures for the build rules.

**It never counts toward the goal of 10** and leaves the calendar's green and red alone (Hemang: separate card, not counted).
Zoho status is shown, not used as a gate: held meetings are rarely marked Completed (all three on Dec 1, 2026 were blank).
Each entry says where it was seen and, when the bot wrote nothing, “no write-up”, so a missing screenshot is visible; the list states that Outlook and Fireflies cover B2B prospects only.
The chips filter it like the follow-up list.
A same-day meeting note on someone we also followed up with rides in their follow-up entry labelled Meeting rather than Their side.
Mack's other ask from that call, people we spoke with who are not in Zoho, is **parked** (Hemang, Dec 2, 2026): the bot files notes only on existing Zoho records, so those people never reach `contact_notes`; the two real sources are notes filed on Leads (dropped today because they match no Contact) and the bot's own list of unmatched people, which would need the laptop feed changed.
Tests: section 15 of `scratchpad/spoke/test.cjs` (13 assertions, 80 pass).
An exact count of what we sent needs either the bot's planned `touches` dataset (direction, teammate, channel per message; agreed in principle Nov 30) or its proposed `Last move:` line in each note.
Two live-page bugs the harness could not see: the toolbar row and the chart's column stack shared the class `cc-spk-bar`, which flipped the toolbar on its side and shrank every bar to zero width (the stack is now `cc-spk-stack`; geometry tests check segment width and that the toolbar is one row), and `.cc-spk-lists { display: grid }` beat the UA `[hidden]` rule so the list never collapsed (`.cc-spk-lists[hidden] { display: none }`; the test now checks computed display, not the property).
Each regression test is proven to fail on the old code.
Tests: `scratchpad/spoke/test.cjs`, 60 Playwright (rewritten; harness copies of `spoke.js`/`spoke.css` must be refreshed from `artifact/` before each run, or the suite tests stale code for the Shruti-only count; the geometry and lag cases kept) assertions on the shipped file against synthetic fixtures — mount position, the yesterday default, the three groups, both of one contact's notes on one day standing, each priority band, the filing-dated note, the stats, the clamp and its toggle, the owner filter, stepping back, the forward stop, Day/Week/Month, that a two-month-old clause never reads Urgent, and the notes-missing state.

## New two-way conversations

New two-way conversations (Hemang, Dec 2, 2026; the card that replaced First messages in “Who we spoke with”; engine `firstTwoWay`, view `twoWayOf`, `TWO_TARGET` = 2, `TWO_START` = 2026-11-02).
Mack's daily question to Shruti on the Dec 1 call was which two new people she started talking with, and Hemang's brief was exact: not how many she messaged, how many wrote back that day.

**The rule is per person, never per note**: a person counts once, on the first day they write after our side has written to them.
A spec that judged each note on its own (a `[Reply]` tag, or two senders in one exact-message note) was rejected before building, because a LinkedIn note carries only the messages since the previous note, so the usual shape is our message in one note and their reply, alone, in the next, and neither note is two-way by itself.
Who wrote and when: an exact-message note says it per message, and the day is that message's own date, not line 1; a prose note goes by kind (Reach out and Follow-up are ours; Reply is theirs, and ours as well when its own narrative says our side sent something).
Outreach alone never counts, and neither does a message from them with nothing from us before it, which keeps cold pitches sent to us out.
Narrowed by Hemang's answers the same day: **B2B partners only, whoever owns them** (the B2B tag, `camps` has `rp`); **new people only**: someone with a calendar entry or recording before that day had already met us and is left out (16 of 91 on the live notes that day); **a prose `[Meeting]` note never counts**; teammates and the bot's “unidentified contact” are skipped.
A reply on a day the sheet does not track rolls forward to the next tracked day and the row says when it really came, so nobody is lost to a weekend.
The card reads count over 2, green at the goal and red under it, on the same tracked days as the follow-up goal; it opens the names, each with their reply as the line and that day's notes behind it, under a running total since Nov 2 against 2 a tracked day with the percent of goal, as the sheet kept it.
The chips do not apply (everyone in it is B2B) and the month calendar still colors days by the follow-up goal.
The First messages card is gone; a first message still shows, marked, in the Followed up with list.
Known limit: it sees only what reaches the bot, so a reply nobody screenshots, on a channel the LinkedIn capture does not read, never counts.
Tests: 2 added to `tests/notes-engine.test.mjs` (93 pass); spoke harness section 17 (9 assertions, 101 pass), still outside the repo.

## Two-way conversations from the sheet

Two-way conversations from the sheet (Hemang, Dec 2, 2026: "use this data to enter as a two way communication content after that we will monitor notes").
Dataset `sheet_twoway`, sealed beside `sheet_followups` in the same `sheet.sealed.json` on `sheet-snapshot` (reseal both together: `node scripts/seal.mjs scripts/seal_key.pub.pem sheet.sealed.json sheet_followups=… sheet_twoway=…`): column E of the 90-day sheet's DAILY TRACKING tab, New B2B Partners Introduced, Nov 2 to Dec 1, 2026.
A `{date, day: true}` row per filled sheet row and one row per name (`entry` as typed, `name`, Zoho `cid` where it resolved, `note` on how).
`twoSheet` and `twoWayOf` in `spoke.js`: through the sheet's last day the card counts the names the sheet lists, on the day it lists them, and the notes' own two-way people on those days are not used; from the next day `firstTwoWay` counts, and never someone the sheet already counted.
Decisions taken while building, each visible on the page: a name listed on two days counts on both, as the sheet counted it, and the later row says "also listed" (three such); a name that is not a Zoho contact still counts and is marked "not in Zoho" (two; Hemang, Dec 2, 2026); first-name and misspelled entries were matched by hand and the dropdown says how; the Nov 6 cell is a day-off remark, not a person, and is not counted, so the import holds 31 names through Dec 1 where the sheet's column totals 32.
The sheet's percent (32 of 40 over its 20 goal days) also differs from the card's because the card does not track the Nov 23 to 27 holiday week.
A day the sheet covers carries the goal of 2 whether or not the bot has written that day up.
A build without the dataset counts from notes alone, as before.

**A sheet entry shows the bot's note from a nearby day** (Hemang, Dec 2, 2026, after the team saw "no screenshot" on people whose screenshots were sent): the bot dates a note by the conversation and a LinkedIn note carries every message since the last, so the note behind an entry often lands a day either side.
With no note that day, `nearNotes` takes that person's notes within `NEAR_DAYS` = 3 either side, nearest first, and shows them with the day they are dated; only with none is it "no screenshot".
Counting does not change.
The same day the Dec 1 entry "Domnic" was found matched to the wrong contact (Dominik Karosser); it is Dominic Carubba, whose Dec 1 reply the bot logged, and the import was resealed.
Spoke harness section 11b (2 assertions, 123 pass).

**The follow-ups card is gone** (Hemang, Dec 2, 2026: keep only followed up with): it was the followed-up count minus first messages and drove no goal, so the row is now followed up with, new two-way conversations, meetings; a first message is still marked in the list.

**Two names to start with today** (Hemang, Dec 2, 2026: "i want 2 names everyday", so Shruti has somewhere to start): a line under the cards, `suggestOf` and `drawSug`, always about today whichever day is shown.
Pool: B2B-tagged contacts at Priority 3 or 5 at any LI Connect value (the Connected-only rule was dropped the same day: the 60 web-research contacts added Dec 1 have no owner and are at Requested or not yet requested, and those are the names Hemang wanted; the line says which first step each needs), **no owner (Assigned empty; Hemang, Dec 2, 2026: show the names which have no owner)**, with no conversation note, no meeting, no place on the sheet's two-way list, and not Do Not Contact; newest in Zoho first, Priority 3 before 5.
The pair steps two down the list each tracked day from Dec 2 (`SUG_START`), so the names change daily even when nobody acts, and anyone who gets a note drops out.
Each name opens the brief and carries its Priority.
Hidden when nobody qualifies.

**The month calendar follows the open card** (Hemang, Dec 2, 2026): with the two-way card open, `drawCal` takes `{target: 2}` and a day → people map built from `twoWayOf`, so each tracked day is green at 2 or more new two-way conversations and red under it, with the count in the cell and the measure named in the calendar's title, summary and key; with any other card, or none, it is follow-ups against 10 as before.
The two-way calendar starts at Nov 2, when the sheet began.
Tests: spoke harness sections 18 and 19 (13 assertions, 114 pass), still outside the repo.

## Meetings split into online and in person

Meetings split into online and in person (Hemang, Dec 2, 2026: tracked on whether there is a Teams link, a Fireflies link or a location).
In "Who we spoke with" the Meetings card became two, online meetings and in-person meetings (`modeOf` in `spoke.js`): a join link on the Zoho meeting is online, a place on it is in person, a Fireflies recording is online, in that order, and with none of the three the meeting is **not known**: it is in neither count, both cards say "+N not known", and it is listed under its own heading below whichever list is open, so nothing is guessed into a bucket.
The signal comes from Zoho's `Venue` on Events, added to the `meetings` query; `classify_meeting_venue` in `fetch_zoho.py` turns it into `Meet_Mode` (online / in_person / null) and **never publishes a join link**, since a link lets anyone into the meeting; a place is kept (80 characters) only on a meeting with a contact linked, because the calendar also holds personal events.

**`b2b_cal` rows may now carry `mode` (online / in_person / null) and `place` (in person only, 80 characters, never a link, address or phone)** (the bot's change, built Dec 2, 2026 behind `publish_cal_place` in `cos_feed.config.json`, off until confirmed): `meetingsIn` copies them onto the Outlook entry, so a meeting seen only on a team calendar is counted by them; with the flag off they are absent and the meeting stays not known.
The same build adds dataset `b2b_coverage` (`{source, account, through}`, behind `publish_coverage`), which the page merges but does not read yet.
Spoke harness section 21b (2 assertions); and the meetings logged into Zoho by hand on Nov 30 have no Venue.
The 3-a-weekday panel on B2B Today still has no split.
Tests: spoke harness section 21 and the reworked section 15 (121 pass).

## Three rulings from the Dec 2, 2026 sales call

Three rulings from the Dec 2, 2026 sales call (Mack), built the same day at Hemang's instruction.

**A follow-up is any message our side sent, answered or not**: in `spoke.js` a note is outbound when the bot tagged it Reach out or Follow-up, and also when it is tagged Reply or Meeting but itself shows our side writing (an exact-message note carrying one of our messages, or a prose note whose narrative `kindOf` reads as sent).
This closes the undercount on `[Meeting]`-tagged asks recorded above and supersedes the Dec 1 rule that a Reply or Meeting note never counts; a held meeting's write-up, their message alone, and a note that is not a conversation still do not count.
The engine's `kind` is unchanged, so the two-way rule and the Meetings card read exactly as before.
Mack's 100 a day, 500 a week target from the same call was set aside (Hemang: ignore it), so the goal stays 10.

**A meeting counts once** whether it is in Zoho, on a team calendar, on a recording, or all three: `mtg_people`, `mt3_meetings` and `meetingsIn` already key on person and Central-time day, so nothing in the counting changed.

**Meetings not logged in Zoho moved to Quality Assurance**: the "Not in Zoho at all" tile is gone from Who to talk to next (Mack: a data issue for the tech team, not for whoever owns the partner), and `qa_checks` gained `c-mtg-notlogged`, Meeting held but not logged in Zoho, one row per B2B prospect with the days from `mtg_people.to_create`; low severity, so the clean score does not move.
`qa_checks` now takes `mtg_people` as an input, so `b2b-today.js` must stay loaded before `qa.js`.
The Mark Completed in Zoho tile stays where it was.
Tests: spoke harness 117 pass (the meeting case now expects the Meeting-tagged ask to count).

**The bot stops tagging** (Hemang, Dec 2, 2026: it will file the messages as written and the dashboard works the rest out).
Nothing depends on a tag any more: who wrote is read per message (`logOurs`, `ourDays`), so an untagged exact note is a follow-up when our side has a message in it; first message or follow-up comes from whether an earlier note exists on that person; a new two-way conversation is `firstTwoWay`, which never read tags for exact notes; and meeting talk is `aboutMeeting` on `parseNote` (`MEET_TALK` over the messages of an exact note or the narrative of a prose one: arranging, moving, "I have joined, are you joining"), which lets such a note join the calendar entry or recording for that person that day in the Meetings card.
It still never makes a meeting on its own.
An older note's tag is still honored.
One engine test added (94 pass).

## The 90-day sheet is on its way out

**The 90-day sheet is on its way out** (Hemang, Dec 2, 2026: within a few days every dependency on it goes, and everything is tracked through the Chief of Staff bot or other sources).
Build nothing new that reads it.
What still leans on it, all in `spoke.js` and none of it a live read: the two imports in `sheet.sealed.json` (`sheet_followups` through Dec 4, `sheet_twoway` through Dec 1), which only describe past days; the tracked-day calendar (`SHEET_OFF`, `isSheetDay`, the Nov 2 to Jan 29 range); the goals of 10 and 2; `TWO_START`; and wording on the page that names the sheet.
The campaign tracker's targets in `campaign90.js` are constants copied from the campaign goal sheet.
Removing the dependency means deciding whether the imported past days stay as frozen history, moving the tracked days and goals to plain constants with their own holiday list, and rewording.

**Extended through Dec 4, 2026** (Hemang, Dec 6, 2026: enter the Follow up B2B column date-wise, check it against B2B Today, remove duplicates): Dec 1–4 added as 93 entries (6, 33, 28, 26) after dropping two repeats typed twice on Dec 2 (Simran Bharat, Jim Gonzalez); a person on two different days stays on both.
Every name was resolved to a Zoho contact by hand (Luke Fire → Luke Fife, Vasudevan Srinivasan → Vasudevan S., Bernell → Bernell Ingram, first names matched to the person with a bot note that week), except Clint Wissinger and Fares Al Khouli, proposed as new contacts and awaiting approval in the bot.
Against the notes before the import, 71 of the 93 were already counted on their day; 22 were not: 16 had a bot note dated one to three days away (the bot dates by conversation, the team by the day they logged it) and 6 had no note within three days (Bernell Ingram on Dec 1; Jim Gonzalez, Zohar Tur, Yianni Karanasios, Luke Fife and Navya Reddy on Dec 2); each carries a `why` saying which.
The notes were the larger record those days (Dec 3: 90 people from notes against the sheet's 28), so the import only adds.
Built in `work/sheetfu2` in the scratch folder.

## Meeting goals in Who we spoke with

**Meeting goals in Who we spoke with** (Hemang, Dec 9, 2026): the online meetings card carries a goal of 2 a tracked day (`MEET_ON_TARGET`) and the in-person card 1 (`MEET_IN_TARGET`), drawn by `goalStat` like the first two cards, green at the goal and red under it, with the "+N not known" line kept under each; meetings come from calendars and recordings, so the goal applies on every tracked day up to yesterday, never waiting on the bot.
With either meetings card open the month calendar colors each tracked day by that kind of meeting against its goal (from `TWO_START`), as it does for follow-ups and two-way conversations.
A meeting whose kind is not known counts toward neither.

## People we talk with who are not in Zoho

**People we talk with who are not in Zoho** (Hemang, Dec 22, 2026; branch `not-in-zoho-preview`).
The Chief of Staff bot publishes `datasets.non_zoho_people` (`{v, max_messages, rows}`) in `cos.sealed.json`: people Mack or Shruti talk with on LinkedIn with no Zoho Contact or Lead, with why (`unmatched_reason`), close Zoho matches, counts and up to 50 messages.
`scripts/nonzoho.mjs` (tests `tests/nonzoho.test.mjs`) splits it in the lock step: dataset `non_zoho` (each message's time, direction and inbox only, in `DS_DEFAULTS`) in the core data, the words as lazy part `non_zoho_msgs`.

**Hemang's decision, overriding the Nov 3 rule for this list only: everything the bot sends is kept, personal and teammate rows and phone numbers included, for every login with all the data** (never role parts or the demo).

**Counting** (`spoke.js`, his answer: count toward the goals, marked not in Zoho): a LinkedIn message our side sent them is a follow-up on its Central-time day; their first reply after our first message is a new two-way conversation; rows the bot calls personal or teammate, company pages, and (for two-way) threads the bot cut to 50 messages never count; keyed by name so it joins a pending new contact of the same name.

**Card** `#b2-nz` (`artifact/nonzoho.js`, `nonzoho.css`; public site only, after `spoke.js`, left out of the demo): under Who we spoke with, collapsed; newest message from them first, sortable, Needs a reply when theirs is newer, reason chips, category and inbox filters (teammates hidden by default), close matches as Zoho links to choose from (never picked), company pages folded apart, the conversation in a dialog (theirs left, ours right, time CT and inbox), missing values read unknown.

**Add to Zoho** (his answer: one step, confirmed): a dialog prefilled with name, company, LinkedIn and email, the B2B tag ticked, Priority 5, CRM owner empty, all editable; backend kind `contact_create` (`backend/newcontact.js`, reusing Box Byte's duplicate search and Account lookup, now exported) searches Zoho for the same LinkedIn, full name or email first and refuses with the record id, creates the Account by exact name when missing, logs in `changes`, cannot be undone from here; any login that may change Zoho.
Tests: 3 unit + 1 backend (531 pass); `/tmp/zc/t-nz.cjs` 33 Playwright on the locked synthetic build (`SE=1 NZ=1`).

## Not in Zoho, checked against the exports; Link and Dismiss

**Not in Zoho, checked against the exports; Link and Dismiss** (Hemang, Dec 22, 2026; branch `nz-link-preview`).
The bot's first list (84 rows) was checked against Mack's and Shruti's LinkedIn exports of Dec 21: the 34 rows marked No Zoho record matched the exports' counts and dates exactly, and of 441 other people with messages since Dec 1 every one was already in Zoho; but the 49 rows the bot marks `not_in_zoho_when_seen` carry the time the bot saw them, not a message time (Mack's 45 read Dec 2 or 3 while their last messages were Nov 10 to 30; Shruti's 4 read Dec 18 while theirs were 2017 to 2022).
So those rows **never count** in Who we spoke with (`nzCounts` in `spoke.js`), are never flagged Needs a reply, and their dates read "Bot saw …".

**The LinkedIn profile** shows on each row and in the dialog: the bot's, else the one connection with exactly that name in `mack_network` or `shruti_network`, said so (`profileOf`).

**Link to existing contact** (his answers: LinkedIn, plus email and phone only into empty fields, never overwrite): change kind `contact_link` (`linkContact`, `undoLink` in `backend/newcontact.js`), any login that may change Zoho; the dialog searches `qa_contact_rows` (the bot's close matches first), shows what will be written, and writes only on Link in Zoho.
The backend rereads the contact and refuses a different LinkedIn already there (`linkedin_differs`), a profile already on another contact (naming it), and a link with nothing to write; email goes to the first empty of Email, Additional Email 1, Additional Email 2, phone to Phone else Mobile.
Logged in `changes`; Undo empties exactly the fields it filled, only while Zoho still holds them.

**Dismiss**: mark kind `nz_dismiss` (ref the bot's 16-hex key) in `backend/marks.js`, shared, logged, set by a login that may change Zoho; a dismissed person leaves the list for everyone and is listed under Dismissed with who, when and Restore; their messages still count as follow-ups.
Tests: 1 backend test (532 pass); `/tmp/zc/t-nz.cjs` 41 Playwright checks (outside the repo).

**Already in Zoho under another name** (Dec 22, 2026, from a contact whose booking had written the meeting’s title into the last name): a row whose LinkedIn profile Zoho already holds shows In Zoho as <that name> with a link and asks for the name to be corrected in Zoho, since the bot matches these rows by name; on the live list there were 3 that day and 6 on Dec 23.
Such rows now leave the list and its counts by themselves (Hemang: why is it shown if the same LinkedIn is present?) and sit in a fold, Already in Zoho by LinkedIn profile, with the name to correct.
The link dialog disables Link in Zoho when there is nothing to write and says why.

**Merged to `main` on Dec 23, 2026 at 14:21 UTC (`ca7032d`; Hemang: "Sure").**
On the live page the list went from 88 rows to 79 people and 1 company page, with 8 in the fold (two more than counted that afternoon, because the refreshed connections gave two more rows a profile).
For those two the fold asked for the wrong thing: Zoho had the name right and LinkedIn carried an emoji, a nickname in quotes or letters after it, yet the text proposed the whole LinkedIn line as the correction.
Fixed on branch `nz-name-advice`: `realName` takes the person's plain name out of a LinkedIn display name (emoji, nicknames, brackets, a tagline, middle initials, degrees and trailing capitals left out) and is the only thing a correction proposes, and `nameGap` says which side is off, so a name Zoho already has right, or one LinkedIn cuts to an initial, reads nothing to correct.
Run over the eight real rows: six to correct, two not.

**Merged to `main` on Dec 23, 2026 at 14:44 UTC (`06f0860`; Hemang: "Yes")**, and at the same go-ahead the six were corrected in Zoho through the connector: First Name and Last Name only, checked against both LinkedIn exports by profile, reread before and after, with tags, Priority, owner, company and Relationship Type unchanged.
On the live page all six now read the same name on both sides and the other two read nothing to correct; no rename created a second contact of the same name.
The six leave the list by themselves once the bot reads the new names from Zoho.
