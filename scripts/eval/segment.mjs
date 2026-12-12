// Segmentation eval: replicates the app's window loop (src/lib/agent/segment.ts) and optionally continues end to end
// (extract every predicted segment, align with the true documents, score). Boundaries, not extraction, are the point here.
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { call } from './models.mjs';
import { segmentPrompt, systemPrompt, userText } from './prompt.mjs';
import { scoreDoc, parseOutput } from '../../src/lib/eval/score.ts';

const TYPES = ['purchase_invoice', 'sales_order', 'purchase_order', 'bank_receipt', 'credit_note', 'payment_document', 'delivery_order', 'packing_list', 'bill_of_lading', 'quotation', 'sales_invoice', 'statement', 'unknown'];
const pad = n => String(n).padStart(3, '0');
const sum = (a, f) => a.reduce((s, x) => s + (f(x) ?? 0), 0);

function validDecisions(value, pages) {
  return Array.isArray(value?.pages) && value.pages.every(d => pages.includes(d.page) && TYPES.includes(d.document_type) && typeof d.starts_new_document === 'boolean' && Number.isFinite(d.confidence) && d.confidence >= 0 && d.confidence <= 1) && new Set(value.pages.map(d => d.page)).size === value.pages.length;
}
/** Same grouping rules as stitchSegments in the app (confidence only affects boundary_status there, so it is ignored here). */
export function stitch(windows, pageCount) {
  const decisions = new Map();
  for (const w of windows) { if (w.error) continue; for (const d of w.decisions) if (d.page === 1 || d.page !== w.pages[0]) decisions.set(d.page, d); }
  const segments = [];
  for (let page = 1; page <= pageCount; page++) {
    const d = decisions.get(page); if (!d) continue; const prev = segments.at(-1);
    if (!prev || prev.pages.at(-1) !== page - 1 || d.starts_new_document || page === 1) segments.push({ pages: [page], document_type: d.document_type }); else prev.pages.push(page);
  }
  for (const seg of segments) { const counts = new Map(); for (const p of seg.pages) { const t = decisions.get(p).document_type; counts.set(t, (counts.get(t) ?? 0) + 1); } seg.document_type = [...counts].sort((a, b) => b[1] - a[1])[0][0]; }
  const covered = new Set(segments.flatMap(s => s.pages));
  return { segments, uncovered: Array.from({ length: pageCount }, (_, i) => i + 1).filter(p => !covered.has(p)) };
}

/** lenient: drop reply entries outside the window and repeated pages instead of rejecting the whole window (the app rejects). */
export async function segmentFile(m, dir, pageCount, windowSize, { lenient = false } = {}) {
  const system = segmentPrompt(); const windows = []; const usage = { input: 0, output: 0, reasoning: 0 }; let ms = 0; let truncated = 0;
  for (let start = 1; start <= pageCount; start += windowSize - 1) {
    const pages = Array.from({ length: Math.min(windowSize, pageCount - start + 1) }, (_, i) => start + i);
    const labels = await Promise.all(pages.map(async p => { const f = join(dir, 'pages', `${pad(p)}.txt`); const t = existsSync(f) ? (await readFile(f, 'utf8')).slice(0, 300) : ''; return `Page ${p}: ${t || '(a scanned image with no text; read the image)'}`; }));
    const images = await Promise.all(pages.map(p => readFile(join(dir, 'thumbs', `${pad(p)}.jpg`))));
    const w = { pages, decisions: [] };
    for (let attempt = 0; attempt < 2; attempt++) {
      const t0 = Date.now();
      try {
        const r = await call(m, { system, text: labels.join('\n') + (attempt ? '\nInvalid reply. Return valid segmentation JSON with unique pages inside this window and confidence 0..1.' : ''), images, maxTokens: 6000 });
        ms += Date.now() - t0; for (const k of Object.keys(usage)) usage[k] += r.usage[k]; if (r.finish === 'length') truncated++;
        const p = parseOutput(r.text);
        if (lenient && Array.isArray(p.value?.pages)) { const seen = new Set(); p.value.pages = p.value.pages.filter(d => pages.includes(d.page) && !seen.has(d.page) && seen.add(d.page)); }
        if (p.value && validDecisions(p.value, pages)) { w.decisions = p.value.pages; delete w.error; break; }
        w.error = p.error ?? 'invalid segmentation reply';
      } catch (e) { ms += Date.now() - t0; w.error = `request failed: ${e.message}`; }
    }
    windows.push(w);
    if (pages.at(-1) === pageCount) break;
  }
  return { windows, usage, ms, truncated };
}

const PERSPECTIVE = [['purchase_invoice', 'sales_invoice'], ['purchase_order', 'sales_order']];
export function scoreSegmentation(expected, segments, uncovered) {
  const noise = new Set(expected.noise_pages); const N = expected.page_count;
  const truthStarts = new Set(expected.documents.map(d => d.page_range[0]));
  // Predicted segments are compared on real pages only: a cover, blank or terms page is not part of any document.
  const pred = segments.map(s => ({ ...s, pages: s.pages.filter(p => !noise.has(p)) })).filter(s => s.pages.length);
  const predStarts = new Set(); for (const s of pred) predStarts.add(s.pages[0]);
  // Boundary stats skip page 1 (always a start) and pages right after a noise page (a start there tells nothing).
  let tp = 0; let fp = 0; let fn = 0;
  for (let p = 2; p <= N; p++) { if (noise.has(p) || noise.has(p - 1)) continue; const t = truthStarts.has(p); const q = predStarts.has(p); if (t && q) tp++; else if (t) fn++; else if (q) fp++; }
  const key = pages => `${pages[0]}-${pages.at(-1)}`; const truthByRange = new Map(expected.documents.map(d => [key(d.page_range), d]));
  let exact = 0; let typeStrict = 0; let typeLenient = 0;
  for (const s of pred) { const d = truthByRange.get(key(s.pages)); if (d && s.pages.length === d.page_range[1] - d.page_range[0] + 1) { exact++; if (s.document_type === d.document_type) typeStrict++; if (s.document_type === d.document_type || PERSPECTIVE.some(g => g.includes(d.document_type) && g.includes(s.document_type))) typeLenient++; } }
  const truthN = expected.documents.length; const predN = pred.length;
  return { truth_docs: truthN, pred_docs: predN, exact_docs: exact, doc_precision: predN ? exact / predN : 1, doc_recall: truthN ? exact / truthN : 1, boundary_tp: tp, merges: fn, splits: fp, count_error: Math.abs(predN - truthN), case_exact: exact === truthN && predN === truthN, type_strict: typeStrict, type_lenient: typeLenient, uncovered: uncovered.length, pages: N };
}

const jaccard = (a, b) => { const A = new Set(a); const i = b.filter(x => A.has(x)).length; return i / (A.size + b.length - i); };
/** Extract every predicted segment (skipping noise-only ones), align with the true documents by page overlap, score. */
export async function endToEnd(m, dir, expected, segments, maxImages) {
  const noise = new Set(expected.noise_pages); const usage = { input: 0, output: 0, reasoning: 0 }; let ms = 0; const outs = [];
  const system = systemPrompt();
  for (const seg of segments) {
    const real = seg.pages.filter(p => !noise.has(p)); if (!real.length) { outs.push({ seg, noiseOnly: true }); continue; }
    if (seg.pages.length > maxImages) { outs.push({ seg, real, skipped: 'too many pages' }); continue; }
    const images = await Promise.all(seg.pages.map(p => readFile(join(dir, 'pages', `${pad(p)}.jpg`)))); const t0 = Date.now();
    try { const r = await call(m, { system, text: userText(seg.pages), images }); ms += Date.now() - t0; for (const k of Object.keys(usage)) usage[k] += r.usage[k]; const p = parseOutput(r.text); outs.push({ seg, real, out: p.value, error: p.error }); }
    catch (e) { ms += Date.now() - t0; outs.push({ seg, real, error: e.message }); }
  }
  const pairs = []; for (const [ti, d] of expected.documents.entries()) { const tp = Array.from({ length: d.page_range[1] - d.page_range[0] + 1 }, (_, i) => d.page_range[0] + i); outs.forEach((o, oi) => { if (o.real) { const j = jaccard(tp, o.real); if (j >= 0.5) pairs.push({ ti, oi, j }); } }); }
  pairs.sort((a, b) => b.j - a.j); const usedT = new Set(); const usedO = new Set(); const matched = [];
  for (const p of pairs) if (!usedT.has(p.ti) && !usedO.has(p.oi)) { usedT.add(p.ti); usedO.add(p.oi); matched.push(p); }
  const agg = { truth_docs: expected.documents.length, matched: matched.length, missed: expected.documents.length - matched.length, extra: outs.filter((o, i) => o.real && !usedO.has(i)).length, noise_segments: outs.filter(o => o.noiseOnly).length, fields_total: 0, fields_ok: 0, rows_expected: 0, rows_exact: 0, docs_exact: 0, extraction_failed: outs.filter(o => o.real && !o.out).length };
  for (const [ti, d] of expected.documents.entries()) {
    const pair = matched.find(x => x.ti === ti); const scored = pair && outs[pair.oi].out ? scoreDoc(d, outs[pair.oi].out) : null;
    const req = d.fields.filter(f => !f.optional && f.key !== 'period').length; agg.fields_total += req; agg.rows_expected += d.line_items.length;
    if (scored) { agg.fields_ok += scored.fields.ok; agg.rows_exact += scored.rows.exact; agg.docs_exact += +scored.doc_exact; }
  }
  return { metrics: agg, usage, ms };
}
