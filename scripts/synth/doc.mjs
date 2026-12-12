// Content model: builds one synthetic document (printed values + ground truth) from a seeded RNG. No layout here.
import { CURRENCIES, COMPANIES, BUYERS, STREETS, itemPool, DATE_STYLES, MONEY_STYLES, fmtDate, fmtMoney, decimal, isoDate } from './data.mjs';

export const TYPES = {
  purchase_invoice: { no: 'invoice_no', date: 'invoice_date', party: 'supplier_name', role: 'issuer', kind: 'money', prefix: 'INV' },
  sales_invoice: { no: 'invoice_no', date: 'invoice_date', party: 'customer_name', role: 'cp', kind: 'money', prefix: 'INV' },
  purchase_order: { no: 'po_no', date: 'po_date', party: 'supplier_name', role: 'cp', kind: 'money', prefix: 'PO' },
  sales_order: { no: 'order_no', date: 'order_date', party: 'customer_name', role: 'cp', kind: 'money', prefix: 'SO' },
  credit_note: { no: 'credit_note_no', date: 'credit_note_date', party: 'supplier_name', role: 'issuer', kind: 'money', prefix: 'CN' },
  quotation: { no: 'quotation_no', date: 'quotation_date', party: 'supplier_name', role: 'issuer', kind: 'money', prefix: 'QT' },
  delivery_order: { no: 'do_no', date: 'delivery_date', party: 'customer_name', role: 'cp', kind: 'qty', prefix: 'DO' },
  packing_list: { no: 'packing_list_no', date: 'packing_date', party: 'shipper_name', role: 'issuer', kind: 'qty', prefix: 'PL' },
  bill_of_lading: { no: 'bl_no', date: 'bl_date', party: 'shipper_name', role: 'cp', kind: 'bl', prefix: 'BL' },
  statement: { date: 'statement_date', party: 'supplier_name', role: 'issuer', kind: 'statement', prefix: 'ST' },
};
const TAX = { SGD: [9, 'GST'], MYR: [8, 'SST'], GBP: [20, 'VAT'], EUR: [19, 'VAT'], USD: [0], CNY: [0], HKD: [0] };
const digits = (rng, n) => Array.from({ length: n }, () => rng.int(0, 9)).join('');
function docNumber(rng, prefix, year) {
  const yy = String(year).slice(2);
  return rng.pick([() => `${prefix}-${year}-${digits(rng, 6)}`, () => `${prefix}${digits(rng, 7)}`, () => `${prefix}/${yy}/${digits(rng, 5)}`, () => `${prefix}-${yy}${String(rng.int(1, 12)).padStart(2, '0')}-${digits(rng, 4)}`])();
}
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export function randomDate(rng) { return isoDate(rng.pick([2025, 2026]), rng.int(1, 12), rng.int(1, 28)); }

/** Base order lines, shared by the PO/DO/invoice of one three-way set. */
export function pickLines(rng, locale, n, complex) {
  const pool = itemPool(locale); const used = new Set(); const lines = [];
  for (let i = 0; i < n; i++) {
    let it; do { it = rng.pick(pool); } while (used.has(it[0]) && used.size < pool.length); used.add(it[0]);
    const [code, desc, uom, lo, hi] = it;
    const qty = rng.chance(0.12) ? `${rng.int(1, 40)}.${rng.pick(['5', '25', '50'])}`.replace(/^(\d+)\.(5|25|50)$/, (_, a, b) => `${a}.${b.padEnd(2, '0')}`) : String(rng.int(1, 200));
    lines.push({ code: code + (used.size > pool.length ? `-${i}` : ''), desc, uom, price: rng.int(lo, hi), qty, discPct: complex && rng.chance(0.25) ? rng.pick([5, 10, 15]) : 0,
      second: complex && rng.chance(0.18) ? rng.pick(['(special packing, please handle with care)', 'ex-stock, see attached spec', 'replacement for item of previous order']) : null,
      remark: complex && rng.chance(0.2) ? `S/N ${digits(rng, 3)}-${digits(rng, 5)}${rng.chance(0.5) ? ` / Lot ${rng.pick(['A', 'B', 'C'])}${digits(rng, 3)}` : ''}` : null });
  }
  return lines;
}
const cents = (qty, price, discPct) => Math.round(Number(qty) * price * (100 - discPct) / 100);

export function buildDoc(type, rng, o = {}) {
  const cfg = TYPES[type]; const locale = o.locale ?? 'en'; const complex = !!o.complex;
  const currency = o.currency ?? rng.pick(locale === 'ms' ? ['MYR'] : locale === 'zh' ? ['CNY', 'SGD', 'HKD'] : ['SGD', 'SGD', 'USD', 'MYR', 'EUR', 'GBP']);
  const dateIso = o.dateIso ?? randomDate(rng);
  const pool = COMPANIES[locale] ?? COMPANIES.en;
  const name = o.name ?? rng.pick(pool);
  const other = o.other ?? rng.pick(BUYERS);
  const doc = {
    type, cfg, locale, currency, symbol: CURRENCIES[currency], dateIso, complex,
    dateStyle: o.dateStyle ?? (currency === 'USD' && type !== 'statement' && rng.chance(0.6) ? 'mdy' : rng.pick(DATE_STYLES.filter(s => s !== 'mdy'))),
    moneyStyle: o.moneyStyle ?? rng.pick(MONEY_STYLES), currencyMode: o.currencyMode ?? rng.pick(['code', 'symbol']),
    party: { name, addr: [rng.pick(STREETS), `${rng.pick(['Singapore', 'Johor Bahru', 'Kuala Lumpur', 'Shenzhen'])} ${digits(rng, 6)}`] },
    other: { name: other, addr: [rng.pick(STREETS), `Singapore ${digits(rng, 6)}`] },
    regNo: rng.pick([`GST Reg No: M2-${digits(rng, 7)}-${digits(rng, 1)}`, `UEN ${digits(rng, 9)}K`, `SST No: W10-${digits(rng, 4)}-${digits(rng, 8)}`]),
    number: o.number ?? (cfg.no ? docNumber(rng, cfg.prefix, Number(dateIso.slice(0, 4))) : null),
    extras: { dueIso: addDays(dateIso, rng.pick([14, 30, 60])), terms: rng.pick(['Net 30', 'COD', '30 days from invoice date', 'Net 60']), poRef: o.poRef ?? (complex || rng.chance(0.4) ? `PO-${digits(rng, 6)}` : null) },
    flags: { hard: !!o.hard, watermark: complex && rng.chance(0.2) ? rng.pick(['DRAFT', 'COPY', 'DUPLICATE']) : null, carry: complex && rng.chance(0.6), bank: rng.chance(0.5), signature: rng.chance(0.6) },
    fields: [], rows: [], totals: null, notes: [],
  };
  const money = v => fmtMoney(v, doc.moneyStyle);
  doc.money = money; doc.date = iso => fmtDate(iso, doc.dateStyle, locale);
  const add = (key, value, printed, optional = false) => doc.fields.push({ key, value, printed, optional });
  if (cfg.no) add(cfg.no, doc.number, doc.number);
  add(cfg.date, dateIso, doc.date(dateIso));
  add(cfg.party, name, name);

  if (cfg.kind === 'money' || cfg.kind === 'qty') {
    const base = o.lines ?? pickLines(rng, locale, o.rows ?? 6, complex);
    doc.rows = base.map(l => ({ ...l, amount: cents(l.qty, l.price, l.discPct), taxCode: rng.chance(0.5) ? 'SR' : 'ZR' }));
    if (cfg.kind === 'money') {
      const sub = doc.rows.reduce((s, r) => s + r.amount, 0);
      const discount = complex && rng.chance(0.4) ? Math.round(sub * rng.pick([2, 5, 10]) / 100) : 0;
      const shipping = complex && rng.chance(0.4) ? rng.int(500, 4500) : 0;
      const rate = (TAX[currency] ?? [0])[0]; const taxName = (TAX[currency] ?? [0, 'Tax'])[1] ?? 'Tax';
      const taxable = sub - discount + shipping; const tax = Math.round(taxable * rate / 100);
      let total = taxable + tax; let rounding = 0;
      if (currency === 'MYR' && rng.chance(0.7)) { const r = Math.round(total / 5) * 5; rounding = r - total; total = r; }
      doc.totals = { sub, discount, shipping, rate, taxName, tax, rounding, total };
      const showSub = tax > 0 || discount || shipping || rounding || rng.chance(0.5);
      doc.totals.showSub = showSub;
      if (doc.currencyMode === 'code') add('currency', currency, currency); else add('currency', currency, doc.symbol);
      if (showSub) add('subtotal_amount', decimal(sub), money(sub));
      if (tax > 0) add('tax_amount', decimal(tax), money(tax));
      add('total_amount', decimal(total), money(total));
      if (discount) add('discount', decimal(discount), money(discount), true);
      if (shipping) add('shipping_fee', decimal(shipping), money(shipping), true);
      if (rounding) add('rounding', decimal(rounding), money(rounding), true);
    }
  } else if (cfg.kind === 'statement') {
    const n = o.rows ?? 40; let bal = rng.int(500000, 4000000); const opening = bal;
    for (let i = 0; i < n; i++) {
      const isDebit = rng.chance(0.6); const amt = rng.int(1500, 480000);
      bal += isDebit ? amt : -amt;
      doc.rows.push({ date: addDays(dateIso, -(n - i)), reference: `${rng.pick(['INV', 'CN', 'PMT', 'DN'])}-${digits(rng, 6)}`, description: rng.pick(['Sales invoice', 'Payment received - thank you', 'Credit note adjustment', 'Debit note', 'Bank transfer', 'Goods returned', 'Service charge']), debit: isDebit ? amt : 0, credit: isDebit ? 0 : amt, balance: bal });
    }
    const period = `${doc.date(addDays(dateIso, -n))} - ${doc.date(dateIso)}`;
    add('period', period, period); add('opening_balance', decimal(opening), money(opening)); add('closing_balance', decimal(bal), money(bal));
    doc.currencyMode = 'code'; add('currency', currency, currency);
    doc.statement = { opening, closing: bal };
  } else {
    doc.bl = { consignee: other, notify: rng.pick(BUYERS), vessel: rng.pick(['MV Pacific Dawn', 'EVER GLORY', 'MAERSK SENTOSA']), voyage: `${digits(rng, 3)}E`, pol: 'SINGAPORE', pod: rng.pick(['LOS ANGELES', 'ROTTERDAM', 'PORT KLANG']), container: `MSKU${digits(rng, 7)}`, packages: `${rng.int(2, 80)} PKGS`, weight: `${rng.int(200, 9000)}.${rng.int(0, 9)}0 KGS`, cargo: rng.pick(['AUTOMOTIVE FASTENERS', 'PACKAGING MATERIALS', 'ELECTRICAL CABLES']) };
  }
  return doc;
}
