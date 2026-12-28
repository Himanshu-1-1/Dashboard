# Legal review

Files: `artifact/legal.js`, `artifact/legal-read.js`, `artifact/legal.css`, `backend/legal.js`, `backend/legal_history.js`

Tests: `tests/legal.test.mjs`, `tests/round2-backend.test.mjs`

**How it stands** (Dec 24, 2026)

- Claude Opus 5.6 writes the review, streamed to the page: at most 15 a person a day, inside the same $50 a month as Ask Claude.
- The score, the check that every quoted line is really in the document, and the email to the other side are worked out in code, never by the model.
- Finished reviews are kept, sealed, for everyone with Legal review. They are archived, never deleted (Hemang, Dec 12, 2026).
- An agreement that arrives in the mail is reviewed by the hourly scan and waits for sign-off, unless it came in already signed.
- No real agreement, party name or clause goes into the repository or a test.

**Also changed by**

- [Round 2: each person's own tasks, the finance mail, finished projects and the legal history](my-day-and-tasks.md#round-2-each-persons-own-tasks-the-finance-mail-finished-projects-and-the-legal-history)
- [Lists that settle themselves](follow-up-lists.md#lists-that-settle-themselves)
- [Claude Opus 5.6, email drafts, briefs and lookups](claude-and-jobs.md#claude-opus-56-email-drafts-briefs-and-lookups)

Oldest first below; where two entries disagree, the newer one stands.

## Legal review

**Legal review** (on Claude Opus 5.6 and in full detail since Dec 23, 2026: see Claude Opus 5.6, email drafts, briefs and lookups.
Hemang, Dec 10, 2026: "a place on the dashboard where we can paste legal documents and you review them and suggest changes"; his answers: reviewed from Akhani LLC's side by Mack's Contract Architect method and its 100-point rubric, saying what to object to; paste, or a Word or PDF file, a scanned PDF not read; findings per clause, no rewritten agreement; an email to whoever sent the document in the form Sandeep Garud used, each point as the line, why it is a problem and the proposed change; nothing kept, only an export; for Mack, Shruti, Himanshu and Hemang, never the accountant's login or the shared passcode; a tab of its own; built on branch `legal-review-preview`).

*Backend* (`backend/legal.js`, routed by `backend/worker.js`): `POST /legal` `{name, from, org, notes, text}`.
Only a named login in `LEGAL_ALLOW` (`wrangler.toml`: Mack, Shruti, Hemang, Himanshu) may call it, never the shared Team login or the deploy check (403); `/me` gains `can_legal`.
Limits, checked before Claude is called: text 200 to 200,000 characters, `LEGAL_PER_DAY` = 15 reviews a person a Central-time day, and the same 100 asks a day and $50 a month as Ask Claude (a review is one ask of kind `legal`).
The system prompt holds the method in the dashboard's own words (the ten rubric categories with their maxima 8 / 15 / 12 / 12 / 12 / 12 / 12 / 9 / 5 / 3, the bands, the four severities, never inflate a score, never import commercial terms from another engagement, keep the mutual NDA, no comment on formatting and no advice to send it for routine legal review) and the exact tagged answer it wants; the document is fenced in `<document>` and told to be data, not instructions.

**Claude's answer is streamed straight through to the browser** (`stream: true`; the response body is split with `tee()`, one branch to the page, the other read by `tokensFrom` under `ctx.waitUntil` for the token counts), 20,000 tokens at effort medium, one retry on 429, 5xx or no answer, and a plain retry when the model refuses the effort field.

**Nothing of the document or the review is stored**: one row goes into `asks` first with an estimate (so a cut-off review still counts) and is corrected to the real token counts when the stream ends; the row holds who, when, the kind and the counts, as for every ask.

*Page* (`artifact/legal.js`, `legal-read.js`, `legal.css`; **public passcode-locked site only**; copied into `site/` by the workflow, gitignored there; tab `legal` after Pipeline, section `#legal` with `#lg-root`, scripts after `missed.js`).
The tab button is hidden until `GET /me` says `can_legal`; anyone else who reaches `#legal` sees one line saying it is for the team's own logins.
Form: document name, who sent it, their company, anything agreed that the document does not say, a Word or PDF file or pasted text (the file's text is shown in the box to check before the review), Review the document, Stop, Clear everything.

**Files are read in the browser and never uploaded**: `.docx` by a small zip reader with `DecompressionStream`, clause numbers rebuilt from the document's own numbering, tracked deletions left out; PDF by pdf.js 3.11.174, vendored under `site/vendor/pdfjs/` (Apache-2.0, committed, loaded only when a PDF is chosen, same origin, no CDN), 400 pages at most; a scanned PDF (under 40 characters a page), a password-protected one, an old `.doc` and a file over 25 MB are refused with the reason.
The review draws as it arrives: **Verdict** (score out of 100 and its band, one-line status, the parties and which side is ours, the ten categories each with points, a bar and the reason for the deduction, Fairness, For us to decide first), **What to object to** (most serious first; each finding has the clause, severity, Current language, Proposed wording with Copy, Why it is a problem for us, Why this matters for the sender, and a tick for the email), Worth knowing, not worth raising, and What already protects us.

**Worked out in the page, never by the model**: the score is the sum of the category points, each held to its maximum; every quoted line is looked up in the document the page holds (spacing, quote marks and line breaks ignored) and a quote that is not found is flagged as Not found word for word in the document and starts unticked for the email (`picksOf`), so a line the agreement does not contain never goes to the other side unless a person ticks it; severity order; and **the email**, built from the ticked findings alone in Sandeep's form: a short opening, then for each point its title in capitals, `Current language (Section N):` with the quote, `Why this matters:` and `Proposed edit:` with the wording in quotes.
The email carries only the reason written for the other side, never our internal reason, and the prompt asks for titles worded neutrally because they head those points.
A blank left in square brackets is called out before copying.
Editable, Copy the email, Rebuild from the ticked points; nothing is sent from the page.

**Download the review (Word)** saves an HTML `.doc` with the verdict, the findings and the email.
The document and the review live in the tab's memory only: nothing in `localStorage`, Cache Storage or the address, and Clear, a reload or closing the tab removes them.
The activity log counts time on the tab like any other and records nothing opened inside it (`#lg-root` is in `NO_LIST`); the tab is not offered as an opening tab (`data-nostart`).
Stated on the page: a first-pass review, not legal advice.
Limits: a Word file is read as accepted text, so tracked insertions are in and comments are not; tables are read row by row; headers, footers and footnotes are not read; one document a review, with no memory of an earlier version; the mutual NDA and other executed agreements are known only if pasted into the notes.
The streaming route was tested against a fake Claude only: **no real document had been through it and the real API had not been called for it when this was written.**
The review method in `backend/legal.js` sits in this public repository in the dashboard's own wording.
`backend.yml` checks that `/legal` refuses the deploy check.
Undo: drop the three files and `site/vendor/pdfjs/` from the workflow and the page, the tab button and the section; the route is inert without them.
Tests: `tests/legal.test.mjs` (14; 312 pass in all); outside the repo, `/tmp/lgl/t-lg.cjs` (42 Playwright assertions on the locked synthetic build with the real Worker code and a fake streaming Claude: who sees the tab, the streamed review, the score, quote checking with one invented clause, the email and its ticks, the download, Word and PDF uploads, a scanned PDF refused, a cut-off, a busy answer, Stop, nothing kept in the backend or the browser, nothing in the activity log, and the look-only login refused by the page and the backend), with the earlier suites rerun unchanged (73, 32, 11, 40, 9, 53, 25, 51, 16; `/tmp/zc/t-md.cjs` gives main's own 47 of 49).

**Merged to `main` on Dec 10, 2026 at 22:29 UTC (`7ff1055`; Hemang: "Push it").**
The site build and the backend deploy both passed (the deploy check was refused by `/legal` with 403, as intended), and the live page was checked in Chrome on a remembered device signed in as Himanshu, read-only: the tab shows, the form draws, and both pdf.js files answer from the site's own address.
No review was run on the live page, so the first real review is still the first real test of the streaming route.

## Legal review: our own documents, and name fields that search Zoho

**Legal review: our own documents, and name fields that search Zoho** (Hemang, Dec 11, 2026, from a screenshot of the live tab: "We may also want to analyse our own documents and can these be search able fields?", the two fields being Sent to us by and Their company; built on branch `legal-own-preview`).
The same morning he ran the first real review on the live page (one of our own templates, entered with the sender typed as our own document): the stream arrived, the review finished and it counted as review 1 of 15, so the route works against the real API.

**Whose document is it** (`S.mode`, two chips over the form, `modeOf`): Sent to us (the default, unchanged) or Our own document, a template or draft checked before it goes out.
The page sends `mode` (`theirs` or `ours`; anything else is refused with 400) and `backend/legal.js` builds the prompt for it (`systemPrompt(who, today, mode)`): for `ours` it says the document is the firm's own, asks what to fix before it goes out (missing or weak protections, loopholes, vague duties, clauses that contradict each other, wrong cross-references, obligations taken on without need, a blank that would change what a clause means, and terms so one-sided that a reasonable counterparty will refuse them), never reports a blank left for the other party's details, treats a rubric category the document does not need as no deduction, leaves `<reason>` empty because nothing is sent to anyone, and has Fairness say where a counterparty is likely to push back.

**The prompt for a document sent to us is the same text as before, word for word** (a test compares them).
On the page an own-document review reads What to fix before it goes out and Worth knowing (`wordsFor`), each finding shows the current language, the proposed wording and why it is a problem for us, with no line for a sender and no tick; the email card is replaced by Keep the review with the download, and the download has no email.
The two name fields are labeled Going to (optional) and Their company (optional).
A review on screen keeps the wording it was run with when the switch is moved.
It is still one review of kind `legal` against the same 15 a day.

**The name fields search Zoho as you type** (`combo`, pure `suggest`): Sent to us by lists people from `qa_contact_rows` (name, with title and company under it) and Their company lists accounts from `qa_account_rows`, from the data already on the page, nothing fetched and no address or number read; two letters start it, eight rows at most, the name starting with what was typed first, then a word of it, then the name holding it, then the person's company, the record with more on it first among equals, accents ignored, a record held twice offered once.
Choosing a person fills their name and brings their company unless a company was typed by hand.
Arrow keys, Enter, Escape and a click work; the field is a `combobox` with a `listbox`.

**What is typed always stands**: a name that is not in Zoho gets one line saying so and is kept as typed.
Only the name and company go to the backend, as before.
The lists sit inside `#lg-root`, so the activity log records nothing typed or chosen there, and the row icons leave them alone.
Tests: 3 added to `tests/legal.test.mjs` (315 pass in all); outside the repo, `/tmp/lgl/t-own.cjs` (29 Playwright assertions on the locked synthetic build with the real Worker code and a fake Claude: the switch, both search fields by keyboard and by click, a company typed by hand kept, a name not in Zoho, the own-document result, prompt and download, one count row, nothing in the browser or the activity log, and a document sent to us still getting its email), with `/tmp/lgl/t-lg.cjs` (42), `/tmp/zc/t.cjs` (73) and `t-act.cjs` (32) rerun unchanged; `/tmp/zc/t-md.cjs` (48 of 49) and `t-ms.cjs` (18 of 22) give the same result on `main` at that hour, their fixtures placing events from the real clock.

**Merged to `main` on Dec 11, 2026 (`7df6029`; Hemang: "Sure merge it")**; the site build and the backend deploy both passed, and the live page was checked in Chrome on the remembered device signed in as Himanshu, read-only: the switch shows Sent to us on by default, Our own document relabels the fields Going to and Their company (optional), Their company offered 8 Zoho accounts for four typed letters, and `/me` said `can_legal`.
No review was run.

## A word before the document is pasted

**A word before the document is pasted** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)). While the account the reviews are paid from is out of credit, the card says so above its button, as Ask Claude does in its dialog (`unpaid` in `artifact/ask.js`, from the hourly scan). Before, a document was pasted and read, and only then refused.
