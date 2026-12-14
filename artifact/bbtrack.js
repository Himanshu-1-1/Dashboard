/* Box Byte outreach tracker (Hemang, Dec 14, 2026, after the Dec 13 call with Mack and Shruti and the LinkedIn
   exports of the four accounts Box Byte runs for us: Hemang, Arjun, Deep and Sneha). Public passcode-locked site only.

   Box Byte sends connection requests and messages from our own LinkedIn accounts and hands the people who answer to
   Mack in the team WhatsApp group. Dataset `bb_track` (scripts/bb_track.py, sealed as bbtrack.sealed.json on the
   orphan bbtrack-snapshot branch) holds, per account, everyone our side wrote to since Aug 18, 2026, the dates each
   way, and a reviewed reading of each reply; plus the monthly counts of requests sent and accepted, and the people
   handed to Mack. No message text travels.

   The rules from the call: a Box Byte lead carries the BoxByte tag and Introduced By Vivekanand Kirubanandan in Zoho;
   a lead who wants to talk is at Priority 1, one who declined at 9, one who asked us to stop at 11. Matthew Hatterman
   is the one exception (introduced by Vivek himself, no tag), and he is not in Box Byte's records, so nothing here
   flags him. Tags are easy to lose by accident, so the page checks Zoho against Box Byte's own records both ways.
   Rules are pure (window.CC_BBT, module.exports; tests/bbtrack.test.mjs, synthetic). Read-only. */
(() => {
  const str = (v) => (v == null ? '' : String(v));
  const VIVEK_ID = '6988700000008322020';
  const VIVEK = /vivekanand\s+kirubanandan/i;
  const TAG = /(^|,\s*)BoxByte(\s*,|$)/i;
  const LIVE = new Set(['yes', 'ask', 'open', 'later']);
  const READ = {
    yes: 'Wants to talk', ask: 'Asked what this is about', open: 'Friendly, no ask yet', later: 'Not now, maybe later',
    no: 'Declined', stop: 'Asked us to stop', pitch: 'Pitched us, or is looking for work',
  };
  const RANK = { yes: 7, ask: 6, open: 5, later: 4, pitch: 3, no: 2, stop: 1 };
  const ACC = { hemang: 'Hemang', arjun: 'Arjun', deep: 'Deep', sneha: 'Sneha' };
  const WANT = { yes: '1', ask: '1', open: '1', later: '1', no: '9', stop: '11' };
  const normName = (s) => str(s).split(',')[0].normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|md|phd|mba|jr|sr|ii|iii)\b\.?/g, ' ').replace(/[^a-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
  const firstLast = (s) => { const w = normName(s).split(' ').filter(Boolean); return w.length >= 2 ? w[0] + ' ' + w[w.length - 1] : null; };

  /* rows: bb_track; contacts: qa_contact_rows; intros: introductions (id, Introduced_By_Contact(_id)); meetings: Zoho
     Events (Who_Id_id, Start_DateTime); now: ms. Returns null until rows and contacts are there. */
  const build = (rows, contacts, intros, meetings, now) => {
    if (!Array.isArray(rows) || !Array.isArray(contacts) || !contacts.length) return null;
    const t = now || Date.now();
    const bySlug = new Map(); const byName = new Map();
    contacts.forEach((c) => {
      if (c && c.li_slug) bySlug.set(c.li_slug, c);
      const k = firstLast(c && c.name);
      if (k) byName.set(k, byName.has(k) ? false : c);
    });
    const vivek = new Set();
    (intros || []).forEach((r) => { if (r && (str(r.Introduced_By_Contact_id) === VIVEK_ID || VIVEK.test(str(r.Introduced_By_Contact)))) vivek.add(str(r.id)); });
    const met = new Map();
    (meetings || []).forEach((m) => {
      const id = str(m && m.Who_Id_id); const at = Date.parse(m && m.Start_DateTime);
      if (id && at && at <= t) met.set(id, Math.max(met.get(id) || 0, at));
    });
    const handed = new Map();
    const people = new Map(); const months = []; const exports = [];
    rows.forEach((r) => {
      if (!r) return;
      if (r.kind === 'month') { months.push(r); return; }
      if (r.kind === 'export') { exports.push(r); return; }
      if (r.kind === 'handoff') { handed.set(str(r.s), r); return; }
      if (r.kind !== 'lead') return;
      const s = str(r.s);
      const p = people.get(s) || { s, n: r.n, t: r.t, co: r.co, rows: [], accs: [], lab: null, labAt: '', li: null, lo: null, ho: r.ho || null };
      p.rows.push(r); if (!p.accs.includes(r.acc)) p.accs.push(r.acc);
      if (!p.t && r.t) p.t = r.t; if (!p.co && r.co) p.co = r.co;
      if (r.li && (r.li > str(p.li))) p.li = r.li;
      if (r.lo && (r.lo > str(p.lo))) p.lo = r.lo;
      if (r.lab && (r.li || '') >= p.labAt) { p.lab = r.lab; p.labAt = r.li || ''; }
      people.set(s, p);
    });
    handed.forEach((h, s) => { if (!people.has(s)) people.set(s, { s, n: h.n, t: null, co: null, rows: [], accs: [], lab: null, labAt: '', li: null, lo: null, ho: h.at }); else people.get(s).ho = h.at; });
    const matchedIds = new Set();
    const list = [...people.values()].map((p) => {
      let c = bySlug.get(p.s) || null; let by = c ? 'LinkedIn' : null;
      if (!c) { const k = firstLast(p.n); const hit = k ? byName.get(k) : null; if (hit) { c = hit; by = 'name'; } }
      if (c) matchedIds.add(str(c.id));
      const owed = p.rows.some((r) => r.li && (!r.lo || r.li > r.lo)) && LIVE.has(p.lab);
      const zid = c ? str(c.id) : null;
      return {
        ...p, rows: undefined, c, by, zid, tagged: !!(c && TAG.test(str(c.tags))), vivek: !!(zid && vivek.has(zid)),
        priority: c ? c.priority : null, met: zid ? met.get(zid) || null : null, owed, live: LIVE.has(p.lab),
        replied: p.rows.some((r) => r.ni > 0), written: p.rows.some((r) => r.no > 0),
        hoRows: p.rows,
      };
    });
    const leads = list.filter((p) => p.replied || p.ho);
    const notInZoho = leads.filter((p) => !p.c && (p.live || p.ho)).sort((a, b) => str(b.li || b.ho).localeCompare(str(a.li || a.ho)));
    const notCredited = leads.filter((p) => p.c && !p.c.staff && (!p.tagged || !p.vivek)).sort((a, b) => str(a.n).localeCompare(str(b.n)));
    const prio = leads.filter((p) => p.c && !p.c.staff && WANT[p.lab] && p.priority !== WANT[p.lab] && !(WANT[p.lab] === '1' && p.priority === '99')).map((p) => ({ ...p, want: WANT[p.lab] }));
    const tagged = contacts.filter((c) => c && TAG.test(str(c.tags)));
    const unknown = tagged.filter((c) => !matchedIds.has(str(c.id))).map((c) => ({ c, zid: str(c.id), n: c.name, co: c.account, priority: c.priority, tagged: true, vivek: vivek.has(str(c.id)) }));
    const unknownLow = unknown.filter((u) => u.priority === '3' || u.priority === '5' || !u.priority);
    const owed = leads.filter((p) => p.owed).sort((a, b) => str(b.li).localeCompare(str(a.li)));
    const handoffs = list.filter((p) => p.ho).sort((a, b) => str(b.ho).localeCompare(str(a.ho)));
    return { people: list, leads, notInZoho, notCredited, prio, unknown, unknownLow, owed, handoffs, months, exports, taggedTotal: tagged.length };
  };

  /* Funnel for one account or all ('' = all): from the monthly rows and the people. */
  const funnel = (d, acc) => {
    const mo = d.months.filter((m) => !acc || m.acc === acc);
    const ppl = d.people.filter((p) => p.hoRows.some((r) => !acc || r.acc === acc));
    const rowsOf = (p) => p.hoRows.filter((r) => !acc || r.acc === acc);
    const sum = (k) => mo.reduce((n, m) => n + (m[k] || 0), 0);
    const written = ppl.filter((p) => rowsOf(p).some((r) => r.no > 0));
    const replied = written.filter((p) => rowsOf(p).some((r) => r.ni > 0));
    const lab = (p) => { const rs = rowsOf(p).filter((r) => r.lab).sort((a, b) => str(b.li).localeCompare(str(a.li))); return rs.length ? rs[0].lab : null; };
    const by = (set) => replied.filter((p) => set.includes(lab(p)));
    return {
      inv: sum('inv'), accepted: sum('acc_n'), written, replied,
      yes: by(['yes']), asked: by(['ask', 'open', 'later']), no: by(['no', 'stop']), pitch: by(['pitch']),
      months: [...new Set(mo.map((m) => m.m))].sort().map((m) => {
        const r = mo.filter((x) => x.m === m);
        return { m, inv: r.reduce((n, x) => n + (x.inv || 0), 0), acc: r.reduce((n, x) => n + (x.acc_n || 0), 0), msg: r.reduce((n, x) => n + (x.msg || 0), 0), rep: r.reduce((n, x) => n + (x.rep || 0), 0) };
      }),
    };
  };

  const csvOf = (list) => {
    const q = (v) => '"' + str(v).replace(/"/g, '""') + '"';
    const head = ['First Name', 'Last Name', 'Title', 'Account Name', 'LinkedIn', 'Priority', 'Tag', 'Introduced By', 'Description'];
    const lines = list.map((p) => {
      const w = str(p.n).split(',')[0].trim().split(/\s+/);
      const desc = `Box Byte lead through ${p.accs.map((a) => ACC[a] || a).join(' and ')}'s LinkedIn. ${p.lab ? READ[p.lab] + (p.li ? ' (last reply ' + str(p.li).slice(0, 10) + ')' : '') + '.' : ''}${p.ho ? ' Handed to Mack ' + p.ho + '.' : ''}`.trim();
      return [w[0], w.slice(1).join(' '), p.t || '', p.co || '', 'https://www.linkedin.com/in/' + p.s + '/', WANT[p.lab] || '1', 'BoxByte', 'Vivekanand Kirubanandan', desc].map(q).join(',');
    });
    return [head.map(q).join(','), ...lines].join('\r\n');
  };

  const API = { build, funnel, csvOf, READ, WANT, ACC, normName };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.CC_BBT || !window.dash) return;
  window.CC_BBT = API;

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return window.dash.data(id) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' ? d.data || [] : null; };
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '—');
  const dayF = (s) => { if (!s) return null; const t = Date.parse(str(s).length <= 10 ? s + 'T12:00:00Z' : s); return t ? new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }) : null; };
  const monF = (m) => new Date(Date.parse(m + '-15T12:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' });
  const pr = (v) => (v ? 'P' + v : 'Not set');
  const zlink = (id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + 'Contacts/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };
  const person = (p) => {
    const s = el('span', 'cc-bbt-who');
    if (p.zid) s.append(zlink(p.zid, p.c ? p.c.name : p.n));
    else { const b = el('strong', null, p.n); if (p.s) b.dataset.liUrl = 'https://www.linkedin.com/in/' + p.s + '/'; s.append(b); }
    const sub = [p.t, p.co].filter(Boolean).join(', ');
    if (sub) s.append(el('span', 'cc-bbt-sub', sub));
    if (p.by === 'name') s.append(el('span', 'cc-bbt-sub cc-bbt-warn', 'Matched to Zoho by name: Zoho holds no LinkedIn profile for them'));
    return s;
  };
  const accs = (p) => (p.accs && p.accs.length ? p.accs.map((a) => ACC[a] || a).join(', ') : 'In the group chat only');
  const reading = (p) => (p.lab ? READ[p.lab] : p.ho ? 'Handed to Mack' : 'No reply yet');
  const zohoState = (p) => {
    if (!p.c) return el('span', 'cc-bbt-warn', 'Not in Zoho');
    const s = el('span');
    s.append(document.createTextNode(pr(p.priority)));
    const miss = [!p.tagged && 'no BoxByte tag', !p.vivek && 'not introduced by Vivek'].filter(Boolean);
    s.append(el('span', 'cc-bbt-sub' + (miss.length ? ' cc-bbt-warn' : ''), miss.length ? miss.join(', ') : 'Tagged, introduced by Vivek'));
    return s;
  };

  const table = (cols, rows, cap) => {
    const box = el('div', 'cc-bbt-list');
    box.append(el('p', 'cc-na-cap', `${cap} (${intF(rows.length)})`));
    if (!rows.length) { box.append(el('p', 'cc-pm-done', 'Nothing to show.')); return box; }
    const wrap = el('div', 'cc-scroll');
    const tbl = el('table', 'cc-tbl cc-bbt-tbl');
    const th = el('thead'); const hr = el('tr');
    cols.forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr');
      cols.forEach(([, f]) => { const v = f(r); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v; tr.append(td); });
      tb.append(tr);
    });
    tbl.append(tb); wrap.append(tbl); box.append(wrap);
    return box;
  };
  const COL = {
    person: ['Person', person], acc: ['Through', accs], read: ['Their reply', reading],
    lastIn: ['Last from them', (p) => dayF(p.li) || '—'], lastOut: ['Last from us', (p) => dayF(p.lo) || '—'],
    zoho: ['In Zoho', zohoState], met: ['Met', (p) => (p.met ? dayF(new Date(p.met).toISOString()) : p.c ? 'No meeting in Zoho' : '—')],
    ho: ['Handed to Mack', (p) => dayF(p.ho) || '—'],
  };

  /* ---- layout ---- */
  const root = el('div', 'cc-bbt');
  root.id = 'bb-track';
  const card1 = el('article', 'cc-card cc-bbt-card'); card1.id = 'bbt-funnel';
  const card2 = el('article', 'cc-card cc-na cc-bbt-card'); card2.id = 'bbt-zoho';
  const card3 = el('article', 'cc-card cc-bbt-card'); card3.id = 'bbt-owed';
  const card4 = el('article', 'cc-card cc-bbt-card'); card4.id = 'bbt-handed';
  const grid = el('div', 'cc-grid'); grid.append(card3, card4);
  root.append(card1, card2, grid);

  const st = { acc: '', open: null, zopen: null };

  const head = (card, title, sub) => {
    const h = el('div', 'cc-card-head');
    h.append(el('h3', null, title));
    if (sub) h.append(el('p', null, sub));
    card.replaceChildren(h);
    return h;
  };
  const waiting = (card, title, failed) => { head(card, title, failed ? 'Box Byte’s LinkedIn records are not in this build, so this cannot be shown.' : 'Waiting for Box Byte’s LinkedIn records and the Zoho contacts to load.'); };

  const drawFunnel = (d) => {
    head(card1, 'What Box Byte’s outreach has done', 'Box Byte sends connection requests and messages from four of our LinkedIn accounts, then hands anyone who wants to talk to Mack. Counted from each account’s LinkedIn export, from Aug 18, 2026, when Box Byte started. Select a number to see the people.');
    const chips = el('div', 'cc-tools'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'LinkedIn account');
    [['', 'All four accounts'], ...Object.entries(ACC)].forEach(([k, label]) => {
      const b = el('button', 'cc-chip', label); b.type = 'button'; b.setAttribute('aria-pressed', String(st.acc === k));
      b.addEventListener('click', () => { st.acc = k; st.open = null; render(); });
      chips.append(b);
    });
    const f = funnel(d, st.acc);
    const steps = [
      ['inv', 'Connection requests sent', f.inv, null, 'Counted from the export; no names kept'],
      ['acc', 'Accepted', f.accepted, null, pct(f.accepted, f.inv) + ' of requests'],
      ['written', 'People written to', f.written.length, f.written, 'At least one message from our side'],
      ['replied', 'Replied', f.replied.length, f.replied, pct(f.replied.length, f.written.length) + ' of people written to'],
      ['yes', 'Want to talk', f.yes.length, f.yes, 'Said yes, asked for a call or to loop Mack in'],
      ['asked', 'Asked, or not yet', f.asked.length, f.asked, 'Asked what this is, were friendly, or said later'],
      ['no', 'Declined', f.no.length, f.no, 'Said no, or asked us to stop'],
    ];
    const dl = el('div', 'cc-bbt-steps');
    steps.forEach(([k, label, n, list, sub]) => {
      const b = el(list ? 'button' : 'div', 'cc-bbt-step' + (k === 'yes' ? ' cc-bbt-good' : ''));
      if (list) { b.type = 'button'; b.setAttribute('aria-expanded', String(st.open === k)); b.setAttribute('aria-controls', 'bbt-funnel-list'); b.addEventListener('click', () => { st.open = st.open === k ? null : k; render(); }); }
      b.append(el('span', 'cc-bbt-num', intF(n)), el('span', 'cc-bbt-label', label), el('span', 'cc-bbt-sub', sub));
      dl.append(b);
    });
    const list = el('div'); list.id = 'bbt-funnel-list';
    const pick = steps.find(([k]) => k === st.open);
    if (pick && pick[3]) list.append(table([COL.person, COL.acc, COL.read, COL.lastIn, COL.lastOut, COL.zoho], [...pick[3]].sort((a, b) => str(b.li || b.lo).localeCompare(str(a.li || a.lo))), pick[1] + (st.acc ? ' through ' + ACC[st.acc] : '')));
    list.hidden = !pick;
    const mt = el('table', 'cc-tbl cc-bbt-months');
    const th = el('thead'); const hr = el('tr');
    ['Month', 'Requests sent', 'Accepted', 'Written to', 'Replied', 'Reply rate'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); mt.append(th);
    const tb = el('tbody');
    f.months.forEach((m) => { const tr = el('tr'); [monF(m.m), intF(m.inv), intF(m.acc), intF(m.msg), intF(m.rep), pct(m.rep, m.msg)].forEach((v) => tr.append(el('td', null, v))); tb.append(tr); });
    mt.append(tb);
    const fold = el('details', 'cc-bbt-fold'); fold.append(el('summary', null, 'By month'), mt);
    const ex = d.exports.filter((e) => !st.acc || e.acc === st.acc).map((e) => `${ACC[e.acc] || e.acc} through ${dayF(e.as_of)}`);
    const note = el('p', 'cc-insight', `Each count is only as current as the export it comes from: ${ex.join('; ')}. Accepted counts requests sent since Aug 18 that show as connections in the same export; written to and replied count people, each once, on the account they were reached through; with all four accounts shown, a person reached on two accounts counts once. Readings of each reply were made by hand from the messages, which stay out of the dashboard.`);
    card1.append(chips, dl, list, fold, note);
  };

  const drawZoho = (d) => {
    head(card2, 'Box Byte’s leads in Zoho', 'Everyone who replied to Box Byte’s outreach, or was handed to Mack, checked against Zoho. A Box Byte lead carries the BoxByte tag and Introduced By Vivekanand Kirubanandan, and sits at Priority 1 while they want to talk, 9 once they decline and 11 if they asked us to stop. Each tile aims at 0.');
    const tiles = el('div', 'cc-na-tiles cc-bbt-tiles'); tiles.setAttribute('role', 'group'); tiles.setAttribute('aria-label', 'Box Byte leads against Zoho');
    const T = [
      ['nz', 'Want to talk, not in Zoho', d.notInZoho, 'Replied with a yes, a question or a later, or were handed to Mack, and have no contact in Zoho'],
      ['nc', 'In Zoho, not credited to Box Byte', d.notCredited, 'Missing the BoxByte tag, Introduced By Vivek, or both'],
      ['pr', 'Priority does not match their reply', d.prio, 'Want to talk but not at Priority 1, or declined but not at 9 or 11'],
      ['uk', 'Tagged BoxByte, not in Box Byte’s records', d.unknown, `Of ${intF(d.taggedTotal)} tagged contacts, not found in the four exports or the group chat`],
    ];
    T.forEach(([k, label, list, sub]) => {
      const n = list.length;
      const b = el('button', 'cc-pm-tile cc-na-tile ' + (n ? 'cc-pm-bad' : 'cc-pm-ok'));
      b.type = 'button'; b.setAttribute('aria-controls', 'bbt-zoho-list'); b.setAttribute('aria-expanded', String(st.zopen === k));
      const txt = el('span', 'cc-na-txt'); txt.append(el('span', 'cc-pm-label', label), el('span', 'cc-pm-sub', sub + '. Target 0.'));
      b.append(el('span', 'cc-pm-num', intF(n)), txt, el('span', 'cc-na-chev'));
      b.addEventListener('click', () => { st.zopen = st.zopen === k ? null : k; render(); });
      tiles.append(b);
    });
    const list = el('div', 'cc-b2-wrap cc-na-list'); list.id = 'bbt-zoho-list';
    const k = st.zopen; list.hidden = !k;
    if (k === 'nz') {
      list.append(table([COL.person, COL.acc, COL.read, COL.lastIn, COL.ho], d.notInZoho, 'Want to talk, not in Zoho'));
      const btn = el('button', 'cc-go', 'Download a Zoho import file');
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const blob = new Blob(['﻿' + csvOf(d.notInZoho)], { type: 'text/csv' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'BoxByte leads not in Zoho.csv'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
      list.append(btn, el('p', 'cc-bbt-sub', 'The file carries name, title, company, LinkedIn, Priority, the BoxByte tag and a line on how they came in. Zoho’s importer cannot fill Introduced By, so set Vivekanand Kirubanandan on each record after the import.'));
    } else if (k === 'nc') {
      list.append(table([COL.person, COL.acc, COL.read, COL.zoho], d.notCredited, 'In Zoho, not credited to Box Byte'));
    } else if (k === 'pr') {
      list.append(table([COL.person, COL.acc, COL.read, ['Priority now', (p) => pr(p.priority)], ['Should be', (p) => 'P' + p.want]], d.prio, 'Priority does not match their reply'));
    } else if (k === 'uk') {
      list.append(table([['Person', (u) => { const s = el('span'); s.append(zlink(u.zid, u.n)); if (u.co) s.append(el('span', 'cc-bbt-sub', u.co)); return s; }], ['Priority', (u) => pr(u.priority)], ['Introduced by Vivek', (u) => (u.vivek ? 'Yes' : 'No')]], d.unknown, 'Tagged BoxByte, not in Box Byte’s records'),
        el('p', 'cc-bbt-sub', 'These may be leads from Mack’s own account, from a screenshot in the group, or tagged by mistake. Ask Box Byte, then keep the tag or take it off.'));
    }
    const open = T.reduce((n, x) => n + x[2].length, 0);
    card2.classList.toggle('cc-na-bad', !!open); card2.classList.toggle('cc-na-good', !open);
    card2.append(tiles, list, el('p', 'cc-insight', `Matched by LinkedIn profile, or by first and last name when Zoho holds no profile and only one contact has that name. ${intF(d.leads.length)} people replied or were handed over; ${intF(d.leads.filter((p) => p.c).length)} are in Zoho.`));
  };

  const drawOwed = (d) => {
    head(card3, 'Replies we owe', 'People who answered Box Byte with a yes, a question or a later, and whose message is the latest in the conversation. Box Byte answers on LinkedIn; a reply that needs Mack goes to him in the group.');
    card3.append(table([COL.person, COL.acc, COL.read, COL.lastIn, COL.zoho], d.owed, 'Waiting on us'));
  };
  const drawHanded = (d) => {
    head(card4, 'Handed to Mack', 'People Box Byte posted in the group for Mack to take over, newest first, with where they stand in Zoho and whether a meeting is in Zoho.');
    card4.append(table([COL.person, COL.ho, COL.read, COL.zoho, COL.met], d.handoffs, 'Handed to Mack'));
  };

  const render = () => {
    const rows = rowsOf('bb_track');
    const contacts = rowsOf('qa_contact_rows');
    const d = rows && rows.length ? build(rows, contacts, rowsOf('introductions') || [], rowsOf('meetings') || []) : null;
    if (!d) {
      const failed = (rows && !rows.length) || dataOf('bb_track').status === 'error';
      [[card1, 'What Box Byte’s outreach has done'], [card2, 'Box Byte’s leads in Zoho'], [card3, 'Replies we owe'], [card4, 'Handed to Mack']].forEach(([c, t]) => waiting(c, t, failed));
      return;
    }
    drawFunnel(d); drawZoho(d); drawOwed(d); drawHanded(d);
  };

  const mount = () => {
    const sec = document.getElementById('bb');
    if (!sec) return false;
    const intro = sec.querySelector('.cc-intro');
    if (intro) intro.after(root); else sec.prepend(root);
    return true;
  };
  const start = () => { if (mount()) window.dash.onData(render, 'bb'); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
