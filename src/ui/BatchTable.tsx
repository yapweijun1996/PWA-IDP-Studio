import { displayName } from './labels';
import { useLocale } from '../ds/locale';
import { useState } from 'react';
import type { Batch } from '../contract/types';
import { Badge, Button, DataTable, Menu, Notice, Pagination, Select, StatusPill, type Column } from '../ds';
import { DeleteUploadDialog } from './DeleteUploadDialog';
import { go } from './useHash';
import { readable, workspaceHref } from './nav';
import { loadPreferences } from './preferences';
export const matchingBatches = (batches: readonly Batch[], search: string) => batches.filter(b => `${b.source_files.map(f => f.filename).join(' ')} ${b.documents.map(d => `${d.document_type} ${readable(d.document_type)}`).join(' ')}`.toLowerCase().includes(search.trim().toLowerCase()));
export function BatchTable({ docs, search = '', recent = false, loading = false, onDeleted, onClearSearch }: { onClearSearch?: () => void; docs: Batch[]; search?: string; recent?: boolean; loading?: boolean; onDeleted?: () => void | Promise<void> }) {
  const { t, zh } = useLocale();
  const name = (key: string) => displayName(key, zh);
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('');
  const types = [...new Set(docs.flatMap(b => b.documents.map(d => d.document_type)))].sort();
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<Batch>();
  const [error, setError] = useState('');
  const preferences = loadPreferences();
  const filtered = matchingBatches(docs, search).filter(b => (status === 'all' || b.batch.status === status) && (!type || b.documents.some(d => d.document_type === type)));
  const filtering = !!search.trim() || !!type || status !== 'all';
  const reset = () => {
    setStatus('all');
    setType('');
    setPage(1);
    onClearSearch?.();
  };
  const pageSize = recent ? 5 : preferences.pageSize;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  // Sorting is applied before pagination, not independently within each page.
  const [sort, setSort] = useState<{ key: string; direction: 'ascending' | 'descending' }>({ key: 'uploaded', direction: 'descending' });
  const columns: Column<Batch>[] = [
    { key: 'file', label: t('File name', '文件名'), render: b => <span className="studio-filename">{b.source_files.map(f => f.filename).join(', ')}</span>, sortValue: b => b.source_files[0].filename },
    { key: 'uploaded', label: t('Uploaded at', '上传时间'), render: b => new Date(b.batch.created_at).toLocaleString(zh ? 'zh-CN' : undefined), sortValue: b => b.batch.created_at },
    { key: 'type', label: t('Type', '类型'), render: b => [...new Set(b.documents.map(d => name(d.document_type)))].join(', ') || '—' },
    { key: 'contents', label: t('Contents', '内容'), render: b => <span className="ds-muted">{zh ? `${b.pages.length} 页 · ${b.documents.length} 份单据 · ${b.transactions.length} 笔交易` : <>{b.pages.length} {b.pages.length === 1 ? 'page' : 'pages'} · {b.documents.length} {b.documents.length === 1 ? 'doc' : 'docs'} · {b.transactions.length} {b.transactions.length === 1 ? 'transaction' : 'transactions'}</>}</span> },
    { key: 'status', label: t('Status', '状态'), render: b => <StatusPill tone={b.batch.status === 'failed' ? 'danger' : ['approved', 'validated'].includes(b.batch.status) ? 'success' : b.batch.status === 'review_required' ? 'warning' : 'neutral'}>{name(b.batch.status)}</StatusPill> },
    { key: 'actions', label: t('Actions', '操作'), render: b => <div className="ds-row">
      <Button variant="ghost" aria-label={`Open ${b.source_files[0].filename}`} onClick={() => go(workspaceHref(b))}>{t('Open', '打开')}</Button>
      {!recent && <Menu triggerText={t('Actions','操作')} label={`Actions for ${b.source_files[0].filename}`} items={[{ label: t('Delete', '删除'), onSelect: () => setDeleting(b) }]} />}
    </div> },
  ];
  const sortValue = columns.find(c => c.key === sort.key)?.sortValue;
  const ordered = sortValue ? [...filtered].sort((a, b) => String(sortValue(a)).localeCompare(String(sortValue(b))) * (sort.direction === 'ascending' ? 1 : -1)) : filtered;
  return <div className="ds-sheet ds-batch-table">
    {!recent && <div className="studio-filters"><label>{t('Status','状态')} <Select aria-label={t('Status filter', '状态筛选')} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>{['all', 'processing', 'review_required', 'validated', 'partially_approved', 'approved', 'failed'].map(s => <option key={s} value={s}>{name(s)}</option>)}</Select></label>
      <label>{t('Document type','单据类型')}<Select aria-label={t('Document type filter', '单据类型筛选')} value={type} onChange={event => { setType(event.target.value); setPage(1); }}>
        <option value="">{t('All types', '所有类型')}</option>
        {types.map(t => <option key={t} value={t}>{name(t)}</option>)}
      </Select></label>
      <Button variant="ghost" onClick={reset} disabled={!filtering}>{t('Reset', '重置')}</Button>
      <span role="status"><Badge>{loading ? t('Loading…', '加载中…') : zh ? `${filtered.length} 份文件` : `${filtered.length} ${filtered.length === 1 ? 'upload' : 'uploads'}`}</Badge></span>
    </div>}
    <DataTable stackOnPhone caption={recent ? t('Recent uploads', '最近上传') : t('Documents', '文件库')} captionHidden columns={columns} sort={sort} onSortChange={value => { setSort(value); setPage(1); }} rows={ordered.slice((current - 1) * pageSize, current * pageSize)} rowKey={b => b.batch.batch_id} onRowClick={b => go(workspaceHref(b))} density={preferences.density === 'compact' ? 'compact' : 'normal'} loading={loading} emptyMessage={filtering ? t('No matching uploads', '未找到匹配文件') : t('No uploads yet', '尚未上传文件')}
      emptyDescription={filtering ? t('Try a different search or clear the filters.', '请尝试其他关键词或清除筛选条件。') : recent ? t('Choose files above to start your first upload.', '选择上方文件开始上传。') : t('Upload a document from Home to see it here.', '在首页上传文件后，即可在此查看。')} />
    {!recent && pageCount > 1 && <Pagination page={current} pageCount={pageCount} onChange={setPage} />}
    {error && <Notice tone="error">{error}</Notice>}
    <DeleteUploadDialog batch={deleting} onClose={() => setDeleting(undefined)} onDeleted={onDeleted} onError={setError} />
  </div>;
}
