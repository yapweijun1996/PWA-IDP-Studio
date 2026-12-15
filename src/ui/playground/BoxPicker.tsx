import { useState, type PointerEvent, type ReactNode } from 'react';
import { Button, Field, Input, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { ExtractionProfile, ProfileField, Region } from '../../lib/agent/contract';
import { regionFromPoints, validRegion } from '../../lib/fieldRegion';

export interface PickerProps { profile?:ExtractionProfile; change:(p:ExtractionProfile)=>void }
export function BoxPicker({page,profile,change,children}:PickerProps & {page:number;children:ReactNode}) {
  const {t}=useLocale();
  const [key,choose]=useState('');
  const [start,setStart]=useState<number[]>();
  const [draft,draw]=useState<Region>();
  const [coords,setCoords]=useState('');
  const fields = [...(profile?.fields??[]),...(profile?.rowFields??[])];
  const selected=fields.find(f=>f.key===key);
  function commit(region?:Region) {
    if (!profile || !selected) return;
    const replace=(f:ProfileField)=>{
      if (f!==selected) return f;
      const copy={...f};
      if (region) copy.region=region;
      else delete copy.region;
      return copy;
    };
    change({...profile,fields:profile.fields.map(replace),rowFields:profile.rowFields.map(replace)});
    setCoords('');
  }
  const point=(e:PointerEvent<HTMLDivElement>)=>{
    const r=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  };
  const numeric={page,bbox:coords.split(',').map(s=>s.trim() ? Number(s) : NaN)};
  const area=draft??selected?.region;
  const [y,x,b,a]=area?.bbox??[0,0,0,0];
  return <>
    {!fields.length && <small>{t('Choose a template in Fields to draw boxes on the page.','在“字段”中选择模板后，可在原件上框选字段。')}</small>}
    {fields.length>0 && <Field label={t('Locate a field','框选字段')} hint={selected?t('Drag on the page or enter top, left, bottom, right (0–1000). The whole page is still sent.','在页面上拖框，或输入上、左、下、右（0–1000）。框选仅提示位置，提取仍发送整页或分区。'):undefined}>
      <Select value={selected?.key??''} onChange={e=>{choose(e.target.value);setCoords('');}}>
        <option value="">{t('Select a field to draw a box','选择要定位的字段')}</option>
        {fields.map(f=><option value={f.key} key={f.key}>{f.label} · {f.key}{f.region?' · p'+f.region.page:''}</option>)}
      </Select>
    </Field>}
    {selected && <div className="ds-row">
      <Input aria-label={t('Box coordinates','框选坐标')} placeholder={selected.region?.bbox.join(', ')??'100, 200, 300, 800'} value={coords} onChange={e=>setCoords(e.target.value)}/>
      <Button size="sm" disabled={!validRegion(numeric)} onClick={()=>{if (validRegion(numeric)) commit(numeric);}}>{t('Apply box','应用区域')}</Button>
      {selected.region && <Button size="sm" onClick={()=>commit()}>{t('Clear box','清除区域')} · p{selected.region.page}</Button>}
    </div>}
    <div className="pg-paper"><div className={selected?'pg-draw':undefined}
      onPointerDown={e=>{
        if (!selected || !e.isPrimary || e.button!==0 || e.currentTarget.closest('fieldset:disabled')) return;
        e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setStart(point(e));
      }}
      onPointerMove={e=>{if (start && e.isPrimary) draw(regionFromPoints(page,start,point(e)));}}
      onPointerUp={e=>{
        if (!start || !e.isPrimary) return;
        const box=regionFromPoints(page,start,point(e));
        if (box) commit(box);
        draw(undefined); setStart(undefined);
      }}
      onPointerCancel={()=>{draw(undefined);setStart(undefined);}}>
      {children}
      {area?.page===page && <span className="pg-box" style={{top:y/10+'%',left:x/10+'%',width:(a-x)/10+'%',height:(b-y)/10+'%'}}/>}
    </div></div>
  </>;
}
