import { LocalLogin } from '../playground/LocalConnection';
import { localRequest, type Connection, type Session } from '../../lib/localApi';
import { useEffect, useState } from 'react';
import type { Batch } from '../../contract/types';
import { Badge, Button, Card, Dialog, Disclosure, Field, Input, Select, Notice, PageHeader } from '../../ds';
import { useLocale } from '../../ds/locale';
import { displayName, ruleName } from '../labels';

type Job = {
  job_id: string; filename?: string; created_at?: number; provider?: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  retryable?:boolean; retry_of?:string;
  webhook?:{status:'pending'|'delivered'|'failed';attempts:number;event_id:string;can_resend:boolean};
  progress?: { done: number; total: number }; error?: string;
};
type Listing = { webhook_enabled?:boolean; counts: { running: number; queued: number }; jobs: Job[]; total: number };
type Result = Job & { ocr?:string;metrics?:{model:string;retries:number;usd:number|null;usage:{requests:number}}; batch?: Batch; eligible_transaction_ids?: string[] };
type Preview = {
  configured: boolean; changed: boolean; destination: string | null; preview_id: string;
  drafts: { external_id: string; payload: unknown }[]; review: string[]; sent: string[];
};


async function request<T>(session: Session, path: string, method = 'GET', preview?: string): Promise<T> {
  return localRequest<T>(session,'jobs'+path,{method,headers:preview ? {'If-Match':'"'+preview+'"'} : {}});
}

export function Jobs({session,connect}:Connection) {
  const { t } = useLocale();
  return <section className="studio-page ds-sheet">
    <PageHeader title={t('Backend jobs','后台任务')} breadcrumb={<a href="#/tools">← {t('More tools','更多工具')}</a>}
      description={t('These jobs come from the local API. Files in this browser stay separate.','这里显示本机 API 收到的任务。浏览器文件库中的文件会单独保存。')}
      actions={session && <Button onClick={() => connect(undefined)}>{t('Disconnect','断开连接')}</Button>} />
    {session ? <Queue session={session} /> :
      <LocalLogin connect={connect}/>}
  </section>;
}

function Queue({ session }: { session: Session }) {
  const { t, zh } = useLocale();
  const [listing, setListing] = useState<Listing>();
  const [filter,filterBy]=useState('');
  const [query,search]=useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function load() {
      try {
        const data = await request<Listing>(session, '?offset=' + offset);
        if (!active) return;
        setListing(data); setError('');
        const activeJobs=data.counts.running || data.counts.queued || data.jobs.some(j=>j.webhook?.status==='pending');
        timer = window.setTimeout(load, activeJobs?2500:15000);
      } catch (cause) {
        if (active) { setListing(undefined); setError(cause instanceof Error ? cause.message : 'offline'); }
      }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [session, offset, revision]);
  const job = listing?.jobs.find(item => item.job_id === selected);
  const states = { queued: t('Queued','排队中'), running: t('Running','处理中'), done: t('Completed','已完成'),
    failed: t('Failed','失败'), cancelled: t('Cancelled','已取消') };
  const visible=listing?.jobs.filter(item=>(!filter || item.status===filter ||
    (filter==='webhook' && item.webhook?.status==='failed')) &&
    [item.job_id,item.filename,item.provider].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())))??[];
  function page(next: number) { setOffset(next); setSelected(''); setListing(undefined); }
  return <>
    <div className="ds-row ds-row-between">
      <h2>{t('Processing queue','处理队列')}</h2>
      {listing && <span role="status">{states.running} {listing.counts.running} · {states.queued} {listing.counts.queued} · {t('Total','共')} {listing.total}</span>}
      <Button onClick={refresh}>{t('Refresh','刷新')}</Button>
    </div>
    <div className="ds-row">
      <Field label={t('Search this page','搜索本页')}><Input value={query} onChange={e=>{search(e.target.value);setSelected('');}}/></Field>
      <Field label={t('Status','状态')}><Select value={filter} onChange={e=>{filterBy(e.target.value);setSelected('');}}>
        <option value="">{t('All jobs','全部任务')}</option>
        {Object.entries(states).map(([value,name])=><option key={value} value={value}>{name}</option>)}
        <option value="webhook">{t('Failed webhooks','Webhook 失败')}</option>
      </Select></Field>
      {listing && <Badge tone={listing.webhook_enabled?'success':'info'}>Webhook · {listing.webhook_enabled?t('Enabled','已启用'):t('Off','未启用')}</Badge>}
    </div>
    {error ? <Notice tone="error">{error === '401' ? t('Disconnect and enter the local API key again.','密钥无效，请断开连接并重新输入。')
      : t('Cannot connect. Check the server, port and allowed origin.','连接失败，请检查服务、端口和允许访问的来源。')}</Notice> :
      !listing ? <span role="status">{t('Connecting…','正在连接…')}</span> :
      <div className="job-grid">
        <Card className="job-list">
          {!listing.jobs.length && <p>{t('No jobs on this page. Submit a file via POST /v1/extract.','本页没有任务。通过 POST /v1/extract 提交文件。')}</p>}
          {!!listing.jobs.length && !visible.length && <p>{t('No matches on this page.','本页没有匹配项。')}</p>}
          {visible.map(item => <Button key={item.job_id} variant="ghost" aria-pressed={item.job_id === selected} onClick={() => setSelected(item.job_id)}>
            <span>{item.filename ?? item.job_id}<small>{item.provider} {item.created_at && new Date(item.created_at).toLocaleString(zh ? 'zh-CN' : 'en-GB')}</small></span>
            <Badge tone={item.status === 'done' ? 'success' : item.status === 'failed' ? 'warning' : 'info'}>{states[item.status]}{item.webhook?.status==='failed'?' · Webhook !':''}</Badge>
          </Button>)}
          {(offset > 0 || listing.total > 50) && <div className="ds-row">
            <Button disabled={!offset} onClick={() => page(offset - 50)}>{t('Previous','上一页')}</Button>
            <Button disabled={offset + 50 >= listing.total} onClick={() => page(offset + 50)}>{t('Next','下一页')}</Button>
          </div>}
        </Card>
        {job ? <JobDetails key={job.job_id + job.status + revision} session={session} job={job} refresh={refresh} reran={id=>{
          filterBy('');search('');page(0);setSelected(id);refresh();
        }} />
          : <Card>{t('Select a job to inspect its progress, results and ERP drafts.','选择一项任务，查看处理进度、识别结果与 ERP 草稿。')}</Card>}
      </div>}
  </>;
}

function JobDetails({ session, job, refresh, reran }: { reran:(id:string)=>void; session: Session; job: Job; refresh: () => void }) {
  const { t, zh } = useLocale();
  const path = '/' + encodeURIComponent(job.job_id);
  const [result, setResult] = useState<Result>();
  const [preview, setPreview] = useState<Preview>();
  const [confirm, setConfirm] = useState<'cancel' | 'send'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (['done','failed','cancelled'].includes(job.status)) void request<Result>(session, path).then(data => {
      if (current) setResult(data);
    }).catch(() => { if (current) setError('read'); });
    return () => { current = false; };
  }, [job.status, session, path]);
  async function act(action: 'preview' | 'cancel' | 'send') {
    setBusy(true); setError(''); setConfirm(undefined);
    try {
      if (action === 'cancel') { await request(session, path, 'DELETE'); refresh(); }
      else setPreview(await request<Preview>(session, path + '/erp', action === 'send' ? 'POST' : 'GET', action === 'send' ? preview?.preview_id : undefined));
    } catch { setError(action); setPreview(undefined); }
    finally { setBusy(false); }
  }
  const send = t('Send drafts','发送草稿');
  const cancel = t('Cancel job','取消任务');
  return <Card className="ds-sheet job-details">
    <h2>{job.filename ?? t('Job details','任务详情')}</h2><small>{job.job_id}</small>
    {job.retry_of && <small>{t('Rerun of','原任务')} · {job.retry_of}</small>}
    {job.webhook && <div className="ds-sheet">
      <strong>Webhook · {{pending:t('Pending','发送中'),failed:t('Failed','失败'),delivered:t('Delivered','已送达')}[job.webhook.status]}</strong>
      <small>{job.webhook.event_id} · {job.webhook.attempts}/3</small>
      {job.webhook.can_resend && <Button disabled={busy} onClick={async()=>{
        setBusy(true);setError('');
        try {await request(session,path+'/webhook','POST');refresh();}
        catch {setError('webhook');}
        finally {setBusy(false);}
      }}>{t('Resend failed webhook','重发失败的 Webhook')}</Button>}
    </div>}
    {job.retryable && <Retry session={session} path={path} job={job} reran={reran}/>}
    {job.error && <Notice tone="error">{job.error}</Notice>}
    {!!job.progress?.total && <progress aria-label={t('Job progress','任务进度')} value={job.progress.done} max={job.progress.total}/>}
    {job.progress && <span>{t('Progress','进度')} · {job.progress.done} / {job.progress.total}</span>}
    {['queued','running'].includes(job.status) && <Button disabled={busy} onClick={() => setConfirm('cancel')}>{cancel}</Button>}
    {result?.metrics && <small>{result.metrics.model} · {result.metrics.usage.requests} {t('calls','次调用')} · {result.metrics.retries} {t('retries','次重试')} · {t('Est. USD','预估美元')} {result.metrics.usd?.toFixed(6)??'—'}</small>}
    {result?.ocr && <pre>{result.ocr}</pre>}
    {result?.batch && <>
      {result.batch.transactions.map(tx => <div key={tx.transaction_id}>
        <div className="ds-row ds-row-between"><strong>{displayName(tx.transaction_type, zh)} · {String(tx.data.invoice_no ?? tx.transaction_id)}</strong>
          {result.eligible_transaction_ids?.includes(tx.transaction_id) ? <Badge tone="success">{t('Exportable','可导出')}</Badge> : <Badge tone="warning">{t('Needs review','待审核')}</Badge>}</div>
        <p>{[tx.data.supplier_name, tx.data.currency, tx.data.total_amount].filter(Boolean).join(' · ')}</p>
        <Disclosure label={t('Extracted fields','提取字段')}><pre>{JSON.stringify(tx.data, null, 2)}</pre></Disclosure>
      </div>)}
      {result.batch.issues.filter(i => i.status === 'open').map(i => <Notice key={i.issue_id} tone="warning">{ruleName(i.rule_code, zh)}</Notice>)}
      <Button disabled={busy} onClick={() => void act('preview')}>{t('Preview ERP drafts','预览 ERP 草稿')}</Button>
    </>}
    {error && <Notice tone="error">{error === 'send' ? t('Delivery unconfirmed. Preview again and check the ERP before retrying.','未确认送达。请重新预览并核对 ERP 记录后再试。')
      : t('Request failed. Refresh the queue and try again.','请求失败，请刷新队列后重试。')}</Notice>}
    {preview && <>
      <strong>{t('Pending','待发送')} {preview.drafts.length} · {t('Sent','已发送')} {preview.sent.length} · {t('Excluded','已排除')} {preview.review.length}</strong>
      {preview.review.length > 0 && <small>{t('Excluded transactions','未纳入的交易')} · {preview.review.join(', ')}</small>}
      {preview.changed ? <Notice tone="warning">{t('The destination or data changed after a send attempt. Sending is locked.','发送尝试后目标或数据已更改，已锁定发送。')}</Notice>
        : !preview.configured && <Notice>{t('Preview only. No ERP connection configured.','仅供预览，尚未配置 ERP 连接。')}</Notice>}
      {preview.drafts.map(draft => <pre key={draft.external_id}>{JSON.stringify(draft.payload, null, 2)}</pre>)}
      {preview.configured && !preview.changed && preview.drafts.length > 0 && <>
        <small>{preview.destination}</small>
        <Button disabled={busy} variant="primary" onClick={() => setConfirm('send')}>{send}</Button></>}
    </>}
    {confirm && <Dialog open title={confirm === 'send' ? send : cancel} onClose={() => setConfirm(undefined)}>
      <p>{job.filename} · {job.job_id}</p>
      {confirm === 'send' && preview && <><p>{t('Create purchase invoice drafts at','创建采购发票草稿至')} {preview.destination}</p>
        {preview.drafts.map(draft => <p key={draft.external_id}>{draft.external_id}</p>)}</>}
      <div className="ds-row"><Button onClick={() => setConfirm(undefined)}>{t('Go back','返回')}</Button>
        <Button variant={confirm === 'send' ? 'primary' : 'danger'} onClick={() => void act(confirm)}>{confirm === 'send' ? send : cancel}</Button></div>
    </Dialog>}
  </Card>;
}

function Retry({session,path,job,reran}:{session:Session;path:string;job:Job;reran:(id:string)=>void}) {
  const {t}=useLocale();
  const [key]=useState(()=>crypto.randomUUID());
  const [file,select]=useState<File>();
  const [error,fail]=useState(false);
  const [busy,wait]=useState(false);
  async function run(){
    if(!file || busy) return;
    wait(true);fail(false);
    const body=new FormData();body.set('file',file);
    try {
      const next=await localRequest<{job_id:string}>(session,'jobs'+path+'/retry',{
        method:'POST',body,headers:{'Idempotency-Key':key},
      });
      reran(next.job_id);
    } catch {fail(true);}
    finally {wait(false);}
  }
  return <div className="ds-sheet">
    <small>{t('Reattach the same file. A new job uses the original settings and may incur provider charges.','请重新选择原文件。新任务沿用原设置，可能产生模型费用。')}</small>
    <Field label={t('Original file','原文件')}><Input type="file" disabled={busy} onChange={e=>{select(e.target.files?.[0]);fail(false);}}/></Field>
    <Button disabled={busy||!file||file.name!==job.filename} onClick={()=>void run()}>{t('Run again','重新运行')} · {job.provider}</Button>
    {(error || (file && file.name!==job.filename)) && <Notice tone="warning">{t('Check the original name, contents and server settings.','请检查原件名称、内容及服务设置。')}</Notice>}
  </div>;
}
