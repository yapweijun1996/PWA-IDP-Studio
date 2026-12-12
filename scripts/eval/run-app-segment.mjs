#!/usr/bin/env node
// Drives the real app on multi-document bundle PDFs and scores how it split them: node scripts/eval/run-app-segment.mjs --data=test/synth-hard [--provider=anthropic|openai] [--app-model=id] [--limit=N] [--out=dir]
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../e2e/cdp.mjs';
import { buildApp, startServer } from '../e2e/server.mjs';
import { drop, batches, reload } from '../e2e/helpers.mjs';
import { loadEnv } from '../e2e/real.mjs';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const data = resolve(args.data ?? 'test/synth-hard'); const out = resolve(args.out ?? 'artifacts/eval/app-seg'); const anthropic = args.provider === 'anthropic';
const env = await loadEnv(); const key = anthropic ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY; if (!key) throw new Error('API key is empty in .env');
const manifest = JSON.parse(await readFile(join(data, 'manifest.json'), 'utf8')); const cases = manifest.cases.slice(0, Number(args.limit ?? 99));
await mkdir(out, { recursive: true }); const file = join(out, 'results.jsonl');
const done = new Set(existsSync(file) ? (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l).case) : []);
const settings = anthropic ? { provider: 'anthropic', keys: { anthropic: key }, models: {}, maxPages: 100 } : { provider: 'openai', keys: { openai: key }, models: args['app-model'] ? { openai: String(args['app-model']) } : {}, maxPages: 100 };
await buildApp('e2e-eval'); const server = await startServer('dist'); const b = await launchBrowser();
try {
  for (const c of cases) {
    if (done.has(c.id)) continue;
    const exp = JSON.parse(await readFile(join(data, c.expected), 'utf8')); const name = `${c.id}.pdf`; const t0 = Date.now(); const row = { case: c.id, true_docs: exp.documents.length, pages: exp.page_count };
    await b.navigate(server.url); await b.wait('!!document.querySelector("main h1")', 'render', 30000);
    await b.eval(`localStorage.setItem('idp-studio.settings.v1', ${JSON.stringify(JSON.stringify(settings))})`); await reload(b);
    try {
      await drop(b, name, (await readFile(join(data, c.id, 'source.pdf'))).toString('base64'), { expectProcessed: false });
      let batch, last = '', stable = 0;
      for (let i = 0; i < 360 && stable < 3; i++) {
        await new Promise(r => setTimeout(r, 5000));
        batch = (await batches(b)).find(x => x.source_files[0].filename === name);
        const busy = await b.eval('/Processing|Reading document|Extracting|Segment/i.test(document.body.innerText)');
        const sig = batch ? `${batch.documents.length}/${batch.transactions.length}` : '';
        stable = batch && sig === last && !busy ? stable + 1 : 0; last = sig;
      }
      if (!batch) throw new Error('no batch stored');
      row.ms = Date.now() - t0;
      const got = batch.documents.map(d => { const p = d.page_refs.map(r => r.page_number); return [Math.min(...p), Math.max(...p)]; });
      const truth = exp.documents.map(d => d.page_range); const same = (a, x) => a[0] === x[0] && a[1] === x[1];
      row.predicted = got.length; row.exact = truth.filter(t => got.some(g => same(g, t))).length; row.extra = got.filter(g => !truth.some(t => same(g, t))).length;
      row.type_ok = truth.filter((t, i) => { const g = batch.documents.find(d => same([Math.min(...d.page_refs.map(r => r.page_number)), Math.max(...d.page_refs.map(r => r.page_number))], t)); const want = exp.documents[i].document_type; return g && (g.document_type === want || [['purchase_invoice', 'sales_invoice'], ['purchase_order', 'sales_order']].some(p => p.includes(want) && p.includes(g.document_type))); }).length;
      await writeFile(join(out, `${c.id}.batch.json`), JSON.stringify(batch));
    } catch (e) { row.ms = Date.now() - t0; row.error = String(e.message).replace(key, '[REDACTED]').slice(0, 200); }
    await appendFile(file, JSON.stringify(row) + '\n');
    console.log(c.id, `${((row.ms ?? 0) / 1000).toFixed(0)}s`, row.error ? `ERROR ${row.error}` : `docs ${row.exact}/${row.true_docs} exact, predicted ${row.predicted}, extra ${row.extra}, type ok ${row.type_ok}`);
  }
} finally { await b.close(); await server.close(); }
const rs = (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => !r.error); const s = k => rs.reduce((t, r) => t + r[k], 0);
console.log(`SUMMARY files ${rs.length} true docs ${s('true_docs')} exact ${s('exact')} (${(100 * s('exact') / s('true_docs')).toFixed(1)}%) predicted ${s('predicted')} extra ${s('extra')} files fully correct ${rs.filter(r => r.exact === r.true_docs && r.extra === 0).length}`);
