import { afterEach, expect, it } from 'vitest';
import { callBudget } from './callBudget';
import { erpMapping } from './erpMapping';
import { MAPPING_KEY, mappingVersions, saveMapping } from './mappingVersions';
import { chooseModel, referenceType, textType, typeScores } from './playgroundRouting';
import { batchRemaining, costBreakdown, modelMetrics, summarize, testResult, type HistoryEntry } from './playgroundReports';
import { flatten, type Trial } from './playgroundCompare';
import type { Settings } from './settings';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';

const config:Settings={provider:'openai',models:{},keys:{},maxPages:10};
const models=[
  {provider:'openai' as const,model:'gpt-6-luna',reserve:0.016896},
  {provider:'anthropic' as const,model:'claude-haiku-5-5',reserve:0.016896},
];
const trial:Trial={...models[0],usage:{input:100,output:100,requests:1},ms:10,batch:buildBatch(invoiceInput()),debit:0.00006};
const row=testResult('one',trial,flatten({currency:'SGD'}),1,'purchase_invoice');
function entry(model:number,correct:number,files=2):HistoryEntry{
  return {...models[model],kind:'batch',id:'run',at:1,summary:summarize([row]),
    scores:[{type:'purchase_invoice',files,correct,total:20}]};
}
afterEach(()=>localStorage.removeItem(MAPPING_KEY));

it('holds pending calls, charges measured usage once and blocks concurrent overspend',()=>{
  const meter=callBudget(config,0.02);
  const finish=meter.reserve();
  expect(()=>meter.reserve()).toThrow('budget_exceeded');
  finish(trial.usage);
  expect(meter.debit).toBeCloseTo(0.00006,10);
  meter.reserve()({input:0,output:0});
  expect(meter.incomplete).toBe(true);
  expect(meter.debit).toBeCloseTo(0.016956,10);
  expect(()=>meter.reserve()).toThrow();
});

it('debits the whole batch, stops on lost metrics and refuses an unpriced model',()=>{
  expect(batchRemaining(0.017,[row,row])).toBeCloseTo(0.01688,10);
  expect(batchRemaining(0.017,[{...row,debit:undefined}])).toBeNull();
  expect(batchRemaining(0.001,[{...row,debit:0.01}])).toBe(0);
  expect(()=>callBudget({...config,models:{openai:'no-rate'}},9).reserve()).toThrow();
});

it('only changes the default when comparable scores favour another configured model for that type',()=>{
  const choose=(history:HistoryEntry[])=>chooseModel(models,history,'purchase_invoice').choice;
  const high=entry(1,20),low=entry(0,14);
  expect(choose([low,high])).toBe(models[1]);
  expect(choose([low,entry(1,20,1)])).toBe(models[0]);
  expect(choose([low,entry(1,14)])).toBe(models[0]);
  expect(choose([low,{...high,model:'retired'}])).toBe(models[0]);
  expect(chooseModel(models,[low,high],'statement').choice).toBe(models[0]);
  expect(chooseModel(models,[low,high]).choice).toBe(models[0]);
});

it('detects a single type, avoids ambiguous titles, never learns unlabelled or failed checks',()=>{
  expect(textType('P U\nPurchase   INVOICE ref 18')).toBe('purchase_invoice');
  expect(textType('采购发票')).toBe('purchase_invoice');
  expect(textType('Purchase invoice and credit note')).toBeUndefined();
  expect(referenceType(flatten([{document_type:'statement'},{document_type:'purchase_order'}]))).toBe('unknown');
  expect(typeScores([row,{...row,countMismatch:true},{...row,failed:true},testResult('none',trial)])).toEqual([
    {type:'purchase_invoice',files:2,correct:1,total:2},
  ]);
});

it('keeps unpriced results distinct from zero-cost calls',()=>{
  expect(testResult('incomplete',{...trial,usd:null}).usd).toBeNull();
  const unknown={...entry(0,3),summary:summarize([{...row,usd:null}])};
  const mixed={...entry(0,3),summary:summarize([row,{...row,usd:null}])};
  expect(costBreakdown([mixed])).toMatchObject([{files:2,calls:2,unknown:1,usd:0.00006}]);
  expect(costBreakdown([entry(0,10),unknown])).toMatchObject([{files:2,calls:2,unknown:1,usd:0.00006}]);
});

it('restores snapshots as new versions, rejects stale writes and validates every revision',()=>{
  const base=erpMapping(),edit=erpMapping({header:{invoice_no:'docNo'}});
  saveMapping(base,0);
  saveMapping(edit,1);
  expect(()=>saveMapping(base,1)).toThrow();
  expect(()=>saveMapping({...edit,header:{invoice_no:'currency'}},2)).toThrow();
  saveMapping(mappingVersions()[1].mapping,2);
  expect(saveMapping(base,3).map(v=>[v.number,v.mapping.header.invoice_no])).toEqual([[3,'invoice_no'],[2,'docNo'],[1,'invoice_no']]);
  for(let i=3;i<25;i++)saveMapping(i%2 ? edit : base,i);
  expect(mappingVersions()).toHaveLength(20);
  expect(mappingVersions()[0].number).toBe(25);
});

it('weights reference checks, counts failed attempts and excludes missing costs from the price denominator',()=>{
  const noPrice={...row,correct:0,total:9,ms:30,usd:null,failed:true};
  const other={...row,total:0,correct:0,usd:null};
  const stats=modelMetrics([entry(0,1),{...entry(0,0),summary:summarize([noPrice])},{...entry(1,0),summary:summarize([other])}]);
  expect(stats[0]).toMatchObject({files:2,failed:1,accuracy:0.1,secondsPerFile:0.02,usdPerFile:0.00006,unknown:1});
  expect(stats[1]).toMatchObject({accuracy:null,usdPerFile:null});
});
