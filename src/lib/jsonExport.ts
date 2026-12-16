import type { Batch, Value } from '../contract/types';
import { transactionView } from '../contract/view';
import { loadBatchMode } from './profiles';
import type { ExtractionProfile } from './agent/contract';
import { sectionOf } from './sections';

/** Preserve contract insertion order, including profile field order, in every export. */
export const serializeJSON = (value: unknown) => JSON.stringify(value, null, 2);
export function transactionJSONValue(batch: Batch, id: string) {
  const tx = batch.transactions.find(t => t.transaction_id === id);
  if (!tx) throw new Error('Unknown transaction');
  return loadBatchMode(batch.batch.batch_id)?.profile ? tx.data : { document_type: transactionView(batch, id).documentType, ...tx.data };
}
/**
 * The same data grouped the way the review screen shows it: `document` (info fields), `rows` (the line items) and `footer`
 * (totals and charges). The flat clean JSON stays the stable contract for an ERP or API; this is an optional view of it. Field
 * values are the ones in the clean JSON, and an Auto result keeps its leading `document_type`.
 */
export function groupedJSONValue(batch: Batch, id: string, profile: ExtractionProfile | undefined = loadBatchMode(batch.batch.batch_id)?.profile) {
  const tx = batch.transactions.find(t => t.transaction_id === id);
  if (!tx) throw new Error('Unknown transaction');
  const { line_items, ...header } = tx.data;
  const entries = Object.entries(header);
  const inSection = (section: 'info' | 'footer') => Object.fromEntries(entries.filter(([key]) => sectionOf(key, profile) === section));
  return { ...(profile ? {} : { document_type: transactionView(batch, id).documentType }), document: inSection('info'), rows: Array.isArray(line_items) ? line_items : [], footer: inSection('footer') };
}
export async function copyJSONText(text: string) {
  const previous = document.activeElement;
  const input = document.createElement('textarea');
  input.value = text; input.setAttribute('aria-label', 'Copy JSON fallback');
  document.body.append(input); input.select();
  try {
    // Try while the click still has user activation; a permission prompt can
    // otherwise leave writeText pending indefinitely in unattended browsers.
    if (document.execCommand?.('copy')) return;
  } catch { /* Fall through to the modern clipboard API. */ }
  finally { input.remove(); if (previous instanceof HTMLElement) previous.focus(); }
  let timer: number | undefined;
  try {
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('Clipboard permission did not respond.')), 1000); }),
    ]);
  } catch {
    throw new Error('Clipboard unavailable. Select and copy the value manually.');
  } finally { clearTimeout(timer); }
}
export function downloadJSON(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

/** Prefix untrusted spreadsheet formulas while preserving signed decimal amounts. */
function csvCell(value: unknown) {
  const raw = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const formula = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(raw) && !/^-?\d+(?:\.\d+)?$/.test(raw);
  return '"' + (formula ? "'" : '') + raw.replaceAll('"', '""') + '"';
}

export function downloadCSV(name: string, data: Batch['transactions'][number]['data']) {
  const { line_items, ...document } = data;
  const rows = Array.isArray(line_items) ? line_items.filter((row): row is Record<string, Value> => row !== null && typeof row === 'object' && !Array.isArray(row)) : [];
  const items = (rows.length ? rows : [{}]).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => ['item.' + key, value])));
  const columns = [...Object.keys(document), ...new Set(items.flatMap(row => Object.keys(row)))];
  const table = [columns, ...items.map(row => {
    const record = { ...document, ...row };
    return columns.map(column => record[column]);
  })];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + table.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = window.document.createElement('a');
  link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url);
}
