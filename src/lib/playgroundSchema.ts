import type { Batch } from '../contract/types';
import type { ExtractionProfile } from './agent/contract';
import { templateFromTransaction } from './template';
import { defaultSection } from './sections';

export const reservedSchemaKey=(key:string)=>['line_items','document_type','constructor','prototype'].includes(key);

// Include columns appearing only on later pages. Keep unrelated document types separate.
export function detectedSchema(batch:Batch,transactionId:string,name:string) {
  const types=new Map(batch.documents.map(d=>[d.document_id,d.document_type]));
  const selected=batch.transactions.find(tx=>tx.transaction_id===transactionId);
  if(!selected) return;
  const type=types.get(selected.document_id)??'unknown';
  const draft:ExtractionProfile={id:'new',name,fields:[],rowFields:[]};
  if(type!=='unknown') draft.match={documentType:type};
  const omitted=new Set<string>();
  const seen=new Map<string,string>();
  for(const tx of batch.transactions){
    if(tx.document_id!==selected.document_id && (type==='unknown' || types.get(tx.document_id)!==type)) continue;
    const inferred=templateFromTransaction(tx,type,name);
    for(const group of ['fields','rowFields'] as const) {
      for(const field of inferred[group]){
        const {key}=field;
        if(seen.get(key)===group) continue;
        if(seen.has(key) || reservedSchemaKey(key) || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(key) || seen.size>=30){
          omitted.add(group+'.'+key);
          continue;
        }
        seen.set(key,group);
        if(group==='fields') field.section=defaultSection(key,field.type);
        if(key==='row_no') field.type='integer';
        draft[group].push(field);
      }
    }
  }
  const totals=draft.fields.filter(f=>f.section==='footer').length;
  return {draft,omitted:[...omitted],info:draft.fields.length-totals,rows:draft.rowFields.length,totals};
}

// Keep global row indices so the table view and evidence pointers refer to the same cells.
export function discoverTables(rows:unknown[]) {
  type Table={name:string;columns:Set<string>;rows:{i:number;cells:Record<string,unknown>}[]};
  const tables=new Map<string,Table>();
  rows.forEach((row,i)=>{
    if(!row || typeof row!=='object' || Array.isArray(row)) return;
    const cells=row as Record<string,unknown>;
    const name=typeof cells.table_name==='string' ? cells.table_name.trim() : '';
    const table:Table=tables.get(name)??{name,columns:new Set(),rows:[]};
    table.rows.push({i,cells});
    for(const key of Object.keys(cells)) if(!name || key!=='table_name') table.columns.add(key);
    tables.set(name,table);
  });
  return [...tables.values()].map(table=>({...table,columns:[...table.columns]}));
}
