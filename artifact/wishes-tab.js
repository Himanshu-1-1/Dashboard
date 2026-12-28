/* The Wishes tab (under People), and “Send a Christmas wish” at the top of a contact card and of a suggested message
   (Hemang, Dec 24, 2026; docs/notes/wishes.md). The rules (which occasion, who, in what order, the wordings) are in
   wishes.js. This file draws, and changes nothing but the team's own ticks.

   One box does the work in all three places: a menu of every message there is for this person (the ones Claude wrote for
   them, the wordings that are ready for anyone, on a card their suggested message too), the text, which can be edited, and
   the ways to send it: WhatsApp opens with the words typed in, LinkedIn opens with them copied, email opens in the mail
   app. Nothing is sent from here.

   Who has been wished already comes from the messages themselves (`wish_days`, worked out by the hourly build) and from
   Mark sent, a tick everyone sees (`wish_sent`, backend/marks.js). A tick is no follow-up and closes nothing that is owed.

   Ten at a time (Hemang, Dec 27, 2026, from the review of how people use the dashboard: a list of 1,295 people with nine
   controls each, and nobody was ticked off it). The tab opens on the next occasion
   still ahead, on ten people who can be messaged. A row has the message and one button, which opens the chat; the page
   then asks whether it went out. The ten stay as they are while they are worked, so the count runs to ten.
   Undo: drop this file and wishes.css, the tab's button and section in site/index.html, and the wish kinds in marks.js. */
(() => {
  'use strict';
  const W = window.CC_WISH; const dash = window.dash;
  if (window.CC_WISHES || !dash || !W) return;
  const TAB = 'ws'; const PAGE = 20; const TEN = 10; const AHEAD = 45; /* how many days ahead a birthday is listed, and an occasion stands in the first row */
  const NONE = [];
  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); run(b); }); return b; };
  const num = (n) => Number(n || 0).toLocaleString('en-US');
  const people1 = (n) => (n === 1 ? '1 person' : `${num(n)} people`);
  const dayF = (day) => (day ? new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) : '');
  const dayLong = (day) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
  const rowsOf = (id) => { try { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : NONE; } catch (err) { return NONE; } };
  const marks = () => window.CC_MARKS || { can: () => false, /* may this login tick off that kind */ rev: () => 0, get: () => null, list: () => NONE };
  const partial = () => Boolean(window.CC_SCOPE && window.CC_SCOPE.full === false);

  dash.loader('wish_people', {
    description: 'Zoho Contacts with a Birthday (the month and the day, never the year) or a Geography, one row each.',
    fn: ({ answer }) => {
      const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
      if (a.status === 'error' || (a.code && !a.data)) throw new Error(a.message || a.code || 'Zoho CRM refused the query');
      const body = a.data && !Array.isArray(a.data) ? a.data : a;
      const rows = (Array.isArray(body.data) ? body.data : []).map((r) => ({ id: str(r.id), bday: /^\d\d-\d\d$/.test(str(r.Birthday)) ? r.Birthday : null, place: r.Other_Country || null }));
      return { columns: ['id', 'bday', 'place'], rows, cut: Boolean(body.info && body.info.more_records) };
    },
  });

  /* ---------- the people ---------- */
  const SOURCES = ['qa_contact_rows', 'touch_all', 'fn_drafts', 'wish_days', 'wish_people', 'wish_drafts', 'mn_rows', 'sn_rows'];
  const ms = (v) => Date.parse(v) || 0;
  /* The name their own suggested message greets them by: the daily job has already worked out how they are called. */
  const greeted = (d) => { const m = /^\s*(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))[ ,]+(\p{Lu}[\p{L}'’-]+)\s*[,!.]/iu.exec(str(d && d.message)); return m && !/^(?:there|all|team|both|everyone|sir|madam|folks)$/i.test(m[1]) ? m[1] : ''; };
  /* A birthday from Zoho, or the day we last wished them on, a belated wish only when there is nothing better. */
  const birthdayOf = (own, days) => { if (own) return { md: own, from: 'zoho' }; const d = days.slice().sort((a, b) => Number(Boolean(a.late)) - Number(Boolean(b.late)) || b.d.localeCompare(a.d))[0]; return d ? { md: d.d.slice(5), from: d.late ? 'late' : 'said', day: d.d } : null; };
  /* Whose LinkedIn connection someone is: by their profile; or by name, as Mack's Network matches people (network.js), when
     Zoho has no profile of theirs, whose address is then the one in the export. Two people can share a name, so with
     another profile in Zoho a name says nothing unless Zoho calls them connected. */
  const isLink = (u) => /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(str(u));
  const network = (rows) => {
    const slugs = new Set(); const named = new Map();
    rows.forEach((r) => {
      const m = /linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i.exec(str(r.url)); if (m) { try { slugs.add(decodeURIComponent(m[1]).toLowerCase()); } catch (err) { slugs.add(m[1].toLowerCase()); } }
      if (r.zoho_id && r.zoho_by !== 'LinkedIn profile') named.set(str(r.zoho_id), isLink(r.url) ? r.url : '');
    });
    return (z) => { const n = named.get(str(z.id)); return z.li_slug ? (slugs.has(z.li_slug) || (n != null && z.li === 'Connected') ? { url: '' } : null) : n != null ? { url: n } : null; };
  };
  let memo = { src: null, rev: -1, map: new Map() };
  const people = () => {
    const src = SOURCES.map(rowsOf); const rev = marks().rev();
    if (memo.src && memo.rev === rev && src.every((s, i) => s === memo.src[i])) return memo.map;
    const [contacts, touch, drafts, days, more, , mack, shruti] = src; const nets = [network(mack), network(shruti)];
    /* a bare second contact of somebody stands for the first: one line, with what was said on either */
    const twin = W.copies(contacts.map((z) => ({ id: z.id, name: z.name, bare: !(z.priority || str(z.rel).trim() || str(z.tags).trim() || (z.camps || []).length || z.account || z.title || z.linkedin || z.email || z.email2 || z.raw_mobile || z.raw_phone) })));
    const own = (id) => twin.get(str(id)) || str(id);
    const T = new Map(); const newest = (t) => Math.max(...[t.in && t.in.at, t.out && t.out.at, t.call, t.held].map(ms), 0);
    touch.filter((t) => str(t.key).startsWith('z:')).forEach((t) => { const z = own(str(t.key).slice(2)); if (!T.has(z) || newest(t) > newest(T.get(z))) T.set(z, t); });
    const D = new Map(drafts.filter((d) => d && d.kind_row === 'draft' && d.zid).map((d) => [str(d.zid), d]));
    const M = new Map(more.map((r) => [str(r.id), r]));
    const S = new Map(); const B = new Map();
    days.forEach((r) => {
      const z = own(r.z);
      if (r.k === 'birthday') { if (!B.has(z)) B.set(z, []); B.get(z).push(r); }
      const s = S.get(z) || {}; const o = s[r.k] = s[r.k] || { us: [], them: [], ch: {} };
      (r.by === 'us' ? o.us : o.them).push(r.d); if (r.ch) o.ch[r.by + r.d] = r.ch; S.set(z, s);
    });
    const sets = (kind) => marks().list(kind).reduce((o, m) => { const [z, k] = str(m.ref).split('|'); if (!o.has(z)) o.set(z, new Set()); o.get(z).add(k); return o; }, new Map());
    const on = sets('wish_on'); const off = sets('wish_off');
    const map = new Map();
    contacts.forEach((z) => {
      const id = str(z.id); if (twin.has(id)) return; const t = T.get(id); const d = D.get(id); const m = M.get(id) || {};
      const said = [t && t.in && { at: t.in.at, ch: t.in.ch }, t && t.out && { at: t.out.at, ch: t.out.ch, by: t.out.by }, t && t.call && { at: t.call, ch: 'a call' }, t && t.held && { at: t.held, ch: 'a meeting' }, d && d.last && { at: d.last, ch: '' }].filter((x) => x && ms(x.at)).sort((a, b) => ms(b.at) - ms(a.at));
      const last = said[0] || null; const wrote = said.find((x) => ['LinkedIn', 'WhatsApp', 'Email'].includes(x.ch)); /* a call is no place to write to */
      const land = W.landOf(m.place, z.raw_mobile, z.raw_phone); const b = birthdayOf(m.bday, B.get(id) || []); const [inM, inS] = nets.map((f) => f(z)); const own = isLink(z.linkedin) ? z.linkedin : ''; const found = own ? '' : (inM && inM.url) || (inS && inS.url) || '';
      map.set(id, {
        id, name: z.name, call: greeted(d) || W.firstName(z.first, z.name), title: z.title, company: z.account, priority: z.priority, camps: z.camps || [], staff: Boolean(z.staff), dnc: Boolean(z.dnc),
        talked: said.length > 0 || Number(z.meetings) > 0, lastAt: last ? last.at : null, last, channel: d ? d.channel : wrote ? wrote.ch : '', from: d ? d.from : '',
        land, bday: b ? b.md : null, bdayFrom: b, seen: S.get(id) || {}, on: on.get(id) || null, off: off.get(id) || null,
        phone: W.phoneOf(z.raw_mobile, land) || W.phoneOf(z.raw_phone, land), noCode: Boolean((z.raw_mobile || z.raw_phone) && !W.phoneOf(z.raw_mobile, land) && !W.phoneOf(z.raw_phone, land)),
        email: z.email || z.email2 || null, linkedin: own || found || null, byName: Boolean(found), draft: d || null,
        owner: z.assigned || '', li: z.li || '', net: { Mack: Boolean(inM), Shruti: Boolean(inS) },
        linked: Boolean(z.li === 'Connected' || inM || inS || (t && t.in && t.in.ch === 'LinkedIn') || (d && d.kind === 'reply' && d.channel === 'LinkedIn')),
      });
    });
    memo = { src, rev, map };
    return map;
  };
  /* what the daily job wrote for someone, by person and occasion of a year */
  let wrote = { src: null, map: new Map(), run: null };
  const written = () => {
    const src = rowsOf('wish_drafts');
    if (wrote.src !== src) wrote = { src, map: new Map(src.filter((r) => r && r.kind_row === 'wish' && r.zid).map((r) => [str(r.zid) + '|' + r.k, r])), run: src.find((r) => r && r.kind_row === 'run') || null };
    return wrote;
  };

  /* ---------- one person's wish ---------- */
  const refOf = (p, w) => `${p.id}|${W.tag(w.key, w.day)}`;
  /* where it stands: sent by a tick, sent as the messages show, or wished by them and not answered */
  const stateOf = (p, w) => {
    const m = marks().get('wish_sent', refOf(p, w)); const s = W.said(W.get(w.key), w.day, p); const seen = (p.seen || {})[w.key] || { ch: {} };
    if (m) return { k: 'marked', day: W.dayOf(ms(m.at)), by: m.by, ch: m.note || '' };
    if (s.ours) return { k: 'seen', day: s.ours, ch: seen.ch['us' + s.ours] || '' };
    if (s.theirs) return { k: 'theirs', day: s.theirs, ch: seen.ch['them' + s.theirs] || '' };
    return { k: 'open' };
  };
  const stateText = (st) => (st.k === 'marked' ? `Sent ${dayF(st.day)} by ${st.by}${st.ch ? ' on ' + st.ch : ''}`.replace('on Email', 'by email').replace('on Call', 'by phone') : st.k === 'seen' ? `Already wished on ${dayF(st.day)}${st.ch ? ', ' + st.ch : ''}` : st.k === 'theirs' ? `They wished you on ${dayF(st.day)}${st.ch ? ', ' + st.ch : ''}` : '');
  const optionsOf = (p, w) => {
    const tag = W.tag(w.key, w.day); const d = written().map.get(p.id + '|' + tag); const out = []; const who = p.call || p.name;
    if (d && d.phase === (w.days >= 0 ? 'on' : 'after')) {
      /* only one that remembers something of theirs is called written for them */
      const as = d.from ? `, from ${d.from}` : ''; /* whose words they are: a wish may say “my kids” */
      if (d.warm) out.push({ id: tag + ':c1', label: d.basis ? `Written for ${who}${as}` : `A warm wish by Claude${as}`, text: d.warm, claude: d });
      if (d.short) out.push({ id: tag + ':c2', label: d.basis ? `Written for ${who}${as}, shorter` : `A short wish by Claude${as}`, text: d.short, claude: d });
    }
    W.ready(w.key, { id: p.id, first: p.call, talked: p.talked, days: w.days, day: w.day }).forEach((r) => out.push({ id: tag + ':' + r.id, label: r.label, text: r.text }));
    return out;
  };
  const KIND = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
  const picks = new Map(); /* what is chosen and typed for a person, so a redraw loses nothing: key -> { id, edits } */
  const pickOf = (key) => { if (!picks.has(key)) picks.set(key, { id: null, edits: new Map(), used: '' }); return picks.get(key); };
  const copy = (text) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard')));
  const flash = (b, text) => { const was = b.dataset.was || b.textContent; b.dataset.was = was; b.textContent = text; setTimeout(() => { b.textContent = was; }, 1600); };

  /* The message on its own, large, with every other one for this person written out beside it. It is the same box over the
     same picks, so what is chosen or typed here is there when it closes. */
  const expand = (p, list, how, back) => {
    const d = el('dialog', 'cc-ws-dlg'); const pnl = el('div', 'cc-ws-dpanel'); const hd = el('div', 'cc-ws-dhead'); const who = el('div');
    const h = el('h2', null, p.name); h.id = 'cc-ws-dname'; d.setAttribute('aria-labelledby', h.id); d.dataset.norl = '1'; who.append(h); const sub = [p.title, p.company].filter(Boolean).join(', '); if (sub) who.append(el('span', 'cc-ws-sub', sub));
    hd.append(who, btn('cc-go', 'Close', () => d.close()));
    pnl.append(hd, wishBox(p, list, { ...how, big: true, onSent: () => { d.close(); if (how.onSent) how.onSent(); } })); d.append(pnl);
    d.addEventListener('click', (e) => { e.stopPropagation(); if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); back(); });
    document.body.append(d); d.showModal();
  };
  /* The box: `list` holds the wishes offered (one on the tab, every one in season on a card); `way` is where the list is
     being sent just now, whose button then comes first; `as` is who is sending it; `big` is the expanded one; `slim` is a
     row of the tab, with one button to press and the rest under More (`leave` takes them off the list, `touch` says the
     row has been worked). */
  const wishBox = (p, list, how = {}) => {
    const { card = false, big = false, slim = false, way = '', as = '', onSent, leave, touch } = how;
    const key = p.id + '|' + (card ? 'card' : refOf(p, list[0])); const st = pickOf(key);
    const groups = list.map((w) => ({ w, name: W.get(w.key).name, options: W.from(optionsOf(p, w), as) }));
    if (card && p.draft && p.draft.message) groups.push({ w: null, name: 'Their next message', options: [{ id: 'draft', label: `${KIND[p.draft.kind] || 'Suggested message'}, ${p.draft.channel} from ${p.draft.from}`, text: (p.draft.subject ? `Subject: ${p.draft.subject}\n\n` : '') + str(p.draft.message) }] });
    const all = groups.flatMap((g) => g.options.map((o) => ({ ...o, w: g.w })));
    const cur = () => all.find((o) => o.id === st.id) || all[0];
    const textOf = (o) => (st.edits.has(o.id) ? st.edits.get(o.id) : o.text);
    const box = el('div', big ? 'cc-ws-box cc-ws-big' : 'cc-ws-box');
    const sel = el('select', 'cc-ws-sel'); sel.setAttribute('aria-label', `Message for ${p.name}`);
    groups.forEach((g) => { const host = groups.length > 1 ? el('optgroup') : sel; if (host !== sel) { host.label = g.name; sel.append(host); } g.options.forEach((o) => { const x = el('option', null, o.label); x.value = o.id; host.append(x); }); });
    /* expanded: every message to read at once, each a button that takes it */
    const shelf = new Map(); const opts = el('ul', 'cc-ws-opts');
    if (big) all.forEach((o) => { const li = el('li'); const b = el('button', 'cc-ws-opt'); b.type = 'button'; const t = el('span', null, textOf(o)); b.append(el('b', null, groups.length > 1 && o.w ? `${W.get(o.w.key).name}: ${o.label}` : o.label), t); b.addEventListener('click', () => { st.id = o.id; show(); }); li.append(b); opts.append(li); shelf.set(o.id, { b, t }); });
    const ta = el('textarea', 'cc-ws-ta'); ta.setAttribute('aria-label', `Message for ${p.name}, editable`);
    const size = () => { ta.rows = Math.min(14, Math.max(2, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / (window.innerWidth < 760 ? 34 : 68))), 0))); };
    const acts = el('div', 'cc-ws-acts'); const note = el('p', 'cc-ws-note');
    const body = () => { const t = ta.value.trim(); const m = /^Subject: ([^\n]*)\n+([\s\S]*)$/.exec(t); return m ? { subject: m[1], text: m[2] } : { subject: cur().w ? W.subject(cur().w.key, p.call, cur().w.days, cur().w.day) : '', text: t }; };
    const used = (k) => { st.used = k; if (touch) touch(); };
    const link = (label, href, how, tip) => { const a = el('a', 'cc-go', label); a.href = href(); a.target = '_blank'; a.rel = 'noopener noreferrer'; if (tip) a.title = tip; const fresh = () => { a.href = href(); }; a.addEventListener('mousedown', fresh); a.addEventListener('focus', fresh); a.addEventListener('click', (e) => { e.stopPropagation(); fresh(); used(how); drawActs(); }); return a; };
    const ways = () => {
      const out = [];
      if (p.phone) out.push(['WhatsApp', link('Open in WhatsApp', () => `https://wa.me/${p.phone.digits}?text=${encodeURIComponent(body().text)}`, 'WhatsApp', `Opens WhatsApp for +${p.phone.digits} with the message typed in. You press send.`)]);
      if (p.linkedin) { const b = btn('cc-go', 'Copy and open LinkedIn', () => { copy(body().text).then(() => flash(b, 'Copied')).catch(() => flash(b, 'Press Ctrl-C')); window.open(p.linkedin, '_blank', 'noopener'); used('LinkedIn'); setTimeout(drawActs, 1700); }); b.title = p.linked ? 'Copies the message and opens their profile, where Message is.' : 'Copies the message and opens their profile. You are not connected yet, so LinkedIn may only offer Connect.'; out.push(['LinkedIn', b]); }
      if (p.email) { const a = link('Email', () => { const x = body(); return `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(x.subject)}&body=${encodeURIComponent(x.text)}`; }, 'Email', 'Opens your mail app with the subject and the message.'); a.removeAttribute('target'); out.push(['Email', a]); }
      const first = out.findIndex(([k]) => k === (way || p.channel)); if (first > 0) out.unshift(...out.splice(first, 1));
      return out.map(([, n]) => n);
    };
    const byHand = !p.phone && (way || p.channel) === 'WhatsApp'; /* their place is a WhatsApp chat that cannot be opened from here */
    const also = (t) => note.append(note.childNodes.length ? (/[.!?]\s*$/.test(note.textContent) ? ' ' : '. ') : '', t);
    const extra = el('div', 'cc-ws-acts cc-ws-extra'); const whose = el('p', 'cc-ws-from'); /* a row of the tab: what is under More, and whose words these are */
    const sent = (o, label, cls) => btn(cls, label, () => save(acts, () => marks().set('wish_sent', refOf(p, o.w), st.used || undefined).then(() => { st.used = ''; if (onSent) onSent(); })));
    /* A row of the tab: one button; once it has been pressed, the question whether it went out; the rest under More. */
    const slimActs = (o, every) => {
      const s = stateOf(p, o.w); const can = marks().can('wish_sent') && s.k !== 'marked'; const [first, ...others] = every; first.classList.add('cc-do');
      if (s.k === 'marked') acts.replaceChildren(el('span', 'cc-ws-done', stateText(s)));
      else if (can && st.used) {
        const q = el('span', 'cc-ws-ask', st.used === 'WhatsApp' || st.used === 'Email' || st.used === 'LinkedIn' ? `Did it go out${st.used === 'Email' ? ' by email' : ' on ' + st.used}?` : 'Did it go out?');
        const yes = sent(o, 'Yes, it is sent', 'cc-go cc-do cc-do-first cc-ws-yes');
        acts.replaceChildren(q, yes, btn('cc-go', 'Not yet', () => { st.used = ''; drawActs(); const b = acts.querySelector('.cc-do'); if (b) b.focus({ preventScroll: true }); }));
      } else {
        const all = btn('cc-go cc-soft', 'All messages', () => expand(p, list, { way, as, onSent }, () => { if (box.isConnected) show(); else document.dispatchEvent(new CustomEvent('cc-wishes')); }));
        all.title = 'Open it large, with every other message for them written out beside it'; all.setAttribute('aria-haspopup', 'dialog');
        const m = btn('cc-go cc-soft', 'More', () => { st.more = !st.more; drawActs(); acts.querySelector('.cc-ws-more').focus({ preventScroll: true }); }); m.classList.add('cc-ws-more'); m.setAttribute('aria-expanded', String(Boolean(st.more)));
        acts.replaceChildren(first, all, m);
      }
      extra.replaceChildren(...others); extra.hidden = !st.more || s.k === 'marked' || (can && Boolean(st.used));
      if (can) { const b = sent(o, 'Mark sent', 'cc-go'); b.title = 'Tick them off for everyone, without opening a chat. A message on LinkedIn, WhatsApp or email that the bot reads is ticked off by itself, usually within the hour.'; extra.append(b); }
      if (leave) extra.append(leave());
      whose.textContent = o.claude ? o.label : `Ready wording: ${o.label}`;
    };
    function drawActs() {
      const o = cur(); const cp = btn('cc-go', 'Copy', (b) => copy(body().text).then(() => { flash(b, 'Copied'); if (byHand) { used('WhatsApp'); setTimeout(drawActs, 1700); } }).catch(() => flash(b, 'Press Ctrl-C')));
      const every = byHand ? [cp, ...ways()] : [...ways(), cp];
      if (slim) slimActs(o, every); else acts.replaceChildren(...every);
      if (o.w && !slim) {
        const s = stateOf(p, o.w);
        if (s.k === 'marked') { acts.append(el('span', 'cc-ws-done', stateText(s))); if (marks().can('wish_sent')) acts.append(btn('cc-ws-link', 'Undo', (b) => save(b, () => marks().clear('wish_sent', refOf(p, o.w))))); }
        else if (marks().can('wish_sent')) { const b = sent(o, 'Mark sent', 'cc-go cc-ws-mark' + (st.used ? ' cc-ws-hot' : '')); b.title = 'Tick them off for everyone. A message on LinkedIn, WhatsApp or email that the bot reads is ticked off by itself, usually within the hour.'; acts.append(b); }
      }
      note.replaceChildren();
      if (o.claude) note.append(o.claude.basis && o.claude.about === 'role' ? 'Nothing personal is on record with them yet, so it goes by where they work.' : o.claude.basis ? `From your conversations: ${o.claude.basis}` : 'Nothing on record with them suits a wish, so this one is plain.');
      else if (o.id === 'draft') note.append('Their suggested message, not a wish. It is written out in full further down, with what it rests on.');
      else if (card && !all.some((x) => x.claude) && o.w) { const ask = [...document.querySelectorAll('dialog.cc-fd-dlg[open] .cc-ask-brief button')].find((x) => x.textContent.trim() === o.w.label); if (ask) note.append('Ready for anyone. ', btn('cc-ws-link', 'Have Claude write one from your last conversation', () => { ask.scrollIntoView({ block: 'center' }); ask.click(); })); }
      const other = as && !o.claude ? (all.find((x) => x.claude && x.claude.from && x.claude.from !== as) || {}).claude : null; if (other) also(`Claude wrote theirs from ${other.from}, so it is further down the menu.`);
      if (p.noCode && !p.phone) also(`Their phone number in Zoho has no country code, so WhatsApp cannot open it.${byHand ? ' Copy the message into your chat with them.' : ''}`);
      else if (byHand) also('Zoho has no phone number for them, so copy the message into your WhatsApp chat with them.');
      note.hidden = !note.childNodes.length;
    }
    /* `on` is the button that was pressed, or the row of them: nothing is pressed twice while it is saved */
    const save = (on, run) => { const off = (v) => (on.matches('button') ? [on] : [...on.querySelectorAll('button'), ...extra.querySelectorAll('button')]).forEach((b) => { b.disabled = v; }); off(true); const old = acts.querySelector('.cc-ws-err'); if (old) old.remove(); Promise.resolve().then(run).then(() => { if (box.isConnected) drawActs(); }).catch((err) => { off(false); acts.append(el('span', 'cc-ws-err', (err && err.message) || 'That could not be saved.')); }); };
    const show = () => { const o = cur(); sel.value = o.id; ta.value = textOf(o); shelf.forEach((x, id) => { x.b.setAttribute('aria-pressed', String(id === o.id)); }); size(); drawActs(); };
    sel.addEventListener('change', (e) => { e.stopPropagation(); st.id = sel.value; show(); });
    ta.addEventListener('input', () => { if (touch) touch(); const o = cur(); if (ta.value === o.text) st.edits.delete(o.id); else st.edits.set(o.id, ta.value); if (shelf.has(o.id)) shelf.get(o.id).t.textContent = ta.value; size(); });
    if (big) { const side = el('div', 'cc-ws-side'); side.append(el('h3', null, 'Every message for them'), opts); const main = el('div', 'cc-ws-main'); main.append(ta, acts, note); box.append(main, side); show(); return box; }
    if (slim) { box.append(whose, ta, acts, extra, note); show(); return box; }
    const top = el('div', 'cc-ws-top'); const ex = btn('cc-go cc-ws-exp', 'Expand', () => expand(p, list, how, () => { if (box.isConnected) { show(); ex.focus({ preventScroll: true }); } else document.dispatchEvent(new CustomEvent('cc-wishes')); }));
    ex.title = 'Open it large, with every other message for them written out beside it'; ex.setAttribute('aria-haspopup', 'dialog'); top.append(sel, ex);
    box.append(top, ta, acts, note); show();
    return box;
  };

  /* ---------- the line at the top of a contact card and of a suggested message ---------- */
  const open = new Set();
  const strip = (p) => {
    const list = W.dueFor(p, Date.now()); if (!list.length) return null;
    /* the one still to be sent, and one that is ahead before one whose day has passed */
    const open1 = list.filter((x) => !['marked', 'seen'].includes(stateOf(p, x).k)); const w = open1.find((x) => x.days >= 0) || open1[0] || list[0]; const s = stateOf(p, w);
    const d = el('details', 'cc-ws-strip'); d.dataset.wsZid = p.id; d.dataset.norl = '1'; d.open = open.has(p.id);
    d.addEventListener('click', (e) => e.stopPropagation());
    const sm = el('summary'); sm.append(el('b', null, `Send ${W.get(w.key).a}`));
    const t = stateText(s) || (w.days > 1 ? `${W.get(w.key).name} is in ${w.days} days` : w.days === 1 ? 'Tomorrow' : w.days === 0 ? 'Today' : `${W.get(w.key).name} was ${w.days === -1 ? 'yesterday' : -w.days + ' days ago'}`);
    sm.append(' ', el('span', 'cc-ws-state cc-ws-s-' + s.k, t)); d.append(sm);
    const fill = () => { if (d.open && !d.querySelector('.cc-ws-box')) d.append(wishBox(p, [w, ...list.filter((x) => x !== w)], { card: true })); };
    d.addEventListener('toggle', () => { if (d.open) open.add(p.id); else open.delete(p.id); fill(); });
    fill();
    return d;
  };
  const mount = () => {
    if (partial()) return; /* a login with part of the data holds none of this */
    const pnl = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-panel'); const head = pnl && pnl.querySelector('.cc-fd-head');
    if (head && !head.dataset.ws) {
      const a = head.querySelector('a[href*="/Contacts/"]'); const m = a && /\/Contacts\/(\d+)/.exec(a.getAttribute('href') || ''); const p = m && people().get(m[1]);
      if (p || people().size) head.dataset.ws = '1';
      const s = p && strip(p); if (s) head.after(s);
    }
    document.querySelectorAll('textarea.cc-ft-ta[data-zid]:not([data-ws]), textarea.cc-fu-ta[data-zid]:not([data-ws])').forEach((ta) => {
      if (ta.closest('dialog.cc-fd-dlg') || !ta.parentElement) return; /* the card has its own, at its top */
      const p = people().get(str(ta.dataset.zid)); if (!p) { if (people().size) ta.dataset.ws = '1'; return; }
      ta.dataset.ws = '1'; const s = strip(p); if (s) ta.parentElement.prepend(s);
    });
    /* a row whose message is not written yet: the wish can go out all the same */
    document.querySelectorAll('.cc-ask-slot[data-write-zid]:not([data-write-again]):not([data-ws])').forEach((slot) => {
      if (slot.closest('dialog.cc-fd-dlg') || !slot.parentElement) return;
      const p = people().get(str(slot.dataset.writeZid)); if (!p) { if (people().size) slot.dataset.ws = '1'; return; }
      slot.dataset.ws = '1'; if (slot.parentElement.querySelector('.cc-ws-strip')) return; const s = strip(p); if (s) slot.parentElement.prepend(s);
    });
  };
  const restrip = () => document.querySelectorAll('details.cc-ws-strip[data-ws-zid]').forEach((d) => {
    if (d.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
    const p = people().get(d.dataset.wsZid); const s = p && strip(p); if (s) d.replaceWith(s); else d.remove();
  });

  /* ---------- the tab ---------- */
  const view = { key: null, q: '', by: '', own: '', also: false, shown: new Map(), add: '', whole: false, far: false, tens: new Map() };
  const root = () => document.getElementById('ws-root');
  /* the day an occasion is next on; for someone's birthday, their own */
  const wishFor = (key, p, today) => { const n = W.next(W.get(key), today, p && p.bday); return n ? { key, label: W.get(key).label, day: n.day, days: n.days } : null; };
  const listOf = (key, today) => {
    const o = W.get(key); const base = key === 'birthday' ? null : wishFor(key, null, today); const out = { todo: [], done: [], off: [], later: 0, w: base };
    if (!o || (key !== 'birthday' && !base)) return out;
    people().forEach((p) => {
      if (p.off && p.off.has(key) && !p.staff && !p.dnc) { out.off.push(p); return; }
      if (!W.listed(o, p)) return;
      const w = base || wishFor(key, p, today); if (!w) return;
      if (key === 'birthday' && w.days > AHEAD) { out.later += 1; return; }
      const s = stateOf(p, w); const row = { p, w, s };
      if (s.k === 'marked' || s.k === 'seen') out.done.push(row); else out.todo.push(row);
    });
    return out;
  };
  const BDAY = [{ k: 'past', name: 'Just passed', t: (d) => d < 0 }, { k: 'today', name: 'Today', t: (d) => d === 0 }, { k: 'week', name: 'In the next 7 days', t: (d) => d > 0 && d <= 7 }, { k: 'later', name: `Up to ${AHEAD} days ahead`, t: (d) => d > 7 }];
  const grouped = (key, rows) => {
    if (key === 'birthday') return BDAY.map((g) => ({ ...g, rows: rows.filter((r) => g.t(r.w.days)).sort((a, b) => a.w.days - b.w.days || W.order(a.p, b.p)) })).filter((g) => g.rows.length);
    return W.GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => W.groupOf(r.p, r.s.k === 'theirs') === g.k).sort((a, b) => W.order(a.p, b.p)) })).filter((g) => g.rows.length);
  };
  const NO = 'none'; /* the button for those there is no way to message yet */
  const WAY = [['WhatsApp', 'WhatsApp'], ['LinkedIn', 'LinkedIn'], ['Email', 'Email'], [NO, 'Cannot message yet']];
  const placeKey = (p) => W.placeOf(p) || NO;
  const byWay = (p) => !view.by || placeKey(p) === view.by || (view.also && Boolean(W.WAYS[view.by]) && W.WAYS[view.by](p));
  /* whose it is counts on LinkedIn, where it goes out from somebody's own account */
  const own = () => (view.by === 'LinkedIn' ? view.own : '');
  const mine = (p) => !own() || W.ownerOf(p) === own();
  const matches = (p) => { const q = view.q.trim().toLowerCase(); return (!q || `${p.name} ${p.company || ''} ${p.title || ''}`.toLowerCase().includes(q)) && byWay(p) && mine(p); };
  const whenText = (key, w) => (w.days === 0 ? 'today' : w.days === 1 ? 'tomorrow' : w.days < 0 ? (w.days === -1 ? 'yesterday' : `${-w.days} days ago`) : `${W.get(key).about ? 'about ' : ''}${dayF(w.day)}`);
  const nameBtn = (p) => { const b = btn('cc-ws-name', p.name, () => { if (window.CC_BRIEF) window.CC_BRIEF(p.id); }); b.dataset.norl = '1'; b.title = 'Open their card'; return b; };
  const lastText = (p) => (p.last ? `Last contact ${new Date(p.last.at).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', ...(W.dayOf(ms(p.last.at)).slice(0, 4) === W.dayOf(Date.now()).slice(0, 4) ? {} : { year: 'numeric' }) })}${p.last.ch ? (/^a /.test(p.last.ch) ? `, ${p.last.ch}` : ` on ${p.last.ch}`).replace('on Email', 'by email') : ''}${p.last.by ? ` (${p.last.by})` : ''}` : p.talked ? 'You have met' : 'No conversation on record');
  const whyOn = (key, p) => {
    const o = W.get(key);
    if (key === 'birthday') return p.bdayFrom.from === 'zoho' ? `Birthday ${dayF('2024-' + p.bday)}, from Zoho` : `Birthday ${p.bdayFrom.from === 'late' ? 'just before' : 'about'} ${dayF('2024-' + p.bday)}: you wished them on ${new Date(p.bdayFrom.day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })}`;
    if (p.on && p.on.has(key)) return 'Added by the team';
    if (o.who !== 'shared') return '';
    const s = p.seen[key]; return s && s.them.length ? `They wished you a happy ${o.name} before` : s ? `You wished them a happy ${o.name} before` : 'It is a public holiday where they are';
  };
  /* Somebody taken off an occasion's list, or put back on it: for everyone, this year and later. */
  const mark = (b, run) => { b.disabled = true; run().catch((err) => { b.disabled = false; b.after(el('span', 'cc-ws-err', (err && err.message) || 'That could not be saved.')); }); };
  const leaveBtn = (key, p) => { const b = btn('cc-go', 'Leave out', () => { touch(); mark(b, () => marks().set('wish_off', `${p.id}|${key}`)); }); b.title = `Take them off the ${W.get(key).name} list for everyone, this year and later. It can be put back at the foot of the list.`; return b; };
  const undoBtn = (r) => { const b = btn('cc-ws-link', 'Undo', () => mark(b, () => marks().clear('wish_sent', refOf(r.p, r.w)))); return b; };
  const rowOf = (key, r, i) => {
    const li = el('li', 'cc-ws-row'); li.dataset.i = String(i); const who = el('div', 'cc-ws-who'); who.append(nameBtn(r.p));
    const line = (cls, text) => { if (text) who.append(el('span', cls, text)); };
    line('cc-ws-sub', [r.p.title, r.p.company].filter(Boolean).join(', '));
    line('cc-ws-sub', [r.p.priority ? 'Priority ' + r.p.priority : '', r.p.owner ? 'Assigned to ' + r.p.owner : ''].filter(Boolean).join(' · '));
    line('cc-ws-sub', lastText(r.p));
    line('cc-ws-sub', placeKey(r.p) === NO ? (!r.p.linkedin ? 'Zoho has no LinkedIn profile for them' : r.p.li === 'Requested' ? 'LinkedIn request not accepted yet' : 'Not connected on LinkedIn yet') : (view.by || r.p.channel) === 'LinkedIn' ? W.connection(r.p) : '');
    if (r.p.byName) line('cc-ws-sub', 'LinkedIn profile found by name, not in Zoho');
    if (r.s.k === 'theirs') line('cc-ws-theirs', stateText(r.s));
    if (key === 'birthday') line('cc-ws-when', r.w.days === 0 ? 'Today' : r.w.days < 0 ? whenText(key, r.w) : `${dayLong(r.w.day)}, in ${r.w.days} ${r.w.days === 1 ? 'day' : 'days'}`);
    line('cc-ws-sub', whyOn(key, r.p));
    li.append(who, wishBox(r.p, [r.w], { slim: true, way: view.by, as: own() === '-' ? '' : own(), touch, onSent: () => { touch(); view.focus = i; }, leave: marks().can('wish_off') ? () => leaveBtn(key, r.p) : null }));
    return li;
  };
  /* one of the ten that is settled: a line, so the ten shorten as they are worked */
  const doneRow = (r, off) => {
    const li = el('li', 'cc-ws-row cc-ws-rowdone'); const who = el('div', 'cc-ws-who'); who.append(nameBtn(r.p)); const box = el('div', 'cc-ws-donebox');
    box.append(el('span', 'cc-ws-done', off ? 'Left out' : stateText(r.s))); if (!off && r.s.k === 'marked' && marks().can('wish_sent')) box.append(undoBtn(r));
    li.append(who, box); return li;
  };
  const GID = { answer: 'ws-g-answer', 1: 'ws-g-1', 99: 'ws-g-99', 3: 'ws-g-3', rest: 'ws-g-rest', past: 'ws-g-past', today: 'ws-g-today', week: 'ws-g-week', later: 'ws-g-later' }; /* the list beside the page (rail.js) names them */
  const section = (key, g, from) => {
    const sec = el('section', 'cc-ws-group'); sec.id = GID[g.k]; const n = Math.min(g.rows.length, view.shown.get(g.k) || PAGE);
    const h = el('h3', null, g.name); h.append(' ', el('span', 'cc-ws-n', num(g.rows.length))); sec.append(h);
    const ul = el('ul', 'cc-ws-list'); g.rows.slice(0, n).forEach((r, i) => ul.append(rowOf(key, r, from + i))); sec.append(ul);
    if (n < g.rows.length) sec.append(btn('cc-go', `Show ${Math.min(PAGE, g.rows.length - n)} more of ${num(g.rows.length - n)}`, () => { view.shown.set(g.k, n + PAGE); draw(); }));
    return { sec, n };
  };
  /* ---------- ten at a time ----------
     The ten for one choice of occasion and filter. They are picked again on every redraw until one of them has been
     worked (the ticks and the history may still be arriving); from then on they stand, and whoever is settled shows as
     settled. `passed` holds those skipped with "the next ten", who come back once everyone else has had a turn. */
  let ten = null;
  function touch() { if (ten) ten.worked = true; }
  const tenOf = (sig, rows) => {
    if (!view.tens.has(sig)) view.tens.set(sig, { ids: [], worked: false, passed: new Set() });
    ten = view.tens.get(sig);
    if (!ten.worked) {
      let left = rows.filter((r) => !ten.passed.has(r.p.id)); if (!left.length && ten.passed.size) { ten.passed.clear(); left = rows; }
      ten.ids = left.slice(0, TEN).map((r) => r.p.id);
    }
    return ten;
  };
  const tenSection = (key, L, rows, sig) => {
    const t = tenOf(sig, rows); const open = new Map(rows.map((r) => [r.p.id, r])); const done = new Map(L.done.map((r) => [r.p.id, r])); const off = new Map(L.off.map((p) => [p.id, p]));
    const list = t.ids.map((id) => ({ id, row: open.get(id) || null, done: done.get(id) || null, off: off.get(id) || null })).filter((x) => x.row || x.done || x.off);
    const sec = el('section', 'cc-ws-ten'); sec.id = 'ws-next'; if (!list.length) return sec;
    const n = list.filter((x) => !x.row).length; const all = n === list.length;
    const head = el('div', 'cc-ws-tenhead'); const h = el('h3', null, all ? `${list.length === 1 ? 'Done' : `All ${list.length} done`}` : list.length === TEN ? 'The next ten' : `The last ${list.length}`); h.setAttribute('aria-live', 'polite');
    const bar1 = el('span', 'cc-done-bar'); bar1.setAttribute('aria-hidden', 'true'); const fill = el('i'); fill.style.width = `${Math.round((100 * n) / list.length)}%`; bar1.append(fill);
    head.append(h, el('span', 'cc-ws-sub', `${n} of ${list.length} done`), bar1); sec.append(head);
    const ul = el('ul', 'cc-ws-list'); let i = 0;
    list.forEach((x) => ul.append(x.row ? rowOf(key, x.row, i++) : doneRow(x.done || { p: x.off, s: {} }, !x.done)));
    const now = ul.querySelector('.cc-ws-row:not(.cc-ws-rowdone)'); if (now) now.classList.add('cc-ws-now'); /* the one to start with */
    sec.append(ul);
    const more = rows.filter((r) => !t.ids.includes(r.p.id)).length;
    if (more) {
      const b = btn(all ? 'cc-go cc-do cc-do-first' : 'cc-go', all ? `Show the next ${Math.min(TEN, more)}` : `Pass these over and show the next ${Math.min(TEN, more)}`, () => { t.ids.forEach((id) => { if (open.has(id)) t.passed.add(id); }); t.worked = false; draw(); const top = document.getElementById('ws-next'); if (top) top.scrollIntoView({ block: 'start' }); });
      const foot = el('div', 'cc-ws-tenfoot'); foot.append(b, el('span', 'cc-ws-sub', all ? '' : `${people1(more)} after these.`)); sec.append(foot);
    }
    return sec;
  };
  const adder = (key, L) => {
    const box = el('div', 'cc-ws-add'); const inp = el('input', 'cc-ws-in'); inp.type = 'search'; inp.placeholder = `Add someone to ${W.get(key).name}`; inp.setAttribute('aria-label', inp.placeholder); inp.value = view.add;
    const res = el('ul', 'cc-ws-found'); const have = new Set([...L.todo, ...L.done].map((r) => r.p.id));
    const find = () => {
      const q = view.add.trim().toLowerCase(); res.replaceChildren(); if (q.length < 2) return;
      const hit = [...people().values()].filter((p) => !p.staff && !p.dnc && `${p.name} ${p.company || ''}`.toLowerCase().includes(q)).sort((a, b) => W.order(a, b)).slice(0, 6);
      hit.forEach((p) => { const li = el('li'); if (have.has(p.id)) li.append(el('span', null, `${p.name}${p.company ? ', ' + p.company : ''}`), el('span', 'cc-ws-sub', 'on the list')); else { const b = btn('cc-ws-link', `${p.name}${p.company ? ', ' + p.company : ''}`, () => { b.disabled = true; marks().set('wish_on', `${p.id}|${key}`).then(() => { view.add = ''; draw(); }).catch((err) => { b.disabled = false; b.after(el('span', 'cc-ws-err', (err && err.message) || 'That could not be saved.')); }); }); li.append(b); } res.append(li); });
      if (!hit.length) res.append(el('li', 'cc-ws-sub', 'Nobody in Zoho by that name.'));
    };
    inp.addEventListener('input', () => { view.add = inp.value; find(); }); find(); box.append(inp, res); return box;
  };
  const RULE = {
    everyone: 'Everyone at Priority 1, 99 or 3, and everyone else you have talked with. Priority 9, 11 and 33 and Do Not Contact are left out.',
    us: 'The same people as for Christmas, without those Zoho or their phone number places outside the United States.',
    shared: 'Only people who have exchanged this wish with you before, people in a country where the day is a public holiday, and anyone the team adds. Nobody is ever picked by their name.',
    birthday: 'Birthdays come from the Birthday field in Zoho, and from the days you wished someone a happy birthday before. Fill in Birthday on a contact in Zoho and they appear here within the hour.',
  };
  /* The occasion the tab opens on: the nearest one still ahead that can be wished already; else one whose day has just
     passed; else the next there is. */
  const auto = () => {
    const c = W.coming(Date.now()).filter((x) => x.days != null); const now = c.filter((x) => W.inSeason(W.get(x.key), x.days));
    return (now.find((x) => x.days >= 0) || now[now.length - 1] || c.find((x) => x.days >= 0) || c[0] || { key: 'new_year' }).key;
  };
  let pending = false;
  const typing = () => { const a = document.activeElement; const r = root(); return Boolean(r && a && r.contains(a) && /^(?:TEXTAREA|SELECT)$/.test(a.tagName)); };
  function draw() {
    const r = root(); if (!r) return;
    if (typing()) { pending = true; return; }
    pending = false; const hadQ = document.activeElement && document.activeElement.classList.contains('cc-ws-q');
    if (partial()) { r.replaceChildren(el('p', 'cc-ws-note', 'This list is not part of your data.')); return; }
    const today = W.dayOf(Date.now()); const key = view.key || auto(); const o = W.get(key);
    const top = el('div', 'cc-card cc-ws-topcard'); top.id = 'ws-top'; const hd = el('div', 'cc-card-head'); hd.append(el('h2', null, 'Wishes'));
    const bar = el('div', 'cc-ws-bar'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Occasion');
    const chip = (k, name, sub) => { const b = btn('cc-chip', name, () => { view.key = k; view.shown.clear(); view.add = ''; draw(); }); b.setAttribute('aria-pressed', String(k === key)); if (sub) b.append(' ', el('span', 'cc-ws-chipn', sub)); return b; };
    /* what is near stands in the row: ahead first, then a day that has just passed, then birthdays; the rest of the year is one button away */
    const c = W.coming(Date.now()); const dated = c.filter((x) => x.days != null); const bd = listOf('birthday', today);
    const ahead = dated.filter((x) => x.days >= 0); const near = ahead.filter((x, i) => i === 0 || x.days <= AHEAD); const far = ahead.filter((x) => !near.includes(x));
    const put = (x) => bar.append(chip(x.key, x.name, whenText(x.key, x)));
    near.forEach(put); dated.filter((x) => x.days < 0).forEach(put); bar.append(chip('birthday', 'Birthdays', bd.todo.length ? `${bd.todo.length} soon` : 'none soon'));
    if (view.far || far.some((x) => x.key === key)) far.forEach(put);
    else if (far.length) { const b = btn('cc-go cc-soft', `Later in the year (${far.length})`, () => { view.far = true; draw(); }); b.title = far.map((x) => x.name).join(', '); bar.append(b); }
    const gone = c.filter((x) => x.days == null); top.append(hd, bar);
    if (gone.length) top.append(el('p', 'cc-ws-note', `${gone.map((x) => x.name).join(', ')}: the next day is not in the calendar yet. It follows the moon; ask for it to be added.`));

    const L = key === 'birthday' ? bd : listOf(key, today); const card = el('div', 'cc-card'); const h = el('div', 'cc-card-head');
    const title = key === 'birthday' ? 'Birthdays' : `${o.name}, ${o.about ? 'about ' : ''}${dayLong(L.w ? L.w.day : today)}`;
    const there = (k) => L.todo.filter((x) => placeKey(x.p) === k).length; const stuck = there(NO); const can = L.todo.length - stuck; const reach = view.by === NO || view.q.trim() ? L.todo : L.todo.filter((x) => placeKey(x.p) !== NO); /* looking for someone by name finds them either way */
    const days = L.w ? L.w.days : 0; const when = key === 'birthday' ? '' : days > 1 ? `In ${days} days. ` : days === 1 ? 'Tomorrow. ' : days === 0 ? 'Today. ' : `${days === -1 ? 'Yesterday' : `${-days} days ago`}. `;
    h.append(el('h2', null, title), el('p', null, `${when}${people1(can)} you can wish, best first${L.done.length ? `; ${num(L.done.length)} already wished` : ''}${stuck ? `. ${num(stuck)} more have no way to be messaged yet` : ''}${L.later ? `. ${num(L.later)} more birthdays later in the year` : ''}.`));
    card.append(h);
    const tools = el('div', 'cc-ws-tools'); const q = el('input', 'cc-ws-in cc-ws-q'); q.type = 'search'; q.placeholder = 'Find someone on this list'; q.setAttribute('aria-label', q.placeholder); q.value = view.q; let wait = null;
    q.addEventListener('input', () => { view.q = q.value; clearTimeout(wait); wait = setTimeout(draw, 180); });
    /* a row of buttons of which one is pressed; the cursor stays on it when the list is drawn again */
    const pick = (id, name, now, list, take) => {
      const set = el('div', 'cc-ws-bar'); set.id = id; set.setAttribute('role', 'group'); set.setAttribute('aria-label', name); set.append(el('span', 'cc-ws-sub', name));
      list.forEach(([k, label, n]) => { const x = btn('cc-chip', label, () => { take(k); view.shown.clear(); draw(); const f = document.querySelector(`#${id} [aria-pressed="true"]`); if (f) f.focus({ preventScroll: true }); }); x.setAttribute('aria-pressed', String(now === k)); x.append(' ', el('span', 'cc-ws-chipn', num(n))); set.append(x); });
      return set;
    };
    tools.append(pick('ws-ways', 'Message them on', view.by, [['', 'Any', can], ...WAY.map(([k, name]) => [k, name, there(k)]).filter(([k, , n]) => k !== NO || n || view.by === NO)], (k) => { view.by = k; view.also = false; }), q); card.append(tools);
    if (view.by === 'LinkedIn') { const l = L.todo.filter((x) => byWay(x.p)).map((x) => x.p); card.append(pick('ws-own', 'Assigned to', view.own, [['', 'Everyone', l.length], ...W.owners(l).map((x) => [x.k, x.name, x.n])], (k) => { view.own = k; })); }
    if (view.by) {
      const more = view.by === NO ? 0 : L.todo.filter((x) => placeKey(x.p) !== view.by && W.WAYS[view.by](x.p) && mine(x.p)).length; const one = more === 1;
      const has = { WhatsApp: `${one ? 'has' : 'have'} a phone number in Zoho`, LinkedIn: `${one ? 'is' : 'are'} connected with you on LinkedIn too`, Email: `${one ? 'has' : 'have'} an email address in Zoho` }[view.by];
      const say = el('p', 'cc-ws-note', { WhatsApp: 'The people you last wrote with on WhatsApp, or have met and have a number for', LinkedIn: 'The people you last wrote with on LinkedIn, and connections you have never written with', Email: 'The people you last wrote with by email, or can only reach there', [NO]: 'LinkedIn only lets you message connections, and Zoho has no email address for these people. They move over once either changes' }[view.by]);
      if (more) say.append(view.also ? `, and ${num(more)} more who ${has}. ` : `. ${num(more)} more ${has}. `, btn('cc-ws-link', view.also ? 'Leave those out' : 'Show them too', () => { view.also = !view.also; view.shown.clear(); draw(); })); else say.append('.');
      card.append(say);
    }
    const groups = grouped(key, reach.filter((x) => matches(x.p))); const rows = groups.flatMap((g) => g.rows);
    const sig = [key, view.by, view.own, view.also ? 1 : 0, view.q.trim().toLowerCase()].join('|'); let at = 0;
    const tens = tenSection(key, L, rows, sig); /* those already settled stay on show until the next ten */
    if (view.whole) groups.forEach((g) => { const x = section(key, g, at); at += x.n; card.append(x.sec); }); else if (tens.childNodes.length) card.append(tens);
    if (!rows.length && (view.whole || !tens.childNodes.length)) card.append(el('p', 'cc-ws-note', L.todo.length ? (view.by || view.q ? 'Nobody on this list matches.' : 'Nobody left on it can be messaged yet.') : key === 'birthday' ? `No birthday in the next ${AHEAD} days.` : L.done.length ? 'Everyone on this list has been wished.' : 'Nobody is on this list yet.'));
    if (rows.length > TEN || view.whole) { const b = btn('cc-go', view.whole ? 'Back to ten at a time' : `Show the whole list (${num(rows.length)})`, () => { view.whole = !view.whole; view.shown.clear(); draw(); }); const w = el('p', 'cc-ws-whole'); w.append(b); card.append(w); }
    const fold = (id, name, list, line) => { if (!list.length) return; const d = el('details', 'cc-ws-fold'); d.dataset.fold = id; d.id = id === 'fDone' ? 'ws-done' : 'ws-off'; d.open = Boolean(view[id]); d.addEventListener('toggle', () => { view[id] = d.open; }); d.append(el('summary', null, `${name} (${num(list.length)})`)); const ul = el('ul', 'cc-ws-lines'); list.slice(0, 400).forEach((x) => ul.append(line(x))); d.append(ul); card.append(d); };
    fold('fDone', 'Already wished', L.done.filter((x) => matches(x.p)).sort((a, b) => b.s.day.localeCompare(a.s.day) || W.order(a.p, b.p)), (x) => { const li = el('li'); li.append(nameBtn(x.p), el('span', 'cc-ws-sub', stateText(x.s))); if (x.s.k === 'marked' && marks().can('wish_sent')) li.append(undoBtn(x)); return li; });
    fold('fOff', 'Left out by the team', L.off.filter(matches), (p) => { const li = el('li'); li.append(nameBtn(p)); if (marks().can('wish_off')) { const b = btn('cc-ws-link', 'Put back', () => mark(b, () => marks().clear('wish_off', `${p.id}|${key}`))); li.append(b); } return li; });
    if (marks().can('wish_on') && key !== 'birthday') card.append(adder(key, L));
    const run = written().run; const how = el('details', 'cc-ws-fold cc-ws-how'); how.open = Boolean(view.how); how.addEventListener('toggle', () => { view.how = how.open; }); how.append(el('summary', null, 'Who is on this list, and how it works'));
    const theirs = L.todo.filter((x) => x.s.k === 'theirs').length; const pers = view.how ? L.todo.filter((x) => optionsOf(x.p, x.w).some((y) => y.claude && y.claude.basis && y.claude.about !== 'role')).length : 0;
    [RULE[o.who],
      `In order: ${theirs ? `${num(theirs)} who wished you first, then ` : 'those who wished you first, then '}Priority 1, 99 and 3, then everyone else; the latest contact first in each.${pers ? ` ${num(pers)} have a message with something personal from your conversations.` : ''}`,
      `Nothing is sent from here: it opens in WhatsApp, LinkedIn or your mail app, and you press send. Who has been wished is read from LinkedIn, WhatsApp and email each hour, and from the ticks made here.${run ? ` Claude last wrote personal wishes on ${dayF(W.dayOf(ms(run.at)))}.` : ''}`,
    ].forEach((t) => how.append(el('p', 'cc-ws-note', t)));
    card.append(how);
    r.replaceChildren(top, card);
    if (hadQ) { const f = r.querySelector('.cc-ws-q'); if (f) { f.focus({ preventScroll: true }); f.setSelectionRange(f.value.length, f.value.length); } }
    /* the next one in line takes the cursor: the row that moved up into the place of the one just settled */
    if (view.focus != null) { const n = r.querySelector(`.cc-ws-row[data-i="${view.focus}"] .cc-ws-acts > *`) || r.querySelector('.cc-ws-tenfoot .cc-go'); view.focus = null; if (n) n.focus({ preventScroll: true }); }
  }

  /* ---------- start ---------- */
  let queued = false;
  const queue = () => { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(() => { queued = false; try { mount(); } catch (err) { /* the card and the draft stand on their own */ } }); };
  window.CC_WISHES = { way: (zid) => people().get(str(zid)) || null, due: (zid) => { const p = people().get(str(zid)); return p ? W.dueFor(p, Date.now()) : []; }, bday: (zid) => { const p = people().get(str(zid)); return p ? p.bday : null; }, open: (key) => { view.key = key || null; if (typeof dash.showTab === 'function') dash.showTab(TAB); draw(); } };
  const start = () => {
    dash.onData(draw, TAB);
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); queue();
    document.addEventListener('cc-wishes', () => { if (root() && root().childNodes.length) draw(); restrip(); });
    document.addEventListener('focusout', () => { if (pending) setTimeout(() => { if (pending && !typing()) draw(); }, 0); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
