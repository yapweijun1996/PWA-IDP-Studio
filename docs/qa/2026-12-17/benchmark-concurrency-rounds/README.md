# GPT-6 Luna concurrency stability

**2026-12-17 · Engine source 9b93b47**

GPT-6 Luna ran the same 24 synthetic files at 6 and 12 workers in each of four paired rounds. The original ordered file list, stress manifest digest, fixture checksums and reference counts were verified. The two settings ran sequentially within each pair. Their order alternated so each setting went first twice.

## Accuracy and latency across rounds

| Workers | Reference checks | Perfect stages | Files with all checks | Exact page groups | Median batch (s) | Batch range (s) | Pooled file p95 (s) | Stage p95 range (s) | Est. USD for four stages |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 10312/10312 | 4/4 | 96/96 | 96/96 | 45.87 | 44.31–48.80 | 17.04 | 16.19–18.36 | 0.185562 |
| 12 | 10297/10312 | 1/4 | 93/96 | 96/96 | 28.47 | 27.18–33.22 | 18.81 | 16.47–19.54 | 0.181466 |

The 12-worker stage finished faster in 4/4 paired rounds. Its per-stage file p95 was at or below 6 workers in 2/4 rounds. The pooled p95 and per-stage range describe the observed tail behavior separately from batch speed.

Across the 4 paired rounds, 12 workers scored lower in 3, equally in 1, and higher in 0. On po-70131, the seven originally unmatched checks were unmatched 0/28 times at 6 workers and 0/28 times at 12 workers. The original run recorded all seven misses in a single 12-worker pass.

## Round results in execution order

| Round | Workers | Peak calls | Batch (s) | File p95 (s) | Reference checks | Files completed | Rate-limit or overload errors | Unmetered calls | Est. USD |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 6 | 46.91 | 16.94 | 2578/2578 | 24/24 | 0 | 0 | 0.048526 |
| 1 | 12 | 12 | 29.42 | 19.54 | 2571/2578 | 24/24 | 0 | 0 | 0.042295 |
| 2 | 12 | 12 | 27.18 | 18.09 | 2578/2578 | 24/24 | 0 | 0 | 0.051488 |
| 2 | 6 | 6 | 44.83 | 18.36 | 2578/2578 | 24/24 | 0 | 0 | 0.045712 |
| 3 | 6 | 6 | 44.31 | 16.19 | 2578/2578 | 24/24 | 0 | 0 | 0.043570 |
| 3 | 12 | 12 | 33.22 | 18.38 | 2577/2578 | 24/24 | 0 | 0 | 0.045485 |
| 4 | 12 | 12 | 27.52 | 16.47 | 2571/2578 | 24/24 | 0 | 0 | 0.042198 |
| 4 | 6 | 6 | 48.80 | 16.71 | 2578/2578 | 24/24 | 0 | 0 | 0.047754 |

Total estimated token cost was **USD 0.367028**. Observed rate-limit or overload responses across all stages totaled 0.

## Case differences

- po-70139 had unmatched checks in 2/4 passes at 12 workers and 0/4 at 6 workers.

- Round 1 · 12 workers · po-70139 · 173/180 checks. Unmatched references include `[1].line_items.length`, `[1].line_items[27].stock_code`, `[1].line_items[27].description`, `[1].line_items[27].quantity`, `[1].line_items[27].uom`, `[1].line_items[27].unit_price`, `[1].line_items[27].amount`.
- Round 3 · 12 workers · do-70163 · 174/175 checks. Unmatched references include `[1].supplier_name`.
- Round 4 · 12 workers · po-70139 · 173/180 checks. Unmatched references include `[1].line_items.length`, `[1].line_items[27].stock_code`, `[1].line_items[27].description`, `[1].line_items[27].quantity`, `[1].line_items[27].uom`, `[1].line_items[27].unit_price`, `[1].line_items[27].amount`.

## Reproduction and limits

- Run `npm run benchmark:playground:live -- --gpt-concurrency-rounds > rounds.log`, then `node scripts/report-playground-concurrency.mjs rounds.log`. The runner checks the original panel and uses an estimated USD 0.65 reservation limit across all eight stages. It returns a nonzero status when any reference checks fail, while retaining measured results for the report.
- Batch time includes worker dispatch through completion of the last file. File p95 uses nearest rank and excludes waiting in the queue. The pooled measure covers all 96 file attempts per setting. Stage p95 ranges help identify variation between batches.
- Estimates use the project's token rates. This run covers one provider, a fixed synthetic panel and four pairs under the observed conditions. Provider-wide capacity and the cause of earlier mismatches require separate evidence.

## Six-worker default

Playground runs up to six files at a time by default. Filling in the optional batch USD budget makes the batch sequential so each file can reserve against the previous file's settled balance. The local job API defaults to six running jobs, with `IDP_CONCURRENCY` available for local configuration. The two limits apply per browser batch and per API process, respectively.

The Chrome rollout scenario passed with eight synthetic documents and simulated model responses. Six requests ran simultaneously, and a queued file started when a slot opened. The downloaded JSON preserved selection order and matched 8/8 reference checks. Cancelling the parallel run retained the completed file and left the last pending file unsent. A shared-budget run processed the eight files sequentially. The HTTP API check also passed with six active jobs and a seventh starting when a slot opened.

Reproduce with `npm run e2e -- --only=batch-concurrency-default` and `npm run server:test`.

The full Chrome regression passed all 59 scenarios. `npm run check` passed 1,291 application tests and 17 backend, SDK and API contract tests.

## Live PWA run at six workers

On 2026-12-17 Singapore time, desktop Chrome opened **Benchmarks → Load the 24-document benchmark** and ran GPT-6 Luna and Claude Haiku 5.5 separately with the optional batch budget blank. Both runs used the original ordered file list, fixture checksums and stress manifest. Chrome observed six simultaneous provider requests at peak in each run. All 41 OpenAI and 38 Anthropic requests returned HTTP 200. Chrome recorded zero transport or browser errors across the two runs.

| Measurement | GPT-6 Luna | Claude Haiku 5.5 |
| --- | ---: | ---: |
| Reference checks matched | 2,578 / 2,578 | 2,578 / 2,578 |
| Exact page groups | 24 / 24 | 24 / 24 |
| Transactions | 24 | 24 |
| Failed files or transaction count mismatches | 0 | 0 |
| Batch time from Run to results | 47.86 s | 46.79 s |
| File p95 | 17.58 s | 15.86 s |
| Estimated token cost | USD 0.043151 | USD 0.056647 |

The models matched every reference check, including the earlier exceptions `po-70131`, `po-70139` and `do-70163`. In this comparison, Haiku finished the batch 1.07 s sooner and had a 1.72 s lower file p95. Its estimated total was USD 0.013496 higher (31.3%). The runs took place at different times in separate Chrome sessions, with one observation per model on this synthetic panel. Browser batch time includes UI dispatch and rendering.

Both downloaded JSON reports matched the page totals and preserved selection order. The downloads contained no configured API keys, and the runs added no records to My files. The Benchmark page shows both recorded runs alongside the test library and historical benchmark results.

All 59 Chrome regression scenarios passed, including the comparison on desktop and a 390 px phone viewport in Chinese. The Benchmark scenario passed again against the final production build, verifying both cards against the recorded measurements. `npm run check` passed.

Reproduce with `node scripts/e2e/benchmark-panel-live.mjs --provider=openai` or `node scripts/e2e/benchmark-panel-live.mjs --provider=anthropic` using the respective local credential. [GPT-6 Luna per-file measurements](pwa-live-measurements.json) · [Claude Haiku 5.5 per-file measurements](pwa-haiku-live-measurements.json)

[Per-file measurements](measurements.json) · [Original study](../../2026-12-16/benchmark-concurrency/README.md) · [Single-pair retest](../benchmark-concurrency-retest/README.md)
