/* The menu (public passcode-locked site only; loaded after health.js).

   Hemang, Dec 24, 2026, asked for together:
   - the 19 tabs stand in sections: My day, Campaigns, People, Business and legal, Data. The markup, the wide-screen
     styles and the script that opens a section are in site/index.html, so the menu works without this file;
   - on a phone every section opens from one Menu button, with Ask Claude, Logins, Activity, Reload and Sign out under
     them, so the page starts with the page and not with seven rows of tabs;
   - a person whose login may change which tabs it sees (backend/logins.js canChooseTabs) can put tabs away and bring
     them back. It never adds one: only the tabs a manager gave them are offered. The choice is kept with the login
     (backend/prefs.js hidden_tabs) and mirrored on the device, so the row is right before the backend has answered.
     A tab put away still opens from a link or a button on another tab, and shows in the row while it is open.

   A self-contained add-on. Undo: drop the two files; every tab is then in the row again. */
(() => {
  'use strict';
  if (window.CC_NAV) return;
  const nav = document.getElementById('cc-tabs');
  const menuBtn = document.getElementById('cc-menubtn');
  if (!nav) return;
  const KEY = 'cc-hidden-tabs-v1';
  const PHONE = window.matchMedia('(max-width: 760px)');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const tabs = () => [...nav.querySelectorAll('.cc-tab[data-tab]')];
  const label = (t) => (t ? t.textContent.replace(/\s+/g, ' ').trim() : '');
  const user = () => (window.CC_SIGNIN && typeof window.CC_SIGNIN.user === 'function' ? window.CC_SIGNIN.user() : null);

  /* ---------------------------------------------------------------- the tabs a person has put away */
  let away = new Set();
  const can = () => { const u = user(); return Boolean(u && !u.team && !u.demo && !window.__DEMO_LIVE__ && !window.__DEMO_USER__ && (u.owner || (u.perms || []).includes('views'))); };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (err) { return {}; } };
  const write = (name, ids) => { try { const all = read(); if (ids.length) all[name] = ids; else delete all[name]; localStorage.setItem(KEY, JSON.stringify(all)); } catch (err) { /* private mode: the backend still holds it */ } };
  const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const apply = () => {
    const on = can();
    const given = tabs().filter((t) => !t.hidden);
    const keep = given.filter((t) => !away.has(t.dataset.tab));
    /* never an empty row: when nothing would be left (a manager took the kept tabs away), everything given shows */
    tabs().forEach((t) => t.toggleAttribute('data-away', on && keep.length > 0 && away.has(t.dataset.tab)));
    if (chooseBtn) chooseBtn.hidden = !on;
    const more = nav.querySelector('[data-more="choose"]');
    if (more) more.hidden = !on;
  };
  const call = async (method, body) => {
    const u = window.CC_USER;
    const at = String(window.CC_ASK_URL || '').replace(/\/+$/, '');
    if (!u || !u.name || !u.auth || !at) throw new Error('Sign in again to save this.');
    let res;
    try { res = await fetch(at + '/prefs', { method, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined }); } catch (err) { throw new Error('The dashboard’s backend didn’t answer. Try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || 'That could not be saved. Try again.');
    return j.prefs || {};
  };
  const load = () => {
    const u = user();
    if (!u || !can()) { away = new Set(); apply(); return; }
    away = new Set(read()[u.name] || []);
    apply();
    call('GET').then((p) => {
      const ids = list(p.hidden_tabs);
      write(u.name, ids);
      away = new Set(ids);
      apply();
    }).catch(() => { /* the device's copy stands */ });
  };

  /* ---------------------------------------------------------------- choosing them */
  let chooseBtn = null;
  const dlg = el('dialog', 'cc-nav-dlg');
  dlg.setAttribute('aria-labelledby', 'cc-nav-title');
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const choose = () => {
    if (!can()) return;
    close();
    const pick = new Set(tabs().filter((t) => !t.hidden && !away.has(t.dataset.tab)).map((t) => t.dataset.tab));
    const box = el('div', 'cc-nav-panel');
    const h = el('h2', null, 'Your tabs'); h.id = 'cc-nav-title';
    const err = el('p', 'cc-nav-err'); err.setAttribute('role', 'alert'); err.hidden = true;
    const grid = el('div', 'cc-nav-grid');
    nav.querySelectorAll('.cc-tabgroup').forEach((g) => {
      const mine = [...g.querySelectorAll('.cc-tab[data-tab]')].filter((t) => !t.hidden);
      if (!mine.length) return;
      const fs = el('fieldset', 'cc-nav-fs');
      fs.append(el('legend', null, g.getAttribute('aria-label')));
      mine.forEach((t) => {
        const lab = el('label', 'cc-nav-check');
        const c = el('input'); c.type = 'checkbox'; c.checked = pick.has(t.dataset.tab);
        c.addEventListener('change', () => { if (c.checked) pick.add(t.dataset.tab); else pick.delete(t.dataset.tab); });
        lab.append(c, el('span', null, label(t)));
        fs.append(lab);
      });
      grid.append(fs);
    });
    const save = btn('cc-nav-go', 'Save', async () => {
      const ids = tabs().filter((t) => !t.hidden && !pick.has(t.dataset.tab)).map((t) => t.dataset.tab);
      if (!pick.size) { err.textContent = 'Keep at least one tab.'; err.hidden = false; return; }
      const u = user();
      save.disabled = true; save.textContent = 'Saving…'; err.hidden = true;
      try {
        const p = await call('POST', { key: 'hidden_tabs', value: ids.join(',') });
        const saved = list(p.hidden_tabs);
        if (u) write(u.name, saved);
        away = new Set(saved);
        apply();
        dlg.close();
      } catch (e) { err.textContent = e.message; err.hidden = false; save.disabled = false; save.textContent = 'Save'; }
    });
    const acts = el('div', 'cc-nav-acts');
    acts.append(btn('cc-go', 'Show them all', () => { grid.querySelectorAll('input').forEach((c) => { if (!c.checked) { c.checked = true; c.dispatchEvent(new Event('change')); } }); }), btn('cc-go', 'Cancel', () => dlg.close()), save);
    box.append(h, el('p', 'cc-nav-sub', 'Untick a tab to put it away. It is still yours, so you can bring it back here at any time, and only your own row changes.'), grid, err, acts);
    dlg.replaceChildren(box);
    if (!dlg.isConnected) document.body.append(dlg);
    dlg.showModal();
  };

  /* ---------------------------------------------------------------- the phone's menu */
  const more = el('div', 'cc-menu-more');
  const press = (find) => () => { const b = find(); close(); if (b) b.click(); };
  const rowBtn = (key, text, fn) => { const b = btn('cc-menu-row', text, fn); b.dataset.more = key; return b; };
  const findBtn = (sel) => () => document.querySelector(sel);
  const askBtn = () => document.querySelector('#cc-find .cc-ask-open');
  const top = el('div', 'cc-menu-top');
  top.append(el('strong', null, 'Menu'), btn('cc-go', 'Close', () => close(true)));
  const fresh = el('p', 'cc-menu-fresh');
  more.append(
    rowBtn('ask', 'Ask Claude', press(askBtn)),
    rowBtn('logins', 'Logins', press(findBtn('#cc-usr-open'))),
    rowBtn('activity', 'Activity', press(findBtn('#cc-act-open'))),
    rowBtn('choose', 'Choose tabs', () => choose()),
    rowBtn('reload', 'Reload dashboard', () => { const b = document.querySelector('.cc-reloadfab'); close(); if (b) b.click(); else location.reload(); }),
    rowBtn('out', 'Sign out', press(findBtn('#cc-lock'))),
    fresh,
  );
  nav.prepend(top);
  nav.append(more);
  const syncMore = () => {
    const has = { ask: askBtn(), logins: document.getElementById('cc-usr-open'), activity: document.getElementById('cc-act-open'), out: document.getElementById('cc-lock') };
    more.querySelectorAll('[data-more]').forEach((b) => { const k = b.dataset.more; if (k in has) b.hidden = !has[k] || has[k].hidden; });
    const lock = has.out;
    const outBtn = more.querySelector('[data-more="out"]');
    if (lock && outBtn) outBtn.textContent = lock.textContent.includes('·') ? `Sign out (${lock.textContent.split('·')[0].trim()})` : 'Sign out';
    const r = document.getElementById('cc-refreshed');
    fresh.textContent = r ? r.textContent.trim() : '';
  };
  function close(focus) {
    if (!nav.classList.contains('is-open')) return;
    nav.classList.remove('is-open');
    document.body.classList.remove('cc-menu-on');
    if (menuBtn) { menuBtn.setAttribute('aria-expanded', 'false'); if (focus) menuBtn.focus(); }
  }
  const openMenu = () => {
    syncMore();
    nav.classList.add('is-open');
    document.body.classList.add('cc-menu-on');
    nav.scrollTop = 0;
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
    const on = tabs().find((t) => t.getAttribute('aria-selected') === 'true') || top.querySelector('button');
    if (on) on.focus({ preventScroll: true });
  };
  if (menuBtn) menuBtn.addEventListener('click', () => (nav.classList.contains('is-open') ? close(true) : openMenu()));
  nav.addEventListener('click', (e) => { if (e.target.closest('.cc-tab') && nav.classList.contains('is-open')) { close(); window.scrollTo(0, 0); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { e.preventDefault(); close(true); } });

  /* the Menu button carries the name of the open tab, since the row that shows it is folded away on a phone */
  const nameMenu = () => {
    if (!menuBtn) return;
    const on = tabs().find((t) => t.getAttribute('aria-selected') === 'true');
    const s = menuBtn.querySelector('span');
    if (s) s.textContent = label(on) || 'Menu';
    menuBtn.setAttribute('aria-label', `Menu, ${label(on) || 'no tab'} is open`);
  };
  new MutationObserver(nameMenu).observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });

  /* On a phone the data health pill joins the header, where it covers nothing; the header's own styles show it only
     while something is behind. On a wide screen it floats top right as before. */
  const slot = el('div', 'cc-headnote');
  const head = document.querySelector('.cc-head');
  if (head) head.append(slot);
  const placePill = () => {
    const pill = document.querySelector('.cc-health');
    if (!pill) return;
    if (PHONE.matches) { if (pill.parentElement !== slot) slot.append(pill); } else if (pill.parentElement === slot) document.body.append(pill);
  };
  new MutationObserver(placePill).observe(document.body, { childList: true });
  PHONE.addEventListener('change', () => { placePill(); if (!PHONE.matches) close(); });
  placePill();

  /* ---------------------------------------------------------------- mounting */
  const mount = () => {
    if (!chooseBtn) {
      const host = document.getElementById('cc-find');
      if (host) { chooseBtn = btn('cc-nav-open', 'Choose tabs', choose); chooseBtn.title = 'Put away the tabs you don’t use, and bring them back'; chooseBtn.hidden = true; host.append(chooseBtn); }
    } else if (chooseBtn.parentElement) chooseBtn.parentElement.append(chooseBtn); /* always last in the row */
    load();
    nameMenu();
  };
  document.addEventListener('cc-signin', () => setTimeout(mount, 0));
  document.addEventListener('cc-perms', () => setTimeout(load, 0));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.CC_NAV = { choose, open: openMenu, close, away: () => [...away], phone: () => PHONE.matches };
})();
