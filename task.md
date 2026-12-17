# IDP Studio tasks

Updated 2026-12-17. The [product design](docs/PRODUCT-DESIGN.md) defines one project with a standalone PWA and a local preview of the background API. The two tracks can progress independently.

## GPT-6 Luna concurrency stability · 2026-12-17

- [x] Run four alternating pairs at 6 and 12 workers on the original 24-file panel. At 6 workers, all 10,312 reference checks passed across the four stages. At 12 workers, 10,297 passed, and the median batch time fell from 45.87 s to 28.47 s while pooled file p95 rose from 17.04 s to 18.81 s. The original po-70131 misses did not recur. The same seven checks on po-70139 missed twice at 12 workers. See the [round-by-round report](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md).
- [x] Default to six files per Playground batch and six jobs per local API process. Keep shared-budget batches sequential and preserve `IDP_CONCURRENCY` overrides. Verify slot refill, cancellation and report order in [the rollout tests](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md#six-worker-default).
- [x] Make the original 24-document concurrency panel available from Benchmarks. Run GPT-6 Luna from the PWA at the six-worker default, observe six overlapping requests, and verify the downloaded report. All 2,578 checks and 24 page group checks passed. See the [live PWA run](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md#live-pwa-run-at-six-workers).
- [x] Run Claude Haiku 5.5 on the identical 24 files at the PWA's six-worker default. Compare the verified downloads and show both models on Benchmarks. Both matched 2,578 reference checks and 24 page groups. See the [PWA comparison](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md#live-pwa-run-at-six-workers).
- [x] Run four alternating PWA pairs at six workers and add a per-file comparison with all round results on Benchmarks. Haiku was faster in every pair and matched 10,312/10,312 checks. Luna matched 10,251/10,312 after one invoice had reference differences in round 4. See the [alternating study](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md#alternating-pwa-models-at-six-workers).
- [x] Validate source row coverage on long invoices and repair a short result within the existing extraction limits. Test clean, recovered and persistent-shortfall paths on `pi-70107.pdf`. Add a differences filter and per-model latency sorting to Benchmarks. See the [verification report](docs/qa/2026-12-17/benchmark-concurrency-rounds/README.md#missing-line-retry-and-benchmark-controls).

## GPT-6 Luna concurrency retest · 2026-12-17

- [x] Rerun the identical 24-file panel at 6 and 12 workers. Compare the original seven unmatched reference checks on po-70131 against both retest stages. Both stages matched 2,578/2,578 checks, including the original seven. See the [concurrency retest report](docs/qa/2026-12-17/benchmark-concurrency-retest/README.md).

## Benchmark concurrency · 2026-12-16

- [x] Compare 1, 6 and 12 workers per provider on the same 24 synthetic files. Record [batch time, throughput, p50, p95, provider capacity errors, cost and reference checks](docs/qa/2026-12-16/benchmark-concurrency/README.md).

## Live benchmark verification · 2026-12-16

- [x] Run all seven published suites on GPT-6 Luna and Claude Haiku 5.5. Publish [per-suite scores, page grouping, timing and estimated usage](docs/qa/2026-12-16/live-benchmarks/README.md).
- [x] Run the starter suite with both providers in Chrome, including the phone layout. Verify 68/68 reference checks per provider and reopen the downloaded report.
- [x] Add the latest recorded benchmark results to the PWA and keep the earlier comparisons available.

## PWA workflow rollout

- [x] List all seven benchmark suites and their reference coverage on the Benchmark page. Deep-link into the selected batch and keep it available through Settings.

- [x] Implement the approved Home, sample, review and export flows using the production PWA.
- [x] Put the file picker and waiting files in Documents. Add a direct entry into the 100-document benchmark suite.
- [x] Preserve Playground state while Settings is open and provide a reachable connection destination control at mobile widths.
- [x] Record [the end-to-end verification](docs/qa/2026-12-16/workflow-release/README.md).

## 0.2.x releases and first-use review

- [x] Keep the selected evaluation set when the built-in registry or manifest resolves late. Both delayed-response tests and [six focused E2E scenarios](docs/qa/2026-12-16/first-use/chrome-retest.json) passed after the patch.

- [x] Show the [100-document comparison](https://yapweijun1996.github.io/PWA-IDP-Studio/#/benchmarks) on Home and in navigation. Compare elapsed time, estimated cost and matching checks by document. Link directly to batch preparation.
- [x] Track the page range and peak context per call, distinguish missing usage and retain compact counters in extraction history.
- [x] Generate release versions from the package base and Git history. Add a versioned sidebar control, foreground checks and a full-screen update loader.
- [x] Run [three independent role reviews and a lead walkthrough](docs/qa/2026-12-16/first-use/README.md). Reproduced UX-01, UX-02, UX-03, UX-06 and UX-07. The outstanding tasks below remain open.
- [x] **P1 · UX-10 · Start an upload where requested.** In a 390 × 844 empty Documents view, a single upload action should open the picker or focus a visible chooser. Keep the active task visible when a provider is missing.
- [x] **P2 · UX-11 · Identify the sample workspace.** Distinguish personal and sample queues, warn before losing exercise changes, and show document approval separately from batch progress and export availability.
- [ ] **P2 · UX-12 · Show the original loading state.** Reserve unavailable for an actual rendering failure. Test slow loading and retry independently.
- [x] **P2 · UX-13 · Open the selected benchmark suite directly.** Keep the selected suite, missing prerequisites and setup action visible together at desktop and phone sizes.

## First use and model selection

- [x] Show the three bundled PDF originals before the demo starts. Gate simulated checks, counts and evidence highlights behind Proceed, including direct entry and refresh.
- [x] Discover models after cloud key entry, rank priced vision options by estimated token cost, and preserve manual overrides. See [selection and context behavior](README.md#choose-an-extraction-model-in-the-pwa).
- [x] Support LM Studio loopback discovery, optional authentication, loaded context and bounded page windows in the PWA. Cover local extraction with a simulated server and three-page source evidence with a fixture.
- [ ] Run a real LM Studio vision model with tool calling on a local workstation. Verify browser access, reported context, dense-page output and row evidence on a multi-page PDF. No local model was installed during this pass.

## End-user E2E follow-up

- [x] Review build `58b25b9` on 2026-12-16. [Seven user journeys, screenshots, downloads and retest criteria](docs/qa/2026-12-16/README.md). The 54 local Chrome regression scenarios passed. The issues below remain open.
- [x] **P1 · [UX-01](docs/qa/2026-12-16/README.md#ux-01) · Export the intended revision.** Guard Copy and every JSON format during unsaved or pending edits. Verify saved, cancelled and failed saves against downloaded values.
- [x] **P1 · [UX-02](docs/qa/2026-12-16/README.md#ux-02) · Protect correction drafts.** Before changing fields, rows or documents, preserve the changed value and reason or offer Save, Discard and Keep editing.
- [x] **P1 · [UX-03](docs/qa/2026-12-16/README.md#ux-03) · Resume Playground setup.** Restore the file, mode, draft template, page plan and batch budget after Settings. Verify cancel and success without persistent file storage or automatic submission.
- [ ] **P2 · [UX-04](docs/qa/2026-12-16/README.md#ux-04) · Give accurate demo feedback.** Explain impossible dates, check the known sample answer and distinguish export readiness from approval.
- [ ] **P2 · [UX-05](docs/qa/2026-12-16/README.md#ux-05) · Explain local server access.** Provide local startup guidance on Pages. Distinguish unreachable service and confirmed authentication errors while keeping origin checks.
- [x] **P2 · [UX-06](docs/qa/2026-12-16/README.md#ux-06) · Explain disabled batch actions.** Show the missing prerequisite and setup link next to Run at 390 px. Show progress and file count while loading.
- [x] **P2 · [UX-07](docs/qa/2026-12-16/README.md#ux-07) · Identify pending files.** Add a tab-only waiting count and Resume action in Documents, separate from saved uploads. Use plain language for provider setup.
- [ ] **P2 · [UX-08](docs/qa/2026-12-16/README.md#ux-08) · Make workflow targets reachable.** Offer mobile target selection without sideways searching. Reopen the downloaded workflow and verify both branches.
- [ ] **P3 · [UX-09](docs/qa/2026-12-16/README.md#ux-09) · Localize review and sample field labels.** Check visible and accessible names in English and Chinese. Preserve source text, user labels and field identifiers.

## Stress suite and integration follow-up · 2026-12-16

- [x] A · Generate 96 offline PrintForm.js PDFs and four ImageGen photos. Verify hashes, 115 pages, 936 rows and two independent 100-file model runs. [Measurements and constraints](docs/PLAYGROUND-BENCHMARK.md#stress-suite).
- [x] B · Wire transaction conditions to other conditions and outputs on the Transform canvas. Preserve validation, hold and import safeguards.
- [x] C · Publish Python, PHP, Java and C# clients with the Node client. Exercise all four against a disposable local API with a simulated model.
- [x] D · Monitor jobs, rerun failures after verifying original inputs and redeliver failed signed callbacks. Keep the receiver and credentials under server control.

## Design decision

- [x] Document the PWA and API boundaries, shared extraction rules and ERP responsibilities.
- [x] Reproduce the [five PWA usability findings](docs/PWA-USABILITY.md) with an isolated browser and synthetic data.
- [x] Present four [invoice review anchors](docs/design/README.md) for the same invoice scenario and verify that each image opens.
- [x] Record owner approval of [A · Split Workspace v1](docs/design/README.md) for desktop invoice review on 2026-12-14.
- [x] Define the [shared design system](docs/UI-COMPONENTS.md#split-workspace-v1) and preview its tokens, review panel and sample corrections on `#/design` in light and dark themes.
- [x] Generate [ten business page studies](docs/design/pages-v1/index.html) and verify that the gallery loads all ten full-size PNGs.
- [x] Apply owner selection 01–03 to Home, Documents and Review Queue. Keep existing URLs, settings and local data.
- [x] Roll out the shared AppShell, Sidebar and Topbar. Add IssueNavigator and Disclosure to the [component library](docs/UI-COMPONENTS.md).
- [ ] Review studies 04–10 with the owner before adopting their page layouts.
- [x] Use a [public invoice](docs/PWA-USABILITY.md#public-invoice-walkthrough) to check the tax breakdown, read-only source excerpt and inline issue corrections alongside the full viewer.
- [x] Refine [desktop review](docs/PWA-USABILITY.md#desktop-review-follow-up) against Split Workspace A. Check first-screen coverage, the automatic rail, numeric alignment, the hidden viewer and both themes.
- [ ] Test the correction flow on physical phones and tablets with a screen reader, zoom and the virtual keyboard open.

## Standalone PWA

Use the acceptance checks in the [usability review](docs/PWA-USABILITY.md). Preserve working routes, stored records, template snapshots and export rules.

- [x] **PWA-01 · Setup and recovery.** Surface missing required configuration before extraction. Return to the pending file after setup. Test optional credentials and offline access to saved records.
- [x] **PWA-02 · Issue navigation.** Bring the relevant issue, field and source into view from the queue and workspace. Verify touch and keyboard focus at 390 × 844 with the viewer open and closed.
- [x] **PWA-03 · Correction.** Implement [Split Workspace v1](docs/design/review-v1/a-split.png) with the original on the left and editable data on the right. Retain manual edits, reason capture and the permitted waiver path. Fixing one of two blockers must leave the other active.
- [x] **PWA-04 · Completion.** Distinguish ready for export, approved and still blocked. Remove the redundant warning on clean approval. Check that later corrections invalidate previous approval.
- [x] **PWA-05 · Navigation and home.** Prioritize upload, documents and review. Keep specialist tools accessible and show pending work ahead of aggregate counts on return.
- [x] **PWA-06 · Regression.** Run `npm run check`, `npm run build` and the relevant mocked browser scenarios including `npm run e2e -- --only=review-flow`. Compare the implemented workspace with the chosen anchor at 1440, 768 and 390 px. Check long filenames, focus, errors and exported values.
- [x] **PWA-07 · Demo mode.** Offer an [interactive sample](docs/PWA-USABILITY.md#interactive-demo) at `#/demo`. Preserve existing documents. Support suggested and manual corrections, approval, JSON, reset and exit without credentials.
- [x] **PWA-08 · Review polish.** Group issue navigation with the summary, clarify field and viewer controls, and bring the completion status into view after the last issue.
- [x] **PWA-09 · Consistent daily pages.** Pair uploads and demos on Home. Align document and queue headers, filters, statuses and empty states. Keep actions and labels visible when the sidebar narrows a table.
- [x] **PWA-10 · Sample documents.** Add purchase and delivery orders alongside the invoice. Highlight line evidence and preserve saved edits across sample switches. Isolate resets and discard all samples on exit.

- [x] **PWA-11 · Guided workspace.** Lead with a credential-free example and retain direct upload. Keep a separate sample library, pending queue, approval count and reset on exit.
- [x] **PWA-12 · Three-way match.** Compare a purchase order, delivery and purchase invoice in demo and saved workspaces. Flag missing, conflicting or ambiguous values without changing approval status.
- [x] **PWA-13 · Navigation and forms.** Pin the topbar, separate daily work from More tools and Settings, simplify the rail and drawer, keep the old agent route as Extraction history and disclose advanced options on demand.
- [x] **PWA-14 · Display controls.** Support English and Simplified Chinese for daily tasks, light, dark and system appearance, three accent palettes and shared checkbox, spacing and heading styles.
- [x] **PWA-15 · Specialist workflows.** Localize the main templates, labeling, validation, JSON and evaluation workflows. Group optional pricing and omit empty validation tables. Verify mobile navigation through More tools.
- [x] **PWA-16 · Settings.** Separate provider configuration, display preferences and app storage. Keep provider credentials local to the browser. Preserve manual testing and explicit saving.
- [x] **PWA-17 · Split fulfillment.** Select additional deliveries and invoices for one PO. Sum decimal quantities and amounts by description. Flag duplicate document numbers, missing rows, nonmatching prices and incomplete shipments.
- [x] **PWA-18 · Guided split order.** Reconcile PO-4021 across two deliveries and two invoices, simulate a price difference, restore the price and reset without storage or provider calls.
- [x] **PWA-19 · Review clarity.** Explain seeded extraction mistakes on the active issue, hide single-issue arrows, group tools by task and collapse reference tables.
- [x] **PWA-20 · Local job management.** Connect to the loopback API, inspect queued and completed work, cancel a job and confirm an exact draft preview. Keep the service token in page memory.
- [x] **PWA-21 · Invoice reconciliation.** Distinguish tax-inclusive rows from a pre-tax subtotal, show the gap, request printed charges and allow audited local completion of missing shipping and discount fields in Auto invoices.
- [x] **PWA-22 · Developer invoice.** Provide an editable 28-field template, direct selection from the library, grouped output and coverage for multi-page documents and statement entries.
- [x] **PWA-23 · Invoice checks.** Show signed adjustments and the difference in a vertical ledger. Check row prices, tax and SKU consistency. Cover review and export gates with `npm run test:invoices`.
- [x] **PWA-24 · Developer Playground.** Test an image or PDF in memory, edit a grouped schema, save a copy, inspect OCR and redacted SDK calls, and export eligible transactions.
- [x] **PWA-25 · Manual document boundaries.** Group pages and split a physical page into adjustable horizontal or vertical regions. Isolate agent tools to each region and preserve the source mapping.
- [x] **PWA-26 · Field locations.** Draw or enter field regions, validate and save them with templates, and map them to split pages.
- [x] **PWA-27 · Integration examples.** Generate a REST outline and runnable cURL, Python and JavaScript clients with separate template downloads.
- [x] **PWA-28 · Model comparison.** Compare two configured providers, local reference checks, differences, latency, requests, usage and estimated cost. Include an opt-in live browser test.
- [x] **PWA-29 · Batch testing.** Add three synthetic PDFs, reference checks, per-file diagnostics, cancellation and a downloadable report.
- [x] **PWA-30 · History and template versions.** Keep local model summaries, support deletion and export, and restore template revisions without replacing history.
- [x] **PWA-31 · Connected Playground.** Share one in-memory local API connection with Backend jobs for extraction, OCR, batches and model comparison.
- [x] **PWA-32 · Image tests and mapping.** Add three generated JPEG cases and provide a local ERP mapping editor with the server's conversion rules.
- [x] **PWA-33 · Supplier layout regression.** Add a table with reordered columns, a narrow receipt and a compressed card layout. See [measured results](docs/PLAYGROUND-BENCHMARK.md#supplier-layout-tests--2026-12-15).
- [x] **PWA-34 · Batch budgets and cost overview.** Reserve before each call, enforce the remaining run budget and distinguish unknown usage from known model costs.
- [x] **PWA-35 · ERP mapping revisions.** Keep 20 validated local snapshots and restore by appending a version without deploying it.
- [x] **PWA-36 · Model selection.** Use per-type reference scores for Playground Auto and retain deterministic price ordering as fallback.
- [x] **PWA-37 · First run.** Start with a local file or example, simplify the empty state and reveal inspection tools after file selection.
- [x] **PWA-38 · Schema discovery.** Build editable document, row and total groups from an Auto result. Reuse the selected type and list any omitted fields.
- [x] **PWA-39 · API sandbox.** Inspect health and capabilities, preview and submit a configured extraction and view the redacted response.
- [x] **PWA-40 · Private accuracy review.** Compare verified and extracted JSON locally with missing fields, value differences, group scores and a private report download.
- [x] **PWA-41 · Unfamiliar forms.** Request custom labels and columns in Auto. Render named tables separately while preserving the ordered rows, sparse columns and cell evidence.
- [x] **PWA-42 · Request editor.** Edit provider, JSON form values, layout and template, validate locally, send multipart requests and inspect a job by UUID.
- [x] **PWA-43 · Batch splitting.** Preview each file and mark page boundaries or dividers independently. Show extracted transaction references and source links.
- [x] **PWA-44 · Local Docker backend.** Publish on loopback port 8788, persist jobs separately, disable live ERP delivery and exercise a simulated receiver offline.
- [x] **PWA-45 · Mixed document benchmark.** Run both providers on six synthetic document types and record reference checks, transaction counts and unmatched paths.
- [x] **PWA-46 · Visual ERP mapping.** Pair source and converted samples, switch example rows and explicitly include selected custom fields.
- [x] **PWA-47 · Request library.** Save sandbox favorites and recent settings, validate compatibility, then require a separate Send. Keep document content and credentials out of storage.
- [x] **PWA-48 · Schema design.** Select multiple common fields, edit custom fields, preview the output structure and exchange a single template as JSON.
- [x] **PWA-49 · Automatic split scoring.** Verify ordered page groups and individual page transitions on three synthetic multi-transaction PDFs. Track transaction counts and reference values separately.
- [x] **PWA-50 · API Explorer.** Generate REST, Python, JavaScript and cURL samples for four endpoints with session-aware ports and no embedded credentials.
- [x] **PWA-51 · First use.** Show a keyless invoice with reference values and separate routes to local file preview, field design and API examples.
- [x] **PWA-52 · ImageGen fixtures.** Verify a synthetic photocopy, blurred photo and Chinese purchase order separately and in a mixed PDF. Record both [benchmark passes](docs/PLAYGROUND-BENCHMARK.md).
- [x] **PWA-53 · Workflow Builder.** Connect single-file extraction, batch eligibility, optional checks, invoice mapping and local JSON output. Import and export a credential-free recipe.
- [x] **PWA-54 · Complex print forms.** Use fictional PrintForm.js and ImageGen examples instead of collecting private customer scans. Check pagination, amounts, repeated stock codes and distinct lot quantities. See [results](docs/PLAYGROUND-BENCHMARK.md).
- [x] **PWA-55 · Branching workflows.** Apply ordered conditions per transaction, support drag and keyboard priority changes and retain the file-wide export gate.
- [x] **PWA-56 · Model dashboard.** Separate the complex benchmark from browser history, show reference accuracy, per-file timing and known estimates, and export summaries.
- [ ] Complete localization of technical diagnostics, raw rule descriptions and remaining specialist labels. Verify terminology and keyboard access with reviewers.

The [implementation follow-up](docs/PWA-USABILITY.md#implementation-follow-up) maps the original findings to regression coverage.
The gallery and mock examples are design references. The main library and queue use stored batches. The demo workspace reads its own in-memory examples.

### Local verification · 2026-12-15

The production build and `npm run check` passed with 1,217 Vitest cases and seven Node integration tests. The final build passed 13 focused Chrome scenarios including `invoice-adjustments`, `footer-lines`, `demo-invoice`, `split-demo`, `server-parity` and `tools-zh`. The bilingual adjustment check caught a spacing discrepancy and passed on the corrected build. A separate mock dashboard run verified local login, result inspection, ERP preview and confirmation, cancellation, mobile layout and disconnect.

A private, local arithmetic check exercised six rows with and without separate row tax values. The contradictory subtotal remained blocked. The matching subtotal passed after shipping and the signed discount were supplied. This initial arithmetic check used only local inputs. These checks verify calculations on supplied values, not extraction accuracy.

### Playground verification · 2026-12-16

The [multi-invoice suite](docs/PLAYGROUND-BENCHMARK.md#automatic-page-grouping--2026-12-16) matched all three page plans, eight transitions, seven transactions and 122 reference checks per model. Both models processed the same synthetic PDFs. All 33 runnable client combinations passed against a temporary mock server.

The local suite passed 1,274 Vitest checks and 12 API tests. The Chrome Playground scenarios exercised the sample, visual field selection, JSON preview, code generation, and a deliberately incorrect automatic split. Targeted template and workflow tests passed after limiting the new reserved-key checks to the builder, discovery and import. Mobile layout checks used browser emulation.

[Six synthetic document types](docs/PLAYGROUND-BENCHMARK.md#mixed-document-types--2026-12-16) produced eight transactions on each provider. OpenAI matched 83/83 reference checks and Anthropic matched 82/83. The missed inspection path was `[1].site`. These small samples do not estimate production accuracy.

Chrome verified custom field inclusion, header and row conversions, request history, favorite deletion and explicit replay through a simulated local provider. Loading settings created no job. Sending created one job with the saved budget, retries and split plan. The offline Docker receiver suite passed all 12 checks. The API was healthy on IPv4 loopback port 8788. No live ERP was connected.

### Playground verification · 2026-12-15

The form discovery, request editor and split workbench passed 1,264 Vitest checks and 12 Node tests across the full suite. Chrome verified independent layouts, edited POST values, job lookup and two simulated tables. The isolated Docker test profile passed all 12 server tests with a simulated ERP. The runtime listened on host loopback port 8788 and rejected unauthenticated capability requests. These checks used no live ERP or billable model calls.

Chrome checks covered first use at 1440, 768 and 390 CSS pixels, the narrow accuracy report at multiple scroll positions and modal focus and dismissal. The connected mock exercised health, capabilities, a single extraction submission, polling, redacted routing details and schema editing without a second provider request. The separate offline check compared six manually transcribed visible values against two reference documents. All six agreed. This limited check does not measure full-document OCR accuracy. No source documents or private results are in the repository.

The three additional vendor layouts passed 46/46 checks per provider with live calls. An isolated Chrome run with simulated providers verified one-file budget cutoff, mapping restore from v1 to v3, a cost overview on mobile and routing to the higher-scoring model after testing both providers. Clearing local data removes both histories.

The synthetic JPEG suite passed 42/42 reference checks per provider using real OpenAI and Anthropic calls. A separate Chrome session exercised live extraction through a temporary authenticated API, preview-only sales invoice mapping, queue access and session clearing on reload. A simulated Chrome run verified batch JPEG processing. Mocked provider failures verified retry limits, no auth retry and budget rejection before calls. All 24 generated client checks passed, including automatic model routing with manual page grouping. See [measured results and limits](docs/PLAYGROUND-BENCHMARK.md#synthetic-image-tests--2026-12-15).

The full check passed 1,262 Vitest cases across 81 files and twelve Node tests. The focused production Chrome scenario passed with simulated responses on desktop and phone layouts. Coverage includes saving templates, drawing field regions, local preview, OCR, inspecting redacted model calls, generating code and splitting a three-page PDF. All 24 generated client checks passed against the loopback API with a simulated model across PDF and PNG, Auto and Targeted, automatic and manual grouping, and cURL, Python and JavaScript. The Chrome scenario also verified the three fixtures load, mixed labelled and unlabelled files, a 1/2 field score, summary persistence after reload and a v1 to v2 to restored v3 template.

The [expanded live benchmark](docs/PLAYGROUND-BENCHMARK.md) used three fictional PDFs. Each provider passed 68/68 reference checks and returned the expected transaction counts of 1, 1 and 2. This run used the server engine with automatic grouping. Manual splitting used simulated model responses.

A separate live Chrome run used the bundled fictional INV-1048 PDF, the Developer invoice profile and an invoice number location hint. OpenAI gpt-6-luna passed 15/15 checks in 13.57 s (1 call, 6,033 input and 1,376 output tokens). Anthropic claude-haiku-5-5 passed 15/15 in 15.17 s (2 calls, 17,282 input and 3,865 output tokens). Project rate estimates were USD 0.001291 and 0.003661 respectively. These checks cover six document values, the item count and eight line values on one sample. They do not establish general accuracy or actual charges. No user invoices or live ERP writes were involved.

### Invoice extraction checks · 2026-12-15

An authorized Auto extraction sent two supplied images to OpenAI and Anthropic. Each provider matched 48 of 48 and 54 of 54 expected values on those two images. Checks covered selected identifiers, document amounts, row counts, codes, units and numeric cells. They excluded address accuracy and free text. Matching the printed values preserved a source discrepancy in the first invoice. The second reconciled with shipping and a signed discount. Neither image was added to the repository or submitted to an ERP.

The final `npm run check` passed 1,227 Vitest cases and seven Node integration tests. `npm run test:invoices` passed its 72 focused tests and all 19 Chrome scenarios with no skips or retries. The focused tests are part of the full Vitest count.

These real calls preceded the optional row tax-rate prompt update. A local replay checked the new rules against the captured values. The 28-field Targeted workflow and multi-page cases use controlled fixtures.

### Local verification · 2026-12-14

With explicit permission, `npm run server:live` ran the fictional INV-1048 PDF through OpenAI and Anthropic. Both returned the expected invoice and PO references, date, currency, total and row count, with an exportable transaction. The private temporary job store was removed. This was a one-invoice smoke test before the changes to the adjustment prompt. It is separate from the mock suite and the six-case evaluation backlog.

A separate browser check against an isolated loopback API and ERP simulator covered authenticated job inspection, blocked drafts, cancellation, returning from the confirmation dialog, one confirmed draft, disconnect and mobile layout. Production ERP integration remains unverified.

The final production build passed 12 focused browser scenarios. `npm run check` passed 1,215 Vitest tests and four Node integration tests. The specialist UI and split-delivery scenarios include `split-match`, `tools-zh`, `server-parity`, `guided-workspace`, `label-studio`, `byok`, `templates`, `validation`, `json-explorer`, `evaluation`, `evaluation-own-documents` and `theme-sidebar` against a production build with synthetic data. An initial timeout processing the 30-page labeling fixture did not recur in either the isolated retry or the full focused rerun. Chinese layouts were checked at 320, 390 and 1440 CSS pixels. Service tests start on loopback with temporary storage. The standalone Node entry point also passed a separate health check. Neither test path used live provider credentials.

The onboarding, navigation and matching pass completed `npm run check` (1,213 tests across 74 files) and a production PWA build. Mocked Chrome covered 27 distinct scenarios across runs, including `guided-workspace`, the pinned-header scenarios, drawer and rail changes, offline use, template selection and the full review flow. The first run exposed outdated shell and template expectations. Both passed after updating the first-use target and link label. Separate checks covered Simplified Chinese, dark teal, phone widths down to 320 CSS pixels and the desktop layout at 1440. The saved-document picker test covers removing a selected invoice without silently choosing another. No live extraction or ERP posting was tested.

The daily pages and three sample documents passed `npm run check` (993 tests in 73 files), the production PWA build and 19 mocked Chrome scenarios. These included `demo-invoice`, `demo-orders`, `search-docs`, `review-navigation`, `review-flow`, `shell`, `workspace-desktop`, `workspace-divider`, `mobile`, `sidebar-layout`, `theme-sidebar`, `byok`, `offline`, `sections`, `footer-lines`, `add-row`, `customize-fields`, `targeted-mode` and `upload-single-image`. Long filenames fit the records area at 320, 390, 768, 1024, 1200 and 1440 CSS pixels. The walkthrough checked switching and resetting samples, original row highlights, mobile excerpts, approved JSON values and storage isolation. No live provider was used.

The demo and review updates passed `npm run check` (989 tests in 73 files) and a production PWA build. Fourteen mocked Chrome scenarios passed — `demo-invoice`, `workspace-desktop`, `review-navigation`, `review-flow`, `workspace-divider`, `sections`, `footer-lines`, `add-row`, `mobile`, `shell`, `offline`, `byok`, `theme-sidebar` and `customize-fields`. The demo scenario compared the clean download with the JSON preview, checked the review history and confirmed that the sample made no provider requests or changes to stored batches. Visual checks covered widths from 320 to 1440 CSS pixels.

The desktop pass completed `npm run check` with 989 tests across 73 files and a production build. Twelve mocked browser scenarios passed — `workspace-desktop`, `workspace-divider`, `review-navigation`, `review-flow`, `theme-sidebar`, `sidebar-layout`, `sections`, `footer-lines`, `mobile`, `shell`, `add-row` and `byok`. The public invoice was reviewed again at 390, 768 and 1440 CSS pixels in isolated browser profiles.

The [public invoice walkthrough](docs/PWA-USABILITY.md#public-invoice-walkthrough) passed at 390, 768 and 1440 CSS pixels with simulated extraction. `npm run check` passed 987 tests across 73 files. After widening the excerpt, the production build, SSOT check and 58 focused tests passed.

The earlier excerpt build passed eight mocked scenarios covering the related workflows — `review-navigation`, `review-flow`, `sections`, `footer-lines`, `workspace-divider`, `mobile`, `label-studio` and `customize-fields`.

The initial 01–03 rollout also passed the following 21 [mocked Chrome scenarios](docs/E2E.md) with the deterministic test build ID. Additional viewport checks are recorded in the usability review.

`add-row`, `byok`, `customize-fields`, `footer-lines`, `mobile`, `network-failure-retry`, `offline`, `review-flow`, `review-navigation`, `search-docs`, `sections`, `shell`, `sidebar-layout`, `statement-entries`, `targeted-mode`, `template-library`, `theme-sidebar`, `top-bar-scroll`, `top-bar-scroll-mobile`, `validation`, `workspace-divider`.

Live AI, physical device testing, a release update and ERP delivery remain outside this check.

## Background API

Follow the [server design and acceptance checks](docs/DESIGN-SERVER-MODE.md). The API has no dependency on visual selection.

- [x] **API-01 · Node feasibility.** Render a synthetic PDF with a Node page source and run shared extraction using an injected provider response without Vite or browser storage.
- [x] **API-02 · Result parity.** Compare the same invoice and two mocked responses in the PWA and Node with `server-parity`. Match fields, lines, amounts, issue codes and eligible IDs.
- [x] **API-03 · Local job lifecycle.** Implement authenticated multipart submission, polling, FIFO queue, timeout, cancellation, idempotent retries and disk retention. Check saturation, restart, expiry and credential handling.
- [x] **API-04 · Example ERP adapter.** Exercise an eligible and blocked invoice. Repeated consumption upserts the same draft ID in a simulated ERP. No external posting.
- [x] **API-05 · Independent startup.** Document configuration, local storage and `npm run server`. Verify API liveness without the PWA and exercise browser uploads without a running API.
- [x] **API-06 · Server configuration.** Read server-only keys from the private root environment file. Test OpenAI and Anthropic on the bundled synthetic invoice with explicit consent.
- [x] **API-07 · Job management.** Return bounded authenticated summaries, restrict browser origins and retain job metadata separately from extracted content.
- [x] **API-08 · REST draft connector.** Support a private ERP, field renaming and explicit confirmation. Test mapping, blocked documents, stale previews, concurrent attempts, uncertain acknowledgments, retries and restart against a loopback receiver.
- [x] **API-09 · Explicit page grouping.** Validate manual layouts and region hints, preserve source maps across restarts, distinguish retries and generate layout-aware clients.
- [x] **API-10 · Model policy.** Authenticated capabilities, single-recipient routing, bounded transient retries, usage and estimated job budgets.
- [x] **API-11 · ERP conversion.** Validate field rules and conversion values before confirmed draft transfer. Preserve eligibility, stable identity and preview fingerprints.
- [x] **API-12 · OpenAPI.** Publish all ten service operations in the [OpenAPI definition](public/api-docs/openapi.json) and a read-only Swagger UI. Verify local rendering and required authorization headers.
- [x] **API-13 · Local SDK and callbacks.** Cover all ten operations in Node, authenticate local job events, retry failed delivery and test with a mock receiver. See [SDK guide](docs/LOCAL-SDK.md).
- [ ] Compare real model quality on the six-case baseline. Add a server-backed Evaluation runner if required.
- [ ] Before remote deployment, confirm the private ERP draft endpoint, receipt schema, mapping and unique keys, provision protected storage, choose retention and review access, HTTPS, rate limits and callback policy. Remote hosting and live ERP writes remain outside the local Docker deployment.
