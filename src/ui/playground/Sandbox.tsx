import { useEffect, useRef, useState } from 'react';
import { Button, Field, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { localRequest, localJSON, type Session, type localPayload } from '../../lib/localApi';
import type { Exchange } from '../../lib/playgroundApi';
import { Inspector } from './Inspector';

interface Props {
  session?:Session; payload?:ReturnType<typeof localPayload>; calls:Exchange[];
  send:()=>void; connect:()=>void; ready:boolean;
}

export function Sandbox({session,payload,calls,send,connect,ready}:Props) {
  const {t}=useLocale();
  const [endpoint,pick]=useState('health');
  const [reply,show]=useState('');
  const [pending,wait]=useState(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[session]);
  async function get() {
    if(!session || pending || !['health','capabilities'].includes(endpoint)) return;
    const ctrl=new AbortController();
    controller.current=ctrl;
    wait(true);show('');
    try {
      const data=await localRequest(session,endpoint,{signal:ctrl.signal});
      if(!ctrl.signal.aborted) show('HTTP 200\n'+localJSON(data,session));
    } catch(error) {
      if(!ctrl.signal.aborted) show(error instanceof Error && /^\d{3}$/.test(error.message)?'HTTP '+error.message:t('Connection failed','连接失败'));
    } finally {wait(false);}
  }
  const post=endpoint==='extract';
  return <div className="pg-stack">
    <strong>{t('API sandbox','API 调试台')}</strong>
    {session ? <>
      <Field label={t('Endpoint','接口')}><Select disabled={pending} value={endpoint} onChange={e=>{pick(e.target.value);show('');}}>
        <option value="health">GET /v1/health</option>
        <option value="capabilities">GET /v1/capabilities</option>
        <option value="extract">POST /v1/extract</option>
      </Select></Field>
      <small>http://127.0.0.1:{session.port}/v1/{endpoint}</small>
      {post ? <>
        <small>{t('Uses the current file, fields, page grouping and model settings. Sending starts a billable job and polls its result.','使用当前文件、字段、分组与模型设置。发送将启动可能计费的任务，并轮询结果。')}</small>
        {payload ? <pre className="ds-json">{localJSON(payload,session)}</pre> : <Notice>{t('Choose a document first.','请先选择单据。')}</Notice>}
        <Button variant="primary" disabled={!ready || !payload} onClick={send}>{t('Send extraction request','发送提取请求')}</Button>
      </> : <>
        <Button disabled={pending} onClick={()=>void get()}>{t('Send GET request','发送 GET 请求')}</Button>
        {reply && <pre className="ds-json" aria-live="polite">{reply}</pre>}
      </>}
    </> : <Button onClick={connect}>{t('Connect to local API','连接本机 API')}</Button>}
    {!!calls.length && <Inspector key={calls.length} calls={calls}/>}
  </div>;
}
