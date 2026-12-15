import { act, useCallback, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './theme';
import { Sidebar } from './components/Sidebar';
import { DataTable } from './components/DataTable';
import { Dialog } from './components/Dialog';
import { Tooltip } from './components/Tooltip';
import { Dropzone } from './components/Dropzone';
import { AppShell } from './components/AppShell';
import { EvidenceExcerpt } from './components/EvidenceViewer';
import { ReviewExample } from './DesignExamples';
let container: HTMLDivElement;
let root: Root;
let dark = false;
let mediaListeners: Set<() => void>;
const render = (node: ReactNode) => act(() => root.render(node));
const click = (node: Element) => act(() => { node.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); dark = false; mediaListeners = new Set();
  vi.stubGlobal('matchMedia', (query: string) => ({ get matches() { return query.includes('prefers-color') && dark; }, media: query, addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn), removeEventListener: (_: string, fn: () => void) => mediaListeners.delete(fn) }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
function ThemeControls() { const { theme, setTheme } = useTheme(); return <button onClick={() => setTheme(theme === 'dark' ? 'system' : 'dark')}>{theme}</button>; }
it('keeps the sample evidence read-only, requires a reason and resets local preview state', () => {
  render(<ReviewExample />);
  expect(container.textContent).toContain('Issue 1 of 2');
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Previous issue"]')!.disabled).toBe(true);
  const button = (label: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!;
  const highlight = () => container.querySelector('mark[data-active="true"]')?.textContent;
  expect(highlight()).toBe('SGD 100.00');
  click(button('Use 100.00'));
  expect(document.activeElement).toBe(container.querySelector('input'));
  expect(button('Preview change').disabled).toBe(true);
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Next issue"]')!.disabled).toBe(true);
  click(button('Cancel'));
  expect(document.activeElement?.textContent).toBe('Invoice total');
  click(button('Use 100.00'));
  const input = container.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Checked the original');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => button('Preview change').click());
  expect(container.querySelector('.ds-review-panel [role="status"]')?.textContent).toContain('Changed 120.00 to 100.00');
  expect(highlight()).toBe('SGD 100.00');
  click(button('Reset example'));
  click(container.querySelector<HTMLButtonElement>('[aria-label="Next issue"]')!);
  expect(highlight()).toBe('26 Oct 2026');
  expect(button('Use 2026-10-26')).toBeDefined();
  expect(localStorage.length).toBe(0);
});
describe('evidence excerpt', () => {
  const page = { src: 'page-2.jpg', number: 2, width: 1000, height: 1500 };

  it('keeps a corner value aligned with its page at the edge of the crop', () => {
    render(<EvidenceExcerpt page={page} label="Total" box={{ x: 0.95, y: 0.99, width: 0.05, height: 0.01 }} />);
    const image = container.querySelector('img')!;
    const marker = container.querySelector<HTMLElement>('.ds-evidence-selected')!;
    expect(image.alt).toBe('Original Total area on page 2');
    expect(image.getAttribute('src')).toBe(page.src);
    expect(parseFloat(image.style.width) + parseFloat(image.style.left)).toBeCloseTo(100);
    expect(parseFloat(marker.style.left) + parseFloat(marker.style.width)).toBeCloseTo(100);
    expect(parseFloat(marker.style.top) + parseFloat(marker.style.height)).toBeCloseTo(100);
  });

  it('omits invalid regions instead of showing unrelated pixels', () => {
    for (const width of [0, -1, NaN, 0.5]) {
      render(<EvidenceExcerpt page={page} label="Total" box={{ x: 0.9, y: 0.1, width, height: 0.01 }} />);
      expect(container.querySelector('figure')).toBeNull();
    }
  });
});

describe('theme', () => {
  it('restores persisted choice and follows system changes only in system mode', () => { localStorage.setItem('idp-studio.theme', 'dark'); render(<ThemeProvider><ThemeControls /></ThemeProvider>); expect(document.documentElement.dataset.theme).toBe('dark'); click(container.querySelector('button')!); expect(localStorage.getItem('idp-studio.theme')).toBe('system'); expect(document.documentElement.dataset.theme).toBe('light'); act(() => { dark = true; mediaListeners.forEach(fn => fn()); }); expect(document.documentElement.dataset.theme).toBe('dark'); });
  it('defaults to light and persists an explicit choice', () => { render(<ThemeProvider><ThemeControls /></ThemeProvider>); expect(document.documentElement.dataset.theme).toBe('light'); click(container.querySelector('button')!); expect(localStorage.getItem('idp-studio.theme')).toBe('dark'); act(() => { dark = false; mediaListeners.forEach(fn => fn()); }); expect(document.documentElement.dataset.theme).toBe('dark'); });
});
it('sidebar toggles aria-expanded and restores persisted rail state', () => { const items = [{ href: '#/', label: 'Home', icon: 'home' as const, active: true }]; render(<Sidebar items={items} />); const toggle = container.querySelector('button')!; expect(toggle.getAttribute('aria-expanded')).toBe('true'); click(toggle); expect(toggle.getAttribute('aria-expanded')).toBe('false'); expect(localStorage.getItem('idp-studio.sidebar')).toBe('collapsed'); render(<div />); render(<Sidebar items={items} />); expect(container.querySelector('button')!.getAttribute('aria-expanded')).toBe('false'); expect(container.querySelector('a')!.getAttribute('aria-current')).toBe('page'); });
it('retains the review count and exposes version details in the collapsed rail', () => {
  render(<Sidebar items={[{ href: '#/review', label: 'Review Queue', icon: 'audit-trail', count: 2 }]} footer={<>Version 0.1.0 · Build abc123</>} />);
  expect(container.querySelector('footer')!.textContent).toContain('Version 0.1.0');
  click(container.querySelector('[aria-label="Collapse sidebar"]')!);
  const review = container.querySelector('[aria-label="Review Queue, 2"]')!;
  expect(review.querySelector('.ds-badge')!.textContent).toBe('2');
  expect(container.querySelector('footer')!.textContent).not.toContain('Version 0.1.0');
  const version = container.querySelector<HTMLElement>('[aria-label="Version information"]')!;
  act(() => version.focus());
  const tooltip = container.querySelector('[role="tooltip"]')!;
  expect(tooltip.textContent).toBe('Version 0.1.0 · Build abc123');
  expect(version.getAttribute('aria-describedby')).toBe(tooltip.id);
});
it('keeps the compact review default temporary and respects an explicit sidebar choice', () => {
  const page = (compact: boolean) => <AppShell items={[]} compactRail={compact}><p>Review</p></AppShell>;
  render(page(true));
  expect(container.querySelector('aside.ds-collapsed')).not.toBeNull();
  render(page(false));
  expect(container.querySelector('aside.ds-collapsed')).toBeNull();
  expect(localStorage.getItem('idp-studio.sidebar')).toBeNull();
  render(page(true));
  click(container.querySelector('[aria-label="Expand sidebar"]')!);
  expect(localStorage.getItem('idp-studio.sidebar')).toBe('expanded');
  render(<div />);
  render(page(true));
  expect(container.querySelector('aside.ds-collapsed')).toBeNull();
});

it('AppShell skip link is first tabbable and focuses main without changing hash', () => {
  render(<AppShell items={[{ href: '#/', label: 'Home', icon: 'home' }]}><p>Content</p></AppShell>);
  const skip = container.querySelector<HTMLAnchorElement>('.ds-skip-link')!;
  const tabbable = Array.from(container.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')).find(element => element.tabIndex >= 0)!;
  expect(tabbable).toBe(skip);
  const hash = location.hash;
  click(skip);
  expect(location.hash).toBe(hash);
  expect(document.activeElement).toBe(container.querySelector('main#main-content'));
});
it('AppShell exposes one desktop sidebar toggle and all aria-controls targets resolve', () => {
  render(<AppShell items={[{ href: '#/', label: 'Home', icon: 'home' }]}><p>Content</p></AppShell>);
  const toggles = Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-label]')).filter(button => /sidebar|navigation/i.test(button.getAttribute('aria-label')!));
  expect(toggles).toHaveLength(1);
  expect(toggles[0].getAttribute('aria-label')).toMatch(/sidebar/i);
  for (const control of container.querySelectorAll<HTMLElement>('[aria-controls]')) {
    expect(document.getElementById(control.getAttribute('aria-controls')!)).not.toBeNull();
  }
});
const rows = [{ id: 'b', name: 'Beta' }, { id: 'a', name: 'Alpha' }];
const columns = [{ key: 'name', label: 'Name', render: (row: typeof rows[number]) => row.name, sortValue: (row: typeof rows[number]) => row.name }];
it('table sorts with aria-sort and activates rows with pointer and Enter', () => { const select = vi.fn(); render(<DataTable caption="Files" rows={rows} columns={columns} rowKey={row => row.id} onRowClick={select} selectedKey="a" />); click(container.querySelector('th button')!); expect(container.querySelector('th')!.getAttribute('aria-sort')).toBe('ascending'); expect(container.querySelector('tbody td')!.textContent).toBe('Alpha'); const row = container.querySelector('tbody tr')!; click(row); act(() => { row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }); expect(select.mock.calls).toEqual([[rows[1]], [rows[1]]]); expect(row.getAttribute('aria-selected')).toBe('true'); click(container.querySelector('th button')!); expect(container.querySelector('th')!.getAttribute('aria-sort')).toBe('descending'); expect(container.querySelector('tbody td')!.textContent).toBe('Beta'); });
it('table exposes empty loading and error states', () => { render(<DataTable caption="Files" rows={[]} columns={columns} rowKey={row => row.id} />); expect(container.textContent).toContain('No records'); render(<DataTable caption="Files" rows={[]} columns={columns} rowKey={row => row.id} loading />); expect(container.querySelector('[role="status"]')!.textContent).toContain('Loading Files'); render(<DataTable caption="Files" rows={[]} columns={columns} rowKey={row => row.id} error="Access denied" />); expect(container.querySelector('[role="alert"]')!.textContent).toContain('Access denied'); });
it('table describes sideways overflow only while columns exceed the scroll region', () => {
  const callbacks: Array<() => void> = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
  });
  render(<DataTable caption="Files" rows={rows} columns={columns} rowKey={row => row.id} />);
  const region = container.querySelector<HTMLElement>('[role="region"]')!;
  let scrollWidth = 300;
  Object.defineProperty(region, 'scrollWidth', { configurable: true, get: () => scrollWidth });
  Object.defineProperty(region, 'clientWidth', { configurable: true, value: 200 });
  act(() => callbacks[0]());
  const hint = container.querySelector('span.ds-muted')!;
  expect(hint.textContent).toBe('Scroll sideways to see more columns');
  expect(region.getAttribute('aria-describedby')).toBe(hint.id);
  expect(hint.hasAttribute('role')).toBe(false);
  expect(hint.hasAttribute('aria-live')).toBe(false);
  scrollWidth = 200;
  act(() => callbacks[0]());
  expect(container.querySelector('span.ds-muted')).toBeNull();
  expect(region.hasAttribute('aria-describedby')).toBe(false);
});
it('table keeps captions visible by default and preserves hidden captions in the DOM', () => {
  render(<DataTable caption="Files" rows={rows} columns={columns} rowKey={row => row.id} />);
  const caption = container.querySelector('caption')!;
  expect(caption.textContent).toBe('Files');
  expect(caption.classList.contains('ds-visually-hidden')).toBe(false);
  render(<DataTable caption="Files" rows={rows} columns={columns} rowKey={row => row.id} captionHidden />);
  expect(container.querySelector('caption')?.textContent).toBe('Files');
  expect(container.querySelector('caption')?.classList.contains('ds-visually-hidden')).toBe(true);
});
function DialogExample() { const [open, setOpen] = useState(false); const close = useCallback(() => setOpen(false), []); return <><button onClick={() => setOpen(true)}>Open</button><Dialog open={open} onClose={close} title="Edit"><input aria-label="Name" /><button>Save</button></Dialog></>; }
it('dialog traps focus, closes on Escape and returns focus', () => { render(<DialogExample />); const trigger = container.querySelector('button')!; trigger.focus(); click(trigger); expect(document.querySelector('[role="dialog"]')).not.toBeNull(); expect(document.body.style.overflow).toBe('hidden'); const close = document.querySelector<HTMLButtonElement>('[aria-label="Close dialog"]')!; expect(document.activeElement).toBe(close); act(() => { close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true })); }); expect(document.activeElement?.textContent).toBe('Save'); act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); expect(document.querySelector('[role="dialog"]')).toBeNull(); expect(document.activeElement).toBe(trigger); expect(document.body.style.overflow).not.toBe('hidden'); });
it('tooltip opens on focus and dismisses on Escape', () => { render(<Tooltip text="Useful help"><button>Help</button></Tooltip>); const trigger = container.querySelector('button')!; act(() => trigger.focus()); expect(container.querySelector('[role="tooltip"]')!.textContent).toBe('Useful help'); act(() => { trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); expect(container.querySelector('[role="tooltip"]')).toBeNull(); });
it('dropzone filters chooser files by extension and MIME and respects multiple', () => { const report = vi.fn(); render(<Dropzone accept=".pdf,image/*" multiple onFiles={report} />); const input = container.querySelector('input')!; const pdf = new File(['pdf'], 'invoice.PDF', { type: 'application/pdf' }); const image = new File(['png'], 'scan.png', { type: 'image/png' }); const text = new File(['txt'], 'notes.txt', { type: 'text/plain' }); Object.defineProperty(input, 'files', { configurable: true, value: [pdf, text, image] }); act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); }); expect(report).toHaveBeenCalledWith([pdf, image]); expect(container.querySelector('[role="status"]')!.textContent).toContain('not accepted'); render(<Dropzone accept=".pdf" onFiles={report} />); Object.defineProperty(container.querySelector('input')!, 'files', { configurable: true, value: [pdf, pdf] }); act(() => { container.querySelector('input')!.dispatchEvent(new Event('change', { bubbles: true })); }); expect(report.mock.calls.at(-1)).toEqual([[pdf]]); });

it('mobile drawer traps focus and restores the topbar trigger after Escape', async () => {
  let mobile = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query.includes('max-width') && mobile; },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  render(<AppShell items={[{ href: '#/', label: 'Home', icon: 'home' }]}><p>Content</p></AppShell>);
  act(() => { mobile = true; listeners.forEach(listener => listener()); });
  const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Toggle navigation"]')!;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  act(() => trigger.focus());
  click(trigger);
  await act(async () => {});
  const drawer = container.querySelector('aside')!;
  expect(drawer.getAttribute('aria-modal')).toBe('true');
  expect(document.body.style.overflow).toBe('hidden');
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Close navigation');
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(drawer.hidden).toBe(true);
  expect(document.activeElement).toBe(trigger);
  expect(document.body.style.overflow).not.toBe('hidden');
  expect(trigger.getAttribute('aria-controls')).toBe(drawer.id);
  expect(container.querySelector('[aria-label="Close navigation"]')?.getAttribute('aria-controls')).toBe(drawer.id);
  act(() => { trigger.focus(); });
  click(trigger);
  await act(async () => {});
  act(() => { mobile = false; listeners.forEach(listener => listener()); });
  expect(document.body.style.overflow).not.toBe('hidden');
  act(() => { mobile = true; listeners.forEach(listener => listener()); });
  expect(container.querySelector<HTMLButtonElement>('[aria-label="Toggle navigation"]')!.getAttribute('aria-expanded')).toBe('false');
  expect(container.querySelector('aside')!.hidden).toBe(true);
  await act(async () => {});
});

it('tooltip description is attached to the focused trigger', () => {
  render(<Tooltip text="Explains the action"><button>Action</button></Tooltip>);
  const trigger = container.querySelector('button')!;
  act(() => trigger.focus());
  const tooltip = container.querySelector('[role="tooltip"]')!;
  expect(trigger.getAttribute('aria-describedby')).toBe(tooltip.id);
});
