# Founder Network

Files: `artifact/fn-today.js`, `artifact/fn-today.css`, `artifact/fn-engine.js`, `artifact/fn.js`, `artifact/fn.css`, `scripts/fn_import.py`

Tests: `tests/fn-today.test.mjs`, `tests/fn-engine.test.mjs`

**How it stands** (Dec 30, 2026)

- The tab opens on Founder Network Today (`fn-today.js`), which has the B2B tab's three views: Work, Meetings and Numbers. A new card needs its id in `PLACE` there; a test holds that. The older views (`fn.js`) are behind its Show the classic views button and are drawn only when it is pressed (Dec 26, 2026, [Kept dates, notes read once, and closed views not drawn](page-shell.md#kept-dates-notes-read-once-and-closed-views-not-drawn)); both run on `fn-engine.js`.
- Someone is in the Founder Network when their Relationship Type in Zoho holds Founder Network: people the core team vouches for, so the page says people, not founders.
- The overview card (a ring and bars) is the filter. There is no CRM owner filter.
- Anyone who also carries the B2B tag is worked on the B2B tab and left off the lists here by default, but the scorecard counts them in both campaigns.
- Priority means what Hemang set on Dec 18, 2026: 5 no business talked yet, 3 talked about business but no meeting or less interested, 1 interested or helping us. The rules of Dec 6 and Dec 8 below are history.
- The scorecard runs from Aug 17, 2026 to Jan 31, 2027 (`DEFAULTS` in `fn-engine.js`). The weekly goals of 40, 15, 8 and 2 are starting assumptions.
- Whether a reply is owed comes from `waitingOn` in `follow-rank.js`, and meetings held from `met_days`; neither is worked out here.
- Wherever this tab names a contact it says on which platform we talk with them and how much, and the Where we talk filter under the head keeps only the people of one platform on every card. A new list of people here needs both (`wayHead`, `wayCell` or `wayNote` in `fn-today.js`); the counting is [Where we talk: the count, the column and the filter](where-we-talk.md#where-we-talk-the-count-the-column-and-the-filter).

**Also changed by**

- [Follow up in this order, WhatsApp and reactions](follow-up-lists.md#follow-up-in-this-order-whatsapp-and-reactions)
- [Today's queue reads what was said, on every channel](follow-up-lists.md#todays-queue-reads-what-was-said-on-every-channel)
- [Possible deals from a daily review](deals-and-targets.md#possible-deals-from-a-daily-review)
- [Add to B2B](zoho-changes.md#add-to-b2b)
- [One meeting rule and one count on every tab](meetings-and-briefs.md#one-meeting-rule-and-one-count-on-every-tab)
- [Dec 7, 2026 fixes](rounds.md#dec-7-2026-fixes)
- [Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need](rounds.md#dec-21-2026-calls-priority-33-a-reason-to-leave-99-the-vendor-role-and-platform-providers-by-need)

Oldest first below; where two entries disagree, the newer one stands.

## The classic Founder Network tab: its files

`artifact/fn-engine.js`, `artifact/fn.js` and `artifact/fn.css`: the Founder Network tab, shared by the private Claude Dashboard (uploaded as `files/fn-engine.js`, `files/fn.js`, `files/fn.css`, loaded after `network.js`) and the passcode-locked public site (the workflow copies them into `site/`, gitignored there; loaded after `qa.js`, stylesheet linked in the `#fn` section).
On the site the tab runs on Zoho alone until the imported files arrive sealed: by Hemang's decision (Oct 24, 2026) the Telegram, Fireflies, Outlook and LinkedIn files may reach the public site, but only as `founder.sealed.json` (scripts/seal.mjs) on the orphan `founder-snapshot` branch, opened by `MAIL_KEY` inside the lock step; never in plaintext on any branch.
Without them the Sources view says Not in this build.
`fn-engine.js` is pure functions (no network, no writes) shared by the page (`window.FN_ENGINE`) and the Node tests.

## fn_import.py: the imported Founder Network files

`scripts/fn_import.py` (Python standard library): builds the Founder Network file datasets from a scratch folder (`telegram`, `fireflies`, `outlook`, `sources`); removes phone numbers and email addresses from text, keeps Outlook to dates, counts, flags, the other side's domain and a 15-word note.
Its inputs and outputs (the Telegram export, the reviewed roster, review notes, Fireflies pulls, Zoho emails used for matching) stay in a scratch folder, never in the repo.

## Tests for the Founder Network engine

`tests/fn-engine.test.mjs`: Node tests for the engine on synthetic fixtures only.

## The classic Founder Network tab (#fn)

Founder Network tab (`#fn` on the private Claude Dashboard and the public site; `artifact/fn.js` takes the section over by prepending `#fnx-root` and hiding the older cards with CSS, the older Founder Network cards stay in `site/index.html` underneath): one founder per Zoho Founder Network contact (`qa_contacts` to `qa_contacts_4` with Founder Network in Relationship Type), plus contacts tagged `Founder_Network` without it, plus everyone named in Telegram who isn't one.
Datasets: live `fn_events` and `fn_tasks` (COQL on Events and Tasks whose Who_Id is a Founder Network contact, loader as the page's), shared `deals` and `sign_docs` (agreements worked out as the `agreements` calc does), and uploaded files `fn_reach` (hand review of outreach candidates), `fn_tg_people` (the reviewed Telegram roster: chat priority, LinkedIn slug, mentions, asks, the Zoho match found at import and an optional review note; nested fields as JSON text), `fn_tg_photos`, `fn_tg_log` (team decisions and tracker counts), `fn_ff_meetings` and `fn_ff_links` (Fireflies calls matched by Zoho email, exact attendee name or exact attendee email local part; Asinpa calls and interviews skipped), `fn_outlook` (hand-checked team mail and calendars: counts, first/last dates, two-way flag, their domain, identity, note), `fn_sources` (import times), `mack_network`, and `li_dm` (Mack's reviewed LinkedIn conversations, joined by Zoho contact id, which is the only key that file carries).
Engine (`fn-engine.js`, settings in `DEFAULTS`): identity tiers confirmed (Zoho ID, LinkedIn profile, Zoho email), likely (unique exact first and last name), possible (reordered or extra name words, last name within two letters, nicknames, doubled letters) which waits for review; never joined on a similar name alone; an import-time match is reused while that Zoho record exists.
Actions: Zoho tasks are recorded commitments (owner only from a teammate's name at the start of the subject; more than `taskStaleDays` = 45 days overdue asks to close or re-date), upcoming meetings ask for preparation, past Zoho meetings still Scheduled or blank ask to record the outcome (stale after 45 days), team-calendar meetings missing from Zoho ask to be logged, a meeting 7 to 60 days ago with nothing after asks for a follow-up, P1 quiet 30+ days or P3 60+ days asks to reconnect, Telegram asks and our team's Fireflies action items from the last `callActionDays` = 60 days are proposals needing review, and high-severity data issues become Fix in Zoho items; nothing gets an owner or due date the source doesn't record.

**A reply owed on LinkedIn** is a fifth action kind, `reply` (Hemang, Nov 19, 2026), beside commitment, proposal and rule: the thirteen-item “waiting on us” list Mack wrote by hand on Nov 10, 2026 existed because a partner who wrote and got no answer appeared in no queue at all — the B2B queue only reads contacts carrying the B2B tag, which this tab leaves out by Mack's rule, and nothing here read a conversation.
It fires on the reviewed `reply_needed` flag (set at import when their last message asked or offered something and nobody answered it), from `li_dm` for Mack and from `linkedinConn.dm` for Shruti, whose export carries `dm` on the connection row and joins by profile like the rest of it; Mack's rows carry `last_in`, hers carry `last`, which is their message whenever a reply is owed.
It mirrors B2B Today's rule: dropped past `replyDays` = 120 (`LI_REPLY_DAYS` there), and dropped once a meeting was held after their message or any meeting is booked.
The owner is the account it is owed from, which the source records, and the next step is Shruti's reviewed `respond` where she wrote one.
Status Overdue so it reads Below target rather than On track, `stale` past 45 days so a fresh reply ranks first, and never Urgent — `isUrgentAction` still takes only commitments and imminent prep, by the rule that only Highest-priority overdue tasks and recent unrecorded meetings are Critical.
The Overview gets a Waiting on us tile (`cc-fx-tile-reply`) that opens the Action Center filtered to the kind.

**Email is not covered, and the tile's hint says so**: `fn_outlook` records counts, dates and a two-way flag but never who wrote last, so a thread owed by email cannot be seen from here — which is what most of the Nov 10 list was made of (a HIPAA pricing answer, an MNDA redline, contractor terms, a capabilities list, a partner deck).
Closing that needs the Chief of Staff feed's mail dataset extended past B2B prospects, so the engine gains the direction `b2b_mail_people` already has.
Approved Nov 20, 2026 (Hemang) and scoped to every Zoho contact the feed can match, not just Founder Network; not built yet, and it has to start from the running feed script, not the stale copy in this repo (see the Chief of Staff tab above).
Planned shape: the engine reads the feed's mail rows by Zoho contact id, the way it already reads `li_dm`, and `fn_outlook` stays as the hand-checked historical record rather than having its schema changed through `fn_import.py`.
Tests: 11 cases in `tests/fn-engine.test.mjs` on synthetic fixtures, including the suppression rules and that email alone never produces one.
One status engine (Critical, Below target, At risk, On track, Completed, Needs verification, Stale data) colors every target, action and source; only Highest-priority overdue tasks and recent unrecorded meetings are Critical.
Priority engine: points for Zoho Priority 25, open deal or unsigned agreement 20, relationship 15, open commitments 15, introductions 10, recency 10, meeting within 7 days 5; bands High 55+, Normal 30+, Nurture; Urgent overrides on an overdue (not stale) commitment or a meeting within 2 days; Needs review for people not in Zoho or with an unconfirmed identity; every point carries its reason and missing signals are named.
Pipeline stages are derived from evidence (Identified to Closed or nurture, rules in `STAGE_RULES`).
Targets from Mack's Oct 17 scorecard (450 contacts, 150 meetings, 25 agreements sent, 10 signed, 15 open opportunities, 7 closed) over Aug 17 to Dec 18, 2026 (carried on to Jan 31, 2027 on Dec 24, 2026), paced from where each count stood on Aug 17.
Start a conversation (first on the Overview, red because each one is waiting on us; `E.outreach`): two founders at a time, from Founder Network contacts in Zoho with a full name, not Do Not Contact, Priority 9, 11 or 99, or also Client, Referral Partner or Vendor, with no meeting held or booked, no deal or agreement, no open commitment and no email in the last `outreachQuietDays` = 14; people the team is already talking to by the Telegram notes (`TALKED_RE`: met, lunch, a call, family, client or vendor) are left out and listed.
Ranked by priority (P1 40, P3 25, P5 10), LinkedIn connection 15, endorsements 10, two-way email 10, a Telegram mention in 45 days 10, an introduction 10, known role 5.
Each card shows why, what's on record (Outlook counts and dates, LinkedIn since and ties, the latest Telegram mention and team notes) and a draft for Mack: email when Outlook shows earlier mail (dates only), a LinkedIn message when connected, else a LinkedIn connection note of 300 characters at most; never quotes earlier mail.
`fn_reach` (uploaded file, from `reach_review.json` via `fn_import.py telegram`) holds the hand review: reach with a draft written from the team's notes (it wins over the template), talked, or skip, with why.
Views: Who to reconnect with, Client or partner, Overview, Action Center (filters, search, sort, 25 a page, CSV), Founders (directory with profile drawer: priority reasons, open actions with evidence, identity table, facts, issues, notes, timeline), Pipeline, Activity, Data quality (evidence, change to make, open or create in Zoho, CSV), Sources (live or imported, status, records, last import, limits, join confidence), Targets and rules.
Calcs `fn_founders`, `fn_actions`, `fn_targets` document the figures.
By Mack's rule (Oct 24, 2026), anyone carrying the B2B tag (`b2bTag`, `isB2BTagged`) is left out of the whole tab (since Dec 24, 2026 the scorecard counts them; the lists still leave them out), because from that point Shruti tracks the journey on B2B; Zoho is not changed.
A contact with Relationship Type Referral Partner but no B2B tag is shown as In the B2B campaign, never flagged In Zoho, not Founder Network.
Priority 9, 11 and 99 (`hiddenPriorities`) are left off every list, action, pipeline, data-quality and outreach view (`isShown`); the scorecard is counted before that filter, so signed P99 partners outside B2B still count toward agreements signed and deals closed, and their profiles open from the scorecard lists.
Read-only: completing tasks, adding contacts and merging duplicates happen in Zoho.
Telegram, Fireflies, LinkedIn and Outlook details reach the public site only sealed (see Layout), never a branch in plaintext, and never Zoho.

## Who to reconnect with (classic view)

Who to reconnect with (the tab's first view, Mack's Nov 6 spec; engine `reconnect`, `lastTouch`, `lastSignal`): his acceptance test is "it should remind me of the person I have forgotten", and his limit is about 200 people, not 500.
Three counts across the top, his first question first: how many of the network carry the B2B tag and are therefore hidden (Shruti tracks those on B2B), how many are left here, how many have never been contacted.
Then a section per Priority (1, 3, 5, no Priority set), each sorted by last contact, longest-quiet first, reversible.
Last contact is only a held meeting, a recorded call or an email — never Zoho's `Modified_Time`, which moves whenever anyone edits a field; a Telegram mention or a LinkedIn connection shows on the second line as a signal, never as contact, so "no contact on record" stays true.
People never contacted sort after the quiet ones in their Priority, because there is no date to rank them by.
Each of the three cards opens its own people in an inline list under the cards with a Close button (`st.reconnect.open`, `CARDS`; Hemang, Nov 9, 2026), carrying Priority as a column since the list spans every Priority: an inline list rather than a jump to the Founders directory, because the B2B card's people are filtered out of that view and would vanish.
`reconnect` returns `b2bRows` built with the same predicate as the `b2bTagged` count, so each list is exactly as long as the number on its card.
A card with nothing to show is disabled.
The hide-B2B toggle reports how many it removed, and turning it off re-runs the engine with the tag unset rather than filtering the rows, so the B2B people come back with their own groups intact.
`reconnect` counts the B2B-tagged from `model.all`, not `model.founders`, which `isShown` has already filtered.

## Client or partner (classic view)

Client or partner (Hemang, Nov 9, 2026; engine `commercial`): two scores per person, independent, because they are independent properties — a signed referral partner can also buy from us.
Could buy: an open non-partner deal in Zoho, a hand grade of `client` in a LinkedIn export, a buying kind (`CLIENT_KINDS`), a budget-holding title (`BUYS_TITLE`).
Could bring us clients: a referral or platform partner deal, a partner kind (`PARTNER_KINDS`), the export's `refer` note, an A or B fit grade.
`NO_BUDGET_KINDS` (employee, student, investor) scores nothing on either side and says so.
Priority adds to both (P1 10, P3 5), since the team's own read is evidence.
Verdict at 40 (Client / Partner / Both) and 25 (Possible); below that, No evidence.
Every row carries the reasons it scored on, so a wrong call is visible rather than plausible, and the view says how many people carry a hand grade at all.
The LinkedIn grades reach it through `f.linkedinConn`, which now carries `fit`, `type`, `why`, `refer`, `client` and `net` from both `mack_network` and `shruti_network`; `shruti_network` has to be in the build for her half.

## Founder Network Today

`artifact/fn-today.js` and `artifact/fn-today.css`: **Founder Network Today** (Hemang, Dec 6, 2026; designed from a research brief on relationship-intelligence and partner-activation practice, previewed from the `fn-today-preview` branch, made public the same day).

**Public passcode-locked site only**: the workflow copies both into `site/` (gitignored there), the stylesheet is linked in the `#fn` section and the script loads after `partners.js`, before `rowlinks.js`.
It mounts as the first child of `#fnx-root` and hides the classic views behind a Show the classic views button (`.cc-ft-today` on `#fnx-root`); fn.js is unchanged, so the private Claude Dashboard keeps the classic tab.
The view rebuilds the same engine input fn.js builds (`buildSrc` is duplicated, not shared, because fn.js keeps it private) and runs `FN_ENGINE.run`.
Rules are pure functions (`window.FN_TODAY`, `module.exports`; tests `tests/fn-today.test.mjs`, synthetic).
Scope: founders in Zoho, not B2B-tagged, not Priority 9 or 11, not Do Not Contact; signed partners (P99) are **included**, because activating them is the work.
One owner filter (Assigned) drives every section and is remembered in `cc-fn-today-owner-v1`.
Order: summary line; **This week** first (Hemang: founders we wrote to, two-way conversations, meetings held, introductions received, each a Mon–Fri column chart against a dashed daily goal, plus an 8-week rhythm grid (Hemang, Dec 6, 2026: the three trend bar charts confused where to look): one row per measure, one cell per week shaded against that row's own best week, the running week dashed, and a verdict line comparing the latest finished week (this week on a weekend) with the average of the weeks before it; goals `SET.weekGoals` 40 / 15 / 8 / 2 are starting assumptions from the scorecard, flagged on the page as too high for what the last 8 weeks show); Do this next; Today's queue; Pace against Mack's scorecard (bullet bars, expected-by-today tick, still to go, needed a weekday; meetings counted from every source this page reads, with the classic count beside it); Where each founder stands (horizontal funnel bars, striped amber for gone quiet); Agreements and activation; Introductions received; Network health (stacked bars per Priority, warmth).

**A real touch** is a meeting held, a recorded call, or an email or message either way, from fn.js's activities, the Chief of Staff `cos_digest` latest time and direction per channel (email, Telegram, WhatsApp, Fireflies), `ff_summaries`, Zoho `meetings`, conversation notes through `CC_NOTES` (sent/first/followup out, theirs in), Mack's `li_dm`, Shruti's dm on her connection, and `li_twoway` by profile slug; a deal, task or Telegram mention never counts.

**Whose move**: a message from them newer than anything from us, within `replyDays` = 30, is a reply owed (never a courtesy, an accepted invitation or "I will come back to you" since Dec 23, 2026); otherwise the newest live conversation note's direction.

**Stages** (computed, never typed): Known, Reconnected (we wrote in 90 days, nothing back), Two-way (they wrote or we spoke in 90 days, never met), Met, Partner-qualified (met and LinkedIn grade A/B, a referral note, or partner score 40+), Agreement sent, Signed, Activated (one introduction: Introduced By, or a client deal Referred By them), Repeat referrer (two+), Not a fit (grade X or declined).

**Queue**: commitments first by kind then oldest (reply owed, meeting prep, a step a note says we owe at Urgent/Soon, follow-up 2–14 days after a meeting with nothing sent, chase a signature after 5 weekdays, overdue Zoho task), then one next move per founder by score = 100 × (0.30 whose move + 0.25 stage leverage + 0.20 fit + 0.15 overdue against the Priority cadence + 0.10 timing); at least `minMoves` = 4 places always go to next moves and at least 2 to dormant strong fits (A/B or P1, 180+ days quiet); Fix in Zoho items fold away.
Cadence by Priority: P1 30, P3 60, P5 90, P99 30, unset 120 days.
Warmth = Σ weight × 0.5^(age/90), meeting 30, call 25, email from them 15, message from them 10, anything from us 3; 60+ warm, 40–59 cooling.
Done ticks live in `cc-fn-today-ticks-v1`, this browser only, for the Central-time day.
Limits stated on the page: introductions given are recorded nowhere; the digest keeps only the newest message each way per channel, so weekly counts read low, never high; all five signed Founder Network partners carry the B2B tag and are worked on B2B Today, so the activation board is empty and says why; the scorecard period ends Dec 18, 2026 and needs new targets.

**Every count opens its records** (Hemang, Dec 6, 2026): `clickable` makes any node a list opener into the shared drill under its card, and the drill takes `{r, detail}` items (a Detail column appears when any carries one) or light rows for people outside the scope (`rowOfF`, introduced people).
Wired: the verdict's owed, replies, next moves and meetings; each tile's daily columns and last-week count (`listFor` over the same predicates as `weekMeasures`); every rhythm cell and the latest-week figure; each scorecard row's bar and actual (the target's own `rows`, mapped back to founders); each stage bar and its gone-quiet segment; the activation box counts, activated, signed and B2B-signed counts; introductions per founder and in total; every health segment, percentage and count; and the queue's done count.

**The full Chief of Staff history** (Hemang, Dec 6, 2026: use Telegram, Outlook, Fireflies and the LinkedIn exports to prioritize): the view fetches `cos_feed` through `CC_LAZY` once and `feedIndex` (cached per feed object) reads every item a founder takes part in — email, WhatsApp, LinkedIn by direction (they sent it = in; we sent it = out; a third party's mail with them on copy is neither) and Fireflies attendance as a call — so warmth, whose move and the weekly counts no longer depend on the digest's newest-message-each-way.
The bot's Telegram is the team's own chats, so a founder named there in full (first and last name, or a name variant from the reviewed Telegram roster) is a **mention**: never contact, only the timing signal "Team discussed on Telegram" for `mentionDays` = 14; a name two founders share is never matched, a message naming four or more founders is a list and is skipped, and links, addresses and numbers are scrubbed from the snippet.
Open bot commitments made by our side to a founder are **We promised** items under We owe (older than `staleCommitDays` = 30 they fold into clean-up as Close in Chief of Staff).
Fireflies action items under one of our names (`ourCallActions`) become the How of a meeting follow-up, or, past the follow-up window with nothing sent since, the founder's next move From the call — proposed, not a promise.

**Founders to bring into the network** (card `#ft-bring`, after the queue; `prospects`): LinkedIn connections of Mack or Shruti (`mn_rows`, `sn_rows`) titled founder, owner, CEO, president or managing partner (not vice president), not Founder Network, not B2B, not Priority 9/11, not DNC, not our team, not grade X; Already talking (a live reviewed DM, a two-way thread in `li_twoway` for that account, or a recorded call) newest first, then Strong fit never spoken to (grade A/B); each says whether to set Relationship Type in Zoho or add them.
On Dec 6: 37 founders with feed history (871 touches), 205 founders mentioned, 25 open promises, 394 talking and 394 strong fits to bring in.

**Look** (Hemang, Dec 6, 2026: dashboard look, cleaner, with color): each card carries a section hue (`TONE`: indigo, violet, teal, tab-scoped like `--ft-accent`, with dark steps) and a line icon (`ICON`), a hero band holds the title, the verdict, the owner filter and sources, tiles are tinted by status with the number against its goal still saying it in words, and pills are filled.
Today's queue shows 8 rows (what we owe first, at least 4 places for next moves), one line each; Details opens the why, how, chips and draft under the row (`st.rowsOpen`), and Show all lists every open item.
Single-column order kept (the layout question went unanswered).
Undo: drop the two files from the workflow `cp`, the `<link>` and the `<script>`; fn.js needs nothing.

**Roles, owners and the B2B handoff** (Hemang, Dec 7, 2026, after Mack's Dec 7 sales engine call; built on branch `fn-roles-preview`): Founder Network means people a core teammate (Mack, Hemang, Shruti, Himanshu, Vansh) vouches for, never company founders.
Relationship Type is a multi-select and each value is a role (`ROLES`, `rolesOf`): Client is **agreed** once any deal exists on the contact or their Account (any stage, `dealKindOf` over Deal Type); Referral Partner (or the B2B tag) once a referral agreement is signed in Zoho Sign; Platform Provider once their Platform Provider Agreement deal is at Closed; Employee/Contractor once an MNDA is signed (shown as Future employee when Personal is also set); Advisor once listed on either website (dataset `site_advisors`, fetched by `fetch_zoho.py` from the public Tech-Transpire `site/src/data/advisors.json` and TLS-Website `src/data/team.ts` and `advisor.ts`, names and LinkedIn only, matched by profile slug or name; a failed fetch leaves the dataset out and the page says the check did not run); Private Advisor (people who advise but cannot be seen to, e.g. a close advisor of Mack's) is agreed when marked.
Otherwise a role is **pursued**.
Introducer and Personal are labels, never pursued or agreed.
Values Advisor, Private Advisor, Employee/Contractor and Introducer were added to the picklist Dec 7, 2026 (1,245 contacts carried a value before and after).
Founder Network with no other value is a clean-up item (Add a role), as is a client role with no deal (Create the deal) and evidence Relationship Type does not show (`fixes`).
Ranking adds `angles` (weight 0.10; client 0.6, referral partner 0.5, platform 0.4, employee 0.25, introducer 0.25, advisor 0.1, capped at 1): more roles rank higher, a client slightly above a partner, an advisor low.
Owner chips are fixed to Mack, Hemang, Shruti, Himanshu (`SET.owners`, first name of Assigned) plus Not assigned or other; a Role chip filters to one role or No role set.

**With Shruti for B2B** (`ft-handoff`): Founder Network people who carry the B2B tag stay out of every count and are listed for Mack (owner Everyone or Mack) so he knows when to step in, on silence only (`stepInOf`): our last message unanswered 14+ days, or nothing from them for 30+ days after talking, both within 120 days; older silence is counted as dormant.
Step-ins join the queue as commitments (`Step in`, after replies).
B2B Today is unchanged.

**Possible deals not in Zoho** (`dealSignalsOf`): a client role with no deal, or buying phrases (`BUY_RE`: a proposal for, send a quote, pricing for, statement of work, needs help with…) in a conversation note in the last 90 days with no open client deal.
Recorded calls are deliberately not read: a summary covers everyone on the call and on Dec 7 most matches were a partner's deal or our own pipeline review.

**Create deal** copies the details (`CCZOHODEAL1`) and opens Zoho's New Deal page; the **Fill deal from dashboard** bookmark (`ccZohoDealFill`, Deals layout ids `Crm_Potentials_*`, read Dec 7, 2026) fills Deal Name, Next Step, Description and Stage Identify and types the Contact for the user to pick; Zoho still requires Deal Type, Branding and the Account, which the user sets before saving.
Checked against the live New Deal page without saving.

**Suggested for Founder Network** (`suggestions`, card `ft-suggest`, replacing Founders to bring in): Mack's or Shruti's connections not in Founder Network or B2B with 5+ messages from them and 3+ replies from us (Shruti's reviewed `dm`, `li_twoway`, Mack's `li_dm`), a recorded call, or a recommendation either way; LinkedIn only for now.
On Dec 7 that rule gave 704 people (661 on messages), ordered by number of reasons then most recent message.

**Introduced By is multi-select**: new field Introduced By People (`Introduced_By_People`, linking module `Contacts_X_Contacts`, lookups `People_Introduced` = the person introduced and `Introduced_By_People1` = the introducer; the other side shows People Introduced).
The 28 values of the single `Introduced_By_Contact` were copied Dec 7, 2026 and checked pair by pair; the old field is untouched until Hemang retires it.
`fetch_zoho.py` reads both (`intro_links`, `merge_introductions`) and publishes one `introductions` row per person and introducer in the old shape, so Partner view and this page need no change.
The private Claude Dashboard carries its own `introductions` COQL and still reads only the old field.

**QA pass** (Hemang, Dec 7, 2026: read it as a person would; fold, don't cut).
The page says people, never founders.
Stages are the relationship only (Known, Reconnected, Two-way, Met, Not a fit); Partner-qualified, Agreement sent, Signed, Activated and Repeat referrer are gone, because they assumed everyone was a referral partner.
After a meeting the move follows the role: referral partner pursued → Send agreement (expired → Re-send; signed with no introduction → Activate; an introduction on record → Thank and ask); platform provider → open or close the Platform Provider Agreement deal; employee or contractor → Send the MNDA; advisor not on either website → Confirm advisor; no role → Set their role, with `roleHint` (what the records suggest: a client deal, the commercial read, the LinkedIn grade, introductions); otherwise Book the next talk worded for the first role held (`TALK`).
Met with a role still to agree scores 0.95 stage leverage.
People with no role are one bulk clean-up item, not one row each; a client with no deal lives only under Possible deals.
The B2B partner row counts the B2B-campaign people too and says so; Advisor reads Not checked until the website check runs.
Suggestions leave out our team (the bot's internal people, or a Zoho record on our own company) and clients (Client in Relationship or Contact Type, or a client deal on them or their company), counted in a line.
Every card's method text sits behind an info button (`info`); the 8-week grid, the scorecard targets, referral agreements and activation, and cadence and warmth are folded (`fold`) under one line that keeps their numbers.
The week verdict is against the goal first, then the usual.
A chat-screenshot note's channel reads Chat screenshot, not Message.

## Mack's Founder Network view

**Mack's Founder Network view** (Mack, Dec 6, 2026 Founder Network call; built Dec 7, 2026 on branch `fn-call-dec6`, Hemang: "keep to the Mack view how he wants").
Founder Network Today now opens in his order.

**Scope chips** over the owner chips (`scope`, `SCOPES`, `cc-fn-today-scope-v1`): Everyone, Founder Network only (the default; not B2B-tagged) and Also in B2B (Founder Network people who carry the B2B tag), with counts (`scopeCounts`) for the chosen owner; once B2B people are in scope they are read like anyone else and the step-in list stays for the default scope only.

**Named on Telegram, not in Zoho** (`tgMissing`, card `ft-tg`, owner Everyone and no role only): the reviewed Telegram roster's people the engine matched to no Zoho contact, newest mention first, with Download CSV; a name the review marked low (not a person) is left out; the roster is the last import's (Oct 23, 2026 on Dec 7), so new names need the bot (`scripts/cos_fn_report_spec.md` §4).

**Telegram names matched by the team** (Hemang, Dec 8, 2026): the card's Same person / Different answers lived only in the browser that gave them (`cc-fn-tg-match-v1`); Hemang's 46 answers of Dec 7 (42 same person, 24 different) are now dataset `fn_tg_matches` (`{tg, verdict: same|diff, zid, name, at}`), sealed as `tgmatch.sealed.json` on the orphan `tgmatch-snapshot` branch, in the workflow's sealed loop and leftover check and `DS_DEFAULTS`.
`buildSrc` gives each Same person answer to that roster row as its Zoho match (`zoho_by: 'Reviewed'`, a confirmed hint in the engine's `HINT`), so the person leaves the card and their mentions and asks join the Zoho contact; Different answers filter the candidates for everyone (`tgVerdicts` merges them with this browser's).
A third verdict, `skip` (Dec 8, 2026, from Mack's Dec 7 review: Karan (with Hasib Aqil) is not a person, Tish (Landmark) is set aside until she reaches out), drops the roster row before the engine runs; its `name` carries the reason.
That review also added Lihong Wu, Rishikesh Patil, Pallav Dave (Priority 9), Darshana Sakroo, Uttam Patel and Tulika Prasad to Zoho, fixed Justin Tabb and Jaspreet Sahota (whole name in Last Name), renamed Aneri to Aneri Thakkar, set Mrudhul to Priority 9, and merged Sreekar P into Sreekar Pasupureddi and Ashwal KN into Ashwal Kalgodu.
Answers given later in a browser still live there until they are added to the dataset: download them with Download confirmed matches, rebuild `fn_tg_matches` (scratch `work/tgmatch`), reseal and force-push the branch.

**Follow-ups we missed, by Priority** (`missed`, card `ft-missed`): people with any contact on record, past their Priority's cadence, last contact within `missedWithin` = 365 days, most recent slip first; silence over a year is counted apart as quiet over a year, because ordering by longest quiet led with LinkedIn threads seven years old.
A follow-up done but not on record is cleared by posting it in the Founder Network Telegram group (Mack's choice on the call, text or voice, no screenshot), which needs the bot to file it as a conversation note: specified in `scripts/cos_fn_report_spec.md`, not built in the bot yet; until then those posts stay mentions.

**Who we followed up with** (card `ft-log`): one day at a time, default yesterday, everyone in scope with a touch from our side that day (any channel the page reads), sorted by Priority; count only, no goal (Mack set none).

**Founder Network plus** combinations (`combos`, every role set one bucket per person, No role set included) and **Platform providers in the network** (`platform`: people whose contact or company has a Platform Provider Agreement deal, any stage, with the deal) in the Roles card; the agreed/pursued table folds under it.

**Priority review**: Founder Network is Priority 1, 3 or 9 (Mack), so Priority 5 or none on a Founder Network record (`reviewPriorities`, `priorityReview`) is named in the verdict with its list (256 on Dec 7).

**Ranking**: `urgency` (weight 0.15) is a need from the daily review in the last `urgencyDays` = 30 with no open deal, asked 1, implied `impliedUrgency` = 0.7, shown as a reason chip; `angles` went 0.10 → 0.15 and the rest scaled to keep the sum 1 (owed 0.22, stage 0.17, fit 0.13, overdue 0.10, timing 0.08).

**Who we spoke with on B2B Today counts B2B partners only** (Mack on the same call; `spoke.js`): an item counts when the person carries the B2B tag or the sheet lists them (its column is Follow up B2B); everyone else our side wrote to is listed under the notes not counted as Not a B2B partner, and the goal of 10 and the calendar follow the B2B count.
Tests: 2 added to `tests/fn-today.test.mjs` (144 pass).
Checked by injecting the branch's files into the live locked page in Chrome.

## Founder Network Review, Dec 7, 2026

**Founder Network Review, Dec 7, 2026 (Mack; built the same night on branch `fn-clients-first`, Hemang: items 1 to 4).**

**Founder Network + Client** (card `ft-clients`, first on the page; `clients` in `build`): Client and Founder Network both in Relationship Type, the same as Mack's Zoho view (Relationship Type includes all Client, Founder Network; tag is not May 2026 - 100 B2B), so 78 under the default scope chip on Dec 7; Everyone adds the B2B ones.
Mack's goal is 200, from the Founder Network itself, never ICP research.
Order: most recent contact first (Hemang, Dec 8, 2026; it was something we owe, then the strongest next move, then warmth), no contact on record last, warmest first among them; dates outside the current year show the year (`dayF`, page-wide); 10 rows, Show all, Download CSV.

**Referral partners not in the B2B campaign** (`partnerNoB2B`: Founder Network with Referral Partner or Reseller in Relationship Type and no B2B tag) is still computed but its card `ft-partnerq` was removed (Hemang, Dec 8, 2026: it read 0 and said nothing).

**Queue tiers** (`queueOf`): next moves sort client, then B2B partner, then the rest, the score deciding within a tier ("founder with client is the best one to approach, then founder with partner").

**Counts that add up** (`roleCounts`, `tally`, line `.cc-ft-tally`): the role chips count everyone in scope, B2B people included (they had been dropped under Everyone, which is why Mack's sums came out short), a Not marked Founder Network chip takes people tagged Founder_Network or named on Telegram with neither Founder Network nor a role in Relationship Type, and one line shows people = one role + two or more + no role set + not marked, every number opening its list.
The feed is now indexed for every Founder Network person whatever the scope.
Test added (149 pass).

**People in this view** (card `ft-list`, `listed`; Mack, Dec 7, 2026: pick a filter and see the data): everyone the Founder Network, CRM owner and Role chips select, as many as the chip says, each with Priority, owner, roles, Relationship Type as Zoho holds it, last contact, warmth and their best next step (something we owe first); 10 rows, Show all, Download CSV.
First on the page whenever a chip other than the default is set, after the two client cards otherwise.

## No CRM owner chips; People in this view is the sortable list

**No CRM owner chips; People in this view is the sortable list** (Hemang, Dec 8, 2026).
The CRM owner chips on Founder Network Today are gone and `owner` is fixed to '' (everyone), so every section counts the whole network; `cc-fn-today-owner-v1` is no longer read.
People in this view (`ft-list`) always shows (first when a non-default chip is set) and lists every selected person in one scrolling table (`.cc-ft-listwrap`, sticky header) with columns Person, Company, Priority, CRM owner, Roles, Relationship Type, Last contact (with year), Days quiet, Warmth (score, band below) and Next step, each sortable through `CC_SORT`.
Rendering all rows rather than 10 is deliberate: a sort over the first page would order only those rows.

## Overview replaces the Role chips and the counts line

**Overview replaces the Role chips and the counts line** (Hemang, Dec 8, 2026: the B2B Partner Funnel Overview's look, working as the filter; he found the chips complex).
Inside the hero, card `.cc-ft-ov` "Who is in the Founder Network": a ring with one slice per person by **main role** (`mainRoleOf`: the first role held in `ROLE_ORDER`, client before partner, Personal only when alone; else No role set or Not marked Founder Network), so the slices add up to everyone in scope (no legend: Hemang, Dec 8, 2026, it repeated the bars beside it; each slice names itself on hover); **Roles held** bars for every role held (overlapping), solid for agreed and light for pursued; and **To fix in Zoho** bars: No role set, Not marked Founder Network, Priority 5 or none.
Picking a Roles held or To fix bar lights the matching ring slice (`ringKey`), and picking a slice lights its bar (`.cc-ft-ovbar-mirror`).
Every slice and bar sets the page filter (`role`: a role key, `main:<key>`, `none`, `notfn`, `prio`; remembered in `cc-fn-today-role-v1`), selecting it again, the ring's centre or Reset view clears it, and the rest dims.
The Founder Network scope chips sit in the card's header.
The verdict lost its no-role and Priority sentences, which the fix bars now carry.
Colors `--ft-r-<key>` (indigo client, teal partner, violet platform, their half-tints for employee, introducer and advisor, amber no role, amber-red Priority review, grey not marked); labels and counts are always printed, so color never carries the meaning alone.

## People in this view is a drop-down from the overview

**People in this view is a drop-down from the overview** (Hemang, Dec 8, 2026: a list should appear only on clicking the graphic).
The `ft-list` card is gone; `drawListed` renders nothing until a slice, legend row or bar sets `role`, then appends `.cc-ft-ovlist` inside `.cc-ft-ov` under the three columns, headed by the selection and its count, with Close (clears the selection), the same sortable 10-column table and Download CSV; `listJump` scrolls it into view once per click.
The page filter is unchanged.
The Founder Network scope chips alone no longer open a list.

## Plain words for a role not yet agreed, and no blank next move

**Plain words for a role not yet agreed, and no blank next move** (Hemang, Dec 8, 2026).
The page never says pursued: a role ticked in Relationship Type but not agreed reads by what is missing (`ROLES[k].todo`): Client (no deal yet), B2B partner (not signed), Platform provider (agreement not closed), Employee or contractor (no MNDA yet), Advisor (not confirmed); the overview bars, Roles card column, list titles and notes use the same words.
The internal state is still `pursued`.
A row with no next move says why instead of a dash (`noMove`): Waiting on them since <day> when our side wrote last, else Nothing due yet with the last contact.

## Mack's review

**Mack's review** (Hemang, Dec 8, 2026: Mack reviews Priority, roles, missing details and follow-ups; everyone in the Founder Network goes to him first, and he hands people to Shruti by changing Assigned).
Four checks over everyone with Founder Network in Relationship Type who has not been handed over to B2B, never Priority 9/11 or DNC, each clearing itself once Zoho is fixed.

**B2B-tagged people are never counted** (Hemang, Dec 8, 2026, reversing the same day's B2B-included rule: anything in B2B is Shruti's, so only people only in the Founder Network count; any role within the Founder Network, Client included, counts unless they carry the B2B tag): `reviewOf` skips `r.handoff`, `build` feeds it `fnOnlyAll`, and `qa_checks`' `fnLive` drops `camps` `rp`.

**Priority doesn't match communication** (`reviewOf` in the rules module, `SET.reviewWindowDays` = 90, Hemang's rule: any communication either way in the window means Priority 1, otherwise 3; 99 is kept; Hemang did not pick between 90 days and a year, so the window is that one constant) and **We owe a reply or follow-up** (`owed.who === 'ours'`) read communication, so `build` works them out over every Founder Network person whatever the scope chip (`review`, with `people`) and the view publishes them as `window.CC_FN_REVIEW` with a `cc-fn-review` event, only when they change.

**No role beyond Founder Network** (none of the role values in Relationship Type and no B2B tag, the same as `needsRole`) and **Missing email, phone, LinkedIn, Account or title** need Zoho alone, so they are `qa_checks` rows `c-fn-norole` (medium) and `c-fn-missing` (low) on both dashboards.
Quality Assurance adds the first two (`c-fn-prio`, `c-fn-owed`) to its Contacts checks when `CC_FN_REVIEW` exists (`fnExtra`, `allChecks`), so on the private Claude Dashboard, which has no Founder Network Today, only the Zoho-only two show; the added two are left out of the clean score.
Founder Network Today's card `ft-review` (first after the overview) shows the four counts, each opening its list, and reads the Zoho-only two back from `qa_checks` so each number has one source; Open on Quality Assurance clicks the tab and sends `cc-qa-open`, which opens that check.
Done the same night in Zoho: the 104 Founder Network people with no Assigned were set to Mack.
A one-off review sheet (Claude Sheet "Founder Network review for Mack") was built for him but not sent; Zoho is the only source.
Tests: 3 added to `tests/fn-today.test.mjs` (153 pass).

## Who introduced whom

**Who introduced whom** (Hemang, Dec 8, 2026: Ketul introduced Hemal Doshi, Hemal introduced N people; card `ft-web`, right after Mack's review).
A network web (Hemang's pick over a tree) of every link in the `introductions` dataset (old `Introduced_By_Contact` and the new `Introduced_By_People`, merged by `fetch_zoho.py`), for anyone: Founder Network, B2B, our team or neither, so a chain never breaks where it leaves the network; scope and role chips do not apply.
Pure builder `introGraph` in the rules module (nodes, edges, `down`, `up`, `branch`, `longest`, `introducers` by reach); the view lays it out once with d3's force simulation (400 ticks, no animation, cached per link set in `webLayout` so redraws keep the picture still) and draws plain SVG with zoom and pan.
Dot color is the group (legend printed with counts; names always on introducers, others on hover, focus or in a selected branch), size grows with everyone downstream, arrows run introducer to introduced.
Selecting a dot, a Start from chip or a name in the nested list (folded under the web, also the no-d3 fallback) shows that person's branch, dims the rest, and opens a bar with who introduced them, Open their brief (Open in Zoho when not in the build) and List the people they brought in; Reset view clears focus and zoom.
The header count opens every introduction.
Only recorded introductions show; on Dec 8 that was 28 by 6 people, Ketul Thakker 23 of them, and Hemal Doshi had introduced nobody in Zoho yet.
Test added (154 pass).

## Founder Network Priority by where they stand, with buttons on Mack's review

**Founder Network Priority by where they stand, with buttons on Mack's review** (Hemang, Dec 18, 2026; branch `fn-priority-buttons`).

**Supersedes** the Dec 8 rule (any communication in 90 days means 1, else 3) and the Dec 6 rule that Founder Network is 1, 3 or 9.
Hemang's levels, for people in the Founder Network without the B2B tag only: **5** not talked about business yet; **3** talked about business, no meeting scheduled or less interested; **1** talked and interested, or helping us.
How the page reads them (`wantOf` in `fn-today.js`, first match wins): 1 for an introduction or a referred deal in the last `reviewHelpDays` = 365, a signed referral agreement, an advisor listed on either website or marked Private Advisor (Hemang: helping includes being listed on the website), an open or won client deal on them or their company, a meeting booked, a meeting or recorded call in the last `reviewWindowDays` = 90, or a two-way conversation in that window the daily drafts job reads as business (not for someone who declined or whose reaction reads unhappy); then 3 for a meeting or call before that, a business conversation with no meeting, or a lost client deal; else 5.
Declining alone decides nothing (Hemang: not always true).
Going along to client meetings with Mack is not visible in the records, so that kind of help shows only through introductions, referrals or the advisor listing.
99 is kept; 9 and 11 stay out.
The check reads **Priority doesn’t match where they stand**, the Detail column says the suggestion and the reason (`Priority 5 → 1: met Dec 4`), and the list sorts suggestions of 1 first.
The overview's fix bar is now **No Priority set** (`reviewPriorities` = none only), since 5 is a level of its own.

**Business or personal** is a new field of the daily drafts job (`talk` business / personal / none, with `talk_quote` and `talk_date`, kept only when the quote is in the history), costing no extra call per draft; anyone in the Founder Network and not in B2B whose cached draft predates the field is drafted again once (about 380 people, roughly $15 on the first run), the rest keep theirs.
Until the first run after the merge, conversations count only through meetings and calls.

**Buttons** (`zoho-change.js`; Hemang: yes to each): the review lists open from Founder Network Today in a table marked `data-zrev` with a last column; each row of the Priority list has **Set Priority N** (the suggestion) and **Other…** (1, 3, 5 or 9), each confirmed and logged with Undo; the list's head has **Set all N to the suggested Priority**, one confirmation listing every person and change, then one change at a time, each logged on its own, skipping and naming anyone whose Priority changed in Zoho since the build (`bulkPriority`; the backend's 300 changes a person a day still apply, and a refusal on that limit stops the run and names the rest); the no-role list gets the role picker; the follow-up list gets the I sent it control from `marks.js`; the Quality Assurance row of the same check reads the suggestion from its Detail cell and offers the same buttons.
Missing details stay without a button (email and phone are not fields the dashboard writes).
Tests: `tests/fn-today.test.mjs` rewritten for the levels (512 pass); outside the repo, `/tmp/zc/t-fnprio.cjs` (20 Playwright assertions on the locked synthetic build with the real Worker code and a fake Zoho: the suggestion and reason, the row button and Other each asking first, nothing written on cancel, set-all with one confirmation and one log row per change, the button gone when nothing is left, the role picker, a look-only login with none) and the drafts job against the stand-in API in `/tmp/dl` (a business quote not in the history is dropped, an unchanged rerun makes no call, a cached draft with no `talk` is drafted again only for the Founder Network person); earlier suites rerun unchanged (75, 12, 11, 32; `t-ms` and `t-md` give main's own clock-dependent results).

**Merged to `main` on Dec 18, 2026 at 00:55 UTC (`71c76e3`; Hemang: "Yes")**; the site build and the leak guard passed.
On the live page (Chrome, signed in as Himanshu, nothing changed) the list went from 259 to 113 before the drafts job has read anyone for business talk: 17 suggested 1, 10 suggested 3, 86 suggested 5; every row carries its button and Other, and the head offers Set all 113.

## Founder Network in three views

**Founder Network in three views** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*Why*: the first person to write to stood seven screens down, under the ring, the bars and the week's tiles, and the good news (all four weekly goals met) was further down still.

*The rule* (`VIEWS`, `PLACE`, `arrange` in `artifact/fn-today.js`; the bar is the B2B tab's own, `.cc-bw-bar`):

- **Work**: Do this next, Today's queue, Follow-ups we missed, Possibly missed, possible deals, Mack's review, who is with Shruti, suggested people, Telegram names.
- **Meetings**: this week against its goals, who we followed up with, the scorecard.
- **Numbers**: who is in the network, clients to win, who introduced whom, roles, stages, activation, introductions, data health.
- The last view is remembered on the device (`cc-fn-view-v1`). A link to a card opens the view it is in (`CC_FN_VIEW.reveal`, through `CC_REVEAL`).
- The head is two lines: which people, then what we owe and the week's goals, what is met first and else what is still to go. While a role filter is on, a line says so and turns it off.
- People who stopped answering are counted apart from what we owe, with a link to them.
- A reply we owe shows what they wrote ([Whose move it is, and their words](follow-up-lists.md#whose-move-it-is-and-their-words)).
- Red is only on a Zoho task past its day. What we owe has a black mark, and the tiles of a week that is still running are plain until the goal is met.

*Left as it was*: every card and every rule behind it; the classic views, still behind their button.

*Checked*: unit tests; the page on made-up data at laptop, tablet and phone width, light and dark; the branch on the live data, looking only.

**Undo**: `arrange()` and the block of styles headed "the three views" in `artifact/fn-today.css`; every card then shows in one column again.

## Where we talk, on the Founder Network tab

**Where we talk, on the Founder Network tab** (Hemang, Dec 30, 2026: "So like that, you can create that column in our founder network. For every section, like for every section which we have contacts, we can see this column."; branch `where-we-talk`; what is counted and how is in [Where we talk: the count, the column and the filter](where-we-talk.md#where-we-talk-the-count-the-column-and-the-filter)).

*Where it is*:

- **A column** in every list a number opens, the people behind a slice or a bar, clients, possible deals, suggested people, who we followed up with that day (a table now) and Possibly missed. The two spreadsheets have the platform and a number for each.
- **Beside the row** in Today's queue, and **a line** in Do this next.
- **A small note beside the name** in follow-ups missed, who is with Shruti, platform providers, agreements, introductions and needs that already have a deal, and under the name in the classic views.
- Not in who introduced whom, a web that also names people outside the network, and not for Telegram names nobody has matched to a contact.

*The filter* works together with the scope and the role, and every list and number of people on the tab follows it. What is not about a list of people keeps its own count or steps aside while it is on: the scope's own numbers and what Mack's review hands to Quality Assurance do not change, and the week's goals, the clients' goal of 200, the Telegram names and the needs with nobody in Zoho are not shown. A tick in the queue is never dropped because the filter hides its row. Its numbers count as the page counts: somebody tagged or named but not marked Founder Network yet is listed and never counted.

*Last contact says the platform of a screenshot* where the count could tell it, in place of Chat screenshot. Only the word changes, at the very end of `touchesOf`: warmth, stage, who owes whom and when somebody is due stay as they were, and a test holds that.

*Found on the way, and repaired*: on a tablet and a phone the rows of Today's queue were unreadable. What somebody wrote stood one letter under another and the buttons ran off the edge. A row is now laid out by the room its list has (`.cc-ft-list` in `artifact/fn-today.css`, steps at 520, 760 and 1,040 px) and not by the width of the window. On made-up data the card went from 5,996 to 2,535 px on a phone and from 4,991 to 1,713 px on a tablet. The people behind a slice also widened the whole page on a tablet (1,043 px in a window of 834); that list now scrolls inside its card (`minmax(0, 1fr)` on `.cc-ft-body`, `.cc-ft-ov` and `.cc-ft-drill`).

*Checked*: unit tests; every button of the filter, the sort, the lists and the spreadsheet on made-up data, at laptop, tablet and phone width, light and dark; the page suites on both sides; the branch on the live data, looking only. There Everyone is 445 people: LinkedIn 298, WhatsApp 64, Email 74, Text or other chat 65, Met or called 73, No contact yet 107. For 12 of the 64 WhatsApp is the only place we have written. A press on the filter takes under 0.3 seconds. Without the list the tab is the same as before in every number, and with it nothing that is owed, due or warm moved.

**Undo**: as in the other entry. The queue's layout is the block of `.cc-ft-list` in `artifact/fn-today.css` and stands on its own.
