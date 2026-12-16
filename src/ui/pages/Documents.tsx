import { useLocale } from '../../ds/locale';
import type { Batch } from '../../contract/types';
import { Card } from '../../ds';
import { BatchTable } from '../BatchTable';
import { StudioHeader } from '../StudioHeader';
import type { ReactNode } from 'react';

export function Documents({ docs, search, loading, onDeleted, onClearSearch, onChoose, pending }: {
  docs: Batch[]; search: string; loading?: boolean; onDeleted: () => void | Promise<void>; onClearSearch?: () => void; onChoose?: () => void; pending?: ReactNode;
}) {
  const { t } = useLocale();
  return <section className="ds-sheet studio-page">
    <StudioHeader title={t('Documents', '文件库')} description={t('Search, review and manage uploads stored in this browser.', '查找、审核和管理保存在此浏览器中的文件。')} onChoose={onChoose} />
    {pending}
    <Card className="studio-records">
      <BatchTable docs={docs} search={search} loading={loading} onDeleted={onDeleted} onClearSearch={onClearSearch} />
    </Card>
  </section>;
}
