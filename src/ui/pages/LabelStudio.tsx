import { useLocale } from '../../ds/locale';
import { useEffect, useRef, useState } from 'react';
import type { Batch, DocumentType, Page } from '../../contract/types';
import { assignPage, confirmBoundary, mergeDocuments, setDocumentType, splitDocument } from '../../contract/layout';
import type { Settings } from '../../lib/settings';
import { getFileByFileId, putBatch } from '../../lib/db';
import { createPageSource, releasePageImages } from '../../lib/agent/pageSource';
import { Badge, Button, Card, Checkbox, Dialog, EmptyState, Field, Input, Notice, PageHeader, Select, Spinner } from '../../ds';
import { displayName } from '../labels';
import { workspaceHref } from '../nav';
import { formatPageNumbers } from '../pageRanges';
import { REQUIRED_FIELDS } from '../../lib/standards';
import { blockingIssues } from '../../contract/rules';

export interface StudioPageProps { docs: Batch[]; settings: Settings; loading?: boolean; refresh: () => Promise<void> }
const pageKey = (p: Pick<Page, 'file_id' | 'page_number'>) => `${p.file_id}:${p.page_number}`;
type Action = 'Confirm boundary' | 'Change type' | 'Assign pages to…' | 'Split here' | 'Merge selected' | 'Mark blank';
const actions: Action[] = ['Confirm boundary', 'Change type', 'Assign pages to…', 'Split here', 'Merge selected', 'Mark blank'];
const hasLayoutIssues = (b: Batch) => b.issues.some(i => i.status === 'open' && (i.scope === 'page' || ['BOUNDARY_UNCERTAIN', 'PAGES_FAILED', 'PAGE_LIMIT_EXCEEDED'].includes(i.rule_code)));

const ownerTones = ['info', 'success', 'warning', 'danger'] as const;
function pageRanges(pages: Pick<Page, 'file_id' | 'page_number'>[]): string {
  const files = new Map<string, number[]>();
  for (const p of pages) files.set(p.file_id, [...(files.get(p.file_id) ?? []), p.page_number]);
  return [...files].map(([file, numbers]) => {
    return `${file}: ${formatPageNumbers(numbers, 2)}`;
  }).join('; ');
}
/** Only visible cards own a source or rendered image; late renders are released on exit. */
function PageThumbnail({ page, originalId, maxPages }: { page: Page; originalId: string | null; maxPages: number }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false), [image, setImage] = useState('');
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setImage('');
    if (!visible || !originalId) return;
    let cancelled = false;
    void (async () => {
      const blob = await getFileByFileId(originalId);
      if (!blob || cancelled) return;
      const source = await createPageSource(blob, { maxPages });
      if (cancelled) { await source.dispose(); return; }
      try {
        const rendered = await source.render(page.page_number, { maxSide: 240, scale: 0.5 });
        if (!cancelled) setImage(`data:${rendered.mimeType};base64,${rendered.data}`);
        await releasePageImages(source, [rendered]);
      } finally { await source.dispose(); }
    })().catch(() => { if (!cancelled) setImage(''); });
    return () => { cancelled = true; setImage(''); };
  }, [visible, originalId, maxPages, page.page_number]);
  return <div ref={ref} className="label-thumbnail">{image ? <img src={image} alt={`Original page ${page.page_number}`} /> : <span>{t("Page","页")} {page.page_number}</span>}</div>;
}

export function LabelStudio({ docs, loading, refresh }: StudioPageProps) {
  const { t, zh } = useLocale();
  const readable = (value: string) => displayName(value, zh);
  const actionNames: Record<Action, string> = {
    'Confirm boundary': '确认分界', 'Change type': '变更类型', 'Assign pages to…': '分配页面…',
    'Split here': '从此页拆分', 'Merge selected': '合并所选', 'Mark blank': '标为空白',
  };
  const sorted = [...docs].sort((a, b) => b.batch.created_at.localeCompare(a.batch.created_at));
  const [batchId, setBatchId] = useState('');
  const batch = docs.find(b => b.batch.batch_id === batchId) ?? sorted.find(hasLayoutIssues) ?? sorted[0];
  const [documentIds, setDocumentIds] = useState<string[]>([]), [pageIds, setPageIds] = useState<string[]>([]);
  const [action, setAction] = useState<Action | null>(null), [reason, setReason] = useState('');
  const [type, setType] = useState<DocumentType>('purchase_invoice'), [destination, setDestination] = useState('');
  const [error, setError] = useState(''), [summary, setSummary] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setDocumentIds([]); setPageIds([]); setAction(null); setSummary(''); }, [batch?.batch.batch_id]);
  const locked = (id: string) => batch?.transactions.some(t => t.document_id === id && t.status === 'approved') ?? false;
  const selectedPages = batch?.pages.filter(p => pageIds.includes(pageKey(p))) ?? [];
  const involved = new Set([...documentIds, ...selectedPages.flatMap(p => p.regions.map(r => r.document_id))]);
  const readOnly = [...involved].some(locked);
  function toggle(value: string, selected: string[], set: (next: string[]) => void) { set(selected.includes(value) ? selected.filter(i => i !== value) : [...selected, value]); }
  function available(a: Action) {
    if (busy || readOnly || !batch) return false;
    if (a === 'Merge selected') return documentIds.length >= 2;
    if (a === 'Assign pages to…' || a === 'Mark blank') return selectedPages.length > 0;
    if (a === 'Split here') return documentIds.length === 1 && selectedPages.length === 1;
    if (a === 'Confirm boundary') return documentIds.length > 0 && documentIds.every(id => batch.documents.find(d => d.document_id === id)?.boundary_status === 'needs_review');
    return documentIds.length > 0;
  }
  function preview(): Batch {
    if (!batch || !action) throw new Error('Select a batch and action');
    if (action === 'Merge selected') return mergeDocuments(batch, documentIds, reason);
    if (action === 'Split here') return splitDocument(batch, documentIds[0], selectedPages[0], reason);
    if (action === 'Assign pages to…' || action === 'Mark blank') {
      if (action !== 'Mark blank' && !destination) throw new Error('Choose a destination document');
      return selectedPages.reduce((b, p) => assignPage(b, p, action === 'Mark blank' ? null : destination, reason), batch);
    }
    return documentIds.reduce((b, id) => action === 'Confirm boundary' ? confirmBoundary(b, id, reason) : setDocumentType(b, id, type, reason), batch);
  }
  async function save() {
    setError(''); setBusy(true);
    try {
      const next = preview();
      await putBatch(next);
      setBatchId(batch!.batch.batch_id);
      await refresh();
      setSummary(t(`${action}: ${next.documents.length} documents, ${next.pages.length} pages; ${next.reviews.length - batch!.reviews.length} reviews appended. Coverage valid.`,
        `${action && actionNames[action]}已完成。共 ${next.documents.length} 份单据、${next.pages.length} 页，新增 ${next.reviews.length - batch!.reviews.length} 条审核记录。页面完整。`));
      setAction(null); setDocumentIds([]); setPageIds([]);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return <section className="studio-page ds-sheet label-studio">
    <PageHeader title={t("Label Studio","页面标注")} breadcrumb={<><a href="#/tools"> {t("More tools","更多工具")}</a> {t("/ Label Studio","/ 页面标注")}</>} description={t("Review document boundaries and page assignments. Bounding boxes are read-only evidence.","核对每份单据包含哪些页面。原件上的定位框仅供查看。")} />
    {loading ? <Spinner /> : !batch ? <EmptyState title={t("No batches","暂无批次")} description={t("Upload a document to review its structure.","请先上传文件，再核对单据与页面的对应关系。")} /> : <>
      <Field label={t("Batch","批次")}><Select value={batch.batch.batch_id} onChange={e => { setBatchId(e.target.value); setError(''); }}>
        {sorted.map(b => <option key={b.batch.batch_id} value={b.batch.batch_id}>{b.source_files.map(f => f.filename).join(', ')} · {b.batch.created_at}</option>)}
      </Select></Field>
      {summary && <Notice>{summary}</Notice>}
      {readOnly && <Notice tone="warning">{t("Documents with approved transactions are read-only. Select only unapproved documents and pages to make changes.","含已批准交易的单据为只读。只能更改未批准的单据和页面。")}</Notice>}
      <div className="ds-row" role="toolbar" aria-label={t("Layout actions","页面操作")}>{actions.map(a => <Button key={a} disabled={!available(a)} onClick={() => { setAction(a); setReason(''); setError(''); setDestination(''); }}>{t(a, actionNames[a])}</Button>)}</div>
      <div className="label-layout"><aside aria-label={t("Documents","单据列表")} className="label-documents">{batch.documents.map((doc, index) => <Card key={doc.document_id}>
        <Checkbox label={`${t('Document','单据')} ${index + 1}: ${readable(doc.document_type)}`} checked={documentIds.includes(doc.document_id)} onChange={() => toggle(doc.document_id, documentIds, setDocumentIds)} />
        <p>{doc.document_id}</p><Badge tone={ownerTones[index % ownerTones.length]}>{t("Document","单据")} {index + 1}</Badge><p>{t("Pages","页面")} {pageRanges(doc.page_refs)}</p>
        <Badge tone={doc.boundary_status === 'confirmed' ? 'success' : 'warning'}>{readable(doc.boundary_status)}</Badge>
        <p>{doc.transaction_ids.length} {t("transactions ·","笔交易 ·")} {new Set(batch.transactions.filter(t => t.document_id === doc.document_id).flatMap(t => blockingIssues(batch, t).map(i => i.issue_id))).size} {t("open blocking issues","项待解决的阻塞问题")}</p>
        {locked(doc.document_id) && <p>{t("Read-only: approved transactions","已批准，仅可查看")}</p>}
        <a href={workspaceHref(batch, doc.transaction_ids[0])}>{t("Open Document","打开单据")} {index + 1} {t("in Workspace","并进入工作区")}</a>
      </Card>)}</aside>
      <div className="label-pages" aria-label={t("Pages","页面")}>{batch.pages.map(page => {
        const owners = batch.documents.filter(d => d.page_refs.some(p => pageKey(p) === pageKey(page)));
        const file = batch.source_files.find(f => f.file_id === page.file_id);
        const issues = batch.issues.filter(i => i.status === 'open' && (i.target_id === pageKey(page) || owners.some(d => d.document_id === i.target_id) || (page.status === 'error' && i.rule_code === 'PAGES_FAILED') || (page.status === 'pending' && i.rule_code === 'PAGE_LIMIT_EXCEEDED')));
        return <Card key={pageKey(page)}>
          <Checkbox label={`${t('Select page','选择页面')} ${page.page_number} (${page.file_id})`} checked={pageIds.includes(pageKey(page))} onChange={() => toggle(pageKey(page), pageIds, setPageIds)} />
          <PageThumbnail page={page} originalId={file?.storage_ref ?? null} maxPages={file?.page_count ?? 1} />
          <Badge>{readable(page.status)}{page.unassigned_reason ? ` · ${readable(page.unassigned_reason)}` : ''}</Badge>
          <div className="ds-row">{owners.length ? owners.map(d => <Badge key={d.document_id} tone={ownerTones[batch.documents.indexOf(d) % ownerTones.length]}>{t("Document","单据")} {batch.documents.indexOf(d) + 1} · {d.document_id}</Badge>) : <Badge>{t("Unassigned","尚未分配")}</Badge>}</div>
          {issues.map(i => <Badge key={i.issue_id} tone="warning">{i.rule_code}</Badge>)}
        </Card>;
      })}</div></div>
    </>}
    <Dialog open={action !== null} title={action ? t(action, actionNames[action]) : t('Layout review','核对页面')} onClose={() => { if (!busy) setAction(null); }}>
      <p>{documentIds.length} {t("documents and","份单据和")} {pageIds.length} {t("pages selected. Changes preserve coverage and append audit reviews.","页。变更将保留全部页面并写入审核记录。")}</p>
      {batch && <p>{t("Result if accepted:","确认后共有")} {batch.documents.length + (action === 'Split here' ? 1 : action === 'Merge selected' ? 1 - documentIds.length : 0)} {t("documents; all","份单据，保留全部")} {batch.pages.length} {t("pages retained.","页。")} {action === 'Confirm boundary' ? 'Selected boundaries become confirmed.' : action === 'Change type' ? `Selected documents use ${readable(type)} rules.` : 'Affected document boundaries require review.'}</p>}
      {action === 'Change type' && <Field label={t("Document type","单据类型")}><Select value={type} onChange={e => setType(e.target.value as DocumentType)}>{Object.keys(REQUIRED_FIELDS).map(t => <option key={t} value={t}>{readable(t)}</option>)}</Select></Field>}
      {action === 'Assign pages to…' && <Field label={t("Destination document","目标单据")}><Select value={destination} onChange={e => setDestination(e.target.value)}><option value="">{t("Choose a document","选择单据")}</option>{batch?.documents.filter(d => !locked(d.document_id)).map(d => <option key={d.document_id} value={d.document_id}>{d.document_id} · {readable(d.document_type)}</option>)}</Select></Field>}
      {action === 'Split here' && <p>{t("The selected page and later pages become a new document with an empty transaction requiring data review.","所选页及后续页面将组成一份新单据。新交易为空，需人工核对。")}</p>}
      {action === 'Mark blank' && <p>{t("Selected pages become explicitly blank and unassigned. Pages referenced by evidence cannot be moved.","所选页将标为空白并解除分配。已关联原始依据的页面不可移动。")}</p>}
      <Field label={t("Reason","原因")} hint={t("Required audit reason","请填写变更原因以便追溯")}><Input required value={reason} onChange={e => setReason(e.target.value)} /></Field>
      {error && <Notice tone="error">{error}</Notice>}
      <Button disabled={busy || !reason.trim()} onClick={() => void save()}>{busy ? t('Saving…','保存中…') : t('Apply review','确认更改')}</Button>
    </Dialog>
  </section>;
}
