import {expect,it} from 'vitest';
import {appendFields,importDesign,invoiceProfile,outputShape} from './schemaDesign';
import {exportProfiles,validateProfile} from './profiles';
import {readExamples} from './clientExamples';

const blank={id:'new',name:'Shipment',fields:[],rowFields:[]};

it('combines selections in source order, leaves presets unchanged and previews both transaction modes',()=>{
  const info=appendFields(blank,'info',['transaction_date','document_no']);
  const rows=appendFields(info,'rows',['row_no','unit_price','row_no']);
  const all=appendFields(rows,'footer',['gst_amount']);
  expect(validateProfile(all)).toEqual([]);
  expect(outputShape(all)).toEqual({document_no:'code',transaction_date:'date',gst_amount:'amount',line_items:[{row_no:'integer',unit_price:'amount'}]});
  expect(outputShape({...all,rowsAsTransactions:true})).toEqual([{document_no:'code',transaction_date:'date',gst_amount:'amount'},{row_no:'integer',unit_price:'amount'}]);
  expect(appendFields(all,'info',['document_no'])).toEqual(all);
  expect(blank.fields).toHaveLength(0);
  expect(()=>appendFields(invoiceProfile,'info',['document_no','transaction_date','remarks'])).toThrow();
});

it('imports a single profile or exported template as a draft and rejects invalid or ambiguous imports',()=>{
  for(const json of [JSON.stringify(invoiceProfile),exportProfiles([invoiceProfile])]){
    expect(importDesign(json)).toEqual({...invoiceProfile,id:'new',builtin:false});
  }
  for(const json of ['{',exportProfiles([invoiceProfile,invoiceProfile]),JSON.stringify(blank),
    ...['constructor','prototype','line_items','document_type'].map(key=>JSON.stringify({...blank,fields:[{key,type:'text',label:'Name'}]}))])
    expect(()=>importDesign(json)).toThrow();
});

it('limits generated reads to supported local paths without including a live job ID',()=>{
  for(const endpoint of ['jobs','capabilities','health'] as const){
    for(const code of Object.values(readExamples(endpoint,8788))){
      expect(code).toContain('8788');
      expect(code.includes('IDP_API_KEY')).toBe(endpoint!=='health');
      expect(code).not.toContain('POST');
    }
  }
  expect(()=>readExamples('jobs',65536)).toThrow();
  expect(()=>readExamples('other' as 'jobs',8787)).toThrow();
});
