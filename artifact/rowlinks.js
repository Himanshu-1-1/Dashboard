/* LinkedIn and Zoho icons beside every person on B2B Today (Mack, Dec 3, 2026 Sales Engine call, 00:08–00:49; rules
   Hemang, Dec 3, 2026). The work on an early-stage row is "check them on LinkedIn, then update the CRM", so each row
   carries both links as small icons rather than a word or a raw URL, and the team can validate a row without hunting
   for either.

   Which rows: every list on the B2B Today tab (#today), which includes Who we spoke with and the Priority 3 inactive
   check. A person is found as the first link to a Zoho Contact in a table row or list item, or any element marked
   `data-cid` (spoke.js marks its names, which open the contact brief rather than Zoho). One person per row, so a
   row naming a partner and the contact they introduced gets icons once, on the first.

   What shows: the LinkedIn icon when Zoho holds a public profile URL for them (qa_contact_rows.linkedin, /in/ or
   /pub/), "No LinkedIn" in amber when it holds none or something else, so the gap is visible on the row where the
   work happens; nothing when the contact isn't in qa_contact_rows, because then nothing is known either way. A row
   that already links LinkedIn itself (the inactive check's Open profile column) gets no second LinkedIn icon. The
   Zoho icon shows on every row, even where the name already opens Zoho (Hemang: same two icons everywhere).

   How: a MutationObserver on #today decorates new rows after each redraw, batched to one pass a frame. Lists that
   render before qa_contact_rows has loaded get their LinkedIn half on the next data event. Public site only; loads
   after qa.js (qa_contact_rows) and spoke.js. Read-only. */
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
    box.dataset.cid = id;
    /* Clicks on the icons open their link and nothing else: not the row's Zoho handler, a details toggle or a sort. */
    box.addEventListener('click', (e) => e.stopPropagation());
    box.append(iconLink('cc-rl-z', ZOHO + 'Contacts/' + id, `Open ${who} in Zoho CRM`));
    liPart(box, id, who, row, idx);
    node.after(box);
    node.dataset.rl = '1';
    if (row) row.dataset.rlRow = '1';
  };

  const scan = (root) => {
    const idx = index();
    /* Rows drawn before the dataset arrived: fill in their LinkedIn half now. */
    if (idx) root.querySelectorAll('.cc-rl[data-li="unknown"]').forEach((box) => {
      const prev = box.previousElementSibling;
      liPart(box, box.dataset.cid, prev ? nameOf(prev) : 'this contact', rowOf(box), idx);
    });
    const seen = new Set();
    root.querySelectorAll('[data-cid]:not(.cc-rl):not([data-rl]), a[href*="/tab/Contacts/"]:not([data-rl]):not(.cc-rl-ico)').forEach((node) => {
      if (node.closest('.cc-rl')) return;
      const marked = node.hasAttribute('data-cid') && !node.classList.contains('cc-rl');
      let id = marked ? node.dataset.cid : null;
      if (!id) { const m = String(node.getAttribute('href') || '').match(CONTACT_RE); id = m && m[1]; }
      if (!id) return;
      const row = node.closest('tr, li');
      if (!marked && !row) return;
      if (row && (row.dataset.rlRow || seen.has(row))) { node.dataset.rl = 'skip'; return; }
      if (row) seen.add(row);
      decorate(node, String(id), idx);
    });
  };

  let queued = false;
  let target = null;
  const run = () => { queued = false; if (target) { obs.disconnect(); try { scan(target); } finally { obs.observe(target, { childList: true, subtree: true }); } } };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  const obs = new MutationObserver(queue);

  const start = () => {
    target = document.getElementById('today');
    if (!target || !window.dash) return;
    obs.observe(target, { childList: true, subtree: true });
    window.dash.onData(queue);
    queue();
  };
  window.CC_ROWLINKS_SCAN = (root) => scan(root || target || document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
