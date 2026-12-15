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

On your first visit, choose **Explore sample workspace** (`#/demo/workspace`) or open any one of the three samples. They belong to the same order, PO-2084. Open Documents (`#/demo/documents`) to see all three or Review Queue (`#/demo/review`) for samples awaiting approval. The fictional PDFs and simulated extractions are bundled locally. No AI provider is contacted for these exercises.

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

## Test a custom invoice in the PWA

1. Configure a provider in **Settings**. The PWA uses its own browser settings. The local API keeps its server keys separate.
2. Open **Templates → Use invoice example**. This creates an editable copy of the [Developer invoice template](examples/developer-invoice.json) and selects it for the next upload. If it already exists, select it from the library. Edit labels, field types, required flags and sections there. A template can define up to 30 fields and columns combined.
3. Upload a PDF, PNG, JPEG or WebP on Home. Check page boundaries in multi-document PDFs. Keep **Each row is a transaction** off for invoices. Enable it for statement entries that need their own transactions. Page segmentation cannot reliably separate two invoices printed on the same page.
4. Open **JSON → Grouped** for a transaction. Inspect the 11 document fields (including dates and addresses), 12 repeating row columns (including SKU, price, discount and tax) and five footer amounts. **Clean** keeps the flat transaction format. **Full evidence** shows the stored batch with source references, review history and issues. The app does not export the original provider response or a complete OCR transcript. Resolve blocking issues before download.

Run `npm run test:invoices` for the [local regression suite](docs/E2E.md). It uses synthetic documents and mock provider responses.

## Reconcile invoice adjustments

For a saved Auto invoice with a mismatch, compare the original against the amounts under **Footer**. If printed shipping or a discount is absent, select **Add missing charges**, enter only the printed amounts, then **Save and recheck**. A discount such as `(10.00)` is deducted once. This local correction preserves the printed total, records the change and makes no provider request. If the quantity and price calculation disagrees with the printed subtotal, check the source document before approval. See [the calculation rules](docs/DATA-MODEL.md).

## Compare saved documents

Open **Three-way match** (`#/match`) and select one purchase order, a delivery order and a purchase invoice. When more than one delivery or invoice is available, select a primary document and check additional documents in the same group. Changing the primary clears the extra selections for that group. The [comparison](src/contract/match.ts) checks order reference, parties, quantities and applicable currency, prices and amounts. It pairs lines by description after normalizing case and whitespace. Missing values, invalid numbers and duplicate descriptions require review. Codes and units are compared when present in at least two records.

This read-only check sums quantities across deliveries and invoices and adds invoiced line amounts and totals using exact decimals. Individual unit prices and order references must agree. Missing or repeated delivery or invoice numbers in a multi-document group require review. Multiple occurrences of an item within a single document are ambiguous. Approval and ERP posting are separate decisions. A clean comparison still requires separate document review.

## Customize the workspace

The pinned header switches between English and Simplified Chinese and toggles light and dark appearance. Settings → Display also offers system appearance and blue, teal or violet accents. Display choices are local to the browser. Daily navigation, guided review, comparison and the main controls in More tools are bilingual. Some specialist screens, diagnostic messages and technical field names remain in English.

Find templates, labeling, validation, JSON inspection, evaluation and backend jobs under **More tools**. **Settings → Connection → Extraction history** keeps the existing `#/ai-agents` URL for troubleshooting and advanced controls.

## Run the local API

Install dependencies with `npm ci`. For a new installation, copy [.env.example](.env.example) to a private, ignored `.env`. Keep an existing file intact. Set a separate random `IDP_API_KEY` and the desired provider credential (`OPENAI_API_KEY` or `ANTHROPIC_API_KEY`). Start `npm run server`. The default listener is `127.0.0.1:8787` and runs independently of Vite.

Open **More tools → Backend jobs** (`#/jobs`) on the local PWA. Connect with `IDP_API_KEY` to inspect results, cancel active jobs and preview mapped purchase invoices. A configured [ERP draft endpoint](docs/DESIGN-SERVER-MODE.md#rest-draft-connector) and explicit confirmation are required to send drafts. The ERP owns accounting approval and posting.

Run `npm run server:test` for offline integration tests. The optional `npm run server:live` sends the bundled fictional invoice to both providers using real credentials and may incur charges. It uses temporary job storage and never dispatches ERP drafts.

## Design and delivery

[A · Split Workspace v1](docs/design/README.md) is the approved desktop invoice review design.
The PWA uses this layout alongside the first three [page studies](docs/design/README.md#page-studies-v1) for Home, Documents and Review Queue.
Open the [design gallery](docs/design/pages-v1/index.html) locally or visit `/PWA-IDP-Studio/docs/design/pages-v1/index.html` on the development server.
The [usability review](docs/PWA-USABILITY.md) tracks the original findings and changes.
See [task.md](task.md) for implementation status and independent API milestones.

## Using the PWA

The PWA uses React, Vite and TypeScript and can be hosted on GitHub Pages. Choose an AI provider in Settings and supply its required credentials before extraction.
Auto mode needs no template. Reviewers can customize fields and columns without editing JSON.

- AI harness: `@mariozechner/pi-agent-core` + `@mariozechner/pi-ai` (browser). Providers: OpenAI / Anthropic / OpenRouter / Gemini (BYOK) and a custom OpenAI-compatible endpoint. Default models: `gpt-6-luna` (OpenAI), `claude-haiku-5-5` (Anthropic), and `unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M` for the custom endpoint (enter your server's base URL in Settings).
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
