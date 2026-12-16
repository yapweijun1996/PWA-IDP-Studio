// Build small, reproducible PDFs and independently specified reference totals.
import { assemble } from './e2e/pdf.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const row = (description, quantity, unit_price) => ({description,quantity,unit_price,amount:quantity*unit_price});
const invoice = (invoice_no, line_items, total_amount, extra={}) => ({
  invoice_no, supplier_name:'Maple Sample Supply', invoice_date:'2026-10-26', currency:'MYR',
  ...extra, total_amount, line_items,
});
const packs = {
  'charges': [invoice('PI-701',[row('Work table',2,325),row('Desk lamp',3,50),row('Office chair',2,100)],1055,
    {subtotal_amount:1000,tax_amount:80,shipping_fee:25,discount_amount:-50})],
  'continuation': [invoice('PI-702',[row('Shelf',2,120),row('Cable tray',1,20),row('Storage box',3,10),row('Wall clock',1,35)],325)],
  'two-invoices': [invoice('PI-703',[row('Monitor stand',2,45)],90),invoice('PI-704',[row('Notebook',4,5),row('Paper pad',1,12)],32)],
};

function render(doc, part, count) {
  const lines=[];
  const text = (x,y,s,size=13) => lines.push(`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`);
  const rule = y => lines.push(`42 ${y} m 550 ${y} l S`);
  text(42,765,'PURCHASE INVOICE',22);
  text(438,765,`Page ${part} of ${count}`);
  rule(750);
  text(42,714,'Supplier: '+doc.supplier_name);
  text(350,714,'Invoice no: '+doc.invoice_no);
  text(42,686,'Bill to: Paper Mill Demo');
  text(350,686,'Invoice date: '+doc.invoice_date);
  text(350,658,'Currency: MYR');
  const cells = (y, values)=>values.forEach((s,i)=>text([42,275,360,470][i],y,s));
  cells(597,['Description','Quantity','Unit price','Amount']); rule(584);
  const rows=doc.line_items.slice((part-1)*3,part*3);
  rows.forEach((r,i)=>cells(550-i*36,[r.description,r.quantity,r.unit_price.toFixed(2),r.amount.toFixed(2)]));
  rule(444);
  if (part<count) text(42,404,'Invoice continues on next page');
  else {
    const amounts = [['Subtotal','subtotal_amount'],['Tax 8%','tax_amount'],['Shipping','shipping_fee'],['Discount','discount_amount'],['Grand total MYR','total_amount']];
    amounts.filter(([,k])=>doc[k]!=null).forEach(([name,k],i)=>{
      text(300,405-i*30,name);text(470,405-i*30,doc[k].toFixed(2));
    });
  }
  text(42,48,'Synthetic document for software tests',10);
  return lines.join('\n')+'\n';
}
const splits=process.argv.includes('--splits');
const continued=packs.continuation[0];
const [short,other]=packs['two-invoices'];
const suites=splits ? {
  'continued-first': {answers:[continued,short],groups:[[1,2],[3]]},
  'continued-last': {answers:[other,continued],groups:[[1],[2,3]]},
  'sandwich': {answers:[continued,short,{...continued,invoice_no:'PI-705'}],groups:[[1,2],[3],[4,5]]},
} : Object.fromEntries(Object.entries(packs).map(([name,answers])=>[name,{answers}]));
const out='public/playground'+(splits?'/splits':'');
await mkdir(out,{recursive:true});
const manifest=[];
for(const [name,{answers,groups}] of Object.entries(suites)) {
  const pages=answers.flatMap(d=>{
    const n=Math.ceil(d.line_items.length/3);
    return Array.from({length:n},(_,i)=>render(d,i+1,n));
  });
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>4+2*i+' 0 R').join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((s,i)=>objects.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+2*i} 0 R >>`,
    `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}endstream`));
  const bytes=assemble(objects);
  await writeFile(out+'/'+name+'.pdf',bytes);
  manifest.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),answers,groups});
}
await writeFile(out+'/suite.json',JSON.stringify(manifest,null,2)+'\n');
