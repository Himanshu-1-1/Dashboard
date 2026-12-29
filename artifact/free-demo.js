/* Who signed up for the free demo (Hemang, Dec 29, 2026: "we get their names and email IDs first"; free-demo/ is the
   demo itself). A card at the top of the ICP Prospecting tab, there only once somebody has signed up: who they are, how
   they sell, in their own steps and words, what they did in it and when they were last there, so nobody is called cold.
   My day has one line about the people who opened theirs and are in no Zoho record yet, with the way to this list.

   Add to Zoho uses the same dialog as the people who are not in Zoho (nonzoho.js): shown first, confirmed, logged under
   the name of whoever pressed it, with the ICP tag and Priority 3 offered. A sign-up whose email address is on a contact
   already opens that contact's brief instead. Removing somebody deletes what the demo kept of them; only a login that
   manages logins can.

   The list comes from the backend (backend/freedemo.js), only to a login that holds all the data, and is kept nowhere.
   What a visitor typed is shown as text and never read as an instruction. Undo: drop this file and its stylesheet. */
(() => {
  'use strict';
  const dash = window.dash;
  if (window.CC_SIGNUPS || !dash) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/Contacts/'; const AGAIN_MS = 5 * 60 * 1000; const PAGE = 25;
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; kids.flat().forEach((k) => { if (k != null && k !== '') n.append(k); }); return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
  const many = (n, one, more) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more || one + 's'}`;
  const dayF = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' });
  const day = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? dayF.format(new Date(t)) : ''; };
  const full = () => !window.CC_SCOPE || window.CC_SCOPE.full !== false;
  const st = { people: null, canRemove: false, at: 0, busy: false, all: false, note: '' };

  const call = async (method, path, body) => {
    const u = window.CC_USER; if (!u || !u.name || !u.auth) throw new Error('Sign in again to do this.');
    let res; let j = null;
    try { res = await fetch(base() + path, { method, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined }); } catch (err) { throw new Error('No answer came back. Try again.'); }
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || `The backend answered with an error (${res.status}).`);
    return j;
  };
  const load = async (force) => {
    if (st.busy || !full() || !window.CC_USER || !window.CC_USER.auth || (!force && Date.now() - st.at < AGAIN_MS)) return;
    st.busy = true;
    try { const j = await call('GET', '/free-demo'); st.people = j.people; st.canRemove = j.can_remove; } catch (err) { /* the card stays as it was; the next opening asks again */ } finally { st.busy = false; st.at = Date.now(); draw(); }
  };

  /* a contact in Zoho with the address they signed up with, whichever of its email fields holds it */
  const rowsOf = (id) => { try { const d = dash.data(id); return d && d.status === 'ok' ? d.data || [] : []; } catch (err) { return []; } };
  const PAGES = ['qa_contacts', 'qa_contacts_2', 'qa_contacts_3', 'qa_contacts_4']; const MAILS = ['Email', 'Personal_Email', 'Additional_Email_1', 'Additional_Email_2'];
  let memo = { src: null, map: new Map() };
  const contactOf = (email) => {
    const pages = PAGES.map(rowsOf);
    if (memo.src !== pages[0]) { const map = new Map(); pages.flat().forEach((r) => MAILS.forEach((f) => { const e = str(r[f]).trim().toLowerCase(); if (e && !map.has(e)) map.set(e, str(r.id)); })); memo = { src: pages[0], map }; }
    return memo.map.get(str(email).toLowerCase()) || '';
  };
  const idOf = (p) => p.zoho || contactOf(p.email);
  const waiting = () => (st.people || []).filter((p) => p.opened && !idOf(p));

  /* ---------------------------------------------------------------- the card */
  const card = el('article', 'cc-card cc-sg'); card.id = 'fd-signups'; card.hidden = true;
  const did = (p) => {
    const out = [p.changes ? `Made ${many(p.changes, 'change')}` : 'Changed nothing yet', p.logo ? 'has a logo on it' : '', p.books ? `pressed Book a walkthrough${p.books > 1 ? ` ${p.books} times` : ''}` : ''].filter(Boolean);
    return out.join(', ');
  };
  const time = (s) => (s < 60 ? 'under a minute' : s < 5400 ? many(Math.round(s / 60), 'minute') : many(Math.round(s / 3600), 'hour'));
  const remove = async (p, b) => {
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = `Remove ${p.name} for good?`; setTimeout(() => { if (b.isConnected && !b.disabled) { b.dataset.sure = ''; b.textContent = 'Remove'; } }, 6000); return; }
    b.disabled = true; try { await call('POST', '/free-demo/remove', { id: p.id }); st.people = st.people.filter((x) => x.id !== p.id); st.note = `${p.name} was removed, with everything the demo kept of them.`; } catch (err) { st.note = err.message; } draw();
  };
  const add = (p) => window.CC_NZ.addPerson({ name: p.name, company: p.firm || '', emails: [p.email], demo: p.id, icp: true, b2b: false, priority: '3' }, {
    after: (id) => { p.zoho = id; p.zoho_by = (window.CC_USER || {}).name || ''; draw(); }, done: 'When they signed up and how they sell is in the contact’s description. The dashboard’s own lists have them after the next update.' });
  const acts = (p) => {
    const id = idOf(p); const box = el('div', 'cc-sg-acts');
    if (id) {
      const known = contactOf(p.email) === id && typeof window.CC_BRIEF === 'function';
      const a = el('a', 'cc-go', 'Open in Zoho'); a.href = ZOHO + encodeURIComponent(id); a.target = '_blank'; a.rel = 'noopener noreferrer';
      box.append(known ? btn('cc-go', 'Open the brief', () => window.CC_BRIEF(id)) : a);
    } else if (window.CC_NZ && window.CC_NZ.addPerson && window.CC_NZ.canAdd()) box.append(btn('cc-go cc-do', 'Add to Zoho', () => add(p)));
    if (st.canRemove) box.append(btn('cc-go cc-soft', 'Remove', (b) => remove(p, b)));
    return box;
  };
  const cell = (label, ...kids) => { const td = el('td', '', ...kids); td.dataset.h = label; return td; };
  const row = (p) => {
    const id = idOf(p); const mail = el('a', 'cc-sg-mail', p.email); mail.href = 'mailto:' + encodeURIComponent(p.email).replace('%40', '@');
    const site = p.site ? el('a', '', p.site) : null; if (site) { site.href = 'https://' + p.site; site.target = '_blank'; site.rel = 'noopener noreferrer'; }
    const tr = el('tr', '',
      cell('Person', el('b', '', p.name), el('small', '', mail), id ? el('small', '', p.zoho_by ? `In Zoho, added by ${p.zoho_by}` : 'In Zoho') : null),
      cell('Company', p.firm || 'Not given', site ? el('small', '', site) : null),
      cell('How they sell', p.how || 'Not set up yet', p.typed ? el('small', '', `They typed: “${p.typed}”`) : null),
      cell('What they did', did(p)),
      cell('Last visit', day(p.seen), el('small', '', `${time(p.secs)} in ${many(p.visits, 'visit')}`)),
      cell('', acts(p)));
    return tr;
  };
  const table = (people) => {
    const head = el('tr', '', ['Person', 'Company', 'How they sell', 'What they did', 'Last visit', ''].map((t) => { const th = el('th', '', t); th.scope = 'col'; if (!t) th.setAttribute('aria-label', 'What to do'); return th; }));
    const t = el('table', 'cc-tbl cc-sg-tbl', el('thead', '', head), el('tbody', '', people.map(row))); t.setAttribute('aria-label', 'Signed up for the free demo'); return el('div', 'cc-sg-wrap', t);
  };
  function draw() {
    line();
    const people = st.people || []; card.hidden = !people.length; if (!people.length) { card.replaceChildren(); return; }
    const page = document.getElementById('icp'); const top = document.getElementById('hero-icp'); if (!card.isConnected && page) page.insertBefore(card, top && top.parentNode === page ? top : page.firstChild);
    const by = (a, b) => (Date.parse(b.seen || b.asked) || 0) - (Date.parse(a.seen || a.asked) || 0);
    const open = people.filter((p) => p.opened).sort(by); const not = people.filter((p) => !p.opened).sort(by); const n = waiting().length;
    const head = el('div', 'cc-card-head', el('h2', '', 'Signed up for the free demo'), el('p', '', `${many(people.length, 'person', 'people')}, ${open.length === people.length ? 'all of whom opened it' : `${open.length} of whom opened it`}. ${n ? `${many(n, 'is', 'are')} not in Zoho yet.` : 'Everyone who opened it is in Zoho.'}`));
    const kids = [head]; if (st.note) { const s = el('p', 'cc-sg-note', st.note); s.setAttribute('role', 'status'); kids.push(s); }
    if (open.length) kids.push(table(st.all ? open : open.slice(0, PAGE))); if (open.length > PAGE && !st.all) kids.push(btn('cc-go', `Show all ${open.length}`, () => { st.all = true; draw(); }));
    if (not.length) {
      const list = el('ul', 'cc-sg-not', not.map((p) => { const li = el('li', '', el('b', '', p.name), ` ${p.email}, asked ${day(p.asked)}`); if (st.canRemove) li.append(' ', btn('cc-go cc-soft', 'Remove', (b) => remove(p, b))); return li; }));
      const d = el('details', 'cc-sg-more', el('summary', '', `${many(not.length, 'person', 'people')} asked for it and did not open it yet`), el('p', 'cc-sg-dim', 'Anyone can type anyone’s address, so nobody here has shown yet that it is theirs. Do not write to them.'), list); d.open = Boolean(card.querySelector('.cc-sg-more[open]')); kids.push(d);
    }
    card.replaceChildren(...kids);
  }

  /* ---------------------------------------------------------------- one line on My day */
  const note = el('p', 'cc-sg-day'); note.hidden = true;
  function line() {
    const n = waiting().length; note.hidden = !n; if (!n) return;
    const hero = document.querySelector('#myday .cc-md-hero'); if (!hero) { note.hidden = true; return; } if (note.parentNode !== hero) hero.append(note);
    note.replaceChildren(`${many(n, 'person', 'people')} tried the free demo and ${n === 1 ? 'is' : 'are'} not in Zoho yet. `, btn('cc-md-go', 'See who', () => { dash.showTab('icp'); requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({ block: 'center' }); }); }));
  }

  dash.onData(() => { load(); draw(); }, 'icp');
  dash.onData(() => { load(); line(); }, 'myday');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  window.CC_SIGNUPS = { load: () => load(true), waiting: () => waiting().length };
})();
