import { expect, it } from 'vitest';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';
import { validateProfile } from './profiles';
import { parseRequest, requestBody } from './playgroundRequest';
import { checkModelOutput } from './validate';
import { detectedSchema, discoverTables } from './playgroundSchema';
import { evaluate, readEvaluation } from './playgroundAccuracy';
import { localJSON, localPayload } from './localApi';

it('combines repeated forms without copying parties or other document types',()=>{
  const b=buildBatch(invoiceInput());
  const first=b.transactions[0];
  const second=structuredClone(first);
  second.data={ship_to:'Other site',line_items:[{row_no:2,stock_code:'A',quantity:3}]};
  const other={...first,document_id:'another',data:{unrelated:'ignore'}};
  b.documents.push({...b.documents[0],document_id:'another',document_type:'statement'});
  b.transactions.push(second,other);
  const {draft}=detectedSchema(b,first.transaction_id,'Draft')!;
  expect(validateProfile(draft)).toEqual([]);
  expect(draft.match).toEqual({documentType:'purchase_invoice'});
  expect(draft.fields.find(f=>f.key==='total_amount')?.section).toBe('footer');
  expect(draft.fields.some(f=>f.key==='ship_to')).toBe(true);
  expect(draft.rowFields.find(f=>f.key==='row_no')?.type).toBe('integer');
  expect(JSON.stringify(draft)).not.toMatch(/Other site|unrelated/);
});

it('reports duplicate names and overflow while keeping the draft usable',()=>{
  const b=buildBatch(invoiceInput());
  const tx=b.transactions[0];
  tx.data={supplier_name:'Shop',line_items:[{supplier_name:'duplicate'}],...Object.fromEntries(Array.from({length:34},(_,i)=>['item_'+i,i]))};
  const {draft,omitted}=detectedSchema(b,tx.transaction_id,'Draft')!;
  expect(draft.fields).toHaveLength(30);
  expect(omitted).toContain('rowFields.supplier_name');
  expect(omitted).toContain('fields.item_33');
  expect(validateProfile(draft)).toEqual([]);
});

it('reports missing and changed cells separately, preserving exact transaction and row paths',()=>{
  const expected=readEvaluation([{document:{invoice_no:'A'},footer:{total_amount:'109.50'},rows:[{quantity:2}]},{currency:'USD'}]);
  const actual=readEvaluation([{invoice_no:'A',total_amount:109.5,line_items:[{quantity:1}]},{unscored:true}]);
  const report=evaluate(expected.values,actual.values);
  expect(report).toMatchObject({total:5,correct:3,missing:1,counts:{footer:{total:1,correct:1}}});
  expect(report.differences.map(d=>[d.path,d.outcome])).toEqual([['[1].line_items[0].quantity','different'],['[2].currency','missing']]);
});

it('reads local completed job JSON and rejects incomplete data',()=>{
  const batch=buildBatch(invoiceInput());
  const {values,count}=readEvaluation({status:'done',batch});
  expect(count).toBe(1);
  expect(values['[1].invoice_no']).toEqual('INV-2026-1042');
  expect(()=>readEvaluation({transactions:[{}]})).toThrow();
});

it('previews multipart settings without bytes or service secrets',()=>{
  const payload=localPayload(new File(['private bytes'],'one.jpg',{type:'image/jpeg'}),
    {model:'test',provider:'openai',reserve:null},{selection:'openai',retries:1,budget:'0.5'},{});
  expect(payload.fields).toEqual({mode:'auto',retries:'1',budget_usd:'0.5'});
  const out=localJSON({payload,authorization:'omitted',error:'prefix-test-key'},{port:8787,token:'test-key'});
  expect(out).not.toMatch(/test-key|private bytes|omitted/);
  expect(out).toContain('one.jpg');
  expect(out).toContain('X-Provider');
});

it('keeps unfamiliar forms, separate tables, sparse continuation columns and evidence in source order',()=>{
  const cell=(value:string)=>({value,page:1,bbox:[100,100,200,200],confidence:0.97});
  const output=checkModelOutput({document_type:'unknown',fields:[
    {key:'inspection_code',...cell('007')},{key:'visit_date',...cell('2026-12-15')},
  ],line_items:[
    {table_name:cell('Readings'),station:cell('001')},
    {table_name:cell('Visitors'),guest:cell('Sample')},
    {table_name:cell('Readings'),station:cell('002'),temperature_c:cell('23.1')},
  ]});
  const batch=buildBatch({...invoiceInput(),output});
  const tx=batch.transactions[0];
  const rows=tx.data.line_items as Record<string,unknown>[];
  const tables=discoverTables(rows);
  expect(tables.map(t=>[t.name,t.columns,t.rows.map(row=>row.i)])).toEqual([
    ['Readings',['station','temperature_c'],[0,2]],['Visitors',['guest'],[1]],
  ]);
  expect(rows[1].table_name).toBe('Visitors');
  expect(rows[0].station).toBe('001');
  expect(tx.field_evidence['/line_items/2/temperature_c']).toHaveLength(1);
  const {draft}=detectedSchema(batch,tx.transaction_id,'Inspection')!;
  expect(validateProfile(draft)).toEqual([]);
  expect(draft.fields.map(f=>f.type)).toEqual(['code','date']);
  expect(draft.rowFields.map(f=>f.key)).toEqual(['table_name','station','guest','temperature_c']);
  expect(draft.match).toBeUndefined();
  expect(tx.status).not.toBe('approved');
});

it('round trips a targeted multipart draft without accepting arbitrary destinations or malformed inputs',()=>{
  const model={provider:'openai' as const,model:'configured',reserve:0.02};
  const options={selection:model.provider,retries:2,budget:'0.05'};
  const profile={id:'new',name:'Visit',builtin:false,fields:[{key:'visit_code',type:'code' as const,label:'Code'}],rowFields:[]};
  const layouts={2:{start:true,cuts:[35,60]}};
  const payload=localPayload(new File(['bytes'],'test.pdf'),model,options,{profile,layouts});
  const body=requestBody(payload);
  expect(parseRequest(body,model,2)).toEqual({profile,layouts,options});
  expect(parseRequest(body,model,1)).toBe('layout');
  expect(parseRequest('{',model,1)).toBe('json');
  for(const [patch,error] of [
    [{retries:3},'fields'],[{mode:'auto'},'profile'],[{profile:null},'profile'],
    [{layout:{1:{cuts:[50,50]}}},'layout'],[{url:'https://example.com'},'fields'],
    [{headers:{}},'fields'],[{file:'other'},'fields'],[{budget_usd:0.01},'budget'],
  ] as const) expect(parseRequest(JSON.stringify({...JSON.parse(body),...patch}),model,2)).toBe(error);
});
