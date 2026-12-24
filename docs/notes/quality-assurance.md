# Quality Assurance

Files: `artifact/qa.js`, `artifact/qa.css`

**How it stands** (Dec 24, 2026)

- Read-only. Merging opens Zoho's own merge screen; nothing merges until somebody does it there.
- It draws the Founder Network tab too (`TAB_NEEDS`), because two of its checks come from Mack's review.
- Fixing a gap from a row is the Zoho change buttons' work (`zoho-change.js`).

**Also changed by**

- [Mack's review](founder-network.md#macks-review)
- [Three rulings from the Dec 2, 2026 sales call](who-we-spoke-with.md#three-rulings-from-the-dec-2-2026-sales-call)
- [Shruti's Dec 17 review: meetings, Met recently, the Zoho-only list and the LinkedIn card](rounds.md#shrutis-dec-17-review-meetings-met-recently-the-zoho-only-list-and-the-linkedin-card)
- [A contact merged away in Zoho, and one record per person](chief-of-staff-feed.md#a-contact-merged-away-in-zoho-and-one-record-per-person)

Oldest first below; where two entries disagree, the newer one stands.

## Quality Assurance: its files

`artifact/qa.js` and `artifact/qa.css`: source of the Quality Assurance tab, shared like B2B Today (uploaded to the private Claude Dashboard artifact as `files/qa.js` and `files/qa.css`; the workflow copies them into `site/`, gitignored there).
Load after the page script and `b2b-today.js`.

## Quality Assurance tab

Quality Assurance tab (`#qa`, right after B2B Today; `artifact/qa.js`): a read-only audit of every Zoho Contact, Account and Deal.
Datasets `qa_contacts` (on the private dashboard split into `qa_contacts`, `qa_contacts_2`, `qa_contacts_3`, `qa_contacts_4` by 2,000-row offsets ordered by ID; on the site `qa_contacts` is paged and the others repeat rows, so the calc dedupes by ID) and `qa_accounts`, plus `deals_tagged`.
Calcs: `qa_contact_rows` and `qa_account_rows` normalize names (text before a comma, honorifics, suffixes and legal endings dropped), emails, phones (last 10 digits), LinkedIn slugs and web domains, and put each contact in one campaign (Founder Network, Medical Courier, B2B, ICP, else none); `qa_dupes` groups duplicates with union-find.
Sure: contacts with the same email (different names go to Shared email instead), personal email, LinkedIn profile, phone plus name, or name at the same Account; accounts with the same normalized name or website; deals with the same name on one Account, or two open Partnership/Platform deals for one contact.
Likely: same name with corroboration (title, company or a stub record), names one or two edits apart at the same company, a short form of the first name, account names one edit apart or one a prefix of the other, two non-client deals of one kind on an Account.
Each group has a merge plan: the keeper scores on deals, meetings, LinkedIn, Priority, campaigns and filled fields (oldest wins a tie), with what to carry over, and a Merge in Zoho button that opens Zoho's merge screen with the group's records (`<module>/merge?ids=a,b,c`; Zoho takes at most 3 records, lists them newest first and makes Record 1 the master, so the card says which Record to pick as master; bigger groups get one button per batch of the keeper plus two).
Nothing merges until someone selects Merge in Zoho.
`qa_checks` lists the gaps by module with severity, why and fix (including LI Connect against Mack's LinkedIn export, `li_dm`: connected on LinkedIn but not Connected in Zoho, Mack's request pending but Zoho says Connected or nothing, and Zoho Requested or Connected with nothing on Mack's LinkedIn (low: the request may have come from another teammate's account); including B2B prospects with no CRM Owner: tagged May 2026 - 100 B2B, not Do Not Contact, not Priority 9 or 11, Assigned empty; Mack, Oct 28, 2026); `qa_score` gives clean records overall and per campaign (clean means no high or medium issue and no duplicate).
The view: score ring and stats, Download the fix list (CSV, built in the browser), Health by campaign (filters the rest), Duplicates (module and Sure/Likely/Shared email, 8 groups a page), Data health checks (each opens its list, first 300 rows) and Make the data top-notch (clean-up order and rules to keep it clean).
Nothing is written to Zoho.
