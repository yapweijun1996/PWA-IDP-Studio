// Drives the in-app Evaluation page in headless Chrome with a real provider key from the git-ignored .env,
// then reads the stored run back from IndexedDB. Usage: node scripts/eval/run-page.mjs --provider=openai --model=gpt-6-luna --limit=6
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser } from '../e2e/cdp.mjs';
import { buildApp, startServer } from '../e2e/server.mjs';
import { loadEnv } from '../e2e/real.mjs';
import { field, click, route, reload } from '../e2e/helpers.mjs';
import { summarize } from '../../src/lib/eval/run.ts';

const arg = (n, d) => process.argv.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const timeoutSeconds = Number(arg('timeout', '0')); // 0 = app default (120 s); the app clamps it to 30-300
const dateFormat = arg('date', 'auto'); const onlySuites = arg('suites', '');
const provider = arg('provider', 'openai'); const model = arg('model', ''); const limit = arg('limit', '6');
const env = await loadEnv();
// `custom` is the self-hosted endpoint: its address and model come from .env (QWEN_BASE_URL, QWEN_MODEL), and a key is optional.
const custom = provider === 'custom';
const key = custom ? (env.QWEN_API_KEY || '') : env[{ openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' }[provider]];
if (!key && !custom) throw new Error(`No key for ${provider} in .env`);
if (custom && !env.QWEN_BASE_URL) throw new Error('No QWEN_BASE_URL in .env');
const out = await mkdtemp(join(tmpdir(), 'idp-eval-page-')); // own build folder, so several runs can go in parallel
await buildApp('eval-page', out); const server = await startServer(out); let browser;
try {
  browser = await launchBrowser();
  await browser.navigate(server.url);
  await browser.wait('!!document.querySelector("main h1")', 'initial render', 30000);
  await browser.eval(`localStorage.setItem('idp-studio.settings.v1', ${JSON.stringify(JSON.stringify({ provider, keys: custom || !key ? {} : { [provider]: key }, models: model ? { [provider]: model } : custom && env.QWEN_MODEL ? { custom: env.QWEN_MODEL } : {}, ...(custom ? { baseUrls: { custom: env.QWEN_BASE_URL.replace(/\/+$/, '') + '/v1' } } : {}), maxPages: 100, dateFormat }))})`);
  if (timeoutSeconds) await browser.eval(`localStorage.setItem('idp-studio.agent-config.v1', JSON.stringify({ timeoutSeconds: ${timeoutSeconds} }))`);
  await reload(browser);
  await route(browser, '#/evaluation', 'Evaluation');
  await browser.wait(`[...document.querySelectorAll('button')].some(x=>/Start run \\(\\d+ cases\\)/.test(x.textContent)&&!x.disabled)`, 'start button', 60000);
  if (onlySuites) await browser.eval(`(()=>{const keep=${JSON.stringify(onlySuites.split(','))};for(const l of document.querySelectorAll('fieldset label')){const name=l.textContent.trim().split(' ')[0];const i=l.querySelector('input');if(i&&i.checked!==keep.includes(name))i.click();}})()`);
  await field(browser, 'Only the first N cases', limit);
  await click(browser, `Start run (${limit} cases)`);
  // A long run may outlast the wait; the stored run is still read and written below, with its real status, so the spend is never lost.
  await browser.wait(`document.body.innerText.includes('Scores by tag')&&[...document.querySelectorAll('td,span')].some(e=>e.textContent==='complete')`, 'run complete', 4 * 60 * 60_000).catch(e => console.error(String(e.message)));
  const run = (await browser.eval(`(async()=>await new Promise((res,rej)=>{const r=indexedDB.open('idp-studio');r.onerror=()=>rej(r.error);r.onsuccess=()=>{const q=r.result.transaction('evalRuns').objectStore('evalRuns').getAll();q.onsuccess=()=>{r.result.close();res(q.result)}}}))()`))[0];
  const t = summarize(run.results);
  await mkdir('artifacts/eval', { recursive: true });
  await writeFile(`artifacts/eval/page-run-${provider}-${(model || 'default').replace(/[^\w.-]+/g, '_')}${dateFormat !== 'auto' ? '-' + dateFormat : ''}${timeoutSeconds ? '-t' + timeoutSeconds : ''}${onlySuites ? '-' + onlySuites.replace(/,/g, '+') : ''}-${limit}.json`, JSON.stringify(run, null, 1).replaceAll(key || '\u0000', '[REDACTED]'));
  console.log(JSON.stringify({ model: run.model, status: run.status, cases: run.results.length, errors: t.errors, field_accuracy: +t.field_accuracy.toFixed(4), fields: `${t.fields_ok}/${t.fields_total}`, rows: `${t.rows_exact}/${t.rows_expected}`, box_hit: +t.box_hit_rate.toFixed(3), docs: `${t.matched}/${t.docs}`, extra: t.extra, usage: t.usage, seconds: Math.round(t.ms / 1000), per_case: run.results.map(r => `${r.case_id}:${r.status === 'error' ? 'ERR ' + String(r.error).slice(0, 80) : summarize([r]).fields_ok + '/' + summarize([r]).fields_total}`) }, null, 1));
} finally { await browser?.close(); await server.close(); await rm(out, { recursive: true, force: true }); }
