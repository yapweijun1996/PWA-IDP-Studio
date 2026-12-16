import { useMemo, useState } from 'react';
import { Button, Card, Checkbox, Disclosure, Dropzone, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { Batch } from '../../contract/types';
import type { ExtractionProfile } from '../../lib/agent/contract';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';
import { SUPPORTED } from '../../lib/pdf';
import { initialWorkflow, parseWorkflow, workflowResult, type Workflow } from '../../lib/workflow';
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
    review:t('Review the extraction. Every transaction must be eligible and all pages processed.','请核对结果。所有交易均须可导出，且所有页面均须处理完成。'),
    rows:t('At least one transaction has no rows.','至少一笔交易缺少明细行。'),
    type:t('ERP mapping requires purchase invoices only. Choose grouped or raw data for mixed files.','ERP 映射仅支持采购发票。混合文件请选择分组或原始数据。'),
    mapping:t('Check destination names and conversions.','请检查目标字段名和转换规则。'),
  };
  const shapes={grouped:t('Document, rows and totals','单据、明细与合计'),raw:t('Raw transaction data','原始交易数据'),mapped:t('ERP invoice mapping','ERP 发票映射')};
  const steps=[t('Extract','提取'),t('Validate','校验'),t('Transform','转换'),t('Output','输出')];
  const waiting=t('Waiting','等待中');
  const summaries=[
    batch ? batch.transactions.length+' '+t('transactions','笔交易') : profile?.name??t('Auto','自动'),
    !batch?waiting:reason==='review'||reason==='rows'?t('Blocked','未通过'):t('Passed','通过'),
    shapes[config.shape],
    output?.data?t('Ready for download','可下载'):waiting,
  ];
  async function restore(source:File) {
    try {
      if(source.size>1_000_000) throw new Error();
      const next=parseWorkflow(await source.text());
      set(next.workflow);apply(next.profile);select(0);warn(false);
    } catch { warn(true); }
  }
  const draft=batch?.transactions[0]?.data;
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
          <Button disabled={invalid} onClick={()=>downloadJSON('workflow.json',serializeJSON({version:1,profile:profile??null,...config}))}>{t('Save workflow','保存工作流')}</Button>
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
        <Field label={t('Output structure','输出结构')}><Select value={config.shape} onChange={e=>change({shape:e.target.value as Workflow['shape']})}>
          {Object.entries(shapes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </Select></Field>
        {config.shape==='mapped' && <>
          <small>{t('Preview fields from the first transaction. Only mapped fields are included. Rules apply to every invoice.','预览首笔交易的字段。仅输出已映射的字段，规则应用于所有发票。')}</small>
          <FieldMap draft={draft??{}} mapping={config.mapping} set={mapping=>change({mapping})}/>
        </>}
      </>}
      {step===3 && <>
        <small>{t('One local JSON array in transaction order. No ERP requests.','按交易顺序生成本地 JSON 数组，不会发送到 ERP。')}</small>
        {output?.data && <pre className="ds-json">{serializeJSON(output.data)}</pre>}
        <Button variant="primary" disabled={!output?.data} onClick={()=>output?.data && downloadJSON('transactions.json',serializeJSON(output.data))}>{t('Download transactions','下载交易数据')}</Button>
      </>}
      {step>0 && !busy && !batch && <Notice>{t('Run extraction in step 1 to preview your output.','请在第 1 步运行提取以预览输出。')}</Notice>}
      {reason && <Notice tone="warning">{message[reason]}</Notice>}
      {step<3 && <Button onClick={()=>select(step+1)}>{t('Next','下一步')} · {steps[step+1]}</Button>}
    </Card>
  </fieldset>;
}
