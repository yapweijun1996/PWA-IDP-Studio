// Opt-in live benchmark. Only generated fictional PDFs or checksum-verified samples may be submitted.
import { streamSimple } from '@mariozechner/pi-ai';
import { mixedCases } from './playground-mixed.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadConfig } from '../server/config.mjs';
import { extract } from '../server/runner.mjs';
import { callBudget, splitScore, buildModel, flatten, valuesOf, equivalent, scoreAnswers, newUsage, meteredStream } from '../server/.build/engine.mjs';

const {settings} = loadConfig();
const vendors=process.argv.includes('--vendors');
const scans=vendors || process.argv.includes('--scans');
const splits=process.argv.includes('--splits');
const generated=process.argv.includes('--imagegen');
const stress=process.argv.includes('--stress');
const complex=process.argv.includes('--complex');
const root='public/playground/'+(stress?'stress/':complex?'complex/':generated?'imagegen/':splits?'splits/':vendors?'vendors/':scans?'scans/':'');
const mixed=process.argv.includes('--mixed');
if([mixed,scans,splits,generated,complex,stress].filter(Boolean).length>1) throw new Error('Select only one suite');
const suite = mixed ? mixedCases : JSON.parse(await readFile(root+'suite.json','utf8'));
const only=process.argv.find(arg=>arg.startsWith('--case='))?.slice(7);
if (only!==undefined && !suite.some(item=>item.name===only)) throw new Error('Unknown case');
const meters=new Map();
function limited(config) {
  if(!stress) return undefined;
  const provider=config.provider;
  if(!meters.has(provider)) meters.set(provider,callBudget(config,0.50));
  return async (model,context,options)=>{
    const settle=meters.get(provider).reserve();
    const stream=await streamSimple(model,context,{...options,maxRetries:0});
    const {usage:u}=await stream.result();
    if(u) settle({input:u.input+(u.cacheRead??0)+(u.cacheWrite??0),output:u.output});
    return stream;
  };
}
if(stress) await import('./stress-printforms.mjs');
const pending=[];
for (const fixture of suite) {
  if(only!==undefined && fixture.name!==only) continue;
  const {name,sha256,answers}=fixture;
  if (!mixed && !stress && !(complex ? ['warehouse','dispatch','printform'] : generated ? ['copier','soft','chinese','packet'] : splits ? ['continued-first','continued-last','sandwich'] : vendors ? ['harbor','cedar','orchid'] : scans ? ['scan','blur','bilingual'] : ['charges','continuation','two-invoices']).includes(name)) throw new Error('Unknown fixture');
  const image=scans || ((generated || complex || stress) && fixture.format==='jpg');
  const filename = name+(image?'.jpg':'.pdf');
  const bytes = mixed ? fixture.bytes : await readFile(root+filename);
  if (!mixed && createHash('sha256').update(bytes).digest('hex')!==sha256) throw new Error('Fixture changed');
  const ref = flatten(answers);
  for (const provider of ['openai','anthropic']) {
    pending.push(async()=>{
      const config = {...settings,provider};
      const usage = newUsage();
      const start = performance.now();
      try {
        if (!settings.keys[provider]) throw new Error();
        const batch = await extract({id:name,bytes,filename,type:image?'image/jpeg':'application/pdf',settings:config,
          signal:AbortSignal.timeout(180000),progress:()=>{},streamFn:meteredStream(usage,limited(config))});
        const data = valuesOf({batch});
        const failed=batch.batch.status==='failed' || batch.pages.some(p=>p.status==='error') || !usage.requests;
        const missed = Object.keys(ref).filter(k=>!equivalent(k,ref[k],data[k]));
        const boundaries=fixture.groups?splitScore(fixture.groups,batch):undefined;
        console.log(JSON.stringify({name,provider,model:buildModel(config).id,
          boundaries,transactions:batch.transactions.length,expected:answers.length,...scoreAnswers(ref,data),
          missed,failed,ms:Math.round(performance.now()-start),usage}));
        if (failed || boundaries?.exact===false || missed.length || batch.transactions.length!==answers.length) process.exitCode=1;
      } catch { console.error(name,provider,'extraction unavailable');process.exitCode=1; }
    });
  }
}
await Promise.all(Array.from({length:stress?6:1},async()=>{
  while(pending.length) await pending.shift()();
}));
