import { useState } from 'react';
import type { Batch } from '../../contract/types';
import { Button, Card, Field, Input, Notice } from '../../ds';
import { useLocale } from '../../ds/locale';
import { evaluate, readEvaluation } from '../../lib/playgroundAccuracy';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';
import { invoiceAnswers } from '../../lib/playgroundCompare';

type Data=ReturnType<typeof readEvaluation>;
type Pair={expected?:Data;actual?:Data};

export function Differences({report}:{report:ReturnType<typeof evaluate>}){
  const {t}=useLocale();
  const groups={info:t('Document info','单据资料'),rows:t('Line items','明细行'),footer:t('Totals','合计')};
  return <div className="pg-stack">
    <strong className="pg-score">{report.correct}/{report.total} · {(100*report.correct/report.total).toFixed(1)}%</strong>
    <div className="ds-row">
      {Object.entries(report.counts).map(([key,s])=>s.total>0 && <span key={key}>{groups[key as keyof typeof groups]} {s.correct}/{s.total}</span>)}
    </div>
    <small>{t('Missing','缺失')} {report.missing} · {t('Different','值不同')} {report.differences.length-report.missing}</small>
    <div className="pg-list">{report.differences.map(d=><div className="pg-diff" key={d.path}>
      <strong>{d.path}</strong>
      <span>{t('Expected','标准值')} · {String(d.want)}</span>
      <span>{t('Extracted','提取值')} · {d.outcome==='missing'?t('Missing','缺失'):String(d.got)}</span>
    </div>)}</div>
  </div>;
}

export function Accuracy({batch}:{batch?:Batch}){
  const {t}=useLocale();
  const [pair,set]=useState<Pair>({});
  const [error,fail]=useState('');
  const {expected,actual}=pair;
  const report=expected && actual && evaluate(expected.values,actual.values);
  function read(key:keyof Pair,value:unknown){
    try {
      const data=readEvaluation(value);
      set(old=>({...old,[key]:data}));
      fail('');
    } catch {
      set(old=>({...old,[key]:undefined}));
      fail(t('Use valid transaction JSON up to 5 MB.','请使用有效的交易 JSON，最大 5 MB。'));
    }
  }
  const picker=(key:keyof Pair,label:string)=><Field label={label} hint={pair[key]?t('Transactions','交易笔数')+' · '+pair[key].count:undefined}>
    <Input type="file" accept=".json,application/json" onChange={async e=>{
      const file=e.target.files?.[0];
      if(!file) return;
      e.target.value='';
      fail('');
      try{
        if(file.size>5_000_000) throw new Error();
        read(key,JSON.parse(await file.text()));
      } catch {read(key,null);}
    }}/>
  </Field>;
  return <div className="pg-grid">
    <Card className="pg-stack">
      <h2>{t('Check extraction accuracy','检查提取准确率')}</h2>
      <p>{t('Compare verified answers and results locally. No upload, model call or saved history.','标准答案与提取结果只在本机比对，不上传、不调用模型、不写入历史。')}</p>
      {picker('expected',t('Verified answers JSON','已核实的标准答案 JSON'))}
      {picker('actual',t('Extracted JSON','提取结果 JSON'))}
      <small>{t('Use flat or grouped JSON, ordered arrays or a complete batch. Keep transactions and rows in the same order.','支持平铺、分组 JSON、有序数组或完整批次。交易和行的顺序须一致。')}</small>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="ds-row">
        {batch && <Button onClick={()=>read('actual',batch)}>{t('Use current result','使用本次结果')}</Button>}
        <Button onClick={()=>{
          fail('');
          const values={...invoiceAnswers,'[1].total_amount':120};
          Reflect.deleteProperty(values,'[1].po_no');
          set({expected:{values:invoiceAnswers,count:1},actual:{values,count:1}});
        }}>{t('Try two sample errors','试用两处错误的示例')}</Button>
        <Button variant="ghost" onClick={()=>{set({});fail('');}}>{t('Clear comparison','清空对比')}</Button>
      </div>
    </Card>
    <Card className="pg-stack">
      <h2>{t('Field accuracy','字段准确率')}</h2>
      <small>{t('Scores only supplied checks. Descriptions accept partial matches. Transaction counts are checked separately.','只评分标准答案中的字段和行数。描述允许部分匹配，交易笔数单独核对。')}</small>
      {report && expected && actual ? <>
        {actual.count!==expected.count && <Notice tone="warning">{t('Transaction count differs','交易笔数不符')} · {actual.count} / {expected.count}</Notice>}
        <Differences report={report}/>
        <Button onClick={()=>downloadJSON('accuracy.json',serializeJSON({...report,expectedCount:expected.count,actualCount:actual.count}))}>
          {t('Download report with values','下载含字段值的报告')}
        </Button>
      </> : <Notice>{t('Choose both JSON files or try the example.','选择两份 JSON 或试用示例。')}</Notice>}
    </Card>
  </div>;
}
