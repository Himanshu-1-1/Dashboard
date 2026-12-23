/* "Follow up in this order" on B2B Today (Hemang, Dec 8, 2026, after the Sushil & TT call): Shruti's prioritized list of
   B2B partners to message next, with a suggested message written for each person at the length they themselves write.

   The order comes from CC_FOLLOW (artifact/follow-rank.js), shared with Founder Network Today: a reply they are owed
   first; then by when we last reached out, how they reacted (Claude's read in the daily job, else the reviewed LinkedIn
   status) and how likely they are to bring business. Anyone our side wrote to in the last day with nothing back rests
   (Hemang: "1 day pause then message is the general rule"); anyone unhappy or who declined is held, never chased.
   Days since last contact is a column of its own and sorts, so Mack's oldest-first view from the same call is one click.

   Contact is read from every source the page holds: email (b2b_mail_people), Mack's and Shruti's LinkedIn (b2b_li_people,
   li_twoway), the bot's conversation notes (contact_notes through CC_NOTES), WhatsApp (wa_threads: the bot's WhatsApp notes
   in Zoho, Hemang's and Mack's chats) and meetings (mtg_people). Public passcode-locked site only, like spoke.js, so the
   private dashboard's b2b-today.js spends none of its remaining bytes. Read-only: nothing is sent and nothing is written. */
(() => {
  if (typeof document === 'undefined' || window.CC_FOLLOW_VIEW) return;
  const F = window.CC_FOLLOW;
  if (!F) return;

  const CT = 'America/Chicago';
  const PRI_KEY = 'cc-follow-pri-v1';
  const SHOW = 15;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, label, onClick) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const intF = (v) => new Intl.NumberFormat('en-US').format(v || 0);
  const str = (v) => (v == null ? '' : String(v));
  const load = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode: the choice lasts the visit */ } };
  const dataOf = (id) => { const d = window.dash.data(id); return d.status === 'ok' ? d.data || [] : null; };
  const stateOf = (id) => window.dash.data(id).status;
  const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric' });
  const yearFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', year: 'numeric' });
  const stampFmt = new Intl.DateTimeFormat('en-US', { timeZone: CT, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const thisYear = new Date().getFullYear();
  const dayF = (t) => { if (!Number.isFinite(t)) return '—'; const d = new Date(t); return (d.getUTCFullYear() === thisYear ? dayFmt : yearFmt).format(d); };
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : null; } catch (e) { return m ? m[1].toLowerCase() : null; } };
  const parse = (v) => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
  const MET = ['Never met', 'Met once', 'Met twice', 'Met three times', 'Met 4+ times'];
  const PRI = [['1', 'Priority 1'], ['3', 'Priority 3'], ['99', 'Signed (99)'], ['all', 'All three']];

  /* Never messaged (Hemang, Dec 10, 2026): people our side has never written to on any channel this list reads, the
     ones whose Last from us reads Never. It combines with the meeting chips, so Never met plus Never messaged is
     everyone still untouched. */
  const MSG = [['all', 'Any messages'], ['never', 'Never messaged'], ['some', 'Messaged before']];
  const st = { pri: load(PRI_KEY) || '1', owner: '', met: 'all', msg: 'all', open: new Set(), all: false };

  /* ---------- the card ---------- */
  const card = el('section', 'cc-card cc-fu');
  card.id = 'b2-fu';
  card.setAttribute('aria-labelledby', 'b2-fu-title');
  const head = el('div', 'cc-b2-scorehead');
  const titleBox = el('div');
  const title = el('h2', null, 'Follow up in this order');
  title.id = 'b2-fu-title';
  const verdict = el('p', 'cc-b2-insight cc-fu-verdict');
  titleBox.append(title, verdict);
  head.append(titleBox);
  const chips = el('div', 'cc-fu-chips');
  const body = el('div', 'cc-fu-body');
  /* Collapsible (Mack, Dec 16, 2026 Sales Engine call): the card keeps its title and its one-line count, and a button
     hides or shows the rest. It opens the way this browser last left it, open the first time. */
  const SHUT_KEY = 'cc-follow-shut-v1';
  const fold = btn('cc-go cc-fu-collapse', '', () => { st.shut = !st.shut; save(SHUT_KEY, st.shut ? '1' : ''); applyFold(); });
  fold.setAttribute('aria-controls', 'b2-fu-rest');
  head.append(fold);
  const how = el('details', 'cc-fu-how');
  how.append(el('summary', null, 'How the order is worked out'));
  [
    'A reply they are owed comes first: their message is newer than anything from us, within 30 days.',
    'Then everyone else by a score out of 100: when we last reached out (30%: the longer since our last message, the higher, full at 20 days), how they reacted (25%) and how likely they are to bring business, referral or direct (45%).',
    'Reaction: Claude reads their own messages and calls once a day and calls it happy, neutral or unhappy, quoting their words. Until it has read someone, the reviewed LinkedIn status stands in.',
    'Business: LinkedIn grade, a title that runs a firm or sells, partner type, introductions made, deals referred, a client deal on their company, two or more meetings, a signed agreement; halved outside the ICP countries.',
    'A 1-day pause: anyone we wrote to in the last day with nothing back rests until a day has passed. Anyone unhappy or who declined is held, never chased. Anyone with a meeting booked is listed apart.',
    'Contact counts from email, Mack’s and Shruti’s LinkedIn, the bot’s conversation notes, WhatsApp (Hemang’s and Mack’s, from the bot’s WhatsApp notes in Zoho) and meetings. A message nobody captured cannot be seen.',
  ].forEach((t) => how.append(el('p', 'cc-b2-insight', t)));
  const rest = el('div', 'cc-fu-rest');
  rest.id = 'b2-fu-rest';
  rest.append(chips, body, how);
  card.append(head, rest);
  const applyFold = () => { rest.hidden = Boolean(st.shut); fold.textContent = st.shut ? 'Show the list' : 'Hide the list'; fold.setAttribute('aria-expanded', String(!st.shut)); };
  st.shut = load(SHUT_KEY) === '1';
  applyFold();

  const chip = (label, on, onClick, count) => {
    const b = btn('cc-chip', count == null ? label : `${label} (${intF(count)})`, onClick);
    b.setAttribute('aria-pressed', String(on));
    return b;
  };

  /* ---------- the people ---------- */
  let memo = null;
  const build = () => {
    const ppl = dataOf('b2b_people');
    if (!ppl) return null;
    const src = ['b2b_people', 'mtg_people', 'b2b_mail_people', 'b2b_li_people', 'qa_contact_rows', 'li_twoway', 'shruti_network', 'mack_network', 'introductions', 'deals_tagged', 'contact_notes', 'wa_threads', 'fn_drafts', 'mail_days'].map(dataOf);
    /* messages a teammate marked as sent on a channel nothing here reads (marks.js); a change to them rebuilds the list */
    const SENT = window.CC_SENT || null;
    src.push(SENT ? SENT.rev() : 0);
    if (memo && memo.src.every((x, i) => x === src[i])) return memo.out;
    const [, mtgR, mailR, liR, qaR, twR, snR, mnR, inR, dealR, notesR, waR, drR, mdR] = src;
    const by = (rows, k) => new Map((rows || []).map((r) => [str(k(r)), r]));
    const mtg = by(mtgR, (r) => r.id); const mail = by(mailR, (r) => r.id); const li = by(liR, (r) => r.id); const qa = by(qaR, (r) => r.id);
    const tw = new Map(); for (const r of twR || []) { if (r.kind === 'export' || !r.slug) continue; const k = str(r.slug).toLowerCase(); if (!tw.has(k)) tw.set(k, []); tw.get(k).push(r); }
    const sn = new Map(); for (const r of snR || []) { const s = slugOf(r.url); if (s) sn.set(s, r); }
    const mn = new Map(); for (const r of mnR || []) { const s = slugOf(r.url); if (s) mn.set(s, r); }
    const intros = new Map(); for (const r of inR || []) { const k = str(r.Introduced_By_Contact_id); if (k) intros.set(k, (intros.get(k) || 0) + 1); }
    const clientAcct = new Set((dealR || []).filter((d) => d.kind === 'Client' && d.account_id).map((d) => str(d.account_id)));
    const N = window.CC_NOTES;
    const notes = new Map();
    if (N && notesR) for (const r of notesR) { if (!N.isBotNote(r)) continue; const n = N.parseNote(r); if (!n.contactId || !n.on) continue; const k = str(n.contactId); if (!notes.has(k)) notes.set(k, []); notes.get(k).push(n); }
    const wa = F.waIndex(waR || []);
    /* the newest day our side emailed each person, by the build's own match of people (mail_days): an email to an
       address their Zoho record does not hold is still an email to them */
    const mailDay = new Map(); for (const r of mdR || []) { const k = str(r.zid); const prev = mailDay.get(k); if (r.day && (!prev || str(r.day) > str(prev.day))) mailDay.set(k, r); }
    const drafts = new Map((drR || []).filter((x) => x.kind_row === 'draft' && x.zid).map((x) => [str(x.zid), x]));
    const run = (drR || []).find((x) => x.kind_row === 'run') || null;
    const out = [];
    /* When each side last wrote, on any channel this list reads, for every B2B partner who may be contacted, whatever
       their Priority. The ordered list below is Priority 1, 3 and 99; other cards (the two-way lists and the LinkedIn
       card on B2B Today) read this so "our last message" is one answer everywhere (Dec 17, 2026). */
    const sides = new Map();
    for (const p of ppl) {
      if (p.dnc) continue;
      const id = str(p.id); const m = mtg.get(id) || {}; const ml = mail.get(id) || {}; const l = li.get(id) || {}; const q = qa.get(id) || {};
      const slug = q.li_slug || null;
      const ours = []; const theirs = [];
      const put = (arr, at, label) => { const t = F.ms(at); if (Number.isFinite(t)) arr.push({ t, label }); };
      put(ours, ml.last_out, 'Email' + (ml.last_out_by ? ` (${ml.last_out_by}@)` : '')); put(theirs, ml.last_in, 'Email');
      const md = mailDay.get(id); if (md) put(ours, md.day, 'Email' + (md.by ? ` (${md.by})` : ''));
      put(ours, l.last_out, 'LinkedIn (Mack)'); put(theirs, l.last_in, 'LinkedIn');
      for (const r of (slug && tw.get(slug)) || []) { put(ours, r.last_out, `LinkedIn (${str(r.who) || 'ours'})`); put(theirs, r.last_in, 'LinkedIn'); }
      for (const n of notes.get(id) || []) {
        const lab = n.channel === 'linkedin' ? 'LinkedIn (note)' : 'Chat (note)';
        /* an exact-message note says who wrote each message and on which day, so each side is read from its own
           messages (as the engine's lastSides does); a note that held both sides used to count for ours alone, on the
           note's last day, which hid a reply that came after our message (Dec 17, 2026) */
        const known = n.exact && n.messages ? n.messages.filter((m) => !m.unknown) : [];
        if (known.length) {
          /* a message carries its day and not always a time. When both sides wrote on one day, ours counts as the
             later one, as it did when the whole note counted for our side (and as Founder Network Today reads a
             same-day exchange): a reply is owed only when their message is on a later day than ours. */
          for (const m of known) { const t = F.ms(m.on || n.on); if (Number.isFinite(t)) (m.ours ? ours : theirs).push({ t: t + (m.ours ? 1 : 0), label: lab }); }
        }
        /* a note whose senders are all unknown (a cropped screenshot) says nothing per message: it counts as before,
           by the note's own kind on its own day, so a reply it may hold is never dropped */
        else if (['sent', 'first', 'followup'].includes(n.kind)) put(ours, n.on, lab); else if (n.kind === 'theirs') put(theirs, n.on, lab);
      }
      const wo = wa.ours.get(id); const wt = wa.theirs.get(id);
      if (wo && wo[0]) put(ours, wo[0].raw, `WhatsApp (${wo[0].by || 'ours'})`);
      const sm = SENT ? SENT.of(id)[0] : null;
      if (sm) put(ours, sm.t, `${sm.channel} (${sm.by}, marked sent)`);
      const wReal = wt ? wt.find((x) => !x.ack) : null;
      if (wReal) put(theirs, wReal.raw, 'WhatsApp');
      const ack = wt && wt[0] && wt[0].ack && (!wReal || wt[0].at > wReal.at) ? wt[0] : null;
      ours.sort((a, b) => b.t - a.t); theirs.sort((a, b) => b.t - a.t);
      sides.set(id, { ours: ours[0] ? ours[0].t : null, oursLabel: ours[0] ? ours[0].label : '', theirs: theirs[0] ? theirs[0].t : null, theirsLabel: theirs[0] ? theirs[0].label : '' });
      if (!['1', '3', '99'].includes(str(p.priority))) continue;
      const grade = (slug && (mn.get(slug) || sn.get(slug))) || null;
      const sdm = slug && sn.get(slug) ? parse(sn.get(slug).dm) : null;
      const dr = drafts.get(id) || null;
      out.push({
        id, name: p.name, account: p.account, title: p.title, priority: str(p.priority), owner: str(m.assigned || q.assigned || '').split(' ')[0] || '',
        met: Math.min(4, Number(m.n || 0)), meetings: Number(m.n || 0),
        lastOurs: ours[0] ? ours[0].t : null, oursLabel: ours[0] ? ours[0].label : '',
        lastTheirs: theirs[0] ? theirs[0].t : null, theirsLabel: theirs[0] ? theirs[0].label : '',
        lastAck: ack ? ack.raw : null,
        lastMeeting: m.last || null, nextMeeting: m.next || null,
        mood: dr && dr.mood ? dr.mood : null, moodQuote: dr ? dr.mood_quote : '', moodDate: dr ? dr.mood_date : '',
        /* a day they asked us to wait for, in their own words (the daily drafts job) */
        waitUntil: dr && dr.sit ? dr.sit.wait_until || null : null, waitAt: dr ? dr.at : null,
        liStatus: l.status && l.status !== 'none' ? l.status : (sdm && sdm.status ? sdm.status : null),
        biz: { fit: grade ? grade.fit : null, kind: grade ? grade.type : null, title: p.title, intros: (intros.get(id) || 0), referred: Number(p.intros || 0),
          clientDeals: p.account_id && clientAcct.has(str(p.account_id)) ? 1 : 0, meetings: Number(m.n || 0), signed: Boolean(p.signed), country: q.country || null },
        draft: dr,
      });
    }
    memo = { src, out: { people: out, sides, run, waN: (waR || []).filter((t) => !t.internal).length, moodN: (drR || []).filter((x) => x.kind_row === 'draft' && x.mood).length } };
    return memo.out;
  };

  /* ---------- rows ---------- */
  const DAYS_ROW = 'cc-days-row';
  const pill = (r) => {
    const k = r.reaction.key;
    const p = el('span', 'cc-pill cc-fu-mood ' + (k === 'happy' ? 'cc-pill-ok' : k === 'unhappy' ? 'cc-fu-bad' : ''), r.reaction.label);
    p.title = [r.reaction.src, r.reaction.quote ? `“${r.reaction.quote}”${r.reaction.date ? ' (' + r.reaction.date + ')' : ''}` : ''].filter(Boolean).join(': ');
    return p;
  };
  const draftBox = (r) => {
    const d = r.draft;
    const box = el('div', 'cc-fu-draft');
    if (!d) { box.append(el('p', 'cc-b2-insight', 'No suggested message yet: the daily run writes one for everyone at Priority 1, 3 and 99, so this one is waiting for its next run.')); return box; }
    const KIND = { reply: 'Suggested reply', follow_up: 'Suggested follow-up', reconnect: 'Suggested message' };
    const h = el('p', 'cc-fu-dhead'); h.append(el('b', null, KIND[d.kind] || 'Suggested message'), document.createTextNode(` · ${d.channel} from ${d.from}`));
    const ta = el('textarea', 'cc-fu-ta'); ta.value = (d.subject ? 'Subject: ' + d.subject + '\n\n' : '') + str(d.message);
    ta.rows = Math.min(18, Math.max(3, ta.value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 1))); ta.setAttribute('aria-label', `${KIND[d.kind] || 'Suggested message'} for ${r.name}, editable`);
    ta.dataset.zid = r.id; /* Ask Claude (ask.js) revises the draft for this contact */
    const cp = btn('cc-chip', 'Copy', () => { if (navigator.clipboard) navigator.clipboard.writeText(ta.value); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy'; }, 1500); });
    box.append(h, ta, cp);
    if (d.words && d.channel !== 'Email') box.append(el('p', 'cc-b2-insight', `Length: about ${d.words} words, because ${str(d.words_basis)}.`));
    if (d.basis) box.append(el('p', 'cc-b2-insight', 'Based on: ' + d.basis));
    if (d.caution) box.append(el('p', 'cc-b2-insight cc-fu-warn', 'Check first: ' + d.caution));
    const drafted = F.ms(d.at);
    const newer = Math.max(r.lastOurs || 0, r.lastTheirs || 0);
    if (d.stale || (Number.isFinite(drafted) && newer > drafted)) box.append(el('p', 'cc-b2-insight cc-fu-warn', 'Something has happened since this was drafted; the next daily run redrafts it. Read the latest exchange before sending.'));
    box.append(el('p', 'cc-b2-insight', `Drafted ${dayF(drafted)} by Claude from ${intF(d.records || 0)} records on file. Nothing is sent from here.`));
    return box;
  };
  const table = (list, label) => {
    const wrap = el('div', 'cc-b2-wrap');
    const t = el('table', 'cc-tbl cc-fu-tbl');
    t.setAttribute('aria-label', label);
    const hr = el('tr');
    ['#', 'Person', 'Priority', 'Met', 'Days since contact', 'Last from us', 'Last from them', 'Reaction', 'Business', 'Score', 'Message'].forEach((x) => { const c = el('th', null, x); c.scope = 'col'; hr.append(c); });
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    list.forEach((r, i) => {
      const tr = el('tr');
      const who = el('td');
      const nb = btn('cc-fu-name', r.name, () => (window.CC_BRIEF ? window.CC_BRIEF(r.id) : null));
      nb.dataset.cid = r.id;
      who.append(nb);
      if (r.account) who.append(el('small', null, r.account));
      const ackT = F.ms(r.lastAck);
      if (Number.isFinite(ackT) && !(ackT <= (r.lastTheirs || 0))) { r.lastTheirs = ackT; r.theirsLabel = 'WhatsApp (thanks, nothing asked)'; }
      const last = (t0, lab) => { const c = el('td', null, Number.isFinite(t0) && t0 ? dayF(t0) : 'Never'); if (lab) c.append(el('small', null, lab)); return c; };
      const biz = el('td', null, r.business.band); if (r.business.reasons.length) biz.append(el('small', null, r.business.reasons.slice(0, 3).join('; ')));
      const re = el('td'); re.append(pill(r)); if (r.reaction.quote) re.append(el('small', 'cc-fu-quote', `“${r.reaction.quote.slice(0, 90)}${r.reaction.quote.length > 90 ? '…' : ''}”`));
      const msg = el('td');
      const open = st.open.has(r.id);
      const mb = btn('cc-chip cc-days-btn', r.draft ? (r.draft.kind === 'reply' ? 'Reply' : 'Message') : 'Not drafted', () => { if (st.open.has(r.id)) st.open.delete(r.id); else st.open.add(r.id); render(); });
      mb.setAttribute('aria-expanded', String(open));
      msg.append(mb);
      const why = el('small', null, r.band === 'Resting' && r.reach.until && !r.reach.wait ? `Rests until ${stampFmt.format(new Date(r.reach.until))} CT` : r.reach.why);
      const days = el('td', null, r.reach.daysSince == null ? 'Never' : String(r.reach.daysSince)); days.append(why);
      tr.append(el('td', null, String(i + 1)), who, el('td', null, r.priority === '99' ? 'P99' : 'P' + r.priority), el('td', null, MET[r.met]), days,
        last(r.lastOurs, r.oursLabel), last(r.lastTheirs, r.theirsLabel), re, biz, el('td', null, String(r.score)), msg);
      tb.append(tr);
      if (open) { const dr = el('tr', DAYS_ROW); const c = el('td'); c.colSpan = 11; c.append(draftBox(r)); dr.append(c); tb.append(dr); }
    });
    t.append(tb); wrap.append(t);
    return wrap;
  };

  const render = () => {
    const b = build();
    if (!b) { verdict.textContent = stateOf('b2b_people') === 'loading' ? 'Loading…' : 'The B2B partner list did not load, so there is nothing to order.'; chips.replaceChildren(); body.replaceChildren(); return; }
    const now = Date.now();
    const inPri = (p) => (st.pri === 'all' ? true : p.priority === st.pri);
    const base = b.people.filter(inPri);
    const owners = [...new Set(base.map((p) => p.owner).filter(Boolean))].sort((x, y) => base.filter((p) => p.owner === y).length - base.filter((p) => p.owner === x).length);
    /* Opens on Everyone on every visit (Hemang, Dec 17, 2026): no owner is remembered and none is preset. */
    if (st.owner && st.owner !== '-' && !owners.includes(st.owner)) st.owner = '';
    const inOwner = (p) => (!st.owner ? true : st.owner === '-' ? !p.owner : p.owner === st.owner);
    const scoped = base.filter(inOwner);
    const wrote = (p) => Number.isFinite(F.ms(p.lastOurs)) && F.ms(p.lastOurs) > 0;
    const inMsg = (p) => (st.msg === 'all' ? true : st.msg === 'never' ? !wrote(p) : wrote(p));
    const inMet = (p) => st.met === 'all' || p.met === Number(st.met);
    const ranked = F.rank(scoped.filter((p) => inMet(p) && inMsg(p)), now);

    /* Four dropdowns, not five rows of chips (Shruti, Dec 21, 2026: too many filters). Each option's count is what
       choosing it will show given the other choices, as the chips did. */
    const pick = (label, value, opts, onPick) => {
      const w = el('label', 'cc-fu-pick');
      w.append(el('span', 'cc-fu-picklab', label));
      const sel = el('select', 'cc-fu-sel');
      opts.forEach(([v, lab, n]) => { const o = new Option(n == null ? lab : `${lab} (${intF(n)})`, v); o.selected = v === value; sel.append(o); });
      sel.addEventListener('change', () => onPick(sel.value));
      w.append(sel);
      return w;
    };
    const nondefault = st.pri !== '1' || st.owner || st.met !== 'all' || st.msg !== 'all';
    chips.replaceChildren(
      pick('Priority', st.pri, PRI.map(([k, lab]) => [k, lab, b.people.filter((p) => (k === 'all' ? true : p.priority === k)).length]), (v) => { st.pri = v; save(PRI_KEY, v); st.all = false; render(); }),
      pick('CRM owner', st.owner, [['', 'Everyone', base.length], ...owners.map((o) => [o, o, base.filter((p) => p.owner === o).length]), ...(base.some((p) => !p.owner) ? [['-', 'Not assigned', base.filter((p) => !p.owner).length]] : [])], (v) => { st.owner = v; render(); }),
      pick('Meetings', st.met, [['all', 'Any meetings'], ...MET.map((lab, i) => [String(i), lab, scoped.filter((p) => p.met === i && inMsg(p)).length])], (v) => { st.met = v; st.all = false; render(); }),
      pick('Messages', st.msg, MSG.map(([k, lab]) => [k, lab, k === 'all' ? undefined : scoped.filter((p) => inMet(p) && (k === 'never' ? !wrote(p) : wrote(p))).length]), (v) => { st.msg = v; st.all = false; render(); }),
      ...(nondefault ? [btn('cc-chip cc-fu-reset', 'Reset filters', () => { st.pri = '1'; save(PRI_KEY, '1'); st.owner = ''; st.met = 'all'; st.msg = 'all'; st.all = false; render(); })] : []),
    );

    const g = (band) => ranked.filter((r) => r.band === band);
    const owed = g('Reply owed'); const ready = g('Ready'); const booked = g('Booked'); const resting = g('Resting'); const hold = g('Hold');
    verdict.textContent = `${intF(owed.length + ready.length)} to message: ${intF(owed.length)} ${owed.length === 1 ? 'reply' : 'replies'} we owe, then ${intF(ready.length)} in order. `
      + `${intF(resting.length)} resting (we wrote in the last day), ${intF(booked.length)} with a meeting booked, ${intF(hold.length)} held (unhappy or declined).`;

    const notes = [];
    if (!b.moodN) notes.push('Reactions come from the LinkedIn review until the daily Claude run has read everyone with the new rules.');
    if (stateOf('wa_threads') !== 'ok' || !b.waN) notes.push('WhatsApp is not in this build, so a WhatsApp message does not count yet.');
    const parts = [];
    if (notes.length) parts.push(el('p', 'cc-b2-insight cc-fu-warn', notes.join(' ')));
    if (owed.length) { parts.push(el('h3', 'cc-fu-h', `Replies we owe (${intF(owed.length)})`)); parts.push(table(owed, 'Replies we owe')); }
    parts.push(el('h3', 'cc-fu-h', `Message next, in order (${intF(ready.length)})`));
    if (ready.length) {
      parts.push(table(st.all ? ready : ready.slice(0, SHOW), 'Message next, in order'));
      if (ready.length > SHOW) { const bar = el('div', 'cc-tools'); bar.append(btn('cc-go', st.all ? `Show the first ${SHOW}` : `Show all ${intF(ready.length)}`, () => { st.all = !st.all; render(); })); parts.push(bar); }
    } else parts.push(el('p', 'cc-b2-insight', 'Nobody here is ready for a message right now.'));
    const fold = (label, list, note) => {
      if (!list.length) return;
      const d = el('details', 'cc-fu-fold');
      d.append(el('summary', null, `${label} (${intF(list.length)})`), el('p', 'cc-b2-insight', note), table(list, label));
      parts.push(d);
    };
    fold('Resting', resting, 'We wrote to them in the last day and nothing has come back, or they asked us to come back on a day they named. Each comes back once that time has passed.');
    fold('Meeting booked', booked, 'A meeting is on the calendar: prepare for it rather than message.');
    fold('Held', hold, 'They sounded unhappy or declined. Not chased; review whether to keep them at this Priority.');
    if (b.run) parts.push(el('p', 'cc-b2-insight', `Suggested messages and reactions from the daily Claude run of ${dayF(F.ms(b.run.at))}${b.run.pending ? `; ${intF(b.run.pending)} people still waiting to be read` : ''}.`));
    body.replaceChildren(...parts);
  };

  /* ---------- mount: above "Who to talk to next", since this answers who to message first ---------- */
  const mount = () => {
    const anchor = document.getElementById('b2-mp');
    if (!anchor || !window.dash) return false;
    anchor.before(card);
    return true;
  };
  /* Today's queue on B2B Today asks this whether a WhatsApp message from our side, or one a teammate marked as sent, has done an item (b2b-today.js queueSplit). */
  let waMemo = { src: null, idx: null };
  window.CC_WA_CLEAR = (item) => {
    const rows = window.dash ? dataOf('wa_threads') : null;
    if (rows && rows.length && rows !== waMemo.src) waMemo = { src: rows, idx: F.waIndex(rows) };
    const now = Date.now();
    return (rows && rows.length ? F.waClear(item, waMemo.idx, now) : null)
      || (window.CC_SENT && item && item.id ? F.sentClear(item, window.CC_SENT.of(item.id), now) : null);
  };
  window.CC_FOLLOW_VIEW = { render, people: () => { const b = build(); return b ? F.rank(b.people, Date.now()) : null; }, sides: () => { const b = build(); return b ? b.sides : null; } };
  const start = () => { if (mount()) { window.dash.onData(render, 'today'); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
