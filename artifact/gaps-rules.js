/* Sales process: where it falls short (Hemang, Dec 16, 2026). The rules, with no page and no network.

   The dashboard already measures every stage of the sale, on six tabs. This module lines the stages of one chain up
   (prospect added, connected, followed up, two-way, met, agreement, signed, introduction, client deal, closed), says
   how each stands and names the one stage that is holding the rest back.

   How a stage is judged, in this order:
     1. against the team's own target where one was set (10 follow-ups a tracked day, 3 partner meetings a weekday,
        50 new prospects a month, the 90-day sheet), over the last four finished weeks;
     2. against our own last eight finished weeks: the newest two beside the six before them;
     3. an outside figure, when the weekly research found one with a source, is shown beside these and never colors
        anything: nobody outside measured our kind of sale.
   Fewer than MIN_N events is too few to judge, and the stage says so instead of giving a rate.

   The constraint is the stage that is short of its own target while people are waiting in front of it. A stage that
   is short only because the stage before it sends too few is starved, not the constraint. This is the theory of
   constraints read plainly: work on the narrowest point that has a queue.

   Also here, shared with the two jobs (scripts/coach_research.mjs, scripts/call_scores.mjs): the vocabulary of
   symptoms the weekly research covers, the team's own rules by symptom, what a researched principle must carry to be
   kept (a source the search itself returned), and the call rubric, whose score is worked out here and never by the
   model. `window.CC_GAPS`, `module.exports`; tests/gaps-rules.test.mjs. */
(function (root) {
  'use strict';
  const str = (v) => (v == null ? '' : String(v));
  const SET = {
    weeks: 8,          /* finished weeks kept, plus the running one */
    att: 4,            /* weeks a target is judged over */
    recent: 2,         /* the newest finished weeks, */
    base: 6,           /* beside the ones before them */
    minN: 8,           /* fewer events than this is too few to judge */
    near: 0.8,         /* at or above this share of a target is close, below it is short */
    drop: 0.75, rise: 1.25,
    starveWeeks: 2,    /* a stage with less than this many weeks of its target waiting in front of it is starved */
    starveGap: 0.5,    /* and, for a stage judged on a whole period, less than this share of what it is behind by */
    callDays: 45, callMin: 5,
    talkMax: 0.55,
    perSym: 8,         /* researched principles kept per symptom */
    quoteWords: 14,
    srcRule: 2,        /* which sources are kept; 2 = a practitioner's own page, a recognized publication or published research */
    askRule: 2,        /* how the research is asked; 2 = no site is named as a place to look, one point a voice a run. A topic asked the older way is due again */
    perVoice: 2,       /* points kept from one person or one site for one weak point */
    perVoiceRun: 1,    /* and taken from one in a single run */
  };

  /* ---------- days and weeks (plain days, read at midday UTC) ---------- */
  const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const mondayOf = (day) => { const w = new Date(day + 'T12:00:00Z').getUTCDay(); return addDays(day, w === 0 ? -6 : 1 - w); };
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  /* The last `n` finished weeks and the running one, oldest first. */
  function weeksOf(today, n) {
    const mon = mondayOf(today);
    const out = [];
    for (let i = (n == null ? SET.weeks : n); i >= 0; i -= 1) { const from = addDays(mon, -7 * i); out.push({ from, to: i ? addDays(from, 6) : today, current: i === 0 }); }
    return out;
  }
  /* events: [{day, ...}]; each lands in its week. A week before `since` (when the source began) is marked `before`. */
  function weekSeries(events, today, since, n, until) {
    const weeks = weeksOf(today, n).map((w) => Object.assign({ n: 0, rows: [], before: Boolean(since && w.to < since), pending: Boolean(until && !w.current && w.to > until) }, w));
    (events || []).forEach((e) => {
      const d = str(e && e.day).slice(0, 10);
      if (!d) return;
      const w = weeks.find((x) => d >= x.from && d <= x.to);
      if (w) { w.n += 1; w.rows.push(e); }
    });
    return weeks;
  }
  const mean = (list) => (list.length ? list.reduce((t, x) => t + x, 0) / list.length : 0);

  /* ---------- how one stage stands ---------- */
  /* series: weekSeries(); goal: the team's target for a week (a number, or a function of the week where weeks differ,
     such as a week with a holiday in it), or null. A week the source has not been written up for is left out. */
  function flowStatus(series, goal) {
    const goalOf = (w) => (typeof goal === 'function' ? Number(goal(w)) || 0 : Number(goal) || 0);
    /* a week whose own target is nothing (every day of it a holiday) is not a week to judge */
    const off = (w) => typeof goal === 'function' && !(goalOf(w) > 0);
    const done = (series || []).filter((w) => !w.current && !w.before && !w.pending && !off(w));
    const last = done.slice(-SET.att);
    const recent = done.slice(-SET.recent);
    const base = done.slice(0, Math.max(0, done.length - SET.recent)).slice(-SET.base);
    const avg = mean(last.map((w) => w.n));
    const total = done.reduce((t, w) => t + w.n, 0);
    const goalWeek = goal == null || !last.length ? null : mean(last.map(goalOf)) || null;
    const att = goalWeek && last.length ? avg / goalWeek : null;
    const rAvg = mean(recent.map((w) => w.n)); const bAvg = mean(base.map((w) => w.n));
    let trend = 'flat';
    if (base.length < 3 || recent.length < SET.recent || total < SET.minN) trend = 'thin';
    else if (bAvg === 0) trend = rAvg > 0 ? 'up' : 'flat';
    else if (rAvg / bAvg < SET.drop) trend = 'down';
    else if (rAvg / bAvg > SET.rise) trend = 'up';
    const state = !last.length ? 'none' : att != null ? (att >= 1 ? 'met' : att >= SET.near ? 'near' : 'short') : trend === 'down' ? 'down' : trend === 'thin' ? 'thin' : trend === 'up' ? 'up' : 'ok';
    return { state, att, avg, weeks: last.length, goalWeek: goalWeek || null, trend, recent: rAvg, base: bAvg, total, judgedFrom: last.length ? last[0].from : null, judgedTo: last.length ? last[last.length - 1].to : null };
  }
  /* A count against a target for a period that is `share` gone (the 2026 trackers, the 90-day sheet). */
  function paceStatus(value, target, share) {
    if (!(target > 0)) return { state: 'none', att: null, value, target: null, expected: null };
    const expected = target * Math.min(1, Math.max(0, share == null ? 1 : share));
    const att = expected > 0 ? value / expected : value > 0 ? 1 : null;
    return { state: att == null ? 'none' : att >= 1 ? 'met' : att >= SET.near ? 'near' : 'short', att, value, target, expected };
  }
  const rateOf = (n, d) => ({ n, d, pct: d > 0 ? n / d : null, thin: !(d >= SET.minN) });

  /* ---------- the one constraint ----------
     stages, in chain order: {key, state, att, goalWeek, ahead} where `ahead` is how many people or deals are waiting
     in front of the stage (null when it has no queue to speak of, such as finding new prospects). */
  function constraintOf(stages) {
    const list = (stages || []).map((s, i) => Object.assign({ i }, s));
    const short = list.filter((s) => s.state === 'short' && s.att != null);
    /* starved: too few waiting in front of it to do its work. For a stage judged week by week that is under two weeks
       of its target; for one judged on a whole period it is also under half of what the stage is behind by, since a
       yearly target spread over 52 weeks would call one person enough. */
    const starved = (s) => s.ahead != null && s.goalWeek > 0 && s.ahead < Math.max(s.goalWeek * SET.starveWeeks, s.gap > 0 ? s.gap * SET.starveGap : 0);
    const fed = short.filter((s) => !starved(s));
    const pick = (arr) => arr.slice().sort((a, b) => a.att - b.att || a.i - b.i)[0];
    if (fed.length) { const s = pick(fed); return { key: s.key, why: 'fed', att: s.att, ahead: s.ahead == null ? null : s.ahead, starved: short.filter(starved).map((x) => x.key) }; }
    if (short.length) { const s = short[0]; return { key: s.key, why: 'upstream', att: s.att, ahead: s.ahead == null ? null : s.ahead, starved: short.slice(1).map((x) => x.key) }; }
    const down = list.filter((s) => s.state === 'down' && s.base > 0);
    if (down.length) { const s = down.slice().sort((a, b) => a.recent / a.base - b.recent / b.base || a.i - b.i)[0]; return { key: s.key, why: 'drop', att: null, ahead: s.ahead == null ? null : s.ahead, starved: [] }; }
    return null;
  }

  /* ---------- symptoms: what the weekly research covers, and where each belongs ---------- */
  const SYMPTOMS = [
    { key: 'prospect.volume', stage: 'Finding prospects', label: 'Too few new prospects are added', about: 'building a steady list of new prospects every week (list building, sourcing, how many new names a small team should add)' },
    { key: 'connect.rate', stage: 'Connecting', label: 'Connection requests are not accepted', about: 'getting connection requests and first-touch outreach accepted on a professional network (acceptance rate, the note, who to target)' },
    { key: 'outreach.volume', stage: 'Following up', label: 'Too few follow-ups go out each day', about: 'daily outbound activity and prospecting discipline (how many touches a day, time blocking, doing the volume)' },
    { key: 'outreach.cadence', stage: 'Following up', label: 'People are written to once and then left', about: 'follow-up cadence and persistence (how many touches before giving up, spacing, multi-channel sequences)' },
    { key: 'reply.rate', stage: 'Getting a reply', label: 'Messages get few replies', about: 'writing outreach messages that get replies (relevance, opening on their problem, short messages, the ask)' },
    { key: 'reply.speed', stage: 'Getting a reply', label: 'Replies wait on us', about: 'speed of response to inbound replies and leads (speed to lead, answering the same day)' },
    { key: 'meeting.volume', stage: 'Meeting', label: 'Too few meetings are booked', about: 'turning conversations into booked meetings (asking for the meeting, giving times, reducing friction)' },
    { key: 'meeting.noshow', stage: 'Meeting', label: 'Booked meetings do not take place', about: 'reducing no-shows and reschedules for sales meetings (confirmations, reminders, shorter lead time)' },
    { key: 'meeting.next', stage: 'Meeting', label: 'Meetings end with no next step', about: 'always leaving a sales meeting with a scheduled next step (booking the next meeting on the call, mutual action plans)' },
    { key: 'call.open', stage: 'On the call', label: 'Calls open on us, not on them', about: 'how to open a discovery call (agenda, starting with the buyer, not pitching first)' },
    { key: 'discovery.depth', stage: 'On the call', label: 'Calls do not reach the problem and what it costs', about: 'discovery questions that uncover the problem, its impact and who decides (SPIN, gap selling, implication questions)' },
    { key: 'call.talk', stage: 'On the call', label: 'We talk more than they do', about: 'talk-to-listen ratio and asking questions on sales calls' },
    { key: 'call.ask', stage: 'On the call', label: 'Calls end without a clear ask', about: 'asking clearly for the business or the next commitment on a sales call (the close, the ask, advance versus continuation)' },
    { key: 'objection', stage: 'On the call', label: 'Hesitations go unanswered', about: 'handling objections and hesitations on a sales call (labeling, calibrated questions, isolating the objection)' },
    { key: 'partner.sign', stage: 'Signing partners', label: 'Agreements are sent and not signed', about: 'getting referral or channel partner agreements signed quickly (keeping it simple, following up, removing friction)' },
    { key: 'partner.activate', stage: 'Activating partners', label: 'Signed partners send no introductions', about: 'activating referral and channel partners after signing so they actually refer business (enablement, first win, making referring easy, incentives)' },
    { key: 'partner.keep', stage: 'Activating partners', label: 'Partners refer once and go quiet', about: 'keeping referral partners engaged and referring repeatedly (cadence, reporting back, recognition, co-selling)' },
    { key: 'intro.ask', stage: 'Introductions', label: 'We do not ask for introductions', about: 'asking clients and your network for introductions and referrals (when to ask, how to make it easy, naming who you want to meet)' },
    { key: 'network.reactivate', stage: 'Introductions', label: 'Warm relationships have gone quiet', about: 'reactivating dormant relationships and past contacts (reconnecting, warm outreach, giving before asking)' },
    { key: 'qualify', stage: 'Opening deals', label: 'Needs are voiced and no deal is opened', about: 'qualifying an opportunity and turning a stated need into a real deal (qualification frameworks, next steps, pain, decision process)' },
    { key: 'proposal.stall', stage: 'Closing', label: 'Deals stall after the proposal', about: 'preventing deals from stalling after a proposal is sent (presenting the proposal live, mutual close plans, following up a silent prospect)' },
    { key: 'close.rate', stage: 'Closing', label: 'Few open deals close', about: 'closing more of the deals you propose in a small B2B services firm (offer, risk reversal, urgency, decision makers)' },
    { key: 'pipeline.hygiene', stage: 'Closing', label: 'Deals carry no amount or next step', about: 'pipeline discipline in the CRM (deal amounts, next steps, close dates, pipeline reviews)' },
    { key: 'account.coverage', stage: 'Finding prospects', label: 'Target accounts have one contact or none', about: 'multi-threading and account-based outreach into target accounts (reaching several people at one company)' },
    { key: 'collect', stage: 'After the sale', label: 'Finished work is not billed or collected', about: 'invoicing promptly and collecting receivables in a small services firm' },
  ];
  const SYM = new Map(SYMPTOMS.map((s) => [s.key, s]));

  /* Outside figures the research may bring back, by the measure they describe. */
  const BENCH = [
    { key: 'connect.accept', sym: 'connect.rate', label: 'Connection requests accepted', unit: '%', about: 'typical acceptance rate for B2B connection requests on a professional network' },
    { key: 'reply.rate', sym: 'reply.rate', label: 'Outreach messages answered', unit: '%', about: 'typical reply rate to B2B outbound messages (professional network messages or cold email)' },
    { key: 'meeting.show', sym: 'meeting.noshow', label: 'Booked meetings that take place', unit: '%', about: 'typical show rate for booked B2B sales meetings' },
    { key: 'partner.active', sym: 'partner.activate', label: 'Signed partners who refer', unit: '%', about: 'what share of signed referral or channel partners are active and actually send business' },
    { key: 'close.win', sym: 'close.rate', label: 'Proposals won', unit: '%', about: 'typical win rate from proposal to closed deal for B2B professional or IT services' },
    { key: 'talk.share', sym: 'call.talk', label: 'Share of a call the seller talks', unit: '%', about: 'the talk-to-listen ratio of top-performing sales reps on discovery calls' },
  ];

  /* What the team itself already decided, by symptom. These rank above anything researched. */
  const HOUSE = [
    { sym: 'prospect.volume', rule: 'Add 50 new B2B partner prospects to the CRM each month.', by: 'B2B scorecard target' },
    { sym: 'connect.rate', rule: 'A request still pending after 45 days: move the person to Priority 9 or send it again.', by: 'Mack, Dec 2, 2026' },
    { sym: 'outreach.volume', rule: 'Follow up with 10 B2B partners every tracked day.', by: 'The 90-day sheet' },
    { sym: 'outreach.cadence', rule: 'Touch every partner at least every 20 days.', by: 'Mack, Dec 8, 2026' },
    { sym: 'outreach.cadence', rule: 'Connected at Priority 3 with no reply for 45 days: move to Priority 9.', by: 'Sales Engine call, Dec 9, 2026' },
    { sym: 'reply.rate', rule: 'Start 2 new two-way conversations every tracked day.', by: 'Mack, Dec 1, 2026' },
    { sym: 'reply.speed', rule: 'A reply moves a Priority 3 partner to Priority 1, and a reply owed comes before any new outreach.', by: 'Sales Engine call, Dec 9, 2026' },
    { sym: 'meeting.volume', rule: 'Hold 3 partner meetings every weekday, 15 a week.', by: 'Hemang, Nov 3, 2026' },
    { sym: 'meeting.next', rule: 'After a meeting with a partner who is still moving, open their Referral Partner deal.', by: 'SOP 002' },
    { sym: 'partner.sign', rule: 'Chase a signature once an agreement has been out for 5 weekdays.', by: 'Founder Network Today rule' },
    { sym: 'partner.activate', rule: 'A signed partner with no introduction yet: activate them. One with an introduction: thank them and ask again.', by: 'Hemang, Dec 7, 2026' },
    { sym: 'network.reactivate', rule: 'Contact a Priority 1 person every 30 days, Priority 3 every 60, Priority 5 every 90.', by: 'Founder Network cadence' },
    { sym: 'qualify', rule: 'A need someone voiced with no open deal behind it gets a deal at stage Identify.', by: 'Hemang, Dec 7, 2026' },
    { sym: 'proposal.stall', rule: 'An open deal not updated in 14 days is stale: update it or say why it is waiting.', by: 'Deals tab rule' },
    { sym: 'pipeline.hygiene', rule: 'Every open client deal carries an Amount and a Next Step in the CRM.', by: 'Deals tab rule' },
    { sym: 'collect', rule: 'Invoices go out on the 1st of the month; finished work moves to Work completed, then Amount settled.', by: 'Mack, Dec 7, 2026' },
  ];

  /* ---------- the researched library ---------- */
  const norm = (v) => str(v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (err) { return ''; } };
  const tidy = (t, n) => str(t).replace(/\s*[—–]\s*/g, ', ').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  /* A quoted span longer than a short phrase means the model copied a passage: the entry is dropped, never shown. */
  const longQuote = (t) => (str(t).match(/["“][^"”]{20,}["”]/g) || []).some((q) => q.trim().split(/\s+/).length > SET.quoteWords);
  /* ---------- which sources are kept (Hemang, Dec 16, 2026) ----------
     The first real run kept any page the search returned, and most of what came back was sales-tool vendors' and
     agencies' own blogs and other people's summaries of a practitioner's book. From rule 2 a point is kept only from
       pub       an established business publication,
       research  an advisory or research firm, a journal or a university,
       trainer   a long-established sales training firm's own site,
       own       a named practitioner's own page: their site, their channel or their profile;
     and an outside figure only from the first three, or from
       vstudy    one of a few large vendors' own published studies, shown as that.
     Everything here is a host or an address, so the rule can be checked by reading a link. `own` needs two things to
     agree: the model says the page is that person's own, and the address carries the person's name or is listed for
     them. A vendor's or agency's blog, a summary site and a forum are on no list, so they are dropped. */
  const PUBLICATIONS = ['hbr.org', 'sloanreview.mit.edu', 'forbes.com', 'inc.com', 'entrepreneur.com', 'fastcompany.com', 'fortune.com',
    'wsj.com', 'ft.com', 'economist.com', 'bloomberg.com', 'nytimes.com', 'strategy-business.com'];
  const RESEARCH = ['mckinsey.com', 'bain.com', 'bcg.com', 'gartner.com', 'forrester.com', 'deloitte.com', 'pwc.com', 'kpmg.com', 'ey.com',
    'accenture.com', 'gallup.com', 'pewresearch.org', 'nber.org', 'ssrn.com', 'jstor.org', 'sciencedirect.com', 'journals.sagepub.com',
    'tandfonline.com', 'onlinelibrary.wiley.com', 'link.springer.com', 'emerald.com', 'pubsonline.informs.org', 'ama.org', 'salesmanagement.org'];
  const TRAINERS = ['sandler.com', 'rainsalestraining.com', 'richardson.com', 'challengerinc.com', 'kornferry.com', 'millerheimangroup.com',
    'huthwaiteinternational.com', 'corporatevisions.com', 'forcemanagement.com', 'winningbydesign.com', 'dalecarnegie.com'];
  const VENDOR_STUDIES = ['gong.io', 'hubspot.com', 'salesforce.com', 'business.linkedin.com'];
  /* A practitioner whose own site is not under their own name. Each was checked on the site itself (Dec 16, 2026). */
  const OWN_HOSTS = { 'acquisition.com': 'Alex Hormozi', 'blackswanltd.com': 'Chris Voss', 'thesalesblog.com': 'Anthony Iannarino', 'salesgravy.com': 'Jeb Blount' };
  const SRC_LABEL = { pub: 'publication', research: 'research', trainer: 'sales training firm', own: 'their own page', vstudy: 'a vendor’s own study' };
  const POINT_KINDS = ['pub', 'research', 'trainer', 'own'];
  const BENCH_KINDS = ['pub', 'research', 'trainer', 'vstudy'];
  const onList = (host, list) => list.some((d) => host === d || host.endsWith('.' + d));
  const ACADEMIC = /\.edu$|\.edu\.[a-z]{2}$|\.ac\.[a-z]{2}$/;
  /* Sponsored and pay-to-publish sections of a publication are not the publication's own reporting. */
  const PAID = /\/(councils?|brandvoice|sponsored|partner-content|paid-program|advertorial)\b|forbes[a-z]*council/i;
  /* What a link is, by its address alone: one of pub, research, trainer, vstudy, or '' when it is on no list. */
  function sourceKind(url) {
    const host = hostOf(url);
    if (!host || !/^https:\/\//i.test(str(url))) return '';
    if (onList(host, VENDOR_STUDIES)) return 'vstudy';
    if (onList(host, PUBLICATIONS)) return PAID.test(str(url)) ? '' : 'pub';
    if (onList(host, RESEARCH) || ACADEMIC.test(host)) return 'research';
    if (onList(host, TRAINERS)) return 'trainer';
    return '';
  }
  const letters = (v) => norm(v).replace(/[^a-z]/g, '');
  /* Words a person's name does not hold and a firm's name often does. A two-word firm on its own domain ("Outbound
     Republic" at outboundrepublic.com) would otherwise pass as a person on their own site. */
  const NOT_A_NAME = new Set(('sales selling seller sell solutions solution labs lab media studio studios agency agencies training trainer academy institute '
    + 'software systems system partners partner marketing digital growth outbound inbound profits profit pro hive republic appointments appointment '
    + 'blog team group inc llc ltd co company consulting consultants consultancy advisors advisory associates international global leads lead '
    + 'revenue pipeline b2b ai io hq app apps tech technology technologies data cloud works network club school university review reviews daily '
    + 'weekly podcast show summary summaries insights insight research strategy strategies coaching method framework playbook book books the and '
    + 'of for by at in on with modern automatic exceptional predictable').split(' '));
  /* A person's first and last name out of what the page calls them, or null when it does not read as one person:
     two or three plain words, none of them a firm's word. A note in brackets after the name is ignored. */
  function personOf(who) {
    const w = norm(str(who).replace(/\([^)]*\)/g, ' ')).split(' ').filter(Boolean);
    return w.length >= 2 && w.length <= 3 && w.every((x) => /^[a-z]+$/.test(x) && !NOT_A_NAME.has(x)) ? { first: w[0], last: w[w.length - 1] } : null;
  }
  /* The account a creator-platform address belongs to, in letters: a channel, a profile, a show. '' for anything else
     there (a video, an article about someone), because such an address does not say whose it is. */
  function handleOf(url) {
    let u = null; try { u = new URL(url); } catch (err) { return ''; }
    const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase(); const seg = u.pathname.split('/').filter(Boolean);
    let h = '';
    if (host === 'youtube.com') h = str(seg[0]).startsWith('@') ? seg[0] : (['c', 'user'].includes(seg[0]) ? seg[1] : '');
    else if (host === 'linkedin.com') h = ['in', 'posts'].includes(seg[0]) ? str(seg[1]).split('_')[0] : '';
    else if (host === 'x.com' || host === 'twitter.com') h = seg[0];
    else if (host === 'medium.com') h = str(seg[0]).startsWith('@') ? seg[0] : '';
    else if (host === 'podcasts.apple.com') { const i = seg.indexOf('podcast'); h = i >= 0 ? seg[i + 1] : ''; }
    return letters(h);
  }
  /* A long last name in the address is enough; a short one (Ross, Voss, Pink) is inside too many other words, so the
     first name has to be there as well. */
  const carries = (text, p) => Boolean(text) && text.includes(p.last) && (p.last.length >= 6 || text.includes(p.first));
  const listedOwn = (url, who) => { const p = personOf(who); const host = hostOf(url); return Boolean(p) && Object.keys(OWN_HOSTS).some((h) => onList(host, [h]) && personOf(OWN_HOSTS[h]).last === p.last); };
  /* Is this address that person's own page? Their own site (the name is in the host), a site listed for them, or their
     own account on a platform where people publish. */
  function ownPage(url, who) {
    const p = personOf(who); const host = hostOf(url);
    if (!p || !host || !/^https:\/\//i.test(str(url)) || sourceKind(url)) return false;
    return listedOwn(url, who) || carries(letters(host.replace(/\.[a-z]{2,}$/, '')), p) || carries(handleOf(url), p);
  }
  /* A row already in the library: kept as it is when it was checked under this rule, otherwise judged again by its
     address alone (a row from before the rule has no word from the model on whose page it is). */
  function keepStored(e) {
    if (!e || !e.src || !e.src.url || (e.kind !== 'principle' && e.kind !== 'bench')) return null;
    const ok = e.kind === 'bench' ? BENCH_KINDS : POINT_KINDS;
    if (Number(e.rv) >= SET.srcRule && ok.includes(e.src.kind)) return e;
    const k = sourceKind(e.src.url) || (e.kind === 'principle' && listedOwn(e.src.url, e.who) ? 'own' : '');
    return ok.includes(k) ? Object.assign({}, e, { named: Boolean(e.named) || k === 'own', src: Object.assign({}, e.src, { kind: k }), rv: SET.srcRule }) : null;
  }

  /* Whose voice a point is: the person for their own page, else the site, a listed site with its subdomains as one.
     The first real run under the source rule took 23 of its 29 points from two people's sites (Dec 16, 2026), so no
     one voice may fill a weak point. */
  const LISTED = [PUBLICATIONS, RESEARCH, TRAINERS, VENDOR_STUDIES, Object.keys(OWN_HOSTS)].flat();
  function voiceOf(e) {
    const src = (e && e.src) || {}; const host = str(src.host) || hostOf(src.url);
    if (src.kind === 'own') { const p = personOf(e.who); return 'p:' + (p ? p.first + p.last : letters(e.who) || host); }
    return 'h:' + (LISTED.find((d) => onList(host, [d])) || host);
  }
  /* Keep the first `n` points of each voice for each weak point, in the order given. Outside figures pass through. */
  function capVoices(list, n) {
    const seen = new Map();
    return (list || []).filter((e) => {
      if (!e || e.kind !== 'principle') return Boolean(e);
      const k = e.sym + '|' + voiceOf(e); const c = seen.get(k) || 0;
      if (c >= n) return false;
      seen.set(k, c + 1); return true;
    });
  }
  const newestFirst = (a, b) => str(b.last).localeCompare(str(a.last)) || str(a.seen).localeCompare(str(b.seen));
  /* The library as the page shows it: every row through the source rule again, then the newest SET.perVoice a voice. */
  function shownLibrary(rows) {
    return capVoices((rows || []).map(keepStored).filter(Boolean).sort(newestFirst), SET.perVoice);
  }

  /* How many days since a weak point was last researched under the current source rule and the current way of
     asking; Infinity when it never was, so a topic researched under an older one is due again at once. */
  function researchAge(symRow, today) {
    const current = symRow && symRow.last && Number(symRow.rv || 1) >= SET.srcRule && Number(symRow.av || 1) >= SET.askRule;
    return current ? daysBetween(symRow.last, today) : Infinity;
  }
  /* The weak points that are due, in the order to take them: one never researched at all first, then one last
     researched under an older rule (the longest ago first), then the rest, the longest ago first. The second real
     run took the same ten topics as the first because every topic was equally due and the list's order decided. */
  function researchOrder(symptoms, symRows, today, every) {
    const row = (s) => (symRows instanceof Map ? symRows.get(s.key) : (symRows || {})[s.key]) || null;
    const rank = (s) => { const r = row(s); return !r || !r.last ? 0 : researchAge(r, today) === Infinity ? 1 : 2; };
    return (symptoms || []).map((s, i) => ({ s, i, rank: rank(s), last: str((row(s) || {}).last) }))
      .filter((x) => researchAge(row(x.s), today) >= every)
      .sort((a, b) => a.rank - b.rank || a.last.localeCompare(b.last) || a.i - b.i)
      .map((x) => x.s);
  }

  /* raw: what the model returned for one principle; results: Map of url → title, exactly as the search returned them.
     Kept only when its source is one of those results and is a kind of source the rule above keeps. The person's name
     shows only when the source itself carries it. */
  function cleanPrinciple(raw, results, sym, today) {
    if (!raw || !SYM.has(sym)) return null;
    const url = str(raw.url).trim();
    if (!url || !results || !results.has(url)) return null;
    const host = hostOf(url);
    if (!host || !/^https:\/\//i.test(url)) return null;
    const idea = tidy(raw.idea, 320); const how = tidy(raw.how, 260);
    if (idea.length < 20 || longQuote(raw.idea) || longQuote(raw.how)) return null;
    const title = tidy(results.get(url), 140) || host;
    const who = tidy(raw.who, 60).replace(/[<>]/g, '');
    const last = norm(who).split(' ').filter((w) => w.length > 2).pop() || '';
    const kind = sourceKind(url) || (str(raw.kind) === 'own' && raw.person === true && ownPage(url, who) ? 'own' : '');
    if (!POINT_KINDS.includes(kind)) return null;
    const named = kind === 'own' || (Boolean(last) && (norm(title).includes(last) || host.replace(/[^a-z]/g, '').includes(last)));
    const fits = ['b2b', 'partner', 'general'].includes(raw.fits) ? raw.fits : 'general';
    return { kind: 'principle', sym, who, named, idea, how, fits, src: { title, url, host, kind }, seen: today, last: today, by: 'research', rv: SET.srcRule };
  }
  function cleanBench(raw, results, metric, today) {
    const b = BENCH.find((x) => x.key === metric);
    if (!raw || !b) return null;
    const url = str(raw.url).trim();
    if (!url || !results || !results.has(url) || !/^https:\/\//i.test(url)) return null;
    const low = Number(raw.low); const high = Number(raw.high);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low < 0 || high < low || high > 100) return null;
    const kind = sourceKind(url);
    if (!BENCH_KINDS.includes(kind)) return null;
    return { kind: 'bench', metric, sym: b.sym, label: b.label, unit: b.unit, low, high, note: tidy(raw.note, 160), src: { title: tidy(results.get(url), 140) || hostOf(url), url, host: hostOf(url), kind }, seen: today, last: today, by: 'research', rv: SET.srcRule };
  }
  /* Join this week's finds with what the library already held. The same source for the same symptom is one entry,
     its `last` moved to today; the newest SET.perSym per symptom are kept, no more than SET.perVoice of them from one
     person or site, and one outside figure per measure. What the library held is put through the source rule again
     first, so a row from before the rule leaves when it fails. */
  function mergeLibrary(old, fresh) {
    const key = (e) => (e.kind === 'bench' ? 'b|' + e.metric : 'p|' + e.sym + '|' + (e.src && e.src.url));
    const by = new Map();
    (old || []).map(keepStored).filter(Boolean).forEach((e) => by.set(key(e), e));
    (fresh || []).forEach((e) => { const k = key(e); const was = by.get(k); by.set(k, was && e.kind === 'principle' ? Object.assign({}, e, { seen: was.seen || e.seen }) : e); });
    const out = []; const count = new Map();
    capVoices([...by.values()].sort(newestFirst), SET.perVoice).forEach((e) => {
      if (e.kind === 'bench') { out.push(e); return; }
      const n = count.get(e.sym) || 0;
      if (n >= SET.perSym) return;
      count.set(e.sym, n + 1); out.push(e);
    });
    return out;
  }
  /* What to show for one symptom: the team's own rules first, then what was researched, the ones that fit a partner
     or B2B sale before the general ones, named sources before unnamed, newest first. */
  function playsFor(sym, library) {
    const house = HOUSE.filter((h) => h.sym === sym);
    const fit = { partner: 0, b2b: 1, general: 2 };
    const taught = (library || []).filter((e) => e && e.kind === 'principle' && e.sym === sym)
      .sort((a, b) => (fit[a.fits] ?? 2) - (fit[b.fits] ?? 2) || Number(b.named) - Number(a.named) || str(b.last).localeCompare(str(a.last)));
    const bench = (library || []).filter((e) => e && e.kind === 'bench' && e.sym === sym);
    return { sym, label: SYM.has(sym) ? SYM.get(sym).label : sym, house, taught, bench };
  }

  /* ---------- recorded calls ----------
     The model reads a transcript and answers six yes-or-no questions, each with the sentence that shows it. The
     sentence has to be in the transcript, on the side it claims, or the item is not judged. Two more items are counted
     here from the transcript itself. The score is the share of judged items that were met, out of 10. */
  const RUBRIC = [
    { key: 'opened', sym: 'call.open', label: 'Opened on their situation before ours', side: 'us', by: 'model' },
    { key: 'problem', sym: 'discovery.depth', label: 'They named a problem or need in their own words', side: 'them', by: 'model' },
    { key: 'impact', sym: 'discovery.depth', label: 'We learned what it costs, by when, or who decides', side: 'any', by: 'model' },
    { key: 'talk', sym: 'call.talk', label: 'We talked for less than ' + Math.round(SET.talkMax * 100) + '% of the call', by: 'count' },
    { key: 'questions', sym: 'call.talk', label: 'We asked enough questions', by: 'count' },
    { key: 'ask', sym: 'call.ask', label: 'We made a clear ask', side: 'us', by: 'model' },
    { key: 'next', sym: 'meeting.next', label: 'A next step with a day was agreed', side: 'any', by: 'model' },
    { key: 'objection', sym: 'objection', label: 'A hesitation they raised was answered', side: 'us', by: 'model', optional: true },
  ];
  const SALES_KINDS = ['discovery', 'partner', 'follow_up', 'proposal', 'closing'];
  const CALL_KINDS = SALES_KINDS.concat(['delivery', 'internal', 'other']);
  const KIND_LABEL = { discovery: 'Discovery call', partner: 'Partner call', follow_up: 'Follow-up call', proposal: 'Proposal call', closing: 'Closing call', delivery: 'Delivery call', internal: 'Internal call', other: 'Other call' };

  /* Speaker turns out of a transcript. Lines read `Name: words`, with or without a time in front. When too few lines
     read that way the transcript has no usable speaker labels, and nothing that depends on who spoke is judged. */
  function parseTranscript(text, ourNames) {
    const ours = new Set((ourNames || []).map((n) => norm(n).split(' ')[0]).filter(Boolean));
    const lines = str(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const turns = []; let hit = 0;
    const re = /^(?:[[(]?\d{1,2}:\d{2}(?::\d{2})?[\])]?\s*[-–]?\s*)?([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'’ -]{0,38}?)\s*(?:[[(]\d{1,2}:\d{2}(?::\d{2})?[\])])?\s*:\s+(\S.*)$/;
    lines.forEach((l) => {
      const m = re.exec(l);
      if (m && m[1].trim().split(/\s+/).length <= 4) { hit += 1; turns.push({ who: m[1].trim(), text: m[2] }); } else if (turns.length) turns[turns.length - 1].text += ' ' + l;
    });
    const speakers = [...new Set(turns.map((t) => norm(t.who)))];
    const readable = lines.length >= 6 && hit / lines.length >= 0.5 && speakers.length >= 2;
    if (!readable) return { readable: false, turns: [], speakers: [], ours: 0, theirs: 0, share: null, questions: null, led: null };
    let us = 0; let them = 0; let q = 0; const words = new Map();
    turns.forEach((t) => {
      t.ours = ours.has(norm(t.who).split(' ')[0]);
      const n = t.text.split(/\s+/).filter(Boolean).length;
      if (t.ours) { us += n; q += (t.text.match(/\?/g) || []).length; words.set(t.who, (words.get(t.who) || 0) + n); } else them += n;
    });
    const anyOurs = turns.some((t) => t.ours);
    const led = [...words.entries()].sort((a, b) => b[1] - a[1])[0];
    return { readable: true, turns, speakers, ours: us, theirs: them, share: anyOurs && us + them > 0 ? us / (us + them) : null, questions: anyOurs ? q : null, led: led ? led[0] : null };
  }
  /* How many questions a call of this length should hold from our side. */
  const questionsWanted = (mins) => Math.max(5, Math.round((Number(mins) || 30) / 5));

  /* answer: what the model returned; transcript: the text it read; t: parseTranscript() of it; mins: call length. */
  function scoreCall(answer, transcript, t, mins) {
    const a = answer && typeof answer === 'object' ? answer : {};
    const kind = CALL_KINDS.includes(a.kind) ? a.kind : 'other';
    const all = norm(transcript);
    /* sides are told apart only when the transcript names its speakers and both sides spoke */
    const sided = Boolean(t && t.readable && t.turns.some((x) => x.ours) && t.turns.some((x) => !x.ours));
    const side = { us: sided ? norm(t.turns.filter((x) => x.ours).map((x) => x.text).join(' \n ')) : all, them: sided ? norm(t.turns.filter((x) => !x.ours).map((x) => x.text).join(' \n ')) : all, any: all };
    const items = {};
    RUBRIC.forEach((r) => {
      if (r.by === 'count') {
        if (r.key === 'talk') items.talk = t && t.share != null ? { s: t.share <= SET.talkMax ? 'yes' : 'no', value: Math.round(t.share * 100) } : { s: 'unknown' };
        else items.questions = t && t.questions != null ? { s: t.questions >= questionsWanted(mins) ? 'yes' : 'no', value: t.questions, want: questionsWanted(mins) } : { s: 'unknown' };
        return;
      }
      const x = (a.items || {})[r.key] || {};
      if (r.optional && x.raised !== true) { items[r.key] = { s: 'na' }; return; }
      if (x.met !== true) { items[r.key] = { s: 'no' }; return; }
      const quote = tidy(str(x.quote).replace(/^["“'‘]+|["”'’]+$/g, ''), 240);
      const q = norm(quote);
      /* said yes: the sentence must be there, on the side it belongs to */
      items[r.key] = q.length >= 8 && side[r.side || 'any'].includes(q) ? { s: 'yes', quote } : { s: 'unknown' };
    });
    const sales = SALES_KINDS.includes(kind);
    const judged = RUBRIC.filter((r) => items[r.key].s === 'yes' || items[r.key].s === 'no');
    const met = judged.filter((r) => items[r.key].s === 'yes').length;
    return {
      kind, sales, items,
      of: sales ? judged.length : 0, met: sales ? met : 0,
      score: sales && judged.length >= 4 ? Math.round((met / judged.length) * 100) / 10 : null,
      best: tidy(a.best, 160), fix: tidy(a.fix, 160),
    };
  }
  /* Across the sales calls of the last SET.callDays days: how often each rubric item was met, weakest first. */
  function callPatterns(calls, today) {
    const from = addDays(today, -SET.callDays);
    const rows = (calls || []).filter((c) => c && c.kind_row === 'call' && c.sales && str(c.day) >= from && str(c.day) <= today);
    const items = RUBRIC.map((r) => {
      const judged = rows.filter((c) => c.items && c.items[r.key] && (c.items[r.key].s === 'yes' || c.items[r.key].s === 'no'));
      const yes = judged.filter((c) => c.items[r.key].s === 'yes');
      return { key: r.key, sym: r.sym, label: r.label, of: judged.length, met: yes.length, pct: judged.length ? yes.length / judged.length : null, thin: judged.length < SET.callMin, missed: judged.filter((c) => c.items[r.key].s === 'no') };
    });
    const scored = rows.filter((c) => c.score != null);
    return {
      from, calls: rows, scored: scored.length, avg: scored.length ? Math.round(mean(scored.map((c) => c.score)) * 10) / 10 : null,
      items, weakest: items.filter((i) => !i.thin && i.pct != null).sort((a, b) => a.pct - b.pct)[0] || null,
    };
  }

  /* ---------- the three chains ----------
     Each builder takes plain rows the page already holds and returns the stages in order, the constraint and the
     places work is sitting. Nothing here reads the page, so the same numbers can be tested and handed to Ask Claude.
     An event is {day, id, name, account, owner}; a stage's `rows` are the events of its last judged weeks. */
  const CT_FMT = (() => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (err) { return null; } })();
  const ctDay = (t) => {
    const s = str(t);
    if (!s || t === 0) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    /* a time in milliseconds, as some lists keep it */
    const d = typeof t === 'number' || /^\d{11,}$/.test(s) ? new Date(Number(t)) : new Date(s);
    if (Number.isNaN(d.getTime()) || !CT_FMT) return s.slice(0, 10);
    return CT_FMT.format(d);
  };
  const sumN = (ws) => ws.reduce((t, w) => t + w.n, 0);
  const dayText = (day) => (day ? new Date(str(day).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const STATE = {
    met: 'On target', near: 'Close to target', short: 'Short of target', down: 'Falling', up: 'Rising', ok: 'Steady', thin: 'Too few to judge', none: 'No record yet', bare: 'No target set',
  };
  function flowStage(def, events, today, o) {
    const opt = o || {};
    const series = weekSeries(events, today, opt.since, null, opt.until);
    if (typeof opt.goal === 'function') series.forEach((w) => { w.goal = Number(opt.goal(w)) || 0; w.off = !w.current && !(w.goal > 0); });
    return Object.assign({ type: 'flow', series, ahead: opt.ahead == null ? null : opt.ahead, until: opt.until || null }, def, flowStatus(series, opt.goal == null ? null : opt.goal));
  }
  /* A count against a target for a whole period (the 2026 trackers, the 90-day sheet), with its weekly flow when the
     events are dated. With no target it falls back to the flow's own reading. */
  function paceStage(def, value, target, share, today, o) {
    const opt = o || {};
    const series = opt.events ? weekSeries(opt.events, today, opt.since) : null;
    const flow = series ? flowStatus(series, null) : null;
    const pace = paceStatus(value, target, share);
    const base = { type: 'pace', series, ahead: opt.ahead == null ? null : opt.ahead, period: opt.period || '', value, target: target > 0 ? target : null, expected: pace.expected, gap: pace.expected != null ? Math.max(0, pace.expected - value) : null, goalWeek: target > 0 && opt.weeks > 0 ? target / opt.weeks : null, recent: flow ? flow.recent : null, base: flow ? flow.base : null, trend: flow ? flow.trend : 'thin', avg: flow ? flow.avg : null, total: flow ? flow.total : value };
    return Object.assign(base, def, { state: target > 0 ? pace.state : flow ? flow.state : value > 0 ? 'bare' : 'none', att: target > 0 ? pace.att : null });
  }
  /* The rate from the stage named in `from`, over the finished weeks both stages cover. */
  function linkStages(stages) {
    const by = new Map(stages.map((s) => [s.key, s]));
    stages.forEach((s) => {
      const a = s.from && by.get(s.from);
      if (!a || !a.series || !s.series) return;
      const ok = (w) => !w.current && !w.before && !w.pending;
      const weeks = s.series.filter((w, i) => ok(w) && a.series[i] && ok(a.series[i])).map((w) => w.from);
      const pick = (ser) => sumN(ser.filter((w) => weeks.includes(w.from)));
      s.conv = Object.assign(rateOf(pick(s.series), pick(a.series)), { label: s.fromLabel || '', weeks: weeks.length });
    });
    return stages;
  }
  const chainOf = (key, label, stages, leaks, note) => {
    linkStages(stages);
    const c = constraintOf(stages);
    return { key, label, stages, constraint: c, leaks: (leaks || []).filter((l) => l && l.rows.length), note: note || '' };
  };
  const leak = (key, sym, label, rows, how) => ({ key, sym, label, rows: rows || [], how: how || '' });
  const yearShare = (today) => { const y = today.slice(0, 4); return Math.min(1, (daysBetween(y + '-01-01', today) + 1) / (daysBetween(y + '-01-01', y + '-12-31') + 1)); };

  /* B2B partners: from a new prospect to a client deal a partner referred. */
  function chainB2B(d) {
    const today = d.today;
    const who = d.who || (() => null);
    const tag = (id, extra) => { const z = (id != null && who(str(id))) || {}; return Object.assign({ id: id == null ? null : str(id), name: z.name || '', account: z.account || '', owner: z.owner || '' }, extra); };
    const people = (d.people || []).filter((p) => !p.dnc);
    const li = (d.li || []).filter((e) => e.field === 'LI_Connect');
    const requested = li.filter((e) => e.to === 'Requested').map((e) => tag(e.contact_id, { day: ctDay(e.at) }));
    const connected = li.filter((e) => e.to === 'Connected').map((e) => tag(e.contact_id, { day: ctDay(e.at) }));
    const added = (d.added || []).filter((r) => r.counted).map((r) => ({ id: str(r.id), name: r.name, account: r.account, owner: r.assigned || '', day: r.day }));
    const sp = d.spoke || null;
    const fill = (e) => { const z = (e.id && who(str(e.id))) || {}; return Object.assign({}, e, { account: e.account || z.account || '', owner: e.owner && e.owner !== 'Not assigned' ? e.owner : z.owner || '' }); };
    const followed = sp ? (sp.followed || []).map(fill) : [];
    const two = sp ? (sp.two || []).map(fill) : [];
    const tracked = (w) => { let n = 0; for (let x = w.from; x <= w.to; x = addDays(x, 1)) if (sp && sp.tracked(x)) n += 1; return n; };
    const held = (d.meetings || []).filter((m) => m.status === 'held').map((m) => { const p = (m.people || [])[0] || {}; return { id: p.id == null ? null : str(p.id), name: p.name || '', account: p.account || '', owner: p.assigned || '', day: m.day }; });
    const notHeld = (d.meetings || []).filter((m) => (m.status === 'cancelled' || m.status === 'unconfirmed') && m.day < today);
    const ref = (d.agreements || []).filter((a) => a.kind === 'Referral agreement');
    const agr = (a, day, detail) => tag(a.contact_id, { name: a.partner || '', account: a.account || '', day: ctDay(day), detail: detail || a.state });
    const sent = ref.filter((a) => a.sent).map((a) => agr(a, a.sent));
    const signedAll = ref.filter((a) => a.state === 'Signed');
    const signed = signedAll.filter((a) => a.completed).map((a) => agr(a, a.completed, 'Signed'));
    const rb = (d.rb || []).filter((x) => x.referred && !x.fn);
    const deal = (x, day) => ({ id: str(x.id), mod: 'Deals', name: x.deal, account: x.account || '', owner: '', day: ctDay(day), detail: 'Referred by ' + (x.by || x.by_account || 'a partner') + (x.amount > 0 ? '' : '; no Amount') });
    const deals = rb.filter((x) => x.created).map((x) => deal(x, x.created));
    const won = rb.filter((x) => x.status === 'won' && x.won_on).map((x) => deal(x, x.won_on));
    const lost = rb.filter((x) => x.status === 'lost');
    const openDeals = rb.filter((x) => x.status === 'open');
    const c90 = d.c90 || null;
    const tr = c90 && (c90.tracks || []).find((t) => t.key === 'ref');
    const win = c90 ? { share: c90.share, weeks: (c90.weekdaysTotal || 65) / 5, period: `the 90-day campaign (${dayText(c90.from)} to ${dayText(c90.to)})`, since: dayText(c90.from).replace(/, \d{4}$/, '') } : { share: null, weeks: null, period: '', since: '' };
    /* who is waiting in front of each stage */
    const from28 = addDays(today, -28);
    const wrote = new Set(followed.filter((e) => e.day >= from28 && e.id).map((e) => e.id));
    two.filter((e) => e.day >= from28 && e.id).forEach((e) => wrote.delete(e.id));
    const plan = d.plan || [];
    const toAsk = plan.filter((p) => p.group === 'ask' || p.group === 'again');
    const withAgreement = new Set(ref.map((a) => str(a.contact_id)));
    const metNoAgreement = plan.filter((p) => p.n >= 1 && !withAgreement.has(str(p.id)));
    const out = ref.filter((a) => a.state === 'Out for signature');
    /* who has referred anyone, whichever track the deal counts on: a signed partner who is also Founder Network puts
       their deals on that chain, and read as having referred nobody here (1 of 16 where it was 4, Dec 24, 2026) */
    const everyRef = (d.rb || []).filter((x) => x.referred);
    const referrers = new Set(everyRef.map((x) => str(x.by_id)).filter((x) => x && x !== 'null'));
    const refAccounts = new Set(everyRef.map((x) => str(x.by_account_id)).filter((x) => x && x !== 'null'));
    const idle = signedAll.filter((a) => !(a.contact_id && referrers.has(str(a.contact_id))) && !(a.account_id && refAccounts.has(str(a.account_id))));
    const stages = [
      flowStage({ key: 'added', label: 'Prospects added', unit: 'people', sym: 'prospect.volume', how: 'New B2B partner prospects added to the CRM that count toward the monthly 50.', goalText: '50 a month' }, added, today, { goal: (50 * 12) / 52 }),
      flowStage({ key: 'requested', label: 'Requests sent', unit: 'people', sym: 'outreach.volume', how: 'Connection requests sent, from the day LI Connect became Requested.', aheadWhat: 'partners at Priority 3 or 5 with no request yet' }, requested, today, { ahead: people.filter((p) => !p.connected && p.li !== 'Requested' && (p.priority === '3' || p.priority === '5')).length }),
      flowStage({ key: 'connected', label: 'Connected', unit: 'people', sym: 'connect.rate', from: 'requested', fromLabel: 'requests sent in the same weeks', bench: 'connect.accept', how: 'Requests accepted, from the day LI Connect became Connected.', aheadWhat: 'requests still pending' }, connected, today, { ahead: people.filter((p) => p.li === 'Requested').length }),
      flowStage({ key: 'followed', label: 'Followed up', unit: 'person-days', sym: 'outreach.volume', sym2: 'outreach.cadence', how: 'B2B partners our side wrote to, once per person per day, as on Who we spoke with.', goalText: '10 a tracked day', aheadWhat: 'connected partners' }, followed, today, { goal: sp ? (w) => sp.goals.follow * tracked(w) : null, since: sp && sp.since, until: sp && sp.coveredTo, ahead: people.filter((p) => p.connected).length }),
      flowStage({ key: 'twoway', label: 'New two-way', unit: 'people', sym: 'reply.rate', sym2: 'reply.speed', from: 'followed', fromLabel: 'follow-ups in the same weeks', bench: 'reply.rate', how: 'People who wrote back for the first time after our side wrote, as on Who we spoke with.', goalText: '2 a tracked day', aheadWhat: 'people written to in the last 28 days with no answer yet' }, two, today, { goal: sp ? (w) => sp.goals.two * tracked(w) : null, since: sp && sp.twoFrom, until: sp && sp.coveredTo, ahead: wrote.size }),
      flowStage({ key: 'met', label: 'Meetings held', unit: 'meetings', sym: 'meeting.volume', sym2: 'meeting.noshow', bench: 'meeting.show', how: 'Meetings held with partners at Priority 1 or 99, one per person per day, from every source the dashboard reads.', goalText: '3 a weekday', aheadWhat: 'Priority 1 partners with no meeting booked' }, held, today, { goal: sp ? (w) => 3 * tracked(w) : 15, since: d.meetingsFrom || null, ahead: toAsk.length }),
      flowStage({ key: 'sent', label: 'Agreements sent', unit: 'agreements', sym: 'meeting.next', how: 'Referral agreements sent for signature, by the day each was sent.', aheadWhat: 'partners met with no agreement on record' }, sent, today, { ahead: metNoAgreement.length }),
      flowStage({ key: 'signed', label: 'Partners signed', unit: 'partners', sym: 'partner.sign', from: 'sent', fromLabel: 'agreements sent in the same weeks', how: 'Referral agreements signed, by the day each was completed.', aheadWhat: 'agreements out for signature' }, signed, today, { ahead: out.length }),
      paceStage({ key: 'deals', label: 'Referred deals', unit: 'deals', sym: 'partner.activate', sym2: 'intro.ask', bench: 'partner.active', how: 'Client deals a partner referred, created in the 90-day campaign. A deal referred by someone in the Founder Network counts on that chain, as on the 90-day card.', aheadWhat: 'signed partners', goalText: tr && tr.target.logged ? `${tr.target.logged} in the campaign` : '', since: win.since, ever: deals.length }, tr ? tr.logged : deals.length, tr ? tr.target.logged : null, win.share, today, { events: deals, weeks: win.weeks, period: win.period, ahead: signedAll.length }),
      paceStage({ key: 'won', label: 'Deals closed', unit: 'deals', sym: 'close.rate', sym2: 'proposal.stall', bench: 'close.win', how: 'Referred client deals that entered Closed in the 90-day campaign.', aheadWhat: 'open referred deals', goalText: tr && tr.target.closed ? `${tr.target.closed} in the campaign` : '', since: win.since, ever: won.length }, tr ? tr.closed : won.length, tr ? tr.target.closed : null, win.share, today, { events: won, weeks: win.weeks, period: win.period, ahead: openDeals.length }),
    ];
    const by = new Map(stages.map((s) => [s.key, s]));
    const heldN = held.filter((e) => e.day >= addDays(today, -56)).length; const missN = notHeld.filter((m) => m.day >= addDays(today, -56)).length;
    by.get('met').ours = Object.assign(rateOf(heldN, heldN + missN), { label: 'meetings on the calendar in the last 8 weeks, held' });
    by.get('deals').ours = Object.assign(rateOf(signedAll.length - idle.length, signedAll.length), { label: 'signed partners with a client deal referred' });
    by.get('won').ours = Object.assign(rateOf(rb.filter((x) => x.status === 'won').length, rb.filter((x) => x.status === 'won').length + lost.length), { label: 'referred deals that have ended, won' });
    const fl = d.follow || [];
    const person = (p, detail, day) => ({ id: str(p.id), name: p.name, account: p.account || '', owner: p.owner || p.assigned || '', detail, day: day || '' });
    const leaks = [
      leak('reply', 'reply.speed', 'Replies waiting on us', fl.filter((p) => p.band === 'Reply owed').map((p) => { const m = (p.reply && p.reply.msg) || { t: p.lastTheirs, label: p.theirsLabel }; return person(p, 'They wrote' + (m.label ? ' on ' + m.label : ''), ctDay(m.t)); }), 'Partners at Priority 1, 3 or 99 whose latest message that asks for something has no answer on any channel, no call and no meeting after it.'),
      leak('never', 'outreach.volume', 'Never written to', fl.filter((p) => !p.lastOurs && p.band !== 'Hold').map((p) => person(p, 'Nothing from us on any channel the dashboard reads')), 'Partners at Priority 1, 3 or 99 our side has never written to.'),
      leak('again', 'meeting.next', 'Met, nothing booked since', plan.filter((p) => p.group === 'again').map((p) => person(p, `Last met ${p.since} days ago`, p.last)), 'Priority 1 partners last met 30 or more days ago with no meeting booked.'),
      leak('out', 'partner.sign', 'Agreements out for signature', out.map((a) => agr(a, a.sent, a.days_left != null ? (a.days_left < 0 ? `Deadline passed ${-a.days_left} days ago` : `${a.days_left} days to the deadline`) : 'Out for signature')), 'Referral agreements sent and not signed yet.'),
      leak('expired', 'partner.sign', 'Agreements expired, not sent again', ref.filter((a) => a.state === 'Expired, not re-sent').map((a) => agr(a, a.sent, 'Expired or declined')), 'The newest copy expired or was declined and no newer one went out.'),
      leak('idle', 'partner.activate', 'Signed partners with no referral', idle.map((a) => agr(a, a.completed || a.sent, 'Signed, no client deal referred')), 'Signed referral partners with no client deal recorded as referred by them or their company.'),
      leak('stalled', 'proposal.stall', 'Referred deals not updated in 14 days', openDeals.filter((x) => x.modified && daysBetween(ctDay(x.modified), today) >= 14).map((x) => Object.assign(deal(x, x.modified), { detail: `${x.stage}; last updated ${daysBetween(ctDay(x.modified), today)} days ago` })), 'Open client deals a partner referred, with no change in the CRM for 14 days or more.'),
      leak('noamount', 'pipeline.hygiene', 'Referred deals with no Amount', openDeals.filter((x) => !(x.amount > 0)).map((x) => Object.assign(deal(x, x.created), { detail: x.stage })), 'Open client deals a partner referred that carry no Amount in the CRM.'),
    ];
    return chainOf('b2b', 'B2B partners', stages, leaks, sp ? '' : 'The follow-up log has not loaded, so Followed up and New two-way read empty.');
  }

  /* Founder Network: people the core team vouches for, from a message to a client deal. */
  function chainFN(d) {
    const today = d.today;
    const fn = d.fn || { rows: [], goals: {}, lists: {}, stages: {} };
    const rows = fn.rows || [];
    const g = fn.goals || {};
    const ev = (r, day, detail) => ({ id: str(r.id), name: r.name, account: r.company || '', owner: r.owner || '', day, detail: detail || '' });
    /* one per person per week, as Founder Network Today counts its weeks */
    const perWeek = (pick) => { const out = []; rows.forEach((r) => { const seen = new Set(); (r.touches || []).filter(pick).map((x) => x.day).filter(Boolean).sort().forEach((day) => { const k = mondayOf(day); if (!seen.has(k)) { seen.add(k); out.push(ev(r, day)); } }); }); return out; };
    const touched = perWeek((x) => x.dir !== 'in');
    const twoWay = perWeek((x) => x.dir !== 'out');
    const met = rows.flatMap((r) => (r.meetDays || []).map((day) => ev(r, day)));
    const intros = rows.flatMap((r) => (r.intros || []).filter((i) => i.day).map((i) => ev(r, i.day, i.name ? (i.referred ? 'Referred ' : 'Introduced ') + i.name : 'Introduction')));
    const rb = (d.rb || []).filter((x) => x.fn);
    const deal = (x, day) => ({ id: str(x.id), mod: 'Deals', name: x.deal, account: x.account || '', owner: '', day: ctDay(day), detail: 'Referred by ' + (x.by || 'a Founder Network contact') + (x.amount > 0 ? '' : '; no Amount') });
    const deals = rb.filter((x) => x.created).map((x) => deal(x, x.created));
    const won = rb.filter((x) => x.status === 'won' && x.won_on).map((x) => deal(x, x.won_on));
    const openDeals = rb.filter((x) => x.status === 'open');
    const c90 = d.c90 || null;
    const tr = c90 && (c90.tracks || []).find((t) => t.key === 'fn');
    const win = c90 ? { share: c90.share, weeks: (c90.weekdaysTotal || 65) / 5, period: `the 90-day campaign (${dayText(c90.from)} to ${dayText(c90.to)})`, since: dayText(c90.from).replace(/, \d{4}$/, '') } : { share: null, weeks: null, period: '', since: '' };
    const from28 = addDays(today, -28);
    const waiting = rows.filter((r) => { const o = (r.touches || []).filter((x) => x.dir !== 'in' && x.day >= from28).map((x) => x.day).sort().pop(); return o && !(r.touches || []).some((x) => x.dir !== 'out' && x.day >= o); });
    const st = fn.stages || {};
    const L = fn.lists || {};
    const stages = [
      flowStage({ key: 'touched', label: 'People written to', unit: 'people', sym: 'network.reactivate', sym2: 'outreach.volume', how: 'Founder Network people our side wrote to or spoke with that week, each counted once a week.', aheadWhat: 'people in the Founder Network', goalText: g.touched ? `${g.touched} a week` : '' }, touched, today, { goal: g.touched || null, ahead: rows.length }),
      flowStage({ key: 'twoway', label: 'Two-way', unit: 'people', sym: 'reply.rate', sym2: 'reply.speed', from: 'touched', fromLabel: 'people written to in the same weeks', bench: 'reply.rate', how: 'People who wrote to us or spoke with us that week, each counted once a week.', aheadWhat: 'people written to in the last 28 days with no answer yet', goalText: g.twoWay ? `${g.twoWay} a week` : '' }, twoWay, today, { goal: g.twoWay || null, ahead: waiting.length }),
      flowStage({ key: 'met', label: 'Meetings held', unit: 'meetings', sym: 'meeting.volume', how: 'Days a meeting or a recorded call was held with someone in the Founder Network.', aheadWhat: 'people in a two-way conversation who have not met us', goalText: g.meetings ? `${g.meetings} a week` : '' }, met, today, { goal: g.meetings || null, ahead: st['Two-way'] == null ? null : st['Two-way'] }),
      flowStage({ key: 'intros', label: 'Introductions', unit: 'introductions', sym: 'intro.ask', how: 'People a Founder Network contact introduced us to, by the day the CRM first held them.', aheadWhat: 'people who have met us', goalText: g.intros ? `${g.intros} a week` : '' }, intros, today, { goal: g.intros || null, ahead: st.Met == null ? null : st.Met }),
      paceStage({ key: 'deals', label: 'Client deals', unit: 'deals', sym: 'qualify', how: 'Client deals referred by someone in the Founder Network, created in the 90-day campaign.', aheadWhat: 'people who have met us or voiced a need', goalText: tr && tr.target.logged ? `${tr.target.logged} in the campaign` : '', since: win.since, ever: deals.length }, tr ? tr.logged : deals.length, tr ? tr.target.logged : null, win.share, today, { events: deals, weeks: win.weeks, period: win.period, ahead: (L.needs || []).length + (st.Met || 0) }),
      paceStage({ key: 'won', label: 'Deals closed', unit: 'deals', sym: 'close.rate', sym2: 'proposal.stall', bench: 'close.win', how: 'Founder Network client deals that entered Closed in the 90-day campaign.', aheadWhat: 'open Founder Network deals', goalText: tr && tr.target.closed ? `${tr.target.closed} in the campaign` : '', since: win.since, ever: won.length }, tr ? tr.closed : won.length, tr ? tr.target.closed : null, win.share, today, { events: won, weeks: win.weeks, period: win.period, ahead: openDeals.length }),
    ];
    const leaks = [
      leak('owe', 'reply.speed', 'Replies and steps we owe', L.owe, 'What Founder Network Today lists under We owe.'),
      leak('missed', 'network.reactivate', 'Past their contact window', L.missed, 'People spoken with in the last year who are past the cadence for their Priority.'),
      leak('needs', 'qualify', 'Needs voiced with no deal', L.needs, 'A need someone voiced or implied in the last 90 days with no open deal behind it.'),
      leak('out', 'partner.sign', 'Agreements out for signature', L.out, 'Agreements sent and not signed yet.'),
      leak('idle', 'partner.activate', 'Signed, no introduction yet', L.idle, 'Signed partners in the Founder Network with no introduction on record.'),
      leak('stalled', 'proposal.stall', 'Deals not updated in 14 days', openDeals.filter((x) => x.modified && daysBetween(ctDay(x.modified), today) >= 14).map((x) => Object.assign(deal(x, x.modified), { detail: `${x.stage}; last updated ${daysBetween(ctDay(x.modified), today)} days ago` })), 'Open Founder Network client deals with no change in the CRM for 14 days or more.'),
    ];
    return chainOf('fn', 'Founder Network', stages, leaks, fn.partial ? 'The full conversation history is still loading, so replies by email may be missing.' : '');
  }

  /* ICP prospecting: target accounts and their executives, against its targets for the period they run (d.period, the
     page's own campaign dates; the calendar year when the page gives none). */
  function chainICP(d) {
    const today = d.today;
    const f = new Map((d.funnel || []).filter((r) => r.campaign === 'icp').map((r) => [r.step, r]));
    const v = (k) => (f.get(k) ? Number(f.get(k).value) || 0 : 0);
    const t = (k) => (f.get(k) ? f.get(k).target : null);
    const pd = d.period || null;
    const share = pd ? pd.share : yearShare(today);
    const period = pd ? pd.label : 'the ' + today.slice(0, 4) + ' tracker';
    const people = d.people || [];
    const ev = (p, day, detail) => ({ id: str(p.id), name: p.name, account: p.account || '', owner: '', day: day || '', detail: detail || '' });
    const meetings = (d.meetings || []).filter((m) => m.when).map((m) => ({ id: m.contact_id == null ? null : str(m.contact_id), name: m.contact || '', account: m.account || '', owner: '', day: ctDay(m.when), detail: m.seen ? 'Seen in ' + m.seen : m.title || '' }));
    const dl = d.deals || [];
    const deal = (x, day) => ({ id: str(x.id), mod: 'Deals', name: x.deal, account: x.account || '', owner: '', day: ctDay(day), detail: x.stage + (x.amount > 0 ? '' : '; no Amount') });
    const open = dl.filter((x) => x.open);
    const P = (key, label, sym, how, step, o) => paceStage({ key, label, unit: o.unit || 'people', sym, sym2: o.sym2, bench: o.bench, how, aheadWhat: o.what || '', goalText: t(step) ? `${Number(t(step)).toLocaleString('en-US')} ${pd ? pd.by : 'in ' + today.slice(0, 4)}` : '' }, v(step), t(step), share, today, { weeks: pd ? pd.weeks : 52, period, events: o.events, ahead: o.ahead });
    const stages = [
      P('accounts', 'Target accounts', 'prospect.volume', 'Accounts tagged for ICP prospecting in the CRM.', 'accounts', { unit: 'accounts' }),
      P('contacts', 'Executives found', 'account.coverage', 'Contacts at those accounts tagged for the campaign.', 'total', { ahead: v('accounts'), what: 'target accounts' }),
      P('connected', 'Connected', 'connect.rate', 'Executives connected on LinkedIn.', 'connected', { bench: 'connect.accept', ahead: Math.max(0, v('total') - v('connected')), what: 'executives not connected yet' }),
      P('meetings', 'Meetings', 'meeting.volume', 'Meetings held with ICP executives, one per person per day, from the CRM, the team calendars and recorded calls.', 'meetings', { unit: 'meetings', events: meetings, ahead: Math.max(0, v('connected') - v('met1')), what: 'connected executives never met' }),
      P('met4', 'Met four times', 'meeting.next', 'Executives met four or more times.', 'met4', { ahead: Math.max(0, v('met1') - v('met4')), what: 'executives met fewer than four times' }),
      P('deals', 'Open deals', 'qualify', 'Open client deals from ICP prospecting.', 'deals', { unit: 'deals', events: dl.filter((x) => x.created).map((x) => deal(x, x.created)), ahead: v('met1'), what: 'executives met at least once' }),
      P('won', 'Deals closed', 'close.rate', 'ICP client deals at Closed.', 'won', { unit: 'deals', sym2: 'proposal.stall', bench: 'close.win', ahead: open.length, what: 'open ICP deals' }),
    ];
    const by = new Map(stages.map((s) => [s.key, s]));
    by.get('connected').ours = Object.assign(rateOf(v('connected'), v('invited')), { label: 'executives sent a request, connected' });
    const acc = d.accounts || [];
    const leaks = [
      leak('nevermet', 'meeting.volume', 'Connected, never met', people.filter((p) => p.li_status === 'Connected' && !(p.meetings > 0)).map((p) => ev(p, '', (p.title ? p.title + '; ' : '') + p.priority_label)), 'ICP executives connected on LinkedIn we have never met.'),
      leak('pending', 'connect.rate', 'Requests not accepted yet', people.filter((p) => p.li_status === 'Requested').map((p) => ev(p, '', (p.title ? p.title + '; ' : '') + p.priority_label)), 'ICP executives with a connection request still pending.'),
      leak('thin', 'account.coverage', 'Accounts with one contact or none', acc.filter((a) => (a.Count_of_associated_Contacts || 0) <= 1).map((a) => ({ id: str(a.id), mod: 'Accounts', name: a.Account_Name || '', account: '', owner: '', day: '', detail: `${a.Count_of_associated_Contacts || 0} in the CRM` })), 'Target accounts where the CRM holds at most one executive.'),
      leak('stalled', 'proposal.stall', 'Deals not updated in 14 days', open.filter((x) => x.updated && daysBetween(ctDay(x.updated), today) >= 14).map((x) => Object.assign(deal(x, x.updated), { detail: `${x.stage}; last updated ${daysBetween(ctDay(x.updated), today)} days ago` })), 'Open ICP client deals with no change in the CRM for 14 days or more.'),
    ];
    return chainOf('icp', 'ICP prospecting', stages, leaks, `This chain is read from totals against ${pd ? 'its targets for ' + pd.label : 'the yearly tracker'}, because the CRM keeps no dated history for most of its steps.`);
  }

  /* One stage in words, for the page, My day and Ask Claude. */
  const num = (x) => (x == null ? '' : (Math.abs(x) >= 20 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString('en-US'));
  function stageLine(s) {
    if (s.type === 'pace') {
      const head = (s.target ? `${num(s.value)} of ${num(s.target)}` : num(s.value)) + (s.since ? ` since ${s.since}` : '');
      const pace = s.target && s.expected != null ? `; ${num(s.expected)} expected by today` : '';
      return `${s.label}: ${head}${pace}. ${STATE[s.state] || ''}.`;
    }
    const goal = s.goalWeek ? ` against ${num(s.goalWeek)}` : '';
    const own = s.trend === 'thin' ? '' : `; ${num(s.recent)} a week in the last two weeks, ${num(s.base)} before`;
    return `${s.label}: ${num(s.avg)} a week${goal} over ${s.weeks} finished ${s.weeks === 1 ? 'week' : 'weeks'}${own}. ${STATE[s.state] || ''}.`;
  }
  /* The constraint in one sentence. */
  function verdictOf(chain) {
    const c = chain.constraint;
    if (!c) {
      const judged = chain.stages.filter((s) => s.state === 'met' || s.state === 'near' || s.state === 'ok' || s.state === 'up');
      return judged.length ? 'No stage is short of its own target or falling against our own earlier weeks.' : 'Too little is on record to name a constraint.';
    }
    const s = chain.stages.find((x) => x.key === c.key);
    const figure = s.type === 'pace' ? `${num(s.value)}${s.since ? ` since ${s.since}` : ''} against ${num(s.expected)} expected by today${s.ever > s.value ? ` (${num(s.ever)} since we began)` : ''}` : s.goalWeek ? `${num(s.avg)} a week against ${num(s.goalWeek)}` : `${num(s.recent)} a week, down from ${num(s.base)}`;
    if (c.why === 'fed') return `Held back at ${s.label}: ${figure}${c.ahead != null ? `, with ${num(c.ahead)} waiting in front of it${s.aheadWhat ? ` (${s.aheadWhat})` : ''}` : ''}.`;
    if (c.why === 'upstream') return `Short from the start: ${s.label} is at ${figure}, and every stage after it is short of what it needs to work on.`;
    return `Nothing is short of a target, but ${s.label} is falling: ${figure}.`;
  }

  const api = {
    SET, SYMPTOMS, SYM, BENCH, HOUSE, RUBRIC, SALES_KINDS, CALL_KINDS, KIND_LABEL,
    addDays, mondayOf, daysBetween, weeksOf, weekSeries, flowStatus, paceStatus, rateOf, constraintOf,
    cleanPrinciple, cleanBench, mergeLibrary, playsFor, hostOf, norm, tidy,
    sourceKind, ownPage, keepStored, personOf, researchAge, researchOrder, voiceOf, capVoices, shownLibrary, OWN_HOSTS, SRC_LABEL, PUBLICATIONS, RESEARCH, TRAINERS, VENDOR_STUDIES,
    parseTranscript, questionsWanted, scoreCall, callPatterns,
    ctDay, dayText, STATE, flowStage, paceStage, linkStages, chainB2B, chainFN, chainICP, stageLine, verdictOf, yearShare,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CC_GAPS = api;
})(typeof window !== 'undefined' ? window : null);
