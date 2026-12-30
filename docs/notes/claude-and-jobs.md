# Calls to Claude, their cost, and the timer that starts the jobs

Files: `scripts/claude_api.mjs`, `scripts/claude_plan.mjs`, `backend/models.js`, `backend/timer.js`, `jobs/deal-signals.yml`

Tests: `tests/claude-api.test.mjs`, `tests/claude-plan.test.mjs`, `tests/timer.test.mjs`

**How it stands** (Dec 26, 2026)

- Every job calls Claude through `makeClaude` (`scripts/claude_api.mjs`). It always sends an effort and never a `thinking` field, asks once more when an answer is cut off or does not parse, and keeps what was written when the account turns a run down.
- Claude Opus 5.6 writes the meeting briefs and the legal reviews; Claude Sonnet 5.5 does everything else. Prices are in `backend/models.js`.
- A prompt version (`PROMPT_V`, `MERGE_V`) that goes up has everything written again. Say what that costs before doing it: a normal day is about $5, a rewrite of everyone $13 to $25 or more.
- The jobs write through Hemang's Claude Ultra plan first, and API credit is kept for what only it can pay for: Ask Claude, Legal review, Write one now and web searches ("The Claude plan first" below). The secret `CLAUDE_CODE_OAUTH_TOKEN` is set since Dec 24, 2026 and lasts a year: a new one is due before Dec 24, 2027. The repository variable `CLAUDE_FIRST=api` puts credit first again.
- By hand, `deal-signals.yml` runs one `part` alone (messages, deals, missed, calls) and, like `ops-scan.yml`, takes as much of the Claude plan as it gives `until` a set time. See The daily jobs by hand.
- Cloudflare's timer (`backend/timer.js`) starts the jobs, because GitHub starts scheduled runs late or not at all. It needs the token in `REFRESH_GH_TOKEN`.
- The jobs run in the public repository and are written in `jobs/` here. What that means for changing one, and the token they need, is in [The code in a private repository, the jobs in a public one](build-and-lock.md#the-code-in-a-private-repository-the-jobs-in-a-public-one). Their logs are public: counts only.

**Also changed by**

- [Email drafts, what changed](suggested-messages.md#email-drafts-what-changed)
- [Meeting briefs have no word limits](meetings-and-briefs.md#meeting-briefs-have-no-word-limits)
- [Ask Claude looks things up](ask-claude.md#ask-claude-looks-things-up)
- [Data health](page-shell.md#data-health)

Oldest first below; where two entries disagree, the newer one stands.

## Cloudflare's hourly timer

**Cloudflare's hourly timer** (Hemang, Dec 15, 2026: GitHub starts scheduled runs late or not at all; that day TimeStation had never once run on its own schedule and the ops scan ran on schedule once; his answers: all five jobs, GitHub's own schedules kept as a backup; built on branch `cron-preview`).
`backend/timer.js`, run by the Worker's `scheduled` handler on a Cloudflare cron of every 5 minutes (`[triggers]` in `backend/wrangler.toml`).
Each job has a minute a few past GitHub's own slot (`JOBS`, UTC): TimeStation :10, site rebuild :25, ops scan :50, meeting briefs :45 at 00, 11 and 17, daily deal review :45 at 10.
In its slot the timer asks GitHub whether a run of that workflow was created in the last `look` minutes (10, or 25 for the rebuild, which the laptop feed and other jobs also start), by any trigger, and starts one through `workflow_dispatch` on `main` only when none was; a slot is handled once (kv `timer:<workflow>`, the slot's minute).
It needs the secret `REFRESH_GH_TOKEN` (a GitHub token allowed to read and run Actions on this repo, passed to the Worker by `backend/derive.mjs`), the same one that lets a Zoho change start a rebuild; without it the timer records `off: no GitHub token` and nothing is asked of GitHub.
`/health` reports `timer`, the last result per job (when, and started, already running or ran, refused, unreachable); the deploy check requires it and warns when the token is missing.
GitHub's schedules are unchanged, so a job can run twice when GitHub starts its own run late; every workflow has a concurrency group, so two runs queue rather than overlap.
Tests: `tests/timer.test.mjs` (5), one updated in `tests/ask-worker.test.mjs` (430 pass).

**Merged to `main` on Dec 15, 2026 at 14:20 UTC (`a1942d2`; Hemang: "Sure").**
The backend deploy passed every check and `/health` named the new commit with `timer` listed for all five jobs; it read `rebuild: false`, so `REFRESH_GH_TOKEN` was not set yet and the timer records off: no GitHub token until it is added and the backend workflow is run again.

**The token was added on Dec 15, 2026** (a fine-grained token on Himanshu's account named Dashboard timer, the Dashboard repo only, Actions read and write, expiring Dec 14, 2027; filled in from his browser, generated and pasted by him) and the backend was run again at 17:31 UTC (`/health` read `rebuild: true`).
The first slots after it worked: meeting briefs started at 17:45 UTC and the hourly scan at 17:50 UTC, both by the timer, with GitHub's own schedule starting neither.
Renew the token before Dec 14, 2027, or the timer and the rebuild after a Zoho change stop.

## Claude Opus 5.6, email drafts, briefs and lookups

**Claude Opus 5.6, email drafts, briefs and lookups** (Hemang, Dec 23, 2026, after a review of every prompt and call against Anthropic's guide for Claude Opus 5.6; his words: "Do 1-5", "Meeting breif should not have word limits", "Ask claude I think does not get the full context when I ask it anything", "I want you to focus especially on email drafts and how those should and can be improved"; built on branch `opus-5-6-preview`).

**Supersedes** what the older entries say about these four: the retry with the thinking off, `ASK_PRICE_IN` and `ASK_PRICE_OUT`, `personPack`'s 90,000 characters, the word counts in the meeting brief prompt, `PROMPT_V` d4 and the cautions under every draft.

*Parts of it kept elsewhere: [Email drafts, what was wrong](suggested-messages.md#email-drafts-what-was-wrong); [Email drafts, what changed](suggested-messages.md#email-drafts-what-changed); [Meeting briefs have no word limits](meetings-and-briefs.md#meeting-briefs-have-no-word-limits); [Ask Claude looks things up](ask-claude.md#ask-claude-looks-things-up); [Ask Claude, checked on the live data, Dec 23, 2026](ask-claude.md#ask-claude-checked-on-the-live-data-dec-23-2026).*

## Calls to Claude

**Calls to Claude.** `backend/models.js` holds what each model costs (in, out, cache writes and reads, web search; an unknown model is costed at the dearest price Anthropic lists, so the $50 month can only stop early), what a request cost, and how a refusal or a model the account cannot use looks.
`scripts/claude_api.mjs` (`makeClaude`, tests `tests/claude-api.test.mjs`) is the one way every daily job calls Claude: effort always sent, never a `thinking` field (Opus 5.6 refuses one that switches thinking off, which is what the old retry did), an answer that ran out of room asked for again at low effort with twice the limit, one that does not parse asked for once more, a refusal named as one and never read as an empty answer, a key or credit problem stopping the run, and a model the account cannot use replaced by the fallback for the rest of the run and said so.
Run rows carry `spend` (calls, asked again, refused, tokens, dollars); log lines carry tokens only, since the Actions logs are public.

**Models**: Legal review (`LEGAL_MODEL`) and the meeting briefs (`MEET_BRIEFS_MODEL`) are on `claude-opus-5-6` with Sonnet 5.5 behind them; everything else stays on `claude-sonnet-5-5`.

**Opus 5.6 needs 30 days of data retention on the Anthropic account**; without it both fall back to Sonnet 5.5 and say so.
Efforts and limits: Ask Claude draft 8,000 at low, person and screen 16,000 at medium; Legal review 40,000 at medium and asked for every finding in full; briefs 32,000 at medium; drafts 9,000, deal review 12,000 and 8,000, missed follow-ups 6,000, all at medium; call scoring 6,000, research 8,000 and the hourly scan 10,000 at low.

- **Not known until it runs for real** (written before the merge; the first runs are at the end of this entry): no new prompt has met the real API or a real person, because the keys live only in GitHub; read the first drafts and briefs before trusting them, and measure the drafts again with the counts above.
  Estimates, not measurements: 4 to 5 cents a draft, so about $2 on the first run, $45 to $55 on the second and about $8 a day after; about 20 cents a brief; 10 to 20 cents for a question with lookups (about 5 before), so the $50 month covers some 250 to 400 of them.
- **Tests**: 603 unit tests pass; outside the repo, `/tmp/zc/t-ask.cjs` (31) and `t-ask2.cjs` (18) on the locked synthetic build with the real Worker code and a stand-in for Claude that asks for lookups (`SE=1 MD=1 MS=1 FEED=1 bash rebuild.sh lock`; they replace `/tmp/ak`), the five daily jobs against stand-in APIs, and every earlier page suite giving what `main` gives at the same hour.
  The standalone demo answers the three new My day questions and no longer prints undefined for a deal's name.
- **Merged to `main` on Dec 23, 2026 at 11:34 UTC (`9d9820a`; Hemang: "Sure")**; the backend deploy, the site build and the leak guard passed, and `/health` names Opus 5.6 for Legal review.
  **First real run of the drafts** (the daily job started by hand the same minute): 1,098 people, 40 written (24 email, 12 LinkedIn, 4 WhatsApp), none failed, 10 sent back once with their faults and none left with one, 51 model calls, $1.40, about 3.5 cents a draft, so the other 1,058 would be about $37 and not the $45 to $55 estimated.
  **First real run of the briefs** (its own schedule, 11:45 UTC): 19 written on Opus 5.6 with no fallback, so **the account can use it and the 30-day data retention question is settled**, none failed, $5.21, about 27 cents each; with no word limits a brief runs 2,236 words at the median where the ones before ran 717, the part The brief about 750 against 290.
  Two were read in full (not checked line by line against their records): specific, open about what is not on record, and clear on what has to be settled before the meeting.
  What reading the 40 drafts showed is the next entry.

## A run the Claude account turns down keeps its work

**A run the Claude account turns down keeps its work** (Dec 23, 2026, same branch).
The credit ran out at 17:38 UTC, two and a half minutes into the daily drafts, and everything that run had written and paid for was lost, because a job saved only at its end and a credit problem ended it on the spot.
`makeClaude` now ends a run only when nothing was ever answered (`onFatal`, once no request is on its way any more).
With something to keep it stops asking (`claude.stopped`: credit, limit, key or access; every later call fails at once, unsent), and the drafts, the deal review, the missed follow-ups and the briefs write out what they have, publish it, and leave the rest waiting, never counted as failed.
The hourly scan always goes out: every piece keeps its last answer, Jira and the deals are read as usual.
The run row says why (`spend.stopped`).

- **Data health** says it: a job stopped partway is behind however recent it is, with the reason; when the newest job that asked Claude anything was turned down, the pill reads Claude is out of credit (at its spend limit, refused the key) and the list opens on what to do.
  The hourly scan is a source of its own (behind after 3 hours).
  An hour in which it had nothing to read says nothing about the account.
- What a day costs, from the run rows of Dec 23: about 3.5 cents a draft, 27 cents a brief, 12 cents each for the deal review and the missed follow-ups, and a few cents for the scan.
  Ask Claude and Legal review have a key of their own but share the account, so they stop with it.
- **First live run with it** (the hourly scan of 19:50 UTC on Dec 23, 2026, the account still out of credit): four requests turned down, the run ended as a success with the reason in its log, every task, finance and legal item stayed published, and the next site build showed Claude is out of credit top right.
- Tests for this branch: 709 unit tests pass (`one-person` is new; `claude-api`, `fn-drafts-job`, `health`, `lock-site`, `follow-rank` and `feed-derive` gained cases); the briefs, the missed follow-ups, the deal review and the scan were run against stand-in APIs that run out of credit after none, some and all of their requests; the page suites outside the repo give what `main` gives at the same hour.

## When API credit runs out

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**When API credit runs out** (Hemang: "so that … us running out of credits does not happen again"; `scripts/claude_plan.mjs`, `claude_api.mjs`): with the optional secret `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`, one year) a run turned down for credit or the spend limit goes on through `claude -p` on the team's Claude plan, each run with a share (`planMax`: drafts 80, deal review 40, missed follow-ups 40, briefs 30, call scores 10, the hourly scan 10 and 2 reviews).
The API is always asked first.
No tools, no settings, no session kept, a home that is deleted, and none of the job's other secrets.
Web searches (company lookups in briefs, the weekly sales research) wait for credit, and so do Ask Claude, Legal review and Write one now.
Data health says which.
`cf-check.yml` by hand says whether the token works.

**On a Pro, Max or Ultra plan what Claude Code is sent may be used for training while Help improve our AI models is on in that account's privacy settings: it has to be off before the token goes in.**

**The token is in since Dec 24, 2026, 1:20 PM IST** (Hemang, made on his Ultra plan, with Help improve our AI models off, seen in his screenshot).
`cf-check.yml` says it works.
The first run on it, that hour's scan: 10 answers, 29,000 tokens read and 3,000 written, none failed, 50 pieces left for the runs after it at 10 an hour.
No laptop has to be on for it: the jobs and the token are on GitHub.
Only the bot's history comes from Hemang's laptop, at about 6 minutes past each hour (IST) while it is on, so a run reads what was last sent.

**The first daily run on it** (Dec 24, 2026, 4:15 PM IST, on `main`): done in three and a half minutes with 63 answers through the plan, 59 of them for 46 messages and 4 for missed follow-ups, about 900,000 tokens read, none failed and none left waiting.
The deal review and the call scores had nothing new to read.
The weekly sales research stopped for lack of credit, as expected, and kept its last copy.
The site was rebuilt after it.

## The daily jobs by hand

**The daily jobs by hand, one part at a time, with as much of the plan as it gives until a set time** (Hemang, Dec 24, 2026, 1:22 PM IST: "draft as many messages as you can right now. My usage limit will be resetting at … 2:30 IST. And before that, I would like for you to draft any and all messages that you can", then "not just drafts, anything else that is required, you can go ahead and use it"; built on branch `plan-by-hand`, merged that day at about 8:10 PM IST).
The share each run has of the plan (80 answers for messages) is right for a scheduled run and far too small for this.

- `deal-signals.yml` takes two inputs when it is started by hand: `part` (messages, deals, missed or calls; empty is all of them, as every day) and `until` (a time, ISO).
  With `until` the run's caps go up, messages are written ten at a time, and nothing new is started once that time has come: what is on its way finishes and the rest waits for the next run.
  Parts run side by side, each in its own concurrency group.
  `ops-scan.yml` takes `until` too.
- In code: `CLAUDE_PLAN_MAX` and `CLAUDE_PLAN_UNTIL` (`claude_api.mjs`), `CLAUDE_PLAN_PARALLEL` (`claude_plan.mjs`, 4 when not set).
  An answer that says too many requests without naming a limit is only crowded, and is asked again after a longer wait; one that names the limit ends the run and keeps its work.
- A run started without either input is what it was.
- **A run from a branch writes to the same place as `main`.** The branch had read some histories better and written those messages again; the daily run on `main` two hours later read them the old way, took the messages for out of date and wrote 46 of them again by the old rules, and one person the branch had found was off the list.
  So a branch that changes how a history is read is merged before the next 4:15 PM IST run, or the messages are run once more after the merge.

*Started like this:* `gh workflow run deal-signals.yml -R True-Lean-Solutions/dashboard --ref main -f part=messages -f until=2026-12-24T08:56:30Z`

**What ran that afternoon**, all on the plan, with nothing left waiting and nothing failed: the hourly scan's 50 pieces, briefs for the 15 people with a meeting from Dec 22 to 31 (14 written), 99 people read for missed follow-ups, 394 records in the deal review, 5 calls scored, and the messages (see [Everyone's message written in one afternoon](suggested-messages.md#everyones-message-written-in-one-afternoon)).
The largest run, 1,019 answers in nine minutes with 7.8 million tokens read, never met the plan's limit, so the 80 answers a day the messages have on `main` are a choice and not what the plan allows.
Web searches still waited for credit (company lookups in the briefs, the weekly sales research).

*To undo:* take the two inputs and the lines that read them out of the two workflows; the three settings do nothing when they are not set.

## What the Claude API costs

*Part of [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it).*

**What the Claude API costs** (the Console's own figures, Dec 7 to 23, 2026): $200.66, all but about $2 of it the daily and hourly jobs.
A quiet day cost $1.70 to $7.40; the nine days on which everyone's message was written again after a change of instructions, or a new job read its backlog, cost $13 to $25 each.
The account gets $200 of credit a month with the Claude plan, spent in those 17 days; the next comes when the plan renews at the end of the month.
So a change to `PROMPT_V` is a cost: say what it will be before making one.

## The Claude plan first

**The Claude plan first** (Hemang, Dec 24, 2026, 10:53 PM IST: "Sure", to "I can switch them to use your Claude plan first and keep the credit for Ask Claude and Legal review"; branch `wishes-ways`). It started with his question that evening, "What happened to the Claude Code connection?": Ask Claude had answered "The Claude account has reached its spend limit", though the plan's token had been in since the afternoon.

**On `main` since Dec 24, 2026, 11:15 PM IST** (Hemang: "Yes").

*Why the token does not help Ask Claude.* The token works through Claude Code, a program, and the jobs run on GitHub, where a program can run. Ask Claude, Write one now and Legal review answer from the Worker at Cloudflare, which can only call the API, and the API takes credit.

*The rule* (`scripts/claude_api.mjs`): with the token there, a job asks the plan and never the API, however much credit there is.

- A request that searches the web (company lookups in briefs, the weekly sales research) goes to the API. Without credit it alone waits.
- At the plan's own limit the run stops, keeps what it has, and the rest waits for the next run. Credit is not touched.
- Only when the plan cannot be used at all, because the token is refused or Claude Code does not start, does the run go on with credit. The run row says so (`spend.off`) and the pill reads Jobs are using API credit.
- `planMax`, the share a run had while the plan stood in for credit, no longer binds; each job's own limit does (`RUN_SHARE` 600 is a backstop).
- The sales research takes 4 topics a run instead of 10 (`COACH_MAX_CALLS`): still each topic once a week, in smaller bites, since it is now the largest user of credit (about 22 cents a topic).

*Knowing that credit is out.* The jobs no longer notice. The hourly scan asks the API for one word (`claude.credit()`) and its run row carries the answer (`ops_run.credit`: ok, credit, limit, key, access).

- The pill, top right, reads API credit is out, and the list says that only the buttons wait. It clears within the hour after credit is added.
- Ask Claude says it above the box before a question is typed, for as long as the answer is less than two hours old. It never blocks the question.
- An older row that says credit is out no longer counts once the API itself has said otherwise.

*The words were wrong.* The backend called every credit problem a spend limit. Out of credit and at the monthly limit are now told apart (`unpaid` in `backend/models.js`), each with where in the Claude Console it is put right.

*What the new words broke.* The check after a backend deploy knows an account that cannot pay by those very words, and it still looked for the old ones. So the deploy of this merge was marked as failed at 11:14 PM IST, though the Worker was live and right: the page showed the new words, and wrong logins and wrong job proofs were refused when tried by hand. The check now knows both sentences, and a test (`tests/claude-api.test.mjs`) reads the workflow, so the two cannot drift apart again (branch `deploy-check`, on `main` since Dec 24, 2026, 11:25 PM IST; Hemang: "Sure").

*What it means for the plan*: a normal day of jobs is roughly 2 to 3 million tokens read and 0.3 million written, about what writing everybody's Christmas wishes again took. Credit goes from about $5 a day to about $1, for web searches, plus what the buttons use.

*Checked*: six new cases for the client (the plan first, a web search, the plan's limit, a refused token, both gone, the one-word check), Data health with old and new rows side by side, and the errors told apart, all against stand-ins; and one real run of the hourly scan from the branch, whose row read `first` and `credit: credit` on the live page. On `main` the first scheduled run, the meeting briefs at 11:16 PM IST that night, wrote 5 briefs on the plan (200,000 tokens read, 47,000 written) and left the company lookups for when there is credit. **Not known until it runs**: how the first full day fits beside Hemang's own use of the plan. When the plan is at its limit at 4:15 PM IST, the run GitHub starts later that evening goes on from there.

*Undo*: set the repository variable `CLAUDE_FIRST` to `api`; nothing has to be deployed.

**Supersedes** "The API is always asked first" and the shares under When API credit runs out.

## What a day on the Claude plan uses

**What a day on the Claude plan uses** (measured on Dec 26, 2026 from the logs of Dec 25, the first whole day on the plan; Hemang had asked "can you take a look at how we can improve the system to be more efficient?").

| Job | Runs | Tokens read | Tokens written |
|---|---|---|---|
| Suggested messages, 4:15 PM IST | 1 | 1,300,000 | 173,000 |
| Suggested messages, the second start at 10:53 PM IST | 1 | 953,000 | 96,000 |
| Meeting briefs | several | 513,000 | 115,000 |
| Wishes, 41 of them | 1 | 209,000 | 48,000 |
| Possible deals, missed follow-ups, scored calls | 1 | 200,000 | 8,000 |
| The hourly scan, in an hour with nothing new | 24 | 0 | 0 |

- **The messages are two thirds of it**, and most of those were written for two reasons that are now gone: see [Two reasons messages were written twice](suggested-messages.md#two-reasons-messages-were-written-twice).
- The daily job took 9 minutes 48 seconds, side by side already. More of it at once would save minutes nobody waits for, and use the same tokens.
- GitHub's own schedule starts some jobs a second time on purpose, for the day Cloudflare's timer fails. A second start costs little once it writes only what is new.
- Anthropic counts plan usage at half from Dec 21, 2026 to Jan 3, 2027, 4 PM Pacific time (5:30 AM IST on Jan 4), for the weekly limit too. It does not cover the API or credits ([Holiday 2026 usage promotion](https://support.claude.com/en/articles/19096155)), and its page does not say whether jobs started by a program count.
