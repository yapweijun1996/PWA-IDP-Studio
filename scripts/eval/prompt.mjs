// The extraction prompt is read from the app source so the eval always tests what the app really sends.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => readFileSync(root + file, 'utf8');
const list = (file, name) => {
  const m = read(file).match(new RegExp(`${name}[^=]*= (\\[[^\\]]*\\])`));
  if (!m) throw new Error(`Cannot find ${name} in ${file}`);
  return Function(`"use strict"; const TOTAL_KEYS = ['total_amount','subtotal_amount','tax_amount']; return (${m[1].replace('...TOTAL_KEYS', '...TOTAL_KEYS')});`)();
};
export function systemPrompt() {
  const DOCUMENT_TYPES = list('src/lib/types.ts', 'DOCUMENT_TYPES'); const AUTO_HEADER_KEYS = list('src/lib/standards.ts', 'AUTO_HEADER_KEYS'); const AUTO_ROW_KEYS = list('src/lib/standards.ts', 'AUTO_ROW_KEYS');
  const body = read('src/lib/extract.ts').match(/SYSTEM_PROMPT = `(.*?)`;/s)?.[1];
  if (!body) throw new Error('Cannot find SYSTEM_PROMPT in src/lib/extract.ts');
  const text = Function('DOCUMENT_TYPES', 'AUTO_HEADER_KEYS', 'AUTO_ROW_KEYS', `return \`${body}\`;`)(DOCUMENT_TYPES, AUTO_HEADER_KEYS, AUTO_ROW_KEYS);
  if (!text.includes('document-processing agent') || !text.includes('packing_list')) throw new Error('Extracted system prompt looks wrong');
  return text;
}
/** Same wording the app uses when it sends a document's pages (extract.ts). Page numbers are absolute within the file. */
export const userText = pages => `Extract this document (${pages.length} pages). Images in order: ${pages.map(p => `Page ${p}`).join(', ')}. Use absolute page numbers.`;

export function segmentPrompt() {
  const DOCUMENT_TYPES = list('src/lib/types.ts', 'DOCUMENT_TYPES');
  const body = read('src/lib/agent/segment.ts').match(/SEGMENT_PROMPT = `(.*?)`;/s)?.[1];
  if (!body) throw new Error('Cannot find SEGMENT_PROMPT in src/lib/agent/segment.ts');
  const text = Function('DOCUMENT_TYPES', `return \`${body}\`;`)(DOCUMENT_TYPES);
  if (!text.startsWith('Segment documents.')) throw new Error('Extracted segmentation prompt looks wrong');
  return text;
}
