import { useState } from 'react';
import { Button, Field, Select, TextArea } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { localPayload, ModelChoice } from '../../lib/localApi';
import { parseRequest, requestBody, type RequestSettings } from '../../lib/playgroundRequest';

export interface EditorProps {
  payload:ReturnType<typeof localPayload>;
  models:ModelChoice[];
  pages:number;
  apply:(request:RequestSettings)=>void;
  generate:()=>void;
  favorite:()=>void;
  send:()=>void;
  ready:boolean;
}

export function RequestEditor({payload,models,pages,apply,send,ready,favorite,generate}:EditorProps) {
  const {t}=useLocale();
  const initial=requestBody(payload);
  const source=payload.routing['X-Provider'];
  const [provider,choose]=useState(source);
  const [body,edit]=useState(initial);
  const model=models.find(m=>m.provider===provider)!;
  const parsed=parseRequest(body,model,pages);
  const dirty=initial!==body || source!==provider;
  const error=typeof parsed==='string' ? {
    json:t('Check JSON syntax.','请检查 JSON 格式。'),
    fields:t('Use mode auto or targeted and retries 0–2. Optional keys are budget_usd, layout and profile.','mode 仅支持 auto 或 targeted，retries 为 0–2。可选键为 budget_usd、layout 和 profile。'),
    budget:t('Enter a positive budget covering one call or omit budget_usd.','预算须能覆盖一次调用，或移除 budget_usd。'),
    profile:t('Targeted requires a valid profile. Remove profile for auto.','targeted 需要有效的 profile，auto 请移除 profile。'),
    layout:t('Check page numbers and ascending integer cuts from 1 to 99.','请检查页码和分隔线，分隔值须为 1 至 99 的递增整数。'),
  }[parsed] : undefined;
  return <>
    <strong>{payload.file.name} · {payload.file.type} · {payload.file.size} B</strong>
    <Field label="X-Provider / X-Model"><Select value={provider} onChange={e=>choose(e.target.value)}>
      {models.map(m=><option key={m.provider} value={m.provider}>{m.provider} · {m.model}</option>)}
    </Select></Field>
    <small>Authorization · Bearer •••• · {t('New idempotency key per send','每次发送生成新的幂等键')}</small>
    <Field label={t('Request body','请求正文')} error={error}
      hint={t('JSON fields become multipart/form-data with the selected file. Apply changes to update the single-file settings.','JSON 字段与文件一起以 multipart/form-data 发送。应用后同步更新单文件设置。')}>
      <TextArea className="pg-body" rows={9} spellCheck={false} value={body} onChange={e=>edit(e.target.value)}/>
    </Field>
    <div className="ds-row">
      <Button size="sm" disabled={parsed==='json'} onClick={()=>edit(JSON.stringify(JSON.parse(body),null,2))}>{t('Format JSON','格式化 JSON')}</Button>
      <Button size="sm" disabled={!dirty} onClick={()=>{edit(initial);choose(source);}}>{t('Reset request','重置请求')}</Button>
      {!dirty && <Button size="sm" disabled={!!error} onClick={generate}>{t('Generate code','生成代码')}</Button>}
      {!dirty && <Button size="sm" disabled={!!error} onClick={favorite}>{t('Save favorite','收藏请求')}</Button>}
      {dirty && <Button size="sm" disabled={!!error} onClick={()=>{if(typeof parsed!=='string'){apply(parsed);edit(initial);choose(source);}}}>{t('Apply changes','应用修改')}</Button>}
    </div>
    <small>{t('Sending starts a potentially billable job and polls its result.','发送将启动可能计费的任务，并轮询结果。')}</small>
    <Button variant="primary" disabled={!ready || dirty || !!error} onClick={send}>{t('Send extraction request','发送提取请求')}</Button>
  </>;
}
