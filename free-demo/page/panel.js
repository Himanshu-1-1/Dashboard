/* Make it yours: the panel where a visitor changes the dashboard to the way they sell. It stands beside the page and every
   change shows there at once. Four parts: the process, the words, the look and the tabs. */
(() => {
  'use strict';
  const M = window.FD_MODEL; const U = window.FD_UI; const LOGO = window.FD_LOGO; const { h, btn, S } = U;
  const PARTS = [['process', 'Process'], ['words', 'Words'], ['look', 'Look'], ['tabs', 'Tabs']];
  let part = 'process'; let past = []; let made = 0; let first = false; let heard = '';
  const covers = () => window.matchMedia('(max-width: 1099px)').matches; /* the panel lies over the page instead of beside it */

  const kept = h('span', { class: 'mk-hint', role: 'status' }, 'Kept with your login');
  const box = h('aside', { class: 'mk-panel', id: 'mk-panel', 'aria-label': 'Make it yours', hidden: true });
  const body = h('div', { class: 'mk-body', id: 'mk-body', role: 'tabpanel' });
  const says = h('p', { class: 'mk-says', role: 'status', 'aria-live': 'polite' });
  const undo = btn('cc-go', 'Undo', () => { const was = past.pop(); if (was) { heard = ''; made = Math.max(0, made - 1); U.setCfg(was, 'undo'); draw(); } });
  const fresh = btn('cc-go cc-soft', 'Start again', () => { put(M.fromPreset('visit', { firm: S.cfg.firm, site: S.cfg.site, logo: S.cfg.logo, color: S.cfg.color, theme: S.cfg.theme })); heard = ''; draw(); });
  const put = (cfg, o) => { const step = !(o && o.typing) || o.first; if (step && !(o && o.own)) { past.push(S.cfg); past = past.slice(-40); made += 1; } U.setCfg(cfg, 'panel'); undo.disabled = !past.length; };
  const change = (patch, o) => put(Object.assign({}, S.cfg, patch), o);
  /* typing: one step back for one stay in a field, and the page follows a moment later */
  const typing = (inp, make) => { let t = 0; let begun = false; const run = () => { clearTimeout(t); t = 0; const patch = make(inp.value); if (patch) { change(patch, { typing: true, first: !begun }); begun = true; } }; inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 260); }); inp.addEventListener('blur', () => { if (t) run(); begun = false; }); return inp; };
  /* the steps show best as a whole: after a new process the page turns to them */
  const toSteps = () => { if (S.tab !== 'line' && !S.cfg.off.includes('line')) U.show('line'); window.scrollTo({ top: 0 }); };
  const field = (label, control, hint) => { const id = control.id || (control.id = 'mk-' + label.toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 24)); return h('div', 'mk-field', h('label', { for: id }, label), control, hint ? h('p', 'mk-hint', hint) : null); };
  const pickOne = (label, opts, now, fn) => h('div', { class: 'mk-seg', role: 'group', 'aria-label': label }, opts.map(([v, t]) => btn('mk-segb', t, () => fn(v), { 'aria-pressed': String(v === now) })));

  /* ---------------------------------------------------------------- process */
  const process = () => {
    const c = S.cfg; const { p, ps } = U.words();
    const say = h('textarea', { id: 'mk-say', rows: 3, maxlength: 600, placeholder: 'They call us, we visit the site, send a quote, follow up, they sign.' });
    const build = () => { const r = M.fromWords(say.value, S.cfg); if (!r.ok) { says.textContent = r.why; says.classList.add('is-bad'); say.focus(); return; } heard = r.cfg.says.replace(/\bdeal\b/g, U.words().d) || `${M.cap(M.spelled(r.cfg.steps.length))} steps, from ${r.cfg.steps[0].name} to ${r.cfg.steps[r.cfg.steps.length - 1].name}. Change any of them below.`; put(r.cfg); draw(); if (r.cfg.check.length) U.show('deals'); else toSteps(); };
    say.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); build(); } }); say.addEventListener('input', () => { says.textContent = ''; says.classList.remove('is-bad'); });
    says.textContent = heard; says.classList.remove('is-bad');
    const out = [];
    if (first) out.push(h('p', 'mk-welcome', `Welcome${S.me && S.me !== 'You' ? ', ' + S.me : ''}. Everyone in this dashboard is made up. Tell it how you sell, and every tab changes with you.`));
    out.push(h('section', 'mk-sec', h('label', { class: 'mk-h', for: 'mk-say' }, 'How does a sale go, from first contact to yes?'), say, h('div', 'mk-row', btn('cc-go cc-do cc-do-first', 'Build it', build), h('span', 'mk-hint', 'Or type the name of a method you follow.')), says, heard && covers() ? btn('cc-go', 'See it', () => close()) : null));
    out.push(h('section', 'mk-sec', h('h3', 'mk-h', 'Or start from one of these'), h('div', 'mk-starts', M.PRESETS.map((q) => btn('mk-start', '', () => { heard = ''; first = false; put(M.fromPreset(q.key, { firm: c.firm, site: c.site, logo: c.logo, color: c.color, theme: c.theme, off: c.off.filter((x) => !x.startsWith('src')), team: c.team })); heard = `${q.name} is on the page now. Change its steps below.`; draw(); toSteps(); }, { 'aria-pressed': String(c.preset === q.key) }))))); out[out.length - 1].querySelectorAll('.mk-start').forEach((b, i) => b.append(h('b', null, M.PRESETS[i].name), h('small', null, M.PRESETS[i].eg)));

    /* the steps, one by one */
    const list = h('ol', 'mk-steps'); const acts = [];
    const steps = c.steps; const goal = M.goalOf(steps);
    const save = (next, o) => { put(Object.assign({}, S.cfg, { preset: '', steps: M.settle(next) }), o); };
    const shape = (fn) => { const next = S.cfg.steps.map((x) => Object.assign({}, x)); fn(next); heard = ''; save(next); draw(); };
    steps.forEach((st, i) => {
      const nm = h('input', { type: 'text', class: 'mk-name', id: 'mk-s' + i, maxlength: M.NAME_MAX, 'aria-label': `Step ${i + 1}` }); nm.value = st.name;
      typing(nm, (v) => { if (!M.one(v)) return null; const next = S.cfg.steps.map((x) => Object.assign({}, x)); next[i] = M.renamed(next[i], v); const done = M.settle(next); done.forEach((x, k) => { if (acts[k] && acts[k] !== document.activeElement) acts[k].value = x.act; }); return { preset: '', steps: done }; });
      const act = h('input', { type: 'text', class: 'mk-act', id: 'mk-a' + i, maxlength: 60, 'aria-label': `What you do to get to ${st.name}` }); act.value = st.act; acts[i] = act;
      typing(act, (v) => { const next = S.cfg.steps.map((x) => Object.assign({}, x)); next[i].ownAct = Boolean(M.one(v)); next[i].act = M.one(v); return { steps: M.settle(next) }; });
      const days = h('input', { type: 'number', class: 'mk-days', id: 'mk-d' + i, min: 1, max: 90, inputmode: 'numeric', 'aria-label': `Days allowed at ${st.name}` }); days.value = st.days || 1;
      typing(days, (v) => { const n = Math.round(Number(v)); if (!(n >= 1 && n <= 90)) return null; const next = S.cfg.steps.map((x) => Object.assign({}, x)); next[i].days = n; next[i].ownDays = true; return { steps: M.settle(next) }; });
      const op = (label, sign, off, fn) => btn('mk-op', sign, fn, { 'aria-label': `${label} ${st.name}`, title: label, disabled: off });
      list.append(h('li', 'mk-step' + (i === goal ? ' is-goal' : ''), h('span', { class: 'mk-num', 'aria-hidden': 'true' }, i + 1), nm, i < goal ? h('span', 'mk-daybox', days, h('span', { 'aria-hidden': 'true' }, 'days')) : h('span', 'mk-daybox mk-flag', i === goal ? 'The yes' : 'After'),
        h('span', 'mk-ops', op('Move up', '↑', i === 0, () => shape((n) => { [n[i - 1], n[i]] = [n[i], n[i - 1]]; })), op('Move down', '↓', i === steps.length - 1, () => shape((n) => { [n[i + 1], n[i]] = [n[i], n[i + 1]]; })), op('Remove', '×', steps.length <= M.MIN_STEPS, () => shape((n) => { n.splice(i, 1); }))),
        i > 0 || st.act ? h('span', 'mk-actbox', h('span', { 'aria-hidden': 'true' }, 'To get here'), act) : h('span', 'mk-actbox', h('span', null, `This is where a ${p} comes in`))));
    });
    out.push(h('section', 'mk-sec', h('h3', 'mk-h', 'Your steps'), h('p', 'mk-hint', 'Days is how long someone may wait at a step before the dashboard says so.'), list, steps.length < M.MAX_STEPS ? btn('cc-go', 'Add a step', () => { shape((n) => { n.splice(M.goalOf(n), 0, { name: 'New step' }); }); const at = M.goalOf(S.cfg.steps) - 1; const n = document.getElementById('mk-s' + at); if (n) { n.focus(); n.select(); } }) : h('p', 'mk-hint', 'Eight steps is the most a page can show well.')));

    /* where they come from */
    const srcs = h('ul', 'mk-srcs'); c.sources.forEach((x, i) => { const inp = h('input', { type: 'text', id: 'mk-f' + i, maxlength: 20, 'aria-label': `Source ${i + 1}` }); inp.value = x.name; typing(inp, (v) => (M.one(v) ? { sources: S.cfg.sources.map((q, k) => (k === i ? Object.assign({}, q, { name: M.one(v) }) : q)) } : null)); srcs.append(h('li', null, h('i', { class: 'cc-dot', style: `background:${M.HUES[x.hue]}` }), inp, btn('mk-op', '×', () => { const left = S.cfg.sources.filter((q, k) => k !== i); S.src = {}; put(Object.assign({}, S.cfg, { sources: left })); draw(); }, { 'aria-label': `Remove ${x.name}`, title: 'Remove', disabled: c.sources.length < 2 }))); });
    out.push(h('section', 'mk-sec', h('h3', 'mk-h', `Where ${ps} come from`), h('p', 'mk-hint', 'Each one gets its own tab.'), srcs, c.sources.length < M.MAX_SOURCES ? btn('cc-go', 'Add one', () => { const free = M.HUES.map((q, k) => k).find((k) => !S.cfg.sources.some((q) => q.hue === k)) || 0; put(Object.assign({}, S.cfg, { sources: S.cfg.sources.concat({ id: M.newId('f'), name: 'New source', hue: free }) })); draw(); const n = document.getElementById('mk-f' + (S.cfg.sources.length - 1)); if (n) { n.focus(); n.select(); } }) : null));
    const daily = h('input', { type: 'number', id: 'mk-daily', min: 0, max: 500, inputmode: 'numeric', class: 'mk-days mk-wide' }); daily.value = c.daily || 0; typing(daily, (v) => { const n = Math.round(Number(v)); return n >= 0 && n <= 500 ? { daily: n } : null; });
    out.push(h('section', 'mk-sec', field(`New ${ps} to write to each day`, daily, 'Zero leaves it off My day.')));
    if (c.check.length) out.push(h('section', 'mk-sec', h('h3', 'mk-h', M.asOf(c).list(U.words().d)), h('ul', 'mk-checks', c.check.map((x, i) => h('li', null, h('span', null, x), btn('mk-op', '×', () => { put(Object.assign({}, S.cfg, { check: S.cfg.check.filter((q, k) => k !== i) })); draw(); }, { 'aria-label': `Remove ${x}`, title: 'Remove' }))))));
    return out;
  };

  /* ---------------------------------------------------------------- words */
  const wordField = (label, key, picks) => { const inp = h('input', { type: 'text', id: 'mk-w-' + key, maxlength: 24 }); inp.value = S.cfg[key]; typing(inp, (v) => (M.one(v) ? { [key]: M.low(M.one(v)) } : null)); return h('section', 'mk-sec', field(label, inp), h('div', 'mk-chips', picks.map((t) => btn('cc-chip', t, () => { change({ [key]: t }); draw(); }, { 'aria-pressed': String(S.cfg[key] === t) })))); };
  const wordsPart = () => [
    wordField('A person you sell to is a', 'person', ['customer', 'client', 'patient', 'buyer', 'partner', 'member']),
    wordField('A sale in progress is a', 'deal', ['deal', 'job', 'case', 'project', 'order', 'treatment']),
    h('section', 'mk-sec', h('h3', 'mk-h', 'You sell to'), pickOne('You sell to', [['firms', 'Companies'], ['people', 'Private people']], S.cfg.to, (v) => { change({ to: v }); draw(); })),
    h('section', 'mk-sec', h('h3', 'mk-h', 'Who does the selling'), pickOne('Who does the selling', [['team', 'A team'], ['me', 'Just me']], S.cfg.team ? 'team' : 'me', (v) => { change({ team: v === 'team' }); draw(); })),
  ];

  /* ---------------------------------------------------------------- look */
  const SWATCHES = ['#0f5fa8', '#0b7a75', '#2e7d32', '#b3541e', '#b3261e', '#7b2d8b', '#3b3f8f', '#1f2933'];
  let logoSays = ''; let fromLogo = []; let others = []; let looking = false;
  /* a logo (page/logo.js has drawn it) and the color it carries */
  const wear = (r, name) => { fromLogo = r.colors; return Object.assign({ logo: { src: r.src, tone: r.tone, name: name || '' } }, r.colors.length ? { color: r.colors[0] } : {}); };
  const useLogo = (r, name, more) => { const now = wear(r, name); logoSays = r.colors.length ? 'The color comes from the logo. You can pick another.' : 'The logo has no strong color, so the colors stay as they are.'; change(Object.assign(now, more || {})); draw(); };
  /* the name a website gives itself, unless the visitor has typed one of their own */
  const named = (host, name) => (name && (!S.cfg.firm || S.cfg.firm === M.firmOf(host)) ? { firm: M.one(name).slice(0, 40) } : {});
  /* The first time somebody opens theirs, the website behind their email address is looked at for a logo, unasked. Nothing
     is said when there is none, and nothing is touched when they were quicker. */
  const meet = async (host) => {
    let got = null; try { got = await LOGO.fromSite(host); } catch (e) { return; }
    if (!got.found.length || S.cfg.logo || S.cfg.site !== host) return;
    /* it also goes into the steps Undo goes back to, and the panel is drawn again only when nobody is typing in it */
    others = got.found; const now = Object.assign(wear(got.found[0], host), named(host, got.name)); past = past.map((c) => Object.assign({}, c, now)); put(Object.assign({}, S.cfg, now), { own: true }); if (!box.hidden && part === 'look' && !body.contains(document.activeElement)) draw();
    U.toast(`Your logo and color came from ${host}. Change them under Look.`);
  };
  const lookPart = () => {
    const c = S.cfg; const nm = h('input', { type: 'text', id: 'mk-firm', maxlength: 40, autocomplete: 'off' }); nm.value = c.firm; typing(nm, (v) => ({ firm: M.one(v) }));
    const site = h('input', { type: 'text', id: 'mk-site', maxlength: 80, inputmode: 'url', autocomplete: 'off', placeholder: 'yourcompany.com' }); site.value = c.site;
    const get = async () => {
      if (looking) return; const host = window.CC_BRAND_RULES.hostOf(site.value); if (!host) { logoSays = 'Type the address of your website, like yourcompany.com.'; draw(); return; }
      looking = true; logoSays = `Looking at ${host}…`; draw();
      try { const got = await LOGO.fromSite(host); looking = false; others = got.found; const more = Object.assign({ site: host }, named(host, got.name)); if (got.found.length) { useLogo(got.found[0], host, more); return; } logoSays = `No logo could be read from ${host}. Add it as a file.`; change(more); } catch (e) { looking = false; logoSays = e.message; }
      draw();
    };
    site.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); get(); } });
    const file = h('input', { type: 'file', id: 'mk-file', class: 'mk-file', accept: 'image/png,image/jpeg,image/svg+xml,image/webp,image/gif,image/x-icon,.svg,.ico' }); file.addEventListener('change', () => { const f = file.files && file.files[0]; if (!f) return; if (f.size > 2e6) { logoSays = 'That file is over 2 MB. A logo from your website is usually much smaller.'; draw(); return; } others = []; LOGO.draw(f).then((r) => useLogo(r, f.name)).catch((e) => { logoSays = e.message; draw(); }); });
    const colors = [...new Set(fromLogo.concat(SWATCHES))].slice(0, 10); const own = h('input', { type: 'color', id: 'mk-color', 'aria-label': 'Another color' }); own.value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#0f5fa8'; own.addEventListener('change', () => { change({ color: own.value }); draw(); });
    const parts = [
      h('section', 'mk-sec', field('Company name', nm)),
      h('section', 'mk-sec', field('Your website', h('span', 'mk-row mk-site', site, btn('cc-go cc-do', 'Get the logo', get, { disabled: looking }))), c.logo ? h('div', 'mk-logo', h('img', { src: c.logo.src, alt: 'Your logo', class: c.logo.tone === 'light' ? 'is-light' : null }), btn('cc-go cc-soft', 'Take it off', () => { logoSays = ''; fromLogo = []; change({ logo: null }); draw(); })) : null,
        others.length > 1 ? h('div', 'mk-found', h('p', 'mk-hint', 'Other pictures on that website'), others.filter((r) => !c.logo || r.src !== c.logo.src).map((r) => btn('mk-pick', '', () => useLogo(r, c.site), { 'aria-label': 'Use this picture' }))) : null, h('label', { class: 'mk-filelab' }, file, h('span', 'cc-go', c.logo ? 'Use another file' : 'Add the logo as a file'), h('span', 'mk-hint', 'PNG, JPG, SVG, WebP, GIF or ICO')), h('p', { class: 'mk-says', role: 'status' }, logoSays)),
      h('section', 'mk-sec', h('h3', 'mk-h', 'Color'), h('div', { class: 'mk-swatches', role: 'group', 'aria-label': 'Color' }, btn('mk-sw mk-none', '', () => { change({ color: '' }); draw(); }, { 'aria-label': 'No color', title: 'No color', 'aria-pressed': String(!c.color) }), colors.map((x) => btn('mk-sw', '', () => { change({ color: x }); draw(); }, { style: `--sw:${x}`, 'aria-label': fromLogo.includes(x) ? `${x}, from your logo` : x, title: fromLogo.includes(x) ? 'From your logo' : x, 'aria-pressed': String(c.color.toLowerCase() === x) })), own)),
      h('section', 'mk-sec', h('h3', 'mk-h', 'Light or dark'), pickOne('Light or dark', [['', 'As the device'], ['light', 'Light'], ['dark', 'Dark']], c.theme, (v) => { change({ theme: v }); draw(); })),
    ];
    const rest = others.filter((r) => !c.logo || r.src !== c.logo.src); parts[1].querySelectorAll('.mk-pick').forEach((b, i) => b.append(h('img', { src: rest[i].src, alt: '', class: rest[i].tone === 'light' ? 'is-light' : null })));
    return parts;
  };

  /* ---------------------------------------------------------------- tabs */
  const tabsPart = () => {
    const fs = [...document.querySelectorAll('#cc-tabs .cc-tabgroup')].map((g) => { const mine = [...g.querySelectorAll('.cc-tab')].filter((t) => t.dataset.tab !== 'myday' && !(t.dataset.tab.startsWith('src') && !S.cfg.sources[Number(t.dataset.tab.slice(3))])); if (!mine.length) return null; return h('fieldset', 'cc-nav-fs', h('legend', null, g.getAttribute('aria-label')), mine.map((t) => { const id = t.dataset.tab; const c = h('input', { type: 'checkbox', id: 'mk-t-' + id }); c.checked = !S.cfg.off.includes(id); c.addEventListener('change', () => { change({ off: c.checked ? S.cfg.off.filter((x) => x !== id) : S.cfg.off.concat(id) }); }); return h('label', { class: 'cc-nav-check', for: 'mk-t-' + id }, c, h('span', null, [...t.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(), t.dataset.locked != null ? h('small', 'mk-hint', ' needs your data') : null)); })); }).filter(Boolean);
    return [h('p', 'mk-hint', 'Untick a tab to put it away. My day always stays.'), h('div', 'mk-tabs', fs)];
  };

  /* ---------------------------------------------------------------- the panel itself */
  const DRAW = { process, words: wordsPart, look: lookPart, tabs: tabsPart };
  const nav = h('div', { class: 'mk-nav', role: 'tablist', 'aria-label': 'What to change' }, PARTS.map(([k, t]) => btn('mk-navb', t, () => { part = k; heard = ''; draw(); body.scrollTop = 0; }, { role: 'tab', id: 'mk-n-' + k, 'aria-controls': 'mk-body' })));
  function draw() { const at = body.scrollTop; nav.querySelectorAll('button').forEach((b) => { const on = b.id === 'mk-n-' + part; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); body.setAttribute('aria-labelledby', 'mk-n-' + part); body.replaceChildren(...DRAW[part]().filter(Boolean)); body.scrollTop = at; undo.disabled = !past.length; }
  nav.addEventListener('keydown', (e) => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const i = PARTS.findIndex(([k]) => k === part); part = PARTS[(i + (e.key === 'ArrowRight' ? 1 : PARTS.length - 1)) % PARTS.length][0]; draw(); document.getElementById('mk-n-' + part).focus(); });
  box.append(h('header', 'mk-head', h('h2', null, 'Make it yours'), btn('cc-go', 'Close', () => close())), nav, body, h('footer', 'mk-foot', undo, fresh, kept));
  const opener = () => document.querySelector('.fd-mine');
  const settle = (on) => { document.body.classList.toggle('mk-on', on); window.dispatchEvent(new Event('resize')); setTimeout(() => window.dispatchEvent(new Event('resize')), 380); const b = opener(); if (b) b.setAttribute('aria-expanded', String(on)); };
  const open = (k, o) => { if (k) part = k; first = Boolean(o && o.first); if (!box.isConnected) document.body.append(box); box.hidden = false; draw(); settle(true); if (!(o && o.quiet)) { const t = document.getElementById('mk-n-' + part); if (t) t.focus({ preventScroll: true }); } };
  const close = () => { if (box.hidden) return; box.hidden = true; first = false; heard = ''; settle(false); const b = opener(); if (b) b.focus({ preventScroll: true }); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden && !document.querySelector('dialog[open]') && box.contains(document.activeElement)) close(); });
  window.FD_PANEL = { open, close, toggle: () => (box.hidden ? open() : close()), isOpen: () => !box.hidden, reset: () => { past = []; made = 0; heard = ''; part = 'process'; logoSays = ''; fromLogo = []; others = []; }, meet, note: (t) => { if (kept.textContent !== t) kept.textContent = t; }, changes: () => made, setChanges: (n) => { made = Number(n) || 0; } };
})();
