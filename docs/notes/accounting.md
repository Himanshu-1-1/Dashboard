# Accounting, invoices, payroll and TimeStation

Files: `artifact/accounting.js`, `artifact/accounting.css`, `artifact/invoices.js`, `artifact/payroll.js`, `artifact/payroll-rules.js`, `artifact/payroll.css`, `artifact/roleday.js`, `artifact/roleday.css`, `backend/acct.js`, `scripts/timestation.mjs`, `jobs/timestation.yml`

Tests: `tests/payroll.test.mjs`, `tests/roleday.test.mjs`

**How it stands** (Dec 24, 2026)

- The accounting card moved from Deals to its own tab on Dec 11, 2026, under the month-end checklist.
- Pay amounts exist only in the payroll part of the data, handed to logins that see the Accounting tab. They never go into the repository, the rest of the data or a log.
- TimeStation is read every hour and never written. The accounting sheet's pay terms and payments are imported by hand.
- A deal's last two stages read Work Completed and Amount Settled in Zoho. The page folds both into Closed and keeps the real stage beside it (`foldWonStages`).
- Zoho Books is not built. What it needs is the last entry here.

**Also changed by**

- [Roles, and each login's own part of the data](logins-and-roles.md#roles-and-each-logins-own-part-of-the-data)
- [Round 2: each person's own tasks, the finance mail, finished projects and the legal history](my-day-and-tasks.md#round-2-each-persons-own-tasks-the-finance-mail-finished-projects-and-the-legal-history)

Oldest first below; where two entries disagree, the newer one stands.

## Accounting on the Deals tab

**Accounting on the Deals tab** (`artifact/accounting.js`, `artifact/accounting.css`; Hemang, Dec 8, 2026, from Mack's Accounting Weekly call of Dec 7, 2026).

**Since Dec 11, 2026 the card is on its own Accounting tab, under the month-end checklist** (see Roles).

**Public passcode-locked site only**: the accountant (Devjet) has no Zoho access, so this card is his view of the deals; copied into `site/` by the workflow (gitignored there), script after `campaign90.js`, stylesheet in the `#deals` section; it mounts under the 90-day card (`#accounting`, which is also a bookmarkable address that opens the Deals tab on it and keeps the hash).

**Two new Deal stages** were added in Zoho the same day: Closed Completed (work delivered, money still owed one way or the other) and Settled Up (customer payment and partner commission both resolved; paid but owing delivery or a refund is not settled).
No Delivery Status field (Hemang).
Because 38 places on the dashboard test `stage === 'Closed'` for won, `mergeDatasets` in `site/index.html` folds both later stages into Closed (`foldWonStages`, `WON_LATER`): every dataset row with `Stage`/`stage` at a later stage reads Closed and keeps the real value in `Stage_full`/`stage_full`; in `deal_stage_history` a Closed row that moved on to a later stage reads as still standing and the later-stage continuation rows are dropped, so a won date stays the day the deal entered Closed; the dates each deal entered Closed Completed or Settled Up are kept as dataset `deal_won_steps` (`{deal_id, stage, at}`, in `DS_DEFAULTS`).

**The private Claude Dashboard does not have this fold** (its `files/model.js` needs the same `mergeDatasets` change), so there a deal at a later stage drops out of every won count until it is applied.
`rb_deals` in `fetch_zoho.py` gained `Completion_Date` and `Proposal_URL`.
Calc `acct_rows` (inputs `rb_deals`, `deal_stage_history`, `deal_won_steps`): client deals (no partner or platform agreements; own-company accounts Akhani LLC, Tech Transpire, True Lean Solutions left out) at Closed, Closed Completed or Settled Up, by Mack's rules: Fixed Bid or Placement Fee = Delivery (bill on the contract's schedule), SaaS or Time & Material = Ongoing (bill monthly), both = Delivery plus a split-into-two-deals gap (PCAZ), neither = No billing type; Platform Solutions is a tag only.
Hemang's rules: payment is read from the stage alone; completed = Completion Date, else the day it entered Closed Completed, else Settled Up; a settled deal is listed for 90 days (`SETTLED_DAYS`) after entering Settled Up, folded; one with no Settled Up date (settled before the stage existed) stays listed.
Columns: project and Next Step, customer, Deal Type, status pill, Amount ("Enter amount in CRM"), signed (entered Closed), completed, Referred By (else Direct), commission terms with the amount worked out only for a plain percentage (`COMM_RE`, as in Partner view), contract (Proposal URL, amber Not linked), and Fix in Zoho gaps (no contract link, no Amount, two billing types, no billing type, a referrer with no terms, terms with no referrer).
Chips per section plus With gaps, Download CSV, a How this list is worked out fold.
Employee and contractor pay stays out (Mack: Excel).
On Dec 8 only PCAZ carried a Proposal URL; the signed PDFs for ShelfProof, UV Concepts, Acuvi and NRI exist only as email attachments and wait on a Drive folder Devjet can open.
Tests: `/tmp/acct/t.mjs` (the fold and the calc on synthetic rows, outside the repo).

**Signed contracts from Zoho Sign** (Mack, Dec 8, 2026 accounting call: accounting must see the signed contract for every deal, and signing should close the deal; Hemang chose auto-close on signing, a Drive folder for the links, and Zoho Sign shown on the card but still flagged): `acct_rows` also reads `sign_docs` and names a signed Zoho Sign document per deal (`sign_doc`: linked by its Deal field first; else on the deal's Account or Contact, MNDAs, NDAs and referral agreements left out by `NOT_CONTRACT`, which must not rely on `\b` because Zoho names use underscores, as in `Akhani_LLC_MNDA`), shown under the Contract cell with its signed date and a Zoho link marked team only, and in the CSV.
The deal stays on Fix in Zoho until Proposal URL holds a link the accountant can open, since a Zoho Sign record has no shareable link and he has no Zoho login; a document found on the customer rather than the deal adds Link the signed Zoho Sign document to this deal.
On Dec 8 only 1 of 39 signed Zoho Sign documents carried a Deal, and the only client contract in Zoho Sign was PCAZ's Services and Subscription Agreement, linked to its deal (and account) that day; ShelfProof, UV Concepts, Acuvi, NRI and TSTP were not signed through Zoho Sign.

**Signing closes the deal** (Hemang's go-ahead, Dec 8, 2026): Zoho workflow rule **Close deal when contract is signed** on module Zoho Sign Documents (Create or Edit, first time the criteria are met: Document Status is Signed and Deal is not empty) runs Deluge function `automation.closeDealOnContractSigned(int docId)` (argument mapped to the Zoho Sign Document record Id).
It skips a document whose name reads as an MNDA, NDA or non-disclosure (same pattern as `NOT_CONTRACT`), anything not Signed, no Deal, and a deal already at Closed, Closed Completed, Settled Up, Closed Lost or Closed Lost to Competition; otherwise it sets the deal's Stage to Closed and logs the move.
Tested Dec 8 on PCAZ's agreement (skipped, already Closed) and on Acuvi's MNDA (skipped as an NDA).
It only fires when the contract is sent from the deal or the Deal field is filled in on the signed document; it never fills Proposal URL, so the Accounting card keeps flagging the shareable link.
Undo: deactivate the rule in Setup, Workflow Rules.
This is a Zoho-side automation, not the dashboard's client, which stays read-only.

**Stages renamed** (Hemang, Dec 8, 2026): Closed stays Closed; Closed Completed is now **Work completed** and Settled Up is **Amount settled** in Zoho.
COQL returns a picklist's display name (Closed itself is the display name of actual value Negotiation/Review), so `foldWonStages` reads both spellings (`WON_NAME`, `canonWon`) and always writes the new name into `Stage_full`, `Moved_To_full` and `deal_won_steps`; `accounting.js` does the same (`canonStage`), and its pills read the Zoho names.
Shipped before the rename so the page never met an unknown stage.
Wherever this file says Closed Completed or Settled Up above, read Work completed or Amount settled.

**Zoho returns them as Work Completed and Amount Settled** (capital C and S), so the fold and `accounting.js` match all four names without regard to case (fixed Dec 9, 2026); until then the 5 deals at those stages read as open across the page and were missing from Accounting.

**What we are asked for** on Find a resource lists open client deals only (Hemang, Dec 9, 2026): never one closed, lost, Work completed or Amount settled.
Its two counts (hands-on people, of them we talk to) are buttons (Hemang, Dec 9, 2026): each opens the very people it counts in a row under that skill (`demandPeople`, `supplyOf` now returns the rows), with name, title and company, how they fit and how well we know them, 25 at a time, Open in the search and Close.

## Payroll and TimeStation

**Payroll and TimeStation** (Hemang, Dec 15, 2026; built on branch `payroll-preview`).
His answers that day: pay comes from TimeStation for people paid by the hour and from the accounting sheet for the rest; **Mack agreed to pay amounts on the dashboard** (this lifts the Dec 7 rule for this card only; the finance mail scan still drops payroll mail); everyone with access to Accounting sees it, and Shruti is taken off the Accounting tab; client billing shows hours only, no amounts; a project is assigned once its client deal is Closed or later; a project is not visible on TimeStation when its client has no department there or a person on it has not logged hours; every signed project counts; payroll is by calendar month; the 2026 sheet is the source for now (after January the team decides between new sheets and Zoho Books).

**TimeStation** (`scripts/timestation.mjs`, `jobs/timestation.yml`, hourly at :05, Node 22, secret `TIMESTATION_API_KEY`): GET only on `https://api.mytimestation.com/v1.2` (Basic auth with the key): departments, employees, each employee's departments, and each employee's shifts from Jan 1, 2026 (one query each; a full answer of 2,000 is asked again by month); about 2 requests per person per run against TimeStation's 5,000 a day.
Whitelisted out: `ts_depts` `{id, name, type}`, `ts_people` `{id, name, title, primary, rate, depts: [{id, rate, primary}]}` and `ts_hours` `{e, d, day, min, n, open}` (minutes per person, department and Central-time day the shift started; an open shift counts what TimeStation reports so far), `ts_run` `{at, ok, from, to, calls}`; never a PIN, card number, QR code, email, custom field, GPS location or device.
Sealed as `timestation.sealed.json` on the orphan `timestation-snapshot` branch with `content.mac` (an HMAC of the content under `MAIL_KEY`, never a plain hash) so the site build is started only when the hours changed; when TimeStation can't be read nothing is pushed and the last copy stands.

**The sheet** (2026 TT & TLS Accounting, owned by Mack): `pay_terms` from the Pay Terms tab `{name, amount, currency USD|INR, unit hour|month|null, level, goal, goal_unit}`, `pay_paid` from PEOPLE `{name, period YYYY-MM, usd, inr, paid, paid_on, bonus}` (the memo column is not kept, only whether it says bonus) and `pay_import` `{at, sheet_modified}`, imported by hand through the Sheets connector (the build has no Google access), sealed as `pay.sealed.json` on the orphan `pay-snapshot` branch; rebuild in a scratch folder (`work/pay`), reseal (`node scripts/seal.mjs scripts/seal_key.pub.pem pay.sealed.json pay_terms=… pay_paid=… pay_import=…`) and force-push the single-commit branch whenever the sheet's pay terms or payments change.
First import Dec 15, 2026 (sheet modified Dec 12): 12 pay terms, 37 payments May to December.
Imported again on Dec 23, 2026 from the sheet as of Dec 20: the same terms and payments, one of them with its rupee figure corrected; words typed in the Goal columns that are not a goal are left out, and a row with no period is not a payment yet.

**The payroll part** (`lock_site.mjs` `PAY_DS`): the seven datasets are taken out of the sealed data before anything else reads it, so they are in neither the whole data nor any role part, and go only into `p-pay.<hash>.bin` under `partKeyFor(root, epoch, 'pay')`, written in every build (empty when neither source is in it).
The backend hands that key on top of the data key or the part keys (`keysFor`) only when `payOf(roles, tabs)` (`backend/scope.js`): the Accounting role, every tab, or a tab list holding `acct`; never the shared passcode or the deploy check.
`/me`, `/auth/*` and the Logins list carry `pay`; losing payroll (Accounting hidden, the role taken away) counts as less data and moves the data key on, like narrowing; the log and the Logins screen say "with payroll".
Page: `isPayKey`, `payState`, `window.CC_PAY {held, inBuild, failed}`; a missing pay part never stops sign-in; `scopeSig` includes `+pay`, so a change reloads the page's data.

**The card** (`artifact/payroll-rules.js` pure, `window.CC_PAYROLL`, tests `tests/payroll.test.mjs`; `artifact/payroll.js`, `payroll.css`; public site only, copied by the workflow, gitignored in `site/`; slot `#acct-pay` under the month-end checklist; drawn only when `CC_PAY.held`): Payroll and TimeStation, one month at a time (last month by default, this month so far and every month with hours or payments offered).

**Payroll**: each person, matched sheet first name to TimeStation whole name (a first name two people share is not guessed); hourly = minutes × the TimeStation rate (a department's own rate first, then the person's), the sheet's rate only when TimeStation has none, a difference between the two flagged; monthly = the sheet amount; the currency is the sheet's (TimeStation keeps none; a person with no sheet row is read as USD and flagged); paid from PEOPLE, compared in the same currency, never when a bonus is included; totals per currency, never converted; hourly sheet rows with no TimeStation login and no payment, and rows with no unit, are named once under the table.

**Hours by client**: minutes per department, tied to the Zoho client whose account name it matches (legal endings ignored; one name the start of the other word for word when only one client fits) or to `DEPT_MAP` (department id to account id or `internal`; Tech `dpt_m82pjgegx6` is internal), our own teams by name (`INTERNAL_RE`); hours only.

**Signed projects TimeStation does not show** (`projectChecks`, over `acct_rows`): Client not set up in TimeStation (any signed stage, Amount settled for 90 days as on the accounting card), and, while the deal is Closed, Nobody logging hours (no one in the department, or a member with no hours there for `QUIET_DAYS` = 7); departments tied to no signed client are listed folded.
Data health lists TimeStation (behind after 3 hours) and the sheet import (after 35 days).
Tests: 8 in `tests/payroll.test.mjs`, 1 added to `tests/lock-site.test.mjs`, `tests/roles.test.mjs` and `tests/logins.test.mjs` updated (423 pass); outside the repo, `/tmp/zc/t-pay.cjs` (29 Playwright assertions on the locked synthetic build with the real Worker code, `PAY=1 SE=1 MD=1 RL=1 bash rebuild.sh lock`: who downloads the payroll part, the card's figures and checks, the month switch, Data health, the Logins screen, and that hiding Accounting from Shruti takes payroll away and moves the key on).

**Merged to `main` on Dec 15, 2026 at 05:05 UTC (`ce89551`; Hemang: "Yes go ahead and merge it").**
Shruti's Accounting tab was taken off on live the day before (her login now has an explicit list of every tab but Accounting, so a tab added later does not appear for her until ticked).
The first TimeStation read, started by hand: 6 departments, 9 people, 959 shifts into 543 person-days, 20 requests.
The build after it locked the payroll part (ts_hours 543, pay_terms 12, pay_paid 37).
The live card in Chrome, signed in as Hemang, opened on November 2026 with 6 people and 3 to check; a browser holding the page from before the deploy showed no card until the scripts were fetched past the 10-minute cache.
Found live: two client departments in TimeStation did not link to their Zoho clients by name (the courier client's and the Golang engagement's), so 6 signed projects read as not set up; tied by id in `DEPT_MAP` and Legal added to `INTERNAL_RE` on branch `payroll-deptmap` (`ab9be5e`).

**Only projects in progress are checked** (Hemang, Dec 15, 2026: NRI should not show since it is completed): `projectChecks` looks at deals at stage Closed alone, so Work completed and Amount settled never read as not set up; the section is titled Projects in progress TimeStation does not show.
Merged the same morning (`2d5408e`; Hemang: "Sure but NRI should not show since it is completed").
Live after it: Acuvi is the one project in progress with no TimeStation department, and on the courier client's department the people on it last logged hours there 50 to 95 days ago (their work on it is logged under Tech).

**Invoices to raise** (Devjet and Hemang, Dec 15, 2026: which invoices can be processed next month; built on branch `invoices-preview`; `artifact/invoices.js`, rules `invoiceList` in `payroll-rules.js`, slot `#acct-inv` above the payroll card, copied by the workflow, gitignored in `site/`): a card on the Accounting tab listing, for this month (raised on the 1st of the next) or last month, every signed client deal at Closed or Work completed (Amount settled is done and left out; a deal signed after the month is left out), with what to invoice by Deal Type: Time & Material a monthly invoice for the hours worked, with the month's TimeStation hours on the client's department and who logged them; SaaS a monthly invoice at the contract's fee; Fixed Bid or Placement only when the contract's payment schedule sets one; a deal billed both ways shows its monthly part plus the schedule; Work completed the final invoice or collecting what is owed; no billing type says to set it in Zoho.
Hours only, never amounts or rates.
Billed by the hour with no TimeStation department reads No TimeStation department in amber.
The contract link is Proposal URL.
From January 2027 a Zoho Books column marks each deal's invoice dated from the 1st of the month to the end of the next (`bk_invoices`, `deal_id` from the Books–CRM link; void invoices ignored); until that dataset exists the column is not drawn.
Live data on Dec 15 for December: Acuvi (hours, no department), PCAZ (monthly fee plus schedule), UV Concepts (finished).
Tests: 1 added to `tests/payroll.test.mjs` (424 pass).

**Merged to `main` on Dec 15, 2026 at 05:24 UTC (`f7c402d`; Hemang: "Yes")**; the site build passed and the live card showed in Chrome, signed in as Hemang, above the payroll card with the three December rows.

**Signed contracts from completion emails** (Hemang, Dec 15, 2026: suggest contracts to link from Zoho Sign; built on branch `sign-suggest`).
Client contracts were sent from the Zoho Sign app, not from the deal, so the CRM's Zoho Sign module (`sign_docs`) never held them.
The same day, at Hemang's go-ahead, the signed PDFs for Acuvi, UV Concepts and ShelfProof were taken from their completion emails, saved to each client's folder in the shared client Drive folder, and their links written to Proposal URL on the three deals through the Zoho connector.
Going forward: the hourly ops scan works out dataset `sign_done` (`signDone` in `scripts/ops_rules.mjs`, no model: from e-signature notices in `inbox.sealed.json`, subject `Document <name> has been completed` (Zoho Sign) or `Completed: <name>` (DocuSign), `{key, name, at, day, svc}`, never the mail's text), sealed in `ops.sealed.json` with `?=`, in the accounting and legal parts and `DS_DEFAULTS`.
`acct_rows` reads it: a deal with no Proposal URL and no Zoho Sign record gets `sign_mail`, the newest completed document whose letters-only name holds the client's name or a distinctive word (4+ letters, not a generic word such as proposal, final, sow, akhani) of the client's or deal's name, MNDAs, NDAs and referral agreements left out.
The Accounting card's Contract cell and Invoices to raise say Likely contract: <name>, signed <day>, and the gap says to save it to the client's Drive folder and put its link in Proposal URL.
Checked on live data with the four completion emails found: each of Acuvi, UV Concepts and ShelfProof matched its own document, PCAZ (linked) and NRI and TSTP (not in Zoho Sign) got none.
Only notices within the scan's 120 days are read.
Test added (425 pass).

**Merged to `main` on Dec 15, 2026 (`f3c9283`; Hemang: "Yes")**; the site build passed.
`sign_done` reaches the page from the next hourly ops scan (:45 UTC); until then, and whenever every signed deal already has a contract linked, the cards show nothing new.

## Next, Zoho Books

**Next, Zoho Books** (Hemang's answers the same morning: invoices start in Zoho Books in January 2027; the Books–CRM link is on; one organization for Akhani LLC; subscriptions are already in the Books bank feeds, Mack's card included; the dashboard spots repeat charges and Devjet confirms or dismisses each): needs a read-only refresh token from the CRM's Self Client with `ZohoBooks.invoices.READ`, `customerpayments.READ`, `bills.READ`, `expenses.READ`, `banking.READ` and `settings.READ`, saved as `ZOHO_BOOKS_REFRESH_TOKEN` with `ZOHO_BOOKS_ORG_ID`; not built yet.
Read from Books, beyond bills: every bank and card account in the Books feeds, debits and credits, categorized or not, since charges such as AI subscriptions hit a card and never become a vendor bill (Hemang, Dec 15, 2026); repeat charges are grouped by merchant and rhythm, credits kept apart from spending, transfers between our own accounts left out; payroll transfers sit on a payroll line of their own on cash flow and burn, never in the recurring list (Hemang, Dec 15, 2026).
The scopes also include `ZohoBooks.vendorpayments.READ`, so a paid bill shows when it was paid.
