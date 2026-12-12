// Opt-in real-provider check (`npm run e2e:real`). Keys come from the git-ignored .env; nothing is mocked here,
// so it makes a few tiny billed requests. The default `npm run e2e` stays fully mocked and never reads .env.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchBrowser } from './cdp.mjs';
import { buildApp, startServer } from './server.mjs';
import { drop, batches, reload } from './helpers.mjs';

export async function loadEnv(path = '.env') {
  const env = {};
  for (const line of (await readFile(path, 'utf8').catch(() => '')).split('\n')) {
    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}
const scrub = (value, secrets) => secrets.reduce((s, k) => (k ? s.replaceAll(k, '[REDACTED]') : s), String(value));

export async function runReal(directory) {
  const env = await loadEnv();
  const secrets = [env.OPENAI_API_KEY, env.ANTHROPIC_API_KEY];
  const results = [];
  const step = async (name, fn) => {
    try { await fn(); results.push({ name, status: 'PASS' }); }
    catch (e) { results.push({ name, status: 'FAIL', reason: scrub(e.message, secrets) }); }
  };
  const need = name => { if (!env[name]) throw new Error(`${name} is empty in .env`); return env[name]; };

  await step('real-anthropic-key', async () => {
    const r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': need('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' } });
    assert.equal(r.status, 200, `Anthropic /v1/models returned ${r.status}`);
  });
  await step('real-openai-key', async () => {
    const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${need('OPENAI_API_KEY')}` } });
    assert.equal(r.status, 200, `OpenAI /v1/models returned ${r.status}`);
  });
  // End to end through the real UI with the real provider endpoint (BYOK), no request interception.
  for (const { provider, name } of [{ provider: 'openai', name: 'OPENAI_API_KEY' }, { provider: 'anthropic', name: 'ANTHROPIC_API_KEY' }]) {
    await step(`real-${provider}-extraction`, async () => {
      const key = need(name);
      await buildApp('e2e-real'); const server = await startServer('dist'); let browser;
      try {
        browser = await launchBrowser();
        await browser.navigate(server.url);
        await browser.wait('!!document.querySelector("main h1")', 'application initial render', 30000);
        await browser.eval(`localStorage.setItem('idp-studio.settings.v1', ${JSON.stringify(JSON.stringify({ provider, keys: { [provider]: key }, models: {}, maxPages: 100 }))})`);
        await reload(browser);
        await drop(browser, 'invoice.png');
        const batch = (await batches(browser)).find(b => b.source_files[0].filename === 'invoice.png');
        assert.ok(batch, `Batch persisted after a real ${provider} extraction`);
        assert.ok(batch.documents.length >= 1, 'At least one document extracted');
        assert.equal(await browser.eval('JSON.stringify(localStorage)').then(s => s.includes(key)), true, 'Key stays in this browser only');
        assert.ok(!JSON.stringify(batch).includes(key), 'Key absent from stored batch');
      } finally { await browser?.close(); await server.close(); }
    });
  }
  return results;
}
