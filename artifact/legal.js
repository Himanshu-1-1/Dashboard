/* Legal review (Hemang, Dec 11, 2026): paste an agreement someone sent us, or choose the Word or PDF file, and Claude
   reviews it from Akhani LLC's side by Mack's Contract Architect method and its 100-point rubric: the score, what to
   object to clause by clause with replacement wording, and an email to the sender that lists each point as the
   current language, why it matters and the proposed edit.

   Nothing is kept. The document, the review and the email live in this tab's memory only: they are never written to
   the browser's storage, the backend passes them through without saving them (backend/legal.js), and Clear, a reload
   or closing the tab removes them. Download the review to keep it.

   Who sees it: a named login the backend allows (Mack, Shruti, Hemang, Himanshu). The tab stays hidden for everyone
   else. The rules (window.CC_LEGAL, module.exports) are pure and tested in Node: reading Claude's event stream,
   reading the tagged review out of it, checking each quote against the document, the score and the email. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));

  /* ====================================================================================================
     the rules
     ==================================================================================================== */
  const RUBRIC = [
    [1, 'Parties, authority, definitions, document precedence', 8],
    [2, 'Scope, deliverables, exclusions, dependencies', 15],
    [3, 'Timeline, acceptance, change control', 12],
    [4, 'Financial provisions and related protections', 12],
    [5, 'IP ownership, licensing, customer data rights', 12],
    [6, 'Confidentiality, privacy, security, compliance', 12],
    [7, 'Warranties, indemnity, liability, risk allocation', 12],
    [8, 'Termination, suspension, transition', 9],
    [9, 'Support, third parties, notices, disputes', 5],
    [10, 'Clarity, consistency, enforceability review flags', 3],
  ];
  const BANDS = [[95, 'Preferred standard', 'ok'], [90, 'Meets the minimum target', 'ok'], [80, 'Targeted improvements needed', 'warn'], [70, 'Significant gaps remain', 'bad'], [60, 'Substantial revision needed', 'bad'], [0, 'Not ready to sign as it stands', 'bad']];
  const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
  const LIMITS = { minText: 200, maxText: 200000, name: 160, from: 80, org: 120, notes: 800 };
  const noDashes = (s) => str(s).replace(/\s*[—–]\s*/g, ', ');

  /* Claude's event stream, fed in whatever pieces the network delivers. Only the written text is kept. */
  function streamReader() {
    let buf = '';
    const st = { text: '', error: '', stop: '', done: false };
    const line = (l) => {
      if (!l.startsWith('data:')) return;
      const raw = l.slice(5).trim();
      if (!raw || raw === '[DONE]') return;
      let j;
      try { j = JSON.parse(raw); } catch (err) { return; }
      if (!j || typeof j !== 'object') return;
      if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') st.text += str(j.delta.text);
      else if (j.type === 'message_delta' && j.delta && j.delta.stop_reason) st.stop = str(j.delta.stop_reason);
      else if (j.type === 'message_stop') st.done = true;
      else if (j.type === 'error') st.error = (j.error && str(j.error.message)) || 'Claude stopped with an error.';
    };
    st.push = (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { line(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); }
    };
    st.end = () => { if (buf) line(buf.replace(/\r$/, '')); buf = ''; };
    return st;
  }

  const tagOf = (s, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i').exec(s); return m ? m[1].trim() : ''; };
  const allOf = (s, name) => { const re = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'gi'); const out = []; let m; while ((m = re.exec(s))) { const v = m[1].trim(); if (v) out.push(v); } return out; };
  const unquote = (s) => { const t = str(s).trim(); const m = /^["“]([\s\S]*)["”]$/.exec(t); return m && !/["“”]/.test(m[1]) ? m[1].trim() : t; };
  const sevOf = (s) => { const t = str(s).trim().toLowerCase(); return SEVERITIES.find((x) => t.startsWith(x.toLowerCase())) || 'Medium'; };

  /* The tagged review, complete or still arriving: whatever is whole so far is read, the rest waits. */
  function parseReview(text) {
    const t = str(text);
    const at = t.search(/<review>/i);
    const body = at >= 0 ? t.slice(at + 8) : t;
    const findings = [];
    const re = /<finding>([\s\S]*?)<\/finding>/gi;
    let m;
    while ((m = re.exec(body))) {
      const b = m[1];
      const sev = sevOf(tagOf(b, 'severity'));
      const quote = unquote(tagOf(b, 'quote'));
      const title = noDashes(tagOf(b, 'title')).replace(/\.$/, '');
      if (!title && !tagOf(b, 'problem')) continue;
      findings.push({
        id: findings.length + 1,
        clause: noDashes(tagOf(b, 'clause')) || 'Not in the document',
        title: title || 'Change this clause',
        severity: sev,
        raise: sev === 'Critical' || sev === 'High' || /^\s*y/i.test(tagOf(b, 'raise')),
        quote: /^(empty|none|n\/a)\.?$/i.test(quote) ? '' : quote,
        problem: noDashes(tagOf(b, 'problem')),
        reason: noDashes(tagOf(b, 'reason')),
        proposed: noDashes(tagOf(b, 'proposed')),
        found: null,
      });
    }
    const rest = body.replace(re, '');
    const cats = new Map();
    const cre = /<cat\s+n="(\d+)"\s+pts="(-?\d+(?:\.\d+)?)"\s*>([\s\S]*?)<\/cat>/gi;
    while ((m = cre.exec(rest))) { const n = Number(m[1]); if (!cats.has(n)) cats.set(n, { pts: Number(m[2]), why: noDashes(m[3].trim()) }); }
    return {
      doc: noDashes(tagOf(rest, 'doc')), parties: noDashes(tagOf(rest, 'parties')), side: noDashes(tagOf(rest, 'side')), status: noDashes(tagOf(rest, 'status')),
      cats, findings,
      strengths: allOf(rest, 'strength').map(noDashes).slice(0, 8),
      fairness: noDashes(tagOf(rest, 'fairness')),
      decisions: allOf(rest, 'decision').map(noDashes).filter((d) => !/^none\.?$/i.test(d)).slice(0, 6),
      complete: /<\/review>/i.test(t),
    };
  }

  function scoreOf(cats) {
    const rows = RUBRIC.map(([n, name, max]) => {
      const c = cats && cats.get(n);
      const pts = c && Number.isFinite(c.pts) ? Math.max(0, Math.min(max, Math.round(c.pts * 2) / 2)) : null;
      return { n, name, max, pts, why: c ? c.why : '' };
    });
    const scored = rows.every((r) => r.pts != null);
    const total = rows.reduce((s, r) => s + (r.pts || 0), 0);
    const band = BANDS.find(([min]) => total >= min);
    return { rows, scored, total, label: band[1], tone: band[2] };
  }

  /* Is the quote really in the document? Curly quotes, dashes and line breaks differ between a file and what Claude
     copies, and a PDF can split a word across lines, so both are flattened before comparing. */
  const flat = (s) => str(s).replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/[‐-―−]/g, '-').replace(/­/g, '').replace(/[  -​ ]/g, ' ').toLowerCase();
  const spaced = (s) => flat(s).replace(/\s+/g, ' ').trim();
  const tight = (s) => flat(s).replace(/\s+/g, '');
  function docIndex(doc) { return { spaced: spaced(doc), tight: tight(doc) }; }
  function quoteFound(index, quote) {
    const q = str(quote).trim();
    if (!q) return null;
    const parts = q.split(/\s*(?:\.{3,}|…|\[\.\.\.\])\s*/).filter((p) => tight(p).length >= 8);
    if (!parts.length) return false;
    /* every part, in the order quoted: first with the words spaced as written, then with all spacing ignored */
    const inOrder = (hay, f) => { let from = 0; for (const p of parts) { const needle = f(p); const i = hay.indexOf(needle, from); if (i < 0) return false; from = i + needle.length; } return true; };
    return inOrder(index.spaced, spaced) || inOrder(index.tight, tight);
  }
  function verify(review, doc) {
    const index = docIndex(doc);
    review.findings.forEach((f) => { f.found = quoteFound(index, f.quote); });
    return review;
  }

  const SEV_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };
  const bySeverity = (list) => list.slice().sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || a.id - b.id);
  /* What starts ticked for the email: a finding Claude marked to raise, unless its quote is not in the document.
     A line the agreement does not contain must never go to the other side unless a person ticks it. */
  const picksOf = (review) => new Set(review.findings.filter((f) => f.raise && f.found !== false).map((f) => f.id));
  const countsOf = (list) => SEVERITIES.map((s) => [s, list.filter((f) => f.severity === s).length]).filter(([, n]) => n);
  const countWords = (list) => countsOf(list).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(', ');
  const firstName = (s) => str(s).trim().split(/\s+/)[0] || '';
  const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const numWord = (n) => NUM_WORDS[n] || String(n);

  /* The email to whoever sent the document: each point as the current language, why it matters and the proposed
     edit. Only what is ticked goes in, and only the wording written for the other side: never our own reasons. */
  function emailOf(review, meta, picks) {
    const m = meta || {};
    const list = bySeverity(review.findings.filter((f) => (picks ? picks.has(f.id) : f.raise)));
    const what = str(m.name).trim() || review.doc || 'agreement';
    const kind = review.doc ? review.doc.replace(/^(an?|the)\s+/i, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : 'agreement';
    const n = list.length;
    const lines = [];
    lines.push(firstName(m.from) ? `Hello ${firstName(m.from)},` : 'Hello,');
    lines.push('');
    if (!n) {
      lines.push(`Thank you for sending the ${kind}. We have reviewed it and have no changes to request.`);
    } else {
      lines.push(`Thank you for sending the ${kind}. We have reviewed it and are comfortable with most of it. There ${n === 1 ? 'is one point' : `are ${numWord(n)} points`} where we would like a change or a clarification before signing. ${n === 1 ? 'It is' : 'They are'} listed below with the current language, why it matters and the edit we propose, so we can close ${n === 1 ? 'it' : 'them'} quickly.`);
      list.forEach((f, i) => {
        const missing = !f.quote;
        lines.push('');
        lines.push(`${i + 1}. ${f.title.toUpperCase()}`);
        lines.push(missing || /^not in the document$/i.test(f.clause) ? 'Current language:' : `Current language (${f.clause}):`);
        lines.push(missing ? 'The draft does not address this.' : `"${f.quote}"`);
        lines.push('Why this matters:');
        lines.push(f.reason || 'We would like this point to be clear for both parties before signing.');
        lines.push('Proposed edit:');
        lines.push(f.proposed ? (missing ? `Add: "${f.proposed}"` : `"${f.proposed}"`) : 'We would like to discuss the wording of this clause.');
      });
      lines.push('');
      lines.push('If these work for you, please send a revised draft, or let me know which points you would like to talk through.');
    }
    lines.push('');
    lines.push('Regards,');
    lines.push(str(m.by).trim() || 'Tech Transpire and True Lean Solutions');
    return { subject: `${what}: our comments`, body: lines.join('\n'), count: n };
  }

  /* Two kinds of document: one somebody sent us (we answer with objections and an email), and one of our own
     (a template or a draft, checked before it goes out; there is nobody to write to). */
  const modeOf = (m) => (m === 'ours' ? 'ours' : 'theirs');
  const WORDS = {
    theirs: {
      raise: 'What to object to', raiseSub: 'Most serious first. Each is ticked for the email; untick any you do not want to raise.', none: 'Nothing in this document needs an objection.',
      count: 'to object to', know: 'Worth knowing, not worth raising', knowSub: 'Small points. Tick one to add it to the email.', nothing: 'Nothing to object to.',
    },
    ours: {
      raise: 'What to fix before it goes out', raiseSub: 'Most serious first, each with the wording to put in its place.', none: 'Nothing in this document needs fixing before it goes out.',
      count: 'to fix before it goes out', know: 'Worth knowing', knowSub: 'Small points that do not need to hold the document back.', nothing: 'Nothing to fix.',
    },
  };
  const wordsFor = (m) => WORDS[modeOf(m)];

  /* The two name fields search Zoho as you type. `rows` are {name, sub?, also?}: `also` is matched but ranks
     below the name (a person's company). Best first: the name starts with what was typed, a word of it does,
     it holds it, then the same for `also`. Typing something that is in no list is always allowed. */
  const fold = (v) => str(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function suggest(rows, typed, max) {
    const q = fold(typed);
    if (q.length < 2) return [];
    const rank = (text) => {
      const t = fold(text);
      if (!t) return 9;
      if (t.startsWith(q)) return 0;
      if (t.split(/[\s,.&/()-]+/).some((w) => w.startsWith(q)) || t.includes(' ' + q)) return 1;
      return t.includes(q) ? 2 : 9;
    };
    const out = [];
    const seen = new Set();
    (rows || []).forEach((r) => {
      if (!r || !str(r.name).trim() || r.name === '—') return;
      const a = rank(r.name);
      const b = r.also ? rank(r.also) : 9;
      const tier = Math.min(a, b === 9 ? 9 : b + 3);
      if (tier === 9) return;
      const key = fold(r.name) + '|' + fold(r.sub || '');
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ r, tier });
    });
    out.sort((x, y) => x.tier - y.tier || (y.r.weight || 0) - (x.r.weight || 0) || fold(x.r.name).localeCompare(fold(y.r.name)));
    return out.slice(0, max || 8).map((x) => x.r);
  }

  const esc = (s) => str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const para = (s) => esc(s).replace(/\n/g, '<br>');
  /* The whole review as one page Word opens: what a person saves, since the dashboard keeps nothing. */
  function exportHtml(review, meta, email) {
    const m = meta || {};
    const sc = scoreOf(review.cats);
    const raise = bySeverity(review.findings.filter((f) => f.raise));
    const know = bySeverity(review.findings.filter((f) => !f.raise));
    const own = modeOf(m.mode) === 'ours';
    const W = wordsFor(m.mode);
    const party = [m.from, m.org].filter(Boolean).join(' of ');
    const finding = (f, i) => `<h3>${i + 1}. ${esc(f.title)}</h3>
<p><b>${esc(f.severity)}</b> · ${esc(f.clause)}</p>
<p><b>Current language</b><br>${f.quote ? `&ldquo;${para(f.quote)}&rdquo;${f.found === false ? '<br><i>Not found word for word in the document. Check the clause.</i>' : ''}` : 'Not in the document: this protection is missing.'}</p>
<p><b>Why it is a problem for us</b><br>${para(f.problem)}</p>
${f.proposed ? `<p><b>Proposed wording</b><br>${para(f.proposed)}</p>` : ''}
${f.reason && !own ? `<p><b>Why this matters, for the sender</b><br>${para(f.reason)}</p>` : ''}`;
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(m.title || 'Legal review')}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4;max-width:7.2in;margin:0.6in auto}h1{font-size:18pt;margin:0 0 4pt}h2{font-size:14pt;margin:18pt 0 6pt}h3{font-size:12pt;margin:14pt 0 2pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4pt 6pt;text-align:left;vertical-align:top}pre{font-family:Calibri,Arial,sans-serif;font-size:11pt;white-space:pre-wrap}.note{color:#555}</style></head><body>
<h1>Legal review${m.name ? ': ' + esc(m.name) : ''}</h1>
<p class="note">Reviewed ${esc(m.when || '')}${m.by ? ' by ' + esc(m.by) : ''}, from Akhani LLC&rsquo;s side, by the Contract Architect method. A first-pass review, not legal advice.${own ? '<br>Our own document' + (party ? ', going to ' + esc(party) : '') + '.' : party ? '<br>Sent to us by ' + esc(party) + '.' : ''}</p>
<h2>Verdict: ${sc.scored ? sc.total + '/100, ' + esc(sc.label) : 'not scored'}</h2>
${review.status ? `<p>${para(review.status)}</p>` : ''}
<p>${[review.doc && 'Document: ' + esc(review.doc), review.parties && 'Parties: ' + esc(review.parties), review.side && 'Our side: ' + esc(review.side)].filter(Boolean).join('<br>')}</p>
<table><tr><th>Category</th><th>Points</th><th>Why</th></tr>${sc.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.pts == null ? 'Not scored' : r.pts + ' of ' + r.max}</td><td>${para(r.why)}</td></tr>`).join('')}</table>
${review.fairness ? `<h2>Fairness</h2><p>${para(review.fairness)}</p>` : ''}
${review.decisions.length ? `<h2>For us to decide first</h2><ul>${review.decisions.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
<h2>${W.raise} (${raise.length})</h2>
${raise.length ? raise.map(finding).join('\n') : `<p>${W.nothing}</p>`}
${know.length ? `<h2>${W.know} (${know.length})</h2>${know.map(finding).join('\n')}` : ''}
${review.strengths.length ? `<h2>What already protects us</h2><ul>${review.strengths.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
${email && !own ? `<h2>Email to the sender</h2><p><b>Subject:</b> ${esc(email.subject)}</p><pre>${esc(email.body)}</pre>` : ''}
</body></html>`;
  }

  const rules = { RUBRIC, BANDS, SEVERITIES, LIMITS, streamReader, parseReview, scoreOf, docIndex, quoteFound, verify, bySeverity, picksOf, countWords, emailOf, exportHtml, modeOf, wordsFor, suggest };
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  if (!root) return;
  root.CC_LEGAL = rules;
  if (!root.document) return;

  /* ====================================================================================================
     the page
     ==================================================================================================== */
  const document = root.document;
  const mount = document.getElementById('lg-root');
  const tab = document.getElementById('tab-legal');
  if (!mount) return;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => str(root.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const CT = 'America/Chicago';
  const intF = (n) => Number(n).toLocaleString('en-US');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

  /* Everything a review holds. Memory only: nothing here is ever written to storage. */
  const S = { mode: 'theirs', allowed: null, running: false, review: null, doc: '', picks: new Set(), email: null, emailEdited: false, cut: false, stopped: false, ctl: null, left: null, meta: {} };

  const ident = () => { const u = root.CC_USER; return u && u.name && u.auth ? { user: str(u.name), auth: str(u.auth) } : null; };
  const headers = (id) => ({ 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth });

  /* ---------- the frame, built once ---------- */
  const NOTE_KEEP = 'Nothing is saved. The document and the review exist only in this tab, and Clear, a reload or closing the tab removes them. Download the review to keep it.';
  const intro = el('article', 'cc-card cc-lg-card');
  intro.append(el('h2', null, 'Review a legal document'));
  const SUB = {
    theirs: 'Paste an agreement someone sent us, or choose the Word or PDF file. Claude reviews it from Akhani LLC’s side by the Contract Architect method: a score out of 100, what to object to clause by clause with replacement wording, and an email to the sender.',
    ours: 'Paste one of our own templates or drafts, or choose the Word or PDF file. Claude checks it from Akhani LLC’s side before it goes out, by the Contract Architect method: a score out of 100 and what to fix clause by clause with replacement wording. There is no email, because nobody sent it.',
  };
  const sub = el('p', 'cc-lg-sub', SUB.theirs);
  const modeRow = el('div', 'cc-lg-mode');
  modeRow.setAttribute('role', 'group'); modeRow.setAttribute('aria-label', 'Whose document is it');
  const modeBtns = [['theirs', 'Sent to us'], ['ours', 'Our own document']].map(([k, label]) => {
    const b = btn('cc-chip', label, () => setMode(k));
    b.dataset.mode = k;
    return b;
  });
  modeRow.append(el('span', 'cc-lg-modelabel', 'Whose document is it?'), ...modeBtns);
  intro.append(sub, modeRow);

  const field = (label, id, max, ph) => {
    const w = el('label', 'cc-lg-field');
    w.append(el('span', null, label));
    const i = el('input', 'cc-lg-input');
    i.type = 'text'; i.id = id; i.maxLength = max; i.autocomplete = 'off'; i.spellcheck = false;
    if (ph) i.placeholder = ph;
    w.append(i);
    return { w, i };
  };
  /* A name field that searches Zoho as you type. What is typed always stands: the list only saves typing, and
     someone who is not in Zoho is entered by hand. `source()` gives the rows; `onPick(row)` runs after a choice. */
  let comboN = 0;
  const combo = (label, id, max, ph, source, onPick) => {
    const w = el('div', 'cc-lg-field');
    const lab = el('label', null, label); lab.htmlFor = id;
    const box = el('div', 'cc-lg-combo');
    const i = el('input', 'cc-lg-input');
    i.type = 'text'; i.id = id; i.maxLength = max; i.autocomplete = 'off'; i.spellcheck = false;
    if (ph) i.placeholder = ph;
    comboN += 1;
    const listId = `lg-opts-${comboN}`;
    i.setAttribute('role', 'combobox'); i.setAttribute('aria-autocomplete', 'list'); i.setAttribute('aria-expanded', 'false'); i.setAttribute('aria-controls', listId);
    const ul = el('ul', 'cc-lg-opts'); ul.id = listId; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', label + ': matches in Zoho'); ul.hidden = true;
    box.append(i, ul);
    w.append(lab, box);
    let shown = []; let active = -1;
    const close = () => { ul.hidden = true; ul.replaceChildren(); shown = []; active = -1; i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); };
    const mark = () => {
      [...ul.children].forEach((li, k) => { li.setAttribute('aria-selected', k === active ? 'true' : 'false'); });
      if (active >= 0 && ul.children[active]) { i.setAttribute('aria-activedescendant', ul.children[active].id); ul.children[active].scrollIntoView({ block: 'nearest' }); } else i.removeAttribute('aria-activedescendant');
    };
    const choose = (r) => { i.value = str(r.name).slice(0, max); close(); if (onPick) onPick(r); i.dispatchEvent(new Event('change', { bubbles: true })); };
    const open = () => {
      const rows = source();
      const typed = i.value;
      if (!rows.length || typed.trim().length < 2 || i.disabled) { close(); return; }
      shown = suggest(rows, typed, 8);
      /* the one match being exactly what is in the box has nothing left to offer */
      if (shown.length === 1 && fold(shown[0].name) === fold(typed) && !shown[0].fill) { close(); return; }
      ul.replaceChildren();
      active = -1;
      if (!shown.length) {
        const li = el('li', 'cc-lg-opt cc-lg-opt-none', 'Not in Zoho. What you typed is kept as it is.');
        li.setAttribute('role', 'presentation');
        ul.append(li);
      } else {
        shown.forEach((r, k) => {
          const li = el('li', 'cc-lg-opt');
          li.id = `${listId}-${k}`; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
          li.append(el('b', null, r.name));
          if (r.sub) li.append(el('span', null, r.sub));
          li.addEventListener('mousedown', (e) => { e.preventDefault(); choose(r); });
          ul.append(li);
        });
      }
      ul.hidden = false;
      i.setAttribute('aria-expanded', shown.length ? 'true' : 'false');
    };
    i.addEventListener('input', open);
    i.addEventListener('focus', () => { if (i.value.trim().length >= 2) open(); });
    i.addEventListener('blur', () => { setTimeout(close, 120); });
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (!ul.hidden) { e.preventDefault(); e.stopPropagation(); close(); } return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (ul.hidden) open();
        if (!shown.length) return;
        e.preventDefault();
        active = e.key === 'ArrowDown' ? (active + 1) % shown.length : (active <= 0 ? shown.length - 1 : active - 1);
        mark();
        return;
      }
      if (e.key === 'Enter' && !ul.hidden && active >= 0 && shown[active]) { e.preventDefault(); choose(shown[active]); }
    });
    return { w, i, lab, close };
  };

  /* Zoho's people and companies, read from the page's own data when it is there. Names, titles and companies
     only: no address or number is read here, and nothing is fetched. */
  const dataRows = (id) => { try { const d = root.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };
  let peopleMemo = { src: null, rows: [] };
  const people = () => {
    const src = dataRows('qa_contact_rows');
    if (src !== peopleMemo.src) {
      peopleMemo = { src, rows: src.filter((r) => r && r.name && r.name !== '—').map((r) => ({
        name: str(r.name).trim(), also: str(r.account).trim(), fill: str(r.account).trim(),
        sub: [str(r.title).trim(), str(r.account).trim()].filter(Boolean).join(' · ') || 'In Zoho, no company on the record',
        weight: (r.account ? 1 : 0) + (Number(r.meetings) > 0 ? 1 : 0) + (Number(r.deals) > 0 ? 1 : 0),
      })) };
    }
    return peopleMemo.rows;
  };
  let firmsMemo = { src: null, rows: [] };
  const firms = () => {
    const src = dataRows('qa_account_rows');
    if (src !== firmsMemo.src) {
      firmsMemo = { src, rows: src.filter((r) => r && r.name && r.name !== '—').map((r) => {
        const n = Number(r.contacts) || 0;
        return { name: str(r.name).trim(), sub: n ? `${intF(n)} ${n === 1 ? 'person' : 'people'} in Zoho` : 'Zoho account', weight: n + (Number(r.deals) || 0) * 3 };
      }) };
    }
    return firmsMemo.rows;
  };

  const fName = field('Document name', 'lg-name', LIMITS.name, 'Referral Partner Agreement');
  /* choosing a person brings their company with them, unless a company was typed by hand */
  let orgTyped = false;
  const fOrg = combo('Their company', 'lg-org', LIMITS.org, 'Search Zoho, or type it', firms);
  const fFrom = combo('Sent to us by', 'lg-from', LIMITS.from, 'Search Zoho, or type a name', people, (r) => {
    if (r.fill && (!orgTyped || !fOrg.i.value.trim())) { fOrg.i.value = r.fill.slice(0, LIMITS.org); orgTyped = false; }
  });
  fOrg.i.addEventListener('input', () => { orgTyped = Boolean(fOrg.i.value.trim()); });
  const LABELS = {
    theirs: { from: 'Sent to us by', org: 'Their company', notes: 'For example: we are the referral partner; they agreed to net 30 on the call.' },
    ours: { from: 'Going to (optional)', org: 'Their company (optional)', notes: 'For example: this is the template for staffing vendors; we will be the Company.' },
  };
  const fields = el('div', 'cc-lg-fields');
  fields.append(fName.w, fFrom.w, fOrg.w);
  const notesW = el('label', 'cc-lg-field cc-lg-field-wide');
  notesW.append(el('span', null, 'Anything agreed that the document does not say, or that the review should know (optional)'));
  const notes = el('textarea', 'cc-lg-input cc-lg-notes');
  notes.id = 'lg-notes'; notes.rows = 2; notes.maxLength = LIMITS.notes;
  notes.placeholder = LABELS.theirs.notes;
  function setMode(k) {
    if (S.running) return;
    S.mode = modeOf(k);
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === S.mode ? 'true' : 'false'));
    sub.textContent = SUB[S.mode];
    fFrom.lab.textContent = LABELS[S.mode].from;
    fOrg.lab.textContent = LABELS[S.mode].org;
    notes.placeholder = LABELS[S.mode].notes;
  }
  notesW.append(notes);

  const drop = el('div', 'cc-lg-drop');
  const file = el('input'); file.type = 'file'; file.accept = '.docx,.pdf,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'; file.hidden = true; file.id = 'lg-file';
  const pick = btn('cc-chip cc-lg-pick', 'Choose a Word or PDF file', () => file.click());
  const fileNote = el('span', 'cc-lg-filenote', 'or drop it here, or paste the text below. Scanned PDFs cannot be read.');
  fileNote.setAttribute('role', 'status');
  drop.append(pick, file, fileNote);

  const text = el('textarea', 'cc-lg-text');
  text.id = 'lg-text'; text.rows = 14; text.spellcheck = false;
  text.setAttribute('aria-label', 'The text of the document');
  text.placeholder = 'Paste the full text of the document here.';
  const count = el('p', 'cc-lg-count');

  const go = btn('cc-lg-go', 'Review the document', () => run());
  const stop = btn('cc-chip', 'Stop', () => { if (S.ctl) { S.stopped = true; S.ctl.abort(); } });
  stop.hidden = true;
  const clear = btn('cc-chip', 'Clear everything', () => wipe());
  const actions = el('div', 'cc-lg-actions');
  actions.append(go, stop, clear);
  const status = el('p', 'cc-lg-status');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  intro.append(fields, notesW, drop, text, count, actions, status, el('p', 'cc-lg-sub', NOTE_KEEP), el('p', 'cc-lg-sub', 'A first-pass review, not legal advice. The text goes to Claude through the dashboard’s backend for this review only.'));

  const result = el('div', 'cc-lg-result');
  const closed = el('article', 'cc-card cc-lg-card');
  closed.append(el('h2', null, 'Legal review'), el('p', 'cc-lg-sub', 'Legal review is for the team’s own logins. Sign in with your own password to use it.'));
  intro.hidden = true;
  mount.append(closed, intro, result);

  const say = (msg, tone) => { status.textContent = msg || ''; status.className = 'cc-lg-status' + (tone ? ' cc-lg-' + tone : ''); };
  const meter = () => {
    const n = text.value.length;
    count.textContent = `${intF(n)} of ${intF(LIMITS.maxText)} characters${n > LIMITS.maxText ? '. Too long for one review: split the document in two.' : ''}`;
    count.className = 'cc-lg-count' + (n > LIMITS.maxText ? ' cc-lg-bad' : '');
    go.disabled = S.running || n < LIMITS.minText || n > LIMITS.maxText;
  };
  text.addEventListener('input', meter);

  /* ---------- a file ---------- */
  async function take(f) {
    if (!f || S.running) return;
    const R = root.CC_LEGAL_READ;
    if (!R) { fileNote.textContent = 'The file reader did not load. Reload the page, or paste the text.'; fileNote.className = 'cc-lg-filenote cc-lg-bad'; return; }
    fileNote.className = 'cc-lg-filenote';
    fileNote.textContent = `Reading ${f.name}…`;
    try {
      const out = await R.readFile(f);
      text.value = out.text;
      if (!fName.i.value.trim()) fName.i.value = f.name.replace(/\.[A-Za-z0-9]+$/, '').replace(/[_]+/g, ' ').slice(0, LIMITS.name);
      const bits = [`${f.name}: ${intF(out.text.length)} characters read`];
      if (out.kind === 'pdf') bits.push(`${intF(out.pages)} ${out.pages === 1 ? 'page' : 'pages'}${out.cut ? ', only the first 400 read' : ''}`);
      if (out.kind === 'docx' && out.tracked) bits.push('tracked deletions left out, insertions kept');
      fileNote.textContent = bits.join(', ') + '. Check the text below before the review.';
      meter();
    } catch (err) {
      fileNote.textContent = err && err.message ? err.message : 'That file could not be read. Paste the text instead.';
      fileNote.className = 'cc-lg-filenote cc-lg-bad';
    }
    file.value = '';
  }
  file.addEventListener('change', () => take(file.files && file.files[0]));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('cc-lg-over'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('cc-lg-over'); }));
  drop.addEventListener('drop', (e) => take(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]));

  /* ---------- the review ---------- */
  const metaNow = () => ({
    mode: S.mode, name: fName.i.value.trim(), from: fFrom.i.value.trim(), org: fOrg.i.value.trim(),
    by: (ident() || {}).user || '',
    when: new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric' }).format(new Date()),
  });
  const buildEmail = () => { S.email = emailOf(S.review, S.meta, S.picks); S.emailEdited = false; };

  const copy = async (value, b) => {
    const old = b.textContent;
    let ok = false;
    try { await navigator.clipboard.writeText(value); ok = true; } catch (err) {
      const t = el('textarea'); t.value = value; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      t.remove();
    }
    b.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { b.textContent = old; }, 1400);
  };

  const pill = (sev) => el('span', 'cc-lg-sev cc-lg-sev-' + sev.toLowerCase(), sev);
  const block = (label, body, cls) => { const d = el('div', 'cc-lg-part' + (cls ? ' ' + cls : '')); d.append(el('h4', null, label), body); return d; };

  function findingNode(f, n, live) {
    const a = el('article', 'cc-lg-finding');
    const head = el('header', 'cc-lg-fhead');
    head.append(el('span', 'cc-lg-num', String(n)), pill(f.severity), el('span', 'cc-lg-clause', f.clause), el('h3', 'cc-lg-ftitle', f.title));
    a.append(head);
    const grid = el('div', 'cc-lg-fgrid');
    if (f.quote) {
      const q = el('blockquote', 'cc-lg-quote', f.quote);
      const w = el('div');
      w.append(q);
      if (f.found === false) w.append(el('p', 'cc-lg-flag', 'Not found word for word in the document. Check the clause before relying on this.'));
      grid.append(block('Current language', w));
    } else grid.append(block('Current language', el('p', 'cc-lg-missing', 'Not in the document: this protection is missing.')));
    if (f.proposed) {
      const w = el('div');
      const p = el('p', 'cc-lg-proposed', f.proposed);
      const c = btn('cc-chip cc-lg-copy', 'Copy the wording', () => copy(f.proposed, c));
      w.append(p, c);
      grid.append(block('Proposed wording', w));
    }
    const own = modeOf(S.meta.mode) === 'ours';
    grid.append(block('Why it is a problem for us', el('p', null, f.problem || 'Not stated.'), own ? 'cc-lg-part-wide' : ''));
    if (f.reason && !own) grid.append(block('Why this matters, for the sender', el('p', null, f.reason)));
    a.append(grid);
    if (!live && !own) {
      const lab = el('label', 'cc-lg-tick');
      const box = el('input'); box.type = 'checkbox'; box.checked = S.picks.has(f.id);
      box.addEventListener('change', () => {
        if (box.checked) S.picks.add(f.id); else S.picks.delete(f.id);
        if (!S.emailEdited) buildEmail();
        drawEmail();
      });
      lab.append(box, document.createTextNode(' Include in the email to the sender'));
      a.append(lab);
    }
    return a;
  }

  const verdict = el('article', 'cc-card cc-lg-card');
  const list = el('article', 'cc-card cc-lg-card');
  const more = el('article', 'cc-card cc-lg-card');
  const good = el('article', 'cc-card cc-lg-card');
  const mail = el('article', 'cc-card cc-lg-card');
  result.append(verdict, list, more, good, mail);
  result.hidden = true;

  function drawVerdict(r, live) {
    const sc = scoreOf(r.cats);
    verdict.replaceChildren(el('h2', null, 'Verdict'));
    const top = el('div', 'cc-lg-top');
    const score = el('div', 'cc-lg-score' + (sc.scored ? ' cc-lg-tone-' + sc.tone : ''));
    score.append(el('b', null, sc.scored ? String(sc.total) : '…'), el('span', null, '/100'));
    const words = el('div', 'cc-lg-words');
    words.append(el('p', 'cc-lg-band', sc.scored ? sc.label : live ? 'Scoring…' : 'Not scored: the review stopped before the score.'));
    if (r.status) words.append(el('p', 'cc-lg-statusline', r.status));
    const raise = r.findings.filter((f) => f.raise);
    if (r.findings.length) words.append(el('p', 'cc-lg-sub', `${intF(raise.length)} ${wordsFor(S.meta.mode).count}${raise.length ? ' (' + countWords(raise) + ')' : ''}${r.findings.length > raise.length ? `, ${intF(r.findings.length - raise.length)} worth knowing` : ''}.`));
    top.append(score, words);
    verdict.append(top);
    const dl = el('dl', 'cc-lg-facts');
    [['Document', r.doc], ['Parties', r.parties], ['Our side', r.side]].forEach(([k, v]) => { if (v) dl.append(el('dt', null, k), el('dd', null, v)); });
    if (dl.children.length) verdict.append(dl);
    if ([...r.cats.keys()].length) {
      const box = el('div', 'cc-lg-rubric');
      box.append(el('h3', null, 'Score by category'));
      sc.rows.forEach((row) => {
        const line = el('div', 'cc-lg-cat');
        const bar = el('div', 'cc-lg-bar');
        const fill = el('i');
        const share = row.pts == null ? 0 : row.pts / row.max;
        fill.style.width = (share * 100).toFixed(1) + '%';
        fill.className = row.pts == null ? '' : share >= 0.9 ? 'cc-lg-fill-ok' : share >= 0.6 ? 'cc-lg-fill-warn' : 'cc-lg-fill-bad';
        bar.append(fill);
        line.append(el('span', 'cc-lg-catname', row.name), el('span', 'cc-lg-catpts', row.pts == null ? 'Not scored' : `${row.pts} of ${row.max}`), bar, el('p', 'cc-lg-catwhy', row.why || ''));
        box.append(line);
      });
      verdict.append(box);
    }
    if (r.fairness) verdict.append(block('Fairness', el('p', null, r.fairness)));
    if (r.decisions.length) { const ul = el('ul', 'cc-lg-list'); r.decisions.forEach((d) => ul.append(el('li', null, d))); verdict.append(block('For us to decide first', ul)); }
    if (!live && S.cut) verdict.append(el('p', 'cc-lg-flag', 'The review reached its length limit before it finished. What is shown is complete as far as it goes; review the rest of the document as a second part.'));
    if (!live && S.stopped) verdict.append(el('p', 'cc-lg-flag', 'You stopped the review before it finished. What is shown is what had been written.'));
  }

  function drawFindings(r, live) {
    const raise = bySeverity(r.findings.filter((f) => f.raise));
    const know = bySeverity(r.findings.filter((f) => !f.raise));
    const W = wordsFor(S.meta.mode);
    list.replaceChildren(el('h2', null, `${W.raise} (${intF(raise.length)})`));
    list.append(el('p', 'cc-lg-sub', live ? 'Arriving as Claude writes them.' : raise.length ? W.raiseSub : W.none));
    raise.forEach((f, i) => list.append(findingNode(f, i + 1, live)));
    more.hidden = !know.length;
    if (know.length) {
      more.replaceChildren(el('h2', null, `${W.know} (${intF(know.length)})`), el('p', 'cc-lg-sub', W.knowSub));
      know.forEach((f, i) => more.append(findingNode(f, i + 1, live)));
    }
    good.hidden = !r.strengths.length;
    if (r.strengths.length) {
      const ul = el('ul', 'cc-lg-list');
      r.strengths.forEach((s) => ul.append(el('li', null, s)));
      good.replaceChildren(el('h2', null, 'What already protects us'), ul);
    }
  }

  function drawEmail() {
    mail.hidden = !S.review || S.running;
    if (mail.hidden) return;
    if (modeOf(S.meta.mode) === 'ours') {
      /* our own document: nobody sent it, so there is nothing to write back; only the copy to keep */
      const act0 = el('div', 'cc-lg-actions');
      act0.append(btn('cc-lg-go', 'Download the review (Word)', () => download(null)));
      mail.replaceChildren(el('h2', null, 'Keep the review'), el('p', 'cc-lg-sub', 'This is our own document, so there is no email to a sender. Nothing is saved here: download the review to keep it.'), act0);
      return;
    }
    const e = S.email || emailOf(S.review, S.meta, S.picks);
    mail.replaceChildren(el('h2', null, 'Email to the sender'));
    mail.append(el('p', 'cc-lg-sub', `Each ticked point as the current language, why it matters and the proposed edit. It carries only what was written for the other side, never our own reasons. Nothing is sent from here: copy it into your email${S.meta.from ? ' to ' + S.meta.from : ''}.`));
    const subj = el('p', 'cc-lg-subject');
    subj.append(el('b', null, 'Subject: '), document.createTextNode(e.subject));
    const ta = el('textarea', 'cc-lg-email');
    ta.id = 'lg-email'; ta.value = e.body; ta.rows = Math.min(40, Math.max(12, e.body.split('\n').length + 2));
    ta.setAttribute('aria-label', 'The email to the sender');
    const note = el('p', 'cc-lg-sub');
    const act = el('div', 'cc-lg-actions');
    const cp = btn('cc-lg-go', 'Copy the email', () => copy(`Subject: ${e.subject}\n\n${ta.value}`, cp));
    const rebuild = btn('cc-chip', 'Rebuild from the ticked points', () => { buildEmail(); drawEmail(); });
    rebuild.hidden = !S.emailEdited;
    const dl = btn('cc-chip', 'Download the review (Word)', () => download(ta.value));
    ta.addEventListener('input', () => { S.emailEdited = true; S.email = { subject: e.subject, body: ta.value, count: e.count }; rebuild.hidden = false; note.textContent = 'You edited the email. Ticking a point will not change it until you rebuild it.'; });
    if (S.emailEdited) note.textContent = 'You edited the email. Ticking a point will not change it until you rebuild it.';
    /* proposed wording leaves a figure that is ours to choose in square brackets: say so before it is sent */
    const blanks = el('p', 'cc-lg-flag');
    const countBlanks = () => { const n = (ta.value.match(/\[[^\]\n]{2,60}\]/g) || []).length; blanks.hidden = !n; blanks.textContent = n ? `${intF(n)} ${n === 1 ? 'blank' : 'blanks'} in square brackets still to fill in before this is sent: a figure that is ours to choose.` : ''; };
    ta.addEventListener('input', countBlanks);
    countBlanks();
    act.append(cp, dl, rebuild);
    mail.append(subj, ta, blanks, note, act);
  }

  function download(emailBody) {
    const own = modeOf(S.meta.mode) === 'ours';
    const e = own ? null : S.email || emailOf(S.review, S.meta, S.picks);
    const html = exportHtml(S.review, { ...S.meta, title: 'Legal review' + (S.meta.name ? ' ' + S.meta.name : '') }, e ? { subject: e.subject, body: emailBody == null ? e.body : emailBody } : null);
    const blob = new Blob(['﻿', html], { type: 'application/msword' });
    const a = el('a');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: CT }).format(new Date());
    const safe = (S.meta.name || 'document').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'document';
    a.href = URL.createObjectURL(blob); a.download = `Legal review ${safe} ${day}.doc`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function draw(live) {
    result.hidden = !S.review;
    if (!S.review) return;
    drawVerdict(S.review, live);
    drawFindings(S.review, live);
    drawEmail();
  }

  function busy(on) {
    S.running = on;
    go.hidden = on; stop.hidden = !on; clear.disabled = on;
    [text, notes, fName.i, fFrom.i, fOrg.i, pick, ...modeBtns].forEach((n) => { n.disabled = on; });
    if (on) { fFrom.close(); fOrg.close(); }
    meter();
  }

  function wipe() {
    if (S.running) return;
    S.review = null; S.doc = ''; S.picks = new Set(); S.email = null; S.emailEdited = false; S.cut = false; S.stopped = false; S.meta = {};
    [text, notes, fName.i, fFrom.i, fOrg.i].forEach((n) => { n.value = ''; });
    orgTyped = false;
    fileNote.className = 'cc-lg-filenote';
    fileNote.textContent = 'or drop it here, or paste the text below. Scanned PDFs cannot be read.';
    [verdict, list, more, good, mail].forEach((n) => n.replaceChildren());
    result.hidden = true;
    say('Cleared. Nothing was kept.');
    meter();
  }

  async function run() {
    const id = ident();
    if (!id) { say('Sign in with your own password to use Legal review.', 'bad'); return; }
    const doc = text.value.replace(/\r\n?/g, '\n').trim();
    if (doc.length < LIMITS.minText) { say('Paste the whole document: that is too short to review.', 'bad'); return; }
    if (doc.length > LIMITS.maxText) { say('The document is too long for one review. Split it in two.', 'bad'); return; }
    S.review = null; S.doc = doc; S.picks = new Set(); S.email = null; S.emailEdited = false; S.cut = false; S.stopped = false; S.meta = metaNow();
    S.ctl = new AbortController();
    busy(true);
    result.hidden = true;
    say('Sending the document to Claude…');
    const reader = streamReader();
    let lastDraw = 0;
    const tick = (force) => {
      const now = Date.now();
      if (!force && now - lastDraw < 700) return;
      lastDraw = now;
      S.review = verify(parseReview(reader.text), S.doc);
      const n = S.review.findings.length;
      say(`Claude is reviewing the document… ${n ? `${intF(n)} ${n === 1 ? 'finding' : 'findings'} so far.` : 'reading it first; this takes a minute or two.'}`);
      if (n || [...S.review.cats.keys()].length || S.review.doc) draw(true);
    };
    let failed = '';
    try {
      const res = await fetch(base() + '/legal', { method: 'POST', headers: headers(id), cache: 'no-store', signal: S.ctl.signal, body: JSON.stringify({ mode: S.meta.mode, text: doc, name: S.meta.name, from: S.meta.from, org: S.meta.org, notes: notes.value.trim() }) });
      if (!res.ok || !/event-stream/i.test(str(res.headers.get('content-type')))) {
        let j = null;
        try { j = await res.json(); } catch (err) { j = null; }
        throw new Error(j && j.error ? j.error : `The review could not be started (HTTP ${res.status}).`);
      }
      try { S.left = JSON.parse(res.headers.get('x-cc-legal') || 'null'); } catch (err) { S.left = null; }
      const rd = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const step = await rd.read();
        if (step.done) break;
        reader.push(dec.decode(step.value, { stream: true }));
        tick(false);
      }
      reader.end();
    } catch (err) {
      if (!S.stopped) failed = err && err.name !== 'AbortError' && err.message ? err.message : 'The connection dropped before the review finished.';
    }
    S.ctl = null;
    if (reader.error && !failed) failed = `Claude stopped with an error: ${reader.error}`;
    S.review = verify(parseReview(reader.text), S.doc);
    S.cut = reader.stop === 'max_tokens' && !S.review.complete;
    const got = S.review.findings.length || [...S.review.cats.keys()].length;
    busy(false);
    if (!got) {
      S.review = null;
      result.hidden = true;
      say(failed || (S.stopped ? 'Stopped before anything was written.' : 'Claude did not return a review this time. Try again.'), 'bad');
      return;
    }
    S.picks = picksOf(S.review);
    buildEmail();
    draw(false);
    const unchecked = S.review.findings.filter((f) => f.found === false).length;
    const left = S.left && Number.isFinite(S.left.used) ? ` Review ${intF(S.left.used)} of ${intF(S.left.limit)} for you today.` : '';
    say(failed ? `${failed} What had been written is shown below.` : `Review finished: ${intF(S.review.findings.length)} ${S.review.findings.length === 1 ? 'finding' : 'findings'}.${unchecked ? ` ${intF(unchecked)} ${unchecked === 1 ? 'quote was' : 'quotes were'} not found word for word and ${unchecked === 1 ? 'is' : 'are'} marked.` : ''}${left}`, failed ? 'bad' : unchecked ? 'warn' : 'ok');
    verdict.scrollIntoView({ block: 'start', behavior: root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /* ---------- who may see it ---------- */
  let asked = '';
  async function check() {
    const id = ident();
    const key = id ? id.user : '';
    if (key === asked) return;
    asked = key;
    let ok = false;
    if (id) {
      try {
        const res = await fetch(base() + '/me', { headers: headers(id), cache: 'no-store' });
        const j = await res.json();
        ok = Boolean(res.ok && j && j.ok && j.can_legal);
      } catch (err) { ok = false; asked = ''; }
    }
    S.allowed = ok;
    if (tab) tab.hidden = !ok;
    intro.hidden = !ok;
    closed.hidden = ok;
    if (!ok) { result.hidden = true; }
    meter();
  }
  document.addEventListener('cc-signin', () => { setTimeout(check, 0); });
  setMode('theirs');
  check();
  let tries = 0;
  const again = setInterval(() => { tries += 1; if (S.allowed || tries > 20) { clearInterval(again); return; } check(); }, 1500);
  meter();
}(typeof window !== 'undefined' ? window : null));
