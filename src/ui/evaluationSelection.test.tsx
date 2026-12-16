import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { EvaluationPage } from './pages/EvaluationPage';
import { loadManifest, loadRegistry, type RegistryEntry, type TestSetManifest } from '../lib/eval/testset';
import { loadSettings } from '../lib/settings';

vi.mock('../lib/db', () => ({
  listEvalRuns: async () => [],
  listPrivateSets: async () => [{id:'mine', name:'My documents', version:1, cases:[{}],created_at:0}],
}));
vi.mock('../lib/eval/testset', async original => ({
  ...await original<typeof import('../lib/eval/testset')>(), loadRegistry: vi.fn(), loadManifest: vi.fn(),
}));
vi.mock('../lib/eval/privateSets', () => ({
  privateManifest: async () => ({id:'mine',version:1,private:true,suites:[{id:'private',cases:[{id:'invoice'}]}]}),
}));

it.each(['registry','manifest'])('keeps the private run selected when the built-in %s finishes late', async delayed => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  vi.mocked(loadRegistry).mockImplementation(async () => {
    if (delayed === 'registry') await pending;
    return [{id:'built-in',version:1,cases:2} as RegistryEntry];
  });
  vi.mocked(loadManifest).mockImplementation(async () => {
    if (delayed === 'manifest') await pending;
    return {id:'built-in',version:1,suites:[{id:'mix',cases:[{id:'a'},{id:'b'}]}]} as TestSetManifest;
  });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(<EvaluationPage docs={[]} settings={{...loadSettings(),keys:{openai:'test'}}} />));
    const select = host.querySelector('option[value="mine@1"]')!.closest('select')!;
    await act(async () => { select.value = 'mine@1'; select.dispatchEvent(new Event('change',{bubbles:true})); });
    expect(host.textContent).toContain('Start run (1 cases)');
    await act(async () => finish());
    expect(select.value).toBe('mine@1');
    expect(host.textContent).toContain('Start run (1 cases)');
  } finally { act(() => root.unmount()); }
});
