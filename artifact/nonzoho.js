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
  const needsReply = (r) => { if (r.reason === 'not_in_zoho_when_seen') return false; const i = Date.parse(r.last_in); const o = Date.parse(r.last_out); return Number.isFinite(i) && (!Number.isFinite(o) || i > o); };
  const inboxOf = (r) => (r.accounts && r.accounts.length ? r.accounts.map((a) => INBOX[a] || a).join(' and ') : 'unknown');
  const num = (v) => (v == null ? 'unknown' : intF(v));

  /* The LinkedIn profile: the bot's, else the one connection in Mack's or Shruti's export with exactly this name
     (Hemang, Dec 22, 2026: show the LinkedIn the bot saw; 35 of its rows carry none). */
  const nkey = (v) => str(v).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*$|,.*$/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  let connIdx = null; let connSrc = null;
  const connIndex = () => {
    const m = dataOf('mack_network'); const sh = dataOf('shruti_network');
    if (connIdx && connSrc === m + '|' + sh) return connIdx;
    const by = new Map();
    [[m, 'Mack'], [sh, 'Shruti']].forEach(([rows, who]) => (rows || []).forEach((c) => {
      if (!c || !/linkedin\.com\/in\//i.test(str(c.url))) return;
      const k = nkey(c.name || [c.first, c.last].filter(Boolean).join(' '));
      if (!k || k.split(' ').length < 2) return;
      const urls = by.get(k) || new Map(); urls.set(str(c.url).replace(/\/?$/, '/'), who); by.set(k, urls);
    }));
    connIdx = by; connSrc = m + '|' + sh; return by;
  };
  const profileOf = (r) => {
    if (r.profile_url && /\/in\//.test(r.profile_url)) return { url: r.profile_url, src: 'bot' };
    if (r.reason === 'company_page') return null;
    const hit = connIndex().get(nkey(r.name));
    if (!hit || hit.size !== 1) return null;
    const [[url, who]] = [...hit];
    return { url, src: who };
  };
  /* Dismiss (Hemang, Dec 22, 2026): a shared mark (backend/marks.js kind nz_dismiss) that leaves the person off this
     list for everyone, with who and when, and Restore under the list. Their messages still count as follow-ups. */
  const MK = () => window.CC_MARKS;
  const dismissed = (r) => { const m = MK(); return Boolean(m && m.get('nz_dismiss', r.key)); };
  const canDismiss = () => { const m = MK(); return Boolean(m && m.can('nz_dismiss')); };
  const dismiss = async (r, b) => { b.disabled = true; try { await MK().set('nz_dismiss', r.key); } catch (err) { b.disabled = false; b.textContent = 'Could not dismiss'; } };
  const st = { open: false, reason: 'all', cat: 'nohide', inbox: 'all', reply: false, added: new Map(), linked: new Map(), goneOpen: false };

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
    const p = profileOf(r);
    dl.append(el('dt', null, 'LinkedIn'));
    const dd = el('dd');
    if (p) { const a = el('a', null, p.url.replace(/^https?:\/\/(www\.)?/, '')); a.href = p.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; dd.append(a); if (p.src !== 'bot') dd.append(el('span', 'cc-nz-dim', ` (the bot sent none; this is the only connection named ${r.name} in ${p.src}’s LinkedIn export)`)); }
    else dd.append(el('span', 'cc-nz-dim', r.reason === 'company_page' ? 'A company page' : 'The bot sent no profile and no single connection has this name'));
    dl.append(dd);
    add('Company', r.company);
    add('Inbox', inboxOf(r));
    add('Category', CAT_LABEL[r.category] || 'unknown');
    add('Relationship', r.relationship);
    const sw = r.reason === 'not_in_zoho_when_seen' ? ' (when the bot saw it, not when they wrote)' : '';
    add('Last from them', r.last_in ? whenLong(r.last_in) + sw : 'none on record');
    add('Last from us', r.last_out ? whenLong(r.last_out) + sw : 'none on record');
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
    const pr = profileOf(r);
    if (pr) { const a = el('a', 'cc-chip', 'Open on LinkedIn'); a.href = pr.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; acts.append(a); }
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
    if (r) addForm(r, { after: (id) => { st.added.set(key, { id, by: (window.CC_USER && window.CC_USER.name) || 'you' }); render(); },
      done: 'The bot files their LinkedIn messages as notes on its next run, and they leave this list on the next feed update.' });
  };
  /* The dialog itself. Another list may hand over somebody of its own (free-demo.js: a sign-up): { name, company, emails,
     demo, icp, b2b, priority }, with `after` for the new record's id and `done` for what happens next. */
  const addForm = (r, how) => {
    if (!canAdd()) return;
    const z = zc();
    const opts = (z.options && z.options()) || {};
    const nm = splitName(r.name);
    const h = el('h2', null, `Add ${r.name} to Zoho`); h.id = 'cc-nz-dtitle';
    const form = el('form', 'cc-nz-form');
    const field = (label, input) => { const w = el('label', 'cc-nz-field'); w.append(el('span', null, label), input); return w; };
    const inp = (v, max) => { const i = el('input', 'cc-nz-in'); i.type = 'text'; i.value = v || ''; i.maxLength = max; return i; };
    const first = inp(nm.first, 60); const last = inp(nm.last, 80);
    const company = inp(r.company, 120);
    const li = inp((profileOf(r) || {}).url || '', 300);
    const email = inp(r.emails && r.emails[0], 254);
    const b2b = el('input'); b2b.type = 'checkbox'; b2b.checked = r.b2b !== false;
    const b2bLab = el('label', 'cc-nz-check'); b2bLab.append(b2b, document.createTextNode(` Add the B2B tag (${str(opts.b2b_tag) || 'May 2026 - 100 B2B'})`));
    const icp = el('input'); icp.type = 'checkbox'; icp.checked = Boolean(r.icp);
    const icpLab = el('label', 'cc-nz-check'); icpLab.append(icp, document.createTextNode(' Add the ICP Prospecting tag (2026ICP)'));
    const pri = el('select', 'cc-nz-in');
    pri.append(new Option('No Priority', ''), ...(Array.isArray(opts.new_priority) ? opts.new_priority : ['1', '3', '5', '9']).map((v) => new Option('Priority ' + v, v)));
    pri.value = r.priority || '5';
    const own = el('select', 'cc-nz-in');
    own.append(new Option('No CRM owner', ''), ...(Array.isArray(opts.assigned) ? opts.assigned : []).map((v) => new Option(v, v)));
    const msg = el('p', 'cc-nz-msg-err'); msg.setAttribute('role', 'alert'); msg.hidden = true;
    const go = el('button', 'cc-go cc-nz-go', 'Create in Zoho'); go.type = 'submit';
    const cancel = btn('cc-chip', 'Cancel', () => dlg.close());
    let key2 = z.newKey();
    form.append(
      el('p', 'cc-nz-dim', 'This creates a new Contact in Zoho now, under your name in the dashboard’s log, with what is below. Zoho is searched first for the same LinkedIn profile, name or email, and nothing is added if they are there. A contact made here cannot be removed from the dashboard.'),
      field('First name', first), field('Last name', last), field('Company', company), field('LinkedIn profile', li), field('Email', email),
      ...(r.demo ? [icpLab] : []), b2bLab, field('Priority', pri), field('CRM owner', own), msg,
    );
    const actsRow = el('div', 'cc-nz-acts'); actsRow.append(go, cancel); form.append(actsRow);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true; go.textContent = 'Creating…'; msg.hidden = true;
      const value = { first: first.value.trim(), last: last.value.trim(), company: company.value.trim(), linkedin: li.value.trim(), email: email.value.trim(), b2b: b2b.checked, priority: pri.value, owner: own.value, inbox: r.accounts || [], ...(r.demo ? { demo: r.demo, icp: icp.checked } : {}) };
      try {
        const j = await z.createContact(value, key2);
        const done = el('div', 'cc-nz-done');
        const a = el('a', null, 'Open the new contact in Zoho'); a.href = ZOHO + 'Contacts/' + str(j.record || (j.change && j.change.record)); a.target = '_blank'; a.rel = 'noopener noreferrer';
        done.append(el('p', null, `${value.first} ${value.last} is now a contact in Zoho${j.account && j.account.created ? ', with ' + j.account.name + ' as a new company' : ''}. ${how.done}`), a);
        form.replaceWith(done);
        how.after(str(j.record || (j.change && j.change.record)));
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

  /* ---------- Link to an existing contact (Hemang, Dec 22, 2026) ----------
     Pick the Zoho contact this person already is; the backend writes their LinkedIn profile so the bot matches them
     on its next run, and their email and phone only into fields that are empty. Nothing is overwritten. */
  /* The person's name without what LinkedIn lets people add to it: emoji, a nickname in quotes or brackets, a middle
     initial, letters after the name, a tagline. It is what Zoho should hold and the only name a correction proposes. */
  const DEGREE = /^(phd|md|mba|emba|jr|sr|ii|iii|iv|esq|cpa|pmp|rn|dds|jd)$/i;
  const HONOR = /^(dr|mr|mrs|ms|prof)$/i;
  const realName = (v) => {
    const raw = str(v).replace(/["“”][^"“”]*["“”]|\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/(^|\s)['‘][^'’]+['’](?=\s|$)/g, ' ').split(/[,|]|\s[-–—]\s/)[0];
    const words = raw.replace(/[^\p{L}\p{M}'’.\- ]/gu, ' ').split(/\s+/).filter((w) => /\p{L}/u.test(w));
    const mixed = /\p{Ll}/u.test(raw);
    const bare = (w) => w.replace(/\./g, '');
    while (words.length > 2 && (DEGREE.test(bare(words[words.length - 1])) || (mixed && /^\p{Lu}{2,}$/u.test(bare(words[words.length - 1]))))) words.pop();
    while (words.length > 2 && HONOR.test(bare(words[0]))) words.shift();
    return words.filter((w, i) => i === 0 || i === words.length - 1 || !/^\p{Lu}$/u.test(bare(w))).join(' ');
  };
  /* Why the bot did not match them by name. 'zoho': the contact's name is not the person's (a booking wrote "- Mentoring
     Session" into the last name, say), so it is the one to correct. 'linkedin': Zoho has the name right and LinkedIn adds
     to it or cuts it to an initial, so there is nothing to correct (Dec 23, 2026). */
  const nameGap = (c, r) => {
    const z = nkey(c.name); const full = nkey(r.name);
    if (!z || !full || z === full) return '';
    const want = nkey(realName(r.name));
    return z === want || !/ [a-z ]*[a-z]{2}$/.test(want) ? 'linkedin' : 'zoho';
  };
  /* Someone the bot listed whose LinkedIn profile Zoho already holds: they are in Zoho, under a name the bot could not
     match (Hemang hit it on Dec 22, 2026: a booking had written the meeting's title into the last name). */
  const zohoByProfile = (r) => {
    const p = profileOf(r); if (!p) return null;
    const m = p.url.match(/\/in\/([^/?#]+)/i); if (!m) return null;
    let sl = m[1]; try { sl = decodeURIComponent(sl); } catch (err) { /* as is */ }
    sl = sl.toLowerCase();
    return (dataOf('qa_contact_rows') || []).find((c) => str(c.li_slug).toLowerCase() === sl) || null;
  };
  const canLink = () => { const z = zc(); return Boolean(z && typeof z.can === 'function' && z.can() && typeof z.linkContact === 'function'); };
  const openLink = (key) => {
    const r = rowOf(key);
    if (!r || !canLink()) return;
    const z = zc();
    const contacts = dataOf('qa_contact_rows') || [];
    const p = profileOf(r);
    const email = (r.emails && r.emails[0]) || '';
    const phone = (r.phones && r.phones[0]) || '';
    const h = el('h2', null, `Link ${r.name} to a contact in Zoho`); h.id = 'cc-nz-dtitle';
    const box = el('div', 'cc-nz-form');
    const q = el('input', 'cc-nz-in'); q.type = 'search'; q.placeholder = 'Search Zoho contacts by name, company or email'; q.setAttribute('aria-label', 'Search Zoho contacts');
    const list = el('ul', 'cc-nz-picks'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Zoho contacts');
    const plan = el('div', 'cc-nz-plan');
    const msg = el('p', 'cc-nz-msg-err'); msg.setAttribute('role', 'alert'); msg.hidden = true;
    const go = el('button', 'cc-go cc-nz-go', 'Link in Zoho'); go.type = 'button'; go.disabled = true;
    const cancel = btn('cc-chip', 'Cancel', () => dlg.close());
    let picked = null; let key2 = z.newKey();
    const cand = new Set((r.candidates || []).map(str));
    const fold = (v) => nkey(v);
    const score = (c, t) => {
      if (cand.has(str(c.id))) return 0;
      if (!t) return -1;
      const n = fold(c.name);
      if (n === t) return 1; if (n.startsWith(t)) return 2; if (n.split(' ').some((w) => w.startsWith(t))) return 3;
      if (fold(c.account).includes(t)) return 4; if (str(c.email).toLowerCase().includes(t) || str(c.email2).toLowerCase().includes(t)) return 5;
      return -1;
    };
    const planOf = (c) => {
      const lines = [];
      if (p) {
        if (!c.linkedin) lines.push(['LinkedIn', p.url.replace(/^https?:\/\/(www\.)?/, ''), 'written (the field is empty)']);
        else if (str(c.li_slug).toLowerCase() === (p.url.match(/\/in\/([^/?#]+)/i) || [])[1]?.toLowerCase()) lines.push(['LinkedIn', 'already this profile', 'nothing to write']);
        else lines.push(['LinkedIn', p.url.replace(/^https?:\/\/(www\.)?/, ''), 'Zoho held a different profile when the page was built; it is checked again when you link, and nothing is overwritten']);
      } else lines.push(['LinkedIn', 'none to write', 'the bot sent no profile, so it can only match them by name']);
      if (email) lines.push(['Email', email, [c.email, c.email2].some((e) => str(e).toLowerCase() === email.toLowerCase()) ? 'already on the contact' : 'written into the first empty email field, if there is one']);
      if (phone) lines.push(['Phone', phone, c.raw_phone ? 'written to Mobile if it is empty' : 'written to Phone']);
      return lines;
    };
    const choose = (c) => {
      picked = c;
      [...list.children].forEach((li) => li.setAttribute('aria-selected', String(li.dataset.id === str(c.id))));
      const t = el('table', 'cc-table cc-nz-plantbl');
      planOf(c).forEach(([k, v, w]) => { const tr = el('tr'); tr.append(el('th', null, k), el('td', null, v), el('td', 'cc-nz-dim', w)); t.append(tr); });
      const a = el('a', null, 'Open ' + c.name + ' in Zoho'); a.href = ZOHO + 'Contacts/' + c.id; a.target = '_blank'; a.rel = 'noopener noreferrer';
      plan.replaceChildren(el('p', null, `Writes onto ${c.name}${c.account ? ' (' + c.account + ')' : ''}:`), t, a);
      const todo = planOf(c).filter(([, , w]) => !/^(nothing to write|already on the contact)/.test(w));
      go.disabled = !todo.length;
      if (!todo.length) plan.append(el('p', 'cc-nz-dim', `${c.name} already holds everything there is to write, so there is nothing to link.${nameGap(c, r) === 'zoho' ? ` The bot did not match them because Zoho's name reads “${c.name}”: correct the name in Zoho to “${realName(r.name)}” and the bot matches them on its next run.` : ''}`));
    };
    const draw = () => {
      const t = fold(q.value);
      const hits = contacts.map((c) => [score(c, t), c]).filter(([n]) => n >= 0).sort((a, b) => a[0] - b[0] || str(a[1].name).localeCompare(str(b[1].name))).slice(0, 8);
      list.replaceChildren(...hits.map(([n, c]) => {
        const li = el('li', 'cc-nz-pick'); li.dataset.id = str(c.id); li.setAttribute('role', 'option'); li.tabIndex = 0;
        li.append(el('b', null, c.name), el('span', 'cc-nz-dim', [c.title, c.account].filter(Boolean).join(', ') + (n === 0 ? ' · the bot’s close match' : '')));
        li.addEventListener('click', () => choose(c));
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(c); } });
        return li;
      }));
      if (!hits.length) list.append(el('li', 'cc-nz-dim', t ? 'No Zoho contact matches that.' : 'Type a name to search.'));
    };
    q.value = (r.candidates && r.candidates.length) ? '' : r.name.replace(/\s*\(.*$/, '');
    q.addEventListener('input', draw);
    go.addEventListener('click', async () => {
      if (!picked || go.disabled) return;
      go.disabled = true; go.textContent = 'Linking…'; msg.hidden = true;
      try {
        const j = await z.linkContact(str(picked.id), { linkedin: p ? p.url : '', email, phone }, key2);
        st.linked.set(key, { id: str(picked.id), name: picked.name });
        const done = el('div', 'cc-nz-done');
        const a = el('a', null, 'Open ' + picked.name + ' in Zoho'); a.href = ZOHO + 'Contacts/' + picked.id; a.target = '_blank'; a.rel = 'noopener noreferrer';
        const wrote = (j.wrote || []).map((f) => ({ LinkedIn: 'LinkedIn profile', Email: 'email', Additional_Email_1: 'Additional Email 1', Additional_Email_2: 'Additional Email 2', Phone: 'phone', Mobile: 'mobile' }[f] || f));
        done.append(el('p', null, `Linked to ${picked.name}: wrote the ${wrote.join(', ')}.${(j.skipped || []).length ? ' Left out: ' + j.skipped.join(', ') + '.' : ''} The bot matches them on its next run, and they leave this list on the next feed update. Undo is in the toast and in the contact's Change in Zoho panel.`), a);
        box.replaceWith(done);
        render();
      } catch (err) {
        if (err && err.code !== 'net') key2 = z.newKey();
        msg.textContent = (err && err.message) || 'The link could not be made.';
        if (err && err.record) { const a = el('a', null, 'Open that record in Zoho'); a.href = ZOHO + 'Contacts/' + err.record; a.target = '_blank'; a.rel = 'noopener noreferrer'; msg.append(' ', a); }
        msg.hidden = false; go.disabled = false; go.textContent = 'Link in Zoho';
      }
    });
    const acts = el('div', 'cc-nz-acts'); acts.append(go, cancel);
    box.append(el('p', 'cc-nz-dim', 'Pick the contact they already are. Their LinkedIn profile goes onto that contact so the bot matches them, and their email and phone only into empty fields. Nothing in Zoho is overwritten.'), q, list, plan, msg, acts);
    const top = el('header', 'cc-nz-dhead'); top.append(h);
    pane.replaceChildren(top, box);
    showDlg();
    draw();
    const first = (r.candidates || []).map((id) => contacts.find((c) => str(c.id) === str(id))).find(Boolean);
    if (first) choose(first);
    q.focus();
  };

  /* ---------- the list ---------- */
  const zName = (id) => { const rows = dataOf('qa_contact_rows') || []; const z = rows.find((x) => str(x.id) === str(id)); return z ? z.name + (z.account ? ' (' + z.account + ')' : '') : 'Zoho record ' + id; };
  const actionCell = (r) => { const td = actionCell0(r); if (canDismiss() && !st.added.get(r.key) && !st.linked.get(r.key)) { const b = btn('cc-chip cc-nz-dismiss', 'Dismiss', () => dismiss(r, b)); b.title = 'Leave this person off the list for everyone. It can be undone under the list.'; td.append(document.createTextNode(' '), b); } return td; };
  const actionCell0 = (r) => {
    const td = el('td', 'cc-nz-act');
    const done = st.added.get(r.key);
    const lk = st.linked.get(r.key);
    const inZ = !lk && !done ? zohoByProfile(r) : null;
    if (inZ) {
      const a = el('a', null, 'In Zoho as ' + inZ.name); a.href = ZOHO + 'Contacts/' + inZ.id; a.target = '_blank'; a.rel = 'noopener noreferrer';
      td.append(a, el('span', 'cc-nz-dim', nameGap(inZ, r) === 'zoho' ? ` (the same LinkedIn profile, but Zoho's name reads differently: correct it in Zoho to “${realName(r.name)}” so the bot matches them)` : ' (the same LinkedIn profile)'));
      return td;
    }
    if (lk) { const a = el('a', null, 'Linked to ' + lk.name); a.href = ZOHO + 'Contacts/' + lk.id; a.target = '_blank'; a.rel = 'noopener noreferrer'; td.append(a); return td; }
    if (done) { const a = el('a', null, 'Added to Zoho'); a.href = ZOHO + 'Contacts/' + str(done.id); a.target = '_blank'; a.rel = 'noopener noreferrer'; td.append(a); return td; }
    if (r.reason === 'ambiguous_same_name' || r.reason === 'name_differs') {
      if (r.candidates && r.candidates.length) {
        td.append(el('span', 'cc-nz-dim', 'Pick the right one: '));
        r.candidates.forEach((id, i) => { const a = el('a', null, zName(id)); a.href = ZOHO + 'Contacts/' + id; a.target = '_blank'; a.rel = 'noopener noreferrer'; if (i) td.append(document.createTextNode(', ')); td.append(a); });
      } else td.append(el('span', 'cc-nz-dim', 'No close match named'));
      if (canLink()) td.append(document.createTextNode(' '), btn('cc-chip cc-nz-add', 'Link to one of them', () => openLink(r.key)));
      if (canAdd()) td.append(document.createTextNode(' '), btn('cc-chip cc-nz-add', 'None of these: add to Zoho', () => openAdd(r.key)));
      return td;
    }
    if (r.reason === 'company_page') { td.append(el('span', 'cc-nz-dim', 'A company, not a person')); return td; }
    if (canAdd()) td.append(btn('cc-chip cc-nz-add', 'Add to Zoho', () => openAdd(r.key)));
    if (canLink()) td.append(document.createTextNode(' '), btn('cc-chip cc-nz-add', 'Link to existing contact', () => openLink(r.key)));
    if (!canAdd() && !canLink()) td.append(el('span', 'cc-nz-dim', 'Your login cannot change Zoho'));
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
      { const p = profileOf(r); if (p) b.dataset.liUrl = p.url; }
      who.append(b);
      if (needsReply(r)) who.append(el('span', 'cc-nz-reply', 'Needs a reply'));
      const rel = r.relationship && r.relationship !== 'unknown' && r.relationship.toLowerCase() !== str(r.category).toLowerCase() ? r.relationship : null;
      const tags = [CAT_LABEL[r.category] || 'Unknown', rel].filter(Boolean).join(' · ');
      who.append(el('span', 'cc-nz-tag', tags));
      row.append(who, el('td', null, r.company || 'unknown'), el('td', null, inboxOf(r)), el('td', null, r.last_in ? (r.reason === 'not_in_zoho_when_seen' ? 'Bot saw ' : '') + when(r.last_in) : 'none'), el('td', null, r.last_out ? (r.reason === 'not_in_zoho_when_seen' ? 'Bot saw ' : '') + when(r.last_out) : 'none'),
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
    const gone = rows.filter(dismissed);
    /* Linked by the page itself: the LinkedIn profile is already on a Zoho contact (Hemang, Dec 22, 2026: "if the same
       LinkedIn is present, why is it shown to me?"). They leave the list and the counts, and sit in a fold. */
    const known = rows.filter((r) => !dismissed(r) && r.reason !== 'company_page' && zohoByProfile(r));
    const people = rows.filter((r) => r.reason !== 'company_page' && !dismissed(r) && !zohoByProfile(r));
    const pages = rows.filter((r) => r.reason === 'company_page' && !dismissed(r));
    const owed = people.filter((r) => r.category !== 'teammate' && needsReply(r)).length;
    const asOf = rows.map((r) => r.as_of).filter(Boolean).sort().pop();
    sub.textContent = `${intF(people.length)} people Mack or Shruti talk with on LinkedIn have no Zoho record, ${intF(owed)} of them waiting on a reply from us${pages.length ? `, plus ${intF(pages.length)} company ${pages.length === 1 ? 'page' : 'pages'}` : ''}. Messages we send them count as follow-ups above, and their first reply as a new two-way conversation, unless the bot calls them personal or a teammate or recorded only when it saw them.${asOf ? ' From the bot, ' + whenLong(asOf) + '.' : ''}`;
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
    if (known.length) {
      const d = el('details', 'cc-nz-pages');
      d.append(el('summary', null, `Already in Zoho by LinkedIn profile (${intF(known.length)})`));
      const ul = el('ul', 'cc-mk-list');
      known.forEach((r) => { const c = zohoByProfile(r); const li = el('li'); const a = el('a', null, c.name); a.href = ZOHO + 'Contacts/' + c.id; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(el('b', null, r.name), document.createTextNode(' is '), a, el('span', 'cc-nz-dim', { zoho: ` in Zoho. The bot looks people up by name, and Zoho has it differently: correct the name there to “${realName(r.name)}” and they stop coming back.`, linkedin: ' in Zoho, and Zoho has the name right: nothing to correct. LinkedIn shows it differently, so the bot misses them by name.' }[nameGap(c, r)] || ' in Zoho.')); ul.append(li); });
      d.append(el('p', 'cc-nz-dim', 'Their LinkedIn profile, from Mack’s or Shruti’s export, is already on a Zoho contact, so they are left off the list above and its counts.'), ul);
      parts.push(d);
    }
    if (gone.length) {
      const d = el('details', 'cc-nz-pages');
      d.open = st.goneOpen; d.addEventListener('toggle', () => { st.goneOpen = d.open; });
      d.append(el('summary', null, `Dismissed (${intF(gone.length)})`));
      const ul = el('ul', 'cc-mk-list');
      gone.sort((a, b) => str(a.name).localeCompare(str(b.name))).forEach((r) => {
        const m = MK().get('nz_dismiss', r.key);
        const li = el('li');
        li.append(el('b', null, r.name), el('span', 'cc-nz-dim', ` dismissed by ${str(m.by)}${m.at ? ', ' + when(m.at) : ''}`));
        if (canDismiss()) { const b = btn('cc-chip', 'Restore', async () => { b.disabled = true; try { await MK().clear('nz_dismiss', r.key); } catch (err) { b.disabled = false; } }); li.append(' ', b); }
        ul.append(li);
      });
      d.append(el('p', 'cc-nz-dim', 'Left off this list for everyone. Messages we send them still count as follow-ups.'), ul);
      parts.push(d);
    }
    parts.push(el('p', 'cc-nz-note', 'Bot asked to add them: the dates on these rows are when the bot saw them, not when anyone wrote, so they are never flagged as needing a reply and never counted. From the Chief of Staff bot’s LinkedIn runs on Mack’s and Shruti’s inboxes. Pick the right record means Zoho holds a close match the bot would not choose; open it to check. Once someone is in Zoho, the bot files their messages as notes on its next run and they leave this list.'));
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
  /* The people on this list as the one list of who to contact reads them (b2b-work.js): teammates, personal chats, company
     pages, anyone dismissed and anyone whose profile Zoho already holds are left out. */
  const listed = () => (dataOf('non_zoho') || []).filter((r) => r.reason !== 'company_page' && r.category !== 'teammate' && r.category !== 'personal' && !dismissed(r) && !zohoByProfile(r)).map((r) => {
    const reply = needsReply(r); const seen = r.reason === 'not_in_zoho_when_seen';
    return { key: r.key, name: r.name, company: r.company || '', owner: r.accounts && r.accounts.length ? INBOX[r.accounts[0]] || '' : '', reply, at: seen ? null : r.last_in, out: seen ? null : r.last_out,
      why: reply ? `They wrote ${when(r.last_in)} on LinkedIn, and nothing from us has gone back.` : seen ? 'The bot asked to add them.' : r.last_out ? `We wrote ${when(r.last_out)} on LinkedIn.` : 'They talk with us on LinkedIn.' };
  });
  window.CC_NZ = { open: openConversation, add: openAdd, addPerson: addForm, canAdd, render: draw, people: listed };
  const start = () => {
    window.dash.onData(draw, 'today');
    window.addEventListener('cc-zc-change', () => { if (card.isConnected) render(); });
    document.addEventListener('cc-marks', () => { if (card.isConnected) render(); });
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (mount() || tries > 40) { clearInterval(t); if (card.isConnected) render(); } }, 250);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
