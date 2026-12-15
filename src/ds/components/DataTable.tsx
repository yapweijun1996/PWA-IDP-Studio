import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale } from '../locale';
import { Button } from './Button';
import { Spinner } from './Spinner';
import { Notice } from './Notice';
import { EmptyState } from './EmptyState';

export interface Column<T> {
  key: string;
  numeric?: boolean;
  label: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
}
export interface DataTableProps<T> {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectedKey?: string;
  density?: 'normal' | 'compact';
  loading?: boolean;
  error?: string;
  emptyMessage?: string;
  emptyDescription?: string;
  captionHidden?: boolean;
  /** Present each row as a labeled record on phones. Sort controls stay above the list. */
  stackOnPhone?: boolean;
  sort?: { key: string; direction: 'ascending' | 'descending' };
  onSortChange?: (sort: { key: string; direction: 'ascending' | 'descending' }) => void;
}
/** Client-side stable sort; interactive row descendants retain their own activation. */
export function DataTable<T>({
  caption, columns, rows, rowKey, onRowClick, selectedKey, captionHidden = false,
  stackOnPhone = false, density = 'normal', loading, error, emptyMessage = 'No records', emptyDescription, sort: controlledSort, onSortChange,
}: DataTableProps<T>) {
  const { t } = useLocale();
  const [localSort, setLocalSort] = useState<{ key: string; direction: 'ascending' | 'descending' }>();
  const sort = controlledSort ?? localSort;
  const setSort = onSortChange ?? setLocalSort;
  const column = columns.find(item => item.key === sort?.key);
  const sortValue = column?.sortValue;
  const sorted = sortValue ? [...rows].sort((a, b) => {
    const x = sortValue(a);
    const y = sortValue(b);
    const order = typeof x === 'number' && typeof y === 'number'
      ? x - y : String(x).localeCompare(String(y));
    return order * (sort?.direction === 'descending' ? -1 : 1);
  }) : rows;
  const scrollRegion = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const [hasOverflow, setHasOverflow] = useState(false);
  useLayoutEffect(() => {
    const region = scrollRegion.current;
    if (!region) return;
    const measure = () => setHasOverflow(region.scrollWidth > region.clientWidth);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(region);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rows, columns, density, loading]);

  return (
    <>
    <div ref={scrollRegion} className="ds-table-container" role="region" aria-label={caption}
      tabIndex={0} aria-busy={loading || undefined} aria-describedby={hasOverflow ? hintId : undefined}>
      {loading ? <><Spinner label={`Loading ${caption}`} /><div className="ds-table-skeleton" aria-hidden="true">{[0, 1, 2].map(row => <span key={row} />)}</div></>
        : error ? <Notice tone="error">{error}</Notice>
          : <><table className={`ds-table ds-density-${density}${stackOnPhone ? ' ds-table-stack' : ''}`}>
            <caption className={captionHidden ? 'ds-visually-hidden' : undefined}>{caption}</caption>
            <thead><tr>{columns.map(item => (
              <th key={item.key} data-numeric={item.numeric || undefined} scope="col"
                aria-sort={item.sortValue ? sort?.key === item.key ? sort.direction : 'none' : undefined}>
                {item.sortValue ? (
                  <Button variant="ghost" onClick={() => setSort({
                    key: item.key,
                    direction: sort?.key === item.key && sort.direction === 'ascending'
                      ? 'descending' : 'ascending',
                  })}>
                    {item.label}
                    {sort?.key === item.key && (sort.direction === 'ascending' ? ' ↑' : ' ↓')}
                  </Button>
                ) : item.label}
              </th>
            ))}</tr></thead>
            <tbody>{sorted.map(row => (
              <tr key={rowKey(row)} tabIndex={onRowClick ? 0 : undefined}
                aria-selected={selectedKey === rowKey(row) || undefined}
                className={onRowClick ? 'ds-clickable' : undefined}
                onClick={event => {
                  if (!(event.target as HTMLElement).closest('button,a,input,select,textarea'))
                    onRowClick?.(row);
                }}
                onKeyDown={event => {
                  if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onRowClick?.(row);
                  }
                }}>
                {columns.map(item => <td key={item.key} data-numeric={item.numeric || undefined} data-label={stackOnPhone ? item.label : undefined}>{item.render(row)}</td>)}
              </tr>
            ))}</tbody>
          </table>{!sorted.length && <EmptyState title={emptyMessage} description={emptyDescription} />}</>}
    </div>
    {hasOverflow && <span id={hintId} className="ds-muted">{t('Scroll sideways to see more columns','左右滑动查看更多列')}</span>}
    </>
  );
}
