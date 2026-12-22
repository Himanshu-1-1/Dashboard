/* People we talk with who are not in Zoho (Hemang, Dec 22, 2026). The Chief of Staff bot lists everyone Mack or
   Shruti talks with on LinkedIn whom it could not match to a Zoho Contact or Lead (dataset non_zoho, split at the build
   by scripts/nonzoho.mjs; the words of the messages are the lazy part non_zoho_msgs). A card on the B2B tab, right
   under Who we spoke with, which counts their follow-ups and new conversations (spoke.js).

   What it shows, from the bot's spec: one row per person, newest message from them first, sortable; a Needs a reply
   flag when their last message is newer than ours; why there is no Zoho record; Zoho records that were close matches,
   as links for a person to choose (never picked here); company pages in a section of their own; the conversation, theirs
   on the left and ours on the right, with time and inbox. Filters for reason, category and inbox; teammate rows are
   hidden until asked for. A missing value reads unknown and nothing is guessed.

   Hemang's decisions that day: everything the bot sends is shown, personal rows and phone numbers included, to every
   login that holds all the data; Add to Zoho creates the contact in one step from a dialog that shows what will be
   written, with the B2B tag and Priority 5 offered and the CRM owner empty, all editable (backend kind contact_create).
   Message text is shown as text and is never read as an instruction. Public passcode-locked site only. */
(() => {
  if (window.CC_NZ || !window.dash) return;
  const CT = 'America/Chicago';
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const intF = (n) => Number(n).toLocaleString('en-US');
  const stampF = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const dayF = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric' });
  const when = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? dayF.format(new Date(t)) : 'unknown'; };
  const whenLong = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? stampF.format(new Date(t)) + ' CT' : 'unknown'; };
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const INBOX = { mack: 'Mack', shruti: 'Shruti' };
  const REASON = {
    no_zoho_record: 'No Zoho record',
    ambiguous_same_name: 'Name matches more than one record',
    name_differs: 'A similar name is in Zoho',
    company_page: 'Company page',
    not_in_zoho_when_seen: 'Bot asked to add them',
    unknown: 'Reason unknown',
  };
  const CATS = ['work', 'unknown', 'personal', 'teammate'];
  const CAT_LABEL = { work: 'Work', unknown: 'Unknown', personal: 'Personal', teammate: 'Teammate' };
  const dataOf = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' ? d.data || [] : null; };
  const needsReply = (r) => { const i = Date.parse(r.last_in); const o = Date.parse(r.last_out); return Number.isFinite(i) && (!Number.isFinite(o) || i > o); };
  const inboxOf = (r) => (r.accounts && r.accounts.length ? r.accounts.map((a) => INBOX[a] || a).join(' and ') : 'unknown');
  const num = (v) => (v == null ? 'unknown' : intF(v));

  const st = { open: false, reason: 'all', cat: 'nohide', inbox: 'all', reply: false, added: new Map() };

  /* ---------- skeleton ---------- */
  const card = el('section', 'cc-card cc-nz');
  card.id = 'b2-nz';
  card.setAttribute('aria-labelledby', 'b2-nz-title');
  const head = el('div', 'cc-nz-head');
  const title = el('h2', null, 'People we talk with who are not in Zoho');
  title.id = 'b2-nz-title';
  const toggle = btn('cc-go cc-nz-toggle', 'Show the list', () => { st.open = !st.open; render(); });
  toggle.setAttribute('aria-controls', 'b2-nz-more');
  head.append(title, toggle);
  const sub = el('p', 'cc-b2-insight');
  const more = el('div', 'cc-nz-more');
  more.id = 'b2-nz-more';
  card.append(head, sub, more);

  /* ---------- the conversation, and Add to Zoho ---------- */
  const dlg = el('dialog', 'cc-nz-dlg');
  const pane = el('div', 'cc-nz-pane');
  dlg.append(pane);
  dlg.setAttribute('aria-labelledby', 'cc-nz-dtitle');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const showDlg = () => { if (!dlg.isConnected) document.body.append(dlg); if (!dlg.open) dlg.showModal(); };
  const rowOf = (key) => (dataOf('non_zoho') || []).find((r) => r.key === key) || null;
  const factsOf = (r) => {
    const dl = el('dl', 'cc-nz-facts');
    const add = (k, v) => { dl.append(el('dt', null, k), el('dd', null, v == null || v === '' ? 'unknown' : v)); };
    add('Company', r.company);
    add('Inbox', inboxOf(r));
    add('Category', CAT_LABEL[r.category] || 'unknown');
    add('Relationship', r.relationship);
    add('Last from them', r.last_in ? whenLong(r.last_in) : 'none on record');
    add('Last from us', r.last_out ? whenLong(r.last_out) : 'none on record');
    add('Messages', r.n_total == null ? 'unknown' : `${intF(r.n_total)} (${num(r.n_in)} from them, ${num(r.n_out)} from us)`);
    add('Email', r.emails && r.emails.length ? r.emails.join(', ') : r.email_domain ? 'at ' + r.email_domain : null);
    add('Phone', r.phones && r.phones.length ? r.phones.join(', ') : null);
    add('Why not in Zoho', r.detail || REASON[r.reason]);
    return dl;
  };
  const openConversation = async (key) => {
    const r = rowOf(key);
    if (!r) return;
    const h = el('h2', null, r.name); h.id = 'cc-nz-dtitle';
    const top = el('header', 'cc-nz-dhead');
    const acts = el('div', 'cc-nz-acts');
    if (r.profile_url) { const a = el('a', 'cc-chip', 'Open on LinkedIn'); a.href = r.profile_url; a.target = '_blank'; a.rel = 'noopener noreferrer'; acts.append(a); }
    acts.append(btn('cc-chip', 'Close', () => dlg.close()));
    top.append(h, acts);
    const convo = el('div', 'cc-nz-convo');
    convo.setAttribute('aria-live', 'polite');
    convo.append(el('p', 'cc-nz-dim', 'Loading the messages…'));
    pane.replaceChildren(top, factsOf(r), el('h3', 'cc-nz-sub', 'Conversation'), convo);
    showDlg();
    let msgs = null; let failed = null;
    try {
      const all = typeof window.CC_LAZY === 'function' ? await window.CC_LAZY('non_zoho_msgs') : null;
      msgs = all && Array.isArray(all[key]) ? all[key] : [];
    } catch (err) { failed = err && err.message ? err.message : 'The messages did not load.'; }
    if (!dlg.open || pane.querySelector('#cc-nz-dtitle') !== h) return;
    if (failed) { convo.replaceChildren(el('p', 'cc-fail', failed)); return; }
    if (!msgs.length) { convo.replaceChildren(el('p', 'cc-nz-dim', 'The bot sent no messages for them.')); return; }
    const ol = el('ol', 'cc-nz-msgs');
    msgs.slice().sort((a, b) => str(a.at).localeCompare(str(b.at))).forEach((m) => {
      const li = el('li', 'cc-nz-msg ' + (m.dir === 'out' ? 'cc-nz-ours' : 'cc-nz-theirs'));
      li.append(el('p', 'cc-nz-mmeta', `${m.dir === 'out' ? 'Our side' : r.name} · ${whenLong(m.at)}${r.reason === 'not_in_zoho_when_seen' ? ' (when the bot saw it)' : ''} · ${INBOX[m.account] ? INBOX[m.account] + '’s inbox' : 'inbox unknown'}`));
      if (m.subject) li.append(el('p', 'cc-nz-msubj', m.subject));
      li.append(el('p', 'cc-nz-mtext', m.text || 'No words in this message'));
      ol.append(li);
    });
    convo.replaceChildren(ol);
    if (r.capped) convo.append(el('p', 'cc-nz-dim', 'Older messages were left out by the bot; these are the newest 50.'));
  };

  const zc = () => window.CC_ZCHANGE;
  const canAdd = () => { const z = zc(); return Boolean(z && typeof z.can === 'function' && z.can() && typeof z.createContact === 'function'); };
  const splitName = (n) => { const w = str(n).replace(/\s+/g, ' ').trim().split(' '); return w.length > 1 ? { first: w.slice(0, -1).join(' '), last: w[w.length - 1] } : { first: w[0] || '', last: '' }; };
  const openAdd = (key) => {
    const r = rowOf(key);
    if (!r || !canAdd()) return;
    const z = zc();
    const opts = (z.options && z.options()) || {};
    const nm = splitName(r.name);
    const h = el('h2', null, `Add ${r.name} to Zoho`); h.id = 'cc-nz-dtitle';
    const form = el('form', 'cc-nz-form');
    const field = (label, input) => { const w = el('label', 'cc-nz-field'); w.append(el('span', null, label), input); return w; };
    const inp = (v, max) => { const i = el('input', 'cc-nz-in'); i.type = 'text'; i.value = v || ''; i.maxLength = max; return i; };
    const first = inp(nm.first, 60); const last = inp(nm.last, 80);
    const company = inp(r.company, 120);
    const li = inp(r.profile_url && /\/in\//.test(r.profile_url) ? r.profile_url : '', 300);
    const email = inp(r.emails && r.emails[0], 254);
    const b2b = el('input'); b2b.type = 'checkbox'; b2b.checked = true;
    const b2bLab = el('label', 'cc-nz-check'); b2bLab.append(b2b, document.createTextNode(` Add the B2B tag (${str(opts.b2b_tag) || 'May 2026 - 100 B2B'})`));
    const pri = el('select', 'cc-nz-in');
    pri.append(new Option('No Priority', ''), ...(Array.isArray(opts.new_priority) ? opts.new_priority : ['1', '3', '5', '9']).map((v) => new Option('Priority ' + v, v)));
    pri.value = '5';
    const own = el('select', 'cc-nz-in');
    own.append(new Option('No CRM owner', ''), ...(Array.isArray(opts.assigned) ? opts.assigned : []).map((v) => new Option(v, v)));
    const msg = el('p', 'cc-nz-msg-err'); msg.setAttribute('role', 'alert'); msg.hidden = true;
    const go = el('button', 'cc-go cc-nz-go', 'Create in Zoho'); go.type = 'submit';
    const cancel = btn('cc-chip', 'Cancel', () => dlg.close());
    let key2 = z.newKey();
    form.append(
      el('p', 'cc-nz-dim', 'This creates a new Contact in Zoho now, under your name in the dashboard’s log, with what is below. Zoho is searched first for the same LinkedIn profile, name or email, and nothing is added if they are there. A contact made here cannot be removed from the dashboard.'),
      field('First name', first), field('Last name', last), field('Company', company), field('LinkedIn profile', li), field('Email', email),
      b2bLab, field('Priority', pri), field('CRM owner', own), msg,
    );
    const actsRow = el('div', 'cc-nz-acts'); actsRow.append(go, cancel); form.append(actsRow);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true; go.textContent = 'Creating…'; msg.hidden = true;
      const value = { first: first.value.trim(), last: last.value.trim(), company: company.value.trim(), linkedin: li.value.trim(), email: email.value.trim(), b2b: b2b.checked, priority: pri.value, owner: own.value, inbox: r.accounts || [] };
      try {
        const j = await z.createContact(value, key2);
        st.added.set(key, { id: j.record || (j.change && j.change.record), by: (window.CC_USER && window.CC_USER.name) || 'you' });
        const done = el('div', 'cc-nz-done');
        const a = el('a', null, 'Open the new contact in Zoho'); a.href = ZOHO + 'Contacts/' + str(j.record || (j.change && j.change.record)); a.target = '_blank'; a.rel = 'noopener noreferrer';
        done.append(el('p', null, `${value.first} ${value.last} is now a contact in Zoho${j.account && j.account.created ? ', with ' + j.account.name + ' as a new company' : ''}. The bot files their LinkedIn messages as notes on its next run, and they leave this list on the next feed update.`), a);
        form.replaceWith(done);
        render();
      } catch (err) {
        if (err && err.code !== 'net') key2 = z.newKey();
        msg.textContent = (err && err.message) || 'The contact could not be created.';
        if (err && err.record) { const a = el('a', null, 'Open that record in Zoho'); a.href = ZOHO + 'Contacts/' + err.record; a.target = '_blank'; a.rel = 'noopener noreferrer'; msg.append(' ', a); }
        msg.hidden = false;
        go.disabled = false; go.textContent = 'Create in Zoho';
      }
    });
    const top = el('header', 'cc-nz-dhead'); top.append(h);
    pane.replaceChildren(top, form);
    showDlg();
    first.focus();
  };

  /* ---------- the list ---------- */
  const zName = (id) => { const rows = dataOf('qa_contact_rows') || []; const z = rows.find((x) => str(x.id) === str(id)); return z ? z.name + (z.account ? ' (' + z.account + ')' : '') : 'Zoho record ' + id; };
  const actionCell = (r) => {
    const td = el('td', 'cc-nz-act');
    const done = st.added.get(r.key);
    if (done) { const a = el('a', null, 'Added to Zoho'); a.href = ZOHO + 'Contacts/' + str(done.id); a.target = '_blank'; a.rel = 'noopener noreferrer'; td.append(a); return td; }
    if (r.reason === 'ambiguous_same_name' || r.reason === 'name_differs') {
      if (r.candidates && r.candidates.length) {
        td.append(el('span', 'cc-nz-dim', 'Pick the right one: '));
        r.candidates.forEach((id, i) => { const a = el('a', null, zName(id)); a.href = ZOHO + 'Contacts/' + id; a.target = '_blank'; a.rel = 'noopener noreferrer'; if (i) td.append(document.createTextNode(', ')); td.append(a); });
      } else td.append(el('span', 'cc-nz-dim', 'No close match named'));
      if (canAdd()) td.append(document.createTextNode(' '), btn('cc-chip cc-nz-add', 'None of these: add to Zoho', () => openAdd(r.key)));
      return td;
    }
    if (r.reason === 'company_page') { td.append(el('span', 'cc-nz-dim', 'A company, not a person')); return td; }
    if (canAdd()) td.append(btn('cc-chip cc-nz-add', 'Add to Zoho', () => openAdd(r.key)));
    else td.append(el('span', 'cc-nz-dim', 'Your login cannot add to Zoho'));
    return td;
  };
  const table = (rows) => {
    const t = el('table', 'cc-table cc-nz-table');
    const thead = el('thead'); const tr = el('tr');
    ['Person', 'Company', 'Inbox', 'Last from them', 'Last from us', 'Messages', 'Why not in Zoho', ''].forEach((h) => tr.append(el('th', null, h)));
    thead.append(tr);
    const tb = el('tbody');
    rows.forEach((r) => {
      const row = el('tr');
      const who = el('td', 'cc-nz-who');
      const b = btn('cc-nz-name', r.name, () => openConversation(r.key));
      b.title = 'Open the conversation with ' + r.name;
      if (r.profile_url && /\/in\//.test(r.profile_url)) b.dataset.liUrl = r.profile_url;
      who.append(b);
      if (needsReply(r)) who.append(el('span', 'cc-nz-reply', 'Needs a reply'));
      const rel = r.relationship && r.relationship !== 'unknown' && r.relationship.toLowerCase() !== str(r.category).toLowerCase() ? r.relationship : null;
      const tags = [CAT_LABEL[r.category] || 'Unknown', rel].filter(Boolean).join(' · ');
      who.append(el('span', 'cc-nz-tag', tags));
      row.append(who, el('td', null, r.company || 'unknown'), el('td', null, inboxOf(r)), el('td', null, r.last_in ? when(r.last_in) : 'none'), el('td', null, r.last_out ? when(r.last_out) : 'none'),
        el('td', 'cc-num', num(r.n_total)), el('td', 'cc-nz-why', r.detail || REASON[r.reason]), actionCell(r));
      tb.append(row);
    });
    t.append(thead, tb);
    return t;
  };
  const chip = (label, on, fn) => { const c = btn('cc-chip', label, fn); c.setAttribute('aria-pressed', on ? 'true' : 'false'); return c; };
  const sel = (label, value, options, fn) => {
    const w = el('label', 'cc-nz-sel'); w.append(el('span', null, label));
    const s = el('select'); options.forEach(([v, t]) => s.append(new Option(t, v))); s.value = value;
    s.addEventListener('change', () => fn(s.value)); w.append(s); return w;
  };
  const byNewestIn = (a, b) => (Date.parse(b.last_in) || 0) - (Date.parse(a.last_in) || 0) || (Date.parse(b.last_out) || 0) - (Date.parse(a.last_out) || 0) || a.name.localeCompare(b.name);

  const render = () => {
    const rows = dataOf('non_zoho');
    const loading = window.dash.data('non_zoho').status === 'loading';
    if (!rows || !rows.length) {
      sub.textContent = loading ? 'Loading…' : rows ? 'The Chief of Staff bot has not sent its list of people we talk with who are not in Zoho yet. It appears here on the first feed update after the bot switches it on.' : 'This list is not part of your data.';
      toggle.hidden = true; more.replaceChildren(); return;
    }
    toggle.hidden = false;
    const people = rows.filter((r) => r.reason !== 'company_page');
    const pages = rows.filter((r) => r.reason === 'company_page');
    const owed = people.filter((r) => r.category !== 'teammate' && needsReply(r)).length;
    const asOf = rows.map((r) => r.as_of).filter(Boolean).sort().pop();
    sub.textContent = `${intF(people.length)} people Mack or Shruti talk with on LinkedIn have no Zoho record, ${intF(owed)} of them waiting on a reply from us${pages.length ? `, plus ${intF(pages.length)} company ${pages.length === 1 ? 'page' : 'pages'}` : ''}. Messages we send them count as follow-ups above, and their first reply as a new two-way conversation, unless the bot calls them personal or a teammate.${asOf ? ' From the bot, ' + whenLong(asOf) + '.' : ''}`;
    toggle.textContent = st.open ? 'Hide the list' : 'Show the list';
    toggle.setAttribute('aria-expanded', st.open ? 'true' : 'false');
    if (!st.open) { more.replaceChildren(); return; }
    /* filters */
    const passCat = (r) => (st.cat === 'nohide' ? r.category !== 'teammate' : st.cat === 'all' ? true : r.category === st.cat);
    const passInbox = (r) => st.inbox === 'all' || (st.inbox === 'both' ? (r.accounts || []).length > 1 : (r.accounts || []).includes(st.inbox));
    const base = people.filter((r) => passCat(r) && passInbox(r) && (!st.reply || needsReply(r)));
    const GROUPS = [
      ['all', 'All', () => true],
      ['none', 'No Zoho record', (r) => r.reason === 'no_zoho_record'],
      ['pick', 'Pick the right record', (r) => r.reason === 'ambiguous_same_name' || r.reason === 'name_differs'],
      ['seen', 'Bot asked to add them', (r) => r.reason === 'not_in_zoho_when_seen'],
      ['other', 'Reason unknown', (r) => r.reason === 'unknown'],
    ];
    const chips = el('div', 'cc-nz-chips');
    GROUPS.forEach(([k, label, f]) => { const n = base.filter(f).length; if (k === 'all' || n) chips.append(chip(`${label} (${intF(n)})`, st.reason === k, () => { st.reason = k; render(); })); });
    const filters = el('div', 'cc-nz-filters');
    filters.append(
      sel('Category', st.cat, [['nohide', 'All but teammates'], ['all', 'Everyone'], ...CATS.map((c) => [c, CAT_LABEL[c]])], (v) => { st.cat = v; render(); }),
      sel('Inbox', st.inbox, [['all', 'Mack and Shruti'], ['mack', 'Mack'], ['shruti', 'Shruti'], ['both', 'Both inboxes']], (v) => { st.inbox = v; render(); }),
      chip('Needs a reply only', st.reply, () => { st.reply = !st.reply; render(); }),
    );
    const f = (GROUPS.find(([k]) => k === st.reason) || GROUPS[0])[2];
    const shown = base.filter(f).sort(byNewestIn);
    const parts = [filters, chips];
    parts.push(shown.length ? el('div', 'cc-nz-wrap cc-nz-main') : el('p', 'cc-empty', 'Nobody matches these filters.'));
    if (shown.length) parts[parts.length - 1].append(table(shown));
    if (pages.length) {
      const d = el('details', 'cc-nz-pages');
      d.append(el('summary', null, `Company pages (${intF(pages.length)}): usually not a lead`));
      const w = el('div', 'cc-nz-wrap'); w.append(table(pages.sort(byNewestIn))); d.append(w);
      parts.push(d);
    }
    parts.push(el('p', 'cc-nz-note', 'From the Chief of Staff bot’s LinkedIn runs on Mack’s and Shruti’s inboxes. Pick the right record means Zoho holds a close match the bot would not choose; open it to check. Once someone is in Zoho, the bot files their messages as notes on its next run and they leave this list.'));
    more.replaceChildren(...parts);
  };

  const mount = () => {
    if (card.isConnected) return true;
    const after = document.getElementById('b2-spk');
    if (!after) return false;
    after.after(card);
    return true;
  };
  const draw = () => { if (mount()) render(); };
  window.CC_NZ = { open: openConversation, add: openAdd, render: draw };
  const start = () => {
    window.dash.onData(draw, 'today');
    window.addEventListener('cc-zc-change', () => { if (card.isConnected) render(); });
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (mount() || tries > 40) { clearInterval(t); if (card.isConnected) render(); } }, 250);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
