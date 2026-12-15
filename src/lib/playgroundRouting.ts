import type { ModelChoice } from './localApi';
import type { Answers } from './playgroundCompare';
import type { HistoryEntry, TestResult } from './playgroundReports';
import { DOCUMENT_TYPES, type DocumentType } from './types';

export function referenceType(reference?:Answers):DocumentType|undefined {
  const types=Object.entries(reference??{}).filter(([key])=>/^\[\d+\]\.document_type$/.test(key)).map(([,v])=>v);
  if (types.length && new Set(types).size>1) return 'unknown';
  return DOCUMENT_TYPES.find(t=>t===types[0]);
}

const headings:Partial<Record<DocumentType,string>>={
  purchase_invoice:'采购发票',sales_invoice:'销售发票',credit_note:'贷项通知单',quotation:'报价单',
  purchase_order:'采购订单',sales_order:'销售订单',delivery_order:'送货单',statement:'银行对账单',
};

export function textType(text:string):DocumentType|undefined {
  const title=text.slice(0,600).replace(/\s+/g,' ');
  const matches=DOCUMENT_TYPES.filter(t=>t!=='unknown' && (title.includes(headings[t]??'\0') || new RegExp('\\b'+t.replaceAll('_',' ')+'\\b','i').test(title)));
  return matches.length===1 ? matches[0] : undefined;
}

export interface TypeScore { type:DocumentType; files:number; correct:number; total:number }

export function typeScores(rows:TestResult[]) {
  const groups=new Map<DocumentType,TypeScore>();
  for (const row of rows) {
    const type=row.documentType;
    if (!type || type==='unknown' || row.failed || !row.total) continue;
    const group=groups.get(type)??{type,files:0,correct:0,total:0};
    group.files++;
    group.total+=row.total;
    if (!row.countMismatch) group.correct+=row.correct;
    groups.set(type,group);
  }
  return [...groups.values()];
}

// Models arrive in server price order. A tie or insufficient comparison data preserves that order.
export function chooseModel(models:ModelChoice[], history:HistoryEntry[], type?:DocumentType) {
  const scores=models.map(model=>{
    let correct=0,total=0,files=0;
    for (const entry of history) {
      if (entry.provider!==model.provider || entry.model!==model.model || !Array.isArray(entry.scores)) continue;
      for (const s of entry.scores) {
        if (s?.type!==type || !(s.total>0) || !(s.correct>=0 && s.correct<=s.total) || !(s.files>0)) continue;
        correct+=s.correct; total+=s.total; files+=s.files;
      }
    }
    return {model,files,correct,total};
  });
  const comparable=type && type!=='unknown' && scores.length>=2 && scores.every(s=>s.files>=2);
  if (comparable) scores.sort((a,b)=>b.correct/b.total-a.correct/a.total);
  const won=comparable && scores[0].correct/scores[0].total>scores[1].correct/scores[1].total;
  return {choice:scores[0]?.model, winner:won?scores[0]:undefined, type};
}
