import { describe, expect, it } from 'vitest';
import type { Settings } from './settings';
import { apiKeyFor, buildModel, customEndpoint, imageLimits, providerInfo, recipientFor } from './providers';

describe('diagnoseConnection', () => {
  it('stops at the first failing step and reports the error name', async () => {
    const { diagnoseConnection } = await import('./providers');
    const { loadSettings } = await import('./settings');
    const failing = (async () => { throw new TypeError('Load failed'); }) as unknown as typeof fetch;
    const steps = await diagnoseConnection({ ...loadSettings(), provider: 'openai' }, failing);
    expect(steps.map(s => s.ok)).toEqual([true, false]);
    expect(steps[1].detail).toContain('TypeError: Load failed');
  });
});

it.each(['openai', 'anthropic', 'openrouter', 'gemini', 'custom'] as const)('defines image batching for %s', provider => {
  const limits = imageLimits(provider);
  expect(limits).toEqual(provider === 'custom'
    ? { requestImages: 4, window: 4, extractPages: 2, toolImages: 2, singlePassPages: 2 }
    : { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 });
  expect(limits.extractPages + limits.toolImages).toBeLessThanOrEqual(limits.requestImages);
});

it('builds the Anthropic provider on the native Messages API', () => {
  const model = buildModel({ provider: 'anthropic', keys: { anthropic: 'test' }, models: {}, maxPages: 100 });
  expect(model).toMatchObject({ id: 'claude-haiku-5-5', api: 'anthropic-messages', provider: 'anthropic', baseUrl: 'https://api.anthropic.com' });
  expect(providerInfo('anthropic')).toMatchObject({ recipient: 'api.anthropic.com', needsKey: true });
});

describe('custom OpenAI-compatible endpoint', () => {
  const custom = (over: Partial<Settings> = {}): Settings => ({ provider: 'custom', keys: {}, models: { custom: 'unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M' }, baseUrls: { custom: 'https://host.example/v1/' }, maxPages: 100, ...over });
  it('builds a chat-completions model from the typed base URL and model name', () => {
    expect(buildModel(custom())).toMatchObject({ id: 'unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M', api: 'openai-completions', provider: 'custom', baseUrl: 'https://host.example/v1' });
  });
  it('names the host that receives the pages', () => {
    expect(recipientFor(custom())).toBe('host.example');
    expect(recipientFor({ ...custom(), provider: 'openai' })).toBe('api.openai.com');
  });
  it('needs no key, and sends a placeholder because the SDK rejects an empty one', async () => {
    expect(await apiKeyFor(custom())).toBe('none');
    expect(await apiKeyFor(custom({ keys: { custom: ' secret ' } }))).toBe('secret');
  });
  it('explains what is missing or wrong instead of failing later', () => {
    expect(() => customEndpoint(custom({ baseUrls: {} }))).toThrow(/base URL/);
    expect(() => customEndpoint(custom({ baseUrls: { custom: 'not a url' } }))).toThrow(/not a valid URL/);
    expect(() => customEndpoint(custom({ baseUrls: { custom: 'ftp://host/v1' } }))).toThrow(/https:\/\/ or http:\/\//);
    expect(customEndpoint(custom({ models: {} })).model).toBe('unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M'); // the default model
    expect(customEndpoint(custom({ models: { custom: ' other-model ' } })).model).toBe('other-model');
  });
});
