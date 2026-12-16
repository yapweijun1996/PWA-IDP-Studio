import type { ProviderId } from './types';

export interface Settings {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** Endpoint base URL for providers the user hosts themselves (only `custom`), e.g. https://host/v1. */
  baseUrls?: Partial<Record<ProviderId, string>>;
  lmPort?: number;
  lmContext?: number;
  modelInfo?: Partial<Record<ProviderId, { id: string; automatic: boolean; context?: number; maximum?: number; output?: number }>>;
  maxPages: number;
  /** How a date printed as numbers with / . or - (like 07/02/2026) is read. `auto` leaves it to the model, which has no way to tell 7 Feb from 2 Jul. */
  dateFormat?: DateFormat;
}
export type DateFormat = 'auto' | 'dmy' | 'mdy';
export const DATE_FORMATS: { value: DateFormat; label: string }[] = [{ value: 'auto', label: 'Automatic' }, { value: 'dmy', label: 'Day first (DD/MM/YYYY)' }, { value: 'mdy', label: 'Month first (MM/DD/YYYY)' }];
/** The sentence added to the extraction instructions; empty for `auto`. Dates with a month name or a leading year are never ambiguous and are not affected. */
export function dateHint(s: Pick<Settings, 'dateFormat'>): string {
  if (s.dateFormat === 'dmy') return '\nDate format of these documents: a date printed only in numbers with / . or - such as 07/02/2026 is DAY first (7 February 2026). Always return YYYY-MM-DD.';
  if (s.dateFormat === 'mdy') return '\nDate format of these documents: a date printed only in numbers with / . or - such as 07/02/2026 is MONTH first (July 2, 2026). Always return YYYY-MM-DD.';
  return '';
}

export const DEFAULT_MODELS: Record<ProviderId, string> = {
  openai: 'gpt-6-luna',
  anthropic: 'claude-haiku-5-5',
  openrouter: 'google/gemini-2.5-flash',
  gemini: 'gemini-2.5-flash',
  lmstudio: '',
  custom: 'unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M', // the self-hosted model the app is tested with; change it for any other OpenAI-compatible server
};

const KEY = 'idp-studio.settings.v1';
const fresh = (): Settings => ({ provider: 'openai', keys: {}, models: {}, maxPages: 100 });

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
    // A provider that no longer exists (the retired demo endpoint) falls back to the default.
    const provider = stored.provider in DEFAULT_MODELS ? stored.provider : fresh().provider;
    return { ...fresh(), ...stored, provider, maxPages: stored.maxPages === undefined ? 100 : clampMaxPages(stored.maxPages) };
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
