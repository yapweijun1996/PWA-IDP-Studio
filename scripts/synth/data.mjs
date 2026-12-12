// Seeded randomness, vocabulary, labels and formatting for the synthetic document generator.
export function makeRng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = list => list[Math.floor(f() * list.length)];
  f.chance = p => f() < p;
  f.shuffle = list => { const c = [...list]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
  return f;
}
export const CURRENCIES = { SGD: 'S$', USD: 'US$', MYR: 'RM', EUR: '€', GBP: '£', CNY: 'RMB', HKD: 'HK$' };
export const COMPANIES = {
  en: ['Alpha Precision Pte Ltd', 'Borneo Trading Sdn Bhd', 'Crestline Logistics Pte Ltd', 'Delta Fastener Supplies', 'Evergreen Packaging Co., Ltd', 'Fujiwara Industrial Co., Ltd', 'Global Tech Components Ltd', 'Harbor Steel & Wire Pte Ltd', 'Island Chemical Distributors', 'Kensington Office Supplies Ltd', 'Lion City Electrical Pte Ltd', 'Maple & Oak Furniture LLP'],
  zh: ['新加坡精密五金有限公司', '华信包装材料有限公司', '恒达物流有限公司', '鼎盛电子科技有限公司'],
  ms: ['Syarikat Maju Jaya Sdn Bhd', 'Perniagaan Seri Murni Sdn Bhd', 'Kilang Perabot Harmoni Sdn Bhd'],
};
export const BUYERS = ['Orchid Manufacturing Pte Ltd', 'Pacific Retail Holdings Pte Ltd', 'Northwind Assembly Sdn Bhd'];
export const STREETS = ['12 Tuas South Avenue 4', '88 Jalan Perindustrian 3', '5 Kallang Way, #02-11', '301 Orchard Road, Level 9', '27 Jurong Port Road', '19 Lorong Bakar Batu', '1 Harbourfront Walk'];
const ITEMS = {
  en: [['BLT-M8-50', 'Hex bolt M8 x 50mm zinc', 'PCS', 18, 95], ['NUT-M8-ZN', 'Hex nut M8 zinc plated', 'PCS', 6, 40], ['WSH-8-FL', 'Flat washer 8mm', 'PCS', 3, 22], ['CTN-403030', 'Carton box 40x30x30cm', 'EA', 120, 380], ['TAP-48-CL', 'Packing tape 48mm clear', 'ROLL', 90, 260], ['LBL-A5-500', 'Thermal label A5 (500/roll)', 'ROLL', 650, 1800], ['CBL-C6-305', 'Cat6 cable, 305m box', 'BOX', 9500, 21000], ['PAL-1200', 'Wooden pallet 1200x1000', 'EA', 1400, 2900], ['GLV-NIT-L', 'Nitrile gloves size L', 'BOX', 780, 1450], ['OIL-HYD-20', 'Hydraulic oil 20L drum', 'DRM', 8800, 15500], ['FLT-AIR-01', 'Air filter element Ø120', 'PCS', 1200, 4800], ['BX-1O5-IL', 'Bracket 1O5 steel, I/L type', 'PCS', 250, 900], ['PEN-BLK-12', 'Ball pen black (12 pcs)', 'DOZ', 240, 520], ['PPR-A4-80', 'Copy paper A4 80gsm "Premium"', 'RM', 560, 880], ['SLV-50-SS', 'Sleeve 50mm, S/S 304 & seal', 'SET', 3200, 7400], ['MTR-3PH-2K', 'Motor 3-phase 2.2kW 4P', 'EA', 41000, 98000]],
  zh: [['LJ-M8-50', '螺栓 M8×50 镀锌', 'PCS', 18, 95], ['BZ-4030', '包装纸箱 40×30×30cm', 'EA', 120, 380], ['JD-48', '透明胶带 48mm', 'ROLL', 90, 260], ['DL-3X2', '电缆 3×2.5mm²', 'M', 450, 1250], ['SK-20L', '液压油 20升桶装', 'DRM', 8800, 15500]],
  ms: [['BLT-M8-50', 'Bolt heksagon M8 x 50mm', 'PCS', 18, 95], ['KTN-403030', 'Kotak karton 40x30x30cm', 'EA', 120, 380], ['PTA-48', 'Pita pelekat 48mm', 'ROLL', 90, 260], ['MNY-HID-20', 'Minyak hidraulik 20L', 'DRM', 8800, 15500]],
};
export const itemPool = locale => ITEMS[locale] ?? ITEMS.en;
const L = {
  en: {
    title: { purchase_invoice: ['Tax Invoice', 'Invoice', 'Supplier Invoice'], sales_invoice: ['Tax Invoice', 'Sales Invoice'], purchase_order: ['Purchase Order', 'PO'], sales_order: ['Sales Order', 'Order Confirmation'], credit_note: ['Credit Note'], quotation: ['Quotation', 'Quote'], delivery_order: ['Delivery Order', 'Delivery Note'], packing_list: ['Packing List'], bill_of_lading: ['Bill of Lading'], statement: ['Statement of Account'] },
    invoice_no: ['Invoice No', 'Inv #', 'Tax Invoice No.'], invoice_date: ['Date', 'Invoice Date'], po_no: ['PO No', 'Purchase Order #'], po_date: ['PO Date', 'Date'], order_no: ['Order No', 'SO #'], order_date: ['Order Date', 'Date'],
    do_no: ['DO No', 'Delivery Note #'], delivery_date: ['Delivery Date', 'Date'], credit_note_no: ['Credit Note No', 'CN #'], credit_note_date: ['Date', 'CN Date'], quotation_no: ['Quote No', 'Quotation #'], quotation_date: ['Date', 'Quote Date'],
    packing_list_no: ['Packing List No', 'PL #'], packing_date: ['Date', 'Packing Date'], bl_no: ['B/L No', 'Bill of Lading No.'], bl_date: ['Date of Issue', 'B/L Date'], statement_date: ['Statement Date', 'Date'], period: ['Period'], opening_balance: ['Opening Balance', 'Brought Forward'], closing_balance: ['Closing Balance', 'Balance Due'],
    currency: ['Currency'], subtotal_amount: ['Subtotal', 'Sub-total'], tax_amount: ['GST', 'Tax', 'SST'], total_amount: ['Total', 'Grand Total', 'Total Payable'], shipping_fee: ['Shipping', 'Freight'], discount: ['Discount'], rounding: ['Rounding'],
    stock_code: ['Item Code', 'Code', 'Part No'], description: ['Description', 'Item'], quantity: ['Qty', 'Quantity'], uom: ['UOM', 'Unit'], unit_price: ['Unit Price', 'Price'], amount: ['Amount', 'Total'], date: ['Date'], reference: ['Reference', 'Ref'], debit: ['Debit'], credit: ['Credit'], balance: ['Balance'],
    issuer: ['From'], supplier: ['Supplier', 'Vendor'], customer: ['Bill To', 'Customer', 'Sold To'], shipper: ['Shipper'], consignee: ['Consignee'], page: 'Page', of: 'of',
  },
  zh: {
    title: { purchase_invoice: ['发票'], sales_invoice: ['销售发票'], purchase_order: ['采购订单'], sales_order: ['销售订单'], credit_note: ['贷项通知单'], quotation: ['报价单'], delivery_order: ['送货单'], packing_list: ['装箱单'], statement: ['对账单'] },
    invoice_no: ['发票号码'], invoice_date: ['开票日期'], po_no: ['订单编号'], po_date: ['订单日期'], order_no: ['订单编号'], order_date: ['订单日期'], do_no: ['送货单号'], delivery_date: ['送货日期'], total_amount: ['合计'], subtotal_amount: ['小计'], tax_amount: ['税额'],
    stock_code: ['货号'], description: ['品名'], quantity: ['数量'], uom: ['单位'], unit_price: ['单价'], amount: ['金额'], customer: ['客户'], supplier: ['供应商'], page: '第', of: '/',
  },
  ms: {
    title: { purchase_invoice: ['Invois Cukai'], sales_invoice: ['Invois Jualan'], purchase_order: ['Pesanan Pembelian'], delivery_order: ['Nota Penghantaran'], quotation: ['Sebut Harga'] },
    invoice_no: ['No. Invois'], invoice_date: ['Tarikh'], po_no: ['No. PO'], po_date: ['Tarikh PO'], do_no: ['No. DO'], delivery_date: ['Tarikh Hantar'], total_amount: ['Jumlah', 'Jumlah Keseluruhan'], subtotal_amount: ['Jumlah Kecil'], tax_amount: ['SST'],
    description: ['Perihal'], quantity: ['Kuantiti'], unit_price: ['Harga Seunit'], amount: ['Amaun'], customer: ['Pelanggan'], supplier: ['Pembekal'], page: 'Muka surat', of: 'daripada',
  },
};
export function label(locale, key, rng) { const v = L[locale]?.[key] ?? L.en[key]; return Array.isArray(v) ? rng.pick(v) : v; }
export function title(locale, type, rng) { return rng.pick(L[locale]?.title?.[type] ?? L.en.title[type]); }
const MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ms: ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'] };
export const DATE_STYLES = ['dmy', 'dmon', 'iso', 'dotted', 'mdy'];
export function fmtDate(iso, style, locale) {
  const [y, m, d] = iso.split('-');
  if (locale === 'zh' && style !== 'iso') return `${y}年${Number(m)}月${Number(d)}日`;
  switch (style) {
    case 'dmy': return `${d}/${m}/${y}`;
    case 'mdy': return `${m}/${d}/${y}`;
    case 'dmon': return `${Number(d)} ${(MON[locale] ?? MON.en)[Number(m) - 1]} ${y}`;
    case 'dotted': return `${d}.${m}.${y}`;
    default: return iso;
  }
}
export const MONEY_STYLES = ['us', 'plain', 'space', 'eu'];
export function fmtMoney(cents, style) {
  const abs = Math.abs(cents); const whole = String(Math.floor(abs / 100)); const frac = String(abs % 100).padStart(2, '0');
  const group = sep => whole.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const body = style === 'plain' ? `${whole}.${frac}` : style === 'space' ? `${group(' ')}.${frac}` : style === 'eu' ? `${group('.')},${frac}` : `${group(',')}.${frac}`;
  return cents < 0 ? `-${body}` : body;
}
export const decimal = cents => `${cents < 0 ? '-' : ''}${Math.floor(Math.abs(cents) / 100)}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
export const isoDate = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
