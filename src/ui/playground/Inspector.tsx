import { detectedSchema, discoverTables } from '../../lib/playgroundSchema';
import { ErpPreview } from './ErpPreview';
import type { Mapping } from '../../lib/erpMapping';
import { useState } from 'react';
import { displayName } from '../labels';
import { Button, DataTable, Field, Notice, Segmented, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { Batch } from '../../contract/types';
import { exportEligibleTransactions, validateBatch } from '../../contract/validate';
import { downloadJSON, groupedJSONValue, serializeJSON } from '../../lib/jsonExport';
import type { ExtractionProfile } from '../../lib/agent/contract';
import type { Exchange } from '../../lib/playgroundApi';
import type { Part } from '../../lib/playgroundPages';

export function Inspector({calls}: {calls:Exchange[]}) {
  const {t} = useLocale();
  const [index, select] = useState(-1);
  const [pane, show] = useState(calls.at(-1)?.api==='Local REST'?'response':'raw');
  const current = calls[index] ? index : calls.length - 1;
  const call = calls[current];
  if (!call) return <Notice>{t('Run extraction or OCR to inspect model calls.','运行提取或 OCR 后，可在此检查模型调用。')}</Notice>;
  return <div className="pg-stack">
    <Field label={t('Model call','模型调用')}><Select value={current} onChange={e => select(Number(e.target.value))}>
      {calls.map((c,i) => <option key={i} value={i}>{i+1} · {c.operation} · {c.model} {c.status && ' · HTTP ' + c.status}</option>)}
    </Select></Field>
    <Segmented label="API" value={pane} onChange={show} options={[
      ...(call.api==='Local REST'?[]:[{value:'raw', label:t('Raw AI output','AI 原始输出')}]),{value:'request',label:t('Request','请求')},{value:'response',label:t('Response','响应')},
    ]}/>
    <small>{call.api}{call.elapsedMs!=null && ' · '+call.elapsedMs+' ms'} · {t('Last 30 calls in memory. Text may contain document data. Images and credentials are omitted.','仅在内存中保留最近 30 次调用。文本可能包含单据资料，图片和密钥已隐藏。')}</small>
    <pre className="ds-json">{(pane === 'raw' ? call.raw : pane === 'request' ? call.request : call.response) || t('No text returned. Check Response.','未返回文字，请检查响应。')}</pre>
  </div>;
}

export function Results({batch,profile,parts,jump,mapping,edit}: {edit:(value:ExtractionProfile)=>void;mapping?:Mapping;batch:Batch;profile?:ExtractionProfile;parts:Part[];jump:(page:number)=>void}) {
  const {t} = useLocale();
  const [id, select] = useState(batch.transactions[0]?.transaction_id);
  const [view, show] = useState('grouped');
  const tx = batch.transactions.find(v=>v.transaction_id === id);
  const doc = batch.documents.find(d=>d.document_id===tx?.document_id);
  const schema=!profile && tx ? detectedSchema(batch,id,t('Detected template','识别出的模板')) : undefined;
  const issues = batch.issues.filter(i=>i.status === 'open');
  const eligible = validateBatch(batch).ok && exportEligibleTransactions(batch).includes(id);
  const grouped = tx && groupedJSONValue(batch,id,profile);
  const tables=discoverTables(grouped?.rows??[]);
  const json = tx ? serializeJSON(view === 'data' ? tx.data : grouped) : '';
  const source = (n:number) => {
    const p = parts[n-1];
    return p.original + (p.count > 1 ? '.' + p.part : '');
  };
  return <div className="pg-stack">
    <strong>{t('Documents','单据')} {batch.documents.length} · {t('Transactions','交易')} {batch.transactions.length}</strong>
    {tx && doc && <>
      <Field label={t('Transaction','交易')}><Select value={id} onChange={e=>{
        const next = e.target.value;
        select(next);
        const d = batch.documents.find(v=>v.transaction_ids.includes(next));
        if (d?.page_refs[0]) jump(parts[d.page_refs[0].page_number-1].original);
      }}>
        {batch.transactions.map((v,i)=><option key={v.transaction_id} value={v.transaction_id}>{i+1} · {v.transaction_type} · {v.business_key ?? v.status}</option>)}
      </Select></Field>
      <div className="ds-row">{t('Source page / part','原件页码 / 分区')}
        {doc.page_refs.map(p=><Button size="sm" key={p.page_number} onClick={()=>jump(parts[p.page_number-1].original)}>{source(p.page_number)}</Button>)}
      </div>
    </>}
    {schema && <div className="pg-example pg-stack">
      <strong>{t('Detected schema','识别出的结构')}</strong>
      <span>{t('Document info','单据资料')} {schema.info} · {t('Line columns','明细列')} {schema.rows} · {t('Totals','合计')} {schema.totals}</span>
      {tables.map(table=><small key={table.name}>{table.name || t('Line items','明细行')} · {table.rows.length} {t('rows','行')} · {table.columns.join(', ')}</small>)}
      {!!schema.omitted.length && <Notice tone="warning">{t('Skipped duplicate, invalid or excess fields','重复、无效或超过上限的字段已略过')} · {schema.omitted.join(', ')}</Notice>}
      <Button disabled={!(schema.info+schema.rows+schema.totals)} onClick={()=>edit(schema.draft)}>{t('Edit detected schema','编辑识别出的结构')}</Button>
      <small>{t('Combines transactions of this type. No additional model call.','合并同类型交易的字段，无需再次调用模型。')}</small>
    </div>}
    <Segmented label={t('Results','提取结果')} value={view} onChange={show} options={[
      {value:'records',label:t('Data','数据')}, {value:'grouped', label:t('Grouped JSON','分组 JSON')}, {value:'data',label:t('Flat JSON','平铺 JSON')},
      {value:'erp',label:'ERP',disabled:!tx},
      {value:'issues',label:t('Validation','校验')+' · '+issues.length},
    ]}/>
    {view==='erp' && tx ?
      <ErpPreview eligible={eligible && tx.transaction_type==='purchase_invoice'} defaults={mapping} draft={{...tx.data,external_id:batch.batch.batch_id+'/'+id}}/>
      : view === 'issues' || !tx ? <>
      {!issues.length && <Notice>{tx ? t('No open issues.','没有待处理的问题。') : t('No data extracted.','未提取到数据。')}</Notice>}
      {issues.map(i=><Notice key={i.issue_id} tone={i.severity==='blocking'?'error':i.severity==='info'?'info':'warning'}>
        <strong>{i.rule_code}</strong> · {i.target_id} · {i.message}
      </Notice>)}
    </> : <>
      {!eligible && <Notice tone="warning">{t('Review validation issues before exporting.','请先检查校验问题，再导出。')}</Notice>}
      <Button disabled={!eligible} onClick={()=>downloadJSON(id+'.json',json)}>{t('Download JSON','下载 JSON')}</Button>
       {view === 'records' && grouped ? <Records tables={tables} value={grouped} profile={profile}/> : <pre className="ds-json">{json}</pre>}
    </>}
  </div>;
}

function Records({value,profile,tables}: {tables:ReturnType<typeof discoverTables>;value:ReturnType<typeof groupedJSONValue>;profile?:ExtractionProfile}) {
  const {t,zh} = useLocale();
  const label = (key:string) => [...(profile?.fields??[]),...(profile?.rowFields??[])].find(f=>f.key===key)?.label ?? displayName(key,zh);
  const show = (v:unknown) => v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  const fields = (group:Record<string,unknown>,title:string) => Object.keys(group).length>0 && <section>
    <h3>{title}</h3><dl className="pg-data">{Object.entries(group).map(([k,v])=><div key={k}><dt>{label(k)}</dt><dd>{show(v)}</dd></div>)}</dl>
  </section>;
  return <div className="pg-stack">
    {fields(value.document,t('Document info','单据资料'))}
    {tables.map(({name,rows,columns})=><section key={name}>
      <h3>{name || t('Line items','明细行')} · {rows.length}</h3>
      <DataTable caption={name || t('Line items','明细行')} stackOnPhone density="compact" rows={rows} rowKey={r=>String(r.i)}
      columns={columns.map(k=>({key:k,label:label(k),render:(r:typeof rows[number])=>show(r.cells[k])}))}/></section>)}
    {fields(value.footer,t('Totals','合计'))}
  </div>;
}
