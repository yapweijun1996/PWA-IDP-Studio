import { buildBatch } from '../../contract/build';
import { sha256 } from '../../lib/hash';
import type { ModelOutput } from '../../lib/validate';
import type { Sample, SampleHint } from './catalog';
import invoice from './INV-1048.pdf?raw';
import purchase from './PO-2084.pdf?raw';
import delivery from './DO-3092.pdf?raw';

// All three originals are local ASCII PDFs. Coordinates are in thousandths from the top left.
const pdf = (source: string) => new Blob([source], { type: 'application/pdf' });
const field = (key: string, value: string, bbox: number[]) => ({ key, value, page: 1, bbox, confidence: 0.96 });
const numberBox = [201, 815, 230, 944];
const dateBox = [242, 789, 272, 944];
const currencyBox = [284, 876, 314, 946];
const totalBox = [594, 738, 635, 942];
const partyBox = [232, 55, 261, 303];
const priceColumns = { description: [77, 245], quantity: [480, 509], unit_price: [612, 692], amount: [834, 928] };

function rows(items: ModelOutput['line_items'], columns: Record<string, number[]>) {
  return {
    line_items: items,
    rowEvidence: items.flatMap((_, row) => Object.entries(columns).map(([key, [left, right]]) => ({
      row, key, page: 1, bbox: [439 + row * 68, left, 469 + row * 68, right], confidence: 0.99,
    }))),
  };
}

interface Fixture {
  number: string;
  original: Blob;
  hints: Record<string, SampleHint>;
  output: ModelOutput;
}

export const fixtures: Record<Sample['id'], Fixture> = {
  invoice: {
    number: 'INV-1048', original: pdf(invoice),
    hints: {
      '/invoice_date': { value: '2026-10-26', zh: '按年、月、日的顺序保存为 YYYY-MM-DD。', title: 'Check invoice date', instruction: 'Save the date in YYYY-MM-DD format.' },
      '/total_amount': { value: '100.00', zh: '这个值与明细合计不符，请核对原件上的总额。', title: 'Check invoice total' },
    },
    output: {
      document_type: 'purchase_invoice',
      fields: [
        field('supplier_name', 'Northline Supply', [49, 155, 131, 348]),
        field('po_no', 'PO-2084', [322,815,345,944]),
        field('customer_name', 'Rivermark Co.', partyBox),
        field('invoice_no', 'INV-1048', numberBox),
        field('invoice_date', '26/10/2026', dateBox),
        field('currency', 'SGD', currencyBox),
        field('total_amount', '120.00', totalBox),
      ],
      ...rows([
        { description: 'Desk lamp', quantity: '2', unit_price: '40.00', amount: '80.00' },
        { description: 'Cable tray', quantity: '1', unit_price: '20.00', amount: '20.00' },
      ], priceColumns),
    },
  },
  'purchase-order': {
    number: 'PO-2084', original: pdf(purchase),
    hints: {
      '/currency': { value: 'SGD', zh: '请使用订单上标明的三位货币代码。', title: 'Check currency', instruction: 'Use the three-letter code on the order.' },
      '/line_items/0/unit_price': { value: '40.00', zh: '请核对第一行的单价。', title: 'Check unit price in row 1', instruction: 'Compare the digits with the printed unit price.' },
    },
    output: {
      document_type: 'purchase_order',
      fields: [
        field('supplier_name', 'Northline Supply', partyBox),
        field('po_no', 'PO-2084', numberBox),
        field('customer_name', 'Rivermark Co.', [317,119,342,269]),
        field('po_date', '2026-10-22', dateBox),
        field('currency', 'S$', currencyBox),
        field('total_amount', '100.00', totalBox),
      ],
      ...rows([
        { description: 'Desk lamp', quantity: '2', unit_price: '4O.00', amount: '80.00' },
        { description: 'Cable tray', quantity: '1', unit_price: '20.00', amount: '20.00' },
      ], priceColumns),
    },
  },
  'delivery-order': {
    number: 'DO-3092', original: pdf(delivery),
    hints: {
      '/customer_name': { value: 'Rivermark Co.', zh: '请核对送货单上的收货方。', title: 'Check recipient', instruction: 'Use the customer name under “Deliver to”.' },
      '/line_items/0/quantity': { value: '2', zh: '请核对台灯的交付数量。', title: 'Check quantity in row 1', instruction: 'Check the number of desk lamps delivered.' },
    },
    output: {
      document_type: 'delivery_order',
      fields: [
        field('customer_name', '', partyBox),
        field('do_no', 'DO-3092', numberBox),
        field('delivery_date', '2026-10-28', dateBox),
        field('po_no', 'PO-2084', [284, 815, 314, 946]),
      ],
      ...rows([
        { description: 'Desk lamp', item_code: 'DL-100', quantity: '2x' },
        { description: 'Cable tray', item_code: 'CT-020', quantity: '1' },
      ], { description: [77, 252], item_code: [560, 666], quantity: [878, 924] }),
    },
  },
};

export async function createDemoDocument({ number, original, output }: Fixture) {
  const id = 'demo-' + number.toLowerCase();
  return buildBatch({
    batchId: id, createdAt: new Date().toISOString(), model: null,
    file: { file_id: id + '-original', filename: number + '.pdf', media_type: 'application/pdf', sha256: await sha256(original), size: original.size },
    pages: [{ page_number: 1, width: 600, height: 720 }], renderedPageCount: 1, output,
  });
}
