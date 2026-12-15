# Invoice review · visual anchors v1

## A · Split Workspace v1 · APPROVED

The owner selected [A · Split Workspace](review-v1/a-split.png) on 2026-12-14 with no requested changes.
This is the visual reference for the desktop invoice review workspace. The [design system](../UI-COMPONENTS.md#split-workspace-v1) includes an interactive sample on `#/design`. The standalone PWA now uses the split layout. See [task.md](../../task.md) for checks and remaining work.

[![Approved desktop reference with the original invoice beside editable details and a total correction](review-v1/a-split.png)](review-v1/a-split.png)

The previous and next controls sit in the active review panel beside the correction action. This keeps navigation available after a jump past the page header. Show the read-only original and highlighted evidence on the left, with editable fields, line items and the active correction on the right.
Desktop review uses the icon rail by default when no layout preference is saved. The editor places the active issue first so it stays reachable for invoices with many rows. A full-page highlight provides context while browsing. Corrections include the enlarged source excerpt. The amount on the page must be verified by the reviewer. Existing validation and review rules remain in force.

<details>
<summary>Original comparison · B, C and D retained for reference only</summary>

| [A · Side by side](review-v1/a-split.png) | [B · One issue at a time](review-v1/b-guided.png) |
| --- | --- |
| [![Invoice on the left and editable fields with a total correction on the right](review-v1/a-split.png)](review-v1/a-split.png) | [![A guided total comparison with original evidence and a manual entry option](review-v1/b-guided.png)](review-v1/b-guided.png) |
| **Best for everyday review.** The clerk can compare the whole invoice without leaving the fields. A wide table has less room. | **Best for occasional users.** The current discrepancy is unmistakable. Checking unrelated fields takes an extra step. |
| **[C · Table first](review-v1/c-table.png)** | **[D · Queue first](review-v1/d-queue.png)** |
| [![Full-width rows, reconciliation and source preview below](review-v1/c-table.png)](review-v1/c-table.png) | [![Dark review queue beside a white invoice and issue inspector](review-v1/d-queue.png)](review-v1/d-queue.png) |
| **Best for detailed orders.** Quantities, prices and the difference align for comparison. Long tables can push the original out of view. | **Best for continuous processing.** The next file stays visible. Three panes leave less room for the active document. |

</details>

## Page studies v1

The owner selected **01–03** on 2026-12-14. The seven specialist page layouts remain in owner review.
[Open the gallery](pages-v1/index.html) or select a full-size image below. [Generation prompts](pages-v1/prompts.md)

| Study | Decision | Implementation |
| --- | --- | --- |
| [01 · Home](pages-v1/01-home.png) | Approved | Check setup, disclose the provider, choose files and review pending work ahead of aggregate counts. |
| [02 · Documents](pages-v1/02-documents.png) | Approved | Use the shared search and intersect status and type filters before sorting and pagination. |
| [03 · Review Queue](pages-v1/03-review.png) | Approved | Search transactions, narrow by type, supplier and blocking state, inspect issues and open the selected transaction. |
| [04 · Label Studio](pages-v1/04-labels.png) | Owner review | Page assignment |
| [05 · Templates](pages-v1/05-templates.png) | Owner review | Extraction profiles |
| [06 · JSON Explorer](pages-v1/06-json.png) | Owner review | Read-only inspection |
| [07 · AI Agents](pages-v1/07-agents.png) | Owner review | Configuration and run history |
| [08 · Validation](pages-v1/08-validation.png) | Owner review | Rule decisions and export eligibility |
| [09 · Evaluation](pages-v1/09-evaluation.png) | Owner review | Synthetic runs and comparison |
| [10 · Settings](pages-v1/10-settings.png) | Owner review | Provider and preferences |

These images use fictional data. Treat counts, labels, icon order and example controls as illustrative.
The application uses its existing icon catalog and route order, keeps a single document search, and counts pending transactions.
The expanded rail remains available. The queue retains its filters in memory during navigation.
The original review image shows a suggested amount. The live review panel asks for a manual correction because a line sum alone cannot establish a printed amount.

## Sample invoice

The fictional invoice is Northline Supply **INV-1048**, dated 26 Oct 2026. Two lamps at SGD 40.00 and one cable tray at SGD 20.00
sum to **SGD 100.00**, matching the printed total. The extracted total of **SGD 120.00** is intentionally wrong.
The generated buyer details and logos vary. They have no role in the decision. [Generation prompts](review-v1/prompts.md)

## Implementation constraints for A

- Treat **Use 100.00** as a proposed correction. A reviewer must be able to inspect the original, enter another value, give a reason or cancel. Never infer the printed total from arithmetic alone.
- Revalidate after saving. Fixing the total leaves the date issue open. Keep approval and export subject to the [existing rules](../DATA-MODEL.md).
- Preserve access to the original, all fields and relevant issue decisions. Technical details can stay behind a secondary action.
- On tablet, collapse secondary panes first. On mobile, pair the selected field with a source excerpt and a full-page toggle. Keep the current issue and draft when switching views.
- Verify keyboard, screen reader, zoom and touch behavior in the implemented UI. These still images establish layout intent only.

<details>
<summary>Desktop concept review and trade-offs</summary>

These are subjective design scores for everyday invoice review. Mobile and accessibility scores reflect design intent and visible cues. They do not measure working interactions or conformance.

| Criterion | A | B | C | D | Evidence and limits |
| --- | ---: | ---: | ---: | ---: | --- |
| Task fit /15 | 15 | 14 | 14 | 14 | A exposes the full source and editable fields. B and D prioritize exceptions. C prioritizes rows. |
| Navigation /10 | 9 | 9 | 9 | 9 | A has a queue breadcrumb, B two named steps, C issue position and D a persistent selection. |
| Hierarchy /15 | 14 | 14 | 13 | 13 | A pairs the highlighted source and action. B foregrounds the comparison. C and D have more competing controls. |
| Layout /10 | 9 | 8 | 9 | 8 | B uses a large heading. D divides width between three panes. A and C devote most space to the comparison. |
| Typography /10 | 9 | 9 | 9 | 9 | All four display amounts clearly. B uses the largest figures and C aligns columns for scanning. |
| Recovery /10 | 9 | 9 | 8 | 8 | A and B explicitly offer manual editing. C and D rely more on field affordances. |
| Adaptation /10 | 7 | 8 | 6 | 6 | B stacks naturally. A needs a source toggle, C a row detail view and D a collapsible queue. |
| Accessibility /10 | 8 | 8 | 7 | 8 | B and D name both tasks. A needs labels for rail icons. C needs text alternatives for row checks and the date warning. |
| Trust /5 | 5 | 5 | 5 | 5 | Each marks the sample and distinguishes the highlighted source amount from extraction. |
| Craft /5 | 5 | 5 | 4 | 4 | A and B keep actions restrained. C repeats field borders and D duplicates search. |
| **Total /100** | **90** | **89** | **84** | **84** | A and B are the strongest starting points. Simplify C and D before adopting either as the default. |

</details>

## Design references

| Pattern | Application and limit |
| --- | --- |
| [GOV.UK error summary](https://design-system.service.gov.uk/components/error-summary/) | Link each discrepancy to its field. Keep the explanation beside the value so the clerk need not remember a separate error list. |
| [Carbon data tables](https://carbondesignsystem.com/components/data-table/usage/) | Use aligned columns to compare repeated line items. Keep a single discrepancy editable without opening a large grid. |
| [W3C focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) | When moving between issues, keep focus visible below the toolbar. Check sticky controls with long files and narrow screens. |
