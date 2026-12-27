# Sales process

Files: `artifact/gaps.js`, `artifact/gaps-rules.js`, `artifact/gaps.css`, `scripts/coach_research.mjs`, `scripts/call_scores.mjs`, `scripts/coach_lib.mjs`

Tests: `tests/gaps-rules.test.mjs`

**How it stands** (Dec 24, 2026)

- It counts nothing itself: each stage is read from the card that already counts it.
- The constraint is the stage furthest below its target that still has people waiting in front of it.
- Research keeps only what a person's own page, a recognized publication, published research or a sales training firm says, with a link, at most two points from any one voice. It is given the topic only, never a record of ours.
- A yes on a scored call stands only with the sentence from the transcript that shows it.
- The research takes at most 4 topics a run since Dec 24, 2026 (it was 10), because it is what uses API credit most ([The Claude plan first](claude-and-jobs.md#the-claude-plan-first)). Each topic is still looked up once a week.
- It needs a login that holds all the data, and is locked in the demo.

**Also changed by**

- [Who we spoke with recently](who-we-spoke-with.md#who-we-spoke-with-recently)
- [The 90-day sales campaign tracker](deals-and-targets.md#the-90-day-sales-campaign-tracker)

Oldest first below; where two entries disagree, the newer one stands.

## Sales process tab: where the sale is held back, and what to do about it

**Sales process tab: where the sale is held back, and what to do about it** (Hemang, Dec 16, 2026: a tab that says where the team falls short in its end-to-end sales process and gives suggestions from that and from what sales leaders "like Hormozi and others" say; his answers the same day: the B2B partner chain through client deals plus Founder Network and ICP as chains of their own; the advice should not rely on a fixed few voices, "it should go out and research (Research can be weekly)"; both our own trailing weeks and outside benchmarks; team-level gaps are the point; score recorded calls now; a free hand on the look; built on branch `sales-process-preview`; live since Dec 16, 2026, see the end of this entry).
`artifact/gaps-rules.js` (pure, `window.CC_GAPS`, `module.exports`; `tests/gaps-rules.test.mjs`, 15), `artifact/gaps.js` and `gaps.css` (the view), `scripts/coach_research.mjs`, `scripts/call_scores.mjs` and `scripts/coach_lib.mjs` (the two jobs).

**Public passcode-locked site only**; copied into `site/` by the workflow (gitignored there), scripts after `missed.js`, stylesheet in the `#gaps` section; tab `gaps` ("Sales process") right after Overview, root `#gp-root`.
It is not in `TAB_PARTS`, so it needs a login that holds all the data, and a login with an explicit tab list (Shruti) does not see it until it is ticked on the Logins screen.

**No rule of its own for counting**: each stage is read from the card that already counts it, so a number here is that card's number.
`spoke.js` gained `CC_SPOKE.series()` (the people behind each tracked day: follow-ups, new two-way conversations, meetings, from the same functions its cards use) for this.

**Three chains** (`chainB2B`, `chainFN`, `chainICP`), each a list of stages in order.

*B2B partners*: Prospects added (`b2b_added_rows` that count; 50 a month), Requests sent and Connected (`p3_events`, the day LI Connect became Requested or Connected; no target), Followed up and New two-way (`CC_SPOKE.series()`; 10 and 2 a tracked day), Meetings held (`mt3_meetings` held; 3 a tracked day), Agreements sent and Partners signed (`agreements`, referral agreements by sent and completed day; no target), Referred deals and Deals closed (`rb_rows` referred and not Founder Network, against the 90-day card's Referral Business track in `c90`: 15 logged, 3 closed).

*Founder Network* (from `CC_FN_DAY.model()`, one person once a week as Founder Network Today counts): People written to, Two-way, Meetings held, Introductions against `SET.weekGoals` 40 / 15 / 8 / 2, then Client deals and Deals closed against the `c90` Founder Network track (8 and 3); its weeks are read from the bot's full history, fetched the first time that chain is shown.

*ICP prospecting*: the `funnel` calc's ICP totals (accounts, executives found, connected, meetings, met four times, open deals, closed) paced against the 2026 tracker by the share of the year gone, because the CRM keeps no dated history for most of those steps; the chain says so.

**How a stage is judged** (`flowStatus`, `paceStatus`): with a target of our own, over the last `SET.att` = 4 finished weeks (on target at 100%, close at 80%, short below; the running week never judged, a week the follow-up log has not been written up for left out, a week with no tracked day not judged); with no target, the last two finished weeks beside the six before (below 75% falling, above 125% rising); fewer than `SET.minN` = 8 on record is too few to judge and no rate is given; a count with no target and no dated history reads No target set.

**The constraint** (`constraintOf`): the stage furthest below its target that still has people waiting in front of it (`ahead`: for example connected partners in front of Followed up, signed partners in front of Referred deals).
A stage with less than `SET.starveWeeks` = 2 weeks of its target waiting, or, where it is judged on a whole period, less than half of what it is behind by, is short because the stage before sends too few: it is listed as that, never as the constraint.
When every short stage is starved the first one is named; when nothing is short, the stage that fell furthest against our own weeks; else none.

**The page**: the line (one length of pipe per stage, its bore the stage against its target, a dashed outline for the target, the constraint drawn solid under a Held back here flag; every stage prints its state in words, so color only repeats it), the verdict sentence (`verdictOf`), and a panel for the stage picked (the constraint opens by itself): against the target, against our own weeks, the rate from the stage before (`conv`, same finished weeks), our own rate where one exists, who is waiting in front of it, an outside figure when the research found one, weekly bars with the judged weeks dark and the target dashed, the split by CRM owner, and the records behind it (a name opens the brief).

**What to do about it**: Start here (a sentence from our own records with a button to the card that holds the list), What we already decided (`HOUSE`: the team's own rules by weak point, always first), What the weekly research found.

**Work sitting** (`leaks`): replies waiting on us, never written to, met with nothing booked since, agreements out or expired, signed partners with no referral, deals not updated in 14 days or with no Amount, and for Founder Network what its own page lists (we owe, past the contact window, needs voiced with no deal); each number opens its list and can turn the advice to itself.

**On the call**: see the call scoring below.
One line on My day (`#md-gaps`, under Path to target) names each campaign's constraint with a button to the tab.
Ask Claude on the tab gets `CC_GAPS_VIEW.text()`: every stage in words, the work sitting and the call figures, no address or number.
Data health lists both jobs.
Locked in the demo (always, `LOCKED.gaps`; its scripts left out of the standalone build), and the My day line never shows there.

**The weekly research** (`scripts/coach_research.mjs`, a step of `deal-signals.yml`): for each weak point in `SYMPTOMS` (25, each tied to a stage or a rubric item) Claude searches the web for what established sales practitioners and published sales research teach about it; the prompt names no fixed list beyond `COACH_VOICES` (default Alex Hormozi, whom Hemang named), and the model is **given the topic only, never a record of ours**.
What is kept is decided in code (`cleanPrinciple`, `cleanBench`, `mergeLibrary`): a point only when its URL is one the search returned in that call; the source's title as the search returned it; a person's name on screen only when that title or address carries it (`named`); nothing that quotes more than 14 words; an outside figure only as a range a returned page states, for one of six measures (`BENCH`), and it never colors a stage.
A weak point is due when never researched or last researched `COACH_EVERY_DAYS` = 7 or more days ago; at most `COACH_MAX_CALLS` = 10 a run, so the list fills over about three days and then costs a few calls a day; 8 points a weak point are kept, the newest.

**Call scoring** (`scripts/call_scores.mjs`, the same workflow): every Fireflies call in the Chief of Staff feed from the last 60 days with one to six people outside the team, 8 minutes or longer, not titled as an interview or a team meeting, is read once (`CALL_SCORES_MAX_CALLS` = 30 a run, newest first).
Claude says what kind of call it was and answers six yes-or-no questions (opened on them, they named a problem, what it costs or who decides, a clear ask, a next step with a day, a hesitation answered), each yes with the sentence that shows it.
`scoreCall` does the rest: a yes stands only when its sentence is in the transcript on the side it belongs to, otherwise the item is Not judged; our share of the talking (at most 55%) and our questions (one per five minutes, at least five) are counted from the speaker labels (`parseTranscript`), and are Not judged when the transcript has none; the score is the share of judged items met, out of 10, and needs four judged items; internal, delivery and other calls are labeled and never scored.
Transcripts go to the model with links, addresses and numbers removed.
The page shows the last 45 days: each rubric item's met-of-judged, the weakest named only with 5 or more judged calls, and each call with its items and sentences.
Both lists are sealed together as `coach.sealed.json` (datasets `coach_library`, `call_scores`) on the orphan `coach-snapshot` branch, in `refresh.yml`'s sealed loop and leftover check and in `DS_DEFAULTS`; they are in the whole data only, never in a role part.

**Checked on the live data** (Dec 15, 2026, evening Central; the branch's files evaluated inside the live page in Chrome, read-only, nothing saved): B2B is held back at Referred deals, 1 against 7.4 expected by today with 14 signed partners in front of it (1 of 14 has referred a client deal), while Prospects added (54 a week against 11.5), Followed up (117 against 50) and New two-way (16.5 against 10) are on target and Meetings held is short (11 a week against 15); Founder Network is held back at Deals closed, 0 against 1.5 expected with 15 open deals, with every weekly stage short of Founder Network Today's own goals (people written to 16 against 40); ICP is held back at Meetings, 1 against 287 expected with 183 connected executives never met.
Work sitting on B2B: 16 replies waiting, 222 partners never written to, 26 met with nothing booked, 5 agreements out, 8 expired, 13 signed partners with no referral.
Working it out takes about 90 ms once Founder Network's own model exists.

**Not run yet**: neither job has called the real API or seen a real transcript (both need `main` and the secrets), so the library and the call card are empty until the first daily run after a merge; whether the feed's transcripts carry speaker names the parser can read is not known, and the job's log line says how many did.
Cost is an estimate, not a measurement: about a dollar a run for the first three days, then a few dollars a week.
The weekly goals for Founder Network are the ones its own page flags as starting assumptions.
Tests: `tests/gaps-rules.test.mjs` (15; 469 pass in all); outside the repo, `/tmp/gp` (the made-up firm from `demo/world.js` as an unlocked build with a synthetic library and scored calls: 34 Playwright assertions, plus the empty state, light and dark) and `/tmp/cs` (both jobs against a stand-in API on sealed synthetic inputs: an invented sentence and a page the search never returned are dropped, a second run makes no call, no address or number is sent).

**Merged to `main` on Dec 16, 2026 at 16:02 UTC (`a85bf8a`; Hemang: "Sure").**
The site build and the leak guard passed, and the tab was checked on the live page (Chrome, a remembered device signed in as Himanshu, read-only): it sits after Overview, the three campaigns are held back where they were on Dec 15 (B2B at Referred deals, now 1 against 7.6 expected; Founder Network at Deals closed; ICP at Meetings), and the My day line shows once My day is opened.

**The first real run of both jobs** (the daily job started by hand at 16:04 UTC, four and a half minutes in all).
Call scoring found 114 recorded calls with someone outside the team in the last 60 days, 109 of them with speaker names the parser could read; it read 29 (84 wait for later runs, and 1 reply that could not be parsed is tried again), with 30 model calls; 19 were sales calls (17 partner, 1 discovery, 1 follow-up) and all 19 were scored, 5.4 of 10 on average.
Met of judged: opened on their situation 3 of 14, they named a problem 15 of 17, what it costs or who decides 9 of 19, our share of the talking 13 of 13, questions 5 of 13, a clear ask 4 of 8, a next step with a day 5 of 19, a hesitation answered 4 of 5.
Our share of the talking could be measured on 13 of the 19, and that figure has not been checked against a transcript by hand.
The research took 10 of the 25 weak points, top of the funnel first (prospect volume through how a call opens), with 10 model calls and 21 searches, and kept 48 points and 3 outside figures; the other 15, among them the weak points behind B2B's and Founder Network's constraints (`partner.activate`, `close.rate`), come with the next two daily runs, so until then the block under those constraints says they have not been researched.
31 of the 48 points carry a name: about 9 are Alex Hormozi's, most of them through someone else's summary of his books, 2 are Sandler's, and many of the rest are sales-tool vendors' own blogs, as are the sources of the three outside figures.
The guard keeps a point honest about where it came from; it does not judge how good the source is.

**Found live and fixed** (branch `sales-process-open-stage`, `3aad1a1`): the panel under the line opened on Prospects added, not on the constraint, because the tab first draws before all the data has arrived and the stage it opened then was kept.
The open stage now follows the constraint until a stage is picked or closed by hand (`st.auto`).
The verdict, the flag on the line and the My day line were right throughout.
Tests: `/tmp/gp/t-open.cjs` (6, one failing on the old code), with the tab's own suite rerun (34).

**Merged to `main` on Dec 16, 2026 at 16:39 UTC (`d7d2525`; Hemang: "Okay")**; the site build and the leak guard passed, and on the live page (Chrome, a remembered device signed in as Himanshu, read-only) the panel read Prospects added for the first seconds, while only part of the data had arrived, and then moved by itself to Referred deals, the constraint (1 against 7.6 expected by today, 15 signed partners in front of it).

## Sales research: which sources are kept

**Sales research: which sources are kept** (Hemang, Dec 16, 2026, "Okay" to building a tighter source rule after the first real run; built on branch `sales-research-sources`; live since Dec 16, 2026, see the end of this entry).

**Supersedes, for which pages are kept, the research paragraph of the Sales process entry**; everything else there stands (the URL must be one the search returned in that call, the title is the search's, no copied passage, a figure never colors a stage).
Why: the first run kept any page the search returned.

**Measured on the live library that day** (the rule's lists evaluated inside the live page, read-only): of 48 points, 2 are from a kind of source the rule keeps (a sales training firm's own site and one business-publication article) and none of the 3 outside figures is; 15 of the 48 were attributed to Alex Hormozi and 14 of those sit on someone else's site (book-summary sites, podcast transcript sites, an episode address that names nobody); 4 more sit on a site under the author's own name and would be kept on a new run.

**The rule** (`SET.srcRule` = 2; `sourceKind`, `ownPage`, `personOf`, `keepStored`, `researchAge` in `artifact/gaps-rules.js`, pure and tested): what kind a page is comes from its address alone, https only, checked against fixed lists by exact host or a subdomain of it: `PUBLICATIONS` → `pub` (Harvard Business Review, MIT Sloan Management Review, Forbes, Inc., Entrepreneur, Fast Company, Fortune, WSJ, FT, The Economist, Bloomberg, NYT, strategy+business; a pay-to-publish or sponsored section, `PAID`, is not the publication), `RESEARCH` → `research` (the large advisory and research firms, journal hosts, and any `.edu`, `.edu.xx` or `.ac.xx` host), `TRAINERS` → `trainer` (Sandler, RAIN Group, Richardson, Challenger, Korn Ferry, Miller Heiman, Huthwaite, Corporate Visions, Force Management, Winning by Design, Dale Carnegie), `VENDOR_STUDIES` → `vstudy` (Gong, HubSpot, Salesforce, LinkedIn's business site).
A point is kept from `pub`, `research`, `trainer` or `own`; an outside figure from `pub`, `research`, `trainer` or `vstudy`, the last shown as a vendor's own study.

**A named person's own page (`own`) needs two things to agree**: the model labels the point `kind: "own"` with `person: true`, and the address is theirs: the last name is in the site's host (the first name too when the last name is under six letters, so Ross is not found inside crossbeam), or the host is listed for them in `OWN_HOSTS` (acquisition.com Alex Hormozi, blackswanltd.com Chris Voss, thesalesblog.com Anthony Iannarino, salesgravy.com Jeb Blount; each checked on the site itself), or it is their own account on a platform where people publish (`handleOf`: a YouTube channel, a LinkedIn profile or post, an X account, a Medium account, an Apple Podcasts show; never a single video or an article about them).
`personOf` reads a person as two or three plain words with none of a firm's words in it (`NOT_A_NAME`: sales, solutions, labs, agency, training, group, republic and the like), so a two-word firm on its own domain is not a person.
Dropped whatever the model calls them: a sales tool's or an agency's own blog, someone else's summary of a practitioner's book, forums, and any host on no list.

**What was already held is judged again** (`keepStored`): a row stamped under this rule (`rv`, with `src.kind`) stands; a row from before it has no word from the model on whose page it is, so it is kept only by address (a listed host, or a listed own site whose person it names) and otherwise leaves.
`mergeLibrary` and the page both apply it, so the page stops showing the old rows as soon as the code deploys, before the job runs again, and the job's first run drops them from the sealed file (`dropped` on the run row).
A topic researched under an older rule is due again at once (`researchAge`; `sym` rows carry `rv`), so all 25 are due, 10 a run.

**The job** (`scripts/coach_research.mjs`): the prompt names the kept kinds, the listed own sites, what is not kept, and tells the model to aim its searches (a practitioner's name, a publication's name, the word research) and that an empty list is a valid answer; each point is asked for with `kind` and `person`; `COACH_SEARCHES` goes from 4 to 6 a topic; the run row and the log line add how many points were offered, how many cited a returned page of a kind not kept (`off_rule`), how many held rows left, and the library by kind of source.

**The page** (`gaps.js`): each source reads name (when it is their own page or the page carries it), title, site, then its kind in words (their own page, publication, research, sales training firm; a vendor's own study on a figure), then when it was found; the fine print and How this is worked out state the rule; the empty state says which of three it is: never run, not reached yet under this rule, or looked on a day and found nothing from a source it keeps.

**Limits, said to Hemang**: what the real search returns under this rule is not known until the job runs from `main` with its secrets, and a topic may come back with nothing; the lists are fixed in code and a good publication that is not on them is dropped until it is added; a person's own page is as good as that person, and the rule does not judge whether they are worth listening to; a two-word firm whose words are not in `NOT_A_NAME` would pass as a person on its own domain only if the model also called it one; a podcast episode or video address that does not name its owner is dropped even when it is the practitioner's own; right after a merge the tab shows the 2 surviving points until the research has been through the topics again.
Tests: 4 added and 2 rewritten in `tests/gaps-rules.test.mjs` (473 pass in all); outside the repo, `/tmp/cs` (the real job against a stand-in API, starting from a library left by the first rule: 4 of 6 held rows leave, all 25 topics are due though researched that day, 3 of 8 offered points are kept per topic, a figure from a listed vendor's study is kept and one from another vendor's blog is not, the next day nothing is due, no record of ours is sent) and `/tmp/gp/t-src.cjs` (17 Playwright assertions on the made-up firm: kind labels, old-rule rows gone, the three empty states), with the tab's earlier suites rerun unchanged (34, 6, and 4 on the empty build).

**Merged to `main` on Dec 16, 2026 at 18:04 UTC (`dc9f98b`; Hemang: "OKay")**; the site build and the leak guard passed.

**The first real run under the rule** (the daily job started by hand at 18:06 UTC): all 25 weak points were due and the first 10 in the list's order were taken, the same top-of-funnel 10 as the first run, so the weak points behind B2B's and Founder Network's constraints (`partner.activate`, `close.rate`) still have nothing and come with the next two daily runs; 10 model calls, 38 searches, none failed.
The model offered 30 items and 28 were kept (2 cited a returned page of a kind not kept); 49 of the 51 rows held before left, so the library is 29 points and 1 outside figure.
By kind: 23 a person's own page, 4 a sales training firm's, 2 a publication's, 1 a vendor's own study.

**What the run showed, said to Hemang: all 23 own pages are from two people, 12 from Jeb Blount's site and 11 from Anthony Iannarino's**, both among the four sites the prompt names, and none is from Alex Hormozi's or Chris Voss's; the one point that names Hormozi is the Forbes article held from the first run.
Naming the listed sites in the prompt sent the research to them, which is the opposite of his answer that it should not lean on a fixed few voices; no page under a person's own name off that list and no channel or profile was kept.
The one outside figure (booked meetings that take place, 81 to 85%) was worked out from a no-show range the page states, and its note says so.
On the live page (Chrome, a remembered device signed in as Himanshu, read-only): the tab runs rule 2, the sealed file holds exactly the 30 rows shown, each source reads its kind, the figure reads a vendor's own study, and the constraint's block says the research has not reached that topic yet.
The same run's call scoring read 28 more calls (2 replies not readable, tried again next run): 57 read, 33 sales calls scored, 5.6 of 10 on average, 56 waiting.

## Sales research: no one voice fills a weak point

**Sales research: no one voice fills a weak point** (built Dec 16, 2026 on branch `sales-research-variety` after the first real run under the source rule; live since Dec 16, 2026, see the end of this entry).
Why: that run kept 23 of its 29 points from two people's sites, both among the four the prompt named as places to search, which is the opposite of his answer that the research should not lean on a fixed few voices; and it researched the same ten top-of-funnel topics as the run before, because every topic was equally due and the list's order decided.

**Three changes**, rules pure and tested in `artifact/gaps-rules.js`.
(1) **The prompt names no place to look** (`scripts/coach_research.mjs`): the listed own sites are given only as addresses that count as that person's page ("a list of addresses, not of who to cite or where to look"); the model is told to think of the several practitioners and researchers best known for the weak point, search for each one's own site, channel or published article, take at most one point from any one person and one from any one site, and aim for three or more; each request lists the voices the weak point already holds, marking a full one "do not cite again".
(2) **A cap per voice** (`voiceOf`, `capVoices`, `shownLibrary`; `SET.perVoice` = 2, `SET.perVoiceRun` = 1): a voice is the person for their own page (their site and their channel are one voice) and the site otherwise (a listed site with its subdomains is one); the library keeps the newest two points a voice for a weak point (`mergeLibrary`), the page shows no more than that (`gaps.js` reads through `shownLibrary`), and a run takes one point a voice and none from a voice the weak point already holds twice (counted as `same_voice` on the `sym` and run rows).
Outside figures are not capped.
(3) **Due order and a version for how the research is asked** (`researchOrder`, `SET.askRule` = 2, stamped as `av` on `sym` rows; `researchAge` needs both `rv` and `av` current): a weak point never researched comes first, then one researched under an older rule (the longest ago first), then the rest; a topic asked the older way is due again at once.
`SET.srcRule` stays 2 and the list of own sites is unchanged.

**What a merge does, measured on the live library that day** (the rules evaluated inside the live page, read-only): the cap hides 4 of the 29 points at once (1 on outreach volume, 2 on cadence, 1 on reply rate), leaving 25, of which the same two people still hold 19 until their topics are researched again; the next run takes ten of the fifteen topics never researched (discovery depth through qualifying, `partner.activate` and `intro.ask` among them), `close.rate` comes with the run after, and the ten already-researched topics are asked again last.

**Limits**: whether the real search returns a wider set of voices is not known until the job runs from `main`; the cap guarantees no more than two points a voice for a weak point, not that other voices exist, so a topic can end up with fewer points; a person publishing under two different names or a site not on a list under two hosts counts as two voices; nothing here helps with Alex Hormozi, whose own material is mostly video on addresses that do not name him, and how to treat him is an open question for Hemang.
Tests: 2 added to `tests/gaps-rules.test.mjs` (475 pass in all); outside the repo, `/tmp/cs` (the real job against a stand-in API: every topic due again, the request names no site to search and carries the who-to-cite rule and the held voices, a weak point holding two points from one voice takes no third and counts it, no address or number of ours sent) and the tab's three page suites rerun unchanged (17, 34, 6).

**Merged to `main` on Dec 16, 2026 at 18:31 UTC (`ef2a62d`; Hemang: "Yes")**; the site build and the leak guard passed.

**The first real run with it** (the daily job started by hand at 18:31 UTC): all 25 weak points were due and the ten never researched before were taken first (discovery depth through qualifying), so the weak points behind B2B's constraint have research for the first time; 10 model calls, 44 searches, none failed; 32 items offered, 27 kept (4 cited a returned page of a kind not kept, 1 was a second point from one voice), and the 4 points over the cap left the stored library.
The library is 51 points and 2 outside figures from 13 voices: by kind 38 a person's own page, 6 a training firm's, 5 a publication's, 2 research, 2 a vendor's own study.
This run's 26 points came from 12 voices: Anthony Iannarino 8, Alex Hormozi 6, Jeb Blount 2, Harvard Business Review 2, and one each from Forbes, Chris Voss, Ivan Misner, Forrester, Chris Sund, Wharton's executive education site, Sandler and Challenger; where the run before took 23 of 28 from two people, the most from one is now 8 of 26.

**Hormozi answered itself**: his 6 points are from his own pages (four posts on his LinkedIn account, one on his X account, one on acquisition.com), found once the prompt said to look for a practitioner's own channel.
`partner.activate` holds Ivan Misner's own site and Forrester, and `intro.ask` three people's own pages.
The new outside figure is our share of the talking, 46%, from Gong's own study.

**What the run showed is still open**: Iannarino is in 8 of this run's 10 topics, one point each, which the cap allows, and he and Blount hold 29 of the library's 51 points until their ten older topics are asked again; one of the four LinkedIn posts sits on a handle spelled differently from the other three, and the rule takes a handle that carries the name as the person's without checking the account is really theirs; one own page is by a person the rule has no way to weigh.
Still due: the five weak points never researched (`proposal.stall`, `close.rate`, `pipeline.hygiene`, `account.coverage`, `collect`), which the next daily run takes first, then the ten asked the older way.
On the live page (Chrome, a remembered device signed in as Himanshu, read-only): the tab runs the new rules, all 51 stored points show, and the constraint's panel (Referred deals, 1 against 7.6 expected with 15 signed partners waiting) now lists what the research found instead of saying the topic was not reached.
The same run's call scoring read 30 more calls with none failed: 87 read, 43 sales calls scored, 28 waiting.

## Since when it counts

**Since when it counts** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

A stage read from the 90-day campaign (referred deals, client deals and deals closed on the B2B and Founder Network lines) now says so wherever its figure is written: "1 since Nov 1 against 8.9 expected by today (26 since we began)". `since` and `ever` on the stage, in `artifact/gaps-rules.js`. The verdict and the stages are worked out as before.
