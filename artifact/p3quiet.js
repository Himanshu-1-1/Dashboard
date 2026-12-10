/* Priority 3, connected, and no reply to our last message (Shruti, Dec 9, 2026 Sales Engine call: Mack's Priority 3
   backlog had read 274 for a week, because the 45-day check beside this one covers only connection requests still
   pending, and his people are already connected; she asked for the same 45-day filter on them so she can clear the
   ones who never answer to Priority 9).

   Who: B2B prospects at Priority 3 whose LI Connect is Connected (p3_state), not Do Not Contact.
   Listed: our last message to them is QUIET_DAYS = 45 or more days old, nothing has come from them since, no meeting
   was held since and none is booked. Oldest silence first. Someone we wrote to more recently is counted as still
   inside the 45 days; someone we have never written to on any channel the dashboard reads is counted as not written
   to yet. Neither is listed.
   What "our last message" and "from them" are read from, each only when the build carries it: Mack's reviewed
   LinkedIn conversations (li_dm, a hand-made export), LinkedIn threads with messages both ways on Mack's or Shruti's
   account (li_twoway), the Chief of Staff bot's conversation notes (per message), team email (b2b_mail_people) and
   one-to-one WhatsApp threads (wa_threads). The card names how old the LinkedIn export is, because a reply after it
   that the bot did not capture is not here: check the profile before moving anyone.

   Each row says Move to Priority 9; zoho-change.js recognizes the table by its "Days with no reply" column and adds
   Set Priority 9 in Zoho for a login that may change Zoho, one person at a time, confirmed. Nothing moves on its own.
   It follows the Priority 3 panel's CRM Owner tab. Public site only; loads after p3check.js. Read-only. */
(() => {
  if (window.CC_P3QUIET) return;
  window.CC_P3QUIET = true;

  const QUIET_DAYS = 45;
  const NO_OWNER = 'Not assigned';
  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const CT = 'America/Chicago';
  const ctDay = (t) => { if (!t) return null; const s = String(t); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; const ms = Date.parse(s); return Number.isFinite(ms) ? new Date(ms).toLocaleDateString('en-CA', { timeZone: CT }) : null; };
  const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: CT });
  const dayMs = (s) => Date.parse(String(s).slice(0, 10) + 'T12:00:00Z');
  const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
  const dayF = (s) => new Date(dayMs(s)).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  const intF = (n) => Number(n).toLocaleString('en-US');
  const plural = (n, one, many) => `${intF(n)} ${n === 1 ? one : many}`;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dataOf = (id) => { try { return (window.dash && window.dash.data(id)) || { status: 'loading' }; } catch (err) { return { status: 'error' }; } };
  const ok = (id) => dataOf(id).status === 'ok';
  const rowsOf = (id) => (ok(id) ? dataOf(id).data || [] : []);
  const zlink = (module, id, text) => { const a = el('a', 'cc-zlink', text); a.href = ZOHO + module + '/' + id; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open in Zoho CRM'; return a; };

  let open = false;
  let root = null;
  let btn = null;
  let body = null;
  const mount = () => {
    const panel = document.getElementById('b2-p3');
    if (!panel) return false;
    if (root && panel.contains(root)) return true;
    root = el('div', 'cc-p3c');
    root.id = 'b2-p3-quiet';
    btn = el('button', 'cc-p3c-head');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'b2-p3-quiet-body');
    btn.addEventListener('click', () => { open = !open; render(); });
    body = el('div', 'cc-p3c-body');
    body.id = 'b2-p3-quiet-body';
    body.hidden = true;
    root.append(btn, body);
    const after = document.getElementById('b2-p3-inactive');
    const note = panel.querySelector('.cc-p3-note');
    if (after && panel.contains(after)) after.after(root); else if (note) panel.insertBefore(root, note); else panel.append(root);
    return true;
  };

  /* The newest day each side wrote, per Zoho contact id, across every source the build carries. */
  const sides = (contacts) => {
    const by = new Map();
    const put = (id, side, day, ch) => {
      const d = ctDay(day);
      if (!id || !d) return;
      id = String(id);
      let e = by.get(id);
      if (!e) { e = { ours: null, oursCh: null, theirs: null, theirsCh: null }; by.set(id, e); }
      if (!e[side] || d > e[side]) { e[side] = d; e[side + 'Ch'] = ch; }
    };
    const used = [];
    let liAsOf = null;
    const dm = rowsOf('li_dm');
    if (dm.length) used.push('LinkedIn (Mack’s export)');
    dm.forEach((r) => { put(r.contact_id, 'ours', r.last_out, 'LinkedIn'); put(r.contact_id, 'theirs', r.last_in, 'LinkedIn'); const a = ctDay(r.as_of); if (a && (!liAsOf || a > liAsOf)) liAsOf = a; });
    const tw = rowsOf('li_twoway').filter((r) => r && r.kind === 'twoway' && r.slug);
    if (tw.length) {
      const bySlug = new Map();
      contacts.forEach((c, id) => { if (c.li_slug) bySlug.set(String(c.li_slug).toLowerCase(), id); });
      tw.forEach((r) => { const id = bySlug.get(String(r.slug).toLowerCase()); if (!id) return; put(id, 'ours', r.last_out, 'LinkedIn'); put(id, 'theirs', r.last_in, 'LinkedIn'); });
    }
    const N = window.CC_NOTES;
    if (N && typeof N.lastSides === 'function' && ok('contact_notes')) {
      const notes = rowsOf('contact_notes').filter((r) => N.isBotNote(r)).map((r) => { try { return N.parseNote(r); } catch (err) { return null; } }).filter(Boolean);
      if (notes.length) used.push('the bot’s conversation notes');
      N.lastSides(notes).forEach((e, id) => { put(id, 'ours', e.ours, 'Conversation note'); put(id, 'theirs', e.theirs, 'Conversation note'); });
    }
    const mail = rowsOf('b2b_mail_people');
    if (mail.some((r) => r.last_out || r.last_in)) used.push('team email');
    mail.forEach((r) => { put(r.id, 'ours', r.last_out, 'Email'); put(r.id, 'theirs', r.last_in, 'Email'); });
    const wa = rowsOf('wa_threads').filter((t) => t && !t.internal && t.one && !t.group && (!t.mod || t.mod === 'Contacts'));
    if (wa.length) used.push('one-to-one WhatsApp');
    wa.forEach((t) => { put(t.zid, 'ours', t.last_ours, 'WhatsApp'); put(t.zid, 'theirs', t.last_theirs, 'WhatsApp'); });
    /* a message a teammate marked as sent on a channel nothing above reads (marks.js) */
    const sent = window.CC_SENT ? window.CC_SENT.all() : [];
    if (sent.length) used.push('messages the team marked as sent');
    sent.forEach((m) => put(m.zid, 'ours', m.day + 'T18:00:00Z', m.channel + ', marked sent'));
    return { by, used, liAsOf };
  };

  const build = () => {
    if (!ok('p3_state') || !ok('qa_contact_rows')) return null;
    const contacts = new Map(rowsOf('qa_contact_rows').map((r) => [String(r.id), r]));
    const owner = window.CC_P3_OWNER || 'All';
    const today = todayCT();
    const { by, used, liAsOf } = sides(contacts);
    const met = new Map(rowsOf('mtg_people').map((m) => [String(m.id), m]));
    const all = rowsOf('p3_state').filter((p) => p.priority === '3' && p.li === 'Connected').map((p) => {
      const id = String(p.id);
      const c = contacts.get(id) || {};
      const e = by.get(id) || {};
      const m = met.get(id) || {};
      return {
        id, name: p.name || c.name || 'Contact ' + id, account: p.account || c.account || null, account_id: p.account_id || c.account_id || null,
        assigned: c.assigned || null, dnc: Boolean(c.dnc), ours: e.ours || null, oursCh: e.oursCh || null, theirs: e.theirs || null, theirsCh: e.theirsCh || null,
        lastMeet: m.last || null, next: m.next || null, days: e.ours ? daysBetween(e.ours, today) : null,
      };
    }).filter((r) => !r.dnc && (owner === 'All' || (r.assigned || NO_OWNER) === owner));
    const answered = (r) => (r.theirs && r.theirs >= r.ours) || (r.lastMeet && r.lastMeet >= r.ours) || Boolean(r.next);
    const written = all.filter((r) => r.ours);
    const due = written.filter((r) => r.days >= QUIET_DAYS && !answered(r)).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
    return {
      owner, all, due, used, liAsOf,
      never: all.length - written.length,
      young: written.filter((r) => r.days < QUIET_DAYS && !answered(r)).length,
      live: written.filter(answered).length,
    };
  };

  const table = (list) => {
    const tbl = el('table', 'cc-tbl cc-p3c-tbl');
    const thead = el('thead'); const hr = el('tr');
    ['Name', 'Company', 'Our last message', 'Days with no reply', 'Their last message', 'CRM Owner', 'Next step'].forEach((h) => { const th = el('th', null, h); th.scope = 'col'; hr.append(th); });
    thead.append(hr); tbl.append(thead);
    const tb = el('tbody');
    list.forEach((r) => {
      const tr = el('tr');
      const n = el('td'); n.append(zlink('Contacts', r.id, r.name));
      const a = el('td'); if (r.account_id) a.append(zlink('Accounts', r.account_id, r.account)); else a.textContent = r.account || 'No company';
      const o = el('td'); o.append(document.createTextNode(dayF(r.ours)), el('span', 'cc-p3c-src', r.oursCh || ''));
      const t = el('td'); if (r.theirs) t.append(document.createTextNode(dayF(r.theirs)), el('span', 'cc-p3c-src', (r.theirsCh || '') + ', before ours')); else t.textContent = 'Never';
      tr.append(n, a, o, el('td', null, intF(r.days)), t, el('td', null, r.assigned || NO_OWNER), el('td', 'cc-p3q-step', 'Check their LinkedIn, then move to Priority 9 '));
      tb.append(tr);
    });
    tbl.append(tb);
    return tbl;
  };

  const TITLE = `Connected, no reply to our last message in ${QUIET_DAYS}+ days`;
  const render = () => {
    if (!mount()) return;
    const d = build();
    btn.replaceChildren(el('span', 'cc-p3c-chev'));
    if (!d) {
      btn.append(el('span', 'cc-p3c-title', TITLE), el('span', 'cc-p3c-count', '…'));
      btn.disabled = true; body.hidden = true; btn.setAttribute('aria-expanded', 'false');
      return;
    }
    btn.disabled = false;
    const who = d.owner === 'All' ? '' : ` (${d.owner === NO_OWNER ? 'no CRM Owner' : d.owner})`;
    btn.append(el('span', 'cc-p3c-title', TITLE + who), el('span', 'cc-p3c-count', intF(d.due.length)));
    root.classList.toggle('cc-p3c-has', d.due.length > 0);
    btn.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    if (!open) return;
    const parts = [];
    const age = d.liAsOf ? daysBetween(d.liAsOf, todayCT()) : null;
    parts.push(el('p', 'cc-b2-insight', `Priority 3 prospects who are connected on LinkedIn, whom we wrote to ${QUIET_DAYS} days ago or more, and who have sent nothing since: no message, no email, no meeting held or booked. Longest silence first. Read from ${d.used.length ? d.used.join(', ') : 'nothing in this build'}.`
      + (d.liAsOf ? ` Mack’s LinkedIn export is as of ${dayF(d.liAsOf)}${age != null && age > 7 ? ` (${intF(age)} days old)` : ''}, so a reply since then shows here only if the bot captured it: check the profile before moving anyone.` : '')
      + ' Nothing here changes Zoho on its own.'));
    if (d.due.length) parts.push(table(d.due));
    else parts.push(el('p', 'cc-p3c-empty', `None: nobody connected at Priority 3 has gone ${QUIET_DAYS} days without answering our last message.`));
    const notes = [];
    notes.push(`Of ${plural(d.all.length, 'connected Priority 3 prospect', 'connected Priority 3 prospects')}${d.owner === 'All' ? '' : ' for this owner'}: ${intF(d.due.length)} listed, ${intF(d.young)} written to less than ${QUIET_DAYS} days ago with no answer yet, ${intF(d.live)} who answered or met us after our last message, and ${intF(d.never)} we have not written to on any channel the dashboard reads.`);
    if (d.live) notes.push('Someone who answered belongs at Priority 1: the two-way card’s Priority 3 list has that button.');
    parts.push(el('p', 'cc-b2-insight cc-p3c-note', notes.join(' ')));
    body.replaceChildren(...parts);
  };

  const start = () => {
    if (!window.dash || !mount()) return false;
    render();
    window.dash.onData(render, 'today');
    document.addEventListener('cc-p3-owner', () => render());
    return true;
  };
  if (!start()) {
    let tries = 0;
    const t = setInterval(() => { tries += 1; if (start() || tries > 120) clearInterval(t); }, 500);
  }
})();
