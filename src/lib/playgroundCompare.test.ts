import { expect, it } from 'vitest';
import { buildBatch } from '../contract/build';
import { invoiceInput } from '../contract/fixtures';
import { clientExamples } from './clientExamples';
import { fieldLocations, regionFromPoints, validRegion } from './fieldRegion';
import { exportProfiles, parseProfileImport } from './profiles';
import { dividePages } from './playgroundPages';
import { flatten, invoiceAnswers, scoreAnswers, valuesOf } from './playgroundCompare';
import type { ExtractionProfile } from './agent/contract';

const template: ExtractionProfile = {
  id: 'test', name: 'Test', rowFields: [],
  fields: [{ key: 'invoice_no', type: 'code', label: 'Invoice', region: {page: 1, bbox: [550,100,750,400]} }],
};

it('normalizes reversed drags and constrains their coordinates to the original', () => {
  expect(regionFromPoints(2, [1.1,.55], [-.2,.1])).toEqual({page:2, bbox:[100,0,550,1000]});
  expect(regionFromPoints(1, [.5,.5], [.5,.3])).toBeUndefined();
  expect(validRegion({page:0,bbox:[0,0,1,1]})).toBe(false);
  expect(validRegion({page:1,bbox:[0,0,1,1001]})).toBe(false);
});

it('retains valid physical regions during template exchange and rejects inverted ones', () => {
  const encoded = exportProfiles([template]);
  expect(parseProfileImport(encoded).profiles[0].fields).toEqual(template.fields);
  expect(parseProfileImport(encoded.replace('550','900')).errors.length).toBeGreaterThan(0);
});

it('maps a physical field to a virtual page without changing the template', () => {
  const pages = [{page_number:1,width:800,height:1000}];
  const parts = dividePages(pages, {1:{cuts:[50]}}).parts;
  const located = fieldLocations(template, parts);
  expect(located.invalid).toEqual([]);
  expect(located.profile.fields[0].region).toEqual({page:2,bbox:[100,100,500,400]});
  expect(template.fields[0].region?.page).toBe(1);
  expect(fieldLocations(template, dividePages(pages,{1:{cuts:[60]}}).parts).invalid).toEqual(['invoice_no']);
  expect(fieldLocations(template, []).invalid).toEqual(['invoice_no']);
});

it('scores grouped references against flat transactions in row and document order', () => {
  const ref = flatten([{document:{id:'A'}, rows:[{quantity:1}], footer:{total_amount:'1,000.00'}}, {id:'B'}]);
  const data = flatten([{id:'A', line_items:[{quantity:'1.00'}], total_amount:1000}, {id:'B'}]);
  expect(scoreAnswers(ref,data)).toEqual({correct:5,total:5});
  expect(scoreAnswers(ref,flatten({id:'B',line_items:[]}))).toEqual({correct:0,total:5});
  expect(scoreAnswers(invoiceAnswers,invoiceAnswers)).toEqual({correct:15,total:15});
  expect(scoreAnswers(invoiceAnswers, {...invoiceAnswers,'[1].total_amount':'120.00'}).correct).toBe(14);
});

it('isolates non-standard keys and rejects empty answers', () => {
  expect(Object.keys(flatten({'a.b':1, a:{b:2}}))).toEqual(['[1]["a.b"]','[1].a.b']);
  for (const input of [[],null,{},'abc',[false]]) expect(()=>flatten(input)).toThrow();
});

it('keeps model identifiers safe across generated clients and references templates only when used', () => {
  for (const value of ['','a\nX-Provider: test',"a';exit",'x$(echo)']) {
    expect(()=>clientExamples('openai',value,false)).toThrow();
  }
  for (const targeted of [true,false]) {
    const clients = clientExamples('openrouter','vendor/model:free',targeted);
    for (const code of Object.values(clients)) {
      expect(code).toContain('vendor/model:free');
      expect(code).toContain('IDP_API_KEY');
      expect(code.includes('profile.json')).toBe(targeted);
    }
  }
});

it('compares statement entries to the grouped document type and zero repeating rows', () => {
  const input = invoiceInput();
  input.output.document_type = 'statement';
  const batch = buildBatch(input);
  expect(batch.transactions[1].transaction_type).toBe('statement_entry');
  const values = valuesOf({batch, provider:'openai', model:'test', ms:0, usage:{requests:1,input:0,output:0}});
  const expected = flatten([{}, {document_type:'statement',document:{},rows:[],footer:{}}]);
  expect(scoreAnswers(expected,values)).toEqual({correct:2,total:2});
});
