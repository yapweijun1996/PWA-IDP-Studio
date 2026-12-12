// Built-in test sets: a versioned folder under public/testsets, locked by registry.json and checked file by file against manifest.json.
import { sha256 } from '../hash';
import type { TruthDoc } from './align';

export interface CaseInfo { id: string; source: string; source_sha256: string; expected: string; expected_sha256: string; quality: string; pages: number; documents: string[]; tags: string[]; noise_pages: number[] }
export interface SuiteInfo { id: string; seed: number; preset: string; cases: CaseInfo[] }
export interface TestSetManifest { /** a set the user built from their own approved documents; stored in this browser, not shipped with the app */ private?: boolean; schema: number; id: string; version: number; created_at: string; scorer_version: string; set_hash: string; suites: SuiteInfo[] }
export interface ExpectedFile { id: string; page_count: number; noise_pages: number[]; documents: TruthDoc[] }
export interface RegistryEntry { id: string; version: number; set_hash: string; scorer_version: string; cases: number }

export const TESTSET_BASE = `${import.meta.env?.BASE_URL ?? '/'}testsets/`;
type Fetch = (url: string) => Promise<Response>;

async function getOk(fetchFn: Fetch, url: string): Promise<Response> {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status}).`);
  return res;
}

export async function loadRegistry(fetchFn: Fetch = fetch): Promise<RegistryEntry[]> {
  return ((await (await getOk(fetchFn, `${TESTSET_BASE}registry.json`)).json()) as { sets: RegistryEntry[] }).sets;
}

/** The manifest must be the one the registry locks: the same id, version and set hash. A mismatch means the set was changed in place. */
export async function loadManifest(entry: RegistryEntry, fetchFn: Fetch = fetch): Promise<TestSetManifest> {
  const manifest = (await (await getOk(fetchFn, `${TESTSET_BASE}${entry.id}/v${entry.version}/manifest.json`)).json()) as TestSetManifest;
  if (manifest.id !== entry.id || manifest.version !== entry.version || manifest.set_hash !== entry.set_hash) {
    throw new Error(`Test set ${entry.id} v${entry.version} does not match its registry entry; it was changed after it was published. Reload the app, and if this continues, publish a new version instead of editing this one.`);
  }
  return manifest;
}

async function checked(fetchFn: Fetch, set: TestSetManifest, path: string, sha: string): Promise<Blob> {
  const blob = await (await getOk(fetchFn, `${TESTSET_BASE}${set.id}/v${set.version}/${path}`)).blob();
  if (await sha256(blob) !== sha) throw new Error(`${path} does not match the published test set (checksum differs). Scores from it would not be comparable.`);
  return blob;
}

export async function loadCase(set: TestSetManifest, info: CaseInfo, fetchFn: Fetch = fetch): Promise<{ file: File; expected: ExpectedFile }> {
  const [source, expected] = await Promise.all([checked(fetchFn, set, info.source, info.source_sha256), checked(fetchFn, set, info.expected, info.expected_sha256)]);
  const type = info.source.endsWith('.pdf') ? 'application/pdf' : info.source.endsWith('.png') ? 'image/png' : source.type;
  return { file: new File([source], info.source.split('/').pop()!, { type }), expected: JSON.parse(await expected.text()) as ExpectedFile };
}

export const findCase = (set: TestSetManifest, suite: string, id: string) => set.suites.find(s => s.id === suite)?.cases.find(c => c.id === id);
export const allCases = (set: TestSetManifest, suites?: string[]) => set.suites.filter(s => !suites || suites.includes(s.id)).flatMap(s => s.cases.map(c => ({ suite: s.id, info: c })));
