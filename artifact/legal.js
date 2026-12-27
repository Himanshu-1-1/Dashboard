/* Legal review (Hemang, Dec 11, 2026): paste an agreement someone sent us, or choose the Word or PDF file, and Claude
   reviews it from Akhani LLC's side by Mack's Contract Architect method and its 100-point rubric: the score, what to
   object to clause by clause with replacement wording, and an email to the sender that lists each point as the
   current language, why it matters and the proposed edit.

   The history (Round 2, Hemang, Dec 11, 2026: "a backlog of everything that has previously been reviewed", visible
   to everyone with Legal review). Each finished review is kept by the backend with the document's text, encrypted
   (backend/legal_history.js), under Reviewed documents. A new version of a document is reviewed against our earlier
   asks, and the review says which this version accepted. Agreements that come in by email are reviewed on their own
   by the hourly scan and wait there for a person to sign them off. Nothing is deleted: a document is archived and
   restored. When the sender is picked from Zoho and the login holds all the data, what we hold on them goes with the
   document for that review only, and is never kept. Nothing is written to the browser's storage.

   Who sees it: a login with the Legal review permission on the Logins screen. The tab stays hidden for everyone else.
   The rules (window.CC_LEGAL, module.exports) are pure and tested in Node: reading Claude's event stream, reading the
   tagged review out of it, checking each quote against the document, the score, the email and the earlier asks. */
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
    const st = { text: '', error: '', stop: '', why: '', model: '', done: false };
    const line = (l) => {
      if (!l.startsWith('data:')) return;
      const raw = l.slice(5).trim();
      if (!raw || raw === '[DONE]') return;
      let j;
      try { j = JSON.parse(raw); } catch (err) { return; }
      if (!j || typeof j !== 'object') return;
      if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') st.text += str(j.delta.text);
      else if (j.type === 'message_start' && j.message) st.model = str(j.message.model);
      else if (j.type === 'message_delta' && j.delta && j.delta.stop_reason) {
        st.stop = str(j.delta.stop_reason);
        /* a refusal: Claude's own safety rules stopped the review, with the kind of reason when it gives one */
        const d = j.delta.stop_details || j.stop_details;
        if (st.stop === 'refusal' && d) st.why = str(d.category).replace(/[^a-z_ -]/gi, '').replace(/_/g, ' ').slice(0, 40);
      }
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

  const refusedLine = (why) => `Claude declined to go on with this review: its own safety rules stopped it${why ? ` (the reason it gives: ${why})` : ''}.`;
  /* claude-opus-5-6 -> Claude Opus 5.6 */
  const modelName = (id) => { const m = /^claude-([a-z]+)-(\d+)-(\d{1,2})(?:-\d{8})?$/.exec(str(id)); return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : str(id) || 'Claude'; };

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
    const rest0 = body.replace(re, '');
    /* a new version: what happened to each of our asks on the one before */
    const carried = [];
    const kre = /<carried>([\s\S]*?)<\/carried>/gi;
    while ((m = kre.exec(rest0))) {
      const b = m[1];
      const title = noDashes(tagOf(b, 'title'));
      if (!title) continue;
      const o = tagOf(b, 'outcome').toLowerCase();
      /* an outcome the review left out, or worded some other way, is not reported rather than guessed */
      const outcome = /^\s*(not|no\b|rejected|declined|refused)/.test(o) ? 'not' : /part/.test(o) ? 'partly' : /accept/.test(o) ? 'accepted' : 'unknown';
      carried.push({ title, outcome, where: noDashes(tagOf(b, 'where')), note: noDashes(tagOf(b, 'note')) });
    }
    const rest = rest0.replace(/<carried>[\s\S]*?<\/carried>/gi, '');
    const cats = new Map();
    const cre = /<cat\s+n="(\d+)"\s+pts="(-?\d+(?:\.\d+)?)"\s*>([\s\S]*?)<\/cat>/gi;
    while ((m = cre.exec(rest))) { const n = Number(m[1]); if (!cats.has(n)) cats.set(n, { pts: Number(m[2]), why: noDashes(m[3].trim()) }); }
    return {
      doc: noDashes(tagOf(rest, 'doc')), parties: noDashes(tagOf(rest, 'parties')), side: noDashes(tagOf(rest, 'side')), status: noDashes(tagOf(rest, 'status')),
      cats, findings,
      strengths: allOf(rest, 'strength').map(noDashes),
      fairness: noDashes(tagOf(rest, 'fairness')),
      decisions: allOf(rest, 'decision').map(noDashes).filter((d) => !/^none\.?$/i.test(d)),
      carried,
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
  /* What a new version is checked against: our asks on the version before, the most serious first. */
  const prevAsks = (review) => bySeverity(((review && review.findings) || []).filter((f) => f.raise)).slice(0, 60)
    .map((f) => ({ title: f.title.slice(0, 600), clause: f.clause.slice(0, 120), severity: f.severity, proposed: f.proposed.slice(0, 600) }));
  /* the counts kept beside a review in the history */
  const severityCounts = (review) => {
    const c = { critical: 0, high: 0, medium: 0, low: 0 };
    ((review && review.findings) || []).forEach((f) => { c[f.severity.toLowerCase()] += 1; });
    return c;
  };
  const OUTCOME = { accepted: 'Accepted', partly: 'Partly accepted', not: 'Not taken up', unknown: 'Not reported' };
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
${review.carried && review.carried.length ? `<h2>Our asks on the version before</h2><table><tr><th>Ask</th><th>In this version</th><th>Where</th><th>Note</th></tr>${review.carried.map((k) => `<tr><td>${esc(k.title)}</td><td>${esc(OUTCOME[k.outcome])}</td><td>${esc(k.where)}</td><td>${para(k.note)}</td></tr>`).join('')}</table>` : ''}
<h2>${W.raise} (${raise.length})</h2>
${raise.length ? raise.map(finding).join('\n') : `<p>${W.nothing}</p>`}
${know.length ? `<h2>${W.know} (${know.length})</h2>${know.map(finding).join('\n')}` : ''}
${review.strengths.length ? `<h2>What already protects us</h2><ul>${review.strengths.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
${email && !own ? `<h2>Email to the sender</h2><p><b>Subject:</b> ${esc(email.subject)}</p><pre>${esc(email.body)}</pre>` : ''}
</body></html>`;
  }

  /* A document whose own notice says it was completed or signed came in already signed: there is nothing to decide on, so
     the hourly scan does not review it and it does not wait for a sign-off (Hemang, Dec 24, 2026: five such reviews were
     waiting). ops_scan.mjs and ops.js read the same rule. */
  const ARRIVED_SIGNED = /\bha(?:s|ve) been (?:fully )?(?:completed|signed|executed)\s*(?:\.|$)|^\s*(?:completed|signed)\s*:/i;
  const arrivedSigned = (name) => ARRIVED_SIGNED.test(str(name).trim());

  const rules = { arrivedSigned, RUBRIC, BANDS, SEVERITIES, LIMITS, streamReader, refusedLine, modelName, parseReview, scoreOf, docIndex, quoteFound, verify, bySeverity, picksOf, prevAsks, severityCounts, countWords, emailOf, exportHtml, modeOf, wordsFor, suggest, OUTCOME };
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

  /* Everything a review holds, in this tab's memory: nothing here is ever written to the browser's storage. A finished
     review is kept by the backend (keep()). versionOf: the document a new version is for, with our earlier asks.
     stored: a review opened from the history. sender: the Zoho contact picked as the sender, whose records may go
     with the document. */
  const S = { mode: 'theirs', allowed: null, running: false, review: null, raw: '', doc: '', notes: '', picks: new Set(), email: null, emailEdited: false, cut: false, stopped: false, ctl: null, left: null, meta: {},
    versionOf: null, asked: null, stored: null, saved: null, saveErr: '', senderZid: '', senderName: '', sendRecords: true, recordsFor: '', checked: false };

  const ident = () => { const u = root.CC_USER; return u && u.name && u.auth ? { user: str(u.name), auth: str(u.auth) } : null; };
  const headers = (id) => ({ 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth });

  /* ---------- the frame, built once ---------- */
  const NOTE_KEEP = 'Each finished review is kept in Reviewed documents below, with the document’s text, for everyone allowed Legal review. Nothing is deleted: a document can be archived and restored.';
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
        name: str(r.name).trim(), also: str(r.account).trim(), fill: str(r.account).trim(), zid: str(r.id),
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
    S.senderZid = r.zid || ''; S.senderName = str(r.name); S.sendRecords = true;
    drawRecords();
  });
  fOrg.i.addEventListener('input', () => { orgTyped = Boolean(fOrg.i.value.trim()); });
  /* a name typed over the one picked is somebody else: their records no longer go with the document */
  fFrom.i.addEventListener('input', () => { if (S.senderZid && fold(fFrom.i.value) !== fold(S.senderName)) { S.senderZid = ''; S.senderName = ''; drawRecords(); } });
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
    drawRecords();
  }
  notesW.append(notes);

  /* What we hold on the sender, for a login that holds all the data: their meetings, messages and notes (Ask Claude's
     own record of a person, ask.js personPack: never an email address or a phone number), for this review only. */
  const recW = el('label', 'cc-lg-records');
  const recBox = el('input'); recBox.type = 'checkbox'; recBox.id = 'lg-records';
  const recText = el('span');
  recW.append(recBox, recText);
  recW.hidden = true;
  recBox.addEventListener('change', () => { S.sendRecords = recBox.checked; });
  const canRecords = () => Boolean(S.senderZid) && (!root.CC_SCOPE || root.CC_SCOPE.full !== false) && Boolean(root.CC_ASK && typeof root.CC_ASK.personPack === 'function');
  function drawRecords() {
    const on = canRecords() && S.mode === 'theirs';
    recW.hidden = !on;
    if (!on) return;
    recBox.checked = S.sendRecords;
    recText.textContent = ` Send what we hold on ${S.senderName || 'them'} with the document: meetings, messages and notes on record, so the review knows the relationship. Used for this review only, never kept, and never quoted to them.`;
  }
  /* a new version of a document in the history */
  const verW = el('div', 'cc-lg-version');
  verW.hidden = true;
  verW.setAttribute('role', 'status');
  function drawVersion() {
    const v = S.versionOf;
    verW.hidden = !v;
    verW.replaceChildren();
    if (!v) return;
    const p = el('p');
    p.append(el('b', null, `New version of ${v.name || 'the document'}: version ${intF(v.n + 1)}.`), ` Paste or choose the updated document. ${v.prev.length ? `The review will say which of our ${intF(v.prev.length)} earlier ${v.prev.length === 1 ? 'ask' : 'asks'} this version took up, and it is kept as the next version.` : 'It is kept as the next version.'}`);
    verW.append(p, btn('cc-md-go', 'Cancel the new version', () => { S.versionOf = null; drawVersion(); }));
  }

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
  /* said before a document is pasted, as Ask Claude says it before a question is typed (ask.js, unpaid) */
  const owed = el('p', 'cc-lg-owed'); owed.hidden = true;

  const go = btn('cc-lg-go', 'Review the document', () => run());
  const stop = btn('cc-chip', 'Stop', () => { if (S.ctl) { S.stopped = true; S.ctl.abort(); } });
  stop.hidden = true;
  const clear = btn('cc-chip', 'Clear everything', () => wipe());
  const actions = el('div', 'cc-lg-actions');
  actions.append(go, stop, clear);
  const status = el('p', 'cc-lg-status');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  intro.append(verW, fields, notesW, recW, drop, text, count, owed, actions, status, el('p', 'cc-lg-sub', NOTE_KEEP), el('p', 'cc-lg-sub', 'A first-pass review, not legal advice. The text goes to Claude through the dashboard’s backend.'));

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
    const A = root.CC_ASK; const w = A && A.unpaid ? A.unpaid() : ''; owed.textContent = w ? w.replace('so Claude may not be able to answer. If that has been put right since, go ahead and ask.', 'so a review may not start. If that has been put right since, go ahead.') : ''; owed.hidden = !w;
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

  const storedHead = el('article', 'cc-card cc-lg-card cc-lg-stored');
  const verdict = el('article', 'cc-card cc-lg-card');
  const carriedCard = el('article', 'cc-card cc-lg-card cc-lg-carried');
  const list = el('article', 'cc-card cc-lg-card');
  const more = el('article', 'cc-card cc-lg-card');
  const good = el('article', 'cc-card cc-lg-card');
  const mail = el('article', 'cc-card cc-lg-card');
  result.append(storedHead, verdict, carriedCard, list, more, good, mail);
  result.hidden = true;
  storedHead.hidden = true;
  carriedCard.hidden = true;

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
    if (!live && S.refused) verdict.append(el('p', 'cc-lg-flag', `${refusedLine(S.refused.why)} What is shown is what had been written, and it is not the whole review.`));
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
      mail.replaceChildren(el('h2', null, 'Keep the review'), el('p', 'cc-lg-sub', 'This is our own document, so there is no email to a sender. Finished reviews are kept in Reviewed documents below; download one for a copy of your own.'), act0);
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

  /* what happened to our earlier asks, for a new version */
  function drawCarried(r, live) {
    const asked = S.stored ? null : S.versionOf || S.asked;
    const k = r.carried || [];
    carriedCard.hidden = !k.length && !(asked && asked.prev && asked.prev.length && !live && r.complete);
    if (carriedCard.hidden) return;
    carriedCard.replaceChildren(el('h2', null, 'Our asks on the version before'));
    if (!k.length) { carriedCard.append(el('p', 'cc-lg-sub', 'The review did not report on our earlier asks. Compare them by hand, or run the review again.')); return; }
    const n = (o) => k.filter((x) => x.outcome === o).length;
    carriedCard.append(el('p', 'cc-lg-sub', `${intF(n('accepted'))} accepted, ${intF(n('partly'))} partly accepted, ${intF(n('not'))} not taken up${n('unknown') ? `, ${intF(n('unknown'))} the review did not say` : ''}.`));
    const ul = el('ul', 'cc-lg-carry');
    k.forEach((x) => {
      const li = el('li', 'cc-lg-carry-' + x.outcome);
      li.append(el('span', 'cc-lg-outcome cc-lg-outcome-' + x.outcome, OUTCOME[x.outcome]), el('b', null, x.title));
      if (x.where && !/^not in the document\.?$/i.test(x.where)) li.append(el('span', 'cc-lg-clause', x.where));
      if (x.note) li.append(el('p', null, x.note));
      ul.append(li);
    });
    carriedCard.append(ul);
  }
  function draw(live) {
    result.hidden = !S.review;
    if (!S.review) { storedHead.hidden = true; carriedCard.hidden = true; return; }
    drawStoredHead();
    drawVerdict(S.review, live);
    drawCarried(S.review, live);
    drawFindings(S.review, live);
    drawEmail();
  }

  function busy(on) {
    S.running = on;
    go.hidden = on; stop.hidden = !on; clear.disabled = on;
    [text, notes, fName.i, fFrom.i, fOrg.i, pick, recBox, ...modeBtns].forEach((n) => { n.disabled = on; });
    if (on) { fFrom.close(); fOrg.close(); }
    meter();
  }

  function wipe() {
    if (S.running) return;
    S.review = null; S.raw = ''; S.doc = ''; S.notes = ''; S.picks = new Set(); S.email = null; S.emailEdited = false; S.cut = false; S.refused = null; S.stopped = false; S.meta = {};
    S.versionOf = null; S.stored = null; S.saved = null; S.saveErr = ''; S.senderZid = ''; S.senderName = ''; S.sendRecords = true; S.recordsFor = ''; S.asked = null;
    [text, notes, fName.i, fFrom.i, fOrg.i].forEach((n) => { n.value = ''; });
    orgTyped = false;
    fileNote.className = 'cc-lg-filenote';
    fileNote.textContent = 'or drop it here, or paste the text below. Scanned PDFs cannot be read.';
    [storedHead, verdict, carriedCard, list, more, good, mail].forEach((n) => n.replaceChildren());
    result.hidden = true;
    drawVersion(); drawRecords();
    say('Cleared from this screen. Reviews already kept stay in Reviewed documents.');
    meter();
  }

  /* ---------- the history: keep a finished review ---------- */
  const api = async (method, path, body) => {
    const id = ident();
    if (!id) { const e = new Error('Sign in with your own password to use Legal review.'); e.status = 401; throw e; }
    let res;
    try { res = await fetch(base() + path, { method, headers: headers(id), cache: 'no-store', body: body ? JSON.stringify(body) : undefined }); } catch (err) { const e = new Error('The dashboard’s backend could not be reached.'); e.status = 0; throw e; }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) { const e = new Error((j && j.error) || `The backend did not answer (HTTP ${res.status}).`); e.status = res.status; throw e; }
    return j;
  };
  async function keep() {
    if (!S.review || !S.review.complete || S.stored) return false;
    const sc = scoreOf(S.review.cats);
    const body = {
      name: S.meta.name, from: S.meta.from, org: S.meta.org, notes: S.notes, mode: S.meta.mode, text: S.doc, review: S.raw,
      score: sc.scored ? sc.total : null, band: sc.scored ? sc.label : null, counts: severityCounts(S.review),
    };
    if (S.asked && S.asked.id) body.doc_id = S.asked.id;
    try {
      const j = await api('POST', '/legal/save', body);
      S.saved = { doc_id: j.doc_id, n: j.n }; S.saveErr = '';
      loadHistory(true);
      return true;
    } catch (err) {
      S.saved = null; S.saveErr = (err && err.message) || 'It could not be kept.';
      return false;
    }
  }

  async function run() {
    const id = ident();
    if (!id) { say('Sign in with your own password to use Legal review.', 'bad'); return; }
    const doc = text.value.replace(/\r\n?/g, '\n').trim();
    if (doc.length < LIMITS.minText) { say('Paste the whole document: that is too short to review.', 'bad'); return; }
    if (doc.length > LIMITS.maxText) { say('The document is too long for one review. Split it in two.', 'bad'); return; }
    S.review = null; S.raw = ''; S.doc = doc; S.notes = notes.value.trim(); S.picks = new Set(); S.email = null; S.emailEdited = false; S.cut = false; S.refused = null; S.stopped = false; S.meta = metaNow();
    S.stored = null; S.saved = null; S.saveErr = '';
    /* the document this is a new version of, with our asks on the version before, fixed for this run */
    S.asked = S.versionOf ? { id: S.versionOf.id, n: S.versionOf.n, prev: S.versionOf.prev.slice() } : null;
    S.ctl = new AbortController();
    busy(true);
    result.hidden = true;
    let records = '';
    S.recordsFor = '';
    if (S.mode === 'theirs' && S.sendRecords && canRecords()) {
      say(`Gathering what we hold on ${S.senderName}…`);
      try { const pack = await root.CC_ASK.personPack(S.senderZid, 58000); records = pack && pack.text ? str(pack.text) : ''; } catch (err) { records = ''; }
      if (records) S.recordsFor = S.senderName;
    }
    say(`Sending the document to Claude${S.recordsFor ? `, with what we hold on ${S.recordsFor}` : ''}…`);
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
      const ask = { mode: S.meta.mode, text: doc, name: S.meta.name, from: S.meta.from, org: S.meta.org, notes: S.notes };
      if (S.asked && S.asked.prev.length) ask.prev = S.asked.prev;
      if (records) ask.records = records;
      const res = await fetch(base() + '/legal', { method: 'POST', headers: headers(id), cache: 'no-store', signal: S.ctl.signal, body: JSON.stringify(ask) });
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
    S.raw = reader.text;
    S.review = verify(parseReview(reader.text), S.doc);
    S.cut = reader.stop === 'max_tokens' && !S.review.complete;
    S.refused = reader.stop === 'refusal' ? { why: reader.why } : null;
    const got = S.review.findings.length || [...S.review.cats.keys()].length;
    busy(false);
    if (!got) {
      S.review = null;
      result.hidden = true;
      say(failed || (S.stopped ? 'Stopped before anything was written.' : S.refused ? `${refusedLine(S.refused.why)} There is no review to show.` : 'Claude did not return a review this time. Try again.'), 'bad');
      return;
    }
    S.picks = picksOf(S.review);
    buildEmail();
    draw(false);
    const unchecked = S.review.findings.filter((f) => f.found === false).length;
    const left = S.left && Number.isFinite(S.left.used) ? ` Review ${intF(S.left.used)} of ${intF(S.left.limit)} for you today.` : '';
    const by = S.left && S.left.fell ? ` Written by ${modelName(S.left.model)}: this Claude account cannot use ${modelName(S.left.fell)} yet. Tell Hemang.` : '';
    const head = failed ? `${failed} What had been written is shown below.` : S.refused ? `${refusedLine(S.refused.why)} What had been written is shown below.` : `Review finished: ${intF(S.review.findings.length)} ${S.review.findings.length === 1 ? 'finding' : 'findings'}.${unchecked ? ` ${intF(unchecked)} ${unchecked === 1 ? 'quote was' : 'quotes were'} not found word for word and ${unchecked === 1 ? 'is' : 'are'} marked.` : ''}${left}${by}`;
    say(head, failed || S.refused ? 'bad' : unchecked || by ? 'warn' : 'ok');
    verdict.scrollIntoView({ block: 'start', behavior: root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    /* a finished review goes into the history; a review cut short is shown but not kept */
    if (S.review.complete) {
      const kept = await keep();
      if (kept) { const asked = S.asked; S.versionOf = null; drawVersion(); say(`${head} Kept in Reviewed documents${asked ? ` as version ${intF(S.saved.n)}` : ''}.`, failed ? 'bad' : unchecked ? 'warn' : 'ok'); }
      else say(`${head} It could not be kept in Reviewed documents: ${S.saveErr} Download it to keep a copy, or try keeping it again.`, 'bad');
      drawStoredHead();
    } else if (!failed) say(`${head} It stopped before the end, so it is not kept in Reviewed documents; download it to keep what was written.`, 'warn');
  }

  /* ---------- the history: the list ---------- */
  const H = { ok: false, docs: [], err: '', at: 0, p: null, again: false, view: '', q: '', busy: 0, flash: '' };
  const tellOps = () => { try { document.dispatchEvent(new CustomEvent('cc-legal-history')); } catch (err) { /* an old browser */ } };
  /* A forced load asked for while one is under way (a save or a sign-off just now) runs again once that one ends, so the
     list never stops at what it held before the change. */
  function loadHistory(force) {
    if (!S.allowed) return Promise.resolve();
    if (H.p) { if (force) H.again = true; return H.p; }
    if (!force && H.at && Date.now() - H.at < 2 * 60000) return Promise.resolve();
    H.again = false;
    H.p = api('GET', '/legal/history').then((j) => { H.docs = Array.isArray(j.docs) ? j.docs : []; H.ok = true; H.err = ''; })
      .catch((err) => { H.ok = false; H.err = (err && err.message) || 'The history did not load.'; })
      .then(() => { H.at = Date.now(); H.p = null; drawHistory(); tellOps(); })
      .then(() => (H.again ? loadHistory(true) : undefined));
    return H.p;
  }
  const cameSigned = (d) => d.source === 'auto' && arrivedSigned(d.name);
  const VIEWS = [
    ['waiting', 'Waiting for sign-off', (d) => !d.archived_at && !d.reviewed_at && !cameSigned(d)],
    ['signed', 'Already signed when it came in', (d) => !d.archived_at && !d.reviewed_at && cameSigned(d)],
    ['reviewed', 'Reviewed', (d) => !d.archived_at && Boolean(d.reviewed_at)],
    ['archived', 'Archived', (d) => Boolean(d.archived_at)],
  ];
  /* Central time; the year only when it is not this year, as on the rest of the page */
  const dateF = (iso) => {
    const ms = Date.parse(str(iso));
    if (!Number.isFinite(ms)) return '';
    const yr = (t) => new Intl.DateTimeFormat('en-US', { timeZone: CT, year: 'numeric' }).format(new Date(t));
    return new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', ...(yr(ms) === yr(Date.now()) ? {} : { year: 'numeric' }) }).format(new Date(ms));
  };
  const hist = el('article', 'cc-card cc-lg-card cc-lg-hist');
  hist.id = 'lg-history';
  hist.hidden = true;
  mount.append(hist);
  async function docAction(d, action) {
    H.busy = d.id; H.flash = ''; drawHistory();
    try {
      await api('POST', `/legal/doc/${action}`, { id: d.id });
      H.flash = { archive: `Archived ${d.name || 'the document'}. Restore it from Archived.`, restore: `Restored ${d.name || 'the document'}.`, signoff: `Signed off ${d.name || 'the review'}.`, reopen: `Put ${d.name || 'the review'} back to wait for sign-off.` }[action] || '';
      if (S.stored && S.stored.doc.id === d.id) await openStored(d.id, S.stored.n, true);
    } catch (err) { H.flash = (err && err.message) || 'That did not go through.'; }
    H.busy = 0;
    await loadHistory(true);
  }
  function drawHistory() {
    hist.hidden = !S.allowed;
    if (!S.allowed) return;
    hist.replaceChildren(el('h2', null, 'Reviewed documents'));
    hist.append(el('p', 'cc-lg-sub', 'Every finished review, kept with the document’s text and each new version, for everyone allowed Legal review. Agreements that come in by email are reviewed on their own every hour and wait here until a person signs them off; one that comes in already signed is left alone.'));
    if (!H.ok) { hist.append(el('p', 'cc-lg-sub', H.p || !H.at ? 'Loading the history…' : H.err)); return; }
    const count = (f) => H.docs.filter(f).length;
    if (!H.view) H.view = count(VIEWS[0][2]) ? 'waiting' : 'reviewed';
    const bar = el('div', 'cc-lg-chips');
    bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Which documents');
    VIEWS.forEach(([k, label, f]) => { if (k === 'signed' && !count(f) && H.view !== k) return; const b = btn('cc-chip', `${label} (${intF(count(f))})`, () => { H.view = k; drawHistory(); }); b.setAttribute('aria-pressed', String(H.view === k)); bar.append(b); });
    const q = el('input', 'cc-lg-input cc-lg-hsearch');
    q.type = 'search'; q.placeholder = 'Find by name or company'; q.value = H.q; q.setAttribute('aria-label', 'Find a reviewed document');
    q.addEventListener('input', () => { H.q = q.value; drawRows(); });
    bar.append(q);
    hist.append(bar);
    const box = el('div', 'cc-lg-hbox');
    hist.append(box);
    if (H.flash) hist.append(el('p', 'cc-lg-status', H.flash));
    function drawRows() {
      const pickView = VIEWS.find((v) => v[0] === H.view)[2];
      const qq = fold(H.q);
      const rows = H.docs.filter(pickView).filter((d) => !qq || fold(`${d.name} ${d.from} ${d.org}`).includes(qq));
      box.replaceChildren();
      if (!rows.length) { box.append(el('p', 'cc-lg-sub', qq ? 'Nothing matches.' : H.view === 'waiting' ? 'Nothing waits for sign-off.' : H.view === 'signed' ? 'Nothing here.' : H.view === 'archived' ? 'Nothing is archived.' : 'No review has been kept yet.')); return; }
      const wrap = el('div', 'cc-b2-wrap');
      const t = el('table', 'cc-tbl cc-lg-htbl');
      t.setAttribute('aria-label', 'Reviewed documents');
      const hr = el('tr');
      ['Document', 'From', 'Versions', 'Score', 'Findings', 'Updated', ''].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
      const th = el('thead'); th.append(hr); t.append(th);
      const tb = el('tbody');
      rows.forEach((d) => {
        const tr = el('tr');
        const nm = el('td');
        nm.append(el('b', null, d.name || 'Untitled document'));
        nm.append(el('small', null, d.source === 'auto' ? `Came in by email${d.received_at ? ' on ' + dateF(d.received_at) : ''}; reviewed on its own${d.reviewed_by ? `, signed off by ${d.reviewed_by}` : ''}` : `${d.mode === 'ours' ? 'Our own document' : 'Sent to us'}; kept by ${d.created_by}${d.reviewed_by && d.reviewed_by !== d.created_by ? `, signed off by ${d.reviewed_by}` : ''}`));
        if (d.archived_at) nm.append(el('small', null, `Archived by ${d.archived_by} on ${dateF(d.archived_at)}`));
        const from = el('td', null, [d.from, d.org].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') || '—');
        const c = d.counts || {};
        const sev = [['critical', c.critical], ['high', c.high], ['medium', c.medium], ['low', c.low]].filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ');
        const acts = el('td', 'cc-lg-hacts');
        const wait = H.busy === d.id;
        acts.append(btn('cc-chip', 'Open', () => openStored(d.id)));
        if (!d.archived_at) {
          if (!d.reviewed_at && !cameSigned(d)) acts.append(btn('cc-chip', wait ? 'Saving…' : 'Sign off', () => docAction(d, 'signoff')));
          acts.append(btn('cc-md-go', 'New version', () => startVersion(d.id)));
          acts.append(btn('cc-md-go', wait ? 'Saving…' : 'Archive', () => docAction(d, 'archive')));
          if (d.reviewed_at) acts.append(btn('cc-md-go', 'Reopen', () => docAction(d, 'reopen')));
        } else acts.append(btn('cc-md-go', wait ? 'Saving…' : 'Restore', () => docAction(d, 'restore')));
        tr.append(nm, from, el('td', 'cc-lg-num', intF(d.versions || d.latest || 1)), el('td', 'cc-lg-num', d.score == null ? 'Not scored' : `${d.score}/100`), el('td', null, sev || 'None'), el('td', null, dateF(d.updated_at)), acts);
        tb.append(tr);
      });
      t.append(tb); wrap.append(t); box.append(wrap);
    }
    drawRows();
  }

  /* ---------- the history: one stored review ---------- */
  async function openStored(id, n, quiet) {
    if (S.running) return;
    if (!quiet) say('Opening the stored review…');
    let j;
    try { j = await api('GET', `/legal/doc?id=${encodeURIComponent(id)}`); } catch (err) { say((err && err.message) || 'That review could not be opened.', 'bad'); return; }
    const vs = Array.isArray(j.versions) ? j.versions : [];
    const v = vs.find((x) => x.n === n) || vs[vs.length - 1];
    if (!v) { say('That document has no stored version.', 'bad'); return; }
    S.stored = { doc: j.doc, versions: vs, n: v.n };
    S.asked = null;
    S.raw = v.review; S.doc = v.text; S.notes = v.notes;
    S.review = verify(parseReview(v.review), v.text);
    S.meta = { mode: modeOf(j.doc.mode), name: v.name || j.doc.name, from: v.from, org: v.org, by: v.source === 'auto' ? '' : v.created_by, when: dateF(v.created_at) };
    S.picks = picksOf(S.review); S.cut = false; S.refused = null; S.stopped = false; S.saved = null; S.saveErr = '';
    buildEmail();
    draw(false);
    if (!quiet) { say(''); storedHead.scrollIntoView({ block: 'start', behavior: root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  }
  function drawStoredHead() {
    const st = S.stored;
    storedHead.hidden = !st && !S.saved && !S.saveErr;
    storedHead.replaceChildren();
    if (!st) {
      if (S.saved) storedHead.append(el('p', 'cc-lg-sub', `Kept in Reviewed documents${S.saved.n > 1 ? ` as version ${intF(S.saved.n)}` : ''}.`));
      else if (S.saveErr) { storedHead.append(el('p', 'cc-lg-flag', `Not kept in Reviewed documents: ${S.saveErr}`)); storedHead.append(btn('cc-chip', 'Try keeping it again', async () => { await keep(); drawStoredHead(); })); }
      return;
    }
    const d = st.doc;
    const v = st.versions.find((x) => x.n === st.n);
    storedHead.append(el('h2', null, `Stored review: ${S.meta.name || 'document'}`));
    storedHead.append(el('p', 'cc-lg-sub', `Version ${intF(st.n)} of ${intF(st.versions.length)}, ${v.source === 'auto' ? `reviewed on its own when it came in${d.received_at ? ' on ' + dateF(d.received_at) : ''}` : `reviewed by ${v.created_by} on ${dateF(v.created_at)}`}. ${d.archived_at ? `Archived by ${d.archived_by} on ${dateF(d.archived_at)}.` : d.reviewed_at ? `Signed off by ${d.reviewed_by} on ${dateF(d.reviewed_at)}.` : 'Waiting for a person to sign it off.'}`));
    if (st.versions.length > 1) {
      const bar = el('div', 'cc-lg-chips');
      bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Which version');
      st.versions.forEach((x) => { const b = btn('cc-chip', `Version ${x.n}, ${dateF(x.created_at)}${x.score == null ? '' : ', ' + x.score + '/100'}`, () => openStored(d.id, x.n, true)); b.setAttribute('aria-pressed', String(x.n === st.n)); bar.append(b); });
      storedHead.append(bar);
    }
    const acts = el('div', 'cc-lg-actions');
    if (!d.archived_at && !d.reviewed_at) acts.append(btn('cc-lg-go', 'Sign off the review', () => docAction(d, 'signoff')));
    if (!d.archived_at) acts.append(btn('cc-chip', 'Upload a new version', () => startVersion(d.id)));
    acts.append(btn('cc-chip', 'Close', () => { S.stored = null; S.review = null; draw(false); }));
    storedHead.append(acts);
    if (v.notes) storedHead.append(el('p', 'cc-lg-sub', `Notes given with it: ${v.notes}`));
  }
  async function startVersion(id) {
    if (S.running) return;
    let j;
    try { j = await api('GET', `/legal/doc?id=${encodeURIComponent(id)}`); } catch (err) { say((err && err.message) || 'That document could not be opened.', 'bad'); return; }
    const vs = Array.isArray(j.versions) ? j.versions : [];
    const last = vs[vs.length - 1];
    if (!last) return;
    const prev = prevAsks(parseReview(last.review));
    S.versionOf = { id: j.doc.id, name: last.name || j.doc.name, n: last.n, prev };
    setMode(j.doc.mode);
    fName.i.value = str(last.name || j.doc.name).slice(0, LIMITS.name);
    fFrom.i.value = str(last.from).slice(0, LIMITS.from);
    fOrg.i.value = str(last.org).slice(0, LIMITS.org);
    orgTyped = Boolean(fOrg.i.value);
    notes.value = str(last.notes).slice(0, LIMITS.notes);
    S.senderZid = ''; S.senderName = ''; drawRecords();
    text.value = '';
    S.stored = null; S.review = null; S.saved = null; S.saveErr = ''; draw(false);
    drawVersion();
    meter();
    say('');
    intro.scrollIntoView({ block: 'start', behavior: root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    text.focus();
  }

  /* ---------- who may see it ---------- */
  let asked = '';
  async function check() {
    const id = ident();
    const key = id ? id.user : '';
    if (key === asked) return;
    asked = key;
    let ok = false;
    let done = false;
    if (id) {
      try {
        const res = await fetch(base() + '/me', { headers: headers(id), cache: 'no-store' });
        const j = await res.json();
        ok = Boolean(res.ok && j && j.ok && j.can_legal);
        done = Boolean(res.ok);
      } catch (err) { ok = false; asked = ''; }
    }
    S.allowed = ok;
    /* asked and answered for a signed-in person: only then does My day say Legal review is not on for them */
    S.checked = done;
    if (tab) tab.hidden = !ok;
    intro.hidden = !ok;
    closed.hidden = ok;
    if (!ok) { result.hidden = true; H.ok = false; H.docs = []; }
    drawHistory();
    drawRecords();
    if (ok) loadHistory(false); else tellOps();
    meter();
  }
  /* for My day (ops.js): the reviews waiting for sign-off, and a way to open one */
  root.CC_LEGAL_PAGE = {
    history: () => ({ ok: H.ok, allowed: S.allowed, checked: S.checked, docs: H.docs, err: H.at && !H.ok ? H.err : '', loading: Boolean(H.p) }),
    load: (force) => loadHistory(force),
    openDoc: (id) => { if (tab && !tab.hidden) tab.click(); openStored(id); },
  };
  document.addEventListener('cc-signin', () => { setTimeout(check, 0); });
  setMode('theirs');
  check();
  let tries = 0;
  const again = setInterval(() => { tries += 1; if (S.allowed || tries > 20) { clearInterval(again); return; } check(); }, 1500);
  meter();
}(typeof window !== 'undefined' ? window : null));
