import type { Model } from '@mariozechner/pi-ai';
import { modelFor, type Settings } from './settings';
import type { ProviderId } from './types';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** who receives the document pages */
  recipient: string;
  needsKey: boolean;
  /** a self-hosted OpenAI-compatible endpoint: the user supplies its base URL and model, and the key is optional */
  custom?: boolean;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'openai', label: 'OpenAI (BYOK)', recipient: 'api.openai.com', needsKey: true },
  { id: 'anthropic', label: 'Anthropic (BYOK)', recipient: 'api.anthropic.com', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter (BYOK)', recipient: 'openrouter.ai', needsKey: true },
  { id: 'gemini', label: 'Gemini (BYOK)', recipient: 'generativelanguage.googleapis.com', needsKey: true },
  { id: 'custom', label: 'Custom (OpenAI-compatible)', recipient: 'your own endpoint', needsKey: false, custom: true },
];

export const providerInfo = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!;

/** Who receives the pages: the host the user typed for a custom endpoint, otherwise the provider's fixed recipient. */
export function recipientFor(s: Settings): string {
  const url = s.baseUrls?.[s.provider]?.trim();
  if (s.provider === 'custom' && url) { try { return new URL(url).host; } catch { /* shown as typed below */ } return url; }
  return providerInfo(s.provider).recipient;
}

/** Base URL and model of a custom endpoint; throws a message the user can act on when either is missing or the URL is invalid. */
export function customEndpoint(s: Settings): { baseUrl: string; model: string } {
  const raw = s.baseUrls?.custom?.trim();
  if (!raw) throw new Error('Enter the base URL of your custom endpoint in Settings first (for example https://host/v1).');
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error(`The custom endpoint URL "${raw}" is not a valid URL.`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('The custom endpoint URL must start with https:// or http://.');
  const model = modelFor(s, 'custom');
  if (!model) throw new Error('Enter the model name of your custom endpoint in Settings first.');
  return { baseUrl: raw.replace(/\/+$/, ''), model };
}

/**
 * App batching budgets; Infinity means no app-level BYOK request cap. `singlePassPages`: files up to this many pages are read as ONE document without
 * segmentation. Hosted providers use 1: a short file can hold several documents (a PO, a delivery order and an invoice scanned together), and reading
 * it as one document gave 0 of 6 such files right in the in-app evaluation (2026-12-12). Custom endpoints keep 2 (small context).
 */
const IMAGE_LIMITS = {
  openai: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  anthropic: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  openrouter: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  gemini: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  // A self-hosted vision model usually has a small context (Qwen 3.8 27B: 32K): few images per request.
  custom: { requestImages: 4, window: 4, extractPages: 2, toolImages: 2, singlePassPages: 2 },
} as const;
export const imageLimits = (provider: ProviderId) => IMAGE_LIMITS[provider];

const base = {
  reasoning: false,
  input: ['text', 'image'] as ('text' | 'image')[],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128_000,
  maxTokens: 8_192,
};

export function buildModel(s: Settings): Model<string> {
  const id = modelFor(s, s.provider);
  switch (s.provider) {
    case 'custom': {
      const endpoint = customEndpoint(s);
      return { ...base, id: endpoint.model, name: endpoint.model, api: 'openai-completions', provider: 'custom', baseUrl: endpoint.baseUrl };
    }
    case 'openai':
      return { ...base, id, name: id, api: 'openai-responses', provider: 'openai', baseUrl: 'https://api.openai.com/v1' };
    case 'anthropic':
      return { ...base, id, name: id, api: 'anthropic-messages', provider: 'anthropic', baseUrl: 'https://api.anthropic.com' };
    case 'openrouter':
      return { ...base, id, name: id, api: 'openai-completions', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1' };
    case 'gemini':
      return { ...base, id, name: id, api: 'google-generative-ai', provider: 'google', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' };
  }
}

function providerKey(s: Settings): string {
  const key = s.keys[s.provider]?.trim();
  if (s.provider === 'custom') return key || 'none'; // the SDK needs a non-empty key; a self-hosted server usually ignores it
  if (!key) throw new Error(`Add your ${providerInfo(s.provider).label} key in Settings first.`);
  return key;
}

export async function apiKeyFor(s: Settings): Promise<string> {
  return providerKey(s);
}

/** Check local configuration without contacting a provider or reading the file. */
export function setupProblem(s: Settings): string | undefined {
  try {
    if (s.provider === 'custom') customEndpoint(s);
    else providerKey(s);
  } catch (error) { return (error as Error).message; }
}

export interface DiagnosticStep { label: string; ok: boolean; detail: string }

const describe = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** Step-by-step reachability check so a failing device can show where the request stops. */
export async function diagnoseConnection(s: Settings, fetchFn: typeof fetch = fetch.bind(globalThis)): Promise<DiagnosticStep[]> {
  const steps: DiagnosticStep[] = [];
  const run = async (label: string, fn: () => Promise<string>) => {
    const started = Date.now();
    try { steps.push({ label, ok: true, detail: `${await fn()} (${Date.now() - started} ms)` }); return true; }
    catch (e) { steps.push({ label, ok: false, detail: `${describe(e)} (${Date.now() - started} ms)` }); return false; }
  };
  steps.push({ label: 'Browser', ok: navigator.onLine !== false, detail: `${navigator.onLine === false ? 'offline' : 'online'} · ${navigator.userAgent}` });
  let recipientHost: string | undefined;
  if (s.provider === 'custom') {
    try { recipientHost = customEndpoint(s).baseUrl; } catch (e) { steps.push({ label: 'Custom endpoint settings', ok: false, detail: describe(e) }); return steps; }
  } else recipientHost = { openai: 'https://api.openai.com', anthropic: 'https://api.anthropic.com', openrouter: 'https://openrouter.ai', gemini: 'https://generativelanguage.googleapis.com' }[s.provider as Exclude<ProviderId, 'custom'>];
  await run(`Reach ${new URL(recipientHost!).host}`, async () => { await fetchFn(recipientHost!, { mode: 'no-cors' }); return 'reachable'; });
  return steps;
}
