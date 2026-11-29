// Minimal Markdown → docx converter for the feature explainers (headings, paragraphs, bullets, tables).
// Code fences and images are skipped; links keep their text.
module.exports = function md2docx(md, h) {
  const { P, H3, B, T } = h;
  const clean = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').trim();
  const lines = md.split('\n');
  const out = [];
  let para = [], table = null, fence = false;
  const flushPara = () => { if (para.length) { const t = clean(para.join(' ')); if (t) out.push(P(t)); para = []; } };
  const flushTable = () => {
    if (!table) return;
    const rows = table.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map((r) => r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => clean(c)));
    if (rows.length > 1) {
      const n = rows[0].length; const head = rows[0].map((c) => c || ' ');
      const body = rows.slice(1).map((r) => { const x = r.slice(0, n); while (x.length < n) x.push(''); return x; });
      const lens = head.map((_, i) => Math.max(8, ...body.map((r) => r[i].length), head[i].length));
      out.push(...T(head, body, lens.map((l) => Math.min(60, l))));
    }
    table = null;
  };
  let skip = false;
  for (const raw of lines) {
    if (/^\*\*(Where in the code|Code)\b/.test(raw)) skip = true; else if (skip && (/^\*\*/.test(raw) || /^#/.test(raw))) skip = false;
    if (skip) continue;
    const line = raw.replace(/\s+$/, '');
    if (/^```/.test(line)) { flushPara(); flushTable(); fence = !fence; continue; }
    if (fence) continue;
    if (/^\s*\|/.test(line)) { flushPara(); (table = table || []).push(line); continue; }
    flushTable();
    if (/^#\s/.test(line)) { flushPara(); continue; }               // title handled by caller
    const hm = line.match(/^#{2,4}\s+(.*)/);
    if (hm) { flushPara(); out.push(H3(clean(hm[1]))); continue; }
    const bm = line.match(/^(\s*)[-*]\s+(.*)/) || line.match(/^(\s*)\d+\.\s+(.*)/);
    if (bm) { flushPara(); out.push(B(clean(bm[2]), bm[1].length >= 2 ? 1 : 0)); continue; }
    if (!line.trim()) { flushPara(); continue; }
    if (/^\s{2,}\S/.test(line) && out.length && !para.length) {      // continuation of a bullet
      const last = out.pop(); out.push(last); para.push(line.trim()); flushPara(); continue;
    }
    para.push(line.trim());
  }
  flushPara(); flushTable();
  return out;
};
