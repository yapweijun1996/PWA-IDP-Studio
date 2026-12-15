#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './e2e/cdp.mjs';
import { buildApp, startServer } from './e2e/server.mjs';
import { TEST_KEY, installMocks, redact } from './e2e/mocks.mjs';
import { failureArtifacts, report } from './e2e/report.mjs';
import { scenarios, liveScenarios } from './e2e/scenarios/index.mjs';
import { runReal } from './e2e/real.mjs';

class Skip extends Error {}
const root=fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
let server; let browser; let buildB; let stopping=false;
async function cleanup() { if(browser){const b=browser;browser=null;await b.close()} if(server){const s=server;server=null;await s.close()} if(buildB){await rm(buildB,{recursive:true,force:true});buildB=null} }
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{stopping=true;cleanup().finally(()=>process.exit(signal==='SIGINT'?130:143))});
const run= new Date().toISOString().replace(/[:.]/g,'-');
const directory=resolve('artifacts/e2e',run);
const results=[];
try {
  if(typeof WebSocket!=='function') throw new Error('Node 23+ with global WebSocket and fetch is required');
  let only; let liveURL; let real=false; let invoices=false;
  for(const arg of process.argv.slice(2)) {
    if(arg.startsWith('--only=')) only=arg.slice(7);
    else if(arg.startsWith('--base-url=')) liveURL=arg.slice(11);
    else if(arg==='--invoices') invoices=true;
    else if(arg==='--real') real=true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  if(invoices && (real || liveURL !== undefined || only !== undefined)) throw new Error('--invoices runs only the local invoice suite');
  if(real) results.push(...await runReal(directory));
  let selected=real?[]:liveURL?liveScenarios:scenarios;
  if(only) { selected=selected.filter(s=>s.name===only); if(!selected.length)throw new Error(`Unknown scenario ${only}; choose ${ (liveURL?liveScenarios:scenarios).map(s=>s.name).join(', ') }`); }
  if(invoices) {
    const names = new Set([
      'developer-invoice', 'invoice-line-checks', 'invoice-adjustments', 'sections', 'footer-lines',
      'statement-entries', 'windowed-multi-doc', 'targeted-mode', 'templates', 'template-library',
      'demo-invoice', 'guided-workspace', 'split-demo', 'review-navigation', 'workspace-desktop',
      'mobile', 'tools-zh', 'validation', 'server-parity',
    ]);
    selected = scenarios.filter(s => names.has(s.name));
    assert.deepEqual(new Set(selected.map(s => s.name)), names, 'Missing invoice scenarios');
  }
  let url;
  if(liveURL) { const target=new URL(liveURL); if(!['http:','https:'].includes(target.protocol))throw new Error('base-url must use HTTP(S)'); target.hash='';target.search='';if(!target.pathname.endsWith('/'))target.pathname+='/'; url=target.href; for(const s of scenarios)results.push({name:s.name,status:'SKIP',reason:'Live mode: local uploads, fixtures and storage mutations are prohibited'}); }
  else if(!real) { await buildApp('e2e-1'); server=await startServer('dist');url=server.url;buildB=await mkdtemp(join(tmpdir(),'idp-e2e-build-b-')); }
  for(const scenario of selected) {
    let flaky=false;
    for(let attempt=0;attempt<2;attempt++) {
      if(stopping) throw new Error('Run interrupted');
      let mocks; let outcome;
      try {
        if(server)server.setRoot('dist');
        browser=await launchBrowser({profile:scenario.profile||'desktop'});
        mocks=await installMocks(browser,{baseURL:url,live:!!liveURL});
        // A new install starts on OpenAI and needs a key; give every scenario the mock key unless it saved its own settings.
        if(!liveURL&&!real) await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`if(!localStorage.getItem('idp-studio.settings.v1'))localStorage.setItem('idp-studio.settings.v1',JSON.stringify({provider:'openai',keys:{openai:${JSON.stringify(TEST_KEY)}},models:{},maxPages:100}));`});
        if(!scenario.beforeLoad) { await browser.navigate(url); await browser.wait('!!document.querySelector("main h1")','application initial render',30000); }
        await scenario.run({b:browser,browser,url,mocks,server,buildApp,buildB,assert,skip:reason=>{throw new Skip(reason)}});
        await mocks.assertSafe();
        assert.deepEqual(browser.errors,[],'Browser console/page errors');
        outcome={name:scenario.name,status:'PASS',flaky};
      } catch(e) {
        if(mocks?.violations.length) e = new Error(mocks.violations.join('; '));
        // Capture every failed attempt before destroying its isolated profile.
        await failureArtifacts(browser,join(directory,scenario.name,`attempt-${attempt+1}`),e);
        if(e.transport && attempt===0) { flaky=true; }
        else { outcome={name:scenario.name,status:e instanceof Skip?'SKIP':'FAIL',reason:redact(e.message),flaky}; }
      } finally {
        if(browser){const b=browser;browser=null;try{await b.close()}catch(e){outcome={name:scenario.name,status:'FAIL',reason:`Chrome cleanup: ${redact(e.message)}`,flaky}}}
        if(server)server.setRoot('dist');
      }
      if(outcome){results.push(outcome);break;}
    }
  }
} catch(e) { results.push({name:'runner',status:'FAIL',reason:redact(e.message)}); await failureArtifacts(browser,join(directory,'runner'),e); }
finally { try{await cleanup()}catch(e){results.push({name:'cleanup',status:'FAIL',reason:redact(e.message)})} }
process.exitCode=await report(results,directory);
