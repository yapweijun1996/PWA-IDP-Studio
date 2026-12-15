import { DOCUMENT_TYPES, type DocumentType } from '../../lib/types';
import { displayName } from '../labels';
import type { chooseModel } from '../../lib/playgroundRouting';
import { useState } from 'react';
import { Button, Card, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { localRequest, type Capabilities, type Connection, type LocalOptions } from '../../lib/localApi';

export function LocalLogin({connect}:Connection) {
  const {t}=useLocale();
  const [port,setPort]=useState('8787');
  const [token,setToken]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState(false);
  return <Card className="pg-stack">
    <strong>{t('Connect to the local server','连接本机服务')}</strong>
    <small>{t('Use Docker on port 8788 or npm run server on 8787. Use IDP_API_KEY from .env. This tab shares the connection with Backend jobs until disconnect or reload.','Docker 使用端口 8788，npm run server 使用 8787。使用 .env 中的 IDP_API_KEY。本标签页与后台任务共享连接，断开或刷新后清除。')}</small>
    <form className="ds-row job-login" onSubmit={async e=>{
      e.preventDefault();setBusy(true);fail(false);
      const session={token:token.trim(),port:Number(port)};
      try {await localRequest(session,'capabilities');setToken('');connect(session);}
      catch {fail(true);} finally {setBusy(false);}
    }}>
      <Field label={t('Local API key','本机 API 密钥')}><Input type="password" autoComplete="off" required value={token} onChange={e=>setToken(e.target.value)}/></Field>
      <Field label={t('Port','端口')}><Input type="number" min={1} max={65535} required value={port} onChange={e=>setPort(e.target.value)}/></Field>
      <Button variant="primary" type="submit" disabled={!token.trim()||busy}>{t('Connect','连接')}</Button>
    </form>
    {error && <Notice tone="error">{t('Check server, port and local API key.','请检查本机服务、端口及 API 密钥。')}</Notice>}
  </Card>;
}

export function ServerControls({caps,options,change,disabled,disconnect,route,hint,setHint,batch}:{
  route:ReturnType<typeof chooseModel>; hint?:DocumentType; setHint:(type?:DocumentType)=>void; batch:boolean;
  caps?:Capabilities;options:LocalOptions;change:(next:LocalOptions)=>void;disabled:boolean;disconnect:()=>void;
}) {
  const {t,zh}=useLocale();
  const automatic=options.selection==='auto';
  const selected=automatic ? route.choice : caps?.models.find(m=>m.provider===options.selection);
  return <Card className="pg-stack">
    <div className="ds-row">
      <Field label={t('Server model','后台模型')}><Select disabled={disabled} value={options.selection} onChange={e=>change({...options,selection:e.target.value as LocalOptions['selection']})}>
        <option value="auto">{t('Auto · accuracy first','自动 · 准确率优先')}</option>
        {caps?.models.map(m=><option key={m.provider} value={m.provider}>{m.provider} · {m.model}</option>)}
      </Select></Field>
      {automatic && <Field label={t('Document type hint','单据类型提示')}><Select disabled={disabled} value={hint??''} onChange={e=>setHint(e.target.value as DocumentType || undefined)}>
        <option value="">{t('Detect when available','可识别时自动判断')}</option>
        {DOCUMENT_TYPES.filter(d=>d!=='unknown').map(d=><option key={d} value={d}>{displayName(d,zh)}</option>)}
      </Select></Field>}
      <Field label={t('Retries per job','每任务重试')}><Select disabled={disabled} value={options.retries} onChange={e=>change({...options,retries:Number(e.target.value)})}>
        {[0,1,2].map(n=><option key={n}>{n}</option>)}
      </Select></Field>
      <Field label={t('USD per file per model','每文件每模型预算（美元）')}><Input type="number" step="any" min="0" placeholder={String(caps?.jobBudget??t('Optional','可选'))} disabled={disabled} value={options.budget} onChange={e=>change({...options,budget:e.target.value})}/></Field>
      <Button size="sm" disabled={disabled} onClick={disconnect}>{t('Disconnect','断开连接')}</Button>
    </div>
    {automatic && <small>
      {!batch && route.type && <strong>{displayName(route.type,zh)} · {selected?.model} · </strong>}
      {!batch && route.winner ? t('Best reference score','历史评分最高')+' '+route.winner.correct+'/'+route.winner.total :
        t('Auto uses scores for this type when each model has at least two scored files. Otherwise the lowest call reserve wins.','同类单据每个模型至少有两份评分后，优先选择准确率最高的模型。样本不足或平分时按调用预留额选择。')}
      {batch && t(' Check each file’s model before running.','运行前请核对每份文件的模型。')}
    </small>}
    <small>{t('The server stores job results.','后台会保存任务结果。')}</small>
    <small>{t('Before each call the server reserves up to','调用前按项目价格预留最多')} {selected?.reserve==null?'—':'$'+selected.reserve.toFixed(6)} · {t('Estimates use project rates. Actual billing may differ.','按项目价格估算，实际账单可能有差异。')}
    {caps?.jobBudget && ' · '+t('Server limit','后台上限')+' $'+caps.jobBudget}</small>
    {caps && !selected && <Notice tone="warning">{t('Configure OpenAI or Anthropic on the server.','请在后台配置 OpenAI 或 Anthropic。')}</Notice>}
  </Card>;
}
