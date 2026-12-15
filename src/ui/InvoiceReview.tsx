import type { RowFinding, checkInvoiceRows } from '../contract/invoiceRows';
import type { Value } from '../contract/types';
import { padDecimals } from '../contract/decimal';
import { totalsLedger, type TotalsCheck } from '../contract/rules';
import { Badge, Disclosure } from '../ds';
import { useLocale } from '../ds/locale';

export function findingLabel(finding: RowFinding, zh: boolean) {
  const { reason, expected, actual } = finding;
  const index = /^\/line_items\/(\d+)\//.exec(finding.pointer)?.[1];
  const row = index === undefined ? '' : zh ? `第 ${Number(index) + 1} 行 · ` : `Row ${Number(index) + 1} · `;
  if (reason === 'missing') return row + (zh ? '其他行有 SKU，请检查此行是否漏填。' : 'Other rows have SKUs. Check this row for a missing code.');
  if (reason === 'conflict') return row + (zh ? '商品编号与描述的对应关系有冲突，请核对原件。' : 'Item codes or their descriptions conflict. Check the original.');
  const labels = {
    price: ['Line amount', '行金额'], rate: ['Tax at printed rate', '按票面税率计税'],
    gross: ['Amount including tax', '含税金额'], taxSum: ['Sum of line taxes', '各行税额合计'],
  };
  const label = labels[reason][zh ? 1 : 0];
  return row + label + ' ' + padDecimals(expected!) + (zh ? '，票面为 ' : ', printed ') + padDecimals(actual!) + '.';
}

export function LineReview({ checks }: { checks: ReturnType<typeof checkInvoiceRows> }) {
  const { t, zh } = useLocale();
  const { rows, findings } = checks;
  const columns = ['sku', 'price', 'tax'] as const;
  const labels = { sku: 'SKU', price: t('Qty × price','数量 × 单价'), tax: t('Tax','税额') };
  const names = { checked: t('Checked','已核对'), unavailable: t('Insufficient data','信息不足'), review: t('Review','需核对') };
  const issues = new Map<number, RowFinding[]>();
  for (const finding of findings) {
    const i = Number(finding.pointer.split('/')[2]);
    issues.set(i, [...(issues.get(i) ?? []), finding]);
  }
  const label = t('Line checks','明细校验') + ' · ' + (findings.length
    ? t(`${findings.length} to review`, `${findings.length} 项需核对`)
    : t(`${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`, `共 ${rows.length} 行`));
  return <div className="invoice-lines">
    <Disclosure label={label}>
      <p className="ds-muted">{t('SKU checks compare codes within this invoice. A dash means there is too little information to check.', 'SKU 仅在本单据内比对。横线表示现有信息不足以校验。')}</p>
      <div className="invoice-check-grid"><strong>{t('Row','行号')}</strong>{columns.map(key => <strong key={key}>{labels[key]}</strong>)}</div>
      {rows.map(row => <div key={row.index}>
        <div className="invoice-check-grid">
          <span>{row.index + 1}</span>
          {columns.map(key => {
            const status = row[key];
            const value = key === 'sku' ? row.code : key === 'price' ? row.extended : row.lineTax;
            return <span key={key} data-state={status} title={names[status]}>
              {status === 'unavailable' ? '—' : status === 'review' ? names.review : key === 'sku' ? value : padDecimals(value!)}
            </span>;
          })}
        </div>
        {issues.get(row.index)?.map(f => <p className="ds-tone-warning" key={f.reason}>{findingLabel(f, zh)}</p>)}
      </div>)}
      {findings.filter(f => f.code === 'INVOICE_TAX_SUM').map(f => <p key={f.code} className="ds-tone-warning">{findingLabel(f, zh)}</p>)}
    </Disclosure>
  </div>;
}

export function AmountReview({ totals, currency, label }: { totals: TotalsCheck; currency?: Value; label: (key: string) => string }) {
  const { t } = useLocale();
  const calc = totalsLedger(totals);
  const code = typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) ? ' · ' + currency : '';
  const amount = (name: string, value: string, kind = '') =>
    <div key={name} data-kind={kind}><dt>{name} </dt><dd>{padDecimals(value)}</dd></div>;
  return <div className="invoice-ledger" role="group" aria-label="Totals check">
    <div className="ds-row ds-row-between">
      <strong>{t('Amount check','金额核对')}{code}</strong>
      <Badge tone={totals.ok ? 'success' : 'danger'} icon={totals.ok ? 'check' : 'alert'}>{totals.ok ? t('Matches', '一致') : t('Does not match', '不一致')}</Badge>
    </div>
    <dl>
      {calc.taxIncluded && amount(t('Rows including tax','明细含税合计'), totals.net, 'reference')}
      {amount(calc.taxIncluded ? t('Before tax','明细未税合计') : t('Rows add up to','明细合计'), calc.beforeTax)}
      {calc.subtotalGap && calc.subtotal && amount(t('Printed subtotal','票面小计'), calc.subtotal, 'reference')}
      {calc.subtotalGap && amount(t('Subtotal difference','小计差额'), calc.subtotalGap, 'gap')}
      {totals.tax !== null && amount(calc.applyTax ? t('tax','税额') : t('Tax · already included','税额 · 已包含'), totals.tax, calc.applyTax ? '' : 'reference')}
      {totals.lines.map(line => amount(label(line.key).toLowerCase() + (calc.applyLines ? '' : t(' · shown only',' · 仅列示')), line.amount, calc.applyLines ? '' : 'reference'))}
      {amount(t('Calculated total','按明细计算'), calc.adjusted, 'calculated')}
      {amount(t('Printed grand total','票面总额'), totals.total, 'printed')}
      {amount(t('Difference','总额差额'), calc.gap, totals.ok ? 'balanced' : 'gap')}
    </dl>
  </div>;
}
