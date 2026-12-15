// Explicit opt-in only. Sends the bundled synthetic invoice to both providers.
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { loadConfig } from './config.mjs';
import { api } from './api.mjs';
import { buildModel } from './.build/engine.mjs';

const { settings } = loadConfig();
const token = randomUUID();
const dir = await mkdtemp(join(tmpdir(), 'idp-live-'));
const pdf = await readFile(new URL('../src/ui/demo/INV-1048.pdf', import.meta.url));
const server = api({ settings, token, dir, timeoutMs: 150000 });
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/v1/';
  const auth = { Authorization: 'Bearer ' + token };
  for (const provider of ['openai', 'anthropic']) {
    try {
      const model = buildModel({ ...settings, provider }).id;
      const body = new FormData();
      body.set('file', new Blob([pdf], { type: 'application/pdf' }), 'INV-1048.pdf');
      const response = await fetch(base + 'extract', { method: 'POST', headers: { ...auth, 'X-Provider': provider }, body });
      if (!response.ok) { console.error(provider, 'submission failed', response.status); process.exitCode = 1; continue; }
      const { job_id } = await response.json();
      let job;
      do {
        await pause(500);
        job = await fetch(base + 'jobs/' + job_id, { headers: auth }).then(r => r.json());
      } while (['queued','running'].includes(job.status));
      const tx = job.batch?.transactions?.[0];
      const data = tx?.data;
      const checks = {
        invoice: data?.invoice_no === 'INV-1048', order: data?.po_no === 'PO-2084',
        date: data?.invoice_date === '2026-10-26', currency: data?.currency === 'SGD',
        total: Number(data?.total_amount) === 100, lines: data?.line_items?.length === 2,
        eligible: !!job.eligible_transaction_ids?.includes(tx?.transaction_id),
      };
      const clean = [token, ...Object.values(settings.keys)].filter(Boolean).every(k => !JSON.stringify(job).includes(k));
      console.log(provider, /^[a-z0-9.-]+$/.test(model) ? model : 'configured model', job.status, checks, 'credential check', clean);
      if (!clean || !Object.values(checks).every(Boolean)) process.exitCode = 1;
    } catch { console.error(provider, 'live check unavailable'); process.exitCode = 1; }
  }
} finally {
  server.close();
  await rm(dir, { recursive: true, force: true });
}
