import { useLocale } from '../../ds/locale';
import { useState } from 'react';
import type { Batch } from '../../contract/types';
import { Button, Card, Checkbox, Field, Input, Notice } from '../../ds';
import { deletePrivateSet, getFile, putPrivateSet } from '../../lib/db';
import { buildPrivateSet, type PrivateSet } from '../../lib/eval/privateSets';
import { expectedFromBatch } from '../../lib/eval/fromBatch';

/** Turns documents the user approved in Review into a private test set: their approved values are the answers. */
export function MyDocuments({ docs, sets, onChanged, disabled }: { docs: Batch[]; sets: PrivateSet[]; onChanged: () => Promise<void>; disabled: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const { t } = useLocale();
  const [name, setName] = useState('');
  const [message, setMessage] = useState<{ tone: 'info' | 'warning' | 'error'; text: string }>();
  const [busy, setBusy] = useState(false);
  const rows = docs.map(b => ({ batch: b, check: expectedFromBatch(b) }));
  const usable = rows.filter(r => r.check.ok);

  async function create() {
    setBusy(true); setMessage(undefined);
    try {
      const chosen = await Promise.all(usable.filter(r => picked.includes(r.batch.batch.batch_id)).map(async r => ({ batch: r.batch, file: await getFile(r.batch.source_files[0].file_id) })));
      const { set, skipped } = await buildPrivateSet(name, chosen);
      if (set) await putPrivateSet(set);
      await onChanged(); setPicked([]); setName('');
      setMessage(set ? { tone: skipped.length ? 'warning' : 'info', text: `Created “${set.name}” with ${set.cases.length} document${set.cases.length === 1 ? '' : 's'}.${skipped.length ? ` Skipped: ${skipped.map(s => `${s.filename} (${s.reason})`).join('; ')}` : ''}` } : { tone: 'error', text: `Nothing was added. ${skipped.map(s => `${s.filename}: ${s.reason}`).join('; ')}` });
    } catch (e) { setMessage({ tone: 'error', text: String((e as Error).message ?? e) }); }
    setBusy(false);
  }

  return <Card><h2>{t('My documents','我的单据')}</h2>
    <p>{t('Build a private test set from documents you have approved in Review. Your approved values become the answers, so only documents a person checked can be used. A set cannot be edited: to change it, create a new one. Scores from different sets are not comparable.', '可用已批准的单据建立私人测试集。审核值作为标准答案。更改内容需要建立新测试集，结果只能在同一测试集内比较。')}</p>
    {message && <Notice tone={message.tone}>{message.text}</Notice>}
    {docs.length === 0 ? <p className="ds-muted">{t('Upload and approve some documents first.','请先上传并批准单据。')}</p> : <fieldset className="ds-field"><legend>{t('Documents','单据')}</legend>
      {rows.map(({ batch, check }) => <div key={batch.batch.batch_id}>
        <Checkbox label={batch.source_files[0]?.filename ?? batch.batch.batch_id} checked={picked.includes(batch.batch.batch_id)} disabled={!check.ok || disabled || busy} onChange={e => setPicked(e.target.checked ? [...picked, batch.batch.batch_id] : picked.filter(x => x !== batch.batch.batch_id))} />
        {!check.ok && <span className="ds-muted"> {check.reason}</span>}
      </div>)}
    </fieldset>}
    <Field label={t("Set name","测试集名称")}><Input value={name} placeholder={t("My documents","我的单据")} onChange={e => setName(e.target.value)} /></Field>
    <Button variant="primary" disabled={!picked.length || disabled || busy} loading={busy} onClick={() => void create()}>{t("Create test set","创建测试集")} ({picked.length})</Button>
    {sets.length > 0 && <ul aria-label="My test sets">{sets.map(s => <li key={s.id} className="ds-row">{s.name} · {s.cases.length} documents · {new Date(s.created_at).toLocaleDateString()} <Button variant="danger" disabled={disabled} onClick={async () => { await deletePrivateSet(s.id); await onChanged(); }}>{t('Delete','删除')}</Button></li>)}</ul>}
  </Card>;
}
