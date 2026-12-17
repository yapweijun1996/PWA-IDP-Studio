// Opt-in paid run against the original 24 synthetic documents through the PWA.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../../server/config.mjs';
import { launchBrowser, until } from './cdp.mjs';
import { buildApp, startServer } from './server.mjs';
import { batches, click, text } from './helpers.mjs';

const [option, ...extra] = process.argv.slice(2);
const providers = {
  openai: { model: 'gpt-6-luna', url: 'https://api.openai.com' },
  anthropic: { model: 'claude-haiku-5-5', url: 'https://api.anthropic.com' },
};
const selectedProvider = option === undefined ? 'openai' : option.startsWith('--provider=') ? option.slice(11) : '';
const alternating = option === '--alternating';
if (extra.length || (!alternating && !Object.hasOwn(providers, selectedProvider))) {
  throw new Error('Use --provider=openai, --provider=anthropic or --alternating.');
}
const schedule = alternating ? [
  ['openai', 'anthropic'], ['anthropic', 'openai'], ['openai', 'anthropic'], ['anthropic', 'openai'],
] : [[selectedProvider]];
const suite = 'concurrency-panel';
const read = path => readFile(new URL('../../' + path, import.meta.url));
const keys = loadConfig().settings.keys;
for (const provider of new Set(schedule.flat())) {
  if (!keys[provider]) throw new Error(`Missing credential for ${provider}.`);
}
const catalog = JSON.parse(await read('src/lib/benchmarkSuites.json'));
const prior = JSON.parse(await read('docs/qa/2026-12-16/benchmark-concurrency/measurements.json'));
const reference = prior.cases.filter(item => item.provider === 'openai' && item.workers === 6);
const manifest = await read('public/playground/stress/suite.json');
const manifestSha256 = createHash('sha256').update(manifest).digest('hex');
assert.equal(manifestSha256, prior.manifestSha256);
assert.equal(reference.length, 24);
assert.deepEqual(catalog[suite].cases, reference.map(item => item.name));
const formats = new Map(JSON.parse(manifest).map(item => [item.name, item.format]));
const filenames = reference.map(item => `${item.name}.${formats.get(item.name)}`);

async function runPanel(server, downloads, provider, round) {
  const { model, url: providerUrl } = providers[provider];
  const key = keys[provider];
  let browser, phase = 'launch Chrome';
  const pending = new Set();
  const statuses = [];
  let peak = 0, requests = 0, transportErrors = 0, unexpected = 0;
  try {
    await mkdir(downloads);
    browser = await launchBrowser();
    const origin = new URL(server.url).origin;
    const settings = JSON.stringify({ provider, keys: { [provider]: key }, models: { [provider]: model }, maxPages: 100 });
    await browser.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.origin === ${JSON.stringify(origin)}) localStorage.setItem('idp-studio.settings.v1', ${JSON.stringify(settings)});`,
    });
    await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    browser.on('Network.requestWillBeSent', ({ requestId, request }) => {
      if (request.method !== 'POST') return;
      if (new URL(request.url).origin !== providerUrl) { unexpected++; return; }
      requests++;
      pending.add(requestId);
      peak = Math.max(peak, pending.size);
    });
    browser.on('Network.responseReceived', ({ requestId, response }) => {
      if (pending.has(requestId)) statuses.push(response.status);
    });
    browser.on('Network.loadingFinished', ({ requestId }) => pending.delete(requestId));
    browser.on('Network.loadingFailed', ({ requestId }) => { if (pending.delete(requestId)) transportErrors++; });

    phase = 'open benchmark and preview the panel';
    await browser.navigate(server.url + '#/benchmarks');
    await click(browser, 'Load the 24-document benchmark', 'a');
    await text(browser, '24 documents selected');
    await text(browser, 'Up to 6 files run at a time.');
    await browser.wait("document.querySelectorAll('.pg-split select option').length === 24", 'fixture preview list');
    const selected = await browser.eval("Array.from(document.querySelectorAll('.pg-split select option'), item => item.textContent)");
    assert.deepEqual(selected, filenames);
    assert.equal(await browser.eval("document.querySelector('.pg-grid input[inputmode=decimal]').value"), '');
    assert.equal(requests + unexpected, 0);
    const startedAt = new Date().toISOString();
    const start = performance.now();
    phase = 'extract 24 documents';
    await click(browser, 'Run batch · 24');
    await browser.wait("document.body.innerText.includes('Accuracy report 24/24')", 'all batch results', 240000);
    const wallMs = Math.round(performance.now() - start);
    await until(() => !pending.size, 'provider streams settled');

    phase = 'download and verify the result';
    await click(browser, 'Download report · JSON');
    const data = await until(() => readFile(join(downloads, 'batch-report.json'), 'utf8').catch(() => undefined), 'JSON download');
    assert.ok(!data.includes(key));
    const report = JSON.parse(data);
    assert.equal(report.suite, suite);
    assert.equal(report.model, model);
    assert.equal(report.limit, undefined);
    assert.equal(report.partial, false);
    assert.equal(report.summary.files, reference.length);
    assert.equal(report.summary.scored, reference.length);
    assert.deepEqual(report.results.map(row => row.name), filenames);
    assert.deepEqual(report.results.map(row => row.total), reference.map(row => row.total));
    assert.ok(report.results.every(row => row.provider === provider && row.model === model));
    await text(browser, `${report.summary.correct}/${report.summary.total} · ${(100 * report.summary.correct / report.summary.total).toFixed(1)}%`);
    assert.equal(peak, 6);
    assert.equal(unexpected, 0);
    assert.ok(requests >= reference.length && statuses.some(status => status === 200));
    assert.equal((await batches(browser)).length, 0);
    const durations = report.results.map(row => row.ms).sort((a, b) => a - b);
    const { files, transactions, correct, total, failed, countMismatch, exactSplits, splitFiles, usd, input, output } = report.summary;
    console.log(JSON.stringify({
      status: 'PASS', ...(alternating && {round}), startedAt, provider, model, suite, manifestSha256, files, transactions, correct, total, failed, countMismatch,
      exactSplits, splitFiles, usd, input, output, wallMs, p95Ms: durations[Math.ceil(0.95 * durations.length) - 1],
      peak, requests, meteredCalls: report.summary.requests, statuses, transportErrors, browserErrors: browser.errors.length, downloaded: true,
      results: report.results.map(row => ({ name: row.name, ms: row.ms, correct: row.correct, total: row.total,
        missed: row.missed, failed: row.failed, exactPageGroups: row.boundaries?.exact, transactions: row.transactions, usd: row.usd })),
    }));
  } catch {
    // Browser diagnostics can contain credentials. Log only the failed phase and counters.
    console.error(JSON.stringify({ status: 'FAIL', phase, provider, round, peak, requests, statuses, transportErrors, unexpected }));
    return false;
  } finally {
    await browser?.close();
  }
  return true;
}

const directory = await mkdtemp(join(tmpdir(), 'idp-panel-live-'));
let server;
try {
  const build = join(directory, 'site');
  await buildApp('live-concurrency-panel', build);
  server = await startServer(build);
  for (const [index, order] of schedule.entries()) {
    const round = index + 1;
    for (const provider of order) {
      if (!await runPanel(server, join(directory, `${round}-${provider}`), provider, round)) throw new Error('PWA run failed.');
    }
  }
} finally {
  await server?.close();
  await rm(directory, { recursive: true, force: true });
}
