# Real-browser E2E

## Running

Requires Node 23+ (global `WebSocket` and `fetch`), installed project dependencies,
and Google Chrome. No additional npm dependencies are installed or imported by
the harness. Default executable:
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
Override with `CHROME_PATH` (an executable path, not a command string).

```sh
npm run e2e
npm run test:invoices
npm run e2e -- --only=developer-invoice
npm run e2e -- --only=review-flow
npm run e2e -- --only=review-navigation
npm run e2e -- --only=demo-invoice
npm run e2e -- --only=demo-orders
npm run e2e -- --base-url=https://yapweijun1996.github.io/PWA-IDP-Studio/
npm run e2e:live
```

The local runner invokes the existing Vite binary directly with
`IDP_BUILD_ID=e2e-1`, builds `dist/`, and serves that directory under
`/PWA-IDP-Studio/` on an ephemeral IPv4 loopback port. It does not invoke the
package build/prebuild scripts or type checking. The update scenario builds
`e2e-2` into a separate temporary directory and switches the server root without
changing the origin. Normal builds still use the git SHA unless `IDP_BUILD_ID`
is provided.

Scenarios run sequentially in separate Chrome processes with fresh temporary
profiles. The runner closes Chrome and removes profiles and the temporary build
on normal completion and handled interruption. It leaves the normal `dist/`
build and diagnostic artifacts. A failed assertion never causes a scenario retry.
Only a typed CDP transport disconnect/command timeout gets one retry, using a
fresh profile. A retried success is PASS annotated FLAKY. More than one flaky
scenario fails the entire run. A CDP command is retried once only when its error
contains `Execution context was destroyed`. Rendering, uploads and SW activation
use bounded condition polling, not unconditional sleeps.

Every page attachment enables CDP focus emulation so programmatic `.focus()`
dispatches real focus events even when headless Chrome lacks OS window focus.
The rail tooltip is checked independently on focus and mouse hover.

The service worker uses prompt mode without `clientsClaim`: first visit installs,
the next load is controlled. Offline and update scenarios wait for
`navigator.serviceWorker.ready`, reload once, then require a non-null controller.
The update scenario keeps build A open for a three-second navigation-stability
window after the prompt appears before accepting the update.

Offline contract: once cached, the app shell and stored documents remain available offline, including review, editing, approval and export of stored batches (subject to existing validation gates). Uploads and AI extraction require a connection: each offline drop is refused before storage or processing, with no batch creation, provider request or queue. Home shows a persistent warning that clears when the connection returns or a subsequent upload succeeds.

## Playground

Run `npm run e2e -- --only=playground` with the local Chrome harness. It edits and saves a template, verifies a local preview makes no provider request, runs mocked extraction and OCR, inspects sanitized model calls, checks phone layout, and splits a synthetic three-page PDF using both page and region boundaries. It checks that no document was added to IndexedDB. The tests in `src/lib/playground.test.ts` and `src/lib/windowed.regression.test.ts` cover region isolation, invalid groups and optional columns on later pages.

The same Chrome scenario draws a box with pointer events, switches to generated Python code for an image, and verifies that manual splitting includes the layout download. It also loads the built-in suite, pairs two files with one reference, checks the accuracy denominator, reloads history and restores an old template as a new version. `src/lib/playgroundCompare.test.ts` covers coordinate mapping, reference scoring, statement entries and generated identifiers.

- The browser scenario checks that an insufficient batch cap sends zero requests. The connected server scenario exercises read-only API checks, an extraction submission and polling, request inspection, schema editing without a new model call, a partial budget stop, cost overview, accuracy routing and ERP mapping rollback in an isolated Chrome profile. Run it with `npm run test:playground:server`.
- `npm run fixtures:vendors` builds three fictional supplier layouts. `npm run benchmark:playground:live -- --vendors` checks both providers against 46 reference values per provider and incurs API charges.
- `npm run e2e:playground:live` is an opt-in **billable** check. It builds the app, uses a temporary Chrome profile with both provider credentials from the ignored `.env`, opens the bundled fictional PDF, applies a field location and runs Compare. It expects one transaction and 15 passing checks per model, inspects the displayed API panel and checks that no batch was saved. The browser profile is discarded. This command is excluded from regular checks.

- `npm run fixtures:playground` regenerates three small fictional PDFs with independent reference totals and source hashes in `public/playground`. The immutable 72-case evaluation set is unchanged.
- `npm run benchmark:playground:live` is a separate **billable** check. It runs the three PDFs through the server extraction engine in Auto mode using OpenAI and Anthropic. It prints counts, missed paths, timing and usage. It exits nonzero for extraction errors, missed checks or unexpected transaction counts. Neither live check runs during `npm run check`.

The browser Playground scenario switches between two sample PDFs, marks a new document on page 2 of one file and divides the other in half. It verifies that both plans survive switching files without a model call. The connected scenario inspects the actual submitted retry limit, budget and page plans, reads a job back by ID, checks two virtual pages and renders two tables on a simulated unfamiliar form. These deterministic checks cover UI and contract handling. Measuring recognition accuracy requires separate provider runs against labeled documents.

### Connected Playground

The Chrome Playground scenario also loads the complex form manifest, reorders transaction branches by drag and arrow controls, checks the hold state and switches dashboard sources. The sample snapshot is independent of model history. `npm run server:test` exercises the Node SDK and signed callbacks against local test servers. The Docker verify image runs the same 15 tests with external networking disabled.

The Playground scenario loads the four checksum-verified ImageGen fixtures, checks that a workflow waits for input, runs a simulated extraction and switches to invoice mapping without another model request. The connected test also loads the production Swagger page and checks all eight operations. Run `npm run server:test` to validate the OpenAPI schema. The separate `npm run benchmark:playground:live -- --imagegen` command makes paid requests to both providers.

- `npm run test:clients` executes 24 extraction combinations and nine read examples against a disposable local server with simulated model responses. It requires Node 23, Python 3, sh, curl and jq.
- `npm run e2e -- --only=playground` exercises the field checklist, structure preview, code endpoint selection, grouping controls and existing template flow. The connected mock deliberately merges invoices to test that the page score detects mistakes.
- `npm run benchmark:playground:live -- --splits` uses paid calls on three generated multi-invoice PDFs. See [the page grouping results](PLAYGROUND-BENCHMARK.md#automatic-page-grouping--2026-12-16).

- `npm run benchmark:playground:live -- --mixed` submits six generated PDFs to both providers and may incur charges. Append `--case=inspection` for a single case. A missing check or wrong transaction count yields a nonzero exit. See [the mixed results](PLAYGROUND-BENCHMARK.md#mixed-document-types--2026-12-16).
- In mock mode the connected scenario checks custom field opt-in, header and row conversions, saved request privacy, deletion and replay. Loading a favorite must create zero jobs. An explicit send must create one job with the restored settings.
- `npm run test:playground:server` builds the PWA and a disposable authenticated loopback API. Chrome exercises budget rejection, extraction, editing a mapped field, duplicate protection, JPEG batches, phone width, queue access, disconnect on reload and credential isolation. Model responses are simulated.
- `node scripts/e2e/playground-server.mjs --live` uses the current build and is billable. It reads provider settings only in Node, issues an ephemeral service token and tests one bundled fictional invoice. The temporary server has no ERP connection.
- `npm run benchmark:playground:live -- --scans` runs both providers on three generated JPEGs. The [benchmark report](PLAYGROUND-BENCHMARK.md) describes the checks. Regenerate only with `npm run fixtures:scans` using the macOS STHeiti font or a suitable CJK font file specified by `IDP_FIXTURE_FONT`.

## Invoice regression suite

`npm run test:invoices` runs the focused contract and review tests, then 19 local Chrome scenarios via `--invoices`. The runner refuses to combine that flag with `--base-url`, `--only` or `--real`. Provider calls are intercepted. The suite requires no API keys or private invoice files.

- `developer-invoice` selects the example, uploads a fixture in Targeted mode and inspects line checks and grouped JSON.
- `invoice-line-checks` verifies that an inconsistent price blocks approval until corrected.
- Other scenarios exercise signed charges, multiple documents, statement entries, editable templates, split deliveries, navigation, mobile review and validation.
- The contract fixture builds two documents over three pages and tests both ordinary line items and independent statement entries. These fixtures verify application behavior. They cannot measure real OCR or model accuracy.

## Scenario assertions

| Scenario | Assertions |
| --- | --- |
| `ai-agents` | Saves max turns 3 and disables crop_zoom; agent-tools request omits the disabled tool; persisted run details include steps/outcome; outcome filter, defaults reset and clear-all history removal. |
| `shell` | First-run welcome, sample workspace link, provider disclosure, six enabled links in order with their target hashes, expanded sidebar and build identifier. |
| `split-match` | Process a PO, two deliveries and two invoices through mocked uploads. Select the first of each, include remaining documents, then remove a delivery on a phone. Verify the shortage returns and the five saved batches are unchanged. |
| `server-parity` | Render the same local invoice PDF in the standalone PWA and Node, inject valid and blocked provider replies and compare stored fields, lines, decimal values, issue codes and export eligibility. |
| `tools-zh` | Check Chinese advanced pages and all three Settings tabs on a phone, including horizontal fit and no extraction requests. |
| `invoice-adjustments` | Start with missing charges, verify the signed difference in both languages, reject invalid input, save shipping and a parenthesized discount on a phone, reload, verify both review entries and check no new extraction request occurred. |
| `split-demo` | Add the second delivery and invoice, simulate and repair a unit price error, reset, check English and Chinese layouts and verify no extraction requests or saved batch changes. |
| `guided-workspace` | Persist Chinese, dark mode and teal through reload. Check three samples, five initial differences, six corrections, three approvals, an empty queue, a clean comparison, exit and reset. Confirm storage isolation and no provider requests. |
| `sidebar-layout` | Drawer usability at 320 and 390 pixels; collapsed rail alignment, header spacing, stable toggle position, version tooltip and viewport overflow at 768, 1024 and 1440 pixels. |
| `templates` | Exact Templates h1 route readiness; locked built-ins and standards reference; phone/desktop overflow, including the editor; header/row template creation and editing; built-in duplication; single-template and all-custom versioned Blob JSON export (capture restored afterward); conflict cancellation and import as copy; next-upload Targeted selection and actual header/row extraction matching the existing targeted mock's keys; cancelled and confirmed deletion; Settings link card without the inline editor. |
| `upload-single-image` | In-page canvas PNG dropped through DataTransfer; real extraction and workspace; input_image and the mock key as Bearer token on `/v1/responses`, key absent from URL and body; Home lists batch and all three stat cards show 1; table opens workspace. |
| `targeted-mode` | Targeted extraction renders the selected template's fields and rows; row editing and a new document-only text column survive reload and appear in Clean JSON. |
| `demo-orders` | Check purchase and delivery order corrections, row locations, approval and JSON. Switch between samples, reset one, exit and verify a clean phone session without stored batches or provider requests. |
| `demo-invoice` | Keep an existing upload, clear the mock key and open the sample. Cancel a suggestion, check the simulated total label and single-issue navigation, correct both issues, approve and compare exported JSON. Check reset, row addition, exit, phone review, reload, unchanged stored batches and zero additional provider requests. |
| `workspace-desktop` | Check temporary rail defaults, a long filename, the first visible row, numeric alignment, collapsed viewer space, zoom, crop visibility and overflow at 1024px. |
| `workspace-divider` | Desktop pointer and keyboard resizing, bounded widths and viewport overflow, plus phone stacking and restoration when returning to desktop. |
| `review-navigation` | On a phone, jump to issues with the original open and collapsed. Focus the source and switch issues. Check that the source excerpt and save action fit together in the inline date correction even with the viewer hidden. Waive the mismatch with a reason and verify that another edit clears approval. |
| `review-flow` | Invalid date and mismatched totals block approval with visible reason; readable Issues title; date correction resolves its issue but leaves totals blocking; total correction enables approval; Approved status; Clean/Full JSON differ; v2 envelope keys and references, correction/approval reviews and revision increments; selecting date highlights read-only evidence on page 1; no draw/move/resize control. |
| `validation` | Default and targeted missing-required uploads; Workspace Full JSON issues match stored issues; exact `Validation` h1 route target; cross-batch severity counts and export eligibility; batch/rule filters and transaction links; short-reason refusal; low-confidence reason waiver and persisted review link; waiver survives revalidate-all; audited reopen; missing-required waiver prohibition; revalidate all and retained issue status; catalog search/details; desktop and phone overflow in light/dark. |
| `repair-turn` | First invalid response is repaired by a second request; two invalid responses give a visible error Notice and failed batch with no fabricated transactions. |
| `byok` | OpenAI settings use a synthetic key only in api.openai.com Authorization, never URL/body; key absent from all IndexedDB stores after reload (localStorage persistence is intentionally allowed); missing key holds files in memory with no request or stored batch, and setup requires an explicit start on return; second provider OpenRouter receives mocked 429 and fails without fabricated data. |
| `page-limit` | Generated 25-page PDF with limit 12; thumbnails remain on a horizontally scrollable row; first 12 classified, last 13 pending, blocking PAGE_LIMIT_EXCEEDED, approval/download disabled. Raise limit to 25 and retry the same batch without re-upload. |
| `pdf-fonts` | Generated PDF whose text uses a non-embedded CID font with a predefined CMap (the generated PDFs of every other scenario contain no text or fonts). The preview renders and PDF.js logs no `cMapUrl`/`standardFontDataUrl` warning, proving the font and CMap resources under `pdfjs/` are reachable; without them the text is silently dropped from page images and the text layer. |
| `windowed-multi-doc` | Generated 30-page PDF, six five-page documents, uncertain boundary at page 11, extraction failure for pages 16–20. Reload and Retry make exactly three two-page-or-smaller extraction calls for the failed document. Full page coverage, absolute evidence and document-scoped approval/export blockers. |
| `label-studio` | Windowed 30-page upload; confirm uncertain boundary, split later pages into a document with empty blocked data, merge two documents without losing transactions, assign failed pages, confirm revised boundaries; persisted reviews and valid coverage after edits; split export stays blocked until required data is filled in Workspace. Desktop (1440px) and phone (390px) viewport overflow checks before/after edits and with review dialogs open. |
| `six-page-document` | Six-page document: one segmentation window, one extraction request, one document with first-chunk headers and its row. |
| `migration` | Before first app load, seed actual v1 documents/files database with legacy envelope and PNG blob on an empty same-origin resource; app upgrades and lists legacy batch; second startup does not duplicate it; original document/blob rows remain. |
| `theme-sidebar` | Appearance group labels and timing descriptions; sidebar preference applies on reload without changing the current layout; Light default, Dark persists, System follows live light/dark emulation changes; rail tooltip opens independently on focus and hover. |
| `mobile` | Phone touch/UA, 390×844; Home, Documents, Review Queue, real workspace, Settings and Design system have no horizontal overflow; drawer opens; Tab/Shift-Tab wrap; Escape closes and restores trigger focus. |
| `offline` | Active/controlling SW; stored upload; CDP offline reload renders shell and Offline pill; stored transaction opens; dispatch-only offline drop shows an explanation, sends no provider request and leaves IndexedDB batch count unchanged; CDP online recovery shows Online pill, processes a new upload and clears the offline Notice on Home. |
| `sw-update` | Active build A; switch server to build B; update prompt without automatic navigation; Update now produces updating-loader text before unload; exactly one navigation and build B footer; worker settles without another pending update. |
| `settings-updates` | Current version check, waiting update discovered from Settings, no automatic activation, explicit update produces exactly one navigation. |
| `top-bar-scroll` / `top-bar-scroll-mobile` | The header stays pinned in both directions. Desktop rail alignment survives collapse and expansion. The independent scroll-to-top control appears after one viewport, clears the toast and returns to the top, including with reduced motion. |
| `top-bar-boundaries` | Phone drawer focus and scroll lock, desktop breakpoint transition and return, Escape focus restoration, and header visibility while the Design system dialog, menu and popover are open. |
| `unknown-route-update` | Unknown route without an update renders Page not found; route-owned update check discovers build B without a test-side update call; shared explicit prompt activates only on Update now and navigates exactly once; Home/Documents recovery. |
| `install-integrity` | Mixed worker/build-info deployment rejects the candidate, preserves active build A and its caches, and shows no prompt; consistent build B is discovered on retry; precache keys are query-free. |
| `search-docs` | Two real uploaded batches; filename search and clear on Home/Documents; ascending/descending Documents sort with aria-sort and actual row order; delete dialog preserves data before confirmation and after Cancel; confirm deletes only chosen upload. |
| `json-explorer` | Default mock upload; tree roles, initially expanded top-level batch/transactions and `/transactions/0/data` expansion; invoice substring search with asserted next/previous wraparound; origin-scoped clipboard permission grant and visible pointer-copy success confirmation (no clipboard read); permission reset; fresh valid state; no overflow for either batch; windowed 30-page batch opens and accepts a scope click within two seconds. |

All local scenarios also reject uncaught page exceptions and `console.error`.
CDP Log entries, including intentional HTTP 429 resource errors, are retained in
artifacts but are not treated as JavaScript console calls. The suite asserts
observable behavior; it does not import app code, expose new production hooks,
or patch the extraction/storage implementation.

The `route` helper matches an exact `h1`, not arbitrary body text. Validation's
route heading is `Validation`; `Export eligibility` is a subsection (`h2`) and
must be checked separately with `text`. Waiting for that subsection as an `h1`
never succeeds, even when the page mounts correctly. Revalidation checks also
wait for the action to be enabled again before inspecting persisted batches.

The Full JSON checks are deliberately a bounded contract smoke, not a second
implementation of the entire AJV/reference validator. They check required
keys, schema version, page count, document/evidence references and review history.

## Network isolation and mocks

CDP Fetch interception is enabled before application navigation, matching every
page request rather than just provider endpoints. Local runs continue only
requests to the server's loopback origin. These provider hosts are
intercepted and fulfilled, never continued onto the network:

- `api.openai.com`
- `openrouter.ai`
- `generativelanguage.googleapis.com`

Other HTTP(S) destinations are blocked and recorded as run-failing violations.
Unknown provider endpoints are also failures, not synthetic success. Chrome's
background networking, extensions, sync and component updating are disabled.
The app's worker precache is same-origin; provider calls originate in the page.
This is application-request isolation, not an operating-system network sandbox.

Mocks support CORS OPTIONS and Responses SSE events: response.created, output_item.added,
content_part.added, output_text.delta/done, content_part.done,
output_item.done and response.completed with usage. Fixtures cover valid
purchase invoice, non-ISO date with totals mismatch, invalid-then-valid repair,
two invalid replies, and HTTP 429. Every intercepted provider request records
URL, method, headers and body in memory for assertions. Only the fake token/key
are used; no environment credentials are loaded. Raw request bodies/headers
are not printed or saved. Artifact text redacts Bearer tokens and key patterns;
password controls are hidden before screenshots.

## Read-only deployed subset

`--base-url` normalizes the trailing slash, skips building/serving locally and
runs `live-read-only`. It never uploads, seeds IndexedDB, changes settings or
types credentials. It checks Home, disclosure/navigation/footer, a fetched
manifest, active SW registration, Design system, no console/page errors, and
horizontal overflow on phone/tablet/desktop Home and phone/desktop Design.
The deployed build ID need not equal the local deterministic fixture ID.

Only GET/HEAD requests to the supplied origin are allowed through. Provider
calls, cross-origin destinations and same-origin mutations are blocked and fail
the run. No live gateway draft is sent. All local scenarios are reported
SKIP with an explicit live-mode reason. `--only=live-read-only` is supported
with `--base-url`; local mode accepts any registered local scenario name.
Unknown names/options fail instead of silently running no tests.

## Diagnostics and verification status

Summary output contains PASS/FAIL/SKIP, reasons, flaky annotation and artifact
path. Exit status is 1 for any failure or more than one flaky scenario.
`artifacts/e2e/<timestamp>/report.json` is always written when reporting succeeds.
Each failed attempt saves `screenshot.png`, `dom.txt` (HTML and visible text),
`console.json`, and `failure.txt` with a stack. Artifact capture errors are
recorded without replacing the original scenario error. Capture can be partial
when the CDP socket or Chrome process has already died.

No local scenario is pre-skipped for an application bug. A missing required
behavior is an assertion failure; production sources are outside this task's
edit scope. The suite observes the visible updating loader before reload,
without inventing an overlay hook. The no-loop check covers worker settlement
and a two-second condition-polled navigation stability window, not an unbounded
observation of future scheduled navigations.

Post-B3 selector audit: checked scenario/helper selectors against `src/ui/**`
and `src/ds/**`. The sidebar reason now resolves `aria-describedby` with
`getElementById` (IDs include route punctuation), independently of badge text
and visibility. The single-row stats layout retains the `dl`/`dt`/`dd` contract;
the remaining route, field, table, tab, evidence, menu, drawer and tooltip
selectors still match their components.

Shell-repair verification: `scripts/e2e/scenarios/index.mjs` passes
`node --check`. The full runner was launched directly through Node without a
shell, but this tool runtime denied writes to `node_modules/.vite-temp` and
`artifacts/e2e` with `EPERM` before browser scenarios ran. A separate shell
scenario smoke against the existing `dist/` was also attempted without a build;
the runtime denied the loopback server's `listen` with `EPERM`. No new browser
passes are claimed.

Every scenario starts on OpenAI with the mock key (`scripts/e2e.mjs` seeds the settings unless a scenario saved its own), because a new install has no keyless provider. The retired demo endpoint is no longer mocked.

## Install integrity and CDN propagation

The worker is built with `injectManifest`. `build-info.json` contains the same
build ID as the footer and is excluded from the precache. Install first fetches
this identity with `?v=<BUILD>` and `cache: 'reload'`. Network/HTTP failures,
invalid JSON, missing identity and mismatched build IDs reject installation.
Only the candidate cache is deleted; the active worker and its cache keep
serving. A later update check retries the rejected worker.

Workbox's normal revision URLs are not the deployment identity check. This
worker uses null revisions for canonical query-free cache keys, a build-scoped
cache with a per-build-invocation suffix, and a fetch plugin that adds
`?v=<BUILD>` and forces reload for every precache request. Cache lookups ignore
query parameters. The identity request always uses the network, never the
worker's precache. Candidate caches are isolated even when rebuilding the same
git SHA. Obsolete shell caches are removed only after successful activation.

GitHub Pages can expose mixed deployment files during its approximately
10-minute CDN propagation window. A rejected update is intentional: keep using
the active version and check again after propagation. Startup and visible-tab
checks use the existing approximately 10-minute throttle; Settings and unknown
routes request a check without that automatic-check throttle. No check activates
a waiting worker. Update now retains the loader and single-reload lifecycle.

AppShell scrolls with the document. The sticky header stays visible at every scroll position.
Reduced motion disables smooth scroll-to-top. The top safe-area surface uses the theme's opaque
`--topbar` color. Scroll-to-top clears the measured toast/update prompt bounds.

These additions require the wrapper's typecheck, unit, SSOT, icon, build and
real-Chrome runs. No passing verification result is recorded here.

JSON Explorer clipboard regression: the headless driver focuses the page but does not grant clipboard permissions by default, and helpers invoke controls through DOM clicks. Denied clipboard access prevented the expected success confirmation; an unresolved Clipboard API permission request could also prevent the old fallback from running. The shared copy helper now attempts synchronous legacy copying first, bounds the modern request to one second, and exposes manual-copy text on failure. The scenario grants clipboard permissions only around its copy assertion and checks the visible success confirmation. Unit coverage includes legacy success, modern success, denial, absent API, unanswered permission requests, focus restoration and exact manual-copy contents. Additional coverage exercises export serialization, targeted/Auto transaction shapes, unknown-transaction refusal, scope selection, search cancellation/wraparound and escaped/control-character pointers.

The fix round was reviewed statically only; no commands or checks were executed by the assistant. The wrapper must verify typecheck, unit tests, SSOT, icons, build, desktop/phone rendering and the two-second Chrome responsiveness assertion.

Explorer fix round 2 adds unit regressions for initial top-level expansion with lazy deeper data, batch switching, an empty Transaction scope with no mounted tree and disabled download, and removal of transactions while inspecting a batch. The Chrome scenario now starts with `/transactions` already expanded and explicitly expands only the transaction and its data. Execution remains delegated to the wrapper; no passing result is claimed for these changes.
