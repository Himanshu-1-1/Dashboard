# Where we talk with a person: the platform and how much

Files: `scripts/talk_ways.mjs`, `artifact/ways.js`, `artifact/ways.css`

Tests: `tests/talk-ways.test.mjs`, `tests/ways.test.mjs`

**How it stands** (Dec 30, 2026)

- The build counts once, for every Zoho Contact we have written with: how many messages there are on each platform, how many of them are theirs, the day of the last one and whose it was (`scripts/talk_ways.mjs`, dataset `talk_ways`, worked out in the lock step). Ids, days and counts only, never a word or a name.
- The page puts that in words and draws it (`artifact/ways.js`, `window.CC_WAYS`): a column (`cell`, heading `HEAD`), the same beside a row that has no columns (`block`), a small note in a line of a list (`note`), one sentence (`words`), the filter (`bar`) and the columns of a spreadsheet (`csv`). It adds the days we met or called (`CC_MET`) and what a teammate marked as sent since (`CC_SENT`). A tab that wants this uses those and counts nothing itself.
- The platform of the newest message leads, with its count; the others stand small under it. A meeting is no place to write to, so Met or called leads only for somebody we have written nothing to.
- No source of ours reads phone texts. Text or other chat is what came from a screenshot of a chat that does not name its app.
- Writing and contact are two things. An invitation, a booking notice and calendar mail count as contact (Last contact) and are not counted here, so the two can name different platforms.
- It is on the Founder Network tab ([Where we talk, on the Founder Network tab](founder-network.md#where-we-talk-on-the-founder-network-tab)) and on no other yet.
- Without the list (a build where the step failed) `CC_WAYS.ready()` is false, and there is no column and no filter.

## Where we talk: the count, the column and the filter

**Where we talk: the count, the column and the filter** (Hemang, Dec 30, 2026: "add one more column, and there we can see the source of communication, like in which platform we are recently communicated, and it should be the amount of communication done in that platform, like is it on LinkedIn or WhatsApp or text message. So we can figure it out where we have to reach out to them for each contacts, and also add a filter, like when we select WhatsApp, it shows the contacts which we have communicated with in WhatsApp only."; branch `where-we-talk`).

*How each platform is counted* (from the best record of it there is, and nothing twice):

- **Email**: the bot's history, by the count the Email card uses (`mailSides`): no invitation, no notice, one copy of a mail. The Outlook search of October 2026 (`fn_outlook`) stands in only for somebody the history holds no mail with; it knows how many, not whose.
- **Chat apps**: the bot's history, a message at a time. A community group and an automatic notice are left out, and so is a message of ours to more than three people from outside. One picture sent to several people in the same minute counts for each of them.
- **LinkedIn**: the exports hold every message up to their day, and the history what came after; never fewer than the history alone has. Each of our two accounts is counted apart and added.
- **WhatsApp**: also the bot's notes of a chat (`wa_threads`), where the history has less. Our own words in a group count only when nobody else from outside spoke in it.
- **Notes in Zoho**: a chat somebody copied in adds to a platform only when nothing else has that day. A note of a call, a meeting or a paper signed is no message.
- **Which app a screenshot came from**, in this order: the app the note names, the note's own words ("by text", "on WhatsApp"), the same messages in the history, the one app used with that person that day or the day beside it. What none of them can tell is `chat`.
- **Colleagues who are contacts** (an employee, an advisor, a partner who works with us): the emails one of us and they are both on, the chats among us alone, and every chat message of theirs that reached one of our phones. What they tell a client counts as ours with that client.
- Text and Text or other chat are one place on the page, because which of the two it was is seldom known; it is called Text message only when every message of it is known to be one.

*In words*: "WhatsApp 34 messages", "None from them" when they never wrote there, "Also Email 12, LinkedIn 3, met or called on 2 days", "No contact yet". The pointer over it lists every platform with how many are theirs and the last day. The column sorts by the count (`data-sort`, which `CC_SORT` now reads on any table).

*The filter*: Any, LinkedIn, WhatsApp, Email, Text or other chat, Met or called, No contact yet, each with its number of people. "In WhatsApp only" can mean two things, so both are there: a button shows everyone we have written with on that platform, and the line under it says for how many of them it is the only place we have written, with a button for just those. It is not remembered between visits, so nobody opens the tab to a list that is missing people without knowing why.

*Checked on the live data* (Dec 30, 2026, looking only): 1,128 contacts have a platform (LinkedIn 945, email 308, a chat that names no app 117, WhatsApp 99, text message 3), and 528 of the 742 notes that do not name their app were placed. The first platform agrees with Last contact for 335 people of the Founder Network and differs for 13, nearly all because of invitations and booking notices. It takes about a second of the build and adds about 164 KB before compression.

*Not known*: how many of the Text or other chat messages are phone texts. The bot's note contract ([conversation-notes.md](conversation-notes.md)) asks for the app of a screenshot, and the bot does not write it yet; when it does, those notes move to their platform by themselves.

**Undo**: take the `talkWays` call out of `scripts/lock_site.mjs`. The page then draws no column and no filter, and every tab is as it was.
