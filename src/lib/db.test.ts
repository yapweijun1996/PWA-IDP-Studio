import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';
import { deleteBatch, getBatch, getWindowedState, putWindowedProgress, type WindowedState } from './db';
import { clearLocalData, deleteLocalBatch } from '../ui/storage';
import { imageLimits } from './providers';

beforeEach(async () => { await clearLocalData(); });
const state: WindowedState = {
  plan: { pageCount: 1, window: imageLimits('custom').window, windows: [], segments: [{ pages: [1], document_type: 'purchase_invoice', boundary_status: 'confirmed', confidence: 1 }], failed: [], unassigned: [] },
  results: [{ pages: [1], output: { document_type: 'purchase_invoice', fields: [], line_items: [] } }],
};
it('restores the matching batch and outputs, replaces failed results and isolates batch deletion', async () => {
  const input = invoiceInput(); input.batchId = 'recoverable';
  const batch = buildBatch(input);
  await putWindowedProgress(batch, { ...state, results: [{ pages: [1], output: null, error: 'failed' }] });
  expect((await getWindowedState('recoverable'))?.results[0].error).toBe('failed');
  await putWindowedProgress(batch, state);
  expect(await getBatch('recoverable')).toEqual(batch);
  expect(await getWindowedState('recoverable')).toEqual(state);
  input.batchId = 'other';
  await putWindowedProgress(buildBatch(input), state);
  await deleteBatch('recoverable');
  expect(await getBatch('recoverable')).toBeUndefined();
  expect(await getWindowedState('recoverable')).toBeUndefined();
  expect(await getWindowedState('other')).toEqual(state);
});
it('removes sidecars through UI deletion and storage clearing', async () => {
  const batch = buildBatch(invoiceInput());
  await putWindowedProgress(batch, state);
  await deleteLocalBatch(batch);
  expect(await getWindowedState(batch.batch.batch_id)).toBeUndefined();
  await putWindowedProgress(batch, state);
  await clearLocalData();
  expect(await getBatch(batch.batch.batch_id)).toBeUndefined();
  expect(await getWindowedState(batch.batch.batch_id)).toBeUndefined();
});

it('stores, lists newest first, reads and deletes evaluation runs, and clearing local data removes them', async () => {
  const { putEvalRun, listEvalRuns, getEvalRun, deleteEvalRun } = await import('./db');
  const run = (id: string, started_at: number) => ({ id, testset: { id: 'idp-synth', version: 1, set_hash: 'h' }, scorer_version: '1', app_version: 'dev', model: { provider: 'custom', model: 'q' }, planned: [], results: [], status: 'complete' as const, started_at, updated_at: started_at });
  await putEvalRun(run('old', 1)); await putEvalRun(run('new', 2));
  expect((await listEvalRuns()).map(r => r.id)).toEqual(['new', 'old']);
  await putEvalRun({ ...run('old', 1), status: 'paused' });
  expect((await getEvalRun('old'))?.status).toBe('paused');
  await deleteEvalRun('old');
  expect(await getEvalRun('old')).toBeUndefined();
  await clearLocalData();
  expect(await listEvalRuns()).toEqual([]);
});
