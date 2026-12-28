# Wishes

Files: `artifact/wishes.js`, `artifact/wishes-tab.js`, `artifact/wishes.css`, `scripts/wishes.mjs`, `scripts/wish_days.mjs`

Tests: `tests/wishes.test.mjs`, `tests/wishes-job.test.mjs`, `tests/wish-days.test.mjs`, the wish tests in `tests/marks.test.mjs`

**How it stands** (Dec 28, 2026)

- **Wishes**, a tab under People: one occasion at a time (Christmas, New Year, birthdays, Eid al-Fitr, Holi, Easter, the Fourth of July, Diwali, Thanksgiving), the people to wish for it in order, and a message ready for each.
- **Send a Christmas wish** (or whichever is near) stands at the top of every contact card and of every suggested message in the lists. It opens one menu of all the messages there are for that person, their suggested message included on a card.
- Order: those who wished us first, then Priority 1, 99 and 3, then everyone else we have talked with; the latest contact first inside each.
- Nobody's background is read from their name. Holi, Diwali, Eid and Easter list only people who exchanged that wish with us before, people in a country where the day is a public holiday, and people a teammate adds.
- **Message them on** splits a list by where we last wrote with each person: WhatsApp, LinkedIn or email, one place each. LinkedIn holds only people it lets us message; those there is no way to reach yet stand apart. Under LinkedIn, **Assigned to** splits it once more: Mack’s to Mack, Shruti’s to Shruti.
- The tab opens on the next occasion still ahead, **ten people at a time**, each with one button: it opens the chat, and the page then asks whether the wish went out.
- **All messages** opens a message large, with every other one for that person beside it.
- Who has been wished comes from the messages themselves, each hour, and from Mark sent, a tick everyone sees. Nothing is sent from the page.
- Everyone has wordings that are ready. People we have talked with also get two that Claude writes ahead, daily, for the occasions that are near. They are said the way people talk, never name the day they go out, and say from whose side they are (`PROMPT_V` w5, "Said the way people talk" below).
- A New Year wish reads right on January 1 (what was done in the old year is of "this past fall", never "this fall"), and none rests on an application, on something written years ago, or on work with us ("Read on January 1" below). `CHECKS` says which checks a wish has been through; raise it with every new check, and older wishes are read by it once.
- Somebody whose second Zoho contact holds nothing but a name is on the list once.
- A wish that was only ever copied into a conversation note in Zoho counts as sent, or as theirs, like any other.

**Also changed by**

- [Christmas and New Year wishes](ask-claude.md#christmas-and-new-year-wishes)

## One place for every wish

**One place for every wish** (Hemang, Dec 24, 2026, 8:40 PM IST: "Give me one place under People for wishes or something. Even if it is birthday, Holi, Diwali, Christmas, Thanksgiving, whatever it is, we get a list of people that we should send out these wishes to, and that is prioritized. Even in their drafts or their contact cards on the dashboard, at the top, I see "Send a Christmas wish" or something. That's at the top, and I can open a dropdown and see all the different messages or the drafts."; branch `holiday-wishes`). On that evening's call Mack asked for Christmas wishes from his WhatsApp the same day, Priority 1 first, then 99.

**On `main` since Dec 24, 2026, 9:40 PM IST** (Hemang: "Yes go ahead").

### Which occasion, and when

`OCCASIONS` in `artifact/wishes.js`: each has its day, how many days before and after it the wish is offered, who it is for, and its wordings.
To add one, add an entry there.

- Christmas, New Year and the Fourth of July stand still; Thanksgiving and Easter are worked out; Holi, Diwali and Eid follow the moon and are a table (`MOON`). Holi and Diwali are filled to 2031, checked against the moon's own dates; Eid to 2028. When a table runs out the tab says so.
- India's government lists Holi 2027 a day after the New Delhi calendar. The wish is offered over both days.
- A day is a Central-time day.

### Who is on a list

| Occasion | Who |
|---|---|
| Christmas, New Year | Priority 1, 99 and 3, and everyone else with a conversation on record |
| Thanksgiving, Fourth of July | the same people, without those known to live outside the United States |
| Holi, Diwali, Eid, Easter | only those who exchanged that wish with us before, who are in a country where the day is a public holiday, or whom a teammate added |
| Birthdays | everyone whose birthday is known, 45 days ahead |

Priority 9, 11 and 33, Do Not Contact and our own people are on none.
Mack asked for American contacts first. Hemang was told it would be priority and latest contact instead, since sorting by background would mean guessing from names.

- **Where someone is**: Geography in Zoho (`Other_Country`), or the country code of their phone. Mailing Country is empty on every contact.
- **Birthdays**: the Birthday field in Zoho (13 people had one that day), or the day our side last wished them a happy birthday (33 people). The year of a birthday never leaves the Zoho pull (`birthday_no_year`).
- **Leave out** and **Add someone** are kept for everyone, for that occasion in every year (`wish_off`, `wish_on`).

### What has been said already

`scripts/wish_days.mjs`, run by the lock step, reads the bot's history for wishes between us and one person: the day, the occasion and which side said it, never the words (`wish_days`).

- A group, an automatic reply ("we wish you a happy holiday season" from an out-of-office), and a birthday greeting that names somebody else do not count.
- In a chat export kept as a note, only the lines that person or our side wrote count, each on its own day.
- Tried on the live history that evening: about 30 people had been wished for the season already, eleven had wished us, and one false birthday ("the first person to wish me a happy birthday") led to a rule.

A person already wished moves to **Already wished** at the foot of the list, with the day and how it is known.

### The message

- Everyone has three to five wordings for each occasion, written before and after the day. Which one opens first follows from their record, so people next to each other do not get the same words. "Glad to know them" is only for people we have talked with.
- The name is the one their suggested message greets them by, else their first name.
- **Open in WhatsApp** opens the chat with the words typed in. A number with no country code is used only when it is plainly American; otherwise the row says so, since a guess could reach a stranger. **Copy and open LinkedIn** and **Email** do the same there. The way we last talked with them comes first.
- An edit stays while the page is open.

### Written by Claude, ahead

`scripts/wishes.mjs`, a step of `deal-signals.yml` (by itself: `-f part=wishes`).

- For the people on a list whom we have talked with, for the occasions near, in the order of the tab: a warm message and a short one, both remembering one thing that is theirs. It looks for something about them as a person first, then their work, then a moment between us, then what they do. 60 people a run (`WISHES_MAX_CALLS`), more with `until`.
- It reads what the suggested messages read (Hemang, that evening: "Wishes needs to use this as well"): messages and call summaries from the bot's history, the notes and WhatsApp chats filed on the contact in Zoho, where things stand, and what lands with them. The newest come first; older things they said that a wish could remember (a trip, a graduation, a new shop), and small talk of theirs on recorded calls, are added after, so the latest business does not crowd them out. Something about the person is worth more than something about their business.
- One request a person, so no two histories are ever in one request. Written once an occasion, and again when the day has passed.
- A wish that could go to anyone goes back when the record holds words of theirs. The first run that evening let a plain one stand too easily, and only 79 of 693 held anything of the person's own (Hemang: "The messages that are drafted are they customised per person?"); the instructions were rewritten and everyone was written for again. One that is still plain is not called "Written for" them on the page.
- The words a detail rests on must stand in the record. A question, a link, business ("let's reconnect in January") or a missing name sends it back once; what still fails is dropped and the ready wordings stand.
- Sealed onto the orphan `wishes-snapshot` branch.

*What it costs*: about 1 cent a person on API credit, or the Claude plan when credit is out. Out of season nothing is asked.
People we have never talked with keep the ready wordings: there is nothing true to say that only fits them.

### The tick

`wish_sent` in `backend/marks.js`: who, when and the channel when it is known.
It is no follow-up: it moves no count and closes nothing that is owed.
Wishes have a limit of their own a day (2,000) and a list of their own, so hundreds of them never crowd out the other marks, and a tick does not make the page work every number out again.

*Not in it*: a prospect's demo (`LEFT_OUT`, `HIDDEN_TABS`); a login with part of the data; writing a birthday to Zoho from the page.

*Checked*: unit tests for the rules, the reading of the history, the job against a stand-in for Claude, and the ticks; 40 checks on a made-up page. The branch was looked at on the live data: 1,335 people to wish for Christmas, 26 already wished, nine occasions drawn in under 35 ms each, the greeting names read through (a rank and a mailbox filed as a person had slipped in, both mended), 352 of 379 phone numbers usable for WhatsApp. No personal wish has been written by the real Claude yet.

*To undo*: take the two scripts and the stylesheet out of `refresh.yml` and `site/index.html` with the tab's button and section, and the step out of `deal-signals.yml`.

## Said the way people talk, and nobody twice

**Said the way people talk, and nobody twice** (Dec 24, 2026, 9:45 to 11 PM IST; branch `wishes-w3`). Hemang had been asked to hold the personal wishes until they were read ("please hold off sending until I confirm"). They were read on the live page that night, Priority 1 and 99 first, and were not good enough to send.

**On `main` since Dec 24, 2026, 10:50 PM IST** (Hemang: "yes").

### What was wrong with the first 693

- 272 named the day: "I hope your Christmas Eve is a calm one", "your demo yesterday". A wish written on the 24th often goes out on the 25th. The writer had been told "Today is Christmas Eve".
- 165 told people their own job and praised it: "Leading Norwood as its managing partner is no small thing".
- 86 claimed to be "still thinking about" something, often a hello on LinkedIn years ago. One of the examples in the instructions had said just that, and the writer copied the turn.
- Smaller things: toasts ("Here is to…") in most of the short ones, counts out of our records ("the 23 people you introduced"), "I hope the firm lets you rest", and nearly the same message to two people at one firm.

### What the job does now (`scripts/wishes.mjs`, `PROMPT_V` w5)

- **Plain words.** The instructions and all the examples are new: say the thing itself once ("Thank you again for introducing us to Lena"), and when the record holds no more than where somebody works, wish them and their firm well and leave it at that.
- **Everything of theirs first.** The writer lists what the record holds that a wish could remember before it settles for the firm. When its own list, a call, or a good amount of their own words holds more, a wish by firm name goes back once.
- **Checked in code.** A word for the day it goes out sends a wish back, and a second time drops it (`wrongWith`). Praise for a job, "still thinking about", a toast, a date or a count from our records send it back once and are then let stand (`clumsy`): worth a second try, not worth losing the message.
- **Whoever wished us first is thanked** for it.
- **A gentle wish**, with no word of family or time off and nothing about why, goes to people with a death in the family in the last year or two, or a serious illness that is not over. When whoever was ill is better again, they get an ordinary one.
- **People at one firm** are written for one after the other, and the writer sees what their colleagues were sent. The messages also come in five shapes, by the contact's id.
- **Whose words they are.** Each line of the record says which of us wrote it or was on the call, so one of us does not thank somebody for what they did for another. On the page the message is called "Written for <name>, from <teammate>", because it may say "my kids".
- **Older wishes** that break today's rules are taken off until they are written again, and the ready wordings stand.
- With no more on record than where they work, the page says so instead of "From your conversations".

A record somebody made to try Zoho (the word "test" in the name) is on no list.

### Nobody twice

`scripts/wish_days.mjs` read messages and chat exports, but not messages copied word for word into a conversation note, which is how many LinkedIn chats reach Zoho. Somebody wished the day before was still on the list. It now also reads those notes (`contact_notes`), through the same reader as everything else (`parseNote` in `artifact/notes-engine.js`), by the contact the note is filed on. "A gentle holiday season", "warm holiday wishes" and a mistyped Christmas count too.

### What was checked

- Two trials of 45 and one long run, all by hand on the Claude plan (API credit is out): 3.1 million tokens read and 0.6 million written. 682 people have one; about 230 remember something of the person's own (their life, their work, a moment between us) and about 430 go by the firm, because nothing more than a hello is on record.
- Read through after the last run: all of Priority 1 and 99 in full; for the others, every one with something personal, and every one by firm name whose firm looked odd. Facts that looked doubtful were compared with the record.
- On the live data, looking only: two people moved to "already wished" and two to "they wished you first"; nothing that counted before was lost.
- 836 unit tests, and the page tests for the tab, the card and the phone.

**Not known**: how the team changes these before sending. What they send is read by the bot, so the wording can be compared once there are enough.

**Supersedes** what "Written by Claude, ahead" above says about the instructions and about what stands on a second try.

**Undo**: put `scripts/wishes.mjs`, `scripts/wish_days.mjs` and the two lines in `artifact/wishes-tab.js` back; what is written stays until `PROMPT_V` differs.

## Where to message them, and the message large

**Where to message them, and the message large** (Hemang, Dec 24, 2026, 10:48 PM IST: "Also add a filter for messaging someone on whatsapp vs. Linkedin" and "Also add a button to expand the message"; branch `wishes-ways`).

**On `main` since Dec 24, 2026, 11:15 PM IST** (Hemang: "Yes").

*The filter.* There was one, a menu reading Any way to reach them, and it was easy to miss and answered another question: it listed everyone with a phone number under WhatsApp, and nearly the whole list under LinkedIn as well.

- Buttons now stand above the list: Any, WhatsApp, LinkedIn, Email, each with its count.
- Each person is in one place only (`wayOf`): where we last wrote to each other, or where their next suggested message goes. Somebody we never wrote with is under LinkedIn, else WhatsApp, else email, whichever we have. So two people can share a list out and nobody gets two.
- A line under the buttons says how many more could be reached there, and shows them on a click.
- With a place chosen, its button comes first in every row.
- Under WhatsApp, somebody with no number in Zoho says so: the message has to be copied into the chat.

*Expand.* A button beside the menu, on the tab, on a contact card and above a draft. It opens the message in large type with every other message for that person written out beside it, their next suggested message too when it was opened from a card. A click takes one; an edit is kept when it closes. Mark sent closes it.

*Read as* a bigger box, not as longer text; Hemang was told so while it was built.

*Checked*: the page tests for the tab, the card and a phone on made-up data (49, 9 and 4), and the branch on the live data, looking only.

*Undo*: `wayOf`, `byWay` and `expand` in `artifact/wishes-tab.js`, and the block for `.cc-ws-dlg` in `artifact/wishes.css`.

## On LinkedIn, Mack’s and Shruti’s

**On LinkedIn, Mack’s and Shruti’s** (Hemang, Dec 25, 2026, 12:55 AM IST, with a picture of the LinkedIn list: "under linkedin filter can u add mack and shruti so it filters out mack and shruti", and at 1:00 AM: "assigned to mack goes to mack"; branch `wishes-owner`).

**On `main` since Dec 26, 2026, 5:05 PM IST** (Hemang: "Go ahead").

*The rule* (`owners`, `ownerOf` in `artifact/wishes.js`):

- With LinkedIn chosen, a second row of buttons reads Assigned to: Everyone, Mack, Shruti, anybody else who has people there, and Not assigned, each with its count. They add up to the LinkedIn list. It goes by Assigned in Zoho, which every row now shows.
- It counts on LinkedIn only, where a message goes out from one person’s account. On WhatsApp and email the one in the conversation sends it.
- When the one they are assigned to is not connected with them and the other is, the row says so (`connection`, from the two LinkedIn exports). They still stay with the one they are assigned to.

*Who LinkedIn lets us message.* Before, LinkedIn also held everyone whose profile was on file. On the live list that evening 1,067 people were under it, and about half had never accepted a request or been sent one, 107 of the 220 assigned to Shruti among them; LinkedIn does not let anyone message those. Now (`placeOf`):

- LinkedIn holds connections (LI Connect in Zoho, or in Mack’s or Shruti’s export) and people who have written to us there.
- Whose connection somebody is comes from the rows of Mack’s Network (`mn_rows`, `sn_rows`): by profile, or by name when Zoho has no profile of theirs. The button then opens the profile in the export, and the row says it was found by name. With another profile in Zoho a shared name says nothing, unless Zoho calls them connected.
- Somebody we have never written with is under LinkedIn if connected, else WhatsApp if we have met and have a number, else email. Nobody gets their first word from us on WhatsApp.
- The rest are under Cannot message yet, each row with the reason: the request is not accepted, none was sent, or Zoho has no profile for them. They move over within the hour once that changes.

*Whose words they are.* A wish says I. On one person’s list, a message Claude wrote from somebody else is moved behind the ready wordings, and the row says so (`from`). From the next daily run a wish for LinkedIn is written from the one they are assigned to, and one written from somebody else is written again (`senderOf`, `theirsNow` in `scripts/wishes.mjs`). In a WhatsApp chat or by email it stays with whoever is in the conversation.

*Checked*: 850 unit tests; the page tests for the tab (65), the card (9) and a phone (4) on made-up data; the branch on the live data, looking only.

*Not known*: somebody Zoho calls Connected who is in neither export (about 60) may be connected with a teammate other than Mack and Shruti; the row says nothing then.

**Supersedes** `wayOf` under "Where to message them, and the message large".

**Undo**: `pick('ws-own', …)`, `own` and `mine` in `artifact/wishes-tab.js` for the buttons; `placeOf` in `artifact/wishes.js` for who is under LinkedIn; `theirsNow` in `scripts/wishes.mjs` for the writing.

## Ten at a time

**Ten at a time** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

*Why*: Christmas had a list of 1,295 people with nine controls on each row. A teammate worked it for hours and ticked nobody off: the login was not allowed to, and the page gave no sign of getting anywhere.

*The rule* (`artifact/wishes-tab.js`):

- The tab opens on the next occasion that is still ahead, and on the first ten people who can be messaged, in the same order as before. The whole list is one button further.
- The ten are picked again until one of them has been worked, then they stand: whoever is settled becomes one quiet line, and the count runs to ten. The next ten come when asked for. Anyone passed over comes back once everyone else has had a turn.
- A row has the message and one button for the place they are reached (WhatsApp, LinkedIn or email), which copies the words and opens the chat. The page then asks "Did it go out on WhatsApp?", with Yes, it is sent and Not yet.
- Everything else a row could do (the other places, Copy, Mark sent without opening a chat, Leave out) is under More. All messages opens the large view that Expand opened before.
- Mark sent, Leave out and Add someone are for a login that may mark things done ([The right to mark things done](logins-and-roles.md#the-right-to-mark-things-done)); any other sees the list and copies.

*Checked*: the page tests for the tab on made-up data, before and after an occasion.

**Undo**: the ten (`tenOf`, `tenSection`) and `slimActs` in `artifact/wishes-tab.js`.

## Read on January 1

**Read on January 1** (Dec 28, 2026; branch `checked-day`). Hemang said "Sure go ahead" to writing the 490 New Year wishes that were still waiting in one go. The run wrote all of them in nine minutes with 625 answers of the Claude plan (540 were expected; 117 went back once). All 777 New Year wishes were then read in full, the 288 of the days before included, and the doubtful facts compared with the record.

*What was wrong*, in 48 of 777:

- 30 spoke of the old year as if it would never end: "Enjoy the last days of this one", "Thank you for the introductions this year". Written on Dec 28, right on Dec 31, wrong on January 1.
- Three congratulated applicants on an interview round of a year ago, and two more wished them well in the town a role would have taken them to. None of them had been given the role.
- One congratulated a partner on working with us, from the head of the firm he partners with. Five wished "everyone at" a firm that is only that person's name. Two thanked somebody for an errand or for a click on a post.
- One named a child from a message of 2019. One wished joy on a trip that is over by New Year. The rest were odd in ways no rule names.
- Two people were on the list twice, one of them at Priority 1. An inbox import makes a second contact with nothing on it but a name; ten people have one, nearly all made on Dec 25 and 26.

*The rule now*:

- `wrongWith` (sent back, and dropped the second time): the old year in a New Year wish, an interview unless they are thanked for their part in it, congratulations on working with us, and "everyone at" their own name. `clumsy` (sent back once): an errand or a click.
- `unfit`: a detail about the person or their work is looked up in the line of the record it stands in. A line about an application, or one more than two years old, sends the wish back. Something between us may be old.
- The instructions say the same in words, and to mind when a trip or a wedding was.
- **`CHECKS`**: a wish written before a check was added is read by it once, while its day is ahead: found wanting, it is taken off the page and written again. Before this, a check reached only wishes that were not written yet.
- **`again`**: a run started by hand takes contact ids whose wish is to be written again, for what a person sees and no rule does.
- **`copies`** (`artifact/wishes.js`, used by the job and the tab): a contact with nothing but a name stands for the one other contact of that name. What was said on it counts for them, and it is not on the list.

*Checked*: the text checks run over the 777 on the live page find 39 and nothing that was fine; six new tests, and the page tests for the tab.

**On `main` since Dec 28, 2026, 14:20 UTC** (`a033bda`; Hemang: "Sure", to the merge, one LinkedIn refresh and the rewriting). Two runs, 88 answers of the Claude plan, wrote the 48 and a few who had become due. All of the new ones were read. The checks find nothing in the 782 on the page.

*What that reading showed* (branch `wish-seasons`):

- Two of the nine asked for by hand kept their old words after the first run. The new ones could not be sent, and then the old one stood, though a person had just called it wrong. One asked for `again` is now off the page whatever comes back, and the ready wordings stand in for it.
- 53 people's wishes said "this fall", "this summer" or "this month" of something in the old year. Right until December 31; on January 1 it is the fall to come. It was missed in the first reading of the 777.
- **`behindUs`** puts that right without asking Claude: in a New Year wish, a clause about something done gets "this past fall", and "this month" becomes "in December". A plan for the spring ahead is left alone. It runs over what is written already and over every new one, and the instructions say it too.
- *Checked*: the rule run over the 782 on the live page, looking only: 85 texts of 53 people change, each was read, and no "this fall" is left. Two new tests.
- On `main` since Dec 28, 2026, 14:40 UTC (`838c6fb`; Hemang: "Sure"). The daily run after it applies it to what is already written.

**Undo**: the checks and `behindUs` in `scripts/wishes.mjs`, `copies` in `artifact/wishes.js` and its three lines in `artifact/wishes-tab.js`. What is written stays.
