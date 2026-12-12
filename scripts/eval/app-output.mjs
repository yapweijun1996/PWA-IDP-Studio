// Maps a stored app batch to the shape scripts/eval/score.mjs reads (header fields with wire-format boxes, rows as {key:{value}}).
export function toOutput(tx, all = [], batch = null) {
  const { line_items: own = [], ...header } = tx.data;
  const line_items = own.length ? own : all.filter(x => x.transaction_type === 'statement_entry').map(x => x.data);
  const evidence = new Map((batch?.evidence ?? []).filter(e => e.transaction_id === tx.transaction_id).map(e => [e.field_pointer, e]));
  const wire = b => b && [b.y, b.x, b.y + b.height, b.x + b.width].map(v => Math.round(v * 1000));
  return {
    document_type: tx.transaction_type,
    fields: Object.entries(header).filter(([, v]) => typeof v !== 'object').map(([key, value]) => {
      const s = evidence.get(`/${key}`)?.sources?.[0];
      return { key, value, page: s?.page_number, bbox: wire(s?.bbox) };
    }),
    line_items: line_items.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { value: v }]))),
  };
}
