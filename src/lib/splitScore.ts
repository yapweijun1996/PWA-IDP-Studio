import type { Batch } from '../contract/types';

// Test each page transition independently. An equal number of invoices can hide a shifted boundary.
export function splitScore(expected:number[][],batch?:Pick<Batch,'documents'|'pages'>) {
  const actual=batch?.documents.map(doc=>doc.page_refs.map(ref=>ref.page_number))??[];
  const pages=expected.flat();
  const contiguous=(groups:number[][])=>groups.every(group=>group.length>0) &&
    groups.flat().length===pages.length && groups.flat().every((p,i)=>p===i+1);
  if(!pages.length || !contiguous(expected)) throw new Error('Invalid reference page groups');
  const complete=batch?.pages.length===pages.length && contiguous(actual);
  const starts=new Set(actual.map(group=>group[0]));
  const wanted=new Set(expected.map(group=>group[0]));
  const missed=pages.slice(1).filter(page=>!complete || starts.has(page)!==wanted.has(page));
  return {expected,actual,complete,exact:complete && !missed.length,missed,
    correct:pages.length-1-missed.length,total:pages.length-1};
}
