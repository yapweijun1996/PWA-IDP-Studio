import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { receiveInvoices } from './erp.mjs';

const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const defaults = JSON.parse(readFileSync(new URL('./erp.mapping.json', import.meta.url), 'utf8'));

function mapping(path) {
  if (!path) return defaults;
  const overrides = JSON.parse(readFileSync(path, 'utf8'));
  const result = structuredClone(defaults);
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new Error();
  for (const [section, fields] of Object.entries(overrides)) {
    if (!Object.hasOwn(defaults, section) || !fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error();
    for (const [key, name] of Object.entries(fields)) {
      if (!Object.hasOwn(defaults[section], key) || typeof name !== 'string' ||
          !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) || name in Object.prototype) throw new Error();
      result[section][key] = name;
    }
    const names = Object.values(result[section]);
    if (names.length !== new Set(names).size) throw new Error();
  }
  return result;
}

function mapFields(names, source) {
  return Object.fromEntries(Object.entries(names).filter(([key]) => source[key] != null)
    .map(([key, name]) => [name, source[key]]));
}

export function createConnector(jobs, { url, token, mappingPath } = {}) {
  let target, names;
  try {
    names = mapping(mappingPath);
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
      const line_items = draft.line_items?.map(row => mapFields(names.line, row));
      drafts.push({ external_id: draft.external_id, payload: mapFields(names.header, { ...draft, line_items }) });
    });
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

  return async function handle(id, method, ifMatch, send, fail) {
    if (busy.has(id)) return fail(409, 'erp_busy');
    const job = jobs.read(id);
    if (!job) return fail(404, 'not_found');
    if (job.status !== 'done') return fail(409, 'job_incomplete');
    busy.add(id);
    jobs.hold(id);
    try {
      const { view, intent, revision } = await preview(job);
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
}
