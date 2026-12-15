import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AppShell } from './components/AppShell';

it('keeps the header pinned on scroll, resize, focus and overlays and respects reduced motion', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  let reduced = false;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') && reduced, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const scrollTo = vi.fn(); vi.stubGlobal('scrollTo', scrollTo);
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  const scroll = (y: number) => act(() => { vi.stubGlobal('scrollY', y); document.dispatchEvent(new Event('scroll')); });
  const shortcut = () => host.querySelector<HTMLButtonElement>('[aria-label="Scroll to top"]');
  try {
    await act(async () => root.render(createElement(AppShell, { items: [], children: 'test', search: createElement('input') })));
    scroll(0); expect(shortcut()).toBeNull();
    scroll(window.innerHeight + 100);
    act(() => shortcut()!.click()); expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
    reduced = true; act(() => shortcut()!.click()); expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    for (const role of ['dialog', 'menu']) {
      const overlay = document.createElement('div'); overlay.setAttribute('role', role);
      host.append(overlay); host.querySelector('input')!.focus();
      for (const y of [80, 1200, 1190, 1210, 0]) {
        scroll(y);
        expect(host.querySelector('.ds-shell')!.className).toBe('ds-shell');
        expect(host.querySelector('header')!.hidden).toBe(false);
        expect(!!shortcut()).toBe(y > window.innerHeight);
      }
      overlay.remove();
    }
    scroll(1100); vi.stubGlobal('innerHeight', 1200);
    act(() => window.dispatchEvent(new Event('resize')));
    expect(shortcut()).toBeNull();
  } finally { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); }
});
