import { erpMapping, mapInvoice } from './.build/engine.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { receiveInvoices } from './erp.mjs';

const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function createConnector(jobs, { url, token, mappingPath } = {}) {
  let target, names;
  try {
    names = erpMapping(mappingPath ? JSON.parse(readFileSync(mappingPath,'utf8')) : {});
    if (url) {
      target = new URL(url);
      const local = target.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(target.hostname);
      if ((!local && target.protocol !== 'https:') || target.username || target.password || target.search || target.hash) throw new Error();
    }
  } catch { throw new Error('Invalid ERP endpoint or mapping'); }
  const configured = !!(target && token?.trim());
  const busy = new Set();

  async function preview(job) {
    const drafts = [];
    const { review } = await receiveInvoices(job, draft => {
      drafts.push({ external_id: draft.external_id, payload: mapInvoice(names,draft) });
    },Object.keys(names.header));
    const destination = target?.href ?? null;
    const intent = digest([job.job_id, destination, drafts]);
    const ledger = jobs.ledger(job.job_id);
    const changed = !!ledger && ledger.intent !== intent;
    const sent = ledger?.sent ?? [];
    const pending = drafts.filter(draft => !sent.includes(draft.external_id));
    const revision = ledger?.revision ?? 0;
    return { intent, revision, view: { configured, destination, changed, sent, review, drafts: pending,
      preview_id: digest([intent, revision, sent, configured]) } };
  }

  async function deliver({ external_id, payload }) {
    const response = await fetch(target, {
      method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': digest(external_id) },
      body: JSON.stringify(payload),
    });
    if (!response.ok) { await response.body?.cancel(); throw new Error(); }
    const receipt = await response.json();
    if (receipt?.external_id !== external_id || receipt.status !== 'draft') throw new Error();
  }

  async function handle(id, method, ifMatch, send, fail) {
    if (busy.has(id)) return fail(409, 'erp_busy');
    const job = jobs.read(id);
    if (!job) return fail(404, 'not_found');
    if (job.status !== 'done' || !job.batch) return fail(409, 'job_incomplete');
    busy.add(id);
    jobs.hold(id);
    try {
      let mapped;
      try { mapped=await preview(job); } catch { return fail(422,'invalid_erp_value'); }
      const {view,intent,revision}=mapped;
      if (method === 'GET') return send(200, view);
      if (!configured) return fail(409, 'erp_unconfigured');
      if (view.changed) return fail(409, 'erp_intent_changed');
      if (ifMatch !== '"' + view.preview_id + '"') return fail(412, 'preview_required');
      if (!view.drafts.length) return fail(409, 'no_pending_drafts');
      // Persist the attempt before I/O. An uncertain response must be retried with the same remote key.
      const ledger = { intent, revision: revision + 1, sent: [...view.sent] };
      jobs.record(id, ledger);
      for (const draft of view.drafts) {
        try { await deliver(draft); }
        catch { return fail(502, 'erp_unconfirmed'); }
        ledger.sent.push(draft.external_id);
        jobs.record(id, ledger);
      }
      return send(200, (await preview(job)).view);
    } finally { jobs.release(id); busy.delete(id); }
  };
  return Object.assign(handle,{mapping:names});
}
