import { useLocale } from '../locale';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { Spinner } from './Spinner';
import { Notice } from './Notice';
export interface EvidenceBox { id: string; label: string; x: number; y: number; width: number; height: number }

interface ExcerptProps {
  page: { number: number; src: string; width: number; height: number };
  box: Omit<EvidenceBox, 'id' | 'label'>;
  label: string;
}

/** Show a read-only detail from the same page, even when the full viewer is collapsed. */
export function EvidenceExcerpt({ page, box, label }: ExcerptProps) {
  const { zh } = useLocale();
  const { x, y, width, height } = box;
  if (![x, y, width, height, page.width, page.height].every(Number.isFinite)
    || width <= 0 || height <= 0 || page.width <= 0 || page.height <= 0
    || x < 0 || y < 0 || x + width > 1 || y + height > 1) return null;

  // Leave room for adjacent labels. Shift the window at page edges instead of losing context.
  const w = Math.min(1, Math.max(0.32, width + 0.06));
  const h = Math.min(1, Math.max(height + 0.024, w * page.width / page.height / 3));
  const left = Math.max(0, Math.min(1 - w, x + (width - w) / 2));
  const top = Math.max(0, Math.min(1 - h, y + (height - h) / 2));
  const percent = (value: number) => `${value * 100}%`;
  const ratio = (w * page.width) / (h * page.height);
  return <figure className="ds-excerpt" style={{ maxWidth: `calc(var(--excerpt-width) * ${Math.min(1, ratio)})` }}>
    <figcaption>{zh ? `原件 · 第 ${page.number} 页` : `Original · Page ${page.number}`}</figcaption>
    <div className="ds-excerpt-window" style={{ aspectRatio: ratio }}>
      <img alt={`Original ${label} area on page ${page.number}`} src={page.src}
        style={{ width: percent(1 / w), left: percent(-left / w), top: percent(-top / h) }} />
      <span className="ds-evidence-box ds-evidence-selected" style={{
        left: percent((x - left) / w), top: percent((y - top) / h), width: percent(width / w), height: percent(height / h),
      }} />
    </div>
  </figure>;
}
/** Read-only normalized evidence. Geometry is never interactive or editable. */
export function EvidenceViewer({ pages, page, onPageChange, boxes = [], selected, sourceRequest = 0, error, loading, onRetry, startCollapsed = false }: { startCollapsed?: boolean; pages: readonly { number: number; src?: string; pending?: boolean }[]; page: number; onPageChange: (page: number) => void; boxes?: readonly EvidenceBox[]; selected?: string; sourceRequest?: number; error?: string; loading?: boolean; onRetry?: () => void }) {
  const { t } = useLocale();
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(!startCollapsed);
  const viewerRef = useRef<HTMLElement>(null);
  const pendingSource = useRef(false);
  useEffect(() => {
    if (sourceRequest) { pendingSource.current = true; setExpanded(true); }
  }, [sourceRequest]);
  const current = pages.find(p => p.number === page);
  useEffect(() => {
    if (!expanded || !selected) return;
    const box = viewerRef.current?.querySelector<HTMLElement>('[data-testid="bbox"]');
    if (!box) return;
    // Only an explicit source request may move focus out of the review panel.
    if (pendingSource.current) {
      pendingSource.current = false;
      box.focus({ preventScroll: true });
      box.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    } else {
      const pane = viewerRef.current?.querySelector<HTMLElement>('.ds-viewer-scroll');
      if (pane) {
        // Keep nearby labels in place when the reviewer switches between visible values.
        const area = pane.getBoundingClientRect();
        const region = box.getBoundingClientRect();
        if (region.top < area.top || region.bottom > area.top + pane.clientHeight) {
          pane.scrollTop = box.offsetTop - (pane.clientHeight - box.offsetHeight) / 2;
        }
        if (region.left < area.left || region.right > area.left + pane.clientWidth) {
          pane.scrollLeft = box.offsetLeft - (pane.clientWidth - box.offsetWidth) / 2;
        }
      }
    }
  }, [selected, sourceRequest, page, expanded, current?.src, zoom]);
  const index = pages.findIndex(p => p.number === page);
  return <section ref={viewerRef} className="ds-evidence-viewer" aria-label="Document viewer">
    <div className="ds-viewer-bar">
      <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Icon name="eye" size="sm" />{expanded ? t('Hide document viewer','收起原件') : t('Show document viewer','查看原件')}
      </Button>
      {expanded && <div className="ds-viewer-toolbar" role="group" aria-label="Viewer controls">
        {pages.length > 1 && <IconButton icon="chevron-left" label="Previous page" disabled={index <= 0} onClick={() => onPageChange(pages[index - 1].number)} />}
        <span role="status">{t(`Page ${index + 1} of ${pages.length}`, `第 ${index + 1} / ${pages.length} 页`)}</span>
        {pages.length > 1 && <IconButton icon="chevron-right" label="Next page" disabled={index < 0 || index >= pages.length - 1} onClick={() => onPageChange(pages[index + 1].number)} />}
        <div className="ds-viewer-zoom">
          <Button aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}>−</Button>
          <span>{Math.round(zoom * 100)}%</span>
          <IconButton icon="plus" label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, zoom + 0.25))} />
        </div>
        <Button onClick={() => setZoom(1)}>{t('Fit width','适应宽度')}</Button>
      </div>}
    </div>
    {expanded && <>
      {pages.length > 1 && <nav className="ds-page-strip" aria-label="Page thumbnails" tabIndex={0}>{pages.map(p => <Button key={p.number} aria-current={page === p.number ? 'page' : undefined} onClick={() => onPageChange(p.number)}>{p.src && !p.pending ? <img className="ds-thumbnail" src={p.src} alt="" /> : null}Page {p.number}{p.pending ? ' · not processed' : ''}</Button>)}</nav>}
      {error && <Notice tone="warning">{error} {onRetry && <Button onClick={onRetry}>{t('Retry preview','重试预览')}</Button>}</Notice>}
      <div className="ds-viewer-scroll">{current?.pending ? <Notice tone="warning">Page {page} not processed. This page blocks export.</Notice> : current?.src ? <div className="ds-evidence-page" style={{ width: `${zoom * 100}%` }}><img src={current.src} alt={`Page ${page}`} />{boxes.map(box => <div key={box.id} tabIndex={-1} role="img" aria-label={`${box.label}${selected === box.id ? ' (selected)' : ''} — read-only evidence`} data-testid={selected === box.id ? 'bbox' : undefined} className={`ds-evidence-box ${selected === box.id ? 'ds-evidence-selected' : ''}`} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }} />)}</div> : loading ? <Spinner label={t('Opening original…','正在打开原件…')} /> : <p>{t('Page preview unavailable.', '无法预览原件。')}</p>}</div>
    </>}
  </section>;
}
