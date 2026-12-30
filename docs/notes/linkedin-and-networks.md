# LinkedIn exports, reviewed conversations and the two networks

Files: `scripts/li_pack.py`, `scripts/li_refresh.mjs`, `scripts/li_refresh_rules.mjs`, `scripts/li_review_task.md`, `scripts/li_export.py`, `artifact/network.js`, `artifact/network.css`, `jobs/li-refresh.yml`

Tests: `tests/li-refresh.test.mjs`

**How it stands** (Dec 28, 2026)

- A new export is taken in with `li_pack.py`, a review in a scratch folder and the LinkedIn refresh workflow (see The LinkedIn refresh). `li_export.py` is the old way.
- Read `Profile.csv` first: a zip named for one of them has held the other's export. Message text never leaves the scratch folder.
- The lists on the page are from the exports of Dec 21, 2026.
- One refresh brings all eight lists, the requests still waiting (`li_invites`) and who wrote both ways (`li_twoway`) included.
- LinkedIn's `Invitations.csv` keeps a request after it was accepted. It is pending only while that account is not connected with the person.
- What a person decided (grades, labels, research, notes) exists only inside the sealed files, so a list is always merged, never rebuilt from the export alone.
- The chance of becoming a partner shows only while the model holds on people it had not seen (`AUC_MIN` = 0.6). On Dec 24, 2026 neither network's did.

**Also changed by**

- [LinkedIn with B2B prospects, and the connection targets](b2b-tab.md#linkedin-with-b2b-prospects-and-the-connection-targets)
- [Priority 3 owner filter and inactive check](b2b-tab.md#priority-3-owner-filter-and-inactive-check)
- [A fault under everything that reads the feed](chief-of-staff-feed.md#a-fault-under-everything-that-reads-the-feed)
- [Skills from the LinkedIn exports](find-a-resource.md#skills-from-the-linkedin-exports)

Oldest first below; where two entries disagree, the newer one stands.

## wi_mack: Mack's connections at target accounts

Dataset `wi_mack`: Mack's LinkedIn connections whose current company is a target account (name, position, company, public LinkedIn URL, connected-on date, matching Zoho contact ID), built from his LinkedIn data export with emails dropped.
On the private Claude Dashboard artifact as an uploaded file; on the public site it travels sealed as `linkedin.sealed.json` (see `scripts/seal.mjs`) next to `linksync.js` on the `linkedin-snapshot` branch and is readable only inside the passcode lock.
Reseal it whenever the private file changes, keeping both files on the branch.
The page treats it as empty when missing.

## li_sync: who Mack is connected with, by Zoho contact

Dataset `li_sync`: Zoho contact ID and connected-on date for every confident match between Mack's LinkedIn export and a Zoho contact (exact first and last name, company not contradicting).
IDs and dates only.
Carried as `linksync.js` (`window.__LINKSYNC__`) on the orphan `linkedin-snapshot` branch and copied in by the workflow, so it reaches the public site only inside the passcode lock.
The page treats it as empty when missing.

## LinkedIn sync across campaigns

LinkedIn sync across campaigns (`CC_LI`; inert when `li_sync` is empty, so the public site matches Zoho): `li_fixes_rp`, `li_fixes_fn`, `li_fixes_icp` list campaign contacts the export shows as connected while Zoho says otherwise (from `wi_b2b_people`, Founder Network rows of `wi_introducers`, and `wi_icp_people` with Priority from `icp_backlog_people`).
`rp_contacts_li`, `fn_contacts_li`, `icp_contacts_li` move each of them into a Connected group of its own (`li_only`); `funnel`, `contact_breakdown`, `attention` and the ICP tab read these instead of the raw counts.
The backlog adds them to Connected, never met (and B2B's no-Priority item), drops them from ICP's pending and not-requested items, and shows a per-campaign item, Connected on LinkedIn, not marked in Zoho (`li_unrecorded`), only when `li_sync` has rows.

## Mack's Network tab, Shruti's network and Together

Mack's Network tab (`#mn`, right after Quality Assurance on the private Claude Dashboard and, by Hemang's decision (Oct 26, 2026), on the passcode-locked public site; `artifact/network.js` and `artifact/network.css`, uploaded as `files/network.js` and `files/network.css` and copied into `site/` by the workflow (gitignored there), loaded after `qa.js`; on the site the tab says the analysis isn't in the build when the sealed data is missing): dataset `mack_network` (an uploaded JSON file, never in the repo or on a branch in plaintext; it reaches the public site only inside `founder.sealed.json`) holds every connection in Mack's LinkedIn export (name, public profile URL, title, company, connected-on date; emails dropped) graded by hand as a referral-partner prospect (`fit` A strong / B possible / C weak / X not a prospect, `type` of partner, `why`, `refer`, `client`), plus what we already know: `calls`/`last_call`/`call_by` (Fireflies calls from Sep 2025: an attendee display name or email local part exactly their name (first+last, last+first, or initial+last when no other connection shares it), or their first name at their own company's domain when the company has a distinctive word of 5+ letters; meeting titles never used; calls with @asinpa.com attendees and job interviews skipped; names shared by two connections match only by company domain), `insider` (TLS team and advisors from the TLS website, matched by LinkedIn URL), `outlook` (team Outlook mail and calendars checked by hand for everyone on the Known list: counts, first/last dates, two-way flag, their email domain, identity same person / different person / not found / unconfirmed, a short note; never subjects, addresses or text), `rel` (insider, works = 8+ calls, talked, or mail when only Outlook proves contact with the same person), `ties` (endorsements and recommendations between Mack and them), `co_zoho` (their company's contacts in Zoho), and `brief` (web research for 99 of the most likely new partners: current role, location, firm, `fit_after_research` High/Medium/Low, why, risks, approach, opener, sources, `check` confirmed / partial (role not confirmed) / none (search ran out, not researched)).
`ties`, `brief`, `co_zoho` and `outlook` are stored as JSON text because the dashboard's file loader doesn't keep nested values; `mn_rows` parses them.
Calcs: `mn_rows` joins the connections live to Zoho contacts (`qa_contacts` to `qa_contacts_4`) by LinkedIn profile, else by name (`personKey`: first token of the first name and last token of the last name, credentials after a comma, bracketed nicknames and titles dropped, and a Zoho record holding the whole name in Last Name split; Zoho duplicates resolve to the record with most campaign evidence and are counted; names shared by two connections never match by name; a short first-name form such as Matt for Matthew matches only when one candidate has the same last name and the last name has 7+ letters or the company matches), shows name-only matches with a note, sets the CRM status, `progressed` (Priority 1 or 99, or a meeting) and scope (Already in Zoho, Known to us = `rel` set, New).
`mn_model` measures progression among Mack's connections in the B2B campaign or Founder Network by kind, connection age, ties and grade, and fits a ridge logistic regression (`RIDGE` = 4) on those features with 5-fold cross-validation (top and bottom fifth progression, AUC).
`mn_ranked` gives every A or B fit a chance from the model, with the odds times `RES_ODDS` for a researched High or Low fit.
The view: tiles (best bets = new people researched High, above-average chance at `LIKELY_X` = 1.5 times the average, known to us but not in Zoho, already in Zoho), What turns a connection into a conversation (takeaways and rate bars), Most likely to become partners (researched briefs, not Low, with a copyable opener and an Add to Zoho button: it copies the person's details, marked `CCZOHO1`, and opens Zoho's New Contact page; the Fill from dashboard bookmark (`ccZohoFill`, copied from the card's help line) fills First and Last Name, Title, LinkedIn, Description, Priority 5, LI Connect Connected, Relationship Type Founder Network and types the company into the Account lookup, using this org's Contacts layout field ids; the person picks the Account, checks Contact Type, saves, then adds the tags Founder_Network and May 2026 - 100 B2B, since Zoho's create page has no tag field), Known to us, but not in Zoho (what to do for each), Where the new partners are (kinds by average chance), and the list in three scopes with grade, Zoho status, type, search, Researched only, sort, 50 a page and a CSV download.
Nothing on the tab is written to Zoho.
Shruti's network (Hemang, Nov 3, 2026): the tab has three views (`cc-mn-views`; choice kept per browser in `localStorage` key `cc-mn-view-v1`): Mack's network, Shruti's network and Together.
One engine (`makeNet(cfg)`, configs in `NETS`) draws each network with its own calcs (`mn_rows`/`mn_model`/`mn_ranked` for Mack, `sn_rows`/`sn_model`/`sn_ranked` for Shruti); `sn_model` is fitted on both networks' campaign contacts, one row per Zoho contact, because her own pool is small, while Mack's stays on his own.
Dataset `shruti_network` (uploaded file, same schema as `mack_network`, **refreshed Nov 17, 2026 from her export of Nov 14**; 992 people, blank closed-account rows dropped; was 948 from the Nov 3 export): the 111 also in Mack's export (`shared`, joined by LinkedIn profile only) keep his grade and research; the rest were graded by hand the same way; Fireflies calls, insiders, endorsements of Shruti and `co_zoho` as for Mack; `dm` (JSON text) is her reviewed LinkedIn conversation: counts each way, first/last dates, `status` (talking, they_wrote, said_yes, declined, no_reply, pitching, pleasantries), `reply_needed`, `met_on`, a 15-word `note` and a 15-word `respond` (how to respond); message text never leaves the scratch folder.
A two-way conversation (`DM_TALK`) makes a person Known (`rel` dm).
Her view adds “Her LinkedIn conversations: who to answer and how” (status chips; Needs a move from us = a live or owed conversation with a strong or possible fit or someone in Zoho).
Outlook was not hand-checked for her network.
Research found few of her older (film and media) connections, so not-found ones count as Not identified, not Waiting.
Together (`drawTogether`): both networks' sizes and combined reach, live conversations, her new fits, her connections in Zoho; takeaways (progression of people both know against each network alone; the shared model; her pre-2026 network; name-only Zoho matches); and People you both know with the best person to reach out (`bestOf`: Shruti when she's in a live LinkedIn conversation, Mack when he's on calls, in mail or has ties, then whoever Zoho assigns, else Mack; Zoho's Assigned is who works the prospect, so it can differ).
Zoho Assigned (Hemang, Nov 3, 2026): contacts in both networks with Assigned blank were set to Mack; Shruti-only connections in Zoho with Assigned blank to Shruti (matched by LinkedIn profile, or by name when the Zoho record's LinkedIn is a member-id URL and the company matches); existing assignments, including Shruti's on 57 shared prospects, were kept.
On the public site `shruti_network` travels sealed as `shruti.sealed.json` on the orphan `shruti-snapshot` branch.

**Refreshing it (Nov 17, 2026) follows the same incremental shape as `li_dm`**, and one thing to check first: the zip Hemang forwarded was named `..._2_MACK.zip` but `Profile.csv` inside it was Shruti's, every message was sent from her profile and only 145 of its 1,014 connections were in Mack's complete export — so **read `Profile.csv` before merging any LinkedIn export**, since merging hers into `li_dm` would have credited her conversations to Mack and marked ~6,400 of his connections as no longer connected.
The merge keeps every baseline grade, refreshes name, title, company, connected date and `export_date` for everyone still in the export, rebuilds `dm` counts and dates from the new export for all 269 conversations, and keeps the reviewed labels (`status`, `reply_needed`, `met_on`, `note`, `respond`) wherever a conversation has not moved.
44 people were added and hand-graded; 2 whose accounts have gone keep their Nov 3 row and their old `export_date`, which is how to spot them.
`k` is a plain row index, so new rows continue from the baseline's maximum; `co_zoho` and `brief` are left empty on new rows rather than guessed.
Scoping a refresh on "conversations that moved" alone is not enough: 19 baseline people had a conversation with no `dm` at all (connection notes she sent on Nov 2, the day before the Nov 3 export), so the review set must be moved-since ∪ new-with-a-conversation ∪ **baseline rows carrying a conversation but no label**.
16 conversation partners are not connections at all (including LinkedIn's own account) and correctly get no row, since the dataset is her connections.
The PII scan reports ~23 phone-like hits that are all digit runs inside LinkedIn profile slugs; the check that matters is on the reviewed `note` and `respond` text, which the merge refuses if it holds an email or a phone number or runs over 15 words.
This export is what closed the gap flagged on Nov 13: Kavita Pai, Sri Harish Rangaswamy, Ishaan Garg and Surajit Biswas — the people Mack said were missing from the two-way count — all have reviewed conversations in it.

## li_dm and li_outreach: Mack's reviewed LinkedIn conversations

Datasets `li_dm` and `li_outreach` (Mack's LinkedIn data export, Oct 29, 2026): `li_dm` is one row per B2B or Founder Network contact found in the export, matched to Zoho by LinkedIn profile only (Zoho contact ID, message counts each way, first/last message times, last from them and from us, connection `actual` connected / pending / none with `invited_at`, `invite_note` flag and `connected_on`, a reviewed `status` (talking, they_wrote, said_yes, declined, no_reply, pitching, pleasantries; none when never messaged), `reply_needed`, `met_on`, a `note` of at most 15 words, `as_of` = the export's newest activity); `li_outreach` is Mack's connection requests by month (sent, with a note, accepted overall and with a note, the standard ERP/MSP/consulting first message sent and replied).
Built by `scripts/li_export.py` (`inputs EXPORT SCRATCH` matches the export to `zoho.json` and writes review groups of the last 12 messages; agents label each group following `scripts/li_review_task.md`; `build SCRATCH` merges the labels and refuses unlabeled conversations, notes over 15 words, email addresses and phone numbers).
Message text, the export and the review files stay in a scratch folder, never in the repo.
Uploaded files on the private Claude Dashboard; on the public site both travel sealed as `lidm.sealed.json` on the orphan `lidm-snapshot` branch and open only inside the passcode lock.
Rebuilt when Mack downloads a new export; the page treats them as empty when missing.

**Refreshed Nov 16, 2026 from Mack's export of Nov 11** by an incremental merge rather than a full rebuild, because `li_export.py inputs` needs a `zoho.json` of every campaign contact and a chat session has no Zoho credentials (they are GitHub secrets): a connector pull of ~1,200 contacts would have to pass through the conversation twice, once to read and once to retype, since MCP results cannot be piped to a file.
Instead the export was diffed against the published baseline: of 4,233 one-to-one conversations only 65 had a message after the baseline's `as_of`, and with 56 new connections and 17 new outgoing invites that is 99 profiles, of which 19 are Zoho campaign contacts.
Those 19 were found with batched `LinkedIn like '%<slug>%'` lookups — **COQL needs its criteria nested pairwise** (`((a or b) or (c or d))`), a flat `or` chain is a syntax error, and a slug holding a `%` (percent-encoded accents) cannot go in a LIKE at all, so those fall back to a distinctive substring.
14 of the 19 carried messages and were relabeled by the `li_review_task.md` rules; 5 were connection-only (`status` none).
The merge keeps the other 648 baseline rows untouched apart from `as_of`, which is recomputed across the whole export so the `LI_STALE_DAYS` flag reads the new export date — a row with no new messages is still covered through Nov 10. li_dm went 658 to 667 rows (9 added, 10 updated), reviewed 334 to 339, reply_needed 20; `li_outreach` is fully mechanical and was rebuilt wholesale (12 months; `opener_sent` is non-zero only May-July 2026, since that standard first message stopped being sent).
Schema parity against the baseline and a PII scan (no email addresses, no URLs, every `contact_id` all digits, no note over 15 words) are checked before publishing; the 19-digit contact IDs match a phone-number regex, so a phone scan must exclude them or it reports a false positive on every row.
Mack's export is a hand-made download, so this is a standing chore until the Chief of Staff feed learns to read LinkedIn.

## The LinkedIn refresh, and two draft fixes

**The LinkedIn refresh, and two draft fixes** (Hemang, Dec 23, 2026: "Also update all the data" and "look into this", about four sources Data health showed past their limit, with both LinkedIn exports of Dec 21; built on branch `linkedin-refresh`).
Six lists come out of Mack's and Shruti's exports, and until this each was rebuilt by hand in a scratch folder: `mack_network` (as of Oct 15), `shruti_network` (Nov 14), `li_dm` with `li_outreach` (Nov 30), `res_people` (Nov 30), `wi_mack` and `li_sync` (Oct).
What a person decided in them (grades, labels, research, notes) exists only inside the sealed files, which only `MAIL_KEY` opens, so the merge has to happen in GitHub.

*Parts of it kept elsewhere: [An email always has a subject](suggested-messages.md#an-email-always-has-a-subject); [A booking's contact is the person we already work with](suggested-messages.md#a-bookings-contact-is-the-person-we-already-work-with).*

- **How a refresh runs.** (1) `scripts/li_pack.py facts MACK SHRUTI OUT` reads the two export folders (it stops when `Profile.csv` names the other person) into `lix_meta`, `lix_conns`, `lix_threads` (counts and times of one-to-one conversations, never text), `lix_invites` and `lix_months`.
  (2) The conversations that moved and the connections that are new or changed jobs are read and decided in a scratch folder by `scripts/li_review_task.md`, into `lix_labels` and `lix_grades`.
  (3) `li_pack.py pack OUT` refuses an address, a phone number, a link, a note over 15 words, a label for an earlier state of a conversation or a grade without its reason.
  (4) The seven lists are sealed as `liexport.sealed.json` onto the orphan `liexport-snapshot` branch.
  (5) The workflow **LinkedIn refresh** (`li-refresh.yml`, by hand only) pulls names, companies, tags and LinkedIn links from Zoho (`fetch_zoho.py --set linkedin`, no address or phone), opens the current lists and the pack, merges them (`scripts/li_refresh.mjs`, rules in `scripts/li_refresh_rules.mjs`), checks them, seals them back onto their five branches and starts the site build.
  It stops before pushing anything when a file is missing, the list on file is from a newer export than the pack, a list lost a tenth of its rows, or text that must not travel turns up.
  Running it twice with one pack changes nothing.
  It supersedes `scripts/li_export.py`; `scripts/resources_build.mjs` is still the way in for a new capability map.
- **The rules.** *Someone already on a list* is found by profile address, or, when the address changed, by the day they connected with the same name, else whoever of that day fits best on last name, first name, initials and employer, and nobody when two fit equally.
  Name, title, company and date are replaced; the grade, research, calls and notes stay.
  A new employer (a respelling of the old one is not) replaces the reason on a weak fit, never a strong or possible one, unless it was graded again.
  Nobody is dropped who the team knows (`rel`); everyone else who is no longer a connection is.
  Someone both are connected with carries Mack's grade in Shruti's list.
  *A conversation* keeps its label until they write again: when only we wrote since, a reply that was owed no longer is; someone who never answered needs no reading; anything unread says so (`status` null, `reviewed` false).
  *A Zoho contact* is matched by profile link when the names share a word (a link pasted on the wrong record is ignored), else by the same first and last name at the same employer, once each.
  1,394 contacts, nearly all of them ICP, carry a Sales Navigator member address, which no export holds, so those who accepted Mack are found by name and employer (73 that day).
  *A request* that left the export (withdrawn or run out after about six months) is no longer pending, and neither is one to somebody that account is now connected with; the day it was sent is kept, and monthly counts never shrink.
  `wi_mack` now follows the companies of today's B2B contacts and ICP and Medical Courier accounts.
- **What this refresh carries**: 211 conversations read and labeled, 486 people graded (337 new connections, 149 who changed jobs or titles).
  Rehearsed on the live data by running the rules file inside the open page and redrawing every tab with the result, nothing saved: `mack_network` 7,341 to 7,623 (300 new, 59 with a changed address, 387 in a new job, 31 gone), `shruti_network` 992 to 1,102, `li_dm` 547 to 824, `res_people` 8,079 to 8,223, `wi_mack` 523 to 811, `li_sync` 604 to 1,131; no unread conversation, no page error.
  On the page: 12 prospects wait on a reply to a December message, 402 of 815 target accounts have a usable way in where 387 had, and Quality Assurance lists 19 contacts connected on LinkedIn that Zoho does not mark Connected.
- `res_li` (skills people named themselves or were endorsed for) was rebuilt from the same exports, 486 to 500 people, and pushed to `firms-snapshot` the same day.
- Tests: 14 in `tests/li-refresh.test.mjs` (the rules, the job on files sealed with a throwaway key, the pack on two tiny exports) and additions to the draft tests; 644 pass.
- **Merged to `main` on Dec 23, 2026 at 13:38 UTC (`b05582f`; Hemang: "Yes")**, together with the next entry; both deploys and the leak guard passed.
  **The first real run** (started by hand at 13:40 UTC, 37 seconds) gave the rehearsal's numbers on all seven lists, and the build it started put them on the live page: Data health went from 3 sources behind to 1 (the bot's own reading of Mack's LinkedIn), no conversation is unread, 27 replies are owed across every campaign, and all 19 tabs drew with no error.
  Today's queue on the B2B tab gained 5 LinkedIn replies we owe and 13 people who agreed to a call or a meeting with nothing booked since.
  317 of Mack's 7,623 rows (and 25 of Shruti's 1,127 in the export) carry no name: they are closed LinkedIn accounts and stand in the export that way.

## Requests and two-way conversations come with the refresh

**Requests and two-way conversations come with the refresh** (Dec 28, 2026; branch `checked-day`; from Hemang's question about the pending-requests card, [A status says the day it was seen](b2b-tab.md#a-status-says-the-day-it-was-seen)).
`li_invites` and `li_twoway` were the two lists of the exports that were still built by hand in a scratch folder, and the script there took every sent request for a pending one.

- `scripts/li_pack.py facts` writes one more list, `lix_twoway`: per account, everybody who wrote and was written to in a chat where they are the only one who is neither Mack nor Shruti, with counts and days. Whose account is whose comes from the exports, so no name of the team is needed.
- `pendingInvites` and `twowayRows` in `scripts/li_refresh_rules.mjs` make the two lists; `li_refresh.mjs` reads and writes `invites.sealed.json` with the others, and the workflow pushes six branches.
- A request to somebody that account is connected with is an `accepted` row with the day. A list of requests may shrink by any amount (a round is accepted or withdrawn in bulk), so the check on a tenth of the rows leaves it alone; an unknown account, a missing day or a bad contact id still stops the run.
- A pack from before this has no `lix_twoway`; the two-way rows on file then stand.
- *Checked* on the exports of Dec 21, in a scratch folder: `li_twoway` 2,784 rows as on file, 2,782 of them the same to the letter; `li_invites` the same 1,145 requests, 749 of them pending and 396 accepted where all were called pending. The job's own test runs it on sealed made-up files.
- **First run on `main`** (Dec 28, 2026, 14:25 UTC, on the pack of Dec 21): all eight lists passed; `li_invites` 749 pending and 397 accepted, `li_twoway` as it was, since that pack has no `lix_twoway`. The other lists are as after the run of Dec 23, give or take the contacts that changed in Zoho since.
- **Undo**: the two functions, their lines in `li_refresh.mjs` and `li_pack.py`, and `invites` in the workflow's lists.
