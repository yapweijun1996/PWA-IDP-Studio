import { Button, Notice } from '../ds';
import { useLocale } from '../ds/locale';
import { recipientFor, setupProblem } from '../lib/providers';
import type { Settings } from '../lib/settings';

export function PendingUpload({ id, files, settings, busy, onStart, onDiscard }: {
  id?: string; files: File[]; settings: Settings; busy: boolean; onStart: () => void; onDiscard?: () => void;
}) {
  const { t } = useLocale();
  const problem = setupProblem(settings);
  return <section id={id} className="studio-pending ds-sheet" aria-label={t('Waiting for extraction','等待提取')}>
    <h2>{t('Waiting for extraction','等待提取')} · {files.length}</h2>
    <ul>{files.map((file, index) => <li key={index}>{file.name}</li>)}</ul>
    <p>{t('Files stay in this tab until you start extraction, discard them or reload.', '临时文件只保留在本标签页，刷新后会清空。')}</p>
    {problem && <Notice>{t(problem, '连接提取服务后即可继续。')} <a href="#/settings">{t('Open settings','打开设置')}</a></Notice>}
    {!problem && <p>{t('Pages will be sent to','提取时页面会发送至')} <strong>{recipientFor(settings)}</strong>.</p>}
    <div className="ds-row">
      <Button variant="primary" disabled={busy || !!problem} onClick={onStart}>{t('Start extraction','开始提取')}</Button>
      <Button disabled={busy} onClick={onDiscard}>{t('Discard selection','取消选择')}</Button>
    </div>
  </section>;
}
