import { useState } from 'react';
import { comparePurchase } from '../../contract/match';
import { Button, Card, Checkbox, Icon, Notice, PageHeader } from '../../ds';
import { useLocale } from '../../ds/locale';
import { ComparisonTable } from './Match';

function sample(quantity: number, reference: Record<string, string>, price = 40) {
  const amount = (quantity * price).toFixed(2);
  return { data: {
    po_no: 'PO-4021', supplier_name: 'Northline Supply', customer_name: 'Rivermark Co.', ...reference,
    currency: 'SGD', total_amount: amount,
    line_items: [{ description: 'Desk lamp', quantity: String(quantity), unit_price: price.toFixed(2), amount }],
  } };
}

export function SplitDemo() {
  const { t } = useLocale();
  const [delivery, setDelivery] = useState(false);
  const [invoice, setInvoice] = useState(false);
  const [overcharge, setOvercharge] = useState(false);
  const deliveries = [sample(4, { do_no: 'DO-31' })];
  const invoices = [sample(5, { invoice_no: 'INV-51' })];
  if (delivery) deliveries.push(sample(6, { do_no: 'DO-32' }));
  if (invoice) invoices.push(sample(5, { invoice_no: 'INV-52' }, overcharge ? 42 : 40));
  const rows = comparePurchase(sample(10, {}), deliveries, invoices);
  const matched = rows.every(row => row.state === 'equal');
  return <>
    <PageHeader title={t('Split deliveries and invoices','分批送货与开票')}
      description={t('Ten lamps arrived in two shipments. The supplier billed five at a time. Add the missing documents to reconcile the order.','10 盏台灯分两次送达，供应商每次开票 5 盏。勾选缺少的单据，核对数量和金额。')}
      actions={<Button onClick={() => { setDelivery(false); setInvoice(false); setOvercharge(false); }}><Icon name="refresh" />{t('Start over','重新练习')}</Button>} />
    <div className="match-files">
      <Card><strong>{t('Purchase order','采购单')} · PO-4021</strong>
        <span>{t('10 desk lamps','10 盏台灯')} × SGD 40.00</span><strong>SGD 400.00</strong></Card>
      <Card><strong>{t('Deliveries','送货单')}</strong>
        <span>DO-31 · {t('4 lamps','4 盏')}</span>
        <Checkbox checked={delivery} onChange={e => setDelivery(e.target.checked)} label={t('Include DO-32 · 6 lamps','加入 DO-32 · 6 盏')} /></Card>
      <Card><strong>{t('Invoices','发票')}</strong>
        <span>INV-51 · 5 × SGD 40.00</span>
        <Checkbox checked={invoice} onChange={e => { setInvoice(e.target.checked); setOvercharge(false); }}
          label={t('Include INV-52','加入 INV-52') + ' · 5 × SGD ' + (overcharge ? '42.00' : '40.00')} /></Card>
    </div>
    <div className="ds-row ds-row-between">
      <Notice tone={matched ? 'info' : 'warning'}>{!delivery ? t('Six lamps are missing from receipts. Include DO-32.','还差 6 盏未收货，请加入 DO-32。')
        : !invoice ? t('All ten arrived. Include INV-52 for the last five.','已收齐 10 盏。加入 INV-52 核对剩余 5 盏。')
        : overcharge ? t('INV-52 is SGD 2 above the agreed price per lamp. The extra charge is SGD 10.','INV-52 每盏多收 SGD 2，合计多收 SGD 10。')
        : t('All ten lamps are accounted for. Both invoices total SGD 400.00.','10 盏均已收货，两张发票合计 SGD 400.00。')}</Notice>
      {invoice && delivery && <Button onClick={() => setOvercharge(!overcharge)}>{overcharge ? t('Restore agreed price','恢复约定单价') : t('Simulate a price error','模拟单价错误')}</Button>}
    </div>
    <ComparisonTable rows={rows} />
    <a href="#/demo/workspace">← {t('Sample workspace','演示工作区')}</a>
  </>;
}
