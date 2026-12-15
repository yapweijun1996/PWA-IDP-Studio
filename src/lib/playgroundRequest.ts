import type { ExtractionProfile } from './agent/contract';
import type { localPayload, LocalOptions, ModelChoice } from './localApi';
import { validLayouts, type Layout } from './playgroundPages';
import { parseProfileImport } from './profiles';

export type RequestSettings={
  options:LocalOptions;
  profile?:ExtractionProfile;
  layouts?:Record<number,Layout>;
};

export function requestBody({fields}:ReturnType<typeof localPayload>) {
  return JSON.stringify({
    mode:fields.mode,retries:Number(fields.retries),budget_usd:fields.budget_usd,
    profile:fields.profile && JSON.parse(fields.profile),layout:fields.layout && JSON.parse(fields.layout),
  },null,2);
}

// Only multipart form values are editable. The destination, file bytes and credentials are session-owned.
export function parseRequest(body:string, model:ModelChoice, pageCount:number):RequestSettings | 'json'|'fields'|'profile'|'layout'|'budget' {
  let value;
  try { value=JSON.parse(body); } catch { return 'json'; }
  if(!value || typeof value!=='object' || Array.isArray(value) ||
    Object.keys(value).some(k=>!['mode','retries','budget_usd','profile','layout'].includes(k)) ||
    !['auto','targeted'].includes(value.mode) || ![0,1,2].includes(value.retries)) return 'fields';
  const budget=value.budget_usd===undefined ? '' : String(value.budget_usd);
  if(value.budget_usd!==undefined && (!['number','string'].includes(typeof value.budget_usd) ||
    !/^\d+(\.\d+)?$/.test(budget) || !Number.isFinite(Number(budget)) || !(Number(budget)>0) ||
    model.reserve==null || Number(budget)<model.reserve)) return 'budget';
  if(value.layout!==undefined && !validLayouts(value.layout,pageCount)) return 'layout';
  let profile:ExtractionProfile|undefined;
  if(value.mode==='targeted'){
    const imported=parseProfileImport(JSON.stringify({idp_studio_profiles:1,profiles:[value.profile]}));
    if(!imported.profiles.length) return 'profile';
    profile=imported.profiles[0];
  } else if(value.profile!==undefined) return 'profile';
  return {options:{selection:model.provider,budget,retries:value.retries},profile,layouts:value.layout};
}
