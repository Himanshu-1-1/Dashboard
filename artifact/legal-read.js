/* Legal review, reading a file (Hemang, Dec 11, 2026): the text of a Word (.docx) or PDF file, worked out in the
   browser. The file never leaves the page as a file: only its text goes to the review, and nothing is kept.

   Word: a .docx is a zip of XML. The clause numbers a reader sees ("4.2", "(a)") are usually not in the text at all:
   Word draws them from the list definitions, so they are rebuilt here from numbering.xml and the paragraph styles.
   Without them a finding could not say which clause it is about. Tracked deletions are left out, insertions kept.
   PDF: text PDFs only, through the copy of pdf.js that ships with the site (vendor/pdfjs, loaded when first needed).
   A scanned PDF holds pictures of pages, not text, and is refused with a plain message.

   Pure functions over bytes (window.CC_LEGAL_READ, module.exports), so the Word reader is tested in Node. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CC_LEGAL_READ = api;
}(typeof window !== 'undefined' ? window : null, (root) => {
  'use strict';
  const MAX_PART = 40 * 1024 * 1024;
  const MAX_FILE = 25 * 1024 * 1024;
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  class ReadError extends Error {}

  /* ---------- zip ---------- */
  function zipEntries(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i -= 1) { if (u32(b, i) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new ReadError('This does not look like a Word file. Save it as .docx or PDF and try again.');
    const count = u16(b, eocd + 10);
    let p = u32(b, eocd + 16);
    const out = new Map();
    for (let i = 0; i < count && p + 46 <= b.length && u32(b, p) === 0x02014b50; i += 1) {
      const method = u16(b, p + 10); const csize = u32(b, p + 20); const usize = u32(b, p + 24);
      const n = u16(b, p + 28); const x = u16(b, p + 30); const c = u16(b, p + 32); const local = u32(b, p + 42);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
      out.set(name, { method, csize, usize, local });
      p += 46 + n + x + c;
    }
    const read = async (name) => {
      const e = out.get(name);
      if (!e) return null;
      if (e.usize > MAX_PART) throw new ReadError('This Word file is too large to read here.');
      if (u32(b, e.local) !== 0x04034b50) throw new ReadError('This Word file could not be read. Save it again and retry.');
      const start = e.local + 30 + u16(b, e.local + 26) + u16(b, e.local + 28);
      const data = b.subarray(start, start + e.csize);
      if (e.method === 0) return new TextDecoder().decode(data);
      if (e.method !== 8 || typeof DecompressionStream !== 'function') throw new ReadError('This Word file could not be read in this browser. Paste the text instead.');
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new TextDecoder().decode(await new Response(stream).arrayBuffer());
    };
    return { names: [...out.keys()], read };
  }

  /* ---------- Word ---------- */
  const unxml = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, k) => {
    if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'amp') return '&'; if (k === 'quot') return '"'; if (k === 'apos') return "'";
    const code = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    try { return String.fromCodePoint(code); } catch (err) { return ''; }
  });
  const attr = (tag, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag || ''); return m ? unxml(m[1]) : null; };
  const firstTag = (xml, name) => { const m = new RegExp(`<${name}\\b[^>]*/?>`).exec(xml || ''); return m ? m[0] : null; };
  const blocks = (xml, name) => { const re = new RegExp(`<${name}\\b([^>]*)>([\\s\\S]*?)</${name}>`, 'g'); const out = []; let m; while ((m = re.exec(xml || ''))) out.push({ open: m[1], body: m[2] }); return out; };

  const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  const roman = (n) => { let v = Math.max(1, Math.min(3999, n)); let s = ''; for (const [k, r] of ROMAN) { while (v >= k) { s += r; v -= k; } } return s; };
  const letters = (n) => { const i = Math.max(1, n) - 1; return String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1); };
  const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  const fmtNum = (n, fmt) => {
    switch (fmt) {
      case 'lowerLetter': return letters(n);
      case 'upperLetter': return letters(n).toUpperCase();
      case 'lowerRoman': return roman(n);
      case 'upperRoman': return roman(n).toUpperCase();
      case 'decimalZero': return n < 10 ? '0' + n : String(n);
      case 'ordinalText': return ORD[n] || String(n);
      case 'none': return '';
      default: return String(n);
    }
  };

  function numbering(xml) {
    const abstracts = new Map();
    blocks(xml, 'w:abstractNum').forEach((a) => {
      const levels = new Map();
      blocks(a.body, 'w:lvl').forEach((l) => {
        const ilvl = Number(attr(l.open, 'w:ilvl') || 0);
        levels.set(ilvl, {
          start: Number(attr(firstTag(l.body, 'w:start'), 'w:val') || 1),
          fmt: attr(firstTag(l.body, 'w:numFmt'), 'w:val') || 'decimal',
          text: attr(firstTag(l.body, 'w:lvlText'), 'w:val') || '',
          legal: /<w:isLgl\b/.test(l.body),
          style: attr(firstTag(l.body, 'w:pStyle'), 'w:val'),
        });
      });
      abstracts.set(attr(a.open, 'w:abstractNumId'), levels);
    });
    const nums = new Map();
    blocks(xml, 'w:num').forEach((n) => {
      const abs = attr(firstTag(n.body, 'w:abstractNumId'), 'w:val');
      const starts = new Map();
      blocks(n.body, 'w:lvlOverride').forEach((o) => { const s = attr(firstTag(o.body, 'w:startOverride'), 'w:val'); if (s != null) starts.set(Number(attr(o.open, 'w:ilvl') || 0), Number(s)); });
      nums.set(attr(n.open, 'w:numId'), { levels: abstracts.get(abs) || new Map(), starts });
    });
    return nums;
  }
  function styleNums(xml, nums) {
    const raw = new Map();
    blocks(xml, 'w:style').forEach((s) => {
      const id = attr(s.open, 'w:styleId');
      if (!id) return;
      const np = /<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(s.body);
      raw.set(id, { based: attr(firstTag(s.body, 'w:basedOn'), 'w:val'), numId: np ? attr(firstTag(np[1], 'w:numId'), 'w:val') : null, ilvl: np ? attr(firstTag(np[1], 'w:ilvl'), 'w:val') : null });
    });
    const out = new Map();
    raw.forEach((v, id) => {
      let cur = v; let hops = 0; let numId = v.numId; let ilvl = v.ilvl;
      while (numId == null && cur && cur.based && hops < 8) { cur = raw.get(cur.based); hops += 1; if (cur) { numId = cur.numId; if (ilvl == null) ilvl = cur.ilvl; } }
      if (numId == null || numId === '0') return;
      if (ilvl == null) {
        /* a style tied to a list level by the list itself */
        const def = nums.get(numId);
        if (def) def.levels.forEach((l, k) => { if (ilvl == null && l.style === id) ilvl = String(k); });
      }
      out.set(id, { numId, ilvl: Number(ilvl || 0) });
    });
    return out;
  }

  function paraText(body) {
    let out = '';
    const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:t\b[^>]*\/>|<w:tab\b[^>]*\/>|<w:(?:br|cr)\b[^>]*\/>|<w:noBreakHyphen\b[^>]*\/>|<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g;
    let m;
    while ((m = re.exec(body))) {
      const t = m[0];
      if (t.startsWith('<w:delText')) continue;
      if (t.startsWith('<w:tab')) out += '\t';
      else if (t.startsWith('<w:br') || t.startsWith('<w:cr')) out += '\n';
      else if (t.startsWith('<w:noBreakHyphen')) out += '-';
      else if (m[1] != null) out += unxml(m[1]);
    }
    return out;
  }

  async function docxText(buf) {
    const zip = zipEntries(buf);
    const doc = await zip.read('word/document.xml');
    if (doc == null) throw new ReadError('This does not look like a Word document. Save it as .docx or PDF and try again.');
    const numXml = await zip.read('word/numbering.xml');
    const styXml = await zip.read('word/styles.xml');
    const nums = numXml ? numbering(numXml) : new Map();
    const styles = styXml ? styleNums(styXml, nums) : new Map();
    const counters = new Map();
    const label = (numId, ilvl) => {
      const def = nums.get(numId);
      if (!def || !def.levels.has(ilvl)) return '';
      const lvl = def.levels.get(ilvl);
      if (!counters.has(numId)) counters.set(numId, new Map());
      const c = counters.get(numId);
      const startOf = (k) => (def.starts.has(k) ? def.starts.get(k) : (def.levels.get(k) || { start: 1 }).start);
      for (let k = 0; k < ilvl; k += 1) if (!c.has(k)) c.set(k, startOf(k));
      c.set(ilvl, c.has(ilvl) ? c.get(ilvl) + 1 : startOf(ilvl));
      [...c.keys()].forEach((k) => { if (k > ilvl) c.delete(k); });
      if (lvl.fmt === 'bullet') return '-';
      return lvl.text.replace(/%(\d)/g, (m, d) => {
        const k = Number(d) - 1;
        const l = def.levels.get(k);
        if (!l || !c.has(k)) return '';
        return fmtNum(c.get(k), lvl.legal && k !== ilvl ? 'decimal' : l.fmt === 'bullet' ? 'none' : l.fmt);
      }).trim();
    };
    /* a text box repeats its words in a fallback copy; keep one */
    const body = doc.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '');
    const lines = [];
    const re = /<w:p\b[^>]*\/>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>|<\/w:tr>/g;
    let m; let numbered = 0;
    while ((m = re.exec(body))) {
      if (m[0] === '</w:tr>') { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); continue; }
      if (m[1] == null) { lines.push(''); continue; }
      const p = m[1];
      const ppr = /<w:pPr>([\s\S]*?)<\/w:pPr>/.exec(p);
      let numId = null; let ilvl = 0;
      if (ppr) {
        const np = /<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(ppr[1]);
        if (np) { numId = attr(firstTag(np[1], 'w:numId'), 'w:val'); ilvl = Number(attr(firstTag(np[1], 'w:ilvl'), 'w:val') || 0); }
        if (numId == null) { const st = styles.get(attr(firstTag(ppr[1], 'w:pStyle'), 'w:val')); if (st) { numId = st.numId; ilvl = st.ilvl; } }
      }
      const text = paraText(ppr ? p.replace(ppr[0], '') : p).replace(/[ \t]+\n/g, '\n').replace(/\s+$/, '');
      let pre = '';
      if (numId != null && numId !== '0' && text.trim()) { pre = label(numId, ilvl); if (pre) numbered += 1; }
      lines.push(pre ? `${pre} ${text.replace(/^\s+/, '')}` : text);
    }
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw new ReadError('No text was found in this Word file.');
    return { text, kind: 'docx', numbered, tracked: /<w:(ins|del)\b/.test(body) };
  }

  /* ---------- PDF ---------- */
  let pdfLoad = null;
  const pdfLib = () => {
    if (root && root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (!root || !root.document) return Promise.reject(new ReadError('PDF files can be read only in the browser.'));
    if (!pdfLoad) {
      pdfLoad = new Promise((resolve, reject) => {
        const s = root.document.createElement('script');
        s.src = 'vendor/pdfjs/pdf.min.js';
        s.onload = () => { if (!root.pdfjsLib) { reject(new ReadError('The PDF reader did not load. Reload the page and try again.')); return; } root.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; resolve(root.pdfjsLib); };
        s.onerror = () => { pdfLoad = null; reject(new ReadError('The PDF reader did not load. Check your connection and try again.')); };
        root.document.head.append(s);
      });
    }
    return pdfLoad;
  };
  /* One page's words back into lines: pdf.js gives each run of text with its position, top of the page first. */
  function pageLines(items) {
    const rows = [];
    items.forEach((it) => {
      const s = it && typeof it.str === 'string' ? it.str : '';
      if (!s) return;
      const x = it.transform ? it.transform[4] : 0; const y = it.transform ? it.transform[5] : 0;
      const h = Math.max(2, Math.abs(it.height || (it.transform ? it.transform[3] : 10)) * 0.5);
      let row = rows.find((r) => Math.abs(r.y - y) <= Math.min(h, r.h));
      if (!row) { row = { y, h, parts: [] }; rows.push(row); }
      row.parts.push({ x, s, w: it.width || 0 });
    });
    rows.sort((a, b) => b.y - a.y);
    return rows.map((r) => {
      r.parts.sort((a, b) => a.x - b.x);
      let line = ''; let end = null;
      r.parts.forEach((p) => {
        if (end != null && p.x - end > 1.5 && !/\s$/.test(line) && !/^\s/.test(p.s)) line += ' ';
        line += p.s; end = p.x + p.w;
      });
      return line.replace(/\s+$/, '');
    });
  }
  async function pdfText(buf, lib) {
    const pdfjs = lib || await pdfLib();
    let pdf;
    try { pdf = await pdfjs.getDocument({ data: buf instanceof Uint8Array ? buf : new Uint8Array(buf), isEvalSupported: false }).promise; } catch (err) {
      throw new ReadError(/password/i.test(String(err && err.name) + String(err && err.message)) ? 'This PDF is locked with a password. Remove the password, or paste the text.' : 'This PDF could not be read. Paste the text instead.');
    }
    const pages = Math.min(pdf.numPages, 400);
    const out = [];
    for (let n = 1; n <= pages; n += 1) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      out.push(pageLines(content.items).join('\n'));
    }
    try { await pdf.destroy(); } catch (err) { /* nothing to free */ }
    const text = out.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.replace(/\s/g, '').length < 40 * pages) throw new ReadError('This PDF holds pictures of the pages, not text (a scan), so it cannot be read here. Paste the text, or export the PDF from the original document.');
    return { text, kind: 'pdf', pages: pdf.numPages, cut: pdf.numPages > pages };
  }

  /* ---------- any file ---------- */
  async function readFile(file) {
    const name = String((file && file.name) || '');
    const ext = (/\.([A-Za-z0-9]+)$/.exec(name) || [])[1];
    const kind = String(ext || '').toLowerCase();
    if (!file) throw new ReadError('No file was chosen.');
    if (file.size > MAX_FILE) throw new ReadError('That file is over 25 MB. Paste the text instead.');
    if (kind === 'doc') throw new ReadError('Old Word files (.doc) cannot be read here. Save it as .docx or PDF, or paste the text.');
    if (kind === 'txt' || kind === 'md') return { text: (await file.text()).trim(), kind: 'text' };
    const buf = await file.arrayBuffer();
    if (kind === 'docx') return docxText(buf);
    if (kind === 'pdf') return pdfText(buf);
    throw new ReadError('Choose a Word (.docx) or PDF file, or paste the text.');
  }

  return { zipEntries, docxText, pdfText, pageLines, readFile, ReadError, fmtNum };
}));
