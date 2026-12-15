import { useEffect, useState } from 'react';
import type { Batch } from '../../contract/types';
import { Badge, Button, Card, Dialog, Disclosure, Field, Input, Notice, PageHeader } from '../../ds';
import { useLocale } from '../../ds/locale';
import { displayName, ruleName } from '../labels';

type Job = {
  job_id: string; filename?: string; created_at?: number; provider?: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  progress?: { done: number; total: number }; error?: string;
};
type Listing = { counts: { running: number; queued: number }; jobs: Job[]; total: number };
type Result = Job & { batch?: Batch; eligible_transaction_ids?: string[] };
type Preview = {
  configured: boolean; changed: boolean; destination: string | null; preview_id: string;
  drafts: { external_id: string; payload: unknown }[]; review: string[]; sent: string[];
};
type Session = { token: string; port: number };

async function request<T>(session: Session, path: string, method = 'GET', preview?: string): Promise<T> {
  const response = await fetch('http://127.0.0.1:' + session.port + '/v1/jobs' + path, {
    method, redirect: 'error', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(method === 'POST' ? 60000 : 10000),
    headers: { Authorization: 'Bearer ' + session.token, ...(preview ? { 'If-Match': '"' + preview + '"' } : {}) },
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export function Jobs() {
  const { t } = useLocale();
  const [session, setSession] = useState<Session>();
  const [port, setPort] = useState('8787');
  const [token, setToken] = useState('');
  return <section className="studio-page ds-sheet">
    <PageHeader title={t('Backend jobs','后台任务')} breadcrumb={<a href="#/tools">← {t('More tools','更多工具')}</a>}
      description={t('These jobs come from the local API. Files in this browser stay separate.','这里显示本机 API 收到的任务。浏览器文件库中的文件会单独保存。')}
      actions={session && <Button onClick={() => setSession(undefined)}>{t('Disconnect','断开连接')}</Button>} />
    {session ? <Queue session={session} /> :
      <Card className="ds-sheet">
        <h2>{t('Connect to the local server','连接本机服务')}</h2>
        <p>{t('Run','在项目目录运行')} <code>npm run server</code> {t('in the project folder. Enter IDP_API_KEY from .env.','，填写 .env 中的 IDP_API_KEY。')}</p>
        <form className="ds-row job-login" onSubmit={e => {
          e.preventDefault(); setSession({ token: token.trim(), port: Number(port) }); setToken('');
        }}>
          <Field label={t('Local API key','本机 API 密钥')}><Input type="password" autoComplete="off" required value={token} onChange={e => setToken(e.target.value)} /></Field>
          <Field label={t('Port','端口')}><Input type="number" min={1} max={65535} required value={port} onChange={e => setPort(e.target.value)} /></Field>
          <Button variant="primary" type="submit" disabled={!token.trim()}>{t('Connect','连接')}</Button>
        </form>
        <small>{t('The key stays in memory until you leave this page. Do not enter an OpenAI or Anthropic key.','密钥只在本页内存中使用。请勿填写 OpenAI 或 Anthropic 密钥。')}</small>
      </Card>}
  </section>;
}

function Queue({ session }: { session: Session }) {
  const { t, zh } = useLocale();
  const [listing, setListing] = useState<Listing>();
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
        if (data.counts.running || data.counts.queued) timer = window.setTimeout(load, 2500);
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
  function page(next: number) { setOffset(next); setSelected(''); setListing(undefined); }
  return <>
    <div className="ds-row ds-row-between">
      <h2>{t('Processing queue','处理队列')}</h2>
      {listing && <span role="status">{states.running} {listing.counts.running} · {states.queued} {listing.counts.queued} · {t('Total','共')} {listing.total}</span>}
      <Button onClick={refresh}>{t('Refresh','刷新')}</Button>
    </div>
    {error ? <Notice tone="error">{error === '401' ? t('Disconnect and enter the local API key again.','密钥无效，请断开连接并重新输入。')
      : t('Cannot connect. Check the server, port and allowed origin.','连接失败，请检查服务、端口和允许访问的来源。')}</Notice> :
      !listing ? <span role="status">{t('Connecting…','正在连接…')}</span> :
      <div className="job-grid">
        <Card className="job-list">
          {!listing.jobs.length && <p>{t('No jobs on this page. Submit a file via POST /v1/extract.','本页没有任务。通过 POST /v1/extract 提交文件。')}</p>}
          {listing.jobs.map(item => <Button key={item.job_id} variant="ghost" aria-pressed={item.job_id === selected} onClick={() => setSelected(item.job_id)}>
            <span>{item.filename ?? item.job_id}<small>{item.provider} {item.created_at && new Date(item.created_at).toLocaleString(zh ? 'zh-CN' : 'en-GB')}</small></span>
            <Badge tone={item.status === 'done' ? 'success' : item.status === 'failed' ? 'warning' : 'info'}>{states[item.status]}</Badge>
          </Button>)}
          {(offset > 0 || listing.total > 50) && <div className="ds-row">
            <Button disabled={!offset} onClick={() => page(offset - 50)}>{t('Previous','上一页')}</Button>
            <Button disabled={offset + 50 >= listing.total} onClick={() => page(offset + 50)}>{t('Next','下一页')}</Button>
          </div>}
        </Card>
        {job ? <JobDetails key={job.job_id + job.status + revision} session={session} job={job} refresh={refresh} />
          : <Card>{t('Select a job to inspect its progress, results and ERP drafts.','选择一项任务，查看处理进度、识别结果与 ERP 草稿。')}</Card>}
      </div>}
  </>;
}

function JobDetails({ session, job, refresh }: { session: Session; job: Job; refresh: () => void }) {
  const { t, zh } = useLocale();
  const path = '/' + encodeURIComponent(job.job_id);
  const [result, setResult] = useState<Result>();
  const [preview, setPreview] = useState<Preview>();
  const [confirm, setConfirm] = useState<'cancel' | 'send'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (job.status === 'done') void request<Result>(session, path).then(data => {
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
    {job.error && <Notice tone="error">{job.error}</Notice>}
    {job.progress && <span>{t('Progress','进度')} · {job.progress.done} / {job.progress.total}</span>}
    {['queued','running'].includes(job.status) && <Button disabled={busy} onClick={() => setConfirm('cancel')}>{cancel}</Button>}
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
