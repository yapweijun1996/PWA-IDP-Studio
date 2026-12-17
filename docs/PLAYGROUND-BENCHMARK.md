# Playground benchmarks

Open [Benchmarks](https://yapweijun1996.github.io/PWA-IDP-Studio/#/benchmarks) to choose from eight bundled test suites. Each suite provides synthetic files and reference answers. A suite link preloads the files and opens the batch setup. Connect a model and select Run batch to generate your own results. Recorded results appear below the test library.

## Latest real-model run

The [all-suite report](qa/2026-12-16/live-benchmarks/README.md) compares GPT-6 Luna and Claude Haiku 5.5 across the 119 synthetic files. Select **Latest live run** in the benchmark dashboard to filter by suite or file. The previous 100-file comparison remains available separately.

The opt-in `npm run e2e:benchmarks:live` check ran the starter suite through the production browser workflow on both providers. It used desktop Chrome for OpenAI and a 390 × 844 phone viewport for Anthropic. Each browser extracted four transactions from three PDFs, matched **68/68** reference checks and downloaded its JSON report. The tests verified that the report contained no API key and that the sample run created no records in My files. Each browser used a USD 0.05 estimated batch limit.


## Concurrency study

The [live concurrency comparison](qa/2026-12-16/benchmark-concurrency/README.md) measures throughput, file latency, estimated cost and output quality at 1, 6 and 12 workers per provider. All stages use the same 24-file panel. To reproduce it, run `npm run benchmark:playground:live -- --concurrency-study > study.log` with both provider keys configured locally, then run `node scripts/report-playground-concurrency.mjs study.log`. The live command uses the same estimated USD 0.50 reserve limit per provider across all three stages.

The [GPT-6 Luna retest](qa/2026-12-17/benchmark-concurrency-retest/README.md) repeated 6 and 12 workers on the identical ordered file panel. Both stages matched every reference check, including all seven checks previously unmatched on po-70131. Use `--gpt-concurrency-retest` to repeat the GPT-only run.

The [four-round GPT-6 Luna comparison](qa/2026-12-17/benchmark-concurrency-rounds/README.md) alternates which setting runs first within each pair. It reports per-round scores, batch time, file p95 ranges and recurrence of the original seven reference misses. Use `--gpt-concurrency-rounds` for the four paired rounds.

Playground batch tests run up to six files at a time by default. A batch with a shared USD budget runs one file at a time so each file can reserve against the settled balance. The local API also runs up to six jobs by default and accepts an `IDP_CONCURRENCY` override. See the [rollout verification](qa/2026-12-17/benchmark-concurrency-rounds/README.md#six-worker-default).

Select **Load the 24-document benchmark** to rerun the study's 20 PDFs and four synthetic photos. The panel reuses the original files and reference answers from the 100-document suite. Select GPT-6 Luna or Claude Haiku 5.5 and leave the optional batch budget blank to exercise the six-worker default. Reproduce a single paid run with `node scripts/e2e/benchmark-panel-live.mjs --provider=openai` or `node scripts/e2e/benchmark-panel-live.mjs --provider=anthropic` using the corresponding local credential. See the [single-pair PWA comparison](qa/2026-12-17/benchmark-concurrency-rounds/README.md#live-pwa-run-at-six-workers).

Run `node scripts/e2e/benchmark-panel-live.mjs --alternating` with both local credentials to repeat the four paired rounds. On Benchmarks, **Per-file comparison** shows each document's results across the four attempts per model, with timing, cost, page grouping and reference differences. See the [alternating PWA study](qa/2026-12-17/benchmark-concurrency-rounds/README.md#alternating-pwa-models-at-six-workers).

Use **Differences only** to find files with mismatches and **Sort files** to order them by the selected model's median latency, slowest first. `npm run e2e -- --only=invoice-missing-lines` exercises the long-invoice completeness check and repair on the original `pi-70107.pdf` fixture. [Missing-line verification](qa/2026-12-17/benchmark-concurrency-rounds/README.md#missing-line-retry-and-benchmark-controls)

## Stress suite

On 16 December 2026 each model processed the same 100 fictional documents once in Auto mode. The [manifest](../public/playground/stress/suite.json) contains the expected page groups, fields, row values and SHA-256 checksums. The [per-file snapshot](../src/lib/stressBenchmark.json) records 200 results. Open **Playground → Dashboard → Earlier 100-file run** to compare them without submitting a file.

| Model | Expected checks matched | Exact page groups | Failed files | Calls | Mean seconds per file | Estimated USD |
| --- | --- | --- | --- | --- | --- | --- |
| OpenAI gpt-6-luna | 6,721 / 6,721 | 100 / 100 | 0 | 133 | 8.77 | 0.127334 |
| Anthropic claude-haiku-5-5 | 6,721 / 6,721 | 100 / 100 | 0 | 128 | 6.66 | 0.171538 |

Each file contains one transaction. Row counts are included in reference checks. Extra fields outside the references, visual bounding boxes and real customer scan quality are unscored. The examples share product data and template structures. Results on this set cannot predict accuracy on unfamiliar suppliers. Use the separate multi-transaction suite for split decisions. Estimates use the project's token prices and exclude image generation. The recorded usage totals are 734,190 input and 107,829 output tokens for OpenAI and 865,512 input and 169,974 output tokens for Anthropic.

### Documents and layout coverage

The [generator](../scripts/stress-printforms.mjs) covers purchase invoices, purchase orders, delivery orders and quotations. Each type has 24 combinations of three metadata arrangements, four column orders and two header and summary positions. Twelve PDFs span multiple pages. Four [ImageGen photos](IMAGEGEN-PROMPTS.md#stress-suite-photographs) add shadows, folds, Chinese text, a clipboard, repeated SKUs, partial deliveries, GST and adjustments. Their answers were transcribed from the generated images. There are 115 pages and 936 rows in total.

Run `npm run test:stress` locally with Poppler's pdfinfo and pdftotext. It checks the manifest against the generator, validates all hashes, reads rows from each PDF and recalculates amounts. To export self-contained HTML without changing the published PDFs, point `PRINTFORM_SKILL` at the installed create-printform skill directory and run `node scripts/stress-printforms.mjs --export-html`. Output goes to `artifacts/printform-html`. To regenerate the published PDFs and refresh hashes use `--generate` instead. Both commands require Chromium, Python 3 and the pinned offline runtime. PDF hashes can vary with the browser, fonts and timestamps. Recheck the benchmark after replacing fixtures.

For a paid rerun use `npm run benchmark:playground:live -- --stress` with both server credentials configured locally. Six workers share one estimated USD 0.50 cap per provider. Missing usage retains the full call reserve and unknown prices block execution. Narrow the run with `--case=copper-invoice`. The browser's **Batch tests** runs a separate user-selected configuration with its own budget.

| PrintForm verification | Result |
| --- | --- |
| OUTPUT_KIND | Self-contained HTML and A4 PDF |
| RUNTIME_SOURCE | VENDORED_PLUGIN_ASSET |
| RUNTIME_SHA256 | `8a2e51ada1a644d3c427a1eb5754fd0a76bf66383d2eed22f58f97e638083f74` |
| GENERATION_NETWORK | ZERO for PrintForm |
| STATIC_STRUCTURE | PASS · 96 bundled forms |
| BROWSER_PAGINATION | PASS · repeated headers, page numbers and final signature |
| PDF_PAGE_COUNT | PASS · 111 A4 pages across 96 PDFs |
| ROW_INTEGRITY | PASS · 924 PDF rows with ordered cell comparisons |
| OFFLINE_OPEN | PASS · zero external resources |
| STUDIO_V2_ATTESTATION | NOT_APPLICABLE |

## Complex forms · 2026-12-16

Both providers processed the same three synthetic inputs in Auto mode, once each. The [manifest](../public/playground/complex/suite.json) records SHA-256 hashes and reference values. The [dashboard snapshot](../src/lib/complexBenchmark.json) stores measured durations and estimates based on the project's token prices. The sample has no customer data.

| Form | What was checked | OpenAI gpt-6-luna | Anthropic claude-haiku-5-5 |
| --- | --- | ---: | ---: |
| [Warehouse photo](../public/playground/complex/warehouse.jpg) | Five lines, row taxes, shipping and a parenthesized discount | 48/48 · 10.81 s | 48/48 · 6.72 s |
| [Delivery photocopy](../public/playground/complex/dispatch.jpg) | Repeated SKU, lot, ordered and delivered quantities across two languages | 37/37 · 7.78 s | 37/37 · 3.76 s |
| [PrintForm PDF](../public/playground/complex/printform.pdf) | 24 lines, adjustments and one transaction across two pages | 156/156 · 13.89 s | 156/156 · 13.28 s |
| **Combined** | **Three files, four model calls per provider** | **241/241 · 32.48 s** | **241/241 · 23.76 s** |

Both providers grouped pages 1 and 2 together correctly. Checks include row counts and normalized values at named keys. Additional keys, bounding boxes and unreferenced fields are unscored. These timings include model requests. Costs in the UI are estimates from repository rates and can differ from invoices. This single run cannot establish production accuracy or a reliable speed ranking.

The two images were generated with [built-in ImageGen](IMAGEGEN-PROMPTS.md#complex-forms) and transcribed from the images. The [offline template](../examples/printform/purchase-invoice.html) includes a verified vendored runtime and its MIT notice. The 24-row source and printed amounts were checked against the rendered output. Chrome was offline with zero external resource loads. Browser and PDF page counts matched for 0, 1, 20, 24 and 200 rows (1, 1, 2, 2 and 12 pages respectively). The one-row check included long bilingual text. Bundling rejected an inline event handler.

| PrintForm verification | Result |
| --- | --- |
| OUTPUT_KIND | Self-contained HTML and A4 PDF |
| RUNTIME_SOURCE | VENDORED_PLUGIN_ASSET |
| RUNTIME_SHA256 | `8a2e51ada1a644d3c427a1eb5754fd0a76bf66383d2eed22f58f97e638083f74` |
| GENERATION_NETWORK | ZERO for PrintForm bundling |
| STATIC_STRUCTURE | PASS |
| BROWSER_PAGINATION | PASS · headers and page numbers repeat, signatures on last page |
| PDF_PAGE_COUNT | PASS · 2 A4 pages |
| ROW_INTEGRITY | PASS · 18 + 6 rows in order |
| OFFLINE_OPEN | PASS |
| STUDIO_V2_ATTESTATION | NOT_APPLICABLE |

Run `npm run benchmark:playground:live -- --complex` for a paid repeat. Add `--case=dispatch`, `--case=warehouse` or `--case=printform` to limit it to one file. Rerunning leaves the published dashboard snapshot unchanged.

## ImageGen documents · 2026-12-16

Three fictional pages were generated with [these prompts](IMAGEGEN-PROMPTS.md), visually checked and encoded as JPEG. The [mixed packet](../public/playground/imagegen/packet.pdf) embeds the same three images in order without a text layer. The [manifest](../public/playground/imagegen/suite.json) includes SHA-256 digests, transcribed answers and expected groups. The server engine used Auto mode without a profile or manual layout. The scorer compares normalized reference values, including document type and row count. Additional unreferenced fields are unscored.

| Input | OpenAI gpt-6-luna first run | OpenAI retest | Anthropic claude-haiku-5-5 first run | Anthropic retest |
| --- | ---: | ---: | ---: | ---: |
| [Photocopy-style invoice](../public/playground/imagegen/copier.jpg) | 15/15 | 15/15 | 15/15 | 15/15 |
| [Soft-focus delivery order](../public/playground/imagegen/soft.jpg) | 12/12 | 12/12 | 12/12 | 12/12 |
| [Chinese purchase order](../public/playground/imagegen/chinese.jpg) | 14/15 | 15/15 | 15/15 | 15/15 |
| Mixed PDF | 40/42 | 42/42 | 42/42 | 42/42 |
| **Reference checks** | **81/84** | **84/84** | **84/84** | **84/84** |

OpenAI initially missed `po_date` on the standalone order and both `po_no` and `po_date` in the packet. The Auto prompt now distinguishes purchase and sales order keys for generic order labels. The retest used the same files and references. Both models returned one transaction per image and three in the PDF with exact page groups on both runs. Each run evaluates just three distinct, large-print synthetic pages twice. A single retest cannot isolate model variability or measure real-world accuracy.

Run `npm run benchmark:playground:live -- --imagegen` with both provider keys for a paid check. Append `--case=packet` for the PDF alone. The command returns nonzero for mismatches and failed calls.

## Automatic page grouping · 2026-12-16

Both providers processed each of three generated PDFs once through the server extraction engine, using Auto grouping without a template or layout. Each file repeats one fictional supplier and date. A vertical bar separates invoices. The [reference manifest](../public/playground/splits/suite.json) stays local.

| PDF | Expected page groups | Transactions | OpenAI gpt-6-luna transitions | Anthropic claude-haiku-5-5 transitions | Field checks per model |
| --- | --- | ---: | ---: | ---: | ---: |
| [Continuation first](../public/playground/splits/continued-first.pdf) | 1, 2 ∣ 3 | 2 | 2/2 | 2/2 | 32/32 |
| [Continuation last](../public/playground/splits/continued-last.pdf) | 1 ∣ 2, 3 | 2 | 2/2 | 2/2 | 36/36 |
| [Two continuations](../public/playground/splits/sandwich.pdf) | 1, 2 ∣ 3 ∣ 4, 5 | 3 | 4/4 | 4/4 | 54/54 |
| **Total** | **3/3 exact files per model** | **7** | **8/8** | **8/8** | **122/122** |

The [scorer](../src/lib/splitScore.ts) compares ordered page references. A missing, repeated or out-of-order page invalidates all transitions in that file. An extra split or merge loses the corresponding transition. Counts alone can conceal shifted boundaries. These 11 clean English pages reuse rows and layouts. They do not establish performance on scans, photographs, same-page splits or unseen layouts.

Regenerate with `npm run fixtures:playground -- --splits`. Run `npm run benchmark:playground:live -- --splits` with both provider keys for paid testing. Any grouping, transaction count or reference mismatch returns a nonzero exit status.

## Mixed document types · 2026-12-16

The local server ran Auto extraction against six [fictional, single-page English PDFs](../scripts/playground-mixed.mjs). Both providers returned eight transactions. The table counts matching reference checks.

| Case | Transactions | OpenAI gpt-6-luna | Anthropic claude-haiku-5-5 |
| --- | ---: | ---: | ---: |
| Purchase order | 1 | 17/17 | 17/17 |
| Delivery order | 1 | 14/14 | 14/14 |
| Quotation | 1 | 11/11 | 11/11 |
| Statement of account | 3 | 13/13 | 13/13 |
| Credit note | 1 | 11/11 | 11/11 |
| Site inspection with two tables | 1 | 17/17 | 16/17 |
| **Total** | **8** | **83/83** | **82/83** |

The only unmatched reference was Anthropic's `[1].site` on the inspection. The report records the path and cannot distinguish a missing value from a differently named or different value.

Each cell reports one scored run. The initial statement reference assumed a single transaction with nested rows. After checking the [batch builder](../src/contract/build.ts), we corrected the reference to a statement plus two entries and reran just that case on both providers. No extraction changes were made for that correction.

The answers stay local. The [scorer](../src/lib/eval/score.ts) compares reference scalars and array sizes, normalizes text, accepts substring matches for descriptions and uses a tolerance below 0.005 for amount fields. Additional unscored fields do not lower the score. Transaction counts are checked separately. This small set of clean documents cannot establish production accuracy or rank models reliably.

Run `npm run benchmark:playground:live -- --mixed` with both provider keys to repeat this paid test. Append `--case=statement` to run one case. The command exits nonzero for any unmatched check, transaction count discrepancy or failed extraction.

## Invoice PDFs · 2026-12-15

Both providers returned the expected four transactions across three synthetic PDFs. Each matched all 68 reference checks. This is one run per provider on a small, clean, English-language corpus. It does not estimate production accuracy or typical latency.

### Results

| PDF | Expected transactions | OpenAI checks | OpenAI seconds | Anthropic checks | Anthropic seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Charges](../public/playground/charges.pdf) | 1 | 22/22 | 11.673 | 22/22 | 3.045 |
| [Continued rows](../public/playground/continuation.pdf) | 1 | 22/22 | 8.942 | 22/22 | 5.041 |
| [Two invoices](../public/playground/two-invoices.pdf) | 2 | 24/24 | 8.158 | 24/24 | 5.692 |
| **Total** | **4** | **68/68** | **28.773** | **68/68** | **13.778** |

| Model | Calls | Input tokens | Output tokens | Estimated USD |
| --- | ---: | ---: | ---: | ---: |
| OpenAI gpt-6-luna | 9 | 42,953 | 2,145 | 0.005368 |
| Anthropic claude-haiku-5-5 | 6 | 30,706 | 2,848 | 0.004495 |

Estimates use the [local project rates](../src/lib/eval/pricing.ts), including cached tokens at input rates. Actual charges may differ.

### What was verified

- The first invoice has a subtotal of MYR 1,000, tax of 80, shipping of 25 and a discount of 50. The expected total is 1,055.
- A two-page invoice has four rows, with its last row and total on the second page.
- Two independent invoices share one PDF. They have distinct invoice numbers and totals of MYR 90 and 32.

The server extraction engine used Auto mode with automatic page grouping. The [reference values](../public/playground/suite.json) stayed local. Each supplied scalar and row count contributes one check. The shared scorer normalizes numeric values and accepts partial descriptions. Transaction counts are checked separately. Neither extra fields nor variation in unscored values lowers the field score. The run did not evaluate scanned photos, manual splitting, ERP posting or the wider 72-case suite.

Run `npm run benchmark:playground:live` with both provider credentials to repeat this billable test. Use `npm run test:clients` for local API coverage with simulated provider responses.

## Synthetic image tests · 2026-12-15

Each JPEG contains one fictional invoice. The checks cover five header and total values, the row count, and eight cells from two line items. The bilingual case includes Chinese product descriptions. All six runs returned one transaction. Descriptions use the existing scorer's partial matching rule. The score does not measure character-level OCR accuracy.

| Fixture | OpenAI checks | Seconds | Anthropic checks | Seconds |
| --- | ---: | ---: | ---: | ---: |
| [Scan with noise](../public/playground/scans/scan.jpg) | 14/14 | 9.244 | 14/14 | 5.504 |
| [Tilted and blurred image](../public/playground/scans/blur.jpg) | 14/14 | 2.537 | 14/14 | 2.100 |
| [Chinese and English](../public/playground/scans/bilingual.jpg) | 14/14 | 6.963 | 14/14 | 2.033 |
| **Total** | **42/42** | **18.744** | **42/42** | **9.637** |

OpenAI gpt-6-luna used 5 requests, 25,360 input tokens and 1,455 output tokens. Anthropic claude-haiku-5-5 used 4 requests, 26,490 input tokens and 1,689 output tokens. Each file ran once per provider through the Node extraction engine. The JPEGs use generated text and controlled distortion. Real mobile photos, handwriting and varied suppliers remain unmeasured. Run `npm run benchmark:playground:live -- --scans` to repeat the billable check.

A separate live Chrome check submitted the bundled INV-1048 PDF to an isolated local server. The provider identified it as a sales invoice. The local mapping editor allowed inspection without changing that classification or sending any draft. Only eligible purchase invoices can be dispatched.

## Supplier layout tests · 2026-12-15

Each provider handled three synthetic purchase invoices, one transaction per image. Each response returned the expected transaction count. Each score includes five header and total values, one line count and four cells per line. The scorer permits partial description matches. These fixtures test column order and image quality under controlled conditions. They do not measure recognition on real supplier documents.

| Fixture | Capture | OpenAI checks | Seconds | Anthropic checks | Seconds |
| --- | --- | ---: | ---: | ---: | ---: |
| [Harbor Paper](../public/playground/vendors/harbor.jpg) | Price before quantity, 840 px wide | 14/14 | 8.496 | 14/14 | 2.988 |
| [Cedar Tools](../public/playground/vendors/cedar.jpg) | Narrow receipt, 380 px wide | 18/18 | 3.353 | 18/18 | 2.228 |
| [Orchid Lighting](../public/playground/vendors/orchid.jpg) | Compressed cards, 460 px wide | 14/14 | 3.071 | 14/14 | 2.152 |
| **Total** | | **46/46** | **14.920** | **46/46** | **7.368** |

OpenAI gpt-6-luna used 13,069 input and 1,082 output tokens. Anthropic claude-haiku-5-5 used 17,406 input and 1,416 output tokens. Each provider made three requests. These are single measurements. The CLI does not populate browser routing history.

Regenerate the vendor set with `npm run fixtures:vendors`. Run `npm run benchmark:playground:live -- --vendors` for an opt-in billable benchmark. The script checks the fixture names and SHA-256 values before submitting images. Only the images leave the machine.
