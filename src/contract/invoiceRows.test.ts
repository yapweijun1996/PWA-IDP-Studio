import { describe, expect, it } from 'vitest';
import { buildBatch, buildBatchFromSegments } from './build';
import { invoiceInput } from './fixtures';
import { checkInvoiceRows } from './invoiceRows';
import { correctField } from './review';
import { businessIssues, reconcileTotals } from './rules';
import { exportEligibleTransactions, validateBatch } from './validate';
import type { Transaction, Value } from './types';
import { checkProfileOutput } from '../lib/validate';
import { parseProfileImport } from '../lib/profiles';
import example from '../../examples/developer-invoice.json?raw';

const items = [
  { stock_code: 'A-01', description: 'Lamp', quantity: '2', unit_price: '40', amount: '80', tax_rate: '8', tax_amount: '6.40', gross_amount: '86.40' },
  { stock_code: 'B-02', description: 'Tray', quantity: '1', unit_price: '20', amount: '20', tax_rate: '8', tax_amount: '1.60', gross_amount: '21.60' },
];
function sample() {
  const input = invoiceInput();
  input.output.line_items = structuredClone(items);
  input.output.fields = Object.entries({
    supplier_name: 'Sample', invoice_date: '2026-12-14', currency: 'MYR', invoice_no: 'INV-A',
    subtotal_amount: '100', tax_amount: '8', shipping_fee: '3.00', discount_amount: '(10.00)', total_amount: '101',
  }).map(([key,value]) => ({ key, value, bbox: [0, 0, 10, 10], confidence: 1, page: 1 }));
  return input;
}
function rows(tx: Transaction) { return tx.data.line_items as Record<string,Value>[]; }

describe('invoice checks', () => {
  it('validates SKU, price, tax and totals without changing captured amounts', () => {
    const batch = buildBatch(sample());
    const tx = batch.transactions[0];
    expect(checkInvoiceRows(tx).rows.map(r => [r.sku,r.price,r.tax])).toEqual([['checked','checked','checked'],['checked','checked','checked']]);
    expect(checkInvoiceRows(tx).findings).toEqual([]);
    expect(reconcileTotals(tx)?.ok).toBe(true);
    expect(exportEligibleTransactions(batch)).toEqual([tx.transaction_id]);
    expect(tx.data.total_amount).toBe('101');
  });

  it.each([
    ['unit_price', '39', 'INVOICE_PRICE', '/line_items/0/unit_price'],
    ['tax_rate', '9', 'INVOICE_TAX', '/line_items/0/tax_amount'],
    ['tax_amount', '7.40', 'INVOICE_TAX', '/line_items/0/tax_amount'],
    ['gross_amount', '87.40', 'INVOICE_TAX', '/line_items/0/gross_amount'],
  ])('blocks contradictory %s even with a balanced grand total, and rechecks corrections', (field, bad, code, pointer) => {
    const batch = buildBatch(sample());
    const tx = batch.transactions[0];
    const value = rows(tx)[0][field];
    const changed = correctField(batch, tx.transaction_id, '/line_items/0/' + field, bad, 'test contradiction');
    expect(reconcileTotals(changed.transactions[0])?.ok).toBe(true);
    expect(changed.issues.some(i => i.rule_code === code && i.status === 'open' && i.message.startsWith(pointer + ':'))).toBe(true);
    expect(exportEligibleTransactions(changed)).toEqual([]);
    const corrected = correctField(changed, tx.transaction_id, '/line_items/0/' + field, value, 'confirmed original');
    expect(exportEligibleTransactions(corrected)).toEqual([tx.transaction_id]);
    expect(corrected.issues.filter(i => i.rule_code === code).every(i => i.status === 'resolved')).toBe(true);
  });

  it('compares only complete line taxes to header tax', () => {
    const batch = buildBatch(sample());
    const tx = batch.transactions[0];
    tx.data.tax_amount = '7.00';
    expect(businessIssues(batch).some(i => i.rule_code === 'INVOICE_TAX_SUM')).toBe(true);
    delete rows(tx)[1].tax_amount;
    expect(businessIssues(batch).some(i => i.rule_code === 'INVOICE_TAX_SUM')).toBe(false);
  });

  it('warns on conflicting codes and gaps in a populated column, allows repeats and absent columns', () => {
    const tx = buildBatch(sample()).transactions[0];
    const items = rows(tx);
    const warnings = () => checkInvoiceRows(tx).findings.filter(f => f.code === 'INVOICE_SKU');
    items[1].stock_code = 'a-01';
    expect(warnings()).toHaveLength(2);
    items[1].description = 'lamp';
    expect(warnings()).toEqual([]);
    items[1].item_code = 'Z';
    expect(warnings()).toHaveLength(1);
    delete items[1].item_code;
    delete items[1].stock_code;
    expect(warnings()[0]).toMatchObject({ reason: 'missing', pointer: '/line_items/1/stock_code' });
    delete items[0].stock_code;
    expect(warnings()).toEqual([]);
    expect(checkInvoiceRows(tx).rows[0].sku).toBe('unavailable');
  });

  it('keeps exact fractional quantities, discounts and percentage points, including the tolerance boundary', () => {
    const tx = buildBatch(sample()).transactions[0];
    tx.data.line_items = [{ quantity: '0.125', unit_price: '100.00', line_discount: '-2.50', amount: '10',
      tax_rate: '8%', line_tax_amount: '0.80', gross_amount: '10.81' }];
    tx.data.tax_amount = '0.80';
    expect(checkInvoiceRows(tx).findings).toEqual([]);
    rows(tx)[0].gross_amount = '10.810001';
    expect(checkInvoiceRows(tx).findings[0].reason).toBe('gross');
    tx.transaction_type = 'delivery_order';
    expect(checkInvoiceRows(tx).rows).toEqual([]);
  });

  it('does not invent a tax rate or an amount from unreadable cells', () => {
    const tx = buildBatch(sample()).transactions[0];
    tx.data.line_items = [{ quantity: '3', unit_price: '', amount: '12', tax_amount: '2' }];
    expect(checkInvoiceRows(tx).rows[0]).toMatchObject({ price: 'unavailable', tax: 'unavailable' });
  });
});

describe('developer template', () => {
  it('imports the portable example, keeps two documents spanning three pages and supports separate row transactions', () => {
    const imported = parseProfileImport(example);
    expect(imported.errors).toEqual([]);
    const profile = imported.profiles[0];
    expect([profile.fields.length,profile.rowFields.length]).toEqual([16,12]);
    const input = sample();
    const cell = (value: string) => ({ value, bbox: [1, 2, 30, 40], page: 1, confidence: 1 });
    const output = (invoice_no: string) => checkProfileOutput({
      document_type: 'purchase_invoice',
      fields: Object.entries({ invoice_no, invoice_date:'2026-12-01', due_date:'2026-12-31', address:'Office',
        bill_to:'Buyer', ship_to:'Warehouse', subtotal_amount:'100', tax_amount:'8', discount_amount:'(10.00)', total_amount:'98' })
        .map(([key,value]) => ({key,...cell(value)})),
      line_items: items.map(({tax_amount, ...item}, i) => Object.fromEntries(
        Object.entries({...item, row_no:String(i+1), line_tax_amount:tax_amount, uom:'EA'}).map(([k,v])=>[k,cell(v)]))),
    }, profile);
    const build = (rowsAsTransactions: boolean) => buildBatchFromSegments({
      ...input, rowsAsTransactions, pages: [1,2,3].map(page_number => ({...input.pages[0],page_number})),
      segments: [{ pages: [1,2], output: output('I-1'), boundary_status: 'confirmed' },
        { pages: [3], output: output('I-2'), boundary_status: 'confirmed' }],
    });
    const invoices = build(false);
    expect(validateBatch(invoices).ok).toBe(true);
    expect(invoices.documents.map(d=>d.page_refs.length)).toEqual([2,1]);
    expect(invoices.transactions.map(tx=>tx.data.invoice_no)).toEqual(['I-1','I-2']);
    expect(invoices.transactions[0].data).toMatchObject({due_date:'2026-12-31', bill_to:'Buyer',ship_to:'Warehouse',discount_amount:'-10.00'});
    expect(rows(invoices.transactions[0])[0]).toMatchObject({ row_no:1, stock_code:'A-01', line_tax_amount:'6.40' });
    expect(exportEligibleTransactions(invoices)).toHaveLength(2);
    const split = build(true);
    expect(validateBatch(split).ok).toBe(true);
    expect(split.transactions.filter(tx=>tx.transaction_type==='statement_entry')).toHaveLength(4);
    expect(split.transactions.filter(tx=>tx.transaction_type==='purchase_invoice')).toHaveLength(2);
  });
});
