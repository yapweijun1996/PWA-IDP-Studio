#!/usr/bin/env node
// Long-document eval, chunked like src/lib/windowed.ts: node scripts/eval/run-window.mjs --data=test/synth --models=openai,qwen --chunk=1 [--min-pages=3] [--out=dir]
// Each document is sent in chunks of --chunk pages; chunks after the first get the app's continuation text, rows are appended, empty headers are filled from later chunks.
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { configuredModels, call } from './models.mjs';
import { systemPrompt, userText } from './prompt.mjs';
import { scoreDoc, parseOutput } from '../../src/lib/eval/score.ts';
import { report } from './report.mjs';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const data = resolve(args.data ?? 'test/synth'); const chunk = Number(args.chunk ?? 1); const minPages = Number(args['min-pages'] ?? 3);
const out = resolve(args.out ?? join('artifacts/eval', `window-${chunk}-${Date.now()}`));
const TOTAL_KEYS = ['total_amount', 'subtotal_amount', 'tax_amount'];
const empty = v => v === null || v === undefined || v === '';
const continuation = missing => `\nEarlier pages of this same document were already processed. Return only rows and fields found on these pages; use null/[] otherwise. Do not repeat earlier header data or rows.${missing.length ? ` These header fields are still empty after the earlier pages: ${missing.join(', ')}. If a value for one of them is printed on these pages (a grand total is usually printed on the last page), return it with its evidence; otherwise leave it out.` : ''}`;
const manifest = JSON.parse(await readFile(join(data, 'manifest.json'), 'utf8'));
const jobs = [];
for (const c of manifest.cases) {
  const e = JSON.parse(await readFile(join(data, c.expected), 'utf8'));
  for (const d of e.documents) { const [a, b] = d.page_range; if (b - a + 1 >= minPages) jobs.push({ case: c.id, doc: d.index, expected: d, tags: e.tags, quality: e.quality, pages: Array.from({ length: b - a + 1 }, (_, i) => a + i), dir: join(data, c.id, 'pages') }); }
}
const models = await configuredModels(args.models);
console.log(`${jobs.length} long documents, chunk ${chunk} page(s), models: ${models.map(m => `${m.id}=${m.model}`).join(', ')}`);
if (args.dry) process.exit(0);
await mkdir(join(out, 'raw'), { recursive: true });
const resultsFile = join(out, 'results.jsonl');
const done = new Set(existsSync(resultsFile) ? (await readFile(resultsFile, 'utf8')).split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return `${r.model}|${r.case}|${r.doc}`; }) : []);
const base = systemPrompt();
async function runOne(m, job) {
  if (done.has(`${m.id}|${job.case}|${job.doc}`)) return;
  const row = { model: m.id, case: job.case, doc: job.doc, type: job.expected.document_type, tags: job.tags, quality: job.quality, pages: job.pages.length, chunks: 0, chunk_errors: 0 };
  const t0 = Date.now(); const usage = { input: 0, output: 0, reasoning: 0 }; let merged = null;
  for (let off = 0; off < job.pages.length; off += chunk) {
    const pages = job.pages.slice(off, off + chunk); row.chunks++;
    const missing = merged ? TOTAL_KEYS.filter(k => empty((merged.fields.find(f => f.key === k) ?? {}).value)) : [];
    try {
      const images = await Promise.all(pages.map(p => readFile(join(job.dir, `${String(p).padStart(3, '0')}.jpg`))));
      const r = await call(m, { system: off > 0 ? base + continuation(missing) : base, text: userText(pages), images });
      for (const k of Object.keys(usage)) usage[k] += r.usage?.[k] ?? 0;
      if (r.finish === 'length') row.truncated = true;
      await mkdir(join(out, 'raw', m.id), { recursive: true }); await writeFile(join(out, 'raw', m.id, `${job.case}_d${job.doc}_c${row.chunks}.txt`), r.text);
      const p = parseOutput(r.text);
      if (p.error) { row.chunk_errors++; row.error ??= p.error; continue; }
      const v = p.value; v.line_items ??= []; v.fields ??= [];
      if (!merged) merged = v; else {
        for (const f of v.fields) { const cur = merged.fields.find(x => x.key === f.key); if (!cur) merged.fields.push(f); else if (empty(cur.value) && !empty(f.value)) Object.assign(cur, f); }
        merged.line_items.push(...v.line_items);
      }
    } catch (e) { row.chunk_errors++; row.error ??= `request failed: ${e.message}`; }
  }
  row.ms = Date.now() - t0; row.usage = usage;
  if (merged) row.metrics = scoreDoc(job.expected, merged);
  await appendFile(resultsFile, `${JSON.stringify(row)}\n`);
  console.log(`${m.id.padEnd(9)} ${job.case} d${job.doc} ${row.type.padEnd(16)} ${job.pages.length}p/${row.chunks}c ${(row.ms / 1000).toFixed(0)}s ${row.metrics ? `fields ${row.metrics.fields.ok}/${row.metrics.fields.total} rows ${row.metrics.rows.exact}/${row.metrics.rows.expected} (got ${row.metrics.rows.got})` : 'NO OUTPUT'}${row.chunk_errors ? ` chunk_errors ${row.chunk_errors}` : ''}`);
}
await Promise.all(models.map(async m => { const q = [...jobs]; await Promise.all(Array.from({ length: m.concurrency }, async () => { for (let j = q.shift(); j; j = q.shift()) await runOne(m, j); })); }));
console.log(await report(out, models));
