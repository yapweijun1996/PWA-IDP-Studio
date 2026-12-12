import type { Model } from '@mariozechner/pi-ai';
import { modelFor, type Settings } from './settings';
import type { ProviderId } from './types';

export const DEMO_BASE = 'https://gpt.yapweijun1996.com';
const DEMO_PROJECT = 'github-pages';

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
  { id: 'demo', label: 'Demo endpoint', recipient: 'gpt.yapweijun1996.com (demo gateway, shared quota)', needsKey: false },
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
 * it as one document gave 0 of 6 such files right in the in-app evaluation (2026-12-12). Demo and custom endpoints keep 2 (small context, shared quota).
 */
const IMAGE_LIMITS = {
  demo: { requestImages: 4, window: 4, extractPages: 2, toolImages: 2, singlePassPages: 2 },
  openai: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  anthropic: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  openrouter: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  gemini: { requestImages: Infinity, window: 10, extractPages: 10, toolImages: 12, singlePassPages: 1 },
  // A self-hosted vision model usually has a small context (Qwen 3.8 27B: 32K): few images per request.
  custom: { requestImages: 4, window: 4, extractPages: 2, toolImages: 2, singlePassPages: 2 },
} as const;
export const imageLimits = (provider: ProviderId) => IMAGE_LIMITS[provider];

const isReasoningItem = (item: unknown) => (item as { type?: string } | null)?.type === 'reasoning';

/** The demo gateway accepts only these Responses controls; BYOK payloads pass through. */
export function sanitizePayload(provider: ProviderId, payload: unknown): unknown {
  if (provider !== 'demo') return payload;
  const source = (payload ?? {}) as Record<string, unknown>;
  const sanitized: Record<string, unknown> = {};
  for (const key of ['model', 'input', 'stream', 'instructions', 'tools', 'tool_choice', 'parallel_tool_calls']) {
    if (Object.prototype.hasOwnProperty.call(source, key)) sanitized[key] = source[key];
  }
  // The gateway forbids `include`, so replayed reasoning items would lack encrypted_content and are rejected
  // ("omit the item otherwise"); tool turns work without them (probed 2026-10-27).
  if (Array.isArray(sanitized.input) && sanitized.input.some(isReasoningItem)) sanitized.input = sanitized.input.filter(item => !isReasoningItem(item));
  return { ...sanitized, store: false };
}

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
    case 'demo':
      return { ...base, id, name: id, api: 'openai-responses', provider: 'demo', baseUrl: `${DEMO_BASE}/demo/v1` };
  }
}

let demoToken: { value: string; expiresAt: number; uses: number } | null = null;
/** The gateway answers 429 "demo session request limit reached" after 20 requests per token (measured live); renew before that. */
export const DEMO_TOKEN_MAX_USES = 18;

/** Short-lived demo token; only works from an origin registered on the gateway. */
export async function demoApiKey(): Promise<string> {
  if (demoToken && demoToken.expiresAt - Date.now() > 30_000 && demoToken.uses < DEMO_TOKEN_MAX_USES) { demoToken.uses++; return demoToken.value; }
  const res = await fetch(`${DEMO_BASE}/demo/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: DEMO_PROJECT }),
  });
  if (!res.ok) throw new Error(`Demo endpoint refused the session (HTTP ${res.status}). It only serves the published site.`);
  const j = (await res.json()) as { token: string; expires_at: string };
  demoToken = { value: j.token, expiresAt: Date.parse(j.expires_at), uses: 1 };
  return j.token;
}

export async function apiKeyFor(s: Settings): Promise<string> {
  if (s.provider === 'demo') return demoApiKey();
  const key = s.keys[s.provider]?.trim();
  if (s.provider === 'custom') return key || 'none'; // the SDK needs a non-empty key; a self-hosted server usually ignores it
  if (!key) throw new Error(`Add your ${providerInfo(s.provider).label} key in Settings first.`);
  return key;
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
  } else recipientHost = { demo: DEMO_BASE, openai: 'https://api.openai.com', anthropic: 'https://api.anthropic.com', openrouter: 'https://openrouter.ai', gemini: 'https://generativelanguage.googleapis.com' }[s.provider as Exclude<ProviderId, 'custom'>];
  if (!await run(`Reach ${new URL(recipientHost!).host}`, async () => { await fetchFn(recipientHost!, { mode: 'no-cors' }); return 'reachable'; })) return steps;
  if (s.provider !== 'demo') return steps;
  let token = '';
  if (!await run('Demo session', async () => { demoToken = null; token = await demoApiKey(); return 'token issued'; })) return steps;
  await run('Demo streaming request', async () => {
    const res = await fetchFn(`${DEMO_BASE}/demo/v1/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ model: modelFor(s, 'demo'), input: 'Reply with OK.', stream: true, store: false }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const reader = res.body?.getReader();
    if (!reader) return `HTTP ${res.status}, no stream support`;
    const first = await reader.read();
    await reader.cancel();
    return `HTTP ${res.status}, stream ${first.done ? 'empty' : 'received'}`;
  });
  return steps;
}
