// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { localPayload } from './localApi';
import { readLibrary, recipeFor, restorePost, updateLibrary } from './requestLibrary';

const model={provider:'openai' as const,model:'private-model',reserve:0.02};
const options={selection:model.provider,retries:2,budget:'0.05'};
const profile={id:'new',name:'Private template',builtin:false,fields:[{key:'visit_code',type:'code' as const,label:'Visit'}],rowFields:[]};
const layouts={2:{start:true,cuts:[35,60]}};
const file=new File(['secret bytes'],'private.pdf');
let stored:string|null;
beforeEach(()=>{
  stored=null;
  vi.stubGlobal('localStorage',{getItem:()=>stored,setItem:(_:string,value:string)=>{stored=value;}});
});
afterEach(()=>{vi.unstubAllGlobals();});

it('restores only compatible settings and keeps file and template content out of storage',async()=>{
  const payload=localPayload(file,model,options,{profile,layouts});
  payload.routing.Authorization='secret token';
  updateLibrary('favorites',await recipeFor('extract',payload));
  expect(stored).not.toMatch(/private|secret|token|visit_code|Authorization/i);
  const {recipe}=readLibrary().favorites[0];
  if(recipe.endpoint!=='extract') throw new Error('Missing POST');
  expect(await restorePost(recipe,[model],[profile],2)).toEqual({profile,layouts,options});
  expect(await restorePost(recipe,[{...model,model:'other'}],[profile],2)).toBe('model');
  expect(await restorePost(recipe,[model],[{...profile,fields:[]}],2)).toBe('template');
  expect(await restorePost(recipe,[model],[profile],1)).toBe('settings');
  expect(await restorePost(recipe,[{...model,reserve:1}],[profile],2)).toBe('settings');
});

it('deduplicates favorites, caps recent sends and stores GET endpoints without IDs',async()=>{
  const get=await recipeFor('jobs');
  updateLibrary('favorites',get);
  const {favorites}=updateLibrary('favorites',get);
  expect(favorites.map(e=>e.recipe)).toEqual([{endpoint:'jobs'}]);
  for(let i=0;i<25;i++) updateLibrary('recent',get);
  expect(readLibrary().recent).toHaveLength(20);
  expect(updateLibrary('favorites',favorites[0].id).favorites).toEqual([]);
});

it('blocks unknown endpoints and unsafe layout content on reload',async()=>{
  const recipe=await recipeFor('extract',localPayload(file,model,options,{layouts:{}}));
  const {favorites}=updateLibrary('favorites',recipe);
  for(const patch of [{endpoint:'send'},{provider:'unknown'},{layout:{1:{text:'private'}}},{budget:'NaN'}]){
    stored=JSON.stringify({favorites:[{...favorites[0],recipe:{...recipe,...patch}}],recent:[]});
    expect(()=>readLibrary()).toThrow();
  }
});
