import { useState } from 'react';
import { Badge, Button, Card, Icon, PageHeader, Field, Notice, Segmented, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { benchmarkSuiteHref, benchmarkSuites } from '../../lib/benchmarkSuites';
import liveBenchmark from '../../lib/liveBenchmark.json';
import stress from '../../lib/stressBenchmark.json';
import benchmark from '../../lib/complexBenchmark.json';
import lunaRun from '../../../docs/qa/2026-12-17/benchmark-concurrency-rounds/pwa-live-measurements.json';
import haikuRun from '../../../docs/qa/2026-12-17/benchmark-concurrency-rounds/pwa-haiku-live-measurements.json';
import { historyEntries, modelMetrics, type HistoryEntry } from '../../lib/playgroundReports';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';

const publishedSuites = benchmarkSuites.filter(([, suite]) => !('source' in suite));
const files = publishedSuites.reduce((count, [, suite]) => count + suite.files, 0);
const panelRuns = [
  {name: 'GPT-6 Luna', run: lunaRun},
  {name: 'Claude Haiku 5.5', run: haikuRun},
];

function PanelComparison() {
  const { t } = useLocale();
  return <section className="pg-stack" aria-labelledby="panel-comparison">
    <h2 id="panel-comparison">{t('24-document PWA comparison', '24 份单据 PWA 对比')}</h2>
    <small>{t('One run per model on the same synthetic documents · Peak of 6 concurrent requests', '使用同一组合成单据，每个模型跑一轮 · 峰值 6 个并发请求')}</small>
    <div className="pg-metrics">
      {panelRuns.map(({name, run}) => {
        const metrics = [
          [t('Reference checks', '参考答案核对'), `${run.correct}/${run.total}`],
          [t('Exact page groups', '分页完全正确'), `${run.exactSplits}/${run.splitFiles}`],
          [t('Failed files', '失败文件'), String(run.failed)],
          [t('Batch time', '整批耗时'), `${(run.wallMs/1000).toFixed(2)} s`],
          [t('File p95', '单份 p95'), `${(run.p95Ms/1000).toFixed(2)} s`],
          [t('Estimated total (USD)', '总费用估算（美元）'), run.usd == null ? '—' : `$${run.usd.toFixed(6)}`],
        ];
        return <Card key={name} className="pg-stack pg-panel-comparison">
          <h3>{name}</h3>
          <dl className="pg-data">
            {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </Card>;
      })}
    </div>
  </section>;
}

export function BenchmarkLink() {
  const { t } = useLocale();
  return <a className="benchmark-link" href="#/benchmarks">
    <Icon name="ledger" />
    <span><strong>{t('Benchmarks','基准测试')}</strong>
      <small>{t(`${benchmarkSuites.length} suites · ${files} sample files`,`${benchmarkSuites.length} 组测试集 · ${files} 份示例单据`)}</small>
    </span>
    <Icon name="chevron-right" />
  </a>;
}

export function Benchmarks() {
  const { t } = useLocale();
  const [entries] = useState(historyEntries);
  return <section className="studio-page ds-sheet pg">
    <PageHeader title={t('Benchmarks','基准测试')}
      description={t('Choose a test suite with reference answers. Preview its files before running your model.', '选择带标准答案的测试集，预览文件后再运行模型。')}
      actions={<a href="#/batch-tests">{t('Open batch tests','打开批量测试')}</a>} />
    <PanelComparison />
    <section className="pg-stack" aria-labelledby="benchmark-suites">
      <div className="ds-row ds-row-between">
        <h2 id="benchmark-suites">{t('Test suites','测试集')}</h2>
        <small>{t('Synthetic files · Ready to load','合成单据 · 可直接载入')}</small>
      </div>
      <div className="pg-suite-grid">
        {benchmarkSuites.map(([id, details]) => <Card key={id} className="pg-stack pg-suite">
          <div className="ds-row ds-row-between">
            <h3>{t(details.title[0], details.title[1])}</h3>
            <Badge>{t(`${details.files} files`, `${details.files} 份文件`)}</Badge>
          </div>
          <p>{t(details.description[0], details.description[1])}</p>
          <a className="studio-upload-link" href={benchmarkSuiteHref(id)}>
            {id === 'stress' ? t('Try these 100 documents','试跑这 100 份单据') : t(details.load[0], details.load[1])}
            <Icon name="chevron-right" size="sm" />
          </a>
        </Card>)}
      </div>
    </section>
    <section className="pg-stack" aria-labelledby="benchmark-results">
      <h2 id="benchmark-results">{t('Recorded results','历史实测结果')}</h2>
      <ModelDashboard entries={entries} initialSource="latest" />
    </section>
  </section>;
}

export function ModelDashboard({entries,initialSource}:{entries:HistoryEntry[];initialSource?:string}){
  const {t}=useLocale();
  const [source,choose]=useState(initialSource??(entries.length?'history':'sample'));
  const [filter,setFilter]=useState('all');
  const sample = source !== 'history';
  const latest = source === 'latest';
  const local = entries.filter(entry => filter === 'all' || entry.kind === filter);
  const [suite, setSuite] = useState('all');
  const [form,setForm] = useState('');
  const newRows = latest ? liveBenchmark.rows.filter(row => suite === 'all' || row.suite === suite) : [];
  const data = latest ? newRows.map(row => ({
    name: row.name, model: row.model, provider: row.provider,
    summary: {
      files: 1, failed: Number(row.failed), requests: row.calls, ms: row.ms,
      correct: row.correct, total: row.total, scored: Number(row.total > 0),
      countMismatch: Number(row.transactions !== row.expected),
      usd: row.unmeteredCalls ? null : row.usd, knownUsd: row.usd ?? 0,
    },
  })) : source === 'stress' ? stress : benchmark;
  const forms = [...new Set(data.map(row => row.name))].sort();
  const groups = modelMetrics(sample ? data.filter(row => !form || row.name === form) : local);
  const maxTime=Math.max(...groups.map(g=>g.secondsPerFile??0),0)||1;
  const maxPrice=Math.max(...groups.map(g=>g.usdPerFile??0),0)||1;
  const pct=(ratio:number|null)=>ratio==null?'—':(ratio*100).toFixed(1)+'%';
  const price=(n:number|null)=>n==null?'—':'$'+n.toFixed(6);
  return <div className="pg-stack pg-dashboard">
    <Card className="pg-stack">
      <div className="ds-row ds-row-between">
        <h2>{t('Model performance','模型表现')}</h2>
        <Button disabled={!groups.length} onClick={()=>downloadJSON('model-metrics.json',serializeJSON({
          source:latest?'live-'+liveBenchmark.date:source==='stress'?'stress-2026-12-16':sample?'complex-2026-12-16':'browser',
          suite:latest?suite:undefined,filter:sample?'all':filter,form:sample&&form||undefined,groups,
        }))}>{t('Download metrics','下载指标')}</Button>
      </div>
      <div className="ds-row ds-row-between">
        <Segmented label={t('Dashboard source','仪表盘来源')} value={source} onChange={value=>{choose(value);setForm('');}} options={[
          {value:'latest',label:t('Latest live run','最新真实模型实测')},
          {value:'history',label:t('My history','我的历史')},{value:'sample',label:t('Sample benchmark','示例实测')},{value:'stress',label:t('Earlier 100-file run','此前实测 100 份')}]}/>
        {latest && <Field label={t('Benchmark suite','实测测试集')}><Select value={suite} onChange={e => { setSuite(e.target.value); setForm(''); }}>
          <option value="all">{t('All seven suites','全部 7 组')}</option>
          {publishedSuites.map(([id, details]) => <option key={id} value={id}>{t(details.title[0], details.title[1])}</option>)}
        </Select></Field>}
        {sample && <Field label={t('Test document','测试单据')}><Select value={form} onChange={e=>setForm(e.target.value)}>
          <option value="">{t('All documents','全部单据')} ({forms.length})</option>
          {forms.map(name=><option key={name}>{name}</option>)}
        </Select></Field>}
        {!sample && <Field label={t('Test type','测试类型')}><Select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="all">{t('All tests','全部测试')}</option>
          <option value="single">{t('Single file','单文件')}</option>
          <option value="batch">{t('Batch tests','批量测试')}</option>
          <option value="compare">{t('Compare','对比')}</option>
        </Select></Field>}
      </div>
      <small>{latest ? t(`${liveBenchmark.date} · One Auto run per file and model. Only synthetic fixtures were sent.`, `${liveBenchmark.date} · 每个模型以自动模式测试每份合成单据一次。`) : source==='stress'?t('16 Dec 2026 · 96 PrintForm PDFs and four ImageGen photos per model. Scores cover reference fields only.','2026 年 12 月 16 日 · 每个模型实测 96 份 PrintForm PDF 和 4 张 ImageGen 图片。分数只覆盖预设字段。'):sample?t('16 Dec 2026 · Three synthetic forms per model, one run each. This snapshot is separate from your history.','2026 年 12 月 16 日 · 每个模型实测三份合成单据，每份一次。示例与个人记录分开统计。'):
        t('Last 30 local model summaries. Compare models on the same inputs for meaningful results.','本机最近 30 条模型摘要。建议使用相同单据对比不同模型。')}</small>
    </Card>
    {!groups.length && <Notice>{t('No matching runs. Run tests with reference answers or view the sample benchmark.','暂无匹配记录。可运行带答案的测试或查看示例实测。')}</Notice>}
    <div className="pg-metrics">
      {groups.map(g=>{
        const annotated = latest ? newRows.filter(row => row.provider + '/' + row.model === g.model && (!form || row.name === form) && 'pageGroupsExact' in row) : [];
        return <Card key={g.model} className="pg-stack">
        <strong>{g.model}</strong>
        {sample && groups.length>1 && <div className="ds-row">
          {groups.every(row=>row.accuracy===g.accuracy) && g.accuracy!=null && <small>{t('Tied on accuracy','命中率相同')}</small>}
          {g.secondsPerFile!=null && groups.every(row=>row===g||row.secondsPerFile!=null&&row.secondsPerFile>g.secondsPerFile!) && <b>{t('Fastest','速度最快')}</b>}
          {g.usdPerFile!=null && groups.every(row=>!row.unknown&&(row===g||row.usdPerFile!=null&&row.usdPerFile>g.usdPerFile!)) && <b>{t('Lowest estimated cost','预估费用最低')}</b>}
        </div>}
        <small>{g.files} {t('files','份文件')} · {g.calls} {t('calls','次调用')} · {g.scored} {t('scored files','份已评分')}</small>
        <div className="ds-row ds-row-between"><span>{t('Reference accuracy','参考答案命中率')}</span><strong>{pct(g.accuracy)}</strong></div>
        {g.accuracy!=null && <progress aria-label={t('Reference accuracy','参考答案命中率')} max={1} value={g.accuracy}/>}
        <small>{g.correct}/{g.total} {t('checks','项核对')} · {t('Failed','失败')} {g.failed} · {t('Count mismatches','笔数不符')} {g.mismatches}</small>
        {annotated.length > 0 && <small>{t('Exact page groups','分页完全正确')} {annotated.filter(row => row.pageGroupsExact).length}/{annotated.length}</small>}
        <div className="ds-row ds-row-between"><span>{t('Mean time per file','平均每份耗时')}</span><strong>{g.secondsPerFile==null?'—':g.secondsPerFile.toFixed(2)+' s'}</strong></div>
        {g.secondsPerFile!=null && <progress aria-label={t('Time','耗时')} value={g.secondsPerFile} max={maxTime}/>}
        <div className="ds-row ds-row-between"><span>{t('Est. USD per priced file','每份预估费用（美元）')}</span><strong>{price(g.usdPerFile)}</strong></div>
        {g.usdPerFile!=null && <progress aria-label={t('Estimated cost','预估费用')} value={g.usdPerFile} max={maxPrice}/>}
        <small>{t('Known total','已知费用合计')} {price(g.unknown===g.files?null:g.usd)} · {t('Unpriced files','未计价文件')} {g.unknown}</small>
      </Card>})}
    </div>
    <small>{t('Accuracy counts matching checks across scored files. Time includes failed attempts. Cost excludes unpriced files. Time and cost bars are relative to the largest displayed value.','命中率按已评分文件中的核对项加权。耗时包含失败尝试，费用排除未计价文件。耗时和费用条以当前显示的最大值为基准。')}</small>
  </div>;
}
