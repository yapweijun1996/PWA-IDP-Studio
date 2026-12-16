import { useMemo, useState } from 'react';
import { Button, Card, Checkbox, Disclosure, Dropzone, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { Batch } from '../../contract/types';
import type { ExtractionProfile } from '../../lib/agent/contract';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';
import { SUPPORTED } from '../../lib/pdf';
import { initialWorkflow, parseWorkflow, workflowResult, type Workflow } from '../../lib/workflow';
import { Canvas } from './Canvas';
import { toGraph, validGraph } from '../../lib/workflow';
import { Branches } from './Branches';
import { FieldMap } from './FieldMap';

export function WorkflowBuilder({batch,file,profile,ready,busy,open,edit,run,apply,invalid}:{
  batch?:Batch; file?:File; profile?:ExtractionProfile; ready:boolean; busy:boolean; invalid:boolean;
  open:(file:File)=>void; edit:(results:boolean)=>void; run:()=>void; apply:(p?:ExtractionProfile)=>void;
}) {
  const {t}=useLocale();
  const [config,set]=useState(initialWorkflow);
  const [step,select]=useState(0);
  const [error,warn]=useState(false);
  const change=(patch:Partial<Workflow>)=>set({...config,...patch});
  const output=useMemo(()=>batch && workflowResult(batch,config,profile),[batch,config,profile]);
  const reason=output?.error;
  const message={
    graph:t('Check the connections in Transform.','请检查转换步骤的连线。'),
    review:t('Review the extraction. Every transaction must be eligible and all pages processed.','请核对结果。所有交易均须可导出，且所有页面均须处理完成。'),
    rows:t('At least one transaction has no rows.','至少一笔交易缺少明细行。'),
    type:t('Map only purchase invoices. Route other transactions to grouped or raw data.','ERP 映射仅支持采购发票。其他交易请使用分组或原始数据。'),
    hold:t('A matched branch has placed this file on hold.','有分支要求暂停此文件的输出。'),
    mapping:t('Check destination names and conversions.','请检查目标字段名和转换规则。'),
  };
  const shapes={grouped:t('Document, rows and totals','单据、明细与合计'),raw:t('Raw transaction data','原始交易数据'),mapped:t('ERP invoice mapping','ERP 发票映射')};
  const actions={...shapes,hold:t('Hold for review','暂停并复核')};
  const hits=output?.routes && config.branches.map((_,i)=>output.routes!.filter(r=>r.index===i).length);
  const steps=[t('Extract','提取'),t('Validate','校验'),t('Transform','转换'),t('Output','输出')];
  const waiting=t('Waiting','等待中');
  const summaries=[
    batch ? batch.transactions.length+' '+t('transactions','笔交易') : profile?.name??t('Auto','自动'),
    !batch?waiting:reason==='review'||reason==='rows'?t('Blocked','未通过'):t('Passed','通过'),
    config.graph?t('Canvas','画布')+' · '+config.graph.nodes.length:config.branches.length?config.branches.length+' '+t('branches','个分支'):shapes[config.shape],
    output?.data?t('Ready for download','可下载'):waiting,
  ];
  async function restore(source:File) {
    try {
      if(source.size>1_000_000) throw new Error();
      const next=parseWorkflow(await source.text());
      set(next.workflow);apply(next.profile);select(0);warn(false);
    } catch { warn(true); }
  }
  const firstMapped=output?.routes?.findIndex(r=>r.action==='mapped')??-1;
  const draft=batch?.transactions[Math.max(0,firstMapped)]?.data;
  return <fieldset className="pg-flow" disabled={busy}>
    <Card className="pg-stack">
      <h2>{t('Workflow Builder','工作流设计器')}</h2>
      <ol>{steps.map((label,i)=><li key={i}>
        <Button aria-current={step===i?'step':undefined} onClick={()=>select(i)}>
          <strong>{i+1}</strong><span>{label}<small>{summaries[i]}</small></span>
        </Button>
      </li>)}</ol>
      <Disclosure label={t('Reuse workflow','复用工作流')}>
        <div className="pg-stack">
          <small>{t('Includes the template and mapping. Choose a file and model separately. Import clears the current result.','包含模板和映射。文件与模型另选，导入会清除当前结果。')}</small>
          <Button disabled={invalid || !!config.graph && !validGraph(config.graph)} onClick={()=>downloadJSON('workflow.json',serializeJSON({version:config.graph?3:2,profile:profile??null,...config}))}>{t('Save workflow','保存工作流')}</Button>
          <Field label={t('Import workflow','导入工作流')}><Input type="file" accept=".json" onChange={e=>{
            const source=e.target.files?.[0];e.target.value='';if(source)void restore(source);
          }}/></Field>
          {error && <Notice tone="error">{t('Check workflow.json and its field names.','请检查 workflow.json 和字段名。')}</Notice>}
        </div>
      </Disclosure>
    </Card>
    <Card className="pg-stack pg-controls">
      <h2>{steps[step]}</h2>
      {step===0 && <>
        <strong>{profile?.name??t('Automatic field detection','自动识别字段')}</strong>
        {file && <span>{file.name}</span>}
        <Dropzone hint={t('PDF, PNG, JPG or WebP','PDF、PNG、JPG 或 WebP')} label={file?t('Replace document','更换单据'):t('Choose workflow document','选择工作流单据')} accept={SUPPORTED.join(',')} onFiles={files=>open(files[0])}/>
        <Button onClick={()=>edit(false)}>{t('Edit fields and page groups','编辑字段及分页')}</Button>
        {invalid && <Notice tone="warning">{t('Check the selected template.','请检查所选模板。')}</Notice>}
        <Button variant="primary" disabled={!ready} onClick={()=>{select(1);run();}}>{t('Run workflow','运行工作流')}</Button>
      </>}
      {step===1 && <>
        <p>{t('All transactions must pass the standard export checks. Add stricter checks if needed.','每笔交易均须通过标准导出校验。可选用更严格的条件。')}</p>
        <Checkbox label={t('Require line items on every transaction','每笔交易必须包含明细')} checked={config.requireRows} onChange={e=>change({requireRows:e.target.checked})}/>
        <Checkbox label={t('Block all open issues including warnings','有未解决的问题或警告时阻止导出')} checked={config.requireClean} onChange={e=>change({requireClean:e.target.checked})}/>
        {batch && <Button onClick={()=>edit(true)}>{t('Inspect transactions','查看交易')}</Button>}
      </>}
      {step===2 && <>
        <Button onClick={()=>change({graph:config.graph?undefined:toGraph(config)})}>
          {config.graph?t('Discard canvas and return to rules','放弃画布并返回规则'):t('Open workflow canvas','打开工作流画布')}
        </Button>
        {config.graph?<Canvas graph={config.graph} set={graph=>change({graph})} actions={actions}/>:<>
        <Branches actions={actions} rules={config.branches} hits={hits} set={branches=>change({branches})}/>
        <Field label={config.branches.length?t('Otherwise','其他情况'):t('Output structure','输出结构')}><Select value={config.shape} onChange={e=>change({shape:e.target.value as Workflow['shape']})}>
          {Object.entries(shapes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </Select></Field>
        </>}
        {(config.graph?[config.graph.start,...config.graph.nodes.flatMap(n=>[n.yes,n.no])].includes('mapped'):config.shape==='mapped'||config.branches.some(rule=>rule.then==='mapped')) && <>
          <small>{t('Only selected fields are exported for invoices routed to ERP mapping.','分配到 ERP 映射的发票仅输出已选字段。')}</small>
          <FieldMap draft={draft??{}} mapping={config.mapping} set={mapping=>change({mapping})}/>
        </>}
      </>}
      {step===3 && <>
        <small>{t('One local JSON array in transaction order. No ERP requests.','按交易顺序生成本地 JSON 数组，不会发送到 ERP。')}</small>
        {(!!config.graph || !!config.branches.length) && output?.routes && <div className="pg-list pg-stack">
          {output.routes.map((r,i)=><small key={i}>#{i+1} · {r.trace?r.trace.join(' → '):r.index<0?t('Otherwise','其他情况'):t('Branch','分支')+' '+(r.index+1)} → {actions[r.action]}</small>)}
        </div>}
        {output?.data && <pre className="ds-json">{serializeJSON(output.data)}</pre>}
        <Button variant="primary" disabled={!output?.data} onClick={()=>output?.data && downloadJSON('transactions.json',serializeJSON(output.data))}>{t('Download transactions','下载交易数据')}</Button>
      </>}
      {step>0 && !busy && !batch && <Notice>{t('Run extraction in step 1 to preview your output.','请在第 1 步运行提取以预览输出。')}</Notice>}
      {reason && <Notice tone="warning">{message[reason]}</Notice>}
      {step<3 && <Button onClick={()=>select(step+1)}>{t('Next','下一步')} · {steps[step+1]}</Button>}
    </Card>
  </fieldset>;
}
