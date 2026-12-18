/* Update data (Hemang, Dec 19, 2026): a button, always in view above Reload dashboard at the bottom right, that asks
   the backend (backend/refresh.js) to rebuild the site now, waits for the new build to be published and reloads the
   page with it. Any named login has it, limited ones included; the shared passcode and a demo login do not. One
   build a press; for 15 minutes after a press another press starts nothing and says when the last update started,
   who started it and when the next can start.

   Both buttons, Update data and Reload dashboard, bring the page back to where the person was: the same tab and the
   same section, at the same height on the screen (savePlace, restorePlace; sessionStorage, this browser tab only,
   for ten minutes). Public passcode-locked site only. Reads and writes no record. */
(function () {
  'use strict';

  const PLACE_KEY = 'cc-place-v1';
  const PLACE_TTL = 10 * 60000;
  const POLL_MS = 20000;
  const WAIT_MAX = 20 * 60000;

  const str = (v) => (v == null ? '' : String(v));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const base = () => str(window.CC_ASK_URL).replace(/\/+$/, '');
  const named = () => Boolean(window.CC_ME && window.CC_USER && window.CC_USER.auth && !window.__DEMO_LIVE__ && !window.__DEMO_USER__);
  const timeIn = (iso, tz) => new Date(iso).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const when = (iso) => `${timeIn(iso, 'America/Chicago')} CT (${timeIn(iso, 'Asia/Kolkata')} IST)`;

  /* ---------- where the person is, and getting back there ---------- */
  const ANCHOR_SKIP = /^(cc-root|app|main|content)$/;
  const anchorAt = (y) => {
    const x = Math.round(window.innerWidth / 2);
    let n = document.elementFromPoint(x, y);
    let best = null;
    while (n && n !== document.body) {
      if (n.id && !ANCHOR_SKIP.test(n.id) && !n.classList.contains('cc-page')) best = n;
      if (best && (n.matches('section, article, .cc-card') || n.classList.contains('cc-card'))) { best = n.id ? n : best; break; }
      n = n.parentElement;
    }
    return best;
  };
  const savePlace = () => {
    try {
      const tab = window.dash && typeof dash.activeTab === 'function' ? dash.activeTab() : null;
      const a = anchorAt(Math.min(140, Math.round(window.innerHeight / 4)));
      const place = { tab, y: window.scrollY, h: document.documentElement.scrollHeight, id: a ? a.id : null, off: a ? Math.round(a.getBoundingClientRect().top) : null, at: Date.now() };
      sessionStorage.setItem(PLACE_KEY, JSON.stringify(place));
    } catch (e) { /* the page reloads anyway */ }
  };
  const restorePlace = () => {
    let place = null;
    try { place = JSON.parse(sessionStorage.getItem(PLACE_KEY) || 'null'); } catch (e) { place = null; }
    try { sessionStorage.removeItem(PLACE_KEY); } catch (e) { /* nothing kept */ }
    if (!place || !(Date.now() - Number(place.at) < PLACE_TTL)) return;
    let stop = false;
    const quit = () => { stop = true; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((ev) => window.addEventListener(ev, quit, { once: true, passive: true, capture: true }));
    const started = Date.now();
    let settled = 0;
    const step = () => {
      if (stop || Date.now() - started > 25000) return;
      const d = window.dash;
      if (place.tab && d && typeof d.activeTab === 'function' && typeof d.showTab === 'function' && d.activeTab() !== place.tab && document.getElementById(place.tab)) {
        try { d.showTab(place.tab); } catch (e) { /* stay on the tab the page opened */ }
      }
      const a = place.id ? document.getElementById(place.id) : null;
      if (a && a.getBoundingClientRect().height > 0) {
        const want = Math.round(window.scrollY + a.getBoundingClientRect().top - (Number(place.off) || 0));
        if (Math.abs(window.scrollY - want) > 2) { window.scrollTo(0, Math.max(0, want)); settled = 0; } else settled += 1;
      } else if (!place.id && document.documentElement.scrollHeight >= Number(place.y) + window.innerHeight * 0.5) {
        if (Math.abs(window.scrollY - place.y) > 2) { window.scrollTo(0, place.y); settled = 0; } else settled += 1;
      }
      /* the tab keeps drawing as its data arrives, so hold the place until the layout has stopped moving */
      if (settled < 6) setTimeout(step, 400);
    };
    step();
  };

  /* Reload dashboard (b2b-today.js) keeps its own behavior; it only learns to remember the place first. */
  document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#cc-reload')) savePlace(); }, true);

  /* ---------- the backend ---------- */
  const call = async (method) => {
    const u = window.CC_USER;
    const res = await fetch(base() + '/refresh', { method, headers: { 'x-cc-user': u.name, 'x-cc-auth': u.auth } });
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    return { status: res.status, body: body || {} };
  };
  /* when the build the page holds was made, from the small lock header (data.lock.json is never cached) */
  const builtAt = async () => {
    try {
      const res = await fetch('data.lock.json', { cache: 'no-store' });
      if (!res.ok) return null;
      const j = await res.json();
      const t = Date.parse(str(j.built_at));
      return Number.isFinite(t) ? t : null;
    } catch (e) { return null; }
  };

  /* ---------- the button ---------- */
  let btn = null; let note = null; let noteText = null; let waiting = false;
  const say = (text, kind) => {
    if (!note) return;
    noteText.textContent = text || '';
    note.hidden = !text;
    note.className = 'cc-updnote' + (kind ? ' cc-updnote-' + kind : '');
    note.hidden = !text;
  };
  const waitFor = async (since) => {
    if (waiting) return;
    waiting = true;
    btn.disabled = true;
    btn.textContent = 'Updating…';
    const until = Date.now() + WAIT_MAX;
    const tick = async () => {
      const t = await builtAt();
      if (t != null && t > since) { say('The new data is in. Reloading…', 'ok'); savePlace(); location.reload(); return; }
      if (Date.now() > until) {
        waiting = false; btn.disabled = false; btn.textContent = 'Update data';
        say('The update is taking longer than usual. The page will show it on your next reload.', 'warn');
        return;
      }
      setTimeout(tick, POLL_MS);
    };
    setTimeout(tick, POLL_MS);
  };
  const press = async () => {
    if (waiting) return;
    btn.disabled = true;
    say('Starting the update…');
    let r;
    try { r = await call('POST'); } catch (e) { r = { status: 0, body: {} }; }
    btn.disabled = false;
    const b = r.body;
    if (r.status === 200 && b.state === 'started') {
      say(`Updating the data. This takes about 2 minutes; the page reloads by itself when it is done. You can keep working.`, 'ok');
      waitFor(Date.parse(b.last.at));
      return;
    }
    if (r.status === 200 && b.state === 'wait' && b.last) {
      const by = b.last.by ? ` by ${b.last.by}` : '';
      const t = await builtAt();
      const landed = t != null && t > Date.parse(b.last.at);
      say(`The data was ${landed ? 'updated' : 'sent for an update'} at ${when(b.last.at)}${by}. A new update can start at ${when(b.next_at)}.${landed ? '' : ' That update is still running; this page reloads when it is done.'}`, 'warn');
      if (!landed) waitFor(Date.parse(b.last.at));
      return;
    }
    say(str(b.error) || 'The update could not start. Try again in a minute.', 'bad');
  };
  const draw = async () => {
    if (btn || !named() || !base()) return;
    let st;
    try { st = await call('GET'); } catch (e) { return; }
    if (!(st.status === 200 && st.body.can) || btn) return;
    const wrap = el('div', 'cc-updwrap');
    btn = el('button', 'cc-updfab', 'Update data');
    btn.type = 'button';
    btn.id = 'cc-update';
    btn.title = 'Fetch the newest data from Zoho and every other source now, then reload this page where you are';
    btn.addEventListener('click', press);
    note = el('div', 'cc-updnote');
    note.hidden = true;
    note.setAttribute('role', 'status');
    noteText = el('span', 'cc-updtext');
    const close = el('button', 'cc-updx', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close the message');
    close.addEventListener('click', () => say(''));
    note.append(noteText, close);
    wrap.append(note, btn);
    document.body.append(wrap);
    /* a press by this person before the reload that is still on its way */
    const last = st.body.last;
    if (last && Date.now() - Date.parse(last.at) < WAIT_MAX) {
      const t = await builtAt();
      if (t != null && t < Date.parse(last.at)) { say(`An update started at ${when(last.at)}${last.by ? ` by ${last.by}` : ''} is still running; this page reloads when it is done.`, 'ok'); waitFor(Date.parse(last.at)); }
    }
  };

  document.addEventListener('cc-signin', () => { setTimeout(draw, 0); });
  const boot = () => {
    restorePlace();
    if (window.dash && typeof dash.onData === 'function') dash.onData(() => { draw(); });
    draw();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
