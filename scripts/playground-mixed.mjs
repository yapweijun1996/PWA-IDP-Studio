// Fixed, fictional print data. The answers below are supplied only to the scorer.
import { assemble } from './e2e/pdf.mjs';

function pdf(title,lines) {
  const text=(x,y,size,s)=>`BT /F1 ${size} Tf ${x} ${y} Td (${s}) Tj ET`;
  const stream=[
    text(40,775,22,title),'40 755 m 555 755 l S',
    ...lines.flatMap((line,i)=>line.split('|').map((s,j)=>text(40+j*104,714-34*i,12,s))),
    text(40,50,10,'Fictional sample for software evaluation'),
  ].join('\n')+'\n';
  return assemble([
    '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);
}
export const mixedCases=[
  {name:'order',bytes:pdf('PURCHASE ORDER',[
    'PO no: PO-701','PO date: 2026-11-05','Supplier: Amber Sample','Currency: MYR','',
    'Stock code|Description|Quantity|Unit price|Amount','BX-07|Small box|3|12.00|36.00','GT-02|Green tape|2|7.00|14.00','Total amount: 50.00',
  ]),answers:[{document_type:'purchase_order',po_no:'PO-701',po_date:'2026-11-05',supplier_name:'Amber Sample',currency:'MYR',total_amount:50,
    line_items:[{stock_code:'BX-07',description:'Small box',quantity:3,unit_price:12,amount:36},{stock_code:'GT-02',description:'Green tape',quantity:2,unit_price:7,amount:14}]}]},
  {name:'delivery',bytes:pdf('DELIVERY ORDER',[
    'DO no: DO-042','Delivery date: 2026-11-07','Customer: Demo Depot','PO no: PO-701','',
    'Stock code|Description|Quantity|UOM','BX-07|Small box|3|PCS','GT-02|Green tape|2|ROLL',
  ]),answers:[{document_type:'delivery_order',do_no:'DO-042',delivery_date:'2026-11-07',customer_name:'Demo Depot',po_no:'PO-701',
    line_items:[{stock_code:'BX-07',description:'Small box',quantity:3,uom:'PCS'},{stock_code:'GT-02',description:'Green tape',quantity:2,uom:'ROLL'}]}]},
  {name:'quote',bytes:pdf('QUOTATION',[
    'Quotation no: Q-008','Quotation date: 2026-11-02','Supplier: Maple Sample','Currency: SGD','',
    'Description|Quantity|Unit price|Amount','Desk tray|4|15.50|62.00','Total amount: 62.00',
  ]),answers:[{document_type:'quotation',quotation_no:'Q-008',quotation_date:'2026-11-02',supplier_name:'Maple Sample',currency:'SGD',total_amount:62,
    line_items:[{description:'Desk tray',quantity:4,unit_price:15.5,amount:62}]}]},
  {name:'statement',bytes:pdf('STATEMENT OF ACCOUNT',[
    'Supplier: Demo Paper','Statement date: 2026-11-30','Currency: MYR','Opening balance: 50.00','',
    'Date|Reference|Debit|Credit|Balance','2026-11-03|INV-311|75.00||125.00','2026-11-09|PAY-009||30.00|95.00','Closing balance: 95.00',
  ]),answers:[{document_type:'statement',statement_date:'2026-11-30',currency:'MYR',opening_balance:50,closing_balance:95},
    {date:'2026-11-03',reference:'INV-311',debit:75,balance:125},{date:'2026-11-09',reference:'PAY-009',credit:30,balance:95}]},
  {name:'credit',bytes:pdf('CREDIT NOTE',[
    'Credit note no: CN-088','Credit note date: 2026-11-10','Supplier: Amber Sample','Currency: MYR','',
    'Description|Quantity|Unit price|Amount','Returned box|2|12.00|24.00','Total amount: 24.00',
  ]),answers:[{document_type:'credit_note',credit_note_no:'CN-088',credit_note_date:'2026-11-10',supplier_name:'Amber Sample',currency:'MYR',total_amount:24,
    line_items:[{description:'Returned box',quantity:2,unit_price:12,amount:24}]}]},
  {name:'inspection',bytes:pdf('SITE INSPECTION',[
    'Visit code: 0007','Visit date: 2026-11-13','Site: Demo Hall','',
    'Sensors','Station|Reading','A1|25','B2|28','','Visitors','Guest|Badge code','Alex|0042','Kim|0088',
  ]),answers:[{document_type:'unknown',visit_code:'0007',visit_date:'2026-11-13',site:'Demo Hall',
    line_items:[{table_name:'Sensors',station:'A1',reading:25},{table_name:'Sensors',station:'B2',reading:28},
      {table_name:'Visitors',guest:'Alex',badge_code:'0042'},{table_name:'Visitors',guest:'Kim',badge_code:'0088'}]}]},
];
