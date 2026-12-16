import { useLocale } from '../../ds/locale';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Batch } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { DEFAULT_MODELS, modelFor } from '../../lib/settings';
import type { ProviderId } from '../../lib/types';
import { PROVIDERS, lmOrigin, recipientFor } from '../../lib/providers';
import { deleteEvalRun, listEvalRuns, listPrivateSets, putEvalRun } from '../../lib/db';
import { Badge, Button, Card, Checkbox, Disclosure, DataTable, EmptyState, Field, Input, Notice, PageHeader, Progress, Select, StatCard } from '../../ds';
import { allCases, loadCase, loadManifest, loadRegistry, type RegistryEntry, type TestSetManifest } from '../../lib/eval/testset';
import { executeRun, newRun } from '../../lib/eval/runner';
import { readCase } from '../../lib/eval/readCase';
import { groupBy, isFinished, remaining, summarize, type EvalRun } from '../../lib/eval/run';
import { toCsv, toHtml } from '../../lib/eval/report';
import { toXlsx } from '../../lib/eval/xlsx';
import { loadPrivateCase, privateManifest, type PrivateSet } from '../../lib/eval/privateSets';
import { MyDocuments } from './MyDocuments';
import { compareRuns } from '../../lib/eval/compare';
import { costUsd, priceFor } from '../../lib/eval/pricing';
import { best, boardTitle, runLabel, leaderboards, leaderboardTable, type Board, type Entry, type Measure } from '../../lib/eval/leaderboard';
import { tableToCsv, tablesToHtml } from '../../lib/eval/report';
import { tablesToXlsx } from '../../lib/eval/xlsx';
import { APP_VERSION } from '../version';

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const label = runLabel;
const setName = (r: EvalRun, mine: PrivateSet[]) => mine.find(s => s.id === r.testset.id)?.name ?? `${r.testset.id} v${r.testset.version}`;
/** Offers the text or bytes as a download; the object URL is released right after the click. */
function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileBase = (r: EvalRun) => `evaluation-${r.testset.id}-v${r.testset.version}-${r.model.model.replace(/[^\w.-]+/g, '_')}-${new Date(r.started_at).toISOString().slice(0, 10)}`;
const usd = (n: number | null) => n === null ? '–' : n < 0.01 ? '$' + n.toFixed(4) : '$' + n.toFixed(2);
/** League table of every run on one test set version; the leader of each column among complete runs is marked. */
function Leaderboard({ board, sets }: { board: Board; sets: PrivateSet[] }) {
  const { t } = useLocale();
  const lead = (m: Measure, e: Entry, text: string) => best(board, m).has(e) ? <strong>{text} ★</strong> : text;
  const table = leaderboardTable(board);
  const base = `leaderboard-${board.testset.id}-v${board.testset.version}`;
  const name = sets.find(s => s.id === board.testset.id)?.name ?? `${board.testset.id} v${board.testset.version}`;
  return <Card><h2>{t("Model comparison ·","模型比较 ·")} {name}</h2>
    <p className="ds-muted">{t("Complete runs have","完整评估共")} {board.planned} {t("cases. ★ marks the best complete run in a column. Scores compare only within this test set version. Cost uses the price recorded with each run; – means no price was known.","例。★ 表示该列完整评估中的最佳成绩。仅可比较同版本测试集。费用按当次记录的单价计算，– 表示缺少价格。")}</p>
    <div className="ds-row"><Button onClick={() => download(`${base}.xlsx`, tablesToXlsx([table]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>{t("Export Excel","导出 Excel")}</Button><Button onClick={() => download(`${base}.html`, tablesToHtml(boardTitle(board), [table]), 'text/html')}>{t("Export HTML","导出 HTML")}</Button><Button onClick={() => download(`${base}.csv`, tableToCsv(table), 'text/csv')}>{t("Export CSV","导出 CSV")}</Button></div>
    <DataTable caption={t("Model comparison","模型比较")} rows={board.entries} rowKey={e => e.run.id} columns={[
      { key: 'm', label: t('Model','模型'), render: e => <>{e.label}{e.partial && <> <Badge>{t("partial","未完成")} {e.cases}/{board.planned}</Badge></>}</> },
      { key: 'f', label: t('Field accuracy','字段准确率'), render: e => lead('field_accuracy', e, pct(e.field_accuracy)), sortValue: e => e.field_accuracy },
      { key: 'r', label: t('Row exactness','明细行完全匹配率'), render: e => lead('row_exactness', e, pct(e.row_exactness)), sortValue: e => e.row_exactness },
      { key: 'b', label: t('Box hit rate','定位命中率'), render: e => lead('box_hit_rate', e, pct(e.box_hit_rate)), sortValue: e => e.box_hit_rate },
      { key: 'd', label: t('Documents found','识别单据数'), render: e => `${e.docs_found}/${e.docs} (${e.extra} extra)` },
      { key: 'c', label: t('Cost','费用'), render: e => lead('cost', e, usd(e.cost)), sortValue: e => e.cost ?? Infinity },
      { key: 'k', label: t('Per 1000 correct fields','每千个正确字段的费用'), render: e => lead('cost_per_1000_fields', e, usd(e.cost_per_1000_fields)), sortValue: e => e.cost_per_1000_fields ?? Infinity },
      { key: 't', label: t('Median s per case','单例耗时中位数（秒）'), render: e => lead('median_case_seconds', e, e.median_case_seconds.toFixed(1)), sortValue: e => e.median_case_seconds },
    ]} />
  </Card>;
}
const when = (t: number) => new Date(t).toLocaleString();

/** Runs the built-in test set through the app's own extraction with the model chosen in Settings, and shows the scores. */
export function EvaluationPage({ settings, docs }: { settings: Settings; docs: Batch[] }) {
  const { t } = useLocale();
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
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [modelName, setModelName] = useState(modelFor(settings, settings.provider));
  const [priceIn, setPriceIn] = useState('');
  const [priceOut, setPriceOut] = useState('');

  const refresh = useCallback(async () => { setRuns(await listEvalRuns()); setMine(await listPrivateSets()); }, []);
  const privateEntry = (s: PrivateSet): RegistryEntry => ({ id: s.id, version: 1, set_hash: s.set_hash, scorer_version: '1', cases: s.cases.length });
  useEffect(() => {
    let current = true;
    void refresh();
    loadRegistry().then(entries => {
      if (!current) return;
      setSets(entries);
      const first = entries[0];
      if (first) setSetKey(key => key || `${first.id}@${first.version}`);
    }).catch(e => { if (current) setError(String(e.message ?? e)); });
    return () => { current = false; };
  }, [refresh]);

  const own = mine.find(s => `${s.id}@1` === setKey);
  const entry = sets.find(s => `${s.id}@${s.version}` === setKey);
  useEffect(() => {
    setManifest(undefined);
    if (!entry && !own) return;
    // A slow built-in manifest must never replace a later user selection.
    let current = true;
    (own ? privateManifest(own) : loadManifest(entry!)).then(m => {
      if (!current) return;
      setManifest(m);
      setSuites(m.suites.map(s => s.id));
    }).catch(e => { if (current) setError(String(e.message ?? e)); });
    return () => { current = false; };
  }, [entry, own]);

  // The run uses the provider and model picked here; keys and the custom endpoint address come from Settings.
  const live: Settings = { ...settings, provider, models: { ...settings.models, [provider]: modelName.trim() } };
  const dateFormat = settings.dateFormat && settings.dateFormat !== 'auto' ? settings.dateFormat : undefined;
  const model = { provider, model: modelName.trim(), endpoint: provider === 'lmstudio' ? lmOrigin(settings.lmPort) + '/v1' : provider === 'custom' ? settings.baseUrls?.custom?.trim() : undefined, ...(dateFormat ? { date_format: dateFormat } : {}) };
  const missing = provider !== 'lmstudio' && provider !== 'custom' && !settings.keys[provider]?.trim() ? t(`No ${provider} key is saved. Add it in Settings.`, `请先在设置中添加 ${provider} 的密钥。`) : provider === 'custom' && !settings.baseUrls?.custom?.trim() ? t('Enter the endpoint address in Settings.','请先在设置中填写服务地址。') : '';
  const pickProvider = (p: ProviderId) => { setProvider(p); setModelName(modelFor(settings, p) || DEFAULT_MODELS[p]); };
  const picked = manifest ? allCases(manifest, suites) : [];
  const count = Math.min(picked.length, limit.trim() ? Math.max(1, Math.floor(Number(limit)) || picked.length) : picked.length);
  const busy = active !== null;

  async function drive(run: EvalRun, set: TestSetManifest, using: Settings = live) {
    setError(''); setActive({ id: run.id, current: '' }); setSelected(run.id);
    abort.current = new AbortController();
    try {
      await executeRun(run, set, {
        loadCase: async (s, info) => { if (!s.private) return loadCase(s, info); const own = mine.find(m => m.id === s.id); if (!own) throw new Error('This private test set was deleted.'); return loadPrivateCase(own, info); },
        read: (file, usage, signal) => readCase(file, using, usage, signal),
        save: async r => { await putEvalRun(r); await refresh(); },
      }, { signal: abort.current.signal, onProgress: (_r, cur) => setActive({ id: run.id, current: cur ? `${cur.suite}/${cur.case_id}` : '' }) });
    } catch (e) { setError(String((e as Error).message ?? e)); }
    abort.current = null; setActive(null); await refresh();
  }
  async function start() {
    if (!manifest || busy) return;
    const plan = picked.slice(0, count).map(c => ({ suite: c.suite, case_id: c.info.id }));
    const typed = Number(priceIn) >= 0 && Number(priceOut) >= 0 && priceIn.trim() !== '' && priceOut.trim() !== '' ? { input: Number(priceIn), output: Number(priceOut) } : undefined;
    const price = await priceFor(model.provider, model.model, typed);
    void drive(newRun(manifest, plan, model, APP_VERSION, `eval_${crypto.randomUUID()}`, Date.now(), price), manifest);
  }
  async function resume(run: EvalRun) {
    if (busy) return;
    const own = mine.find(s => s.id === run.testset.id);
    const entry = own ? privateEntry(own) : sets.find(s => s.id === run.testset.id && s.version === run.testset.version);
    if (!entry) { setError(`Test set ${run.testset.id} v${run.testset.version} is not in this version of the app.`); return; }
    try {
      const set = own ? await privateManifest(own) : await loadManifest(entry);
      if (set.set_hash !== run.testset.set_hash) throw new Error('This run was made with a different copy of the test set and cannot be resumed.');
      void drive(run, set, { ...settings, provider: run.model.provider as ProviderId, models: { ...settings.models, [run.model.provider]: run.model.model }, dateFormat: (run.model.date_format as Settings['dateFormat']) ?? 'auto' });
    } catch (e) { setError(String((e as Error).message ?? e)); }
  }
  const shown = runs.find(r => r.id === selected);
  const totals = shown ? summarize(shown.results) : null;
  const other = runs.find(r => r.id === against);
  const comparison = shown && other && shown.id !== other.id ? compareRuns(other, shown) : null;
  const byTag = shown ? Object.entries(groupBy(shown.results, r => r.tags)).sort(([a], [b]) => a.localeCompare(b)) : [];

  return <section className="studio-page ds-sheet">
    <PageHeader title={t("Evaluation","提取评估")} breadcrumb={<><a href="#/tools"> {t("More tools","更多工具")}</a> {t("/ Evaluation","/ 提取评估")}</>} description={t("Reads a built-in set of synthetic documents with the model chosen in Settings and scores the result against the known answers. Scores are only comparable within the same test set version.","用所选模型处理内置的模拟单据，并与标准答案比较。仅可比较同一版本测试集的成绩。")} />
    {error && <Notice tone="error">{error}</Notice>}
    <Card><h2>{t("New run","新建评估")}</h2>
      <div className="ds-row"><Field label={t("Provider","服务商")}><Select value={provider} onChange={e => pickProvider(e.target.value as ProviderId)} disabled={busy}>{PROVIDERS.map(p => <option key={p.id} value={p.id}>{t(p.label, p.custom ? '自定义' : p.label.replace(' (BYOK)', ''))}</option>)}</Select></Field>
        <Field label={t("Model","模型")} hint={provider === 'openrouter' ? 'Any OpenRouter model id, e.g. google/gemini-2.5-flash.' : undefined}><Input value={modelName} onChange={e => setModelName(e.target.value)} disabled={busy} /></Field></div>
      <p>{t("Pages are sent to","页面将发送至")} {recipientFor(live)}{t(". Keys and the custom endpoint address are kept in","。密钥和自定义服务地址可在此管理")} <a href="#/settings">{t("Settings","设置")}</a>.</p>
      {missing && <Notice tone="warning">{missing}</Notice>}
      <Disclosure label={t('Custom pricing (optional)','自定义价格（可选）')}>
      <div className="ds-row"><Field label={t("Price in, USD per million tokens","输入单价（美元 / 百万令牌）")} hint={t("Optional. Known models and OpenRouter models are priced automatically.","可选。已知模型和 OpenRouter 模型会自动计价。")}><Input type="number" min={0} step="any" value={priceIn} onChange={e => setPriceIn(e.target.value)} disabled={busy} /></Field>
        <Field label={t("Price out, USD per million tokens","输出单价（美元 / 百万令牌）")}><Input type="number" min={0} step="any" value={priceOut} onChange={e => setPriceOut(e.target.value)} disabled={busy} /></Field></div>
      </Disclosure>
      <Field label={t("Test set","测试集")}><Select value={setKey} onChange={e => { setManifest(undefined); setSetKey(e.target.value); }} disabled={busy}>{!setKey && <option disabled value="">{t('Choose a test set','选择测试集')}</option>}{sets.map(s => <option key={`${s.id}@${s.version}`} value={`${s.id}@${s.version}`}>{s.id} {t("v","v")}{s.version} · {s.cases} {t("cases","个样例")}</option>)}{mine.map(s => <option key={s.id} value={`${s.id}@1`}>{s.name} {t("(mine) ·","（我的）·")} {s.cases.length} {t("cases","个样例")}</option>)}</Select></Field>
      {manifest && <fieldset className="ds-field"><legend>{t("Suites","测试组")}</legend>{manifest.suites.map(s => <Checkbox key={s.id} label={`${s.id} (${s.cases.length})`} checked={suites.includes(s.id)} disabled={busy} onChange={e => setSuites(e.target.checked ? [...suites, s.id] : suites.filter(x => x !== s.id))} />)}</fieldset>}
      <Field label={t("Only the first N cases","仅运行前 N 个样例")} hint={t("Leave empty to run everything selected.","留空则运行全部所选样例。")}><Input type="number" min={1} value={limit} onChange={e => setLimit(e.target.value)} disabled={busy} /></Field>
      <div className="ds-row"><Button variant="primary" disabled={!manifest || busy || count === 0 || !!missing || !modelName.trim()} onClick={() => void start()}>{t("Start run (","开始评估（")}{count} {t("cases)","个样例）")}</Button>{busy && <Button onClick={() => abort.current?.abort()}>{t("Pause","暂停")}</Button>}</div>
      {active && <Progress label={`Running ${active.current || '…'}`} value={(runs.find(r => r.id === active.id)?.results.length ?? 0)} max={runs.find(r => r.id === active.id)?.planned.length ?? 1} />}
    </Card>
    <MyDocuments docs={docs} sets={mine} onChanged={refresh} disabled={busy} />
    <Card><h2>{t("Runs","评估记录")}</h2>
      <DataTable caption={t("Evaluation runs","评估记录")} rows={runs} rowKey={r => r.id} selectedKey={selected} onRowClick={r => setSelected(r.id)} emptyMessage={t("No runs yet.","暂无记录。")}
        columns={[
          { key: 'when', label: t('Started','开始时间'), render: r => when(r.started_at), sortValue: r => r.started_at },
          { key: 'model', label: t('Model','模型'), render: label },
          { key: 'set', label: t('Test set','测试集'), render: r => setName(r, mine) },
          { key: 'cases', label: t('Cases','样例数'), render: r => `${r.results.length}/${r.planned.length}` },
          { key: 'acc', label: t('Field accuracy','字段准确率'), render: r => pct(summarize(r.results).field_accuracy) },
          { key: 'status', label: t('Status','状态'), render: r => <Badge>{r.status}</Badge> },
          { key: 'actions', label: '', render: r => <span className="ds-row">{!isFinished(r) && r.status !== 'running' && remaining(r).length > 0 && <Button disabled={busy} onClick={e => { e.stopPropagation(); void resume(r); }}>{t("Resume","继续")}</Button>}<Button variant="danger" disabled={busy && active?.id === r.id} onClick={async e => { e.stopPropagation(); await deleteEvalRun(r.id); if (selected === r.id) setSelected(''); await refresh(); }}>{t("Delete","删除")}</Button></span> },
        ]} />
    </Card>
    {leaderboards(runs).filter(b => b.entries.length > 1).map(b => <Leaderboard key={b.key} board={b} sets={mine} />)}
    {shown && totals ? <Card><h2>{label(shown)} · {setName(shown, mine)}</h2>
      <div className="ds-row"><Button onClick={() => download(`${fileBase(shown)}.xlsx`, toXlsx(shown), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>{t("Export Excel","导出 Excel")}</Button><Button onClick={() => download(`${fileBase(shown)}.html`, toHtml(shown), 'text/html')}>{t("Export HTML","导出 HTML")}</Button><Button onClick={() => download(`${fileBase(shown)}.csv`, toCsv(shown), 'text/csv')}>{t("Export CSV","导出 CSV")}</Button><Button onClick={() => download(`${fileBase(shown)}.json`, JSON.stringify(shown, null, 1), 'application/json')}>{t("Export run (JSON, with model output for misses)","导出评估 JSON（含错误样例的模型输出）")}</Button></div>
      {shown.status === 'running' && !busy && <Notice tone="warning">{t("This run was interrupted. Resume it to finish the remaining cases.","上次评估已中断。点击继续即可完成剩余样例。")}</Notice>}
      <div className="ds-grid ds-stat-grid">
        <StatCard icon="check" label={t("Field accuracy","字段准确率")} value={pct(totals.field_accuracy)} caption={`${totals.fields_ok}/${totals.fields_total} required fields`} />
        <StatCard icon="ledger" label={t("Row exactness","明细行完全匹配率")} value={pct(totals.row_exactness)} caption={`${totals.rows_exact}/${totals.rows_expected} rows fully right`} />
        <StatCard icon="eye" label={t("Box hit rate","定位命中率")} value={pct(totals.box_hit_rate)} caption={t("field boxes on the right spot","个字段位置正确")} />
        <StatCard icon="document" label={t("Documents found","已识别单据")} value={`${totals.matched}/${totals.docs}`} caption={`${totals.extra} extra, ${totals.missed} missed`} />
        <StatCard icon="refresh" label={t("Tokens","令牌数")} value={`${totals.usage.input + totals.usage.output}`} caption={`${totals.usage.input} in · ${totals.usage.output} out · ${totals.usage.requests} requests`} />
        <StatCard icon="info" label={t("Cost","费用")} value={usd(costUsd(totals.usage, shown.price))} caption={shown.price ? `at $${shown.price.input} in / $${shown.price.output} out per million tokens` : 'no price known for this model'} />
        <StatCard icon="info" label={t("Time","耗时")} value={`${(totals.ms / 1000).toFixed(0)} s`} caption={totals.errors ? `${totals.errors} cases failed` : 'no failed cases'} />
      </div>
      <DataTable caption={t("Scores by tag","按标签查看成绩")} rows={byTag} rowKey={([k]) => k} columns={[
        { key: 'tag', label: t('Tag','标签'), render: ([k]) => k },
        { key: 'cases', label: t('Cases','样例数'), render: ([, t]) => t.cases },
        { key: 'f', label: t('Field accuracy','字段准确率'), render: ([, t]) => pct(t.field_accuracy), sortValue: ([, t]) => t.field_accuracy },
        { key: 'r', label: t('Row exactness','明细行完全匹配率'), render: ([, t]) => pct(t.row_exactness), sortValue: ([, t]) => t.row_exactness },
        { key: 'm', label: t('Docs found','识别单据数'), render: ([, t]) => `${t.matched}/${t.docs}` },
      ]} />
      <DataTable caption={t("Cases","样例")} rows={shown.results} rowKey={r => `${r.suite}/${r.case_id}`} columns={[
        { key: 'c', label: t('Case','样例'), render: r => `${r.suite}/${r.case_id}` },
        { key: 's', label: t('Result','结果'), render: r => r.status === 'error' ? <span title={r.error}>{t("Error:","错误")} {r.error}</span> : `${r.matched}/${r.truth_docs} docs` },
        { key: 'f', label: t('Fields','字段'), render: r => { const t = summarize([r]); return `${t.fields_ok}/${t.fields_total}`; } },
        { key: 'ms', label: t('Time','耗时'), render: r => `${(r.ms / 1000).toFixed(1)} s`, sortValue: r => r.ms },
      ]} />
    </Card> : runs.length === 0 && <EmptyState title={t("No evaluation yet","暂无评估结果")} description={t("Start a run to see scores here.","开始评估后，可在此查看成绩。")} />}
    {shown && <Card><h2>{t("Compare","比较")}</h2>
      <Field label={t("Compare this run with","选择另一条评估记录")}><Select value={against} onChange={e => setAgainst(e.target.value)}><option value="">{t("Choose a run…","选择评估…")}</option>{runs.filter(r => r.id !== shown.id).map(r => <option key={r.id} value={r.id}>{label(r)} · {setName(r, mine)} · {when(r.started_at)}</option>)}</Select></Field>
      {comparison && !comparison.ok && <Notice tone="warning">{comparison.reason}</Notice>}
      {comparison?.ok && <>
        <p className="ds-muted">{t("Compared on the","共同完成了")} {comparison.common} {t("cases both runs finished","个样例")}{comparison.onlyA + comparison.onlyB ? ` (${comparison.onlyA} only in ${label(other!)}, ${comparison.onlyB} only in ${label(shown)})` : ''}.</p>
        <DataTable caption={t("Run comparison","评估比较")} rows={[
          { m: 'Field accuracy', a: pct(comparison.a.field_accuracy), b: pct(comparison.b.field_accuracy) },
          { m: 'Row exactness', a: pct(comparison.a.row_exactness), b: pct(comparison.b.row_exactness) },
          { m: 'Box hit rate', a: pct(comparison.a.box_hit_rate), b: pct(comparison.b.box_hit_rate) },
          { m: 'Documents found', a: `${comparison.a.matched}/${comparison.a.docs}`, b: `${comparison.b.matched}/${comparison.b.docs}` },
          { m: 'Extra documents', a: String(comparison.a.extra), b: String(comparison.b.extra) },
          { m: 'Tokens (in + out)', a: String(comparison.a.usage.input + comparison.a.usage.output), b: String(comparison.b.usage.input + comparison.b.usage.output) },
          { m: 'Seconds', a: String(Math.round(comparison.a.ms / 1000)), b: String(Math.round(comparison.b.ms / 1000)) },
        ]} rowKey={r => r.m} columns={[
          { key: 'm', label: t('Measure','指标'), render: r => r.m },
          { key: 'a', label: label(other!), render: r => r.a },
          { key: 'b', label: label(shown), render: r => r.b },
        ]} />
        <DataTable caption={t("Cases that differ","结果不同的样例")} rows={comparison.cases.filter(c => c.change !== 'same')} rowKey={c => c.key} emptyMessage={t("No case differs.","所有结果一致。")}
          columns={[
            { key: 'k', label: t('Case','样例'), render: c => c.key },
            { key: 'a', label: label(other!), render: c => `${c.a.fields_ok}/${c.a.fields_total} fields, ${c.a.rows_exact} rows` },
            { key: 'b', label: label(shown), render: c => `${c.b.fields_ok}/${c.b.fields_total} fields, ${c.b.rows_exact} rows` },
            { key: 'c', label: t('Change','变化'), render: c => c.change === 'better' ? 'Better' : 'Worse' },
          ]} />
      </>}
    </Card>}
  </section>;
}
