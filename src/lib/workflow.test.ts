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
  const config={...initialWorkflow(),version:1,profile:invoiceProfile};
  expect(parseWorkflow(JSON.stringify(config)).profile).toMatchObject({id:'new',fields:invoiceProfile.fields});
  expect(parseWorkflow(JSON.stringify({...config,profile:null})).profile).toBeUndefined();
  for(const extra of [{version:2},{url:'https://example.org'},{mapping:{header:{invoice_no:'currency'}}},{profile:{}}])
    expect(()=>parseWorkflow(JSON.stringify({...config,...extra}))).toThrow();
});
