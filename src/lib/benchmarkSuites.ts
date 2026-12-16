import catalog from './benchmarkSuites.json';

export type BenchmarkSuiteId = keyof typeof catalog;

export const benchmarkSuites = Object.entries(catalog) as [BenchmarkSuiteId, (typeof catalog)[BenchmarkSuiteId]][];

export function isBenchmarkSuiteId(value: string): value is BenchmarkSuiteId {
  return Object.hasOwn(catalog, value);
}

export const benchmarkSuiteHref = (id: BenchmarkSuiteId) => id === 'stress' ? '#/stress-tests' : '#/batch-tests/' + id;
