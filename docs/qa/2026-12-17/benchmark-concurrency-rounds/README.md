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

## Alternating PWA models at six workers

Four paired rounds ran on one PWA build, with a fresh desktop Chrome profile for each model run. GPT-6 Luna went first in rounds 1 and 3. Claude Haiku 5.5 went first in rounds 2 and 4. Each run used the same ordered panel of 24 hashed synthetic files and the default six workers. The optional batch budget stayed blank. The runner opened the panel from Benchmarks, then checked the displayed score against the downloaded JSON and verified the file order, reference counts and model for each result.

| Measurement | GPT-6 Luna | Claude Haiku 5.5 |
| --- | ---: | ---: |
| Reference checks matched | 10,251 / 10,312 | 10,312 / 10,312 |
| Exact page groups | 96 / 96 | 96 / 96 |
| Rounds with every check matched | 3 / 4 | 4 / 4 |
| Median batch time (range) | 50.14 s (45.20–64.19 s) | 44.65 s (43.69–45.43 s) |
| Median per-run file p95 (range) | 18.69 s (16.78–19.50 s) | 15.94 s (15.29–16.74 s) |
| Median estimated batch cost | USD 0.041734 | USD 0.057072 |
| Estimated cost across four runs | USD 0.165884 | USD 0.228230 |

Haiku had lower batch time and file p95 in all four pairs. Its batch advantage ranged from 0.51 to 18.77 s, with a median paired advantage of 5.98 s. It had lower median file time on 20 of the 24 documents. A local preview E2E run overlapped part of Luna's second batch. Haiku also finished sooner in each of the other three pairs. Latency measures browser processing and provider response time together under the conditions of this four-round synthetic study.

Luna's only reference differences came from `pi-70107.pdf` in round 4. It matched 121 of 182 checks, with differences on the row count and all six fields of rows 19–28. The other three Luna attempts and all four Haiku attempts on that invoice matched 182/182. Across both models, there were zero failed files and transaction-count mismatches. All 313 provider requests returned HTTP 200, all calls were metered, and the combined estimated cost was USD 0.394114.

| Round | Model in execution order | Batch time | File p95 | Reference checks | Est. USD |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | GPT-6 Luna | 64.19 s | 19.50 s | 2,578 / 2,578 | 0.040586 |
| 1 | Claude Haiku 5.5 | 45.43 s | 15.44 s | 2,578 / 2,578 | 0.057813 |
| 2 | Claude Haiku 5.5 | 44.68 s | 15.29 s | 2,578 / 2,578 | 0.056272 |
| 2 | GPT-6 Luna | 45.20 s | 16.78 s | 2,578 / 2,578 | 0.043362 |
| 3 | GPT-6 Luna | 50.37 s | 18.85 s | 2,578 / 2,578 | 0.042883 |
| 3 | Claude Haiku 5.5 | 44.62 s | 16.45 s | 2,578 / 2,578 | 0.057301 |
| 4 | Claude Haiku 5.5 | 43.69 s | 16.74 s | 2,578 / 2,578 | 0.056844 |
| 4 | GPT-6 Luna | 49.91 s | 18.53 s | 2,517 / 2,578 | 0.039053 |

On Benchmarks, select a document under **Per-file comparison** to see both models' matched checks, exact page groups, median file time and median estimated cost. Files with differences are marked in the selector. **Results by round** shows each attempt's timing and score. Expand the unmatched-check count to inspect the specific fields. The view reads the recorded measurements.

All 59 Chrome regression scenarios passed. A focused Benchmarks retest on the final production build verified the 24-file selector, the two models' metrics, the invoice's fourth-round differences, and desktop and Chinese phone layouts. `npm run check` and the final typecheck passed.

Reproduce with `node scripts/e2e/benchmark-panel-live.mjs --alternating` and both local credentials. [Alternating runs and all 192 per-file measurements](pwa-alternating-measurements.json)

## Missing-line retry and benchmark controls

Auto extraction counts clearly aligned invoice rows in the source PDF text layer using quantity, item, unit-price and amount columns. When at least 12 rows are visible, the extraction submission must cover that lower bound. For invoices processed in multiple windows, the check uses the rows visible in each window, including shorter continuation pages. An incomplete reply receives one corrective submission opportunity within the same model-turn, timeout and spending limits. A persistent shortfall blocks export and leaves the original available for retry. PDF scans and layouts without recognizable columns have no source row count from this check. Targeted templates keep their selected extraction scope.

The count agreed with the reference on all 24 purchase-invoice PDFs in the synthetic stress suite. Three reached the long-invoice threshold. This checks the bundled layouts and provides a regression reference for the count itself.

The `pi-70107.pdf` fixture has 19 rows on page 1 and 9 on page 2. The Chrome regression injected the historical 18-row reply, verified that the correction included the source count for both pages, and checked that the final 28 rows kept their order and repeated item codes. It also exercised a complete first reply and a repeated 18-row reply. The complete reply used no repair. The repeated shortfall left zero export-eligible transactions and displayed the reason and the retry action.

A live GPT-6 Luna PWA run on the same PDF matched 182/182 reference checks with one transaction and no browser errors. The exported report recorded three model requests, 20.49 s elapsed, and USD 0.003540 estimated cost. The deterministic Chrome regression separately verified which request was the missing-line repair.

On Benchmarks, **Differences only** filters the file selector by reference misses, page-group differences, failed attempts or transaction-count differences. **Sort files** orders the same choices by the selected model's median file latency, slowest first, or restores the panel order. The historical measurements are retained so the original `pi-70107.pdf` discrepancy remains available for inspection.

All 60 Chrome E2E scenarios passed, including both model-specific sort orders, the differences filter, and all three invoice paths. `npm run check` passed 1,293 application tests and 17 backend and contract tests.

[Per-file measurements](measurements.json) · [Original study](../../2026-12-16/benchmark-concurrency/README.md) · [Single-pair retest](../benchmark-concurrency-retest/README.md)
