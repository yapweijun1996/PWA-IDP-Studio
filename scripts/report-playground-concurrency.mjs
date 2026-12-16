// Turn the opt-in concurrency study log into a reproducible public report.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const [path, ...extra] = process.argv.slice(2);
if (!path || extra.length) throw new Error('Pass a concurrency study, GPT retest, or GPT rounds log.');

const records = (await readFile(path, 'utf8')).split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
const [metadata] = records;
const root = new URL('../', import.meta.url);
const manifest = await readFile(new URL('public/playground/stress/suite.json', root));
const hash = createHash('sha256').update(manifest).digest('hex');
const repeated = metadata?.mode === 'gpt-rounds';
const retest = metadata?.mode === 'gpt-retest' || repeated;
const workers = retest ? [6, 12] : [1, 6, 12];
const providerIds = retest ? ['openai'] : ['openai', 'anthropic'];
const schedule = repeated ? [[6, 12], [12, 6], [6, 12], [12, 6]] : [workers];
const plan = schedule.flatMap((order, index) =>
  order.map(concurrency => ({ concurrency, round: repeated ? index + 1 : undefined }))
);
const started = new Date(metadata?.startedAt);
const expectedFiles = new Set(JSON.parse(manifest).map(item => item.name));
const nonnegative = value => Number.isFinite(value) && value >= 0;
const count = value => Number.isInteger(value) && value >= 0;
if (metadata?.type !== 'study' || !Number.isFinite(started.valueOf()) || metadata.manifestSha256 !== hash ||
  JSON.stringify(metadata.workers) !== JSON.stringify(workers) ||
  (repeated && JSON.stringify(metadata.schedule) !== JSON.stringify(schedule)) || metadata.files?.length !== 24 ||
  new Set(metadata.files).size !== 24 || metadata.files.some(file => !expectedFiles.has(file)) ||
  metadata.models?.length !== providerIds.length || !nonnegative(metadata.estimatedBudgetUsdPerProvider) ||
  providerIds.some(id => !metadata.models.some(model => model.provider === id && /^[a-z0-9][a-z0-9._-]*$/i.test(model.model) &&
    nonnegative(model.price?.input) && nonnegative(model.price?.output)))) throw new Error('Invalid study metadata.');

const priorPath = '2026-12-16/benchmark-concurrency/';
const prior = retest ? JSON.parse(await readFile(new URL('docs/qa/' + priorPath + 'measurements.json', root))) : undefined;
const priorCases = prior?.cases.filter(row => row.provider === 'openai' && row.workers === 6) ?? [];
if (prior && (metadata.models[0].model !== 'gpt-6-luna' || prior.manifestSha256 !== hash ||
  JSON.stringify(priorCases.map(row => row.name)) !== JSON.stringify(metadata.files))) throw new Error('Retest panel changed.');

const stageRows = records.filter(row => row.type === 'stage');
const caseRows = records.filter(row => row.type === 'case');
const stages = plan.length * providerIds.length;
if (stageRows.length !== stages || caseRows.length !== stages * metadata.files.length ||
  records.length !== 1 + stageRows.length + caseRows.length) throw new Error('Incomplete study.');
if (repeated && stageRows.some((row, index) =>
  row.round !== plan[index].round || row.workers !== plan[index].concurrency)) {
  throw new Error('Observed stage order does not match the planned rounds.');
}

const quantile = (values, q) => {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.ceil(q * ordered.length) - 1];
};
const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);
const rounded = value => Number(value.toFixed(10));
const baseTotals = new Map(priorCases.map(row => [row.name, row.total]));
const detail = [];
const results = [];
for (const { provider, model, price } of metadata.models) for (const { concurrency, round } of plan) {
  const combination = row => row.provider === provider && row.workers === concurrency && row.round === round;
  const [stage, duplicate] = stageRows.filter(combination);
  const found = caseRows.filter(combination);
  const files = new Map(found.map(row => [row.name, row]));
  if (!stage || duplicate || stage.model !== model || !nonnegative(stage.wallMs) || stage.wallMs === 0 ||
    !count(stage.peakCalls) || !count(stage.capacityErrors) || found.length !== metadata.files.length ||
    files.size !== metadata.files.length) throw new Error('Invalid stage.');

  const rows = metadata.files.map(name => {
    const row = files.get(name);
    if (!row || row.model !== model || row.suite !== 'stress' ||
      ![row.correct, row.total, row.transactions, row.calls, row.unmeteredCalls].every(count) ||
      row.correct > row.total || row.total < 1 || row.unmeteredCalls > row.calls || row.expected !== 1 ||
      !Array.isArray(row.missed) || row.missed.length !== row.total - row.correct ||
      row.missed.some(key => typeof key !== 'string' || !/^\[\d+\][a-z0-9_.\[\]]+$/i.test(key)) ||
      typeof row.failed !== 'boolean' || typeof row.boundaries?.exact !== 'boolean' || !nonnegative(row.ms) ||
      !count(row.usage?.input) || !count(row.usage?.output)) throw new Error('Invalid per-file result.');
    if (baseTotals.has(name) && row.total !== baseTotals.get(name)) throw new Error('Reference counts differ between stages.');
    baseTotals.set(name, row.total);
    const usd = (row.usage.input * price.input + row.usage.output * price.output) / 1e6;
    if (!nonnegative(row.usd) || Math.abs(usd - row.usd) > 1e-10) throw new Error('Estimated token cost does not reconcile.');
    return {
      name, ms: row.ms, correct: row.correct, total: row.total, missed: row.missed, pageGroupsExact: row.boundaries.exact,
      transactions: row.transactions, failed: row.failed, calls: row.calls, unmeteredCalls: row.unmeteredCalls,
      input: row.usage.input, output: row.usage.output, usd: rounded(usd),
    };
  });

  const successful = rows.filter(row => !row.failed).length;
  results.push({
    provider, model, workers: concurrency, ...(round && { round }), files: rows.length, successful,
    wallMs: stage.wallMs, p50Ms: quantile(rows.map(row => row.ms), 0.50), p95Ms: quantile(rows.map(row => row.ms), 0.95),
    peakCalls: stage.peakCalls, capacityErrors: stage.capacityErrors,
    correct: sum(rows, row => row.correct), total: sum(rows, row => row.total),
    exactPageGroups: rows.filter(row => row.pageGroupsExact).length,
    wrongTransactionCounts: rows.filter(row => row.transactions !== 1).length,
    calls: sum(rows, row => row.calls), unmeteredCalls: sum(rows, row => row.unmeteredCalls),
    input: sum(rows, row => row.input), output: sum(rows, row => row.output),
    estimatedUsd: rounded(sum(rows, row => row.usd)),
  });
  detail.push({ provider, model, workers: concurrency, ...(round && { round }), rows });
}

const date = retest ? new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Singapore', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(started) : started.toISOString().slice(0, 10);
const source = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const directory = new URL('docs/qa/' + date + (
  repeated ? '/benchmark-concurrency-rounds/' : retest ? '/benchmark-concurrency-retest/' : '/benchmark-concurrency/'
), root);
await mkdir(directory, { recursive: true });
await writeFile(new URL('measurements.json', directory), JSON.stringify({
  date, engineSource: source, startedAt: started.toISOString(), manifestSha256: hash,
  estimatedBudgetUsdPerProvider: metadata.estimatedBudgetUsdPerProvider,
  ...(retest && { comparison: '../../' + priorPath + 'measurements.json' }),
  ...(repeated && { schedule }),
  workers, models: metadata.models, results,
}, null, 2).replace(/\n}$/, ',\n  "cases": [\n') + detail.flatMap(({ rows, ...stage }) =>
  rows.map(row => '    ' + JSON.stringify({ ...stage, ...row }))).join(',\n') + '\n  ]\n}\n');

if (repeated) {
  const { formatRounds } = await import('./playground-concurrency-rounds.mjs');
  await writeFile(new URL('README.md', directory), formatRounds({
    date, source, results, detail, prior, schedule, budget: metadata.estimatedBudgetUsdPerProvider,
  }));
  process.exit();
}

const sec = ms => (ms / 1000).toFixed(2);
const summary = results.map(r => {
  const baseline = results.find(row => row.provider === r.provider && row.workers === workers[0]);
  return `| ${r.model} | ${r.workers} | ${r.peakCalls} | ${sec(r.wallMs)} | ${(baseline.wallMs / r.wallMs).toFixed(2)}× | ${(r.successful * 60000 / r.wallMs).toFixed(1)} | ${sec(r.p50Ms)} | ${sec(r.p95Ms)} | ${r.estimatedUsd.toFixed(6)} |`;
}).join('\n');
const quality = results.map(r =>
  `| ${r.model} | ${r.workers} | ${r.successful}/${r.files} | ${r.correct}/${r.total} | ${r.exactPageGroups}/${r.files} | ${r.wrongTransactionCounts} | ${r.calls} | ${r.capacityErrors} | ${r.unmeteredCalls} |`).join('\n');
const eligible = r => r.successful === r.files && r.correct === r.total && r.exactPageGroups === r.files &&
  !r.wrongTransactionCounts && !r.capacityErrors && !r.unmeteredCalls;
const findings = providerIds.map(provider => {
  const runs = results.filter(r => r.provider === provider);
  const mid = runs.find(r => r.workers === 6);
  const high = runs.find(r => r.workers === 12);
  const fastest = runs.filter(eligible).sort((a, b) => a.wallMs - b.wallMs)[0];
  const change = (a, b, precision) => (b >= a ? '+' : '-') + (Math.abs(b / a - 1) * 100).toFixed(precision) + '%';
  const changeFee = mid.estimatedUsd > 0 ? change(mid.estimatedUsd, high.estimatedUsd, 1) : 'unavailable';
  const choice = fastest ? `Fastest with full checks and no observed capacity errors was ${fastest.workers} workers.` :
    'Review quality and capacity errors before using these timings to select a worker count.';
  return `- **${mid.model}** · Moving from 6 to 12 workers changed batch wall time by ${change(mid.wallMs, high.wallMs, 1)}, p95 by ${mid.p95Ms ? change(mid.p95Ms, high.p95Ms, 1) : 'unavailable'}, and estimated cost by ${changeFee}. ${choice}`;
}).join('\n');

const exceptions = detail.flatMap(stage => stage.rows.filter(row =>
  row.failed || row.missed.length || !row.pageGroupsExact || row.transactions !== 1
).map(row => {
  const checks = row.missed.map(path => String.fromCharCode(96) + path + String.fromCharCode(96)).join(', ');
  return `- **${stage.model} · ${stage.workers} workers · ${row.name}** · ${row.correct}/${row.total} reference checks.` +
    (checks ? ` Unmatched checks include ${checks}.` : '') +
    (row.failed ? ' Extraction failed.' : '') +
    (row.pageGroupsExact ? '' : ' Page groups differ.') +
    (row.transactions === 1 ? '' : ` Expected one transaction and found ${row.transactions}.`);
}));
const deviations = exceptions.length ? exceptions.join('\n') : 'Every stage matched all supplied reference checks and page groups.';

let comparison = '';
if (prior) {
  const target = 'po-70131';
  const earlier = prior.cases.find(row => row.provider === 'openai' && row.workers === 12 && row.name === target);
  const earlierSix = prior.results.find(row => row.provider === 'openai' && row.workers === 6);
  const earlierTwelve = prior.results.find(row => row.provider === 'openai' && row.workers === 12);
  const [six, twelve] = detail.map(stage => stage.rows.find(row => row.name === target));
  if (!earlier || earlier.missed.length !== 7 || !earlierSix || !earlierTwelve || !six || !twelve) throw new Error('Original comparison is incomplete.');
  const overlap = row => earlier.missed.filter(key => row.missed.includes(key)).length;
  const difference = results[0].correct - results[1].correct;
  const finding = difference > 0 ? `The 12-worker retest scored ${difference} fewer reference checks than the 6-worker retest.` :
    difference < 0 ? `The 12-worker retest scored ${-difference} more reference checks than the 6-worker retest.` :
      'The two worker settings earned the same total reference score in the retest.';
  comparison = `## Comparison with the original run

| Run | 6 workers | 12 workers | Original seven checks missed on po-70131 at 12 workers |
| --- | ---: | ---: | ---: |
| Original | ${earlierSix.correct}/${earlierSix.total} | ${earlierTwelve.correct}/${earlierTwelve.total} | 7/7 |
| Retest | ${results[0].correct}/${results[0].total} | ${results[1].correct}/${results[1].total} | ${overlap(twelve)}/7 |

${finding} On po-70131, ${overlap(six)} of the original seven checks were unmatched at 6 workers and ${overlap(twelve)} at 12 workers. Each file ran once per setting per run. The original workstation run also had an independent Anthropic workload.

[Original study](../../${priorPath}README.md)

`;
}

const intro = retest
  ? 'GPT-6 Luna processed the exact same 24 synthetic files and references from the original study at 6 and 12 workers, for 48 file evaluations. The ordered file list, stress manifest digest and fixture checksums were checked before dispatch.'
  : 'Both models processed the same 24 synthetic files at 1, 6 and 12 workers per provider, for 144 file evaluations. The panel includes eight single-page PDFs, all twelve multipage stress PDFs, and four synthetic photos. All files were checked against the stress manifest before dispatch. Labels and answers were used locally for scoring.';
const method = retest
  ? 'Only GPT-6 Luna ran. The 6-worker stage finished before the 12-worker stage began.'
  : 'The two providers ran independently on the same workstation. Each provider ran the three stages in order, and a stage finished before the next stage started for that provider.';
const flag = retest ? '--gpt-concurrency-retest' : '--concurrency-study';

await writeFile(new URL('README.md', directory), `# ${retest ? 'GPT-6 Luna concurrency retest' : 'Real-model concurrency study'}

**${date} · Engine source ${source}**

${intro}

${comparison}## Speed and estimated cost

| Model | Workers | Peak in-flight calls | Batch seconds | Speedup vs. ${workers[0]} | Successful files/min | File p50 (s) | File p95 (s) | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${summary}

${findings}

**Total metered cost estimate** USD ${sum(results, r => r.estimatedUsd).toFixed(6)}.

## Result checks and provider capacity

| Model | Workers | Files completed | Reference checks | Exact page groups | Wrong transaction counts | Model calls | Rate-limit or overload errors | Unmetered calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${quality}

## Case differences

${deviations}

Each case ran once per stage, so the differences describe this run.

## Method and scope

- Worker counts limit parallel document extraction within each provider. ${method}
- Batch time runs from worker dispatch until the last document returns. File latency starts when a worker takes the file and includes rendering, provider calls and validation, with queue time excluded. Percentiles use nearest rank across all 24 file attempts. Throughput counts completed extractions. Peak in-flight calls counts active requests observed by the stream wrapper.
- SDK retries were disabled. The extraction workflow can still make several model calls for one file. Capacity errors count provider rate-limit or overload responses, including calls followed by a successful extraction.
- Each provider shared an estimated USD ${metadata.estimatedBudgetUsdPerProvider.toFixed(2)} reserve limit across all stages. Cost estimates use the project's recorded token prices and include observed tokens from metered calls. The tested credentials and this single run characterize the current workload and conditions. Provider limits and cache behavior can vary.
- Reproduce with \`npm run benchmark:playground:live -- ${flag} > study.log\`, then run \`node scripts/report-playground-concurrency.mjs study.log\` from the same engine checkout. The runner completes all stages and returns a nonzero status if a reference check fails. See [stage and per-file measurements](measurements.json).
`);
