// Opt-in live benchmark. Only the three synthetic fixtures with exact checksums may be submitted.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadConfig } from '../server/config.mjs';
import { extract } from '../server/runner.mjs';
import { buildModel, flatten, valuesOf, equivalent, scoreAnswers, newUsage, meteredStream } from '../server/.build/engine.mjs';

const {settings} = loadConfig();
const vendors=process.argv.includes('--vendors');
const scans=vendors || process.argv.includes('--scans');
const root='public/playground/'+(vendors?'vendors/':scans?'scans/':'');
const suite = JSON.parse(await readFile(root+'suite.json','utf8'));
for (const {name,sha256,answers} of suite) {
  if (!(vendors ? ['harbor','cedar','orchid'] : scans ? ['scan','blur','bilingual'] : ['charges','continuation','two-invoices']).includes(name)) throw new Error('Unknown fixture');
  const filename = name+(scans?'.jpg':'.pdf');
  const bytes = await readFile(root+filename);
  if (createHash('sha256').update(bytes).digest('hex')!==sha256) throw new Error('Fixture changed');
  const ref = flatten(answers);
  for (const provider of ['openai','anthropic']) {
    const config = {...settings,provider};
    const usage = newUsage();
    const start = performance.now();
    try {
      if (!settings.keys[provider]) throw new Error();
      const batch = await extract({id:name,bytes,filename,type:scans?'image/jpeg':'application/pdf',settings:config,
        signal:AbortSignal.timeout(180000),progress:()=>{},streamFn:meteredStream(usage)});
      const data = valuesOf({batch});
      const missed = Object.keys(ref).filter(k=>!equivalent(k,ref[k],data[k]));
      console.log(JSON.stringify({name,provider,model:buildModel(config).id,
        transactions:batch.transactions.length,expected:answers.length,...scoreAnswers(ref,data),
        missed,ms:Math.round(performance.now()-start),usage}));
      if (missed.length || batch.transactions.length!==answers.length) process.exitCode=1;
    } catch { console.error(name,provider,'extraction unavailable');process.exitCode=1; }
  }
}
