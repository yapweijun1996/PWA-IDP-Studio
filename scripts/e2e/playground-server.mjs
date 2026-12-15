// The temporary server never connects to an ERP. Live mode only processes the built-in fictional PDF.
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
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
const alternative=invoice();
alternative.fields.find(f=>f.key==='currency').value='MYR';
const server=api({token,dir,settings,adminOrigin:new URL(app.url).origin,jobBudget:0.05,
  sendModel:live ? undefined : (model,context,opts)=>{
    calls.push(model.provider);
    return fakeStream([JSON.stringify(model.provider==='anthropic'?alternative:invoice())])(model,context,opts);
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
    await endpoint('extract');await text(b,'INV-1048.pdf');await click(b,'Send extraction request');
    await text(b,'"submission"');await text(b,'INV-E2E-001');
    assert.equal(await b.eval('document.body.innerText.includes('+JSON.stringify(token)+')'),false);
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
    phase='dashboard';
    await radio(b,'Test mode','history');await text(b,'Cost overview');await text(b,'3 scored files');await overflow(b);
  }
  phase='queue';
  await route(b,'#/jobs','Backend jobs');await text(b,'INV-1048.pdf');
  await route(b,'#/playground','Developer Playground');await text(b,'Server model');
  const store=await b.eval('JSON.stringify([localStorage,sessionStorage])');
  if([token,...Object.values(settings.keys)].filter(Boolean).some(key=>store.includes(key))) throw new Error();
  await reload(b);await radio(b,'Processing','server');await text(b,'Local API key');
  console.log(live?'Live':'Mock','Playground to local API, budget, ERP preview, tab session and reload passed.');
} catch {
  console.error('Playground server check failed at',phase);process.exitCode=1;
} finally {
  await b?.close();await app.close();server.close();
  await rm(dir,{recursive:true,force:true});
}
