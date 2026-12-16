import { ContextMonitor } from '../ContextMonitor';
import { displayName } from '../labels';
import { useLocale } from '../../ds/locale';
import { useEffect, useState } from 'react';
import type { Batch } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { Button, Card, Checkbox, Disclosure, EmptyState, Field, Input, Notice, PageHeader, Select, Toast } from '../../ds';
import { clampAgentConfig, loadAgentConfig, OPTIONAL_TOOLS, saveAgentConfig, type AgentConfig } from '../../lib/agentConfig';
import { extractionToolCatalog } from '../../lib/agent/tools';
import { imageLimits, PROVIDERS } from '../../lib/providers';
import { listRuns, type RunTrace } from '../../lib/db';

export interface StudioPageProps { docs: Batch[]; settings: Settings; loading?: boolean; refresh: () => Promise<void> }
const catalog = extractionToolCatalog();
export function AiAgents({ settings, loading }: StudioPageProps) {
  const { t, zh } = useLocale();
  const names = { read_text_layer: t('Read embedded text','读取内嵌文字'), crop_zoom: t('Zoom into small print','放大细小文字'), scan_codes: t('Scan barcodes','扫描条码') };
  const [config, setConfig] = useState(() => loadAgentConfig(settings.provider));
  const [runs, setRuns] = useState<RunTrace[]>([]);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [outcome, setOutcome] = useState('all');
  const [selected, setSelected] = useState<string>();
  useEffect(() => { setConfig(loadAgentConfig(settings.provider)); }, [settings.provider]);
  useEffect(() => {
    let active = true;
    listRuns().then(rows => { if (active) setRuns(rows); }).catch(e => { if (active) setError(String(e)); }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, []);
  const change = (patch: Partial<AgentConfig>) => { setConfig(clampAgentConfig({ ...config, ...patch }, settings.provider)); setSaved(''); };
  const save = (value: AgentConfig, message: string) => {
    try { setConfig(saveAgentConfig(value, settings.provider)); setSaved(message); setError(''); } catch (e) { setError(String(e)); }
  };
  const limits = imageLimits(settings.provider);
  const visible = runs.filter(run => outcome === 'all' || run.outcome === outcome);
  const detail = visible.find(run => run.id === selected);
  return <section className="ds-sheet studio-page settings-page">
    <PageHeader title={t('Extraction history','提取记录')} breadcrumb={<a href="#/settings">← {t('Settings','设置')}</a>}
      description={t('View recent runs or investigate a failed document. Default settings work without adjustment.', '查看近期处理记录，排查失败文件。通常无需修改默认设置。')} />
    {error && <Notice tone="error">{error}</Notice>}
    <Card><h2>{t('Run history','运行记录')}</h2><Field label={t('Outcome filter','按结果筛选')}><Select value={outcome} onChange={e => { setOutcome(e.target.value); setSelected(undefined); }}>{['all', 'validated', 'review_required', 'failed', 'cancelled'].map(value => <option key={value} value={value}>{zh ? value === 'cancelled' ? '已取消' : displayName(value, true) : value}</option>)}</Select></Field>
      {(pending || loading) ? <Notice>{t('Loading runs…','加载中…')}</Notice> : visible.length ? <ul>{visible.map(run => <li key={run.id}><Button onClick={() => setSelected(run.id)}>{run.filename} · {run.outcome}</Button><span> {new Date(run.started).toLocaleString()} · {run.provider}/{run.model} · {run.mode}</span></li>)}</ul> : <EmptyState title={t('No runs','暂无记录')} description={t('Completed extraction attempts appear here. Change the outcome filter to see other runs.', '完成提取后，记录会显示在这里。也可以尝试切换筛选条件。')} />}
      {detail && <section aria-label="Run details"><h3>{detail.filename}</h3><p>{detail.outcome} · {new Date(detail.started).toLocaleString()} – {new Date(detail.ended).toLocaleString()}</p><p>Segmentation windows: {detail.segmentationWindows} · Documents extracted: {detail.documentsExtracted} · Failed: {detail.documentsFailed}</p><a href={`#/doc/${encodeURIComponent(detail.batchId)}`}>{t('Open document','打开文件')}</a>{detail.error && <Notice tone="error">{detail.error}</Notice>}{detail.context && <ContextMonitor stats={detail.context} />}<ol aria-label="Step timeline">{detail.steps.map((step, i) => <li key={i}>{new Date(step.at).toLocaleTimeString()} · {step.tool} · {step.ok ? 'OK' : 'Failed'} · {step.summary}</li>)}</ol><Button onClick={() => setSelected(undefined)}>{t('Close details','关闭详情')}</Button></section>}
    </Card>
    <Card><Disclosure label={t('Advanced extraction settings','高级提取设置')}><div className="advanced-fields">
      <Field label={t('Maximum model turns','最多模型调用轮数')}><Input type="number" min={1} max={16} value={config.maxTurns} onChange={e => change({ maxTurns: Number(e.target.value) })} /></Field>
      <Field label={t('Agent loop timeout (seconds)','提取超时（秒）')}><Input type="number" min={30} max={300} value={config.timeoutSeconds} onChange={e => change({ timeoutSeconds: Number(e.target.value) })} /></Field>
      <Field label={t('Extra tool images','额外图片数量')} hint={`Shared rendering budget; provider cap ${limits.toolImages}.`}><Input type="number" min={1} max={limits.toolImages} value={config.toolImages} onChange={e => change({ toolImages: Number(e.target.value) })} /></Field>
      <Field label={t('Boundary confidence threshold','单据分组置信度阈值')}><Input type="number" min={0.5} max={0.95} step={0.05} value={config.boundaryConfidence} onChange={e => change({ boundaryConfidence: Number(e.target.value) })} /></Field>
      </div>
      {OPTIONAL_TOOLS.map(name => <Checkbox key={name} name={name} label={names[name]} checked={config.tools[name]} onChange={e => change({ tools: { ...config.tools, [name]: e.target.checked } })} />)}
      <div className="ds-row"><Button variant="primary" onClick={() => save(config, 'Agent configuration saved.')}>{t('Save agent configuration','保存高级设置')}</Button><Button onClick={() => save(clampAgentConfig(null, settings.provider), 'Agent defaults restored.')}>{t('Reset to defaults','恢复默认值')}</Button></div>
    </Disclosure>
    <Disclosure label={t('Tool catalog','工具说明')}>{catalog.map(tool => <section key={tool.name}><h3>{tool.name} · {OPTIONAL_TOOLS.includes(tool.name as typeof OPTIONAL_TOOLS[number]) && !config.tools[tool.name as typeof OPTIONAL_TOOLS[number]] ? 'Disabled' : 'Enabled'}</h3><p>{tool.description}</p><p>Image-producing operations share the {config.toolImages}-image budget. Parameter limits are shown below.</p><dl>{Object.entries(tool.parameters.properties ?? {}).map(([name, schema]) => <div key={name}><dt>{name}</dt><dd>{JSON.stringify(schema)}</dd></div>)}</dl></section>)}</Disclosure>
    <Disclosure label={t('Provider limits','服务限制')}>{PROVIDERS.map(provider => { const cap = imageLimits(provider.id); return <div key={provider.id}><h3>{provider.label}</h3><p>Images/request: {Number.isFinite(cap.requestImages) ? cap.requestImages : 'No app cap'} · Window: {cap.window} · Extraction pages: {cap.extractPages} · Tool images: {cap.toolImages}</p></div>; })}<Notice>Demo gateway: 4 images/request, 20 requests/token with automatic renewal. Reasoning items are never replayed.</Notice></Disclosure>
    </Card>
    {saved && <Toast>{saved}</Toast>}
  </section>;
}
