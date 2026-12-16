import { createHash, createHmac, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

// The receiver is configured by the service owner. Uploads cannot select an address.
export function createWebhook({url,secret,container=false}={}) {
  if(!url && !secret) return;
  let target;
  try { target=new URL(url); } catch { throw new Error('Invalid local webhook'); }
  const host=container?'host.docker.internal':'127.0.0.1';
  if(target.protocol!=='http:' || target.hostname!==host || target.username || target.password ||
    target.search || target.hash || !target.port || !secret || secret.trim().length<32)
    throw new Error('Invalid local webhook configuration');
  const destination=createHash('sha256').update(target.href).digest('hex');
  const shutdown=new AbortController();
  return {
    matches:event=>event.destination===destination,
    pending:()=>({event_id:randomUUID(),destination,status:'pending',attempts:0}),
    close:()=>shutdown.abort(),
    async deliver({job_id,status,notification},save) {
      if(notification.destination!==destination) return;
      const body=JSON.stringify({event_id:notification.event_id,event:'job.'+status,job_id,status});
      for(let attempt=notification.attempts+1;attempt<=3;attempt++){
        if(attempt>1) await delay(500*2**(attempt-2),undefined,{signal:shutdown.signal});
        if(shutdown.signal.aborted) return;
        const time=String(Math.floor(Date.now()/1000));
        const signature=createHmac('sha256',secret).update(time+'.').update(body).digest('hex');
        let ok=false;
        try {
          const response=await fetch(target,{method:'POST',body,redirect:'error',
            signal:AbortSignal.any([shutdown.signal,AbortSignal.timeout(3000)]),
            headers:{'content-type':'application/json','x-idp-timestamp':time,'x-idp-signature':'sha256='+signature}});
          ok=response.ok;
          await response.body?.cancel();
        } catch { if(shutdown.signal.aborted) return; }
        if(!save({...notification,attempts:attempt,status:ok?'delivered':attempt===3?'failed':'pending'}) || ok) return;
      }
    },
  };
}
