# GPT-6 Luna concurrency retest

**2026-12-17 · Engine source 96db2dc**

GPT-6 Luna processed the exact same 24 synthetic files and references from the original study at 6 and 12 workers, for 48 file evaluations. The ordered file list, stress manifest digest and fixture checksums were checked before dispatch.

## Comparison with the original run

| Run | 6 workers | 12 workers | Original seven checks missed on po-70131 at 12 workers |
| --- | ---: | ---: | ---: |
| Original | 2578/2578 | 2571/2578 | 7/7 |
| Retest | 2578/2578 | 2578/2578 | 0/7 |

The two worker settings earned the same total reference score in the retest. On po-70131, 0 of the original seven checks were unmatched at 6 workers and 0 at 12 workers. Each file ran once per setting per run. The original workstation run also had an independent Anthropic workload.

[Original study](../../2026-12-16/benchmark-concurrency/README.md)

A [four-round follow-up](../benchmark-concurrency-rounds/README.md) repeats both settings in alternating order and tracks accuracy and tail latency across batches.

## Speed and estimated cost

| Model | Workers | Peak in-flight calls | Batch seconds | Speedup vs. 6 | Successful files/min | File p50 (s) | File p95 (s) | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| gpt-6-luna | 6 | 6 | 48.27 | 1.00× | 29.8 | 10.53 | 17.61 | 0.046264 |
| gpt-6-luna | 12 | 12 | 27.16 | 1.78× | 53.0 | 10.45 | 15.96 | 0.046043 |

- **gpt-6-luna** · Moving from 6 to 12 workers changed batch wall time by -43.7%, p95 by -9.4%, and estimated cost by -0.5%. Fastest with full checks and no observed capacity errors was 12 workers.

**Total metered cost estimate** USD 0.092307.

## Result checks and provider capacity

| Model | Workers | Files completed | Reference checks | Exact page groups | Wrong transaction counts | Model calls | Rate-limit or overload errors | Unmetered calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| gpt-6-luna | 6 | 24/24 | 2578/2578 | 24/24 | 0 | 48 | 0 | 0 |
| gpt-6-luna | 12 | 24/24 | 2578/2578 | 24/24 | 0 | 46 | 0 | 0 |

## Case differences

Every stage matched all supplied reference checks and page groups.

Each case ran once per stage, so the differences describe this run.

## Method and scope

- Worker counts limit parallel document extraction within each provider. Only GPT-6 Luna ran. The 6-worker stage finished before the 12-worker stage began.
- Batch time runs from worker dispatch until the last document returns. File latency starts when a worker takes the file and includes rendering, provider calls and validation, with queue time excluded. Percentiles use nearest rank across all 24 file attempts. Throughput counts completed extractions. Peak in-flight calls counts active requests observed by the stream wrapper.
- SDK retries were disabled. The extraction workflow can still make several model calls for one file. Capacity errors count provider rate-limit or overload responses, including calls followed by a successful extraction.
- Each provider shared an estimated USD 0.50 reserve limit across all stages. Cost estimates use the project's recorded token prices and include observed tokens from metered calls. The tested credentials and this single run characterize the current workload and conditions. Provider limits and cache behavior can vary.
- Reproduce with `npm run benchmark:playground:live -- --gpt-concurrency-retest > study.log`, then run `node scripts/report-playground-concurrency.mjs study.log` from the same engine checkout. The runner completes all stages and returns a nonzero status if a reference check fails. See [stage and per-file measurements](measurements.json).
