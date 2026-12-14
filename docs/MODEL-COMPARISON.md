# gpt-6-luna vs claude-haiku-5-5 vs Qwen 3.8 27B

Measured 2026-12-12 on the synthetic ERP test set (`idp-synth` v1). Synthetic print forms are cleaner than real customer scans and most numbers are a single attempt, so read the ranking, not the decimals. Details and methods: `EVAL-RESULTS-2026-12-12.md`.

## One method for all three: direct call (one request, no tools), 84 documents
| | gpt-6-luna | claude-haiku-5-5 | Qwen 3.8 27B (self-hosted) |
|---|---|---|---|
| Header field accuracy | 99.8% | 99.8% | 97.7% |
| Line rows fully right | 91.1% | **95.8%** | 91.0% |
| Field boxes on the right spot | **91.9%** | 67.2% | 82.5% |
| Role mix-ups (supplier vs customer) | 0 | 0 | 3 |
| Valid JSON replies | 96.4% | 96.4% | 90.5% (cut by the old 4000-token cap) |
| Median seconds per document | 7.9 | 9.6 | 30.8 |
| Cost for the 84 documents | $0.134 | $0.187 | no token price |
| Cost per 1,000 documents | about $1.6 | about $2.2 | server cost only |
| End to end on bundles (split, then extract), field accuracy / cost | 98.6% / $0.30 | 96.8% / $0.43 (easy), 70.1% / $0.32 (hard) | not run |
| Splitting a bundle into documents, files with footers (12 files) | 100% | 97.6% | 100% |
| Splitting, hard files without footers or headers | 99.1% | **73.1%** (55 wrongly merged) | 98.1% |

## Through the app's own pipeline (segmentation, tools, validation)
| | gpt-6-luna | claude-haiku-5-5 | Qwen 3.8 27B |
|---|---|---|---|
| 29 single-document files: fields / rows fully right / median s | 100% / 87.1% / 6.6 | 100% / 98.0% / 8.0 | not run (see below) |
| Field boxes on the right spot (app) | 91.1% | 50.8% | not run |
| Full test set, 72 cases, 508 documents, in-app Evaluation page, segmentation of every multi-page file (fields / rows fully right / boxes / documents found) | **99.2%** (3036/3062) / ~92% / **94.9%** / 508 of 508 | 98.2% (3006/3062) / **95.9%** / 59.0% / 502/508 | not run (mix only, below) |
| Same, by suite: mix / bundles / hard fields | 99.6% / 99.1% / 99.1% | 98.8% / 99.1% / **97.0%** (6 documents missed) | |
| Same, time for the 72 cases | 80 min (median 15 s per case) | 101 min (median 30 s per case) | |
| Same, cost of the 72 cases | about $0.74 (3.4M in, 0.79M out at $0.10/$0.50) | **at least $0.81**: 1.63M output tokens; input tokens were not counted for this run (Anthropic reports cached input separately), so the real total is higher; rerun to get it | no token price |
Luna's mix figure is from the rerun after the segmentation fix; its bundles and hard figures are from the first full run (files over 10 pages were already segmented, so the fix does not change them). Qwen: the server now allows browser calls (the first 3 cases through the app: 21/21 fields, 41 s per case); the mix suite is running, bundles and hard are too long for one request at a time (hours per file).

## Qwen through the app, mix suite only (48 cases, 84 documents), same page, same scorer
| mix suite | gpt-6-luna | claude-haiku-5-5 | Qwen 3.8 27B |
|---|---|---|---|
| Field accuracy (a failed document counts every field wrong) | **99.6%** | 98.8% | 86.9% (425/489) |
| Documents that produced no result at all | 0 | 0 | 13 of 84 |
| Fields wrong in documents that did produce a result | 2 | 6 | 3 documents (po_date, order_no and one more) |
| Boxes on the right spot | 93.0% | 51.7% | 91.4% |
| Time for the 48 cases | 15 min (median 8 s per case) | 23 min (median 9 s) | 95 min (median 48 s) |
| Cost | about $0.15 | not counted correctly | none (own server) |
Why Qwen lost: 13 documents returned nothing. Nine single-document cases ran into the app's 120-second extraction limit after only 54 to 364 output tokens (the server was still reading the long input; a statement, a large invoice), and the multi-document files with 5 to 7 documents took 400 to 650 s. The fields it did return are almost as accurate as the hosted models (the row figure of 97.1% only counts rows of documents that produced a result, so it is not comparable with the others). The limit can be raised to 300 s in the AI Agents settings; this was not tried, so how many of the 13 would be saved is not known.

## Qwen on long tables (direct call, 32K context, streaming)
136-row statement: 5/5 fields, 121/136 rows in 263 s. 144-row statement: still fails (reply cut at 16,000 tokens). One 108-row statement returned a one-sentence reply and no JSON. Windowed extraction (1 page per chunk) gets about 85% of statement rows in 2.5 to 5 minutes per document, with a risk of losing header fields.

## Qwen reading OCR text instead of page images (direct call, 84 mix documents)
PaddleOCR-VL 1.6 (4-bit, `OCR:` plus `Table Recognition:` per page) turned each page into text, and Qwen extracted from that text only. Same Qwen, same 16,000-token output cap, same documents as the image run.
| Measure | Qwen reads OCR text | Qwen reads images |
|---|---|---|
| Field accuracy | 90.0% | **96.5%** |
| Row exact | 73.7% | **81.5%** |
| Cell accuracy | 85.0% | **88.4%** |
| Documents fully correct | 25.0% | **53.6%** |
| Valid JSON | 96.4% (3 cut off) | **98.8%** |
| Boxes | none | 83.8% |
| Qwen median seconds | 29.2 | 30.3 |
| Total time | 70 min plus 21 min OCR | **63 min** |
| Input tokens | 465,220 | **284,684** |
Result: OCR first did not save tokens (table markup made the text longer than the images), lost accuracy and field boxes, and added 21 minutes. Not adopted. Likely causes (not verified per document): split table columns and altered number separators such as `6.548,85` becoming `6,548,85`. This is one OCR model and one prompt, not all OCR approaches.

## Date format setting (Settings, "Date format on your documents")
Test: gpt-6-luna through the app, hard-001 to hard-006, 110 date fields. Many documents print dates like `07/02/2026`, which can be day-first or month-first.
| Setting | Date fields correct |
|---|---|
| Automatic | 103/110 |
| Day first | 101/110 |
| Month first | 92/110 |
The setting works: under month first the misses on month-first documents went from 6 to 0, and under day first the misses on day-first documents went to 0. But this test set mixes both styles, so one global choice loses on the other style. With real data from one source that prints one style, the matching setting should help; mixed sources are better left on Automatic. Per-supplier formats are not built.

## Qwen through the app again, 300-second timeout (mix, 48 cases, 84 documents)
Same page, same scorer, new Qwen endpoint (proxy limits: 8,176-token context per request, one request at a time). The app's agent timeout was raised from 120 to 300 seconds (`--timeout=300` in `run-page.mjs`).
| Measure | Timeout 120 s | Timeout 300 s |
|---|---|---|
| Documents with no result | 13 | **23** |
| Field accuracy, as reported (no result counts as wrong) | 86.9% (425/489) | 74.4% (364/489) |
| Field accuracy, documents that returned a result (61 of 84) | not computed | 98.6% (364/369) |
| Boxes on the right spot | 91.4% | 92.1% |
| Total time | 95 min | 74 min |
Why 23 documents have no result: 15 hit HTTP 400 "prompt does not fit in this server's memory" (10,009 to 14,053 tokens against 8,176 allowed; 4 of these are whole-case errors), 6 ended with "Agent reached max steps (8) without a valid submission", and 2 hit "prompt exceeds the context window" (about 20,500 tokens). So the timeout change did not help: this endpoint's small context is the limit, and the multi-page documents (statements, long invoices) are the ones that fail. The reported 74.4% is the honest figure for this endpoint; 98.6% only describes the documents that fit. Earlier text in this file and a first version of this section said 4 documents failed; that was wrong, because the run's "docs 80/84" counts documents that were found, not documents that were extracted. A first attempt at this run failed on 10 cases because the test endpoint expired (HTTP 410 and unreachable) and was discarded.

## Which to use when
| Situation | Pick | Why |
|---|---|---|
| Default for everything, bundles and mixed files | **gpt-6-luna** | Best or tied on every measure except row exactness; cheapest per correct field; best boxes (field highlighting works); reliable splitting of files without footers. |
| Invoices and orders with many line rows, row accuracy matters most, files that are single documents | **claude-haiku-5-5** | Highest row exactness (95.8% direct, 98.0% in the app) and cell accuracy. Weak spots: boxes (51% in the app) and splitting bundles without clear boundaries. |
| Bundles of unknown structure, scans without footers | gpt-6-luna | Haiku merges documents (73% vs 99%). |
| Confidential documents that must not leave your network, or no per-token cost | **Qwen 3.8 27B** | Near-perfect splitting, field accuracy about 2 points lower, about 4 times slower, cap on one request at a time and 20 per minute. Not for long statements of 100+ rows. Needs a server that allows browser (CORS) requests before the PWA can use it. |
| Highlighting a field on the page matters | luna (Qwen second) | Haiku's boxes are the weakest. |
| Cost-sensitive, fields only | luna at low reasoning effort | About 30% cheaper than the default effort with the same field accuracy in 3 runs (statements are its weak spot). |

## Not measured
Real customer scans and photos, repeat-run variance for haiku and Qwen, Qwen in the app, prompt tuning per model.
