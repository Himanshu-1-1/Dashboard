# Spec: a morning digest of "My day", sent by the Chief of Staff bot

Status: **not implemented**. Written Dec 10, 2026, with the My day tab. The dashboard sends nothing to anyone, and
this repository never changes `C:\chief-of-staff`, so the digest is described here for the bot's own build session.
Nothing in this file is built on either side yet.

## Why

On Dec 9, 2026, the first day the activity log ran, Mack spent 5 minutes on the dashboard and Shruti opened 62
contact briefs. The people who decide where the day goes are the ones who open it least. My day answers "what do I
do today" on the page; the digest puts the same answer where each person already is, once a morning, so opening the
dashboard becomes the second step and not the first.

## What it says

One message per person, plain text, no more than about 12 lines. Everything in it is a count or a name the My day
tab already shows for that person. It never quotes a message, a note or a draft.

```
Your day, Wed Dec 10 (Central)

Meetings today: 2
  10:00 AM  Pat Doe, Acme (meeting brief ready)
  2:30 PM   Lee Roe, Beta Works

We owe: 5 people
  Replies: Ann Poe (LinkedIn, today), Sam Lin (email, yesterday), +1
  Steps we said we would take: Kim Wu, Raj Rao

Message next: 12 people. Top 3: Jo Bell, Max Orr, Di Chen

90-day target: $5,200 of $82,500 closed, 37 working days left
Partner meetings this week: 4 held, 2 booked of 15

Open My day: https://true-lean-solutions.github.io/dashboard/#myday
```

Rules for the text:

- Names are first and last name and company only. No email address, phone number, LinkedIn URL or quoted words.
- A line with a count of zero is left out. A person with nothing owed, no meeting and nothing to message next gets
  no message that day.
- At most three names per line, then `+N`.
- Times are Central for Mack and Shruti. For Hemang and Himanshu the same times are given in IST, labeled.
- No Do Not Contact record, and nobody at Priority 9 or 11, is ever named.

## Who gets it, and when

| Person | Whose day | When |
| :--- | :--- | :--- |
| Mack | People Assigned to Mack | 7:30 AM Central, weekdays |
| Shruti | People Assigned to Shruti | 7:30 AM Central, weekdays |
| Hemang, Himanshu | Everyone (they own nobody) | 9:00 AM IST, weekdays: the state at the end of the US day before |

The times are a proposal. **Hemang decides them, and whether Hemang and Himanshu want one at all.** A person turns
theirs off by telling the bot; the bot keeps that choice.

Delivery is the bot's existing direct Telegram chat with each person, never a group.

## Where the numbers come from

The bot must not work the lists out again from its own database. The dashboard already has one set of rules
(`artifact/myday.js` `dayOf`, over the B2B follow-up order, Founder Network Today, the notes engine and Today's
queue), and a second copy in the bot would drift from it within a week. That is what happened to the notes
priorities on Founder Network Today, which compared `Urgent` against the engine's `urgent` from the day it was
written until Dec 10, 2026, so a step a note said we owed never reached that queue.

So the dashboard publishes the digest's content and the bot only formats and sends it. Two ways to do that; the
first is recommended.

### A. The backend holds it (recommended)

1. A step in the dashboard's build, after the data is fetched and before it is locked, opens the built page in a
   headless browser, reads `CC_MYDAY.dayOf` for each owner and for everyone, and posts the result to the backend
   as one row per person: counts, and up to three names per list. Names and counts only.
2. The backend keeps the latest row per person in D1 (`digest`: `user`, `day`, `at`, `body` as JSON) and serves it
   at `GET /digest?user=<name>` to one caller: the bot, which signs in with its own secret
   (`DIGEST_BOT_KEY`, held by the Worker and by the bot's `.env`, never in a repository or a chat).
3. The bot calls it at each person's time, formats the text above and sends it. If the row is older than 3 hours
   it says so in the first line ("as of 4:10 AM") and still sends; if there is no row for today it sends nothing.

Cost on the dashboard side: one build step, one table, one route, their tests. Cost on the bot side: one scheduled
job, one HTTP call, one formatter.

### B. The bot reads the page's data itself

The bot would need the dashboard's passcode to open `data.lock.json`, and a browser to run the page's rules. That
puts the passcode on a second machine and makes the bot depend on the page's internals. Not recommended.

## What stays out

- Drafts and suggested messages. They quote and paraphrase conversations, and they stay behind the dashboard's lock.
- Anything about a person's own activity on the dashboard. The activity log is for Hemang, Mack and Himanshu only.
- Zoho changes. The digest never proposes or makes one.
- Founder Network rows until the build step has loaded the bot's full history for the page: without it a reply by
  email can read the wrong way round, and a morning message that names the wrong person as owed is worse than one
  that leaves the line out.

## Done when

- A person with 0 owed, 0 meetings and 0 to message gets no message.
- The names in a digest are the first names My day lists for that person at the same build, in the same order.
- Marking "I sent it" on the dashboard before the send time removes that person from the next digest.
- A Do Not Contact record never appears, checked on a synthetic record marked so.
- Turning the digest off for one person stops theirs and nobody else's.
- No email address, phone number or URL other than the dashboard's own appears in any message, checked by a scan
  of the formatted text before it is sent; a message that fails the scan is not sent and the failure is logged.

## Open decisions for Hemang

1. The send times, and whether Hemang and Himanshu get one.
2. Route A or B.
3. Whether the 90-day and partner-meeting lines go to everyone or only to Mack and Hemang.
