import { splitScore } from './splitScore';
import type { DocumentType } from './types';
import { referenceType, type TypeScore } from './playgroundRouting';
import { costUsd, KNOWN_PRICES, priceKey } from './eval/pricing';
import { equivalent, valuesOf, type Trial, type Answers } from './playgroundCompare';

export function trialCost({usd,usage,model,provider}:Trial) {
  if (usd!==undefined) return usd;
  return usage.input+usage.output ? costUsd(usage,KNOWN_PRICES[priceKey(provider,model)]) : null;
}

export function testResult(name:string,trial:Trial,reference?:Answers,expectedCount?:number,hint?:DocumentType,groups?:number[][]) {
  const data=valuesOf(trial);
  const keys=Object.keys(reference??{});
  const missed=keys.filter(k=>!equivalent(k,reference?.[k],data[k]));
  const {model,provider,usage,ms,error,batch}=trial;
  const transactions=batch?.transactions.length??0;
  const failed=!!error || !transactions;
  const found=new Set(batch?.documents.map(d=>d.document_type));
  const documentType=referenceType(reference)??hint??(found.size===1 ? [...found][0] : undefined);
  return {name,model,provider,usage,documentType,debit:trial.debit,retries:trial.retries??0,ms,error,failed,transactions,expectedCount,
    boundaries:groups?splitScore(groups,batch):undefined,
    countMismatch:expectedCount!==undefined && transactions!==expectedCount,
    correct:keys.length-missed.length,total:keys.length,missed,
    issues:batch?.issues.filter(i=>i.status==='open').length??0,
    usd:trialCost(trial)};
}
export type TestResult = ReturnType<typeof testResult>;
export function summarize(results:TestResult[]) {
  const sum=(fn:(r:TestResult)=>number)=>results.reduce((s,r)=>s+fn(r),0);
  return {
    splitFiles:results.filter(r=>r.boundaries).length,exactSplits:results.filter(r=>r.boundaries?.exact).length,
    splitCorrect:sum(r=>r.boundaries?.correct??0),splitTotal:sum(r=>r.boundaries?.total??0),
    files:results.length, failed:results.filter(r=>r.failed).length,
    scored:results.filter(r=>r.total).length, countMismatch:results.filter(r=>r.countMismatch).length,
    transactions:sum(r=>r.transactions),correct:sum(r=>r.correct),total:sum(r=>r.total),
    ms:sum(r=>r.ms),retries:sum(r=>r.retries),requests:sum(r=>r.usage.requests),input:sum(r=>r.usage.input),output:sum(r=>r.usage.output),
    knownUsd:sum(r=>r.usd??0),unpriced:results.filter(r=>r.usd==null).length,
    usd:results.every(r=>r.usd!==null)?sum(r=>r.usd??0):null,
  };
}

export const HISTORY_KEY='idp-studio.playground-history.v1';
export interface HistoryEntry {
  id:string; at:number; kind:'single'|'compare'|'batch'; model:string; provider:string;
  scores?:TypeScore[]; batchLimit?:number;
  summary:ReturnType<typeof summarize>; version?:number; profileId?:string; partial?:boolean;
}
export function historyEntries():HistoryEntry[] {
  try {
    const value=JSON.parse(localStorage.getItem(HISTORY_KEY)??'[]');
    return Array.isArray(value)?value.filter(v=>v?.summary && typeof v.at==='number').slice(0,30):[];
  } catch { return []; }
}
export function writeHistory(entries:HistoryEntry[]) {
  try { localStorage.setItem(HISTORY_KEY,JSON.stringify(entries)); return true; } catch { return false; }
}

type Measurement = Pick<HistoryEntry,'provider'|'model'> & {
  summary:Pick<HistoryEntry['summary'],'files'|'failed'|'requests'|'ms'|'correct'|'total'|'scored'|'countMismatch'|'usd'>
    & Partial<Pick<HistoryEntry['summary'],'knownUsd'|'unpriced'>>;
};
const emptyMetrics=(model:string)=>({model,usd:0,calls:0,files:0,unknown:0,ms:0,correct:0,total:0,failed:0,scored:0,mismatches:0});
export function costBreakdown(entries:Measurement[]) {
  const groups=new Map<string,ReturnType<typeof emptyMetrics>>();
  for(const {provider,model,summary:s} of entries){
    const key=priceKey(provider,model);
    const group=groups.get(key)??emptyMetrics(key);
    group.files+=s.files; group.calls+=s.requests;
    group.ms+=s.ms;group.failed+=s.failed;
    group.correct+=s.correct;group.total+=s.total;group.scored+=s.scored;
    group.mismatches+=s.countMismatch??0;
    group.unknown+=s.unpriced??(s.usd==null?s.files:0);
    group.usd+=s.knownUsd??s.usd??0;
    groups.set(key,group);
  }
  return [...groups.values()].sort((a,b)=>b.usd-a.usd);
}

export function modelMetrics(entries:Measurement[]){
  return costBreakdown(entries).map(g=>({...g,
    accuracy:g.total?g.correct/g.total:null,
    secondsPerFile:g.files?g.ms/1000/g.files:null,
    usdPerFile:g.files>g.unknown?g.usd/(g.files-g.unknown):null,
  }));
}

export function batchRemaining(limit:number,rows:TestResult[]) {
  let spent=0;
  for(const row of rows) {
    if (row.debit==null || !Number.isFinite(row.debit) || row.debit<0) return null;
    spent+=row.debit;
  }
  return Math.max(0,Number((limit-spent).toFixed(10)));
}
