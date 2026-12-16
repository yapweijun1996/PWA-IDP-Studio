# PWA workflow rollout · End-to-end verification

The production PWA uses the approved first-use workflow. The [original usability review](../first-use/README.md) records the failures that drove the changes.

| Journey | Observable result |
| --- | --- |
| First visit | Try a sample invoice or select your own files from the opening screen. The three bundled originals can be previewed before review starts. Sample corrections survive a trip to Home and clear on refresh or confirmed reset. |
| File library | Upload opens the native picker in Documents. The pending file appears in the library and can be resumed after provider setup. Extraction starts from an explicit action for files selected through the new entry points. |
| Review | Review compares the detected value with the original and offers one-click acceptance of the sample value. Changing field, transaction or route with an unsaved edit offers Save, Discard and Keep editing. |
| Export | JSON formats, clipboard copy and the line-item CSV share the saved-revision check. A failed save leaves the draft open and prevents export. A successful save uses the resulting batch for eligibility and serialization. CSV includes document details and namespaced item columns. |
| Test a format | Playground keeps the selected file, schema and page plan while Settings is open. The benchmark link opens the preselected 100-file suite, with the setup link, budget and Run control together. The workflow destination selector supports connecting branches on phones. |

## Browser evidence

Desktop Chrome at 1440 × 900 and WebKit at 390 × 844 completed the native file picker and sample journeys. Both reopened the invoice JSON and the two-row CSV and checked the saved total of 100.00. Both verified that leaving a correction offers to keep it, rejecting a wrong sample answer leaves the editor open, and discarding the edit exports the saved date. The 100-file suite and its budget survived Settings navigation. Both retained a customized schema field on return. This pass used local fixtures and blocked outbound HTTP.

The repository E2E suite exercises the built PWA with mocked model responses and isolated browser storage. The `saved-review-revision` scenario simulates an IndexedDB write failure, verifies that it produces no download, retries the save and reads the exported JSON.

Recorded benchmark scores come from the [December benchmark](../../../PLAYGROUND-BENCHMARK.md). This rollout pass used mock providers for extraction and did not repeat the metered 100-file runs. Physical mobile devices and screen readers remain outside this run.
