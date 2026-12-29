# Overview, ICP Prospecting, Medical Courier and Warm Intros

**How it stands** (Dec 27, 2026)

- All four are drawn by `site/index.html` itself.
- Under a ring that is behind stands the step for the week ([A step for the week](deals-and-targets.md#a-step-for-the-week)). Red in the backlog is only for a task past its day or an agreement that ran out ([One line of header, and red only for what is late](page-shell.md#one-line-of-header-and-red-only-for-what-is-late)).
- ICP is contacts and accounts tagged 2026ICP; Medical Courier is accounts tagged 2026MedicalCourier.
- The courier outreach counts and the web-research people come from the `courier-snapshot` and `research-snapshot` branches, rebuilt by hand.

**Also changed by**

- [LinkedIn sync across campaigns](linkedin-and-networks.md#linkedin-sync-across-campaigns)
- [One meeting rule and one count on every tab](meetings-and-briefs.md#one-meeting-rule-and-one-count-on-every-tab)
- [The dashboard reviewed as a person would use it, and what was built from it](rounds.md#the-dashboard-reviewed-as-a-person-would-use-it-and-what-was-built-from-it)
- [A free demo on the visitor's own process](free-demo.md#a-free-demo-on-the-visitors-own-process): who signed up stands at the top of the ICP tab

Oldest first below; where two entries disagree, the newer one stands.

## courier.js: the Medical Courier prospects sheet

`site/courier.js` (`window.__COURIER__`): the Medical Courier prospects sheet (datasets `courier_sends`, `courier_file`), kept on the orphan `courier-snapshot` branch and copied in by the workflow.
Company names and outreach flags only.

## research.js: decision makers found by web research

`site/research.js` (`window.__RESEARCH__`): dataset `wi_research`, decision makers found by web research for target accounts with no other contact in Zoho (name, title, company, public LinkedIn URL, source, source date, confidence).
Kept on the orphan `research-snapshot` branch and copied in by the workflow; the page treats it as empty when missing.
A Zoho contact with the same name at the same account replaces the research entry.

## Backlog

Backlog: each campaign tab has a Backlog card; the Overview opens with a roll-up of B2B, ICP and Founder Network (Medical Courier stays on its own tab) (`dash.calc('backlog')`, labels in `BL_TEXT`).
Agreements come from Zoho Sign (`sign_docs`: referral agreements and `Akhani_LLC_MNDA`): a party is Signed once any copy is signed, otherwise the newest non-recalled, non-draft copy decides; Tech Transpire/True Lean test sends are ignored.
Overdue tasks are credited to their contact's campaign.
A deal is stale when open and not updated for 14+ days (`STALE_DAYS`).
Courier send counts come from the prospects sheet.
Every backlog item opens (Clear ones too), each count is the length of the list it opens (`rp_backlog_people`, `icp_backlog_people`, `fn_backlog_people`, `mc_account_list`), and drill tables link names to the Zoho record via the sixth column entry (`[module, idField]`, see `zohoUrl`).

## ICP tab analysis

ICP tab analysis (`drawIcp`, `icData`): verdict, next steps, target math, a ranked "Who to ask for a meeting" list (connected, never met; scored on Priority, seniority, ICP fit, size, connected colleagues; problem-first opener per industry group in `IC_OPENER`), acceptance by segment, ICP fit of accounts (`IC_IND`, `IC_PARTNER`) and account coverage flags.
Built from `icp_backlog_people` (Connected, Requested, Email Required, plus P1/P3 not requested) and `icp_account_list`.
New-request queue caps each account at `IC_MAX_PER_ACCOUNT`.
On the private dashboard an ICP contact Mack is connected to (`li_sync`, plus `wi_mack`) counts as Connected even when Zoho says Requested or nothing (including ICP contacts outside the backlog, from `wi_icp_people`), joins Who to ask with a note on the card, and gets a next step to fix LI Connect; a connection made in the last 30 days adds 10 to the ask score.
Warm Intros' Data quality card shows how many of Mack's matched connections at targets Zoho marks Connected (`wiLiSync`) with a fix and drill list.

## Warm Intros tab

Warm Intros tab (`#wi`; model `WI` and calcs `warm_paths`, `warm_people`; UI `wiDraw`): one row per target account (ICP and Medical Courier by tag, plus B2B: the companies of B2B campaign contacts whose firm hasn't signed our referral agreement; deduped by account ID) with every way in Zoho records.
Levels, strongest first: 1 Same company (a relationship contact linked to the account), 2 Already in (a campaign contact there who accepted or met us), 3 Industry peer (same `CC_IND` group; always Unverified), 4 Recorded introduction (Referred By on a deal at the account).
Confidence is separate: Verified (meeting, accepted connection, signed agreement, won client deal or referral recorded), Supported (link only), Unverified (Client label without a won deal, a same-name account on another record, or industry alone).
Usable paths rank before unverified ones, then by level.
Same-name accounts (`CC_NAMEKEY`) are flagged, never joined.
A Client-labeled contact tagged 2026ICP, or at a Medical Courier target, is a campaign contact, not an introducer; so is a B2B-tagged contact at a B2B-only target.
Built from `wi_introducers` (every contact with a Relationship Type), `wi_b2b_people` (B2B campaign contacts), `wi_icp_people` (every ICP campaign contact, for the person to reach) plus the ICP/MC account lists, `mc_contacts`, `deals_tagged`, `referral_links` and `agreements`.
Person to reach: on a B2B-only account reached through a connected contact, that contact; otherwise the most senior contact there not yet met, other than the introducer; when Zoho has none, the web-research person (`wi_research`), whose name links to LinkedIn (`wiReach`).
Mack's network (`wi_mack`): a connection made before 2026 is Same company and Verified (it replaces an Already in path for that person); one made in 2026 is Already in and Supported, only when the person has no other path.
ICP's ask cards and Account coverage rows carry a Warm path badge (`wiBadge`) that opens the account here.
Requests sent and introductions accepted aren't in Zoho, so the page doesn't show them; the proposed Introductions module is described on the tab.
Industry groups (`CC_IND`) are shared with the ICP tab.
