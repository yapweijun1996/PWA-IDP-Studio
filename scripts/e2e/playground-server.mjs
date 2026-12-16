// The temporary server never connects to an ERP. Live mode only processes the built-in fictional PDF.
import { randomUUID } from 'node:crypto';
import { createClient } from "../../public/sdk/idp.mjs";
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { extract } from '../../server/runner.mjs';
import { api } from '../../server/api.mjs';
import { loadConfig } from '../../server/config.mjs';
import { fakeStream } from '../../server/.build/engine.mjs';
import { launchBrowser, setProfile } from './cdp.mjs';
import { startServer } from './server.mjs';
import { click, field, overflow, radio, route, text, reload } from './helpers.mjs';
import { invoice } from './mocks.mjs';

const live=process.argv.includes('--live');
const settings=live ? loadConfig().settings : {provider:'openai',keys:{openai:randomUUID(),anthropic:randomUUID()},models:{},maxPages:10};
const token=randomUUID();
const dir=await mkdtemp(join(tmpdir(),'idp-local-'));
const app=await startServer('dist');
const calls=[];
const jobs=[];
let discovery=false, reruns=0;
const alternative=invoice();
alternative.fields.find(f=>f.key==='currency').value='MYR';
const server=api({token,dir,settings,adminOrigin:new URL(app.url).origin,jobBudget:0.05,
  run:input=>{
    if(!live && input.filename==='retry.pdf' && !reruns++) throw new Error('Synthetic failure');
    jobs.push({layout:input.layout,retries:input.policy.retries,budget:input.policy.budget});
    return extract(input);
  },
  sendModel:live ? undefined : (model,context,opts)=>{
    calls.push(model.provider);
    const prompt=JSON.stringify(context.messages);
    const reply=output=>fakeStream([JSON.stringify(output)])(model,context,opts);
    if(context.systemPrompt.includes('Segment documents.')){
      const pages=[...prompt.matchAll(/Page (\d+):/g)].map(m=>Number(m[1]));
      return reply({pages:pages.map(page=>({page,document_type:'purchase_invoice',starts_new_document:page===1,confidence:1}))});
    }
    if(discovery){
      assert.match(context.systemPrompt,/AUTO DISCOVERY/);
      const cell=value=>({value,page:1,bbox:[100,100,200,200],confidence:0.98});
      return reply({document_type:'unknown',fields:[{key:'visit_code',...cell('0007')}],
        line_items:[{table_name:cell('Sensors'),reading:cell('25')},{table_name:cell('Visitors'),guest:cell('Sample guest')}]});
    }
    const page=Number(prompt.match(/Images in order: Page (\d+)/)?.[1]??1);
    const output=model.provider==='anthropic'?structuredClone(alternative):invoice();
    for(const field of output.fields){
      field.page=page;
      if(page>1 && field.key==='invoice_no') field.value='INV-E2E-00'+page;
    }
    return reply(output);
  }});
let b,phase='launch';
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  b=await launchBrowser();
  await b.navigate(app.url+'#/playground');
  await text(b,'Developer Playground');
  phase='login';
  await radio(b,'Processing','server');await text(b,'Local API key');
  await field(b,'Local API key',token);await field(b,'Port',String(server.address().port));
  await click(b,'Connect');await text(b,'Server model');
  await b.wait('document.body.innerText.includes("api.openai.com") || document.body.innerText.includes("api.anthropic.com")','capabilities');
  phase='budget';
  await click(b,'Try sample with answers');await text(b,'15 reference checks');
  await field(b,'USD per file per model','0.001');await text(b,'allow at least one');
  assert.equal(await b.eval('[...document.querySelectorAll("button")].find(n=>n.innerText==="Run extraction").disabled'),true);
  await field(b,'USD per file per model','0.05');
  phase='extract';
  if(live) await click(b,'Run extraction');
  else {
    phase='sandbox';
    await click(b,'API');await click(b,'Send GET request');await text(b,'HTTP 200');
    const endpoint=async name=>b.eval(`(() => {
      const select=[...document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Endpoint')).control;
      select.value=${JSON.stringify(name)};select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await endpoint('capabilities');await click(b,'Send GET request');await text(b,'"maxPages"');
    assert.equal(calls.length,0);
    await endpoint('extract');await text(b,'INV-1048.pdf');
    await field(b,'Request body','{');await text(b,'Check JSON syntax');
    await click(b,'Reset request');
    await field(b,'Request body',JSON.stringify({mode:'auto',retries:2,budget_usd:'0.04',layout:{}}));
    await click(b,'Format JSON');await click(b,'Apply changes');
    await text(b,'Manual split');assert.equal(calls.length,0);
    await click(b,'Save favorite');await text(b,'Favorite saved.');
    await click(b,'Send extraction request');
    await text(b,'"submission"');await text(b,'INV-E2E-001');
    assert.deepEqual(jobs[0],{layout:{},retries:2,budget:0.04});
    assert.equal(await b.eval('document.body.innerText.includes('+JSON.stringify(token)+')'),false);
    phase='sandbox-job-id';
    const id=await b.eval('JSON.parse(document.querySelector(".pg-controls [role=tabpanel]:not([hidden]) .ds-json").textContent).submission.job_id');
    phase='sandbox-get';
    await endpoint('jobs');await field(b,'Job ID',id);await click(b,'Send GET request');await text(b,'HTTP 200');
    phase='sandbox-code';
    await click(b,'Generate code');await text(b,'IDP_JOB_ID');await text(b,'GET http://127.0.0.1:'+server.address().port+'/v1/jobs/{id}');
    assert.equal(await b.eval('document.body.innerText.includes('+JSON.stringify(id)+')'),false);
    await click(b,'API · 1');
    phase='sandbox-history';
    const saved=await b.eval('localStorage.getItem("idp-studio.api-requests.v1")');
    assert.deepEqual(JSON.parse(saved).recent.map(e=>e.recipe.endpoint),['jobs','extract','capabilities','health']);
    assert.ok(![id,token,'INV-1048.pdf','INV-E2E-001'].some(value=>saved.includes(value)));
    phase='sandbox-inspector';
    await radio(b,'API','request');await text(b,'"X-Provider"');
    await click(b,'Results');await text(b,'Detected schema');assert.equal(calls.length,1);
  }
  await b.wait('document.body.innerText.includes("Transactions 1")','server extraction',180000);
  console.log('Recognized type:',await b.eval('document.querySelector(".pg-controls [role=tabpanel]:not([hidden]) select")?.selectedOptions[0].textContent.split(" · ")[1]'));
  phase='mapping';
  await radio(b,'Results','erp'); await text(b,'Download ERP mapping');
  phase='mapping-history';
  await click(b,'Save mapping version');
  phase='mapping-field'; await field(b,'ERP field','documentNumber');await text(b,'"documentNumber"');
  await click(b,'Save mapping version');
  await b.eval(`(() => {
    const select=[...document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Mapping version')).control;
    select.value='1';select.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await text(b,'Restore mapping as new version');await click(b,'Restore mapping as new version');
  assert.deepEqual(await b.eval(`JSON.parse(localStorage.getItem('idp-studio.erp-mapping-versions.v1')).map(v=>[v.number,v.mapping.header.invoice_no])`),
    [[3,'invoice_no'],[2,'documentNumber'],[1,'invoice_no']]);
  phase='mapping-duplicate'; await field(b,'ERP field','currency');await text(b,'Check unique field names');
  await click(b,'Reset mapping');await text(b,'"invoice_no"');
  if(!live){
    phase='mapping-conversion';
    const convert=async value=>b.eval(`(() => {
      const select=[...document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Conversion')).control;
      select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click(b,'Map invoice_date');await convert('date_compact');await text(b,'"20261026"');
    await radio(b,'Section','line');await click(b,'Map description');await convert('upper');await text(b,'"E2E SERVICE"');
    await click(b,'Reset mapping');
  }
  phase='mobile'; await setProfile(b,'phone');await overflow(b);
  if(!live){
    phase='schema';
    await click(b,'Edit detected schema');await text(b,'Template name');
    assert.equal(calls.length,1);
    await b.eval(`(()=>{const s=document.querySelector('.pg-controls select');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    phase='batch-cap';
    await radio(b,'Test mode','batch');await click(b,'Load 3 supplier layouts');
    await text(b,'Run batch · 3');await field(b,'Batch budget (USD)','0.02');
    await click(b,'Run batch · 3');await text(b,'Batch budget cannot cover the next call');
    await text(b,'Files scored 1/1');await text(b,'$0.003104');
    await field(b,'Batch budget (USD)','');
    phase='batch';
    await radio(b,'Test mode','batch');await click(b,'Load scan, blurred photo and bilingual invoice');
    await text(b,'Run batch · 3');await click(b,'Run batch · 3');await text(b,'Files scored 3/3');await overflow(b);
    phase='accuracy-routing';
    const model=async value=>b.eval(`(() => {
      const select=[...document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Server model')).control;
      select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await model('anthropic');
    await click(b,'Run batch · 3');await text(b,'Files scored 3/3');
    assert.deepEqual(calls.slice(-3),['anthropic','anthropic','anthropic']);
    await model('auto');
    const count=calls.length;
    await click(b,'Run batch · 3');await text(b,'Files scored 3/3');
    assert.deepEqual(calls.slice(count),['anthropic','anthropic','anthropic']);
    phase='batch-split';
    await click(b,'Load 3 sample PDFs');await text(b,'charges.pdf');await text(b,'Automatic grouping');
    await click(b,'Manual split','label');await click(b,'Split this page');await text(b,'Planned documents · 2');
    phase='split-run';await overflow(b);await click(b,'Run batch · 3');await text(b,'Files scored 3/3');
    phase='split-submission';
    assert.deepEqual(jobs.slice(-3).map(j=>j.layout),[{'1':{cuts:[50]}},undefined,undefined]);
    phase='split-result';
    await text(b,'Extracted transactions · 2');
    await text(b,'Failed 0');
    phase='automatic-split-report';
    await click(b,'Load split tests');await text(b,'sandwich.pdf');await click(b,'Run batch · 3');
    await text(b,'Exact page groups 0/3');await text(b,'Page transitions 4/8');
    await text(b,'Expected pages 1, 2 | 3 · Actual 1, 2, 3');await overflow(b);
    phase='dashboard';
    await radio(b,'Test mode','history');await text(b,'Cost overview');await text(b,'3 scored files');await overflow(b);
  }
  phase='queue';
  if(!live){
    const client=createClient({token,port:server.address().port});
    const bytes=await readFile('public/playground/stress/pi-70100.pdf');
    const {job_id}=await client.submit(new File([bytes],'retry.pdf',{type:'application/pdf'}));
    assert.equal((await client.wait(job_id)).status,'failed');
  }
  await route(b,'#/jobs','Backend jobs');await text(b,'INV-1048.pdf');
  await text(b,'Webhook · Off');await field(b,'Search this page','missing-file');
  await text(b,'No matches on this page');await field(b,'Search this page','INV-1048');await text(b,'INV-1048.pdf');await overflow(b);
  if(!live){
    phase='rerun';
    await field(b,'Search this page','retry.pdf');await text(b,'retry.pdf');
    await b.eval('document.querySelector(".job-list button").click()');
    await text(b,'Original file');
    await b.eval(`(async()=>{
      const blob=await (await fetch('playground/stress/pi-70100.pdf')).blob();
      const dt=new DataTransfer();
      dt.items.add(new File([blob],'retry.pdf',{type:'application/pdf'}));
      const input=document.querySelector('.job-details input[type=file]');
      input.files=dt.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click(b,'Run again · openai');await text(b,'Rerun of');await text(b,'Completed');
    assert.equal(reruns,2);
  }
  await route(b,'#/playground','Developer Playground');await text(b,'Server model');
  if(!live){
    phase='discovery';discovery=true;
    await click(b,'Try sample with answers');await text(b,'15 reference checks');
    await click(b,'Run extraction');await text(b,'Detected schema');
    await radio(b,'Results','records');await text(b,'Sensors · 1');await text(b,'Visitors · 1');
    await text(b,'Sample guest');await text(b,'0007');await overflow(b);
    phase='mapping-custom';
    await radio(b,'Results','erp');await click(b,'Map visit_code');await click(b,'Include this field','label');
    await field(b,'ERP field','visitId');await text(b,'"visitId"');await overflow(b);
    phase='replay-favorite';
    const before=jobs.length;
    await click(b,'API · 1');
    await b.eval('document.querySelector(".pg-shelf .ds-disclosure > button").click()');
    await click(b,'Load');await text(b,'Settings loaded.');
    assert.equal(jobs.length,before);
    assert.deepEqual(await b.eval('JSON.parse(document.querySelector("textarea.pg-body").value)'),
      {mode:'auto',retries:2,budget_usd:'0.04',layout:{}});
    phase='replay-send';
    await click(b,'Send extraction request');await text(b,'"submission"');
    assert.equal(jobs.length,before+1);assert.deepEqual(jobs.at(-1),jobs[0]);
    phase='replay-recent';
    await radio(b,'Request list','recent');await overflow(b);
    await b.eval('document.querySelector(".pg-shelf-row button").click()');
    await text(b,'Settings loaded.');assert.equal(jobs.length,before+1);
    await radio(b,'Request list','favorites');await click(b,'Remove');
    assert.equal(await b.eval('JSON.parse(localStorage.getItem("idp-studio.api-requests.v1")).favorites.length'),0);
  }
  const store=await b.eval('JSON.stringify([localStorage,sessionStorage])');
  if([token,...Object.values(settings.keys)].filter(Boolean).some(key=>store.includes(key))) throw new Error();
  await reload(b);await radio(b,'Processing','server');await text(b,'Local API key');
  phase='swagger';
  await b.navigate(app.url+'api-docs/index.html');
  await b.wait('document.querySelectorAll(".opblock").length===10','documented routes');
  assert.equal(await b.eval('document.querySelectorAll(".authorize,.try-out__btn").length'),0);
  console.log(live?'Live':'Mock','Playground to local API, budget, ERP preview, tab session and reload passed.');
} catch {
  console.error('Playground server check failed at',phase);process.exitCode=1;
} finally {
  await b?.close();await app.close();server.close();
  await rm(dir,{recursive:true,force:true});
}
