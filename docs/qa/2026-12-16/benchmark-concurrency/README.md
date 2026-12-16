# Real-model concurrency study

**2026-12-16 · Engine source 56615d0**

Both models processed the same 24 synthetic files at 1, 6 and 12 workers per provider, for 144 file evaluations. The panel includes eight single-page PDFs, all twelve multipage stress PDFs, and four synthetic photos. All files were checked against the stress manifest before dispatch. Labels and answers were used locally for scoring.

## Follow-up · 2026-12-17

GPT-6 Luna matched 2,578/2,578 reference checks at both 6 and 12 workers on the same 24 files. All seven checks previously unmatched on po-70131 passed at both settings. The follow-up used GPT-6 Luna alone, and each setting ran once. See the [retest report](../../2026-12-17/benchmark-concurrency-retest/README.md).

## Speed and estimated cost

| Model | Workers | Peak in-flight calls | Batch seconds | Speedup vs. 1 | Successful files/min | File p50 (s) | File p95 (s) | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| gpt-6-luna | 1 | 1 | 278.00 | 1.00× | 5.2 | 8.99 | 18.91 | 0.047316 |
| gpt-6-luna | 6 | 6 | 68.68 | 4.05× | 21.0 | 13.86 | 32.78 | 0.046164 |
| gpt-6-luna | 12 | 12 | 46.14 | 6.02× | 31.2 | 14.23 | 21.12 | 0.039926 |
| claude-haiku-5-5 | 1 | 1 | 242.05 | 1.00× | 5.9 | 6.98 | 16.21 | 0.057817 |
| claude-haiku-5-5 | 6 | 6 | 55.95 | 4.33× | 25.7 | 10.56 | 24.23 | 0.058906 |
| claude-haiku-5-5 | 12 | 12 | 42.96 | 5.63× | 33.5 | 15.74 | 31.30 | 0.056954 |

- **gpt-6-luna** · Moving from 6 to 12 workers changed batch wall time by -32.8%, p95 by -35.6%, and estimated cost by -13.5%. Fastest with full checks and no observed capacity errors was 6 workers.
- **claude-haiku-5-5** · Moving from 6 to 12 workers changed batch wall time by -23.2%, p95 by +29.2%, and estimated cost by -3.3%. Fastest with full checks and no observed capacity errors was 12 workers.

**Total metered cost estimate** USD 0.307083.

## Result checks and provider capacity

| Model | Workers | Files completed | Reference checks | Exact page groups | Wrong transaction counts | Model calls | Rate-limit or overload errors | Unmetered calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| gpt-6-luna | 1 | 24/24 | 2578/2578 | 24/24 | 0 | 45 | 0 | 0 |
| gpt-6-luna | 6 | 24/24 | 2578/2578 | 24/24 | 0 | 45 | 0 | 0 |
| gpt-6-luna | 12 | 24/24 | 2571/2578 | 24/24 | 0 | 40 | 0 | 0 |
| claude-haiku-5-5 | 1 | 24/24 | 2578/2578 | 24/24 | 0 | 40 | 0 | 0 |
| claude-haiku-5-5 | 6 | 24/24 | 2578/2578 | 24/24 | 0 | 42 | 0 | 0 |
| claude-haiku-5-5 | 12 | 24/24 | 2578/2578 | 24/24 | 0 | 42 | 0 | 0 |

## Case differences

- **gpt-6-luna · 12 workers · po-70131** · 173/180 reference checks. Unmatched checks include `[1].line_items.length`, `[1].line_items[27].stock_code`, `[1].line_items[27].description`, `[1].line_items[27].quantity`, `[1].line_items[27].uom`, `[1].line_items[27].unit_price`, `[1].line_items[27].amount`.

Each case ran once per stage, so the differences describe this run.

## Method and scope

- Worker counts limit parallel document extraction within each provider. The two providers ran independently on the same workstation. Each provider ran the three stages in order, and a stage finished before the next stage started for that provider.
- Batch time runs from worker dispatch until the last document returns. File latency starts when a worker takes the file and includes rendering, provider calls and validation, with queue time excluded. Percentiles use nearest rank across all 24 file attempts. Throughput counts completed extractions. Peak in-flight calls counts active requests observed by the stream wrapper.
- SDK retries were disabled. The extraction workflow can still make several model calls for one file. Capacity errors count provider rate-limit or overload responses, including calls followed by a successful extraction.
- Each provider shared an estimated USD 0.50 reserve limit across all stages. Cost estimates use the project's recorded token prices and include observed tokens from metered calls. The tested credentials and this single run characterize the current workload and conditions. Provider limits and cache behavior can vary.
- Reproduce with `npm run benchmark:playground:live -- --concurrency-study > study.log`, then run `node scripts/report-playground-concurrency.mjs study.log` from the same engine checkout. The runner completes all stages and returns a nonzero status if a reference check fails. See [stage and per-file measurements](measurements.json).
