import { displayName, ruleName } from '../labels';
import { useLocale } from '../../ds/locale';
import { keyFromLabel, loadBatchMode, loadProfiles, uniqueProfileName } from '../../lib/profiles';
import { templateFromTransaction } from '../../lib/template';
import type { AgentStep, ExtractionProfile } from '../../lib/agent/contract';
import { CustomizeFields } from '../CustomizeFields';
import { checkInvoiceRows } from '../../contract/invoiceRows';
import { AmountReview, LineReview, findingLabel } from '../InvoiceReview';
import { InvoiceAdjustments, missingAdjustments, totalsExplanation } from '../InvoiceAdjustments';
import { AddRow, rowColumns } from '../AddRow';
import { TemplateLibraryBar } from '../TemplateLibraryBar';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { getFileByFileId, putBatch } from '../../lib/db';
import { renderFile, type RenderedPage } from '../../lib/pdf';
import type { Batch } from '../../contract/types';
import { fieldEvidence, transactionView } from '../../contract/view';
import { decimalKey, pointerFor, reconcileTotals } from '../../contract/rules';
import { addLineItemColumn, addRow, approveTransaction, correctField, handEnteredRows, waiveIssue } from '../../contract/review';
import { exportEligibleTransactions, validateBatch } from '../../contract/validate';
import { Button, Card, DataTable, Dialog, EvidenceExcerpt, EvidenceViewer, Field, Icon, Input, Disclosure, IssueNavigator, ReviewPanel, Menu, Notice, PageHeader, Progress, Segmented, Select, StatusPill, Tabs } from '../../ds';
import { IssueDecisionDialog } from '../IssueDecisionDialog';
import { ruleCatalogEntry } from '../../contract/ruleCatalog';
import { openReviewIssues } from '../issues';
import { copyJSONText, downloadCSV, downloadJSON, groupedJSONValue, serializeJSON, transactionJSONValue } from '../../lib/jsonExport';
import { sectionOf } from '../../lib/sections';
import { padDecimals } from '../../contract/decimal';
import { samples, type Sample, type SampleHint } from '../demo/catalog';
import { go } from '../useHash';

interface DemoSession {
  sample: Sample;
  next?: string;
  approvedCount: number;
  original: Blob;
  startCollapsed: boolean;
  hints: Readonly<Record<string, SampleHint>>;
  reset: () => void;
}

/** `onReextract` reads this file again with a customized template; `locked` freezes the current result while that runs. */
export function Workspace({ doc, onSaved, demo, transactionId, busy, onRetry, onReextract, locked = false, steps = [] }: { demo?: DemoSession; steps?: AgentStep[]; busy?: string | null; onRetry?: () => void; onReextract?: (profile: ExtractionProfile) => void; locked?: boolean; doc: Batch; onSaved: (d: Batch) => void; transactionId?: string }) {
  const { t, zh } = useLocale();
  const readable = (key: string) => displayName(key, zh);
  const issueTitle = (code: string) => ruleName(code, zh);
  const profile = demo ? undefined : loadBatchMode(doc.batch.batch_id)?.profile;
  const [customizing, setCustomizing] = useState(false);
  const [addingAdjustments, setAddingAdjustments] = useState(false);
  const [addingRow, setAddingRow] = useState(false);
  const label = (key: string) => [...(profile?.fields ?? []), ...(profile?.rowFields ?? [])].find(f => f.key === key)?.label ?? readable(key);
  const [txId, setTxId] = useState(transactionId ?? doc.transactions[0]?.transaction_id);
  const tx = doc.transactions.find(t => t.transaction_id === txId) ?? doc.transactions[0];
  const [pages, setPages] = useState<RenderedPage[]>([]);
  const [manualPage, setPage] = useState<number>();
  const [error, setError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [previewAttempt, retryPreview] = useState(0);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [issueId, setIssueId] = useState<string>();
  const [waiving, setWaiving] = useState(false);
  const [sourceRequest, setSourceRequest] = useState(0);
  const readyRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const returnToIssue = useRef(false);
  const focusReview = () => {
    const target = reviewRef.current?.querySelector('.ds-review-panel') ? reviewRef.current : readyRef.current ?? reviewRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: readyRef.current ? 'center' : 'start' });
  };
  const [tab, setTab] = useState('fields');
  const [full, setFull] = useState('clean');
  const [editing, setEditing] = useState<{ pointer: string; inPanel: boolean; value: string; reason: string }>();
  const [decision, setDecision] = useState<{ run: (batch: Batch) => void }>();
  const [decisionError, setDecisionError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const savingRef = useRef(false);
  const draftCleared = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [details, setDetails] = useState<string>();
  const [addingColumn, setAddingColumn] = useState(false);
  const [columnLabel, setColumnLabel] = useState('');
  const [columnError, setColumnError] = useState('');
  const [viewerWidth, setViewerWidth] = useState(50);
  const splitRef = useRef<HTMLDivElement>(null);
  const dragPointer = useRef<number | null>(null);
  const viewerId = useId();
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportedRevision, setExportedRevision] = useState<number>();
  const [transactionSearch, setTransactionSearch] = useState('');
  const file = doc.source_files[0];
  const previewLimit = doc.pages.reduce((max, p) => p.file_id === file.file_id && p.status === 'classified' ? Math.max(max, p.page_number) : max, 0);
  useEffect(() => { setTxId(transactionId ?? doc.transactions[0]?.transaction_id); setSelected(undefined); setEditing(undefined); setDetails(undefined); setAddingColumn(false); }, [transactionId, doc.batch.batch_id]);
  useEffect(() => {
    let live = true;
    setPages([]); setRenderError('');
    const original = demo?.original ? Promise.resolve(demo.original) : getFileByFileId(file.file_id);
    original.then(blob => {
      if (!blob) throw new Error('Original file is missing from this browser.');
      return previewLimit ? renderFile(blob, { maxPages: previewLimit }) : [];
    }).then(result => { if (live) setPages(result); }).catch(e => { if (live) setRenderError(String(e.message ?? e)); });
    return () => { live = false; };
  }, [file.file_id, previewLimit, demo?.original, previewAttempt]);
  useEffect(() => {
    setIssueId(undefined); setWaiving(false); setPage(undefined); setTab('fields');
    setCopied(false); setExportedRevision(undefined); returnToIssue.current = false;
  }, [tx?.transaction_id]);
  useEffect(() => {
    if (editing) {
      formRef.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    } else if (returnToIssue.current) {
      returnToIssue.current = false;
      focusReview();
    }
  }, [editing]);
  const dirty = !!editing && (editing.value !== draft || editing.reason !== reason);
  useEffect(() => {
    const warnOnReload = (event: BeforeUnloadEvent) => {
      if ((dirty && !draftCleared.current) || savingRef.current) { event.preventDefault(); event.returnValue = ''; }
    };
    const checkNavigation = (event: Event) => {
      if (savingRef.current) { event.preventDefault(); return; }
      if (!dirty || draftCleared.current) return;
      event.preventDefault();
      const next = (event as CustomEvent<string>).detail;
      setDecisionError('');
      setDecision({ run: () => go(next || '#/') });
    };
    window.addEventListener('beforeunload', warnOnReload);
    window.addEventListener('studio:navigate', checkNavigation);
    return () => {
      window.removeEventListener('beforeunload', warnOnReload);
      window.removeEventListener('studio:navigate', checkNavigation);
    };
  }, [dirty]);
  if (!tx) {
    const failure = doc.issues.find(i => i.rule_code === 'EXTRACTION_FAILED');
    const working = doc.batch.status === 'processing' && !!busy;
    return <section className="ds-sheet"><PageHeader title={file.filename} breadcrumb={<a href="#/documents">{t('Documents', '文件库')}</a>} />
      {working ? <Notice tone="info">{busy}</Notice>
        : failure ? <Notice tone="error">Extraction failed. {failure.message}</Notice>
        : <Notice tone="warning">{doc.batch.status === 'processing' ? 'Processing was interrupted before it produced a transaction.' : 'No extracted transactions.'}</Notice>}
      {working && <ul role="status" aria-live="polite" aria-label="Agent activity">{steps.map((step, i) => <li key={i}>{step.summary}</li>)}</ul>}
      {!working && onRetry && <Button variant="primary" onClick={onRetry}>Retry extraction</Button>}
    </section>;
  }
  const view = transactionView(doc, tx.transaction_id);
  const openIssues = openReviewIssues(view.issues);
  // The guided exercise includes row errors that production treats as non-blocking.
  const pendingDemo = !!demo && openIssues.length > 0;
  const eligible = !pendingDemo && validateBatch(doc).ok && exportEligibleTransactions(doc).includes(tx.transaction_id);
  const clean = serializeJSON(transactionJSONValue(doc, tx.transaction_id));
  const evidence = serializeJSON(doc);
  const grouped = serializeJSON(groupedJSONValue(doc, tx.transaction_id));
  const json = full === 'full' ? evidence : full === 'grouped' ? grouped : clean;
  const base = (demo ? 'demo-' : '') + file.filename.replace(/\.[^.]+$/, '');
  const commit = async (next: Batch) => {
    if (!demo) await putBatch(next);
    onSaved(next);
  };
  const closeEdit = () => {
    draftCleared.current = true;
    setEditing(undefined); setSelected(undefined); setPage(undefined); setError('');
  };
  const save = async (next: Batch) => {
    if (locked || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true); setError('');
    try {
      await commit(next);
      closeEdit(); setCopied(false); setExportedRevision(undefined);
      return true;
    } catch (error) {
      const message = t('Could not save the change. Try again.', '无法保存更正，请重试。');
      setError(message); setDecisionError(message);
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  };
  const withSavedRevision = (run: (batch: Batch) => void) => {
    if (savingRef.current || saving || locked) return;
    if (dirty) { setDecisionError(''); setDecision({ run }); }
    else { if (editing) closeEdit(); run(doc); }
  };
  const saveCorrection = async () => {
    if (!editing || saving || locked) return undefined;
    const reject = (message: string) => { setError(message); setDecisionError(message); };
    if (!reason.trim()) { reject(t('Enter a correction reason.', '请填写更正原因。')); return; }
    const expected = demo?.hints[editing.pointer]?.value;
    if (expected && /_date$/.test(editing.pointer)) {
      const value = draft.trim();
      const date = new Date(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
        reject(t('Enter a valid date as YYYY-MM-DD.', '请输入有效日期，格式为 YYYY-MM-DD。')); return;
      }
    }
    if (expected && draft.trim() !== expected) {
      reject(t('Check the value on the sample original. Enter ' + expected + '.', '请核对原件，输入 ' + expected + '。')); return;
    }
    try {
      const next = correctField(doc, tx.transaction_id, editing.pointer, demo && expected ? draft.trim() : draft, reason.trim());
      return await save(next) ? next : undefined;
    } catch (error) { reject(String(error)); }
  };
  const handRows = handEnteredRows(doc, tx.transaction_id);
  const addRowByHand = async (values: Record<string, string>, why: string) => {
    if (locked) throw new Error('This result is locked');
    savingRef.current = true; setSaving(true); setError('');
    try { const next = addRow(doc, tx.transaction_id, rowColumns(tx, profile), values, why); await commit(next); } finally { savingRef.current = false; setSaving(false); }
  };
  const approve = async () => { const result = approveTransaction(doc, tx.transaction_id, 'Reviewed and approved in workspace'); if (result.ok) await save(result.batch); else setError(result.error); };
  const exportRevision = (format: string, copy = false) => withSavedRevision(next => {
    const current = transactionView(next, tx.transaction_id);
    if (!validateBatch(next).ok || !exportEligibleTransactions(next).includes(tx.transaction_id)
      || (demo && openReviewIssues(current.issues).length)) {
      setError(t('The saved revision needs review before it can be exported.', '刚保存的版本需要核对后才能导出。'));
      return;
    }
    if (format === 'csv') {
      downloadCSV(base + '.csv', next.transactions.find(item => item.transaction_id === tx.transaction_id)!.data);
      setExportedRevision(next.batch.revision);
      return;
    }
    const content = serializeJSON(format === 'full' ? next : format === 'grouped' ? groupedJSONValue(next, tx.transaction_id) : transactionJSONValue(next, tx.transaction_id));
    if (copy) {
      void copyJSONText(content).then(() => setCopied(true), error => setError(String(error)));
    } else {
      downloadJSON(base + (format === 'full' ? '.evidence' : format === 'grouped' ? '.grouped' : '') + '.json', content);
      setExportedRevision(next.batch.revision);
    }
  });
  const visibleFields = view.fields.filter(field => !profile || Object.hasOwn(tx.data, field.key) || field.exception === 'missing');
  const totals = reconcileTotals(tx);
  const rowChecks = checkInvoiceRows(tx, totals?.calculation?.taxIncluded);
  const problemsByPointer = new Map(rowChecks.findings.map(f => [f.pointer, f]));
  const explanation = totals && totalsExplanation(totals, zh);
  const canAddAdjustments = totals && !totals.ok && !demo && !tx.field_types &&
    ['purchase_invoice', 'sales_invoice'].includes(tx.transaction_type) && Object.values(missingAdjustments(tx)).some(Boolean);
  const addAdjustments = canAddAdjustments && <Button disabled={!!editing || saving || locked || !!busy}
    onClick={() => setAddingAdjustments(true)}>{t('Add missing charges','补录运费或折扣')}</Button>;
  const breakdown = totals && [
    totals.calculation?.taxIncluded ? t(`Rows including tax ${padDecimals(totals.net)}`, `含税明细合计 ${padDecimals(totals.net)}`)
      : t(`Rows add up to ${padDecimals(totals.net)}`,`明细合计 ${padDecimals(totals.net)}`),
    ...totals.lines.map(line => `${label(line.key).toLowerCase()} ${padDecimals(line.amount)}`),
    ...(totals.tax === null ? [] : [`${totals.calculation?.taxIncluded ? t('tax included','其中税额') : t('tax','税额')} ${padDecimals(totals.tax)}`]),
    ...(totals.calculation && totals.lines.length ? [t('Calculated total','按明细计算') + ' ' + padDecimals(totals.calculation.adjusted)] : []),
  ].join(' · ');
  const fieldForIssue = (issue: typeof view.issues[number]) => issue.scope === 'transaction' && issue.target_id === tx.transaction_id ? visibleFields.find(f => issue.message.startsWith(`${f.pointer}:`)) : issue.scope === 'evidence' ? visibleFields.find(f => doc.evidence.some(e => e.evidence_id === issue.target_id && e.transaction_id === tx.transaction_id && e.field_pointer === f.pointer)) : undefined;
  const index = Math.max(0, openIssues.findIndex(i => i.issue_id === issueId));
  const issue = openIssues[index];
  const source = issue && fieldForIssue(issue);
  const rowProblem = issue && rowChecks.findings.find(f => f.code === issue.rule_code && issue.message.startsWith(f.pointer + ': '));
  // A row value can be corrected only when it belongs to the current line item table.
  const issuePointer = issue?.scope === 'evidence'
    ? doc.evidence.find(e => e.transaction_id === tx.transaction_id && e.evidence_id === issue.target_id)?.field_pointer
    : issue?.scope === 'transaction' ? issue.message.split(': ')[0] : undefined;
  const match = issuePointer?.match(/^\/line_items\/(\d+)\/([^/]+)$/);
  const rowIndex = match ? Number(match[1]) : -1;
  const rowKey = match?.[2].replaceAll('~1', '/').replaceAll('~0', '~');
  const row = view.lineItems[rowIndex];
  const cell = row && rowKey && (Object.hasOwn(row, rowKey) || rowProblem?.code === 'INVOICE_SKU') ? {
    pointer: `/line_items/${rowIndex}${pointerFor(rowKey)}`, name: zh ? `第 ${rowIndex + 1} 行的${label(rowKey)}` : `${label(rowKey)} row ${rowIndex + 1}`, value: row[rowKey],
  } : undefined;
  const target = source ? { ...source, name: label(source.key) } : cell;
  const hint = target && demo?.hints[target.pointer];
  const suggestion = hint?.value !== target?.value ? hint?.value : undefined;
  const selectedPointer = selected ?? target?.pointer;
  const selectedSource = selectedPointer && fieldEvidence(doc, tx, selectedPointer)?.sources[0];
  const page = manualPage ?? (selectedSource ? selectedSource.page_number : 1);
  const boxes = view.fields.filter(f => f.evidence?.page === page)
    .map(f => ({ id: f.pointer, label: label(f.key), ...f.evidence!.bbox }));
  const cellSource = cell && fieldEvidence(doc, tx, cell.pointer)?.sources[0];
  if (cell && cellSource?.file_id === file.file_id && cellSource.page_number === page) {
    boxes.push({ id: cell.pointer, label: cell.name, ...cellSource.bbox });
  }
  const chooseIssue = (next: number) => {
    setIssueId(openIssues[next].issue_id);
    setSelected(undefined);
    setPage(undefined);
  };
  const showOriginal = (pointer: string) => {
    const region = fieldEvidence(doc, tx, pointer)?.sources[0];
    if (!region) return;
    setSelected(pointer);
    setPage(region.page_number);
    setSourceRequest(previous => previous + 1);
  };
  const editField = (field: { pointer: string; value: unknown }, inPanel = false) => {
    withSavedRevision(() => {
      returnToIssue.current = inPanel;
      draftCleared.current = false;
      setTab('fields');
      const value = String(field.value ?? '');
      const defaultReason = inPanel ? '' : t('Manual correction','手动更正');
      setEditing({ pointer: field.pointer, inPanel, value, reason: defaultReason });
      setDraft(value); setReason(defaultReason);
      setSelected(field.pointer); setPage(undefined); setError('');
    });
  };
  const saveWaiver = async (why: string) => {
    if (!issue || locked || saving) return;
    try {
      if (await save(waiveIssue(doc, issue.issue_id, why))) {
        setWaiving(false);
        setSelected(undefined);
        focusReview();
      }
    } catch (err) { setError(String(err)); }
  };
  const summary = issue && (issue.rule_code === 'TOTALS_MISMATCH' && totals
    ? `${breakdown}. ${demo ? 'Simulated total' : 'Extracted total'} ${padDecimals(totals.total)}. Check the original before correcting.`
    : target ? `${target.name} · ${target.value === '' || target.value == null ? t('Missing value', '字段缺失') : target.value}. ${ruleCatalogEntry(issue.rule_code)?.howToFix ?? 'Check the original.'}`
    : issue.message);
  const extracted = target?.value == null || target.value === '' ? t('Missing value.', '未识别到值。')
    : demo ? t(`Simulated value: ${target.value}.`, `模拟识别值为 ${target.value}。`)
    : t(`Extracted as ${target.value}.`, `识别结果为 ${target.value}。`);
  const viewerPages = doc.pages.filter(p => p.file_id === file.file_id).map(p => {
    const rendered = pages.find(r => r.page === p.page_number);
    return {
      number: p.page_number, pending: p.status !== 'classified',
      width: rendered?.width ?? p.width, height: rendered?.height ?? p.height,
      src: rendered ? `data:${rendered.mimeType};base64,${rendered.data}` : undefined,
    };
  });
  const excerpt = (pointer: string, name: string) => {
    const region = fieldEvidence(doc, tx, pointer)?.sources[0];
    if (!region || region.file_id !== file.file_id) return null;
    const original = viewerPages.find(p => p.number === region.page_number);
    if (original?.pending || !original?.src) return null;
    return <EvidenceExcerpt page={{ ...original, src: original.src }} box={region.bbox} label={name} />;
  };
  const correctionForm = (pointer: string, name: string) => <form ref={formRef} onSubmit={event => {
    event.preventDefault();
    void saveCorrection();
  }}>
    {excerpt(pointer, name)}
    <Field label={t(`Edit ${name}`,`修改${name}`)}><Input autoFocus value={draft} onChange={e => setDraft(e.target.value)} /></Field>
    <Field label={t('Correction reason', '更正原因')}><Input required value={reason} onChange={e => setReason(e.target.value)} /></Field>
    {error && !decision && <Notice tone="error">{error}</Notice>}
    <div className="ds-row">
      <Button variant="primary" type="submit" disabled={saving || locked || !reason.trim()}>{t('Save correction', '保存更正')}</Button>
      <Button disabled={saving} onClick={() => withSavedRevision(closeEdit)}>{t('Cancel', '取消')}</Button>
    </div>
  </form>;
  const renderField = (field: typeof view.fields[number]) => {
    const validation = view.issues.filter(i => i.status === 'open' && ['blocking', 'error'].includes(i.severity) && fieldForIssue(i)?.pointer === field.pointer);
    return <article className="workspace-field" data-invalid={validation.length > 0 || undefined} key={field.pointer}>
      <div className="workspace-field-header"><strong>{label(field.key)}</strong>{validation.length > 0 && <StatusPill tone="warning" icon="alert"><span className="workspace-error-label">{t('Validation error', '校验失败')}</span></StatusPill>}<Button className="workspace-field-details" variant="ghost" size="sm" aria-expanded={details === field.pointer} onClick={() => setDetails(details === field.pointer ? undefined : field.pointer)}>{t('Details','详情')}<span className="ds-visually-hidden"> for {label(field.key)}</span><Icon name={details === field.pointer ? 'chevron-up' : 'chevron-down'} size="sm" /></Button></div>
      {editing?.pointer === field.pointer && !editing.inPanel ? correctionForm(field.pointer, label(field.key)) : <Button className="workspace-field-value" aria-label={t(`Edit ${label(field.key)}`, `修改${label(field.key)}`)} title={t(`Edit ${label(field.key)}`, `修改${label(field.key)}`)} disabled={saving || locked} onClick={() => editField(field)}>{typeof field.value === 'object' && field.value !== null ? JSON.stringify(field.value) : String(field.value ?? '') || t('Missing value', '字段缺失')}</Button>}
      {field.exception === 'low_confidence' && <StatusPill tone="warning" icon="alert">{t('Review extraction', '核对识别结果')}</StatusPill>}
      {details === field.pointer && <div className="workspace-field-meta">
        <span>Extraction confidence: {field.confidence === null ? 'unavailable' : `${Math.round(field.confidence * 100)}%`}</span>
        {validation.length ? validation.map(i => <p key={i.issue_id}>Validation result: {i.message.slice(field.pointer.length + 1).trim()}</p>) : <p>Validation result: No field-specific errors reported.</p>}
        {field.evidence ? <Button aria-pressed={selected === field.pointer} onClick={() => showOriginal(field.pointer)}>{t('View source for','查看原文')} {label(field.key)}</Button> : <p>Source location unavailable.</p>}
      </div>}
    </article>;
  };
  const fieldContent = <div className="workspace-fields">
    <section aria-label={t('Document info', '单据资料')} className="workspace-field-group workspace-grid"><h3>{t('Document info', '单据资料')}</h3>{visibleFields.some(field => sectionOf(field.key, profile) === 'info') ? visibleFields.filter(field => sectionOf(field.key, profile) === 'info').map(renderField) : <p className="ds-muted">No document info fields.</p>}</section>
    <section aria-label={t('Row data', '商品明细')} className="workspace-field-group"><h3>{t('Row data', '商品明细')}</h3><DataTable caption={t('Line items', '商品明细')} captionHidden rows={view.lineItems.map((item, index) => ({ item, index }))} rowKey={r => String(r.index)} columns={[...new Set(view.lineItems.flatMap(item => Object.keys(item)))].map(key => ({ key, label: label(key),
      numeric: profile ? profile.rowFields.some(f => f.key === key && ['amount', 'quantity', 'integer'].includes(f.type)) : decimalKey(key),
      render: (r: { item: Record<string, unknown>; index: number }) => {
      const pointer = `/line_items/${r.index}${pointerFor(key)}`;
      const finding = problemsByPointer.get(pointer);
      return editing?.pointer === pointer && !editing.inPanel ? correctionForm(pointer, label(key))
        : <Button variant="ghost" className={finding ? 'invoice-cell-warning' : undefined} title={finding && findingLabel(finding, zh)} aria-current={cell?.pointer === pointer || undefined} aria-label={t(`Edit ${label(key)} row ${r.index + 1}`, `修改第 ${r.index + 1} 行的${label(key)}`)} disabled={locked || saving}
            onClick={() => editField({ pointer, value: r.item[key] })}>{String(r.item[key] ?? '') || t('Missing value', '字段缺失')}</Button>;
    } })).concat(handRows.size ? [{ key: 'entered_by_hand', numeric: false, label: 'Source', render: (r: { item: Record<string, unknown>; index: number }) => handRows.has(r.index) ? <StatusPill tone="info" icon="info">Entered by hand</StatusPill> : <></> }] : [])} emptyMessage="No line items" />
      {rowChecks.rows.length > 0 && <LineReview checks={rowChecks} />}
      <div className="ds-row workspace-row-actions">
      {Array.isArray(tx.data.line_items) && <Button disabled={saving || locked || !!busy} onClick={() => withSavedRevision(() => setAddingRow(true))}>{t('Add row', '添加一行')}</Button>}
      {view.lineItems.length > 0 && (addingColumn ? <form onSubmit={e => { e.preventDefault(); const name = columnLabel.trim(); if (!name) return; setColumnError(''); if (!/[a-z0-9]/i.test(name.normalize('NFKD'))) { setColumnError('Column name must contain a Latin letter or number.'); return; } const taken = new Set(view.lineItems.flatMap(item => Object.keys(item))); const key = keyFromLabel(name, taken); try { void save(addLineItemColumn(doc, tx.transaction_id, key, `Added column: ${name}`)).then(ok => { if (ok) { setAddingColumn(false); setColumnLabel(''); } }); } catch (err) { setColumnError(String(err)); } }}><Field label="Column name" error={columnError || undefined}><Input autoFocus required maxLength={100} value={columnLabel} onChange={e => { setColumnLabel(e.target.value); setColumnError(''); }} /></Field><p className="ds-muted">Adds an optional text column to this transaction only; templates are unchanged. Names use Latin letters or digits and are normalized for display.</p><Button type="submit" disabled={saving || locked || !columnLabel.trim()}>{t('Add row column', '添加明细列')}</Button><Button disabled={saving} onClick={() => setAddingColumn(false)}>{t('Cancel', '取消')}</Button></form> : <Button disabled={saving || locked} onClick={() => withSavedRevision(() => { setColumnLabel(''); setColumnError(''); setAddingColumn(true); })}>{t('Add row column', '添加明细列')}</Button>)}
      </div>
    </section>
    {(totals || visibleFields.some(field => sectionOf(field.key, profile) === 'footer')) && <section aria-label={t('Footer', '合计')} className="workspace-field-group workspace-grid"><h3>{t('Footer', '合计')}</h3>
      {totals && <AmountReview totals={totals} currency={tx.data.currency} label={label} />}
      {totals && !totals.ok && <p className="ds-muted">{explanation || (zh ? '明细与总金额不一致，请核对原件和运费、折扣、税费等调整。' : <>The rows and the grand total disagree. Shipping, discount, rounding and similar footer lines are counted for you. Check the original before making a correction. {view.issues.some(i => i.rule_code === 'TOTALS_MISMATCH' && i.status === 'waived') ? 'This mismatch has a recorded waiver.' : 'An authorized reviewer can waive the mismatch under Issues when the rule is open.'}</>)}</p>}
      {addAdjustments && <div className="ds-row">{addAdjustments}</div>}
      {visibleFields.filter(field => sectionOf(field.key, profile) === 'footer').map(renderField)}</section>}
  </div>;
  const approved = tx.status === 'approved';
  const blocked = !eligible || (!approved && !view.canApprove) || view.blockingCount > 0;
  return <section className="ds-sheet workspace-review">
    <div className="workspace-heading">
      <PageHeader
        breadcrumb={demo ? <span className="workspace-demo">
          <StatusPill tone="info" icon={demo.sample.id}>{t('Demo mode', '演示模式')}</StatusPill>
          <Select aria-label={t('Demo document', '演示单据')} value={demo.sample.href} onChange={event => go(event.target.value)}>
            {samples.map(item => <option key={item.id} value={item.href}>{t(item.title, item.zh)}</option>)}
          </Select>
          <a href="#/demo/match">{t('Compare','三单匹配')}</a>
          <a href="#/">{t('Exit demo', '退出演示')}</a>
        </span> : <><a href="#/documents">{t('Documents', '文件库')}</a> / <a href="#/review">{t('Review Queue', '待审核')}</a></>}
        title={file.filename}
        description={zh ? `${readable(view.documentType)} · ${doc.pages.length} 页` : `${readable(view.documentType)} · ${doc.pages.length} ${doc.pages.length === 1 ? 'page' : 'pages'}`}
        actions={<div className="ds-row workspace-actions">
          {!approved && !demo && <StatusPill tone={view.canApprove ? 'success' : 'neutral'}>{readable(tx.status)}</StatusPill>}
          {demo && <Button variant="ghost" disabled={saving} onClick={() => withSavedRevision(() => setResetOpen(true))}><Icon name="refresh" size="sm" />{t('Reset demo', '重置当前单据')}</Button>}
          {onReextract && <Button disabled={saving || locked || !!busy} onClick={() => withSavedRevision(() => setCustomizing(true))}>{t('Customize fields', '自定义字段')}</Button>}
          {(!demo || approved) && <Button disabled={!eligible || saving || locked} onClick={() => exportRevision(full, true)}><Icon name="copy" size="sm" />{t('Copy', '复制')}</Button>}
          <Menu label={t('Export', '导出')} items={[
            { label: t('Clean JSON', '精简 JSON'), disabled: !eligible || saving || locked, onSelect: () => exportRevision('clean') },
            { label: t('Grouped JSON', '分组 JSON'), disabled: !eligible || saving || locked, onSelect: () => exportRevision('grouped') },
            { label: t('Full evidence JSON', '完整 JSON'), disabled: !eligible || saving || locked, onSelect: () => exportRevision('full') },
            { label: t('Line items CSV','明细 CSV'), disabled: !eligible || saving || locked, onSelect: () => exportRevision('csv') },
          ]} />
          {!approved && <Button variant={view.canApprove && !pendingDemo ? 'primary' : 'secondary'} disabled={pendingDemo || !view.canApprove || !!editing || saving || locked}
            aria-describedby={blocked ? 'approval-reason' : undefined} onClick={() => void approve()}><Icon name="check" size="sm" />{t('Approve', '批准')}</Button>}
        </div>} />
      {demo && <ol className="workspace-steps" aria-label={t('Sample steps','练习步骤')}>
        <li>{t('Preview original','查看原件')}</li>
        <li aria-current={approved ? undefined : 'step'}>{t('Review data','核对数据')}</li>
        <li aria-current={approved ? 'step' : undefined}>{t('Export','导出')}</li>
      </ol>}
      {blocked ? <Notice tone="warning"><span id="approval-reason">{pendingDemo
        ? zh ? `练习中预设了识别错误。请对照原件核对剩余 ${openIssues.length} 项。` : `${openIssues.length} ${openIssues.length === 1 ? 'issue' : 'issues'} left. This exercise includes deliberate errors. Check the original.`
        : zh ? '批准或导出前请先解决校验问题。' : view.blockingCount > 0 ? `${view.blockingCount} ${view.blockingCount === 1 ? 'blocker' : 'blockers'}. Resolve blocking issues before approval, copying or exporting.`
        : 'Confirm document boundaries and resolve validation errors before export.'}{' '}
        {issue ? <a href="#workspace-issues" onClick={event => {
          event.preventDefault(); withSavedRevision(() => { setTab(demo ? 'fields' : 'issues'); chooseIssue(index); focusReview(); });
        }}>{t('Review issues', '查看问题')}</a> : <a href="#/label-studio">Check document boundaries</a>}</span></Notice>
        : <div className="ds-row workspace-ready" role="status" ref={readyRef} tabIndex={-1}>
          <StatusPill tone="success" icon="check">{approved ? t('Approved · Ready for export', '已批准，可导出') : t('Ready for export', '可导出')}</StatusPill>
          <span>{dirty ? t('Unsaved changes', '有未保存的修改') : t('Saved revision ', '已保存版本 ') + tx.revision}</span>
          {demo ? <><span>{approved ? t(`Sample approved · ${demo.approvedCount}/3`, `示例已核准 · ${demo.approvedCount}/3`) : t('Review complete. Approve the sample to finish.', '核对完成，点击批准即可完成审核。')}</span>
            {approved && <a href={demo.next ?? '#/demo/match'}>{demo.next ? t('Next document', '下一份单据') : t('Compare documents', '查看三单匹配')} →</a>}</>
            : <a href="#/review">{t('Return to queue', '返回待审核')}</a>}
        </div>}
    </div>
    <Dialog open={!!decision} title={t('Keep your changes?','要保留这次修改吗？')} onClose={() => { if (!saving) setDecision(undefined); }}>
      <p>{t('Choose what to do with the unsaved value and reason.','继续前请选择如何处理未保存的值和原因。')}</p>
      {decisionError && <Notice tone="error">{decisionError}</Notice>}
      <div className="ds-row">
        <Button variant="primary" disabled={saving} onClick={async () => {
          const next = await saveCorrection();
          if (next && decision) { setDecision(undefined); decision.run(next); }
        }}>{t('Save and continue','保存并继续')}</Button>
        <Button disabled={saving} onClick={() => { closeEdit(); setDecision(undefined); decision?.run(doc); }}>{t('Discard changes','放弃修改')}</Button>
        <Button disabled={saving} onClick={() => setDecision(undefined)}>{t('Keep editing','继续编辑')}</Button>
      </div>
    </Dialog>
    {demo && <Dialog open={resetOpen} title={t('Reset this sample?','重置当前示例？')} onClose={() => setResetOpen(false)}>
      <p>{t('This clears the corrections and approval for this document.','这会清除当前示例的更正和核准记录。')}</p>
      <Button variant="primary" onClick={() => { setResetOpen(false); demo.reset(); }}>{t('Reset sample','确认重置')}</Button>
    </Dialog>}
    {busy && <Notice><Progress label={busy} /><ul role="status" aria-live="polite" aria-label="Agent activity">{steps.map((step, i) => <li key={i}>{step.summary}</li>)}</ul></Notice>}
    {!busy && onRetry && doc.pages.some(p => p.status !== 'classified') && <Button onClick={onRetry}>Retry extraction</Button>}
    {error && !editing && <Notice tone="error">{error}</Notice>}
    {copied && <Notice>{t('JSON copied.', '已复制 JSON。')}</Notice>}
    {exportedRevision !== undefined && <Notice>{t(`Download requested for saved batch revision ${exportedRevision}.`, `已请求下载批次版本 ${exportedRevision}。`)}</Notice>}
    {locked && <Notice tone="info">Reading this file again with your new template. This result is locked and stays unchanged until the new one finishes; cancel the extraction to keep working on it.</Notice>}
    {addingAdjustments && canAddAdjustments && <InvoiceAdjustments key={tx.transaction_id} doc={doc} tx={tx} busy={locked || saving} onSave={save} onClose={() => setAddingAdjustments(false)} />}
    {addingRow && <AddRow columns={rowColumns(tx, profile)} label={label} rowNumber={view.lineItems.length + 1} approved={tx.status === 'approved'} onClose={() => setAddingRow(false)} onAdd={addRowByHand} />}
    {customizing && onReextract && <CustomizeFields start={templateFromTransaction(tx, view.documentType, uniqueProfileName(profile ? `${profile.name} (edited)` : 'My template', loadProfiles()), profile)} reviewCount={doc.reviews.length} documentCount={doc.documents.length} onClose={() => setCustomizing(false)} onExtract={onReextract} />}
    {doc.transactions.length > 1 && <div className="ds-sheet"><Field label="Search transactions"><Input value={transactionSearch} onChange={e => setTransactionSearch(e.target.value)} /></Field><Field label="Transaction"><Select value={tx.transaction_id} onChange={e => { const next = e.target.value; withSavedRevision(() => { setTxId(next); setSelected(undefined); setDetails(undefined); setAddingColumn(false); }); }}>{doc.documents.map(document => <optgroup key={document.document_id} label={`${document.document_id} · ${readable(document.document_type)}`}>{doc.transactions.filter(t => t.document_id === document.document_id && (t.transaction_id === tx.transaction_id || `${t.transaction_id} ${t.transaction_type} ${JSON.stringify(t.data)}`.toLowerCase().includes(transactionSearch.toLowerCase()))).map(t => <option key={t.transaction_id} value={t.transaction_id}>{t.transaction_id} · {readable(t.transaction_type)}</option>)}</optgroup>)}</Select></Field></div>}
    <div ref={splitRef} className="workspace-split" style={{ '--viewer-width': `${viewerWidth}%` } as CSSProperties}><Card id={viewerId} className="workspace-original"><EvidenceViewer startCollapsed={demo?.startCollapsed} sourceRequest={sourceRequest} pages={viewerPages} page={page} onPageChange={setPage} selected={selectedPointer} error={renderError} loading={!pages.length && !renderError && previewLimit > 0} onRetry={() => { setRenderError(''); retryPreview(n => n + 1); }} boxes={boxes} /></Card>
    <Button variant="ghost" className="workspace-divider" role="separator" aria-label="Resize document viewer" aria-orientation="vertical" aria-controls={viewerId} aria-valuemin={30} aria-valuemax={70} aria-valuenow={viewerWidth} aria-valuetext={`${viewerWidth}% document viewer width`} title="Drag or use arrow keys to resize the document viewer" onPointerDown={event => { if (event.button !== 0) return; dragPointer.current = event.pointerId; event.currentTarget.setPointerCapture?.(event.pointerId); }} onPointerMove={event => { if (dragPointer.current !== event.pointerId) return; const rect = splitRef.current?.getBoundingClientRect(); if (rect?.width) setViewerWidth(Math.round(Math.max(30, Math.min(70, (event.clientX - rect.left) / rect.width * 100)))); }} onPointerUp={() => { dragPointer.current = null; }} onPointerCancel={() => { dragPointer.current = null; }} onLostPointerCapture={() => { dragPointer.current = null; }} onDoubleClick={() => setViewerWidth(50)} onKeyDown={event => { const value = event.key === 'ArrowLeft' ? viewerWidth - 2 : event.key === 'ArrowRight' ? viewerWidth + 2 : event.key === 'Home' ? 30 : event.key === 'End' ? 70 : undefined; if (value !== undefined) { event.preventDefault(); setViewerWidth(Math.max(30, Math.min(70, value))); } }} />
    <Card className="workspace-details">
      <div id="workspace-issues" ref={reviewRef} tabIndex={-1} role="region" aria-label="Transaction review">
        {issue && tab !== 'json' && <ReviewPanel tone="warning"
          title={(demo ? t('Practice · ', '练习 · ') : '') + (zh && target ? '核对' + target.name : hint?.title ?? issueTitle(issue.rule_code))}
          description={rowProblem ? findingLabel(rowProblem, zh) : issue.rule_code === 'TOTALS_MISMATCH' && explanation ? explanation : zh && target ? `${extracted} ${hint?.zh ?? issueTitle(issue.rule_code)}` : hint?.instruction ? `${extracted} ${hint.instruction}` : summary}
          navigation={!editing?.inPanel && <IssueNavigator index={index} count={openIssues.length} disabled={!!editing || saving} onChange={chooseIssue} />}>
          {editing?.inPanel && target && editing.pointer === target.pointer
            ? correctionForm(target.pointer, target.name)
            : <>
              {!editing && target && excerpt(target.pointer, target.name)}
              {target && <div className="ds-row workspace-corrections">
                {issue.rule_code === 'TOTALS_MISMATCH' && addAdjustments}
                {suggestion && <Button variant="primary" disabled={!!editing || saving || locked}
                  onClick={() => {
                    try {
                      const next = correctField(doc, tx.transaction_id, target.pointer, suggestion, t('Used sample document value','已核对示例原件'));
                      void save(next).then(saved => { if (saved) requestAnimationFrame(focusReview); });
                    } catch (error) { setError(String(error)); }
                  }}>{t(`Use ${suggestion} and save`, `采用 ${suggestion} 并保存`)}</Button>}
                <Button variant={suggestion || (issue.rule_code === 'TOTALS_MISMATCH' && canAddAdjustments) ? 'secondary' : 'primary'} disabled={!!editing || saving || locked}
                  onClick={() => editField(target, true)}>
                  {suggestion ? <><Icon name="edit" size="sm" />{t('Edit manually', '手动修改')}</> : t(`Correct ${target.name}`, `更正${target.name}`)}
                </Button>
              </div>}
            </>}
          <div className="ds-row workspace-tools">
            {target && (source?.evidence || cellSource) && <Button onClick={() => showOriginal(target.pointer)}><Icon name="eye" size="sm" />{t('View source for','查看原文')} {target.name}</Button>}
            {!editing && ruleCatalogEntry(issue.rule_code)?.waivable && <Button disabled={saving || locked}
              onClick={() => { setError(''); setWaiving(true); }}>{t('Waive', '豁免')}</Button>}
            <Disclosure key={issue.issue_id} label={t('Rule details', '规则详情')}><p>{issue.message}</p><small>{issue.rule_code} · {readable(issue.severity)} · {issue.target_id}</small></Disclosure>
          </div>
        </ReviewPanel>}
        {waiving && issue && <IssueDecisionDialog issue={issue} busy={saving || locked} error={error} onClose={() => setWaiving(false)} onSave={saveWaiver} />}
        <Tabs label="Transaction details" value={tab} onChange={next => withSavedRevision(() => setTab(next))} items={[
      { id: 'fields', label: t('Fields', '字段'), content: fieldContent },
      { id: 'issues', label: t(`Issues (${openIssues.length})`,`问题 (${openIssues.length})`), content: <div className="ds-sheet">
        {openIssues.map((entry, position) => <Card key={entry.issue_id}>
          <h2>{issueTitle(entry.rule_code)}</h2>
          {entry.issue_id !== issue.issue_id && <Disclosure label={t('Rule details', '规则详情')}><p>{entry.message}</p><small>{entry.rule_code} · {entry.target_id}</small></Disclosure>}
          <div className="ds-row">
            <StatusPill tone={['blocking','error'].includes(entry.severity) ? 'danger' : entry.severity === 'info' ? 'info' : 'warning'}>{readable(entry.severity)}</StatusPill>
            <Button disabled={!!editing || saving} aria-pressed={index === position} onClick={() => { chooseIssue(position); focusReview(); }}>{t('Review issue','核对问题')} {position + 1}</Button>
          </div>
        </Card>)}
        {!issue && <p>{t('No open issues.', '所有问题已解决。')}</p>}
        {view.issues.some(i => i.status !== 'open') && <Disclosure label={t('Review history', '审核记录')}>
          {view.issues.filter(i => i.status !== 'open').map(i => <p key={i.issue_id}>{issueTitle(i.rule_code)} · {readable(i.status)} · {i.rule_code}</p>)}
        </Disclosure>}
      </div> },
      { id: 'json', label: 'JSON', content: <div className="ds-sheet"><Segmented label="JSON format" value={full} onChange={v => { setFull(v); setCopied(false); }} options={[{ value: 'clean', label: t('Clean', '精简') }, { value: 'grouped', label: t('Grouped', '分组') }, { value: 'full', label: t('Full evidence', '完整依据') }]} /><div className="ds-row"><Button disabled={!eligible || saving || locked} onClick={() => exportRevision(full, true)}>Copy JSON</Button><Button disabled={!eligible || saving || locked} onClick={() => exportRevision(full)}>Download JSON</Button></div><pre className="ds-json">{json}</pre></div> },
    ]} /></div></Card></div>
    {onReextract && !profile && <TemplateLibraryBar key={tx.transaction_id} tx={tx} documentType={view.documentType} reviewCount={doc.reviews.length} documentCount={doc.documents.length} disabled={!!editing || saving || locked || !!busy} onExtract={onReextract} />}
  </section>;
}
