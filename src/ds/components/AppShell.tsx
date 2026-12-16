import { useCallback, useEffect, useRef, useState, useId, type ReactNode } from 'react';
import { Sidebar, type SidebarItem } from './Sidebar';
import { Topbar } from './Topbar';
import { useMobile } from '../useMobile';
import { useShowScrollTop } from '../useShowScrollTop';
import { useLocale } from '../locale';
import { ScrollTopButton } from './ScrollTopButton';
/** Layout-only shell. Navigation and data remain caller-owned. */
export function AppShell({ children, items, search, right, footer, brand, compactRail }: { compactRail?: boolean; children: ReactNode; items: readonly SidebarItem[]; search?: ReactNode; right?: ReactNode; footer?: ReactNode | ((rail: boolean) => ReactNode); brand?: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobile = useMobile();
  useEffect(() => { if (!mobile) setMobileOpen(false); }, [mobile]);
  const sidebarId = useId();
  const mainRef = useRef<HTMLElement>(null);
  const close = useCallback(() => setMobileOpen(false), []);
  const toggle = () => setMobileOpen(previous => !previous);
  const showTop = useShowScrollTop();
  const { t } = useLocale();
  return <div className="ds-shell">
    <a className="ds-skip-link" href="#main-content" onClick={event => { event.preventDefault(); mainRef.current?.focus(); }}>{t('Skip to main content', '跳至主要内容')}</a>
    <div className="ds-safe-top" aria-hidden="true" />
    <Topbar brand={brand} search={search} right={right} onMenuToggle={toggle} menuExpanded={mobileOpen} showMenu={mobile} menuControls={sidebarId} />
    <div className="ds-shell-body">
      <Sidebar id={sidebarId} items={items} footer={footer} compactByDefault={compactRail} mobileOpen={mobileOpen} onMobileClose={close} />
      <main ref={mainRef} id="main-content" tabIndex={-1} className="ds-workspace">{children}</main>
    </div>
    <ScrollTopButton visible={showTop} />
  </div>;
}
