/* Meetings today and coming up (Shruti, Dec 9, 2026 Sales Engine call: one place on the dashboard to see what is
   booked, so nobody has to go back to the calendar, with each name opening what to talk about). Public site only.

   What: every meeting from the start of today (Central time) through the next AHEAD_DAYS = 7 days that the page can
   tie to a Zoho contact, one row per person per meeting, grouped by day:
     - a Zoho Meeting linked to a contact (dataset `meetings`), whoever they are;
     - an uncancelled meeting on a team Outlook calendar: dataset `cal_all`, worked out at each build from the Chief
       of Staff feed for everyone (scripts/feed_derive.mjs; Hemang, Dec 10, 2026, after a Founder Network client and a
       partner the bot had not linked to his Contact were both missing), and the older `b2b_cal` for B2B partners.
   The same meeting seen in both (same person, starts within 15 minutes) is one row naming both sources. A meeting
   earlier today stays on the list, marked, until the day ends. Someone on a team calendar who is not a Zoho Contact
   gets a row by name marked Not in Zoho (more than three such people on one meeting are one row with their count).
   An internal call with an outside guest says so and names who is joining; a recurring call is marked. Chips:
   Everyone, B2B partners, Founder Network, Not in Zoho.
   The name opens the person's brief, where the next step, the meeting brief and Ask Claude are; the icons
   beside it (rowlinks.js) open LinkedIn and Zoho. Times are Central, with India time in the tooltip.
   A person with a written meeting brief (dataset `meet_briefs`, shown by meetbrief.js) has a Meeting brief button on
   the row: it opens the three-minute brief under the row, and Open the full brief there goes to the person's brief.
   Not seen: a Zoho Meeting with nobody linked, a meeting whose only guests the bot labels personal, and one booked
   through the other side's calendar link until it reaches a team calendar. The card says so.
   Mounts first on B2B Today, under the training playbook link. Read-only. */
(() => {
  if (window.CC_UPCOMING || !window.dash) return;
  window.CC_UPCOMING = true;

  const AHEAD_DAYS = 7;
  const MERGE_MS = 15 * 60 * 1000;
  const CT = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; } catch (err) { return null; } };
  const ctDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: CT });
  const dayMs = (s) => Date.parse(s + 'T12:00:00Z');
  const addDays = (s, n) => new Date(dayMs(s) + n * 864e5).toISOString().slice(0, 10);
  const timeF = (t, tz) => new Date(t).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const dayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const intF = (n) => Number(n).toLocaleString('en-US');
  const scrub = (t) => String(t || '').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();

  /* Collapsed on every visit (Hemang, Dec 9, 2026): the card is first on the tab and ran to a full screen. The title
     and the count line stay; Show the meetings opens the list, and it stays as chosen for the visit. */
  const st = { seg: 'all', open: false, briefs: new Set() };
  const MB = () => (window.CC_MEETBRIEF && typeof window.CC_MEETBRIEF.node === 'function' ? window.CC_MEETBRIEF : null);
  const card = el('section', 'cc-card cc-up');
  card.id = 'b2-up';
  card.setAttribute('aria-labelledby', 'b2-up-title');
  const title = el('h2', null, 'Meetings today and coming up');
  title.id = 'b2-up-title';
  const toggle = el('button', 'cc-up-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', 'b2-up-more');
  const head = el('div', 'cc-up-head');
  head.append(title, toggle);
  const sub = el('p', 'cc-b2-insight');
  const chips = el('div', 'cc-up-chips');
  const body = el('div', 'cc-up-body');
  const note = el('p', 'cc-up-note', 'Zoho meetings with a contact linked, and every meeting with someone from outside on the team Outlook calendars, whoever they are. Someone who is not a Zoho Contact is listed by name and marked. A meeting booked through the other person’s calendar link shows once it reaches one of ours.');
  const more = el('div', 'cc-up-more');
  more.id = 'b2-up-more';
  more.append(chips, body, note);
  card.append(head, sub, more);
  toggle.addEventListener('click', () => { st.open = !st.open; render(); });

  const build = () => {
    const people = dataOf('qa_contact_rows');
    const zoho = dataOf('meetings');
    if (!people || !zoho) return null;
    const by = new Map(people.map((r) => [String(r.id), r]));
    const now = Date.now();
    const today = ctDay(now);
    const last = addDays(today, AHEAD_DAYS);
    const rows = [];
    const put = (id, t, src, x) => {
      if (!id || !Number.isFinite(t)) return;
      const day = ctDay(t);
      if (day < today || day > last) return;
      id = String(id);
      let r = rows.find((q) => q.id === id && Math.abs(q.t - t) <= MERGE_MS);
      if (!r) { r = { id, t, day, src: [], title: null, mode: null, place: null, cals: [], z: by.get(id) || null, name: x.name || null, internal: false, series: false, guests: [], nz: null }; rows.push(r); }
      if (x.internal) r.internal = true;
      if (x.series) r.series = true;
      if (x.nz && !r.z) r.nz = x.nz;
      (x.guests || []).forEach((g) => { if (g && g !== r.name && !r.guests.includes(g)) r.guests.push(g); });
      if (!r.src.includes(src)) r.src.push(src);
      if (x.title && !r.title) r.title = x.title;
      if (x.mode && !r.mode) r.mode = x.mode;
      if (x.place && !r.place) r.place = x.place;
      (x.cals || []).forEach((c) => { if (c && !r.cals.includes(c)) r.cals.push(c); });
      if (t < r.t) r.t = t;
    };
    zoho.forEach((m) => put(m.Who_Id_id, Date.parse(m.Start_DateTime), 'Zoho', { name: m.Who_Id || null, title: m.Event_Title ? scrub(m.Event_Title) : null, mode: m.Meet_Mode || null, place: m.Venue || null }));
    (dataOf('b2b_cal') || []).forEach((r) => {
      if (!r.at || r.cancelled === true || r.cancelled === 'true') return;
      put(r.Zoho_Id, Date.parse(r.at), 'Outlook', { mode: r.mode === 'online' || r.mode === 'in_person' ? r.mode : null, place: r.mode === 'in_person' ? r.place || null : null, cals: String(r.cals || '').split(',') });
    });
    /* every meeting with someone from outside on a team calendar, worked out at the build from the bot's calendar */
    (dataOf('cal_all') || []).forEach((c) => {
      const t = Date.parse(c.at);
      const ppl = Array.isArray(c.people) ? c.people : [];
      const cals = Array.isArray(c.cals) ? c.cals : [];
      const base = { mode: c.mode === 'in_person' || c.mode === 'online' ? c.mode : null, cals, internal: Boolean(c.internal), series: Boolean(c.series) };
      const names = ppl.map((x) => (x.zid && by.get(String(x.zid)) ? by.get(String(x.zid)).name : x.name)).filter(Boolean);
      const known = ppl.filter((x) => x.zid && by.has(String(x.zid)));
      const rest = ppl.filter((x) => !(x.zid && by.has(String(x.zid))));
      known.forEach((x) => put(String(x.zid), t, 'Outlook', Object.assign({ title: c.title || null, guests: names }, base)));
      const extra = Math.max(0, Number(c.n || ppl.length) - ppl.length);
      if (rest.length + extra > 3) {
        if (!known.length) put('g:' + c.k, t, 'Outlook', Object.assign({ name: `${intF(rest.length + extra)} people from outside`, nz: { group: true, n: rest.length + extra } }, base));
      } else rest.forEach((x) => put('p:' + x.pid, t, 'Outlook', Object.assign({ name: x.name, guests: names, nz: { org: x.org || null, rel: x.rel || null, lead: Boolean(x.lead) } }, base)));
    });
    const briefs = new Set((dataOf('b2b_briefs') || []).map((b) => String(b.zoho_id || '')));
    rows.forEach((r) => {
      r.name = (r.z && r.z.name) || r.name || 'Someone';
      r.b2b = Boolean(r.z && Array.isArray(r.z.camps) && r.z.camps.includes('rp'));
      r.fn = Boolean(r.z && !r.b2b && Array.isArray(r.z.camps) && r.z.camps.includes('fn'));
      /* in both: shown as both, and listed under both chips (Hemang, Dec 10, 2026); r.fn stays Founder Network only */
      r.fnAny = Boolean(r.z && Array.isArray(r.z.camps) && r.z.camps.includes('fn'));
      r.camp = r.b2b && r.fnAny ? 'B2B and Founder Network' : r.b2b ? 'B2B' : r.fn ? 'Founder Network' : r.z && (r.z.camps || []).includes('icp') ? 'ICP' : r.z && (r.z.camps || []).includes('mc') ? 'Medical Courier' : r.z ? 'No campaign' : 'Not in Zoho';
      r.guests = r.guests.filter((g) => g !== r.name);
      /* said the way Hemang asked: an internal call, and who from outside is on it today */
      const all = [r.name].concat(r.guests);
      const list = all.length <= 3 ? all : all.slice(0, 2).concat(`${all.length - 2} more`);
      const joined = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]} are` : `${list[0]} is`;
      r.kind = r.internal ? (r.nz && r.nz.group ? 'Internal call with people from outside' : `Internal call; ${joined} joining ${r.day === today ? 'today' : 'this time'}`) : r.series ? 'Recurring call' : '';
      r.past = r.t < now;
      r.brief = briefs.has(r.id);
      r.mb = Boolean(MB() && MB().has(r.id));
      /* Outlook puts a Teams link on every invite, so the calendar says online even for a meeting across a table. A
         title that says in person wins: this row's own Zoho title, or the title the brief job read on the team
         calendars (this card never sees an Outlook subject), when the brief is for this same meeting. */
      const bm = r.mb ? (MB().get(r.id) || {}).meeting : null;
      if (saysInPerson(r.title) || (bm && bm.mode === 'in_person' && Math.abs(Date.parse(bm.at) - r.t) <= MERGE_MS)) r.mode = 'in_person';
    });
    /* Two Zoho Contacts with the same name on the same meeting are one person held twice (a booking made a second
       record): one row, on the record that carries a campaign, an owner or a Priority, and it says so. */
    const nk = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const worth = (r) => (r.b2b || r.fn ? 4 : 0) + (r.z.priority ? 2 : 0) + (r.z.assigned ? 1 : 0) + (r.mb ? 1 : 0);
    const gone = new Set();
    rows.forEach((r) => {
      if (!r.z || gone.has(r)) return;
      rows.forEach((q) => {
        if (q === r || !q.z || gone.has(q) || q.id === r.id || Math.abs(q.t - r.t) > MERGE_MS || nk(q.name) !== nk(r.name) || nk(r.name).split(' ').length < 2) return;
        const [keep, drop] = worth(q) > worth(r) ? [q, r] : [r, q];
        drop.src.forEach((x) => { if (!keep.src.includes(x)) keep.src.push(x); });
        drop.cals.forEach((x) => { if (!keep.cals.includes(x)) keep.cals.push(x); });
        drop.guests.forEach((x) => { if (x !== keep.name && !keep.guests.includes(x)) keep.guests.push(x); });
        ['title', 'mode', 'place', 'kind'].forEach((k) => { if (!keep[k] && drop[k]) keep[k] = drop[k]; });
        if (!keep.mb && drop.mb) { keep.mb = true; keep.bid = drop.bid || drop.id; } /* the brief was written on the other record */
        keep.t = Math.min(keep.t, drop.t);
        keep.twice = (keep.twice || 1) + (drop.twice || 1);
        gone.add(drop);
      });
    });
    /* The bot's second copy of someone, under the address a booking used ("Klieber at 3s-success.com"), on the same
       meeting as their own Zoho row: the same person when the address is at that Contact's company and its mailbox
       name reads as theirs (the rule of scripts/feed_derive.mjs, sameAsContact, for meetings the feed lists apart). */
    const an = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');
    const FREE = /^(?:gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail)\./i;
    const same = (shown, z) => {
      const m = /^(\S+) at ((?:[\w-]+\.)+[\w-]+)$/.exec(String(shown || '')); if (!m || FREE.test(m[2])) return false;
      const domain = m[2].toLowerCase(); const core = an(domain.split('.').slice(0, -1).join('.')); const l = an(m[1]);
      const co = an(String(z.account || '').replace(/\b(inc|llc|ltd|limited|corp|corporation|co|company|pvt|private|technologies|technology|solutions|group|the)\b/gi, ' '));
      const mine = [z.raw_email, z.email, z.email2].map((e) => String(e || '').toLowerCase().split('@')[1]).filter(Boolean);
      if (!(mine.includes(domain) || (core.length >= 4 && co.length >= 4 && (co.includes(core) || core.includes(co))))) return false;
      const w = nk(z.name).split(' '); const first = an(w[0]); const last = w.length > 1 ? an(w[w.length - 1]) : '';
      return Boolean(l) && ((last.length >= 3 && l.includes(last)) || (first.length >= 3 && l.startsWith(first)) || (first && (l === first[0] || (last && l === first[0] + last[0]))));
    };
    rows.forEach((r) => {
      if (r.z || !r.nz || r.nz.group || gone.has(r)) return;
      const hits = rows.filter((q) => q.z && !gone.has(q) && Math.abs(q.t - r.t) <= MERGE_MS && same(r.name, q.z));
      if (hits.length !== 1) return;
      const keep = hits[0];
      r.src.forEach((x) => { if (!keep.src.includes(x)) keep.src.push(x); });
      r.cals.forEach((x) => { if (!keep.cals.includes(x)) keep.cals.push(x); });
      if (!keep.mode && r.mode) keep.mode = r.mode;
      gone.add(r);
    });
    rows.forEach((r) => { r.guests = r.guests.filter((g) => ![...gone].some((x) => x.name === g && !x.z)); });
    if (gone.size) { for (let i = rows.length - 1; i >= 0; i -= 1) if (gone.has(rows[i])) rows.splice(i, 1); rows.forEach((r) => { r.guests = r.guests.filter((g) => nk(g) !== nk(r.name)); }); }
    rows.sort((a, b) => a.t - b.t || a.name.localeCompare(b.name));
    return { rows, today, now };
  };

  const nameNode = (r) => {
    if (r.z && typeof window.CC_BRIEF === 'function') {
      const b = el('button', 'cc-up-name', r.name);
      b.type = 'button';
      b.title = 'Open ' + r.name + '’s brief: what is on record, the next step and Ask Claude';
      b.dataset.cid = r.id;
      b.addEventListener('click', () => window.CC_BRIEF(r.id));
      return b;
    }
    const s = el('span', 'cc-up-name-plain', r.name);
    if (r.z) s.dataset.cid = r.id;
    return s;
  };
  const tagNode = (r) => {
    if (r.z && r.twice) { const t = el('span', 'cc-up-nz', `${r.twice} records in Zoho`); t.title = 'Zoho holds this person more than once, and this meeting is on more than one of the records. Merge them from Quality Assurance, Duplicates.'; return t; }
    if (r.z) return null;
    const t = el('span', 'cc-up-nz', r.nz && r.nz.group ? 'None of them is in Zoho' : r.nz && r.nz.lead ? 'A Lead, not a Contact' : 'Not in Zoho');
    t.title = r.nz && r.nz.group ? 'Nobody on this meeting is a Zoho Contact' : 'On a team calendar, but not a Zoho Contact. Add them in Zoho to get the next step, the history and a full brief.';
    return t;
  };
  const IN_PERSON_RE = /\bin[\s-]person\b/i;
  const NOT_IN_PERSON_RE = /\b(?:not|no longer|instead of)\s+in[\s-]person\b|\b(?:online|virtual|remote|zoom|teams|google meet|webex|video call|phone call)\b/i;
  const saysInPerson = (title) => IN_PERSON_RE.test(String(title || '')) && !NOT_IN_PERSON_RE.test(String(title || ''));
  const whereOf = (r) => (r.mode === 'online' ? 'Online' : r.mode === 'in_person' ? 'In person' + (r.place ? ', ' + scrub(r.place) : '') : 'Not said');
  const seenOf = (r) => r.src.map((s) => (s === 'Outlook' && r.cals.length ? 'Outlook (' + r.cals.map((c) => c + '@').join(', ') + ')' : s)).join(', ');

  /* My day (myday.js) lists today's meetings from the same rows. */
  window.CC_UPCOMING = { build: () => build(), whereOf: (r) => whereOf(r), seenOf: (r) => seenOf(r) };
  const render = () => {
    const d = build();
    if (!d) {
      toggle.hidden = true; more.hidden = true;
      sub.textContent = 'Loading the meetings from Zoho…';
      chips.replaceChildren(); body.replaceChildren(); note.hidden = true;
      return;
    }
    note.hidden = false;
    const all = d.rows;
    const b2b = all.filter((r) => r.b2b);
    const seg = { all, b2b, fn: all.filter((r) => r.fnAny), nz: all.filter((r) => !r.z) };
    if (!seg[st.seg] || (st.seg !== 'all' && !seg[st.seg].length)) st.seg = 'all';
    const shown = seg[st.seg];
    const todayN = all.filter((r) => r.day === d.today).length;
    const left = all.filter((r) => r.day === d.today && !r.past).length;
    const written = new Set(all.filter((r) => r.mb).map((r) => r.id)).size;
    const peopleN = new Set(all.filter((r) => !(r.nz && r.nz.group)).map((r) => r.id)).size;
    sub.textContent = all.length
      ? `${intF(todayN)} today${todayN && left !== todayN ? ` (${intF(left)} still to come)` : ''}, ${intF(all.length - todayN)} in the next ${AHEAD_DAYS} days.${written ? ` Meeting briefs are written for ${intF(written)} of the ${intF(peopleN)} ${peopleN === 1 ? 'person' : 'people'}.` : ''}${st.open ? ' A name opens that person’s brief.' : ''}`
      : `Nothing is booked today or in the next ${AHEAD_DAYS} days.`;
    toggle.hidden = !all.length;
    more.hidden = !st.open || !all.length;
    toggle.setAttribute('aria-expanded', String(st.open));
    toggle.textContent = st.open ? 'Hide the meetings' : `Show the ${intF(all.length)} meeting${all.length === 1 ? '' : 's'}`;
    if (more.hidden) { chips.replaceChildren(); body.replaceChildren(); return; }
    chips.replaceChildren(...[['all', 'Everyone', all.length], ['b2b', 'B2B partners', b2b.length], ['fn', 'Founder Network', seg.fn.length], ['nz', 'Not in Zoho', seg.nz.length]].map(([k, label, n]) => {
      const c = el('button', 'cc-chip', `${label} (${intF(n)})`);
      c.type = 'button';
      c.setAttribute('aria-pressed', String(st.seg === k));
      c.disabled = !n && k !== 'all';
      c.addEventListener('click', () => { st.seg = k; render(); });
      return c;
    }));
    chips.hidden = !all.length;
    if (!shown.length) { body.replaceChildren(); return; }
    const days = [...new Set(shown.map((r) => r.day))];
    body.replaceChildren(...days.map((day) => {
      const list = shown.filter((r) => r.day === day);
      const sec = el('div', 'cc-up-day');
      const gap = Math.round((dayMs(day) - dayMs(d.today)) / 864e5);
      sec.append(el('h3', 'cc-up-dayhead', `${gap === 0 ? 'Today, ' : gap === 1 ? 'Tomorrow, ' : ''}${dayF(day)} (${intF(list.length)})`));
      const tbl = el('table', 'cc-tbl cc-up-tbl');
      tbl.dataset.nosort = '1';
      const thead = el('thead'); const hr = el('tr');
      ['Time (CT)', 'Person', 'Company', 'Campaign', 'Priority', 'CRM Owner', 'Where', 'Seen in'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
      thead.append(hr); tbl.append(thead);
      const tb = el('tbody');
      list.forEach((r) => {
        const tr = el('tr', r.past ? 'cc-up-past' : null);
        const when = el('td', 'cc-up-time', timeF(r.t, CT));
        when.title = timeF(r.t, 'Asia/Kolkata') + ' IST';
        if (r.past) when.append(el('span', 'cc-up-sub', 'earlier today'));
        const who = el('td');
        who.append(nameNode(r));
        const tg = tagNode(r);
        if (tg) who.append(tg);
        if (r.kind) who.append(el('span', 'cc-up-sub cc-up-kind', r.kind));
        if (r.title) who.append(el('span', 'cc-up-sub', r.title.slice(0, 90)));
        if (r.guests.length && !r.internal) who.append(el('span', 'cc-up-sub', 'Also on it: ' + r.guests.slice(0, 4).join(', ') + (r.guests.length > 4 ? ` and ${intF(r.guests.length - 4)} more` : '')));
        const key = r.id + '|' + r.t;
        const shown = r.mb && st.briefs.has(key);
        if (r.mb) {
          const bb = el('button', 'cc-up-briefbtn', shown ? 'Hide the meeting brief' : 'Meeting brief');
          bb.type = 'button';
          bb.setAttribute('aria-expanded', String(shown));
          bb.title = 'The three-minute brief for this meeting: who they are, what we last told them, how to open and what to ask for';
          bb.addEventListener('click', () => { if (st.briefs.has(key)) st.briefs.delete(key); else st.briefs.add(key); render(); });
          who.append(bb);
        } else if (r.brief) who.append(el('span', 'cc-up-sub cc-up-ready', 'Meeting brief on file'));
        const z = r.z || {};
        tr.append(when, who, el('td', null, z.account || (r.nz && r.nz.org) || '—'), el('td', null, r.camp), el('td', null, z.priority ? 'P' + z.priority : r.z ? 'Not set' : '—'), el('td', null, r.z ? z.assigned || 'Not assigned' : '—'), el('td', null, whereOf(r)), el('td', null, seenOf(r)));
        tb.append(tr);
        if (shown) {
          const n = MB().node(r.bid || r.id, { compact: !/^p:/.test(r.id) });
          if (n) {
            const br = el('tr', 'cc-up-briefrow'); const td = el('td');
            td.colSpan = 8;
            td.append(n);
            br.append(td);
            tb.append(br);
          }
        }
      });
      tbl.append(tb);
      sec.append(tbl);
      return sec;
    }));
  };

  const mount = () => {
    const anchor = document.querySelector('#b2-root .cc-b2-train') || null;
    const rootEl = document.getElementById('b2-root');
    if (!rootEl) return false;
    if (anchor) anchor.after(card); else rootEl.prepend(card);
    return true;
  };
  const start = () => { if (mount()) { window.dash.onData(render, 'today'); setInterval(() => { if (!document.hidden && window.dash.activeTab() === 'today') render(); }, 5 * 60 * 1000); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
