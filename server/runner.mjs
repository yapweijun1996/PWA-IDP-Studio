import { createHash } from 'node:crypto';
import { dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { transcribe, dividePages, fieldLocations, regionSource, validLayouts, clampAgentConfig, exportEligibleTransactions, pdfManifest, renderedSource, runWindowedExtraction, validateBatch } from './.build/engine.mjs';

const assets = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))) + sep;

export function resultFor(batch) {
  if (!validateBatch(batch).ok) throw new Error('invalid_batch');
  return { batch, eligible_transaction_ids: exportEligibleTransactions(batch) };
}

export async function extract({ bytes, filename, type, settings, profile, layout, mode, onParts, id, signal, progress, streamFn }) {
  const pdf = type === 'application/pdf';
  const doc = pdf ? await getDocument({
    data: Uint8Array.from(bytes), standardFontDataUrl: assets + 'standard_fonts/',
    cMapUrl: assets + 'cmaps/', cMapPacked: true, useSystemFonts: false, verbosity: 0,
  }).promise : null;
  const image = pdf ? null : await loadImage(bytes);
  const pageSource = renderedSource(doc, image, settings.maxPages, () => createCanvas(1, 1));
  try {
    if (mode==='ocr') {
      const image={page:1,mimeType:'image/jpeg',data:bytes.toString('base64')};
      return {ocr:await transcribe(image,settings,signal,streamFn)};
    }
    if (doc && doc.numPages > settings.maxPages) throw new Error('page_limit');
    const manifest = doc ? await pdfManifest(doc) : [{ page_number: 1, width: image.width, height: image.height }];
    signal.throwIfAborted();
    if (layout && !validLayouts(layout, manifest.length)) throw new Error('invalid_layout');
    const mapped = dividePages(manifest, layout ?? {});
    if (mapped.parts.length > settings.maxPages) throw new Error('page_limit');
    const located = profile && fieldLocations(profile, mapped.parts);
    if (located?.invalid.length) throw new Error('invalid_field_region');
    if (layout) onParts?.(mapped.parts);
    const file = { file_id: 'f_' + id, filename, media_type: type, size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') };
    const { batch } = await runWindowedExtraction({
      batchId: id, createdAt: new Date().toISOString(), file, manifest: mapped.manifest, settings, streamFn, signal,
      pageSource: layout ? regionSource(pageSource, mapped.parts) : pageSource,
      pageGroups: layout ? mapped.groups : undefined, profile: located?.profile,
      agentConfig: clampAgentConfig({ tools: { scan_codes: false } }, settings.provider),
      onProgress: ({ phase, done, total }) => progress({ phase, done, total }),
    });
    return resultFor(batch).batch;
  } finally {
    await pageSource.dispose();
  }
}
