# IDP Studio workflow prototype

[Open the interactive prototype](index.html) from this checkout, either directly or through the local development server. Start in Chinese and switch to English with EN. This is an isolated design proposal for the [first-use review](../../qa/2026-12-16/first-use/README.md). The [production PWA](https://yapweijun1996.github.io/PWA-IDP-Studio/) implements the workflow.

## Decisions to test

Can a first-time visitor finish one invoice without instructions or an API key? Can a reviewer tell which version will be downloaded? Can a developer choose a file, configure page grouping, visit setup and continue with the same choices?

| Person | Available actions | Boundary |
| --- | --- | --- |
| Visitor | Start with any of three sample PDFs, inspect a source, correct, approve and export | Fixed practice answers and in-memory progress only |
| Reviewer | Edit a value and optional reason, keep or discard a change, download a named revision | A sample approval has no effect on personal records |
| Developer | Preview a local file, select fields and grouping, download a configuration example, inspect recorded benchmarks | Simulated connection and batch controls. No credentials, model requests or ERP writes |

These are task perspectives. The prototype has no account or permission system.

## Screen map and handoff

| Screen | Content order and transitions |
| --- | --- |
| Home | Try invoice or choose file → three examples → benchmark results |
| Sample workspace | Approved count → select or resume a document → reset only with confirmation |
| Preview | Original and purpose → explicit Start review. Opening or refreshing a deep link to an unstarted sample returns to preview. |
| Review | Original with evidence beside one comparison → accept or edit → approval → export. At phone widths show a source detail inside the comparison and keep the full original below. |
| Export | Approval state and revision → JSON or CSV → preview. Draft exports keep their own status and filename. |
| My files | Direct picker → pending filename → resume. Cancel replacement retains the first file. Removal requires confirmation. |
| Extraction | Local preview and grouping beside document, line and total field choices → model dialog → return or download selection. |
| Benchmark | [Recorded 100-file comparison](../../PLAYGROUND-BENCHMARK.md) → select a suite and open its production batch setup. The simulated 100-file flow remains available for practice. |
| Settings | Language, appearance and connection. All choices expire on refresh. |

The design uses the existing three sample originals in `src/ui/demo`. Local PNG previews were rendered at 1,120 px on the longer edge. The illustrative exports are flattened examples, independent of the production batch contract. Correction notes remain in the practice editor.

Use the color roles in [style.css](style.css) for surfaces, text, emphasis, confirmation and review states. Use 12–24 px layout gaps, 15 px body text and 21–30 px section and page headings. The shell, sample tile, status badge, source viewer, evidence detail, correction form, revision summary, native dialog, field selector and result card share these roles. Preserve the sticky header. At 960 px and below, move the sidebar into a modal menu. At 740 px and below, stack content and put actions above the full original. Check keyboard focus and Escape on dialogs.

## Acceptance checks

1. Before Start review, present zero review warnings. After two correct answers the document can be approved. One approval updates the sample count to 1 of 3.
2. Given a pending edit, changing the field or exporting asks for a decision. Keep editing retains the value and reason. Reject impossible dates and wrong sample answers. Saving exports the new revision. Discarding preserves the last saved value.
3. A click on Choose my file in the empty library opens a picker directly. Model selection and cancellation preserve the PDF, checked fields, grouping and current batch budget. No file is sent.
4. The batch screen shows 100 selected items and explains the prerequisite beside the disabled run control. A simulated run does not overwrite recorded results.

Local browser checks covered Chrome at 1440 × 900 and WebKit at 390 × 844. The invoice test reopened draft JSON, approved JSON and the two-row CSV. It checked the retained 120.00 draft total and approved 100.00 total. The layout sweep checked ten views in both languages at 320, 390, 430, 768, 1024 and 1440 px without horizontal overflow. These were automated checks. Time to first correct export, unaided completion and wrong-revision downloads still need observation with new users.

The next implementation should retain production model discovery, storage, update/version controls, file validation, extraction and export contracts. Verify slow source loading, render retry, failed saves, interrupted inference and recovery against real services before closing the corresponding [tasks](../../../task.md).
