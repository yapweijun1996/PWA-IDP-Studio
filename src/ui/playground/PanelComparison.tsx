import { useState } from 'react';
import { Card, Checkbox, Disclosure, Field, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import study from '../../../docs/qa/2026-12-17/benchmark-concurrency-rounds/pwa-alternating-measurements.json';

const models = [
  {id: 'openai', name: 'GPT-6 Luna', runs: study.runs.filter(run => run.provider === 'openai')},
  {id: 'anthropic', name: 'Claude Haiku 5.5', runs: study.runs.filter(run => run.provider === 'anthropic')},
];
const files = study.runs[0].results.map(file => file.name);
const filesWithDifferences = new Set(study.runs.flatMap(run => run.results
  .filter(file => file.correct !== file.total || !file.exactPageGroups || file.failed || file.transactions !== 1)
  .map(file => file.name)));
const latencyByModel = Object.fromEntries(models.map(({id, runs}) => [id,
  Object.fromEntries(files.map((name, index) => [name, median(runs.map(run => run.results[index].ms))])),
]));

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
function medianCost(values: (number | null)[]) {
  const priced = values.filter((value): value is number => value !== null);
  return priced.length === values.length ? `$${median(priced).toFixed(6)}` : '—';
}

function Metrics({ rows }: { rows: [string, string][] }) {
  return <dl className="pg-data">
    {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function PanelComparison() {
  const { t } = useLocale();
  const [selected, select] = useState(files[0]);
  const [differencesOnly, filter] = useState(false);
  const [sortOrder, sort] = useState('panel');
  const visibleFiles = files.filter(name => !differencesOnly || filesWithDifferences.has(name));
  const latency = latencyByModel[sortOrder];
  if (latency) visibleFiles.sort((a,b) => latency[b] - latency[a] || a.localeCompare(b));
  const shown = visibleFiles.includes(selected) ? selected : visibleFiles[0];
  const index = files.indexOf(shown);
  const rounds = study.schedule.length;
  const peak = study.runs[0].peak;
  return <section className="pg-stack" aria-labelledby="panel-comparison">
    <h2 id="panel-comparison">{t('24-document PWA comparison', '24 份单据 PWA 对比')}</h2>
    <small>{t(`${rounds} paired rounds on the same synthetic documents · Peak of ${peak} concurrent requests`,
      `同一组合成单据交替测试 ${rounds} 轮 · 峰值 ${peak} 个并发请求`)}</small>
    <div className="pg-metrics">
      {models.map(({name, runs}) => {
        const correct = runs.reduce((total, run) => total + run.correct, 0);
        const total = runs.reduce((count, run) => count + run.total, 0);
        const exact = runs.reduce((count, run) => count + run.exactSplits, 0);
        const scoredGroups = runs.reduce((count, run) => count + run.splitFiles, 0);
        const failed = runs.reduce((count, run) => count + run.failed, 0);
        return <Card key={name} className="pg-stack pg-panel-comparison">
          <h3>{name}</h3>
          <Metrics rows={[
            [t('Reference checks', '参考答案核对'), `${correct}/${total}`],
            [t('Exact page groups', '分页完全正确'), `${exact}/${scoredGroups}`],
            [t('Failed files', '失败文件'), String(failed)],
            [t('Median batch time', '整批耗时中位数'), seconds(median(runs.map(run => run.wallMs)))],
            [t('Median per-run file p95', '单轮文件 p95 中位数'), seconds(median(runs.map(run => run.p95Ms)))],
            [t('Median batch cost (est. USD)', '每轮费用中位数（估算 USD）'), medianCost(runs.map(run => run.usd))],
          ]} />
        </Card>;
      })}
    </div>
    <section className="pg-stack" aria-labelledby="panel-file-comparison">
      <h3 id="panel-file-comparison">{t('Per-file comparison', '逐文件对比')}</h3>
      <Checkbox label={t('Differences only', '只看差异')} checked={differencesOnly} onChange={event => filter(event.target.checked)} />
      <div className="pg-metrics">
        <Field label={t('Sort files', '文件排序')}>
          <Select name="comparison-order" value={sortOrder} onChange={event => sort(event.target.value)}>
            <option value="panel">{t('Panel order', '测试集顺序')}</option>
            {models.map(({id, name}) => <option key={id} value={id}>{t(`${name} · slowest first`, `${name} · 耗时从长到短`)}</option>)}
          </Select>
        </Field>
        <Field label={t('Document to compare', '选择对比单据')}>
          <Select name="comparison-file" value={shown ?? ''} disabled={!shown} onChange={event => select(event.target.value)}>
            {visibleFiles.map(name => <option key={name} value={name}>{name}{filesWithDifferences.has(name) && t(' · differences', ' · 有差异')}</option>)}
          </Select>
        </Field>
      </div>
      {shown ? <div className="pg-metrics pg-file-comparison-grid">
        {models.map(({name, runs}) => {
          const attempts = runs.map(run => ({round: run.round, file: run.results[index]}));
          const correct = attempts.reduce((count, {file}) => count + file.correct, 0);
          const total = attempts.reduce((count, {file}) => count + file.total, 0);
          const exact = attempts.filter(({file}) => file.exactPageGroups).length;
          const failed = attempts.filter(({file}) => file.failed).length;
          return <Card key={name} className="pg-stack pg-panel-comparison">
            <h4>{name}</h4>
            <Metrics rows={[
              [t('Reference checks', '参考答案核对'), `${correct}/${total}`],
              [t('Exact page groups', '分页完全正确'), `${exact}/${attempts.length}`],
              [t('Failed attempts', '失败次数'), String(failed)],
              [t('Median file time', '单份耗时中位数'), seconds(median(attempts.map(({file}) => file.ms)))],
              [t('Median file cost (est. USD)', '单份费用中位数（估算 USD）'), medianCost(attempts.map(({file}) => file.usd))],
            ]} />
            <Disclosure key={shown} label={t('Results by round', '查看各轮结果')}>
              <ul className="pg-panel-rounds">
                {attempts.map(({round, file}) => <li key={round}>
                  <strong>{t(`Round ${round}`, `第 ${round} 轮`)} · {file.correct}/{file.total} · {seconds(file.ms)}</strong>
                  {file.failed && <div>{t('Extraction failed', '提取失败')}</div>}
                  {!file.exactPageGroups && <div>{t('Page grouping differs', '分页有差异')}</div>}
                  {file.transactions !== 1 && <div>{t(`${file.transactions}/1 transactions`, `${file.transactions}/1 笔交易`)}</div>}
                  {!!file.missed.length && <Disclosure label={t(`${file.missed.length} unmatched checks`, `${file.missed.length} 项失配`)}>
                    <small>{file.missed.join(', ')}</small>
                  </Disclosure>}
                </li>)}
              </ul>
            </Disclosure>
          </Card>;
        })}
      </div> : <Notice>{t('No files match this filter.', '没有符合筛选条件的单据。')}</Notice>}
    </section>
  </section>;
}
