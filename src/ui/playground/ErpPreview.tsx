import { mappingVersions, saveMapping } from '../../lib/mappingVersions';
import { useState } from 'react';
import { Button, Checkbox, Field, Input, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { erpMapping, extraFields, mapInvoice, ruleName, transforms, type Mapping, type Section, type Transform } from '../../lib/erpMapping';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';

export function ErpPreview({draft,defaults,eligible}:{draft:Record<string,unknown>;defaults?:Mapping;eligible:boolean}) {
  const {t}=useLocale();
  const [versions,list]=useState(()=>{try{return mappingVersions();}catch{return undefined;}});
  const [failed,warn]=useState(false);
  const [mapping,set]=useState(()=>erpMapping(versions?.[0]?.mapping??defaults));
  const revision=versions?.find(v=>JSON.stringify(v.mapping)===JSON.stringify(mapping));
  const latest=versions?.[0]?.number??0;
  function save(){
    try { list(saveMapping(mapping,latest)); warn(false); }
    catch { warn(true); }
  }
  const [section,group]=useState<Section>('header');
  const [key,select]=useState('invoice_no');
  const optional=extraFields[section].includes(key);
  const enabled=Object.hasOwn(mapping[section],key);
  const rule=mapping[section][key]??key;
  const name=ruleName(rule);
  const transform=typeof rule==='string'?'keep':rule.transform;
  const update=(target:string,action:Transform)=>set({...mapping,[section]:{...mapping[section],
    [key]:action==='keep'?target:{name:target,transform:action}}});
  const labels:Record<Transform,string>={
    keep:t('Keep value','原值'),trim:t('Trim spaces','去除首尾空格'),upper:t('Uppercase','大写'),lower:t('Lowercase','小写'),
    date_compact:t('Date → YYYYMMDD','日期 → YYYYMMDD'),decimal_text:t('Decimal text · 2 places','两位小数字符串'),
  };
  let preview;
  try {preview=mapInvoice(erpMapping(mapping),draft);} catch { /* Keep invalid drafts editable. */ }
  return <div className="pg-stack">
    <small>{t('Local preview only. Download the mapping and configure IDP_ERP_MAPPING on the server to apply it.','仅在本地预览。下载配置后，在后台设置 IDP_ERP_MAPPING 并重启服务才会生效。')}</small>
    {!eligible && <Notice tone="warning">{t('Preview only. Only eligible purchase invoices can be sent as drafts.','仅供预览。只有通过审核条件的采购发票可发送为草稿。')}</Notice>}
    <div className="ds-row">
      <Field label={t('Mapping version','映射版本')}><Select value={revision?.number??''} onChange={e=>{
        const chosen=versions?.find(v=>v.number===Number(e.target.value));
        if(chosen) set(structuredClone(chosen.mapping));
      }}>
        {!revision && <option value="" disabled>{t('Working copy','当前草稿')}</option>}
        {versions?.map(v=><option key={v.number} value={v.number}>v{v.number} · {new Date(v.at).toLocaleString()}</option>)}
      </Select></Field>
      <Button disabled={!versions || !preview || revision?.number===latest} onClick={save}>
        {revision && revision.number!==latest?t('Restore mapping as new version','恢复为新映射版本'):t('Save mapping version','保存映射版本')}
      </Button>
    </div>
    <small>{t('The latest saved mapping opens for all previews in this browser. Keeps 20 versions. Reset loads the server or built-in defaults.','本浏览器的预览共用最近保存的映射，保留 20 版。重置可载入后台或内置默认值。')}</small>
    {(!versions || failed) && <Notice tone="warning">{t('History unavailable or changed. Download edits before reloading.','版本记录不可用或已更新，请先下载修改再刷新。')}</Notice>}
    <div className="pg-grid">
      <Field label={t('Section','分组')}><Select value={section} onChange={e=>{
        group(e.target.value as Section);select(e.target.value==='line'?'description':'invoice_no');
      }}><option value="header">{t('Header and totals','单据与合计')}</option><option value="line">{t('Line items','明细行')}</option></Select></Field>
      <Field label={t('Source field','原字段')}><Select value={key} onChange={e=>select(e.target.value)}>
        {[...new Set([...Object.keys(mapping[section]),...extraFields[section]])].map(k=><option key={k}>{k}</option>)}
      </Select></Field>
      <Field label={t('ERP field','ERP 字段')}><Input disabled={!enabled} value={name} maxLength={64} onChange={e=>update(e.target.value,transform)}/></Field>
      <Field label={t('Conversion','转换规则')}><Select value={transform} disabled={!enabled || ['external_id','line_items'].includes(key)}
        onChange={e=>update(name,e.target.value as Transform)}>
        {transforms.map(action=><option key={action} value={action}>{labels[action]}</option>)}
      </Select></Field>
    </div>
    {optional && <Checkbox label={t('Include this field','包含该字段')} checked={enabled} onChange={e=>{
      const fields={...mapping[section]};
      if (e.target.checked) fields[key]=key;
      else delete fields[key];
      set({...mapping,[section]:fields});
    }}/>}
    {preview ? <pre className="ds-json">{serializeJSON(preview)}</pre> :
      <Notice tone="error">{t('Check unique field names and value formats. Decimals cannot be rounded.','请检查字段名是否重复、格式是否正确。金额超过两位小数时不会自动舍入。')}</Notice>}
    <div className="ds-row">
      <Button disabled={!preview} onClick={()=>downloadJSON('erp.mapping.json',serializeJSON(mapping))}>{t('Download ERP mapping','下载 ERP 映射')}</Button>
      <Button onClick={()=>set(erpMapping(defaults))}>{t('Reset mapping','重置映射')}</Button>
    </div>
  </div>;
}
