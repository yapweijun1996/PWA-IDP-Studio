import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const DEFAULT_JOB_CONCURRENCY = 6;

// Keep local credentials out of the browser, subprocess environment and build configuration.
export function loadConfig(environment = process.env, path = new URL('../.env', import.meta.url)) {
  let local = {};
  try { local = parseEnv(readFileSync(path, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read local configuration'); }
  const read = name => environment[name] ?? local[name];
  const number = (name, fallback, max) => {
    const value = Number(read(name) ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > max) throw new Error('Invalid ' + name);
    return value;
  };
  const jobBudget=read('IDP_JOB_BUDGET_USD') ? Number(read('IDP_JOB_BUDGET_USD')) : undefined;
  if (jobBudget!==undefined && (!Number.isFinite(jobBudget) || jobBudget<=0)) throw new Error('Invalid IDP_JOB_BUDGET_USD');
  const provider = read('IDP_PROVIDER') || 'openai';
  const keys = { openai: read('OPENAI_API_KEY'), anthropic: read('ANTHROPIC_API_KEY') };
  const models = { openai: read('OPENAI_MODEL') || undefined, anthropic: read('ANTHROPIC_MODEL') || undefined };
  if (read('IDP_PROVIDER_KEY')) keys[provider] = read('IDP_PROVIDER_KEY');
  if (read('IDP_MODEL')) models[provider] = read('IDP_MODEL');
  return {
    webhook:{url:read('IDP_WEBHOOK_URL'),secret:read('IDP_WEBHOOK_SECRET')},
    jobBudget, adminOrigin: read('IDP_ADMIN_ORIGIN'),
    erp: { url: read('IDP_ERP_URL'), token: read('IDP_ERP_TOKEN'), mappingPath: read('IDP_ERP_MAPPING') },
    token: read('IDP_API_KEY'), dir: read('IDP_STORE'), port: number('IDP_PORT', 8787, 65535),
    concurrency: number('IDP_CONCURRENCY', DEFAULT_JOB_CONCURRENCY, 8), waiting: number('IDP_QUEUE', 10, 100),
    retentionMs: number('IDP_RETENTION_HOURS', 168, 8760) * 3600000,
    timeoutMs: number('IDP_TIMEOUT_SECONDS', 300, 3600) * 1000,
    settings: { provider, keys, models, baseUrls: { custom: read('IDP_BASE_URL') }, maxPages: number('IDP_MAX_PAGES', 100, 500) },
  };
}
