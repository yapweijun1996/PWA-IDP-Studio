import { useRef } from 'react';
import { Button, Field, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { conditions, maxBranches, type Branch } from '../../lib/workflow';
import { displayName } from '../labels';

export function Branches({rules,set,actions,hits}:{rules:Branch[];set:(next:Branch[])=>void;
  actions:Record<Branch['then'],string>;hits?:number[]}){
  const {t}=useLocale();
  const drag=useRef<number|null>(null);
  function move(from:number,to:number){
    const next=[...rules];
    next.splice(to,0,...next.splice(from,1));
    set(next);
  }
  function change(i:number,patch:Partial<Branch>){
    set(rules.map((rule,j)=>j===i?{...rule,...patch}:rule));
  }
  const label=useConditionLabel();
  return <div className="pg-stack">
    <div className="ds-row ds-row-between">
      <strong>{t('Transaction branches','交易分支')}</strong>
      <Button size="sm" disabled={rules.length>=maxBranches} onClick={()=>set([...rules,{when:conditions.find(key=>!rules.some(r=>r.when===key))??'with_rows',then:'raw'}])}>{t('Add branch','添加分支')}</Button>
    </div>
    <small>{t('First match wins. Drag branches or use the arrows to change priority. Holding one transaction stops the entire download.','每笔交易采用首个匹配条件。拖拽分支或使用箭头调整顺序。任一交易被拦截时整批暂停下载。')}</small>
    {rules.map((rule,i)=><div className="pg-branch pg-stack" key={i} draggable
      onDragStart={e=>{drag.current=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i));}}
      onDragEnd={()=>{drag.current=null;}}
      onDragOver={e=>{if(drag.current!==null)e.preventDefault();}}
      onDrop={e=>{e.preventDefault();if(drag.current!==null)move(drag.current,i);drag.current=null;}}>
      <div className="ds-row ds-row-between">
        <strong>⠿ {t('Branch','分支')} {i+1}{hits && ' · '+hits[i]+' '+t('matched','笔匹配')}</strong>
        <div className="ds-row">
          <Button size="sm" aria-label={t('Move branch up','上移分支')+' '+(i+1)} disabled={!i} onClick={()=>move(i,i-1)}>↑</Button>
          <Button size="sm" aria-label={t('Move branch down','下移分支')+' '+(i+1)} disabled={i===rules.length-1} onClick={()=>move(i,i+1)}>↓</Button>
          <Button variant="ghost" size="sm" onClick={()=>set(rules.filter((_,j)=>j!==i))}>{t('Remove','移除')}</Button>
        </div>
      </div>
      <div className="pg-library">
        <Field label={t('If','如果')}><Select value={rule.when} onChange={e=>change(i,{when:e.target.value as Branch['when']})}>
          {conditions.map(key=><option key={key} value={key}>{label(key)}</option>)}
        </Select></Field>
        <Field label={t('Then','则')}><Select value={rule.then} onChange={e=>change(i,{then:e.target.value as Branch['then']})}>
          {Object.entries(actions).map(([key,name])=><option key={key} value={key}>{name}</option>)}
        </Select></Field>
      </div>
      {rules.slice(0,i).some(r=>r.when===rule.when) && <small>{t('An earlier branch already matches this condition.','前面的分支已匹配此条件。')}</small>}
    </div>)}
  </div>;
}

export function useConditionLabel(){
  const {t,zh}=useLocale();
  const label=(key:Branch['when'])=>{
    if(key==='with_rows')return t('Has line items','有明细');
    if(key==='without_rows')return t('No line items','无明细');
    if(key==='adjustments')return t('Shipping or discount present','有运费或折扣');
    return displayName(key,zh);
  };
  return label;
}
