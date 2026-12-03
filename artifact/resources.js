/* Find a resource (#res; Hemang, Dec 4, 2026). Type a role or a skill and get the people we could use for it.

   Who is searched (Hemang's rules, Dec 4, 2026): everyone Mack or Shruti is connected with on LinkedIn, plus our own
   team. ICP prospects and clients were left out at first and put back the same day (Hemang: giving them business can
   build the relationship and bring deals back), ranked like everyone else and labelled ICP prospect or Client, with
   chips to show or hide them. Client wins when a person is both.

   Data: `res_people` (sealed, resources.sealed.json on the orphan resources-snapshot branch, built by
   scripts/resources_build.mjs from the two LinkedIn exports and the Akhani LLC Capability Map), joined live in the
   browser to Zoho (`qa_contact_rows`, by LinkedIn profile, else the map's Zoho record id) for Priority, owner and the
   exclusions, and to the hand grades of Mack's and Shruti's networks (`mack_network`, `shruti_network`) for the kind
   of partner and calls on record. Matching is resource-engine.js: a fixed vocabulary, no AI, and every row says why.

   Public passcode-locked site only. Loads after resource-engine.js; rowlinks.js puts the LinkedIn and Zoho icons
   beside each name. Read-only. */
(() => {
  if (window.CC_RESOURCES) return;
  window.CC_RESOURCES = true;
  const E = window.CC_RES;
  if (!E) return;

  const PAGE = 40;
  const SUGGEST = 8;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return (window.dash && window.dash.data(id)) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const dayF = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) && s !== '0000-00-00' ? new Date(String(s).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : null);
  const slugOf = (u) => { const m = String(u || '').match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i); if (!m) return null; try { return decodeURIComponent(m[1]).toLowerCase(); } catch (err) { return m[1].toLowerCase(); } };
  const blank = (v) => v == null || v === '' || v === 'None' || v === 'null';
  const parseMaybe = (v) => { if (blank(v)) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (err) { return null; } };

  const PARTNERISH = /partner|vendor|employee|advisor|contractor|consultant/i;
  const isPartnerish = (z) => z && (z.camps.includes('rp') || z.camps.includes('fn') || PARTNERISH.test(z.type || '') || PARTNERISH.test(z.rel || ''));

  /* ---------- the model: built once per data change ---------- */
  let model = null;
  let built = null;
  const sig = () => ['res_people', 'qa_contact_rows', 'mack_network', 'shruti_network'].map((id) => { const d = dataOf(id); return d.status + ':' + (Array.isArray(d.data) ? d.data.length : 0); }).join('|');

  const build = () => {
    const s = sig();
    if (model && built === s) return model;
    const raw = rowsOf('res_people');
    if (!raw.length) { model = { ready: false, status: dataOf('res_people').status }; built = s; return model; }
    const zBySlug = new Map();
    const zById = new Map();
    rowsOf('qa_contact_rows').forEach((z) => { if (z.li_slug) zBySlug.set(String(z.li_slug).toLowerCase(), z); zById.set(String(z.id), z); });
    const grade = new Map();
    [['mack_network', 'Mack'], ['shruti_network', 'Shruti']].forEach(([id, who]) => rowsOf(id).forEach((g) => {
      const k = slugOf(g.url);
      if (!k || grade.has(k)) return;
      const dm = parseMaybe(g.dm);
      grade.set(k, { fit: blank(g.fit) ? null : g.fit, type: blank(g.type) ? null : g.type, why: blank(g.why) ? null : g.why, refer: blank(g.refer) ? null : g.refer, calls: Number(g.calls) || 0, talked: Boolean(dm && Number(dm.n_in) > 0 && Number(dm.n_out) > 0), who });
    }));
    const people = [];
    const buyers = { icp: 0, client: 0 };
    const exports = {};
    const unconnected = [];
    raw.forEach((r) => {
      if (r.kind === 'export') { exports[r.who] = r; return; }
      if (r.kind === 'unconnected') { unconnected.push(r); return; }
      if (r.kind !== 'person') return;
      const z = (r.s && zBySlug.get(String(r.s).toLowerCase())) || (r.zid && zById.get(String(r.zid))) || null;
      const ours = r.grp === 'Internal team';
      const buyer = ours ? null : (r.grp === 'Client' || (z && (/client/i.test(z.type || '') || /client/i.test(z.rel || '')))) ? 'client' : (z && z.camps.includes('icp')) ? 'icp' : null;
      if (buyer) buyers[buyer] += 1;
      const g = (r.s && grade.get(String(r.s).toLowerCase())) || null;
      const p = {
        name: r.n, slug: r.s || null, position: r.p || '', company: r.c || '', mack: r.m || null, shruti: r.h || null,
        grp: r.grp || null, conf: r.conf || null, caps: r.caps || null, detail: r.detail || null, src: r.src || null, agr: Boolean(r.agr), org: r.org || null,
        zid: z ? String(z.id) : (r.zid || null), priority: z ? z.priority : null, owner: z ? z.assigned : null, dnc: z ? z.dnc : false,
        buyer, partner: isPartnerish(z) || (r.grp && /partner|vendor|advisor/i.test(r.grp)),
        gfit: g && g.fit, gtype: g && g.type, gwhy: g && g.why, grefer: g && g.refer, calls: g ? g.calls : 0, talked: g ? g.talked : false,
      };
      p.c = E.classify(p);
      people.push(p);
    });
    const counts = {};
    people.forEach((p) => p.c.skills.forEach((k) => { counts[k.key] = (counts[k.key] || 0) + 1; }));
    model = { ready: true, people, counts, buyers, exports, unconnected, noSkill: people.filter((p) => !p.c.skills.length && !(p.c.caps || []).length).length };
    built = s;
    return model;
  };

  /* ---------- state ---------- */
  const st = { q: '', fit: 'all', who: 'all', zoho: false, buyer: 'all', shown: PAGE, sel: -1, sugg: [] };
  let root = null;
  let input = null;
  let sugBox = null;
  let resultsBox = null;
  let overview = null;

  const runSearch = (q) => {
    st.q = q;
    st.shown = PAGE;
    st.fit = 'all';
    st.who = 'all';
    st.zoho = false;
    st.buyer = 'all';
    input.value = q;
    closeSug();
    drawResults();
    try { history.replaceState(null, '', '#res' + (q ? '=' + encodeURIComponent(q) : '')); } catch (err) { /* sandboxed frame */ }
  };

  /* ---------- suggestions ---------- */
  const closeSug = () => { st.sugg = []; st.sel = -1; sugBox.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const drawSug = () => {
    const m = build();
    const t = input.value.trim();
    st.sugg = m.ready ? E.suggest(t, m.counts, SUGGEST) : [];
    sugBox.replaceChildren();
    if (!t || t.length < 2) { closeSug(); return; }
    const items = st.sugg.map((s) => ({ kind: 'skill', s }));
    items.push({ kind: 'text', t });
    items.forEach((it, i) => {
      const li = el('li', 'cc-res-sug');
      li.id = 'cc-res-sug-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === st.sel));
      if (it.kind === 'skill') {
        li.append(el('b', null, it.s.label), el('span', 'cc-res-sug-cap', it.s.cap || 'Domain'), el('span', 'cc-res-sug-n', intF(it.s.n) + (it.s.n === 1 ? ' person' : ' people')));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); runSearch(it.s.role || it.s.label); });
      } else {
        li.classList.add('cc-res-sug-text');
        li.append(el('span', null, 'Search titles, companies and notes for “' + it.t + '”'));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); runSearch(it.t); });
      }
      sugBox.append(li);
    });
    sugBox.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const pickSug = (i) => {
    const s = st.sugg[i];
    if (s) runSearch(s.role || s.label); else runSearch(input.value.trim());
  };

  /* ---------- results ---------- */
  const FIT_ORDER = ['team', 'partner', 'does', 'leads', 'firm', 'sources', 'knows'];
  const nameNode = (p) => {
    const n = el('button', 'cc-res-name', p.name);
    n.type = 'button';
    if (p.zid) n.dataset.cid = p.zid; else if (p.slug) n.dataset.liUrl = 'https://www.linkedin.com/in/' + p.slug;
    n.title = p.zid ? 'Open their brief' : 'Open their LinkedIn profile';
    n.addEventListener('click', () => {
      if (p.zid && typeof window.CC_BRIEF === 'function') window.CC_BRIEF(p.zid);
      else if (p.slug) window.open('https://www.linkedin.com/in/' + p.slug, '_blank', 'noopener');
    });
    return n;
  };
  const via = (p) => [p.mack ? 'Mack' + (dayF(p.mack) ? ' since ' + dayF(p.mack) : '') : null, p.shruti ? 'Shruti' + (dayF(p.shruti) ? ' since ' + dayF(p.shruti) : '') : null].filter(Boolean).join('; ') || (p.grp === 'Internal team' ? 'Our team' : '—');
  const zohoCell = (p) => {
    const td = el('td', 'cc-res-zoho');
    if (!p.zid) { td.append(el('span', 'cc-res-muted', 'Not in Zoho')); return td; }
    td.append(el('span', null, [p.priority ? 'P' + p.priority : 'No Priority', p.owner ? 'owner ' + p.owner : 'no owner'].join(', ')));
    if (p.dnc) td.append(el('span', 'cc-res-dnc', 'Do Not Contact'));
    return td;
  };

  const drawResults = () => {
    const m = build();
    resultsBox.replaceChildren();
    overview.hidden = Boolean(st.q);
    if (!st.q) return;
    if (!m.ready) { resultsBox.append(el('p', 'cc-res-note', 'The people list is not in this build yet.')); return; }
    const res = E.search(m.people, st.q);
    const q = res.q;
    const wanted = q.skills.map((k) => E.SKILL.get(k)).filter(Boolean);
    const head = el('div', 'cc-res-head');
    const title = el('h3', null, `${intF(res.rows.length)} ${res.rows.length === 1 ? 'person' : 'people'} for “${st.q}”`);
    head.append(title);
    head.append(el('p', 'cc-res-note', wanted.length
      ? 'Read as ' + wanted.map((s) => s.label + (s.cap ? ' (' + s.cap + ')' : '')).join(' and ') + (q.roles.length ? '; titles with “' + q.roles.join('”, “') + '” first' : '') + (q.words.length ? '; also looking for “' + q.words.join(' ') + '”' : '') + '.'
      : 'No skill in the vocabulary matched, so this is a plain search of titles, companies, names and our notes.'));
    resultsBox.append(head);
    if (!res.rows.length) {
      resultsBox.append(el('p', 'cc-res-note', 'Nobody matched. Try a broader word (security instead of SOC 2 auditor), a tool (Salesforce, Power BI), or a company name.'));
      drawUnconnected(wanted);
      return;
    }
    const byFit = {};
    const byWho = { mack: 0, shruti: 0, both: 0 };
    res.rows.forEach((r) => { byFit[r.fit] = (byFit[r.fit] || 0) + 1; if (r.p.mack && r.p.shruti) byWho.both += 1; else if (r.p.mack) byWho.mack += 1; else if (r.p.shruti) byWho.shruti += 1; });
    const chips = el('div', 'cc-res-chips');
    const chip = (label, n, on, fn) => { const b = el('button', 'cc-chip', label + ' ' + intF(n)); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', fn); return b; };
    chips.append(chip('All', res.rows.length, st.fit === 'all', () => { st.fit = 'all'; st.shown = PAGE; drawResults(); }));
    FIT_ORDER.forEach((f) => { if (byFit[f]) chips.append(chip(E.FIT[f].label, byFit[f], st.fit === f, () => { st.fit = st.fit === f ? 'all' : f; st.shown = PAGE; drawResults(); })); });
    const chips2 = el('div', 'cc-res-chips');
    [['all', 'Anyone', res.rows.length], ['mack', 'Mack’s connections', byWho.mack + byWho.both], ['shruti', 'Shruti’s connections', byWho.shruti + byWho.both]].forEach(([k, label, n]) => chips2.append(chip(label, n, st.who === k, () => { st.who = k; st.shown = PAGE; drawResults(); })));
    const zb = el('button', 'cc-chip', 'In Zoho only');
    zb.type = 'button'; zb.setAttribute('aria-pressed', String(st.zoho));
    zb.addEventListener('click', () => { st.zoho = !st.zoho; st.shown = PAGE; drawResults(); });
    chips2.append(zb);
    const byBuyer = { icp: 0, client: 0 };
    res.rows.forEach((r) => { if (r.p.buyer) byBuyer[r.p.buyer] += 1; });
    const chips3 = el('div', 'cc-res-chips');
    chips3.setAttribute('aria-label', 'ICP prospects and clients');
    [['all', 'Everyone', res.rows.length], ['icp', 'ICP prospects', byBuyer.icp], ['client', 'Clients', byBuyer.client], ['none', 'Neither', res.rows.length - byBuyer.icp - byBuyer.client]]
      .filter(([k, , n]) => k === 'all' || n > 0 || st.buyer === k)
      .forEach(([k, label, n]) => chips3.append(chip(label, n, st.buyer === k, () => { st.buyer = st.buyer === k && k !== 'all' ? 'all' : k; st.shown = PAGE; drawResults(); })));
    resultsBox.append(chips, chips2);
    if (byBuyer.icp || byBuyer.client) resultsBox.append(chips3);

    const rows = res.rows.filter((r) => (st.fit === 'all' || r.fit === st.fit) && (st.who === 'all' || (st.who === 'mack' ? r.p.mack : r.p.shruti)) && (!st.zoho || r.p.zid) && (st.buyer === 'all' || (st.buyer === 'none' ? !r.p.buyer : r.p.buyer === st.buyer)));
    const wrap = el('div', 'cc-res-tblwrap');
    const tbl = el('table', 'cc-tbl cc-res-tbl');
    const th = el('thead'); const hr = el('tr');
    ['Person', 'Title and company', 'How they fit', 'Why they are listed', 'Connected with', 'In Zoho'].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    rows.slice(0, st.shown).forEach((r) => {
      const p = r.p;
      const tr = el('tr');
      const who = el('td', 'cc-res-who'); who.append(nameNode(p));
      if (p.buyer) who.append(el('span', 'cc-res-buyer', p.buyer === 'icp' ? 'ICP prospect' : 'Client'));
      if (p.grp === 'Client') { /* the Client label above already says it */ } else if (p.grp && p.grp !== 'Founder Network' && p.grp !== 'Referral partner') who.append(el('small', null, p.grp + (p.conf ? ' · ' + p.conf : '')));
      else if (p.grp) who.append(el('small', null, p.grp));
      const role = el('td', 'cc-res-role');
      role.append(el('span', null, p.position || 'No title on LinkedIn'));
      if (p.company) role.append(el('small', null, p.company));
      const fit = el('td'); fit.append(el('span', 'cc-res-fit cc-res-fit-' + r.fit, E.FIT[r.fit].label));
      const why = el('td', 'cc-res-why');
      E.whyOf(r).forEach((w) => why.append(el('span', null, w)));
      if (p.gwhy) why.append(el('span', 'cc-res-muted', 'Our grade: ' + p.gwhy));
      if (p.calls) why.append(el('span', 'cc-res-muted', `On ${intF(p.calls)} recorded call${p.calls === 1 ? '' : 's'} with us`));
      if (p.talked) why.append(el('span', 'cc-res-muted', 'Two-way LinkedIn conversation'));
      if (p.agr) why.append(el('span', 'cc-res-muted', 'Agreement on record in the capability map'));
      tr.append(who, role, fit, why, el('td', 'cc-res-via', via(p)), zohoCell(p));
      tb.append(tr);
    });
    tbl.append(tb);
    wrap.append(tbl);
    resultsBox.append(wrap);
    const foot = el('div', 'cc-res-foot');
    foot.append(el('span', 'cc-res-note', `Showing ${intF(Math.min(st.shown, rows.length))} of ${intF(rows.length)}.`));
    if (rows.length > st.shown) {
      const more = el('button', 'cc-chip', 'Show ' + intF(Math.min(PAGE, rows.length - st.shown)) + ' more');
      more.type = 'button';
      more.addEventListener('click', () => { st.shown += PAGE; drawResults(); });
      foot.append(more);
    }
    resultsBox.append(foot);
    drawUnconnected(wanted);
  };

  /* Suppliers the capability map knows for this capability who are not LinkedIn connections, named so a confirmed
     partner is never silently missing from a search. */
  const drawUnconnected = (wanted) => {
    const m = build();
    const caps = new Set(wanted.map((s) => s.cap).filter(Boolean));
    if (!caps.size) return;
    const list = m.unconnected.filter((u) => String(u.caps || '').split(';').some((c) => caps.has(c.trim())));
    if (!list.length) return;
    resultsBox.append(el('p', 'cc-res-note cc-res-unconn', 'In the capability map for this but not connected with Mack or Shruti on LinkedIn, so not listed above: ' + list.map((u) => u.n + (u.org && u.org !== u.n ? ' (' + u.org + ')' : '')).join(', ') + '.'));
  };

  /* ---------- the overview: what the network can cover ---------- */
  const drawOverview = () => {
    const m = build();
    overview.replaceChildren();
    if (!m.ready) { overview.append(el('p', 'cc-res-note', m.status === 'loading' ? 'Loading the people list…' : 'The people list is not in this build yet. It arrives sealed with the site build.')); return; }
    const caps = new Map();
    m.people.forEach((p) => {
      const seen = new Set();
      const entries = p.c.skills.map((k) => ({ cap: E.SKILL.get(k.key).cap || 'Other domains', title: k.title }));
      (p.c.caps || []).forEach((cap) => { if (!entries.some((x) => x.cap === cap) && E.SKILLS.some((s) => s.cap === cap)) entries.push({ cap, title: false }); });
      entries.forEach((k) => {
        const cap = k.cap;
        if (seen.has(cap)) return;
        seen.add(cap);
        const r = caps.get(cap) || { cap, n: 0, hands: 0, firms: 0, ours: 0, skills: new Map() };
        r.n += 1;
        if (p.grp === 'Internal team' || ['Delivery partner', 'Platform provider / vendor', 'Advisor'].includes(p.grp)) r.ours += 1;
        else if (k.title && !['owner', 'exec', 'director'].includes(p.c.sen) && p.c.sen !== 'junior') r.hands += 1;
        else if (p.c.sen === 'owner' || p.c.sen === 'exec') r.firms += 1;
        caps.set(cap, r);
      });
      p.c.skills.forEach((k) => { const s = E.SKILL.get(k.key); const r = caps.get(s.cap || 'Other domains'); r.skills.set(k.key, (r.skills.get(k.key) || 0) + 1); });
    });
    const list = [...caps.values()].sort((a, b) => b.n - a.n);
    const intro = el('p', 'cc-res-note');
    intro.textContent = `${intF(m.people.length)} people: Mack’s and Shruti’s LinkedIn connections plus our own team, ${intF(m.buyers.icp)} of them ICP prospects and ${intF(m.buyers.client)} clients, labelled as such. ${intF(m.people.length - m.noSkill)} have a title or a note that names a skill; the other ${intF(m.noSkill)}, mostly founders and CEOs whose title says nothing about what their firm does, are found only by name or company. Pick an area or type above.`;
    overview.append(intro);
    const grid = el('div', 'cc-res-grid');
    list.forEach((r) => {
      const card = el('div', 'cc-res-cap');
      const h = el('h4', null, r.cap);
      const stats = el('p', 'cc-res-capstats', `${intF(r.n)} people · ${intF(r.hands)} hands-on · ${intF(r.firms)} owners and executives${r.ours ? ' · ' + intF(r.ours) + ' ours or partners' : ''}`);
      const chips = el('div', 'cc-res-capchips');
      [...r.skills.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
        const s = E.SKILL.get(k);
        const b = el('button', 'cc-res-skill', s.label + ' ' + intF(n));
        b.type = 'button';
        b.addEventListener('click', () => runSearch(s.role || s.label));
        chips.append(b);
      });
      if (r.hands < 3) card.classList.add('cc-res-thin');
      card.append(h, stats, chips);
      if (r.hands < 3) card.append(el('p', 'cc-res-thinnote', 'Thin: fewer than three hands-on people.'));
      grid.append(card);
    });
    overview.append(grid);
    const ex = ['mack', 'shruti'].map((w) => m.exports[w] ? `${w === 'mack' ? 'Mack' : 'Shruti'}’s export of ${dayF(m.exports[w].as_of) || 'an unknown date'} (${intF(m.exports[w].n)} connections)` : null).filter(Boolean).join(' and ');
    overview.append(el('p', 'cc-res-note', `From ${ex || 'the LinkedIn exports'} and the Akhani LLC Capability Map. Someone connected since then is not here until the next export.`));
  };

  /* ---------- mount ---------- */
  const mount = () => {
    const sec = document.getElementById('res');
    if (!sec) return false;
    root = el('div', 'cc-res-root');
    const card = el('div', 'cc-card');
    const headc = el('div', 'cc-card-head');
    headc.append(el('h2', null, 'Find a resource'), el('p', null, 'Type a role, a skill or a tool, for example network engineer, Salesforce, Power BI or vCISO, and see who among Mack’s and Shruti’s connections and our team could do it, lead it, or bring a firm that does. ICP prospects and clients are included and labelled.'));
    const box = el('div', 'cc-res-box');
    input = el('input', 'cc-res-input');
    input.type = 'search';
    input.placeholder = 'Network engineer, Salesforce developer, vCISO…';
    input.setAttribute('aria-label', 'Find a resource by role or skill');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'cc-res-sugs');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';
    sugBox = el('ul', 'cc-res-sugs');
    sugBox.id = 'cc-res-sugs';
    sugBox.setAttribute('role', 'listbox');
    sugBox.hidden = true;
    const go = el('button', 'cc-chip cc-res-go', 'Search');
    go.type = 'button';
    go.addEventListener('click', () => runSearch(input.value.trim()));
    const clear = el('button', 'cc-chip', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', () => { runSearch(''); input.focus(); });
    input.addEventListener('input', () => { st.sel = -1; drawSug(); });
    input.addEventListener('focus', drawSug);
    input.addEventListener('blur', () => setTimeout(closeSug, 120));
    input.addEventListener('keydown', (e) => {
      const n = st.sugg.length + 1;
      if (e.key === 'ArrowDown' && !sugBox.hidden) { e.preventDefault(); st.sel = (st.sel + 1) % n; drawSug(); input.setAttribute('aria-activedescendant', 'cc-res-sug-' + st.sel); }
      else if (e.key === 'ArrowUp' && !sugBox.hidden) { e.preventDefault(); st.sel = (st.sel - 1 + n) % n; drawSug(); input.setAttribute('aria-activedescendant', 'cc-res-sug-' + st.sel); }
      else if (e.key === 'Enter') { e.preventDefault(); if (st.sel >= 0) pickSug(st.sel); else runSearch(input.value.trim()); }
      else if (e.key === 'Escape') { closeSug(); }
    });
    box.append(input, go, clear, sugBox);
    resultsBox = el('div', 'cc-res-results');
    overview = el('div', 'cc-res-overview');
    card.append(headc, box, resultsBox, overview);
    root.append(card);
    sec.append(root);
    return true;
  };

  /* Classifying ~8,000 people takes a few hundred milliseconds, so nothing is built until the tab is open; a data
     event while it is closed only marks the view stale. */
  let stale = true;
  const visible = () => { const sec = document.getElementById('res'); return Boolean(sec && !sec.hidden); };
  const draw = () => { if (!root) return; if (!visible()) { stale = true; return; } stale = false; drawOverview(); drawResults(); };
  const start = () => {
    if (!window.dash || !mount()) return;
    const sec = document.getElementById('res');
    new MutationObserver(() => { if (!sec.hidden && stale) draw(); }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    const h = (location.hash.match(/^#res=(.+)$/) || [])[1];
    if (h) {
      try { st.q = decodeURIComponent(h); } catch (err) { st.q = h; }
      input.value = st.q;
      const tab = document.getElementById('tab-res');
      if (tab) tab.click();
    }
    window.dash.onData(draw);
    draw();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
