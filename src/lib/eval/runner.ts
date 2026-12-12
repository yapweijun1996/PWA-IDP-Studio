// Runs the cases of an evaluation run one after another, saving after each, so a closed tab or a pause loses at most the case in flight.
// Everything outside this file's logic (loading a case, reading it with the model, storing the run) is passed in, so it runs without a browser.
import { alignDocuments, requiredFieldCount, type PredictedDoc, type TruthDoc } from './align';
import { caseResult, emptyUsage, failedCase, remaining, type EvalCaseResult, type EvalRun, type EvalUsage } from './run';
import type { CaseInfo, ExpectedFile, TestSetManifest } from './testset';
import { findCase } from './testset';

export interface RunnerDeps {
  loadCase(set: TestSetManifest, info: CaseInfo): Promise<{ file: File; expected: ExpectedFile }>;
  /** Reads the file with the model through the app's pipeline and returns the documents it found. Adds its tokens to `usage`. */
  read(file: File, usage: EvalUsage, signal: AbortSignal): Promise<PredictedDoc[]>;
  save(run: EvalRun): Promise<void>;
  now?(): number;
}
export interface RunnerOptions { signal?: AbortSignal; onProgress?(run: EvalRun, current: { suite: string; case_id: string } | null): void }

/** Continues the run with the cases that have no result yet. Returns with status `paused` if aborted, `complete` when nothing is left. */
export async function executeRun(run: EvalRun, set: TestSetManifest, deps: RunnerDeps, opts: RunnerOptions = {}): Promise<EvalRun> {
  const now = deps.now ?? Date.now;
  const signal = opts.signal ?? new AbortController().signal;
  run.status = 'running';
  for (const item of remaining(run)) {
    if (signal.aborted) break;
    const info = findCase(set, item.suite, item.case_id);
    if (!info) { run.results.push(failedCase({ suite: item.suite, case_id: item.case_id, tags: [], quality: '', ms: 0, usage: emptyUsage() }, [], [], 'This case is not in the test set.')); continue; }
    opts.onProgress?.(run, item);
    const usage = emptyUsage(); const started = now();
    const base = { suite: item.suite, case_id: item.case_id, tags: info.tags, quality: info.quality };
    let result: EvalCaseResult;
    try {
      const { file, expected } = await deps.loadCase(set, info);
      const truth = expected.documents;
      try {
        const predicted = await deps.read(file, usage, signal);
        signal.throwIfAborted();
        result = caseResult({ ...base, ms: now() - started, usage }, truth.map(d => d.document_type), alignDocuments(truth, predicted, expected.noise_pages), predicted);
      } catch (e) {
        if (signal.aborted) break; // paused: the case in flight is not recorded and runs again on resume
        result = failedCase({ ...base, ms: now() - started, usage }, truth.map(d => d.document_type), truth.map(requiredFieldCount), e instanceof Error ? e.message : String(e));
      }
    } catch (e) {
      if (signal.aborted) break;
      // The test file itself could not be loaded or failed its checksum: counted as an error, not as a model mistake the user could fix.
      result = failedCase({ ...base, ms: now() - started, usage }, info.documents, info.documents.map(() => 0), e instanceof Error ? e.message : String(e));
    }
    run.results.push(result);
    run.updated_at = now();
    await deps.save(run);
    opts.onProgress?.(run, null);
  }
  run.status = remaining(run).length ? 'paused' : 'complete';
  run.updated_at = now();
  await deps.save(run);
  opts.onProgress?.(run, null);
  return run;
}

export function newRun(set: TestSetManifest, plan: { suite: string; case_id: string }[], model: EvalRun['model'], appVersion: string, id: string, now = Date.now(), price?: EvalRun['price']): EvalRun {
  return { ...(price ? { price } : {}), id, testset: { id: set.id, version: set.version, set_hash: set.set_hash }, scorer_version: set.scorer_version, app_version: appVersion, model, planned: plan, results: [], status: 'running', started_at: now, updated_at: now };
}
export type { TruthDoc };
