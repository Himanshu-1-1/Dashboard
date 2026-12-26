/* Chief of Staff tab (Hemang, Nov 3, 2026): everything the Chief of Staff bot has read from work conversations, view-only.
   Telegram and WhatsApp groups and chats, team email, Fireflies call transcripts, Zoho activity, text the bot read from
   images, call summaries, commitments, partner notes, calendar meetings and the bot's notes on each person. Personal and
   family conversations are left out when the feed is built (scripts/cos_feed.mjs on Hemang's laptop, hourly). The full
   feed is large, so it is fetched only when this tab opens (window.CC_LAZY('cos_feed'), decrypted with the passcode key);
   the small cos_digest dataset feeds the concise lines on B2B Today. Nothing here writes anywhere: approvals stay in the
   Telegram bot. Uses the page's dash. */
(() => {
  const root = document.getElementById('cos-root');
  if (!root) return;
  const section = root.closest('.cc-page') || root;
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const PAGE = 40;
  const SRC = {
    telegram: 'Telegram', whatsapp: 'WhatsApp', m365_mail: 'Email', fireflies: 'Call', zoho_activity: 'Zoho', recording: 'Recording',
  };
  const SRC_ORDER = ['telegram', 'whatsapp', 'm365_mail', 'fireflies', 'zoho_activity', 'recording'];
  const REL = {
    self: 'You', internal: 'Our team', client: 'Client', prospect: 'Prospect', partner: 'Partner', referral_partner: 'Referral partner',
    advisor: 'Advisor', vendor: 'Vendor', third_party_vendor: 'Outside vendor', unknown: 'Not labeled',
  };
  const REL_GROUPS = [
    ['all', 'Everyone', null],
    ['client', 'Clients', ['client']],
    ['prospect', 'Prospects', ['prospect']],
    ['partner', 'Partners and advisors', ['partner', 'referral_partner', 'advisor']],
    ['team', 'Our team', ['internal', 'self']],
    ['vendor', 'Vendors', ['vendor', 'third_party_vendor']],
    ['unknown', 'Not labeled', ['unknown']],
  ];
  const VIEWS = [
    ['actions', 'Action items'],
    ['people', 'People'],
    ['chats', 'Groups and chats'],
    ['latest', 'Latest'],
    ['commitments', 'Commitments'],
    ['notes', 'Partner notes'],
  ];
  const STATUS = { open: 'Open', done: 'Done', dropped: 'Dropped' };

  /* ---------- helpers ---------- */
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many || one + 's'}`;
  const yearNow = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
  const atF = (iso) => {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    const y = d.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
    return d.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', ...(y === yearNow ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit' }) + ' CT';
  };
  const dayF = (iso) => {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    const y = d.toLocaleString('en-US', { timeZone: 'America/Chicago', year: 'numeric' });
    return d.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', ...(y === yearNow ? {} : { year: 'numeric' }) });
  };
  /* A Central-time day from the note engine is a calendar date, not a moment: `new Date('2026-11-18')` is UTC
     midnight, which renders as Nov 17 in Chicago, so it is read at midday instead. */
  const dayOnlyF = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))
    ? new Date(String(d) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(String(d).slice(0, 4) === yearNow ? {} : { year: 'numeric' }) })
    : dayF(d));
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  /* A due date stored as midnight UTC is a calendar date, not a moment: show it as written. */
  const dueF = (iso) => (/T00:00:00(?:\.0+)?Z$/.test(String(iso || '')) ? new Date(String(iso).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(String(iso).slice(0, 4) === yearNow ? {} : { year: 'numeric' }) }) : dayF(iso));
  const words = (s, n) => { const w = String(s || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean); return w.length > n ? w.slice(0, n).join(' ') + '…' : w.join(' '); };
  const zohoLink = (module, id, text) => { const a = el('a', 'cc-cos-zoho', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? u : null);
  const btn = (cls, text, onClick, label) => { const b = el('button', cls, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', onClick); return b; };
  const wrap = (node) => { const w = el('div', 'cc-cos-wrap'); w.append(node); return w; };
  const table = (heads, rowsOut) => {
    const t = el('table', 'cc-tbl cc-cos-tbl');
    const th = el('thead'); const hr = el('tr');
    heads.forEach((h) => { const c = el('th', /^(Conversations|Messages|Open|People)$/.test(h) ? 'cc-num' : null, h); c.scope = 'col'; hr.append(c); });
    th.append(hr);
    const tb = el('tbody');
    rowsOut.forEach((row) => {
      const cells = Array.isArray(row) ? row : row.cells;
      const tr = el('tr', Array.isArray(row) ? null : row.cls || null);
      cells.forEach((v) => {
        const td = el('td');
        if (v && typeof v === 'object' && v.cls) { td.className = v.cls; v = v.v; }
        if (v instanceof Node) td.append(v); else td.textContent = v == null || v === '' ? '—' : v;
        tr.append(td);
      });
      tb.append(tr);
    });
    t.append(th, tb);
    return wrap(t);
  };
  const chips = (list, current, onPick, label) => {
    const box = el('div', 'cc-cos-chips');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', label);
    list.forEach(([k, text]) => {
      const b = btn('cc-chip', text, () => onPick(k));
      b.setAttribute('aria-pressed', String(k === current));
      box.append(b);
    });
    return box;
  };
  const searchBox = (value, placeholder, onInput) => {
    const i = el('input', 'cc-search');
    i.type = 'search'; i.placeholder = placeholder; i.value = value; i.setAttribute('aria-label', placeholder);
    let t;
    i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => onInput(i.value), 250); });
    return i;
  };
  const moreBtn = (shown, total, onMore, step = PAGE) => {
    if (shown >= total) return null;
    const left = total - shown;
    return btn('cc-go cc-cos-more', left > step ? `Show ${intF(step)} more (${intF(left)} left)` : `Show the last ${intF(left)}`, onMore);
  };
  /* The bot's memory notes are markdown files: drop the front matter, keep the text. */
  const memoryText = (s) => String(s || '').replace(/^---[\s\S]*?\n---\s*/, '').trim();

  /* ---------- data ---------- */
  let F = null;
  let loadState = 'idle';
  let loadMsg = '';
  const P = new Map();
  const byPerson = new Map();
  const chatsBy = new Map();
  const commitBy = new Map();
  const notesBy = new Map();
  const meetBy = new Map();
  let hay = null;
  const nameOf = (pid) => (P.get(pid) || {}).name || 'Someone';
  const senderOf = (it) => it.from || ((it.p || []).find(([, r]) => r === 'from' || r === 'sender') || [])[0] || null;
  const gistOf = (it) => {
    const t = it.sum || it.text || ((it.img || [])[0] || {}).text || '';
    return words(String(t).replace(/^(?:\[[A-Z0-9_-]+:[^\]]*\]\s*)+/, '').replace(/^[A-Z][A-Z /&-]{8,}(?:\([^)]*\)|:)\s*/, '').replace(/<?https?:\/\/[^\s>]+>?/g, '').replace(/\[cid:[^\]]*\]/g, ''), 20);
  };
  const index = () => {
    P.clear(); byPerson.clear(); chatsBy.clear(); commitBy.clear(); notesBy.clear(); meetBy.clear(); hay = null;
    F.people.forEach((p) => P.set(p.id, p));
    F.items.forEach((it, i) => {
      const seen = new Set();
      (it.p || []).forEach(([pid]) => { if (seen.has(pid)) return; seen.add(pid); if (!byPerson.has(pid)) byPerson.set(pid, []); byPerson.get(pid).push(i); });
      if (it.ck) {
        let c = chatsBy.get(it.ck);
        if (!c) { c = { ck: it.ck, name: it.chat || 'Chat', src: it.src, idx: [], people: new Set(), last: it.at }; chatsBy.set(it.ck, c); }
        c.idx.push(i);
        (it.p || []).forEach(([pid]) => c.people.add(pid));
        if (String(it.at) > String(c.last)) c.last = it.at;
      }
    });
    (F.commitments || []).forEach((c) => [c.owner, c.who].forEach((pid) => { if (pid) { if (!commitBy.has(pid)) commitBy.set(pid, []); commitBy.get(pid).push(c); } }));
    (F.partner_notes || []).forEach((n) => { if (n.pid) { if (!notesBy.has(n.pid)) notesBy.set(n.pid, []); notesBy.get(n.pid).push(n); } });
    (F.meetings || []).forEach((m) => (m.p || []).forEach((pid) => { if (!meetBy.has(pid)) meetBy.set(pid, []); meetBy.get(pid).push(m); }));
  };
  const haystack = () => {
    if (!hay) {
      hay = F.items.map((it) => [it.title, it.chat, it.org, it.text, it.sum, ...(it.img || []).map((x) => x.text), ...(it.p || []).map(([pid]) => nameOf(pid))]
        .filter(Boolean).join('\n').toLowerCase());
    }
    return hay;
  };
  const matches = (idxs, q) => {
    const t = String(q || '').trim().toLowerCase();
    if (!t) return idxs;
    const h = haystack();
    const parts = t.split(/\s+/);
    return idxs.filter((i) => parts.every((w) => h[i].includes(w)));
  };

  /* ---------- state ---------- */
  const st = {
    view: 'actions', person: null, chat: null,
    actions: { prio: 'act', q: '', shown: PAGE * 2 },
    people: { q: '', rel: 'all', shown: PAGE },
    chats: { q: '', src: 'all', shown: PAGE },
    latest: { q: '', src: 'all', shown: PAGE },
    commitments: { status: 'open', q: '', shown: PAGE * 2 },
    notes: { q: '', shown: PAGE * 2 },
    detail: { q: '', src: 'all', shown: PAGE },
  };
  let restoreScroll = null;

  /* ---------- skeleton ---------- */
  const head = el('div', 'cc-card cc-cos-head');
  const h2 = el('h2', null, 'Chief of Staff');
  const lede = el('p', 'cc-cos-lede', 'Everything the Chief of Staff bot has read from work conversations: Telegram and WhatsApp groups and chats, team email, call transcripts, Zoho activity and text it read from images, with its notes on each person, the commitments it found and its partner notes. Personal and family conversations are left out. View only: approvals stay in the Telegram bot.');
  const asof = el('p', 'cc-cos-asof');
  const stats = el('div', 'cc-cos-stats');
  head.append(h2, lede, stats, asof);
  const views = el('div', 'cc-cos-views');
  views.setAttribute('role', 'tablist');
  views.setAttribute('aria-label', 'Chief of Staff views');
  const body = el('div', 'cc-card cc-cos-body');
  body.setAttribute('aria-live', 'polite');
  root.replaceChildren(head, views, body);

  const drawViews = () => {
    views.replaceChildren(...VIEWS.map(([k, label]) => {
      const b = btn('cc-cos-viewtab', label, () => { st.view = k; st.person = null; st.chat = null; draw(); });
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(st.view === k && !st.person && !st.chat));
      return b;
    }));
    /* The action items read `contact_notes` from the locked bundle, so the tabs are usable before the 10 MB feed
       arrives; without the feed every other tab says so when it is opened. */
    views.hidden = !F && !noteRows().length;
  };

  /* ---------- one conversation item ---------- */
  const itemNode = (it, opts = {}) => {
    const a = el('article', 'cc-cos-item');
    a.dataset.src = it.src;
    const h = el('header', 'cc-cos-ihead');
    h.append(el('span', 'cc-cos-src cc-cos-src-' + it.src, SRC[it.src] || it.src));
    const t = el('time', 'cc-cos-when', atF(it.at)); t.dateTime = it.at || ''; h.append(t);
    const from = senderOf(it);
    if (from) h.append(personBtn(from, 'cc-cos-from'));
    const others = (it.p || []).filter(([pid, r]) => pid !== from && r !== 'from' && r !== 'sender').map(([pid]) => pid);
    if (others.length && it.src !== 'telegram' && it.src !== 'whatsapp') {
      const to = el('span', 'cc-cos-to');
      to.append(document.createTextNode(it.src === 'fireflies' ? 'with ' : 'to '));
      others.slice(0, 4).forEach((pid, i) => { if (i) to.append(document.createTextNode(', ')); to.append(personBtn(pid)); });
      if (others.length > 4) to.append(document.createTextNode(` and ${intF(others.length - 4)} more`));
      h.append(to);
    }
    if (it.chat && !opts.inChat) h.append(chatBtn(it.ck, it.chat));
    a.append(h);
    if (it.title) a.append(el('p', 'cc-cos-title', it.title));
    const blocks = el('div', 'cc-cos-blocks');
    if (it.sum) {
      const s = el('div', 'cc-cos-sum');
      s.append(el('span', 'cc-cos-lab', it.src === 'fireflies' ? 'Call summary' : 'Summary'), el('p', null, it.sum));
      if (Array.isArray(it.dec) && it.dec.length) {
        const ul = el('ul', 'cc-cos-dec');
        it.dec.forEach((d) => ul.append(el('li', null, typeof d === 'string' ? d : (d && (d.text || d.decision)) || JSON.stringify(d))));
        s.append(el('span', 'cc-cos-lab', 'Decisions'), ul);
      }
      blocks.append(s);
    }
    if (it.text) blocks.append(el('div', 'cc-cos-text', it.text));
    (it.img || []).forEach((x) => {
      const d = el('div', 'cc-cos-img');
      d.append(el('span', 'cc-cos-lab', /pdf/i.test(x.mime) ? 'Text read from a PDF' : /image/i.test(x.mime) ? 'Text read from an image' : 'Text read from a file'), el('div', 'cc-cos-text', x.text));
      blocks.append(d);
    });
    if (!it.text && !it.sum && !(it.img || []).length) blocks.append(el('p', 'cc-cos-empty', it.kind ? `No text (${String(it.kind).replace(/_/g, ' ')})` : 'No text'));
    a.append(blocks);
    const len = (it.text || '').length + (it.sum || '').length + (it.img || []).reduce((n, x) => n + x.text.length, 0);
    const foot = el('footer', 'cc-cos-ifoot');
    if (len > 700 || /(\n.*){9,}/.test(it.text || '')) {
      blocks.classList.add('cc-cos-clamp');
      const tog = btn('cc-cos-link', 'Show all', () => {
        const open = blocks.classList.toggle('cc-cos-clamp');
        tog.textContent = open ? 'Show all' : 'Show less';
        tog.setAttribute('aria-expanded', String(!open));
      });
      tog.setAttribute('aria-expanded', 'false');
      foot.append(tog);
    }
    const url = safeUrl(it.link);
    if (url) {
      const l = el('a', 'cc-cos-link', it.src === 'm365_mail' ? 'Open in Outlook' : it.src === 'fireflies' ? 'Open in Fireflies' : 'Open the source');
      l.href = url; l.target = '_blank'; l.rel = 'noopener';
      foot.append(l);
    }
    if (foot.childNodes.length) a.append(foot);
    return a;
  };
  const personBtn = (pid, cls) => {
    const p = P.get(pid);
    if (!p) return el('span', cls || null, 'Someone');
    if (p.rel === 'self') return el('span', 'cc-cos-self ' + (cls || ''), p.name);
    const b = btn('cc-cos-name ' + (cls || ''), p.name, () => openPerson(pid), `Open ${p.name}`);
    return b;
  };
  const chatBtn = (ck, name) => btn('cc-cos-chat', name, () => openChat(ck), `Open the chat ${name}`);
  const itemList = (idxs, shownKey, onMore, opts) => {
    const box = el('div', 'cc-cos-items');
    const shown = idxs.slice(0, st[shownKey].shown);
    shown.forEach((i) => box.append(itemNode(F.items[i], opts)));
    const more = moreBtn(shown.length, idxs.length, () => { st[shownKey].shown += PAGE; onMore(); });
    if (more) box.append(more);
    if (!idxs.length) box.append(el('p', 'cc-cos-empty', 'Nothing matches.'));
    return box;
  };
  const srcChips = (idxs, current, onPick) => {
    const n = {};
    idxs.forEach((i) => { const s = F.items[i].src; n[s] = (n[s] || 0) + 1; });
    const list = [['all', `All ${intF(idxs.length)}`], ...SRC_ORDER.filter((s) => n[s]).map((s) => [s, `${SRC[s]} ${intF(n[s])}`])];
    return chips(list, current, onPick, 'Source');
  };

  /* ---------- people ---------- */
  const personSummary = (pid) => {
    const idxs = byPerson.get(pid) || [];
    let last = null; let gist = null;
    for (const i of idxs) { const it = F.items[i]; if (!last) last = it; if (!gist && it.src !== 'zoho_activity' && (it.text || it.sum || it.img)) { gist = it; break; } }
    const cs = commitBy.get(pid) || [];
    return { n: idxs.length, last, gist: gist || last, open: cs.filter((c) => c.status === 'open').length };
  };
  const drawPeople = () => {
    const s = st.people;
    const group = REL_GROUPS.find(([k]) => k === s.rel) || REL_GROUPS[0];
    const q = s.q.trim().toLowerCase();
    let list = F.people.filter((p) => p.rel !== 'self' && (!group[2] || group[2].includes(p.rel)));
    if (q) list = list.filter((p) => [p.name, p.org, p.title, ...(p.ids || []).map((x) => x[1])].filter(Boolean).join(' ').toLowerCase().includes(q));
    const sum = new Map(list.map((p) => [p.id, personSummary(p.id)]));
    list.sort((a, b) => String((sum.get(b.id).last || {}).at || '').localeCompare(String((sum.get(a.id).last || {}).at || '')));
    const counts = Object.fromEntries(REL_GROUPS.map(([k, , rels]) => [k, F.people.filter((p) => p.rel !== 'self' && (!rels || rels.includes(p.rel))).length]));
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search people, companies, emails', (v) => { s.q = v; s.shown = PAGE; draw(); }),
      chips(REL_GROUPS.map(([k, label]) => [k, `${label} ${intF(counts[k])}`]), s.rel, (k) => { s.rel = k; s.shown = PAGE; draw(); }, 'Relationship'));
    const rowsOut = list.slice(0, s.shown).map((p) => {
      const x = sum.get(p.id);
      const nm = el('span', 'cc-cos-pcell');
      nm.append(personBtn(p.id));
      if (p.zoho_id) nm.append(zohoLink('Contacts', p.zoho_id, 'Zoho'));
      return [nm, REL[p.rel] || p.rel, p.org || '', x.last ? `${dayF(x.last.at)}, ${SRC[x.last.src] || x.last.src}` : '',
        { cls: 'cc-num', v: intF(x.n) }, { cls: 'cc-num', v: x.open ? intF(x.open) : '' }, { cls: 'cc-cos-gistcell', v: x.gist ? gistOf(x.gist) : '' }];
    });
    const cap = el('p', 'cc-cos-cap', `${plural(list.length, 'person', 'people')}, most recent conversation first. Select a name for everything the bot holds on them.`);
    const parts = [tools, cap, table(['Name', 'Relationship', 'Company', 'Last contact', 'Conversations', 'Open', 'Latest'], rowsOut)];
    const more = moreBtn(Math.min(s.shown, list.length), list.length, () => { s.shown += PAGE; draw(); });
    if (more) parts.push(more);
    body.replaceChildren(...parts);
  };

  const openPerson = (pid) => {
    restoreScroll = null;
    st.person = pid; st.chat = null;
    st.detail = { q: '', src: 'all', shown: PAGE };
    draw();
    root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const drawPerson = () => {
    const p = P.get(st.person);
    if (!p) { st.person = null; draw(); return; }
    const s = st.detail;
    const back = btn('cc-go cc-cos-back', 'Back', () => { st.person = null; draw(); });
    const title = el('div', 'cc-cos-ptitle');
    title.append(el('h3', null, p.name));
    if (p.zoho_id) title.append(zohoLink('Contacts', p.zoho_id, 'Open in Zoho'));
    else if (p.zoho_lead) title.append(zohoLink('Leads', p.zoho_lead, 'Open the Zoho lead'));
    const facts = el('dl', 'cc-cos-facts');
    const fact = (k, v) => { if (!v) return; facts.append(el('dt', null, k)); const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v; facts.append(dd); };
    fact('Relationship', REL[p.rel] || p.rel);
    fact('Title', p.title);
    fact('Company', p.zoho_account && p.org ? zohoLink('Accounts', p.zoho_account, p.org) : p.org);
    const ids = p.ids || [];
    const idOf = (kind) => ids.filter(([k]) => k === kind).map(([, v]) => v);
    fact('Email', idOf('email').join(', '));
    fact('Phone', idOf('phone').join(', '));
    fact('Telegram', [...idOf('telegram_username').map((v) => '@' + String(v).replace(/^@/, ''))].join(', '));
    fact('WhatsApp name', idOf('whatsapp_name').join(', '));
    const parts = [back, title, facts];
    const mem = memoryText(p.memory);
    if (mem) {
      const d = el('details', 'cc-cos-mem');
      d.open = true;
      d.append(el('summary', null, 'What the bot knows about them'), el('div', 'cc-cos-text', mem));
      parts.push(d);
    }
    const cs = (commitBy.get(p.id) || []).slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || String(b.upd || b.at).localeCompare(String(a.upd || a.at)));
    if (cs.length) {
      parts.push(el('h4', 'cc-cos-sub', `Commitments (${intF(cs.filter((c) => c.status === 'open').length)} open of ${intF(cs.length)})`), commitTable(cs.slice(0, 20)));
      if (cs.length > 20) parts.push(el('p', 'cc-cos-cap', `The 20 most relevant shown; the Commitments view lists all ${intF(cs.length)}.`));
    }
    const ns = (notesBy.get(p.id) || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (ns.length) parts.push(el('h4', 'cc-cos-sub', `Partner notes (${intF(ns.length)})`), notesTable(ns));
    const ms = (meetBy.get(p.id) || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (ms.length) parts.push(el('h4', 'cc-cos-sub', `Calendar meetings (${intF(ms.length)})`), table(['When', 'Meeting', 'Calendar', 'Status'], ms.map((m) => [atF(m.at), m.title || '', m.box || '', m.cancelled ? 'Cancelled' : new Date(m.at) > new Date() ? 'Coming up' : 'Held'])));
    const all = byPerson.get(p.id) || [];
    const bySrc = s.src === 'all' ? all : all.filter((i) => F.items[i].src === s.src);
    const idxs = matches(bySrc, s.q);
    parts.push(el('h4', 'cc-cos-sub', `Conversations (${intF(all.length)}), newest first`));
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, `Search ${p.name}’s conversations`, (v) => { s.q = v; s.shown = PAGE; draw(); }), srcChips(all, s.src, (k) => { s.src = k; s.shown = PAGE; draw(); }));
    parts.push(tools, itemList(idxs, 'detail', draw));
    body.replaceChildren(...parts);
  };

  /* ---------- groups and chats ---------- */
  const drawChats = () => {
    const s = st.chats;
    const all = [...chatsBy.values()];
    const q = s.q.trim().toLowerCase();
    let list = all.filter((c) => (s.src === 'all' || c.src === s.src) && (!q || c.name.toLowerCase().includes(q)));
    list.sort((a, b) => String(b.last).localeCompare(String(a.last)));
    const n = { telegram: all.filter((c) => c.src === 'telegram').length, whatsapp: all.filter((c) => c.src === 'whatsapp').length };
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search chat names', (v) => { s.q = v; draw(); }),
      chips([['all', `All ${intF(all.length)}`], ['telegram', `Telegram ${intF(n.telegram)}`], ['whatsapp', `WhatsApp ${intF(n.whatsapp)}`]], s.src, (k) => { s.src = k; draw(); }, 'Source'));
    const rowsOut = list.map((c) => {
      const last = F.items[c.idx[0]];
      return [chatBtn(c.ck, c.name), SRC[c.src], { cls: 'cc-num', v: intF(c.idx.length) }, { cls: 'cc-num', v: intF(c.people.size) }, atF(c.last), { cls: 'cc-cos-gistcell', v: last ? gistOf(last) : '' }];
    });
    body.replaceChildren(tools, el('p', 'cc-cos-cap', `${plural(list.length, 'group or chat', 'groups and chats')} the bot reads, most recent first.`), table(['Chat', 'Source', 'Messages', 'People', 'Last message', 'Latest'], rowsOut));
  };
  const openChat = (ck) => {
    st.chat = ck; st.person = null;
    st.detail = { q: '', src: 'all', shown: PAGE };
    draw();
    root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const drawChat = () => {
    const c = chatsBy.get(st.chat);
    if (!c) { st.chat = null; draw(); return; }
    const s = st.detail;
    const back = btn('cc-go cc-cos-back', 'Back', () => { st.chat = null; draw(); });
    const title = el('div', 'cc-cos-ptitle');
    title.append(el('h3', null, c.name), el('span', 'cc-cos-src cc-cos-src-' + c.src, SRC[c.src]));
    const people = [...c.people].filter((pid) => P.has(pid) && P.get(pid).rel !== 'self').sort((a, b) => (byPerson.get(b) || []).length - (byPerson.get(a) || []).length);
    const who = el('p', 'cc-cos-who');
    who.append(document.createTextNode(`${plural(c.idx.length, 'message')} from ${plural(people.length, 'person', 'people')}: `));
    people.slice(0, 24).forEach((pid, i) => { if (i) who.append(document.createTextNode(', ')); who.append(personBtn(pid)); });
    if (people.length > 24) who.append(document.createTextNode(` and ${intF(people.length - 24)} more`));
    const idxs = matches(c.idx, s.q);
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, `Search ${c.name}`, (v) => { s.q = v; s.shown = PAGE; draw(); }));
    body.replaceChildren(back, title, who, tools, itemList(idxs, 'detail', draw, { inChat: true }));
  };

  /* ---------- latest ---------- */
  const drawLatest = () => {
    const s = st.latest;
    const all = F.items.map((_, i) => i);
    const bySrc = s.src === 'all' ? all : all.filter((i) => F.items[i].src === s.src);
    const idxs = matches(bySrc, s.q);
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search every conversation', (v) => { s.q = v; s.shown = PAGE; draw(); }), srcChips(all, s.src, (k) => { s.src = k; s.shown = PAGE; draw(); }));
    body.replaceChildren(tools, el('p', 'cc-cos-cap', s.q.trim() ? `${plural(idxs.length, 'conversation')} match, newest first.` : 'Every work conversation, newest first.'), itemList(idxs, 'latest', draw));
  };

  /* ---------- commitments ---------- */
  const commitTable = (list) => table(['What', 'Owner', 'With', 'Due', 'Status', 'Found'], list.map((c) => {
    const what = el('div', 'cc-cos-what');
    what.append(el('span', null, c.text));
    if (c.quote) what.append(el('q', 'cc-cos-quote', c.quote));
    if (c.status !== 'open' && c.why_closed) what.append(el('small', 'cc-cos-why', c.why_closed));
    const due = c.due ? dueF(c.due) : '';
    const late = c.status === 'open' && c.due && String(c.due).slice(0, 10) < new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    return [what, c.owner ? personBtn(c.owner) : '', c.who ? personBtn(c.who) : '', late ? { cls: 'cc-cos-late', v: `${due}, overdue` } : due, STATUS[c.status] || c.status, dayF(c.at)];
  }));
  const drawCommitments = () => {
    const s = st.commitments;
    const all = F.commitments || [];
    const n = { open: 0, done: 0, dropped: 0 };
    all.forEach((c) => { n[c.status] = (n[c.status] || 0) + 1; });
    const q = s.q.trim().toLowerCase();
    let list = all.filter((c) => (s.status === 'all' || c.status === s.status) && (!q || [c.text, c.quote, nameOf(c.owner), nameOf(c.who)].join(' ').toLowerCase().includes(q)));
    const dueKey = (c) => (c.due ? String(c.due) : '9999');
    list = list.sort((a, b) => (s.status === 'open' ? dueKey(a).localeCompare(dueKey(b)) : 0) || String(b.upd || b.at).localeCompare(String(a.upd || a.at)));
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search commitments', (v) => { s.q = v; s.shown = PAGE * 2; draw(); }),
      chips([['open', `Open ${intF(n.open)}`], ['done', `Done ${intF(n.done)}`], ['dropped', `Dropped ${intF(n.dropped)}`], ['all', `All ${intF(all.length)}`]], s.status, (k) => { s.status = k; s.shown = PAGE * 2; draw(); }, 'Status'));
    const parts = [tools, el('p', 'cc-cos-cap', `Promises the bot found in conversations (who owes what to whom). ${s.status === 'open' ? 'Soonest due first; no due date last.' : 'Most recently updated first.'} The bot’s own approvals happen in Telegram.`), commitTable(list.slice(0, s.shown))];
    const more = moreBtn(Math.min(s.shown, list.length), list.length, () => { s.shown += PAGE * 2; draw(); }, PAGE * 2);
    if (more) parts.push(more);
    body.replaceChildren(...parts);
  };

  /* ---------- partner notes ---------- */
  const notesTable = (list) => table(['Date', 'Partner', 'Group', 'Note', 'Status'], list.map((n) => [dayF(n.at), n.pid ? personBtn(n.pid) : n.name || '', n.group || '', { cls: 'cc-cos-notecell', v: n.text }, n.status ? String(n.status).replace(/_/g, ' ') : '']));
  const drawNotes = () => {
    const s = st.notes;
    const q = s.q.trim().toLowerCase();
    const list = (F.partner_notes || []).filter((n) => !q || [n.text, n.name, n.group, nameOf(n.pid)].join(' ').toLowerCase().includes(q)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search partner notes', (v) => { s.q = v; s.shown = PAGE * 2; draw(); }));
    const parts = [tools, el('p', 'cc-cos-cap', `${plural(list.length, 'note')} the bot took on partners from the team’s groups, newest first.`), notesTable(list.slice(0, s.shown))];
    const more = moreBtn(Math.min(s.shown, list.length), list.length, () => { s.shown += PAGE * 2; draw(); }, PAGE * 2);
    if (more) parts.push(more);
    body.replaceChildren(...parts);
  };

  /* ---------- action items (Hemang, Nov 20, 2026) ---------- */
  /* Built from the bot's Zoho notes through the shared engine (artifact/notes-engine.js), not from the feed: the notes
     ride in the locked bundle, so this list is on screen immediately and works in a build where the feed has not been
     pushed. The priority is derived -- a Zoho note carries no priority field and no status field -- and every row
     prints both the words and the reasons, so the colour is never what tells you and a wrong call is visible.

     Red is the top of a scale rather than every open item (Hemang asked for red when not done and colour by priority;
     three hundred identical red rows answer neither). Urgent is ours and someone is waiting or the moment has passed;
     Soon is ours with nothing overdue; Watching is their move, and turns into ours to chase after chaseDays.

     The done state is a Zoho Task by Hemang's decision, and the bot does not write them yet, so the In Zoho column
     reads "Still open" or "No task" and never "Done": `open_tasks` pulls Status != Completed, so a completed task is
     absent from the dataset and cannot be told apart from one that never existed. */
  const NE = () => (typeof window !== 'undefined' ? window.CC_NOTES : null);
  const dataOf = (id) => { try { return dash.data(id); } catch (err) { return { status: 'error', data: [] }; } };
  const okRows = (id) => { const d = dataOf(id); return d.status === 'ok' ? d.data || [] : []; };
  const noteRows = () => okRows('contact_notes');
  const PRIO_CHIPS = [
    ['act', 'Needs action'], ['urgent', 'Urgent'], ['soon', 'Soon'], ['backlog', 'Backlog'], ['watch', 'Watching'], ['all', 'All'],
  ];
  const actionList = () => {
    const eng = NE();
    if (!eng) return { items: [], gap: 'The note engine is not in this build.' };
    let items;
    try { items = eng.actionItems(noteRows(), { today: todayCT(), since: eng.sinceIndex({ touch: okRows('touch_all'), sent: window.CC_SENT ? window.CC_SENT.all() : [] }) }); } catch (err) { return { items: [], gap: 'The notes could not be read: ' + (err && err.message ? err.message : err) }; }
    const people = new Map(okRows('qa_contact_rows').map((r) => [String(r.id), r]));
    const tasks = okRows('open_tasks');
    let dnc = 0;
    const out = [];
    for (const it of items) {
      const z = people.get(String(it.contactId)) || null;
      /* A record marked Do Not Contact never gets an action to contact them, however the note is phrased. */
      if (z && z.dnc) { dnc += 1; continue; }
      out.push(Object.assign({}, it, {
        name: (z && z.name) || it.person || 'Unknown contact',
        company: (z && z.account) || null,
        zpriority: (z && z.priority) || null,
        assigned: (z && z.assigned) || null,
        inZoho: Boolean(z),
        task: eng.taskFor(it, tasks),
      }));
    }
    return { items: out, dnc, tasksLoaded: dataOf('open_tasks').status === 'ok', peopleLoaded: dataOf('qa_contact_rows').status === 'ok' };
  };
  /* Done ticks (Hemang, Nov 20, 2026), the same mechanism as B2B Today's queue: they live in this browser only, never
     in Zoho, and never reach another teammate. A tick lasts the Central-time day it was made; on a later day an item
     still in the list comes back unticked and flagged, because work must not disappear quietly. The ticked rows stay
     in the table at the bottom in green rather than leaving it, which is what Hemang asked for; the chips count the
     work left, and the line under them says how many are done, so the chip and the row count never look contradictory.
     The verdict above still describes Zoho and is not moved by a tick. */
  const ACT_TICK_KEY = 'cc-cos-actions-ticks-v1';
  const tickLoad = () => {
    try {
      const v = JSON.parse(localStorage.getItem(ACT_TICK_KEY) || '{}') || {};
      const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
      return { done: obj(v.done), flag: obj(v.flag) };
    } catch (e) { return { done: {}, flag: {} }; }
  };
  let ticks = tickLoad();
  const tickSave = () => { try { localStorage.setItem(ACT_TICK_KEY, JSON.stringify(ticks)); } catch (e) { /* storage blocked: ticks last for this visit */ } };
  const tickSync = (items) => {
    const today = todayCT();
    const live = new Set(items.map((i) => i.key));
    let changed = false;
    Object.keys(ticks.done).forEach((k) => {
      if (!live.has(k)) { delete ticks.done[k]; changed = true; return; }
      if (String(ticks.done[k]) < today) { ticks.flag[k] = ticks.done[k]; delete ticks.done[k]; changed = true; }
    });
    Object.keys(ticks.flag).forEach((k) => { if (!live.has(k)) { delete ticks.flag[k]; changed = true; } });
    if (changed) tickSave();
  };
  const setTick = (it, on) => {
    ticks = tickLoad();
    if (on) { ticks.done[it.key] = todayCT(); delete ticks.flag[it.key]; } else delete ticks.done[it.key];
    tickSave();
    draw();
  };
  const doneCell = (it) => {
    const box = el('input', 'cc-cos-tick');
    box.type = 'checkbox';
    box.checked = Boolean(it.done);
    box.setAttribute('aria-label', (it.done ? 'Mark not done: ' : 'Mark done: ') + String(it.next || '').slice(0, 80));
    box.addEventListener('change', () => setTick(it, box.checked));
    return box;
  };
  const prioCell = (it) => {
    const eng = NE();
    const p = (eng && eng.PRIORITY[it.priority]) || { label: it.priority, tone: 'muted' };
    const b = el('span', 'cc-cos-prio cc-cos-prio-' + p.tone, p.label + (it.stale ? ' · quiet' : ''));
    b.title = (it.reasons || []).join('. ');
    return b;
  };
  const personCell = (it) => {
    if (!it.contactId || !it.inZoho) return el('span', null, it.name);
    const b = btn('cc-cos-pbtn', it.name, () => {
      if (typeof window.CC_BRIEF === 'function') window.CC_BRIEF(it.contactId);
      else window.open(ZOHO + 'Contacts/' + it.contactId, '_blank', 'noopener');  /* no brief on this build */
    }, `Open the brief for ${it.name}`);
    return b;
  };
  const zohoCell = (it, tasksLoaded) => {
    if (!tasksLoaded) return el('span', 'cc-cos-dim', 'Tasks not loaded');
    if (!it.task) return el('span', 'cc-cos-dim', 'No task');
    const a = zohoLink('Tasks', it.task.id || '', 'Still open');
    a.title = String(it.task.Subject || '') + (it.task.Due_Date ? ` (due ${dueF(it.task.Due_Date)})` : '');
    return a;
  };
  /* Evidence (Hemang, Nov 20, 2026): where the row came from, opened under it rather than widening the table, the same
     mechanism and the same classes B2B Today uses for meeting dates (`cc-days-row`), so CC_SORT keeps the detail with
     its row and the styling already exists. Shows the note the clause was taken from, in full and unedited: an action
     the page derived has to be checkable against what the bot actually recorded. */
  const DAYS_ROW = 'cc-days-row';
  const evidenceBox = (it) => {
    const box = el('div', 'cc-days');
    box.append(el('p', 'cc-days-title', `Conversation note on ${it.person || it.name}${it.on ? ', ' + dayOnlyF(it.on) : ''}`));
    const eng = NE();
    /* The note's body: exact messages one row each (the bot's shape since Dec 2, 2026), or the prose as written.
       Text only, never linked: the bot's phone filter can damage a link inside a message. */
    const bodyOf = (n) => {
      if (n.exact && n.messages && n.messages.length) {
        const ol = el('ol', 'cc-cos-msgs');
        n.messages.forEach((m) => {
          const li = el('li', 'cc-cos-msg' + (m.ours ? ' cc-cos-msg-ours' : ''));
          li.append(el('span', 'cc-cos-msg-who', m.sender), el('span', 'cc-cos-msg-when', eng && eng.msgWhen ? eng.msgWhen(m) : ''), el('span', 'cc-cos-msg-text', m.text));
          ol.append(li);
        });
        return ol;
      }
      return n.story ? el('p', 'cc-cos-evtext', n.story) : null;
    };
    const nextOf = (n) => { const p = el('p', 'cc-cos-evnext'); p.append(el('b', null, 'Next: '), document.createTextNode(n.next || '')); return p; };
    const chanOf = (n) => (eng && eng.channelLabel ? eng.channelLabel(n) : null);
    const main = bodyOf(it);
    if (main) box.append(main);
    box.append(nextOf(it));
    /* The same step recorded twice (a screenshot and a LinkedIn read of one day): one item, every note shown. */
    (it.also || []).forEach((o) => {
      box.append(el('p', 'cc-days-title', `Also recorded${chanOf(o) ? ' from ' + chanOf(o) : ''}${o.on ? ', ' + dayOnlyF(o.on) : ''}${o.filed ? ' (filed ' + atF(o.filed) + ')' : ''}`));
      const b2 = bodyOf(o);
      if (b2) box.append(b2);
      box.append(nextOf(o));
    });
    const facts = el('ul', 'cc-days-list');
    const line = (k, v) => { const li = el('li'); li.append(el('b', null, k), el('span', null, v)); facts.append(li); };
    line('Dated', it.onSrc === 'body'
      ? `${dayOnlyF(it.on)}, from the note's own opening line`
      : `${it.on ? dayOnlyF(it.on) : 'unknown'}, the day the bot filed it — the note names no date`);
    if (it.filed) line('Filed', atF(it.filed));
    if (chanOf(it)) line('Logged from', chanOf(it) + (it.source ? ` (${it.source})` : ''));
    line('Why this priority', (it.reasons || []).join('. '));
    if (it.task) line('Zoho task', String(it.task.Subject || '') + (it.task.Due_Date ? `, due ${dueF(it.task.Due_Date)}` : ''));
    line((it.also || []).length ? 'Zoho note ids' : 'Zoho note id', [it.id || 'unknown', ...(it.also || []).map((o) => o.id)].join(', '));
    box.append(facts);
    if (it.contactId) {
      const a = zohoLink('Contacts', it.contactId, 'Open the contact in Zoho, where this note sits');
      const p2 = el('p', 'cc-days-note'); p2.append(a); box.append(p2);
    }
    return box;
  };
  const evidenceBtn = (it) => {
    const b = el('button', 'cc-rw-link cc-days-btn');
    b.type = 'button';
    b.append(document.createTextNode(it.on ? dayOnlyF(it.on) : 'Note'), el('span', 'cc-days-chev'));
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-label', `Show the note behind this item for ${it.name}`);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const tr = b.closest('tr');
      if (!tr) return;
      const nx = tr.nextElementSibling;
      if (nx && nx.classList.contains(DAYS_ROW)) { nx.remove(); tr.classList.remove('cc-days-open'); b.setAttribute('aria-expanded', 'false'); return; }
      const row = el('tr', DAYS_ROW);
      const td = el('td');
      td.colSpan = tr.children.length;
      td.append(evidenceBox(it));
      row.append(td);
      tr.after(row);
      tr.classList.add('cc-days-open');
      b.setAttribute('aria-expanded', 'true');
    });
    return b;
  };
  const actionTable = (list, tasksLoaded) => table(
    ['Done', 'Priority', 'Person', 'Company', 'What is next', 'Evidence', 'Why', 'In Zoho'],
    list.map((it) => ({
      cls: it.done ? 'cc-cos-rowdone' : null,
      cells: [
        { cls: 'cc-cos-tickcell', v: doneCell(it) }, prioCell(it), personCell(it), it.company,
        { cls: 'cc-cos-nextcell', v: it.next }, evidenceBtn(it),
        { cls: 'cc-cos-whycell', v: it.done ? 'Ticked today in this browser' : (it.flagged ? `Ticked on ${dayOnlyF(it.flagged)}, still open` : (it.reasons || [])[0] || '') },
        zohoCell(it, tasksLoaded),
      ],
    })),
  );
  const drawActions = () => {
    const s = st.actions;
    const notes = noteRows();
    if (!notes.length) {
      body.replaceChildren(el('p', 'cc-cos-cap', dataOf('contact_notes').status === 'loading'
        ? 'Loading the bot\u2019s notes from Zoho\u2026'
        : 'The bot\u2019s conversation notes aren\u2019t in this build, so there are no action items to show. They come from Zoho with the hourly fetch.'));
      return;
    }
    const { items: raw, dnc, tasksLoaded, peopleLoaded, gap } = actionList();
    if (gap) { body.replaceChildren(el('p', 'cc-cos-bad', gap)); return; }
    tickSync(raw);
    const items = raw.map((i) => Object.assign({}, i, { done: Boolean(ticks.done[i.key]), flagged: ticks.flag[i.key] || null }));
    /* The chips count the work left, so a ticked item leaves them while staying in the table at the bottom. */
    const sum = NE().summary(items.filter((i) => !i.done));
    const doneCount = items.filter((i) => i.done).length;
    const n = { act: sum.act, urgent: sum.urgent, soon: sum.soon, backlog: sum.backlog, watch: sum.watch, all: items.length - doneCount };
    const q = s.q.trim().toLowerCase();
    const pick = (i) => (s.prio === 'all' ? true : s.prio === 'act' ? (i.priority === 'urgent' || i.priority === 'soon') : i.priority === s.prio);
    const list = items.filter((i) => pick(i) && (!q || [i.name, i.company, i.next, i.story].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => Number(a.done) - Number(b.done));
    const tools = el('div', 'cc-cos-tools');
    tools.append(searchBox(s.q, 'Search action items', (v) => { s.q = v; s.shown = PAGE * 2; draw(); }),
      chips(PRIO_CHIPS.map(([k, label]) => [k, `${label} ${intF(n[k])}`]), s.prio, (k) => { s.prio = k; s.shown = PAGE * 2; draw(); }, 'Priority'));
    const verdictText = sum.urgent
      ? `${plural(sum.urgent, 'item')} where someone is waiting on us or the moment has passed, and ${intF(sum.soon)} more raised this week.`
      : sum.soon ? `Nothing where anyone is waiting on us. ${plural(sum.soon, 'item')} raised this week.`
        : sum.backlog ? `Nothing raised this week and nobody waiting. ${plural(sum.backlog, 'older item')} sit in the backlog.`
          : sum.watch ? `Nothing waiting on us. ${plural(sum.watch, 'conversation')} sitting with them.` : 'Nothing open from the notes.';
    const verdict = el('p', 'cc-cos-verdict' + (sum.urgent ? ' cc-cos-prio-bad' : ''), verdictText);
    const caveats = [
      `Worked out from ${plural(sum.people, 'person', 'people')} the bot has written a note about, newest note per person; an older note's action is history and shows on the person's brief instead.`,
      `The priority is derived from what the note says and how old it is, because a Zoho note carries neither a priority nor a status. Hover a priority to see why it landed there. Urgent means the note says they are waiting on us or names a moment that has passed, never age on its own: ${plural(sum.backlog, 'item')} older than ${sum.urgentDays} days with nothing saying anyone is waiting sit under Backlog, because a red that never clears itself stops being read.`,
      tasksLoaded ? 'In Zoho says whether a Zoho Task covers the item. It never says done: the task query carries open tasks only, so a finished task is indistinguishable from one that never existed. That becomes a real done state once the bot writes the tasks.' : 'Zoho tasks didn\u2019t load, so no item can be matched to one.',
    ];
    if (dnc) caveats.push(`${plural(dnc, 'item')} left out: the contact is marked Do Not Contact in Zoho.`);
    if (!peopleLoaded) caveats.push('Zoho contacts didn\u2019t load, so company and Do Not Contact aren\u2019t applied.');
    if (sum.stale) caveats.push(`${plural(sum.stale, 'item')} are older than ${sum.staleDays} days: close them in Zoho or raise them again.`);
    caveats.push('Ticking Done moves a row to the bottom in green and takes it out of the chip counts for the rest of the day. The tick is kept in this browser only, never in Zoho and never shared, so a teammate still sees the item open; if it is still open tomorrow it comes back unticked and says when it was ticked.');
    /* One line of method under the verdict, the rest folded away: five sentences of caveat between the verdict and the
       table is the first thing a reader meets, and it buries the work. Everything still says itself, one click down. */
    const how = el('details', 'cc-cos-how');
    how.append(el('summary', null, 'How this is worked out'), ...caveats.slice(1).map((c) => el('p', 'cc-cos-cap', c)));
    const lead = doneCount
      ? `${caveats[0]} ${plural(doneCount, 'item')} ticked done today ${doneCount === 1 ? 'sits' : 'sit'} at the bottom in green and ${doneCount === 1 ? 'is' : 'are'} out of the counts above.`
      : caveats[0];
    const parts = [verdict, tools, el('p', 'cc-cos-cap', lead), how, actionTable(list.slice(0, s.shown), tasksLoaded)];
    if (!list.length) parts[4] = el('p', 'cc-cos-cap', 'Nothing matches that filter.');
    const more = moreBtn(Math.min(s.shown, list.length), list.length, () => { s.shown += PAGE * 2; draw(); }, PAGE * 2);
    if (more) parts.push(more);
    body.replaceChildren(...parts);
  };

  /* ---------- header and routing ---------- */
  const stat = (n, label, onClick) => {
    const b = btn('cc-cos-stat', '', onClick);
    b.append(el('b', null, intF(n)), el('span', null, label));
    return b;
  };
  const drawHead = () => {
    if (!F) { stats.replaceChildren(); asof.textContent = ''; return; }
    const open = (F.commitments || []).filter((c) => c.status === 'open').length;
    stats.replaceChildren(
      stat(F.people.filter((p) => p.rel !== 'self').length, 'people', () => { st.view = 'people'; st.person = null; st.chat = null; draw(); }),
      stat(chatsBy.size, 'groups and chats', () => { st.view = 'chats'; st.person = null; st.chat = null; draw(); }),
      stat(F.items.length, 'conversations', () => { st.view = 'latest'; st.person = null; st.chat = null; draw(); }),
      stat(open, 'open commitments', () => { st.view = 'commitments'; st.commitments.status = 'open'; st.person = null; st.chat = null; draw(); }),
    );
    const by = (F.stats && F.stats.by_source) || {};
    asof.textContent = `Built ${atF(F.built_at)} from the bot’s database (${SRC_ORDER.filter((s) => by[s]).map((s) => `${SRC[s]} ${intF(by[s])}`).join(', ')}). It refreshes hourly while Hemang’s laptop is on; ${plural((F.stats || {}).dropped_personal || 0, 'personal or family item')} left out.`;
  };
  const draw = () => {
    drawViews();
    drawHead();
    if (st.view === 'actions' && !st.person && !st.chat) { drawActions(); return; }
    if (!F) {
      const parts = [el('p', loadState === 'error' ? 'cc-cos-bad' : 'cc-cos-cap', loadMsg || 'Loading the Chief of Staff feed…')];
      if (loadState === 'error') parts.push(btn('cc-go', 'Try again', () => { loadState = 'idle'; ensure(); }));
      body.replaceChildren(...parts);
      return;
    }
    if (st.person) drawPerson();
    else if (st.chat) drawChat();
    else ({ people: drawPeople, chats: drawChats, latest: drawLatest, commitments: drawCommitments, notes: drawNotes }[st.view] || drawPeople)();
  };

  const ensure = () => {
    if (loadState === 'loading' || loadState === 'ok' || loadState === 'none') return;
    if (typeof window.CC_LAZY !== 'function') { loadState = 'none'; loadMsg = 'The Chief of Staff feed is on the passcode-locked public dashboard only.'; draw(); return; }
    loadState = 'loading'; loadMsg = 'Loading the Chief of Staff feed (a large file: downloaded once, then kept on this device until it changes)…'; draw();
    window.CC_LAZY('cos_feed').then((feed) => {
      if (!feed || !Array.isArray(feed.items)) {
        loadState = 'none';
        loadMsg = 'The Chief of Staff feed isn’t in this build yet. It arrives from Hemang’s laptop once the hourly task has pushed it; the next site build picks it up.';
        draw();
        return;
      }
      F = feed;
      index();
      loadState = 'ok';
      draw();
    }).catch((err) => {
      loadState = 'error';
      loadMsg = `The Chief of Staff feed didn’t load: ${err && err.message ? err.message : err}`;
      draw();
    });
  };
  /* Fetch only when the tab is shown. */
  /* Wait for the unlock: before it, the lazy file list isn't known yet. */
  const visible = () => !section.hidden && dash.data('cos_digest').status !== 'loading';
  new MutationObserver(() => { if (visible()) ensure(); }).observe(section, { attributes: true, attributeFilter: ['hidden'] });
  /* Drawn while its tab is open, and when it is opened; a closed one used to rebuild its whole table on every change. */
  dash.onData(() => { if (visible()) ensure(); draw(); }, 'cos');
})();
