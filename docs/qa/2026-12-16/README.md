# IDP Studio · End-user E2E review

16 December 2026 · [Build 58b25b9](https://github.com/yapweijun1996/PWA-IDP-Studio/tree/58b25b9e0d4637821ddcad01dba2cca0d6185220) · [Open the app](https://yapweijun1996.github.io/PWA-IDP-Studio/) · [Fix backlog](../../../task.md#end-user-e2e-follow-up)

**A reviewer can download a different date from the one visible in the editor.** The editor showed October 27. Clean JSON still contained October 26. Clicking another field silently cleared the correction. In a separate test, following the app’s own Settings link erased work in the Playground.

Fix the handoff from editing to exporting first. Then keep work intact across field changes and setup. The current app already has two useful patterns to reuse. Home holds pending files in the tab during setup, and the mobile issue card shows the source beside a proposed correction.

| While editing an approved invoice | After switching fields and coming back |
| --- | --- |
| [![Date editor shows October 27 with the export menu open](normal-dirty.png)](normal-dirty.png) | [![Date has returned to October 26 without a decision](normal-return.png)](normal-return.png) |
| [Downloaded JSON shows October 26](while-editing.json) | [After explicitly saving, JSON shows October 27](after-save.json) |

## What was tested

One evaluator used the visible controls in a fresh browser as a first-time invoice clerk, returning reviewer and developer preparing a test. This is a task walkthrough with controlled negative tests. There were no recruited participants, support analytics or timed user sessions. Step targets below are proposed usability goals. Counts exclude scrolling and viewport changes.

- **Hosted app.** Playwright CLI on GitHub Pages, English/light at 1366 × 768 and Chinese/dark at 1440 × 900, plus both languages at 390 × 844. The phone tests used a narrow browser viewport. The Chrome suite also emulates touch. No physical phone was used.
- **Local app.** The same source revision built as `e2e-1`, fresh Chrome profiles, intercepted model calls and a synthetic PNG. The ordinary upload and approval path used the real workspace and browser downloads. The extra edit/export probe ran at 1440 × 900.
- **Files.** Built-in INV-1048, [one-page invoice](../../../public/playground/stress/pi-70100.pdf), [three-page invoice](../../../public/playground/stress/pi-70123.pdf) and the [100-file suite](../../../public/playground/stress/suite.json). The hosted walkthrough loaded the batch locally without running paid extraction. No private invoice, live model key or ERP write was used.

### Seven journeys

Pass means the named goal was met. Friction means completion required a workaround or confusing detour. Fail means an expected result was lost, blocked or misleading. These are task judgments, separate from the automated assertions.

| Goal and proposed target | What happened | Result |
| --- | --- | --- |
| 1. From [Home](home.png), choose a PDF and find it after visiting Settings. No second file selection. | Home retained the file. Documents showed zero uploads with no way to identify the waiting file. Returning to Home restored it. | Friction · UX-07 |
| 2. From the sample invoice, correct two issues, approve and download in seven actions. | Use date → Save → Use total → Save → Approve → Export → Clean JSON is a seven-action path. The walkthrough also tried Export before approval and an incorrect manual date. A wrong calendar-valid date could finish the exercise. | Fail · UX-04 |
| 3. From an approved invoice, change a date and download. The exported revision must be unambiguous. | The draft and exported day differed in demo and ordinary review. Saving first produced the expected download. | Fail · UX-01 |
| 4. Edit two fields in sequence. Preserve the first draft or ask before replacing it. | Opening Supplier name replaced the date draft. Returning showed the old date. | Fail · UX-02 |
| 5. Prepare a schema, split or batch, follow Settings and resume with one Back action. | Three distinct attempts returned to the empty Single file page. The unsaved template, page plan and 100-file selection were each lost. | Fail · UX-03, UX-06 |
| 6. Connect the hosted Playground to local Docker, or receive an actionable explanation after one attempt. | A healthy local service could not be reached from this origin. The message suggested checking the key and port. | Fail · UX-05 |
| 7. At phone width, connect a workflow condition and save it. Show reachable destinations after one port tap. | Panning revealed the targets. The saved version 3 recipe contained the intended Hold branch. | Friction · UX-08 |

## Findings and retest criteria

Priority reflects impact, exposure and estimated effort. P1 means protect data or prevent substantial rework first. P2 means a misleading result, setup block or costly detour in a specific path. P3 covers discoverability and language polish. Exposure describes the trigger, not measured user frequency. S, M and L are relative engineering estimates.

| ID | Priority | Impact | Exposure | Effort |
| --- | --- | --- | --- | --- |
| [UX-01](#ux-01) | P1 | Wrong revision downloaded | Export while editing an eligible transaction | S |
| [UX-02](#ux-02) | P1 | Unsaved correction disappears | Moving between editable fields | M |
| [UX-03](#ux-03) | P1 | Setup discards prepared work | Three different Playground setup paths | M |
| [UX-04](#ux-04) | P2 | Training can certify an incorrect answer | Manual demo correction | S |
| [UX-05](#ux-05) | P2 | Connection blocked with wrong recovery advice | Hosted app with default local Docker | S |
| [UX-06](#ux-06) | P2 | Disabled run has no nearby explanation | Unconfigured mobile batch | S |
| [UX-07](#ux-07) | P2 | Waiting file appears missing | First upload without a configured provider | S |
| [UX-08](#ux-08) | P2 | Destinations outside visible canvas | Narrow screens | M |
| [UX-09](#ux-09) | P3 | Mixed-language instructions and accessible names | Chinese review and schema editing | S |

### UX-01

**Export can silently use an older value.** In the local workspace, upload the synthetic `invoice.png` using the default [mock invoice](../../../scripts/e2e/mocks.mjs), approve it, edit Invoice date from 2026-10-26 to 2026-10-27 and leave the editor open. Select Export → Clean JSON. The file contained the 26th. Re-entering the 27th and saving before export produced the 27th. The saved change returned the transaction to Validated with Approve available again.

This also reproduced on the hosted demo. After approving the 25th in UX-04, type the 26th and export without saving. Compare the [visible draft](dirty.png) with the [actual download](demo-while-editing.json). No warning appeared. The normal workspace probe reported zero console errors.

[Workspace](../../../src/ui/pages/Workspace.tsx#L124-L126) serializes the committed transaction. [The action bar](../../../src/ui/pages/Workspace.tsx#L309-L316) checks editing and saving for Approve, while Copy and the three JSON options use eligibility. Clean JSON was directly exercised. The other formats and Copy share the risk by inspection.

**Retest.** With a changed header or line item, Copy and all three menu items must require a save or explicit discard before proceeding. Explain why near the controls. Prevent exports during saving or after a failed save. After success, compare the downloaded field with the committed value and verify approval is recalculated. Cancel must leave the original revision unchanged. Do not auto-approve or silently export the draft.

### UX-02

**Another field can replace an unsaved correction.** On the ordinary invoice, type the 27th, open Supplier name and reopen Invoice date. The [editor returned to the 26th](normal-return.png). The previous value and reason have one owner in [editField](../../../src/ui/pages/Workspace.tsx#L199-L206). Opening another editor initializes both from scratch.

**Retest.** Change the date and reason, then select another field, a row cell or another document. Offer Save, Discard and Keep editing when a draft differs. Keep editing restores focus with both inputs intact. Save proceeds only on success. Untouched fields should still switch in one action.

### UX-03

**Following Settings discards Playground work.** Start in More tools → Developer Playground with no provider configured. Run these as separate tests, using the Settings link beside the model and browser Back.

1. Load the example with answers. Build from sample, rename the template and add `due_date`. The [six header fields and template name](schema-added.png) disappeared on [return](schema-lost.png).
2. Select `pi-70123.pdf`, enable Manual split and start a document on page 2. The selected file and page plan disappeared.
3. Load 100 stress tests, set the batch budget to 0.30 USD and repeat the detour. Single file opened. Selecting Batch tests again showed neither the batch nor its budget.

[Playground](../../../src/ui/pages/Playground.tsx#L42-L60) and [BatchTests](../../../src/ui/playground/BatchTests.tsx#L64-L68) own the temporary state. The [Settings link](../../../src/ui/pages/Playground.tsx#L360) takes the user out of that view. Home already demonstrates a [return path](settings.png).

**Retest.** Provide connection setup in place or retain the current session in memory through the settings round trip. Restore mode, inputs, page, splits, draft fields and budget on cancel and success. Never submit automatically. Keep files out of persistent storage and clear them on explicit discard or reload. If restoration is impossible, warn before leaving and offer a way to save the template.

### UX-04

**The demo can teach that passing validation proves source accuracy.** In INV-1048 choose Edit manually for the date. An [impossible February 31](zh-invalid.png) kept both issues open, but the prompt only repeated the format rule. Enter 2026-10-25 with a reason, accept 100.00 for the total and approve. The [source shows October 26 beside the approved 25th](wrong-approved.png). In a separate correct run, the [ready message](mobile-after.png) permitted Clean JSON before the sample was approved.

**Retest.** In the guided exercise only, distinguish an invalid calendar date from a valid date that differs from the known sample. Require the correct practice answer before congratulating the user. State separately whether the transaction is exportable and whether the reviewer has approved it. Preserve real reviewers’ authority to correct data and the existing production export policy.

### UX-05

**The connection error points users at the wrong settings.** On GitHub Pages choose Local server, enter port 8788 and a non-secret placeholder. The browser denied loopback access before credentials could be tested. The [message](local-empty.png) still asked the user to check the service, port and API key. The screenshot was taken after clearing the placeholder.

Independent checks showed that local health responded with zero running and queued jobs. An OPTIONS request to `/v1/capabilities` returned 403 `origin_denied` for the hosted origin and 204 for `http://localhost:5173`. These are separate browser and server boundaries. [The connection form](../../../src/ui/playground/LocalConnection.tsx#L16-L28) collapses failures into one message.

**Retest.** Before prompting for a token on the hosted page, explain that the default Docker setup expects a locally served app. Offer the documented local startup path. Distinguish a known 401 from an unreachable service and avoid claiming a specific cause when the browser hides it. Keep the existing origin restrictions. No real credential was tested from Pages.

### UX-06

**A large batch separates the action from its prerequisite.** At 390 × 844, the 100-file suite loaded from the [batch page](phone-run.png). The disabled Run button was at about y=1,257 in the viewport just after loading. Its setup hint was above the visible area. Scrolling to Run showed the budget and charge warning but no nearby reason it was unavailable.

**Retest.** Put a short reason and a safe setup action immediately beside the disabled Run button. Show loading progress and the selected count. At phone width the user should be able to identify the next step without scrolling back to the provider header. Verify the batch survives setup under UX-03.

### UX-07

**Pending and stored files look like competing answers.** Select `pi-70100.pdf` on [Home](home.png) without a key. The [waiting card](upload.png) and [return link](settings.png) correctly preserved the file. Documents then showed [0 uploads and No uploads yet](docs.png). Upload documents returned to the existing selection. No saved file was lost.

**Retest.** Keep the stored count accurate. Show a separate “1 file waiting in this tab” notice and Resume action in Documents. Distinguish choosing a file from sending it for processing. Replace “BYOK” in the first warning with plain language. Verify discard and reload remove the notice.

### UX-08

**The phone workflow asks for a target outside the view.** Open Workflow → Transform → Open workflow canvas → Add condition. Select Yes. The [board](phone-port.png) measured 306 CSS pixels wide for 846 pixels of content. All four terminal buttons started at viewport x=558. [Horizontal panning](phone-dest.png) exposed destinations. Selecting Hold and opening Reuse workflow → Save workflow produced `with_rows`, Yes → Hold and No → Grouped in the downloaded recipe.

**Retest.** At 390 px, offer a reachable destination list when a port is selected, including its current destination. Keep keyboard operation, cycle prevention and the version 3 route intact. Make Save workflow discoverable from the canvas.

### UX-09

**Chinese labels switch language mid-task.** The Chinese accessibility tree included “Edit 发票日期”, “详情 for 发票日期” and “Original 发票日期 area on page 1”. The [sample schema editor](schema-added.png) displayed English preset labels among Chinese controls. These are app-generated labels. Source invoice text and developer keys should remain unchanged.

**Retest.** Check the visible sample labels, accessible button names, excerpt text and validation feedback in both locales. Preserve user-authored labels and machine keys such as `invoice_date`.

## What to keep and what to verify next

| Check | Evidence and judgment |
| --- | --- |
| Orientation and language | Partial. The sample and personal files are separated. “BYOK” and three unlabeled-by-purpose JSON choices require prior knowledge. |
| Status and recovery | Fail. Drafts can disappear and pending work is invisible in Documents. Committed corrections correctly trigger reevaluation. |
| Error prevention | Partial. The two initial blockers disabled approval and JSON downloads. An open draft did not block an older export. |
| Keyboard and focus | Sampled pass. Tab → Skip to main content → Enter → Tab reached Explore sample workspace. Escape closed the mobile navigation and returned focus to its toggle. |
| Evidence and touch | Sampled pass. [Review issues](mobile-issues.png) placed the source amount and suggested correction together. The header controls measured 44 × 44 CSS pixels and mode choices were 44 px tall. Canvas destinations still needed panning. |
| Contrast and state | 325 token tests passed across six theme/accent combinations. Text accompanied warning and approval states. This does not establish full screen-reader or visual accessibility conformance. |

### Verification record

- `npm run e2e` completed [54 Chrome scenarios](chrome-results.json) with zero failures, skips or flaky retries. Coverage included upload formats, multi-page grouping, review, search, offline use, updates, themes, mobile and workflow routing. The [runner](../../../scripts/e2e.mjs) normally preconfigures a mock key. This explains why a clean-profile setup detour needs a separate check.
- `npm test -- src/ds/contrast.test.ts` passed 325 checks. `npm run e2e:live` ran the read-only hosted smoke case. The 54 local scenarios are excluded from that mode.
- The walkthrough used a separate isolated browser. Output values were checked by parsing downloaded files. The synthetic PNG supplies a controlled edit test, not an OCR accuracy measurement. No financial data was posted. Live provider quality, prolonged offline use, physical mobile devices and external ERP behavior remain untested in this review.

**Release check for the next UX change.** Repeat UX-01 to UX-03 in a fresh profile, then run the seven journeys and regression suite. Capture the saved value, the downloaded value and the state after Back. Keep the work items open until these observations agree. This review changes documentation only.
