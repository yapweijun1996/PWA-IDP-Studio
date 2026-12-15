import { useState } from 'react';
import type { Issue } from '../contract/types';
import { Button, Dialog, Field, Input, Notice } from '../ds';
import { ruleName } from './labels';
import { useLocale } from '../ds/locale';

export function IssueDecisionDialog({ issue, busy, error, onClose, onSave }: {
  issue: Issue; busy: boolean; error: string; onClose: () => void; onSave: (reason: string) => void;
}) {
  const { t, zh } = useLocale();
  const [reason, setReason] = useState('');
  const reopen = issue.status === 'waived';
  return <Dialog open onClose={() => { if (!busy) onClose(); }} title={reopen ? t('Reopen issue','重新打开问题') : t('Waive issue','豁免问题')}>
    <p>{ruleName(issue.rule_code, zh)}</p>
    <Field label={t('Waiver reason',reopen ? '重新打开的原因' : '豁免原因')} hint={t('At least 10 characters. The decision is recorded in the review history.', '请至少填写 10 个字符。此决定将保留在审核记录中。')}>
      <Input value={reason} onChange={e => setReason(e.target.value)} />
    </Field>
    {error && <Notice tone="error">{error}</Notice>}
    <Button disabled={busy || reason.trim().length < 10} onClick={() => onSave(reason)}>{reopen ? t('Save reopen','确认重新打开') : t('Save waiver','确认豁免')}</Button>
  </Dialog>;
}
