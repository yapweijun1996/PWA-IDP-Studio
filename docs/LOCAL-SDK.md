# Local SDKs and callbacks

Download a client in Playground → Code or copy the file below into a server-side project. All clients use the local REST service on 127.0.0.1, disable redirect following and require the service token. Keep real tokens outside the project. Use one stable key per logical submission.

| Runtime | Client | Options |
| --- | --- | --- |
| Python 3.10+ | [idp.py](../public/sdk/idp.py) | Keyword arguments, dictionaries for profile and layout |
| PHP 8.1+ with cURL and fileinfo | [Idp.php.txt](../public/sdk/Idp.php.txt) | Save as Idp.php outside the web root. Pass an associative array |
| Java 17+ | [Idp.java](../public/sdk/Idp.java) | String map with serialized profile and layout. Parse JSON responses with your application library |
| .NET 8+ | [Idp.cs](../public/sdk/Idp.cs) | String dictionary with serialized profile and layout. Responses use JsonElement |
| Node.js 22+ | [idp.mjs](../public/sdk/idp.mjs) | Options object with native profile and layout |

Each client covers health, capabilities, list, submit, get, cancel, retry, webhook redelivery, ERP preview and explicit ERP send. See [the OpenAPI contract](../public/api-docs/openapi.json). Upload options for the four additional runtimes are `provider`, `model`, `mode`, `profile`, `layout`, `retries` and `budget_usd`. Providing a profile defaults to targeted mode. The polling helpers return terminal states including failed and cancelled. Always inspect status and eligibility. Sending drafts requires a reviewed preview fingerprint. The Node client also includes the signature verification helper.

### Submission examples

These examples call the configured model and may incur charges. The [smoke test](../scripts/check-sdks.mjs) demonstrates polling and preview without paid calls.

```python
import os, uuid
from idp import Idp
api = Idp(os.environ["IDP_API_KEY"])
job = api.submit("invoice.pdf", str(uuid.uuid4()), provider="auto")
result = api.wait(job["job_id"])
```

```php
require 'Idp.php';
$api = new Idp(getenv('IDP_API_KEY'));
$job = $api->submit('invoice.pdf', bin2hex(random_bytes(16)), ['provider'=>'auto']);
$result = $api->wait($job['job_id']);
```

```java
var api = new Idp(System.getenv("IDP_API_KEY"), 8788);
String json = api.submit(java.nio.file.Path.of("invoice.pdf"),
    java.util.UUID.randomUUID().toString(), java.util.Map.of("provider","auto"));
```

```csharp
using var api = new Idp(Environment.GetEnvironmentVariable("IDP_API_KEY")!);
var job = await api.Submit("invoice.pdf", Guid.NewGuid().ToString(), new() { ["provider"]="auto" });
var result = await api.Wait(job.GetProperty("job_id").GetString()!, TimeSpan.FromSeconds(310));
```

Run `docker compose --profile test build verify` followed by `npm run test:sdks`. Python, PHP and Java run on the host. C# uses the .NET 8 SDK container sharing an isolated loopback with the test server. No port is published. Use `npm run test:sdks -- --host-only` to omit Docker and C#.

## Node client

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
