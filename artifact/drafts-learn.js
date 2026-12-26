/* Suggested messages: where things stand, and what the drafts have learned (Hemang, Dec 17, 2026).

   The daily drafts job (scripts/fn_drafts.mjs) now writes, before each message, where things stand with the person
   (`sit` on the draft row), remembers its earlier drafts, compares each with what our side then sent, and keeps what
   that teaches (dataset `draft_learn`: rules, the weekly number, the last comparisons). This file shows both, and
   changes no rule of its own:

   - above every suggested message (Founder Network Today `textarea.cc-ft-ta`, the B2B follow-up list, My day and the
     contact brief `textarea.cc-fu-ta`, each with `data-zid`): where things stand in one sentence, whose move it is,
     what was agreed in their own words, what lands with them and what to avoid;
   - under it: what the draft was written with (the learned rules that applied, the notes on this person, how many of
     the sender's own messages it was modeled on), each with its switch;
   - one dialog, What the drafts have learned (also `#learned`): how many drafts went out as written, edited or
     rewritten by week and sender, every rule with its evidence and switch, and the last comparisons.

   A switch is saved in the backend (`/learn/switch`) and takes effect at the next daily run. Rules and one person's
   notes can be switched by a login that may change Zoho; everything at once only by a login that manages logins.
   Nothing here is sent anywhere and nothing is written to Zoho. A build with no `sit` and no `draft_learn` shows
   nothing. Undo: drop this file and its stylesheet. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayOf = (v) => {
    const s = str(v);
    if (DAY_RE.test(s)) return s;
    const t = Date.parse(s);
    return Number.isFinite(t) ? dayFmt.format(new Date(t)) : '';
  };
  const dayWords = (v, today) => {
    const d = dayOf(v);
    if (!d) return '';
    const x = new Date(d + 'T12:00:00Z');
    const sameYear = !today || d.slice(0, 4) === str(today).slice(0, 4);
    return x.toLocaleDateString('en-US', sameYear ? { timeZone: 'UTC', month: 'short', day: 'numeric' } : { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  };
  const clip = (s, n) => { const t = str(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /* ---------- rules for the view (pure) ---------- */
  /* Whose move it is. A day they named themselves wins; otherwise the side that wrote last, read in code by the job,
     and the kind of message the draft is. `side` places the marker: ours (with us), theirs, wait, none. */
  function moveOf(d, today) {
    const sit = (d && d.sit) || {};
    const ball = sit.ball || {};
    const t = today || dayOf(Date.now());
    if (DAY_RE.test(str(sit.wait_until)) && sit.wait_until > t) {
      return { side: 'wait', head: 'Waiting until ' + dayWords(sit.wait_until, t), text: 'They asked us to come back then' + (sit.wait_quote ? `: “${clip(sit.wait_quote, 160)}”` : '.'), until: sit.wait_until };
    }
    const th = ball.theirs || null; const ou = ball.ours || null;
    /* A booked meeting is the next step, unless something they wrote still waits for an answer (Dec 23, 2026: the job now
       reads the calendars, and a draft before a meeting is written about it). */
    const bk = dayOf((sit.booked || {}).at);
    if (bk && bk >= t && !(ball.side === 'them' && /answer/.test(str(d.purpose)))) {
      return { side: 'wait', head: 'Meeting booked for ' + dayWords(bk, t), text: /^meeting/.test(str(d.purpose)) ? 'This message is about it.' : 'That is the next step with them.', until: bk };
    }
    if (ball.side === 'them' && th) {
      const said = `They wrote last, ${dayWords(th.at, t)}${th.ch ? ' on ' + th.ch : ''}${th.text ? `: “${clip(th.text, 160)}”` : '.'}`;
      return { side: 'ours', head: d.kind === 'reply' ? 'Our move: a reply' : 'Our move', text: said };
    }
    if (ball.side === 'us' && ou) {
      return { side: 'theirs', head: 'Their move', text: `We wrote last, ${dayWords(ou.at, t)}${ou.ch ? ' on ' + ou.ch : ''}${ou.by ? ' (' + ou.by + ')' : ''}, and nothing has come back. This is a light follow-up.` };
    }
    return { side: 'none', head: 'No messages on record either way', text: '' };
  }
  /* A rule's reach in words: one teammate on one channel, or one kind of person and message. */
  function scopeLabel(r) {
    if (!r) return '';
    if (r.by) return `${r.by}${r.ch ? ', ' + r.ch : ''}`;
    return str(r.cls_label);
  }
  /* What a rule rests on, in words. */
  function evidence(r) {
    if (!r) return '';
    const base = `${r.n} of ${plural(r.of, 'compared message', 'compared messages')}`;
    return r.by ? base : `${base}, ${plural(r.people || 0, 'person', 'people')}`;
  }
  /* What one draft was written with: the live rules it lists, the notes on the person, and its models. */
  function usedOf(d, rules) {
    const by = new Map((rules || []).map((r) => [r.key, r]));
    const list = (d && Array.isArray(d.rules) ? d.rules : []).map((k) => by.get(k)).filter(Boolean);
    return { rules: list, notes: d && Array.isArray(d.notes) ? d.notes.filter((n) => n && n.text) : [], ex: Number(d && d.ex) || 0, prev: Number(d && d.prev_n) || 0 };
  }
  /* The weekly number for one sender ('' = everyone): each week's counts, and the totals. */
  const OUT = ['as_is', 'edited', 'rewritten', 'different'];
  const OUT_LABEL = { as_is: 'Sent as written', edited: 'Edited', rewritten: 'Rewritten', different: 'Wrote something else' };
  function totals(weeks, by) {
    const who = str(by);
    const rows = (weeks || []).filter((w) => w && str(w.by) === who).sort((a, b) => str(a.week).localeCompare(str(b.week)));
    const sum = { n: 0, as_is: 0, edited: 0, rewritten: 0, different: 0 };
    rows.forEach((w) => { OUT.forEach((k) => { sum[k] += Number(w[k]) || 0; }); sum.n += Number(w.n) || 0; });
    return { weeks: rows, sum, senders: [...new Set((weeks || []).map((w) => str(w.by)).filter(Boolean))].sort() };
  }
  function ledeOf(sum, who) {
    if (!sum || !sum.n) return who ? `No draft for ${who} has been compared with a sent message yet.` : 'No draft has been compared with a sent message yet.';
    const parts = [`${sum.as_is} went out as written`, `${sum.edited} ${sum.edited === 1 ? 'was' : 'were'} edited`, `${sum.rewritten} ${sum.rewritten === 1 ? 'was' : 'were'} rewritten`];
    if (sum.different) parts.push(`${sum.different} ${sum.different === 1 ? 'was' : 'were'} set aside for something else`);
    return `Of ${plural(sum.n, 'draft', 'drafts')} ${who ? who + ' ' : 'the team '}sent a message after, ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}.`;
  }
  const API = { moveOf, scopeLabel, evidence, usedOf, totals, ledeOf, OUT, OUT_LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (!root || !root.document || !root.dash || root.CC_DRAFTS_LEARN) return;

  /* ---------- the page ---------- */
  const document = root.document;
  const dash = root.dash;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => str(root.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const rowsOf = (id) => { try { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };
  const today = () => dayOf(Date.now());
  const first = (name) => str(name).trim().split(/\s+/)[0] || '';

  let dMemo = { src: null, map: new Map() };
  const drafts = () => {
    const src = rowsOf('fn_drafts');
    if (dMemo.src !== src) dMemo = { src, map: new Map(src.filter((r) => r && r.kind_row === 'draft' && r.zid).map((r) => [str(r.zid), r])) };
    return dMemo.map;
  };
  let lMemo = { src: null, v: null };
  const learn = () => {
    const src = rowsOf('draft_learn');
    if (lMemo.src !== src) {
      lMemo = { src, v: { run: src.find((r) => r && r.kind_row === 'run') || null, rules: src.filter((r) => r && r.kind_row === 'rule'), weeks: src.filter((r) => r && r.kind_row === 'week'), pairs: src.filter((r) => r && r.kind_row === 'pair') } };
    }
    return lMemo.v;
  };
  let rMemo = { src: null, map: new Map() };
  const roster = () => {
    const src = rowsOf('qa_contact_rows');
    if (rMemo.src !== src) rMemo = { src, map: new Map(src.map((r) => [str(r.id), r])) };
    return rMemo.map;
  };

  /* ---------- the switches, as the backend holds them now ---------- */
  const sw = { loaded: false, loading: null, can: false, canAll: false, map: new Map() };
  const ident = () => { const u = root.CC_USER; return u && u.name && u.auth ? { user: u.name, auth: u.auth } : null; };
  const call = async (method, path, body) => {
    const id = ident();
    if (!id || !base()) throw new Error('Sign in to the dashboard with your own password to do this.');
    let res;
    try { res = await root.fetch(base() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); }
    catch (err) { throw new Error('No answer came back. Try again.'); }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || `That could not be saved (HTTP ${res.status}).`);
    return j;
  };
  const loadSwitches = (force) => {
    if (sw.loading) return sw.loading;
    if (sw.loaded && !force) return Promise.resolve();
    if (!ident() || (root.CC_SCOPE && root.CC_SCOPE.full === false)) return Promise.resolve();
    sw.loading = call('GET', '/learn/switches').then((j) => {
      sw.map = new Map((Array.isArray(j.switches) ? j.switches : []).map((s) => [str(s.key), { off: Boolean(s.off), by: str(s.by), at: str(s.at) }]));
      sw.can = Boolean(j.can_switch); sw.canAll = Boolean(j.can_switch_all); sw.loaded = true;
      redrawAll();
    }).catch(() => { /* the page shows what the last run used, with no switches */ }).finally(() => { sw.loading = null; });
    return sw.loading;
  };
  /* A key's state: what the backend holds now when it has answered, else what the last run saw. `pending` says the
     drafts on screen were written the other way. */
  const stateOf = (key, ranOff) => {
    const live = sw.map.get(key);
    const off = sw.loaded ? Boolean(live && live.off) : Boolean(ranOff);
    return { off, pending: sw.loaded && off !== Boolean(ranOff), by: live ? live.by : '', at: live ? live.at : '' };
  };
  const allOff = () => { const run = learn().run; return stateOf('all', run && run.all_off); };
  const setSwitch = async (key, off) => {
    const j = await call('POST', '/learn/switch', { key, off });
    sw.map.set(key, { off, by: str(j.by || (ident() || {}).user), at: str(j.at || new Date().toISOString()) });
    redrawAll();
  };
  /* A real switch: a button with role switch, its state in words beside it, an error under it when the save fails. */
  const switchBtn = (key, st, label, disabled) => {
    const wrap = el('span', 'cc-dl-swwrap');
    const b = el('button', 'cc-dl-switch');
    b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', st.off ? 'false' : 'true'); b.setAttribute('aria-label', label);
    b.append(el('span', 'cc-dl-thumb'));
    const word = el('span', 'cc-dl-swword', st.off ? 'Off' : 'On');
    if (disabled) { b.disabled = true; b.title = disabled; }
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (b.disabled) return;
      b.disabled = true;
      const old = wrap.querySelector('.cc-dl-err'); if (old) old.remove();
      setSwitch(key, !st.off).catch((err) => { b.disabled = false; wrap.append(el('span', 'cc-dl-err', ' ' + ((err && err.message) || 'That could not be saved.'))); });
    });
    wrap.append(b, word);
    return wrap;
  };
  const pendingNote = (st) => (st.pending ? el('span', 'cc-dl-pending', st.off ? 'Off from the next daily run' : 'On from the next daily run') : null);

  /* ---------- above the draft: where things stand ---------- */
  const fact = (dl, term, build) => { const dt = el('dt', null, term); const dd = el('dd'); build(dd); dl.append(dt, dd); };
  const quoteNode = (q) => el('q', 'cc-dl-q', clip(q, 200));
  const sitNode = (d, name) => {
    const sit = d.sit;
    const t = today();
    const box = el('div', 'cc-dl-sit');
    box.dataset.norl = '1';
    box.append(el('p', 'cc-dl-lab', 'Where things stand'));
    if (sit.stands) box.append(el('p', 'cc-dl-stands', sit.stands));
    if (sit.who) box.append(el('p', 'cc-dl-who', sit.who));
    const mv = moveOf(d, t);
    const move = el('div', 'cc-dl-move cc-dl-move-' + mv.side);
    const us = first(d.from) || 'Us'; const them = first(name) || 'Them';
    const track = el('span', 'cc-dl-track'); track.setAttribute('aria-hidden', 'true');
    track.append(el('span', 'cc-dl-end', us), el('span', 'cc-dl-line'), el('span', 'cc-dl-end', them));
    if (mv.side === 'wait') track.append(el('span', 'cc-dl-flag', dayWords(mv.until, t)));
    const words = el('p', 'cc-dl-movetext');
    words.append(el('b', null, mv.head + (mv.text ? '. ' : '')), mv.text);
    move.append(track, words);
    box.append(move);
    const dl = el('dl', 'cc-dl-facts');
    if (sit.agreed) fact(dl, 'Agreed', (dd) => { dd.append(sit.agreed + ' '); if (sit.agreed_quote) dd.append(quoteNode(sit.agreed_quote)); if (sit.agreed_date) dd.append(el('span', 'cc-dl-when', ' ' + dayWords(sit.agreed_date, t))); });
    const many = (term, list) => { if (Array.isArray(list) && list.length) fact(dl, term, (dd) => { list.forEach((x, i) => { if (i) dd.append(el('br')); dd.append(x.what + ' '); if (x.quote) dd.append(quoteNode(x.quote)); }); }); };
    many('Lands with them', sit.works);
    many('Avoid', sit.avoid);
    if (dl.children.length) box.append(dl);
    return box;
  };

  /* ---------- under the draft: what it was written with ---------- */
  const openUsed = new Set();
  const usedNode = (d, name) => {
    const L = learn();
    const u = usedOf(d, L.rules);
    const everything = allOff();
    const p = el('div', 'cc-dl-used');
    p.dataset.norl = '1';
    const bits = [];
    if (u.rules.length) bits.push(plural(u.rules.length, 'thing learned from what the team sends', 'things learned from what the team sends'));
    if (u.notes.length) bits.push(plural(u.notes.length, 'note', 'notes') + ' on ' + (first(name) || 'this person'));
    if (u.ex) bits.push(`${plural(u.ex, 'message', 'messages')} ${first(d.from) || 'the sender'} really sent, as models`);
    const line = el('p', 'cc-dl-usedline');
    line.append(bits.length ? 'Written with ' + bits.join(bits.length > 2 ? ', ' : ' and ') + '.' : 'Written from the records alone: nothing learned applies here yet.');
    if (u.prev) line.append(` ${plural(u.prev, 'earlier draft', 'earlier drafts')} for ${first(name) || 'them'} ${u.prev === 1 ? 'is' : 'are'} kept to compare with what gets sent.`);
    if (everything.off) line.append(el('span', 'cc-dl-pending', ' Learning is switched off' + (everything.pending ? ' from the next daily run.' : '.')));
    p.append(line);
    const acts = el('p', 'cc-dl-usedacts');
    const has = u.rules.length + u.notes.length > 0;
    if (has) {
      const tog = el('button', 'cc-dl-link', openUsed.has(d.zid) ? 'Hide them' : 'Show them');
      tog.type = 'button'; tog.setAttribute('aria-expanded', openUsed.has(d.zid) ? 'true' : 'false');
      tog.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (openUsed.has(d.zid)) openUsed.delete(d.zid); else openUsed.add(d.zid); redrawAll(); });
      acts.append(tog);
    }
    const all = el('button', 'cc-dl-link', 'What the drafts have learned');
    all.type = 'button';
    all.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openDialog(); });
    acts.append(all);
    p.append(acts);
    if (has && openUsed.has(d.zid)) {
      const ul = el('ul', 'cc-dl-usedlist');
      u.rules.forEach((r) => {
        const st = stateOf(r.key, r.off);
        const li = el('li', st.off ? 'cc-dl-off' : null);
        const main = el('span', 'cc-dl-rule');
        main.append(el('b', null, r.text), el('small', null, `${scopeLabel(r)} · ${evidence(r)}`));
        li.append(main);
        if (sw.loaded && sw.can) li.append(switchBtn(r.key, st, `Use this for ${scopeLabel(r)}: ${r.label}`));
        const pn = pendingNote(st); if (pn) li.append(pn);
        ul.append(li);
      });
      if (u.notes.length) {
        const key = 'p:' + d.zid;
        const st = stateOf(key, false);
        const li = el('li', st.off ? 'cc-dl-off' : null);
        const main = el('span', 'cc-dl-rule');
        main.append(el('b', null, `Notes on ${first(name) || 'this person'}, from what was changed before sending`));
        u.notes.forEach((n) => main.append(el('small', null, `${dayWords(n.at, today())}: ${n.text}`)));
        li.append(main);
        if (sw.loaded && sw.can) li.append(switchBtn(key, st, `Use the notes on ${name || 'this person'}`));
        const pn = pendingNote(st); if (pn) li.append(pn);
        ul.append(li);
      }
      p.append(ul);
    }
    return p;
  };

  /* ---------- mounting ---------- */
  const SEL = 'textarea.cc-ft-ta[data-zid], textarea.cc-fu-ta[data-zid]';
  const nameOf = (zid) => { const z = roster().get(str(zid)); return z ? str(z.name) : ''; };
  const decorate = (ta) => {
    const zid = str(ta.dataset.zid);
    ta.dataset.dl = '1';
    if (!/^\d{6,24}$/.test(zid) || !ta.parentElement) return;
    const d = drafts().get(zid);
    if (!d || !d.message) return;
    const name = nameOf(zid);
    if (d.sit && (d.sit.stands || d.sit.who)) ta.before(sitNode(d, name));
    if (learn().run || d.ex || d.prev_n) { const u = usedNode(d, name); u.dataset.zid = zid; ta.parentElement.append(u); }
  };
  const scan = () => {
    document.querySelectorAll(SEL).forEach((ta) => { if (!ta.dataset.dl) { try { decorate(ta); } catch (err) { /* the draft still works without it */ } } });
  };
  /* A switch or an opened list redraws the notes under each draft in place, and the dialog when it is open. */
  function redrawAll() {
    document.querySelectorAll('.cc-dl-used[data-zid]').forEach((node) => {
      const d = drafts().get(node.dataset.zid);
      if (!d) { node.remove(); return; }
      const fresh = usedNode(d, nameOf(node.dataset.zid)); fresh.dataset.zid = node.dataset.zid;
      node.replaceWith(fresh);
    });
    if (dlg && dlg.open) drawDialog();
  }

  /* ---------- the dialog: what the drafts have learned ---------- */
  let dlg = null;
  const view = { by: '', pairsOpen: false, howOpen: false };
  const bars = (t) => {
    const max = Math.max(1, ...t.weeks.map((w) => Number(w.n) || 0));
    const wrap = el('div', 'cc-dl-chart');
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', 'Drafts by week: ' + t.weeks.map((w) => `week of ${dayWords(w.week, today())}, ${OUT.map((k) => `${w[k] || 0} ${OUT_LABEL[k].toLowerCase()}`).join(', ')}`).join('; '));
    t.weeks.forEach((w) => {
      const col = el('div', 'cc-dl-col');
      col.title = `Week of ${dayWords(w.week, today())}: ` + OUT.filter((k) => w[k]).map((k) => `${w[k]} ${OUT_LABEL[k].toLowerCase()}`).join(', ');
      col.append(el('span', 'cc-dl-coln', str(w.n)));
      const stack = el('div', 'cc-dl-stack');
      stack.style.height = Math.max(6, Math.round(100 * (Number(w.n) || 0) / max)) + '%';
      OUT.forEach((k) => { const n = Number(w[k]) || 0; if (!n) return; const seg = el('span', 'cc-dl-seg cc-dl-seg-' + k); seg.style.flexGrow = str(n); stack.append(seg); });
      const plot = el('div', 'cc-dl-plot'); plot.append(stack);
      col.append(plot, el('span', 'cc-dl-colw', dayWords(w.week, today())));
      wrap.append(col);
    });
    return wrap;
  };
  const ruleRow = (r) => {
    const st = stateOf(r.key, r.off);
    const li = el('li', 'cc-dl-rrow' + (st.off ? ' cc-dl-off' : ''));
    const main = el('div', 'cc-dl-rmain');
    main.append(el('b', null, r.text));
    const meta = [`${scopeLabel(r)}`, evidence(r), `in use since ${dayWords(r.since, today())}`];
    if (r.used) meta.push(`behind ${plural(r.used, 'draft', 'drafts')} today`);
    if (r.tag === 'shorter' || r.tag === 'longer') { if (Number(r.ratio) > 0) meta.push(`sent messages run at ${Math.round(Number(r.ratio) * 100)}% of the draft's length`); }
    if (r.kept) meta.push('kept because drafts written with it go out unchanged');
    main.append(el('small', null, meta.join(' · ')));
    const offBy = st.by || str(r.off_by); const offAt = st.at || str(r.off_at);
    if (st.off && offBy) main.append(el('small', 'cc-dl-offby', `Switched off by ${offBy}${offAt ? ' on ' + dayWords(offAt, today()) : ''}.`));
    li.append(main);
    const right = el('div', 'cc-dl-rright');
    if (sw.loaded && sw.can) right.append(switchBtn(r.key, st, `Use this for ${scopeLabel(r)}: ${r.label}`));
    else right.append(el('span', 'cc-dl-swword', st.off ? 'Off' : 'On'));
    const pn = pendingNote(st); if (pn) right.append(pn);
    li.append(right);
    return li;
  };
  function drawDialog() {
    const L = learn();
    const panel = dlg.querySelector('.cc-dl-panel');
    const keepScroll = panel.scrollTop;
    panel.replaceChildren();
    const head = el('div', 'cc-dl-head');
    head.append(el('h2', null, 'What the drafts have learned'));
    const close = el('button', 'cc-chip', 'Close'); close.type = 'button'; close.addEventListener('click', () => dlg.close());
    head.append(close);
    panel.append(head);
    if (!L.run) {
      panel.append(el('p', 'cc-dl-lede', 'Nothing yet. The daily run compares each draft with the message our side sends after it, and what it learns shows here from the first run that finds one.'));
      return;
    }
    const t = totals(L.weeks, view.by);
    panel.append(el('p', 'cc-dl-lede', ledeOf(t.sum, view.by)));
    const sub = el('p', 'cc-dl-fine');
    sub.append(`Last 8 weeks, as of ${dayWords(L.run.at, today())}. A draft counts once someone sends that person a message within 14 days of it: read from the conversations the dashboard already holds, an edit saved here, or words pasted with I sent it.`);
    panel.append(sub);
    if (t.senders.length > 1) {
      const chips = el('div', 'cc-dl-chips');
      [''].concat(t.senders).forEach((who) => {
        const c = el('button', 'cc-chip', who || 'Everyone'); c.type = 'button'; c.setAttribute('aria-pressed', view.by === who ? 'true' : 'false');
        c.addEventListener('click', () => { view.by = who; drawDialog(); });
        chips.append(c);
      });
      panel.append(chips);
    }
    if (t.weeks.length) {
      panel.append(bars(t));
      const legend = el('p', 'cc-dl-legend');
      OUT.forEach((k) => { if (!t.sum[k]) return; const s = el('span', 'cc-dl-key'); s.append(el('i', 'cc-dl-seg-' + k), `${OUT_LABEL[k]} ${t.sum[k]}`); legend.append(s); });
      panel.append(legend);
    }

    /* the rules */
    const everything = allOff();
    const sec = el('section', 'cc-dl-sec');
    const sh = el('div', 'cc-dl-sechead');
    const live = L.rules.filter((r) => !stateOf(r.key, r.off).off).length;
    sh.append(el('h3', null, L.rules.length ? `${plural(L.rules.length, 'rule', 'rules')} learned, ${live} in use` : 'No rule yet'));
    if (sw.loaded && sw.canAll) {
      const all = el('span', 'cc-dl-allsw');
      all.append(el('span', null, 'Use what the drafts have learned'), switchBtn('all', everything, 'Use what the drafts have learned, for everyone'));
      const pn = pendingNote(everything); if (pn) all.append(pn);
      sh.append(all);
    } else if (everything.off) sh.append(el('span', 'cc-dl-pending', 'Learning is switched off for everyone' + (everything.by ? `, by ${everything.by}` : '') + '.'));
    sec.append(sh);
    if (!L.rules.length) {
      sec.append(el('p', 'cc-dl-fine', 'A rule appears once the same change shows up often enough: for one teammate on one channel after five compared messages, for a kind of person and message after three messages to two different people. One message only ever changes the notes on that one person.'));
    } else {
      const voice = L.rules.filter((r) => r.by); const situ = L.rules.filter((r) => !r.by);
      const group = (title, list) => { if (!list.length) return; sec.append(el('h4', 'cc-dl-gh', title)); const ul = el('ul', 'cc-dl-rules'); list.forEach((r) => ul.append(ruleRow(r))); sec.append(ul); };
      group('How each teammate writes', voice);
      group('What fits the situation', situ);
      sec.append(el('p', 'cc-dl-fine', 'A switch takes effect at the next daily run, which rewrites the drafts that used the rule. A rule lapses by itself after 120 days with nothing new behind it, or once three messages go the other way.'));
    }
    panel.append(sec);

    /* notes on people */
    if (L.run.notes_people) panel.append(el('p', 'cc-dl-fine', `${plural(L.run.notes_people, 'person has', 'people have')} notes of their own, from what was changed before sending to them. They show under that person's draft, with their own switch.`));

    /* the last comparisons */
    if (L.pairs.length) {
      const det = el('details', 'cc-dl-fold');
      det.open = view.pairsOpen;
      det.addEventListener('toggle', () => { view.pairsOpen = det.open; });
      det.append(el('summary', null, `The last ${plural(L.pairs.length, 'comparison', 'comparisons')}`));
      const wrap = el('div', 'cc-dl-tablewrap');
      const tb = el('table', 'cc-dl-tbl'); tb.dataset.nosort = '1';
      const hr = el('tr'); ['Sent', 'To', 'From', 'What happened to the draft', 'What changed'].forEach((h) => hr.append(el('th', null, h)));
      const thead = el('thead'); thead.append(hr); tb.append(thead);
      const body = el('tbody');
      const SRC = { record: '', edit: 'saved edit', paste: 'pasted' };
      L.pairs.forEach((p) => {
        const tr = el('tr');
        const who = el('td');
        const nm = nameOf(p.zid);
        if (nm && typeof root.CC_BRIEF === 'function') { const b = el('button', 'cc-dl-link', nm); b.type = 'button'; b.addEventListener('click', () => { dlg.close(); root.CC_BRIEF(str(p.zid)); }); who.append(b); } else who.textContent = nm || 'Not in this build';
        const what = el('td');
        what.append(el('span', 'cc-dl-out cc-dl-out-' + p.outcome, OUT_LABEL[p.outcome] || str(p.outcome)));
        if (SRC[p.src]) what.append(el('small', null, ' ' + SRC[p.src]));
        const ch = el('td');
        const tags = (Array.isArray(p.tags) ? p.tags : []).map((k) => { const r = L.rules.find((x) => x.tag === k); return r ? r.label : str(k).replace(/[_:]/g, ' '); });
        ch.append(p.why ? p.why : tags.length ? tags.join(', ') : p.outcome === 'as_is' ? 'Nothing' : '');
        if (p.why && tags.length) ch.append(el('small', null, ' ' + tags.join(', ')));
        tr.append(el('td', null, dayWords(p.at, today())), who, el('td', null, `${str(p.by)}${p.ch ? ', ' + p.ch : ''}`), what, ch);
        body.append(tr);
      });
      tb.append(body); wrap.append(tb); det.append(wrap);
      panel.append(det);
    }

    const how = el('details', 'cc-dl-fold');
    how.open = view.howOpen;
    how.addEventListener('toggle', () => { view.howOpen = how.open; });
    how.append(el('summary', null, 'How this works'));
    const hp = el('div', 'cc-dl-how');
    [
      'Each day the run keeps the draft it wrote for a person. When our side then writes to them, it lays the two side by side: sent as written, edited, rewritten, or something else entirely.',
      'One message changes only the notes on that person. A habit of one teammate on one channel (length, greeting, sign-off, tone) needs the same change in five compared messages. A rule about what to say in a situation needs three messages to two different people.',
      'What it reads: the conversations the dashboard already holds, an edit saved under a draft, and words pasted with I sent it. Pasted words are kept sealed and used only for this; nobody sees them on the dashboard and nothing goes to Zoho.',
      'A draft is never compared when they wrote in between, since the message then answers something the draft never saw.',
      `This run: ${plural(Number(L.run.compared_new) || 0, 'new comparison', 'new comparisons')}, ${Number(L.run.compared) || 0} on record${L.run.waiting ? `, ${L.run.waiting} waiting for the next run` : ''}${L.run.backend === false ? '. Pasted words and saved edits could not be read this run' : ''}.`,
    ].forEach((s) => hp.append(el('p', null, s)));
    how.append(hp);
    panel.append(how);
    panel.scrollTop = keepScroll;
  }
  function openDialog() {
    if (!dlg) {
      dlg = el('dialog', 'cc-dl-dlg');
      dlg.setAttribute('aria-label', 'What the drafts have learned');
      dlg.dataset.norl = '1';
      dlg.append(el('div', 'cc-dl-panel'));
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    drawDialog();
    if (!dlg.open) dlg.showModal();
    loadSwitches(true);
  }

  /* ---------- start ---------- */
  let queued = false;
  const queue = () => { if (!queued) { queued = true; (root.requestAnimationFrame || root.setTimeout)(() => { queued = false; scan(); }); } };
  const fromHash = () => { if (root.location && root.location.hash === '#learned' && ident()) openDialog(); };
  const start = () => {
    scan();
    new root.MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    if (ident()) loadSwitches(false);
    document.addEventListener('cc-signin', () => { sw.loaded = false; loadSwitches(false); });
    root.addEventListener('hashchange', fromHash);
    fromHash();
  };
  /* a new build's drafts replace what is under each textarea */
  try { dash.onData(() => { document.querySelectorAll('.cc-dl-sit, .cc-dl-used').forEach((n) => n.remove()); document.querySelectorAll('textarea[data-dl]').forEach((ta) => { delete ta.dataset.dl; }); queue(); if (dlg && dlg.open) drawDialog(); }); } catch (err) { /* drawn on the next scan */ }
  root.CC_DRAFTS_LEARN = Object.assign({ open: openDialog, reload: () => loadSwitches(true) }, API);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null)));
