import { expect, it, vi } from 'vitest';
import { dividePages, regionSource } from './playgroundPages';
import { redact, transcribe } from './playgroundApi';
import { fakeStream } from './fakeStream';
import { exportProfiles, parseProfileImport } from './profiles';
import type { PageSource } from './agent/pageSource';
import type { Settings } from './settings';

const pages = [1,2,3].map(page_number=>({page_number,width:800,height:1000}));
const image = {page:1, width:10,height:10,data:'FAKE',mimeType:'image/jpeg' as const};
const settings: Settings = {provider:'openai',keys:{openai:'synthetic-key'},models:{},maxPages:10};

it('maps source pages to vertical and horizontal regions without dropping continuations', ()=>{
  const {parts,manifest,groups} = dividePages(pages,{1:{cuts:[25,75]},3:{axis:'x',start:true,cuts:[50]}});
  expect(groups).toEqual([[1],[2],[3,4],[5],[6]]);
  expect(parts.map(p=>p.original)).toEqual([1,1,1,2,3,3]);
  expect(manifest.map(p=>[p.width,p.height])).toEqual([[800,250],[800,500],[800,250],[800,1000],[400,1000],[400,1000]]);
  for (const cuts of [[-1],[0],[100],[50,30],[20,20],[NaN]]) expect(()=>dividePages(pages,{1:{cuts}})).toThrow();
});

it('isolates nested image crops and embedded text within a virtual page',async()=>{
  const render = vi.fn(async()=>image);
  const source:PageSource = {pageCount:1,render,async dispose(){},async textItems(){
    return [0.1,0.45,0.75].map(y=>({text:String(y),bbox:{x:0,y,width:0.1,height:0.1}}));
  }};
  const proxy = regionSource(source,dividePages(pages.slice(0,1),{1:{cuts:[50]}}).parts);
  const result = await proxy.render(2,{crop:{x:0,y:0.5,width:1,height:0.5}});
  expect(result.page).toBe(2);
  expect(render).toHaveBeenCalledWith(1,{crop:{x:0,y:0.75,width:1,height:0.25}});
  expect(await proxy.textItems(2)).toEqual([{text:'0.75',bbox:{x:0,y:0.5,width:0.1,height:0.2}}]);
  await expect(proxy.render(2,{crop:{x:0,y:-0.1,width:1,height:1}})).rejects.toThrow();
});

it('redacts credentials, images and private provider fields without mutating a payload',()=>{
  const body = {text:'synthetic-key', apiKey:'private',headers:{authorization:'private'},token:'private',
    content:[{type:'image',data:'Z'.repeat(301)},{type:'thinking',text:'private'},{type:'text',text:'visible'}]};
  const safe = redact(body,settings);
  expect(safe).toContain('visible');
  expect(safe).not.toMatch(/synthetic-key|private|ZZZZ/);
  expect(body.text).toBe('synthetic-key');
});
it('keeps transcription separate from extraction and refuses incomplete responses',async()=>{
  const signal = new AbortController().signal;
  expect(await transcribe(image,settings,signal,fakeStream(['one\ntwo']))).toBe('one\ntwo');
  await expect(transcribe(image,settings,signal,fakeStream(['']))).rejects.toThrow('Incomplete');
});
it('round trips domain hints and refuses malformed field metadata',()=>{
  const profile = {id:'test',name:'Example',fields:[{key:'sku',label:'Stock',type:'code' as const, formatHint:'Warehouse SKU'}],rowFields:[]};
  const raw = exportProfiles([profile]);
  expect(parseProfileImport(raw).profiles[0].fields).toEqual(profile.fields);
  expect(parseProfileImport(raw.replace('Warehouse SKU','')).errors).not.toEqual([]);
});
