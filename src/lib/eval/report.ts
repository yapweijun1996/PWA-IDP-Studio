// One table model for a run, rendered as CSV, a standalone HTML page, or an Excel workbook. Numbers stay numbers (a rate is a fraction
// formatted by the reader), text that a spreadsheet could read as a formula is neutralised, and nothing here touches the DOM.
import { groupBy, summarize, type EvalRun } from './run';

export type Cell = string | number | null;
export interface Table { name: string; header: string[]; rows: Cell[][]; /** fractions 0..1 shown as percentages: column indexes, except in Summary where they are row indexes */ percent?: number[] }

export function reportTables(run: EvalRun): Table[] {
  const t = summarize(run.results);
  const summary: Table = { name: 'Summary', header: ['Measure', 'Value'], rows: [
    ['Test set', `${run.testset.id} v${run.testset.version}`], ['Test set hash', run.testset.set_hash], ['Scorer version', run.scorer_version], ['App version', run.app_version],
    ['Provider', run.model.provider], ['Model', run.model.model], ['Endpoint', run.model.endpoint ?? ''], ['Status', run.status],
    ['Started', new Date(run.started_at).toISOString()], ['Cases run', t.cases], ['Cases planned', run.planned.length], ['Cases failed', t.errors],
    ['Documents expected', t.docs], ['Documents found', t.matched], ['Documents missed', t.missed], ['Extra documents', t.extra],
    ['Fields right', t.fields_ok], ['Fields required', t.fields_total], ['Field accuracy', t.field_accuracy],
    ['Rows fully right', t.rows_exact], ['Rows expected', t.rows_expected], ['Row exactness', t.row_exactness], ['Box hit rate', t.box_hit_rate],
    ['Input tokens', t.usage.input], ['Output tokens', t.usage.output], ['Requests', t.usage.requests], ['Seconds', Math.round(t.ms / 1000)],
  ] };
  const percentRows = ['Field accuracy', 'Row exactness', 'Box hit rate'];
  const byTag: Table = { name: 'By tag', header: ['Tag', 'Cases', 'Field accuracy', 'Row exactness', 'Documents found', 'Documents expected'], percent: [2, 3],
    rows: Object.entries(groupBy(run.results, r => r.tags)).sort(([a], [b]) => a.localeCompare(b)).map(([k, g]) => [k, g.cases, g.field_accuracy, g.row_exactness, g.matched, g.docs]) };
  const cases: Table = { name: 'Cases', header: ['Suite', 'Case', 'Quality', 'Tags', 'Status', 'Documents expected', 'Documents found', 'Extra', 'Fields right', 'Fields required', 'Rows fully right', 'Rows expected', 'Input tokens', 'Output tokens', 'Requests', 'Seconds', 'Error'],
    rows: run.results.map(r => { const s = summarize([r]); return [r.suite, r.case_id, r.quality, r.tags.join(' '), r.status, r.truth_docs, r.matched, r.extra, s.fields_ok, s.fields_total, s.rows_exact, s.rows_expected, r.usage.input, r.usage.output, r.usage.requests, +(r.ms / 1000).toFixed(1), r.error ?? '']; }) };
  summary.percent = summary.rows.flatMap((r, i) => percentRows.includes(String(r[0])) ? [i] : []); // row indexes for the summary table
  return [summary, byTag, cases];
}

/** Spreadsheets run text starting with = + - @ as a formula; a leading apostrophe-like guard keeps model output and file names inert. */
export const safeText = (v: string) => /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
const cell = (v: Cell) => v === null ? '' : typeof v === 'number' ? String(v) : safeText(v);
const csvField = (v: string) => /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;

/** The Cases table as CSV (UTF-8 with a byte-order mark so Excel reads accents correctly), one row per test case. */
export const toCsv = (run: EvalRun) => tableToCsv(reportTables(run)[2]);
export function tableToCsv(cases: Table): string {
  return '﻿' + [cases.header, ...cases.rows.map(r => r.map(cell))].map(row => row.map(c => csvField(String(c))).join(',')).join('\r\n') + '\r\n';
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const show = (t: Table, v: Cell, col: number, row: number) => v === null ? '' : typeof v === 'number' && (t.name === 'Summary' ? t.percent?.includes(row) : t.percent?.includes(col)) ? `${(v * 100).toFixed(1)}%` : String(v);

const el = (tag: string, inner: string, attrs = '') => `<${tag}${attrs}>${inner}</${tag}>`;

/** A single self-contained HTML file: no scripts, no external assets, everything escaped. System colours follow the reader's light or dark setting. */
export const toHtml = (run: EvalRun) => tablesToHtml(`Evaluation: ${run.model.provider} ${run.model.model} on ${run.testset.id} v${run.testset.version}`, reportTables(run));
export function tablesToHtml(title: string, tables: Table[]): string {
  const body = tables.map(t => `${el('h2', esc(t.name))}\n${el('table', el('thead', el('tr', t.header.map(h => el('th', esc(h))).join(''))) + '\n' + el('tbody', t.rows.map((r, i) => el('tr', r.map((v, c) => el('td', esc(show(t, v, c, i)), typeof v === 'number' ? ' class="n"' : '')).join(''))).join('\n')))}`).join('\n');
  const css = 'body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:CanvasText;background:Canvas;color-scheme:light dark}h1{font-size:20px}h2{font-size:16px;margin-top:28px}table{border-collapse:collapse;margin-top:8px}th,td{border:1px solid GrayText;padding:4px 10px;text-align:left}th{font-weight:700}td.n{text-align:right;font-variant-numeric:tabular-nums}';
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>\n<style>${css}</style></head><body>\n${el('h1', esc(title))}\n<p>Scores are only comparable between runs of the same test set version and hash.</p>\n${body}\n</body></html>\n`;
}
