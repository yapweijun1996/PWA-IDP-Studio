import type { ExtractionProfile, ProfileField, Region } from './agent/contract';
import type { Part } from './playgroundPages';

export function validRegion(value:unknown): value is Region {
  const r=value as Region;
  if (!r || !Number.isSafeInteger(r.page) || r.page<1 || !Array.isArray(r.bbox) || r.bbox.length!==4 ||
      !r.bbox.every(v=>Number.isInteger(v) && v>=0 && v<=1000)) return false;
  const [y,x,b,a]=r.bbox;
  return y<b && x<a && Object.keys(r).every(k=>k==='bbox'||k==='page');
}
export function regionFromPoints(page:number, start:number[], end:number[]):Region|undefined {
  const [x,y,a,b] = [...start,...end].map(n=>Math.round(Math.min(1,Math.max(0,n))*1000));
  const r:Region = {page,bbox:[Math.min(y,b),Math.min(x,a),Math.max(y,b),Math.max(x,a)]};
  return validRegion(r) ? r : undefined;
}

// Persist physical coordinates in templates. Only the model sees virtual page numbers.
export function fieldLocations(profile:ExtractionProfile, parts:Part[]) {
  const invalid:string[] = [];
  const convert=(field:ProfileField):ProfileField=>{
    if (!field.region) return field;
    const {page,bbox:[y,x,b,a]}=field.region;
    const index=parts.findIndex(({original,crop:c})=>original===page && x>=Math.round(c.x*1000) && y>=Math.round(c.y*1000)
      && a<=Math.round((c.x+c.width)*1000) && b<=Math.round((c.y+c.height)*1000));
    if (index<0) {invalid.push(field.key);return field;}
    const c=parts[index].crop;
    const X=(v:number)=>Math.round((v-c.x*1000)/c.width);
    const Y=(v:number)=>Math.round((v-c.y*1000)/c.height);
    return {...field,region:{page:index+1,bbox:[Y(y),X(x),Y(b),X(a)]}};
  };
  return {profile:{...profile,fields:profile.fields.map(convert),rowFields:profile.rowFields.map(convert)},invalid};
}
