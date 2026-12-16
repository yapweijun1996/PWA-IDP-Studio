import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../ui/Icon';

/** The caller must unmount on success, error or timeout. A modal dialog keeps the old app inert. */
export function BlockingLoader({ label, detail, hint }: { label: string; detail: string; hint: string }) {
  const dialog = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    const siblings = Array.from(document.body.children).filter((el): el is HTMLElement =>
      el instanceof HTMLElement && el !== node && !el.inert);
    const previous = document.activeElement;
    siblings.forEach(el => { el.inert = true; });
    node.focus();
    return () => {
      siblings.forEach(el => { el.inert = false; });
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return createPortal(<div ref={dialog} className="update-loader" tabIndex={-1} role="dialog" aria-modal="true" aria-label={label}>
    <div role="status">
      <Icon name="document" size="lg" />
      <h1>{label}</h1>
      <p>{detail}</p>
      <div className="update-placeholder" aria-hidden="true"><span/><span/><span/></div>
      <small>{hint}</small>
    </div>
  </div>, document.body);
}
