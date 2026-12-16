import { useLocale } from '../../ds/locale';
import { useId, useState } from 'react';
import { loadMode, loadProfiles, saveMode } from '../../lib/profiles';
import type { AgentStep, ExtractionProfile } from '../../lib/agent/contract';
import { Disclosure, Field, Segmented, Select } from '../../ds';
import type { Batch } from '../../contract/types';
import { batchSummary } from '../../contract/view';
import type { Settings } from '../../lib/settings';
import { recipientFor, setupProblem } from '../../lib/providers';
import { reviewRows } from '../nav';
import { Badge, Button, Card, Dropzone, Icon, Notice, PageHeader, Progress, StatCard } from '../../ds';
import { BenchmarkLink } from '../playground/ModelDashboard';
import { samples } from '../demo/catalog';
import { fixtures } from '../demo/documents';
import invoicePreview from '../demo/invoice-preview.png';
import { PendingUpload } from '../PendingUpload';
import { BatchTable } from '../BatchTable';
import { UnprocessedUploadCard } from '../UnprocessedUploadCard';
export function Home({ docs, reviewCount = reviewRows(docs).length, pendingFiles = [], onDiscard, onChoose, settings, busy, onFiles, steps = [], search = '', loading, onDeleted, onRetry, offlineUpload = false }: { reviewCount?: number; pendingFiles?: File[]; onDiscard?: () => void; onChoose?: () => void; steps?: AgentStep[]; onRetry?: (batchId: string) => void; docs: Batch[]; settings: Settings; busy: string | null; onFiles: (files: File[], profile?: ExtractionProfile) => void; search?: string; loading?: boolean; onDeleted?: () => void | Promise<void>; offlineUpload?: boolean }) {
  const { t, zh } = useLocale();
  const first = !docs.length && !loading && !pendingFiles.length && !busy;
  const [mode, setMode] = useState(loadMode);
  const descriptionId = useId();
  const modeDescription = mode.kind === 'auto'
    ? t('AI chooses the document type and extracts every field it finds.', '自动识别单据类型并提取字段。')
    : t('Only the fields of the selected template are extracted.', '只提取所选模板的字段。');
  const profiles = loadProfiles();
  const profile = mode.kind === 'targeted' ? profiles.find(p => p.id === mode.profileId) : undefined;
  const summary = batchSummary(docs);
  const problem = setupProblem(settings);
  return <section className="ds-sheet studio-page">
    {!first && <PageHeader title={t('Workspace','工作区')} description={t('Continue reviewing your documents or add a new one.', '继续审核已有文件，或添加新单据。')} />}
    {first && <>
      <Card className="intro-panel">
        <div className="intro-copy">
          <span className="intro-tag">{t('No API key needed for samples','示例无需 API 密钥')}</span>
          <h1>{t('Turn invoices into data','把单据变成可用的数据')}</h1>
          <p>{t('Check the date and total on a sample invoice, then download JSON or CSV.', '核对示例发票的日期和金额，下载 JSON 或 CSV。')}</p>
          <div className="ds-row">
            <a className="studio-upload-link" href="#/demo">{t('Try a sample invoice','试用示例发票')} <Icon name="chevron-right" size="sm" /></a>
            <Button onClick={onChoose}><Icon name="upload" size="sm" />{t('Choose my files','选择自己的文件')}</Button>
          </div>
        </div>
        <div className="intro-illustration" aria-hidden="true">
          <div className="intro-paper"><img src={invoicePreview} alt="" width="933" height="1120" /></div>
          <div className="intro-callout intro-reference"><Icon name="invoice" /><span><small>{t('Invoice number','发票号码')}</small><strong>INV-1048</strong></span></div>
          <div className="intro-callout intro-amount"><Icon name="check" /><span><small>{t('Invoice total','发票总额')}</small><strong>SGD 100.00</strong></span></div>
        </div>
      </Card>
      <section className="home-samples">
        <div className="ds-row ds-row-between"><h2>{t('Sample documents','示例单据')}</h2><a href="#/demo/workspace">{t('Explore sample workspace','体验演示工作区')}</a></div>
        <div className="intro-docs">{samples.map(item => <a key={item.id} href={item.href} aria-label={zh ? '体验' + item.zh : 'Try demo ' + item.title.toLowerCase()}>
          <Icon name={item.id} size="lg" /><span><strong>{t(item.title,item.zh)}</strong><small>{fixtures[item.id].number}.pdf</small></span>
          <Icon name="chevron-right" size="sm" /></a>)}</div>
      </section>
    </>}
    <BenchmarkLink />
    {offlineUpload && <Notice tone="warning">{t('You are offline. Uploads need a connection to the AI provider, so nothing was stored or sent. Your saved documents are still available.', '当前处于离线状态。上传需要连接提取服务，本次未保存或发送文件。仍可查看已保存的文件。')}</Notice>}
    <div className="studio-intake">
      <Card className="studio-upload">
        <div className="ds-row ds-row-between"><h2>{t('Use your own files','处理自己的文件')}</h2>
          {!first && <a href="#/demo/workspace">{t('Try a demo','体验示例')}</a>}</div>
        <p className="ds-muted">{t('Pages are sent to','提取时页面会发送至')} <strong>{recipientFor(settings)}</strong>{t('. ', '。')}
          {problem && !pendingFiles.length ? <>{t('Connect a provider before extraction. ', '提取前请先连接服务。')}<a href="#/settings">{t('Open settings','打开设置')}</a></>
            : <a href="#/settings">{t('Change provider','更换服务')}</a>}</p>
        {pendingFiles.length ? <PendingUpload id="pending-upload" files={pendingFiles} settings={settings} busy={!!busy} onStart={() => onFiles(pendingFiles, profile)} onDiscard={onDiscard} /> : <Dropzone label={t('Add documents','添加单据')} multiple accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp" hint={t(`PDF, PNG, JPG or WebP, up to ${settings.maxPages} pages per file`, `PDF、PNG、JPG 或 WebP，每份最多 ${settings.maxPages} 页`)} rejectionHint={t('TIFF is not supported.', '不支持 TIFF 文件。')} onFiles={files => onFiles(files, profile)} />}
        <Disclosure label={mode.kind === 'auto' ? t('Extraction options · Auto','提取选项 · 自动') : t('Extraction options · Targeted','提取选项 · 指定字段')}>
        <Segmented label={t('Extraction mode','提取模式')} describedBy={descriptionId} value={mode.kind} onChange={kind => { const next = kind === 'targeted' ? { kind: 'targeted' as const, profileId: profiles[0].id } : { kind: 'auto' as const }; setMode(next); saveMode(next); }} options={[{ value: 'auto', label: t('Auto (AI decides)','自动识别') }, { value: 'targeted', label: t('Targeted fields','指定字段') }]} />
        <p id={descriptionId} className="ds-muted">{modeDescription}</p>
        {!profile && <a href="#/templates">{t('Choose or customize document fields','选择或自定义提取字段')} →</a>}
        {profile && <Card><Field label={t('Extraction template','提取模板')}><Select value={profile.id} onChange={e => { const next = { kind: 'targeted' as const, profileId: e.target.value }; setMode(next); saveMode(next); }}>{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field><p>{profile.fields.map(f => f.label).join(', ')}{profile.rowFields.length ? t(` + ${profile.rowFields.length} row columns`,`，另有 ${profile.rowFields.length} 个明细列`) : ''}</p><a href="#/templates">{t('Edit templates','编辑模板')}</a></Card>}
        <a href="#/playground">{t('Developer Playground','开发者试验台')} →</a>
        </Disclosure>
      </Card>
    </div>
    {busy && <Progress label={busy} />}
    {busy && <ul role="status" aria-live="polite" aria-label={t('Agent activity','提取进度')}>{steps.map((step, i) => <li key={i}>{step.summary}</li>)}</ul>}
    {docs.filter(b => b.pages.some(p => p.status !== 'classified') || b.batch.status === 'failed').map(b => <UnprocessedUploadCard key={b.batch.batch_id} batch={b} busy={busy} onRetry={onRetry} onDeleted={onDeleted} />)}
    {reviewCount > 0 && <Card className="ds-row ds-row-between studio-queue">
      <strong>{t('Review queue','待审核')}</strong><Badge tone="warning" icon="alert">{t(`${reviewCount} pending`,`${reviewCount} 份待审核`)}</Badge>
      <a href="#/review">{t('Review','审核')}</a>
    </Card>}
    {!first && <Card className="studio-records"><div className="ds-row ds-card-header ds-row-between"><h2>{t('Recent uploads','最近上传')}</h2><a href="#/documents">{t('View all','查看全部')}</a></div><BatchTable docs={docs} search={search} recent loading={loading} onDeleted={onDeleted} /></Card>}
    {docs.length > 0 && <div className="ds-grid ds-stat-grid"><StatCard icon="document" label={t('Pages processed','已处理页数')} value={summary.pages} caption={t('Physical pages in uploaded batches','已上传文件的实际页数')} /><StatCard icon="collection" label={t('Documents detected','已识别单据')} value={summary.documents} /><StatCard icon="ledger" label={t('Transactions extracted','已提取交易')} value={summary.transactions} /></div>}
  </section>;
}
