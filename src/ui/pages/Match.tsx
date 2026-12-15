import { comparePurchase, matchTypes, type Comparison, type MatchKind } from '../../contract/match';
import type { Batch } from '../../contract/types';
import { Badge, Button, Card, Checkbox, Field, Icon, PageHeader, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { workspaceHref } from '../nav';
import { samples } from '../demo/catalog';

export type MatchSelection = Partial<Record<MatchKind, string>> & { extra?: Partial<Record<MatchKind, string[]>> };
export function Match({ docs, demo = false, chosen = {}, onChange }: {
  docs: Batch[]; demo?: boolean; chosen?: MatchSelection; onChange?: (selection: MatchSelection) => void;
}) {
  const { t } = useLocale();
  const labels = useMatchLabels();
  const candidates = docs.flatMap((batch, i) => batch.transactions.map(tx => ({
    tx, name: batch.source_files[0].filename, id: workspaceHref(batch, tx.transaction_id),
    href: demo ? samples[i].href : workspaceHref(batch, tx.transaction_id),
  })));
  const groups = matchTypes.map(kind => {
    const options = candidates.filter(c => c.tx.transaction_type === kind);
    const selection = chosen[kind] === undefined && options.length === 1 ? options[0] : options.find(c => c.id === chosen[kind]);
    const extra = chosen.extra?.[kind] ?? [];
    const selected = options.filter(o => o === selection || extra.includes(o.id));
    const missing = extra.filter(id => !options.some(o => o.id === id));
    const update = (ids: string[], primary = selection?.id ?? '') => onChange?.({
      ...chosen, [kind]: primary, extra: { ...chosen.extra, [kind]: ids },
    });
    return { kind, options, selection, selected, extra, missing, update };
  });
  const [po, deliveries, invoices] = groups.map(g => g.selected.map(o => o.tx));
  const rows = groups.every(g => g.selection && !g.missing.length) ? comparePurchase(po[0], deliveries, invoices) : [];
  return <section className="studio-page ds-sheet">
    <PageHeader actions={<a href="#/demo/split">{t('Try split deliveries and invoices','体验分批送货与开票')} →</a>} title={t('Three-way match','三单匹配')} description={t('Choose a purchase order and all related deliveries and invoices. Quantities and amounts are added by item.','选择一张采购单和对应的送货单、发票。分批送货和开票的数量、金额按商品汇总。')} />
    <div className="match-files">{groups.map(({ kind, options, selection, selected, extra, missing, update }) => <Card key={kind}>
      <strong><Icon name={kind === 'purchase_invoice' ? 'invoice' : kind === 'purchase_order' ? 'purchase-order' : 'delivery-order'} /> {labels[kind]}</strong>
      {(options.length > 1 || (options.length === 1 && !selection)) && <Field label={t('Select document','选择单据')}><Select aria-label={labels[kind]} value={selection?.id ?? ''} onChange={e => update([], e.target.value)}>
        <option value="">{t('Choose…','请选择…')}</option>
        {options.map(o => <option key={o.id} value={o.id}>{o.name} · {o.tx.transaction_id}</option>)}
      </Select></Field>}
      {kind !== 'purchase_order' && options.length > 1 && selection && <div className="match-extra">
        <small>{t('Include other documents','合并其他单据')}</small>
        {options.filter(o => o !== selection).map(o => <Checkbox key={o.id} checked={extra.includes(o.id)}
          label={o.name + ' · ' + o.tx.transaction_id}
          onChange={e => update(e.target.checked ? [...extra, o.id] : extra.filter(id => id !== o.id))} />)}
      </div>}
      {missing.length > 0 && <div role="alert">
        {t('A selected document is no longer available.','已选单据已不可用。')}
        <Button onClick={() => update(extra.filter(id => !missing.includes(id)))}>{t('Remove missing documents','移除失效的单据')}</Button>
      </div>}
      {selected.map(o => <a key={o.id} href={o.href}>{o.name}{options.length > 1 && ' · ' + o.tx.transaction_id} →</a>)}
      {!options.length && <span className="ds-muted">{t('No matching document type','尚无此类单据')}</span>}
    </Card>)}</div>
    {rows.length ? <ComparisonTable rows={rows} /> : <Card className="studio-blank">
      <h2>{t('Choose three documents to compare','选择三份单据开始核对')}</h2>
      <p>{t('Use the same PO number on all three documents.','请使用采购单号相同的三份单据。')}</p>
      <a href="#/demo/match">{t('Try with sample documents','用示例单据体验')} →</a>
    </Card>}
  </section>;
}

function useMatchLabels() {
  const { t } = useLocale();
  return {
    purchase_order: t('Purchase order','采购单'), delivery_order: t('Delivery order','送货单'), purchase_invoice: t('Invoice','发票'),
  };
}

export function ComparisonTable({ rows }: { rows: Comparison[] }) {
  const { t } = useLocale();
  const labels = useMatchLabels();
  const fields: Record<string, string> = {
    invoice_no: t('Invoice number','发票号码'), do_no: t('Delivery number','送货单号'),
    po_no: t('Order number','采购单号'), customer_name: t('Customer','收货方'), supplier_name: t('Supplier','供应商'),
    currency: t('Currency','币种'), total_amount: t('Total','总额'), quantity: t('Quantity','数量'),
    description: t('Item name','商品名称'), unit_price: t('Unit price','单价'), amount: t('Amount','金额'),
    unit: t('Unit','单位'), item_code: t('Item code','商品编号'),
  };
  const differences = rows.filter(row => row.state !== 'equal').length;
  const states = { equal: t('Matches','一致'), different: t('Different','有差异'), missing: t('Check value','需核对'), ambiguous: t('Check rows','明细不明确') };
  return <Card className="comparison">
      <div className="ds-row ds-row-between"><h2>{t('Comparison','核对结果')}</h2>
        <Badge tone={differences ? 'warning' : 'success'}>{differences ? t(`${differences} to check`,`${differences} 项需核对`) : t('Compared values match','比对项一致')}</Badge>
      </div>
      <p className="ds-muted">{t('Rows are paired by description. A dash means the field is outside the comparison. Matching does not approve documents or post to ERP.','按商品名称逐项比对。横线表示该项不参与比对。匹配不会自动批准单据或写入 ERP。')}</p>
      <div className="compare-heading" aria-hidden="true"><span>{t('Field','字段')}</span>{matchTypes.map(kind => <span key={kind}>{labels[kind]}</span>)}<span>{t('Result','结果')}</span></div>
      {[...rows].sort((a,b) => Number(a.state === 'equal') - Number(b.state === 'equal')).map(row => <div className="compare-line" key={row.field + '/' + row.item} data-difference={row.state !== 'equal' || undefined}>
        <strong>{row.item && <small>{row.item}</small>}{fields[row.field]}</strong>
        {row.values.map((value,i) => <div key={matchTypes[i]}><span>{labels[matchTypes[i]]}</span>{value === null ? '—' : value || t('Missing','缺失')}</div>)}
        <Badge tone={row.state === 'equal' ? 'success' : 'warning'}>{states[row.state]}</Badge>
      </div>)}
    </Card>;
}
