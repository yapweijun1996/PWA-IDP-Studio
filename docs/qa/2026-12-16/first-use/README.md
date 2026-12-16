# Can a new user finish an invoice?

**16 December 2026 · IDP Studio 0.2.0 release candidate · End-to-end usability review**

A new user can finish the guided invoice. Uploading an original, recovering from setup and identifying exactly what was exported are difficult. Fix the risk of exporting a different value from the one on screen first. Then let users resume the work they started.

## What happens after one tap?

| Starting in Documents | After choosing Upload documents |
| --- | --- |
| [![Empty library with a prominent upload button](17-mobile-documents.png)](17-mobile-documents.png) | [![Home after the tap with a prominent demo action and no visible file picker](18-mobile-upload.png)](18-mobile-upload.png) |

At 390 × 844 the file selection button starts at y=928. A user who just chose Upload sees the demo as the primary action. There is no file chooser, focus change to the upload area or explanation for the detour. A second search for the upload control is required.

## Who tested what

Three independent AI reviewers each used a fresh Chrome session and a separate role. The lead repeated critical journeys in a fourth isolated session and opened an actual downloaded JSON file. These observations establish reproducible interaction problems. There were no recruited participants, satisfaction survey or population-level success rates.

- The candidate was tested locally using Vite on top of commit `877bff9` and the production bundle identified as `e2e-1`. The latter is an isolated test build ID. The screenshots predate publication.
- The first-time reviewer used Chinese at 1440 × 900 and 390 × 844. The invoice reviewer used English at 1366 × 768. The developer used 1440 × 900. The lead used English at 1366 × 768.
- Inputs were bundled INV-1048, fictional PNGs, a three-page [sample PDF](../../../../public/playground/stress/pi-70123.pdf), the three split tests and the 100-form suite. These walkthroughs made no paid extraction requests or ERP writes. The lead observed zero external HTTP requests in the local walkthrough.
- **Pass** means the narrow goal was achieved. **Friction** means the user succeeded after a detour or unclear feedback. **Fail** means work was lost or the result contradicted the apparent state. Click counts exclude switching language, scrolling and waits.

## Task outcomes

| Role and goal | What happened | Result |
| --- | --- | --- |
| New user, try an invoice from an empty library | Upload documents → Invoice → Proceed → Use date → Save → Use amount → Save → Approve → Export → Clean JSON. Ten actions. The downloaded demo-INV-1048.json contained 2026-10-26, 100.00 and two rows. | Friction |
| New user, upload a personal file without a key | Home kept the selected file through Settings. Documents still showed zero uploads. Returning Home in the same tab recovered it. | Friction |
| Reviewer, find the pending invoices | Review Queue showed zero before Proceed and three afterward. No sample issues appeared on the original preview, as intended. | Friction |
| Reviewer, correct and approve | From Home, select Invoice → Proceed → Review Queue → INV-1048 → Use date → Save → Use amount → Save → Approve → Documents. Ten actions. The demo library showed one approved document and two pending. | Pass |
| Reviewer, export the displayed date | Clean JSON contained the previous saved value. Switching fields discarded the unsaved change. | Fail |
| Developer, find reference results | One selection from Home opened [the 100-form comparison](benchmarks-1440.png). Per-document results and the alternate three-form set were available without credentials. | Pass |
| Developer, run an existing suite after setup | Loading 100 files succeeded. Opening Settings and using Back discarded the batch. A separate three-file test also lost a draft template. | Fail |
| User, check for updates | The production bundle reported the current version after the manual check. Vite initially reported a missing worker. See the engineering checks below. | Pass on production bundle |

## Findings and acceptance tests

### P1 · Protect the version being exported

**Reproduced [UX-01 and UX-02](../README.md#ux-01).** Approve INV-1048, open Invoice date, enter 2026-10-27 and choose Export → Clean JSON without saving. The screen still says Approved. The downloaded `invoice_date` is `2026-10-26`. Then select Supplier name and reopen Invoice date. The draft is gone.

| Draft when exporting | Reopened after switching fields |
| --- | --- |
| [![Draft shows October 27 with the export choices open](draft-export.png)](draft-export.png) | [![Date has returned to October 26](date-return.png)](date-return.png) |

**Retest** every export and Copy with a dirty, saving, failed and cancelled correction. Ask users to save or explicitly discard first. Compare the saved value with the downloaded value. Switching fields, rows and documents must preserve the draft or ask for a decision.

### P1 · Keep the upload in view

The Documents action routes to the top of Home. With a file selected, Home shows a [waiting file](file-waiting.png) and an empty recent list. [Documents shows zero](after-selection.png) with no indication of pending work. The empty table counts stored batches correctly, but the interface never reconciles those two states. This repeats [UX-07](../README.md#ux-07).

**Retest** at 390 × 844 and 1440 × 900. One tap should open a picker or focus a visible upload control. Pending files should show their names, tab-only lifetime, setup action and discard option on both screens. Test Back and refresh separately. Never start a model request just by returning from setup.

### P1 · Return to the prepared batch

From Benchmarks choose Open batch tests → Load 100 stress tests. At 1440 × 900 the seventh suite button starts at y=978. The disabled Run button has no nearby setup explanation. Click the Settings link above and go Back. The batch has been cleared. In a separate session load the split tests, use Single file → Build a schema → Add field → Line items → Apply field and return to Batch tests. The draft and three files disappear on the same settings detour. This extends [UX-03](../README.md#ux-03) and [UX-06](../README.md#ux-06).

| Prepared with 100 documents | After Settings and Back |
| --- | --- |
| [![Run batch shows 100 files](stress-end.png)](stress-end.png) | [![The batch screen has returned to its initial state](prod-returned.png)](prod-returned.png) |

**Retest** by loading the suite directly from the selected results, adding a row field and setting a budget. Show the missing prerequisite beside Run. Preserve the mode, files, answers, template, page groups and budget during setup. Verify cancel and return without a provider request.

### P2 · Make sample boundaries explicit

The same Review Queue label opens [the empty personal queue](03-pre-queue.png) before Proceed and [three sample records](05-queue.png) afterward. On the individual invoice, Exit demo clears changes without explaining the consequence. Reopening the demo [restores the exercise](17-reset.png). Sample isolation is useful. The transition needs explanation.

**Retest** with one real saved file and three simulated files. Users should know which space they are in before opening the queue and which edits will disappear before leaving. Keep the preview free of simulated warnings.

### P2 · Separate correction, export and approval

The [export menu](22-mobile-preapproval.png) opens with three disabled formats and no in-menu reason before correction. “Use” fills a draft and still requires Save. After both corrections, [export is available before approval](23-mobile-before-approval.png). Clean JSON downloaded before and after approval was identical in the exercise. [Demo complete](10-approve.png) appeared with two sample documents still pending. This is confusing status feedback. The test establishes no ERP authorization defect.

**Retest** by identifying the remaining corrections, whether the current file is approved and what each format includes without opening a download. Show progress for the batch separately from completion of a single invoice.

### P2 · Distinguish a loading original from a missing one

The reviewer saw “Page preview unavailable” while the app requested a comparison to the original. On a busy local machine the message was visible from about 0.33 to 4.08 seconds, and the [original appeared](19-settled.png) by 4.49 seconds without intervention. This is one observation under load. It gives no production latency estimate.

**Retest** with delayed rendering and a genuine render failure. Show loading until rendering resolves, then offer a retry only on failure.

## Engineering verification

The automated suite uses fresh browser profiles and mocked extraction responses. It checks route behavior, a simulated extraction, local history, responsive navigation, downloads and service-worker upgrades. It does not determine whether a new user knows where to click. The saved [benchmark](../../../../docs/PLAYGROUND-BENCHMARK.md) measures reference checks, a separate question from task usability.

The initial run passed 56 of 57 scenarios. The collapsed-sidebar check looked for a static version label after it became an interactive button. The updated check requires a focusable update button with its version in the accessible name, the keyboard tooltip, the same alignment checks and no horizontal overflow.

The next full run passed 56 of 57. Sidebar layout, keyboard focus, version discovery, a full-screen update placeholder, one reload and mixed-build rejection all passed. The failure moved to evaluation. A user selected one private document, but the button showed 72 built-in cases. The test stopped before submitting. Two deterministic tests reproduced delayed registry and delayed manifest responses independently. Both failed before the patch and passed after it.

The selection fix keeps the user's choice when the registry arrives and ignores stale manifests. A production rebuild passed [six focused Chrome scenarios](chrome-retest.json) covering the failing private set, the built-in set, leaderboard, benchmark page, extraction history and sidebar. These are separate runs. The usability findings above remain open.

[V0.2.0 on Pages](https://github.com/yapweijun1996/PWA-IDP-Studio/actions/runs/49803670096) passed 1,289 unit tests and a read-only public smoke test. Manual update checks succeeded in both the installed build and the corrected Vite development flow. The English and Chinese benchmark views showed 6,721 matching checks per model. The 100-file results are an existing snapshot. The review did not rerun either paid model or test a real local LM Studio model.

### Release follow-up

The [0.2.1 deployment](https://github.com/yapweijun1996/PWA-IDP-Studio/actions/runs/49805097463) passed 1,291 tests. In an isolated browser on GitHub Pages, build `58bfbd4` detected `5c17258` and displayed **Update now · v0.2.1**. There were zero navigations before approval. The loading placeholder covered the entire 1366 × 768 viewport and exactly one navigation installed the new version. The read-only hosted smoke test also passed. Live mode intentionally excludes the 57 local scenarios.

The [complete local 0.2.1 run](chrome-full.json) passed 56 of 57, including the private-set test. During activation the test helper read the text of a document whose body had not mounted yet. The failure capture showed the new build. After making the helper wait for the body, [the upgrade retest](chrome-update.json) passed with the original full-screen, target-version and single-reload assertions. This establishes coverage across separate runs. The remaining P1 findings are still open.
