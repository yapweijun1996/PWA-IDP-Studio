import type { Batch } from '../contract/types';
import type { EvalUsage } from './eval/run';
import { sameValue } from './eval/score';
import type { ProviderId } from './types';

export interface Trial {
  provider: ProviderId;
  model: string;
  ms: number;
  usage: EvalUsage;
  batch?: Batch;
  retries?: number;
  debit?: number|null;
  usd?: number|null;
  error?: 'budget'|'region'|'pages'|'missing-lines'|'extraction';
}
export type Answers = Record<string, string | number | boolean>;

// A flat transaction, grouped export, or an ordered list of transactions. Array sizes are checks too.
export function flatten(value: unknown): Answers {
  const out: Answers = Object.create(null);
  function visit(path: string, v: unknown) {
    if (Array.isArray(v)) {
      out[path+'.length'] = v.length;
      v.forEach((cell,i)=>visit(path+'['+i+']',cell));
    } else if (v && typeof v === 'object') {
      for (const [key,cell] of Object.entries(v)) {
        const suffix = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? '.'+key : '['+JSON.stringify(key)+']';
        visit(path+suffix, cell);
      }
    } else if (typeof v==='string' || typeof v==='boolean' || typeof v==='number') out[path]=v;
  }
  const docs = Array.isArray(value) ? value : [value];
  if (!docs.length) throw new Error('No transactions');
  docs.forEach((doc,i)=>{
    if (!doc || typeof doc!=='object' || Array.isArray(doc)) throw new Error('Invalid transaction');
    const record = doc.document && Array.isArray(doc.rows) && doc.footer
      ? {...doc.document, ...doc.footer, line_items:doc.rows,document_type:doc.document_type} : doc;
    visit('['+(i+1)+']',record);
  });
  if (!Object.keys(out).length) throw new Error('Empty reference');
  return out;
}
export function valuesOf(run:Trial) {
  if (!run.batch?.transactions.length) return {};
  const types = new Map(run.batch.documents.map(doc=>[doc.document_id,doc.document_type]));
  return flatten(run.batch.transactions.map(tx=>({
    document_type: types.get(tx.document_id) ?? tx.transaction_type,
    line_items: [],
    ...tx.data,
  })));
}
export function equivalent(path:string, a:unknown, b:unknown) {
  return a != null && b != null && sameValue(path.split('.').at(-1)!,a,b);
}
export function scoreAnswers(reference:Answers, data:Answers) {
  const keys = Object.keys(reference);
  return { correct:keys.filter(k=>equivalent(k,reference[k],data[k])).length,total:keys.length };
}

// This is the printed PDF, independent of the deliberately incorrect demo extraction.
export const sampleInvoice = {
  invoice_no:'INV-1048', invoice_date:'2026-10-26', po_no:'PO-2084',
  supplier_name:'Northline Supply', currency:'SGD', total_amount:'100.00',
  line_items:[
    {description:'Desk lamp',quantity:2,unit_price:'40.00',amount:'80.00'},
    {description:'Cable tray',quantity:1,unit_price:'20.00',amount:'20.00'},
  ],
};
export const invoiceAnswers=flatten(sampleInvoice);
