import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Notice, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import { conditions, maxBranches, outputs, validGraph, type Branch, type Decision, type Graph } from '../../lib/workflow';
import { useConditionLabel } from './Branches';

type Port={id:string;side:'yes'|'no'};
const entry={id:'start',x:16,y:44};
export function Canvas({graph,set,actions}:{graph:Graph;set:(v:Graph)=>void;actions:Record<Branch['then'],string>}) {
  const {t}=useLocale(), label=useConditionLabel();
  const [port,pick]=useState<Port>();
  const drag=useRef<{x:number;y:number}|undefined>(undefined);
  const {nodes,start}=graph;
  const exits=outputs.map((id,i)=>({id,x:Math.max(620,...nodes.map(n=>n.x+290)),y:30+110*i}));
  function update(id:string,patch:Partial<Decision>){
    set({...graph,nodes:nodes.map(n=>n.id===id?{...n,...patch}:n)});
  }
  function connect(target:string) {
    if(!port) return;
    if(port.id===entry.id) set({...graph,start:target});
    else update(port.id,{[port.side]:target});
    pick(undefined);
  }
  function add() {
    const id=Array.from({length:maxBranches},(_,i)=>'n'+i).find(id=>!nodes.some(n=>n.id===id))!;
    let slot=0;
    const location=()=>({x:210+(slot%2)*264,y:20+Math.floor(slot/2)*220});
    while(slot<19 && nodes.some(n=>Math.abs(n.x-location().x)<226 && Math.abs(n.y-location().y)<210)) slot++;
    const n={id,...location(),when:'with_rows' as const,yes:'raw',no:start};
    set({start:id,nodes:[...nodes,n]});
    requestAnimationFrame(()=>canvas.current?.parentElement?.querySelector<HTMLElement>('[data-node="'+id+'"] select')?.focus());
    pick(undefined);
  }
  function remove(id:string) {
    const unlink=(to:string)=>to===id?'':to;
    set({start:unlink(start),nodes:nodes.filter(n=>n.id!==id).map(n=>({...n,yes:unlink(n.yes),no:unlink(n.no)}))});
    pick(undefined);
  }
  function move(id:string,x:number,y:number){
    update(id,{x:Math.round(Math.max(0,Math.min(1400,x))),y:Math.round(Math.max(0,Math.min(2200,y)))});
  }
  const targets=[...nodes,...exits];
  const canvas=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const board=canvas.current!;
    const context=board.getContext('2d');
    if(!context) return;
    const draw=()=>{
      context.clearRect(0,0,board.width,board.height);
      context.strokeStyle=getComputedStyle(board).color;
      context.lineWidth=2;
      const rect=board.getBoundingClientRect();
      for(const button of board.parentElement!.querySelectorAll<HTMLElement>('[data-to]')){
        const to=targets.find(node=>node.id===button.dataset.to);
        if(!to) continue;
        const point=button.getBoundingClientRect();
        const x=point.right-rect.left,y=point.top+point.height/2-rect.top;
        context.setLineDash(button.dataset.side==='no'?[5,4]:[]);
        context.beginPath();
        context.moveTo(x,y);
        const bend=to.x>x?Math.min(74,(to.x-x)/2):74;
        context.bezierCurveTo(x+bend,y,to.x-bend,to.y+30,to.x,to.y+30);
        context.stroke();
      }
    };
    const obs=new ResizeObserver(draw);
    obs.observe(board);
    const theme=new MutationObserver(draw);
    theme.observe(document.documentElement,{attributes:true});
    draw();
    return ()=>{obs.disconnect();theme.disconnect();};
  });
  function source(id:string,side:Port['side'],name:string,to:string) {
    const selected=port?.id===id && port.side===side;
    return <Button size="sm" data-to={to} data-side={side} aria-pressed={selected} onClick={()=>pick(selected?undefined:{id,side})}>
      {name} → {outputs.find(k=>k===to)?[t('Grouped','分组'),t('Raw','原始'),t('ERP','ERP'),t('Hold','暂停')][outputs.findIndex(k=>k===to)]:to||'?'}</Button>;
  }
  return <div className="pg-stack">
    <div className="ds-row">
      <Button disabled={nodes.length>=maxBranches} onClick={add}>{t('Add condition','添加条件')}</Button>
      {port && <Button onClick={()=>connect('')}>{t('Disconnect output','断开连线')}</Button>}
    </div>
    <small aria-live="polite">{port?t('Choose a destination below.','请选择目标节点。'):
      t('Select an arrow, then a destination. Move conditions by dragging their handle or using arrow keys.','点选箭头再选择目标。拖动手柄或用方向键移动条件。')}</small>
    {port && <Select aria-label={t('Connection destination','连接目标')} value="" onChange={event => connect(event.target.value)}>
      <option value="" disabled>{t('Choose a destination','选择目标')}</option>
      {nodes.filter(node => node.id !== port.id).map(node => <option key={node.id} value={node.id}>{label(node.when)} · {node.id}</option>)}
      {outputs.map(id => <option key={id} value={id}>{actions[id]}</option>)}
    </Select>}
    {!validGraph(graph) && <Notice tone="warning">{t('Connect every condition and both exits without loops to enable saving and output.','请连接所有条件及其两个出口并消除循环，再保存或输出。')}</Notice>}
    <div className="pg-board" tabIndex={0}>
      <div style={{position:'relative',width:exits[0].x+226,height:Math.max(476,...nodes.map(n=>n.y+222))}}>
        <canvas aria-hidden="true" ref={canvas} width={exits[0].x+226} height={Math.max(476,...nodes.map(n=>n.y+222))}/>
        <div className="pg-vertex" style={{left:entry.x,top:entry.y,width:176}}>{source(entry.id,'yes',t('Validated','已校验'),start)}</div>
        {nodes.map(n=><div key={n.id} data-node={n.id} className="pg-vertex" style={{left:n.x,top:n.y,width:226}}>
          <div className="ds-row">
            <Button size="sm" disabled={!port||port.id===n.id} onClick={()=>connect(n.id)}>→ {n.id}</Button>
            <Button size="sm" className="pg-grip" aria-label={t('Move','移动')+' '+n.id}
              onPointerDown={e=>{drag.current={x:e.clientX-n.x,y:e.clientY-n.y};e.currentTarget.setPointerCapture(e.pointerId);}}
              onLostPointerCapture={()=>{drag.current=undefined;}}
              onPointerMove={e=>{if(drag.current && e.currentTarget.hasPointerCapture(e.pointerId)) move(n.id,e.clientX-drag.current.x,e.clientY-drag.current.y);}}
              onKeyDown={e=>{
                if(!e.key.startsWith('Arrow')) return;
                e.preventDefault();
                move(n.id,n.x+(e.key==='ArrowRight'?10:e.key==='ArrowLeft'?-10:0),n.y+(e.key==='ArrowDown'?10:e.key==='ArrowUp'?-10:0));
              }}>↕</Button>
            <Button size="sm" aria-label={t('Remove','移除')+' '+n.id} onClick={()=>remove(n.id)}>×</Button>
          </div>
          <Select aria-label={t('Condition','条件')+' '+n.id} value={n.when} onChange={e=>update(n.id,{when:e.target.value as Decision['when']})}>
            {conditions.map(k=><option value={k} key={k}>{label(k)}</option>)}
          </Select>
          {source(n.id,'yes',t('Yes','是'),n.yes)}
          {source(n.id,'no',t('No','否'),n.no)}
        </div>)}
        {exits.map(n=><div key={n.id} className="pg-vertex" style={{left:n.x,top:n.y,width:226}}>
          <Button size="sm" disabled={!port} onClick={()=>connect(n.id)}>→ {actions[n.id]}</Button>
        </div>)}
      </div>
    </div>
  </div>;
}
