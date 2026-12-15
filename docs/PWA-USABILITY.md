# PWA usability review · 2026-12-14

**Scope.** A clerk receives a supplier invoice, checks it against the original, corrects two discrepancies and exports the result.
This review covers the [standalone PWA](PRODUCT-DESIGN.md). The findings below describe the original walkthrough. The implementation notes record the follow-up changes.

See the [approved desktop design](design/README.md) for the review workspace and [task.md](../task.md) for follow-up work.
The design uses a separate sample invoice to make the source and extracted amounts easy to compare.

**Main finding.** The screen often emphasizes an action the operator cannot use yet. Missing setup leads to Retry, a blocked invoice leads to a disabled Approve button, and successful approval leads back to Review issues. Make the next useful action depend on the document's current state.

## Implementation follow-up

The owner approved [Split Workspace A and page studies 01–03](design/README.md). The remaining studies are proposals.

| Finding | Current PWA behavior | Regression check |
| --- | --- | --- |
| Setup | Home checks the selected provider before processing. A missing key holds files in tab memory. Saving settings never submits them. Review the destination and start manually on return. | `byok` and `src/ui/offline.test.ts` |
| Navigation | Review issues focuses the review panel. Explicit source selection opens a collapsed viewer. Previous and Next move through open issues. | `review-navigation` |
| Correction | The panel opens field and row corrections in place, with a read-only source excerpt when available. Permitted waivers share the Validation dialog. | `review-navigation`, `review-flow`, `validation` and `src/ui/admin.test.tsx` |
| Completion | Clean approval shows a confirmation and return link. Subsequent corrections invalidate approval. | `review-navigation` |
| Daily work | Four daily links precede More tools and Settings. New users can explore samples before configuring extraction. Queue filters survive a round trip within the tab. | `shell`, `search-docs`, `sidebar-layout` and `mobile` |

### Follow-up coverage

An isolated Chrome profile used synthetic provider replies. At 320, 390, 430, 768, 1024 and 1440 CSS pixels, Review issues moved focus and brought the panel into view with the original shown and hidden.
Active evidence follows available source coordinates. The software cannot infer a printed value from a sum, and the mock image does not establish extraction accuracy.
The phone and tablet layouts keep the full viewer above the editor. The excerpt stays visible during correction even when the full viewer is collapsed. Physical keyboard, screen reader and virtual keyboard checks on hardware remain open.
The short header stays pinned during document scrolling. Only the return-to-top button changes visibility with scroll distance. These checks do not certify installation or release readiness.

### Specialist workflows and settings

A first-time operator sees a service picker and one credential field for a hosted provider. The custom service adds an endpoint. Display preferences and local data controls have separate tabs. Advanced extraction inputs and optional evaluation pricing stay collapsed. Settings links to extraction history without adding it to the daily navigation. A manual connection test is the only setup action that checks the provider over the network.

More tools links to five specialist screens. Their headings, navigation, main actions and empty states use the chosen language. Some technical diagnostics, field names and status messages remain in English. On a new installation the validation screen avoids empty result tables and the user can still search the rules.

### Interactive demo

**Explore sample workspace** opens `#/demo/workspace`. Each approval reduces the demo queue by one. Three-way match reports five initial exceptions for PO-2084. The date correction affects only the invoice. Changes are visible across demo routes without mixing in saved records.

Home offers three [guided reviews](../README.md#try-a-demo-without-an-api-key). The invoice checks date and total. The purchase order checks currency and a unit price. The delivery order checks a missing customer and the quantity delivered. Each original is bundled with the app and each extraction is simulated. No provider participates.

Choose **Use** to stage a value with an editable reason or **Edit manually** to supply both. The workspace highlights the active header or line-item issue in the PDF and offers a cropped excerpt. The demo requires clearing all open issues before approval and export, including non-blocking decimal errors. Production approvals retain their existing rules.

Switching samples keeps saved changes in the current tab. Unsaved drafts are discarded. The reset action restarts one sample. Leaving the demo or reloading clears all sample progress. Explicit downloads remain on disk. Outside the demo, the library and review queue only count real uploads. Pending upload selections stay available on return to Home in the same tab.

### Home, Documents and Review Queue

First use leads with the sample workspace. A real upload remains available below it, with extraction options folded away. Returning users see their workspace and can still enter demo mode. The library and queue share a header, upload link, filter layout, count indicators and empty-state guidance. The library reset clears search, type and status together. Review rows show issue counts, page references and upload dates. Tables switch to labeled records below 880 CSS pixels of available card width so an expanded sidebar cannot squeeze the content into narrow columns.

### Desktop review follow-up

At 1440 × 900 with the same public invoice and the total discrepancy selected, the original layout placed every line item below the fold. The revised default layout showed the three rows, four header fields and the highlighted total together. Saved expanded navigation still takes precedence. The active issue stays above the fields so its controls remain easy to find on long invoices.

Verify the automatic rail, the viewer’s hide and restore behavior and the first visible row with `workspace-desktop`. Use `workspace-divider` for pointer and keyboard resizing. The correction form retains its excerpt in both viewer states.

### Public invoice walkthrough

The test used page 120 of the [New Zealand DPMC disclosure OIA-2025/26-0391](https://www.dpmc.govt.nz/sites/default/files/2026-04/dpmc-roia-oia-2025-26-0391.pdf#page=120) as a one-page PDF in isolated Chrome profiles. Three printed amounts sum to NZD 1,496.43. GST is 224.46 and the printed total is 1,720.89.

The test supplied field locations and a simulated extraction with two deliberate errors, a total of 172.89 and a non-ISO date. The first pass exposed missing tax context in the issue card and a long scroll between the original and the edit form. The card now shares its breakdown with the footer. Correct opens the form beside the printed detail and returns focus to review after saving or cancelling.

At 390, 768 and 1440 CSS pixels the reviewer could see the crop, input and save action together. Each run corrected the total to 1720.89 and the date to 2023-12-11, supplied reasons, approved and returned to the queue. Clean JSON retained both corrections and the tax amount. Full JSON recorded two corrections followed by approval. These checks cover the review workflow only. They do not measure model accuracy. No public invoice files are needed for the automated regression suite.

On the three approved business pages, phones use labeled records with the file and action spanning the available width. Sorting stays available above the records.
The dark theme walkthrough at 320, 390, 768, 1024 and 1440 CSS pixels included a long filename, editing, cancellation and returning to the same supplier filter.
Browser emulation and token contrast tests cover only the checked states.

| Shell checks | Result for this change | Evidence or remaining gap |
| --- | --- | --- |
| AP-01 | Pinned header | `top-bar-scroll` and `top-bar-scroll-mobile` verify visibility in both scroll directions and the separate return-to-top action. |
| AP-02–05 | Passed | `sidebar-layout`, `theme-sidebar` and `mobile` cover rail sizing, persistence, tooltip, drawer, focus and responsive containment. |
| AP-06–07 | Passed for the approved pages | `search-docs` and UI tests cover search, filters, sort and paging. |
| AP-08 | Partial | A held upload survives a settings visit. Reload discards held files. No general unsaved-work guard was introduced. |
| AP-09–10 | Passed for appearance and extraction settings | `theme-sidebar` and `byok` exercise persisted configuration. |
| AP-11 | Partial | `shell` checks the deterministic test build in the footer. Deployment metadata was outside this review. |
| AP-12–16 | Not run for release | Service-worker replacement, dirty tabs and offline update failures are outside the visual change. `offline` checks cached app access separately. |
| AP-17–18 | Partial | The viewport and keyboard tests passed. Physical devices, VoiceOver and other screen readers remain unverified. |
| AP-19 | Not applicable | The PWA has no server CRUD endpoints. The background API remains planned. |
| AP-20 | Targeted checks | The mocked flows cover the changed pages and the [E2E guide](E2E.md) lists regression scenarios. |

The changes use existing batch and preference formats. Reverting this presentation and setup change needs no record migration.
No deployment or server change is included.

## Original evidence and proposed fixes

Reproduction used the local working tree at `7c40ba0` with in-progress provider changes, a fresh Chrome profile and the repository's
[mock provider](../scripts/e2e/mocks.mjs). Start at `http://localhost:5173/PWA-IDP-Studio/#/`. Use a long invoice filename and the
`bad` response (date `26/10/2026`, line 10.00, total 12.00). Frequency estimates describe exposure in this flow. They are not usage analytics.

### 1. Show missing setup before upload

**High impact · first run with an unconfigured provider · small change.** On [Home](../src/ui/pages/Home.tsx), the header says Online
and Choose files is enabled. Drop the invoice with no OpenAI key. Only after upload does the workspace ask for a key in Settings.
Its primary action is Retry extraction, which cannot supply the missing key.

**Acceptance.** Distinguish network connectivity from provider setup. Show a direct setup action before extraction when required settings are missing.
Keep the destination visible, allow providers with optional credentials, and let a user return to the pending file after setup without choosing it again.

### 2. Take the reviewer directly to the problem

**High impact · every blocked document on a narrow screen · small change.** Configure the mock provider and retry. In the
[workspace](../src/ui/pages/Workspace.tsx), tap Review issues at 390 × 844. The tab changes, but the page stays at scroll offset 0,
focus remains on the link and the tab starts at y = 1116.5 px. The user sees the same controls and preview. The link handler cancels
anchor navigation and only changes the active tab.

**Acceptance.** A tap or keyboard activation brings the first open issue into view below the header and moves focus to the relevant content.
Repeat at phone and desktop widths, with the viewer visible and hidden. Keep a way back to the original page and field.

### 3. Put correction and exception handling where the error appears

**High impact · date and total exceptions · medium change.** At 1440 × 900, Issues offers View source but no direct edit action.
The reviewer must return to Fields and locate the value. The date card shows `/invoice_date`, `t_1` and `STANDARDS_ISO8601`.
The footer directs users to waive a mismatch under Issues. The Waive button is actually in [Validation](../src/ui/pages/ValidationPage.tsx).

**Acceptance.** Show the affected field and suggested format or the two amounts. Offer a direct link to the editable field.
Keep rule codes under Details. For permitted waivers, link to the matching decision with the existing reason requirement.
Correcting only the date must leave the total blocker in place. Mandatory rules must remain non-waivable.

### 4. Give successful approval a clear ending

**Medium impact · every clean approval in this flow · small change.** Correct the date to `2026-10-26` and total to `10.00`, then approve.
The status reads Approved and Issues (0), yet the orange warning says “0 blockers. This transaction is already approved.” and offers Review issues.
The same warning renders for both unavailable approval and unavailable export.

**Acceptance.** When approval is complete and export is eligible, show a quiet confirmation and offer Export or return to the queue.
Keep genuine export blockers visible. Preserve the [existing eligibility rules](DATA-MODEL.md) and the review trail.

### 5. Give daily work priority over configuration

**Design recommendation · frequent use · medium change.** The [sidebar](../src/ui/nav.ts) presents ten peers, including Review Queue,
JSON Explorer, AI Agents, Validation and Evaluation. On an empty 1440 × 900 home screen three zero counters sit above Recent uploads.
On a 390 × 844 review screen the filename spans three lines and template actions precede the original and all fields.

**Acceptance.** Keep upload, documents and review prominent. Group specialist tools under a clearly named secondary section while preserving URLs and access.
On first use, prioritize setup and upload. On return, show work needing attention ahead of aggregate counts.
In review, move template actions to a secondary menu and make the first exception reachable in one action.

## Original verification scope

| Journey | Viewports and observations |
| --- | --- |
| Start and inspect a blocked invoice | 320 × 720, 390 × 844, 430 × 932, 768 × 1024, 1024 × 768, 1440 × 900. No page-wide horizontal overflow. |
| Recover and find exceptions | Missing-key state at 390 and 1440. Retried after mock setup. Tested touch navigation at 390. Inspected Review Queue and Validation at 1440. |
| Correct, approve and export | Desktop Chrome. Downloaded full evidence JSON, verified Batch 2.0.0, two corrections and one approval. Also exercised an invalid model reply. |
| Accessibility sample | Tab exposed a visible skip link. Error states used text alongside color. Heading and muted text on white measured about 16.3:1 and 7.6:1. Mobile zoom buttons measured 22 × 44 px, worth checking on hardware. |

Provider requests were intercepted. No browser console errors or unexpected destinations were recorded in the completed run.
This was a walkthrough with simulated screen sizes. Real-device touch, screen readers, full keyboard and zoom coverage, live AI,
ERP integration and user completion times remain untested. No automated accessibility suite was installed for this review.
