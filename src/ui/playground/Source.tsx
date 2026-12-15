import { Button, Checkbox, Field, IconButton, Input, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import type { Layout } from '../../lib/playgroundPages';
import type { RenderedPage } from '../../lib/pdf';

import { BoxPicker, type PickerProps } from './BoxPicker';

interface Props extends Partial<PickerProps> {
  name:string; page:number; length:number; image?:RenderedPage; layout:Layout;
  manual:boolean; toggle:(on:boolean)=>void; update:(v:Layout)=>void;
  go:(page:number)=>void; clear?:()=>void; groups:string[];
}
export function Source({profile,change,name,page,length,image,layout,manual,toggle,update,go,clear,groups}:Props) {
  const {t}=useLocale();
  const {axis='y',cuts=[]}=layout;
  const edges = [0,...cuts,100];
  const widest = Math.max(...edges.slice(1).map((n,i)=>n-edges[i]));
  const after = edges.findIndex((n,i)=>edges[i+1]-n===widest);
  const paper=image && <>
    <img alt={t('Original page','原件页面')} src={'data:image/jpeg;base64,'+image.data}/>
    {manual && cuts.map(c=><span key={c} className={'pg-cut-'+axis} style={axis==='x'?{left:c+'%'}:{top:c+'%'}}/>)}
  </>;
  return <div className="pg-stack">
    {clear && <div className="ds-row ds-row-between"><strong>{name}</strong><Button size="sm" onClick={clear}>{t('Remove file','移除文件')}</Button></div>}
    <div className="ds-row">
      <IconButton size="sm" label={t('Previous page','上一页')} icon="chevron-left" disabled={page===1} onClick={()=>go(page-1)}/>
      <strong>{page} / {length}</strong>
      <IconButton size="sm" label={t('Next page','下一页')} icon="chevron-right" disabled={page===length} onClick={()=>go(page+1)}/>
      <Checkbox label={t('Manual split','手动拆单')} checked={manual} onChange={e=>toggle(e.target.checked)}/>
    </div>
    {manual && <div className="pg-stack">
      {page>1 && <Checkbox label={t('Start a new document here','从本页开始新单据')} checked={!!layout.start} onChange={e=>update({...layout,start:e.target.checked})}/>}
      <div className="ds-row">
        <Select aria-label={t('Split direction','拆分方向')} value={axis} onChange={e=>update({...layout,axis:e.target.value as 'x'|'y'})}>
          <option value="y">{t('Top to bottom','上下排列')}</option><option value="x">{t('Left to right','左右排列')}</option>
        </Select>
        <Button size="sm" disabled={widest<2} onClick={()=>update({...layout,cuts:[...cuts,edges[after]+Math.floor(widest/2)].sort((a,b)=>a-b)})}>{t('Split this page','拆分本页')}</Button>
      </div>
      {cuts.map((cut,i)=><div className="pg-range" key={i}>
        <Field label={t('Divider ','分隔线 ')+(i+1)+' · '+cut+'%'}><Input type="range" min={edges[i]+1} max={edges[i+2]-1} value={cut}
          onChange={e=>update({...layout,cuts:cuts.map((v,k)=>i===k?Number(e.target.value):v)})}/></Field>
        <IconButton size="sm" label={t('Remove divider ','移除分隔线 ')+(i+1)} icon="close" onClick={()=>update({...layout,cuts:cuts.filter((_,k)=>i!==k)})}/>
      </div>)}
      <small>{t('Documents by page and part','按页码和分区分组')} · {groups.join('  |  ')}</small>
    </div>}
    {image && (change ? <BoxPicker page={page} profile={profile} change={change}>{paper}</BoxPicker> :
      <div className="pg-paper"><div style={manual?{maxWidth:(41*image.width/image.height)+'dvh',marginInline:'auto'}:undefined}>{paper}</div></div>)}
  </div>;
}
