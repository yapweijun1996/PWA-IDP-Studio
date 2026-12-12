#!/usr/bin/env node
// node scripts/eval/run-segment.mjs --data=test/synth-bundles --models=qwen,openai,anthropic [--e2e] [--window=10] [--limit=N] [--only=tag] [--out=dir] [--dry]
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { configuredModels } from './models.mjs';
import { segmentFile, stitch, scoreSegmentation, endToEnd } from './segment.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const data = resolve(args.data ?? 'test/synth-bundles'); const windowSize = Number(args.window ?? 10); const e2e = !!args.e2e; const lenient = !!args.lenient; const maxImages = Number(args['max-pages'] ?? 12);
const out = resolve(args.out ?? join('artifacts/eval', `segment-${new Date().toISOString().replace(/[:.]/g, '-')}`));
const manifest = JSON.parse(await readFile(join(data, 'manifest.json'), 'utf8'));
let cases = manifest.cases.filter(c => c.pages > 1 && (!args.only || c.tags.includes(args.only) || c.id.startsWith(args.only)));
if (args.limit) cases = cases.slice(0, Number(args.limit));
const models = await configuredModels(args.models);
const windows = c => Math.max(1, Math.ceil((c.pages - 1) / (windowSize - 1)));
console.log(`${cases.length} multi-page cases, ${cases.reduce((s, c) => s + c.pages, 0)} pages, ${cases.reduce((s, c) => s + windows(c), 0)} segmentation windows per model${e2e ? ' + end-to-end extraction' : ''}; models: ${models.map(m => `${m.id}=${m.model}`).join(', ')}`);
if (args.dry) process.exit(0);

await mkdir(out, { recursive: true }); const file = join(out, 'segments.jsonl');
const done = new Set(existsSync(file) ? (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return `${r.model}|${r.case}`; }) : []);
let finished = 0; const total = cases.length * models.length;
async function runOne(m, c) {
  if (done.has(`${m.id}|${c.id}`)) { finished++; return; }
  const dir = join(data, c.id); const expected = JSON.parse(await readFile(join(dir, 'expected.json'), 'utf8'));
  const row = { model: m.id, case: c.id, tags: expected.tags, quality: expected.quality, pages: expected.page_count, truth_docs: expected.documents.length };
  try {
    const r = await segmentFile(m, dir, expected.page_count, windowSize, { lenient }); const st = stitch(r.windows, expected.page_count);
    row.usage = r.usage; row.ms = r.ms; row.windows = r.windows.length; row.failed_windows = r.windows.filter(w => w.error).length; row.window_errors = r.windows.filter(w => w.error).map(w => `pages ${w.pages[0]}-${w.pages.at(-1)}: ${w.error}`); row.truncated = r.truncated;
    row.metrics = scoreSegmentation(expected, st.segments, st.uncovered); row.segments = st.segments.map(s => [s.pages[0], s.pages.at(-1), s.document_type]);
    if (e2e) { const x = await endToEnd(m, dir, expected, st.segments, maxImages); row.e2e = x.metrics; row.e2e_usage = x.usage; row.e2e_ms = x.ms; }
  } catch (e) { row.error = e.message; }
  await appendFile(file, `${JSON.stringify(row)}\n`); finished++;
  const k = row.metrics;
  console.log(`[${finished}/${total}] ${m.id.padEnd(9)} ${c.id} pages ${row.pages} docs ${row.truth_docs} → ${row.error ? `ERROR ${row.error.slice(0, 80)}` : `pred ${k.pred_docs}, exact ${k.exact_docs}, merges ${k.merges}, splits ${k.splits}${row.failed_windows ? `, failed windows ${row.failed_windows}` : ''}${row.e2e ? `, e2e fields ${row.e2e.fields_ok}/${row.e2e.fields_total}` : ''}`}`);
}
await Promise.all(models.map(async m => { const queue = [...cases]; await Promise.all(Array.from({ length: Number(args.concurrency ?? m.concurrency) }, async () => { for (let c = queue.shift(); c; c = queue.shift()) await runOne(m, c); })); }));

// ---- report ----------------------------------------------------------------------------------------------------
const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a'); const sum = (rows, f) => rows.reduce((s, r) => s + (f(r) ?? 0), 0);
const usd = n => (n === null ? 'n/a' : `$${n.toFixed(n < 0.1 ? 4 : 3)}`);
const rows = (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)); const ids = [...new Set(rows.map(r => r.model))]; const by = id => rows.filter(r => r.model === id && r.metrics);
const spec = id => models.find(m => m.id === id) ?? {};
const cost = (id, rs) => { const m = spec(id); if (m.price) return sum(rs, r => (((r.usage?.input ?? 0) + (r.e2e_usage?.input ?? 0)) * m.price.in + ((r.usage?.output ?? 0) + (r.e2e_usage?.output ?? 0)) * m.price.out) / 1e6); if (m.perHour) return sum(rs, r => (r.ms ?? 0) + (r.e2e_ms ?? 0)) / 3.6e6 * m.perHour; return null; };
const agg = rs => ({ cases: rs.length, truth: sum(rs, r => r.metrics.truth_docs), pred: sum(rs, r => r.metrics.pred_docs), exact: sum(rs, r => r.metrics.exact_docs), merges: sum(rs, r => r.metrics.merges), splits: sum(rs, r => r.metrics.splits), tp: sum(rs, r => r.metrics.boundary_tp), caseExact: sum(rs, r => +r.metrics.case_exact), typeS: sum(rs, r => r.metrics.type_strict), typeL: sum(rs, r => r.metrics.type_lenient), mae: rs.length ? sum(rs, r => r.metrics.count_error) / rs.length : 0, failedW: sum(rs, r => r.failed_windows), windows: sum(rs, r => r.windows) });
let md = `# Segmentation eval\n\n${rows.length} results over ${new Set(rows.map(r => r.case)).size} multi-page files, window ${windowSize} pages (1 page overlap), app prompt and stitching rules${lenient ? ', LENIENT parsing (out-of-window and repeated entries dropped instead of rejecting the window; the app rejects them)' : ''}. Cover/blank/terms pages are excluded from scoring.\n\n## Overall\n\n`;
md += '| model | files | docs true / predicted | doc P | doc R | boundary R (merges) | boundary P (splits) | files fully correct | count error / file | type (strict / lenient) | failed windows | doc R if no window failed | tokens in/out | cost | s / file |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
for (const id of ids) { const rs = by(id); const a = agg(rs); const c = cost(id, rs); md += `| ${id} | ${a.cases} | ${a.truth} / ${a.pred} | ${pct(a.exact, a.pred)} | ${pct(a.exact, a.truth)} | ${pct(a.tp, a.tp + a.merges)} (${a.merges}) | ${pct(a.tp, a.tp + a.splits)} (${a.splits}) | ${pct(a.caseExact, a.cases)} | ${a.mae.toFixed(2)} | ${pct(a.typeS, a.exact)} / ${pct(a.typeL, a.exact)} | ${a.failedW}/${a.windows} | ${(() => { const ok = rs.filter(r => !r.failed_windows); const b = agg(ok); return ok.length ? `${pct(b.exact, b.truth)} (${ok.length} files)` : 'n/a'; })()} | ${sum(rs, r => r.usage?.input)}/${sum(rs, r => r.usage?.output)} | ${usd(c)} | ${(sum(rs, r => r.ms) / 1000 / Math.max(1, rs.length)).toFixed(0)} |\n`; }
const buckets = [['single document (control)', r => r.truth_docs === 1], ['2-5 docs', r => r.truth_docs >= 2 && r.truth_docs <= 5], ['6-12 docs', r => r.truth_docs >= 6 && r.truth_docs <= 12], ['13-24 docs', r => r.truth_docs >= 13 && r.truth_docs <= 24], ['25+ docs', r => r.truth_docs >= 25]];
md += '\n## By number of documents in the file (doc recall / files fully correct)\n\n| size | ' + ids.join(' | ') + ' |\n|---|' + ids.map(() => '---').join('|') + '|\n';
for (const [name, f] of buckets) { const cells = ids.map(id => { const rs = by(id).filter(f); if (!rs.length) return '-'; const a = agg(rs); return `${pct(a.exact, a.truth)} / ${pct(a.caseExact, a.cases)} (${a.cases})`; }); if (cells.some(c => c !== '-')) md += `| ${name} | ${cells.join(' | ')} |\n`; }
md += '\n## By kind (doc recall / merges / splits)\n\n| kind | ' + ids.join(' | ') + ' |\n|---|' + ids.map(() => '---').join('|') + '|\n';
for (const tag of ['same_header', 'same_type_boundaries', 'mixed_types', 'scan', 'multipage', 'bundle_20plus', 'noise_pages']) { const cells = ids.map(id => { const rs = by(id).filter(r => r.tags.includes(tag)); if (!rs.length) return '-'; const a = agg(rs); return `${pct(a.exact, a.truth)} / ${a.merges} / ${a.splits} (${a.cases})`; }); if (cells.some(c => c !== '-')) md += `| ${tag} | ${cells.join(' | ')} |\n`; }
if (e2e) {
  md += '\n## End to end (segment, then extract each predicted segment)\n\nTrue documents with no matching segment count as missed (all fields wrong); segments matching no document are extras (junk transactions).\n\n| model | docs matched / missed / extra | noise-only segments | end-to-end field acc | row exact | docs fully correct | extraction failures | cost (seg + extract) |\n|---|---|---|---|---|---|---|---|\n';
  for (const id of ids) { const rs = by(id).filter(r => r.e2e); if (!rs.length) continue; const E = f => sum(rs, r => r.e2e[f]); md += `| ${id} | ${E('matched')} / ${E('missed')} / ${E('extra')} of ${E('truth_docs')} | ${E('noise_segments')} | ${pct(E('fields_ok'), E('fields_total'))} | ${pct(E('rows_exact'), E('rows_expected'))} | ${pct(E('docs_exact'), E('truth_docs'))} | ${E('extraction_failed')} | ${usd(cost(id, rs))} |\n`; }
}
const worst = rows.filter(r => r.metrics && !r.metrics.case_exact).sort((a, b) => (b.metrics.merges + b.metrics.splits) - (a.metrics.merges + a.metrics.splits)).slice(0, 8);
if (worst.length) md += '\n## Worst files\n\n' + worst.map(r => `- ${r.model} ${r.case}: ${r.truth_docs} docs → ${r.metrics.pred_docs} predicted, ${r.metrics.merges} merges, ${r.metrics.splits} splits`).join('\n') + '\n';
const errs = rows.filter(r => r.error); if (errs.length) md += `\n## Errors (${errs.length})\n\n` + errs.slice(0, 10).map(r => `- ${r.model} ${r.case}: ${r.error.slice(0, 140)}`).join('\n') + '\n';
await writeFile(join(out, 'report.md'), md); console.log(`\n${md}\nResults: ${out}`);
