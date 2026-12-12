// Fails when a published test-set version does not match its registry entry or its manifest (edited, missing or extra files).
// The registry (public/testsets/registry.json) is the lock: changing a published set means editing it in plain sight in the diff, and the rule is to publish a new version instead.
import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileHash, setHash } from './testset/lib.mjs';
const root = 'public/testsets'; const problems = [];
const walk = async dir => (await Promise.all((await readdir(dir)).map(async n => { const p = join(dir, n); return (await stat(p)).isDirectory() ? walk(p) : [p]; }))).flat();
if (!existsSync(join(root, 'registry.json'))) { console.log('check-testsets: no registry, nothing to check'); process.exit(0); }
const registry = JSON.parse(await readFile(join(root, 'registry.json'), 'utf8'));
for (const entry of registry.sets) {
  const dir = join(root, entry.id, `v${entry.version}`); const label = `${entry.id} v${entry.version}`;
  if (!existsSync(join(dir, 'manifest.json'))) { problems.push(`${label}: manifest.json is missing`); continue; }
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  if (manifest.set_hash !== entry.set_hash) problems.push(`${label}: manifest set_hash differs from the registry`);
  const listed = new Map(); for (const s of manifest.suites) for (const c of s.cases) { listed.set(c.source, c.source_sha256); listed.set(c.expected, c.expected_sha256); }
  const onDisk = (await walk(dir)).map(p => relative(dir, p)).filter(p => p !== 'manifest.json');
  for (const p of onDisk) if (!listed.has(p)) problems.push(`${label}: unlisted file ${p}`);
  const files = [];
  for (const [path, sha] of listed) {
    if (!existsSync(join(dir, path))) { problems.push(`${label}: missing file ${path}`); continue; }
    const actual = await fileHash(join(dir, path)); files.push({ path, sha256: actual });
    if (actual !== sha) problems.push(`${label}: ${path} was modified`);
  }
  if (!problems.some(p => p.startsWith(label)) && setHash(files) !== entry.set_hash) problems.push(`${label}: recomputed set hash differs from the registry`);
}
if (problems.length) { console.error(`check-testsets: ${problems.length} problem(s)\n${problems.slice(0, 20).join('\n')}\nPublished versions are immutable; publish a new version instead.`); process.exit(1); }
console.log(`check-testsets: ${registry.sets.length} set(s) verified`);
