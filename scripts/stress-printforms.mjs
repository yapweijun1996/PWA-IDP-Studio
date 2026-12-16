// Rebuild fictional A4 fixtures offline with the PrintForm assistant's pinned bundler.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './e2e/cdp.mjs';

const root='public/playground/stress/';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const types=[
  ['purchase_invoice','invoice','PI','Invoice'],
  ['purchase_order','po','PO','PO'],
  ['delivery_order','do','DO','DO'],
  ['quotation','quotation','QT','Quotation'],
];
const money=cents=>Number((cents/100).toFixed(2));
const products=['Cable tie pack','Filter cartridge','Thermal labels','Rack bracket','Seal kit','Rubber sleeve','Desk stand','Carton dividers'];
function generate(index) {
  const group=Math.floor(index/24);
  const [document_type,key,prefix,label]=types[group];
  const variant=index%24;
  const delivery=group===2;
  const date='2026-11-'+String(variant+1).padStart(2,'0');
  const id=prefix+'-'+(70100+index);
  const supplier_name=['Aster Sample Works','Bay Demo Supplies','Cove Test Industries','Fern Sample Lab'][index%4];
  const data={document_type,supplier_name,[key+'_no']:id,[delivery?'delivery_date':key+'_date']:date,
    customer_name:'Orbit Demo Depot'};
  if(group===0 || delivery) data.po_no='PO-'+(1400+index);
  if(group===0) data.due_date=date.replace('11-','12-');
  let cents=0;
  data.line_items=Array.from({length:variant%8===7?28:4+variant%7},(_,i)=>{
    const p=(i+index)%products.length;
    const quantity=2+(i*3+index)%23;
    const row={stock_code:'ST-00'+p,description:products[p],quantity,uom:['PCS','BOX','BAG'][p%3]};
    if(delivery) return {...row,lot_no:'L'+(100+i),ordered_quantity:quantity+i%3};
    const price=495+175*p+index;
    cents+=price*quantity;
    return {...row,unit_price:money(price),amount:money(price*quantity)};
  });
  if(!delivery) {
    const tax=Math.round(cents*0.08);
    Object.assign(data,{currency:variant%2?'MYR':'SGD',subtotal_amount:money(cents),tax_amount:money(tax),
      shipping_fee:15,discount_amount:-10,total_amount:money(cents+tax+500)});
  }
  return {data,id,label,date,delivery,variant};
}

function markup({data:d,id,label,date,delivery,variant:v},license) {
  const layout=Math.floor(v/8), reverse=v%8>=4;
  const theme=['#12514e','#31446e','#843813'][layout];
  const extra=delivery?['lot_no','ordered_quantity']:['unit_price','amount'];
  const columns=[
    ['stock_code','description','quantity','uom',...extra],
    ['description','stock_code','uom','quantity',...extra],
    ['stock_code','uom','quantity','description',...extra],
    ['quantity','uom','stock_code','description',...extra],
  ][v%4];
  const headers={stock_code:'SKU',description:'Description',quantity:delivery?'Delivered':'Qty',uom:'UOM',
    unit_price:'Unit price',amount:'Amount',lot_no:'Lot',ordered_quantity:'Ordered'};
  const cols=columns.map(k=>({description:'1fr',stock_code:'16%',uom:'9%',quantity:'13%'}[k]??'15%'));
  const line=row=>columns.map(k=>'<span>'+(['unit_price','amount'].includes(k)&&row!==headers?row[k].toFixed(2):row[k])+'</span>').join('');
  const totals=delivery?'Check goods on arrival.':[['Subtotal',d.subtotal_amount],['Tax (8%)',d.tax_amount],['Shipping',15],['Discount',-10],['Grand total '+d.currency,d.total_amount]]
    .map(([k,n])=>`<div class="pair"><b>${k}</b><span>${n<0?'('+(-n).toFixed(2)+')':n.toFixed(2)}</span></div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${id}</title><style>
@page{size:A4;margin:0}
body{margin:0;font:13px ${['Arial','Georgia','Verdana'][layout]},sans-serif;color:#172432;font-variant-numeric:tabular-nums}
.brand,.meta,.sign,.pair,.foot{display:flex;justify-content:space-between;gap:12px}
.brand,.foot{flex-direction:${reverse?'row-reverse':'row'};padding:22px 0;border-top:4px solid ${theme};line-height:1.6}
.brand{color:${theme};align-items:center}
strong{display:block;font-size:22px}
.meta{flex-direction:${['row','row-reverse','column'][layout]};padding:15px;background:#f1f4f7;line-height:1.6;margin-bottom:18px}
.line{display:grid;grid-template-columns:${cols.join(' ')};padding:12px 4px;border-bottom:1px solid #b9c5d0;line-height:1.4}
.line span{padding:0 4px;${layout===1?'border-left:1px solid #ccd6df':''}}
.line span:nth-last-child(-n+2){text-align:right}
.title{color:white;background:${theme};font-weight:bold}
.amounts{width:42%}
.pair:last-child{border-top:2px solid ${theme};font-size:16px;font-weight:bold;color:${theme}}
.sign{padding:28px 0 16px}
.num{text-align:right;font-size:11px;padding:8px;color:${theme}}
</style></head><body><!-- ${license} -->
<div class="printform" data-paper-size="A4" data-repeat-footer-pagenum="true">
<div class="pheader"><div class="brand"><div>TEST FORM · ${v+1}<strong>${d.document_type.replaceAll('_',' ').toUpperCase()}</strong></div><div>${label} No <b>${id}</b><br>${delivery?'Delivery':label} Date ${date}</div></div></div>
<div class="pdocinfo"><div class="meta"><div>Supplier<br><b>${d.supplier_name}</b></div><div>Customer<br><b>${d.customer_name}</b><br>Ship to Bay ${v+1}, Example Park</div><div>${d.currency?'Currency '+d.currency+'<br>':''}${d.po_no&&d.po_no!==id?'PO No '+d.po_no+'<br>':''}${d.due_date?'Due date '+d.due_date:'Reference B'+v}</div></div></div>
<div class="prowheader"><div class="line title">${line(headers)}</div></div>
${d.line_items.map((row,i)=>`<div class="prowitem"><div class="line" data-row="${i+1}">${line(row)}</div></div>`).join('\n')}
<div class="pfooter"><div class="foot"><div>Fictional test data<br>Receiving bay ${v+1} · Dock ${v%4+1}</div><div class="amounts">${totals}</div></div><div class="sign"><span>Prepared by __________</span><span>Checked by __________</span><span>Accepted by __________</span></div></div>
<div class="pfooter_pagenum"><div class="num">Page <span data-page-number></span> of <span data-page-total></span></div></div>
</div></body></html>`;
}

// Transcribed from the rendered photos, including quantities actually delivered.
const photos={
  'copper-invoice':{document_type:'purchase_invoice',supplier_name:'Copper Grove Sample',invoice_no:'PI-9021',invoice_date:'2026-11-20',po_no:'PO-4180',currency:'MYR',subtotal_amount:170,shipping_fee:10,discount_amount:-5,total_amount:175,
    line_items:[['CU-003','Brass elbow',4,'PCS',12.5,50],['CU-006','Pipe clamp',6,'PCS',8,48],['CU-055','Seal kit',3,'BOX',24,72]].map(([stock_code,description,quantity,uom,unit_price,amount])=>({stock_code,description,quantity,uom,unit_price,amount}))},
  'teal-order':{document_type:'purchase_order',supplier_name:'蓝叶示例文具',po_no:'PO-8230',po_date:'2026-11-12',currency:'CNY',total_amount:148,
    line_items:[['BL-004','记号笔',8,5,40],['BL-007','笔记本',6,12,72],['BL-061','资料夹',9,4,36]].map(([stock_code,description,quantity,unit_price,amount])=>({stock_code,description,quantity,unit_price,amount}))},
  'blue-delivery':{document_type:'delivery_order',supplier_name:'Delta Sample Works',customer_name:'Orbit Demo Depot',do_no:'DO-6627',delivery_date:'2026-12-05',po_no:'PO-3016',
    line_items:[['DL-19','Filter','C01',30,25,'PCS'],['DL-19','Filter','C02',5,5,'PCS'],['DL-21','Gasket','F07',20,16,'BOX']].map(([stock_code,description,lot_no,ordered_quantity,quantity,uom])=>({stock_code,description,lot_no,ordered_quantity,quantity,uom}))},
  'violet-quote':{document_type:'quotation',supplier_name:'Lilac Demo Design',quotation_no:'QT-0163',quotation_date:'2026-12-08',currency:'SGD',subtotal_amount:604,tax_amount:54.36,total_amount:658.36,
    line_items:[['Wall graphic',2,125,250],['Floor sign',6,35,210],['Window film',3,48,144]].map(([description,quantity,unit_price,amount])=>({description,quantity,unit_price,amount}))},
};

const suite=[];
function record(name,format,answer,pages=1) {
  suite.push({name,format,sha256:hash(readFileSync(root+name+'.'+format)),answers:[answer],groups:[Array.from({length:pages},(_,i)=>i+1)]});
}
const exportHtml=process.argv.includes('--export-html');
async function render() {
  if(exportHtml) mkdirSync('artifacts/printform-html',{recursive:true});
  assert.ok(process.env.PRINTFORM_SKILL,'Set PRINTFORM_SKILL to the create-printform skill directory');
  const skill=resolve(process.env.PRINTFORM_SKILL);
  const license=readFileSync(skill+'/assets/PRINTFORM-LICENSE.txt','utf8');
  assert.equal(hash(readFileSync(skill+'/assets/printform-runtime.js')),'8a2e51ada1a644d3c427a1eb5754fd0a76bf66383d2eed22f58f97e638083f74');
  const b=await launchBrowser();
  const dir=mkdtempSync(resolve(tmpdir(),'idp-pf-'));
  try {
    await b.send('Network.enable');
    await b.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    for(let i=0;i<96;i++) {
      const form=generate(i),name=form.id.toLowerCase();
      const input=dir+'/'+name+'.html',output=dir+'/'+name+'-bundle.html';
      const html=markup(form,license);
      writeFileSync(input,html);
      execFileSync('python3',[skill+'/scripts/bundle_self_contained.py','--input',input,'--output',output],{cwd:skill,stdio:'pipe'});
      await b.navigate(pathToFileURL(output).href);
      await b.wait('!!document.querySelector(".printform_formatter_processed .printform_page")','PrintForm pagination');
      await b.eval('document.fonts.ready.then(()=>true)');
      assert.equal(await b.eval('performance.getEntriesByType("resource").length'),0);
      const pages=await b.eval(`Array.from(document.querySelectorAll('.printform_formatter_processed .printform_page'),p=>({
        lines:Array.from(p.querySelectorAll('[data-row]'),r=>r.outerHTML),
        head:p.querySelector('.brand')?.innerText,title:!!p.querySelector('.line.title'),
        footer:!!p.querySelector('.sign'),num:p.querySelector('.num')?.innerText
      }))`);
      assert.deepEqual(pages.flatMap(p=>p.lines),html.match(/<div class="line" data-row="\d+">.*?<\/div>/g));
      for(const [j,p] of pages.entries()) {
        assert.ok(p.head?.includes(form.id) && (!p.lines.length || p.title),name);
        assert.equal(p.footer,j===pages.length-1);
        assert.equal(p.num,'Page '+(j+1)+' of '+pages.length);
      }
      const pdf=(exportHtml?dir+'/':root)+name+'.pdf';
      writeFileSync(pdf,Buffer.from((await b.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true})).data,'base64'));
      const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'});
      assert.match(info,/Page size:.*A4/);
      assert.equal(Number(info.match(/Pages:\s+(\d+)/)[1]),pages.length);
      if(exportHtml) copyFileSync(output,'artifacts/printform-html/'+name+'.html');
      record(name,'pdf',form.data,pages.length);
    }
  } finally {await b.close();rmSync(dir,{recursive:true,force:true});}
  for(const [name,answer] of Object.entries(photos)) record(name,'jpg',answer);
  if(exportHtml) assert.deepEqual(suite,JSON.parse(readFileSync(root+'suite.json','utf8')));
  else writeFileSync(root+'suite.json',JSON.stringify(suite,null,2)+'\n');
}
if(exportHtml || process.argv.includes('--generate')) await render();
else {
  const manifest=JSON.parse(readFileSync(root+'suite.json','utf8'));
  for(let i=0;i<96;i++) {
    const {data,id}=generate(i);
    const name=id.toLowerCase();
    const pages=Number(execFileSync('pdfinfo',[root+name+'.pdf'],{encoding:'utf8'}).match(/Pages:\s+(\d+)/)[1]);
    const text=execFileSync('pdftotext',['-layout',root+name+'.pdf','-'],{encoding:'utf8'});
    const lines=text.split('\n').filter(line=>line.includes('ST-00'));
    assert.equal(lines.length,data.line_items.length,name);
    assert.ok([id,data.customer_name,data.supplier_name].every(field=>text.includes(field)),name);
    for(const [j,row] of data.line_items.entries()) {
      const tokens=Object.entries(row).map(([key,value])=>['unit_price','amount'].includes(key)?value.toFixed(2):value);
      assert.deepEqual(lines[j].trim().split(/\s+/).sort(),tokens.join(' ').split(' ').sort(),name+' row '+(j+1));
    }
    if(data.currency) {
      const subtotal=data.line_items.reduce((sum,row)=>sum+Math.round(row.quantity*row.unit_price*100),0);
      assert.equal(money(subtotal),data.subtotal_amount);
      assert.equal(money(subtotal+Math.round(100*(data.tax_amount+data.shipping_fee+data.discount_amount))),data.total_amount);
      assert.ok(text.includes(data.total_amount.toFixed(2)),name);
    }
    record(name,'pdf',data,pages);
  }
  for(const [name,answer] of Object.entries(photos)) record(name,'jpg',answer);
  assert.deepEqual(suite,manifest);
}
assert.equal(new Set(suite.map(s=>s.sha256)).size,100);
if(!process.argv.includes('--stress')) console.log({documents:suite.length,pages:suite.reduce((n,s)=>n+s.groups[0].length,0),rows:suite.reduce((n,s)=>n+s.answers[0].line_items.length,0)});
