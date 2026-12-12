// Scores one model output against the synthetic ground truth. Pure functions, no I/O.
const AMOUNT = /(^|_)(amount|price|balance|debit|credit|quantity|total|fee|discount|rounding)$|^(amount|quantity)$/;
// A packing list's sender is both its shipper and its supplier; the prompt lists both keys, so either one is accepted.
const ALIASES = { shipper_name: ['supplier_name'] };
const SKIP_FIELDS = new Set(['period']); // printed in free-form ranges; not comparable as a single value
const norm = v => String(v ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim();
const num = v => { const s = String(v ?? '').replace(/[,\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };
export function sameValue(key, want, got) {
  if (got === null || got === undefined || got === '') return false;
  if (AMOUNT.test(key)) { const a = num(want); const b = num(got); if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 0.005; }
  if (key === 'description') { const a = norm(want); const b = norm(got); return a === b || a.includes(b) || b.includes(a); }
  return norm(want) === norm(got);
}
const validBox = b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];
function iou(a, b) { const y0 = Math.max(a[0], b[0]); const x0 = Math.max(a[1], b[1]); const y1 = Math.min(a[2], b[2]); const x1 = Math.min(a[3], b[3]); const i = Math.max(0, y1 - y0) * Math.max(0, x1 - x0); const u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i; return u ? i / u : 0; }
/** Hit when the model's box centre falls inside the true box grown by PAD (1/1000 of the page); small text makes IoU too strict. */
const PAD = 12;
const centreHit = (g, w) => { const cy = (g[0] + g[2]) / 2; const cx = (g[1] + g[3]) / 2; return cy >= w[0] - PAD && cy <= w[2] + PAD && cx >= w[1] - PAD && cx <= w[3] + PAD; };
const cellValue = c => (c && typeof c === 'object' && !Array.isArray(c) && 'value' in c ? c.value : c);
const cellBox = c => (c && typeof c === 'object' && 'bbox' in c ? c.bbox : null);

export function scoreDoc(exp, out) {
  const m = { type_strict: out.document_type === exp.document_type, type_lenient: false, fields: { total: 0, ok: 0, missing: 0, wrong: 0, role_confusion: 0, page_ok: 0, box_n: 0, box_hit: 0, iou_sum: 0, by_key: {} }, rows: { expected: exp.line_items.length, got: (out.line_items ?? []).length, exact: 0, cells_total: 0, cells_ok: 0, by_col: {} } };
  const PERSPECTIVE = [['purchase_invoice', 'sales_invoice'], ['purchase_order', 'sales_order']];
  m.type_lenient = m.type_strict || PERSPECTIVE.some(p => p.includes(exp.document_type) && p.includes(out.document_type));
  const gotFields = new Map((out.fields ?? []).map(f => [f.key, f]));
  for (const f of exp.fields) {
    if (f.optional || SKIP_FIELDS.has(f.key)) continue;
    const g = gotFields.get(f.key) ?? (ALIASES[f.key] ?? []).map(a => gotFields.get(a)).find(Boolean); const ok = !!g && sameValue(f.key, f.value, g.value);
    const s = m.fields; s.total++; const k = (s.by_key[f.key] ??= { total: 0, ok: 0 }); k.total++;
    if (ok) { s.ok++; k.ok++; } else if (!g || g.value === null || g.value === undefined || g.value === '') s.missing++; else { s.wrong++; if (/_name$/.test(f.key) && norm(g.value) === norm(exp.meta?.other_party)) s.role_confusion++; }
    if (g && Number(g.page) === f.page) s.page_ok++;
    if (g && validBox(g.bbox)) { s.box_n++; if (centreHit(g.bbox, f.bbox)) s.box_hit++; s.iou_sum += iou(g.bbox, f.bbox); }
  }
  // Rows: each expected row takes the unused output row that agrees on most cells; "exact" means every expected cell agrees.
  const used = new Set(); const gotRows = out.line_items ?? [];
  for (const row of exp.line_items) {
    const keys = Object.keys(row); let best = -1; let bestScore = 0;
    gotRows.forEach((g, i) => { if (used.has(i)) return; const sc = keys.filter(k => sameValue(k, row[k].value, cellValue(g?.[k]))).length; if (sc > bestScore) { best = i; bestScore = sc; } });
    m.rows.cells_total += keys.length;
    const matched = best >= 0 && bestScore >= Math.min(2, keys.length);
    for (const k of keys) { const c = (m.rows.by_col[k] ??= { total: 0, ok: 0 }); c.total++; if (matched && sameValue(k, row[k].value, cellValue(gotRows[best]?.[k]))) c.ok++; }
    if (matched) { used.add(best); m.rows.cells_ok += bestScore; if (bestScore === keys.length) m.rows.exact++; }
  }
  m.rows.recall = m.rows.expected ? m.rows.exact / m.rows.expected : 1;
  m.doc_exact = m.type_lenient && m.fields.ok === m.fields.total && m.rows.exact === m.rows.expected && m.rows.got === m.rows.expected;
  return m;
}
export function parseOutput(text) {
  const start = text.indexOf('{'); const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return { error: 'no JSON object in reply' };
  try { const v = JSON.parse(text.slice(start, end + 1)); if (!v || typeof v !== 'object') return { error: 'reply is not an object' }; return { value: v }; } catch (e) { return { error: `invalid JSON: ${e.message}` }; }
}
