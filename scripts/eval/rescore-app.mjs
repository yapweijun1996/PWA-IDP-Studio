#!/usr/bin/env node
// Re-scores stored app batches (no API calls): node scripts/eval/rescore-app.mjs --out=artifacts/eval/app-haiku [--data=test/synth]
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { scoreDoc } from '../../src/lib/eval/score.ts';
import { toOutput } from './app-output.mjs';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const out = resolve(args.out); const data = resolve(args.data ?? 'test/synth');
const rows = [];
for (const f of (await readdir(out)).filter(f => f.endsWith('.batch.json'))) {
  const id = f.replace('.batch.json', ''); const exp = JSON.parse(await readFile(join(data, id, 'expected.json'), 'utf8')).documents[0];
  if (exp.document_type === 'statement') continue;
  const batch = JSON.parse(await readFile(join(out, f), 'utf8')); const tx = batch.transactions[0]; if (!tx) continue;
  rows.push(scoreDoc(exp, toOutput(tx, batch.transactions, batch)));
}
const sum = k => rows.reduce((t, m) => t + m.fields[k], 0);
console.log(`${out.split('/').pop()}: docs ${rows.length} field ${(100 * sum('ok') / sum('total')).toFixed(1)}% box hit ${(100 * sum('box_hit') / sum('total')).toFixed(1)}% (${sum('box_hit')}/${sum('total')} fields) boxes returned ${(100 * sum('box_n') / sum('total')).toFixed(1)}% page ok ${(100 * sum('page_ok') / sum('total')).toFixed(1)}%`);
