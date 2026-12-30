# My day, each person's tasks, and I sent it

Files: `artifact/myday.js`, `artifact/myday.css`, `artifact/day-list.js`, `artifact/day-list.css`, `artifact/marks.js`, `artifact/marks.css`, `artifact/ops.js`, `artifact/ops.css`, `artifact/phone.js`, `artifact/phone.css`, `backend/marks.js`, `backend/work.js`, `scripts/ops_scan.mjs`, `scripts/ops_rules.mjs`, `scripts/ops_team.json`, `jobs/ops-scan.yml`

Tests: `tests/myday.test.mjs`, `tests/day-list.test.mjs`, `tests/marks.test.mjs`, `tests/ops-rules.test.mjs`, `tests/ops-view.test.mjs`, `tests/round2-backend.test.mjs`, `tests/phone.test.mjs`

**How it stands** (Dec 27, 2026)

- My day has no rule of its own for who is owed what: it reads the lists the other tabs work out, for one person. In order: what got done this week, the day's meetings, about seven things for today, and everything else folded under them.
- The seven are picked once a day on that device and stay the same until the next, so there is an end to reach. Something that is no longer open on any list counts as done.
- A row stands on the page of whoever has to act (`doerOf` in `follow-rank.js`), not on the CRM owner's. Messages to send next and records to fix still go by the CRM owner.
- A mark (`backend/marks.js`) is a decision Zoho has no field for: I sent it, did or did not take place, not needed, dismissed. Shared by everyone, logged, never written to Zoho. On a device that is signed in they are asked for early, and the first drawing waits up to 0.4 seconds for them ([The session is checked while the page loads](logins-and-roles.md#the-session-is-checked-while-the-page-loads)).
- Tasks come from the hourly scan (`ops_scan.mjs`), and each person is handed only their own. Who gets which list is in `scripts/ops_team.json`, which holds the ids of their chats and Jira accounts only as hashes.
- Jira is not connected: its secrets are not set.
- On a phone every table restacks one block a row (`phone.js`); `data-nostack` leaves one alone.

**Also changed by**

- [Money](deals-and-targets.md#money)
- [Sales Engine call, Dec 9, 2026: the other four changes](rounds.md#sales-engine-call-dec-9-2026-the-other-four-changes)
- [Meetings for everyone, and Possibly missed](follow-up-lists.md#meetings-for-everyone-and-possibly-missed)
- [Roles, and each login's own part of the data](logins-and-roles.md#roles-and-each-logins-own-part-of-the-data)
- [Who is in the wrong Priority](b2b-tab.md#who-is-in-the-wrong-priority) (a mark of its own, `prio_ok`)
- [A free demo on the visitor's own process](free-demo.md#a-free-demo-on-the-visitors-own-process): one line on My day while somebody who tried it is in no Zoho record

Oldest first below; where two entries disagree, the newer one stands.

## My day, "I sent it" and Path to target

**My day, "I sent it" and Path to target** (Hemang, Dec 10, 2026, items 1 to 3 of that day's review; built on branch `myday-preview`).

**Merged to `main` on Dec 10, 2026 at 03:00 UTC** (Hemang saw the screenshots from the synthetic build and said to go ahead).
The site build and the backend deploy both passed (the Worker's check answered on `/prefs` and `/marks`), and the live page was checked in Chrome as a remembered device signed in as Himanshu, read-only: it opened on My day with no address hash and no page error, on Everyone because he owns nobody (100 owed, 4 meetings today, 862 to message next, 122 fixes), the opening-tab select listed 17 tabs, `GET /prefs` answered with nothing saved, the I sent it control sat on all 20 rows shown, Path to target stood above the 90-day card on Deals with the same figures as before ($5,200 of $82,500, 37 working days), and Founder Network Today showed 2 We owe a step rows, which had never fired before the priority fix.
No mark or setting has been saved by Claude against the real backend.
Seen on the way, a Zoho matter and not the page's: two of the four meetings that day were on Contacts created that day with no campaign, owner or LinkedIn, one of them carrying the same name as an existing B2B contact with a meeting half an hour later, so a booking had made a second record for a person Zoho already held.

*My day* (`artifact/myday.js`, `myday.css`; **public passcode-locked site only**; tab `myday`, first in the tab row, section `#myday` with `#md-root`; script after `target.js`, stylesheets linked in the section): one person's day from the lists the page already works out, never a new rule.
Pure rules `dayOf` (`window.CC_MYDAY`, `module.exports`; `tests/myday.test.mjs`).

**Whose day** is the CRM owner (Assigned): it opens on the signed-in person (`CC_OWNER_DEFAULT`), on Everyone for someone who owns nobody, and chips switch to anyone (each chip's number is what that person owes); the choice lasts the visit.
Cards: **Meetings today** (today's rows of `CC_UPCOMING.build()`, now exported by `upcoming.js`; the owner's people, others folded; a Meeting brief button opens the three-minute brief under the row); **We owe**, one row per person under the most pressing thing, the rest riding in `also`: the B2B follow-up order's Reply owed band (`CC_FOLLOW_VIEW.people()`), Founder Network Today's commitments except Prepare (`CC_FN_DAY.model().queue.commits`), open Reply items of Today's queue (`b2b_queue`, `b2b_li_queue`, minus what `CC_WA_CLEAR` says is done; since Dec 23, 2026 `CC_B2B_QUEUE().open`), and a step a live conversation note says is ours at urgent or soon (`CC_NOTES.actionItems`; never Do Not Contact, our own team or Priority 9/11); replies newest first, then steps oldest first; **Message next**: the B2B order's Ready band and Founder Network Today's next moves in one list by score (B2B first on a tie), nobody already in We owe, 10 rows then Show all, with a line counting who is resting, booked or held; **Path to target**; **Fix in Zoho** (folded: Founder Network Today's fixes, the queue's Close in Zoho and Update Zoho items, meetings to mark Completed for Priority 1, 3 and 99), each name opening the brief, where the confirmed Change in Zoho steps are.
Every row carries a campaign label in its tab's own color (`campOf`: the B2B tag wins, then Founder Network, ICP, Medical Courier), the name opens the brief, and Reply / Message / Details opens the daily suggested message under the row in a `textarea.cc-fu-ta` so Ask Claude revises it and the team's edit is shared.

**Founder Network without opening its tab**: `fn-today.js` exports `window.CC_FN_DAY` `{model, feed, loadFeed, draftOf}` (the same `T.build`, scope Founder Network only, every role, memoized per data, history and sent marks); My day asks for it 40 ms after its first paint, and, only when the chosen person has Founder Network rows, starts the bot's full history 2.5 s later (`cc-fn-feed` says when it landed; `fn-today.js` then draws only if its own tab is open, else marks itself stale).
Until it lands the card says a Founder Network reply by email may be missing or read the wrong way round.
Checked on a locked build with a sealed month-cut feed: an owner with no Founder Network people fetched the data file and nothing else; Everyone fetched the feed in the background with Founder Network Today never drawn.

**The opening tab** is each person's choice, saved against the login: `backend/prefs.js` (D1 table `prefs` `user, key, value, at`; `GET /prefs`, `POST /prefs {key: 'start_tab', value}`; any named login, never the shared one; a value is a tab id by pattern; empty clears; `/me` carries `prefs`), mirrored on the device in `cc-start-tab-v1` so it applies before anything is drawn.
`signIn` in `site/index.html` now dispatches `cc-signin` before the data is handed to the page, and `dash.showTab(id)` shows a tab without writing the address.
Order: an address that names a tab wins; then a tab the person has clicked; then the saved tab; then My day for a named login.
The shared passcode keeps Overview and is told to sign in to choose.
A select in My day's header (The dashboard opens on) saves it; choosing My day clears the row.

*"I sent it"* (kind `sent` in `backend/marks.js`, ref `<Zoho contact id>|<Central-time day>`, note = the channel, one of LinkedIn, Email, WhatsApp, Call, Text, In person, Other; only the last `SENT_BACK` = 7 days; only a named login in `CHANGE_ALLOW`; `GET /marks` adds `channels` and `sent_back` and stops listing sent marks older than 120 days).

**Never a Zoho note** (Hemang: Zoho's record of a conversation comes from the source itself, through the bot) and never the words, only who, the day and the channel.
`marks.js` exports `window.CC_SENT` `{of, on, all, rev, can, set, clear, control}`: a mark made on the day it names carries its own time (`exact`), one made for an earlier day stands at the end of that Central-time day.
The control (button, then a small picker of day and channel, then who marked it and Undo for marks of today or yesterday) mounts under every suggested message (`textarea.cc-ft-ta`, `textarea.cc-fu-ta` with `data-zid`) and in any element with `data-sent-zid` (My day rows, the contact brief's draft actions); `data-sent` on a textarea opts it out.
Read by: the B2B follow-up order (`follow.js`: our last message, so a reply owed clears and the person rests 24 hours; the list's memo follows `CC_SENT.rev()`), Today's queue (`CC_WA_CLEAR` falls back to `F.sentClear`, new in `follow-rank.js`, both replaced on Dec 23, 2026; the Done pill reads the channel, marked sent), Who we spoke with (`itemsOf` takes a fourth argument: a B2B person marked on a tracked day is a follow-up that day, shown as marked sent with no note yet, and a marked day counts as written up so it carries the goal of 10), the 45-day quiet list (`p3quiet.js`), Founder Network Today (`indexes().sent`, a touch from our side through `d.sent_marks`) and the contact brief (`b.sent`: a wait older than the mark is answered; its draft fold now stays open across a redraw, `draftOpen`).
Not read by: the Priority 3 two-way card, the meetings cards, Mack's Network, the classic Founder Network views.

*Path to target* (`artifact/target.js`, `target.css`; pure `pathOf`, `window.CC_TARGET`, `tests/target.test.mjs`; one listener per tab): a card in My day's slot `#md-target` and on the Deals tab above the 90-day card (`#cc-tg-deals`): closed of the target, still needed, working days left, the weekly rate that implies, what the open client deals carry and how many have no Amount; each campaign track's need against its own open deals, the shortfall, and how many more deals that is at the goal sheet's own average ($20,000 Referral Business, $7,500 Founder Network); Direct apart; then, as counts and never dollars, needs voiced with no open deal in the last 90 days (`deal_signals`, uncovered) and partner meetings held and booked this week against 3 a weekday (`mt3_meetings`, Do Not Contact left out).
Its state is Not in reach yet whenever a campaign track cannot cover its own number, whatever Direct carries.

**Found on the way and fixed**: Founder Network Today compared a note's priority with `Urgent` and `Soon` while the notes engine returns `urgent` and `soon`, so the queue's We owe a step commitment had never fired since it was written; it does now (test added), which adds rows to Founder Network Today's We owe on the next build that carries this branch.

**A step-in is Mack's own row** (`STEP_IN_OWNER`): Founder Network Today's Step in commitments are about people Shruti works in the B2B campaign, so on My day they are listed for Mack whoever the CRM owner is, under their own key, and never merge with or displace the B2B owner's row for that person.

**Checked on the live data** (Dec 9, 2026, evening Central; the branch's `myday.js`, `target.js` and `fn-today.js` evaluated inside the live page in Chrome, read-only, nothing saved): Everyone 100 owed (33 replies: 24 B2B, 9 Founder Network; 16 step-ins; 44 steps from conversation notes; 4 promises; 2 follow-ups; 1 task), 862 to message next (538 B2B, 324 Founder Network), 122 fixes, 2 meetings; Mack 86 owed, 589 next, 114 fixes; Shruti 11 owed (5 replies, 6 steps), 267 next, 8 fixes; nobody listed twice, no Do Not Contact record named.
Path to target matched the page's own figures: $5,200 of $82,500, 37 working days, Referral Business $39,800 short (2 more deals at $20,000), Founder Network covered by its open deals, $264,150 open across 36 deals of which 28 have no Amount, 46 needs from 17 people with no open deal, partner meetings 4 held and 6 booked of 15.

**Cost, measured there**: `dayOf` 12 ms; Founder Network's model 1.5 s the first time (382 people), and 2.4 s again when the full history lands, both on the main thread after My day has drawn.
That is the price of listing Founder Network on the opening tab; the B2B rows are on screen before either.

*The digest* for Mack is a spec only, `scripts/cos_day_digest_spec.md` (the page sends nothing and the bot's repository is not changed from here): content, times and the two ways to supply it are open decisions for Hemang.
Tests: `tests/prefs.test.mjs` (2), `tests/myday.test.mjs` (5), `tests/target.test.mjs` (4), 2 added to `tests/marks.test.mjs`, 2 to `tests/follow-rank.test.mjs`, 2 to `tests/fn-today.test.mjs` (283 pass in all); outside the repo, `/tmp/zc/t-md.cjs` (49 Playwright assertions on the locked synthetic build with the real Worker code, `SE=1 MD=1 bash rebuild.sh lock`: the opening tab for a named login, a new device, an address with a hash and the shared passcode; the lists; the draft with Ask Claude; marking, the mark's row, nothing written to Zoho, the B2B order, Who we spoke with, the brief and Undo; someone who owns nobody; a look-only login), with the earlier suites rerun unchanged (73, 32, 11, 53, 25, 4, 51, 38; `/tmp/zc/t-se2.cjs` gives main's own 5 of 12 in the evening Central time) and `/tmp/eq/eq.cjs` reading every tab the same on `main` and the branch except Deals, which gains the card.
`backend.yml` creates the `prefs` table and checks that `/prefs` answers.
Undo: drop `myday.js`, `myday.css`, `target.js`, `target.css`, the tab button and the section; the sent mark is inert without `marks.js`.

## Round 2: each person's own tasks, the finance mail, finished projects and the legal history

**Round 2: each person's own tasks, the finance mail, finished projects and the legal history** (Hemang, Dec 11, 2026: "Sure and go ahead with Round 2", then his answers: Marketing's and Legal's My day is their tasks only, Accounting's is tasks plus what falls due in the next few days; tasks come from Jira, WhatsApp and meetings, calls included for Bilal; a project that looks finished gets a No, it's not finished answer that asks why; anyone with Legal review can archive a document, and there is no permanent delete (archive-only, confirmed Dec 12, 2026); the laptop feed may pass finance and e-signature mail to the hourly job; built on branch `round2-preview`).

**Supersedes** the Roles entry's Legal section on My day (Legal's work is now one task list and Proposals out is gone), and the Legal review rule that nothing is kept (Hemang reversed it: reviews are kept, sealed, for everyone with Legal review).

**The feed** (`scripts/cos_feed.mjs`): since Dec 11, 2026 the repo copy is the copy that runs (sha256 `034512ea…`, 73,750 bytes, checked against `C:\cos-dashboard-feed\cos_feed.mjs` on the laptop the same night); it had been stale since Nov 3.
Settings that name phone numbers live only in the laptop's `cos_feed.config.json`: `private_chats` (chat keys that never leave the bot; the build stops when the list is missing) and `person_aliases` (`{ "<from id>": "<to id>" }`, the same person under two records in the bot).
New: `feed.chat_names` (WhatsApp chat names by item key) and `inbox.sealed.json`, the automated finance and e-signature mail the feed otherwise leaves out: from billing, banking, tax and signing services by sender domain (`INBOX_FIN`, `INBOX_SIGN`) or by subject words (`INBOX_SUBJECT`), never payroll or pay (`INBOX_PAY` domains and `INBOX_PAY_WORDS` in the subject, the first 1,500 characters or an attachment), never sign-in codes, newsletters or recruiting mail that says contract in the job sense, never meal or ride receipts or Jira mail; one copy per message; text cut at 8,000 characters, attachment text at 20,000.
It is pushed to the orphan `inbox-snapshot` branch only when it changes, and only the hourly ops job opens it: the site build never copies it.

**The job** (`scripts/ops_scan.mjs`, pure rules in `scripts/ops_rules.mjs`, `jobs/ops-scan.yml`, every hour at :45 from `main`, Node 22): reads `fetch_zoho.py --set ops` (deals, Zoho Sign documents, people's names, titles and companies, conversation notes; no WhatsApp notes), the sealed `cos` and `inbox` files and its own cache (`ops_state`), and works out five things.

**Tasks** for each person in `scripts/ops_team.json`: what their WhatsApp chats show was asked of them or what they said they would do, the commitments the Chief of Staff bot found on their calls, and their Jira issues in projects TT, QT and CAN when the `JIRA_EMAIL` and `JIRA_API_TOKEN` secrets are set (not known on Dec 11; without them My day says Jira is not connected).

**Finance**: bills to pay, payments received and tax notices; employee and contractor pay is never listed.

**Legal**: open legal items from that mail, the team's email threads about agreements and the legal chat, each with a suggested priority.

**Finished**: signed client deals whose client's recent messages read as if the work is done, so no invoice goes out before the team confirms (`deal_finished`, with the client's words in `deal_finished_ev`).

**Reviews**: every agreement that arrives as an attachment is reviewed once with the legal review's own prompt (`backend/legal.js`) and what Zoho holds on the sender, and stored through `POST /legal/auto` with the job's proof (`x-cc-job` = `jobAuthOf(root)`), where it waits for a person to sign it off.
A model answer that quotes a record is kept only where the quote is in that record.
Only what changed goes back to the model (content hashes), at most `OPS_MAX_CALLS` = 40 calls a run and `OPS_MAX_CALLS_DAY` = 300 a Central-time day, `OPS_MAX_REVIEWS` = 2 reviews a run and `OPS_MAX_REVIEWS_DAY` = 12 a day, newest first, the rest carried to the next hour; the retry with the thinking off counts toward the cap; model `OPS_MODEL`, else `DEAL_SIGNALS_MODEL`, else `claude-sonnet-5-5`.
Due dates go through `dueDay`: a plain day, or a timestamp at midnight UTC, is that day; anything else is its Central-time day (a call commitment due `2026-12-12T00:00:00Z` had read as Dec 11).
The result is sealed onto the orphan `ops-snapshot` branch (`ops.sealed.json`: `ops_tasks`, `acct_inbox`, `legal_items`, `deal_finished`, `deal_finished_ev`, `ops_run`; and `ops_state.sealed.json`), and the site build is started only when something changed.

**The team file** (`scripts/ops_team.json`): per person the name shown, the login names that get the list (a login must be named one of them, letter case and accents aside, so Bilal signs in as Bilal), and their bot person ids and Jira account ids stored only as the first 16 hex of sha256(`cc-ops-team|` + id), so the public repo carries no internal id or phone number; Bilal, Vansh, Divya and Devjet on Dec 11.

**Each person's own part** (`lock_site.mjs`; `tasksPart`, `personSlug` in `backend/scope.js`; `tasksIdOf` in `lock_kdf.mjs`): the build writes one part per login name in the team file, an empty list included, so no tasks reads apart from not scanned: `p-tasks-<16 hex>.<hash>.bin`, listed in the header under `tasks-` plus the first 16 hex of sha256 of its key, so the header names nobody, under `HMAC(data key, 'cc-part-key-v1|tasks-<slug>')`, holding `{__SEALED__: {datasets: {my_tasks, ops_run}}}` with `ops_run` trimmed to its time and Jira state.
`ops_tasks` itself is never in the whole bundle, so a full login (Hemang, Mack) receives only their own tasks too.
Every named login is handed its own task key besides `key` or `keys` (`keysFor` in `backend/logins.js`); the page works the part out from the key (`taskPartId`) and sets `window.CC_TASKS {held, scanned}`.
Role parts gain the ops lists (`PART_SEALED` in `scripts/data_parts.mjs`): accounting `acct_inbox`, `deal_finished`, `ops_run`; legal `legal_items`, `ops_run`; `deal_finished_ev` is in the whole bundle only, so the accountant sees the conclusion and never the messages.

**Marketing role** (`ROLES`, `ROLE_PARTS.marketing = []`): on its own, nothing but the person's task part.

**Backend** (`backend/work.js`; D1 `work_ticks`, `work_tick_log`, `deal_checks`): `GET /work/ticks?kind=task|fin|legal`, `POST /work/ticks {kind, key, done}`: a task (key `<owner>|<task key>`) by its owner or a manager, a finance item by the Accounting role or a manager holding the accounting data, a legal item by anyone with Legal review; a Jira issue is never ticked here, its status comes from Jira.
`GET` and `POST /deal-checks {deal_id, verdict: finished|not_finished|clear, reason}`: the Accounting role or a manager answers, the answer says who, and a later flag from newer messages asks again.
Never the shared login or the deploy check; every tick and answer logged; none of it touches Zoho.

**Work Completed** (`backend/zoho.js` kind `deal_stage`, `stageMoves: {'Work Completed': ['Closed']}`): the one stage move offered, from Closed only, written by display name with the older name tried once (`putField`, `STAGE_ALIAS`), for a login that may change Zoho, confirmed and logged like every change.

**The legal history** (`backend/legal_history.js`; D1 `legal_docs`, `legal_versions`, `legal_log`; `GET /legal/history`, `GET /legal/doc?id=`, `POST /legal/save`, `POST /legal/doc/<archive|restore|signoff|reopen>`): a document is a thread of versions; its name, sender, notes, text and review are gzipped and sealed together with AES-256-GCM (a `g1.` envelope) under a key worked out one way from the backend's root (`rootKey`), so the database holds nothing readable but the score, band and counts by severity.
A review a person ran is signed off when kept; one the job made waits for sign-off.
Nothing is deleted: anyone with Legal review archives and restores.
`POST /legal` takes `prev` (up to 30 earlier asks, so the review reports what happened to each) and `records` (up to 60,000 characters of what Zoho holds on the sender, through `CC_ASK.personPack`; full logins only, refused with 403 otherwise); a review sent without either gets exactly the prompt it got before.

**Page.** `artifact/ops.js` and `ops.css` (public site only; copied by the workflow, gitignored in `site/`; script after `roleday.js` and before `myday.js`, stylesheet in the `#myday` and `#acct` sections): **Your tasks** (`#md-tasks-card`) first on My day for anyone holding a task list or the Marketing, Legal or Accounting role: Today, This week, Backlog, Older with nothing since (45+ days), Done, with chips by source; each item says where it came from and quotes it; Done (Paid for a bill) ticks it for everyone with who and when, and Undo; a Jira issue opens in Jira.
Legal's list holds reviews waiting for sign-off (Open the review), the open legal items, documents out for signature (late first), declined or expired agreements never sent again, and signed deals with no contract on record.
Accounting's holds bills, tax notices and the finished questions, and the month-end joins it five days before the 1st (a line until then); the roleday card beside it is Billing, the month rows having moved to the list and to the Accounting tab's checklist.

**Does this project look finished?** (`#md-finished-card`) on a manager's sales day: Finished, Finished: move it to Work Completed in Zoho (when the login may change Zoho), and No, it's not finished, which asks why; What the client said opens the evidence.

**The Accounting tab** adds Finance mail (`#acct-inbox-card`: To pay, soonest first, with Paid; Payments received, with Recorded; Other finance mail; Done) and Projects that may be finished (`#acct-finished-card`, the conclusion only, and the answers with who gave them).
`artifact/legal.js`: **Reviewed documents** (`#lg-history`, inside `#lg-root`, so the activity log records nothing there): Waiting for sign-off, Reviewed, Archived, a search, and per document Open, Sign off, New version, Archive, Reopen and Restore; a stored review opens with its versions; Upload a new version carries our earlier asks and the result shows Our asks on the version before (accepted, partly accepted, not taken up, not reported); a finished review is kept automatically and a review cut short is not; with a sender picked from Zoho, their records go with the review when the box is ticked.
`artifact/users.js`: the Marketing role, and the data line names the task list and the ops lists.

**Checks**: unit tests 371 pass (`tests/ops-rules.test.mjs` 13, `tests/ops-view.test.mjs` 7, `tests/round2-backend.test.mjs` 7, `tests/lock-site.test.mjs` 8, `tests/legal.test.mjs` 19); `backend.yml` runs `round2-backend` and checks that `/legal/history`, `/work/ticks` and `/deal-checks` refuse the deploy check and `/legal/auto-keys` a wrong proof.
Outside the repo: the real job against a mock API on sealed synthetic inputs (`/tmp/ops`: 10 model calls matching 10 requests, a rerun with nothing changed making none, no address or phone number in any model input, the auto review carrying the job's proof); `/tmp/r2/t-r2.cjs` (75 Playwright assertions on the locked synthetic build with the real Worker code, `SE=1 MD=1 RL=1 OPS=1 bash rebuild.sh lock`: Bilal downloads only his own task part, Hemang's finished question and Work Completed button, Lee's list, sign-off, new version and archive, Ada's list, finance mail and conclusion-only flags, refused routes never asked, no page errors), with screenshots in light and dark (`SHOTS=1`, `shots-dark.cjs`); and every earlier suite: 73, 32, 11, 44, 40, 9, 65, `t-roles` 90 (moved to the new My day), `t-lg` 45 (now checks that a finished review is kept sealed), `t-own` 29, 25, 4, 51, 16, 53, `t-md` main's own 48 of 49, `/tmp/ld` 41 (its old-format check now builds from the commit before the Logins round, and a new check opens this build's lock with the page `main` serves, as a cached page will in the minutes after the deploy), and every tab reads the same as `main` on the same data.

**Decided**: the legal history stays archive-only (Hemang, Dec 12, 2026: "Keep it archive only"); a permanent delete for managers was offered and declined, so nothing in it is ever deleted.

**Open**: Sales logins see no task list unless they are in the team file; Vansh and Divya need the Legal review permission on the Logins screen to see the history and sign off; the Telegram marketing group is not a source; Round 3 is Zoho Books, TimeStation, sending through Zoho Sign and the accounting sheet.

**Deploy**: merging runs `backend.yml` (the new tables) and `refresh.yml`; the first ops scan runs at the next :45 from `main`, and until it pushes `ops-snapshot` My day says the hourly scan has not reached the dashboard yet.

**Merged to `main` on Dec 11, 2026 at 19:50 UTC (`e4a25cb`; Hemang: "Yes push it").**
The backend deploy's check failed once at `/work/ticks` with 404 while `/health` already named the new commit: the same rollout race as at `/acct/ticks` earlier that day, which the `build` check narrows but does not close.
Run again, it passed every check, the new routes refusing the deploy check with 403 and `/legal/auto-keys` a wrong proof with 401.
The site build locked format 3 for epoch 1 with no task parts, since `ops-snapshot` did not exist yet.
The first scan, started by hand at 19:54 UTC, worked out 87 pieces with 40 model calls and none failed (tasks for 3 of the team file's login names, finance 6, legal 17, finished 0, 2 reviews made and 2 left waiting), but sealing refused the empty `deal_finished` list, so nothing was published and its cache was not kept; the 2 reviews it had already stored in the backend stood.
Fixed in `0874484`, pushed at 20:14 UTC (Hemang: "Yes go ahead"): `scripts/seal.mjs` takes `name?=` for a list that may rightly be empty (see its Layout entry; unit tests 373).
The second scan, started by hand on the fix, sealed and pushed `ops-snapshot` in 2m58s: the same 87 pieces and 40 calls with 47 carried to the next hour, 59 tasks for 3 login names, Jira not connected, finance 6, legal 19, finished 0, and the 2 waiting reviews made (the first run's 2 were skipped through `/legal/auto-keys`).
The build it started locked 4 task lists (59 tasks), the accounting part with `acct_inbox` 6 and the legal part with `legal_items` 19, and deployed.
The live page (Chrome, a remembered device signed in as Himanshu, looking only) carried the build of 20:17 UTC: Finance mail read 0 bills or tax notices open, 2 payments received to record and 4 other finance mail, last scanned at 2:14 PM CT; Projects that may be finished read none; Legal review's Waiting for sign-off held 4 documents, none listed twice; `CC_TASKS` was `{held: false, scanned: true}`, since Himanshu is not in the team file and gets no Your tasks card; no console errors on a fresh load.
All 4 automatic reviews so far came from completed or signed e-signature notices, so each reviewed an agreement already executed.

## My day and the phone

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**My day and the phone.** Today's meetings, then who we owe, then the person's own tasks (today's five, the rest a button away; Keep them on top is remembered on the device).
`artifact/phone.js`, `phone.css`: at 720 px and under every table restacks, one block a row, the person first, the buttons last; `data-nostack` opts a table out.

## My day is a list one person can finish

**My day is a list one person can finish** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*Why*: the page opened with 82 people owed, 556 to message and 263 records to fix. A list nobody can finish is one nobody starts, and it says nothing about what to do first.

*The seven* (`day-list.js`; pure rules in `CC_DAY_RULES`):

- First up to three replies, two of the person's own tasks, one thing we said we would do and one new message, so a day is never all of one kind. Then whatever is left: replies, tasks, steps and promises, questions left open, older ones of those, messages. Newest first in each, nothing older than 14 days before something newer.
- One line per person. What else is open with them is said under it ("Also open").
- The picks are kept on the device by id for that Central-time day (`cc-md-today-v1`: ids and dates, never a name or a word). They are made only once every list has loaded, 12 seconds at most, and until then the folded lists show no count: on the live data one climbed from 2 to 13 while the page was read.
- With nothing open for somebody it says so and offers everyone's.
- Gone from the lists is done, whoever did it and however: a message the bot read, I sent it, No answer needed, a tick. Someone who writes after the list was made is added at the top, marked New. Not today takes a line off until tomorrow. With everything done it offers five more.

*The rest of the page*, in this order:

- One line on what got done: how many people were written to, how many we heard from and how many had a meeting with us, this week, or last week on a Monday and a Tuesday. People, not messages (`week_done`, [Whose message it was, and the week in two numbers](chief-of-staff-feed.md#whose-message-it-was-and-the-week-in-two-numbers)). For Mack and Everyone, the Founder Network's weekly goals that are met.
- Meetings today, the ones that are over folded.
- The seven.
- Folded, each with its count: more replies and steps, the person's own tasks (what is due today stays in sight for Legal and Accounting), Possibly missed (only what this person has to do about, and gone when there is nothing), message next, gone quiet, more than a month old. What is open stays open on that device (`cc-md-folds-v1`).
- Path to target, with the detail behind a button, and the line on where the sale is held back.
- Fix in Zoho, folded.
- How the page is put together, and the tab the dashboard opens on, at the foot.

*Other rules that changed*:

- The names on top no longer carry a count, and the signed-in person's reads Mine. A number beside a colleague's name is a score.
- Someone who stopped answering in the B2B campaign and could use a word from Mack (Step in) is under Gone quiet, not under what we owe. It is their turn, not ours. How long they have been quiet counts from the last word either way, so it no longer reads 3,099 days for somebody who never wrote back.
- Anything owed for more than 30 days (`OLD_DAYS`) moves to its own list, with Not needed for what no longer stands.
- A next move that is a change to a record (open an agreement deal, set a role, confirm an advisor: `DESK`) is under Fix in Zoho, not among the people to message.
- A task says Late or Due today. The urgency the scan reads into a task shows only on the legal list. The button under the tasks opens as many as it says.
- The message box opens the chat with the words copied, then asks whether it went out, as on Wishes.

*Replaces*: "Keep my tasks at the top" (the folded tasks stay open once opened), the counts on the names, the chips that jumped to each list, and the line that put We owe before the person's tasks.

*Checked*: 12 unit tests for the list and 11 for My day; the page on made-up data as Hemang, Shruti and Devjet, light, dark and on a phone; the branch on the live data, looking only, for each person on it.

*Not known*: whether seven is the right number (`SET.n`).

**Undo**: drop `day-list.js` and `day-list.css` from `refresh.yml`, `.gitignore` and `site/index.html`, and My day shows its lists without the card. To go back whole, revert the merge.
