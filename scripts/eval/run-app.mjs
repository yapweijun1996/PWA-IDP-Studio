#!/usr/bin/env node
// Runs the real app (headless Chrome, real OpenAI or, with --provider=anthropic, real Anthropic, tools and validation included) on single-document synthetic PDFs and scores the stored batch
// with the same scorer as the direct-call eval. node scripts/eval/run-app.mjs [--data=test/synth] [--limit=10] [--out=dir]
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../e2e/cdp.mjs';
import { buildApp, startServer } from '../e2e/server.mjs';
import { drop, batches, reload } from '../e2e/helpers.mjs';
import { loadEnv } from '../e2e/real.mjs';
import { scoreDoc } from './score.mjs';
import { createServer } from 'node:http';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const data = resolve(args.data ?? 'test/synth'); const out = resolve(args.out ?? 'artifacts/eval/app-1'); const limit = Number(args.limit ?? 10);
const env = await loadEnv(); const anthropic = args.provider === 'anthropic'; if (!anthropic && !env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is empty in .env');
const manifest = JSON.parse(await readFile(join(data, 'manifest.json'), 'utf8'));
const cases = [];
for (const c of manifest.cases) { const e = JSON.parse(await readFile(join(data, c.expected), 'utf8')); if (e.documents.length === 1 && e.page_count <= 10 && true) cases.push({ id: c.id, e }); }
const only = args.cases ? String(args.cases).split(',') : null; const repeat = Number(args.repeat ?? 1);
const picked = (only ? cases.filter(c => only.includes(c.id)) : cases.filter(c => !args.quality || c.e.quality === args.quality || String(args.quality).split(',').includes(c.e.quality)).slice(0, limit)).flatMap(c => Array.from({ length: repeat }, (_, i) => ({ ...c, run: i + 1, key: repeat > 1 ? `${c.id}#${i + 1}` : c.id })));
await mkdir(out, { recursive: true }); const file = join(out, 'results.jsonl');
const done = new Set(existsSync(file) ? (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l).key) : []);
// Maps the app's stored transaction to the shape the scorer reads.
const toOutput = (t, all = []) => { const { line_items: own = [], ...header } = t.data; const line_items = own.length ? own : all.filter(x => x.transaction_type === 'statement_entry').map(x => x.data); return { document_type: t.transaction_type, fields: Object.entries(header).filter(([, v]) => typeof v !== 'object').map(([key, value]) => ({ key, value })), line_items: line_items.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { value: v }]))) }; };

await buildApp('e2e-eval'); const server = await startServer('dist'); const b = await launchBrowser();
try {
  for (const c of picked) {
    if (done.has(c.key)) continue;
    await b.navigate(server.url); await b.wait('!!document.querySelector("main h1")', 'render', 30000);
    await b.eval(`localStorage.setItem('idp-studio.settings.v1', ${JSON.stringify(JSON.stringify(anthropic ? { provider: 'anthropic', keys: { anthropic: env.ANTHROPIC_API_KEY }, models: env.ANTHROPIC_MODEL ? { anthropic: env.ANTHROPIC_MODEL } : {}, maxPages: 100 } : { provider: 'openai', keys: { openai: env.OPENAI_API_KEY }, models: args['app-model'] ? { openai: String(args['app-model']) } : {}, maxPages: 100 }))})`); await reload(b);
    const name = `${c.id}.pdf`; if (repeat > 1) await b.eval('indexedDB.deleteDatabase("idp-studio")').catch(() => {}); const t0 = Date.now(); const row = { key: c.key, case: c.id, quality: c.e.quality, type: c.e.documents[0].document_type };
    try {
      await drop(b, name, (await readFile(join(data, c.id, 'source.pdf'))).toString('base64'));
      let batch; for (let i = 0; i < 90 && !batch; i++) { batch = (await batches(b)).find(x => x.source_files[0].filename === name); if (!batch) await new Promise(r => setTimeout(r, 2000)); }
      if (!batch) throw new Error('no batch stored after 180s: ' + (await b.eval('document.body.innerText')).match(/Extraction failed[^\n]*/)?.[0]);
      row.ms = Date.now() - t0; row.documents = batch.documents.length;
      await writeFile(join(out, `${c.key.replace('#', '_r')}.batch.json`), JSON.stringify(batch));
      const tx = batch.transactions[0]; if (tx) { const o = toOutput(tx, batch.transactions); row.metrics = scoreDoc(c.e.documents[0], o); await writeFile(join(out, `${c.key.replace('#', '_r')}.json`), JSON.stringify(o)); }
      else row.error = 'no transaction stored';
    } catch (e) { row.ms = Date.now() - t0; row.error = String(e.message).replace(env.OPENAI_API_KEY || '\0', '[REDACTED]').replace(env.ANTHROPIC_API_KEY || '\0', '[REDACTED]').slice(0, 200); }
    await appendFile(file, JSON.stringify(row) + '\n');
    console.log(c.key, row.type, `${(row.ms / 1000).toFixed(0)}s`, row.metrics ? `fields ${row.metrics.fields.ok}/${row.metrics.fields.total} rows ${row.metrics.rows.exact}/${row.metrics.rows.expected} got ${row.metrics.rows.got}` : `ERROR ${row.error}`);
  }
} finally { await b.close(); await server.close(); }
