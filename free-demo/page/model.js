/* How a firm sells, as data: the steps of a sale, where its customers come from, the words it uses and its look.
   Everything the dashboard shows is worked out from this, so changing it changes every tab. Pure: no page, no clock. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FD_MODEL = api;
}(typeof window !== 'undefined' ? window : null, () => {
  'use strict';
  const one = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
  const low = (s) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
  const MAX_STEPS = 8; const MIN_STEPS = 2; const MAX_SOURCES = 5; const NAME_MAX = 28;

  /* ---------------------------------------------------------------- what kind of step a name stands for */
  const KIND = [
    ['after', /^(post[- ]?sell|re-?order|repeat order|onboard\w*|after[- ]?(sales?|care)|review|check[- ]?in|kick[- ]?off|hand[- ]?over|install\w*|deliver\w*)\b/i],
    ['chase', /\b(follow(ed)?[- ]?ups?|chas\w+|nudge\w*|remind\w*|negotiat\w+|clarif\w+|objections?|questions?)\b/i],
    ['won', /\b(signed|sign|won|win|closed?|paid|deposit|ordered|orders?|award\w*|sold|enrolled|go[- ]?live|booked in|job booked|agreed|accepted|new (client|customer|patient|partner))\b/i],
    ['doc', /\b(quot\w+|estimat\w+|proposals?|bids?|tenders?|plans?|offers?|contracts?|agreements?|samples?|brochures?|pric\w+|scope|sow|fulfil\w*)\b/i],
    ['trial', /\b(trials?|pilots?|tests?)\b/i],
    ['meet', /\b(calls?|meet\w*|visits?|demos?|consult\w*|walk\w*|tours?|surveys?|lunch|coffee|appointments?|interviews?|presentations?|inspections?|fittings?|viewings?|discovery|assessments?|exams?)\b/i],
    ['touch', /\b(contacted|messages?|messaged|emails?|emailed|connect\w*|repl\w+|engaged|introduc\w+|outreach|reached)\b/i],
    ['lead', /\b(leads?|inquir\w+|enquir\w+|requests?|prospects?|found|identified|target\w*|new)\b/i],
  ];
  /* how many days a sale may sit at a step before it counts as stuck there */
  const DAYS = { lead: 3, touch: 6, meet: 8, doc: 6, chase: 8, trial: 14, agree: 7, won: 0, after: 30, other: 8 };
  const rawKind = (name) => { const hit = KIND.find(([, re]) => re.test(name)); return hit ? hit[0] : 'other'; };
  /* the thing a step is about, for a sentence: "Quote sent" is about the quote */
  const noun = (name) => low(one(name)).replace(/\s+(sent|booked|held|presented|made|agreed|done|given|completed|scheduled|received|signed|paid|started|delivered|asked|found|answered)$/i, '');

  /* the same for a step of a setup: one that is settled in a talk ("Pain") is about the call */
  const nounOf = (step) => (step.talk ? 'call' : noun(step.name));
  /* a meeting that takes place: "Call held" is one, the "Call booked" before it is only its date */
  const isHeld = (steps, i) => i > 0 && steps[i].kind === 'meet' && !(/\b(booked|scheduled|set)$/i.test(steps[i].name) && steps[i + 1] && steps[i + 1].kind === 'meet');
  /* what it is called in a calendar */
  const meetingName = (step) => (step.talk ? `Call: ${low(step.name)}` : /\b(held|done|completed)$/i.test(step.name) ? cap(noun(step.name)) : step.name);

  /* what we do to bring a sale to a step, in a few words. It is only a first guess: every one can be typed over. */
  const actFor = (steps, i) => {
    const s = steps[i]; const n = noun(s.name); const t = s.name;
    const lastDoc = steps.slice(0, i).reverse().find((x) => x.kind === 'doc' || x.kind === 'trial');
    const before = steps[i - 1];
    switch (s.kind) {
      case 'lead': return '';
      case 'touch': return /repl/i.test(t) ? 'Get a reply' : /introduc/i.test(t) ? 'Ask for the introduction' : /engaged/i.test(t) ? 'Get them talking' : /connect/i.test(t) ? 'Get connected' : 'Send the first message';
      case 'meet': return /(held|done|completed)$/i.test(t) ? `Hold the ${n}` : `Book the ${n}`;
      case 'doc': return /plan|present/i.test(t) ? `Present the ${n}` : /offer/i.test(t) ? `Make the ${n}` : `Send the ${n}`;
      case 'chase': return /negotiat|terms/i.test(t) ? 'Settle the terms' : /clarif|question/i.test(t) ? 'Answer their questions' : /objection/i.test(t) ? 'Answer what holds them back' : `Follow up on the ${noun((lastDoc || before || s).name)}`;
      case 'trial': return `Start the ${n}`;
      case 'agree': return /deposit|paid/i.test(t) ? `Collect the ${n}` : /agreed$/i.test(t) ? `Agree the ${n}` : `Settle the ${n}`;
      case 'won': return /sign|contract|agreement/i.test(t) ? 'Get it signed' : /deposit|paid/i.test(t) ? 'Collect the payment' : /order/i.test(t) ? 'Take the first order' : /booked/i.test(t) ? `Book the ${n} in` : /award/i.test(t) ? 'Win the award' : 'Ask for the go-ahead';
      case 'after': return /re-?order|repeat/i.test(t) ? 'Ask for the next order' : /review/i.test(t) ? 'Ask for a review' : /post[- ]?sell|onboard|care|check[- ]?in/i.test(t) ? 'Make the welcome call' : `Get ready for the ${n}`;
      default: return /\bgo\b.*\bno\b/i.test(t) ? 'Decide whether to go for it' : /qualif/i.test(t) ? 'Find out if they are a fit' : /measure/i.test(t) ? `Take the ${n}` : /yes|approv|permit|sign-?off|\bok\b|go-ahead|consent/i.test(t) ? `Get the ${n}` : `Do the ${n}`;
    }
  };

  /* the step where a sale is made: the last one named like a win, else the last one that is not after the sale */
  const goalOf = (steps) => {
    for (let i = steps.length - 1; i > 0; i -= 1) if (rawKind(steps[i].name) === 'won') return i;
    for (let i = steps.length - 1; i > 0; i -= 1) if (rawKind(steps[i].name) !== 'after') return i;
    return steps.length - 1;
  };

  let seq = 0;
  const newId = (p) => `${p}${(seq += 1).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

  /* Fill in what was not typed: the kind of each step, its action and its days. What a person typed stays. */
  const settle = (list) => {
    const steps = list.map((s) => Object.assign({}, typeof s === 'string' ? { name: s } : s));
    steps.forEach((s) => { s.id = s.id || newId('s'); s.name = one(s.name).slice(0, NAME_MAX) || 'New step'; });
    const goal = goalOf(steps);
    steps.forEach((s, i) => {
      const raw = rawKind(s.name);
      s.kind = i === goal ? 'won' : i > goal ? 'after' : raw === 'won' ? 'agree' : raw === 'after' ? 'other' : s.talk ? 'meet' : i === 0 && raw !== 'touch' && raw !== 'meet' ? 'lead' : raw;
    });
    steps.forEach((s, i) => {
      if (!s.ownAct) s.act = actFor(steps, i);
      if (!s.ownDays) s.days = DAYS[s.kind];
    });
    return steps;
  };

  /* ---------------------------------------------------------------- ready to start from, by how the selling is done */
  const PRESETS = [
    { key: 'visit', name: 'Visit and quote', eg: 'builders, roofers, cleaners', steps: ['New inquiry', 'Phone call', 'Site visit', 'Quote sent', 'Follow-up', 'Job booked'], sources: ['Website', 'Referrals', 'Past customers'], person: 'customer', deal: 'job', to: 'people' },
    { key: 'consult', name: 'Consultation', eg: 'clinics, lawyers, advisors', steps: ['New inquiry', 'Consultation booked', 'Consultation held', 'Plan presented', 'Agreed'], sources: ['Website', 'Referrals', 'Local search'], person: 'client', deal: 'case', to: 'people' },
    { key: 'demo', name: 'Demo and trial', eg: 'software', steps: ['New lead', 'Discovery call', 'Demo', 'Trial', 'Contract signed'], sources: ['Website', 'Outbound', 'Resellers'], person: 'buyer', deal: 'deal', to: 'firms' },
    { key: 'refer', name: 'Referral partners', eg: 'agencies, consultants', steps: ['Introduced', 'First call', 'Needs agreed', 'Proposal sent', 'Signed'], sources: ['Partners', 'Past clients', 'Events'], person: 'client', deal: 'project', to: 'firms' },
    { key: 'cold', name: 'Cold outreach', eg: 'a new market', steps: ['Contacted', 'Replied', 'Call booked', 'Call held', 'Offer made', 'Won'], sources: ['Email', 'Social', 'Phone'], person: 'prospect', deal: 'deal', to: 'firms', daily: 40 },
    { key: 'trade', name: 'Samples and orders', eg: 'makers, wholesalers', steps: ['Buyer found', 'Samples sent', 'Buyer meeting', 'Terms agreed', 'First order', 'Reorder'], sources: ['Trade shows', 'Distributors', 'Direct'], person: 'buyer', deal: 'account', to: 'firms' },
    { key: 'bid', name: 'Bids', eg: 'construction, public work', steps: ['Bid found', 'Go or no-go', 'Site walk', 'Bid sent', 'Questions answered', 'Awarded'], sources: ['Invitations', 'Public notices', 'Repeat owners'], person: 'owner', deal: 'bid', to: 'firms' },
  ];

  /* A method somebody follows, known when its name is typed. Two kinds: one brings its own steps, the other keeps the
     firm's steps and adds a list of things to know about every deal. None is offered by name on the page. */
  const METHODS = [
    { key: 'volume', re: /hormo[zs][iy]|rule of 100|core four|100m (leads|offers)/i, steps: ['New lead', 'Engaged', 'Call booked', 'Call held', 'Offer made', 'Won'], daily: 100, says: 'A hundred new people a day, and an offer on every call. The day’s count is now on My day.' },
    { key: 'sandler', re: /\bsandler\b/i, hold: 'Pain', steps: [['Rapport', ''], ['Up-front contract', 'Agree what the call is for', 1], ['Pain', 'Find out what hurts', 1], ['Budget', 'Talk about money', 1], ['Decision', 'Find out who decides, and how', 1], ['Fulfillment', 'Present what fits'], ['Post-sell', 'Make the call after the sale']], says: 'Seven steps, with money and the decision settled before anything is presented.' },
    { key: 'fivestep', re: /\bcardone\b|\b10x\b|sell or be sold/i, hold: 'Presentation', steps: [['Greet', ''], ['Wants and needs', 'Find out what they want, and why', 1], ['Presentation', 'Show the one product that fits'], ['Proposal', 'Put a proposal in front of them'], ['Closed', 'Ask for the close']], says: 'Five steps, with a proposal for everyone you present to.' },
    { key: 'tens', re: /\bbelfort\b|straight[- ]?line|three tens|wolf of wall/i, as: 'sure', check: ['The product', 'You', 'The company'], says: 'Your steps stay. Every deal now shows whether they are sure of three things: the product, you and the company.' },
    { key: 'nepq', re: /\bnepq\b|jeremy miner|7th level/i, as: 'asked', check: ['Situation', 'Problem awareness', 'Solution awareness', 'Consequence', 'Qualifying'], says: 'Your steps stay. Every deal now shows which of the five kinds of question have been asked.' },
    { key: 'teach', re: /\bchallenger\b/i, as: 'pitch', check: ['Warmer', 'Reframe', 'Rational drowning', 'Emotional impact', 'A new way', 'Your solution'], says: 'Your steps stay. Every deal now shows which of the six parts of the pitch it has had.' },
    { key: 'spiced', re: /\bspiced\b/i, check: ['Situation', 'Pain', 'Impact', 'Critical event', 'Decision'], says: 'Your steps stay. Every deal now has five points to know, and the weakest one is shown first.' },
    { key: 'meddpicc', re: /\bmed{1,2}pic{1,2}\b|\bmeddicc\b/i, check: ['Metrics', 'Economic buyer', 'Decision criteria', 'Decision process', 'Paper process', 'Identify pain', 'Champion', 'Competition'], says: 'Your steps stay. Every deal now has eight points to know, and the weakest one is shown first.' },
    { key: 'meddic', re: /\bmeddic\b/i, check: ['Metrics', 'Economic buyer', 'Decision criteria', 'Decision process', 'Identify pain', 'Champion'], says: 'Your steps stay. Every deal now has six points to know, and the weakest one is shown first.' },
    { key: 'bant', re: /\bbant\b/i, check: ['Budget', 'Authority', 'Need', 'Timing'], says: 'Your steps stay. Every deal now has four points to know, and the weakest one is shown first.' },
    { key: 'spin', re: /\bspin\b/i, check: ['Situation', 'Problem', 'Implication', 'Need-payoff'], says: 'Your steps stay. Every deal now has four points to know, and the weakest one is shown first.' },
  ];
  /* what a method's list is a list of, in the words each place of the page needs */
  const AS = {
    know: { title: (d) => `What we know about each ${d}`, weak: (c, n, all) => `${c} is known least: in ${n} of ${all}. Ask about it first.`, yes: 'Known', no: 'Ask', todo: 'Ask next time', one: 'What we know', tag: (n, of) => `Knows ${n} of ${of}`, list: (d) => `What to know about every ${d}` },
    sure: { title: (d) => `What they are sure of on each ${d}`, weak: (c, n, all) => `They are least sure of ${low(c)}: ${n} of ${all} are there. Work on that first.`, yes: 'Sure', no: 'Not yet', todo: 'Not yet', one: 'What they are sure of', tag: (n, of) => `Sure of ${n} of ${of}`, list: () => 'What they have to be sure of' },
    asked: { title: (d) => `What was asked on each ${d}`, weak: (c, n, all) => `${c} is asked least: on ${n} of ${all}. Ask it first.`, yes: 'Asked', no: 'Ask', todo: 'Ask next time', one: 'What was asked', tag: (n, of) => `Asked ${n} of ${of}`, list: (d) => `What to ask on every ${d}` },
    pitch: { title: (d) => `How far the pitch got on each ${d}`, weak: (c, n, all) => `${c} is left out most: ${n} of ${all} had it. Do it next.`, yes: 'Done', no: 'To do', todo: 'Do it next', one: 'Parts of the pitch', tag: (n, of) => `Had ${n} of ${of} parts`, list: () => 'Parts of the pitch' },
  };
  const asOf = (cfg) => AS[cfg && cfg.as] || AS.know;
  const methodIn = (text) => METHODS.find((m) => m.re.test(String(text || ''))) || null;

  /* ---------------------------------------------------------------- steps out of a sentence */
  const SAID = [
    [/post[- ]?sell/i, 'Post-sell'], [/re-?order/i, 'Reorder'], [/deliver/i, 'Delivery'], [/install/i, 'Installation'], [/follow/i, 'Follow-up'], [/quot|estimat|pric/i, 'Quote sent'], [/proposal/i, 'Proposal sent'], [/\bbid|tender/i, 'Bid sent'],
    [/contract|agreement|\bsign/i, 'Signed'], [/sample/i, 'Samples sent'], [/\bdemo/i, 'Demo'], [/trial|pilot/i, 'Trial'], [/consult/i, 'Consultation'], [/\bplan\b/i, 'Plan presented'],
    [/\bsite\b|visit|survey|inspect|walk(?!\s+in)/i, 'Site visit'], [/discovery/i, 'Discovery call'], [/\bmeet|coffee|lunch/i, 'Meeting'], [/\bcall|phone|\bring\b|speak|\btalk/i, 'Phone call'],
    [/qualif/i, 'Qualified'], [/\boffer/i, 'Offer made'], [/deposit|\bpay|paid/i, 'Deposit paid'], [/\border/i, 'First order'], [/negotiat|terms/i, 'Terms agreed'], [/introduc|\brefer/i, 'Introduced'], [/repl|answer|respond/i, 'Replied'],
    [/messag|e-?mail|\bwrite|contact|reach|\bdm\b/i, 'Contacted'], [/inquir|enquir|\blead|\bform\b|website|\bask|com(e|es|ing) in|find us|walk-?in/i, 'New inquiry'], [/\bwin|\bwon|clos|agree|\byes\b|\bbuy|\bstart|\bbook/i, 'Won'],
  ];
  const THEM_FIRST = /^(they|customers?|clients?|patients?|people|someone|somebody|leads?|buyers?|owners?|homeowners?|we get|we receive|i get|get a)\b/i;
  const DOING = /^(get|take|have|set|schedule|arrange|send|deliver|install|call|visit|do|make|ask|meet|sign|follow|book|present|give|go|show|email|write|talk|measure|agree|close|start|pay|order|negotiate|answer|reply|introduce|inspect|win|quote|pitch|demo)\b/i;
  const bare = (s) => one(s).replace(/^[-–—*#\d.)\s]+/, '').replace(/^(and|then|we|they|i|you|our|the|a|an|so|next|first(?=\s+(we|they|i)\b)|finally|usually|also)\b\s*/i, '');
  const VERB_ONLY = /^(delivers?|installs?|signs?|wins?|pays?|closes?|sells?|agrees?|buys?|repl(y|ies)|follow|talk|meet|write)$/i;
  const stepOf = (part, i) => {
    let t = one(part).replace(/^[-–—*#\s]*(\d+[.)])?\s*/, '').replace(/[.!?:]+$/, '');
    if (!t) return '';
    if (i === 0 && THEM_FIRST.test(t) && t.split(' ').length > 1) return 'New inquiry';
    for (let k = 0; k < 4; k += 1) { const next = bare(t); if (next === t || !next) break; t = next; }
    const words = t.split(' ');
    if (words.length === 1 ? !VERB_ONLY.test(t) : words.length <= 3 && !DOING.test(t)) return cap(t).slice(0, NAME_MAX); /* a name already: theirs to keep */
    const hit = SAID.find(([re]) => re.test(t));
    if (hit) return hit[1];
    const rest = t.replace(/^(have|has|do|does|did|get|give|hold|run|make|take|set|schedule|arrange)\s+((up\s+)?(a|an|the|their|some|them)\s+)?/i, ''); /* "do a free assessment" is a free assessment */
    if (rest && rest !== t) return cap(rest.split(' ').slice(0, 3).join(' ')).slice(0, NAME_MAX);
    return cap(words.filter((w) => !/^(the|a|an|our|their|them|to|with|for|of)$/i.test(w)).slice(0, 3).join(' ')).slice(0, NAME_MAX);
  };
  const parse = (text) => {
    const raw = String(text || '').slice(0, 600).replace(/^\s*(so,?\s+)?((our|my|the)\s+)?((usual|typical|whole|normal|current)\s+)?(sales\s+)?(process|pipeline|funnel|steps?|stages?|cycle)\s*(is|are|goes|go|looks?|runs?|starts? with|:)\s*(like this|like|as follows|this way|from)?\s*:?\s*/i, '').replace(/(^|\s)\d+[.)]\s+/g, '\n');
    const parts = raw.split(/\r?\n|[,;•|]|->|→|=>|\s>\s|\s[-–—]\s|\.\s+|\bthen\b|\bafter that\b|\bfinally\b/i).flatMap((p) => (one(p).split(' ').length > 4 ? p.split(/\s+and\s+/i) : [p])).map(one).filter(Boolean);
    const out = [];
    parts.forEach((p) => { const s = stepOf(p, out.length); if (s && s.length > 1 && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s); });
    return out.slice(0, MAX_STEPS);
  };

  /* ---------------------------------------------------------------- the whole setup */
  const HUES = ['var(--s1)', 'var(--s3)', 'var(--s2)', 'var(--s7)', 'var(--s4)'];
  const sourcesOf = (names) => names.slice(0, MAX_SOURCES).map((n, i) => (typeof n === 'string' ? { id: newId('f'), name: n, hue: i } : n));
  const presetOf = (key) => PRESETS.find((p) => p.key === key) || PRESETS[0];
  const fromPreset = (key, base) => {
    const p = presetOf(key);
    return Object.assign({ firm: '', site: '', logo: null, color: '', theme: '', off: [], team: true }, base || {}, {
      preset: p.key, method: '', typed: '', says: '', check: [], as: '', hold: '', steps: settle(p.steps), sources: sourcesOf(p.sources), person: p.person, deal: p.deal, to: p.to, daily: p.daily || 0,
    });
  };
  /* what was typed: a method somebody follows, or the steps in their own words */
  const fromWords = (text, cfg) => {
    const m = methodIn(text); const typed = one(text).slice(0, 200);
    if (m && m.steps) return { ok: true, method: m.key, cfg: Object.assign({}, cfg, { preset: '', method: m.key, typed, says: m.says, check: [], as: '', hold: m.hold || '', daily: m.daily || cfg.daily, steps: settle(m.steps.map((s) => (Array.isArray(s) ? Object.assign({ name: s[0], act: s[1], ownAct: true, given: true }, s[2] ? { talk: true } : {}) : s))) }) };
    if (m) return { ok: true, method: m.key, cfg: Object.assign({}, cfg, { method: m.key, typed, says: m.says, check: m.check.slice(), as: m.as || '' }) };
    const names = parse(text);
    if (names.length < MIN_STEPS) return { ok: false, why: names.length ? `“${typed.length > 40 ? typed.slice(0, 39) + '…' : typed}” reads as one step, or as a method this page does not know. Type the steps, first to last.` : 'Type the steps of a sale, first to last.' };
    return { ok: true, method: '', cfg: Object.assign({}, cfg, { preset: '', method: '', typed, says: '', check: [], as: '', hold: '', steps: settle(names) }) };
  };

  const IRREGULAR = { person: 'people', company: 'companies', family: 'families', lady: 'ladies', child: 'children' };
  const plural = (w) => { const t = one(w); if (!t) return ''; const last = t.split(' ').pop(); const rest = t.slice(0, t.length - last.length); const k = last.toLowerCase(); return rest + (IRREGULAR[k] || (/(s|x|z|ch|sh)$/.test(k) ? last + 'es' : /[^aeiou]y$/.test(k) ? last.slice(0, -1) + 'ies' : last + 's')); };
  const count = (n, w) => `${n} ${n === 1 ? w : plural(w)}`;
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const spelled = (n) => WORDS[n] || String(n);

  /* the firm's name, as far as an email address tells it */
  const firmOf = (host) => { const h = String(host || '').replace(/^www\./, '').split('.')[0]; return h ? h.split('-').map(cap).join(' ') : ''; };

  /* a step under a new name is a new step: what a method said about the old one goes */
  const renamed = (step, name) => { const s = Object.assign({}, step, { name }); if (s.given) { delete s.given; delete s.talk; delete s.ownAct; } return s; };

  /* What a visitor made of it, as it may be kept: only what is known here, each thing within its size, and null when it is no
     setup at all. The backend runs it before it keeps anything, and the page when it opens what was kept. */
  const TABS = ['overview', 'src0', 'src1', 'src2', 'src3', 'src4', 'line', 'who', 'meets', 'calls', 'deals', 'pipeline', 'acct', 'legal', 'qa', 'cos'];
  const tidy = (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.steps)) return null;
    const text = (v, max) => one(typeof v === 'string' || typeof v === 'number' ? v : '').replace(/[\u0000-\u001f\u007f<]/g, '').slice(0, max).trim();
    const whole = (v, min, max, or) => { const n = Math.round(Number(v)); return n >= min && n <= max ? n : or; };
    const id = (v, p) => (typeof v === 'string' && /^[a-z][a-z0-9]{0,15}$/i.test(v) ? v : newId(p));
    const steps = raw.steps.slice(0, MAX_STEPS).filter((s) => s && typeof s === 'object').map((s) => {
      const out = { id: id(s.id, 's'), name: text(s.name, NAME_MAX) };
      if (s.ownAct && (s.given || text(s.act, 60))) { out.act = text(s.act, 60); out.ownAct = true; }
      if (s.ownDays) { out.days = whole(s.days, 1, 90, 5); out.ownDays = true; }
      if (s.given) { out.given = true; if (s.talk) out.talk = true; }
      return out;
    }).filter((s) => s.name);
    if (steps.length < MIN_STEPS) return null;
    const sources = (Array.isArray(raw.sources) ? raw.sources : []).slice(0, MAX_SOURCES).filter((s) => s && text(s.name, 20)).map((s) => ({ id: id(s.id, 'f'), name: text(s.name, 20), hue: whole(s.hue, 0, HUES.length - 1, 0) }));
    const known = METHODS.find((m) => m.key === raw.method); const site = text(raw.site, 80).toLowerCase();
    return {
      firm: text(raw.firm, 40), site: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site) ? site : '', logo: null, color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : '', tone: ['dark', 'light', 'mid'].includes(raw.tone) ? raw.tone : '',
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : '', off: TABS.filter((t) => Array.isArray(raw.off) && raw.off.includes(t)), team: raw.team !== false,
      preset: PRESETS.some((p) => p.key === raw.preset) ? raw.preset : '', method: known ? known.key : '', typed: text(raw.typed, 200), says: known ? known.says : '',
      check: (Array.isArray(raw.check) ? raw.check : []).slice(0, 10).map((x) => text(x, 40)).filter(Boolean), as: Object.keys(AS).includes(raw.as) ? raw.as : '', hold: text(raw.hold, NAME_MAX),
      steps: settle(steps), sources: sources.length ? sources : sourcesOf(['Website', 'Referrals']), person: low(text(raw.person, 24)) || 'customer', deal: low(text(raw.deal, 24)) || 'deal', to: raw.to === 'people' ? 'people' : 'firms', daily: whole(raw.daily, 0, 500, 0),
    };
  };
  return { tidy, nounOf, isHeld, meetingName, renamed, MAX_STEPS, MIN_STEPS, MAX_SOURCES, NAME_MAX, HUES, PRESETS, METHODS, DAYS, asOf, one, cap, low, noun, rawKind, goalOf, settle, methodIn, parse, presetOf, fromPreset, fromWords, sourcesOf, newId, plural, count, spelled, firmOf };
}));
