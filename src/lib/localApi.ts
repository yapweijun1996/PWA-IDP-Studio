import type { Mapping } from './erpMapping';
import type { Batch } from '../contract/types';
import type { ExtractionProfile } from './agent/contract';
import { redact, type Exchange } from './playgroundApi';
import type { Trial } from './playgroundCompare';
import type { Layout } from './playgroundPages';
import type { ProviderId } from './types';

export interface Session { token:string;port:number }
export interface Connection {
  session?:Session; connect:(value?:Session)=>void;
}
export interface ModelChoice { provider:ProviderId; model:string; reserve:number|null }
export interface Capabilities { mapping?:Mapping; models:ModelChoice[]; maxPages:number; jobBudget?:number }
export interface LocalOptions { selection:'auto'|ProviderId; budget:string; retries:number }
export async function localRequest<T>(session:Session,path:string,init:RequestInit={}):Promise<T> {
  const response=await fetch('http://127.0.0.1:'+session.port+'/v1/'+path,{
    ...init,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
    headers:{...init.headers,Authorization:'Bearer '+session.token},
    signal:AbortSignal.any([AbortSignal.timeout(init.method==='POST'?60000:10000),...(init.signal?[init.signal]:[])]),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export function localPayload(file:File, choice:ModelChoice, options:LocalOptions,
  args:{profile?:ExtractionProfile;layouts?:Record<number,Layout>;ocr?:boolean}) {
  const mode=args.ocr?'ocr':args.profile?'targeted':'auto';
  const fields:Record<string,string>={mode,retries:String(options.retries)};
  if(args.profile) fields.profile=JSON.stringify(args.profile);
  if(args.layouts) fields.layout=JSON.stringify(args.layouts);
  if(options.budget) fields.budget_usd=options.budget;
  const routing:Record<string,string>={'X-Provider':options.selection};
  if(options.selection!=='auto') routing['X-Model']=choice.model;
  return {mode,fields,routing,file:{name:file.name,type:file.type,size:file.size}};
}
export function localJSON(data:unknown,session:Session) {
  return redact(data,{provider:'openai',keys:{openai:session.token},models:{},maxPages:1});
}

interface LocalJob {
  status:string; error?:string;batch?:Batch;ocr?:string;
  metrics?:Pick<Trial,'model'|'provider'|'usage'> & {usd:number|null; debit?:number|null; retries:number};
}
export async function localTrial(session:Session, file:File, choice:ModelChoice, options:LocalOptions, signal:AbortSignal,
  args:{profile?:ExtractionProfile;layouts?:Record<number,Layout>;ocr?:boolean;inspect?:(e:Exchange)=>void}={}):Promise<Trial & {ocr?:string}> {
  const start=performance.now();
  const body=new FormData();
  const payload=localPayload(file,choice,options,args);
  const {mode}=payload;
  body.set('file',file);
  for(const [key,value] of Object.entries(payload.fields)) body.set(key,value);
  const request=localJSON(payload,session);
  const trial:Trial & {ocr?:string}={provider:choice.provider,model:choice.model,ms:0,usage:{input:0,output:0,requests:0}};
  let path='';
  try {
    signal.throwIfAborted();
    const job=await localRequest<{job_id:string}>(session,'extract',{method:'POST',body,headers:{
      ...payload.routing,'Idempotency-Key':crypto.randomUUID(),
    }});
    path='jobs/'+encodeURIComponent(job.job_id);
    for (;;) {
      signal.throwIfAborted();
      const value=await localRequest<LocalJob>(session,path,{signal});
      if (['queued','running'].includes(value.status)) {
        await new Promise(resolve=>setTimeout(resolve,500));
        continue;
      }
      const {status,error,metrics}=value;
      if (metrics) Object.assign(trial,{usage:metrics.usage,debit:metrics.debit,usd:metrics.usd,model:metrics.model,provider:metrics.provider,retries:metrics.retries});
      if (status!=='done') trial.error=error==='budget_exceeded'?'budget':error==='page_limit'?'pages':error==='invalid_field_region'?'region':'extraction';
      else if (args.ocr) trial.ocr=value.ocr;
      else {
        trial.batch=value.batch;
        if (!value.batch || value.batch.batch.status==='failed' || value.batch.pages.some(p=>p.status==='error')) trial.error='extraction';
      }
      args.inspect?.({operation:mode,api:'Local REST',model:trial.model,elapsedMs:Math.round(performance.now()-start),
        request,status:200,response:localJSON({submission:job,result:value},session)});
      return trial;
    }
  } catch (error) {
    if(!signal.aborted) {
      const status=error instanceof Error && /^\d{3}$/.test(error.message)?Number(error.message):undefined;
      args.inspect?.({operation:mode,api:'Local REST',model:trial.model,elapsedMs:Math.round(performance.now()-start),request,status,
        response:JSON.stringify({status,error:status?'request_rejected':'connection_failed'})});
    }
    if (path) await localRequest(session,path,{method:'DELETE'}).catch(()=>undefined);
    signal.throwIfAborted();
    trial.error='extraction';
    return trial;
  } finally { trial.ms=Math.round(performance.now()-start); }
}
