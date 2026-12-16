// Opt-in local integration test. Requires curl, jq, sh, Python 3 and Node with type stripping.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, copyFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { createCanvas } from '@napi-rs/canvas';
import { clientExamples, readExamples } from '../src/lib/clientExamples.ts';
import { api } from '../server/api.mjs';
import { extract } from '../server/runner.mjs';
import { fakeStream } from '../server/.build/engine.mjs';
import { invoice } from './e2e/mocks.mjs';

const dir=await mkdtemp(join(tmpdir(),'idp-clients-'));
const token=randomUUID();
const profile={id:'sample',name:'Example',fields:[{key:'invoice_no',type:'code',label:'Invoice',region:{page:1,bbox:[201,815,230,944]}}],rowFields:[]};
const server=api({dir:join(dir,'jobs'),token,settings:{provider:'openai',models:{},keys:{openai:'mock'},maxPages:5},run: input=>{
  const output=invoice();
  const second=invoice();
  second.fields.forEach(f=>{f.page=2; if(f.key==='invoice_no') f.value='INV-E2E-002';});
  if (input.profile) {
    assert.deepEqual(input.profile,profile);
    output.fields=output.fields.filter(f=>f.key==='invoice_no');
    output.line_items=[];
    second.fields=second.fields.filter(f=>f.key==='invoice_no');
    second.line_items=[];
  }
  return extract({...input,streamFn:fakeStream([JSON.stringify(output),JSON.stringify(second)])});
}});
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  await copyFile('src/ui/demo/INV-1048.pdf',join(dir,'invoice.pdf'));
  await writeFile(join(dir,'profile.json'),JSON.stringify(profile));
  const canvas = createCanvas(500,600);
  canvas.getContext('2d').fillText('Synthetic test invoice',30,30);
  await writeFile(join(dir,'invoice.png'), canvas.toBuffer('image/png'));
  await writeFile(join(dir,'layout.json'),JSON.stringify({1:{cuts:[50]}}));
  let jobId;
  for (const manual of [false,true]) for (const mime of ['application/pdf','image/png']) for (const targeted of [false,true]) {
    const code=clientExamples('openai','test-model',targeted,mime,manual,manual?{selection:'auto',retries:1,budget:'0.05',port:server.address().port}:undefined);
    for (const [language,cmd,file] of [['cURL','sh','client.sh'],['Python','python3','client.py'],['JavaScript',process.execPath,'client.mjs']]) {
      await writeFile(join(dir,file),manual?code[language]:code[language].replaceAll('8787',String(server.address().port)));
      const {stdout}=await promisify(execFile)(cmd,[file],{cwd:dir,env:{PATH:process.env.PATH,IDP_API_KEY:token},timeout:20000});
      const job=JSON.parse(stdout);
      jobId=job.job_id;
      assert.equal(job.status,'done');
      assert.equal(job.batch.transactions.length,manual ? 2 : 1);
      if (manual) assert.equal(job.source_parts[1].crop.y,0.5);
      assert.equal(job.batch.transactions[0].data.invoice_no,'INV-E2E-001');
      assert.equal(!!job.batch.transactions[0].data.line_items,!targeted);
      assert.ok(!stdout.includes(token));
      console.log(mime,language,manual?"split":"default",targeted?'targeted':'auto','passed');
    }
  }
  for(const endpoint of ['health','capabilities','jobs']){
    const code=readExamples(endpoint,server.address().port);
    for(const [language,cmd,file] of [['cURL','sh','read.sh'],['Python','python3','read.py'],['JavaScript',process.execPath,'read.mjs']]){
      await writeFile(join(dir,file),code[language]);
      const {stdout}=await promisify(execFile)(cmd,[file],{cwd:dir,env:{PATH:process.env.PATH,IDP_API_KEY:token,IDP_JOB_ID:jobId},timeout:20000});
      const result=JSON.parse(stdout);
      if(endpoint==='jobs') assert.equal(result.job_id,jobId);
      else if(endpoint==='health') assert.equal(result.running,0);
      else assert.equal(result.maxPages,5);
      assert.ok(!stdout.includes(token));
      console.log(endpoint,language,'passed');
    }
  }
} finally {
  server.close();
  await rm(dir,{recursive:true,force:true});
}
