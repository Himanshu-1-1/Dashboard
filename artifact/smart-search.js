/* Find a resource, read by Claude (Hemang, Dec 15, 2026: "an intelligence search over all our data rather than static
   keywords; network engineer in Mexico should show results from all over the data").

   Three steps, and only the middle one runs on the device:
   1. Claude reads the request (backend kind find_q) and returns what to look for: the skills this dashboard knows,
      the words a title, resume, firm description or message would carry if someone fits (synonyms, certifications,
      tools, the local language), the place with its cities and regions, and the kinds of answer wanted: someone who
      does it, leads it, a firm that supplies it, or someone who can source it.
   2. The page scores everything it holds with that: every person (LinkedIn connections, our team, TLS candidates),
      every firm on record in Zoho, and what each one said or what we noted, and keeps a shortlist.
   3. Claude ranks the shortlist (backend kind find) and returns ids only: a candidate id and the ids of the lines that
      support it. The page shows its own lines, never words the model wrote as a quote, so a reason can always be
      checked against the record it came from.

   Pure functions here, shared by the page (window.CC_SMART) and the Node tests (module.exports). No network. */
(function (root) {
  'use strict';

  const str = (v) => (v == null ? '' : String(v));
  const fold = (s) => str(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const squash = (s) => str(s).replace(/\s+/g, ' ').trim();
  const clip = (s, n) => { const t = squash(s); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  /* Nothing that reaches Claude carries a link, an email address or a phone number. */
  const scrub = (t) => str(t)
    .replace(/https?:\/\/\S+|www\.\S+/gi, '[link]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[address]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]');

  /* what our LinkedIn review calls them, in words (follow-rank.js holds the names) */
  const kindName = (k) => (root && root.CC_FOLLOW && root.CC_FOLLOW.kindName ? root.CC_FOLLOW.kindName(k) : str(k).replace(/_/g, ' ').toLowerCase());

  const KINDS = ['does', 'leads', 'supplies', 'sources'];
  const FITS = ['strong', 'good', 'possible'];
  const ROLES = ['does', 'leads', 'supplies', 'sources', 'knows'];
  const WHERE = ['matches', 'nearby', 'elsewhere', 'unknown'];
  const SENIORITY = ['junior', 'mid', 'senior', 'leader'];
  const LIMIT = { terms: 40, alts: 15, places: 3, skills: 4, shortlist: 60, lines: 5, line: 220, results: 20 };

  /* ---------- 1. the request, as Claude read it (or as the page reads it when Claude cannot be reached) ---------- */
  const cleanTerm = (t) => fold(t).replace(/[^a-z0-9+#./&' -]+/g, ' ').replace(/\s+/g, ' ').trim();
  const uniq = (xs) => [...new Set(xs.filter(Boolean))];

  /* `raw` is what Claude returned for find_q; `E` is the resource engine (its skill vocabulary). Everything outside the
     agreed shape is dropped, and a skill key the dashboard does not know is ignored. */
  const normIntent = (raw, E, q) => {
    const o = raw && typeof raw === 'object' ? raw : {};
    const skills = uniq((Array.isArray(o.skills) ? o.skills : []).map((k) => str(k).trim()).filter((k) => E && E.SKILL && E.SKILL.has(k))).slice(0, LIMIT.skills);
    const terms = uniq((Array.isArray(o.terms) ? o.terms : []).map(cleanTerm).filter((t) => t.length >= 2 && t.length <= 40)).slice(0, LIMIT.terms);
    const places = (Array.isArray(o.places) ? o.places : []).map((p) => {
      const name = squash(p && p.name);
      const country = squash(p && p.country);
      const alts = uniq([name, country].concat(Array.isArray(p && p.alts) ? p.alts : []).map(cleanTerm).filter((t) => t.length >= 2 && t.length <= 40)).slice(0, LIMIT.alts + 2);
      return name || country ? { name: name || country, country: country || null, alts } : null;
    }).filter(Boolean).slice(0, LIMIT.places);
    const kinds = uniq((Array.isArray(o.kinds) ? o.kinds : []).map((k) => str(k).trim())).filter((k) => KINDS.includes(k));
    const sen = SENIORITY.includes(str(o.seniority)) ? str(o.seniority) : null;
    return {
      need: clip(o.need || q || '', 160),
      skills,
      terms: terms.length ? terms : localTerms(q),
      places,
      nearby: o.nearby === true,
      kinds: kinds.length ? kinds : ['does', 'leads', 'supplies', 'sources'],
      seniority: sen,
      by: raw ? 'claude' : 'page',
    };
  };
  const FILLER = new Set(['i', 'we', 'need', 'needs', 'want', 'looking', 'for', 'find', 'me', 'show', 'get', 'who', 'can', 'could', 'someone', 'somebody', 'anyone', 'a', 'an', 'the', 'to', 'with', 'and', 'or', 'please', 'in', 'at', 'from', 'near', 'around', 'based', 'located', 'of', 'on', 'that', 'is', 'are', 'our', 'any', 'some', 'good', 'best']);
  const localTerms = (q) => {
    const words = fold(q).split(/[^a-z0-9+#.]+/).filter((w) => w.length >= 2 && !FILLER.has(w));
    const phrase = words.join(' ');
    return uniq([phrase.length <= 40 && words.length > 1 ? phrase : null, ...words]).slice(0, LIMIT.terms);
  };
  /* When find_q cannot be reached the page still searches, with the engine's own reading of the request and the
     place the keyword search found. */
  const localIntent = (q, E, place) => {
    const pq = E && typeof E.parseQuery === 'function' ? E.parseQuery(q) : { skills: [] };
    const raw = { need: q, skills: pq.skills || [], terms: localTerms(q), places: place ? [{ name: place, country: place, alts: [] }] : [] };
    const it = normIntent(raw, E, q);
    it.by = 'page';
    return it;
  };

  /* ---------- 2. what the page holds, as documents ---------- */
  const LINE_SRC = {
    title: 'Title', resume: 'Resume', where: 'Where', web: 'Web research on the company', firm: 'Zoho: their firm',
    map: 'Capability map', review: 'Our LinkedIn review', call: 'Call', email: 'Email', whatsapp: 'WhatsApp',
    telegram: 'Telegram', site: 'Their website', note: 'Conversation note', caps: 'Zoho: capabilities',
    coverage: 'Zoho: coverage', about: 'Zoho: description', cert: 'Zoho: certifications', sourcing: 'Zoho: sourcing model',
    told: 'What they told us', li: 'LinkedIn',
  };
  const SRC_OF_HEARD = { call: 'call', email: 'email', WhatsApp: 'whatsapp', Telegram: 'telegram', LinkedIn: 'li', 'their website': 'site' };
  const line = (src, text, at) => { const t = squash(text); return t ? { src, text: t, at: at || null } : null; };
  const sentences = (t) => squash(t).split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map((x) => x.trim()).filter((x) => x.length >= 12);

  /* People from the resources model, firms from Zoho Accounts. `notesByZ`: Zoho contact id → [{at, text}] of the
     bot's conversation notes; `intelByA`: account id → acct_intel rows they told us. */
  const docsOf = ({ people, accounts, notesByZ, intelByA, skillLabel, ownCo }) => {
    const docs = [];
    (people || []).forEach((p, i) => {
      if (!p || p.dnc) return;
      const lines = [];
      const isCand = p.grp === 'TLS candidate' || Boolean(p.folder && !p.zid && !p.slug);
      const head = [p.position, p.company ? 'at ' + p.company : ''].filter(Boolean).join(' ');
      lines.push(line(isCand ? 'resume' : 'title', head || p.name));
      if (isCand && p.sum) lines.push(line('resume', p.sum));
      if (isCand && p.resume) lines.push(line('resume', p.resume));
      const where = [p.city, p.state, p.country].filter(Boolean).join(', ');
      if (where) lines.push(line('where', where + (p.locSrc === 'hq' ? ' (where their company is based)' : p.locSrc === 'account' ? ' (their company’s address in Zoho)' : p.locSrc === 'resume' ? ' (from their resume)' : p.locSrc === 'name' ? ' (named in their title or company)' : '')));
      if (p.firmWhat) lines.push(line('web', p.firmWhat));
      if (p.firm || p.fcaps) lines.push(line('firm', [p.fcaps ? String(p.fcaps).replace(/;/g, ', ') : '', p.firm || ''].filter(Boolean).join('. ')));
      if (p.detail) lines.push(line('map', p.detail));
      if (p.gwhy || p.grefer || p.gtype) lines.push(line('review', [kindName(p.gtype), p.gwhy, p.grefer ? 'Could refer: ' + p.grefer : ''].filter(Boolean).join('. ')));
      if (p.li && skillLabel) {
        const e = (p.li.e || []).map(skillLabel).filter(Boolean);
        const m = (p.li.m || []).map(skillLabel).filter(Boolean);
        if (e.length) lines.push(line('li', 'Mack endorsed them for ' + e.join(', ')));
        if (m.length) lines.push(line('li', 'Described their own work as ' + m.join(', ')));
      }
      (p.heardEv || []).slice(0, 40).forEach((h) => lines.push(line(SRC_OF_HEARD[h.src] || 'told', h.t, h.at)));
      if (p.zid && notesByZ) (notesByZ.get(String(p.zid)) || []).slice(0, 12).forEach((n) => sentences(n.text).slice(0, 6).forEach((s) => lines.push(line('note', s, n.at))));
      const kind = p.grp === 'Internal team' ? 'team' : isCand ? 'cand' : 'person';
      docs.push({
        id: 'p' + i, kind, p, name: p.name || '', company: p.company || '',
        loc: { country: p.country || null, state: p.state || null, city: p.city || null, src: p.locSrc || null },
        skills: new Set(((p.c && p.c.skills) || []).map((k) => (k && k.key) || k)),
        lines: lines.filter(Boolean),
      });
    });
    (accounts || []).forEach((a) => {
      if (!a || !a.id || !a.name) return;
      if (ownCo && ownCo.test(a.name)) return;
      const lines = [];
      if (a.caps && a.caps.length) lines.push(line('caps', a.caps.join(', ')));
      if (a.skills) lines.push(line('caps', a.skills));
      if (a.coverage) lines.push(line('coverage', a.coverage));
      if (a.about) sentences(a.about).slice(0, 6).forEach((s) => lines.push(line('about', s)));
      if (a.cert) lines.push(line('cert', a.cert));
      if (a.sourcing) lines.push(line('sourcing', a.sourcing + (a.avail ? '; availability ' + a.avail : '')));
      if (intelByA) (intelByA.get(String(a.id)) || []).forEach((r) => sentences(r.text).slice(0, 4).forEach((s) => lines.push(line(r.kind === 'told' ? 'told' : 'about', s, r.at))));
      const where = [a.state, a.country].filter(Boolean).join(', ');
      if (!lines.length) return;
      if (where) lines.unshift(line('where', where + ' (their address in Zoho)'));
      lines.unshift(line('title', a.name + (a.type ? ' (' + a.type + ')' : '')));
      docs.push({ id: 'a' + a.id, kind: 'firm', acct: a, name: a.name, company: a.name, loc: { country: a.country || null, state: a.state || null, city: null, src: 'account' }, skills: new Set(), lines: lines.filter(Boolean) });
    });
    docs.forEach((d) => { d.text = fold([d.name, d.company].concat(d.lines.map((l) => l.text)).join(' \n ')); });
    return docs;
  };

  /* ---------- scoring ---------- */
  const reOf = (t) => new RegExp('(?<![a-z0-9])' + esc(t) + '(?![a-z0-9])');
  const compile = (intent, E) => {
    const strong = uniq(intent.terms.concat(intent.skills.map((k) => (E && E.SKILL && E.SKILL.get(k) ? fold(E.SKILL.get(k).role || '') : '')))).filter(Boolean);
    const weak = uniq([].concat(...intent.skills.map((k) => (E && E.SKILL && E.SKILL.get(k) ? E.SKILL.get(k).terms || [] : []))).map(fold)).filter((t) => t && !strong.includes(t));
    const places = uniq([].concat(...intent.places.map((p) => p.alts.concat([fold(p.name), fold(p.country || '')])))).filter((t) => t.length >= 2);
    const countries = uniq(intent.places.map((p) => fold(p.country || p.name)).filter(Boolean));
    return { strong: strong.map((t) => ({ t, re: reOf(t) })), weak: weak.map((t) => ({ t, re: reOf(t) })), place: places.length ? new RegExp('(?<![a-z0-9])(' + places.map(esc).join('|') + ')(?![a-z0-9])') : null, countries, wantsSupply: intent.kinds.includes('supplies') || intent.kinds.includes('sources'), skills: new Set(intent.skills) };
  };
  const SUPPLY_RE = /(?<![a-z])(staffing|recruit\w*|talent|nearshore|offshore|outsourc\w*|managed services?|msp|placement|headhunt\w*|consultancy|agency|bpo)(?![a-z])/;

  /* Where a document stands against the place asked for: `in` (its location or a line puts it there), `mentions`
     (a line names the place, as a team or a client there), `elsewhere` (its location is somewhere else), `unknown`. */
  const placeOf = (d, C) => {
    if (!C.place) return 'none';
    const locText = fold([d.loc.city, d.loc.state, d.loc.country].filter(Boolean).join(' '));
    if (locText && C.place.test(locText)) return 'in';
    if (C.place.test(d.text)) return 'mentions';
    if (d.loc.country) return 'elsewhere';
    return 'unknown';
  };
  const scoreDoc = (d, C) => {
    const head = fold(d.lines[0] ? d.lines[0].text : '');
    let sc = 0;
    const hits = [];
    let skill = 0;
    d.skills.forEach((k) => { if (C.skills.has(k)) skill += 1; });
    sc += 8 * skill;
    C.strong.forEach((x) => { if (x.re.test(head)) { sc += 6; hits.push(x.t); } else if (x.re.test(d.text)) { sc += 3; hits.push(x.t); } });
    let w = 0;
    C.weak.forEach((x) => { if (w >= 8) return; if (x.re.test(head)) { w += 2; hits.push(x.t); } else if (x.re.test(d.text)) { w += 1; hits.push(x.t); } });
    sc += w;
    const relevant = skill > 0 || hits.length > 0;
    const where = placeOf(d, C);
    const supplier = d.kind === 'firm' || SUPPLY_RE.test(d.text);
    if (where === 'in') sc += 10; else if (where === 'mentions') sc += 6; else if (where === 'elsewhere') sc -= 6;
    if (C.wantsSupply && supplier && (where === 'in' || where === 'mentions')) sc += 4;
    if (d.kind === 'team') sc += 3;
    if (d.p && d.p.warm) sc += Math.min(5, Math.round((d.p.warm.score || 0) * 0.05));
    return { sc, hits: uniq(hits), relevant, where, supplier };
  };

  /* The shortlist: the best scores among those the request reaches, plus, when a place was asked for, up to ten that
     are there and could supply or source the work even when nothing in their lines names it. */
  const retrieve = (docs, intent, E, opts) => {
    const C = compile(intent, E);
    const limit = (opts && opts.limit) || LIMIT.shortlist;
    const scored = docs.map((d) => ({ d, ...scoreDoc(d, C) }));
    const main = scored.filter((x) => x.relevant).sort((a, b) => b.sc - a.sc || a.d.name.localeCompare(b.d.name));
    const picked = main.slice(0, limit);
    const have = new Set(picked.map((x) => x.d.id));
    if (C.place) {
      const there = scored.filter((x) => !have.has(x.d.id) && (x.where === 'in' || x.where === 'mentions') && (x.supplier || x.relevant))
        .sort((a, b) => Number(b.supplier) - Number(a.supplier) || b.sc - a.sc).slice(0, 10);
      there.forEach((x) => picked.push(x));
    }
    return { C, list: picked, reached: main.length, docs: docs.length };
  };

  /* The lines that best show why a document is on the shortlist: its title first, then the lines that name what was
     asked for or the place, at most five. */
  const linesFor = (x, C, max) => {
    const n = max || LIMIT.lines;
    const scoreLine = (l) => {
      const t = fold(l.text);
      let s = 0;
      C.strong.forEach((y) => { if (y.re.test(t)) s += 3; });
      C.weak.forEach((y) => { if (y.re.test(t)) s += 1; });
      if (C.place && C.place.test(t)) s += 3;
      if (l.src === 'where' && C.place) s += 2;
      return s;
    };
    const [first, ...rest] = x.d.lines;
    const ranked = rest.map((l, i) => ({ l, s: scoreLine(l), i })).filter((y) => y.s > 0 || y.l.src === 'where' || y.l.src === 'web' || y.l.src === 'firm' || y.l.src === 'caps')
      .sort((a, b) => b.s - a.s || a.i - b.i).slice(0, n - 1).map((y) => y.l);
    return [first].concat(ranked).filter(Boolean);
  };

  /* ---------- 3. what goes to Claude, and what comes back ---------- */
  const dayF = (s) => { const t = Date.parse(s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T12:00:00Z' : s); return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }); };
  const KIND_WORDS = { person: 'person', team: 'our own team', cand: 'TLS candidate (resume on file)', firm: 'firm in Zoho' };
  const aboutOf = (d) => {
    const p = d.p || {};
    const bits = [KIND_WORDS[d.kind] || d.kind];
    if (p.mack || p.shruti) bits.push([p.mack ? 'Mack' : '', p.shruti ? 'Shruti' : ''].filter(Boolean).join(' and ') + ' connected on LinkedIn');
    if (p.zid) bits.push('in Zoho' + (p.owner ? ', CRM owner ' + p.owner : ''));
    if (p.buyer === 'client') bits.push('a client of ours');
    else if (p.buyer === 'icp') bits.push('an ICP prospect');
    if (p.partner) bits.push('a partner or vendor of ours');
    if (p.warm && p.warm.band) bits.push(p.warm.band === 'warm' ? 'we talk to them' : p.warm.band === 'known' ? 'some contact on record' : 'connected only');
    if (d.kind === 'firm' && d.acct && d.acct.type) bits.push(d.acct.type);
    return bits.join('; ');
  };
  const packOf = (q, intent, list, C) => {
    const map = {};
    let e = 0;
    const out = [];
    out.push('Request: ' + scrub(q));
    out.push('Read as: ' + scrub(intent.need) + (intent.places.length ? '; place: ' + intent.places.map((p) => p.name + (p.country && p.country !== p.name ? ' (' + p.country + ')' : '')).join(', ') + (intent.nearby ? ', nearby is fine' : '') : '') + '; answers wanted: ' + intent.kinds.join(', ') + (intent.seniority ? '; seniority: ' + intent.seniority : ''));
    out.push('');
    out.push('Candidates. A P id is a person or a firm; each E line under it is a line from our records about them.');
    list.forEach((x, i) => {
      const pid = 'P' + (i + 1);
      const ev = {};
      out.push('');
      out.push(pid + ' | ' + scrub(x.d.name) + ' | ' + aboutOf(x.d));
      linesFor(x, C).forEach((l) => {
        e += 1;
        const eid = 'E' + e;
        ev[eid] = l;
        out.push('  ' + eid + ' [' + (LINE_SRC[l.src] || l.src) + (l.at && dayF(l.at) ? ', ' + dayF(l.at) : '') + '] ' + clip(scrub(l.text), LIMIT.line));
      });
      map[pid] = { x, ev };
    });
    return { text: out.join('\n'), map };
  };

  /* Claude's ranking, kept only where it points at a candidate and at lines that belong to that candidate. */
  const readRank = (raw, map) => {
    const o = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set();
    const results = [];
    (Array.isArray(o.results) ? o.results : []).forEach((r) => {
      if (!r || results.length >= LIMIT.results) return;
      const id = str(r.id).trim().toUpperCase();
      const m = map[id];
      if (!m || seen.has(id)) return;
      const ev = uniq((Array.isArray(r.evidence) ? r.evidence : []).map((v) => str(v).trim().toUpperCase())).filter((v) => m.ev[v]).map((v) => m.ev[v]);
      if (!ev.length) return;
      seen.add(id);
      results.push({
        id, x: m.x,
        fit: FITS.includes(str(r.fit)) ? str(r.fit) : 'possible',
        role: ROLES.includes(str(r.role)) ? str(r.role) : 'knows',
        where: WHERE.includes(str(r.where)) ? str(r.where) : 'unknown',
        why: clip(str(r.why).replace(/\s*[—–]\s*/g, ', '), 300),
        ev,
      });
    });
    return { summary: clip(str(o.summary).replace(/\s*[—–]\s*/g, ', '), 600), gaps: clip(str(o.gaps).replace(/\s*[—–]\s*/g, ', '), 400), results };
  };

  /* What find_q is shown: the skills the dashboard knows and the countries in the data, so its skill keys line up. */
  const vocabOf = (E, countries) => {
    const rows = (E && Array.isArray(E.SKILLS) ? E.SKILLS : []).map((s) => s.key + ' | ' + s.label + (s.role ? ' | ' + s.role : '') + ' | ' + (s.cap || ''));
    return 'Skill keys (key | label | typical role | area):\n' + rows.join('\n') + '\n\nCountries in our data: ' + uniq(countries || []).sort().join(', ');
  };

  const api = { normIntent, localIntent, localTerms, docsOf, retrieve, linesFor, packOf, readRank, vocabOf, scrub, fold, LIMIT, LINE_SRC };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CC_SMART = api;
})(typeof window !== 'undefined' ? window : this);
