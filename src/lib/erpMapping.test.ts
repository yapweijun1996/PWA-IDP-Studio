import { it,expect } from 'vitest';
import { erpMapping, mapInvoice } from './erpMapping';

it('maps header and row fields, keeps the external identity and leaves source values alone',()=>{
  const draft={external_id:'job/1',supplier_name:'  Maple  ',invoice_date:'2026-10-26',line_items:[{stock_code:' ab ',amount:'3.1'}]};
  const mapping=erpMapping({header:{invoice_date:{name:'date',transform:'date_compact'},supplier_name:{name:'vendor',transform:'trim'},line_items:'lines'},
    line:{stock_code:{name:'sku',transform:'upper'},amount:{name:'subtotal',transform:'decimal_text'}}});
  expect(mapInvoice(mapping,draft)).toEqual({external_id:'job/1',date:'20261026',vendor:'Maple',lines:[{sku:'AB',subtotal:'3.10'}]});
  expect(draft.line_items[0].stock_code).toBe(' ab ');
});

it('rejects unknown transformations, conflicting names and identity transformations',()=>{
  for(const header of [{invoice_no:'currency'},{external_id:{name:'id',transform:'upper'}},{supplier_name:{name:'n',transform:'eval'}},
    {invoice_no:'__proto__'},{line_items:{name:'items',transform:'trim'}}]) expect(()=>erpMapping({header})).toThrow();
});

it('refuses lossy amounts and impossible dates',()=>{
  const names=erpMapping({header:{invoice_date:{name:'date',transform:'date_compact'},total_amount:{name:'amount',transform:'decimal_text'}}});
  expect(()=>mapInvoice(names,{total_amount:'1.009'})).toThrow();
  expect(()=>mapInvoice(names,{invoice_date:'2026-02-30'})).toThrow();
  expect(mapInvoice(names,{total_amount:'9007199254740993.9'})).toEqual({amount:'9007199254740993.90'});
});

it('requires explicit mapping for additional fields and preserves current payloads by default',()=>{
  const draft={ship_to:'Warehouse',line_items:[{row_no:1}]};
  expect(mapInvoice(erpMapping(),draft)).toEqual({line_items:[{}]});
  expect(mapInvoice(erpMapping({header:{ship_to:'destination'},line:{row_no:'position'}}),draft))
    .toEqual({destination:'Warehouse',line_items:[{position:1}]});
});

it('only projects explicitly selected scalar custom fields on headers and rows',()=>{
  const draft={site_code:' west ',memo:'private',line_items:[{bin_code:'0007',memo:'private'}]};
  expect(mapInvoice(erpMapping(),draft)).toEqual({line_items:[{}]});
  const mapping=erpMapping({header:{site_code:{custom:true,name:'site',transform:'upper'}},
    line:{bin_code:{custom:true,name:'bin',transform:'keep'}}});
  expect(mapInvoice(mapping,draft)).toEqual({site:'WEST',line_items:[{bin:'0007'}]});
  expect(()=>mapInvoice(mapping,{site_code:{nested:true}})).toThrow();
  expect(()=>mapInvoice(mapping,{line_items:[{bin_code:[1]}]})).toThrow();
  expect(mapInvoice(mapping,Object.create({site_code:'inherited'}))).toEqual({});
});

it('rejects reserved and implicit custom sources',()=>{
  const rule={custom:true,name:'code',transform:'keep'};
  for(const key of ['constructor','__proto__','prototype','external_id','line_items','document_type','a.b','a'.repeat(65),'invoice_no']){
    expect(()=>erpMapping({header:{[key]:rule}})).toThrow();
  }
  expect(()=>erpMapping({header:{site_code:'site'}})).toThrow();
  expect(()=>erpMapping({header:{site_code:{...rule,name:'invoice_no'}}})).toThrow();
});
