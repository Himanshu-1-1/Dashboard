/* Platform Providers (#pt; Hemang, Dec 4, 2026, as Partners; renamed and reworked Dec 18, 2026). One place per company: what they offer, what they told us about themselves,
   and what we only inferred, so a call with a partner (theAppPlace (TAP) Innovations, say) starts from one page.

   Which companies (Hemang, Dec 4, 2026: every Account with data): every Zoho Account carrying a Sourcing Model or
   an Account Type (dataset `account_caps`), grouped by kind. Clients are listed too, under their own chip.

   Sources, each labelled on the page so a reader can tell what the company said from what we worked out:
     They told us   - `acct_intel` rows of kind "told" (points read out of their calls and emails; sealed),
                      Fireflies' own summaries of recorded calls with their people (`ff_summaries`; sealed),
                      their email, Telegram and WhatsApp messages from the Chief of Staff feed (`cos_feed`, fetched
                      once through window.CC_LAZY), and the bot's conversation notes on their people (`contact_notes`).
     In Zoho        - the capability fields on the Account (Dec 3, 2026), Description, Account Type, contacts,
                      deals, Zoho Sign agreements and meetings.
     We inferred    - `acct_intel` rows of kind "inferred", the Capability Confidence of the Zoho fields, and the
                      Akhani LLC Capability Map entries for their people (`res_people`).
   Every source is optional: a build without it shows the rest and names what is missing.

   Platform providers (Hemang, Dec 18, 2026, after Mack's call that day): the tab opens on the firms worth sending work
   to, never all 1,200 companies. Recommended people come from the daily drafts job, which reads each person in the two
   campaigns who has talked with us and says whether they or their firm could deliver work for our clients
   (scripts/provider_read.mjs); the page scores them on communication, our actual relationship, depth, warmth and the
   quality of work we expect, each with its reason (artifact/providers-rules.js). Mack's Partner Tier on the Account
   (Premium, Second tier, Pursue, Not a platform provider) is set here by anyone who may change Zoho and decides the order.
   What Claude added to a company's capabilities in Zoho is listed on its profile with an Undo.

   Public passcode-locked site only. Loads after notes-engine.js and search.js (names open the contact brief through
   window.CC_BRIEF) and before rowlinks.js. Read-only: corrections are made in Zoho. */
(() => {
  if (window.CC_PARTNERS) return;
  window.CC_PARTNERS = true;
  const dash = window.dash;
  if (!dash) return;

  /* account_caps keeps multi-selects as arrays: Capability Areas such as "Lean, Process, Fractional" carry commas,
     so the page's usual comma-joined text would split them wrongly. */
  dash.loader('account_caps', {
    description: 'Zoho Accounts with a Sourcing Model or an Account Type, with their capability fields; a lookup becomes its name (and _id), a multi-select stays a list.',
    fn: ({ answer }) => {
      const a = typeof answer === 'string' ? (answer.trim() ? JSON.parse(answer) : {}) : (answer || {});
      if (a.status === 'error' || (a.code && !a.data)) throw new Error(a.message || a.code || 'Zoho CRM refused the query');
      const body = a.data && !Array.isArray(a.data) ? a.data : a;
      const list = Array.isArray(body.data) ? body.data : [];
      const rows = list.map((r) => {
        const o = {};
        for (const [k, v] of Object.entries(r)) {
          if (Array.isArray(v)) o[k] = v.map((x) => (x && typeof x === 'object' ? x.name : x)).filter((x) => x != null && x !== '');
          else if (v && typeof v === 'object') { o[k] = v.name ?? null; o[k + '_id'] = v.id ?? null; }
          else o[k] = v;
        }
        return o;
      });
      return { columns: rows.length ? Object.keys(rows[0]) : [], rows, cut: Boolean(body.info && body.info.more_records) };
    },
  });

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const PAGE = 40;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return dash.data(id) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const A = window.CC_APPS; /* what each app brings and what it is called */
  const has = (id) => dataOf(id).status === 'ok' && rowsOf(id).length > 0;
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const blank = (v) => v == null || v === '' || v === 'null' || (Array.isArray(v) && !v.length);
  const list = (v) => (Array.isArray(v) ? v : blank(v) ? [] : String(v).split(/;\s*/)).filter(Boolean);
  /* A plain day is read at midday so it never shows as the day before in Central time. */
  const dayF = (s) => {
    if (blank(s)) return null;
    const t = typeof s === 'number' ? s : /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? Date.parse(s + 'T12:00:00Z') : Date.parse(s);
    return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }) : null;
  };
  const tOf = (s) => { if (blank(s)) return 0; if (typeof s === 'number') return s; const t = /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? Date.parse(s + 'T12:00:00Z') : Date.parse(s); return Number.isFinite(t) ? t : 0; };
  const LEGAL = new Set(['inc', 'llc', 'ltd', 'limited', 'corp', 'corporation', 'co', 'company', 'pvt', 'private', 'plc', 'gmbh', 'llp', 'pllc', 'the']);
  const normCo = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&amp;|&/g, ' and ').split(/[^a-z0-9]+/).filter((w) => w && !LEGAL.has(w)).join(' ');
  const slugOf = (s) => normCo(s).replace(/ /g, '-') || 'account';
  const webHost = (u) => { const s = String(u || '').trim().replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0]; return s && s.includes('.') ? s.toLowerCase() : null; };
  const href = (u) => (blank(u) ? null : /^https?:\/\//i.test(u) ? u : 'https://' + String(u).trim());
  const link = (text, url, cls) => { const a = el('a', cls || null, text); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; };

  /* ---------- kinds ---------- */
  /* One company can be several things (a referral partner that is also a client); the first match is its main kind,
     the rest show as extra pills. */
  const SUPPLY = new Set(['Partner-delivered', 'Staffing vendor', 'Platform resell/implement', 'Advisor']);
  const KINDS = [
    { key: 'ours', label: 'Our company', test: (a) => a.sourcing === 'In-house' || a.types.includes('Home Account') },
    { key: 'supplier', label: 'Delivers work', test: (a) => SUPPLY.has(a.sourcing) || a.types.includes('Vendor') || a.types.includes('Platform Provider') },
    { key: 'partner', label: 'Referral partner', test: (a) => a.types.includes('Referral Partner') || a.types.includes('Strategic Partnership') || a.sourcing === 'Referral only' },
    { key: 'network', label: 'Network', test: (a) => a.sourcing === 'Network contact' },
    { key: 'client', label: 'Client', test: (a) => a.sourcing === 'Client' || a.types.includes('Client') },
  ];
  const KIND = new Map(KINDS.map((k) => [k.key, k]));

  /* ---------- the model, rebuilt when a source changes ---------- */
  const SOURCES = ['account_caps', 'qa_contact_rows', 'deals_tagged', 'agreements', 'all_meetings', 'ff_summaries', 'contact_notes', 'res_people', 'acct_intel', 'fn_drafts', 'introductions'];
  let model = null;
  let built = null;
  const sig = () => SOURCES.map((id) => { const d = dataOf(id); return d.status + ':' + (Array.isArray(d.data) ? d.data.length : 0); }).join('|');

  const build = () => {
    const s = sig();
    if (model && built === s) return model;
    built = s;
    const raw = rowsOf('account_caps');
    if (!raw.length) { model = { ready: false, status: dataOf('account_caps').status }; return model; }
    const acc = new Map();
    const byName = new Map();
    raw.forEach((r) => {
      const a = {
        id: String(r.id), name: r.Account_Name || '—', nname: normCo(r.Account_Name), website: r.Website || null, li: r.Company_LinkedIn || null,
        desc: blank(r.Description) ? null : r.Description, industries: r.Industries || null, size: r.No_Of_employees || null,
        types: list(r.Account_Type_s), priority: blank(r.Priority) ? null : String(r.Priority), tags: list(r.Tag),
        caps: list(r.Capability_Areas), skills: blank(r.Skills_Tools) ? null : r.Skills_Tools, certs: blank(r.Certifications) ? null : r.Certifications,
        rate: blank(r.Rate_Commercial_Terms) ? null : r.Rate_Commercial_Terms, coverage: blank(r.Coverage) ? null : r.Coverage,
        jobs: blank(r.Jobs_Delivered_With_Us) ? null : Number(r.Jobs_Delivered_With_Us), verified: blank(r.Capabilities_Verified_On) ? null : r.Capabilities_Verified_On,
        capNotes: blank(r.Capability_Notes) ? null : r.Capability_Notes, conf: blank(r.Capability_Confidence) ? null : r.Capability_Confidence,
        sourcing: blank(r.Sourcing_Model) ? null : r.Sourcing_Model, avail: blank(r.Availability) ? null : r.Availability, quality: blank(r.Quality_Rating) ? null : r.Quality_Rating,
        modified: r.Modified_Time || null, tier: blank(r.Partner_Tier) || r.Partner_Tier === '-None-' ? null : String(r.Partner_Tier),
        cands: [], people: [], deals: [], agreements: [], meetings: [], calls: [], notes: [], mapRows: [], told: [], inferred: [],
      };
      a.kinds = KINDS.filter((k) => k.test(a)).map((k) => k.key);
      if (!a.kinds.length) a.kinds = ['other'];
      a.kind = a.kinds[0];
      acc.set(a.id, a);
      if (a.nname && !byName.has(a.nname)) byName.set(a.nname, a);
    });
    const contactAcc = new Map();
    rowsOf('qa_contact_rows').forEach((z) => {
      const a = z.account_id && acc.get(String(z.account_id));
      if (!a) return;
      contactAcc.set(String(z.id), a);
      a.people.push(z);
    });
    rowsOf('deals_tagged').forEach((d) => {
      const a = (d.account_id && acc.get(String(d.account_id))) || (d.contact_id && contactAcc.get(String(d.contact_id)));
      if (a) a.deals.push(d);
    });
    rowsOf('agreements').forEach((g) => {
      const a = (g.account_id && acc.get(String(g.account_id))) || (g.contact_id && contactAcc.get(String(g.contact_id)));
      if (a && !a.agreements.some((x) => x.key === g.key)) a.agreements.push(g);
    });
    const now = Date.now();
    /* booked or held with their people, from the page's one list of meetings: the calendars and Zoho */
    rowsOf('all_meetings').forEach((m) => {
      const on = m.seen.filter((x) => (A.held(x) === 'calendar' && !x.off) || A.held(x) === 'log');
      const with_ = new Map(); new Set(on.flatMap((x) => x.z.concat(x.also || []))).forEach((id) => { const a = contactAcc.get(id); if (a) with_.set(a, (with_.get(a) || []).concat(a.people.find((p) => String(p.id) === id).name)); });
      const t = Date.parse(m.at); const log = on.every((x) => A.held(x) === 'log') ? on[0] : null; /* what Zoho says counts for something only where no calendar has it */
      with_.forEach((who, a) => a.meetings.push({ t, title: m.title || 'Meeting', who: who.join(', '), status: log && !log.done ? log.state || null : null, future: t > now }));
    });
    const callSeen = new Map();
    rowsOf('ff_summaries').forEach((c) => {
      const a = c.zid && contactAcc.get(String(c.zid));
      if (!a) return;
      const seen = callSeen.get(a.id) || new Set();
      callSeen.set(a.id, seen);
      const z = a.people.find((p) => String(p.id) === String(c.zid));
      const prior = a.calls.find((x) => x.ff === c.ff);
      if (prior) { if (z && !prior.with.includes(z.name)) prior.with.push(z.name); return; }
      seen.add(c.ff);
      a.calls.push({ ff: c.ff, t: Date.parse(c.at) || 0, title: c.title || 'Recorded call', mins: c.mins || null, summary: c.summary || null, actions: c.actions || null, with: z ? [z.name] : [] });
    });
    const eng = window.CC_NOTES;
    if (eng) {
      rowsOf('contact_notes').forEach((r) => {
        if (eng.isBotNote && !eng.isBotNote(r)) return;
        const a = r.Parent_Id_id && contactAcc.get(String(r.Parent_Id_id));
        if (!a) return;
        const n = eng.parseNote(r);
        a.notes.push({ id: n.id, on: n.on, person: n.person, story: String(n.story || '').replace(/^[A-Z][a-z]{2} \d{1,2}, \d{4}:\s*/, ''), messages: n.messages, next: n.next, contactId: n.contactId });
      });
    }
    rowsOf('res_people').forEach((p) => {
      if ((p.kind !== 'person' && p.kind !== 'unconnected') || (!p.caps && !p.detail)) return;
      const a = (p.zid && contactAcc.get(String(p.zid))) || (p.org && byName.get(normCo(p.org))) || null;
      if (a && !a.mapRows.some((x) => x.n === p.n)) a.mapRows.push({ n: p.n, caps: list(p.caps), detail: p.detail || null, conf: p.conf || null, src: p.src || null, grp: p.grp || null, agr: Boolean(p.agr) });
    });
    rowsOf('acct_intel').forEach((r) => { const a = acc.get(String(r.aid)); if (!a) return; (r.kind === 'inferred' ? a.inferred : a.told).push(r); });
    /* recommended people: the drafts job's provider read on everyone in the two campaigns who has talked with us */
    const introBy = new Map();
    rowsOf('introductions').forEach((r) => { const k = r.Introduced_By_Contact_id && String(r.Introduced_By_Contact_id); if (k) introBy.set(k, (introBy.get(k) || 0) + 1); });
    const zRow = new Map(rowsOf('qa_contact_rows').map((z) => [String(z.id), z]));
    rowsOf('fn_drafts').forEach((d) => {
      if (d.kind_row !== 'draft' || !d.provider || !d.pf) return;
      const zid = String(d.zid); const z = zRow.get(zid) || {};
      const deals = rowsOf('deals_tagged').filter((x) => String(x.contact_id) === zid || (d.account_id && String(x.account_id) === String(d.account_id)));
      const c = {
        zid, name: d.name || z.name || '—', title: d.title || z.title || null, company: d.company || z.account || null, account_id: d.account_id ? String(d.account_id) : null,
        provider: d.provider, pf: d.pf, rel: d.rel || z.rel || '', b2b: Boolean(d.b2b), priority: z.priority || null, owner: z.assigned || null,
        signed: rowsOf('agreements').some((g) => String(g.contact_id) === zid && g.kind === 'Referral agreement' && g.state === 'Signed'),
        intros: introBy.get(zid) || 0, clientDeal: deals.some((x) => x.kind === 'Client' && !/lost/i.test(String(x.stage || ''))),
      };
      let a = c.account_id && acc.get(c.account_id);
      if (!a) {
        /* a company not among the Accounts with a Sourcing Model or Account Type, or a person with no company in Zoho */
        const id = c.account_id || 'p:' + zid;
        a = acc.get(id);
        if (!a) {
          a = { id, name: c.account_id ? (c.company || '—') : `${c.name}${c.company ? ' (' + c.company + ')' : ''}`, nname: normCo(c.company), website: null, li: null, desc: null, industries: null, size: null,
            types: [], priority: null, tags: [], caps: [], skills: null, certs: null, rate: null, coverage: null, jobs: null, verified: null, capNotes: null, conf: null, sourcing: null, avail: null, quality: null,
            modified: null, tier: null, cands: [], people: [], deals: [], agreements: [], meetings: [], calls: [], notes: [], mapRows: [], told: [], inferred: [], kinds: ['other'], kind: 'other', pseudo: true, noAccount: !c.account_id };
          acc.set(id, a);
        }
      }
      a.cands.push(c);
    });
    const all = [...acc.values()];
    all.forEach((a) => {
      a.slug = slugOf(a.name);
      a.meetings.sort((x, y) => y.t - x.t);
      a.calls.sort((x, y) => y.t - x.t);
      a.notes.sort((x, y) => String(y.on).localeCompare(String(x.on)));
      a.told.sort((x, y) => tOf(y.at) - tOf(x.at));
      const last = Math.max(0, ...a.meetings.filter((m) => !m.future).map((m) => m.t), ...a.calls.map((c) => c.t), ...a.notes.map((n) => tOf(n.on)));
      a.last = last || null;
      a.signed = a.agreements.some((g) => g.kind === 'Referral agreement' && g.state === 'Signed');
      a.heard = a.told.length + a.calls.length + a.notes.length;
      a.depth = a.heard * 4 + a.people.length + a.deals.length * 2 + (a.caps.length ? 2 : 0) + (a.skills ? 2 : 0) + a.mapRows.length;
      a.gaps = gapsOf(a);
      const ct = Math.max(0, ...a.cands.map((c) => Math.max(tOf(c.pf.last_them), tOf(c.pf.last_us))));
      if (ct > (a.last || 0)) a.last = ct;
    });
    const slugs = new Map();
    all.slice().sort((x, y) => y.depth - x.depth || x.id.localeCompare(y.id)).forEach((a) => {
      const n = slugs.get(a.slug) || 0;
      slugs.set(a.slug, n + 1);
      if (n) a.slug = a.slug + '-' + (n + 1);
    });
    model = { ready: true, all, byId: acc, bySlug: new Map(all.map((a) => [a.slug, a])) };
    return model;
  };

  /* What a partner profile is still missing, so the gap is visible where the call is prepared. Only kinds we would
     send work to are checked for commercials; a referral partner needs an agreement, not a rate. */
  const gapsOf = (a) => {
    const g = [];
    const sends = a.kind === 'supplier';
    const refers = a.kinds.includes('partner') || sends;
    if (a.kind === 'client' || a.kind === 'ours') return g;
    if (a.noAccount) { g.push('Their company is not an Account in Zoho, so it cannot be tiered or given capabilities'); return g; }
    if (!a.caps.length && !a.skills) g.push('No capabilities recorded in Zoho');
    if (a.conf && /inferred from/i.test(a.conf)) g.push('Capabilities only inferred from a job title');
    if (a.conf && /by claude/i.test(a.conf)) g.push('Capabilities only inferred by Claude from conversations: confirm them on the next call');
    if (refers && !a.signed) g.push('No signed referral agreement in Zoho Sign');
    if (sends && !a.rate) g.push('No rate or commercial terms');
    if (sends && !a.avail) g.push('Availability not known');
    if (sends && (!a.verified || Date.now() - tOf(a.verified) > 90 * 864e5)) g.push(a.verified ? 'Capabilities not checked in 90 days' : 'Capabilities never confirmed with them');
    if (!a.heard) g.push('Nothing on record in their own words');
    return g;
  };

  /* ---------- search ---------- */
  /* A typed role or skill reaches the capability areas through Find a resource's vocabulary when it is loaded, so
     "network engineer" finds companies tagged IT Infrastructure/Network; anything else matches the text. */
  /* Zoho's picklist shortens the map's area names to 25 characters (IT Infrastructure/Network, Program & Project
     Mgmt), so areas are compared on their first eight letters. */
  const capKey = (c) => String(c || '').toLowerCase().replace(/&|\band\b/g, '').replace(/[^a-z]/g, '').slice(0, 8);
  const matcher = (q) => {
    const text = q.trim().toLowerCase();
    if (!text) return null;
    const caps = new Set();
    const E = window.CC_RES;
    if (E && E.parseQuery) {
      try { const pq = E.parseQuery(q); (pq.skills || []).forEach((k) => { const s = E.SKILL.get(k.key || k); if (s && s.cap) caps.add(capKey(s.cap)); }); } catch (err) { /* plain text only */ }
    }
    const words = text.split(/\s+/).filter((w) => w.length > 1);
    return (a) => {
      if (caps.size && a.caps.some((c) => caps.has(capKey(c)))) return 3;
      const hay = [a.name, a.skills, a.desc, a.certs, a.coverage, a.capNotes, a.industries, a.caps.join(' '), ...a.told.map((t) => t.text), ...a.mapRows.map((m) => (m.caps.join(' ') + ' ' + (m.detail || '')))].filter(Boolean).join(' ').toLowerCase();
      if (a.name.toLowerCase().includes(text)) return 4;
      if (hay.includes(text)) return 2;
      return words.length && words.every((w) => hay.includes(w)) ? 1 : 0;
    };
  };

  /* ---------- capabilities we must have (Mack, Dec 21, 2026) ---------- */
  /* Mack: "write down which capabilities have to be world class for us", then pursue the partners we really need for
     projects first. Cybersecurity and SOC 2 are needed now (a prospect asked for an MSP the same week); SAP can wait.
     Each need is a set of searches run through the same matcher as the search box; a firm covers it when any of them
     matches. The list is the team's to change: add a row here. */
  const NEEDS = [
    { key: 'msp', label: 'Managed IT services (MSP)', when: 'now', terms: ['managed services', 'managed IT', 'MSP', 'IT support', 'help desk'] },
    { key: 'cyber', label: 'Cybersecurity and SOC 2', when: 'now', terms: ['cybersecurity', 'cyber security', 'SOC 2', 'SOC2', 'penetration testing', 'compliance audit'] },
    { key: 'sap', label: 'SAP', when: 'later', terms: ['SAP'] },
  ];
  const covers = (need) => { const ms = need.terms.map((t) => matcher(t)).filter(Boolean); return (a) => ms.some((m) => m(a) > 0); };

  /* ---------- state ---------- */
  const st = { q: '', view: 'default', kind: 'all', cap: null, shown: PAGE, open: null };
  let root = null; let listBox = null; let profileBox = null; let input = null;

  const pill = (text, cls) => el('span', 'cc-pt-pill' + (cls ? ' ' + cls : ''), text);
  const kindPills = (a) => { const w = el('span', 'cc-pt-kinds'); if (a.pseudo) return w; a.kinds.forEach((k) => w.append(pill(KIND.get(k) ? KIND.get(k).label : 'Other', 'cc-pt-k-' + k))); return w; };

  /* ---------- platform providers: tier, recommendation and the factors behind it ---------- */
  const PR = () => window.CC_PROVIDERS || null;
  const ZC = () => window.CC_ZCHANGE || null;
  const tierOf = (a) => { if (a.noAccount) return null; const z = ZC(); const v = z && z.valueOf ? z.valueOf(a.id, 'Partner_Tier', a.tier) : a.tier; return blank(v) || v === '-None-' ? null : String(v); };
  /* scored at draw time: a tier set a minute ago changes the order without waiting for a rebuild */
  const provOf = (a) => {
    const R = PR();
    const tier = tierOf(a);
    const now = Date.now();
    const cands = a.cands.map((c) => ({ c, s: R ? R.scoreOf({ ...c, tier }, now) : { score: 0, factors: null, recommended: false } })).sort((x, y) => y.s.score - x.s.score);
    const best = cands[0] || null;
    return { tier, cands, best, score: best ? best.s.score : 0, recommended: cands.some((x) => x.s.recommended), delivers: a.kinds.includes('supplier') };
  };
  const VIEWS = [['default', 'Recommended and delivers work'], ['rec', 'Recommended'], ['supplier', 'Delivers work'], ['Premium', 'Premium'], ['Second tier', 'Second tier'], ['Pursue', 'Pursue'], ['Not a platform provider', 'Not a platform provider'], ['all', 'All companies']];
  const inView = (v, x) => {
    const R = PR();
    if (v === 'default') return R ? R.inDefault(x.p) : x.p.delivers;
    if (v === 'rec') return x.p.recommended;
    if (v === 'supplier') return x.p.delivers && x.p.tier !== 'Not a platform provider';
    if (v === 'all') return true;
    return x.p.tier === v;
  };
  const QUAL_CLS = { Strong: 'cc-pt-ok', Good: 'cc-pt-ok', Mixed: 'cc-pt-warn' };
  /* the five factors as short lines, each word followed by its reason on hover and in the profile */
  const factorList = (f, full) => {
    const ul = el('ul', 'cc-pt-factors');
    [['comm', 'Communication'], ['relationship', 'Relationship'], ['depth', 'Depth'], ['warmth', 'Warmth'], ['quality', 'Expected quality']].forEach(([k, label]) => {
      const x = f[k]; if (!x) return;
      const li = el('li');
      li.append(el('span', 'cc-pt-flab', label + ': '));
      const w = el('span', 'cc-pt-fword' + (k === 'quality' && QUAL_CLS[x.word] ? ' ' + QUAL_CLS[x.word] : ''), x.word + (k === 'quality' && x.word !== 'Not known yet' ? ' (inferred)' : ''));
      li.append(w);
      if (full) { if (x.why) li.append(el('small', 'cc-pt-meta', ' ' + x.why)); if (x.quote) li.append(el('q', 'cc-pt-quote', x.quote)); } else li.title = x.why || '';
      ul.append(li);
    });
    return ul;
  };
  /* Partner Tier: a select for a login that may change Zoho, a word for everyone else */
  const tierCell = (a, p) => {
    const z = ZC();
    if (a.noAccount) return el('span', 'cc-pt-muted', 'No Account in Zoho');
    if (!z || !z.can || !z.can()) return p.tier ? pill(p.tier, 'cc-pt-tier cc-pt-t-' + slugOf(p.tier)) : el('span', 'cc-pt-muted', 'No tier: in our network, not pursuing');
    const sel = el('select', 'cc-pt-tiersel');
    sel.setAttribute('aria-label', `Partner Tier for ${a.name}`);
    [['', 'No tier: in our network, not pursuing'], ...(z.tiers ? z.tiers() : PR().TIERS).map((t) => [t, t])].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; if ((p.tier || '') === v) o.selected = true; sel.append(o); });
    sel.addEventListener('change', async () => {
      const to = sel.value || null;
      sel.value = p.tier || '';
      await z.setAccountTier({ id: a.id, name: a.name, from: p.tier, to });
      draw();
    });
    return sel;
  };

  const drawList = () => {
    const m = build();
    listBox.replaceChildren();
    if (!m.ready) { listBox.append(el('p', 'cc-pt-note', m.status === 'loading' || m.status === 'pending' ? 'Loading the companies from Zoho…' : 'The company list is not in this build yet. It comes from Zoho with the next site build.')); return; }
    const match = matcher(st.q);
    const scored = m.all.map((a) => ({ a, s: match ? match(a) : 1, p: provOf(a) })).filter((x) => x.s > 0 && x.a.kind !== 'ours');
    const counts = {};
    VIEWS.forEach(([k]) => { counts[k] = scored.filter((x) => inView(k, x)).length; });
    const chips = el('div', 'cc-pt-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', 'Which companies');
    VIEWS.forEach(([k, label]) => {
      if (!counts[k] && k !== st.view && !['default', 'rec', 'supplier', 'all'].includes(k)) return;
      const b = el('button', 'cc-chip', `${label} ${intF(counts[k] || 0)}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(st.view === k));
      b.addEventListener('click', () => { st.view = k; st.kind = 'all'; st.shown = PAGE; drawList(); });
      chips.append(b);
    });
    listBox.append(chips);
    if (st.view === 'all') {
      const kc = el('div', 'cc-pt-chips cc-pt-kindchips');
      kc.setAttribute('role', 'group'); kc.setAttribute('aria-label', 'Kind of company');
      [['all', 'Every kind'], ...KINDS.filter((k) => k.key !== 'ours').map((k) => [k.key, k.label])].forEach(([k, label]) => {
        const n = k === 'all' ? scored.length : scored.filter((x) => x.a.kinds.includes(k)).length;
        const b = el('button', 'cc-chip', `${label} ${intF(n)}`);
        b.type = 'button'; b.setAttribute('aria-pressed', String(st.kind === k));
        b.addEventListener('click', () => { st.kind = k; st.shown = PAGE; drawList(); });
        kc.append(b);
      });
      listBox.append(kc);
    }
    if (!st.q.trim()) listBox.append(needsBox(m));
    if (!PR()) listBox.append(el('p', 'cc-pt-note', 'The recommendation rules did not load, so only firms that deliver work are shown.'));
    else if (!has('fn_drafts')) listBox.append(el('p', 'cc-pt-note', 'Claude’s read of who could deliver work is not in this build yet, so the list shows firms that deliver work and any Mack has tiered.'));
    const R = PR();
    /* A search for a capability answers "who do we call first" (Mack, Dec 21, 2026): a name match leads, then the
       tier and the recommendation decide the order, and only then how closely the text matched. */
    const nameHit = (x) => (x.s === 4 ? 0 : 1);
    const rows = scored.filter((x) => inView(st.view, x) && (st.kind === 'all' || x.a.kinds.includes(st.kind)))
      .sort((x, y) => (match ? nameHit(x) - nameHit(y) : 0) || (R ? R.rank({ ...x.p }, { ...y.p }) : 0) || (match ? y.s - x.s : 0) || y.a.depth - x.a.depth || x.a.name.localeCompare(y.a.name));
    if (match && rows.length) listBox.append(callFirst(rows));
    if (!rows.length) { listBox.append(el('p', 'cc-pt-note', st.q ? `No company matches “${st.q}” here. Try All companies, a capability such as ERP or cybersecurity, or part of the name.` : 'No companies here yet.')); return; }
    const wrap = el('div', 'cc-pt-tblwrap');
    const t = el('table', 'cc-tbl cc-pt-tbl');
    const thead = el('thead');
    const hr = el('tr');
    ['Company', 'Partner Tier', 'Recommendation', 'How we stand with them', 'What they offer', 'Last contact'].forEach((h) => hr.append(el('th', null, h)));
    thead.append(hr);
    const tb = el('tbody');
    rows.slice(0, st.shown).forEach(({ a, p }) => {
      const tr = el('tr');
      const td0 = el('td', 'cc-pt-co');
      const b = el('button', 'cc-pt-name', a.name);
      b.type = 'button';
      b.addEventListener('click', () => openProfile(a.slug));
      td0.append(b, kindPills(a));
      const td1 = el('td'); td1.append(tierCell(a, p));
      const td2 = el('td', 'cc-pt-rec');
      if (p.best) {
        td2.append(el('b', 'cc-pt-score' + (p.recommended ? ' cc-pt-ok' : ''), `${p.best.s.score}`), el('span', null, p.recommended ? ' Recommended' : ' Not recommended yet'));
        const c = p.best.c;
        const who = el('small', null, c.name + (c.title ? ', ' + c.title : ''));
        td2.append(who);
        td2.append(el('small', 'cc-pt-meta', p.best.s.factors.fit.word));
      } else td2.append(el('span', 'cc-pt-muted', p.delivers ? 'Delivers work; no conversation read yet' : '—'));
      const td3 = el('td', 'cc-pt-how');
      if (p.best && p.best.s.factors) td3.append(factorList(p.best.s.factors, false)); else td3.append(el('span', 'cc-pt-muted', '—'));
      const td4 = el('td', 'cc-pt-offer');
      const off = p.best && p.best.c.provider.offers;
      if (off) td4.append(el('span', null, off));
      if (a.caps.length) td4.append(el('small', null, a.caps.join(' · ')));
      else if (p.best && p.best.c.provider.areas.length) td4.append(el('small', null, p.best.c.provider.areas.join(' · ')));
      if (!off && !a.caps.length && !a.skills && !(p.best && p.best.c.provider.areas.length)) td4.append(el('span', 'cc-pt-muted', 'Nothing recorded'));
      if (a.conf) td4.append(el('small', 'cc-pt-conf', a.conf));
      const td5 = el('td', null, a.last ? dayF(a.last) : '—');
      tr.append(td0, td1, td2, td3, td4, td5);
      tb.append(tr);
    });
    t.append(thead, tb);
    wrap.append(t);
    listBox.append(wrap);
    const foot = el('div', 'cc-pt-foot');
    foot.append(el('span', 'cc-pt-note', `Showing ${intF(Math.min(st.shown, rows.length))} of ${intF(rows.length)}. Tiered firms first (Premium, Second tier, Pursue), then recommended, then by score. No one has delivered work for us yet, so past delivery is not part of the score.`));
    if (rows.length > st.shown) {
      const more = el('button', 'cc-chip', 'Show more');
      more.type = 'button';
      more.addEventListener('click', () => { st.shown += PAGE; drawList(); });
      foot.append(more);
    }
    listBox.append(foot);
  };

  /* "Call first": the top of a capability search, with the reasons, so the decision is on the screen */
  const callFirst = (rows) => {
    const pick = rows.filter((x) => x.p.tier !== 'Not a platform provider').slice(0, 3);
    const box = el('section', 'cc-pt-first');
    box.setAttribute('aria-label', 'Who to call first');
    if (!pick.length) { box.append(el('p', 'cc-pt-note', 'Nobody here is a platform provider for this yet.')); return box; }
    box.append(el('h3', null, `Who to call first for “${st.q.trim()}”`));
    const ol = el('ol', 'cc-pt-firstlist');
    pick.forEach(({ a, p }) => {
      const li = el('li');
      const b = el('button', 'cc-pt-name', a.name); b.type = 'button'; b.addEventListener('click', () => openProfile(a.slug));
      li.append(b);
      const why = [p.tier ? p.tier : 'No tier yet', p.recommended ? `recommended (${p.score})` : p.best ? `score ${p.score}` : null,
        p.best && p.best.s.factors ? p.best.s.factors.warmth.word.toLowerCase() : null, p.delivers ? 'delivers work' : null].filter(Boolean).join(' · ');
      li.append(el('span', 'cc-pt-meta', ' ' + why));
      if (p.best) li.append(el('small', null, `Call ${p.best.c.name}${p.best.c.title ? ', ' + p.best.c.title : ''}.`));
      ol.append(li);
    });
    box.append(ol, el('p', 'cc-pt-note', 'Order: Premium, then Second tier, then Pursue, then the rest; within a tier, recommended first, then the score from how we talk with them.'));
    return box;
  };
  /* the capabilities we must have, and whether a Premium partner covers each */
  const needsBox = (m) => {
    const box = el('section', 'cc-pt-needs');
    box.append(el('h3', null, 'Capabilities we must have'));
    const ul = el('ul', 'cc-pt-needlist');
    NEEDS.forEach((need) => {
      const c = covers(need);
      const firms = m.all.filter((a) => a.kind !== 'ours' && c(a)).map((a) => ({ a, p: provOf(a) })).filter((x) => x.p.tier !== 'Not a platform provider');
      const prem = firms.filter((x) => x.p.tier === 'Premium');
      const li = el('li', prem.length ? 'cc-pt-need-ok' : need.when === 'now' ? 'cc-pt-need-gap' : 'cc-pt-need-later');
      li.append(el('b', null, need.label), el('span', 'cc-pt-meta', need.when === 'now' ? ' · needed now' : ' · can wait'));
      li.append(el('span', null, prem.length ? ` Premium: ${prem.slice(0, 4).map((x) => x.a.name).join(', ')}${prem.length > 4 ? ` and ${prem.length - 4} more` : ''}.`
        : firms.length ? ` No Premium partner yet; ${firms.length} other ${firms.length === 1 ? 'firm matches' : 'firms match'}.` : ' Nobody on record covers it.'));
      const go = el('button', 'cc-chip', firms.length ? 'Who to call' : 'Search');
      go.type = 'button';
      go.addEventListener('click', () => { input.value = need.terms[0]; st.q = need.terms[0]; st.shown = PAGE; drawList(); });
      li.append(' ', go);
      ul.append(li);
    });
    box.append(ul, el('p', 'cc-pt-note', 'A need with no Premium partner is a gap to close: pursue the best match from the list, and if they are not interested, get a clear no and move to the next.'));
    return box;
  };

  /* ---------- the profile ---------- */
  const section = (title, note) => {
    const s = el('section', 'cc-pt-sec');
    s.append(el('h3', null, title));
    if (note) s.append(el('p', 'cc-pt-note', note));
    return s;
  };
  const facts = (pairs) => {
    const dl = el('dl', 'cc-pt-facts');
    pairs.forEach(([k, v, cls]) => { dl.append(el('dt', null, k)); const dd = el('dd', cls || null); if (v instanceof Node) dd.append(v); else dd.textContent = v; dl.append(dd); });
    return dl;
  };
  const SRC = { site: 'Their website', call: 'From a call', email: 'From an email', note: 'From a conversation note', web: 'Web research', map: 'Capability map', zoho: 'Zoho record', linkedin: 'LinkedIn' };
  const pointList = (rows) => {
    const ul = el('ul', 'cc-pt-points');
    rows.forEach((r) => {
      const li = el('li');
      li.append(el('span', 'cc-pt-ptext', r.text));
      const meta = [SRC[r.src] || r.src, r.who ? r.who : null, dayF(r.at)].filter(Boolean).join(' · ');
      const m = el('small', 'cc-pt-meta', meta);
      if (r.url) { m.append(' · '); m.append(link('source', r.url)); }
      li.append(m);
      ul.append(li);
    });
    return ul;
  };

  /* ---------- their messages from the Chief of Staff feed ---------- */
  const FEED_SHOW = 25;
  /* Calendar replies and booking confirmations say nothing about the company and carry addresses; left out. */
  const NOISE = /^(?:accepted|tentative|declined|canceled|cancelled|updated invitation|invitation|new booking|booking (?:confirmed|cancelled|canceled|rescheduled))\b/i;
  const clip = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
  const safeUrl = (u) => (/^https:\/\//i.test(String(u || '')) ? u : null);
  const drawFeed = (a, box) => {
    if (typeof window.CC_LAZY !== 'function') { box.replaceChildren(el('p', 'cc-pt-note', 'Messages are on the passcode-locked site only.')); return; }
    window.CC_LAZY('cos_feed').then((F) => {
      if (!box.isConnected) return;
      box.replaceChildren();
      if (!F || !Array.isArray(F.items)) { box.append(el('p', 'cc-pt-note', 'The Chief of Staff feed is not in this build, so their email and chats can’t be shown.')); return; }
      const ids = new Set(a.people.map((p) => String(p.id)));
      const pids = new Map();
      (F.people || []).forEach((p) => { if (String(p.zoho_account || '') === a.id || (p.zoho_id && ids.has(String(p.zoho_id)))) pids.set(p.id, p.name); });
      if (!pids.size) { box.append(el('p', 'cc-pt-muted', 'The Chief of Staff bot has no one from this company.')); return; }
      const items = F.items.filter((it) => A.talk(it) && !NOISE.test(String(it.title || '')) && !/^\s*Customer Info\b/i.test(String(it.text || '')) && (it.p || []).some(([pid]) => pids.has(pid)) && !(A.call(it) && a.calls.length))
        .sort((x, y) => String(y.at).localeCompare(String(x.at)));
      if (!items.length) { box.append(el('p', 'cc-pt-muted', 'No email or chat with their people in the feed.')); return; }
      const nameOf = new Map((F.people || []).map((p) => [p.id, p.name]));
      const ul = el('ul', 'cc-pt-points');
      const add = (from, to) => items.slice(from, to).forEach((it) => {
        const li = el('li');
        const sender = it.from || ((it.p || []).find(([, r]) => r === 'from' || r === 'sender') || [])[0];
        const theirs = sender && pids.has(sender);
        if (it.title) li.append(el('b', 'cc-pt-ptext', it.title));
        const body = it.sum || it.text || '';
        if (body) {
          const full = String(body).trim();
          const p = el('span', 'cc-pt-ptext', clip(full, 320));
          li.append(p);
          if (full.length > 320) {
            const more = el('button', 'cc-pt-more', 'Show all');
            more.type = 'button';
            more.addEventListener('click', () => { const open = more.textContent === 'Show all'; p.textContent = open ? full : clip(full, 320); p.classList.toggle('cc-pt-pre', open); more.textContent = open ? 'Show less' : 'Show all'; });
            li.append(more);
          }
        }
        const meta = el('small', 'cc-pt-meta', [A.say(it), sender ? (theirs ? 'from ' : 'from our side, ') + (nameOf.get(sender) || '') : null, it.chat || null, dayF(it.at)].filter(Boolean).join(' · '));
        const url = safeUrl(it.link);
        if (url) { meta.append(' · '); meta.append(link(A.open(it), url)); }
        li.append(meta);
        ul.append(li);
      });
      add(0, FEED_SHOW);
      box.append(el('p', 'cc-pt-note', `${intF(items.length)} ${items.length === 1 ? 'message' : 'messages'} with ${[...pids.values()].join(', ')}.`), ul);
      if (items.length > FEED_SHOW) {
        let shown = FEED_SHOW;
        const more = el('button', 'cc-chip', 'Show more');
        more.type = 'button';
        more.addEventListener('click', () => { add(shown, shown + FEED_SHOW); shown += FEED_SHOW; if (shown >= items.length) more.remove(); });
        box.append(more);
      }
    }).catch((err) => { if (box.isConnected) box.replaceChildren(el('p', 'cc-pt-note', 'Their messages didn’t load: ' + (err && err.message ? err.message : err))); });
  };

  const drawProfile = () => {
    profileBox.replaceChildren();
    const m = build();
    if (!st.open) { profileBox.hidden = true; listBox.hidden = false; return; }
    profileBox.hidden = false;
    listBox.hidden = true;
    const back = el('button', 'cc-chip cc-pt-back', '← All companies');
    back.type = 'button';
    back.addEventListener('click', closeProfile);
    profileBox.append(back);
    if (!m.ready) { profileBox.append(el('p', 'cc-pt-note', 'Loading…')); return; }
    const a = m.bySlug.get(st.open);
    if (!a) { profileBox.append(el('p', 'cc-pt-note', 'That company isn’t in this build. It may have been renamed in Zoho; pick it from the list.')); return; }

    const head = el('header', 'cc-pt-head');
    head.append(el('h2', null, a.name), kindPills(a));
    const links = el('p', 'cc-pt-links');
    const web = href(a.website);
    if (web) links.append(link(webHost(a.website) || 'Website', web));
    if (a.li) links.append(link('LinkedIn', href(a.li)));
    links.append(link('Open in Zoho', ZOHO + 'Accounts/' + a.id));
    head.append(links);
    if (a.gaps.length) {
      const gp = el('ul', 'cc-pt-gaps');
      gp.setAttribute('aria-label', 'Missing from this profile');
      a.gaps.forEach((g) => gp.append(el('li', null, g)));
      head.append(gp);
    }
    profileBox.append(head);

    /* 0. As a platform provider: the tier, who we would work with there and why, and what Claude added to Zoho */
    const pv = provOf(a);
    const ps0 = section('As a platform provider', 'Mack’s Partner Tier decides where they sit on this tab. The rest is worked out from our records: Claude’s read of their conversations says what they deliver and how good their work seems (an inference, with the sentence it rests on); communication, depth and warmth are counted.');
    const tr0 = el('div', 'cc-pt-tierrow');
    tr0.append(el('span', 'cc-pt-flab', 'Partner Tier: '), tierCell(a, pv));
    ps0.append(tr0);
    if (pv.cands.length) {
      pv.cands.forEach(({ c, s: sc }) => {
        const box = el('div', 'cc-pt-cand');
        const h = el('p', 'cc-pt-candhead');
        const nm = el('button', 'cc-pt-name', c.name);
        nm.type = 'button'; nm.dataset.cid = c.zid;
        nm.addEventListener('click', () => { if (window.CC_BRIEF) window.CC_BRIEF(c.zid); else window.open(ZOHO + 'Contacts/' + c.zid, '_blank', 'noopener'); });
        h.append(nm, el('span', 'cc-pt-meta', ' ' + [c.title, c.priority ? 'Priority ' + c.priority : null, c.owner ? 'Owner ' + c.owner : null].filter(Boolean).join(' · ')));
        h.append(el('b', 'cc-pt-score' + (sc.recommended ? ' cc-pt-ok' : ''), ` ${sc.score}`), el('span', null, sc.recommended ? ' Recommended' : ' Not recommended yet'));
        box.append(h);
        const fit = sc.factors.fit;
        const fp = el('p', 'cc-pt-fit');
        fp.append(el('span', 'cc-pt-flab', 'What they deliver: '), el('span', null, fit.word + (fit.why ? ': ' + fit.why : '')));
        if (fit.quote) fp.append(el('q', 'cc-pt-quote', fit.quote));
        box.append(fp);
        if (c.provider.areas.length || c.provider.skills.length) box.append(el('p', 'cc-pt-meta', [c.provider.areas.join(' · '), c.provider.skills.length ? 'Named: ' + c.provider.skills.join(', ') : null].filter(Boolean).join(' · ')));
        box.append(factorList(sc.factors, true));
        box.append(el('p', 'cc-pt-meta', a.jobs ? `Delivered ${intF(a.jobs)} jobs with us.` : 'No delivery with us yet; that counts once they do work for us.'));
        ps0.append(box);
      });
    } else ps0.append(el('p', 'cc-pt-muted', has('fn_drafts') ? 'Nobody here is in the two campaigns with a conversation Claude has read.' : 'Claude’s read of their conversations is not in this build yet.'));
    const z = ZC();
    const mine = z && z.log ? z.log().filter((c) => c.kind === 'acct_caps' && String(c.record) === String(a.id) && c.undo_of == null) : [];
    if (mine.length) {
      const cl = el('div', 'cc-pt-claude');
      cl.append(el('h4', null, 'What Claude added to Zoho'));
      const ul = el('ul', 'cc-pt-points');
      mine.slice().reverse().forEach((c) => {
        const li = el('li');
        const nw = c.new || {}; const old = c.old || {};
        const areas = (nw.Capability_Areas || []).filter((x) => !(old.Capability_Areas || []).includes(x));
        const added = (cur, prev) => { const a0 = String(cur || ''); const b0 = String(prev || ''); return a0.startsWith(b0) ? a0.slice(b0.length).trim() : a0; };
        const bits = [areas.length ? 'Areas: ' + areas.join(', ') : null, nw.Skills_Tools !== old.Skills_Tools ? added(nw.Skills_Tools, old.Skills_Tools) : null, nw.Capability_Notes !== old.Capability_Notes ? added(nw.Capability_Notes, old.Capability_Notes) : null, nw.Capability_Confidence !== old.Capability_Confidence ? 'Capability Confidence: ' + nw.Capability_Confidence : null].filter(Boolean);
        li.append(el('span', 'cc-pt-ptext', bits.join(' · ') || 'Capabilities'));
        li.append(el('small', 'cc-pt-meta', `${dayF(c.at)}${c.undone_by != null ? ' · undone' : ''}`));
        if (c.undone_by == null && z.can && z.can()) {
          const u = el('button', 'cc-chip cc-pt-undo', 'Undo');
          u.type = 'button';
          u.addEventListener('click', async () => { await z.undo(c); draw(); });
          li.append(u);
        }
        ul.append(li);
      });
      cl.append(ul);
      ps0.append(cl);
    }
    profileBox.append(ps0);

    /* 1. In their own words */
    const told = section('What they told us', 'What they say about themselves on calls, in email and on their own website, each with where and when. Read before a call.');
    if (a.told.length) told.append(pointList(a.told));
    else told.append(el('p', 'cc-pt-muted', has('acct_intel') ? 'Nothing read out of their calls or emails yet.' : 'The points read out of calls and emails are not in this build yet.'));
    profileBox.append(told);

    /* 2. Zoho's record of what they offer */
    const zoho = section('What we have recorded in Zoho', a.conf ? `Capability Confidence: ${a.conf}.` : null);
    zoho.append(facts([
      ['Offers', a.caps.length ? a.caps.join(' · ') : 'Not recorded', a.caps.length ? null : 'cc-pt-muted'],
      ['Skills and tools', a.skills || 'Not recorded', a.skills ? null : 'cc-pt-muted'],
      ['Certifications', a.certs || 'Not recorded', a.certs ? null : 'cc-pt-muted'],
      ['Rate or terms', a.rate || 'Not recorded', a.rate ? null : 'cc-pt-muted'],
      ['Coverage', a.coverage || 'Not recorded', a.coverage ? null : 'cc-pt-muted'],
      ['Availability', a.avail || 'Not known', a.avail ? null : 'cc-pt-muted'],
      ['How we work with them', a.sourcing || 'Not recorded', a.sourcing ? null : 'cc-pt-muted'],
      ['Jobs delivered with us', a.jobs != null ? intF(a.jobs) : 'Not recorded', a.jobs != null ? null : 'cc-pt-muted'],
      ['Quality', a.quality || 'Not rated', a.quality ? null : 'cc-pt-muted'],
      ['Confirmed with them on', dayF(a.verified) || 'Never', a.verified ? null : 'cc-pt-muted'],
      ...(a.industries || a.size ? [['Industry and size', [a.industries, a.size ? a.size + ' employees' : null].filter(Boolean).join(' · ')]] : []),
    ]));
    if (a.desc) zoho.append(el('p', 'cc-pt-desc', a.desc));
    if (a.capNotes) zoho.append(el('p', 'cc-pt-desc', a.capNotes));
    profileBox.append(zoho);

    /* 3. What we worked out ourselves */
    const inf = section('What we inferred', 'Our own reading, not their words: web research and the capability map. Confirm on the call.');
    const infRows = [...a.inferred];
    a.mapRows.forEach((r) => infRows.push({ text: [r.n, r.caps.length ? r.caps.join(', ') : null, r.detail].filter(Boolean).join(': '), src: 'map', who: r.conf || null }));
    if (infRows.length) inf.append(pointList(infRows));
    else inf.append(el('p', 'cc-pt-muted', 'Nothing beyond the Zoho record above.'));
    profileBox.append(inf);

    /* 4. Calls */
    if (a.calls.length || a.meetings.length) {
      const cs = section('Calls and meetings', `${intF(a.calls.length)} recorded ${a.calls.length === 1 ? 'call' : 'calls'} with Fireflies’ own summary, and ${intF(a.meetings.length)} ${a.meetings.length === 1 ? 'meeting' : 'meetings'} on the team calendars or in Zoho.`);
      const next = a.meetings.filter((x) => x.future).sort((x, y) => x.t - y.t)[0];
      if (next) cs.append(el('p', 'cc-pt-next', `Next: ${next.title}, ${dayF(next.t)}${next.who ? ' with ' + next.who : ''}.`));
      a.calls.forEach((c) => {
        const d = el('details', 'cc-pt-call');
        const sm = el('summary');
        sm.append(el('b', null, c.title), el('span', 'cc-pt-meta', ' ' + [dayF(c.t), c.mins ? Math.round(c.mins) + ' min' : null, c.with.length ? 'with ' + c.with.join(', ') : null].filter(Boolean).join(' · ')));
        d.append(sm);
        if (c.summary) d.append(el('p', null, c.summary));
        if (c.actions) { const p = el('p', 'cc-pt-actions'); p.append(el('b', null, 'Action items: '), c.actions); d.append(p); }
        d.append(link('Open in Fireflies', 'https://app.fireflies.ai/view/' + encodeURIComponent(c.ff)));
        cs.append(d);
      });
      const past = a.meetings.filter((x) => !x.future).slice(0, 12);
      if (past.length) {
        const ul = el('ul', 'cc-pt-mtgs');
        past.forEach((x) => ul.append(el('li', null, `${dayF(x.t)}: ${x.title}${x.who ? ' (' + x.who + ')' : ''}${x.status ? ' · ' + x.status + ' in Zoho' : ''}`)));
        cs.append(ul);
      }
      profileBox.append(cs);
    }

    /* 5. Their own messages, from the Chief of Staff feed (team email from all four mailboxes, Telegram, WhatsApp,
       and calls the bot read), fetched once and shared with the contact brief. */
    const fs = section('Email and chats', 'Every message the Chief of Staff bot holds from or to their people, newest first: team email from all four mailboxes, Telegram and WhatsApp.');
    const box = el('div', 'cc-pt-feed');
    box.append(el('p', 'cc-pt-note', 'Loading their messages…'));
    fs.append(box);
    profileBox.append(fs);
    drawFeed(a, box);

    /* 6. Conversation notes */
    if (a.notes.length) {
      const ns = section('Conversation notes', 'The Chief of Staff bot’s notes on their people, newest first.');
      const ul = el('ul', 'cc-pt-points');
      a.notes.slice(0, 15).forEach((n) => {
        const li = el('li');
        const text = n.messages && n.messages.length ? n.messages.map((x) => `${x.sender}: “${x.text}”`).join(' ') : n.story;
        li.append(el('span', 'cc-pt-ptext', text || ''));
        li.append(el('small', 'cc-pt-meta', [n.person, dayF(n.on)].filter(Boolean).join(' · ') + (n.next ? ' · Next: ' + n.next : '')));
        ul.append(li);
      });
      ns.append(ul);
      profileBox.append(ns);
    }

    /* 7. People */
    const ps = section('People there', a.people.length ? null : 'No contacts linked to this Account in Zoho.');
    if (a.people.length) {
      const ul = el('ul', 'cc-pt-people');
      a.people.slice().sort((x, y) => (y.meetings || 0) - (x.meetings || 0) || String(x.name).localeCompare(String(y.name))).forEach((p) => {
        const li = el('li');
        const nm = el('button', 'cc-pt-name', p.name);
        nm.type = 'button';
        nm.dataset.cid = p.id;
        nm.addEventListener('click', () => { if (window.CC_BRIEF) window.CC_BRIEF(p.id); else window.open(ZOHO + 'Contacts/' + p.id, '_blank', 'noopener'); });
        li.append(nm);
        const bits = [p.title, p.priority ? 'Priority ' + p.priority : null, p.assigned ? 'Owner ' + p.assigned : null, p.meetings ? intF(p.meetings) + ' meetings' : null].filter(Boolean).join(' · ');
        if (bits) li.append(el('small', 'cc-pt-meta', bits));
        ul.append(li);
      });
      ps.append(ul);
    }
    profileBox.append(ps);

    /* 8. Deals and agreements */
    if (a.deals.length || a.agreements.length) {
      const ds = section('Deals and agreements');
      a.agreements.forEach((g) => ds.append(el('p', null, `${g.kind}: ${g.state === 'Signed' && g.completed ? 'Signed ' + dayF(g.completed) : g.state + (g.sent ? ', sent ' + dayF(g.sent) : '')}${g.partner ? ' (' + g.partner + ')' : ''}.`)));
      if (a.deals.length) {
        const ul = el('ul', 'cc-pt-deals');
        a.deals.forEach((d) => {
          const li = el('li');
          li.append(link(d.deal || 'Deal', ZOHO + 'Potentials/' + d.id));
          li.append(el('small', 'cc-pt-meta', ' ' + [d.deal_type, d.stage, d.amount ? '$' + intF(d.amount) : null].filter(Boolean).join(' · ')));
          ul.append(li);
        });
        ds.append(ul);
      }
      profileBox.append(ds);
    }

    const missing = [['acct_intel', 'points read from calls and email'], ['ff_summaries', 'Fireflies summaries'], ['contact_notes', 'conversation notes'], ['res_people', 'the capability map']].filter(([id]) => !has(id)).map(([, w]) => w);
    profileBox.append(el('p', 'cc-pt-note', `Zoho record last changed ${dayF(a.modified) || 'on an unknown date'}.` + (missing.length ? ` Not in this build: ${missing.join(', ')}.` : '')));
    window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.scrollY - 12) });
  };

  const openProfile = (slug) => { st.open = slug; if (location.hash !== '#pt=' + slug) history.replaceState(null, '', '#pt=' + slug); drawProfile(); };
  const closeProfile = () => { st.open = null; history.replaceState(null, '', '#pt'); drawProfile(); drawList(); };

  /* ---------- mount ---------- */
  const mount = () => {
    const sec = document.getElementById('pt');
    if (!sec) return false;
    root = el('div', 'cc-pt-root');
    const card = el('div', 'cc-card');
    const headc = el('div', 'cc-card-head');
    headc.append(el('h2', null, 'Platform Providers'), el('p', null, 'Firms we could send client work to: the ones Claude recommends from our conversations with them, and the ones that already deliver work, Mack’s tiered firms first. Search by name or by a capability such as ERP, cybersecurity or network engineer; All companies lists every company in Zoho.'));
    const box = el('div', 'cc-pt-box');
    input = el('input', 'cc-pt-input');
    input.type = 'search';
    input.placeholder = 'Company name, or a capability: ERP, cybersecurity, staffing…';
    input.setAttribute('aria-label', 'Search companies by name or capability');
    input.autocomplete = 'off';
    let timer = null;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { st.q = input.value; st.shown = PAGE; if (st.open) closeProfile(); else drawList(); }, 150); });
    box.append(input);
    listBox = el('div', 'cc-pt-list');
    profileBox = el('div', 'cc-pt-profile');
    profileBox.hidden = true;
    card.append(headc, box, listBox, profileBox);
    root.append(card);
    sec.append(root);
    return true;
  };

  let stale = true;
  const visible = () => { const sec = document.getElementById('pt'); return Boolean(sec && !sec.hidden); };
  const draw = () => { if (!root) return; if (!visible()) { stale = true; return; } stale = false; if (st.open) drawProfile(); else drawList(); };
  const fromHash = () => {
    const h = location.hash;
    if (!/^#pt(=|$)/.test(h)) return false;
    const v = (h.match(/^#pt=(.+)$/) || [])[1];
    try { st.open = v ? decodeURIComponent(v) : null; } catch (err) { st.open = v || null; }
    const tab = document.getElementById('tab-pt');
    if (tab && document.getElementById('pt').hidden) tab.click();
    /* The tab bar writes #pt on click; put the company back so a reload or a shared link reopens it. */
    if (st.open && location.hash !== '#pt=' + st.open) history.replaceState(null, '', '#pt=' + st.open);
    return true;
  };
  const start = () => {
    if (!mount()) return;
    const sec = document.getElementById('pt');
    new MutationObserver(() => { if (!sec.hidden && stale) draw(); }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('hashchange', () => { if (fromHash()) draw(); });
    fromHash();
    dash.onData(draw);
    window.addEventListener('cc-zc-change', () => { if (visible()) draw(); else stale = true; });
    draw();
  };
  window.CC_PARTNER = (slugOrName) => { const m = build(); const s = m.ready ? (m.bySlug.has(slugOrName) ? slugOrName : slugOf(slugOrName)) : slugOf(slugOrName); location.hash = '#pt=' + s; };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
