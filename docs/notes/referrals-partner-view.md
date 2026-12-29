# Referrals and the partner view

Files: `artifact/partner-view.js`, `artifact/partner-view.css`

**How it stands** (Dec 27, 2026)

- The partner view is for a screen share by the team. It is not access control and is never sent to a partner.
- Someone gets a page when they signed a referral agreement or introduced somebody to us; our own team never does.
- It shows no loss reasons and no notes.
- The rings on the Referrals tab count every client deal ever referred. The 90-day campaign and Sales process count the ones created since Nov 1, 2026. A line under the rings gives both.

**Also changed by**

- [Business from Referral Partners](b2b-tab.md#business-from-referral-partners)
- [Who introduced whom](founder-network.md#who-introduced-whom)
- [A system between the sources and the dashboard](integration-layer.md#a-system-between-the-sources-and-the-dashboard)

Oldest first below; where two entries disagree, the newer one stands.

## Partner view

`artifact/partner-view.js` and `artifact/partner-view.css`: Partner view (Hemang, Nov 1, 2026), shared like Quality Assurance (uploaded to the private Claude Dashboard as `files/partner-view.js` and `files/partner-view.css`; the workflow copies them into `site/`, gitignored there; script loaded after `qa.js`, stylesheet linked in the `#ref` section).
Built from Mack's Oct 31, 2026 ask for “a page … that lets me select a partner and all the deals for which that partner gets commission appears and we can see statuses - communications - next steps - last activity and timestamp”.
Statuses, next steps and the deal's last-changed timestamp are in; **communications with the partner are not**, because nothing has defined what should count (email, meetings, LinkedIn, all three) and the mail datasets carry dates and counts only.
A launcher on the Referrals tab opens a full-screen view of one partner's referred client deals for a screen share: the rest of the page is made inert until Exit.
It is a display mode, not access control; a partner who logs in themselves would need their own page and passcode holding only their data.
Calc `pv_partners`: parties with a signed Referral Partner Agreement in Zoho Sign (`agreements`), each with their deals from `rb_rows` (every Deal Type except Reseller/ Referral Partner and Platform Provider Agreement, so their own agreement deal never shows): Referred By Contact is the partner, or no Referred By Contact and Referred By Account is their company; a company-only agreement takes every deal with that Referred By Account.
Shows the partner, firm, agreement signed date, four cards, each step carrying its own Amount under a hairline in the same card (Hemang, Nov 6, 2026; one card rather than a pair, Nov 7): Deals (every referred deal; renamed from clients referred, Hemang, Nov 2, 2026), Active (open deals), Won and Lost, each with the Amount of that group; the standalone Total amount and Won value cards are gone, since Deals and Won carry them.
A line under the cards says how many referred deals have no Amount in Zoho, so the totals aren't read as the full value; a Commission card (Hemang, Nov 2, 2026): Total commission = Earned (won deals) + Potential (active deals), each the deal's `Commission_Details` text (added to `rb_deals`; a free-text field in Zoho's Commission Details section) applied to its Amount when the text is a plain percentage of the deal (`COMM_RE`: 20%, 10% on Revenue); other terms (on margin, conditional) are listed as written and left out of the total, lost deals earn none; then the table of deal, client company, client contact, stage (Closed as Won, both lost stages as Lost), **Next step** (`Next_Step` on the deal, added to `rb_deals` in `fetch_zoho.py` and to the private dataset on Nov 19, 2026, carried through `rb_rows` and both branches of `pv_partners`; free text in Zoho, so `.cc-pv-nextstep` wraps it rather than stretching the table), created, last updated (`Modified_Time`, added to `rb_deals`), amount, commission terms and commission; never loss reasons or notes; then an Introduced By section (Hemang, Nov 7, 2026): the people this partner introduced us to, from the Contacts field Introduced By (Contact) read the other way round (dataset `introductions`: every contact with that field set, with company, title, Email, Phone, Relationship Type and Created_Time; email and phone added Nov 7, 2026 at Hemang's request, so the table is enough to follow up from).
Calc `pv_intros` groups them by introducer; it is its own calc, never an input to `pv_partners`, so the view still works where the dataset isn't in the build, and the section is simply absent then.
The `introductions` loader lives in this file rather than the page script (Hemang, Nov 7, 2026), so both copies pick it up from here; the private Claude Dashboard carries `introductions` as a live COQL dataset of its own.
Two columns after Title (Hemang, Dec 4, 2026; `touchIndex`, `lastCell`, `nextCell`): **Last conversation** is the newest of the person's conversation notes (through `CC_NOTES`, marked awaiting approval for a pending note), past Zoho Meetings, past uncancelled `b2b_cal` meetings, `ff_summaries` calls, `b2b_mail_people` last email each way, and the Chief of Staff `cos_digest` per-source times (email, call, Telegram, WhatsApp; its `line` is the gist only for its newest source), shown as the Central-time day, the channel and a one-line gist; **Next meeting** is the earliest future Zoho Meeting or uncancelled `b2b_cal` meeting, CT, with its source and "+N more".
Each source counts only when loaded, so the private copy (no notes, no digest) shows what it has.
Both columns also read the Chief of Staff feed (`pvFeed`, `loadPvFeed`; Hemang, Dec 4, 2026: Outlook for future meetings and Fireflies for past ones): `b2b_cal` covers B2B prospects only and `ff_summaries` matches by the Zoho record's email, which 24 of the 28 introduced people lacked that day, while the feed's `meetings` and `items` cover everyone the bot knows on the team Outlook calendars, Fireflies, email, Telegram and WhatsApp.
It is the 10 MB lazy part, fetched through `CC_LAZY` the first time an Introduced By table is drawn, with a loading line under the table and a redraw when it lands.
The section shows for a partner with no referred deals too, and says so when Zoho records no introductions for them.
Added to Zoho is the contact's creation date, since Zoho records no date for the introduction itself.
The partner's name opens their Zoho Contact (or Account for a company-only agreement), whose record lists the deals they referred, and each deal name opens that deal in Zoho (Hemang, Nov 2, 2026), in a new tab.
Four changes on Nov 9, 2026 (Mack, relayed by Hemang): LinkedIn is a column of its own after Title (moved out of the name cell, Hemang, Nov 9, 2026, where it read as part of the name), a small icon and never the raw URL (`LinkedIn` added to the `introductions` query in `fetch_zoho.py` and to the private dashboard's own COQL dataset; `liIcon`); a row with no profile says “Not in Zoho” in amber rather than the dash every other empty cell uses, and a line under the table counts how many of the list have none, because the column exists to find the people whose profile Zoho is missing so the team can add them; names are capitalized on display by `capName`, which raises only a token that is entirely lowercase, so "pruvish" becomes "Pruvish" while McKeon, O'Brien and the LAFW suffix are left as Zoho holds them — a blanket title-case breaks all three — applied once at the source in `pv_partners`, `pv_introducers` and `pv_intros` rather than at each call site, with the wrong records fixed in Zoho as well; someone already on one of this partner's referred deals drops out of Introduced By (`contact_id` carried through from `rb_rows`), and the note under the table says how many were left out, so the list is only what is still to act on; and everyone who has made an introduction gets a page, not only those who have signed — calc `pv_introducers` (one row per person named in another contact's Introduced By who has no signed agreement, with any deals recorded as referred by them), kept as its own calc rather than an input to `pv_partners` so a build without the introductions dataset still renders the signed partners exactly as before.
`partners()` merges the two, the signed row always wins for the same person, and slugs are made unique across the merged list so `#partner=<slug>` can never land on two people.
Our own team (`OWN_PEOPLE`, `isOurs`) never gets a page: a teammate recorded as an introducer is us, not a referral partner.
An introducer's header says "No referral agreement signed — on this page for the introductions they have made" rather than claiming one.
The picker lists every signed partner and every introducer, so pick before sharing.
Its own URL (Hemang, Nov 1, 2026): `#partner` opens the view and `#partner=<slug>` (the partner's name as a slug, `slug` on `pv_partners`, made unique on a clash) opens one partner without showing the picker list; picking a partner writes that hash, Exit returns to `#ref`, and a hash change opens or closes the view.
`site/partner/index.html` redirects `/partner/` and `/partner/#<slug>` there.
On the locked site the view waits until the passcode gate is gone (`isLocked`, `whenUnlocked`), so the gate is never covered.
The URL still goes through the team passcode and loads every dataset, so it is for the team only, never for sending to a partner.
On the GitHub Pages copy the launcher has a Copy link button.

## Two counts of referred deals, said on both tabs

**Two counts of referred deals, said on both tabs** (Hemang, Dec 27, 2026: "Go ahead and do all 7."; branch `calmer`; the review it comes from is [The dashboard as a person uses it, Dec 27, 2026](rounds.md#the-dashboard-as-a-person-uses-it-dec-27-2026)).

Referrals said 26 of 20 client deals, ahead of today's pace; Sales process said referred deals hold B2B back, 1 against 8.9. Both were right. The first counts every deal ever referred, by anyone; the second only those a B2B partner referred since the 90-day campaign began.

- Under the rings a line now says so, with the campaign's own two counts (`drawRefScope` in `site/index.html`, from the tracks of `c90`).
- A ring that has reached its target reads Target reached, not Ahead of today's pace.
- Sales process says since when it counts, and how many there have been in all, beside the figure ([Since when it counts](sales-process.md#since-when-it-counts)).
- The words beside Open partner view said the link asks for the team passcode, which was retired on Dec 24. It opens only for someone signed in.

**Undo**: `drawRefScope` and `#ref-scope`.
