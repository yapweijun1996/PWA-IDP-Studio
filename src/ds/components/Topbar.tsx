import { useLocale } from '../locale';
import type { ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { IconButton } from './IconButton';
/** Sticky shell slots; The header stays visible while the page scrolls. */
export function Topbar({ brand = 'IDP Studio', search, right, onMenuToggle, menuExpanded, showMenu = true, menuControls }: { brand?: ReactNode; search?: ReactNode; right?: ReactNode; onMenuToggle: () => void; menuExpanded?: boolean; showMenu?: boolean; menuControls?: string }) {
  const { t } = useLocale();
  return <header className="ds-topbar">
    {showMenu && <IconButton icon="menu" label={t('Toggle navigation', '打开导航')} aria-expanded={menuExpanded} aria-controls={menuControls} onClick={onMenuToggle} />}
    <strong className="ds-brand"><Icon name="document" size="lg" />{brand}</strong>
    <div className="ds-topbar-search">{search}</div>
    <div className="ds-row">{right}</div>
  </header>;
}
