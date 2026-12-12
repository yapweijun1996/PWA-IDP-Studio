// Aggregates results.jsonl into a Markdown comparison (overall, per tag, per field, role confusion, cost).
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a');
const sum = (rows, f) => rows.reduce((s, r) => s + (f(r) ?? 0), 0);
const usd = n => (n === null ? 'n/a' : `$${n.toFixed(n < 0.1 ? 4 : 3)}`);
function cost(m, rows) {
  if (m.price) return sum(rows, r => ((r.usage?.input ?? 0) * m.price.in + (r.usage?.output ?? 0) * m.price.out) / 1e6);
  if (m.perHour) return sum(rows, r => r.ms) / 3.6e6 * m.perHour;
  return null;
}
const stats = rows => {
  const ok = rows.filter(r => r.metrics); const f = k => sum(ok, r => r.metrics.fields[k]); const rw = k => sum(ok, r => r.metrics.rows[k]);
  return { docs: rows.length, valid: ok.length, typeStrict: sum(ok, r => +r.metrics.type_strict), typeLenient: sum(ok, r => +r.metrics.type_lenient), fieldOk: f('ok'), fieldTotal: f('total'), missing: f('missing'), wrong: f('wrong'), role: f('role_confusion'), pageOk: f('page_ok'),
    boxN: f('box_n'), boxHit: f('box_hit'), iou: f('iou_sum'), rowExact: rw('exact'), rowExpected: rw('expected'), cellOk: rw('cells_ok'), cellTotal: rw('cells_total'), exact: sum(ok, r => +r.metrics.doc_exact), truncated: rows.filter(r => r.truncated).length };
};
export async function report(dir, models) {
  const rows = (await readFile(join(dir, 'results.jsonl'), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));
  const ids = [...new Set(rows.map(r => r.model))]; const by = id => rows.filter(r => r.model === id); const spec = id => models.find(m => m.id === id) ?? {};
  let md = `# Eval report\n\n${rows.length} results, ${new Set(rows.map(r => r.case)).size} cases. Boxes: centre of the model's box inside the true box grown by 1.2% of the page.\n\n## Overall\n\n`;
  md += '| model | docs | JSON ok | type (strict / lenient) | field acc | row exact | cell acc | box hit | docs fully correct | truncated | p50 s | in tok | out tok | cost | cost / 1000 correct fields |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  for (const id of ids) {
    const r = by(id); const s = stats(r); const c = cost(spec(id), r); const ms = r.map(x => x.ms).sort((a, b) => a - b);
    md += `| ${id} | ${s.docs} | ${pct(s.valid, s.docs)} | ${pct(s.typeStrict, s.valid)} / ${pct(s.typeLenient, s.valid)} | ${pct(s.fieldOk, s.fieldTotal)} | ${pct(s.rowExact, s.rowExpected)} | ${pct(s.cellOk, s.cellTotal)} | ${pct(s.boxHit, s.boxN)} | ${pct(s.exact, s.docs)} | ${s.truncated} | ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)} | ${sum(r, x => x.usage?.input)} | ${sum(r, x => x.usage?.output)} | ${usd(c)} | ${c === null || !s.fieldOk ? 'n/a' : usd(c / s.fieldOk * 1000)} |\n`;
  }
  md += '\nField errors: ' + ids.map(id => { const s = stats(by(id)); return `${id} missing ${s.missing}, wrong ${s.wrong}, party/role confusion ${s.role}`; }).join('; ') + '.\n';
  const tags = ['single_page', 'multipage', 'clean', 'scan', 'photo', 'baseline', 'degraded', 'complex', 'bundle', 'three_way', 'locale_zh', 'locale_ms', 'footer_lines', 'rounding', 'long_table', 'stamp', 'cjk'];
  md += '\n## By tag (field acc / row exact, documents)\n\n| tag | ' + ids.join(' | ') + ' |\n|---|' + ids.map(() => '---').join('|') + '|\n';
  for (const tag of tags) {
    const cells = ids.map(id => { const r = by(id).filter(x => x.tags.includes(tag) || x.quality === tag); if (!r.length) return '-'; const s = stats(r); return `${pct(s.fieldOk, s.fieldTotal)} / ${pct(s.rowExact, s.rowExpected)} (${r.length})`; });
    if (cells.some(c => c !== '-')) md += `| ${tag} | ${cells.join(' | ')} |\n`;
  }
  md += '\n## By document type (field acc / row exact)\n\n| type | ' + ids.join(' | ') + ' |\n|---|' + ids.map(() => '---').join('|') + '|\n';
  for (const type of [...new Set(rows.map(r => r.type))].sort()) md += `| ${type} | ${ids.map(id => { const r = by(id).filter(x => x.type === type); const s = stats(r); return r.length ? `${pct(s.fieldOk, s.fieldTotal)} / ${pct(s.rowExact, s.rowExpected)} (${r.length})` : '-'; }).join(' | ')} |\n`;
  md += '\n## Weakest fields\n\n';
  for (const id of ids) {
    const agg = {}; for (const r of by(id).filter(x => x.metrics)) for (const [k, v] of Object.entries(r.metrics.fields.by_key)) { agg[k] ??= { total: 0, ok: 0 }; agg[k].total += v.total; agg[k].ok += v.ok; }
    const worst = Object.entries(agg).filter(([, v]) => v.total >= 3).sort((a, b) => a[1].ok / a[1].total - b[1].ok / b[1].total).slice(0, 5);
    md += `- **${id}**: ${worst.map(([k, v]) => `${k} ${pct(v.ok, v.total)} (${v.total})`).join(', ') || 'n/a'}\n`;
  }
  const errs = rows.filter(r => r.error); if (errs.length) md += `\n## Errors (${errs.length})\n\n` + errs.slice(0, 15).map(r => `- ${r.model} ${r.case} d${r.doc}: ${r.error.slice(0, 140)}`).join('\n') + '\n';
  await writeFile(join(dir, 'report.md'), md);
  return md;
}
if (import.meta.url === `file://${process.argv[1]}`) { const { configuredModels } = await import('./models.mjs'); console.log(await report(process.argv[2], await configuredModels().catch(() => []))); }
