// Turns a document the user has reviewed and approved in the app into a test case: the approved values are the expected answers.
// Only human-approved values count as truth. A value the model produced and nobody checked would make the model grade itself.
import type { Batch, Value } from '../../contract/types';
import type { ExpectedField, ExpectedRow } from './score';
import type { ExpectedFile } from './testset';

export type FromBatch = { ok: true; expected: ExpectedFile } | { ok: false; reason: string };
const scalar = (v: Value): string | number | null => v === null || v === undefined ? null : typeof v === 'number' || typeof v === 'string' ? v : typeof v === 'boolean' ? String(v) : null;

export function expectedFromBatch(batch: Batch): FromBatch {
  if (!batch.transactions.length) return { ok: false, reason: 'It has no extracted document.' };
  if (batch.transactions.some(t => t.transaction_type === 'statement_entry')) return { ok: false, reason: 'Statements split into entries are not supported as test cases yet.' };
  const open = batch.transactions.filter(t => t.status !== 'approved').length;
  if (open) return { ok: false, reason: `${open} of its documents are not approved. Approve every document in Review first, so the answers are checked by a person.` };
  const documents = batch.documents.map((doc, index) => {
    const tx = batch.transactions.find(t => t.document_id === doc.document_id)!;
    const pages = doc.page_refs.map(p => p.page_number); const first = Math.min(...pages);
    const fields: ExpectedField[] = Object.entries(tx.data).filter(([k]) => k !== 'line_items').flatMap(([key, v]) => {
      const value = scalar(v); if (value === null || value === '') return [];
      const ev = batch.evidence.find(e => tx.field_evidence[`/${key}`]?.includes(e.evidence_id));
      return [{ key, value, page: ev?.sources[0]?.page_number ?? first }];
    });
    const rows = Array.isArray(tx.data.line_items) ? tx.data.line_items as Record<string, Value>[] : [];
    const line_items: ExpectedRow[] = rows.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => scalar(v) !== null).map(([k, v]) => [k, { value: scalar(v) }])));
    return { index, document_type: doc.document_type, page_range: [first, Math.max(...pages)] as [number, number], fields, line_items };
  });
  if (documents.some(d => !d.fields.length)) return { ok: false, reason: 'A document has no approved values.' };
  return { ok: true, expected: { id: batch.batch.batch_id, page_count: batch.pages.length, noise_pages: [], documents } };
}
