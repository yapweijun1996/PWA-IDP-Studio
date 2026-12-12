import { describe, expect, it } from 'vitest';
import { caseResult, emptyUsage, failedCase, groupBy, remaining, summarize, type EvalRun } from './run';
import type { AlignResult } from './align';
import type { DocScore } from './score';

const score = (ok: number, total: number, exactRows: number, rows: number, over: Partial<DocScore> = {}): DocScore => ({
  type_strict: true, type_lenient: true, doc_exact: ok === total && exactRows === rows,
  fields: { total, ok, missing: 0, wrong: total - ok, role_confusion: 0, page_ok: total, box_n: total, box_hit: ok, iou_sum: 0, by_key: {} },
  rows: { expected: rows, got: rows, exact: exactRows, cells_total: 0, cells_ok: 0, by_col: {}, recall: 1 }, ...over,
});
const base = (case_id: string, tags: string[] = ['a']) => ({ suite: 'mix', case_id, tags, quality: 'clean', ms: 1000, usage: { input: 100, output: 50, requests: 2 } });
const align = (docs: { s: DocScore | null; req: number }[], over: Partial<AlignResult> = {}): AlignResult => ({
  docs: docs.map((d, i) => ({ truth_index: i, predicted_index: d.s ? i : null, score: d.s, required_fields: d.req })),
  truth_docs: docs.length, matched: docs.filter(d => d.s).length, missed: docs.filter(d => !d.s).length, extra: 0, noise_only: 0, failed: 0, ...over,
});

describe('model output for misses', () => {
  const out = (n: string) => ({ pages: [1], output: { document_type: 'x', fields: [], line_items: [], tag: n } as never });
  it('keeps what the model returned only for documents that were not perfect, and for extra documents', () => {
    const predicted = [out('perfect'), out('wrong'), out('extra')];
    const r = caseResult(base('c1'), ['a', 'b', 'c'], align([{ s: score(7, 7, 2, 2), req: 7 }, { s: score(5, 7, 2, 2), req: 7 }, { s: null, req: 5 }], { extra: 1 }), predicted);
    expect(r.docs[0].got).toBeUndefined();
    expect(r.docs[1].got).toBe(predicted[1]);
    expect(r.docs[2].got).toBeNull();
    expect(r.extras).toEqual([predicted[2]]); // the predicted document no truth document matched
  });
});

describe('summarize', () => {
  it('adds fields, rows, boxes, tokens and time across cases', () => {
    const a = caseResult(base('c1'), ['purchase_invoice'], align([{ s: score(7, 7, 4, 4), req: 7 }]));
    const b = caseResult(base('c2'), ['sales_invoice'], align([{ s: score(6, 7, 3, 4), req: 7 }]));
    const t = summarize([a, b]);
    expect(t).toMatchObject({ cases: 2, docs: 2, fields_total: 14, fields_ok: 13, rows_expected: 8, rows_exact: 7, docs_exact: 1, usage: { input: 200, output: 100, requests: 4 }, ms: 2000 });
    expect(t.field_accuracy).toBeCloseTo(13 / 14); expect(t.row_exactness).toBeCloseTo(7 / 8); expect(t.doc_exact_rate).toBe(0.5);
  });
  it('counts a missed document and a failed case as every required field wrong', () => {
    const missed = caseResult(base('c1'), ['purchase_invoice', 'sales_invoice'], align([{ s: score(7, 7, 2, 2), req: 7 }, { s: null, req: 5 }]));
    const failed = failedCase(base('c2'), ['delivery_order'], [3], 'HTTP 500');
    const t = summarize([missed, failed]);
    expect(t).toMatchObject({ errors: 1, docs: 3, matched: 1, missed: 2, fields_total: 15, fields_ok: 7 });
    expect(t.field_accuracy).toBeCloseTo(7 / 15);
  });
  it('is zero, not NaN, for an empty run', () => { expect(summarize([]).field_accuracy).toBe(0); });
});

describe('groupBy', () => {
  it('summarises each tag separately and lets a case belong to several', () => {
    const a = caseResult(base('c1', ['scan', 'single']), ['x'], align([{ s: score(1, 1, 0, 0), req: 1 }]));
    const b = caseResult(base('c2', ['scan']), ['x'], align([{ s: score(0, 1, 0, 0), req: 1 }]));
    const g = groupBy([a, b], r => r.tags);
    expect(Object.keys(g).sort()).toEqual(['scan', 'single']);
    expect(g.scan.field_accuracy).toBe(0.5); expect(g.single.field_accuracy).toBe(1);
  });
});

describe('remaining', () => {
  it('lists planned cases that have no result yet, so a paused run can resume', () => {
    const run = { planned: [{ suite: 'mix', case_id: 'a' }, { suite: 'mix', case_id: 'b' }, { suite: 'hard', case_id: 'a' }], results: [caseResult(base('a'), ['x'], align([{ s: null, req: 1 }]))] } as unknown as EvalRun;
    expect(remaining(run)).toEqual([{ suite: 'mix', case_id: 'b' }, { suite: 'hard', case_id: 'a' }]);
  });
});
it('starts usage at zero', () => { expect(emptyUsage()).toEqual({ input: 0, output: 0, requests: 0 }); });
