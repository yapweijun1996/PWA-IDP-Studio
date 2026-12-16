import { useState } from 'react';
import { Button, Icon, Tooltip } from '../ds';
import { useLocale } from '../ds/locale';
import { updates, useUpdateState } from './updates';
import { APP_VERSION, BUILD_ID } from './version';

export function VersionButton({ rail, busy }: { rail: boolean; busy: boolean }) {
  const { t } = useLocale();
  const { phase, target } = useUpdateState();
  const [checked, setChecked] = useState(false);
  const available = phase === 'available';
  const label = available ? (busy ? t('Finish extraction first','请等待提取完成') : t('Update now','立即更新') + (target ? ' · v' + target : ''))
    : phase === 'checking' ? t('Checking…','检查中…')
    : phase === 'unsupported' ? t('Updates unavailable','不支持更新')
    : checked && phase === 'failed' ? t('Check failed · Retry','检查失败 · 重试')
    : checked && phase === 'ready' ? t('Up to date · Check again','已是最新 · 再次检查')
    : t('Check for updates','检查更新');
  const version = t('Version','版本') + ' ' + APP_VERSION + ' · ' + t('Build','构建') + ' ' + BUILD_ID;
  const button = <Button variant="ghost" className="version-button" aria-label={label + ' · ' + version}
    disabled={phase === 'checking' || phase === 'updating' || phase === 'unsupported' || (available && busy)}
    onClick={() => {
      if (available) void updates.apply();
      else { setChecked(true); void updates.check(); }
    }}>
    <Icon name={available ? 'download' : 'refresh'} size="sm" />
    {!rail && <span><strong>{label}</strong><small>{version}</small></span>}
  </Button>;
  return rail ? <Tooltip text={label + ' · v' + APP_VERSION}>{button}</Tooltip> : button;
}
