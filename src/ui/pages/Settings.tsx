import { useState } from 'react';
import { PROVIDERS, diagnoseConnection, providerInfo, recipientFor, type DiagnosticStep } from '../../lib/providers';
import { clampMaxPages, DATE_FORMATS, DEFAULT_MODELS, loadSettings, saveSettings, type Settings } from '../../lib/settings';
import type { ProviderId } from '../../lib/types';
import { Button, Card, Dialog, Field, Input, PageHeader, Segmented, Select, Notice, useTheme, type Theme } from '../../ds';
import { usePreferences } from '../preferences';
import { clearLocalData } from '../storage';
import { APP_VERSION, BUILD_ID } from '../version';
import { updates, useUpdateState } from '../updates';
export function SettingsPage({ settings, onChange, migration, batchCount = 0, onCleared }: { settings: Settings; onChange: (s: Settings) => void; migration?: { migrated: number; skipped: number }; batchCount?: number; onCleared?: () => void | Promise<void> }) {
  const [s, setS] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [diagnostics, setDiagnostics] = useState<DiagnosticStep[] | 'running'>();
  const update = useUpdateState();
  const { preferences, setPreferences } = usePreferences();
  const [sidebar, setSidebar] = useState(() => { try { return localStorage.getItem('idp-studio.sidebar') ?? 'expanded'; } catch { return 'expanded'; } });
  const info = providerInfo(s.provider);
  const { theme, setTheme } = useTheme();
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setSaved(false); };
  return <section className="ds-sheet">
    <PageHeader title="Settings" breadcrumb={<><a href="#/">Home</a> / Settings</>} description="Preferences, credentials and uploads stay in this browser." />
    <Card><h2>General</h2><Field label="Maximum pages per extraction" hint="1–500; default 100. Files of more than one page are checked for several documents and split automatically (with a self-hosted or demo endpoint, files over 2 pages). Pages beyond this limit are not processed and block export."><Input type="number" min={1} max={500} value={s.maxPages} onChange={e => set({ maxPages: clampMaxPages(e.target.value) })} /></Field>
      <Field label="Date format on your documents" hint="How a date printed only in numbers, like 07/02/2026, is read. Automatic cannot tell 7 February from 2 July; choose the format your suppliers use. Dates with a month name or a leading year are always read correctly."><Select value={s.dateFormat ?? 'auto'} onChange={e => set({ dateFormat: e.target.value as Settings['dateFormat'] })}>{DATE_FORMATS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}</Select></Field>
      <Field label="Default page size"><Select value={preferences.pageSize} onChange={e => setPreferences({ ...preferences, pageSize: Number(e.target.value) })}>{[10,25,50].map(n => <option key={n} value={n}>{n}</option>)}</Select></Field>
      <Segmented label="Table density" value={preferences.density} onChange={value => setPreferences({ ...preferences, density: value as 'comfortable' | 'compact' })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} />
    </Card>
    <Card><h2>Extraction templates</h2><p>Create and manage Targeted extraction templates in Templates.</p><a href="#/templates">Manage templates</a></Card>
    <Card><h2>AI provider</h2><Segmented label="AI provider" value={s.provider} onChange={value => set({ provider: value as ProviderId })} options={PROVIDERS.map(provider => ({ value: provider.id, label: provider.label }))} /><p className="ds-muted">Pages are sent to {recipientFor(s)}.</p>
      {info.custom && <Field label="Endpoint base URL" hint="OpenAI-compatible chat completions, ending in /v1. The endpoint must allow browser (CORS) requests and image input."><Input value={s.baseUrls?.custom ?? ''} placeholder="https://your-host/v1" onChange={e => set({ baseUrls: { ...s.baseUrls, custom: e.target.value } })} /></Field>}
      {(info.needsKey || info.custom) && <Field label={`${info.label} API key${info.custom ? ' (optional)' : ''}`} hint={`Stored in this browser; sent only to ${recipientFor(s)}.`}><Input type="password" autoComplete="off" value={s.keys[s.provider as Exclude<ProviderId, 'demo'>] ?? ''} onChange={e => set({ keys: { ...s.keys, [s.provider]: e.target.value } })} /></Field>}
      <Field label="Model"><Input value={s.models[s.provider] ?? ''} placeholder={DEFAULT_MODELS[s.provider]} onChange={e => set({ models: { ...s.models, [s.provider]: e.target.value } })} /></Field>
      <Button variant="primary" onClick={() => { saveSettings(s); onChange(s); setSaved(true); }}>Save extraction settings</Button>{saved && <Notice>Saved for this session. Browser persistence is used when available.</Notice>}
      <Button disabled={diagnostics === 'running'} onClick={async () => { setDiagnostics('running'); setDiagnostics(await diagnoseConnection(s)); }}>Test connection</Button>
      {diagnostics === 'running' && <Notice>Testing connection…</Notice>}
      {Array.isArray(diagnostics) && <ul aria-label="Connection test results">{diagnostics.map(step => <li key={step.label}><strong>{step.ok ? 'OK' : 'Failed'}</strong> · {step.label}: {step.detail}</li>)}</ul>}
    </Card>
    <Card className="settings-appearance"><h2>Appearance</h2>
      <div className="settings-appearance-groups">
        <section className="settings-appearance-group"><h3>Theme</h3><Segmented label="Theme" describedBy="theme-help" value={theme} onChange={value => setTheme(value as Theme)} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]} /><p id="theme-help" className="ds-muted">Theme applies immediately and is saved in this browser when available.</p></section>
        <section className="settings-appearance-group"><h3>Default sidebar layout</h3><Segmented label="Sidebar default" describedBy="sidebar-help" value={sidebar} onChange={value => { setSidebar(value); try { localStorage.setItem('idp-studio.sidebar', value); } catch { /* Session only. */ } }} options={[{ value: 'expanded', label: 'Expanded' }, { value: 'collapsed', label: 'Collapsed' }]} /><p id="sidebar-help" className="ds-muted">Sidebar preference applies on the next app load when browser storage is available. The sidebar toggle changes the current layout.</p></section>
      </div>
    </Card>
    <Card><h2>Data &amp; Storage</h2><p>{batchCount} batches stored in this browser.</p><p>{migration ? `v1 migration: ${migration.migrated} migrated, ${migration.skipped} skipped (missing or unsupported originals). Legacy records are retained.` : 'Checking legacy records…'}</p><Button variant="danger" onClick={() => setConfirm(true)}>Clear all local data</Button>{error && <Notice tone="error">{error}</Notice>}</Card>
    <Card><h2>About &amp; updates</h2>
      <p>Version {APP_VERSION} · Build {BUILD_ID}</p>
      <p role="status" aria-live="polite" data-update-phase={update.phase}>{update.message}{update.lastChecked ? ` Last checked ${new Date(update.lastChecked).toLocaleTimeString()}.` : ''}</p>
      <div className="ds-row">
        <Button disabled={update.phase === 'checking' || update.phase === 'updating' || update.phase === 'unsupported'} loading={update.phase === 'checking'} onClick={() => void updates.check()}>Check for updates</Button>
        {(update.phase === 'available' || update.phase === 'updating') && <Button variant="primary" loading={update.phase === 'updating'} onClick={() => void updates.apply()}>Update now</Button>}
      </div>
      <a href="#/design">Design system component sheet</a></Card>
    <Dialog open={confirm} onClose={() => !clearing && setConfirm(false)} title="Clear all local data?">
      <p>This deletes all local batches, original files, legacy documents, review history, provider API keys, extraction settings, extraction templates and batch mode snapshots, theme, sidebar and table preferences from this browser. Data held by providers and unrelated browser data are not deleted.</p>
      <Button disabled={clearing} onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" disabled={clearing} onClick={async () => { setClearing(true); try { await clearLocalData(); const defaults = loadSettings(); setS(defaults); onChange(defaults); setPreferences({ pageSize: 10, density: 'comfortable' }); setTheme('light'); setSidebar('expanded'); await onCleared?.(); setConfirm(false); } catch (e) { setError(String(e)); } finally { setClearing(false); } }}>Delete all local data</Button>
    </Dialog>
  </section>;
}
