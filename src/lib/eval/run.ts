// What an evaluation run records and how its totals are computed. Pure: no DOM, no storage, no network.
import type { DocScore } from './score';
import type { AlignResult, PredictedDoc } from './align';

export interface Price { input: number; output: number }
export interface EvalUsage { input: number; output: number; requests: number }
/** What the model returned for a document that was not scored perfectly (or not found); kept so the cause of a miss can be read afterwards. Perfect documents carry none, to keep a run small. */
export interface EvalDocResult { truth_index: number; document_type: string; required_fields: number; matched: boolean; score: DocScore | null; got?: PredictedDoc | null }
export interface EvalCaseResult {
  suite: string;
  case_id: string;
  tags: string[];
  quality: string;
  status: 'done' | 'error';
  ms: number;
  usage: EvalUsage;
  error?: string;
  truth_docs: number; matched: number; missed: number; extra: number; noise_only: number; failed: number;
  docs: EvalDocResult[];
  /** predicted documents that matched no true document */
  extras?: PredictedDoc[];
}
export type EvalRunStatus = 'running' | 'paused' | 'complete' | 'cancelled';
export interface EvalRun {
  id: string;
  testset: { id: string; version: number; set_hash: string };
  scorer_version: string;
  app_version: string;
  /** which model produced the results; the endpoint is kept for custom providers so two self-hosted servers can be told apart */
  model: { provider: string; model: string; endpoint?: string; /** the date reading rule in force; absent means automatic */ date_format?: string };
  /** every case this run intends to do, in order; resuming continues with the ones that have no result yet */
  planned: { suite: string; case_id: string }[];
  results: EvalCaseResult[];
  /** USD per million tokens at the time of the run; absent when no price is known (self-hosted models). Cost is derived from this and the token usage. */
  price?: Price;
  status: EvalRunStatus;
  started_at: number;
  updated_at: number;
}

export const emptyUsage = (): EvalUsage => ({ input: 0, output: 0, requests: 0 });

const perfect = (s: DocScore | null) => !!s && s.doc_exact && s.fields.ok === s.fields.total && s.rows.exact === s.rows.expected;
export function caseResult(base: Pick<EvalCaseResult, 'suite' | 'case_id' | 'tags' | 'quality' | 'ms' | 'usage'>, types: string[], align: AlignResult, predicted: PredictedDoc[] = []): EvalCaseResult {
  const used = new Set(align.docs.map(d => d.predicted_index));
  const extras = predicted.filter((_, i) => !used.has(i));
  return {
    ...base, status: 'done', truth_docs: align.truth_docs, matched: align.matched, missed: align.missed, extra: align.extra, noise_only: align.noise_only, failed: align.failed,
    docs: align.docs.map(d => ({ truth_index: d.truth_index, document_type: types[d.truth_index], required_fields: d.required_fields, matched: d.predicted_index !== null, score: d.score,
      ...(perfect(d.score) || !predicted.length ? {} : { got: d.predicted_index === null ? null : predicted[d.predicted_index] }) })),
    ...(extras.length ? { extras } : {}),
  };
}
/** A case that could not be run at all (the request failed, the file could not be read). Its documents count as missed, every field wrong. */
export function failedCase(base: Pick<EvalCaseResult, 'suite' | 'case_id' | 'tags' | 'quality' | 'ms' | 'usage'>, types: string[], requiredFields: number[], error: string): EvalCaseResult {
  return {
    ...base, status: 'error', error, truth_docs: types.length, matched: 0, missed: types.length, extra: 0, noise_only: 0, failed: 0,
    docs: types.map((t, i) => ({ truth_index: i, document_type: t, required_fields: requiredFields[i], matched: false, score: null })),
  };
}

export interface EvalTotals {
  cases: number; errors: number; docs: number; matched: number; missed: number; extra: number;
  fields_total: number; fields_ok: number; field_accuracy: number;
  rows_expected: number; rows_exact: number; row_exactness: number;
  box_hit: number; box_total: number; box_hit_rate: number;
  docs_exact: number; doc_exact_rate: number;
  type_lenient: number; type_accuracy: number;
  usage: EvalUsage; ms: number;
}
const ratio = (a: number, b: number) => (b ? a / b : 0);

/** Missed documents and unscored ones count every required field as wrong, so a model cannot look better by failing to answer. */
export function summarize(results: EvalCaseResult[]): EvalTotals {
  const t: EvalTotals = { cases: results.length, errors: 0, docs: 0, matched: 0, missed: 0, extra: 0, fields_total: 0, fields_ok: 0, field_accuracy: 0, rows_expected: 0, rows_exact: 0, row_exactness: 0, box_hit: 0, box_total: 0, box_hit_rate: 0, docs_exact: 0, doc_exact_rate: 0, type_lenient: 0, type_accuracy: 0, usage: emptyUsage(), ms: 0 };
  for (const r of results) {
    if (r.status === 'error') t.errors++;
    t.matched += r.matched; t.missed += r.missed; t.extra += r.extra; t.docs += r.truth_docs; t.ms += r.ms;
    t.usage.input += r.usage.input; t.usage.output += r.usage.output; t.usage.requests += r.usage.requests;
    for (const d of r.docs) {
      t.fields_total += d.score?.fields.total ?? d.required_fields;
      if (!d.score) continue;
      t.fields_ok += d.score.fields.ok; t.rows_expected += d.score.rows.expected; t.rows_exact += d.score.rows.exact;
      t.box_hit += d.score.fields.box_hit; t.box_total += d.score.fields.total;
      t.docs_exact += d.score.doc_exact ? 1 : 0; t.type_lenient += d.score.type_lenient ? 1 : 0;
    }
  }
  t.field_accuracy = ratio(t.fields_ok, t.fields_total); t.row_exactness = ratio(t.rows_exact, t.rows_expected);
  t.box_hit_rate = ratio(t.box_hit, t.box_total); t.doc_exact_rate = ratio(t.docs_exact, t.docs); t.type_accuracy = ratio(t.type_lenient, t.docs);
  return t;
}

/** Totals for a slice: by document type, by tag, by suite. */
export function groupBy(results: EvalCaseResult[], key: (r: EvalCaseResult) => string[]): Record<string, EvalTotals> {
  const groups = new Map<string, EvalCaseResult[]>();
  for (const r of results) for (const k of key(r)) groups.set(k, [...(groups.get(k) ?? []), r]);
  return Object.fromEntries([...groups].map(([k, rs]) => [k, summarize(rs)]));
}
export const isFinished = (run: EvalRun) => run.status === 'complete' || run.status === 'cancelled';
export const remaining = (run: EvalRun) => run.planned.filter(p => !run.results.some(r => r.suite === p.suite && r.case_id === p.case_id));
