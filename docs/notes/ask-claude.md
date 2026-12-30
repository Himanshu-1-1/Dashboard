# Ask Claude, and the backend

Files: `artifact/ask.js`, `artifact/ask.css`, `artifact/ask-data.js`, `artifact/agent-copy.js`, `backend/worker.js`, `backend/lookups.js`, `backend/wrangler.toml`, `backend/schema.sql`, `backend/derive.mjs`, `jobs/backend.yml`

Tests: `tests/ask-worker.test.mjs`, `tests/ask-data.test.mjs`, `tests/agent-copy.test.mjs`

**How it stands** (Dec 28, 2026)

- A question starts from what the screen holds, and Claude can then look things up. The page runs the lookups (`ask-data.js`), only on data that login has already opened, and shows what was read.
- Limits: 100 asks a person a day, $50 a month across everyone, both checked before Claude is called. Claude Sonnet 5.5 answers (`backend/wrangler.toml`).
- Addresses, phone numbers, meeting links and passcodes are taken out before anything is sent. Records are given to Claude as data, never as instructions.
- The backend keeps counts and edited messages, never the records or the questions.
- On a person's page the same record can be copied for an AI agent of one's own, with a request that follows the page's next step for that person. It goes to the clipboard and nowhere else, and needs no API credit.
- When a holiday or their birthday is near, a person's page also offers to write the wish, from what was last said with them and for the day it is. Which one and when is in [wishes.md](wishes.md).

**Also changed by**

- [Write one now](suggested-messages.md#write-one-now)
- [Claude's search in Find a resource](find-a-resource.md#claudes-search-in-find-a-resource)
- [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups)
- [Legal review](legal.md#legal-review)
- [One list of meetings](integration-layer.md#one-list-of-meetings): a person's record holds Zoho's meetings of the whole year
- [The code in a private repository, the jobs in a public one](build-and-lock.md#the-code-in-a-private-repository-the-jobs-in-a-public-one): where the backend is deployed from, and the second address it answers

Oldest first below; where two entries disagree, the newer one stands.

## Ask Claude and its backend

**Ask Claude and its backend** (Hemang, Dec 9, 2026).

**What Claude reads, the limits and the prices changed on Dec 23, 2026: see Claude Opus 5.6, email drafts, briefs and lookups, which supersedes this entry on all three.**

**Live on `main` since Dec 9, 2026** (Hemang checked it on the live page from the `ask-preview` branch and said to merge).
The backend is at `https://dash-ask.tls-dashboard.workers.dev`; the first deploy registered the account's workers.dev address `tls-dashboard` and created the D1 database, and its check got a real answer from Claude, with a wrong login refused.
A newly registered workers.dev address has no certificate for a few minutes, so the deploy check waits up to ten.

*Backend* (`backend/`): a Cloudflare Worker (`worker.js`, free tier) with a D1 database `dash-ask` (`schema.sql`: `asks` counts only, never content; `drafts` the latest edited message per Zoho contact; `draft_log` every save and discard).
Routes: `GET /health` (no sign-in), `GET /me`, `POST /ask` (`kind` draft / person / insights / ping), `GET|POST|DELETE /drafts`.

**Who is asking**: headers `x-cc-user` and `x-cc-auth`; a person's auth is the `auth` inside their login (HMAC of the name under `ASK_AUTH_KEY`), and until people have their own passwords the shared `Team` login is accepted with `ASK_TEAM_AUTH` = HMAC-SHA256(data key, `cc-ask-team-v1`), which the page publishes after unlock as `window.CC_TEAM_AUTH` (never the key); `ASK_ALLOW_TEAM = "0"` in `wrangler.toml` turns it off.
`backend/derive.mjs` works both out from `DASH_PASSCODE` (`scripts/lock_kdf.mjs` holds the one copy of the KDF), so **after changing `DASH_PASSCODE`, run the backend workflow again** or every login is refused.

**Limits**, checked before Claude is called and refused if the database cannot be read: `ASK_PER_DAY` = 100 asks a person a Central-time day, `ASK_MONTHLY_CAP_USD` = 50 across everyone a calendar month, costed from the token counts at `ASK_PRICE_IN` 2 / `ASK_PRICE_OUT` 10 dollars a million (Claude Sonnet 5.5 on Dec 9, 2026; change them with `ASK_MODEL`).
A failed call still counts toward the day.
Inputs are capped (records 180,000 characters, a request 2,000, a draft 8,000, six earlier turns); records are fenced in `<records>` and told to be data, not instructions; `ASK_ORIGINS` limits browsers to the dashboard's own address.
The prompt rules: only facts in the records, no personal matters, nothing from internal chats in a message for an outsider, nothing is sent, it cannot change Zoho or the dashboard (those go to Hemang), plain text, no dashes.
A draft revision keeps the channel and sender the daily job chose and that teammate's voice (`backend/voice.mjs`, the one copy, also imported by `scripts/fn_drafts.mjs`), comes back as `<message>` and `<note>`, and is saved when it changed.

*Deploy*: `jobs/backend.yml` (push to `backend/**` on the branch it names, or by hand): tests, finds or creates the D1 database and the workers.dev address by Cloudflare's API, creates the tables, `wrangler deploy`, `wrangler secret bulk` (`ASK_AUTH_KEY`, `ASK_TEAM_AUTH`, `ANTHROPIC_API_KEY` from `ASK_ANTHROPIC_API_KEY`), then checks `/health`, a signed-in test ask as “Deploy check” and that a wrong login is refused, and prints the address.
The workflow deploys from `main`, and the address it prints is `ASK_URL` at the top of `artifact/ask.js`; while that constant is empty nothing mounts.
*Page* (`artifact/ask.js`, `ask.css`; public site only, loaded last, stylesheet linked beside `search.css`; a self-contained add-on that watches the page, so undo is dropping the two files): (1) under every suggested message (Founder Network Today `textarea.cc-ft-ta`, the B2B follow-up list `textarea.cc-fu-ta`; both carry `data-zid`): an Ask Claude to change this box; the revision replaces the text and is saved for everyone, the status line says who edited it and how, with Show the daily draft / Show the edit, Discard the edit, Undo, and Save my edit for everyone for a change typed by hand; the newer of the team's edit and the daily draft shows by default, and typing is never overwritten; (2) in the contact brief, under Insights: Ask Claude about <first name>, with starters; no box on a Do Not Contact record; (3) an Ask Claude button beside the search: a dialog about the open tab, a conversation that carries its last six turns.
**What Claude reads follows the screen** (Hemang): `personPack` = everything on record with one person (Zoho facts, meetings, email and LinkedIn status, agreement, deals, tasks, the partner meeting brief, the daily draft and reaction, conversation notes word for word, WhatsApp, call summaries, open commitments, partner notes and the Chief of Staff history, newest first, 90,000 characters at most; never an email address or phone number); `b2bPack` on B2B Today, B2B Campaign and Referrals (one line per partner at Priority 1, 99 and 3 with owner, meetings, email, LinkedIn, latest note and next step, place in the follow-up list via `CC_FOLLOW_VIEW.people`, agreement, plus what the tab shows; Do Not Contact left out; it opens on the partner meeting target worked out from `mt3_meetings` (`meetingLines`: this week's held and booked by day against 3 a weekday and 15 a week, with names, and the month so far), because that section sits low on B2B Today and the on-screen text is cut at 22,000 characters: on Dec 9, 2026 Hemang's first test answer said the screen showed no weekly meeting target); `fnPack` on Founder Network (the tab's own people and next steps from `window.CC_FN_MODEL`); `dealsPack` on Deals and Pipeline; every other tab sends what it shows on screen.
Tests: `tests/ask-worker.test.mjs` (12, a fake D1 over `node:sqlite` in `tests/helpers/fake-d1.mjs` and a fake Claude; 199 pass) and Playwright against the real Worker code run locally (`/tmp/ak`, outside the repo, 35 assertions on synthetic data).
Checked on the live page by Hemang on Dec 9, 2026 (Chrome refused to open the site from the Claude session).
Phase 3 (changes to Zoho from the dashboard) has its own entry below.

## Ask Claude: room for thinking

**Ask Claude: room for thinking** (superseded on Dec 23, 2026: nothing tries to switch the thinking off any more, and the limits are larger; see Claude Opus 5.6, email drafts, briefs and lookups. Dec 9, 2026, from Shruti's first question on the live page: "Who should I message first today, and why?" over 617 partners came back with no answer, only the cut-off line; built on branch `ask-thinking-fix`).
Claude Sonnet 5.5 thinks before it answers by default and that thinking counts toward `max_tokens`; the limits were 1,000 for a draft and 1,500 for a person or a tab, so a hard question spent the whole limit thinking and no text was written.
`KINDS` in `backend/worker.js` is now `{max, effort, direct}` per kind: draft 4,000 at effort low, person 6,000 and insights 8,000 at medium (`output_config.effort`), ping 32 with the thinking off (`thinking: {type: 'between_tools'}`; `disabled` is refused by this model).
`askClaude` never hands back nothing: when an answer comes back with no text at the limit it asks once more with the thinking off, both requests are costed, and with no text twice the person is told to ask again or about fewer people (502), the tokens still written to `asks` with `ok` 0 so the monthly budget sees them.
A model named in `ASK_MODEL` that refuses the effort or thinking fields (400) is asked the plain way.
The limits are ceilings, not targets: an answer costs what it uses, and the $50 monthly cap and 100 asks a person a day are unchanged.
The deploy check now also asks one real question on made-up records and fails when the answer is empty, because the ping never thinks and so could not catch this.
The daily jobs (`fn_drafts.mjs` at 1,800, `deal_signals.mjs` at 2,000 to 6,000) call the same model with the thinking on and had no failures on Dec 8 (failed 0 in both), so they were left alone; a run that starts reporting "the model returned no JSON" is this same limit.
Tests: 4 added to `tests/ask-worker.test.mjs` (230 pass).

## Ask Claude looks things up

*Part of [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups).*

**Ask Claude looks things up.** Measured that morning on the 60 B2B partners with the most history: 48% of their messages were sent with a question, long emails were cut at 700 characters, no call transcript ever was, a person the bot holds under two records lost one of them, and on My day only the words on screen went.
Now a question starts from the screen's records and Claude can ask for more: `backend/lookups.js` defines six lookups (`find_people`, `get_person`, `get_company`, `search_history`, `read_item`, `list_records` with 14 lists) and the limits (6 rounds for a question, 3 for a draft; a round after the last has no lookups, so an answer is always written).

**The page runs them, not the backend**: `artifact/ask-data.js` (public site only; pure `create(env)`, `window.CC_ASK_DATA`; `tests/ask-data.test.mjs`) answers from the data that login has already unlocked, so a login limited to part of the data reaches only that part, and nothing new is stored.
`POST /ask` with `lookups: true` answers `{look: {content, calls}}` until Claude is done; the page sends Claude's own blocks back unchanged with the results.
One question counts once toward the day (`asks` kind `look` is costed, not counted).
`ask-data.js` keeps the page's own rules: every bot record of a person comes back to one Contact (new dataset `feed_ties`, worked out by `feed_derive.mjs` in the lock step), a message or call said once however many mailboxes or sources hold it, automatic notices never read as our last message, meetings held by the dashboard's rule, a chat message with what was said around it, a transcript in parts.
`personPack` is its `record` (120,000 characters), shared by the brief, a draft's revision and Legal review.
My day sends its whole lists (`CC_MYDAY.everyone`).
Someone a question names in full comes with their record and stays for the conversation.
The question box takes 8,000 characters and keeps line breaks.
Under each answer, What Claude looked up lists what was read.

**What is taken out of the words**: `tidy` for a record (addresses, phone numbers, join and dial-in links, PINs, passcodes and sign-in tokens, inside links too) and `blank` for the lists and the on-screen text, which counts only what is written like a phone number, so a row of figures stays whole; until this change the on-screen text went as it was, with the addresses and numbers a tab shows (Quality Assurance's duplicates).
A table on the screen now keeps its cells apart (`a | b | c`).

## Ask Claude, checked on the live data, Dec 23, 2026

*Part of [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups).*

**Checked on the live data, Dec 23, 2026** (the pushed file loaded into an open page in Chrome, read-only, counts only): of 543 B2B partners at Priority 1, 3 and 99, three have more history than fits in one record and the rest is reachable by search; a record takes about 50 ms, a search of the whole history (105,731 items) about half a second; over all 4,083 people with any history and every one of those items, no address, phone number, join or dial-in link or passcode was left (the first pass had missed Google Meet's dial-in pages, which carry the meeting's PIN).

## Christmas and New Year wishes

**Christmas and New Year wishes** (asked for on the Sales Engine call of Dec 24, 2026: "when I click that on each individual, it'll give me a message to the context of that person ... and it won't appear that this is a generic message", and "it should be on the context of the time to the event"; branch `holiday-wishes`).

- On every person's page, "Ask Claude about ..." opens with **Christmas wish** from Dec 20 to 28 and **New Year wish** from Dec 26 to Jan 7, the nearest day first, before the three usual questions. Out of season they are not there.
- One click writes the wish and one more copies it. The words follow the day in Central time: ahead of it, on Christmas Eve, on the day, and after it ("hope they had a wonderful Christmas"), never called belated.
- It says both merry Christmas and happy holidays, takes one warm detail from what was last said, and asks for nothing. Claude is told not to guess from a name what someone celebrates, and to choose other words when the records show a loss or an illness.
- It starts from the newest 24,000 characters of the person's record and looks nothing up, so a wish costs about 2 cents (an estimate) where a question costs 10 to 20. What is asked after it ("make it shorter") starts from the whole record again.
- It counts as one of the 100 asks a person has a day.

**The same evening the wishes got a tab of their own, and every occasion: see [One place for every wish](wishes.md#one-place-for-every-wish).** These buttons follow its rules now, and offer what is near for that person.

The season and the request are in `artifact/wishes.js`, apart from the drawing; `artifact/ask.js` now takes a button that asks for more than it says (`label`, `ask`, `quick`).
A prospect's demo does not get it (`LEFT_OUT` in `demo/build.mjs`).

*Needs API credit*: like every question, a wish is answered by the backend on the Claude API.
On the day it was built the credit was out, so it was tried against a stand-in and not yet against Claude.

*Checked*: 5 unit tests, and 9 checks on a made-up page.

*To undo*: take `wishes.js` out of `refresh.yml` and `site/index.html`.

## My day as Claude reads it

**My day as Claude reads it** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)). What Ask Claude is given of My day follows the page: what each reply said, what has been open for more than a month apart from the rest, and people who have gone quiet named as such, not as owed (`artifact/ask.js`). Nothing more is sent than the page shows.

## Copy for your own AI agent

**Copy for your own AI agent** (Hemang, Dec 28, 2026, 8:23 PM IST, with a picture of Ask Claude on a person's page: "Add a button here that says copy for your own AI agent"; branch `brief-fold-agent-copy`; `artifact/agent-copy.js`, placed by `briefBox` in `artifact/ask.js`).

- The button stands beside "Ask Claude about ...". One press copies a text that stands on its own: who is asking and from which firm, what they want, the rules, and the record between `<records>` tags. A line under the button says what was copied.
- What they want is the question typed in the box, word for word. With an empty box it is a request that fits the person: [The copied request fits the person](#the-copied-request-fits-the-person).
- The record is Ask Claude's own (`record` in `ask-data.js`, up to 120,000 characters), so everything taken out for Claude is taken out here: email addresses, phone numbers, meeting links and passcodes, pay, what the bot marked personal, the titles of private calendar entries. Asked for with `own`, it also leaves out the ids and the word of the lookups, which an outside agent does not have.
- It holds what we said among ourselves about the person, marked internal, as it does for Claude. The rules in the text say that none of it goes into a message to someone outside.
- **Nothing is sent.** The text goes to the clipboard, and where it is pasted is up to the person who pressed. It reads only what that login has already opened. The activity log gets "A record copied for an AI agent", with no name and nothing of what was typed.
- It needs no backend and no API credit, so it works while Ask Claude is out of credit.
- No button on a Do Not Contact record, which has no Ask Claude either, and none in a prospect's demo (`LEFT_OUT`).

*Checked*: 5 unit tests; 14 page checks on made-up data (the text on the clipboard, with and without a question, no address, id or lookup in it, no call to the backend, a browser without the clipboard interface, a phone, a look-only login); the record as it would be copied for 46 people on the live data, looking only: no address, phone number, meeting link or id in any, 119,665 characters at most.

**On `main` since Dec 28, 2026, 15:10 UTC** (`c0ca916`; Hemang: "Sure"), and checked on the live page, looking only.

**Undo**: drop `agent-copy.js` from `refresh.yml`, `.gitignore`, `site/index.html` and `LEFT_OUT`; `ask.js` then draws no button.

## The copied request fits the person

**The copied request fits the person** (Hemang, Dec 28, 2026: "Is this customized?", 8:48 PM IST, with the text as copied for a signed partner; answered with partly, since everybody's was asked the same question; then "Go ahead", 9:17 PM; branch `wrong-priority`; `need` in `artifact/agent-copy.js`).

- With nothing typed, the request follows the page's own next step for that person (`stepFor` in `artifact/search.js`, whose steps now carry a `key`, handed over as `need` by `CC_BRIEF_FACTS`): a reply we owe asks for a draft of it on the same channel; an agreement out for signature, what holds it up; a meeting booked, one page to prepare for it; an expired agreement, whether they still want it; an overdue task or an open promise, what it was and the message that settles it; a note's next step, whose move it is; never met, a first call or a first message; an open deal, what moves it; a while since we met, picking it up again.
- A signed partner with nothing pressing is asked what has come of it (who they introduced, which deals they referred, what they asked of us) and the one thing to raise next.
- Anything else is the first question as it was. A typed question always wins.
- Fixed words, fixed rules: no call to Claude and no credit. The request names days, the channel and the time of a meeting, never anything somebody wrote.
- The line under the button says what the request is about.

*Checked*: 7 unit tests; the page checks of the button, with a meeting booked, a reply owed and a signed partner; worked out for all 5,095 people of the campaigns on the live data of Dec 28, looking only: no gap in any sentence, and every kind above came up but the promise. Nine in ten are the first message or the first call, because that is how many we have never met.

**On `main` since Dec 28, 2026, 17:07 UTC** (`f77f5b2`; Hemang: "Sure"), and checked on the live page, looking only.

**Undo**: `need` out of `agent-copy.js`, and the first question back in `text`.
