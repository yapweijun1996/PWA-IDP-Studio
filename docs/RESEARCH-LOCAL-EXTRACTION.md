# Research: local, offline document extraction

Status: research spike, December 2026. Nothing in the app uses this yet. It records what was tested, what the numbers mean and what was **not** proven, so a later "local provider" decision starts from facts.

## Question

Can a local, free, offline model turn a business document image (delivery order, invoice, quotation) into the app's JSON (document info, customer or supplier, rows with stock code, description, qty, UOM, price, discount, tax, amount, serial numbers, batch numbers, footer), accurately enough that a person only reviews the flagged cells?

Priorities, in order: accuracy, speed, low memory, privacy, a licence that allows commercial use.

## Setup

- Machine: Mac mini, Apple M6, 32 GB unified memory. Memory cap for a test run: 15 GB, relaxed to 20 GB for the final runtime. Each model was deleted after its test.
- Runtime for the final rounds: Splash (Apache-2.0) 1.8.0, OpenAI-style local API, `--max-memory 20G`, `--max-context 20K`, temperature 0, reasoning effort `none` unless stated.
- Earlier rounds used MLX (mlx-vlm) directly. Weaker candidates, including OCR-first pipelines, were dropped after those rounds; their numbers are not repeated here.
- Licences were read from the model tags on the model hub. This is not legal advice; check before shipping.

## Data (important)

All pages are **synthetic**, produced by a generator with several layouts (grid, plain, mono, serif, Chinese), clean pages, scans, hand notes, stamps and photo-like distortion. The v2 set has 36 documents (39 pages). Ground truth is exact because the generator wrote it. Real documents (folded, skewed, handwritten, low light, mixed languages) are **not** covered, so real accuracy will be lower by an unknown amount.

Every figure below is a single run. A difference of one or two documents is inside the noise.

## Scoring

- Header %: document-level fields correct.
- Cells %: row cells correct (stock code, description, qty, UOM, price, discount, tax, amount, batch).
- Serial %: serial lines whose set equals the truth.
- Rows OK %: rows with every cell and serial correct.
- Doc OK: documents with every header field and every row correct.
- Invented: a value present in the output where the truth is empty.
- Arithmetic check: `qty * price * (1 - discount) = amount`, and rows add up to subtotal and total.

## Round results: direct image to JSON

| Model (runtime) | Header | Cells | Serial | Rows OK | Doc OK /36 | Invented | s/page | Peak memory |
|---|---|---|---|---|---|---|---|---|
| Qwen3-VL-4B (MLX, 4-bit) | 99.1 | 95.2 | 76.7 | 51.0 | 6 | n/a | 18 | 4.1 GB |
| Qwen3.5-9B (MLX, 4-bit) | 96.8 | 95.4 | 92.9 | 64.0 | 9 | n/a | 37 | 7.3 GB |
| Qwen3-VL-8B (MLX, 4-bit) | 99.5 | 96.5 | 93.3 | 66.8 | 13 | 71 | 32 | 6.6 GB |
| Qwen4-35B-A3B (Splash, thinking off) | 98.6 | 98.5 | 96.4 | 88.1 | 21 | 16 | 22.6 | about 17 GB |
| Inkling-2-Mini (Splash, thinking medium) | 98.8 | 98.5 | 94.1 | 87.4 | 19 | 13 | 37.4 | about 18 GB |
| Qwen3.8-27B (Splash, thinking medium) | 99.3 | 99.0 | 97.6 | 91.7 | 24 | 10 | 29.2 | about 19 GB |
| Inkling-2-Mini (Splash, thinking off) | 97.7 | 93.5 | 90.9 | 80.6 | 16 | 14 (1 document with unparsable JSON) | 34.8 | about 18 GB |
| **Qwen3.8-27B (Splash, thinking off)** | **99.3** | **99.9** | **97.2** | **96.8** | **28** | **0** | **18.8** | **about 20 GB** |

Wrong items, out of header 432 fields, 2277 cells, 253 serial lines, 253 rows and 36 documents:

| Model | Header | Cells | Serial | Rows | Documents |
|---|---|---|---|---|---|
| Qwen3-VL-4B | 4 | 110 | 59 | 124 | 30 |
| Qwen3.5-9B | 14 | 105 | 18 | 91 | 27 |
| Qwen3-VL-8B | 2 | 80 | 17 | 84 | 23 |
| Qwen4-35B-A3B | 6 | 34 | 9 | 30 | 15 |
| Qwen3.8-27B (thinking off) | 3 | 2 | 7 | 8 | 8 |

Throughput of the 27B on this machine is about 54 output tokens per second for a full page, with about 3 seconds to the first token. These are server-log figures, not a controlled benchmark.

Findings:

1. Bigger models are clearly better. The small models fail mainly on serial numbers and table structure.
2. **Thinking made the 27B worse and slower** (rows OK 96.8 to 91.7, 18.8 to 29.2 s per page). The usual error was a blank discount cell filled with the tax value.
3. Inkling-2-Mini and Qwen4-35B-A3B were less accurate than the 27B and invented more values. "Mini" was read as Inkling-2-Mini; that reading was not confirmed.
4. Thinking has to be tested per model: for Inkling-2-Mini thinking helped (rows OK 80.6 off, 87.4 medium), for the 27B it hurt.

## Cloud models on the same documents (for comparison)

Same 36 documents and prompt, one run each, called through the vendors' APIs with default settings (no thinking parameter set; OpenRouter lists a default effort of medium for the two OpenAI models, so their output tokens likely include reasoning). Only synthetic pages were sent, so privacy was not a concern in this test; with real documents it would be.

| Model | Header | Cells | Serial | Rows OK | Doc OK /36 | Invented | s/page |
|---|---|---|---|---|---|---|---|
| claude-haiku-5-5 | 99.3 | 100.0 | 98.8 | 98.4 | 30 | 0 | 6.6 |
| gpt-6.1-terra | 99.1 | 99.8 | 99.2 | 97.2 | 26 | 1 | 12.7 |
| gpt-6-luna | 98.1 | 99.7 | 94.9 | 92.9 | 21 | 0 | 7.2 |
| Qwen3.8-27B, local, thinking off | 99.3 | 99.9 | 97.2 | 96.8 | 28 | 0 | 18.8 |

Cost for this run, from OpenRouter list prices (not an invoice; direct vendor prices may differ):

| Model | Price per million tokens (in / out) | Tokens in / out | Cost | Per 1000 pages |
|---|---|---|---|---|
| gpt-6-luna | $0.1 / $0.5 | 40.5k / 46.3k | about $0.027 | about $0.70 |
| gpt-6.1-terra | $1 / $5 | 40.5k / 38.8k | about $0.235 | about $6.0 |
| claude-haiku-5-5 | $0.1 / $0.5 | 46.7k / 70.9k | about $0.040 | about $1.0 |

The local 27B has no per-page fee but needs a machine with about 20 GB free and takes 18.8 s per page. The best cloud model here (Haiku 5.5) is both more accurate and far cheaper per page than Terra on this task.

### Zoomed re-read on a cloud model

The same two-pass flow was run with Haiku 5.5 as both passes (pass 2: four 2x-enlarged strips per page, same prompt and checks).

- Pass 1 had only 4 wrong cells among the checked fields (numbers, batch, serials). Zoom flagged 4 of 4 and 0 of 1676 right cells. The arithmetic rule caught none.
- Wrong documents flagged 3 of 6; the other 3 have errors outside the checked fields. Fully correct documents flagged 0 of 30.
- Suggested serial replacements: 3 correct, 0 wrong; documents fully correct 30 to 31 of 36.
- Cost of pass 2: 222.8k input and 81.4k output tokens, about $0.063 (pass 1 about $0.040), so about $2.6 per 1000 pages for both passes. Pass 2 took about 12 s per page.
- With only 4 wrong cells, these percentages are very coarse.

## Free coding agent versus a fixed flow

An agent (Pi CLI, sandboxed: no network except the local model server, writes only to its own folder) was given the page image and allowed to crop, zoom and sharpen with Pillow before writing the JSON. Test set: 11 single-page documents (the 7 the 27B got wrong plus 4 it got right); one produced no result because the agent filled its own context with crops, leaving 10.

| Method (10 documents) | Doc OK | Rows OK | Serial OK | Cells OK |
|---|---|---|---|---|
| Fixed one-shot, thinking off | 4 | 51/57 | 52/57 | 512/513 |
| Fixed one-shot, thinking medium | 2 | 42/57 | 53/57 | 496/513 |
| Agent with zoom tools (medium) | 5 | 47/57 | **57/57** | 496/513 |

The agent averaged about 75 s per document and about 35 shell calls. It fixed digit misreads in serial numbers. It did **not** fix table-structure errors (a blank discount filled with tax, 7 cells), and it introduced one new batch error and one amount error. It is slow, different on every run, and executes arbitrary code. Conclusion: copy the idea (zoom and re-read), not the agent.

## Fixed flow: full page, then zoomed re-read, then flags

1. Pass 1: the whole page, thinking off.
2. Pass 2: the same model reads each page again as four horizontal strips, enlarged 2x and sharpened, and lists only serial numbers, batch numbers and table numbers. About 26 s per page extra.
3. Flag a pass-1 serial, batch or number that no strip reading contains. Flag a row where the arithmetic fails. Flag a row where serial count differs from qty.
4. Optional: propose a replacement serial (an unclaimed strip reading within edit distance 2). Show it as a suggestion; do not apply silently.

Result on the 36 documents (12 wrong cells among 1683 checked):

| Check | Wrong cells flagged | Right cells flagged |
|---|---|---|
| Zoomed re-read | 10 of 12 | 0 of 1671 |
| Arithmetic rule | 0 of 12 | 0 |
| Serial count equals qty | the misplaced serials | 0 of 246 other rows |
| All three | 12 of 12 (row level, 6 right cells share a flagged row) | 6 of 1671 |

Documents: 6 of 8 wrong documents flagged; 0 of 28 fully correct documents flagged. The two unflagged wrong documents had errors outside these fields. Suggested serial replacements: 7 correct, 1 wrong; documents fully correct 28 to 31 of 36; serial lines 246 to 251 of 253.

Where the checks are blind:

- The arithmetic rule caught none of the wrong cells, because digit misreads in serials and batches keep a row consistent.
- A serial that exists on the page but sits under the wrong item passes a presence check; only the count rule exposed it, and it also cannot see the item that lost its serials.
- The count rule holds for all 59 serial rows in the synthetic truth because the generator writes one serial per unit. Real documents often list fewer or none. Treat it as a soft warning, never a rejection.
- The flag rules and the replacement rule were written after seeing pass-1 error types, so some tuning optimism is likely.

## What this does and does not show

Supported by the tests:

- A 27B-class vision-language model with thinking off, run locally, reads the synthetic documents well: 28 of 36 fully correct without checks, 31 with the suggestions applied.
- The cheap zoomed re-read pass finds most digit errors with almost no false alarms.

Not proven:

- Accuracy on real documents. This is the gate before any production decision.
- Speed at volume: about 45 s per page with both passes, one page at a time, about 20 GB of memory.
- Stability across runs: every number is one run.
- Whether the count rule and the flag thresholds transfer.

## Failure cases seen

- Blank discount cell filled with the tax value (thinking mode and the agent, repeatedly).
- One digit wrong in a serial or batch number (small models, photo pages, Chinese photo pages).
- Serials attached to the neighbouring item.
- Dense pages overflowing the context (the agent, when it saved many crops).
- A leftover server from the previous test blocking the next one; set up and tear down explicitly.

## Suggested next step

Run the fixed flow on 30 to 50 real documents with personal data masked, and compare whole-document correctness and flag coverage with the figures above. A starting bar, which is an estimate and not a result: at least about 60 percent of documents fully correct, and flags covering most wrong cells. Below that, try a larger model or plan for heavier human review.

If a local provider is added to the app, keep to the existing rules: pages stay on the machine, the review screen shows flagged cells next to the source, and no value is invented to fill a blank.
