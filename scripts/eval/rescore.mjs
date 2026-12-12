#!/usr/bin/env node
// Re-scores saved raw replies without calling any model: node scripts/eval/rescore.mjs --out=artifacts/eval/full-1 --data=test/synth
import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { configuredModels } from './models.mjs';
import { scoreDoc, parseOutput } from '../../src/lib/eval/score.ts';
import { report } from './report.mjs';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const out = resolve(args.out); const data = resolve(args.data ?? 'test/synth'); const file = join(out, 'results.jsonl');
if (!existsSync(join(out, 'results.before-rescore.jsonl'))) await copyFile(file, join(out, 'results.before-rescore.jsonl'));
const rows = (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)); const cache = new Map();
for (const r of rows) {
  const raw = join(out, 'raw', r.model, `${r.case}_d${r.doc}.txt`); if (!existsSync(raw)) continue;
  if (!cache.has(r.case)) cache.set(r.case, JSON.parse(await readFile(join(data, r.case, 'expected.json'), 'utf8')));
  const p = parseOutput(await readFile(raw, 'utf8')); delete r.metrics; delete r.error;
  if (r.finish === 'length') r.truncated = true;
  if (p.error) r.error = p.error; else r.metrics = scoreDoc(cache.get(r.case).documents[r.doc], p.value);
}
await writeFile(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log(await report(out, await configuredModels().catch(() => [])));
