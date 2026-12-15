import { useId, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from '../../ui/Icon';

/** Keeps supporting information in the reading order without a modal. */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return <div className="ds-disclosure">
    <Button variant="ghost" aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
      <Icon name={open ? 'chevron-down' : 'chevron-right'} size="sm" />{label}
    </Button>
    <div id={id} hidden={!open}>{children}</div>
  </div>;
}
