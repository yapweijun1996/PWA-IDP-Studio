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

On 2026-12-17 Singapore time, desktop Chrome opened **Benchmarks → Load the 24-document benchmark**, verified the original ordered file list and ran GPT-6 Luna with the optional batch budget blank. All 24 fixture hashes and the stress manifest matched the study inputs. Chrome observed exactly six simultaneous OpenAI requests at peak. All 41 model requests returned HTTP 200, with no transport or browser errors.

| Measurement | Result |
| --- | ---: |
| Reference checks matched | 2,578 / 2,578 |
| Exact page groups | 24 / 24 |
| Transactions | 24 |
| Failed files or transaction count mismatches | 0 |
| Batch time from Run to results | 47.86 s |
| File p95 | 17.58 s |
| Estimated token cost | USD 0.043151 |

The downloaded batch JSON matched the page totals and preserved the selection order. It contained no configured API key, and the live run created no records in My files. The previous exceptions `po-70131`, `po-70139` and `do-70163` passed every check in this run. These are results from one run on the fixed synthetic panel. Browser batch time includes UI dispatch and rendering for this PWA workflow.

All 59 Chrome regression scenarios passed on the rerun, including mobile navigation into the 24-file panel. The multi-document export scenario now waits for approval to finish saving before asserting that download is enabled. `npm run check` also passed.

Reproduce with `node scripts/e2e/benchmark-panel-live.mjs` using the local OpenAI credential. [PWA per-file measurements](pwa-live-measurements.json)

[Per-file measurements](measurements.json) · [Original study](../../2026-12-16/benchmark-concurrency/README.md) · [Single-pair retest](../benchmark-concurrency-retest/README.md)
