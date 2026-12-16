# Local Node SDK and callbacks

Use [idp.mjs](../public/sdk/idp.mjs) from Node.js 22 or later. It uses built-in Node APIs. The Playground's API Explorer also offers a download. The service listens on loopback port 8788 for Docker or 8787 for Node. Supply the service token in the calling process environment and keep provider keys on the server.

## Submit and read

This example makes a billable request using the fictional two-page [PrintForm invoice](../public/playground/complex/printform.pdf). Run from the repository root with the service running. Assign a fresh idempotency key per logical request and retain it for retries of the same file and settings.

```js
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createClient } from './public/sdk/idp.mjs';

const client = createClient({token: process.env.IDP_API_KEY, port: 8788});
const bytes = await readFile('public/playground/complex/printform.pdf');
const file = new File([bytes], 'printform.pdf', {type:'application/pdf'});
const {job_id} = await client.submit(file, {provider:'auto', idempotencyKey:randomUUID()});
const job = await client.wait(job_id);
if (job.status !== 'done') throw new Error(job.error ?? job.status);
console.log(job.batch.transactions.length, job.eligible_transaction_ids.length);
```

- `health()`, `capabilities()` and `list(offset)` read queue and service information.
- `submit(file, options)` accepts provider, model, mode, profile, layout, retries, budgetUsd, idempotencyKey and signal. Supplying a profile defaults to targeted mode. A JPEG can use OCR mode.
- `get(id)` reads once. `wait(id, {intervalMs, timeoutMs, signal})` returns on done, failed or cancelled. Aborting polling leaves the server job running. Use `cancel(id)` explicitly.
- `previewErp(id)` reads a preview. Only `sendErp(id, preview_id)` requests delivery to an enabled connector. Review the preview first. The standalone Docker configuration disables ERP delivery.
- HTTP errors expose a status and service error code. See the [OpenAPI definition](../public/api-docs/openapi.json).

## Automatic signed callbacks

Callbacks are disabled when both settings are empty. To test with the Node server, set the following in the private service environment. Supply only the same webhook secret to the [receiver example](../examples/webhook-receiver.mjs).

| Variable | Value |
| --- | --- |
| IDP_WEBHOOK_URL | `http://127.0.0.1:9090/events` on Node or `http://host.docker.internal:9090/events` inside Docker Desktop |
| IDP_WEBHOOK_SECRET | Independent random secret of at least 32 characters |

Start `node examples/webhook-receiver.mjs` on the host. Restart the configured service when idle. The URL requires an explicit port. It cannot contain credentials, a query or a fragment. The service declines redirects. Clients cannot set the callback URL per upload. Check local Docker Desktop host reachability before relying on callbacks.

The service POSTs JSON when a job finishes, fails or is cancelled. Its four fields are `event_id`, `job_id`, `event` and `status`. Event names are `job.done`, `job.failed` and `job.cancelled`. Fetch results separately using the authenticated client. A completed extraction can still require review.

Verify the exact raw bytes before parsing using `verifyWebhook(body, headers, secret)`. The signature header `X-IDP-Signature` is `sha256=` followed by the hex HMAC-SHA256 of the Unix timestamp in seconds, a period and the raw body. The SDK checks `X-IDP-Timestamp` against a five-minute window. Deduplicate by event ID before acting and respond with a 2xx code.

Delivery has a three-second timeout and up to three attempts with 0.5 and 1 second delays. GET job responses include the event ID, attempts and delivery state when configured. Pending notifications can resume after restart for the same endpoint while the job remains stored. A crash before saving the outcome may cause a duplicate. Failed delivery leaves extraction status unchanged. The example receiver deduplicates only in memory.

Run `npm run server:test` for the disposable local receiver and mock model tests. No real ERP or cloud provider is required.
