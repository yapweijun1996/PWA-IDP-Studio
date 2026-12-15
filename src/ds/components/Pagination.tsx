import { useLocale } from '../locale';
import { Button } from './Button';
/** Controlled one-based page; caller supplies page count, not a guessed total. */
export function Pagination({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (page: number) => void }) { const { t } = useLocale(); return <nav aria-label={t('Pagination','分页')} className="ds-row"><Button disabled={page <= 1 || pageCount === 0} onClick={() => onChange(page - 1)}>{t('Previous','上一页')}</Button><span role="status">{t(`Page ${pageCount ? page : 0} of ${pageCount}`, `第 ${pageCount ? page : 0} 页，共 ${pageCount} 页`)}</span><Button disabled={page >= pageCount || pageCount === 0} onClick={() => onChange(page + 1)}>{t('Next','下一页')}</Button></nav>; }
