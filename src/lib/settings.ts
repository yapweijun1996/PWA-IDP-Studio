import type { ProviderId } from './types';

export interface Settings {
  provider: ProviderId;
  keys: Partial<Record<Exclude<ProviderId, 'demo'>, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** Endpoint base URL for providers the user hosts themselves (only `custom`), e.g. https://host/v1. */
  baseUrls?: Partial<Record<ProviderId, string>>;
  maxPages: number;
}

export const DEFAULT_MODELS: Record<ProviderId, string> = {
  demo: 'demo-auto',
  openai: 'gpt-6-luna',
  anthropic: 'claude-haiku-5-5',
  openrouter: 'google/gemini-2.5-flash',
  gemini: 'gemini-2.5-flash',
  custom: 'unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M', // the self-hosted model the app is tested with; change it for any other OpenAI-compatible server
};

const KEY = 'idp-studio.settings.v1';
const fresh = (): Settings => ({ provider: 'demo', keys: {}, models: {}, maxPages: 100 });

export function clampMaxPages(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(500, Math.max(1, Math.floor(n))) : 100;
}

/** BYOK keys stay in this browser's localStorage and are only sent to the chosen provider. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const stored = JSON.parse(raw);
    return { ...fresh(), ...stored, maxPages: stored.maxPages === undefined ? 100 : clampMaxPages(stored.maxPages) };
  } catch {
    return fresh();
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, maxPages: clampMaxPages(s.maxPages) }));
  } catch {
    /* storage blocked: settings last for this session only */
  }
}

export const modelFor = (s: Settings, p: ProviderId) => s.models[p]?.trim() || DEFAULT_MODELS[p];
