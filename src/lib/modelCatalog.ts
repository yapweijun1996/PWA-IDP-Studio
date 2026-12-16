import { getModels, type Model } from '@mariozechner/pi-ai';
import { costUsd, KNOWN_PRICES, openRouterPrice, priceKey } from './eval/pricing';
import type { Price } from './eval/run';
import { lmOrigin } from './providers';
import type { ProviderId } from './types';

export interface ModelOption {
  id: string;
  context?: number;
  output?: number;
  price?: Price;
  loaded?: boolean;
  maximum?: number;
  eligible: boolean;
}

// A comparison workload, not a quote for the user's file.
export const sampleCost = (option: ModelOption) =>
  costUsd({ input: 4000, output: 1000, requests: 1 }, option.price);

interface ApiModel {
  id?: string;
  name?: string;
  key?: string;
  type?: string;
  lifecycle?: string;
  supportedGenerationMethods?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  max_input_tokens?: number;
  max_tokens?: number;
  context_length?: number;
  max_context_length?: number;
  capabilities?: { image_input?: { supported: boolean }; vision?: boolean; trained_for_tool_use?: boolean };
  loaded_instances?: { id: string; config?: { context_length?: number } }[];
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  supported_parameters?: string[];
  top_provider?: { max_completion_tokens?: number };
  pricing?: { prompt?: string; completion?: string };
}

function localModels(m: ApiModel): ModelOption[] {
  if (m.type !== 'llm' || !m.key || !m.capabilities?.vision) return [];
  const maximum = m.max_context_length ?? undefined;
  const eligible = m.capabilities.trained_for_tool_use === true;
  if (m.loaded_instances?.length) return m.loaded_instances.map(instance => ({
    id: instance.id, context: instance.config?.context_length, maximum, loaded: true, eligible,
  }));
  return [{ id: m.key, maximum, loaded: false, eligible }];
}

function cloudModel(provider: ProviderId, m: ApiModel, registry: Map<string, Model<string>>): ModelOption[] {
  const id = m.id ?? m.name?.replace(/^models\//, '');
  if (!id || m.lifecycle === 'retired' || m.capabilities?.image_input?.supported === false) return [];
  if (provider === 'openrouter') {
    if (!m.architecture?.input_modalities?.includes('image') || !m.architecture.output_modalities?.includes('text')
      || !m.supported_parameters?.includes('tools')) return [];
    const rates = m.pricing?.prompt?.trim() && m.pricing.completion?.trim() ? openRouterPrice({data: [m]}, id) : null;
    const price = rates && rates.input >= 0 && rates.output >= 0 ? rates : undefined;
    return [{ id, context: m.context_length, output: m.top_provider?.max_completion_tokens,
      price, eligible: !!price }];
  }
  if (provider === 'gemini' && !m.supportedGenerationMethods?.includes('generateContent')) return [];
  const known = KNOWN_PRICES[priceKey(provider, id)];
  const entry = registry.get(id);
  if (entry && !entry.input.includes('image')) return [];
  if (!entry && !known && provider === 'openai' && (!/^(gpt-|o\d)/.test(id) || /audio|image|realtime|transcribe|tts|search|codex|research/.test(id))) return [];
  const cost = entry?.cost;
  const price = known ?? (cost && cost.input > 0 && cost.output > 0 ? {input: cost.input, output: cost.output} : undefined);
  return [{ id, context: m.max_input_tokens ?? m.inputTokenLimit ?? entry?.contextWindow,
    output: m.max_tokens ?? m.outputTokenLimit ?? entry?.maxTokens, price,
    eligible: !!price && !/codex|research|live-|chat-latest|customtools/.test(id) && m.lifecycle !== 'deprecated' }];
}

export async function listModels(provider: ProviderId, key: string, port: number | undefined, signal: AbortSignal, request = fetch): Promise<ModelOption[]> {
  if (provider === 'custom' || (provider !== 'lmstudio' && !key.trim())) return [];
  const headers: Record<string, string> = {};
  let url: URL;
  if (provider === 'anthropic') {
    url = new URL('https://api.anthropic.com/v1/models?limit=100');
    headers['x-api-key'] = key.trim();
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (provider === 'gemini') {
    url = new URL('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000');
    headers['x-goog-api-key'] = key.trim();
  } else {
    url = new URL(provider === 'lmstudio' ? lmOrigin(port) + '/api/v1/models'
      : provider === 'openrouter' ? 'https://openrouter.ai/api/v1/models/user' : 'https://api.openai.com/v1/models');
    if (key.trim()) headers.Authorization = 'Bearer ' + key.trim();
  }
  const registry = new Map<string, Model<string>>();
  if (provider !== 'lmstudio' && provider !== 'openrouter') {
    for (const model of getModels(provider === 'gemini' ? 'google' : provider)) registry.set(model.id, model);
  }
  const options: ModelOption[] = [];
  const seen = new Set<string>();
  for (;;) {
    const response = await request(url.href, { headers, signal, redirect: 'error', cache: 'no-store', credentials: 'omit' });
    if (!response.ok) throw new Error(String(response.status));
    const body = await response.json();
    const models: ApiModel[] = body.data ?? body.models;
    if (!Array.isArray(models)) throw new Error('Invalid model list');
    for (const model of models) options.push(...(provider === 'lmstudio' ? localModels(model) : cloudModel(provider, model, registry)));
    const cursor = provider === 'anthropic' && body.has_more ? body.last_id : provider === 'gemini' ? body.nextPageToken : undefined;
    if (!cursor) break;
    if (seen.has(cursor) || seen.size >= 20) throw new Error('Incomplete model list');
    seen.add(cursor);
    url.searchParams.set(provider === 'anthropic' ? 'after_id' : 'pageToken', cursor);
  }
  return options.sort((a,b) => Number(b.eligible) - Number(a.eligible) || Number(!!b.loaded) - Number(!!a.loaded)
    || (sampleCost(a) ?? Infinity) - (sampleCost(b) ?? Infinity) || a.id.localeCompare(b.id));
}
