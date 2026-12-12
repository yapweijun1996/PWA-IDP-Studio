# Model eval on the synthetic set

```
npm run synth -- --preset=mix --count=48 --seed=7 --out=test/synth     # data (see SYNTH.md)
npm run eval -- --dry                                                   # plan only, no requests
npm run eval -- --models=openai,anthropic,qwen --limit=10 --only=baseline
npm run eval                                                            # everything, all configured models
```
Options: `--data=dir --models=a,b --only=<tag|id prefix> --limit=N --concurrency=N --max-pages=12 --out=dir`.
Re-running with the same `--out` resumes: finished (model, case, document) triples are skipped.
Output (git-ignored): `artifacts/eval/<time>/results.jsonl`, `raw/<model>/<case>_d<n>.txt` (the model's reply), `report.md`.

## Configuration (`.env`, git-ignored; never printed)
| variable | meaning |
|---|---|
| `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-6-luna`), `OPENAI_REASONING_EFFORT` (unset = provider default, medium) | Responses API |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-haiku-5-5`) | Messages API |
| `QWEN_BASE_URL`, `QWEN_MODEL`, `QWEN_API_KEY` (optional), `QWEN_COST_PER_HOUR` (optional) | OpenAI-compatible `/v1/chat/completions` |
A model is skipped when its variables are missing. Qwen runs one request at a time; the hosted models run four.

## What is measured
Each expected document is shown to the model alone (its own pages, absolute page numbers), with the app's real system prompt
read from `src/lib/extract.ts`. This measures extraction, not page segmentation (bundle splitting is not scored yet).
- **type**: strict, and lenient (purchase/sales invoice and PO/SO are perspective-dependent, so they count as equivalent).
- **fields**: value match after normalization (amounts numeric, names/text case-insensitive, dates ISO). Missing vs wrong vs
  party/role confusion (the model returned the other party's name) are counted apart. `optional` and `period` are not scored.
- **rows**: each expected row is matched to the best unused output row; "exact" needs every cell right. Cell accuracy too.
- **boxes**: hit when the model's box centre lies in the true box grown by 12/1000 of the page; IoU is too strict for small text.
- **cost**: tokens times list price (OpenRouter catalog, 2026-12-12: $0.10 in / $0.50 out per million for gpt-6-luna and
  claude-haiku-5-5; edit `PRICES` in `scripts/eval/models.mjs`). Reasoning tokens count as output. Qwen has no token price: set
  `QWEN_COST_PER_HOUR` to convert wall time into cost. Cost per 1000 correct fields compares models fairly.
- Every request is one attempt with up to 16000 output tokens; a reply cut off by the limit is counted as `truncated`.

## Caveats
One call per document (no windowing, repair or agent tools), so numbers are a model comparison, not a replica of the app pipeline.
Synthetic documents are cleaner and more regular than real ones; confirm any decision on a sample of real documents.

## Segmentation (one PDF, many transactions)
```
npm run synth -- --preset=bundles --count=12 --seed=21 --out=test/synth-bundles
npm run eval:segment -- --data=test/synth-bundles --models=openai,anthropic,qwen [--e2e] [--window=10]
```
`bundles` makes large files: `mixed_types` (10-40 documents with cover/blank/terms pages), `same_type` (12-26 documents of one type, different
numbers), `same_header` (one supplier, one layout, sequential numbers and dates: only the number tells documents apart), `scan_bundle` (image-only).
The runner copies the app's segmentation: windows of 10 pages with 1 page overlap, 640 px thumbnails, the PDF text layer (first 300
characters, only for vector PDFs) as the page label, the app's `SEGMENT_PROMPT`, the same reply validation with one retry, and the
same stitching rules (`stitchSegments`). Cover, blank and terms pages are excluded from scoring.
- **boundary**: recall counts missed boundaries (merges), precision counts extra ones (splits); page 1 and pages right after a noise page are skipped.
- **doc P / R**: a predicted document is right only when its page range equals a true range. **files fully correct**: every range right.
- **--e2e**: also extracts each predicted segment, aligns it with the true documents (page overlap >= 0.5), and reports missed, extra and
  noise-only segments plus end-to-end field accuracy (a missed document counts as all fields wrong).
`--lenient` drops entries outside the window and repeated pages instead of rejecting the whole window (the app rejects).

### Hard mode
`npm run synth -- --preset=hard --count=12 --seed=21 --out=test/synth-hard` builds the same documents as `bundles` with the same seed (so the two sets
pair up), but with no "Page n of m" footer, no repeated issuer/title/number on continuation pages, and no PDF text layer (every page label reads
"a scanned image with no text"). Only the first page of a document shows its number and date.
Measured on 12 files / 212 documents (window 10, one attempt, 2026-12-12): easy set vs hard set, document recall: gpt-6-luna 100% vs 99.1%,
claude-haiku-5-5 97.6% vs 73.1%. On the hard set Haiku also returns entries outside the window in later windows (10 of 36 windows rejected by the
app's validation); with `--lenient` no window fails, yet recall stays 66.5% (60 merges), so the merges are real, not a parsing artefact.
Page-level segmentation cannot split several documents printed on one page; the app does not support that either.
