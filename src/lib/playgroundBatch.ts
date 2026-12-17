import type { BenchmarkSuiteId } from './benchmarkSuites';
import catalog from './benchmarkSuites.json';
import { textType } from './playgroundRouting';
import { streamSimple } from '@mariozechner/pi-ai';
import { callBudget } from './callBudget';
import type { StreamFn } from '@mariozechner/pi-agent-core';
import type { DocumentType } from './types';
import type { MediaType } from '../contract/types';
import type { ExtractionProfile } from './agent/contract';
import { createPageSource } from './agent/pageSource';
import { meteredStream, newUsage } from './eval/usage';
import { fieldLocations } from './fieldRegion';
import { sha256 } from './hash';
import { isSupported, pageManifest } from './pdf';
import { flatten, type Answers, type Trial } from './playgroundCompare';
import { dividePages, regionSource, type Layout } from './playgroundPages';
import { modelFor, type Settings } from './settings';
import { runWindowedExtraction, type WindowedOptions } from './windowed';
import { MissingInvoiceRowsError } from './invoiceRowCount';

export const DEFAULT_BATCH_CONCURRENCY = 6;

export interface TestInput { file:File; expectedGroups?:number[][]; layouts?:Record<number,Layout>; documentType?:DocumentType; detected?:DocumentType; reference?:Answers; expectedCount?:number }

export async function matchFiles(files: File[]):Promise<TestInput[]> {
  const documents = files.filter(isSupported);
  const labels = files.filter(f=>/\.json$/i.test(f.name));
  const stem = (file:File)=>file.name.replace(/\.[^.]+$/,'').toLowerCase();
  const docs = new Set(documents.map(stem));
  const byName = new Map(labels.map(f=>[stem(f),f]));
  if (!documents.length || documents.length+labels.length!==files.length ||
      docs.size!==documents.length || byName.size!==labels.length ||
      labels.some(f=>!docs.has(stem(f)) || f.size>1_000_000)) throw new Error('Invalid batch');
  return Promise.all(documents.map(async file=>{
    const label=byName.get(stem(file));
    if (!label) return {file};
    const value=JSON.parse(await label.text());
    return {file,reference:flatten(value),expectedCount:Array.isArray(value)?value.length:1};
  }));
}

// Read only the embedded text of a single-page PDF. Classifying an image must not add a paid call.
export async function prepareBatch(files:File[]) {
  const items=await matchFiles(files);
  for (const item of items) {
    if(item.file.type!=='application/pdf') continue;
    try {
      const source=await createPageSource(item.file,{maxPages:2});
      try {
        if (source.pageCount===1) item.detected=textType((await source.textItems(1)).map(i=>i.text).join(' '));
      } finally { await source.dispose(); }
    } catch { /* The extraction job reports unreadable files. */ }
  }
  return items;
}

export async function sampleSuite(selection: boolean | BenchmarkSuiteId = 'starter', signal?: AbortSignal): Promise<TestInput[]> {
  // Older scripts pass a boolean for the starter and scan suites.
  const suite = typeof selection === 'boolean' ? selection ? 'scans' : 'starter' : selection;
  const definition = catalog[suite];
  const folder = 'source' in definition ? definition.source : suite;
  const root = import.meta.env.BASE_URL + 'playground/' + (folder === 'starter' ? '' : folder + '/');
  const response=await fetch(root+'suite.json', { signal });
  if (!response.ok) throw new Error('Missing suite');
  const fixtures:{name:string;format?:'jpg'|'pdf';sha256:string;answers:unknown[];groups?:number[][]}[]=await response.json();
  const selected = 'cases' in definition ? new Set(definition.cases) : undefined;
  const cases = selected ? fixtures.filter(fixture=>selected.has(fixture.name)) : fixtures;
  if ('cases' in definition && cases.map(fixture=>fixture.name).join(',')!==definition.cases.join(',')) {
    throw new Error('Changed benchmark panel');
  }
  const results:TestInput[]=[];
  for(let start=0;start<cases.length;start+=6) {
    results.push(...await Promise.all(cases.slice(start,start+6).map(async item=>{
        if (!/^[a-z0-9-]+$/.test(item.name)) throw new Error('Invalid fixture');
        const image = item.format ? item.format === 'jpg' : folder === 'scans' || folder === 'vendors';
        const name=item.name+(image?'.jpg':'.pdf');
        const source=await fetch(root+name, { signal });
        if (!source.ok) throw new Error('Missing sample');
        const file=new File([await source.blob()],name,{type:image?'image/jpeg':'application/pdf'});
        if (await sha256(file)!==item.sha256) throw new Error('Changed sample');
        return {file,expectedGroups:item.groups,documentType:item.format?undefined:'purchase_invoice' as const,reference:flatten(item.answers),expectedCount:item.answers.length};
    })));
  }
  return results;
}

export async function extractTrial(file:File, config:Settings, signal:AbortSignal, opts:{
  profile?:ExtractionProfile; layouts?:Record<number,Layout>; pages?:Awaited<ReturnType<typeof pageManifest>>;
  budget?:number; onContext?:WindowedOptions['onContext']; stream?:StreamFn; progress?:(phase:string,done:number,total:number)=>void;
}):Promise<Trial> {
  const usage=newUsage();
  const start=performance.now();
  const trial:Trial={provider:config.provider,model:modelFor(config,config.provider),ms:0,usage};
  const meter=opts.budget==null ? undefined : callBudget(config,opts.budget);
  const stream:StreamFn=async(model,context,options)=>{
    const settle=meter!.reserve();
    const response=await (opts.stream??streamSimple)(model,context,{...options,maxRetries:0});
    const u=(await response.result()).usage;
    settle({input:(u?.input??0)+(u?.cacheRead??0)+(u?.cacheWrite??0),output:u?.output??0});
    return response;
  };
  try {
    signal.throwIfAborted();
    const pages=opts.pages ?? await pageManifest(file);
    const {manifest,parts,groups}=dividePages(pages,opts.layouts??{});
    if (!pages.length || parts.length>config.maxPages) { trial.error='pages'; return trial; }
    const located=opts.profile && fieldLocations(opts.profile,parts);
    if (located?.invalid.length) { trial.error='region'; return trial; }
    const info={file_id:'file_'+crypto.randomUUID(),filename:file.name,media_type:file.type as MediaType,size:file.size,sha256:await sha256(file)};
    signal.throwIfAborted();
    const source=regionSource(await createPageSource(file,{maxPages:pages.length}),parts);
    try {
      signal.throwIfAborted();
      const output=await runWindowedExtraction({
        batchId:'batch_'+crypto.randomUUID(),createdAt:new Date().toISOString(),file:info,manifest,
        settings:config,onContext:opts.onContext,profile:located?.profile,streamFn:meteredStream(usage,meter?stream:opts.stream),
        signal,pageSource:source,pageGroups:opts.layouts ? groups : undefined,
        onProgress:({phase,done,total})=>opts.progress?.(phase,done,total),
      });
      signal.throwIfAborted();
      trial.batch=output.batch;
      if (output.batch.batch.status==='failed' || output.batch.pages.some(p=>p.status==='error')) {
        trial.error=output.results.some(result=>result.missingInvoiceRows) ? 'missing-lines' : 'extraction';
      }
    } finally { await source.dispose(); }
  } catch (error) {
    signal.throwIfAborted();
    trial.error=error instanceof MissingInvoiceRowsError ? 'missing-lines' : 'extraction';
  } finally {
    trial.ms=Math.round(performance.now()-start);
    trial.debit=meter?.debit;
    if (meter?.incomplete) trial.usd=null;
    if (meter?.blocked) trial.error='budget';
  }
  return trial;
}
