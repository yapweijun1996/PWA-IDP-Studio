import { decimalEquals, multiplyDecimals, normalizeDecimal, sumDecimals } from './decimal';
import type { Transaction, Value } from './types';

type Cells = Record<string, Value>;
type State = 'checked' | 'unavailable' | 'review';
export type RowRule = 'INVOICE_SKU' | 'INVOICE_PRICE' | 'INVOICE_TAX' | 'INVOICE_TAX_SUM';
export interface RowFinding {
  code: RowRule;
  pointer: string;
  reason: 'missing' | 'conflict' | 'price' | 'rate' | 'gross' | 'taxSum';
  expected?: string;
  actual?: string;
}
export interface RowCheck {
  index: number; code: string; sku: State; price: State; tax: State;
  quantity: string | null; unitPrice: string | null; extended: string | null; lineTax: string | null;
}
const skuKeys = ['stock_code', 'item_code', 'sku'];
const text = (v: Value) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const normalized = (v: string) => v.toLowerCase().replace(/\s+/g, ' ');
const codes = (row: Cells) => skuKeys.map(key => text(row[key])).filter(Boolean);
const taxKey = (row: Cells) => row.line_tax_amount != null ? 'line_tax_amount' : 'tax_amount';
const negative = (v: string) => v.startsWith('-') ? v : '-' + v;

/** No SKU catalog or jurisdiction-specific tax rate is assumed. Only compare supplied values. */
export function checkInvoiceRows(tx: Transaction, taxIncluded = false) {
  const findings: RowFinding[] = [];
  const rows: RowCheck[] = [];
  if (!['purchase_invoice','sales_invoice'].includes(tx.transaction_type) || !Array.isArray(tx.data.line_items)) return { rows, findings };
  const items: Cells[] = tx.data.line_items.map(row => row && typeof row === 'object' && !Array.isArray(row) ? row : {});
  const descriptions = new Map<string, Set<string>>();
  const skuColumn = skuKeys.find(key => items.some(row => text(row[key])));
  for (const row of items) {
    const sku = codes(row)[0];
    const description = text(row.stock_description) || text(row.description);
    if (!sku || !description) continue;
    const key = normalized(sku);
    const names = descriptions.get(key) ?? new Set<string>();
    names.add(normalized(description));
    descriptions.set(key, names);
  }
  items.forEach((row, index) => {
    const pointer = (key: string) => '/line_items/' + index + '/' + key;
    const aliases = codes(row);
    const code = aliases[0] ?? '';
    const quantity = normalizeDecimal(row.quantity);
    const unitPrice = normalizeDecimal(row.unit_price);
    const amountKey = row.amount != null ? 'amount' : 'line_subtotal';
    const amount = normalizeDecimal(row[amountKey]);
    const lineTax = normalizeDecimal(row[taxKey(row)]);
    const gross = normalizeDecimal(row.gross_amount);
    const discount = normalizeDecimal(row.line_discount ?? row.discount_amount ?? row.discount);
    const extended = quantity !== null && unitPrice !== null
      ? sumDecimals([multiplyDecimals(quantity, unitPrice), negative(discount ?? '0')]) : null;
    const outcome: RowCheck = { index, code, sku: 'unavailable', price: 'unavailable', tax: 'unavailable', quantity, unitPrice, extended, lineTax };
    rows.push(outcome);
    if (skuColumn) {
      const conflict = new Set(aliases.map(normalized)).size > 1 || (descriptions.get(normalized(code))?.size ?? 0) > 1;
      outcome.sku = !code || conflict ? 'review' : 'checked';
      if (outcome.sku === 'review') findings.push({ code: 'INVOICE_SKU', pointer: pointer(skuKeys.find(k => text(row[k])) ?? skuColumn), reason: code ? 'conflict' : 'missing' });
    }
    const inclusive = taxIncluded || (gross === null && extended !== null && amount !== null && lineTax !== null &&
      !decimalEquals(amount, extended) && decimalEquals(amount, sumDecimals([extended, lineTax])));
    if (amount !== null && extended !== null && (!inclusive || lineTax !== null)) {
      const expected = inclusive ? sumDecimals([extended, lineTax!]) : extended;
      outcome.price = decimalEquals(expected, amount) ? 'checked' : 'review';
      if (outcome.price === 'review') findings.push({ code: 'INVOICE_PRICE', pointer: pointer('unit_price'), reason: 'price', expected, actual: amount });
    }
    if (lineTax === null) return;
    const base = inclusive ? extended : amount ?? extended;
    const rate = normalizeDecimal(text(row.tax_rate ?? tx.data.tax_rate).replace(/%$/, ''));
    if (base !== null && rate !== null) {
      const expected = multiplyDecimals(base, rate, true);
      outcome.tax = decimalEquals(expected, lineTax) ? 'checked' : 'review';
      if (outcome.tax === 'review') findings.push({ code: 'INVOICE_TAX', pointer: pointer(taxKey(row)), reason: 'rate', expected, actual: lineTax });
    }
    const printed = gross ?? (inclusive ? amount : null);
    if (base !== null && printed !== null) {
      const expected = sumDecimals([base, lineTax]);
      if (!decimalEquals(expected, printed)) {
        outcome.tax = 'review';
        findings.push({ code: 'INVOICE_TAX', pointer: pointer(gross !== null ? 'gross_amount' : taxKey(row)), reason: 'gross', expected, actual: printed });
      } else if (outcome.tax !== 'review') outcome.tax = 'checked';
    }
  });
  const taxes = rows.map(row => row.lineTax);
  const headerTax = normalizeDecimal(tx.data.tax_amount);
  if (headerTax !== null && taxes.length && taxes.every((tax): tax is string => tax !== null)) {
    const expected = sumDecimals(taxes);
    if (!decimalEquals(expected, headerTax)) findings.push({ code: 'INVOICE_TAX_SUM', pointer: '/tax_amount', reason: 'taxSum', expected, actual: headerTax });
  }
  return { rows, findings };
}
