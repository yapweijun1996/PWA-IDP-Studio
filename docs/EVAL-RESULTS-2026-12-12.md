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
