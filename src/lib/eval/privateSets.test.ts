import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildBatch } from '../../contract/build';
import { invoiceInput } from '../../contract/fixtures';
import type { Batch } from '../../contract/types';
import { expectedFromBatch } from './fromBatch';
import { buildPrivateSet, loadPrivateCase, privateManifest } from './privateSets';
import { deletePrivateSet, getPrivateSet, listPrivateSets, putPrivateSet } from '../db';
import { clearLocalData } from '../../ui/storage';
import { alignDocuments } from './align';

beforeEach(async () => { await clearLocalData(); });
const approved = (): Batch => { const b = buildBatch(invoiceInput()); b.transactions.forEach(t => { t.status = 'approved'; }); return b; };

describe('expectedFromBatch', () => {
  it('uses the approved values as the answers, with the page each came from', () => {
    const r = expectedFromBatch(approved());
    if (!r.ok) throw new Error(r.reason);
    const d = r.expected.documents[0];
    expect(d).toMatchObject({ document_type: 'purchase_invoice', page_range: [1, 1] });
    expect(d.fields.find(f => f.key === 'invoice_no')).toMatchObject({ value: 'INV-2026-1042', page: 1 });
    expect(d.line_items[0].description.value).toBe('Office Supplies');
    expect(r.expected.page_count).toBe(1);
  });
  it('refuses a document nobody approved, because the model would grade itself', () => {
    const b = approved(); b.transactions[0].status = 'review_required';
    const r = expectedFromBatch(b);
    expect(r).toMatchObject({ ok: false }); expect(!r.ok && r.reason).toMatch(/not approved/);
  });
  it('refuses a batch with no document and one made of statement entries', () => {
    const empty = approved(); empty.transactions = []; expect(expectedFromBatch(empty).ok).toBe(false);
    const st = approved(); st.transactions[0].transaction_type = 'statement_entry'; expect(expectedFromBatch(st).ok).toBe(false);
  });
  it('scores the model that produced the approved values as perfect, and a wrong one lower', () => {
    const r = expectedFromBatch(approved()); if (!r.ok) throw new Error(r.reason);
    const truth = r.expected.documents;
    const answer = (no: string) => [{ pages: [1], output: { document_type: 'purchase_invoice', fields: truth[0].fields.map(f => ({ ...f, value: f.key === 'invoice_no' ? no : f.value })), line_items: truth[0].line_items.map(row => Object.fromEntries(Object.entries(row).map(([k, c]) => [k, c.value]))) } }];
    expect(alignDocuments(truth, answer('INV-2026-1042')).docs[0].score?.doc_exact).toBe(true);
    expect(alignDocuments(truth, answer('INV-0000')).docs[0].score?.fields.wrong).toBe(1);
  });
});

describe('private sets', () => {
  const file = () => new Blob(['pdf-bytes'], { type: 'application/pdf' });
  it('builds a set from approved batches, reports the ones it skipped, and fingerprints the content', async () => {
    const bad = approved(); bad.transactions[0].status = 'review_required'; bad.batch.batch_id = 'bad'; bad.source_files[0].filename = 'bad.pdf';
    const built = await buildPrivateSet('Q4 invoices', [{ batch: approved(), file: file() }, { batch: bad, file: file() }, { batch: approved(), file: undefined }]);
    expect(built.set?.cases.length).toBe(1);
    expect(built.skipped.map(s => s.filename)).toEqual(['bad.pdf', 'invoice.pdf']);
    expect(built.set?.set_hash).toMatch(/^[0-9a-f]{64}$/);
    const again = await buildPrivateSet('other name', [{ batch: approved(), file: file() }]);
    expect(again.set?.set_hash).toBe(built.set?.set_hash); // the fingerprint covers content, not the name
    expect((await buildPrivateSet('x', [{ batch: bad, file: file() }])).set).toBeUndefined();
  });
  it('stores the set, exposes it as a manifest and loads a case back', async () => {
    const { set } = await buildPrivateSet('Mine', [{ batch: approved(), file: file() }]);
    await putPrivateSet(set!);
    expect((await listPrivateSets()).map(s => s.name)).toEqual(['Mine']);
    const stored = (await getPrivateSet(set!.id))!;
    const m = await privateManifest(stored);
    expect(m).toMatchObject({ private: true, version: 1, set_hash: set!.set_hash, suites: [{ id: 'mine' }] });
    const loaded = loadPrivateCase(stored, m.suites[0].cases[0]);
    expect(loaded.file.name).toBe('invoice.pdf'); expect(loaded.file.type).toBe('application/pdf'); expect(loaded.expected.documents.length).toBe(1);
    await deletePrivateSet(set!.id); expect(await listPrivateSets()).toEqual([]);
    await putPrivateSet(set!); await clearLocalData(); expect(await listPrivateSets()).toEqual([]);
  });
});
