// Synthetic raster fixtures, drawn from text. No source invoice or customer data is used.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
const root='public/playground/scans/';
await mkdir(root,{recursive:true});
const font=process.env.IDP_FIXTURE_FONT ?? '/System/Library/Fonts/STHeiti Medium.ttc';
if (!GlobalFonts.registerFromPath(font,'FixtureCJK')) throw new Error('Set IDP_FIXTURE_FONT to a CJK font path');
const suite=[];
for(const [index,name] of ['scan','blur','bilingual'].entries()){
  const canvas=createCanvas(960,1180);
  const c=canvas.getContext('2d');
  const bilingual=index===2;
  c.fillStyle='#ddd'; c.fillRect(0,0,960,1180);
  c.translate(480,590); c.rotate(index===1?-.047:.009); c.translate(-480,-590);
  c.fillStyle='#fff';c.fillRect(26,32,908,1110);
  const text=(x,y,value,n=26)=>{
    c.fillStyle='#191919';c.font=n+'px FixtureCJK';c.fillText(value,x,y);
  };
  const rule=y=>{c.fillRect(64,y,830,2);};
  const invoice_no='PI-80'+(index+1);
  text(64,132,bilingual?'采购发票  PURCHASE INVOICE':'PURCHASE INVOICE',42);
  rule(163);
  text(64,245,(bilingual?'供应商 Supplier':'Supplier')+'   Maple Sample Supply');
  text(64,302,(bilingual?'发票号 Invoice No.':'Invoice No.')+'   '+invoice_no);
  text(64,359,(bilingual?'日期 Date':'Invoice Date')+'   2026-10-26');
  text(64,416,(bilingual?'币种 Currency':'Currency')+'   MYR');
  const cells=(y,values)=>values.forEach((v,i)=>text([64,410,560,770][i],y,v,23));
  cells(535,bilingual?['品名 Description','数量 Qty','单价 Price','金额 Total']:['Description','Qty','Unit price','Amount']);
  rule(555);
  const line_items=[{description:bilingual?'台灯':'Desk lamp',quantity:2,unit_price:40,amount:80},
    {description:bilingual?'文件夹':'Folder',quantity:4,unit_price:5,amount:20}];
  line_items.forEach((r,i)=>cells(615+64*i,[r.description,String(r.quantity),r.unit_price.toFixed(2),r.amount.toFixed(2)]));
  rule(723);
  text(380,805,bilingual?'总额 Grand total MYR':'Grand total MYR',28);text(770,805,'100.00',28);
  text(64,1090,'SYNTHETIC SAMPLE   /   1 of 1',18);
  const final=createCanvas(960,1180);
  const f=final.getContext('2d');
  if(index===1) f.filter='blur(2.1px)';
  f.drawImage(canvas,0,0);
  const raster=f.getImageData(0,0,960,1180);
  let seed=31415;
  for(let i=0;i<raster.data.length;i+=4) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=(seed/4294967296-.5)*(index===0?40:8);
    const shade=index===1?1-.26*(i/4%960)/960:1;
    for(let j=0;j<3;j++) raster.data[i+j]=raster.data[i+j]*shade+noise;
  }
  f.putImageData(raster,0,0);
  const bytes=final.toBuffer('image/jpeg',index===1?62:83);
  await writeFile(root+name+'.jpg',bytes);
  suite.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),answers:[
    {invoice_no,invoice_date:'2026-10-26',currency:'MYR',supplier_name:'Maple Sample Supply',total_amount:100,line_items},
  ]});
}
await writeFile(root+'suite.json',JSON.stringify(suite,null,2)+'\n');
