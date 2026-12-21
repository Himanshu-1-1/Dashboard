/* Signed referral agreements and Priority 99 (Hemang, Dec 12, 2026: a partner who has signed the referral agreement
   in Zoho Sign but is not at Priority 99 should be reported on B2B Today). Public site only.

   Priority 99 is the team's mark for a signed partner (the Partner Funnel Overview's "P99 Signed"). This card checks
   that mark against the referral agreements Zoho CRM holds from Zoho Sign: the `agreements` calc, one row per party
   (a contact, or a company when nobody is on the agreement), Signed once any copy is signed, test sends from our own
   companies left out, and a referral agreement known by "referral" in its name (a copy attached by hand counts too).
     - Signed, not at Priority 99: everyone who signed whose Priority in Zoho is anything else, B2B tag or not, with
       the day they signed (opening the agreement in Zoho) and, for a login that may change Zoho, a button to set
       Priority 99 (zoho-change.js: confirmed by a person and logged, like every change from the dashboard). A company
       that signed with nobody on the agreement is in step when anyone Zoho holds at that company is at Priority 99;
       otherwise the company is listed with the people Zoho holds there and no button, since the page cannot tell who
       signed for it. An agreement whose contact is not in today's data is listed so the link can be fixed.
     - Priority 99, no signed agreement: the reverse, so the mark stays honest (added the same day under the standing
       ask to improve something with each update). Each row says what Zoho Sign does hold for them: an agreement out
       for signature, one that expired or was declined, a colleague who signed, or other signed documents such as an
       MNDA, which shows when a partner signed something other than the referral agreement. A login that may change
       Zoho can pick the right Priority there.
   Both tiles aim at 0 and open their list under the tiles, like the account gaps card. Mounts right under the Partner
   Funnel Overview. Rules are pure (window.CC_P99, module.exports; tests/p99check.test.mjs, synthetic). */
(() => {
  const str = (v) => (v == null ? '' : String(v));
  const day = (v) => (v ? str(v).slice(0, 10) : null);
  const OWN = /tech\s*-?\s*transpire|true\s*lean|akhani/i;
  const ourTeam = (c) => !!(c && (c.staff || OWN.test(str(c.account))));
  const SIGNED = /signed|completed/i;
  const isB2B = (c) => Array.isArray(c && c.camps) && c.camps.includes('rp');
  const byName = (x, y) => str(x.name).localeCompare(str(y.name));
  const named = (a) => (a && a !== '—' ? str(a) : null);

  /* agreements: rows of the `agreements` calc; contacts: rows of `qa_contact_rows`; signDocs: `sign_docs` rows (only
     for the other documents a Priority 99 contact has signed). Returns null when either list is missing, so the card
     never reads as all clear on data that did not load. */
  const check = (agreements, contacts, signDocs) => {
    if (!Array.isArray(agreements) || !Array.isArray(contacts) || !contacts.length) return null;
    const refs = agreements.filter((a) => a && a.kind === 'Referral agreement');
    const byId = new Map();
    const byAcct = new Map();
    contacts.forEach((c) => {
      const id = str(c && c.id);
      if (!id) return;
      byId.set(id, c);
      const aid = str(c.account_id);
      if (aid) { if (!byAcct.has(aid)) byAcct.set(aid, []); byAcct.get(aid).push(c); }
    });
    const signedContact = new Map();
    const signedCompany = new Map();
    const mates = new Map();
    refs.filter((a) => a.state === 'Signed').forEach((a) => {
      const cid = str(a.contact_id);
      const aid = str(a.account_id);
      if (cid) {
        signedContact.set(cid, a);
        if (aid) {
          const c = byId.get(cid);
          if (!mates.has(aid)) mates.set(aid, []);
          mates.get(aid).push({ id: cid, name: c ? c.name : str(a.partner), on: day(a.completed), doc_id: a.doc_id || null });
        }
      } else if (aid) signedCompany.set(aid, a);
    });

    const signed = [];
    signedContact.forEach((a, cid) => {
      const c = byId.get(cid);
      if (!c) {
        signed.push({ kind: 'gone', zid: cid, name: str(a.partner) || 'Unknown contact', account: named(a.account), account_id: str(a.account_id) || null, signed: day(a.completed), doc_id: a.doc_id || null, priority: null, assigned: null, b2b: false, dnc: false, people: [] });
        return;
      }
      if (c.priority === '99') return;
      signed.push({ kind: 'contact', zid: cid, name: c.name, account: c.account || named(a.account), account_id: c.account_id || str(a.account_id) || null, signed: day(a.completed), doc_id: a.doc_id || null, priority: c.priority || null, assigned: c.assigned || null, b2b: isB2B(c), dnc: !!c.dnc, people: [] });
    });
    signedCompany.forEach((a, aid) => {
      const people = (byAcct.get(aid) || []).filter((p) => !ourTeam(p));
      if (people.some((p) => p.priority === '99')) return;
      const company = named(a.account) || str(a.partner) || 'Unknown company';
      signed.push({
        kind: 'company', zid: null, name: company, account: company, account_id: aid, signed: day(a.completed), doc_id: a.doc_id || null, priority: null, assigned: null,
        b2b: people.some(isB2B), dnc: false,
        people: people.slice().sort((x, y) => Number(isB2B(y)) - Number(isB2B(x)) || byName(x, y)).map((p) => ({ name: p.name, priority: p.priority || null, b2b: isB2B(p) })),
      });
    });
    signed.sort((x, y) => str(y.signed).localeCompare(str(x.signed)) || byName(x, y));

    const others = new Map();
    (Array.isArray(signDocs) ? signDocs : []).forEach((d) => {
      if (!d || !SIGNED.test(str(d.zohosign__Document_Status)) || /referral/i.test(str(d.Name)) || OWN.test(str(d.zohosign__Account))) return;
      const label = str(d.Name).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!label) return;
      [str(d.zohosign__Contact_id), str(d.zohosign__Account_id)].forEach((k) => {
        if (!k) return;
        if (!others.has(k)) others.set(k, new Set());
        others.get(k).add(label);
      });
    });
    const refContact = new Map();
    const refCompany = new Map();
    refs.forEach((a) => {
      const cid = str(a.contact_id);
      const aid = str(a.account_id);
      if (cid) refContact.set(cid, a); else if (aid) refCompany.set(aid, a);
    });
    const p99 = [];
    contacts.forEach((c) => {
      const id = str(c && c.id);
      if (!id || c.priority !== '99' || ourTeam(c)) return;
      const aid = str(c.account_id);
      if (signedContact.has(id) || (aid && signedCompany.has(aid))) return;
      let holds = { state: 'none', on: null, doc_id: null, who: null };
      const own = refContact.get(id) || (aid ? refCompany.get(aid) : null);
      if (own) {
        holds = own.state === 'Out for signature' ? { state: 'out', on: day(own.sent), doc_id: own.doc_id || null, who: null }
          : own.state === 'Expired, not re-sent' ? { state: 'expired', on: day(own.sent), doc_id: own.doc_id || null, who: null }
            : { state: 'other', on: day(own.sent), doc_id: own.doc_id || null, who: str(own.state) || null };
      } else {
        const mate = (aid ? mates.get(aid) || [] : []).find((m) => m.id !== id);
        if (mate) holds = { state: 'colleague', on: mate.on, doc_id: mate.doc_id, who: mate.name };
      }
      const docs = [...new Set([...(others.get(id) || []), ...(aid ? others.get(aid) || [] : [])])].slice(0, 3);
      p99.push({ zid: id, name: c.name, account: c.account || null, account_id: aid || null, priority: '99', assigned: c.assigned || null, b2b: isB2B(c), dnc: !!c.dnc, holds, docs });
    });
    p99.sort(byName);
    return { signed, p99, signedTotal: signedContact.size + signedCompany.size, p99Total: contacts.filter((c) => c && c.priority === '99' && !ourTeam(c)).length };
  };

  /* Moves out of Priority 99 (Hemang, Dec 21, 2026: a signed partner should almost never leave 99, so every move is
     counted and needs a reason). events: rows of the `p3_events` calc; contacts: `qa_contact_rows`; changes: the
     dashboard's change log (zoho-change.js), whose entries carry the reason given. Newest first, within `days`. */
  const LEFT_DAYS = 120;
  const leftP99 = (events, contacts, changes, now, days) => {
    if (!Array.isArray(events)) return null;
    const lim = (now || Date.now()) - (days || LEFT_DAYS) * 86400000;
    const byId = new Map((contacts || []).map((c) => [str(c && c.id), c]));
    const why = new Map();
    (changes || []).forEach((c) => {
      if (!c || c.kind !== 'contact_priority' || c.undo_of != null || str(c.old) !== '99' || !c.note) return;
      why.set(str(c.record), { note: str(c.note), by: str(c.by), at: str(c.at) });
    });
    const out = [];
    events.forEach((e) => {
      if (!e || e.field !== 'Priority' || str(e.from) !== '99' || str(e.to) === '99') return;
      const t = Date.parse(e.at);
      if (!Number.isFinite(t) || t < lim) return;
      const id = str(e.contact_id);
      const c = byId.get(id);
      if (c && ourTeam(c)) return;
      out.push({ zid: id, name: c ? c.name : 'Contact not in today’s data', account: c ? c.account : null, account_id: c ? c.account_id : null, to: str(e.to), at: e.at, now: c ? c.priority : null, why: why.get(id) || null, gone: !c });
    });
    out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return out;
  };

  const API = { check, leftP99, LEFT_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.CC_P99 || !window.dash) return;
  window.CC_P99 = API;

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return window.dash.data(id) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' ? d.data || [] : null; };
  const intF = (n) => Number(n).toLocaleString('en-US');
  const dayF = (s) => (s ? new Date(Date.parse(s + 'T12:00:00Z')).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : null);
  const zlink = (module, id, text, title) => {
    const a = el('a', 'cc-zlink', text);
    a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener';
    a.title = title || 'Open in Zoho CRM';
    return a;
  };
  const pr = (v) => (v ? 'P' + v : 'Not set');

  const card = el('section', 'cc-card cc-na cc-p99');
  card.id = 'b2-p99';
  card.setAttribute('aria-labelledby', 'b2-p99-title');
  const head = el('div', 'cc-b2-scorehead');
  const titleBox = el('div');
  const title = el('h2', null, 'Signed referral agreements and Priority 99');
  title.id = 'b2-p99-title';
  titleBox.append(title, el('p', 'cc-b2-insight', 'Priority 99 marks a signed partner, so everyone who signed the referral agreement in Zoho Sign should be at Priority 99, and nobody else.'));
  const stateEl = el('span', 'cc-b2-state');
  head.append(titleBox, stateEl);
  const tiles = el('div', 'cc-na-tiles cc-p99-tiles');
  tiles.setAttribute('role', 'group');
  tiles.setAttribute('aria-label', 'Referral agreements against Priority 99');
  const list = el('div', 'cc-b2-wrap cc-na-list');
  list.id = 'b2-p99-list';
  list.hidden = true;
  const note = el('p', 'cc-b2-insight cc-na-note');
  note.hidden = true;
  card.append(head, tiles, list, note);

  let tab = null;

  const nextSigned = (r) => {
    const box = el('span', 'cc-p99-step');
    if (r.kind === 'gone') { box.textContent = 'The agreement points to a contact that is not in today’s data: link it to the right contact in Zoho.'; return box; }
    if (r.kind === 'company') {
      box.textContent = `Set Priority 99 on whoever signed for ${r.name}.`;
      box.append(el('span', 'cc-p99-sub', r.people.length
        ? 'In Zoho at this company: ' + r.people.slice(0, 4).map((p) => `${p.name} (${pr(p.priority)})`).join(', ') + (r.people.length > 4 ? ` and ${intF(r.people.length - 4)} more` : '')
        : 'Nobody is in Zoho at this company yet.'));
      return box;
    }
    box.textContent = 'Set Priority 99' + (r.b2b ? '.' : ', and add the B2B tag.');
    if (r.priority === '9' || r.priority === '11' || r.dnc) box.append(el('span', 'cc-p99-sub cc-p99-warn', r.priority === '11' || r.dnc ? 'Marked do not contact: check before setting 99.' : 'At Priority 9: check why before setting 99.'));
    return box;
  };
  const holdsText = (h) => {
    if (h.state === 'out') return `Out for signature${h.on ? ' since ' + dayF(h.on) : ''}`;
    if (h.state === 'expired') return 'Expired or declined, not sent again';
    if (h.state === 'colleague') return `A colleague signed: ${h.who}${h.on ? ', ' + dayF(h.on) : ''}`;
    if (h.state === 'other') return h.who ? `Referral agreement: ${h.who}` : 'Referral agreement, not signed';
    return 'No referral agreement';
  };

  const COLS = {
    signed: [
      ['Partner', (r) => {
        if (r.kind === 'company') { const s = el('span'); s.append(el('strong', null, r.name), el('span', 'cc-p99-sub', 'Signed by the company, with nobody on the agreement')); return s; }
        const s = el('span');
        /* No contact link on a row whose contact is missing: the Zoho change button and the row icons key on that
           link, and they must never act on a record the page cannot see. The signed date still opens the agreement. */
        if (r.kind === 'gone') { s.append(el('strong', null, r.name), el('span', 'cc-p99-sub cc-p99-warn', 'Not in today’s contact list')); return s; }
        s.append(zlink('Contacts', r.zid, r.name));
        if (!r.b2b) s.append(el('span', 'cc-p99-sub', 'Not tagged “May 2026 - 100 B2B”'));
        return s;
      }],
      ['Company', (r) => (r.account_id ? zlink('Accounts', r.account_id, r.account || 'Company') : r.account || 'No company')],
      ['Signed', (r) => (r.doc_id ? zlink('CustomModule1', r.doc_id, dayF(r.signed) || 'Signed', 'Open the signed agreement in Zoho CRM') : dayF(r.signed) || 'Signed')],
      ['Priority now', (r) => (r.kind === 'company' ? '—' : r.kind === 'gone' ? '—' : pr(r.priority))],
      ['CRM owner', (r) => (r.kind === 'contact' ? r.assigned || 'Not assigned' : '—')],
      ['Next step', nextSigned],
    ],
    left: [
      ['Partner', (r) => { if (r.gone) return el('strong', null, r.name); const s = el('span'); s.append(zlink('Contacts', r.zid, r.name)); return s; }],
      ['Company', (r) => (r.account_id ? zlink('Accounts', r.account_id, r.account || 'Company') : r.account || 'No company')],
      ['Moved to', (r) => pr(r.to)],
      ['When', (r) => dayF(str(r.at).slice(0, 10))],
      ['Priority now', (r) => (r.gone ? '—' : pr(r.now))],
      ['Why', (r) => (r.why ? `${r.why.note} (${r.why.by})` : 'Changed in Zoho directly, no reason recorded')],
    ],
    p99: [
      ['Partner', (r) => { const s = el('span'); s.append(zlink('Contacts', r.zid, r.name)); if (!r.b2b) s.append(el('span', 'cc-p99-sub', 'Not tagged “May 2026 - 100 B2B”')); return s; }],
      ['Company', (r) => (r.account_id ? zlink('Accounts', r.account_id, r.account || 'Company') : r.account || 'No company')],
      ['Priority now', () => 'P99'],
      ['CRM owner', (r) => r.assigned || 'Not assigned'],
      ['What Zoho Sign holds', (r) => {
        const s = el('span');
        const t = holdsText(r.holds);
        s.append(r.holds.doc_id ? zlink('CustomModule1', r.holds.doc_id, t, 'Open the agreement in Zoho CRM') : document.createTextNode(t));
        if (r.docs.length) s.append(el('span', 'cc-p99-sub', 'Signed in Zoho Sign: ' + r.docs.join('; ')));
        return s;
      }],
      ['Next step', (r) => {
        const s = el('span', 'cc-p99-step');
        s.textContent = r.holds.state === 'colleague' ? 'Check whether they are the partner, or move them to the right Priority.'
          : r.holds.state === 'out' ? 'Chase the signature, or move them back until they sign.'
            : 'If they signed elsewhere, attach the signed copy in Zoho Sign; if not, set the right Priority.';
        return s;
      }],
    ],
  };

  const show = (k, d) => {
    tab = k;
    tiles.querySelectorAll('.cc-na-tile').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.k === k)));
    list.hidden = !k;
    note.hidden = !k;
    if (!k) { list.replaceChildren(); return; }
    const rows = k === 'signed' ? d.signed : k === 'left' ? d.left || [] : d.p99;
    const label = k === 'signed' ? 'Signed the referral agreement, not at Priority 99' : k === 'left' ? `Left Priority 99 in the last ${LEFT_DAYS} days` : 'At Priority 99, no signed referral agreement';
    list.setAttribute('aria-label', label);
    if (!rows.length && k === 'left') { list.replaceChildren(el('p', 'cc-pm-done', `Nobody has left Priority 99 in the last ${LEFT_DAYS} days.`)); return; }
    if (!rows.length) { list.replaceChildren(el('p', 'cc-pm-done', k === 'signed' ? 'Everyone who signed the referral agreement is at Priority 99.' : 'Everyone at Priority 99 has a signed referral agreement in Zoho Sign.')); return; }
    const cols = COLS[k];
    const tbl = el('table', 'cc-tbl cc-na-tbl cc-p99-tbl');
    const th = el('thead'); const hr = el('tr');
    cols.forEach(([x]) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr');
      cols.forEach(([, f]) => { const v = f(r); const td = el('td'); if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v; tr.append(td); });
      tb.append(tr);
    });
    tbl.append(tb);
    list.replaceChildren(el('p', 'cc-na-cap', `${label} (${intF(rows.length)})`), tbl);
  };

  const render = () => {
    const ag = rowsOf('agreements');
    const people = rowsOf('qa_contact_rows');
    const docs = rowsOf('sign_docs');
    const d = check(ag, people, docs);
    if (d) { const ev = rowsOf('p3_events'); d.left = ev ? leftP99(ev, people, window.CC_ZCHANGE ? window.CC_ZCHANGE.log() : []) : null; }
    card.classList.remove('cc-na-bad', 'cc-na-good');
    stateEl.className = 'cc-b2-state';
    if (!d) {
      const failed = ['agreements', 'qa_contact_rows'].some((id) => dataOf(id).status === 'error');
      stateEl.textContent = '';
      tiles.replaceChildren(el('p', 'cc-b2-insight', failed ? 'The Zoho Sign documents or the contact list did not load in this build, so this check cannot run.' : 'Waiting for the Zoho Sign documents and the contact list to load.'));
      list.hidden = true; note.hidden = true; list.replaceChildren();
      return;
    }
    const open = d.signed.length + d.p99.length;
    card.classList.add(open ? 'cc-na-bad' : 'cc-na-good');
    stateEl.textContent = open ? `${intF(open)} to fix` : 'In step';
    stateEl.classList.add(open ? 'cc-b2-bad' : 'cc-b2-ok');
    const TABS = [
      ['signed', 'Signed, not at Priority 99', d.signed.length, `Signed the referral agreement in Zoho Sign (${intF(d.signedTotal)} ${d.signedTotal === 1 ? 'has' : 'have'})`],
      ['p99', 'Priority 99, no signed agreement', d.p99.length, `At Priority 99 in Zoho (${intF(d.p99Total)} ${d.p99Total === 1 ? 'is' : 'are'}), no signed referral agreement`],
    ];
    /* informational, not a target: moves out of 99 are allowed with a reason, so this tile never turns the card red */
    if (d.left) TABS.push(['left', 'Left Priority 99', d.left.length, `Moved out of Priority 99 in the last ${LEFT_DAYS} days; ${intF(d.left.filter((r) => !r.why).length)} with no reason recorded`, true]);
    tiles.replaceChildren(...TABS.map(([k, label, n, sub, info]) => {
      const b = el('button', 'cc-pm-tile cc-na-tile ' + (info ? (n ? 'cc-pm-warn' : 'cc-pm-ok') : n ? 'cc-pm-bad' : 'cc-pm-ok'));
      b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-controls', 'b2-p99-list');
      const txt = el('span', 'cc-na-txt');
      txt.append(el('span', 'cc-pm-label', label), el('span', 'cc-pm-sub', sub + (info ? '.' : '. Target 0.')));
      b.append(el('span', 'cc-pm-num', intF(n)), txt, el('span', 'cc-na-chev'));
      b.setAttribute('aria-label', `${label}: ${intF(n)}${info ? '' : ', target 0'}. ${tab === k ? 'Hide' : 'Show'} the list.`);
      b.title = sub + (info ? '.' : '. Target 0.') + ' Select to show or hide the list.';
      b.addEventListener('click', () => show(tab === k ? null : k, d));
      return b;
    }));
    note.textContent = (tab === 'left' ? 'Moves out of Priority 99 come from Zoho’s Priority History. A move made from the dashboard asks for a reason, shown here; a move made in Zoho directly has none. Priority 33 is for a signed partnership that has ended on both sides; 9 is kept for rare cases such as a partner who signed expecting work we never sent. ' : '') + 'Read from the Zoho Sign documents Zoho CRM holds: a referral agreement is known by “referral” in its name, it counts as signed once any copy is signed, and test sends from our own companies are left out. Priority is each contact’s Priority in Zoho. A company that signed with nobody on the agreement is in step when anyone Zoho holds at that company is at Priority 99. Fix it in Zoho and the row drops off at the next refresh.';
    show(TABS.some(([k]) => k === tab) ? tab : null, d);
  };

  const mount = () => {
    const root = document.getElementById('b2-root');
    if (!root) return false;
    const pf = document.getElementById('b2-pf');
    if (pf && pf.parentNode === root) pf.after(card); else root.prepend(card);
    return true;
  };
  const start = () => { if (mount()) window.dash.onData(render, 'today'); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
