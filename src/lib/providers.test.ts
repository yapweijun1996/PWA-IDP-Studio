import { describe, expect, it, vi } from 'vitest';
import type { Settings } from './settings';
import { apiKeyFor, buildModel, customEndpoint, imageLimits, providerInfo, recipientFor, sanitizePayload } from './providers';

const forbidden = ['max_output_tokens', 'max_tokens', 'previous_response_id', 'temperature', 'top_p', 'prompt_cache_key', 'include', 'reasoning', 'service_tier', 'metadata'];

describe('sanitizePayload', () => {
  it('allowlists demo controls, preserves image parts, and never mutates the payload', () => {
    const input = [{ role: 'user', content: [{ type: 'input_image', image_url: 'data:image/png;base64,AAAA', detail: 'auto' }] }];
    const tools = [{ type: 'function', name: 'crop_zoom', parameters: { type: 'object' } }];
    const payload = Object.freeze({ model: 'demo-auto', input, tools, tool_choice: 'auto', parallel_tool_calls: false, stream: true, store: true, instructions: 'Extract JSON', ...Object.fromEntries(forbidden.map(key => [key, 8192])), future_control: true });
    const result = sanitizePayload('demo', payload);
    expect(result).toEqual({ model: 'demo-auto', input, tools, tool_choice: 'auto', parallel_tool_calls: false, stream: true, store: false, instructions: 'Extract JSON' });
    expect(result).not.toBe(payload);
    expect(result && typeof result === 'object' && 'input' in result && result.input).toBe(input);
    expect(payload.store).toBe(true);
    for (const key of forbidden) expect(payload[key as keyof typeof payload]).toBe(8192);
  });

  it.each(['openai', 'anthropic', 'openrouter', 'gemini'] as const)('returns %s payloads unchanged', provider => {
    const payload = Object.freeze({ model: 'byok', tools: [{ name: 'submit_result' }], tool_choice: 'auto', parallel_tool_calls: false, max_output_tokens: 8192, store: true });
    expect(sanitizePayload(provider, payload)).toBe(payload);
  });
});

describe('diagnoseConnection', () => {
  it('stops at the first failing step and reports the error name', async () => {
    const { diagnoseConnection } = await import('./providers');
    const { loadSettings } = await import('./settings');
    const failing = (async () => { throw new TypeError('Load failed'); }) as unknown as typeof fetch;
    const steps = await diagnoseConnection({ ...loadSettings(), provider: 'demo' }, failing);
    expect(steps.map(s => s.ok)).toEqual([true, false]);
    expect(steps[1].detail).toContain('TypeError: Load failed');
  });
});

describe('demo payload reasoning items', () => {
  it('drops replayed reasoning items (gateway rejects them without encrypted_content) but keeps tool items', () => {
    const out = sanitizePayload('demo', { model: 'm', input: [{ role: 'user', content: 'x' }, { type: 'reasoning', id: 'rs_1', content: [], summary: [] }, { type: 'function_call', call_id: 'c', name: 'n', arguments: '{}' }, { type: 'function_call_output', call_id: 'c', output: 'ok' }], tools: [] }) as { input: { type?: string }[] };
    expect(out.input.map(i => i.type ?? 'user')).toEqual(['user', 'function_call', 'function_call_output']);
  });
  it('leaves BYOK payloads untouched', () => {
    const payload = { input: [{ type: 'reasoning', id: 'rs_1' }] };
    expect(sanitizePayload('openai', payload)).toBe(payload);
  });
});

it.each(['demo', 'openai', 'anthropic', 'openrouter', 'gemini', 'custom'] as const)('defines image batching for %s', provider => {
  const limits = imageLimits(provider);
  expect(limits).toEqual(provider === 'demo' || provider === 'custom'
    ? { requestImages: 4, window: 4, extractPages: 2, toolImages: 2, singlePassPages: 2 }
    : { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 });
  expect(limits.extractPages + limits.toolImages).toBeLessThanOrEqual(limits.requestImages);
});

describe('demo token renewal', () => {
  it('mints a new session before the gateway per-token request limit', async () => {
    const { demoApiKey, DEMO_TOKEN_MAX_USES } = await import('./providers');
    let sessions = 0;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ token: `t${++sessions}`, expires_at: new Date(Date.now() + 900_000).toISOString() }), { status: 201 })));
    const seen = new Set<string>();
    for (let i = 0; i < DEMO_TOKEN_MAX_USES * 2 + 1; i++) seen.add(await demoApiKey());
    expect(sessions).toBeGreaterThanOrEqual(2);
    expect(seen.size).toBe(sessions);
    vi.unstubAllGlobals();
  });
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
