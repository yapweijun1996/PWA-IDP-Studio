import invoice from '../../examples/developer-invoice.json?raw';
import {BUILTIN_PROFILES,type ExtractionProfile,type ProfileField} from './agent/contract';
import {parseProfileImport} from './profiles';
import {reservedSchemaKey} from './playgroundSchema';
import {defaultSection} from './sections';

export const invoiceProfile=parseProfileImport(invoice).profiles[0];
export type FieldGroup='info'|'rows'|'footer';
export const groupOf=(f:ProfileField)=>f.section??defaultSection(f.key,f.type);
const general=BUILTIN_PROFILES.find(p=>p.id==='doc-info-rows')!;
const unique=(fields:ProfileField[])=>[...new Map(fields.map(f=>[f.key,f])).values()];
export const fieldLibrary:Record<FieldGroup,ProfileField[]>={
  info:unique([...general.fields,...invoiceProfile.fields.filter(f=>groupOf(f)==='info')]),
  rows:unique([...general.rowFields,...invoiceProfile.rowFields]),
  footer:[...invoiceProfile.fields.filter(f=>groupOf(f)==='footer'),{key:'gst_amount',label:'GST',section:'footer',type:'amount'}],
};

export function appendFields(profile:ExtractionProfile,group:FieldGroup,keys:string[]) {
  const used=new Set([...profile.fields,...profile.rowFields].map(f=>f.key));
  const added=fieldLibrary[group].filter(f=>keys.includes(f.key)&&!used.has(f.key));
  if(profile.fields.length+profile.rowFields.length+added.length>30) throw new Error('Too many fields');
  const target=group==='rows'?'rowFields':'fields';
  return {...profile,[target]:[...profile[target],...structuredClone(added)]};
}

export function importDesign(json:string):ExtractionProfile {
  const raw=JSON.parse(json);
  const {profiles}=parseProfileImport(raw?.idp_studio_profiles===undefined ?
    JSON.stringify({idp_studio_profiles:1,profiles:[raw]}) : json);
  if(profiles.length!==1 || [...profiles[0].fields,...profiles[0].rowFields].some(f=>reservedSchemaKey(f.key))) throw new Error('Expected one valid template');
  return {...profiles[0],id:'new',builtin:false};
}

// Describe the data keys only. No invented values or source text enter the preview.
export function outputShape(profile:ExtractionProfile) {
  const shape=(fields:ProfileField[])=>Object.fromEntries(fields.map(f=>[f.key,f.type]));
  const header=shape(profile.fields);
  const row=shape(profile.rowFields);
  if(!profile.rowFields.length) return header;
  return profile.rowsAsTransactions?[header,row]:{...header,line_items:[row]};
}
