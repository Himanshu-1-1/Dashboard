/* Campaign Command Center demo, last script on the page. It frames the live dashboard as a demo:
   - a line saying the data is made up and the button to book a walkthrough, in the header where the team reads how
     fresh its data is and has its own buttons, so the page begins where the team's does;
   - generic names for the tools behind the data (CRM, professional network, messaging app, call recorder, mailbox,
     AI) and a made-up team, applied to what the page shows, never to the data;
   - tabs that show the most are open; a few are locked behind a card that explains them; two that only make sense
     for the team that built it are hidden;
   - links that would leave the page (the CRM, profiles, files) explain instead;
   - the explanations of how each figure is worked out are taken off the page: a visitor sees what the dashboard
     says, and the method stays with the full build;
   - the AI assistant answers the suggested questions from the page's own data, with no model behind it. */
(function () {
  'use strict';
  const BOOK_URL = 'https://techtranspire.zohobookings.com/#/4733816000000230048';
  const FIRM = 'True Lean Solutions';
  const DEMO_FIRM = 'Brightwater Technology';
  /* The demo is called what the dashboard is called, read off the page: a new name is changed in site/index.html alone
     (Hemang, Dec 29, 2026: "completely similar to the UI that we have (the only change being the data and what they can see)"). */
  const NAME = ((document.querySelector('.cc-head h1') || {}).textContent || '').trim() || 'Command Center';
  /* Tabs: open, locked behind a card, or hidden. Everything not named here is open. */
  /* On the live dashboard (a demo login, site/index.html startDemo) the page's own code and words are the real ones,
     so what the standalone build changes before it ships is done here on screen instead: the team's names, the
     written rules, the campaigns that are not part of the demo. LIVE.tabs is the tabs the login was given on the
     Logins screen: those are open, every other tab shows as locked. */
  const LIVE = window.__DEMO_LIVE__ && typeof window.__DEMO_LIVE__ === 'object' ? window.__DEMO_LIVE__ : null;
  const HIDDEN = new Set(['mc', 'bb']);
  const LOCKED = {
    acct: { title: 'Accounting', what: 'Invoices to raise each month from signed work and logged hours, payroll matched to the time clock, and a month-end checklist your accountant ticks off.' },
    cos: { title: 'AI assistant history', what: 'Every email, message, call and calendar entry with a contact in one searchable history, with the commitments your team made along the way.' },
    legal: { title: 'Legal review', what: 'An agreement scored in minutes, with what is risky, what to ask for and the words to ask for it in, and a history of every agreement with who has to sign next.' },
    ws: { title: 'Wishes', what: 'Who to send a holiday or birthday wish to, in order, each message already written from the last conversation with that person.' },
    gaps: { title: 'Sales process', what: 'Each campaign as one line from first touch to a closed deal: the stage holding it back, what to do about it with sourced guidance, and your recorded calls checked against a rubric.' },
  };
  /* What each tab is, for the card a locked one shows. */
  const WHAT = {
    myday: 'One person’s day in one list: the meetings today, the replies owed, who to message next and what to fix in the CRM.',
    overview: 'Every campaign at a glance: the funnel, the backlog and what needs attention this week.',
    today: 'The partner campaign worked day by day: who to follow up with and in what order, meetings against target, and how partners move from first contact to signed.',
    res: 'Everyone your team is connected to, searchable by skill, place and how well you know them.',
    pt: 'One page per partner firm: what they told you, what you recorded, and every call, email and deal with them.',
    qa: 'A read-only audit of the CRM: duplicates with a merge plan, gaps by severity and a fix list to download.',
    mn: 'Each teammate’s professional network, graded for who could become a partner and why.',
    fn: 'The people your team vouches for: who to reconnect with, what is owed to whom, and who introduced whom.',
    ref: 'Referral partners and the client work each one brought, with a view to share on a call with the partner.',
    icp: 'Target accounts: who to ask for a meeting, with the reason and an opening line for each.',
    wi: 'Every warm path into a target account your records support, strongest first.',
    deals: 'Every deal by stage, age and kind, with the path to the quarter’s target.',
    pipeline: 'The whole pipeline in one table.',
  };
  const locksFromLogin = () => {
    if (!LIVE || !Array.isArray(LIVE.tabs)) return;
    const open = new Set(LIVE.tabs);
    document.querySelectorAll('.cc-tab[data-tab]').forEach((b) => {
      const id = b.dataset.tab;
      if (HIDDEN.has(id) || LOCKED[id] || open.has(id)) return;
      LOCKED[id] = { title: (b.textContent || id).replace(/🔒/g, '').trim(), what: WHAT[id] || 'Part of the full dashboard.' };
    });
  };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  /* ---------------------------------------------------------------- the words on the page */
  /* The team's first names are already made up by the time this file is built (demo/build.mjs swaps them in the code
     and the data alike); what is left for the page is the firm's own name. */
  const TEAM_NAMES = [
    [/\s*Medical Courier['’]s backlog is on its own tab\./g, ''], [/\bMedical Courier\b/g, 'Field pilot'], [/\bBox ?Byte\b/g, 'Outreach partner'],
    [/Akhani LLC/g, 'Brightwater LLC'], [/\bAkhani\b/g, 'Hale'],
    [/\bTech ?Transpire\b/g, 'Brightwater'], [/True Lean Solutions/g, DEMO_FIRM], [/\bTT\/TLS\b/g, 'Brightwater'], [/\bTLS\b/g, 'Brightwater'],
    [/\s*Targets come from the 2026 campaign tracking sheets; the pace line assumes the campaigns run Aug 17 to Dec 18, 2026\./g, ''],
    [/May 2026 - 100 B2B/g, 'B2B partners'],
  ];
  /* On the live dashboard the made-up team's first names are swapped here (LIVE.names, from demo/names.mjs): as
     written, and in lower case for the four the page also prints that way. */
  if (LIVE && Array.isArray(LIVE.names)) {
    LIVE.names.forEach(([from, to], i) => {
      if (!/^[A-Z][a-z]+$/.test(String(from)) || !/^[A-Z][a-z]+$/.test(String(to))) return;
      TEAM_NAMES.push([new RegExp('\\b' + from + '\\b', 'g'), to]);
      if (i < 4) TEAM_NAMES.push([new RegExp('\\b' + from.toLowerCase() + '\\b', 'g'), to.toLowerCase()]);
    });
  }
  /* A prospect's own look (Hemang, Dec 16, 2026; backend/brand.js): when a manager has set this demo login's logo,
     company name and accent color, the made-up firm carries their name, their logo sits in the header and the
     accent marks the top bar, the open tab and the main buttons. Every person and company in the data stays made
     up, and the banner still says whose demo this is and who built it. Green, red and amber keep their meaning. */
  const BRAND = LIVE && LIVE.brand && typeof LIVE.brand === 'object' ? LIVE.brand : null;
  const brandName = BRAND ? String(BRAND.name || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  if (brandName) TEAM_NAMES.push([/\bBrightwater(?: Technology| LLC)?\b/g, () => brandName]);
  /* Dollar figures are hidden (Hemang, Dec 16, 2026): every amount on the page shows as a mask, whatever it is. */
  const MONEY = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmMbB]\b|thousand|million))?/g;
  const MASK = '$•••';
  /* Tool names become what they are. The replacement is capitalized at the start of a sentence or label. */
  const TOOLS = [
    [/Zoho Sign\b/g, 'e-signature'], [/Zoho Bookings\b/g, 'booking page'], [/Zoho CRM\b/g, 'CRM'],
    [/\b(in|to|from|on|into|with|of|by|for|at) Zoho\b/g, (m, p) => p + ' the CRM'], [/\bZoho\b/g, 'CRM'],
    [/\b(on|from|via|in|through|with) LinkedIn\b/g, (m, p) => p + ' the professional network'], [/\bLinkedIn\b/g, 'professional network'],
    [/\b(on|from|via|in|through|with) WhatsApp\b/g, (m, p) => p + ' the messaging app'], [/\bWhatsApp\b/g, 'messaging app'],
    [/\bFireflies\b/g, 'call recorder'], [/\bOutlook\b/g, 'mailbox'], [/\bTelegram\b/g, 'team chat'],
    [/\bChief of Staff\b/g, 'AI assistant'], [/\bClaude\b/g, 'AI'], [/\bTimeStation\b/g, 'time clock'], [/\bJira\b/g, 'issue tracker'],
  ];
  const KEEP_UPPER = /^(CRM|AI)/;
  const startOfSentence = (text, at) => { const before = text.slice(0, at).replace(/\s+$/, ''); return !before || /[.!?:•·(—\n]$/.test(before); };
  const swap = (text) => {
    if (!text || !/[A-Z$]|mack|shruti|hemang|himanshu/.test(text)) return text;
    let out = text;
    if (out.indexOf('$') >= 0) out = out.replace(MONEY, MASK);
    if (!/[A-Za-z]/.test(out)) return out;
    TEAM_NAMES.forEach(([re, to]) => { out = out.replace(re, to); });
    TOOLS.forEach(([re, to]) => {
      out = out.replace(re, (...a) => {
        const at = a[a.length - 2];
        let r = typeof to === 'function' ? to(...a) : to;
        if (startOfSentence(a[a.length - 1], at) && !KEEP_UPPER.test(r)) r = r.charAt(0).toUpperCase() + r.slice(1);
        return r;
      });
    });
    return out;
  };
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT']);
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  const keep = (n) => n && n.closest && n.closest('[data-demo-keep]');
  const fixNode = (root) => {
    if (!root) return;
    if (root.nodeType === 3) { const p = root.parentElement; if (p && !SKIP.has(p.tagName) && !keep(p)) { const v = swap(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; } return; }
    if (root.nodeType !== 1 || SKIP.has(root.tagName) || keep(root)) return;
    ATTRS.forEach((a) => { const v = root.getAttribute(a); if (v) { const w = swap(v); if (w !== v) root.setAttribute(a, w); } });
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 1 && (SKIP.has(n.tagName) || n.hasAttribute('data-demo-keep')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let n = walk.nextNode();
    while (n) {
      if (n.nodeType === 3) { const v = swap(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
      else ATTRS.forEach((a) => { const v = n.getAttribute(a); if (v) { const w = swap(v); if (w !== v) n.setAttribute(a, w); } });
      n = walk.nextNode();
    }
  };
  /* The method stays with the full build: folds titled "How this is worked out" and the like, and the small info
     buttons that open the same kind of note, are emptied and hidden. Notes that say what a number is stay. */
  const METHOD = /^(how (this|these|the|each|a|paths|logins|it)\b|where these come from)/i;
  const hushOne = (d) => {
    if (d.dataset.demoCut != null) return;
    const s = d.querySelector(':scope > summary');
    if (!s || !METHOD.test((s.textContent || '').trim())) return;
    d.dataset.demoCut = '';
    d.replaceChildren();
  };
  /* A long note under a card is the method written out (what counts, from where, with which limits); a short one is
     a status line and stays. A note the page later fills with something short comes back. */
  const NOTE_CLASS = /^cc-[a-z0-9]+-(note|mfoot|foot|zhelp|bm)$/;
  const NOTE_SEL = '[class*="-note"],[class*="-mfoot"],[class*="-foot"],[class*="-zhelp"],[class*="-bm"]';
  const NOTE_MIN = 200;
  const isNote = (n) => n.classList && [...n.classList].some((c) => NOTE_CLASS.test(c));
  const noteOne = (n) => {
    if (!isNote(n) || n.querySelector('table, textarea, input, select')) return;
    const len = (n.textContent || '').trim().length;
    if (len >= NOTE_MIN) { n.dataset.demoCut = ''; n.replaceChildren(); }
    else if (len && n.dataset.demoCut != null) delete n.dataset.demoCut;
  };
  /* The written rules, the help card that names examples, and the card of a campaign the demo does not have: the
     standalone build cuts these before it ships; on the live dashboard they are emptied here. */
  const CUT_SEL = '#definitions, #ref-howto, details.cc-wi-how, #ov-mc, .cc-b2-train';
  const DOC_SEL = 'a[href*="docs.google.com"], a[href*="drive.google.com"]';
  const cutOne = (n) => { if (n.dataset.demoCut == null) { n.dataset.demoCut = ''; n.replaceChildren(); } };
  const hush = (root) => {
    if (!root || root.nodeType !== 1 || keep(root)) return;
    if (LIVE) {
      if (root.matches(CUT_SEL)) cutOne(root);
      root.querySelectorAll(CUT_SEL).forEach(cutOne);
      /* links to the team's own guides and folders point nowhere real; a click explains instead (OUT, below) */
      (root.matches(DOC_SEL) ? [root] : []).concat([...root.querySelectorAll(DOC_SEL)]).forEach((a) => a.setAttribute('href', 'https://drive.example/guide'));
    }
    if (root.tagName === 'DETAILS') hushOne(root);
    root.querySelectorAll('details').forEach(hushOne);
    const panels = root.matches('.cc-ft-info') ? [root] : [...root.querySelectorAll('.cc-ft-info')];
    panels.forEach((p) => { if (p.dataset.demoCut == null) { p.dataset.demoCut = ''; p.replaceChildren(); } });
    const up = root.closest(NOTE_SEL);
    if (up) noteOne(up);
    root.querySelectorAll(NOTE_SEL).forEach(noteOne);
  };
  /* Applied just before the browser paints, after the page's own scripts have read their headings. */
  let pending = new Set();
  let frame = 0;
  const flush = () => { frame = 0; const list = [...pending]; pending = new Set(); list.forEach((n) => { if (n.isConnected) { hush(n.nodeType === 3 ? n.parentElement : n); fixNode(n); } }); };
  const queue = (n) => { pending.add(n); if (!frame) frame = requestAnimationFrame(flush); };
  new MutationObserver((muts) => {
    muts.forEach((m) => {
      if (m.type === 'characterData') queue(m.target);
      else if (m.type === 'attributes') queue(m.target);
      else m.addedNodes.forEach(queue);
    });
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  document.title = NAME + ' · Demo';

  /* ---------------------------------------------------------------- banner, toast and the walkthrough card */
  /* What a prospect did that the team wants to know (the activity log, for a demo login on the live dashboard): the
     label only, never anything typed. */
  const noted = (label, tab) => { try { if (LIVE && window.CC_ACTIVITY && typeof window.CC_ACTIVITY.note === 'function') window.CC_ACTIVITY.note(label, tab || undefined, 'Demo'); } catch (err) { /* the tally is best effort */ } };
  const book = (cls, label) => { const a = el('a', cls, label || 'Book a 20-minute walkthrough'); a.href = BOOK_URL; a.target = '_blank'; a.rel = 'noopener'; a.dataset.demoBook = ''; a.addEventListener('click', () => noted('Pressed Book a walkthrough')); return a; };
  const banner = el('div', 'cc-demo-banner');
  banner.dataset.demoKeep = '';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'About this demo');
  const bannerText = el('p', 'cc-demo-banner-text');
  const saysDemo = () => [el('b', null, brandName ? `Demo for ${brandName}, by ${FIRM}.` : `Demo by ${FIRM}.`), document.createTextNode(' Every person, company and message here is made up.')];
  bannerText.append(...saysDemo());
  banner.append(bannerText, book('cc-demo-cta', 'Book a walkthrough'));
  /* the same two things in the header, from 1,200 px up: demo.css shows one or the other */
  const note = el('span', 'cc-demo-note'); note.dataset.demoKeep = ''; note.append(...saysDemo());
  const rights = el('p', 'cc-demo-rights', '© ' + new Date().getFullYear() + ' Akhani LLC d/b/a ' + FIRM + '. All rights reserved. This demo is for evaluation only; no license is granted to copy its design, workflows or code.');
  rights.dataset.demoKeep = '';
  const toastBox = el('div', 'cc-demo-toast');
  toastBox.dataset.demoKeep = '';
  toastBox.setAttribute('role', 'status');
  toastBox.setAttribute('aria-live', 'polite');
  let toastT = 0;
  const toast = (text) => { toastBox.textContent = text; toastBox.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastBox.classList.remove('on'), 4200); };
  document.addEventListener('cc-demo-toast', (e) => toast(e.detail && e.detail.text));
  const dlg = el('dialog', 'cc-demo-dlg');
  dlg.dataset.demoKeep = '';
  const card = (title, body) => {
    dlg.replaceChildren();
    const f = el('div', 'cc-demo-dlg-card');
    f.append(el('h2', null, title || 'See this on your own pipeline'), el('p', null, body || ''), el('p', 'cc-demo-dlg-firm', 'To see the full potential of this dashboard, contact ' + FIRM + '. We build it for your sales team, on your CRM and your channels.'));
    const row = el('div', 'cc-demo-dlg-row');
    const close = el('button', 'cc-demo-ghost', 'Keep exploring');
    close.type = 'button';
    close.addEventListener('click', () => dlg.close());
    row.append(book('cc-demo-cta'), close);
    f.append(row);
    dlg.append(f);
    if (!dlg.open) dlg.showModal();
  };
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  /* ---------------------------------------------------------------- tabs: open, locked, hidden */
  const wrapTabOk = () => {
    const base = window.CC_TAB_OK;
    window.CC_TAB_OK = (id) => !HIDDEN.has(id) && (Boolean(LOCKED[id]) || (typeof base === 'function' ? base(id) : true));
  };
  wrapTabOk();
  const lockTabs = () => {
    locksFromLogin();
    document.querySelectorAll('.cc-tab[data-tab]').forEach((b) => {
      const id = b.dataset.tab;
      if (HIDDEN.has(id)) b.hidden = true;
      else if (LOCKED[id] && !b.dataset.stay) {
        /* a tab the page shows only to those with the right to it (Legal review asks the backend first) keeps its place in the menu */
        b.dataset.stay = ''; b.hidden = false;
        new MutationObserver(() => { if (b.hidden) b.hidden = false; }).observe(b, { attributes: true, attributeFilter: ['hidden'] });
      }
      if (LOCKED[id] && !b.querySelector('.cc-demo-lock')) {
        const l = el('span', 'cc-demo-lock'); l.setAttribute('aria-hidden', 'true'); l.textContent = '🔒';
        b.append(l);
        b.dataset.locked = ''; /* a section opens on a tab that isn't (site/index.html, Tabs) */
        b.title = 'Locked in the demo: ' + LOCKED[id].what;
        b.addEventListener('click', () => noted('Opened a locked tab: ' + LOCKED[id].title, id));
      }
    });
    Object.entries(LOCKED).forEach(([id, info]) => {
      const sec = document.getElementById(id);
      if (!sec || sec.querySelector(':scope > .cc-demo-lockcard')) return;
      sec.classList.add('cc-demo-locked');
      const c = el('div', 'cc-demo-lockcard');
      c.dataset.demoKeep = '';
      c.append(el('p', 'cc-demo-eyebrow', 'Locked in the demo'), el('h2', null, info.title), el('p', null, info.what), el('p', null, 'To see the full potential of this dashboard, contact ' + FIRM + '.'), book('cc-demo-cta'));
      sec.prepend(c);
    });
  };

  /* ---------------------------------------------------------------- links that would leave the page */
  const OUT = [
    [/zoho\.(com|eu|in)|zohobookings|zohosign|crm\.example/i, 'In your build, this opens the record in your CRM.'],
    [/linkedin\.com/i, 'In your build, this opens their profile on the professional network.'],
    [/drive\.example|google\.com|sharepoint/i, 'In your build, this opens the file in your shared drive.'],
    [/fireflies|recorder\.example/i, 'In your build, this opens the recording.'],
    [/^mailto:/i, 'In your build, this opens the draft in your mail app.'],
    [/^tel:/i, 'In your build, this dials from your phone.'],
    [/\.example(\/|$)/i, 'In the demo, company websites are made up.'],
  ];
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('data-demo-book')) return;
    const href = a.getAttribute('href') || '';
    const hit = OUT.find(([re]) => re.test(href));
    if (!hit) return;
    e.preventDefault(); e.stopImmediatePropagation();
    toast(hit[1]);
  }, true);

  /* ---------------------------------------------------------------- the AI assistant, answered from the page's data */
  const rows = (id) => { try { const d = window.dash && window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };
  const first = (s) => String(s || '').split(' ')[0];
  const dayF = (d) => { const t = Date.parse(String(d).length === 10 ? d + 'T12:00:00Z' : d); return Number.isFinite(t) ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(String(d).length === 10 ? t : t - 6 * 36e5)) : ''; };
  const people = () => new Map(rows('qa_contact_rows').map((z) => [String(z.id), z]));
  const items = () => { try { return window.CC_NOTES ? window.CC_NOTES.actionItems(rows('contact_notes')) : []; } catch (err) { return []; } };
  const list = (arr, fmt, n) => arr.slice(0, n || 3).map((x, i) => `${i + 1}. ${fmt(x)}`).join('\n');
  const ANSWERS = [
    [/today[’']s meetings/i, () => {
      const U = window.CC_UPCOMING; const all = U && typeof U.build === 'function' ? U.build().rows : [];
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
      const m = all.filter((r) => r.day === today);
      if (!m.length) return 'Nothing is on the calendar today. Meetings today and coming up on the B2B tab lists the next seven days, each with its brief.';
      const brief = new Map(rows('meet_briefs').filter((b) => b.kind_row === 'brief').map((b) => [String(b.zid), b]));
      const at = (t) => new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
      return `${m.length} ${m.length === 1 ? 'meeting' : 'meetings'} today, Central time:\n${list(m, (r) => { const b = brief.get(String(r.id)); const n = (r.z && r.z.name) || r.name || 'A guest'; return `${at(r.t)}, ${n}${r.z && r.z.account ? ' (' + r.z.account + ')' : ''}: ${b ? `${b.stage}. ${b.ask}` : 'no brief yet.'}`; }, 5)}\nMeeting brief on each row opens the whole brief: how to open, what to lead with and what is still owed.`;
    }],
    [/message first|owe a reply|who do (we|i) owe/i, () => {
      const z = people();
      const owed = items().filter((it) => it.direction === 'ours' && it.priority !== 'watching').sort((a, b) => String(b.on).localeCompare(String(a.on)));
      if (!owed.length) return 'Nobody is waiting on us right now. Start with the top of Follow up in this order on the B2B tab.';
      return `Start with the people who are waiting on us. Each one asked for something and nothing has gone back yet:\n${list(owed, (it) => { const p = z.get(String(it.contactId)); return `${p ? p.name : it.name || 'A partner'}${p && p.account ? ' (' + p.account + ')' : ''}: ${it.next.replace(/\s*[A-Z][a-z]+ is waiting on us\.?/, '')} Raised ${dayF(it.on)}.`; }, 4)}\nAfter those, work down Follow up in this order: replies owed come first there too, then the score.`;
    }],
    [/gone quiet|going quiet|cooling/i, () => {
      const m = rows('mtg_people').filter((p) => p.priority === '1' && p.last && !p.next && (Date.now() - Date.parse(p.last)) / 864e5 > 25);
      if (!m.length) return 'No Priority 1 partner has gone more than 25 days without a meeting, and each has something booked or recent.';
      return `${m.length} Priority 1 partners have had no meeting for more than 25 days and nothing booked. The longest quiet first:\n${list(m.sort((a, b) => Date.parse(a.last) - Date.parse(b.last)), (p) => `${p.name}${p.account ? ' (' + p.account + ')' : ''}: last met ${dayF(p.last)}.`, 4)}\nA short note referencing what you discussed last time usually restarts these.`;
    }],
    [/meeting target|this week/i, () => {
      const mt = rows('mt3_meetings');
      const mon = (() => { const d = new Date(); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return d.toISOString().slice(0, 10); })();
      const wk = mt.filter((r) => r.day >= mon);
      const held = wk.filter((r) => r.status === 'held').length; const booked = wk.filter((r) => r.status === 'scheduled').length;
      return `This week: ${held} partner meetings held and ${booked} booked, against 15 for the week (3 a weekday). ${held + booked >= 15 ? 'The week is covered.' : `${15 - held - booked} more need booking by Friday. The best people to ask are Priority 1 partners you have met before and have nothing booked with.`}`;
    }],
    [/closest to (becoming a client|signing)/i, () => {
      const docs = rows('agreements').filter((a) => /out for signature/i.test(a.state || ''));
      const sig = rows('deal_signals').filter((r) => r.kind === 'need' && !r.covered);
      const z = people();
      const parts = [];
      if (docs.length) parts.push(`Agreements out for signature: ${docs.slice(0, 4).map((d) => `${d.partner || 'a partner'}${d.account ? ' (' + d.account + ')' : ''}`).join(', ')}.`);
      if (sig.length) parts.push(`Needs voiced with no open deal yet:\n${list(sig, (r) => `${(z.get(String(r.zid)) || {}).name || 'A contact'}: ${r.need}.`, 4)}`);
      return parts.join('\n') || 'Nothing is waiting on a signature right now.';
    }],
    [/stale|not moved/i, () => {
      const d = rows('deals_tagged').filter((x) => !/closed|completed|settled/i.test(x.stage || '') && x.updated && (Date.now() - Date.parse(x.updated)) / 864e5 >= 14)
        .sort((a, b) => Date.parse(a.updated) - Date.parse(b.updated));
      if (!d.length) return 'Every open deal has moved in the last two weeks.';
      return `${d.length} open deals have not moved in 14 days or more:\n${list(d, (x) => `${x.deal}: at ${x.stage}, last changed ${dayF(x.updated)}${x.next_step ? '. Next step: ' + x.next_step : ''}.`, 5)}`;
    }],
    [/90-day|target/i, () => {
      const c = rows('c90')[0] || (window.dash && window.dash.data('c90').data) || null;
      if (c && c.revenue != null) return `Revenue closed in the 90-day window: $${Math.round(c.revenue).toLocaleString('en-US')} of $82,500. The path to target card on the Deals tab shows each track's gap and whether its open deals can cover it.`;
      return 'The Deals tab opens with the path to the 90-day target: closed so far, what is still needed, and whether each track’s open deals can cover the gap.';
    }],
    [/missing an amount|referrer/i, () => {
      const d = rows('rb_rows').filter((x) => !/Closed Lost/.test(x.stage || '') && (x.amount == null));
      return d.length ? `${d.length} client deals have no amount yet:\n${list(d, (x) => `${x.deal} (${x.stage}).`, 5)}\nAdd the amount so the pipeline total and the 90-day path stay honest.` : 'Every open client deal has an amount.';
    }],
    [/summar/i, () => 'This screen ranks who to contact and why, from every channel your team uses: replies owed first, then the people whose last conversation left a step for us, then the warmest relationships with nothing booked. Every number opens the people behind it.'],
  ];
  /* About one person: worked out from their own records on the page (notes, meetings, mail), as the live assistant
     would read them, in plain sentences. The open contact brief names the person. */
  const personAnswer = (body) => {
    const head = document.querySelector('dialog.cc-fd-dlg[open] h2');
    const name = head ? head.textContent.trim() : '';
    const z = rows('qa_contact_rows').find((r) => r.name === name);
    const f = first(name) || 'them';
    if (!z) return 'Their records are on this page; in your own build the assistant reads every message and call with them.';
    const N = window.CC_NOTES;
    const tl = N ? N.timelineFor(rows('contact_notes'), z.id) : [];
    const last = tl[0] || null;
    const m = rows('mtg_people').find((r) => String(r.id) === String(z.id)) || null;
    const mail = rows('b2b_mail_people').find((r) => String(r.id) === String(z.id)) || null;
    const ask = String(body.ask || '');
    if (/draft|message to send|follow-up/i.test(ask)) {
      const topic = last && last.next ? last.next.replace(/^We owe [^ ]+ /, '').replace(/\.$/, '') : 'the partner overview';
      return `Hi ${f}, following up on our last conversation. ${last && /We owe/.test(last.next || '') ? `As promised, here is ${topic}.` : 'I put together two short examples of similar work for companies like yours.'} Would a 15-minute call on Tuesday or Thursday work?`;
    }
    const parts = [];
    if (m && m.n) parts.push(`You have met ${f} ${m.n} time${m.n > 1 ? 's' : ''}, most recently ${dayF(m.last)}${m.next ? `, and the next meeting is booked for ${dayF(m.next)}` : ', with nothing booked'}.`);
    else parts.push(`You have not met ${f} yet.`);
    if (last) parts.push(`The latest conversation was ${dayF(last.on)}: ${last.next ? 'it left this step: ' + last.next : 'no next step was written down.'}`);
    if (mail && mail.status) parts.push(`Email: ${mail.status.toLowerCase()}${mail.last_in ? ', their last email ' + dayF(mail.last_in) : ''}.`);
    const ours = last && last.next && /^We owe|waiting on us/i.test(last.next);
    if (/next|channel|say/i.test(ask) || true) parts.push(ours ? `Next: answer what they asked, on the professional network where they wrote, and offer two times for a short call.` : m && m.next ? `Next: prepare for the booked meeting; the meeting brief has the opening line and the ask.` : `Next: a short note on the channel they last used, picking up the last topic, with one clear ask.`);
    return parts.join('\n');
  };
  /* Find a resource's AI search: the request is read with the page's own search engine, and the shortlist the page
     sends is ranked from the record lines it carries, so every pick points at lines the visitor can check. */
  const PLACES = ['Mexico', 'India', 'Canada', 'United Kingdom', 'United States', 'Texas', 'Colorado', 'Georgia', 'California'];
  const findQ = (q) => {
    const place = PLACES.find((x) => new RegExp('\\b' + x + '\\b', 'i').test(q)) || null;
    const it = window.CC_SMART && window.CC_RES ? window.CC_SMART.localIntent(q, window.CC_RES, place) : { need: q, skills: [], terms: [q], places: [] };
    return { need: it.need, skills: it.skills, terms: it.terms.concat(/network/i.test(q) ? ['CCNP', 'Cisco', 'SD-WAN'] : []), places: place ? [{ name: place, country: /Texas|Colorado|Georgia|California/.test(place) ? 'United States' : place, alts: [] }] : [], nearby: false, kinds: ['does', 'leads', 'supplies', 'sources'], seniority: null };
  };
  const findRank = (body) => {
    const lines = String(body.context || '').split('\n');
    const place = (/place: ([^;]+)/.exec(lines[1] || '') || [])[1] || '';
    const cands = []; let cur = null;
    lines.forEach((l) => {
      const m = /^(P\d+) \| ([^|]+) \| (.*)$/.exec(l);
      if (m) { cur = { id: m[1], name: m[2].trim(), about: m[3], ev: [] }; cands.push(cur); return; }
      const e = /^\s+(E\d+) \[([^\]]+)\] (.*)$/.exec(l);
      if (e && cur) cur.ev.push({ id: e[1], src: e[2], text: e[3] });
    });
    const q = String(body.ask || '').toLowerCase().replace(/\b(in|a|an|the|who|can|for)\b/g, ' ').split(/\s+/).filter((w) => w.length > 2);
    const score = (c) => c.ev.reduce((n, e) => n + q.filter((w) => e.text.toLowerCase().includes(w)).length, 0) + (place && c.ev.some((e) => e.text.includes(place.split(' ')[0])) ? 3 : 0);
    const picked = cands.filter((c) => c.ev.length).sort((a, b) => score(b) - score(a)).slice(0, 5);
    const results = picked.map((c, i) => {
      const hits = c.ev.filter((e) => q.some((w) => e.text.toLowerCase().includes(w)));
      const ev = (hits.length ? hits : c.ev).slice(0, 2).map((e) => e.id);
      const inPlace = place && c.ev.some((e) => e.text.includes(place.split(' ')[0]));
      const role = /recruit|staffing/i.test(c.about + c.ev.map((e) => e.text).join(' ')) ? 'sources' : /firm|partner/i.test(c.about) ? 'supplies' : 'does';
      return { id: c.id, fit: i < 2 ? 'strong' : i < 4 ? 'good' : 'possible', role, where: place ? (inPlace ? 'matches' : 'unknown') : 'unknown', why: `${c.name.split(' ')[0]} ${role === 'sources' ? 'can find people for this work' : role === 'supplies' ? 'works at a firm that delivers it' : 'does this work'}${inPlace ? ', in ' + place.split(' ')[0] : ''}, by the lines below.`, evidence: ev };
    });
    return { summary: results.length ? `${results.length} people on your records fit, best first. Each reason points at the lines it rests on.` : 'Nobody on your records does this work yet.', gaps: place ? 'Location is recorded for only some people, so others may be nearby.' : '', results };
  };
  /* Write one now: a short message from the latest conversation on this page. No sign-off: the text box is the one place
     the made-up team's names are not swapped in. */
  const writeAnswer = (body) => {
    const d = body.draft || {}; const f = d.first || 'there'; const N = window.CC_NOTES;
    const last = N ? N.timelineFor(rows('contact_notes'), d.zid)[0] || null : null; const when = last ? dayF(last.on) : '';
    const owe = last && /^We owe /.test(last.next || '') ? last.next.replace(/^We owe [^ ]+ /, '').replace(/\.$/, '') : '';
    const text = owe ? `I went back to our exchange on ${when}, and we still owe you ${owe}. Here it is, so you can read it before we speak.`
      : last ? `I went back to what we talked about on ${when}. Where did it land on your side?`
        : 'Your team came up while I was looking at who does this well. What takes most of your time this quarter?';
    const email = d.channel === 'Email';
    return { message: `${email ? `Subject: ${owe ? 'What we owe you from ' + when : last ? 'Picking up from ' + when : 'A quick question'}\n\n` : ''}Hi ${f},${email ? '\n\n' : ' '}${text}`, note: owe ? `attach ${owe}.` : '' };
  };
  window.__DEMO_ASK__ = (body) => {
    if (body.kind !== 'find_q') noted(body.kind === 'find' ? 'Ran the AI search in Find a resource' : body.kind === 'draft' ? 'Asked the AI to change a message' : body.kind === 'write' ? 'Asked the AI to write a message' : body.kind === 'person' ? 'Asked the AI about a person' : 'Asked the AI about the open tab');
    if (body.kind === 'find_q') return { result: findQ(String(body.ask || '')) };
    if (body.kind === 'find') return { result: findRank(body) };
    if (body.kind === 'draft') {
      const t = String(body.text || '').trim(); const ask = String(body.ask || '');
      let m = t;
      if (/short/i.test(ask)) m = (t.match(/[^.!?]+[.!?]/g) || [t]).slice(0, 2).join(' ').trim();
      else if (/warm|friend/i.test(ask)) m = t.replace(/^(Hi [^,]+,)\s*/, '$1 hope your week is off to a good start. ');
      else if (/formal/i.test(ask)) m = t.replace(/^Hi /, 'Hello ');
      else m = t.replace(/\s*$/, '') + (/\?$/.test(t) ? '' : ' Would Tuesday or Thursday work for a short call?');
      return { message: m, note: 'Revised in the demo. In your build the assistant rewrites it from the whole history with this person.' };
    }
    if (body.kind === 'write') return writeAnswer(body);
    if (body.kind === 'person') return { text: personAnswer(body) };
    const hit = ANSWERS.find(([re]) => re.test(body.ask || ''));
    if (hit) { try { return { text: hit[1]() }; } catch (err) { /* fall through */ } }
    return { text: `In the demo, the assistant answers the suggested questions from the data on this page. In your own build it reads your whole pipeline and every channel, and answers anything you ask. To see that, contact ${FIRM}.` };
  };

  /* ---------------------------------------------------------------- the prospect's own look */
  const applyBrand = (h1) => {
    if (!BRAND) return;
    if (h1 && brandName) { h1.textContent = brandName + ' ' + NAME; h1.title = h1.textContent; h1.dataset.demoKeep = ''; }
    /* the logo is a PNG the manager's browser drew (backend/brand.js keeps nothing else), shown as a picture only */
    if (h1 && typeof BRAND.logo === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(BRAND.logo) && !document.querySelector('.cc-demo-brandrow')) {
      const row = el('div', 'cc-demo-brandrow'); row.dataset.demoKeep = '';
      const plate = el('span', 'cc-demo-logoplate');
      const img = el('img', 'cc-demo-logo'); img.alt = brandName ? brandName + ' logo' : 'Logo'; img.decoding = 'async'; img.src = BRAND.logo;
      plate.append(img);
      h1.before(row);
      row.append(plate, h1);
      if (BRAND.tone === 'dark' || BRAND.tone === 'light') document.body.dataset.logoTone = BRAND.tone;
    }
    document.body.classList.add('cc-brand');
    const rules = window.CC_BRAND_RULES;
    const set = rules && BRAND.accent ? rules.accentSet(BRAND.accent) : null;
    if (set && !set.neutral) {
      const st = document.documentElement.style;
      [['l', set.light], ['d', set.dark]].forEach(([k, m]) => { st.setProperty('--brand-' + k, m.fill); st.setProperty('--brand-' + k + '-ink', m.ink); st.setProperty('--brand-' + k + '-text', m.text); });
      document.body.classList.add('cc-brand-color');
    }
  };
  /* Set, changed or removed on the Logins screen while this demo is open: the page starts again with the new look. */
  if (LIVE) document.addEventListener('cc-demo-brand', () => { try { location.reload(); } catch (err) { /* next visit */ } });

  /* ---------------------------------------------------------------- start */
  const start = () => {
    const shell = document.querySelector('.cc-shell') || document.body;
    shell.prepend(banner);
    const meta = document.querySelector('.cc-head .cc-meta'); if (meta) meta.prepend(note);
    const find = document.getElementById('cc-find'); if (find) find.append(book('cc-demo-book', 'Book a walkthrough'));
    document.body.append(toastBox, dlg);
    const out = document.getElementById('cc-lock');
    if (out && !LIVE) out.hidden = true;
    lockTabs();
    const h1 = document.querySelector('.cc-head h1');
    applyBrand(h1);
    shell.append(rights);
    hush(document.body);
    fixNode(document.body);
    /* Deals opens on every kind of deal in the demo. */
    let dealsOnce = false;
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.cc-tab[data-tab="deals"]') : null;
      if (!t || dealsOnce) return;
      dealsOnce = true;
      setTimeout(() => { const all = document.querySelector('[data-dl-kind="All"]'); if (all) all.click(); }, 80);
    });
  };
  /* A list a prospect could carry away stays on the page: downloads are part of the full build. */
  const noDownload = () => toast('Downloads are part of your own build. In the demo, lists stay on the page.');
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (!a) return;
    e.preventDefault(); e.stopImmediatePropagation();
    noDownload(); noted('Tried to download a list');
  }, true);
  try {
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) { noDownload(); noted('Tried to download a list'); return undefined; } return realClick.apply(this, arguments); };
  } catch (err) { /* the click handler above still covers links on the page */ }
  /* A demo login whose opening tab is locked for it starts on its first open tab instead. */
  const openFirst = () => {
    const dash = window.dash;
    if (!dash || typeof dash.activeTab !== 'function' || typeof dash.showTab !== 'function') return;
    if (!LOCKED[dash.activeTab()]) return;
    const first = [...document.querySelectorAll('.cc-tab[data-tab]')].find((b) => !b.hidden && !HIDDEN.has(b.dataset.tab) && !LOCKED[b.dataset.tab]);
    if (first) dash.showTab(first.dataset.tab);
  };
  if (LIVE) document.addEventListener('cc-signin', () => { setTimeout(openFirst, 0); setTimeout(openFirst, 400); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.CC_DEMO = { card, toast, swap };
})();
