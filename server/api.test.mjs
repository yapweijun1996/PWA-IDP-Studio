import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { createCanvas } from '@napi-rs/canvas';
import { api } from './api.mjs';
import { extract } from './runner.mjs';
import { fakeStream } from './.build/engine.mjs';
import { receiveInvoices } from './erp.mjs';
import { invoice } from '../scripts/e2e/mocks.mjs';

const pdf = readFileSync(new URL('../src/ui/demo/INV-1048.pdf', import.meta.url));
const settings = { provider: 'openai', keys: { openai: 'fake' }, models: {}, maxPages: 5 };
function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'idp-api-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
async function start(t, opts) {
  const token = randomUUID();
  const server = api({ token, settings, ...opts });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const close = () => new Promise(resolve => server.close(resolve));
  t.after(() => server.listening && close());
  const base = 'http://127.0.0.1:' + server.address().port + '/v1/';
  async function request(path, { headers, ...init } = {}, expected = 200) {
    const response = await fetch(base + path, { ...init, headers: { authorization: 'Bearer ' + token, ...headers } });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data).slice(0, 80));
    return data;
  }
  const submit = (name, headers = {}, expected = 202, data = pdf, type = 'application/pdf') => {
    const body = new FormData();
    body.set('file', new Blob([data], { type }), name);
    return request('extract', { method: 'POST', body, headers }, expected);
  };
  async function result(id) {
    for (let i = 0; i < 200; i++) {
      const job = await request('jobs/' + id);
      if (!['running', 'queued'].includes(job.status)) return job;
      await pause(10);
    }
    assert.fail('Job did not settle');
  }
  return { request, submit, result, close, token };
}
const mockExtract = input => extract({ ...input, streamFn: fakeStream([JSON.stringify(invoice(input.filename.startsWith('bad')))]) });

test('PDF via shared engine, repeated ERP reads, blocked invoice, restart and expiration', async t => {
  let time = Date.now();
  const dir = scratch(t);
  const opts = { dir, run: mockExtract, now: () => time, retentionMs: 1000 };
  const client = await start(t, opts);
  const headers = { 'Idempotency-Key': randomUUID(), 'X-Provider-Key': randomUUID() };
  const { job_id } = await client.submit('ok.pdf', headers);
  assert.deepEqual(await client.submit('ok.pdf', headers), { job_id });
  await client.submit('other.pdf', headers, 409);
  const good = await client.result(job_id);
  assert.equal(good.status, 'done');
  assert.equal(good.eligible_transaction_ids.length, 1);
  const drafts = new Map();
  const save = d => drafts.set(d.external_id, d);
  await receiveInvoices(good, save);
  await receiveInvoices(await client.result(job_id), save);
  assert.equal(drafts.size, 1);
  assert.equal([...drafts.values()][0].total_amount, '10.00');
  const blocked = await client.result((await client.submit('bad.pdf')).job_id);
  assert.equal(blocked.status, 'done');
  assert.ok(blocked.batch.issues.some(i => i.rule_code === 'TOTALS_MISMATCH'));
  assert.deepEqual(blocked.eligible_transaction_ids, []);
  assert.equal((await receiveInvoices(blocked, save)).review.length, 1);
  assert.equal(drafts.size, 1);
  await client.close();
  for (const name of readdirSync(dir)) {
    const contents = readFileSync(join(dir, name), 'utf8');
    for (const secret of [client.token, ...Object.values(headers)]) assert.ok(!contents.includes(secret));
  }
  const interrupted = randomUUID();
  writeFileSync(join(dir, interrupted + '.json'), JSON.stringify({ job_id: interrupted, status: 'running' }));
  const next = await start(t, opts);
  assert.equal((await next.result(interrupted)).error, 'restarted');
  assert.deepEqual(await next.result(job_id), good);
  assert.equal((await next.submit('ok.pdf', headers)).job_id, job_id);
  time += 1001;
  await next.request('jobs/' + job_id, {}, 404);
  assert.deepEqual(readdirSync(dir), []);
});

test('auth, type and size checks, queue pressure, queued and active cancellation, timeout', async t => {
  const client = await start(t, { dir: scratch(t), concurrency: 1, waiting: 1, maxBytes: pdf.length, timeoutMs: 350,
    run: ({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))) });
  const anonymous = { headers: { authorization: '' } };
  await client.request('health', anonymous);
  await client.request('extract', { ...anonymous, method: 'POST' }, 401);
  await client.submit('wrong.pdf', {}, 415, Buffer.from('wrong'));
  await client.submit('big.pdf', {}, 413, Buffer.concat([pdf, pdf]));
  const a = await client.submit('a.pdf'), b = await client.submit('b.pdf');
  await client.submit('c.pdf', {}, 429);
  assert.deepEqual(await client.request('health'), { running: 1, queued: 1 });
  for (const item of [b, a]) {
    const path = 'jobs/' + item.job_id;
    await client.request(path, anonymous, 401);
    assert.equal((await client.request(path, { method: 'DELETE' })).status, 'cancelled');
    assert.equal((await client.request(path)).status, 'cancelled');
  }
  const late = await client.submit('late.pdf');
  assert.equal((await client.result(late.job_id)).error, 'timeout');
});

test('default HTTP queue runs six jobs and starts the next only when a slot opens', async t => {
  const releases = new Map();
  const client = await start(t, { dir: scratch(t), run: async input => {
    await new Promise(resolve => releases.set(input.filename, resolve));
    return mockExtract(input);
  } });
  try {
    const jobs = await Promise.all(Array.from({length:6}, (_, i) => client.submit(`batch-${i}.pdf`)));
    jobs.push(await client.submit('batch-6.pdf'));
    assert.deepEqual(await client.request('health'), { running: 6, queued: 1 });
    assert.equal(releases.has('batch-6.pdf'), false);
    releases.get('batch-0.pdf')();
    assert.equal((await client.result(jobs[0].job_id)).status, 'done');
    assert.deepEqual(await client.request('health'), { running: 6, queued: 0 });
    assert.ok(releases.has('batch-6.pdf'));
    for (const release of releases.values()) release();
    for (const {job_id} of jobs.slice(1)) assert.equal((await client.result(job_id)).status, 'done');
  } finally {
    for (const release of releases.values()) release();
  }
});

test('image rendering, request-only configuration and redacted failures', async t => {
  const key = randomUUID();
  const client = await start(t, { dir: scratch(t), settings: { ...settings, keys: {} }, run(input) {
    if (input.settings.keys.openai === key) throw new Error(key);
    return mockExtract(input);
  } });
  await client.submit('no.pdf', {}, 400);
  const fail = await client.submit('failed.pdf', { 'X-Provider-Key': key });
  const job = await client.result(fail.job_id);
  assert.equal(job.error, 'extraction_failed');
  assert.ok(!JSON.stringify(job).includes(key));
  await client.submit('no.pdf', {}, 400);
  const png = createCanvas(200, 200).toBuffer('image/png');
  const image = await client.submit('image.png', { 'X-Provider-Key': 'fake' }, 202, png, 'image/png');
  assert.equal((await client.result(image.job_id)).status, 'done');
});

test('validates templates and enforces PDF page limits before extracting', async t => {
  const { makePDF } = await import('../scripts/e2e/pdf.mjs');
  const client = await start(t, { dir: scratch(t), run: mockExtract });
  const body = new FormData();
  body.set('file', new Blob([pdf], { type: 'application/pdf' }), 'sample.pdf');
  body.set('mode', 'targeted');
  body.set('profile', JSON.stringify({ name: 'Incomplete', fields: [] }));
  await client.request('extract', { method: 'POST', body }, 400);
  const oversized = await client.submit('six.pdf', {}, 202, makePDF(6));
  const job = await client.result(oversized.job_id);
  assert.equal(job.status, 'failed');
  assert.equal(job.error, 'page_limit');
  assert.equal(job.batch, undefined);
});

test('admin list redacts content and credentials, restricts origins and previews without ERP access', async t => {
  const client = await start(t, { dir: scratch(t), run: mockExtract });
  const idempotency = randomUUID();
  const { job_id } = await client.submit('job.pdf', { 'Idempotency-Key': idempotency });
  await client.result(job_id);
  await client.request('jobs', { headers: { authorization: '' } }, 401);
  await client.request('jobs', { headers: { origin: 'https://untrusted.invalid' } }, 403);
  const data = await client.request('jobs?offset=0', { headers: { origin: 'http://localhost:5173' } });
  assert.equal(data.total, 1);
  assert.equal(data.jobs[0].job_id, job_id);
  assert.equal(data.jobs[0].filename, 'job.pdf');
  assert.equal(data.jobs[0].status, 'done');
  assert.equal(data.jobs[0].provider, 'openai');
  assert.deepEqual((await client.request('jobs?offset=50')).jobs, []);
  for (const value of [idempotency, client.token, 'fake', 'INV-E2E', 'digest', '"key"', '"batch"']) assert.ok(!JSON.stringify(data).includes(value));
  const path = 'jobs/' + job_id + '/erp';
  const preview = await client.request(path);
  assert.equal(preview.configured, false);
  assert.equal(preview.drafts[0].payload.total_amount, '10.00');
  await client.request(path, { method: 'POST' }, 409);
});

test('mapped REST drafts require an exact preview, survive lost acknowledgments and exclude blocked transactions', async t => {
  const { createServer } = await import('node:http');
  const receipts = new Map(), attempts = [];
  const token = randomUUID();
  const stub = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const body = JSON.parse(Buffer.concat(parts));
    const key = req.headers['idempotency-key'];
    attempts.push({ key, authenticated: req.headers.authorization === 'Bearer ' + token, method: req.method, path: req.url });
    receipts.set(key, body);
    await pause(50);
    res.end(JSON.stringify({ external_id: attempts.length === 1 ? 'wrong-id' : body.sourceId, status: 'draft' }));
  });
  await new Promise(resolve => stub.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => stub.close(resolve)));
  const mappingPath = join(scratch(t), 'mapping.json');
  writeFileSync(mappingPath, JSON.stringify({ header: { external_id: 'sourceId', invoice_no: 'number', line_items: 'items' }, line: { unit_price: 'rate' } }));
  const erp = { url: 'http://127.0.0.1:' + stub.address().port + '/drafts', token, mappingPath };
  const opts = { dir: scratch(t), run: mockExtract, erp };
  const client = await start(t, opts);
  const pathFor = async name => {
    const { job_id } = await client.submit(name);
    await client.result(job_id);
    return 'jobs/' + job_id + '/erp';
  };
  const post = preview => ({ method: 'POST', headers: { 'If-Match': '"' + preview.preview_id + '"' } });
  const blocked = await pathFor('bad.pdf');
  const excluded = await client.request(blocked);
  assert.equal(excluded.review.length, 1);
  assert.equal(excluded.drafts.length, 0);
  await client.request(blocked, post(excluded), 409);
  const path = await pathFor('ok.pdf');
  const preview = await client.request(path);
  assert.equal(preview.drafts[0].payload.items[0].rate, '10.00');
  assert.equal(preview.drafts[0].payload.number, 'INV-E2E-001');
  assert.ok(!JSON.stringify(preview).includes(token));
  await client.request(path, { method: 'POST' }, 412);
  await client.request(path, post(excluded), 412);
  assert.equal(attempts.length, 0);
  const lost = await client.request(path, post(preview), 502);
  assert.equal(lost.error, 'erp_unconfirmed');
  await client.request(path, post(preview), 412);
  const retry = await client.request(path);
  const sent = client.request(path, post(retry));
  await pause(10);
  await client.request(path, post(retry), 409);
  const final = await sent;
  assert.deepEqual(final.sent, [preview.drafts[0].external_id]);
  assert.equal(receipts.size, 1);
  assert.equal(attempts.length, 2);
  assert.deepEqual([...receipts.values()], [preview.drafts[0].payload]);
  assert.ok(attempts.every(attempt => attempt.path === '/drafts' && attempt.authenticated && attempt.method === 'POST'));
  await client.close();
  const restarted = await start(t, opts);
  assert.deepEqual(await restarted.request(path), final);
  await restarted.request(path, post(final), 409);
  await restarted.close();
  writeFileSync(mappingPath, '{}');
  const changed = await start(t, opts);
  const different = await changed.request(path);
  assert.ok(different.changed);
  await changed.request(path, post(different), 409);
  assert.equal(attempts.length, 2);
});

test('configuration precedence, invalid mappings and unsafe ERP destinations', async t => {
  const { loadConfig } = await import('./config.mjs');
  const dir = scratch(t);
  const file = join(dir, '.env');
  writeFileSync(file, 'OPENAI_API_KEY=first\nANTHROPIC_API_KEY=second\nIDP_API_KEY=third');
  const config = loadConfig({ OPENAI_API_KEY: 'override' }, file);
  assert.deepEqual(config.settings.keys, { openai: 'override', anthropic: 'second' });
  assert.equal(config.token, 'third');
  assert.equal(config.concurrency, 6);
  assert.equal(loadConfig({ IDP_CONCURRENCY: '2' }, file).concurrency, 2);
  for (const url of ['http://example.org', 'https://user@example.org', 'https://example.org/?token=x']) {
    assert.throws(() => api({ ...config, dir, erp: { url } }), /Invalid ERP/);
  }
  for (const map of [{ header: { invoice_no: 'currency' } }, { line: { unknown: 'name' } }, { header: { external_id: '__proto__' } }]) {
    writeFileSync(file, JSON.stringify(map));
    assert.throws(() => api({ ...config, dir, erp: { mappingPath: file } }), /Invalid ERP/);
  }
});

test('manual splits preserve source regions, constrain hints, enforce limits and distinguish retries', async t => {
  const dir = scratch(t);
  const second = invoice();
  second.fields.forEach(f=>{f.page=2; if(f.key==='invoice_no') f.value='INV-E2E-002';});
  const options = {dir,run: input=>extract({...input,streamFn:fakeStream([JSON.stringify(invoice()),JSON.stringify(second)])})};
  const client = await start(t, options);
  const headers = {'Idempotency-Key':randomUUID()};
  const submit = (layout, status=202, headers={}, box) => {
    const body = new FormData();
    body.set('file',new Blob([pdf],{type:'application/pdf'}),'test.pdf');
    body.set('layout',JSON.stringify(layout));
    if (box) {
      body.set('mode','targeted');
      body.set('profile',JSON.stringify({id:'test',name:'Example',fields:[
        {key:'invoice_no',type:'code',label:'Invoice',region:{page:1,bbox:box}}],rowFields:[]}));
    }
    return client.request('extract',{method:'POST',body,headers},status);
  };
  for (const bad of [null,[],{0:{}},{1:{start:'true'}},{1:{axis:'z'}},{1:{cuts:[50,20]}},{1:{cuts:[0]}},{1:{extra:1}}]) {
    assert.equal((await submit(bad,400)).error,'invalid_layout');
  }
  const layout={1:{axis:'x',cuts:[50]}};
  const {job_id}=await submit(layout,202,headers);
  assert.equal((await submit(layout,202,headers)).job_id,job_id);
  await submit({},409,headers);
  const result=await client.result(job_id);
  assert.equal(result.status,'done');
  assert.equal(result.batch.transactions.length,2);
  assert.deepEqual(result.source_parts.map(p=>[p.original,p.part,p.crop.x,p.crop.width]),[[1,1,0,0.5],[1,2,0.5,0.5]]);
  assert.equal((await client.result((await submit({2:{start:true}})).job_id)).error,'invalid_layout');
  assert.equal((await client.result((await submit({1:{cuts:[10,20,30,40,50]}})).job_id)).error,'page_limit');
  assert.equal((await client.result((await submit(layout,202,{},[100,400,200,600])).job_id)).error,'invalid_field_region');
  await client.close();
  assert.deepEqual((await (await start(t,options)).result(job_id)).source_parts,result.source_parts);
});

test('Playground capabilities, allowed origins, automatic routing, shared retries and budget gate',async t=>{
  let calls=0;
  const client=await start(t,{dir:scratch(t),jobBudget:0.05,sendModel:async(...args)=>{
    calls++;
    if(calls===1) throw Object.assign(new Error('temporary'),{status:429});
    return fakeStream([JSON.stringify(invoice())])(...args);
  }});
  const origin='http://localhost:5173';
  await client.request('capabilities',{headers:{authorization:''}},401);
  await client.request('health',{headers:{origin:'https://untrusted.invalid'}},403);
  assert.deepEqual(await client.request('health',{headers:{origin}}),{running:0,queued:0});
  const caps=await client.request('capabilities',{headers:{origin}});
  assert.equal(caps.models[0].provider,'openai');
  assert.ok(caps.models[0].reserve>0);
  assert.equal(caps.jobBudget,0.05);
  assert.ok(!JSON.stringify(caps).includes('fake'));
  await client.submit('denied.pdf',{origin:'https://untrusted.invalid'},403);
  const post=(policy,expected=202)=>{
    const body=new FormData();
    body.set('file',new Blob([pdf],{type:'application/pdf'}),'test.pdf');
    for (const [key,value] of Object.entries(policy)) body.set(key,String(value));
    return client.request('extract',{method:'POST',body,headers:{origin,'X-Provider':'auto'}},expected);
  };
  for (const p of [{budget_usd:-1},{retries:3},{retries:1.5},{budget_usd:'NaN'}]) await post(p,400);
  const stopped=await client.result((await post({budget_usd:0.0001})).job_id);
  assert.equal(stopped.error,'budget_exceeded');
  assert.equal(calls,0);
  const ok=await client.result((await post({retries:1,budget_usd:1})).job_id);
  assert.equal(ok.status,'done');
  assert.equal(ok.metrics.budget,0.05);
  assert.equal(ok.metrics.retries,1);
  assert.equal(ok.metrics.usage.requests,2);
  assert.equal(ok.batch.transactions[0].data.invoice_no,'INV-E2E-001');
  assert.equal(calls,2);
});

test('no retries on authentication failures and no ERP operation for OCR jobs',async t=>{
  let calls=0;
  const client=await start(t,{dir:scratch(t),sendModel:async(...args)=>{
    calls++;
    if(calls===1) throw Object.assign(new Error('unauthorized'),{status:401});
    return fakeStream(['Sample text'])(...args);
  }});
  const body=new FormData();
  body.set('file',new Blob([createCanvas(80,80).toBuffer('image/jpeg')],{type:'image/jpeg'}),'page.jpg');
  body.set('mode','ocr');body.set('retries','2');
  const ocr=async()=>client.result((await client.request('extract',{method:'POST',body},202)).job_id);
  const denied=await ocr();
  assert.equal(denied.status,'failed');
  assert.equal(calls,1);
  const job=await ocr();
  assert.equal(job.ocr,'Sample text');
  await client.request('jobs/'+job.job_id+'/erp',{},409);
});

test('active ERP conversions match authenticated capabilities and never change a transaction',async t=>{
  const dir=scratch(t);
  const mappingPath=join(dir,'mapping.json');
  writeFileSync(mappingPath,JSON.stringify({header:{invoice_date:{name:'posted',transform:'date_compact'},
    site_code:{name:'warehouse',transform:'upper',custom:true}},
    line:{description:{name:'title',transform:'upper'},shelf_code:{name:'bin',transform:'trim',custom:true}}}));
  const sample=invoice();
  sample.fields.push({...sample.fields[0],key:'site_code',value:'west'});
  sample.line_items[0].shelf_code=' B9 ';
  const client=await start(t,{dir,erp:{mappingPath},run:input=>extract({...input,streamFn:fakeStream([JSON.stringify(sample)])})});
  const job=await client.result((await client.submit('mapped.pdf')).job_id);
  const preview=await client.request('jobs/'+job.job_id+'/erp');
  assert.equal(preview.drafts[0].payload.warehouse,'WEST');
  assert.equal(preview.drafts[0].payload.line_items[0].bin,'B9');
  assert.equal(preview.drafts[0].payload.posted,'20261026');
  assert.equal(preview.drafts[0].payload.line_items[0].title,'E2E SERVICE');
  assert.equal((await client.request('capabilities')).mapping.header.invoice_date.transform,'date_compact');
  assert.equal(job.batch.transactions[0].data.invoice_date,'2026-10-26');
});

test('a temporary failure with unknown usage consumes its reserve before retrying',async t=>{
  let calls=0;
  const client=await start(t,{dir:scratch(t),sendModel:async()=>{
    calls++;
    throw Object.assign(new Error('temporary'),{status:503});
  }});
  const body=new FormData();
  body.set('file',new Blob([pdf],{type:'application/pdf'}),'test.pdf');
  body.set('retries','1');body.set('budget_usd','0.02');
  const {job_id}=await client.request('extract',{method:'POST',body},202);
  const result=await client.result(job_id);
  assert.equal(result.error,'budget_exceeded');
  assert.equal(result.metrics.usd,null);
  assert.equal(result.metrics.debit,0.016896);
  assert.equal(calls,1);
});
