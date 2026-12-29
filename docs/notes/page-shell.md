# The page itself: menu, tables, icons, colors, freshness

Files: `artifact/nav.js`, `artifact/nav.css`, `artifact/rail.js`, `artifact/rail.css`, `artifact/glass.js`, `artifact/glass.css`, `artifact/health.js`, `artifact/health.css`, `artifact/rowlinks.js`, `artifact/rowlinks.css`, `artifact/fast-dates.js`

Tests: `tests/health.test.mjs`, `tests/rail.test.mjs`, `tests/fast-dates.test.mjs`, `tests/glass.test.mjs`

**How it stands** (Dec 29, 2026)

- The menu has five sections: My day, Campaigns, People, Business and legal, Data. Only the open one's tabs show. A new tab goes into one of the `.cc-tabgroup` blocks of `site/index.html`.
- On a window of 1200 px or more the open tab's sections are listed left of the page, always in sight (`rail.js`). It reads them from the page, so a new card shows by its own heading. A shorter name, or an empty one to leave a card out, goes in `NAMES`, and in `PLACE` (`b2b-work.js`) for the B2B tab.
- Every number is a button that opens the records behind it, and every table with a header sorts itself (`CC_SORT`), except one marked `data-nosort`.
- Colors are the custom properties in `:root` of `site/index.html`, with their own values for dark mode. Check a change in both. Red (`--color-bad`) is for a day that has passed; see [One line of header, and red only for what is late](#one-line-of-header-and-red-only-for-what-is-late).
- Buttons on a list: `.cc-do` for the main action of a row, `.cc-do-first` for the one to press first, `.cc-soft` for what settles a row or puts it away.
- Every person in a list gets the LinkedIn and Zoho icons from `rowlinks.js`: give a name `data-cid`, or put `data-norl` on a region to leave it out.
- Data health (under the side list on a window of 1200 px or more, else top right) lists every source with its age. A new source needs its line there.
- GitHub Pages serves scripts from a cache for up to ten minutes after a deploy; the Reload dashboard button gets past it.
- `fast-dates.js` runs before every other script and keeps one date formatter per language and set of options. Without it every date on the page builds a new one, which was half of all the time the page stood still.
- What is out of sight is not worked out: a tab that is closed, and the classic Founder Network views while Founder Network Today is on screen.
- The menu, the search, the buttons and the panels that open on top are glass, for everyone since Dec 29, 2026 (`glass.js`, `glass.css`): see [A glass look for what floats above the page](#a-glass-look-for-what-floats-above-the-page). They are added over the plain page, which is whole underneath: write a new card or button for the plain page, then look at it in both.
- From 761 px up the head, the search and the menu stand in front of `#top`, not in it. Reach them by their ids (`#cc-find`, `#cc-tabs`, `#cc-lock`), never by a path through `.cc`. What brings a section into view keeps clear of the menu by `scroll-padding-top`.
- A new panel is one child of an empty `dialog`. One made of several parts goes in the short lists of dialogs that are their own panel, in `glass.css` and in `pane()` of `glass.js`.

**Also changed by**

- [Load: only the open tab is drawn, the data is compressed, and a device keeps what it has](build-and-lock.md#load-only-the-open-tab-is-drawn-the-data-is-compressed-and-a-device-keeps-what-it-has)
- [My day and the phone](my-day-and-tasks.md#my-day-and-the-phone)
- [Whose login settings are whose](logins-and-roles.md#whose-login-settings-are-whose)
- [One list of meetings](integration-layer.md#one-list-of-meetings) and [A system between the sources and the dashboard](integration-layer.md#a-system-between-the-sources-and-the-dashboard): Data health names an app whose records could not be read

Oldest first below; where two entries disagree, the newer one stands.

## Private Claude Dashboard: how its page was built (retired)

Private Claude Dashboard page build: `files/index.html` holds the markup and styles; the data layer is `files/model.js` and, since Oct 29, 2026, the view script is `files/view.js` (the inline script made `index.html` exceed the 256 KB file limit).
Both come from the artifact copy of `site/index.html`: apply the same change to that copy, split out the first script as `model.js` and the next as `view.js`, minify, and keep the private-only pieces (the Mack's Network tab button and section, and the `network.js`, `fn-engine.js`, `fn.js` script tags).

## Private Claude Dashboard: the size limit on b2b-today.js (retired)

`files/b2b-today.js` on the private dashboard is close to the artifact runtime's 262,144-byte limit per document: minified it is 242,209 bytes and the document around it about 253,520, leaving roughly 8.6 KB (Nov 23, 2026; the staleness line cost 227 bytes).
The next few changes to that file have to come with a plan for splitting it, the way the inline script in `index.html` was split into `model.js` and `view.js` on Oct 29, 2026.

## Clickable numbers

Clickable numbers (goal: every figure opens the CRM records behind it, in the drill list of its card, names linking to Zoho; each list title shows its row count so it can be checked against the figure).
`campaign_people` (one row per B2B, ICP and Founder Network contact from `wi_b2b_people`, `wi_icp_people` plus `wi_icp_people_2`, and `wi_introducers`, with LinkedIn status corrected by `li_sync`) backs `stepSpec` and `prioritySpec`, so funnel steps, targets, rings and Priority slices list people, not grouped counts; ICP and Medical Courier account steps list `icp_account_list` / `mc_account_list`.
`wi_icp_people_2` is the second 2,000 ICP contacts (COQL returns 2,000 rows a query on the private dashboard; on the site it repeats rows the paged fetch already has, and the calc dedupes by ID).
`listable(node, card, value, label, build)` makes any node open a list in its card (drill key `list-<card id>`); `CC_WIRE` (run after every redraw and every `drawSized`) wires each data-bound number (`[data-source][data-where][data-field]`, outside tables and not inside another clickable) whose source has a resolver in `MARK_SPEC` (`funnel`, `funnel_drops`, `priority_mix`, `campaign_monthly`, `backlog`).
Done so far: shared layer, the ICP tab (takeaway, rings, target math cells, account coverage cells, funnel incl. the kept pills, donut center, insights) and B2B Today (`artifact/b2b-today.js`: `showTable` for any row list, opened right under the section that was clicked (`placeDrill`, which moves the shared `#b2-list` card after that section), `rowOpens` makes a table row open the contact in Zoho; scorecard Still needed and Pace needed, meeting-depth stage bar and Today / This week / This month cells, email stats and weekly bars (who we emailed that week, from `b2b_mail_weeks._people`; who wrote to us in a week isn't kept), email and Priority 3 queue rows, meetings-per-week bars from `meetings`).
Oct 29, 2026 (Hemang: every number opens its records, everywhere): `MARK_SPEC` also resolves `stage_mix`, `referral_summary`, `pipeline_totals`, `deals_monthly`, `campaign_river`, `meeting_totals`, `fn_coverage`, `attention`, `courier_phases` (incl.
`phases=a|b`), `boxbyte_batch`, `boxbyte_funnel`, `boxbyte_profiles`, so every insight number bound with `b(...)` opens its rows (date-formatted marks are skipped); the Deals tab's sub-figures, board column counts and amounts, stage and loss row totals, trend column totals, loss summary and every insight open their deals (`dlN`, `dlInsight` takes parts); the ICP steps (Ask now lists `d.asks`), fit rows' connected counts and the three insights open people or accounts (`icN`, `icSent`); a courier phase's emailed count opens its companies; Warm Intros tile counts filter the table (`wiSubBtn`; views `path`, `directok`, `multi`, `camp:<c>`).
B2B Today: the verdict, tiles, funnel note, next steps (each opens exactly the items it counts, `showItems` with Priority and Assigned), email and LinkedIn notes and stats, the Priority 3 panel's Today/Week/Month cells (`p3_periods` keeps `<kpi>_in`/`_out` ids; net cells list who joined or left, event cells list the changes), the two-way card's Priority 1 / Priority 3 / no-reply cells, the deals ring's split keys and the left-out count; contact lists carry Assigned (`assignedOf`, from `mtg_people`) and Priority.
Quality Assurance: the score ring (records that aren't clean, with every reason), hero stats, campaign clean/issues/duplicated counts and List all, and the clean-up plan open records in a list under the hero (`showRecs`); check lists carry Priority and Assigned.
Founder Network: lede, Founders header, pipeline column counts and Start a conversation count open those founders (`goPeople`: a picked set in the Founders view, cleared by its chip).
Mack's Network: head, tiles (Best bets and Above-average now list exactly their people), learn rates and counts, and the researched/ruled-out/waiting counts list their people (`pickList`, `st.pick`); the New scope tab counts strong and possible fits to match its list.

## Sortable tables

Sortable tables (`CC_SORT`, at the top of `artifact/b2b-today.js`, which loads on both copies): every table with a header row gets a sort button per named column (Priority as a number, numbers, dates with or without a year or weekday, text; blanks last; detail rows move with their row), unless it sorts itself (a th with `aria-sort`), has `data-nosort`, or holds its own control (`button, a, input, select, textarea`).
A redraw resets the order.
`select` and `textarea` were missing from that guard until Nov 10, 2026: the drill's Stage filter is a `select` in its header, so CC_SORT read every option as one label and then replaced the dropdown with a sort button, losing the filter.
The drill's stage select shows just the column name when closed (Hemang, Nov 10, 2026) — the drill title already carries the row count — with the per-stage counts on the options.

## Data freshness, and the Reload button

Data freshness (`CC_FRESH`, `drawFresh`, `FRESH_SRC` in `artifact/b2b-today.js`, which loads on both copies; Hemang, Nov 16, 2026).

**The calcs being right is not enough: the data behind them can be days old and nothing used to say so.**
Proven from the Nov 13 Telegram thread — Shruti reported the Priority 5 backlog listing people who were Priority 3, and the card showed exactly 53, which is the count of contacts Zoho bulk-moved from 5 to 3 on Nov 2 at 12:33:54 CT (`Priority_History`, all 53 rows sharing that timestamp to the second); every name visible in her screenshot is in that bulk, the same rows read “Not assigned” for people assigned since, and there are no duplicate records.
The page was serving Zoho data eleven days old.
It cost a day of the team's trust in every number on it, and three separate bug reports that were not bugs.
So the header line `#cc-refreshed` now states the age on every tab and turns red (`cc-load-error`) past a threshold.
Two sources, in order: the public site carries the fetch time (`window.__DASH_DATA__.generated_at`, written by `fetch_zoho.py`) and is flagged past `FRESH_STALE_H` = 6 hours, since the site rebuilds hourly; the private Claude Dashboard has no `generated_at` at all — its datasets are query results the artifact runtime holds and refreshes on its own schedule — so there the page falls back to the newest record timestamp anywhere in the build (`FRESH_SRC`) and is flagged past `FRESH_BOUND_D` = 2 days, worded as a lower bound (“nothing in it has changed since …, so the data is at least …”) because that is all it proves.
Only past-only fields are read (`Modified_Time`, `Created_Time`): a meeting `Start_DateTime` can be in the future and would make stale data look fresh.
Times are parsed with `Date.parse`, never compared as strings, because Zoho's offsets move with daylight saving and a lexicographic compare gets it wrong across the change.
`FRESH_SRC` lists ten datasets so one failing (the `qa_contacts` pages intermittently do) only loosens the bound instead of losing it; when nothing is determinable `CC_FRESH` returns null and the node is left as it was, so a page still loading never flashes red.
`drawFresh` runs first in `draw` inside its own try/catch.

**Since Dec 8, 2026 (Hemang) the hint is replaced by a Reload dashboard button** fixed to the bottom right of the window so it is reachable from anywhere without scrolling (`.cc-reloadfab`, z-index 40, under the partner view and dialogs; `drawReload`; `hardReload` refetches the page and every same-origin script and stylesheet with `cache: 'reload'`, then reloads, since a page cannot trigger the browser's own hard reload).
Public site only, as before.
The history of the hint follows.
Beside it, `drawReload` appends a one-line hint to the same `.cc-meta` paragraph (Hemang, Nov 19, 2026): **Press Ctrl+Shift+R to pick up a new version of the dashboard.
Data refreshes on any reload.** The wording is deliberate.
GitHub Pages serves `index.html` and the scripts with `cache-control: max-age=600`, so for up to ten minutes after a deploy a normal reload can still run the old page code — that is what the shortcut is for.
The data is never the problem: `data.lock.json` is fetched with `cache: 'no-store'`, so any reload already carries the current build's figures.
Saying "press Ctrl+Shift+R to refresh the dashboard" would have taught the team that stale numbers are a browser-cache problem, which would have hidden the Nov 16 fault — data eleven days old server side, which no reload could have fixed.
On a Mac it shows ⇧⌘R. It is injected from `b2b-today.js` and styled from `b2b-today.css` (`.cc-reload-hint b`, a keycap) rather than added to the markup, so one change reaches both copies and the private dashboard's `files/index.html` needs no edit.
The keycap uses only tokens defined in both `:root` blocks — `--color-fg` and `--cds-border`; `--color-fg-default` and `--color-bg-subtle` do not exist in this page and a `var()` with no fallback would have computed to inherit.
Border, no fill, because `--color-bg` is the page background and a filled keycap would vanish against it.
The hint is idempotent (it checks for `#cc-reload-hint`) since `draw` runs on every redraw, and the sentence is phrased so no punctuation sits against the keycap, which left a visible gap.
Checked by rendering the real stylesheet in both colour schemes — extracting the `:root` blocks alone drops their `@media` wrappers and silently renders dark twice.
Tests: `/tmp/c90/fresh.mjs`, 11 assertions on the shipped function including a replay of Shruti's Nov 13 view.
The header's static text said “Refreshed daily at 6:00 PM IST”, which stopped being true when the Chief of Staff feed began dispatching hourly; it now reads “Rebuilt hourly from Zoho” in `site/index.html`.
The private dashboard was worse than stale text: `files/index.html` carried **no `#cc-refreshed` node at all**, so `drawFresh` found nothing and returned, and the banner built on Nov 16 had never once run on the copy that served the eleven-day-old data — while its header went on claiming “Live from Zoho CRM each time the page opens”, which is the very assertion that cost the team a day of trust.
Fixed Nov 19, 2026: the private header is now `<span id="cc-refreshed">Loading the latest data from Zoho CRM…</span>` inside the same `.cc-meta` paragraph, and the false sentence is gone; the lower-bound wording (`FRESH_BOUND_D`) is what shows there.
Beside it, `drawReload` now returns unless `window.__DASH_DATA__.generated_at` exists: the Ctrl+Shift+R hint is about GitHub Pages' ten-minute asset cache, which only the static build has, and on the artifact runtime it was advice that could not help.
A node the shared code writes into must exist in **both** copies of `index.html`, or the feature silently does nothing on one of them and no error says so.

## Colors and surfaces

Colors and spacing are CSS custom properties defined once in `:root`, with dark-mode values.

**Light mode's surfaces were invisible until Nov 30, 2026** (Hemang: "borders are not visible to me"): `--color-border-line` was `rgba(11,11,11,0.10)`, which renders `#e4e4e3` on the panel — **1.24:1**, below anything a person can see — and `--color-panel` `#fcfcfb` against `--color-bg` `#f3f2ee` is only **1.09:1**, so the surfaces did not separate either.
The worst case is a stat box: `.cc-dkpi`, `.cc-c90-stat` and friends are `--color-panel` on a `--color-panel` card, so that hairline is the only thing dividing them.
Both were raised: `--color-bg` to `#eae8e1` and `--color-border-line` to `rgba(11,11,11,0.28)` (1.9:1), with `--cds-border` to `0.30` since the reload-hint keycap and the popovers read from it.
Dark mode is untouched.
A full 3:1 hairline needs about `0.46` alpha, a mid-grey line on every card, pill and table — it reads as a wireframe on a page this dense, so the surfaces carry part of the separation instead of the border carrying all of it.
Nothing else needed changing: every tab's cards, pills, tables and stat boxes draw from these two tokens, and the hardcoded colors in the tab stylesheets are all status and chart accents, never surfaces.
Checked by rendering the shipped `<style>` block in both schemes rather than extracting `:root`, which drops the `@media` wrapper and renders dark twice.

**The private Claude Dashboard has its own `:root` in `files/index.html` and does not pick this up** — apply the same three lines there, or light mode stays unreadable on that copy.

## LinkedIn and Zoho icons on every row

`artifact/rowlinks.js` and `artifact/rowlinks.css` (Mack, Dec 3, 2026 Sales Engine call, 00:08–00:49; rules Hemang, Dec 3, 2026): a LinkedIn icon and a Zoho icon beside every person in every list on B2B Today (`#today`, which includes Who we spoke with and the Priority 3 inactive check), because the work on an early-stage row is "check them on LinkedIn, then update the CRM".
Public site only, by decision (the private dashboard's `files/b2b-today.js` has ~8.6 KB left); copied into `site/` by the workflow, gitignored there, script loaded after `p3check.js`, stylesheet in the `#today` section.
A MutationObserver on `#today` decorates rows after each redraw: the person is the first link to a Zoho Contact in a `tr` or `li`, or any element with `data-cid` (spoke.js marks its names through `cidOf`, since they open the brief rather than Zoho; a Lead is left unmarked); one person per row, and a contact link in a prose sentence is left alone.
The Zoho icon shows on every row, even where the name already opens Zoho (Hemang).
The LinkedIn half reads `qa_contact_rows.linkedin`: an icon for a `/in/` or `/pub/` profile, amber "No LinkedIn" for anything else (Hemang: the gap should be visible where the work happens), nothing when the contact isn't in the build, and no second icon on a row that already links LinkedIn itself.
Rows drawn before the dataset loads get their LinkedIn half on the next data event.
Clicks on the icons stop at the icons, so a row's own Zoho handler does not also fire.
A profile typed without `https://` (81 records on Dec 3, 2026) counts as a profile and gets the scheme on its href; it first read as "No LinkedIn".

**Widened to the whole dashboard** (Hemang, Dec 4, 2026: "i want linkedin icons all over the dashboard", and the separate profile columns removed): the observer now watches `document.body`, so every tab, the partner view and dialogs get the icons, and it scans only the nodes each redraw adds (a full pass only on data events), so hover tooltips cost nothing.
`data-li-url` on an element with no `data-cid` marks someone not in Zoho and gets the LinkedIn icon alone (Warm Intros web-research people via `wiWebName`, Mack's Network connections with no record); `data-norl` on an ancestor opts a region out.
Names that open something other than Zoho carry `data-cid`: Founder Network (`withCid` in `fn.js`) and Mack's Network (`personLink`).
Removed on the public site: the B2B scorecard fix list's LinkedIn “Profile” column, the inactive check's LinkedIn column, the partner view's Introduced By LinkedIn column, and QA duplicates' ✓ column.
The shared files (`b2b-today.js`, `qa.js`, `partner-view.js`, `network.js`, the Warm Intros name) keep the old column or link when `window.CC_ROWLINKS` is absent, so the private Claude Dashboard, which has no rowlinks, loses nothing.
The contact brief keeps its LinkedIn button and the LinkedIn row in its facts strip, since that strip is how to reach them.
Tests: `/tmp/rl/t.cjs`, 20 Playwright assertions on the shipped file (outside the repo).

## Data health

**Data health** (`artifact/health.js`, `health.css`; Hemang, Dec 10, 2026: top right, visible on every screen; same branch).

**Public passcode-locked site only**; copied into `site/` by the workflow (gitignored there), script loaded last after `activity.js`, stylesheet beside `activity.css`; a self-contained add-on, undo is dropping the two files.
A pill fixed top right (bottom left under 640px) on every tab says Data current, N sources behind (amber) or Zoho data is N hours old (red), and opens a list: source, as of (Central, India time on hover), age, status, what it feeds, how it is refreshed, sources that are behind first.
Stale sources were reported as bugs on Nov 13, Dec 4 and Dec 9 and nothing on the page showed their age.
Rules are pure (`window.CC_HEALTH`, `module.exports`; `sourcesOf`, `summarize`, `LIMITS`), each source listed only when the build carries it: Zoho (`generated_at`, 6 hours); the Chief of Staff feed (`build_sources` time of `cos.sealed.json`, 26 hours, since it is pushed only while the laptop is on); the bot's coverage per account from `b2b_coverage` (LinkedIn, email, calendar: behind when `through` is more than 2 Central-time days back; screenshots are For reference and never behind); conversation notes in Zoho (newest `Created_Time` of a note not awaiting approval, 72 hours); notes awaiting approval (the `pending.sealed.json` time, 72 hours: a one-time snapshot, so it reads behind until retaken or removed); WhatsApp notes (newest `last`, 96 hours); Fireflies summaries (newest `at`, 96 hours); the daily deal review, suggested messages and meeting briefs (each job's run row `at`: 36, 36 and 24 hours; rows with no run row read Not known); and the hand-made exports by day: Mack's reviewed conversations (`li_dm.as_of`, 14 days), each account's messages and pending requests (the export rows of `li_invites` and `li_twoway`, 14 days), Mack's and Shruti's connections (`export_date`, 45 days), the Find a resource list (45 days).
Only a source past its limit turns the pill; Not known is listed and counted in the list's first line.
On the live data of Dec 9 it would have named Mack's connections export (Oct 15) and the approval snapshot (Dec 4).
The activity log names the dialog Data health and counts neither it nor the pill as a list.
Not covered: the Priority 3 daily snapshot and the frozen sheet imports carry no run time.
Tests: `tests/health.test.mjs` (8; 266 pass in all) and 13 of the `/tmp/ld/t.cjs` assertions (place, count against the rows, each state, every tab).

## The menu: five sections, and under them only the open one's tabs

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**The menu: five sections, and under them only the open one's tabs** (`site/index.html`; `artifact/nav.js`, `nav.css`; built on branch `menu-sections`).
It was four headings that morning, with every tab on screen in two rows, and the first one, Work, held B2B and the Founder Network apart from the other campaigns only because they are used most (Hemang, Dec 24, 2026: "Why is founder network under work also how can we improve this menu?", then "Rather than deals and money, change it to business and legal").
Now: **My day**; **Campaigns** (Overview, B2B, Founder Network, ICP Prospecting, Medical Courier, Box Byte, Sales process); **People** (Find a resource, Platform Providers, Mack's Network, Warm Intros); **Business and legal** (Deals, Pipeline, Referrals, Accounting, Legal review); **Data** (Quality Assurance, Chief of Staff).
No tab was removed, and links (`#fn`), opening tabs, permissions and Choose tabs work as before.
A section opens on the tab last used in it on that device (`cc-menu-last-v1`: chosen, or left by choosing another, never the one a page starts on), else on the one marked `data-first` (B2B), else on its first, and in the demo on one that is not locked (`data-locked`, set by `demo.js`).
A section that holds one tab for this person carries that tab's name and has no second row (`data-one`), and an empty one is not shown; the arrow keys move within the open section.
Only the five campaigns have a dot, in their own color.
The styles show the section whose tab is selected (`:has`), so the row is right before any script has run.
At 760 px and under every section is listed behind one Menu button, with Ask Claude, Logins, Activity, Reload and Sign out.
A new tab goes into one of the `.cc-tabgroup` blocks; a new section also needs its `.cc-sec` button with the same key.
What decided it, from the activity log of Dec 9 to 24 (2,210 minutes, prospects' logins left out): B2B 1,126, My day 354, the Founder Network 276, Accounting 94, Box Byte 86, Platform Providers 85, everything else 189 together (Hemang's and Himanshu's minutes include checks made on their devices).
Checked with 57 page checks of its own (`/tmp/zc/t-nav.cjs`, outside the repo: every section and tab, the last tab remembered, tabs put away, a login with four tabs, the phone), the older page suites giving what `main` gives at the same hour, and the standalone demo.
**Merged to `main` on Dec 24, 2026 at 04:17 UTC (`a8aada6`; Hemang: "Yes")**; the site build and the leak guard passed.
On the live page (Chrome, signed in as Hemang, looking only) every section opened on the tab it should, all 19 tabs drew, and there was no page error.

## The list of the open tab's sections, beside the page

**A list of the open tab's sections, left of the page and always in sight** (`artifact/rail.js`, `rail.css`; branch `page-rail`; Hemang, Dec 24, 2026, over a picture of the row of links at the top of the B2B tab's Numbers view with the empty left margin boxed: "Can we create something like this for all pages that is always visible on the left side here", then "For all the different tabs" and "The rails should not go away on scroll").
It is fixed to the screen from the page's title down.
Its heading is the tab's name with its campaign dot, and goes back to the top, where the menu is.
Under it stand the sections on screen, in the page's order; the one being read is marked, and choosing one goes to it, 20 px under the top of the window, with an outline on it for a second.
A tab with views of its own (B2B's Work, Meetings and Numbers; Chief of Staff; the networks; the Founder Network's classic views) lists the views, and the sections of the open one under it; choosing another presses the page's own button.
**Nothing is listed by hand.**
The sections are read from the page as it stands: every card, section or article outside another one, by the short name kept for its id or class in `NAMES` (one line of code a tab), else by its own heading without a count in brackets or anything after a dash or a colon.
An empty name leaves a card out (the My day greeting, the B2B drill, the Chief of Staff header), and neighbors under one name are one line (the four campaign cards of the Overview, B2B's four partnership deal cards).
Find a resource and Platform Providers are one card each, so their parts are listed (`INSIDE`).
The B2B tab's short names stand in `PLACE` (`b2b-work.js`), beside the view each section belongs to; its row of links uses the same ones.
It is read again, at most six times a second, when something in the page is added, shown or hidden, and drawn again only when it would say something else.
**Which section is marked:** the last whose top has passed a line a third of the way down the window (400 px at most); over the last screenful of the page the line slides to the bottom of the window, or the last sections, which never reach the top, would never be marked.
Of cards side by side it is the first.
A section that was chosen stays marked until the page scrolls again.
**Room:** the page is 1,320 px wide and the list stands in the margin, so from about 1,920 px nothing moves.
On a narrower window the page moves right and gets narrower by what is missing (1,121 px wide instead of 1,302 at 1,366).
A button beside the tab's name hides it (`cc-rail-shut-v1`, per browser): the page gets its width back and only the button stays, in the margin.
Under 1,200 px, on a phone and on paper there is no list, and nothing changed there.
While it shows, the row of links at the top of Numbers is not drawn, since it says the same; without it the row is back.
The demo has the list too; its build takes the names of the tabs it hides or locks out of the file (`unname` in `demo/build.mjs`), and fails if a tab's names stop being one line.
Checked with `tests/rail.test.mjs` (7: naming, the marked section, that every name still belongs to something on the page, that every B2B section has a short name) and a page suite of its own on made-up data (`/tmp/zc/t-rail.cjs`, outside the repo: 39, at six widths from 1,200 to 2,560 px and three below, all 19 tabs, every one of 132 lines pressed, scrolling, views, hiding, the keyboard, new data, a low window, paper).
The older page suites give what `main` gives at the same hour.
Looked at on the live data without deploying it (Chrome, signed in as Hemang, 2,560 px, nothing pressed that saves): all 19 tabs list their sections, 72 lines on five tabs each went to their section, reading the page takes 2 ms at most, no page error.
Not known: how it sits with Mack and Shruti, whose windows are narrower and give up width to it; the hide button is for that.
To undo: drop the two files, their two tags in `site/index.html`, and their names in `refresh.yml` and `.gitignore`.
**Merged to `main` on Dec 24, 2026, 1:10 PM IST (`1ebeb22`; Hemang: "Go ahead")**, together with [Who to contact, in order can be hidden](b2b-tab.md#who-to-contact-in-order-can-be-hidden).

## Kept dates, notes read once, and closed views not drawn

**Kept dates, notes read once, and closed views not drawn** (Hemang, Dec 26, 2026: "can you take a look at how we can improve the system to be more efficient?"; built on branch `faster`, with [One script, one stylesheet, everything asked for at once, and only the data that changed](build-and-lock.md#one-script-one-stylesheet-everything-asked-for-at-once-and-only-the-data-that-changed)).

**On `main` since Dec 26, 2026, 5:05 PM IST** (Hemang: "Go ahead").

Measured on the live data in his browser, with a stopwatch on every part of the page.

| How long the page stood still, first 15 seconds on My day | Seconds |
|---|---|
| Before | 11.3 |
| One formatter kept for each kind of date | 6.5 |
| Each note read once, rows kept when marks change, closed tabs left alone | 2.8 |
| The first drawing waits for the marks | 2.2 |

- **Dates.** The browser builds a formatter for every `toLocaleDateString` and `toLocaleString`, and the page writes tens of thousands of dates. `artifact/fast-dates.js` stands in for those calls and for `toLocaleTimeString`, keeps the formatter it built and uses it again; anything unusual goes to the browser's own function. What is written on the page is the same to the letter.
- **Notes.** `parseNote` keeps what it read, by the row it came from, and hands out a copy; `timelineFor` sorts the rows by person once (`artifact/notes-engine.js`).
- **Rows.** `dash.recalc()`, which runs when a mark changes, keeps the rows read from Zoho and works out again only what rests on the marks.
- **Closed views.** The Chief of Staff tab drew itself while closed (`artifact/cos.js`). The classic Founder Network views worked out the whole network a second time behind Founder Network Today, on every opening and every change; `fn.js` now draws them when Show the classic views is pressed.
- **Messages.** `fn-today.js` reads only the opening of a long message where only the opening is shown.

Opening a tab for the first time, in milliseconds of standing still, before and after: B2B 2,137 and 328; Founder Network 2,170 and 1,077; Find a resource 2,645 and 840; Chief of Staff 599 and 144; Platform providers 347 and 151; the others under 260 on both, except Quality Assurance, which was not touched and read 306 before and 288 to 480 after. A second opening costs nothing.
Measured again the same afternoon against the live page itself: B2B 2,293 and 353, Founder Network 2,534 and 897, Find a resource 2,687 and 886, Chief of Staff 687 and 182, Platform providers 375 and 145, Quality Assurance 334 and 279.
**What is left** on Founder Network is spread thin: matching two LinkedIn networks with Zoho by name, and the drawing itself.

**A rule for new code**: never build a formatter inside a function that runs for every row. `fast-dates.js` forgives it, but a stopwatch does not.
**A trap while measuring**: `dash.onData` without a tab runs for every arriving list, so a listener that forgets its tab shows up under every tab's time.
Undo: take the `fast-dates.js` tag out of `site/index.html` (and its name from the `cp` line); each of the other changes stands alone in its file.

## One line of header, and red only for what is late

**One line of header, and red only for what is late** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*The header* (`site/index.html`): it took about 250 of the 800 pixels of a laptop screen on every tab. From 761 px up it is one line (the name, the search box, the buttons, who is signed in), with the menu under it and how fresh the data is at the right of the menu. The sentence that never changed is shown when the pointer rests on that line. A phone is as it was. The search box reads "Find a person or company", which fits at every width; it finds an email address as before.

*The side list* (`artifact/rail.css`): from 1200 px up, Data current and Reload dashboard stand as quiet text under the list. In the corners of the window they covered buttons of the page.

*Links to a section*: `CC_REVEAL(id)` opens the view a section is in, on B2B and Founder Network, before the page scrolls to it. Use it for any link to a section.

*Red*: a page where everything is red has nothing red on it. It is kept for a day that has passed: a task past its day, an agreement that ran out. In plain ink instead:

- the Overview's backlog, except those two kinds, with its sentence changed to say so;
- what we owe in the Founder Network, the counts of Mack's review and of the follow-ups we missed;
- Possibly missed;
- a target that is far off (Path to target, the ICP targets, the rings);
- a week that is still running.

*Figures cut off* (Overview): at common laptop widths nine figures of the campaign cards did not fit beside their labels, and 1,967 read 1,96. Each card now measures itself (`container-type`), and a figure moves under its label where there is no room.

*Left red on purpose* are the ones Hemang asked for in so many words; they are listed in the review.

*Checked*: every tab on made-up data, light and dark, at 390, 1000 and 1440 px; the branch on the live data at 1280, 1366, 1440 and 1536 px, looking only: no error on any of the 20 tabs, nothing wider than the screen, no figure cut off.

**Undo**: in the styles of `site/index.html`, the `min-width: 761px` block that starts "On a wide screen the name, the search and the sign-out stand on one line" for the header; in `backlog` of the same file, the last word of each row (`pool`, `warn`, `bad`) for the red.

## A glass look for what floats above the page

**A glass look for what floats above the page** (Hemang, Dec 29, 2026: "the Apple view that you created is like too much Apple now. So I want something in the middle where like it is similar to what we have currently, but like the liquid glass feel is what I was going for"). He saw it as a preview on made-up data and said the same day: "also on the glass look. Go ahead and push it to prod". It is on for everyone, in the lighter of its two strengths. The full Apple-like look it answers stands on the branch `apple-look` and is not merged.

*What stays*: the layout, the paper colors, both typefaces, every word and number. Text is on solid cards, as before.

*What is glass*: the menu and its second row, the search box and its list, the buttons, the list beside the page, Work / Meetings / Numbers, and every panel that opens on top.

- **They stay in sight.** From 761 px up the menu rides along at the top of the window with the search beside it; before, both scrolled away. Reading on puts the second row away, turning back or reaching for the menu brings it out.
- **The search has a row of its own** under the name when the buttons a login has leave it less than 250 px beside it (`measure()`); a login with Logins, Choose tabs and Activity needs a window of about 1,350 px for one row. Some of those buttons arrive seconds after the page, so the room they took last time is kept for them (`cc-look-row-v1`, a width in pixels) and nothing jumps when they come. Where the menu leaves no room beside it, up to about 860 px, the search stays behind and only the menu rides.
- **The bend.** `lens()` in `glass.js` draws, once per size, a picture that says how far a thick edge turns the light at each pixel (Snell's law through a rounded edge), and an SVG filter moves what is behind the glass by it. Chrome and Edge do this; Safari and Firefox get the same glass with a plain blur.
- **The drop** under what is chosen runs to the next one; its leading side is faster than the one that follows. A phone's menu is a page of plain buttons and has none.
- `data-glass="2"` ("More glass") lets the page's color through the cards as well. Nobody has it on.

*Why the search is held* (`hold()`): to the browser a sticky box still stands where it started, so it scrolls the page back there at every letter typed in it. Typing three letters moved the page 270 px. Once the search has come to rest beside the menu it is `fixed` in the very same place instead; the two pictures are identical to the pixel.

*How it is taken off*: `CC_LOOK.set('')` in the browser's console gives that browser the plain page, and it remembers (`cc-look-v1`); `set('glass', 1)` or `set('glass', 2)` puts it back. For everyone: the last line of `glass.js`. It moves three parts of the page (the head, the search, the menu) in front of `#top` and puts each back in its place; on the sign-in screen, which hides only `.cc`, its own rule hides them. Every rule of `glass.css` stands under `:root[data-look="glass"]`, and a test holds it to that. `rail.js` reads how much of the top of the window is taken from `scroll-padding-top` instead of a fixed 20 px.

*Checked* before it was shown, on the made-up demo: every tab at 1440, 1024, 820 and 390 px (nothing scrolls sideways, nothing starts under the menu), the panels, the search list, the keyboard's place, no error; the plain page comes back the same (at most one pixel of the picture differs). Readability was measured, not judged: 5,415 pieces of text against the plain page in light and dark, and the menu over everything that passes under it at 242 places, lowest contrast 4.98 to 1 in light and 4.75 in dark. The first dark version fell to 3.25 on the chosen tab and was darkened.

*Found on the full page before it went live*, none of it to be seen in the demo, which has fewer buttons and panels: the search squeezed to 117 px at a window of 1200 and under the name at 820; the page moving while somebody typed; the data-health panel, made of two parts, with glass on its head only; the chosen tab blank in a phone's menu; the menu on the sign-in screen.

*A slow computer gets simpler glass.* While the page moves its frames are timed; where half of ninety take longer than 40 ms the bend goes, and if that was not it the blur goes too (`data-calm` on the root). That browser remembers for two weeks and then tries again (`cc-look-calm-v1`). A new bend is only drawn once the page has rested for a fifth of a second: drawn while scrolling it cost one frame of 85 ms on the live B2B tab.

*A demo under a prospect's own color* wears it on the chosen section, the main button and the bar at the very top, with the logo before the name.

*Checked on the full page*: every suite of the page on made-up data, in the glass look. Two stopped on the look itself, one that read a button's flat color and one that pressed Logins on a scrolled page, where it is put away; both pass since they allow for it, and the few others that fail do so on the plain page too. Then on the live data with Hemang's login, looking only: all 20 tabs at 1440, 1180, 1024, 820 and 390 px in light and dark, no error, nothing sideways. A frame while scrolling took 6.2 to 6.8 ms against 6.1 on the plain page, on a screen that draws 165 a second, and the longest was 19 ms.

*Not known*: how it feels on an old laptop with many windows open, and in Safari and Firefox, where it was not run.

**Undo**: take `glass.css` and `glass.js` out of `site/index.html`, the `cp` line of `refresh.yml` and `.gitignore`, and drop the two files. The plain page is what is left.
