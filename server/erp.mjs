// Only export-eligible purchase invoices can become drafts.
export async function receiveInvoices(job, upsertDraft, optional=[]) {
  if (job.status !== 'done') return { status: job.status, drafts: [], review: [] };
  const drafts = [], review = [];
  const eligible = new Set(job.eligible_transaction_ids);
  for (const tx of job.batch.transactions) {
    if (tx.transaction_type !== 'purchase_invoice' || !eligible.has(tx.transaction_id)) {
      review.push(tx.transaction_id);
      continue;
    }
    const external_id = job.job_id + '/' + tx.transaction_id;
    const { invoice_no, invoice_date, po_no, supplier_name, currency, subtotal_amount, tax_amount, shipping_fee, discount_amount, total_amount, line_items } = tx.data;
    const extra=Object.fromEntries(optional.filter(k=>Object.hasOwn(tx.data,k)).map(k=>[k,tx.data[k]]));
    await upsertDraft({ ...extra, external_id, invoice_no, invoice_date, po_no, supplier_name, currency, subtotal_amount, tax_amount, shipping_fee, discount_amount, total_amount, line_items });
    drafts.push(external_id);
  }
  return { status: job.status, drafts, review };
}
