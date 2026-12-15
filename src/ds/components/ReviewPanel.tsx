import { useId, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';

interface ReviewPanelProps {
  tone: 'warning' | 'success';
  title: string;
  description: string;
  navigation?: ReactNode;
  children?: ReactNode;
}

/** The caller supplies the decision and controls. Only the summary is a live region. */
export function ReviewPanel({ tone, title, description, navigation, children }: ReviewPanelProps) {
  const id = useId();
  return (
    <section className={`ds-review-panel ds-review-${tone}`} aria-labelledby={id}>
      <div className="ds-review-summary">
        <div role="status" aria-atomic="true">
          <strong className={`ds-tone-${tone}`} id={id}>
            <Icon name={tone === 'warning' ? 'alert' : 'check'} /> {title}
          </strong>
          <p>{description}</p>
        </div>
        {navigation}
      </div>
      {children}
    </section>
  );
}
