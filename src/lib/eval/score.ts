// Scores one model output against ground truth. Pure functions, no DOM and no I/O, so the browser evaluation page and the
// command-line eval (scripts/eval) share exactly one definition of "correct". Node runs this file directly (type stripping),
// so it must stay free of enums, parameter properties and imports.

/** Bump when a rule below changes: scores from different versions are not comparable. */
export const SCORER_VERSION = '1';

export type Box = [number, number, number, number]; // [ymin, xmin, ymax, xmax], integers 0..1000
export interface ExpectedField { key: string; value: string | number | null; page: number; bbox?: Box; optional?: boolean }
export type ExpectedRow = Record<string, { value: string | number | null }>;
export interface ExpectedDoc {
  document_type: string;
  fields: ExpectedField[];
  line_items: ExpectedRow[];
  meta?: { other_party?: string };
}
export interface OutputField { key: string; value?: unknown; page?: unknown; bbox?: unknown }
export interface ModelReply { document_type?: string; fields?: OutputField[]; line_items?: Record<string, unknown>[] }
export interface KeyStat { total: number; ok: number }
export interface DocScore {
  type_strict: boolean;
  type_lenient: boolean;
  fields: { total: number; ok: number; missing: number; wrong: number; role_confusion: number; page_ok: number; box_n: number; box_hit: number; iou_sum: number; by_key: Record<string, KeyStat> };
  rows: { expected: number; got: number; exact: number; cells_total: number; cells_ok: number; by_col: Record<string, KeyStat>; recall: number };
  doc_exact: boolean;
}

const AMOUNT = /(^|_)(amount|price|balance|debit|credit|quantity|total|fee|discount|rounding)$|^(amount|quantity)$/;
// A packing list's sender is both its shipper and its supplier; the prompt lists both keys, so either one is accepted.
const ALIASES: Record<string, string[]> = { shipper_name: ['supplier_name'] };
const SKIP_FIELDS = new Set(['period']); // printed in free-form ranges; not comparable as a single value
const PERSPECTIVE = [['purchase_invoice', 'sales_invoice'], ['purchase_order', 'sales_order']];
const norm = (v: unknown) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:]+$/, '').trim();
const num = (v: unknown) => { const s = String(v ?? '').replace(/[,\s]/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };

export function sameValue(key: string, want: unknown, got: unknown): boolean {
  if (got === null || got === undefined || got === '') return false;
  if (AMOUNT.test(key)) { const a = num(want); const b = num(got); if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 0.005; }
  if (key === 'description') { const a = norm(want); const b = norm(got); return a === b || a.includes(b) || b.includes(a); }
  return norm(want) === norm(got);
}

const validBox = (b: unknown): b is Box => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[2] > b[0] && b[3] > b[1];
function iou(a: Box, b: Box): number {
  const y0 = Math.max(a[0], b[0]); const x0 = Math.max(a[1], b[1]); const y1 = Math.min(a[2], b[2]); const x1 = Math.min(a[3], b[3]);
  const i = Math.max(0, y1 - y0) * Math.max(0, x1 - x0);
  const u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u ? i / u : 0;
}
/** Hit when the model's box centre falls inside the true box grown by PAD (1/1000 of the page); small text makes IoU too strict. */
const PAD = 12;
function centreHit(g: Box, w: Box | undefined): boolean {
  if (!w) return false;
  const cy = (g[0] + g[2]) / 2; const cx = (g[1] + g[3]) / 2;
  return cy >= w[0] - PAD && cy <= w[2] + PAD && cx >= w[1] - PAD && cx <= w[3] + PAD;
}
const cellValue = (c: unknown) => (c && typeof c === 'object' && !Array.isArray(c) && 'value' in c ? (c as { value: unknown }).value : c);

export function scoreDoc(exp: ExpectedDoc, out: ModelReply): DocScore {
  const gotRows = out.line_items ?? [];
  const m: DocScore = {
    type_strict: out.document_type === exp.document_type,
    type_lenient: false,
    fields: { total: 0, ok: 0, missing: 0, wrong: 0, role_confusion: 0, page_ok: 0, box_n: 0, box_hit: 0, iou_sum: 0, by_key: {} },
    rows: { expected: exp.line_items.length, got: gotRows.length, exact: 0, cells_total: 0, cells_ok: 0, by_col: {}, recall: 1 },
    doc_exact: false,
  };
  m.type_lenient = m.type_strict || PERSPECTIVE.some(p => p.includes(exp.document_type) && p.includes(out.document_type ?? ''));
  const gotFields = new Map((out.fields ?? []).map(f => [f.key, f]));
  for (const f of exp.fields) {
    if (f.optional || SKIP_FIELDS.has(f.key)) continue;
    const g = gotFields.get(f.key) ?? (ALIASES[f.key] ?? []).map(a => gotFields.get(a)).find(Boolean);
    const ok = !!g && sameValue(f.key, f.value, g.value);
    const s = m.fields; s.total++;
    const k = (s.by_key[f.key] ??= { total: 0, ok: 0 }); k.total++;
    if (ok) { s.ok++; k.ok++; }
    else if (!g || g.value === null || g.value === undefined || g.value === '') s.missing++;
    else { s.wrong++; if (/_name$/.test(f.key) && norm(g.value) === norm(exp.meta?.other_party)) s.role_confusion++; }
    if (g && Number(g.page) === f.page) s.page_ok++;
    if (g && validBox(g.bbox)) { s.box_n++; if (centreHit(g.bbox, f.bbox)) s.box_hit++; if (f.bbox) s.iou_sum += iou(g.bbox, f.bbox); }
  }
  // Rows: each expected row takes the unused output row that agrees on most cells; "exact" means every expected cell agrees.
  const used = new Set<number>();
  for (const row of exp.line_items) {
    const keys = Object.keys(row); let best = -1; let bestScore = 0;
    gotRows.forEach((g, i) => {
      if (used.has(i)) return;
      const sc = keys.filter(k => sameValue(k, row[k].value, cellValue(g?.[k]))).length;
      if (sc > bestScore) { best = i; bestScore = sc; }
    });
    m.rows.cells_total += keys.length;
    const matched = best >= 0 && bestScore >= Math.min(2, keys.length);
    for (const k of keys) {
      const c = (m.rows.by_col[k] ??= { total: 0, ok: 0 }); c.total++;
      if (matched && sameValue(k, row[k].value, cellValue(gotRows[best]?.[k]))) c.ok++;
    }
    if (matched) { used.add(best); m.rows.cells_ok += bestScore; if (bestScore === keys.length) m.rows.exact++; }
  }
  m.rows.recall = m.rows.expected ? m.rows.exact / m.rows.expected : 1;
  m.doc_exact = m.type_lenient && m.fields.ok === m.fields.total && m.rows.exact === m.rows.expected && m.rows.got === m.rows.expected;
  return m;
}

export type ParsedReply = { value: ModelReply; error?: undefined } | { error: string; value?: undefined };
/** Takes the outermost {...} of a model reply (models wrap JSON in prose or code fences). */
export function parseOutput(text: string): ParsedReply {
  const start = text.indexOf('{'); const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return { error: 'no JSON object in reply' };
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    if (!v || typeof v !== 'object') return { error: 'reply is not an object' };
    return { value: v as ModelReply };
  } catch (e) { return { error: `invalid JSON: ${(e as Error).message}` }; }
}
