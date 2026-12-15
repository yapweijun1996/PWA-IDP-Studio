import 'fake-indexeddb/auto';
import { erpMapping } from './erpMapping';
import { mappingVersions, saveMapping } from './mappingVersions';
import { afterEach, expect, it } from 'vitest';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';
import { extractTrial, matchFiles } from './playgroundBatch';
import { flatten, type Trial } from './playgroundCompare';
import { historyEntries, summarize, testResult, writeHistory } from './playgroundReports';
import { clearProfiles, loadProfiles, profileVersions, saveProfiles } from './profiles';
import { clearLocalData } from '../ui/storage';
import type { ExtractionProfile } from './agent/contract';
import type { Settings } from './settings';

const pdf=new File(['test'],'one.pdf',{type:'application/pdf'});
const doc=new File(['test'],'two.png',{type:'image/png'});
const label=(name:string,value:string)=>Object.assign(new File([value],name,{type:'application/json'}),{text:async()=>value});
const profile:ExtractionProfile={id:'sample',name:'A',fields:[{key:'sku',label:'Stock',type:'code'}],rowFields:[]};
const trial:Trial={provider:'openai',model:'test',usage:{requests:1,input:90,output:10},ms:200,batch:buildBatch(invoiceInput())};
const settings:Settings={provider:'openai',keys:{},models:{},maxPages:1};
afterEach(()=>clearProfiles());

it('pairs answers by unique filename regardless of order, retaining unscored inputs',async()=>{
  const items=await matchFiles([label('TWO.json','[{"a":1},{"a":2}]'),pdf,doc]);
  expect(items[0]).toEqual({file:pdf});
  expect(items[1]).toMatchObject({file:doc,expectedCount:2,reference:{'[1].a':1,'[2].a':2}});
});

it('rejects ambiguous, unpaired and invalid references before any submission',async()=>{
  const reference=label('one.json','{"id":1}');
  for (const files of [[reference],[doc,reference],[pdf,pdf],[pdf,reference,reference],[pdf,label('one.json','{')]]) {
    await expect(matchFiles(files)).rejects.toThrow();
  }
});

it('scores by supplied checks, tracks extra transactions and counts failed reference checks',()=>{
  const good=testResult('one',trial,flatten({invoice_no:'INV-2026-1042',currency:'SGD'}),2);
  const failed=testResult('two',{...trial,batch:undefined,error:'extraction'},flatten({total_amount:10}),1);
  const none=testResult('three',trial);
  expect(failed.missed).toEqual(['[1].total_amount']);
  expect(summarize([good,failed,none])).toMatchObject({files:3,scored:2,failed:1,total:3,correct:2,countMismatch:2,requests:3,usd:null});
});

it('short circuits invalid regions, virtual page limits and explicit aborts before sending',async()=>{
  const abort=new AbortController();
  const pages=[{page_number:1,width:300,height:400}];
  expect((await extractTrial(pdf,settings,abort.signal,{pages,layouts:{1:{cuts:[50]}}})).error).toBe('pages');
  const guided=structuredClone(profile);
  guided.fields[0].region={page:2,bbox:[20,30,40,50]};
  expect((await extractTrial(pdf,settings,abort.signal,{pages,profile:guided})).error).toBe('region');
  abort.abort();
  await expect(extractTrial(pdf,settings,abort.signal,{pages})).rejects.toMatchObject({name:'AbortError'});
});

it('versions changed templates only and restores as a new revision without altering old snapshots',()=>{
  saveProfiles([profile]);
  saveProfiles(loadProfiles());
  expect(profileVersions(profile.id)).toHaveLength(1);
  saveProfiles([{...profile,name:'B'}]);
  saveProfiles([profileVersions(profile.id)[1].profile]);
  expect(profileVersions(profile.id).map(v=>[v.number,v.profile.name])).toEqual([[3,'A'],[2,'B'],[1,'A']]);
  for (let i=0;i<21;i++) saveProfiles([{...profile,name:'Copy '+i}]);
  expect(profileVersions(profile.id)).toHaveLength(20);
  expect(profileVersions(profile.id)[0].number).toBe(24);
  saveProfiles([]);
  expect(profileVersions(profile.id)).toEqual([]);
});

it('clears summaries and template revisions with local data',async()=>{
  const summary=summarize([testResult('private-name.pdf',trial)]);
  writeHistory([{id:'one',at:123,model:'test',provider:'openai',kind:'batch',summary}]);
  expect(historyEntries()).toHaveLength(1);
  expect(JSON.stringify(historyEntries())).not.toMatch(/private-name|INV-2026/);
  saveProfiles([profile]);
  saveMapping(erpMapping(),0);
  await clearLocalData();
  expect(mappingVersions()).toEqual([]);
  expect(historyEntries()).toEqual([]);
  expect(profileVersions(profile.id)).toEqual([]);
});
