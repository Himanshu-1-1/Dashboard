# The demo: made-up data, demo logins and a prospect's own look

Files: `demo/world.js`, `demo/demo-pre.js`, `demo/demo.js`, `demo/demo.css`, `demo/run_world.mjs`, `demo/names.mjs`, `demo/build.mjs`, `demo/guard.mjs`, `demo/deploy.yml`, `demo/package.json`, `scripts/demo_profile.mjs`, `backend/brand.js`, `artifact/brand.js`, `artifact/brand-rules.js`, `artifact/brand.css`

Tests: `tests/demo-world.test.mjs`, `tests/demo-login.test.mjs`, `tests/brand.test.mjs`, `tests/brand-rules.test.mjs`

**How it stands** (Dec 29, 2026)

- A demo login signs in on the live address and is handed one key, to a made-up firm that every site build makes again. No real record is ever sent to it.
- Its people and companies are invented and checked against every real name in the build. Its counts are near ours on purpose; every dollar figure is hidden.
- The page a prospect sees is the team's page: the same name, header, menu, views and list beside the page. What differs is the data, the tabs that are locked (Sales process, Wishes, Accounting, Legal review, Chief of Staff, and any the login was not given), the two campaigns left out (Medical Courier, Box Byte), the written rules and the dollar figures. See [The demo's header and menu match the team's](#the-demos-header-and-menu-match-the-teams).
- A new tab or card needs a word here: whether it is open, locked (`LOCKED` in `demo.js`) or hidden, and whether its script is left out (`LEFT_OUT` in `build.mjs`).
- The leak guard (`demo-guard.yml`) fails when a real name, company, domain or team address is in the standalone build, which is published nowhere public.
- A prospect's name, site or logo never goes into the repository, a test or a commit message.

**Also changed by**

- [Logins](logins-and-roles.md#logins)
- [The menu: five sections, and under them only the open one's tabs](page-shell.md#the-menu-five-sections-and-under-them-only-the-open-ones-tabs)
- [The list of the open tab's sections, beside the page](page-shell.md#the-list-of-the-open-tabs-sections-beside-the-page)

Oldest first below; where two entries disagree, the newer one stands.

## Public demo for clients

**Public demo for clients** (`demo/`; Hemang, Dec 16, 2026: the same dashboard working on made-up data, the most powerful tabs open, the rest locked behind "contact True Lean Solutions"; his answers: tabs that show the power stay open, generic tool names, the AI answers from the page's own data, email is draft-and-copy as on the live page (a Send button was offered and declined: the live page never sends), CRM changes stay in the visitor's browser, a separate repo `tls-dashboard-demo`, a made-up firm with enough data to build trust, the leak guard; built on branch `demo-preview`).

**The live page runs unchanged**: `demo/build.mjs` copies `site/index.html` and every file `refresh.yml` copies from `artifact/`, swaps the data scripts for `demo-pre.js` and `world.js`, and adds `demo.js` and `demo.css` last; it fails when index.html or refresh.yml stop looking the way it expects.
One line in `site/index.html` (`gateOrLoad`) signs in `window.__DEMO_USER__` when the data is already on the page, inert on the live site.

*The made-up world* (`demo/world.js`, a classic script run in the visitor's browser before the data layer): a 12-person IT services firm's CRM, about 360 contacts (185 B2B partners by Priority, 106 Founder Network with roles, 70 ICP prospects, clients, a few planted duplicates and gaps for Quality Assurance), 316 accounts, 41 deals with stage history inside the 90-day window, two months of exact-message conversation notes (about 10 a work day, replies, most answered a day or two later), meetings with recordings and summaries, tasks, e-signature documents, introductions in a chain, LinkedIn-shaped networks (577 and 224 connections with grades and research), Find a resource people and candidates, partner firms with capabilities, meeting briefs for every booked meeting, AI drafts and moods, possible deals, WhatsApp threads, email counts and a small conversation history (`window.__DEMO_FEED__`, handed to `CC_LAZY('cos_feed')`).
Written in the exact shapes the live page reads (`__DASH_DATA__` Zoho answers, `__SEALED__` the rest).

**Dates roll**: everything is worked out from today in Central time when the page opens, so the demo always looks current; the page's own campaign windows end Jan 31, 2027, so after `HOLD_AT` (Jan 29, 2027 in `demo-pre.js`) the page's clock moves back by whole weeks, weekday and time kept; bump it when those windows move.
`?asof=YYYY-MM-DD` sets the date for checking.

**Names come from their own seeded stream**, so the same people and companies appear on every day (tested).
Emails and websites are on `.example`, phones 555-01xx.
Tab-named teammates stay as data (`Mack`, `Shruti`, `Hemang`) because the page's rules key on them; the screen shows them as Marcus Hale, Priya, Daniel, Leo.

*The frame* (`demo/demo-pre.js` first, `demo/demo.js` last): a made-up founder login (`Mack`, Changes Zoho), `CC_ASK_URL` set to `api.demo.invalid`, and `fetch` wrapped so every backend call is answered in the browser (`/me`, `/changes` with undo, `/marks`, `/drafts`, `/prefs`, `/ask`, the rest refused with the walkthrough line) and every other address but the page's own files, cdnjs and Google Fonts refused; changes, marks and saved messages live in `sessionStorage` (`cc-demo-state-v1`), so a new visit starts clean, and a CRM change shows a toast saying it stays in the demo.
`navigator.sendBeacon` is a no-op.
The words on the page (applied just before paint by a MutationObserver, never to the data, never inside `[data-demo-keep]`, textareas or scripts): Zoho to CRM (Zoho Sign to e-signature), LinkedIn to professional network, WhatsApp to messaging app, Fireflies to call recorder, Outlook to mailbox, Telegram to team chat, Chief of Staff to AI assistant, Claude to AI, TimeStation and Jira to time clock and issue tracker, the team's names, Tech Transpire and TLS to Brightwater, the B2B tag to B2B partners; capitalized at the start of a sentence or label; checked on every open tab with every fold open (no leftover).
Tabs: Medical Courier, Box Byte and Legal review hidden (`CC_TAB_OK` wrapped); Accounting and Chief of Staff locked behind a card with the walkthrough button; everything else open.
Links to the CRM, LinkedIn, Drive, recordings, `mailto:` and `tel:` show a toast instead.
The banner (top, kept out of the word swap) says the data is made up and links the booking page `https://techtranspire.zohobookings.com/#/4733816000000230048` (Hemang, Dec 16, 2026).
The reload button and the Medical Courier overview card are hidden; the heading reads Sales Command Center; Deals opens on All.

**The AI with no model** (`window.__DEMO_ASK__`): the suggested questions on each tab are answered from the page's own data (who is waiting on us from `CC_NOTES.actionItems`, partners going quiet from `mtg_people`, this week's meetings from `mt3_meetings`, stale deals, missing amounts, closest to signing); a question about one person reads their notes, meetings and mail; a message revision is shorter, warmer, more formal or ends on a question; Find a resource's AI search reads the request with the page's own engine (`CC_SMART.localIntent`) and ranks the shortlist from the record lines it sends, so every pick cites lines on the page; anything else gets the line that the full build answers anything.

*Leak guard* (`demo/guard.mjs`, `.github/workflows/demo-guard.yml`: push to main touching `demo/`, `artifact/` or index.html, daily at 13:05 UTC, by hand): builds the demo, pulls the real CRM onto the runner, runs `world.js` in a sandbox and fails when any person, company or web domain the demo can show matches the CRM, when a data file is in the build, or when a team email address appears; it prints counts and the first 10 hex of each match's SHA-256, never a name, and deletes the real data.
It checks Zoho contacts and accounts, not the LinkedIn exports.

*Publishing*: the `tls-dashboard-demo` repo's own workflow (copy kept as `demo/deploy.yml`) finds the newest Dashboard commit the guard passed (public API, no secret), builds it with `demo/build.mjs` and deploys GitHub Pages, daily and by hand; the demo needs no daily rebuild for its dates.
`robots.txt` and a `noindex` meta keep it out of search.
Not covered: the live page is not built for phones, so the demo scrolls sideways there too; Overview, B2B Campaign, Referrals, ICP and Warm Intros run on the same world.
Tests: `tests/demo-world.test.mjs` (4; 434 pass); outside the repo, `/tmp/demo` (every tab drawn with no page error and no request leaving the page, the word swap with every fold open, the contact brief, Ask AI on a tab and on a person, a CRM link, the AI search for "network engineer in Mexico", the held clock on a date in March 2027, and the leak guard failing on a planted match).

**Hardened, and not published** (Hemang, Dec 16, 2026 IST, after approving the go-live: "i want this such a way that nobody can copy this idea or workflow"; branch `demo-preview`, not merged).
Whatever a browser runs, its user can read, so a public demo cannot be made impossible to copy; the open build was held and the build now makes copying slow work.
`demo/build.mjs` needs esbuild (`demo/package.json`, `npm ci --prefix demo`; the dashboard itself still has no dependency): every script and stylesheet, inline ones included, is minified with its comments gone and written under a name that is 10 hex of its content's hash; no source map; the scripts and stylesheets of hidden and locked tabs are left out (`LEFT_OUT`: bbtrack, legal-read, legal, users, activity, accounting, payroll-rules, payroll, invoices, cos, ops, roleday), and `vendor/` and `partner/` are no longer copied; hidden tabs (`mc`, `bb`, `legal`) and the overview's hidden campaign card keep their structure and lose their words (`silence`); the page's written rules are cut from the markup (`#definitions`, `#ref-howto`, `details.cc-wi-how`); markup comments go; each file starts with a rights notice.

**`scrub`** swaps what the code itself names, the same way in every file so code and made-up data still agree: the team's first names in both spellings (`NAMES`; a made-up name must be new to `world.js` or the build fails; Priya is the one allowed repeat), the same names inside dataset and field names, the surnames written into three lists and patterns, the links to the team's own guides (`docs.google.com` to `drive.example`), the CRM and call recorder hosts (`crm.example`, `recorder.example`), the organization and record numbers, the real backend's address, the hidden partner and campaign names, and a job title that is also a placeholder company in the CRM.
Checked by drawing every tab before and after the swap on the same day: the text is identical except the hidden campaign's name and one raw lower-case teammate name the page had been showing.
`demo.js` empties and hides the method (`hush`): folds titled How this is worked out and the like, Founder Network Today's info buttons, and any note 200 characters or longer whose class ends in note, mfoot, foot, zhelp or bm; short status notes stay; it adds a rights line at the foot of the page, and its display rules keep only the firm's own name.
`demo-pre.js` makes a button that would open another site in a new tab (`window.open`) explain instead.

**Found on the way, each of which the open build would have published**: the Referrals tab's How to record a referral card names a real deal and a real partner as its examples; B2B Today links the team's real guide documents; source comments name real people; the code carried the CRM organization number, the live backend's address and teammates' surnames in lower case.
The same text is in this public repository and in the live site's public `index.html` and scripts, which is the larger exposure and is not fixed by any of this.

**The guard** (`demo/guard.mjs`) now reads the real data in the shape `fetch_zoho.py` writes it (`{status, data: {data: [rows]}}`; before this it read 0 people and refused to pass, so the earlier build had never been checked), runs `world.js` from the source beside it, and also fails when a real person (first and last name as the CRM writes them, our own team left out) or a real company of two words or more is named anywhere in the built files, printing the hash, the built file and the character it starts at, never the name, and when any script or stylesheet is not named by its hash or a source map ships.
It runs on pushes to `demo-preview` as well as `main`.
On Dec 15, 2026 at 21:25 UTC it passed on `4870ece` against 6,456 people, 1,521 companies and 533 domains: no made-up person, company or domain matches a real one and no real name is written in the built files; its first complete run had found the placeholder company.

**What exists now**: a private Claude artifact of the hardened build (Sales Command Center · Demo), visible only to Hemang until he shares it, checked in the artifact viewer (it starts with no page error; My day and B2B Today draw).
Not done, by decision pending: the merge to `main`, the `tls-dashboard-demo` repo and any public address.
Open with Hemang: who may open the demo (an open link, an access code, or a click-through of captured screens that ships no logic at all), whether this repository goes private (GitHub Pages serves a private repository only on a paid plan, and Actions minutes are free only for public repositories: the workflows used 638 minutes in the week to Dec 15, before the hourly scan and TimeStation ran every hour), and an address for the demo that does not lead to this GitHub account.
Still readable in the hardened build by anyone who opens the browser's tools: the rules as code, their constants, and the sentences that explain them inside strings.
Tests: 434 pass; outside the repo, `/tmp/demo` (every tab with no page error and no request leaving the page, the brief, Ask AI, the AI search, the held clock, the before-and-after comparison, and the guard failing on a planted person, a planted name in the code and an unminified file).

**The private artifact was rebuilt on Dec 17, 2026** (Hemang: "Sure") from `main` at `c02c9dd` with `demo/build.mjs` (62 scripts and stylesheets, 16 left out), so it carries the fixes from the Dec 16 call; Sales process, Accounting and the AI assistant tab are locked in it.
Checked on the build before it went up: every open tab drew with no page error and no request leaving the page, and the only real name left on screen is the firm's own in the rights line.
The leak guard had passed on the same demo, artifact and page files at `aaccd72`.
It is still visible only to Hemang.

## Demo logins on the dashboard itself

**Demo logins on the dashboard itself** (Hemang, Dec 16, 2026: "What if we have a demo account on the dashboard itself … rather than having a separate artifact that needs to be managed", with no dollar amounts and no client details or contacts visible; his answers: full working tabs on made-up people with some tabs locked; the data made up, "but the numbers have to be near the actual figure … By numbers I DO NOT MEAN Amounts"; dollar figures hidden; one login per prospect, with monitoring of what they look at; and Yes to planning the move to a private repository with the public page cleaned first; built on branch `demo-login-preview`, on top of `demo-preview`; live since Dec 16, 2026, see the end of this entry).
A prospect signs in on the live address with a password a manager made for them and gets the same page on a made-up firm: no real record is ever sent to their browser.

**The role** (`backend/scope.js`): `demo` (Demo) stands alone, never with another role or any permission (`demoAlone` in `backend/logins.js` refuses the mix with 400); its scope is `{full: false, parts: [], demo: true}` whatever its tabs, and `keysFor` hands it one key, the demo part's (`partKeyFor(root, epoch, 'demo')`), never the data key, a role part, a task list or payroll.
`backend/worker.js` refuses a demo login every route but `POST /activity` (403, code `demo`), after the sign-in, session and sign-out routes, which it needs.
Removing a demo login, signing it out everywhere or giving it a new password does **not** move the data key on (it never held it), so handing out and withdrawing demo logins costs the team's devices nothing; turning a real login into a demo login does, as less data.
Its tab list is which tabs are open in the demo; every other tab is locked.

**The made-up firm is built by the site build, not in the browser** (`scripts/lock_site.mjs`, a failure only warns): `scripts/demo_profile.mjs` (`demoProfile`, pure, `profileIsSafe`) reads this build's real data and returns about 120 whole numbers under a fixed list of names (`KEYS`): B2B partners by Priority and LI Connect, Founder Network by role, Priority and connection, ICP accounts and contacts, clients, meetings (Priority 1 depth, this week, today, ahead), follow-ups a day and the reply rate, replies owed, open tasks, deals by stage and type and how many have no Amount, introductions, each network's size, partner firms.

**No name, id, date or amount is read into it** (for a deal only whether an Amount is present), each count is nudged up to 6% by a rule fixed by the count's own name (`near`; counts under 8 are exact), and a build with fewer than `MIN_CONTACTS` = 200 contacts returns nothing, so a failed fetch never sizes the demo to zero.
`demo/run_world.mjs` (`runWorld`) then runs `demo/world.js` once in a Node sandbox with those counts (`window.__DEMO_PROFILE__`) and with tests for every real person and company in the build (`window.__DEMO_AVOID__`: Zoho contacts and accounts, both teammates' connections, the Find a resource list, candidates), so a made-up person or firm is never given a real one's name; the result is checked once more (`worldNames`) and the part is left out, with a warning, if a real name is in it.
Only the finished made-up records go into the part: not the counts, not the real names, not `world.js`.
`world.js` gives each person a name from their place in their group (`h32` of a position key), their own facts from that key (`seeded`, `sid`), and builds Priority 99 and 1 first, so the same people keep their names, titles and firms from day to day while the counts move.

**The part**: `p-demo.<hash>.bin` under its own key, listed as `parts.demo` with no datasets: `{demo: {v, shift, names, pre, post, css, data}}`, where `data` is the made-up `__DASH_DATA__`, `__SEALED__`, `__DEMO_FEED__` and `__DEMO_WORLD__`, `pre` and `post` are `demo/demo-pre.js` and `demo/demo.js`, `css` is `demo/demo.css`, and `names` is `SCREEN_NAMES` from `demo/names.mjs` (the made-up team's first names).
So the demo's own scripts reach only a signed-in demo login and are not among the site's public files.
At a real firm's size it is 18.7 MB of JSON, 1.9 MB sent.

**Its clock is the moment the build's data was fetched** (`generated_at`), so the same data gives the same file and a device keeps its copy; after the campaign windows end (`HOLD_AT` in `demo-pre.js`, read by `holdShift` in `run_world.mjs`) the build holds that clock back by whole weeks and tells the page the same `shift`, so the firm and the page never disagree about today.

**The page** (data layer of `site/index.html`): a sign-in that comes back with only `keys.demo` opens that part (`openDemo`), and `startDemo` runs `pre`, adds the stylesheet, runs `post`, sets `window.__DEMO_LIVE__` `{backend, login, tabs, names, shift, who()}` and signs the page in as the made-up founder; a kept session does the same on the next visit.
`demo-pre.js` answers every backend call in the browser (changes "to the CRM", marks, saved messages and the AI's answers live in that tab only) and lets four through to the real backend under the real login: sign-in, the session check, sign-out and the visit tally.
Nothing reaches Zoho or the Anthropic API, and no other address but the page's own files, the chart library and the fonts is asked.
`demo.js` in live mode: the banner with the booking link; the team's first names, the tool names (CRM, professional network, messaging app, call recorder, mailbox, team chat, AI) and the two campaign names a prospect should not read (shown as Field pilot and Outreach partner) swapped on screen; **every dollar figure shown as `$•••`** (`MONEY`); the page's written rules, the Referrals how-to card, the Warm Intros method fold and the training playbook link emptied, and links to the team's own guides pointed at a placeholder; tabs outside the login's list locked behind a card with what the tab does and the walkthrough button (Accounting and Chief of Staff always locked; Medical Courier, Box Byte and Legal review hidden); downloads blocked; it opens on the first open tab.

**Monitoring** is the existing activity log: a demo login's visits, sections and minutes, briefs and lists opened are tallied like anyone's; the backend keeps a brief's label for a demo login (a made-up name, which the viewer's own data cannot resolve), `GET /activity` returns `demo`, the login names with the Demo role, and the log marks each as Demo login (a prospect); `activity.js` also notes a locked tab tried, the walkthrough button, an AI question asked (not its words), a demo change and a download attempt (`CC_ACTIVITY.note`).

**The Logins screen** (`users.js`): Demo is a role; ticking it clears the other roles and every permission, and the data line reads the made-up demo, none of the real data.
To give a prospect the demo: Logins, Add a person, name the login after the prospect, Role Demo, tick the tabs to leave open, hand over the password; Remove ends it within minutes.

**Limits, said to Hemang**: the counts are near ours on purpose, so a prospect sees roughly our real volumes and where we are behind a target; the site's public files (the page, its scripts, this file) are still readable by anyone with the address, demo login or not, which is what the private-repository plan is for; with every amount masked, Path to target and the 90-day card read thin; the counts were written against the shapes `fetch_zoho.py` produces and had never been run on the real data when this was written, so the first real build is their first real test (the log line says how many counts it used and how many made-up people and companies it made); the standalone build (`demo/build.mjs`, the private artifact) still works and is superseded once this is live.
Checks: `tests/demo-login.test.mjs` (9: the role rule, the one key and the closed routes, the role standing alone, the data key left alone, the activity log, the counts, a sized firm, the locked part with planted name clashes, the held clock), `tests/lock-site.test.mjs` and `tests/roles.test.mjs` updated (443 pass in all); `backend.yml` runs the new suite.
Outside the repo: `/tmp/zc/t-demo.cjs` (30 Playwright assertions on the locked synthetic build with the real Worker code: a manager adds the login; only `p-demo` is downloaded; open, locked and hidden tabs; no real name, tool name or dollar figure on any open tab; a change and an AI question answered in the browser; only sign-in and the tally reach the backend; the log shows the visit, the brief and the locked tab; a teammate still gets the real page; removal puts the prospect back at the sign-in with the data key unmoved), `/tmp/zc/t-demo-big.cjs` on a stand-in CRM of 6,093 contacts with both networks (the lock step took 3.5 seconds; the demo of 6,320 made-up people opened in 3.8 seconds, every one of 14 open tabs drew with no page error), dark mode looked at, and the earlier suites rerun: 73, 66, 32, and the role suite 89 of 90, its one miss a fixture that counts days from the real clock in the evening Central time, in code this branch does not touch.

**Merged to `main` on Dec 16, 2026 at 01:03 UTC (`98a9cfd`; Hemang: "Sure")**, which also brought the `demo/` folder and the leak guard workflow onto `main`.
The backend deploy, the site build and the leak guard all passed.
The first real build said: a made-up firm sized from 121 counts of this build; 13,278 made-up people and 2,886 companies, none sharing a name with a real one; the demo part is 1.67 MB sent, beside 3.48 MB for the real data.
The leak guard passed on the standalone build against 6,457 real people, 1,522 companies and 534 domains.
On the live page (Chrome, a remembered device signed in as Himanshu, read-only): it opened as before on My day with all 6,526 contacts and no console error, the lock header lists `demo`, and the demo's own scripts answer 404 as public files.

**No demo login had been made or signed in with on live when this was written**, so the first one is the first real test of opening the real-size demo there.
Held until the private-repository plan is done: handing a demo login to a prospect, since the live address names the public repository.

## A demo login's own look: the prospect's logo, name and color

**A demo login's own look: the prospect's logo, name and color** (Hemang, Dec 16, 2026: "for every demo account, we have the ability to grab their logo and import it … their logo is active, or their color schemes are active, so that they can visualize better"; his answers the same morning: grab from their website with upload as the fallback; colors read automatically, editable; accent only, with green, red and amber keeping their meaning; the made-up firm reads as their company; and "allow me to search people/ accounts so that we can a.
Grab website b.
If website not available look at their email domain"; built on branch `demo-brand-preview`; live since Dec 16, 2026, see the end of this entry).

**What a prospect sees**: their logo beside the title, the title as `<Company> Sales Command Center`, the made-up firm's name replaced by theirs wherever the page prints it, the banner opening "Demo for <Company>.", and one accent on a 4px bar across the top, the open tab's underline, the main buttons (Ask AI, the walkthrough button) and the banner's edge.
Link text, chips and every status color are left alone, because a red or green brand would read as a status.
Every person and company in the data stays made up, and the banner still says who built the demo.

*Backend* (`backend/brand.js`; D1 table `brands`: `user_id, rev, name, site, accent, tone, logo, at, by`): managers only (`manage`), and only for a login whose role is Demo: `POST /logins/brand/grab {site}` reads that site's home page and lists up to 8 logo candidates (an image the page calls a logo, then its touch icon and icons, then the image it shares; a partner's, client's or badge logo is never one) with the page's own name and theme color; `GET /logins/brand/image?u=` passes one candidate image through so the manager's page can draw it; `GET /logins/brand?id=`; `POST /logins/brand/save {id, name, site, accent, tone, logo}`; `POST /logins/brand/clear {id}`.
`GET /brand` gives the signed-in login its own look (name, accent, tone, logo; never the site or who set it) and is the one read a demo login was given besides its session; `/auth/signin` and `/auth/session` answer `brand: {rev}` so the page knows when to read it.

**Which addresses the grab touches** (`safeHost`, `safeUrl`, `fetchSafe`): https only (http is read as https), a public host name with a dot, never a number, `localhost`, or a name kept for private or test use, the usual port, no sign-in in the address; redirects are followed by hand, at most 4, each hop checked the same way; 9 seconds, 400 KB of page, 1.5 MB an image, images only; `LIMITS.grabsPerDay` = 80 sites a manager a Central-time day (counted in `kv`).

**What is kept**: the logo only as a PNG of at most 200 KB that the manager's browser drew (the bytes are checked to be a PNG), so no SVG, script or file from another site is ever stored or served; the name with control characters and angle brackets removed, 60 characters; the site as a host; the accent as `#rrggbb`; `tone` dark, light or mid.
Saving or removing a brand never moves the data key; removing the login removes its brand; each save is in `login_log` as action `brand`.

*Rules* (`artifact/brand-rules.js`, pure, `window.CC_BRAND_RULES`, `tests/brand-rules.test.mjs`): `siteFor` gives the company's Zoho website first, else the work email domain of the person (or, for a company, of its people), never a mailbox provider's (`FREE_MAIL`), and only ever a domain; `suggest` ranks people and companies for what was typed; `palette` reads a logo's pixels for its strongest colors and whether the mark is dark or light (a logo with its own solid background is `boxed` and shown as it is); `accentSet` moves the accent's lightness in OKLCH, keeping its hue, until a fill is 3:1 against the page and words on it 4.5:1, for the light and the dark surfaces separately, and calls a black, white or gray brand `neutral`, in which case the dashboard keeps its own look.

*Logins screen* (`artifact/brand.js`, `brand.css`; public site only, copied by the workflow, gitignored in `site/`, scripts before `users.js`; left out of the standalone demo build): a Their logo and colors block inside Add a person and Change, shown only while Demo is ticked: Find them in the CRM (people from `qa_contact_rows`, companies from `qa_account_rows`, each row saying the site it would use and whether that came from their email), Company name in their demo, Their website with Find their logo, the candidates drawn on a light and a dark plate, Upload a logo (PNG, JPG, SVG or WebP, 2 MB), the accent as swatches from the logo and the site's theme color plus No color and a picker, and How it will look in light and dark.
The chosen image is trimmed and drawn to a PNG in the browser; `users.js` saves the brand right after the login itself is saved and shows Branded as <Company> on the row.

*Page* (`site/index.html`): the look is read once per version and kept on the device in `cc-demo-brand-v1` under the login's name, dropped when the session ends; the five-minute session check picks up a change and the demo page starts again with it.

*Demo frame* (`demo/demo.js` `applyBrand`, `demo/demo.css`; `demo-pre.js` lets `GET /brand` through): a dark mark gets a white plate in dark mode and a white mark a dark plate in light mode.
Not done: fonts stay the dashboard's; a company name inside a suggested message's text box is not rewritten; the sign-in page shows no brand, since nobody is known yet; the grab reads a home page's markup, so a logo drawn by script or set as a CSS background is not found and has to be uploaded.
Tests: `tests/brand.test.mjs` (6) and `tests/brand-rules.test.mjs` (5), 454 pass in all; outside the repo, `/tmp/zc/t-brand.cjs` (35 Playwright assertions on the locked synthetic build with the real Worker code and a made-up prospect site: the block hidden until Demo is ticked, the search with a website and with an email domain, a private address refused, two candidates, the accent from the logo, the preview, the saved PNG, the prospect's header, banner, bar, tab and button in light and dark, the firm's name across tabs, the only backend calls being sign-in, its own look and its visit, the kept copy on a later visit, an upload, No color, the plate, a change and a removal reaching an open demo), with the demo-login and Logins suites rerun unchanged (30, 66).

**Merged to `main` on Dec 16, 2026 at 02:49 UTC (`e0af61e`; Hemang: "Go ahead").**
The backend deploy passed every check (120 tests; the logo grab refuses the deploy check with 403; a login with no brand is told so), the site build locked the demo part and deployed with the three new files, and the leak guard passed.
On the live page (Chrome, a remembered device signed in as Himanshu, who manages logins; nothing saved): the block shows in Add a person once Demo is ticked, with its three fields and two buttons, and a two-letter search gave 8 rows, each with a site and none showing an address.
The first real grabs, against the firm's own two public sites: one gave six candidates with a logo image first, in about a second; the other gave only its icon and its shared image, because its logo is not an image the page names, which is the stated limit (upload instead); a private address was refused with 400.

**How far the CRM search reaches on the live data**: of 1,522 companies, 221 have a website on record and 264 more resolve through a work email's domain, so 1,037 need the site typed or the logo uploaded.
No demo login has a brand yet, and no demo login has been signed in with on live, so a prospect's page carrying a brand is still untested there.

## The demo after the review of Dec 27, 2026

**The demo after the review of Dec 27, 2026** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)). A prospect sees the same My day, Founder Network views and header. Two things were added to the made-up firm for it (`demo/world.js`): the words of the last message of every Founder Network person nobody has answered, and the week's count of people written to and heard from (`week_done`). Both come from conversations the world already made up, so no name, figure or date changed. `day-list.js` and `week-step.js` are in the demo.

## The demo's header and menu match the team's

Dec 29, 2026. Hemang: "in the actual published website, I would like for the demo to have the ability to be completely similar to the UI that we have (the only change being the data and what they can see)". He had the Claude artifact of the demo open, which is a copy last made on Dec 17 and is not rebuilt by anything.

Compared first, with a team login and a demo login on every tab: the published demo already had the menu of five sections, the list beside the page and the views of the B2B and Founder Network tabs, because it runs the page's own code. What still set it apart:

- **The notice** was a card on top that pushed every tab down by about 80 px. It is now a line in the header where the team reads how fresh the data is ("Demo by True Lean Solutions. Every person, company and message here is made up."), and the walkthrough button stands after Ask AI, where the team has Logins and Activity. A tab begins at the same height as the team's. Under 1,200 px the line stands on top without a box; on a phone the button is beside it.
- **The name**: the demo said Sales Command Center. `demo.js`, `build.mjs` and the preview on the Logins screen (`brand.js`) now read the name off the page's own heading, so the demo is called what the dashboard is called and a new name is changed in `site/index.html` alone.
- **Legal review and Wishes** were missing from the menu. They now stand in it, locked, each with a card that says what it does. Nothing of either tool opens; the backend refuses a demo login as before. Medical Courier and Box Byte stay out: they are our own campaigns.

Replaces the banner and the heading of [Public demo for clients](#public-demo-for-clients). Kept as they were: the written rules and the training playbook stay off the page, dollars are hidden, Reload is hidden (there is nothing newer to load), and Logins, Choose tabs and Activity are for the team.

Also in this change, found while looking at both pages in a narrow window: on a phone and in a window of about 760 to 860 px the words in the Founder Network queue were left with next to no width beside the buttons and stood a letter or two to a line (0 px of 820 and 11 px of 390, a row of 1,439 and 1,502 px; measured on the live version and again after the change). The first commit's message gives a wider range, which was a guess. The buttons now go under the words, and on a phone everything goes under each other (`fn-today.css`). The figures of Mack's Network ran into each other under 900 px (`network.css`).

Checked: the unit tests; the demo login on the real sign-in and backend code with made-up data (35 checks); the header at 1440, 1200, 1000 and 390 px; the queue at seven widths from 390 to 1440 px, no row over 290 px. Not known: how a prospect with a wide logo and a long company name sees the header under 1,300 px. Undo: revert the merge.
