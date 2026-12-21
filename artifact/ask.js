/* Ask Claude on the dashboard (Hemang, Dec 9, 2026). Public passcode-locked site only.

   Three places, one backend (backend/worker.js):
   - on every suggested message (Founder Network Today and the B2B follow-up list): ask Claude to change the draft;
     the revision is saved in the backend, so everyone sees the latest, with the daily draft one click away;
   - in the contact brief: ask anything about that person, or for a new message;
   - a header button: ask about the screen that is open.

   What Claude reads follows the screen (Hemang): on a campaign tab, that campaign's people and figures; in a brief,
   everything on record with that one person. The page builds that text here from data it has already unlocked and
   sends it with the request. Content only: nothing here changes Zoho or the dashboard, and nothing is sent to anyone;
   a person copies a message and sends it themselves. Changes to the dashboard itself still go to Hemang.

   Who is asking comes from the sign-in (window.CC_USER, set by the gate: the name and this device's session token).
   The backend checks it, and the limits. */
(() => {
  'use strict';
  if (window.CC_ASK || !window.dash) return;
  /* The backend's address, known after its first deploy. While it is empty nothing mounts. */
  const ASK_URL = 'https://dash-ask.tls-dashboard.workers.dev';
  const base = () => String(window.CC_ASK_URL || ASK_URL || '').replace(/\/+$/, '');
  if (!base()) return;

  const dash = window.dash;
  const PACK_MAX = 90000;
  const DRAFTS_FRESH_MS = 3 * 60 * 1000;
  const TZ = 'America/Chicago';

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const str = (v) => (v == null ? '' : String(v));
  const one = (s) => str(s).replace(/\s+/g, ' ').trim();
  const clip = (s, n) => { const t = one(s); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  const clipRaw = (s, n) => { const t = str(s).trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
  const intF = (n) => Number(n || 0).toLocaleString('en-US');
  const ctDay = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-CA', { timeZone: TZ }); };
  const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : ctDay(v));
  const dayF = (v) => { const d = dayOf(v); if (!d) return ''; return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); };
  const stamp = (v) => { if (/^\d{4}-\d{2}-\d{2}$/.test(str(v))) return str(v); const d = new Date(v); if (Number.isNaN(d.getTime())) return str(v).slice(0, 16); return d.toLocaleString('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') + ' CT'; };
  const ms = (v) => { const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) + 'T12:00:00Z' : str(v)); return Number.isFinite(t) ? t : NaN; };
  const rowsOf = (id) => { try { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; } catch (err) { return []; } };
  const parse = (v) => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (err) { return null; } };
  const slugOf = (u) => { const m = /linkedin\.com\/(?:in|pub)\/([^/?#]+)/i.exec(str(u)); try { return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : null; } catch (err) { return m ? m[1].toLowerCase() : null; } };
  const CAMP = { rp: 'B2B', icp: 'ICP', fn: 'Founder Network', mc: 'Medical Courier' };
  const SRC = { telegram: 'Team chat on Telegram (internal)', whatsapp: 'WhatsApp', m365_mail: 'Email', fireflies: 'Call', zoho_activity: 'Zoho', recording: 'Recording' };

  /* ---------- who is asking ---------- */
  const ident = async () => {
    const u = window.CC_USER;
    return u && u.name && u.auth ? { user: u.name, auth: u.auth, label: u.name === 'Team' ? 'the team login' : u.name } : null;
  };
  const NO_LOGIN = 'Sign in to the dashboard to use Ask Claude.';
  /* Saving an edited message for everyone needs a login that may change Zoho, with all the data (backend canChange):
     the shared login and a look-only login can still ask Claude for a revision and copy it. */
  const canSave = () => {
    const u = window.CC_USER;
    if (u === undefined) return true; /* a local build with no sign-in */
    if (!u || !u.name || u.name === 'Team') return false;
    if (window.CC_SCOPE && window.CC_SCOPE.full === false) return false;
    return window.CC_PERMS instanceof Set ? window.CC_PERMS.has('zoho') : true;
  };
  const NO_SAVE = 'This login can look, so the revision is not saved for the team; copy it from here.';

  /* ---------- the backend ---------- */
  const api = async (method, path, body) => {
    const id = await ident();
    if (!id) throw new Error(NO_LOGIN);
    const res = await fetch(base() + path, { method, headers: { 'content-type': 'application/json', 'x-cc-user': id.user, 'x-cc-auth': id.auth }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).catch(() => null);
    if (!res) throw new Error('Ask Claude could not be reached. Check your connection and try again.');
    let j = null;
    try { j = await res.json(); } catch (err) { j = null; }
    if (!res.ok || !j || !j.ok) throw new Error(j && j.error ? j.error : `Ask Claude returned an error (HTTP ${res.status}).`);
    return j;
  };
  let lastUsage = null;
  const usageLine = (id) => {
    const who = id ? (id.user === 'Team' ? 'Using the team login' : `Signed in as ${id.label}`) : '';
    const u = lastUsage ? `${intF(lastUsage.day_used)} of ${intF(lastUsage.day_limit)} asks used today` : '';
    return [who, u, 'Claude reads only the records named above; nothing is sent to anyone.'].filter(Boolean).join(' · ');
  };

  /* ---------- records: one person ---------- */
  let rosterMemo = { src: null, map: new Map() };
  const roster = () => {
    const rows = rowsOf('qa_contact_rows');
    if (rows !== rosterMemo.src) rosterMemo = { src: rows, map: new Map(rows.map((r) => [str(r.id), r])) };
    return rosterMemo.map;
  };
  const byKey = (id, key) => { const m = new Map(); rowsOf(id).forEach((r) => { const k = str(key(r)); if (k && !m.has(k)) m.set(k, r); }); return m; };
  const memo = new Map();
  const index = (id, key) => { const rows = rowsOf(id); const hit = memo.get(id); if (hit && hit.src === rows) return hit.map; const map = byKey(id, key); memo.set(id, { src: rows, map }); return map; };
  const group = (id, key) => { const rows = rowsOf(id); const k = 'g:' + id; const hit = memo.get(k); if (hit && hit.src === rows) return hit.map; const map = new Map(); rows.forEach((r) => { const v = str(key(r)); if (!v) return; if (!map.has(v)) map.set(v, []); map.get(v).push(r); }); memo.set(k, { src: rows, map }); return map; };

  let feedP = null;
  const loadFeed = () => {
    if (!feedP) {
      feedP = (typeof window.CC_LAZY === 'function' ? window.CC_LAZY('cos_feed') : Promise.resolve(null)).then((f) => {
        if (!f || !Array.isArray(f.items)) return null;
        const idx = { byZoho: new Map(), name: new Map(), ours: new Set(), items: new Map(), commits: new Map(), notes: new Map() };
        const push = (map, k, v) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
        (f.people || []).forEach((p) => { idx.name.set(p.id, p.name); if (p.zoho_id) idx.byZoho.set(str(p.zoho_id), p); if (/^(self|internal)$/.test(str(p.rel))) idx.ours.add(p.id); });
        f.items.forEach((it) => { const seen = new Set(); (it.p || []).forEach(([pid]) => { if (!seen.has(pid)) { seen.add(pid); push(idx.items, pid, it); } }); if (it.from && !seen.has(it.from)) push(idx.items, it.from, it); });
        (f.commitments || []).forEach((c) => { [c.owner, c.who].forEach((pid) => push(idx.commits, pid, c)); });
        (f.partner_notes || []).forEach((n) => push(idx.notes, n.pid, n));
        return idx;
      }).catch(() => null);
    }
    return feedP;
  };

  const noteLine = (n) => {
    const head = `[${n.on || dayOf(n.filed) || 'undated'}]`;
    const body = n.exact && Array.isArray(n.messages) && n.messages.length
      ? n.messages.map((m) => `${m.ours ? 'our side' + (m.sender && !/^our side$/i.test(m.sender) ? ' (' + m.sender + ')' : '') : m.unknown ? 'sender not shown' : 'them'}: “${clipRaw(m.text, 500)}”`).join(' / ')
      : clipRaw(n.story || n.text, 1200);
    return `${head} ${body}${n.next ? ' Next step noted: ' + clipRaw(n.next, 300) : ''}`;
  };

  const personFacts = (zid) => {
    const z = roster().get(zid);
    if (!z) return null;
    const out = [];
    const mtg = index('mtg_people', (r) => r.id).get(zid);
    out.push(`Name: ${z.name} | Title: ${z.title || 'not in Zoho'} | Company: ${z.account || 'not in Zoho'} | Priority: ${z.priority || 'not set'} | CRM owner: ${z.assigned || 'not assigned'} | Campaign: ${(z.camps || []).map((c) => CAMP[c] || c).join(', ') || 'none'} | LinkedIn connection in Zoho: ${z.li || 'not set'}${z.rel ? ' | Relationship Type: ' + z.rel : ''}${z.dnc ? ' | DO NOT CONTACT' : ''}`);
    if (mtg) {
      const days = (mtg.sources || []).map((s) => `${s.day} [${[s.zoho && 'Zoho', s.outlook && 'Outlook', s.fireflies && 'Fireflies'].filter(Boolean).join(', ')}]`);
      out.push(`Meetings held: ${intF(mtg.n || 0)}${days.length ? ' (' + days.slice(-12).join('; ') + ')' : ''}. Next meeting: ${mtg.next ? dayF(mtg.next) : 'none booked'}.`);
    } else {
      const now = new Date().toISOString();
      const ev = (group('meetings', (r) => r.Who_Id_id).get(zid) || []).filter((m) => m.Start_DateTime);
      const past = ev.filter((m) => m.Start_DateTime <= now).map((m) => dayOf(m.Start_DateTime));
      const next = ev.filter((m) => m.Start_DateTime > now).map((m) => m.Start_DateTime).sort()[0];
      if (ev.length) out.push(`Zoho meetings: ${intF(past.length)} past${past.length ? ' (' + past.slice(-10).join('; ') + ')' : ''}. Next meeting: ${next ? dayF(next) : 'none booked'}.`);
    }
    const mail = index('b2b_mail_people', (r) => r.id).get(zid);
    if (mail && mail.status) out.push(`Email: ${mail.status}; last from them ${dayOf(mail.last_in) || 'never'}; last from us ${dayOf(mail.last_out) || 'never'}${mail.last_out_by ? ' (' + mail.last_out_by + '@)' : ''}; ${intF(mail.n_in || 0)} in, ${intF(mail.n_out || 0)} out.`);
    const li = index('li_dm', (r) => r.contact_id).get(zid);
    if (li && li.status && li.status !== 'none') out.push(`LinkedIn with Mack (reviewed export): ${li.status}${li.reply_needed === true || li.reply_needed === 'true' ? ', a reply is owed' : ''}; last from them ${dayOf(li.last_in) || 'never'}; last from us ${dayOf(li.last_out) || 'never'}${li.note ? '; note: ' + clip(li.note, 200) : ''}.`);
    if (z.li_slug) {
      const sn = index('shruti_network', (r) => slugOf(r.url)).get(z.li_slug);
      const dm = sn ? parse(sn.dm) : null;
      if (dm && dm.status) out.push(`LinkedIn with Shruti (reviewed export): ${dm.status}${dm.reply_needed ? ', a reply is owed' : ''}; last message ${dayOf(dm.last) || 'unknown'}${dm.note ? '; note: ' + clip(dm.note, 200) : ''}${dm.respond ? '; how to respond: ' + clip(dm.respond, 200) : ''}.`);
      const grade = index('mack_network', (r) => slugOf(r.url)).get(z.li_slug) || sn;
      if (grade && grade.fit) out.push(`Partner fit, graded by hand from LinkedIn: ${grade.fit}${grade.type ? ', ' + grade.type : ''}${grade.why ? '; ' + clip(grade.why, 200) : ''}.`);
    }
    const ag = rowsOf('agreements').filter((a) => a.kind !== 'MNDA' && ((a.contact_id && str(a.contact_id) === zid) || (!a.contact_id && z.account_id && str(a.account_id) === str(z.account_id))));
    if (ag.length) out.push(`Referral agreement: ${ag.map((a) => `${a.state}${a.completed ? ', signed ' + dayOf(a.completed) : a.sent ? ', sent ' + dayOf(a.sent) : ''}`).join('; ')}.`);
    const deals = group('deals_tagged', (r) => r.contact_id).get(zid) || [];
    const acctDeals = z.account_id ? rowsOf('deals_tagged').filter((d) => str(d.account_id) === str(z.account_id) && str(d.contact_id) !== zid) : [];
    const dealLine = (d) => `${clip(d.deal, 70)} | ${d.deal_type || d.kind || ''} | stage ${d.stage_full || d.stage} | ${Number(d.amount) > 0 ? '$' + intF(d.amount) : 'no amount in CRM'} | updated ${dayOf(d.updated) || 'unknown'}`;
    if (deals.length) out.push('Deals on them:\n' + deals.slice(0, 8).map((d) => '- ' + dealLine(d)).join('\n'));
    if (acctDeals.length) out.push('Other deals on their company:\n' + acctDeals.slice(0, 6).map((d) => '- ' + dealLine(d)).join('\n'));
    const tasks = group('open_tasks', (r) => r.Who_Id_id).get(zid) || [];
    if (tasks.length) out.push('Open Zoho tasks:\n' + tasks.slice(0, 10).map((t) => `- ${clip(t.Subject, 140)} | due ${t.Due_Date || 'no date'}`).join('\n'));
    const brief = index('b2b_briefs', (r) => r.zoho_id).get(zid);
    if (brief) {
      const list = (v) => [].concat(v || []).filter(Boolean).map((x) => clip(x, 220)).join(' / ');
      out.push(`Partner meeting brief, from their recorded calls: talked about: ${list(brief.talked_about || brief.talked) || 'n/a'}. Still open: ${list(brief.still_open) || 'nothing noted'}. Ask next: ${list(brief.ask_next) || 'nothing noted'}.`);
    }
    /* the written meeting brief (meetbrief.js), so an answer agrees with what the team reads before the call; its
       personal notes are left out, as everywhere Claude is asked */
    const mb = window.CC_MEETBRIEF && typeof window.CC_MEETBRIEF.get === 'function' ? window.CC_MEETBRIEF.get(zid) : null;
    if (mb && !mb.thin) {
      const acts = (mb.actions || []).filter((a) => a.state === 'open').slice(0, 6).map((a) => `${clip(a.text, 120)}${a.owner ? ' (' + a.owner + ')' : ''}${a.due ? ', due ' + a.due : ''}`).join(' / ');
      out.push(`Meeting brief on file (written ${dayOf(mb.at)}${mb.meeting ? ' for the meeting on ' + mb.meeting.day : ''}): ${clip(mb.stage, 200)} Why they are coming (${mb.why && mb.why.kind === 'stated' ? 'stated by them' : 'inferred'}): ${clip(mb.why && mb.why.text, 260) || 'not on record'}. Planned ask: ${clip(mb.ask, 260) || 'not written'}. Open action items: ${acts || 'none on record'}.`);
    }
    const dr = index('fn_drafts', (r) => (r.kind_row === 'draft' ? r.zid : '')).get(zid);
    if (dr) out.push(`Suggested message on file (drafted ${dayOf(dr.at)} by the daily run, ${dr.channel} from ${dr.from}, ${str(dr.kind).replace('_', ' ')}): “${clipRaw((dr.subject ? 'Subject: ' + dr.subject + '\n' : '') + str(dr.message), 1500)}”${dr.basis ? ' Based on: ' + clip(dr.basis, 300) : ''}${dr.mood ? ` Their reaction to us, read from their own words: ${dr.mood}${dr.mood_quote ? ' (“' + clip(dr.mood_quote, 200) + '”' + (dr.mood_date ? ', ' + dr.mood_date : '') + ')' : ''}.` : ''}`);
    /* where things stand, as the daily run wrote it and held it to the record (Dec 17, 2026) */
    if (dr && dr.sit && (dr.sit.stands || dr.sit.who)) {
      const st = dr.sit;
      const bits = [clip(st.stands, 260)];
      if (st.who) bits.push('Who they are to us: ' + clip(st.who, 180));
      if (st.agreed) bits.push(`Agreed: ${clip(st.agreed, 200)}${st.agreed_quote ? ' (“' + clip(st.agreed_quote, 200) + '”)' : ''}`);
      if (st.wait_until) bits.push(`They asked us to wait until ${st.wait_until}${st.wait_quote ? ' (“' + clip(st.wait_quote, 200) + '”)' : ''}`);
      if (Array.isArray(st.works) && st.works.length) bits.push('Lands with them: ' + st.works.map((x) => clip(x.what, 120)).join('; '));
      if (Array.isArray(st.avoid) && st.avoid.length) bits.push('Avoid: ' + st.avoid.map((x) => clip(x.what, 120)).join('; '));
      out.push('Where things stand, from the daily run: ' + bits.filter(Boolean).join('. ') + '.');
    }
    if (dr && Array.isArray(dr.notes) && dr.notes.length) out.push('What the team changed before sending to them earlier: ' + dr.notes.map((n) => clip(n.text, 200)).join(' '));
    return { z, lines: out };
  };

  const personPack = async (zid) => {
    const facts = personFacts(zid);
    if (!facts) return null;
    const { z } = facts;
    const parts = ['PERSON (from Zoho CRM and the team’s records)', ...facts.lines];
    let seen = 0;
    const N = window.CC_NOTES;
    if (N && typeof N.timelineFor === 'function') {
      let tl = [];
      try { tl = N.timelineFor(rowsOf('contact_notes'), zid) || []; } catch (err) { tl = []; }
      if (tl.length) { seen += tl.length; parts.push('', `CONVERSATION NOTES, newest first (written up by our bot from screenshots and LinkedIn; ${intF(tl.length)} on file)`, ...tl.slice(0, 14).map(noteLine)); }
    }
    const wa = (group('wa_threads', (r) => r.zid).get(zid) || []).filter((t) => !t.internal);
    const waMsgs = wa.flatMap((t) => (t.msgs || []).map((m) => ({ at: m.at, side: m.side, by: m.by, t: m.t, chat: t.group ? t.chat : '' }))).sort((a, b) => str(b.at).localeCompare(str(a.at))).slice(0, 40);
    if (waMsgs.length) { seen += waMsgs.length; parts.push('', 'WHATSAPP, newest first', ...waMsgs.map((m) => `[${stamp(m.at)}] ${m.side === 'ours' ? 'our side' + (m.by ? ' (' + m.by + ')' : '') : m.side === 'theirs' ? 'them' : 'someone else in the group'}${m.chat ? ' in ' + clip(m.chat, 40) : ''}: ${clipRaw(m.t, 400)}`)); }
    const calls = (group('ff_summaries', (r) => r.zid).get(zid) || []).slice().sort((a, b) => str(b.at).localeCompare(str(a.at))).slice(0, 6);
    if (calls.length) { seen += calls.length; parts.push('', 'RECORDED CALLS, newest first (Fireflies’ own summaries; a summary covers everyone on the call)', ...calls.map((c) => `[${dayOf(c.at)}] ${clip(c.title, 90)}${c.mins ? ' (' + Math.round(c.mins) + ' min)' : ''}: ${clipRaw(c.summary, 1500)}${c.actions ? ' Action items: ' + clipRaw(c.actions, 900) : ''}`)); }
    const feed = await loadFeed();
    const p = feed ? feed.byZoho.get(zid) : null;
    if (p) {
      const commits = (feed.commits.get(p.id) || []).filter((c) => c.status === 'open');
      if (commits.length) parts.push('', 'OPEN COMMITMENTS found in conversations', ...commits.slice(0, 12).map((c) => `- ${clip(c.text, 240)}${c.due ? ' | due ' + dayOf(c.due) : ''}${c.owner && feed.name.get(c.owner) ? ' | owed by ' + feed.name.get(c.owner) : ''}`));
      const pn = (feed.notes.get(p.id) || []).slice().sort((a, b) => str(b.at).localeCompare(str(a.at)));
      if (pn.length) parts.push('', 'PARTNER NOTES the team dictated (internal)', ...pn.slice(0, 10).map((n) => `[${dayOf(n.at)}] ${clipRaw(n.text, 500)}`));
      const items = (feed.items.get(p.id) || []).filter((it) => it.src !== 'zoho_activity' && (it.text || it.sum)).slice().sort((a, b) => str(b.at).localeCompare(str(a.at)));
      if (items.length) {
        seen += items.length;
        const head = `HISTORY FROM EMAIL, CHATS AND CALLS, newest first (${intF(items.length)} on file)`;
        const lines = [];
        let room = 34000;
        for (const it of items) {
          const sender = it.from || ((it.p || []).find((x) => x[1] === 'sender') || [])[0] || null;
          const who = sender === p.id ? 'from them' : feed.ours.has(sender) ? `from our side${feed.name.get(sender) ? ' (' + feed.name.get(sender) + ')' : ''}` : sender && feed.name.get(sender) ? `from ${feed.name.get(sender)}` : '';
          const text = it.src === 'fireflies' ? (it.sum ? 'Summary: ' + clipRaw(it.sum, 1200) : clipRaw(it.text, 900)) : clipRaw(it.text || it.sum, 700);
          const line = `[${stamp(it.at)}] ${SRC[it.src] || it.src}${it.chat ? ' “' + clip(it.chat, 40) + '”' : ''} ${who}${it.title ? ' | ' + clip(it.title, 90) : ''}: ${text}`;
          if (line.length > room) break;
          room -= line.length; lines.push(line);
        }
        parts.push('', head, ...lines);
        if (lines.length < items.length) parts.push(`(${intF(items.length - lines.length)} older items left out for length)`);
      }
    }
    return { name: z.name, first: str(z.first || z.name).split(/\s+/)[0], text: clipRaw(parts.join('\n'), PACK_MAX), what: `everything on record with ${z.name}${seen ? ` (${intF(seen)} notes, messages and calls)` : ''}` };
  };

  /* ---------- records: a screen ---------- */
  const screenText = (id, cap) => {
    const sec = document.getElementById(id);
    if (!sec) return '';
    const t = str(sec.innerText).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter((l, i, a) => l || (i > 0 && a[i - 1])).join('\n').trim();
    return t.length > cap ? t.slice(0, cap) + '\n(the rest of the screen is left out for length)' : t;
  };
  const fit = (headLines, rowLines, tail, cap) => {
    const head = headLines.join('\n');
    const keep = [];
    let used = head.length + tail.length + 200;
    for (const l of rowLines) { if (used + l.length + 1 > cap) break; keep.push(l); used += l.length + 1; }
    return [head, ...keep, keep.length < rowLines.length ? `(${intF(rowLines.length - keep.length)} more people left out for length, lowest priority last)` : '', tail].filter(Boolean).join('\n');
  };
  const latestNote = () => {
    const N = window.CC_NOTES; const map = new Map();
    if (!N || typeof N.parseNote !== 'function') return map;
    for (const r of rowsOf('contact_notes')) {
      try { if (!N.isBotNote(r)) continue; const n = N.parseNote(r); if (!n.contactId || !n.on) continue; const k = str(n.contactId); const cur = map.get(k); if (!cur || str(n.on) > str(cur.on)) map.set(k, n); } catch (err) { /* one bad note never stops the rest */ }
    }
    return map;
  };

  const MEET = { perDay: 3, from: '2026-11-01' };
  const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const isWeekday = (d) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6; };
  const dowF = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const meetingLines = () => {
    const dnc = new Set(rowsOf('b2b_people').filter((p) => p.dnc).map((p) => str(p.id)));
    const live = rowsOf('mt3_meetings').filter((m) => m && (m.status === 'held' || m.status === 'scheduled') && /^\d{4}-\d{2}-\d{2}$/.test(str(m.day)) && !dnc.has(str(m.key).split('|')[0]));
    if (!live.length) return [];
    const today = ctDay(Date.now());
    if (!today) return [];
    const dow = new Date(today + 'T12:00:00Z').getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const mon = addDays(today, dow === 6 ? 2 : dow === 0 ? 1 : 1 - dow);
    const week = [0, 1, 2, 3, 4].map((i) => addDays(mon, i)).filter((d) => d >= MEET.from);
    if (!week.length) return [];
    const who = (list) => list.map((m) => { const pp = typeof m.people === 'string' ? parse(m.people) : m.people; const p = (Array.isArray(pp) ? pp[0] : null) || {}; return `${p.name || 'name not in the records'}${p.account ? ' (' + p.account + ')' : ''}`; }).join('; ');
    const on = (d, s) => live.filter((m) => m.day === d && m.status === s);
    let held = 0; let booked = 0;
    const perDay = week.map((d) => {
      const h = on(d, 'held'); const s = on(d, 'scheduled');
      held += h.length; booked += s.length;
      const parts = [];
      if (d <= today) parts.push(`${intF(h.length)} held${h.length ? ' (' + who(h) + ')' : ''}`);
      if (d >= today) parts.push(`${intF(s.length)} booked${s.length ? ' (' + who(s) + ')' : ''}`);
      return `- ${dowF(d)}${d === today ? ', today' : ''}: ${parts.join(', ')}, target ${MEET.perDay}`;
    });
    const target = week.length * MEET.perDay;
    const short = Math.max(0, target - held - booked);
    const mStart = [today.slice(0, 7) + '-01', MEET.from].sort().pop();
    const mEnd = addDays(addDays(today.slice(0, 7) + '-28', 4).slice(0, 7) + '-01', -1);
    let dueByToday = 0; let dueMonth = 0;
    for (let d = mStart; d <= mEnd; d = addDays(d, 1)) { if (!isWeekday(d)) continue; dueMonth += MEET.perDay; if (d <= today) dueByToday += MEET.perDay; }
    const monthHeld = live.filter((m) => m.status === 'held' && m.day >= mStart && m.day <= today).length;
    const monthName = new Date(today + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long' });
    return [
      `PARTNER MEETINGS AGAINST THE TARGET (target: ${MEET.perDay} held each weekday with partners at Priority 1 or 99, so ${intF(MEET.perDay * 5)} a week; one meeting per partner per Central-time day; held means a recorded call, a past event on a team calendar, or a Zoho Meeting marked Completed; booked means one still ahead)`,
      `${weekend ? 'Next week' : 'This week'} (week of ${dowF(mon)}): ${intF(held)} held, ${intF(booked)} booked ahead, target ${intF(target)}. ${short ? `${intF(short)} more to book to reach it.` : 'Held plus booked reaches the target.'}`,
      ...perDay,
      `${monthName} so far: ${intF(monthHeld)} held against ${intF(dueByToday)} due by today (${intF(dueMonth)} for the whole month).`,
      '',
    ];
  };

  const b2bPack = (tab) => {
    const people = rowsOf('b2b_people').filter((p) => !p.dnc);
    if (!people.length) return null;
    const mtg = index('mtg_people', (r) => r.id); const mail = index('b2b_mail_people', (r) => r.id); const li = index('b2b_li_people', (r) => r.id);
    const notes = latestNote();
    const ranked = window.CC_FOLLOW_VIEW && typeof window.CC_FOLLOW_VIEW.people === 'function' ? window.CC_FOLLOW_VIEW.people() : null;
    const rank = new Map((ranked || []).map((r, i) => [str(r.id), { i, r }]));
    const count = (pr) => people.filter((p) => str(p.priority) === pr).length;
    const owners = new Map();
    const PR = { 1: 0, 99: 1, 3: 2 };
    const rowsIn = people.filter((p) => ['1', '99', '3'].includes(str(p.priority)))
      .sort((a, b) => PR[str(a.priority)] - PR[str(b.priority)] || ((rank.get(str(a.id)) || { i: 1e9 }).i - (rank.get(str(b.id)) || { i: 1e9 }).i) || str(a.name).localeCompare(str(b.name)));
    const lines = rowsIn.map((p) => {
      const id = str(p.id); const m = mtg.get(id) || {}; const ml = mail.get(id) || {}; const l = li.get(id) || {}; const n = notes.get(id); const rk = rank.get(id);
      const owner = str(m.assigned || '').split(' ')[0] || 'not assigned';
      owners.set(owner, (owners.get(owner) || 0) + 1);
      const bits = [
        p.name, p.account || 'no company', clip(p.title, 50) || 'no title', 'P' + p.priority, 'owner ' + owner,
        `met ${intF(m.n || 0)}${m.last ? ', last ' + m.last : ''}${m.next ? ', next ' + dayOf(m.next) : ''}`,
        ml.status ? `email: ${ml.status}${ml.last_in ? ', them ' + dayOf(ml.last_in) : ''}${ml.last_out ? ', us ' + dayOf(ml.last_out) : ''}` : '',
        l.status && l.status !== 'none' ? `LinkedIn: ${l.status}${l.reply_needed ? ', reply owed' : ''}${l.last_in ? ', them ' + dayOf(l.last_in) : ''}${l.note ? ' (' + clip(l.note, 90) + ')' : ''}` : (p.li ? 'LinkedIn: ' + p.li : ''),
        n ? `last note ${n.on}${n.next ? ': next ' + clip(n.next, 110) : ''}` : '',
        rk ? `follow-up list: ${rk.r.band}, score ${rk.r.score}${rk.r.reaction && rk.r.reaction.label ? ', reaction ' + rk.r.reaction.label : ''}` : '',
        p.signed ? 'referral agreement signed' : p.deal_stage ? 'partner deal at ' + p.deal_stage : '',
        p.overdue ? `${p.overdue} overdue task${p.overdue === 1 ? '' : 's'}` : '',
      ];
      return '- ' + bits.filter(Boolean).join(' | ');
    });
    const head = [
      ...meetingLines(),
      'B2B REFERRAL PARTNER CAMPAIGN (contacts tagged for the campaign; Priority 9, 11 and Do Not Contact left out)',
      `People by Priority: P1 ${intF(count('1'))}, P3 ${intF(count('3'))}, P5 ${intF(count('5'))} (backlog, not listed below), P99 signed ${intF(count('99'))}.`,
      `CRM owners of the people listed: ${[...owners.entries()].sort((a, b) => b[1] - a[1]).map(([o, c]) => `${o} ${intF(c)}`).join(', ')}.`,
      'One line per person at Priority 1, 99 and 3. Fields: name | company | title | Priority | CRM owner | meetings held | email | LinkedIn | latest conversation note and its next step | place in the follow-up list | agreement or deal | overdue tasks.',
    ];
    const tail = '\nWHAT THE SCREEN SHOWS RIGHT NOW (figures and lists as displayed; lists that are closed are not included)\n' + screenText(tab, 22000);
    return { text: fit(head, lines, tail, PACK_MAX), what: `the B2B campaign: ${intF(lines.length)} partners at Priority 1, 3 and 99, and what this tab shows` };
  };

  const fnPack = (tab) => {
    const m = window.CC_FN_MODEL;
    const T = window.FN_TODAY || {};
    let lines = []; let head = [];
    if (m && Array.isArray(m.listed) && m.listed.length) {
      const pr = (r) => ({ 1: 0, 99: 1, 3: 2 }[str(r.priority)] ?? 3);
      lines = m.listed.slice().sort((a, b) => pr(a.r) - pr(b.r) || ((b.r.warmth && b.r.warmth.score) || 0) - ((a.r.warmth && a.r.warmth.score) || 0)).map((x) => {
        const r = x.r;
        return '- ' + [r.name, r.company || 'no company', clip(r.f && r.f.title, 50) || 'no title', r.priority ? 'P' + r.priority : 'no Priority', 'owner ' + (r.owner || 'not assigned'),
          typeof T.rolesLine === 'function' && (r.roles || []).length ? 'roles: ' + T.rolesLine(r.roles) : 'no role set',
          r.handoff ? 'also in the B2B campaign' : '',
          r.lastTouch ? `last contact ${r.lastTouch.day} by ${r.lastTouch.ch}${r.sinceTouch != null ? ' (' + r.sinceTouch + ' days ago)' : ''}` : 'no contact on record',
          r.warmth ? 'warmth ' + r.warmth.score : '', x.move && x.move.text ? 'next step: ' + clip(x.move.text, 140) : ''].filter(Boolean).join(' | ');
      });
      head = ['FOUNDER NETWORK (people a core teammate vouches for; the selection shown on the tab)', 'One line per person. Fields: name | company | title | Priority | CRM owner | roles | last contact | warmth (60+ warm, 40 to 59 cooling) | next step.'];
    } else {
      const notes = latestNote();
      const ppl = rowsOf('qa_contact_rows').filter((p) => /founder network/i.test(str(p.rel)) && !p.dnc && !['9', '11', '33'].includes(str(p.priority)));
      if (!ppl.length) return null;
      const pr = (p) => ({ 1: 0, 99: 1, 3: 2 }[str(p.priority)] ?? 3);
      lines = ppl.slice().sort((a, b) => pr(a) - pr(b) || str(a.name).localeCompare(str(b.name))).map((p) => { const n = notes.get(str(p.id)); return '- ' + [p.name, p.account || 'no company', clip(p.title, 50) || 'no title', p.priority ? 'P' + p.priority : 'no Priority', 'owner ' + (str(p.assigned).split(' ')[0] || 'not assigned'), 'Relationship Type: ' + p.rel, (p.camps || []).includes('rp') ? 'also in the B2B campaign' : '', n ? `last note ${n.on}${n.next ? ': next ' + clip(n.next, 110) : ''}` : ''].filter(Boolean).join(' | '); });
      head = ['FOUNDER NETWORK (people a core teammate vouches for; from Zoho Relationship Type)', 'One line per person. Fields: name | company | title | Priority | CRM owner | Relationship Type | latest conversation note and its next step.'];
    }
    const tail = '\nWHAT THE SCREEN SHOWS RIGHT NOW (figures and lists as displayed; lists that are closed are not included)\n' + screenText(tab, 22000);
    return { text: fit(head, lines, tail, PACK_MAX), what: `the Founder Network: ${intF(lines.length)} people, and what this tab shows` };
  };

  const dealsPack = (tab) => {
    const deals = rowsOf('deals_tagged');
    if (!deals.length) return null;
    const open = (d) => !/^closed/i.test(str(d.stage));
    const cut = Date.now() - 150 * 864e5;
    const keep = deals.filter((d) => open(d) || !(ms(d.updated) < cut)).sort((a, b) => Number(open(b)) - Number(open(a)) || str(b.updated).localeCompare(str(a.updated)));
    const lines = keep.map((d) => '- ' + [clip(d.deal, 80), d.deal_type || d.kind || 'no Deal Type', 'stage ' + (d.stage_full || d.stage), Number(d.amount) > 0 ? '$' + intF(d.amount) : 'no amount in CRM', d.account || 'no account', d.contact || 'no contact', d.campaign || '', `created ${dayOf(d.created) || 'unknown'}`, `updated ${dayOf(d.updated) || 'unknown'}`].filter(Boolean).join(' | '));
    const head = ['DEALS IN ZOHO (every open deal, and closed ones updated in the last 150 days)', 'One line per deal. Fields: deal | Deal Type | stage | amount | account | contact | campaign | created | last updated. A deal with no amount is not worth $0; nobody has entered it.'];
    const tail = '\nWHAT THE SCREEN SHOWS RIGHT NOW (figures and lists as displayed; lists that are closed are not included)\n' + screenText(tab, 22000);
    return { text: fit(head, lines, tail, PACK_MAX).replace('more people left out', 'more deals left out'), what: `${intF(lines.length)} deals from Zoho, and what this tab shows` };
  };

  /* The Sales process tab: the three chains stage by stage as the tab works them out (artifact/gaps.js), then the screen. */
  const gapsPack = (tab) => {
    const V = window.CC_GAPS_VIEW;
    if (!V || typeof V.text !== 'function') return null;
    const tail = '\n\nWHAT THE SCREEN SHOWS RIGHT NOW (figures and lists as displayed; lists that are closed are not included)\n' + screenText(tab, 22000);
    return { text: (V.text() + tail).slice(0, PACK_MAX), what: 'each campaign’s stages against their targets, the work sitting in each, and what this tab shows' };
  };

  const SCREENS = {
    gaps: { pack: gapsPack, what: 'each campaign’s stages against their targets, the work sitting in each, and what this tab shows', starters: ['Where is each campaign held back, and what would move it this week?', 'Which stages are short only because the one before sends too few?', 'What do our recorded calls miss most often?'] },
    today: { pack: b2bPack, what: 'the B2B campaign (its partners at Priority 1, 3 and 99) and what this tab shows', starters: ['Who should I message first today, and why?', 'Which Priority 1 partners are going quiet?', 'Where do we stand against this week’s meeting target?'] },
    rp: { pack: b2bPack, what: 'the B2B campaign (its partners at Priority 1, 3 and 99) and what this tab shows', starters: ['What is holding the B2B campaign back right now?', 'Which partners are closest to signing?', 'Who has met us and has no next step?'] },
    ref: { pack: b2bPack, what: 'the B2B campaign (its partners at Priority 1, 3 and 99) and what this tab shows', starters: ['Which partners have referred business and what came of it?', 'Who should we ask for an introduction next?'] },
    fn: { pack: fnPack, what: 'the Founder Network people and what this tab shows', starters: ['Who do we owe a reply or a follow-up?', 'Which relationships are cooling and worth a note this week?', 'Who is closest to becoming a client?'] },
    deals: { pack: dealsPack, what: 'the deals in Zoho and what this tab shows', starters: ['Which open deals are stale, and what is the next step on each?', 'How far are we from the 90-day target, and what could close it?', 'Which deals are missing an amount or a referrer?'] },
    pipeline: { pack: dealsPack, what: 'the deals in Zoho and what this tab shows', starters: ['Summarize the open pipeline by stage.', 'Which deals have not moved in two weeks?'] },
  };
  const activeTab = () => { const t = document.querySelector('.cc-tab[aria-selected="true"]'); return t ? { id: t.dataset.tab, title: one(t.textContent) } : { id: '', title: 'the dashboard' }; };
  const screenPack = () => {
    const tab = activeTab();
    const conf = SCREENS[tab.id] || {};
    let p = null;
    try { p = conf.pack ? conf.pack(tab.id) : null; } catch (err) { p = null; }
    if (!p) {
      const t = screenText(tab.id, 60000);
      p = t ? { text: `WHAT THE “${tab.title}” TAB SHOWS RIGHT NOW (figures and lists as displayed; lists that are closed are not included)\n${t}`, what: `what the ${tab.title} tab shows on screen` } : null;
    }
    return p ? Object.assign({ screen: tab.title, key: tab.id, starters: conf.starters || ['Summarize what this tab shows.', 'What needs attention here?'] }, p) : null;
  };

  /* ---------- a conversation (the header dialog and the brief) ---------- */
  const chats = new Map();
  const answerNode = (text) => {
    const box = el('div', 'cc-ask-a');
    let ul = null;
    str(text).split('\n').forEach((raw) => {
      const l = raw.trim();
      if (!l) { ul = null; return; }
      if (/^[-•]\s+/.test(l)) { if (!ul) { ul = el('ul'); box.append(ul); } ul.append(el('li', null, l.replace(/^[-•]\s+/, ''))); return; }
      ul = null;
      box.append(el('p', /^message:?$/i.test(l) ? 'cc-ask-mlab' : null, l));
    });
    const acts = el('div', 'cc-ask-acts');
    const copy = (label, value) => { const b = btn('cc-chip', label, () => { if (navigator.clipboard) navigator.clipboard.writeText(value); b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1500); }); return b; };
    const m = /(?:^|\n)message:?[ \t]*\n?([\s\S]+)$/i.exec(str(text));
    if (m && m[1].trim()) acts.append(copy('Copy the message', m[1].trim()));
    acts.append(copy(m ? 'Copy all' : 'Copy', str(text).trim()));
    box.append(acts);
    return box;
  };
  const chat = (key, opts) => {
    let st = chats.get(key);
    if (!st) { st = { turns: [], busy: false, err: '', typed: '', what: '' }; chats.set(key, st); }
    const root = el('div', 'cc-ask-chat');
    const scope = el('p', 'cc-ask-scope');
    const log = el('div', 'cc-ask-log'); log.setAttribute('aria-live', 'polite');
    const starters = el('div', 'cc-ask-starters');
    const form = el('form', 'cc-ask-form');
    const ta = el('textarea', 'cc-ask-in'); ta.rows = 2; ta.placeholder = opts.placeholder; ta.setAttribute('aria-label', opts.placeholder); ta.maxLength = 2000;
    const send = el('button', 'cc-ask-send', 'Ask'); send.type = 'submit';
    form.append(ta, send);
    const foot = el('p', 'cc-ask-foot');
    root.append(scope, log, starters, form, foot);
    const paint = () => {
      scope.textContent = `Claude reads ${st.what || opts.what()}.`;
      log.replaceChildren();
      st.turns.forEach((t) => { log.append(el('p', 'cc-ask-q', t.q), answerNode(t.a)); });
      if (st.busy) { log.append(el('p', 'cc-ask-q', st.busy), el('p', 'cc-ask-wait', st.stage || 'Claude is reading the records…')); }
      if (st.err) log.append(el('p', 'cc-ask-err', st.err));
      starters.replaceChildren();
      if (!st.turns.length && !st.busy) opts.starters().forEach((q) => starters.append(btn('cc-chip cc-ask-starter', q, () => go(q))));
      if (st.turns.length && !st.busy) starters.append(btn('cc-chip', 'Start over', () => { st.turns = []; st.err = ''; paint(); ta.focus(); }));
      ta.disabled = Boolean(st.busy); send.disabled = Boolean(st.busy);
      if (ta.value !== st.typed) ta.value = st.typed;
      ident().then((id) => { foot.textContent = id ? usageLine(id) : NO_LOGIN; if (!id) { ta.disabled = true; send.disabled = true; } });
      log.scrollTop = log.scrollHeight;
    };
    const go = async (q) => {
      const ask = one(q);
      if (!ask || st.busy) return;
      st.busy = ask; st.err = ''; st.typed = ''; st.stage = 'Gathering the records…'; paint();
      try {
        const pack = await opts.pack();
        if (!pack || !pack.text) throw new Error('There is nothing on this screen for Claude to read yet. Wait for the data to load and try again.');
        st.what = pack.what; st.stage = 'Claude is reading the records…'; paint();
        const j = await api('POST', '/ask', { kind: opts.kind, ask, context: pack.text, screen: pack.screen || opts.screen || '', turns: st.turns.slice(-6) });
        lastUsage = j.usage || lastUsage;
        st.turns.push({ q: ask, a: str(j.answer) + (j.cut ? '\n(The answer was cut off at its length limit. Ask for the rest.)' : '') });
      } catch (err) { st.err = err && err.message ? err.message : 'Something went wrong. Try again.'; st.typed = ask; }
      st.busy = false; st.stage = '';
      /* the box may have been redrawn while Claude was working: repaint whichever copy is on the page now */
      (st.live || paint)();
    };
    st.live = paint;
    ta.addEventListener('input', () => { st.typed = ta.value; });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(ta.value); } });
    form.addEventListener('submit', (e) => { e.preventDefault(); go(ta.value); });
    paint();
    return { root, focus: () => ta.focus() };
  };

  /* ---------- the header button and its dialog ---------- */
  const dlg = el('dialog', 'cc-ask-dlg');
  const panel = el('div', 'cc-ask-panel');
  dlg.append(panel);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const openScreen = () => {
    const tab = activeTab();
    const head = el('header', 'cc-ask-head');
    const h = el('h2', null, `Ask Claude about ${tab.title}`); h.id = 'cc-ask-title';
    head.append(h, btn('cc-chip', 'Close', () => dlg.close()));
    const c = chat('screen:' + tab.id, {
      kind: 'insights', screen: tab.title, placeholder: `Ask about ${tab.title}…`,
      what: () => (SCREENS[tab.id] || {}).what || `what the ${tab.title} tab shows on screen`,
      starters: () => (SCREENS[tab.id] || {}).starters || ['Summarize what this tab shows.', 'What needs attention here?'],
      pack: async () => screenPack(),
    });
    panel.replaceChildren(head, c.root);
    dlg.setAttribute('aria-labelledby', 'cc-ask-title');
    if (!dlg.open) dlg.showModal();
    c.focus();
  };
  const mountButton = () => {
    if (document.getElementById('cc-ask-open')) return;
    const host = document.getElementById('cc-find');
    if (!host) return;
    const b = btn('cc-ask-open', 'Ask Claude', openScreen);
    b.id = 'cc-ask-open';
    b.title = 'Ask Claude about the tab that is open';
    host.classList.add('cc-ask-on');
    host.append(b);
    document.body.append(dlg);
  };

  /* ---------- the brief ---------- */
  const briefBox = () => {
    const pnl = document.querySelector('dialog.cc-fd-dlg[open] .cc-fd-panel');
    if (!pnl || pnl.querySelector('.cc-ask-brief')) return;
    const head = pnl.querySelector('.cc-fd-head');
    const link = head && head.querySelector('a[href*="/Contacts/"]');
    const m = link && /\/Contacts\/(\d+)/.exec(link.getAttribute('href'));
    if (!m) return;
    const zid = m[1];
    const z = roster().get(zid);
    if (!z || z.dnc) return;
    const first = str(z.first || z.name).split(/\s+/)[0];
    const box = el('section', 'cc-ask-brief');
    box.append(el('h3', null, `Ask Claude about ${first}`));
    box.append(chat('person:' + zid, {
      kind: 'person', screen: 'the contact brief', placeholder: `Ask about ${first}, or ask for a message to send…`,
      what: () => `everything on record with ${z.name}`,
      starters: () => ['Where do we stand with them?', 'What should we say next, and on which channel?', 'Draft a short follow-up.'],
      pack: () => personPack(zid),
    }).root);
    /* under Insights, so the brief still opens on where things stand (Hemang, Dec 7, 2026) */
    (pnl.querySelector('.cc-fd-ins') || head).after(box);
  };

  /* ---------- drafts: ask for a change, and keep the team's latest ---------- */
  const drafts = { map: new Map(), at: 0, p: null, ok: false };
  const loadDrafts = (force) => {
    if (drafts.p) return drafts.p;
    if (!force && drafts.ok && Date.now() - drafts.at < DRAFTS_FRESH_MS) return Promise.resolve();
    /* a login with only part of the data has no team edits to read: the backend refuses it */
    if (window.CC_SCOPE && window.CC_SCOPE.full === false) { drafts.map = new Map(); drafts.ok = true; drafts.at = Date.now(); return Promise.resolve(); }
    drafts.p = api('GET', '/drafts').then((j) => { drafts.map = new Map((j.drafts || []).map((d) => [str(d.zid), d])); drafts.ok = true; drafts.at = Date.now(); })
      .catch(() => { /* the daily drafts still show; asking for a change says what is wrong */ })
      .then(() => { drafts.p = null; document.querySelectorAll('textarea[data-ask="1"]').forEach((ta) => { if (ta.ccAsk) ta.ccAsk.sync(); }); });
    return drafts.p;
  };
  const draftState = new Map();
  const zidNear = (ta) => {
    if (ta.dataset.zid) return ta.dataset.zid;
    const tr = ta.closest('tr');
    if (tr) { const c = tr.querySelector('[data-cid]') || (tr.previousElementSibling && tr.previousElementSibling.querySelector('[data-cid]')); return c ? c.dataset.cid : null; }
    let n = ta.parentElement;
    for (let i = 0; i < 6 && n; i += 1, n = n.parentElement) { const ids = new Set([...n.querySelectorAll('[data-cid]')].map((x) => x.dataset.cid)); if (ids.size === 1) return [...ids][0]; if (ids.size > 1) return null; }
    return null;
  };
  const sizeTa = (ta) => { ta.rows = Math.min(14, Math.max(4, Math.ceil(ta.value.length / 80) + 1 + Math.round((ta.value.match(/\n/g) || []).length / 2))); };
  const whoHow = (d) => `${d.by === 'Team' ? 'the team login' : d.by}${d.how === 'claude' ? ' with Claude' : ''} on ${dayF(d.at)}`;
  const decorate = (ta) => {
    ta.dataset.ask = '1';
    const zid = zidNear(ta);
    if (!zid || !/^\d{6,24}$/.test(zid)) return;
    const daily = index('fn_drafts', (r) => (r.kind_row === 'draft' ? r.zid : '')).get(zid) || null;
    const z = roster().get(zid);
    if (z && z.dnc) return;
    const baseText = ta.value;
    let st = draftState.get(zid);
    if (!st) { st = { busy: false, note: '', err: '', typed: '', prev: null, view: 'auto', force: null, justSet: false }; draftState.set(zid, st); }
    const box = el('div', 'cc-ask-draft');
    const status = el('p', 'cc-ask-status');
    const row = el('form', 'cc-ask-row');
    const input = el('input', 'cc-ask-change'); input.type = 'text'; input.maxLength = 600; input.placeholder = 'Ask Claude to change this: shorter, warmer, mention the last call…'; input.setAttribute('aria-label', `Ask Claude to change the message${z ? ' for ' + z.name : ''}`);
    const go = el('button', 'cc-chip cc-ask-go', 'Revise'); go.type = 'submit';
    row.append(input, go);
    const note = el('p', 'cc-ask-note'); note.setAttribute('aria-live', 'polite');
    const acts = el('div', 'cc-ask-acts');
    box.append(status, row, note, acts);
    ta.after(box);

    const savedNow = () => drafts.map.get(zid) || null;
    const savedIsNewer = (s) => Boolean(s) && !(daily && ms(daily.at) > ms(s.at));
    const shown = () => { const s = savedNow(); if (!s) return 'daily'; if (st.view === 'daily' || st.view === 'saved') return st.view; return savedIsNewer(s) ? 'saved' : 'daily'; };
    const setText = (t) => { ta.value = t; sizeTa(ta); };
    const sync = () => {
      const s = savedNow();
      const mine = ta.value !== baseText && !(s && ta.value === s.text);
      /* never replace what someone is typing; otherwise show the newer of the team's edit and the daily draft */
      if (st.force != null) { setText(st.force); st.force = null; }
      else if (!mine || st.justSet) setText(shown() === 'saved' && s ? s.text : baseText);
      st.justSet = false;
      status.replaceChildren();
      if (s) {
        const newer = savedIsNewer(s);
        const onSaved = ta.value === s.text;
        status.append(document.createTextNode(onSaved
          ? `Edited by ${whoHow(s)}${s.ask ? ` (asked: “${clip(s.ask, 80)}”)` : ''}. Everyone sees this version. `
          : newer ? `Showing the daily draft. An edit by ${whoHow(s)} is saved. ` : `The daily run redrafted this after an edit by ${whoHow(s)}. `));
        status.append(btn('cc-ask-link', onSaved ? 'Show the daily draft' : 'Show the edit', () => { st.view = onSaved ? 'daily' : 'saved'; st.justSet = true; sync(); }));
        if (canSave()) status.append(document.createTextNode(' '));
        if (canSave()) status.append(btn('cc-ask-link', 'Discard the edit', async () => { try { await api('DELETE', '/drafts?zid=' + encodeURIComponent(zid)); drafts.map.delete(zid); st.view = 'auto'; st.note = 'The edit is discarded; the daily draft is back for everyone.'; st.err = ''; st.justSet = true; } catch (err) { st.err = err.message; } sync(); }));
      }
      note.textContent = st.err || st.note || (st.busy ? st.busy : '');
      note.classList.toggle('cc-ask-err', Boolean(st.err));
      input.disabled = Boolean(st.busy); go.disabled = Boolean(st.busy);
      if (input.value !== st.typed) input.value = st.typed;
      acts.replaceChildren();
      const cur = ta.value.trim();
      if (st.prev != null && st.prev !== ta.value && !st.busy) acts.append(btn('cc-chip', 'Undo', undo));
      if (canSave() && cur && cur !== baseText.trim() && !(s && cur === s.text.trim()) && !st.busy) acts.append(btn('cc-chip', 'Save my edit for everyone', save));
    };
    const liveSync = () => { const live = ta.isConnected ? ta : document.querySelector(`textarea[data-ask="1"][data-ask-zid="${zid}"]`); if (live && live.ccAsk) live.ccAsk.sync(); };
    const fail = (err) => { st.err = err && err.message ? err.message : 'Something went wrong. Try again.'; st.busy = false; liveSync(); };
    const revise = async () => {
      const ask = one(input.value);
      if (!ask || st.busy) return;
      st.busy = 'Reading their history…'; st.err = ''; st.note = ''; st.typed = ''; sync();
      try {
        const text = ta.value;
        const pack = await personPack(zid);
        if (!pack) throw new Error('This contact is not in today’s data, so there is nothing for Claude to read.');
        st.busy = 'Claude is revising the message…'; liveSync();
        const j = await api('POST', '/ask', { kind: 'draft', ask, context: pack.text, text, draft: { zid, name: pack.name, channel: daily ? daily.channel : '', from: daily ? daily.from : (window.CC_ME || ''), base_at: daily ? daily.at : null } });
        lastUsage = j.usage || lastUsage;
        st.busy = false;
        if (j.message && j.message.trim() !== text.trim()) {
          st.prev = text;
          if (j.saved) { drafts.map.set(zid, j.saved); st.view = 'saved'; st.justSet = true; } else st.force = j.message;
          st.note = (j.note || 'Revised.') + (j.saved ? '' : ' ' + (canSave() ? 'It could not be saved for the team; copy it from here.' : NO_SAVE));
        } else st.note = j.note || 'Claude left the message as it was.';
        liveSync();
      } catch (err) { st.typed = ask; fail(err); }
    };
    const save = async () => {
      const text = ta.value.trim();
      if (!text || st.busy) return;
      st.busy = 'Saving…'; st.err = ''; sync();
      try { const j = await api('POST', '/drafts', { zid, text, base_at: daily ? daily.at : null }); drafts.map.set(zid, j.saved); st.view = 'saved'; st.note = 'Saved. Everyone sees this version now.'; st.busy = false; st.justSet = true; liveSync(); } catch (err) { fail(err); }
    };
    const undo = async () => {
      const back = st.prev; st.prev = null;
      if (back == null) return;
      /* nothing was saved for the team, so the earlier version comes back on this screen only */
      if (!canSave()) { st.force = back; st.note = 'The earlier version is back.'; st.err = ''; liveSync(); return; }
      st.busy = 'Putting the earlier version back…'; st.err = ''; sync();
      try {
        if (back.trim() === baseText.trim()) { await api('DELETE', '/drafts?zid=' + encodeURIComponent(zid)); drafts.map.delete(zid); st.view = 'auto'; }
        else { const j = await api('POST', '/drafts', { zid, text: back.trim(), base_at: daily ? daily.at : null }); drafts.map.set(zid, j.saved); st.view = 'saved'; }
        st.note = 'The earlier version is back.'; st.busy = false; st.justSet = true; liveSync();
      } catch (err) { fail(err); }
    };
    row.addEventListener('submit', (e) => { e.preventDefault(); revise(); });
    input.addEventListener('input', () => { st.typed = input.value; });
    ta.addEventListener('input', () => { st.justSet = false; sync(); });
    ta.dataset.askZid = zid;
    ta.ccAsk = { sync };
    ident().then((id) => {
      if (!id) { row.hidden = true; status.textContent = NO_LOGIN; return; }
      sync();
      loadDrafts(false);
    });
  };

  /* ---------- watching the page ---------- */
  let queued = false;
  const scan = () => {
    queued = false;
    mountButton();
    document.querySelectorAll('textarea.cc-ft-ta:not([data-ask]), textarea.cc-fu-ta:not([data-ask])').forEach((ta) => { try { decorate(ta); } catch (err) { /* a draft box that cannot be read is left as it was */ } });
    try { briefBox(); } catch (err) { /* the brief still opens without it */ }
  };
  const queue = () => { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(scan); } };
  const start = () => { scan(); new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); };
  window.CC_ASK = { personPack, screenPack, open: openScreen };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
