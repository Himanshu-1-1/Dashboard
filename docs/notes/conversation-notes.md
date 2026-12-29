# Conversation notes: how the bot's notes in Zoho are read

Files: `artifact/notes-engine.js`, `scripts/cos_note_contract.md`, `scripts/cos_text_followup_spec.md`, `scripts/cos_zoho_tasks_spec.md`

Tests: `tests/notes-engine.test.mjs`

**How it stands** (Dec 28, 2026)

- `notes-engine.js` reads a note the same way for every part of the page, so a note is never urgent in one place and not in another. What the bot agreed to write is in `scripts/cos_note_contract.md`.
- Tags in notes decide nothing. Who wrote is read per message in an exact-message note, and from the wording in an older prose one.
- A prose note that ends on "No reply from <them> is visible" is a message of ours, whatever word it uses for the writing.
- Hand `isBotNote` and `parseNote` one note at a time. Passed straight to `filter` or `map` they take the row number as their settings, and every row after the first fails.
- A step in a note stops being urgent once our side wrote to, spoke with or met the person on a later day.

**Also changed by**

- [Kept dates, notes read once, and closed views not drawn](page-shell.md#kept-dates-notes-read-once-and-closed-views-not-drawn)
- [Three rulings from the Dec 2, 2026 sales call](who-we-spoke-with.md#three-rulings-from-the-dec-2-2026-sales-call)
- [Lists that settle themselves](follow-up-lists.md#lists-that-settle-themselves)
- [Whose move it is, and their words](follow-up-lists.md#whose-move-it-is-and-their-words)
- [Live check in Chrome, Dec 9, 2026](rounds.md#live-check-in-chrome-dec-9-2026)
- [Where we talk: the count, the column and the filter](where-we-talk.md#where-we-talk-the-count-the-column-and-the-filter): which app a chat screenshot came from, for a note that does not say

Oldest first below; where two entries disagree, the newer one stands.

## notes-engine.js: how a note is read

`artifact/notes-engine.js` (`window.CC_NOTES`, `module.exports` for the Node tests; Hemang, Nov 20, 2026): pure functions over `contact_notes` rows the page already holds, shared by the contact brief and the Chief of Staff tab's Action items so a note can never read Urgent in one place and Soon in the other.
Copied into `site/` by the workflow (gitignored there) and loaded **before** `cos.js` and `search.js`, which both read it.
`isBotNote` is the whole containment boundary in the page: only `Conversation note:` titles are read.
`conversationDate` dates a note by the day the exchange happened, parsed from the body's own `Mon D, YYYY:` opening, and falls back to the Central-time day of `Created_Time` only when the note names none — **the two genuinely differ** (one note filed Nov 18 17:46 describes Nov 19), and sorting on the filing time orders notes by when the bot got to them rather than by when things happened; `onSrc` says which was used, and a date that is not a real calendar day (`Feb 31`) falls back rather than being invented, as does one more than `maxAheadDays` = 1 past the day the note was filed (Nov 20, 2026) — a mistyped year or month sorts newest, **supersedes every real note on that contact and silently removes their actual work from the list**, which a test now pins; one day of margin is kept because the bot genuinely files a note late in the evening about the next day.
No note in the CRM is future-dated today, so this is prophylactic, and the bot validates the same thing on its side (its commit 95b96d9) — but 444 notes predate that and a hand-written note never passes through it.
`nextClause` splits the `Next:` clause; `STRIP_RE` is separate from `NEXT_RE` on purpose, because `NEXT_RE` consumes the `. ` before the clause and using it to strip leaves the narrative without its full stop.
`directionOf` calls it ours wherever the clause says we owe or need something, even where it opens on waiting for them (the real shape is often both: “Waiting on Cesar to review the PDF … We owe further case studies”), with a guard for clauses that say outright we owe nothing — `nothing owed` is theirs, `nothing owed by him` is still ours.

**`waiting on <a teammate>` is ours, not theirs** (Nov 20, 2026): the bot had been writing our own moves that way — `Waiting on Mack to reply to Cesar`, `Chris is waiting on Mack to call him`, `Waiting on our reply to Lori` — and all three read as Watching, so work we owed sat in the column for things we are waiting on.
It writes `We owe …` now (its commit 4a4c63f), but ~20 note bodies in Zoho keep the old wording and a convention only protects notes written after it, so `waitingOnUs` matches `waiting (on|for) (us|our|the team|ourselves|<a name in `DEFAULTS.team`>)` — which is what `team` was declared for and it was dead config until now.
A teammate's name counts only directly after `waiting on`, so `Waiting on <partner> to send Mack the signed copy` stays theirs.
`directionOf` and `priorityOf` share that one regex: they held separate copies of the test and had already drifted.
Entities are decoded once in `parseNote` (`decodeEnts`, named and numeric, one pass so `&amp;lt;` stays `&lt;`): Zoho returns `TT &amp; TLS Referral Partner Agreement` in 8 of the current notes and the page renders with `textContent`, so they displayed literally until this.
The bot was going to stop using `&` instead, which would have been the wrong side to fix.
`priorityOf` derives Urgent / Soon / Backlog / Watching, each carrying the reasons it landed there.

**Red means an explicit signal and never age alone.**
The first cut made anything of ours open a week red: on the live corpus that was 74 of 178 items red, of which only 9 said anyone was waiting and 12 named a moment that had passed, so 55 were red for being old — and 140 of the 178 are 14+ days old, 86 of them 30–45 days.
That is a backlog, not an emergency, and a red that never clears itself is the “same reds every day” Mack rejected on B2B Deals Created on Nov 12.
So: Urgent = ours and (the note says they are waiting on us, **or** it names a moment that has passed, within `urgentDays` = 7 — a moment that passed a month ago has decayed into a reconnect, while waiting-on-us does not decay and holds at any age); Soon = ours, raised inside `urgentDays`; Backlog = ours, older, nothing saying anyone is waiting; Watching = their move, promoted into Backlog after `chaseDays` = 10.
`stale` past `staleDays` = 45 sorts an item behind fresh ones inside its band.
`actionItems` drops a clause once a **later** note exists on that contact (history, shown on the person's brief) while two notes sharing a conversation date both stand, because they are different work.
`taskFor` matches a Zoho Task by wording containment, on the same contact only.
Live figures on Nov 20, 2026: 444 notes, 442 dated from the body and 2 from the filing time, 432 carrying a clause, 137 contacts, 178 live items — 13 Urgent, 5 Soon, 142 Backlog, 18 Watching.
Tests: 81 in `tests/notes-engine.test.mjs` on synthetic fixtures only.
The interface with the bot is written down in `scripts/cos_note_contract.md` — the title grammar, the body contract, and 16 clause → owner + priority test vectors against a fixed today, agreed with the bot's build session on Nov 20, 2026 so neither side can drift.
15 notes sit on teammates' own contact records (Mack ×4, Shruti ×8, Himanshu ×3) and are **left in** (Hemang, Nov 20, 2026: keep it as it is) — the bot writes no new ones, and the existing fifteen stay visible because some of them are genuine work (`We owe Shruti an answer on whether to split the report into two`) even though the panel was built for partner follow-up.

## Exact-message notes

Exact-message notes (the bot's note body since Dec 2, 2026; engine `parseExact`, `splitNext`, `sameClause`, `msgWhen`, `channelLabel`, `previewOf` in `notes-engine.js`).
The body is now multi-line: line 1 `<Mon D, YYYY>: [<Tag>] Exact messages:`, then one line per message `<sender> (<Mon D>[, <time>]): "<text>"`, then `Logged from <source>.` with the optional ` Next: <clause>`.
The bot falls back to the old one-line prose shape when it cannot verify a message, and every note before Dec 2 is prose, so **both shapes are parsed and prose renders exactly as before**; the test is "Exact messages:" on line 1.
`parseNote` adds `exact`, `messages` (`sender`, `ours`, `on`, `time`, `text`), `source`, `channel` (linkedin / screenshot), `logLine`, `logOurs` and `ourDays`.
Rules, each from the bot's contract or Hemang's answers that day: a message runs to the LAST double quote on its line (it can hold quotes); the clause is the LAST `Next:` in the body (a quoted one is written `Next :`), which also changed prose notes from first to last; message dates carry no year, line 1 is the latest day, so a date that would land after line 1 belongs to the year before (a note crossing New Year); our side is `Our side`, a first name in `DEFAULTS.team`, or the teammate named in `Logged from <Name>'s LinkedIn messages`; quoted speech is never read by `kindOf` or any wording test.

**Log line** (the one-line entry in Who we spoke with): our side's last message in the note, not "that day", because a LinkedIn note carries every message since the previous note; when we sent nothing, their last message prefixed with their name.

**Display**: one row per message (who, when, words) in the follow-up dropdown (`cc-spk-msgs`), the brief's Conversation notes (`cc-fd-msgs`) and the Chief of Staff Evidence row (`cc-cos-msgs`), with a From LinkedIn / From Screenshot label; text only, never linked, because the bot's phone filter was damaging links inside messages.

**Meetings card: a `[Meeting]` note never stands alone any more** (Hemang, Dec 2, 2026), prose or exact: the tag is applied when a call is set, confirmed, moved or held, so only a calendar entry or a recording is evidence and the note joins it.
`HELD_RE` is gone; it would have read quoted messages ("are you free on a call with us") as held meetings.
Accepted cost: a meeting in person with no calendar entry and no recording does not show.

**Action items: one item per step**: the bot files a screenshot note and a LinkedIn note for the same person and day as separate evidence, each wording the same next step its own way, so `actionItems` merges on person plus a near-identical clause (`sameClause`: one inside the other, or 60% of their words shared), the note filed last leads and the rest ride in `also`; Evidence shows every note and lists every Zoho note id.

**Counting is unchanged** (Hemang, Dec 2, 2026: keep the tag rule): Reach out and Follow-up count, Reply and Meeting do not, for both shapes; counting each day our side sent a message (`ourDays` is there for it) was offered and declined, so the known undercount on `[Meeting]`-tagged asks stays open.
Not checked: the roughly 21 conversation notes two laptop tasks wrote on Nov 30 and Dec 1, which did not come from the bot.
Built on synthetic samples; no exact-message LinkedIn note was in Zoho yet.

**Sender `Unknown`** (the bot, Dec 2, 2026: a cropped screenshot that does not show who wrote) is neither side: `ours` false and `unknown` true on the message, never counted by `firstTwoWay`, `ourDays` or the log line, so it cannot make a follow-up, a reply or a two-way conversation.
Engine test added (95 pass).
Tests: 5 added to `tests/notes-engine.test.mjs` (91 pass); spoke harness section 16 (9 assertions, 93 pass) and `exact.cjs` in the search and Chief of Staff harnesses, all still outside the repo.

## Tags in notes decide nothing

**Tags in notes decide nothing** (Hemang, Dec 3, 2026: "disregard all tags in notes", the rule agreed on the Dec 2, 2026 Sales Engine call, where Mack set a follow-up as any message our side sends to anyone, at 39:20–42:27).
This supersedes the Dec 1 tag rule and the Dec 2 note that an older note's tag was still honored.
`parseNote` still cuts the `[Tag]` from the text and keeps it as `tag` for reference, but `kind` comes only from the note: per message for an exact note (`sent` when our side has a message, else `theirs`), from `kindOf` on the narrative for a prose one; `kindSrc` is always `read`; `aboutMeeting` is `MEET_TALK` on the words, or a prose narrative `kindOf` reads as a meeting (`MET` now also takes "our side / our team / Mack / Shruti / Hemang met"; `MEET_TALK` takes "met").
In `spoke.js` a note counts as a follow-up when an exact note carries one of our messages or a prose narrative says our side sent something.

**The "(first message)" label is gone** (Hemang, same day): every message we send is a follow-up, so `fu` is `followup` whenever a note counts.
Found on Ed Muldrow, Dec 2: the bot tagged the note [Reach out], so it showed as a first message although Shruti had messaged him in May (a `LinkedIn DM:` note the dashboard does not load).

**An `Unknown` sender whose message ends on a teammate's sign-off is ours** (Hemang, Dec 3, 2026): a cropped screenshot hides the sender but not "Regards Shruti", and without the tag Ed's only message would otherwise have counted for nobody.
`SIGNOFF_RE` takes a sign-off word (regards, thanks, best, cheers, sincerely, warmly and their compounds) followed by a first name in `DEFAULTS.team` at the very end of the message; the message carries `signed: '<name>'` and no `unknown` flag.
A name anywhere else, or a sign-off with someone else's name, stays Unknown.
The sign-off is read on each run of consecutive Unknown messages joined up, and a signed run is ours as a whole, because the bot splits a cropped bubble line by line (Dustin Stucker, Dec 2: “…each other.” / “Regards” / “Shruti”).
`MEET_TALK` no longer matches a bare “teams” (Ed's message opens on a cut-off “teams.”, which read as a Teams meeting); it takes “Teams call / meeting / link / invite” and “on Teams”.
Effects on two-way: a prose note now goes by its narrative, so a tagged-Meeting exchange where we asked and they answered is two-way, and a prose note telling both sides in one sentence reads as ours only.
Engine tests 96 pass (one added for the sign-off, three rewritten); spoke harness 125 pass.

## WhatsApp day notes

**WhatsApp day notes** (Hemang, Dec 9, 2026, relaying the bot's contract; built on branch `wa-day-notes`).
The bot writes a chat's history note once (title `WhatsApp: <chat> (<from> to <to>) [<hash>]`, body opening `[WA-THREAD:<hash>:P<n>]`) and never rewrites it; anything newer arrives as one note per chat per IST day (title `WhatsApp: <chat>, <Mon D, YYYY>`, body opening `[WA-DAY:<hash>:<YYYY-MM-DD>]`), updated in place through that day, every 2 hours.
Until this change `parse_wa_threads` matched only the history title, so every day note was dropped and a thread stopped at its history note (the Ergon follow-up of Dec 8 that Shruti reported).
Now a thread is its history note plus every day note carrying its hash (`WA_MARK`, `_wa_lines`), messages still deduped and the newest `WA_KEEP` = 40 kept; `first` and `last` stretch to the messages read.

**Day notes join by hash alone, not by the record they sit on**: on Dec 9 two chats had their day notes on a different Contact than their history note, and the thread is published only on the records that hold the history note.
A day note whose chat has no history note anywhere is held back, since only the history note's Relationship line says a chat is our own team's.
The dataset's shape is unchanged, so `follow-rank.js`, `spoke.js`, `fn-today.js`, `p3quiet.js` and `fn_drafts.mjs` need nothing.
The build log line says what was read: history notes, day notes, how many joined, how many sat on another record, how many were held back and how many notes were not readable.
Chats with no Zoho Contact for anyone in them get no notes, by the bot's design.
Tests: `/tmp/wa/test.py` (outside the repo), 24 assertions on synthetic notes in both shapes, including that history notes alone give byte-for-byte what the old parser gave.

## A note that says nobody answered is ours

**A note that says nobody answered is ours** (found on Dec 28, 2026 while building [Who is in the wrong Priority](b2b-tab.md#who-is-in-the-wrong-priority); branch `wrong-priority`; `artifact/notes-engine.js`).

*What was wrong*: eleven prose notes of Dec 3 to 9 tell of Mack writing to somebody after years, "Mack reached back out to ...", "reconnected with ...", "resurfaced his earlier message to ...", and end on "No reply from ... is visible yet." None of these words was among the ones that say our side wrote, so each note was read as the other person writing. With the exact-message note of the same day beside it, that made a two-way conversation out of a message nobody had answered: on the two-way card, in New two-way conversations, and as "They wrote last".

*The rule now*: a note that says no reply from them is visible is ours, whatever word it uses (`UNANSWERED`), and "reached back out" and "resurfaced" count as ours on their own (`SENT_VERB`, `AGAIN`). "Reconnected" alone does not: it is often a talk both had. "No reply from our side is visible" says the opposite and stays theirs.

*With it*: a message whose sender is `Unknown` and that ends on a teammate's name alone after the last sentence ("... and get to know each other. Mack") is ours, like one with "Regards" before the name.

*What changes on the page*: the days Dec 3 to 9 in Who we spoke with show fewer new two-way conversations than they did, because those were never had.

*Checked*: two unit tests on made-up notes; on the live data, looking only, all 1,644 notes read by the old rule and the new one: 13 change, the eleven and two screenshots of a message of ours signed at the end, and the seventeen that say no reply from our side stay theirs.

**On `main` since Dec 28, 2026, 17:07 UTC** (`f77f5b2`; Hemang: "Sure"), and checked on the live page, looking only.

**Undo**: `SENT_VERB`, `AGAIN`, `UNANSWERED` and `LONE_NAME_RE` as they were.
