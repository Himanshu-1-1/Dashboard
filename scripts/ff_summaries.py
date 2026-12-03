#!/usr/bin/env python3
"""Fireflies meeting summaries for every Zoho contact (Hemang, Dec 2, 2026), for B2B Today's Meetings card.

Python standard library only. A daily Claude scheduled task (scripts/ff_summaries_task.md) writes two files into a
scratch folder D, then runs:

    python3 scripts/ff_summaries.py build D

  D/meetings.json   what Fireflies returned for the window, one object per recorded call:
                    {"ff": id, "at": ISO start, "title": str, "minutes": number, "summary": str|null,
                     "actions": str|null, "emails": [every attendee and participant address]}
  D/contacts.json   Zoho Contacts whose Email or Secondary_Email is one of those addresses:
                    [{"id": "...", "Email": "...", "Secondary_Email": "..."}]

and writes D/ff_summaries.json, one row per call per matched contact:

    {"key": "<ff>|<zoho id>", "zid", "ff", "at", "title", "mins", "summary", "actions"}

Rules, so nothing private or internal goes out:
  - a call with anyone at an excluded domain (asinpa.com) is dropped whole, as everywhere else on the dashboard;
  - a call whose title says it is an interview is dropped, and so is a personal call with Mack's family (FAMILY);
  - our own addresses never match a contact, and a call whose only outside attendees are teammates on personal
    addresses (TEAM_HASHES) is dropped, so internal calls (payroll, marketing) never attach to anyone;
  - email addresses and phone numbers are removed from the text, which is capped in length;
  - a call no contact matches produces no row.
The rows are sealed with scripts/seal.mjs and pushed as one more part on the ffsum-snapshot branch; the site build
joins every part by `key` (scripts/lock_site.mjs, APPEND), so this run never needs to read the previous one.
"""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

OUR_DOMAINS = {"techtranspire.com", "trueleansolutions.com", "akhani.us"}
EXCLUDED_DOMAINS = {"asinpa.com"}
# Teammates who join calls from personal addresses, kept as the first 16 hex characters of the SHA-256 of the
# lowercased address so the public repo never carries them. Add one with:
#   python3 -c "import hashlib,sys; print(hashlib.sha256(sys.argv[1].lower().encode()).hexdigest()[:16])" ADDRESS
TEAM_HASHES = {
    "1017cc6c36170dc6",
    "57e1f71ffe4470dd",
    "f4898623069707b0",
    "94ff97ef7462d1e4",  # Mack's personal address (Dec 4, 2026): without it every call he joined from it read as a family call
}


def is_team(addr):
    return hashlib.sha256(addr.lower().encode()).hexdigest()[:16] in TEAM_HASHES
INTERVIEW = re.compile(r"\binterview", re.I)
# Mack's family share his surname and join his calendar's personal calls (a child's class, Nov 3, 2026); a call with
# any outside address carrying it is personal and dropped whole.
FAMILY = re.compile(r"akhani", re.I)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b")
FF_RE = re.compile(r"^[A-Za-z0-9]{10,40}$")
SUMMARY_MAX = 1500
ACTIONS_MAX = 1200


def fail(msg):
    sys.exit("ff_summaries: " + msg)


def clean(text, cap):
    if text is None:
        return None
    t = PHONE_RE.sub("[phone number]", EMAIL_RE.sub("[email address]", str(text))).strip()
    if not t:
        return None
    return t if len(t) <= cap else t[: cap - 1].rsplit(" ", 1)[0] + "…"


def utc(at):
    try:
        d = datetime.fromisoformat(str(at).replace("Z", "+00:00"))
    except ValueError:
        fail(f"bad start time {at!r}")
    if d.tzinfo is None:
        fail(f"start time {at!r} has no zone")
    return d.astimezone(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def domain(addr):
    return addr.rsplit("@", 1)[-1].lower() if "@" in addr else ""


def build(d):
    meetings = json.loads((d / "meetings.json").read_text(encoding="utf-8"))
    contacts = json.loads((d / "contacts.json").read_text(encoding="utf-8"))
    if not isinstance(meetings, list) or not isinstance(contacts, list):
        fail("meetings.json and contacts.json must each hold a list")
    by_email = {}
    for c in contacts:
        cid = str(c.get("id") or "")
        if not cid.isdigit():
            fail(f"contact id {cid!r} is not a Zoho id")
        for f in ("Email", "Secondary_Email"):
            e = str(c.get(f) or "").strip().lower()
            if e and domain(e) not in OUR_DOMAINS and not is_team(e):
                by_email.setdefault(e, set()).add(cid)
    rows, seen = {}, set()
    stats = {"calls": 0, "excluded_domain": 0, "interview": 0, "personal": 0, "internal": 0, "unmatched": 0, "rows": 0}
    for m in meetings:
        ff = str(m.get("ff") or "")
        if not FF_RE.match(ff):
            fail(f"bad Fireflies id {ff!r}")
        if ff in seen:
            continue
        seen.add(ff)
        stats["calls"] += 1
        emails = {str(e).strip().lower() for e in (m.get("emails") or []) if e}
        if any(domain(e) in EXCLUDED_DOMAINS for e in emails):
            stats["excluded_domain"] += 1
            continue
        if any(FAMILY.search(e.split("@")[0]) for e in emails if domain(e) not in OUR_DOMAINS and not is_team(e)):
            stats["personal"] += 1
            continue
        if INTERVIEW.search(str(m.get("title") or "")):
            stats["interview"] += 1
            continue
        outside = {e for e in emails if domain(e) not in OUR_DOMAINS}
        external = {e for e in outside if not is_team(e)}
        if not external:
            stats["internal"] += 1
            continue
        zids = set()
        for e in external:
            zids |= by_email.get(e, set())
        if not zids:
            stats["unmatched"] += 1
            continue
        at = utc(m.get("at"))
        mins = m.get("minutes")
        mins = round(float(mins)) if isinstance(mins, (int, float)) else None
        for zid in sorted(zids):
            rows[ff + "|" + zid] = {
                "key": ff + "|" + zid, "zid": zid, "ff": ff, "at": at,
                "title": clean(m.get("title"), 160), "mins": mins,
                "summary": clean(m.get("summary"), SUMMARY_MAX), "actions": clean(m.get("actions"), ACTIONS_MAX),
            }
    out = sorted(rows.values(), key=lambda r: (r["at"], r["key"]))
    stats["rows"] = len(out)
    (d / "ff_summaries.json").write_text(json.dumps(out, ensure_ascii=False, indent=0), encoding="utf-8")
    print(json.dumps(stats))


def main():
    if len(sys.argv) != 3 or sys.argv[1] != "build":
        fail("usage: ff_summaries.py build D")
    build(Path(sys.argv[2]))


if __name__ == "__main__":
    main()
