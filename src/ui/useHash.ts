import { samples, type Sample } from './demo/catalog';
import { isBenchmarkSuiteId, type BenchmarkSuiteId } from '../lib/benchmarkSuites';
import { useEffect, useState } from 'react';

const demoTabs = ['workspace', 'documents', 'review', 'match', 'split'] as const;
export type DemoTab = typeof demoTabs[number];
export type Route = { name: 'home' | 'documents' | 'review' | 'settings' | 'tools' | 'jobs' | 'playground' | 'match' | 'design' | 'notfound' | 'labels' | 'templates' | 'explorer' | 'agents' | 'validation' | 'evaluation' | 'benchmarks' | 'stress-tests' } | { name: 'batch-tests'; suite?: BenchmarkSuiteId } | { name: 'demo'; sample: Sample } | { name: 'demo'; tab: DemoTab } | { name: 'doc'; id: string; transactionId?: string };

/** Studio pages: hash segment -> route name. */
export const STUDIO_ROUTES: Record<string, 'labels' | 'templates' | 'explorer' | 'agents' | 'validation' | 'evaluation' | 'benchmarks' | 'stress-tests' | 'batch-tests'> = { 'stress-tests': 'stress-tests', benchmarks: 'benchmarks', 'batch-tests': 'batch-tests', 'label-studio': 'labels', templates: 'templates', 'json-explorer': 'explorer', 'ai-agents': 'agents', validation: 'validation', evaluation: 'evaluation' };

export function parse(hash: string): Route {
  if (hash === '' || hash === '#' || hash === '#/') return { name: 'home' };
  if (!hash.startsWith('#/')) return { name: 'notfound' };
  const sample = samples.find(item => item.href === hash);
  if (sample) return { name: 'demo', sample };
  const tab = demoTabs.find(key => hash === '#/demo/' + key);
  if (tab) return { name: 'demo', tab };
  const p = hash.slice(2).split('/');
  if (p.length === 1 && ['documents', 'review', 'settings', 'tools', 'jobs', 'playground', 'match', 'design'].includes(p[0])) return { name: p[0] as 'documents' | 'review' | 'settings' | 'tools' | 'jobs' | 'playground' | 'match' | 'design' };
  if (p.length === 1 && Object.hasOwn(STUDIO_ROUTES, p[0])) return { name: STUDIO_ROUTES[p[0]] };
  if (p[0] === 'batch-tests' && p.length === 2 && isBenchmarkSuiteId(p[1])) return { name: 'batch-tests', suite: p[1] };
  if (p[0] === 'doc' && p[1] && p.length <= 3 && (p.length === 2 || p[2])) {
    try { return { name: 'doc', id: decodeURIComponent(p[1]), transactionId: p[2] ? decodeURIComponent(p[2]) : undefined }; }
    catch { return { name: 'notfound' }; }
  }
  return { name: 'notfound' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = (event: HashChangeEvent) => {
      const previous = new URL(event.oldURL).hash;
      const next = location.hash;
      if (!window.dispatchEvent(new CustomEvent('studio:navigate', { cancelable: true, detail: next }))) {
        history.replaceState(null, '', previous || '#/');
        return;
      }
      setRoute(parse(next));
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (hash: string) => {
  location.hash = hash;
};
