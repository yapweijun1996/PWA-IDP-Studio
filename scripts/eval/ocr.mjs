// Turns page images into text with a PaddleOCR-VL endpoint (OpenAI-compatible /chat/completions, address in OCR_BASE_URL).
// Two requests per page: "OCR:" for the text and "Table Recognition:" for row structure. Results are cached on disk by page image,
// so a rerun never repeats a request. No boxes come out of this, so field coordinates are lost when a model reads this text instead of the image.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const MODEL = 'mlx-community/PaddleOCR-VL-1.6-4bit';
const base = () => { const u = process.env.OCR_BASE_URL; if (!u) throw new Error('Set OCR_BASE_URL to the OCR endpoint address.'); return u.replace(/\/+$/, ''); };

/** OTSL cell markup to a pipe table; <ecel>/<lcel>/<ucel>/<xcel> are empty or merged cells. */
export const otslToMarkdown = t => t.replace(/<nl>/g, '\n').replace(/<(?:ecel|lcel|ucel|xcel)>/g, '<fcel>').split('\n').map(r => r.split('<fcel>').slice(1).join(' | ').trim()).filter(Boolean).map(r => `| ${r} |`).join('\n');

async function ask(image, prompt) {
  const body = JSON.stringify({ model: MODEL, temperature: 0, max_tokens: 4096, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } }, { type: 'text', text: prompt }] }] });
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(`${base()}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(180_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()).choices?.[0]?.message?.content ?? '';
    } catch (e) { if (attempt >= 2) throw new Error(`OCR request failed: ${e.message}`); await new Promise(res => setTimeout(res, 3000 * (attempt + 1))); }
  }
}

/** { text } for one document: every page's plain text, then its table rows when the page has a table. */
export async function ocrPages(files, pages, cacheDir) {
  await mkdir(cacheDir, { recursive: true });
  const parts = [];
  for (const [i, file] of files.entries()) {
    const image = await readFile(file); const cache = join(cacheDir, `${createHash('sha256').update(image).digest('hex').slice(0, 16)}.json`);
    let page; try { page = JSON.parse(await readFile(cache, 'utf8')); } catch {
      page = { text: await ask(image, 'OCR:'), table: await ask(image, 'Table Recognition:') };
      await writeFile(cache, JSON.stringify(page));
    }
    const table = otslToMarkdown(page.table);
    parts.push(`### Page ${pages[i]}\n${page.text.trim()}${table ? `\n\nTable rows of page ${pages[i]}:\n${table}` : ''}`);
  }
  return { text: `Extract this document (${pages.length} pages). The page images are not available; the text below was read from them by an OCR model, so use null for every bbox. Use absolute page numbers.\n\n${parts.join('\n\n')}` };
}
