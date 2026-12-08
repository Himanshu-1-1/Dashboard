# Spec: typed and spoken follow-up reports become Zoho conversation notes

For: the Chief of Staff bot (`C:\chief-of-staff`). Written Dec 7, 2026 for Hemang from the Dec 7 sales engine call with Mack. Nothing in the bot is changed by this document; it is the brief for the bot's own build session.

## Why

Mack wants to report his follow-ups in the TT Founder Network Telegram group in his own words, typed or spoken, instead of sharing screenshots: "On Dec 4 I followed up with Jane Doe, we talked about her move to Dallas." Duplicates are fine. Today none of that reaches Zoho or the dashboard as a follow-up.

## What the bot does today (read from its code, Dec 7, 2026)

- **Typed text:** ingested as a Telegram interaction and kept in `cos.db`. The Partner Log (`src/pipeline/partner-log.ts`) runs only on photos: its sweep selects image attachments in bot-active groups and channels, and the teammate's own text is read only as the caption of a photo, to pin a Zoho record link. A text-only report therefore produces no `partner_log` row and no `Conversation note:` in Zoho.
- **Voice notes:** stored, never transcribed. Migration `0039_media` marks audio attachments `transcription_status = 'pending'`; `src/pipeline/ingest.ts` and `src/ingest/whatsapp/media.ts` state that audio is stored and never sent anywhere. A long voice message is kept as a file and nothing reads it.
- On the dashboard, a typed message naming a founder in full shows only as a Telegram **mention**: a timing signal, never contact.

## What to build

### 1. Text reports join the Partner Log

Trigger: a text message (no photo) in a bot-active group, authored by a teammate (Mack, Hemang, Shruti, Himanshu, Vansh: the bot's `is_system = 0` team people), that reports contact with someone outside the team.

- Run it through the existing `partner-linker` agent with a text-report mode: input is the teammate's message, not OCR text. The output shape stays `PartnerLinkOut`: `partner_name`, `summary`, `next_action`, `exchange_date`, `touch_kind`, `worth_logging`, `confidence`.
- **One message, several people:** the linker returns one result per person named, and each becomes its own note.
- **Who wrote:** the author is our side. `touch_kind` is `follow_up` unless the message says the other person wrote first (`reply`) or a meeting was held (`meeting`).
- **Date:** the date the message states ("on Dec 4", "yesterday", "this morning"), read in Central time against the message's own timestamp. When no date is stated, use the message's Central day. Never a date after the message, and never more than 30 days before it; outside that, use the message day and say so in the note.
- **Matching:** the same rules as photos. A person with a mirrored Zoho record gets a `zoho_create` Note through the approval queue (hard constraint #2 unchanged). A name that matches nobody, or more than one record, goes to the who-is-this flow. Never create a person or a Zoho record from a name in a text report.
- **Idempotent:** one `partner_log` row per (source interaction, matched person), so a re-sweep, restart or re-delivery never logs twice.
- **Duplicates Mack sends:** if a note on the same person and the same exchange date already exists, or is pending, with a near-identical summary, skip the new one and record it on the existing row. The dashboard merges the rest.
- **Not a report:** questions, plans ("I will follow up with X next week"), messages about our own team, and anything the linker scores `worth_logging = false` produce nothing. A plan to follow up is not a follow-up.

### 2. Note body for a text report

Keep `docs/ZOHO_NOTE_CONTRACT.md`. A text report has no quoted messages, so it uses the prose shape, written so the dashboard's `kindOf` reads it as our side sending:

```
Conversation note: <Name>
<Mon D, YYYY>: <Teammate> followed up with <Name><channel if stated, e.g. " on WhatsApp">. <Summary in one or two sentences>. Logged from <Teammate>'s message in TT Founder Network. Next: <clause>
```

- The subject of the first sentence is the teammate's first name, with a sent-type verb (followed up, messaged, called, emailed, met).
- `Logged from <Teammate>'s message in <group>` (not "a conversation photo shared in") tells a reader no screenshot is behind it.
- Contact details are stripped as today (`stripContactDetails`).
- `Next:` only when the message names a next step. Do not invent one.

### 3. Voice notes are transcribed locally, then treated as text

- Transcribe `pending` audio from bot-active groups on the laptop, with a local Whisper model (the laptop already has a `whisper-env`), so audio never leaves the machine and the stored-not-sent rule holds.
- Set `transcription_status = 'done'` and keep the transcript as the attachment's text. A transcript that fails or is empty is `skipped`, never retried in a loop.
- Feed the transcript into step 1 as if typed. Mark the note `Logged from <Teammate>'s voice message in <group>`.
- Leave personal chats and anything the bot labels personal untouched: transcribe only bot-active work groups.

### 4. Switches

- `partner_text_reports_enabled` (default off) for step 1 and 2.
- `voice_transcription_enabled` (default off) for step 3.
- Both report in the bot's existing health output: reports seen, notes proposed, skipped and why.

## Tests

- A text report naming one person with a date produces one note dated that day, our side, follow-up.
- No date: the message's Central day. A date after the message, or 31+ days before it: the message day, with the note saying so.
- Two people in one message: two notes.
- The same report sent twice: one note.
- "I will follow up with X tomorrow": nothing.
- A name that matches no record: who-is-this, no Zoho write.
- A voice note in a work group: transcribed locally, then the same as text. A voice note in a personal chat: untouched.
- No email address or phone number in any title or body.

## Dashboard side, once the bot ships this

Nothing is required. A prose note whose narrative names a teammate with a sent-type verb is already counted as a follow-up in Who we spoke with and in Founder Network Today. A "voice message" or "message in" source line will be shown beside the note so the team can tell it from a screenshot.
