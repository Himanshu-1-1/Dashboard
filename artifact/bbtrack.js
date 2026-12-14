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
     Events (Who_Id_id, Start_DateTime), read only when bbMeet is not in the build; bbMeet: bb_meet (scripts/bb_meet.mjs:
     one row per person per Central-time day from Outlook, Fireflies and Zoho); now: ms. Returns null until rows and
     contacts are there. */
  const build = (rows, contacts, intros, meetings, now, bbMeet) => {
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
    const haveBB = Array.isArray(bbMeet) && bbMeet.length > 0;
    if (!haveBB) (meetings || []).forEach((m) => {
      const id = str(m && m.Who_Id_id); const at = Date.parse(m && m.Start_DateTime);
      if (id && at && at <= t) met.set(id, Math.max(met.get(id) || 0, at));
    });
    /* meetings by person: held days, the next one booked, cancelled ones, and where each was seen */
    const mtg = new Map();
    const mOf = (k) => { if (!mtg.has(k)) mtg.set(k, { held: [], booked: [], cancelled: [], unconfirmed: [] }); return mtg.get(k); };
    const unmatched = []; const known = [];
    (bbMeet || []).forEach((r) => {
      if (!r) return;
      if (r.kind === 'unmatched') { unmatched.push(r); return; }
      if (r.kind === 'known') { known.push(r); return; }
      if (r.kind !== 'meet') return;
      const k = r.s ? 's:' + r.s : r.zid ? 'z:' + r.zid : null; if (!k) return;
      const list = mOf(k)[r.state]; if (list) list.push(r);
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
      const m0 = mtg.get('s:' + p.s) || (zid && mtg.get('z:' + zid)) || null;
      const held = m0 ? [...m0.held].sort((a, b) => a.at.localeCompare(b.at)) : [];
      const ahead = m0 ? [...m0.booked].sort((a, b) => a.at.localeCompare(b.at)) : [];
      return {
        ...p, rows: undefined, c, by, zid, tagged: !!(c && TAG.test(str(c.tags))), vivek: !!(zid && vivek.has(zid)),
        priority: c ? c.priority : null, owed, live: LIVE.has(p.lab),
        met: held.length ? Date.parse(held[held.length - 1].at) : (zid ? met.get(zid) || null : null),
        held, ahead, cancelled: m0 ? m0.cancelled : [], unconfirmed: m0 ? m0.unconfirmed : [],
        replied: p.rows.some((r) => r.ni > 0), written: p.rows.some((r) => r.no > 0),
        hoRows: p.rows,
      };
    });
    const leads = list.filter((p) => p.replied || p.ho || p.held.length || p.ahead.length);
    const notInZoho = leads.filter((p) => !p.c && (p.live || p.ho)).sort((a, b) => str(b.li || b.ho).localeCompare(str(a.li || a.ho)));
    const lastMet = (p) => (p.held.length ? p.held[p.held.length - 1].at : '');
    const metNoZoho = leads.filter((p) => !p.c && p.held.length).sort((a, b) => lastMet(b).localeCompare(lastMet(a)));
    const metList = leads.filter((p) => p.held.length).sort((a, b) => lastMet(b).localeCompare(lastMet(a)));
    const bookedList = leads.filter((p) => p.ahead.length).sort((a, b) => a.ahead[0].at.localeCompare(b.ahead[0].at));
    /* what Priority they should be at: met (and not since declined) or wants to talk is 1; declined 9; stop 11 */
    const wantOf = (p) => (p.lab === 'stop' ? '11' : p.lab === 'no' ? '9' : p.held.length || p.ahead.length ? '1' : WANT[p.lab] || null);
    const notCredited = leads.filter((p) => p.c && !p.c.staff && (!p.tagged || !p.vivek)).sort((a, b) => str(a.n).localeCompare(str(b.n)));
    const prio = leads.filter((p) => { const w = wantOf(p); return p.c && !p.c.staff && w && p.priority !== w && !(w === '1' && p.priority === '99'); }).map((p) => ({ ...p, want: wantOf(p), wantWhy: p.lab === 'no' || p.lab === 'stop' ? READ[p.lab] : p.held.length ? 'Met' : p.ahead.length ? 'Meeting booked' : READ[p.lab] }));
    const tagged = contacts.filter((c) => c && TAG.test(str(c.tags)));
    const unknown = tagged.filter((c) => !matchedIds.has(str(c.id))).map((c) => ({ c, zid: str(c.id), n: c.name, co: c.account, priority: c.priority, tagged: true, vivek: vivek.has(str(c.id)) }));
    const unknownLow = unknown.filter((u) => u.priority === '3' || u.priority === '5' || !u.priority);
    const owed = leads.filter((p) => p.owed).sort((a, b) => str(b.li).localeCompare(str(a.li)));
    const handoffs = list.filter((p) => p.ho).sort((a, b) => str(b.ho).localeCompare(str(a.ho)));
    return { people: list, leads, notInZoho, notCredited, prio, unknown, unknownLow, owed, handoffs, months, exports, taggedTotal: tagged.length, metNoZoho, metList, bookedList, unmatched: unmatched.sort((a, b) => b.at.localeCompare(a.at)), known: known.sort((a, b) => str(a.name).localeCompare(str(b.name))), haveBB };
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
    /* met and booked: everyone reached through this account (or any) with a meeting held or ahead */
    const met = ppl.filter((p) => p.held.length);
    const booked = ppl.filter((p) => p.ahead.length);
    return {
      met, booked,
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
  const SRC = { outlook: 'Outlook', fireflies: 'Fireflies', zoho: 'Zoho' };
  const srcOf = (r) => (r.src || []).map((x) => SRC[x] || x).join(', ');
  const metCell = (p) => {
    if (p.held && p.held.length) {
      const s = el('span');
      s.append(document.createTextNode(p.held.map((r) => dayF(r.day)).join(', ')));
      s.append(el('span', 'cc-bbt-sub', `${p.held.length === 1 ? '1 meeting' : p.held.length + ' meetings'}, seen in ${[...new Set(p.held.flatMap((r) => r.src || []))].map((x) => SRC[x] || x).join(', ')}`));
      if (p.cancelled && p.cancelled.length) s.append(el('span', 'cc-bbt-sub', `${p.cancelled.length} cancelled`));
      return s;
    }
    if (p.met) return dayF(new Date(p.met).toISOString());
    if (p.unconfirmed && p.unconfirmed.length) return el('span', 'cc-bbt-sub', `In Zoho on ${p.unconfirmed.map((r) => dayF(r.day)).join(', ')}, not confirmed by a recording or a calendar`);
    if (p.cancelled && p.cancelled.length) return el('span', 'cc-bbt-sub', `Cancelled ${p.cancelled.map((r) => dayF(r.day)).join(', ')}`);
    return p.c ? 'No meeting on record' : '—';
  };
  const nextCell = (p) => {
    if (!p.ahead || !p.ahead.length) return '—';
    const r = p.ahead[0]; const s = el('span');
    s.append(document.createTextNode(new Date(r.at).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' CT'));
    s.append(el('span', 'cc-bbt-sub', 'Seen in ' + srcOf(r)));
    return s;
  };
  const zohoState = (p) => {
    if (!p.c) return el('span', 'cc-bbt-warn', 'Not in Zoho');
    const s = el('span');
    s.append(document.createTextNode(pr(p.priority)));
    const miss = [!p.tagged && 'no BoxByte tag', !p.vivek && 'not introduced by Vivek'].filter(Boolean);
    s.append(el('span', 'cc-bbt-sub' + (miss.length ? ' cc-bbt-warn' : ''), miss.length ? miss.join(', ') : 'Tagged, introduced by Vivek'));
    return s;
  };

  const table = (cols0, rows, cap) => {
    const cols = ed.can ? [...cols0, ['', act]] : cols0;
    const box = el('div', 'cc-bbt-list');
    box.append(el('p', 'cc-na-cap', `${cap} (${intF(rows.length)})`));
    if (!rows.length) { box.append(el('p', 'cc-pm-done', 'Nothing to show.')); return box; }
    const wrap = el('div', 'cc-scroll');
    const tbl = el('table', 'cc-tbl cc-bbt-tbl');
    const th = el('thead'); const hr = el('tr');
    /* the change column has no visible heading, so the table sorter leaves it alone */
    cols.forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; if (!x) c.setAttribute('aria-label', 'Change in Zoho'); hr.append(c); });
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
    zoho: ['In Zoho', zohoState], met: ['Met', metCell], next: ['Next meeting', nextCell],
    ho: ['Handed to Mack', (p) => dayF(p.ho) || '—'],
  };

  /* ---- adding and keeping Box Byte's leads in Zoho (backend/boxbyte.js) ----
     Shown only to a login the backend says may change them (the Box Byte role, or a named login with all the data that
     may change Zoho). Every change is reviewed before it is sent, and what was written is laid over the page until the
     next build carries it. The BoxByte tag and Introduced By Vivek are set by the backend on every new lead, whatever
     is typed here, and no tag is ever removed. */
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => str(window.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const PRIORITY_WORDS = { 1: 'Priority 1: wants to talk', 9: 'Priority 9: declined', 11: 'Priority 11: asked us to stop' };
  const ed = { can: false, loading: null, tried: false, priority: ['1', '9', '11'], start: '2026-08-18', today: null, handoffs: new Map(), over: new Map(), made: [] };
  class Fail extends Error { constructor(code, message, extra) { super(message); this.code = code; Object.assign(this, extra || {}); } }
  const call = async (method, path, body) => {
    const u = window.CC_USER;
    if (!(u && u.name && u.auth)) throw new Fail('who', 'Sign in with your own password to change Box Byte’s leads.');
    let res;
    try {
      res = await fetch(base() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    } catch (err) { throw new Fail('net', 'No answer came back, so it is not known whether Zoho changed. Try again: the same request is never applied twice.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Fail((j && j.code) || 'error', (j && j.error) || `The change could not be made (HTTP ${res.status}).`, { current: j ? j.current : undefined, record: j && j.record ? str(j.record) : null });
    return j;
  };
  const loadEd = () => {
    if (ed.loading) return ed.loading;
    if (!(window.CC_USER && window.CC_USER.auth) || !base()) return Promise.resolve(null);
    ed.loading = (async () => {
      try {
        const j = await call('GET', '/bb/state');
        ed.can = Boolean(j.can_bb);
        if (Array.isArray(j.priority) && j.priority.length) ed.priority = j.priority.map(str);
        ed.start = str(j.start) || ed.start; ed.today = str(j.today) || null;
        ed.handoffs = new Map((j.handoffs || []).map((h) => [str(h.record), h]));
      } catch (err) { ed.can = false; }
      ed.tried = true; ed.loading = null;
      render();
    })();
    return ed.loading;
  };
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2, 12));
  const liSlugOf = (u) => { const m = str(u).match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i); if (!m) return null; try { return decodeURIComponent(m[1]).toLowerCase().replace(/\/+$/, ''); } catch (e) { return m[1].toLowerCase(); } };
  /* What was written from here, laid over the build until the next one carries it. */
  const withChanges = (contacts, intros, rows) => {
    const cs = contacts.map((c) => { const o = ed.over.get(str(c.id)); return o ? { ...c, ...o } : c; });
    ed.made.forEach((m) => { if (!cs.some((c) => str(c.id) === m.id)) cs.push(m); });
    const ins = [...intros, ...ed.made.map((m) => ({ id: m.id, Introduced_By_Contact_id: VIVEK_ID }))];
    const byId = new Map(cs.map((c) => [str(c.id), c]));
    const extra = [];
    ed.handoffs.forEach((h, id) => { const c = byId.get(id); if (c && c.li_slug) extra.push({ kind: 'handoff', s: c.li_slug, n: c.name, at: h.day }); });
    return { contacts: cs, intros: ins, rows: extra.length ? [...rows, ...extra] : rows };
  };

  let dlg = null;
  const dialog = (titleText) => {
    if (!dlg) {
      dlg = el('dialog', 'cc-bbt-dlg');
      dlg.setAttribute('aria-labelledby', 'bbt-dlg-title');
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    const card = el('div', 'cc-bbt-dlgcard');
    const top = el('div', 'cc-bbt-dlghead');
    const h = el('h3', null, titleText); h.id = 'bbt-dlg-title';
    const x = el('button', 'cc-bbt-x', 'Close'); x.type = 'button'; x.addEventListener('click', () => dlg.close());
    top.append(h, x);
    card.append(top);
    dlg.replaceChildren(card);
    if (!dlg.open) dlg.showModal();
    return card;
  };
  const field = (label, input, hint) => {
    const id = 'bbt-f-' + Math.random().toString(36).slice(2, 9);
    input.id = id;
    const w = el('div', 'cc-bbt-field');
    const l = el('label', null, label); l.htmlFor = id;
    w.append(l, input);
    if (hint) { const hn = el('span', 'cc-bbt-sub', hint); hn.id = id + '-h'; input.setAttribute('aria-describedby', hn.id); w.append(hn); }
    return w;
  };
  const input = (value, attrs) => { const i = el('input'); i.type = 'text'; i.value = value || ''; Object.entries(attrs || {}).forEach(([k, v]) => i.setAttribute(k, v)); return i; };
  const prioritySelect = (cur) => {
    const sel = el('select');
    if (cur && !ed.priority.includes(str(cur))) { const o = el('option', null, `P${cur} (set by the team; choose one below to change it)`); o.value = ''; o.selected = true; sel.append(o); }
    ed.priority.forEach((v) => { const o = el('option', null, PRIORITY_WORDS[v] || 'Priority ' + v); o.value = v; if (str(cur) === v) o.selected = true; sel.append(o); });
    return sel;
  };
  const status = () => { const p = el('p', 'cc-bbt-status'); p.setAttribute('role', 'status'); return p; };
  const say = (p, text, bad) => { p.textContent = text; p.classList.toggle('cc-bbt-bad', Boolean(bad)); };
  const btn = (text, cls, onClick) => { const b = el('button', cls || 'cc-go', text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  /* The review step: what will be written, then one button that writes it. */
  const review = (box, lines, yesText, onYes) => {
    const r = el('div', 'cc-bbt-review');
    r.append(el('p', 'cc-bbt-revtitle', 'Check before it goes to Zoho:'));
    const ul = el('ul'); lines.forEach((l) => ul.append(el('li', null, l))); r.append(ul);
    const row = el('div', 'cc-bbt-actions');
    const yes = btn(yesText, 'cc-go', async () => { yes.disabled = true; back.disabled = true; try { await onYes(); } finally { yes.disabled = false; back.disabled = false; } });
    const back = btn('Back', 'cc-bbt-ghost', () => r.remove());
    row.append(yes, back); r.append(row);
    box.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
    box.append(r);
    yes.focus();
    return r;
  };
  const nameParts = (n) => {
    const w = str(n).split(',')[0].replace(/^(dr|mr|mrs|ms)\.?\s+/i, '').replace(/\s+(md|phd|mba|jr\.?|sr\.?)$/i, '').trim().split(/\s+/);
    return { first: w[0] || '', last: w.slice(1).join(' ') };
  };

  const openAdd = (p) => {
    const card = dialog('Add a Box Byte lead to Zoho');
    card.append(el('p', 'cc-bbt-sub', 'The BoxByte tag and Introduced By Vivekanand Kirubanandan are set for you. Zoho is checked first, so nobody is added twice.'));
    const np = nameParts(p && p.n);
    const f = { first: input(np.first, { autocomplete: 'off', required: '' }), last: input(np.last, { autocomplete: 'off', required: '' }), title: input(p && p.t), company: input(p && p.co), linkedin: input(p && p.s ? 'https://www.linkedin.com/in/' + p.s + '/' : '', { inputmode: 'url', required: '' }), priority: prioritySelect(p ? WANT[p.lab] || '1' : '1'), note: el('textarea') };
    f.note.rows = 3; f.note.maxLength = 2000;
    const form = el('div', 'cc-bbt-form');
    form.append(field('First name', f.first), field('Last name', f.last), field('Title', f.title), field('Company', f.company, 'The company’s Account is linked when Zoho has it, and created when it does not.'), field('LinkedIn profile', f.linkedin, 'Their profile link, like linkedin.com/in/their-name'), field('Priority', f.priority), field('Note (optional)', f.note, 'Saved to Zoho as a note on the new contact.'));
    const st0 = status();
    const key = newKey();
    const go = btn('Review', 'cc-go', () => {
      const v = { first: f.first.value.trim(), last: f.last.value.trim(), title: f.title.value.trim(), company: f.company.value.trim(), linkedin: f.linkedin.value.trim(), priority: f.priority.value, note: f.note.value.trim() };
      if (!v.first || !v.last) { say(st0, 'Add their first and last name.', true); (v.first ? f.last : f.first).focus(); return; }
      if (!/linkedin\.com\/in\/[^/?#\s]+/i.test(v.linkedin)) { say(st0, 'Add their LinkedIn profile link (linkedin.com/in/their-name).', true); f.linkedin.focus(); return; }
      say(st0, '');
      review(card, [`${v.first} ${v.last}${v.title ? ', ' + v.title : ''}${v.company ? ' at ' + v.company : ''}`, `LinkedIn: ${v.linkedin}`, PRIORITY_WORDS[v.priority] || 'Priority ' + v.priority, 'Tag BoxByte, introduced by Vivekanand Kirubanandan', v.note ? 'With a note' : 'No note'], 'Add to Zoho', async () => {
        say(st0, 'Adding…');
        try {
          const j = await call('POST', '/bb/change', { op: 'create', key, value: v });
          const id = str(j.record || (j.change && j.change.record));
          ed.made.push({ id, name: `${v.first} ${v.last}`, first: v.first, last: v.last, title: v.title || null, account: v.company || null, linkedin: v.linkedin, li_slug: liSlugOf(v.linkedin), tags: 'BoxByte', priority: v.priority, staff: false });
          card.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
          say(st0, `${v.first} ${v.last} is in Zoho${j.account && j.account.created ? `, with a new company record for ${j.account.name}` : ''}.${j.note_error ? ' The note did not save: ' + j.note_error : ''} The lists below show it now; the rest of the dashboard catches up within the hour.`);
          go.disabled = true;
          render();
          loadEd();
        } catch (err) {
          card.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
          say(st0, err.message, true);
          if (err.code === 'exists' && err.record) {
            const c = (rowsOf('qa_contact_rows') || []).find((x) => str(x.id) === err.record);
            if (c) st0.append(' ', btn('Change that record', 'cc-bbt-ghost', () => openEdit({ zid: err.record, c, n: c.name, tagged: true })));
          }
        }
      });
    });
    const row = el('div', 'cc-bbt-actions'); row.append(go);
    card.append(form, row, st0);
    f.first.focus();
  };

  const openEdit = (p) => {
    const c = p.c || {};
    const zid = str(p.zid);
    const card = dialog(c.name || p.n || 'Box Byte lead');
    card.append(el('p', 'cc-bbt-sub', [c.title, c.account].filter(Boolean).join(', ') || 'Box Byte lead in Zoho'));
    /* details */
    const sec1 = el('section', 'cc-bbt-sec'); sec1.append(el('h4', null, 'Details'));
    const cur = { priority: c.priority ? str(c.priority) : null, title: c.title || '', company: c.account || '', linkedin: c.linkedin || '' };
    const f = { priority: prioritySelect(cur.priority), title: input(cur.title), company: input(cur.company), linkedin: input(cur.linkedin, { inputmode: 'url' }) };
    const form = el('div', 'cc-bbt-form');
    form.append(field('Priority', f.priority), field('Title', f.title), field('Company', f.company), field('LinkedIn profile', f.linkedin));
    const st1 = status();
    let key1 = newKey();
    const save = btn('Review the change', 'cc-go', () => {
      const want = {}; const lines = [];
      const fmt = (k, v) => (k === 'priority' ? (v ? 'P' + v : 'Not set') : v || 'Not set');
      if (f.priority.value && f.priority.value !== cur.priority) want.priority = f.priority.value;
      ['title', 'company', 'linkedin'].forEach((k) => { const v = f[k].value.trim(); if (v !== cur[k]) want[k] = v; });
      if (want.linkedin && !/linkedin\.com\/in\/[^/?#\s]+/i.test(want.linkedin)) { say(st1, 'That is not a LinkedIn profile link (linkedin.com/in/their-name).', true); f.linkedin.focus(); return; }
      const NAMES = { priority: 'Priority', title: 'Title', company: 'Company', linkedin: 'LinkedIn' };
      Object.keys(want).forEach((k) => lines.push(`${NAMES[k]}: ${fmt(k, cur[k])} → ${fmt(k, want[k])}`));
      if (!lines.length) { say(st1, 'Nothing has changed yet.', true); return; }
      say(st1, '');
      review(sec1, lines, 'Write to Zoho', async () => {
        say(st1, 'Writing…');
        const expect = {}; Object.keys(want).forEach((k) => { expect[k] = cur[k] || null; });
        try {
          const j = await call('POST', '/bb/change', { op: 'update', id: zid, key: key1, expect, value: want });
          key1 = newKey();
          const o = { ...(ed.over.get(zid) || {}) };
          if ('priority' in want) o.priority = want.priority;
          if ('title' in want) o.title = want.title || null;
          if ('company' in want) o.account = (j.account && j.account.name) || want.company || null;
          if ('linkedin' in want) { o.linkedin = want.linkedin || null; o.li_slug = liSlugOf(want.linkedin); }
          ed.over.set(zid, o);
          Object.assign(cur, { priority: o.priority ?? cur.priority, title: 'title' in want ? want.title : cur.title, company: 'company' in want ? o.account || '' : cur.company, linkedin: 'linkedin' in want ? want.linkedin : cur.linkedin });
          sec1.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
          say(st1, j.unchanged ? 'Zoho already held these values; nothing was written.' : 'Written to Zoho.');
          if (j.change && !j.unchanged) st1.append(' ', btn('Undo', 'cc-bbt-ghost', async () => {
            try { await call('POST', '/bb/undo', { id: j.change.id }); ed.over.delete(zid); say(st1, 'Undone in Zoho.'); render(); } catch (err) { say(st1, err.message, true); }
          }));
          render();
        } catch (err) {
          key1 = newKey();
          sec1.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
          say(st1, err.message, true);
          if (err.code === 'moved' && err.current) {
            Object.assign(cur, { priority: err.current.priority, title: err.current.title || '', company: err.current.company || '', linkedin: err.current.linkedin || '' });
            f.title.value = cur.title; f.company.value = cur.company; f.linkedin.value = cur.linkedin; f.priority.replaceWith(f.priority = prioritySelect(cur.priority));
          }
        }
      });
    });
    const r1 = el('div', 'cc-bbt-actions'); r1.append(save);
    sec1.append(form, r1, st1);
    /* handed to Mack */
    const sec2 = el('section', 'cc-bbt-sec'); sec2.append(el('h4', null, 'Handed to Mack'));
    const h = ed.handoffs.get(zid);
    const st2 = status();
    const day = el('input'); day.type = 'date'; day.min = ed.start; if (ed.today) day.max = ed.today; day.value = h ? h.day : ed.today || '';
    sec2.append(el('p', 'cc-bbt-sub', h ? `Recorded: ${dayF(h.day)}, by ${h.by}.` : p.ho ? `Box Byte’s records say ${dayF(p.ho)}.` : 'Not recorded yet.'), field('Day you handed them to Mack', day));
    const r2 = el('div', 'cc-bbt-actions');
    r2.append(btn('Review', 'cc-go', () => {
      if (!day.value) { say(st2, 'Pick the day.', true); day.focus(); return; }
      say(st2, '');
      review(sec2, [`Handed to Mack on ${dayF(day.value)}`, 'A note saying so is added in Zoho'], 'Write to Zoho', async () => {
        try {
          await call('POST', '/bb/change', { op: 'handoff', id: zid, key: newKey(), value: { day: day.value } });
          ed.handoffs.set(zid, { record: zid, day: day.value, by: (window.CC_USER && window.CC_USER.name) || '', at: new Date().toISOString() });
          sec2.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove());
          say(st2, 'Recorded and written to Zoho.'); render();
        } catch (err) { sec2.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove()); say(st2, err.message, true); }
      });
    }));
    if (h) r2.append(btn('Clear the handoff', 'cc-bbt-ghost', () => {
      review(sec2, ['Clear the recorded handoff', 'A note saying so is added in Zoho'], 'Clear it', async () => {
        try { await call('POST', '/bb/change', { op: 'handoff', id: zid, key: newKey(), value: { day: null } }); ed.handoffs.delete(zid); sec2.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove()); say(st2, 'Cleared.'); render(); } catch (err) { say(st2, err.message, true); }
      });
    }));
    sec2.append(r2, st2);
    /* a note */
    const sec3 = el('section', 'cc-bbt-sec'); sec3.append(el('h4', null, 'Add a note'));
    const note = el('textarea'); note.rows = 3; note.maxLength = 2000;
    const st3 = status();
    const r3 = el('div', 'cc-bbt-actions');
    r3.append(btn('Review', 'cc-go', () => {
      const t = note.value.trim();
      if (!t) { say(st3, 'Write the note first.', true); note.focus(); return; }
      say(st3, '');
      review(sec3, [t.length > 160 ? t.slice(0, 160) + '…' : t, 'Saved to Zoho as a note on this contact, with your name'], 'Add to Zoho', async () => {
        try { await call('POST', '/bb/change', { op: 'note', id: zid, key: newKey(), value: { note: t } }); note.value = ''; sec3.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove()); say(st3, 'Note added in Zoho.'); } catch (err) { sec3.querySelectorAll('.cc-bbt-review').forEach((n) => n.remove()); say(st3, err.message, true); }
      });
    }));
    sec3.append(field('Note', note), r3, st3);
    card.append(sec1, sec2, sec3);
    f.priority.focus();
  };

  const act = (p) => {
    if (p.zid && p.tagged) return btn('Change', 'cc-bbt-ghost cc-bbt-small', () => openEdit(p));
    if (p.zid) return el('span', 'cc-bbt-sub', 'Not tagged BoxByte: ask Mack’s team');
    if (p.s) return btn('Add to Zoho', 'cc-bbt-ghost cc-bbt-small', () => openAdd(p));
    return '';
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
      ['met', 'Met', f.met.length, f.met, 'Recorded, marked Completed in Zoho, or on a team calendar and not cancelled'],
      ['booked', 'Booked', f.booked.length, f.booked, 'A meeting on a team calendar or in Zoho still to come'],
    ];
    const dl = el('div', 'cc-bbt-steps');
    steps.forEach(([k, label, n, list, sub]) => {
      const b = el(list ? 'button' : 'div', 'cc-bbt-step' + (k === 'yes' || k === 'met' ? ' cc-bbt-good' : ''));
      if (list) { b.type = 'button'; b.setAttribute('aria-expanded', String(st.open === k)); b.setAttribute('aria-controls', 'bbt-funnel-list'); b.addEventListener('click', () => { st.open = st.open === k ? null : k; render(); }); }
      b.append(el('span', 'cc-bbt-num', intF(n)), el('span', 'cc-bbt-label', label), el('span', 'cc-bbt-sub', sub));
      dl.append(b);
    });
    const list = el('div'); list.id = 'bbt-funnel-list';
    const pick = steps.find(([k]) => k === st.open);
    const mtgPick = pick && (pick[0] === 'met' || pick[0] === 'booked');
    if (pick && pick[3]) list.append(mtgPick
      ? table([COL.person, COL.acc, COL.read, COL.met, COL.next, COL.zoho], [...pick[3]], pick[1] + (st.acc ? ' through ' + ACC[st.acc] : ''))
      : table([COL.person, COL.acc, COL.read, COL.lastIn, COL.lastOut, COL.zoho], [...pick[3]].sort((a, b) => str(b.li || b.lo).localeCompare(str(a.li || a.lo))), pick[1] + (st.acc ? ' through ' + ACC[st.acc] : '')));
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
      ['mz', 'Met, not in Zoho', d.metNoZoho, 'A meeting took place and they have no contact in Zoho'],
      ['nc', 'In Zoho, not credited to Box Byte', d.notCredited, 'Missing the BoxByte tag, Introduced By Vivek, or both'],
      ['pr', 'Priority does not match', d.prio, 'Met, booked or want to talk but not at Priority 1; declined but not at 9; asked us to stop but not at 11'],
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
    } else if (k === 'mz') {
      list.append(table([COL.person, COL.acc, COL.read, COL.met], d.metNoZoho, 'Met, not in Zoho'));
    } else if (k === 'nc') {
      list.append(table([COL.person, COL.acc, COL.read, COL.zoho], d.notCredited, 'In Zoho, not credited to Box Byte'));
    } else if (k === 'pr') {
      list.append(table([COL.person, COL.acc, ['Why', (p) => p.wantWhy], ['Priority now', (p) => pr(p.priority)], ['Should be', (p) => 'P' + p.want]], d.prio, 'Priority does not match'));
    } else if (k === 'uk') {
      list.append(table([['Person', (u) => { const s = el('span'); s.append(zlink(u.zid, u.n)); if (u.co) s.append(el('span', 'cc-bbt-sub', u.co)); return s; }], ['Priority', (u) => pr(u.priority)], ['Introduced by Vivek', (u) => (u.vivek ? 'Yes' : 'No')]], d.unknown, 'Tagged BoxByte, not in Box Byte’s records'),
        el('p', 'cc-bbt-sub', 'These may be leads from Mack’s own account, from a screenshot in the group, or tagged by mistake. Ask Box Byte, then keep the tag or take it off.'));
    }
    const open = T.reduce((n, x) => n + x[2].length, 0);
    card2.classList.toggle('cc-na-bad', !!open); card2.classList.toggle('cc-na-good', !open);
    if (ed.can) {
      const bar = el('div', 'cc-bbt-actions');
      bar.append(btn('Add a lead to Zoho', 'cc-go', () => openAdd(null)), el('span', 'cc-bbt-sub', 'For someone not on these lists yet. Each person on a list also has a Change or Add to Zoho button.'));
      card2.append(bar);
    }
    card2.append(tiles, list, el('p', 'cc-insight', `Matched by LinkedIn profile, or by first and last name when Zoho holds no profile and only one contact has that name. ${intF(d.leads.length)} people replied, were handed over or met us; ${intF(d.leads.filter((p) => p.c).length)} are in Zoho.`));
    if (d.unmatched.length) {
      const um = el('details', 'cc-bbt-fold');
      um.append(el('summary', null, `${d.unmatched.length === 1 ? '1 Box Byte booking matches' : d.unmatched.length + ' Box Byte bookings match'} nobody in Box Byte’s records`),
        table([['When', (r) => dayF(r.day)], ['Name on the booking', (r) => r.name || 'No name'], ['State', (r) => (r.state === 'booked' ? 'Booked' : 'Past')], ['Calendar', (r) => (r.cals || []).join(', ')]], d.unmatched, 'Box Byte bookings with no match'),
        el('p', 'cc-bbt-sub', 'A meeting titled “BB:” whose guest is not one of the people Box Byte wrote to from our four accounts. Usually a lead reached another way, or a name spelled differently on the booking.'));
      card2.append(um);
    }
    if (d.known && d.known.length) {
      const kn = el('details', 'cc-bbt-fold');
      kn.append(el('summary', null, `${d.known.length === 1 ? '1 person' : d.known.length + ' people'} Box Byte wrote to had already met us, so their meetings are not counted`),
        table([['Person', (r) => r.name || 'No name'], ['First met us', (r) => dayF(r.day)], ['Box Byte first wrote', (r) => dayF(r.touch)]], d.known, 'Already known before Box Byte'),
        el('p', 'cc-bbt-sub', 'Someone the team had met before Box Byte’s first request or message is an existing relationship, not Box Byte’s lead. Only a meeting titled “BB:” would still count for them.'));
      card2.append(kn);
    }
  };

  const drawOwed = (d) => {
    head(card3, 'Replies we owe', 'People who answered Box Byte with a yes, a question or a later, and whose message is the latest in the conversation. Box Byte answers on LinkedIn; a reply that needs Mack goes to him in the group.');
    card3.append(table([COL.person, COL.acc, COL.read, COL.lastIn, COL.zoho], d.owed, 'Waiting on us'));
  };
  const drawHanded = (d) => {
    head(card4, 'Handed to Mack', d.haveBB
      ? 'People Box Byte posted in the group for Mack to take over, newest first, with where they stand in Zoho and their meetings from the team Outlook calendars, Fireflies and Zoho.'
      : 'People Box Byte posted in the group for Mack to take over, newest first, with where they stand in Zoho and whether a meeting is in Zoho.');
    card4.append(table([COL.person, COL.ho, COL.read, COL.zoho, COL.met, COL.next], d.handoffs, 'Handed to Mack'));
  };

  const render = () => {
    if (!ed.tried && !ed.loading) loadEd();
    const rows0 = rowsOf('bb_track');
    const contacts0 = rowsOf('qa_contact_rows');
    const w = rows0 && contacts0 ? withChanges(contacts0, rowsOf('introductions') || [], rows0) : null;
    const rows = w ? w.rows : rows0;
    const d = rows && rows.length && w ? build(rows, w.contacts, w.intros, rowsOf('meetings') || [], undefined, rowsOf('bb_meet') || []) : null;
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
  const start = () => {
    if (!mount()) return;
    window.dash.onData(render, 'bb');
    window.addEventListener('cc-signin', () => { ed.tried = false; ed.can = false; });
    window.addEventListener('cc-perms', () => { ed.tried = false; loadEd(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
