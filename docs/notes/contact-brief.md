# Contact search and the contact brief

Files: `artifact/search.js`, `artifact/search.css`

**How it stands** (Dec 24, 2026)

- Any tab opens a brief with `window.CC_BRIEF(contactId)`. A name in a list opens the brief; the Zoho icon beside it opens Zoho.
- A conversation note may decide the next step but never goes into a message: the bot writes it about the person, for us.
- The daily suggested message shows when there is one; the plain template is one click away.
- Phone and Mobile both show since Dec 24, 2026.

**Also changed by**

- [Ask Claude and its backend](ask-claude.md#ask-claude-and-its-backend)
- [Changes to Zoho: the page side](zoho-changes.md#changes-to-zoho-the-page-side)
- [Meeting briefs](meetings-and-briefs.md#meeting-briefs)
- [Which Contacts fields are on no layout](chief-of-staff-feed.md#which-contacts-fields-are-on-no-layout)
- [Dec 7, 2026 fixes](rounds.md#dec-7-2026-fixes)
- [Sales Engine call, Dec 9, 2026: the first changes](rounds.md#sales-engine-call-dec-9-2026-the-first-changes)

Oldest first below; where two entries disagree, the newer one stands.

## Contact search and the contact brief

Contact search (`artifact/search.js` and `artifact/search.css`, copied into `site/` by the workflow, gitignored there; Hemang, Nov 6, 2026; public passcode-locked site only, loaded after `cos.js`): a search bar in the header between the title and the tabs, for recalling a person.
It matches every Zoho contact as you type (`qa_contact_rows`, already in the locked bundle) on name, company, email or title, so results are instant; `/` or Cmd/Ctrl-K focuses it, arrows and Enter pick, Esc clears.
Tiers, best first: the full name starts with the query, a name word starts with it, the name contains it, the account starts with or contains it, then email or title; ties break on Priority (1, 99, 3, 5, then 9 and 11 last), then on how much activity the contact has, then by name.
Each row carries the title, Account Name, campaign and Priority, with a Do Not Contact flag; the drop-down's last line says how many matched.
Opening one shows a brief in a modal `<dialog>` over whatever tab is open (Esc or Close returns to it), assembled in the browser: a facts strip opening on **how to reach them** (Hemang, Nov 20, 2026) — the email address as a `mailto:` link with the personal address beside it, the phone as a `tel:` link, the LinkedIn profile as a link, then Relationship, Contact type and In Zoho since — and then where we stand (meetings held and next, CRM owner, LI Connect, email history, agreement, deals, conversation counts).
Before that the brief showed an email *status* and put the LI Connect value under a row labelled LinkedIn, so the two things a person wants when they look someone up were absent or mislabelled; the status row is now Email history and the LI Connect row says so.
A field Zoho does not hold reads **Not in Zoho** in muted text rather than being left out, and the header shows `No LinkedIn in Zoho` where the LinkedIn button cannot be drawn, because the missing profile is the thing worth seeing on a record about to be used.
The phone is shown as typed: `qa_contact_rows.phone` is the last ten digits for matching and is null below ten, so `raw_phone` was added beside it.
Open in Zoho is in the header throughout, one Next step with a draft message, What's left to do, the Partner meeting brief when there is one, the bot's notes on them, partner notes, and the whole conversation history newest first (12 at a time), then a line naming every source it used and those with nothing on record.
Sources: Zoho (`qa_contact_rows`, `deals_tagged`, `open_tasks`, `meetings`, `agreements`), `mtg_people`, `b2b_mail_people`, `b2b_li_people` and `b2b_briefs` for B2B prospects, and the Chief of Staff feed for everyone — `cos_digest` instantly from the bundle, then the full `cos_feed` fetched through `window.CC_LAZY` the first time a brief is opened, so the names never wait on the 10 MB file.
For a contact outside B2B, meetings are rebuilt the same way from Zoho Events, the feed's calendar and its Fireflies calls, one Central-time day each.
The next step follows the B2B Today plan order, widened: Do Not Contact, reply owed, chase the signature, prepare for the booked meeting, re-send an expired agreement, an overdue task, an open commitment, ask for a first meeting, the open deal's Next Step, then follow up.
A Zoho task and a commitment the bot found in a conversation that say the same thing (one wording inside the other, `sameWork`) count once, sourced to both.
The draft follows the Founder Network rule (`draftFor`): an email when there's mail on record, a LinkedIn message when they're connected, else a connection note of 300 characters at most; what it says follows the evidence (answer their message, nudge the signature, prepare for the meeting, ask for a first meeting, pick it back up), it is signed with the contact's Assigned owner and left unsigned when none is set, and it is editable with a Copy button and a mailto link.
No draft is offered for a Do Not Contact record.
Dataset `contact_notes` (Hemang, Nov 19, 2026): the Chief of Staff bot's own notes in Zoho, pulled by `fetch_zoho.py` with the filter **in the COQL** (`Note_Title like 'Conversation note:%'`), never in the page — a blanket Notes pull would drag the 400–600 `LinkedIn DM:` threads and the Fireflies notes, whose `Participants:` line carries raw addresses, into `data.lock.json`.
Taken from Zoho rather than through the Chief of Staff feed because the note is in Zoho either way and the hourly fetch runs on a schedule, where the feed runs only while the laptop is awake.
200–500 rows, about 150 KB.
`Parent_Id` carries the module as well as the id, so a note on a Lead simply never matches a contact.
The loader lives in `search.js`; `noteFor` takes the newest note per contact and splits out its `Next:` clause, tolerating its absence (a note describing a screenshot that was not a conversation carries none).
`Waiting on <them>` means the move is theirs; anything else is ours.
The clause becomes the Next step when no CRM fact above it is more specific — it sits after the open-commitment branch and before asking for a first meeting, because a reply owed or an unsigned agreement is the harder commitment, and both are visible in the brief either way.

**It never goes into the message body.**
The bot writes it about the contact and for us (“We owe Tavo a ping”), so pasting it into a message addressed to them talks about the recipient in the third person and leaks an internal note; a browser harness caught exactly that before it shipped.
It decides which wording is used and nothing more: `owed` gives “Following up / Picking this back up where we left it”, `waiting` gives a soft nudge (Hemang, Nov 19, 2026) that is never a chase.
The meeting brief's `ask_next` is different and still carries into the body, because it was written as a point to raise with them.
No date is claimed in the draft: `Created_Time` is when the bot filed the note, not when the exchange happened, and the two differ.

**Every note, not just the newest** (Hemang, Nov 20, 2026): the brief gained a Conversation notes section above the feed history (`cc-fd-cnotes`; `cn`, not `note`, because `.cc-fd-note` is already the search drop-down's match-count line), newest conversation first, each entry dated with its narrative and its clause, the live one marked and the rest saying superseded.
It renders from the locked bundle, so it is on screen while the 10 MB feed is still fetching.
`noteFor` is now a thin adapter over the engine's `timelineFor`, keeping the shape `stepFor` and `draftFor` expect.
`window.CC_BRIEF(contactId)` opens a brief from another tab; the Chief of Staff action items call it.
Public site only, by decision — the private dashboard has neither the dataset nor `search.js`.
Tests: the Playwright harness under the scratchpad, 7 assertions (newest note wins, owed wording, the note staying out of the body while still showing in the step, the nudge, and a note with no `Next:`).
Read-only: nothing is written to Zoho and nothing is sent from the page.
A data event while a brief is open used to replace it with “That contact isn’t in today’s data” (Hemang hit it on Gustavo Vasconcelos, Nov 19, 2026): the `dash.onData` handler clears the cached contact index (`idx`, `byId`, `weight`) because a new build can add or change contacts, then calls `draw()` — and `draw()` had no path to rebuild it, since only `render()` goes through `index()`.
It now calls `index()` first, so the message is left for the case it was written for, a contact genuinely absent from the build or a failed `qa_contact_rows`.
Reproduced and checked with the real file in a Playwright harness, `/tmp/claude-0/-home-claude/459f7a4b-5dfe-5774-aa1e-f823753267e6/scratchpad/harness` (open, feed load, data event, contact removed, dataset failed).

## The contact brief reads LinkedIn links saved without https

**The contact brief reads LinkedIn links saved without https** (Hemang, Dec 21, 2026, on a brief that said No LinkedIn in Zoho while Zoho held a profile): `search.js` accepted only links starting with http, so the 81 Contacts whose LinkedIn is typed as `linkedin.com/in/…` or `www.linkedin.com/in/…` showed No LinkedIn in Zoho, Missing in Zoho: LinkedIn, and no LinkedIn draft target, though the row icons (`rowlinks.js`) had read them since Dec 3.
`liUrl` takes a `/in/` or `/pub/` profile with or without the scheme and adds it back on the link; anything else still reads as missing.
