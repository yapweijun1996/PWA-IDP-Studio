import {useState} from 'react';
import {Button,Disclosure,Segmented} from '../../ds';
import {useLocale} from '../../ds/locale';
import type {Entry,Shelf,readLibrary} from '../../lib/requestLibrary';

export function RequestShelf({library,restore,remove,disabled}:{
  library:ReturnType<typeof readLibrary>;restore:(entry:Entry)=>void;remove:(shelf:Shelf,id:string)=>void;disabled:boolean;
}) {
  const {t}=useLocale();
  const [shelf,select]=useState<Shelf>('favorites');
  const label=`${t('Saved requests','请求记录')} · ${library.favorites.length} ${t(library.favorites.length===1?'favorite':'favorites','个收藏')} · ${library.recent.length} ${t('recent','条最近记录')}`;
  return <div className="pg-shelf"><Disclosure label={label}>
    <div className="pg-stack">
      <Segmented label={t('Request list','请求列表')} value={shelf} onChange={v=>select(v as Shelf)} options={[
        {value:'favorites',label:t('Favorites','收藏')},{value:'recent',label:t('Recent','最近发送')},
      ]}/>
      <small>{t('Load settings for the current file, then send separately. This browser keeps up to 20 of each. Files, job IDs, responses and keys are excluded.','载入设置后需另行发送。当前浏览器各保留 20 条，不保存文件、任务编号、响应和密钥。')}</small>
      {!library[shelf].length && <small>{t('No requests here yet.','暂无请求。')}</small>}
      <div className="pg-list">{library[shelf].map(entry=>{
        const {recipe:r}=entry;
        return <div className="pg-shelf-row" key={entry.id}>
          <div>
            <strong>{r.endpoint==='extract'?'POST /v1/extract · '+r.provider:'GET /v1/'+r.endpoint+(r.endpoint==='jobs'?'/{id}':'')}</strong>
            {r.endpoint==='extract' && <small>{r.templateHash?t('Template','模板'):t('Auto','自动')} · {r.retries} {t(r.retries===1?'retry':'retries','次重试')}{r.budget?' · $'+r.budget:''}{r.layout?t(' · Manual split',' · 手动拆单'):''}</small>}
            <small>{new Date(entry.at).toLocaleString()}</small>
          </div>
          <Button size="sm" disabled={disabled} onClick={()=>restore(entry)}>{t('Load','载入')}</Button>
          <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>remove(shelf,entry.id)}>{t('Remove','移除')}</Button>
        </div>;
      })}</div>
    </div>
  </Disclosure></div>;
}
