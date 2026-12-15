import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';
import type { Batch } from '../contract/types';
import { batchSummary } from '../contract/view';
import { recomputeIssues } from '../contract/review';
import { Match } from './pages/Match';
import { Home } from './pages/Home';
import { Documents } from './pages/Documents';
import { ReviewQueue } from './pages/ReviewQueue';
import { Workspace } from './pages/Workspace';
import { SettingsPage } from './pages/Settings';
import { REQUEST_KEY } from '../lib/requestLibrary';
import { loadSettings } from '../lib/settings';
import { providerInfo } from '../lib/providers';
import { loadPreferences } from './preferences';
import { navItems, reviewRows } from './nav';
import { SearchInput, Sidebar, ThemeProvider } from '../ds';
import { EvidenceViewer } from '../ds/components/EvidenceViewer';
import { getBatch, getFile, listDocuments, putBatch, putFile } from '../lib/db';
import { clearLocalData, deleteLocalBatch } from './storage';
vi.mock('../lib/pdf', () => ({ renderFile: vi.fn(async () => [{ page: 1, width: 100, height: 100, data: 'AA==', mimeType: 'image/jpeg' }, { page: 2, width: 100, height: 100, data: 'AA==', mimeType: 'image/jpeg' }]) }));
let container: HTMLDivElement;
let root: Root;
const render = async (node: ReactNode) => { await act(async () => { root.render(node); }); };
const click = async (element: Element) => { await act(async () => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const button = (text: string) => Array.from(document.querySelectorAll('button')).find(b => b.textContent === text || b.getAttribute('aria-label') === text)!;
const input = async (element: HTMLInputElement, value: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); }); };
const select = async (element: HTMLSelectElement, value: string) => { await act(async () => { element.value = value; element.dispatchEvent(new Event('change', { bubbles: true })); }); };
const fixture = (id: string, name = `${id}.pdf`) => { const value = invoiceInput(); value.batchId = id; value.file.file_id = `file_${id}`; value.file.filename = name; return buildBatch(value); };
beforeEach(async () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await clearLocalData(); localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
it('Home stats use batchSummary; document type search and clear restore real uploads', async () => {
  const docs = [fixture('a', 'alpha.pdf'), fixture('b', 'beta.pdf')];
  function Page() { const [search, setSearch] = useState(''); return <><SearchInput value={search} onChange={setSearch} /><Home docs={docs} settings={loadSettings()} busy={null} onFiles={() => {}} search={search} /></>; }
  await render(<Page />);
  const totals = batchSummary(docs);
  expect(Array.from(container.querySelectorAll('.ds-stat-value')).map(n => n.textContent)).toEqual([String(totals.pages), String(totals.documents), String(totals.transactions)]);
  expect(Array.from(container.querySelectorAll('th')).map(n => n.textContent)).toContain('Actions');
  await click(container.querySelector('[aria-label="Open alpha.pdf"]')!);
  expect(location.hash).toContain('/doc/a');
  await input(container.querySelector('input[type="search"]')!, 'alpha');
  expect(container.querySelector('tbody')!.textContent).toContain('alpha.pdf'); expect(container.querySelector('tbody')!.textContent).not.toContain('beta.pdf');
  await click(container.querySelector('[aria-label="Clear search"]')!);
  expect(container.querySelector('tbody')!.textContent).toContain('beta.pdf');
  await input(container.querySelector('input[type="search"]')!, 'purchase invoice'); expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
  await input(container.querySelector('input[type="search"]')!, 'no-such-upload');
  expect(container.querySelector('.ds-empty')?.textContent).toContain('No matching uploads');
  expect(container.querySelector('tbody')?.textContent).not.toContain('alpha.pdf');
  await click(container.querySelector('[aria-label="Clear search"]')!);
  expect(container.querySelector('tbody')?.textContent).toContain('alpha.pdf');
});
it('Home keeps the Recent uploads caption available while hiding the duplicate heading visually', async () => {
  await render(<Home docs={[fixture('recent')]} settings={loadSettings()} busy={null} onFiles={() => {}} />);
  const caption = container.querySelector('caption')!;
  expect(caption.classList.contains('ds-visually-hidden')).toBe(true);
  expect(caption.textContent).toBe('Recent uploads');
  expect(container.querySelector('.studio-records .ds-row-between h2')?.textContent).toBe('Recent uploads');
  const recentUploadsHeader = container.querySelector('.studio-records .ds-row-between h2')?.parentElement!;
  expect(recentUploadsHeader.classList.contains('ds-card-header')).toBe(true);
  expect(recentUploadsHeader.classList.contains('ds-row-between')).toBe(true);
  expect(container.querySelector('a[href="#/documents"]')?.textContent).toBe('View all');
});
it('links all local demos without adding sample records to Home', async () => {
  await render(<Home docs={[]} settings={loadSettings()} busy={null} onFiles={() => {}} />);
  expect(Array.from(container.querySelectorAll('.intro-docs a'), link => link.getAttribute('href')))
    .toEqual(['#/demo', '#/demo/purchase-order', '#/demo/delivery-order']);
  expect(container.querySelectorAll('tbody tr')).toHaveLength(0);
  expect(container.querySelector('a[href="#/demo/workspace"]')).not.toBeNull();
  expect(container.querySelector('.studio-setup')).toBeNull();
  expect(container.querySelector('[role="radiogroup"]')?.closest('[hidden]')).not.toBeNull();
});

it('resets the library search and both filters together', async () => {
  const docs = [fixture('alpha'), fixture('beta')];
  function Page() {
    const [search, setSearch] = useState('alpha');
    return <Documents docs={docs} search={search} onClearSearch={() => setSearch('')} onDeleted={() => {}} />;
  }
  await render(<Page />);
  await select(container.querySelector('[aria-label="Status filter"]')!, 'failed');
  await select(container.querySelector('[aria-label="Document type filter"]')!, 'purchase_invoice');
  expect(container.textContent).toContain('No matching uploads');
  await click(button('Reset'));
  expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(Array.from(container.querySelectorAll('select'), control => control.value)).toEqual(['all', '']);
  expect(container.querySelector('nav[aria-label="Pagination"]')).toBeNull();
});

it('Home describes the selected extraction mode and places provider disclosure before upload', async () => {
  await render(<Home docs={[]} settings={loadSettings()} busy={null} onFiles={() => {}} />);
  expect(container.querySelector('nav[aria-label="Breadcrumb"]')).toBeNull();
  const group = container.querySelector('[role="radiogroup"][aria-label="Extraction mode"]')!;
  const description = document.getElementById(group.getAttribute('aria-describedby')!)!;
  expect(description.textContent).toBe('AI chooses the document type and extracts every field it finds.');
  await click(container.querySelector('input[value="targeted"]')!);
  expect(description.textContent).toBe('Only the fields of the selected template are extracted.');
  const disclosure = Array.from(container.querySelectorAll('p')).find(p => p.textContent?.startsWith('Pages are sent to'))!;
  expect(disclosure.textContent).toContain(providerInfo(loadSettings().provider).recipient);
  const dropzone = container.querySelector('.ds-dropzone')!;
  expect(disclosure.compareDocumentPosition(dropzone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(container.querySelector('section[aria-label="Add documents"]')).toBe(dropzone);
  expect(dropzone.textContent).toContain('Add documents');
  expect(dropzone.textContent).not.toContain('Drag and drop documents here');
});
it('Home exposes only the Agent activity live region while busy', async () => {
  await render(<Home docs={[]} settings={loadSettings()} busy="Reading page 1" onFiles={() => {}} steps={[{ summary: 'Classifying' } as never]} />);
  expect(container.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).toHaveLength(1);
  expect(container.querySelector('[role="status"][aria-label="Agent activity"]')?.textContent).toContain('Classifying');
  expect(container.querySelector('progress')).not.toBeNull();
});
it('Documents sorts the whole result before pagination and filters by status', async () => {
  const docs = Array.from({ length: 12 }, (_, i) => fixture(String(i), `${String(12-i).padStart(2,'0')}.pdf`));
  docs[0].batch.status = 'failed';
  await render(<Documents docs={docs} search="" onDeleted={() => {}} />);
  await click(button('File name'));
  expect(container.querySelector('th')!.getAttribute('aria-sort')).toBe('ascending');
  expect(container.querySelector('tbody td')!.textContent).toBe('01.pdf');
  await click(button('Next'));
  expect(container.querySelector('tbody td')!.textContent).toBe('11.pdf');
  await select(container.querySelector('select')!, 'failed');
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1); expect(container.querySelector('tbody td')!.textContent).toBe('12.pdf');
});
it('Review Queue orders by blockers and omits validated and approved transactions with no blockers', async () => {
  const good = fixture('good'); const bad = fixture('bad'); bad.transactions[0].data.currency = ''; bad.transactions[0].data.supplier_name = ''; const worse = recomputeIssues(bad);
  const mild = fixture('mild'); mild.transactions[0].status = 'draft';
  const docs = [good, mild, worse];
  await render(<ReviewQueue docs={docs} />);
  expect(container.querySelector('tbody td')!.textContent).toBe('bad.pdf');
  expect(reviewRows(docs).map(r => r.batch.batch.batch_id)).toEqual(['bad', 'mild']);
});
it('nav prioritizes daily work, hides zero review badge and keeps the disabled-item contract', async () => {
  const items = [...navItems('home', 0), { href: '#/future', label: 'Future', icon: 'tag' as const, disabled: true, reason: 'Coming soon' }];
  await render(<Sidebar items={items} />);
  for (const [label, href] of [['Home', '#/'], ['Documents', '#/documents'], ['Review Queue', '#/review'], ['Three-way match', '#/match'], ['More tools', '#/tools'], ['Settings', '#/settings']]) {
    const link = Array.from(container.querySelectorAll('a')).find(n => n.querySelector('span')?.textContent === label)!;
    expect(link.getAttribute('href')).toBe(href); expect(link.getAttribute('aria-disabled')).toBeNull();
  }
  const future = Array.from(container.querySelectorAll('a')).find(n => n.querySelector('span')?.textContent === 'Future')!;
  expect(future.getAttribute('aria-disabled')).toBe('true'); expect(future.hasAttribute('href')).toBe(false); expect(future.querySelector('.ds-badge')?.textContent).toBe('Coming soon');
  expect(document.getElementById(future.getAttribute('aria-describedby')!)!.textContent).toContain('Coming soon');
  const review = Array.from(container.querySelectorAll('a')).find(a => a.querySelector('span')?.textContent === 'Review Queue')!;
  expect(review.querySelector('.ds-badge')).toBeNull();
  await click(container.querySelector('[aria-label="Collapse sidebar"]')!);
  const disabled = container.querySelector('[aria-label="Future"]')!;
  expect(disabled.querySelector('.ds-badge')).toBeNull();
  await act(async () => { disabled.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
  const tooltip = container.querySelector('[role="tooltip"]')!;
  expect(tooltip.textContent).toContain('Future: Coming soon');
  expect(disabled.getAttribute('aria-describedby')?.split(' ')).toContain(tooltip.id);
});
it('Workspace selects field evidence on its page, records reason and enables approval after correction', async () => {
  let original = fixture('review'); original.pages.push({ ...structuredClone(original.pages[0]), page_number: 2 }); original.source_files[0].page_count = 2;
  original.documents[0].page_refs.push({ ...original.documents[0].page_refs[0], page_number: 2 });
  original.pages[1].regions[0].region_id = 'r_second'; original.documents[0].page_refs[1].region_id = 'r_second';
  original.evidence[0].sources[0].page_number = 2;
  original.transactions[0].data.currency = ''; original = recomputeIssues(original);
  await putFile(original.source_files[0].file_id, new Blob(['image'], { type: 'image/png' }));
  let saved: Batch | undefined;
  function Page() { const [doc, setDoc] = useState(original); return <Workspace doc={doc} onSaved={next => { saved = next; setDoc(next); }} />; }
  await render(<Page />);
  expect(button('Approve').disabled).toBe(true); expect(container.textContent).toContain('blocking issues before approval');
  expect(container.querySelectorAll('.ds-notice')).toHaveLength(1);
  expect(container.querySelector('.ds-notice')?.textContent).toContain('2 blockers.');
  await click(container.querySelector('a[href="#workspace-issues"]')!);
  expect(document.activeElement?.id).toBe('workspace-issues');
  expect(button('Correct Currency')).toBeDefined();
  expect(button('Waive')).toBeUndefined();
  expect(Array.from(container.querySelectorAll('[role="tab"]')).find(n => n.textContent?.startsWith('Issues'))?.getAttribute('aria-selected')).toBe('true');
  await click(Array.from(container.querySelectorAll('[role="tab"]')).find(n => n.textContent === 'Fields')!);
  await click(button('Details for Supplier name')); await click(button('View source for Supplier name'));
  expect(container.textContent).toContain('Page 2 of 2');
  await vi.waitFor(() => expect(container.querySelector('[data-testid="bbox"]')?.getAttribute('aria-label')).toContain('Supplier name (selected)'));
  await click(button('Edit Supplier name'));
  expect(container.querySelector('form .ds-excerpt figcaption')?.textContent).toBe('Original · Page 2');
  await click(button('Cancel'));
  expect(saved).toBeUndefined();
  await click(button('Edit Currency')); await input(container.querySelector('[aria-label="Edit currency"]') ?? container.querySelector('form input')!, 'SGD');
  const reason = container.querySelectorAll('form input')[1] as HTMLInputElement; await input(reason, 'Checked original');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await vi.waitFor(() => expect(saved?.transactions[0].data.currency).toBe('SGD'));
  expect(saved?.reviews.at(-1)?.reason).toBe('Checked original'); await vi.waitFor(() => expect(button('Approve').disabled).toBe(false)); // `saved` is set before React shows the new document
  await click(button('Approve')); await vi.waitFor(() => expect(saved?.transactions[0].status).toBe('approved'));
  await vi.waitFor(() => expect(container.textContent).toContain('Approved · Ready for export'));
  expect(container.querySelector('a[href="#workspace-issues"]')).toBeNull();
});
it('Workspace separates confidence from field validation and locates a matching issue in the PDF', async () => {
  let doc = fixture('validation-source');
  doc.transactions[0].data.total_amount = '13755.00';
  doc.evidence.find(e => e.field_pointer === '/total_amount')!.confidence = 1;
  doc = recomputeIssues(doc);
  await putFile(doc.source_files[0].file_id, new Blob(['image'], { type: 'image/png' }));
  await render(<Workspace doc={doc} onSaved={() => {}} />);
  const row = [...container.querySelectorAll('.workspace-field')].find(e => e.querySelector('strong')?.textContent === 'Total amount')!;
  expect(row.textContent).toContain('Validation error');
  await click(button('Details for Total amount'));
  expect(row.textContent).toContain('Extraction confidence: 100%');
  expect(row.textContent).toContain('Validation result: line amounts do not match total.');
  await click(Array.from(container.querySelectorAll('[role="tab"]')).find(n => n.textContent?.startsWith('Issues'))!);
  const issue = [...container.querySelectorAll('.ds-card')].find(e => e.textContent?.includes('/total_amount: line amounts do not match total.'))!;
  await click([...issue.querySelectorAll('button')].find(b => b.textContent === 'View source for Total amount')!);
  await vi.waitFor(() => expect(container.querySelector('[data-testid="bbox"]')?.getAttribute('aria-label')).toContain('Total amount (selected)'));
});
it('Workspace divider adjusts the viewer width with keyboard and clamps its range', async () => {
  await render(<Workspace doc={fixture('divider')} onSaved={() => {}} />);
  const divider = container.querySelector<HTMLElement>('[role="separator"][aria-label="Resize document viewer"]')!;
  const press = (key: string) => act(() => divider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
  expect(divider.getAttribute('aria-valuenow')).toBe('50');
  press('ArrowRight'); expect(divider.getAttribute('aria-valuenow')).toBe('52');
  press('End'); press('ArrowRight'); expect(divider.getAttribute('aria-valuenow')).toBe('70');
  press('Home'); press('ArrowLeft'); expect(divider.getAttribute('aria-valuenow')).toBe('30');
  expect(container.querySelector('.workspace-split')?.getAttribute('style')).toContain('--viewer-width: 30%');
});
it('Workspace adds and edits a document-only row column with audit history', async () => {
  const original = fixture('new-column');
  let saved: Batch | undefined;
  function Page() { const [doc, setDoc] = useState(original); return <Workspace doc={doc} onSaved={next => { saved = next; setDoc(next); }} />; }
  await render(<Page />);
  await click(button('Add row column'));
  await input(container.querySelector('form input')!, 'Warehouse');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await vi.waitFor(() => expect(saved?.transactions[0].data.line_items).toMatchObject([{ warehouse: null }]));
  // onSaved fires before React commits the new column controls.
  await vi.waitFor(() => expect(button('Edit Warehouse row 1')).toBeDefined());
  await click(button('Edit Warehouse row 1'));
  await input(container.querySelector('form input')!, 'West');
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await vi.waitFor(() => expect(saved?.transactions[0].data.line_items).toMatchObject([{ warehouse: 'West' }]));
  expect((await getBatch(original.batch.batch_id))?.transactions[0].data.line_items).toMatchObject([{ warehouse: 'West' }]);
  expect(saved?.reviews.slice(-2).map(r => r.action)).toEqual(['correct', 'correct']);
});
it('Home accepts WebP by MIME or extension while rejecting TIFF in the same selection', async () => {
  const accepted: File[][] = [];
  await render(<Home docs={[]} settings={loadSettings()} busy={null} onFiles={files => accepted.push(files)} />);
  const webp = new File(['webp'], 'scan.webp', { type: 'image/webp' });
  const inferred = new File(['webp'], 'SCAN.WEBP');
  const tiff = new File(['tiff'], 'scan.tiff', { type: 'image/tiff' });
  const chooser = container.querySelector('input[type="file"]')!;
  expect(container.textContent).not.toContain('TIFF');
  Object.defineProperty(chooser, 'files', { configurable: true, value: [webp, inferred, tiff] });
  await act(async () => { chooser.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(accepted).toEqual([[webp, inferred]]);
  expect(container.querySelector('.ds-notice')?.textContent).toContain('TIFF is not supported.');
  expect(container.querySelector('.ds-notice')?.textContent).not.toContain('pages per file');
});
it('Workspace searches hundreds of statement entries grouped under their document', async () => {
  const source = invoiceInput();
  source.output = { document_type: 'statement', fields: [], line_items: Array.from({ length: 300 }, (_, i) => ({ description: `Payment ${i + 1}`, reference: `REF-${i + 1}` })) };
  const batch = buildBatch(source);
  await render(<Workspace doc={batch} onSaved={() => {}} />);
  expect(container.querySelectorAll('select optgroup option')).toHaveLength(301);
  const search = [...container.querySelectorAll('input')].find(element => element.id === [...container.querySelectorAll('label')].find(l => l.textContent === 'Search transactions')?.htmlFor)!;
  await input(search, 'REF-299');
  expect([...container.querySelectorAll('select option')].map(option => (option as HTMLOptionElement).value)).toEqual(['t_1', 't_1_entry_299']);
  await select(container.querySelector('select')!, 't_1_entry_299');
  expect(container.textContent).toContain('Payment 299');
  expect(button('Approve').disabled).toBe(false);
  expect(batchSummary([batch]).transactions).toBe(301);
  expect(reviewRows([batch])).toEqual([]);
}, 30000); // Renders 300 entries: 3-4s alone, about 10s when two test suites share the machine; 15s left too little room on a slow CI runner.
it('Workspace humanizes issues and switches clean and evidence JSON', async () => {
  const doc = fixture('json'); await render(<Workspace doc={doc} onSaved={() => {}} />);
  const issues = Array.from(container.querySelectorAll('[role="tab"]')).find(n => n.textContent?.startsWith('Issues'))!; await click(issues);
  expect(container.textContent).toContain('Low confidence'); expect(container.textContent).toContain('LOW_CONFIDENCE');
  await click(Array.from(container.querySelectorAll('[role="tab"]')).find(n => n.textContent === 'JSON')!);
  const clean = JSON.parse(container.querySelector('pre')!.textContent!); expect(clean.total_amount).toBe(doc.transactions[0].data.total_amount); expect(clean.schema_version).toBeUndefined();
  await click(container.querySelector('input[value="full"]')!); const full = JSON.parse(container.querySelector('pre')!.textContent!); expect(full.schema_version).toBe('2.0.0'); expect(full.evidence[0].sources[0].bbox).toEqual(doc.evidence[0].sources[0].bbox);
});
it('Settings clamps page limits, persists density and confirms clear without deleting unrelated storage', async () => {
  const doc = fixture('stored'); await putBatch(doc); await putFile(doc.source_files[0].file_id, new Blob(['original'])); localStorage.setItem('unrelated', 'keep');
  localStorage.setItem(REQUEST_KEY, JSON.stringify({favorites:[],recent:[]}));
  await render(<ThemeProvider><SettingsPage settings={loadSettings()} onChange={() => {}} batchCount={1} migration={{ migrated: 1, skipped: 0 }} /></ThemeProvider>);
  await input(container.querySelector('input[type="number"]')!, '700'); expect((container.querySelector('input[type="number"]') as HTMLInputElement).value).toBe('500');
  await click(button('Save extraction settings')); expect(loadSettings().maxPages).toBe(500);
  await click(container.querySelector('input[value="compact"]')!); expect(loadPreferences().density).toBe('compact');
  await click(button('Clear all local data')); expect(document.querySelector('[role="dialog"]')?.textContent).toContain('provider API keys'); expect(await getBatch(doc.batch.batch_id)).toEqual(doc);
  await click(button('Delete all local data')); expect(await getBatch(doc.batch.batch_id)).toBeUndefined(); expect(await getFile(doc.source_files[0].file_id)).toBeUndefined(); expect(await listDocuments()).toEqual([]); expect(localStorage.getItem('unrelated')).toBe('keep');
  expect(localStorage.getItem(REQUEST_KEY)).toBeNull();
});
it('batch delete removes unshared originals but preserves another batch reference', async () => {
  const a = fixture('one'); const second = invoiceInput(); second.batchId = 'two'; second.file.file_id = a.source_files[0].file_id; const b = buildBatch(second);
  await putBatch(a); await putBatch(b); await putFile(a.source_files[0].file_id, new Blob(['original']));
  await deleteLocalBatch(a); expect(await getBatch(a.batch.batch_id)).toBeUndefined(); expect(await getFile(a.source_files[0].file_id)).toBeDefined();
  await deleteLocalBatch(b); expect(await getFile(a.source_files[0].file_id)).toBeUndefined();
});
it('readonly viewer navigates unprocessed pages and clamps zoom controls', async () => {
  function Viewer() { const [page, setPage] = useState(1); return <EvidenceViewer pages={[{ number: 1, src: 'data:image/png;base64,AA==' }, { number: 2, pending: true }]} page={page} onPageChange={setPage} />; }
  await render(<Viewer />); await click(button('Next page')); expect(container.textContent).toContain('Page 2 not processed'); expect(button('Next page').disabled).toBe(true);
  await click(button('Previous page')); await click(container.querySelector('[aria-label="Zoom in"]')!); expect(container.querySelector('.ds-evidence-page')?.getAttribute('style')).toBe('width: 125%;'); await click(button('Fit width')); expect(container.querySelector('.ds-evidence-page')?.getAttribute('style')).toBe('width: 100%;');
});
it('deleting a migrated upload removes only its migration source so it cannot reappear', async () => {
  const migrated = invoiceInput(); migrated.batchId = 'legacy_old'; migrated.file.file_id = 'legacy_file_old'; const batch = buildBatch(migrated);
  const record = { id: 'old', name: 'old.pdf', mime: 'application/pdf', size: 3, createdAt: 0, pageCount: 1, envelope: { schema_version: '1.0', document_id: 'old', document_type: 'other', status: 'ready', extraction: {}, evidence: {}, model: null, audit: [], validation: { schema_valid: true, totals_match: null, missing_required: [], low_confidence: [], standards_issues: [], needs_review: false } } };
  await putBatch(batch); await putFile('old', new Blob(['legacy'])); await putFile('legacy_file_old', new Blob(['migrated']));
  // IndexedDB exposes event completion, and this repository targets ES2022.
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('idp-studio');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result; const tx = db.transaction('documents', 'readwrite');
      tx.objectStore('documents').put(record); tx.objectStore('documents').put({ ...record, id: 'unrelated' });
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
  await deleteLocalBatch(batch);
  expect(await getBatch('legacy_old')).toBeUndefined();
  expect(await getFile('old')).toBeUndefined(); expect(await getFile('legacy_file_old')).toBeUndefined();
  expect((await listDocuments()).map(d => d.id)).toEqual(['unrelated']);
});
const unprocessed = (id: string, status: 'processing' | 'failed' = 'processing') => {
  const input = invoiceInput(); input.batchId = id; input.file.file_id = `file_${id}`; input.file.filename = 'IPJEM23058814.pdf';
  input.pages = [1, 2].map(n => ({ page_number: n, width: 595, height: 842 })); input.renderedPageCount = 1;
  const batch = buildBatch(input);
  for (const page of batch.pages) { page.status = 'pending'; page.regions = []; page.unassigned_reason = 'review_pending'; }
  batch.documents = []; batch.transactions = [];
  const next = recomputeIssues(batch); next.batch.status = status; return next;
};
it('Home: an interrupted upload states what happened and offers retry and delete', async () => {
  const batch = unprocessed('stopped'); await putBatch(batch);
  const retried: string[] = []; const deleted = vi.fn();
  await render(<Home docs={[batch]} settings={loadSettings()} busy={null} onFiles={() => {}} onRetry={id => retried.push(id)} onDeleted={deleted} />);
  const text = container.textContent ?? '';
  expect(text).toContain('Interrupted'); expect(text).toContain('Page coverage 0 of 2');
  expect(text).toContain('Pages 1, 2 were not processed, so export is blocked.'); expect(text).not.toContain('Unprocessed pages');
  await click(button('Retry extraction')); expect(retried).toEqual(['stopped']);
  await click(button('Delete upload')); expect(document.body.textContent).toContain('Delete upload?');
  await click(button('Delete'));
  expect(await getBatch('stopped')).toBeUndefined(); expect(deleted).toHaveBeenCalledTimes(1);
});
it('Home: an incomplete upload can retry or open in Workspace', async () => {
  const batch = unprocessed('incomplete');
  batch.batch.status = 'review_required';
  await render(<Home docs={[batch]} settings={loadSettings()} busy={null} onFiles={() => {}} onRetry={() => {}} />);
  const card = Array.from(container.querySelectorAll('.ds-card')).find(item => item.querySelector('h2')?.textContent === 'IPJEM23058814.pdf')!;
  const actions = Array.from(card.querySelectorAll('button')).map(item => item.textContent);
  expect(actions).toEqual(['Retry extraction', 'Open in Workspace', 'Delete upload']);
  await click(Array.from(card.querySelectorAll('button')).find(item => item.textContent === 'Open in Workspace')!);
  expect(location.hash).toBe('#/doc/incomplete');
});
it('Home: while extraction runs the card shows Processing and blocks retry and delete; a failed upload shows Failed with retry', async () => {
  const running = unprocessed('running');
  await render(<Home docs={[running]} settings={loadSettings()} busy="Reading page 2" onFiles={() => {}} onRetry={() => {}} onDeleted={() => {}} />);
  expect(container.textContent).toContain('Processing'); expect(container.textContent).toContain('Reading page 2');
  expect(button('Retry extraction')).toBeUndefined(); expect(button('Delete upload').disabled).toBe(true); expect(button('Open in Workspace').disabled).toBe(false);
  await render(<Home docs={[unprocessed('broken', 'failed')]} settings={loadSettings()} busy={null} onFiles={() => {}} onRetry={() => {}} onDeleted={() => {}} />);
  expect(container.textContent).toContain('Failed'); expect(button('Retry extraction').disabled).toBe(false);
});

it('Review Queue combines search and status filters and resets them without changing priority', async () => {
  const doc = fixture('pending');
  doc.transactions[0].data.currency = '';
  await render(<ReviewQueue docs={[recomputeIssues(doc)]} />);
  await input(container.querySelector('input[type="search"]')!, 'abc trading');
  expect(container.querySelector('tbody td')?.textContent).toBe('pending.pdf');
  await select(container.querySelectorAll('select')[2], 'other');
  expect(container.textContent).toContain('No matching transactions');
  await click(button('Reset'));
  expect(container.querySelector('tbody td')?.textContent).toBe('pending.pdf');
});

it('Documents intersects file type with status and search', async () => {
  const doc = fixture('type-filter');
  const other = fixture('other');
  other.documents[0].document_type = 'unknown';
  await render(<Documents docs={[doc, other]} search=".pdf" onDeleted={() => {}} />);
  await select(container.querySelector('[aria-label="Document type filter"]')!, 'purchase_invoice');
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(container.querySelector('tbody td')?.textContent).toBe('type-filter.pdf');
  await select(container.querySelector('[aria-label="Status filter"]')!, 'failed');
  expect(container.textContent).toContain('No matching uploads');
});

it('opens the matching line item correction from the review panel and requires a reason', async () => {
  const doc = fixture('cell-review');
  const rows = doc.transactions[0].data.line_items as { amount: string }[];
  rows[0].amount = 'bad';
  let saved: Batch | undefined;
  await render(<Workspace doc={recomputeIssues(doc)} onSaved={next => { saved = next; }} />);
  await click(button('Correct Amount row 1'));
  expect(container.querySelectorAll('form')).toHaveLength(1);
  expect(container.querySelector('.ds-review-panel form label')?.textContent).toBe('Edit Amount row 1');
  const inputs = container.querySelectorAll('form input');
  expect(document.activeElement).toBe(inputs[0]);
  expect(button('Save correction').disabled).toBe(true);
  await input(inputs[0] as HTMLInputElement, '1280.00');
  await input(inputs[1] as HTMLInputElement, 'Read from printed row');
  await act(async () => {
    button('Save correction').click();
    await vi.waitFor(() => expect(saved?.reviews.at(-1)?.reason).toBe('Read from printed row'));
  });
  expect(saved?.transactions[0].data.line_items).toEqual([expect.objectContaining({ amount: '1280.00' })]);
});

it('requires a new choice if a selected saved purchase invoice disappears', async () => {
  const docs = ['order', 'delivery', 'first', 'second'].map(id => fixture(id));
  docs[0].transactions[0].transaction_type = 'purchase_order';
  docs[1].transactions[0].transaction_type = 'delivery_order';
  const onChange = vi.fn();
  await render(<Match docs={docs} onChange={onChange} />);
  const picker = container.querySelector('select')!;
  expect(picker.options).toHaveLength(3);
  await select(picker, picker.options[1].value);
  const chosen = onChange.mock.calls[0][0];
  await render(<Match docs={docs} chosen={chosen} onChange={onChange} />);
  expect(container.querySelector('.comparison')).toBeTruthy();
  await click(container.querySelector('.match-extra input')!);
  const multiple = onChange.mock.calls[1][0];
  expect(multiple.extra.purchase_invoice).toHaveLength(1);
  await render(<Match docs={docs} chosen={multiple} onChange={onChange} />);
  expect(container.querySelectorAll('a[href*=\"/doc/\"]')).toHaveLength(4);
  await render(<Match docs={docs.filter(b => b.batch.batch_id !== 'first')} chosen={chosen} onChange={onChange} />);
  expect(container.querySelector('.comparison')).toBeNull();
  const remaining = container.querySelector('select')!;
  expect(remaining.value).toBe('');
  await select(remaining, remaining.options[1].value);
  expect(onChange.mock.calls[2][0].purchase_invoice).toContain('/doc/second/');
});
