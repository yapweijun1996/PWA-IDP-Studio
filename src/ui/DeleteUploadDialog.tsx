import { useLocale } from '../ds/locale';
import { useState } from 'react';
import type { Batch } from '../contract/types';
import { Button, Dialog } from '../ds';
import { deleteLocalBatch } from './storage';

/** Confirms removing one upload from this browser. The caller owns refreshing and showing the error message. */
export function DeleteUploadDialog({ batch, onClose, onDeleted, onError }: { batch?: Batch; onClose: () => void; onDeleted?: () => void | Promise<void>; onError: (message: string) => void }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  return <Dialog open={!!batch} onClose={() => !busy && onClose()} title={t('Delete upload?','删除上传文件？')}>
    <p>{batch?.source_files[0].filename}{t(' and its batch will be removed from this browser only, including its legacy source record if migrated. Originals referenced by another batch or unrelated legacy record are kept. Provider-side data is not deleted.', ' 及其批次和已迁移的旧版记录将从此浏览器中删除。其他批次或无关记录引用的原件将保留。服务商的数据不受影响。')}</p>
    <Button disabled={busy} onClick={onClose}>{t('Cancel','取消')}</Button><Button variant="danger" disabled={busy} onClick={async () => { if (!batch) return; setBusy(true); try { await deleteLocalBatch(batch); await onDeleted?.(); onClose(); } catch (e) { onError(String(e)); } finally { setBusy(false); } }}>{t('Delete','删除')}</Button>
  </Dialog>;
}
