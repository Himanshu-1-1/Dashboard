# Changes to Zoho from the dashboard

Files: `backend/zoho.js`, `backend/newcontact.js`, `artifact/zoho-change.js`, `artifact/zoho-change.css`

Tests: `tests/zoho-changes.test.mjs`

**How it stands** (Dec 24, 2026)

- Only the backend writes to Zoho, one named kind of change at a time (`KINDS` in `backend/zoho.js`, `CHANGE_KINDS` for the rest). Nothing here deletes.
- Every change is asked for in a dialog, reread from Zoho right before it is written, logged with who made it, and can be undone while Zoho still holds it (a new contact or deal cannot). The confirmation stays (Hemang, Dec 22, 2026).
- Zoho stores any text it is sent in a picklist, so the value lists in the code are the guard. Add a value there only after it exists in Zoho.
- Zoho's API answers success even for a field that is on no layout. Read a field back before trusting a write to it.
- Moving anyone off Priority 99 needs a reason.

**Also changed by**

- [Money](deals-and-targets.md#money)
- [Founder Network Priority by where they stand, with buttons on Mack's review](founder-network.md#founder-network-priority-by-where-they-stand-with-buttons-on-macks-review)
- [Platform Providers](platform-providers.md#platform-providers)
- [Not in Zoho, checked against the exports; Link and Dismiss](who-we-spoke-with.md#not-in-zoho-checked-against-the-exports-link-and-dismiss)
- [Box Byte's own login: Akash adds and keeps Box Byte's leads](box-byte.md#box-bytes-own-login-akash-adds-and-keeps-box-bytes-leads)
- [Which Contacts fields are on no layout](chief-of-staff-feed.md#which-contacts-fields-are-on-no-layout)
- [Dec 21, 2026 calls: Priority 33, a reason to leave 99, the Vendor role, and Platform Providers by need](rounds.md#dec-21-2026-calls-priority-33-a-reason-to-leave-99-the-vendor-role-and-platform-providers-by-need)
- [Who is in the wrong Priority](b2b-tab.md#who-is-in-the-wrong-priority)
- [A free demo on the visitor's own process](free-demo.md#a-free-demo-on-the-visitors-own-process): somebody who signed up is added with the ICP tag, and what Zoho is told comes from the demo's own record

Oldest first below; where two entries disagree, the newer one stands.

## Zoho fields added Oct 28, 2026

Zoho fields added Oct 28, 2026 (Hemang, via the Contacts layout): Other Accounts (`Other_Accounts`, multi-select lookup Contacts to Accounts; Accounts side `Other Contacts`; linking module `Contacts_X_Accounts`, dataset `other_links`) for people tied to more than one company (Mack, Oct 28: Stacy Baker, founders with several entities); Account Name stays their main company.
The account checks (`b2b_account_gaps` wrong-deal rows, QA `d-mismatch`) accept a deal on any of a contact's Other Accounts.
Priority History tracking on the Priority picklist (module `Priority_History`, also recording LI Connect and Assigned).

## Changes to Zoho from the dashboard

**Changes to Zoho from the dashboard** (Hemang, Dec 9, 2026: all five kinds in one release, any signed-in teammate may change any record, the accountant's login only looks, who made a change lives in the dashboard's log and not in a Zoho note).

**Merged to `main` and deployed Dec 9, 2026** (built on branch `zoho-write-preview`; Hemang saw the preview screenshots from the synthetic test build and said to apply it).
No real Zoho record was read or changed in building or testing it; the first real write is whichever change a teammate first confirms on the live page.
`backend/zoho.js`, routed by `backend/worker.js`: `GET /changes?since=` (anyone signed in: the done changes of the last 14 days, `can_change` and the option lists), `POST /changes` `{kind, id, value, expect, key}` and `POST /changes/undo` `{id}`.
Kinds, each one field on one record: `contact_priority` (Priority 1, 3, 5, 9, 11, 99), `contact_li` (Requested, Connected, Email Required, or cleared), `contact_assigned` (`CHANGE_ASSIGNED`: Mack, Shruti, Hemang, the only names in use in Zoho on Dec 9; or cleared), `contact_roles` (Relationship Type, the nine role values), `task_done` (Status Completed), `task_due` (Due Date, a real day within a year back and two ahead), `meeting_done` (Meeting Status Completed, past meetings only), and `deal_create` (Deal Name, Stage Identify, Deal Type, Branding, Account, optional Contact, Next Step and Description; Deal Type is a multi-select in this org and Pipeline is not enabled).

**Zoho's API stores any text it is sent in a picklist, so the value lists in `FIELDS` are the guard**: they were read from the values in use on Dec 9, 2026 and must be extended there (or `CHANGE_ASSIGNED`) when Zoho gains an option.
Rules: only a named login in `CHANGE_ALLOW` (Mack, Shruti, Hemang, Himanshu) may change, never the shared Team login or the deploy check; the record is reread from Zoho right before writing, and when `expect` (what the page showed) no longer matches, nothing is written and the current value comes back (409 `moved`); a row goes into D1 `changes` as `pending` before the call to Zoho and is closed `done` or `failed` after it (record ids and values only, never names); `key` makes a repeated request change Zoho once; a deal with the same name on the same Account within a day is refused; `CHANGE_PER_DAY` = 300 a person; undo writes the old value back once and refuses when Zoho has moved on, and a created deal cannot be undone because nothing here deletes.
The connection is the secrets `ZOHO_WRITE_CLIENT_ID`, `ZOHO_WRITE_CLIENT_SECRET` and `ZOHO_WRITE_REFRESH_TOKEN` (Hemang added them Dec 9, 2026; scopes contacts, tasks and events READ and UPDATE, deals READ, CREATE and UPDATE; no delete), passed to the Worker by `backend/derive.mjs`; the access token is kept in D1 `kv` for its hour so a fresh Worker does not ask Zoho for a new one each time.

**The dashboard's own Zoho client (`fetch_zoho.py`) stays read-only.**
With the optional secret `REFRESH_GH_TOKEN` (a GitHub token allowed to start workflows on this repo) a change asks GitHub to run `refresh.yml`, at most once every `REFRESH_MIN_GAP` = 5 minutes, a later change inside the gap being picked up by the next `GET /changes`; without it the site catches up on the hourly build.
`.github/workflows/cf-check.yml` reports whether `DASH_USERS` parses and whether the Zoho write token refreshes, with its scopes, and prints no value.
A multi-select is written whole, so for `contact_roles` a value Zoho holds that is outside the list (Vendor, say) is kept as it is and only the listed values change.
Tests: `tests/zoho-changes.test.mjs` (13, a fake Zoho and a fake GitHub; 212 pass).

## Changes to Zoho: the page side

**Changes to Zoho: the page side** (`artifact/zoho-change.js`, `zoho-change.css`; Hemang, Dec 9, 2026: both places).

**Public passcode-locked site only**; copied into `site/` by the workflow (gitignored there), script loaded last after `ask.js`, stylesheet linked beside `ask.css`; a self-contained add-on that watches the page, so undo is dropping the two files.
It asks `GET /changes` once the page is unlocked (again every 3 minutes and after each change) and mounts nothing unless the backend says this login may change Zoho, so the shared login, the accountant's login and a backend without the Zoho secrets show no controls.

**In the contact brief**: a Change in Zoho fold under Ask Claude (closed, its summary showing Priority, LI Connect and Assigned as Zoho holds them): what the queue and the calendars suggest for the person, Priority, LI Connect, Assigned, Relationship Type (checkboxes for the nine roles; a value outside the list is named and left alone), their open tasks (Mark Completed, a new due date), their past Zoho meetings not marked Completed, a Create a deal form (name, Deal Type one to three, Branding, next step, description; the Account is the contact's own and a contact with none gets no form; existing deals on them or their company are listed first), and what was changed from the dashboard in the last 14 days with Undo on the latest change to each field.

**On rows that say what to fix** a button makes that fix: Today's queue clean-up rows (`Close in Zoho` with a task: Close task, or Close or re-date for a stale one; `Update Zoho`: Set Priority 1 or 9, or a Priority picker for a fit check; a row ticked earlier that Zoho still shows open), the Mark Completed in Zoho list and the past-meetings-not-marked list (that row's meeting, matched by its printed time), B2B Deals Created's Not Created rows (Create deal in Zoho, Referral Partner preselected; not offered where a deal on the company only needs linking), Quality Assurance's `c-dnc`, `c-noprio`, `c-noowner`, `c-li-conn`, `c-li-pend`, `c-fn-norole` and `c-fn-prio` lists, and Founder Network Today's fix rows, Set their role and Create deal (`fn-today.js` marks those with `data-zfix` and `data-zdeal`; with direct changes on, the copy-and-bookmark Create deal button and its help are hidden).
The lists are recognized by their column headers and the queue item by contact, type and wording, so `b2b-today.js` and `qa.js` are untouched and the private Claude Dashboard changes in nothing.
A single fix goes straight to its confirmation; a choice opens a small dialog for that person with the fix first, what else is suggested, and More changes.

**Every change is confirmed**: a dialog shows the record, the field, the old value struck through and the new one, and nothing is sent before its button is pressed; undo is confirmed the same way.
The page sends `expect` (what it showed) and a fresh `key`; when Zoho has moved on, the dialog says so, shows what Zoho holds now and asks again (the key is kept only after no answer at all, so a retry is never applied twice).

**Laid over the build** (`known`): a change newer than the build's `generated_at` less 15 minutes is shown as current in the controls, the row that carried the fix reads done with who did it and Undo, and every row for that person (beside the `rowlinks.js` icons) gets a green Now … mark, for every signed-in login, until the next build carries it.
COQL's `-None-` for an empty picklist is read as empty, as the record API answers.
Tests: `/tmp/zc` (outside the repo): the real `site/index.html` and every artifact file on a synthetic locked build, the real Worker code and a fake Zoho; 73 Playwright assertions, signing in with a personal password, covering each place above, cancel, undo, a value moved in Zoho, Zoho not answering, a duplicate deal, and a look-only login.

## Add to B2B

**Add to B2B** (Hemang, Dec 16 and Dec 17, 2026: a button that moves a Founder Network person into the B2B campaign; his rules: it adds the B2B tag in Zoho beside Founder Network and never switches, leaves the CRM owner and Priority as they are, and never removes a tag already there; built on branch `fn-to-b2b-preview`).
Backend kind `contact_b2b` in `backend/zoho.js`: value `true` only; the record is reread (`Tag`, `Relationship_Type`) and refused (409) unless it holds Founder Network in Relationship Type or the `Founder_Network` tag; written with Zoho's own tag call, `POST /Contacts/{id}/actions/add_tags` with the one tag `B2B_TAG` (`May 2026 - 100 B2B`, env `B2B_TAG` overrides), which leaves every other tag alone; never a PUT of the Tag field.
Logged like every change (field `Tag`, old and new as true or false); Undo calls `remove_tags` for that one tag, and only while Zoho still holds it.
`zohoRow` now also reads an error Zoho returns at the top level (a scope refusal), so the message names it.
`changeOptions` carries `b2b_tag`.
Zoho's documentation puts adding tags under the module scope the write token already holds (contacts UPDATE), not the tags settings scope, which only creates tags; not yet confirmed by a real call.
Page (`artifact/zoho-change.js`): `person()` gains `fn` (Relationship Type, else the Founder_Network tag) and `b2b` (the B2B tag, or a change since the build); an Add to B2B button, confirmed like every change, in the contact brief's Change in Zoho panel (row B2B campaign: Founder Network only / Already in B2B / Added to B2B with Undo) and in the Roles cell of Founder Network Today's people list (the overview's drop-down, `#ft-list`); look-only logins get none; a person added shows Now In B2B beside their name until the next build.
After the build, the person leaves Founder Network Today's default scope (Founder Network only) and shows under Also in B2B and on B2B Today.
Tests: 2 in `tests/zoho-changes.test.mjs` (512 pass); outside the repo, `/tmp/zc/t-fnb2b.cjs` (12) and `t-fnb2b2.cjs` (2) on the locked synthetic build with the real Worker code and a fake Zoho that answers the tag calls, with `t.cjs` (75), `t-tw.cjs` (11), `t-p99.cjs` (26) and `t-ms.cjs` (40) rerun unchanged.

**Merged to `main` on Dec 18, 2026 at 00:25 UTC (`ec98142`; Hemang: "Yes")**; the backend deploy, the site build and the leak guard passed.
Checked live the same hour from the contact brief, signed in as Himanshu, on one quiet Founder Network contact (no contact since 2021): the write token accepted `add_tags` with no new scope, and Zoho then held the Founder_Network and B2B tags with Priority, Assigned and Relationship Type unchanged; Undo removed the B2B tag alone and Zoho read as before.
