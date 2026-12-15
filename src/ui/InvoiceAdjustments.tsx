import { useState } from 'react';
import { normalizeDecimal, padDecimals } from '../contract/decimal';
import { correctField } from '../contract/review';
import type { TotalsCheck } from '../contract/rules';
import type { Batch, Transaction } from '../contract/types';
import { Button, Dialog, Field, Input, Notice } from '../ds';
import { useLocale } from '../ds/locale';
import { accountingValue, adjustmentOf } from '../lib/footerLines';

export function missingAdjustments(tx: Transaction) {
  const keys = Object.keys(tx.data).filter(key => adjustmentOf(key) && String(tx.data[key] ?? '').trim());
  return {
    shipping_fee: !keys.some(key => /(^|_)(shipping|freight)(_|$)/.test(key)),
    discount_amount: !keys.some(key => adjustmentOf(key) === 'subtract'),
  };
}

export function totalsExplanation(totals: TotalsCheck, zh: boolean) {
  const c = totals.calculation;
  if (!c || totals.ok) return '';
  const amount = padDecimals(c.adjusted);
  if (c.subtotalGap && c.subtotal) {
    const delta = padDecimals(c.subtotalGap.replace(/^-/, ''));
    const lower = c.subtotalGap.startsWith('-');
    return zh
      ? `数量 × 单价合计 ${padDecimals(c.beforeTax)}，比票面小计 ${padDecimals(c.subtotal)} ${lower ? '少' : '多'} ${delta}。请核对明细与原件小计。`
      : `Quantities × unit prices total ${padDecimals(c.beforeTax)}, ${delta} ${lower ? 'below' : 'above'} the printed subtotal of ${padDecimals(c.subtotal)}. Check the rows and subtotal.`;
  }
  const difference = padDecimals(c.gap.replace(/^-/, ''));
  const less = c.gap.startsWith('-');
  return zh
    ? `按已识别字段计算为 ${amount}，比票面总额${less ? '少' : '多'} ${difference}。请核对运费和折扣。`
    : `Captured amounts give ${amount}, ${difference} ${less ? 'below' : 'above'} the printed total. Check shipping and discounts.`;
}

export function InvoiceAdjustments({ doc, tx, busy, onClose, onSave }: {
  doc: Batch; tx: Transaction; busy: boolean; onClose: () => void; onSave: (next: Batch) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [values, setValues] = useState({ shipping_fee: '', discount_amount: '' });
  const [failed, setFailed] = useState(false);
  const missing = missingAdjustments(tx);
  const keys = (['shipping_fee', 'discount_amount'] as const).filter(key => missing[key]);
  const entries = keys.filter(key => values[key].trim()).map(key => {
    const text = values[key].trim();
    const amount = normalizeDecimal(accountingValue(key, text));
    return { key, value: amount && key === 'discount_amount' && !amount.startsWith('-') ? '-' + amount : amount };
  });
  const invalid = entries.some(entry => entry.value === null);
  async function submit() {
    if (busy || invalid || !entries.length) return;
    try {
      let next = doc;
      for (const { key, value } of entries) {
        next = correctField(next, tx.transaction_id, '/' + key, value, 'Manually transcribed invoice adjustment · ' + key + ' ' + value);
      }
      if (await onSave(next)) onClose();
      else setFailed(true);
    } catch { setFailed(true); }
  }
  return <Dialog open title={t('Add missing charges','补录运费或折扣')} onClose={() => { if (!busy) onClose(); }}>
    <form className="ds-sheet" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <p>{t('Enter only amounts printed on the original. Leave absent items blank. The printed total stays unchanged.',
        '只填写原件上列出的金额，没有的项目留空。票面总额保持不变。')}</p>
      {keys.map(key => <Field key={key} label={key === 'shipping_fee' ? t('Shipping','运费') : t('Discount','折扣')}
        hint={key === 'discount_amount' ? t('A discount is subtracted once, with or without parentheses.','折扣只扣一次，可输入正数、负数或括号金额。') : undefined}
        error={entries.some(entry => entry.key === key && entry.value === null) ? t('Enter a decimal amount.','请输入有效金额。') : undefined}>
        <Input inputMode="decimal" value={values[key]} onChange={e => setValues({ ...values, [key]: e.target.value })} />
      </Field>)}
      {failed && <Notice tone="error">{t('Could not save these values.','未能保存金额。')}</Notice>}
      <div className="ds-row">
        <Button type="submit" variant="primary" disabled={busy || invalid || !entries.length}>{t('Save and recheck','保存并重新核对')}</Button>
        <Button disabled={busy} onClick={onClose}>{t('Cancel','取消')}</Button>
      </div>
    </form>
  </Dialog>;
}
