# The build: from Zoho and the sealed branches to the locked site

Files: `scripts/fetch_zoho.py`, `scripts/seal.mjs`, `scripts/seal_key.pub.pem`, `scripts/lock_site.mjs`, `scripts/pack_site.mjs`, `site/index.html`, `jobs/refresh.yml`, `jobs/public-readme.md`, `scripts/job_files.mjs`, `scripts/job_step.mjs`, `scripts/start_jobs.mjs`, `scripts/preview_page.mjs`

Tests: `tests/lock-site.test.mjs`, `tests/seal.test.mjs`, `tests/pack-site.test.mjs`, `tests/job-files.test.mjs` (`tests/quiet.mjs` is how the jobs print a test run)

**How it stands** (Dec 30, 2026)

- The order: `fetch_zoho.py` writes the Zoho data, the workflow fetches every snapshot branch in one request and copies in what they carry, `lock_site.mjs` opens the sealed files, works out the lists made at build time and locks everything, `pack_site.mjs` joins the page's scripts and stylesheets, and Pages publishes it. No readable data file is ever deployed.
- A new sealed source needs its branch name in the `want` list, in the loop and in the leftover check of `refresh.yml`, its dataset in `DS_DEFAULTS` (`site/index.html`), and a line in Data health.
- The page opens with one script and one stylesheet. The single files are published beside them and are what a page falls back on, so both have to work: `fail` in either step means slower, never broken.
- The data is published twice: in one piece, and list by list (`d-*.bin`), so a device downloads only the lists that changed since its last visit.
- The backend has to know the key before the site can be locked, so a site build that follows a backend change can take ten minutes longer.
- The code, these notes and their history are in the private repository `True-Lean-Solutions/dashboard-code`. The public `True-Lean-Solutions/dashboard` holds the job files, the sealed branches and the secrets, runs the jobs and serves the page, because GitHub does both for free only from a public repository. See [The code in a private repository, the jobs in a public one](#the-code-in-a-private-repository-the-jobs-in-a-public-one).
- A push to `main` here deploys: `start-jobs.yml` starts the site build there, and any other job whose files changed.
- What a job does is written in `jobs/`. Its public copy is written by `scripts/job_files.mjs` and never by hand, and a job whose public copy is out of step stops at once.
- Branches are deleted by hand on GitHub; a Claude session cannot.

**Also changed by**

- [Logins](logins-and-roles.md#logins)
- [Roles, and each login's own part of the data](logins-and-roles.md#roles-and-each-logins-own-part-of-the-data)
- [What waits for approval, from the feed itself](chief-of-staff-feed.md#what-waits-for-approval-from-the-feed-itself)
- [Review of the whole app, Dec 16, 2026](rounds.md#review-of-the-whole-app-dec-16-2026)
- [One list of meetings](integration-layer.md#one-list-of-meetings): what the lock step makes it from, and why a build without it publishes nothing

Oldest first below; where two entries disagree, the newer one stands.

## site/index.html

`site/index.html`: the whole page (styles, data layer, charts). d3 v7.9.0 comes from cdnjs; everything else is inline.

## How the data sources are merged

Every data source is merged by `mergeDatasets` in that layer, in order: the defaults (`DS_DEFAULTS`, empty lists for datasets a build may not carry), then `data.js`, then `boxbyte.js`, `courier.js`, `research.js`, `mail.js`, `cal.js`, `ff.js`, `linksync.js`, `p3.js` and last the opened sealed file (`window.__SEALED__`).
A later source wins, so the sealed file overrides a snapshot branch for the same dataset — except that an empty list never replaces rows an earlier source supplied (Hemang, Nov 8, 2026).
That exception is what makes it safe to run two pipelines into one dataset during the Chief of Staff changeover: a feed run that returns no rows leaves the branch file's data standing instead of silently blanking a panel.
`window.__DASH_SOURCES__` records, per dataset, which source won and how many rows it brought, so a build can be checked from the browser console.

## fetch_zoho.py: the pull from Zoho

`scripts/fetch_zoho.py`: pulls the datasets from Zoho CRM via COQL (`/crm/v7/coql`) and writes `site/data.js` (`window.__DASH_DATA__ = {...}`, loads from file:// and Pages alike).
Python standard library only; no dependencies.
`request()` retries on 429 and 5xx, on `URLError`, and — since Nov 23, 2026 — on `TimeoutError`, `ConnectionError` and `http.client.HTTPException`.

**That last clause is why the 12:36 UTC run on Nov 23 failed** (1 of the last 40 runs): a timeout while reading the response body is raised inside the `with urlopen(...)` block as a bare `TimeoutError`, which is **not** a `URLError` subclass, so neither existing clause saw it and one slow Zoho page threw away the whole build — no data refresh until the next dispatch, and the hourly dispatch comes from the Chief of Staff feed, which skips unchanged hours, so the gap can be longer than an hour.
It died paging the dataset after `wi_icp_people`.
Tests: `/tmp/claude-0/-home-claude/459f7a4b-5dfe-5774-aa1e-f823753267e6/scratchpad/retry_test.py`, 3 cases on the real `request()` with a faked `urlopen` (recovers mid-read, gives up after `RETRIES` with the exception named, and retries a connection reset).

## seal.mjs: private data on a public branch

`scripts/seal.mjs` (Node standard library): seals datasets for a public branch with the RSA public key `scripts/seal_key.pub.pem` (4096-bit, committed Oct 24, 2026; RSA-OAEP-256 wrapping a fresh AES-256-GCM key).
Only the `MAIL_KEY` secret (the private key, never in the repo or a chat) opens them.
A sealed file goes on its orphan branch as `<name>.sealed.json`.
In use for `b2b.sealed.json` on `b2b-snapshot` (dataset `b2b_briefs`, the Partner meeting briefs on B2B Today, with `last_ff_id` per partner so the recording link works without the private `b2b_ff`; resealed whenever the briefs are rebuilt) and for `founder.sealed.json` on `founder-snapshot`: `fn_tg_people`, `fn_tg_photos`, `fn_tg_log`, `fn_ff_meetings`, `fn_ff_links`, `fn_outlook`, `fn_reach`, `fn_sources` and `mack_network`, resealed whenever those files are rebuilt (`node scripts/seal.mjs scripts/seal_key.pub.pem founder.sealed.json name=file.json ...`, then force-push the single-commit branch).
A dataset must carry rows unless it is passed as `name?=file.json` (Dec 12, 2026): the hourly ops job's five lists go in that way, because its first run found no finished project and the sealing step refused the empty list, so nothing that run worked out was kept (`tests/seal.test.mjs`, which also checks that the workflow marks every list the scan writes).

## refresh.yml: when the site is rebuilt

`jobs/refresh.yml`: runs the fetch at 12:30 UTC (6:00 PM IST), **every hour at :17** (Hemang, Dec 4, 2026), on push to `main` and on demand, then deploys `site/` with `actions/deploy-pages`.
Until Dec 4 the only hourly trigger was the laptop feed's dispatch, which runs only while the laptop is awake and skips hours whose feed content did not change, so a Zoho edit could wait hours to reach the site (Dec 4: no build between 06:36 and 09:36 UTC); GitHub also starts the daily cron hours late (Dec 3 at 15:14, Dec 1 at 02:56 the next day).

**Missing conversation notes are usually the bot's approval queue, not the fetch**: on Dec 4, 2026 the fetch matched Zoho row for row (Contacts 6,394, B2B-tagged 905, notes 432, B2B events 237, Priority History 1,195) while 87 conversation notes (68 of them about Dec 3) and 65 new Contacts sat `pending` in the bot's `approvals` table, which is why Who we spoke with read 0 for Dec 3.
Pending `zoho_create` approvals carry no expiry.
Check `select action, state, count(*) from approvals group by 1,2` on a copy of `cos.db` before calling a low day a fetch fault.

## Load: only the open tab is drawn, the data is compressed, and a device keeps what it has

**Load: only the open tab is drawn, the data is compressed, and a device keeps what it has** (Hemang, Dec 10, 2026; built on branch `speed-health-preview`).
Measured on the live page that day: `data.lock.json` was 20.7 MB on the wire (27.3 MB of base64 holding 19.3 MB of JSON), `cos_feed.lock.json` another 24.8 MB (97 MB of JSON, 92.9 MB of it the 91,969 items), both fetched `no-store` on every visit, the feed even on B2B Today because Founder Network Today asked for it while hidden; and every data event drew all sixteen tabs.

**Drawing** (data layer in `site/index.html`): `dash.onData(fn, tab)` takes an optional tab id or list; such a listener runs on a data event only while one of its tabs is open, is otherwise marked and runs when its tab is opened (`dash.tabShown(id)`, called by `show`), and `dash.stale(tab)` marks a tab for redraw after a change outside a data event (`cc-marks` in `spoke.js`, `cc-fn-review` in `qa.js`); `dash.activeTab()` says which is open; a listener with no tab runs every time.
`TAB_NEEDS` = `{qa: ['fn']}`: Quality Assurance draws Founder Network too, whose review it reads.
Registered by tab: the main script's `redrawAll` (overview, rp, ref, icp, fn, mc, bb, deals, wi, pipeline), `b2b-today.js`, `follow.js`, `spoke.js`, `p3check.js`, `p3quiet.js`, `p1move.js`, `upcoming.js` (today), `qa.js` (qa), `network.js` (mn), `fn.js` and `fn-today.js` (fn), `campaign90.js` and `accounting.js` (deals); `resources.js`, `partners.js` and `cos.js` already waited for their own tab and are unchanged; search, the row icons, marks, Zoho changes, meeting briefs, the partner view and data health are not tied to a tab.

**A new tab's file must pass its tab id to `dash.onData`, and anything one tab publishes for another needs an entry in `TAB_NEEDS`.**
B2B Today's freshness line and Reload button are drawn by their own listener with no tab.
Found on the way: `load()` stamped the plain "Data from Zoho CRM as of" line after the listeners ran, wiping the freshness line (and its red state for stale data) until some later redraw; it now stamps first.

**Lock format 2** (`scripts/lock_site.mjs`): `data.lock.json` is a small header (`v: 2`, the key derivation, `check` = a few bytes under the data key, `core` = `{file, iv, bytes, enc}`, `built_at`, the per-person entries as before) and the data is `data.<hash>.bin`: the bundle's JSON, gzip, then AES-256-GCM, raw bytes with no base64 (about 3 MB for the live data, measured as 2.96 MB of gzip from 19.3 MB).
Lazy parts are `<name>.<hash>.bin` and `__LAZY__` holds `{file, iv, bytes}` per part.
A part's IV is the first 12 bytes of HMAC-SHA256(data key, name and content), so the same content gives the same bytes and file name on every build and different content a different IV.

**The feed is cut by month** (`SPLIT`, `splitLazy`): a head (everything but `items`) and one file per month of `items` by `at` (`cos_feed-<YYYY-MM>`, by year before 2025, `0000` for undated), listed newest first in `__LAZY__.cos_feed` as `{split, head, parts}`; a list that would not come back in its original order is left in one file.

**Page**: a wrong password fails on `check` before anything large is fetched; each part is kept in Cache Storage (`cc-data-v2`) under its own name and read from there until a build changes it, older copies of the same part deleted; the download shows its progress in the gate, and a remembered device shows a loading card where it used to show a blank page; a failed download is reported as one (`err.say`) and never clears a remembered device; a part that fails to open is fetched once more past every cache; Lock this device also deletes the kept copies; `CC_LAZY` fetches the head and the months six at a time and joins them; the old format (`lock.data`, a lazy file name as a string) still opens.
So a visit to B2B Today downloads about 3 MB once per build and no feed; the first brief or Ask Claude of a visit fetches the feed once, and after a new feed only its head and the newest month.
The core file needs `DecompressionStream` (Chrome 80, Safari 16.4, Firefox 113), which the feed already needed.
For up to ten minutes after the first deploy of this format a browser holding the old page shows No data yet; the Reload button fixes it.
Dataset `build_sources` (written by the lock step into the opened sealed data, in `DS_DEFAULTS`): one row per sealed file with `sealed_at`, its datasets and lazy parts.
Not done: splitting the data itself by tab.
B2B Today, Founder Network and search read most of it (`qa_contacts` and `mack_network` alone are 40% of the bytes), so after compression a split would save under 1 MB and a tab reading a part that had not arrived would show wrong numbers.
Tests: `tests/lock-users.test.mjs` (7: the header, the same file for the same data, the feed cut and joined in order, one changed month renaming one file, an unordered feed left whole); outside the repo, `/tmp/eq/eq.cjs` draws every tab on `main` and on the branch from the same synthetic data, in three visiting orders, and compares the text (identical but for the header line fixed above), and `/tmp/ld/t.cjs` (38 Playwright assertions on a locked synthetic build with a sealed month-cut feed: the check, one download, no feed on B2B Today, tabs drawn when opened, the kept copy on the next visit, a new build fetching the changed data and one month, a failed download, Lock this device, and a `main`-built lock still opening); every earlier suite rerun unchanged (53, 25, 4, 51, 73, 32, 11; `/tmp/zc/t-se2.cjs` gives the same 5 of 12 on `main` and on the branch when run in the evening Central time, its fixture placing meetings from the real clock).

**Merged to `main` on Dec 10, 2026 at 01:04 UTC** (Hemang's go-ahead) and checked on the live page in Chrome as a remembered device: the header is 1.6 KB and the data file 3.06 MB (2,989 KB on the wire in under half a second, where it was 20.7 MB); B2B Today drew with no feed request and Founder Network undrawn; the first `CC_LAZY('cos_feed')` fetched 28 files, 24.0 MB, in 3.4 seconds (head 788 KB, December 4.1 MB, so a later feed costs about 4.9 MB) and returned all 91,969 items in order; every tab drew when opened with no page error; a second visit downloaded no `.bin` at all and read the feed from the device in 2.2 seconds.
Data health read 2 sources behind: the approval snapshot of Dec 4 and Mack's connections export of Oct 15.

## lock_site.mjs: the lock step

`scripts/lock_site.mjs` (Node standard library): run by the workflow with the `MAIL_KEY` secret and `DASH_BACKEND_URL` (repo variable, default `https://dash-ask.tls-dashboard.workers.dev`).
Since Dec 11, 2026 (lock format 3, see Logins) it asks the backend's `/health` which epoch to lock for, waiting up to `DASH_BACKEND_WAIT` seconds (default 600) until the backend holds the same key root as `MAIL_KEY`, and fails, publishing nothing, when it cannot.
It opens any `site/*.sealed.json` with `MAIL_KEY` (served as `window.__SEALED__`), then encrypts `data.js`, `boxbyte.js`, `courier.js`, `research.js` and the opened datasets into `site/data.lock.json` and the files it names, with the data key for that epoch (`scripts/lock_kdf.mjs`), deletes the readable files and strips their script tags.
`DASH_PASSCODE` and `DASH_USERS` are no longer read here.
The page shows a sign-in (`gateOrLoad` in the data layer); see Logins for the session, Sign out and what a device keeps.
Run locally with a plaintext `data.js`, the page skips the gate.

## Branches cannot be deleted from a Claude session

*Part of [What waits for approval, from the feed itself](chief-of-staff-feed.md#what-waits-for-approval-from-the-feed-itself).*

**Branches cannot be deleted from a Claude session**: `git push --delete` is refused with a 403 while ordinary pushes go through, so an old branch is deleted by hand on GitHub's Branches page.

## Dec 24, 2026: the shared passcode retired, and the repository private for 38 minutes

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**The same morning, on live**: the shared passcode was retired at 02:38 UTC on Dec 24, 2026 (Hemang: "Sure go ahead"; no device was signed in with it and every teammate had signed in with their own password), so `/health` reads `team: false` from epoch 4 on.

**The repository was private from 01:52 to 02:30 UTC, which took the site down**: on GitHub's free plan Pages is unpublished when a repository goes private, and it stays off when the repository is public again, until its owner (Himanshu's account; a collaborator's gets a 404 there) sets Settings > Pages > Source to GitHub Actions.
Only then can `refresh.yml` deploy; until then its build stops at `configure-pages`.
The backend, the data and the logins are not touched by it.
On a private repository the jobs would use about 8,400 billed Actions minutes a month at that week's pace (195 of the 282 a day are the 68 site builds), against 2,000 included.

## The project record: a short CLAUDE.md, and one notes file per area

**The project record: a short CLAUDE.md, and one notes file per area** (Hemang, Dec 24, 2026: "Go ahead" to splitting it on a branch of its own, "Yes" to putting it live; built on branch `notes-by-area`).
Until then the whole record was one `CLAUDE.md` of 659 KB, and every session loaded all of it before the first question.
Its entries were single paragraphs of up to 25,000 characters in the order they were built, so a rule and the one that replaced it could stand far apart.
**What stands now**: `CLAUDE.md` is the short version (stack, commands, folders, the table of notes, how work is done, conventions, hard constraints), and every other entry is in the file of its area in `docs/notes/`, to be read when that area is worked on.
**Moved word for word**, checked by a program: 260 entries, 219 of them in the notes and 40 in `CLAUDE.md` (what holds everywhere, and the hard constraints), one opening sentence written anew, and the same 105,860 words before and after.
Added around them: a heading for each entry, a new line after each sentence, the short **How it stands** at the top of each file, and the links from one entry to another.
**`tests/notes.test.mjs` keeps it in order**: it fails when `CLAUDE.md` passes 40,000 characters, when a notes file is missing from its table, when two entries share a heading, when a link leads nowhere, or when a file of the page, the jobs, the backend or the demo is on no `Files:` line.
**`README.md` was still the first week's**: it said that anyone with the link could see client names and amounts, and that a passcode was planned.
It now says what is true, how the site updates, and which secrets each part needs.
Where a How it stands and an entry disagree, the entry is the record and the summary is what needs correcting.
Undo: the file as it was is `git show a8aada6:CLAUDE.md`.

## One script, one stylesheet, everything asked for at once, and only the data that changed

**One script, one stylesheet, everything asked for at once, and only the data that changed** (Hemang, Dec 26, 2026: "can you take a look at how we can improve the system to be more efficient?"; built on branch `faster`).

**On `main` since Dec 26, 2026, 5:05 PM IST** (Hemang: "Go ahead").

He had seen a reel about measuring where the time goes, and measuring again after every change; that is how this was done.

**Where the time went**, on his laptop, on the live site, right after a build, in a tab he is looking at: 5.3 to 5.8 seconds to the first screen, and freezes that add up to 11 seconds, the longest 3.4 at a stretch.
The code was in after 0.9 seconds, the data after 2.5 to 3.1, because it was asked for only once the code was in and the session had been checked; the rest was the page working (that half is in [Kept dates, notes read once, and closed views not drawn](page-shell.md#kept-dates-notes-read-once-and-closed-views-not-drawn)).
GitHub Pages marks every file as changed each time the site goes out, one to three times an hour, so an opening more than ten minutes after the last one downloads all of it again.

**The first figures were wrong** (Hemang, on the table he was shown: "This doesn't look correct").
They said 12.3 seconds to the first screen, 10.2 of them on 104 files taken one after another.
They had been timed in a tab opened behind another one, and Chrome lets a hidden tab fetch about three files at a time: the same 104 files took 9.9 seconds there and 0.6 in a tab in front.
So joining the files saves about half a second in a tab someone is looking at, and about nine in one opened in the background; most of the gain is work the page no longer does, and asking for the session and the data while the code arrives.
**Before believing a time**, read `performance.getEntriesByType('visibility-state')`: it has to say `visible` from the start.

**What was built**
- `scripts/pack_site.mjs`, the last step before publishing: the 60 scripts and the lines between them in one file, the 45 stylesheets in another, 762 KB on the wire where they were 966. Each script still runs apart from the others, so one that fails does not stop the rest. Only white space and comments are taken out (esbuild, at the version the demo build is pinned to); nothing is renamed, so an error still names what it is about.
- The page asks for what it will need while the code is still arriving: the lock header, whether the session still stands, the marks, and the data files (`askEarly`, `site/index.html`). An answer counts only for the key epoch the lock was made for, and nothing is opened before the backend has said yes. It works from a device's second opening on, because the saved session has to say where the backend is.
- The data also goes out list by list (`inPieces`, `scripts/lock_site.mjs`): each list over 12 KB is a file named after its content under the data key, and `d-head` says which lists there are. The first opening on a device is 38 such files, side by side, for the same 4.1 MB. After that the head always comes again (0.2 MB, all the small lists), and of the others only those that changed: none between two builds twelve minutes apart, and up to 0.4 MB for each list of contacts once somebody in it is edited. The file with everything in one piece is still published, for a page from before this and for a device that cannot get a piece.
- The first drawing waits up to 0.4 seconds for the marks, instead of drawing once without them and again with them.
- `refresh.yml` fetches the snapshot branches in one request (`refs/snap/<name>`). One request for each took 10 to 22 seconds of a build, and 111 and 161 on two bad hours. When GitHub does not answer after three tries the build stops and the site keeps its last copy; until now it went out with those sources missing.

**When a step fails**: joining that fails leaves the site going out file by file with a warning in the log. A page that cannot get the joined script loads the single ones, and the same holds for the stylesheet.

**Checked** on his live data in his browser, looking only, three openings each in turns, in a tab in front and with the code already on the device: the first screen after about 1.6 seconds (0.3 of them for the page itself) where the live site takes 3.5 to 3.8, and freezes that add up to 2.2 to 2.3 seconds where it is 11 to 11.8, the longest 0.6 where it is 3.4.
The page suites give the same on the joined page with the data in pieces as on `main`, and the loading suite has five new checks: a missing piece falls back to the whole, only changed pieces are downloaded, an early answer for another epoch is not used, a page from before opens the new lock, and the single files stand in for the joined one.
**Not known until it is live**: an opening right after a build, expected at about 2 seconds (as many bytes from the same place took 0.1 to 0.6), and how long the branch step takes on GitHub (6.9 seconds against 20.7 in the test).

**For whoever adds a script**: it is one closed function with nothing declared at its top level, because joining hides such a name from the other scripts; the step refuses it and the site goes out file by file. `tests/pack-site.test.mjs` also fails when a script the page names is not on the `cp` line of `refresh.yml` or not in `.gitignore`.
Undo, each apart from the others: take the step "Join the page's scripts and stylesheets" out of `refresh.yml`; call nothing in place of `inPieces()`; take out the call of `askEarly`.

## The code in a private repository, the jobs in a public one

**The code in a private repository, the jobs in a public one** (Hemang, Dec 30, 2026: "Can you go ahead with the move", "And by the move I mean changing to like private repository"; on Dec 29 he had asked for the repository to be private and under the True Lean Solutions GitHub, "so that it shows tls.github.io", for a subdomain of the True Lean Solutions domain, and "Whatever we deploy it to, it needs to be free"; built on branch `private-repo`).

**Where the move stands**: both repositories were made on Dec 30, 2026, and this branch is what goes into the private one. Until the switch below is done, the old repository `Himanshu-1-1/Dashboard` runs everything, and this branch must never be merged into its `main`: it takes the job files out of `.github/workflows`, so every job there would stop.

**Why not one private repository.** On a free plan GitHub serves a page only from a public repository, and a private one has 2,000 job minutes a month. Ours used 316 billed minutes on Dec 28, 2026 (site build 201, daily review 28, hourly scan 27, TimeStation 26, demo guard 15, meeting briefs 15, backend 3, LinkedIn 1), which is about 9,000 a month. When the old repository was private for 38 minutes on Dec 24, the site was down until its owner turned Pages back on. Another host (Vercel, Cloudflare Pages) would serve the page for free, but the jobs would still need the minutes.

**What is where**
- `True-Lean-Solutions/dashboard-code`, private: all of this. It runs one small workflow of its own, `.github/workflows/start-jobs.yml`, about a minute a push.
- `True-Lean-Solutions/dashboard`, public: `.github/workflows/*.yml` and a README, written from here; the `*-snapshot` branches the jobs and the laptop hand on data with; the secrets; Pages, at `https://true-lean-solutions.github.io/dashboard/`.
- What anybody can still see: the page's own scripts and stylesheets, as with any website, the first names in its texts included; when each job runs, for how long, which keys it is handed by name, and its log, which prints counts; the sealed data. Not the remarks, the notes, the history, the backend, the fetching or what the jobs ask Claude.
- What was in the old public repository until now may have been read or copied. It had no forks and no stars.

**How a job runs.** The public file checks out its own repository, then the code with the key `CODE_TOKEN` into `.code`, copies the code over it, and runs `job_files.mjs --same`, which stops the job when the public file is not the one this code writes. From there each step is `job_step.mjs <file> <number>`: the command is read from `jobs/<file>` and run as GitHub would run it, in the same folder, with the same environment and the step's own exit code. `BUILD_SHA` is the commit of the code, and the deploy checks compare with that.
The key is not left on the runner (`persist-credentials: false`, and the code's `.git` is removed), and the public checkout is told to leave every file it does not know alone, so no step can commit the code there by mistake. What the jobs push they commit in folders of their own, file by file.

**What starts a job**: its own schedule in the public repository, the backend's timer (`REFRESH_REPO` in `backend/wrangler.toml`), another job, and a push to `main` here through `start_jobs.mjs`, by the `push: paths` a job names in `jobs/`. Once a week `start-jobs.yml` also turns every job on again: GitHub switches a public repository's scheduled jobs off after 60 days without activity, and nobody has to push there for months now. A job somebody turned off by hand stays off.

**To change a job**: change `jobs/<file>`, run `node scripts/job_files.mjs <a clone of the public repository>`, push that clone, then push here. A step takes what it needs in `env`; `${{ }}` inside a command is refused, and so is a job without a plain `- uses: actions/checkout@v4` before its first step. A log names a step by its number: `node scripts/job_files.mjs --steps refresh.yml` says which is which.

**The page goes out without its remarks.** The files published one by one had carried every comment in them, some of them quoting us or naming a teammate. Since this change they and the joined ones lose comments, white space and the names used inside a file (`reducer`, `scripts/pack_site.mjs`). What one script shares with another is on `window` and keeps its name, so an error in the console names the shared function and not the local one.

**Test runs in a job print counts** (`tests/quiet.mjs`), and only of a failed test its name and what was wrong: the logs are public and the tests' names say what we built.

**Looking at a branch on the live data**: `node scripts/preview_page.mjs` puts the branch's page, without data or remarks, on the `preview` branch of the public repository, which no job reads and Pages does not serve. Until now a browser could read any branch of the public code.

**The key.** One fine-grained GitHub token made by Hemang, owner True-Lean-Solutions, for the two repositories only: Actions read and write, Contents read. It is `CODE_TOKEN` in both repositories and `REFRESH_GH_TOKEN` in the public one, and it ends a year after it was made. Without it no job has code and nothing is published; the site keeps its last copy.

**The switch**, each step with Hemang's yes, the old site up until the end:
1. `CODE_TOKEN` saved in the old repository, then the secrets copied to the public repository by one job on a branch of the old one, which prints their names and never a value. After it, the token's right to write secrets is taken away.
2. This branch pushed as `main` of `dashboard-code`, with the other branches.
3. A trial: only `refresh.yml` in the public repository, the snapshot branches copied, Pages set to GitHub Actions, the new address allowed in the backend; one build, compared with the old site.
4. All job files in, the branches copied again, the backend deployed from there, the jobs taken out of the old `main`, the feed on the laptop and the three Claude scheduled tasks pointed at the new repository.
5. The team told the new address. Everyone signs in once more, because a browser keeps a session by address.
6. The old repository made private, by its owner.

**Undo**, until step 6: the old repository still runs once its job files are back on `main`. After it: make it public again, set Pages to GitHub Actions, and copy the newer snapshot branches back.

**Checked before the switch**: every step of all ten jobs against a real YAML reader (72 steps, the same command, folder, condition, keys and settings); every job run on stand-ins of the two repositories with the real sealed branches, up to the first step that needs a key; the page suites on the page as it now goes out. Not known until the trial: how the token behaves in the organization, and what the second checkout adds to a build.
