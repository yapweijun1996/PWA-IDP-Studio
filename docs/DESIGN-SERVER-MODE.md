# Local extraction API and ERP integration

**Local preview, 2026-12-14.** This service targets one trusted integration on the same machine. The process binds to loopback and supports an optional REST draft endpoint. It has no webhook or automatic posting. The [task list](../task.md) records verification and remaining deployment decisions.

## Integration boundary

An ERP can submit a file, disconnect and retrieve its result later. No PWA tab, browser session or local browser database is required.
The PWA continues to work without this service. Both entry points belong to the same project.

```text
Operator → PWA in browser → shared engine → review against original → export
ERP      → HTTP job queue → shared engine → stored Batch → ERP retrieves result
```

The server owns extraction and result delivery. A local operator can open **More tools → Backend jobs** to monitor, cancel and inspect jobs or confirm a draft transfer. The caller and ERP still own review of exceptions, supplier and item matching, accounting approval and posting. Reading a job leaves the browser library and review history unchanged.

## Original service decisions
| Topic | Decision |
|---|---|
| Who uses it | One operator and a trusted integration. |
| What it is | A Node service that reuses the app's extraction engine and exposes it over HTTP, so other systems (ERP) can send a file and get the result. |
| Protection | API key in a header, plus a request queue. |
| Provider key | Normally held on the server; a caller may also send its own provider key for one request. |
| Deployment | Local Node process for this preview. Remote access requires a separate deployment review. |

## Architecture gate
The application and HTTP service share one extraction path.
- **Engine** ([windowed extraction](../src/lib/windowed.ts), [extraction](../src/lib/extract.ts), [rules](../src/contract/rules.ts) and [validation](../src/contract/validate.ts)): one implementation shared by the PWA and server.
- **Server** (`server/`): HTTP, auth, queue, a Node `PageSource`, result storage. It owns no extraction logic.
- **Result contract**: the job carries the existing [Batch](../src/contract/types.ts) (schema 2.0.0). Keep job metadata outside it. The PWA's Clean and Grouped exports are views of a single transaction.

Dependency direction: `server/` imports `src/lib` and `src/contract`; nothing in `src/` imports `server/`.

## Start and test

Use Node with native Fetch and File support and the dependencies installed by `npm ci`. The local checks used Node 23.10.0. Set `IDP_API_KEY` to a strong independent service token via the host secret manager. Set `IDP_PROVIDER_KEY` for the selected provider, or pass a one-job credential in `X-Provider-Key`. Never put keys in the PWA bundle, command arguments or the repository.

```sh
npm run server:test
npm run server
```

`server:build` bundles the shared TypeScript entry point to the ignored `server/.build` directory. The HTTP process uses the resulting module without Vite, IndexedDB or a PWA tab. [Configuration](../server/config.mjs) reads named settings from the root `.env` with process environment variables taking precedence. See the [blank template](../.env.example). Restrict the file to its owner and restart the service after changes. Never use a Vite client prefix for secrets. The PWA never starts the service and the two provider keys stay on the server.

| Environment variable | Default | Scope |
| --- | --- | --- |
| IDP_API_KEY | required | Bearer credential for this service |
| IDP_PROVIDER, IDP_MODEL | openai, application default | A provider ID and optional model override |
| OPENAI_API_KEY, ANTHROPIC_API_KEY | unset | Independent provider credentials |
| OPENAI_MODEL, ANTHROPIC_MODEL | application defaults | Optional per-provider overrides |
| IDP_PROVIDER_KEY | unset | Overrides the configured default provider's key. IDP_MODEL has the same priority for the model. |
| IDP_ADMIN_ORIGIN | unset | Optional additional exact trusted browser origin for job management |
| IDP_ERP_URL, IDP_ERP_TOKEN | unset | Full draft creation URL and separate bearer credential. Without both, only previews are available. |
| IDP_ERP_MAPPING | unset | JSON file overriding default field names, relative to the process working directory or absolute |
| IDP_BASE_URL | unset | Operator-defined custom endpoint only |
| IDP_PORT | 8787 | IPv4 loopback |
| IDP_STORE | ~/.idp-studio/jobs | Private, single-process result directory outside the web root |
| IDP_CONCURRENCY, IDP_QUEUE | 1, 10 | Running and waiting jobs |
| IDP_MAX_PAGES | 100 | Reject oversized PDFs before model processing, maximum 500 |
| IDP_TIMEOUT_SECONDS | 300 | Per running job, using cooperative abort |
| IDP_RETENTION_HOURS | 168 | Time after completion, cancellation or failure |

## HTTP API

| Request | Response |
| --- | --- |
| GET /v1/health | Public local liveness and running/queued counts |
| POST /v1/extract | Multipart `file`, optional `mode=auto` or `mode=targeted` with a JSON `profile` object. Returns 202 and `job_id`. |
| GET /v1/jobs?offset=0 | Newest 50 summaries from the requested offset, running and queued counts, and total retained jobs |
| GET /v1/jobs/{id}/erp | Exact pending draft payloads, destination, sent and excluded IDs, and preview fingerprint |
| POST /v1/jobs/{id}/erp | Confirm pending drafts with a quoted preview fingerprint in If-Match |
| GET /v1/jobs/{id} | Status, available progress, sanitized failure code or completed Batch and `eligible_transaction_ids` |
| DELETE /v1/jobs/{id} | Request cancellation. Terminal results are unchanged. |

Except for health, send the service token using the Authorization Bearer scheme. The service supports PDF, PNG, JPEG and WebP, one file up to 10 MiB, with matching MIME type and signature. Optional `X-Provider`, `X-Provider-Key` and `X-Model` apply to the current job. A different hosted provider requires its own credential. The request cannot override the custom base URL. Targeted mode accepts one validated extraction template with `name`, `fields` and `rowFields`. See the [template contract](../src/lib/agent/contract.ts).

For example, a Node client with the service key in its environment can submit a sample and poll. A configured live provider receives the file and may charge for processing. Use the offline tests above for simulated processing.

```js
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
const base = 'http://127.0.0.1:8787/v1/';
const headers = { Authorization: 'Bearer ' + process.env.IDP_API_KEY };
const body = new FormData();
body.set('file', new Blob([await readFile('src/ui/demo/INV-1048.pdf')], { type: 'application/pdf' }), 'invoice.pdf');
const response = await fetch(base + 'extract', {
  method: 'POST', headers: { ...headers, 'Idempotency-Key': 'demo-order-2084-invoice-1048' }, body
});
if (!response.ok) throw new Error('Submission failed ' + response.status);
const { job_id } = await response.json();
let job;
do {
  await pause(1000);
  const poll = await fetch(base + 'jobs/' + job_id, { headers });
  if (!poll.ok) throw new Error('Polling failed ' + poll.status);
  job = await poll.json();
} while (['queued', 'running'].includes(job.status));
console.log(job.status, job.eligible_transaction_ids?.length);
```

Use a stable, opaque `Idempotency-Key` for retries. For the retention period the same filename, bytes, provider, model and profile with that key return the existing job ID. Changing the work while reusing a key returns 409. Use a new key for an intentional rerun. Invalid submissions return 400, missing authentication 401, an unknown or expired job 404, excessive size 413, unsupported format 415 and saturation 429. Back off before retrying saturation.

### How an ERP should consume a result

1. Submit the document once and associate the returned job ID with the source record. Poll that ID while queued or running.
2. Treat a failed or cancelled job as an execution outcome. Report the reason to the caller and keep it separate from invoice validation issues.
3. For a completed job, return the full batch including any issues. Recompute batch validity and eligible transaction IDs using the shared validator before returning the result. Stored validation flags are advisory.
4. Route blocked transactions to review. For eligible transactions the ERP can map the extracted fields and rows to a draft, subject to its own checks. Repeated reads of a job must not create duplicate drafts.

For example, an invoice with a totals mismatch can finish extraction (`done`) and still carry an open `TOTALS_MISMATCH` issue. The affected transaction must be excluded from export eligibility. The caller can show the discrepancy without treating it as a server failure.

The [example consumer](../server/erp.mjs) accepts a completed response and an ERP-owned draft upsert function. The ERP must enforce uniqueness of the external ID (job ID and transaction ID) and its own business-level duplicate checks across jobs. The example returns a review list for ineligible or non-purchase transactions. It never posts or writes to an external system on its own.

## Local job management

In the PWA open `#/jobs` and enter the separate service token and loopback port. The page keeps this token in memory until disconnect or navigation. It polls while jobs are active. Refresh to discover new submissions when idle. Select a job for status, extracted fields, open issues and eligibility. Cancellation requires confirmation. The server allows browser management requests from `http://localhost:5173`, `http://127.0.0.1:5173` and the optional trusted origin. Preflight requests carry no job data. Only a trusted operator should have this token, which also permits new extraction jobs and configured ERP transfers.

## REST draft connector

1. Provide a dedicated **draft-only** POST URL in `IDP_ERP_URL` and a limited bearer token in `IDP_ERP_TOKEN`. Require HTTPS except for a loopback simulator. Credentials in URLs, query parameters and redirects are rejected. Confirm the receiver's contract before enabling transfers.
2. Review [the allowed fields](../server/erp.mapping.json). Optional overrides rename header and line properties. For example, the following file uses the receiving system's names for four fields. Unspecified names retain their defaults. Absent values are omitted and decimal strings stay strings. Unknown sources, duplicate destinations in a section and invalid names prevent startup.

```json
{
  "header": { "external_id": "sourceId", "invoice_no": "invoiceNumber", "line_items": "items" },
  "line": { "unit_price": "rate" }
}
```

3. Read `GET /v1/jobs/{id}/erp` for a completed job. Verify the destination and each mapped payload. Only eligible purchase invoices are included. Other transactions appear in `review`. The preview also works with no ERP configuration. The local three-way comparison is a separate review aid.
4. Confirm the exact preview in the dashboard or POST to the same path with `If-Match: "<preview_id>"`. The [connector](../server/connector.mjs) recomputes eligibility and intent, rejects a stale preview with 412 and serializes dispatch per job. It sends one JSON object per pending draft to the configured URL with bearer authentication and a stable `Idempotency-Key` derived from the external ID. The ERP must enforce uniqueness and return a 2xx JSON receipt like `{"external_id":"job-id/transaction-id","status":"draft"}`. The response uses this fixed schema even if the request field names are remapped.
5. A timeout, unexpected response or missing receipt stops the sequence with 502. Check the receiving system, request a fresh preview and retry only pending drafts. An unconfirmed request may have arrived. The server records attempts and acknowledged IDs with the job, skips confirmed drafts across restarts and locks transfers when the destination or payload changes after an attempt. The ERP must handle uncertain delivery, enforce business-level duplicate checks across jobs and retain its own records after local expiration.

## Execution and storage

The [Node runner](../server/runner.mjs) supplies PDF.js, local font resources and a native canvas to the same manifest, crop, rendering, text and extraction logic as the browser. Barcode scanning is disabled on Node. There is no result delivery over the PWA's browser storage.

The in-process FIFO keeps original bytes and credentials in memory only. Each job creates a metadata file before acceptance. Closed client connections do not cancel work. Finished results use atomic file replacement and remain available across restarts. Interrupted jobs become failed with `restarted` because their inputs and credentials are gone. Deadline and cancellation signal the engine and retain the concurrency slot until it exits. Errors expose short codes. A fresh validation and eligibility calculation runs before returning a stored result.

The private directory holds plaintext business data. Terminal records expire on read, submission, startup or the one-minute cleanup tick. Use a protected local volume with one process per directory. Review retention, resource isolation for untrusted files, transport security, rate limiting, tenant access and backup policy before exposing any service beyond loopback.

## Verification and remaining work

Run `npm run server:test` for HTTP lifecycle and mock ERP checks and `npm run e2e -- --only=server-parity` for the browser comparison. The latter compares two deterministic replies on one invoice. It does not measure model accuracy or prove equal PDF fidelity across a full evaluation corpus. The optional `npm run server:live` uses both real provider keys, processes the fictional invoice PDF through an isolated API, checks header values, line count, export eligibility and credential absence in results, and removes its temporary store. Provider charges may apply. The loopback ERP tests use synthetic data. Verification against a real ERP instance, a representative provider benchmark, server-backed Evaluation runner, release packaging and public network deployment remain separate work.
