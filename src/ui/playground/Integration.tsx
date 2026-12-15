import type { LocalOptions } from '../../lib/localApi';
import { useState } from 'react';
import { Button, Notice, Segmented } from '../../ds';
import { useLocale } from '../../ds/locale';
import { clientExamples, type Language } from '../../lib/clientExamples';
import { copyJSONText, downloadJSON } from '../../lib/jsonExport';
import type { ExtractionProfile } from '../../lib/agent/contract';
import type { Layout } from '../../lib/playgroundPages';
import type { ProviderId } from '../../lib/types';

export function Integration({provider,model,profile,layout,invalid,mime,policy}:{
  policy?:LocalOptions & {port:number};provider:ProviderId;model:string;profile?:ExtractionProfile;layout?:Record<number,Layout>;invalid:boolean;mime?:string;
}) {
  const {t}=useLocale();
  const [lang,choose]=useState<Language>('REST');
  const [message,notify]=useState('');
  if (invalid) return <Notice>{t('Check the template first.','请先检查模板。')}</Notice>;
  let samples;
  try { samples=clientExamples(provider,model,!!profile,mime,!!layout,policy); }
  catch { return <Notice>{t('Use a model ID with safe header characters.','请使用可作为请求头的模型名称。')}</Notice>; }
  const code=samples[lang];
  return <div className="pg-stack">
    <Segmented label={t('Language','语言')} value={lang} onChange={l=>{choose(l as Language);notify('');}}
      options={Object.keys(samples).map(value=>({value,label:value}))}/>
    <small>{t('Start npm run server, set IDP_API_KEY in your shell and run from the folder containing the file named in the code. The server uses its own provider keys.','运行 npm run server，在终端设置 IDP_API_KEY，按示例为文件命名并在文件所在目录运行。服务端使用自己的模型密钥。')}</small>
    <small>{({REST:t('Multipart example with placeholders. Poll until done.','示例包含占位符，提交后轮询任务。'),cURL:'sh · curl · jq',Python:'Python 3.9+',JavaScript:'Node.js 23+ · .mjs'})[lang]}</small>
    <div className="ds-row">
      <Button onClick={async()=>{try{await copyJSONText(code);notify(t('Copied','已复制'));}catch{notify(t('Select the text to copy.','请选中代码复制。'));}}}>{t('Copy code','复制代码')}</Button>
      {profile && <Button onClick={()=>downloadJSON('profile.json',JSON.stringify(profile,null,2))}>{t('Download profile.json','下载 profile.json')}</Button>}
      {layout && <Button onClick={()=>downloadJSON('layout.json',JSON.stringify(layout,null,2))}>{t('Download layout.json','下载 layout.json')}</Button>}
      <span role="status">{message}</span>
    </div>
    <pre className="ds-json">{code}</pre>
  </div>;
}
