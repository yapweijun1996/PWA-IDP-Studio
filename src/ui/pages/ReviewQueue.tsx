import { displayName, ruleName } from '../labels';
import { useLocale } from '../../ds/locale';
import { useState } from 'react';
import type { Batch } from '../../contract/types';
import { Badge, Button, Card, DataTable, Field, SearchInput, Select, StatusPill } from '../../ds';
import { reviewRows, workspaceHref } from '../nav';
import { StudioHeader } from '../StudioHeader';
import { go } from '../useHash';
import { loadPreferences } from '../preferences';
import { openReviewIssues } from '../issues';

export const emptyQueueFilters = { query: '', type: '', supplier: '', status: '' };
type QueueFilters = typeof emptyQueueFilters;
type Row = ReturnType<typeof reviewRows>[number];
const supplier = (r: Row) => typeof r.tx.data.supplier_name === 'string' ? r.tx.data.supplier_name : '';

function pageLabel(row: Row, zh: boolean) {
  const pages = row.batch.documents.find(d => d.document_id === row.tx.document_id)?.page_refs ?? [];
  if (zh) return '第 ' + pages.map(p => p.page_number).join('、') + ' 页';
  return (pages.length === 1 ? 'Page ' : 'Pages ') + pages.map(p => p.page_number).join(', ');
}

export function ReviewQueue({ docs, rows = reviewRows(docs), loading, filters, onChange }: {
  docs: Batch[]; rows?: Row[]; loading?: boolean; filters?: QueueFilters; onChange?: (next: QueueFilters) => void;
}) {
  const { t, zh } = useLocale();
  const readable = (key: string) => displayName(key, zh);
  const [local, setLocal] = useState(emptyQueueFilters);
  const current = filters ?? local;
  const change = (patch: Partial<QueueFilters>) => (onChange ?? setLocal)({ ...current, ...patch });
  const types = [...new Set([...rows.map(r => r.view.documentType), current.type])].filter(Boolean).sort();
  const suppliers = [...new Set([...rows.map(supplier), current.supplier])].filter(Boolean).sort();
  const query = current.query.trim().toLowerCase();
  const matching = rows.filter(r =>
    (!current.type || r.view.documentType === current.type) &&
    (!current.supplier || supplier(r) === current.supplier) &&
    (!current.status || (current.status === 'blocked') === (r.view.blockingCount > 0)) &&
    [r.batch.source_files[0].filename, r.tx.transaction_id, supplier(r)].some(text => text.toLowerCase().includes(query)));
  const results = matching.map(r => ({ ...r, issues: openReviewIssues(r.view.issues) }));
  const count = results.reduce((sum, r) => sum + r.issues.length, 0);
  const blockers = matching.reduce((sum, r) => sum + r.view.blockingCount, 0);
  return <section className="ds-sheet studio-page">
    <StudioHeader title={t('Review Queue', '待审核')} description={t('Transactions with the most blocking issues appear first.', '优先显示阻碍批准的问题最多的单据。')} />
    <Card className="studio-records studio-review-list">
      <div className="studio-filters">
        <SearchInput label={t('Search queue', '搜索待审核单据')} placeholder={t('File, transaction ID or supplier', '文件、交易编号或供应商')} value={current.query} onChange={query => change({ query })} />
        <Field label={t('Document type', '单据类型')}><Select value={current.type} onChange={e => change({ type: e.target.value })}>
          <option value="">{t('All types', '所有类型')}</option>
          {types.map(t => <option key={t} value={t}>{readable(t)}</option>)}
        </Select></Field>
        <Field label={t('Supplier', '供应商')}><Select value={current.supplier} onChange={e => change({ supplier: e.target.value })}>
          <option value="">{t('All suppliers', '所有供应商')}</option>
          {suppliers.map(name => <option key={name}>{name}</option>)}
        </Select></Field>
        <Field label={t('Status', '状态')}><Select value={current.status} onChange={e => change({ status: e.target.value })}>
          <option value="">{t('All pending', '全部待审核')}</option><option value="blocked">{t('Open blockers', '存在阻碍项')}</option><option value="other">{t('No blockers', '无阻碍项')}</option>
        </Select></Field>
        <Button variant="ghost" disabled={!Object.values(current).some(Boolean)} onClick={() => change(emptyQueueFilters)}>{t('Reset', '重置')}</Button>
      </div>
      {!loading && <div className="ds-row studio-summary" role="status">
        <Badge>{matching.length} {t('pending','笔待审核')}</Badge>
        <Badge tone={count ? 'warning' : 'neutral'}>{count} {t(count === 1 ? 'open issue' : 'open issues','项待核对')}</Badge>
        <Badge tone={blockers ? 'danger' : 'neutral'}>{blockers} {t(blockers === 1 ? 'blocker' : 'blockers','项阻碍批准')}</Badge>
      </div>}
      <DataTable stackOnPhone caption={t('Transactions needing review', '需审核的交易')} captionHidden rows={results} rowKey={r => `${r.batch.batch.batch_id}/${r.tx.transaction_id}`}
        loading={loading} density={loadPreferences().density === 'compact' ? 'compact' : 'normal'}
        onRowClick={r => go(workspaceHref(r.batch, r.tx.transaction_id))}
        emptyMessage={rows.length ? t('No matching transactions', '未找到匹配的交易') : t('No transactions need review', '暂无待审核单据')}
        emptyDescription={rows.length ? t('Reset the filters to show all pending transactions.', '重置筛选条件以查看全部待审核记录。') : t('New transactions that need a decision will appear here.', '需人工审核的单据会出现在这里。')}
        columns={[
          { key: 'document', label: t('Document', '文件'), render: r => <span className="studio-filename">{r.batch.source_files[0].filename}</span> },
          { key: 'type', label: t('Type', '类型'), render: r => <span>{readable(r.view.documentType)}
            <small className="studio-metadata">{pageLabel(r, zh)}</small>
          </span> },
          { key: 'supplier', label: t('Supplier', '供应商'), render: r => supplier(r) || '—' },
          { key: 'transaction', label: t('Transaction ID', '交易编号'), render: r => <span>{r.tx.transaction_id}
            <small className="studio-metadata">{new Date(r.batch.batch.created_at).toLocaleDateString(zh ? 'zh-CN' : undefined)}</small>
          </span> },
          { key: 'issues', label: t('Issues', '待核对项'), render: r => <div className="studio-issues">
            {r.issues.length > 0 && <Badge tone="warning">{r.issues.length} {t(r.issues.length === 1 ? 'issue' : 'issues','项待核对')}</Badge>}
            {r.issues.map(i => <span key={i.issue_id}>{ruleName(i.rule_code, zh)}</span>)}
            {!r.issues.length && t('Human review required', '需要人工审核')}
          </div> },
          { key: 'status', label: t('Status', '状态'), render: r => <StatusPill tone="warning">{readable(r.tx.status)}</StatusPill> },
          { key: 'review', label: t('Action', '操作'), render: r => <Button variant="primary" onClick={() => go(workspaceHref(r.batch, r.tx.transaction_id))}>{t('Review', '审核')}</Button> },
        ]} />
    </Card>
  </section>;
}
