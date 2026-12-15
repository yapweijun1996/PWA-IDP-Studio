import {sha256Text} from './hash';
import type {ExtractionProfile} from './agent/contract';
import type {localPayload,ModelChoice} from './localApi';
import {validLayouts,type Layout} from './playgroundPages';
import {parseRequest} from './playgroundRequest';

export const REQUEST_KEY='idp-studio.api-requests.v1';
const endpoints=['health','capabilities','jobs','extract'] as const;
export type Endpoint=typeof endpoints[number];
type Recipe={endpoint:Exclude<Endpoint,'extract'>}|{
  endpoint:'extract';provider:'openai'|'anthropic';modelHash:string;templateHash?:string;
  retries:number;budget:string;layout?:Record<number,Layout>;
};
export interface Entry {id:string;at:number;recipe:Recipe}
type Library={favorites:Entry[];recent:Entry[]};
export type Shelf=keyof Library;

function templateHash({fields,rowFields,match,rowsAsTransactions}:ExtractionProfile) {
  return sha256Text(JSON.stringify({fields,rowFields,match,rowsAsTransactions}));
}

// Construct a closed record. File metadata, job IDs, request text, template content and auth never enter it.
export async function recipeFor(endpoint:Endpoint,payload?:ReturnType<typeof localPayload>):Promise<Recipe> {
  if(endpoint!=='extract') return {endpoint};
  if(!payload) throw new Error('File required');
  const {fields,routing}=payload;
  const provider=routing['X-Provider'];
  if((provider!=='openai' && provider!=='anthropic') || !routing['X-Model']) throw new Error('Unknown model');
  return checkedRecipe({
    endpoint,provider,modelHash:await sha256Text(routing['X-Model']),
    templateHash:fields.profile ? await templateHash(JSON.parse(fields.profile)):undefined,
    layout:fields.layout ? JSON.parse(fields.layout):undefined,retries:Number(fields.retries),budget:fields.budget_usd??'',
  });
}

function checkedRecipe(value:Recipe):Recipe {
  const {endpoint}=value;
  if(!endpoints.includes(endpoint)) throw new Error('Invalid endpoint');
  if(endpoint!=='extract') return {endpoint};
  const {provider,modelHash,templateHash,retries,budget,layout}=value;
  const digest=(s:unknown)=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
  if(!['openai','anthropic'].includes(provider) || !digest(modelHash) ||
    (templateHash!==undefined && !digest(templateHash)) || ![0,1,2].includes(retries) ||
    typeof budget!=='string' || (budget && (!/^\d+(\.\d+)?$/.test(budget) || !Number.isFinite(Number(budget)) || Number(budget)<=0)) ||
    (layout!==undefined && !validLayouts(layout,500))) throw new Error('Invalid request settings');
  return {endpoint,provider,modelHash,templateHash,retries,budget,layout};
}

export function readLibrary():Library {
  const raw=JSON.parse(localStorage.getItem(REQUEST_KEY)??'{"favorites":[],"recent":[]}');
  const entries=(values:Entry[])=>values.slice(0,20).map(({id,at,recipe})=>{
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Number.isSafeInteger(at)) throw new Error('Invalid request entry');
    return {id,at,recipe:checkedRecipe(recipe)};
  });
  return {favorites:entries(raw.favorites),recent:entries(raw.recent)};
}

export function updateLibrary(shelf:Shelf,change:Recipe|string):Library {
  const library=readLibrary();
  if(typeof change==='string'){
    library[shelf]=library[shelf].filter(entry=>entry.id!==change);
  } else {
    const recipe=checkedRecipe(change);
    const rest=library[shelf].filter(entry=>shelf!=='favorites'||JSON.stringify(entry.recipe)!==JSON.stringify(recipe));
    if(shelf==='favorites' && rest.length>=20) throw new Error('Full');
    library[shelf]=[{id:crypto.randomUUID(),at:Date.now(),recipe},...rest].slice(0,20);
  }
  localStorage.setItem(REQUEST_KEY,JSON.stringify(library));
  return library;
}

export async function restorePost(recipe:Extract<Recipe,{endpoint:'extract'}>,models:ModelChoice[],profiles:ExtractionProfile[],pages:number) {
  const model=models.find(m=>m.provider===recipe.provider);
  if(!model || await sha256Text(model.model)!==recipe.modelHash) return 'model';
  let profile:ExtractionProfile|undefined;
  if(recipe.templateHash){
    for(const p of profiles) if(await templateHash(p)===recipe.templateHash){profile=p;break;}
    if(!profile) return 'template';
  }
  const body={mode:profile?'targeted':'auto',profile,retries:recipe.retries,budget_usd:recipe.budget||undefined,layout:recipe.layout};
  const parsed=parseRequest(JSON.stringify(body),model,pages);
  if(typeof parsed==='string') return 'settings';
  return {...parsed,profile};
}
