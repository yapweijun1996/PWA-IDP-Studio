#!/usr/bin/env node
// Model eval on the synthetic set: node scripts/eval/run.mjs --data=test/synth --models=qwen,openai,anthropic [--limit=N] [--only=tag] [--out=dir] [--dry]
// With --ocr (a PaddleOCR-VL endpoint, address in the OCR_BASE_URL environment variable) the pages are turned into text first and the model gets text only, no images.
// Each expected document is shown to the model alone (its own pages), so this measures extraction, not page segmentation.
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { configuredModels, call } from './models.mjs';
import { systemPrompt, userText } from './prompt.mjs';
import { scoreDoc, parseOutput } from '../../src/lib/eval/score.ts';
import { report } from './report.mjs';
import { ocrPages } from './ocr.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const data = resolve(args.data ?? 'test/synth'); const maxImages = Number(args['max-pages'] ?? 12);
const out = resolve(args.out ?? join('artifacts/eval', new Date().toISOString().replace(/[:.]/g, '-')));
const manifest = JSON.parse(await readFile(join(data, 'manifest.json'), 'utf8'));
let cases = manifest.cases.filter(c => !args.only || c.tags.includes(args.only) || c.id.startsWith(args.only));
if (args.limit) cases = cases.slice(0, Number(args.limit));
const jobs = [];
for (const c of cases) {
  const expected = JSON.parse(await readFile(join(data, c.expected), 'utf8'));
  for (const d of expected.documents) {
    const [a, b] = d.page_range; const pages = Array.from({ length: b - a + 1 }, (_, i) => a + i);
    jobs.push({ case: c.id, doc: d.index, expected: d, tags: expected.tags, quality: expected.quality, pages, dir: join(data, c.id, 'pages') });
  }
}
const models = await configuredModels(args.models);
const skipped = jobs.filter(j => j.pages.length > maxImages);
const todo = jobs.filter(j => j.pages.length <= maxImages);
console.log(`${cases.length} cases, ${todo.length} documents (${skipped.length} skipped for > ${maxImages} pages), models: ${models.map(m => `${m.id}=${m.model}`).join(', ')}`);
if (args.dry) { console.log(`dry run: ${todo.length * models.length} requests, ${todo.reduce((s, j) => s + j.pages.length, 0)} page images per model`); process.exit(0); }

await mkdir(join(out, 'raw'), { recursive: true });
const resultsFile = join(out, 'results.jsonl');
const done = new Set(existsSync(resultsFile) ? (await readFile(resultsFile, 'utf8')).split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return `${r.model}|${r.case}|${r.doc}`; }) : []);
const system = systemPrompt();
let finished = 0; const total = todo.length * models.length;

async function runOne(m, job) {
  const key = `${m.id}|${job.case}|${job.doc}`; if (done.has(key)) { finished++; return; }
  const files = job.pages.map(p => join(job.dir, `${String(p).padStart(3, '0')}.jpg`));
  const images = args.ocr ? [] : await Promise.all(files.map(f => readFile(f)));
  let ocr = null; const t00 = Date.now();
  if (args.ocr) ocr = await ocrPages(files, job.pages, join(dirname(out), 'ocr-cache', `${job.case}`)).catch(e => ({ error: e.message }));
  const row = { model: m.id, case: job.case, doc: job.doc, type: job.expected.document_type, tags: job.tags, quality: job.quality, pages: job.pages.length };
  const t0 = Date.now(); if (ocr) row.ocr_ms = t0 - t00;
  try {
    if (ocr?.error) throw new Error(`ocr failed: ${ocr.error}`);
    const r = await call(m, { system, text: ocr ? ocr.text : userText(job.pages), images });
    row.ms = Date.now() - t0; row.usage = r.usage; row.finish = r.finish;
    await mkdir(join(out, 'raw', m.id), { recursive: true }); await writeFile(join(out, 'raw', m.id, `${job.case}_d${job.doc}.txt`), r.text);
    const p = parseOutput(r.text);
    if (p.error) row.error = p.error; else row.metrics = scoreDoc(job.expected, p.value);
    if (r.finish === 'length') row.truncated = true;
  } catch (e) { row.ms = Date.now() - t0; row.error = `request failed: ${e.message}`; }
  await appendFile(resultsFile, `${JSON.stringify(row)}\n`);
  finished++;
  console.log(`[${finished}/${total}] ${m.id.padEnd(9)} ${job.case} d${job.doc} ${job.expected.document_type.padEnd(16)} ${(row.ms / 1000).toFixed(1)}s ${row.error ? `ERROR ${row.error.slice(0, 80)}` : `fields ${row.metrics.fields.ok}/${row.metrics.fields.total} rows ${row.metrics.rows.exact}/${row.metrics.rows.expected}`}`);
}
// One worker pool per model so a slow self-hosted server never blocks the hosted APIs.
await Promise.all(models.map(async m => {
  const queue = [...todo]; const conc = Number(args.concurrency ?? m.concurrency);
  await Promise.all(Array.from({ length: conc }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await runOne(m, j); }));
}));
const md = await report(out, models);
console.log(`\n${md}\nResults: ${out}`);
