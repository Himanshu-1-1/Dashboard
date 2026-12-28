/* Round 2 (Hemang, Dec 11, 2026): each person's own work, gathered every hour by the ops job (scripts/ops_scan.mjs,
   .github/workflows/ops-scan.yml) and drawn here.

   My day, "Your tasks": a login's own tasks (dataset my_tasks, only ever in that person's own part of the data, opened
   with a key only their login is handed): Jira issues assigned to them, what their WhatsApp chats say they have to do,
   and what the bot heard them take on in calls, Telegram and email. Marketing and Legal see only this list (Hemang:
   "for their my days, it should be only tasks"). Legal's list also carries the team's legal work: reviews of incoming
   documents waiting for a person to sign them off, open legal items read from the e-signature mail, the team's email
   threads and the legal chat, documents out for signature to chase, and signed deals with no contract on record.
   Accounting's list also carries what falls due in the next few days: the month-end items (roleday.js), bills and tax
   notices from the finance mail, and projects that may be finished, to answer before the next invoice.

   The Accounting tab: the finance mail (bills to pay, payments received, tax notices; never pay for contractors or
   employees, which the job leaves out) and the projects that may be finished, with Finished, Move it to Work Completed
   in Zoho (a confirmed change, zoho-change.js) and Not finished with why. The accountant sees the scan's one-line
   conclusion; the client's own words behind it (deal_finished_ev) are only in the data of logins that hold everything.
   My day for someone who manages logins also asks whether a flagged project looks finished: they know.

   Done ticks are kept by the backend (backend/work.js) with who and when; a Jira task is done in Jira. Nothing here
   writes to Zoho except through the confirmed change. Public passcode-locked site only. The rules are pure
   (window.CC_OPS.rules, module.exports; tests/ops-view.test.mjs). */
(function (root) {
  'use strict';
  const DAY = 864e5;
  const CT = 'America/Chicago';
  const WEEK = 7;
  const RECENT = 2;
  const FIN_NO_DUE_DAYS = 14;
  const DONE_DAYS = 7;
  const str = (v) => (v == null ? '' : String(v));
  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: CT, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ctDayOf = (t) => {
    if (isDay(t)) return str(t);
    const ms = typeof t === 'number' ? t : Date.parse(str(t));
    return Number.isFinite(ms) ? dayFmt.format(new Date(ms)) : '';
  };
  const dayNum = (d) => Math.round(Date.parse(str(d).slice(0, 10) + 'T12:00:00Z') / DAY);
  const gap = (from, to) => dayNum(to) - dayNum(from);

  /* ====================================================================================================
     the rules
     ==================================================================================================== */
  const GROUPS = ['today', 'week', 'backlog', 'older', 'done'];
  const PRIO_RANK = { urgent: 0, soon: 1, later: 2 };
  /* When a thing to do falls. Today: late, due today, urgent, under way in Jira, or raised in the last 2 days. This
     week: due in the next 7 days, or marked soon. The backlog: the rest. Older: raised 45 days ago or more with nothing
     since (the job marks it). Done: ticked, closed in Jira, or the chat says so. */
  function whenOf(x, today) {
    if (x.done) return 'done';
    if (x.stale) return 'older';
    const left = isDay(x.due) ? gap(today, x.due) : null;
    if (left != null && left <= 0) return 'today';
    if (x.prio === 'urgent' || x.prog) return 'today';
    if (left != null && left <= WEEK) return 'week';
    if (left != null) return 'backlog';
    if (x.prio === 'soon') return 'week';
    if (x.prio === 'later') return 'backlog';
    if (isDay(x.date) && gap(x.date, today) <= RECENT) return 'today';
    return 'backlog';
  }
  const leftOf = (x, today) => (isDay(x.due) ? gap(today, x.due) : null);
  function sortGroup(g, list, today) {
    const big = 1e6;
    return list.slice().sort((a, b) => {
      if (g === 'done') return str(b.doneAt || b.at).localeCompare(str(a.doneAt || a.at)) || str(a.title).localeCompare(str(b.title));
      if (g === 'today' || g === 'week') {
        const la = leftOf(a, today); const lb = leftOf(b, today);
        const da = la == null ? big : la; const db = lb == null ? big : lb;
        if (da !== db) return da - db;
        const pa = a.prio in PRIO_RANK ? PRIO_RANK[a.prio] : 3; const pb = b.prio in PRIO_RANK ? PRIO_RANK[b.prio] : 3;
        if (pa !== pb) return pa - pb;
        if (Boolean(a.prog) !== Boolean(b.prog)) return a.prog ? -1 : 1;
      }
      return str(b.at || b.date).localeCompare(str(a.at || a.date)) || str(a.title).localeCompare(str(b.title));
    });
  }
  function groupItems(items, today) {
    const out = { today: [], week: [], backlog: [], older: [], done: [] };
    (items || []).forEach((x) => { out[whenOf(x, today)].push(x); });
    GROUPS.forEach((g) => { out[g] = sortGroup(g, out[g], today); });
    return out;
  }
  const tickMapOf = (ticks) => new Map((Array.isArray(ticks) ? ticks : []).filter((t) => t && t.key).map((t) => [str(t.key), t]));

  /* ---------- a person's own tasks (my_tasks) ---------- */
  const SRC = { jira: 'Jira', whatsapp: 'WhatsApp', call: 'Call', telegram: 'Telegram', email: 'Email', note: 'Note' };
  function fromTasks(rows, ticks) {
    const tk = ticks instanceof Map ? ticks : tickMapOf(ticks);
    return (Array.isArray(rows) ? rows : []).filter((t) => t && t.key && t.title).map((t) => {
      const src = SRC[t.src] ? t.src : 'note';
      const jira = src === 'jira';
      const tick = jira ? null : tk.get(str(t.key)) || null;
      const srcDone = t.status === 'done';
      return {
        key: str(t.key), area: 'task', kind: src, label: SRC[src], tick: jira ? null : 'task',
        title: str(t.title), quote: str(t.quote), where: str(t.chat || t.about || ''), forWhom: str(t.for || ''),
        date: isDay(t.date) ? t.date : ctDayOf(t.at), at: str(t.at), due: isDay(t.due) ? t.due : '',
        prog: Boolean(t.prog) && !srcDone, stale: Boolean(t.stale), jstatus: str(t.jstatus || ''), jprio: str(t.prio || ''),
        url: /^https:\/\/[^\s"<>]+$/.test(str(t.url)) ? str(t.url) : '', project: str(t.project || ''),
        done: Boolean(tick) || srcDone, doneBy: tick ? str(tick.by) : '', doneAt: tick ? str(tick.at) : srcDone ? str(t.done_at || t.upd || t.at) : '',
        doneHow: tick ? 'ticked' : srcDone ? (jira ? 'jira' : t.done_quote ? 'chat' : 'source') : '', doneQuote: str(t.done_quote || ''),
      };
    });
  }

  /* ---------- what is already signed ---------- */
  /* A legal item read from the mail or a chat ("chase the signature on the NDA") says what was true when it was written.
     Zoho Sign (sign_docs) and the e-signature services' own notices (sign_done) say what has been signed since, so an
     item whose document was signed after it was raised is done (Hemang, Dec 24, 2026: 15 of 37 asked for a document that
     both sides had signed). An item is matched by the document's own name, or by its kind and the other party; every kind
     it names has to be signed ("referral terms and NDA" needs both). Nothing is guessed: a first name alone counts only
     when one person in Zoho Sign carries it, and a document signed before the item was raised settles nothing. */
  const wordsOf = (t) => str(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const DOC_KINDS = [['nda', /\bm?nda\b|\bnon ?disclosure\b/], ['referral', /\breferral (?:partner|agreement|terms)\b/], ['sow', /\bsow\b|\bstatement of work\b/], ['msa', /\bmsa\b|\bmaster services? agreement\b/], ['joinder', /\bjoinder\b/], ['affiliate', /\baffiliate agreement\b/]];
  const kindsOf = (t) => { const w = wordsOf(t).join(' '); return DOC_KINDS.filter(([, re]) => re.test(w)).map(([k]) => k); };
  const FIRM_SKIP = new Set(['llc', 'inc', 'ltd', 'corp', 'company', 'group', 'solutions', 'solution', 'services', 'service', 'systems', 'system', 'consulting', 'consultants', 'technologies', 'technology', 'tech', 'partners', 'partner', 'advisory', 'international', 'global', 'america', 'private', 'limited', 'akhani', 'transpire', 'true', 'lean']);
  /* what is left of a document's name once the words every agreement carries are gone: "Referral Partner Agreement" says
     nothing about whose it is, "Services Agreement Pine Street Couriers" does */
  const NAME_SKIP = new Set(['document', 'final', 'copy', 'pdf', 'docx', 'doc', 'signed', 'executed', 'draft', 'redline', 'version', 'the', 'and', 'for', 'of', 'with', 'from', 'agreement', 'contract', 'mutual', 'mnda', 'nda', 'non', 'disclosure', 'confidentiality', 'referral', 'statement', 'work', 'sow', 'msa', 'master', 'joinder', 'affiliate', 'proposal', 'subscription', 'vendor', 'candidate', 'staffing', 'phase', 'project', 'tt', 'tls', 'us']);
  const nameWords = (t) => wordsOf(t).filter((w) => !/^\d+$/.test(w) && !NAME_SKIP.has(w) && !FIRM_SKIP.has(w));
  const firmWords = (t) => wordsOf(t).filter((w) => w.length >= 4 && !FIRM_SKIP.has(w));
  const SIGNED_STATUS = /^\s*(signed|completed)/i;
  function signedList(docs, done) {
    const out = [];
    const firsts = new Map(); /* first name -> the people in Zoho Sign who carry it */
    (Array.isArray(docs) ? docs : []).forEach((d) => {
      if (!d) return;
      const contact = str(d.zohosign__Contact);
      const cw = wordsOf(contact);
      if (cw.length > 1) { if (!firsts.has(cw[0])) firsts.set(cw[0], new Set()); firsts.get(cw[0]).add(cw.join(' ')); }
      if (!SIGNED_STATUS.test(str(d.zohosign__Document_Status))) return;
      out.push({ name: str(d.Name), contact, account: str(d.zohosign__Account), day: ctDayOf(d.zohosign__Date_Completed || d.Created_Time), via: 'Zoho Sign' });
    });
    (Array.isArray(done) ? done : []).forEach((d) => { if (d && d.name) out.push({ name: str(d.name), contact: '', account: '', day: ctDayOf(d.day || d.at), via: str(d.svc) || 'E-signature' }); });
    out.forEach((x) => { x.words = nameWords(x.name); x.kinds = kindsOf(x.name); x.person = wordsOf(x.contact); x.firm = firmWords(x.account); x.letters = wordsOf(x.name).join(''); });
    return { list: out.filter((x) => isDay(x.day)), firsts };
  }
  function sameParty(x, party, firsts) {
    const p = new Set(wordsOf(party));
    if (!p.size) return false;
    if (x.person.length > 1 && p.has(x.person[0]) && p.has(x.person[x.person.length - 1])) return true;
    if (x.firm.length && x.firm.every((w) => p.has(w))) return true;
    const pl = wordsOf(party).join(''); const al = wordsOf(x.account).join('');
    if (al.length >= 5 && pl.length >= 5 && (pl.includes(al) || al.includes(pl))) return true;
    const bare = wordsOf(str(party).replace(/\([^)]*\)/g, ' '));
    if (bare.length === 1 && x.person.length > 1 && x.person[0] === bare[0] && firsts && firsts.get(bare[0]) && firsts.get(bare[0]).size === 1) return true;
    /* a service's own notice names no party: theirs has to stand in the document's name */
    return !x.contact && !x.account && firmWords(party).some((w) => w.length >= 5 && x.letters.includes(w));
  }
  function signedFor(item, signed) {
    const S = signed && Array.isArray(signed.list) ? signed : { list: [], firsts: null };
    if (!isDay(item.day)) return null;
    const since = S.list.filter((x) => gap(item.day, x.day) >= -1).sort((a, b) => b.day.localeCompare(a.day));
    const kinds = kindsOf(item.document);
    const mine = nameWords(item.document);
    const inAll = (a, b) => a.every((w) => b.includes(w));
    const byName = mine.some((w) => w.length >= 4) ? since.find((x) => x.words.some((w) => w.length >= 4) && kinds.join() === x.kinds.join() && (inAll(mine, x.words) || inAll(x.words, mine))) : null;
    if (byName) return byName;
    if (kinds.length) {
      const hits = kinds.map((k) => since.find((x) => x.kinds.includes(k) && sameParty(x, item.party, S.firsts)));
      return hits.every(Boolean) ? hits.sort((a, b) => b.day.localeCompare(a.day))[0] : null;
    }
    /* "the <firm> agreement", with no kind named: only a notice whose document carries that firm's name */
    if (!/\b(agreement|contract|proposal)\b/i.test(str(item.document))) return null;
    const named = firmWords(item.party).filter((w) => w.length >= 5 && wordsOf(item.document).includes(w));
    return named.length ? since.find((x) => !x.contact && !x.account && !x.kinds.includes('nda') && !x.kinds.includes('referral') && named.every((w) => x.letters.includes(w))) || null : null;
  }

  /* ---------- the team's open legal items (legal_items) ---------- */
  const LEGAL_SRC = { esign: 'E-signature', email: 'Email', whatsapp: 'Legal chat' };
  const LEGAL_KIND = { signature_requested: 'Signature asked for', signed: 'Signed', declined: 'Declined', expired: 'Expired', redline: 'Redline', review_requested: 'Review asked for', notice: 'Notice', other: '' };
  function fromLegal(rows, ticks, signed) {
    const tk = ticks instanceof Map ? ticks : tickMapOf(ticks);
    return (Array.isArray(rows) ? rows : []).filter((r) => r && r.key && (r.action || r.document)).map((r) => {
      const tick = tk.get(str(r.key)) || null;
      const hit = tick ? null : signedFor({ document: r.document, party: r.party, day: ctDayOf(r.at) }, signed);
      return {
        key: str(r.key), area: 'legal', kind: 'legal', label: LEGAL_SRC[r.src] || 'Legal item', tick: 'legal',
        title: str(r.action) || `About ${str(r.document)}`, doc: str(r.document), party: str(r.party), why: str(r.why), quote: str(r.quote), where: str(r.where), src: str(r.src),
        lkind: LEGAL_KIND[r.kind] || '', notices: Number(r.notices) > 1 ? Number(r.notices) : 0,
        date: ctDayOf(r.at), at: str(r.at), due: isDay(r.due) ? r.due : '', prio: r.prio in PRIO_RANK ? r.prio : 'soon',
        done: Boolean(tick || hit), doneBy: tick ? str(tick.by) : '', doneAt: tick ? str(tick.at) : hit ? hit.day : '', doneHow: tick ? 'ticked' : hit ? 'signed' : '',
        signedDoc: hit ? hit.name : '', signedVia: hit ? hit.via : '',
      };
    });
  }

  /* ---------- reviews of incoming documents waiting for a person (the legal history) ---------- */
  /* `arrived` says from the document's own notice that it came in already signed (legal.js arrivedSigned): no sign-off */
  function fromReviews(docs, arrived) {
    return (Array.isArray(docs) ? docs : []).filter((d) => d && d.source === 'auto' && !d.reviewed_at && !d.archived_at && !(arrived && arrived(d.name))).map((d) => {
      const c = d.counts || {};
      const crit = Number(c.critical) || 0;
      return {
        key: 'review:' + d.id, area: 'legal', kind: 'review', label: 'Review', tick: null, docId: Number(d.id),
        title: `Sign off the review of ${str(d.name).trim() || 'an incoming document'}`, party: str(d.org || d.from), score: d.score == null ? null : Number(d.score), band: str(d.band || ''),
        counts: { critical: crit, high: Number(c.high) || 0, medium: Number(c.medium) || 0, low: Number(c.low) || 0 },
        date: ctDayOf(d.received_at || d.created_at), at: str(d.received_at || d.created_at), due: '',
        prio: crit > 0 || (d.score != null && Number(d.score) < 60) ? 'urgent' : 'soon', done: false,
      };
    });
  }

  /* ---------- documents out for signature, lapsed copies and contracts missing (roleday.js legalDay) ---------- */
  /* Agreements that ran out or were declined and were never sent again are one line with its list behind it, not one line
     each (Hemang, Dec 24, 2026: 21 of them filled the page). Let it go drops one for everybody, kept with the other ticks. */
  function fromSignatures(L, today, ticks) {
    const out = [];
    if (!L) return out;
    const tk = ticks instanceof Map ? ticks : tickMapOf(ticks);
    (L.waiting || []).forEach((w) => {
      const late = w.days_left != null && w.days_left < 0;
      const near = w.days_left != null && w.days_left >= 0 && w.days_left <= WEEK;
      const long = w.days_left == null && w.days_out != null && w.days_out > 14;
      out.push({
        key: 'sign:' + w.id, area: 'legal', kind: 'signature', label: 'Signature', tick: null, zsign: str(w.id),
        title: late || long ? `Chase the signature on ${w.name}` : near ? `${w.name} is due to be signed` : `Waiting on ${w.who} to sign ${w.name}`,
        who: str(w.who), doc: str(w.name), docKind: str(w.kind), sent: w.sent || '', deadline: w.deadline || '', daysOut: w.days_out, daysLeft: w.days_left, copies: Number(w.copies) || 1,
        due: w.deadline && (late || near) ? w.deadline : '', prio: late ? 'urgent' : near || long ? 'soon' : 'later', date: w.sent || '', at: w.sent || '', done: false,
      });
    });
    const keyOf = (x) => 'lapsed:' + str(x.id);
    const lapsed = (L.lapsed || []).filter((x) => !tk.has(keyOf(x)));
    if (lapsed.length) {
      const no = lapsed.filter((x) => x.state === 'declined').length; const ran = lapsed.length - no;
      const n = (v, one, many) => `${v} ${v === 1 ? one : many}`;
      out.push({
        key: 'lapsed', area: 'legal', kind: 'lapsed', label: 'Expired', tick: null, rows: lapsed.map((x) => ({ ...x, tickKey: keyOf(x) })),
        title: `${ran && no ? `${n(ran, 'agreement', 'agreements')} expired and ${n(no, 'was', 'were')} declined` : ran ? `${n(ran, 'agreement', 'agreements')} expired` : `${n(no, 'agreement was', 'agreements were')} declined`}, and nothing was sent again`,
        due: '', prio: 'later', date: today, at: today, done: false,
      });
    }
    (L.lapsed || []).filter((x) => tk.has(keyOf(x))).forEach((x) => { const t = tk.get(keyOf(x)); out.push({
      key: keyOf(x), area: 'legal', kind: 'lapsed', label: 'Expired', tick: 'legal', title: `Let go: ${str(x.name)}${x.who ? ', ' + str(x.who) : ''}`, due: '', date: x.sent || '', at: x.sent || '', done: true, doneBy: str(t.by), doneAt: str(t.at), doneHow: 'ticked',
    }); });
    const nc = L.noContract || [];
    if (nc.length) out.push({
      key: 'nocontract', area: 'legal', kind: 'contract', label: 'Contracts', tick: null, rows: nc,
      title: `${nc.length} signed client ${nc.length === 1 ? 'deal has' : 'deals have'} no contract on record`, due: '', prio: 'soon', date: today, at: today, done: false,
    });
    return out;
  }

  /* ---------- the finance mail (acct_inbox) ---------- */
  const FIN = { bill_to_pay: 'Bill to pay', payment_received: 'Payment received', payment_sent: 'Payment sent', invoice_sent: 'Invoice sent', tax_notice: 'Tax notice', receipt: 'Receipt', other: 'Finance mail' };
  const PAY_KINDS = new Set(['bill_to_pay', 'tax_notice']);
  function finRows(rows, ticks) {
    const tk = ticks instanceof Map ? ticks : tickMapOf(ticks);
    return (Array.isArray(rows) ? rows : []).filter((r) => r && r.key && FIN[r.kind]).map((r) => {
      const tick = tk.get(str(r.key)) || null;
      return {
        key: str(r.key), kind: r.kind, label: FIN[r.kind], party: str(r.party), amount: Number(r.amount) > 0 ? Number(r.amount) : null, currency: /^[A-Z]{3}$/.test(str(r.currency)) ? r.currency : 'USD',
        due: isDay(r.due) ? r.due : '', action: str(r.action), summary: str(r.summary), subject: str(r.subject), box: str(r.box || ''),
        date: ctDayOf(r.at), at: str(r.at), done: Boolean(tick), doneBy: tick ? str(tick.by) : '', doneAt: tick ? str(tick.at) : '',
      };
    });
  }
  /* The Accounting tab's groups: to pay (open bills and tax notices, the soonest due first), received, other mail, done. */
  function finGroups(rows, ticks, today) {
    const list = finRows(rows, ticks);
    const due = (r) => (isDay(r.due) ? gap(today, r.due) : 1e6);
    const pay = list.filter((r) => !r.done && PAY_KINDS.has(r.kind)).sort((a, b) => due(a) - due(b) || str(b.at).localeCompare(str(a.at)));
    const received = list.filter((r) => !r.done && r.kind === 'payment_received').sort((a, b) => str(b.at).localeCompare(str(a.at)));
    const other = list.filter((r) => !r.done && !PAY_KINDS.has(r.kind) && r.kind !== 'payment_received').sort((a, b) => str(b.at).localeCompare(str(a.at)));
    const done = list.filter((r) => r.done).sort((a, b) => str(b.doneAt).localeCompare(str(a.doneAt)));
    return { pay, received, other, done, late: pay.filter((r) => isDay(r.due) && gap(today, r.due) < 0).length };
  }
  /* What of the finance mail falls due in the next few days, for Accounting's My day: a bill or tax notice due within a
     week or already late; one with no due date in the mail for the first two weeks after it came; done in the last week. */
  function finDue(rows, ticks, today) {
    return finRows(rows, ticks).filter((r) => PAY_KINDS.has(r.kind)).filter((r) => {
      if (r.done) return isDay(ctDayOf(r.doneAt)) && gap(ctDayOf(r.doneAt), today) <= DONE_DAYS;
      if (isDay(r.due)) return gap(today, r.due) <= WEEK;
      return isDay(r.date) && gap(r.date, today) <= FIN_NO_DUE_DAYS;
    }).map((r) => ({
      key: r.key, area: 'fin', kind: r.kind === 'tax_notice' ? 'tax' : 'bill', label: r.label, tick: 'fin', fin: r,
      title: r.kind === 'bill_to_pay' ? `Pay ${r.party || 'the bill'}` : `Handle the tax notice${r.party ? ' from ' + r.party : ''}`,
      due: r.due, prio: isDay(r.due) ? '' : 'soon', date: r.date, at: r.at,
      done: r.done, doneBy: r.doneBy, doneAt: r.doneAt, doneHow: r.done ? 'ticked' : '',
    }));
  }

  /* ---------- projects that may be finished (deal_finished, with the team's answers) ---------- */
  /* Finished stays finished. Not finished is asked again when the scan flags the deal from newer messages. */
  function flagStates(flags, checks) {
    const by = new Map((Array.isArray(checks) ? checks : []).filter((c) => c && c.deal_id).map((c) => [str(c.deal_id), c]));
    return (Array.isArray(flags) ? flags : []).filter((f) => f && f.deal_id).map((f) => {
      const c = by.get(str(f.deal_id)) || null;
      let state = 'open';
      if (c && c.verdict === 'finished') state = 'finished';
      else if (c && c.verdict === 'not_finished') {
        const fresh = !f.flag_at || (c.flag_at && Date.parse(c.flag_at) >= Date.parse(f.flag_at));
        state = fresh ? 'not_finished' : 'again';
      }
      return { ...f, deal_id: str(f.deal_id), check: c, state };
    }).sort((a, b) => Number(a.state === 'finished' || a.state === 'not_finished') - Number(b.state === 'finished' || b.state === 'not_finished') || str(b.flag_at).localeCompare(str(a.flag_at)));
  }
  const openFlag = (f) => f.state === 'open' || f.state === 'again';
  function fromFlags(states) {
    return (states || []).filter(openFlag).map((f) => ({
      key: 'flag:' + f.deal_id, area: 'fin', kind: 'finished', label: 'Finished?', tick: null, flag: f,
      title: `Is ${f.deal || 'this project'}${f.account ? ' for ' + f.account : ''} finished?`, due: '', prio: 'soon', date: ctDayOf(f.flag_at), at: str(f.flag_at), done: false,
    }));
  }

  /* ---------- the month-end items (roleday.js monthEnd) ---------- */
  function fromMonth(states, today) {
    const out = [];
    (states || []).forEach((s) => {
      if (s.state === 'today' || s.state === 'late' || s.state === 'soon') {
        out.push({ key: `month:${s.item}:${s.period}`, area: 'fin', kind: 'month', label: 'Month-end', tick: 'month', s, title: s.label, due: s.due, prio: s.state === 'soon' ? 'soon' : 'urgent', date: s.due, at: s.due, done: false });
      } else if (s.state === 'done' && s.tick) {
        out.push({ key: `month:${s.item}:${s.period}`, area: 'fin', kind: 'month', label: 'Month-end', tick: 'month', s, title: `${s.label} for ${s.due}`, due: s.due, date: s.due, at: s.due, done: true, doneBy: str(s.tick.by), doneAt: str(s.tick.at), doneHow: 'ticked' });
      } else if (s.prev && isDay(ctDayOf(s.prev.at)) && gap(ctDayOf(s.prev.at), today) <= DONE_DAYS) {
        out.push({ key: `month:${s.item}:${s.prev.period}`, area: 'fin', kind: 'month', label: 'Month-end', tick: 'month', s, title: `${s.label} for ${s.prev.period}-01`, due: s.prev.period + '-01', date: s.prev.period + '-01', at: s.prev.period + '-01', done: true, doneBy: str(s.prev.by), doneAt: str(s.prev.at), doneHow: 'ticked' });
      }
    });
    return out;
  }

  /* Who may tick what: a task is ticked by the person it is for (their login name in lower case leads its key) or a
     manager; the backend says which for the other lists. */
  const canTickTask = (key, me, all) => Boolean(all) || (Boolean(me) && str(key).split('|')[0] === str(me));
  const countsOf = (g) => ({ today: g.today.length, week: g.week.length, backlog: g.backlog.length, older: g.older.length, done: g.done.length });

  const rules = { whenOf, groupItems, sortGroup, fromTasks, fromLegal, fromReviews, fromSignatures, finRows, finGroups, finDue, flagStates, fromFlags, fromMonth, canTickTask, countsOf, tickMapOf, ctDayOf, signedList, signedFor, GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  if (!root) return;
  root.CC_OPS = { rules };
  if (!root.document || !root.dash) return;

  /* ====================================================================================================
     the page
     ==================================================================================================== */
  const document = root.document;
  const dash = root.dash;
  const API_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const apiBase = () => str(root.CC_ASK_URL || API_URL).replace(/\/+$/, '');
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const SHOW = 8;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; };
  const link = (href, text, title) => { const a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; if (title) a.title = title; return a; };
  const intF = (v) => Number(v || 0).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;
  const moneyF = (v, cur) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: 2 }).format(v || 0); } catch (err) { return `${cur || 'USD'} ${Number(v || 0).toFixed(2)}`; } };
  const todayDay = () => ctDayOf(Date.now());
  const dayF = (d, withDay) => {
    if (!isDay(d)) return '';
    const dt = new Date(Date.parse(d + 'T12:00:00Z'));
    const sameYear = d.slice(0, 4) === todayDay().slice(0, 4);
    return dt.toLocaleDateString('en-US', { timeZone: 'UTC', ...(withDay ? { weekday: 'short' } : {}), month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  };
  const atF = (iso) => (iso ? dayF(ctDayOf(iso)) : '');
  const timeF = (iso) => { const ms = Date.parse(str(iso)); return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString('en-US', { timeZone: CT, hour: 'numeric', minute: '2-digit' }) + ' CT' : ''; };
  const dueText = (x, today) => {
    const left = leftOf(x, today);
    if (left == null) return '';
    if (left < 0) return `Was due ${dayF(x.due)}, ${plural(-left, 'day', 'days')} late`;
    if (left === 0) return 'Due today';
    if (left === 1) return 'Due tomorrow';
    return `Due ${dayF(x.due, true)}`;
  };
  const dataOf = (id) => { let d = null; try { d = dash.data(id); } catch (err) { d = null; } return d || { status: 'error', data: [] }; };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const rolesNow = () => (root.CC_ROLES instanceof Set && root.CC_ROLES.size ? root.CC_ROLES : new Set(['sales']));
  const perms = () => (root.CC_PERMS instanceof Set ? root.CC_PERMS : new Set());
  const full = () => !root.CC_SCOPE || root.CC_SCOPE.full !== false;
  const runRow = () => rowsOf('ops_run').find((r) => r && r.kind === 'run') || null;
  const tabOk = (id) => { const t = document.getElementById('tab-' + id); return Boolean(t) && !t.hidden && (typeof root.CC_TAB_OK !== 'function' || root.CC_TAB_OK(id)); };
  const goTab = (id) => { const t = document.getElementById('tab-' + id); if (t && !t.hidden) t.click(); };

  /* ---------- the backend: ticks and answers ---------- */
  const remote = (path) => ({ path, data: null, ok: false, err: '', at: 0, p: null, status: 0 });
  const R = { task: remote('/work/ticks?kind=task'), legal: remote('/work/ticks?kind=legal'), fin: remote('/work/ticks?kind=fin'), checks: remote('/deal-checks') };
  const api = async (method, path, body) => {
    const u = root.CC_USER;
    if (!u || !u.name || !u.auth) { const e = new Error('Sign in to see this.'); e.status = 401; throw e; }
    let res;
    try { res = await root.fetch(apiBase() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }); } catch (err) { const e = new Error('The dashboard’s backend could not be reached. Check the connection and try again.'); e.status = 0; throw e; }
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) { const e = new Error((j && j.error) || `The backend did not answer (HTTP ${res.status}).`); e.status = res.status; throw e; }
    return j;
  };
  const load = (r, force) => {
    if (r.p) return r.p;
    if (!force && r.at && Date.now() - r.at < 3 * 60000) return Promise.resolve();
    if (root.CC_USER === undefined) return Promise.resolve();
    r.p = api('GET', r.path).then((j) => { r.data = j; r.ok = true; r.err = ''; r.status = 200; })
      .catch((err) => { r.ok = false; r.err = (err && err.message) || 'That did not load.'; r.status = err && err.status != null ? err.status : 0; })
      .then(() => { r.at = Date.now(); r.p = null; redraw(); });
    return r.p;
  };
  const ticksOf = (r) => tickMapOf(r.ok && r.data ? r.data.ticks : []);
  const busy = new Set();
  const flash = { key: '', msg: '' };
  const setTick = (kind, key, done) => {
    if (busy.has(key)) return;
    busy.add(key);
    redraw();
    api('POST', '/work/ticks', { kind, key, done }).then((j) => { R[kind].data = j; R[kind].ok = true; R[kind].at = Date.now(); flash.key = ''; })
      .catch((err) => { flash.key = key; flash.msg = (err && err.message) || 'That was not saved.'; })
      .then(() => { busy.delete(key); redraw(); });
  };
  const answer = (f, verdict, reason) => {
    const key = 'flag:' + f.deal_id;
    if (busy.has(key)) return Promise.resolve(false);
    busy.add(key);
    redraw();
    return api('POST', '/deal-checks', { deal_id: f.deal_id, verdict, reason: reason || undefined, flag_at: f.flag_at || undefined })
      .then((j) => { R.checks.data = j; R.checks.ok = true; R.checks.at = Date.now(); flash.key = ''; return true; })
      .catch((err) => { flash.key = key; flash.msg = (err && err.message) || 'That answer was not saved.'; return false; })
      .then((ok) => { busy.delete(key); redraw(); return ok; });
  };
  const canTick = (kind, key) => {
    if (kind === 'month') { const RD = root.CC_ROLEDAY; const t = RD && RD.ticksInfo ? RD.ticksInfo() : null; return Boolean(t && t.ok && t.can); }
    const r = R[kind];
    if (!r || !r.ok || !r.data) return false;
    return kind === 'task' ? canTickTask(key, r.data.me, r.data.can_all) : Boolean(r.data.can_all);
  };
  /* Whether this login changes Zoho (zoho-change.js). Asked once while that script is still loading what it may do;
     the list is drawn again when the answer is yes. */
  let zWait = false;
  const zohoCan = () => {
    const Z = root.CC_ZCHANGE;
    try {
      if (!Z || typeof Z.state !== 'function') return false;
      const s = Z.state();
      if (!s.loaded && !zWait && typeof Z.ready === 'function') {
        zWait = true;
        Promise.resolve(Z.ready()).then(() => { zWait = false; if (Z.state().can) redraw(); }, () => { zWait = false; });
      }
      return Boolean(s.can);
    } catch (err) { return false; }
  };

  /* ---------- the legal history (legal.js) ---------- */
  const history = () => {
    const P = root.CC_LEGAL_PAGE;
    if (!P || typeof P.history !== 'function') return { ok: false, allowed: false, docs: [] };
    return P.history();
  };

  /* ---------- one row of the task list ---------- */
  const st = { kind: 'all', all: new Set(), open: new Set(), why: new Map(), focusWhy: '' };
  const doneLine = (x) => {
    if (x.doneHow === 'ticked') return `Done${x.doneBy ? ', ticked by ' + x.doneBy : ''}${x.doneAt ? ' on ' + atF(x.doneAt) : ''}.`;
    if (x.doneHow === 'signed') return `Signed on ${dayF(x.doneAt)}${x.signedVia ? ` in ${x.signedVia === 'E-signature' ? 'the e-signature service' : x.signedVia}` : ''}, so nothing is left to chase.${x.signedDoc ? ` The document: ${x.signedDoc}.` : ''}`;
    if (x.doneHow === 'jira') return `Done in Jira${x.doneAt ? ' on ' + atF(x.doneAt) : ''}.`;
    if (x.doneHow === 'chat') return 'Done, by what the chat says.';
    if (x.doneHow === 'source') return `Done, by the notes it came from${x.doneAt ? ' (' + atF(x.doneAt) + ')' : ''}.`;
    return 'Done.';
  };
  /* Late is red and due today is bold. How soon the scan read it as wanted is said in plain ink, and only on the legal list,
     where it decides the order: on Dec 27, 2026 all four of one person's tasks said Urgent in red, which told nobody
     where to start. The group a task stands in already says the same. */
  const prioPill = (x, today) => {
    if (x.done) return null;
    const left = today ? leftOf(x, today) : null;
    if (left != null && left <= 0) return el('span', 'cc-pill cc-op-prio ' + (left < 0 ? 'cc-op-prio-late' : 'cc-op-prio-today'), left < 0 ? 'Late' : 'Due today');
    if (!(x.prio in PRIO_RANK) || x.area !== 'legal') return null;
    const p = el('span', 'cc-pill cc-op-prio', x.prio === 'urgent' ? 'Urgent' : x.prio === 'soon' ? 'Soon' : 'Later');
    p.title = 'How soon this needs doing, as the scan read it';
    return p;
  };
  /* the word in front of an item's own date when it has no due date */
  const DATE_WORD = { review: 'Reviewed', bill: 'Received', tax: 'Received', paid: 'Received' };
  const metaOf = (x, today) => {
    const bits = [];
    if (x.kind === 'jira') {
      const where = x.project ? `Jira project ${x.project}` : 'Jira';
      bits.push(x.jstatus ? `${x.jstatus} in ${where}` : `In ${where}`);
      if (x.jprio) bits.push(`${x.jprio} priority`);
    } else if (x.area === 'task') {
      if (x.where) bits.push(x.kind === 'whatsapp' ? `In ${x.where}` : x.where);
      if (x.forWhom) bits.push(`For ${x.forWhom}`);
    }
    if (x.area === 'legal' && x.kind === 'legal') {
      if (x.doc) bits.push(x.doc);
      if (x.party) bits.push(`With ${x.party}`);
      if (x.lkind) bits.push(x.lkind);
      if (x.notices) bits.push(`${x.notices} notices about it`);
    }
    if (x.kind === 'review') {
      if (x.party) bits.push(`From ${x.party}`);
      if (x.score != null) bits.push(`Scored ${x.score}/100${x.band ? ', ' + x.band : ''}`);
      const c = x.counts || {};
      const sev = [['critical', c.critical], ['high', c.high], ['medium', c.medium]].filter(([, n]) => n).map(([k, n]) => `${n} ${k}`);
      if (sev.length) bits.push(sev.join(', '));
    }
    if (x.kind === 'signature') {
      if (x.docKind) bits.push(x.docKind);
      if (x.who) bits.push(`With ${x.who}`);
      if (x.sent) bits.push(`Sent ${dayF(x.sent)}${x.daysOut != null ? `, ${plural(x.daysOut, 'day', 'days')} ago` : ''}`);
      if (x.deadline && !x.due) bits.push(`Deadline ${dayF(x.deadline)}`);
      if (x.copies > 1) bits.push(`${x.copies} copies sent`);
    }
    if (x.kind === 'bill' || x.kind === 'tax') {
      const f = x.fin;
      if (f.amount) bits.push(moneyF(f.amount, f.currency));
      if (!isDay(f.due)) bits.push('No due date in the mail');
      if (f.subject) bits.push(`Mail: ${f.subject}`);
    }
    if (x.kind === 'finished') {
      const f = x.flag;
      if (f.amount) bits.push(moneyF(f.amount));
      if (f.state === 'again') bits.push('Asked again: there are newer messages');
    }
    if (x.kind === 'month') bits.push(x.s.item === 'payroll' ? 'Run payroll for the month' : 'Send the month’s client invoices');
    const when = x.done ? '' : dueText(x, today);
    if (when) bits.push(when);
    else if (!x.done && x.date && !['month', 'contract', 'lapsed', 'signature', 'finished'].includes(x.kind)) bits.push(`${DATE_WORD[x.kind] || 'Raised'} ${dayF(x.date)}`);
    /* each piece is a short sentence: one full stop between them, never two (a mail subject can end on its own) */
    const parts = bits.map((b) => str(b).trim().replace(/\.+$/, '')).filter(Boolean);
    return parts.length ? parts.join('. ') + '.' : '';
  };

  const flagBox = (f, ctx) => {
    const box = el('div', 'cc-op-answer');
    const key = 'flag:' + f.deal_id;
    const r = R.checks;
    const can = Boolean(r.ok && r.data && r.data.can_answer);
    const c = f.check;
    if (f.state === 'again' && c) box.append(el('p', 'cc-rd-note', `${c.by} said Not finished on ${atF(c.at)}${c.reason ? ': ' + c.reason : ''}. The scan flagged it again from newer messages.`));
    if (f.state === 'finished' || f.state === 'not_finished') {
      const line = el('p', 'cc-op-answered ' + (f.state === 'finished' ? 'cc-op-yes' : 'cc-op-no'));
      line.append(el('b', null, f.state === 'finished' ? 'Finished' : 'Not finished'), `, said by ${c.by} on ${atF(c.at)}${c.reason ? ': ' + c.reason : ''}.`);
      box.append(line);
      const acts = el('div', 'cc-op-acts');
      if (f.state === 'finished' && zohoCan()) acts.append(btn('cc-chip', 'Move it to Work Completed in Zoho', () => moveDeal(f)));
      if (can) acts.append(btn('cc-md-go', busy.has(key) ? 'Saving…' : 'Change the answer', () => answer(f, 'clear')));
      if (acts.children.length) box.append(acts);
      if (f.state === 'finished') box.append(el('p', 'cc-rd-note', 'The deal is still at Closed in Zoho until someone moves it to Work Completed; then this flag goes away at the next scan.'));
    } else if (!r.ok) {
      box.append(el('p', 'cc-rd-note', r.p || !r.at ? 'Loading the team’s answers…' : r.status === 403 ? 'Answers to these are for the Accounting role and anyone who manages logins.' : r.err));
    } else if (!can) {
      box.append(el('p', 'cc-rd-note', 'The Accounting role, or someone who manages logins, answers this.'));
    } else {
      const acts = el('div', 'cc-op-acts');
      const asking = st.why.has(f.deal_id);
      if (!asking) {
        acts.append(btn('cc-chip cc-op-yesbtn', busy.has(key) ? 'Saving…' : 'Finished', () => answer(f, 'finished')));
        if (zohoCan()) acts.append(btn('cc-chip', 'Finished: move it to Work Completed in Zoho', () => moveDeal(f)));
        acts.append(btn('cc-chip', 'No, it’s not finished', () => { st.why.set(f.deal_id, ''); st.focusWhy = f.deal_id; redraw(); }));
        box.append(acts);
      } else {
        const wrap = el('div', 'cc-op-why');
        const lab = el('label', null, 'Why is it not finished?');
        const id = `op-why-${ctx || 'x'}-${f.deal_id}`;
        lab.htmlFor = id;
        const ta = el('textarea', 'cc-op-whyin');
        ta.id = id; ta.rows = 2; ta.maxLength = 300; ta.value = st.why.get(f.deal_id) || '';
        ta.placeholder = 'For example: phase 2 starts in January; they asked for one more change.';
        ta.addEventListener('input', () => { st.why.set(f.deal_id, ta.value); save.disabled = ta.value.trim().length < 3; });
        const save = btn('cc-chip cc-op-nobtn', busy.has(key) ? 'Saving…' : 'Save the answer', () => {
          const why = ta.value.trim();
          if (why.length < 3) return;
          answer(f, 'not_finished', why).then((ok) => { if (ok) st.why.delete(f.deal_id); redraw(); });
        });
        save.disabled = ta.value.trim().length < 3;
        const cancel = btn('cc-md-go', 'Cancel', () => { st.why.delete(f.deal_id); redraw(); });
        const row = el('div', 'cc-op-acts');
        row.append(save, cancel);
        wrap.append(lab, ta, row);
        box.append(wrap);
        /* the box takes the focus once, right after "No, it's not finished" was pressed */
        if (st.focusWhy === f.deal_id) { st.focusWhy = ''; root.setTimeout(() => { if (ta.isConnected) ta.focus(); }, 0); }
      }
    }
    if (flash.key === key && flash.msg) box.append(el('p', 'cc-rd-note cc-op-err', flash.msg));
    return box;
  };
  const evidenceOf = (f) => rowsOf('deal_finished_ev').find((e) => e && str(e.deal_id) === f.deal_id) || null;
  const moveDeal = async (f) => {
    const Z = root.CC_ZCHANGE;
    if (!Z || typeof Z.setDealStage !== 'function') return;
    let r = null;
    try { r = await Z.setDealStage({ id: f.deal_id, from: 'Closed', to: 'Work Completed', name: f.deal, account: f.account }); } catch (err) { r = null; }
    if (r && (r.change || r.unchanged) && f.state !== 'finished') await answer(f, 'finished');
    redraw();
  };
  const flagDetail = (f, ctx) => {
    const wrap = el('div', 'cc-op-flag');
    if (f.conclusion) wrap.append(el('p', 'cc-op-concl', f.conclusion));
    const bits = [];
    if (f.flag_at) bits.push(`Flagged from messages up to ${atF(f.flag_at)}`);
    if (f.conf) bits.push(`${f.conf === 'high' ? 'High' : 'Medium'} confidence`);
    if (bits.length) wrap.append(el('p', 'cc-rd-note', bits.join('. ') + '.'));
    const ev = evidenceOf(f);
    if (ev && Array.isArray(ev.quotes) && ev.quotes.length) {
      const d = el('details', 'cc-op-ev');
      d.append(el('summary', null, `What the client said (${ev.quotes.length})`));
      ev.quotes.forEach((q) => { const p = el('p', 'cc-op-evq'); p.append(el('q', null, q.text)); if (q.date) p.append(el('small', null, dayF(q.date))); d.append(p); });
      wrap.append(d);
    }
    wrap.append(flagBox(f, ctx));
    return wrap;
  };

  const zohoDoc = (id, text) => link(ZOHO + 'CustomModule1/' + encodeURIComponent(id), text, 'Open it in Zoho Sign, in Zoho CRM');
  const contractTable = (rows) => {
    const wrap = el('div', 'cc-b2-wrap cc-rd-wrap');
    const t = el('table', 'cc-tbl cc-rd-tbl');
    t.setAttribute('aria-label', 'Signed client deals with no contract on record');
    const hr = el('tr');
    ['Customer', 'Deal', 'Stage', 'What to do'].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    rows.forEach((x) => {
      const tr = el('tr');
      const what = el('td');
      if (x.near) { what.append('A signed document on the customer is not linked to the deal: ', zohoDoc(x.near.id, x.near.name)); } else what.append('Find the signed contract, or get it signed.');
      [x.account || '—', x.deal || 'Deal', x.stage || '—'].forEach((v) => tr.append(el('td', null, v)));
      tr.append(what);
      tb.append(tr);
    });
    t.append(tb); wrap.append(t);
    return wrap;
  };

  /* the agreements that ran out: who, which, when it was sent, and a way to stop asking about one */
  const lapsedTable = (rows) => {
    const wrap = el('div', 'cc-b2-wrap cc-rd-wrap');
    const t = el('table', 'cc-tbl cc-rd-tbl');
    t.setAttribute('aria-label', 'Agreements that expired or were declined and were not sent again');
    const can = canTick('legal', 'lapsed');
    const hr = el('tr');
    ['With', 'Agreement', 'Sent', 'What happened', ...(can ? ['Still wanted?'] : [])].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    rows.forEach((x) => {
      const tr = el('tr');
      const who = el('td', null, x.who === 'No one linked in Zoho' ? 'Nobody linked in Zoho' : x.who); if (x.account && x.account !== x.who) who.append(el('small', null, x.account));
      const doc = el('td'); doc.append(full() ? zohoDoc(x.id, x.kind) : x.kind); doc.append(el('small', null, x.name));
      const sent = el('td', null, x.sent ? dayF(x.sent) : 'Not recorded'); sent.dataset.sort = x.sent || '';
      tr.append(who, doc, sent, el('td', null, x.state === 'declined' ? 'Declined' : 'Expired'));
      if (can) { const c = el('td'); const b = btn('cc-chip', busy.has(x.tickKey) ? 'Saving…' : 'Let it go', () => setTick('legal', x.tickKey, true)); b.title = 'Take it off this list for everyone. Undo it under Done.'; c.append(b); if (flash.key === x.tickKey && flash.msg) c.append(el('small', 'cc-op-err', flash.msg)); tr.append(c); }
      tb.append(tr);
    });
    t.append(tb); wrap.append(t);
    wrap.append(el('p', 'cc-rd-note', 'Newest first. Send it again from Zoho Sign if the agreement is still wanted; the line goes when a new copy is out.'));
    return wrap;
  };

  const itemNode = (x, today) => {
    const li = el('li', 'cc-op-item' + (x.done ? ' cc-op-done' : ''));
    li.dataset.key = x.key;
    const row = el('div', 'cc-op-row');
    const chip = el('span', 'cc-op-src cc-op-src-' + x.kind, x.label);
    const what = el('div', 'cc-op-what');
    const head = el('p', 'cc-op-head');
    const pp = prioPill(x, today);
    if (pp) head.append(pp, ' ');
    head.append(el('b', 'cc-op-title', x.title));
    what.append(head);
    const meta = metaOf(x, today);
    if (meta) { const m = el('p', 'cc-op-meta', meta); if (leftOf(x, today) != null && leftOf(x, today) < 0 && !x.done) m.classList.add('cc-op-late'); what.append(m); }
    if (x.kind === 'legal' && x.why) what.append(el('p', 'cc-op-why-line', x.why));
    if ((x.kind === 'bill' || x.kind === 'tax') && (x.fin.action || x.fin.summary)) what.append(el('p', 'cc-op-why-line', x.fin.action || x.fin.summary));
    if (x.quote && !x.done) { const q = el('q', 'cc-op-quote', x.quote); what.append(q); if (x.area === 'legal' && x.where) what.append(el('p', 'cc-op-meta', x.src === 'email' ? `From the mail “${x.where.replace(/\.+$/, '')}.”` : `In ${x.where.replace(/\.+$/, '')}.`)); }
    if (x.done) { what.append(el('p', 'cc-op-meta', doneLine(x))); if (x.doneQuote) what.append(el('q', 'cc-op-quote', x.doneQuote)); }
    row.append(chip, what, actsOf(x));
    li.append(row);
    if (x.kind === 'finished') li.append(flagDetail(x.flag, 'task'));
    if (x.kind === 'contract' && st.open.has(x.key)) li.append(contractTable(x.rows));
    if (x.kind === 'lapsed' && x.rows && st.open.has(x.key)) li.append(lapsedTable(x.rows));
    if (flash.key === x.key && flash.msg) li.append(el('p', 'cc-rd-note cc-op-err', flash.msg));
    return li;
  };
  /* what can be done with one item: tick it off, undo that, or open where it lives */
  const actsOf = (x) => {
    const acts = el('div', 'cc-op-acts');
    if (x.kind === 'jira') {
      if (x.url) acts.append(link(x.url, 'Open in Jira', 'Mark it done in Jira; it leaves this list at the next scan.'));
    } else if (x.tick) {
      if (canTick(x.tick, x.key)) {
        const saving = x.tick === 'month' ? (root.CC_ROLEDAY && root.CC_ROLEDAY.ticksInfo && root.CC_ROLEDAY.ticksInfo().busy) : busy.has(x.key);
        if (x.done && x.doneHow === 'ticked') acts.append(btn('cc-md-go', saving ? 'Saving…' : 'Undo', () => (x.tick === 'month' ? root.CC_ROLEDAY.tickMonth(x.s, false) : setTick(x.tick, x.key, false))));
        else if (!x.done) acts.append(btn('cc-chip cc-op-donebtn', saving ? 'Saving…' : x.kind === 'bill' ? 'Paid' : 'Done', () => (x.tick === 'month' ? root.CC_ROLEDAY.tickMonth(x.s, true) : setTick(x.tick, x.key, true))));
      }
    } else if (x.kind === 'review') {
      if (tabOk('legal') && root.CC_LEGAL_PAGE && typeof root.CC_LEGAL_PAGE.openDoc === 'function') acts.append(btn('cc-chip', 'Open the review', () => root.CC_LEGAL_PAGE.openDoc(x.docId)));
    } else if (x.kind === 'signature' && x.zsign && full()) {
      acts.append(zohoDoc(x.zsign, 'Open in Zoho Sign'));
    } else if (x.rows && (x.kind === 'contract' || x.kind === 'lapsed')) {
      const open = st.open.has(x.key);
      const b = btn('cc-chip cc-days-btn', open ? 'Hide' : 'Show them', () => { if (st.open.has(x.key)) st.open.delete(x.key); else st.open.add(x.key); redraw(); });
      b.setAttribute('aria-expanded', String(open));
      acts.append(b);
    }
    return acts;
  };

  /* ---------- what the task list holds for this login ---------- */
  const GROUP_NAME = { today: 'Today', week: 'This week', backlog: 'Backlog', older: 'Older, with nothing since', done: 'Done' };
  const GROUP_NOTE = {
    today: 'Late, due today, urgent, under way, or raised in the last two days.',
    week: 'Due in the next seven days, or wanted soon.',
    backlog: 'Open, with no date that presses.',
    older: 'Raised 45 days ago or more, with nothing since. Tick the ones that are done or no longer needed.',
    done: 'Ticked here, closed in Jira, or done by what the chat says.',
  };
  const model = (roles) => {
    const today = todayDay();
    const r = roles instanceof Set ? roles : rolesNow();
    const T = root.CC_TASKS;
    const run = runRow();
    const items = [];
    const notes = [];
    const legal = r.has('legal');
    const acct = r.has('accounting');
    const held = T ? Boolean(T.held) : rowsOf('my_tasks').length > 0;
    const own = held || r.has('marketing') || legal || acct;
    if (!own) return null;

    /* the person's own tasks */
    const mt = dataOf('my_tasks');
    if (held) {
      items.push(...fromTasks(mt.status === 'ok' ? mt.data : [], ticksOf(R.task)));
      if (run && run.jira && run.jira !== 'connected') notes.push(/^not connected/.test(run.jira) ? 'Jira is not connected to the scan yet, so Jira issues are not in this list.' : /^failed/.test(run.jira) ? `Jira did not answer at the last scan${/showing the list from/.test(run.jira) ? ', so its issues are as they stood at the scan before' : ''}.` : '');
      if (run && run.feed === false) notes.push('The chat and call history did not reach the last scan, so tasks from WhatsApp and calls may be missing.');
    } else if (T && T.scanned) notes.push(`Your name is not on the task scan’s list, so nothing from Jira, WhatsApp or your calls is gathered for you.${perms().has('manage') ? '' : ' Ask Hemang to add you.'}`);
    else if (T || !run) notes.push('The hourly task scan has not reached the dashboard yet. Your tasks from Jira, WhatsApp and your calls show here after its first run.');

    /* Legal: reviews waiting, open legal items, signatures and contracts */
    if (legal) {
      const h = history();
      const arrived = root.CC_LEGAL && root.CC_LEGAL.arrivedSigned;
      if (h.ok) items.push(...fromReviews(h.docs, arrived));
      else if (h.allowed === false && h.checked) notes.push('Legal review is not turned on for your login, so reviews of incoming documents waiting to be signed off are not listed. ' + (perms().has('manage') ? 'It is a tick on the Logins screen.' : 'Ask Hemang to turn it on.'));
      else if (h.err) notes.push(h.err);
      const li = dataOf('legal_items');
      if (li.status === 'ok') items.push(...fromLegal(li.data, ticksOf(R.legal), signedList(rowsOf('sign_docs'), rowsOf('sign_done'))));
      const RD = root.CC_ROLEDAY;
      const ld = RD && typeof RD.legalDay === 'function' ? RD.legalDay() : null;
      if (ld && ld.status === 'ok') items.push(...fromSignatures(ld.L, today, ticksOf(R.legal)).filter((x) => x.kind !== 'contract' || ld.dealsOk));
      else if (ld && ld.status === 'loading') notes.push('Loading the Zoho Sign documents…');
    }
    /* Accounting: what falls due in the next few days */
    if (acct) {
      const RD = root.CC_ROLEDAY;
      if (RD && typeof RD.monthStates === 'function') items.push(...fromMonth(RD.monthStates(), today));
      const ai = dataOf('acct_inbox');
      if (ai.status === 'ok') items.push(...finDue(ai.data, ticksOf(R.fin), today));
      const df = dataOf('deal_finished');
      if (df.status === 'ok' && R.checks.ok) items.push(...fromFlags(flagStates(df.data, R.checks.data.checks)));
    }
    return { today, items, groups: groupItems(items, today), notes: notes.filter(Boolean), run, held, legal, acct };
  };

  /* ---------- the card on My day ---------- */
  /* the open ones in three numbers, and the old ones apart: the button beside this line opens the first three */
  const countLine = (c) => `${plural(c.today, 'thing', 'things')} for today, ${intF(c.week)} this week and ${intF(c.backlog)} in the backlog.${c.older ? ` ${plural(c.older, 'older one has', 'older ones have')} had nothing since.` : ''}`;
  let lastModel = null;
  let mdSlot = null;
  let mdOpts = null;
  const kindLabel = (k) => ({ jira: 'Jira', whatsapp: 'WhatsApp', call: 'Calls', telegram: 'Telegram', email: 'Email', note: 'Notes', legal: 'Legal items', review: 'Reviews', signature: 'Signatures', lapsed: 'Expired', contract: 'Contracts', bill: 'Bills', tax: 'Tax notices', finished: 'Finished?', month: 'Month-end' }[k] || k);
  /* `opts` ({ compact, open, setOpen }) on a sales day: the sentence and a button, because the person's own tasks for today
     stand in the day's list (day-list.js, Dec 27, 2026). The whole list is one button away. Legal and accounting lines for
     today are not in that list, so they show here, five at most. Until then this card showed five of everything, and
     before Dec 24 all of it, and could be kept at the top of the page. */
  const TODAY_MAX = 5;
  const drawTasks = (slot, roles, opts) => {
    mdSlot = slot;
    mdOpts = opts || null;
    const mini = Boolean(mdOpts && mdOpts.compact) && !mdOpts.open;
    const m = model(roles);
    lastModel = m;
    if (!m) { slot.replaceChildren(); slot.hidden = true; return false; }
    slot.hidden = false;
    if (m.held) load(R.task, false);
    if (m.legal) { load(R.legal, false); const P = root.CC_LEGAL_PAGE; if (P && typeof P.load === 'function') P.load(false); }
    if (m.acct) { load(R.fin, false); load(R.checks, false); }
    const c = el('section', 'cc-card cc-md-card cc-op-card');
    c.id = 'md-tasks-card';
    const h = el('h2', null, 'Your tasks');
    h.id = 'md-tasks-title';
    c.setAttribute('aria-labelledby', h.id);
    const sub = el('p', 'cc-md-sub');
    const from = [m.held ? 'Jira, your WhatsApp chats and calls' : '', m.legal ? 'the legal mail and chats, Zoho Sign' : '', m.acct ? 'the finance mail, the month-end' : ''].filter(Boolean);
    const cnt = countsOf(m.groups);
    const openN = cnt.today + cnt.week + cnt.backlog; /* what the button opens is what the sentence adds up to */
    sub.textContent = `${countLine(cnt)}${from.length && !mini ? ` From ${from.join('; ')}.` : ''}${m.run && m.run.at ? ` Gathered at ${timeF(m.run.at)} on ${atF(m.run.at)}; the scan runs every hour.` : ''}`;
    c.append(h, sub);
    const kinds = [...new Set(m.items.filter((x) => !x.done).map((x) => x.kind))];
    if (st.kind !== 'all' && !kinds.includes(st.kind)) st.kind = 'all';
    if (kinds.length > 1 && !mini) {
      const chips = el('div', 'cc-op-chips');
      chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Show');
      const chip = (k, label, n) => { const b = btn('cc-chip', `${label} (${intF(n)})`, () => { st.kind = k; redraw(); }); b.setAttribute('aria-pressed', String(st.kind === k)); return b; };
      chips.append(chip('all', 'All', m.items.filter((x) => !x.done).length), ...kinds.map((k) => chip(k, kindLabel(k), m.items.filter((x) => !x.done && x.kind === k).length)));
      c.append(chips);
    }
    const pick = (list) => (mini ? list.filter((x) => x.area !== 'task') : st.kind === 'all' ? list : list.filter((x) => x.kind === st.kind));
    let shown = 0;
    (mini ? ['today'] : ['today', 'week', 'backlog']).forEach((g) => {
      const list = pick(m.groups[g]);
      if (!list.length) return;
      shown += list.length;
      const sec = el('div', 'cc-op-group cc-op-g-' + g);
      const hh = el('h3', null, `${GROUP_NAME[g]} (${intF(list.length)})`);
      hh.title = GROUP_NOTE[g];
      sec.append(hh);
      const ul = el('ul', 'cc-op-list');
      const all = st.all.has(g);
      (all && !mini ? list : list.slice(0, mini ? TODAY_MAX : SHOW)).forEach((x) => ul.append(itemNode(x, m.today)));
      sec.append(ul);
      if (list.length > SHOW && !mini) sec.append(btn('cc-md-go', all ? `Show the first ${SHOW}` : `Show all ${intF(list.length)}`, () => { if (all) st.all.delete(g); else st.all.add(g); redraw(); }));
      c.append(sec);
    });
    if (!shown && !mini) c.append(el('p', 'cc-op-empty', m.items.length ? 'Nothing open here.' : m.held || m.legal || m.acct ? 'Nothing to do on the list right now.' : ''));
    if (mdOpts && mdOpts.compact) {
      const row = el('p', 'cc-md-links');
      if (m.items.length) { const b = btn('cc-chip', mini ? (openN ? `Show the ${intF(openN)} open` : 'Show what is done') : 'Fold the list', () => { if (typeof mdOpts.setOpen === 'function') mdOpts.setOpen(mini); root.setTimeout(() => { const n = document.getElementById('md-tasks-more'); if (n) n.focus({ preventScroll: true }); }, 30); }); b.id = 'md-tasks-more'; b.setAttribute('aria-expanded', String(!mini)); row.append(b); }
      if (row.children.length) c.append(row);
    }
    (mini ? [] : ['older', 'done']).forEach((g) => {
      const list = pick(m.groups[g]);
      if (!list.length) return;
      const d = el('details', 'cc-md-fold cc-op-fold');
      d.open = st.open.has('g:' + g);
      d.addEventListener('toggle', () => { if (d.open) st.open.add('g:' + g); else st.open.delete('g:' + g); });
      d.append(el('summary', null, `${GROUP_NAME[g]} (${intF(list.length)})`), el('p', 'cc-rd-note', GROUP_NOTE[g]));
      const ul = el('ul', 'cc-op-list');
      const all = st.all.has(g);
      (all ? list : list.slice(0, 20)).forEach((x) => ul.append(itemNode(x, m.today)));
      d.append(ul);
      if (list.length > 20) d.append(btn('cc-md-go', all ? 'Show the first 20' : `Show all ${intF(list.length)}`, () => { if (all) st.all.delete(g); else st.all.add(g); redraw(); }));
      c.append(d);
    });
    /* what the list could not read, so a short list is never mistaken for a quiet day */
    const tickWhy = [];
    if (m.held && R.task.at && !R.task.ok) tickWhy.push(`Your done ticks did not load: ${R.task.err}`);
    if (m.legal && R.legal.at && !R.legal.ok && R.legal.status !== 403) tickWhy.push(`The legal ticks did not load: ${R.legal.err}`);
    if (m.acct && R.fin.at && !R.fin.ok) tickWhy.push(`The finance ticks did not load: ${R.fin.err}`);
    if (m.acct && R.checks.at && !R.checks.ok) tickWhy.push(`The answers on finished projects did not load: ${R.checks.err}`);
    if (m.acct && root.CC_ROLEDAY && root.CC_ROLEDAY.tickNote) { const n = root.CC_ROLEDAY.tickNote(); if (n && m.items.some((x) => x.kind === 'month')) tickWhy.push(n); }
    [...(mini ? [] : m.notes), ...tickWhy].forEach((t) => c.append(el('p', 'cc-rd-note', t)));
    if (mini) { slot.replaceChildren(c); return true; }
    if (m.acct && !m.items.some((x) => x.kind === 'month' && !x.done) && root.CC_ROLEDAY && root.CC_ROLEDAY.rules) {
      const line = root.CC_ROLEDAY.rules.monthLine(root.CC_ROLEDAY.monthStates());
      if (line) c.append(el('p', 'cc-rd-note', `Month-end: ${line} It joins this list five days before.`));
    }
    const foot = el('p', 'cc-md-links');
    if (m.legal && tabOk('legal')) foot.append(btn('cc-md-go', 'Review a document in Legal review', () => goTab('legal')));
    if (m.acct && tabOk('acct')) foot.append(btn('cc-md-go', 'Open the Accounting tab', () => goTab('acct')));
    if (foot.children.length) c.append(foot);
    const how = el('details', 'cc-md-how');
    how.append(el('summary', null, 'Where these come from'));
    [
      m.held ? 'Your own tasks: Jira issues assigned to you; what your WhatsApp chats say you have to do (each with the words it came from); and what you took on in calls, Telegram or email, as the team’s assistant noted it. Only your login opens this list.' : '',
      m.legal ? 'Legal: reviews of incoming agreements that the scan made on its own and nobody has signed off; legal items read from the e-signature mail, the team’s email threads and the legal chat; documents out for signature in Zoho Sign; and signed client deals with no contract on record.' : '',
      m.acct ? 'Accounting: payroll and client invoices from five days before the 1st; bills and tax notices from the finance mail due within a week (or with no due date, for two weeks after they came); and projects the scan read as finished, to answer before the next invoice.' : '',
      'Done marks it done for you, with your name and the time, and can be undone. A Jira issue is done in Jira. Nothing here changes Zoho.',
    ].filter(Boolean).forEach((t) => how.append(el('p', 'cc-md-sub', t)));
    c.append(how);
    slot.replaceChildren(c);
    return true;
  };
  const verdict = (roles) => {
    const m = lastModel || model(roles);
    if (!m) return '';
    const cnt = countsOf(m.groups);
    let line = countLine(cnt);
    if (!m.items.length) line = m.notes[0] || 'Nothing on your list right now.';
    return line;
  };

  /* ---------- My day for someone who manages logins: is this project finished? ---------- */
  const drawManager = (slot, roles) => {
    if (!slot) return false;
    const r = roles instanceof Set ? roles : rolesNow();
    const df = dataOf('deal_finished');
    if (!perms().has('manage') || !full() || r.has('accounting') || df.status !== 'ok' || !df.data.length) { slot.replaceChildren(); slot.hidden = true; return false; }
    load(R.checks, false);
    if (!R.checks.ok) { slot.replaceChildren(); slot.hidden = true; return false; }
    const open = flagStates(df.data, R.checks.data.checks).filter(openFlag);
    if (!open.length) { slot.replaceChildren(); slot.hidden = true; return false; }
    slot.hidden = false;
    const c = el('section', 'cc-card cc-md-card cc-op-card');
    c.id = 'md-finished-card';
    const h = el('h2', null, 'Does this project look finished?');
    h.id = 'md-finished-title';
    c.setAttribute('aria-labelledby', h.id);
    c.append(h, el('p', 'cc-md-sub', `The hourly scan read ${open.length === 1 ? 'this client’s' : 'these clients’'} recent messages as saying the work is done. Confirm or correct it, so the accountant knows whether to keep billing.`));
    const ul = el('ul', 'cc-op-list');
    open.slice(0, 5).forEach((f) => {
      const li = el('li', 'cc-op-item');
      const row = el('div', 'cc-op-row');
      const what = el('div', 'cc-op-what');
      what.append(el('p', 'cc-op-head', null));
      what.firstChild.append(el('b', 'cc-op-title', `${f.deal || 'Project'}${f.account ? ', ' + f.account : ''}`));
      if (f.amount) what.append(el('p', 'cc-op-meta', moneyF(f.amount)));
      row.append(el('span', 'cc-op-src cc-op-src-finished', 'Finished?'), what, el('div', 'cc-op-acts'));
      li.append(row, flagDetail(f, 'md'));
      ul.append(li);
    });
    c.append(ul);
    if (open.length > 5 && tabOk('acct')) { const p = el('p', 'cc-md-links'); p.append(btn('cc-md-go', `All ${intF(open.length)} on the Accounting tab`, () => goTab('acct'))); c.append(p); }
    slot.replaceChildren(c);
    return true;
  };

  /* ---------- the Accounting tab: the finance mail and the projects that may be finished ---------- */
  const td = (text, cls) => el('td', cls || null, text == null || text === '' ? '—' : text);
  const table = (label, heads, rows, cells) => {
    const wrap = el('div', 'cc-b2-wrap cc-rd-wrap');
    const t = el('table', 'cc-tbl cc-rd-tbl cc-op-tbl');
    t.setAttribute('aria-label', label);
    const hr = el('tr');
    heads.forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    rows.forEach((r) => { const tr = el('tr'); cells(r).forEach((c) => tr.append(typeof c === 'string' ? td(c) : c)); tb.append(tr); });
    t.append(tb); wrap.append(t);
    return wrap;
  };
  const finTickCell = (r, label) => {
    const c = el('td', 'cc-op-tickcell');
    if (canTick('fin', r.key)) {
      const saving = busy.has(r.key);
      if (r.done) c.append(btn('cc-md-go', saving ? 'Saving…' : 'Undo', () => setTick('fin', r.key, false)));
      else c.append(btn('cc-chip cc-op-donebtn', saving ? 'Saving…' : label, () => setTick('fin', r.key, true)));
    } else if (r.done) c.append(el('span', 'cc-md-dim', 'Done'));
    if (flash.key === r.key && flash.msg) c.append(el('small', 'cc-op-err', flash.msg));
    return c;
  };
  const mailCell = (r) => { const c = el('td'); c.append(document.createTextNode(r.subject || 'Finance mail')); c.append(el('small', null, [atF(r.at), r.box ? `to ${r.box}@` : ''].filter(Boolean).join(', '))); return c; };
  const whatCell = (r) => { const c = el('td'); c.append(el('b', null, r.party || r.label)); if (r.action || r.summary) c.append(el('small', null, r.action || r.summary)); return c; };
  const amountCell = (r) => (r.amount ? td(moneyF(r.amount, r.currency), 'cc-rd-num') : td('Not in the mail', 'cc-rd-miss'));
  const dueCell = (r, today) => {
    if (!isDay(r.due)) return td('No due date');
    const left = gap(today, r.due);
    const c = el('td', left < 0 ? 'cc-rd-late' : null, dayF(r.due));
    c.append(el('small', null, left < 0 ? `${plural(-left, 'day', 'days')} late` : left === 0 ? 'today' : `in ${plural(left, 'day', 'days')}`));
    return c;
  };
  const drawInbox = (slot) => {
    const c = el('article', 'cc-card cc-op-acct');
    c.id = 'acct-inbox-card';
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, 'Finance mail: bills, payments and tax notices'));
    c.append(head);
    const ai = dataOf('acct_inbox');
    const run = runRow();
    if (ai.status !== 'ok') {
      head.append(el('p', null, ai.status === 'loading' ? 'Loading…' : ai.scope ? 'The finance mail is not part of this login’s data.' : 'The finance mail has not reached the dashboard yet. The hourly scan reads it from the team mailboxes once the laptop feed passes it on.'));
      slot.replaceChildren(c);
      return;
    }
    load(R.fin, false);
    const today = todayDay();
    const g = finGroups(ai.data, ticksOf(R.fin), today);
    head.append(el('p', null, `${plural(g.pay.length, 'bill or tax notice is', 'bills and tax notices are')} open${g.late ? ` (${intF(g.late)} late)` : ''}, ${plural(g.received.length, 'payment', 'payments')} received to record. Read from automated finance mail by the hourly scan${run && run.at ? `, last at ${timeF(run.at)} on ${atF(run.at)}` : ''}. Pay for contractors and employees is never listed here.`));
    const sec = (title, note, rows, heads, cells, key, folded) => {
      if (!rows.length && folded) return;
      const box = folded ? el('details', 'cc-md-fold cc-op-fold') : el('div', 'cc-op-group');
      if (folded) { box.open = st.open.has(key); box.addEventListener('toggle', () => { if (box.open) st.open.add(key); else st.open.delete(key); }); box.append(el('summary', null, `${title} (${intF(rows.length)})`)); } else box.append(el('h4', null, `${title} (${intF(rows.length)})`));
      if (note) box.append(el('p', 'cc-rd-note', note));
      if (rows.length) box.append(table(title, heads, rows, cells)); else box.append(el('p', 'cc-op-empty', 'None right now.'));
      c.append(box);
    };
    sec('To pay', 'The soonest due first. Paid marks it paid for everyone, with your name.', g.pay, ['What', 'Amount', 'Due', 'From the mail', ''], (r) => [whatCell(r), amountCell(r), dueCell(r, today), mailCell(r), finTickCell(r, r.kind === 'tax_notice' ? 'Handled' : 'Paid')], 'fin:pay', false);
    sec('Payments received', 'Record each in the books, then mark it.', g.received, ['From', 'Amount', 'From the mail', ''], (r) => [whatCell(r), amountCell(r), mailCell(r), finTickCell(r, 'Recorded')], 'fin:recv', false);
    sec('Other finance mail', 'Invoices we sent, payments we made and receipts: for the record.', g.other, ['What', 'Amount', 'From the mail', ''], (r) => [whatCell(r), amountCell(r), mailCell(r), finTickCell(r, 'Done')], 'fin:other', true);
    sec('Done', 'Marked on the dashboard. Undo puts one back.', g.done, ['What', 'Amount', 'Marked', ''], (r) => [whatCell(r), amountCell(r), td(`${r.doneBy}, ${atF(r.doneAt)}`), finTickCell(r, 'Done')], 'fin:done', true);
    if (R.fin.at && !R.fin.ok) c.append(el('p', 'cc-rd-note', R.fin.status === 403 ? 'The Accounting role, or someone who manages logins, marks these.' : `Who marked what did not load: ${R.fin.err}`));
    else if (R.fin.ok && !R.fin.data.can_all) c.append(el('p', 'cc-rd-note', 'The Accounting role, or someone who manages logins, marks these.'));
    slot.replaceChildren(c);
  };
  const drawFinished = (slot) => {
    const c = el('article', 'cc-card cc-op-acct');
    c.id = 'acct-finished-card';
    const head = el('div', 'cc-card-head');
    head.append(el('h3', null, 'Projects that may be finished'));
    c.append(head);
    const df = dataOf('deal_finished');
    if (df.status !== 'ok') {
      head.append(el('p', null, df.status === 'loading' ? 'Loading…' : df.scope ? 'Not part of this login’s data.' : 'The scan has not looked at the signed deals yet.'));
      slot.replaceChildren(c);
      return;
    }
    load(R.checks, false);
    if (!R.checks.ok) {
      head.append(el('p', null, R.checks.p || !R.checks.at ? 'Loading the team’s answers…' : R.checks.status === 403 ? 'These are for logins with the accounting data.' : `The team’s answers did not load: ${R.checks.err}`));
      slot.replaceChildren(c);
      return;
    }
    const states = flagStates(df.data, R.checks.data.checks);
    const open = states.filter(openFlag);
    const done = states.filter((f) => !openFlag(f));
    head.append(el('p', null, states.length ? `Check before the next invoice: the hourly scan read ${open.length === 1 ? 'this client’s' : 'these clients’'} recent messages as saying the work is done. ${plural(open.length, 'project waits', 'projects wait')} for an answer${done.length ? `, ${intF(done.length)} answered` : ''}. Finished means the deal moves on to collecting and settling; Not finished keeps the billing as it is.` : 'No signed client deal reads as finished right now. The scan checks each one every hour against the client’s recent messages.'));
    const list = (arr) => {
      const ul = el('ul', 'cc-op-list');
      arr.forEach((f) => {
        const li = el('li', 'cc-op-item');
        const row = el('div', 'cc-op-row');
        const what = el('div', 'cc-op-what');
        const hd = el('p', 'cc-op-head');
        hd.append(el('b', 'cc-op-title', f.deal || 'Project'));
        what.append(hd, el('p', 'cc-op-meta', [f.account, f.amount ? moneyF(f.amount) : 'No Amount in Zoho'].filter(Boolean).join('. ') + '.'));
        const acts = el('div', 'cc-op-acts');
        if (full() && f.deal_id) acts.append(link(ZOHO + 'Potentials/' + encodeURIComponent(f.deal_id), 'Open in Zoho', 'The deal in Zoho CRM'));
        row.append(el('span', 'cc-op-src cc-op-src-finished', f.state === 'finished' ? 'Finished' : f.state === 'not_finished' ? 'Not finished' : 'Finished?'), what, acts);
        li.append(row, flagDetail(f, 'acct'));
        ul.append(li);
      });
      return ul;
    };
    if (open.length) c.append(list(open));
    if (done.length) {
      const d = el('details', 'cc-md-fold cc-op-fold');
      d.open = st.open.has('flags:done');
      d.addEventListener('toggle', () => { if (d.open) st.open.add('flags:done'); else st.open.delete('flags:done'); });
      d.append(el('summary', null, `Answered (${intF(done.length)})`), list(done));
      c.append(d);
    }
    if (!full()) c.append(el('p', 'cc-rd-note', 'You see the scan’s conclusion; the client’s own words behind it stay with the team.'));
    slot.replaceChildren(c);
  };
  const acctSlots = () => {
    const sec = document.getElementById('acct');
    if (!sec) return null;
    let inbox = document.getElementById('acct-inbox');
    let fin = document.getElementById('acct-finished');
    if (!inbox) { inbox = el('div', 'cc-rd-slot'); inbox.id = 'acct-inbox'; const after = document.getElementById('acct-month'); if (after && after.parentNode === sec) after.after(inbox); else sec.prepend(inbox); }
    if (!fin) { fin = el('div', 'cc-rd-slot'); fin.id = 'acct-finished'; inbox.after(fin); }
    return { inbox, fin };
  };
  const drawAcctTab = () => {
    const s = acctSlots();
    if (!s) return;
    drawInbox(s.inbox);
    drawFinished(s.fin);
  };

  /* ---------- redraws ---------- */
  let queued = false;
  function redraw() {
    if (queued) return;
    queued = true;
    root.setTimeout(() => {
      queued = false;
      /* someone typing why a project is not finished keeps their place through a redraw */
      const act = document.activeElement;
      const keep = act && act.classList && act.classList.contains('cc-op-whyin') ? { id: act.id, s: act.selectionStart, e: act.selectionEnd } : null;
      const on = typeof dash.activeTab === 'function' ? dash.activeTab() : null;
      if (on === 'acct' || on == null) drawAcctTab(); else if (typeof dash.stale === 'function') dash.stale('acct');
      if (on === 'myday' || on == null) {
        if (root.CC_MYDAY && typeof root.CC_MYDAY.render === 'function') root.CC_MYDAY.render();
        else if (mdSlot) drawTasks(mdSlot, rolesNow(), mdOpts);
      } else if (typeof dash.stale === 'function') dash.stale('myday');
      if (keep) { const n = document.getElementById(keep.id); if (n && document.activeElement !== n) { n.focus(); try { n.setSelectionRange(keep.s, keep.e); } catch (err) { /* nothing to restore */ } } }
    }, 0);
  }

  /* The person's own tasks for My day's list (day-list.js): what is for today, what is ticked off, and the pieces to draw
     one with. Only their own work: the legal and accounting lines keep their own list. `ready` once the ticks are in, or
     when there is nothing to wait for. */
  const day = (roles) => {
    const m = model(roles);
    if (!m || !m.held) return { ready: Boolean(rowsOf('my_tasks').length || root.CC_TASKS) || !m, today: [], done: [] };
    load(R.task, false);
    const own = (list) => list.filter((x) => x.area === 'task');
    return { ready: Boolean(R.task.at), day: m.today, today: own(m.groups.today), done: own(m.groups.done) };
  };
  root.CC_OPS = { rules, drawTasks, drawManager, verdict, day, metaOf, actsOf, prioPill, redraw, reload: () => { Object.values(R).forEach((r) => { r.at = 0; }); redraw(); } };
  const begin = () => {
    dash.onData(() => drawAcctTab(), 'acct');
    document.addEventListener('cc-signin', () => { Object.values(R).forEach((r) => { r.at = 0; r.ok = false; r.data = null; }); });
    document.addEventListener('cc-legal-history', () => redraw());
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin); else begin();
}(typeof window !== 'undefined' ? window : null));
