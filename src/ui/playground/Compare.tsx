import { useState } from 'react';
import { Button, Checkbox, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { trialCost } from '../../lib/playgroundReports';
import { equivalent, flatten, scoreAnswers, valuesOf, type Answers, type Trial } from '../../lib/playgroundCompare';
import { PROVIDERS, recipientFor, setupProblem } from '../../lib/providers';
import { modelFor, type Settings } from '../../lib/settings';
import type { ProviderId } from '../../lib/types';

interface Props {
  allowed?:ProviderId[];
  settings: Settings; second: Settings; choose:(provider:ProviderId)=>void;
  ready:boolean; compare:()=>void; trials:Trial[]; view:(batch:NonNullable<Trial['batch']>)=>void;
  reference?:Answers; setReference:(answers?:Answers)=>void;
}
export function Compare({allowed,settings,second,choose,ready,compare,trials,view,reference,setReference}:Props) {
  const {t} = useLocale();
  const missing=allowed ? !allowed.includes(second.provider) || second.provider===settings.provider : !!setupProblem(second);
  const [invalid, setInvalid] = useState(false);
  const [diff, setDiff] = useState(true);
  const data = trials.map(valuesOf);
  const paths = [...new Set([...Object.keys(reference ?? {}), ...data.flatMap(d=>Object.keys(d))])];
  const visible = paths.filter(key=>!diff || data[0]?.[key] !== data[1]?.[key] ||
    (reference && Object.hasOwn(reference,key) && data.some(d=>!equivalent(key,reference[key],d[key]))));
  return <div className="pg-stack">
    <Field label={t('Compare the current model with','对比模型')}><Select value={second.provider} onChange={e=>choose(e.target.value as ProviderId)}>
      {PROVIDERS.filter(p=>p.id!==settings.provider && (!allowed || allowed.includes(p.id))).map(p=><option value={p.id} key={p.id}>{p.label} · {modelFor(settings,p.id)}</option>)}
    </Select></Field>
    <small>{t('Each run sends the same document to both services. Charges may apply.','同一文件将分别发送给两个服务，可能产生费用。')} {recipientFor(settings)} · {recipientFor(second)}</small>
    {missing && <Notice>{allowed ? t('Configure a second model on the server.','请在后台配置第二个模型。') : t('Configure the second provider in Settings first.','请先在设置中配置第二个服务。')}</Notice>}
    <Field label={t('Expected JSON (optional)','标准答案 JSON（可选）')} hint={t('Flat or grouped JSON, in transaction and row order. Only supplied values and row counts are scored.','可用平铺或分组 JSON，按交易和行顺序比较。只评分已提供的值及行数。')}>
      <Input type="file" accept=".json,application/json" onChange={async e=>{
        const f=e.target.files?.[0]; e.target.value='';
        if (!f) return;
        try {
          if (f.size>1_000_000) throw new Error();
          setReference(flatten(JSON.parse(await f.text()))); setInvalid(false);
        } catch { setReference(undefined); setInvalid(true); }
      }}/>
    </Field>
    {invalid && <Notice tone="error">{t('Use a JSON object or array under 1 MB.','请使用小于 1 MB 的 JSON 对象或数组。')}</Notice>}
    {reference && <div className="ds-row">{Object.keys(reference).length} {t('reference checks','项参考值')}
      <Button size="sm" onClick={()=>setReference(undefined)}>{t('Clear reference','清除答案')}</Button></div>}
    <Button variant="primary" disabled={!ready || missing} onClick={compare}>{t('Run both models','运行两个模型')}</Button>
    {!!trials.length && <>
      <div className="pg-trials">{trials.map((run,i)=>{
        const usd = trialCost(run);
        const score = reference && run.batch && scoreAnswers(reference,data[i]);
        return <div className="pg-example" key={run.provider}>
          <strong>{run.model}</strong>
          <p>{run.error==='budget'? t('Budget reached','预算不足') : run.batch ? t('Transactions','交易')+' '+run.batch.transactions.length : t('Failed','失败')}</p>
          <p className="pg-score">{score ? score.correct+'/'+score.total+' · '+(score.correct/score.total*100).toFixed(1)+'%' : t('Unscored','未评分')}</p>
          <p>{(run.ms/1000).toFixed(2)} s · {run.usage.requests} {t('calls','次调用')}</p>
          <p>{t('Tokens in / out','输入 / 输出 Token')} {run.usage.input} / {run.usage.output}</p>
          <p>{t('Est. USD','预估美元')} {usd===null?'—':usd.toFixed(6)}</p>
          {run.batch && <Button size="sm" onClick={()=>view(run.batch!)}>{t('View result','查看结果')}</Button>}
        </div>;
      })}</div>
      <small>{t('Estimated using project rates. Cached tokens count as input. Missing rates show a dash.','按项目价格表估算，缓存按普通输入计算，缺少价格时显示横线。')}</small>
      {trials.length===2 && <>
        <Checkbox label={t('Differences only','只看差异')} checked={diff} onChange={e=>setDiff(e.target.checked)}/>
        <div className="pg-list">{visible.map(path=><div className="pg-diff" key={path}>
          <code>{path}</code>
          {reference && Object.hasOwn(reference,path) && <small>{t('Expected','预期')} {String(reference[path])}</small>}
          <div className="pg-trials">{data.map((d,i)=><span key={i}><small>{trials[i].provider}</small> {String(d[path]??'—')}</span>)}</div>
        </div>)}</div>
        {!visible.length && <small>{t('No differences to display.','没有可显示的差异。')}</small>}
      </>}
    </>}
  </div>;
}
