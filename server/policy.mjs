import { setTimeout as pause } from 'node:timers/promises';
import { streamSimple } from '@mariozechner/pi-ai';
import { buildModel, costUsd, callBudget, setupProblem } from './.build/engine.mjs';

// Automatic routing chooses once, before sending a file. A retry never changes recipients.
export function choices(settings) {
  return [...new Set([settings.provider,'openai','anthropic'])].flatMap(provider=>{
    const config={...settings,provider};
    if (!['openai','anthropic'].includes(provider) || setupProblem(config)) return [];
    return [{provider,model:buildModel(config).id,reserve:callBudget(config).maximum}];
  }).sort((a,b)=>(a.reserve??Infinity)-(b.reserve??Infinity));
}
export function parsePolicy(form,ceiling) {
  const number=(key,fallback)=>{
    const raw=form.get(key);
    if (raw===null) return fallback;
    if (form.getAll(key).length!==1 || typeof raw!=='string' || !/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) throw new Error();
    return Number(raw);
  };
  const retries=number('retries',0);
  const budget=number('budget_usd',ceiling);
  if (!Number.isInteger(retries) || retries>2 || (budget!=null && !(budget>0))) throw new Error();
  return {retries,budget:ceiling ? Math.min(budget,ceiling) : budget};
}

export function controlled(run, send=streamSimple) {
  return async input=>{
    const {settings,signal,policy:{budget,retries}}=input;
    const meter=callBudget(settings,budget);
    const {price}=meter;
    const usage={input:0,output:0,requests:0};
    const metrics={provider:settings.provider,model:buildModel(settings).id,usage,retries:0,usd:price ? 0 : null,budget};
    const streamFn=async(model,context,opts)=>{
      let retry=false;
      for (;;) {
        signal.throwIfAborted();
        opts?.signal?.throwIfAborted();
        const settle=meter.reserve();
        if (retry) metrics.retries++;
        usage.requests++;
        let status;
        let stream;
        try {
          stream=await send(model,context,{...opts,maxRetries:0,maxTokens:Math.min(opts?.maxTokens??model.maxTokens,model.maxTokens),
            onResponse(response,m) {status=response.status;return opts?.onResponse?.(response,m);}});
          // Wait for the final event so tools, retries and segmentation share one job budget.
          const result=await stream.result();
          const u=result?.usage;
          const used={input:(u?.input??0)+(u?.cacheRead??0)+(u?.cacheWrite??0),output:u?.output??0};
          usage.input+=used.input;
          usage.output+=used.output;
          metrics.usd=costUsd(usage,price);
          settle(used);
          if (result?.stopReason!=='error') return stream;
          status??=Number(/^\s*(?:HTTP )?(429|50[0234])\b/.exec(result.errorMessage??'')?.[1]);
        } catch (error) {
          status??=error?.status;
          if (![429,500,502,503,504].includes(status) || metrics.retries>=retries) throw error;
        }
        if (![429,500,502,503,504].includes(status) || metrics.retries>=retries) return stream;
        await pause(500*2**metrics.retries,{},{signal:opts?.signal??signal});
        retry=true;
      }
    };
    try { return await run({...input,streamFn}); }
    finally {
      input.onMetrics({...metrics,debit:meter.debit,usd:meter.incomplete?null:metrics.usd});
      if (meter.blocked) throw new Error('budget_exceeded');
    }
  };
}
