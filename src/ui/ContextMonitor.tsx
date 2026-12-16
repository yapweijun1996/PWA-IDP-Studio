import { Card } from '../ds';
import { useLocale } from '../ds/locale';
import type { ContextStats } from '../lib/extractionMonitor';
export type { ContextStats };

export function ContextMonitor({ stats }: { stats: ContextStats }) {
  const { t } = useLocale();
  const { first, last, pages, phase, budget, outputLimit, measured, calls, peak, input, output } = stats;
  const range = first === last ? first : first + '–' + last;
  const label = t('Peak tokens per call','单次调用峰值');
  return <Card className="pg-stack">
    <div className="ds-row ds-row-between">
      <strong>{t('Context & paging','上下文与分页')}</strong>
      <span>{phase === 'segmenting' ? t('Grouping','分组') : t('Extraction','提取')} · {t(`Pages ${range} of ${pages}`,`第 ${range} 页，共 ${pages} 页`)}</span>
    </div>
    <div className="ds-row ds-row-between">
      <span>{label} · {measured ? peak.toLocaleString() : '—'} / {budget.toLocaleString()}</span>
      <span>{t('Output limit','输出上限')} · {outputLimit.toLocaleString()}</span>
    </div>
    {!!measured && <progress aria-label={label} max={budget} value={Math.min(peak,budget)} />}
    <small>{t(`Usage reported for ${measured}/${calls} calls`,`已返回用量的调用 ${measured}/${calls}`)}
      {!!measured && ' · ' + t(`Total input ${input.toLocaleString()} · Output ${output.toLocaleString()}`,`累计输入 ${input.toLocaleString()} · 输出 ${output.toLocaleString()}`)}</small>
  </Card>;
}
