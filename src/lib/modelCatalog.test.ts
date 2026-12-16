import { describe, expect, it, vi } from 'vitest';
import { listModels, sampleCost } from './modelCatalog';
import { apiKeyFor, buildModel, extractionLimits, lmOrigin, setupProblem } from './providers';
import type { Settings } from './settings';

const signal = new AbortController().signal;
const request = (data: unknown) => vi.fn<typeof fetch>().mockResolvedValue(Response.json(data));

describe('model discovery', () => {
  it('ranks only accessible, priced image models and leaves unpriced IDs manual', async () => {
    const fetcher = request({data:[{id:'gpt-4o'},{id:'gpt-unknown'},{id:'gpt-6-luna'},{id:'text-embedding-3-small'}]});
    const options = await listModels('openai','fake',undefined,signal,fetcher);
    expect(options.map(m=>m.id)).toEqual(['gpt-6-luna','gpt-4o','gpt-unknown']);
    expect(sampleCost(options[0])).toBeCloseTo(0.0009,7);
    expect(options[2].eligible).toBe(false);
    expect(fetcher).toHaveBeenCalledWith('https://api.openai.com/v1/models',expect.objectContaining({
      headers:{Authorization:'Bearer fake'},redirect:'error',credentials:'omit',cache:'no-store',signal,
    }));
  });

  it('paginates Anthropic with the correct key header and limits', async () => {
    const fetcher = request({data:[{id:'claude-haiku-5-5',max_input_tokens:64000,max_tokens:4096}]});
    fetcher.mockResolvedValueOnce(Response.json({data:[{id:'no-image',capabilities:{image_input:{supported:false}}}],has_more:true,last_id:'cursor'}));
    const models = await listModels('anthropic','demo',undefined,signal,fetcher);
    expect(models).toMatchObject([{id:'claude-haiku-5-5',context:64000,output:4096}]);
    expect(fetcher.mock.calls[1][0]).toContain('after_id=cursor');
    expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({'x-api-key':'demo'});
  });

  it('handles Gemini generation metadata and OpenRouter per-token rates', async () => {
    const google = request({models:[{name:'models/embed',supportedGenerationMethods:['embedContent']},
      {name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent'],inputTokenLimit:32000}]});
    expect(await listModels('gemini','fake',undefined,signal,google)).toMatchObject([{id:'gemini-2.5-flash',context:32000}]);
    expect(google.mock.calls[0][1]?.headers).toEqual({'x-goog-api-key':'fake'});
    const model = {architecture:{input_modalities:['image'],output_modalities:['text']},supported_parameters:['tools']};
    const router = request({data:[{...model,id:'unpriced'},{...model,id:'paid',pricing:{prompt:'0.000002',completion:'0.000003'}},
      {...model,id:'free',pricing:{prompt:'0',completion:'0'}},{...model,id:'no-tools',supported_parameters:[]}]});
    const options = await listModels('openrouter','fake',undefined,signal,router);
    expect(options.map(o=>o.id)).toEqual(['free','paid','unpriced']);
    expect(options[1].price).toEqual({input:2,output:3});
    expect(options[2].eligible).toBe(false);
  });

  it('never forwards credentials on redirects, to custom hosts or through error text', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('sensitive error',{status:401}));
    expect(await listModels('custom','fake',undefined,signal,fetcher)).toEqual([]);
    expect(await listModels('openai',' ',undefined,signal,fetcher)).toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
    await expect(listModels('openai','fake',undefined,signal,fetcher)).rejects.toThrow(/^401$/);
  });

  it('uses the loaded local instance, isolates keys and keeps overlapping page windows', async () => {
    const fetcher = request({models:[
      {key:'embed',type:'embedding'}, {key:'text',type:'llm',capabilities:{vision:false}},
      {key:'cold',type:'llm',capabilities:{vision:true},max_context_length:131072},
      {key:'vision',type:'llm',max_context_length:65536,capabilities:{vision:true,trained_for_tool_use:true},
        loaded_instances:[{id:'active',config:{context_length:12000}}]},
    ]});
    const options = await listModels('lmstudio','',4321,signal,fetcher);
    expect(options).toMatchObject([{id:'active',context:12000,loaded:true},{id:'cold',loaded:false}]);
    expect(fetcher.mock.calls[0][0]).toBe('http://127.0.0.1:4321/api/v1/models');
    expect(fetcher.mock.calls[0][1]?.headers).toEqual({});
    expect(() => lmOrigin(65536)).toThrow();
    const settings: Settings = {provider:'lmstudio',maxPages:100,keys:{openai:'fake'},lmContext:64000,models:{lmstudio:'active'},
      modelInfo:{lmstudio:{id:'active',automatic:true,context:12000}}};
    expect(setupProblem({...settings,models:{}})).toBeTruthy();
    expect(await apiKeyFor(settings)).toBe('none');
    expect(buildModel(settings)).toMatchObject({baseUrl:'http://127.0.0.1:1234/v1',id:'active',maxTokens:4000,contextWindow:12000});
    expect(extractionLimits(settings)).toMatchObject({window:2,extractPages:1,toolImages:1,singlePassPages:1});
  });
});
