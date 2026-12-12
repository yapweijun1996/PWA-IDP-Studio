# Design: in-app Evaluation (browser-run, versioned built-in test sets)

Status: proposal, 2026-12-12. Nothing in this document is built yet. It turns the command-line eval (`scripts/eval/`, results in
[EVAL-RESULTS-2026-12-12.md](EVAL-RESULTS-2026-12-12.md)) into a feature of the PWA.

## Decisions already made (by Wei Jun)
| Topic | Decision |
|---|---|
| Where it runs | In the browser. The user enters their own API key; data stays in the browser. A server runner may come later, behind the same interface. |
| Providers | Anthropic, OpenAI, OpenRouter, Gemini (all exist now) plus the self-hosted Qwen endpoint. Wei Jun confirms the Qwen endpoint works from a browser. |
| Test set | Built into the app, immutable per version. Any change to the set means a new version; a score only means something together with its set version (v1 might score 10, v2 6.5). |
| Own documents | Users can import their own documents, add the expected answers, and run those. |
| Reports | Excel (.xlsx), HTML and CSV. |
| Storage | IndexedDB, in the browser. |
| Server (later) | Node service reusing the extraction engine, API-key authentication, a request queue, provider key held on the server (the caller may also pass its own). No multi-tenant now. |
| Users now | Wei Jun only. The goal now is that it runs and is right. |

## What exists today (repository evidence)
- Providers in the app: demo, openai, anthropic (added today), openrouter, gemini ([src/lib/providers.ts](../src/lib/providers.ts)). There is **no** provider with a custom base URL, so Qwen cannot be used from the app yet.
- Extraction pipeline: `runExtraction` / `runWindowedExtraction` (tools, validation, windowing, segmentation). It does not report token usage.
- Scoring lives in `src/lib/eval/score.ts` (shared by the app and the command line since step 1), the test-set generator in `scripts/synth/` (needs headless Chrome), the test set itself in `test/synth*` (git-ignored, about 43 MB of PDFs plus 1.7 MB of answers).
- IndexedDB (`src/lib/db.ts`) has stores for docs, files, batches, windowed, runs. No evaluation store. No Excel, CSV or HTML export; JSON only.
- `public` assets are not precached for `.pdf` (service worker globs list js, css, html, svg, png, webmanifest, mjs, pfb, ttf), so a bundled test set would not bloat the install.

## Architecture gate
This does change a shared boundary (new provider kind, new store, scorer moves into the app), so these are fixed up front:

| Item | Decision |
|---|---|
| Single source of truth for scoring | One TypeScript module `src/lib/eval/score.ts` (pure, no DOM). The CLI imports it too (Node 23 strips types), so the app and the command line can never disagree. The current `score.mjs` is removed after its tests move. |
| What the page runs | The app's real pipeline (`runExtraction`, windowing, segmentation), because that is the product users run. A "single call, no tools" mode can be added later as a second runner behind the same interface. |
| Runner interface | `(testCase) => Promise<{output, usage, ms}>`. The browser runner implements it now; a server runner can implement it later without touching scoring, storage or reports. |
| Where tests live | `public/testsets/<id>/v<N>/` with `manifest.json`, per-case `source.pdf` and `expected.json`. Fetched on demand and cached by the browser, never precached. |
| Immutability | The manifest records a SHA-256 of every file and one hash for the whole set. A repository check (like `check-ssot.mjs`) fails if files under a published version change without a new version directory. Published versions are never edited. |
| Result record | `{id, testset: {id, version, hash}, model: {provider, model, options}, appVersion, startedAt, cases: [...], totals}` in a new IndexedDB store `evalRuns`. Comparing runs of different set versions is blocked with an explanation, not silently allowed. |
| Cost | Needs token usage per request, so the pipeline must expose it (sum of the assistant-message usage). Prices live in one table with a date; unknown price shows as n/a, as in the CLI. |
| Keys | Same as today: browser localStorage, sent only to the chosen provider. Reports never include keys. |

## What the user sees
1. **Evaluation page** (new route next to Documents, Review Queue, Templates). Choose provider and model (and options such as reasoning effort where the provider supports it), choose a test set and version, optionally a subset by tag, press Run.
2. **Progress**: per-case status, running totals (field accuracy, row exactness, cost, elapsed), pause and cancel, resume after a reload.
3. **Result**: score cards, a table by document type and by tag, a list of the worst cases with expected versus got side by side, and the box-hit rate.
4. **History and compare**: all saved runs; pick two or more runs of the same set version and see a matrix per tag and type, with deltas.
5. **Reports**: export one run or a comparison as Excel, HTML (self-contained, one file) or CSV.
6. **My documents**: import a PDF or image, enter the expected answers (header fields and rows), save it as a private test set, run it like any other.

## Test set v1 (proposal)
- Content: the three kinds we already measured: 48 single and multi-page cases (`synth`), 12 bundle PDFs (`bundles`) and the same 12 without footers, headers or text layer (`hard`). About 43 MB of PDFs. The PDFs are what the app renders; the page JPEGs are not needed in the browser.
- Reproducibility: Chrome's PDF output is not byte-stable, so v1 is generated once, committed as artifacts, and hashed. It is never regenerated in CI. The generator stays in `scripts/synth` for producing v2.
- Hosting: GitHub Pages serves it as static files. One version adds about 43 MB to the repository; further versions add only what is new if unchanged cases are shared by reference in the manifest (to settle when v2 exists).
- Known gaps carried into v1 and written into its manifest: no handwriting, no rotated pages, no bank receipts or payment documents, no negative or bracketed amounts, one document per page.

## Build order
Each step is verifiable on its own and ends in a local commit.
1. **Scorer into the app**: port `score.mjs` to `src/lib/eval/score.ts`, port its checks to unit tests, switch the CLI to import it, remove the old file. Gate: CLI results unchanged on the saved raw replies (rescore must reproduce today's numbers).
2. **Test set v1 packaging**: write the manifest with hashes, commit the files under `public/testsets/`, add the immutability check to `npm run check`.
3. **Custom OpenAI-compatible provider** (base URL, optional key, model), so Qwen and other self-hosted models work in the app. Tested against the live Qwen endpoint.
4. **Runner and storage**: runner interface, usage capture, `evalRuns` store with its migration, pause and resume.
5. **Evaluation page**: pick, run, progress, results, history.
6. **Compare view.**
7. **Reports**: CSV first, then HTML, then Excel. Excel is a zip of XML; use a very small writer rather than a large dependency, and validate the output by opening it with an independent reader.
8. **My documents**: import and answer entry (reusing Label Studio components where it fits).
9. **Server mode (later, separate design)**: Node runner behind the same interface plus the `/extract` API. Open problem to solve then: the extraction engine renders PDFs in a browser today, so Node needs a renderer.

## Risks and open items
- **Browser limits for long runs**: a full v1 run is hundreds of requests and tens of minutes (Qwen about 30 s each). The tab must stay open; pause/resume and a clear "keep this tab open" notice are required. A wake lock is optional.
- **CORS**: OpenAI, Anthropic (with the browser header pi-ai sets), OpenRouter and Gemini accept browser calls. A self-hosted endpoint needs permissive CORS; Wei Jun says Qwen's does.
- **Cost of a full run** on hosted models is roughly $0.3 to $0.5 per model per set at today's prices; the page should show an estimate before starting.
- **App versus engine drift**: results depend on the app version (prompts, tools). Each run records the app version.
- **Excel correctness** can only be proven by opening real files; planned as a step-7 gate.
- **Score definitions** (what counts as correct, box tolerance, perspective-equivalent types) are part of the set's version, since they change the numbers. The scorer carries its own version string stored with every run.

## Step 8 as built: My documents
- Answers are not typed in a new form. A document the user approved in Review is the truth: its approved values become the expected answers (`src/lib/eval/fromBatch.ts`). Only fully approved batches qualify, so the model never grades itself. Statements split into entries are not supported yet.
- A private set (`src/lib/eval/privateSets.ts`, IndexedDB store `evalSets`, DB v6) holds the files and answers, has version 1 and a content hash, and cannot be edited: to change it, create another. It runs through the same runner and compare view; its manifest has `private: true`.
- No box answers exist for own documents, so the box hit rate is not scored for them.

