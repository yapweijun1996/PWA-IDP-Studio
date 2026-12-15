import { useEffect, useState } from 'react';
import { Button, Field, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { createPageSource } from '../../lib/agent/pageSource';
import { pageManifest, type RenderedPage } from '../../lib/pdf';
import { dividePages, groupLabels } from '../../lib/playgroundPages';
import type { TestInput } from '../../lib/playgroundBatch';
import type { Batch } from '../../contract/types';
import { Source } from './Source';

// The batch report only needs source links. Release extracted fields and evidence after scoring.
export function batchBoundaries(batch:Batch) {
  return {
    count:batch.transactions.length,
    documents:batch.documents.map(doc=>({
      id:doc.document_id,pages:doc.page_refs.map(p=>p.page_number),
      references:batch.transactions.filter(tx=>tx.document_id===doc.document_id).map(tx=>tx.business_key || tx.transaction_id),
    })),
  };
}

export function BatchSplitter({item,update,batch}:{
  item:TestInput;update:(layouts:TestInput['layouts'])=>void;batch?:ReturnType<typeof batchBoundaries>;
}) {
  const {t}=useLocale();
  const {file,layouts}=item;
  const [page,go]=useState(1);
  const [pages,setPages]=useState<Awaited<ReturnType<typeof pageManifest>>>([]);
  const [image,display]=useState<RenderedPage>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    void pageManifest(file).then(p=>{if(live){setPages(p);fail(!p.length);}}).catch(()=>{if(live) fail(true);});
    return ()=>{live=false;};
  },[file]);
  useEffect(()=>{
    if(!pages.length) return;
    let live=true;
    fail(false);display(undefined);
    void (async()=>{
      const source=await createPageSource(file,{maxPages:pages.length});
      try {
        const image=await source.render(page,{maxSide:1400});
        if(live) display(image);
      } finally { await source.dispose(); }
    })().catch(()=>{if(live) fail(true);});
    return ()=>{live=false;};
  },[file,page,pages]);
  const {parts,groups}=dividePages(pages,layouts??{});
  return <div className="pg-stack">
    {failed && <Notice tone="error">{t('Cannot preview this page.','无法预览本页。')}</Notice>}
    {!failed && !image && <small>{t('Preparing local preview…','正在准备本机预览…')}</small>}
    {!!pages.length && <>
      {pages.length>1 && <Field label={t('Go to page','跳转至页码')}><Select value={page} onChange={e=>go(Number(e.target.value))}>
        {pages.map(({page_number:n})=><option key={n} value={n}>{n}{layouts?.[n]?.start && t(' · New document',' · 新单据')}</option>)}
      </Select></Field>}
      {layouts ? <div className="ds-row">
        <strong>{t('Planned documents','预计单据')} · {groups.length}</strong>
        {groups.map(([first],i)=><Button key={first} size="sm" onClick={()=>go(parts[first-1].original)}>
          {t('Document','单据')} {i+1} · p{groupLabels([[first]],parts)[0]}
        </Button>)}
      </div> : <small>{t('Automatic grouping. Enable manual split to mark new documents or divide a page.','默认自动分组。开启手动拆单后，可标记新单据或拆分同一页。')}</small>}
      {batch && <div className="pg-stack">
        <strong>{t('Extracted transactions','已提取交易')} · {batch.count}</strong>
        {batch.documents.map(doc=>{
          const refs=doc.pages;
          const [label]=groupLabels([refs],parts);
          return <div key={doc.id} className="ds-row">
            <Button size="sm" disabled={!refs.length} onClick={()=>go(parts[refs[0]-1].original)}>{t('Pages','页码')} {label}</Button>
            <small>{doc.references.join(' · ')}</small>
          </div>;
        })}
      </div>}
      <Source key={page} name={file.name} page={page} length={pages.length} go={go} image={image?.page===page?image:undefined}
        manual={!!layouts} toggle={on=>update(on?{}:undefined)} layout={layouts?.[page]??{}}
        update={layout=>update({...layouts,[page]:layout})} groups={groupLabels(groups,parts)}/>
    </>}
  </div>;
}
