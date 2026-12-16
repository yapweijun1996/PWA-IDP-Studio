import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_JOB_CONCURRENCY } from './config.mjs';
import { resultFor } from './runner.mjs';

const terminal = status => ['failed', 'done', 'cancelled'].includes(status);

// A single process owns the store. Persist only metadata and completed results.
// Input buffers, provider settings and abort handles live in the bounded queue.
export function createJobs({ dir, run, webhook, concurrency = DEFAULT_JOB_CONCURRENCY, waiting = 10, timeoutMs = 300000, retentionMs = 604800000, now = Date.now }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const jobs = new Map();
  const queue = [];
  const held = new Set();
  const active = new Map();
  const path = id => join(dir, id + '.json');
  function persist(job, batch) {
    const tmp = path(job.job_id) + '.tmp';
    writeFileSync(tmp, JSON.stringify({ ...job, batch }), { mode: 0o600 });
    renameSync(tmp, path(job.job_id));
    jobs.set(job.job_id, job);
  }
  function notify(job) {
    if (!webhook || job.notification?.status!=='pending') return;
    const id=job.job_id;
    void webhook.deliver(job, notification=>{
      // ERP bookkeeping may have changed while the receiver was responding.
      const latest=jobs.get(id);
      if(!latest || latest.notification?.event_id!==notification.event_id) return false;
      const { batch }=JSON.parse(readFileSync(path(id),'utf8'));
      persist({...latest,notification},batch);
      return true;
    }).catch(error=>{if(error?.name!=='AbortError') console.error('Webhook delivery interrupted');});
  }
  function finish(job, status, error, batch) {
    if (jobs.get(job.job_id) !== job || terminal(job.status)) return;
    const next = { ...job, status, error, retry:status==='done'?undefined:job.retry, notification:webhook?.pending(), expires: now() + retentionMs };
    try { persist(next, batch); notify(next); }
    catch { jobs.set(job.job_id, { ...next, status: 'failed', error: 'storage_failure', notification:undefined }); }
  }
  function purge() {
    for (const [id, job] of jobs) if (!held.has(id) && job.expires <= now()) {
      rmSync(path(id), { force: true });
      jobs.delete(id);
    }
  }
  for (const name of readdirSync(dir)) {
    if (/^[a-f0-9-]{36}\.json\.tmp$/.test(name)) {
      rmSync(join(dir, name), { force: true });
      continue;
    }
    if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
    const { batch, ...job } = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    if (name !== job.job_id + '.json') throw new Error('invalid_store');
    jobs.set(job.job_id, job);
    if (!terminal(job.status)) finish(job, 'failed', 'restarted');
    else if(job.expires>now()) notify(job);
  }
  purge();
  function pump() {
    while (active.size < concurrency && queue.length) {
      const { id, input } = queue.shift();
      const job = jobs.get(id);
      const ctrl = new AbortController();
      active.set(id, ctrl);
      job.status = 'running';
      const timer = setTimeout(() => {
        finish(job, 'failed', 'timeout');
        ctrl.abort();
      }, timeoutMs);
      const progress = value => { job.progress = value; };
      const onParts = parts => { job.source_parts = parts; };
      Promise.resolve().then(() => run({ ...input, onParts, onMetrics:metrics=>{job.metrics=metrics;}, signal: ctrl.signal, id, progress })).then(batch => {
        if (!ctrl.signal.aborted) finish(job, 'done', undefined, batch);
      }).catch(error => {
        if (!ctrl.signal.aborted) finish(job, 'failed', ['page_limit','invalid_layout','invalid_field_region','budget_exceeded'].includes(error?.message) ? error.message : 'extraction_failed');
      }).finally(() => {
        clearTimeout(timer);
        active.delete(id);
        pump();
      });
    }
  }
  return {
    purge,
    hold(id) { held.add(id); },
    release(id) { held.delete(id); },
    ledger(id) { return jobs.get(id)?.erp; },
    record(id, ledger) {
      const { batch } = JSON.parse(readFileSync(path(id), 'utf8'));
      persist({ ...jobs.get(id), erp: structuredClone(ledger) }, batch);
    },
    retryInfo(id) {
      purge();
      const job=jobs.get(id);
      if(!job?.retry || !['failed','cancelled'].includes(job.status)) return;
      return {...job.retry,provider:job.provider,digest:job.digest};
    },
    redeliver(id) {
      purge();
      const job=jobs.get(id);
      if(!job || job.notification?.status!=='failed' || !webhook?.matches(job.notification)) return false;
      const {batch}=JSON.parse(readFileSync(path(id),'utf8'));
      const next={...job,notification:{...job.notification,status:'pending',attempts:0}};
      persist(next,batch);
      notify(next);
      return true;
    },
    list(offset) {
      purge();
      const items = [...jobs.values()].sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0));
      return { counts: this.counts(), total: items.length, webhook_enabled:!!webhook,
        jobs: items.slice(offset, offset + 50).map(({ job_id, filename, provider, created_at, status, progress, error, notification, retry, retry_of }) =>
          ({ job_id, filename, provider, created_at, status, progress, error, retry_of,
            retryable:!!retry && ['failed','cancelled'].includes(status),
            webhook:notification && {status:notification.status,attempts:notification.attempts,event_id:notification.event_id,
              can_resend:notification.status==='failed' && !!webhook?.matches(notification)} })) };
    },
    counts: () => ({ running: active.size, queued: queue.length }),
    submit(input, key, digest) {
      purge();
      if (key) {
        const existing = [...jobs.values()].find(job => job.key === key);
        if (existing) return existing.digest === digest ? { job_id: existing.job_id } : { error: 'idempotency_conflict' };
      }
      if (active.size >= concurrency && queue.length >= waiting) return { error: 'queue_full' };
      const id = randomUUID();
      persist({ job_id: id, key, digest, retry:input.retry, retry_of:input.retryOf, status: 'queued', filename: input.filename, created_at: now(), provider: input.settings.provider, ...(input.mode==='ocr' && {mode:'ocr'}) });
      queue.push({ id, input });
      pump();
      return { job_id: id };
    },
    read(id, cancel = false) {
      purge();
      const job = jobs.get(id);
      if (!job) return;
      if (cancel && !terminal(job.status)) {
        const pos = queue.findIndex(entry => entry.id === id);
        if (pos >= 0) queue.splice(pos, 1);
        finish(job, 'cancelled');
        active.get(id)?.abort();
        return this.read(id);
      }
      const { status, progress, error } = job;
      const info = { job_id: id, status, progress, error, metrics:job.metrics };
      if(job.notification){
        const {status,attempts,event_id}=job.notification;
        info.webhook={status,attempts,event_id};
      }
      if (status !== 'done') return info;
      const { batch } = JSON.parse(readFileSync(path(id), 'utf8'));
      if (job.mode==='ocr') return {...info,ocr:batch.ocr};
      return { ...info, ...(job.source_parts && {source_parts: job.source_parts}), ...resultFor(batch) };
    },
  };
}
