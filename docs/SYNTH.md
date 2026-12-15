# Synthetic ERP print-form test set

`npm run synth -- --preset=mix --count=48 --seed=1 --out=test/synth [--debug]` renders ERP-style print forms with headless
Chrome (the e2e harness) and writes, per case, `source.pdf|png` plus `expected.json`. `test/` is git-ignored. The same seed
always produces the same files. `--debug` also writes `debug.png` with every ground-truth box outlined.

## Ground truth
Boxes are read back from the DOM, so they are pixel-exact, in the app's wire format `[ymin,xmin,ymax,xmax]` (integers 0..1000,
top-left origin). Values are normalized like the extraction prompt asks (ISO dates, ISO currency, decimal strings).
`expected.json`: `documents[]` each with `document_type`, `page_range`, `fields[]` (`key,value,printed,page,bbox,optional?`),
`line_items[]` (`key -> {value,page,bbox}`), optional `totals`, and `meta` (locale, currency mode, date/money style, watermark,
carry-forward). Top level: `quality`, `tags`, `page_count`, `noise_pages`, and `group` for three-way sets.
The synthetic evaluator treats shipping_fee, discount and rounding marked `optional` as optional even when Auto explicitly requests a printed charge.
Description ground truth is the item text plus its second line; serial/lot remark lines are not part of it.

## Presets
- `baseline`: every document type, clean single page, a few en/zh/ms variants.
- `degraded`: scan (rotation, noise, grayscale, image-only PDF) and photo (perspective, shadow, PNG), stamps covering amounts.
- `complex`: long multi-page invoices/POs (carry/brought forward, footer lines, multi-line rows, per-line discount, watermark,
  printed-on date distractors), 60-150 row statements, PO + short-delivery DO + invoice sets, mixed bundles with cover/blank/terms
  pages, same-type boundaries, MYR 5-sen rounding, Chinese print forms, multi-page scans.
- `mix`: 25% baseline, 25% degraded, 50% complex.

## Not covered yet
bank_receipt and payment_document, handwriting, negative/bracketed amounts, barcodes, rotated 90-degree pages, mixed-orientation bundles.

## Published test sets (immutable, versioned)
The app serves a fixed copy of the generated data from `public/testsets/<id>/v<N>/`, so a score always names the exact documents it came from.
- Publish: `node --disable-warning=ExperimentalWarning scripts/testset/build.mjs --version=2 --suite=mix=test/synth --suite=bundles=test/synth-bundles --suite=hard=test/synth-hard`. It copies each case's source file and `expected.json`, writes `manifest.json` (every file with its SHA-256, one `set_hash`, the scorer version) and adds the set to `public/testsets/registry.json`.
- It refuses to write into an existing version. A published version is never edited: change the data, publish the next version.
- `npm run check:testsets` (part of `npm run check` and the deploy workflow) fails on any modified, missing or extra file, or when the manifest no longer matches the registry.
- Test files are served as static files and excluded from the service worker precache, so they add nothing to the install size (precache stays at 40 entries); they are fetched when an evaluation runs.
- v1 (2026-12-12): `mix` 48 cases (seed 7), `bundles` 12 files and `hard` 12 files (seed 21), 144 files, 51.7 MB. Chrome's PDF output is not byte-stable, so v1 was generated once and committed; it is never regenerated.
- Known gaps in v1: no handwriting, rotated pages, bank receipts, payment documents or negative amounts, and one document per page.
