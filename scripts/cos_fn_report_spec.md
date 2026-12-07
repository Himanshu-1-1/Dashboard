# Spec: Mack's follow-up reports in the Founder Network Telegram group

For the Chief of Staff bot's build session. This is written from the dashboard side on Dec 7, 2026, and it comes
from Mack's Dec 6, 2026 Founder Network call. It adds two things to the bot. Nothing here changes the note contract
in `scripts/cos_note_contract.md`. The dashboard already reads what this asks the bot to write.

---

## 1. Why

On the Founder Network page, a person drops off **Follow-ups we missed** once their Zoho record shows contact
inside the window for their Priority: 30 days for Priority 1, 60 for 3, 90 for 5. Mack often follows up and
doesn't report it. On the call he chose how to fix that:

> "Can I chat with the Telegram group and say, on this date I had already followed up with this guy and this is
> what we talked about? … भले स्क्रीनशॉट में न हो, लेकिन मैंने चैट कर दिया तो?"

The answer was yes, and that a voice message works too. Today the dashboard treats a founder named in the team's
Telegram as a **mention**, a timing signal only and never contact, and it does that on purpose. The page cannot
tell "I followed up with Pat on Dec 4" from "we should follow up with Pat" without guessing at the wording. So
the bot reads the report, and the page reads the note the bot writes.

## 2. What counts as a report

A message in the **Founder Network** Telegram group that meets all three conditions:

- **Sender:** Mack, or another core teammate (Hemang, Shruti, Himanshu, Vansh).
- **Says it happened:** our side was in touch with a named person. That covers followed up, spoke, met, called,
  messaged, emailed, had lunch or coffee with.
- **Names the person in full:** first and last name, or a name variant from the reviewed Telegram roster.

These are **not** reports and stay mentions: plans and intentions ("need to follow up with…", "should call…",
"remind me to…"), questions, and lists of four or more names (same rule as the dashboard's mention filter).

Voice messages count. Transcribe them first, then apply the same test to the transcript. If transcription fails,
treat the message as not a report, and say so in the bot's own log.

A message can report several people ("Met Pat Doe and Sam Roe at lunch today"). That is one report per person,
up to three. Four or more names is a list, so it's skipped.

## 3. What the bot writes

For each report, the bot writes **one Zoho Conversation note** on the person's Contact record, in the existing
prose shape from `cos_note_contract.md`.

- **Title:** `Conversation note: <First Last>`
- **Body, line 1:** `<Mon D, YYYY>: <what happened, from our side>. Next: <clause, if the report gives one>`
  - The date is **the date the report gives**: "on Dec 4", "yesterday", "last Thursday", resolved against the
    message's own send time in Central time.
  - **If the report gives no date, use the day the message was sent**, and write it so the reader can tell:
    `Dec 7, 2026: (date not stated; reported Dec 7) Mack followed up with Pat Doe …`. This was the problem raised
    on the call: an undated screenshot gets dated by the day it was shared.
  - The narrative must have our side as the subject with a sent-type verb ("Mack followed up with…", "Mack met…",
    "Mack spoke with…"). The dashboard's `kindOf` reads exactly that shape as ours. Write it any other way and the
    note will not count as a follow-up.
  - Keep what they talked about, in a sentence or two. Leave out phone numbers, email addresses and links.
- **Approval:** same as every other `zoho_create`. It waits in `approvals` until approved. The dashboard counts a
  pending note as "awaiting approval" only after `pending.sealed.json` is retaken, so faster approval means
  faster clearing.

If the named person has **no Zoho record**, don't create one from a report. Add them to the list in section 4.

Don't file a second note for a meeting the dashboard already sees from a calendar entry or a recording on the
same day. If a meeting on that day is already linked to the contact, skip the note.

## 4. New names the team mentions that are not in Zoho

The page's **Named on Telegram, not in Zoho** card reads only the reviewed Telegram roster from the last import,
so it can't see anyone named since then. Mack's ask on the call was "Telegram में जिन लोगों का मेंशन किया है,
उसका Zoho में रिकॉर्ड कहाँ नहीं है".

Proposed: whenever the bot sees a full name in a Founder Network chat that matches no Zoho Contact or Lead (by
exact name, then by close spelling the way the roster review did), it adds a row to a new dataset
`fn_tg_unmatched`. Each row carries:

- `name` as written and the normalized `key`
- `first_seen` and `last_seen` (Central-time day)
- `times` it was named
- `company` and `title` if the message gives them
- **never** the message text, numbers or addresses

The bot ships the dataset inside `cos.sealed.json`, like `cos_digest`. Once it does, the dashboard merges it into
the same card, newest first.

## 5. Checks before turning it on

1. Five real reports from the group, run through the rules. Each gives one note, with the date taken from the
   report.
2. An undated report gives the "(date not stated …)" wording.
3. "Need to follow up with Pat Doe" gives no note.
4. A voice note gives the same result as the same words typed.
5. On the dashboard, the person leaves **Follow-ups we missed** after the note is approved and the next hourly
   build runs.
