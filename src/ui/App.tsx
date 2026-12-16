import type { Session } from '../lib/localApi';
import { loadBatchMode, loadMode, loadProfiles, saveBatchMode } from '../lib/profiles';
import type { AgentStep, ExtractionProfile } from '../lib/agent/contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteBatch, getBatch, getFile, getWindowedState, listBatches, putBatch, putFile, putWindowedProgress, type WindowedState } from '../lib/db';
import { runWindowedExtraction } from '../lib/windowed';
import { putRun, type RunTrace } from '../lib/db';
import { modelFor } from '../lib/settings';
import { extractionLimits, setupProblem } from '../lib/providers';
import { pageManifest } from '../lib/pdf';
import { loadSettings, type Settings } from '../lib/settings';
import { sha256 } from '../lib/hash';
import { migrateStore } from '../lib/migrateStore';
import { buildBatch } from '../contract/build';
import { recomputeIssues } from '../contract/review';
import type { Batch, MediaType } from '../contract/types';
import { useLocale } from '../ds/locale';
import { DisplayControls } from './DisplayControls';
import { Match, type MatchSelection } from './pages/Match';
import { Jobs } from './pages/Jobs';
import { benchmarkSuiteHref, type BenchmarkSuiteId } from '../lib/benchmarkSuites';
import { Benchmarks } from './playground/ModelDashboard';
import { Playground } from './pages/Playground';
import { Tools } from './pages/Tools';
import { Demo, useDemoSession } from './pages/Demo';
import { Home } from './pages/Home';
import { SettingsPage } from './pages/Settings';
import { Documents } from './pages/Documents';
import { emptyQueueFilters, ReviewQueue } from './pages/ReviewQueue';
import { navItems, reviewRows } from './nav';
import { ContextMonitor, type ContextStats } from './ContextMonitor';
import { VersionButton } from './VersionButton';
import { AppShell, Button, Input, Notice, SearchInput, Spinner, useOnlineStatus } from '../ds';
import { PendingUpload } from './PendingUpload';
import { ComponentSheet } from '../ds/ComponentSheet';
import { UpdatePrompt } from './UpdatePrompt';
import { go, useRoute } from './useHash';
import { Workspace } from './pages/Workspace';
import { LabelStudio } from './pages/LabelStudio';
import { Templates } from './pages/Templates';
import { JsonExplorer } from './pages/JsonExplorer';
import { AiAgents } from './pages/AiAgents';
import { EvaluationPage } from './pages/EvaluationPage';
import { ValidationPage } from './pages/ValidationPage';
import { NotFound } from './pages/NotFound';

export function App() {
  const route = useRoute();
  const [apiSession,connect]=useState<Session>();
  const { zh, t } = useLocale();
  useEffect(() => { document.scrollingElement?.scrollTo?.({ top: 0, behavior: 'instant' }); }, [route]);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [docs, setDocs] = useState<Batch[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [testing, setTesting] = useState(false);
  const blockUpdate = !!busy || testing;
  const [context, setContext] = useState<ContextStats>();
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const extraction = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState('');
  const online = useOnlineStatus();
  const [offlineUpload, setOfflineUpload] = useState(false);
  useEffect(() => { if (online) setOfflineUpload(false); }, [online]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [intakePage, setIntakePage] = useState<'home' | 'documents'>('home');
  const picker = useRef<HTMLInputElement>(null);
  const activePlayground = route.name === 'playground' || route.name === 'batch-tests' || route.name === 'stress-tests' ? route.name : undefined;
  const activeSuite: BenchmarkSuiteId | undefined = route.name === 'stress-tests' ? 'stress' : route.name === 'batch-tests' ? route.suite : undefined;
  const [lastPlayground, setLastPlayground] = useState<{ name: string; suite?: BenchmarkSuiteId }>();
  const demoSession = useDemoSession();
  useEffect(() => {
    if (activePlayground) setLastPlayground({ name: activePlayground, suite: activeSuite });
    else if (route.name !== 'settings') setLastPlayground(undefined);
  }, [route.name, activePlayground, activeSuite]);
  const playground = activePlayground ? { name: activePlayground, suite: activeSuite } : route.name === 'settings' ? lastPlayground : undefined;
  const chooseUpload = (page: 'home' | 'documents') => {
    if (busy) return;
    if (pendingFiles.length) {
      document.querySelector('[aria-label="' + t('Waiting for extraction','等待提取') + '"]')?.scrollIntoView();
      return;
    }
    setIntakePage(page);
    picker.current?.click();
  };
  const [matchSelection, setMatchSelection] = useState<MatchSelection>({});
  const [queueFilters, setQueueFilters] = useState(emptyQueueFilters);
  const queue = useMemo(() => reviewRows(docs), [docs]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [migration, setMigration] = useState<{ migrated: number; skipped: number }>();
  const [current, setCurrent] = useState<Batch | null | undefined>(undefined);
  /** Id of the batch being read again with a customized template; its result is frozen until the new one finishes. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const batches = await listBatches();
    setDocs(batches);
    setCurrent(previous => previous ? batches.find(b => b.batch.batch_id === previous.batch.batch_id) ?? previous : previous);
  }, []);
  useEffect(() => {
    let live = true;
    migrateStore().then(result => { if (live) setMigration(result); return refresh(); }).catch(e => { if (live) setError(`Data migration: ${String(e.message ?? e)}`); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [refresh]);
  useEffect(() => {
    if (route.name !== 'doc') { setCurrent(undefined); return; }
    let live = true;
    setCurrent(undefined);
    getBatch(route.id).then(d => { if (live) setCurrent(d ?? null); }).catch(e => { if (live) { setCurrent(null); setError(String(e.message ?? e)); } });
    return () => { live = false; };
  }, [route]);

  /** Persist each completed window before allowing the next one to replace its snapshot. */
  const extractInto = async ({ file, info, manifest, id, createdAt, pending, profile, state }: { file: File | Blob; info: Parameters<typeof buildBatch>[0]['file']; manifest: Parameters<typeof buildBatch>[0]['pages']; id: string; createdAt: string; pending: Batch; profile?: ExtractionProfile; state?: WindowedState }) => {
    const controller = new AbortController();
    extraction.current = controller;
    let writes = Promise.resolve();
    let latest = pending;
    const trace: RunTrace = { id: crypto.randomUUID(), batchId: id, filename: info.filename, provider: settings.provider, model: modelFor(settings, settings.provider), mode: profile?.name ?? 'auto', started: Date.now(), ended: 0, segmentationWindows: 0, documentsExtracted: 0, documentsFailed: 0, steps: [], outcome: 'failed', error: '' };
    try {
      setBusy(`${info.filename}: starting extraction…`);
      setSteps([]);
      setNotice('');
      const result = await runWindowedExtraction({ batchId: id, createdAt, file: info, blob: file, profile, manifest, settings, ...state, signal: controller.signal,
        onContext: stats => { trace.context = stats; setContext(stats); },
        onStep: step => { if (trace.steps.length < 200) trace.steps.push(step); setSteps(previous => [...previous.slice(-19), step]); },
        onStatus: m => { if (manifest.length <= extractionLimits(settings).singlePassPages) setBusy(`${info.filename}: ${m}`); else if (/^(Segmenting window|Extracting document) /.test(m)) setBusy(m); },
        onProgress: progress => {
          latest = progress.batch;
          trace.segmentationWindows = progress.plan.windows.length;
          trace.documentsExtracted = progress.results.filter(r => r.output).length;
          trace.documentsFailed = progress.results.filter(r => !r.output).length;
          setBusy(progress.phase === 'segmenting' ? `Segmenting window ${progress.done}/${progress.total}` : `Extracting document ${progress.done}/${progress.total}`);
          writes = writes.then(async () => {
            await putWindowedProgress(progress.batch, { plan: progress.plan, results: progress.results });
            await refresh();
          });
        },
      });
      await writes;
      await putWindowedProgress(result.batch, { plan: result.plan, results: result.results });
      trace.segmentationWindows = result.plan.windows.length;
      trace.documentsExtracted = result.results.filter(r => r.output).length;
      trace.documentsFailed = result.results.filter(r => !r.output).length;
      trace.outcome = result.batch.batch.status === 'validated' ? 'validated' : result.batch.batch.status === 'failed' ? 'failed' : 'review_required';
      if (controller.signal.aborted) setNotice('Extraction cancelled. Finished documents are saved; remaining pages are pending. Retry extraction to continue.');
    } catch (e) {
      trace.error = String((e as Error).message);
      trace.documentsFailed = Math.max(1, trace.documentsFailed);
      await writes;
      if (controller.signal.aborted) {
        latest.batch.status = 'review_required';
        await putBatch(latest);
        setNotice('Extraction cancelled. Finished documents are saved. Retry extraction to continue.');
      } else if (latest !== pending) {
        setError(String((e as Error).message));
      } else {
        const failed = recomputeIssues({ ...pending, pages: pending.pages.map(p => ({ ...p, status: 'error' as const, unassigned_reason: 'review_pending' as const })) });
        failed.batch.status = 'failed';
        failed.issues = failed.issues.filter(i => i.rule_code !== 'EXTRACTION_FAILED' && i.rule_code !== 'PAGE_LIMIT_EXCEEDED');
        failed.issues.push({ issue_id: 'extraction_failed', scope: 'batch', target_id: id, rule_code: 'EXTRACTION_FAILED', severity: 'blocking', message: String((e as Error).message), status: 'open', waiver_review_id: null });
        await putBatch(failed);
      }
    } finally {
      extraction.current = null;
      setContext(undefined);
      trace.ended = Date.now();
      if (controller.signal.aborted) trace.outcome = 'cancelled';
      try { await putRun(trace); } catch (error) { setError(`Run history could not be saved: ${String(error)}`); }
    }
    return controller.signal.aborted;
  };

  const retry = async (batchId: string) => {
    if (navigator.onLine === false) { setOfflineUpload(true); return; }
    if (busy) return;
    setError('');
    try {
      const existing = await getBatch(batchId);
      const state = await getWindowedState(batchId);
      const source = existing?.source_files[0];
      const blob = source ? await getFile(source.file_id) : undefined;
      if (!existing || !source || !blob) throw new Error('The original file is missing from this browser. Upload it again.');
      const info = { file_id: source.file_id, filename: source.filename, media_type: source.media_type, sha256: source.sha256, size: blob.size };
      const manifest = existing.pages.map(p => ({ page_number: p.page_number, width: p.width, height: p.height }));
      const placeholder = buildBatch({ batchId, createdAt: existing.batch.created_at, file: info, pages: manifest, renderedPageCount: 1, model: null, output: { document_type: 'unknown', fields: [], line_items: [] } });
      for (const page of placeholder.pages) { page.status = 'pending'; page.regions = []; page.unassigned_reason = 'review_pending'; }
      placeholder.documents = []; placeholder.transactions = [];
      const pending = recomputeIssues(placeholder);
      pending.batch.status = 'processing';
      if (!state) await putBatch(pending);
      await refresh();
      await extractInto({ file: blob, info, manifest, id: batchId, createdAt: existing.batch.created_at, pending: state ? existing : pending, profile: loadBatchMode(batchId)?.profile, state });
      await refresh();
    } catch (e) { setError(String((e as Error).message)); }
    setBusy(null);
  };

  /**
   * Read a stored file again with a customized template. The new result is built as a separate batch and the current one is
   * only removed once the new one is complete, so a failed or cancelled run (or a closed tab) never costs the user their
   * existing result. Corrections and approvals on the old result are replaced; the confirmation says so.
   */
  const reextract = async (batchId: string, profile: ExtractionProfile) => {
    if (navigator.onLine === false) { setOfflineUpload(true); return; }
    if (busy) return;
    setError(''); setNotice('');
    let id: string | undefined;
    try {
      const old = await getBatch(batchId);
      const source = old?.source_files[0];
      const blob = source ? await getFile(source.file_id) : undefined;
      if (!old || !source || !blob) throw new Error('The original file is missing from this browser. Upload it again.');
      id = `batch_${crypto.randomUUID()}`;
      const info = { file_id: source.file_id, filename: source.filename, media_type: source.media_type, sha256: source.sha256, size: blob.size };
      const manifest = old.pages.map(p => ({ page_number: p.page_number, width: p.width, height: p.height }));
      const placeholder = buildBatch({ batchId: id, createdAt: old.batch.created_at, file: info, pages: manifest, renderedPageCount: 1, model: null, output: { document_type: 'unknown', fields: [], line_items: [] } });
      for (const page of placeholder.pages) { page.status = 'pending'; page.regions = []; page.unassigned_reason = 'review_pending'; }
      placeholder.documents = []; placeholder.transactions = [];
      const pending = recomputeIssues(placeholder);
      pending.batch.status = 'processing';
      saveBatchMode(id, { kind: 'targeted', profileId: profile.id }, structuredClone(profile));
      await putBatch(pending);
      setReplacing(batchId);
      await refresh();
      const cancelled = await extractInto({ file: blob, info, manifest, id, createdAt: old.batch.created_at, pending, profile: structuredClone(profile) });
      const fresh = await getBatch(id);
      const complete = !cancelled && !!fresh && fresh.batch.status !== 'failed' && fresh.transactions.length > 0 && fresh.pages.every(p => p.status === 'classified');
      if (complete) {
        await deleteBatch(batchId);
        await refresh();
        if (location.hash.startsWith(`#/doc/${encodeURIComponent(batchId)}`)) go(`#/doc/${encodeURIComponent(id)}`);
        setNotice(`${source.filename} was read again with “${profile.name}”. The earlier result was replaced.`);
      } else {
        await deleteBatch(id);
        await refresh();
        setNotice(cancelled ? 'Extraction cancelled. Your earlier result was kept unchanged.' : 'The new template could not be applied to the whole file. Your earlier result was kept unchanged.');
      }
    } catch (e) {
      if (id) { try { await deleteBatch(id); await refresh(); } catch { /* The earlier result is untouched either way. */ } }
      setError(`${String((e as Error).message)} Your earlier result was kept unchanged.`);
    }
    setReplacing(null);
    setBusy(null);
  };

  const process = async (files: File[], selectedProfile?: ExtractionProfile) => {
    const profile = selectedProfile ? structuredClone(selectedProfile) : undefined;
    if (navigator.onLine === false) { setOfflineUpload(true); return; }
    if (busy) return;
    if (setupProblem(settings)) { setIntakePage(route.name === 'documents' ? 'documents' : 'home'); setPendingFiles(files); return; }
    setPendingFiles([]);
    let first: string | null = null;
    setError('');
    for (const original of files) {
      const inferred = ({ pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } as Record<string, string>)[original.name.split('.').pop()?.toLowerCase() ?? ''];
      const mime = original.type || inferred;
      if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(mime)) { setError(`${original.name}: Supported types are PDF, PNG, JPG, WebP. TIFF is not supported.`); continue; }
      const file = original.type ? original : new File([original], original.name, { type: mime });
      const id = `batch_${crypto.randomUUID()}`;
      const file_id = `file_${crypto.randomUUID()}`;
      const createdAt = new Date().toISOString();
      try {
        setBusy(`${file.name}: reading all pages…`);
        const manifest = await pageManifest(file);
        const info = { file_id, filename: file.name, media_type: file.type as MediaType, sha256: await sha256(file), size: file.size };
        await putFile(file_id, file);
        const placeholder = buildBatch({ batchId: id, createdAt, file: info, pages: manifest, renderedPageCount: 1, model: null, output: { document_type: 'unknown', fields: [], line_items: [] } });
        for (const page of placeholder.pages) { page.status = 'pending'; page.regions = []; page.unassigned_reason = 'review_pending'; }
        placeholder.documents = [];
        placeholder.transactions = [];
        const pending = recomputeIssues(placeholder);
        pending.batch.status = 'processing';
        saveBatchMode(id, profile ? { kind: 'targeted', profileId: profile.id } : { kind: 'auto' }, profile);
        await putBatch(pending);
        setOfflineUpload(false);
        first ??= id;
        await refresh();
        const cancelled = await extractInto({ file, info, manifest, id, createdAt, pending, profile });
        await refresh();
        if (cancelled) break;
      } catch (e) { setError(`${file.name}: ${String((e as Error).message)}`); }
    }
    setBusy(null);
    if (first) go(`#/doc/${first}`);
  };

  let body;
  if (route.name === 'settings') body = <SettingsPage extracting={blockUpdate} settings={settings} onChange={setSettings} migration={migration} batchCount={docs.length} onCleared={async () => { connect(undefined); setMatchSelection({}); setPendingFiles([]); setQueueFilters(emptyQueueFilters); setSearch(''); setCurrent(undefined); setMigration({ migrated: 0, skipped: 0 }); await refresh(); }} />;
  else if (route.name === 'demo' || activePlayground) body = null;
  else if (route.name === 'match') body = <Match docs={docs} chosen={matchSelection} onChange={setMatchSelection} />;
  else if (route.name === 'jobs') body = <Jobs session={apiSession} connect={connect} />;
  else if (route.name === 'benchmarks') body = <Benchmarks />;
  else if (route.name === 'tools') body = <Tools />;
  else if (route.name === 'design') body = <ComponentSheet />;
  else if (route.name === 'notfound') body = <NotFound />;
  else if (route.name === 'labels') body = <LabelStudio docs={docs} settings={settings} loading={loading} refresh={refresh} />;
  else if (route.name === 'templates') body = <Templates docs={docs} settings={settings} loading={loading} refresh={refresh} />;
  else if (route.name === 'explorer') body = <JsonExplorer docs={docs} settings={settings} loading={loading} refresh={refresh} />;
  else if (route.name === 'agents') body = <AiAgents docs={docs} settings={settings} loading={loading} refresh={refresh} />;
  else if (route.name === 'evaluation') body = <EvaluationPage settings={settings} docs={docs} />;
  else if (route.name === 'validation') body = <ValidationPage docs={docs} settings={settings} loading={loading} refresh={refresh} />;
  else if (route.name === 'documents') body = <Documents onChoose={() => chooseUpload('documents')} pending={pendingFiles.length > 0 && <PendingUpload files={pendingFiles} settings={settings} busy={!!busy}
    onDiscard={() => setPendingFiles([])} onStart={() => {
      const mode = loadMode();
      void process(pendingFiles, mode.kind === 'targeted' ? loadProfiles().find(profile => profile.id === mode.profileId) : undefined);
    }} />} docs={docs} search={search} onClearSearch={() => setSearch('')} loading={loading} onDeleted={refresh} />;
  else if (route.name === 'review') body = <ReviewQueue docs={docs} rows={queue} filters={queueFilters} onChange={setQueueFilters} loading={loading} />;
  else if (route.name === 'doc') {
    if (current === undefined) body = <Spinner label={t("Loading document…","正在打开单据…")} />;
    else if (current === null) body = <Notice tone="error">{t("Document not found.","找不到该单据。")} <a href="#/documents">{t("Back to Documents","返回文件库")}</a></Notice>;
    else body = <Workspace steps={steps} key={current.batch.batch_id} doc={current} busy={busy} onRetry={() => retry(current.batch.batch_id)} onReextract={profile => void reextract(current.batch.batch_id, profile)} locked={replacing === current.batch.batch_id} transactionId={route.transactionId} onSaved={d => { setCurrent(d); void refresh(); }} />;
  } else body = <Home onChoose={() => chooseUpload('home')} reviewCount={queue.length} pendingFiles={pendingFiles} onDiscard={() => setPendingFiles([])} steps={steps} onRetry={retry} docs={docs} settings={settings} busy={busy} search={search} loading={loading} offlineUpload={offlineUpload} onFiles={process} onDeleted={refresh} />;
  return <>
    {route.name === 'demo' && <Demo route={route} session={demoSession} />}
    {route.name !== 'demo' && <AppShell compactRail={route.name === 'doc'} brand="IDP Studio" items={navItems(route.name, queue.length, zh)} search={((route.name === 'home' && docs.length > 0) || route.name === 'documents') ? <SearchInput label={t('Search','搜索')} placeholder={t('Search documents…','搜索文件…')} value={search} onChange={setSearch} /> : undefined} right={<DisplayControls />} footer={rail => <VersionButton rail={rail} busy={blockUpdate} />}>
      {(route.name === 'home' || route.name === 'documents') && <Input ref={picker} hidden aria-label={t('Choose documents', '选择单据')} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={event => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (!files.length) return;
      const valid = files.filter(file => /\.(pdf|png|jpe?g|webp)$/i.test(file.name));
      setError(valid.length === files.length ? '' : t('Choose PDF, PNG, JPG or WebP files.', '请选择 PDF、PNG、JPG 或 WebP 文件。'));
      if (valid.length) setPendingFiles(valid);
    }} />}
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      {busy && context && <ContextMonitor stats={context} />}
      {busy && <Button disabled={!extraction.current || extraction.current.signal.aborted} onClick={() => extraction.current?.abort()}>{t('Cancel extraction','取消提取')}</Button>}
      {route.name === 'settings' && pendingFiles.length > 0 && <Notice>
        {t(`${pendingFiles.length} ${pendingFiles.length === 1 ? 'file' : 'files'} waiting in this tab.`, `此标签页有 ${pendingFiles.length} 份文件等待提取。`)} <a href={intakePage === 'documents' ? '#/documents' : '#/'}>{t('Return to upload','返回上传')}</a>
      </Notice>}
      {route.name === 'settings' && playground && <Notice>{t('Your test setup is still open in this tab.', '测试设置仍保留在本标签页。')} <a href={playground.suite ? benchmarkSuiteHref(playground.suite) : '#/' + playground.name}>{t('Return to test','返回测试')}</a></Notice>}
      {playground && <div hidden={!activePlayground} className={activePlayground ? 'studio-active-playground' : undefined}><Playground onBusy={setTesting} key={playground.suite ?? playground.name}
        initialMode={playground.name === 'playground' ? 'single' : 'batch'} initialSuite={playground.suite} settings={settings} session={apiSession} connect={connect} /></div>}
      {body}
      <UpdatePrompt busy={blockUpdate} />
    </AppShell>}
  </>;
}
