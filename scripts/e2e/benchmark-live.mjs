// Opt-in paid check. Send the bundled starter PDFs to the two official providers through the browser.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../../server/config.mjs';
import { launchBrowser, until } from './cdp.mjs';
import { buildApp, startServer } from './server.mjs';
import { batches, click, field, text } from './helpers.mjs';

const { settings } = loadConfig();
const providers = [
  { id: 'openai', host: 'api.openai.com', profile: 'desktop' },
  { id: 'anthropic', host: 'api.anthropic.com', profile: 'phone' },
];
for (const { id } of providers) if (!settings.keys[id]) throw new Error(id + ' credential missing.');
const dir = await mkdtemp(join(tmpdir(), 'idp-live-batch-'));
const build = join(dir, 'site');
let server;
try {
  await buildApp('e2e-live-benchmark', build);
  server = await startServer(build);
  for (const { id, host, profile } of providers) {
    let browser, phase = 'initialization';
    try {
      const downloads = join(dir, id);
      await mkdir(downloads);
      browser = await launchBrowser({ profile });
      await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      const key = settings.keys[id];
      const config = JSON.stringify({ provider: id, keys: { [id]: key }, models: settings.models, maxPages: 10 });
      await browser.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `if(location.origin===${JSON.stringify(new URL(server.url).origin)}) localStorage.setItem('idp-studio.settings.v1',${JSON.stringify(config)});`,
      });
      const requests = [];
      browser.on('Network.requestWillBeSent', ({ request }) => {
        if (request.method !== 'POST' || !request.url.startsWith('http')) return;
        const { hostname } = new URL(request.url);
        requests.push(hostname);
      });
      phase = 'select starter suite';
      await browser.navigate(server.url + '#/benchmarks');
      await text(browser, 'Invoice essentials');
      await click(browser, 'Load 3 sample PDFs', 'a');
      await text(browser, '3 documents selected');
      assert.equal(requests.length, 0);
      await field(browser, 'Batch budget (USD)', '0.05');
      phase = 'real extraction';
      await click(browser, 'Run batch · 3');
      await browser.wait("document.body.innerText.includes('Accuracy report 3/3')", 'starter results', 180000);
      phase = 'download and validate report';
      await click(browser, 'Download report · JSON');
      const downloaded = await until(() => readFile(join(downloads, 'batch-report.json'), 'utf8').catch(() => undefined), 'batch report download');
      assert.ok(!downloaded.includes(key));
      const report = JSON.parse(downloaded);
      assert.equal(report.suite, 'starter');
      assert.equal(report.limit, 0.05);
      assert.equal(report.partial, false);
      assert.equal(report.summary.files, 3);
      assert.equal(report.summary.failed, 0);
      assert.equal(report.summary.countMismatch, 0);
      assert.equal(report.summary.transactions, 4);
      assert.equal(report.summary.scored, 3);
      assert.ok(report.summary.requests > 0 && requests.every(hostname => hostname === host) && requests.length > 0);
      assert.ok(report.results.every(row => row.provider === id));
      assert.equal((await batches(browser)).length, 0);
      console.log(JSON.stringify({
        status: 'PASS', provider: id, model: report.model, profile, suite: report.suite,
        files: report.summary.files, transactions: report.summary.transactions, correct: report.summary.correct,
        total: report.summary.total, estimatedUsd: report.summary.usd, requests: report.summary.requests, downloaded: true,
      }));
    } catch {
      // Browser and provider errors can include the configuration. Only report the known phase.
      console.error(JSON.stringify({ status: 'FAIL', provider: id, phase }));
      process.exitCode = 1;
    } finally { await browser?.close(); }
  }
} finally {
  await server?.close();
  await rm(dir, { recursive: true, force: true });
}
