#!/usr/bin/env python3
"""Mack's and Shruti's LinkedIn data exports -> the sealed pack the LinkedIn refresh job reads (scripts/li_refresh.mjs).

The exports, every message and the review files stay in a scratch folder. What the pack carries: public profile details
(name, title, company, profile address, the day connected), counts and times of one-to-one conversations, the day each
connection request was sent, and what a person decided by hand while reading here: a status label and a short note per
conversation, and a grade per new connection. Never message text, an email address or a phone number; pack refuses them.
The pack names people, so it only ever travels sealed (liexport.sealed.json on the orphan liexport-snapshot branch).

  facts  MACK_EXPORT SHRUTI_EXPORT OUT     OUT/lix_meta.json, lix_conns.json, lix_threads.json, lix_twoway.json,
                                           lix_invites.json and lix_months.json, straight from the two export folders
  pack   OUT                               checks OUT/lix_labels.json and OUT/lix_grades.json (written while reviewing,
                                           rules in scripts/li_review_task.md) against the facts; prints what to seal:

  node scripts/seal.mjs scripts/seal_key.pub.pem liexport.sealed.json lix_meta=OUT/lix_meta.json lix_conns=... \\
       lix_threads=... lix_twoway=... lix_invites=... lix_months=... lix_labels=... lix_grades=...

Rows (w is whose account: "mack" or "shruti"; s is the profile's address name, lowercase):
  lix_meta     w, as_of (the export's newest message, request or connection), day (the same as a day), conns, threads
  lix_conns    w, s, url, first, last, company, position, on (day connected); a closed account keeps only its day (s null)
  lix_threads  w, s, msgs, ours, theirs, first, last, last_in, last_out, last_from (us | them): one row per person, every
               message in which that person is the only other one
  lix_twoway   w, s, n_in, n_out, last_in, last_out (days): one row per person who wrote and was written to, in a chat where
               they are the only one who is neither Mack nor Shruti (Shruti often writes with Mack and the prospect in one)
  lix_invites  w, s, at, note (whether it carried a note): the latest request sent to each person. LinkedIn's file keeps a
               request after it was accepted, so it is pending only while that person is not in lix_conns
  lix_months   Mack's requests by month, as li_outreach (scripts/li_export.py)
  lix_labels   w, s, last (the thread's last time the label was written for), status, reply_needed, met_on, note,
               respond (Shruti's only: how to answer)
  lix_grades   w, s, fit (A | B | C | X), type, client, why, refer, ind (industry key, optional), re (true when someone
               already graded changed jobs and was graded again)
"""
import csv
import json
import os
import re
import sys
from datetime import datetime, timezone
from urllib.parse import unquote

csv.field_size_limit(10 ** 9)
STATUSES = {'talking', 'they_wrote', 'said_yes', 'declined', 'no_reply', 'pitching', 'pleasantries'}
TYPES = {'EMPLOYEE', 'ENTERPRISE_EXEC', 'IT_SERVICES', 'STAFFING', 'MGMT_CONSULT', 'ADVISOR_FIN', 'AGENCY', 'SALES_BD',
         'COACH', 'ERP_CRM', 'VENDOR_ALLIANCE', 'FRACTIONAL', 'INVESTOR'}
INDUSTRIES = {'tech', 'prof', 'fin', 'health', 'mfg', 'logi', 're', 'retail', 'media', 'edu', 'gov', 'np', 'energy', 'indep'}
OPENER = re.compile(r'ERP/MSP/consulting space', re.I)
EMAIL = re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+')
PHONE = re.compile(r'\+?\(?\d[\d\s().-]{8,}\d')
URL = re.compile(r'https?://|www\.', re.I)
DAY = re.compile(r'^\d{4}-\d\d-\d\d$')


def slug(u):
    m = re.search(r'linkedin\.com/(?:in|pub)/([^/?#\s]+)', u or '', re.I)
    return unquote(m.group(1)).lower().rstrip('/') if m else None


def iso(dt):
    return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def msg_time(s):
    return iso(datetime.strptime(s.strip(), '%Y-%m-%d %H:%M:%S UTC').replace(tzinfo=timezone.utc))


def inv_time(s):
    return iso(datetime.strptime(s.strip(), '%m/%d/%y, %I:%M %p').replace(tzinfo=timezone.utc))


def rows_of(path):
    return csv.DictReader(open(path, encoding='utf-8-sig', errors='replace'))


def connections(path):
    lines = open(path, encoding='utf-8-sig', errors='replace').read().splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith('First Name'))
    return csv.DictReader(lines[start:])


def own_slug(export, first):
    """Whose account this is: the sender in more messages than anyone else. Profile.csv must agree on the first name, so
    an export filed under the wrong name stops here (a zip named for one person has held the other's before)."""
    prof = next(rows_of(export + '/Profile.csv'))
    if prof['First Name'].strip().lower() != first:
        sys.exit('%s holds the export of %s, not %s' % (export, prof['First Name'], first))
    count = {}
    for r in rows_of(export + '/messages.csv'):
        k = slug(r['SENDER PROFILE URL'])
        count[k] = count.get(k, 0) + 1
    count.pop(None, None)
    return max(count, key=count.get)


def clean(s):
    return re.sub(r'\s+', ' ', s or '').strip()


def facts(who, export, me, both):
    conns, seen = [], set()
    for r in connections(export + '/Connections.csv'):
        k = slug(r.get('URL'))
        if (k and k in seen) or not clean(r.get('Connected On')):
            continue
        if k:
            seen.add(k)
        conns.append({'w': who, 's': k, 'url': clean(r['URL']), 'first': clean(r['First Name']), 'last': clean(r['Last Name']),
                      'company': clean(r['Company']), 'position': clean(r['Position']),
                      'on': datetime.strptime(r['Connected On'].strip(), '%d %b %Y').strftime('%Y-%m-%d')})
    convs, chats, months = {}, {}, {}
    for r in rows_of(export + '/messages.csv'):
        if not r['DATE']:
            continue
        chats.setdefault(r['CONVERSATION ID'], []).append(r)
        parts = {slug(r['SENDER PROFILE URL'])} | {slug(u) for u in (r['RECIPIENT PROFILE URLS'] or '').split(',')}
        parts.discard(None)
        parts.discard(me)
        if len(parts) == 1:
            convs.setdefault(parts.pop(), []).append((msg_time(r['DATE']), slug(r['SENDER PROFILE URL']) == me, r['CONTENT'] or ''))
    threads = []
    for k, ms in sorted(convs.items()):
        ms.sort(key=lambda m: m[0])
        ours, theirs = [m[0] for m in ms if m[1]], [m[0] for m in ms if not m[1]]
        threads.append({'w': who, 's': k, 'msgs': len(ms), 'ours': len(ours), 'theirs': len(theirs), 'first': ms[0][0], 'last': ms[-1][0],
                        'last_in': theirs[-1] if theirs else None, 'last_out': ours[-1] if ours else None, 'last_from': 'us' if ms[-1][1] else 'them'})
    talks = {}
    for ms in chats.values():
        others = {slug(r['SENDER PROFILE URL']) for r in ms} | {slug(u) for r in ms for u in (r['RECIPIENT PROFILE URLS'] or '').split(',')}
        others -= both | {None}
        if len(others) != 1:
            continue
        t = talks.setdefault(others.pop(), {'n_in': 0, 'n_out': 0, 'last_in': '', 'last_out': ''})
        for r in ms:
            k = 'out' if slug(r['SENDER PROFILE URL']) in both else 'in'
            t['n_' + k] += 1
            t['last_' + k] = max(t['last_' + k], msg_time(r['DATE'])[:10])
    twoway = [{'w': who, 's': k, **t} for k, t in sorted(talks.items()) if t['n_in'] and t['n_out']]
    invites = {}
    blank = {'sent': 0, 'sent_note': 0, 'accepted': 0, 'accepted_note': 0, 'opener_sent': 0, 'opener_replied': 0}
    for r in rows_of(export + '/Invitations.csv'):
        if r['Direction'] != 'OUTGOING':
            continue
        k, t, note = slug(r['inviteeProfileUrl']), inv_time(r['Sent At']), bool(r['Message'].strip())
        if k and (k not in invites or t > invites[k][0]):
            invites[k] = (t, note)
        m = months.setdefault(t[:7], {'month': t[:7], **blank})
        m['sent'] += 1
        m['sent_note'] += note
        m['accepted'] += k in seen
        m['accepted_note'] += k in seen and note
    for ms in convs.values():
        first = next((m for m in ms if m[1] and OPENER.search(m[2])), None)
        if first:
            m = months.setdefault(first[0][:7], {'month': first[0][:7], **blank})
            m['opener_sent'] += 1
            m['opener_replied'] += any(not x[1] and x[0] > first[0] for x in ms)
    as_of = max([t['last'] for t in threads] + [v[0] for v in invites.values()] + [c['on'] + 'T00:00:00Z' for c in conns])
    return ({'w': who, 'as_of': as_of, 'day': as_of[:10], 'conns': len(conns), 'threads': len(threads)}, conns, threads, twoway,
            [{'w': who, 's': k, 'at': v[0], 'note': v[1]} for k, v in sorted(invites.items())], sorted(months.values(), key=lambda r: r['month']))


def dump(d, name, rows):
    with open('%s/%s.json' % (d, name), 'w', encoding='utf-8') as fh:
        json.dump(rows, fh, ensure_ascii=False)


def load(d, name):
    path = '%s/%s.json' % (d, name)
    return json.load(open(path, encoding='utf-8')) if os.path.exists(path) else []


def refuse(what, text, words=None):
    t = str(text or '')
    if EMAIL.search(t) or URL.search(t) or PHONE.search(t):
        sys.exit('%s holds an email address, a link or a phone number' % what)
    if words and len(t.split()) > words:
        sys.exit('%s runs over %d words' % (what, words))


def check(d):
    threads = {(t['w'], t['s']): t for t in load(d, 'lix_threads')}
    conns = {(c['w'], c['s']) for c in load(d, 'lix_conns') if c['s']}
    seen = set()
    for r in load(d, 'lix_labels'):
        k = (r.get('w'), r.get('s'))
        at = 'label %s/%s' % k
        if k in seen or k not in threads:
            sys.exit('%s: %s' % (at, 'written twice' if k in seen else 'no such conversation'))
        seen.add(k)
        if r.get('last') != threads[k]['last'] or r.get('status') not in STATUSES or not isinstance(r.get('reply_needed'), bool):
            sys.exit('%s: last, status or reply_needed is wrong' % at)
        if r['reply_needed'] and threads[k]['last_from'] == 'us':
            sys.exit('%s: a reply is marked as owed, but the last message is ours' % at)
        if r.get('met_on') is not None and not (DAY.match(str(r['met_on'])) and r['met_on'] <= threads[k]['last'][:10]):
            sys.exit('%s: met_on is not a day up to the last message' % at)
        refuse(at + ' note', r.get('note'), 15)
        refuse(at + ' respond', r.get('respond'), 15)
    graded = set()
    for r in load(d, 'lix_grades'):
        k = (r.get('w'), r.get('s'))
        at = 'grade %s/%s' % k
        if k in graded or k not in conns:
            sys.exit('%s: %s' % (at, 'written twice' if k in graded else 'not a connection'))
        graded.add(k)
        if r.get('fit') not in ('A', 'B', 'C', 'X') or r.get('type') not in TYPES or not isinstance(r.get('client'), bool) or not clean(r.get('why')):
            sys.exit('%s: fit, type, client or why is wrong' % at)
        if r.get('ind') is not None and r['ind'] not in INDUSTRIES:
            sys.exit('%s: unknown industry %s' % (at, r['ind']))
        if (r['fit'] in ('A', 'B')) != bool(clean(r.get('refer'))):
            sys.exit('%s: refer goes with fit A or B, and only with them' % at)
        refuse(at + ' why', r['why'], 20)
        refuse(at + ' refer', r.get('refer'), 15)
    print('labels %d, grades %d: ready to seal' % (len(seen), len(graded)))


if __name__ == '__main__':
    if len(sys.argv) == 5 and sys.argv[1] == 'facts':
        out = sys.argv[4].rstrip('/')
        os.makedirs(out, exist_ok=True)
        a, b = sys.argv[2].rstrip('/'), sys.argv[3].rstrip('/')
        me, her = own_slug(a, 'mack'), own_slug(b, 'shruti')
        mm, mc, mt, mw, mi, mo = facts('mack', a, me, {me, her})
        sm, sc, st, sw, si, _ = facts('shruti', b, her, {me, her})
        for name, rows in (('lix_meta', [mm, sm]), ('lix_conns', mc + sc), ('lix_threads', mt + st), ('lix_twoway', mw + sw), ('lix_invites', mi + si), ('lix_months', mo)):
            dump(out, name, rows)
        print(json.dumps([mm, sm]))
    elif len(sys.argv) == 3 and sys.argv[1] == 'pack':
        check(sys.argv[2].rstrip('/'))
    else:
        sys.exit(__doc__)
