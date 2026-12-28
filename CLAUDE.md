# Campaign Command Center

The sales and operations dashboard of True Lean Solutions and TechTranspire (both Akhani LLC, Dallas-Fort Worth). The team signs in to see who to contact next in each campaign (B2B partners, the Founder Network, ICP prospects, Medical Courier, Box Byte), their meetings, deals, invoices and agreements, and can make a few confirmed changes to Zoho CRM from it.

It is a static page on GitHub Pages, rebuilt at least every hour from Zoho and nearly 30 other sources, and published encrypted, with a small Cloudflare Worker behind it for logins, changes to Zoho and Ask Claude. The repository is public.

**This file is the short version. What was decided, when, why and in whose words is in `docs/notes/`, one file per area: read the file for your area in the table below before changing anything in it.**

## Stack

- **Page:** plain JavaScript and CSS, no framework. `site/index.html` holds the markup, the styles and the data layer; every card or tab has its own script and stylesheet in `artifact/`. The build joins them into one of each as its last step (`scripts/pack_site.mjs`) and publishes the single files beside them. d3 7.9.0 comes from cdnjs.
- **Data:** `scripts/fetch_zoho.py` (Python 3.12) and Node 22 modules, standard library only on both sides.
- **Backend:** one Cloudflare Worker with a D1 database (`backend/`), deployed with wrangler 4.
- **Claude:** the Anthropic API, from the jobs (`scripts/claude_api.mjs`) and from the Worker.
- **esbuild** is the one dependency, pinned in `demo/`: the demo build and the joining step use it.

## Commands

- Fetch data: `python3 scripts/fetch_zoho.py` (needs `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN`)
- Serve locally: `python3 -m http.server --directory site 8000`
- Run the unit tests: `node --test tests/*.test.mjs`
- See a branch on the live data without deploying it, looking only: push the branch, open any plain file of the live site in a browser signed in to the dashboard (`…/Dashboard/rowlinks.css`, so no script of the site runs), fetch `site/index.html` and each `artifact/` file of that commit from `raw.githubusercontent.com`, take out the plaintext data script tags, point the other `src` and `href` values at blob URLs of what was fetched, and `document.write` it. The session on that device opens the data. Press nothing that saves: the backend is the real one. A dataset the lock step works out itself is missing until a build carries it.
- Read the notes on one subject: `grep -rn '^## ' docs/notes` lists every entry; "see <title>" in a note means the entry with that heading.
- Start a job by hand: `gh workflow run refresh.yml -R Himanshu-1-1/Dashboard --ref main` (the names are below), then `gh run watch`.
- Join the page's files as the build does: `npm ci --prefix demo --ignore-scripts`, then `node scripts/pack_site.mjs <a copy of site/ with artifact/ copied in and the data locked>`.
- Build the standalone demo: `npm ci --prefix demo`, then `node demo/build.mjs <a folder outside the repository>`.

## Layout

| Folder | What is in it |
|---|---|
| `site/` | `index.html`, the redirect for the partner view, and pdf.js. The build copies the rest in; none of that is committed. |
| `artifact/` | The page's scripts and stylesheets, about one pair per card or tab. Rules are kept apart from drawing, so the tests can run them. |
| `scripts/` | The pull from Zoho, the lock step, the daily and hourly jobs, one-off builders, and the `cos_*_spec.md` requests to the bot's builder. |
| `backend/` | The Worker: logins, Ask Claude, changes to Zoho, marks, legal, timer. `schema.sql` is the database. |
| `demo/` | The made-up firm a prospect sees, and its leak guard. |
| `tests/` | `node --test`, on made-up data only. |
| `docs/notes/` | The project record, by area. |
| `.github/workflows/` | The jobs below. |

| Workflow | When | What it does |
|---|---|---|
| `refresh.yml` | Hourly, every push to `main`, and when another job asks | Pulls Zoho, adds the snapshot branches, locks and publishes the site |
| `backend.yml` | A push to `main` that touches `backend/` | Tests and deploys the Worker, then checks it |
| `ops-scan.yml` | Hourly | Tasks, finance mail, legal items, finished projects |
| `timestation.yml` | Hourly | Hours from TimeStation |
| `deal-signals.yml` | Daily, 4:15 PM IST | Possible deals, suggested messages, missed follow-ups, wishes, call scores, sales research |
| `meeting-briefs.yml` | Three times a day | Meeting briefs |
| `demo-guard.yml` | Daily, and on pushes that touch the demo or the page | Fails if anything real is in the demo |
| `li-refresh.yml`, `cf-check.yml` | By hand | Takes in new LinkedIn exports; checks the secrets |

## Notes by area

| Notes | What it covers | Read it before touching |
|---|---|---|
| [b2b-tab.md](docs/notes/b2b-tab.md) (71 KB) | Every card of the B2B tab that has no file of its own below: funnel, Priority 3, who is in the wrong Priority, pipeline movement, deals, signed partners | `artifact/b2b-today.js`, `b2b-work.js`, `p1move.js`, `p3*.js`, `priocheck.js`, `p99check.js`, `period.js`, `scripts/p3_track.py` |
| [follow-up-lists.md](docs/notes/follow-up-lists.md) (40 KB) | Replies owed, the follow-up order, Today's queue, Possibly missed, No answer needed | `artifact/follow*.js`, `artifact/missed.js`, `scripts/missed_read.mjs` |
| [who-we-spoke-with.md](docs/notes/who-we-spoke-with.md) (48 KB) | The day-by-day follow-up count and its goals, and people we talk with who have no Zoho contact | `artifact/spoke.js`, `artifact/nonzoho.js`, `scripts/nonzoho.mjs` |
| [founder-network.md](docs/notes/founder-network.md) (51 KB) | The Founder Network tab: Founder Network Today, Mack's review, who introduced whom, the scorecard, the classic views | `artifact/fn*.js`, `scripts/fn_import.py` |
| [my-day-and-tasks.md](docs/notes/my-day-and-tasks.md) (33 KB) | The first tab, the hourly scan that finds tasks, the shared marks | `artifact/myday.js`, `day-list.js`, `marks.js`, `ops.js`, `phone.js`, `backend/marks.js`, `backend/work.js`, `scripts/ops_*` |
| [suggested-messages.md](docs/notes/suggested-messages.md) (35 KB) | The message written for a person: who gets one, how it is written, checked and learned from | `scripts/fn_drafts.mjs`, `scripts/draft_*.mjs`, `backend/voice.mjs`, `backend/write.js`, `backend/learn.js`, `artifact/drafts-learn.js` |
| [meetings-and-briefs.md](docs/notes/meetings-and-briefs.md) (23 KB) | What counts as a meeting held, Meetings today and coming up, the meeting briefs, Fireflies recordings | `artifact/upcoming.js`, `artifact/meetbrief.js`, `scripts/meeting_*.mjs`, `scripts/b2b_ff.py`, `b2b_briefs.py`, `ff_summaries.py` |
| [contact-brief.md](docs/notes/contact-brief.md) (9 KB) | The search bar, and everything on record about one person | `artifact/search.js` |
| [conversation-notes.md](docs/notes/conversation-notes.md) (17 KB) | Reading a conversation note or a WhatsApp note: who wrote, when, what is next, how urgent | `artifact/notes-engine.js`, `scripts/cos_note_contract.md` |
| [ask-claude.md](docs/notes/ask-claude.md) (20 KB) | Questions and message changes answered by Claude, what it may look up, and how the backend is deployed | `artifact/ask.js`, `artifact/ask-data.js`, `artifact/agent-copy.js`, `backend/worker.js`, `lookups.js`, `schema.sql`, `wrangler.toml` |
| [wishes.md](docs/notes/wishes.md) (21 KB) | Holiday and birthday wishes: the tab under People, the line at the top of a contact card and of a draft, who gets one, what has been said already | `artifact/wishes*.js`, `scripts/wishes.mjs`, `scripts/wish_days.mjs` |
| [icp-courier-warm-intros.md](docs/notes/icp-courier-warm-intros.md) (6 KB) | The Overview, ICP Prospecting, Medical Courier and Warm Intros tabs, drawn by the page itself | the Overview, ICP, Medical Courier and Warm Intros parts of `site/index.html` |
| [box-byte.md](docs/notes/box-byte.md) (18 KB) | The Box Byte tab, their outreach from our LinkedIn accounts, and their own login | `artifact/bbtrack.js`, `scripts/bb_*`, `backend/boxbyte.js` |
| [sales-process.md](docs/notes/sales-process.md) (30 KB) | Where the sale is held back, the weekly research and the scored calls | `artifact/gaps*.js`, `scripts/coach_*.mjs`, `scripts/call_scores.mjs` |
| [find-a-resource.md](docs/notes/find-a-resource.md) (27 KB) | Searching for a person or firm that can do a piece of work | `artifact/resource*.js`, `artifact/smart-search.js`, `scripts/resources_build.mjs` |
| [platform-providers.md](docs/notes/platform-providers.md) (14 KB) | Firms that could deliver work for our clients, their tier and capabilities | `artifact/partners.js`, `artifact/providers-rules.js`, `scripts/provider_read.mjs`, `backend/caps.js` |
| [linkedin-and-networks.md](docs/notes/linkedin-and-networks.md) (22 KB) | Taking in a new LinkedIn export, Mack's and Shruti's networks, reviewed LinkedIn conversations | `scripts/li_*`, `artifact/network.js` |
| [deals-and-targets.md](docs/notes/deals-and-targets.md) (19 KB) | The Deals and Pipeline tabs, the 90-day campaign, Path to target, the step for a week, needs with no deal yet | `artifact/campaign90.js`, `target.js`, `week-step.js`, `deal-edit.js`, `scripts/deal_signals.mjs` |
| [referrals-partner-view.md](docs/notes/referrals-partner-view.md) (10 KB) | The Referrals tab and the full-screen view of one partner's referred deals | `artifact/partner-view.js` |
| [accounting.md](docs/notes/accounting.md) (21 KB) | The Accounting tab | `artifact/accounting.js`, `invoices.js`, `payroll*.js`, `roleday.js`, `backend/acct.js`, `scripts/timestation.mjs` |
| [legal.md](docs/notes/legal.md) (14 KB) | Reviewing an agreement, its history, and the legal task list | `artifact/legal*.js`, `backend/legal*.js` |
| [quality-assurance.md](docs/notes/quality-assurance.md) (4 KB) | Duplicates, missing fields and other gaps in Zoho | `artifact/qa.js` |
| [chief-of-staff-feed.md](docs/notes/chief-of-staff-feed.md) (37 KB) | The bot's history (email, chats, calls, calendars): how it reaches the dashboard and is put in order before anything reads it | `scripts/cos_feed.mjs`, `open_feed.mjs`, `one_person.mjs`, `li_chat.mjs`, `feed_*.mjs`, `mail_words.mjs`, `scrub_rules.mjs`, `artifact/cos.js` |
| [zoho-changes.md](docs/notes/zoho-changes.md) (13 KB) | Anything the dashboard writes to Zoho, and the buttons that ask for it | `backend/zoho.js`, `backend/newcontact.js`, `artifact/zoho-change.js` |
| [logins-and-roles.md](docs/notes/logins-and-roles.md) (32 KB) | Who can sign in, what each login may see and do, the keys, the Logins screen, the activity log | `backend/logins.js`, `scope.js`, `activity.js`, `prefs.js`, `artifact/users.js`, `artifact/activity.js`, `scripts/lock_kdf.mjs`, `scripts/data_parts.mjs` |
| [claude-and-jobs.md](docs/notes/claude-and-jobs.md) (23 KB) | Anything that calls Claude, a model or its price, a job's schedule, running out of credit | `scripts/claude_*.mjs`, `backend/models.js`, `backend/timer.js`, `.github/workflows/` |
| [build-and-lock.md](docs/notes/build-and-lock.md) (23 KB) | Fetching, sealing, locking and publishing the data, and the page's data layer | `scripts/fetch_zoho.py`, `scripts/seal.mjs`, `scripts/lock_site.mjs`, `scripts/pack_site.mjs`, the data layer of `site/index.html`, `refresh.yml` |
| [page-shell.md](docs/notes/page-shell.md) (34 KB) | What every tab shares: the menu, the list of sections beside the page, tables, colors, freshness, and what makes the page slow | `artifact/nav.js`, `rail.js`, `health.js`, `rowlinks.js`, `fast-dates.js`, the styles of `site/index.html` |
| [demo.md](docs/notes/demo.md) (32 KB) | Anything a prospect may see | `demo/`, `scripts/demo_profile.mjs`, `artifact/brand*.js`, `backend/brand.js` |
| [rounds.md](docs/notes/rounds.md) (49 KB) | What was decided together in one call or review | nothing of its own: read it when another file points to it |

## How work is done here

- Work on a preview branch. **A push to `main` deploys**, and so does a merge: it needs Hemang's yes, asked for in so many words. Pushing any other branch publishes nothing.
- Every change adds an entry to the notes file of its area (not here): the date, what was asked in the words it was asked in, the rule that was built, what it replaces, what was checked, what is not known, and how to undo it. Update **How it stands** at the top of that file when a rule changes. This file changes only when something here stops being true, and stays under 40,000 characters.
- Say what a change will cost before making it when it has Claude write things again.
- No real person, company, message or agreement in the repository, a test, a commit message or a note's example: it is public. Refer to people by role.
- Undoing is part of the design: most cards are a script and a stylesheet that can be dropped from `refresh.yml` and `site/index.html`.

## Conventions

**Data**
- The page code talks to a small `window.dash` data layer at the top of `index.html`: `dash.loader` turns each raw Zoho answer into rows, `dash.calc` derives values from datasets, `dash.data(id)` reads them, and `dash.onData(fn)` redraws.
- Dataset IDs in `QUERIES` (fetch script) must match the `dash.loader(...)` IDs in the page.
- Campaign membership: B2B tag `May 2026 - 100 B2B`, ICP tag `2026ICP` (contacts and accounts), Founder Network by Relationship Type, Medical Courier account tag `2026MedicalCourier`. Priority 9/11 excluded everywhere; someone in both B2B and the Founder Network counts in both, and Founder Network wins over the ICP tag (Dec 24, 2026). The tag constants live in `fetch_zoho.py`, in `CC_RULES` in the page and, for B2B, in `B2B_TAG` in `scripts/lock_site.mjs`; keep them in step. Deals are sorted by Deal Type (`CC_RULES.dealKind`). Campaign tabs and the Overview's monthly bars count the open pipeline only (Identify, Discovery, Proposals, Hold; `CC_RULES.isOpen`); B2B leaves out lost agreements but keeps signed ones (`CC_RULES.notLost`). The Pipeline tab shows every deal.
- Every number on the page comes from a dataset or a `dash.calc`; don't hard-code figures in markup. Targets are constants inside the `funnel` calc.
- A Priority of 9, 11 or 33 is left out of every campaign (`ACTIVE` in `fetch_zoho.py`, `CC_RULES.excluded` in the page). The tag `May 2026 - 100 B2B` is also a constant in eleven other files: search for it before changing it.
- A list a build may not carry needs an empty default in `DS_DEFAULTS` (`site/index.html`), or the page errors instead of saying it is missing.
- A meeting held, a reply owed, whose move it is and a working day are each decided once: `met_days` (`CC_MET`), `waitingOn` and `doerOf` in `follow-rank.js`, `CC_RULES.workdays`. Read them; do not work them out again. Never put a row on somebody's page by the CRM owner alone.
- Who wrote an item in the bot's history is its sender, never the mailbox it was found in. The history is opened only through `openFeed` (`scripts/open_feed.mjs`).
- A Zoho field on no layout accepts a write and drops it. Read it back.

**Days and times**
- Days are Central-time days. A plain day (`2026-12-24`) is read at midday, never as midnight UTC, which is the day before in Dallas.
- Compare times with `Date.parse`, never as text: Zoho's offsets move with daylight saving.

**The page**
- A new script for the page goes in four places: the `cp` line of `refresh.yml`, `.gitignore`, a tag in `site/index.html`, and `LEFT_OUT` in `demo/build.mjs` if a prospect should not get it. It is one closed function that declares nothing at its top level, or it cannot be joined with the others.
- Never build a date or number formatter inside a function that runs for every row.
- Pass the tab's id to `dash.onData(fn, tab)` so it draws only while its tab is open. What one tab publishes for another needs an entry in `TAB_NEEDS`.
- A new section on the B2B tab needs its id and a short name in `PLACE` (`artifact/b2b-work.js`), and one on the Founder Network tab its id in `PLACE` (`artifact/fn-today.js`). On every other tab the list beside the page (`artifact/rail.js`) finds a new card by its heading. A link to a section goes through `CC_REVEAL(id)`.
- The first screen of a tab holds the first thing to do: counts, filters and explanations come after it. A list has one filled button (`.cc-do-first`), the main action of each other row is `.cc-do`, and what settles a row is `.cc-soft`.
- Red is only for a day that has passed. A pool nobody can empty, a target that is far off and a week still running are plain ink.
- Colors come from the custom properties in `:root`, with a dark value for each. A status is always also said in words, never by color alone.
- Never hand a function that takes settings as its second argument straight to `filter` or `map`.

**Claude**
- The jobs write through the team's Claude plan first; API credit is kept for the buttons (Ask Claude, Legal review) and for web searches. Never call the API from a job for anything else.
- Jobs call Claude only through `makeClaude` (`scripts/claude_api.mjs`); prices and models are in `backend/models.js`. No `thinking` field.
- What the model says is checked in code: a quote is kept only where it is in the record, and an id only when it was offered.
- What is sent is scrubbed of addresses, phone numbers and meeting links first (`scripts/scrub_rules.mjs`).

## Hard constraints

- Never commit `site/data.js`, `site/boxbyte.js`, `site/courier.js`, `site/research.js` or any Zoho credentials to `main`. The `courier-snapshot` branch (orphan, single commit, force-pushed) never carries email addresses, phone numbers or people's names. The `boxbyte-snapshot` branch (orphan, single commit, force-pushed) holds the Box Byte batch file; it never carries LinkedIn/Sales Navigator URLs or review notes. The `research-snapshot` branch (orphan, single commit, force-pushed) carries only public professional details (name, title, company, LinkedIn profile, source); never emails, phone numbers or addresses. Secrets live in GitHub Actions secrets only. The `data-snapshot` branch (Oct 13, 2026) was a stopgap from before the lock and held a readable `data.js`; the site build no longer falls back to it and the branch was deleted in GitHub (both Dec 16, 2026). Never put readable data on any branch again, as a stopgap or otherwise: with no Zoho secrets the build fails and the site keeps its last copy.
- Meetings with no linked contact are published without titles (`redact_unlinked_meetings`); the calendar includes personal events.
- The Zoho client is read-only (`ZohoCRM.coql.READ,ZohoCRM.modules.READ`). Don't add write scopes. The only write connection is the backend's own (`ZOHO_WRITE_` secrets), used by `backend/zoho.js` for the named change kinds and by `backend/boxbyte.js` for Box Byte's leads (new contacts with their companies, edits to contacts tagged BoxByte, notes); it has no delete scope and is never used from the page, a workflow step or a script.
- The `shruti-snapshot` branch (orphan, single commit, force-pushed) carries only `shruti.sealed.json`.
- The `invites-snapshot` branch (orphan, single commit, force-pushed) carries only `invites.sealed.json`.
- The `liexport-snapshot` branch (orphan, single commit, force-pushed by hand) carries only `liexport.sealed.json`: who Mack and Shruti are connected with, when they wrote to whom and how each person was graded. It never travels in plaintext, only the LinkedIn refresh opens it, and message text never leaves the scratch folder.
- The `partners-snapshot` branch (orphan, single commit, force-pushed) carries only `partners.sealed.json`.
- The `tgmatch-snapshot` branch (orphan, single commit, force-pushed) carries only `tgmatch.sealed.json`; Telegram names and the Zoho contacts they match never travel in plaintext.
- The `briefs-snapshot` branch (orphan, single commit, force-pushed by `meeting-briefs.yml`) carries only `briefs.sealed.json` and `briefs_state.sealed.json`; the briefs paraphrase conversations and name people, so they never sit on a branch in plaintext. What is on record with a person who has a meeting booked is sent to the Anthropic API from that job only; the company lookup sends only the company, its website or email domain, and the person's name and title to a web search, never an email address or phone number.
- The `inbox-snapshot` branch (orphan, single commit, force-pushed from Hemang's laptop by the feed when the mail changes) carries only `inbox.sealed.json`: automated finance and e-signature mail for the hourly ops job, never payroll or pay mail (pay amounts stay out of the dashboard, Mack, Dec 7, 2026). The site build never copies it.
- The `timestation-snapshot` branch (orphan, single commit, force-pushed hourly by `timestation.yml`) carries only `timestation.sealed.json` and `content.mac`, and the `pay-snapshot` branch (orphan, single commit, force-pushed by hand) only `pay.sealed.json`: hours, rates and pay never travel in plaintext, never in the whole data, and reach only logins that see the Accounting tab (see Payroll and TimeStation). TimeStation is read, never written.
- The `ops-snapshot` branch (orphan, single commit, force-pushed hourly by `ops-scan.yml`) carries only `ops.sealed.json` and `ops_state.sealed.json`. The teammates' WhatsApp chats, the bot's call commitments, the finance and legal mail, the clients' recent messages on signed deals and incoming agreements with what Zoho holds on the sender are sent to the Anthropic API from that job only, with addresses and numbers scrubbed where the job can, and what comes back quotes them, so it never sits on a branch in plaintext. Each person's tasks reach only their own browser (see Round 2); the clients' words behind a finished-project flag reach only logins that hold all the data.
- The `missed-snapshot` branch (orphan, single commit, force-pushed daily by `deal-signals.yml`) carries only `missed.sealed.json` and `missed_state.sealed.json`. Recent messages and calls with people outside the two campaigns, people not in Zoho included, are sent to the Anthropic API from that job only, scrubbed of links, addresses and numbers; what comes back quotes them, so it never sits on a branch in plaintext. `cal_all` and `touch_all` are worked out inside the lock step and exist only in the locked bundle; a meeting's title is included only when a Zoho Contact is on it.
- The `bbtrack-snapshot` branch (orphan, single commit, force-pushed by hand) carries only `bbtrack.sealed.json`: who Box Byte wrote to from our LinkedIn accounts and how they replied, by name and profile, never message text; it never travels in plaintext.
- The `coach-snapshot` branch (orphan, single commit, force-pushed daily by `deal-signals.yml`) carries only `coach.sealed.json`: the sales research library and the scored calls. Transcripts of recorded calls with people outside the team are sent to the Anthropic API from that job only, with links, addresses and numbers removed; the sentences kept from them name what people said, so they travel sealed and reach only logins that hold all the data. The research step is given a topic only, never a record of ours; it keeps its own summary with a link to the page, never a copied passage, and never a point whose page the search did not return.
- The `drafts-snapshot` branch (orphan, single commit, force-pushed daily by `deal-signals.yml`) carries only `drafts.sealed.json` and `drafts_state.sealed.json`; the drafts, the situation written for each person, the notes and the comparisons quote and paraphrase conversations, so they never sit on a branch in plaintext. Since Dec 17, 2026 what is on record with every contact who has a conversation on record, the team's own sent messages as examples with names masked, the edits saved under a draft and the words pasted with I sent it are sent to the Anthropic API from that job only, with links, addresses and numbers removed. Since Dec 24, 2026 that is only the people a run writes for or compares (see Suggested messages for whoever is due one). Any job here that sends text to the Anthropic API sends the same text to Claude Code on the team's Claude plan instead while that token is set; nothing else about what may be sent changes.
- The `wishes-snapshot` branch (orphan, single commit, force-pushed by `deal-signals.yml` while an occasion is near) carries only `wishes.sealed.json`: the wishes Claude wrote for people we have talked with. They name people and rest on conversations, so they never sit on a branch in plaintext. What was said with a person who is due one is sent to the Anthropic API from that job only, with links, addresses and numbers removed. A birthday leaves the Zoho pull as a month and a day, never the year, and nobody's faith, origin or background is ever guessed or kept.
- The `signals-snapshot` branch (orphan, single commit, force-pushed daily by `deal-signals.yml`) carries only `signals.sealed.json` and `state.sealed.json`. What Founder Network people said is sent to the Anthropic API from that job only, and the result travels sealed; quotes never sit on a branch in plaintext.
- A message marked as sent on the dashboard ("I sent it") is kept in the backend's database as who, the day and the channel. It is never written to Zoho as a note or anything else, and the mark never holds what was said. Since Dec 17, 2026 (Hemang) the words may be pasted with it, optionally: they are kept sealed under a key only the backend holds, handed only to the daily drafts job with its own proof, never returned to any login or shown on the dashboard, never written to Zoho, and removed with the mark. No pasted message, real name or real conversation goes into the repo, a test fixture, a commit message or this file.
- Since Ask Claude shipped (Dec 9, 2026), the page also sends records to the Anthropic API, through the backend only and only when a signed-in person asks: what the open screen or the one person starts from (all of one person's record when a message is written for them with Write one now) and, since Dec 23, 2026, whatever Claude asks to look up while it answers (people, companies, deals, emails, chats, notes and whole call transcripts), only ever from the data that login has already unlocked in its own browser. Never an email address, a phone number, a meeting link or a passcode, never pay, never what the bot labels personal, never the title of a calendar entry with no Zoho Contact on it, and never a Do Not Contact record's draft. The page shows what was looked up under the answer. Since Dec 28, 2026 a button on a person's page copies that person's record, with the same things taken out, for an AI agent of the reader's own: to the clipboard only, never sent anywhere by the page. The backend keeps counts and edited drafts, never the records or the questions; the activity log adds who was on which section for how long and which briefs and lists were opened (Zoho contact ids and the page's own headings), never an IP address, search text or anything typed, readable only by logins with the Activity log permission (Hemang, Mack and Himanshu) and deleted after 90 days. Cloudflare holds the edited drafts in D1, behind the same logins.
- Legal review sends the pasted or uploaded document's text to the Anthropic API, through the backend only and only when a login with the Legal review permission asks for a review (Mack, Shruti, Hemang and Himanshu at the start), with what Zoho holds on the sender only when a full login ticks it. Since Dec 11, 2026 (Hemang) a finished review is kept with its document in the backend's legal history, sealed under a key only the backend holds (only the score and counts are readable there), for everyone with Legal review; nothing of either is kept in the browser or on a branch, and nothing is deleted, only archived. The backend keeps one count row per review. Files are read in the browser and are never uploaded as files. No real agreement, party name or clause goes into the repo, a test fixture, a commit message or this file.
- The `candidates-snapshot` branch (orphan, single commit, force-pushed) carries only `candidates.sealed.json`; candidate names, resume summaries, screening notes and Drive links never travel in plaintext, and the dataset never holds contact details, rates, visa or work-authorization facts.
- The `firms-snapshot` branch (orphan, single commit, force-pushed) carries only `firms.sealed.json`; it lists where the team's connections work and, by LinkedIn profile slug, skill keys read from the LinkedIn exports, so it never travels in plaintext; it never carries a name or message text.
- The `resources-snapshot` branch (orphan, single commit, force-pushed) carries only `resources.sealed.json`; the people list names people and carries LinkedIn profiles, so it never travels in plaintext.
- The `sheet-snapshot` branch (orphan, single commit) carries only `sheet.sealed.json`, the 90-day sheet's Follow up B2B names through Dec 4, 2026 and its New B2B Partners Introduced names through Dec 1, 2026; they name people, so they never travel in plaintext.
- The `cos-snapshot` branch (orphan, single commit, force-pushed hourly from Hemang's laptop) carries only `cos.sealed.json`. The Chief of Staff feed never travels in plaintext, never includes what the bot labels personal or family, and never changes anything in `C:\chief-of-staff`.
- The `lidm-snapshot` branch (orphan, single commit, force-pushed) carries only `lidm.sealed.json`; LinkedIn message text never leaves the scratch folder, and the reviewed notes travel only sealed.
- The `mail-snapshot`, `linkedin-snapshot` and `p3-snapshot` branches (orphan, single commit, force-pushed) carry only Zoho contact IDs, dates, counts, flags and our own mailbox names: never names, email addresses, LinkedIn URLs, subjects or message text. The repo is public, so anything else private travels sealed or not at all.
- A demo login (role Demo) is handed only the demo part's key: a made-up firm built by the site build from counts of the real data, never a real record, name or amount. The counts and the real names used to keep the made-up names clear of them stay inside the build and are never written to the part, a log line or a branch. A demo login reaches the real backend only to sign in, check its session, sign out, send its visit tally and read its own look (the logo, company name and accent a manager set for it); never Zoho, never the Anthropic API.
- A demo login's look is set only by a login that manages logins. The backend reads only the public website a manager typed, over https, never an address inside a network, and keeps the logo only as a PNG the manager's browser drew. A prospect's name, site or logo never goes into the repo, a test fixture, a commit message or this file.
- The site is public but its data is published only as `data.lock.json` and the files it names, locked with a key the backend hands only to a signed-in device (see Logins); a login limited by role is handed only its parts' keys, never the data key, and a part file never carries an email address, phone number, meeting, note, message or contact record (see Roles), except the Box Byte part, which carries Box Byte's own contacts with no email address or phone number and their meetings with no title or place (see Box Byte's own login); each person's task list is a part of its own whose key only that person is handed (see Round 2); the key comes from `MAIL_KEY`, which no teammate holds. Passwords, `MAIL_KEY`, the Cloudflare token, the Claude API key and the Claude plan's token (`CLAUDE_CODE_OAUTH_TOKEN`) live in GitHub secrets only: never in the repo, a branch, a commit message or a chat. A password never leaves the browser it is typed in and is never stored; the Logins screen shows a new one once and keeps it nowhere. Never deploy readable data files; the workflow checks they are gone before uploading. People are added, changed and removed on the Logins screen, never by editing the database by hand; after `MAIL_KEY` or `DASH_PASSCODE` changes, rerun the backend workflow, then the site build.
- Dates display in Central time (CT); the refresh schedule is stated in IST.
- US spelling throughout.
