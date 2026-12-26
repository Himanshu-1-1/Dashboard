/* Find a resource (#res; Hemang, Dec 4, 2026). Type a role or a skill and get the people we could use for it.

   Who is searched (Hemang's rules, Dec 4, 2026): everyone Mack or Shruti is connected with on LinkedIn, plus our own
   team. ICP prospects and clients were left out at first and put back the same day (Hemang: giving them business can
   build the relationship and bring deals back), ranked like everyone else and labelled ICP prospect or Client, with
   chips to show or hide them. Client wins when a person is both.

   Data: `res_people` (sealed, resources.sealed.json on the orphan resources-snapshot branch, built by
   scripts/resources_build.mjs from the two LinkedIn exports and the Akhani LLC Capability Map), joined live in the
   browser to Zoho (`qa_contact_rows`, by LinkedIn profile, else the map's Zoho record id) for Priority, owner and the
   exclusions, and to the hand grades of Mack's and Shruti's networks (`mack_network`, `shruti_network`) for the kind
   of partner and calls on record. Matching is resource-engine.js: a fixed vocabulary, no AI, and every row says why.

   TLS candidates (Hemang, Dec 9, 2026: "analyze all of them and then add in our resource tab"): `res_candidates`
   (sealed, candidates.sealed.json on the orphan candidates-snapshot branch), one row per person in the TLS CANDIDATE
   SUBMISSIONS Drive folder, read resume by resume: role, years, skills, where they are by their resume, the month
   submitted, whether the folder holds the candidate MNDA, the folder and resume links, a one-line summary and a
   screening flag where the resume did not hold up. Never phone, email, rate, visa or work authorization. They join
   the list as their own group, labelled TLS candidate, with a chip of their own.

   Public passcode-locked site only. Loads after resource-engine.js; rowlinks.js puts the LinkedIn and Zoho icons
   beside each name. Read-only. */
(() => {
  if (window.CC_RESOURCES) return;
  window.CC_RESOURCES = true;
  const E = window.CC_RES;
  if (!E) return;

  const PAGE = 40;
  const SUGGEST = 8;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return (window.dash && window.dash.data(id)) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const rowsOf = (id) => { const d = dataOf(id); return d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtUsd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n || 0);
  const dayF = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) && s !== '0000-00-00' ? new Date(String(s).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : null);
  const monthF = (m) => (/^\d{4}-\d{2}$/.test(String(m || '')) ? new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' }) : null);
  const slugOf = (u) => { const m = String(u || '').match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i); if (!m) return null; try { return decodeURIComponent(m[1]).toLowerCase(); } catch (err) { return m[1].toLowerCase(); } };
  const blank = (v) => v == null || v === '' || v === 'None' || v === 'null';
  const parseMaybe = (v) => { if (blank(v)) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch (err) { return null; } };

  const LEGAL = new Set(['inc', 'llc', 'ltd', 'limited', 'corp', 'corporation', 'co', 'company', 'pvt', 'private', 'plc', 'gmbh', 'llp', 'pllc', 'the']);
  const normCo = (v) => String(v || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&amp;|&/g, ' and ').split(/[^a-z0-9]+/).filter((w) => w && !LEGAL.has(w)).join(' ');
  /* Nobody is left out: a person the vocabulary cannot place is counted and listable as not categorized yet. */
  const placed = (p) => p.c.ind.filter((k) => k !== 'indep');
  const uncategorized = (p) => !p.c.skills.length && !(p.c.caps || []).length && !p.c.func.length && !placed(p).length;
  const FUNC_LABEL = new Map([...E.FUNCTIONS, ['none', 'Not categorized yet']]);
  const IND_LABEL = new Map([...E.INDUSTRIES, ['none', 'Industry not known']]);
  const SEN_ORDER = ['owner', 'exec', 'director', 'manager', 'ic', 'junior', 'retired', 'unknown'];
  const PARTNERISH = /partner|vendor|employee|advisor|contractor|consultant/i;
  const isPartnerish = (z) => z && (z.camps.includes('rp') || z.camps.includes('fn') || PARTNERISH.test(z.type || '') || PARTNERISH.test(z.rel || ''));

  /* ---------- location ---------- */
  const US_STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' };
  const US_NAMES = new Set(Object.values(US_STATES).map((v) => v.toLowerCase()));
  const COUNTRY_ALIAS = { us: 'United States', usa: 'United States', 'u.s.': 'United States', 'u.s.a.': 'United States', 'united states of america': 'United States', america: 'United States', uk: 'United Kingdom', 'u.k.': 'United Kingdom', 'great britain': 'United Kingdom', england: 'United Kingdom', uae: 'United Arab Emirates', 'u.a.e.': 'United Arab Emirates', bharat: 'India', ind: 'India' };
  const titleCase = (s) => String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  const normCountry = (c, s) => {
    const t = String(c || '').trim().replace(/\s+/g, ' ');
    if (t) return COUNTRY_ALIAS[t.toLowerCase()] || (t.length <= 3 ? t.toUpperCase() : titleCase(t));
    const st = String(s || '').trim();
    return st && (US_STATES[st.toUpperCase()] || US_NAMES.has(st.toLowerCase())) ? 'United States' : null;
  };
  const normState = (s, country) => {
    const t = String(s || '').trim().replace(/\s+/g, ' ');
    if (!t) return null;
    if (country === 'United States' && US_STATES[t.toUpperCase()]) return US_STATES[t.toUpperCase()];
    return t.length <= 3 ? t.toUpperCase() : titleCase(t);
  };
  const NO_LOC = 'none';


  /* ---------- warmth: how easily we can reach someone (Hemang, Dec 4, 2026) ----------
     From what the team has actually done with them, never from a title: meetings held (Zoho, team Outlook calendars,
     Fireflies), two-way LinkedIn (Mack's and Shruti's exports), two-way email (team mailboxes), Telegram or WhatsApp
     (Chief of Staff), the bot's conversation notes, a meeting booked and a signed agreement. Each source counts only
     when the build carries it. Who should ask is whoever the evidence ties to them: their own LinkedIn conversation,
     the mailbox our last email came from, the CRM owner, or the one of Mack and Shruti who is connected. */
  const WARM_DAYS = 90;
  const ago = (iso) => { const t = Date.parse(iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T12:00:00Z' : iso); return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 864e5); };
  const newest = (...xs) => xs.filter(Boolean).sort((a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0))[0] || null;
  const TEAM = { mack: 'Mack', shruti: 'Shruti' };
  const warmIndex = () => {
    const byZ = new Map();
    const z = (id) => { const k = String(id); if (!byZ.has(k)) byZ.set(k, { held: new Set(), lastHeld: null, next: null, calls: 0, lastCall: null, mailIn: 0, mailOut: 0, lastMail: null, mailBy: null, chat: null, chatSrc: null, notes: 0, lastNote: null, signed: null }); return byZ.get(k); };
    const ctDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); };
    const now = Date.now();
    /* everyone's meetings by the page's one rule (met_days); the B2B list and raw Zoho meetings only where it is missing */
    const shared = rowsOf('met_days');
    (shared.length ? shared : rowsOf('mtg_people')).forEach((m) => {
      const w = z(m.id);
      (m.sources || []).forEach((x) => { if (x.day) { w.held.add(x.day); w.lastHeld = newest(w.lastHeld, x.day); } });
      if (m.next) w.next = m.next;
    });
    if (!shared.length) rowsOf('meetings').forEach((m) => {
      if (!m.Who_Id_id || !m.Start_DateTime) return;
      const t = Date.parse(m.Start_DateTime);
      const w = z(m.Who_Id_id);
      if (t > now) { if (!w.next || t < Date.parse(w.next)) w.next = m.Start_DateTime; } else { const d = ctDay(m.Start_DateTime); w.held.add(d); w.lastHeld = newest(w.lastHeld, d); }
    });
    rowsOf('ff_summaries').forEach((f) => { if (!f.zid) return; const w = z(f.zid); w.calls += 1; w.lastCall = newest(w.lastCall, f.at); const d = ctDay(f.at); if (d && !shared.length) { w.held.add(d); w.lastHeld = newest(w.lastHeld, d); } });
    rowsOf('b2b_mail_people').forEach((m) => { const w = z(m.id); w.mailIn = Number(m.n_in) || 0; w.mailOut = Number(m.n_out) || 0; w.lastMail = newest(m.last_in, m.last_out); w.mailBy = m.last_out_by || null; });
    rowsOf('cos_digest').forEach((c) => {
      const w = z(c.zoho_id); const l = c.last || {};
      if (l.m365_mail && l.m365_mail.at) { w.lastMail = newest(w.lastMail, l.m365_mail.at); if (l.m365_mail.dir === 'inbound') w.mailIn = Math.max(w.mailIn, 1); }
      ['telegram', 'whatsapp'].forEach((k) => { if (l[k] && l[k].at && (!w.chat || Date.parse(l[k].at) > Date.parse(w.chat))) { w.chat = l[k].at; w.chatSrc = k === 'telegram' ? 'Telegram' : 'WhatsApp'; } });
      if (l.fireflies && l.fireflies.at) { w.calls = Math.max(w.calls, 1); w.lastCall = newest(w.lastCall, l.fireflies.at); }
    });
    rowsOf('contact_notes').forEach((n) => { if (!n.Parent_Id_id || !/^conversation note:/i.test(n.Note_Title || '')) return; const w = z(n.Parent_Id_id); w.notes += 1; w.lastNote = newest(w.lastNote, n.Created_Time); });
    rowsOf('agreements').forEach((a) => { if (a.contact_id && a.state === 'Signed' && /referral/i.test(a.kind || '')) z(a.contact_id).signed = a.completed || true; });
    const li = new Map();
    rowsOf('li_twoway').forEach((t) => { if (t.kind !== 'twoway' || !t.slug) return; const k = String(t.slug).toLowerCase(); const prev = li.get(k) || {}; prev[t.who] = { last: newest(t.last_in, t.last_out), n: (Number(t.n_in) || 0) + (Number(t.n_out) || 0) }; li.set(k, prev); });
    return { byZ, li };
  };
  const warmthOf = (p, W) => {
    const w = (p.zid && W.byZ.get(String(p.zid))) || null;
    const l = (p.slug && W.li.get(String(p.slug).toLowerCase())) || {};
    const facts = [];
    let sc = 0;
    const fresh = (d) => { const a = ago(d); return a != null && a <= WARM_DAYS; };
    if (w && w.held.size) { sc += 30 + (fresh(w.lastHeld) ? 10 : 0); facts.push({ t: `Met ${w.held.size} time${w.held.size === 1 ? '' : 's'}, last ${dayF(w.lastHeld)}`, d: w.lastHeld }); }
    else if (p.calls) { sc += 25; facts.push({ t: `On ${p.calls} recorded call${p.calls === 1 ? '' : 's'} with us`, d: null }); }
    if (w && w.next) { sc += 10; facts.push({ t: 'Meeting booked ' + dayF(String(w.next).slice(0, 10)), d: w.next }); }
    const liWho = Object.keys(l);
    if (liWho.length) { const last = newest(...liWho.map((k) => l[k].last)); sc += 15 + (fresh(last) ? 5 : 0); facts.push({ t: `Two-way LinkedIn with ${liWho.map((k) => TEAM[k] || k).join(' and ')}, last ${dayF(last)}`, d: last }); }
    else if (p.talked) { sc += 15; facts.push({ t: 'Two-way LinkedIn with Shruti', d: null }); }
    if (w && w.mailIn && (w.mailOut || w.lastMail)) { sc += 15 + (fresh(w.lastMail) ? 5 : 0); facts.push({ t: 'Email both ways, last ' + dayF(String(w.lastMail).slice(0, 10)), d: w.lastMail }); }
    if (w && w.chat) { sc += 15; facts.push({ t: `${w.chatSrc}, last ${dayF(String(w.chat).slice(0, 10))}`, d: w.chat }); }
    if (w && w.notes) { sc += 10; facts.push({ t: `${w.notes} conversation note${w.notes === 1 ? '' : 's'}, last ${dayF(String(w.lastNote).slice(0, 10))}`, d: w.lastNote }); }
    if (w && w.signed) { sc += 15; facts.push({ t: 'Signed our referral agreement', d: typeof w.signed === 'string' ? w.signed : null }); }
    sc = Math.min(100, sc);
    const band = sc >= 40 ? 'warm' : sc >= 15 ? 'known' : 'cold';
    /* Who should ask. */
    const pts = { mack: 0, shruti: 0 };
    const why = { mack: [], shruti: [] };
    const give = (k, n, t) => { if (!pts.hasOwnProperty(k)) return; pts[k] += n; why[k].push(t); };
    liWho.forEach((k) => give(k, 4, 'talks with them on LinkedIn'));
    if (p.talked && !liWho.length) give('shruti', 4, 'talks with them on LinkedIn');
    if (w && w.mailBy) give(String(w.mailBy).toLowerCase().replace(/@.*/, ''), 3, 'sent our last email');
    const own = String(p.owner || '').toLowerCase();
    if (own.startsWith('mack')) give('mack', 2, 'owns them in Zoho'); else if (own.startsWith('shruti')) give('shruti', 2, 'owns them in Zoho');
    if (p.mack && !p.shruti) give('mack', 1, 'is connected'); else if (p.shruti && !p.mack) give('shruti', 1, 'is connected');
    else if (p.mack && p.shruti) { const older = String(p.mack) <= String(p.shruti) ? 'mack' : 'shruti'; give(older, 0.5, 'has known them longer'); }
    let asker = null;
    if (pts.mack || pts.shruti) { asker = pts.mack >= pts.shruti ? 'mack' : 'shruti'; }
    return { score: sc, band, facts: facts.sort((a, b) => (Date.parse(b.d) || 0) - (Date.parse(a.d) || 0)), asker: asker ? TEAM[asker] : null, askWhy: asker ? why[asker].join(', ') : '' };
  };

  /* ---------- what they said themselves (Hemang, Dec 4, 2026) ----------
     A skill counts as heard from them when it appears in their own words: a sentence of a Fireflies call summary that
     names them or their company (and does not open on our side), a message they sent us by email, Telegram or
     WhatsApp that speaks for themselves (we, our, I, my), or something their company told us on record (acct_intel,
     kind told). Plain rules over the vocabulary; no AI reads anything here. The Chief of Staff feed is the 10 MB lazy
     part, fetched once when a search first runs; until it lands the calls and the company record still count. */
  const feedState = { state: 'idle', byZ: null };
  const loadFeed = () => {
    if (feedState.state !== 'idle' || typeof window.CC_LAZY !== 'function') return;
    feedState.state = 'loading';
    window.CC_LAZY('cos_feed').then((F) => {
      const pz = new Map();
      (F.people || []).forEach((x) => { if (x.zoho_id) pz.set(x.id, String(x.zoho_id)); });
      const byZ = new Map();
      (F.items || []).forEach((it) => {
        if (!['m365_mail', 'telegram', 'whatsapp'].includes(it.src)) return;
        const sender = it.from || ((it.p || []).find((e) => Array.isArray(e) && (e[1] === 'from' || e[1] === 'sender')) || [])[0];
        const zid = sender && pz.get(sender);
        if (!zid) return;
        if (!byZ.has(zid)) byZ.set(zid, []);
        byZ.get(zid).push({ at: it.at, src: it.src === 'm365_mail' ? 'email' : it.src === 'telegram' ? 'Telegram' : 'WhatsApp', text: String(it.text || '') });
      });
      feedState.byZ = byZ;
      feedState.state = 'ok';
    }).catch(() => { feedState.state = 'failed'; }).then(() => { if (st.q || facetOn()) drawResults(); });
  };
  const OURS_RE = /^\s*(tech ?transpire|true lean|tls\b|tt\b|akhani|mack|hemang|shruti|himanshu|our (side|team)|the team)/i;
  /* A sentence about what they need is not something they can deliver. */
  const NEED_RE = /\b(need|needs|needed|looking for|seeking|wants|want to find|requires|require|asked (us )?for|requested|hire|hiring|help with)\b/i;
  const FIRST_PERSON = /\b(we|our|i|my|us|i'm|we're|we've)\b/i;
  const GENERIC_CO = new Set(['solutions', 'solution', 'technologies', 'technology', 'tech', 'group', 'consulting', 'consultants', 'services', 'global', 'systems', 'partners', 'international', 'enterprises', 'digital', 'labs', 'software', 'network', 'networks', 'management', 'company', 'associates', 'holdings', 'ventures', 'capital', 'media', 'health', 'healthcare', 'financial', 'america', 'americas', 'usa']);
  const sentences = (t) => String(t || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map((x) => x.trim()).filter((x) => x.length >= 20 && x.length <= 500);
  const heardIndex = () => {
    const ff = new Map();
    rowsOf('ff_summaries').forEach((f) => { if (!f.zid) return; const k = String(f.zid); if (!ff.has(k)) ff.set(k, []); ff.get(k).push(f); });
    const intel = new Map();
    rowsOf('acct_intel').forEach((r) => { if (r.kind !== 'told' || !r.aid) return; const k = String(r.aid); if (!intel.has(k)) intel.set(k, []); intel.get(k).push(r); });
    return { ff, intel, feed: feedState.byZ };
  };
  const heardOf = (p, z, H) => {
    const ev = [];
    const nameWords = String(p.name || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
    const coWords = normCo(p.company).split(' ').filter((w) => w.length >= 4 && !GENERIC_CO.has(w));
    /* The person or their company has to be the one speaking or acting: named within the sentence's first eight
       words and followed by a verb of offering or doing. "Greg received dashboard access" is work we did for a
       client, not a skill of his, and a client's calls are about our work for them, so they are not read at all. */
    const who = [...nameWords, ...coWords].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let subjRe = null; /* built only for someone a call is on record with: most of the six thousand have none */
    const pattern = () => new RegExp('^(?:\\S+\\s+){0,7}?(?:[a-z]+\\s+)?(?:' + who.join('|') + ')\\b[^.]{0,80}?\\b(offers?|offering|provides?|providing|delivers?|delivering|does|do|did|builds?|built|runs?|ran|specializ\\w*|focus\\w*|presented|described|shared|explained|outlined|works?|worked|leads?|led|manages?|managed|has|have|brings?|supports?|serves?|serving|handles?|implements?|implemented|develops?|developed|sells?|resells?|partners? with|is an?|are an?)\\b', 'i');
    const names = (t) => { if (!who.length) return false; if (!subjRe) subjRe = pattern(); return subjRe.test(t); };
    if (p.zid && p.buyer !== 'client') (H.ff.get(String(p.zid)) || []).forEach((f) => sentences([f.summary, f.actions].filter(Boolean).join(' ')).forEach((t) => { if (names(t) && !OURS_RE.test(t) && !NEED_RE.test(t)) ev.push({ t, src: 'call', at: f.at, title: f.title || null }); }));
    if (z && z.account_id) (H.intel.get(String(z.account_id)) || []).forEach((r) => sentences(r.text).concat(String(r.text || '').length < 20 ? [] : []).forEach((t) => ev.push({ t, src: r.src === 'site' ? 'their website' : r.src === 'call' ? 'call' : 'email', at: r.at || null, title: null })));
    if (p.zid && H.feed) (H.feed.get(String(p.zid)) || []).forEach((m) => sentences(m.text).forEach((t) => { if (FIRST_PERSON.test(t) && !NEED_RE.test(t)) ev.push({ t, src: m.src, at: m.at, title: null }); }));
    return ev.slice(0, 60);
  };

  /* ---------- track record with us (Hemang, Dec 4, 2026) ----------
     What they have actually done with us, ranked first: client deals they referred that we won (Referred By on the
     deal, them or their company), a signed referral or platform agreement, and the firm's own Zoho Account fields the
     team fills in after working with them (Jobs Delivered With Us, Quality Rating, Availability, Rate). Those Account
     fields were empty on Dec 4, 2026; each result links to the record where they are kept, so the record builds up. */
  const trackIndex = () => {
    const byC = new Map(); const byA = new Map();
    rowsOf('rb_rows').forEach((d) => {
      if (d.status !== 'won') return;
      if (d.by_id) { const k = String(d.by_id); byC.set(k, (byC.get(k) || []).concat(d)); }
      else if (d.by_account_id) { const k = String(d.by_account_id); byA.set(k, (byA.get(k) || []).concat(d)); }
    });
    const platform = new Set();
    rowsOf('deals_tagged').forEach((d) => { if (/platform/i.test(d.kind || '') && d.stage === 'Closed' && d.account_id) platform.add(String(d.account_id)); });
    return { byC, byA, platform };
  };
  const BAD_RATING = /poor|bad|avoid|do not|don't|unreliable|low/i;
  const GOOD_RATING = /excellent|great|good|strong|reliable|high|5|4/i;
  const trackOf = (p, z, acc, T) => {
    const won = [...(p.zid ? T.byC.get(String(p.zid)) || [] : []), ...(acc ? T.byA.get(acc.id) || [] : [])];
    const out = { won: won.length, wonAmt: won.reduce((t, d) => t + (Number(d.amount) || 0), 0), platform: Boolean(acc && T.platform.has(acc.id)), jobs: acc ? acc.jobs : null, rating: acc ? acc.rating : null, avail: acc ? acc.avail : null, rate: acc ? acc.rate : null };
    let sc = 0;
    if (out.won) sc += Math.min(30, 15 * out.won);
    if (out.platform) sc += 10;
    if (out.jobs) sc += 20;
    if (out.rating) sc += BAD_RATING.test(out.rating) ? -40 : GOOD_RATING.test(out.rating) ? 20 : 0;
    out.score = sc;
    out.proven = out.won > 0 || Boolean(out.jobs) || out.platform || (out.rating && !BAD_RATING.test(out.rating));
    return out;
  };
  /* ---------- the model: built once per data change ---------- */
  let model = null;
  let built = null;
  const sig = () => ['res_people', 'res_candidates', 'res_firms', 'res_li', 'qa_contact_rows', 'mack_network', 'shruti_network', 'account_caps', 'mtg_people', 'met_days', 'meetings', 'ff_summaries', 'b2b_mail_people', 'cos_digest', 'contact_notes', 'agreements', 'li_twoway', 'acct_intel', 'rb_rows', 'deals_tagged'].map((id) => { const d = dataOf(id); return d.status + ':' + (Array.isArray(d.data) ? d.data.length : 0); }).join('|') + '|feed:' + feedState.state;

  const build = () => {
    const s = sig();
    if (model && built === s) return model;
    const raw = rowsOf('res_people').concat(rowsOf('res_candidates'));
    if (!raw.length) { model = { ready: false, status: dataOf('res_people').status }; built = s; return model; }
    const zBySlug = new Map();
    const zById = new Map();
    rowsOf('qa_contact_rows').forEach((z) => { if (z.li_slug) zBySlug.set(String(z.li_slug).toLowerCase(), z); zById.set(String(z.id), z); });
    const grade = new Map();
    [['mack_network', 'Mack'], ['shruti_network', 'Shruti']].forEach(([id, who]) => rowsOf(id).forEach((g) => {
      const k = slugOf(g.url);
      if (!k || grade.has(k)) return;
      const dm = parseMaybe(g.dm);
      grade.set(k, { fit: blank(g.fit) ? null : g.fit, type: blank(g.type) ? null : g.type, why: blank(g.why) ? null : g.why, refer: blank(g.refer) ? null : g.refer, calls: Number(g.calls) || 0, talked: Boolean(dm && Number(dm.n_in) > 0 && Number(dm.n_out) > 0), who });
    }));
    /* Their company's Zoho Account (Partners tab, Dec 4, 2026): what the firm offers and its industry. A founder whose
       title says only "Founder" is placed through it. Found through their Zoho contact's Account, else by company name. */
    const liBySlug = new Map();
    rowsOf('res_li').forEach((x) => { if (x.s) liBySlug.set(String(x.s).toLowerCase(), x); });
    const firmWeb = new Map();
    rowsOf('res_firms').forEach((f) => { const k = normCo(f.co); if (k && !firmWeb.has(k)) firmWeb.set(k, f); });
    const accById = new Map();
    const accByName = new Map();
    rowsOf('account_caps').forEach((a) => {
      const caps = (Array.isArray(a.Capability_Areas) ? a.Capability_Areas : String(a.Capability_Areas || '').split(';')).map((x) => String(x).trim()).filter(Boolean);
      const inferred = /inferred/i.test(a.Capability_Confidence || '');
      const r = { id: String(a.id), jobs: blank(a.Jobs_Delivered_With_Us) ? null : String(a.Jobs_Delivered_With_Us), rating: blank(a.Quality_Rating) ? null : String(a.Quality_Rating), avail: blank(a.Availability) ? null : String(a.Availability), rate: blank(a.Rate_Commercial_Terms) ? null : String(a.Rate_Commercial_Terms), country: blank(a.Billing_Country) ? null : a.Billing_Country, state: blank(a.Billing_State) ? null : a.Billing_State, name: a.Account_Name || '', caps: inferred ? [] : caps, skills: blank(a.Skills_Tools) ? '' : a.Skills_Tools, ind: blank(a.Industries) ? '' : a.Industries,
        coverage: blank(a.Coverage) ? null : String(a.Coverage), about: blank(a.Description) ? null : String(a.Description), cert: blank(a.Certifications) ? null : String(a.Certifications), sourcing: blank(a.Sourcing_Model) ? null : (Array.isArray(a.Sourcing_Model) ? a.Sourcing_Model.join(', ') : String(a.Sourcing_Model)), type: blank(a.Account_Type_s) ? null : (Array.isArray(a.Account_Type_s) ? a.Account_Type_s.join(', ') : String(a.Account_Type_s)) };
      accById.set(String(a.id), r);
      const k = normCo(a.Account_Name);
      if (k && !accByName.has(k)) accByName.set(k, r);
    });
    const W = warmIndex();
    const H = heardIndex();
    const T = trackIndex();
    const people = [];
    const buyers = { icp: 0, client: 0 };
    const exports = {};
    const unconnected = [];
    /* A TLS candidate: no LinkedIn connection and no Zoho record, so no warmth, buyer or track record; their resume
       supplies the role, the skills and where they are. */
    const candOf = (r) => {
      const p = {
        name: r.n, slug: null, position: r.role || '', company: '', ci: null, mack: null, shruti: null,
        grp: E.CAND_GROUP, conf: null, caps: null, detail: null, src: null, agr: false, org: null,
        zid: null, priority: null, owner: null, dnc: false, buyer: null, partner: false, acct: null,
        gfit: null, gtype: null, gwhy: null, grefer: null, calls: 0, talked: false,
        resume: [r.role, r.skills].filter(Boolean).join(', '), yrs: r.yrs == null ? null : Number(r.yrs), city: r.city || null,
        mo: r.mo || null, mnda: Boolean(r.mnda), folder: r.folder || null, resumeUrl: r.resume || null, sum: r.sum || null, flag: r.flag || null, noresume: Boolean(r.noresume),
        heardEv: [], heard: '', track: null, warm: null,
      };
      p.country = (r.ct || r.st) ? normCountry(r.ct, r.st) : null;
      p.state = r.st ? normState(r.st, p.country) : null;
      p.locSrc = p.country ? 'resume' : null;
      p.c = E.classify(p);
      /* No employer on a candidate row, which the classifier would read as self-employed. */
      p.c.ind = p.c.ind.filter((k) => k !== 'indep');
      return p;
    };
    raw.forEach((r) => {
      if (r.kind === 'export') { exports[r.who] = r; return; }
      if (r.kind === 'unconnected') { unconnected.push(r); return; }
      if (r.kind === 'cand') { people.push(candOf(r)); return; }
      if (r.kind !== 'person') return;
      const z = (r.s && zBySlug.get(String(r.s).toLowerCase())) || (r.zid && zById.get(String(r.zid))) || null;
      const ours = r.grp === 'Internal team';
      const buyer = ours ? null : (r.grp === 'Client' || (z && (/client/i.test(z.type || '') || /client/i.test(z.rel || '')))) ? 'client' : (z && z.camps.includes('icp')) ? 'icp' : null;
      if (buyer) buyers[buyer] += 1;
      const g = (r.s && grade.get(String(r.s).toLowerCase())) || null;
      const p = {
        name: r.n, slug: r.s || null, position: r.p || '', company: r.c || '', ci: r.ci || null, mack: r.m || null, shruti: r.h || null,
        grp: r.grp || null, conf: r.conf || null, caps: r.caps || null, detail: r.detail || null, src: r.src || null, agr: Boolean(r.agr), org: r.org || null,
        zid: z ? String(z.id) : (r.zid || null), priority: z ? z.priority : null, owner: z ? z.assigned : null, dnc: z ? z.dnc : false,
        buyer, partner: isPartnerish(z) || (r.grp && /partner|vendor|advisor/i.test(r.grp)),
        acct: null,
        gfit: g && g.fit, gtype: g && g.type, gwhy: g && g.why, grefer: g && g.refer, calls: g ? g.calls : 0, talked: g ? g.talked : false,
      };
      const acc = (z && z.account_id && accById.get(String(z.account_id))) || (r.c && accByName.get(normCo(r.c))) || null;
      if (acc) { p.acct = acc.name; p.acctId = acc.id; p.firm = acc.skills; p.fcaps = acc.caps.join(';'); p.coInd = acc.ind; }
      /* Web research on the employer (Hemang, Dec 9, 2026; dataset res_firms): fills in only what Zoho leaves
         empty. A large employer gives the industry alone. */
      const lx = r.s && liBySlug.get(String(r.s).toLowerCase());
      if (lx) p.li = { e: lx.e || [], m: lx.m || [] };
      const fw = r.c && firmWeb.get(normCo(r.c));
      if (fw) {
        if (!p.ci && fw.ind) p.ci = fw.ind;
        p.firmWhat = fw.what || null; p.firmUrl = fw.url || null;
        if (!p.firm && !p.fcaps && fw.keys && fw.keys.length) p.firmKeys = fw.keys;
      }
      p.track = trackOf(p, z, acc, T);
      /* Where they are (Hemang, Dec 4, 2026: from Zoho, filled going forward): the contact's Mailing address, else
         their company Account's Billing address. LinkedIn's export carries no location, so a person not in Zoho, or in
         Zoho with no address, reads Not recorded. */
      /* Best first: their Zoho contact's own address; a place named in their company or title ("Deloitte Mexico");
         their company Account's address in Zoho; the company's headquarters from the reviewed employer map, which
         says where the company is based, not necessarily where they sit. */
      const loc = (z && (z.country || z.state)) ? { country: z.country, state: z.state, src: 'contact' }
        : r.lw === 'name' ? { country: r.lc, state: r.ls || null, src: 'name' }
          : (acc && (acc.country || acc.state)) ? { country: acc.country, state: acc.state, src: 'account' }
            : r.lc ? { country: r.lc, state: r.ls || null, src: 'hq' } : null;
      p.country = loc ? normCountry(loc.country, loc.state) : null;
      p.state = loc && loc.state ? normState(loc.state, p.country) : null;
      p.locSrc = loc ? loc.src : null;
      p.heardEv = heardOf(p, z, H);
      p.heard = p.heardEv.map((x) => x.t).join(' . ');
      p.c = E.classify(p);
      p.warm = warmthOf(p, W);
      people.push(p);
    });
    const counts = {};
    people.forEach((p) => p.c.skills.forEach((k) => { counts[k.key] = (counts[k.key] || 0) + 1; }));
    const facet = { func: {}, ind: {}, sen: {} };
    people.forEach((p) => {
      (p.c.func.length ? p.c.func : ['none']).forEach((k) => { facet.func[k] = (facet.func[k] || 0) + 1; });
      (p.c.ind.length ? p.c.ind : ['none']).forEach((k) => { facet.ind[k] = (facet.ind[k] || 0) + 1; });
      facet.sen[p.c.sen] = (facet.sen[p.c.sen] || 0) + 1;
    });
    model = { ready: true, people, counts, buyers, exports, unconnected, facet, accounts: [...accById.values()],
      cands: people.filter((p) => p.grp === E.CAND_GROUP).length,
      noSkill: people.filter((p) => !p.c.skills.length && !(p.c.caps || []).length).length,
      uncat: people.filter(uncategorized).length };
    built = s;
    return model;
  };

  /* ---------- state ---------- */
  const st = { q: '', fit: 'all', who: 'all', zoho: false, buyer: 'all', func: 'all', sen: 'all', ind: 'all', country: 'all', region: 'all', warm: false, order: 'match', shown: PAGE, sel: -1, sugg: [] };
  let root = null;
  let input = null;
  let sugBox = null;
  let resultsBox = null;
  let overview = null;
  let facetBox = null;
  const facetOn = () => st.func !== 'all' || st.sen !== 'all' || st.ind !== 'all' || st.country !== 'all' || st.region !== 'all';
  const facetOk = (p) => (st.func === 'all' || (st.func === 'none' ? !p.c.func.length : p.c.func.includes(st.func)))
    && (st.ind === 'all' || (st.ind === 'none' ? !p.c.ind.length : p.c.ind.includes(st.ind)))
    && (st.sen === 'all' || p.c.sen === st.sen)
    && (st.country === 'all' || (st.country === NO_LOC ? !p.country : p.country === st.country))
    && (st.region === 'all' || (st.region === NO_LOC ? !p.state : p.state === st.region));
  /* Function, seniority and industry: three dropdowns under the search box, each counting what the other two and the
     typed search leave, so a choice never leads to an empty list without saying so. */
  const drawFacets = (base) => {
    if (!facetBox) return;
    facetBox.replaceChildren();
    const m = build();
    if (!m.ready) return;
    const mk = (key, label, options, valueOf) => {
      const cnt = {};
      base.forEach((p) => {
        const saved = st[key]; st[key] = 'all';
        const ok = facetOk(p);
        st[key] = saved;
        if (!ok) return;
        valueOf(p).forEach((v) => { cnt[v] = (cnt[v] || 0) + 1; });
      });
      const wrap = el('label', 'cc-res-facet');
      wrap.append(el('span', null, label));
      const sel = el('select');
      const all = el('option', null, 'Any'); all.value = 'all'; sel.append(all);
      options.forEach(([k, text]) => { if (!cnt[k] && st[key] !== k) return; const o = el('option', null, `${text} (${intF(cnt[k] || 0)})`); o.value = k; sel.append(o); });
      sel.value = st[key];
      sel.addEventListener('change', () => { st[key] = sel.value; st.shown = PAGE; drawResults(); });
      wrap.append(sel);
      facetBox.append(wrap);
    };
    mk('func', 'Function', [...E.FUNCTIONS, ['none', 'Not categorized yet']], (p) => (p.c.func.length ? p.c.func : ['none']));
    mk('sen', 'Seniority', SEN_ORDER.map((k) => [k, E.SEN_LABEL[k] || k]), (p) => [p.c.sen]);
    mk('ind', 'Industry', [...E.INDUSTRIES, ['none', 'Industry not known']], (p) => (p.c.ind.length ? p.c.ind : ['none']));
    /* Country and state: listed from what Zoho holds, most people first, Not recorded last. State follows the chosen
       country, so a list of states never mixes countries. */
    const byCount = (vals) => { const n = {}; vals.forEach((v) => { if (v) n[v] = (n[v] || 0) + 1; }); return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b)); };
    const located = m.people.filter((p) => p.country || p.state).length;
    if (located) {
      mk('country', 'Country', [...byCount(m.people.map((p) => p.country)).map((k) => [k, k]), [NO_LOC, 'Not known']], (p) => [p.country || NO_LOC]);
      /* No State dropdown (Hemang, Dec 4, 2026): a state is typed in the search bar, where it is suggested. */
    } else {
      facetBox.append(el('span', 'cc-res-facet-note', 'Country and state: none known yet.'));
    }
    if (facetOn()) {
      const clr = el('button', 'cc-chip', 'Clear filters');
      clr.type = 'button';
      clr.addEventListener('click', () => { st.func = 'all'; st.sen = 'all'; st.ind = 'all'; st.country = 'all'; st.region = 'all'; st.shown = PAGE; drawResults(); });
      facetBox.append(clr);
    }
  };
  const browse = (f) => { st.like = null; Object.assign(st, { func: 'all', sen: 'all', ind: 'all', country: 'all', region: 'all' }, f); st.shown = PAGE; if (st.q) { st.q = ''; input.value = ''; } drawResults(); root.scrollIntoView({ block: 'start' }); };

  const runSearch = (q) => {
    st.q = q;
    st.like = null;
    st.logged = false;
    st.shown = PAGE;
    st.fit = 'all';
    st.who = 'all';
    st.zoho = false;
    st.buyer = 'all';
    input.value = q;
    closeSug();
    drawResults();
    smartRun(q);
    try { history.replaceState(null, '', '#res' + (q ? '=' + encodeURIComponent(q) : '')); } catch (err) { /* sandboxed frame */ }
  };

  /* ---------- suggestions ---------- */
  const closeSug = () => { st.sugg = []; st.sel = -1; sugBox.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const drawSug = () => {
    const m = build();
    const t = input.value.trim();
    sugBox.replaceChildren();
    if (!t || t.length < 2) { closeSug(); return; }
    /* Countries and states are suggested beside skills (Hemang, Dec 4, 2026), matched on the start of any word of
       the place name, most people first; picking one searches that place. */
    const places = placesOf(m).filter((x) => x.words.some((w) => w.startsWith(t.toLowerCase()))).slice(0, 4);
    const skills = m.ready ? E.suggest(t, m.counts, SUGGEST) : [];
    const items = [...places.map((x) => ({ kind: 'place', x, q: x.name })), ...skills.map((s) => ({ kind: 'skill', s, q: s.role || s.label }))];
    st.sugg = items.slice();
    items.push({ kind: 'text', t });
    items.forEach((it, i) => {
      const li = el('li', 'cc-res-sug');
      li.id = 'cc-res-sug-' + i;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === st.sel));
      if (it.kind === 'place') {
        li.append(el('b', null, it.x.name), el('span', 'cc-res-sug-cap', it.x.country ? 'State · ' + it.x.country : 'Country'), el('span', 'cc-res-sug-n', intF(it.x.n) + (it.x.n === 1 ? ' person' : ' people')));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); runSearch(it.q); });
      } else if (it.kind === 'skill') {
        li.append(el('b', null, it.s.label), el('span', 'cc-res-sug-cap', it.s.cap || 'Domain'), el('span', 'cc-res-sug-n', intF(it.s.n) + (it.s.n === 1 ? ' person' : ' people')));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); runSearch(it.s.role || it.s.label); });
      } else {
        li.classList.add('cc-res-sug-text');
        li.append(el('span', null, 'Search titles, companies and notes for “' + it.t + '”'));
        li.addEventListener('mousedown', (e) => { e.preventDefault(); runSearch(it.t); });
      }
      sugBox.append(li);
    });
    sugBox.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const pickSug = (i) => {
    const s = st.sugg[i];
    runSearch(s ? s.q : input.value.trim());
  };
  let placeCache = null;
  const placesOf = (m) => {
    if (placeCache && placeCache.m === m) return placeCache.list;
    const n = new Map();
    (m.people || []).forEach((p) => {
      if (p.country) { const k = 'c|' + p.country; n.set(k, n.get(k) || { name: p.country, country: null, n: 0 }); n.get(k).n += 1; }
      if (p.state) { const k = 's|' + p.state; n.set(k, n.get(k) || { name: p.state, country: p.country || null, n: 0 }); n.get(k).n += 1; }
    });
    const list = [...n.values()].map((x) => ({ ...x, words: x.name.toLowerCase().split(/[\s,.-]+/).filter(Boolean) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    placeCache = { m, list };
    return list;
  };


  /* ---------- a whole request in one line (Hemang, Dec 4, 2026) ----------
     "senior Salesforce developer in Texas we already know, available now" is read into its parts by plain rules: the
     place (a country or state the people list holds, with its lead-in word), who to include (people we already talk
     to, people proven with us, people in Zoho), availability, and filler that says nothing about the person. What is
     left goes to the skill search as before. The results line says how the request was read. */
  const PLACE_ALIAS = { usa: 'United States', 'u.s.': 'United States', 'u.s.a.': 'United States', america: 'United States', uk: 'United Kingdom', 'u.k.': 'United Kingdom', uae: 'United Arab Emirates', dubai: 'United Arab Emirates' };
  const FLAG_RES = [
    ['warm', /\b(we (already )?(know|talk to|work with|have met)( them)?|someone we know|people we know|known to us|warm(est)?|already talk(ing)? to)\b/i],
    ['proven', /\b(proven( with us)?|worked with us before|delivered (for|with) us|has worked with us|track record)\b/i],
    ['zoho', /\b(in (the )?(zoho|crm))\b/i],
    ['avail', /\b(available( now| immediately| asap)?|availability|asap|immediately|right away|can start (now|soon))\b/i],
  ];
  const FILLER = /\b(i need|we need|need|looking for|find( me)?|show( me)?|get( me)?|who can|who could|someone|somebody|anyone|a|an|the|to|for|with|and|or|please|good|great|best|experienced|expert|remote|on-?site|hybrid|part[- ]time|full[- ]time|freelance|for \d+ (weeks?|months?)|\d+ (weeks?|months?)|now|today|soon|urgently|urgent|who is|that is|that are|who are|based|located|living|working|from|in|near|around)\b/gi;
  const parseRequest = (raw, m) => {
    let t = ' ' + String(raw || '').toLowerCase().replace(/[,;!?]/g, ' ') + ' ';
    const flags = {};
    FLAG_RES.forEach(([k, re]) => { if (re.test(t)) { flags[k] = true; t = t.replace(re, ' '); } });
    let place = null;
    const names = placesOf(m).map((x) => x.name.toLowerCase()).concat(Object.keys(PLACE_ALIAS)).sort((a, b) => b.length - a.length);
    for (const n of names) {
      const re = new RegExp('(?:\\b(?:in|from|based in|located in|near|around)\\s+)?(?<![a-z])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z])');
      if (re.test(t) && !(n === 'mexico' && /new mexico/.test(t))) { place = PLACE_ALIAS[n] || placesOf(m).find((x) => x.name.toLowerCase() === n).name; t = t.replace(re, ' '); break; }
    }
    const before = t.replace(/\s+/g, ' ').trim();
    const core = before.split(' ').length > 1 || flags.warm || flags.proven || place || flags.avail ? before.replace(FILLER, ' ').replace(/\s+/g, ' ').trim() : before;
    return { core, place, flags, plain: !place && !Object.keys(flags).length && core === String(raw || '').toLowerCase().trim() };
  };
  const inPlaceOf = (p, place) => Boolean(place) && (p.country === place || p.state === place);
  /* ---------- results ---------- */
  const SUPPLIERS = new Set(['Delivery partner', 'Platform provider / vendor', 'Advisor']);
  const FIT_ORDER = ['team', 'partner', 'cand', 'does', 'leads', 'firm', 'sources', 'knows'];
  const nameNode = (p) => {
    const n = el('button', 'cc-res-name', p.name);
    n.type = 'button';
    if (p.zid) n.dataset.cid = p.zid; else if (p.slug) n.dataset.liUrl = 'https://www.linkedin.com/in/' + p.slug;
    n.title = p.zid ? 'Open their brief' : p.folder ? 'Open their candidate folder on Google Drive' : 'Open their LinkedIn profile';
    n.addEventListener('click', () => {
      if (p.folder && !p.zid) window.open(p.folder, '_blank', 'noopener');
      else if (p.zid && typeof window.CC_BRIEF === 'function') window.CC_BRIEF(p.zid);
      else if (p.slug) window.open('https://www.linkedin.com/in/' + p.slug, '_blank', 'noopener');
    });
    return n;
  };
  const via = (p) => [p.mack ? 'Mack' + (dayF(p.mack) ? ' since ' + dayF(p.mack) : '') : null, p.shruti ? 'Shruti' + (dayF(p.shruti) ? ' since ' + dayF(p.shruti) : '') : null].filter(Boolean).join('; ') || (p.grp === 'Internal team' ? 'Our team' : p.grp === E.CAND_GROUP ? 'Resume on file' + (p.mo ? ', submitted ' + monthF(p.mo) : '') : '—');
  const WARM_LABEL = { warm: 'We talk to them', known: 'Some contact', cold: 'Connected only' };
  const warmCell = (p) => {
    const td = el('td', 'cc-res-warm');
    if (p.grp === E.CAND_GROUP) {
      td.append(el('span', 'cc-res-warmpill cc-res-warm-cand', 'TLS candidate'));
      td.append(el('small', null, p.mnda ? 'Candidate MNDA in their folder' : 'No MNDA found in their folder'));
      td.append(el('small', 'cc-res-muted', via(p)));
      return td;
    }
    const w = p.warm || { band: 'cold', facts: [], score: 0 };
    const pill = el('span', 'cc-res-warmpill cc-res-warm-' + w.band, WARM_LABEL[w.band]);
    pill.title = 'Warmth ' + w.score + ' of 100, from meetings, calls, LinkedIn, email, chats, notes and agreements on record';
    td.append(pill);
    w.facts.slice(0, 3).forEach((f) => td.append(el('small', null, f.t)));
    if (w.asker) { const a = el('small', 'cc-res-ask'); a.append(el('b', null, 'Ask: ' + w.asker), document.createTextNode(' (' + w.askWhy + ')')); td.append(a); }
    td.append(el('small', 'cc-res-muted', via(p)));
    return td;
  };
  const zohoCell = (p) => {
    const td = el('td', 'cc-res-zoho');
    if (p.grp === E.CAND_GROUP) {
      /* Their Drive folder is the record: resume, MNDA and anything else submitted with them. */
      if (p.folder) { const a = el('a', 'cc-res-record', 'Candidate folder'); a.href = p.folder; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open their folder in TLS Candidate Submissions on Google Drive'; td.append(a); }
      if (p.resumeUrl) { const a = el('a', 'cc-res-record', 'Resume'); a.href = p.resumeUrl; a.target = '_blank'; a.rel = 'noopener'; td.append(a); }
      td.append(el('span', 'cc-res-muted', 'Not in Zoho'));
      return td;
    }
    if (!p.zid) { td.append(el('span', 'cc-res-muted', 'Not in Zoho')); return td; }
    td.append(el('span', null, [p.priority ? 'P' + p.priority : 'No Priority', p.owner ? 'owner ' + p.owner : 'no owner'].join(', ')));
    if (p.dnc) td.append(el('span', 'cc-res-dnc', 'Do Not Contact'));
    if (p.acctId) {
      const a = el('a', 'cc-res-record', 'Record how it went');
      a.href = 'https://crm.zoho.com/crm/org899412015/tab/Accounts/' + encodeURIComponent(p.acctId);
      a.target = '_blank'; a.rel = 'noopener';
      a.title = 'Open ' + (p.acct || 'their firm') + ' in Zoho to fill Jobs Delivered With Us, Quality Rating, Availability and Rate; they rank proven people first here';
      td.append(a);
    }
    return td;
  };

  const drawResults = () => {
    if (st.q) loadFeed();
    const m = build();
    resultsBox.replaceChildren();
    const liking = Boolean(st.like) && !st.q;
    const browsing = !st.q && !liking && facetOn();
    overview.hidden = Boolean(st.q) || browsing || liking;
    if (!m.ready) { if (st.q || browsing) resultsBox.append(el('p', 'cc-res-note', 'The people list is not in this build yet.')); return; }
    if (!st.q && !browsing && !liking) { drawFacets(m.people); return; }
    let res;
    let req = null;
    let likeP = null;
    if (liking) {
      likeP = m.people.find((p) => slKey(p) === st.like) || null;
      res = { q: { skills: [], roles: [], words: [], phrases: [] }, rows: likeP ? E.similar(m.people, likeP, { limit: 200 }) : [] };
    } else if (browsing) {
      /* No search typed, only filters: everyone they leave, ours and partners first, then those we know best. */
      const rank = (p) => (p.grp === 'Internal team' ? 40 : SUPPLIERS.has(p.grp) ? 30 : p.grp === E.CAND_GROUP ? 24 : 0) + (p.zid ? 6 : 0) + (p.partner ? 8 : 0) + Math.round((p.warm ? p.warm.score : 0) * 0.4) + (p.mack && p.shruti ? 3 : 0) + (p.c.skills.length ? 2 : 0);
      const rows = m.people.map((p) => ({ p, fit: E.baseFit(p), sc: rank(p), sk: null, reasons: [], browse: true }));
      rows.sort((a, b) => b.sc - a.sc || String(a.p.name).localeCompare(String(b.p.name)));
      res = { q: { skills: [], roles: [], words: [], phrases: [] }, rows };
    } else {
      req = parseRequest(st.q, m);
      if (!req.core && req.place) {
        res = { q: { skills: [], roles: [], words: [], phrases: [] }, rows: m.people.filter((p) => inPlaceOf(p, req.place)).map((p) => ({ p, fit: E.baseFit(p), sc: (p.warm ? p.warm.score : 0) + (p.track ? p.track.score : 0), sk: null, reasons: ['Located in ' + [p.state, p.country].filter(Boolean).join(', ') + (p.locSrc === 'hq' ? ' (company HQ)' : '')] })).sort((a, b) => b.sc - a.sc) };
      } else {
        res = E.search(m.people, req.core || st.q);
        /* A place word that is also part of a name or title ("Michael Jordan") must not empty the list: when nobody
           matching the rest is in that place, the place is left out and the results line says so. */
        if (req.place && !res.rows.some((r) => inPlaceOf(r.p, req.place))) { req.placeDropped = req.place; req.place = null; res = E.search(m.people, st.q); }
        if (req.place) res.rows = res.rows.filter((r) => inPlaceOf(r.p, req.place)).map((r) => ({ ...r, reasons: r.reasons.concat('Located in ' + [r.p.state, r.p.country].filter(Boolean).join(', ') + (r.p.locSrc === 'hq' ? ' (company HQ)' : '')) }));
      }
      if (req.flags.warm) res.rows = res.rows.filter((r) => r.p.warm && r.p.warm.band !== 'cold');
      if (req.flags.proven) res.rows = res.rows.filter((r) => r.p.track && r.p.track.proven);
      if (req.flags.zoho) res.rows = res.rows.filter((r) => r.p.zid);
      if (req.flags.avail) res.rows.sort((a, b) => ((b.p.track && b.p.track.avail && !/unknown/i.test(b.p.track.avail)) ? 1 : 0) - ((a.p.track && a.p.track.avail && !/unknown/i.test(a.p.track.avail)) ? 1 : 0));
    }
    drawFacets(res.rows.map((r) => r.p));
    if (!browsing && st.q && !st.logged) { st.logged = true; logSearch(st.q, res.rows.filter((r) => STRONG_FITS.has(r.fit)).length, res.rows.filter((r) => STRONG_FITS.has(r.fit) && r.p.warm && r.p.warm.band !== 'cold').length); }
    const q = res.q;
    const wanted = q.skills.map((k) => E.SKILL.get(k)).filter(Boolean);
    const matched = res.rows.filter((r) => facetOk(r.p)).length;
    const head = el('div', 'cc-res-head');
    const fdesc = [st.func !== 'all' ? FUNC_LABEL.get(st.func) : null, st.sen !== 'all' ? E.SEN_LABEL[st.sen] : null, st.ind !== 'all' ? IND_LABEL.get(st.ind) : null, st.country !== 'all' ? (st.country === NO_LOC ? 'Country not known' : st.country) : null, st.region !== 'all' ? (st.region === NO_LOC ? 'State not known' : st.region) : null].filter(Boolean).join(' · ');
    const title = el('h3', null, liking ? `${intF(matched)} ${matched === 1 ? 'person' : 'people'} like ${likeP ? likeP.name : 'that person'}` : browsing ? `${intF(matched)} ${matched === 1 ? 'person' : 'people'}: ${fdesc}` : `${intF(matched)} ${matched === 1 ? 'person' : 'people'} for “${st.q}”${fdesc ? ' · ' + fdesc : ''}`);
    head.append(title);
    if (!browsing && req && !req.core && req.place) head.append(el('p', 'cc-res-note', 'Everyone whose address, or whose company, is in ' + req.place + ', people we know best first.'));
    else if (!browsing && !liking) head.append(el('p', 'cc-res-note', wanted.length
      ? 'Read as ' + wanted.map((s) => s.label + (s.cap ? ' (' + s.cap + ')' : '')).join(' and ') + (q.roles.length ? '; titles with “' + q.roles.join('”, “') + '” first' : '') + (q.words.length ? '; also looking for “' + q.words.join(' ') + '”' : '') + '.' + (E.fixQuery(st.q) !== st.q.trim().toLowerCase().replace(/\s+/g, ' ') ? ' (Read “' + st.q + '” as “' + E.fixQuery(st.q) + '”.)' : '')
      : 'No skill in the vocabulary matched, so this is a plain search of titles, companies, names and our notes.'));
    else if (st.func === 'none') head.append(el('p', 'cc-res-note', 'Nothing in their title, company name, our notes or their firm’s Zoho record names a function. Most are founders and owners whose title is only “Founder” or “CEO”; recording what their firm does on its Zoho Account places them.'));
    if (liking) {
      const back = el('button', 'cc-chip', 'Close'); back.type = 'button';
      back.addEventListener('click', () => { st.like = null; drawResults(); });
      head.append(el('p', 'cc-res-note', likeP ? 'Sharing their skills first, then function, industry and level; among equals, people we know best first.' + (likeP.c.skills.length ? ' Their skills: ' + likeP.c.skills.map((k) => E.SKILL.get(k.key).label).join(', ') + '.' : ' Their title names no skill, so this goes by function and industry.') : 'That person is no longer in the list.'), back);
    }
    if (req && !req.plain) {
      const parts = [req.core ? '“' + req.core + '”' : null, req.place ? 'in ' + req.place + ' (their address or their company’s)' : null, req.flags.warm ? 'only people we already have contact with' : null, req.flags.proven ? 'only people proven with us' : null, req.flags.zoho ? 'only people in Zoho' : null, req.flags.avail ? 'availability recorded first (recorded for few firms so far)' : null, req.placeDropped ? 'nobody matching it is known to be in ' + req.placeDropped + ', so the place was not applied' : null].filter(Boolean);
      head.append(el('p', 'cc-res-note cc-res-req', 'Your request, read as: ' + parts.join(' · ') + '.'));
    }
    resultsBox.append(head);
    if (!res.rows.length || !matched) {
      resultsBox.append(el('p', 'cc-res-note', res.rows.length ? 'Nobody matches the filters as well as the search. Clear a filter above.' : 'Nobody matched. Try a broader word (security instead of SOC 2 auditor), a tool (Salesforce, Power BI), or a company name.'));
      drawUnconnected(wanted);
      return;
    }
    const byFit = {};
    const byWho = { mack: 0, shruti: 0, both: 0 };
    res.rows.forEach((r) => { byFit[r.fit] = (byFit[r.fit] || 0) + 1; if (r.p.mack && r.p.shruti) byWho.both += 1; else if (r.p.mack) byWho.mack += 1; else if (r.p.shruti) byWho.shruti += 1; });
    const chips = el('div', 'cc-res-chips');
    const chip = (label, n, on, fn) => { const b = el('button', 'cc-chip', label + ' ' + intF(n)); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', fn); return b; };
    chips.append(chip('All', res.rows.length, st.fit === 'all', () => { st.fit = 'all'; st.shown = PAGE; drawResults(); }));
    FIT_ORDER.forEach((f) => { if (byFit[f]) chips.append(chip(E.FIT[f].label, byFit[f], st.fit === f, () => { st.fit = st.fit === f ? 'all' : f; st.shown = PAGE; drawResults(); })); });
    const chips2 = el('div', 'cc-res-chips');
    [['all', 'Anyone', res.rows.length], ['mack', 'Mack’s connections', byWho.mack + byWho.both], ['shruti', 'Shruti’s connections', byWho.shruti + byWho.both]].forEach(([k, label, n]) => chips2.append(chip(label, n, st.who === k, () => { st.who = k; st.shown = PAGE; drawResults(); })));
    const zb = el('button', 'cc-chip', 'In Zoho only');
    zb.type = 'button'; zb.setAttribute('aria-pressed', String(st.zoho));
    zb.addEventListener('click', () => { st.zoho = !st.zoho; st.shown = PAGE; drawResults(); });
    chips2.append(zb);
    const nWarm = res.rows.filter((r) => r.p.warm && r.p.warm.band !== 'cold').length;
    const wb = el('button', 'cc-chip', 'Contact on record ' + intF(nWarm));
    wb.type = 'button'; wb.setAttribute('aria-pressed', String(st.warm));
    wb.title = 'Only people with a meeting, call, two-way LinkedIn or email, chat, conversation note or signed agreement on record';
    wb.addEventListener('click', () => { st.warm = !st.warm; st.shown = PAGE; drawResults(); });
    chips2.append(wb);
    const nProven = res.rows.filter((r) => r.p.track && r.p.track.proven).length;
    if (nProven || st.proven) {
      const pb = el('button', 'cc-chip', 'Proven with us ' + intF(nProven));
      pb.type = 'button'; pb.setAttribute('aria-pressed', String(Boolean(st.proven)));
      pb.title = 'Referred a deal we won, delivered with us, or rated well in Zoho';
      pb.addEventListener('click', () => { st.proven = !st.proven; st.shown = PAGE; drawResults(); });
      chips2.append(pb);
    }
    const ob = el('button', 'cc-chip', st.order === 'warm' ? 'Order: warmest first' : 'Order: best match');
    ob.type = 'button';
    ob.title = 'Switch between best match (fit first, warmth breaks ties) and warmest first';
    ob.addEventListener('click', () => { st.order = st.order === 'warm' ? 'match' : 'warm'; st.shown = PAGE; drawResults(); });
    chips2.append(ob);
    const byBuyer = { icp: 0, client: 0 };
    res.rows.forEach((r) => { if (r.p.buyer) byBuyer[r.p.buyer] += 1; });
    const chips3 = el('div', 'cc-res-chips');
    chips3.setAttribute('aria-label', 'ICP prospects and clients');
    [['all', 'Everyone', res.rows.length], ['icp', 'ICP prospects', byBuyer.icp], ['client', 'Clients', byBuyer.client], ['none', 'Neither', res.rows.length - byBuyer.icp - byBuyer.client]]
      .filter(([k, , n]) => k === 'all' || n > 0 || st.buyer === k)
      .forEach(([k, label, n]) => chips3.append(chip(label, n, st.buyer === k, () => { st.buyer = st.buyer === k && k !== 'all' ? 'all' : k; st.shown = PAGE; drawResults(); })));
    resultsBox.append(chips, chips2);
    if (byBuyer.icp || byBuyer.client) resultsBox.append(chips3);

    const rows = res.rows.filter((r) => (st.fit === 'all' || r.fit === st.fit) && (st.who === 'all' || (st.who === 'mack' ? r.p.mack : r.p.shruti)) && (!st.zoho || r.p.zid) && (st.buyer === 'all' || (st.buyer === 'none' ? !r.p.buyer : r.p.buyer === st.buyer)) && facetOk(r.p) && (!st.warm || (r.p.warm && r.p.warm.band !== 'cold')) && (!st.proven || (r.p.track && r.p.track.proven)));
    if (st.order === 'warm') rows.sort((a, b) => (b.p.warm ? b.p.warm.score : 0) - (a.p.warm ? a.p.warm.score : 0) || b.sc - a.sc);
    const wrap = el('div', 'cc-res-tblwrap');
    const tbl = el('table', 'cc-tbl cc-res-tbl');
    const th = el('thead'); const hr = el('tr');
    ['Person', 'Title and company', 'How they fit', 'Why they are listed', 'How well we know them', 'In Zoho'].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    th.append(hr); tbl.append(th);
    const tb = el('tbody');
    rows.slice(0, st.shown).forEach((r) => {
      const p = r.p;
      const tr = el('tr');
      const who = el('td', 'cc-res-who'); who.append(nameNode(p));
      const sb = el('button', 'cc-res-slbtn', inShort(p) ? '✓ On shortlist' : '+ Shortlist');
      sb.type = 'button';
      sb.setAttribute('aria-pressed', String(inShort(p)));
      sb.addEventListener('click', () => { toggleShort(p, (req && req.core) || st.q || (likeP && likeP.c.skills[0] ? (E.SKILL.get(likeP.c.skills[0].key).role || E.SKILL.get(likeP.c.skills[0].key).label).toLowerCase() : null), r.fit); sb.textContent = inShort(p) ? '✓ On shortlist' : '+ Shortlist'; sb.setAttribute('aria-pressed', String(inShort(p))); });
      who.append(sb);
      const lk = el('button', 'cc-res-slbtn', 'People like them'); lk.type = 'button';
      lk.addEventListener('click', () => { st.like = slKey(p); st.q = ''; input.value = ''; st.shown = PAGE; st.fit = 'all'; drawResults(); resultsBox.scrollIntoView({ block: 'start' }); });
      who.append(lk);
      if (p.buyer) who.append(el('span', 'cc-res-buyer', p.buyer === 'icp' ? 'ICP prospect' : 'Client'));
      if (p.grp === 'Client') { /* the Client label above already says it */ } else if (p.grp && p.grp !== 'Founder Network' && p.grp !== 'Referral partner') who.append(el('small', null, p.grp + (p.conf ? ' · ' + p.conf : '')));
      else if (p.grp && p.grp !== E.CAND_GROUP) who.append(el('small', null, p.grp));
      const role = el('td', 'cc-res-role');
      const cand = p.grp === E.CAND_GROUP;
      role.append(el('span', null, p.position || (cand ? 'No resume in their folder' : 'No title on LinkedIn')));
      if (p.company) role.append(el('small', null, p.company));
      if (p.firmWhat) { const fw = el('small', 'cc-res-loc', p.firmWhat); fw.title = 'What their employer does, from web research on the company' + (p.firmUrl ? ' (' + p.firmUrl + ')' : ''); role.append(fw); }
      if (cand && p.yrs != null) role.append(el('small', null, intF(p.yrs) + ' year' + (p.yrs === 1 ? '' : 's') + ' of experience, by their resume'));
      if (p.country || p.state) {
        const lo = el('small', 'cc-res-loc', [p.state, p.country].filter(Boolean).join(', ') + (p.locSrc === 'hq' ? ' (company HQ)' : ''));
        lo.title = { resume: 'Where their resume places them', contact: 'Their address in Zoho', name: 'Named in their company or title', account: 'Their company’s address in Zoho', hq: 'Where their company is headquartered; they may work elsewhere' }[p.locSrc] || '';
        role.append(lo);
      }
      const tags = [...p.c.func.slice(0, 2).map((k) => FUNC_LABEL.get(k)), ...p.c.ind.slice(0, 2).map((k) => IND_LABEL.get(k))].filter(Boolean);
      if (tags.length) role.append(el('small', 'cc-res-tags', tags.join(' · ')));
      const fit = el('td'); fit.append(el('span', 'cc-res-fit cc-res-fit-' + r.fit, r.browse && r.fit === 'knows' ? (E.SEN_LABEL[p.c.sen] || 'Connection') : E.FIT[r.fit].label));
      const why = el('td', 'cc-res-why');
      E.whyOf(r).forEach((w) => why.append(el('span', null, w)));
      if (r.browse && p.c.skills.length) why.append(el('span', null, 'Skills: ' + p.c.skills.slice(0, 4).map((k) => E.SKILL.get(k.key).label).join(', ')));
      if (p.acct && (p.c.skills.some((k) => k.firm) || (r.sk && r.sk.firm))) {
        const fb = el('button', 'cc-res-firm', 'Their firm: ' + p.acct);
        fb.type = 'button';
        fb.title = 'Open the firm on the Platform Providers tab';
        fb.addEventListener('click', () => { if (typeof window.CC_PARTNER === 'function') window.CC_PARTNER(p.acct); });
        why.append(fb);
      }
      const t = p.track || {};
      if (t.won) why.append(el('span', 'cc-res-proven', `Referred ${t.won} client deal${t.won === 1 ? '' : 's'} we won${t.wonAmt ? ' (' + fmtUsd(t.wonAmt) + ')' : ''}`));
      if (t.platform) why.append(el('span', 'cc-res-proven', 'Their firm has a signed platform agreement with us'));
      if (t.jobs) why.append(el('span', 'cc-res-proven', 'Delivered with us: ' + t.jobs));
      if (t.rating) why.append(el('span', BAD_RATING.test(t.rating) ? 'cc-res-dnc' : 'cc-res-proven', 'Our rating: ' + t.rating));
      if (t.avail && !/unknown/i.test(t.avail)) why.append(el('span', 'cc-res-muted', 'Availability: ' + t.avail));
      if (t.rate) why.append(el('span', 'cc-res-muted', 'Rate: ' + t.rate));
      if (p.gwhy) why.append(el('span', 'cc-res-muted', 'Our grade: ' + p.gwhy));
      if (p.sum) why.append(el('span', 'cc-res-muted', 'Resume: ' + p.sum));
      if (p.flag) why.append(el('span', 'cc-res-dnc', 'Check first: ' + p.flag));
      if (p.agr) why.append(el('span', 'cc-res-muted', 'Agreement on record in the capability map'));
      tr.append(who, role, fit, why, warmCell(p), zohoCell(p));
      tb.append(tr);
    });
    tbl.append(tb);
    wrap.append(tbl);
    resultsBox.append(wrap);
    const foot = el('div', 'cc-res-foot');
    foot.append(el('span', 'cc-res-note', `Showing ${intF(Math.min(st.shown, rows.length))} of ${intF(rows.length)}.`));
    if (rows.length > st.shown) {
      const more = el('button', 'cc-chip', 'Show ' + intF(Math.min(PAGE, rows.length - st.shown)) + ' more');
      more.type = 'button';
      more.addEventListener('click', () => { st.shown += PAGE; drawResults(); });
      foot.append(more);
    }
    resultsBox.append(foot);
    drawUnconnected(wanted);
  };

  /* Suppliers the capability map knows for this capability who are not LinkedIn connections, named so a confirmed
     partner is never silently missing from a search. */
  const drawUnconnected = (wanted) => {
    const m = build();
    const caps = new Set(wanted.map((s) => s.cap).filter(Boolean));
    if (!caps.size) return;
    const list = m.unconnected.filter((u) => String(u.caps || '').split(';').some((c) => caps.has(c.trim())));
    if (!list.length) return;
    resultsBox.append(el('p', 'cc-res-note cc-res-unconn', 'In the capability map for this but not connected with Mack or Shruti on LinkedIn, so not listed above: ' + list.map((u) => u.n + (u.org && u.org !== u.n ? ' (' + u.org + ')' : '')).join(', ') + '.'));
  };


  /* ---------- demand and gaps (Hemang, Dec 4, 2026) ----------
     What we are being asked for, set against who we can put on it. Demand is read from our open client deals in Zoho
     (deal name, Deal Type and Next Step, through the same skill vocabulary) and from this browser's own recent searches
     that found few strong matches. Supply for a skill is the people who are our team, a partner, do the work or whose
     firm offers it, and how many of those we already have contact with. A skill is a gap when fewer than two such
     people are warm. Searches are kept in this browser only (localStorage), never in Zoho and never shared. */
  const LOG_KEY = 'cc-res-searches-v1';
  const STRONG_FITS = new Set(['team', 'partner', 'does', 'leads', 'firm']);
  const readLog = () => { try { const v = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (err) { return []; } };
  const logSearch = (q, strong, warm) => {
    try {
      const k = String(q).trim().toLowerCase();
      if (!k) return;
      const log = readLog().filter((x) => x.k !== k);
      log.unshift({ k, q, at: new Date().toISOString(), strong, warm });
      localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(0, 40)));
    } catch (err) { /* storage off */ }
  };
  /* Supply for a deal is hands-on: our team, a partner who delivers it, or someone whose title says they do it, and
     of those the ones we actually talk to (the We talk to them band), since a two-year-old LinkedIn exchange does
     not staff a project. */
  const HANDS = new Set(['team', 'partner', 'does']);
  const supplyOf = (m, query) => {
    const rows = E.search(m.people, query).rows.filter((r) => HANDS.has(r.fit));
    const warmRows = rows.filter((r) => r.p.warm && r.p.warm.band === 'warm');
    return { strong: rows.length, warm: warmRows.length, rows, warmRows };
  };
  const demandOf = (m) => {
    /* Open client deals only (Hemang, Dec 9, 2026: never a deal we closed or lost). Won deals at a later stage
       (Work completed, Amount settled) are left out too, whatever case Zoho spells them in. */
    const open = rowsOf('deals_tagged').filter((d) => d.kind === 'Client' && !/^(closed|work completed|amount settled|closed completed|settled up)/i.test(String(d.stage_full || d.stage || '')) && !/^closed/i.test(String(d.stage || '')));
    const by = new Map();
    open.forEach((d) => {
      const c = E.classify({ position: [d.deal, d.deal_type, d.next_step].filter(Boolean).join(' . ') });
      c.skills.filter((k) => k.strong).forEach((k) => { const r = by.get(k.key) || { key: k.key, deals: [] }; r.deals.push(d); by.set(k.key, r); });
    });
    return [...by.values()].map((r) => { const s = E.SKILL.get(r.key); return { ...r, s, ...supplyOf(m, s.role || s.label) }; })
      .sort((a, b) => (a.warm >= 2) - (b.warm >= 2) || b.deals.length - a.deals.length);
  };
  /* The people behind a count in the demand table: name (brief, LinkedIn or candidate folder), title and company, how
     they fit, how well we know them and who should ask; 25 at a time, the rest in the full search. */
  const DEMAND_PAGE = 25;
  const demandPeople = (r, list, what, key, onClose) => {
    const row = el('tr', 'cc-days-row');
    row.dataset.k = key;
    const td = el('td'); td.colSpan = 5;
    const box = el('div', 'cc-res-dpeople');
    const head = el('div', 'cc-res-dhead');
    head.append(el('strong', null, intF(list.length) + ' ' + what));
    const all = el('button', 'cc-chip', 'Open in the search'); all.type = 'button';
    all.addEventListener('click', () => { runSearch(r.s.role || r.s.label); resultsBox.scrollIntoView({ block: 'start' }); });
    const close = el('button', 'cc-chip', 'Close'); close.type = 'button';
    close.addEventListener('click', () => { row.remove(); onClose(); });
    head.append(all, close);
    box.append(head);
    const t = el('table', 'cc-tbl cc-res-tbl');
    t.dataset.nosort = '1';
    const hr = el('tr');
    ['Person', 'Title and company', 'How they fit', 'How well we know them'].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    let shown = 0;
    const more = el('button', 'cc-chip'); more.type = 'button';
    const fill = () => {
      list.slice(shown, shown + DEMAND_PAGE).forEach((x) => {
        const p = x.p;
        const tr = el('tr');
        const who = el('td', 'cc-res-who'); who.append(nameNode(p));
        const role = el('td', 'cc-res-role');
        role.append(el('span', null, p.position || '—'));
        if (p.company) role.append(el('small', null, p.company));
        if (p.grp === E.CAND_GROUP && p.yrs != null) role.append(el('small', null, intF(p.yrs) + ' years, by their resume'));
        const fit = el('td'); fit.append(el('span', 'cc-res-fit cc-res-fit-' + x.fit, E.FIT[x.fit].label));
        tr.append(who, role, fit, warmCell(p));
        tb.append(tr);
      });
      shown = Math.min(list.length, shown + DEMAND_PAGE);
      more.hidden = shown >= list.length;
      more.textContent = 'Show ' + intF(Math.min(DEMAND_PAGE, list.length - shown)) + ' more';
    };
    more.addEventListener('click', fill);
    t.append(tb);
    fill();
    const w = el('div', 'cc-res-tblwrap'); w.append(t);
    box.append(w, more);
    td.append(box);
    row.append(td);
    return row;
  };
  const drawDemand = (m) => {
    const box = el('div', 'cc-res-demand');
    box.append(el('h3', null, 'What we are asked for, and who we can put on it'));
    const dem = demandOf(m);
    if (dem.length) {
      const tbl = el('table', 'cc-tbl cc-res-tbl');
      const hr = el('tr');
      ['Skill', 'Open client deals that name it', 'Hands-on people (our team, partners, title says they do it)', 'Of them, we talk to', ''].forEach((h) => { const c = el('th', null, h); c.scope = 'col'; hr.append(c); });
      const th = el('thead'); th.append(hr); tbl.append(th);
      const tb = el('tbody');
      dem.forEach((r) => {
        const tr = el('tr');
        const gap = r.warm < 2;
        const b = el('button', 'cc-res-skill', r.s.label); b.type = 'button'; b.addEventListener('click', () => runSearch(r.s.role || r.s.label));
        const tdS = el('td'); tdS.append(b);
        const tdD = el('td', 'cc-res-why'); r.deals.slice(0, 3).forEach((d) => tdD.append(el('span', null, d.deal + (d.stage ? ' (' + d.stage + ')' : '')))); if (r.deals.length > 3) tdD.append(el('span', 'cc-res-muted', '+' + (r.deals.length - 3) + ' more'));
        /* Each count opens the very people it counts in a row under it (Hemang, Dec 9, 2026). */
        const cnt = (n, list, what) => {
          const td = el('td');
          if (!n) { td.append(el('span', 'cc-res-muted', '0')); return td; }
          const ob = el('button', 'cc-res-cnt', intF(n));
          ob.type = 'button';
          ob.title = 'Show the ' + what;
          ob.setAttribute('aria-expanded', 'false');
          ob.addEventListener('click', () => {
            const key = r.key + '|' + what;
            const next = tr.nextElementSibling;
            const openNow = next && next.classList.contains('cc-days-row') ? next : null;
            if (openNow) { const same = openNow.dataset.k === key; openNow.remove(); tr.querySelectorAll('.cc-res-cnt').forEach((x) => x.setAttribute('aria-expanded', 'false')); if (same) return; }
            tr.after(demandPeople(r, list, what, key, () => { ob.setAttribute('aria-expanded', 'false'); }));
            ob.setAttribute('aria-expanded', 'true');
          });
          td.append(ob);
          return td;
        };
        tr.append(tdS, tdD, cnt(r.strong, r.rows, 'hands-on people for ' + r.s.label.toLowerCase()), cnt(r.warm, r.warmRows, 'people we talk to for ' + r.s.label.toLowerCase()), el('td', gap ? 'cc-res-gap' : 'cc-res-proven', gap ? 'Gap: fewer than two we talk to' : 'Covered'));
        tb.append(tr);
      });
      tbl.append(tb);
      const w = el('div', 'cc-res-tblwrap'); w.append(tbl); box.append(w);
    } else box.append(el('p', 'cc-res-note', 'No open client deal in Zoho names a skill from the vocabulary in its name, Deal Type or Next Step.'));
    const weak = readLog().filter((x) => x.strong < 3 || x.warm < 1).slice(0, 10);
    if (weak.length) {
      const p = el('div', 'cc-res-weak');
      p.append(el('p', 'cc-res-note', 'Your recent searches that found few strong matches (fewer than three who can do it, or nobody we have contact with). Kept in this browser only:'));
      const row = el('div', 'cc-res-capchips');
      weak.forEach((x) => { const b = el('button', 'cc-res-skill', x.q + ' · ' + x.strong + ' strong, ' + x.warm + ' known'); b.type = 'button'; b.addEventListener('click', () => runSearch(x.q)); row.append(b); });
      p.append(row);
      box.append(p);
    }
    box.append(el('p', 'cc-res-note', 'Read from each open client deal’s name, Deal Type and Next Step in Zoho, so a deal named for what it builds (an AI sales tool) can read as needing that field. A gap means recruiting or researching for that skill: ask a recruiter in the network, or record what a partner firm delivers on its Zoho Account so they are found here.'));
    return box;
  };

  /* ---------- shortlist and drafts (Hemang, Dec 4, 2026) ----------
     Pick people from any search into a shortlist; each gets a LinkedIn message draft written for whoever should ask
     (warmthOf's asker), opening on what we already share with them and never naming a client. The shortlist lives in
     this browser only (localStorage), nothing is sent from the page, and the draft is editable before it is copied. */
  const SL_KEY = 'cc-res-shortlist-v1';
  const slRead = () => { try { const v = JSON.parse(localStorage.getItem(SL_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (err) { return []; } };
  const slWrite = (v) => { try { localStorage.setItem(SL_KEY, JSON.stringify(v.slice(0, 30))); } catch (err) { /* storage off */ } };
  const slKey = (p) => p.zid ? 'z:' + p.zid : p.slug ? 's:' + p.slug : 'n:' + p.name;
  const inShort = (p) => slRead().some((x) => x.k === slKey(p));
  const firstName = (n) => { const w = String(n || '').replace(/^(dr|mr|mrs|ms)\.?\s+/i, '').split(/[\s,]+/)[0] || ''; return w ? w.charAt(0).toUpperCase() + w.slice(1) : ''; };
  const draftFor = (x) => {
    const w = x.warm || {};
    const lastFact = (w.facts || [])[0];
    const open = x.track && x.track.won ? 'Thank you again for the client you sent our way.'
      : w.band === 'warm' && lastFact ? 'It was good to connect with you recently.'
        : w.band === 'known' ? 'Hope you have been well since we last spoke.' : 'Hope all is well with you.';
    const ACR = /^(cfo|cto|cio|ciso|vciso|coo|cmo|cro|chro|ceo|it|qa|ai|ml|sap|erp|crm|bi|ux|ui|hr|pmo|msp|soc|seo|aws|gcp|iot|rpa|sql|api|hipaa|vp)$/i;
    const pretty = (x.need || '').replace(/\s+/g, ' ').trim().split(' ').map((w) => (ACR.test(w) ? w.toUpperCase() : w)).join(' ');
    const roleEnd = /(engineer|developer|consultant|manager|architect|analyst|designer|recruiter|accountant|bookkeeper|coach|cfo|cto|cio|ciso|vciso|coo|cmo|administrator|specialist|lead|expert|writer|tester|advisor|partner|director|officer|technician|scientist|trainer|attorney|lawyer|auditor)$/i;
    const need = !pretty ? 'help with a project' : roleEnd.test(pretty) ? (/^[aeiou]/i.test(pretty) && !/^(u[a-z])/i.test(pretty) ? 'an ' : 'a ') + pretty : 'help with ' + pretty;
    const why = x.fit === 'firm' && x.company ? ` and thought of ${x.company}` : x.fit === 'does' && x.position ? ` and thought of you, given your work as ${x.position}` : x.fit === 'partner' ? ' and thought of you first' : ' and thought of you';
    const body = `Hi ${firstName(x.name)},\n\n${open} We are looking for ${need} for one of our clients${why}.\n\nWould you be open to a short call this week to see if it is a fit?\n\n${x.asker ? 'Best,\n' + x.asker : 'Best regards'}`;
    return body;
  };
  const toggleShort = (p, need, fit) => {
    const v = slRead();
    const k = slKey(p);
    const i = v.findIndex((x) => x.k === k);
    if (i >= 0) v.splice(i, 1);
    else v.unshift({ k, name: p.name, zid: p.zid, slug: p.slug, position: p.position, company: p.company, need, fit, asker: p.warm && p.warm.asker, warm: p.warm ? { band: p.warm.band, facts: p.warm.facts.slice(0, 2) } : null, track: p.track ? { won: p.track.won } : null, at: new Date().toISOString() });
    slWrite(v);
    drawShort();
  };
  let shortBox = null;
  const drawShort = () => {
    if (!shortBox) return;
    shortBox.replaceChildren();
    const v = slRead();
    shortBox.hidden = !v.length;
    if (!v.length) return;
    const det = el('details', 'cc-res-short');
    det.open = Boolean(shortBox.dataset.open);
    det.addEventListener('toggle', () => { if (det.open) shortBox.dataset.open = '1'; else delete shortBox.dataset.open; });
    det.append(el('summary', null, `Shortlist: ${v.length} ${v.length === 1 ? 'person' : 'people'}, with a message draft for each`));
    const list = el('div', 'cc-res-shortlist');
    v.forEach((x) => {
      const item = el('div', 'cc-res-shortitem');
      const top = el('div', 'cc-res-shorttop');
      const nm = el('button', 'cc-res-name', x.name); nm.type = 'button';
      if (x.zid) nm.dataset.cid = x.zid; else if (x.slug) nm.dataset.liUrl = 'https://www.linkedin.com/in/' + x.slug;
      nm.addEventListener('click', () => { if (x.zid && typeof window.CC_BRIEF === 'function') window.CC_BRIEF(x.zid); else if (x.slug) window.open('https://www.linkedin.com/in/' + x.slug, '_blank', 'noopener'); });
      top.append(nm, el('small', null, [x.position, x.company].filter(Boolean).join(' · ')), el('small', null, 'For: ' + (x.need || '—') + (x.asker ? ' · Ask: ' + x.asker : '')));
      const ta = el('textarea', 'cc-res-draft');
      ta.value = draftFor(x);
      ta.rows = 9;
      ta.setAttribute('aria-label', 'Message draft for ' + x.name);
      const acts = el('div', 'cc-res-shortacts');
      const cp = el('button', 'cc-chip', 'Copy message'); cp.type = 'button';
      cp.addEventListener('click', () => { const done = () => { cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy message'; }, 2000); }; if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand('copy'); done(); }); else { ta.select(); document.execCommand('copy'); done(); } });
      acts.append(cp);
      if (x.slug) { const a = el('a', 'cc-chip', 'Open LinkedIn'); a.href = 'https://www.linkedin.com/in/' + x.slug; a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
      const rm = el('button', 'cc-chip', 'Remove'); rm.type = 'button';
      rm.addEventListener('click', () => { slWrite(slRead().filter((y) => y.k !== x.k)); drawShort(); if (st.q || facetOn()) drawResults(); });
      acts.append(rm);
      item.append(top, ta, acts);
      list.append(item);
    });
    const clr = el('button', 'cc-chip', 'Clear shortlist'); clr.type = 'button';
    clr.addEventListener('click', () => { slWrite([]); drawShort(); if (st.q || facetOn()) drawResults(); });
    det.append(list, el('p', 'cc-res-note', 'Kept in this browser only. Nothing is sent from here: copy a message, edit it if needed, and send it from LinkedIn.'), clr);
    shortBox.append(det);
  };
  /* ---------- the overview: what the network can cover ---------- */
  const drawOverview = () => {
    const m = build();
    overview.replaceChildren();
    if (!m.ready) { overview.append(el('p', 'cc-res-note', m.status === 'loading' ? 'Loading the people list…' : 'The people list is not in this build yet. It arrives sealed with the site build.')); return; }
    const caps = new Map();
    m.people.forEach((p) => {
      const seen = new Set();
      const entries = p.c.skills.map((k) => ({ cap: E.SKILL.get(k.key).cap || 'Other domains', title: k.title }));
      (p.c.caps || []).forEach((cap) => { if (!entries.some((x) => x.cap === cap) && E.SKILLS.some((s) => s.cap === cap)) entries.push({ cap, title: false }); });
      entries.forEach((k) => {
        const cap = k.cap;
        if (seen.has(cap)) return;
        seen.add(cap);
        const r = caps.get(cap) || { cap, n: 0, hands: 0, firms: 0, ours: 0, skills: new Map() };
        r.n += 1;
        if (p.grp === 'Internal team' || ['Delivery partner', 'Platform provider / vendor', 'Advisor'].includes(p.grp)) r.ours += 1;
        else if (k.title && !['owner', 'exec', 'director'].includes(p.c.sen) && p.c.sen !== 'junior') r.hands += 1;
        else if (p.c.sen === 'owner' || p.c.sen === 'exec') r.firms += 1;
        caps.set(cap, r);
      });
      p.c.skills.forEach((k) => { const s = E.SKILL.get(k.key); const r = caps.get(s.cap || 'Other domains'); r.skills.set(k.key, (r.skills.get(k.key) || 0) + 1); });
    });
    const list = [...caps.values()].sort((a, b) => b.n - a.n);
    const intro = el('p', 'cc-res-note');
    intro.textContent = `${intF(m.people.length)} people, ${intF(E.SKILLS.length)} skills in ${intF(new Set(E.SKILLS.map((x) => x.cap || 'Other domains')).size)} areas: Mack’s and Shruti’s LinkedIn connections, our own team${m.cands ? ' and ' + intF(m.cands) + ' TLS candidates from the candidate submissions folder' : ''}, ${intF(m.buyers.icp)} of them ICP prospects and ${intF(m.buyers.client)} clients, labelled as such. ${intF(m.people.length - m.noSkill)} have a title or a note that names a skill; the other ${intF(m.noSkill)}, mostly founders and CEOs whose title says nothing about what their firm does, are found only by name or company. Pick an area or type above.`;
    overview.append(intro);
    /* Browse without typing: every function and industry with its count, and the people nothing places yet. */
    const browseBlock = (title, list, counts, key) => {
      const b = el('div', 'cc-res-browse');
      b.append(el('h4', null, title));
      const row = el('div', 'cc-res-capchips');
      list.filter(([k]) => counts[k]).sort((a, b2) => counts[b2[0]] - counts[a[0]]).forEach(([k, label]) => {
        const btn = el('button', 'cc-res-skill', label + ' ' + intF(counts[k]));
        btn.type = 'button';
        btn.addEventListener('click', () => browse({ [key]: k }));
        row.append(btn);
      });
      b.append(row);
      return b;
    };
    try { overview.append(drawDemand(m)); } catch (err) { /* demand is a bonus; never stop the overview */ }
    const bw = el('div', 'cc-res-browsegrid');
    bw.append(browseBlock('By function', E.FUNCTIONS, m.facet.func, 'func'), browseBlock('By industry', E.INDUSTRIES, m.facet.ind, 'ind'));
    overview.append(bw);
    if (m.uncat) {
      const u = el('p', 'cc-res-note cc-res-uncat');
      const ub = el('button', 'cc-res-skill', `Not categorized yet: ${intF(m.uncat)}`);
      ub.type = 'button';
      ub.addEventListener('click', () => browse({ func: 'none', ind: 'none' }));
      u.append(ub, ` people whose title, company, our notes and their firm’s Zoho record name no skill, function or industry. ${intF((m.facet.func.none || 0) - m.uncat)} more have an industry but no function. Open the list to see them; recording what their firm does on its Zoho Account places them.`);
      overview.append(u);
    }
    const grid = el('div', 'cc-res-grid');
    list.forEach((r) => {
      const card = el('div', 'cc-res-cap');
      const h = el('h4', null, r.cap);
      const stats = el('p', 'cc-res-capstats', `${intF(r.n)} people · ${intF(r.hands)} hands-on · ${intF(r.firms)} owners and executives${r.ours ? ' · ' + intF(r.ours) + ' ours or partners' : ''}`);
      const chips = el('div', 'cc-res-capchips');
      [...r.skills.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
        const s = E.SKILL.get(k);
        const b = el('button', 'cc-res-skill', s.label + ' ' + intF(n));
        b.type = 'button';
        b.addEventListener('click', () => runSearch(s.role || s.label));
        chips.append(b);
      });
      if (r.hands < 3) card.classList.add('cc-res-thin');
      card.append(h, stats, chips);
      if (r.hands < 3) card.append(el('p', 'cc-res-thinnote', 'Thin: fewer than three hands-on people.'));
      grid.append(card);
    });
    overview.append(grid);
    const ex = ['mack', 'shruti'].map((w) => m.exports[w] ? `${w === 'mack' ? 'Mack' : 'Shruti'}’s export of ${dayF(m.exports[w].as_of) || 'an unknown date'} (${intF(m.exports[w].n)} connections)` : null).filter(Boolean).join(' and ');
    overview.append(el('p', 'cc-res-note', `From ${ex || 'the LinkedIn exports'} and the Akhani LLC Capability Map. Someone connected since then is not here until the next export.`));
  };

  /* ---------- mount ---------- */
  /* ---------- Claude's search (Hemang, Dec 15, 2026) ----------
     The keyword search above stays, and answers at once. Beside it, for a login that holds all the data, Claude reads
     the request (backend kind find_q), the page scores everything it holds with that reading (smart-search.js), and
     Claude ranks the shortlist (kind find) and points at the lines behind each pick. One search counts as one ask
     toward the person's day; reading the request is not counted on its own. */
  let smartBox = null;
  let smartPending = null;
  const SM = window.CC_SMART;
  const smartCache = new Map();
  let smartSeq = 0;
  let smartDocs = { built: null, docs: null };
  const smartBase = () => String(window.CC_ASK_URL || 'https://dash-ask.tls-dashboard.workers.dev').replace(/\/+$/, '');
  const smartOn = () => Boolean(SM) && Boolean(window.CC_USER && window.CC_USER.name && window.CC_USER.auth) && !(window.CC_SCOPE && window.CC_SCOPE.full === false);
  const smartAsk = async (body) => {
    const u = window.CC_USER;
    const res = await fetch(smartBase() + '/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cc-user': u.name, 'x-cc-auth': u.auth }, body: JSON.stringify(body), cache: 'no-store' }).catch(() => null);
    if (!res) throw new Error('Claude could not be reached. The keyword matches below still stand.');
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error((j && j.error) || `Claude's search returned an error (HTTP ${res.status}).`);
    return j;
  };
  const OWN_CO = /^(tech ?transpire|true lean|akhani)/i;
  const stripHtml = (t) => String(t || '').replace(/<br\s*\/?>/gi, '. ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
  const smartDocsOf = (m) => {
    if (smartDocs.built === built && smartDocs.docs) return smartDocs.docs;
    const notesByZ = new Map();
    rowsOf('contact_notes').forEach((n) => {
      if (!n.Parent_Id_id || !/^conversation note:/i.test(n.Note_Title || '')) return;
      const k = String(n.Parent_Id_id);
      if (!notesByZ.has(k)) notesByZ.set(k, []);
      notesByZ.get(k).push({ at: n.Created_Time || null, text: stripHtml(n.Note_Content).replace(/\bNext:.*$/s, '') });
    });
    notesByZ.forEach((v) => v.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)));
    const intelByA = new Map();
    rowsOf('acct_intel').forEach((r) => { if (!r.aid) return; const k = String(r.aid); if (!intelByA.has(k)) intelByA.set(k, []); intelByA.get(k).push(r); });
    const docs = SM.docsOf({ people: m.people, accounts: m.accounts || [], notesByZ, intelByA, skillLabel: (k) => (E.SKILL.get(k) ? E.SKILL.get(k).label : null), ownCo: OWN_CO });
    smartDocs = { built, docs };
    return docs;
  };
  const AI_ROLE = { does: 'Does this work', leads: 'Leads this work', supplies: 'Firm that supplies it', sources: 'Can source someone', knows: 'Knows the area' };
  const AI_FIT = { strong: 'Strong fit', good: 'Good fit', possible: 'Possible' };
  const AI_WHERE = { matches: 'In the place asked', nearby: 'Nearby or remote', elsewhere: 'Based elsewhere', unknown: 'Location not on record' };
  const smartHead = (status, busy) => {
    const h = el('div', 'cc-res-ai-head');
    const t = el('h3', null, 'Claude’s search');
    const s = el('span', 'cc-res-ai-status' + (busy ? ' cc-res-ai-busy' : ''), status);
    h.append(t, s);
    return h;
  };
  const readAs = (it) => {
    const bits = [];
    if (it.terms.length) bits.push('Looked for: ' + it.terms.slice(0, 12).join(', ') + (it.terms.length > 12 ? ` and ${it.terms.length - 12} more` : ''));
    if (it.places.length) bits.push('Place: ' + it.places.map((p) => p.name + (p.alts.length > 2 ? ' (' + p.alts.filter((a) => a !== SM.fold(p.name) && a !== SM.fold(p.country || '')).slice(0, 6).join(', ') + ')' : '')).join('; ') + (it.nearby ? ', nearby is fine' : ''));
    bits.push('Answers: ' + it.kinds.map((k) => ({ does: 'does it', leads: 'leads it', supplies: 'a firm that supplies it', sources: 'someone who can source it' })[k]).join(', '));
    return bits.join(' · ');
  };
  const drawSmart = (q, r) => {
    smartBox.replaceChildren();
    smartBox.hidden = false;
    if (r.state === 'busy') { smartBox.append(smartHead(r.step, true)); return; }
    if (r.state === 'error') {
      smartBox.append(smartHead('Not available', false), el('p', 'cc-res-note', r.error));
      return;
    }
    const v = r.view;
    smartBox.append(smartHead(v.results.length ? `${intF(v.results.length)} picked from ${intF(v.shortlist)} on the shortlist` : 'No one fits on our records', false));
    if (v.summary) smartBox.append(el('p', 'cc-res-ai-summary', v.summary));
    smartBox.append(el('p', 'cc-res-ai-read', readAs(r.intent) + (r.intent.by === 'page' ? ' · Claude could not read the request, so the page’s own reading was used' : '')));
    if (v.results.length) {
      const list = el('ol', 'cc-res-ai-list');
      v.results.forEach((x) => {
        const d = x.x.d;
        const li = el('li', 'cc-res-ai-item');
        const top = el('div', 'cc-res-ai-top');
        if (d.kind === 'firm') {
          const b = el('button', 'cc-res-name', d.name);
          b.type = 'button';
          b.title = 'Open their profile on Partners';
          b.addEventListener('click', () => { if (typeof window.CC_PARTNER === 'function') window.CC_PARTNER(d.name); });
          top.append(b);
        } else top.append(nameNode(d.p));
        top.append(el('span', 'cc-res-ai-pill cc-res-ai-role', AI_ROLE[x.role]), el('span', 'cc-res-ai-pill cc-res-ai-fit-' + x.fit, AI_FIT[x.fit]));
        if (r.intent.places.length) top.append(el('span', 'cc-res-ai-pill cc-res-ai-where-' + x.where, AI_WHERE[x.where]));
        li.append(top);
        const p = d.p || {};
        const sub = d.kind === 'firm' ? [d.acct && d.acct.type, [d.loc.state, d.loc.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
          : [[p.position, p.company].filter(Boolean).join(' at '), via(p) !== '—' ? via(p) : ''].filter(Boolean).join(' · ');
        if (sub) li.append(el('p', 'cc-res-ai-sub', sub));
        if (x.why) li.append(el('p', 'cc-res-ai-why', x.why));
        const ev = el('ul', 'cc-res-ai-ev');
        x.ev.forEach((l) => {
          const e = el('li');
          e.append(el('span', 'cc-res-ai-src', (SM.LINE_SRC[l.src] || l.src) + (l.at && dayF(String(l.at).slice(0, 10)) ? ', ' + dayF(String(l.at).slice(0, 10)) : '')), document.createTextNode(' ' + l.text));
          ev.append(e);
        });
        li.append(ev);
        if (d.kind !== 'firm') {
          const act = el('div', 'cc-res-ai-act');
          const sl = el('button', 'cc-chip', inShort(p) ? 'On the shortlist' : '+ Shortlist');
          sl.type = 'button';
          sl.addEventListener('click', () => { toggleShort(p, q, x.role === 'supplies' ? 'firm' : x.role === 'sources' ? 'sources' : x.role === 'leads' ? 'leads' : 'does'); sl.textContent = inShort(p) ? 'On the shortlist' : '+ Shortlist'; });
          act.append(sl);
          li.append(act);
        }
        list.append(li);
      });
      smartBox.append(list);
    }
    if (v.gaps) smartBox.append(el('p', 'cc-res-ai-gaps', 'Not on our records: ' + v.gaps));
    const u = r.usage;
    smartBox.append(el('p', 'cc-res-ai-foot', `Searched ${intF(v.docs)} people and firms, with what they told us and our notes; ${intF(v.reached)} matched the request and ${intF(v.shortlist)} went to Claude. Every reason above points at the lines shown under it.` + (u ? ` ${intF(u.day_used)} of ${intF(u.day_limit)} asks used today.` : '') + ' The keyword matches follow below.'));
  };
  const smartRun = async (q) => {
    if (!smartBox) return;
    const query = String(q || '').trim();
    if (!query || !smartOn()) { smartBox.hidden = true; smartBox.replaceChildren(); return; }
    const m = build();
    if (!m.ready) { smartPending = query; return; }
    const key = query.toLowerCase();
    if (smartCache.has(key)) { drawSmart(query, smartCache.get(key)); return; }
    const seq = ++smartSeq;
    const live = () => seq === smartSeq;
    drawSmart(query, { state: 'busy', step: 'Claude is reading the request…' });
    let intent;
    try {
      const countries = [...new Set(m.people.map((p) => p.country).filter(Boolean))];
      const j = await smartAsk({ kind: 'find_q', ask: query, context: SM.vocabOf(E, countries), screen: 'Find a resource' });
      intent = SM.normIntent(j.result, E, query);
    } catch (err) {
      const req = parseRequest(query, m);
      intent = SM.localIntent(query, E, req && req.place);
    }
    if (!live()) return;
    drawSmart(query, { state: 'busy', step: 'Searching everyone and every firm on record…' });
    await new Promise((r) => setTimeout(r, 0));
    const docs = smartDocsOf(m);
    const got = SM.retrieve(docs, intent, E);
    if (!got.list.length) {
      const r = { state: 'done', intent, view: { summary: 'Nothing on our records names this work' + (intent.places.length ? ' or anyone there' : '') + '.', gaps: '', results: [], shortlist: 0, reached: 0, docs: got.docs } };
      smartCache.set(key, r);
      if (live()) drawSmart(query, r);
      return;
    }
    const pack = SM.packOf(query, intent, got.list, got.C);
    drawSmart(query, { state: 'busy', step: `Claude is reading ${intF(got.list.length)} people and firms…` });
    try {
      const j = await smartAsk({ kind: 'find', ask: query, context: pack.text, screen: 'Find a resource' });
      const rk = SM.readRank(j.result, pack.map);
      const r = { state: 'done', intent, usage: j.usage || null, view: { ...rk, shortlist: got.list.length, reached: got.reached, docs: got.docs } };
      smartCache.set(key, r);
      if (live()) drawSmart(query, r);
    } catch (err) {
      if (live()) drawSmart(query, { state: 'error', error: err.message });
    }
  };

  const mount = () => {
    const sec = document.getElementById('res');
    if (!sec) return false;
    root = el('div', 'cc-res-root');
    const card = el('div', 'cc-card');
    const headc = el('div', 'cc-card-head');
    headc.append(el('h2', null, 'Find a resource'), el('p', null, 'Type a role, a skill or a tool, for example network engineer, Salesforce, Power BI or vCISO, and see who among Mack’s and Shruti’s connections and our team could do it, lead it, or bring a firm that does. ICP prospects and clients are included and labelled.'));
    const box = el('div', 'cc-res-box');
    input = el('input', 'cc-res-input');
    input.type = 'search';
    input.placeholder = 'A role or skill, or a country or state: network engineer, vCISO, Texas, India…';
    input.setAttribute('aria-label', 'Find a resource by role, skill, country or state');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'cc-res-sugs');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';
    sugBox = el('ul', 'cc-res-sugs');
    sugBox.id = 'cc-res-sugs';
    sugBox.setAttribute('role', 'listbox');
    sugBox.hidden = true;
    const go = el('button', 'cc-chip cc-res-go', 'Search');
    go.type = 'button';
    go.addEventListener('click', () => runSearch(input.value.trim()));
    const clear = el('button', 'cc-chip', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', () => { st.func = 'all'; st.sen = 'all'; st.ind = 'all'; st.country = 'all'; st.region = 'all'; runSearch(''); input.focus(); });
    input.addEventListener('input', () => { st.sel = -1; drawSug(); });
    input.addEventListener('focus', drawSug);
    input.addEventListener('blur', () => setTimeout(closeSug, 120));
    input.addEventListener('keydown', (e) => {
      const n = st.sugg.length + 1;
      if (e.key === 'ArrowDown' && !sugBox.hidden) { e.preventDefault(); st.sel = (st.sel + 1) % n; drawSug(); input.setAttribute('aria-activedescendant', 'cc-res-sug-' + st.sel); }
      else if (e.key === 'ArrowUp' && !sugBox.hidden) { e.preventDefault(); st.sel = (st.sel - 1 + n) % n; drawSug(); input.setAttribute('aria-activedescendant', 'cc-res-sug-' + st.sel); }
      else if (e.key === 'Enter') { e.preventDefault(); if (st.sel >= 0) pickSug(st.sel); else runSearch(input.value.trim()); }
      else if (e.key === 'Escape') { closeSug(); }
    });
    box.append(input, go, clear, sugBox);
    resultsBox = el('div', 'cc-res-results');
    overview = el('div', 'cc-res-overview');
    facetBox = el('div', 'cc-res-facets');
    facetBox.setAttribute('role', 'group');
    facetBox.setAttribute('aria-label', 'Narrow by function, seniority, industry and country');
    shortBox = el('div', 'cc-res-shortbox');
    smartBox = el('div', 'cc-res-ai');
    smartBox.hidden = true;
    smartBox.setAttribute('aria-live', 'polite');
    card.append(headc, box, shortBox, facetBox, smartBox, resultsBox, overview);
    drawShort();
    root.append(card);
    sec.append(root);
    return true;
  };

  /* Classifying ~8,000 people takes a few hundred milliseconds, so nothing is built until the tab is open; a data
     event while it is closed only marks the view stale. */
  let stale = true;
  const visible = () => { const sec = document.getElementById('res'); return Boolean(sec && !sec.hidden); };
  const draw = () => { if (!root) return; if (!visible()) { stale = true; return; } stale = false; drawOverview(); drawResults(); if (smartPending && smartOn() && build().ready) { const q = smartPending; smartPending = null; smartRun(q); } };
  const start = () => {
    if (!window.dash || !mount()) return;
    const sec = document.getElementById('res');
    new MutationObserver(() => { if (!sec.hidden && stale) draw(); }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
    const h = (location.hash.match(/^#res=(.+)$/) || [])[1];
    if (h) {
      try { st.q = decodeURIComponent(h); } catch (err) { st.q = h; }
      input.value = st.q;
      const tab = document.getElementById('tab-res');
      if (tab) tab.click();
      smartPending = st.q;
    }
    window.dash.onData(draw);
    draw();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
