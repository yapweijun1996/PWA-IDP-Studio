import { useLocale } from '../locale';
import { IconButton } from './IconButton';

/** Zero-based index. Only the owner can move the selection or change the issue list. */
export function IssueNavigator({ index, count, disabled, onChange }: {
  index: number; count: number; disabled?: boolean; onChange: (index: number) => void;
}) {
  const { t, zh } = useLocale();
  if (count < 1) return null;
  const position = <span role="status" aria-atomic="true">{zh ? `第 ${index + 1} 项，共 ${count} 项` : `Issue ${index + 1} of ${count}`}</span>;
  if (count === 1) return <div className="ds-issue-nav">{position}</div>;
  return <div className="ds-issue-nav" role="group" aria-label={t('Open issues','待核对的问题')}>
    <IconButton icon="chevron-left" label={t('Previous issue','上一项')} disabled={disabled || index === 0} onClick={() => onChange(index - 1)} />
    {position}
    <IconButton icon="chevron-right" label={t('Next issue','下一项')} disabled={disabled || index >= count - 1} onClick={() => onChange(index + 1)} />
  </div>;
}
