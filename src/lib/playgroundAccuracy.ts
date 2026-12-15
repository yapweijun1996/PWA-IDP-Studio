import { equivalent, flatten, type Answers } from './playgroundCompare';
import { sectionOf } from './sections';
import type { ExtractionProfile } from './agent/contract';

type Category='info'|'rows'|'footer';
type Outcome='missing'|'different'|'match';
export function evaluate(expected:Answers,actual:Answers,profile?:ExtractionProfile) {
  const counts:Record<Category,{correct:number;total:number}>={
    info:{correct:0,total:0},rows:{correct:0,total:0},footer:{correct:0,total:0},
  };
  const checks=Object.entries(expected).map(([path,want])=>{
    const key=path.replace(/^\[\d+\]\./,'');
    const group:Category=/^line_items[.\[]/.test(key)?'rows':sectionOf(key,profile);
    const got=actual[path];
    const outcome:Outcome=got==null || String(got).trim()===''?'missing':equivalent(path,want,got)?'match':'different';
    counts[group].total++;
    if(outcome==='match') counts[group].correct++;
    return {path,group,outcome,want,got};
  });
  const differences=checks.filter(c=>c.outcome!=='match');
  return {total:checks.length,correct:checks.length-differences.length,counts,differences,
    missing:differences.filter(c=>c.outcome==='missing').length};
}

export function readEvaluation(value:unknown) {
  let raw=value;
  if(raw && typeof raw==='object' && 'batch' in raw && 'status' in raw) raw=raw.batch;
  if(raw && typeof raw==='object' && 'transactions' in raw && Array.isArray(raw.transactions)){
    const docs='documents' in raw && Array.isArray(raw.documents)?raw.documents:[];
    raw=raw.transactions.map(tx=>{
      if(!tx?.data || typeof tx.data!=='object') throw new Error('Invalid transaction');
      return {document_type:docs.find(d=>d.document_id===tx.document_id)?.document_type??tx.transaction_type,...tx.data};
    });
  }
  return {values:flatten(raw),count:Array.isArray(raw)?raw.length:1};
}
