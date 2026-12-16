const sum = (values, pick) => values.reduce((total, value) => total + pick(value), 0);
const sec = ms => (ms / 1000).toFixed(2);
const price = usd => usd.toFixed(6);
const range = values => sec(Math.min(...values)) + '–' + sec(Math.max(...values));
const sorted = values => values.toSorted((a, b) => a - b);
function median(values) {
  const ordered = sorted(values);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}
const exact = row => row.correct === row.total && row.pageGroupsExact && row.transactions === 1 && !row.failed;

export function formatRounds({ date, source, results, detail, prior, schedule, budget }) {
  const target = 'po-70131';
  const baseline = prior.cases.find(row => row.provider === 'openai' && row.workers === 12 && row.name === target);
  if (baseline?.missed.length !== 7) throw new Error('Original seven reference differences are missing.');
  const summaries = [6, 12].map(workers => {
    const stages = results.filter(row => row.workers === workers);
    const cases = detail.filter(row => row.workers === workers).flatMap(row => row.rows);
    const elapsed = sorted(cases.map(row => row.ms));
    const targetRows = cases.filter(row => row.name === target);
    return {
      workers, stages, cases,
      allChecks: sum(cases, row => row.total), matchedChecks: sum(cases, row => row.correct),
      exactFiles: cases.filter(exact).length, exactGroups: cases.filter(row => row.pageGroupsExact).length,
      completeStages: stages.filter(row => row.correct === row.total && row.successful === row.files &&
        row.exactPageGroups === row.files && !row.wrongTransactionCounts).length,
      wall: stages.map(row => row.wallMs), medianWall: median(stages.map(row => row.wallMs)),
      p95: elapsed[Math.ceil(0.95 * elapsed.length) - 1],
      p95ByStage: stages.map(row => row.p95Ms),
      usd: sum(stages, row => row.estimatedUsd),
      oldMisses: sum(targetRows, row => row.missed.filter(key => baseline.missed.includes(key)).length),
      oldTotal: targetRows.length * baseline.missed.length,
    };
  });
  const [low, high] = summaries;
  const faster = schedule.filter((_, index) =>
    high.stages[index].wallMs < low.stages[index].wallMs).length;
  const runRows = results.map(row =>
    `| ${row.round} | ${row.workers} | ${row.peakCalls} | ${sec(row.wallMs)} | ${sec(row.p95Ms)} | ${row.correct}/${row.total} | ${row.successful}/${row.files} | ${row.capacityErrors} | ${row.unmeteredCalls} | ${price(row.estimatedUsd)} |`
  ).join('\n');
  const summaryRows = summaries.map(row =>
    `| ${row.workers} | ${row.matchedChecks}/${row.allChecks} | ${row.completeStages}/${row.stages.length} | ${row.exactFiles}/${row.cases.length} | ${row.exactGroups}/${row.cases.length} | ${sec(row.medianWall)} | ${range(row.wall)} | ${sec(row.p95)} | ${range(row.p95ByStage)} | ${price(row.usd)} |`
  ).join('\n');
  const differences = detail.flatMap(stage => stage.rows.filter(row => !exact(row)).map(row =>
    `- Round ${stage.round} · ${stage.workers} workers · ${row.name} · ${row.correct}/${row.total} checks. ` +
    (row.missed.length ? 'Unmatched references include ' + row.missed.map(key => String.fromCharCode(96) + key + String.fromCharCode(96)).join(', ') + '.' : '') +
    (row.failed ? ' Extraction did not complete.' : '') +
    (row.pageGroupsExact ? '' : ' Page groups differ.') +
    (row.transactions === 1 ? '' : ` Found ${row.transactions} transactions where the reference has one.`)
  ));
  const pairedScores = schedule.map((_, index) => high.stages[index].correct - low.stages[index].correct);
  const lower = pairedScores.filter(score => score < 0).length;
  const equal = pairedScores.filter(score => score === 0).length;
  const tailRounds = schedule.filter((_, index) => high.p95ByStage[index] <= low.p95ByStage[index]).length;
  const capacity = sum(results, row => row.capacityErrors);
  const repeatedMisses = [...new Set(high.cases.filter(row => row.missed.length).map(row => row.name))]
    .map(name => ({
      name,
      higher: high.cases.filter(row => row.name === name && row.missed.length).length,
      lower: low.cases.filter(row => row.name === name && row.missed.length).length,
    }))
    .filter(row => row.higher > 1)
    .map(({ name, higher, lower }) =>
      `- ${name} had unmatched checks in ${higher}/${schedule.length} passes at 12 workers and ${lower}/${schedule.length} at 6 workers.`
    ).join('\n');
  return `# GPT-6 Luna concurrency stability

**${date} · Engine source ${source}**

GPT-6 Luna ran the same 24 synthetic files at 6 and 12 workers in each of four paired rounds. The original ordered file list, stress manifest digest, fixture checksums and reference counts were verified. The two settings ran sequentially within each pair. Their order alternated so each setting went first twice.

## Accuracy and latency across rounds

| Workers | Reference checks | Perfect stages | Files with all checks | Exact page groups | Median batch (s) | Batch range (s) | Pooled file p95 (s) | Stage p95 range (s) | Est. USD for four stages |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${summaryRows}

The 12-worker stage finished faster in ${faster}/${schedule.length} paired rounds. Its per-stage file p95 was at or below 6 workers in ${tailRounds}/${schedule.length} rounds. The pooled p95 and per-stage range describe the observed tail behavior separately from batch speed.

Across the ${schedule.length} paired rounds, 12 workers scored lower in ${lower}, equally in ${equal}, and higher in ${schedule.length - lower - equal}. On po-70131, the seven originally unmatched checks were unmatched ${low.oldMisses}/${low.oldTotal} times at 6 workers and ${high.oldMisses}/${high.oldTotal} times at 12 workers. The original run recorded all seven misses in a single 12-worker pass.

## Round results in execution order

| Round | Workers | Peak calls | Batch (s) | File p95 (s) | Reference checks | Files completed | Rate-limit or overload errors | Unmetered calls | Est. USD |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${runRows}

Total estimated token cost was **USD ${price(low.usd + high.usd)}**. Observed rate-limit or overload responses across all stages totaled ${capacity}.

## Case differences

${repeatedMisses ? repeatedMisses + '\n\n' : ''}${differences.length ? differences.join('\n') : 'All files matched every reference check, page group and transaction count in these four paired rounds.'}

## Reproduction and limits

- Run \`npm run benchmark:playground:live -- --gpt-concurrency-rounds > rounds.log\`, then \`node scripts/report-playground-concurrency.mjs rounds.log\`. The runner checks the original panel and uses an estimated USD ${budget.toFixed(2)} reservation limit across all eight stages. It returns a nonzero status when any reference checks fail, while retaining measured results for the report.
- Batch time includes worker dispatch through completion of the last file. File p95 uses nearest rank and excludes waiting in the queue. The pooled measure covers all 96 file attempts per setting. Stage p95 ranges help identify variation between batches.
- Estimates use the project's token rates. This run covers one provider, a fixed synthetic panel and four pairs under the observed conditions. Provider-wide capacity and the cause of earlier mismatches require separate evidence.

[Per-file measurements](measurements.json) · [Original study](../../2026-12-16/benchmark-concurrency/README.md) · [Single-pair retest](../benchmark-concurrency-retest/README.md)
`;
}
