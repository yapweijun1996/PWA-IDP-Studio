// What a run costs. Prices are USD per million tokens and are copied into the run when it starts, so a later price change never rewrites history.
import type { EvalUsage, Price } from './run';

/** Published list prices for the models the app ships as defaults. Anything else is looked up (OpenRouter) or entered by the user. */
export const KNOWN_PRICES: Record<string, Price> = {
  'openai/gpt-6-luna': { input: 0.1, output: 0.5 },
  'anthropic/claude-haiku-5-5': { input: 0.1, output: 0.5 }, // same as scripts/eval/models.mjs, from the OpenRouter catalog on 2026-12-12
};
export const priceKey = (provider: string, model: string) => `${provider}/${model}`;

export const costUsd = (usage: EvalUsage, price?: Price): number | null =>
  price ? (usage.input * price.input + usage.output * price.output) / 1e6 : null;

/** OpenRouter's public model list gives every model's price per token as a string; null when the model is not listed. */
export function openRouterPrice(list: unknown, model: string): Price | null {
  const hit = (list as { data?: { id?: string; pricing?: { prompt?: string; completion?: string } }[] })?.data?.find(m => m.id === model);
  const input = Number(hit?.pricing?.prompt), output = Number(hit?.pricing?.completion);
  return Number.isFinite(input) && Number.isFinite(output) && hit ? { input: input * 1e6, output: output * 1e6 } : null;
}

/** The price to record for a run: what the user typed, else the built-in table, else OpenRouter's list. Never throws; unknown means no cost shown. */
export async function priceFor(provider: string, model: string, typed?: Price, fetcher: typeof fetch = fetch): Promise<Price | undefined> {
  if (typed) return typed;
  const known = KNOWN_PRICES[priceKey(provider, model)];
  if (known) return known;
  if (provider !== 'openrouter') return undefined;
  try {
    const res = await fetcher('https://openrouter.ai/api/v1/models');
    return res.ok ? openRouterPrice(await res.json(), model) ?? undefined : undefined;
  } catch { return undefined; }
}
