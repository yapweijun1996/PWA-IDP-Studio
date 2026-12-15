import { useRef, useState } from 'react';
import { Button, Checkbox, Dialog, Field, IconButton, Input, Notice, Segmented, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { ExtractionProfile, FieldType, ProfileField } from '../../lib/agent/contract';
import { keyFromLabel, validateProfile } from '../../lib/profiles';
import { defaultSection } from '../../lib/sections';

type Group = 'info' | 'rows' | 'footer';
type Editor = { original?: ProfileField; field: ProfileField; group: Group };
const groupOf = (field: ProfileField) => field.section ?? defaultSection(field.key, field.type);

export function SchemaBuilder({ profile, change }: {profile: ExtractionProfile; change: (value: ExtractionProfile) => void}) {
  const {t} = useLocale();
  const [group, setGroup] = useState<Group>('info');
  const [editor, edit] = useState<Editor>();
  const dragged = useRef<ProfileField | null>(null);
  const [error, setError] = useState('');
  const names = {info:t('Document info','单据资料'), rows:t('Line items','明细行'), footer:t('Totals','合计')};
  const types = {text:t('Text','文本'),code:t('Code','编码'),date:t('Date','日期'),amount:t('Amount','金额'),quantity:t('Quantity','数量'),integer:t('Integer','整数')};
  const members = (g:Group) => g === 'rows' ? profile.rowFields : profile.fields.filter(f => groupOf(f) === g);
  const fields = members(group);
  const count = profile.fields.length + profile.rowFields.length;
  const without = (f?: ProfileField) => ({...profile, fields:profile.fields.filter(v => v !== f), rowFields:profile.rowFields.filter(v => v !== f)});
  const move = (field: ProfileField, to: number) => {
    const key = group === 'rows' ? 'rowFields' : 'fields';
    const list = [...profile[key]];
    if (!fields[to] || !fields.includes(field)) return;
    const dest = list.indexOf(fields[to]);
    list.splice(list.indexOf(field),1);
    list.splice(dest,0,field);
    change({...profile,[key]:list});
  };
  const close = () => { edit(undefined); setError(''); };
  function apply() {
    if (!editor) return;
    const {original, group:dest} = editor;
    const field = {...editor.field, label:editor.field.label.trim(), key:editor.field.key.trim()};
    if (!field.formatHint?.trim()) delete field.formatHint;
    if (dest === 'rows') delete field.section;
    else field.section = dest;
    const next = without(original);
    const key = dest === 'rows' ? 'rowFields' : 'fields';
    const index = original ? profile[key].indexOf(original) : -1;
    next[key].splice(index < 0 ? next[key].length : index, 0, field);
    const errors = validateProfile(next);
    if (field.key === 'line_items' || field.key === 'constructor') errors.push(t('Reserved key','保留字段名'));
    if (errors.length) { setError(errors.join(' ')); return; }
    change(next); setGroup(dest); close();
  }
  return <div className="pg-stack">
    <Segmented label={t('Field group','字段分组')} value={group} onChange={v => setGroup(v as Group)}
      options={(Object.keys(names) as Group[]).map(g => ({value:g, label:names[g] + ' · ' + members(g).length}))}/>
    <div className="ds-row ds-row-between">
      <small className="ds-muted">{t('Drag to reorder or use the arrows.','拖动字段或用箭头排序。')} {count}/30</small>
      <Button size="sm" disabled={count >= 30} onClick={() => edit({group,field:{key:'',label:'',type:'text'}})}>{t('Add field','添加字段')}</Button>
    </div>
    <div className="pg-list">{fields.map((field,i) => <div key={field.key} className="pg-field" draggable
      onDragStart={e => { dragged.current = field; e.dataTransfer.setData('text/plain', field.key); }}
      onDragEnd={() => { dragged.current = null; }}
      onDragOver={e => { if (dragged.current) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); if (dragged.current) move(dragged.current,i); dragged.current = null; }}>
      <Button variant="ghost" onClick={() => edit({group, original:field, field})}>
        <span>{field.label}{field.required && ' *'}<code>{field.key}</code></span>
      </Button>
      <small>{field.formatHint || types[field.type]}</small>
      <IconButton variant="ghost" size="sm" icon="arrow-up" label={t('Move up ','上移 ') + field.key} disabled={!i} onClick={() => move(field,i-1)}/>
      <IconButton variant="ghost" size="sm" icon="arrow-down" label={t('Move down ','下移 ') + field.key} disabled={i === fields.length-1} onClick={() => move(field,i+1)}/>
    </div>)}</div>
    <Checkbox label={t('Each row is a transaction','每行作为一笔交易')} checked={!!profile.rowsAsTransactions}
      onChange={e => change({...profile, rowsAsTransactions:e.target.checked})}/>
    {editor && <Dialog open onClose={close} title={editor.original ? t('Edit field','编辑字段') : t('New field','新字段')}>
      <div className="pg-stack">
        <Field label={t('Label','名称')}><Input value={editor.field.label} onChange={e => {
          const label = e.target.value;
          const keys = [...profile.fields,...profile.rowFields].map(v=>v.key);
          const follow = !editor.original && (!editor.field.key || editor.field.key === keyFromLabel(editor.field.label,keys));
          edit({...editor,field:{...editor.field,label,key:follow ? keyFromLabel(label,keys) : editor.field.key}});
        }}/></Field>
        <Field label={t('JSON key','JSON 字段名')}><Input value={editor.field.key} onChange={e => edit({...editor,field:{...editor.field,key:e.target.value}})}/></Field>
        <Field label={t('Group','分组')}><Select value={editor.group} onChange={e => edit({...editor,group:e.target.value as Group})}>
          {Object.entries(names).map(([v,name]) => <option key={v} value={v}>{name}</option>)}
        </Select></Field>
        <Field label={t('Base type','基础类型')}><Select value={editor.field.type} onChange={e => edit({...editor,field:{...editor.field,type:e.target.value as FieldType}})}>
          {Object.entries(types).map(([v,name]) => <option key={v} value={v}>{name}</option>)}
        </Select></Field>
        <Field label={t('Custom type hint (optional)','自定义类型提示（可选）')} hint={t('For example, supplier SKU. Validation uses the base type.','例如供应商 SKU。系统按基础类型校验。')}>
          <Input maxLength={120} value={editor.field.formatHint ?? ''} onChange={e => edit({...editor,field:{...editor.field,formatHint:e.target.value}})}/>
        </Field>
        <Checkbox label={t('Required','必填')} checked={!!editor.field.required} onChange={e => edit({...editor,field:{...editor.field,required:e.target.checked}})}/>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="ds-row">
          <Button variant="primary" onClick={apply}>{t('Apply field','应用字段')}</Button>
          {editor.original && <Button variant="ghost" onClick={() => {change(without(editor.original)); close();}}>{t('Remove field','移除字段')}</Button>}
        </div>
      </div>
    </Dialog>}
  </div>;
}
