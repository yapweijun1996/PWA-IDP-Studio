import defaults from '../../server/erp.mapping.json';

// These fields are opt-in so existing ERP payloads retain their shape.
export const extraFields={
  header:['supplier_invoice_no','due_date','address','bill_to','ship_to','payment_terms'],
  line:['row_no','stock_description'],
};
export const transforms=['keep','trim','upper','lower','date_compact','decimal_text'] as const;
export type Transform=typeof transforms[number];
export type Section='header'|'line';
export type Rule=string|{name:string;transform:Transform};
export type Mapping=Record<Section,Record<string,Rule>>;
export const ruleName=(rule:Rule)=>typeof rule==='string' ? rule : rule.name;

export function erpMapping(input:unknown={}):Mapping {
  const result:Mapping=structuredClone(defaults);
  if (!input || typeof input!=='object' || Array.isArray(input)) throw new Error('Invalid mapping');
  for (const [section,fields] of Object.entries(input)) {
    if ((section!=='header' && section!=='line') || !fields || typeof fields!=='object' || Array.isArray(fields)) throw new Error('Invalid section');
    for (const [key,value] of Object.entries(fields)) {
      if (!Object.hasOwn(defaults[section],key) && !extraFields[section].includes(key)) throw new Error('Invalid source');
      const rule=value as Rule;
      if (!rule || (typeof rule!=='string' && (typeof rule!=='object' || !transforms.includes(rule.transform)
        || Object.keys(rule).some(k=>k!=='name' && k!=='transform') || ['external_id','line_items'].includes(key)))) throw new Error('Invalid rule');
      const name=ruleName(rule);
      if (typeof name!=='string'|| !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) || name in Object.prototype) throw new Error('Invalid destination');
      result[section][key]=rule;
    }
    const names=Object.values(result[section]).map(ruleName);
    if (new Set(names).size!==names.length) throw new Error('Duplicate destination');
  }
  return result;
}

function convert(rule:Rule,value:unknown) {
  if (typeof rule==='string' || rule.transform==='keep') return value;
  const text=String(value).trim();
  switch(rule.transform) {
    case 'trim':return text;
    case 'upper':return text.toUpperCase();
    case 'lower':return text.toLowerCase();
    case 'date_compact': {
      if (/^\d{4}-\d\d-\d\d$/.test(text) && new Date(text).toISOString().slice(0,10)===text) return text.replaceAll('-','');
      break;
    }
    case 'decimal_text': {
      if (/^-?\d+(\.\d{1,2})?$/.test(text)) {
        const [integer,fraction='']=text.split('.');
        return integer+'.'+fraction.padEnd(2,'0');
      }
      break;
    }
  }
  throw new Error('Invalid value for conversion');
}

function project(rules:Record<string,Rule>,source:Record<string,unknown>) {
  return Object.fromEntries(Object.entries(rules).flatMap(([key,rule])=>source[key]==null?[]:[[ruleName(rule),convert(rule,source[key])]]));
}
export function mapInvoice(mapping:Mapping,draft:Record<string,unknown>) {
  const line_items=Array.isArray(draft.line_items) ? draft.line_items.map(row=>project(mapping.line,row)) : undefined;
  return project(mapping.header,{...draft,line_items});
}
