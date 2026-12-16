import { ModelDashboard } from '../playground/ModelDashboard';
import { WorkflowBuilder } from '../playground/WorkflowBuilder';
import { SampleInvoice } from '../playground/SampleInvoice';
import { Accuracy } from '../playground/Accuracy';
import { Sandbox } from '../playground/Sandbox';
import { callBudget } from '../../lib/callBudget';
import { chooseModel, referenceType, textType, typeScores } from '../../lib/playgroundRouting';
import type { DocumentType } from '../../lib/types';
import { LocalLogin, ServerControls } from '../playground/LocalConnection';
import { localPayload, localRequest, localTrial, type Capabilities, type Connection, type LocalOptions } from '../../lib/localApi';
import { useEffect, useRef, useState } from 'react';
import { fieldLocations } from '../../lib/fieldRegion';
import type { Endpoint } from '../../lib/requestLibrary';
import { Integration } from '../playground/Integration';
import { Compare } from '../playground/Compare';
import type { ProviderId } from '../../lib/types';
import { invoiceAnswers, sampleInvoice, type Trial, type Answers } from '../../lib/playgroundCompare';
import { DEFAULT_BATCH_CONCURRENCY, extractTrial, type TestInput } from '../../lib/playgroundBatch';
import { historyEntries, writeHistory, batchRemaining, summarize, testResult, type HistoryEntry, type TestResult } from '../../lib/playgroundReports';
import type { BenchmarkSuiteId } from '../../lib/benchmarkSuites';
import { BatchTests, History } from '../playground/BatchTests';
import sample from '../demo/INV-1048.pdf?raw';
import {importDesign,invoiceProfile as example} from '../../lib/schemaDesign';
import type { Batch } from '../../contract/types';
import { Button, Card, Disclosure, Dropzone, Field, Icon, Input, Notice, PageHeader, Segmented, Select, Tabs, useOnlineStatus } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { ExtractionProfile } from '../../lib/agent/contract';
import { createPageSource } from '../../lib/agent/pageSource';
import { loadAgentConfig } from '../../lib/agentConfig';
import { pageManifest, SUPPORTED, type RenderedPage } from '../../lib/pdf';
import { inspectStream, transcribe, type Exchange } from '../../lib/playgroundApi';
import { dividePages, groupLabels, type Layout } from '../../lib/playgroundPages';
import { loadProfiles, profileVersions, saveProfiles, uniqueProfileName, validateProfile } from '../../lib/profiles';
import { recipientFor, setupProblem } from '../../lib/providers';
import { modelFor, type Settings } from '../../lib/settings';
import { ContextMonitor, type ContextStats } from '../ContextMonitor';
import { Results } from '../playground/Inspector';
import { SchemaBuilder } from '../playground/SchemaBuilder';
import { Source } from '../playground/Source';
import '../playground/style.css';


type Original = {file:File; pages:Awaited<ReturnType<typeof pageManifest>>};
export function Playground({settings:browser,session,connect,initialMode,initialSuite,onBusy}: {settings:Settings;initialMode:string;initialSuite?:BenchmarkSuiteId;onBusy:(busy:boolean)=>void} & Connection) {
  const [local,setLocal]=useState(!!session);
  const [caps,setCaps]=useState<Capabilities>();
  const [options,setOptions]=useState<LocalOptions>({selection:'auto',retries:1,budget:''});
  const {t} = useLocale();
  const online = useOnlineStatus();
  const [mode, setMode] = useState(initialMode);
  const [entries,setEntries]=useState(historyEntries);
  const [storageError,warn]=useState(false);
  const recent=useRef(entries);
  const [profiles, list] = useState(loadProfiles);
  const [profile, setProfile] = useState<ExtractionProfile>();
  const saved=profiles.find(p=>p.id===profile?.id && !p.builtin);
  const versions=saved ? profileVersions(saved.id) : [];
  const version=versions.find(v=>JSON.stringify(v.profile)===JSON.stringify(profile))?.number;
  const [file, setFile] = useState<Original>();
  const [page, go] = useState(1);
  const [manual, toggle] = useState(false);
  const [layouts, setLayouts] = useState<Record<number,Layout>>({});
  const [loaded, setPreview] = useState<{image:RenderedPage;text:string}>();
  const preview = loaded?.image.page === page ? loaded : undefined;
  const [ocr, setOcr] = useState<Record<number,string>>({});
  const [codeEndpoint,setCodeEndpoint]=useState<Endpoint>('extract');
  function generate(endpoint:Endpoint){setCodeEndpoint(endpoint);show('code');}
  const [tab, show] = useState('schema');
  const initial=!file && !profile && tab==='schema';
  const [calls, log] = useState<Exchange[]>([]);
  const [batch, result] = useState<Batch>();
  const [trials, setTrials] = useState<Trial[]>([]);
  const [reference, setReference] = useState<Answers>();
  const [hint,setHint]=useState<DocumentType>();
  const automatic=local && options.selection==='auto';
  const docType=referenceType(reference)??(automatic?hint:undefined)??profile?.match?.documentType??(file?.pages.length===1 ? textType(preview?.text??'') : undefined);
  const route=chooseModel(caps?.models??[],entries,docType);
  const selected=automatic ? route.choice : caps?.models.find(m=>m.provider===options.selection);
  const settings:Settings=local && selected && caps ? {provider:selected.provider,models:Object.fromEntries(caps.models.map(m=>[m.provider,m.model])),keys:{},maxPages:caps.maxPages} : browser;
  const policy=automatic && selected ? {...options,selection:selected.provider} : options;
  function batchRoute(item:TestInput) {
    const type=referenceType(item.reference)??item.documentType??(automatic?hint:undefined)??profile?.match?.documentType??item.detected;
    const choice=automatic ? chooseModel(caps?.models??[],entries,type).choice : selected;
    return {type,choice};
  }
  const [other, otherProvider] = useState<ProviderId>(settings.provider==='openai' ? 'anthropic' : 'openai');
  const second = {...settings,provider:other===settings.provider ? (settings.provider==='openai'?'anthropic':'openai') as ProviderId : other};
  const [error, fail] = useState('');
  const [context,setContext]=useState<ContextStats>();
  const [status, report] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const {parts, groups, manifest} = dividePages(file?.pages ?? [], manual ? layouts : {});
  const errors = profile ? validateProfile(profile) : [];
  const located = profile && fieldLocations(profile,parts);
  const misplaced = file && located?.invalid.length ? located.invalid.join(', ') : '';
  if (misplaced) errors.push(t('Move or clear regions outside a page or across a divider · ','框选区域跨分隔线或超出页码，请重画或清除 · ')+misplaced);
  const cap=options.budget ? Math.min(Number(options.budget),caps?.jobBudget??Infinity) : caps?.jobBudget;
  const budgetError=local && selected && cap!==undefined && (selected.reserve==null || !(cap>=selected.reserve) || (options.budget && !/^\d+(\.\d+)?$/.test(options.budget)));
  const ready = online && (local ? !!session && !!selected && !budgetError : !setupProblem(settings));
  useEffect(()=>{
    setCaps(undefined);
    if (!session || !local) return;
    let live=true;
    void localRequest<Capabilities>(session,'capabilities').then(data=>{if(live) setCaps(data);})
      .catch(()=>{if(live) fail(t('Cannot reach the server. Reconnect.','无法访问后台，请重新连接。'));});
    return ()=>{live=false;};
  },[session,local]);
  const limit = manifest.length > settings.maxPages;
  const canRun = ready && !busy && !!file && !limit;
  useEffect(()=>{onBusy(busy);return ()=>onBusy(false);},[busy,onBusy]);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    setPreview(undefined);
    if (!file) return;
    let live = true;
    void (async()=>{
      const source = await createPageSource(file.file,{maxPages:file.pages.length});
      try {
        const image = await source.render(page,{maxSide:1400});
        const text = (await source.textItems(page)).map(i=>i.text).join('\n');
        if (live) setPreview({image,text});
      } finally { await source.dispose(); }
    })().catch(()=>{if (live) fail(t('Cannot preview this page.','无法预览本页。'));});
    return ()=>{ live=false; };
  },[file,page]);
  function invalidate() {
    setContext(undefined);
    setTrials([]); result(undefined); report(''); fail('');
    if (tab==='result') show('schema');
  }
  function change(p?:ExtractionProfile) { invalidate(); setProfile(p); }
  function reset() {
    invalidate(); setCodeEndpoint('extract'); setReference(undefined); log([]); setOcr({}); setLayouts({}); go(1); toggle(false); setFile(undefined); show('schema');
  }
  async function open(f:File, demo=false) {
    reset(); setBusy(true);
    try {
      if (!SUPPORTED.includes(f.type)) throw new Error();
      const pages = await pageManifest(f);
      if (!pages.length) throw new Error();
      setFile({file:f,pages});
      if (demo) { setReference(invoiceAnswers); setProfile(undefined); show('schema'); }
    } catch { fail(t('Cannot read the file. Try an unlocked PDF or image.','无法读取文件，请选择未加密的 PDF 或图片。')); }
    finally { setBusy(false); }
  }
  function updateHistory(next:HistoryEntry[]) {
    recent.current=next; setEntries(next); warn(!writeHistory(next));
  }
  function record(kind:HistoryEntry['kind'], rows:TestResult[], partial=false, batchLimit?:number) {
    if (!rows.length) return;
    const groups=new Map<string,TestResult[]>();
    for(const row of rows){
      const key=row.provider+'/'+row.model;
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key)!.push(row);
    }
    const items=[...groups.values()].map(group=>{
      const first=group[0];
      return {id:crypto.randomUUID(),at:Date.now(),kind,summary:summarize(group),scores:typeScores(group),
        provider:first.provider,model:first.model,profileId:profile?.id,version,partial,batchLimit};
    });
    const next=[...items,...recent.current].slice(0,30);
    updateHistory(next);
  }
  function newVersion() {
    if (!saved || !profile || errors.length) return;
    const all=loadProfiles();
    const current=all.find(p=>p.id===profile.id);
    if (JSON.stringify(current)!==JSON.stringify(saved) ||
        all.some(p=>p.id!==profile.id && p.name.toLowerCase().trim()===profile.name.toLowerCase().trim())) {
      fail(t('Template changed or name taken. Save a copy.','模板已更改或名称已被使用，请另存副本。'));
      return;
    }
    saveProfiles(all.map(p=>p.id===profile.id ? profile : p));
    list(loadProfiles());
    report(t('Version saved','版本已保存'));
  }
  async function runBatch(items:TestInput[], update:(rows:TestResult[],name:string,batch?:Batch)=>void, batchLimit?:number) {
    if (active.current || !items.length || !ready) return;
    const ctrl=new AbortController();
    active.current=ctrl; setBusy(true); setContext(undefined); fail('');
    const rows:TestResult[]=[];
    let next=0, stopped=false;
    // With a shared USD cap, the next file can spend the full unreserved balance.
    const workers=batchLimit===undefined ? DEFAULT_BATCH_CONCURRENCY : 1;
    const completed=()=>rows.filter(Boolean);
    const progress=(count:number)=>report(t(`Testing · ${count}/${items.length} completed`, `测试中 · 已完成 ${count}/${items.length} 份`));
    async function worker() {
      try {
        while (!stopped && !ctrl.signal.aborted && next<items.length) {
          const index=next++;
          const item=items[index];
          const {type,choice}=batchRoute(item);
          const remaining=batchLimit===undefined ? undefined : batchRemaining(batchLimit,completed());
          const reserve=remaining==null ? undefined : local ? choice?.reserve : callBudget(settings).maximum;
          if (remaining===null || (remaining!==undefined && (reserve==null || remaining<reserve))) {
            fail(remaining===null ? t('Missing usage. Stopped to protect the batch budget.','缺少用量信息，已暂停以保护批次预算。') :
              t('Batch budget cannot cover the next call. Remaining files were not sent.','批次预算不足以预留下一次调用，剩余文件未发送。'));
            return;
          }
          const budget=remaining===undefined ? options.budget : String(Math.min(remaining,cap??Infinity));
          const trial=local ? await localTrial(session!,item.file,choice!,{...options,selection:choice!.provider,budget},ctrl.signal,{profile,layouts:item.layouts})
            : await extractTrial(item.file,settings,ctrl.signal,{profile,onContext:setContext,layouts:item.layouts,budget:remaining});
          ctrl.signal.throwIfAborted();
          rows[index]=testResult(item.file.name,trial,item.reference,item.expectedCount,type,item.layouts?undefined:item.expectedGroups);
          const current=completed();
          update(current,item.file.name,trial.batch);
          progress(current.length);
        }
      } catch {
        stopped=true;
        if (!ctrl.signal.aborted) fail(t('Batch interrupted','批量测试中断'));
      }
    }
    try {
      progress(0);
      await Promise.all(Array.from({length:Math.min(workers,items.length)},worker));
      if (ctrl.signal.aborted) fail(t('Batch stopped. Completed results are available.','批量测试已停止，可查看已完成结果。'));
    } finally {
      const final=completed();
      record('batch',final,final.length!==items.length,batchLimit);
      report('');active.current=null;setBusy(false);
    }
  }
  function save() {
    if (!profile || errors.length) return;
    const all = loadProfiles();
    const copy = {...profile,builtin:false,id:crypto.randomUUID(),name:uniqueProfileName(profile.name,all)};
    saveProfiles([...all,copy]); list(loadProfiles()); setProfile(copy);
    report(t('Saved in Templates · ','已保存至模板库 · ')+copy.name);
  }
  async function run(ocrOnly:boolean, compare=false,sandbox=false) {
    if (active.current || !file || !canRun || (ocrOnly ? !preview : errors.length > 0)) return;
    const ctrl = new AbortController();
    active.current = ctrl;
    const signal = ctrl.signal;
    setBusy(true); setContext(undefined); fail('');
    report(ocrOnly ? t('Reading page…','正在识别文字…') : t('Extracting…','正在提取…'));
    if (!ocrOnly) { setTrials([]); result(undefined); log([]); show(sandbox?'api':compare?'compare':'schema'); }
    const streamFor = (config:Settings) => inspectStream(config,ocrOnly ? 'OCR · '+page : t('Extraction','提取'),call=>{
      if (!signal.aborted) log(old=>[...old.slice(-29),call]);
    });
    try {
      if (ocrOnly && local) {
        const bytes=Uint8Array.from(atob(preview!.image.data),c=>c.charCodeAt(0));
        const pageFile=new File([bytes],'page.jpg',{type:'image/jpeg'});
        const reply=await localTrial(session!,pageFile,selected!,policy,signal,{ocr:true,inspect:call=>log(old=>[...old.slice(-29),call])});
        if (!reply.ocr) throw new Error(reply.error);
        setOcr(old=>({...old,[page]:reply.ocr!})); show('text');
      } else if (ocrOnly) {
        const timeout = AbortSignal.timeout(loadAgentConfig(settings.provider).timeoutSeconds * 1000);
        const text = await transcribe(preview!.image,settings,AbortSignal.any([signal,timeout]),streamFor(settings));
        setOcr(old=>({...old,[page]:text})); show('text');
      } else {
        for (const config of compare ? [settings,second] : [settings]) {
          signal.throwIfAborted();
          const model=modelFor(config,config.provider);
          report(model+' · '+t('Extracting…','正在提取…'));
          const trial=local ? await localTrial(session!,file.file,caps!.models.find(m=>m.provider===config.provider)!,
            compare ? {...options,selection:config.provider}:policy,signal,{
              profile,layouts:manual?layouts:undefined,inspect:call=>log(old=>[...old.slice(-29),call]),
            }) : await extractTrial(file.file,config,signal,{
            onContext:setContext, pages:file.pages, layouts:manual ? layouts : undefined, profile, stream:streamFor(config),
            progress:(phase,done,total)=>report(model+' · '+(phase==='segmenting'?t('Grouping pages','正在分组'):t('Extracting','正在提取'))+' '+done+'/'+total),
          });
          signal.throwIfAborted();
          record(compare?'compare':'single',[testResult(file.file.name,trial,reference,undefined,docType)]);
          if (compare) setTrials(previous=>[...previous,trial]);
          else if (trial.batch) {
            if(sandbox) result(trial.batch);
            else view(trial.batch);
          }
          else throw new Error(trial.error);
        }
      }
      report('');
    } catch (e) {
      report('');
      fail(e instanceof Error && e.message==='budget' ? t('Job stopped at the estimated budget limit.','已按预估预算上限停止任务。') : signal.aborted ? t('Cancelled.','已取消。') : t('Request failed. Check the model, settings and API inspector.','请求失败，请检查模型、设置和 API 记录。'));
    } finally { active.current=null; setBusy(false); }
  }

  function view(next:Batch) {
    result(next); show('result');
    const first = next.documents[0]?.page_refs[0];
    if (first) go(parts[first.page_number-1].original);
  }
  function blank(){
    change({id:'new',name:t('New template','新模板'),fields:[],rowFields:[]});
  }
  function fromSample(){
    change({id:'new',name:t('Sample invoice','示例发票'),
      fields:example.fields.filter(f=>Object.hasOwn(sampleInvoice,f.key)),
      rowFields:example.rowFields.filter(f=>Object.hasOwn(sampleInvoice.line_items[0],f.key))});
  }
  async function loadDesign(input:File){
    setBusy(true);
    try {
      if(input.size>1_000_000) throw new Error();
      change(importDesign(await input.text()));
    } catch {fail(t('Choose a JSON file containing one valid template under 1 MB.','请选择小于 1 MB 且只包含一个有效模板的 JSON 文件。'));}
    finally {setBusy(false);}
  }
  const templates = [...profiles, ...(profiles.some(p=>p.id===example.id) ? [] : [example])];
  const schema = <div className="pg-stack">
    <Field label={t('Extraction template','提取模板')}><Select value={profile?.id ?? ''} onChange={e=>{
      const id = e.target.value;
      if(id==='new') blank();else change(templates.find(p=>p.id===id));
    }}>
      <option value="">{t('Auto · detect fields','自动识别字段')}</option>
      <option value="new">{t('Create a blank template','创建空白模板')}</option>
      {templates.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </Select></Field>
    {reference && <small>{Object.keys(reference).length} {t('reference checks','项参考值')} · {t('See Compare to test both models.','可在“对比”中测试两个模型。')}</small>}
    {profile ? <>
      <div className="pg-name">
        <Field label={t('Template name','模板名称')}><Input value={profile.name} onChange={e=>change({...profile,name:e.target.value})}/></Field>
        <Button disabled={!!errors.length} onClick={save}>{t('Save a copy','另存模板')}</Button>
      </div>
      {saved && <div className="ds-row">
        <Field label={t('Template version','模板版本')}><Select value={version??''} onChange={e=>{
          const selected=versions.find(v=>v.number===Number(e.target.value));
          if (selected) change(structuredClone(selected.profile));
        }}>
          {!version && <option value="" disabled>{t('Current draft','当前草稿')}</option>}
          {versions.map(v=><option key={v.number} value={v.number}>v{v.number} · {new Date(v.at).toLocaleString()}</option>)}
        </Select></Field>
        <Button disabled={!!errors.length || JSON.stringify(saved)===JSON.stringify(profile)} onClick={newVersion}>
          {version && version!==versions[0]?.number ? t('Restore as new version','恢复为新版本') : t('Save new version','保存新版本')}
        </Button>
      </div>}
      <SchemaBuilder key={profile.id} profile={profile} change={change}/>
      {errors.length>0 && (profile.fields.length+profile.rowFields.length>0) && <small className="ds-tone-warning">{errors.join(' ')}</small>}
    </> : <>
      {reference && <SampleInvoice design={fromSample}/>}
      {!reference && !initial && <p>{t('Auto reads labeled fields, table columns and totals, including unfamiliar forms. Check the detected schema after extraction.','自动识别表单字段、表格列和合计，也支持未预设的单据。提取后可检查并编辑识别出的结构。')}</p>}
      {!initial && <div className="ds-row">
        <Button onClick={blank}>{t('Build a schema','设计字段')}</Button>
        <Button onClick={()=>change(example)}>{t('Edit invoice example','编辑发票示例')}</Button>
      </div>}
      <Disclosure label={t('Import template','导入模板')}>
        <Field label={t('Template JSON','模板 JSON')}><Input type="file" accept=".json" onChange={e=>{
          const selected=e.target.files?.[0];e.target.value='';if(selected) void loadDesign(selected);
        }}/></Field>
      </Disclosure>
    </>}
  </div>;
  const text = <div className="pg-stack">
    <strong>{t('Embedded PDF text','PDF 内嵌文字')} · {page}</strong>
    <pre className="ds-json">{preview?.text || t('No embedded text.','没有内嵌文字。')}</pre>
    <Button disabled={!canRun || !preview} onClick={()=>void run(true)}>{t('Run OCR for this page','识别本页文字')}</Button>
    <small>{t('Sends the entire original page, including all split regions.','将发送整页原件，包含该页所有分区。')}</small>
    {ocr[page] && <pre className="ds-json">{ocr[page]}</pre>}
  </div>;
  const processing=mode==='single'||mode==='batch'||mode==='workflow';
  const showProvider=local ? !!selected && !(automatic && mode==='batch') : mode==='batch'||!!file;
  return <section className="studio-page ds-sheet pg">
    <PageHeader title={t('Developer Playground','开发者试验台')} description={t('Preview a file, extract its fields and check the result.','预览文件，提取字段，核对结果。')}
      actions={busy ? <Button onClick={()=>active.current?.abort()} disabled={!active.current}>{t('Cancel','取消')}</Button> :
      mode==='single' && !!file && <Button variant="primary" disabled={!canRun || !!errors.length} onClick={()=>void run(false)}>{t('Run extraction','运行提取')}</Button>}/>
    <div className="pg-toolbar">
    <Segmented label={t('Test mode','测试模式')} value={mode} onChange={next=>{setMode(next);setContext(undefined);report('');fail('');}}
      options={[{value:'single',label:t('Single file','单文件'),disabled:busy},
        {value:'workflow',label:t('Workflow','工作流'),disabled:busy},
        {value:'batch',label:t('Batch tests','批量测试'),disabled:busy},{value:'accuracy',label:t('Accuracy','准确率'),disabled:busy},
        {value:'dashboard',label:t('Dashboard','仪表盘'),disabled:busy},
        {value:'history',label:t('History','历史'),disabled:busy}]}/>
    {processing && <Segmented label={t('Processing','处理方式')} value={local?'server':'browser'} onChange={v=>{invalidate();log([]);setLocal(v==='server');}}
      options={[{value:'browser',label:t('Browser','浏览器'),disabled:busy},{value:'server',label:t('Local server','本机后台'),disabled:busy}]}/>}
    </div>
    {processing && <>
    {local && (!session ? <LocalLogin connect={connect}/> : <ServerControls caps={caps} options={options} route={route} hint={hint}
      setHint={v=>{invalidate();setHint(v);}} batch={mode==='batch'} disabled={busy}
      change={value=>{if(value.selection!==options.selection) invalidate();setOptions(value);}}
      disconnect={()=>{connect(undefined);setCaps(undefined);setOptions({...options,selection:'auto'});invalidate();log([]);}}/>)}
    {budgetError && <Notice tone="warning">{t('Use a priced model and allow at least one estimated call per job.','请选择有价格的模型，预算需至少覆盖一次调用预留额。')}</Notice>}
    {showProvider && <div className="ds-row pg-model">
      <strong>{modelFor(settings,settings.provider)}</strong><span>{recipientFor(settings)}</span>
      <span>{!online ? t('Offline','离线') : !local && !ready ? t('Configure a provider before running.','运行前请先配置模型。') :
        t('Extraction and OCR send pages to this provider and may incur charges.','提取和 OCR 会向该服务发送页面，可能产生费用。')}</span>
      {local ? <a href="#/jobs">{t('Backend jobs','后台任务')}</a> : <a href="#/settings">{t('Settings','设置')}</a>}
    </div>}
    </>}
    {mode==='dashboard' && <ModelDashboard entries={entries}/>}
    {mode==='accuracy' && <Accuracy batch={batch}/>}
    {storageError && <Notice tone="warning">{t('History changes are limited to this session.','历史更改仅保留在本次会话中。')}</Notice>}
    {(mode==='single'||mode==='workflow') && limit && <Notice tone="warning">{t('Pages including split parts exceed the configured limit of ','含分区的页数超出设置上限 ')+settings.maxPages}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    {status && <Notice>{status}</Notice>}
    {processing && !local && context && <ContextMonitor stats={context} />}
    {mode==='history' && <History entries={entries} profiles={profiles} forget={id=>updateHistory(entries.filter(e=>e.id!==id))}/>}
    <div hidden={mode!=='batch'}>
      {profile && !!validateProfile(profile).length && <Notice tone="warning">{t('Check the template under Single file.','请先在单文件下检查模板。')}</Notice>}
      <BatchTests initialSuite={initialSuite} prerequisite={!ready ? <Notice>
        {!online ? t('Reconnect to run your selected files.','重新联网后即可运行已选文件。') : local ? t('Connect the local server and select a model above.','请在上方连接本机后台并选择模型。') :
          <>{t('Connect an extraction provider to run this batch.','连接提取服务后即可运行这批文件。')} <a href="#/settings">{t('Open settings','打开设置')}</a></>}
      </Notice> : undefined} visible={mode==='batch'} busy={busy} modelForItem={item=>{
        const model=local ? batchRoute(item).choice : {provider:settings.provider,model:modelFor(settings,settings.provider)};
        return model && model.provider+' · '+model.model;
      }} ready={ready && (!profile || !validateProfile(profile).length)}
        template={profile ? profile.name+(version ? ' · v'+version : '') : t('Auto','自动')} run={runBatch}/>
    </div>
    <div hidden={mode!=='single'}>
    <fieldset disabled={busy} className={initial?'pg-grid pg-start':file?'pg-grid':'pg-grid pg-design'}>
      {initial && <Card className="pg-guide"><SampleInvoice open={()=>void open(new File([sample],'INV-1048.pdf',{type:'application/pdf'}),true)} design={fromSample}/></Card>}
      <Card className="pg-original">
        {file ? <Source key={page} profile={profile} change={change} name={file.file.name} image={preview?.image} page={page} go={go} length={file.pages.length} clear={reset}
          manual={manual} toggle={v=>{invalidate();toggle(v);}} layout={layouts[page] ?? {}} update={v=>{invalidate();setLayouts({...layouts,[page]:v});}}
          groups={groupLabels(groups,parts)}/> :
          <div className="pg-stack"><Dropzone label={t('Choose a test document','选择测试单据')} accept={SUPPORTED.join(',')} hint={t('PDF, PNG, JPG or WebP · Local preview','PDF、PNG、JPG 或 WebP · 本地预览')} onFiles={files=>{if (!busy) void open(files[0]);}}/>
          {!initial && <Button onClick={()=>void open(new File([sample],'INV-1048.pdf',{type:'application/pdf'}))}>{t('Use sample PDF','使用示例 PDF')}</Button>}
          {initial && <small>{t('Your file stays on this device until you run extraction or OCR.','运行提取或 OCR 前，文件只保留在本机。')}</small>}</div>}
      </Card>
      {initial ? <Card className="pg-controls pg-paths">
        <div>
          <h2><Icon name="sliders"/>{t('Define the fields','选择提取字段')}</h2>
          <p>{t('Choose document details, repeating columns and totals.','选择单据资料、重复明细列和合计字段。')}</p>
          <div className="ds-row">
            <Button onClick={blank}>{t('Build a schema','设计字段')}</Button>
            <Button variant="ghost" onClick={()=>change(example)}>{t('Edit invoice example','编辑发票示例')}</Button>
          </div>
          <Disclosure label={t('Saved templates and import','已保存模板与导入')}>
            {schema}
          </Disclosure>
        </div>
        <div>
          <h2><Icon name="code-file"/>{t('Explore the API','探索 API')}</h2>
          <p>{t('Generate Python, JavaScript or cURL, or test the local API.','生成 Python、JavaScript 或 cURL 示例，也可调试本机接口。')}</p>
          <div className="ds-row">
            <Button onClick={()=>generate('extract')}>{t('API Explorer','API 浏览器')}</Button>
            <Button variant="ghost" onClick={()=>show('api')}>{t('Open API sandbox','打开 API 调试台')}</Button>
          </div>
        </div>
      </Card> : <Card className="pg-controls">
        {!file && !profile && <Button variant="ghost" onClick={()=>{setCodeEndpoint('extract');show('schema');}}>{t('Back to setup','返回设置')}</Button>}
        <Tabs label={t('Playground','试验台')} value={tab} onChange={show} items={[
          {id:'schema',label:t('Fields','字段'),content:schema},
          {id:'result',label:t('Results','结果'),disabled:!batch,content:batch && <Results edit={draft=>{change(draft);show('schema');}} mapping={local?caps?.mapping:undefined} key={batch.batch.batch_id} batch={batch} parts={parts} profile={profile} jump={go}/>},
          {id:'text',label:t('Text / OCR','文字 / OCR'),disabled:!file,content:text},
          {id:'compare',label:t('Compare','对比'),content:<Compare allowed={local ? caps?.models.map(m=>m.provider)??[] : undefined} settings={settings} second={second} choose={v=>{otherProvider(v);setTrials([]);}}
            ready={canRun && !errors.length} compare={()=>void run(false,true)} trials={trials} view={view} reference={reference} setReference={setReference}/>},
          {id:'code',label:t('Code','代码'),content:<Integration endpoint={codeEndpoint} pick={setCodeEndpoint} policy={local && session ? {...policy,port:session.port} : undefined} mime={file?.file.type} provider={settings.provider} model={modelFor(settings,settings.provider)} profile={profile} layout={manual ? layouts : undefined} invalid={!!errors.length || limit}/>},
          {id:'api',label:'API'+(calls.length?' · '+calls.length:''),content:<Sandbox generate={generate} key={local && session?session.port:'browser'} session={local?session:undefined} calls={calls}
            profiles={profile?[profile,...templates]:templates}
            replay={draft=>{
              invalidate();log([]);setOptions(draft.options);setProfile(draft.profile);
              toggle(!!draft.layouts);setLayouts(draft.layouts??{});
            }}
            models={caps?.models??[]} pages={file?.pages.length??0}
            apply={draft=>{
              invalidate();log([]);
              setOptions({...draft.options,selection:draft.options.selection===policy.selection ? options.selection : draft.options.selection});
              if(JSON.stringify(profile)!==JSON.stringify(draft.profile)) setProfile(draft.profile && {...draft.profile,id:'new'});
              toggle(!!draft.layouts);setLayouts(draft.layouts??{});
            }}
            payload={file && local && selected ? localPayload(file.file,selected,policy,{profile,layouts:manual?layouts:undefined}):undefined}
            connect={()=>{setLocal(true);log([]);document.querySelector('.pg-toolbar')?.scrollIntoView({block:'center'});}}
            ready={canRun && !errors.length} send={()=>void run(false,false,true)}/>},
        ].filter(item=>file||!['text','compare','result'].includes(item.id))}/>
      </Card>}
    </fieldset>
    </div>
    <div hidden={mode!=='workflow'}>
      <WorkflowBuilder file={file?.file} batch={batch} busy={busy} profile={profile} ready={canRun && !errors.length}
        invalid={!!errors.length} apply={change} open={f=>{if(!busy) void open(f);}} run={()=>void run(false)}
        edit={results=>{setMode('single');show(results?'result':'schema');}}/>
    </div>
  </section>;
}
