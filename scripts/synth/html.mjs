// Layout: turns a built document into printable page HTML. Every ground-truth value is wrapped in a tight
// <span data-f|data-c> so the generator can read exact bounding boxes back from Chrome.
import { label, title, escapeHtml as e } from './data.mjs';

export const PAGE = { width: 794, height: 1123 };
export const CSS = `
@page{size:794px 1123px;margin:0}*{box-sizing:border-box}body{margin:0;background:#777}@media print{body{background:none}}
.page{width:794px;height:1123px;position:relative;overflow:hidden;background:#fff;break-after:page}.sheet{position:absolute;inset:0;padding:44px 44px 36px;transform-origin:50% 50%}
.st-a{font:12px/1.35 Helvetica,Arial,'PingFang SC','Hiragino Sans GB',sans-serif;color:#111}.st-b{font:12px/1.35 Georgia,'Songti SC',serif;color:#1b1b1b}.st-c{font:11.5px/1.3 'Courier New',Courier,monospace;color:#222}
.hd{display:flex;justify-content:space-between;gap:20px}.hd .l{flex:1}.hd .r{width:300px}.co{font-weight:700;font-size:16px}.ttl{font-size:23px;font-weight:700;text-align:right;margin-bottom:8px}.sm{font-size:10.5px;color:#555}
.meta td{padding:1px 4px}.meta td:first-child{color:#555;white-space:nowrap}.boxes{display:flex;gap:16px;margin:14px 0}.box{flex:1;border:1px solid #999;padding:6px 8px;min-height:78px}.box h4{margin:0 0 3px;font-size:10px;text-transform:uppercase;color:#666}
table.items{width:100%;border-collapse:collapse;table-layout:fixed}table.items th{border-top:1.5px solid #222;border-bottom:1.5px solid #222;padding:4px 6px;text-align:left;font-size:11px;height:28px}
table.items td{padding:0 6px;border-bottom:1px solid #ddd;vertical-align:middle;white-space:nowrap;overflow:hidden}.st-b table.items th{background:#eee}.st-c table.items td{border-bottom:1px dotted #777}
.c-quantity,.c-unit_price,.c-amount,.c-debit,.c-credit,.c-balance,.c-discount_pct{text-align:right}th.c-quantity,th.c-unit_price,th.c-amount,th.c-debit,th.c-credit,th.c-balance,th.c-discount_pct{text-align:right}
.c-row_no{width:30px}.c-stock_code{width:104px}.c-quantity{width:62px}.c-uom{width:48px}.c-unit_price{width:86px}.c-amount{width:96px}.c-discount_pct{width:50px}.c-tax_code{width:44px}.c-date{width:96px}.c-reference{width:118px}.c-debit,.c-credit,.c-balance{width:100px}
.c-description{white-space:normal!important;line-height:13px}.rm{font-size:10px;color:#666;line-height:13px}.carry td{font-style:italic;color:#555;border-bottom:none;height:28px}
.tot{margin:10px 0 0 auto;width:300px}.tot td{padding:2px 6px;white-space:nowrap}.tot td:last-child{text-align:right}.tot tr.g td{border-top:1.5px solid #222;font-weight:700;font-size:13px}
.foot{position:absolute;left:44px;right:44px;bottom:22px;display:flex;justify-content:space-between;font-size:10px;color:#666}.sig{display:flex;gap:40px;margin-top:26px}.sig div{flex:1;border-top:1px solid #333;padding-top:3px;font-size:10px;color:#555}
.wm{position:absolute;left:90px;top:430px;font:700 120px Helvetica,Arial,sans-serif;color:rgba(0,0,0,.07);transform:rotate(-30deg);pointer-events:none}.stamp{position:absolute;border:3px solid rgba(185,28,28,.62);color:rgba(185,28,28,.62);padding:3px 14px;font:700 26px Helvetica,Arial,sans-serif;pointer-events:none}
.noise h2{margin:0 0 12px}.noise p{margin:0 0 8px;color:#444}
`;
const COLS = {
  full: ['stock_code', 'description', 'quantity', 'uom', 'unit_price', 'amount'],
  nocode: ['description', 'quantity', 'uom', 'unit_price', 'amount'],
  numbered: ['row_no', 'stock_code', 'description', 'uom', 'quantity', 'unit_price', 'amount'],
  disc: ['stock_code', 'description', 'quantity', 'unit_price', 'discount_pct', 'amount'],
};
const EXTRA_LABEL = { row_no: '#', discount_pct: 'Disc %', tax_code: 'Tax' };
const ROW_H = lines => lines <= 1 ? 26 : 12 + lines * 13;
const rowLines = r => 1 + (r.second ? 1 : 0) + (r.remark ? 1 : 0);

function columns(doc, rng) {
  const { kind } = doc.cfg;
  if (kind === 'statement') return ['date', 'reference', 'description', 'debit', 'credit', 'balance'];
  let cols = rng.pick(Object.values(COLS)).slice();
  if (!doc.complex && cols.includes('discount_pct')) cols = COLS.full.slice();
  if (cols.includes('discount_pct') && !doc.rows.some(r => r.discPct)) cols = COLS.full.slice();
  if (cols.includes('stock_code') === false && doc.rows.some(r => r.second)) cols = COLS.numbered.slice();
  if (kind === 'qty') cols = cols.filter(c => !['unit_price', 'amount', 'discount_pct'].includes(c));
  return cols;
}
export const printedColumns = cols => cols.filter(c => !['row_no', 'discount_pct', 'tax_code'].includes(c));

/** Splits rows into pages by pixel height; the last page must also have room for the totals block. */
function paginate(doc) {
  const { kind } = doc.cfg; if (!doc.rows.length) return [{ rows: [] }];
  const first = kind === 'statement' ? 560 : 620; const next = 830; const totals = kind === 'money' ? 220 : kind === 'qty' ? 150 : 30;
  const carry = doc.flags.carry && kind === 'money' ? 30 : 0;
  const pages = []; let cur = []; let used = 0; let cap = first;
  doc.rows.forEach((r, i) => {
    const h = ROW_H(kind === 'statement' ? 1 : rowLines(r));
    if (cur.length && used + h > cap - carry) { pages.push({ rows: cur, used }); cur = []; used = 0; cap = next; }
    cur.push(i); used += h;
  });
  pages.push({ rows: cur, used });
  if (pages.at(-1).used + totals > cap) pages.push({ rows: [] });
  return pages;
}

export function renderDoc(doc, rng, docIdx, style, fx = {}) {
  const { cfg, locale } = doc; const t = (key) => label(locale, key, rng); const lab = k => e(t(k));
  const F = (key, shown) => { const f = doc.fields.find(x => x.key === key); return f ? `<span data-f="${key}">${e(shown ?? f.printed)}</span>` : ''; };
  const cols = doc.rows.length ? columns(doc, rng) : []; const pages = paginate(doc); const n = pages.length;
  const issuer = cfg.role === 'issuer' ? doc.party : cfg.kind === 'bl' ? { name: 'Ocean Link Container Lines', addr: doc.party.addr } : doc.other;
  const cp = cfg.role === 'issuer' ? doc.other : doc.party;
  const cpKey = cfg.role === 'issuer' ? 'customer' : cfg.party === 'supplier_name' ? 'supplier' : cfg.party === 'shipper_name' ? 'shipper' : 'customer';
  const partyHtml = (p, key) => `<div class="co">${cfg.party === key ? F(key, p.name) : e(p.name)}</div><div>${p.addr.map(e).join('<br>')}</div>`;
  const issuerHtml = `<div class="co">${cfg.role === 'issuer' ? F(cfg.party) : e(issuer.name)}</div><div>${issuer.addr.map(e).join('<br>')}</div><div class="sm">${e(doc.regNo)}</div>`;
  const metaRows = [];
  if (cfg.no) metaRows.push([lab(cfg.no), F(cfg.no)]);
  metaRows.push([lab(cfg.date), F(cfg.date)]);
  if (cfg.kind !== 'statement' && doc.fields.some(f => f.key === 'currency') && doc.currencyMode === 'code') metaRows.push([lab('currency'), F('currency')]);
  if (['purchase_invoice', 'sales_invoice', 'credit_note'].includes(doc.type)) metaRows.push(['Due Date', e(doc.date(doc.extras.dueIso))], ['Terms', e(doc.extras.terms)]);
  if (doc.type === 'quotation') metaRows.push(['Valid Until', e(doc.date(doc.extras.dueIso))]);
  if (doc.extras.poRef && cfg.kind !== 'statement') metaRows.push([doc.type === 'purchase_order' ? 'Your Ref' : 'Customer PO', e(doc.extras.poRef)]);
  if (cfg.kind === 'statement') for (const k of ['period', 'opening_balance', 'closing_balance']) metaRows.push([lab(k), F(k)]);
  if (cfg.kind === 'statement' && doc.currencyMode === 'code') metaRows.push([lab('currency'), F('currency')]);
  const meta = `<table class="meta">${metaRows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
  const header = `<div class="hd"><div class="l">${issuerHtml}</div><div class="r"><div class="ttl">${e(title(locale, doc.type, rng))}</div>${meta}</div></div>`;
  const boxes = cfg.kind === 'bl'
    ? `<div class="boxes"><div class="box"><h4>${lab('shipper')}</h4>${partyHtml(doc.party, 'shipper_name')}</div><div class="box"><h4>${lab('consignee')}</h4>${partyHtml({ name: doc.bl.consignee, addr: doc.other.addr }, '-')}</div><div class="box"><h4>Notify Party</h4>${e(doc.bl.notify)}</div></div>`
    : `<div class="boxes"><div class="box"><h4>${lab(cpKey)}</h4>${partyHtml(cp, cfg.role === 'issuer' ? '-' : cfg.party)}</div><div class="box"><h4>${doc.type === 'delivery_order' || doc.type === 'packing_list' ? 'Ship To' : 'Reference'}</h4>${doc.type === 'delivery_order' || doc.type === 'packing_list' ? e(cp.addr.join(', ')) : e(doc.extras.poRef ?? '-')}</div></div>`;
  const bl = () => `<div class="boxes"><div class="box"><h4>Vessel / Voyage</h4>${e(doc.bl.vessel)} ${e(doc.bl.voyage)}</div><div class="box"><h4>Port of Loading</h4>${e(doc.bl.pol)}</div><div class="box"><h4>Port of Discharge</h4>${e(doc.bl.pod)}</div></div>
    <div class="boxes"><div class="box"><h4>Container No.</h4>${e(doc.bl.container)}</div><div class="box"><h4>Packages</h4>${e(doc.bl.packages)}</div><div class="box"><h4>Gross Weight</h4>${e(doc.bl.weight)}</div></div>
    <div class="box" style="min-height:120px"><h4>Description of Goods</h4>${e(doc.bl.cargo)}</div><p>Place and date of issue: SINGAPORE &nbsp; ${F(cfg.date)}</p>`;

  const th = c => `<th class="c-${c}">${c in EXTRA_LABEL ? EXTRA_LABEL[c] : lab(c)}</th>`;
  const cell = (r, i, c, shown, first) => {
    const key = c === 'unit_price' ? 'unit_price' : c; const attr = `data-r="${i}" data-c="${key}"`;
    if (c === 'row_no') return `<td class="c-row_no">${i + 1}</td>`;
    if (c === 'tax_code') return `<td class="c-tax_code">${r.taxCode}</td>`;
    if (c === 'discount_pct') return `<td class="c-discount_pct">${r.discPct ? `${r.discPct}%` : ''}</td>`;
    if (c === 'description' && doc.type !== 'statement') return `<td class="c-description"><span ${attr} style="display:inline-block">${e(r.desc)}${r.second ? `<br>${e(r.second)}` : ''}</span>${r.remark ? `<div class="rm">${e(r.remark)}</div>` : ''}</td>`;
    return shown === '' ? `<td class="c-${c}"></td>` : `<td class="c-${c}"><span ${attr}>${e(shown)}</span></td>`;
  };
  const rowHtml = i => {
    const r = doc.rows[i]; const h = ROW_H(cfg.kind === 'statement' ? 1 : rowLines(r)); const m = doc.money;
    const shown = cfg.kind === 'statement'
      ? { date: doc.date(r.date), reference: r.reference, description: r.description, debit: r.debit ? m(r.debit) : '', credit: r.credit ? m(r.credit) : '', balance: m(r.balance) }
      : { stock_code: r.code, description: r.desc, quantity: r.qty, uom: r.uom, unit_price: m(r.price), amount: m(r.amount) };
    return `<tr style="height:${h}px">${cols.map(c => cell(r, i, c, shown[c])).join('')}</tr>`;
  };
  const totalsHtml = () => {
    if (cfg.kind !== 'money') return '';
    const x = doc.totals; const m = doc.money; const row = (k, v, extra = '') => `<tr><td>${extra || lab(k)}</td><td>${v}</td></tr>`;
    return `<table class="tot">${x.showSub ? row('subtotal_amount', F('subtotal_amount')) : ''}${x.discount ? row('discount', `-${F('discount')}`) : ''}${x.shipping ? row('shipping_fee', F('shipping_fee')) : ''}${x.tax ? row('tax_amount', F('tax_amount'), `${e(t('tax_amount'))} ${x.rate}%`) : ''}${x.rounding ? row('rounding', F('rounding')) : ''}
      <tr class="g"><td>${lab('total_amount')}</td><td>${doc.currencyMode === 'symbol' ? `${F('currency')} ` : ''}${F('total_amount')}</td></tr></table>`;
  };
  const sigHtml = () => (doc.flags.signature && cfg.kind !== 'statement' ? `<div class="sig"><div>Authorised signature</div><div>Received by / Date</div></div>` : '') + (doc.flags.bank && cfg.kind === 'money' ? `<p class="sm">Bank: DBS Bank 003-912345-1 · SWIFT DBSSSGSG · Please quote ${e(doc.number)} when paying.</p>` : '');
  const sub = idx => pages[idx].rows.reduce((s, i) => s + (doc.rows[i].amount ?? 0), 0);

  const out = []; let carried = 0;
  pages.forEach((pg, pi) => {
    const first = pi === 0; const last = pi === n - 1; let body = '';
    if (first) body += header + boxes + (cfg.kind === 'bl' ? bl() : '');
    else if (!doc.flags.hard) body += `<div class="hd"><div class="l"><span class="co">${e(issuer.name)}</span></div><div class="r" style="text-align:right">${e(title(locale, doc.type, rng))} ${cfg.no ? e(doc.number) : ''}</div></div><hr>`;
    if (doc.rows.length && pg.rows.length) {
      body += `<table class="items"><thead><tr>${cols.map(th).join('')}</tr></thead><tbody>`;
      if (!first && doc.flags.carry && cfg.kind === 'money') body += `<tr class="carry"><td colspan="${cols.length}">Brought forward: ${doc.money(carried)}</td></tr>`;
      body += pg.rows.map(rowHtml).join('');
      carried += sub(pi);
      if (!last && doc.flags.carry && cfg.kind === 'money') body += `<tr class="carry"><td colspan="${cols.length}">Carried forward: ${doc.money(carried)}</td></tr>`;
      body += '</tbody></table>';
    }
    if (last) body += totalsHtml() + sigHtml();
    const stamp = fx.stamp && pi === (fx.stamp.page ?? 0) % n ? `<div class="stamp" style="left:${fx.stamp.left}px;top:${fx.stamp.top}px;transform:rotate(${fx.stamp.rot}deg)">${e(fx.stamp.text)}</div>` : '';
    const wm = doc.flags.watermark ? `<div class="wm">${doc.flags.watermark}</div>` : '';
    const printed = doc.complex ? ` · Printed ${doc.date('2026-12-12')} 10:32 by ADMIN` : '';
    out.push(`<div class="page st-${style}" data-doc="${docIdx}"><div class="sheet" style="${fx.sheet ?? ''}">${body}</div>${wm}${stamp}${doc.flags.hard ? '' : `<div class="foot"><span>${first ? '' : cfg.no ? e(doc.number) : ''}${printed}</span><span>${e(t('page'))} ${pi + 1} ${e(t('of'))} ${n}</span></div>`}</div>`);
  });
  return { pages: out, cols: printedColumns(cols) };
}

export function noisePage(kind, rng, style, hard = false) {
  const lorem = ['All goods remain the property of the seller until paid in full.', 'Claims for shortage or damage must be made within seven (7) days of receipt.', 'Interest of 1.5% per month is chargeable on overdue accounts.', 'Returns are accepted only with prior written approval and a return authorisation number.'];
  const body = kind === 'blank' ? '' : kind === 'cover' ? `<h2>FAX TRANSMISSION</h2><p>To: Accounts Payable</p><p>From: ${e(rng.pick(['Sales Desk', 'Warehouse']))}</p><p>Pages: ${rng.int(2, 9)} (including cover)</p><p>Confidential — if received in error please notify the sender.</p>` : kind === 'ad' ? `<h2>Annual sale — up to 30% off</h2><p>Visit our showroom. Call 6${rng.int(1000000, 9999999)}.</p>` : `<h2>Terms &amp; Conditions of Sale</h2>${Array.from({ length: 14 }, (_, i) => `<p>${i + 1}. ${e(rng.pick(lorem))}</p>`).join('')}`;
  return `<div class="page noise st-${style}" data-doc="-1"><div class="sheet">${body}</div>${kind === 'blank' && !hard ? '<div class="foot"><span></span><span>- 2 -</span></div>' : ''}</div>`;
}
