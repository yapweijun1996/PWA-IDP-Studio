# Design: server mode (Node service around the extraction engine)

Status: design only, no code. Written 2026-12-12 after the in-app Evaluation page (steps 1-8 of `DESIGN-EVAL-PAGE.md`).

## Decisions already made by the owner
| Topic | Decision |
|---|---|
| Who uses it | Only Wei Jun for now; "it just has to run". No multi-tenant. |
| What it is | A Node service that reuses the app's extraction engine and exposes it over HTTP, so other systems (ERP) can send a file and get the result. |
| Protection | API key in a header, plus a request queue. |
| Provider key | Normally held on the server; a caller may also send its own provider key for one request. |
| Deployment | Any host that runs Node (GCP, AWS, Cloudflare Tunnel from a Mac). |

## Architecture gate
Does this change system boundaries? Yes, once: the engine today runs only in the browser. Ownership after the change:
- **Engine** (`src/lib/extract.ts`, `windowed.ts`, `agent/*`, `validate.ts`, `contract/*`, `eval/*`): one copy, shared by the PWA and the server. No fork.
- **Server** (new `server/` folder): HTTP, auth, queue, a Node `PageSource`, result storage. It owns no extraction logic.
- **Single source of truth**: the batch envelope (`contract/types.ts`, schema 2.0.0) is the response body. No second result format.

Dependency direction: `server/` imports `src/lib` and `src/contract`; nothing in `src/` imports `server/`.

## What the engine needs from its environment (evidence, to be re-checked in the spike)
- Page rendering and text layer come through the `PageSource` interface (`src/lib/agent/pageSource.ts`: `render`, `textItems`, `release`, `dispose`). The engine already accepts an injected `pageSource` (the unit tests do this). The server provides a Node implementation (pdfjs-dist in Node plus a canvas backend, or a PDF rasteriser); this is the one real piece of new code.
- `windowed.ts` and `extract.ts` import `db.ts` (IndexedDB) and `agentConfig.ts` reads `localStorage`. With `pageSource`, `blob` and `agentConfig` supplied by the caller those paths are not taken, but the imports still load; the spike must show they load under Node (a thin shim, or moving the two lookups behind an option).
- `agent/tools.ts` (the barcode/QR tool) uses `createImageBitmap` and `document.createElement('canvas')` (line 29-31). The server either supplies an injected decoder (`ExtractOptions.decoder` exists for browser-free tests) or turns that tool off through `agentConfig.tools`; decide in the spike.
- Providers go through `@mariozechner/pi-ai`, which already runs in Node (the eval scripts use it). No CORS problem on the server side, which also lets the server call endpoints a browser cannot (the Qwen tunnel today answers no CORS preflight).

## API (v1)
| Call | Purpose |
|---|---|
| `POST /v1/extract` (multipart: `file`, optional `mode`, `profile`) | Enqueue. Returns `202 {job_id}`. |
| `GET /v1/jobs/{id}` | `queued`, `running` (with progress), `done`, `failed`, `cancelled`. `done` includes the batch envelope. |
| `DELETE /v1/jobs/{id}` | Cancel (uses the engine's abort signal). |
| `GET /v1/health` | Liveness and queue length, no auth. |
Auth: `Authorization: Bearer <server api key>`. Provider selection and model come from server config; a caller may override with `X-Provider`, `X-Provider-Key`, `X-Model` for one request. The caller's provider key is used for that job only and never stored or logged.

## Queue
In-process FIFO with a fixed concurrency (default 1, configurable), a maximum queue length (reject with 429 when full), a per-job timeout, and cancel. Jobs and results are kept on local disk (one JSON file per job plus the uploaded file) so a restart does not lose finished results; unfinished jobs are marked `failed: restarted`. No external queue or database until there is a second user.

## Security
- API key compared in constant time, from an environment variable, never in the repo. Provider keys come from the environment only.
- Uploads: size limit, PDF/PNG/JPEG/WebP only, page limit as in the app (`maxPages`).
- Secrets scrubbed from errors and logs (the eval scripts already do this).
- Results contain customer document data: stored on the server's disk only, deleted after a configurable retention (default 7 days).
- Self-hosted model endpoints are called from the server, so they do not need CORS.

## Build order
1. **Spike (half a day)**: run `runWindowedExtraction` in Node on one PDF with a Node `PageSource`; produce a batch and score it with the existing scorer. Gate: the 6-case baseline from the Evaluation page reproduces within noise.
2. **Runner plug-in for the Evaluation page**: the runner interface `(case) => {output, usage, ms}` already allows a server runner, so the same test set can score the server and the browser path against each other.
3. **HTTP + auth + queue + disk store**, with tests that use the engine's injectable stream function (no real provider calls).
4. **Packaging**: one `npm run server`, a Dockerfile, a short deploy note for a tunnel or a VM.

## Open questions for the owner (do not block step 1)
- Is the ERP caller on the same network as the server, or must the server be reachable from the internet (then HTTPS in front and rate limits matter more)?
- Should results be pushed back with a webhook, or is polling enough?
- Retention period for uploaded files and results.

## Risks
- The PDF rendering backend must produce pages close enough to the browser's that the model sees the same thing; the spike's baseline comparison is the test.
- Throughput: one concurrent job by default; a self-hosted Qwen allows one request at a time anyway.
