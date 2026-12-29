# Platform Providers

Files: `artifact/partners.js`, `artifact/partners.css`, `artifact/providers-rules.js`, `scripts/provider_read.mjs`, `backend/caps.js`

Tests: `tests/provider-read.test.mjs`, `tests/providers-rules.test.mjs`, `tests/zoho-changes.test.mjs`

**How it stands** (Dec 24, 2026)

- The tab was called Partners until Dec 18, 2026. It opens on what we need partners for, then recommended people and firms that deliver work.
- Premium, Second tier, Pursue and Not a platform provider are Mack's own tiers, on the Zoho field Partner Tier.
- The daily drafts job also reads who could deliver work, and adds what it finds to the firm's Account in Zoho: only for a person who runs that firm or works at one of ten people or fewer, only added at the bottom, never overwriting, logged and undoable.

**Also changed by**

- [Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need](rounds.md#dec-21-2026-calls-priority-33-a-reason-to-leave-99-the-vendor-role-and-platform-providers-by-need)
- [Suggested messages that know where things stand and learn from what is sent](suggested-messages.md#suggested-messages-that-know-where-things-stand-and-learn-from-what-is-sent)
- [A system between the sources and the dashboard](integration-layer.md#a-system-between-the-sources-and-the-dashboard): LinkedIn messages and calendar meetings show on a firm's page

Oldest first below; where two entries disagree, the newer one stands.

## Partners

Partners (`#pt`, the tab after Find a resource; Hemang, Dec 4, 2026: "when I go to a call with Tap Innovations I want to see one place with everything they have shared about themselves and what we have inferred").
`artifact/partners.js` and `artifact/partners.css`, copied into `site/` by the workflow (gitignored there), script loaded after `resources.js` and before `rowlinks.js`, stylesheet in the `#pt` section.

**Public passcode-locked site only.** Rules from Hemang's answers that day: a tab of its own (not inside Find a resource), **every Account with data** (dataset `account_caps`: Accounts with a Sourcing Model or an Account Type, about 1,200, clients included under their own chip), and email in their own words.
The list searches name and text, and a typed role or skill reaches the Capability Areas through Find a resource's vocabulary (`capKey` compares the first eight letters, because Zoho's picklist shortens the map's area names to 25 characters), most-known-about first.
A profile (`#pt=<slug>`, slugs unique) has: a Missing box (`gapsOf`: no capabilities, only inferred, no signed referral agreement, and for companies that deliver work no rate, unknown availability, not confirmed in 90 days; nothing in their own words); **What they told us** (`acct_intel` rows of kind `told`: their website, calls, email, each with source and date); **What we have recorded in Zoho** (the 12 Account fields created Dec 3, 2026: Capability_Areas, Skills_Tools, Certifications, Rate_Commercial_Terms, Coverage, Jobs_Delivered_With_Us, Capabilities_Verified_On, Capability_Notes, Capability_Confidence, Sourcing_Model, Availability, Quality_Rating, plus Description); **What we inferred** (`acct_intel` kind `inferred` and the capability map rows for their people from `res_people`); calls (`ff_summaries`, one card per call however many of their people attended) and Zoho meetings; **Email and chats** (the Chief of Staff feed through `window.CC_LAZY('cos_feed')`, every item whose participant is a feed person with `zoho_account` = the Account or `zoho_id` among its contacts; Fireflies items skipped when `ff_summaries` already has their calls); conversation notes; people (names open the brief); deals and Zoho Sign agreements.
Its own `account_caps` loader keeps multi-selects as arrays, because "Lean, Process, Fractional" carries commas.
Dataset `acct_intel` (`{aid, kind: told|inferred, src: site|call|email|web|map, text, who, at, url}`) is written by hand from reading their calls, email and website, sealed as `partners.sealed.json` on the orphan `partners-snapshot` branch (in the workflow's sealed loop and leftover check); first build Dec 4, 2026, 23 points on 11 companies (TAP Innovations, Potts Consulting, iConflux, BoxByte, Shared Performance, Lucentive, Staffrex, WattNext, ACUVI).
A point is attributed to a company only when the call or email shows that company said it: Fireflies matches calls to contacts by any attendee, so internal calls attach to partners who were on them, and two candidate points (City Tech's Paylite on Forte's record, a middleware product that was ours) were dropped for that reason.
Reseal the whole dataset when adding points.
The Fireflies summaries were backfilled for 2026 the same day (829 calls from Jan 11; 554 rows, 372 calls); that run found `ff_summaries.py` dropping every call Mack joined from his personal address as a family call, fixed by adding that address to `TEAM_HASHES` and exempting team addresses from the `FAMILY` test (personal drops went 201 to 71).
On Dec 3, 2026 the capability map was backfilled into those Account fields (356 Accounts; the 29 Client Accounts' title-inferred areas were cleared at Hemang's call).
Read-only.
Tests: `/tmp/pt/t.cjs`, 20 Playwright assertions on synthetic fixtures (outside the repo).

## Platform Providers

**Platform Providers** (Hemang, Dec 18, 2026, from Mack's live call that morning, where he called 1,207 companies "crazy to manage", judged premium firm by firm on relationship depth and quality rather than by any count, and asked for the people from B2B and Founder Network who could become platform providers, each with a priority; his answers: list both referral-only firms and firms that deliver work; premium is Mack's own tier on a new Accounts field that anyone who may change Zoho sets; the default list is recommended partners plus firms that deliver work; recommended people are evaluated one by one on communication, our actual relationship, its depth, warmth and the quality of work we expect from how we talk about them; past delivery is left out until someone has delivered work for us; capabilities Claude finds go straight into Zoho with no review, never overwriting, added at the bottom, Capability Confidence Inferred by Claude, every write logged and undoable; built on branch `platform-providers-preview`).

**Supersedes** the Dec 4 Partners tab's opening view (every company, most known about first) and its rule that the tab is read-only, and, for capabilities alone, the constraint that the write connection is never used from a scheduled job: the daily drafts job now writes to Accounts through the backend.

*Zoho*: field **Partner Tier** (`Partner_Tier`, picklist on Accounts: Premium, Second tier, Pursue, Not a platform provider; Standard layout, Account Information; created Dec 18, 2026 through the connector at Hemang's go-ahead).
The value **Inferred by Claude** has to be added to Capability Confidence by hand in Zoho (the connector cannot edit a picklist); until then Zoho stores it anyway, since the API keeps any text it is sent in a picklist.
`account_caps` now also reads `Partner_Tier` and takes any Account with a tier (1,207 rows on Dec 18).
The write token needs **accounts.READ and accounts.UPDATE** (added to `cf-check.yml`'s list); until it is reissued with them, the tier button and the capability writes are refused by Zoho and say so.

*Backend*: change kind `account_tier` in `backend/zoho.js` (Accounts, `Partner_Tier`, the four values or empty; `options.tier`); `backend/caps.js` with `POST /caps/auto` (the job's proof only, `isJob`): up to 60 items `{account_id, areas, skills, note}`, each Account reread, then `mergeCaps` adds only picklist values it lacks to Capability Areas, terms the Skills and Tools text does not mention on a new bottom line `Added by Claude, <day>: …`, one line `Claude, <day>: …` at the bottom of Capability Notes, and sets Capability Confidence to Inferred by Claude only when it is empty or Not recorded; nothing new means no write; a text field past 2,000 characters is left alone.
Each Account written is one `changes` row, kind `acct_caps`, user `Claude (daily review)`, field `Capabilities`, old and new holding all four fields; `CAPS_PER_DAY` = 150 a Central-time day; a scope refusal from Zoho stops the run.
Undo (`undoCaps`, through the usual `/changes/undo` and its rules on who may) writes the four old values back only while Zoho still holds exactly what was written.
The deploy check makes sure `/caps/auto` refuses a wrong proof.

*Drafts job* (`scripts/fn_drafts.mjs`, rules in `scripts/provider_read.mjs`, tests `tests/provider-read.test.mjs`): beside each draft, for people in the two campaigns who have talked with us (`wantsRead`: a message from them or a call), Claude also returns `provider` `{could yes|maybe|no|unknown, offers, offers_quote, areas, skills, quality strong|good|mixed|unknown, quality_why, quality_quote}`; `cleanProvider` keeps a yes or maybe only with its sentence found in the history, areas only from Zoho's picklist, skills only when named in the history, and a quality only with its sentence.
Counted in code, never asked: `factsOf` (messages each way, who wrote last, call days, first contact, channels, warmth by the Founder Network Today rule with a call counted once a day).
Rows gain `provider`, `pf`, `name`, `title`, `company`, `account_id`, `rel`.
People in that group whose cached draft predates the read are drafted again once (an estimate: a few hundred calls on the first run, then only people whose records changed).
After drafting, `capItems` makes one item per company (never our own companies, never a person without an Account) and sends only what changed since the last send (`capw` in the job's state) to `/caps/auto`; `CAPS_AUTO=off` turns it off, `CAPS_MAX` (60) caps a run.

*Page* (`artifact/partners.js`, rules `artifact/providers-rules.js`, `window.CC_PROVIDERS`, tests `tests/providers-rules.test.mjs`; tab renamed Platform Providers): views Recommended and delivers work (the default), Recommended, Delivers work, Premium, Second tier, Pursue, Not a platform provider, All companies (with the old kinds of company).
Score = 100 × (0.30 delivers work + 0.15 expected quality + 0.15 warmth + 0.15 depth + 0.15 relationship + 0.10 communication); recommended when they could deliver and score 45+, never once tiered Not a platform provider.
Order: tier, then recommended, then score.
Each row shows the tier (a select for a login that may change Zoho, through `CC_ZCHANGE.setAccountTier`, confirmed and undoable like every change, and shown at once from the change log), the best person and their score, the five factors (Communication, Relationship, Depth, Warmth, Expected quality marked inferred) and what they offer.
A recommended person whose company is not an Account is listed as No Account in Zoho, with no tier.
A profile opens on As a platform provider: the tier, each person with every factor's reason and the sentences behind what they deliver and their expected quality, No delivery with us yet, and What Claude added to Zoho with Undo.
`zoho-change.js` exposes `setAccountTier`, `valueOf`, `log`, `undo`, `can`, `tiers` and announces changes as `cc-zc-change`.
Tests: 5 added to `tests/zoho-changes.test.mjs`, 3 + 3 new (523 pass); outside the repo, `/tmp/zc/t-pp.cjs` (26 Playwright assertions on the locked synthetic build with the real Worker code and a fake Zoho, `PP=1 SE=1 MD=1 bash rebuild.sh lock`) and the drafts job against `/tmp/dl`'s stand-in API (an invented sentence, area, skill and quality dropped; capabilities sent once and not again; only people who talked with us redrafted for the read); earlier suites rerun unchanged (75, 12, 11, 32, 20) and the demo still builds.

**Merged to `main` on Dec 18, 2026 at 01:57 UTC (`92a8025`; Hemang: "Yes")**; the backend deploy, the site build and the leak guard passed, and `/health` names the merge commit.
On the live page (Chrome, signed in as Himanshu, read-only) the tab reads Platform Providers and opens on Recommended and delivers work, 66 firms (Recommended 0 until the first daily drafts run after the merge, Delivers work 66, All companies 1,204), each row with the tier select.
The secrets check on the merge still reads Missing: contacts.CREATE, accounts.READ, accounts.CREATE, accounts.UPDATE, notes.CREATE, so tier changes and capability writes are refused by Zoho until the write token is reissued; "Inferred by Claude" is not yet a Capability Confidence value in Zoho.

**The write token was reissued on Dec 18, 2026** (07:42 IST): the secrets check reads Missing: none, with accounts READ, CREATE and UPDATE, contacts CREATE and notes CREATE added, and the backend was redeployed with it.
On the way the new token was first pasted into `ZOHO_REFRESH_TOKEN`, the site build's read-only secret, and that build failed with `OAUTH_SCOPE_MISMATCH` on every query (nothing published, the site kept its last data); `ZOHO_REFRESH_TOKEN` was given a fresh read-only token (`ZohoCRM.coql.READ,ZohoCRM.modules.READ`) and the next build passed.
Keep the two tokens separate.

**Capabilities go on an Account only when the person runs that firm** (Hemang, Dec 18, 2026, after the first real run): "Inferred by Claude" was added to Capability Confidence through Zoho Setup the same morning and the daily job was run once by hand (run 50208645696): 54 people read as able to deliver, capabilities sent for 30 companies, 24 written, 1 refused, the last batch stopped when Zoho did not answer.
Two of the 24 put a consultant's own skills on their employer's Account.
So `capItems` now keeps a person only when `runsFirm` says they run the firm: a title naming founder, co-founder, owner, proprietor, principal, managing partner, managing director or member, president (never vice president), CEO, a bare Partner, independent, freelance or self-employed; else when Zoho's No. Of employees (`No_Of_employees`, read as `account_sizes` in `fetch_zoho.py --set review`, `sizeOf`: an exact number, the top of a range, or N for N+) is at most `SMALL_FIRM` = 10.
Anyone else's read stays on their Platform Providers row and never reaches Zoho; the log line counts the companies left alone.
The two wrong writes were undone from the dashboard's change log.
