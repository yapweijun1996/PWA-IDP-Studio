import { describe, expect, it } from 'vitest';
import { compareRuns, incomparable } from './compare';
import { caseResult, type EvalRun } from './run';
import type { AlignResult } from './align';
import type { DocScore } from './score';

const score = (ok: number, total: number, rows = 0): DocScore => ({ type_strict: true, type_lenient: true, doc_exact: ok === total, fields: { total, ok, missing: 0, wrong: total - ok, role_confusion: 0, page_ok: total, box_n: 0, box_hit: 0, iou_sum: 0, by_key: {} }, rows: { expected: rows, got: rows, exact: rows, cells_total: 0, cells_ok: 0, by_col: {}, recall: 1 } });
const res = (id: string, ok: number, total = 7, usage = { input: 100, output: 50, requests: 2 }) => {
  const align: AlignResult = { docs: [{ truth_index: 0, predicted_index: 0, score: score(ok, total), required_fields: total }], truth_docs: 1, matched: 1, missed: 0, extra: 0, noise_only: 0, failed: 0 };
  return caseResult({ suite: 'mix', case_id: id, tags: [], quality: 'clean', ms: 1000, usage }, ['x'], align);
};
const run = (results: ReturnType<typeof res>[], over: Partial<EvalRun> = {}): EvalRun => ({ id: 'r', testset: { id: 'idp-synth', version: 1, set_hash: 'h1' }, scorer_version: '1', app_version: 'd', model: { provider: 'openai', model: 'm' }, planned: [], results, status: 'complete', started_at: 0, updated_at: 0, ...over });

describe('compareRuns', () => {
  it('compares the same version case by case and totals only the common cases', () => {
    const a = run([res('c1', 7), res('c2', 5), res('only-a', 7)]);
    const b = run([res('c1', 7), res('c2', 7), res('only-b', 1)]);
    const c = compareRuns(a, b);
    if (!c.ok) throw new Error(c.reason);
    expect(c).toMatchObject({ common: 2, onlyA: 1, onlyB: 1 });
    expect(c.a.fields_ok).toBe(12); expect(c.b.fields_ok).toBe(14);
    expect(c.cases.map(x => [x.key, x.change])).toEqual([['mix/c1', 'same'], ['mix/c2', 'better']]);
  });
  it('marks a case that got worse', () => {
    const c = compareRuns(run([res('c1', 7)]), run([res('c1', 3)]));
    expect(c.ok && c.cases[0].change).toBe('worse');
  });
  it('refuses to compare different versions, even with the same id', () => {
    const v2 = run([res('c1', 7)], { testset: { id: 'idp-synth', version: 2, set_hash: 'h2' } });
    const c = compareRuns(run([res('c1', 7)]), v2);
    expect(c).toMatchObject({ ok: false });
    expect(!c.ok && c.reason).toMatch(/v1 and v2.*only comparable within one version/);
  });
  it('refuses a changed hash under the same version number, a different test set, and a different scorer', () => {
    expect(incomparable(run([]), run([], { testset: { id: 'idp-synth', version: 1, set_hash: 'other' } }))).toMatch(/different versions/);
    expect(incomparable(run([]), run([], { testset: { id: 'other', version: 1, set_hash: 'h1' } }))).toMatch(/different test sets/);
    expect(incomparable(run([]), run([], { scorer_version: '2' }))).toMatch(/scorer/);
    expect(incomparable(run([]), run([]))).toBeNull();
  });
  it('says so when no case is shared', () => {
    expect(compareRuns(run([res('a', 7)]), run([res('b', 7)]))).toEqual({ ok: false, reason: 'The two runs have no finished case in common.' });
  });
});
