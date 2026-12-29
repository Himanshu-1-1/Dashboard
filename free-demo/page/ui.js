/* The dashboard drawn from a setup (model.js) and its made-up firm (world.js). Every tab is drawn from those two, so a
   change to the process is a change to every tab. It uses the real dashboard's classes, so it looks and behaves like it. */
(() => {
  'use strict';
  const M = window.FD_MODEL; const W = window.FD_WORLD;
  const BOOK = (window.FD_SITE || {}).book || '';
  const $ = (id) => document.getElementById(id);
  const { cap, low, plural, count, spelled } = M;

  const h = (tag, o, ...kids) => {
    const n = document.createElement(tag);
    if (typeof o === 'string') n.className = o;
    else if (o) Object.entries(o).forEach(([k, v]) => { if (v == null || v === false) return; if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k === 'style') n.style.cssText = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); });
    kids.flat(4).forEach((c) => { if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const s = (tag, o, ...kids) => { const n = document.createElementNS(NS, tag); Object.entries(o || {}).forEach(([k, v]) => { if (v == null) return; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); }); kids.flat(4).forEach((c) => { if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c))); }); return n; };
  const btn = (cls, text, fn, o) => h('button', Object.assign({ type: 'button', class: cls, onclick: fn }, o || {}), text);
  const card = (id, ...kids) => h('article', { class: 'cc-card', id }, ...kids);
  const headed = (title, sub, ...rest) => h('div', 'cc-card-head', h('h2', null, title), sub ? h('p', null, sub) : null, ...rest);

  /* ---------------------------------------------------------------- state */
  const S = { cfg: null, me: 'You', email: '', w: null, over: { moves: {}, closed: {} }, done: new Map(), later: new Set(), open: new Set(), tab: 'myday', who: '', wrote: 0, src: {}, whoAt: 'open', whoQ: '', more: new Set(), dirty: new Set() };
  const words = () => ({ p: S.cfg.person || 'customer', ps: plural(S.cfg.person || 'customer'), d: S.cfg.deal || 'deal', ds: plural(S.cfg.deal || 'deal') });
  const stepName = (i) => S.w.steps[i].name;
  const day = (t, o) => new Date(t).toLocaleDateString('en-US', o || { month: 'short', day: 'numeric' });
  const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const ago = (n) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
  const listed = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const hue = (k) => M.HUES[S.cfg.sources[k] ? S.cfg.sources[k].hue : 0];
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------- toast */
  const toastBox = h('div', { class: 'cc-demo-toast', role: 'status', 'aria-live': 'polite' }); let toastT = 0;
  const toast = (text) => { if (!toastBox.isConnected) document.body.append(toastBox); toastBox.textContent = text; toastBox.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastBox.classList.remove('on'), 3600); };
  const copy = async (text, b) => {
    try { await navigator.clipboard.writeText(text); const was = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = was; }, 1600); } catch (e) { toast('Your browser did not allow copying. Select the text and copy it.'); }
  };

  /* ---------------------------------------------------------------- small parts */
  const dot = (k) => h('i', { class: 'cc-dot', style: `background:${hue(k)}` });
  const camp = (k) => h('span', { class: 'cc-md-camp', style: `--cc-md-hue:${hue(k)}` }, S.cfg.sources[k].name);
  const nameBtn = (p) => btn('cc-md-name', p.name, () => openPerson(p.id));
  const stepPill = (p) => h('span', 'cc-pill fd-step', p.lost ? 'Lost' : stepName(p.at));
  const link = (text, tab, fn) => btn('cc-md-go', text, () => { if (fn) fn(); go(tab); });
  const bookBtn = (text) => h('a', { class: 'cc-demo-cta', href: BOOK, target: '_blank', rel: 'noopener', onclick: () => document.dispatchEvent(new CustomEvent('fd-book')) }, text || 'Book a 20-minute walkthrough');
  const table = (heads, rows, o) => h('div', (o && o.scroll) ? 'cc-scroll' : 'cc-md-wrap', h('table', 'cc-tbl cc-md-tbl', h('thead', null, h('tr', null, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, rows)));
  const empty = (text) => h('p', 'cc-empty', text);

  /* ---------------------------------------------------------------- charts */
  /* drawn at the width there is, and again when it changes */
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver((list) => list.forEach(({ target }) => { const w = Math.round(target.clientWidth); if (w && target.fdW !== w) { target.fdW = w; target.fdDraw(w); } })) : null;
  const fluid = (cls, draw, label) => { const box = h('div', { class: cls, role: label ? 'img' : null, 'aria-label': label || null }); box.fdDraw = (w) => box.replaceChildren(draw(w)); if (sizes) sizes.observe(box); return box; };

  const ring = (n, of, k) => {
    const pct = of ? n / of : 0; const R = 58; const C = 2 * Math.PI * R;
    return h('div', 'cc-ring', s('svg', { viewBox: '0 0 136 136', 'aria-hidden': 'true' },
      s('circle', { cx: 68, cy: 68, r: R, fill: 'none', stroke: 'var(--cds-chart-grid)', 'stroke-width': 13 }),
      n ? s('circle', { cx: 68, cy: 68, r: R, fill: 'none', stroke: hue(k), 'stroke-width': 13, 'stroke-linecap': 'round', 'stroke-dasharray': `${Math.max(0.01, Math.min(1, pct) * C - 13)} ${C}`, transform: 'rotate(-90 68 68)' }) : null),
    h('div', 'cc-ring-mid', h('div', 'cc-ring-pct', Math.round(pct * 100) + '%'), h('div', 'cc-ring-of', `${n} of ${of}`)));
  };
  const spark = (vals, k, label) => fluid('cc-spark-chart', (w) => {
    const H = 44; const gap = 5; const bw = Math.max(3, (w - gap * (vals.length - 1)) / vals.length); const top = Math.max(1, ...vals);
    return s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` }, vals.map((v, i) => s('rect', { x: i * (bw + gap), y: H - 2 - (v / top) * (H - 6), width: bw, height: Math.max(2, (v / top) * (H - 6)), rx: 2, fill: hue(k), opacity: i === vals.length - 1 ? 1 : 0.5 }, s('title', null, `Week of ${day(S.w.weeks[i])}: ${v}`))));
  }, label);
  const bars = (vals, label, unit) => fluid('cc-svgchart fd-bars', (w) => {
    const H = 190; const B = 26; const T = 20; const n = vals.length; const slot = w / n; const bw = Math.min(46, slot * 0.62); const top = Math.max(1, ...vals);
    return s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` }, s('line', { x1: 0, x2: w, y1: H - B, y2: H - B, class: 'cc-base' }),
      vals.map((v, i) => { const x = i * slot + (slot - bw) / 2; const hgt = (v / top) * (H - B - T); return s('g', null, s('rect', { x, y: H - B - hgt, width: bw, height: Math.max(1, hgt), rx: 4, fill: 'var(--s1)', opacity: i === n - 1 ? 0.55 : 1 }, s('title', null, `Week of ${day(S.w.weeks[i])}: ${count(v, unit)}`)), s('text', { x: x + bw / 2, y: H - B - hgt - 6, 'text-anchor': 'middle', class: 'cc-lbl' }, v), slot > 44 || i % 2 === (n - 1) % 2 ? s('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, day(S.w.weeks[i])) : null); }));
  }, label);
  /* a step's name over a column, on two lines when it is long */
  const twoLines = (name, room) => { const max = Math.max(6, Math.floor(room / 6.6)); if (name.length <= max) return [name]; const wds = name.split(' '); if (wds.length === 1) return [name.length > max ? name.slice(0, max - 1) + '…' : name]; let a = wds[0]; let i = 1; while (i < wds.length && (a + ' ' + wds[i]).length <= max) { a += ' ' + wds[i]; i += 1; } const b = wds.slice(i).join(' '); return b ? [a, b.length > max ? b.slice(0, max - 1) + '…' : b] : [a]; };

  /* every source as a band across the steps: its width is how many people got that far */
  const river = (lanes) => fluid('cc-river', (w) => {
    const st = S.w.steps; const n = st.length;
    if (w < 560) return h('div', 'fd-lanes', lanes.map((l) => h('div', 'fd-lane', h('h3', null, dot(l.k), l.s.name), l.flow.map((f, i) => row(st[i].name, f.got, l.flow[0].got, hue(l.k))))));
    const L = 8; const R = 8; const colw = (w - L - R) / (n - 1); const topv = Math.max(...lanes.map((l) => l.flow[0].got), 1); const half = (v) => (v ? Math.max(1.5, Math.sqrt(v / topv) * 30) : 0.75); const HEAD = 42; const LANE = 112;
    const x = (i) => L + i * colw; const g = [];
    st.forEach((stp, i) => { const at = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'; twoLines(stp.name, colw - 12).forEach((t, k) => g.push(s('text', { x: x(i), y: 13 + k * 14, 'text-anchor': at, class: 'cc-stage' }, t))); g.push(s('line', { x1: x(i), x2: x(i), y1: HEAD - 6, y2: HEAD + lanes.length * LANE - 16, stroke: 'var(--color-border-line)', 'stroke-dasharray': '2 4' })); });
    lanes.forEach((l, k) => {
      const cy = HEAD + k * LANE + 66; const v = l.flow.map((f) => f.got); const c = hue(l.k);
      let up = `M${x(0)} ${cy - half(v[0])}`; let back = '';
      for (let i = 1; i < n; i += 1) { const m = (x(i - 1) + x(i)) / 2; up += `C${m} ${cy - half(v[i - 1])} ${m} ${cy - half(v[i])} ${x(i)} ${cy - half(v[i])}`; back = `C${m} ${cy + half(v[i])} ${m} ${cy + half(v[i - 1])} ${x(i - 1)} ${cy + half(v[i - 1])}` + back; }
      g.push(s('text', { x: x(0), y: cy - half(v[0]) - 22, class: 'cc-lane' }, l.s.name));
      g.push(s('path', { d: `${up}L${x(n - 1)} ${cy + half(v[n - 1])}${back}Z`, fill: c, opacity: 0.82, class: reduced() ? null : 'cc-enter' }));
      v.forEach((val, i) => { const at = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'; if (i && i < n - 1) g.push(s('line', { x1: x(i), x2: x(i), y1: cy - half(val), y2: cy + half(val), stroke: 'var(--color-panel)', 'stroke-width': 2 })); g.push(s('text', { x: x(i), y: cy - half(val) - 6, 'text-anchor': at, class: 'cc-rv' }, String(val), i ? s('tspan', { dx: 4 }, v[i - 1] ? Math.round((val / v[i - 1]) * 100) + '%' : '') : null)); });
    });
    const H = HEAD + lanes.length * LANE; return s('svg', { width: w, height: H, viewBox: `0 0 ${w} ${H}` }, g);
  }, 'How many people from each source got to each step');
  function row(label, v, of, color, note) { return h('div', 'cc-frow', h('span', 'cc-flabel', label), h('div', 'cc-fbar', h('i', { style: `width:${of ? Math.max(1, (v / of) * 100) : 0}%;background:${color}` })), h('span', 'cc-fval', v, note ? h('small', null, ' ' + note) : null)); }

  /* the process as a pipe: between two steps it is as wide as the share of people who move on, so the tight place shows */
  const pipe = (line, held, goal) => fluid('fd-pipe', (w) => {
    const n = line.length;
    if (w < 640) {
      return h('ol', 'fd-pipelist', line.map((l, i) => h('li', held && held.i === i ? 'is-held' : null, h('div', 'fd-pl-top', h('b', null, l.step.name), h('span', null, i === goal ? `${l.got} so far` : `${l.here} here now`)), i < goal && l.rate != null ? h('div', 'fd-pl-gate', h('i', { style: `width:${Math.round(l.rate * 100)}%` }), h('span', null, `${Math.round(l.rate * 100)}% move on`)) : null)));
    }
    const PAD = 30; const cw = (w - PAD * 2) / n; const cy = 78; const HH = 34; const x = (i) => PAD + cw * (i + 0.5); const r = Math.min(30, cw * 0.27); const g = [];
    for (let i = 0; i < n - 1; i += 1) {
      const rate = i >= goal || line[i].rate == null ? 1 : line[i].rate; const a = x(i); const b = x(i + 1); const m = (a + b) / 2; const t = Math.max(2, HH * rate * rate); const tight = held && held.i === i; const c1 = a + (b - a) * 0.3; const c2 = b - (b - a) * 0.3;
      g.push(s('path', { d: `M${a} ${cy - HH}C${c1} ${cy - HH} ${c1} ${cy - t} ${m} ${cy - t}S${c2} ${cy - HH} ${b} ${cy - HH}L${b} ${cy + HH}C${c2} ${cy + HH} ${c2} ${cy + t} ${m} ${cy + t}S${c1} ${cy + HH} ${a} ${cy + HH}Z`, class: tight ? 'fd-tight' : 'fd-tube' }));
      if (i < goal && line[i].rate != null) g.push(s('text', { x: m, y: cy + HH + 24, 'text-anchor': 'middle', class: tight ? 'fd-rate is-held' : 'fd-rate' }, `${Math.round(rate * 100)}% move on`));
    }
    line.forEach((l, i) => {
      g.push(s('circle', { cx: x(i), cy, r: r + 3, class: 'fd-node' }), s('text', { x: x(i), y: cy + 7, 'text-anchor': 'middle', class: 'fd-count' }, i >= goal ? l.got : l.here));
      twoLines(l.step.name, cw - 8).forEach((t, k, all) => g.push(s('text', { x: x(i), y: (all.length > 1 ? 14 : 26) + k * 15, 'text-anchor': 'middle', class: 'fd-stepname' }, t)));
      g.push(s('text', { x: x(i), y: cy + HH + 46, 'text-anchor': 'middle', class: 'fd-sub' }, i > goal ? 'so far' : i === goal ? 'made it' : l.stuck ? `${l.stuck} overdue` : 'none overdue'));
    });
    return s('svg', { width: w, height: 164, viewBox: `0 0 ${w} 164` }, g);
  }, held ? `The steps of a sale. Fewest people move on after ${held.step.name}.` : 'The steps of a sale');

  /* ---------------------------------------------------------------- the message box under a line */
  const draftBox = (p) => {
    const ta = h('textarea', { class: 'cc-fd-text-area', rows: 7, 'aria-label': `Message to ${p.name}` }); ta.value = W.draft(S.cfg, S.w, p);
    const cp = btn('cc-go cc-do', 'Copy', () => copy(ta.value, cp));
    return h('div', 'cc-dy-draft', h('p', 'cc-md-sub', p.saidBy === 'them' ? 'An answer to what they wrote. Change anything before you send it.' : `A message to move it on to ${p.next.name}. Change anything before you send it.`), ta,
      h('div', 'fd-acts', cp, btn('cc-go', 'I sent it', () => settleLine(p, 'written to'))));
  };
  const keyOf = (p) => p.id + ':' + p.at;
  const settleLine = (p, how) => { S.done.set(keyOf(p), { p, how }); S.open.delete(p.id); stale(); toast(`${p.first} is off today’s list.`); };

  /* how the first step reads as a count: 27 new inquiries, 27 people contacted */
  const cameIn = (n) => { const st = S.w.steps[0]; const nm = low(st.name); return /^new /.test(nm) ? count(n, nm) : /(ed|en)$/.test(nm) && !nm.includes(' ') ? `${count(n, 'person')} ${nm}` : `${count(n, 'person')} at first contact`; };

  /* ---------------------------------------------------------------- My day */
  const dueFor = () => S.w.due.filter((d) => !S.who || d.p.owner === S.who);
  const todaysList = () => {
    const all = dueFor().filter((d) => d.kind !== 'wait' && !S.later.has(d.p.id)); const take = (k, n) => all.filter((d) => d.kind === k).slice(0, n);
    const picked = [...take('reply', 4), ...take('stuck', 2), ...take('step', 1)]; all.forEach((d) => { if (picked.length < 7 && !picked.includes(d)) picked.push(d); });
    return { rows: picked, rest: all.filter((d) => !picked.includes(d)) };
  };
  const whyLine = (d) => { const p = d.p; const at = stepName(p.at); return d.kind === 'stuck' ? `At ${at} for ${count(p.age, 'day')}. You allow ${count(S.w.steps[p.at].days, 'day')}.` : p.age === 0 ? `Reached ${at} today.` : `${at}, ${ago(p.age)}.`; };
  const lineRow = (d, first) => {
    const p = d.p; const li = h('li', 'cc-dy-row' + (first ? ' cc-dy-now' : ''));
    const quote = p.saidBy === 'them' ? h('q', 'cc-dy-said', p.said[0]) : null;
    li.append(h('div', 'cc-dy-who', h('span', 'cc-dy-name', nameBtn(p)), h('small', null, p.sub), h('small', null, S.cfg.sources[p.src].name)),
      h('div', 'cc-dy-what', h('p', 'cc-dy-top', h('b', null, d.what), h('span', 'cc-dy-when', p.saidBy === 'them' ? `wrote ${ago(p.quiet)}` : `last contact ${ago(p.quiet)}`)), quote, h('p', 'cc-dy-note', whyLine(d)), !S.who && S.cfg.team ? h('p', 'cc-dy-note', `For ${p.owner}`) : null),
      h('div', 'cc-dy-acts', btn('cc-go cc-do', d.kind === 'reply' ? 'Reply' : 'Write', () => { if (S.open.has(p.id)) S.open.delete(p.id); else S.open.add(p.id); drawTab('myday'); }, { 'aria-expanded': String(S.open.has(p.id)) }), btn('cc-go cc-soft', 'Done', () => settleLine(p, 'done')), btn('cc-go cc-soft', 'Not today', () => { S.later.add(p.id); stale(); })));
    if (S.open.has(p.id)) li.append(draftBox(p));
    return li;
  };
  const drawDay = () => {
    const w = S.w; const { p, ps, d, ds } = words(); const mine = (x) => !S.who || x.owner === S.who;
    const chips = S.cfg.team ? h('div', { class: 'cc-md-chips', role: 'group', 'aria-label': 'Whose day' }, w.team.map((t) => btn('cc-chip', t === w.me ? 'Mine' : t, () => { S.who = t; drawTab('myday'); }, { 'aria-pressed': String(S.who === t) })), btn('cc-chip', 'Everyone', () => { S.who = ''; drawTab('myday'); }, { 'aria-pressed': String(!S.who) })) : null;
    const met = [...new Set(w.steps.filter((x, i) => M.isHeld(w.steps, i)).map((x) => plural(M.nounOf(x))))]; const metWord = met.length === 1 ? met[0] : met.length ? 'calls and meetings' : 'steps forward';
    const verdict = h('p', 'cc-md-verdict', `Last week: ${cameIn(w.last.made)}, ${w.last.met} ${metWord}, ${w.last.won ? count(w.last.won, d) + ' won' : `no ${d} won`}. `, w.held ? [`Most ${ds} stop after ${w.held.step.name}. `, link('See where', 'line')] : null);
    const hero = card('fd-hero', h('div', 'cc-md-headrow', h('div', 'cc-md-titlebox', h('h2', null, 'My day'), h('span', 'cc-md-date', day(w.today, { weekday: 'long', month: 'short', day: 'numeric' }))), chips), verdict); hero.classList.add('cc-md-hero');
    if (S.cfg.daily) {
      const n = Math.min(S.cfg.daily, w.written + S.wrote); hero.append(h('div', 'fd-daily', h('b', null, `${n} of ${S.cfg.daily}`), h('span', null, `new ${ps} written to today`), h('span', { class: 'cc-done-bar', role: 'img', 'aria-label': `${n} of ${S.cfg.daily}` }, h('i', { style: `width:${(n / S.cfg.daily) * 100}%` })), btn('cc-go', 'Add 10', () => { S.wrote += 10; drawTab('myday'); })));
    }
    const today = w.meetings.filter((m) => m.day === 0 && mine(m.p)); const allToday = w.meetings.filter((m) => m.day === 0);
    const show = today.length ? today : allToday;
    const meet = card('fd-meet', h('h2', null, 'Meetings today'), h('p', 'cc-md-sub', today.length ? `${cap(count(today.length, 'meeting'))}${S.who === w.me ? ' for you' : S.who ? ` for ${S.who}` : ''} today.` : `None for ${S.who === w.me ? 'you' : S.who} today. The team has ${count(allToday.length, 'meeting')}.`),
      table(['Time', cap(p), 'Came from', 'What', S.cfg.team ? 'Owner' : null, 'Where', 'Notes'].filter(Boolean), show.map((m) => h('tr', null, h('td', null, clock(m.t)), h('td', null, nameBtn(m.p), h('small', null, m.p.sub)), h('td', null, camp(m.p.src)), h('td', null, m.what), S.cfg.team ? h('td', null, m.p.owner) : null, h('td', null, m.where), h('td', null, btn('cc-go', 'Prepare', () => openPerson(m.p.id)))))),
      h('p', 'cc-md-links', link('Meetings for the next days', 'meets'))); meet.classList.add('cc-md-card');

    const { rows, rest } = todaysList(); const doneRows = [...S.done.values()].filter((x) => mine(x.p)); const doneKeys = new Set(S.done.keys()); const left = rows.filter((x) => !doneKeys.has(x.key)); const total = left.length + doneRows.length;
    const list = card('fd-list', h('div', 'cc-dy', h('div', 'cc-dy-head', h('h2', null, total ? `${cap(spelled(total))} ${total === 1 ? 'thing' : 'things'} today` : 'Nothing is waiting'), h('span', { class: 'cc-done-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${total ? (doneRows.length / total) * 100 : 0}%` })), h('span', 'cc-dy-count', `${doneRows.length} of ${total} done`)),
      h('ul', 'cc-dy-list', left.map((x, i) => lineRow(x, i === 0)), doneRows.map((x) => h('li', 'cc-dy-row cc-dy-done', h('span', 'cc-dy-tick', '✓'), h('span', 'cc-dy-dname', x.p.name), h('span', 'cc-dy-dnote', x.how), btn('cc-go cc-soft', 'Undo', () => { S.done.delete(keyOf(x.p)); stale(); })))),
      !left.length && total ? h('div', 'cc-dy-foot', h('p', 'cc-dy-end', 'That is the day’s list. The rest can wait, and it is all below.')) : null));
    const folded = (id, title, sub, items) => { const on = S.more.has(id); const c = card(id, h('div', 'cc-md-foldhead', h('div', 'cc-md-foldtext', h('h2', null, `${title} (${items.length})`), h('p', 'cc-md-sub', sub)), btn('cc-go cc-md-toggle', on ? 'Hide' : 'Show', () => { if (on) S.more.delete(id); else S.more.add(id); drawTab('myday'); }, { 'aria-expanded': String(on) }))); c.classList.add('cc-md-card'); if (on) c.append(table([cap(p), 'At', 'What to do', 'Last contact'], items.slice(0, 15).map((x) => h('tr', null, h('td', null, nameBtn(x.p), h('small', null, x.p.sub)), h('td', null, stepPill(x.p)), h('td', 'cc-md-what', h('b', null, x.what)), h('td', null, ago(x.p.quiet)))))); return c; };
    const quiet = rest.filter((x) => x.p.quiet > 12); const next = rest.filter((x) => x.p.quiet <= 12);
    return h('div', 'cc-md-root', hero, meet, list, next.length ? folded('fd-next', 'Next in line', 'When today’s list is done, in this order.', next) : null, quiet.length ? folded('fd-quiet', 'Gone quiet', 'No contact for more than 12 days, and still open.', quiet) : null);
  };

  /* ---------------------------------------------------------------- Overview */
  const drawOverview = () => {
    const w = S.w; const { ps, d, ds } = words();
    const bl = (n, label, tone, tab, fn) => h('li', null, h('button', { type: 'button', class: `cc-bl-item cc-tone-${n ? tone : 'clear'} fd-bl`, onclick: () => { fn(); go(tab); } }, h('span', 'cc-bl-n', n || 'Clear'), h('span', 'cc-bl-label', label)));
    const wait = card('fd-wait', headed('What is waiting, by source', 'Red is a reply that has waited more than two days. Overdue is longer at a step than you allow. Select a line to see who it is.'), h('div', 'cc-blall', w.sources.map((x) => {
      const owed = x.open.filter((q) => q.saidBy === 'them'); const late = owed.filter((q) => q.quiet > 2); const none = x.open.filter((q) => q.next && q.next.kind === 'meet' && !q.meeting); const set = (f) => () => { S.src[x.k] = { at: f, q: '' }; };
      return h('div', 'cc-blgroup', h('div', 'cc-blgroup-head', h('h3', null, dot(x.k), x.s.name), btn('cc-go', 'Open', () => { set('all')(); go('src' + x.k); })), h('ul', 'cc-bl', bl(owed.length, 'Waiting for our answer', late.length ? 'bad' : 'pool', 'src' + x.k, set('reply')), bl(x.open.filter((q) => q.stuck).length, 'Overdue at their step', 'pool', 'src' + x.k, set('stuck')), none.length || w.steps.some((q) => q.kind === 'meet') ? bl(none.length, 'Next meeting not booked', 'pool', 'src' + x.k, set('step')) : null));
    })));
    const rings = h('div', 'cc-grid-3', w.sources.map((x) => card('fd-src-' + x.k, h('div', 'cc-card-head', h('h3', null, dot(x.k), x.s.name), h('p', null, `${count(x.people.length, 'person')} in twelve weeks.`)),
      h('div', 'cc-camp-body', h('div', 'cc-ringwrap', ring(x.won30, x.goal30, x.k), h('div', 'cc-ring-cap', `${cap(ds)} won in 30 days`)), h('dl', 'cc-campstats', h('div', null, h('dt', null, 'Open now'), h('dd', null, x.open.length)), h('div', null, h('dt', null, w.meets ? 'Met in 30 days' : 'Moved on in 30 days'), h('dd', null, x.met30)), h('div', null, h('dt', null, 'Won so far'), h('dd', null, x.won.length)))),
      h('div', 'cc-spark', h('div', 'cc-spark-top', h('span', null, `New ${ps} by week`), h('span', null, 'This week ', h('b', null, x.made[x.made.length - 1]))), spark(x.made, x.k, `New ${ps} by week from ${x.s.name}`)),
      h('div', 'cc-camp-foot', btn('cc-go', `Open ${x.s.name}`, () => go('src' + x.k))))));
    const best = w.sources.slice().filter((x) => x.people.length > 9).sort((a, b) => b.won.length / b.people.length - a.won.length / a.people.length)[0];
    const flow = card('fd-river', headed('How each one flows', 'The band is as wide as the number of people who got that far. The percentage is how many came on from the step before.'), river(w.sources), best ? h('p', 'cc-insight', h('b', null, best.s.name), ` turns the most people into ${ds}: ${best.won.length} of ${best.people.length}.`) : null);
    const goalNow = w.wins.slice(-5, -1).reduce((a, b) => a + b, 0);
    const met = card('fd-met', headed(w.meets ? 'Calls and meetings held, by week' : 'Steps forward, by week', 'The last bar is this week so far.'), bars(w.met, w.meets ? 'Calls and meetings held by week' : 'Steps forward by week', w.meets ? 'meeting' : 'step'), h('p', 'cc-insight', `In the last four full weeks these led to ${count(goalNow, d)}.`));
    return [wait, rings, flow, met];
  };

  /* ---------------------------------------------------------------- one source */
  const drawSource = (k) => {
    const w = S.w; const x = w.sources[k]; if (!x) return []; const { p, ps, d, ds } = words(); const f = S.src[k] || (S.src[k] = { at: 'all', q: '' });
    const mine = w.due.filter((q) => q.p.src === k && q.kind !== 'wait'); const by = { all: mine, reply: mine.filter((q) => q.kind === 'reply'), stuck: mine.filter((q) => q.p.stuck), step: mine.filter((q) => q.p.next.kind === 'meet' && !q.p.meeting) };
    const sel = h('select', { id: `fd-f${k}`, 'aria-label': 'Which ones' }, [['all', `Everything to do (${mine.length})`], ['reply', `Waiting for our answer (${by.reply.length})`], ['stuck', `Overdue at their step (${by.stuck.length})`], ['step', `Next meeting not booked (${by.step.length})`], ...w.steps.map((q, i) => [String(i), `At ${q.name} (${mine.filter((m) => m.p.at === i).length})`]).filter((q, i) => i !== w.goal && i < w.steps.length)].map(([v, t]) => h('option', { value: v, selected: f.at === v }, t)));
    const inp = h('input', { type: 'search', id: `fd-q${k}`, class: 'cc-search', placeholder: S.cfg.to === 'people' ? 'Name or place' : 'Name or company', 'aria-label': 'Find in this list' }); inp.value = f.q;
    const box = h('div', 'fd-listbox');
    const fill = () => {
      let rows = by[f.at] || mine.filter((m) => m.p.at === Number(f.at)); const q = f.q.trim().toLowerCase(); if (q) rows = rows.filter((m) => (m.p.name + ' ' + m.p.sub).toLowerCase().includes(q));
      const all = S.more.has('src' + k); const cut = all ? rows : rows.slice(0, 12);
      box.replaceChildren(rows.length ? table(['#', cap(p), 'At', 'What to do', 'Last contact', ''], cut.map((m, i) => h('tr', null, h('td', null, i + 1), h('td', null, nameBtn(m.p), h('small', null, m.p.sub)), h('td', null, stepPill(m.p), h('small', null, m.p.age ? count(m.p.age, 'day') : 'since today')), h('td', 'cc-md-what', h('b', null, m.what), m.p.saidBy === 'them' ? h('small', null, `They wrote: “${m.p.said[0]}”`) : h('small', null, whyLine(m))), h('td', null, m.p.saidBy === 'them' ? 'Them, ' : 'Us, ', ago(m.p.quiet), h('small', null, `by ${m.p.way}`)), h('td', null, btn('cc-go cc-do' + (i ? '' : ' cc-do-first'), m.kind === 'reply' ? 'Reply' : 'Write', () => openPerson(m.p.id, true)))))) : empty('Nobody here with that choice.'), rows.length > cut.length ? btn('cc-go', `Show all ${rows.length}`, () => { S.more.add('src' + k); fill(); }) : '');
    };
    sel.addEventListener('change', () => { f.at = sel.value; fill(); }); inp.addEventListener('input', () => { f.q = inp.value; fill(); }); fill();
    const lead = card('fd-order' + k, headed('Who to contact, in order'), h('p', 'cc-md-verdict', h('b', null, by.reply.length), ` waiting for our answer, `, h('b', null, by.stuck.length), ' overdue at their step, ', h('b', null, by.step.length), ' with no meeting booked yet.'), h('div', 'cc-tools', sel, inp), box);
    const fl = x.flow; const fun = card('fd-fun' + k, headed(`From first contact to ${low(w.steps[w.goal].name)}`, `Everyone who came from ${x.s.name} in twelve weeks.`), h('div', 'cc-funnelviz', fl.slice(0, w.goal + 1).map((q, i) => row(q.step.name, q.got, fl[0].got, hue(k), i ? (fl[i - 1].got ? Math.round((q.got / fl[i - 1].got) * 100) + '%' : '') : ''))));
    const recent = x.people.filter((q) => !q.lost && q.quiet < 5 && q.saidBy === 'us').sort((a, b) => a.quiet - b.quiet); const days = [0, 1, 2, 3, 4].map((n) => [n, recent.filter((q) => q.quiet === n)]).filter(([, l]) => l.length);
    const spoke = card('fd-spoke' + k, headed('Who we spoke with', 'The last five days.'), h('dl', 'fd-days', days.map(([n, l]) => [h('dt', null, cap(ago(n)), h('small', null, count(l.length, 'person'))), h('dd', null, l.slice(0, 12).map((q) => btn('cc-chip', q.name, () => openPerson(q.id))), l.length > 12 ? h('span', 'cc-md-dim', `and ${l.length - 12} more`) : null)])));
    const won = x.won.slice().sort((a, b) => a.goalIn - b.goalIn).slice(0, 6);
    const wins = card('fd-wins' + k, headed(`${cap(ds)} won lately`, `${x.won.length} of ${count(x.people.length, p)} from ${x.s.name}.`), won.length ? table([cap(p), 'Won', 'From first contact'], won.map((q) => h('tr', null, h('td', null, nameBtn(q), h('small', null, q.sub)), h('td', null, day(w.dayOf(q.goalIn))), h('td', null, count(q.born - q.goalIn, 'day'))))) : empty(`No ${d} won from here yet.`));
    return [lead, h('div', 'cc-grid', fun, wins), spoke];
  };

  /* ---------------------------------------------------------------- Sales process */
  const ADVICE = {
    talk: (n) => [`Settle the ${n} before you go on to the next one`, 'What is skipped here comes back later as a reason to say no.'],
    doc: (n) => [`Agree the day you will talk about it before the ${n} goes out`, 'Whoever has a day in the calendar answers. Whoever only has a document puts it off.'],
    meet: (n) => [`Confirm the ${n} the day before`, 'A short note with the time and what you will cover keeps people from dropping out.'],
    touch: () => ['Write a second time after four days, with something new in it', 'Most answers come to the second or third message, not to the first.'],
    lead: () => ['Answer every new one the same day', 'Whoever hears from you first is usually the one you end up talking to.'],
    trial: (n) => [`Call on the third day of the ${n}`, 'That is when people get stuck or stop trying.'],
    chase: () => ['Ask what would have to be true for a yes', 'It brings the real reason out, and you can still do something about it.'],
    agree: () => ['Name the one open point, and settle only that', 'People stop when it feels as if everything is open again.'],
    other: (n) => [`Say what comes after the ${n} before you start it`, 'People go along with a step when they know where it leads.'],
  };
  const drawLine = () => {
    const w = S.w; const { p, ps, ds } = words(); const H = w.held; const rates = w.line.slice(0, w.goal).filter((l) => l.rate != null && l !== H).map((l) => Math.round(l.rate * 100));
    const top = card('fd-line', h('div', 'fd-linehead', h('h2', 'fd-serif', H ? `Most ${ds} stop after “${H.step.name}”` : 'Your steps'), H ? h('p', null, `Of every 100 people who get there, ${Math.round(H.rate * 100)} go on to ${w.steps[H.i + 1].name}. ${rates.length ? `At the other steps it is ${rates.length > 1 && Math.min(...rates) !== Math.max(...rates) ? `${Math.min(...rates)} to ${Math.max(...rates)}` : rates[0]}.` : ''}`) : null), pipe(w.line, H, w.goal), h('p', 'cc-md-sub', `The number at a step is how many ${ps} are there now. Overdue means longer there than you allow. The narrower the way to the next step, the fewer move on.`), h('div', 'fd-acts', btn('cc-go cc-do', 'Change the steps', () => window.FD_PANEL && window.FD_PANEL.open('process'))));
    const out = [top];
    if (H) {
      const waiting = w.people.filter((q) => q.open && q.at === H.i).sort((a, b) => b.age - a.age).slice(0, 5); const gone = w.people.filter((q) => q.lost && q.lost.at === H.i).sort((a, b) => a.lost.day - b.lost.day).slice(0, 3); const [t, why] = (H.step.talk ? ADVICE.talk : ADVICE[H.step.kind] || ADVICE.other)(M.noun(H.step.name)); const nxt = w.steps[H.i + 1];
      const names = (l) => l.flatMap((q, i) => [i ? (i === l.length - 1 ? ' and ' : ', ') : '', nameBtn(q)]);
      out.push(card('fd-do', headed('What to do about it this week'), h('ol', 'cc-ic-steps', waiting.length ? h('li', 'cc-ic-step', h('span', 'cc-ic-step-t', `${nxt.act || 'Move it on'}: start with the ${waiting.length > 1 ? `${spelled(waiting.length)} who have` : 'one who has'} waited longest`), h('span', 'cc-ic-step-d', names(waiting), '.')) : null, h('li', 'cc-ic-step', h('span', 'cc-ic-step-t', t), h('span', 'cc-ic-step-d', why)), gone.length ? h('li', 'cc-ic-step', h('span', 'cc-ic-step-t', `Ask the last ${spelled(gone.length)} who stopped here what decided it`), h('span', 'cc-ic-step-d', names(gone), '.')) : null)));
    }
    out.push(card('fd-steps', headed('Step by step', 'Twelve weeks of made-up data.'), table(['Step', 'Here now', 'Overdue', 'Move on', 'Usually takes', 'You allow'], w.line.map((l, i) => h('tr', H && H.i === i ? 'cc-row-warn' : null, h('td', null, l.step.name), h('td', null, i >= w.goal ? '—' : l.here), h('td', null, i >= w.goal ? '—' : l.stuck), h('td', null, i >= w.goal || l.rate == null ? '—' : Math.round(l.rate * 100) + '%'), h('td', null, i >= w.goal || l.days == null ? '—' : count(l.days, 'day')), h('td', null, l.step.days && i < w.goal ? count(l.step.days, 'day') : '—'))))));
    out.push(h('div', 'cc-demo-lockcard fd-lock', h('h2', null, 'In your own build'), h('p', null, `Your recorded calls are checked against this process, and the step that holds you back comes with advice and its sources, on your own ${ps}.`), bookBtn()));
    return out;
  };

  /* ---------------------------------------------------------------- everyone */
  const drawWho = () => {
    const w = S.w; const { p, ps } = words(); const groups = [['open', 'All open', w.open], ...w.steps.map((q, i) => [String(i), q.name, w.open.filter((z) => z.at === i)]).filter((g) => g[2].length), ['won', 'Won', w.people.filter((q) => q.won)], ['lost', 'Lost', w.people.filter((q) => q.lost)]];
    if (!groups.some((g) => g[0] === S.whoAt)) S.whoAt = 'open';
    const box = h('div', 'fd-listbox'); const chips = h('div', { class: 'cc-md-chips', role: 'group', 'aria-label': 'At which step' });
    const inp = h('input', { type: 'search', id: 'fd-whoq', class: 'cc-search', placeholder: S.cfg.to === 'people' ? 'Name or place' : 'Name or company', 'aria-label': `Find a ${p}` }); inp.value = S.whoQ;
    const fill = () => {
      chips.replaceChildren(...groups.map(([k, t, l]) => btn('cc-chip', `${t} ${l.length}`, () => { S.whoAt = k; S.more.delete('who'); fill(); }, { 'aria-pressed': String(S.whoAt === k) })));
      const q = S.whoQ.trim().toLowerCase(); let l = groups.find((g) => g[0] === S.whoAt)[2]; if (q) l = l.filter((z) => (z.name + ' ' + z.sub).toLowerCase().includes(q)); const cutAt = S.more.has('who') ? l.length : 25;
      box.replaceChildren(l.length ? table([cap(p), 'Came from', 'At', S.cfg.team ? 'Owner' : null, 'Last contact', 'First contact'].filter(Boolean), l.slice(0, cutAt).map((z) => h('tr', null, h('td', null, nameBtn(z), h('small', null, z.sub)), h('td', null, camp(z.src)), h('td', null, stepPill(z), h('small', null, z.lost ? z.lost.why : z.age ? count(z.age, 'day') : 'since today')), S.cfg.team ? h('td', null, z.owner) : null, h('td', null, cap(ago(z.quiet))), h('td', null, day(w.dayOf(z.born)))))) : empty('Nobody by that name here.'), l.length > cutAt ? btn('cc-go', `Show all ${l.length}`, () => { S.more.add('who'); fill(); }) : '');
    };
    inp.addEventListener('input', () => { S.whoQ = inp.value; fill(); }); fill();
    return [card('fd-who', headed(cap(ps), `${w.people.length} people in twelve weeks, ${w.open.length} still open.`), h('div', 'cc-tools', inp), chips, box)];
  };

  /* ---------------------------------------------------------------- meetings */
  const drawMeets = () => {
    const w = S.w; const { p } = words(); const days = [...new Set(w.meetings.map((m) => m.day))];
    return [card('fd-coming', headed('Today and the next days', `${count(w.meetings.length, 'meeting')} booked.`), days.map((k) => { const l = w.meetings.filter((m) => m.day === k); return h('section', 'fd-mday', h('h3', null, k === 0 ? 'Today' : day(l[0].t, { weekday: 'long', month: 'short', day: 'numeric' })), table(['Time', cap(p), 'What', 'Before it', S.cfg.team ? 'Owner' : null, 'Where'].filter(Boolean), l.map((m) => h('tr', null, h('td', null, clock(m.t)), h('td', null, nameBtn(m.p), h('small', null, m.p.sub)), h('td', null, m.what), h('td', null, stepName(m.p.at)), S.cfg.team ? h('td', null, m.p.owner) : null, h('td', null, m.where))))); })),
      card('fd-held', headed(w.meets ? 'Held, by week' : 'Steps forward, by week', 'The last bar is this week so far.'), bars(w.met, w.meets ? 'Meetings held by week' : 'Steps forward by week', w.meets ? 'meeting' : 'step'))];
  };

  /* ---------------------------------------------------------------- deals */
  const moveOn = (id) => { const p = S.w.people.find((q) => q.id === id); if (!p || !p.next) return; S.over.moves[id] = p.at + 1; S.done.delete(keyOf(p)); rebuild(); const q = S.w.people.find((z) => z.id === id); toast(`${p.first} is now at ${stepName(q.at)}. Every tab has the new count.`); };
  const drawDeals = () => {
    const w = S.w; const { p, d, ds } = words(); const won = w.people.filter((q) => q.won); const lost = w.people.filter((q) => q.lost); const won30 = won.filter((q) => q.goalIn < 30); const took = won.map((q) => q.born - q.goalIn).sort((a, b) => a - b); const stuck = w.open.filter((q) => q.stuck);
    const kpi = (v, l, sub) => h('div', 'cc-dkpi', h('span', 'cc-dkpi-v', v), h('span', 'cc-dkpi-l', l), h('span', 'cc-dkpi-s', sub));
    const glance = card('fd-kpi', headed(`${cap(ds)} at a glance`), h('div', 'cc-dkpis', kpi(w.open.length, `Open ${ds}`, w.line.slice(0, w.goal).filter((l) => l.here).map((l) => `${l.step.name} ${l.here}`).join(' · ')), kpi(won30.length, 'Won in 30 days', `Goal ${w.sources.reduce((a, x) => a + x.goal30, 0)}`), kpi(Math.round((won.length / Math.max(1, won.length + lost.length)) * 100) + '%', 'Win rate', `${won.length} won, ${lost.length} lost`), kpi(took.length ? count(took[Math.floor(took.length / 2)], 'day') : '—', 'From first contact to won', 'Half take longer'), kpi(stuck.length, 'Overdue at their step', `${Math.round((stuck.length / Math.max(1, w.open.length)) * 100)}% of open ${ds}`)));
    const col = (l) => { const here = l.i >= w.goal ? w.people.filter((q) => q.won && q.at === l.i && q.age < 30) : w.open.filter((q) => q.at === l.i); const list = here.sort((a, b) => (l.i >= w.goal ? a.age - b.age : b.age - a.age)); const nx = w.steps[l.i + 1];
      return h('div', 'cc-bcol', h('div', 'cc-bcol-head', h('div', 'cc-bcol-top', h('h4', null, h('span', 'cc-bcol-step', l.i + 1), l.step.name), h('span', 'cc-bcol-n', here.length)), h('p', 'cc-bcol-sub', l.i >= w.goal ? 'last 30 days' : l.stuck ? `${l.stuck} overdue` : 'none overdue')), h('ul', 'cc-bcards', list.slice(0, 20).map((q) => h('li', 'cc-bcard', btn('cc-bcard-name fd-plainbtn', q.name, () => openPerson(q.id)), h('span', 'cc-bcard-acc', q.sub), h('div', 'cc-bcard-meta', h('span', 'cc-bcard-kind', dot(q.src), S.cfg.sources[q.src].name), h('span', q.stuck ? 'cc-bcard-stale' : null, q.age ? count(q.age, 'day') : 'today')), S.cfg.check.length && l.i < w.goal ? h('span', 'cc-bcard-acc', M.asOf(S.cfg).tag(q.know.filter(Boolean).length, q.know.length)) : null, nx && l.i < w.goal ? btn('cc-go fd-move', `Move to ${nx.name}`, () => moveOn(q.id)) : null)), !list.length ? h('li', 'cc-bempty', 'Nobody here') : null)); };
    const board = card('fd-board', headed(`${cap(ds)} board`, 'Your steps, left to right. The longest waiting stand on top.'), h('div', { class: 'cc-board', tabindex: 0, role: 'group', 'aria-label': `${cap(ds)} by step` }, w.line.map(col)));
    const out = [glance]; if (S.cfg.check.length) out.push(checks()); out.push(board);
    const why = {}; lost.forEach((q) => { why[q.lost.why] = (why[q.lost.why] || 0) + 1; }); const wl = Object.entries(why).sort((a, b) => b[1] - a[1]);
    out.push(card('fd-lost', headed(`Why ${ds} were lost`, `${lost.length} in twelve weeks.`), h('div', 'cc-funnelviz', wl.map(([t, n]) => row(t, n, wl[0][1], 'var(--color-fg-muted)')))));
    return out;
  };
  /* the points a method wants known about every deal */
  function checks() {
    const w = S.w; const C = S.cfg.check; const as = M.asOf(S.cfg); const { d, ds, p } = words(); const late = w.open.filter((q) => q.at > 0 && q.at < w.goal); const known = C.map((c, i) => [c, i, late.filter((q) => q.know[i]).length]); const worst = known.slice().sort((a, b) => a[2] - b[2])[0]; const gaps = (q) => q.know.filter((k) => !k).length; const top = late.slice().sort((a, b) => (gaps(a) ? 0 : 1) - (gaps(b) ? 0 : 1) || b.at - a.at || gaps(a) - gaps(b)).slice(0, 8); /* nearest to a yes, with something still open */
    return card('fd-check', headed(as.title(d), as.weak(cap(worst[0]), worst[2], count(late.length, 'open ' + d))), h('div', 'fd-known', known.map(([c, i, n]) => h('div', 'cc-frow' + (c === worst[0] ? ' is-worst' : ''), h('span', 'cc-flabel', c), h('div', 'cc-fbar', h('i', { style: `width:${Math.max(1, (n / Math.max(1, late.length)) * 100)}%;background:${c === worst[0] ? 'var(--color-warn)' : 'var(--color-fg-muted)'}` })), h('span', 'cc-fval', n)))),
      h('div', 'cc-scroll', h('table', 'cc-tbl fd-checktbl', h('thead', null, h('tr', null, h('th', { scope: 'col' }, cap(p)), C.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', null, top.map((q) => h('tr', null, h('td', null, nameBtn(q), h('small', null, stepName(q.at))), q.know.map((k, i) => h('td', { class: k ? 'fd-yes' : 'fd-no', title: `${C[i]}: ${k ? as.yes : as.no}` }, k ? as.yes : as.no))))))));
  }

  /* ---------------------------------------------------------------- pipeline */
  const drawPipe = () => {
    const w = S.w; const { p, d, ds } = words(); const cols = w.line.map((l) => ({ l, by: w.sources.map((x) => (l.i >= w.goal ? x.people.filter((q) => q.at === l.i && !q.lost).length : x.open.filter((q) => q.at === l.i).length)) })); const top = Math.max(1, ...cols.map((c) => c.by.reduce((a, b) => a + b, 0)));
    const stack = card('fd-bystep', headed(`${cap(ds)} by step and source`), h('div', 'cc-legend', w.sources.map((x) => h('span', null, h('i', { class: 'cc-sw', style: `background:${hue(x.k)}` }), x.s.name))), h('div', 'cc-vbars', cols.map((c) => { const sum = c.by.reduce((a, b) => a + b, 0); return h('div', 'cc-vcol fd-vcol', h('div', 'cc-vstack', c.by.map((n, k) => (n ? h('i', { class: 'cc-seg', style: `height:${(n / top) * 156}px;background:${hue(k)}`, title: `${S.cfg.sources[k].name}: ${n}` }) : null)), h('span', 'cc-vcol-n', sum)), h('span', 'cc-vcol-l', c.l.step.name)); })), h('p', 'cc-insight', `${count(w.open.length, 'open ' + d)}, and ${w.people.filter((q) => q.won).length} won in twelve weeks.`));
    const made = card('fd-made', headed(`New ${words().ps} by week`, 'The last bar is this week so far.'), bars(w.made, 'New by week', p));
    const sort = S.sort || (S.sort = { k: 'at', dir: -1 }); const val = { name: (q) => q.name, src: (q) => S.cfg.sources[q.src].name, at: (q) => q.at * 1000 - q.age, owner: (q) => q.owner, age: (q) => q.age };
    const box = h('div', 'fd-listbox'); const fill = () => { const l = w.open.slice().sort((a, b) => { const x = val[sort.k](a); const y = val[sort.k](b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; }); const cut = S.more.has('pipe') ? l.length : 20; const th = (k, t) => h('th', { scope: 'col', 'aria-sort': sort.k === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none' }, btn('cc-sort', t, () => { if (sort.k === k) sort.dir *= -1; else { sort.k = k; sort.dir = 1; } fill(); }));
      box.replaceChildren(h('div', 'cc-md-wrap', h('table', 'cc-tbl cc-md-tbl', h('thead', null, h('tr', null, th('name', cap(p)), th('src', 'Came from'), th('at', 'Step'), S.cfg.team ? th('owner', 'Owner') : null, th('age', 'Days there'), h('th', { scope: 'col' }, 'Next'))), h('tbody', null, l.slice(0, cut).map((q) => h('tr', null, h('td', null, nameBtn(q), h('small', null, q.sub)), h('td', null, S.cfg.sources[q.src].name), h('td', null, stepName(q.at)), S.cfg.team ? h('td', null, q.owner) : null, h('td', null, q.age), h('td', null, q.next ? q.next.act : '')))))), l.length > cut ? btn('cc-go', `Show all ${l.length}`, () => { S.more.add('pipe'); fill(); }) : ''); };
    fill();
    return [h('div', 'cc-grid', stack, made), card('fd-all', headed(`All open ${ds}`, 'Select a column to sort.'), box)];
  };

  /* ---------------------------------------------------------------- data quality */
  const drawQa = () => {
    const w = S.w; const { p, ps, ds } = words(); const noPhone = w.open.filter((q) => !q.phone); const noNext = w.open.filter((q) => q.next && q.next.kind === 'meet' && !q.meeting && q.age > 5); const old = w.open.filter((q) => q.quiet > 21); const late = w.open.filter((q) => q.stuck && q.age > w.steps[q.at].days * 3);
    const items = [[noPhone, 'No phone number', `Nobody can call them. Ask for it in the next message.`], [noNext, 'No next meeting after five days', 'Book it, or take them off the list.'], [late, 'Overdue three times over', `Ask once more, then close the ${words().d}.`], [old, 'No contact for three weeks', 'Still open on paper only.']]; const bad = new Set(items.flatMap(([l]) => l.map((q) => q.id))); const score = Math.round((1 - bad.size / Math.max(1, w.open.length)) * 100);
    return [card('fd-score', h('div', 'fd-linehead', h('h2', 'fd-serif', `${score} of every 100 open ${ds} are complete and up to date`), h('p', null, `${bad.size} of ${w.open.length} need something. Fix the top line first.`))), card('fd-qa', headed('What to fix'), h('ul', 'cc-dq', items.map(([l, t, why]) => h('li', 'cc-dq-item' + (l.length ? '' : ' cc-dq-clear'), h('span', 'cc-dq-n', l.length || 'Clear'), h('span', 'cc-dq-l', t), h('span', 'cc-dq-h', why, l.length ? [' ', l.slice(0, 4).flatMap((q, i) => [i ? ', ' : '', nameBtn(q)]), l.length > 4 ? ` and ${l.length - 4} more.` : '.'] : null)))))];
  };

  /* ---------------------------------------------------------------- tabs that need the visitor's own data */
  const LOCKED = {
    calls: ['Call scores', () => `Your recorded calls, each checked against ${S.cfg.method ? 'the method you follow' : 'your own steps'}: who talked, what was asked, and whether a next step was agreed.`],
    acct: ['Accounting', () => `What to invoice each month from won ${words().ds} and logged hours, and a month-end list your accountant ticks off.`],
    legal: ['Legal review', () => 'A contract somebody sends you, read clause by clause, with what to ask for before you sign.'],
    cos: ['AI assistant', () => `Every email, call and note with a ${words().p} in one place, and what was promised in each.`],
  };
  const drawLocked = (id) => [h('div', 'cc-demo-lockcard fd-lock', h('p', 'cc-demo-eyebrow', 'This one needs your own data'), h('h2', null, LOCKED[id][0]), h('p', null, LOCKED[id][1]()), h('p', null, 'We can show it to you in 20 minutes, and set it up on the tools you already use.'), bookBtn())];

  /* ---------------------------------------------------------------- one person */
  const dlg = h('dialog', { class: 'cc-fd-dlg', 'aria-labelledby': 'fd-pname' }); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  let shown = null;
  function openPerson(id, toDraft) {
    shown = id; const w = S.w; const p = w.people.find((q) => q.id === id); if (!p) return; const { d } = words(); const nx = p.next;
    const panel = h('div', 'cc-fd-panel');
    panel.append(h('header', 'cc-fd-head', h('div', 'cc-fd-title', h('h2', { id: 'fd-pname' }, p.name), h('span', { class: 'cc-md-camp', style: `--cc-md-hue:${hue(p.src)}` }, S.cfg.sources[p.src].name), btn('cc-fd-go cc-fd-close', 'Close', () => dlg.close())), h('p', 'cc-fd-sub', [p.sub, S.cfg.team ? `with ${p.owner}` : null, `first contact ${day(w.dayOf(p.born))}`].filter(Boolean).join(', '))));
    panel.append(h('ol', { class: 'fd-track', 'aria-label': 'Where they are' }, w.steps.map((st, i) => h('li', { class: i < p.at ? 'is-past' : i === p.at ? (p.lost ? 'is-lost' : 'is-here') : null, 'aria-current': i === p.at ? 'step' : null }, h('b', null, st.name), h('small', null, i <= p.at ? day(w.dayOf(p.reached[i])) : '')))));
    if (p.lost) panel.append(h('section', 'cc-fd-next cc-fd-bad', h('span', 'cc-fd-lab', `Lost ${ago(p.lost.day)}`), h('p', 'cc-fd-steptext', p.lost.why), btn('cc-fd-go', 'Open it again', () => { delete S.over.closed[id]; S.over.moves[id] = p.at; rebuild(); openPerson(id); })));
    else if (nx) {
      panel.append(h('section', 'cc-fd-next' + (p.stuck ? ' cc-fd-now' : ''), h('span', 'cc-fd-lab', 'Next step'), h('p', 'cc-fd-steptext', nx.act || `Move to ${nx.name}`), h('p', 'cc-fd-dim', p.stuck ? `At ${stepName(p.at)} for ${count(p.age, 'day')}. You allow ${count(w.steps[p.at].days, 'day')}.` : p.meeting ? `${p.meeting.what} booked for ${p.meeting.day === 0 ? 'today' : day(p.meeting.t, { weekday: 'long', month: 'short', day: 'numeric' })} at ${clock(p.meeting.t)}.` : `${stepName(p.at)}, ${ago(p.age)}.`),
        h('div', 'fd-acts', btn('cc-fd-copy', `Move to ${nx.name}`, () => { moveOn(id); openPerson(id); }), btn('cc-fd-go', `Close this ${d}`, () => { S.over.closed[id] = true; delete S.over.moves[id]; rebuild(); openPerson(id); toast('Closed. You can open it again here.'); }))));
      const ta = h('textarea', { class: 'cc-fd-text-area', rows: 8, id: 'fd-pdraft', 'aria-label': 'Suggested message' }); ta.value = W.draft(S.cfg, w, p); const cp = btn('cc-fd-copy', 'Copy', () => copy(ta.value, cp));
      panel.append(h('section', 'cc-fd-sec', h('h3', null, 'Suggested message'), h('p', 'cc-fd-dim', p.saidBy === 'them' ? 'An answer to what they wrote last. Change anything before you send it.' : 'Change anything before you send it.'), ta, h('div', 'cc-fd-draftacts', cp, btn('cc-fd-go', 'I sent it', () => { settleLine(p, 'written to'); dlg.close(); }))));
    } else panel.append(h('section', 'cc-fd-next', h('span', 'cc-fd-lab', 'Won'), h('p', 'cc-fd-steptext', `${cap(ago(p.goalIn))}, ${count(p.born - p.goalIn, 'day')} after the first contact.`)));
    if (S.cfg.check.length && !p.won) panel.append(h('section', 'cc-fd-sec', h('h3', null, `${M.asOf(S.cfg).one} (${p.know.filter(Boolean).length} of ${p.know.length})`), h('ul', 'fd-knows', S.cfg.check.map((c, i) => h('li', p.know[i] ? 'fd-yes' : 'fd-no', h('b', null, c), h('span', null, p.know[i] ? M.asOf(S.cfg).yes : M.asOf(S.cfg).todo))))));
    const log = []; if (p.saidBy === 'them') log.push([p.first, p.quiet, p.said[0], false]); else { log.push([p.owner, p.quiet, nx && nx.kind === 'chase' ? 'Asked how it looks to them.' : { phone: 'Called, no answer yet.', text: 'Sent a text message.', email: 'Sent an email.' }[p.way], true]); if (p.quiet + 1 < p.age) log.push([p.first, p.quiet + 1, p.said[0], false]); }
    for (let i = p.at; i >= 0; i -= 1) log.push([i === 0 ? p.first : p.owner, p.reached[i], i === 0 ? `Came in from ${S.cfg.sources[p.src].name}.` : w.steps[i].name, i !== 0]);
    log.sort((a, b) => a[1] - b[1]);
    panel.append(h('section', 'cc-fd-sec', h('h3', null, 'What happened'), h('ul', 'cc-fd-msgs', log.map(([who, d2, t, ours]) => h('li', 'cc-fd-msg' + (ours ? ' cc-fd-msg-ours' : ''), h('span', 'cc-fd-msg-who', who === w.me ? 'You' : who), h('span', 'cc-fd-msg-when', day(w.dayOf(d2))), h('span', 'cc-fd-msg-text', t))))));
    panel.append(h('footer', 'cc-fd-foot', `${p.name} is made up, like everybody here.`));
    dlg.replaceChildren(panel); if (!dlg.isConnected) document.body.append(dlg); if (!dlg.open) dlg.showModal(); if (toDraft) { const ta = panel.querySelector('#fd-pdraft'); if (ta) ta.scrollIntoView({ block: 'center' }); } else panel.scrollTop = 0;
  }
  dlg.addEventListener('close', () => { shown = null; });

  /* ---------------------------------------------------------------- Ask AI: answers worked out from the page */
  const askDlg = h('dialog', { class: 'cc-ask-dlg', 'aria-label': 'Ask AI' }); askDlg.addEventListener('click', (e) => { if (e.target === askDlg) askDlg.close(); });
  const QA = () => {
    const w = S.w; const { p, ps, d, ds } = words(); const at = (q) => `${q.name} (${q.sub})`;
    return [
      ['Who should I message first?', () => { const l = w.due.filter((q) => q.kind === 'reply' && q.p.owner === w.me).slice(0, 3); const m = l.length ? l : w.due.slice(0, 3); return ['Start with the people who are waiting for an answer:', m.map((q) => `${at(q.p)}: ${low(q.what)}. They wrote ${ago(q.p.quiet)}.`)]; }],
      [`Where do we lose the most ${ps}?`, () => (w.held ? [`After ${w.held.step.name}. Of every 100 who get there, ${Math.round(w.held.rate * 100)} go on.`, [`${count(w.held.here, p)} ${w.held.here === 1 ? 'is' : 'are'} there now, ${w.held.stuck} of them overdue.`, `The next step is to ${low(w.steps[w.held.i + 1].act || 'move them on')}.`]] : ['There is too little data to say yet.', []])],
      ['What is on today?', () => { const l = w.meetings.filter((m) => !m.day); return [`${cap(count(l.length, 'meeting'))} today:`, l.map((m) => `${clock(m.t)}, ${at(m.p)}: ${low(m.what)}, ${low(m.where)}.`)]; }],
      [`Which source brings the most ${ds}?`, () => { const l = w.sources.slice().sort((a, b) => b.won.length - a.won.length); return [`${l[0].s.name}, with ${count(l[0].won.length, d)} in twelve weeks.`, l.map((x) => `${x.s.name}: ${x.won.length} of ${count(x.people.length, p)}.`)]; }],
    ];
  };
  const openAsk = () => {
    const log = h('div', { class: 'cc-ask-log', 'aria-live': 'polite' }); const ask = (q, fn) => { log.append(h('p', 'cc-ask-q', q)); const [t, l] = fn(); log.append(h('div', 'cc-ask-a', h('p', null, t), l.length ? h('ul', null, l.map((x) => h('li', null, x))) : null)); log.scrollTop = log.scrollHeight; };
    askDlg.replaceChildren(h('div', 'cc-ask-panel', h('div', 'cc-ask-head', h('h2', null, 'Ask AI'), btn('cc-go', 'Close', () => askDlg.close())), h('p', 'cc-ask-scope', 'These four are answered from this page. In your own build you can ask anything about your data.'), log, h('div', 'cc-ask-starters', QA().map(([q, fn]) => btn('cc-chip cc-ask-starter', q, () => ask(q, fn))))));
    if (!askDlg.isConnected) document.body.append(askDlg); askDlg.showModal();
  };

  /* ---------------------------------------------------------------- the search */
  const buildFind = () => {
    const host = $('cc-find'); const inp = h('input', { type: 'search', class: 'cc-fd-input', id: 'fd-find', autocomplete: 'off', placeholder: 'Find a person or company', 'aria-label': 'Find a person or company', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'fd-hits' }); const hits = h('ul', { class: 'cc-fd-hits', id: 'fd-hits', role: 'listbox' }); const note = h('p', 'cc-fd-note'); const pop = h('div', { class: 'cc-fd-pop', hidden: true }, hits, note);
    const icon = s('svg', { viewBox: '0 0 20 20', class: 'cc-fd-icon', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, s('circle', { cx: 8.5, cy: 8.5, r: 5.5 }), s('path', { d: 'M13 13l4 4' }));
    let found = []; let on = 0;
    const paint = () => { [...hits.children].forEach((li, i) => { li.classList.toggle('cc-fd-on', i === on); li.setAttribute('aria-selected', String(i === on)); }); };
    const look = () => { const q = inp.value.trim().toLowerCase(); if (!q) { pop.hidden = true; inp.setAttribute('aria-expanded', 'false'); return; } const all = S.w.people.filter((p) => p.name.toLowerCase().split(' ').some((x) => x.startsWith(q)) || (p.name + ' ' + p.sub).toLowerCase().includes(q)); found = all.slice(0, 7); on = 0; hits.replaceChildren(...found.map((p) => h('li', { class: 'cc-fd-hit', role: 'option', onmousedown: (e) => { e.preventDefault(); choose(p); } }, h('span', 'cc-fd-hitname', p.name, h('span', 'cc-fd-camp', p.lost ? 'Lost' : stepName(p.at))), h('span', 'cc-fd-hitmeta', `${p.sub}, from ${S.cfg.sources[p.src].name}`)))); note.textContent = all.length ? (all.length > found.length ? `${all.length} found. Type more to narrow it.` : '') : 'Nobody by that name.'; pop.hidden = false; inp.setAttribute('aria-expanded', 'true'); paint(); };
    const choose = (p) => { inp.value = ''; pop.hidden = true; inp.blur(); openPerson(p.id); };
    inp.addEventListener('input', look); inp.addEventListener('blur', () => setTimeout(() => { pop.hidden = true; }, 120)); inp.addEventListener('focus', look);
    inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % Math.max(1, found.length); paint(); } else if (e.key === 'Enter') { e.preventDefault(); if (found[on]) choose(found[on]); } else if (e.key === 'Escape') { inp.value = ''; inp.blur(); } });
    document.addEventListener('keydown', (e) => { if (e.key === '/' && !/input|textarea|select/i.test((e.target || {}).tagName || '') && !document.body.classList.contains('cc-locked') && !document.querySelector('dialog[open]')) { e.preventDefault(); inp.focus(); } });
    host.classList.add('cc-ask-on');
    host.replaceChildren(h('form', { class: 'cc-fd-form', role: 'search', onsubmit: (e) => e.preventDefault() }, h('div', 'cc-fd-row', icon, inp, h('span', { class: 'cc-fd-kbd', 'aria-hidden': 'true' }, '/'), pop)), btn('cc-ask-open fd-mine', 'Make it yours', () => window.FD_PANEL && window.FD_PANEL.toggle()), btn('cc-nav-open fd-ask', 'Ask AI', openAsk));
  };

  /* ---------------------------------------------------------------- the menu and the tabs */
  const DRAW = { myday: drawDay, overview: drawOverview, line: drawLine, who: drawWho, meets: drawMeets, deals: drawDeals, pipeline: drawPipe, qa: drawQa };
  [0, 1, 2, 3, 4].forEach((k) => { DRAW['src' + k] = () => drawSource(k); }); Object.keys(LOCKED).forEach((k) => { DRAW[k] = () => drawLocked(k); });
  const tabs = () => [...document.querySelectorAll('#cc-tabs .cc-tab[data-tab]')];
  const openTab = (t) => t.getAttribute('aria-selected') === 'true';
  const lastIn = {};
  const setText = (id, text) => { const t = $('tab-' + id); if (!t) return; const own = [...t.childNodes].find((n) => n.nodeType === 3); if (own) { if (own.nodeValue !== text) own.nodeValue = text; } else { const d = t.querySelector('.cc-dot'); if (d) d.after(document.createTextNode(text)); else t.prepend(document.createTextNode(text)); } };
  const syncMenu = () => {
    const { ps, ds } = words(); setText('who', cap(ps)); setText('deals', cap(ds));
    for (let k = 0; k < M.MAX_SOURCES; k += 1) { const t = $('tab-src' + k); const src = S.cfg.sources[k]; t.hidden = !src || S.cfg.off.includes('src' + k); if (src) { setText('src' + k, src.name); t.querySelector('.cc-dot').style.background = hue(k); } }
    tabs().forEach((t) => { const id = t.dataset.tab; if (!id.startsWith('src')) t.hidden = S.cfg.off.includes(id); });
    if ($('tab-' + S.tab).hidden) S.tab = 'myday'; syncSecs();
  };
  const syncSecs = () => document.querySelectorAll('#cc-tabs .cc-sec').forEach((b) => { const g = document.querySelector(`#cc-tabs .cc-tabgroup[data-group="${b.dataset.sec}"]`); const mine = [...g.querySelectorAll('.cc-tab')].filter((t) => !t.hidden); b.hidden = !mine.length; g.toggleAttribute('data-one', mine.length === 1); const on = mine.some(openTab); if (on !== (b.getAttribute('aria-current') === 'true')) { if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); } });
  const drawTab = (id) => { const page = $(id); if (!page) return; const out = DRAW[id](); page.replaceChildren(...[out].flat().filter(Boolean)); S.dirty.delete(id); };
  /* everything is due a new drawing; only the open tab gets it now */
  const stale = () => { Object.keys(DRAW).forEach((id) => S.dirty.add(id)); drawTab(S.tab); };
  const show = (id) => {
    if (!DRAW[id] || !$('tab-' + id) || $('tab-' + id).hidden) id = 'myday'; S.tab = id;
    tabs().forEach((t) => { const on = t.dataset.tab === id; if (on !== openTab(t)) t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on) lastIn[t.closest('.cc-tabgroup').dataset.group] = id; });
    document.querySelectorAll('.cc-page').forEach((p) => { p.hidden = p.id !== id; }); if (S.dirty.has(id) || !$(id).firstChild) drawTab(id); syncSecs();
  };
  const go = (id) => { show(id); window.scrollTo(0, 0); };
  const buildMenu = () => {
    tabs().forEach((t) => { if (LOCKED[t.dataset.tab]) { t.dataset.locked = ''; t.append(h('span', { class: 'cc-demo-lock', 'aria-hidden': 'true' }, '🔒')); t.title = 'Needs your own data'; }
      t.addEventListener('click', () => show(t.dataset.tab));
      t.addEventListener('keydown', (e) => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const l = [...t.closest('.cc-tabgroup').querySelectorAll('.cc-tab')].filter((x) => !x.hidden); const n = l[(l.indexOf(t) + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; n.focus(); show(n.dataset.tab); }); });
    document.querySelectorAll('#cc-tabs .cc-sec').forEach((b) => b.addEventListener('click', () => { const l = [...document.querySelectorAll(`#cc-tabs .cc-tabgroup[data-group="${b.dataset.sec}"] .cc-tab`)].filter((t) => !t.hidden); const free = l.filter((t) => !LOCKED[t.dataset.tab]); const t = l.find(openTab) || free.find((x) => x.dataset.tab === lastIn[b.dataset.sec]) || free[0] || l[0]; if (t) show(t.dataset.tab); }));
  };

  /* ---------------------------------------------------------------- the visitor's look */
  const applyLook = () => {
    const c = S.cfg; const name = c.firm || 'Your company'; const h1 = $('fd-firm'); h1.textContent = name; h1.title = name; document.title = `${name}: sales dashboard`;
    let rowEl = document.querySelector('.cc-demo-brandrow'); const head = h1.closest('.cc-head') || rowEl;
    if (!rowEl) { rowEl = h('div', 'cc-demo-brandrow'); h1.before(rowEl); rowEl.append(h('span', 'cc-demo-logoplate'), h1); } void head;
    const plate = rowEl.querySelector('.cc-demo-logoplate');
    if (c.logo) { const i = h('img', { class: 'cc-demo-logo', alt: `${name} logo`, src: c.logo.src }); plate.replaceChildren(i); plate.className = 'cc-demo-logoplate'; document.body.dataset.logoTone = c.logo.tone || 'mid'; } else { plate.replaceChildren(h('span', { class: 'fd-mono', 'aria-hidden': 'true' }, name.split(/\s+/).slice(0, 2).map((x) => x.charAt(0).toUpperCase()).join(''))); delete document.body.dataset.logoTone; }
    const set = c.color && window.CC_BRAND_RULES ? window.CC_BRAND_RULES.accentSet(c.color) : null; const st = document.body.style; const on = Boolean(set && !set.neutral); document.body.classList.toggle('cc-brand-color', on);
    if (on) [['l', set.light], ['d', set.dark]].forEach(([k, m]) => { st.setProperty('--brand-' + k, m.fill); st.setProperty(`--brand-${k}-ink`, m.ink); st.setProperty(`--brand-${k}-text`, m.text); });
    const root = document.documentElement; if (c.theme) root.dataset.theme = c.theme; else if (S.themeWas) root.dataset.theme = S.themeWas; else delete root.dataset.theme;
    window.dispatchEvent(new Event('resize'));
  };

  /* ---------------------------------------------------------------- the setup changed: work the firm out again */
  const rebuild = () => { S.w = W.make(S.cfg, S.now || Date.now(), S.me, S.over); stale(); };
  const setCfg = (cfg, how) => { S.cfg = cfg; if (S.who && !(cfg.team ? S.w ? S.w.team : [S.me] : [S.me]).includes(S.who)) S.who = S.me; syncMenu(); applyLook(); rebuild(); show(S.tab); $('cc-refreshed').textContent = 'A made-up company, up to date as of today.'; document.dispatchEvent(new CustomEvent('fd-changed', { detail: { how: how || '' } })); };

  const banner = h('div', { class: 'cc-demo-banner', role: 'region', 'aria-label': 'About this dashboard' }, h('p', 'cc-demo-banner-text', h('b', null, 'This company is made up. '), 'Press anything: nothing here reaches a real person.'), bookBtn('See it on your own data'));
  const start = (me, cfg) => { S.me = me; S.who = me; document.querySelector('.cc-shell').prepend(banner); buildFind(); buildMenu(); window.FD_READY = true; setCfg(cfg, 'start'); };

  /* what the list beside the page, the glass and the panel need */
  window.dash = { activeTab: () => S.tab, showTab: go };
  window.FD_UI = { S, h, s, btn, $, start, setCfg, rebuild, show: go, toast, copy, openAsk, words, pipe, bookBtn, twoLines, day };
})();
