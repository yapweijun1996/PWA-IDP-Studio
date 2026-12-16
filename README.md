# IDP Studio

IDP Studio turns business documents into structured data that people can check against the original and other systems can process.
One project provides an independent browser workspace and a local Node API. Both use the same extraction engine and Batch contract.

| Entry point | Who uses it | How it works |
| --- | --- | --- |
| [Standalone PWA](docs/PRODUCT-DESIGN.md) · available | Staff reviewing invoices, orders and delivery notes | Upload a PDF or image, check the extracted fields and totals, correct exceptions and export JSON. The browser runs the workflow without an IDP server. |
| [Background API](docs/DESIGN-SERVER-MODE.md) · local preview | ERP and other applications | Submit a file, keep the job ID and retrieve the structured result and issues later. Processing runs independently of an open browser. |

Both paths are designed to share extraction, validation and the [Batch contract](src/contract/types.ts).
The receiving system owns business decisions such as supplier matching, duplicate checks and posting an invoice.

## Try a demo without an API key

On your first visit, choose **Explore sample workspace** (`#/demo/workspace`) or open any one of the three samples. Preview the original PDF, switch between the samples, then choose **Proceed** to start the exercise. Only then does the app prepare the simulated results and show the review queue, highlights and checks. Starting once unlocks the demo workspace until exit or reload. The PDFs belong to the same order, PO-2084. Open Documents (`#/demo/documents`) to see all three or Review Queue (`#/demo/review`) for samples awaiting approval. The fictional PDFs and simulated extractions are bundled locally. No AI provider is contacted for these exercises.

| Document | Route | Values to check |
| --- | --- | --- |
| [Invoice](src/ui/demo/INV-1048.pdf) | `#/demo` | Save the date as `2026-10-26`. The exercise deliberately supplies 120.00 while the PDF and rows show SGD 100.00. Correct the simulated total. |
| [Purchase order](src/ui/demo/PO-2084.pdf) | `#/demo/purchase-order` | Confirm the currency code `SGD` and the first unit price of 40.00. |
| [Delivery order](src/ui/demo/DO-3092.pdf) | `#/demo/delivery-order` | Fill in Rivermark Co. and confirm delivery of two desk lamps. |

1. Compare each highlighted field or row with the original. Choose **Use** or **Edit manually**, check the reason and save.
2. Finish both checks to unlock **Approve** and JSON export. The guided demo includes a line-item check even when the production rule is non-blocking.
3. Open **Three-way match** (`#/demo/match`) before and after review. Five comparison rows need attention initially. The sixth issue, invoice date formatting, only affects individual review.
4. Switch samples in the workspace to revisit saved corrections. The reset action restarts the current sample. Leaving demo mode or reloading discards all sample progress.

The demo has its own library and queue. It never changes saved batches. Downloads use a `demo-` filename prefix and remain on disk.

### Practice split deliveries and invoices

Open **Try split deliveries and invoices** (`#/demo/split`) from the sample workspace or Three-way match. Order PO-4021 covers ten lamps. Include DO-32 to complete the 4 + 6 deliveries, then INV-52 to complete the 5 + 5 invoices. Simulate a price error to see how a two-dollar unit increase changes the total by SGD 10. Restoring the price reconciles the order. This independent exercise resets when you leave it.

## Find the prepared benchmarks

Open [Benchmarks](https://yapweijun1996.github.io/PWA-IDP-Studio/#/benchmarks) from Home or the sidebar. The default comparison covers 96 PrintForm PDFs and four synthetic ImageGen images per model. Pick a test document to compare just that file. **Sample benchmark** shows three complex forms and **My history** uses this browser's summaries. Browsing saved scores is free and runs no model. Reference accuracy measures checked answers only. Recorded time and estimated price depend on the test workload.

To prepare a new run, choose **Open batch tests → Load 100 stress tests**. Configure a provider first. Leaving the batch for Settings can currently clear the selection. Running a batch sends files to the configured provider and may incur charges. See the [first-use E2E review](docs/qa/2026-12-16/first-use/README.md).

## Developer Playground

Open **More tools → Developer Playground** (`#/playground`) to try a PDF or image without adding it to Documents. Choose **Browser** to use the provider from Settings. Choose **Local server** to use OpenAI or Anthropic configured in the server's private environment.

For the local path, start the [Docker service](#standalone-docker-service) on port 8788 or run `npm run server` on port 8787. Enter only the separate service credential `IDP_API_KEY` and port in the connection form. This tab shares the connection with Backend jobs until disconnect, reload or clearing local data. No provider keys are copied into the PWA. Server jobs retain results under the server's retention policy. Local mode supports single extraction, page OCR, comparison, batch tests and page layouts. The inspector shows a redacted request summary and job response in this mode.

### First run

1. Choose **Try sample with answers** to see a PDF next to its reference values. **Build from sample** creates an editable draft from those keys. You can also open a PDF or photo of your own. Preview and template design do not call a model.
2. Leave **Auto · detect fields** selected and choose **Run extraction** with a configured provider. This sends the document and may incur charges.
3. Open **Results → Edit detected schema** to start an editable draft for the selected document type. It collects fields and row columns across transactions of that type and groups totals separately. No second model call is needed. Check any skipped names, edit the draft and choose **Save a copy** to keep it. Rerunning with the draft is a separate extraction.
4. For a keyless example open **Accuracy → Try two sample errors**. For business data choose a verified JSON file and a result JSON file up to 5 MB each, or reuse the current extraction. This comparison stays in the browser and does not update routing scores. It compares the supplied values and array sizes in order. Missing values, differences and transaction counts are shown separately. The optional report includes field values and should be treated as private.

Auto asks for labeled values and repeating columns even on forms outside the built-in document types. Those forms use `unknown`. **Results → Data** groups distinct tables by the model's `table_name` and collects columns across sparse rows. The JSON keeps one ordered `line_items` array with row-level table names for multiple tables. The template editor uses a shared set of up to 30 unique field and column keys. Check missing columns, repeated headings and inferred types against the original. Unreadable labels or inconsistent table names can lead to incomplete or merged tables.

### Visual schema builder

Choose **Build a schema** to start without a document or **Edit invoice example** to customize the 28-field preset. Select document info, line items or totals. **Choose fields** opens a searchable checklist. **Add field** creates your own key, label, type, format hint and required flag. Select an existing field to change groups or remove it. Reorder with the arrows or drag. A template supports 30 keys in total.

**Preview JSON structure** shows type names in place of values. The normal output has a header and one `line_items` array. **Each row is a transaction** creates a header transaction followed by row entries. **Download template** exports an editable copy. **Saved templates and import → Import template** accepts one exported template or one API `profile.json` up to 1 MB. The import starts as an unsaved draft. Review and save a copy to keep it.

For an OCR and grouping check, open **Batch tests → Load ImageGen samples** with Auto selected. Review the [benchmark results and limitations](docs/PLAYGROUND-BENCHMARK.md) before running the four files.

**Load complex forms** tests a [two-page PrintForm invoice](public/playground/complex/printform.pdf), an invoice photo and a bilingual delivery order with separate ordered and delivered quantities. Open the [self-contained PrintForm template](examples/printform/purchase-invoice.html) offline or inspect the [test results](docs/PLAYGROUND-BENCHMARK.md).

### Model dashboard

Open **Dashboard** to compare accuracy, mean seconds per file and estimated USD per priced file. Switch between the fixed complex-form benchmark and the latest 30 local model summaries. Filter local runs by test type and download aggregate metrics. Accuracy uses matching reference checks divided by total checks. Files without answers do not contribute to that ratio. Failed attempts and transaction count mismatches are reported separately. Time includes failed attempts. Missing prices are excluded from the price denominator.

### Workflow Builder

Select **Workflow** in the Playground. Configure the four steps in any order. Processing follows the fixed order below.

1. **Extract** uses one file and the same model, template and page grouping as **Single file**. Use **Edit fields and page groups** to change them, then return to **Workflow**. **Run workflow** can incur model charges.
2. **Validate** checks page completion, batch validity and every transaction's export eligibility. Optional checks require rows on each transaction or reject any open issue. A single failure holds the file.
3. **Transform** selects grouped data, raw transaction data or an ERP mapping for purchase invoices. Mapping projects only selected fields and applies to every invoice. Changing checks or output rules reuses the result locally.
4. **Output** downloads a JSON array in transaction order. This path never contacts an ERP.

In **Transform**, choose **Open workflow canvas** to convert the current rules into a graph. Connect the validated entry and each Yes or No port to any condition or output. Drag a condition by its handle or focus the handle and use arrow keys. Dashed lines mean No. Output shows each transaction's path. Save a valid graph as a version 3 workflow. Discarding the canvas restores the previous ordered rules. Extraction and validation always run before routing.

In **Transform**, add up to 12 ordered branches. Match the document type, presence or absence of rows, or shipping and discount fields. Drag a branch or use the up and down controls to change priority. Each eligible transaction takes its first matching branch or the fallback output. For example, place an adjustment hold before purchase invoice mapping and keep grouped output for all other types. **Output** lists the route for each transaction. One hold or mapping error blocks the complete download. Version 2 workflows retain branch order and version 1 imports use an empty branch list.

**Reuse workflow** saves and imports a versioned JSON file with the template, validation switches, output structure and mapping. Source files, model settings, page divisions, results and credentials stay out of the recipe. Inspect template labels and region hints before sharing. Import replaces the template and clears the current result without running a model.

### API Explorer

See the [read-only Swagger UI](https://yapweijun1996.github.io/PWA-IDP-Studio/api-docs/index.html) or download the [OpenAPI 3.0.3 definition](public/api-docs/openapi.json). Both links are also available in API Explorer. For local development open [the Vite reference](http://127.0.0.1:5173/PWA-IDP-Studio/api-docs/index.html). The reference uses bundled assets, has no external validator and disables request submission. Use the local sandbox for testing.

Open **API Explorer** directly or choose **Code** after configuring an extraction. Select Node on port 8787 or Docker on 8788. A connected session uses its active port. The explorer generates REST, cURL, Python and JavaScript for extraction, health, capabilities and job lookup. **Generate code** in the API sandbox opens examples for the selected endpoint. Apply POST edits first. The health check needs no credential. Other scripts read `IDP_API_KEY` from the shell. For job lookup set `IDP_JOB_ID` to the returned UUID. The explorer never embeds the connected token or the last job ID. Copying a script does not send a request.

**Batch tests → Load 100 stress tests** loads 96 fictional PrintForm.js PDFs and four ImageGen photos locally. Review model selection and budget before starting a paid batch. **Dashboard → 100 forms** opens the [recorded scores](docs/PLAYGROUND-BENCHMARK.md#stress-suite) without making model calls.

The [Node, Python, PHP, Java and C# SDK guide](docs/LOCAL-SDK.md) covers all ten operations, polling and signed local callbacks. Notifications are optional and contain job status without document contents.

### API sandbox

Choose **Local server**, connect and open **API** (or **Open API sandbox** before choosing a file). Inspect health, model capabilities or a job by UUID with a GET request. Choose **POST /v1/extract** to preview the current file metadata, field selection, page layout, routing and policy. Select a configured provider and edit **Request body** as JSON. Use `mode` (auto or targeted), `retries` (0–2), optional `budget_usd`, optional `layout` and a `profile` for targeted mode. **Format JSON** and **Reset request** work locally. **Apply changes** updates the Playground controls without sending a file. Check the resulting provider, budget and layout before sending. The client creates multipart form data and attaches the original file and a fresh idempotency key. **Send extraction request** submits the file once, polls the job and makes its result available under Results. A new submission can cost money. The sandbox uses the connected loopback service and does not offer ERP writes. Request and response previews can include document data. Displayed payloads are redacted and capped at 128,000 characters.

Use **Save favorite** after applying edits. Open **Saved requests** to load a favorite or one of the last 20 sandbox sends. Loading only fills in settings. Check the current file and click Send to run a new request. A job lookup needs its ID again. A POST needs the same model, a matching template when used, and compatible pages and budget. Load the original template first if it was unsaved.

This browser stores up to 20 distinct favorites and 20 recent sends, including the endpoint, provider, settings, split positions and fingerprints of the model and template. It excludes files, file names, raw bodies, responses, job IDs and credentials. **Remove** deletes an entry. Clearing local data removes both lists.

### Model selection

**Auto** in Local server mode uses the recent scores in this browser. For each document type it compares configured models after each has at least two successfully extracted, scored files. The highest share of correct checks wins. For ties, unknown types or insufficient history, it uses the lowest estimated call reserve and then the server default. Select a provider to override this decision. The generated client pins the displayed model. Direct REST auto selection uses the server price order. A retry stays with that provider. The retry allowance covers all model calls of a job. Set an optional estimated USD budget per file and model, including retries. Comparing two providers consumes two separate budgets. See [server policy](docs/DESIGN-SERVER-MODE.md#model-selection-and-job-budgets) for limits.

1. Drop one file. Preview and PDF text layer inspection run locally. Use **Text / OCR** for an optional vision transcription of the current full page. That action sends all regions of the displayed page to the selected provider.
2. Keep Auto, choose a template, or edit the invoice example. Drag within a group or use the arrows to reorder fields. Select a field to edit its group, JSON key, label, type, domain hint and required flag. **Save a copy** keeps a reusable template without changing the original. Use **Each row is a transaction** for statement entries.
3. Automatic splitting detects documents across pages. **Manual split** starts with the entire file as one document. Mark any additional starting pages, or choose **Split this page** for stacked or side-by-side documents. Adjust each divider before extraction. Page 2, part 1 appears as `2.1`. All parts count towards the page limit.
4. **Run extraction** sends pages to the selected provider and may incur charges. Inspect the data, grouped or flat JSON and validation issues under Results. Choose a transaction to jump to its source. Download is limited to eligible transactions.
5. In Browser mode **API** shows sanitized SDK requests, model text or tool arguments before field normalization, and response metadata. The inspector keeps up to 30 calls in memory. A new extraction starts a fresh log. Removing the file or leaving the page clears the file, OCR text and results. No ERP job is created.
6. With a template selected, choose **Locate a field** above the original. Drag a rectangle or enter top, left, bottom and right as integers from 0 to 1000. The box guides the model. The whole page or split region is still sent. Save a copy to reuse the location.
7. Choose **Try sample with answers** to load a fictional invoice locally. For your own file, **Compare** accepts optional expected JSON exported in flat or grouped form. Use an array for multiple transactions, in the same order as the document. **Run both models** sends the input to two configured providers in sequence. Compare values, reference checks, elapsed seconds, calls, tokens and estimated cost. Both services may charge. Answers stay local.
8. **Code** generates a REST outline and cURL, Python and JavaScript clients for the local API. Start `npm run server` and export the server's `IDP_API_KEY` in your shell. Put the input file under the example name in the working directory and download `profile.json` for a template. Run the copied script there to submit and poll a job. The server uses its own model credentials and stores jobs. With manual splits enabled, also download `layout.json` beside the script. The [API](docs/DESIGN-SERVER-MODE.md#manual-page-layout) returns a source map for the virtual pages.

### ERP mapping preview

Choose **Results → ERP** to rename header fields and line columns and apply a conversion. Compare the source and converted example side by side. Select **Line items** and switch example rows to check multiple values. Use **Show all fields** for absent defaults. Optional and custom fields start excluded unless already mapped. Select a field and enable **Include this field** to add it. The payload preview updates while you edit. **Save mapping version** keeps up to 20 mappings in this browser. Pick a prior version to preview it and **Restore mapping as new version** to append a revision. New previews start with the latest saved mapping. **Reset mapping** loads the current server or built-in defaults into the editor. Saving and restoring affect local previews only. Download `erp.mapping.json`, set `IDP_ERP_MAPPING` to its path and restart the service to activate the rules. Previewing a transaction never sends it. Only eligible purchase invoices can be sent, through the existing explicit draft confirmation in Backend jobs.

### Batch tests and history

Choose **Load split tests** for three multi-invoice PDFs. Use Auto without manual overrides to score [page grouping](docs/PLAYGROUND-BENCHMARK.md#automatic-page-grouping--2026-12-16). The report checks the exact page groups per file and the split or continue decision between every pair of adjacent pages. It also reports field checks and transaction counts separately. A manual plan disables automatic boundary scoring for that file.

Select **Batch tests** in the Playground. Load three fictional PDFs, three synthetic scans or three supplier layouts with reference answers or select your own documents and optional answers together. Use unique filenames, for example `order.pdf`, `order.json` and `receipt.png`. A reference is a flat or grouped object for one transaction, or an ordered array of objects. A JSON file without a matching document stops preparation. The reference limit is 1 MB per file.

**Batch budget (USD)** optionally caps estimated spending across the current sequential run in either processing mode. Each job uses the smaller of the remaining batch budget and any applicable job limit. A call requires a full reserve, even if previous calls were cheaper. Each new Run starts a new budget. No other tab, batch or job shares it.

Under **Split documents**, pick a file and keep automatic grouping or enable **Manual split**. Mark the first page of each new document or divide a single sheet horizontally or vertically. Move the divider with its slider. Page 2 part 1 appears as `2.1`. The file list retains each plan separately until replaced or cleared. Switching off manual splitting clears that file’s plan. Changing a plan clears the previous report.

**Run batch** sends each document sequentially using its page plan, displayed provider and the template from **Single file**. Reference answers stay local. Select a file after extraction to see transaction references and jump to the source pages. A document can contain more than one transaction. The local report counts checks across all supplied answers, shows missed fields and flags unexpected transaction counts separately. Failed reads count as misses for their supplied checks. Files without answers stay unscored. Cancel to keep completed results. Download the JSON report before leaving the page.

**History** groups known estimated costs, file counts and provider calls by model. Reports flag files with incomplete prices or usage. Standalone OCR, unrelated jobs and in-flight cancelled files are excluded. History keeps the latest 30 model summaries in this browser, excluding file names, originals and extracted values. Delete individual summaries or export them as JSON. For custom templates, use **Save new version** and select an earlier version to review it. **Restore as new version** creates a fresh revision. **Save a copy** creates an independent template. Each custom template retains up to 20 revisions. Deleting a template also deletes its revisions.

## Choose an extraction model in the PWA

1. In **Settings → Connection**, choose OpenAI, Anthropic, Gemini or OpenRouter and enter the corresponding API key. After a short pause the browser requests the model list from that provider. This sends the key in a header without uploading any pages. Use **Refresh models** to check an existing key or retry. Saving settings persists the choice in this browser.
2. The automatic selection compares estimated USD for 4,000 input and 1,000 output tokens. It ranks eligible vision models returned by the provider using the project's price table, bundled pi-ai metadata or the OpenRouter response. Rates may be stale. Actual document sizes, caching, reasoning and image charges can change the ranking. Models without verified rates stay out of automatic selection. Choose another model or enter an ID manually to override. A refresh preserves manual choices.
3. For local inference, choose **LM Studio**. Start its local server, allow browser access for the PWA and use a vision model that supports tools. The PWA connects to `127.0.0.1` on port `1234` by default. The optional LM Studio token is separate from cloud credentials and clears when editing the port. The [native model list](https://lmstudio.ai/docs/developer/rest/list) identifies available models and loaded instances. Loaded vision models with tool support take priority. Extraction uses the selected ID at `/v1/chat/completions`. Generic OpenAI-compatible URLs remain under **Custom**.
4. Set the loaded context length in LM Studio and refresh the list. **Context budget** can lower the application's working limit. The PWA caps it at the reported loaded context and model maximum when known, with an 8,192-token fallback when no loaded length or budget is available. This setting does not reload a model. The app reserves at most one third of the context for output, capped at 8,192 tokens and any known output limit. Small windows reduce pages per request and tool images. These heuristics cannot guarantee a dense page will fit. Increase the loaded context if needed.

The extraction pipeline keeps overlapping windows for page grouping, processes long documents in smaller chunks and preserves each row's source page. It does not summarize source evidence or enable automatic conversation compaction. Demo PDFs never need a provider. These settings apply to browser extraction. The separate local API has its own configuration.

**Context & paging** shows the current page range, grouping or extraction phase, output limit and peak tokens in one call against the working context budget. Input includes separately reported cache reads and writes. Totals accumulate across calls and can exceed a single context window. A dash means there is no measured usage. Check the number of measured calls before comparing totals. In the regular workspace open **Settings → Extraction history** for the last page range and counters. Browser Playground trials show the most recent file and model in the current test. Server jobs have no browser token monitor.

## Test a custom invoice in the PWA

1. Configure a provider in **Settings**. The PWA uses its own browser settings. The local API keeps its server keys separate.
2. Open **Templates → Use invoice example**. This creates an editable copy of the [Developer invoice template](examples/developer-invoice.json) and selects it for the next upload. If it already exists, select it from the library. Edit labels, field types, required flags and sections there. A template can define up to 30 fields and columns combined.
3. Upload a PDF, PNG, JPEG or WebP on Home. Check page boundaries in multi-document PDFs. Keep **Each row is a transaction** off for invoices. Enable it for statement entries that need their own transactions. Page segmentation cannot reliably separate two invoices printed on the same page.
4. Open **JSON → Grouped** for a transaction. Inspect the 11 document fields (including dates and addresses), 12 repeating row columns (including SKU, price, discount and tax) and five footer amounts. **Clean** keeps the flat transaction format. **Full evidence** shows the stored batch with source references, review history and issues. The regular workspace exports stored evidence. For model calls and page transcription, use the Developer Playground. Resolve blocking issues before download.

Run `npm run test:invoices` for the [local regression suite](docs/E2E.md). It uses synthetic documents and mock provider responses.

## Reconcile invoice adjustments

For a saved Auto invoice with a mismatch, compare the original against the amounts under **Footer**. If printed shipping or a discount is absent, select **Add missing charges**, enter only the printed amounts, then **Save and recheck**. A discount such as `(10.00)` is deducted once. This local correction preserves the printed total, records the change and makes no provider request. If the quantity and price calculation disagrees with the printed subtotal, check the source document before approval. See [the calculation rules](docs/DATA-MODEL.md).

## Compare saved documents

Open **Three-way match** (`#/match`) and select one purchase order, a delivery order and a purchase invoice. When more than one delivery or invoice is available, select a primary document and check additional documents in the same group. Changing the primary clears the extra selections for that group. The [comparison](src/contract/match.ts) checks order reference, parties, quantities and applicable currency, prices and amounts. It pairs lines by description after normalizing case and whitespace. Missing values, invalid numbers and duplicate descriptions require review. Codes and units are compared when present in at least two records.

This read-only check sums quantities across deliveries and invoices and adds invoiced line amounts and totals using exact decimals. Individual unit prices and order references must agree. Missing or repeated delivery or invoice numbers in a multi-document group require review. Multiple occurrences of an item within a single document are ambiguous. Approval and ERP posting are separate decisions. A clean comparison still requires separate document review.

## Customize the workspace

The pinned header switches between English and Simplified Chinese and toggles light and dark appearance. Settings → Display also offers system appearance and blue, teal or violet accents. Display choices are local to the browser. Daily navigation, guided review, comparison and the main controls in More tools are bilingual. Some specialist screens, diagnostic messages and technical field names remain in English.

Find templates, labeling, validation, JSON inspection, evaluation and backend jobs under **More tools**. **Settings → Connection → Extraction history** keeps the existing `#/ai-agents` URL for troubleshooting and advanced controls.

Under **More tools → Backend jobs**, search the current page, filter by state and inspect job progress. Reattach the original file to rerun a failed or cancelled job. Resend failed signed callbacks independently. [Retry and storage details](docs/DESIGN-SERVER-MODE.md#reruns-and-webhook-management).

## Run the local API

Install dependencies with `npm ci`. For a new installation, copy [.env.example](.env.example) to a private, ignored `.env`. Keep an existing file intact. Set a separate random `IDP_API_KEY` and the desired provider credential (`OPENAI_API_KEY` or `ANTHROPIC_API_KEY`). Start `npm run server`. The default listener is `127.0.0.1:8787` and runs independently of Vite.

Open **More tools → Backend jobs** (`#/jobs`) on the local PWA. Connect with `IDP_API_KEY` to inspect results, cancel active jobs and preview mapped purchase invoices. A configured [ERP draft endpoint](docs/DESIGN-SERVER-MODE.md#rest-draft-connector) and explicit confirmation are required to send drafts. The ERP owns accounting approval and posting.

Run `npm run server:test` for offline integration tests. The optional `npm run server:live` sends the bundled fictional invoice to both providers using real credentials and may incur charges. It uses temporary job storage and never dispatches ERP drafts.

### Standalone Docker service

With the same private `.env` prepared, run the following from the repository root. Docker Compose builds the engine inside the image.

```sh
docker compose up -d --build --wait api
docker compose port api 8787
curl -fsS http://127.0.0.1:8788/v1/health
```

Connect in **Developer Playground → Local server** with port **8788** and the local service key. The host publishes the API only on IPv4 loopback. This service ignores live ERP configuration. Provider calls still use the configured external models when you explicitly run extraction. The named volume contains private job data. Stop with `docker compose down` to keep it.

Run the separate offline test container with `docker compose --profile test run --rm --build --no-deps verify`. Its simulated ERP and model tests use temporary storage with no host secrets or external network. See [server isolation](docs/DESIGN-SERVER-MODE.md#docker-isolation) for operational details.

## Design and delivery

[A · Split Workspace v1](docs/design/README.md) is the approved desktop invoice review design.
The PWA uses this layout alongside the first three [page studies](docs/design/README.md#page-studies-v1) for Home, Documents and Review Queue.
Open the [design gallery](docs/design/pages-v1/index.html) locally or visit `/PWA-IDP-Studio/docs/design/pages-v1/index.html` on the development server.
The [usability review](docs/PWA-USABILITY.md) tracks the original findings and changes.
See [task.md](task.md) for implementation status and independent API milestones.

## PWA releases and updates

The expanded workspace sidebar shows **Check for updates** with the installed version and short build ID. Its compact refresh icon and **Settings → Data & app** also check manually. The installed PWA checks on startup, at ten-minute intervals while visible, and when a tab returns to the foreground after the interval. The waiting worker reports its own candidate version. Save changes before choosing **Update now**. Installation blocks interaction with a full-screen placeholder, respects reduced motion and reloads after the new worker takes control. An activation timeout allows retry. Development uses Vite live reload and a build identity check.

The release line starts at `0.2.0`. The package and lockfile store the base semantic version. Raise that base together for a new minor or major release. The Vite build adds the number of first-parent commits since the base was introduced to its patch number. With full Git history, successive main commits produce 0.2.0, 0.2.1 and 0.2.2. A rebuild of the same commit keeps its version. The release workflow fetches full history. A source archive without Git metadata falls back to the base. Inspect `build-info.json` for the generated version and build ID. The document schema has its own version.

## Using the PWA

The PWA uses React, Vite and TypeScript and can be hosted on GitHub Pages. Choose an AI provider in Settings and supply its required credentials before extraction.
Auto mode needs no template. Reviewers can customize fields and columns without editing JSON.

- AI harness: `@mariozechner/pi-agent-core` + `@mariozechner/pi-ai` (browser). Providers: OpenAI / Anthropic / OpenRouter / Gemini (BYOK), LM Studio and a custom OpenAI-compatible endpoint. Fallback models: `gpt-6-luna` (OpenAI), `claude-haiku-5-5` (Anthropic), and `unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M` for the custom endpoint (enter your server's base URL in Settings).
- The browser stores originals, results and settings locally (IndexedDB / localStorage). AI extraction sends page content and any required provider credentials to the selected endpoint.
- BBoxes are drawn by the AI as read-only evidence; the canonical batch uses normalized `{x,y,width,height}` coordinates, origin top-left. Users correct values, never boxes.
- Data uses the v2.0.0 Batch contract with decimal-string amounts, explicit issues and human reviews. All physical pages remain in the manifest; the configurable extraction limit defaults to 100 pages (1–500, set in Settings), and unprocessed pages block export.
- IndexedDB upgrades preserve legacy rows and migrate available originals once. See [Local data model](docs/DATA-MODEL.md) for migration, validation and export behavior.
- Auto extraction lets AI choose fields; Targeted extraction uses built-in (Document info, Document info + rows, Invoice with totals) or custom templates with header fields and row columns. Auto mode reads each row's stock code and UOM as well as its description, quantity, unit price and amount. The Templates page supports template creation, duplication, import/export and editing; a user only names a field or column and its technical key is derived (shown with *Show technical keys*). Retries retain the original template snapshot; live agent activity appears during processing. In the review screen, *Customize fields* adds a field or column and can read the file again with the new template; the earlier result is kept unless the new one completes. *Add row* types one more detail record by hand; it is marked as entered by hand, recorded in the review trail, and the checks run again. The review screen shows each document in three blocks (Document info, Row data, Footer) with a check of the rows against the grand total; a field's block is chosen as *Section* in the template editor, and *Grouped JSON* exports the same data as `document` / `rows` / `footer` next to the flat JSON. *Save as template* keeps a reviewed document's fields as a template that remembers who it is from; the next document from that supplier gets the template suggested (and is read again with it only if you say yes).

```bash
npm ci && npm run dev      # local
npm run typecheck && npm test && npm run build
```

UI icons use the unchanged SVG sources in `icons/catalog/`. Run `npm run icons` to
validate the catalog and regenerate `src/ui/icons.generated.ts`; `npm run check:icons`
checks freshness without writing files and also runs automatically before builds.
Use the typed `Icon` component with `sm`, `md`, or `lg` CSS-token sizes. Icons are
decorative by default; pass `label` when an icon needs its own accessible name.

Supported uploads: PDF, PNG, JPG and WebP. TIFF is not supported for new uploads.

PDF fonts: PDFs often use fonts that are not embedded. PDF.js needs its font and CMap resources to draw that text, and silently skips it otherwise, so the page images sent to the model and the text layer would lose content (descriptions, addresses). The build copies them to `pdfjs/` on the app origin (see `vite.config.ts`); nothing is fetched from a third party. The standard fonts are cached with the app shell; the CJK CMaps (~1.5 MB) are fetched on demand, so offline a stored PDF that depends on one renders without that text.

Research notes: [Local, offline extraction](docs/RESEARCH-LOCAL-EXTRACTION.md) records which local models were tested on synthetic documents, how accurate they were, the zoomed re-read check that flags uncertain digits, and what is not yet proven (real documents).

Offline contract: the cached app shell and stored documents remain available, including review, editing, approval and export of stored batches (subject to validation gates). Uploads and AI extraction require a connection. Offline uploads are refused before anything is stored or sent, are never queued, and show a persistent warning until reconnection or a successful upload.

## Design system

Visit `#/design` for the [Split Workspace v1 design system](docs/UI-COMPONENTS.md#split-workspace-v1), theme controls, live token samples and component inventory.
Try the sample invoice corrections without changing any stored document. Public APIs live in `src/ds/index.ts`;
theme/layout values in `src/ds/tokens.css`, component styles in
`src/ds/components.css`. See [UI component contracts](docs/UI-COMPONENTS.md).
`npm run check` runs types, icons, the per-file SSOT ratchet, and tests.
The task-first admin panel uses the design system throughout. Routes: `#/` (upload and recent batches), `#/documents` (search, sort, filter, paginate and delete), `#/review` (exception-first transaction queue), `#/doc/:batchId/:transactionId?` (read-only page evidence, field corrections, human approval and gated JSON exports), and `#/settings`. Settings → Connection links to `#/design`.

Home checks local provider settings before processing a new upload. If setup is incomplete, the selection stays in memory in this tab.
Use **Open settings**, save the configuration, then **Return to upload**. Check the destination and extraction mode before **Start extraction**.
Reloading, closing the tab, clearing local data or discarding the selection releases those files. A custom endpoint can run without a key.

Search matches file names and document types on Home/Documents. Outside demo mode, review counts come from saved transactions. Settings stores page size and Comfortable/Compact table density locally, alongside provider, page-limit and theme preferences. The shell persists its 248px/64px desktop sidebar and uses an accessible mobile drawer. Version comes from package.json; build ID is the short git SHA, or `dev` when git metadata is unavailable.

UI storage adapters live in `src/ui/storage.ts` because the library exposes neither clear-all nor file-aware deletion. Deleting an upload removes its batch and unshared originals; a migrated upload's matching legacy source is also removed so startup migration cannot recreate it. Originals referenced by other batches or unrelated legacy records remain. Clear all local data explicitly deletes batches, originals, legacy documents, reviews, credentials and app preferences, not provider-side or unrelated browser data.

`src/ui/behavior.test.ts` imports the JSX page scenarios because the existing Vitest include pattern discovers `.test.ts` files. The empty `src/ui/styles.css` is retained only because `src/main.tsx` imports it and is outside this change's permitted edit scope; all production UI rules are in the DS.

## Browser E2E

`npm run e2e` builds and tests the actual PWA in headless Chrome over CDP, without
additional npm dependencies (Node 23+ and installed Chrome required).
Use `npm run e2e -- --only=shell` for one scenario; `npm run e2e:live` runs only
read-only deployed-site checks, with all provider calls blocked.
Set `CHROME_PATH` for a non-default Chrome installation. Failures save screenshots,
DOM text and redacted logs under `artifacts/e2e/`. See [E2E guide](docs/E2E.md)
for scenario assertions, network safety, retry policy and limitations.
