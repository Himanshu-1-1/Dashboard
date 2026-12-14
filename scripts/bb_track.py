#!/usr/bin/env python3
"""Box Byte outreach tracker: build dataset `bb_track` from the LinkedIn exports of the accounts Box Byte runs.

Python standard library only. Inputs stay in a scratch folder, never in the repo:
  --acc name=folder   one LinkedIn data export per account (messages.csv, Connections.csv, Invitations.csv); repeatable
  --labels file       hand review of each reply, {"<account>|<profile slug>": "yes|open|ask|later|no|stop|pitch|notbb"}
  --handoffs file     people Box Byte handed to Mack in the team WhatsApp group, [{"n", "s", "at"}]
  --start YYYY-MM-DD  first day of Box Byte's outreach (2026-08-18)
  --out file          JSON list of rows, for scripts/seal.mjs

Rows (no message text, email address or phone number ever leaves this script):
  {kind: 'lead', acc, s, n, t, co, inv, con, fo, lo, li, no, ni, first, lab, ho}
      one row per account and person our side wrote to (or who replied) on or after --start;
      inv = request sent, con = connected, fo/lo = first/last message from us, li = last from them,
      no/ni = counts each way, first = 'us' or 'them', lab = the reviewed reading of their reply, ho = handed to Mack on
  {kind: 'handoff', s, n, at}             a person Box Byte posted to the group for Mack
  {kind: 'month', acc, m, inv, acc_n, msg, rep}   requests sent, accepted, people written to, people who replied, by month
  {kind: 'export', acc, as_of}            the newest activity in that account's export
Profile.csv is read first: each export must be the account it is named for.
"""
import argparse, collections, csv, datetime as dt, json, re, sys, urllib.parse

LABELS = {'yes', 'open', 'ask', 'later', 'no', 'stop', 'pitch', 'notbb'}
EMAIL = re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+')
PHONE = re.compile(r'(?<![\w-])\+?\d[\d ().-]{8,}\d(?![\w-])')


def slug(u):
    m = re.search(r'linkedin\.com/in/([^/?#]+)', u or '')
    return urllib.parse.unquote(m.group(1)).lower().rstrip('/') if m else ''


def read_csv(path):
    text = open(path, encoding='utf-8-sig').read().split('\n')
    start = next((i for i, l in enumerate(text) if l.startswith(('First Name', 'From,', '"CONVERSATION ID"', 'CONVERSATION ID'))), 0)
    return list(csv.DictReader(text[start:]))


def inv_day(s):
    d = s.strip().strip('"').split(',')[0]
    m, dd, y = d.split('/')
    return f'20{int(y) % 100:02d}-{int(m):02d}-{int(dd):02d}'


def con_day(s):
    return dt.datetime.strptime(s.strip(), '%d %b %Y').strftime('%Y-%m-%d') if s.strip() else None


def utc(s):
    return s.replace(' UTC', 'Z').replace(' ', 'T') if s else None


def build_account(acc, folder, labels, start):
    prof = read_csv(f'{folder}/Profile.csv')
    if not prof:
        sys.exit(f'{acc}: Profile.csv is empty')
    who = (prof[0].get('First Name', '') + ' ' + prof[0].get('Last Name', '')).strip()
    if acc.lower() not in who.lower().replace(' ', ''):
        sys.exit(f'{acc}: Profile.csv belongs to "{who}". Check the export before building.')
    msgs = read_csv(f'{folder}/messages.csv')
    mine = collections.Counter(slug(r['SENDER PROFILE URL']) for r in msgs if r['FROM'].split()[:1] == who.split()[:1])
    me = mine.most_common(1)[0][0]
    cons = {slug(r['URL']): r for r in read_csv(f'{folder}/Connections.csv') if slug(r.get('URL'))}
    invs = {}
    for r in read_csv(f'{folder}/Invitations.csv'):
        if r.get('Direction') != 'OUTGOING':
            continue
        d = inv_day(r['Sent At'])
        if d >= start:
            invs[slug(r['inviteeProfileUrl'])] = d
    convs = collections.defaultdict(list)
    for r in msgs:
        convs[r['CONVERSATION ID']].append(r)
    rows, newest = {}, ''
    for ms in convs.values():
        ms.sort(key=lambda r: r['DATE'])
        parts = set()
        for r in ms:
            parts.add(slug(r['SENDER PROFILE URL']))
            parts.update(slug(u) for u in (r['RECIPIENT PROFILE URLS'] or '').split(','))
        parts -= {me, ''}
        if len(parts) != 1:
            continue
        s = parts.pop()
        outs = [r for r in ms if slug(r['SENDER PROFILE URL']) == me]
        ins = [r for r in ms if slug(r['SENDER PROFILE URL']) != me]
        if not outs or outs[0]['DATE'][:10] < start:
            continue
        lab = labels.get(f'{acc}|{s}')
        if lab and lab not in LABELS:
            sys.exit(f'{acc}|{s}: unknown label {lab}')
        if lab == 'notbb':
            continue
        if ins and not lab:
            sys.exit(f'{acc}|{s}: they replied but there is no reviewed label. Review it before building.')
        c = cons.get(s, {})
        name = ins[0]['FROM'] if ins else outs[0]['TO']
        row = {'kind': 'lead', 'acc': acc, 's': s, 'n': name.strip(),
               't': (c.get('Position') or '').strip()[:120] or None, 'co': (c.get('Company') or '').strip()[:80] or None,
               'inv': invs.get(s), 'con': con_day(c['Connected On']) if c.get('Connected On') else None,
               'fo': utc(outs[0]['DATE']), 'lo': utc(outs[-1]['DATE']), 'li': utc(ins[-1]['DATE']) if ins else None,
               'no': len(outs), 'ni': len(ins), 'first': 'us' if ms[0] in outs else 'them', 'lab': lab}
        prev = rows.get(s)
        if not prev or (row['lo'] or '') > (prev['lo'] or ''):
            rows[s] = row
        newest = max(newest, ms[-1]['DATE'])
    month = collections.defaultdict(lambda: collections.Counter())
    for s, d in invs.items():
        month[d[:7]]['inv'] += 1
        cd = con_day(cons[s]['Connected On']) if s in cons else None
        if cd and cd >= d:
            month[d[:7]]['acc_n'] += 1
    for r in rows.values():
        month[r['fo'][:7]]['msg'] += 1
        if r['ni']:
            month[r['fo'][:7]]['rep'] += 1
    newest = max([newest[:10]] + list(invs.values()))
    months = [{'kind': 'month', 'acc': acc, 'm': m, 'inv': c['inv'], 'acc_n': c['acc_n'], 'msg': c['msg'], 'rep': c['rep']} for m, c in sorted(month.items())]
    return list(rows.values()), months, {'kind': 'export', 'acc': acc, 'as_of': newest}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--acc', action='append', required=True)
    ap.add_argument('--labels', required=True)
    ap.add_argument('--handoffs', required=True)
    ap.add_argument('--start', default='2026-08-18')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    labels = json.load(open(a.labels))
    labels = {k.split('|')[0] + '|' + urllib.parse.unquote(k.split('|', 1)[1]).lower(): v for k, v in labels.items()}
    out = []
    for spec in a.acc:
        acc, folder = spec.split('=', 1)
        leads, months, exp = build_account(acc, folder, labels, a.start)
        out += leads + months + [exp]
        print(f'{acc}: {len(leads)} people written to, {sum(1 for r in leads if r["ni"])} replied, export through {exp["as_of"]}')
    ho = json.load(open(a.handoffs))
    by = {}
    for h in ho:
        by[h['s']] = h['at']
        out.append({'kind': 'handoff', 's': h['s'], 'n': h['n'], 'at': h['at']})
    for r in out:
        if r['kind'] == 'lead' and r['s'] in by:
            r['ho'] = by[r['s']]
    text = ' '.join(str(r.get(k) or '') for r in out for k in ('n', 't', 'co'))
    if EMAIL.search(json.dumps(out, ensure_ascii=False)) or PHONE.search(text):
        sys.exit('Refusing to write: an email address or phone number would leave the scratch folder.')
    json.dump(out, open(a.out, 'w'), ensure_ascii=False)
    print(f'{len(out)} rows written to {a.out}')


if __name__ == '__main__':
    main()
