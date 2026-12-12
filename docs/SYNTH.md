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
Fields marked `optional` (shipping_fee, discount, rounding) are not in the standard key list; do not penalise a miss.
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
