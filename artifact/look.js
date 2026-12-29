/* A second look for the whole page (Hemang, Dec 29, 2026: "something that I can look at if we change everything in terms
   of the UI itself to feel more Apple-like").

   The page underneath is the same: every tab, list, button and rule stays where it is. This file only puts the parts
   that move you around into other places, and look.css draws everything again:
   - one sidebar in place of the two rows of tabs and the list beside the page: the five sections, their tabs, and under
     the open tab its own sections (the same list, artifact/rail.js, standing inside it);
   - a bar on top that holds the search and Ask Claude, and takes the tab's name once the large title has scrolled away;
   - under 1100 px the sidebar is put away: the five sections stand in the bar, on a phone at the foot of the screen,
     and the open section's tabs in a row under the title.

   Off unless somebody turns it on (CC_LOOK.set('apple')); that browser remembers. set('') puts every part back.
   A self-contained add-on. Undo: drop the two files. */
(() => {
  'use strict';
  if (window.CC_LOOK) return;
  const root = document.documentElement;
  const menu = document.getElementById('cc-tabs');
  const shell = document.querySelector('.cc-shell');
  const grid = document.getElementById('top');
  if (!menu || !shell || !grid) return;
  const KEY = 'cc-look-v1';
  const PHONE = window.matchMedia('(max-width: 760px)');
  const WIDE = window.matchMedia('(min-width: 1100px)');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, fn) => { const b = el('button', cls); b.type = 'button'; b.addEventListener('click', fn); return b; };

  /* ---------- the marks: one line drawing a tab, on a tile in its own color ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  const MARK = {
    myday: ['#ff9500', 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6M12 3.2v1.7M12 19.1v1.7M3.2 12h1.7M19.1 12h1.7M5.8 5.8 7 7M17 17l1.2 1.2M18.2 5.8 17 7M7 17l-1.2 1.2'],
    overview: ['#8e8e93', 'M5 5h5.2v5.2H5zM13.8 5H19v5.2h-5.2zM5 13.8h5.2V19H5zM13.8 13.8H19V19h-5.2z'],
    today: ['#007aff', 'M9 5.6a2.9 2.9 0 1 0 0 5.8 2.9 2.9 0 0 0 0-5.8M3.6 18.6c.3-3.2 2.4-4.9 5.4-4.9s5.1 1.7 5.4 4.9M15.6 6.2a2.5 2.5 0 0 1 0 4.8M16.9 14.1c2.1.5 3.4 2 3.6 4.5'],
    fn: ['#34c759', 'M12 4.4a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6M6.2 14.6a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6M17.8 14.6a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6M10.9 8.8l-3.6 6M13.1 8.8l3.6 6M8.6 16.9h6.8'],
    icp: ['#ff6b2c', 'M12 4.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6M12 11.9v.2'],
    mc: ['#5856d6', 'M12 4.2l7 3.6v8.4l-7 3.6-7-3.6V7.8zM5 7.8l7 3.6 7-3.6M12 11.4v8.4'],
    bb: ['#e6a100', 'M19.6 4.6 4.6 10.9l5.6 2.5 2.4 5.8zM19.6 4.6l-9.4 8.8'],
    gaps: ['#af52de', 'M4.6 5.4h14.8l-5.7 6.9v6l-3.4-1.8v-4.2z'],
    res: ['#30b0c7', 'M10.6 5a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2M14.8 14.8l4.4 4.4'],
    pt: ['#5e7ce2', 'M5.6 19.4V6.2c0-.7.4-1.1 1.1-1.1h6.2c.7 0 1.1.4 1.1 1.1v13.2M14 10.4h3.4c.7 0 1 .4 1 1v8M4.2 19.4h15.6M8.4 8.6h2.8M8.4 11.8h2.8M8.4 15h2.8'],
    mn: ['#007aff', 'M12 4.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6M12 8a2.6 2.6 0 1 0 0 5.2A2.6 2.6 0 0 0 12 8M7.2 18c.8-2 2.5-3 4.8-3s4 1 4.8 3'],
    wi: ['#ff2d55', 'M7 4.6a2 2 0 1 0 0 4 2 2 0 0 0 0-4M7 15.4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 7.4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M7 8.6v6.8M17 11.4c0 3.2-6.4 2-8.6 4.6'],
    ws: ['#ff3b30', 'M5.4 11.4h13.2v7.8H5.4zM4.4 8.2h15.2v3.2H4.4zM12 8.2v11M12 8.2C10.2 4.4 6.8 5 7.6 7.2c.3.7 2 1 4.4 1 2.4 0 4.1-.3 4.4-1C17.2 5 13.8 4.4 12 8.2'],
    deals: ['#28a745', 'M5.6 8.2h12.8c.9 0 1.4.5 1.4 1.4v7.6c0 .9-.5 1.4-1.4 1.4H5.6c-.9 0-1.4-.5-1.4-1.4V9.6c0-.9.5-1.4 1.4-1.4M9 8V6.6c0-.8.4-1.2 1.2-1.2h3.6c.8 0 1.2.4 1.2 1.2V8M4.4 12.6h15.2'],
    pipeline: ['#5856d6', 'M5.4 18.8v-6M10 18.8V8.4M14.6 18.8v-8M19 18.8V5.4'],
    ref: ['#ff9500', 'M4.6 17.8c.5-4.9 3.4-7.6 8-7.6V6.4l6.8 5.8-6.8 5.8v-3.8c-3.6 0-6 .9-8 3.6z'],
    acct: ['#34a0a4', 'M7.4 4.4h9.2c.8 0 1.3.5 1.3 1.3v12.6c0 .8-.5 1.3-1.3 1.3H7.4c-.8 0-1.3-.5-1.3-1.3V5.7c0-.8.5-1.3 1.3-1.3M9 8h6M9.2 11.8h.1M12 11.8h.1M14.8 11.8h.1M9.2 15.4h.1M12 15.4h.1M14.8 15.4h.1'],
    legal: ['#8e8e93', 'M7 4.2h6.8L18 8.4v11.4H7zM13.6 4.4v4.2h4.2M9.4 15.8c1.2-2.2 2.1-2.2 2.5 0 .3.9 1 .7 2.6-.5'],
    qa: ['#30b0c7', 'M12 4l6.4 2.4v5c0 4-2.6 6.9-6.4 8.4-3.8-1.5-6.4-4.4-6.4-8.4v-5zM9.2 11.8l2.1 2.1 3.7-4'],
    cos: ['#5856d6', 'M12 4.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6M12 7.8V12l2.8 1.8'],
    any: ['#8e8e93', 'M12 5.4a6.6 6.6 0 1 0 0 13.2 6.6 6.6 0 0 0 0-13.2'],
  };
  const SEC = { day: 'myday', camp: 'today', people: 'mn', biz: 'deals', data: 'qa' };
  const SHORT = { biz: 'Business' };
  const svg = (d, cls) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; };
  const LOCK = 'M8 11V8.4a4 4 0 0 1 8 0V11M7 11h10v8H7z';
  const PANEL = 'M6 5.4h12c1 0 1.6.6 1.6 1.6v10c0 1-.6 1.6-1.6 1.6H6c-1 0-1.6-.6-1.6-1.6V7c0-1 .6-1.6 1.6-1.6M9.6 5.6v12.8';
  const SPARK = 'M12 4.2c.7 4.4 3.2 6.9 7.6 7.6-4.4.7-6.9 3.2-7.6 7.6-.7-4.4-3.2-6.9-7.6-7.6 4.4-.7 6.9-3.2 7.6-7.6z';

  /* ---------- what the menu says now ---------- */
  const tabsOf = (g) => [...g.querySelectorAll('.cc-tab[data-tab]')].filter((t) => !t.hidden && (!t.hasAttribute('data-away') || t.getAttribute('aria-selected') === 'true'));
  const nameOf = (t) => [...t.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const isOpen = (t) => t.getAttribute('aria-selected') === 'true';
  const groups = () => [...menu.querySelectorAll('.cc-tabgroup')].map((g) => ({ id: g.dataset.group, name: g.getAttribute('aria-label') || '', tabs: tabsOf(g) })).filter((g) => g.tabs.length);
  const press = (t) => { if (!t) return; if (!isOpen(t)) t.click(); window.scrollTo({ top: 0, behavior: 'instant' }); drawer(false); };

  /* ---------- the parts ---------- */
  const side = el('aside', 'lk-side'); side.id = 'lk-side'; side.setAttribute('aria-label', 'Menu');
  const brand = el('div', 'lk-brand'); const list = el('nav', 'lk-nav'); list.setAttribute('aria-label', 'Tabs'); const foot = el('div', 'lk-foot');
  side.append(brand, list, foot);
  const veil = el('div', 'lk-veil'); veil.addEventListener('click', () => drawer(false));
  const bar = el('header', 'lk-bar');
  const turn = btn('lk-turn', () => (WIDE.matches ? pin() : drawer(!root.classList.contains('lk-open')))); turn.append(svg(PANEL)); turn.setAttribute('aria-controls', side.id); turn.setAttribute('aria-label', 'Menu');
  const where = el('span', 'lk-where'); const secs = el('nav', 'lk-secs'); secs.setAttribute('aria-label', 'Sections'); const slot = el('div', 'lk-slot');
  const askNow = btn('lk-ask', () => { const a = document.querySelector('.cc-ask-open'); if (a) a.click(); }); askNow.append(svg(SPARK)); askNow.setAttribute('aria-label', 'Ask');
  bar.append(turn, where, secs, slot, askNow);
  const large = el('div', 'lk-large'); const h = el('h1'); const fresh = el('p', 'lk-fresh'); large.append(h, fresh);
  const subs = el('nav', 'lk-subs'); subs.setAttribute('aria-label', 'Tabs of this section');

  /* ---------- drawing ---------- */
  let sig = '';
  const draw = (force) => {
    if (!on) return;
    const gs = groups(); const open = gs.flatMap((g) => g.tabs).find(isOpen); const inG = open && gs.find((g) => g.tabs.includes(open));
    const now = JSON.stringify(gs.map((g) => [g.id, g.tabs.map((t) => [t.dataset.tab, nameOf(t), isOpen(t), Boolean(t.querySelector('.cc-demo-lock'))])]));
    const text = open ? nameOf(open) : '';
    if (h.textContent !== text) h.textContent = text;
    if (where.textContent !== text) where.textContent = text;
    root.dataset.tab = open ? open.dataset.tab : '';
    if (now === sig && !force) { rail(); return; }
    sig = now;
    list.replaceChildren(...gs.map((g) => {
      const s = el('section', 'lk-group'); s.dataset.group = g.id;
      if (g.id !== 'day') s.append(el('h2', null, g.name));
      const ul = el('ul');
      g.tabs.forEach((t) => {
        const li = el('li'); const b = btn('lk-row', () => press(t)); const m = MARK[t.dataset.tab] || MARK.any; const tile = el('span', 'lk-tile'); tile.style.setProperty('--tile', m[0]); tile.append(svg(m[1]));
        b.append(tile, el('span', 'lk-name', nameOf(t))); b.dataset.tab = t.dataset.tab;
        if (t.querySelector('.cc-demo-lock')) { const k = svg(LOCK, 'lk-locked'); b.append(k); b.title = 'Not open in this login'; }
        if (isOpen(t)) b.setAttribute('aria-current', 'page');
        li.append(b); ul.append(li);
      });
      s.append(ul); return s;
    }));
    secs.replaceChildren(...gs.map((g) => {
      const b = btn('lk-sec', () => { const s = menu.querySelector(`.cc-sec[data-sec="${g.id}"]`); if (g === inG) window.scrollTo({ top: 0, behavior: 'smooth' }); else if (s && !s.hidden) { s.click(); window.scrollTo({ top: 0, behavior: 'instant' }); } else press(g.tabs[0]); });
      b.append(svg((MARK[SEC[g.id]] || MARK.any)[1]), el('span', null, SHORT[g.id] || g.name)); if (g === inG) b.setAttribute('aria-current', 'true'); return b;
    }));
    subs.hidden = !inG || inG.tabs.length < 2;
    subs.replaceChildren(...(inG ? inG.tabs : []).map((t) => { const b = btn('lk-sub', () => press(t)); b.textContent = nameOf(t); if (isOpen(t)) b.setAttribute('aria-current', 'page'); return b; }));
    rail();
    const mine = list.querySelector('.lk-row[aria-current]'); if (mine && list.scrollHeight > list.clientHeight) { const y = mine.offsetTop - list.offsetTop; if (y < list.scrollTop || y + 160 > list.scrollTop + list.clientHeight) list.scrollTop = y - 60; }
    const at = subs.querySelector('[aria-current]'); if (at && subs.scrollWidth > subs.clientWidth) subs.scrollLeft = at.offsetLeft - (subs.clientWidth - at.offsetWidth) / 2;
  };
  /* the open tab's own sections stand under its line */
  const R = document.getElementById('cc-rail');
  const rail = () => { const at = list.querySelector('.lk-row[aria-current]'); if (R && at && R.parentElement !== at.parentElement) { keep(R); at.parentElement.append(R); } };
  const says = () => { const n = document.getElementById('cc-refreshed'); const t = n ? n.textContent.replace(/\s+/g, ' ').trim() : ''; const ct = /\(([^)]*CT)\)/.exec(t); fresh.textContent = ct ? 'Updated ' + ct[1] : ''; fresh.title = t; };

  /* ---------- moving a part, and putting it back ---------- */
  const home = new Map();
  const keep = (n) => { if (!home.has(n)) { const c = document.createComment(''); n.before(c); home.set(n, c); } };
  const move = (n, to) => { if (!n || n.parentElement === to) return; keep(n); to.append(n); };
  const back = (n) => { const c = home.get(n); if (c) { c.replaceWith(n); home.delete(n); } };
  const drawer = (yes) => { root.classList.toggle('lk-open', Boolean(yes)); turn.setAttribute('aria-expanded', String(WIDE.matches ? !root.classList.contains('lk-shut') : Boolean(yes))); };
  const pin = () => { root.classList.toggle('lk-shut'); drawer(false); window.dispatchEvent(new Event('resize')); };
  const place = () => {
    if (!on) return;
    const find = document.getElementById('cc-find'); const logo = document.querySelector('.cc-demo-logoplate'); const title = document.querySelector('.cc-head h1'); const note = document.querySelector('.cc-demo-banner');
    if (PHONE.matches) back(find); else move(find, slot);
    if (note) { if (WIDE.matches) { keep(note); foot.before(note); } else { back(note); keep(note); large.before(note); } }
    if (logo) move(logo, brand);
    if (title && !brand.querySelector('b')) brand.prepend(el('b', null, title.textContent)); else if (title) brand.querySelector('b').textContent = title.textContent;
    move(document.getElementById('cc-lock'), foot);
    drawer(false); draw(true); says();
  };

  /* ---------- on and off ---------- */
  let on = false; let frame = 0;
  const under = () => { frame = 0; bar.classList.toggle('is-under', window.scrollY > 46); };
  const scrolled = () => { if (!frame) frame = requestAnimationFrame(under); };
  const watch = new MutationObserver(() => draw());
  const late = new MutationObserver(says);
  const type = () => { /* the system's own typeface where there is one (a Mac, an iPhone); Inter stands in elsewhere */
    if (document.getElementById('lk-type')) return;
    const l = el('link'); l.id = 'lk-type'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap'; document.head.append(l);
  };
  const enter = () => {
    on = true; type(); root.dataset.look = 'apple';
    document.body.prepend(side, veil); shell.prepend(bar); const first = grid.querySelector('.cc-page'); grid.insertBefore(large, first); grid.insertBefore(subs, first);
    place();
    watch.observe(menu, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-selected', 'hidden', 'data-away', 'aria-current'] });
    const r = document.getElementById('cc-refreshed'); if (r) late.observe(r, { childList: true, characterData: true, subtree: true });
    window.addEventListener('scroll', scrolled, { passive: true }); under();
  };
  const leave = () => {
    on = false; watch.disconnect(); late.disconnect(); window.removeEventListener('scroll', scrolled);
    [...home.keys()].forEach(back); [side, veil, bar, large, subs].forEach((n) => n.remove()); sig = '';
    delete root.dataset.look; delete root.dataset.tab; root.classList.remove('lk-open', 'lk-shut');
  };
  const set = (name, quiet) => {
    const want = name === 'apple';
    if (want !== on) { (want ? enter : leave)(); window.dispatchEvent(new Event('resize')); document.dispatchEvent(new CustomEvent('cc-look', { detail: { look: want ? 'apple' : '' } })); }
    if (!quiet) { try { if (want) localStorage.setItem(KEY, 'apple'); else localStorage.removeItem(KEY); } catch (err) { /* private mode: it lasts the visit */ } }
  };
  PHONE.addEventListener('change', place); WIDE.addEventListener('change', place);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('lk-open')) drawer(false); });
  document.addEventListener('cc-signin', () => place());
  window.addEventListener('load', () => place());
  window.CC_LOOK = { set, get: () => (on ? 'apple' : '') };
  let kept = ''; try { kept = localStorage.getItem(KEY) || ''; } catch (err) { kept = ''; }
  if (kept === 'apple' || root.dataset.lookstart === 'apple') set('apple', true);
})();
