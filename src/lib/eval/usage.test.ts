import { extractionMonitor, type ContextStats } from '../extractionMonitor';
import { describe, expect, it } from 'vitest';
import { createAssistantMessageEventStream, type AssistantMessage } from '@mariozechner/pi-ai';
import type { StreamFn } from '@mariozechner/pi-agent-core';
import { meteredStream, newUsage } from './usage';

const reply = (input: number, output: number): AssistantMessage => ({ role: 'assistant', content: [], api: 'openai-completions', provider: 'x', model: 'm', usage: { input, output, cacheRead: 0, cacheWrite: 0, totalTokens: input + output, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: 'stop', timestamp: 0 });
const base = (message: AssistantMessage): StreamFn => () => { const s = createAssistantMessageEventStream(); s.push({ type: 'done', reason: 'stop', message }); s.end(message); return s; };

describe('meteredStream', () => {
  it('adds up tokens and requests across calls', async () => {
    const usage = newUsage();
    const fn = meteredStream(usage, base(reply(100, 20)));
    for (let i = 0; i < 2; i++) await (await fn({} as never, {} as never, {} as never)).result();
    await Promise.resolve();
    expect(usage).toEqual({ input: 200, output: 40, requests: 2 });
  });
  it('counts cached input tokens as input, so a provider that reports them apart is not priced at zero', async () => {
    const usage = newUsage();
    const cached = { ...reply(10, 5), usage: { ...reply(10, 5).usage, cacheRead: 900, cacheWrite: 90 } };
    await (await meteredStream(usage, base(cached))({} as never, {} as never, {})).result();
    expect(usage).toEqual({ input: 1000, output: 5, requests: 1 });
  });
  it('counts a request that ended in an error with no usage as one request and zero tokens', async () => {
    const usage = newUsage();
    const errored = { ...reply(0, 0), stopReason: 'error' as const, usage: undefined as never };
    await (await meteredStream(usage, base(errored))({} as never, {} as never, {} as never)).result();
    await Promise.resolve();
    expect(usage).toEqual({ input: 0, output: 0, requests: 1 });
  });
});

it('keeps peak context separate from totals and preserves the billing meter', async () => {
  const usage = newUsage();
  const message = reply(10, 5);
  message.usage.cacheRead = 90;
  message.usage.cacheWrite = 20;
  const stats: ContextStats[] = [];
  const monitor = extractionMonitor(3, s => stats.push(s), meteredStream(usage, base(message)));
  const stream = monitor.watch('extracting', [2,3]);
  for (let i = 0; i < 2; i++) await (await stream({contextWindow:8000, maxTokens:2000} as never, {messages:[]}, {})).result();
  expect(stats.at(-1)).toEqual({phase:'extracting',first:2,last:3,pages:3,budget:8000,outputLimit:2000,calls:2,measured:2,input:240,output:10,peak:125});
  expect(usage).toEqual({input:240,output:10,requests:2});
});
