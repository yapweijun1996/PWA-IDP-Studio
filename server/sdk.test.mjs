import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as pause} from 'node:timers/promises';
import {api} from './api.mjs';
import {extract} from './runner.mjs';
import {fakeStream} from './.build/engine.mjs';
import {invoice} from '../scripts/e2e/mocks.mjs';
import {createWebhook} from './webhook.mjs';
import {createClient,verifyWebhook} from '../public/sdk/idp.mjs';

const pdf=readFileSync(new URL('../src/ui/demo/INV-1048.pdf',import.meta.url));
const file=name=>new File([pdf],name,{type:'application/pdf'});
async function listen(t,server){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.listening && new Promise(resolve=>server.close(resolve)));
  return server.address().port;
}

test('signed, metadata-only SDK callbacks retry, recover and preserve job and ERP state',async t=>{
  const token=randomUUID(),secret=randomUUID(),events=[];
  const receiver=await listen(t,createServer(async (req,res)=>{
    const chunks=[];
    for await(const chunk of req) chunks.push(chunk);
    const raw=Buffer.concat(chunks);
    assert.ok(verifyWebhook(raw,req.headers,secret));
    assert.ok(!verifyWebhook(raw+' ',req.headers,secret));
    assert.ok(!verifyWebhook(raw,{...req.headers,'x-idp-timestamp':'1'},secret));
    const payload=JSON.parse(raw);
    assert.deepEqual(Object.keys(payload).sort(),['event','event_id','job_id','status']);
    assert.equal(req.headers.authorization,undefined);
    events.push(payload);
    res.writeHead(events.length===1?503:204);res.end();
  }));
  const dir=mkdtempSync(join(tmpdir(),'idp-sdk-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const opts={token,dir,settings:{provider:'openai',keys:{openai:randomUUID()},models:{},maxPages:10},
    webhook:{url:'http://127.0.0.1:'+receiver+'/events',secret},
    run:async input=>{
      if(input.filename==='failed.pdf') throw new Error();
      if(input.filename==='cancel.pdf') await pause(10000,undefined,{signal:input.signal});
      return extract({...input,streamFn:fakeStream([JSON.stringify(invoice())])});
    }};
  const server=api(opts),client=createClient({token,port:await listen(t,server)});
  assert.equal((await client.health()).running,0);
  assert.equal((await client.capabilities()).maxPages,10);
  const input=file('private.pdf'),settings={idempotencyKey:randomUUID(),layout:{},provider:'openai'};
  const {job_id}=await client.submit(input,settings);
  assert.deepEqual(await client.submit(input,settings),{job_id});
  const job=await client.wait(job_id,{intervalMs:100});
  assert.equal(job.status,'done');
  assert.equal((await client.list()).total,1);
  const preview=await client.previewErp(job_id);
  assert.equal(preview.drafts.length,1);
  await assert.rejects(client.sendErp(job_id,preview.preview_id),{status:409});
  async function delivered(sdk,id){
    for(let i=0;i<150;i++){
      const {webhook}=await sdk.get(id);
      if (webhook?.status==='delivered')return webhook;
      await pause(30);
    }
    assert.fail('No callback delivered');
  }
  assert.equal((await delivered(client,job_id)).attempts,2);
  assert.deepEqual(events[0],events[1]);
  assert.equal(events[0].event,'job.done');
  const failed=await client.submit(file('failed.pdf'));
  await delivered(client,failed.job_id);
  const cancelled=await client.submit(file('cancel.pdf'));
  await client.cancel(cancelled.job_id);
  await delivered(client,cancelled.job_id);
  assert.deepEqual(events.slice(2).map(e=>e.event),['job.failed','job.cancelled']);
  await new Promise(resolve=>server.close(resolve));
  const next=createClient({token,port:await listen(t,api(opts))});
  assert.equal((await next.get(job_id)).webhook.status,'delivered');
  assert.equal((await next.previewErp(job_id)).preview_id,preview.preview_id);
  assert.equal(events.length,4);
});

test('callback destination and SDK origin stay local',()=>{
  assert.equal(createWebhook(),undefined);
  for(const url of ['https://example.org/','http://127.0.0.1:9090/?token=x','http://host.docker.internal:9090/','file:///tmp/']){
    assert.throws(()=>createWebhook({url,secret:randomUUID()}));
  }
  assert.throws(()=>createWebhook({url:'http://127.0.0.1:9090/',secret:'short'}));
  assert.throws(()=>createClient({port:'8788/path',token:randomUUID()}));
  assert.doesNotThrow(()=>createWebhook({url:'http://host.docker.internal:9090/',secret:randomUUID(),container:true}));
});

test('guarded reprocessing and redelivery retain the original job and event',async t=>{
  const token=randomUUID(), events=[];
  const port=await listen(t,createServer(async(req,res)=>{
    let text='';for await(const chunk of req) text+=chunk;
    events.push(JSON.parse(text));
    res.writeHead(events.length<=3?503:204);res.end();
  }));
  const dir=mkdtempSync(join(tmpdir(),'idp-retry-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  let calls=0;
  const service=api({token,dir,settings:{provider:'openai',keys:{openai:randomUUID()},models:{},maxPages:10},
    webhook:{url:'http://127.0.0.1:'+port+'/local',secret:randomUUID()},
    run:async input=>{
      calls++;
      if(calls===1) throw new Error();
      assert.deepEqual(input.layout,{});
      return extract({...input,streamFn:fakeStream([JSON.stringify(invoice())])});
    }});
  const client=createClient({token,port:await listen(t,service)});
  const original=file('job.pdf');
  const {job_id:id}=await client.submit(original,{layout:{}});
  assert.equal((await client.wait(id)).status,'failed');
  for(let i=0;i<100 && (await client.get(id)).webhook.status==='pending';i++) await pause(40);
  const job=(await client.list()).jobs[0];
  assert.ok(job.retryable && job.webhook.can_resend);
  await client.redeliver(id);
  await assert.rejects(client.redeliver(id),{status:409});
  for(let i=0;i<50 && (await client.get(id)).webhook.status==='pending';i++) await pause(20);
  assert.equal((await client.get(id)).webhook.status,'delivered');
  assert.deepEqual(events[3],events[0]);
  assert.equal(calls,1);
  const key=randomUUID();
  await assert.rejects(client.retry(id,new File([pdf,'edited'],'job.pdf',{type:'application/pdf'}),key),{status:409});
  const next=await client.retry(id,original,key);
  assert.notEqual(next.job_id,id);
  assert.deepEqual(await client.retry(id,original,key),next);
  assert.equal((await client.wait(next.job_id)).status,'done');
  assert.equal((await client.get(id)).status,'failed');
  await assert.rejects(client.retry(next.job_id,original,key),{status:409});
  assert.equal(calls,2);
});
