import { isDecimalString, sumDecimals, toScaled } from './decimal';
import type { Transaction, Value } from './types';

export const matchTypes = ['purchase_order', 'delivery_order', 'purchase_invoice'] as const;
export type MatchKind = typeof matchTypes[number];
type Fields = Record<string, Value>;
export interface Comparison {
  field: string;
  item?: string;
  values: (string | null)[];
  state: 'missing' | 'different' | 'equal' | 'ambiguous';
}
const read = (value: Value) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const key = (value: string) => value.replace(/\s+/g, ' ').toLowerCase();
type Purchase = Pick<Transaction, 'data'>;
const documents = (input: Purchase | Purchase[]) => (Array.isArray(input) ? input : [input]).map(tx => tx.data);
const description = (item: Fields) => read(item.description) || read(item.stock_description);

/** Only quantities and extended amounts are additive. Compare all unit prices individually. */
export function comparePurchase(order: Purchase, delivery: Purchase | Purchase[], invoice: Purchase | Purchase[]) {
  const rows: Comparison[] = [];
  const data = [[order.data], documents(delivery), documents(invoice)];
  function check(field: string, groups: (string[] | null)[], item?: string) {
    const additive = ['quantity', 'amount', 'total_amount'].includes(field);
    const numeric = additive || field === 'unit_price';
    const valid = (v: string) => !!v && (!numeric || (isDecimalString(v) && (field !== 'quantity' || toScaled(v) > 0n)));
    const normalize = (v: string) => numeric ? String(toScaled(v)) : key(v);
    let missing = false;
    const distinct = new Set<string>();
    const values = groups.map(group => {
      if (!group) return null;
      if (!group.length || !group.every(valid)) {
        missing = true;
        return group.length > 1 ? group.map(v => v || '?').join(' / ') : group[0] || '';
      }
      const parts = additive && group.length > 1 ? [sumDecimals(group)] : group;
      parts.forEach(v => distinct.add(normalize(v)));
      return [...new Set(parts)].join(' / ');
    });
    rows.push({ field, item, values, state: missing ? 'missing' : distinct.size === 1 ? 'equal' : 'different' });
  }
  for (const [index, field] of [[1, 'do_no'], [2, 'invoice_no']] as const) {
    const numbers = data[index].map(d => read(d[field]));
    if (numbers.length > 1 && (numbers.some(n => !n) || new Set(numbers.map(key)).size !== numbers.length)) {
      rows.push({ field, values: data.map((_, i) => i === index ? numbers.map(n => n || '?').join(' / ') : null),
        state: numbers.some(n => !n) ? 'missing' : 'ambiguous' });
    }
  }
  for (const field of ['po_no','supplier_name','customer_name','currency','total_amount']) {
    check(field, data.map((docs, i) => {
      const values = docs.map(d => read(d[field]));
      if (i === 1 && ['currency','total_amount'].includes(field)) return null;
      if (i === 1 && field === 'supplier_name') return values.some(Boolean) ? values.filter(Boolean) : null;
      return values;
    }));
  }
  const names = new Map<string, string>();
  const duplicate = new Set<string>();
  const groups = data.map(docs => {
    const index = new Map<string, Fields[]>();
    for (const doc of docs) {
      const seen = new Set<string>();
      const items = Array.isArray(doc.line_items) ? doc.line_items : [];
      if (!items.length) names.set('', '');
      for (const row of items) {
        const fields = row && typeof row === 'object' && !Array.isArray(row) ? row : {};
        const name = description(fields);
        const id = key(name);
        names.set(id, name);
        if (seen.has(id)) duplicate.add(id);
        seen.add(id);
        const list = index.get(id) ?? [];
        list.push(fields);
        index.set(id, list);
      }
    }
    return index;
  });
  for (const [id, name] of names) {
    const items = groups.map(index => index.get(id) ?? []);
    if (!id || duplicate.has(id)) {
      rows.push({ field: 'description', item: name, values: items.map(group => group.map(description).join(', ')), state: id ? 'ambiguous' : 'missing' });
      continue;
    }
    for (const field of ['quantity','unit_price','amount']) {
      check(field, items.map((group, i) => i === 1 && field !== 'quantity' ? null : group.map(row => read(row[field]))), name);
    }
    for (const field of ['item_code','unit']) {
      const alternate = field === 'item_code' ? 'stock_code' : 'uom';
      const values = items.map(group => group.map(row => read(row[field]) || read(row[alternate])).filter(Boolean));
      if (values.flat().length > 1) check(field, values.map(v => v.length ? v : null), name);
    }
  }
  return rows;
}
