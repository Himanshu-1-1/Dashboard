#!/usr/bin/env python3
"""Pull the Campaign Command Center datasets from Zoho CRM and write site/data.js.

Runs in GitHub Actions once a day. Uses only the Python standard library.

Required environment variables:
  ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN
Optional (defaults are Zoho's US data center, which crm.zoho.com uses):
  ZOHO_ACCOUNTS_URL  default https://accounts.zoho.com
  ZOHO_API_DOMAIN    default https://www.zohoapis.com
"""

import argparse
import http.client
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

PAGE_SIZE = 2000
MAX_ROWS = 100_000
RETRIES = 4

# Campaign membership. Priority 9 (inactive), 11 (do not contact) and 33 (signed partnership that ended on both sides)
# are left out of every campaign,
# and anyone whose Relationship Type includes Founder Network counts only in the Founder Network.
B2B_TAG = "May 2026 - 100 B2B"
ICP_TAG = "2026ICP"
COURIER_TAG = "2026MedicalCourier"
ACTIVE = "(Priority is null or Priority not in ('9','11','33'))"
NOT_FN = "(Relationship_Type is null or Relationship_Type not like '%Founder Network%')"

QUERIES = {
    'rp_contacts': {"sql": f"select COUNT(id), LI_Connect, Priority, Total_Meetings_Created from Contacts where ((Tag like '%{B2B_TAG}%' and {NOT_FN}) and {ACTIVE}) group by LI_Connect, Priority, Total_Meetings_Created", "paged": False},
    'fn_contacts': {"sql": f"select COUNT(id), LI_Connect, Priority, Total_Meetings_Created from Contacts where (Relationship_Type like '%Founder Network%' and {ACTIVE}) group by LI_Connect, Priority, Total_Meetings_Created", "paged": False},
    'icp_contacts': {"sql": f"select COUNT(id), LI_Connect, Priority, Total_Meetings_Created from Contacts where ((Tag like '%{ICP_TAG}%' and {NOT_FN}) and {ACTIVE}) group by LI_Connect, Priority, Total_Meetings_Created", "paged": False},
    'icp_accounts': {"sql": f"select COUNT(id), Priority from Accounts where (Tag like '%{ICP_TAG}%' and {ACTIVE}) group by Priority", "paged": False},
    'mc_accounts': {"sql": f"select COUNT(id), Priority from Accounts where (Tag like '%{COURIER_TAG}%' and {ACTIVE}) group by Priority", "paged": False},
    'mc_contacts': {"sql": f"select Full_Name, Account_Name, Priority, LI_Connect, Assigned, Relationship_Type, Total_Meetings_Created from Contacts where Account_Name.Tag like '%{COURIER_TAG}%' order by Full_Name asc", "paged": True},
    'deals': {"sql": 'select Deal_Name, Deal_Type, Stage, Amount, Lead_Source, Account_Name, Account_Name.Priority, Account_Name.Tag, Contact_Name, Contact_Name.Relationship_Type, Contact_Name.Priority, Contact_Name.Tag, Created_Time, Modified_Time, Reason_For_Loss__s, Next_Step, Priority, Last_Activity_Time, Completion_Date from Deals where id is not null order by Modified_Time desc', "paged": True},
    'open_tasks': {"sql": "select Subject, Due_Date, Status, Owner, Created_Time, Who_Id, Who_Id.Relationship_Type, Who_Id.Tag, Who_Id.Priority, What_Id from Tasks where Status != 'Completed' order by Due_Date asc", "paged": True},
    # Founder Network tab: every meeting and task linked to a Founder Network contact (open and done).
    'fn_events': {"sql": "select id, Who_Id, Event_Title, Start_DateTime, End_DateTime, Meeting_Status, Owner, Created_Time from Events where Who_Id.Relationship_Type like '%Founder Network%' order by Start_DateTime asc", "paged": True},
    'fn_tasks': {"sql": "select id, Who_Id, Subject, Due_Date, Status, Priority, Owner, Created_Time, Closed_Time, Modified_Time from Tasks where Who_Id.Relationship_Type like '%Founder Network%' order by Due_Date asc", "paged": True},
    'sign_docs': {"sql": "select Name, zohosign__Document_Status, zohosign__Date_Sent, zohosign__Document_Deadline, zohosign__Date_Completed, zohosign__Contact, zohosign__Account, zohosign__Deal, Created_Time from zohosign__ZohoSign_Documents where id is not null order by zohosign__Date_Sent desc", "paged": True},
    'icp_account_list': {"sql": f"select Account_Name, Priority, Count_of_associated_Contacts, Industries, No_Of_employees from Accounts where (Tag like '%{ICP_TAG}%' and {ACTIVE}) order by Account_Name asc", "paged": True},
    'rp_backlog_people': {"sql": f"select Full_Name, Title, Account_Name, Priority, LI_Connect, Total_Meetings_Created, Last_Activity_Time from Contacts where (((Tag like '%{B2B_TAG}%' and {NOT_FN}) and {ACTIVE}) and (LI_Connect = 'Connected' and ((Total_Meetings_Created is null or Total_Meetings_Created = 0) or Priority is null))) order by Full_Name asc", "paged": True},
    'icp_backlog_people': {"sql": f"select Full_Name, Title, Account_Name, Account_Name.Industries, Account_Name.No_Of_employees, Priority, LI_Connect, Total_Meetings_Created, Last_Activity_Time from Contacts where (((Tag like '%{ICP_TAG}%' and {NOT_FN}) and {ACTIVE}) and (LI_Connect in ('Connected','Requested','Email Required') or (LI_Connect is null and Priority in ('1','3')))) order by Full_Name asc", "paged": True},
    'fn_backlog_people': {"sql": f"select Full_Name, Title, Account_Name, Priority, LI_Connect, Total_Meetings_Created, Last_Activity_Time from Contacts where (((Relationship_Type like '%Founder Network%' and {ACTIVE}) and LI_Connect = 'Connected') and (Total_Meetings_Created is null or Total_Meetings_Created = 0)) order by Full_Name asc", "paged": True},
    'mc_account_list': {"sql": f"select Account_Name, Priority, Count_of_associated_Contacts, Industries, No_Of_employees from Accounts where (Tag like '%{COURIER_TAG}%' and {ACTIVE}) order by Account_Name asc", "paged": True},
    'wi_icp_people': {"sql": f"select Full_Name, Title, Account_Name, LI_Connect, Total_Meetings_Created, Priority from Contacts where ((Tag like '%{ICP_TAG}%' and {NOT_FN}) and {ACTIVE}) order by Full_Name asc", "paged": True},
    # Quality Assurance: every contact and account. The private dashboard reads contacts 2,000 at a time (qa_contacts_2..4);
    # here the paged qa_contacts already has them all, so the extra pages fetch one row the page dedupes.
    'qa_contacts': {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Additional_Email_1, Additional_Email_2, Phone, Mobile, Title, Account_Name, Account_Name.Tag, LinkedIn, Tag, Relationship_Type, Priority, LI_Connect, Contact_Types, Assigned, DO_NOT_CONTACT, Total_Meetings_Created, Mailing_Country, Mailing_State, Created_Time, Modified_Time from Contacts where id is not null order by id asc", "paged": True},
    'qa_contacts_2': {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Additional_Email_1, Additional_Email_2, Phone, Mobile, Title, Account_Name, Account_Name.Tag, LinkedIn, Tag, Relationship_Type, Priority, LI_Connect, Contact_Types, Assigned, DO_NOT_CONTACT, Total_Meetings_Created, Mailing_Country, Mailing_State, Created_Time, Modified_Time from Contacts where id is not null order by id asc limit 0, 1", "paged": False},
    'qa_contacts_3': {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Additional_Email_1, Additional_Email_2, Phone, Mobile, Title, Account_Name, Account_Name.Tag, LinkedIn, Tag, Relationship_Type, Priority, LI_Connect, Contact_Types, Assigned, DO_NOT_CONTACT, Total_Meetings_Created, Mailing_Country, Mailing_State, Created_Time, Modified_Time from Contacts where id is not null order by id asc limit 0, 1", "paged": False},
    'qa_contacts_4': {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Additional_Email_1, Additional_Email_2, Phone, Mobile, Title, Account_Name, Account_Name.Tag, LinkedIn, Tag, Relationship_Type, Priority, LI_Connect, Contact_Types, Assigned, DO_NOT_CONTACT, Total_Meetings_Created, Mailing_Country, Mailing_State, Created_Time, Modified_Time from Contacts where id is not null order by id asc limit 0, 1", "paged": False},
    'qa_accounts': {"sql": "select Account_Name, Website, Phone, Industries, Tag, Priority, Count_of_associated_Contacts, No_Of_employees, Created_Time, Modified_Time from Accounts where id is not null order by id asc", "paged": True},
    # Partners tab (Hemang, Dec 4, 2026): every Account carrying a Sourcing Model or an Account Type, with the
    # capability fields added to the Accounts layout on Dec 3, 2026. Company contact details are left out.
    'account_caps': {"sql": "select Account_Name, Billing_Country, Billing_State, Website, Company_LinkedIn, Description, Industries, No_Of_employees, Account_Type_s, Priority, Tag, Capability_Areas, Skills_Tools, Certifications, Rate_Commercial_Terms, Coverage, Jobs_Delivered_With_Us, Capabilities_Verified_On, Capability_Notes, Capability_Confidence, Sourcing_Model, Availability, Quality_Rating, Partner_Tier, Modified_Time from Accounts where ((Sourcing_Model is not null or Account_Type_s is not null) or Partner_Tier is not null) order by id asc", "paged": True},
    'wi_icp_people_2': {"sql": f"select Full_Name, Title, Account_Name, LI_Connect, Total_Meetings_Created, Priority from Contacts where ((Tag like '%{ICP_TAG}%' and {NOT_FN}) and {ACTIVE}) order by id asc limit 2000, 2000", "paged": False},
    'wi_b2b_people': {"sql": f"select Full_Name, Title, Account_Name, Account_Name.Industries, Account_Name.No_Of_employees, Account_Name.Priority, Priority, LI_Connect, Total_Meetings_Created, Relationship_Type from Contacts where ((Tag like '%{B2B_TAG}%' and {NOT_FN}) and {ACTIVE}) order by Full_Name asc", "paged": True},
    'b2b_all': {"sql": f"select Full_Name, Account_Name, Priority, LI_Connect, Assigned, Created_Time from Contacts where Tag like '%{B2B_TAG}%' order by id asc", "paged": True},
    'p3_hist': {"sql": "select Full_Name, Priority, Moved_To__s, Modified_Time from Priority_History where id is not null order by id asc", "paged": True},
    'other_links': {"sql": "select Other_Contacts, Other_Accounts from Contacts_X_Accounts where id is not null order by id asc", "paged": True},
    'rb_deals': {"sql": "select Deal_Name, Deal_Type, Stage, Amount, Account_Name, Contact_Name, Referred_By_Contact, Referred_By_Contact.Relationship_Type, Referred_By_Account, Commission_Details, Next_Step, Closing_Date, Completion_Date, Proposal_URL, Created_Time, Modified_Time from Deals where (Deal_Type is null or (Deal_Type not like '%Referral Partner%' and Deal_Type not like '%Platform Provider%')) order by id asc", "paged": True},
    # Zoho's own Stage History for Deals (built-in field_tracker module, the Stage History related list on a Deal).
    # One row per stage the deal has occupied: Modified_Time is when it ENTERED that Stage, Moved_To__s is where it
    # went next (null while it is still there). This is how a deal's real won date is known: no later edit to the
    # deal writes a history row, so unlike Modified_Time it cannot drag an old deal into the current month.
    'deal_stage_history': {"sql": "select Potential_Name, Stage, Moved_To__s, Modified_Time from DealHistory where id is not null order by id asc", "paged": True},
    'b2b_added': {"sql": f"select First_Name, Last_Name, Full_Name, Account_Name, LinkedIn, Assigned, Relationship_Type, Priority, Created_Time from Contacts where ((Tag like '%{B2B_TAG}%') and {ACTIVE}) order by Created_Time desc", "paged": True},
    'wi_introducers': {"sql": f"select Full_Name, Title, Account_Name, Account_Name.Industries, Account_Name.Billing_State, Industry, Relationship_Type, Tag, LI_Connect, Total_Meetings_Created, Last_Activity_Time, DO_NOT_CONTACT, Priority from Contacts where (Relationship_Type is not null and {ACTIVE}) order by Full_Name asc", "paged": True},
    'fn_people': {"sql": "select Full_Name, Account_Name, Priority, LI_Connect, Assigned, Total_Meetings_Created from Contacts where (Relationship_Type like '%Founder Network%' and Priority in ('1','3')) order by Priority asc", "paged": True},
    'met_contacts': {"sql": 'select Full_Name, Account_Name, Account_Name.Priority, Account_Name.Tag, Relationship_Type, Tag, Priority, LI_Connect, Assigned, Total_Meetings_Created from Contacts where Total_Meetings_Created is not null order by Total_Meetings_Created desc', "paged": True},
    'referral_links': {"sql": "select Deal_Name, Stage, Account_Name, Referred_By_Contact, Referred_By_Account from Deals where ((Referred_By_Contact is not null or Referred_By_Account is not null) and (Deal_Type not like '%Referral Partner%' and Deal_Type not like '%Platform Provider%'))", "paged": True},
    'partner_agreements': {"sql": "select Deal_Name, Stage, Contact_Name, Account_Name from Deals where Deal_Type like '%Referral Partner%'", "paged": True},
    'boxbyte_contacts': {"sql": "select Full_Name, Account_Name, Title, LI_Connect, Total_Meetings_Created, Created_Time from Contacts where Tag like '%BoxByte%'", "paged": True},
    'b2b_meetings': {"sql": f"select Who_Id, Start_DateTime, End_DateTime, Meeting_Status from Events where Who_Id.Tag like '%{B2B_TAG}%' order by Start_DateTime asc", "paged": True},
    'meetings': {"sql": "select Event_Title, Venue, Start_DateTime, Meeting_Status, Who_Id, Who_Id.Relationship_Type, Who_Id.Priority, Who_Id.Tag from Events where Start_DateTime >= '2026-08-17T00:00:00-05:00' order by Start_DateTime asc", "paged": True},
    # Who introduced us to whom (Contacts field "Introduced By (Contact)"): the Partner view lists the people each
    # signed partner introduced, with how to reach them (Hemang, Nov 7, 2026).
    # Only the bot's conversation notes, filtered in the COQL and never in the page: a blanket Notes pull would
    # drag the LinkedIn DM threads and the Fireflies notes (whose Participants line carries raw addresses) into
    # data.js, which the lock step encrypts wholesale.
    'contact_notes': {"sql": "select Note_Title, Note_Content, Parent_Id, Created_Time from Notes where Note_Title like 'Conversation note:%' order by id asc", "paged": True},
    # The Wishes tab: birthdays (birthday_no_year keeps the month and the day only) and Zoho's Geography, the one field that says where someone is.
    'wish_people': {"sql": "select Birthday, Other_Country from Contacts where Birthday is not null or Other_Country is not null order by id asc", "paged": True},
    'introductions': {"sql": "select Full_Name, Account_Name, Title, Email, Phone, LinkedIn, Relationship_Type, Tag, Priority, Introduced_By_Contact, Created_Time from Contacts where Introduced_By_Contact is not null order by Created_Time desc", "paged": True},
    # Introduced By People (multi-select, Hemang, Dec 7, 2026): one row per introduction in the linking module.
    # Merged into `introductions` by merge_introductions, so every reader keeps the single-lookup row shape.
    'intro_links': {"sql": "select People_Introduced.id, People_Introduced.Full_Name, People_Introduced.Account_Name, People_Introduced.Title, People_Introduced.Email, People_Introduced.Phone, People_Introduced.LinkedIn, People_Introduced.Relationship_Type, People_Introduced.Priority, People_Introduced.Created_Time, Introduced_By_People1 from Contacts_X_Contacts where id is not null order by id asc", "paged": True}
}


def env(name, default=None, required=False):
    value = os.environ.get(name, "").strip() or default
    if required and not value:
        sys.exit(f"Missing required environment variable {name}. Add it as a GitHub Actions secret.")
    return value


def request(url, *, data=None, headers=None, method="GET"):
    """HTTP request with retries on rate limits and server errors. Returns (status, body_text)."""
    body = None
    if data is not None:
        body = data if isinstance(data, bytes) else json.dumps(data).encode("utf-8")
    for attempt in range(1, RETRIES + 1):
        req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.status, resp.read().decode("utf-8")
        except urllib.error.HTTPError as err:
            text = err.read().decode("utf-8", errors="replace")
            if err.code in (429, 500, 502, 503, 504) and attempt < RETRIES:
                time.sleep(2 ** attempt)
                continue
            return err.code, text
        except urllib.error.URLError as err:
            if attempt < RETRIES:
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f"Network error calling {url}: {err.reason}") from err
        # A timeout while reading the response body is raised inside the `with`, as a bare
        # TimeoutError, which is not a URLError -- so the clause above never saw it and one slow
        # Zoho page discarded the whole build. That is what failed the 12:36 UTC run on Nov 23,
        # 2026, paging the dataset after wi_icp_people. ConnectionError and HTTPException are the
        # same class of mid-read failure and get the same backoff.
        except (TimeoutError, ConnectionError, http.client.HTTPException) as err:
            if attempt < RETRIES:
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError(f"{type(err).__name__} calling {url} after {RETRIES} attempts: {err}") from err
    raise RuntimeError(f"Gave up calling {url}")


def access_token(accounts_url, client_id, client_secret, refresh_token):
    params = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "client_id": client_id,
        "client_secret": client_secret,
        "refresh_token": refresh_token,
    }).encode("utf-8")
    status, text = request(f"{accounts_url}/oauth/v2/token", data=params,
                           headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        payload = {}
    if status != 200 or "access_token" not in payload:
        sys.exit(f"Zoho refused the refresh token (HTTP {status}): {payload.get('error', text[:300])}. "
                 "Check ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN, and the data center URLs.")
    return payload["access_token"]


def coql(api_domain, token, sql):
    status, text = request(f"{api_domain}/crm/v7/coql", data={"select_query": sql},
                           headers={"Authorization": f"Zoho-oauthtoken {token}", "Content-Type": "application/json"},
                           method="POST")
    if status == 204 or not text.strip():
        return [], False
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        raise RuntimeError(f"Zoho returned a non-JSON answer (HTTP {status}): {text[:300]}")
    if status != 200:
        raise RuntimeError(f"Zoho rejected the query (HTTP {status}): {payload.get('code')} {payload.get('message')}")
    info = payload.get("info") or {}
    return payload.get("data") or [], bool(info.get("more_records"))


def redact_unlinked_meetings(rows):
    """The site is public and the calendar also holds personal events. A meeting with no
    contact linked can't be credited to a campaign, so publish it without its title."""
    for row in rows:
        if not row.get("Who_Id"):
            row["Event_Title"] = "Meeting (no contact linked)"


def birthday_no_year(rows):
    """A birthday is wished by its day, so the year, which would say someone's age, never leaves this script."""
    for row in rows:
        day = str(row.get("Birthday") or "")
        row["Birthday"] = day[5:10] if re.match(r"^\d{4}-\d{2}-\d{2}", day) else None


ONLINE_VENUE = re.compile(r"https?://|teams\.microsoft|zoom\.us|meet\.google|webex|\b(?:microsoft teams|ms teams|teams meeting|zoom|google meet|skype|online|virtual|video call|phone call)\b", re.I)
NOT_A_PLACE = re.compile(r"^(?:tbd|tba|n/?a|none|call|phone|telephone|conference call|teams|web|video|remote|whatsapp|facetime)$", re.I)
# A venue that says someone will ring ("I will call you", "Call me on my cell") is a call, never a place.
CALL_WORDS = re.compile(r"\b(?:calls?|calling|phone|cell|whatsapp|facetime)\b", re.I)
IN_PERSON_TITLE = re.compile(r"\bin[\s-]person\b", re.I)
NOT_IN_PERSON_TITLE = re.compile(r"\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b", re.I)


def says_in_person(title):
    """The meeting's own title says people met in a room (the same rule as scripts/feed_derive.mjs)."""
    t = str(title or "")
    return bool(IN_PERSON_TITLE.search(t)) and not NOT_IN_PERSON_TITLE.search(t)


def real_place(venue):
    """The part of a Venue that is a place: not a link, not the name of a call service, not a filler word,
    and holding at least one letter. Outlook and Zoho join several locations with a semicolon."""
    for part in re.split(r"[;\n|]+", str(venue or "")):
        # a map link beside an address is dropped and the address kept; a part that is only a link is not a place
        text = re.sub(r"\s+", " ", re.sub(r"https?://\S+|www\.\S+", " ", part)).strip(" ,;-")
        if (text and not ONLINE_VENUE.search(text) and not CALL_WORDS.search(text) and not NOT_A_PLACE.match(text)
                and re.search(r"[A-Za-z]", text)):
            return text
    return ""


def classify_meeting_venue(rows):
    """Online or in person (Hemang, Dec 2, 2026). In person wins (Hemang, Dec 17, 2026): a join link sits on nearly
    every invite, so it says nothing about where people met, and a meeting in a room often has someone joining by
    video. In person when the title says so or the Venue holds a real place; otherwise online when the Venue is a
    join link or names a video service; an empty Venue with a plain title says nothing.
    The join link itself is never published: a link lets anyone into the meeting. A place is kept only
    on a meeting with a contact linked, since the calendar also holds personal events."""
    for row in rows:
        venue = (row.pop("Venue", None) or "").strip()
        row["Meet_Mode"] = None
        row["Venue"] = None
        place = real_place(venue)
        if place or says_in_person(row.get("Event_Title")):
            row["Meet_Mode"] = "in_person"
            if place and row.get("Who_Id"):
                row["Venue"] = place[:80]
        elif venue and ONLINE_VENUE.search(venue):
            row["Meet_Mode"] = "online"


# WhatsApp notes (the Chief of Staff bot files Hemang's and Mack's WhatsApp chats on the contact, Dec 8, 2026). Two kinds
# (the bot's contract of Dec 9, 2026). A history note, written once and never rewritten: title "WhatsApp: <chat>
# (<first> to <last>) [<thread>]", long chats split into "Part n of m", body opening [WA-THREAD:<thread>:P<n>]. And one
# note per chat per day for anything newer, updated in place through that day: title "WhatsApp: <chat>, <Mon D, YYYY>",
# body opening [WA-DAY:<thread>:<YYYY-MM-DD>] (an IST day). The <thread> hash is the chat's in both, so a thread is its
# history note plus every day note carrying its hash. Day notes are joined by hash alone, not by the record they sit
# on: on Dec 9, 2026 two chats had their day notes on a different Contact than their history note. A day note whose
# chat has no history note anywhere is held back, because only the history note says whether a chat is our own team's.
# The page never reads the raw notes: they carry the bot's own overview, which names personal matters, and whole
# internal team chats. parse_wa_threads keeps, per contact and thread, who wrote each message (our side, the contact
# themself, or someone else in a group) and the newest messages' text with addresses, phone numbers and links removed.
WA_QUERY = "select Note_Title, Note_Content, Parent_Id, Created_Time from Notes where Note_Title like 'WhatsApp:%' order by id asc"
WA_TITLE = re.compile(r"^WhatsApp:\s*(.*?)\s*\((\d{4}-\d\d-\d\d) to (\d{4}-\d\d-\d\d)\)\s*\[([0-9a-f]+)\]")
WA_MARK = re.compile(r"^\s*\[WA-(THREAD|DAY):([0-9a-f]+):[^\]\n]*\]")
WA_LINE = re.compile(r"^(\d{4}-\d\d-\d\d) (\d\d:\d\d)(?::\d\d)? (UTC|phone time) \| ([^:\n]{1,80}?): ?(.*)$")
WA_SYSTEM = re.compile(r"\b(added|joined|left|removed|changed (the )?(group|subject|icon)|created group|security code)\b", re.I)
WA_TEAM = {"mack", "hemang", "shruti", "himanshu", "vansh", "pulkit", "meera", "bilal"}
# Team phone numbers, kept as hashes so the public repo never carries them:
#   python3 -c "import hashlib,sys; print(hashlib.sha256(sys.argv[1].encode()).hexdigest()[:16])" DIGITS
WA_TEAM_PHONES = {"3af437217fbe864f"}
WA_KEEP = 40          # newest messages kept per thread
WA_TEXT = 400         # characters kept per message
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_URL = re.compile(r"https?://\S+|www\.\S+")
_PHONE = re.compile(r"\+?\d[\d ()-]{7,}\d")


def _digits(s):
    return re.sub(r"\D", "", s or "")


def _norm(s):
    return re.sub(r"[^a-z ]", "", (s or "").lower()).split()


def _scrub(text):
    text = _URL.sub("[link]", text)
    text = _EMAIL.sub("[address]", text)
    return _PHONE.sub("[number]", text)


def _wa_side(sender, person, one_to_one):
    s = sender.strip()
    low = s.lower()
    toks = _norm(s)
    d = _digits(s)
    if "techtranspire.com" in low or (toks and toks[0] in WA_TEAM) or (
            len(d) >= 10 and __import__("hashlib").sha256(d.encode()).hexdigest()[:16] in WA_TEAM_PHONES):
        return "ours"
    if person:
        first, last = _norm(person.get("First_Name")), _norm(person.get("Last_Name"))
        if first and last and first[0] in toks and last[-1] in toks:
            return "theirs"
        phones = {_digits(person.get(k))[-10:] for k in ("Phone", "Mobile") if len(_digits(person.get(k))) >= 10}
        if len(d) >= 10 and d[-10:] in phones:
            return "theirs"
    return "theirs" if one_to_one else "other"


def _wa_lines(body):
    """The message lines of one note: [day, HH:MM, exact, sender, text], continuation lines joined on."""
    lines, cur = [], None
    for line in body.split("\n"):
        lm = WA_LINE.match(line)
        if lm:
            cur = [lm.group(1), lm.group(2), lm.group(3) == "UTC", lm.group(4), lm.group(5)]
            lines.append(cur)
        elif cur is not None and line.startswith("  "):
            cur[4] += " " + line.strip()
        elif not line.strip():
            continue
        else:
            cur = None
    return lines


def parse_wa_threads(notes, people, stats=None):
    """One row per (contact, thread). people: {record id: {First_Name, Last_Name, Phone, Mobile}}.
    stats, when given, is filled with what was read: history and day notes, day notes joined to a thread, day notes
    sitting on another record than their chat's history note, day notes held back, and notes that could not be read."""
    threads, days = {}, {}
    st = {"history": 0, "day": 0, "day_joined": 0, "day_elsewhere": 0, "day_held": 0, "unread": 0}
    for n in notes:
        body = n.get("Note_Content") or ""
        parent = n.get("Parent_Id") or {}
        pid = parent.get("id")
        mark = WA_MARK.match(body)
        if mark and mark.group(1) == "DAY":
            st["day"] += 1
            days.setdefault(mark.group(2), []).append((pid, _wa_lines(body)))
            continue
        m = WA_TITLE.match(n.get("Note_Title") or "")
        if not m or not pid:
            st["unread"] += 1
            continue
        st["history"] += 1
        key = (pid, m.group(4))
        t = threads.setdefault(key, {"zid": pid, "mod": ((parent.get("module") or {}).get("api_name") or "Contacts"),
                                     "thread": m.group(4), "chat": _scrub(m.group(1))[:80], "first": m.group(2),
                                     "last": m.group(3), "group": False, "one": False, "internal": False,
                                     "cat": None, "_lines": [], "filed": n.get("Created_Time")})
        src = re.search(r"^Source: (.*)$", body, re.M)
        if src:
            t["group"] = "group chat" in src.group(1)
            t["one"] = "one-to-one" in src.group(1)
        cat = re.search(r"^Category: (\S+)", body, re.M)
        if cat:
            t["cat"] = cat.group(1)
        rel = re.search(r"^Relationship: (.*)$", body, re.M)
        if rel and re.search(r"\binternal\b|our own team", rel.group(1), re.I):
            t["internal"] = True
        t["_lines"].extend(_wa_lines(body))
    holders = {}
    for pid, h in threads:
        holders.setdefault(h, set()).add(pid)
    for h, items in days.items():
        on = holders.get(h)
        if not on:
            st["day_held"] += len(items)
            continue
        st["day_joined"] += len(items)
        st["day_elsewhere"] += sum(1 for pid, _ in items if pid not in on)
        for pid in on:
            for _, lines in items:
                threads[(pid, h)]["_lines"].extend(list(x) for x in lines)
    for t in threads.values():
        seen_days = [x[0] for x in t["_lines"]]
        if seen_days:
            t["first"], t["last"] = min(t["first"], min(seen_days)), max(t["last"], max(seen_days))
    if stats is not None:
        stats.update(st)
    out = []
    for (pid, _), t in threads.items():
        person = people.get(pid)
        msgs, seen = [], set()
        for day, hm, exact, sender, text in sorted(t.pop("_lines"), key=lambda x: (x[0], x[1])):
            if WA_SYSTEM.search(sender) and len(sender.split()) > 3:
                continue
            sig = (day, hm, sender, text[:60])
            if sig in seen:          # a message repeated across two parts or two exports
                continue
            seen.add(sig)
            side = _wa_side(sender, person, t["one"])
            text = _scrub(text.strip())
            empty = not text or re.fullmatch(r"\[(no text|photo|video|sticker|audio|document|image|gif|deleted)[^\]]*\]", text, re.I)
            by = (sender.split()[0] if side == "ours" else None)
            msgs.append({"at": f"{day}T{hm}:00Z" if exact else day, "exact": exact, "side": side,
                         "by": by.capitalize() if by else None, "t": None if empty else text[:WA_TEXT]})
        counts = {"ours": 0, "theirs": 0, "other": 0}
        for x in msgs:
            counts[x["side"]] += 1
        def newest(side, need_text=False):
            for x in reversed(msgs):
                if x["side"] == side and (x["t"] or not need_text):
                    return x
            return None
        lo, lt = newest("ours"), newest("theirs")
        words = sorted(len(x["t"].split()) for x in msgs if x["side"] == "theirs" and x["t"])
        t.update({"n": len(msgs), "ours_n": counts["ours"], "theirs_n": counts["theirs"], "other_n": counts["other"],
                  "last_ours": lo and lo["at"], "last_ours_by": lo and lo["by"],
                  "last_theirs": lt and lt["at"],
                  "their_words": words[len(words) // 2] if words else None,
                  "msgs": msgs[-WA_KEEP:]})
        out.append(t)
    return out


def wa_people(api_domain, token, notes):
    """First and last name and phone numbers of every record a WhatsApp note is filed on, to tell the contact's
    own messages from the rest of a group chat."""
    ids = {"Contacts": set(), "Leads": set()}
    for n in notes:
        p = n.get("Parent_Id") or {}
        mod = (p.get("module") or {}).get("api_name")
        if mod in ids and p.get("id"):
            ids[mod].add(p["id"])
    people = {}
    for mod, s in ids.items():
        s = sorted(s)
        for i in range(0, len(s), 50):
            rows, _ = coql(api_domain, token, f"select id, First_Name, Last_Name, Phone, Mobile from {mod} where id in ({','.join(s[i:i + 50])})")
            for r in rows:
                people[r["id"]] = r
    return people


def since_utc(days):
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT00:00:00+00:00")


def person_events(back_days=400):
    """Every meeting linked to a person from `back_days` ago onward, those still ahead included. The join link in
    Venue is turned into online or in person before anything is written out (classify_meeting_venue in main)."""
    return {"sql": f"select Event_Title, Venue, Start_DateTime, End_DateTime, Meeting_Status, Description, Who_Id from Events where (Who_Id is not null and Start_DateTime >= '{since_utc(back_days)}') order by Start_DateTime asc", "paged": True}


def person_tasks(task_days=180):
    """The tasks on people: the open ones, and those closed in the last `task_days`, so a finished one has its date."""
    return {"sql": f"select Subject, Due_Date, Status, Created_Time, Closed_Time, Who_Id from Tasks where (Who_Id is not null and (Status != 'Completed' or Closed_Time >= '{since_utc(task_days)}')) order by Created_Time asc", "paged": True}


def review_queries(days=120):
    """Datasets for the daily deal-signal review (scripts/deal_signals.mjs), fetched with --set review.

    Only Founder Network people, every deal (so a need can be checked against the deal already open for it), the
    bot's conversation notes and the descriptions of recent Founder Network meetings, and, for the suggested messages
    (scripts/fn_drafts.mjs), what our own systems hold about everyone who gets one: their meetings, tasks, Zoho Sign
    documents and introductions. Never published on its own: the review reads it inside the GitHub Actions job and
    seals only what it found.
    """
    since = since_utc(days)
    return {
        "fn_people": {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Title, Account_Name, Relationship_Type, Contact_Types, Tag, Priority, DO_NOT_CONTACT, Assigned, LinkedIn, LI_Connect, Mailing_Country from Contacts where Relationship_Type like '%Founder Network%' order by id asc", "paged": True},
        "review_deals": {"sql": "select Deal_Name, Deal_Type, Stage, Amount, Account_Name, Contact_Name, Referred_By_Contact, Next_Step, Description, Created_Time, Modified_Time from Deals where id is not null order by id asc", "paged": True},
        "fn_meeting_notes": {"sql": f"select Who_Id, Event_Title, Start_DateTime, Description from Events where (Who_Id.Relationship_Type like '%Founder Network%' and Start_DateTime >= '{since}') order by Start_DateTime asc", "paged": True},
        "contact_notes": QUERIES["contact_notes"],
        # Every contact, to tell which Contact a person in the Chief of Staff feed is and which campaign they are in
        # (scripts/missed_read.mjs, Hemang, Dec 10, 2026: follow-ups we may be missing with people outside the two
        # campaigns). Addresses are used only for that match; they never go into a prompt or a published row.
        # Since Dec 17, 2026 the suggested messages (scripts/fn_drafts.mjs) are written for every contact with a
        # conversation on record, so this also carries who owns them and their LinkedIn profile.
        # The day a contact was made tells a second, bare contact of someone the team already works with from a namesake
        # (Dec 23, 2026, scripts/draft_facts.mjs samePeople).
        "match_people": {"sql": "select Full_Name, First_Name, Last_Name, Email, Personal_Email, Additional_Email_1, Additional_Email_2, Title, Account_Name, Relationship_Type, Contact_Types, Tag, Priority, DO_NOT_CONTACT, Assigned, LinkedIn, LI_Connect, Mailing_Country, Created_Time from Contacts where id is not null order by id asc", "paged": True},
        # Company size where Zoho records it (Dec 18, 2026): what a person delivers is written to their Account only when
        # they run it or it is very small (scripts/provider_read.mjs runsFirm), since a consultant's Account is often
        # their employer.
        "account_sizes": {"sql": "select No_Of_employees from Accounts where No_Of_employees is not null order by id asc", "paged": True},
        # What the suggested messages are told as fact (Hemang, Dec 23, 2026): every meeting linked to a person, ahead and
        # behind, with what the calendar entry says; the tasks on them; the agreements in Zoho Sign; who introduced whom.
        # Until then a draft saw only a meeting's description, and thanked someone for one that was two weeks away.
        "brief_events": person_events(),
        "brief_tasks": person_tasks(),
        "sign_docs": QUERIES["sign_docs"],
        "introductions": QUERIES["introductions"],
        "wish_people": QUERIES["wish_people"],  # birthdays and Geography, for the wishes written ahead (scripts/wishes.mjs)
        "intro_links": QUERIES["intro_links"],
        # B2B partners the follow-up list ranks (Hemang, Dec 8, 2026): drafted and read for their reaction like Founder
        # Network people. Priority 1, 3 and signed 99 only; 5 is backlog and 9 or 11 is out.
        "b2b_review_people": {"sql": f"select Full_Name, First_Name, Last_Name, Email, Personal_Email, Title, Account_Name, Relationship_Type, Contact_Types, Tag, Priority, DO_NOT_CONTACT, Assigned, LinkedIn, LI_Connect, Mailing_Country from Contacts where (Tag like '%{B2B_TAG}%' and Priority in ('1','3','99')) order by id asc", "paged": True},
    }


def brief_queries(back_days=400, task_days=180):
    """Datasets for the meeting briefs (scripts/meeting_briefs.mjs), fetched with --set briefs.

    Everyone can have a meeting booked, so this reads every contact (no email address or phone number), every
    Meeting linked to a person from the last 400 days onward, the tasks on people (open ones, and those closed in the
    last 180 days, so a finished commitment has its date), every deal, the bot's conversation notes, Zoho Sign
    documents and the websites Zoho holds for companies. Never published on its own: the brief job reads it inside
    the GitHub Actions run and seals only the briefs it wrote.
    """
    review = review_queries()
    return {
        "brief_people": {"sql": "select Full_Name, First_Name, Last_Name, Title, Account_Name, Relationship_Type, Contact_Types, Tag, Priority, DO_NOT_CONTACT, Assigned, LinkedIn, LI_Connect from Contacts where id is not null order by id asc", "paged": True},
        # Addresses, read apart from brief_people and used only to tell which Contact a calendar guest is
        # (scripts/feed_derive.mjs matchPeople). They never go into a record, a prompt or a published row.
        "brief_emails": {"sql": "select Email, Personal_Email, Additional_Email_1, Additional_Email_2 from Contacts where (((Email is not null) or (Personal_Email is not null)) or ((Additional_Email_1 is not null) or (Additional_Email_2 is not null))) order by id asc", "paged": True},
        "brief_events": person_events(back_days),
        "brief_tasks": person_tasks(task_days),
        "brief_accounts": {"sql": "select Account_Name, Website from Accounts where Website is not null order by id asc", "paged": True},
        "review_deals": review["review_deals"],
        "contact_notes": QUERIES["contact_notes"],
        "sign_docs": QUERIES["sign_docs"],
    }


def ops_queries():
    """Datasets for the hourly ops job (scripts/ops_scan.mjs; Round 2, Dec 11, 2026), fetched with --set ops.

    Every deal (to find the signed client deals whose work may be finished), Zoho Sign documents, every contact's name,
    title and company (no address or phone, to tell who a document's sender is), and the bot's conversation notes.
    Never published on its own: the job reads it inside the GitHub Actions run and seals only what it found.
    """
    review = review_queries()
    briefs = brief_queries()
    return {
        "review_deals": review["review_deals"],
        "sign_docs": QUERIES["sign_docs"],
        "brief_people": briefs["brief_people"],
        "contact_notes": QUERIES["contact_notes"],
    }


def linkedin_queries():
    """Datasets for the LinkedIn refresh (scripts/li_refresh.mjs, Dec 23, 2026), fetched with --set linkedin.

    Every contact, to tell which one a LinkedIn connection is and which campaign they are in, and every company with its
    tags, to know which ones we are trying to reach. No email address or phone number, and never published on its own.
    """
    return {
        "li_people": {"sql": "select First_Name, Last_Name, Account_Name, Relationship_Type, Contact_Types, Tag, LinkedIn from Contacts where id is not null order by id asc", "paged": True},
        "li_accounts": {"sql": "select Account_Name, Tag from Accounts where id is not null order by id asc", "paged": True},
    }


def run_query(api_domain, token, sql, paged):
    if not paged:
        rows, _ = coql(api_domain, token, sql)
        return rows, False
    rows, offset = [], 0
    while True:
        page, more = coql(api_domain, token, f"{sql} limit {offset}, {PAGE_SIZE}")
        rows.extend(page)
        offset += len(page)
        if not more or not page:
            return rows, False
        if offset >= MAX_ROWS:
            return rows, True


def merge_introductions(old_rows, link_rows):
    """Return one row per (introduced person, introducer) from both Introduced By fields, in the old field's shape.

    The single lookup `Introduced_By_Contact` is kept untouched in Zoho while the team moves to the multi-select
    `Introduced_By_People` (linking module `Contacts_X_Contacts`), so a pair recorded in either field is published once.
    """
    out, seen = [], set()
    for r in old_rows:
        by = r.get("Introduced_By_Contact") or {}
        key = (str(r.get("id")), str(by.get("id")) if isinstance(by, dict) else "")
        if key in seen:
            continue
        seen.add(key)
        out.append(r)
    for r in link_rows:
        pid = r.get("People_Introduced.id")
        by = r.get("Introduced_By_People1")
        if not pid or not isinstance(by, dict) or not by.get("id"):
            continue
        key = (str(pid), str(by["id"]))
        if key in seen:
            continue
        seen.add(key)
        out.append({
            "id": str(pid),
            "Full_Name": r.get("People_Introduced.Full_Name"),
            "Account_Name": r.get("People_Introduced.Account_Name"),
            "Title": r.get("People_Introduced.Title"),
            "Email": r.get("People_Introduced.Email"),
            "Phone": r.get("People_Introduced.Phone"),
            "LinkedIn": r.get("People_Introduced.LinkedIn"),
            "Relationship_Type": r.get("People_Introduced.Relationship_Type"),
            "Priority": r.get("People_Introduced.Priority"),
            "Introduced_By_Contact": {"name": by.get("name"), "id": str(by["id"])},
            "Created_Time": r.get("People_Introduced.Created_Time"),
        })
    out.sort(key=lambda x: str(x.get("Created_Time") or ""), reverse=True)
    return out


# Advisors listed on the two websites (public repos), so the Founder Network page can tell an advisor we name
# publicly from one we are still pursuing (Hemang, Dec 7, 2026). Names and LinkedIn URLs only.
SITE_ADVISOR_SOURCES = (
    ("Tech Transpire", "https://raw.githubusercontent.com/True-Lean-Solutions/Tech-Transpire/main/site/src/data/advisors.json", "json"),
    ("True Lean Solutions", "https://raw.githubusercontent.com/True-Lean-Solutions/TLS-Website/main/src/data/team.ts", "team_ts"),
    ("True Lean Solutions", "https://raw.githubusercontent.com/True-Lean-Solutions/TLS-Website/main/src/data/advisor.ts", "advisor_ts"),
)


def parse_site_advisors(site, text, kind):
    rows = []
    if kind == "json":
        for a in (json.loads(text).get("advisors") or []):
            if a.get("name"):
                rows.append({"site": site, "name": a["name"], "linkedin": a.get("linkedin")})
        return rows
    if kind == "team_ts":
        m = re.search(r"export const advisors[^=]*=\s*\[(.*?)\n\];", text, re.S)
        block = m.group(1) if m else ""
        for entry in re.split(r"\n  \{", block):
            name = re.search(r"name:\s*'([^']+)'", entry)
            link = re.search(r"linkedin:\s*'([^']+)'", entry)
            if name:
                rows.append({"site": site, "name": name.group(1), "linkedin": link.group(1) if link else None})
        return rows
    name = re.search(r"name:\s*'([^']+)'", text)
    link = re.search(r"linkedin:\s*'([^']+)'", text)
    if name:
        rows.append({"site": site, "name": name.group(1), "linkedin": link.group(1) if link else None})
    return rows


def fetch_site_advisors():
    rows, seen = [], set()
    for site, url, kind in SITE_ADVISOR_SOURCES:
        status, text = request(url)
        if status != 200:
            raise RuntimeError(f"{url} answered {status}")
        for r in parse_site_advisors(site, text, kind):
            key = (r["site"], r["name"].lower())
            if key not in seen:
                seen.add(key)
                rows.append(r)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", default="site/data.js", help="where to write the data file")
    parser.add_argument("--set", default="site", choices=["site", "review", "briefs", "ops", "linkedin"],
                        help="site: every dataset the page reads; review: only what the deal-signal review reads; "
                             "briefs: only what the meeting briefs read; ops: only what the hourly ops job reads; "
                             "linkedin: only what the LinkedIn refresh reads")
    args = parser.parse_args()
    queries = {"review": review_queries, "briefs": brief_queries, "ops": ops_queries, "linkedin": linkedin_queries}[args.set]() if args.set != "site" else QUERIES

    accounts_url = env("ZOHO_ACCOUNTS_URL", "https://accounts.zoho.com").rstrip("/")
    api_domain = env("ZOHO_API_DOMAIN", "https://www.zohoapis.com").rstrip("/")
    token = access_token(accounts_url,
                         env("ZOHO_CLIENT_ID", required=True),
                         env("ZOHO_CLIENT_SECRET", required=True),
                         env("ZOHO_REFRESH_TOKEN", required=True))

    datasets, failures = {}, []
    for name, spec in queries.items():
        try:
            rows, cut = run_query(api_domain, token, spec["sql"], spec["paged"])
        except RuntimeError as err:
            failures.append(f"{name}: {err}")
            continue
        if name == "meetings":
            redact_unlinked_meetings(rows)
            classify_meeting_venue(rows)
        if name == "wish_people":
            birthday_no_year(rows)
        if name == "brief_events":
            classify_meeting_venue(rows)  # online or in person; the join link itself never leaves this process
        datasets[name] = {"status": "success", "data": {"data": rows, "info": {"count": len(rows), "more_records": cut}}}
        print(f"{name}: {len(rows)} rows{' (cut short)' if cut else ''}")

    if args.set not in ("ops", "linkedin"):  # neither job reads WhatsApp notes from Zoho
        try:
            wa_notes, _ = run_query(api_domain, token, WA_QUERY, True)
            wa_st = {}
            wa = parse_wa_threads(wa_notes, wa_people(api_domain, token, wa_notes), wa_st)
            datasets["wa_threads"] = {"status": "success", "data": {"data": wa, "info": {"count": len(wa), "more_records": False}}}
            print(f"wa_threads: {len(wa)} threads from {len(wa_notes)} WhatsApp notes "
                  f"({wa_st['history']} history, {wa_st['day']} day notes: {wa_st['day_joined']} joined to a thread, "
                  f"{wa_st['day_elsewhere']} of them filed on another record than the history note, "
                  f"{wa_st['day_held']} held back with no history note; {wa_st['unread']} not readable)")
        except RuntimeError as err:
            failures.append(f"wa_threads: {err}")

    links = datasets.pop("intro_links", None)
    if links is not None and "introductions" in datasets:
        merged = merge_introductions(datasets["introductions"]["data"]["data"], links["data"]["data"])
        datasets["introductions"]["data"]["data"] = merged
        datasets["introductions"]["data"]["info"]["count"] = len(merged)
        print(f"introductions: {len(merged)} rows after merging both Introduced By fields")

    if args.set != "site":
        if failures:
            sys.exit(f"Some {args.set} queries failed:\n  " + "\n  ".join(failures))
        out = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "datasets": datasets}
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"Wrote {args.out}")
        return

    # The advisors list is public website content; a failed fetch leaves the dataset out (the page then says the
    # website check did not run) rather than failing the whole build.
    try:
        adv = fetch_site_advisors()
        datasets["site_advisors"] = {"status": "success", "data": {"data": adv, "info": {"count": len(adv), "more_records": False}}}
        print(f"site_advisors: {len(adv)} rows")
    except (RuntimeError, ValueError) as err:
        print(f"site_advisors: skipped ({err})")

    if failures:
        sys.exit("Some queries failed, so the site was not updated:\n  " + "\n  ".join(failures))

    out = {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "datasets": datasets}
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    payload = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("window.__DASH_DATA__ = " + payload + ";\n")
    print(f"Wrote {args.out}")


if __name__ == "__main__":
    main()
