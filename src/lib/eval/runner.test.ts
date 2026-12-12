import { describe, expect, it } from 'vitest';
import { executeRun, newRun, type RunnerDeps } from './runner';
import type { CaseInfo, TestSetManifest } from './testset';
import type { EvalRun } from './run';

const info = (id: string): CaseInfo => ({ id, source: `mix/${id}/source.pdf`, source_sha256: 'x', expected: `mix/${id}/expected.json`, expected_sha256: 'y', quality: 'clean', pages: 1, documents: ['purchase_invoice'], tags: ['t'], noise_pages: [] });
const set: TestSetManifest = { schema: 1, id: 'demo', version: 1, created_at: '', scorer_version: '1', set_hash: 'h', suites: [{ id: 'mix', seed: 1, preset: 'mix', cases: [info('a'), info('b'), info('c')] }] };
const plan = set.suites[0].cases.map(c => ({ suite: 'mix', case_id: c.id }));
const truth = { id: 'a', page_count: 1, noise_pages: [], documents: [{ index: 0, document_type: 'purchase_invoice', page_range: [1, 1] as [number, number], fields: [{ key: 'invoice_no', value: 'A1', page: 1 }], line_items: [] }] };
const right = [{ pages: [1], output: { document_type: 'purchase_invoice', fields: [{ key: 'invoice_no', value: 'A1', page: 1 }], line_items: [] } }];

const deps = (over: Partial<RunnerDeps> = {}): RunnerDeps & { saved: EvalRun[] } => {
  const saved: EvalRun[] = [];
  return { saved, loadCase: async () => ({ file: new File(['x'], 'source.pdf'), expected: truth }), read: async (_f, usage) => { usage.input += 10; usage.output += 5; usage.requests++; return right; }, save: async r => { saved.push(structuredClone(r)); }, now: () => 1000, ...over };
};
const fresh = () => newRun(set, plan, { provider: 'custom', model: 'q' }, 'dev', 'run1', 0);

describe('executeRun', () => {
  it('runs every planned case, records usage and saves after each one', async () => {
    const d = deps();
    const run = await executeRun(fresh(), set, d);
    expect(run.status).toBe('complete');
    expect(run.results.map(r => r.case_id)).toEqual(['a', 'b', 'c']);
    expect(run.results[0]).toMatchObject({ status: 'done', matched: 1, usage: { input: 10, output: 5, requests: 1 } });
    expect(d.saved.length).toBe(4); // three cases and the final status
  });
  it('turns a failing read into an error result and keeps going', async () => {
    let n = 0;
    const run = await executeRun(fresh(), set, deps({ read: async () => { if (n++ === 1) throw new Error('HTTP 429'); return right; } }));
    expect(run.results.map(r => r.status)).toEqual(['done', 'error', 'done']);
    expect(run.results[1]).toMatchObject({ error: 'HTTP 429', missed: 1, matched: 0 });
    expect(run.status).toBe('complete');
  });
  it('treats a test file that fails its checksum as an error, not as a wrong answer', async () => {
    const run = await executeRun(fresh(), set, deps({ loadCase: async () => { throw new Error('checksum differs'); } }));
    expect(run.results.every(r => r.status === 'error' && /checksum/.test(r.error!))).toBe(true);
  });
  it('pauses when aborted, drops the case in flight, and resumes with only the rest', async () => {
    const abort = new AbortController(); let n = 0;
    const d = deps({ read: async (_f, _u, signal) => { if (++n === 2) { abort.abort(); signal.throwIfAborted(); } return right; } });
    const paused = await executeRun(fresh(), set, d, { signal: abort.signal });
    expect(paused.status).toBe('paused');
    expect(paused.results.map(r => r.case_id)).toEqual(['a']);
    const resumed = await executeRun(paused, set, deps());
    expect(resumed.status).toBe('complete');
    expect(resumed.results.map(r => r.case_id)).toEqual(['a', 'b', 'c']);
  });
  it('never runs a case twice', async () => {
    const done = await executeRun(fresh(), set, deps());
    let calls = 0;
    await executeRun(done, set, deps({ read: async () => { calls++; return right; } }));
    expect(calls).toBe(0);
  });
});
