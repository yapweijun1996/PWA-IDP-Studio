import { BatchSplitter, batchBoundaries } from './BatchSplitter';
import type { Batch } from '../../contract/types';
import { displayName } from '../labels';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, Disclosure, Field, Input, Notice, Select, Spinner } from '../../ds';
import { useLocale } from '../../ds/locale';
import { DEFAULT_BATCH_CONCURRENCY, prepareBatch, sampleSuite, type TestInput } from '../../lib/playgroundBatch';
import { batchRemaining, costBreakdown, summarize, type HistoryEntry, type TestResult } from '../../lib/playgroundReports';
import { benchmarkSuites, type BenchmarkSuiteId } from '../../lib/benchmarkSuites';
import catalog from '../../lib/benchmarkSuites.json';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';
import type { ExtractionProfile } from '../../lib/agent/contract';

function Summary({stats:s}:{stats:ReturnType<typeof summarize>}) {
  const {t}=useLocale();
  return <div className="pg-stack">
    <strong>{s.total ? s.correct+'/'+s.total+' · '+(100*s.correct/s.total).toFixed(1)+'%' : t('Unscored','未评分')}</strong>
    {!!s.splitFiles && <strong>{t('Exact page groups','分页完全正确')} {s.exactSplits}/{s.splitFiles} · {t('Page transitions','相邻页判断')} {s.splitCorrect}/{s.splitTotal}</strong>}
    <span>{t('Files scored','已评分文件')} {s.scored}/{s.files} · {t('Failed','失败')} {s.failed} · {t('Transactions','交易')} {s.transactions} · {t('Count mismatches','笔数不符')} {s.countMismatch}</span>
    <small>{(s.ms/1000).toFixed(2)} s {t('combined file time','文件累计耗时')} · {s.requests} {t('calls','次调用')} · {s.retries??0} {t('retries','次重试')} · {s.input} / {s.output} Tokens · {t('Est. USD','预估美元')} {s.usd==null?'—':s.usd.toFixed(6)}</small>
  </div>;
}

export function History({entries,forget,profiles}:{entries:HistoryEntry[];forget:(id:string)=>void;profiles:ExtractionProfile[]}) {
  const {t,zh}=useLocale();
  const groups=costBreakdown(entries);
  const total=groups.reduce((sum,g)=>sum+g.usd,0);
  const unknown=groups.reduce((sum,g)=>sum+g.unknown,0);
  return <Card className="pg-stack">
    <strong>{t('Cost overview','费用概览')} · {t('Known estimates','已知预估费用')} ${total.toFixed(6)}</strong>
    <small>{t('Extraction tests in this history only. Standalone OCR and other jobs are excluded.','仅统计本机历史中的提取测试，单独 OCR 和其他后台任务不计入。')}</small>
    {groups.map(g=><div key={g.model} className="pg-cost">
      <strong>{g.model}</strong>
      <span>{g.files} {t('files','份文件')} · {g.calls} {t('calls','次调用')} · {g.unknown===g.files?'—':'$'+g.usd.toFixed(6)}</span>
      <progress aria-label={g.model} value={g.usd} max={total || 1}/>
    </div>)}
    {unknown>0 && <Notice tone="warning">{t('Files without complete pricing or usage excluded','用量或价格不完整，未计入的文件数')} · {unknown}</Notice>}
    <strong>{t('Test history','测试历史')}</strong>
    <small>{t('Last 30 model summaries on this browser. Files, filenames, answers and extracted values are excluded.','当前浏览器保留最近 30 条模型摘要，不保存文件、文件名、标准答案或提取值。')}</small>
    {!entries.length && <Notice>{t('Run an extraction or a batch to see results here.','提取单据或运行批量测试后，摘要会显示在这里。')}</Notice>}
    {entries.map(entry=>{
      const {id,kind,model,at,summary,version,profileId,partial}=entry;
      const profile=profiles.find(p=>p.id===profileId);
      return <div key={id} className="pg-example pg-stack">
        <strong>{new Date(at).toLocaleString()} · {entry.provider} · {model}</strong>
        <small>{({single:t('Single','单文件'),batch:t('Batch','批量'),compare:t('Compare','对比')})[kind]}
          {' · '}{profileId ? profile?.name??t('Custom template','自定义模板') : t('Auto','自动')}
          {version && ' · v'+version}{partial && t(' · Interrupted',' · 已中断')}</small>
        <Summary stats={summary}/>
        {entry.batchLimit!=null && <small>{t('Batch limit','批次上限')} ${entry.batchLimit}</small>}
        {Array.isArray(entry.scores) && entry.scores.map(score=><small key={score.type}>{displayName(score.type,zh)} · {score.files} {t('scored files','份已评分文件')} · {score.correct}/{score.total}</small>)}
        <div className="ds-row">
          <Button size="sm" onClick={()=>downloadJSON('summary.json',serializeJSON(entry))}>{t('Download summary','下载摘要')}</Button>
          <Button size="sm" variant="ghost" onClick={()=>forget(id)}>{t('Remove from history','移除记录')}</Button>
        </div>
      </div>;
    })}
  </Card>;
}

export function BatchTests({visible,ready,busy,template,run,modelForItem,initialSuite,prerequisite}:{
  initialSuite?: BenchmarkSuiteId; prerequisite?: ReactNode;
  modelForItem:(item:TestInput)=>string|undefined;
  visible:boolean;ready:boolean;busy:boolean;template:string;run:(items:TestInput[],update:(results:TestResult[],name:string,batch?:Batch)=>void,limit?:number)=>Promise<void>;
}) {
  const {t}=useLocale();
  const [files,setFiles]=useState<TestInput[]>([]);
  const [results,setResults]=useState<TestResult[]>([]);
  const [active,select]=useState(0);
  const [batches,remember]=useState<Map<string,ReturnType<typeof batchBoundaries>>>(new Map());
  function clearResults(){setResults([]);remember(new Map());}
  const item=files[active];
  const [error,fail]=useState(false);
  const [loading,load]=useState(!!initialSuite);
  const [suite, setSuite] = useState(initialSuite);
  const selectedSuite = suite && catalog[suite];
  useEffect(() => {
    if (!initialSuite) return;
    const controller = new AbortController();
    sampleSuite(initialSuite, controller.signal)
      .then(items => { if (!controller.signal.aborted) setFiles(items); })
      .catch(() => { if (!controller.signal.aborted) fail(true); })
      .finally(() => { if (!controller.signal.aborted) load(false); });
    return () => controller.abort();
  }, [initialSuite]);
  const [label,setLabel]=useState('');
  const [budget,setBudget]=useState('');
  const [limit,setLimit]=useState<number>();
  const invalid=!!budget && (!/^\d+(\.\d{1,10})?$/.test(budget) || !(Number(budget)>0) || !Number.isFinite(Number(budget)));
  const remaining=limit==null ? null : batchRemaining(limit,results);
  const [running,setRunning]=useState(false);
  async function prepare(source:()=>Promise<TestInput[]>, nextSuite?: BenchmarkSuiteId) {
    setSuite(nextSuite); load(true); fail(false); setFiles([]); select(0); clearResults();
    try { setFiles(await source()); } catch { fail(true); } finally { load(false); }
  }
  const report={template:label,suite,limit,remaining,model:[...new Set(results.map(r=>r.model))].join(' · '),partial:results.length!==files.length,summary:summarize(results),results};
  return <div className="pg-grid">
    <Card className="pg-stack">
      <strong>{selectedSuite ? t(selectedSuite.title[0], selectedSuite.title[1]) : t('Batch tests','批量测试')}</strong>
      {selectedSuite && <small>{t(selectedSuite.description[0], selectedSuite.description[1])}</small>}
      <small>{t('Set page groups per file. All files use the template from Single file.','可分别设置每份文件的拆单方式。所有文件使用“单文件”中选择的模板。')} · {template}</small>
      {loading && <Spinner label={selectedSuite ? t(`Loading ${selectedSuite.files} documents…`, `正在加载 ${selectedSuite.files} 份单据…`) : t('Preparing files…','正在准备文件…')} />}
      {error && <Notice tone="error">{t('Check file types, unique names and matching JSON under 1 MB. For samples, check the local server.','请检查文件格式、重名及同名 JSON（不超过 1 MB）。示例加载失败时请检查本地服务器。')}</Notice>}
      {error && suite && <Button disabled={loading || busy} onClick={() => void prepare(() => sampleSuite(suite), suite)}>{t('Retry loading suite','重试加载测试集')}</Button>}
      {!!files.length && <>
        <strong>{t(`${files.length} documents selected`, `已选 ${files.length} 份单据`)}</strong>
        <small>{budget ? t('Files run one at a time under a batch budget.', '设置批次总预算后，文件会逐份处理。') :
          t(`Up to ${DEFAULT_BATCH_CONCURRENCY} files run at a time.`, `最多同时处理 ${DEFAULT_BATCH_CONCURRENCY} 份文件。`)}</small>
        <small>{t('Check each recipient before running. Only documents are sent. Charges may apply per file.','请核对每份文件的接收服务，可能按文件产生费用。标准答案仅在本地使用。')}</small>
        <Field label={t('Batch budget (USD)','批次总预算（美元）')} hint={t('Optional. Each call must fit the remaining reserve. Missing usage keeps the reserve.','可选。每次调用须有足够余额预留，未返回用量时保留预留额。')}>
          <Input disabled={busy} inputMode="decimal" value={budget} placeholder={t('No batch cap','不限制批次金额')} onChange={e=>setBudget(e.target.value)}/>
        </Field>
        {invalid && <Notice tone="warning">{t('Enter a positive USD amount.','请输入大于零的美元金额。')}</Notice>}
        {prerequisite}
        <Button variant="primary" disabled={!ready || busy || loading || running || invalid} onClick={async()=>{
          setRunning(true);setLabel(template);clearResults();
          const amount=budget?Number(budget):undefined;
          setLimit(amount);
          try { await run(files,(rows,name,batch)=>{
            setResults(rows);
            if(batch) remember(prev=>new Map(prev).set(name,batchBoundaries(batch)));
          },amount); } finally { setRunning(false); }
        }}>{t('Run batch','运行批量测试')} · {files.length}</Button>
        <Button disabled={busy} onClick={()=>{setSuite(undefined);setFiles([]);select(0);clearResults();}}>{t('Clear batch','清空本批')}</Button>
        <Disclosure label={t('Selected files','已选文件')}>
        <div className="pg-list">{files.map((item,index)=><div className="pg-diff" key={item.file.name}>
          <div className="ds-row">
            <Button size="sm" variant={active===index?'primary':'secondary'} aria-pressed={active===index} disabled={busy}
              onClick={()=>select(index)}>{item.file.name}</Button>
            <small>{item.layouts?t('Manual','手动'):t('Auto','自动')} · {modelForItem(item)}</small>
          </div><small>{item.reference ? Object.keys(item.reference).length+' '+t('checks','项核对') : t('No reference','无标准答案')}</small>
        </div>)}</div>
</Disclosure>
      </>}
      <Disclosure label={t('Choose files or another suite','选择文件或其他测试集')} initialOpen={!initialSuite}>
      <Field label={t('Select documents and optional answers','选择单据与可选标准答案')}
        hint={t('Select files together. Pair order.pdf with order.json. Use an ordered JSON array for several transactions.','一次选择多份文件。用 order.json 配对 order.pdf，多笔交易请按顺序提供 JSON 数组。')}>
        <Input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.json" disabled={loading || busy} onChange={e=>{
          const picked=Array.from(e.target.files??[]); e.target.value='';
          if (picked.length) void prepare(()=>prepareBatch(picked));
        }}/>
      </Field>
      {benchmarkSuites.map(([id, details]) => <div className="pg-stack" key={id}>
        <Button disabled={loading || busy} onClick={() => void prepare(() => sampleSuite(id), id)}>{t(details.load[0], details.load[1])}</Button>
        <small>{t(details.description[0], details.description[1])}</small>
      </div>)}
      </Disclosure>
    </Card>
    <Card className="pg-stack">
      {visible && item && !running && <fieldset className="pg-split pg-stack" disabled={busy}>
        <legend>{t('Split documents','拆分单据')}</legend>
        <Field label={t('Preview file','预览文件')}><Select value={active} onChange={e=>select(Number(e.target.value))}>
          {files.map(({file},i)=><option key={file.name} value={i}>{file.name}</option>)}
        </Select></Field>
        <BatchSplitter key={item.file.name} item={item} batch={batches.get(item.file.name)} update={layouts=>{
          clearResults(); setFiles(files.map((f,i)=>i===active?{...f,layouts}:f));
        }}/>
      </fieldset>}
      <strong>{t('Accuracy report','准确率报告')} {files.length>0 && results.length+'/'+files.length}</strong>
      <small>{t('Only supplied values and row counts contribute to accuracy. Transaction counts are checked separately.','只按已提供的值和明细行数计分，交易笔数单独检查。')}</small>
      {!!results.length && <>
        <strong>{label} · {report.model}</strong>
        <Summary stats={report.summary}/>
        {limit!=null && <div className="pg-cost">
          <strong>{t('Batch budget','批次总预算')} ${limit}</strong>
          <span>{t('Remaining after reserves','扣除预留后可用')} {remaining==null?'—':'$'+remaining.toFixed(6)}</span>
          {remaining!=null && <progress aria-label={t('Budget used','已用预算')} value={Math.max(0,limit-remaining)} max={limit}/>}
        </div>}
        <Button onClick={()=>downloadJSON('batch-report.json',serializeJSON(report))}>{t('Download report','下载报告')} · JSON</Button>
        {results.map(r=><div className="pg-diff" key={r.name}>
          <strong>{r.name} · {r.model} · {r.total ? r.correct+'/'+r.total : t('Unscored','未评分')}</strong>
          <span>{t('Transactions','交易')} {r.transactions}{r.expectedCount!=null && '/'+r.expectedCount} · {t('Issues','问题')} {r.issues} · {(r.ms/1000).toFixed(2)} s</span>
          {r.failed && <Notice tone="error">{r.error==='budget'?t('Job budget reached','任务预算不足'):r.error==='pages'?t('Check page limit','检查页数限制'):r.error==='region'?t('Check field locations','检查字段框位置'):r.error==='missing-lines'?t('Invoice lines are still missing. Check the original and retry.','发票明细仍有缺行。请检查原件后重试。'):t('Extraction incomplete','提取未完成')}</Notice>}
          {r.boundaries && <Notice tone={r.boundaries.exact?'info':'warning'}>
            {t('Expected pages','预期分页')} {r.boundaries.expected.map(g=>g.join(', ')).join(' | ')} · {t('Actual','实际')} {r.boundaries.actual.map(g=>g.join(', ')).join(' | ')||'—'}
            {!r.boundaries.exact && <div>{r.boundaries.complete?t('Check before page ','请检查这些页之前的分隔 ')+r.boundaries.missed.join(', '):t('Incomplete page coverage','页面覆盖不完整')}</div>}
          </Notice>}
          {r.countMismatch && <Notice tone="warning">{t('Transaction count differs','交易笔数不符')}</Notice>}
          {!!r.missed.length && <small>{t('Check','需核对')} {r.missed.join(' · ')}</small>}
        </div>)}
      </>}
    </Card>
  </div>;
}
