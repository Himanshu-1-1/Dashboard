# Find a resource

Files: `artifact/resource-engine.js`, `artifact/resources.js`, `artifact/resources.css`, `artifact/smart-search.js`, `scripts/resources_build.mjs`

Tests: `tests/resource-engine.test.mjs`, `tests/smart-search.test.mjs`

**How it stands** (Dec 26, 2026)

- It searches people Mack or Shruti are connected with, our own team, TLS candidates and Zoho firms. Never anyone marked Do Not Contact.
- Claude reads the request and ranks a shortlist the page made; every reason shown is a line from our own records. Plain keyword results stand below it.
- Three sealed lists feed it: `res_people`, `res_candidates`, and `res_firms` with `res_li`. Each goes stale with its source and has its rebuild steps in its entry.
- Candidates never carry contact details, rates, visa or work-authorization facts.

**Also changed by**

- [The LinkedIn refresh, and two draft fixes](linkedin-and-networks.md#the-linkedin-refresh-and-two-draft-fixes)
- [Platform Providers](platform-providers.md#platform-providers)

Oldest first below; where two entries disagree, the newer one stands.

## Find a resource

Find a resource (`#res`, the second tab; Hemang, Dec 4, 2026: "if i want network engineer i type network engineer i should see the list of contacts who can be used for that role").
`artifact/resource-engine.js` (`window.CC_RES`, `module.exports` for `tests/resource-engine.test.mjs`), `artifact/resources.js` and `artifact/resources.css`, copied into `site/` by the workflow (gitignored there), scripts loaded before `rowlinks.js`, stylesheet linked in the `#res` section.

**Public passcode-locked site only.** Hemang's rules that day: search **only people Mack or Shruti are connected with on LinkedIn** (plus our own team from the capability map, whether connected or not); ICP prospects and clients were left out at first and **put back the same day** (Hemang, Dec 4, 2026: giving them business can build the relationship and bring deals back): ranked like everyone else, labelled **ICP prospect** (Zoho ICP tag) or **Client** (Client in Contact Type or Relationship Type, or the map's Client group; Client wins when both), with a row of chips under the others (Everyone / ICP prospects / Clients / Neither, a chip hidden when its count is 0 for that search); **no AI search**; and a **separate mode**, not the header search.
Dataset `res_people`, sealed as `resources.sealed.json` on the orphan `resources-snapshot` branch (added to the workflow's sealed loop and leftover check, and to `DS_DEFAULTS`), built by `scripts/resources_build.mjs` (Node standard library) from Mack's and Shruti's `Connections.csv` and the Akhani LLC Capability Map exported as text (the Drive connector's `## Sheet name:` blocks): one `person` row per profile slug (`n`, `p` position, `c` company, `m` / `h` the day connected with Mack / Shruti) carrying the map's `grp`, `conf`, `caps`, `detail` (skills and notes, emails and phone numbers scrubbed), `src`, `agr`, `zid` and `org` where the map row joins by LinkedIn profile or, failing that, by an exact name that only one connection carries; our team from the map when not a connection; an `unconnected` row for each map supplier (advisor, delivery partner, platform provider) who is neither, so a search names them instead of hiding them; and an `export` row per account.
The build refuses to write if an address or phone number would leave.
First build Dec 4, 2026 from the Nov 30 exports and the map of Dec 2: 8,064 people (Mack 7,188, Shruti 1,009, 137 both), map joined 640 by profile and 39 by name, 13 suppliers not connected (Pruett, Simpatico, Envoy, Boxbyte, PhiloMath and others).
The page joins each person live to `qa_contact_rows` (by `li_slug`, else the map's Zoho id) for Priority, owner, Do Not Contact and the exclusions, and to `mack_network` / `shruti_network` for the hand grade (kind of partner, why, refer) and calls.

**Matching** is a fixed vocabulary of about 80 skills (`SKILLS`), each inside one of the map's capability areas, with the phrases that signal it; acronyms (IT, BA, PR, AI, SAP…) match only in capitals, and generic or vendor words (security, data, cloud, Cisco, Salesforce…) are weak: they count in a title but a company name alone never makes a skill, because an account manager at Cisco cannot be sent to build a network.
`classify` reads title, company, the map's notes and the hand grade's kind (`TYPE_SKILL`) once per person when the tab is first opened (about 400 ms for 8,000, so nothing is built while the tab is closed).
`parseQuery` takes the longest skill phrase first, reads bare role words ("developer", "engineer") last as a preference, keeps seniority words apart and treats anything left as plain text, so a company or a name still finds people.

**Score decides the order, fit only breaks ties**: sorting on fit first put every financial analyst above every CFO.
A title saying the very thing asked for (with officer abbreviations matched to their long form) adds 20; a map tag is worth its Confidence — 45 confirmed, 25 web research, 5 inferred from a CRM title — and a bare capability area with no skill named matches any skill under it at 60% of that.
Each row is labelled Our team, Partner who delivers it, Does this work, Leads this work, Their firm offers it, Can source people for it (IT recruiters, for technical skills only; general recruiters are never offered) or Works in this field, and says why it is listed.
The overview, before anything is typed, is the network's coverage by capability area: people, hands-on, owners and executives, ours or partners, each skill a button that runs its search, and an area with fewer than three hands-on people marked thin.
Results have fit chips, Mack / Shruti chips and In Zoho only; a name opens the brief (`CC_BRIEF`) when in Zoho, else LinkedIn, and `rowlinks.js` puts both icons beside it.
`#res=<query>` deep-links a search.

**It goes stale with the exports**: rebuild and reseal whenever a new export or a changed capability map arrives (`node scripts/resources_build.mjs --mack … --shruti … --map … --out <scratch>/res_people.json`, then `node scripts/seal.mjs scripts/seal_key.pub.pem resources.sealed.json res_people=<scratch>/res_people.json` and force-push the single-commit branch).

**Wider and categorized** (Hemang, Dec 4, 2026: "categorized more, wider options of skills, nothing left out"; reviewed live, no pre-approval): the vocabulary went from about 80 to **119 skills in 35 areas**, the additions taken from a gap report of the 2,810 connections the first one could not place (management consulting, growth strategy, board and governance, investors, M&A, mechanical/electrical/civil/process engineering, industrial automation, quality management, research, procurement, education, nonprofit, media, retail, hospitality, energy, government, admin, customer support, pre-sales, implementation, Jira, AWS/Azure/Google Cloud, IAM, security operations, risk, Microsoft data platform, Excel, embedded/IoT, games, Web3, AR/VR, e-commerce, IT consulting).
A skill with `parent` is narrower, and a search for the parent finds it (cloud finds an AWS engineer).
Generic title words in `SOLO` (consultant, advisor, coordinator, administrator …) give way when the title names anything specific, so "SAP Consultant" is SAP only and "Network Administrator" is not office administration.

**Three filters** under the search box, each a dropdown counting what the others leave: Function (`FUNCTIONS`, 20, from the skills the title names via `FUNC_OF`, else our notes; owners and executives are also Founders and executives), Seniority (the existing `seniorityOf`) and Industry (`INDUSTRIES`, 13, from the company name `IND_RE`, the company's Zoho Industries and firm skills, and the domain words in the title as a second signal).
Filters alone, with nothing typed, browse everyone they leave; the overview lists every function and industry with its count, and a **Not categorized yet** button opens the people nothing places (function and industry both unknown).

**Their firm**: each person is joined to their company's Zoho Account (`account_caps`, through their contact's Account, else by company name) and its Skills_Tools text is scanned as a `firm` source and its Capability Areas (not when only inferred from a title) let an owner or executive match a skill as **Their firm offers it**, with a link to the firm's Partners profile — the way a founder whose title is only "Founder" gets placed.

**Forgiving input** (`fixQuery`): shorthand (dev, eng, mgr, pm, sde, k8s …), plurals, and a word one letter off a single known term are read as that term, and the results line says how the search was read.

**Industry from the employer** (Hemang, Dec 4, 2026, asking why 4,188 read Industry not known): company-name keywords alone placed almost no one at a named employer (Verizon, Schwab, Humana, Lockheed) or a small firm.
`--coind` on `resources_build.mjs` takes a reviewed employer → industry map kept in the scratch folder (`co_ind.json`, 1,676 names classified by hand from the 3,439 unplaced; only names the reviewer recognized, never guessed) and writes `ci` on each person, which `industriesOf` takes first; a 14th industry, `indep` (Self-employed, between roles or not stated), takes blank, self-employed, freelance, confidential, retired, seeking and similar company fields, never counts as placed in Not categorized yet, and yields to any real industry.
Unplaced went 4,402 → 1,819 on the Dec 4 build, nearly all one-person firms the map could not name; web research on their firms is the remaining path.
Re-pass `--coind` on every rebuild or the gain is lost.
Tests: 18 in `tests/resource-engine.test.mjs`, and `/tmp/res/t.cjs` 21.
Limits, stated on the page: on the live build of Dec 4, 2026 (before ICP prospects and clients were put back), 7,894 people after 170 left out, and 1,716 of them (mostly founders and CEOs) have no title, note or grade naming a skill, so only a name or company search finds them; a title is what a person does now, not proof they can be hired for it.
Tests: `tests/resource-engine.test.mjs` (14, synthetic) and `/tmp/res/t.cjs` (12 Playwright assertions on the shipped files against the real build, outside the repo).

## Find a resource, seven upgrades

**Find a resource, seven upgrades** (Hemang, Dec 4, 2026: "more advanced and more intelligence", built one at a time and checked live; plain rules throughout, no AI and no web search — only people already in the list).

**1 Warmth** (`warmIndex`, `warmthOf` in `resources.js`): a 0–100 score from what the team has done with them — meetings held (`mtg_people`, Zoho `meetings`, `ff_summaries`), a meeting booked, two-way LinkedIn (`li_twoway`, Shruti's `dm`), two-way email (`b2b_mail_people`, `cos_digest`), Telegram or WhatsApp (`cos_digest`), conversation notes, a signed referral agreement; bands We talk to them (40+), Some contact (15+), Connected only.
Up to 30 points join the match score in `scorePerson`, so warmth orders equal fits but never lifts a weak fit over a title match; a column How well we know them shows the band, the newest facts and **Ask: Mack / Shruti** with the reason (their own LinkedIn conversation, the mailbox our last email came from, the CRM owner, the one connected, the longer connection).
Chips Contact on record and Order: best match / warmest first.

**2 Heard from them** (`heardOf`, engine `scanText(…, 'heard')`): skills in their own words — a Fireflies summary sentence where they or their company are the subject within the first eight words followed by an offering verb and that does not open on our side or state a need (`OURS_RE`, `NEED_RE`); clients' call summaries are not read, since they describe our work for them; their own messages by email, Telegram or WhatsApp that speak in the first person (the Chief of Staff feed, fetched lazily on the first search); and `acct_intel` told rows for their company.
Worth 40 (10 beside a title match), fit Does this work or Their firm offers it, and the row quotes the sentence with its source and date.
Vendor names (`VENDOR_TERMS`) count as strong in their own words though weak in a company name.
Precision over recall: on Dec 4 a first cut read “Greg received dashboard access” as Greg's Salesforce skill, which is why the subject rule exists.

**3 Track record** (`trackIndex`, `trackOf`): client deals they referred that we won (`rb_rows`, by contact or their company), a signed platform agreement on their firm (`deals_tagged` Platform provider at Closed), and the firm's Account fields Jobs Delivered With Us, Quality Rating, Availability and Rate (all empty on Dec 4, 2026); adds up to 30, a bad rating takes 40 off; chip Proven with us; each row links Record how it went to the firm's Zoho Account.

**4 A whole request in one line** (`parseRequest`): a country or state the list holds (with its lead-in word; dropped and said so when nobody matching the rest is there), we already know them, proven with us, in Zoho, available now, and filler words are lifted out before the skill search; the head says how the request was read.

**5 Demand and gaps** (`demandOf`, `drawDemand`, on the overview): skills named in open client deals' name, Deal Type and Next Step, against hands-on supply (our team, partners, title says they do it) and how many of those we talk to; a gap is fewer than two; plus this browser's searches with few strong matches (`cc-res-searches-v1`).

**6 Shortlist** (`cc-res-shortlist-v1`, this browser only): + Shortlist on any row; a panel above the results with a LinkedIn message draft per person written for the asker, opening on what we share and never naming a client, editable, Copy and Open LinkedIn; nothing is sent.

**7 People like them** (engine `similar`): from any row, shared skills ×3, function ×2, industry, same level; must share a skill or both a function and an industry; Close returns.
Tests: 23 in `tests/resource-engine.test.mjs`.

## Find a resource filters by country and state

**Find a resource filters by country and state** (Hemang, Dec 4, 2026: from Zoho, filled going forward).
LinkedIn's `Connections.csv` carries no location and every Zoho Contact's Mailing address and Account's Billing address was empty that day, so the filters show only once Zoho holds one: until then the facet row says none are recorded yet and where they come from.
Source per person: the Zoho contact's `Mailing_Country` / `Mailing_State` (added to all four `qa_contacts` queries and to `qa_contact_rows` as `country` / `state`), else their company Account's `Billing_Country` / `Billing_State` (added to `account_caps`).
Spellings are normalized (`US`, `USA`, `U.S.A.` → United States; a US state code → its name; a US state with no country → United States).
Country and State are dropdowns beside Function, Seniority and Industry, listed most people first with Not recorded in Zoho last, and State lists only the chosen country's states; a result row shows the place under the company.

**Then widened the same day to where their company is** (Hemang: “if I search Mexico I get people from Mexico or people working in Mexico”): best first, the contact's Zoho Mailing address; a place named in their company or title (`work/loc/gaz.py`: countries, US states spelled out, major cities, so “Deloitte Mexico” or “Dallas” place them); their company Account's Billing address; then the company's headquarters from a reviewed employer map (`work/loc/co_loc.json`, 979 employers classified by hand from the 1,855 that are either recognized or employ two or more connections; only names the reviewer knew, never guessed; global firms such as Deloitte, Accenture, Amazon, IBM and the big banks get no state or are left out, since their HQ says nothing about where a person sits).
The build writes `lc` / `ls` / `lw` (`name` or `hq`) per person from `work/loc/loc.json` (`--loc` on `resources_build.mjs`; re-pass it on every rebuild).
A typed place is matched as whole words against country and state (Mexico never takes New Mexico) and the row's reason says Located in …, with “(company HQ)” when that is the source; the place under the company carries the same label and a tooltip naming the source.
First build: 2,385 of 8,064 placed (367 by name, 2,018 by HQ), United States 1,912, India 319, Canada 32, Mexico 5.
People with neither stay Not known.

**No State dropdown** (Hemang, Dec 4, 2026: remove it, suggest places in the search bar instead): only Country stays as a dropdown; the search box's placeholder names countries and states, and its suggestions list matching countries and states (`placesOf`, matched on the start of any word of the place, most people first, up to four, above the skill suggestions) with their counts, and picking one searches that place.
A data provider and reading LinkedIn profiles were offered and not chosen; reading profiles risks the account, as Mack's sign-out that day showed.

## TLS candidates in Find a resource

**TLS candidates in Find a resource** (Hemang, Dec 9, 2026: "analyze all of them and then add in our resource tab", about the shared Drive folder TLS CANDIDATE SUBMISSIONS).
Every folder was read resume by resume: 72 candidates plus 2 folders holding only an MNDA, listed with no skills; duplicate and parent folders count once.
Dataset `res_candidates`, sealed as `candidates.sealed.json` on the orphan `candidates-snapshot` branch (in the workflow's sealed loop and leftover check, `DS_DEFAULTS`): one row per person, `{kind: 'cand', n, role, yrs, city, st, ct, locsrc, skills (resume keywords), sum (one line), mo (month submitted, from the folder name), mnda (an MNDA or NDA file sits in their folder), folder, resume (Drive links), flag, noresume}`.

**Never phone, email, rate, visa, work authorization, citizenship, certificate numbers or references**, and an immigration document in the folder tree was not opened; the build refuses an address, a phone number or those words.

**No candidate's name or screening note goes in this file, a commit message or any plaintext branch**: the repo is public.
Built by hand from the Drive connector in a scratch folder (`cands.jsonl` per resume, `build.py` joins folders, MNDA flags and screening flags).
In the page (`resources.js` `candOf`): group `TLS candidate` (`E.CAND_GROUP`), no Zoho record, no LinkedIn, so no warmth or buyer; the resume keywords are scanned as source `resume` (counted as curated, and a platform they name counts as strongly as in their own words); fit `cand`, labelled TLS candidate, ranked just after partners, with its own chip; +10 to the score, +4 with an MNDA, −6 with a screening flag.
A row shows years by their resume, where the resume places them, the one-line summary, Check first: <flag> in red, MNDA found or not, the month submitted, and links to the folder and resume; the name opens the folder.
Screening flags (overlapping resumes, years that the dated roles do not support, time out of the field) live only in the sealed dataset.
MNDA is read from the folder listing, so No MNDA found may mean it was signed elsewhere.

**It goes stale with the folder**: new submissions need the same read, a rebuild and a reseal (`node scripts/seal.mjs scripts/seal_key.pub.pem candidates.sealed.json res_candidates=<scratch>/res_candidates.json`, force-push the single-commit branch).
Tests: 2 in `tests/resource-engine.test.mjs` (25 pass).

## What each connection's employer does, from web research

**What each connection's employer does, from web research** (Hemang, Dec 9, 2026: place the 970 people no title or note gave a skill).
Dataset `res_firms`, sealed as `firms.sealed.json` on the orphan `firms-snapshot` branch (in the workflow's sealed loop and leftover check, `DS_DEFAULTS`): one row per company `{co, what (one line), ind (industry key), size solo|small|mid|large, conf, keys (skill keys), url}` plus a `run` row.
The 970 sat at 798 companies; research was on the company only, never the person, by agents working from one brief (scratch `work/firms/brief.md`), marking not found rather than guessing: 469 found, 75 ambiguous, 29 not a company, 225 not found; low-confidence rows are left out, so 457 are published.
`resources.js` joins by `normCo(company)` and fills only what Zoho leaves empty: `p.ci` (industry) when none, and `p.firmKeys` when the Zoho Account names no skills or capability areas.

**A large employer gives the industry alone**, never a skill (an analyst at a bank is not a banking service we can offer).
In the engine a `firmKeys` skill is a `firm` source marked `web`: owners and executives read Their firm offers it, others Works in this field, and the reason says web research on the company with the one-line description, which also shows under the company on the row.
Rebuild: `node <scratch>/build.mjs`, reseal (`node scripts/seal.mjs scripts/seal_key.pub.pem firms.sealed.json res_firms=<scratch>/res_firms.json`), force-push the single-commit branch.
Test added (178 pass).

## Skills from the LinkedIn exports

**Skills from the LinkedIn exports** (Hemang, Dec 9, 2026).
Dataset `res_li`, sealed beside `res_firms` in the same `firms.sealed.json` (reseal both together; scratch `work/firms/publish.sh`): one row per profile slug `{s, e, m}`, skill keys only, never text.
`e` = skills Mack endorsed the person for (`Endorsement_Given_Info.csv`); `m` = skills the person named when describing their own work in a message or incoming invitation note (a sentence from a self-describing phrase such as we help, I am, our expertise, we provide onward, never one stating a need, a question or a pitch about our side; scratch `work/li/build.mjs`).
Built from Mack's Dec 1 and Shruti's Nov 14 exports: 486 rows.
In the engine they are a curated source marked `li` (`endorsed` or `said`) and the reason says which.
Message text never leaves the scratch folder.
Test added (179 pass).

## Claude's search in Find a resource

**Claude's search in Find a resource** (Hemang, Dec 15, 2026: "an intelligence search over all ours data rather than searching for static keywords … if i write network engineer in mexico then shows the results from all over the data"; this replaces the Dec 4 "no AI search" rule; built on branch `smart-search-preview`).
Measured first on the live data: "network engineer in Mexico" found 1 person (a recruiter), because only 7 of 8,079 people carried any Mexico signal and the place filter dropped everyone with no location, which missed Baja Nearshore's CEO.

**Three steps**, run when a full-data login presses Search (`smartRun` in `resources.js`): (1) **Claude reads the request** (`/ask` kind `find_q`, effort low): the skill keys it maps to (only keys in `SKILL` are kept), search terms in English and Spanish and common certifications and tools, the place with its cities and states, whether nearby is fine, which answers fit (does it, leads it, a firm that supplies it, someone who can source it) and seniority; `normIntent` holds the answer to that shape, and when Claude cannot be reached the page reads the request itself (`localIntent`) and says so.
(2) **The page shortlists** (`artifact/smart-search.js`, pure, `window.CC_SMART`, `tests/smart-search.test.mjs`): one document per person (title or resume, where and why, their firm from web research, the capability map, our LinkedIn review, endorsed and self-described skills, what they told us on calls, email, Telegram or WhatsApp, and the sentences of their conversation notes) and per Zoho Account with capabilities, coverage or what they told us; Do Not Contact and our own companies are never searched; each scored on skill keys, terms in the title (higher) or anywhere, and the place (in it, mentioned in their records, elsewhere, or unknown, which is not penalized), plus a supplier bonus and warmth; the top `LIMIT.shortlist` = 60, plus up to 10 suppliers in the place.
(3) **Claude ranks** (kind `find`, effort low): the shortlist goes as numbered lines (`P#` a candidate, `E#` a line from our records), scrubbed of links, addresses and numbers, and the answer must name only `P` ids and `E` ids under that candidate (`readRank` drops anything else).
The panel shows Claude's summary, how the request was read, then each pick with its role, fit and place pills, Claude's one-line why and **the record lines themselves**, never Claude's wording of them, so every reason can be checked; then what is not on our records, and the keyword results below as before.

**Cost**: a search is two calls; only the ranking counts toward the 100 asks a person a day (`usage` skips `find_q`), both count toward the $50 month.
Role-limited logins are refused (403) and see the keyword search alone.
`#res=<query>` deep links now open the tab (the hash was used as an element id; `index.html` and `myday.js` split on `=`) and run Claude's search once the data is ready.
Checked Dec 15 by loading the branch's files into the live page with Claude's two answers stubbed (the live Worker has no `find` kinds until the backend deploys): 8,766 people and firms searched, 934 matched, 60 sent; the shortlist held Baja Nearshore's CEO, a PEMEX engineer in Mexico City and a recruiter for Mexico.
Tests: 6 in `tests/smart-search.test.mjs` and 1 in `tests/ask-worker.test.mjs` (413 pass).

**Merged to `main` on Dec 14, 2026 at 20:52 UTC (`5b6eda5`; Hemang: "show it in live dashboard")**; the backend deploy and the site build both passed.
First real search on the live page (Chrome, signed in as Hemang), "network engineer in Mexico" through the `#res=` link: the tab opened and ran it, 62 on the shortlist, 4 picked (a recruiter who told Mack he has a contact in Mexico for Mexico roles, a recruiter whose title covers Mexico, Baja Nearshore's CEO, and an IT staffing consultant Mack had asked for Mexico experts), each with its record lines; Claude said plainly that no network engineer in Mexico is on our records.
A browser that had the page open before the deploy kept running the old `resources.js` from cache with the new `smart-search.js`, so no panel showed until a reload past the 10-minute cache (the Reload dashboard button does this).

## A skill is looked for only where one of its words is

**A skill is looked for only where one of its words is** (Hemang, Dec 26, 2026; part of [Kept dates, notes read once, and closed views not drawn](page-shell.md#kept-dates-notes-read-once-and-closed-views-not-drawn)).
The first opening of the tab ran every skill's pattern over every line of six thousand people, which held the page still for 2.6 seconds.
`skillsNear` (`artifact/resource-engine.js`) first looks which skills could be in a line at all, by the first word of each of their names (`OPENS`), and runs only those patterns.
The pattern that finds a person's name in a sentence of a recorded call is built only for people who have one (`heardOf`, `artifact/resources.js`).
The same result is what counts: on 6,000 made-up people and 105,174 skills, `main` and the branch read not one differently, and a test holds every skill's own names against it.
The test tries every term of every skill as it stands, in capitals and between signs, and fails when one is missed, so a new skill whose pattern begins in a way its terms do not show is noticed.
First opening on the live data: 2,645 ms before, 840 after.
Undo: have `skillsNear` return every skill.
