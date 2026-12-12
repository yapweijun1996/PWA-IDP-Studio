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
| Full test set, 72 cases, 508 documents, in-app Evaluation page, segmentation of every multi-page file (fields / rows fully right / boxes / documents found) | **99.2%** (3036/3062) / ~92% / **94.9%** / 508 of 508 | 98.2% (3006/3062) / **95.9%** / 59.0% / 502/508 | mix suite only: see below |
| Same, by suite: mix / bundles / hard fields | 99.6% / 99.1% / 99.1% | 98.8% / 99.1% / **97.0%** (6 documents missed) | |
| Same, time for the 72 cases | 80 min (median 15 s per case) | 101 min (median 30 s per case) | |
| Same, cost of the 72 cases | about $0.74 (3.4M in, 0.79M out at $0.10/$0.50) | **at least $0.81**: 1.63M output tokens; input tokens were not counted for this run (Anthropic reports cached input separately), so the real total is higher; rerun to get it | no token price |
Luna's mix figure is from the rerun after the segmentation fix; its bundles and hard figures are from the first full run (files over 10 pages were already segmented, so the fix does not change them). Qwen: the server now allows browser calls (the first 3 cases through the app: 21/21 fields, 41 s per case); the mix suite is running, bundles and hard are too long for one request at a time (hours per file).

## Qwen on long tables (direct call, 32K context, streaming)
136-row statement: 5/5 fields, 121/136 rows in 263 s. 144-row statement: still fails (reply cut at 16,000 tokens). One 108-row statement returned a one-sentence reply and no JSON. Windowed extraction (1 page per chunk) gets about 85% of statement rows in 2.5 to 5 minutes per document, with a risk of losing header fields.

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
