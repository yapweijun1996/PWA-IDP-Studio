// Fictional suppliers with different table structures and capture resolutions.
import { createCanvas } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
const root='public/playground/vendors/';
await mkdir(root,{recursive:true});
const suite=[];
for (const [layout,name,supplier_name,invoice_no,width,items] of [
  ['table','harbor','Harbor Paper Sample','HP-718',840,[['Paper pack',5,18],['Labels',2,12]]],
  ['slip','cedar','Cedar Tools Sample','CT-825',380,[['Drill bit',3,19],['Tape',6,4],['Brush',2,7]]],
  ['cards','orchid','Orchid Lighting Sample','OL-937',460,[['LED panel',4,56],['Power cord',3,12]]],
]) {
  const slip=layout==='slip', cards=layout==='cards';
  const w=slip?620:1000,h=slip?1120:1080;
  const c=createCanvas(w,h).getContext('2d');
  const rect=(x,y,width,height,color)=>{c.fillStyle=color;c.fillRect(x,y,width,height);};
  const text=(x,y,value,size=30,align='left',color='#172331')=>{
    c.font='bold '+size+'px sans-serif';c.fillStyle=color;c.textAlign=align;c.fillText(String(value),x,y);
  };
  const line_items=items.map(([description,quantity,unit_price])=>({description,quantity,unit_price,amount:quantity*unit_price}));
  const total_amount=line_items.reduce((s,r)=>s+r.amount,0);
  rect(0,0,w,h,'#fff');
  if(slip){
    text(w/2,85,'PURCHASE INVOICE',39,'center');
    text(w/2,166,'Supplier',25,'center');text(w/2,215,supplier_name,36,'center');
    text(34,305,'Invoice No.');text(w-34,305,invoice_no,32,'right');
    text(34,373,'Date');text(w-34,373,'2026-11-04',30,'right');
    rect(34,413,w-68,3,'#161616');
    line_items.forEach((r,i)=>{
      text(34,475+i*120,r.description,36);text(46,520+i*120,r.quantity+' x MYR '+r.unit_price.toFixed(2));
      text(w-34,520+i*120,r.amount.toFixed(2),32,'right');
    });
    rect(34,830,w-68,3,'#161616');
    text(34,917,'TOTAL MYR');text(w-34,917,total_amount.toFixed(2),45,'right');
  }else{
    const ink=cards?'#49346b':'#104e61';
    rect(0,0,w,145,ink);
    text(52,92,'PURCHASE INVOICE',46,'left','#fff');
    text(948,92,invoice_no,40,'right','#fff');
    text(52,223,'Supplier',26);text(52,282,supplier_name,37);
    text(948,223,'Invoice date',26,'right');text(948,282,'04 Nov 2026',33,'right');
    text(52,350,'Invoice No.   '+invoice_no,28);
    if(cards){
      line_items.forEach((r,i)=>{
        const y=410+i*182;
        rect(52,y,896,158,'#efeaf7');
        text(80,y+61,r.description,40);text(80,y+120,'Qty '+r.quantity+'     Unit price MYR '+r.unit_price.toFixed(2),29);
        text(917,y+108,r.amount.toFixed(2),38,'right');
      });
    }else{
      const cells=(y,row)=>row.forEach((value,i)=>text([74,540,726,929][i],y,value,31,i?'right':'left'));
      rect(52,420,896,88,'#dcecf4');
      cells(476,['Description','Unit price','Qty','Amount']);
      line_items.forEach((r,i)=>cells(572+i*92,[r.description,r.unit_price.toFixed(2),r.quantity,r.amount.toFixed(2)]));
    }
    rect(52,797,896,4,ink);
    text(52,900,'Grand total MYR',42);text(940,900,total_amount.toFixed(2),52,'right',ink);
  }
  text(w/2,h-44,'SYNTHETIC TEST DOCUMENT',22,'center');
  const output=createCanvas(width,Math.round(width*h/w));
  output.getContext('2d').drawImage(c.canvas,0,0,width,output.height);
  const bytes=output.toBuffer('image/jpeg',cards?40:slip?56:85);
  await writeFile(root+name+'.jpg',bytes);
  suite.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),answers:[
    {invoice_no,invoice_date:'2026-11-04',currency:'MYR',supplier_name,total_amount,line_items},
  ]});
}
await writeFile(root+'suite.json',JSON.stringify(suite,null,2)+'\n');
