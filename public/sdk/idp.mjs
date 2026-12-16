// Node.js 22+ client for the local IDP service. Keep the service token on the server.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const pathFor=id=>{
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) throw new TypeError('Invalid job ID');
  return 'jobs/'+id;
};

export function createClient({token,port=8788}={}) {
  if(!token?.trim() || !Number.isInteger(port) || port<1 || port>65535) throw new TypeError('Check service token and port');
  async function request(path,{method='GET',headers={},body,signal}={}) {
    const deadline=AbortSignal.timeout(60000);
    const response=await fetch('http://127.0.0.1:'+port+'/v1/'+path,{
      method,body,redirect:'error',signal:signal?AbortSignal.any([deadline,signal]):deadline,
      headers:{...headers,authorization:'Bearer '+token},
    });
    const result=await response.json();
    if(!response.ok) throw Object.assign(new Error(result.error||'Request failed'),{status:response.status});
    return result;
  }
  return {
    health:()=>request('health'),
    capabilities:()=>request('capabilities'),
    list:(offset=0)=>{
      if(!Number.isInteger(offset)||offset<0||offset>999999999) throw new RangeError('Invalid offset');
      return request('jobs?offset='+offset);
    },
    submit(file,{provider,model,idempotencyKey,profile,layout,mode=profile?'targeted':'auto',budgetUsd,retries,signal}={}){
      if(!(file instanceof File)) throw new TypeError('Expected a File with a name and MIME type');
      const body=new FormData();
      body.set('file',file);
      body.set('mode',mode);
      if(profile) body.set('profile',JSON.stringify(profile));
      if(layout) body.set('layout',JSON.stringify(layout));
      if(budgetUsd!=null) body.set('budget_usd',String(budgetUsd));
      if(retries!=null) body.set('retries',String(retries));
      const headers={};
      if(provider) headers['X-Provider']=provider;
      if(model) headers['X-Model']=model;
      if(idempotencyKey) headers['Idempotency-Key']=idempotencyKey;
      return request('extract',{method:'POST',headers,body,signal});
    },
    get:id=>request(pathFor(id)),
    cancel:id=>request(pathFor(id),{method:'DELETE'}),
    redeliver:id=>request(pathFor(id)+'/webhook',{method:'POST'}),
    retry(id,file,idempotencyKey){
      if(!(file instanceof File)||!idempotencyKey?.trim()) throw new TypeError('Expected original file and key');
      const body=new FormData();
      body.set('file',file);
      return request(pathFor(id)+'/retry',{method:'POST',body,headers:{'Idempotency-Key':idempotencyKey}});
    },
    previewErp:id=>request(pathFor(id)+'/erp'),
    sendErp(id,previewId){
      if(!/^[a-f0-9]{64}$/.test(previewId)) throw new TypeError('Expected a reviewed preview ID');
      return request(pathFor(id)+'/erp',{method:'POST',headers:{'If-Match':'"'+previewId+'"'}});
    },
    async wait(id,{timeoutMs=310000,intervalMs=1000,signal}={}){
      const deadline=AbortSignal.timeout(timeoutMs);
      const stop=signal?AbortSignal.any([deadline,signal]):deadline;
      const path=pathFor(id);
      for(;;){
        const job=await request(path,{signal:stop});
        if(job.status!=='queued' && job.status!=='running') return job;
        await delay(Math.max(100,intervalMs),undefined,{signal:stop});
      }
    },
  };
}

// Pass the exact bytes received. Deduplicate event_id in the receiver before acting.
export function verifyWebhook(body,headers,secret){
  const read=name=>headers.get?.(name)??headers[name];
  const time=read('x-idp-timestamp'), signature=read('x-idp-signature');
  if(typeof secret!=='string'||secret.trim().length<32||!/^\d+$/.test(time)||
    Math.abs(Date.now()/1000-Number(time))>300||!/^sha256=[0-9a-f]{64}$/.test(signature))return false;
  const mac=createHmac('sha256',secret).update(time+'.').update(body).digest();
  return timingSafeEqual(mac,Buffer.from(signature.slice(7),'hex'));
}
