import { useState } from 'react';
import { Button, Checkbox, Field, Input, Select, Segmented } from '../../ds';
import { useLocale } from '../../ds/locale';
import { convert, customField, extraFields, isBaseField, mappingRule, ruleName, transforms, type Mapping, type Section, type Transform } from '../../lib/erpMapping';

export function FieldMap({draft,mapping,set}:{
  draft:Record<string,unknown>;mapping:Mapping;set:(next:Mapping)=>void;
}) {
  const {t}=useLocale();
  const [section,group]=useState<Section>('header');
  const [selected,select]=useState('invoice_no');
  const [all,expand]=useState(false);
  const [row,choose]=useState(0);
  const lines:Record<string,unknown>[]=Array.isArray(draft.line_items)?draft.line_items:[];
  const records=section==='header'?[draft]:lines;
  const source=records[row]??records[0]??{};
  const rules=mapping[section];
  const observed=new Set(records.flatMap(record=>Object.keys(record)));
  const keys=[...new Set([...observed,...Object.keys(rules),...extraFields[section]])]
    .filter(k=>isBaseField(section,k)||extraFields[section].includes(k)||customField(section,k));
  const visible=keys.filter(k=>all||observed.has(k)|| (rules[k] && (!isBaseField(section,k)||rules[k]!==k)));
  const active=visible.includes(selected)?selected:visible[0];
  const labels:Record<Transform,string>={
    keep:t('Keep value','原值'),trim:t('Trim spaces','去除首尾空格'),upper:t('Uppercase','大写'),lower:t('Lowercase','小写'),
    date_compact:t('Date → YYYYMMDD','日期 → YYYYMMDD'),decimal_text:t('Decimal text · 2 places','两位小数字符串'),
  };
  const display=(v:unknown)=>v==null?'—':Array.isArray(v)?v.length+' '+t(v.length===1?'row':'rows','行'):String(v);
  return <div className="pg-stack">
    <div className="ds-row ds-row-between">
      <Segmented label={t('Section','分组')} value={section} onChange={v=>{
        group(v as Section); select(v==='line'?'description':'invoice_no');
      }} options={[{value:'header',label:t('Header and totals','单据与合计')},{value:'line',label:t('Line items','明细行')}]}/>
      <Checkbox label={t('Show all fields','显示所有字段')} checked={all} onChange={e=>expand(e.target.checked)}/>
    </div>
    {section==='line' && lines.length>1 && <Field label={t('Example row','示例行')}><Select value={row<lines.length?row:0} onChange={e=>choose(Number(e.target.value))}>
      {lines.map((_,i)=><option value={i} key={i}>{i+1} / {lines.length}</option>)}
    </Select></Field>}
    {!visible.length && <small>{t('No values in this section. Show all fields to edit the defaults.','当前分组没有数据，可显示所有字段来编辑默认映射。')}</small>}
    {!!visible.length && <div className="pg-map">
      <div className="pg-map-pair pg-map-title"><span>{t('Source field','原字段')}</span><span/><span>{t('ERP destination','ERP 目标字段')}</span></div>
      {visible.map(key=>{
        const rule=rules[key];
        const enabled=!!rule;
        const name=ruleName(rule??key);
        const action=typeof rule==='object'?rule.transform:'keep';
        const update=(target:string,transform:Transform)=>{
          set({...mapping,[section]:{...rules,[key]:mappingRule(section,key,target,transform)}});
        };
        const value=Object.hasOwn(source,key)?source[key]:null;
        let output='—';
        try {if(enabled && value!=null) output=display(convert(rule,value));}
        catch {output=t('Invalid conversion','无法转换');}
        const open=active===key;
        return <div key={key} className={open?'pg-map-active':undefined}>
          <Button variant="ghost" className="pg-map-pair" aria-label={t('Map ','映射 ')+key} aria-expanded={open} onClick={()=>select(key)}>
            <span><strong>{key}</strong><small>{display(value)}</small></span>
            <span aria-hidden="true">→</span>
            <span><strong>{enabled?name||'—':t('Excluded','未包含')}</strong><small>{output}</small></span>
          </Button>
          {open && <div className="pg-map-edit">
            {!isBaseField(section,key) && <Checkbox label={t('Include this field','包含该字段')} checked={enabled} onChange={e=>{
              if(e.target.checked) update(key,'keep');
              else {
                const fields={...rules};delete fields[key];set({...mapping,[section]:fields});
              }
            }}/>}
            {enabled && <>
              <Field label={t('ERP field','ERP 字段')}><Input value={name} maxLength={64} onChange={e=>update(e.target.value,action)}/></Field>
              <Field label={t('Conversion','转换规则')}><Select value={action} disabled={['external_id','line_items'].includes(key)}
                onChange={e=>update(name,e.target.value as Transform)}>
                {transforms.map(a=><option key={a} value={a}>{labels[a]}</option>)}
              </Select></Field>
            </>}
          </div>}
        </div>;
      })}
    </div>}
  </div>;
}
