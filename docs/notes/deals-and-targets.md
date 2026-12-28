# Deals, targets and possible deals

Files: `artifact/campaign90.js`, `artifact/campaign90.css`, `artifact/target.js`, `artifact/target.css`, `artifact/deal-edit.js`, `artifact/deal-edit.css`, `scripts/deal_signals.mjs`, `artifact/week-step.js`

Tests: `tests/target.test.mjs`, `tests/deal-edit.test.mjs`, `tests/zoho-changes.test.mjs`, `tests/week-step.test.mjs`

**How it stands** (Dec 27, 2026)

- The campaign is Nov 1, 2026 to Jan 31, 2027, $82,500: $60,000 from Referral Business and $22,500 from the Founder Network. A client deal counts for one of the two by who referred it, or for neither when it came direct.
- Beside a big target stands a step for the week: one better than our own average over the last four full weeks (`artifact/week-step.js`). The targets themselves do not move.
- Path to target has three lines that never run together: deals being worked on, deals on Hold, and needs with no deal yet.
- The day a deal was won is its Closing Date when Zoho has one, else the day in Zoho's Stage History, never the day it was last changed.
- An amount nobody entered reads Enter amount in CRM, never $0, and every total with one missing says it is a floor.
- Amount and Next Step are changed in one dialog from any list (`deal-edit.js`). Next Step holds 100 characters in Zoho.
- Possible deals come from a daily review by Claude, which keeps only a need the person voiced, with the words that show it.

**Also changed by**

- [My day, "I sent it" and Path to target](my-day-and-tasks.md#my-day-i-sent-it-and-path-to-target)
- [Accounting on the Deals tab](accounting.md#accounting-on-the-deals-tab)
- [B2B Deals Created](b2b-tab.md#b2b-deals-created)

Oldest first below; where two entries disagree, the newer one stands.

## Deals tab

Deals tab (`drawDeals`): filtered by Deal Type chips (`dlKind`), board columns numbered in this order (Hemang, Oct 29, 2026): 1 Identify, 2 Hold, 3 Discovery, 4 Proposals, then 5 Closed Won, 6 Closed Lost, 7 Closed Lost to Competition (`DL_OPEN`; drill lists sort by stage in the same order, `STAGE_SEQ`).
Age is days since `Modified_Time` (CT); stale is 14+ days (`DL_STALE`).
Amounts show only where set (`amount_known`), so totals are floors.
Loss reasons come from `Reason_For_Loss__s` on the `deals` query.
The Deals by month created drill carries Amount per deal and a total under the table (Hemang, Nov 10, 2026): `deals_tagged` holds amount as 0 where Zoho has none, so the drill maps it to `amount_known` (null when unset) and it renders as a dash — a deal with no value entered must never read as $0 — and the note totals only the deals that carry one, calling it a floor.
The `deals_monthly` resolver builds once and then applies the Deal Type filter, so the total always describes the rows actually shown.
Every deal list's Amount column uses the `deal_amount` format (Hemang, Nov 10, 2026), which prints “Enter amount in CRM” where there is none: it treats null, empty and 0 as missing, because `deals_tagged` stores Amount as 0 when the field is empty and several lists were printing $0 as though the deal were genuinely worth nothing.
It is checked before the blank test in `fmt`, so null reaches it.

## The 90-day sales campaign tracker

`artifact/campaign90.js` and `artifact/campaign90.css`: the 90-day sales campaign tracker (Hemang, Nov 10, 2026), shared like Quality Assurance (uploaded to the private Claude Dashboard as `files/campaign90.js` and `files/campaign90.css`; the workflow copies them into `site/`, gitignored there; script loaded after `search.js`, stylesheet linked in the `#deals` section).
It mounts itself into the Deals tab right under “Deals at a glance” (`#dl-kpis`), so neither copy of `index.html` needs new markup for the card itself.
Measures the TLS Sales Campaign Goal sheet — Nov 1, 2026 to Jan 31, 2027, $82,500 across Referral Business ($60,000, 3 deals) and Founder Network ($22,500, 3 deals), $27,500 a month — against Zoho.
Calc `c90` (inputs `rb_rows`): each client deal takes one track by its referrer (Hemang's rule, Nov 10, 2026) — Founder Network when the referring contact's Relationship Type is Founder Network, Referral Business when any other referrer is recorded, Direct when none is; Direct counts toward the $82,500 but carries no target of its own, so neither campaign's progress is inflated by business that came direct.
Revenue is the Amount of deals at stage Closed whose effective won date falls in the window; deals closed counts the same deals including those with no Amount (so revenue is a floor), deals logged counts deals Zoho created in the window at any stage, and open pipeline is every client deal still open whenever it was created.

**No deal in the CRM has a `Closing_Date`** (and `Completion_Date` is set on 2 of 14 closed deals).
Settled Nov 13, 2026 (Hemang): the won date comes from Zoho's own Stage History, the built-in `field_tracker` module **`DealHistory`** (the Stage History related list on a Deal), read by COQL with the existing read-only scopes — no API work and no Chief of Staff feed needed.
Each history row is one stage occupancy: `Modified_Time` is when the deal **entered** that `Stage`, and `Moved_To__s` names where it went next, so the row with `Stage` Closed and no `Moved_To__s` is the one that still stands (a deal closed, reopened and reclosed has several; the latest standing one wins).
Zoho writes that row once and no later edit to the deal disturbs it.
`rb_rows` carries `closing`, `won_on`, `won_on_src` and `won_on_est`, preferring `Closing_Date` where Zoho holds one, then the history entry, then `Modified_Time` only for a deal closed before tracking began (Feb 17, 2026 in this org — none in the CRM today), with `won_on_est` true only in that last case.
This replaced an earlier `Modified_Time` fallback that was dating five pre-campaign deals into the window and counting $5,000 of October revenue as November (PCAZ: Custom Courier App, `Modified_Time` Nov 9, really entered Closed Oct 22); in-window revenue went $10,200 → $5,200 when it landed.
Dataset `deal_stage_history` was added to `fetch_zoho.py`, to `DS_DEFAULTS` (so a build without it falls back rather than erroring) and to the page's loaders, and to the private Claude Dashboard as its own COQL dataset (checked Nov 19, 2026: present, version 1, added Nov 16); `Closing_Date` is likewise in the private `rb_deals` query (version 5, Nov 10), so the two copies agree on won dates.
Take the *date* from `DealHistory` and the *amount* from `Deals` — the history row freezes the amount as it stood then, and amounts drift (TSTP reads $35,000 in its June row and $13,125 today).
Regression test: `/tmp/c90/wondate.mjs`, 16 assertions on the real records and the real history rows.
The card says all of this and lists the closed deals with no Closing Date to fill in.
The verdict turns on coverage, not on an even weekday pace: with six deals to close in a quarter one deal swings pace either way, so it is red (At risk) when any track's own open pipeline cannot reach its remaining gap, naming the track and the shortfall.
65 weekdays fall in the window against the sheet's 60, which presumably sets holidays aside; the even-pace tick is a reference line only.
Calc `c90_meetings` (input `meetings`) counts past Zoho Meetings in the window with a linked contact, split Founder Network by Relationship Type and Referral Business by the B2B tag, with contacts in neither and meetings with no contact counted separately and left out of both; the Events query carries no Meeting Status, so a cancelled past meeting still counts, and the panel says the P1 meeting frequency section on B2B Today is the stricter source.
Scope is the four things Zoho can measure (revenue, deals closed, deals logged, meetings); the sheet's engagement, follow-up and reconnection counts have nowhere to be recorded and are named as not tracked rather than shown as zero.
Revenue by track and Revenue by month are bar charts (Hemang, Nov 11, 2026), replacing the three track cards and the three month boxes.
Revenue by track is one row per track on a single dollar axis (0 to the largest target): the bar is what has closed, a tick marks that track's own target, and a caret marks where the track reaches if every open deal closes — so the coverage test the verdict turns on is read off the geometry, a caret short of the tick meaning the pipeline cannot reach the target.
A track with nothing closed draws no bar at all, since a minimum-width mark against $0 reads as a small amount rather than none; Direct has no tick and its caret clips at the right edge with a chevron, because its open pipeline is several times the largest target.
Revenue by month is one column a month against the $27,500 line, stacked by track in the same hues so both charts share one legend and no fourth color is invented; a month that has not started is an outline, not a miss.
Built as HTML boxes with percentage widths and heights rather than SVG — responsive with no viewBox arithmetic, real text, and every color from the page's own tokens so dark mode is the design system's chosen steps.
Every bar is colored by its target state (Hemang, Nov 11, 2026), not by which track it is: green Target met, blue Reachable (the track's own open pipeline covers its remaining gap), red Not reachable, neutral No target (Direct).
Months use the same key — met, In progress, Not started, and short for a month that has ended under target; a month can never be called reachable, because no deal in Zoho carries an expected close month, so there is nothing to attribute open pipeline to.
The overall bar above the charts takes the same three states from `c90.state` rather than its own rule, so it cannot drift; it can read Reachable while the verdict reads At risk, and both are true — the total gap is covered but almost all of that pipeline is Direct, and neither campaign track can reach its own number.
Every bar prints its state in words beside it (`STATE`, `.cc-c90-state`), because a status must never be carried by color alone.
This retired the per-track hues on the bars: green already meant Founder Network here and in three other sections, so a green Founder Network bar would not have said whether it was green for identity or for hitting its number, and the row label carries identity instead.
The month columns are a single status bar rather than a stack by track for the same reason — one color language across the card — and the track split stays in the column's tooltip and in the deals the column opens.
Red/blue/green passes all six palette checks on both the light and dark panel; amber for Reachable was rejected because against red it is ΔE 2.1 for deutan viewers, and a target still in reach is not a warning.
Every figure, bar and column segment opens its deals in a drill that sits inside the card body, moved under whichever block was clicked (Hemang, Nov 10, 2026) — the track cards, the months row, the top stats, the meetings panel or the caveats — rather than at the foot of the whole card, where clicking Direct put its deals below Revenue by month.
A capture-phase listener on the body notes the clicked block before the opener runs (`noteFrom`, `placeDrill`), the same mechanism B2B Today's drill uses; it is styled as an inset panel, not a second card, since it now sits between the card's own blocks.
`.cc-c90-open` is declared first in the stylesheet on purpose: `font: inherit` resets font-size, so placed after the sized components it silently shrank every clickable figure to body size.
Read-only: nothing is written to Zoho.

**Compact since Dec 8, 2026** (Hemang: only insights): the card shows the verdict and up to four insight lines (`insights`: each campaign track against its target and whether its open pipeline can cover the gap, the current and last month with the Direct share of open pipeline, meetings against 180 and 60), every figure still opening its deals; the stat boxes, overall bar, both charts, meetings panel and the notes fold under Show the detail (`.cc-c90-more`, open state kept across redraws in `detailOpen`).
The private Claude Dashboard gets it on its next upload of `files/campaign90.js`.

## Possible deals from a daily review

**Possible deals from a daily review** (Hemang, Dec 7, 2026; `scripts/deal_signals.mjs`, `.github/workflows/deal-signals.yml`).
Supersedes the Dec 7 rule (a Client role with no deal, or `BUY_RE` words in a note): Client in Relationship Type marks someone we are aiming at and needs no deal, while Referral Partner needs a Reseller/ Referral Partner deal and Platform Provider a Platform Provider Agreement deal, any stage, on them or their company, else a Fix in Zoho item with Create deal (`rolesOf` fixes `b2bdeal`, `platformdeal`).
A possible deal is a need a Founder Network person (not DNC, not Priority 9 or 11) voiced or implied in the last 90 days, found once a day (10:41 UTC) by Claude through the Anthropic API (`ANTHROPIC_API_KEY` secret, plus `ANTHROPIC_WORKSPACE_ID` when the key is not scoped to a workspace, Hemang's choice over a laptop task or a passcode in a task; model `DEAL_SIGNALS_MODEL` repo variable, default `claude-sonnet-5-5`; at most `DEAL_SIGNALS_MAX_CALLS` = 150 model calls a run, newest first, a backlog carrying over).
Sources: Fireflies calls in the Chief of Staff feed (transcript and summary) and `ff_summaries`; their own emails and messages in the feed (only what they sent); the team's Telegram or WhatsApp naming them in full (fewer than four named); the bot's conversation notes; descriptions of Zoho meetings linked to them (`fetch_zoho.py --set review`: `fn_people`, `review_deals`, `fn_meeting_notes`, `contact_notes`).
NeoSapien is left out (Hemang, Dec 7, 2026).
Late Fireflies joins and impromptu calls on our own bridge: a call whose invite shows only our team, or only outsiders not in the network but with a founder named in the transcript, is reviewed with the named founders as candidates and the speaker names; a need nobody can be tied to is an **unmatched** row with the call link.
Extract step: each new record (a call alone, a person's small records together) returns needs with a verbatim quote, and a quote not found in the record is dropped; a roster id the record was not about is dropped, never re-pinned.
Consolidate step: a person's needs plus every non-partner deal on them or their company, merged, each judged covered only by an OPEN deal for that same work.
Output `deal_signals` (`run`, `need`, `unmatched` rows) sealed as `signals.sealed.json`, and the cache `deal_signals_state` as `state.sealed.json`, both on the orphan `signals-snapshot` branch; the run then dispatches `refresh.yml`, which copies `signals.sealed.json` like the other sealed files.
The page (`signalIndex`, `dealSignalsOf`) shows one row per uncovered need with its quotes and Create deal (name from the need, description with the quotes, Stage Identify; the bookmark now picks Identify only), folds the covered ones and, for owner Everyone, the unmatched ones; a client deal created after the review is named on the row.
Without the dataset the card says the review has not run.
Only needs that are the person's own or their company's count; a need our team or a partner describes about another company on the call is left out, and a named speaker outside the network is dropped rather than listed as unmatched (Hemang, Dec 7, 2026, after the first run tied a prospect's network needs to a partner who was on the call).
A deal at Work Completed or Amount Settled is finished, so it never covers a need (Dec 23, 2026, branch `nz-name-advice`, merged the same day): the two stages were added on Dec 8 and this job still read them as open, which would have hidden new work with a client whose last job is done.
No live row was affected that day.
Tests: `tests/fn-today.test.mjs` (2 added, 142 pass) and `/tmp/ds/t.mjs`, 13 assertions on the real script against a mock API and sealed synthetic inputs (outside the repo).

## Money

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**Money.** `artifact/deal-edit.js`, `deal-edit.css`: a deal's Amount and Next Step from any list, the board, the brief and Path to target, in one dialog that is itself the confirmation; change kinds `deal_amount` and `deal_next` in `backend/zoho.js`, logged and undoable (**Next Step holds 100 characters in Zoho**).
Path to target (`target.js`) now has three lines that never run together: deals being worked on, deals on Hold (no longer money that can close, there and on the 90-day card) and needs with no deal, each opening its records; needs from a client whose signed work we are delivering stand apart.
In the daily deal review a signed deal at Closed covers what the client says about that work (`DELIVERING`, `MERGE_V` m2: one check call a person once).

## A step for the week

**A step for the week** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)). He was asked whether the step is worked out or typed by him for each target; it is worked out until he says otherwise.

*Why*: "1 of 300 meetings" said the same thing every day. A line that never moves is one people learn not to read.

*The rule* (`stepOf` in `artifact/week-step.js`): one better than our average over the last four full weeks (Monday to Sunday, Central time). Doing it moves the average, so the step rises with us. It goes by working days (`CC_RULES.daysOff`): a week with a holiday in it asks for its share, and a week with no working day is passed over. It never asks for more than the whole goal for a week where there is one. With fewer than two full weeks to go by, or where the page holds no dates for something, it says nothing.

*Where it stands*:

- under a ring that is behind an even pace, in place of "Behind today's pace": meetings held (ICP, Founder Network), open client deals (ICP, Founder Network, Medical Courier), agreements sent or signed, client deals referred. Green once the step is reached. Executives connected on LinkedIn has no dates in Zoho, so it still says it is behind;
- in the line under Targets at a glance, which now starts with what is past its target;
- on the B2B meetings card, for the week it is about;
- on Path to target, counted in new client deals, with the open deals that have no next step;
- on the Founder Network scorecard, in meetings.

*Path to target on My day* shows the money, the days left and the step. What can close the gap and each campaign's number are behind Show what can close it; on the Deals tab all of it stands open. "Not in reach yet" is no longer red.

*Checked*: 6 unit tests; the page on made-up data; the steps for the Founder Network, the referral agreements, the referred deals and the B2B meetings on the live data against a separate count of the same weeks.

**Undo**: drop `week-step.js` from `refresh.yml`, `.gitignore` and `site/index.html`. Every place that asks for it works without.
