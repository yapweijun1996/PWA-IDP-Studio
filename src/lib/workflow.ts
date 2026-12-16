import type { Batch } from '../contract/types';
import { exportEligibleTransactions, validateBatch } from '../contract/validate';
import type { ExtractionProfile } from './agent/contract';
import { erpMapping, mapInvoice, type Mapping } from './erpMapping';
import { groupedJSONValue } from './jsonExport';
import { importDesign } from './schemaDesign';
import { DOCUMENT_TYPES } from './types';

const shapes=['grouped','raw','mapped'] as const;
export const conditions=[...DOCUMENT_TYPES,'with_rows','without_rows','adjustments'] as const;
export interface Branch {
  when:typeof conditions[number];
  then:typeof shapes[number]|'hold';
}
export interface Workflow {
  requireRows:boolean;
  requireClean:boolean;
  shape:typeof shapes[number];
  mapping:Mapping;
  branches:Branch[];
}

export function initialWorkflow():Workflow {
  return {requireRows:false,requireClean:false,shape:'grouped',mapping:erpMapping(),branches:[]};
}

export const maxBranches=12;
function validBranches(value:unknown):value is Branch[] {
  return Array.isArray(value) && value.length<=maxBranches && value.every(rule=>
    rule && Object.keys(rule).length===2 && conditions.includes(rule.when) &&
    (rule.then==='hold'||shapes.includes(rule.then)));
}

// Only configuration crosses this boundary. A recipe cannot select a host or start extraction.
export function parseWorkflow(text:string) {
  const {version,profile,requireRows,requireClean,shape,mapping,branches,...extra}=JSON.parse(text);
  const legacy=version===1 && branches===undefined;
  if((!legacy && (version!==2 || !validBranches(branches))) || Object.keys(extra).length ||
    typeof requireRows!=='boolean' || typeof requireClean!=='boolean' || !shapes.includes(shape) || !mapping)
    throw new Error('Invalid workflow');
  const workflow:Workflow={requireRows,requireClean,shape,mapping:erpMapping(mapping),branches:branches??[]};
  return {workflow,profile:profile===null?undefined:importDesign(JSON.stringify(profile))};
}

export function workflowResult(batch:Batch,config:Workflow,profile?:ExtractionProfile) {
  const txs=batch.transactions;
  if (!validateBatch(batch).ok || !txs.length || batch.pages.some(p=>p.status!=='classified') ||
      ['failed','processing'].includes(batch.batch.status) || exportEligibleTransactions(batch).length!==txs.length ||
      batch.issues.some(i=>i.status==='open' && (config.requireClean || i.severity==='blocking'))) {
    return {error:'review'} as const;
  }
  const types=new Map(batch.documents.map(doc=>[doc.document_id,doc.document_type]));
  const routes=txs.map(tx=>{
    const type=types.get(tx.document_id);
    const rows=Array.isArray(tx.data.line_items) && tx.data.line_items.length>0;
    const index=config.branches.findIndex(({when})=>{
      if(when==='with_rows') return rows;
      if(when==='without_rows') return !rows;
      if(when==='adjustments') return tx.data.shipping_fee!=null || tx.data.discount_amount!=null;
      return when===type;
    });
    return {index,rows,type,action:config.branches[index]?.then??config.shape};
  });
  if(config.requireRows && routes.some(r=>!r.rows)) return {error:'rows'} as const;
  if(routes.some(r=>r.action==='hold')) return {error:'hold',routes} as const;
  if(routes.some((r,i)=>r.action==='mapped' && (r.type!=='purchase_invoice'||txs[i].transaction_type!=='purchase_invoice')))
    return {error:'type',routes} as const;
  try {
    const mapping=routes.some(r=>r.action==='mapped')?erpMapping(config.mapping):undefined;
    const data=txs.map((tx,i)=>{
      switch(routes[i].action){
        case 'raw':return tx.data;
        case 'mapped':return mapInvoice(mapping!,{...tx.data,external_id:batch.batch.batch_id+'/'+tx.transaction_id});
        default:return groupedJSONValue(batch,tx.transaction_id,profile);
      }
    });
    return {data,routes};
  } catch { return {error:'mapping'} as const; }
}
