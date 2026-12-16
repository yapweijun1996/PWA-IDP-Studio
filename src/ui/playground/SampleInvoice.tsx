import {Button,Icon} from '../../ds';
import {useLocale} from '../../ds/locale';
import {sampleInvoice as invoice} from '../../lib/playgroundCompare';

export function SampleInvoice({open,design}:{open?:()=>void;design:()=>void}){
  const {t}=useLocale();
  return <div className="pg-stack pg-sample">
    <div className="ds-row ds-row-between">
      <strong className="ds-row"><Icon name="invoice"/>{open?t('Sample invoice','示例发票'):t('Reference values','参考值')}</strong>
      <small>{t('No API key needed','无需 API 密钥')}</small>
    </div>
    <div className="pg-receipt">
      <div><strong>{invoice.supplier_name}</strong><code>{invoice.invoice_no}</code></div>
      <div><small>{invoice.invoice_date}</small><small>{invoice.po_no}</small></div>
      {invoice.line_items.map(row=><div key={row.description}><span>{row.description} × {row.quantity}</span><span>{row.amount}</span></div>)}
      <div><strong>{t('Total','总额')}</strong><strong>{invoice.currency} {invoice.total_amount}</strong></div>
    </div>
    {open?<Button variant="primary" onClick={open}>{t('Try sample with answers','使用带标准答案的发票示例')}</Button>:<>
      <small>{t('These are the expected values. Run extraction to test a model, or edit the fields locally.','以上是预设参考值。可运行提取测试模型，也可在本机编辑字段。')}</small>
      <Button onClick={design}>{t('Build from sample','用示例创建模板')}</Button>
    </>}
  </div>;
}
