// A private test set: documents the user reviewed and approved, kept in this browser. It is immutable like a built-in set: to change it, make a new one.
import { sha256Text } from '../hash';
import { SCORER_VERSION } from './score';
import type { Batch } from '../../contract/types';
import { expectedFromBatch } from './fromBatch';
import type { CaseInfo, ExpectedFile, TestSetManifest } from './testset';

export interface PrivateCase { id: string; filename: string; media_type: string; file: Blob; expected: ExpectedFile; source_sha256: string }
export interface PrivateSet { id: string; name: string; created_at: number; set_hash: string; cases: PrivateCase[] }
export const PRIVATE_SUITE = 'mine';

const stable = (c: PrivateCase) => JSON.stringify([c.id, c.source_sha256, c.expected]);
const hashSet = async (cases: PrivateCase[]) => sha256Text(cases.map(stable).join('\n'));

/** Builds a set from approved batches. Returns the batches that cannot be used with the reason, so the page can tell the user what to approve. */
export async function buildPrivateSet(name: string, batches: { batch: Batch; file: Blob | undefined }[], now = Date.now()): Promise<{ set?: PrivateSet; skipped: { filename: string; reason: string }[] }> {
  const cases: PrivateCase[] = []; const skipped: { filename: string; reason: string }[] = [];
  for (const { batch, file } of batches) {
    const source = batch.source_files[0]; const filename = source?.filename ?? batch.batch.batch_id;
    if (!source || !file) { skipped.push({ filename, reason: 'The original file is missing from this browser.' }); continue; }
    const result = expectedFromBatch(batch);
    if (!result.ok) { skipped.push({ filename, reason: result.reason }); continue; }
    cases.push({ id: batch.batch.batch_id, filename, media_type: source.media_type, file, expected: result.expected, source_sha256: source.sha256 });
  }
  if (!cases.length) return { skipped };
  return { skipped, set: { id: `mine_${crypto.randomUUID()}`, name: name.trim() || 'My documents', created_at: now, set_hash: await hashSet(cases), cases } };
}

export async function privateManifest(set: PrivateSet): Promise<TestSetManifest> {
  const cases: CaseInfo[] = await Promise.all(set.cases.map(async c => ({
    id: c.id, source: c.filename, source_sha256: c.source_sha256, expected: 'expected.json', expected_sha256: await sha256Text(JSON.stringify(c.expected)),
    quality: 'own', pages: c.expected.page_count, documents: c.expected.documents.map(d => d.document_type), tags: ['own', ...new Set(c.expected.documents.map(d => d.document_type))], noise_pages: [],
  })));
  return { private: true, schema: 1, id: set.id, version: 1, created_at: new Date(set.created_at).toISOString(), scorer_version: SCORER_VERSION, set_hash: set.set_hash, suites: [{ id: PRIVATE_SUITE, seed: 0, preset: 'private', cases }] };
}

export function loadPrivateCase(set: PrivateSet, info: CaseInfo): { file: File; expected: ExpectedFile } {
  const c = set.cases.find(x => x.id === info.id);
  if (!c) throw new Error(`${info.id} is not in this private set.`);
  return { file: new File([c.file], c.filename, { type: c.media_type }), expected: c.expected };
}
