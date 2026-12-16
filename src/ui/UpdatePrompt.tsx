import { useEffect } from 'react';
import { BlockingLoader, Button, Toast } from '../ds';
import { useLocale } from '../ds/locale';
import { updates, useUpdateState } from './updates';
import { APP_VERSION } from './version';

export function UpdatePrompt({ busy = false }: { busy?: boolean }) {
  const state = useUpdateState();
  const { t } = useLocale();
  useEffect(() => { updates.start(); }, []);
  const failed = state.phase === 'failed' && state.message.startsWith('Update failed');
  if (state.phase === 'updating') return <BlockingLoader
    label={t('Updating IDP Studio…','正在更新 IDP Studio…')}
    detail={'v' + APP_VERSION + (state.target ? ' → v' + state.target : '')}
    hint={t('This page will reload automatically.','安装完成后会自动刷新页面。')} />;
  if (state.phase !== 'available' && !failed) return null;
  return <Toast label={t('App update','应用更新')}>
    <div className="ds-row">
      <span>{failed ? t('Update failed. Try again.','更新失败，请重试。') : t('A newer version is available','发现可用更新')}{state.target && ' · v' + state.target}</span>
      <Button disabled={busy} variant="primary" onClick={() => void updates.apply()}>{failed ? t('Retry','重试') : t('Update now','立即更新')}</Button>
      {busy && <small>{t('Finish extraction before updating.','请等待提取完成后再更新。')}</small>}
    </div>
  </Toast>;
}
