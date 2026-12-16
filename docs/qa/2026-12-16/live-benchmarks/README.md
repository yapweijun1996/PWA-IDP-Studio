# Live benchmark · All seven suites

**16 December 2026 · Extraction engine 7cef266 · Auto mode**

Ran all 119 synthetic files once per provider, for 238 file-model evaluations. Each fixture was verified against its manifest checksum before submission. The scorer used the bundled answers locally, including line counts. The harness ran up to six file jobs concurrently against the providers' direct APIs, with a shared estimated USD 0.50 reserve limit for each provider.

## Overall

| Model or suite | Files | Reference checks | Exact page groups | Count mismatches | Failed files | Calls | Mean seconds per file | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| openai · gpt-6-luna | 119 | 7,324/7,324 | 105/105 | 0 | 0 | 190 | 9.20 | 0.167115 |
| anthropic · claude-haiku-5-5 | 119 | 7,324/7,324 | 105/105 | 0 | 0 | 162 | 7.77 | 0.209365 |

- gpt-6-luna · 1,085,345 input tokens including cache reads and writes, 117,160 output tokens, 0 calls with missing metering.
- claude-haiku-5-5 · 1,084,310 input tokens including cache reads and writes, 201,868 output tokens, 0 calls with missing metering.

## By suite

### gpt-6-luna

| Model or suite | Files | Reference checks | Exact page groups | Count mismatches | Failed files | Calls | Mean seconds per file | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Invoice essentials | 3 | 68/68 | — | 0 | 0 | 6 | 8.78 | 0.003484 |
| Multiple transactions | 3 | 122/122 | 3/3 | 0 | 0 | 12 | 10.93 | 0.010292 |
| Scans and phone photos | 3 | 42/42 | — | 0 | 0 | 4 | 3.94 | 0.002764 |
| Supplier layouts | 3 | 46/46 | — | 0 | 0 | 4 | 5.59 | 0.002842 |
| Mixed document types | 4 | 84/84 | 1/1 | 0 | 0 | 7 | 7.69 | 0.004658 |
| Complex forms | 3 | 241/241 | 1/1 | 0 | 0 | 5 | 11.87 | 0.004515 |
| Volume and layout variations | 100 | 6,721/6,721 | 100/100 | 0 | 0 | 152 | 9.41 | 0.138560 |

### claude-haiku-5-5

| Model or suite | Files | Reference checks | Exact page groups | Count mismatches | Failed files | Calls | Mean seconds per file | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Invoice essentials | 3 | 68/68 | — | 0 | 0 | 6 | 6.52 | 0.005039 |
| Multiple transactions | 3 | 122/122 | 3/3 | 0 | 0 | 10 | 12.45 | 0.010764 |
| Scans and phone photos | 3 | 42/42 | — | 0 | 0 | 3 | 3.40 | 0.003105 |
| Supplier layouts | 3 | 46/46 | — | 0 | 0 | 3 | 3.06 | 0.002876 |
| Mixed document types | 4 | 84/84 | 1/1 | 0 | 0 | 7 | 6.04 | 0.006424 |
| Complex forms | 3 | 241/241 | 1/1 | 0 | 0 | 4 | 9.91 | 0.006208 |
| Volume and layout variations | 100 | 6,721/6,721 | 100/100 | 0 | 0 | 129 | 7.95 | 0.174950 |

## Differences

Both models matched every supplied check, transaction count and annotated page group in this run.

## Browser end-to-end verification

Chrome opened the Benchmark library, loaded the starter suite, set a USD 0.05 estimated batch limit, ran it and downloaded the JSON report. A fresh browser profile was used for each provider.

| Model | Viewport | Files | Transactions | Reference checks | Est. USD |
| --- | --- | ---: | ---: | ---: | ---: |
| gpt-6-luna | 1440 × 900 | 3 | 4 | 68/68 | 0.003537 |
| claude-haiku-5-5 | 390 × 844 | 3 | 4 | 68/68 | 0.005035 |

The downloaded reports contained no credentials. The test profiles created no uploads in the Files library. These browser calls were separate from the 238 scored CLI evaluations.

## Reproduce and interpret

- Run `npm run benchmark:playground:live -- --all` with the two provider keys configured locally. To reproduce this snapshot, save stdout and run `node scripts/report-playground-benchmark.mjs PATH_TO_LOG YYYY-MM-DD [BROWSER_LOG]` from the same engine checkout.
- The [case results](../../../../src/lib/liveBenchmark.json) contain per-file scores, reference keys for differences, timing, metering and manifest hashes. Blank page group cells mean that the fixture suite has no annotated page groups.
- Fees are token estimates using the prices configured in the project, with cache tokens counted at the ordinary input rate. Mean time includes parsing, model calls and validation for each file. Results vary with service behavior and workload. Reference checks cover supplied values. Extra fields, evidence boxes and quality on unfamiliar documents are outside the score.
