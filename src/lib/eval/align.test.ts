import { describe, expect, it } from 'vitest';
import { alignDocuments, type PredictedDoc, type TruthDoc } from './align';

const doc = (range: [number, number], no: string): TruthDoc => ({ document_type: 'purchase_invoice', page_range: range, fields: [{ key: 'invoice_no', value: no, page: range[0] }], line_items: [] });
const pred = (pages: number[], no: string | null): PredictedDoc => ({ pages, output: no === null ? null : { document_type: 'purchase_invoice', fields: [{ key: 'invoice_no', value: no, page: pages[0] }], line_items: [] } });

describe('alignDocuments', () => {
  const truth = [doc([2, 3], 'A'), doc([4, 4], 'B'), doc([5, 7], 'C')];
  it('scores each true document against its matching predicted document', () => {
    const r = alignDocuments(truth, [pred([2, 3], 'A'), pred([4], 'X'), pred([5, 6, 7], 'C')], [1]);
    expect(r).toMatchObject({ truth_docs: 3, matched: 3, missed: 0, extra: 0, failed: 0 });
    expect(r.docs.map(d => d.score?.doc_exact)).toEqual([true, false, true]);
    expect(r.docs[1].score?.fields).toMatchObject({ ok: 0, wrong: 1 });
  });
  it('reports a merge as a missed document and a split as an extra one', () => {
    const merged = alignDocuments(truth, [pred([2, 3, 4], 'A'), pred([5, 6, 7], 'C')], [1]);
    expect(merged).toMatchObject({ matched: 2, missed: 1, extra: 0 });
    expect(merged.docs[1].predicted_index).toBeNull();
    const split = alignDocuments(truth, [pred([2, 3], 'A'), pred([4], 'B'), pred([5], 'C'), pred([6, 7], 'C')], [1]);
    expect(split).toMatchObject({ matched: 3, extra: 1 });
  });
  it('ignores noise pages on the model side and counts noise-only segments separately', () => {
    const r = alignDocuments(truth, [pred([1], null), pred([2, 3], 'A'), pred([4], 'B'), pred([5, 6, 7, 8], 'C')], [1, 8]);
    expect(r).toMatchObject({ matched: 3, noise_only: 1, extra: 0, failed: 0 });
  });
  it('counts a matched document with no output as failed and unscored', () => {
    const r = alignDocuments(truth, [pred([2, 3], null), pred([4], 'B'), pred([5, 6, 7], 'C')]);
    expect(r.failed).toBe(1);
    expect(r.docs[0]).toMatchObject({ predicted_index: 0, score: null });
  });
  it('requires at least half of the pages to overlap', () => {
    expect(alignDocuments([doc([1, 4], 'A')], [pred([4, 5, 6, 7], 'A')]).matched).toBe(0);
  });
});
