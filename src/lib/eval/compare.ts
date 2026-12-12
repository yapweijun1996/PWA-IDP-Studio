// Side-by-side comparison of two runs. Only runs of the same test set version (same id, version and hash) and the same scorer
// are comparable: a score from v1 and a score from v2 measure different things. Only the cases both runs finished are compared,
// so a run that covered fewer cases is not penalised.
import { summarize, type EvalCaseResult, type EvalRun, type EvalTotals } from './run';

export interface CaseDelta { key: string; a: { fields_ok: number; fields_total: number; rows_exact: number; matched: number; failed: boolean }; b: CaseDelta['a']; change: 'better' | 'worse' | 'same' }
export type Comparison =
  | { ok: false; reason: string }
  | { ok: true; common: number; onlyA: number; onlyB: number; a: EvalTotals; b: EvalTotals; cases: CaseDelta[] };

const key = (r: EvalCaseResult) => `${r.suite}/${r.case_id}`;
const brief = (r: EvalCaseResult) => { const t = summarize([r]); return { fields_ok: t.fields_ok, fields_total: t.fields_total, rows_exact: t.rows_exact, matched: r.matched, failed: r.status === 'error' }; };

/** Why two runs cannot be compared, or null when they can. */
export function incomparable(a: EvalRun, b: EvalRun): string | null {
  if (a.testset.id !== b.testset.id) return `They use different test sets (${a.testset.id} and ${b.testset.id}).`;
  if (a.testset.version !== b.testset.version || a.testset.set_hash !== b.testset.set_hash) return `They use different versions of ${a.testset.id} (v${a.testset.version} and v${b.testset.version}). Scores are only comparable within one version.`;
  if (a.scorer_version !== b.scorer_version) return `They were scored with different scorer versions (${a.scorer_version} and ${b.scorer_version}).`;
  return null;
}

export function compareRuns(a: EvalRun, b: EvalRun): Comparison {
  const reason = incomparable(a, b);
  if (reason) return { ok: false, reason };
  const inB = new Map(b.results.map(r => [key(r), r]));
  const common = a.results.filter(r => inB.has(key(r)));
  const commonKeys = new Set(common.map(key));
  const bCommon = b.results.filter(r => commonKeys.has(key(r)));
  if (!common.length) return { ok: false, reason: 'The two runs have no finished case in common.' };
  const cases = common.map(r => {
    const x = brief(r); const y = brief(inB.get(key(r))!);
    const change: CaseDelta['change'] = y.fields_ok > x.fields_ok || (y.fields_ok === x.fields_ok && (y.rows_exact > x.rows_exact || y.matched > x.matched)) ? 'better'
      : y.fields_ok < x.fields_ok || (y.fields_ok === x.fields_ok && (y.rows_exact < x.rows_exact || y.matched < x.matched)) ? 'worse' : 'same';
    return { key: key(r), a: x, b: y, change };
  });
  return { ok: true, common: common.length, onlyA: a.results.length - common.length, onlyB: b.results.length - common.length, a: summarize(common), b: summarize(bCommon), cases };
}
