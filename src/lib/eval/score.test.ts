import { describe, expect, it } from 'vitest';
import { SCORER_VERSION, parseOutput, sameValue, scoreDoc, type ExpectedDoc } from './score';

const exp: ExpectedDoc = {
  document_type: 'purchase_invoice',
  fields: [
    { key: 'supplier_name', value: 'Alpha Pte Ltd', page: 1, bbox: [100, 100, 120, 400] },
    { key: 'invoice_no', value: 'INV-1', page: 1, bbox: [100, 600, 120, 800] },
    { key: 'total_amount', value: '1,234.50', page: 1, bbox: [900, 600, 920, 800] },
    { key: 'note', value: 'x', page: 1, optional: true },
    { key: 'period', value: '1-5 Jan', page: 1 },
  ],
  line_items: [
    { stock_code: { value: 'A1' }, description: { value: 'Bracket 1O5 steel' }, quantity: { value: '2' }, amount: { value: '10.00' } },
    { stock_code: { value: 'B2' }, description: { value: 'Nut M8' }, quantity: { value: '5' }, amount: { value: '2.50' } },
  ],
  meta: { other_party: 'Beta Sdn Bhd' },
};
const perfect = () => ({
  document_type: 'purchase_invoice',
  fields: [
    { key: 'supplier_name', value: 'alpha pte ltd.', page: 1, bbox: [102, 102, 118, 398] },
    { key: 'invoice_no', value: 'INV-1', page: 1, bbox: [100, 600, 120, 800] },
    { key: 'total_amount', value: '1234.5', page: 1, bbox: [900, 600, 920, 800] },
  ],
  line_items: [
    { stock_code: { value: 'A1' }, description: { value: 'Bracket 1O5 steel' }, quantity: { value: '2.0' }, amount: { value: '10' } },
    { stock_code: 'B2', description: 'Nut M8', quantity: '5', amount: '2.5' },
  ],
});

describe('sameValue', () => {
  it('compares amounts numerically and ignores separators', () => {
    expect(sameValue('total_amount', '1,234.50', '1234.5')).toBe(true);
    expect(sameValue('unit_price', '1.00', '1.01')).toBe(false);
  });
  it('compares text after normalisation and treats empty as wrong', () => {
    expect(sameValue('supplier_name', 'Alpha Pte Ltd', ' alpha  pte ltd.')).toBe(true);
    expect(sameValue('supplier_name', 'Alpha', '')).toBe(false);
    expect(sameValue('supplier_name', 'Alpha', null)).toBe(false);
  });
  it('accepts a description that contains or is contained by the expected one', () => {
    expect(sameValue('description', 'Nut M8', 'Nut M8 zinc')).toBe(true);
    expect(sameValue('description', 'Nut M8', 'Bolt')).toBe(false);
  });
  it('does not accept 105 for 1O5', () => { expect(sameValue('stock_code', 'BX-1O5-IL', 'BX-105-IL')).toBe(false); });
});

describe('scoreDoc', () => {
  it('scores a correct output as an exact document, skipping optional and period fields', () => {
    const m = scoreDoc(exp, perfect());
    expect(m.fields).toMatchObject({ total: 3, ok: 3, missing: 0, wrong: 0, box_n: 3, box_hit: 3, page_ok: 3 });
    expect(m.rows).toMatchObject({ expected: 2, got: 2, exact: 2, cells_total: 8, cells_ok: 8, recall: 1 });
    expect(m.doc_exact).toBe(true);
  });
  it('separates missing from wrong and flags the other party as role confusion', () => {
    const out = perfect();
    out.fields = [{ key: 'supplier_name', value: 'Beta Sdn Bhd', page: 1, bbox: [100, 100, 120, 400] }, { key: 'invoice_no', value: 'INV-9', page: 1, bbox: [100, 600, 120, 800] }];
    const m = scoreDoc(exp, out);
    expect(m.fields).toMatchObject({ ok: 0, missing: 1, wrong: 2, role_confusion: 1 });
    expect(m.doc_exact).toBe(false);
  });
  it('counts a box hit by centre with a padding of 12/1000 and rejects a far or invalid box', () => {
    const out = perfect();
    out.fields[0].bbox = [100, 70, 120, 90]; // centre x 80 is 20 left of the true box: outside the 12 pad
    out.fields[1].bbox = [5, 5, 3, 3]; // inverted: not a valid box
    const m = scoreDoc(exp, out);
    expect(m.fields.box_n).toBe(2);
    expect(m.fields.box_hit).toBe(1);
  });
  it('accepts supplier_name for shipper_name', () => {
    const packing: ExpectedDoc = { document_type: 'packing_list', fields: [{ key: 'shipper_name', value: 'Alpha', page: 1 }], line_items: [] };
    expect(scoreDoc(packing, { document_type: 'packing_list', fields: [{ key: 'supplier_name', value: 'Alpha' }] }).fields.ok).toBe(1);
  });
  it('matches each expected row to a distinct output row and reports per-column accuracy', () => {
    const out = perfect();
    out.line_items = [out.line_items[1], out.line_items[1]]; // the same row twice cannot satisfy both
    const m = scoreDoc(exp, out);
    expect(m.rows.exact).toBe(1);
    expect(m.rows.by_col.stock_code).toEqual({ total: 2, ok: 1 });
  });
  it('treats purchase and sales perspectives as one type only in the lenient comparison', () => {
    const m = scoreDoc(exp, { ...perfect(), document_type: 'sales_invoice' });
    expect(m).toMatchObject({ type_strict: false, type_lenient: true });
    expect(scoreDoc(exp, { ...perfect(), document_type: 'delivery_order' }).type_lenient).toBe(false);
  });
});

describe('parseOutput', () => {
  it('extracts JSON from prose or a code fence', () => {
    expect(parseOutput('Here:\n```json\n{"document_type":"x"}\n```').value).toEqual({ document_type: 'x' });
  });
  it('reports a reason when there is no usable JSON', () => {
    expect(parseOutput('no braces').error).toBe('no JSON object in reply');
    expect(parseOutput('{"a": }').error).toMatch(/^invalid JSON/);
  });
});

it('exposes a scorer version that is stored with every run', () => { expect(SCORER_VERSION).toMatch(/^\d+$/); });
