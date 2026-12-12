import { describe, expect, it } from 'vitest';
import { best, leaderboards, leaderboardTable } from './leaderboard';
import { costUsd, openRouterPrice, priceFor } from './pricing';
import { tableToCsv, tablesToHtml } from './report';
import { tablesToXlsx } from './xlsx';
import { caseResult, type EvalRun } from './run';
import type { AlignResult } from './align';
import type { DocScore } from './score';

const score = (ok: number, total: number, rows = 0): DocScore => ({ type_strict: true, type_lenient: true, doc_exact: ok === total, fields: { total, ok, missing: 0, wrong: total - ok, role_confusion: 0, page_ok: total, box_n: 0, box_hit: 0, iou_sum: 0, by_key: {} }, rows: { expected: rows, got: rows, exact: rows, cells_total: 0, cells_ok: 0, by_col: {}, recall: 1 } });
const res = (id: string, ok: number, total = 7, usage = { input: 100, output: 50, requests: 2 }) => {
  const align: AlignResult = { docs: [{ truth_index: 0, predicted_index: 0, score: score(ok, total), required_fields: total }], truth_docs: 1, matched: 1, missed: 0, extra: 0, noise_only: 0, failed: 0 };
  return caseResult({ suite: 'mix', case_id: id, tags: [], quality: 'clean', ms: 1000, usage }, ['x'], align);
};
const run = (results: ReturnType<typeof res>[], over: Partial<EvalRun> = {}): EvalRun => ({ id: 'r', testset: { id: 'idp-synth', version: 1, set_hash: 'h1' }, scorer_version: '1', app_version: 'd', model: { provider: 'openai', model: 'm' }, planned: [], results, status: 'complete', started_at: 0, updated_at: 0, ...over });

const m = (provider: string, model: string, results: ReturnType<typeof res>[], over: Partial<EvalRun> = {}) => run(results, { id: `${provider}/${model}`, model: { provider, model }, ...over });

describe('pricing', () => {
  it('costs tokens at the recorded price, and nothing without one', () => {
    expect(costUsd({ input: 1_000_000, output: 500_000, requests: 1 }, { input: 0.1, output: 0.5 })).toBeCloseTo(0.35);
    expect(costUsd({ input: 5, output: 5, requests: 1 })).toBeNull();
  });
  it('reads an OpenRouter price per token as dollars per million', () => {
    const list = { data: [{ id: 'a/b', pricing: { prompt: '0.0000001', completion: '0.0000005' } }] };
    expect(openRouterPrice(list, 'a/b')).toEqual({ input: expect.closeTo(0.1), output: expect.closeTo(0.5) });
    expect(openRouterPrice(list, 'x/y')).toBeNull();
  });
  it('prefers the typed price, then the built-in table, then OpenRouter, and never throws', async () => {
    const boom = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await priceFor('custom', 'q', { input: 1, output: 2 }, boom)).toEqual({ input: 1, output: 2 });
    expect(await priceFor('openai', 'gpt-6-luna', undefined, boom)).toEqual({ input: 0.1, output: 0.5 });
    expect(await priceFor('openrouter', 'a/b', undefined, boom)).toBeUndefined();
    expect(await priceFor('custom', 'q', undefined, boom)).toBeUndefined();
    const ok = (async () => ({ ok: true, json: async () => ({ data: [{ id: 'a/b', pricing: { prompt: '0.000001', completion: '0.000002' } }] }) })) as unknown as typeof fetch;
    expect(await priceFor('openrouter', 'a/b', undefined, ok)).toEqual({ input: expect.closeTo(1), output: expect.closeTo(2) });
  });
});

describe('leaderboards', () => {
  const luna = m('openai', 'luna', [res('c1', 7), res('c2', 7)], { price: { input: 0.1, output: 0.5 } });
  const haiku = m('anthropic', 'haiku', [res('c1', 7), res('c2', 5)], { price: { input: 0.2, output: 1 } });
  const qwen = m('custom', 'qwen', [res('c1', 7)]);
  it('ranks by field accuracy and marks the leader of each column among complete runs only', () => {
    const [board] = leaderboards([haiku, luna, qwen]);
    expect(board.entries.map(e => e.label)).toEqual(['openai · luna', 'custom · qwen', 'anthropic · haiku']);
    expect(board.planned).toBe(2);
    expect(board.entries.find(e => e.label === 'custom · qwen')!.partial).toBe(true);
    expect([...best(board, 'field_accuracy')].map(e => e.label)).toEqual(['openai · luna']);
    expect([...best(board, 'cost')].map(e => e.label)).toEqual(['openai · luna']);
    expect(board.entries.find(e => e.label === 'custom · qwen')!.cost).toBeNull();
  });
  it('computes cost per 1000 correct fields', () => {
    const [board] = leaderboards([luna]);
    const e = board.entries[0];
    expect(e.cost).toBeCloseTo((200 * 0.1 + 100 * 0.5) / 1e6);
    expect(e.cost_per_1000_fields).toBeCloseTo(e.cost! / 14 * 1000);
  });
  it('never mixes test set versions or scorer versions on one board', () => {
    const v2 = m('openai', 'luna2', [res('c1', 7)], { testset: { id: 'idp-synth', version: 2, set_hash: 'h2' } });
    const s2 = m('openai', 'luna3', [res('c1', 7)], { scorer_version: '2' });
    expect(leaderboards([luna, v2, s2])).toHaveLength(3);
  });
  it('skips runs with no finished case', () => { expect(leaderboards([m('openai', 'x', [])])).toEqual([]); });
  it('exports the board as CSV, HTML and a valid zip', () => {
    const [board] = leaderboards([luna, haiku]);
    const table = leaderboardTable(board);
    expect(tableToCsv(table)).toContain('Model,Cases,Complete,Field accuracy');
    expect(tablesToHtml('t', [table])).toContain('openai · luna');
    expect(Array.from(tablesToXlsx([table]).slice(0, 2))).toEqual([0x50, 0x4b]);
  });
});
