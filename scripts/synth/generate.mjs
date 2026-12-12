#!/usr/bin/env node
// Synthetic ERP print-form generator with exact ground truth. Usage:
//   node scripts/synth/generate.mjs --preset=mix --count=40 --seed=1 --out=test/synth [--debug]
// Pages are rendered by headless Chrome (the e2e harness), bounding boxes are read back from the DOM, so every
// expected value carries a pixel-exact box in the app's wire format [ymin,xmin,ymax,xmax] (0..1000).
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../e2e/cdp.mjs';
import { makeRng, decimal, COMPANIES, BUYERS } from './data.mjs';
import { buildDoc, TYPES } from './doc.mjs';
import { renderDoc, noisePage, CSS, PAGE } from './html.mjs';

const MONEY = ['purchase_invoice', 'sales_invoice', 'purchase_order', 'sales_order', 'credit_note', 'quotation'];
const QTY = ['delivery_order', 'packing_list'];
const ALL = [...MONEY, ...QTY, 'bill_of_lading', 'statement'];
const SCALE = 1.5;

// ---- planning -------------------------------------------------------------------------------------------------
const doc = (type, o = {}, style) => ({ type, o, style });
function planBaseline(i, rng) {
  const type = ALL[i % ALL.length]; const locale = type !== 'bill_of_lading' && type !== 'statement' && i % 7 === 3 ? rng.pick(['zh', 'ms']) : 'en';
  return { tags: ['baseline', type, ...(locale !== 'en' ? [`locale_${locale}`] : [])], quality: 'clean', docs: [doc(type, { rows: type === 'statement' ? rng.int(12, 20) : rng.int(3, 8), locale: ['purchase_invoice', 'sales_invoice', 'purchase_order', 'delivery_order', 'quotation'].includes(type) ? locale : 'en' }, rng.pick(['a', 'b', 'c']))] };
}
function planDegraded(i, rng) {
  const type = [...MONEY, ...QTY][i % (MONEY.length + QTY.length)]; const quality = i % 2 ? 'photo' : 'scan';
  return { tags: ['degraded', quality, type], quality, docs: [doc(type, { rows: rng.int(3, 7), complex: rng.chance(0.5) }, rng.pick(['a', 'b', 'c']))] };
}
const COMPLEX = ['long_invoice', 'bundle', 'statement_long', 'three_way', 'multipage_scan', 'myr_rounding', 'locale_zh', 'same_type_bundle'];
function planComplex(i, rng) {
  const kind = COMPLEX[i % COMPLEX.length]; const style = () => rng.pick(['a', 'b', 'c']);
  switch (kind) {
    case 'long_invoice': return { tags: ['complex', 'multipage', 'footer_lines', 'carry_forward'], quality: 'clean', docs: [doc(rng.pick(['purchase_invoice', 'sales_invoice', 'purchase_order']), { rows: rng.int(28, 75), complex: true }, style())] };
    case 'statement_long': return { tags: ['complex', 'multipage', 'long_table', 'statement'], quality: rng.pick(['clean', 'scan']), docs: [doc('statement', { rows: rng.int(60, 150) }, style())] };
    case 'myr_rounding': return { tags: ['complex', 'rounding', 'tax'], quality: 'clean', docs: [doc(rng.pick(['sales_invoice', 'purchase_invoice']), { rows: rng.int(4, 14), complex: true, currency: 'MYR', locale: 'ms' }, style())] };
    case 'locale_zh': return { tags: ['complex', 'locale_zh', 'cjk'], quality: rng.pick(['clean', 'scan']), docs: [doc(rng.pick(['purchase_invoice', 'purchase_order', 'delivery_order']), { rows: rng.int(3, 12), complex: true, locale: 'zh' }, style())] };
    case 'multipage_scan': return { tags: ['complex', 'multipage', 'scan', 'stamp'], quality: 'scan', docs: [doc(rng.pick(['purchase_invoice', 'sales_invoice']), { rows: rng.int(20, 40), complex: true }, style())] };
    case 'three_way': return { tags: ['complex', 'three_way', 'short_delivery'], quality: 'clean', three: true, docs: [doc('purchase_order', { rows: rng.int(4, 18), complex: true }, style()), doc('delivery_order', { short: true, refDoc: 0, linesFrom: 0 }, style()), doc('purchase_invoice', { refDoc: 0, linesFrom: 1 }, style())] };
    case 'same_type_bundle': { const type = rng.pick(['purchase_invoice', 'delivery_order']); const n = rng.int(3, 6);
      return { tags: ['complex', 'bundle', 'same_type_boundaries'], quality: rng.pick(['clean', 'scan']), docs: Array.from({ length: n }, () => doc(type, { rows: rng.int(2, 22), complex: rng.chance(0.5) }, style())), noise: [{ before: 0, kind: 'cover' }] }; }
    default: { const n = rng.int(3, 7); const types = Array.from({ length: n }, () => rng.pick([...MONEY, ...QTY, 'statement', 'bill_of_lading']));
      return { tags: ['complex', 'bundle', 'noise_pages'], quality: rng.pick(['clean', 'scan']), docs: types.map(type => doc(type, { rows: type === 'statement' ? rng.int(10, 40) : rng.int(2, 24), complex: rng.chance(0.5) }, style())), noise: [{ before: 0, kind: 'cover' }, { before: rng.int(1, n - 1), kind: 'blank' }, { before: n, kind: 'terms' }] }; }
  }
}
const BUNDLES = ['large_mixed', 'same_type', 'same_header', 'scan_bundle'];
const SMALL = ['purchase_invoice', 'sales_invoice', 'purchase_order', 'sales_order', 'credit_note', 'quotation', 'delivery_order', 'packing_list'];
function planBundles(i, rng) {
  const kind = BUNDLES[i % BUNDLES.length]; const style = () => rng.pick(['a', 'b', 'c']);
  const size = n => [n >= 20 ? 'bundle_20plus' : 'bundle_under_20'];
  if (kind === 'same_header') {
    // One supplier, one layout, sequential numbers and dates: only the number and date tell the documents apart.
    const type = rng.pick(['purchase_invoice', 'delivery_order', 'sales_invoice']); const n = rng.int(8, 20); const name = rng.pick(COMPANIES.en); const other = rng.pick(BUYERS);
    const st = style(); const base = rng.int(1000, 90000); const year = rng.pick([2025, 2026]); const prefix = TYPES[type].prefix; const fixed = { dateStyle: rng.pick(['dmy', 'dmon', 'iso']), moneyStyle: rng.pick(['us', 'plain']), currencyMode: rng.pick(['code', 'symbol']), currency: 'SGD', locale: 'en', name, other };
    return { tags: ['bundle', 'same_header', 'same_type_boundaries', ...size(n)], quality: 'clean', docs: Array.from({ length: n }, (_, k) => doc(type, { ...fixed, rows: rng.int(2, 26), number: `${prefix}-${year}-${String(base + k).padStart(6, '0')}`, dateIso: `${year}-${String(1 + Math.floor(k / 2) % 12).padStart(2, '0')}-${String(1 + (k * 3) % 28).padStart(2, '0')}` }, st)) };
  }
  if (kind === 'same_type') {
    const type = rng.pick(['purchase_invoice', 'delivery_order', 'sales_invoice', 'purchase_order']); const n = rng.int(12, 26);
    return { tags: ['bundle', 'same_type_boundaries', ...size(n)], quality: 'clean', docs: Array.from({ length: n }, () => doc(type, { rows: rng.int(2, 24), complex: rng.chance(0.3) }, style())), noise: [{ before: 0, kind: 'cover' }] };
  }
  if (kind === 'scan_bundle') {
    const n = rng.int(8, 14);
    return { tags: ['bundle', 'scan', ...size(n)], quality: 'scan', docs: Array.from({ length: n }, () => doc(rng.pick(SMALL), { rows: rng.int(2, 14), complex: rng.chance(0.4) }, style())), noise: [{ before: 0, kind: 'cover' }, { before: n, kind: 'terms' }] };
  }
  const n = rng.int(10, 40); const noise = [{ before: 0, kind: 'cover' }, { before: n, kind: 'terms' }, ...Array.from({ length: rng.int(1, 4) }, () => ({ before: rng.int(1, n - 1), kind: 'blank' }))];
  return { tags: ['bundle', 'mixed_types', ...size(n)], quality: 'clean', docs: Array.from({ length: n }, () => { const type = rng.pick([...SMALL, 'bill_of_lading', 'statement']); return doc(type, { rows: type === 'statement' ? rng.int(8, 30) : rng.int(2, 14), complex: rng.chance(0.3) }, style()); }), noise };
}
export function plan(preset, count, seed) {
  const mix = preset === 'mix'; const shares = mix ? { baseline: 0.25, degraded: 0.25, complex: 0.5 } : { [preset]: 1 };
  const cases = [];
  for (const [name, share] of Object.entries(shares)) {
    const n = Math.max(1, Math.round(count * share)); const planner = { baseline: planBaseline, degraded: planDegraded, complex: planComplex, bundles: planBundles, hard: (i, rng) => ({ ...planBundles(i, rng), hard: true }) }[name];
    if (!planner) throw new Error(`Unknown preset ${name}`);
    for (let i = 0; i < n; i++) { const index = cases.length; const rng = makeRng(seed * 100003 + index * 7919); cases.push({ id: `${name}-${String(i + 1).padStart(3, '0')}`, seed: seed * 100003 + index * 7919, ...planner(i, rng) }); }
  }
  return cases;
}

// ---- rendering ------------------------------------------------------------------------------------------------
const QUALITY_CSS = `.page.q-scan::after,.page.q-photo::after{content:'';position:absolute;inset:0;pointer-events:none}
.page.q-scan::after{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E");mix-blend-mode:multiply;opacity:.22}
.page.q-photo{background:#c9c4bb}.page.q-photo::after{background:linear-gradient(115deg,rgba(0,0,0,.2),rgba(0,0,0,0) 45%,rgba(0,0,0,.1))}.page:last-child{break-after:auto}`;
function fxFor(quality, rng) {
  if (quality === 'clean') return {};
  const stamp = rng.chance(quality === 'scan' ? 0.4 : 0.3) ? { text: rng.pick(['PAID', 'RECEIVED', 'APPROVED', '已收货']), left: rng.int(300, 520), top: rng.int(380, 700), rot: rng.int(-20, -8), page: rng.int(0, 3) } : null;
  const r = (rng.int(3, 11) / 10) * (rng.chance(0.5) ? -1 : 1);
  const sheet = quality === 'scan' ? `transform:rotate(${r}deg);filter:grayscale(1) contrast(1.2) blur(.35px)`
    : `transform:perspective(1500px) rotateX(${rng.int(1, 4)}deg) rotateY(${rng.int(-4, 4)}deg) rotate(${r * 3}deg) scale(.93);filter:contrast(.85) brightness(.93) blur(.5px)`;
  return { stamp, sheet };
}
function buildCase(c) {
  const rng = makeRng(c.seed); const docs = []; const pages = []; const noise = [...(c.noise ?? [])];
  const addNoise = before => { for (const n of noise.filter(x => x.before === before)) pages.push(noisePage(n.kind, rng, 'a', c.hard)); };
  c.docs.forEach((spec, idx) => {
    const o = { ...spec.o, ...(c.hard ? { hard: true } : {}) };
    if (o.refDoc != null) { o.poRef = docs[o.refDoc].number; const src = docs[o.linesFrom]; o.name = src.party.name; o.other = src.other.name; o.currency = src.currency; o.locale = src.locale; o.dateIso = src.dateIso;
      o.lines = src.rows.map(r => ({ ...r })); if (o.short) o.lines = o.lines.map(l => rng.chance(0.4) && Number.isInteger(Number(l.qty)) && Number(l.qty) > 1 ? { ...l, qty: String(Math.max(1, Math.floor(Number(l.qty) / 2))) } : l); o.complex = src.complex; }
    const d = buildDoc(spec.type, rng, o); docs.push(d); addNoise(idx);
    const r = renderDoc(d, rng, idx, spec.style, fxFor(c.quality, rng)); d.cols = r.cols; pages.push(...r.pages);
  });
  addNoise(c.docs.length);
  const html = pages.map(p => p.replace('class="page ', `class="page q-${c.quality} `));
  return { docs, html: `<!doctype html><meta charset="utf-8"><style>${CSS}${QUALITY_CSS}</style><body>${html.join('')}</body>` };
}
const MEASURE = `(() => { const pages = [...document.querySelectorAll('.page')]; const items = []; const problems = [];
  pages.forEach((pg, pi) => { const pr = pg.getBoundingClientRect(); const sheet = pg.querySelector('.sheet');
    if (sheet.scrollHeight > sheet.clientHeight + 1) problems.push('page ' + (pi + 1) + ': content overflows the sheet');
    pg.querySelectorAll('[data-f],[data-c]').forEach(el => { const r = el.getBoundingClientRect(); const td = el.closest('td');
      if (td && el.dataset.c !== 'description' && td.scrollWidth > td.clientWidth + 1) problems.push('page ' + (pi + 1) + ': cell text clipped (' + el.dataset.c + ')');
      items.push({ doc: Number(pg.dataset.doc), page: pi + 1, f: el.dataset.f ?? null, r: el.dataset.r != null ? Number(el.dataset.r) : null, c: el.dataset.c ?? null, box: [(r.top - pr.top) / pr.height, (r.left - pr.left) / pr.width, (r.bottom - pr.top) / pr.height, (r.right - pr.left) / pr.width] }); }); });
  return { items, problems, pages: pages.map(p => ({ doc: Number(p.dataset.doc), top: p.getBoundingClientRect().top + scrollY, text: p.querySelector('.sheet').innerText.replace(/\\s+/g, ' ').trim() })) }; })()`;
const wire = box => box.map(v => Math.max(0, Math.min(1000, Math.round(v * 1000))));
function expectedFor(c, built, M, file) {
  const documents = built.docs.map((d, idx) => {
    const items = M.items.filter(i => i.doc === idx); const pagesOf = M.pages.map((p, i) => ({ ...p, n: i + 1 })).filter(p => p.doc === idx).map(p => p.n);
    const fields = d.fields.map(f => { const it = items.find(i => i.f === f.key); if (!it) throw new Error(`${c.id}: no printed element for ${f.key}`); return { key: f.key, value: f.value, printed: f.printed, page: it.page, bbox: wire(it.box), ...(f.optional ? { optional: true } : {}) }; });
    const line_items = d.rows.map((r, i) => {
      const val = d.cfg.kind === 'statement'
        ? { date: r.date, reference: r.reference, description: r.description, debit: r.debit ? decimal(r.debit) : null, credit: r.credit ? decimal(r.credit) : null, balance: decimal(r.balance) }
        : { stock_code: r.code, description: r.desc + (r.second ? ` ${r.second}` : ''), quantity: r.qty, uom: r.uom, unit_price: decimal(r.price), amount: decimal(r.amount) };
      const row = {};
      for (const key of d.cols) { if (val[key] == null) continue; const it = items.find(x => x.r === i && x.c === key); if (!it) throw new Error(`${c.id}: doc ${idx} row ${i} has no ${key}`); row[key] = { value: val[key], page: it.page, bbox: wire(it.box) }; }
      return row;
    });
    return { index: idx, document_type: d.type, page_range: [Math.min(...pagesOf), Math.max(...pagesOf)], fields, line_items, ...(d.totals ? { totals: { subtotal: decimal(d.totals.sub), tax: decimal(d.totals.tax), total: decimal(d.totals.total), tax_rate: d.totals.rate } } : {}),
      meta: { other_party: d.other.name, locale: d.locale, currency: d.currency, currency_mode: d.currencyMode, date_style: d.dateStyle, money_style: d.moneyStyle, watermark: d.flags.watermark, carry_forward: d.flags.carry && d.cfg.kind === 'money' } };
  });
  const noise_pages = M.pages.map((p, i) => ({ ...p, n: i + 1 })).filter(p => p.doc === -1).map(p => p.n);
  return { schema: 'synth-expected@1', id: c.id, seed: c.seed, quality: c.quality, tags: [...c.tags, ...(c.hard ? ['hard'] : []), ...(M.pages.length > 1 ? ['multipage'] : ['single_page'])], file, page_count: M.pages.length, noise_pages, ...(c.three ? { group: { kind: 'three_way', po_no: built.docs[0].number } } : {}), documents };
}
function imagePdf(jpegs, w, h) {
  const parts = []; let offset = 0; const offsets = [];
  const push = b => { const buf = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); parts.push(buf); offset += buf.length; };
  const obj = (n, head, stream) => { offsets[n] = offset; push(`${n} 0 obj\n${head}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); };
  push('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${jpegs.length} /Kids [${jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  jpegs.forEach((jpg, i) => { const p = 3 + i * 3; const content = `q 595 0 0 842 0 0 cm /Im0 Do Q`;
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${content.length} >>`, content);
    obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg); });
  const xref = offset; const total = 3 + jpegs.length * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n${Array.from({ length: total - 1 }, (_, i) => `${String(offsets[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}

async function run() {
  const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
  const out = resolve(args.out ?? 'test/synth'); const seed = Number(args.seed ?? 1); const count = Number(args.count ?? 24); const preset = args.preset ?? 'mix';
  const cases = plan(preset, count, seed); await mkdir(out, { recursive: true });
  const b = await launchBrowser(); const manifest = []; const failures = [];
  try {
    await b.send('Page.enable'); const { frameTree } = await b.send('Page.getFrameTree'); const frameId = frameTree.frame.id;
    for (const c of cases) {
      try {
        const built = buildCase(c);
        await b.send('Page.setDocumentContent', { frameId, html: built.html });
        await b.eval('document.fonts.ready.then(() => true)');
        const M = await b.eval(MEASURE);
        if (M.problems.length) throw new Error(M.problems.slice(0, 3).join('; '));
        const shot = (i, format, clip = {}) => b.send('Page.captureScreenshot', { format, quality: 82, captureBeyondViewport: true, clip: { x: 0, y: M.pages[i].top, width: PAGE.width, height: PAGE.height, scale: SCALE, ...clip } }).then(r => Buffer.from(r.data, 'base64'));
        // The page images are what a model is shown (the app rasterizes PDFs the same way); they sit beside the source file.
        const pageImages = []; const thumbs = []; for (let i = 0; i < M.pages.length; i++) { pageImages.push(await shot(i, 'jpeg')); thumbs.push(await shot(i, 'jpeg', { scale: 640 / PAGE.height })); }
        let file; let bytes;
        if (c.quality === 'clean') { file = 'source.pdf'; bytes = Buffer.from((await b.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })).data, 'base64'); }
        else if (c.quality === 'photo') { if (M.pages.length > 1) throw new Error('photo cases must be single page'); file = 'source.png'; bytes = await shot(0, 'png'); }
        else { file = 'source.pdf'; bytes = imagePdf(pageImages, Math.round(PAGE.width * SCALE), Math.round(PAGE.height * SCALE)); }
        const expected = expectedFor(c, built, M, file); const dir = join(out, c.id); await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
        await writeFile(join(dir, file), bytes); await mkdir(join(dir, 'pages'), { recursive: true }); await mkdir(join(dir, 'thumbs'), { recursive: true });
        for (const [i, img] of pageImages.entries()) { const n = String(i + 1).padStart(3, '0'); await writeFile(join(dir, 'pages', `${n}.jpg`), img); await writeFile(join(dir, 'thumbs', `${n}.jpg`), thumbs[i]);
          // Only a vector (clean) PDF has a text layer; scans and photos are image-only, like real ones.
          if (c.quality === 'clean' && !c.hard) await writeFile(join(dir, 'pages', `${n}.txt`), M.pages[i].text); } await writeFile(join(dir, 'expected.json'), `${JSON.stringify(expected, null, 2)}\n`);
        if (args.debug) { await b.eval(`document.querySelectorAll('[data-f],[data-c]').forEach(e => e.style.outline = '1.5px solid #e11')`);
          await writeFile(join(dir, 'debug.png'), Buffer.from((await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: M.pages[0].top, width: PAGE.width, height: PAGE.height, scale: 1 } })).data, 'base64')); }
        manifest.push({ id: c.id, file: `${c.id}/${file}`, expected: `${c.id}/expected.json`, quality: c.quality, pages: M.pages.length, documents: expected.documents.map(d => d.document_type), tags: expected.tags });
        console.log(`ok   ${c.id.padEnd(16)} ${String(M.pages.length).padStart(3)}p  ${expected.documents.map(d => d.document_type).join(',')}`);
      } catch (e) { failures.push({ id: c.id, error: e.message }); console.log(`FAIL ${c.id}: ${e.message}`); }
    }
  } finally { await b.close(); }
  await writeFile(join(out, 'manifest.json'), `${JSON.stringify({ seed, preset, cases: manifest, failures }, null, 2)}\n`);
  console.log(`\n${manifest.length} generated, ${failures.length} failed → ${out}`);
  if (failures.length) process.exitCode = 1;
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
