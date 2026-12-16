import { useLocale } from '../../ds/locale';
import { useState } from 'react';
import { PROVIDERS, setupProblem, diagnoseConnection, providerInfo, recipientFor, type DiagnosticStep } from '../../lib/providers';
import { clampMaxPages, DATE_FORMATS, loadSettings, saveSettings, type Settings } from '../../lib/settings';
import type { ProviderId } from '../../lib/types';
import { Button, Card, Dialog, Disclosure, Field, Input, PageHeader, Segmented, Select, Notice, Tabs, useTheme, type Theme } from '../../ds';
import { ModelPicker, useModelList } from '../ModelPicker';
import { usePreferences } from '../preferences';
import { clearLocalData } from '../storage';
import { APP_VERSION, BUILD_ID } from '../version';
import { updates, useUpdateState } from '../updates';
export function SettingsPage({ extracting, settings, onChange, migration, batchCount = 0, onCleared }: { extracting?: boolean; settings: Settings; onChange: (s: Settings) => void; migration?: { migrated: number; skipped: number }; batchCount?: number; onCleared?: () => void | Promise<void> }) {
  const { t, zh, update: changeDisplay, accent, resetDisplay } = useLocale();
  const [panel, setPanel] = useState('connect');
  const [s, setS] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [diagnostics, setDiagnostics] = useState<DiagnosticStep[] | 'running'>();
  const update = useUpdateState();
  const { preferences, setPreferences } = usePreferences();
  const [sidebar, setSidebar] = useState(() => { try { return localStorage.getItem('idp-studio.sidebar') ?? 'auto'; } catch { return 'auto'; } });
  const info = providerInfo(s.provider);
  const { theme, setTheme } = useTheme();
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setSaved(false); setDiagnostics(undefined); };
  const list = useModelList(s, set);
  const local = s.provider === 'lmstudio';
  const connection = <div className="settings-stack">
    <Card className="settings-provider"><div className="settings-title"><h2>{t('AI provider','提取服务')}</h2>
        <span className="ds-muted">{s !== settings && !saved ? t('Unsaved changes','尚未保存') : setupProblem(s) ? t('Setup needed','待配置') : saved ? t('Saved','已保存') : t('Configured locally','已配置')}</span></div>
      <Segmented label={t('AI provider','提取服务')} value={s.provider} onChange={value => { list.reset(); set({ provider: value as ProviderId }); }} options={PROVIDERS.map(provider => ({ value: provider.id, label: provider.custom ? t('Custom','自定义') : provider.label.replace(' (BYOK)', '') }))} /><p className="ds-muted">{t('Pages are sent to ', '提取时页面会发送至 ')}<strong>{info.custom && !s.baseUrls?.custom ? t('your own endpoint','自定义服务') : recipientFor(s)}</strong>{t('.', '。')}</p>
      {info.custom && <Field label={t('Endpoint base URL','服务地址')} hint={t('OpenAI-compatible chat completions, ending in /v1. The endpoint must allow browser (CORS) requests and image input.', '使用兼容 OpenAI 的接口地址，以 /v1 结尾。服务需要允许浏览器跨域请求和图片输入。')}><Input value={s.baseUrls?.custom ?? ''} placeholder="https://your-host/v1" onChange={e => set({ baseUrls: { ...s.baseUrls, custom: e.target.value } })} /></Field>}
      {local && <Field label={t('Local server port','本机服务端口')} hint={t('Use a vision model with tool support. Only this computer is contacted.','请选择支持工具调用的视觉模型。仅连接本机。')}>
        <Input type="number" min={1} max={65535} placeholder="1234" value={s.lmPort ?? ''} onChange={e => set({ lmPort: Number(e.target.value) || undefined, keys: {...s.keys, lmstudio: undefined}, models: {...s.models, lmstudio: undefined}, modelInfo: {...s.modelInfo, lmstudio: undefined} })} />
      </Field>}
      {(info.needsKey || info.custom || local) && <Field label={`${info.custom ? t('Custom','自定义') : info.label.replace(' (BYOK)', '')} ${t('API key','API 密钥')}${!info.needsKey ? t(' (optional)','（可选）') : ''}`} hint={t(`Stored in this browser and sent only to ${recipientFor(s)}.`,`仅保存在此浏览器中，并只发往 ${recipientFor(s)}。`)}><Input type="password" autoComplete="off" value={s.keys[s.provider] ?? ''} onChange={e => { list.refresh(); set({ keys: { ...s.keys, [s.provider]: e.target.value } }); }} /></Field>}
      {info.needsKey && !s.keys[s.provider]?.trim() && <small>{t('Enter a key to list models and select the lowest estimated cost. No document is sent.', '输入密钥后自动获取模型，选择预估费用最低的一款。此时不会发送单据。')}</small>}
      <ModelPicker key={s.provider} s={s} list={list} update={set} />
      <Disclosure label={t('Extraction options','提取选项')}>
      <Field label={t('Maximum pages per extraction','每次最多提取页数')} hint={t('1–500 pages. Unprocessed pages block export.', '1–500 页。存在未处理页面时无法导出。')}><Input type="number" min={1} max={500} value={s.maxPages} onChange={e => set({ maxPages: clampMaxPages(e.target.value) })} /></Field>
      <Field label={t('Date format on your documents','单据日期格式')} hint={t('Choose the date order used on your documents.', '请选择单据使用的日期顺序。')}><Select value={s.dateFormat ?? 'auto'} onChange={e => set({ dateFormat: e.target.value as Settings['dateFormat'] })}>{DATE_FORMATS.map(f => <option key={f.value} value={f.value}>{t(f.label, { auto: '自动判断', dmy: '日 / 月 / 年', mdy: '月 / 日 / 年' }[f.value])}</option>)}</Select></Field>
      </Disclosure>
      <div className="ds-row">
      <Button variant="primary" disabled={list.status === 'loading' || list.needsSelection || (local && !!setupProblem(s))} onClick={() => { saveSettings(s); onChange(s); setSaved(true); }}>{t('Save extraction settings','保存提取设置')}</Button>{saved && <Notice>{t('Saved for this session. Browser persistence is used when available.','设置已保存。浏览器允许时将在下次打开时生效。')}</Notice>}
      <Button disabled={diagnostics === 'running' || !!setupProblem(s)} onClick={async () => { setDiagnostics('running'); setDiagnostics(await diagnoseConnection(s)); }}>{t('Test connection','测试连接')}</Button>
      </div>
      {diagnostics === 'running' && <Notice>{t('Testing connection…','正在测试连接…')}</Notice>}
      {Array.isArray(diagnostics) && <ul aria-label={t('Connection test results','连接测试结果')}>{diagnostics.map(step => <li key={step.label}><strong>{step.ok ? t('OK','正常') : t('Failed','失败')}</strong> · {step.label}: {step.detail}</li>)}</ul>}
    </Card>
    <Card className="settings-links">
      <a href="#/ai-agents">{t('Extraction history','提取记录')} →</a>
      <a href="#/templates">{t('Manage templates','管理模板')} →</a>
      <a href="#/design">{t('Design system component sheet','设计系统与组件')} →</a>
    </Card>
  </div>;
  const appearance = (
    <Card className="settings-appearance"><h2>{t('Appearance','外观')}</h2>
      <div className="settings-appearance-groups">
        <section className="settings-appearance-group"><h3>{t('Language','语言')}</h3>
          <Segmented label={t('Language','语言')} value={zh ? 'zh' : 'en'} onChange={value => changeDisplay({ zh: value === 'zh' })} options={[{ value: 'en', label: 'English' }, { value: 'zh', label: '简体中文' }]} />
        </section>
        <section className="settings-appearance-group"><h3>{t('Accent colour','主题色')}</h3>
          <Segmented label={t('Accent colour','主题色')} value={accent} onChange={value => changeDisplay({ accent: value as typeof accent })} options={[{ value: 'blue', label: t('Blue','蓝色') }, { value: 'teal', label: t('Teal','青绿') }, { value: 'violet', label: t('Violet','紫色') }]} />
        </section>
        <section className="settings-appearance-group"><h3>{t('Theme','主题')}</h3><Segmented label={t('Theme','主题')} describedBy="theme-help" value={theme} onChange={value => setTheme(value as Theme)} options={[{ value: 'light', label: t('Light','浅色') }, { value: 'dark', label: t('Dark','深色') }, { value: 'system', label: t('System','跟随系统') }]} /><p id="theme-help" className="ds-muted">{t('Theme applies immediately and is saved in this browser when available.','主题会立即生效，并在浏览器允许时保存。')}</p></section>
        <section className="settings-appearance-group"><h3>{t('Default sidebar layout','默认侧栏布局')}</h3><Segmented label={t('Sidebar default','默认侧栏布局')} describedBy="sidebar-help" value={sidebar} onChange={value => { setSidebar(value); try { if (value === 'auto') localStorage.removeItem('idp-studio.sidebar'); else localStorage.setItem('idp-studio.sidebar', value); } catch { /* Session only. */ } }} options={[{ value: 'auto', label: t('Automatic','自动') }, { value: 'expanded', label: t('Expanded','展开') }, { value: 'collapsed', label: t('Collapsed','收起') }]} /><p id="sidebar-help" className="ds-muted">{t('Automatic uses the icon rail for document review and expands the sidebar elsewhere. This setting applies on the next app load. The sidebar toggle saves a new preference immediately.','默认布局将在下次加载时生效。侧栏按钮可立即调整布局。')}</p></section>
        <section className="settings-appearance-group"><h3>{t('Document lists','单据列表')}</h3>
      <Field label={t('Default page size','每页记录数')}><Select value={preferences.pageSize} onChange={e => setPreferences({ ...preferences, pageSize: Number(e.target.value) })}>{[10,25,50].map(n => <option key={n} value={n}>{n}</option>)}</Select></Field>
      <Segmented label={t('Table density','表格密度')} value={preferences.density} onChange={value => setPreferences({ ...preferences, density: value as 'comfortable' | 'compact' })} options={[{ value: 'comfortable', label: t('Comfortable','舒适') }, { value: 'compact', label: t('Compact','紧凑') }]} />
        </section>
      </div>
    </Card>
  );
  const storage = <div className="settings-stack">
    <Card>
    <Disclosure label={t('Data & storage','数据与存储')}><p>{t(`${batchCount} batches stored in this browser.`, `此浏览器保存了 ${batchCount} 个批次。`)}</p><p>{migration ? t(`v1 migration: ${migration.migrated} migrated, ${migration.skipped} skipped (missing or unsupported originals). Legacy records are retained.`, `旧版数据已保留。已迁移 ${migration.migrated} 个，跳过 ${migration.skipped} 个（缺少原件或格式不受支持）。`) : t('Checking legacy records…','正在检查旧版数据…')}</p><Button variant="danger" onClick={() => setConfirm(true)}>{t('Clear all local data','清除所有本地数据')}</Button>{error && <Notice tone="error">{error}</Notice>}</Disclosure>
    </Card>
    <Card><h2>{t('About & updates','关于与更新')}</h2>
      <p>{t('Version','版本')} {APP_VERSION} · {t('Build','构建')} {BUILD_ID}</p>
      <p role="status" aria-live="polite" data-update-phase={update.phase}>{t(update.message, { starting:'正在启动…', ready:'已是当前已知的最新版本。', checking:'正在检查更新…', available:'新版本已就绪。', updating:'正在更新…', failed:'检查或安装更新失败，请重试。', unsupported:'此浏览器不支持自动更新。' }[update.phase])}{update.lastChecked ? t(` Last checked ${new Date(update.lastChecked).toLocaleTimeString()}.`, ` 上次检查 ${new Date(update.lastChecked).toLocaleTimeString()}。`) : ''}{update.target && update.phase === 'available' && ' · v' + update.target}</p>
      <div className="ds-row">
        <Button disabled={update.phase === 'checking' || update.phase === 'updating' || update.phase === 'unsupported'} loading={update.phase === 'checking'} onClick={() => void updates.check()}>{t('Check for updates','检查更新')}</Button>
        {(update.phase === 'available' || update.phase === 'updating') && <Button variant="primary" disabled={extracting} loading={update.phase === 'updating'} onClick={() => void updates.apply()}>{t('Update now','立即更新')}</Button>}
      </div>
    </Card>
  </div>;
  return <section className="ds-sheet studio-page settings-page">
    <PageHeader title={t('Settings','设置')} description={t('Try the sample workspace without a key. Connect a provider to process your files.', '体验示例无需密钥。处理自己的文件时，再连接提取服务。')} />
    <Tabs label={t('Settings','设置')} value={panel} onChange={setPanel} items={[
      { id: 'connect', label: t('Connection','提取服务'), content: connection },
      { id: 'appearance', label: t('Display','外观'), content: appearance },
      { id: 'storage', label: t('Data & app','数据与应用'), content: storage },
    ]} />
    <Dialog open={confirm} onClose={() => !clearing && setConfirm(false)} title={t('Clear all local data?', '清除所有本地数据？')}>
      <p>{t('This deletes all local batches, original files, legacy documents, review history, provider API keys, extraction settings, extraction templates and batch mode snapshots, display, sidebar and table preferences from this browser. Data held by providers and unrelated browser data are not deleted.', '将从此浏览器删除所有本地批次、原件、旧版文件、审核记录、服务商 API 密钥、提取设置、模板、批次模式快照及显示、侧栏和表格偏好。服务商保留的数据和其他浏览器数据不受影响。')}</p>
      <Button disabled={clearing} onClick={() => setConfirm(false)}>{t('Cancel','取消')}</Button><Button variant="danger" disabled={clearing} onClick={async () => { setClearing(true); try { await clearLocalData(); const defaults = loadSettings(); setS(defaults); setSaved(false); setDiagnostics(undefined); onChange(defaults); setPreferences({ pageSize: 10, density: 'comfortable' }); setTheme('light'); resetDisplay(); setSidebar('expanded'); await onCleared?.(); setConfirm(false); } catch (e) { setError(String(e)); } finally { setClearing(false); } }}>{t('Delete all local data','删除所有本地数据')}</Button>
    </Dialog>
  </section>;
}
