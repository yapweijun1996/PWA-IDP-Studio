import type { PageSource, TextItem } from './agent/pageSource';
import type { DocumentType } from './types';

const quantity = /^(qty\.?|quantity|数量)$/i;
const price = /^(unit price|price per unit|单价)$/i;
const amount = /^(amount|line amount|extended amount|金额)$/i;
const item = /^(item|item code|item description|sku|description|品名|商品编码|描述)$/i;
const totals = /^(sub\s*total|grand total|tax total|total (?:amount|due|payable)|合计|小计|总计)(?:\s|:|$)/i;
const number = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const centerX = ({bbox}: TextItem) => bbox.x + bbox.width / 2;
const centerY = ({bbox}: TextItem) => bbox.y + bbox.height / 2;

export class MissingInvoiceRowsError extends Error {}
export const LONG_INVOICE_ROWS = 12;
export interface InvoiceRowCount { page: number; count: number }
export const isInvoice = (type: DocumentType) => type === 'purchase_invoice' || type === 'sales_invoice';

function countPageRows(items: TextItem[]): number {
  const lines: TextItem[][] = [];
  // Align baselines while allowing small font-size differences between columns.
  for (const item of [...items].sort((a,b) => centerY(a) - centerY(b))) {
    const line = lines.at(-1);
    if (line && centerY(item) - centerY(line[0]) <= Math.min(item.bbox.height, line[0].bbox.height) / 3) line.push(item);
    else lines.push([item]);
  }
  const columnsFor = (line: TextItem[]) => [quantity, price, amount, item].map(pattern => line.find(cell => pattern.test(cell.text.trim().replace(/\s+/g, ' '))));
  const heading = lines.findIndex(line => columnsFor(line).every(Boolean));
  if (heading < 0) return 0;
  const headers = [...lines[heading]].sort((a,b) => centerX(a) - centerX(b));
  const [qty, unit, sum, description] = columnsFor(headers);
  let rows = 0;
  for (const line of lines.slice(heading + 1)) {
    const cells = line.map(entry => [entry.text.trim(), headers.reduce((nearest, header) =>
      Math.abs(centerX(entry) - centerX(header)) < Math.abs(centerX(entry) - centerX(nearest)) ? header : nearest,
    headers[0])] as const);
    const hasNumber = (column: TextItem | undefined) => cells.some(([value, header]) => header === column && number.test(value));
    if (hasNumber(qty) && hasNumber(unit) && hasNumber(sum) && cells.some(([value, header]) => header === description && /[\p{L}\d]/u.test(value))) rows++;
    else if (line.some(entry => totals.test(entry.text.trim()))) break;
  }
  return rows;
}

/** A lower bound from recognizable printed table rows. Unknown layouts contribute no estimate. */
export async function invoiceRowCounts(source: PageSource, pages: number[], signal?: AbortSignal): Promise<InvoiceRowCount[]> {
  const counts: InvoiceRowCount[] = [];
  for (const page of pages) {
    signal?.throwIfAborted();
    const count = countPageRows(await source.textItems(page).catch(() => []));
    if (count) counts.push({page, count});
  }
  return counts;
}
