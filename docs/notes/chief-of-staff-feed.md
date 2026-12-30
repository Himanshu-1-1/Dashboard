# The Chief of Staff feed

Files: `scripts/cos_feed.mjs`, `scripts/cos_feed_run.vbs`, `scripts/cos_feed_setup.ps1`, `scripts/mail_words.mjs`, `scripts/feed_derive.mjs`, `scripts/scrub_rules.mjs`, `scripts/compare_sources.py`, `scripts/b2b_mail.py`, `scripts/b2b_cal.py`, `scripts/b2b_cal_task.md`, `scripts/cos_fn_report_spec.md`, `scripts/cos_day_digest_spec.md`, `artifact/cos.js`, `artifact/cos.css`

Tests: `tests/one-person.test.mjs`, `tests/li-chat.test.mjs`, `tests/feed-tidy.test.mjs`, `tests/feed-derive.test.mjs`, `tests/scrub-rules.test.mjs`, `tests/cos-feed-pending.test.mjs`, `tests/cos-feed-place.test.mjs`

**How it stands** (Dec 29, 2026)

- Anything that opens the history goes through `openFeed` (`integration/open.mjs`) with the full list of Zoho contacts: one record per person, LinkedIn chats a message at a time, who really sent each item. Those steps are part of the integration layer since Dec 29, 2026 ([A system between the sources and the dashboard](integration-layer.md#a-system-between-the-sources-and-the-dashboard)).
- Who wrote an item is its `sender`, never the direction of a mailbox: our own email lands as inbound in every other team mailbox.
- `cos_feed.mjs` runs every hour on Hemang's laptop from `C:\cos-dashboard-feed`. The copy here is the one to change: try it with `--dry-run` on a copy of the bot's database, copy it over, and compare the two by hash. Installing it needs his yes.
- A second record of someone, under another mailbox, joins the first by their phone, by their full name with the same mailbox name at the same firm, or by their full name at an email domain that is theirs or spells their company. A name alone never joins two records.
- After merging two contacts in Zoho, add the pair to `integration/merged_contacts.json`.
- `C:\chief-of-staff` is the bot's own repository and is never changed from here. What it should do is asked for in `scripts/cos_*_spec.md` and `cos_note_contract.md`.
- The mail and calendar scripts (`b2b_mail.py`, `b2b_cal.py`) are retired since Nov 9, 2026 and kept only so they can be turned on again.

**Also changed by**

- [Kept dates, notes read once, and closed views not drawn](page-shell.md#kept-dates-notes-read-once-and-closed-views-not-drawn)
- [WhatsApp day notes](conversation-notes.md#whatsapp-day-notes)
- [People we talk with who are not in Zoho](who-we-spoke-with.md#people-we-talk-with-who-are-not-in-zoho)
- [Meetings for everyone, and Possibly missed](follow-up-lists.md#meetings-for-everyone-and-possibly-missed)
- [Sales Engine call, Dec 16, 2026: the first round of fixes](rounds.md#sales-engine-call-dec-16-2026-the-first-round-of-fixes)
- [The code in a private repository, the jobs in a public one](build-and-lock.md#the-code-in-a-private-repository-the-jobs-in-a-public-one): the feed pushes its sealed branches to the public repository, or to `repo` in the laptop's config

Oldest first below; where two entries disagree, the newer one stands.

## b2b_mail and b2b_mail_weeks: email history

Datasets `b2b_mail` and `b2b_mail_weeks`: email history with B2B campaign contacts from the team Outlook mailboxes (info@, hemang@, mack@, shruti@), matched to Zoho contacts by email address (Zoho contact ID, last email each way, who sent ours, counts, bounced flag; weekly sent/received counts).
Dates and counts only: never subjects, message text, recipients or email addresses.
On the private Claude Dashboard artifact, and carried as `mail.js` (`window.__MAIL__`, written by `scripts/b2b_mail.py jsfile`, which refuses any field that isn't an ID, date, count or flag) on the orphan `mail-snapshot` branch, which the scheduled mail tasks force-push; it reaches the public site only inside the passcode lock.
B2B Today says the email history isn't in the build when missing.
Built by `scripts/b2b_mail.py` (`rebuild` from per-contact searches, `merge` for each day's new mail; message IDs kept only as one-way hashes for weekly dedupe); a weekday scheduled task merged new mail and a Sunday task rebuilt.
Its inputs and outputs stay in a scratch folder, never in the repo.

**Since Nov 9, 2026 (Hemang) both datasets come from the Chief of Staff feed instead**, inside `cos.sealed.json`, and both mail scheduled tasks are off: between them they spent a large share of his weekly Claude limit (the Sunday rebuild alone ran nine parallel agents), while the feed reads the same four mailboxes out of the bot's own mirror in seconds.
The feed scopes the dataset to prospects whose Zoho record carries an address, counts each message once by `internet_message_id` however many mailboxes hold a copy, and keeps message ids only as the same 16-hex one-way hash.
Since Dec 23, 2026 the lock step corrects both, so an invitation, an answer to one or a system's notice is nobody's last email (`correctMail`).
`mail-snapshot` is frozen at its last task run and no longer read, since the sealed file wins in the merge order; `scripts/b2b_mail.py` and both tasks are kept so the pipeline can be re-enabled, and the first run after any re-enable must be the weekly `rebuild` path, not the incremental one.
Against the last task-built `mail.js`, 219 of 268 prospects agree exactly; of the 49 that differ the feed is higher for 42 and lower for 7, which traces to the old search's four-page, 25-per-page cap per mailbox — it was always going to undercount the prospects with the most mail.

## b2b_cal: the team calendars

Dataset `b2b_cal`: meetings with B2B prospects at Priority 1 or 99 on the team Outlook calendars (info@, mack@, hemang@, shruti@) in 2026, one row per meeting (Zoho contact ID, start time, cancelled flag, which calendars, matched `by` email or name) plus a row with `at` null for each prospect searched with nothing found.
Times, flags and mailbox names only: never subjects, attendees, addresses or bodies.
Built by `scripts/b2b_cal.py build` from per-contact calendar searches done by agents following `scripts/b2b_cal_task.md` (an event counts when the prospect's address is organizer, attendee or booking customer, or the subject names them; first-name-only bookings count when the first name is unique and 4+ letters; internal prep/review/reminder notes and all-day events never count; copies on several calendars are one meeting, cancelled only when every copy is).
On the private Claude Dashboard artifact as an uploaded file; carried as `cal.js` (`window.__CAL__`, written by `scripts/b2b_cal.py jsfile`, which refuses anything else) on the orphan `cal-snapshot` branch, which the calendar scheduled task force-pushes every 2 hours on weekdays (6:07 AM to 6:07 PM CT, then it dispatches `refresh.yml` so the site rebuilds); it reaches the public site only inside the passcode lock, and the page treats it as empty when missing.
Search inputs and outputs stay in a scratch folder.

**Since Nov 9, 2026 (Hemang) this dataset comes from the Chief of Staff feed instead**, inside `cos.sealed.json`, and the calendar scheduled task is off: it was the largest single draw on his weekly Claude limit (seven runs a weekday, four fan-out agents each), while the feed builds the same rows from the bot's calendar mirror in about three seconds.
The feed reproduces the task's rule rather than approximating it: the same four mailboxes, coverage rows for prospects with no meeting, copies collapsed on subject and start time (not the iCal UID — a booking gets its own UID in each mailbox and Outlook renames the cancelled copy “Canceled: …”, so keying on the UID would split one meeting in two), cancelled only when every copy is, and the subject matcher ported from `b2b_cal.py` (`names_match`, the booking-title first-name rule, the internal prep/review/travel/hold exclusion) — which is not optional, because when a booking mirrors from info@ onto Mack's calendar it can arrive with an empty attendee list (365 of his 2,733 events this year), so matching on addresses alone sees only the cancelled info@ copy and the meeting reads as cancelled.
Every published time is normalized to second-precision UTC, the precision `b2b_cal.py`, `b2b_ff.py` and `p3_track.py` all require.
Verified with `scripts/compare_sources.py` against the last task-built `cal.js`: 103 prospect-days agreed, 0 missed, 0 coverage lost, 88 extras the agent search had missed; 20 of 242 rows are subject matches and all 20 were checked by hand against their subjects.
`cal-snapshot` is frozen at its last task run and no longer read, since the sealed file wins in the merge order; the script, `b2b_cal_task.md` and the task are kept so the pipeline can be re-enabled.
One known gap stays: the Priority 1-or-99 filter was applied when the task ran, so a prospect who has since left those Priorities keeps their old rows, while the feed covers every tagged contact and lets the page filter.

## Chief of Staff tab, and the feed behind it

Chief of Staff tab (`#cos`, after Mack's Network; Hemang, Nov 3, 2026; `artifact/cos.js` and `artifact/cos.css`, copied into `site/` by the workflow, gitignored there; public passcode-locked site only, not on the private Claude Dashboard): view-only window on the Chief of Staff bot's data (repo `C:\chief-of-staff` on Hemang's laptop, never changed from here; approvals stay in its Telegram bot).
`scripts/cos_feed.mjs` (Node 24 standard library, `node:sqlite`) reads the bot's `data\cos.db` read-only plus its `memories\` notes and keeps every work conversation, all history: Telegram and WhatsApp groups and chats, team email (quoted replies cut), Fireflies transcripts with the bot's summaries and decisions, Zoho activity, text the bot read from images and files, commitments, partner notes, calendar meetings with known people, and each person's profile, identities and memory notes.
Left out (Hemang, Nov 3: everything the bot labels personal or family): interactions with category personal, spam or automated; a chat with anyone at relationship `personal` and nobody with a work relationship (whole chat), other items the same way one by one; people at `personal`; images the bot read as `personal`; BotFather and the bot's own `TT/TLS Chief Of Staff` group (more by exact name in `cos_feed.config.json` `exclude_chats`).
It writes `cos.sealed.json` (scripts/seal.mjs envelope) holding dataset `cos_digest` (one row per person linked to a Zoho contact: counts, last contact per source, open commitments, one concise `line` of at most 22 words from the newest non-Zoho conversation, naming who wrote it), the dashboard's own `b2b_cal`, `b2b_mail` and `b2b_mail_weeks` (Nov 9, 2026 — see those datasets above; each one is whitelisted field by field before it leaves the process, and the run dies rather than publish a row that doesn't fit the contract), and lazy part `cos_feed` (base64 gzip JSON), force-pushes it as the only file on the orphan `cos-snapshot` branch with the laptop's gh login, and dispatches `refresh.yml`; a content hash skips unchanged hours.

**Since Dec 11, 2026 the repo copy is the copy that runs** (see Round 2): from Nov 3 to Dec 11 the repo held the first version while the laptop ran a later one, so the Nov 9 builders below lived only on the laptop.
Change the repo copy, check that it carries nothing that cannot sit in a public repo (settings that name phone numbers stay in the laptop's `cos_feed.config.json`), then copy it to `C:\cos-dashboard-feed` and compare the two by hash.
Agreed scope for the next change (Hemang, Nov 20, 2026): the mail dataset widens from B2B prospects to **every Zoho contact the feed can match**, same contract (ids, dates, counts, flags, never subjects or addresses), which closes the Founder Network gap below and fills the contact brief's email history for everyone outside B2B.
It runs hourly as the Windows scheduled task “CoS dashboard feed” from `C:\cos-dashboard-feed` (files `cos_feed.mjs`, `cos_feed_run.vbs` (hidden launcher), `seal_key.pub.pem`, set up by `scripts/cos_feed_setup.ps1`; log in `out\cos_feed.log`), so it refreshes only while the laptop is on — which is the trade for taking those datasets off scheduled tasks: they now refresh hourly rather than every two hours, but only while the laptop is awake.
It also builds `b2b_ff` and checks it, but does not publish it, because the Fireflies scheduled task still owns that dataset: the partner briefs need each call's Fireflies id to fetch its summary, and that id may never travel on a plaintext branch (`b2b_ff.py jsfile` strips it for exactly that reason, and `last_ff_id` lives only inside the sealed `b2b.sealed.json`), so that task has to page the Fireflies API whatever supplies `b2b_ff` — taking the dataset over would save nothing and would override the more complete rows, since the sealed file wins in the merge order.
Setting `"publish_b2b_ff": true` in `cos_feed.config.json` hands it over: the sealed file then carries it and `ff.js` goes out on the orphan `ff-snapshot` branch in the shape `b2b_ff.py jsfile` wrote.
Turn the Fireflies task's own `ff-snapshot` push off in the same move, or the two overwrite each other.
`lock_site.mjs` writes each lazy part of a sealed file as `<name>.lock.json` under the passcode key and lists it in `window.__LAZY__`; the page's `window.CC_LAZY(name)` fetches, decrypts and gunzips it on demand (run locally, it reads `site/<name>.json.gz`).

**Action items** (`drawActions`, first view and the default; Hemang, Nov 20, 2026): the Next: clause of every live conversation note, through `notes-engine.js`, built from `contact_notes` in the locked bundle rather than from the feed — so the list is on screen immediately and a build where the laptop has not pushed the feed still shows it (`views.hidden` and `draw` both bypass the feed gate for this view, and `dash.onData` redraws, since `ensure()` returns early once the feed has settled).
Chips Needs action / Urgent / Soon / Backlog / Watching / All; columns Done, Priority, Person, Company, What is next, Evidence, Why, In Zoho.

**Evidence** (Hemang, Nov 20, 2026) opens the note the row was derived from, in a detail row under it rather than widening the table, reusing B2B Today's `cc-days-row` / `cc-days-btn` classes so CC_SORT keeps the detail with its row and the styling already exists: the note's narrative unedited, the `Next:` clause verbatim, whether the date came from the note's own opening line or from the day the bot filed it, the filing time, the reasons behind the priority, any matched Zoho task, the Zoho note id, and a link to the contact whose record holds the note.
The button's label is the conversation date, so the Raised column it replaced lost nothing.
An action the page derived has to be checkable against what the bot actually recorded.
Each priority is a pill carrying its own word with the reasons in its tooltip, so colour only ever reinforces the label; red and amber are the only two colours, because this page defines **only** `--color-bad`, `--color-bg`, `--color-border-line`, `--color-fg-muted`, `--color-fg`, `--color-ok`, `--color-panel` and `--color-warn` — there is no blue to reach for, and red against green is the one pair deutan viewers cannot separate, so Backlog and Watching are grey.
A Do Not Contact record never produces an item however the note is phrased, and the panel says how many it left out — **which is currently always zero**: measured Nov 20, 2026, not one Contact in the CRM has `DO_NOT_CONTACT = true`, including the single Priority 11 record (Vijay Lad), who reads `false`.
So every `dnc` rule on the dashboard is inert today — this panel, QA's `c-dnc`, the brief's no-draft rule, the B2B queue and LinkedIn queue exclusions, agreement chases, account gaps, the Priority 3 queue and Founder Network's outreach filter.
The team records the decision as Priority 11 instead, and Priority 9/11 are already excluded from every campaign view by a separate rule, so the boolean was a second belt that turned out to be unbuckled; this panel is the exception, since it filters on the boolean alone.
Widening the predicate to `|| Priority === '11'` was offered and **declined** (Hemang, Nov 20, 2026: keep it as it is).
The person's name opens their brief through `window.CC_BRIEF`.

**In Zoho says “Still open” or “No task”, never “Done”**: `open_tasks` is `Status != 'Completed'`, so a finished task is absent from the dataset and cannot be told apart from one that never existed — that becomes a real done state only when the bot writes the tasks, specified in `scripts/cos_zoho_tasks_spec.md` (Hemang chose Zoho Tasks as the home for done on Nov 20, 2026; a Zoho **note** has no status and no priority field, and the dashboard's client is read-only by hard constraint, so the bot is the only component that can create them).
Every Zoho Task in the CRM today reads Priority High, so that field carries no information and the derived priority stays in charge.

**Done ticks** (Hemang, Nov 20, 2026), the same mechanism as B2B Today's queue (`cc-cos-actions-ticks-v1`, keyed on the engine's `key` = `note:<note id>`): this browser only, never Zoho, never shared with a teammate.
A tick lasts the Central-time day it was made; on a later day an item still in the list comes back unticked and the Why cell says when it was ticked, so work never disappears quietly, and a tick for an item gone from the list is dropped.
Unlike B2B, where a ticked item leaves the table, here it **stays in the table at the bottom in green** with a strike through the clause and an untick, which is what Hemang asked for.
The chips count the work left, so a ticked item leaves them, and the line under them says how many are done and that they sit at the bottom — otherwise the chip count and the visible row count read as a contradiction.
The verdict above is untouched by a tick, because it describes Zoho.
`table()` gained an optional per-row class (a row may be `{cls, cells}` instead of a bare array) for this; every other caller still passes an array.
Storage is read at page load, so a tick written into `localStorage` from outside the page is only picked up on reload.
The method line under the verdict is one sentence with the rest folded into a `How this is worked out` details element.
Dates use `dayOnlyF`: `new Date('2026-11-18')` is UTC midnight and renders as Nov 17 in Chicago, so a plain day is read at midday.
The tab fetches `cos_feed` only when opened: header counts, then People (relationship chips, search, latest line), a person's view (Zoho link, facts, the bot's notes, commitments, partner notes, calendar meetings, every conversation with source chips and search), Groups and chats, Latest (search across everything), Commitments (open first by due date) and Partner notes.
Dates in CT.
B2B Today's Who to talk to next lists and the meetings panel's candidates show `cos_digest`'s line as Latest conversation when it has rows.

## Chief of Staff notes awaiting approval count, marked pending

**Chief of Staff notes awaiting approval count, marked pending** (Hemang, Dec 4, 2026: count them, a one-time snapshot, people not in Zoho shown by name).
Dataset `cos_pending`, sealed as `pending.sealed.json` on the orphan `pending-snapshot` branch (in the workflow's sealed loop and leftover check, and `DS_DEFAULTS`): taken once from the bot's `approvals` table (action `zoho_create`, state `pending`) on a copy of `cos.db`.
Two kinds of row, both shaped like Zoho Notes rows with `Pending: true`: the 87 pending Conversation notes as the bot wrote them, each with its contact `Parent_Id`; and one row per pending new Contact from the LinkedIn inbox (62; `Pending_New: true`, `Parent_Id` null), a one-message exact note built from the record's Description (“Last message <time or Mon D>: <sender>: <text>”; `You` is the account's owner, a time alone means the capture day in CT).
Three were left out: two InMail subject lines and a deleted message, with no sender.
Links, addresses and phone numbers are scrubbed.
`mergeDatasets` appends them to `contact_notes` unless a Zoho note on the same contact has the same text (compared without links, addresses and digits), so a note approved since the snapshot is not counted twice; a rejected note stays until the snapshot is retaken.
Who we spoke with counts them like any note, says “awaiting approval” (or “not in Zoho yet, awaiting approval”) on the entry and in its dropdown, and a pending new contact gets no brief or Zoho link.
Effect on Dec 4: Dec 3 went from 0 to 63 people followed up with.
It is not refreshed on its own: rebuild with the script in the scratch folder (`work/pend`), reseal and force-push to retake it.

**Retaken Dec 17, 2026** (Hemang: "Sure"): by then none of the Dec 4 rows was still waiting in the bot (its queue held 5 pending creations, all new Contacts from the two LinkedIn inboxes, the oldest a day old), while the page still listed 62 of them as awaiting approval.
The 5 were rebuilt in the same row shape (`id` = `pending:<approval id>`, `Note_Title` = `Conversation note: <name>`, the three-line exact-message note, `Parent_Id` null, `Created_Time` = when the bot proposed it), sealed on the laptop itself with the public key, so the plain rows never left it, and force-pushed: 149 rows became 5 and Data health reads the source as current.
The Dec 4 build script went with its scratch folder; the rules are in the header of the new one (`work/pend/build.py`, outside the repo).
Retaken once more on Dec 23, 2026 (12 rows).
The snapshot is out of date again within days: the lasting fix is for the laptop feed, which reads the bot's database every hour, to publish this dataset itself (see What waits for approval, from the feed itself).

## A fault under everything that reads the feed

*Part of [Suggested messages by channel, and LinkedIn chats read a message at a time](suggested-messages.md#suggested-messages-by-channel-and-linkedin-chats-read-a-message-at-a-time).*

**A fault under everything that reads the feed.**
The Chief of Staff bot files a LinkedIn conversation as one block a scan ("Chat with: …", then every message, ours as "Me: …"), as one item **sent by the other person**.
So a chat that ended on our own message read as a message from them: 553 of the 674 LinkedIn chats on the live feed that day.
Every LinkedIn record in the feed is such a block, and it is why drafts thanked people for notes they never wrote, why the who-is-waiting lists ran long, and why 452 of the 1,242 one-line "Latest conversation" lines printed the top of the block.
`integration/connectors/linkedin.mjs` (pure, `tests/li-chat.test.mjs`) takes each block apart into one item per message, each with the right sender, `from` and `dir`, its own time (the block gives a clock with no time zone: read as Central, as India time when Central would put it after the scan that found it) and the order of the block kept; a message two scans hold is kept once and a promise tied to the dropped copy follows it; whose account "Me" is comes from the bot's notes, and where it stays open the message is ours with nobody named (`NOBODY`, shown as Our side, never a person in a list).
`lock_site.mjs` runs it before anything counts and rewrites the one-line digests (`digestLines`); the five daily jobs that read the feed run it when they open it.
Anything already apart passes through untouched, so nothing breaks when the bot changes its side.

**Effect on the live data, worked out in the page the same day**: 1,272 messages out of the 674 chats (933 ours, 327 theirs, 12 from others in a group), 410 people go from they wrote last to we wrote last, people who appear to have written last in the past 30 days fall from 721 to 306, and about 5 meeting days stop counting as held.

## What waits for approval, from the feed itself

**What waits for approval, from the feed itself** (Hemang, Dec 23, 2026: "look into this", about sources past their limit on Data health; built on branch `feed-pending`, on top of `linkedin-refresh`).
Notes awaiting approval were a snapshot somebody had to retake by hand, so they went out of date within days.
`scripts/cos_feed.mjs` now works out `cos_pending` every hour from the bot's own queue (`buildPending`: approvals of kind `zoho_create` still pending): a conversation note the bot has written, with its contact, and a new contact from the LinkedIn inbox as a one-message note with no contact (`Pending_New`), in the shape the page already reads.
Links, addresses and numbers are taken out by the jobs' own rule; a group chat, an empty message and anything else in another shape are left out and counted in the log.
It is a side list: when it cannot be built the feed goes out without it and the log says why.

**Off until the laptop's `cos_feed.config.json` says `"publish_pending": true`.**

*Parts of it kept elsewhere: [Branches cannot be deleted from a Claude session](build-and-lock.md#branches-cannot-be-deleted-from-a-claude-session).*

- *The repo and the laptop had parted again*: on Dec 22 the bot's builder added `non_zoho_people` to the laptop's copy alone.
  The repo copy is now that version with this change on top.
  The four names it carried moved to `"team_names"` in the laptop's config, because this repo is public; without that key a teammate is known only by the bot's own lists.
- *The build* (`scripts/lock_site.mjs`): `cos_pending` in the feed's file stands over the one in `pending.sealed.json`, an empty list included; any other dataset in two sealed files still stops the build.
  So the build that knows this has to be live **before** the laptop's switch is turned on, or every build fails.
  Data health then dates the source by the feed.
- *Putting it on the laptop*: keep the copy there first (`cos_feed.prev-<day>.mjs`), copy this file over, compare the two by hash, then add the two keys to the config.
  Once a build shows the feed's own list, the `pending-snapshot` branch has no use.
- *Checked* on a copy of the bot's database on the laptop, old script against new: every other list and all 105,775 feed items identical; 12 waiting, the same 12 as the snapshot taken by hand an hour before (one name lost a mark nobody can see, which had stopped the first try and is why the names are cleaned too).
  Tests: `tests/cos-feed-pending.test.mjs` (6), one each in the health and lock step tests.
- **On the laptop since Dec 23, 2026, 13:45 UTC**, after the build that knows it was live: the script there matches `main` (sha256 `e97dd2c3…`, 101,684 bytes), the two keys are in the config, and the versions before are kept as `cos_feed.prev-dec23.mjs` and `cos_feed.config.prev-dec23.json`.
  The exact pair was run with `--dry-run` on a copy of the bot's database first (105,775 items, 12 waiting).
  **First hourly run** (14:37 UTC): 12 waiting, pushed, and the build it started left the hand-made copy out by itself (`cos_pending in pending.sealed.json left out: the feed carries its own`); the live page shows the 12 and Data health dates them by the feed.
  So nothing reads the `pending-snapshot` branch any more.
  That run took 86 seconds against 32 to 38 before; the next runs say whether it stays so.

## The bot's history in one shape

*Part of [Today's queue reads what was said, on every channel](follow-up-lists.md#todays-queue-reads-what-was-said-on-every-channel).*

**The bot's history in one shape** (`integration/kinds.mjs`, pure; run right after `integration/connectors/linkedin.mjs` in the lock step and in the five jobs that open the feed).
The bot names a sender three ways and some readers knew one of them: in December 673 of the 1,089 emails our side sent were nobody's, so to the drafts job and Founder Network Today a thread we had answered read as waiting on us.
Every item now names its sender in the role `sender`.
An answer to an invitation keeps only the words a person added, usually none; any other notice a system sends in somebody's name carries `auto`, which is contact and never a message to answer.
A WhatsApp message of ours names whom it went to (666 one-to-one messages in December named nobody): the other person, or up to three people who write most in a small group.
A group where more than five people from outside write, or more than three do so regularly (`CROWD`), is a community: its messages carry `crowd` and are said to nobody in particular.
An item that is right already passes through untouched, so nothing breaks when the bot changes its side.

## Their words, once

*Part of [Today's queue reads what was said, on every channel](follow-up-lists.md#todays-queue-reads-what-was-said-on-every-channel).*

**Their words, once** (`scripts/mail_words.mjs`, moved out of `draft_learn.mjs`): one message without the quoted mail, the join block, the phone's tag line and the signature.
`touch_all` carries each person's newest message from them with how it reads (`in`, `v` yes / no / later), the newest that asks for something when a courtesy came after it (`ask`), the last courtesy per channel (`quiet`), our last one (`out`), the last call and meeting, the next meeting and when a meeting was last arranged (`inv`); people on a meeting with more than six guests are not counted as met.
The lock step also corrects `b2b_mail` and `b2b_mail_weeks` (`mailSides`, `correctMail`), so an invitation, an answer to one or a system's notice is no longer anybody's last email.
An email of ours that holds only a call link is an answer; the drafts job shows it to Claude as one and learns nothing from it.

## A contact merged away in Zoho, and one record per person

**A contact merged away in Zoho, and one record per person** (found on Dec 23, 2026 while preparing 13 merges Hemang approved; built on branch `one-person`).
A merge in Zoho keeps one contact and deletes the other.
Zoho moves the meetings and the notes across, but the Chief of Staff bot goes on tying its person to the contact that is gone, and so do the lists kept by contact id, so everything said on that side showed on nobody: 41 people with 1,807 messages on the live history that day, 18 of them in touch in the last 120 days.
The bot also holds some people twice, under their name and under an address a booking used, and the pages that open the history (the contact brief, Partner view) read one record per contact, so half of it was missing there.

- **One way in** (`integration/open.mjs`, `openFeed`): the build and every job that opens the history use it, in three steps: one record per person (`integration/people.mjs`), a LinkedIn chat a message at a time (`integration/connectors/linkedin.mjs`), who sent each item (`integration/kinds.mjs`).
  A step that fails warns and leaves the history as it was.
  Give it the full contact list: with part of it, everyone outside that part would be called gone; with none, the first step is left out.
- **Which contact was kept** (`survivors`): a merge we know of, chains included (`integration/merged_contacts.json`, record ids only), else the one contact carrying their email in any of its address fields, else their phone together with a word of their name, else their exact full name when exactly one contact has it and the two companies, where both are known, have a word in common.
  Nobody is guessed between two.
  Checked against the bot's own copy of 149 deleted contacts: 115 had exactly one living contact of the same name, 26 of those agreed on an address, a phone or a profile, and none disagreed.
- **One record** (`onePerson`): every record tied to one contact becomes one; the bot's own record of them stands, takes what the others hold, and keeps their ids in `was` (the team file and `teamOf` look there).
  `repoint` does the same for the sixteen lists kept by contact id outside the history (`LISTS`: call summaries, drafts, briefs, reviewed LinkedIn conversations, Telegram names, the people list, the sheet imports and others).
  Our own team is never joined.
- **When you merge contacts through the connector, add the pair** `[gone, kept]` to `integration/merged_contacts.json`.
  A pair waits quietly while its first contact still exists, so it can go in before the merge.
- **Two colleagues with one first name were read as one person** (since Dec 10, found on the live data the same evening: two such pairs).
  An address on a shared meeting was tied to a contact at that company when the mailbox merely started with their first name.
  The mailbox name is now read whole (`mailboxReads` in `follow-rank.js`, the one copy, for `sameAsContact` in the build and for `upcoming.js`): a last name with nothing beside it but pieces of the other names, a first name with nothing after it but a piece of the rest, or initials.
  For the same reason someone known only by an address shows with their whole mailbox name (`showName`).
- **Measured on the live history** (the branch's files run inside the live page, read-only): 35 people traced (23 by address, 10 by name, 2 by phone), 33 second records joined, 6 left untraced; 58 contacts show more of their history (2,425 messages, 25 of them showed none before) and none shows less; Today's queue does not change.
  With the 13 merges simulated, every message of both sides stands on the kept contact; without this they would have hidden 61.
- For the bot's builder: when Zoho reports a contact deleted or merged, move the person's `zoho_contact_id` to the living contact, and do it once for the 127 people it is wrong for today.
  Its call notes skip such people until then.
- **Merged to `main` on Dec 23, 2026 at 19:25 UTC (`b688804`; Hemang: "Sure")**; the site build and the leak guard passed, and the build's log gave the numbers above (35 traced, 33 joined, 3 tied for the first time).
  The live page drew all 19 tabs with no error.
  **The 13 merges were made in Zoho the same hour**, one at a time through the connector, with every record saved before and compared after in code: only the values carried over changed, and all 14 meetings and 65 notes stand on the contact that was kept.
  The build after them traced 45 people, 10 of them by `integration/merged_contacts.json`, and all 61 messages and calls and 8 calendar meetings of the other side stand on the kept person.

## One person with several mailboxes

**One person with several mailboxes** (found on Dec 24, 2026 while reading the suggested messages; branch `plan-by-hand`, merged that day at about 8:10 PM IST).
The bot keeps one record per address. When someone writes from two mailboxes of one firm and Zoho holds only one of the addresses, the second record is tied to no contact, or to an old Lead, and what was said there shows on nobody.
In the case found, a contact's last email read as three weeks old although we had written to each other and met the week before.

`matchPeople` (`integration/match.mjs`), which already tied a record by the bot's own link, by one exact address and by the full name at the same company, now also ties it by:

1. **their phone**, when it carries their first name (a family can share a phone and a last name);
2. **their full name with the same words before the @ at another domain of the same firm** (`oneFirm`: the domains' own words begin alike);
3. **their full name at an email domain that is already theirs**, on the contact or on a record tied above, or that spells the company Zoho has for them (`namesFirm`, the rule meetings already used).

Free mail (Gmail, Outlook and the like) counts for none of the three, two contacts of the same name match neither, and **a name with an address made of it is not enough**: the first version tied two people called the same at two companies, whose addresses were both first.last, and one message mixed their histories.
It was caught by reading the 23 people it had joined, one by one, on the live history, and that message was written again.

**Measured on the live history**: 49 second records joined (42 before), 23 people tied for the first time (3 before): 20 of them work at one client group with several domains, and the other few were each checked by hand.
The build's log now says how each was tied, in numbers (`HOW` in `integration/people.mjs`).

**A booking tool's reminder** ("A reminder for our upcoming meeting"), sent in the other person's name, was read as a message of theirs, and a reply thanked them for it.
`NOTICE` in `integration/kinds/email.mjs` marks it `auto`, like an invitation; a reply under that title is still a person writing.

*For the bot's builder*: join a person's records when the same full name writes from two addresses of one company, and move a record tied to a Lead to the Contact once there is one.

*Tests*: `feed-derive` (1 new, 12 cases), `feed-tidy`, `one-person`.

*To undo*: take the three rules out of `matchPeople`, and the last alternative out of `NOTICE`.

## Which Contacts fields are on no layout

*Part of [A contact merged away in Zoho, and one record per person](chief-of-staff-feed.md#a-contact-merged-away-in-zoho-and-one-record-per-person).*

**`Mobile` is on no Contacts layout** (nor are `Other_Phone`, `Home_Phone`, `Asst_Phone` and `Secondary_Email`): Zoho's API answers success and saves nothing, found when a second number had to go somewhere (it is in that contact's Description).
So Link to existing contact on the Not in Zoho card, which writes a second phone number to Mobile (`linkContact` in `backend/newcontact.js`), would say it was written while Zoho drops it; nobody had used that step yet.

**Mobile is on the layout since Dec 24, 2026** (Hemang: "Sure go ahead"), under Phone, added in Zoho Setup and read back through the API, so that step is true now; the four `qa_contacts` queries read it (`raw_mobile`) and the contact brief shows it beside Phone, marked mobile, the same number once (`phonesOf` in `search.js`); the other four are still on none.

**Read a field back before trusting a write to it.**

## Whose message it was, and the week in two numbers

**Whose message it was, and the week in two numbers** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)). Both are worked out in the lock step (`scripts/feed_derive.mjs`), from the history it already reads; the feed on the laptop did not change.

- `to` on the `in` and `ask` of a `touch_all` row: the first names of the teammates that message was written to (`readTo`). An email or a LinkedIn message names its readers; a chat is with whoever of us wrote in it last.
- `week_done`: `{ week, by, wrote, back }` for this week and the last (Monday to Sunday, Central time): how many people each of us wrote to and how many of them wrote back. `by` is empty for the team. Counts and first names of the team only.

A build made before this has neither: the page then goes by the CRM owner, and the line on what got done names meetings only.
