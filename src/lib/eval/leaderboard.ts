// The model league table: every finished run of one test set version side by side. Pure; comparability is decided here, not by the page.
import { summarize, type EvalRun } from './run';
import { costUsd } from './pricing';
import type { Table } from './report';

export interface Entry {
  run: EvalRun; label: string; cases: number; partial: boolean;
  field_accuracy: number; row_exactness: number; box_hit_rate: number; docs_found: number; docs: number; extra: number; errors: number;
  cost: number | null; cost_per_1000_fields: number | null; seconds: number; median_case_seconds: number;
}
export interface Board { key: string; testset: EvalRun['testset']; scorer_version: string; planned: number; entries: Entry[] }

const setKey = (r: EvalRun) => `${r.testset.id}@${r.testset.version}#${r.testset.set_hash}#${r.scorer_version}`;
const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const runLabel = (r: EvalRun) => `${r.model.provider} · ${r.model.model}${r.model.date_format ? ` (dates ${r.model.date_format})` : ''}`;

/** One board per test set version (and hash and scorer). A run that did not finish every planned case is listed but marked partial; the best-per-column marks only consider runs with the board's full case count. */
export function leaderboards(runs: EvalRun[]): Board[] {
  const groups = new Map<string, EvalRun[]>();
  for (const r of runs) if (r.results.length > 0) groups.set(setKey(r), [...(groups.get(setKey(r)) ?? []), r]);
  return [...groups].map(([key, rs]) => {
    const planned = Math.max(...rs.map(r => r.results.length));
    const entries = rs.map((run): Entry => {
      const t = summarize(run.results); const cost = costUsd(t.usage, run.price);
      return { run, label: runLabel(run), cases: t.cases, partial: t.cases < planned, field_accuracy: t.field_accuracy, row_exactness: t.row_exactness, box_hit_rate: t.box_hit_rate,
        docs_found: t.matched, docs: t.docs, extra: t.extra, errors: t.errors, cost, cost_per_1000_fields: cost !== null && t.fields_ok ? cost / t.fields_ok * 1000 : null,
        seconds: t.ms / 1000, median_case_seconds: median(run.results.map(c => c.ms / 1000)) };
    }).sort((a, b) => b.field_accuracy - a.field_accuracy);
    return { key, testset: rs[0].testset, scorer_version: rs[0].scorer_version, planned, entries };
  });
}

export type Measure = 'field_accuracy' | 'row_exactness' | 'box_hit_rate' | 'cost' | 'cost_per_1000_fields' | 'median_case_seconds';
const HIGHER: Record<Measure, boolean> = { field_accuracy: true, row_exactness: true, box_hit_rate: true, cost: false, cost_per_1000_fields: false, median_case_seconds: false };
/** The entry that leads a column among complete runs (ties share the mark); null when no complete run has a value. */
export function best(board: Board, m: Measure): Set<Entry> {
  const pool = board.entries.filter(e => !e.partial && e[m] !== null);
  if (!pool.length) return new Set();
  const top = pool.map(e => e[m] as number).reduce((a, b) => (HIGHER[m] ? Math.max(a, b) : Math.min(a, b)));
  return new Set(pool.filter(e => e[m] === top));
}

export function leaderboardTable(board: Board): Table {
  return { name: 'Leaderboard', percent: [3, 4, 5],
    header: ['Model', 'Cases', 'Complete', 'Field accuracy', 'Row exactness', 'Box hit rate', 'Documents found', 'Documents expected', 'Extra documents', 'Cost (USD)', 'Cost per 1000 correct fields (USD)', 'Median seconds per case', 'Total seconds'],
    rows: board.entries.map(e => [e.label, e.cases, e.partial ? 'no' : 'yes', e.field_accuracy, e.row_exactness, e.box_hit_rate, e.docs_found, e.docs, e.extra, e.cost, e.cost_per_1000_fields, Math.round(e.median_case_seconds * 10) / 10, Math.round(e.seconds)]) };
}
export const boardTitle = (b: Board) => `Model comparison on ${b.testset.id} v${b.testset.version}`;
