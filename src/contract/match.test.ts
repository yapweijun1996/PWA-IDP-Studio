import { expect, it } from 'vitest';
import { comparePurchase } from './match';
import type { Transaction } from './types';

function transaction(): Transaction {
  return { transaction_type: 'purchase_order', transaction_id: 't1', document_id: 'd1', status: 'validated', business_key: null, revision: 1, field_evidence: {}, data: {
    customer_name: 'Rivermark Co.', supplier_name: 'Northline', po_no: 'PO-1', currency: 'SGD', total_amount: '100.00',
    line_items: [
      { description: 'Desk lamp', quantity: '2', unit_price: '40', amount: '80' },
      { description: 'Cable tray', quantity: '1', unit_price: '20', amount: '20' },
    ],
  } };
}
it('pairs unique rows by description and compares decimal values independently of formatting', () => {
  const delivery = transaction();
  delivery.data.line_items = [{ description: 'Cable tray', quantity: '1.0' }, { description: ' desk  LAMP ', quantity: '2' }];
  delete delivery.data.currency;
  delete delivery.data.total_amount;
  const before = JSON.stringify(delivery);
  expect(comparePurchase(transaction(), delivery, transaction()).every(row => row.state === 'equal')).toBe(true);
  expect(JSON.stringify(delivery)).toBe(before);
});
it('reports reference, price, quantity and total differences without a rounding tolerance', () => {
  const invoice = transaction();
  invoice.data.po_no = 'PO-2';
  invoice.data.total_amount = '100.001';
  invoice.data.line_items = [{ description: 'Desk lamp', quantity: '1', unit_price: '80', amount: '80' }];
  const result = comparePurchase(transaction(), transaction(), invoice);
  expect(result.filter(row => row.state === 'different').map(row => row.field)).toEqual(['po_no','total_amount','quantity','unit_price']);
  expect(result.some(row => row.item === 'Cable tray' && row.state === 'missing')).toBe(true);
});
it('refuses empty or duplicate line descriptions, invalid quantities and missing order numbers', () => {
  const doc = transaction();
  delete doc.data.po_no;
  doc.data.line_items = [];
  expect(comparePurchase(doc, doc, doc).filter(row => row.state === 'missing').map(row => row.field)).toEqual(['po_no','description']);
  doc.data.line_items = [{ description: 'Pen' }, { description: 'pen' }, { description: 'Desk lamp', quantity: '2x' }];
  const result = comparePurchase(transaction(), doc, transaction());
  expect(result.find(row => row.item === 'pen')?.state).toBe('ambiguous');
  expect(result.find(row => row.item === 'Desk lamp' && row.field === 'quantity')?.state).toBe('missing');
});

function split(index: number) {
  const doc = transaction();
  doc.data.invoice_no = 'INV-' + index;
  doc.data.do_no = 'DO-' + index;
  doc.data.total_amount = index === 1 ? '40' : '60';
  doc.data.line_items = [
    { description: 'Desk lamp', quantity: '1', unit_price: '40.0', amount: '40.00' },
    ...(index === 1 ? [] : [{ description: 'Cable tray', quantity: '1', unit_price: '20', amount: '20' }]),
  ];
  return doc;
}
it('combines partial shipments and bills by item independently of order and split', () => {
  expect(comparePurchase(transaction(), [split(2), split(1)], [split(1), split(2)]).every(r => r.state === 'equal')).toBe(true);
  const partial = comparePurchase(transaction(), [split(1)], [split(1), split(2)]);
  expect(partial.find(r => r.item === 'Desk lamp' && r.field === 'quantity')?.values).toEqual(['2','1','2']);
  expect(partial.find(r => r.item === 'Cable tray' && r.field === 'quantity')?.state).toBe('missing');
});
it('flags duplicate references, inconsistent prices, currency and incomplete documents even when totals match', () => {
  const one = split(1), two = split(2);
  two.data.invoice_no = ' inv-1 ';
  two.data.currency = 'MYR';
  two.data.line_items = [{ description: 'Desk lamp', quantity: '1', unit_price: '50', amount: '40' }];
  const result = comparePurchase(transaction(), [split(1), split(1)], [one, two]);
  for (const field of ['invoice_no','do_no']) expect(result.find(r => r.field === field)?.state).toBe('ambiguous');
  for (const field of ['unit_price','currency']) expect(result.find(r => r.field === field)?.state).toBe('different');
  two.data.line_items = [];
  expect(comparePurchase(transaction(), transaction(), [transaction(), two]).some(r => r.field === 'description')).toBe(true);
});
