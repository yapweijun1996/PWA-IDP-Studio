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
export interface Decision {
  id:string; x:number; y:number; when:Branch['when']; yes:string; no:string;
}
export interface Graph { start:string; nodes:Decision[] }
export const outputs:Branch['then'][]=[...shapes,'hold'];

export interface Workflow {
  graph?:Graph;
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

export function toGraph(config:Workflow):Graph {
  const nodes=config.branches.map(({when,then},i)=>({
    id:'n'+i,x:210+(i%2)*264,y:20+Math.floor(i/2)*220,when,yes:then,
    no:i+1===config.branches.length?config.shape:'n'+(i+1),
  }));
  return {start:nodes[0]?.id??config.shape,nodes};
}

// Every condition must be reachable. Both exits must terminate, even for unused branches.
export function validGraph(graph:Graph) {
  if(!graph || Object.keys(graph).length!==2 || !Array.isArray(graph.nodes) ||
    graph.nodes.length>maxBranches || new Set(graph.nodes.map(n=>n?.id)).size!==graph.nodes.length) return false;
  for(const n of graph.nodes) {
    if(!n || Object.keys(n).length!==6 || typeof n.id!=='string' || !/^n[0-9]{1,3}$/.test(n.id) ||
      !conditions.includes(n.when) || !Number.isInteger(n.x) || n.x<0 || n.x>1400 ||
      !Number.isInteger(n.y) || n.y<0 || n.y>2200) return false;
  }
  const done=new Set<string>(),active=new Set<string>();
  function visit(id:string):boolean {
    if(outputs.some(k=>k===id) || done.has(id)) return true;
    const n=graph.nodes.find(item=>item.id===id);
    if(!n || active.has(id)) return false;
    active.add(id);
    if(!visit(n.yes) || !visit(n.no)) return false;
    active.delete(id);
    done.add(id);
    return true;
  }
  return visit(graph.start) && done.size===graph.nodes.length;
}

function follow(graph:Graph,matches:(key:Branch['when'])=>boolean) {
  let id=graph.start;
  const trace:string[]=[];
  for(;;) {
    const node=graph.nodes.find(n=>n.id===id);
    if(!node) return {action:id as Branch['then'],trace};
    const yes=matches(node.when);
    trace.push(id+(yes?' +':' −'));
    id=yes?node.yes:node.no;
  }
}

// Only configuration crosses this boundary. A recipe cannot select a host or start extraction.
export function parseWorkflow(text:string) {
  const {version,profile,requireRows,requireClean,shape,mapping,branches,graph,...extra}=JSON.parse(text);
  const legacy=version===1 && branches===undefined;
  const wired=version===3 && validGraph(graph);
  if((version!==3 && graph!==undefined) || (!legacy && ((!wired && version!==2) || !validBranches(branches))) || Object.keys(extra).length ||
    typeof requireRows!=='boolean' || typeof requireClean!=='boolean' || !shapes.includes(shape) || !mapping)
    throw new Error('Invalid workflow');
  const workflow:Workflow={requireRows,requireClean,shape,mapping:erpMapping(mapping),branches:branches??[],...(wired?{graph}:{})};
  return {workflow,profile:profile===null?undefined:importDesign(JSON.stringify(profile))};
}

export function workflowResult(batch:Batch,config:Workflow,profile?:ExtractionProfile) {
  const txs=batch.transactions;
  if (!validateBatch(batch).ok || !txs.length || batch.pages.some(p=>p.status!=='classified') ||
      ['failed','processing'].includes(batch.batch.status) || exportEligibleTransactions(batch).length!==txs.length ||
      batch.issues.some(i=>i.status==='open' && (config.requireClean || i.severity==='blocking'))) {
    return {error:'review'} as const;
  }
  if(config.graph && !validGraph(config.graph)) return {error:'graph'} as const;
  const types=new Map(batch.documents.map(doc=>[doc.document_id,doc.document_type]));
  const routes=txs.map(tx=>{
    const type=types.get(tx.document_id);
    const rows=Array.isArray(tx.data.line_items) && tx.data.line_items.length>0;
    const matches=(when:Branch['when'])=>{
      if(when==='with_rows') return rows;
      if(when==='without_rows') return !rows;
      if(when==='adjustments') return tx.data.shipping_fee!=null || tx.data.discount_amount!=null;
      return when===type;
    };
    if(config.graph) return {index:-1,rows,type,...follow(config.graph,matches)};
    const index=config.branches.findIndex(({when})=>matches(when));
    return {index,rows,type,trace:undefined,action:config.branches[index]?.then??config.shape};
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
