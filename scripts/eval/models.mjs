// Model adapters for the eval runner. Each takes {system, text, images: Buffer[] (JPEG)} and returns
// {text, usage:{input, output, reasoning}, finish: 'stop'|'length'|string}. Keys come from the git-ignored .env only.
import { loadEnv } from '../e2e/real.mjs';

// Prices in USD per million tokens, copied from the OpenRouter catalog on 2026-12-12 (the providers' list prices).
// Haiku 5.5 is $0.50/$2.50 above 100k prompt tokens and Luna $0.20/$0.75 above 272k; one page request is far below both.
export const PRICES = { openai: { in: 0.1, out: 0.5 }, anthropic: { in: 0.1, out: 0.5 } };

export async function configuredModels(only) {
  const env = { ...(await loadEnv()), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(OPENAI|ANTHROPIC|QWEN)_/.test(k))) };
  const all = [
    env.OPENAI_API_KEY && { id: 'openai', kind: 'openai', model: env.OPENAI_MODEL || 'gpt-6-luna', key: env.OPENAI_API_KEY, effort: env.OPENAI_REASONING_EFFORT || null, price: PRICES.openai, concurrency: 4 },
    env.ANTHROPIC_API_KEY && { id: 'anthropic', kind: 'anthropic', model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5', key: env.ANTHROPIC_API_KEY, price: PRICES.anthropic, concurrency: 4 },
    env.QWEN_BASE_URL && { id: 'qwen', kind: 'chat', model: env.QWEN_MODEL || 'unsloth/Qwen3.8-27B-GGUF:UD-Q4_K_M', baseUrl: env.QWEN_BASE_URL.replace(/\/+$/, ''), maxTokens: Number(env.QWEN_MAX_TOKENS) || null, key: env.QWEN_API_KEY || null, price: null, perHour: env.QWEN_COST_PER_HOUR ? Number(env.QWEN_COST_PER_HOUR) : null, concurrency: 1 },
  ].filter(Boolean);
  const wanted = only ? only.split(',') : all.map(m => m.id);
  for (const id of wanted) if (!all.some(m => m.id === id)) throw new Error(`Model "${id}" is not configured (set its variables in .env)`);
  return all.filter(m => wanted.includes(m.id));
}

const b64 = buf => buf.toString('base64');
async function post(url, headers, body, secrets) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(15 * 60_000) });
      const raw = await res.text();
      if (res.ok) return JSON.parse(raw);
      last = new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
      if (![408, 409, 429, 500, 502, 503, 504, 529].includes(res.status)) break;
    } catch (e) { last = e; }
    await new Promise(r => setTimeout(r, 2000 * 2 ** attempt));
  }
  throw new Error(secrets.reduce((m, s) => (s ? m.replaceAll(s, '[REDACTED]') : m), last.message));
}

/** Streaming chat completions. The Qwen tunnel (Cloudflare) cuts a non-streaming response after about 100 s (HTTP 524), so long outputs must stream. Returns the same shape as a non-streaming reply. */
async function postChatStream(url, headers, body, secrets) {
  let last;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ ...body, stream: true, stream_options: { include_usage: true } }), signal: AbortSignal.timeout(20 * 60_000) });
      if (!res.ok) { last = new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`); if (![408, 409, 429, 500, 502, 503, 504, 524, 529].includes(res.status)) break; }
      else {
        let content = ''; let finish = null; let usage = null; let buf = '';
        for await (const chunk of res.body) {
          buf += Buffer.from(chunk).toString('utf8'); let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
            if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
            const j = JSON.parse(line.slice(5)); const c = j.choices?.[0];
            if (c?.delta?.content) content += c.delta.content;
            if (c?.finish_reason) finish = c.finish_reason;
            if (j.usage) usage = j.usage;
          }
        }
        return { choices: [{ message: { content }, finish_reason: finish }], usage: usage ?? {} };
      }
    } catch (e) { last = e; }
    await new Promise(r => setTimeout(r, 5000 * (attempt + 1)));
  }
  throw new Error(secrets.reduce((m, x) => (x ? m.replaceAll(x, '[REDACTED]') : m), last.message));
}

export async function call(m, { system, text, images, maxTokens = 16000 }) {
  const secrets = [m.key];
  if (m.kind === 'openai') {
    const j = await post('https://api.openai.com/v1/responses', { Authorization: `Bearer ${m.key}` }, {
      model: m.model, instructions: system, max_output_tokens: maxTokens, ...(m.effort ? { reasoning: { effort: m.effort } } : {}),
      input: [{ role: 'user', content: [{ type: 'input_text', text }, ...images.map(i => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${b64(i)}` }))] }],
    }, secrets);
    const out = (j.output ?? []).filter(o => o.type === 'message').flatMap(o => o.content ?? []).filter(c => c.type === 'output_text').map(c => c.text).join('');
    return { text: out, usage: { input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0, reasoning: j.usage?.output_tokens_details?.reasoning_tokens ?? 0 }, finish: j.status === 'incomplete' ? 'length' : 'stop' };
  }
  if (m.kind === 'anthropic') {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': m.key, 'anthropic-version': '2023-06-01' }, {
      model: m.model, max_tokens: maxTokens, system,
      messages: [{ role: 'user', content: [...images.map(i => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64(i) } })), { type: 'text', text }] }],
    }, secrets);
    return { text: (j.content ?? []).filter(c => c.type === 'text').map(c => c.text).join(''), usage: { input: j.usage?.input_tokens ?? 0, output: j.usage?.output_tokens ?? 0, reasoning: 0 }, finish: j.stop_reason === 'max_tokens' ? 'length' : 'stop' };
  }
  const j = await postChatStream(`${m.baseUrl}/v1/chat/completions`, m.key ? { Authorization: `Bearer ${m.key}` } : {}, {
    model: m.model, max_tokens: m.maxTokens ?? maxTokens, temperature: 0,
    messages: [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text }, ...images.map(i => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64(i)}` } }))] }],
  }, [m.key, m.baseUrl]);
  const c = j.choices?.[0];
  return { text: c?.message?.content ?? '', usage: { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0, reasoning: j.usage?.completion_tokens_details?.reasoning_tokens ?? 0 }, finish: c?.finish_reason === 'length' ? 'length' : (c?.finish_reason ?? 'stop') };
}
