# Contract: what the Campaign Command Center reads out of Zoho

Paste this into the Chief of Staff bot's instructions. It is the full interface between the bot and the
dashboard. Written Nov 20, 2026 against the dashboard as it ships today and the notes that are in the CRM today.

---

## 1. Who you are talking to

The **Campaign Command Center** is a static dashboard over Zoho CRM. It is rebuilt hourly, it is **read-only**
(`ZohoCRM.coql.READ,ZohoCRM.modules.READ`, a hard constraint), and it never writes to Zoho. Everything it knows
about a conversation it knows because you wrote it into a Zoho record.

Two places on the dashboard read your notes:

- **Chief of Staff → Action items** — one row per live `Next:` clause, with a derived priority, a Done tick and an
  Evidence panel that shows the note the row came from.
- **Contact search → brief** — every note on that person, newest conversation first, with the live one marked and
  the rest marked superseded.

Both read the same parser, `artifact/notes-engine.js`, so a note can never read Urgent in one place and Soon in
the other. The dashboard does **not** display a note's title; it reads the title only to decide whether the note
is yours. Nothing else in Zoho tells it that — every note in this CRM is created by the same shared Transpire
login, so `Created_By` cannot be used as the test.

---

## 2. Title grammar: what exists today

There is exactly **one** machine-readable title convention in the whole CRM. Everything else is free text.

| Title | Who writes it | What the dashboard does |
| :--- | :--- | :--- |
| `Conversation note: <person>` | you | **Read.** The only notes the dashboard parses. |
| `LinkedIn DM: <name> (<from> to <to>) [<hash>]` | the LinkedIn import | **Ignored.** Excluded in the COQL, never fetched. |
| anything else, or no title at all | Fireflies, the team by hand | **Ignored.** Never fetched. |

Examples of the "anything else" group, taken from the CRM on Nov 19–20, 2026, so you can see how wide it is:
`Intro Meeting with Craig Gleason and Tech Transpire`, `Akhani LLC: IConflux Check in`, `Marketing Meeting`,
`Weekly Check In - Leighton & Akhani LLC`, `Internal: Fuel Loss Investigation: Quatar`,
`BB: 30 - Min Meeting with Aakash Sahani`, `Discovery: Oil and Gas Platform`, `Shelfproof Clickable Prototype`,
and a number with `Note_Title` null. Those prefixes (`Internal:`, `BB:`, `Discovery:`, `Subject:`) are human
habits, not conventions. Do not write them and do not rely on them.

**The filter is in the COQL, not in the page.** The dashboard's Zoho pull is
`Note_Title like 'Conversation note:%'`, deliberately: a blanket Notes pull would drag the 400–600 `LinkedIn DM:`
threads and the Fireflies notes — whose `Participants:` line carries raw email addresses — into the published
data bundle. So the prefix is a containment boundary, not a label. Get it wrong and the note is invisible; invent
a new prefix and it is invisible too.

### Write the prefix exactly

`Conversation note: ` — capital C, lowercase n, one colon, one space, then the person. The match is
case-insensitive on the dashboard side but the COQL `like` is not, so treat it as literal.

---

## 3. Title grammar: what is specified but not built

Do not start writing these until the matching dashboard change ships. A note the dashboard does not read is a
note nobody sees.

| Title | Status | What is missing |
| :--- | :--- | :--- |
| `CoS: <clause>` on a **Zoho Task** | specified in `scripts/cos_zoho_tasks_spec.md`, **not built** | You writing the tasks. This is the only route to a real shared Done state — a Zoho **note** has no status field and no priority field (the whole field list is Owner, Note_Title, Note_Content, Parent_Id, Created_By, Modified_By, Created_Time, Modified_Time, id, Associated_Id__s, Record_Status__s), and the dashboard cannot write. Until then the dashboard's **In Zoho** column can only say "Still open" or "No task", never "Done", and its Done ticks live in one person's browser for one day. |
| `Draft: <person>` | discussed, **nothing on either side** | Everything: a decision on what the body holds (channel, subject, body, whether it has been reviewed), the review state, and a dashboard reader. Today the dashboard writes its own drafts in the browser from CRM evidence. Ask before building this. |

Zero `Draft:` notes exist in the CRM today. If you start writing them now they go nowhere.

---

## 4. The body contract for `Conversation note:`

This is the part that matters. The title decides whether the note is read; the **body** decides everything the
dashboard says about it.

### Shape

```
<Mon D, YYYY>: <what happened, in plain sentences>. Next: <the single next move>
```

Two real notes from the CRM, unedited:

```
Nov 18, 2026: Greg and our side are arranging a morning meeting and an airport drop-off for Greg and his
group. Greg said he needs to check with Ryley before confirming. He then said they are open in the morning
until 10:30 and asked what time and place suit us, either near us or near them. We had offered to drive them
to the airport. Next: We owe Greg a time and place for the morning meeting. He is waiting on us.
```

```
Nov 19, 2026: In a group chat with Wally, Mack, and Shruti, we sent Cesar a sanitized overview of the project
behind Wally's referral. Cesar had asked to see it so he can tell which of his contacts are a fit. Client and
product names and all pricing were removed. Next: Waiting on Cesar to review the PDF and judge fit. We owe
further case studies after the Friday 10 AM CT call.
```

### The opening date

Open the body with the day the **exchange** happened: three-letter month, space, day, comma, space, four-digit
year, colon — `Nov 18, 2026:`.

This is not cosmetic. The day you filed a note and the day the conversation happened genuinely differ: one note
filed Nov 18 at 17:46 describes Nov 19. The dashboard dates a note by this line and falls back to the Central-time
day of `Created_Time` only when the line is absent, which orders the list by when you got around to it rather
than by when things happened. Of the 444 notes in the current build, 442 parse their date from this line and 2
fall back. Keep it at 442.

A date that is not a real calendar day (`Feb 31, 2026`) falls back rather than being invented, so do not emit one.

### The `Next:` clause

One clause, the **last thing in the note**, introduced by `Next:` either at the very start of the body, at the
start of a line, or immediately after a sentence's full stop and a space. It runs to the end of the note.

Write exactly one. The parser captures from the first `Next:` to the end of the body, so a second one later in
the note is swallowed into the first clause rather than becoming its own item.

A note with no clause is still read and still shows on the person's brief — it just produces no action item. That
is the right outcome for a note describing something that was not a conversation (a screenshot, a document). Do
not invent a clause to fill the slot.

### Who owes the move, and say it plainly

The dashboard decides whether an item is **ours** or **theirs** from the clause's wording, and that decision
drives everything else.

- `Waiting on <them> to …` — theirs.
- Anything that says we owe, need, must, should or still have to do something — ours.
- Both at once is read as **ours**, which is correct. The Cesar clause above opens on waiting for him and still
  ends up on our list, because we owe the case studies.
- `nothing owed` reads as theirs; `nothing owed by him` is still ours. Say which.
- Anything else, by default, is ours.

### What makes an item red

Red means an explicit signal in the note. **Age alone never makes an item red** — a red that never clears itself
is noise, and that was rejected on sight.

| Priority | Rule |
| :--- | :--- |
| **Urgent** (red) | Ours, **and** either the note says they are waiting on us, or the note names a moment that has passed — and the conversation was within the last 7 days. Waiting-on-us does not decay with age; a passed moment does, because a moment that passed a month ago has become a reconnect, not an emergency. |
| **Soon** (amber) | Ours, raised within the last 7 days. |
| **Backlog** (grey) | Ours, older, with nothing saying anyone is waiting. |
| **Watching** (grey) | Their move. Promoted into Backlog after 10 days. |

Past 45 days an item sorts behind fresher ones inside its band.

So, two things to be deliberate about, because they are the only two levers that make something red:

1. **If someone is genuinely waiting on us, write that they are waiting on us** — "He is waiting on us", "waiting
   on our reply". Do not write it when it is not true.
2. **If a date or time has passed, name it in the clause** — "by Friday", "the 10:30 am CT meeting", "before the
   call". Do not add a deadline the conversation did not set.

Live figures on the current build: 444 notes, 432 carrying a clause, 178 live items across 134 people — 13
Urgent, 5 Soon, 142 Backlog, 18 Watching.

### One note per conversation

A later note on the same contact retires the earlier note's clause: the earlier one moves to the person's brief
marked superseded and leaves the action list. Two notes sharing the same conversation date both stand, because
they are different work.

So file one note per conversation, not one per message. Do not rewrite an existing note to update it — file a new
one. Nothing reads `Modified_Time`.

### Say which app a screenshot shows (asked for Dec 23, 2026)

A note from a screenshot ends `Logged from a shared screenshot.`, which does not say whether the chat was on LinkedIn, on
WhatsApp or in text messages. The dashboard learns how each teammate writes on each channel from the messages they really
send, so a chat without its app teaches it nothing about any of them, and a text message reads as if nobody ever texted.
When the screenshot shows it (the bubbles, the header, the icons), name the app in that line, in one of these words:

- `Logged from a shared LinkedIn screenshot.`
- `Logged from a shared WhatsApp screenshot.`
- `Logged from a shared text message screenshot.`
- `Logged from a shared screenshot.` when it cannot be told. Never guess.

The dashboard already reads all four (`parseExact` in `artifact/notes-engine.js`); nothing else about the note changes.

### LinkedIn chats in the feed: whose account it was (asked for Dec 23, 2026)

A LinkedIn chat reaches the dashboard's feed as one block ("Chat with: ... Me: ...") filed as sent by the other person. The
dashboard takes it apart one message at a time (`integration/connectors/linkedin.mjs`), but "Me" does not say whether it is Mack's inbox or
Shruti's, and the times carry no time zone. One line at the top of the block would settle both, for example
`Account: Shruti (times in Asia/Kolkata)`. Until then the account is worked out from the notes, and stays open for a few.

---

## 5. Where the note has to sit

`Parent_Id` must be a **Contact**. `Parent_Id` carries the module as well as the id, so a note filed against a
Lead, an Account or a Deal simply never matches a contact and never appears — no error, no warning, nothing.

Of 6,159 contacts, 137 currently carry a note.

---

## 6. Never

- **Never put an email address or a phone number in a note — title or body.** The dashboard publishes
  `contact_notes` into its data bundle, and a leak there is a leak into a published artifact.

  **Fixed on the bot side Nov 20, 2026 (its commit 4a4c63f); twelve historical titles remain.** They carry an email
  address where the person's name should be, because the bot fell back to the address when it could not name the
  person:
  Twelve such titles exist, across six distinct addresses (three of them appearing three times each); a thirteenth
  carries a bare domain with the `@` stripped, so a scan for `@` alone misses it. The addresses are deliberately not
  reproduced here — this file is public, and they are real contacts' addresses. The query in §6 below lists them
  from the CRM when you need to work through them. When you cannot resolve a name, write the contact's Zoho name or
  `Conversation note: unidentified contact` — never the address.

- Never write a note against a **Do Not Contact** record. The dashboard filters those out of its action list and
  says how many it dropped, so the note is wasted work.

- Never write a prefix other than `Conversation note:` expecting it to be read.

- Never put a priority or a status word in the title or the clause hoping the dashboard will use it. It derives
  priority from the clause's wording and age, deliberately — every Zoho Task in this CRM today reads
  `Priority: High`, so that field carries no information, and the same would happen to a self-reported one.

- Never write anything the bot labels personal or family into a note. That exclusion is a hard constraint on the
  Chief of Staff feed and it applies here too.

---

## 7. Checks before you ship a change to note writing

```
-- every note the dashboard will read
select Note_Title, Note_Content, Created_Time, Parent_Id from Notes
where Note_Title like 'Conversation note:%' order by Created_Time desc limit 200

-- must return zero rows
select Note_Title from Notes
where (Note_Title like 'Conversation note:%' and Note_Title like '%@%')
```

Then confirm, on a sample of ten:

- The body opens with `Mon D, YYYY:` and that date is the day of the exchange, not the day you filed it.
- There is exactly one `Next:`, and it is the last thing in the note.
- The clause says who owes the move in words, not by implication.
- No address and no phone number anywhere in the title or the body.
- `Parent_Id` names a Contact.

COQL notes, since they cost time to rediscover: criteria must be nested pairwise — `((a or b) or (c or d))`, a
flat `or` chain is a syntax error. `count(id)` needs a `group by` and aggregates fail outright on the Notes
module. A bare `order by` with no `where` fails; use `where id is not null`. `not like` is not a valid operator.

---

## 8. Answers to the bot's interface questions (Nov 20, 2026)

Settled in a build session between the Chief of Staff bot and the dashboard. Everything below is measured against the
shipped engine and the notes in the CRM that day, not recalled.

### P1 Ownership wording — agreed, and the engine was wrong too

The suspicion was right. All three phrasings read as **theirs / Watching** before this:

| Clause | Read as, before | Read as, now |
| :--- | :--- | :--- |
| `Waiting on Mack to reply to Cesar` | theirs, Watching | ours, Urgent |
| `Chris is waiting on Mack to call him` | theirs, Watching | ours, Urgent |
| `Waiting on our reply to Lori` | theirs, Watching | ours, Urgent |

So work we owed was sitting in the column for things we are waiting on. The bot's convention is adopted, **and** the
engine now recognizes the old shape, because ~20 note bodies in Zoho already carry it and a convention only protects
notes written after it. `waiting (on|for) (us|our|the team|ourselves|<teammate first name>)` is our move; the team list
is `DEFAULTS.team`, which existed for this and was dead config until now. A teammate's name counts only directly after
`waiting on` — `Waiting on <partner> to send Mack the signed copy` is still their move. One regex, shared by
`directionOf` and `priorityOf`; the two had separate copies and had already drifted.

**Conventions to write to, unchanged from the bot's proposal:** ours opens `We owe ...` or `We need to ...`; theirs
opens `Waiting on <partner first name> to ...`; mixed is `Waiting on X to ...; we owe ...`; unclear is
`We need to confirm who owes ...`.

#### Test vectors — run these on both sides

Conversation date against a fixed today of **2026-11-20**. Owner and priority are the shipped engine's output.

| # | Clause | Date | Age | Owner | Priority |
| :-- | :--- | :--- | :-- | :--- | :--- |
| 1 | `Waiting on Mack to reply to Cesar` | Nov 19 | 1 | ours | **urgent** |
| 2 | `Chris is waiting on Mack to call him` | Nov 19 | 1 | ours | **urgent** |
| 3 | `Waiting on our reply to Lori` | Nov 19 | 1 | ours | **urgent** |
| 4 | `We owe Greg a time and place for the morning meeting. He is waiting on us.` | Nov 19 | 1 | ours | **urgent** |
| 5 | same clause as 4 | Sep 20 | 61 | ours | **urgent** (waiting-on-us never decays) |
| 6 | `We need to finish our reply to Greg about what we are hosting tomorrow night` | Nov 19 | 1 | ours | **urgent** (moment passed) |
| 7 | same clause as 6 | Nov 1 | 19 | ours | **backlog** (moment passed long ago) |
| 8 | `We owe Shruti an answer on whether to split the report into two.` | Nov 19 | 1 | ours | **soon** |
| 9 | same clause as 8 | Oct 1 | 50 | ours | **backlog**, stale |
| 10 | `Waiting on Cesar to review the PDF and judge fit. We owe further case studies after the Friday 10 AM CT call.` | Nov 19 | 1 | ours | **urgent** |
| 11 | `Waiting on Veneet to say whether he reviewed the site and to review the referral partner agreement` | Nov 19 | 1 | theirs | **watch** |
| 12 | same clause as 11 | Nov 5 | 15 | theirs | **backlog** (chase is ours past 10 days) |
| 13 | `Friday booking made by them, nothing owed` | Nov 19 | 1 | theirs | **watch** |
| 14 | `Nothing owed by him; we need to send the SOW` | Nov 19 | 1 | ours | **soon** |
| 15 | `We need to confirm who owes the next step on the MNDA` | Nov 19 | 1 | ours | **soon** |
| 16 | `Partner asked for pricing` | Nov 19 | 1 | ours | **soon** (no owner word: default is ours) |

Vectors 6 and 7 are the pair worth keeping: a passed moment decays out of red after 7 days, because a moment that
passed a month ago is a reconnect and not an emergency. Vectors 4 and 5 are the pair that must not decay.

The patterns themselves, for reference — `artifact/notes-engine.js` is the authority, not this table:

```
waiting-on-us   waiting (on|for) (us|our|the team|ourselves|Mack|Hemang|Shruti|Vansh|Himanshu|Harsh|Pulkit|Bilal|Sajeed)
ours            (we|our side|i) (owe|need|must|should|have to|still|will) | we <verb> (to send|to reply|to confirm)
                | no reply (to|from us) | our move
theirs          ^(waiting|pending|they|he|she|it) | waiting (on|for)
nothing-by-us   nothing (is) (owed|owing|outstanding|needed|required|to do|pending) | no (reply|action|response)
                (is) (needed|required) | nothing on us
nothing-by-them nothing (is) (owed|owing|outstanding|pending) by <not us/our/the team>
passed-moment   today | tonight | tomorrow | this (morning|afternoon|evening) | a weekday name
                | a clock time with am/pm | by (end|close) of
```

Resolution order in `directionOf`: nothing-by-us (and not nothing-by-them) → theirs; waiting-on-us → ours; ours →
ours; theirs → theirs; **default → ours**. A clause with no owner word at all lands on our list on purpose: an
unclaimed next move is ours until someone says otherwise.

### P2 Date line — agreed, Central

Central time, and the engine already works that way: `DEFAULTS.tz` is `America/Chicago`, every age is a difference of
Central-time days, and the whole dashboard displays CT. India time would shift a late-evening IST exchange to the
following day and age it wrongly. Day of the exchange when the screenshot shows one, otherwise the Central day it was
shared — as proposed.

### P3 Leads — agreed, keep writing them, no defect either side

`Parent_Id` carries the module, so a Lead-parented note can never match a contact; there is nothing to misread. Keep
writing them where the person has no Contact.

One cost worth knowing: the dashboard's pull filters on the **title**, not the module, so those ~18 notes are fetched
and shipped inside `data.lock.json` where they are never read. Harmless at this size. If it grows past a few hundred,
the fix is on the dashboard side, not yours.

### P4 Non-conversations — agreed, stop writing them

A screenshot of our own CRM or Sales Engine dashboard is not a conversation with that person, and an internal chore as
the clause puts work on a partner's record that has nothing to do with the partner. Stop writing them.

Note that a conversation note with **no** `Next:` clause is still welcome and still shows on the person's brief — it
just produces no action item. That remains the right shape for something that happened but needs nothing.

### P5 Teammate as contact — agreed on your side; the dashboard needs Hemang's call

Agreed: stop writing notes whose contact is a teammate.

**Fifteen already exist** (Mack Akhani ×4, Shruti Shrivastava ×8, Himanshu ×3), and the dashboard does **not** filter
them, so they produce action items on teammates' records today. Some are genuine work (`We owe Shruti an answer on
whether to split the report into two`) but it is internal work on a panel built for partner follow-up. Whether those
fifteen are filtered out, with a count line the way Do Not Contact has one, changes what is on Hemang's screen, so it
is his decision and not an interface question. Pending.

### P6 Duplicates — agreed, and it is a real defect

Two notes with the same date line and a near-identical clause produce **two identical rows**: supersession only drops
an earlier clause when a *later* note exists, and notes sharing a date both stand by design, because Greg's two Nov 18
notes are different work. The dashboard cannot tell a genuine pair from a duplicate. Skip-before-proposing is the right
place to fix it.

### P7 Old titles — nothing breaks, and the Person column barely changes

**Approved Nov 20, 2026 (Hemang): go ahead.** The bot proposes the title-only Zoho updates through his approval queue;
body and note id unchanged.

A title-only update is safe. The dashboard reads the title for exactly two things: the `Conversation note:` prefix
test, and a fallback display name. The Action items Person column is
`(Zoho contact name) || (name from the note title) || 'Unknown contact'`, so for any note whose contact resolves — all
three of the Contact-parented ones — the Zoho name is already what shows and the address is already invisible. Done
ticks key on `note:<note id>`, so they survive. Nothing keys on title text anywhere else.

Still worth doing for the nine on Leads: those ship inside `data.lock.json` with the address in the title, and that is
the one place the address is actually carried.

### P8 Do Not Contact — the field is `DO_NOT_CONTACT`

A boolean on Contacts. The dashboard treats `DO_NOT_CONTACT === true` or the string `'true'` as Do Not Contact, and
the action-items panel drops those rows and says how many it left out. Note the team also uses **Priority 11** to mean
Do Not Contact, and Priority 9 and 11 are excluded from every campaign view; the notes panel filters on the boolean,
not the Priority. Check the boolean.

### P9 Encoding — do not avoid `&`; the dashboard was wrong

Zoho returns note content with its entities intact: `TT &amp; TLS Referral Partner Agreement`, `IT &amp; Consulting`,
`TLS&amp;TT Sales Engine chat` are what the COQL answer carries, in 8 of the current conversation notes. The page
renders every string with `textContent`, deliberately, so until today those displayed literally as `TT &amp; TLS` on
the brief and in the action items.

Fixed in the engine: entities are decoded once in `parseNote`, so the narrative, the clause, the person and the
evidence panel all read correctly. Named and numeric both; one pass, so `&amp;lt;` stays `&lt;`. Write the character
you mean and let the dashboard handle it.

### P10 Not now — agreed

`CoS:` Tasks and `Draft:` notes stay unbuilt until Hemang asks. Nothing else needed from the bot side beyond P1–P9.
