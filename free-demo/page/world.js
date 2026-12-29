/* A made-up firm that sells the way a setup (model.js) says. Same people every time; what they went through, said and are
   due follows the steps. Every count on the dashboard is worked out from these people, so the pages agree with each other. */
(function (root, factory) {
  const api = factory(typeof require === 'function' && typeof module === 'object' ? require('./model.js') : root.FD_MODEL);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FD_WORLD = api;
}(typeof window !== 'undefined' ? window : null, (M) => {
  'use strict';
  const DAY = 864e5; const PEOPLE = 176; const WEEKS = 12;
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
  const u = (...k) => hash(k.join('|')) / 4294967296;
  const pick = (list, ...k) => list[Math.floor(u(...k) * list.length)];

  const FIRST = 'Adrian Aisha Alana Alberto Amara Andre Anika Ava Benjamin Bianca Caleb Camila Carmen Chloe Colin Dana Darius Delia Derek Diego Elena Elliot Emeka Esther Ethan Fatima Felix Fiona Gabriel Grace Graham Hana Hector Imani Ines Isaac Ivan Jade Jamal Jenna Joaquin Kara Keisha Kenji Kofi Laila Lars Leah Lena Liam Lucia Malik Marco Maya Mila Nadia Naomi Nathan Nikhil Noor Olivia Owen Paloma Petra Quentin Rafael Rania Reed Renee Rohan Rosa Ruben Sabrina Samir Sana Selena Simon Sofia Tariq Tessa Theo Tobias Uma Valeria Victor Wade Willa Yara Yusuf Zara Zoe'.split(' ');
  const LAST = 'Ashford Baptiste Bellweather Calloway Castellan Delacorte Dunmore Eastwick Farrow Fenwick Galloway Hargrove Hollis Ibarra Ingleby Jansen Kowal Larkspur Lindqvist Lowell Marchetti Merriweather Montrose Nakashima Navarro Northcott Ondrejka Pellegrino Prescott Quintero Radcliffe Rasmussen Rowley Salcedo Severin Stroud Tamura Thackeray Underhill Varga Wexley Whitcombe Winslow Yamada Zelinski Achterberg Brightman Corrigan Eckhart Fairbanks Hadley Kincaid Mahony Ostrander Penhallow Redfern Sorensen Treadwell Vandermeer Abernathy Carrington Duquesne Ellery Holloway Jovanovic Kettering Lockhart Moravec Pemberton Szabo Tolliver Urquhart Weatherby Zamora'.split(' ');
  const CO_A = ['Copperleaf', 'Harborline', 'Juniper Ridge', 'Lanternfield', 'Bluefin', 'Granite Bay', 'Meridian Oak', 'Pinewood', 'Quarrystone', 'Silverline', 'Tidewater', 'Northgate', 'Brightpath', 'Ironbark', 'Clearwater', 'Oakhollow', 'Redwing', 'Saltmarsh', 'Amberfield', 'Cedarbrook', 'Driftstone', 'Elmcrest', 'Foxglove', 'Goldcrest', 'Maplecroft', 'Orchard Lane', 'Riverbend', 'Stonehaven', 'Tallgrass', 'Westfold', 'Ashgrove', 'Coralbay', 'Fernhill', 'Glenmoor', 'Kestrel', 'Lakemont', 'Mossbank', 'Oxbow'];
  const CO_B = ['Logistics', 'Foods', 'Health', 'Manufacturing', 'Capital', 'Supply', 'Studios', 'Freight', 'Engineering', 'Dental Group', 'Hotels', 'Properties', 'Energy', 'Schools', 'Clinics', 'Farms'];
  const PLACES = ['Lakeside', 'Northfield', 'Old Mill Road', 'Cedar Hill', 'Fairview', 'Riverside', 'Eastgate', 'Maple Court', 'Harbor Street', 'Westbrook', 'Chapel Lane', 'Orchard Park'];
  const TEAM = ['Priya', 'Daniel', 'Marcus'];
  const WAYS = ['email', 'phone', 'text'];

  /* What they said last, by what comes next for them, with what a good answer says. {n} is the thing the next step is
     about, {d} the thing they were sent last, {1} {2} {3} the next working days. */
  const SAID = {
    first: [
      ['Hi, a friend gave me your name. Could you help us with something this month?', 'Thank you for writing, and yes, we can. {ask}'],
      ['I found you online. What does something like this usually involve?', 'Good question, and it depends on two or three things I would like to ask you. {ask}'],
      ['Are you taking on new work at the moment?', 'Yes, we are. {ask}'],
      ['We tried someone else and it did not work out. Can we talk?', 'I am sorry to hear that. I would like to hear what went wrong, so it does not happen twice. {ask}'],
    ],
    touch: [
      ['Saw your note. What exactly do you do?', 'Thank you for asking. Ten minutes on the phone explain it better than a long message. Would {1} at 10 or {3} at 2 suit you?'],
      ['Not this week, but ask me again on Monday.', 'Thank you, I will write to you on Monday.'],
      ['Interesting. Who else do you do this for?', 'Mostly for people in your position. I can show you two examples on a short call. Would {1} at 10 suit you?'],
    ],
    meet: [
      ['Yes, let’s do the {n}. Mornings are best for me.', 'Then {1} at 10 or {2} at 9. Which one suits you better for the {n}?'],
      ['Thanks for getting back to me. Could we do the {n} this week or next?', 'Of course. I can do {1} at 10 or {3} at 2. Which one shall I put down for the {n}?'],
      ['Happy to go ahead with the {n}. What do you need from us first?', 'Only an hour of your time, and whoever decides this with you. Would {1} at 10 or {3} at 2 suit you?'],
      ['I’m away for a few days. Any time after that works.', 'Enjoy the time away. Tell me the day you are back and I will put the {n} down for the morning after.'],
    ],
    doc: [
      ['Good to talk. When can we expect the {n}?', 'You will have the {n} by {1}. I will call you on {3} to go through it.'],
      ['We talked it over and we would like to see the {n}.', 'Good to hear. The {n} is with you by {1}, and I will call you on {3} to go through it.'],
      ['Could the {n} cover both options? We have not settled on one.', 'Yes, the {n} will show both options side by side. You will have it by {1}.'],
      ['Please send the {n} to me directly, I’ll share it from here.', 'It comes to you by {1}. Tell me who else will read it, and I will add what they need to see.'],
    ],
    chase: [
      ['Got it, thanks. Give me a few days to look it over.', 'Take the time you need. I will call you on {3}. If something in the {d} is not clear before then, write to me here.'],
      ['It’s with my partner now. Ask me again next week?', 'Of course. If your partner has a question about the {d}, send it to me and I will answer the same day.'],
      ['Looks fine so far. One question about the timing.', 'Good to hear. What timing did you have in mind? I will check it today and come back to you with a date.'],
      ['We’re comparing two of these. What makes yours different?', 'A fair question. Tell me what matters most to you, and I will show you where ours covers it and where it does not.'],
    ],
    trial: [
      ['We’re ready to try it. Who sets it up on your side?', 'I do. I can walk you through the first steps on {1} at 10. Does that work?'],
      ['Can three of us use it during the {n}?', 'Yes, all three of you. Send me the names and I will have the {n} ready by {1}.'],
    ],
    agree: [
      ['Mostly fine. Can we change the dates?', 'Yes. Which dates work for you? I will send it back to you changed today.'],
      ['I need my manager to look at one point first.', 'That makes sense. Which point is it? I can write two lines that make it easy to say yes to.'],
      ['Almost there. Can you confirm what is included?', 'Gladly. I will send you the full list today, and we can settle it on {2}.'],
    ],
    won: [
      ['This looks right to us. What happens next?', 'I am glad it fits. Reply with a yes, and I will send you what comes next today and hold {3} for the start.'],
      ['We’re in. How soon can you start?', 'Welcome. I can hold {3} for you. I will send you what I need from you today.'],
      ['Last question: who will be our contact once we say yes?', 'I will, from the first day to the last. If I am ever away, you will know beforehand who picks up.'],
      ['My partner agrees. Send me what I need to approve.', 'Wonderful. It is on its way to you today, and I am holding {3} for the start.'],
    ],
    after: [
      ['All good so far, thank you.', 'Good to hear. Is there anything we should do better?'],
      ['It went well. We may need the same again in spring.', 'I am glad. Shall I write to you in the first week of March?'],
    ],
    other: [
      ['Sounds good. What do you need from me?', 'Very little: a good time to talk about the {n}. Would {1} at 10 suit you?'],
      ['Can you send me the details?', 'Of course, they are on their way to you today. I will call you on {2} in case anything is missing.'],
      ['That works. Who should I talk to about it?', 'Talk to me. Would {1} at 10 suit you?'],
    ],
  };
  const LOST = ['Chose someone else', 'No answer after three tries', 'Not the right time', 'Too expensive for them', 'Decided to wait'];
  const PASS = [0.86, 0.8, 0.84, 0.82, 0.86, 0.81, 0.83];
  const GAP = { lead: 2, touch: 4, meet: 5, doc: 4, chase: 6, trial: 12, agree: 5, won: 5, after: 30, other: 5 };

  /* where a meeting of that name is held */
  const whereOf = (name, p, cfg) => (/\b(call|phone)/i.test(name) ? 'Phone' : /visit|site|walk|survey|inspect|measure/i.test(name) ? (cfg.to === 'people' ? p.place : 'Their office') : /demo|discovery|present|consult|meet|coffee|lunch|assess|interview/i.test(name) ? (u(p.id, 'wh') < 0.6 ? 'Online' : cfg.to === 'people' ? 'Our office' : 'Their office') : 'Our office');

  const midday = (t) => { const d = new Date(t); d.setHours(12, 0, 0, 0); return d.getTime(); };
  const isOff = (t) => { const d = new Date(t); const k = d.getDay(); return k === 0 || k === 6 || (d.getMonth() === 0 && d.getDate() === 1) || (d.getMonth() === 11 && d.getDate() === 25); };

  /* over: what the visitor did here. moves {id: step index}, closed {id: true}, done {key: true} */
  const make = (cfg, now, me, over) => {
    const o = Object.assign({ moves: {}, closed: {} }, over || {});
    const today = midday(now); const steps = cfg.steps; const last = steps.length - 1; const goal = M.goalOf(steps);
    const team = cfg.team ? [me].concat(TEAM.filter((x) => x !== me).slice(0, 3)) : [me];
    /* people drop out most after something was sent to them: that is where this firm is held up */
    let weak = cfg.hold ? steps.findIndex((s, i) => i > 0 && i < goal && s.name === cfg.hold) : -1; if (weak < 0) weak = steps.findIndex((s, i) => i > 0 && i < goal && s.kind === 'doc'); if (weak < 0) weak = Math.max(0, Math.floor((goal - 1) / 2));
    const used = new Set();
    const people = [];
    for (let i = 0; i < PEOPLE; i += 1) {
      const id = 'p57x' + i; let first = ''; let name = '';
      for (let a = 0; a < 40; a += 1) { first = pick(FIRST, id, 'f', a); name = first + ' ' + pick(LAST, id, 'l', a); if (!used.has(name) && !team.includes(first)) break; }
      used.add(name);
      const firm = `${pick(CO_A, id, 'ca')} ${pick(CO_B, id, 'cb')}`; const place = pick(PLACES, id, 'pl');
      const w = u(id, 'src'); const share = [0.44, 0.3, 0.26, 0.2, 0.16].slice(0, cfg.sources.length); const sum = share.reduce((a, b) => a + b, 0) || 1; let acc = 0; let src = 0;
      share.some((x, k) => { acc += x / sum; src = k; return w <= acc; });
      const born = Math.floor(Math.pow(u(id, 'born'), 1.12) * (WEEKS * 7 - 2)) + 1;
      const owner = team[Math.min(team.length - 1, Math.floor(u(id, 'own') * (team.length + 0.8)) % team.length)];
      /* the way through the steps, day by day back from today */
      let t = born; let at = 0; const reached = [born]; let lost = null;
      while (at < last) {
        const key = [id, 'step', at]; const pass = at === weak ? 0.46 : at >= goal ? 0.5 : PASS[at % PASS.length];
        const gap = 1 + Math.floor(u(...key, 'gap') * GAP[steps[at + 1].kind]);
        if (t - gap < 0) break;                                   /* still on its way there */
        if (u(...key, 'go') < pass) { t -= gap; at += 1; reached.push(t); continue; }
        if (at < goal && t > 15 && u(...key, 'lost') < 0.84) lost = { day: Math.max(1, t - 9 - Math.floor(u(...key, 'when') * 6)), why: pick(LOST, ...key, 'why'), at };
        break;
      }
      if (o.moves[id] != null) { while (at < o.moves[id] && at < last) { at += 1; reached.push(0); } lost = null; }
      if (o.closed[id]) lost = { day: 0, why: LOST[0], at };
      const won = at >= goal; const next = lost ? null : steps[at + 1] || null; const age = reached[at];
      const theirs = !lost && !(won && !next) && o.moves[id] == null && u(id, 'by') < 0.34;
      const quiet = theirs ? Math.min(age, Math.floor(u(id, 'q') * 5)) : Math.min(age, Math.floor(u(id, 'q2') * Math.max(3, age * 0.9)));
      const n = next ? M.nounOf(next) : ''; const sent = steps.slice(0, at + 1).reverse().find((s) => s.kind === 'doc' || s.kind === 'trial'); const bank = at === 0 && steps[0].kind !== 'touch' ? SAID.first : !theirs && next && next.kind === 'won' ? SAID.chase : SAID[next ? next.kind : 'after'] || SAID.other; /* nobody who has said yes is asked again */
      people.push({
        id, first, name, firm, place, sub: cfg.to === 'people' ? place : firm, src, owner, way: pick(WAYS, id, 'way'), phone: u(id, 'ph') > 0.09,
        born, reached, at, age, lost, won, next, open: !lost && !won, goalIn: won ? reached[goal] : null,
        said: pick(bank, id, 'said', at).map((x) => x.replace(/\{n\}/g, n).replace(/\{d\}/g, M.nounOf(sent || steps[at]))), saidBy: theirs ? 'them' : 'us', quiet,
        stuck: !lost && !won && steps[at].days > 0 && age > steps[at].days,
        know: cfg.check.map((c, k) => u(id, 'know', c) < [0.72, 0.5, 0.78, 0.63, 0.24, 0.9, 0.55, 0.6][k % 8] + at * 0.05 - 0.05),
      });
    }

    /* ---------- meetings: whoever is about to reach a step held in person or on a call ---------- */
    const slots = [[9, 30], [11, 0], [13, 30], [15, 0], [10, 0], [14, 0], [16, 0]];
    const workday = (k) => { let t = today; let n = 0; while (n < k) { t += DAY; if (!isOff(t)) n += 1; } return t; };
    const open = people.filter((p) => p.open);
    const goers = open.filter((p) => p.next && M.isHeld(steps, p.at + 1)); const dated = (p) => /\b(booked|scheduled)$/i.test(steps[p.at].name) && M.isHeld(steps, p.at + 1); /* a call that is booked has its day */ const any = goers.length >= 6 ? goers : goers.concat(open.filter((p) => !goers.includes(p)).sort((a, b) => b.at - a.at).slice(0, 14 - goers.length));
    const meetings = any.filter((p, k) => k < 4 || dated(p) || u(p.id, 'booked') < 0.6).slice(0, 26).map((p, k) => {
      const inDays = k < 4 ? 0 : 1 + Math.floor(u(p.id, 'in') * 5); const [h, m] = slots[k < 4 ? k : Math.floor(u(p.id, 'slot') * slots.length)];
      const d = new Date(inDays ? workday(inDays) : today); d.setHours(h, m, 0, 0);
      return { p, t: d.getTime(), day: inDays, what: goers.includes(p) ? M.meetingName(p.next) : 'Call', where: whereOf(goers.includes(p) ? M.meetingName(p.next) : 'Call', p, cfg) };
    }).sort((a, b) => a.t - b.t);
    const booked = new Map(meetings.map((m) => [m.p.id, m]));
    people.forEach((p) => { p.meeting = booked.get(p.id) || null; });

    /* ---------- what each person is due, most urgent first ---------- */
    const due = open.filter((p) => p.next).map((p) => {
      const owed = p.saidBy === 'them'; const over1 = steps[p.at].days ? p.age - steps[p.at].days : 0;
      const kind = owed ? 'reply' : p.meeting ? 'wait' : p.stuck ? 'stuck' : 'step';
      const rank = kind === 'reply' ? 400 + Math.min(60, p.quiet * 12) + p.at * 14 : kind === 'stuck' ? 240 + Math.min(80, over1 * 4) + p.at * 12 : kind === 'step' ? 120 + p.at * 14 + Math.min(30, p.age) : 0;
      return { key: p.id + ':' + p.at, p, kind, rank, what: owed && p.next.kind === 'chase' ? 'Answer their question' : p.next.act || 'Move it on', over: Math.max(0, over1) };
    }).filter((x) => x.kind !== 'wait' || x.p.meeting).sort((a, b) => b.rank - a.rank);

    /* ---------- the line: how many got to each step, and how many moved on ---------- */
    const flow = (list) => steps.map((s, i) => {
      const got = list.filter((p) => p.at >= i).length; const here = list.filter((p) => p.at === i && p.open).length; const on = list.filter((p) => p.at > i).length;
      const settled = list.filter((p) => p.at >= i && (p.at > i || p.lost || p.age > (steps[i].days || 6))).length; /* those who had the time to move */
      const took = list.filter((p) => p.at > i).map((p) => p.reached[i] - p.reached[i + 1]).sort((a, b) => a - b);
      return { step: s, i, got, here, on, settled, rate: settled ? on / settled : null, days: took.length ? took[Math.floor(took.length / 2)] : null, stuck: list.filter((p) => p.at === i && p.stuck).length };
    });
    const line = flow(people);
    const judged = line.slice(0, goal).filter((x) => x.settled >= 8); const held = judged.length ? judged.reduce((a, b) => (b.rate < a.rate ? b : a)) : null;

    /* ---------- by week ---------- */
    const monday = (() => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return midday(d.getTime()); })();
    const daysIn = Math.round((today - monday) / DAY);
    const weekOf = (ago) => { const back = ago - daysIn; return back <= 0 ? 0 : Math.ceil(back / 7); };        /* 0 is this week */
    const series = (daysAgo) => { const a = Array(WEEKS).fill(0); daysAgo.forEach((d) => { const w = weekOf(d); if (w < WEEKS) a[WEEKS - 1 - w] += 1; }); return a; };
    const meets = steps.some((s, i) => M.isHeld(steps, i)); const counts = (i) => i > 0 && (meets ? M.isHeld(steps, i) : i <= goal); /* a process with no meeting in it counts its steps instead */
    const metDays = people.flatMap((p) => p.reached.filter((d, i) => counts(i)));
    const weeks = Array.from({ length: WEEKS }, (_, i) => monday - (WEEKS - 1 - i) * 7 * DAY);
    const wonDays = people.filter((p) => p.won).map((p) => p.goalIn);

    const sources = cfg.sources.map((s, k) => {
      const mine = people.filter((p) => p.src === k); const won30 = mine.filter((p) => p.won && p.goalIn < 30).length;
      return { s, k, people: mine, open: mine.filter((p) => p.open), won: mine.filter((p) => p.won), won30, goal30: Math.max(3, Math.round(won30 * (1.18 + u('goal', k) * 0.5)) + 1), flow: flow(mine), met30: mine.filter((p) => p.reached.some((d, i) => counts(i) && d < 30)).length, made: series(mine.map((p) => p.born)), wins: series(mine.filter((p) => p.won).map((p) => p.goalIn)) };
    });

    const lastWeek = (list) => list.filter((d) => weekOf(d) === 1).length;
    return {
      today, now, team, me, steps, goal, people, open, meetings, meets, due, line, held, sources, weeks, isOff,
      made: series(people.map((p) => p.born)), wins: series(wonDays), met: series(metDays),
      last: { made: lastWeek(people.map((p) => p.born)), met: lastWeek(metDays), won: lastWeek(wonDays) },
      written: Math.round(cfg.daily * (0.42 + u('written', new Date(today).getDate()) * 0.34)),
      dayOf: (ago) => today - ago * DAY,
    };
  };

  /* the message for a person, in the visitor's name: an answer where they wrote last, else what moves it on */
  const draft = (cfg, w, p) => {
    if (!p.next) return '';
    const n = M.nounOf(p.next); const day = (k) => { let t = w.today; let c = 0; while (c < k) { t += DAY; if (!w.isOff(t)) c += 1; } return new Date(t).toLocaleDateString('en-US', { weekday: 'long' }); };
    const cur = M.nounOf(w.steps[p.at]); const lastDoc = w.steps.slice(0, p.at + 1).reverse().find((s) => s.kind === 'doc' || s.kind === 'trial');
    const are = /s$/.test(n) && !/ss$/.test(n) ? 'are' : 'is';
    const ask = p.next.kind === 'meet' ? `Would ${day(1)} at 10 or ${day(3)} at 2 suit you for the ${n}?` : p.next.kind === 'doc' ? `Tell me in two lines what you need, and you will have the ${n} by ${day(2)}.` : `Would ${day(1)} at 10 suit you for a short call?`;
    const body = p.saidBy === 'them' ? p.said[1] : {
      touch: 'I would like to hear how you handle this today. Would a short call next week work for you?',
      meet: `Would {1} at 10 or {3} at 2 suit you for the ${n}? If neither does, send me a time and I will make it work.`,
      doc: `${w.steps[p.at].kind === 'meet' ? `Thank you for your time at the ${cur}. ` : ''}Here ${are} the ${n} we talked about. I will call you on {2} to go through it. Stop me on anything that is not clear.`,
      chase: `How does the ${lastDoc ? M.noun(lastDoc.name) : cur} look to you? If something in it is not right, tell me and I will change it.`,
      trial: `Everything is ready for the ${n}. I can walk you through the first steps on {1} at 10. Does that work?`,
      agree: `I have put the ${n} the way we discussed. Tell me what you would still change, and we can settle it on {2}.`,
      won: 'Is there anything left that keeps you from a yes? If not, I will hold {3} for the start.',
      after: 'It has been a few weeks. How is it going, and is there anything we should do better?',
    }[p.next.kind] || `The next step on our side is the ${n}. Does {2} work for you?`;
    return `Hi ${p.first},\n\n${body.replace('{ask}', ask).replace(/\{([123])\}/g, (m, k) => day(Number(k)))}\n\n${w.me}`;
  };

  return { make, draft, PEOPLE, WEEKS, DAY };
}));
