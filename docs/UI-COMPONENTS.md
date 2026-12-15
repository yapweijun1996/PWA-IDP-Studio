# Design system

Import components from `src/ds`. Styles are loaded once by `src/main.tsx`: `tokens.css` defines values, `components.css` defines components. The existing `src/ui/Icon.tsx` remains the only SVG implementation. No catalog changes or new icons.

Visit `#/design` for the interactive inventory (also linked from Settings). Home, Documents, Review Queue, Workspace and Settings use the DS shell and components. Navigation is configured once in `src/ui/nav.ts`; unavailable features are disabled, with reasons.

## Split Workspace v1

[Anchor A](design/README.md) defines the desktop review layout. The component sheet previews the visual system in isolation.
All routes share the navy rail. Home, Documents, Review Queue and Workspace use the lighter dividers.
Home and the workspace selector use the [same sample catalog](../src/ui/demo/catalog.ts) for the invoice, purchase order and delivery order. The design sheet at `#/design` remains a component preview. See the [page studies](design/README.md#page-studies-v1) and [task list](../task.md).

### Visual language

| Role | Use | Guardrail |
| --- | --- | --- |
| Navigation | `--rail` with `--rail-text`, `--rail-hover` and `--rail-focus` | Preserve labels or accessible names on collapse. Keep keyboard focus distinct from selection. |
| Action | `--primary` with `--primary-text` | Emphasize one next action per decision. Use secondary or ghost buttons for cancel, reset and navigation. |
| Structure | `--divider` for quiet separation and `--control-border` for interactive edges | A decorative hairline cannot be the only cue that a field is editable. |
| Original | `--paper`, `--paper-ink` and `--paper-line` stay light in either theme | Preserve the original page and document colors. Highlight only the relevant evidence with `--evidence-fill` and `--evidence-edge`. |
| Review | `--review-surface` and `--review-edge` with a `--warning` title | Name the discrepancy, display the current value and explain what the reviewer can verify. Keep unrelated details secondary. |
| Feedback | `--info` for context, `--success` for a completed action, `--danger` for failure | Use an icon and words. Label sample changes as previews. Distinguish correction, validation, approval and export. |

Use the existing system font. Reserve `--font-title` for the page, `--font-heading` for introductory headings and compact page titles, `--font-lg` for sections, `--font-body` for values and
`--font-sm` for metadata. Use tabular numerals for comparisons. Start with `--space-2` inside a control, `--space-4` between related groups and
`--space-5` between sections. Use `--radius-sm` for paper, `--radius-md` for controls and `--radius-lg` for the containing panel.
Use the shared icon catalog, focus ring and reduced-motion settings. The [token file](../src/ds/tokens.css) owns all values.

### Composition and states

| Context | Existing building blocks | Priority |
| --- | --- | --- |
| Intake | PageHeader, Segmented, Dropzone, Notice, Progress | Show provider readiness and destination before the file action. Preserve pending work on recoverable failure. |
| Lists | DataTable, StatusPill, Pagination, EmptyState | Keep document identity and next action visible. Distinguish empty, loading, filtered and failed states. |
| Review | EvidenceViewer, EvidenceExcerpt, ReviewPanel, Field, Input, Button | Pair the selected field with read-only evidence. A proposed replacement requires confirmation. Preserve manual entry and cancellation. |
| Completion | StatusPill, Menu, Toast | Show what was saved and which actions are available. Only the caller may decide eligibility. |

The [component sheet example](../src/ds/DesignExamples.tsx) uses two independent synthetic examples. Switch between total and date,
choose the suggested value, enter a reason, then preview or cancel. Preview state is local to the example. Changing the theme uses the
existing application-wide preference. Production rules and persistence remain in the [review contract](../src/contract/review.ts).

The [demo route](../src/ui/pages/Demo.tsx) supplies the selected in-memory batch and bundled PDF to the regular Workspace. Only the demo supplies known printed values. Choosing a suggestion stages a draft and a sample reason. The reviewer can edit either before saving. Narrow phones start with a read-only excerpt and can expand the full viewer. Switching samples keeps saved changes. Reset discards the current sample. Exit and reload discard all sample batches. Sidebar and theme preferences still apply across the app.

ReviewPanel accepts optional navigation outside the live summary. Saving a correction brings the remaining issue into focus. With no issue left, focus moves to the completion status near Approve. Export menus align to the right edge of the trigger.

The desktop workspace uses two panes from 1024px, stacked evidence and correction below that, and the shell drawer below 760px. The original has one toolbar. A hidden viewer releases its space to the fields and keeps its split ratio for reopening. The editor shows up to two fields per row. Details exposes confidence, validation messages and available source links. Errors and low-confidence flags remain visible before expansion.
On narrow screens the original stacks above the editor. Review issues focuses the review region even with the viewer collapsed.
View source explicitly opens the viewer and focuses the selected evidence. Navigating between issues moves the highlight without scrolling the whole page. The viewer only pans if the target is outside its viewport.
`EvidenceExcerpt` shows a read-only crop from the rendered original in the issue card and correction form. It uses the field or row cell's own evidence, independently of the full viewer's page and zoom. Omit the crop if the matching file, classified page or valid coordinates are unavailable. The highlight identifies a region, never a proposed value. On desktop, suppress the issue card’s duplicate crop while the full viewer shows the selection. Always keep available evidence in the correction form.

Issue corrections stay in the panel and require a reason. Direct edits remain in their field or row. Both paths use the same form and review contract. The mismatch summary and footer share the signed adjustments and tax from `reconcileTotals`. Physical device checks remain open.

### Shared interactions

- `AppShell` separates desktop collapse from mobile drawer state. `SidebarItem.section` adds a secondary label and becomes a divider in the icon rail. Keep the existing smart topbar behavior, including focus reveal. `--rail-muted` is for group labels.
- `--studio-canvas` belongs to the three approved list and upload pages. `--viewer-canvas` frames original documents. Use `--divider` for decoration and `--control-border` on editable fields.
- `IssueNavigator` receives a zero-based index, count, disabled state and change handler. It announces a one-based position. Controls stop at the ends and lock during editing. The queue and workspace use `openReviewIssues` to prioritize blockers.
- `Disclosure` connects a labeled button to secondary content using `aria-expanded` and `aria-controls`. Keep raw rule codes and review history there.
- `IssueDecisionDialog` is shared by Validation and Workspace. Only open waivable rules expose Waive in Workspace. A reason of at least ten characters is checked again by the review contract. Reopen remains in Validation.
- The issue correction action starts with an empty reason. Direct field edits retain the existing editable default. Both routes use the same correction form and save path. The form supports line cells when the issue identifies a column in an existing row.
- `Menu.triggerText` allows a compact visible label while preserving the filename in the accessible name. Use the row's Open action for navigation. Deletion still requires a separate confirmation.

## Application behavior

Home uses `batchSummary` totals and reports physical-page coverage separately. An upload with unprocessed pages is a card with an Interrupted, Failed, Processing or Incomplete badge, full-width page coverage, a one-sentence notice that export is blocked with missing pages formatted as ranges only for runs of three or more, Retry extraction (failed uploads or any upload with missing pages unless currently running), Open in Workspace, and Delete upload (confirmed in the same dialog as the Documents menu). Open remains enabled while busy; Retry and Delete are disabled while extraction runs. Documents sorts before pagination using controlled DataTable sorting. Review Queue and its badge share the same exception-first transaction selector. Workspace supports transaction selection, required-reason corrections and explicit human approval. Clean JSON contains business data; Full evidence JSON contains the complete batch. Copy/export require current validation and transaction eligibility; pending pages remain blocking. See [Local data model](DATA-MODEL.md).

Workspace presents document fields, row data and known footer totals separately. Field values open an inline correction form; extraction confidence and field-specific validation errors are distinct. Details can reveal a source, and issues link to the PDF only when their transaction or evidence target matches a field with a source. Page thumbnails scroll horizontally. Existing rows can gain an optional text column for the current transaction only, with a correction audit and approval invalidation; templates and future uploads are unchanged. Column names need a Latin letter or digit. In Auto mode, names that trigger the existing numeric, date or currency inference are rejected rather than silently creating invalid blank cells. Columns require at least one row.

On viewports at least 1024px wide, Workspace provides a draggable divider between the document viewer and review details. Arrow keys adjust the split, Home and End reach its limits, and a double click restores the default. The width is kept for the current Workspace session and panels stack on narrower screens.

Home leads with the sample workspace for first use. The Extraction options disclosure contains a Segmented control that chooses Auto or Targeted and describes the selected mode through `aria-describedby`. Its provider disclosure appears before the dropzone; the upload section is named "Add documents", its hint is one line, and TIFF rejection details appear only after a rejected file. Templates owns the extraction template library: locked built-ins, custom editing, duplication, confirmed deletion, type badges and required marks, next-upload selection, and versioned JSON import/export with explicit rename-as-copy conflicts. The reused ProfileEditor Dialog separates header and row fields. Settings links to Templates. The reference table uses REQUIRED_FIELDS and the shared Auto key lists. Workspace labels and retries use immutable batch profile snapshots.

Templates has a `Templates` page h1 and an `Extraction templates` library h2. Templates load synchronously from browser/session storage, independently of document loading. The library explains the no-custom-templates state and reports malformed/unreadable files and successful or empty imports with Notices. Each template lists header fields and row columns separately, with type badges and required marks. Export downloads one template (including a built-in) or all custom templates as JSON; all-custom export is disabled until a custom template exists. Cancel or Escape dismisses editing, pending imports and deletion without changing persisted templates. Use for next upload saves Targeted mode and navigates Home. The read-only standards reference does not alter a template or extraction mode.

Label Studio (`#/label-studio`) uses the existing Card, Checkbox, Badge, Select, Button, Dialog and Notice components. It defaults to the newest batch with open boundary/page issues, otherwise the newest batch. Documents show file-qualified page ranges, boundary status, transaction and blocking-issue counts, matching owner colours/labels and Workspace links. Native checkboxes support independent document/page multi-selection; select one document and the first later page for Split here. Every action requires an audit reason in a focus-trapped Dialog and reports persisted document/page/review counts after refreshing.

Approved-transaction documents are read-only, including when their pages are selected or they would be an assignment destination. Errors remain in the Dialog with the reason intact. The wrapping document rail/page grid uses DS tokens in both themes. Page thumbnails use IntersectionObserver, load the stored original only when visible, render at a 240-pixel maximum side, release rendered buffers and dispose the source, and drop the image on exit. Missing originals or unavailable rendering use numbered placeholders. No bounding-box editing controls are provided.

Label Studio uses a zero-minimum sheet track and document-rail track so intrinsic content cannot widen the viewport. Owner and issue badges wrap within their cards, including long generated document IDs; the action bar wraps independently. The label E2E checks both 1440px desktop and 390px phone widths before and after edits and with review dialogs open. Successful reviews keep the current batch selected even when resolving its final layout issue changes the default-batch ranking.

`src/ui/labelStudio.test.tsx`, imported by the existing behavior test entrypoint, covers reason gating, confirmation persistence/refresh, batch defaulting and post-review selection stability, approved locks, storage errors, split/merge/assignment and visible/off-screen thumbnail lifecycle. Layout contract tests cover the small fixture and the 100-page edge-case fixture, including unknown-document refusals and unchanged input on approved-document refusals.

Validation (`#/validation`) aggregates all stored batches: open severity counters, waived/resolved counts, per-rule affected batches, Workspace issue links and severity/rule/batch/status filters. Export readiness uses authoritative validation and transaction eligibility. The searchable rule catalog shares labels and waiver policy with contract rules. Waive/Reopen uses a reason Dialog (minimum ten trimmed characters); mandatory integrity and extraction issues show an explanation instead. Per-batch and all-batch revalidation persist refreshed issues and report before/after open counts plus integrity errors. Existing DS components provide all controls; no new reusable component.

Validation distinguishes loading from an empty local store and leaves storage failures visible without closing the review Dialog. Its scoped `ds-validation` grid uses a zero-minimum track so wide tables scroll inside their DS containers instead of widening the viewport; filter fields use the responsive DS grid. `src/ui/validation.test.tsx` covers cross-batch counters, filters, transaction links, catalog details, waiver persistence/reopening, per-batch versus all-batch revalidation, storage failures and empty/loading states.

## Theme and tokens

`DisplayProvider` owns English and Simplified Chinese interface preferences and blue, teal and violet accent choices. It sets the document language and `data-accent`, persists `idp-studio.display` when possible and resets with local data. Use `useLocale()` for localized labels and dates. Keep source text, technical keys and exported data intact. The daily workflow is bilingual. Some specialist pages, validation messages and provider diagnostics remain in English.

The topbar offers language and appearance shortcuts. Settings exposes system mode and accent choices. Contrast tests cover both themes with each accent. Shared checkboxes keep the label clickable, reserve a touch target and expose focus visibly.

`ThemeProvider` / `useTheme()` expose `theme` and `setTheme('light' | 'dark' | 'system')`. Default is light. Choice is stored as `idp-studio.theme`; blocked storage is tolerated. System mode listens for OS changes. The resolved theme is applied to the document element. The topbar's opaque safe-area background uses `--topbar`.

Semantic tokens: `--background`, `--surface`, `--surface-alt`, `--text`, `--muted`, `--border`, `--focus`, `--primary`, `--primary-text`, `--info`, `--success`, `--warning`, `--danger`, `--selected`, `--hover`, `--disabled`, `--sidebar`, `--topbar`, `--control-border`. `--border` is for decorative edges (cards, tables, dividers); the boundary of a control (button, input, segmented option, tab, drop target) uses `--control-border`, tested at 3:1 against every surface. Status colors are foregrounds on neutral surfaces, not backgrounds. Accent text uses primary on background/surface; primary buttons use primary-text on primary. Do not use arbitrary foreground/background combinations.

Layout: `--sidebar-expanded` 248px, `--sidebar-collapsed` 64px, `--topbar-height` 60px, `--workspace-padding` 24px/16px mobile, `--font-body` 14px, `--font-input` 16px on phones, `--row-normal` 40px, `--row-compact` 32px, `--touch-target` 44px, `--control-height` 40px/`--touch-target` on mobile. Scales: `--space-1` through `--space-8`, `--font-sm/body/input/lg/title`, `--radius-sm/md/lg/pill`, `--shadow-sm/lg`, `--z-sticky/popover/modal/toast`, `--icon-sm/md/lg`, `--motion-fast/spin`. Reduced motion makes motion durations zero. `html` sets `scroll-padding` so keyboard focus is not scrolled under the sticky topbar or the scroll-to-top button. `.ds-sheet` gap is the only spacing between a page's sections; its header and bare paragraphs add no margin of their own.

The legacy UI stylesheet and its entrypoint import have been removed. Icon sizing, global box sizing, responsive search wrapping, page evidence and JSON overflow live in the DS stylesheet. Legacy token aliases remain unused for compatibility with the existing token contract.

## Components

| Component | Props and accessibility contract |
| --- | --- |
| Button | Native button props; `variant` primary/secondary/ghost/danger; `size` sm/md/lg; `loading` disables activation and sets aria-busy; `disabled`. Default type is button. |
| IconButton | Button props plus required `label`, `icon`; label supplies accessible name. |
| Badge / StatusPill | `tone` neutral/info/success/warning/danger, optional `icon`, required text children. Never convey status by color alone. |
| Card | HTMLElement attributes and children; section semantics. Supply heading or accessible label where appropriate. |
| StatCard | `icon`, `label`, `value`, optional `caption`; definition list associates label/value. |
| PageHeader | `title` h1, optional `breadcrumb`, `description`, `actions`; named breadcrumb navigation. |
| Field | `label`, optional `hint`/`error`, one input child; generates id, label association, describedby, invalid state. |
| Input | Native input props and forwarded ref; use Field or aria-label. |
| SearchInput | Controlled `value`, `onChange(string)`, optional `label`/`placeholder`; keyboard-accessible clear button. |
| Select | Native select props/children; caller must provide label or aria-label. |
| Checkbox | Native input props plus visible `label`; native checkbox keyboard behavior. |
| Segmented | `label`, `value`, `onChange(string)`, `options[{value,label,disabled?}]`, optional `describedBy`; native radio inputs inside named radiogroup, with the optional id applied as `aria-describedby`. |
| Tabs | `label`, `value`, `onChange(id)`, `items[{id,label,content,disabled?}]`; roving tabindex, arrows/Home/End, linked tab panels. |
| DataTable | `caption`, `columns[{key,label,render,sortValue?,numeric?}]`, `rows`, `rowKey`; optional `onRowClick`, `selectedKey`, `density`, `loading`, `error`, `emptyMessage`, `emptyDescription`, `captionHidden`, `stackOnPhone`. Within a Studio records card narrower than 880 CSS pixels, opted-in records show the document first, actions last and labeled values between them. Sort buttons remain above the records. Caption remains the accessible table name and is visually hidden when requested. Horizontal overflow shows a muted sideways-scroll hint and associates it with the named scroll region through `aria-describedby`. Optional controlled `sort` and `onSortChange` let consumers sort their entire result before pagination; uncontrolled sorting remains supported. Sticky header, aria-sort, stable client sorting, keyboard Enter/Space row activation; nested controls are not intercepted. Named scroll container; loading spinner plus decorative skeleton rows. |
| Pagination | One-based `page`, `pageCount`, `onChange(page)`; named nav, disabled bounds and announced page status. |
| Dialog | `open`, `onClose`, `title`, children; modal role, focus trap, Escape, outside backdrop, focus return, scroll lock; phone bottom sheet. |
| Menu / Popover | `label`, `items[{label,onSelect,disabled?}]`; action-menu role, arrow/Home/End navigation, Escape/Tab and outside-pointer dismissal. Popover shares Menu implementation. |
| Tooltip | `text`, focusable children; instant hover/focus display, Escape dismissal, anchored positioning. |
| Notice | `tone` info/warning/error, children; icon plus text, status or error alert. |
| IssueNavigator | `index`, `count`, `onChange` and optional `disabled`. Zero issues render nothing. One issue shows just its position. Previous and Next never wrap. |
| Disclosure | `label`, `children`. Renders a controlled toggle with a stable panel ID and initially hidden content. |
| ReviewPanel | Required `tone` warning/success, `title` and `description`. Optional `navigation` beside the summary and children for caller-owned actions or fields. The title names the section. Only the summary is announced as a status. The component never validates, edits or persists data. |
| Toast | children, optional region `label`; polite atomic live status region. Caller owns dismissal/lifetime. |
| Spinner | Optional `label`; visible loading text remains with reduced motion. |
| Progress | `label`, optional `value`, `max`; native progress; omitted value is indeterminate. |
| EmptyState | `title`, optional `description`, `icon`, `action`; visible explanation/action. |
| Dropzone | `onFiles(File[])`, `accept`, `multiple`, `hint`, `label`, optional `rejectionHint`; chooser button and drag/drop use identical extension/MIME filtering. Rejections announce the accepted types and optional rejection hint, not the visible hint. Reports files only; never uploads. |
| OnlineStatus | Browser online/offline events and navigator.onLine; not a remote service health probe. |
| AppShell | `items`, children, optional `brand`, `search`, `right`, `footer`; owns drawer and document-scroll chrome. A first-focusable skip link moves focus to main without changing the hash. Desktop exposes one sidebar chevron; phones expose the topbar drawer toggle. The drawer closes when leaving the mobile breakpoint. Both controls reference the sidebar id when present. The header remains visible in both scroll directions.
| Topbar | `onMenuToggle`, optional `menuExpanded`, `showMenu`, `menuControls`, `brand`, `search`, `right`; AppShell omits the menu button on desktop and sets `aria-controls` on phones. The sticky header and its opaque safe-area surface use `--topbar`.
| ScrollTopButton | `visible`; AppShell supplies visibility after one viewport of document scroll. Accessible “Scroll to top” IconButton with a 44px target, lower-right safe-area placement, measured toast clearance, smooth scrolling unless reduced motion. Absent from the DOM when hidden. |
| Sidebar | Optional `id`; `items[{href,label,icon,section?,active?,disabled?,reason?,count?}]`, optional `footer`, `mobileOpen`, `onMobileClose`, `onCollapsedChange`; optional `collapsed`/`onToggle` control the desktop rail. The optional compactByDefault prop applies only without a saved preference. Explicit layout choices use idp-studio.sidebar. Both rail widths expose toggle, `aria-expanded` and `aria-controls`; the compact chevron aligns to the sidebar end (centered in rail mode) and meets the phone touch target. Named links/current page, disabled reasons, anchored rail tooltips. Phone drawer traps focus, locks scroll, closes on Escape and restores focus, and scrolls when its links exceed the height. On desktop windows up to 600px tall the rail stops being sticky so every link stays reachable. |
| EvidenceViewer | `pages[{number,src?,pending?}]`, current `page`, `onPageChange`, optional normalized `boxes[{id,label,x,y,width,height}]`, `selected`, `error`. Previous/next, page thumbnails, bounded zoom and fit-width. Pending pages are explicit placeholders. Boxes are named read-only images, never editable; selected evidence is emphasized. Incrementing `sourceRequest` explicitly opens the original and focuses the selected box. Passive selection preserves the collapsed state and only scrolls inside an open viewer. |
| EvidenceExcerpt | `page{number,src,width,height}`, normalized `box{x,y,width,height}`, `label`. Uses the page aspect ratio and clamps the window at edges. Invalid geometry produces no preview. |

## Ratchet

`npm run check:ssot` scans production source files, excluding tests and generated icon paint. It compares each file/rule independently with `scripts/ssot-baseline.json`; new files have zero allowance. Do not increase allowances. The baseline is currently empty.

Rules: `raw-colour` (hex/rgb/hsl outside `tokens.css`), `raw-css-value` (literal px radius/shadow/font-size, numeric z-index), `raw-size` (literal px `width`/`height`/`min-*`/`max-*` in CSS; `@media` breakpoints and `tokens.css` definitions are exempt, so use a token, `%`, `vw` or `min()`), `duplicate-base-selector`, `native-disclosure` (`details`/`summary`/`dialog`), `raw-svg` (use `Icon`), `native-control` (`button`/`input`/`select`/`textarea`/`table` outside `src/ds/components/`; import the DS component instead) and `inline-paint` (colour/background/border in a `style` prop). Inline `style` is otherwise allowed only for runtime-computed geometry that already uses tokens or percentages (JsonTree indentation, EvidenceViewer zoom and evidence boxes). When removing old violations, lower the committed baseline. CSS duplicate checking targets top-level single-class base definitions, including comma-separated groups and definitions across files; media/state/descendant overrides are intentionally allowed. `npm run check` runs typecheck, icon freshness, SSOT and tests. No dependencies are added.

Contrast tests read `tokens.css` directly through `node:fs`, bypassing Vitest's CSS stubs; text pairs need 4.5:1 and non-text pairs (control border, focus ring) 3:1. `src/ds/layout.test.ts` reads `components.css` the same way to guard control borders, scroll padding, sidebar reachability and section spacing. Dialog and drawer focus candidates are normalized to DOM order so selector-engine grouping cannot change Tab wrap targets.

## Admin panel behavior

- Settings → Connection → Extraction options clamps extraction limits to 1–500; page sizes 10/25/50 and Comfortable/Compact density persist under `idp-studio.tables`. Comfortable maps to `--row-normal`, Compact to `--row-compact`. Sidebar default affects the next shell mount. Automatic uses the icon rail for document review and expanded navigation elsewhere. The shell toggle saves an explicit choice immediately. Mobile keeps its drawer.
- Storage adapters keep contract/library APIs unchanged. Upload deletion removes the batch and unshared originals. For migrated uploads it also deletes the matching legacy record and unshared legacy original, preventing startup migration from restoring the deleted upload; the dialog discloses this. Unrelated legacy rows and shared originals are retained. Clear-all removes all three IndexedDB stores and app-owned settings keys; confirmation describes reviews, credentials, originals and legacy data explicitly. Unrelated localStorage is untouched.
- `src/ui/admin.test.tsx` exercises real fixture totals, type/name search and clear, sorting across page boundaries, filters, exception ordering, disabled navigation, evidence/page selection, correction reasons and audit history, approval gating, humanized issues, JSON variants, page-limit clamping, density persistence, confirmed clear, shared-original deletion safety and viewer navigation/zoom. Imported through `src/ui/behavior.test.ts` for the existing test discovery pattern.
- Generic DS additions/bug fixes are covered by those behavioral cases: controlled sorting prevents page-local order errors; EvidenceViewer preserves normalized evidence while navigating physical pages; rejection notices use the shared Notice status semantics. Mobile search wraps instead of competing with the brand/status for a single narrow row. Table empty-state content sits outside the wide table so its explanation remains visible on phones; search tests cover empty-to-populated recovery.
- Expanded navigation uses text labels. Collapsed icons show tooltips. Disabled navigation uses a single-row muted Coming soon badge and persistent accessible reason; rail focus/hover shows the anchored reason tooltip.
- Upload tables retain all seven columns. At desktop widths (1024px and above), fixed table layout wraps long filenames, dates, headings and status text without clipping pills; narrower screens retain the local scroller. Recent uploads exposes named Open icon buttons; Documents retains its Open/Delete menu.
- Workspace combines approval/export blockers into one counted notice linking to Issues. Viewer controls wrap inside narrow panes. Initial zoom and Fit width both size evidence to its pane. The component-sheet header relies on the shell's OnlineStatus rather than repeating it.

## JSON inspection

`JsonTree` accepts a JSON value, optional `onFocus(pointer, value)` and `expandTopLevel` (default false). The root starts open; `expandTopLevel` also opens its first 100 child containers once on mount, without expanding deeper containers. Pointers use RFC 6901 escaping; the root pointer is the empty string. Collapsed descendants are not mounted. Expanded collections reveal 100 children at a time; search navigation windows the matching collection rather than mounting every preceding element.

Tree rows use roving focus, `tree`/`treeitem`, levels and expansion state. Arrow keys navigate, Right/Left expand/collapse or move to children/parents, Enter toggles, Home/End select visible endpoints. Search is debounced 200 ms and walks in 500-node scheduled chunks, cancelling stale queries. Next/Previous expands ancestors and focuses the match, including keys containing quotes or control characters. Array windows do not allocate keys for the entire array. String/number/boolean/null tokens reuse success/info/warning/muted colours in both themes.

Copy pointer/value first attempts synchronous copying from a temporary selected textarea while user activation is available, then tries the Clipboard API with a one-second permission deadline. Success reports “Pointer copied.” or “Value copied.”; denial or an unanswered permission prompt reports failure and retains the exact requested text in a keyboard-focusable, wrapping manual-copy block. Full-envelope copying uses the same helper and manual fallback. Failed copies never claim success.

The ComponentSheet includes an interactive tree. JSON Explorer uses the same component for full envelopes, shared Workspace transaction exports, evidence, issues, reviews and advisory validation. Only the selected scope mounts a tree, with top-level containers initially expanded; selecting another batch, scope or transaction resets the tree. An empty Transaction scope has no tree, search or transaction selector and disables Download full JSON; the Full batch scope still permits inspection and download of the envelope. Full JSON copy remains available in every scope. Its validation card recomputes `validateBatch` independently of stored flags. The page never changes evidence, review state or IndexedDB.


## Settings and specialist tools

The Settings tabs use the shared keyboard-accessible Tabs component. Connection shows the provider and credential, with endpoint input only for a custom service. Extraction options holds the model, page limit and date convention. A local configuration check is separate from the explicit connection test. Display groups language, accent, theme, next-load sidebar and list preferences. Data & app contains retention information, confirmed local deletion and the update controls.

More tools groups templates, page labeling and validation under document preparation. JSON inspection, evaluation and Backend jobs form the second group. The standard field reference and rule catalog use Disclosure. Backend jobs shares the local API token in tab memory with Playground and shows a separate queue, detail view and confirmation dialogs for cancellation and ERP draft dispatch. Localize interface labels and preserve raw JSON keys, provider diagnostics and user-entered content. Evaluation pricing is optional. Validation omits empty batch and issue tables until documents exist.

## Developer Playground

Browser and Local server select the extraction path. The local connection form is shared with Backend jobs. Server model, retry and budget controls appear after authentication. Single file, Batch tests, Accuracy and History are separate modes. The empty single-file screen shows a document chooser, sample, template selector and API shortcut. Opening a file reveals the inspection tabs. The selected result can generate a draft schema. The API sandbox uses a fixed endpoint list. Accuracy compares two local inputs and reports missing or different values separately. Results includes an ERP field mapping preview that does not send data. Batch tests pair local answers with files and provide a downloadable accuracy report. History groups estimated costs by model and shows how many files lack complete pricing. Batch tests show the provider for each file before submission, accept an optional run budget and display the remaining amount after outstanding reserves. Local server Auto accepts a document type hint and can rank providers from scored history. The ERP preview has a version selector and restores an earlier mapping as a new local revision. Custom template versions can be inspected or restored as a new revision. The bilingual `#/playground` route is linked from More tools, Templates and Home extraction options. Source preview and manual split controls sit beside Fields, Results, Text / OCR, Compare, Code and API on wide screens and above them on narrow screens. The field editor offers arrow buttons alongside drag sorting and reuses the shared dialog and form controls. Results use the shared table, validation and JSON grouping logic. The original supports drag selection and numeric coordinates for field locations. Compare shows both trials and a per-field difference filter. Code provides a language selector, copy action and separate template download. See [Playground session](DATA-MODEL.md#playground-session) for data lifetime and document boundaries.

## Invoice review

The template library offers the editable [Developer invoice](../examples/developer-invoice.json) when its ID and name are available. The action selects it for the next upload and returns to Home. Downloading the template alone leaves the selection unchanged.

`LineReview` expands below the row table to show per-row SKU, price and tax checks. A dash indicates insufficient data. `AmountReview` presents the reconciliation as a vertical list, including signed adjustments, calculated and printed totals, and the difference. The workspace and issue panel consume the same rules as the export gate. See [the calculation rules](DATA-MODEL.md#sections-document-info-row-data-footer).

## Invoice adjustments

An Auto invoice with a totals mismatch can open the adjustment dialog from its issue card or footer. It only offers unrecorded shipping and discount categories. A signed discount or a parenthesized amount is deducted once. The control checks formats, saves locally and reruns the shared totals check. The printed subtotal, tax and total stay intact. The displayed gap identifies the subtotal or final amount that needs review.

## Three-way match

The independent `#/demo/split` exercise and saved-document matching share ComparisonTable and comparePurchase. The exercise uses selection controls to change only the in-memory delivery and invoice lists. The review demo labels its seeded errors and distinguishes the simulated total from the printed amount.

Each selected transaction is identified by its workspace link, including both batch and transaction IDs. A single candidate can be selected by default. Multiple candidates require a choice. Additional delivery notes and invoices use checkboxes. Unavailable selections require review before comparison can resume. The [shared comparison](../src/contract/match.ts) keeps the per-document checks distinct from summation. Open a selected document to review the source.

## Extraction history

Settings links to `#/ai-agents`. History is the default view. Specialist controls are collapsed so reviewers can inspect a run without changing extraction settings.

`AiAgents` uses existing DS Card, Field, Input, Checkbox, Select, Button, Notice, EmptyState and Toast components. Configuration saves explicitly; Reset to defaults persists defaults and announces through Toast. Tool sections show executable descriptions and TypeBox parameters without a second prose catalog. Provider limits are read-only. Run history has loading/error/empty states, an outcome filter, and inline details with timestamps, phase counts, a step timeline and document link. No editable evidence geometry or extracted payload is displayed in traces.
