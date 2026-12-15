import { useLocale } from '../../ds/locale';
import { IssueDecisionDialog } from '../IssueDecisionDialog';
import { useState } from 'react';
import type { Batch, Issue } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { Button, DataTable, Disclosure, Field, Input, Notice, PageHeader, Select, StatusPill } from '../../ds';
import { RULE_CATALOG, ruleCatalogEntry } from '../../contract/ruleCatalog';
import { refreshIssues } from '../../contract/rules';
import { validateBatch, exportEligibleTransactions } from '../../contract/validate';
import { waiveIssue, reopenIssue } from '../../contract/review';
import { putBatch } from '../../lib/db';
import { workspaceHref } from '../nav';
import { ruleName, displayName, ruleGuidance } from '../labels';

export interface StudioPageProps { docs: Batch[]; settings: Settings; loading?: boolean; refresh: () => Promise<void> }
const severities = ['blocking', 'error', 'warning', 'info'] as const;
function issueHref(batch: Batch, issue: Issue) {
  const transaction = batch.transactions.find(tx => tx.transaction_id === issue.target_id || tx.document_id === issue.target_id || batch.evidence.some(ev => ev.evidence_id === issue.target_id && ev.transaction_id === tx.transaction_id) || batch.documents.some(doc => doc.document_id === tx.document_id && doc.page_refs.some(p => p.file_id === issue.target_id || `${p.file_id}:${p.page_number}` === issue.target_id)));
  return workspaceHref(batch, transaction?.transaction_id);
}
export function ValidationPage({ docs, loading, refresh }: StudioPageProps) {
  const { t, zh } = useLocale();
  const issueTitle = (code: string) => ruleName(code, zh);
  const readable = (key: string) => displayName(key, zh);
  const [severity, setSeverity] = useState('');
  const [rule, setRule] = useState('');
  const [batchId, setBatchId] = useState('');
  const [status, setStatus] = useState('open');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(RULE_CATALOG[0].code);
  const [decision, setDecision] = useState<{ batch: Batch; issue: Issue }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const all = docs.flatMap(batch => batch.issues.map(issue => ({ batch, issue })));
  const rows = all.filter(({ batch, issue }) => (!severity || issue.severity === severity) && (!rule || issue.rule_code === rule) && (!batchId || batch.batch.batch_id === batchId) && (!status || issue.status === status));
  const counts = (s: string) => all.filter(({ issue }) => issue.status === s).length;
  const groups = [...new Set(all.map(r => r.issue.rule_code))].map(code => ({ code, count: all.filter(r => r.issue.rule_code === code && r.issue.status === 'open').length, batches: docs.filter(b => b.issues.some(i => i.rule_code === code && i.status === 'open')) })).filter(g => g.count).sort((a, b) => b.count - a.count);
  const eligible = docs.reduce((n, b) => n + (validateBatch(b).ok ? exportEligibleTransactions(b).length : 0), 0);
  const total = docs.reduce((n, b) => n + b.transactions.length, 0);
  const reasons = new Map<string, number>();
  for (const { issue } of all) if (issue.status === 'open' && issue.severity === 'blocking') reasons.set(issue.rule_code, (reasons.get(issue.rule_code) ?? 0) + 1);
  for (const batch of docs) for (const entry of validateBatch(batch).errors) reasons.set(entry.code, (reasons.get(entry.code) ?? 0) + 1);
  const topReasons = [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const detail = ruleCatalogEntry(selected)!;
  async function revalidate(batches: Batch[]) {
    setBusy(true); setError(''); setResult('');
    try {
      const messages: string[] = [];
      for (const batch of batches) {
        const before = batch.issues.filter(i => i.status === 'open').length;
        const next = refreshIssues(structuredClone(batch));
        const validation = validateBatch(next);
        await putBatch(next);
        messages.push(`${batch.batch.batch_id}: ${before} → ${next.issues.filter(i => i.status === 'open').length} open; ${validation.errors.length} integrity errors`);
      }
      await refresh(); setResult(messages.join('; '));
    } catch (e) { setError(String(e)); await refresh(); } finally { setBusy(false); }
  }
  async function saveDecision(reason: string) {
    if (!decision) return;
    setBusy(true); setError('');
    try {
      const next = (decision.issue.status === 'waived' ? reopenIssue : waiveIssue)(decision.batch, decision.issue.issue_id, reason);
      await putBatch(next); await refresh(); setDecision(undefined);
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }
  return <section className="studio-page ds-sheet ds-validation"><PageHeader title={t("Validation","数据校验")} breadcrumb={<><a href="#/tools"> {t("More tools","更多工具")}</a> {t("/ Validation","/ 数据校验")}</>} description={t("Issues and export readiness across all stored batches.","查看各批次待解决的问题，确认哪些交易可以导出。")} />
    {loading && <Notice tone="info">{t("Loading stored batches…","正在加载本地批次…")}</Notice>}
    {!loading && !docs.length && <Notice tone="info">{t("No stored batches. Upload documents to inspect validation issues.","暂无批次。上传文件后可查看校验问题。")}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}{result && <Notice tone="info">{result}</Notice>}
    {!!docs.length && <div className="ds-row" aria-label={t("Issue counters","问题统计")}>{severities.map(s => <p key={s}>{t(`Open ${s}`, `待处理 · ${readable(s)}`)}: <strong>{all.filter(r => r.issue.status === 'open' && r.issue.severity === s).length}</strong></p>)}<p>{t("Waived:","已豁免")} <strong>{counts('waived')}</strong></p><p>{t("Resolved:","已解决")} <strong>{counts('resolved')}</strong></p></div>}
    <h2>{t("Export eligibility","导出资格")}</h2><p>{eligible} {t("eligible ·","笔可导出 ·")} {total - eligible} {t("blocked transactions","笔交易暂不能导出")}</p>
    {!!docs.length && <p>{t("Top blocking reasons:","主要阻塞原因")} {topReasons.map(([code, count]) => `${issueTitle(code)} (${count})`).join('; ') || (total > eligible ? t('Transaction status or unconfirmed document boundary','交易状态或单据分界尚未确认') : t('None','无'))}</p>}
    <Button disabled={busy || loading || !docs.length} onClick={() => void revalidate(docs)}>{t("Revalidate all","全部重新校验")}</Button>
    {!!docs.length && <><DataTable caption={t("Batches","批次列表")} loading={loading} rows={docs} rowKey={b => b.batch.batch_id} columns={[
      { key: 'batch', label: t('Batch','批次'), render: b => <a href={workspaceHref(b)}>{b.source_files[0]?.filename ?? b.batch.batch_id}</a> },
      { key: 'validation', label: t('Integrity','完整性'), render: b => validateBatch(b).errors.map(e => `${e.code}: ${e.message}`).join('; ') || t('Valid','有效') },
      { key: 'action', label: t('Action','操作'), render: b => <Button disabled={busy || loading} onClick={() => void revalidate([b])}>{t("Revalidate","重新校验")}</Button> },
    ]} />
    <DataTable caption={t("Open issues by rule","按规则查看待处理问题")} rows={groups} rowKey={g => g.code} columns={[
      { key: 'rule', label: t('Rule','规则'), render: g => <Button variant="ghost" onClick={() => { setRule(g.code); setStatus('open'); }}>{issueTitle(g.code)}</Button> },
      { key: 'count', label: t('Count','数量'), render: g => g.count },
      { key: 'batches', label: t('Affected batches','涉及批次'), render: g => <>{g.batches.length} {g.batches.map(b => <a key={b.batch.batch_id} href={workspaceHref(b)}>{b.source_files[0]?.filename ?? b.batch.batch_id} </a>)}</> },
    ]} />
    <h2>{t("Issues","问题")}</h2><div className="ds-grid">
      <Field label={t("Severity","严重程度")}><Select value={severity} onChange={e => setSeverity(e.target.value)}><option value="">{t("All severities","所有级别")}</option>{severities.map(s => <option key={s} value={s}>{readable(s)}</option>)}</Select></Field>
      <Field label={t("Rule","规则")}><Select value={rule} onChange={e => setRule(e.target.value)}><option value="">{t("All rules","所有规则")}</option>{[...new Set(all.map(r => r.issue.rule_code))].sort().map(code => <option key={code} value={code}>{code}</option>)}</Select></Field>
      <Field label={t("Batch","批次")}><Select value={batchId} onChange={e => setBatchId(e.target.value)}><option value="">{t("All batches","所有批次")}</option>{docs.map(b => <option key={b.batch.batch_id} value={b.batch.batch_id}>{b.source_files[0]?.filename ?? b.batch.batch_id}</option>)}</Select></Field>
      <Field label={t("Status","状态")}><Select value={status} onChange={e => setStatus(e.target.value)}><option value="">{t("All statuses","所有状态")}</option>{['open', 'waived', 'resolved'].map(s => <option key={s} value={s}>{readable(s)}</option>)}</Select></Field>
    </div>
    <DataTable caption={t("Validation issues","校验问题")} loading={loading} rows={rows} rowKey={r => `${r.batch.batch.batch_id}/${r.issue.issue_id}`} emptyMessage={t("No matching issues","没有符合条件的问题")} columns={[
      { key: 'rule', label: t('Rule','规则'), render: r => issueTitle(r.issue.rule_code) },
      { key: 'severity', label: t('Severity','级别'), render: r => <StatusPill tone={r.issue.severity === 'blocking' || r.issue.severity === 'error' ? 'danger' : r.issue.severity === 'warning' ? 'warning' : 'info'}>{readable(r.issue.severity)}</StatusPill> },
      { key: 'message', label: t('Message','说明'), render: r => <a href={issueHref(r.batch, r.issue)}>{r.issue.message}</a> },
      { key: 'status', label: t('Status','状态'), render: r => readable(r.issue.status) },
      { key: 'action', label: t('Review','审核'), render: r => ruleCatalogEntry(r.issue.rule_code)?.waivable ? r.issue.status !== 'resolved' && <Button disabled={busy} onClick={() => { setError(''); setDecision(r); }}>{r.issue.status === 'waived' ? t('Reopen','重新打开') : t('Waive','豁免')}</Button> : <span>{t("Cannot waive mandatory integrity or extraction rules","完整性或提取的强制规则不可豁免")}</span> },
    ]} />
    </>}
    <Disclosure label={t("Rule catalog","规则库")}><Field label={t("Search rules","搜索规则")}><Input value={search} onChange={e => setSearch(e.target.value)} /></Field>
    <DataTable caption={t("Rules","规则列表")} rows={RULE_CATALOG.filter(r => `${r.code} ${issueTitle(r.code)} ${r.title} ${r.description}`.toLowerCase().includes(search.toLowerCase()))} rowKey={r => r.code} columns={[
      { key: 'code', label: t('Code','编号'), render: r => <Button variant="ghost" onClick={() => setSelected(r.code)}>{r.code}</Button> },
      { key: 'title', label: t('Title','标题'), render: r => issueTitle(r.code) },
      { key: 'severity', label: t('Severity','级别'), render: r => <StatusPill tone={r.severity === 'blocking' || r.severity === 'error' ? 'danger' : r.severity === 'warning' ? 'warning' : 'info'}>{readable(r.severity)}</StatusPill> },
    ]} />
    <section aria-label={t("Rule details","规则详情")}><h3>{issueTitle(detail.code)}</h3>{(!zh || !ruleGuidance[detail.code]) && <p>{detail.description}</p>}<p>{t("How to fix:","处理建议")} {zh ? ruleGuidance[detail.code] ?? detail.howToFix : detail.howToFix}</p><p>{t("Scope:","适用范围")} {readable(detail.scope)} {t("· Waivable:","· 允许豁免")} {detail.waivable ? t('Yes, with a documented reason','是，需记录原因') : t('No','否')} {t("· Automatically resolves:","· 自动解决")} {detail.autoResolves ? t('Yes','是') : t('No','否')}</p></section>
    </Disclosure>
    {decision && <IssueDecisionDialog issue={decision.issue} busy={busy} error={error} onClose={() => setDecision(undefined)} onSave={saveDecision} />}
  </section>;
}
