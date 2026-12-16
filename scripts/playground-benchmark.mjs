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
const suiteFlags = flags.filter(flag => flag === '--all' || flag === '--mixed' || flag === '--concurrency-study' || flag === '--gpt-concurrency-retest' || flag === '--gpt-concurrency-rounds' || Object.hasOwn(catalog, flag.slice(2)) && flag.startsWith('--'));
const onlyFlags = flags.filter(flag => flag.startsWith('--case='));
if (suiteFlags.length > 1 || onlyFlags.length > 1 || flags.length !== suiteFlags.length + onlyFlags.length) {
  throw new Error('Select one known suite or one of --all, --concurrency-study, --gpt-concurrency-retest, and --gpt-concurrency-rounds. An individual suite also accepts --case=NAME.');
}
const selection = suiteFlags[0]?.slice(2) ?? 'starter';
const only = onlyFlags[0]?.slice(7);
const repeated = selection === 'gpt-concurrency-rounds';
const retest = selection === 'gpt-concurrency-retest' || repeated;
// Leave room for in-flight reserves across eight stages of the repeated study.
const budget = repeated ? 0.65 : 0.50;
const study = selection === 'concurrency-study' || retest;
if (only !== undefined && (!only || selection === 'all' || study)) throw new Error('--case requires one suite.');
if (selection === 'stress') await import('./stress-printforms.mjs');

const expectedNames = {
  starter: ['charges', 'continuation', 'two-invoices'],
  splits: ['continued-first', 'continued-last', 'sandwich'],
  scans: ['scan', 'blur', 'bilingual'],
  vendors: ['harbor', 'cedar', 'orchid'],
  imagegen: ['copier', 'soft', 'chinese', 'packet'],
  complex: ['warehouse', 'dispatch', 'printform'],
};
const panel = 'concurrency-panel';
const chosen = selection === 'all' ? Object.keys(catalog).filter(suite => !catalog[suite].source) : [study ? panel : selection];
let manifestSha256;
const cases = [];
// Verify every file and answer before the first request, even when scoring one case.
for (const suite of chosen) {
  const folder = catalog[suite]?.source ?? suite;
  const members = catalog[suite]?.cases;
  const root = new URL('../public/playground/' + (folder === 'starter' ? '' : folder + '/'), import.meta.url);
  const manifest = suite === 'mixed' ? undefined : await readFile(new URL('suite.json', root));
  const fixtures = manifest ? JSON.parse(manifest) : mixedCases;
  if (study) manifestSha256 = createHash('sha256').update(manifest).digest('hex');
  if (catalog[folder] && fixtures.length !== catalog[folder].files) throw new Error('Fixture count changed.');
  if (members && JSON.stringify(fixtures.filter(fixture => members.includes(fixture.name)).map(fixture => fixture.name)) !== JSON.stringify(members)) {
    throw new Error('Changed benchmark panel');
  }
  const names = new Set();
  for (const fixture of fixtures) {
    const { name, answers, sha256 } = fixture;
    if (!/^[a-z0-9-]+$/.test(name) || names.has(name) || expectedNames[suite] && !expectedNames[suite].includes(name) || !Array.isArray(answers) || !answers.length) {
      throw new Error('Invalid fixture.');
    }
    names.add(name);
    const image = fixture.format ? fixture.format === 'jpg' : folder === 'scans' || folder === 'vendors';
    const filename = name + (image ? '.jpg' : '.pdf');
    const bytes = suite === 'mixed' ? fixture.bytes : await readFile(new URL(filename, root));
    if (suite !== 'mixed' && createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Fixture changed.');
    if (members && !members.includes(name)) continue;
    if (only === undefined || name === only) cases.push({ suite: study ? folder : suite, fixture, filename, bytes, image, ref: flatten(answers) });
  }
}
if (!cases.length) throw new Error('Unknown case.');
if (study && (cases.length !== 24 || cases.filter(item => item.image).length !== 4 ||
  cases.filter(item => item.fixture.groups.some(group => group.length > 1)).length !== 12)) {
  throw new Error('The concurrency study panel changed.');
}

const prior = retest ? JSON.parse(await readFile(new URL(
  '../docs/qa/2026-12-16/benchmark-concurrency/measurements.json', import.meta.url
))) : undefined;
if (prior) {
  const names = prior.cases.filter(row => row.provider === 'openai' && row.workers === 6).map(row => row.name);
  if (manifestSha256 !== prior.manifestSha256 ||
    JSON.stringify(names) !== JSON.stringify(cases.map(({ fixture }) => fixture.name))) {
    throw new Error('The original stress manifest or ordered file panel changed.');
  }
}

const hosts = { openai: 'api.openai.com', anthropic: 'api.anthropic.com' };
const providers = Object.entries(hosts).filter(([provider]) => !retest || provider === 'openai').map(([provider, host]) => {
  const config = {
    ...settings, provider,
    ...(retest && { models: { ...settings.models, openai: 'gpt-6-luna' } }),
  };
  const model = buildModel(config);
  const meter = callBudget(config, budget);
  if (!settings.keys[provider]) throw new Error(provider + ' credential missing.');
  if (new URL(model.baseUrl).origin !== 'https://' + host) throw new Error('Unexpected provider endpoint.');
  if (!meter.price || meter.maximum === null || meter.maximum > budget) throw new Error('Configure a priced model within the benchmark budget.');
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

async function runCase({suite, fixture, filename, bytes, image, ref}, {provider, model, config, meter}, stage) {
  const {name, answers, groups} = fixture;
  const usage = newUsage();
  const start = performance.now();
  let calls = 0, unidentifiedUsage = 0, failure;
  const stream = async (selected, context, options) => {
    let started = false;
    try {
      const settle = meter.reserve();
      calls++;
      started = true;
      if (stage) stage.peakCalls = Math.max(stage.peakCalls, ++stage.activeCalls);
      const result = await streamSimple(selected, context, { ...options, maxRetries: 0 });
      const message = await result.result();
      const u = message?.usage;
      const input = (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0);
      const output = u?.output ?? 0;
      settle({ input, output });
      if (!input && !output) unidentifiedUsage++;
      if (message?.stopReason === 'error') {
        failure = failureKind(message.errorMessage ?? '');
        if (stage && failure === 'rate_limit') stage.capacityErrors++;
      }
      return result;
    } catch (error) {
      failure = failureKind(String(error?.message));
      if (stage && failure === 'rate_limit') stage.capacityErrors++;
      throw error;
    } finally {
      if (started && stage) stage.activeCalls--;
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
    ...(stage && { type: 'case', workers: stage.workers }),
    ...(stage?.round && { round: stage.round }),
    suite, name, provider, model: model.id, boundaries, transactions, expected: answers.length, ...scoreAnswers(ref, data),
    missed, failed, ...(failed && { failure: failure ?? 'extraction' }), ms: Math.round(performance.now()-start),
    usage, calls, unmeteredCalls: Math.max(unidentifiedUsage, calls-usage.requests), usd: costUsd(usage, meter.price),
  }));
  if (failed || boundaries?.exact === false || missed.length || transactions !== answers.length) process.exitCode = 1;
}

async function runPool(jobs, workers, stage) {
  let cursor = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (cursor < jobs.length) await runCase(...jobs[cursor++], stage);
  }));
}

if (study) {
  const workers = retest ? [6, 12] : [1, 6, 12];
  // Each setting goes first in two rounds to reduce fixed order effects.
  const schedule = repeated ? [[6, 12], [12, 6], [6, 12], [12, 6]] : [workers];
  console.log(JSON.stringify({
    type: 'study', startedAt: new Date().toISOString(), manifestSha256, workers,
    ...(retest && { mode: repeated ? 'gpt-rounds' : 'gpt-retest' }),
    ...(repeated && { schedule }),
    files: cases.map(({ fixture }) => fixture.name),
    models: providers.map(({ provider, model, meter }) => ({ provider, model: model.id, price: meter.price })),
    estimatedBudgetUsdPerProvider: budget,
  }));
  await Promise.all(providers.map(async provider => {
    const jobs = cases.map(fixture => [fixture, provider]);
    for (const [index, order] of schedule.entries()) for (const count of order) {
      const stage = { workers: count, round: repeated ? index + 1 : undefined, activeCalls: 0, peakCalls: 0, capacityErrors: 0 };
      const start = performance.now();
      await runPool(jobs, count, stage);
      console.log(JSON.stringify({
        type: 'stage', provider: provider.provider, model: provider.model.id, workers: count,
        ...(stage.round && { round: stage.round }),
        wallMs: Math.round(performance.now() - start), peakCalls: stage.peakCalls, capacityErrors: stage.capacityErrors,
      }));
    }
  }));
} else {
  const jobs = cases.flatMap(fixture => providers.map(provider => [fixture, provider]));
  await runPool(jobs, ['all', 'stress', panel].includes(selection) ? 6 : 1);
}
