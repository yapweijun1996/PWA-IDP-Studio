# Model comparison, 2026-12-12 (synthetic ERP print forms)

Models: gpt-6-luna (OpenAI Responses API), claude-haiku-5-5 (Anthropic Messages API), Qwen 3.8 27B Q4_K_M (self-hosted, OpenAI-compatible).
Method and metrics: [EVAL.md](EVAL.md). Data: [SYNTH.md](SYNTH.md). One attempt per request, so every number carries run-to-run noise (a repeat of the
same hard-set segmentation moved gpt-6-luna from 1 merge to 0). Synthetic documents are cleaner than real ones: treat this as a ranking, not as production accuracy.

## Qwen server limits (from the endpoint's owner, 2026-12-12)
Thinking mode off (consistent with 0 reasoning tokens in every Qwen request), context 20480 tokens, **maximum output 4000 tokens** (the eval asks for 16000; the server cuts at
4000), one request at a time, 20 requests per minute per IP, request body up to 8 MB, temporary tunnel valid until 2026-12-13 09:28 Malaysia time. gpt-6-luna ran at its
default medium reasoning effort (47k reasoning tokens in section 1); claude-haiku-5-5 had no extended thinking. The three models therefore did not run under identical thinking conditions.

## 1. Extraction, one document at a time (48 cases, 84 documents)
| | gpt-6-luna | claude-haiku-5-5 | Qwen 3.8 27B |
|---|---|---|---|
| field accuracy | 99.8% | 99.8% | 97.7% |
| row exact / cell accuracy | 91.1% / 97.5% | 95.8% / 98.9% | 91.0% / 96.6% |
| box hit (centre in true box +1.2% page) | 91.9% | 67.2% | 82.5% |
| JSON valid | 96.4% | 96.4% | 90.5% |
| document type, lenient (purchase/sales equivalent) | 100% | 100% | 100% |
| median seconds per document | 7.9 | 9.6 | 30.8 |
| tokens in / out | 337k / 201k | 389k / 295k | 285k / 136k |
| cost | $0.134 | $0.187 | no token price |
| cost per 1000 correct fields | $0.284 | $0.394 | n/a |
Notes: the 3 invalid replies of each hosted model are 60-150 row statements cut at 16000 output tokens; Qwen's 8 (5 statements, 3 long invoices) were cut by the server's
4000-token output cap, so they say nothing about the model. Single-call extraction cannot hold long tables, the app windows them, so long tables are not measured here. Most row misses on every model are one deliberate trap
item ("1O5" with a letter O read as "105"). Qwen mistook the buyer for the supplier 3 times.

## 2. Segmentation (12 files, 212 documents, windows of 10 pages like the app)
| document recall / files fully correct | easy set | hard set (no footers, no repeated headers, no text layer) |
|---|---|---|
| gpt-6-luna | 100% / 100% | 99.1% / 91.7% |
| claude-haiku-5-5 | 97.6% / 83.3% | 73.1% / 33.3% (55 merges; 10 of 36 windows rejected for out-of-window pages; still 66.5% with lenient parsing) |
| Qwen 3.8 27B | 100% / 100% | 98.1% / 83.3% (2 merges, 3 splits) |
Cost of the segmentation runs: luna $0.024, Haiku $0.036 (easy); luna $0.023, Haiku $0.057 (hard).

## 3. End to end, hosted models only (segment, then extract each predicted segment)
| | easy: matched / missed / extra, field acc, cost | hard: same |
|---|---|---|
| gpt-6-luna | 212 / 0 / 0, 98.6%, $0.298 | 212 / 0 / 0, 98.6%, $0.300 |
| claude-haiku-5-5 | 207 / 5 / 0, 96.8%, $0.431 | 149 / 63 / 1, 70.1%, $0.318 |
Qwen was not run end to end; with near-perfect segmentation its end-to-end accuracy is close to its section 1 figures.

## Reading
- gpt-6-luna was best or tied on every measure except row exactness, and cheapest per correct field; its boxes are far more usable for field highlighting.
- claude-haiku-5-5 extracts about as well, reads confusable characters better, but loses boundaries on files without footers or repeated headers and its boxes are weak.
- Qwen is viable: near-perfect segmentation, field accuracy 2 points lower, about 4 times slower, more malformed JSON and a role-confusion tendency. It costs no tokens;
  whether it is cheaper depends on the server's throughput and cost per hour (set `QWEN_COST_PER_HOUR` to compare).
- Not measured: real scans and photos from your customers, windowed extraction of long tables, repeat-run variance, effort/reasoning settings (luna ran at its default medium effort), prompt tuning per model.

## 4. Update to the Qwen server limits (later the same day)
The owner removed the 4000-token output cap and raised the context to 32768 tokens (input plus output; the memory limit for the model went from 20 GB to 24 GB). The tunnel address did not change.
- **Streaming is required.** The Cloudflare tunnel answers HTTP 524 when a non-streaming reply takes longer than about 100 to 125 s. The eval scripts now stream (`stream_options.include_usage`) and retry on 408/409/429/5xx/524; the app already streams.
- **Re-run of the 8 cases that were cut at 4000 tokens**, first with a 9000-token limit (20K context), then the long ones again with 16000 (32K context):
  - baseline-010 statement: 17/17 rows, 5/5 fields (was truncated). complex-001 7/7 fields, rows 63/69. complex-009 7/7, rows 39/41.
  - complex-019 statement (136 rows): 5/5 fields, rows 121/136 in 263 s (was a failure). complex-017 purchase invoice: 7/7 fields, rows 59/63 (the earlier 15-token reply did not repeat).
  - complex-003 statement (144 rows): still fails, the reply reached the 16000-token limit and the JSON was cut.
  - complex-011 statement (108 rows): the model wrote one sentence ("I'll analyze this document...") and stopped after 205 tokens, no JSON. Not a length problem; one attempt only.
  - complex-018 statement: fields 3/5, rows 0/32 although the reply was complete (14.7k tokens); the source uses European number formats (`3.378,00`), the cause was not investigated.
- Windowed extraction (1 page per chunk, 5 long documents): invoice rows 63/69 and 58/63; statements about 85% of rows but the header fields were lost when the first chunk's JSON failed. 2.5 to 5 minutes per document at about 40 tokens per second.
- **Browsers cannot call this endpoint yet.** The preflight request (OPTIONS) returns 501/400 with no `Access-Control-*` headers, so the app's Custom provider will fail in a browser until the server answers preflight and allows the app's origin. Function calling works (checked from Node with the same SDK the app uses: a `submit_result` tool call came back correctly).

## 5. gpt-6-luna reasoning effort (82 extraction documents, direct call)
| effort | field accuracy | JSON valid | p50 | cost |
|---|---|---|---|---|
| medium (default) | 99.8% (row exact 91.1%) | 96.4% | 7.9 s | $0.134 |
| low (3 runs) | 99.8 to 100% | 100% (98.8% once) | 6.5 to 6.9 s | $0.094 to $0.106 |
| none (3 runs) | 98.96 to 99.16% | n/a | 5.5 to 5.7 s | $0.096 to $0.098 |
On the hard segmentation set: low 100% ($0.0201), none 99.1% ($0.0164). `none` is consistently about 0.8 points lower on field accuracy and costs about the same as `low`; `low` was weakest on statements (non-ISO dates in rows, one 136-row statement returned with 21 rows). The app sends no reasoning effort, so it runs the model default.

## 6. Through the app's own pipeline (segmentation, tools, validation), single-document files, no statements
The app's default OpenAI model is `gpt-5.4-mini`, not luna; an earlier comparison that assumed luna was wrong and has been retracted. With the model set explicitly (29 documents):
| model | field accuracy | row exact | cell | p50 |
|---|---|---|---|---|
| app + claude-haiku-5-5 (native Anthropic provider) | 100% | 98.0% | 99.4% | 8.0 s |
| app + gpt-6-luna | 100% | 87.1% | 96.6% | 6.6 s |
| app + gpt-5.4-mini | 95.5% | 95.7% | 98.4% | 3.7 s |
Direct-call luna/haiku gave the same field accuracy, so the app chain adds no loss for these two. gpt-5.4-mini made currency, total and supplier-role mistakes (one document wrong 5 of 5 times). Box hit rate over all fields: luna 91.1%, haiku 50.8%, mini 31.3%. App segmentation on one hard file with the default mini: 17 of 26 documents exactly right, 5 extra; the full 12-file app run was not done. The app stores statement entries with invoice-style columns only (stock code, description, quantity, unit price, amount); whether the missing date/reference/debit/balance columns are by design was not checked.

## 7. How these runs are now done
The in-app Evaluation page (`#/evaluation`) runs the versioned test set `idp-synth v1` (72 cases) or a private set built from approved documents, through the same pipeline, with the same scorer (`src/lib/eval/score.ts`, scorer version 1). The page score for the first 6 cases with gpt-6-luna (42/42 fields, 34/35 rows, 95.2% box hit) equals the command-line app-chain result for the same cases. Scores are only comparable within one test set version.

