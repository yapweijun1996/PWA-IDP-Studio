// Opt-in live benchmark. Only published synthetic fixtures may be submitted.
import { streamSimple } from '@mariozechner/pi-ai';
import { mixedCases } from './playground-mixed.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadConfig } from '../server/config.mjs';
import { extract } from '../server/runner.mjs';
import { callBudget, costUsd, splitScore, buildModel, flatten, valuesOf, equivalent, scoreAnswers, newUsage, meteredStream } from '../server/.build/engine.mjs';

const { settings } = loadConfig();
const catalog = JSON.parse(await readFile(new URL('../src/lib/benchmarkSuites.json', import.meta.url)));
const flags = process.argv.slice(2);
const suiteFlags = flags.filter(flag => flag === '--all' || flag === '--mixed' || Object.hasOwn(catalog, flag.slice(2)) && flag.startsWith('--'));
const onlyFlags = flags.filter(flag => flag.startsWith('--case='));
if (suiteFlags.length > 1 || onlyFlags.length > 1 || flags.length !== suiteFlags.length + onlyFlags.length) {
  throw new Error('Select one known suite or --all and an optional --case=NAME.');
}
const selection = suiteFlags[0]?.slice(2) ?? 'starter';
const only = onlyFlags[0]?.slice(7);
if (only !== undefined && (!only || selection === 'all')) throw new Error('--case requires one suite.');
if (selection === 'stress') await import('./stress-printforms.mjs');

const expectedNames = {
  starter: ['charges', 'continuation', 'two-invoices'],
  splits: ['continued-first', 'continued-last', 'sandwich'],
  scans: ['scan', 'blur', 'bilingual'],
  vendors: ['harbor', 'cedar', 'orchid'],
  imagegen: ['copier', 'soft', 'chinese', 'packet'],
  complex: ['warehouse', 'dispatch', 'printform'],
};
const chosen = selection === 'all' ? Object.keys(catalog) : [selection];
const cases = [];
// Verify every file and answer before the first request, even when scoring one case.
for (const suite of chosen) {
  const root = new URL('../public/playground/' + (suite === 'starter' ? '' : suite + '/'), import.meta.url);
  const fixtures = suite === 'mixed' ? mixedCases : JSON.parse(await readFile(new URL('suite.json', root)));
  if (catalog[suite] && fixtures.length !== catalog[suite].files) throw new Error('Fixture count changed.');
  const names = new Set();
  for (const fixture of fixtures) {
    const { name, answers, sha256 } = fixture;
    if (!/^[a-z0-9-]+$/.test(name) || names.has(name) || expectedNames[suite] && !expectedNames[suite].includes(name) || !Array.isArray(answers) || !answers.length) {
      throw new Error('Invalid fixture.');
    }
    names.add(name);
    const image = fixture.format ? fixture.format === 'jpg' : suite === 'scans' || suite === 'vendors';
    const filename = name + (image ? '.jpg' : '.pdf');
    const bytes = suite === 'mixed' ? fixture.bytes : await readFile(new URL(filename, root));
    if (suite !== 'mixed' && createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Fixture changed.');
    if (only === undefined || name === only) cases.push({ suite, fixture, filename, bytes, image, ref: flatten(answers) });
  }
}
if (!cases.length) throw new Error('Unknown case.');

const providers = Object.entries({ openai: 'api.openai.com', anthropic: 'api.anthropic.com' }).map(([provider, host]) => {
  const config = { ...settings, provider };
  const model = buildModel(config);
  const meter = callBudget(config, 0.50);
  if (!settings.keys[provider]) throw new Error(provider + ' credential missing.');
  if (new URL(model.baseUrl).origin !== 'https://' + host) throw new Error('Unexpected provider endpoint.');
  if (!meter.price || meter.maximum === null || meter.maximum > 0.50) throw new Error('Configure a priced model within the benchmark budget.');
  return { provider, model, config, meter };
});

function failureKind(message) {
  if (/budget_exceeded/i.test(message)) return 'budget';
  if (/insufficient_quota|credit balance|billing/i.test(message)) return 'quota';
  if (/429|rate.limit|overload|529/i.test(message)) return 'rate_limit';
  if (/401|403|authentication|unauthorized|permission/i.test(message)) return 'authentication';
  if (/404|model.not.found/i.test(message)) return 'model_unavailable';
  if (/timeout|timed.out|abort/i.test(message)) return 'timeout';
  return 'extraction';
}

async function runCase({suite, fixture, filename, bytes, image, ref}, {provider, model, config, meter}) {
  const {name, answers, groups} = fixture;
  const usage = newUsage();
  const start = performance.now();
  let calls = 0, unidentifiedUsage = 0, failure;
  const stream = async (selected, context, options) => {
    try {
      const settle = meter.reserve();
      calls++;
      const result = await streamSimple(selected, context, { ...options, maxRetries: 0 });
      const message = await result.result();
      const u = message?.usage;
      const input = (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0);
      const output = u?.output ?? 0;
      settle({ input, output });
      if (!input && !output) unidentifiedUsage++;
      if (message?.stopReason === 'error') failure = failureKind(message.errorMessage ?? '');
      return result;
    } catch (error) {
      failure = failureKind(String(error?.message));
      throw error;
    }
  };
  let batch;
  try {
    batch = await extract({
      id: name, bytes, filename, type: image ? 'image/jpeg' : 'application/pdf', settings: config,
      signal: AbortSignal.timeout(180000), progress: () => {}, streamFn: meteredStream(usage, stream),
    });
  } catch (error) {
    failure ??= failureKind(String(error?.message));
  }
  const data = valuesOf({ batch });
  const failed = !batch || batch.batch.status === 'failed' || batch.pages.some(p => p.status === 'error') || !usage.requests;
  const missed = Object.keys(ref).filter(key => !equivalent(key, ref[key], data[key]));
  const boundaries = groups ? splitScore(groups, batch) : undefined;
  const transactions = batch?.transactions.length ?? 0;
  console.log(JSON.stringify({
    suite, name, provider, model: model.id, boundaries, transactions, expected: answers.length, ...scoreAnswers(ref, data),
    missed, failed, ...(failed && { failure: failure ?? 'extraction' }), ms: Math.round(performance.now()-start),
    usage, calls, unmeteredCalls: Math.max(unidentifiedUsage, calls-usage.requests), usd: costUsd(usage, meter.price),
  }));
  if (failed || boundaries?.exact === false || missed.length || transactions !== answers.length) process.exitCode = 1;
}

const jobs = cases.flatMap(fixture => providers.map(provider => [fixture, provider]));
let cursor = 0;
await Promise.all(Array.from({ length: ['all', 'stress'].includes(selection) ? 6 : 1 }, async () => {
  while (cursor < jobs.length) await runCase(...jobs[cursor++]);
}));
