#!/usr/bin/env node
// Publishes a generated synthetic set as an immutable, versioned test set the app can serve:
//   node scripts/testset/build.mjs --version=1 --suite=mix=test/synth --suite=bundles=test/synth-bundles --suite=hard=test/synth-hard
// Copies each case's source file and expected.json to public/testsets/idp-synth/v<N>/<suite>/<case>/, writes manifest.json, and registers the
// set hash in public/testsets/registry.json. Refuses to touch a version that already exists: change the content, bump the version.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { fileHash, setHash } from './lib.mjs';
import { SCORER_VERSION } from '../../src/lib/eval/score.ts';

const argv = process.argv.slice(2);
const opt = name => argv.filter(a => a.startsWith(`--${name}=`)).map(a => a.slice(name.length + 3));
const id = opt('id')[0] ?? 'idp-synth'; const version = Number(opt('version')[0]);
if (!Number.isInteger(version) || version < 1) throw new Error('--version=N is required');
const suites = opt('suite').map(s => { const [name, dir] = s.split('='); return { name, dir: resolve(dir) }; });
if (!suites.length) throw new Error('at least one --suite=name=dir is required');
const root = resolve('public/testsets'); const out = join(root, id, `v${version}`);
if (existsSync(out)) throw new Error(`${out} already exists. Published versions are immutable; build a new version instead.`);

const files = []; const manifestSuites = [];
const add = async (from, rel) => { const to = join(out, rel); await mkdir(join(to, '..'), { recursive: true }); await copyFile(from, to); const sha = await fileHash(to); files.push({ path: rel, sha256: sha }); return sha; };
for (const s of suites) {
  const src = JSON.parse(await readFile(join(s.dir, 'manifest.json'), 'utf8')); const cases = [];
  for (const c of src.cases) {
    const base = `${s.name}/${c.id}`; const sourceName = basename(c.file);
    const expected = JSON.parse(await readFile(join(s.dir, c.expected), 'utf8'));
    cases.push({ id: c.id, source: `${base}/${sourceName}`, source_sha256: await add(join(s.dir, c.file), `${base}/${sourceName}`), expected: `${base}/expected.json`, expected_sha256: await add(join(s.dir, c.expected), `${base}/expected.json`), quality: c.quality, pages: c.pages, documents: c.documents, tags: c.tags, noise_pages: expected.noise_pages ?? [] });
  }
  manifestSuites.push({ id: s.name, seed: src.seed, preset: src.preset, cases });
}
const manifest = { schema: 1, id, version, created_at: new Date().toISOString(), scorer_version: SCORER_VERSION, set_hash: setHash(files), files: files.length, suites: manifestSuites };
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
const registryFile = join(root, 'registry.json');
const registry = existsSync(registryFile) ? JSON.parse(await readFile(registryFile, 'utf8')) : { schema: 1, sets: [] };
registry.sets.push({ id, version, set_hash: manifest.set_hash, scorer_version: SCORER_VERSION, cases: manifestSuites.reduce((n, s) => n + s.cases.length, 0) });
await writeFile(registryFile, JSON.stringify(registry, null, 1));
console.log(`${id} v${version}: ${files.length} files, ${manifestSuites.map(s => `${s.id} ${s.cases.length}`).join(', ')}, set_hash ${manifest.set_hash.slice(0, 16)}…`);
