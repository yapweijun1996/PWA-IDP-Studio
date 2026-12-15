import { mappingVersions, saveMapping } from '../../lib/mappingVersions';
import { useState } from 'react';
import { Button, Field, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { FieldMap } from './FieldMap';
import { erpMapping, mapInvoice, type Mapping } from '../../lib/erpMapping';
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
  let preview;
  try {preview=mapInvoice(erpMapping(mapping),draft);} catch { /* Keep invalid drafts editable. */ }
  return <div className="pg-stack">
    <small>{t('Select a field to rename it or convert its value. This preview stays local.','选择字段，修改目标名称或转换规则。只在本地预览。')}</small>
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
    <small>{t('This browser keeps 20 versions. Saved mappings apply to all local previews.','本机保留 20 个版本，所有预览共用最近保存的映射。')}</small>
    {(!versions || failed) && <Notice tone="warning">{t('History unavailable or changed. Download edits before reloading.','版本记录不可用或已更新，请先下载修改再刷新。')}</Notice>}
    <FieldMap draft={draft} mapping={mapping} set={set}/>
    {preview ? <pre className="ds-json">{serializeJSON(preview)}</pre> :
      <Notice tone="error">{t('Check unique field names and value formats. Decimals cannot be rounded.','请检查字段名是否重复、格式是否正确。金额超过两位小数时不会自动舍入。')}</Notice>}
    <div className="ds-row">
      <Button disabled={!preview} onClick={()=>downloadJSON('erp.mapping.json',serializeJSON(mapping))}>{t('Download ERP mapping','下载 ERP 映射')}</Button>
      <Button onClick={()=>set(erpMapping(defaults))}>{t('Reset mapping','重置映射')}</Button>
    </div>
  </div>;
}
