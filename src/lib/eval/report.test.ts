import { describe, expect, it } from 'vitest';
import { reportTables, safeText, toCsv, toHtml } from './report';
import { toXlsx } from './xlsx';
import { crc32, zip } from './zip';
import { caseResult, type EvalRun } from './run';
import type { AlignResult } from './align';
import type { DocScore } from './score';

const score = (ok: number, total: number): DocScore => ({ type_strict: true, type_lenient: true, doc_exact: ok === total, fields: { total, ok, missing: 0, wrong: total - ok, role_confusion: 0, page_ok: total, box_n: 0, box_hit: 0, iou_sum: 0, by_key: {} }, rows: { expected: 2, got: 2, exact: 1, cells_total: 0, cells_ok: 0, by_col: {}, recall: 1 } });
const align = (ok: number): AlignResult => ({ docs: [{ truth_index: 0, predicted_index: 0, score: score(ok, 7), required_fields: 7 }], truth_docs: 1, matched: 1, missed: 0, extra: 0, noise_only: 0, failed: 0 });
const run = (): EvalRun => ({ id: 'r', testset: { id: 'idp-synth', version: 1, set_hash: 'abc' }, scorer_version: '1', app_version: 'dev', model: { provider: 'openai', model: 'gpt-6-luna' }, planned: [{ suite: 'mix', case_id: 'a' }, { suite: 'mix', case_id: 'b' }],
  results: [caseResult({ suite: 'mix', case_id: 'a', tags: ['baseline', 'single_page'], quality: 'clean', ms: 2500, usage: { input: 1000, output: 200, requests: 2 } }, ['purchase_invoice'], align(7)),
    { ...caseResult({ suite: 'mix', case_id: 'b', tags: ['baseline'], quality: 'scan', ms: 100, usage: { input: 0, output: 0, requests: 1 } }, ['purchase_invoice'], align(0)), status: 'error', error: '=HYPERLINK("http://evil","x"), "quoted"\nnext line' }],
  status: 'complete', started_at: Date.UTC(2026, 11, 12), updated_at: 0 });

describe('report tables', () => {
  it('summarises totals and keeps rates as fractions', () => {
    const [summary] = reportTables(run());
    const get = (k: string) => summary.rows.find(r => r[0] === k)![1];
    expect(get('Fields right')).toBe(7); expect(get('Field accuracy')).toBeCloseTo(0.5); expect(get('Input tokens')).toBe(1000); expect(get('Model')).toBe('gpt-6-luna');
  });
});
describe('csv', () => {
  it('has a header, one row per case, quotes embedded quotes and newlines, and defuses formulas', () => {
    const csv = toCsv(run());
    expect(csv.startsWith('﻿Suite,Case,')).toBe(true);
    expect(csv.split('\r\n')[1]).toContain('mix,a,clean,baseline single_page,done,1,1,0,7,7,1,2,1000,200,2,2.5,');
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"",""x""), ""quoted""\nnext line"`);
  });
  it('guards every leading formula character', () => { for (const s of ['=1', '+1', '-1', '@x', '\tx']) expect(safeText(s).startsWith("'")).toBe(true); expect(safeText('plain')).toBe('plain'); });
});
describe('html', () => {
  it('is self-contained, escapes model-controlled text, shows percentages, and has no scripts', () => {
    const r = run(); r.results[1].error = '<script>alert(1)</script>';
    const html = toHtml(r);
    expect(html).not.toMatch(/<script/i); expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('50.0%'); expect(html).toContain('idp-synth v1'); expect(html).not.toMatch(/(src|href)=/);
  });
});
describe('zip and xlsx', () => {
  it('computes the standard CRC-32 check value', () => { expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926); });
  it('writes a readable archive: central directory, sizes and checksums agree with the entries', () => {
    const files = [{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'dir/b.txt', data: new TextEncoder().encode('é') }];
    const bytes = zip(files); const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = bytes.length - 22; expect(v.getUint32(end, true)).toBe(0x06054b50); expect(v.getUint16(end + 10, true)).toBe(2);
    let p = v.getUint32(end + 16, true);
    for (const f of files) {
      expect(v.getUint32(p, true)).toBe(0x02014b50);
      expect(v.getUint32(p + 16, true)).toBe(crc32(f.data)); expect(v.getUint32(p + 20, true)).toBe(f.data.length);
      const local = v.getUint32(p + 42, true); expect(v.getUint32(local, true)).toBe(0x04034b50);
      const n = v.getUint16(local + 26, true); expect(new TextDecoder().decode(bytes.slice(local + 30, local + 30 + n))).toBe(f.name);
      expect(Array.from(bytes.slice(local + 30 + n, local + 30 + n + f.data.length))).toEqual(Array.from(f.data));
      p += 46 + v.getUint16(p + 28, true);
    }
  });
  it('produces a workbook with the expected parts and sheets, formula text stored inert', () => {
    const text = new TextDecoder().decode(toXlsx(run()));
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet3.xml']) expect(text).toContain(name);
    expect(text).toContain('<sheet name="Summary"'); expect(text).toContain('<sheet name="Cases"');
    expect(text).toContain("'=HYPERLINK");
  });
});
