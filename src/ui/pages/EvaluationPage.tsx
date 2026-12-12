import { useCallback, useEffect, useRef, useState } from 'react';
import type { Batch } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { modelFor } from '../../lib/settings';
import { recipientFor } from '../../lib/providers';
import { deleteEvalRun, listEvalRuns, listPrivateSets, putEvalRun } from '../../lib/db';
import { Badge, Button, Card, Checkbox, DataTable, EmptyState, Field, Input, Notice, PageHeader, Progress, Select, StatCard } from '../../ds';
import { allCases, loadCase, loadManifest, loadRegistry, type RegistryEntry, type TestSetManifest } from '../../lib/eval/testset';
import { executeRun, newRun } from '../../lib/eval/runner';
import { readCase } from '../../lib/eval/readCase';
import { groupBy, isFinished, remaining, summarize, type EvalRun } from '../../lib/eval/run';
import { toCsv, toHtml } from '../../lib/eval/report';
import { toXlsx } from '../../lib/eval/xlsx';
import { loadPrivateCase, privateManifest, type PrivateSet } from '../../lib/eval/privateSets';
import { MyDocuments } from './MyDocuments';
import { compareRuns } from '../../lib/eval/compare';
import { APP_VERSION } from '../version';

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const label = (r: EvalRun) => `${r.model.provider} · ${r.model.model}`;
const setName = (r: EvalRun, mine: PrivateSet[]) => mine.find(s => s.id === r.testset.id)?.name ?? `${r.testset.id} v${r.testset.version}`;
/** Offers the text or bytes as a download; the object URL is released right after the click. */
function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileBase = (r: EvalRun) => `evaluation-${r.testset.id}-v${r.testset.version}-${r.model.model.replace(/[^\w.-]+/g, '_')}-${new Date(r.started_at).toISOString().slice(0, 10)}`;
const when = (t: number) => new Date(t).toLocaleString();

/** Runs the built-in test set through the app's own extraction with the model chosen in Settings, and shows the scores. */
export function EvaluationPage({ settings, docs }: { settings: Settings; docs: Batch[] }) {
  const [sets, setSets] = useState<RegistryEntry[]>([]);
  const [setKey, setSetKey] = useState('');
  const [manifest, setManifest] = useState<TestSetManifest>();
  const [suites, setSuites] = useState<string[]>([]);
  const [limit, setLimit] = useState('');
  const [mine, setMine] = useState<PrivateSet[]>([]);
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [selected, setSelected] = useState('');
  const [against, setAgainst] = useState('');
  const [active, setActive] = useState<{ id: string; current: string } | null>(null);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => { setRuns(await listEvalRuns()); setMine(await listPrivateSets()); }, []);
  const privateEntry = (s: PrivateSet): RegistryEntry => ({ id: s.id, version: 1, set_hash: s.set_hash, scorer_version: '1', cases: s.cases.length });
  useEffect(() => { void refresh(); loadRegistry().then(r => { setSets(r); if (r[0]) setSetKey(`${r[0].id}@${r[0].version}`); }).catch(e => setError(String(e.message ?? e))); }, [refresh]);
  useEffect(() => {
    const own = mine.find(s => `${s.id}@1` === setKey);
    const entry = sets.find(s => `${s.id}@${s.version}` === setKey);
    if (!entry && !own) return;
    setManifest(undefined);
    (own ? privateManifest(own) : loadManifest(entry!)).then(m => { setManifest(m); setSuites(m.suites.map(s => s.id)); }).catch(e => setError(String(e.message ?? e)));
  }, [sets, mine, setKey]);

  const model = { provider: settings.provider, model: modelFor(settings, settings.provider), endpoint: settings.provider === 'custom' ? settings.baseUrls?.custom?.trim() : undefined };
  const picked = manifest ? allCases(manifest, suites) : [];
  const count = Math.min(picked.length, limit.trim() ? Math.max(1, Math.floor(Number(limit)) || picked.length) : picked.length);
  const busy = active !== null;

  async function drive(run: EvalRun, set: TestSetManifest) {
    setError(''); setActive({ id: run.id, current: '' }); setSelected(run.id);
    abort.current = new AbortController();
    const live = { ...settings };
    try {
      await executeRun(run, set, {
        loadCase: async (s, info) => { if (!s.private) return loadCase(s, info); const own = mine.find(m => m.id === s.id); if (!own) throw new Error('This private test set was deleted.'); return loadPrivateCase(own, info); },
        read: (file, usage, signal) => readCase(file, live, usage, signal),
        save: async r => { await putEvalRun(r); await refresh(); },
      }, { signal: abort.current.signal, onProgress: (_r, cur) => setActive({ id: run.id, current: cur ? `${cur.suite}/${cur.case_id}` : '' }) });
    } catch (e) { setError(String((e as Error).message ?? e)); }
    abort.current = null; setActive(null); await refresh();
  }
  function start() {
    if (!manifest || busy) return;
    const plan = picked.slice(0, count).map(c => ({ suite: c.suite, case_id: c.info.id }));
    void drive(newRun(manifest, plan, model, APP_VERSION, `eval_${crypto.randomUUID()}`), manifest);
  }
  async function resume(run: EvalRun) {
    if (busy) return;
    const own = mine.find(s => s.id === run.testset.id);
    const entry = own ? privateEntry(own) : sets.find(s => s.id === run.testset.id && s.version === run.testset.version);
    if (!entry) { setError(`Test set ${run.testset.id} v${run.testset.version} is not in this version of the app.`); return; }
    try {
      const set = own ? await privateManifest(own) : await loadManifest(entry);
      if (set.set_hash !== run.testset.set_hash) throw new Error('This run was made with a different copy of the test set and cannot be resumed.');
      void drive(run, set);
    } catch (e) { setError(String((e as Error).message ?? e)); }
  }
  const shown = runs.find(r => r.id === selected);
  const totals = shown ? summarize(shown.results) : null;
  const other = runs.find(r => r.id === against);
  const comparison = shown && other && shown.id !== other.id ? compareRuns(other, shown) : null;
  const byTag = shown ? Object.entries(groupBy(shown.results, r => r.tags)).sort(([a], [b]) => a.localeCompare(b)) : [];

  return <section className="ds-sheet">
    <PageHeader title="Evaluation" breadcrumb={<><a href="#/">Home</a> / Evaluation</>} description="Reads a built-in set of synthetic documents with the model chosen in Settings and scores the result against the known answers. Scores are only comparable within the same test set version." />
    {error && <Notice tone="error">{error}</Notice>}
    <Card><h2>New run</h2>
      <p>Model: <strong>{model.provider} · {model.model || '(not set)'}</strong>. Pages are sent to {recipientFor(settings)}. <a href="#/settings">Change in Settings</a></p>
      {settings.provider === 'demo' && <Notice tone="warning">The demo endpoint has a small shared quota. Use your own key for a full run.</Notice>}
      <Field label="Test set"><Select value={setKey} onChange={e => setSetKey(e.target.value)} disabled={busy}>{sets.map(s => <option key={`${s.id}@${s.version}`} value={`${s.id}@${s.version}`}>{s.id} v{s.version} · {s.cases} cases</option>)}{mine.map(s => <option key={s.id} value={`${s.id}@1`}>{s.name} (mine) · {s.cases.length} cases</option>)}</Select></Field>
      {manifest && <fieldset className="ds-field"><legend>Suites</legend>{manifest.suites.map(s => <Checkbox key={s.id} label={`${s.id} (${s.cases.length})`} checked={suites.includes(s.id)} disabled={busy} onChange={e => setSuites(e.target.checked ? [...suites, s.id] : suites.filter(x => x !== s.id))} />)}</fieldset>}
      <Field label="Only the first N cases" hint="Leave empty to run everything selected."><Input type="number" min={1} value={limit} onChange={e => setLimit(e.target.value)} disabled={busy} /></Field>
      <div className="ds-row"><Button variant="primary" disabled={!manifest || busy || count === 0} onClick={start}>Start run ({count} cases)</Button>{busy && <Button onClick={() => abort.current?.abort()}>Pause</Button>}</div>
      {active && <Progress label={`Running ${active.current || '…'}`} value={(runs.find(r => r.id === active.id)?.results.length ?? 0)} max={runs.find(r => r.id === active.id)?.planned.length ?? 1} />}
    </Card>
    <MyDocuments docs={docs} sets={mine} onChanged={refresh} disabled={busy} />
    <Card><h2>Runs</h2>
      <DataTable caption="Evaluation runs" rows={runs} rowKey={r => r.id} selectedKey={selected} onRowClick={r => setSelected(r.id)} emptyMessage="No runs yet."
        columns={[
          { key: 'when', label: 'Started', render: r => when(r.started_at), sortValue: r => r.started_at },
          { key: 'model', label: 'Model', render: label },
          { key: 'set', label: 'Test set', render: r => setName(r, mine) },
          { key: 'cases', label: 'Cases', render: r => `${r.results.length}/${r.planned.length}` },
          { key: 'acc', label: 'Field accuracy', render: r => pct(summarize(r.results).field_accuracy) },
          { key: 'status', label: 'Status', render: r => <Badge>{r.status}</Badge> },
          { key: 'actions', label: '', render: r => <span className="ds-row">{!isFinished(r) && r.status !== 'running' && remaining(r).length > 0 && <Button disabled={busy} onClick={e => { e.stopPropagation(); void resume(r); }}>Resume</Button>}<Button variant="danger" disabled={busy && active?.id === r.id} onClick={async e => { e.stopPropagation(); await deleteEvalRun(r.id); if (selected === r.id) setSelected(''); await refresh(); }}>Delete</Button></span> },
        ]} />
    </Card>
    {shown && totals ? <Card><h2>{label(shown)} · {setName(shown, mine)}</h2>
      <div className="ds-row"><Button onClick={() => download(`${fileBase(shown)}.xlsx`, toXlsx(shown), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>Export Excel</Button><Button onClick={() => download(`${fileBase(shown)}.html`, toHtml(shown), 'text/html')}>Export HTML</Button><Button onClick={() => download(`${fileBase(shown)}.csv`, toCsv(shown), 'text/csv')}>Export CSV</Button></div>
      {shown.status === 'running' && !busy && <Notice tone="warning">This run was interrupted. Resume it to finish the remaining cases.</Notice>}
      <div className="ds-grid ds-stat-grid">
        <StatCard icon="check" label="Field accuracy" value={pct(totals.field_accuracy)} caption={`${totals.fields_ok}/${totals.fields_total} required fields`} />
        <StatCard icon="ledger" label="Row exactness" value={pct(totals.row_exactness)} caption={`${totals.rows_exact}/${totals.rows_expected} rows fully right`} />
        <StatCard icon="eye" label="Box hit rate" value={pct(totals.box_hit_rate)} caption="field boxes on the right spot" />
        <StatCard icon="document" label="Documents found" value={`${totals.matched}/${totals.docs}`} caption={`${totals.extra} extra, ${totals.missed} missed`} />
        <StatCard icon="refresh" label="Tokens" value={`${totals.usage.input + totals.usage.output}`} caption={`${totals.usage.input} in · ${totals.usage.output} out · ${totals.usage.requests} requests`} />
        <StatCard icon="info" label="Time" value={`${(totals.ms / 1000).toFixed(0)} s`} caption={totals.errors ? `${totals.errors} cases failed` : 'no failed cases'} />
      </div>
      <DataTable caption="Scores by tag" rows={byTag} rowKey={([k]) => k} columns={[
        { key: 'tag', label: 'Tag', render: ([k]) => k },
        { key: 'cases', label: 'Cases', render: ([, t]) => t.cases },
        { key: 'f', label: 'Field accuracy', render: ([, t]) => pct(t.field_accuracy), sortValue: ([, t]) => t.field_accuracy },
        { key: 'r', label: 'Row exactness', render: ([, t]) => pct(t.row_exactness), sortValue: ([, t]) => t.row_exactness },
        { key: 'm', label: 'Docs found', render: ([, t]) => `${t.matched}/${t.docs}` },
      ]} />
      <DataTable caption="Cases" rows={shown.results} rowKey={r => `${r.suite}/${r.case_id}`} columns={[
        { key: 'c', label: 'Case', render: r => `${r.suite}/${r.case_id}` },
        { key: 's', label: 'Result', render: r => r.status === 'error' ? <span title={r.error}>Error: {r.error}</span> : `${r.matched}/${r.truth_docs} docs` },
        { key: 'f', label: 'Fields', render: r => { const t = summarize([r]); return `${t.fields_ok}/${t.fields_total}`; } },
        { key: 'ms', label: 'Time', render: r => `${(r.ms / 1000).toFixed(1)} s`, sortValue: r => r.ms },
      ]} />
    </Card> : runs.length === 0 && <EmptyState title="No evaluation yet" description="Start a run to see scores here." />}
    {shown && <Card><h2>Compare</h2>
      <Field label="Compare this run with"><Select value={against} onChange={e => setAgainst(e.target.value)}><option value="">Choose a run…</option>{runs.filter(r => r.id !== shown.id).map(r => <option key={r.id} value={r.id}>{label(r)} · {setName(r, mine)} · {when(r.started_at)}</option>)}</Select></Field>
      {comparison && !comparison.ok && <Notice tone="warning">{comparison.reason}</Notice>}
      {comparison?.ok && <>
        <p className="ds-muted">Compared on the {comparison.common} cases both runs finished{comparison.onlyA + comparison.onlyB ? ` (${comparison.onlyA} only in ${label(other!)}, ${comparison.onlyB} only in ${label(shown)})` : ''}.</p>
        <DataTable caption="Run comparison" rows={[
          { m: 'Field accuracy', a: pct(comparison.a.field_accuracy), b: pct(comparison.b.field_accuracy) },
          { m: 'Row exactness', a: pct(comparison.a.row_exactness), b: pct(comparison.b.row_exactness) },
          { m: 'Box hit rate', a: pct(comparison.a.box_hit_rate), b: pct(comparison.b.box_hit_rate) },
          { m: 'Documents found', a: `${comparison.a.matched}/${comparison.a.docs}`, b: `${comparison.b.matched}/${comparison.b.docs}` },
          { m: 'Extra documents', a: String(comparison.a.extra), b: String(comparison.b.extra) },
          { m: 'Tokens (in + out)', a: String(comparison.a.usage.input + comparison.a.usage.output), b: String(comparison.b.usage.input + comparison.b.usage.output) },
          { m: 'Seconds', a: String(Math.round(comparison.a.ms / 1000)), b: String(Math.round(comparison.b.ms / 1000)) },
        ]} rowKey={r => r.m} columns={[
          { key: 'm', label: 'Measure', render: r => r.m },
          { key: 'a', label: label(other!), render: r => r.a },
          { key: 'b', label: label(shown), render: r => r.b },
        ]} />
        <DataTable caption="Cases that differ" rows={comparison.cases.filter(c => c.change !== 'same')} rowKey={c => c.key} emptyMessage="No case differs."
          columns={[
            { key: 'k', label: 'Case', render: c => c.key },
            { key: 'a', label: label(other!), render: c => `${c.a.fields_ok}/${c.a.fields_total} fields, ${c.a.rows_exact} rows` },
            { key: 'b', label: label(shown), render: c => `${c.b.fields_ok}/${c.b.fields_total} fields, ${c.b.rows_exact} rows` },
            { key: 'c', label: 'Change', render: c => c.change === 'better' ? 'Better' : 'Worse' },
          ]} />
      </>}
    </Card>}
  </section>;
}
