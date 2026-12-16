import type { SidebarItem } from '../ds';
import type { Batch } from '../contract/types';
import { transactionView } from '../contract/view';
import { labelFromKey } from '../lib/profiles';
export function reviewRows(batches: readonly Batch[]) {
  return batches.flatMap(batch => batch.transactions.map(tx => ({ batch, tx, view: transactionView(batch, tx.transaction_id) })))
    .filter(({ tx, view }) => !['validated', 'approved'].includes(tx.status) || view.blockingCount > 0 || view.fields.some(f => f.exception === 'missing'))
    .sort((a, b) => b.view.blockingCount - a.view.blockingCount || a.batch.batch.created_at.localeCompare(b.batch.batch.created_at) || a.tx.transaction_id.localeCompare(b.tx.transaction_id));
}
export function navItems(active: string, count: number, zh = false): SidebarItem[] {
  const advanced = ['tools','jobs','labels','templates','explorer','evaluation','validation'].includes(active);
  const demo = active.startsWith('demo');
  const prefix = demo ? '#/demo' : '#';
  return [
    { href: demo ? '#/demo/workspace' : '#/', label: demo ? (zh ? '演示概览' : 'Demo overview') : (zh ? '首页' : 'Home'), icon: 'home', active: ['home','demo-workspace'].includes(active) },
    { href: prefix + '/documents', label: zh ? '文件库' : 'Documents', icon: 'document', active: ['documents','doc','demo-documents','demo'].includes(active) },
    { href: prefix + '/review', label: zh ? '待审核' : 'Review Queue', icon: 'audit-trail', active: ['review','demo-review'].includes(active), count: count || undefined },
    { href: prefix + '/match', label: zh ? '三单匹配' : 'Three-way match', icon: 'collection', active: ['match','demo-match','demo-split'].includes(active) },
    ...demo ? [{ href: '#/', label: zh ? '返回首页' : 'Back to Home', icon: 'close' as const, section: zh ? '演示' : 'Demo' }]
      : [
        { href: '#/demo/workspace', label: zh ? '示例练习' : 'Sample workspace', icon: 'invoice' as const, active: active === 'sample-preview' },
        { href: '#/benchmarks', label: zh ? '基准测试' : 'Benchmarks', section: zh ? '开发工具' : 'Developer', icon: 'ledger' as const, active: ['benchmarks','batch-tests','stress-tests'].includes(active) },
        { href: '#/playground', label: zh ? '提取试验台' : 'Extraction playground', icon: 'code-file' as const, active: active === 'playground' },
        { href: '#/tools', label: zh ? '更多工具' : 'More tools', icon: 'sliders' as const, active: advanced },
        { href: '#/settings', label: zh ? '设置' : 'Settings', icon: 'settings' as const, active: active === 'settings' || active === 'agents' },
      ],
  ];
}
export const workspaceHref = (batch: Batch, transactionId?: string) => `#/doc/${encodeURIComponent(batch.batch.batch_id)}${transactionId ? `/${encodeURIComponent(transactionId)}` : ''}`;
/** Plain-words label for a technical key or status ("po_no" -> "PO no"); see labelFromKey. */
export const readable = labelFromKey;
