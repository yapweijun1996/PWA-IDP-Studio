import { useLocale } from '../locale';
import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/icons.generated';
import { IconButton } from './IconButton';
import { Badge } from './Badge';
import { Tooltip } from './Tooltip';
import { useModalFocus } from './useModalFocus';
import { useMobile } from '../useMobile';
export interface SidebarItem { href: string; label: string; icon: IconName; section?: string; active?: boolean; disabled?: boolean; reason?: string; count?: number }
export interface SidebarProps { id?: string; items: readonly SidebarItem[]; footer?: ReactNode | ((rail: boolean) => ReactNode); mobileOpen?: boolean; onMobileClose?: () => void; compactByDefault?: boolean; collapsed?: boolean; onToggle?: () => void; onCollapsedChange?: (collapsed: boolean) => void }
/** Desktop rail persists independently of routes; phone navigation is a modal drawer. */
export function Sidebar({ id, items, footer, mobileOpen = false, onMobileClose, compactByDefault = false, collapsed: controlledCollapsed, onToggle, onCollapsedChange }: SidebarProps) {
  const { t } = useLocale();
  const [localCollapsed, setLocalCollapsed] = useState<boolean | undefined>(() => {
    try {
      const saved = localStorage.getItem('idp-studio.sidebar');
      return saved === 'collapsed' ? true : saved === 'expanded' ? false : undefined;
    } catch { return undefined; }
  });
  // A route default is temporary. Persist only a chosen or controlled preference.
  const preference = controlledCollapsed ?? localCollapsed;
  const collapsed = preference ?? compactByDefault;
  const toggle = () => { if (onToggle) onToggle(); else setLocalCollapsed(!collapsed); };
  const mobile = useMobile();
  const reasonId = useId();
  const ref = useRef<HTMLElement>(null);
  const close = useCallback(() => onMobileClose?.(), [onMobileClose]);
  useModalFocus(mobile && mobileOpen, ref, close);
  useEffect(() => {
    if (preference === undefined) return;
    try { localStorage.setItem('idp-studio.sidebar', preference ? 'collapsed' : 'expanded'); } catch { /* Optional. */ }
  }, [preference]);
  useEffect(() => { onCollapsedChange?.(collapsed); }, [collapsed, onCollapsedChange]);
  const rail = collapsed && !mobile;
  return (
    <>
      {mobile && mobileOpen && <div className="ds-sidebar-backdrop" onClick={close} aria-hidden="true" />}
      <aside ref={ref} id={id}
        className={`ds-sidebar ${rail ? 'ds-collapsed' : ''} ${mobileOpen ? 'ds-drawer-open' : ''}`}
        role={mobile && mobileOpen ? 'dialog' : undefined}
        aria-modal={mobile && mobileOpen ? true : undefined}
        aria-label={t('Main navigation', '主导航')} tabIndex={-1} hidden={mobile && !mobileOpen}>
        <div className="ds-sidebar-header">
          {!rail && <strong>{t('Workspace', '工作区')}</strong>}
          <IconButton icon={mobile ? 'close' : rail ? 'chevron-right' : 'chevron-left'}
          label={mobile ? t('Close navigation','关闭导航') : rail ? t('Expand sidebar','展开侧栏') : t('Collapse sidebar','收起侧栏')}
          aria-expanded={mobile ? mobileOpen : !collapsed} aria-controls={id}
          onClick={() => mobile ? close() : toggle()} /></div>
        <nav aria-label={t('Main','主菜单')}>{items.map(item => {
          const reason = item.reason ?? 'Coming soon';
          const content = (
            <a className={`ds-nav ${item.active ? 'ds-active' : ''}`}
              href={item.disabled ? undefined : item.href}
              role={item.disabled ? 'link' : undefined}
              tabIndex={item.disabled ? 0 : undefined}
              aria-label={rail ? `${item.label}${item.count !== undefined ? `, ${item.count}` : ''}` : undefined}
              aria-current={item.active ? 'page' : undefined}
              aria-disabled={item.disabled || undefined}
              aria-describedby={item.disabled ? `${reasonId}-${item.href}` : undefined}
              onClick={event => {
                if (item.disabled) event.preventDefault();
                else if (mobile) close();
              }}>
              <Icon name={item.icon} />
              {!rail && <span>{item.label}</span>}
              {item.count !== undefined && <Badge>{item.count}</Badge>}
              {item.disabled && <><span id={`${reasonId}-${item.href}`} className="ds-visually-hidden">{reason}</span>{!rail && <Badge>Coming soon</Badge>}</>}
            </a>
          );
          return <Fragment key={item.href}>
            {item.section && <span className="ds-nav-section">{!rail && item.section}</span>}
            {rail || item.disabled ? <Tooltip text={item.disabled ? `${item.label}: ${reason}` : `${item.label}${rail && item.count !== undefined ? ` (${item.count})` : ''}`}>{content}</Tooltip> : content}
          </Fragment>;
        })}</nav>
        {footer && <footer>{typeof footer === 'function' ? footer(rail) : rail ? <Tooltip text={footer}><span className="ds-sidebar-version" tabIndex={0} role="img" aria-label="Version information"><Icon name="info" /></span></Tooltip> : footer}</footer>}
      </aside>
    </>
  );
}
