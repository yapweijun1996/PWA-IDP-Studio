import { expect, it } from 'vitest';
import type { Batch } from '../contract/types';
import fixture from '../../docs/contract-v2/sample-100-pages-20-transactions.json';
import { initialWorkflow, parseWorkflow, workflowResult } from './workflow';
import { invoiceProfile } from './schemaDesign';

function cleared() {
  const batch=structuredClone(fixture) as Batch;
  batch.issues=[];
  for(const doc of batch.documents) doc.boundary_status='confirmed';
  for(const tx of batch.transactions) tx.status='validated';
  return batch;
}

it('gates the entire output and recomputes export eligibility',()=>{
  const config=initialWorkflow();
  expect(workflowResult(fixture as Batch,config)).toEqual({error:'review'});
  const batch=cleared();
  expect(workflowResult(batch,config).data).toHaveLength(20);
  expect(workflowResult(batch,{...config,shape:'raw'}).data).toEqual(batch.transactions.map(t=>t.data));
  batch.pages[0].status='error';
  expect(workflowResult(batch,config).data).toBeUndefined();
});

it('checks optional conditions on every transaction',()=>{
  const batch=cleared();
  batch.issues.push({...fixture.issues[0],scope:'document',severity:'warning',status:'open'});
  expect(workflowResult(batch,{...initialWorkflow(),requireClean:true}).error).toBe('review');
  batch.transactions.at(-1)!.data.line_items=[];
  expect(workflowResult(batch,{...initialWorkflow(),requireRows:true}).error).toBe('rows');
});

it('projects only purchase invoices and withholds output on conversion failure',()=>{
  const batch=cleared();
  const config=initialWorkflow();
  config.shape='mapped';
  expect(workflowResult(batch,config).error).toBe('type');
  for(const doc of batch.documents) doc.document_type='purchase_invoice';
  for(const tx of batch.transactions) tx.transaction_type='purchase_invoice';
  config.mapping.header.currency={name:'ccy',transform:'lower'};
  expect(workflowResult(batch,config).data?.[0]).toMatchObject({ccy:String(batch.transactions[0].data.currency).toLowerCase()});
  config.mapping.header.currency={name:'ccy',transform:'date_compact'};
  expect(workflowResult(batch,config)).toEqual({error:'mapping'});
});

it('restores declarative workflows without importing a destination or saved template identity',()=>{
  const config={...initialWorkflow(),version:2,profile:invoiceProfile};
  expect(parseWorkflow(JSON.stringify(config)).profile).toMatchObject({id:'new',fields:invoiceProfile.fields});
  expect(parseWorkflow(JSON.stringify({...config,profile:null})).profile).toBeUndefined();
  for(const extra of [{version:3},{branches:[{when:'purchase_invoice',then:'send'}]},{url:'https://example.org'},{mapping:{header:{invoice_no:'currency'}}},{profile:{}}])
    expect(()=>parseWorkflow(JSON.stringify({...config,...extra}))).toThrow();
});

it('migrates version one, respects drag order and stops the entire file on hold',()=>{
  const {branches,...old}=initialWorkflow();
  expect(parseWorkflow(JSON.stringify({...old,profile:null,version:1})).workflow.branches).toEqual([]);
  const batch=cleared();
  const config=initialWorkflow();
  config.branches=[{when:'purchase_invoice',then:'mapped'},{when:'with_rows',then:'hold'}];
  expect(workflowResult(batch,config).error).toBe('hold');
  config.branches[1].then='raw';
  const result=workflowResult(batch,config);
  expect(result.data?.[0]).toHaveProperty('external_id');
  expect(result.routes?.some(r=>r.action==='raw')).toBe(true);
  config.branches.reverse();
  expect(workflowResult(batch,config).data?.[0]).toEqual(batch.transactions[0].data);
  config.branches[0].then='hold';
  expect(workflowResult(batch,config).data).toBeUndefined();
  expect(workflowResult(fixture as Batch,config).error).toBe('review');
});

it('executes shared canvas paths and rejects unreachable, cyclic and unsafe recipes',()=>{
  const batch=cleared();
  const graph={start:'n0',nodes:[
    {id:'n0',x:20,y:30,when:'with_rows' as const,yes:'n1',no:'raw'},
    {id:'n1',x:300,y:30,when:'without_rows' as const,yes:'hold',no:'raw'},
  ]};
  const recipe={...initialWorkflow(),graph,profile:null,version:3};
  const importGraph=(g:unknown)=>parseWorkflow(JSON.stringify({...recipe,graph:g})).workflow;
  expect(importGraph(graph).graph).toEqual(graph);
  expect(workflowResult(batch,recipe).data).toEqual(batch.transactions.map(t=>t.data));
  expect(workflowResult(batch,recipe).routes?.[0].trace).toContain('n0 +');
  for(const no of ['n0','n2','send','']){
    const bad={...graph,nodes:[graph.nodes[0],{...graph.nodes[1],no}]};
    expect(()=>importGraph(bad)).toThrow();
    expect(workflowResult(batch,{...recipe,graph:bad}).error).toBe('graph');
  }
  expect(()=>importGraph({...graph,start:'raw'})).toThrow();
  expect(()=>importGraph({...graph,host:'example'})).toThrow();
  graph.nodes[1].no='hold';
  expect(workflowResult(batch,recipe).error).toBe('hold');
  batch.pages[0].status='error';
  expect(workflowResult(batch,recipe).error).toBe('review');
});
