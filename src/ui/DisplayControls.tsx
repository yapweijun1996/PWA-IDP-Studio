import { Button, OnlineStatus, useTheme } from '../ds';
import { useLocale } from '../ds/locale';

export function DisplayControls() {
  const { zh, t, update } = useLocale();
  const { dark, setTheme } = useTheme();
  const label = dark ? t('Use light mode', '切换浅色') : t('Use dark mode', '切换深色');
  return <div className="display-controls">
    <OnlineStatus />
    <Button variant="ghost" lang={zh ? 'en' : 'zh-Hans'} onClick={() => update({ zh: !zh })}>{zh ? 'EN' : '中文'}</Button>
    <Button className="theme-switch" variant="ghost" aria-label={label} title={label} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </Button>
  </div>;
}
