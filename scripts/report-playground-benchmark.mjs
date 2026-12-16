// Publish the scored all-suite snapshot and the corresponding Markdown report.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const [input, id, browserLog, ...extra] = process.argv.slice(2);
if (!input || !/^\d{4}-\d{2}-\d{2}$/.test(id ?? '') || extra.length) throw new Error('Pass the all-suite log, run date (YYYY-MM-DD), and optional live browser log.');
const date = new Date(id + 'T00:00:00Z');
if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== id) throw new Error('Invalid run date.');
const displayDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const write = (path, text) => writeFile(new URL(path, root), text);
const catalog = JSON.parse(await read('src/lib/benchmarkSuites.json'));
const providers = ['openai', 'anthropic'];
const rows = (await readFile(input, 'utf8')).split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
const byCase = new Map(rows.map(row => [[row.suite, row.name, row.provider].join('/'), row]));
const ordered = [];
const manifests = {};
const expected = Object.values(catalog).reduce((sum, suite) => sum + suite.files, 0) * providers.length;
if (rows.length !== expected || byCase.size !== expected) throw new Error('Missing or duplicate benchmark rows.');

for (const [suite, details] of Object.entries(catalog)) {
  const raw = await read('public/playground/' + (suite === 'starter' ? '' : suite + '/') + 'suite.json');
  const manifest = JSON.parse(raw);
  manifests[suite] = createHash('sha256').update(raw).digest('hex');
  if (manifest.length !== details.files) throw new Error('Catalog is out of sync.');
  for (const item of manifest) for (const provider of providers) {
    const row = byCase.get([suite, item.name, provider].join('/'));
    if (!row || row.expected !== item.answers.length || row.correct + row.missed.length !== row.total ||
      !Number.isFinite(row.ms) || row.ms < 0 || !/^[a-z0-9][a-z0-9._-]*$/i.test(row.model) ||
      row.missed.some(path => !/^\[\d+\][a-z0-9_.\[\]]+$/i.test(path))) throw new Error('Invalid case result.');
    const model = row.model;
    const usd = row.usage.input + row.usage.output ? Number(row.usd.toFixed(10)) : null;
    // Copy only measured fields from the local runner. No payloads, extracted text, or raw errors.
    ordered.push({
      suite, name: item.name, provider, model, expected: row.expected, transactions: row.transactions, correct: row.correct, total: row.total,
      missed: row.missed, failed: row.failed, ...(row.failure && { failure: row.failure }),
      ...(item.groups && { pageGroupsExact: row.boundaries?.exact === true }),
      ms: row.ms, usage: { input: row.usage.input, output: row.usage.output, requests: row.usage.requests },
      calls: row.calls, unmeteredCalls: row.unmeteredCalls, usd,
    });
  }
}

const source = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const snapshot = { date: id, engineSource: source, budgetUsdPerProvider: 0.5, manifestSha256: manifests };
const path = 'src/lib/liveBenchmark.json';
await write(path, JSON.stringify(snapshot, null, 2).replace(/\n}$/, ',\n  "rows": [\n') +
  ordered.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ]\n}\n');

function stats(results) {
  const sum = pick => results.reduce((a, row) => a + pick(row), 0);
  const withGroups = results.filter(row => row.pageGroupsExact !== undefined);
  return {
    files: results.length, correct: sum(row => row.correct), total: sum(row => row.total),
    exact: withGroups.filter(row => row.pageGroupsExact).length, grouped: withGroups.length,
    mismatches: results.filter(row => row.transactions !== row.expected).length,
    failed: results.filter(row => row.failed).length, calls: sum(row => row.calls),
    input: sum(row => row.usage.input), output: sum(row => row.usage.output),
    unmetered: sum(row => row.unmeteredCalls), seconds: sum(row => row.ms) / results.length / 1000,
    usd: sum(row => row.usd ?? 0),
  };
}
const tableRow = (label, results) => {
  const s = stats(results);
  return `| ${label} | ${s.files} | ${s.correct.toLocaleString('en-US')}/${s.total.toLocaleString('en-US')} | ${s.grouped ? s.exact + '/' + s.grouped : '—'} | ${s.mismatches} | ${s.failed} | ${s.calls} | ${s.seconds.toFixed(2)} | ${s.usd.toFixed(6)} |`;
};
const tableHeader = '| Model or suite | Files | Reference checks | Exact page groups | Count mismatches | Failed files | Calls | Mean seconds per file | Est. USD |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
const providerRows = providers.map(provider => ordered.filter(row => row.provider === provider));
const gaps = ordered.filter(r => r.failed || r.correct !== r.total || r.pageGroupsExact === false || r.transactions !== r.expected);
let browserEvidence = '';
if (browserLog) {
  const checks = (await readFile(browserLog, 'utf8')).split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  if (checks.length !== providers.length || new Set(checks.map(check => check.provider)).size !== providers.length ||
    checks.some(check => !providers.includes(check.provider) || check.status !== 'PASS' ||
      !ordered.some(row => row.provider === check.provider && row.model === check.model) ||
      !['desktop', 'phone'].includes(check.profile) || check.suite !== 'starter' ||
      check.files !== 3 || check.transactions !== 4 || check.total !== 68 ||
      !Number.isInteger(check.correct) || check.correct < 0 || check.correct > check.total ||
      !Number.isFinite(check.estimatedUsd) || check.estimatedUsd < 0 || check.downloaded !== true)) {
    throw new Error('Incomplete live browser evidence.');
  }
  browserEvidence = `## Browser end-to-end verification

Chrome opened the Benchmark library, loaded the starter suite, set a USD 0.05 estimated batch limit, ran it and downloaded the JSON report. A fresh browser profile was used for each provider.

| Model | Viewport | Files | Transactions | Reference checks | Est. USD |
| --- | --- | ---: | ---: | ---: | ---: |
${checks.map(check => `| ${check.model} | ${check.profile === 'phone' ? '390 × 844' : '1440 × 900'} | ${check.files} | ${check.transactions} | ${check.correct}/${check.total} | ${check.estimatedUsd.toFixed(6)} |`).join('\n')}

The downloaded reports contained no credentials. The test profiles created no uploads in the Files library. These browser calls were separate from the 238 scored CLI evaluations.

`;
}
const output = `# Live benchmark · All seven suites

**${displayDate} · Extraction engine ${source} · Auto mode**

Ran all 119 synthetic files once per provider, for 238 file-model evaluations. Each fixture was verified against its manifest checksum before submission. The scorer used the bundled answers locally, including line counts. The harness ran up to six file jobs concurrently against the providers' direct APIs, with a shared estimated USD 0.50 reserve limit for each provider.

## Overall

${tableHeader}
${providerRows.map(rows => tableRow(rows[0].provider + ' · ' + rows[0].model, rows)).join('\n')}

${providerRows.map(rows => {
  const s = stats(rows);
  return `- ${rows[0].model} · ${s.input.toLocaleString('en-US')} input tokens including cache reads and writes, ${s.output.toLocaleString('en-US')} output tokens, ${s.unmetered} calls with missing metering.`;
}).join('\n')}

## By suite

${providers.map((provider, index) => '### ' + providerRows[index][0].model + '\n\n' + tableHeader + '\n' +
  Object.entries(catalog).map(([suite, details]) => tableRow(details.title[0], ordered.filter(row => row.provider === provider && row.suite === suite))).join('\n')).join('\n\n')}

## Differences

${gaps.length ? gaps.map(row => `- ${row.model} · ${row.suite}/${row.name} · ${row.correct}/${row.total} checks${row.failed ? ' · ' + row.failure : ''}${row.pageGroupsExact === false ? ' · page groups differ' : ''}${row.transactions !== row.expected ? ' · transaction count ' + row.transactions + '/' + row.expected : ''}${row.missed.length ? ' · ' + row.missed.map(field => '\x60' + field + '\x60').join(', ') : ''}`).join('\n') : 'Both models matched every supplied check, transaction count and annotated page group in this run.'}

${browserEvidence}## Reproduce and interpret

- Run \`npm run benchmark:playground:live -- --all\` with the two provider keys configured locally. To reproduce this snapshot, save stdout and run \`node scripts/report-playground-benchmark.mjs PATH_TO_LOG YYYY-MM-DD [BROWSER_LOG]\` from the same engine checkout.
- The [case results](../../../../src/lib/liveBenchmark.json) contain per-file scores, reference keys for differences, timing, metering and manifest hashes. Blank page group cells mean that the fixture suite has no annotated page groups.
- Fees are token estimates using the prices configured in the project, with cache tokens counted at the ordinary input rate. Mean time includes parsing, model calls and validation for each file. Results vary with service behavior and workload. Reference checks cover supplied values. Extra fields, evidence boxes and quality on unfamiliar documents are outside the score.
`;
const outputPath = 'docs/qa/' + id + '/live-benchmarks/README.md';
await mkdir(new URL('.', new URL(outputPath, root)), { recursive: true });
await write(outputPath, output);
