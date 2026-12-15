import { useRef, useState, type CSSProperties } from 'react';
import { Badge, Button, Field, Icon, Input, IssueNavigator, ReviewPanel } from './index';

const issues = [
  { label: 'Invoice total', title: 'Total mismatch', extracted: '120.00', source: '100.00', hint: 'The two lines add up to SGD 100.00. Check the highlighted total.' },
  { label: 'Invoice date', title: 'Confirm date', extracted: '26/10/2026', source: '2026-10-26', hint: 'The printed date is 26 Oct 2026. Use year, month, day.' },
];

/** A local state preview. No transaction, validation or approval is performed here. */
export function ReviewExample() {
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<'review' | 'reason' | 'preview'>('review');
  const [reason, setReason] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const complete = step === 'preview';
  const issue = issues[index];
  function returnToSummary(next: 'preview' | 'review') {
    setStep(next);
    setReason('');
    heading.current?.focus();
  }

  return <section className="ds-example" aria-label="Split Workspace example">
    <header className="ds-row ds-row-between">
      <div className="ds-row"><h2>Split Workspace</h2><Badge>Sample</Badge></div>
      <IssueNavigator index={index} count={issues.length} disabled={step === 'reason'}
        onChange={next => { setStep('review'); setIndex(next); }} />
    </header>
    <div className="ds-example-split">
      <div className="ds-example-viewer">
        <div className="ds-row ds-muted"><Icon name="document" size="sm" /> INV-1048.pdf · Original</div>
        <article className="ds-example-paper" aria-label="Original invoice">
          <div className="ds-row ds-row-between"><strong>Northline Supply</strong><span>INVOICE</span></div>
          <div className="ds-row ds-row-between">INV-1048 <mark data-active={index === 1}>26 Oct 2026</mark></div>
          <div className="ds-row ds-row-between"><span>Desk lamp × 2</span><span>80.00</span></div>
          <div className="ds-row ds-row-between"><span>Cable tray × 1</span><span>20.00</span></div>
          <strong className="ds-row ds-row-between">Total <mark data-active={index === 0}>SGD 100.00</mark></strong>
        </article>
      </div>
      <div className="ds-example-inspector">
        <div className="ds-row ds-row-between"><h3 ref={heading} tabIndex={-1}>{issue.label}</h3><span className="ds-muted">Preview only</span></div>
        <ReviewPanel tone={complete ? 'success' : 'warning'}
          title={complete ? 'Correction preview' : issue.title}
          description={complete ? `Changed ${issue.extracted} to ${issue.source} in this example only.` : issue.hint}>
          {complete ? <Button onClick={() => returnToSummary('review')}>Reset example</Button> :
            step === 'reason' ? <form onSubmit={event => { event.preventDefault(); if (reason.trim()) returnToSummary('preview'); }}>
              <span>Change {issue.extracted} to <strong>{issue.source}</strong></span>
              <Field label="Correction reason"><Input autoFocus required value={reason} onChange={event => setReason(event.target.value)} /></Field>
              <div className="ds-row">
                <Button type="submit" variant="primary" disabled={!reason.trim()}>Preview change</Button>
                <Button onClick={() => returnToSummary('review')}>Cancel</Button>
              </div>
            </form> :
            <div className="ds-row ds-row-between">
              <span>Extracted <strong>{issue.extracted}</strong></span>
              <Button variant="primary" onClick={() => setStep('reason')}>Use {issue.source}</Button>
            </div>}
        </ReviewPanel>
      </div>
    </div>
  </section>;
}

const colors = ['rail', 'primary', 'selected', 'surface-alt', 'info', 'success', 'warning', 'danger'];
const typeScale = [
  ['title', 'Invoice review'], ['lg', 'Line items'], ['body', 'Check the highlighted total.'], ['sm', 'Page 1 of 2'],
];

export function Foundations() {
  return <section className="ds-foundations" aria-label="Design foundations">
    <h2>Color roles</h2>
    <div className="ds-color-scale">
      {colors.map(name => <div key={name}>
        <span style={{ '--sample-color': `var(--${name})` } as CSSProperties} />
        <code>--{name}</code>
      </div>)}
    </div>
    <div className="ds-scale-grid">
      <div><h2>Typography</h2>
        {typeScale.map(([size, example]) => <div className="ds-row ds-row-between" key={size}>
          <span className={`ds-type-${size}`}>{example}</span><code>--font-{size}</code>
        </div>)}
      </div>
      <div><h2>Spacing</h2>
        <div className="ds-space-scale">
          {Array.from({ length: 8 }, (_, i) => <span key={i} style={{ '--sample-space': `var(--space-${i + 1})` } as CSSProperties}>
            <code>--space-{i + 1}</code>
          </span>)}
        </div>
      </div>
    </div>
  </section>;
}
