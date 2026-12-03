/* LinkedIn and Zoho icons beside every person on the dashboard (Mack, Dec 3, 2026 Sales Engine call, 00:08–00:49;
   rules Hemang, Dec 3, 2026; widened from B2B Today to every tab, the partner view and the contact brief, Hemang,
   Dec 4, 2026). The work on a row is "check them on LinkedIn, then update the CRM", so each person carries both links
   as small icons beside the name, and the separate LinkedIn and Profile columns some lists had are gone.

   Which people: anywhere in the page, the first link to a Zoho Contact in a table row or list item, or any element
   marked `data-cid` (spoke.js, fn.js and network.js mark names that open something other than Zoho). One person per
   row, so a row naming a partner and the contact they introduced gets icons once, on the first. An element marked
   `data-li-url` and no `data-cid` is someone not in Zoho (web research, a LinkedIn connection with no record): it
   gets the LinkedIn icon alone. `data-norl` on an ancestor opts a region out.

   What shows: the LinkedIn icon when Zoho holds a public profile URL for them (qa_contact_rows.linkedin, /in/ or
   /pub/), "No LinkedIn" in amber when it holds none or something else, so the gap is visible on the row where the
   work happens; nothing when the contact isn't in qa_contact_rows, because then nothing is known either way. A row
   that already links LinkedIn itself gets no second LinkedIn icon. The Zoho icon shows on every Zoho person, even
   where the name already opens Zoho (Hemang: same two icons everywhere).

   How: a MutationObserver on the whole document collects the nodes each redraw adds and decorates only those, batched
   to one pass a frame, so tooltips and hover redraws cost nothing. Lists that render before qa_contact_rows has loaded
   get their LinkedIn half on the next data event. Public site only; loads last. Read-only. */
(() => {
  if (window.CC_ROWLINKS) return;
  window.CC_ROWLINKS = true;

  const ZOHO = 'https://crm.zoho.com/crm/org899412015/tab/';
  const CONTACT_RE = /\/tab\/Contacts\/(\d+)(?:[/?#]|$)/;
  /* Zoho holds 81 profiles typed without the scheme ("www.linkedin.com/in/…"), which a browser would read as a
     relative link, so the scheme is optional here and added back on the href (found Dec 3, 2026). */
  const PROFILE_RE = /^(https?:\/\/)?([a-z]{2,3}\.)?(www\.)?linkedin\.com\/(in|pub)\/[^/?#\s]+/i;
  const withScheme = (u) => (/^https?:\/\//i.test(u) ? u : 'https://' + u);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const LI_PATH = 'M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM10 9h3.8v1.7h.05c.53-1 1.83-2.05 3.76-2.05C21.3 8.65 22 11 22 14.1V21h-4v-6.1c0-1.45-.03-3.32-2.03-3.32-2.03 0-2.34 1.58-2.34 3.21V21h-4z';
  /* A CRM record card: a rounded sheet with a heading bar and two lines, so it reads as "the record", not as Zoho's logo. */
  const ZOHO_PATHS = ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M3 8h18', 'M7 12.5h10', 'M7 16.5h6'];

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const D = (id) => { try { return window.dash.data(id); } catch (err) { return { status: 'error', data: [] }; } };

  /* id -> profile URL, null for a contact with none; rebuilt only when the dataset object changes. */
  let srcRows = null;
  let byId = null;
  const index = () => {
    const d = D('qa_contact_rows');
    if (d.status !== 'ok' || !Array.isArray(d.data)) return null;
    if (d.data !== srcRows) {
      srcRows = d.data;
      byId = new Map();
      d.data.forEach((r) => {
        if (!r || !r.id) return;
        const u = String(r.linkedin || '').trim();
        byId.set(String(r.id), PROFILE_RE.test(u) ? withScheme(u) : null);
      });
    }
    return byId;
  };

  const icon = (paths, fill) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    paths.forEach((d) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      if (fill) p.setAttribute('fill', 'currentColor');
      else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linecap', 'round'); }
      svg.append(p);
    });
    return svg;
  };
  const iconLink = (cls, href, label) => {
    const a = el('a', 'cc-rl-ico ' + cls);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = label;
    a.setAttribute('aria-label', label);
    a.append(icon(cls === 'cc-rl-li' ? [LI_PATH] : ZOHO_PATHS, cls === 'cc-rl-li'));
    return a;
  };

  const nameOf = (node) => (node.textContent || '').replace(/\s+/g, ' ').trim() || 'this contact';
  const rowOf = (node) => node.closest('tr, li') || node.parentElement;

  /* The LinkedIn half: an icon, the amber gap, or (contact not in the build) nothing yet. */
  const liPart = (box, id, who, row, idx) => {
    const old = box.querySelector('.cc-rl-li, .cc-rl-none');
    if (old) old.remove();
    if (row && row.querySelector('a[href*="linkedin.com"]:not(.cc-rl-li)')) { box.dataset.li = 'row'; return; }
    if (!idx || !idx.has(id)) { box.dataset.li = 'unknown'; return; }
    const url = idx.get(id);
    const part = url
      ? iconLink('cc-rl-li', url, `Open ${who} on LinkedIn`)
      : el('span', 'cc-rl-none', 'No LinkedIn');
    if (!url) part.title = 'Zoho has no LinkedIn profile for ' + who + '. Add it on their record.';
    box.prepend(part);
    box.dataset.li = url ? 'yes' : 'none';
  };

  const decorate = (node, id, idx) => {
    const who = nameOf(node);
    const row = rowOf(node);
    const box = el('span', 'cc-rl');
    /* Clicks on the icons open their link and nothing else: not the row's Zoho handler, a details toggle or a sort. */
    box.addEventListener('click', (e) => e.stopPropagation());
    if (id) {
      box.dataset.cid = id;
      box.append(iconLink('cc-rl-z', ZOHO + 'Contacts/' + id, `Open ${who} in Zoho CRM`));
      liPart(box, id, who, row, idx);
    } else {
      const u = String(node.dataset.liUrl || '').trim();
      if (!PROFILE_RE.test(u)) { node.dataset.rl = 'skip'; return; }
      box.dataset.li = 'web';
      box.append(iconLink('cc-rl-li', withScheme(u), `Open ${who} on LinkedIn`));
    }
    node.after(box);
    node.dataset.rl = '1';
    if (row) row.dataset.rlRow = '1';
  };

  const PICK = '[data-cid]:not(.cc-rl):not([data-rl]), [data-li-url]:not([data-rl]), a[href*="/tab/Contacts/"]:not([data-rl]):not(.cc-rl-ico)';
  const fillUnknown = (root, idx) => {
    root.querySelectorAll('.cc-rl[data-li="unknown"]').forEach((box) => {
      const prev = box.previousElementSibling;
      liPart(box, box.dataset.cid, prev ? nameOf(prev) : 'this contact', rowOf(box), idx);
    });
  };
  const scan = (root) => {
    if (!root || root.nodeType !== 1 || !root.isConnected) return;
    const idx = index();
    const nodes = Array.from(root.querySelectorAll(PICK));
    if (root.matches(PICK)) nodes.unshift(root);
    const seen = new Set();
    nodes.forEach((node) => {
      if (node.closest('.cc-rl, [data-norl]')) return;
      const marked = node.hasAttribute('data-cid');
      let id = marked ? node.dataset.cid : null;
      if (!id && node.tagName === 'A') { const m = String(node.getAttribute('href') || '').match(CONTACT_RE); id = m && m[1]; }
      const web = !id && node.hasAttribute('data-li-url');
      if (!id && !web) return;
      const row = node.closest('tr, li');
      if (!marked && !web && !row) return;
      if (row && (row.dataset.rlRow || seen.has(row))) { node.dataset.rl = 'skip'; return; }
      if (row) seen.add(row);
      decorate(node, id ? String(id) : null, idx);
    });
  };

  /* Only what each redraw added is scanned; a data event also fills in rows drawn before the contacts loaded. */
  const pending = new Set();
  let queued = false;
  let full = false;
  const run = () => {
    queued = false;
    obs.disconnect();
    try {
      const idx = index();
      if (full) { full = false; pending.clear(); if (idx) fillUnknown(document.body, idx); scan(document.body); }
      else { const roots = Array.from(pending); pending.clear(); roots.forEach(scan); }
    } finally { obs.observe(document.body, { childList: true, subtree: true }); }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  const obs = new MutationObserver((records) => {
    records.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1 && !n.classList.contains('cc-rl')) pending.add(n); }));
    if (pending.size) queue();
  });

  const start = () => {
    if (!window.dash || !document.body) return;
    obs.observe(document.body, { childList: true, subtree: true });
    window.dash.onData(() => { full = true; queue(); });
    full = true;
    queue();
  };
  window.CC_ROWLINKS_SCAN = (root) => { const idx = index(); const r = root || document.body; if (idx) fillUnknown(r, idx); scan(r); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
