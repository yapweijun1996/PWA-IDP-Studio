import { useLocale } from '../../ds/locale';
import { useMemo, useState } from 'react';
import type { Batch } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { exportEligibleTransactions, validateBatch } from '../../contract/validate';
import { copyJSONText, downloadJSON, serializeJSON, transactionJSONValue } from '../../lib/jsonExport';
import { Button, Card, EmptyState, Field, JsonTree, Notice, PageHeader, Select, StatusPill, Tabs } from '../../ds';
import { workspaceHref } from '../nav';

export interface StudioPageProps { docs: Batch[]; settings: Settings; loading?: boolean; refresh: () => Promise<void> }
const scopes = ['Full batch', 'Transaction', 'Evidence', 'Issues', 'Reviews', 'Validation'];
function BatchExplorer({ batch }: { batch: Batch }) {
  const { t } = useLocale();
  const [scope, setScope] = useState('Full batch');
  const [selectedTxId, setTxId] = useState(batch.transactions[0]?.transaction_id ?? '');
  const txId = (batch.transactions.find(tx => tx.transaction_id === selectedTxId) ?? batch.transactions[0])?.transaction_id ?? '';
  const [pointer, setPointer] = useState('');
  const [message, setMessage] = useState('');
  const [manualCopy, setManualCopy] = useState(false);
  const validation = useMemo(() => validateBatch(batch), [batch]);
  const full = useMemo(() => serializeJSON(batch), [batch]);
  const eligible = useMemo(() => validation.ok ? exportEligibleTransactions(batch) : [], [batch, validation]);
  const size = useMemo(() => {
    let nodes = 0; const stack: unknown[] = [batch];
    while (stack.length) { const value = stack.pop(); nodes++; if (value !== null && typeof value === 'object') for (const child of Object.values(value)) stack.push(child); }
    return { bytes: new TextEncoder().encode(full).byteLength, nodes };
  }, [batch, full]);
  const value = useMemo(() => {
    if (scope === 'Full batch') return batch;
    if (scope === 'Transaction') return txId ? transactionJSONValue(batch, txId) : null;
    if (scope === 'Validation') return batch.validation;
    if (scope === 'Evidence') return batch.evidence;
    if (scope === 'Issues') return batch.issues;
    return batch.reviews;
  }, [batch, scope, txId]);
  let evidenceTransaction: string | undefined;
  if (scope === 'Transaction') {
    if (batch.evidence.some(e => e.transaction_id === txId && e.field_pointer === pointer)) evidenceTransaction = txId;
  } else if (scope === 'Full batch') {
    const match = /^\/transactions\/(\d+)\/data(\/.*)?$/.exec(pointer);
    const tx = match ? batch.transactions[Number(match[1])] : undefined;
    if (tx && batch.evidence.some(e => e.transaction_id === tx.transaction_id && e.field_pointer === (match?.[2] ?? ''))) evidenceTransaction = tx.transaction_id;
  }
  return <div className="ds-sheet"><Card>
    <div className="ds-row">
      <Button disabled={scope === 'Transaction' && !txId} onClick={() => downloadJSON(`${batch.batch.batch_id}.json`, full)}>{t("Download full JSON","下载完整 JSON")}</Button>
      <Button onClick={() => {
        setManualCopy(false); setMessage(t('Copying full JSON…','正在复制完整 JSON…'));
        void copyJSONText(full).then(() => setMessage(t('Full JSON copied.','已复制完整 JSON。')), () => {
          setManualCopy(true); setMessage(t('Full JSON copy unavailable. Select the text below and copy manually.','无法自动复制。请选择下方文本手动复制。'));
        });
      }}>{t("Copy full JSON","复制完整 JSON")}</Button>
    </div>
    <p role="status">{message}</p>
    {manualCopy && <pre aria-label={t("Manual full JSON copy","手动复制完整 JSON")} className="ds-json" tabIndex={0}>{full}</pre>}
    <p>{t("schema_version:","schema_version:")} {batch.schema_version} · {size.bytes.toLocaleString()} {t("bytes ·","字节 ·")} {size.nodes.toLocaleString()} {t("nodes","个节点")}</p>
    <p>{t("Export-eligible transaction ids:","可导出交易编号")} {eligible.join(', ') || t('None','无')}</p>
    <p className="ds-muted">{t("Read-only inspection. Downloads include unapproved data; eligibility is reported, not bypassed in Workspace.","此处仅供查看。下载内容包含未经批准的数据，正式导出仍需在工作区通过校验。")}</p>
  </Card>
    <Card><h2>{t("Validation","数据校验")}</h2><StatusPill tone={validation.ok ? 'success' : 'danger'} icon={validation.ok ? 'check' : 'alert'}>{validation.ok ? t('Valid','有效') : t('Invalid','无效')}</StatusPill>{[...validation.errors, ...validation.warnings].map((entry, i) => <Notice key={i} tone={'severity' in entry ? 'warning' : 'error'}><strong>{entry.code}</strong> {entry.path} {entry.message}</Notice>)}</Card>
    <Tabs label={t("JSON scope","JSON 范围")} value={scope} onChange={next => { setScope(next); setPointer(''); }} items={scopes.map(id => ({
      id, label: t(id, ({ 'Full batch':'完整批次', Transaction:'交易', Evidence:'原始依据', Issues:'问题', Reviews:'审核记录', Validation:'校验' } as Record<string,string>)[id]), content: id === scope ? <div className="ds-sheet">
        {id === 'Transaction' && txId && <Field label={t("Transaction","交易")}><Select value={txId} onChange={e => { setTxId(e.target.value); setPointer(''); }}>{batch.transactions.map(tx => <option key={tx.transaction_id} value={tx.transaction_id}>{tx.transaction_id}</option>)}</Select></Field>}
        {id === 'Transaction' && !txId
          ? <EmptyState title={t("No transactions","暂无交易")} description={t("This batch has no extracted transactions.","此批次尚未提取出交易。")} />
          : <JsonTree key={`${scope}:${txId}`} value={value} expandTopLevel onFocus={path => setPointer(path)} />}
        {evidenceTransaction && <a href={workspaceHref(batch, evidenceTransaction)}>{t("Open evidence in Workspace","在工作区查看原始依据")}</a>}
      </div> : null,
    }))} />
  </div>;
}
export function JsonExplorer({ docs, loading }: StudioPageProps) {
  const { t } = useLocale();
  const [batchId, setBatchId] = useState('');
  const selected = docs.find(b => b.batch.batch_id === batchId) ?? docs[0];
  return <section className="studio-page ds-sheet"><PageHeader title={t("JSON Explorer","JSON 查看器")} breadcrumb={<><a href="#/tools"> {t("More tools","更多工具")}</a> {t("/ JSON Explorer","/ JSON 查看器")}</>} description={t("Read-only batch JSON and transaction export inspection.","查看批次 JSON 和各笔交易的导出数据。此处为只读。")} />{loading ? <Notice>{t("Loading stored batches…","正在加载本地批次…")}</Notice> : !selected ? <EmptyState title={t("No stored batches","暂无本地批次")} description={t("Upload a document to inspect its JSON.","先上传一份文件，再查看其 JSON 数据。")} /> : <><Field label={t("Batch","批次")}><Select value={selected.batch.batch_id} onChange={e => setBatchId(e.target.value)}>{docs.map(batch => <option key={batch.batch.batch_id} value={batch.batch.batch_id}>{batch.source_files.map(f => f.filename).join(', ')} · {batch.batch.batch_id}</option>)}</Select></Field><BatchExplorer key={selected.batch.batch_id} batch={selected} /></>}</section>;
}
