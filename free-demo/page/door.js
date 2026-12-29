/* The way in: the page that asks for a name and an email, the sign-in the emailed link or password opens, and back out.
   What a visitor sets up inside is kept with their login as they go. */
(() => {
  'use strict';
  const M = window.FD_MODEL; const W = window.FD_WORLD; const U = window.FD_UI; const R = window.CC_BRAND_RULES; const NET = window.FD_NET; const SITE = window.FD_SITE; const { h, btn, S } = U;
  const door = document.getElementById('fd-door');
  const P = { stage: '', name: '', email: '', link: '', firm: '', logo: null, msg: '' };
  const first = () => (M.one(P.name).split(' ')[0] || 'there');
  const mark = () => h('p', 'dr-brand', SITE.mark ? h('img', { src: SITE.mark, alt: '' }) : null, SITE.brand);
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const field = (label, inp, err) => h('div', 'mk-field', h('label', { for: inp.id }, label), inp, err || null);
  const busy = (b, text) => { const was = b.textContent; b.disabled = true; b.textContent = text; return () => { b.disabled = false; b.textContent = was; }; };

  /* ---------------------------------------------------------------- 1. the page that asks */
  let shown = 'visit';
  const sample = () => {
    const box = h('div', 'cc-card dr-sample'); const SHOW = ['visit', 'consult', 'demo', 'trade'];
    const fill = () => {
      const cfg = M.fromPreset(shown); const w = W.make(cfg, Date.now(), 'You'); const H = w.held; const rows = w.due.filter((d) => d.kind === 'reply').slice(0, 2).concat(w.due.filter((d) => d.kind === 'stuck').slice(0, 1));
      box.replaceChildren(h('div', { class: 'cc-md-chips', role: 'group', 'aria-label': 'How the selling is done' }, SHOW.map((k) => btn('cc-chip', M.presetOf(k).name, () => { shown = k; fill(); }, { 'aria-pressed': String(k === shown) }))),
        h('h2', 'fd-serif', `Most ${M.plural(cfg.deal)} stop after “${H.step.name}”`), U.pipe(w.line, H, w.goal),
        h('ul', 'dr-rows', rows.map((d) => h('li', null, h('b', null, d.what), h('span', null, `${d.p.name}, ${d.p.sub}`), h('q', null, d.p.said[0])))));
    };
    fill(); return box;
  };
  const signup = () => {
    const at = Date.now(); const say = (id) => h('p', { class: 'dr-err', id, 'aria-live': 'polite' });
    const nm = h('input', { type: 'text', id: 'dr-name', autocomplete: 'name', maxlength: 60, 'aria-describedby': 'dr-e1' }); nm.value = P.name; const em = h('input', { type: 'email', id: 'dr-email', autocomplete: 'email', maxlength: 120, inputmode: 'email', 'aria-describedby': 'dr-e2' }); em.value = P.email;
    /* nobody sees this one, so only a script fills it in */
    const more = h('input', { type: 'text', id: 'dr-more', name: 'more', tabindex: '-1', autocomplete: 'off' });
    const e1 = say('dr-e1'); const e2 = say('dr-e2'); const e3 = say('dr-e3'); nm.addEventListener('input', () => { e1.textContent = ''; }); em.addEventListener('input', () => { e2.textContent = ''; e3.textContent = ''; });
    const go = h('button', { type: 'submit', class: 'dr-go' }, 'Send me the link');
    const send = async (e) => {
      e.preventDefault(); if (go.disabled) return; const n = M.one(nm.value); const m = M.one(em.value).toLowerCase(); e3.textContent = ''; e1.textContent = n ? '' : 'Type your name.'; e2.textContent = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(m) ? '' : 'Type an email address, like you@company.com.';
      if (e1.textContent) { nm.focus(); return; } if (e2.textContent) { em.focus(); return; }
      const back = busy(go, 'Sending…');
      try { await NET.signup({ name: n, email: m, more: more.value, t: Date.now() - at }); P.name = n; P.email = m; P.link = ''; to('sent'); } catch (err) { back(); (err.code === 'name' ? e1 : err.code === 'email' ? e2 : e3).textContent = err.message; }
    };
    return h('div', 'dr-two dr-signup', h('div', 'dr-say', mark(), h('h1', null, 'Your sales process, as a working dashboard'), h('p', 'dr-lede', 'We send you a link to a dashboard with a made-up company in it. Change the steps, the names and the look until it works the way you sell.'),
      h('form', { class: 'cc-card dr-form', novalidate: true, onsubmit: send }, field('Your name', nm, e1), field('Work email', em, e2), h('div', { class: 'dr-more', 'aria-hidden': 'true' }, h('label', { for: 'dr-more' }, 'Leave this empty'), more), go, e3,
        h('p', 'mk-hint', `Free, with nothing to install. We keep your name, your email and what you set up, and ${SITE.brand} may write to you about it. `, out(SITE.privacy, 'Privacy policy'))),
      h('p', 'dr-note', 'Have a password already? ', btn('cc-md-go', 'Sign in', () => to('signin')))), sample());
  };

  /* ---------------------------------------------------------------- 2. the email is on its way */
  const sent = () => h('div', 'dr-two dr-signup', h('div', 'dr-say', mark(), h('h1', { tabindex: '-1' }, `Check your email, ${first()}`), h('p', 'dr-lede', 'The link is on its way to ', h('b', null, P.email), '. It opens your dashboard. The password that comes with it is for your next visit.'),
    h('p', 'dr-note', `It comes from ${SITE.from}. Not there after a few minutes? Look in your spam folder, or `, btn('cc-md-go', 'use another address', () => to('signup')), '.')), sample());

  /* ---------------------------------------------------------------- 3. the sign-in, as on the real dashboard */
  const signin = () => {
    const msg = h('p', { class: 'cc-gate-msg', role: 'status' }, P.msg); P.msg = '';
    const stay = h('input', { type: 'checkbox', id: 'dr-keep' }); stay.checked = true; const go = h('button', { type: 'submit' }, 'Open my dashboard');
    const em = h('input', { type: 'email', id: 'dr-user', autocomplete: 'username', inputmode: 'email', maxlength: 120 }); em.value = P.email; const pw = h('input', { type: 'password', id: 'dr-secret', autocomplete: 'current-password', maxlength: 100 });
    const byLink = Boolean(P.link);
    const open = async (e) => {
      e.preventDefault(); if (go.disabled) return; msg.textContent = '';
      if (!byLink && !M.one(em.value)) { msg.textContent = 'Type the email address you signed up with.'; em.focus(); return; } if (!byLink && !pw.value) { msg.textContent = 'Type the password from the email.'; pw.focus(); return; }
      const back = busy(go, 'Opening…');
      try { enter(byLink ? await NET.signinLink(P.link, stay.checked) : await NET.signin(em.value, pw.value, stay.checked)); } catch (err) { if (byLink && err.code === 'link') { P.link = ''; P.msg = err.message; to('signin'); return; } back(); msg.textContent = err.message; if (!byLink) pw.select(); }
    };
    return h('div', 'cc-gate', h('form', { class: 'cc-gate-card dr-gate', novalidate: true, onsubmit: open }, mark(), P.logo ? h('p', 'dr-gatelogo', h('img', { src: P.logo.src, alt: '', class: P.logo.tone === 'light' ? 'is-light' : null })) : null, h('h1', null, (byLink && P.firm) || 'Your dashboard'),
      byLink ? h('p', null, `Welcome, ${first()}. This link is yours, so there is nothing to type.`) : h('p', null, 'Sign in with the password from our email.'),
      byLink ? null : h('label', { for: 'dr-user' }, 'Email'), byLink ? null : em, byLink ? null : h('label', { for: 'dr-secret' }, 'Password'), byLink ? null : pw,
      h('label', 'cc-gate-check', stay, ' Keep me signed in on this device'), go, msg,
      h('p', 'dr-note', byLink ? ['Not you? ', btn('cc-md-go', 'Sign in with another email', () => { P.link = ''; P.email = ''; P.logo = null; to('signin'); })] : ['No password, or lost it? ', btn('cc-md-go', 'Get a new email', () => to('signup'))])));
  };

  /* ---------------------------------------------------------------- when it takes a moment, or does not work */
  const wait = (text) => { const n = h('p', { class: 'dr-wait', role: 'status' }); setTimeout(() => { n.textContent = text; }, 350); paint(h('div', 'cc-gate', n), 'wait'); };
  const lost = (err, again) => paint(h('div', 'cc-gate', h('div', 'cc-gate-card dr-gate', h('h1', null, 'That did not work'), h('p', null, err.message), btn('dr-go', 'Try again', again))), 'lost');

  /* ---------------------------------------------------------------- 4. inside, and what is kept */
  let started = false; let timer = 0; let logoKept = null; let dirty = false; let books = 0; let since = 0; let seen = 0; let trying = null;
  const seconds = () => { if (since) { seen += Date.now() - since; since = Date.now(); } return Math.round(seen / 1000); };
  const later = (ms) => { dirty = true; clearTimeout(timer); timer = setTimeout(() => keep(false), ms); };
  /* one save at a time; `last` is the one a page sends as it is left, which has to be small, so a logo waits for the next */
  const keep = (last) => { if (last) return send(true); if (!trying) trying = send(false).finally(() => { trying = null; }); else later(1500); return trying; };
  async function send(last) {
    clearTimeout(timer); if (P.stage !== 'dash' || !NET.has()) return;
    const secs = seconds(); const logo = S.cfg.logo ? S.cfg.logo.src : null; const body = { secs, changes: window.FD_PANEL.changes(), books };
    if (dirty) { const { logo: mine, ...rest } = S.cfg; body.setup = Object.assign(rest, { tone: mine ? mine.tone : '' }); if (logo !== logoKept && !last) body.logo = logo; } else if (last && secs < 5 && !books) return;
    const had = { dirty, books, seen }; dirty = last && logo !== logoKept; books = 0; seen = 0;
    try { await NET.save(body, last); if ('logo' in body) logoKept = logo; window.FD_PANEL.note('Kept with your login'); } catch (err) {
      dirty = dirty || had.dirty; books += had.books; seen += had.seen;
      if (err.status === 401) { NET.forget(); P.msg = err.message; P.link = ''; to('signin'); return; }
      window.FD_PANEL.note(err.code === 'offline' || err.status >= 500 ? 'Not kept yet. Trying again.' : err.message); if (err.code === 'logo') logoKept = logo; else if (err.code === 'offline' || err.status >= 500) timer = setTimeout(() => keep(false), 12000);
    }
  }
  const watch = () => { if (document.visibilityState === 'visible' && P.stage === 'dash') { if (!since) since = Date.now(); if (dirty) later(300); } else { if (P.stage === 'dash') keep(true); else seconds(); since = 0; } };
  document.addEventListener('visibilitychange', watch);
  document.addEventListener('fd-changed', (e) => { if (P.stage === 'dash' && e.detail && e.detail.how !== 'start') later((S.cfg.logo ? S.cfg.logo.src : null) !== logoKept ? 150 : 1200); });
  document.addEventListener('fd-book', () => { books += 1; if (P.stage === 'dash') keep(true); });

  /* the page as the visitor left it, or, the first time, with what their own website says about them */
  function enter(me) {
    const same = started && P.email === me.email && dirty && S.cfg; P.name = me.name; P.email = me.email; P.link = ''; P.msg = '';
    const domain = R.emailDomain(me.email); const own = domain && !R.freeMail(domain) ? domain : ''; const tone = (me.setup && me.setup.tone) || 'mid';
    const cfg = same ? S.cfg : me.setup ? Object.assign({}, me.setup, { logo: me.logo ? { src: me.logo, tone, name: '' } : null }) : M.fromPreset('visit', { firm: M.firmOf(own), site: own });
    if (!same) { S.over = { moves: {}, closed: {} }; S.done.clear(); S.later.clear(); S.open.clear(); S.more.clear(); S.src = {}; S.tab = 'myday'; S.wrote = 0; window.FD_PANEL.reset(); window.FD_PANEL.setChanges(me.changes); logoKept = me.logo || null; dirty = false; }
    P.stage = 'dash'; document.body.classList.remove('cc-locked'); door.hidden = true; door.replaceChildren(); seen = 0; since = Date.now();
    if (!started) { started = true; U.start(first(), cfg); document.getElementById('cc-lock').hidden = false; } else { S.me = first(); S.who = S.me; U.setCfg(cfg, 'start'); }
    window.dispatchEvent(new Event('resize')); U.show(S.tab || 'myday'); window.scrollTo(0, 0);
    if (same) { later(200); return; }
    if (me.setup) return;
    later(400); setTimeout(() => { if (P.stage === 'dash') window.FD_PANEL.open('process', { first: true, quiet: true }); }, 500);
    if (own) window.FD_PANEL.meet(own);
  }

  /* ---------------------------------------------------------------- from one to the next */
  const STAGES = { signup, sent, signin };
  function paint(node, stage) { window.FD_PANEL.close(); document.title = `${SITE.brand}: your sales process as a dashboard`; P.stage = stage; seconds(); since = 0; document.body.classList.add('cc-locked'); door.hidden = false; door.replaceChildren(node); window.scrollTo(0, 0); }
  function to(stage) {
    paint(STAGES[stage](), stage); if (!window.matchMedia('(min-width: 900px)').matches && stage !== 'sent') return;
    const f = stage === 'sent' ? door.querySelector('h1') : stage === 'signin' ? door.querySelector(P.link ? 'button[type="submit"]' : P.email ? '#dr-secret' : '#dr-user') : door.querySelector('#dr-name'); if (f) f.focus({ preventScroll: true });
  }
  document.getElementById('cc-lock').addEventListener('click', async () => { if (trying) await trying; clearTimeout(timer); await (dirty ? keep(false) : keep(true)); await NET.signout(); P.link = ''; P.logo = null; to('signin'); });
  async function boot() {
    const k = (/[#&]k=([A-Za-z0-9_-]{43})(?:&|$)/.exec(window.location.hash) || [])[1] || '';
    if (window.location.hash) { try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* the address keeps it */ } }
    try {
      if (k) {
        wait('Opening your link…'); let r = null;
        try { r = await NET.link(k); } catch (err) { if (err.code !== 'link') throw err; P.msg = err.message; }
        if (r && NET.has()) { try { const me = await NET.me(); if (me.email === r.email) { enter(me); return; } } catch (err) { if (err.status !== 401) throw err; NET.forget(); } }
        if (r) { P.link = k; P.name = r.name; P.email = r.email; P.firm = r.firm; P.logo = r.logo ? { src: r.logo, tone: r.tone || 'mid' } : null; to('signin'); return; }
      }
      if (NET.has()) { wait('Opening your dashboard…'); try { enter(await NET.me()); return; } catch (err) { if (err.status !== 401) throw err; NET.forget(); P.msg = P.msg || err.message; } to('signin'); return; }
      to(P.msg ? 'signin' : 'signup');
    } catch (err) { lost(err, () => { if (k) window.location.hash = 'k=' + k; else boot(); }); }
  }
  window.addEventListener('hashchange', () => { if (/[#&]k=/.test(window.location.hash)) boot(); });
  window.FD_DOOR = { boot, state: () => P };
  boot();
})();
