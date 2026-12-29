/* The list of the open tab's sections, beside the page (Hemang, Dec 24, 2026: "Can we create something like this for all
   pages that is always visible on the left side here", over a picture of the row of links at the top of the B2B tab's
   Numbers view; "For all the different tabs"; "The rails should not go away on scroll").

   It is fixed to the screen, so it stays while the page scrolls. It names the sections on screen in the open tab, marks
   the one being read, and goes to one when it is chosen. Its heading is the tab's name and goes back to the top, where
   the menu is. A tab with views of its own (B2B, Chief of Staff, the networks) lists the views, and the sections of the
   open one under it. Nothing is listed by hand: the sections are read from the page as it stands, so a new card shows
   up by itself, under its own heading. `NAMES` only shortens a heading, names a card that has none, or leaves one out;
   the B2B tab's names are in PLACE (b2b-work.js), beside the view each section stands in.

   It shows on a window of 1200 px or more. Where the margin is too narrow for it the page moves over to make room, and
   anyone who would rather have the width can hide it; that browser remembers. Below 1200 px nothing changes: the
   Numbers view keeps its row of links.

   A self-contained add-on. Undo: drop the two files. Rules are pure (CC_RAIL_RULES, tests/rail.test.mjs). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CC_RAIL_RULES = api;
}(typeof window !== 'undefined' ? window : null, () => {
  /* By tab, then by id, or by class where a card has no id. An empty name leaves the card out. Cards side by side under one
     name are one line. A tab keeps to one line of code here: the demo's build takes out the lines of the tabs it hides. */
  const NAMES = {
    myday: { '.cc-md-hero': '', '#md-gaps': '', '#md-finished': 'Finished projects', '#md-day': 'Today’s list', '#md-quiet': 'Gone quiet', '#md-older': 'More than a month old' },
    overview: { '#attention': 'Backlog', '#ov-rp': 'Each campaign', '#ov-icp': 'Each campaign', '#ov-fn': 'Each campaign', '#ov-mc': 'Each campaign', '#ov-river': 'How each one flows', '#ov-targets': 'Targets', '#definitions': 'How it is counted' },
    today: { '#b2-list': '' }, /* the drill opens under the section it came from, so it is not a place of its own */
    fn: { '.cc-ft-ov': 'Who is in it', '#ft-clients': 'Clients in the network', '#ft-tg': 'Named on Telegram', '#ft-missed': 'Follow-ups we missed', '#cc-ms-fn': 'Possibly missed', '#ft-log': 'Followed up with', '#ft-deals': 'Possible deals', '#ft-suggest': 'Suggested people', '#ft-pace': 'Scorecard', '#ft-stages': 'Where each stands', '#ft-activation': 'Agreements' },
    icp: { '#fd-signups': 'Free demo', '#hero-icp': 'At a glance', '#ic-math': 'Reaching the targets', '#ic-ask': 'Who to ask', '#ic-fit': 'ICP fit', '#icp-priority': 'By Priority' },
    mc: { '#hero-mc': 'At a glance' },
    bb: { '#bbt-funnel': 'Outreach so far', '#bbt-zoho': 'Leads in Zoho', '#bb-profiles': 'Leads by profile', '#bb-batch': 'Planning file', '#bb-held': 'Not messaged, and why', '#bb-messages-card': 'Messages they wrote' },
    gaps: { '.cc-gp-hero': 'Where it is held back', '.cc-gp-howto': 'How it is worked out' },
    res: { '.cc-res-box': 'Search', '.cc-res-shortbox': 'Shortlist', '.cc-res-facets': '', '.cc-res-ai': 'Claude’s search', '.cc-res-results': 'Results', '.cc-res-demand': 'What we are asked for', '.cc-res-browsegrid': 'Function and industry', '.cc-res-grid': 'By capability' },
    pt: { '.cc-pt-box': 'Search', '.cc-pt-needs': 'What we must have', '.cc-pt-first': 'Who to call first', '.cc-pt-tblwrap': 'Firms' },
    mn: { '.cc-mn-head': 'At a glance', '.cc-mn-learn': 'What starts a conversation', '.cc-mn-likely': 'Who to approach first', '.cc-mn-known': 'Known, not in Zoho', '.cc-mn-types': 'Where partners are', '.cc-mn-list': 'The whole list' },
    ws: { '#ws-top': 'Occasions', '#ws-next': 'The next ten', '#ws-g-answer': 'They wished you first', '#ws-g-1': 'Priority 1', '#ws-g-99': 'Priority 99', '#ws-g-3': 'Priority 3', '#ws-g-rest': 'Others you talked with', '#ws-g-past': 'Just passed', '#ws-g-today': 'Today', '#ws-g-week': 'Next 7 days', '#ws-g-later': 'Later', '#ws-done': 'Already wished', '#ws-off': 'Left out' },
    wi: { '#wi-kpis': 'At a glance', '#wi-list': 'Target accounts', '#wi-conc': 'Who opens doors', '#wi-schema': 'Recording introductions' },
    deals: { '#dl-kpis': 'At a glance', '#cc-c90': '90-day campaign' },
    pipeline: { '#pipe-stage': 'By stage and campaign' },
    ref: { '#cc-pv-launch': 'Partner view', '#hero-ref': 'At a glance', '#ref-howto': 'How to record one' },
    acct: { '#acct-finished': 'May be finished', '#accounting': 'Deals to bill and settle' },
    qa: { '.cc-qa-hero': 'Score', '.cc-qa-plan': 'Clean-up plan' },
    cos: { '.cc-cos-head': '', '.cc-cos-body': '' },
  };
  /* the tabs with views of their own, and where the buttons that turn them are */
  const VIEWS = { today: '.cc-bw-bar', cos: '.cc-cos-views', mn: '.cc-mn-views', fn: '.cc-ft-views, .cc-fx-nav' };
  const INSIDE = ['res', 'pt', 'ws']; /* one card each, so its parts are the sections */
  const BOX = '.cc-card, section, article';

  const one = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  /* A heading as a line of a list: no count in brackets at its end, nothing after a dash or a colon. */
  const short = (h) => {
    const whole = one(h); const t = whole.replace(/\s*\([^()]*\)$/, '') || whole;
    const cut = t.replace(/\s+[—–]\s.*$/, '').replace(/^([^:]{6,}): .*$/, '$1').trim();
    return cut || t;
  };
  /* the name kept for a card of a tab, by its id first; null when it has none. `more` is the tab's own list, by id. */
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const nameOf = (tab, id, classes, more) => {
    if (id && more && has(more, id)) return more[id];
    const own = has(NAMES, tab) ? NAMES[tab] : {};
    const key = [id ? '#' + id : ''].concat((classes || []).map((c) => '.' + c)).find((k) => k && has(own, k));
    return key == null ? null : own[key];
  };
  /* neighbors under one name are one line, which goes to the first of them */
  const merge = (list) => list.reduce((out, x) => { const last = out[out.length - 1]; if (last && last.name === x.name) last.nodes.push(...x.nodes); else out.push({ name: x.name, nodes: [...x.nodes] }); return out; }, []);

  /* How far down the window a section's top has to come for it to be the one being read: a third of the way, and lower
     and lower over the last screenful, so the last sections of a page, whose tops never get that far, have their turn. */
  const lineAt = ({ y, vh, max }) => {
    const base = Math.min(400, Math.round(vh / 3));
    const reach = Math.min(vh, max);
    const left = Math.max(0, max - y);
    if (reach <= 0 || left >= reach) return base;
    return base + (vh - base) * (1 - left / reach);
  };
  /* the last section past the line; of cards side by side, the first; at the very top, the first there is */
  const currentAt = (tops, line) => {
    let at = -1;
    tops.forEach((t, i) => { if (t != null && t <= line + 1) at = i; });
    while (at > 0 && tops[at - 1] != null && Math.abs(tops[at - 1] - tops[at]) < 8) at -= 1;
    return tops.length ? Math.max(0, at) : -1;
  };

  return { NAMES, VIEWS, INSIDE, BOX, one, short, nameOf, merge, lineAt, currentAt };
}));

(() => {
  if (typeof document === 'undefined' || !window.dash || window.CC_RAIL) return;
  const R = window.CC_RAIL_RULES;
  const menu = document.getElementById('cc-tabs');
  if (!menu || !menu.parentElement) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const WIDE = window.matchMedia('(min-width: 1200px)');
  const KEY = 'cc-rail-shut-v1';
  let shut = (() => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } })();

  const icon = (d) => { const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; };
  const HIDE = 'M3.5 4h13v12h-13zM8 4v12M13.5 7.5 11 10l2.5 2.5'; const SHOW = 'M3.5 4h13v12h-13zM8 4v12M11 7.5l2.5 2.5-2.5 2.5';

  const rail = el('nav', 'cc-rail'); rail.id = 'cc-rail'; rail.setAttribute('aria-label', 'Sections of the open tab');
  const head = el('div', 'cc-rail-head');
  const to = (y) => window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
  /* how far under the window's top a section stops: under the menu, in a look where it floats (glass.css) */
  const room = () => parseInt(getComputedStyle(document.documentElement).scrollPaddingTop, 10) || 20;
  const title = btn('cc-rail-title', '', () => { to(0); spy(); });
  const fold = btn('cc-rail-fold', '', () => { shut = !shut; try { if (shut) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* private mode: it lasts the visit */ } place(true); });
  const body = el('div', 'cc-rail-body'); body.id = 'cc-rail-body';
  fold.setAttribute('aria-controls', body.id);
  head.append(title, fold); rail.append(head, body);
  menu.after(rail);

  /* ---------- what is on the page ---------- */
  const seen = (n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 24; };
  const PLAIN = /^(link|script|style|table|ul|ol|dl|p|h[1-6]|button|a|svg|input|select|textarea|label|details|span|img|canvas)$/i;
  const headingOf = (n) => { const h = [...n.querySelectorAll('h2, h3, h4')].find((x) => x.getClientRects().length); return h ? R.short(h.textContent) : ''; };
  const sectionsIn = (page) => {
    const more = page.id === 'today' && window.CC_B2_VIEW ? window.CC_B2_VIEW.names : null;
    const inside = R.INSIDE.includes(page.id); const out = [];
    const walk = (n, depth) => {
      for (const c of n.children) {
        const name = R.nameOf(page.id, c.id, [...c.classList], more);
        if (name === '' || (name == null && PLAIN.test(c.tagName)) || !seen(c)) continue;
        if (name) { out.push({ name, nodes: [c] }); continue; }
        if (c.matches(R.BOX) && !(inside && c.classList.contains('cc-card'))) { const h = headingOf(c); if (h) out.push({ name: h, nodes: [c] }); continue; }
        if (depth < 6) walk(c, depth + 1);
      }
    };
    walk(page, 0);
    return R.merge(out);
  };
  const viewsIn = (page) => {
    const bar = R.VIEWS[page.id] && page.querySelector(R.VIEWS[page.id]);
    if (!bar || !seen(bar)) return [];
    return [...bar.querySelectorAll('[role="tab"]')].map((b) => ({ b, name: R.short((b.querySelector('.cc-bw-vname') || b).textContent), open: b.getAttribute('aria-selected') === 'true' }));
  };

  /* ---------- the list ---------- */
  let items = []; let sig = ''; let lock = null; let mark = null; let current = -1;
  const topOf = (x) => { const n = x.nodes.find((y) => y.isConnected); return n ? Math.min(...x.nodes.filter((y) => y.isConnected).map((y) => y.getBoundingClientRect().top)) : null; };
  const go = (i, keyboard) => {
    read(); /* a redraw may have replaced the card since the list was drawn */
    const x = items[i];
    if (x) x.nodes.forEach((n) => n.dispatchEvent(new CustomEvent('cc-open'))); /* a folded list opens when it is gone to (myday.js) */
    const top = x && topOf(x);
    if (top == null) return;
    to(window.scrollY + top - room());
    lock = { name: x.name, y: window.scrollY };
    x.nodes.forEach((n) => { n.classList.add('cc-rail-hit'); setTimeout(() => n.classList.remove('cc-rail-hit'), 1300); });
    if (keyboard) { const n = x.nodes[0]; if (!n.hasAttribute('tabindex')) n.setAttribute('tabindex', '-1'); n.focus({ preventScroll: true }); }
    spy();
  };
  const turn = (i) => {
    const page = pageNow(); const v = page && viewsIn(page)[i];
    if (!v) return;
    if (!v.open) v.b.click();
    const bar = v.b.isConnected ? v.b.parentElement : page.querySelector(R.VIEWS[page.id]);
    if (bar && bar.getBoundingClientRect().top < 0) to(window.scrollY + bar.getBoundingClientRect().top - room());
    lock = null; read(); spy();
  };
  const pageNow = () => { const id = window.dash.activeTab ? window.dash.activeTab() : null; const p = id && document.getElementById(id); return p && !p.hidden ? p : [...document.querySelectorAll('.cc-page')].find((x) => !x.hidden) || null; };

  /* reads the page, and draws the list again only when it says something else */
  function read() {
    const page = pageNow();
    if (!page) return;
    const tab = document.getElementById('tab-' + page.id);
    const label = tab ? R.one([...tab.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')) : '';
    const views = viewsIn(page);
    items = sectionsIn(page);
    const now = JSON.stringify([page.id, label, views.map((v) => [v.name, v.open]), items.map((x) => x.name)]);
    if (now === sig) return;
    sig = now; current = -1;
    const had = body.contains(document.activeElement) ? document.activeElement.textContent : null; /* the line in hand keeps the cursor */
    const back = () => { if (had == null) return; const b = [...body.querySelectorAll('button')].find((x) => x.textContent === had); if (b) b.focus({ preventScroll: true }); };
    const dot = tab && tab.querySelector('.cc-dot');
    title.replaceChildren(...(dot ? [Object.assign(el('i', 'cc-dot'), { style: `background:${dot.style.background}` })] : []), el('span', null, label));
    title.title = 'Back to the top of the page';
    const list = el('ul', 'cc-rail-list');
    items.forEach((x, i) => { const li = el('li'); const b = btn('cc-rail-item', x.name, (e) => go(i, e.detail === 0)); li.append(b); list.append(li); });
    mark = el('span', 'cc-rail-mark'); mark.setAttribute('aria-hidden', 'true'); mark.hidden = true; list.append(mark);
    if (!views.length) { body.replaceChildren(list); back(); return; }
    const ul = el('ul', 'cc-rail-views');
    views.forEach((v, i) => {
      const li = el('li'); const b = btn('cc-rail-view', v.name, () => turn(i)); b.setAttribute('aria-expanded', String(v.open)); li.append(b);
      if (v.open && items.length) li.append(list);
      ul.append(li);
    });
    body.replaceChildren(ul); back();
  }
  /* which section is being read */
  function spy() {
    if (rail.hidden || shut) return;
    const all = [...body.querySelectorAll('.cc-rail-item')];
    if (!all.length || all.length !== items.length) return;
    const d = document.documentElement; const y = window.scrollY;
    if (lock && Math.abs(lock.y - y) > 4) lock = null;
    const chosen = lock ? items.findIndex((x) => x.name === lock.name) : -1;
    const at = chosen >= 0 ? chosen : R.currentAt(items.map(topOf), R.lineAt({ y, vh: d.clientHeight, max: d.scrollHeight - d.clientHeight }));
    if (at === current) return;
    current = at;
    all.forEach((b, i) => { if (i === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    const b = all[at];
    if (!mark || !b) return;
    mark.hidden = false; mark.style.transform = `translateY(${b.offsetTop}px)`; mark.style.height = b.offsetHeight + 'px';
    const up = b.getBoundingClientRect(); const box = body.getBoundingClientRect(); /* a list longer than the window keeps the marked line in sight */
    if (up.top < box.top) body.scrollTop -= box.top - up.top + 8; else if (up.bottom > box.bottom) body.scrollTop += up.bottom - box.bottom + 8;
  }

  /* ---------- on, off, and when the page changes ---------- */
  const place = (moved) => {
    rail.hidden = !WIDE.matches; rail.classList.toggle('cc-rail-shut', shut); body.hidden = shut; title.hidden = shut;
    document.body.classList.toggle('cc-rail-on', WIDE.matches && !shut);
    fold.replaceChildren(icon(shut ? SHOW : HIDE)); fold.setAttribute('aria-expanded', String(!shut));
    fold.title = shut ? 'Show the list of sections' : 'Hide the list of sections'; fold.setAttribute('aria-label', fold.title);
    if (!rail.hidden && !shut) { read(); spy(); }
    if (moved) window.dispatchEvent(new Event('resize')); /* the page is wider or narrower now: charts take their new width */
  };
  let due = 0;
  const later = () => { if (due || rail.hidden || shut || document.body.classList.contains('cc-locked')) return; due = setTimeout(() => { due = 0; read(); spy(); }, 160); };
  let frame = 0;
  window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; spy(); }); }, { passive: true });
  window.addEventListener('resize', later);
  WIDE.addEventListener('change', () => place(false));
  new MutationObserver(later).observe(menu.parentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'aria-selected', 'data-old'] });
  new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ['class'] }); /* signed in: the page shows */
  place(false);
  window.CC_RAIL = { read, items: () => items.map((x) => x.name), tops: () => items.map(topOf) };
})();
