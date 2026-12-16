import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { localRequest, localJSON, type Session, type localPayload } from '../../lib/localApi';
import type { Exchange } from '../../lib/playgroundApi';
import { RequestEditor, type EditorProps } from './RequestEditor';
import type { ExtractionProfile } from '../../lib/agent/contract';
import { readLibrary, updateLibrary, recipeFor, restorePost, type Shelf, type Entry, type Endpoint } from '../../lib/requestLibrary';
import { RequestShelf } from './RequestShelf';
import { Inspector } from './Inspector';

interface Props extends Pick<EditorProps,'models'|'pages'|'apply'> {
  profiles:ExtractionProfile[]; session?:Session; payload?:ReturnType<typeof localPayload>; calls:Exchange[];
  generate:(endpoint:Endpoint)=>void;replay:EditorProps['apply'];send:()=>void; connect:()=>void; ready:boolean;
}

export function Sandbox({session,payload,calls,send,connect,ready,models,pages,apply,replay,profiles,generate}:Props) {
  const {t}=useLocale();
  const [endpoint,pick]=useState<Endpoint>('health');
  const [job,setJob]=useState('');
  const lookup=endpoint==='jobs';
  const validId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(job);
  const path=lookup ? 'jobs/'+(validId?job:'{id}') : endpoint;
  const [reply,show]=useState('');
  const [pending,wait]=useState(false);
  const [library,setLibrary]=useState(()=>{try{return readLibrary();}catch{return undefined;}});
  const [message,notify]=useState('');
  const [revision,bump]=useState(0);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[session]);
  function write(shelf:Shelf,change:Entry['recipe']|string) {
    try {
      setLibrary(updateLibrary(shelf,change));
      if(shelf==='favorites' && typeof change!=='string') notify(t('Favorite saved.','已收藏。'));
    } catch {notify(t('Could not save. Check browser storage or remove a favorite.','无法保存，请检查浏览器存储或移除一个收藏。'));}
  }
  async function remember(shelf:Shelf) {
    notify('');
    try {write(shelf,await recipeFor(endpoint,payload));}
    catch {notify(t('Could not save these settings.','无法保存这些设置。'));}
  }
  async function restore({recipe}:Entry) {
    if(pending) return;
    notify('');
    if(recipe.endpoint==='extract'){
      if(!payload) return notify(t('Choose a document first.','请先选择单据。'));
      wait(true);
      try {
        const draft=await restorePost(recipe,models,profiles,pages);
        if(draft==='model') return notify(t('The saved model is unavailable on this server.','此后台未配置原模型。'));
        if(draft==='template') return notify(t('Select the original template version before loading.','请先选择原模板版本。'));
        if(draft==='settings') return notify(t('Check the file page count and budget.','请检查文件页数和预算。'));
        replay(draft);bump(n=>n+1);
      } catch {return notify(t('Cannot restore this request.','无法恢复此请求。'));}
      finally {wait(false);}
    }
    setJob('');show('');pick(recipe.endpoint);
    notify(recipe.endpoint==='jobs'?t('Enter a job ID to continue.','请填写任务编号。'):t('Settings loaded. Review before sending.','已载入参数，请核对后发送。'));
  }
  async function get() {
    if(!session || pending || !(lookup ? validId : ['health','capabilities'].includes(endpoint))) return;
    const ctrl=new AbortController();
    controller.current=ctrl;
    const start=performance.now();
    wait(true);show('');void remember('recent');
    try {
      const data=await localRequest(session,path,{signal:ctrl.signal});
      if(!ctrl.signal.aborted) show('HTTP 200 · '+Math.round(performance.now()-start)+' ms\n'+localJSON(data,session));
    } catch(error) {
      if(!ctrl.signal.aborted) show(error instanceof Error && /^\d{3}$/.test(error.message)?'HTTP '+error.message:t('Connection failed','连接失败'));
    } finally {wait(false);}
  }
  const post=endpoint==='extract';
  return <div className="pg-stack">
    <strong>{t('API sandbox','API 调试台')}</strong>
    {session ? <>
      {library ? <RequestShelf library={library} restore={entry=>void restore(entry)} remove={write} disabled={pending}/> :
        <Notice tone="warning">{t('Request history unavailable.','无法读取请求记录。')}</Notice>}
      {message && <Notice>{message}</Notice>}
      <Field label={t('Endpoint','接口')}><Select disabled={pending} value={endpoint} onChange={e=>{pick(e.target.value as Endpoint);show('');notify('');}}>
        <option value="health">GET /v1/health</option>
        <option value="capabilities">GET /v1/capabilities</option>
        <option value="jobs">GET /v1/jobs/{'{id}'}</option>
        <option value="extract">POST /v1/extract</option>
      </Select></Field>
      {lookup && <Field label={t('Job ID','任务编号')} hint={t('Use the job_id returned by POST /v1/extract.','填写 POST /v1/extract 返回的 job_id。')}>
        <Input value={job} disabled={pending} autoComplete="off" onChange={e=>{setJob(e.target.value.trim().toLowerCase());show('');}}/>
      </Field>}
      <small>http://127.0.0.1:{session.port}/v1/{path}</small>
      {post ? (payload ? <RequestEditor key={revision+JSON.stringify(payload)} {...{payload,models,pages,apply}} ready={ready && !pending}
        generate={()=>generate('extract')} favorite={()=>void remember('favorites')} send={()=>{void remember('recent');send();}}/> :
        <Notice>{t('Choose a document first.','请先选择单据。')}</Notice>) : <>
        <div className="ds-row"><Button size="sm" onClick={()=>generate(endpoint)} disabled={pending}>{t('Generate code','生成代码')}</Button>
        <Button size="sm" onClick={()=>void remember('favorites')} disabled={pending}>{t('Save favorite','收藏请求')}</Button></div>
        <Button disabled={pending || (lookup && !validId)} onClick={()=>void get()}>{t('Send GET request','发送 GET 请求')}</Button>
        {reply && <pre className="ds-json" aria-live="polite">{reply}</pre>}
      </>}
    </> : <Button onClick={connect}>{t('Connect to local API','连接本机 API')}</Button>}
    {!!calls.length && <Inspector key={calls.length} calls={calls}/>}
  </div>;
}
