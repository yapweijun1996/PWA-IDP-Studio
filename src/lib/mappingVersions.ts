import { erpMapping, type Mapping } from './erpMapping';

export const MAPPING_KEY='idp-studio.erp-mapping-versions.v1';
interface Revision { number:number; at:number; mapping:Mapping }

export function mappingVersions():Revision[] {
  const values=JSON.parse(localStorage.getItem(MAPPING_KEY)??'[]');
  if (!Array.isArray(values)) throw new Error('Invalid mapping history');
  return values.slice(0,20).map(({number,at,mapping})=>{
    if (!Number.isSafeInteger(number) || number<1 || !Number.isFinite(at)) throw new Error('Invalid revision');
    return {number,at,mapping:erpMapping(mapping)};
  });
}

export function saveMapping(mapping:Mapping,expectedHead:number) {
  const history=mappingVersions();
  const head=history[0];
  if ((head?.number??0)!==expectedHead) throw new Error('Mapping changed');
  const snapshot=erpMapping(mapping);
  if (JSON.stringify(head?.mapping)===JSON.stringify(snapshot)) return history;
  const next=[{number:expectedHead+1,at:Date.now(),mapping:snapshot},...history].slice(0,20);
  localStorage.setItem(MAPPING_KEY,JSON.stringify(next));
  return next;
}
