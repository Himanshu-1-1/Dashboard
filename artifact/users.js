/* Logins (public passcode-locked site only; loaded after activity.js).

   For the people who manage logins (Hemang, Dec 11, 2026: "a screen for user management"; Hemang, Mack and Himanshu to
   begin with): a Logins button beside the search opens a dialog listing who can open the dashboard, what each person
   can do and which tabs they see. A manager can add a person, change what they can do or see, give them a new
   password, sign them out of every device, remove them, and retire the shared passcode. Every rule is checked by the
   backend (backend/logins.js); this file only asks.

   A password is made here and shown once. It never leaves the browser: the page turns it into a verifier
   (window.CC_VERIFIER, the same one the sign-in uses) and only that goes to the backend. Nothing is kept on the
   device.

   A self-contained add-on: it watches the page and changes none of the other files. Undo: drop the two files. */
(() => {
  'use strict';
  if (window.CC_LOGINS) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || API_URL || '').replace(/\/+$/, '');

  const TZ = { CT: 'America/Chicago', IST: 'Asia/Kolkata' };
  const NAME_RE = /^[A-Za-z][A-Za-z .'-]{0,39}$/;
  const PW_MIN = 16;
  const PW_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
  const PERM_HELP = {
    zoho: 'Can change Zoho from the dashboard (Priority, owner, tasks, meetings, new deals), one confirmed change at a time, and save edited messages for everyone. Needs all the data.',
    marks: 'Can tick things off for everyone: a message or a wish as sent, no answer needed, and who is on a wish list. Changes nothing in Zoho. Comes with Changes Zoho. Needs all the data.',
    legal: 'Can use Legal review.',
    activity: 'Can see the activity log: who used the dashboard and what they changed. Needs all the data.',
    manage: 'Can open this screen and manage other people’s logins, never their own, and never give what they don’t have themselves.',
    views: 'Can put away tabs they were given and bring them back, for themselves only. It never adds a tab.',
  };
  /* What this manager may give (GET /logins `give`): one of the three may give anything; anyone else only what their
     own login has. The backend checks it again; here it only keeps a box from being ticked for nothing. */
  const GIVE = () => (S.data && S.data.give) || { all: true };
  const mayGive = {
    perm: (k) => { const g = GIVE(); return g.all || (g.perms || []).includes(k); }, /* the backend counts Marks things done as held by whoever changes Zoho */
    everyTab: () => { const g = GIVE(); return g.all || !g.tabs; },
    tab: (id) => { const g = GIVE(); return g.all || ((!g.tabs || g.tabs.includes(id)) && (id !== ((S.data.rules || {}).pay_tab) || g.pay)); },
    role: (k) => { const g = GIVE(); if (g.all) return true; const R = S.data.rules || {}; if (k === R.demo_role) return true; if (k === R.pay_role && !g.pay) return false; return g.full || (R.role_parts || {})[k] !== null; },
  };
  const NOT_YOURS = 'Your own login doesn’t have this, so you can’t give it.';
  /* Roles (Dec 11, 2026; backend/scope.js): with the tabs, they decide what data reaches a person's browser. */
  const ROLE_HELP = {
    sales: 'The campaigns, contacts and deals. Opens all the data.',
    accounting: 'My day shows their tasks, what falls due in the next few days (the month-end countdown, bills to pay, projects that may be finished) and the billing work; the Accounting tab. On its own, opens only the accounting data.',
    legal: 'My day is one task list: reviews waiting to be signed off, open legal items, documents out for signature and their own tasks. On its own, opens only the legal data.',
    marketing: 'My day is their own task list, from Jira, their WhatsApp chats and their calls. On its own, opens nothing else.',
    demo: 'For a prospect, one login each. Opens a made-up firm about the size of ours and never a real record; amounts are hidden. The tabs you tick are open to them and the rest show as locked. Nothing they do reaches Zoho or Claude, and what they look at shows in the Activity log. It cannot be combined with another role or with anything a login may change.',
    boxbyte: 'For Box Byte’s own people: the Box Byte tab, where they add Box Byte’s leads to Zoho and keep them up to date (Priority, title, company, LinkedIn, handoff to Mack, notes). With only the Box Byte tab, opens only Box Byte’s leads.',
  };
  const PART_WORDS = {
    accounting: 'the accounting data (signed client deals with their stage history and contracts, the finance mail list, projects that may be finished)',
    legal: 'the legal data (Zoho Sign documents, client deals at Proposals or signed, open legal items)',
    deals: 'every deal, with its stage history',
    boxbyte: 'Box Byte’s leads (their outreach records and the Zoho contacts that are Box Byte’s, with no email or phone)',
  };
  const NEEDS_ALL = ['zoho', 'marks', 'activity'];
  const ACTION_WORD = { brand: 'Logo and colors', add: 'Added', update: 'Changed', password: 'New password', rename: 'Renamed', signout: 'Signed out', remove: 'Removed', retire: 'Retired the shared passcode', import: 'Carried over' };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const str = (v) => (v == null ? '' : String(v));
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();
  const plural = (n, word, many) => `${n} ${n === 1 ? word : many || word + 's'}`;
  const andList = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

  const when = (iso, withTime) => {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    const opt = { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' };
    if (withTime) { opt.hour = 'numeric'; opt.minute = '2-digit'; }
    return d.toLocaleString('en-US', { timeZone: TZ.CT, ...opt }) + (withTime ? ' CT' : '');
  };
  /* Central time on the page, India time on hover */
  const timeNode = (iso, withTime) => {
    const t = el('time', null, when(iso, withTime));
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      t.dateTime = d.toISOString();
      t.title = d.toLocaleString('en-US', { timeZone: TZ.IST, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' IST';
    }
    return t;
  };
  const ago = (iso) => {
    const t = Date.parse(iso);
    if (!iso || Number.isNaN(t)) return '';
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 2) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} h ago`;
    const days = Math.round(h / 24);
    return days < 45 ? plural(days, 'day') + ' ago' : when(iso, false);
  };

  /* ---------- passwords: made here, shown once, never sent ---------- */
  const makePassword = () => {
    const out = [];
    while (out.length < 16) {
      const a = new Uint8Array(32);
      crypto.getRandomValues(a);
      /* 248 is the largest multiple of 31 under 256, so every character is equally likely */
      a.forEach((b) => { if (b < 248 && out.length < 16) out.push(PW_ALPHABET[b % PW_ALPHABET.length]); });
    }
    return [0, 4, 8, 12].map((i) => out.slice(i, i + 4).join('')).join('-');
  };
  const pwProblem = (pw) => {
    const p = str(pw);
    if (p.trim() !== p) return 'A password can’t start or end with a space.';
    if (p.length < PW_MIN) return `Use at least ${PW_MIN} characters.`;
    if (p.length > 200) return 'That password is too long.';
    return '';
  };
  const verifierOf = (pw) => {
    if (typeof window.CC_VERIFIER !== 'function') throw new Error('Reload the page and try again.');
    return window.CC_VERIFIER(pw);
  };
  const copy = async (text, b) => {
    const was = b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch (err) { b.textContent = 'Select and copy it'; }
    setTimeout(() => { if (b.isConnected) b.textContent = was; }, 1800);
  };

  /* ---------- the backend ---------- */
  const call = async (method, path, body) => {
    const u = window.CC_USER;
    if (!u || !u.name || !u.auth) throw new Error('Sign in again to manage logins.');
    let res;
    try {
      res = await fetch(base() + path, { method, cache: 'no-store', headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined });
    } catch (err) { throw new Error('The sign-in service didn’t answer. Check the connection and try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) {
      if (res.status === 401 && window.CC_SIGNIN && typeof window.CC_SIGNIN.recheck === 'function') window.CC_SIGNIN.recheck();
      const e = new Error((j && j.error) || 'That didn’t work. Try again.');
      e.status = res.status; e.code = j && j.code;
      throw e;
    }
    return j;
  };

  /* ---------- the tabs a person can be given (Legal review follows its own permission) ---------- */
  const tabList = () => [...document.querySelectorAll('.cc-tab[data-tab]')]
    .filter((t) => t.dataset.tab !== 'legal')
    .map((t) => ({ id: t.dataset.tab, label: one(t.textContent) }));
  const tabLabel = (id) => { const t = tabList().find((x) => x.id === id); return t ? t.label : id; };

  /* ====================================================================== state */
  const S = {
    data: null, err: '', busy: '', seq: 0,
    open: null,      /* { kind: 'add' | 'edit' | 'password' | 'signout' | 'remove' | 'retire', id } */
    form: null,      /* what is being typed in the open panel */
    formErr: '',
    note: null,      /* { text, tone } the line after a change */
    made: null,      /* { name, password, fresh } a password to hand over, shown once */
    devices: new Set(),
  };
  const meName = () => (window.CC_USER && window.CC_USER.name) || '';

  const dlg = el('dialog', 'cc-usr-dlg');
  dlg.setAttribute('aria-labelledby', 'cc-usr-title');
  const panel = el('div', 'cc-usr-panel');
  /* a list of logins, not a work list: no LinkedIn and Zoho icons beside each name */
  panel.dataset.norl = '1';
  dlg.append(panel);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => {
    /* a password is never left on screen once the dialog is closed */
    S.made = null; S.open = null; S.form = null; S.formErr = '';
    if (location.hash === '#logins') history.replaceState(null, '', location.pathname + location.search);
  });

  const load = async () => {
    const seq = (S.seq += 1);
    S.err = ''; S.busy = S.data ? '' : 'Loading the logins…'; draw();
    try {
      const j = await call('GET', '/logins');
      if (seq !== S.seq) return;
      S.data = j;
    } catch (err) {
      if (seq !== S.seq) return;
      S.err = err.status === 403 ? 'This login can’t manage logins.' : err.message;
    }
    S.busy = ''; draw();
  };

  /* After a change that moves the data key on: what it means, in plain words. */
  const keyLine = (j) => (j && j.rebuild
    ? 'A rebuild has been started, so in a few minutes the data is locked with a new key and nothing kept on a signed-out device opens it.'
    : 'From the next hourly build (at :17 past the hour) the data is locked with a new key, so nothing kept on a signed-out device opens it.');

  const change = async (action, body, done) => {
    if (S.busy) return;
    S.busy = 'Saving…'; S.formErr = ''; draw();
    try {
      const j = await call('POST', '/logins/' + action, body);
      S.data = j;
      S.open = null; S.form = null;
      done(j);
    } catch (err) {
      S.formErr = err.message;
      if (err.code === 'gone') load();
    }
    S.busy = ''; draw();
  };

  /* ====================================================================== drawing */
  const head = () => {
    const h = el('header', 'cc-usr-head');
    const t = el('div', 'cc-usr-titles');
    const h2 = el('h2', null, 'Logins'); h2.id = 'cc-usr-title';
    t.append(h2, el('p', 'cc-usr-sub', `Who can open the dashboard, what each person can do and which tabs they see. ${S.data && S.data.give && S.data.give.owners ? `Only ${S.data.give.owners} can change their own login. ` : ''}Every change is logged with who made it.`));
    const tools = el('div', 'cc-usr-tools');
    if (S.data && !S.open) tools.append(btn('cc-usr-go', 'Add a person', () => openPanel('add')));
    tools.append(btn('cc-go', 'Close', () => dlg.close()));
    h.append(t, tools);
    return h;
  };

  const permPills = (perms) => {
    const box = el('div', 'cc-usr-pills');
    if (!perms.length) { box.append(el('span', 'cc-usr-pill cc-usr-quiet', 'Looks only')); return box; }
    const labels = new Map((S.data.perms || []).map((p) => [p.key, p.label]));
    perms.forEach((p) => { const s = el('span', 'cc-usr-pill', labels.get(p) || p); s.title = PERM_HELP[p] || ''; box.append(s); });
    return box;
  };
  const tabsText = (tabs) => {
    if (!tabs) return 'Every tab';
    const names = tabs.map(tabLabel);
    return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  };

  /* What data a person gets from their roles and tabs: the backend's own rule (GET /logins `rules`), worked out here
     only to say it as the boxes are ticked. */
  const scopeFor = (roles, tabs) => {
    const R = S.data && S.data.rules;
    if (!R) return null;
    const rs = roles && roles.length ? roles : ['sales'];
    if (R.demo_role && rs.includes(R.demo_role)) return { full: false, parts: [], demo: true };
    const allRole = rs.find((r) => R.role_parts[r] === null);
    if (allRole) return { full: true, why: 'role', role: allRole };
    if (!Array.isArray(tabs)) return { full: true, why: 'tabs' };
    const parts = new Set();
    for (const t of tabs) {
      if (!Object.prototype.hasOwnProperty.call(R.tab_parts, t)) return { full: true, why: 'tab', tab: t };
      R.tab_parts[t].forEach((x) => parts.add(x));
    }
    rs.forEach((r) => (R.role_parts[r] || []).forEach((x) => parts.add(x)));
    return { full: false, parts: R.parts.filter((x) => parts.has(x)) };
  };
  /* Payroll travels apart from the rest (backend/scope.js payOf): only to logins that see the Accounting tab. */
  const payFor = (roles, tabs) => {
    const R = S.data && S.data.rules;
    if (!R || !R.pay_tab) return false;
    const rs = roles && roles.length ? roles : ['sales'];
    if (R.demo_role && rs.includes(R.demo_role)) return false;
    return rs.includes(R.pay_role) || !Array.isArray(tabs) || tabs.includes(R.pay_tab);
  };
  const roleLabel = (k) => { const r = ((S.data && S.data.roles) || []).find((x) => x.key === k); return r ? r.label : k; };
  const scopeWords = (sc) => {
    if (!sc) return '';
    if (sc.demo) return 'The made-up demo only: a made-up firm about the size of ours. None of the real data reaches their browser. The tabs ticked are open to them; the others show as locked.';
    if (sc.full) return sc.why === 'role' ? `All the data, because of the ${roleLabel(sc.role)} role.` : sc.why === 'tabs' ? 'All the data, because they see every tab.' : `All the data, because they see ${tabLabel(sc.tab)}, which reads the sales data.`;
    const parts = sc.parts.map((x) => PART_WORDS[x] || x);
    return `Only their own task list${parts.length ? ', plus ' + andList(parts) : ''}. Nothing else reaches their browser.`;
  };
  const scopeShort = (sc) => (sc && sc.demo ? 'The made-up demo only' : !sc || sc.full ? 'All the data' : sc.parts.length ? `Only ${andList(sc.parts)} data` : 'Only their own task list');
  /* the live line under the form: what they will get, and a tick that needs all the data */
  const scopeLine = (form) => {
    const box = el('div', 'cc-usr-scope');
    box.setAttribute('aria-live', 'polite');
    const update = () => {
      const sc = scopeFor([...form.roles], form.some ? tabList().map((t) => t.id).filter((id) => form.tabs.has(id)) : null);
      box.replaceChildren();
      if (!sc) return;
      const p = el('p', 'cc-usr-text');
      const tl = form.some ? tabList().map((t) => t.id).filter((id) => form.tabs.has(id)) : null;
      p.append(el('strong', null, 'Data they get: '), scopeWords(sc), sc.demo ? '' : payFor([...form.roles], tl) ? ' Payroll too, because they see the Accounting tab.' : ' No payroll.');
      box.append(p);
      const wasted = !sc.full ? NEEDS_ALL.filter((k) => form.perms.has(k)) : [];
      if (wasted.length) {
        const labels = new Map((S.data.perms || []).map((x) => [x.key, x.label]));
        box.append(el('p', 'cc-usr-hint cc-usr-warn', `${andList(wasted.map((k) => labels.get(k) || k))} ${wasted.length === 1 ? 'needs' : 'need'} all the data, so ${wasted.length === 1 ? 'it has' : 'they have'} no effect with only part of it.`));
      }
    };
    update();
    return { box, update };
  };

  /* ---------- the form for adding a person or changing one ---------- */
  /* the three who may change their own login may always choose their own tabs, and whoever changes Zoho may tick things
     off: nothing to tick */
  const alwaysOn = (form, key) => Boolean((form.owner && key === 'views') || (key === 'marks' && form.perms.has('zoho')));
  const syncBoxes = (form) => {
    const demo = (S.data && S.data.rules && S.data.rules.demo_role) || null;
    const isDemo = Boolean(demo && form.roles.has(demo));
    (form.roleEls || new Map()).forEach((box, key) => { box.checked = form.roles.has(key); });
    (form.permEls || new Map()).forEach((box, key) => { box.checked = form.perms.has(key) || alwaysOn(form, key); box.disabled = isDemo || alwaysOn(form, key) || !mayGive.perm(key); });
  };
  const roleBoxes = (form) => {
    const fs = el('fieldset', 'cc-usr-fs');
    fs.append(el('legend', null, 'Role'));
    fs.append(el('p', 'cc-usr-hint', 'My day shows each role’s own work. Tick one or more.'));
    ((S.data && S.data.roles) || []).forEach((r) => {
      const lab = el('label', 'cc-usr-check');
      const box = el('input'); box.type = 'checkbox'; box.checked = form.roles.has(r.key);
      if (!mayGive.role(r.key)) { box.disabled = true; lab.title = NOT_YOURS; }
      form.roleEls = form.roleEls || new Map();
      form.roleEls.set(r.key, box);
      box.addEventListener('change', () => {
        const demo = (S.data.rules || {}).demo_role;
        if (box.checked) form.roles.add(r.key); else form.roles.delete(r.key);
        /* the Demo role stands alone: ticking it clears the other roles and what the login may do; ticking another
           role clears it */
        if (demo && box.checked && r.key === demo) { form.roles.clear(); form.roles.add(demo); form.perms.clear(); }
        else if (demo && box.checked) form.roles.delete(demo);
        syncBoxes(form);
        if (form.onChange) form.onChange();
      });
      const txt = el('span');
      txt.append(el('strong', null, r.label), el('span', 'cc-usr-hint', ROLE_HELP[r.key] || ''));
      lab.append(box, txt);
      fs.append(lab);
    });
    return fs;
  };
  const permBoxes = (form) => {
    const fs = el('fieldset', 'cc-usr-fs');
    fs.append(el('legend', null, 'What they can do'));
    fs.append(el('p', 'cc-usr-hint', 'Everyone can open and read the dashboard. Tick what else this person may do.'));
    (S.data.perms || []).forEach((p) => {
      const lab = el('label', 'cc-usr-check');
      const box = el('input'); box.type = 'checkbox'; box.checked = form.perms.has(p.key) || alwaysOn(form, p.key);
      if (!mayGive.perm(p.key)) lab.title = NOT_YOURS;
      form.permEls = form.permEls || new Map();
      form.permEls.set(p.key, box);
      box.disabled = Boolean((S.data.rules || {}).demo_role && form.roles.has(S.data.rules.demo_role)) || alwaysOn(form, p.key) || !mayGive.perm(p.key);
      box.addEventListener('change', () => { if (box.checked) form.perms.add(p.key); else form.perms.delete(p.key); syncBoxes(form); if (form.onChange) form.onChange(); });
      const txt = el('span');
      txt.append(el('strong', null, p.label), el('span', 'cc-usr-hint', p.key === 'views' && alwaysOn(form, p.key) ? `Always on for ${GIVE().owners || 'them'}.` : PERM_HELP[p.key] || ''));
      lab.append(box, txt);
      fs.append(lab);
    });
    return fs;
  };
  const tabBoxes = (form) => {
    const fs = el('fieldset', 'cc-usr-fs');
    fs.append(el('legend', null, 'Tabs they see'));
    const all = el('label', 'cc-usr-check');
    const radioAll = el('input'); radioAll.type = 'radio'; radioAll.name = 'cc-usr-tabs'; radioAll.checked = !form.some;
    if (!mayGive.everyTab()) { radioAll.disabled = true; all.title = NOT_YOURS; }
    all.append(radioAll, el('span', null, 'Every tab'));
    const some = el('label', 'cc-usr-check');
    const radioSome = el('input'); radioSome.type = 'radio'; radioSome.name = 'cc-usr-tabs'; radioSome.checked = form.some;
    some.append(radioSome, el('span', null, 'Only these tabs'));
    const grid = el('div', 'cc-usr-tabgrid');
    const fill = () => {
      grid.replaceChildren();
      grid.hidden = !form.some;
      tabList().forEach((t) => {
        const lab = el('label', 'cc-usr-check cc-usr-tab');
        const box = el('input'); box.type = 'checkbox'; box.checked = form.tabs.has(t.id);
        if (!mayGive.tab(t.id)) { box.disabled = true; lab.title = NOT_YOURS; }
        box.addEventListener('change', () => { if (box.checked) form.tabs.add(t.id); else form.tabs.delete(t.id); if (form.onChange) form.onChange(); });
        lab.append(box, el('span', null, t.label));
        grid.append(lab);
      });
    };
    radioAll.addEventListener('change', () => { form.some = false; fill(); if (form.onChange) form.onChange(); });
    radioSome.addEventListener('change', () => { form.some = true; fill(); if (form.onChange) form.onChange(); });
    fill();
    fs.append(all, some, grid,
      el('p', 'cc-usr-hint', 'With their role, the tabs decide what data reaches their browser: any sales tab opens all of it, while My day, Accounting, Deals, Pipeline and Box Byte need only their part. Legal review follows its own tick above.'));
    return fs;
  };
  const pwField = (form, label) => {
    const wrap = el('div', 'cc-usr-pw');
    const lab = el('label', 'cc-usr-label', label);
    const row = el('div', 'cc-usr-pwrow');
    const input = el('input', 'cc-usr-in cc-usr-pwin');
    input.type = 'text'; input.value = form.password; input.spellcheck = false; input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'off'); input.setAttribute('autocorrect', 'off');
    input.id = 'cc-usr-pw-' + (form.kind || 'x');
    lab.htmlFor = input.id;
    input.addEventListener('input', () => { form.password = input.value; });
    const remake = btn('cc-go', 'Make another', () => { form.password = makePassword(); input.value = form.password; });
    const cp = btn('cc-go', 'Copy', () => copy(input.value, cp));
    row.append(input, remake, cp);
    wrap.append(lab, row, el('p', 'cc-usr-hint', `Made at random on this device and never sent: only a check value made from it goes to the backend. You can type your own instead (${PW_MIN} characters at least). It is set for good, so give it to them yourself; you won’t see it again after you close this.`));
    return wrap;
  };
  const errLine = () => { const p = el('p', 'cc-usr-err', S.formErr); p.setAttribute('role', 'alert'); p.hidden = !S.formErr; return p; };
  const actions = (goText, onGo, danger) => {
    const box = el('div', 'cc-usr-acts');
    const go = btn('cc-usr-go' + (danger ? ' cc-usr-danger' : ''), S.busy || goText, onGo);
    go.disabled = Boolean(S.busy);
    const cancel = btn('cc-go cc-usr-cancel', 'Cancel', () => { S.open = null; S.form = null; S.formErr = ''; draw(); });
    cancel.disabled = Boolean(S.busy);
    box.append(cancel, go);
    return box;
  };
  const tabsOut = (form) => {
    if (!form.some) return null;
    const keep = tabList().map((t) => t.id).filter((id) => form.tabs.has(id));
    return keep;
  };

  /* A demo login's logo and colors (artifact/brand.js), shown in a form only while the Demo role is ticked and saved
     once the login itself is saved. A build without that file shows the forms as before. */
  const BRAND = () => (window.CC_BRAND_UI && typeof window.CC_BRAND_UI.block === 'function' ? window.CC_BRAND_UI : null);
  const demoRoleKey = () => (S.data && S.data.rules && S.data.rules.demo_role) || null;
  const brandBlock = (f, p) => (BRAND() ? BRAND().block(f, p || null, demoRoleKey()) : null);
  const brandProblem = (f) => (BRAND() ? BRAND().problem(f, demoRoleKey()) : '');
  const saveBrand = (name, id, brand, stillDemo) => {
    if (!BRAND() || !brand || !brand.dirty || !id) return;
    BRAND().save(id, brand, stillDemo).then((said) => {
      if (said && S.note && S.note.tone === 'ok') S.note = { text: `${S.note.text} ${said}`, tone: 'ok' };
      return load();
    }).catch((err) => {
      S.note = { text: `${name}’s login was saved, but their logo and colors were not: ${err.message} Open Change on their row to set them again.`, tone: 'warn' };
      draw();
    });
  };

  const addPanel = () => {
    const f = S.form;
    const box = el('section', 'cc-usr-block cc-usr-form');
    box.append(el('h3', null, 'Add a person'));
    const nameLab = el('label', 'cc-usr-label', 'Name');
    const name = el('input', 'cc-usr-in'); name.type = 'text'; name.id = 'cc-usr-name'; name.value = f.name; name.autocomplete = 'off'; name.maxLength = 40;
    nameLab.htmlFor = name.id;
    name.addEventListener('input', () => { f.name = name.value; });
    box.append(nameLab, name, el('p', 'cc-usr-hint', 'Their name as the team knows it. It shows on the dashboard when they sign in, and owner filters open on it.'));
    const line = scopeLine(f);
    const brand = brandBlock(f, null);
    f.onChange = () => { line.update(); if (brand) brand.update(); };
    box.append(roleBoxes(f), permBoxes(f), tabBoxes(f), line.box);
    if (brand) box.append(brand.node);
    box.append(pwField(f, 'Their password'), errLine());
    box.append(actions('Add this person', async () => {
      const n = one(f.name);
      if (!NAME_RE.test(n)) { S.formErr = 'Use letters for the name (40 characters at most).'; draw(); return; }
      if (!f.roles.size) { S.formErr = 'Choose at least one role.'; draw(); return; }
      const bad = pwProblem(f.password);
      if (bad) { S.formErr = bad; draw(); return; }
      const tabs = tabsOut(f);
      if (tabs && !tabs.length) { S.formErr = 'Choose at least one tab, or Every tab.'; draw(); return; }
      const bp = brandProblem(f);
      if (bp) { S.formErr = bp; draw(); return; }
      let v;
      try { v = await verifierOf(f.password); } catch (err) { S.formErr = err.message; draw(); return; }
      const pw = f.password;
      const fb = f.brand; const demoNow = f.roles.has(demoRoleKey());
      await change('add', { name: n, perms: [...f.perms], tabs, roles: [...f.roles], v }, (j) => {
        S.made = { name: n, password: pw, fresh: true };
        S.note = { text: `${n} can now sign in with the password below.`, tone: 'ok' };
        const made = ((j && j.people) || []).find((x) => x.name === n && !x.removed_at);
        saveBrand(n, made && made.id, fb, demoNow);
      });
    }));
    setTimeout(() => { if (name.isConnected && !f.name) name.focus(); }, 0);
    return box;
  };

  const editPanel = (p) => {
    const f = S.form;
    const box = el('div', 'cc-usr-inline');
    const line = scopeLine(f);
    const brand = brandBlock(f, p);
    f.onChange = () => { line.update(); if (brand) brand.update(); };
    /* a demo login can be renamed (Dec 21, 2026: one was saved under the wrong name); a teammate cannot, since their
       name keys their task list, opening tab and the change log */
    const wasDemo = Boolean(demoRoleKey() && (p.roles || []).includes(demoRoleKey()));
    if (wasDemo) {
      const rn = el('div', 'cc-usr-rename');
      const lab = el('label', 'cc-usr-text', 'Name of this demo login');
      const inp = el('input', 'cc-usr-in');
      inp.type = 'text'; inp.maxLength = 40; inp.value = f.newName != null ? f.newName : p.name; inp.id = 'cc-usr-rename-' + p.id;
      lab.htmlFor = inp.id;
      inp.addEventListener('input', () => { f.newName = inp.value; });
      const go = btn('cc-go', 'Rename', async () => {
        const n = (f.newName != null ? f.newName : p.name).replace(/\s+/g, ' ').trim();
        if (!n || n === p.name) { S.formErr = 'Type the new name first.'; draw(); return; }
        await change('rename', { id: p.id, name: n }, () => { S.note = { text: `Renamed ${p.name} to ${n}. The demo login is signed out, so its next visit shows the new name; the password stays the same.`, tone: 'ok' }; });
      });
      rn.append(lab, inp, go);
      box.append(rn);
    }
    box.append(el('h4', null, `What ${p.name} can do and see`), roleBoxes(f), permBoxes(f), tabBoxes(f), line.box);
    if (brand) box.append(brand.node);
    box.append(errLine());
    box.append(actions('Save', async () => {
      if (!f.roles.size) { S.formErr = 'Choose at least one role.'; draw(); return; }
      const tabs = tabsOut(f);
      if (tabs && !tabs.length) { S.formErr = 'Choose at least one tab, or Every tab.'; draw(); return; }
      const bp = brandProblem(f);
      if (bp) { S.formErr = bp; draw(); return; }
      const fb = f.brand; const demoNow = f.roles.has(demoRoleKey());
      await change('update', { id: p.id, perms: [...f.perms], tabs, roles: [...f.roles] }, (j) => {
        setTimeout(() => saveBrand(p.name, p.id, fb, demoNow), 0);
        S.note = { text: j && j.rotated
          ? `Saved for ${p.name}, who now gets less of the data. Their screen drops what it held within a few minutes and opens again with only their part; ${j.rebuild ? 'a rebuild has been started, so in a few minutes' : 'from the next hourly build (at :17 past the hour)'} the data is locked with a new key, so nothing their devices kept opens it.`
          : `Saved for ${p.name}. It shows on their screen within a few minutes; the backend applies it at once.`, tone: 'ok' };
      });
    }));
    return box;
  };

  const passwordPanel = (p) => {
    const f = S.form;
    const box = el('div', 'cc-usr-inline');
    box.append(el('h4', null, `A new password for ${p.name}`));
    box.append(el('p', 'cc-usr-text', p.me
      ? 'Your other devices are signed out; this one stays signed in. Sign in on the others with the new password.'
      : `${p.name} is signed out of every device and signs in again with the new password.`));
    box.append(pwField(f, 'The new password'), errLine());
    box.append(actions(p.me ? 'Set my new password' : `Set the new password`, async () => {
      const bad = pwProblem(f.password);
      if (bad) { S.formErr = bad; draw(); return; }
      let v;
      try { v = await verifierOf(f.password); } catch (err) { S.formErr = err.message; draw(); return; }
      const pw = f.password;
      await change('password', { id: p.id, v }, (j) => {
        S.made = { name: p.name, password: pw, fresh: false };
        S.note = { text: `${p.me ? 'Your password is changed and your other devices are signed out.' : `${p.name} has a new password and is signed out of every device.`} ${keyLine(j)}`, tone: 'ok' };
      });
    }));
    return box;
  };

  const confirmPanel = (p, kind) => {
    const box = el('div', 'cc-usr-inline cc-usr-confirm');
    if (kind === 'signout') {
      box.append(el('h4', null, p.me ? 'Sign out your other devices?' : `Sign ${p.name} out of every device?`));
      box.append(el('p', 'cc-usr-text', p.me
        ? 'Every other device you are signed in on goes back to the sign-in screen within a few minutes. This one stays signed in, and your password doesn’t change.'
        : `${p.name} goes back to the sign-in screen within a few minutes on every device and signs in again with the same password. Use this when a device is lost or shared.`));
      box.append(errLine(), actions(p.me ? 'Sign out my other devices' : `Sign ${p.name} out`, () => change('signout', { id: p.id }, (j) => {
        S.note = { text: `${p.me ? 'Your other devices are signed out.' : `${p.name} is signed out of every device.`} ${keyLine(j)}`, tone: 'ok' };
      })));
    } else {
      box.append(el('h4', null, `Remove ${p.name} from the dashboard?`));
      const ul = el('ul', 'cc-usr-list');
      ul.append(
        el('li', null, `Their password stops working now, and every device they are signed in on goes back to the sign-in screen within a few minutes.`),
        el('li', null, 'Nothing kept on their devices opens the data after the next build.'),
        el('li', null, `They stay in the activity log and in this screen’s record. To let them back in, add them again with a new password.`),
      );
      box.append(ul, errLine(), actions(`Remove ${p.name}`, () => change('remove', { id: p.id }, (j) => {
        S.note = { text: `${p.name} is removed and signed out of every device. ${keyLine(j)}`, tone: 'ok' };
      }), true));
    }
    return box;
  };

  const openPanel = (kind, p) => {
    S.open = { kind, id: p ? p.id : null };
    S.formErr = '';
    S.made = null;
    S.note = null;
    if (kind === 'add') S.form = { kind, name: '', roles: new Set([mayGive.role('sales') ? 'sales' : 'marketing']), perms: new Set(), some: !mayGive.everyTab(), tabs: new Set(tabList().map((t) => t.id).filter(mayGive.tab)), password: makePassword() };
    else if (kind === 'edit') S.form = { kind, roles: new Set(p.roles && p.roles.length ? p.roles : ['sales']), perms: new Set(p.perms), some: Boolean(p.tabs), tabs: new Set(p.tabs || tabList().map((t) => t.id)), owner: Boolean(p.owner) };
    else if (kind === 'password') S.form = { kind, password: makePassword() };
    else S.form = { kind };
    draw();
    const target = kind === 'add' ? panel.querySelector('.cc-usr-form') : panel.querySelector(`[data-usr-row="${p ? p.id : ''}"] + tr .cc-usr-inline, .cc-usr-team .cc-usr-inline`);
    if (target) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  const madeBlock = () => {
    const m = S.made;
    const box = el('section', 'cc-usr-block cc-usr-made');
    box.setAttribute('role', 'status');
    box.append(el('h3', null, m.fresh ? `${m.name}’s password` : `${m.name}’s new password`));
    const row = el('div', 'cc-usr-pwrow');
    const code = el('code', 'cc-usr-code', m.password);
    const cp = btn('cc-usr-go', 'Copy', () => copy(m.password, cp));
    row.append(code, cp);
    box.append(row, el('p', 'cc-usr-hint', `Give it to ${m.name} yourself, in person or by a message only they read. It is shown only now: closing this or the Logins screen removes it, and nobody can look it up later. If it is lost, give them a new one.`));
    box.append(btn('cc-go', 'I’ve passed it on', () => { S.made = null; draw(); }));
    return box;
  };

  const devicesCell = (p) => {
    const td = el('td');
    if (p.removed_at) return td;
    if (!p.devices.length) { td.append(el('span', 'cc-usr-quiet', p.last_seen ? 'None now' : 'Not signed in yet')); return td; }
    const open = S.devices.has(p.id);
    const b = btn('cc-usr-link', plural(p.devices.length, 'device'), () => { if (S.devices.has(p.id)) S.devices.delete(p.id); else S.devices.add(p.id); draw(); });
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    td.append(b);
    if (open) {
      const ul = el('ul', 'cc-usr-devs');
      p.devices.forEach((d) => {
        const li = el('li');
        li.append(el('strong', null, d.device + (d.this ? ' (this one)' : '')));
        const line = el('span', 'cc-usr-quiet');
        line.append(document.createTextNode('Since '), timeNode(d.since, false), document.createTextNode(`, last ${ago(d.last_seen) || 'not known'}${d.stays ? ', kept signed in' : ', for 12 hours'}`));
        li.append(line);
        ul.append(li);
      });
      td.append(ul);
    }
    return td;
  };

  const peopleBlock = () => {
    const d = S.data;
    const live = d.people.filter((p) => !p.removed_at);
    const box = el('section', 'cc-usr-block');
    const never = live.filter((p) => !p.last_seen);
    box.append(el('h3', null, `People who can sign in (${live.length})`));
    if (never.length) box.append(el('p', 'cc-usr-text', `${andList(never.map((p) => p.name))} ${never.length === 1 ? 'hasn’t' : 'haven’t'} signed in with their own password yet.`));
    const wrap = el('div', 'cc-usr-scroll');
    const t = el('table', 'cc-tbl cc-usr-tbl'); t.dataset.nosort = '1';
    const hr = el('tr');
    ['Person', 'Role and data', 'Can do', 'Tabs', 'Signed in on', 'Last opened', ''].forEach((h) => hr.append(el('th', null, h)));
    const thead = el('thead'); thead.append(hr);
    const tb = el('tbody');
    live.forEach((p) => {
      const tr = el('tr'); tr.dataset.usrRow = String(p.id);
      const who = el('td', 'cc-usr-who');
      who.append(el('strong', null, p.name));
      if (p.me) who.append(el('span', 'cc-usr-pill cc-usr-you', 'You'));
      const sub = el('span', 'cc-usr-quiet cc-usr-since');
      sub.append(document.createTextNode(p.created_by === 'Carried over' ? 'Carried over ' : `Added by ${p.created_by} `), timeNode(p.created_at, false));
      if (p.pw_at && p.pw_at !== p.created_at) { sub.append(document.createTextNode(` · password set by ${p.pw_by} `), timeNode(p.pw_at, false)); }
      who.append(sub);
      const role = el('td');
      const rp = el('div', 'cc-usr-pills');
      (p.roles && p.roles.length ? p.roles : ['sales']).forEach((r) => { const x = el('span', 'cc-usr-pill cc-usr-role', roleLabel(r)); x.title = ROLE_HELP[r] || ''; rp.append(x); });
      role.append(rp);
      const sc = p.scope || scopeFor(p.roles, p.tabs);
      const dl = el('span', 'cc-usr-quiet cc-usr-since', scopeShort(sc) + (p.pay ? ', with payroll' : ''));
      dl.title = (scopeWords(scopeFor(p.roles, p.tabs)) || '') + (p.pay ? ' Payroll too.' : '');
      role.append(dl);
      const bc = BRAND() ? BRAND().chip(p) : null;
      if (bc) role.append(bc);
      const can = el('td'); can.append(permPills(p.perms));
      if (p.owner) can.append(el('span', 'cc-usr-quiet cc-usr-since', 'Can change their own login'));
      const idle = sc && !sc.full ? NEEDS_ALL.filter((k) => p.perms.includes(k)) : [];
      if (idle.length) {
        const labels = new Map((S.data.perms || []).map((x) => [x.key, x.label]));
        can.append(el('span', 'cc-usr-quiet cc-usr-since', `${andList(idle.map((k) => labels.get(k) || k))} ${idle.length === 1 ? 'needs' : 'need'} all the data, so ${idle.length === 1 ? 'it has' : 'they have'} no effect here.`));
      }
      const tabs = el('td', 'cc-usr-tabscell', tabsText(p.tabs));
      if (p.tabs) tabs.title = p.tabs.map(tabLabel).join(', ');
      const last = el('td');
      if (p.last_seen) { const s = el('span', null, ago(p.last_seen)); s.title = when(p.last_seen, true); last.append(s); } else last.append(el('span', 'cc-usr-quiet', 'Never'));
      /* a table cell is never itself a flex box: the buttons sit in one inside it */
      const actsTd = el('td', 'cc-usr-actcell');
      const acts = el('div', 'cc-usr-rowacts');
      actsTd.append(acts);
      const busy = Boolean(S.open);
      [
        ['Change', () => openPanel('edit', p), p.held],
        ['New password', () => openPanel('password', p), p.held],
        [p.me ? 'Sign out my other devices' : 'Sign out everywhere', () => openPanel('signout', p), p.me ? (p.devices.filter((x) => !x.this).length === 0 ? 'You are not signed in on any other device.' : '') : p.held],
        ['Remove', () => openPanel('remove', p), p.me ? 'You can’t remove your own login. Ask another manager.' : p.held],
      ].forEach(([text, fn, off]) => {
        const b = btn('cc-go' + (text === 'Remove' ? ' cc-usr-rm' : ''), text, fn);
        b.disabled = busy || Boolean(off);
        if (off) b.title = off;
        acts.append(b);
      });
      if (p.held) actsTd.append(el('span', 'cc-usr-quiet cc-usr-since cc-usr-held', p.held));
      tr.append(who, role, can, tabs, devicesCell(p), last, actsTd);
      tb.append(tr);
      if (S.open && S.open.id === p.id) {
        const xr = el('tr', 'cc-usr-xrow');
        const td = el('td'); td.colSpan = 7;
        const k = S.open.kind;
        td.append(k === 'edit' ? editPanel(p) : k === 'password' ? passwordPanel(p) : confirmPanel(p, k));
        xr.append(td);
        tb.append(xr);
      }
    });
    t.append(thead, tb);
    wrap.append(t);
    box.append(wrap);
    return box;
  };

  const teamBlock = () => {
    const tm = S.data.team;
    if (!tm || (!tm.configured && !tm.retired_at)) return null;
    const box = el('section', 'cc-usr-block cc-usr-team');
    box.append(el('h3', null, 'The shared team passcode'));
    if (!tm.open) {
      const p = el('p', 'cc-usr-text');
      p.append(document.createTextNode('Retired '), timeNode(tm.retired_at, true), document.createTextNode(` by ${tm.retired_by || 'a manager'}. It no longer opens the dashboard; everyone signs in with their own password.`));
      box.append(p);
      return box;
    }
    const p = el('p', 'cc-usr-text');
    p.append(document.createTextNode(`It still opens the dashboard, as “Team”: it can look, but it can’t change Zoho, save edited messages, use Legal review or save settings. ${tm.devices ? `${plural(tm.devices, 'device')} ${tm.devices === 1 ? 'is' : 'are'} signed in with it` : 'No device is signed in with it now'}${tm.last_seen ? `, last used ${ago(tm.last_seen)}` : ''}.`));
    box.append(p);
    const live = S.data.people.filter((x) => !x.removed_at);
    const never = live.filter((x) => !x.last_seen);
    box.append(el('p', 'cc-usr-hint', never.length
      ? `Retire it once everyone has signed in with their own password. Still to sign in: ${andList(never.map((x) => x.name))}.`
      : 'Everyone on the list has signed in with their own password, so it can be retired.'));
    if (S.open && S.open.kind === 'retire') {
      const c = el('div', 'cc-usr-inline cc-usr-confirm');
      c.append(el('h4', null, 'Retire the shared passcode?'));
      const ul = el('ul', 'cc-usr-list');
      ul.append(
        el('li', null, 'It stops opening the dashboard now, and every device signed in with it goes back to the sign-in screen within a few minutes.'),
        el('li', null, 'From then on, only people on the list above can sign in, each with their own password.'),
        el('li', null, 'It can’t be turned back on from here.'),
      );
      c.append(ul, errLine(), actions('Retire the shared passcode', () => change('retire-team', {}, (j) => {
        S.note = { text: `The shared passcode is retired. ${keyLine(j)}`, tone: 'ok' };
      }), true));
      box.append(c);
    } else {
      const b = btn('cc-go cc-usr-rm', 'Retire the shared passcode', () => openPanel('retire'));
      b.disabled = Boolean(S.open);
      box.append(b);
    }
    return box;
  };

  const removedBlock = () => {
    const gone = S.data.people.filter((p) => p.removed_at);
    if (!gone.length) return null;
    const det = el('details', 'cc-usr-block cc-usr-fold');
    det.append(el('summary', null, `Removed from the dashboard (${gone.length})`));
    const ul = el('ul', 'cc-usr-list');
    gone.forEach((p) => {
      const li = el('li');
      li.append(el('strong', null, p.name), document.createTextNode(`, removed by ${p.removed_by || 'a manager'} on `), timeNode(p.removed_at, true));
      ul.append(li);
    });
    det.append(ul, el('p', 'cc-usr-hint', 'To let someone back in, add them again with a new password.'));
    return det;
  };

  const logBlock = () => {
    const rows = S.data.log || [];
    const det = el('details', 'cc-usr-block cc-usr-fold');
    det.append(el('summary', null, `Changes to logins (${rows.length === 60 ? 'latest 60' : rows.length})`));
    if (!rows.length) { det.append(el('p', 'cc-usr-quiet', 'No changes yet.')); return det; }
    const wrap = el('div', 'cc-usr-scroll');
    const t = el('table', 'cc-tbl cc-usr-tbl'); t.dataset.nosort = '1';
    const hr = el('tr');
    ['When', 'By', 'What', 'Person', 'Detail'].forEach((h) => hr.append(el('th', null, h)));
    const thead = el('thead'); thead.append(hr);
    const tb = el('tbody');
    rows.forEach((r) => {
      const tr = el('tr');
      const a = el('td'); a.append(timeNode(r.at, true));
      tr.append(a, el('td', null, r.by), el('td', null, ACTION_WORD[r.action] || r.action), el('td', null, r.target === 'Team' ? 'Shared passcode' : (r.target || '')), el('td', 'cc-usr-quiet', r.detail || ''));
      tb.append(tr);
    });
    t.append(thead, tb);
    wrap.append(t);
    det.append(wrap);
    return det;
  };

  const howBlock = () => {
    const det = el('details', 'cc-usr-block cc-usr-fold');
    det.append(el('summary', null, 'How logins work'));
    [
      'A password never leaves the browser it is typed in. The page turns it into a check value, and the backend keeps only a second, keyed check of that. Nobody, a manager included, can look a password up; a lost one is replaced with New password.',
      'The data is locked with a key the backend hands to signed-in devices. New password, Sign out everywhere, Remove and retiring the shared passcode all move that key on: the devices concerned are signed out now, and from the next build nothing they kept opens the data.',
      'A person’s role and tabs decide what data reaches their browser. The Sales role, every tab, or any sales tab opens all of it. Anyone else gets only the parts their role and tabs need (Accounting: signed client deals and their contracts; Legal: Zoho Sign documents and client deals at Proposals or signed; Deals and Pipeline: every deal). Their device is never given the key to the rest, so it cannot open it and never downloads it.',
      'Giving someone less data than before moves the key on at the next build, so whatever their devices kept stops opening the new data. Changing Zoho, saving edited messages and the activity log need all the data.',
      `${GIVE().owners || 'Hemang, Mack and Himanshu'} can change any login, their own included. Anyone else who manages logins can change other people’s only: never their own, never one of those three, never a login that can do or see more than theirs, and they can’t give what they don’t have. Those three names are kept in the backend’s own configuration, so nobody can be added from this screen.`,
      'Someone with “Can change which tabs they see” gets a Choose tabs button beside the search. It puts away tabs they were given and brings them back, for them alone; the tabs and the data a manager gave them stay the same.',
      'What a person can do is checked by the backend on every request, so a change applies at once; their screen catches up within a few minutes.',
      'A device kept signed in stays signed in until someone signs it out; otherwise a sign-in lasts 12 hours.',
      'Wrong passwords are counted for everyone together: after 30 in 15 minutes, sign-in waits. Devices already signed in carry on.',
    ].forEach((t) => det.append(el('p', 'cc-usr-text', t)));
    return det;
  };

  function draw() {
    const keep = panel.scrollTop;
    const parts = [head()];
    if (S.note) {
      const n = el('p', 'cc-usr-note cc-usr-note-' + (S.note.tone || 'ok'), S.note.text);
      n.setAttribute('role', 'status');
      parts.push(n);
    }
    if (S.made) parts.push(madeBlock());
    if (S.err) { const e = el('p', 'cc-usr-err', S.err); e.setAttribute('role', 'alert'); parts.push(e, btn('cc-go', 'Try again', load)); }
    if (!S.data) {
      if (S.busy) parts.push(el('p', 'cc-usr-quiet', S.busy));
      panel.replaceChildren(...parts);
      return;
    }
    if (S.open && S.open.kind === 'add') parts.push(addPanel());
    parts.push(peopleBlock());
    const tb = teamBlock(); if (tb) parts.push(tb);
    const rb = removedBlock(); if (rb) parts.push(rb);
    parts.push(logBlock(), howBlock());
    panel.replaceChildren(...parts);
    panel.scrollTop = keep;
  }

  /* ====================================================================== mounting (managers only) */
  const open = () => {
    if (!canManage()) return;
    if (!dlg.isConnected) document.body.append(dlg);
    if (!dlg.open) dlg.showModal();
    S.note = null; S.made = null; S.open = null; S.form = null; S.formErr = '';
    draw();
    load();
  };
  const canManage = () => {
    const u = window.CC_SIGNIN && typeof window.CC_SIGNIN.user === 'function' ? window.CC_SIGNIN.user() : null;
    return Boolean(u && u.manage && !u.team);
  };
  const mount = () => {
    const have = document.getElementById('cc-usr-open');
    if (!canManage()) {
      if (have) have.remove();
      if (dlg.open) dlg.close();
      return;
    }
    if (have) return;
    const b = btn('cc-usr-open', 'Logins', open);
    b.id = 'cc-usr-open';
    b.title = 'Who can sign in, what each person can do, and the shared passcode';
    const host = document.getElementById('cc-find');
    const lock = document.getElementById('cc-lock');
    if (host) host.append(b); else if (lock) lock.after(b); else return;
    if (location.hash === '#logins') open();
  };
  document.addEventListener('cc-signin', () => setTimeout(mount, 0));
  document.addEventListener('cc-perms', mount);
  window.addEventListener('hashchange', () => { if (location.hash === '#logins') open(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();

  window.CC_LOGINS = { open, reload: load, makePassword, state: () => ({ open: S.open, people: S.data ? S.data.people.length : 0, made: Boolean(S.made) }) };
})();
