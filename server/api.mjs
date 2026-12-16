import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PROVIDERS, setupProblem, validateProfile, validLayouts } from './.build/engine.mjs';
import { createConnector } from './connector.mjs';
import { createWebhook } from './webhook.mjs';
import { createJobs } from './jobs.mjs';
import { choices, controlled, parsePolicy } from './policy.mjs';
import { extract } from './runner.mjs';

const hash = value => createHash('sha256').update(value).digest();
function sniff(data) {
  if (data.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (data.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
}

export function api({ token, settings, adminOrigin, erp, maxBytes = 10485760, run = extract, sendModel, jobBudget, ...limits }) {
  if (!token?.trim()) throw new Error('IDP_API_KEY required');
  const credential = hash('Bearer ' + token);
  const webhook=createWebhook(limits.webhook);
  const jobs = createJobs({ ...limits, webhook, run:controlled(run,sendModel) });
  const models = choices(settings);
  const connector = createConnector(jobs, erp);
  const origins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);
  if (adminOrigin) origins.add(new URL(adminOrigin).origin);
  let receiving = 0;
  const server = createServer(async (req, res) => {
    function send(code, data) {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    const fail = (code, error) => send(code, { error });
    try {
      if (req.headers.origin && /^\/v1\/(?:jobs|extract|capabilities|health)(?:[/?]|$)/.test(req.url)) {
        if (!origins.has(req.headers.origin)) return fail(403, 'origin_denied');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, DELETE, POST');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, If-Match, X-Provider, X-Model, Idempotency-Key');
        if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      }
      if (req.method === 'GET' && req.url === '/v1/health') return send(200, jobs.counts());
      if (!timingSafeEqual(credential, hash(req.headers.authorization ?? ''))) return fail(401, 'unauthorized');
      if (req.method==='GET' && req.url==='/v1/capabilities') {
        return send(200,{models,maxPages:settings.maxPages,jobBudget,mapping:connector.mapping});
      }
      const list = /^\/v1\/jobs(?:\?offset=(\d{1,9}))?$/.exec(req.url);
      if (list && req.method === 'GET') return send(200, jobs.list(Number(list[1] ?? 0)));
      const draft = /^\/v1\/jobs\/([a-f0-9-]{36})\/erp$/.exec(req.url);
      if (draft && ['GET', 'POST'].includes(req.method)) {
        return await connector(draft[1], req.method, req.headers['if-match'], send, fail);
      }
      const match = /^\/v1\/jobs\/([a-f0-9-]{36})$/.exec(req.url);
      if (match && ['GET', 'DELETE'].includes(req.method)) {
        const job = jobs.read(match[1], req.method === 'DELETE');
        return job ? send(200, job) : fail(404, 'not_found');
      }
      if (req.method !== 'POST' || req.url !== '/v1/extract') return fail(404, 'not_found');
      const type = req.headers['content-type'];
      if (!/^multipart\/form-data;/i.test(type)) return fail(415, 'multipart_required');
      const automatic = req.headers['x-provider']==='auto';
      if (automatic && (!models.length || req.headers['x-provider-key'] || req.headers['x-model'])) return fail(400,'invalid_routing');
      const provider = automatic ? models[0].provider : req.headers['x-provider'] ?? settings.provider;
      if (!PROVIDERS.some(p => p.id === provider)) return fail(400, 'invalid_provider');
      const model = req.headers['x-model'] ?? settings.models[provider];
      const key = req.headers['x-provider-key'] ?? settings.keys[provider];
      const config = { ...settings, provider, models: { [provider]: model }, keys: { [provider]: key } };
      if (setupProblem(config)) return fail(400, 'provider_unconfigured');
      if (receiving >= 4) return fail(429, 'busy');
      let form;
      receiving++;
      try {
        let size = 0;
        const chunks = [];
        for await (const chunk of req) {
          size += chunk.length;
          if (size > maxBytes + 65536) return fail(413, 'too_large');
          chunks.push(chunk);
        }
        form = await new Response(Buffer.concat(chunks), { headers: { 'Content-Type': type } }).formData();
      } catch { return fail(400, 'invalid_form'); }
      finally { receiving--; }
      const file = form.get('file');
      if (!(file instanceof File) || !file.size || form.getAll('file').length !== 1) return fail(400, 'one_file_required');
      if (file.size > maxBytes) return fail(413, 'too_large');
      const bytes = Buffer.from(await file.arrayBuffer());
      if (sniff(bytes) !== file.type) return fail(415, 'unsupported_file');
      let policy;
      try { policy=parsePolicy(form,jobBudget); } catch { return fail(400,'invalid_policy'); }
      if (policy.budget!=null && !models.some(m=>m.provider===provider && m.reserve!=null && (!model || model===m.model))) return fail(400,'unpriced_model');
      let profile;
      const mode = form.get('mode') ?? 'auto';
      if (mode === 'targeted') {
        try {
          profile = JSON.parse(form.get('profile'));
          if (!Array.isArray(profile?.fields) || !Array.isArray(profile.rowFields) || validateProfile(profile).length) throw new Error();
        } catch { return fail(400, 'invalid_profile'); }
      } else if (mode==='ocr') {
        if (file.type!=='image/jpeg' || form.has('profile') || form.has('layout')) return fail(400,'invalid_mode');
      } else if (mode !== 'auto' || form.has('profile')) return fail(400, 'invalid_mode');
      let layout;
      if (form.has('layout')) {
        try {
          layout = JSON.parse(form.get('layout'));
          if (form.getAll('layout').length !== 1 || !validLayouts(layout, config.maxPages)) throw new Error();
        } catch { return fail(400, 'invalid_layout'); }
      }
      const retry = req.headers['idempotency-key'];
      const digest = hash(JSON.stringify([file.name, hash(bytes).toString('hex'), provider, model, profile, ...(layout ? [layout] : []), ...(mode==='ocr' ? [mode] : []),
        ...(policy.budget || policy.retries ? [policy] : [])])).toString('hex');
      const reply = jobs.submit({ filename: file.name, bytes, settings: config, profile, layout, policy, mode, type: file.type }, retry ? hash(retry).toString('hex') : undefined, digest);
      send(reply.error === 'queue_full' ? 429 : reply.error ? 409 : 202, reply);
    } catch { fail(500, 'server_error'); }
  });
  const timer = setInterval(() => {
    try { jobs.purge(); } catch { console.error('Job cleanup failed'); }
  }, 60000).unref();
  server.on('close', () => { clearInterval(timer); webhook?.close(); });
  return server;
}
