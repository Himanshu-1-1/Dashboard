# Logins, roles and the activity log

Files: `backend/logins.js`, `backend/scope.js`, `backend/activity.js`, `backend/prefs.js`, `artifact/users.js`, `artifact/users.css`, `artifact/activity.js`, `artifact/activity.css`, `scripts/lock_kdf.mjs`, `scripts/data_parts.mjs`, `jobs/cf-check.yml`

Tests: `tests/logins.test.mjs`, `tests/roles.test.mjs`, `tests/activity.test.mjs`, `tests/prefs.test.mjs`, `tests/lock-site.test.mjs`

**How it stands** (Dec 28, 2026)

- People are added, changed and removed on the Logins screen, never in the database by hand. A password never leaves the browser it is typed in.
- The shared passcode was retired on Dec 24, 2026. `DASH_PASSCODE` and `DASH_USERS` are no longer how anyone signs in.
- What may be seen is decided in `backend/scope.js`: a login gets all the data, or only the parts its roles and tabs need, each with its own key. Hiding a tab from a login that holds all the data is a convenience, not a lock.
- What a login may do is ticked on the Logins screen: Changes Zoho, Marks things done, Legal review, Activity log, Manages logins, Can change which tabs they see. Whoever changes Zoho may mark things done without a tick of its own.
- Hemang, Mack and Himanshu (`LOGIN_OWNERS` in `backend/wrangler.toml`) may change any login. Anyone else who manages logins changes only other people's, and gives nothing they do not have.
- Removing someone, signing them out everywhere, giving them a new password or taking data away from them moves the data key on, so the next build is locked with a new one.
- A signed-in device asks whether its session still stands while the page's code is still arriving. The answer counts only when it is for the key epoch the data was locked with; anything else is asked again the ordinary way.
- When that answer has not come after five seconds, a device that holds the key of this build opens with it, as it does when the backend cannot be reached, and asks again at once. A session that has ended goes back to the sign-in when the second answer comes.

**Also changed by**

- [Round 2: each person's own tasks, the finance mail, finished projects and the legal history](my-day-and-tasks.md#round-2-each-persons-own-tasks-the-finance-mail-finished-projects-and-the-legal-history)
- [Demo logins on the dashboard itself](demo.md#demo-logins-on-the-dashboard-itself)
- [Box Byte's own login: Akash adds and keeps Box Byte's leads](box-byte.md#box-bytes-own-login-akash-adds-and-keeps-box-bytes-leads)
- [Payroll and TimeStation](accounting.md#payroll-and-timestation)
- [Dec 24, 2026: the shared passcode retired, and the repository private for 38 minutes](build-and-lock.md#dec-24-2026-the-shared-passcode-retired-and-the-repository-private-for-38-minutes)
- [The menu: five sections, and under them only the open one's tabs](page-shell.md#the-menu-five-sections-and-under-them-only-the-open-ones-tabs)
- [A free demo on the visitor's own process](free-demo.md#a-free-demo-on-the-visitors-own-process): its visitors are no logins of the dashboard, and the only people who get a password by email
- [The code in a private repository, the jobs in a public one](build-and-lock.md#the-code-in-a-private-repository-the-jobs-in-a-public-one): a new address, where everyone signs in once more

Oldest first below; where two entries disagree, the newer one stands.

## Per-person logins

**Per-person logins** (Hemang, Dec 9, 2026: different passwords for different people, and the dashboard opens aligned to whoever signed in; no new filters, the existing ones pre-set).

**How sign-in works was replaced on Dec 11, 2026 by Logins (below): the per-person entries in `data.lock.json`, `cc-unlock-v1`, the HMAC `auth` and Lock this device are gone; the owner filters opening on the signed-in person (`CC_OWNER_DEFAULT`) still hold as written here.**
Optional secret `DASH_USERS`, a JSON object of name → that person's own password (16+ characters each, all different, none equal to `DASH_PASSCODE`; a malformed or weak value fails the lock step and nothing is published).
`lock_site.mjs` keeps the data key as PBKDF2(`DASH_PASSCODE`), so nothing else about the lock changes, and adds `user_salt` and `users` to `data.lock.json`: one entry per person, AES-256-GCM under PBKDF2-SHA256(their password, the fixed `USER_SALT`, 600,000 iterations) of `{name, key, auth}`, shuffled, with no name in plaintext.
`auth` is HMAC-SHA256(name) under a key derived from `DASH_PASSCODE` (`cc-ask-auth-v1`), kept for the backend to check who is asking; nobody can make another person's.
The gate (`openUser`, `signIn` in `site/index.html`) says Your password when `users` exists, tries the personal entries first and the master passcode second, and sets `window.CC_USER` `{name, auth}` and `window.CC_ME` (first name); the Lock button reads “<name> · Lock this device”.
A remembered device keeps the key and the name (`cc-unlock-v1` gains `user`), never the password; a device remembered with no name is asked once more, and the master passcode opens the data with nobody signed in and is never remembered as a person.

**Owner filters open on the signed-in person** through `window.CC_OWNER_DEFAULT(names)` (the entry whose first word is their first name, else null): once per visit in `ownerTabs` in `b2b-today.js` (Priority 3 panel, Who to talk to next, B2B Deals Created; `box.dataset.me`), in `follow.js` (over the remembered `cc-follow-owner-v1`) and in `p1move.js`; they can change it, and the next visit goes back to them (Hemang).
Someone who owns nobody in a list opens on Everyone there.
The private Claude Dashboard has no `CC_OWNER_DEFAULT`, so nothing changes on it.

**Everyone still opens the same data**: a login says who is here, it does not limit what they see.
To remove one person, drop them from `DASH_USERS` and change `DASH_PASSCODE` (their device holds the old data key), then rerun the workflow.
Retiring the shared passcode is the same step: set `DASH_PASSCODE` to a new random value nobody is given.
Tests: `tests/lock-users.test.mjs` (3; 187 pass) and Playwright on a synthetic locked build (`/tmp/lg`, outside the repo: gate 15, owner defaults 15).

## Activity log

**Activity log** (Hemang, Dec 9, 2026: he, Mack and Himanshu see who used the dashboard, when, what they looked at section by section and for how long, and what they changed; his answers: everyone is tracked, the three viewers included; nothing on the dashboard says so; sections with minutes plus the contact briefs and lists opened, never search text or Ask Claude questions; device, browser, country and city, never the IP address; kept 90 days).

**Merged to `main` and deployed Dec 9, 2026** (built on branch `activity-preview`; Hemang saw the preview screenshots from the synthetic test build and said to go ahead), so the log starts on that day.

*Backend* (`backend/activity.js`, routed by `backend/worker.js`; D1 tables `act_visits`, `act_views`, `act_opens` in `schema.sql`): `POST /activity` `{visit, views: [{tab, section, secs}], opens: [{kind: brief|list, tab, section, ref, label, at}]}` from any signed-in login (the shared passcode is one login, Team, shown as Shared passcode); the Worker sets the Central-time day, names the device and browser from the user agent (`deviceOf`) and the place from Cloudflare's own lookup (`request.cf` country, region, city), and stores neither the user agent nor the IP address.
Checked on the way in: tab ids by pattern, section 80 and label 120 characters with email addresses and phone numbers removed, 1,800 seconds a row and 3,600 a post, a brief needs a Zoho contact id and a list a heading, 3,000 opens a person a day, and nobody writes into another person's visit (409).
`GET /activity?from=&to=` (Central-time days, 7 by default) answers only `ACTIVITY_VIEWERS` (Hemang, Mack, Himanshu in `wrangler.toml`) and says Not found to everyone else: visits, seconds per visit, day, tab and section, opens, the `changes` rows (not pending), `draft_log` as who, when and how (never the text or the request to Claude), and Ask Claude counts per person, day and kind.
`/me` gains `can_activity`.
Rows older than `ACTIVITY_KEEP_DAYS` = 90 are deleted once a day, on the first new visit; the `changes` log of Zoho writes is not purged.

*Page* (`artifact/activity.js`, `activity.css`; public site only, copied into `site/` by the workflow, gitignored there, script loaded last after `zoho-change.js`, stylesheet beside `zoho-change.css`; a self-contained add-on, undo is dropping the two files).

**The tally**, for every login: every 5 seconds while the page is the visible browser tab, unlocked, and the person moved, typed, scrolled or clicked in the last minute, 5 seconds go to the open tab and its section: the outermost `.cc-card` / `section` / `article` under the pointer, else the one filling most of the window, named by its first heading with a trailing count in brackets cut; an open dialog is Contact brief, Ask Claude, Change in Zoho, Person profile or Activity log, and the partner view is Referrals, Partner view.
A brief is noted when `dialog.cc-fd-dlg` shows a new contact (from its Zoho link), with where it was opened from (Search when the last key or click was in the search bar).
A list is noted when a click reveals one: a block whose `hidden` was removed (named by its own heading, else by the control that opened it), a titled panel with its own Close button swapped in, a `details` opened, or a control that reports `aria-expanded`; a chip that only filters a card reveals nothing and is not counted; nothing inside the search, Ask Claude or the Zoho change dialogs is read.
The tally is posted on the first tick, then once a minute, and when the tab is hidden or closed (`keepalive`); a new visit id starts after 30 quiet minutes.
Nothing is drawn for anyone but a viewer.

**The log**, mounted only when the backend's answer says `viewer`: an Activity button beside Ask Claude (`#cc-act-open`, also `#activity`) opens a dialog: day chips (Today, Yesterday, 7, 30, 90 days), Central or India time, one card a login that filters the rest (last active, visits, active time, briefs, changes, asks), Where the time went (tab, then its sections, longest first, with who), Day by day, Visits (start, last active, active time, device and browser, place; Sections opens that visit's sections and opens), Briefs and lists opened, What was changed (Zoho changes with old and new value and whether undone, message edits, Ask Claude counts), and How this is counted.
Names come from the page's own `qa_contact_rows`, so the backend still holds ids only.
Minutes are an estimate, list detection is best effort, and a remembered device opens with no sign-in, so a visit means the page was opened.
Tests: `tests/activity.test.mjs` (6; 218 pass) and `/tmp/zc/t-act.cjs` (outside the repo, 32 Playwright assertions on the real page and Worker code: the tally, lists, a brief through search with the typed text never sent, idle time on a controlled clock, a non-viewer and the look-only login seeing nothing, and the log for a viewer).

## Logins

**Logins** (Hemang, Dec 11, 2026: "Since we have a proper backend now can we not just have a screen for user management"; his answers: Hemang, Mack and Himanshu manage logins; a password a manager sets is set for good, with no change forced at first sign-in; a person's tabs can be hidden; a person can be removed from the dashboard; the shared passcode is retired once everyone has their own login; built on branch `users-preview`).
Who may open the dashboard moved from the build into the backend.

**Supersedes**: the `DASH_USERS` entries locked into `data.lock.json` (Dec 9), the shared-passcode HMAC (`CC_TEAM_AUTH`, `ASK_TEAM_AUTH`, `ASK_AUTH_KEY`, `ASK_ALLOW_TEAM`) and the name lists `CHANGE_ALLOW`, `LEGAL_ALLOW` and `ACTIVITY_VIEWERS`: what a person may do is now kept with their login.

**Keys** (`scripts/lock_kdf.mjs`, the one copy; `backend/logins.js` works out the same with WebCrypto and a test checks they agree): a root from `MAIL_KEY` (HMAC-SHA256 over its PKCS#8 DER, label `cc-data-root-v1`; nobody on the team holds that key, so knowing a password or the passcode never gives the data key), the data key for an epoch (`cc-data-key-v1|<epoch>`), a pepper, the deploy check's value, and the sign-in verifier PBKDF2-SHA256(password, `campaign-command-center|signin|v1`, 600,000), worked out in the browser so **a password never leaves it**; the backend keeps HMAC(pepper, verifier).
The Worker holds `DATA_ROOT`, and `TEAM_VHASH` (from `DASH_PASSCODE`) while the shared passcode is open (`backend/derive.mjs secrets`).

**Backend** (`backend/logins.js`; D1 tables `users`, `sessions`, `login_state`, `login_log`): `POST /auth/signin {v, epoch, remember}` gives a session token (kept signed in unless the box is unticked, then 12 hours), the person's permissions and tabs, and the key for the epoch the page's lock names, never one still to come (409); `POST /auth/session {epoch}` checks a session on every load (401 with code `removed`, `retired` or `signed_out`); `POST /auth/signout`; `GET /logins` and `POST /logins/<add|update|password|signout|remove|retire-team>` for a login with `manage` only (403 otherwise, the shared login and the deploy check included).
Permissions `zoho` (Changes Zoho), `legal` (Legal review), `activity` (Activity log), `manage` (Manages logins); none is Looks only.
Tabs are a list or null (every tab).
Refused: removing yourself, taking away your own `manage`, removing or demoting the last manager, a name in use or reserved (Team, Deploy check), a password someone has or the shared passcode's; 30 wrong passwords in 15 minutes, counted for everyone together with no address kept, makes sign-in wait.
A session's token is stored only as its SHA-256; closed sessions are dropped after 90 days.
Every change goes into `login_log` with who and when.

**The epoch** moves on with New password, Sign out everywhere, Remove and retiring the shared passcode: the devices concerned are refused at once, and the next build is locked with a new key nothing they kept can open (a test checks the old key fails AES-GCM on the new build).
With `REFRESH_GH_TOKEN` the backend starts that build itself; it is not set on live, so the next hourly build (:17) does it.
`/health` adds `signin`, `epoch`, `root` (12 hex of SHA-256 of the root) and `team` (whether the shared passcode still opens).

**Lock format 3** (`lock_site.mjs`): header `{v: 3, epoch, root, backend, signin, check, core, built_at}`; a page holding a lock that isn't format 3 says to reload and takes no password.

**Page** (data layer of `site/index.html`): the gate reads Password, Keep me signed in on this device, Sign in; the session lives in `localStorage` (kept) or `sessionStorage` under `cc-session-v1` (the old `cc-unlock-v1` is removed on sight); every load asks `/auth/session`; when the backend doesn't answer, a kept key opens the build only when its epoch is the lock's; a check runs every 5 minutes while the page is visible, on return after a minute away, and as soon as the activity tally is refused (`activity.js`), so a removed person's open page is back at the sign-in within minutes, saying why.
The header button reads `<name> · Sign out` (Team passcode for the shared login) and signs out the session and deletes the kept data.
Globals: `CC_USER {name, auth: the session token}` (what every add-on sends as `x-cc-user`, `x-cc-auth`), `CC_ME` (null for Team), `CC_PERMS`, `CC_TABS`, `CC_TAB_OK(id)`, `CC_TAB_FIRST()`, `CC_VERIFIER(pw)`, `CC_SIGNIN {user, recheck}`; events `cc-signin` and `cc-perms`.
`CC_ASK_URL` defaults to the lock's backend.

**Hidden tabs** hide the tab buttons; `show()` sends a hidden tab to the person's first, the arrow keys skip hidden tabs, My day's opening-tab choice lists only visible ones, and the partner view needs Referrals; Legal review follows its own permission (`CC_TAB_OK('legal')` is always true).

**Hiding a tab is a convenience, not a lock: every signed-in device opens the same data.**
(Since Dec 11, 2026 a login whose roles and tabs need only part of the data gets only that part: see Roles.)

**The Logins screen** (`artifact/users.js`, `users.css`; public site only, after `activity.js`; copied by the workflow, gitignored in `site/`): a Logins button beside Activity for a login with `manage` (also `#logins`).
People who can sign in (who added them and when, who set the password, what they can do as pills, tabs, devices with browser and last seen, last opened, You on your own row, and who hasn't signed in with their own password yet), with Change, New password, Sign out everywhere (Sign out my other devices on your own row) and Remove, each asked first where it signs anyone out; Add a person (name, the four permissions, Every tab or Only these tabs, a password made at random, 16 letters and digits from 31 that can't be misread, shown as `xxxx-xxxx-xxxx-xxxx`, or one typed, 16 characters at least); **a password is shown once to hand over, kept nowhere, and only its verifier is sent**; The shared team passcode (open: devices on it, who is still to sign in, Retire, asked first and for good; retired: when and by whom); Removed from the dashboard; Changes to logins (latest 60); How logins work.
Dates in CT, IST on hover.
No LinkedIn or Zoho icons in it.

**Carry-over** (`backend.yml`, step Carry the logins over (once); `derive.mjs seed-sql`): when the backend holds no login, the people in `DASH_USERS` are imported as Carried over: Hemang, Mack and Himanshu with all four permissions, Shruti with Changes Zoho and Legal review, anyone else Looks only, every tab for all.
After launch everyone signs in once per device with the password they already had; the shared passcode keeps working (as Team, looks only) until a manager retires it.
`DASH_USERS` is read by that one step only.
The old Worker secrets `ASK_AUTH_KEY` and `ASK_TEAM_AUTH` stay on Cloudflare, unused.

**Deploy order**: a push to `main` runs both workflows; the site build waits for the backend to come up with the new key root, so the first build after a backend change can take ten minutes longer, and a build where the backend can't be reached publishes nothing (the site keeps the last one).
For the few minutes between the backend deploy and the site deploy, add-ons on a page opened before the change are refused, and a page cached before the change may need one reload.
Tests: `tests/logins.test.mjs` (13), `tests/lock-site.test.mjs` (6, renamed from `lock-users`), the backend suites moved to `tests/helpers/logins.mjs` (327 pass in all); outside the repo, `/tmp/zc/t-users.cjs` (65 Playwright assertions on the locked synthetic build with the real Worker code: who sees the screen, adding a person with two tabs and Legal review, nothing but the verifier sent, the password kept nowhere, a name or password in use refused, the restricted person's tabs, the guards, Change caught up at the next check, New password, the next build locked for the new epoch, opening offline only for the key's own build, Remove with the page going back to the sign-in, the removed person's kept key failing on the new build, Sign out everywhere, retiring the passcode, the record, and a look-only login refused); the harnesses moved to the new sign-in (`/tmp/zc/server.mjs` seeds the backend with `DATA_ROOT` from the synthetic key, `rebuild.sh lock` needs it running), and every earlier suite reran: 73, 32, 11, 9, 42, 29, 40 (lock format, two added), 25, 4, 51, 16, 53; `t-ms`, `t-md` and `t-se2` give exactly what `main` gives at the same hour.

**Merged to `main` on Dec 11, 2026 at 12:49 UTC (`988e51b`; Hemang: "Push it").**
The backend deploy passed in 42 seconds, with every check: a signed-in test ask, a real question answered with text, a wrong login and an unknown password refused, marks and settings answering, Legal review and the logins list refusing the deploy check.
Its first `/health` was read before the new secrets had reached the Worker (signin false, no root), and a minute later it read signin true, epoch 1, root `a18a543c1a79`, team true (the shared passcode still opens).
The site build locked format 3 for epoch 1 with the same root and deployed (21.7 MB of JSON, 3.2 MB sent).
The live page in Chrome showed the sign-in (Password, Keep me signed in ticked, Sign in) with no page error, and the old remembered key `cc-unlock-v1` was gone from that browser.
The carry-over step prints no count, and nobody had signed in with their own password when this was written, so the first person's sign-in is the first real test that the carried-over logins work.

## Roles, and each login's own part of the data

**Roles, and each login's own part of the data** (Hemang, Dec 11, 2026, from a screenshot of the Logins form with Devjet given My day, Pipeline and Deals: "devjet shouldn't see the tabs hidden and their data as well the data shouldn't be sent to his browser as well"; his answers the same day: roles on the Logins screen, Sales, Accounting and Legal, everyone starting as Sales; Devjet Accounting with My day and Accounting; the legal team is Vansh and Divya; a Marketing role for Bilal comes later; built on branch `roles-preview`).

**Supersedes, for a login limited by role,** the Logins entry's "hiding a tab is a convenience, not a lock".

**The rule** (`backend/scope.js`, the one copy; `ROLES`, `PARTS`, `TAB_PARTS`, `ROLE_PARTS`, `scopeOf`): a login gets all the data when it holds Sales, sees every tab, or sees any tab other than My day, Accounting, Deals, Pipeline and Legal review, because the sales tabs read nearly everything; otherwise it gets only the parts its roles and tabs need (Accounting role and tab: `accounting`; Legal role: `legal`; Deals and Pipeline tabs: `deals`).
Roles live in D1 `user_roles` (`user_id`, JSON list, `at`, `by`); a login with no row is Sales.

**The parts** (`scripts/data_parts.mjs`, `buildPart`, `PART_DATASETS`): `accounting` = client deals at Closed, Work completed or Amount settled (either spelling; our own companies left out) with their stage history, and the signed Zoho Sign documents linked to them or, unlinked and not an NDA or referral agreement, on their account or contact; `legal` = every Zoho Sign document, and client deals at Proposals or signed; `deals` = every deal, the referral links, every client deal (`rb_deals`) and its stage history.
No email address, phone number, meeting, note, message or contact record is in any part; deal and document lookups carry the names of the people on them (a deal's contact and referrer, a document's signer).

**The lock** (`lock_site.mjs`): the whole bundle is still locked with the data key, and each part also goes out as `p-<part>.<hash>.bin` (gzip JSON in the page's `__DASH_DATA__` shape) under its own key, `HMAC(data key, 'cc-part-key-v1|' + part)` (`partKeyFor` in `lock_kdf.mjs`), listed in the header as `parts: {name: {file, iv, bytes, check, ds, enc}}`.

**The backend hands a full login `key` and a limited login `keys: {part: key}`, never the data key**, so nothing else can be opened on that device, and part keys follow the epoch.

**Narrowing** someone (fewer parts, or from all the data to part of it) moves the epoch on like New password (`narrowed`; the update answers `rotated` and the log says less data than before); widening does not.

**Page** (data layer of `site/index.html`): `openScoped` checks and opens each part, merges their datasets and keeps only those part files in Cache Storage; `window.CC_SCOPE {full, parts}`, `CC_HAS(id)`, `CC_ROLES`, body class `cc-limited`; `dash.data` answers `{status: 'error', message: 'Not part of your data', scope: true}` for a dataset outside the parts, so a card says so instead of drawing zero (calcs pass `scope` on); `DS_DEFAULTS` seeds only datasets in scope; `CC_LAZY` gives nothing (no feed); the session check compares the scope (`scopeSig`) and, when it changed, drops the kept key and files and reloads; `redrawAll` draws each tab in its own try/catch.
A limited login gets no contact search and no Zoho change, marks, team message edits or activity log: the backend refuses it `/changes`, `/changes/undo`, `/marks`, `/marks/clear` and `/drafts` (403), and `zoho-change.js`, `marks.js` and `ask.js` no longer ask (its own visits are still counted).

**Changes Zoho and the Activity log need all the data**, and **saving an edited message for everyone now needs Changes Zoho** (POST and DELETE `/drafts`, and Ask Claude's own save; `canSave` in `ask.js`): a look-only login can still ask Claude to revise a message, but the edit is not saved for the team.
`/me` adds `roles`, `scope`, `can_acct`, `can_tick` and `can_save_drafts`.

**The Accounting tab** (`acct`, after Deals; section `#acct`, slot `#acct-month`): the month-end checklist, then the Accounting card, moved from Deals and retitled Signed client deals to bill and settle (`accounting.js` mounts there when the tab exists; `#accounting` still opens it; Deals keeps one line with a button to the tab, hidden for a login that can't see it).

**Month-end** (`artifact/roleday.js`, `roleday.css`, copied into `site/` by the workflow and gitignored there, script before `myday.js`; pure rules `monthEnd`, `monthLine`, `acctDay`, `legalDay`, tests `tests/roleday.test.mjs`): payroll and client invoices are due on the 1st of every month, counted in Central-time days, from the first tracked due date, Jan 1, 2027 (`TRACK_FROM`): each row counts down, turns amber `LEAD_DAYS` = 5 days before, reads Today on the 1st and late in red until ticked, and an earlier month is never shown; a tick ahead of time reads Done.
Ticks (`backend/acct.js`; D1 `acct_ticks`, `acct_tick_log`; `GET /acct/ticks`, `POST /acct/ticks {period, item, done}`): read by any login holding the accounting data, set by the Accounting role or a manager, never the shared login or the deploy check; months from 2026-12 through two ahead; every tick and untick logged with who.
Nothing touches Zoho.

**My day by role** (`roleday.js` `drawMyDay`, called first by `myday.js`): **Accounting** shows the countdown, Invoice every month (SaaS, time and material), Bill on the contract's schedule (fixed fee, placement), Signed with no billing way set, Collect and settle (Work completed) and For the team to fix in Zoho, each opening its deals with the contract link where Zoho holds one; **Legal** shows Out for signature (soonest deadline first, a passed deadline in red), Expired or declined and never sent again, Signed deals with no contract on record (naming a signed document on the customer to link), Proposals out, and a link to Legal review.
Without Sales, the opening line is the role summary, each section starts on its list and the sales cards are not drawn; with Sales the role sections come first, with their own summaries, then the sales day.

**The Logins screen** (`users.js`): Role checkboxes (at least one) on Add and Change, a live Data they get line, a Role and data column, and a note naming any tick that has no effect with part of the data.
`backend.yml` runs `tests/roles.test.mjs` and checks that `/acct/ticks` refuses the deploy check.
Not built yet (committed to later rounds): the Marketing role with Jira and WhatsApp tasks, finance mail in the feed, the daily scan for accounting and legal items and for projects that look finished, Legal review history, versions and automatic review, and Zoho Books, TimeStation, Zoho Sign and the accounting sheet.
A login that sees every tab still gets all the data whatever else is set.
Tests: `tests/roles.test.mjs` (6) and `tests/roleday.test.mjs` (7), two suites updated (341 pass); outside the repo, `/tmp/zc/t-roles.cjs` (83 Playwright assertions on the locked synthetic build with the real Worker code, after `/__reset?roles=1` and `SE=1 MD=1 RL=1 bash rebuild.sh lock`: each limited login downloads only its part files and sees only its tabs and its role's My day, the checklist ticks and unticks, refused routes are never asked, a manager's view, the Logins screen, widening and narrowing reaching an open page, the next build opening with the new key), and every earlier suite reran: 73, 32, 11, 44, 40, 9, 42, 29, 65 (the new tab counted), 25, 4, 51, 16, 53, 40; `t-md` gives main's own 48 of 49 at the same hour; every tab reads the same as main except Deals, where the card is replaced by the line pointing to the new tab.

**Merged to `main` on Dec 11, 2026 at 16:47 UTC (`f88b448`; Hemang: "Sure").**
The site build locked format 3 for epoch 1 with all three part files (`p-accounting`, `p-legal`, `p-deals`).
The backend deploy's own check failed once at the new `/acct/ticks` route with 404: it ran seconds after `wrangler deploy` and reached an edge still on the previous version.
Fixed the same hour (`0cd2b53`, `9b256ad`): `/health` now reports `build`, the commit, which goes in with the secrets (they are set last, so the version left live always carries it; `derive.mjs secrets` reads `GITHUB_SHA`), and the check waits until `build` names this run's commit before testing any route; a run by hand then passed every check, the checklist refusing the deploy check with 403.
The live page in Chrome, signed in as Himanshu, read-only: the Accounting tab shows the countdown to Jan 1, 2027 and the moved card, Deals shows the line pointing to it, no page error; `GET /logins` lists every login as Sales, so until a manager changes Devjet on the Logins screen his login still gets all the data when he signs in.

## Whose login settings are whose

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**Whose login settings are whose.** `LOGIN_OWNERS` in `backend/wrangler.toml` (Hemang, Mack, Himanshu; never set from the page) may change any login, their own included.
Anyone else who manages logins changes other people's only: never their own, never one of the three's, never a login that can do or see more than theirs, and cannot give what their own login lacks (`heldBack`, `mayGive`, `beyond` in `backend/logins.js`; the Logins screen shows the same reason on the row).
They may still sign out their own other devices.
New tick **Can change which tabs they see** (`views`; the three have it without the tick): a Choose tabs button puts tabs away and brings them back (`backend/prefs.js` `hidden_tabs`, mirrored in `cc-hidden-tabs-v1`); it never adds a tab, and a tab put away still opens from a link.

## The session is checked while the page loads

**The session is checked while the page loads** (Hemang, Dec 26, 2026; part of [One script, one stylesheet, everything asked for at once, and only the data that changed](build-and-lock.md#one-script-one-stylesheet-everything-asked-for-at-once-and-only-the-data-that-changed)).
- The saved session (`cc-session-v1`) also keeps the backend's address and the epoch it last answered for, so the check can be sent before the lock header is read. It holds nothing else that it did not hold before.
- `sessionFor` takes an early answer only when its epoch is the lock's. After a password change, a removal or Sign out everywhere the epoch has moved, the early answer is dropped, and the device is asked to sign in as before.
- Nothing is opened, drawn or kept on the word of an early request alone: the data key still comes only from the backend's yes.
- `checkSession` (`backend/logins.js`) and the marks (`backend/marks.js`) put their questions to the database together instead of one after another. A check took about 540 ms from India, 120 of them the way there and back; about 330 is expected once it is deployed.
Tests: `tests/logins.test.mjs`, and the loading suite outside the repository (an early yes for another epoch, a session that has ended).
Undo: take the call of `askEarly` out of `site/index.html`; the backend answers old and new pages alike.

## The right to mark things done

**The right to mark things done** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)), to the question whether the teammate who works the messages may mark them and the wishes as sent without being able to change Zoho.

*The rule*: a new tick on the Logins screen, **Marks things done** (`marks` in `PERMS`, `backend/logins.js`). It lets a login with all the data set and clear the marks that take something off a list, for everyone (`light` in `backend/marks.js`):

- a message as sent, with the words pasted if they like;
- no answer needed, and not needed;
- a wish as sent, and somebody on or off the list for an occasion.

It does not reach a mark that changes a count (whether a meeting took place, a person dismissed from Not in Zoho or No Account), nor anything in Zoho. The backend checks the kind on every request (`mayMark` in `backend/worker.js`); the page asks `CC_MARKS.can(kind)` and shows no button it would refuse.

*To do by hand after the merge*: tick it on Devjet's login.

*Checked*: unit tests for the right, for who may hand it on, and for each kind; the page tests as a login that holds only this right.

**On `main` since Dec 28, 2026, 6:01 PM IST** (Hemang: "Sure"), and on for Devjet's login since 6:05 PM.

**Undo**: untick it on the login. In the code: `marks` in `PERMS` and `light` in `KINDS`.

## A sign-in check that hangs

**A sign-in check that hangs** (found on Dec 28, 2026 while looking at a branch on the live data; told to Hemang with "I can add a retry as a separate change", and he answered "Sure" at 10:34 PM IST; branch `signin-wait`; `sessionSoon` in the data layer of `site/index.html`).

*What was wrong*: one load stood on "Checking your sign-in…" for 43 seconds. The data had arrived in under half a second; the session check and the marks, both sent to the backend, answered together at 43 seconds. The next load had its answer in 0.5. Why that connection hung is not known: it was seen once, and nothing records how long a check takes. The page had a way to open without the backend, but only when the request failed, never when it hung.

*The rule now* (`SESSION_WAIT`, five seconds, ten times a usual check):

- A device that holds the key of this build opens with it after five seconds, exactly as when the backend cannot be reached, and asks once more right away through the check that already runs every five minutes (`recheckOnce`). If the session has ended, the page goes back to the sign-in and says why; if the person's rights changed, it takes the new ones.
- A device that holds no key for this build has nothing to open. It goes on waiting, and the line says that the sign-in service is slow to answer.
- The first request's late answer is not used. The shared marks come by themselves when the backend answers; until then the lists show rows a teammate has already settled, as they do when the backend cannot be reached.

*What it does not open up*: somebody whose access was removed could already open the build their device held by cutting the backend off. The next build is locked with a new key, as before.

*Not changed*: typing a password still waits for its answer.

*Checked*: 18 page checks on a real browser with the request held (a usual check, a hang, a hang with an ended session, no key for this build, no connection, an ended session told in time), and the logins, roles, demo, menu and My day suites as before; and once on the live data, looking only, with the first check held for 25 seconds: open after 5.3 with everybody there and the marks loaded, the second check sent at 6, and nothing changed when the first one answered.

**Undo**: `sessionFor` in place of `sessionSoon` in `gateOrLoad`, and the line with `r.late` out.
