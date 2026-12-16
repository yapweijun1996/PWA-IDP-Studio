import type { LocalOptions } from '../../lib/localApi';
import { useState } from 'react';
import { Button, Field, Notice, Segmented, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { Endpoint } from '../../lib/requestLibrary';
import { clientExamples, readExamples, type Language } from '../../lib/clientExamples';
import { copyJSONText, downloadJSON } from '../../lib/jsonExport';
import type { ExtractionProfile } from '../../lib/agent/contract';
import type { Layout } from '../../lib/playgroundPages';
import type { ProviderId } from '../../lib/types';

export function Integration({provider,model,profile,layout,invalid,mime,policy,endpoint,pick}:{
  endpoint:Endpoint;pick:(endpoint:Endpoint)=>void;
  policy?:LocalOptions & {port:number};provider:ProviderId;model:string;profile?:ExtractionProfile;layout?:Record<number,Layout>;invalid:boolean;mime?:string;
}) {
  const {t}=useLocale();
  const [lang,choose]=useState<Language>('REST');
  const [message,notify]=useState('');
  const [port,setPort]=useState(8787);
  const target=policy?.port??port;
  const post=endpoint==='extract';
  const route=policy??{selection:provider,retries:0,budget:'',port};
  const help={
    health:t('Check queue counts without a key.','查看队列数量，无需密钥。'),
    capabilities:t('List configured models, page limits and mapping rules.','查看已配置的模型、页数限制和映射。'),
    jobs:t('Set IDP_JOB_ID to the job_id returned by extraction.','将提取返回的 job_id 设为 IDP_JOB_ID。'),
    extract:t('Submit a file and poll for the result. Running this code can incur charges.','提交文件并轮询结果。运行此代码可能产生费用。'),
  };
  let samples;
  try { samples=post ? clientExamples(provider,model,!!profile,mime,!!layout,route) : readExamples(endpoint,target); }
  catch { /* Keep read endpoints available when extraction settings are invalid. */ }
  const code=post && invalid?undefined:samples?.[lang];
  return <div className="pg-stack">
    <div className="ds-row">
      <strong>{t('API Explorer','API 浏览器')}</strong>
      <a href={import.meta.env.BASE_URL+'api-docs/index.html'} target="_blank" rel="noreferrer">{t('Swagger reference','Swagger 接口文档')}</a>
      <a href={import.meta.env.BASE_URL+'api-docs/openapi.json'} download>OpenAPI JSON</a>
      <a href={import.meta.env.BASE_URL+'sdk/idp.mjs'} download>{t('Download Node SDK','下载 Node SDK')}</a>
      {Object.entries({'Python':'idp.py','PHP':'Idp.php.txt','Java':'Idp.java','C#':'Idp.cs'}).map(([name,path])=>
        <a key={path} href={import.meta.env.BASE_URL+'sdk/'+path} download={path.replace('.txt','')}>{name} SDK</a>)}
    </div>
    <div className="ds-row">
      <Field label={t('Code endpoint','示例接口')}><Select value={endpoint} onChange={e=>{pick(e.target.value as Endpoint);notify('');}}>
        <option value="extract">POST /v1/extract</option>
        <option value="health">GET /v1/health</option>
        <option value="capabilities">GET /v1/capabilities</option>
        <option value="jobs">GET /v1/jobs/{'{id}'}</option>
      </Select></Field>
      {policy?<small>127.0.0.1 · {target}</small>:<Field label={t('Service','服务')}><Select value={port} onChange={e=>setPort(Number(e.target.value))}>
        <option value="8787">Node · 8787</option><option value="8788">Docker · 8788</option>
      </Select></Field>}
    </div>
    <small>{help[endpoint]} {endpoint!=='health' && t('Set IDP_API_KEY in your shell.','在终端中设置 IDP_API_KEY。')}</small>
    {!code?<Notice>{t('Check the file, template and model settings.','请检查文件、模板和模型设置。')}</Notice>:<>
    <Segmented label={t('Language','语言')} value={lang} onChange={l=>{choose(l as Language);notify('');}}
      options={Object.keys(samples??{}).map(value=>({value,label:value}))}/>
    <small>{({REST:t('HTTP request with placeholders.','HTTP 请求使用占位符。'),cURL:'sh · curl · jq',Python:'Python 3.9+',JavaScript:'Node.js 23+ · .mjs'})[lang]}</small>
    <div className="ds-row">
      <Button onClick={async()=>{try{await copyJSONText(code);notify(t('Copied','已复制'));}catch{notify(t('Select the text to copy.','请选中代码复制。'));}}}>{t('Copy code','复制代码')}</Button>
      {post && profile && <Button onClick={()=>downloadJSON('profile.json',JSON.stringify(profile,null,2))}>{t('Download profile.json','下载 profile.json')}</Button>}
      {post && layout && <Button onClick={()=>downloadJSON('layout.json',JSON.stringify(layout,null,2))}>{t('Download layout.json','下载 layout.json')}</Button>}
      <span role="status">{message}</span>
    </div>
    <pre className="ds-json">{code}</pre>
    </>}
  </div>;
}
