import type { Batch } from '../contract/types';
import { exportEligibleTransactions, validateBatch } from '../contract/validate';
import type { ExtractionProfile } from './agent/contract';
import { erpMapping, mapInvoice, type Mapping } from './erpMapping';
import { groupedJSONValue } from './jsonExport';
import { importDesign } from './schemaDesign';

export interface Workflow {
  requireRows:boolean;
  requireClean:boolean;
  shape:'grouped'|'raw'|'mapped';
  mapping:Mapping;
}

export function initialWorkflow():Workflow {
  return {requireRows:false,requireClean:false,shape:'grouped',mapping:erpMapping()};
}

// Only configuration crosses this boundary. A recipe cannot select a host or start extraction.
export function parseWorkflow(text:string) {
  const {version,profile,requireRows,requireClean,shape,mapping,...extra}=JSON.parse(text);
  if(version!==1 || Object.keys(extra).length || typeof requireRows!=='boolean' ||
    typeof requireClean!=='boolean' || !['grouped','raw','mapped'].includes(shape) || !mapping) throw new Error('Invalid workflow');
  const workflow:Workflow={requireRows,requireClean,shape,mapping:erpMapping(mapping)};
  return {workflow,profile:profile===null?undefined:importDesign(JSON.stringify(profile))};
}

export function workflowResult(batch:Batch,config:Workflow,profile?:ExtractionProfile) {
  const txs=batch.transactions;
  if (!validateBatch(batch).ok || !txs.length || batch.pages.some(p=>p.status!=='classified') ||
      ['failed','processing'].includes(batch.batch.status) || exportEligibleTransactions(batch).length!==txs.length ||
      batch.issues.some(i=>i.status==='open' && (config.requireClean || i.severity==='blocking'))) {
    return {error:'review'} as const;
  }
  if (config.requireRows && txs.some(tx=>!Array.isArray(tx.data.line_items) || !tx.data.line_items.length))
    return {error:'rows'} as const;
  if (config.shape==='grouped') return {data:txs.map(tx=>groupedJSONValue(batch,tx.transaction_id,profile))};
  if (config.shape==='raw') return {data:txs.map(tx=>tx.data)};
  if (txs.some(tx=>tx.transaction_type!=='purchase_invoice') || batch.documents.some(doc=>doc.document_type!=='purchase_invoice')) return {error:'type'} as const;
  try {
    const rules=erpMapping(config.mapping);
    return {data:txs.map(tx=>mapInvoice(rules,{...tx.data,external_id:batch.batch.batch_id+'/'+tx.transaction_id}))};
  } catch { return {error:'mapping'} as const; }
}
