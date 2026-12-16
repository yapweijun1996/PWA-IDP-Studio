import {useState} from 'react';
import {Button,Checkbox,Dialog,Field,Input} from '../../ds';
import {useLocale} from '../../ds/locale';
import type {ExtractionProfile} from '../../lib/agent/contract';
import {appendFields,fieldLibrary,type FieldGroup} from '../../lib/schemaDesign';
import {displayName} from '../labels';

export function FieldLibrary({profile,group,title,apply,close}:{
  profile:ExtractionProfile;group:FieldGroup;title:string;apply:(p:ExtractionProfile)=>void;close:()=>void;
}){
  const {t,zh}=useLocale();
  const [query,search]=useState('');
  const [keys,select]=useState<string[]>([]);
  const existing=new Set([...profile.fields,...profile.rowFields].map(f=>f.key));
  const remaining=30-existing.size;
  const fields=fieldLibrary[group].map(f=>({...f,label:zh?displayName(f.key,true):f.key==='invoice_date'?'Invoice date':f.label}))
    .filter(f=>(f.label+' '+f.key).toLowerCase().includes(query.trim().toLowerCase()));
  return <Dialog open title={title} onClose={close}>
    <div className="pg-stack">
      <Field label={t('Search fields','搜索字段')}><Input type="search" value={query} onChange={e=>search(e.target.value)}/></Field>
      <div className="pg-list pg-library">
        {!fields.length && <small>{t('No matches. Use Add field for a custom key.','未找到匹配项，可通过“添加字段”自定义。')}</small>}
        {fields.map(f=><Checkbox key={f.key} label={<span>{f.label}{f.required?' *':''}<code>{f.key}</code></span>}
          checked={existing.has(f.key)||keys.includes(f.key)}
          disabled={existing.has(f.key)||(!keys.includes(f.key)&&keys.length>=remaining)}
          onChange={e=>select(e.target.checked?[...keys,f.key]:keys.filter(k=>k!==f.key))}/>)}
      </div>
      <div className="ds-row ds-row-between">
        <small>{t('Fields remaining','剩余字段数')} · {remaining-keys.length}</small>
        <Button variant="primary" disabled={!keys.length} onClick={()=>apply(appendFields(profile,group,keys))}>
          {t('Add selected','添加所选')} · {keys.length}
        </Button>
      </div>
    </div>
  </Dialog>;
}
