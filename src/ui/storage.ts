import { REQUEST_KEY } from '../lib/requestLibrary';
import { MAPPING_KEY } from '../lib/mappingVersions';
import { HISTORY_KEY } from '../lib/playgroundReports';
import { clearProfiles } from '../lib/profiles';
import type { Batch } from '../contract/types';
import { open as openDb, type BatchRecord } from '../lib/db';
import type { DocumentRecord } from '../lib/types';
// ES2022 target does not provide Promise.withResolvers; IndexedDB completes through events.
function mutate(run: (tx: IDBTransaction) => void): Promise<void> {
  return openDb().then(db => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['batches', 'files', 'documents', 'windowed', 'runs', 'evalRuns', 'evalSets'], 'readwrite');
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    try { run(tx); } catch (error) { tx.abort(); reject(error); }
  }));
}
export function deleteLocalBatch(batch: Batch): Promise<void> {
  return mutate(tx => {
    const batches = tx.objectStore('batches');
    const originals = tx.objectStore('files');
    const legacy = tx.objectStore('documents');
    const all = batches.getAll();
    const documents = legacy.getAll();
    documents.onsuccess = () => {
      const remaining = (all.result as BatchRecord[]).filter(r => r.batch.batch.batch_id !== batch.batch.batch_id);
      const legacyRows = documents.result as DocumentRecord[];
      // Remove this migration source too, otherwise startup migration recreates the deleted upload.
      for (const row of legacyRows.filter(r => `legacy_${r.id}` === batch.batch.batch_id)) {
        legacy.delete(row.id);
        if (!remaining.some(r => r.batch.source_files.some(f => f.file_id === row.id || f.storage_ref === row.id))) originals.delete(row.id);
      }
      for (const source of batch.source_files) {
        const shared = remaining.some(r => r.batch.source_files.some(f => f.file_id === source.file_id || f.storage_ref === source.file_id));
        const legacySource = legacyRows.some(r => `legacy_${r.id}` !== batch.batch.batch_id && (r.id === source.file_id || `legacy_file_${r.id}` === source.file_id));
        if (!shared && !legacySource) originals.delete(source.file_id);
      }
      batches.delete(batch.batch.batch_id);
      tx.objectStore('windowed').delete(batch.batch.batch_id);
      const runs = tx.objectStore('runs');
      const request = runs.getAll();
      request.onsuccess = () => { for (const run of request.result as { id: string; batchId: string }[]) if (run.batchId === batch.batch.batch_id) runs.delete(run.id); };
    };
  });
}
export async function clearLocalData(): Promise<void> {
  await mutate(tx => { for (const name of ['batches', 'files', 'documents', 'windowed', 'runs', 'evalRuns', 'evalSets']) tx.objectStore(name).clear(); });
  clearProfiles();
  localStorage.removeItem(HISTORY_KEY);
  localStorage.removeItem(MAPPING_KEY);
  localStorage.removeItem(REQUEST_KEY);
  for (const key of ['idp-studio.agent-config.v1', 'idp-studio.settings.v1', 'idp-studio.tables', 'idp-studio.display', 'idp-studio.theme', 'idp-studio.sidebar']) localStorage.removeItem(key);
}
