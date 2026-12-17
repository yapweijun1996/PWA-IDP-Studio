import assert from 'node:assert/strict';
import { text, click, radio, field, fill, route, reload, drop, batches, fullJSON, checkEnvelope, overflow, key, settled, js } from '../helpers.mjs';
import { setProfile, until } from '../cdp.mjs';
import { TEST_KEY, invoice } from '../mocks.mjs';
import { makePDF, makeCidPDF } from '../pdf.mjs';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const posts = mocks => mocks.requests.filter(r => r.method === 'POST' && r.url.endsWith('/responses'));
const buttonDisabled = (b, label) => b.eval(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${js(label)})?.disabled`);
async function saveConnection(b) {
  await b.wait(`[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Save extraction settings'&&!e.disabled)`, 'model lookup settled');
  await click(b,'Save extraction settings');
}
async function home(b) { await route(b, '#/'); await b.wait('!!document.querySelector(".studio-intake")', 'Home upload controls'); }
async function proceed(b, label = 'Proceed') {
  await b.wait(`[...document.querySelectorAll('main button')].some(e => e.textContent.trim() === ${js(label)} && !e.disabled)`, 'sample original ready');
  await click(b, label);
}
async function settings(b) { await route(b, '#/settings', 'Settings'); }
async function correct(b, name, value) {
  const editLabel = 'Edit ' + name.replaceAll('_',' ').replace(/^./, c=>c.toUpperCase());
  await b.eval(`(() => {const e=[...document.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')===${js(editLabel)});if(!e)throw new Error('Missing field edit');e.focus()})()`); await key(b, ' ');
  await field(b, editLabel, value); await field(b, 'Correction reason', `E2E correction of ${name}`); await click(b, 'Save correction');
  await b.wait(`![...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Save correction')`, 'correction persisted');
}
async function shell(b, live = false) {
  await b.wait(`!!document.querySelector('main .intro-panel a[href="#/demo"]')`, 'first-use demo available');
  await text(b, 'Turn invoices into data'); await text(b, 'Pages are sent to');
  const nav = await b.eval(`[...document.querySelectorAll('aside nav a')].map(e=>{
    const ids = (e.getAttribute('aria-describedby') || '').trim().split(/\\s+/).filter(Boolean);
    const descriptions = ids.map(id => document.getElementById(id));
    const badge = e.querySelector('.ds-badge');
    return {label:e.getAttribute('aria-label')||e.querySelector('span')?.textContent,
      disabled:e.getAttribute('aria-disabled'),href:e.getAttribute('href'),
      reason:ids.length && descriptions.every(Boolean) ? descriptions.map(d=>d.textContent.trim()).join(' ') : null,
      badge:badge?.textContent, badgeVisible:!!badge && badge.checkVisibility()};
  })`);
  assert.deepEqual(nav.map(n => n.label), ['Home','Documents','Review Queue','Three-way match','Sample workspace','Benchmarks','Extraction playground','More tools','Settings']);
  assert.deepEqual(nav.filter(n => n.disabled === 'true').map(n => n.label), []);
  assert.equal(await b.eval('!!document.querySelector("aside:not(.ds-collapsed) button[aria-expanded=true]")'), true, 'Expanded sidebar');
  for (const n of nav.filter(n => n.disabled === 'true')) {
    assert.equal(n.reason, 'Coming soon', `${n.label} accessible description`);
    assert.equal(n.badge, 'Coming soon', `${n.label} badge`);
    assert.equal(n.badgeVisible, true, `${n.label} badge visible when expanded`);
    assert.equal(n.href, null);
  }
  assert.deepEqual(nav.filter(n => n.href).map(n => n.href), ['#/','#/documents','#/review','#/match','#/demo/workspace','#/benchmarks','#/playground','#/tools','#/settings']);
  const footer = await b.eval('document.querySelector("aside footer")?.textContent');
  assert.match(footer || '', /Version \S+ · Build \S+/);
  if (!live) assert.ok(footer.endsWith('Build e2e-1'), 'Expected deterministic build ID');
}
async function pwa(b) {
  assert.ok(await b.eval('!!document.querySelector(\'link[rel="manifest"]\')'), 'Manifest link');
  await b.wait(`navigator.serviceWorker.getRegistration().then(r=>!!r?.active)`, 'active service worker', 60000);
  await b.eval(`Promise.race([navigator.serviceWorker.ready.then(()=>true),new Promise((_,reject)=>setTimeout(()=>reject(new Error('SW ready timeout')),30000))])`);
}
export const scenarios = [
  { name: 'statement-entries', async run({b,mocks}) {
    mocks.setVariant('statement-entries');
    await drop(b, 'statement.png'); await text(b, 'E2E Bank');
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'statement.png');
    checkEnvelope(batch);
    assert.equal(batch.documents.length, 1);
    assert.equal(batch.transactions.length, 5);
    assert.deepEqual(batch.documents[0].transaction_ids, batch.transactions.map(t => t.transaction_id));
    assert.deepEqual(batch.validation.export_eligible_transaction_ids, ['t_1', 't_1_entry_1', 't_1_entry_2', 't_1_entry_4']);
    assert.deepEqual(await b.eval(`[...document.querySelectorAll('main select optgroup option')].map(e=>e.value)`), batch.documents[0].transaction_ids);
    await field(b, 'Search transactions', 'ENTRY-3');
    assert.deepEqual(await b.eval(`[...document.querySelectorAll('main select option')].map(e=>e.value)`), ['t_1', 't_1_entry_3']);
    await field(b, 'Search transactions', '');
    await b.eval(`(() => { const select=document.querySelector('main select');select.value='t_1_entry_3';select.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await text(b, 'Statement entry 3'); await click(b, 'JSON');
    assert.equal(await buttonDisabled(b, 'Download JSON'), true);
    await route(b, `#/doc/${batch.batch.batch_id}/t_1_entry_1`, 'statement.png');
    await click(b, 'Fields'); await text(b, 'Statement entry 1'); await click(b, 'JSON');
    assert.equal(await buttonDisabled(b, 'Download JSON'), false);
    await route(b, '#/review', 'Review Queue');
    assert.equal(await b.eval('document.querySelectorAll("main tbody tr").length'), 1);
    await text(b, 'Date must be a valid YYYY-MM-DD date');
    await route(b, '#/json-explorer', 'JSON Explorer');
    await text(b, 't_1_entry_4');
    await b.eval('window.__statementURL = URL.createObjectURL; URL.createObjectURL = blob => { window.__statementBlob = blob; return window.__statementURL.call(URL, blob); };');
    try {
      await click(b, 'Download full JSON');
      const downloaded = await b.eval('window.__statementBlob.text().then(JSON.parse)');
      assert.deepEqual(downloaded.transactions, batch.transactions);
      assert.deepEqual(downloaded.documents[0].transaction_ids, batch.documents[0].transaction_ids);
    } finally { await b.eval('URL.createObjectURL = window.__statementURL; delete window.__statementURL; delete window.__statementBlob;'); }
  } },
  { name: 'pdf-fonts', async run({b}) {
    // Text in a non-embedded CID font is only decoded when PDF.js can load its CMap; otherwise the text is silently dropped.
    await drop(b, 'cid-font.pdf', makeCidPDF().toString('base64'));
    await b.wait('!!document.querySelector(".ds-evidence-page img")', 'page preview rendered', 30000);
    assert.ok(!/cMapUrl|standardFontDataUrl|translateFont/.test(JSON.stringify(b.logs)), 'PDF.js must find its CMap and font resources');
  } },
  { name: 'upload-types', async run({b}) {
    await drop(b, 'scan.webp'); await text(b, 'INV-E2E-001');
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'scan.webp');
    checkEnvelope(batch);
    assert.equal(batch.source_files[0].media_type, 'image/webp');
    assert.equal(batch.pages.length, 1);
    assert.equal(batch.validation.structural_valid, true);
    await home(b);
    await b.eval(`(() => { const dataTransfer=new DataTransfer();dataTransfer.items.add(new File(['unsupported'],'scan.tiff',{type:'image/tiff'}));document.querySelector('section[aria-label="Add documents"]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer})); })()`);
    await text(b, 'Some files were not accepted.');
    await text(b, 'TIFF is not supported.');
    assert.equal((await batches(b)).length, 1);
  } },
  { name: 'label-studio', async run({b,mocks}) {
    mocks.setVariant('windowed');
    await drop(b,'labels.pdf',makePDF(30).toString('base64'));
    let batch=(await batches(b)).find(v=>v.source_files[0].filename==='labels.pdf');
    checkEnvelope(batch);
    const batchId=batch.batch.batch_id;
    const readBatch=async()=> (await batches(b)).find(v=>v.batch.batch_id===batchId);
    const selectDocument=async id=>{
      await b.eval(`(() => { const card=[...document.querySelectorAll('main [aria-label="Documents"] .ds-card')].find(e=>[...e.querySelectorAll('p')].some(p=>p.textContent===${js(id)})); if(!card)throw new Error('Document card missing'); card.querySelector('input').click(); })()`);
    };
    const selectPage=async number=>{
      await b.eval(`(() => { const input=[...document.querySelectorAll('main [aria-label="Pages"] input')].find(e=>e.parentElement.textContent.startsWith(${js('Select page '+number+' (')})); if(!input)throw new Error('Page card missing'); input.click(); })()`);
    };
    const review=async(action,reason)=>{
      const prior=(await readBatch()).reviews.length;
      await click(b,action); await checkLayoutWidths();
      await field(b,'Reason',reason); await click(b,'Apply review');
      await b.wait('!document.querySelector(\'[role="dialog"]\')','review dialog closes');
      batch=await until(async()=>{const v=await readBatch();return v.reviews.length>prior&&v;},'layout review persisted');
      checkEnvelope(batch);
      assert.equal(batch.validation.coverage_valid,true);
      assert.ok(batch.reviews.slice(prior).every(r=>r.actor_id==='local-user'&&r.reason===reason&&r.new_revision===r.prior_revision+1));
    };
    await route(b,'#/label-studio','Label Studio');
    const checkLayoutWidths = async () => {
      for (const profile of ['desktop', 'phone']) {
        await setProfile(b, profile); await settled(b);
        await overflow(b);
      }
      await setProfile(b, 'desktop'); await settled(b);
    };
    await checkLayoutWidths();
    const uncertain=batch.documents.find(d=>d.boundary_status==='needs_review');
    await selectDocument(uncertain.document_id); await review('Confirm boundary','Confirmed page grouping');
    assert.equal(batch.issues.some(i=>i.rule_code==='BOUNDARY_UNCERTAIN'&&i.status==='open'),false);
    const first=batch.documents[0];
    await selectDocument(first.document_id); await selectPage(first.page_refs[1].page_number);
    const count=batch.documents.length;
    await review('Split here','Separate later pages');
    assert.equal(batch.documents.length,count+1);
    const split=batch.documents.find(d=>d.document_id!==first.document_id&&d.transaction_ids.some(id=>batch.transactions.some(t=>t.transaction_id===id&&Object.keys(t.data).length===0)));
    assert.ok(split);
    const empty=batch.transactions.find(t=>t.document_id===split.document_id&&Object.keys(t.data).length===0);
    assert.ok(batch.issues.some(i=>i.target_id===empty.transaction_id&&i.rule_code==='MISSING_REQUIRED'&&i.status==='open'));
    const mergeIds=batch.documents.filter(d=>d.document_id!==split.document_id&&d.document_id!==first.document_id).slice(0,2).map(d=>d.document_id);
    const transactionIds=batch.transactions.map(t=>t.transaction_id);
    for(const id of mergeIds)await selectDocument(id);
    await review('Merge selected','Join related documents');
    assert.deepEqual(batch.transactions.map(t=>t.transaction_id),transactionIds);
    const failed=batch.pages.filter(p=>p.status==='error'||p.status==='pending');
    assert.ok(failed.length);
    const assignmentRevision = batch.batch.revision, assignmentReviews = batch.reviews.length;
    for(const page of failed)await selectPage(page.page_number);
    await click(b,'Assign pages to…');
    await checkLayoutWidths();
    await b.eval(`(() => { const select=document.querySelector('[role="dialog"] select');select.value=${js(first.document_id)};select.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await field(b,'Reason','Assign failed pages after visual review'); await click(b,'Apply review');
    await b.wait('!document.querySelector(\'[role="dialog"]\')','assignment persisted');
    batch=await readBatch(); checkEnvelope(batch);
    assert.equal(batch.validation.coverage_valid,true);
    assert.equal(batch.batch.revision,assignmentRevision+failed.length);
    assert.equal(batch.reviews.length,assignmentReviews+failed.length);
    assert.ok(batch.reviews.slice(assignmentReviews).every((r,index)=>r.action==='assign'&&r.actor_id==='local-user'&&r.reason==='Assign failed pages after visual review'&&r.prior_revision===assignmentRevision+index&&r.new_revision===assignmentRevision+index+1));
    assert.ok(batch.pages.every(p=>p.status==='classified'));
    assert.ok(failed.every(p=>batch.pages.find(q=>q.page_number===p.page_number).regions.some(r=>r.document_id===first.document_id)));
    for(const d of batch.documents.filter(d=>d.boundary_status==='needs_review'))await selectDocument(d.document_id);
    await review('Confirm boundary','Confirmed revised boundaries');
    assert.ok(batch.reviews.some(r=>r.action==='assign'));
    assert.ok(batch.reviews.some(r=>r.action==='split'));
    assert.ok(batch.reviews.some(r=>r.action==='merge'));
    await checkLayoutWidths();
    await route(b,`#/doc/${batchId}/${empty.transaction_id}`,'labels.pdf');
    await click(b,'JSON'); assert.equal(await buttonDisabled(b,'Download JSON'),true,'Empty split transaction blocks export after boundary confirmation');
    await click(b,'Fields');
    for(const [name,value] of Object.entries({supplier_name:'Reviewed vendor',invoice_no:'LABEL-SPLIT-001',invoice_date:'2026-10-27',currency:'SGD',total_amount:'50.00'}))await correct(b,name,value);
    await click(b,'JSON');
    assert.equal(await buttonDisabled(b,'Download JSON'),false,'Filling split transaction required data unblocks export');
    batch=await readBatch(); checkEnvelope(batch);
    assert.equal(batch.validation.coverage_valid,true);
    assert.ok(batch.validation.export_eligible_transaction_ids.includes(empty.transaction_id));
  } },
  { name: 'templates', async run({b,mocks}) {
    await route(b, '#/templates', 'Templates');
    await text(b, 'Extraction templates'); await text(b, 'Built-in · locked');
    await text(b, 'Standard fields by document type'); await overflow(b);
    await setProfile(b, 'phone'); await settled(b); await overflow(b);
    // Labels are chosen so the keys derived from them (Document no -> document_no) match the mocked model output.
    const headers = [{ key: 'document_no', label: 'Document no', type: 'text' }, { key: 'transaction_date', label: 'Transaction date', type: 'text' }, { key: 'remarks', label: 'Remarks', type: 'text' }];
    const columns = [{ key: 'row_no', label: 'Row no', type: 'text' }, { key: 'stock_code', label: 'Stock code', type: 'text' }, { key: 'stock_description', label: 'Stock description', type: 'text' }, { key: 'quantity', label: 'Quantity', type: 'text' }, { key: 'uom', label: 'UOM', type: 'text' }, { key: 'unit_price', label: 'Unit price', type: 'text' }, { key: 'line_subtotal', label: 'Line subtotal', type: 'text' }];
    await click(b, 'Create template'); await field(b, 'Template name', 'Shipping');
    for (const [i, item] of headers.entries()) {
      await click(b, 'Add field'); await field(b, `Header fields ${i + 1} label`, item.label);
      assert.equal(await b.eval(`![...document.querySelectorAll('label')].some(l => l.textContent.endsWith(' key'))`), true, 'Technical keys stay hidden');
    }
    for (const [i, item] of columns.entries()) {
      await click(b, 'Add column'); await field(b, `Row columns ${i + 1} label`, item.label);
    }
    await overflow(b); await click(b, 'Save template');
    await b.wait('!document.querySelector(\'[role="dialog"]\')', 'profile saved');
    await click(b, 'Edit Shipping'); await field(b, 'Header fields 1 label', 'Shipping number'); await click(b, 'Save template');
    await b.wait('!document.querySelector(\'[role="dialog"]\')', 'profile edited');
    await click(b, 'Duplicate Document info'); await click(b, 'Save template'); await text(b, 'Document info copy');
    const originalCreateObjectURL = 'window.__templatesCreateObjectURL';
    await b.eval(`${originalCreateObjectURL} = URL.createObjectURL; window.__profileBlob = null; URL.createObjectURL = blob => { window.__profileBlob = blob; return ${originalCreateObjectURL}.call(URL, blob); };`);
    let exported;
    try {
      await click(b, 'Export Shipping');
      exported = await b.eval('window.__profileBlob.text().then(JSON.parse)');
      assert.deepEqual(Object.keys(exported).sort(), ['idp_studio_profiles', 'profiles']);
      assert.equal(exported.idp_studio_profiles, 1);
      assert.deepEqual(exported.profiles.map(p => p.name), ['Shipping']);
      assert.deepEqual(exported.profiles[0].fields, [{ ...headers[0], label: 'Shipping number' }, ...headers.slice(1)]);
      assert.deepEqual(exported.profiles[0].rowFields, columns);
      await click(b, 'Export all custom templates');
      const all = await b.eval('window.__profileBlob.text().then(JSON.parse)');
      assert.deepEqual(all.profiles.map(p => p.name).sort(), ['Document info copy', 'Shipping']);
      assert.ok(all.profiles.every(p => !Object.hasOwn(p, 'builtin')));
    } finally {
      await b.eval(`URL.createObjectURL = ${originalCreateObjectURL}; delete ${originalCreateObjectURL}; delete window.__profileBlob;`);
    }
    const importExport = () => b.eval(`(() => { const input = document.querySelector('input[type=file]'); const transfer = new DataTransfer(); transfer.items.add(new File([${js(JSON.stringify(exported))}], 'profiles.json', {type:'application/json'})); input.files = transfer.files; input.dispatchEvent(new Event('change', {bubbles:true})); })()`);
    await importExport(); await text(b, 'Import template conflicts'); await click(b, 'Cancel');
    assert.equal(await b.eval(`[...document.querySelectorAll('h3')].some(e=>e.textContent==='Shipping copy')`), false);
    await importExport(); await text(b, 'Import template conflicts'); await click(b, 'Import as copies'); await text(b, 'Shipping copy');
    await overflow(b); await setProfile(b, 'desktop'); await settled(b); await overflow(b);
    await click(b, 'Use Shipping copy for next upload'); await home(b);
    assert.equal(await b.eval(`document.querySelector('input[value="targeted"]')?.checked`), true);
    mocks.setVariant('targeted'); await drop(b, 'templates.png'); await text(b, 'DOC-TARGET-001'); await text(b, 'SKU-1'); await text(b, 'Shipping number');
    assert.ok(posts(mocks).some(r => r.body.includes('stock_code')));
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'templates.png');
    assert.deepEqual(batch.transactions[0].data, {
      document_no: 'DOC-TARGET-001', transaction_date: '2026-10-26', remarks: 'Targeted delivery',
      line_items: [1, 2].map(n => ({ row_no: String(n), stock_code: `SKU-${n}`, stock_description: `Stock ${n}`, quantity: '2', uom: 'PCS', unit_price: '5.00', line_subtotal: '10.00' })),
    });
    await route(b, '#/templates', 'Templates'); await text(b, 'Used by Targeted mode for the next upload');
    await click(b, 'Delete Shipping'); await click(b, 'Cancel'); await text(b, 'Shipping');
    await click(b, 'Delete Shipping'); await click(b, 'Delete template');
    await b.wait(`![...document.querySelectorAll('h3')].some(e=>e.textContent==='Shipping')`, 'profile deleted');
    await text(b, 'Shipping copy');
    await settings(b); await text(b, 'Manage templates');
    assert.equal(await b.eval(`document.querySelector('main a[href="#/templates"]')?.textContent`), 'Manage templates →');
    assert.equal(await b.eval(`[...document.querySelectorAll('main button')].some(e=>e.textContent==='Create template')`), false);
  } },
  { name: 'validation', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const defaultWorkspace = await fullJSON(b);
    await home(b); mocks.setVariant('validation-targeted');
    await click(b, 'Extraction options · Auto'); await radio(b, 'Extraction mode', 'targeted');
    await b.eval(`(() => {const e=document.querySelector('main select');e.value='doc-info-rows';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await drop(b, 'validation-targeted.png'); await text(b, 'Targeted delivery');
    const targetedWorkspace = await fullJSON(b);
    const initial = await batches(b);
    assert.equal(initial.length, 2);
    const targetedBatch = initial.find(v => v.source_files[0].filename === 'validation-targeted.png');
    const low = targetedBatch.issues.find(i => i.rule_code === 'LOW_CONFIDENCE');
    assert.ok(low); assert.ok(targetedBatch.issues.some(i => i.rule_code === 'MISSING_REQUIRED'));
    assert.deepEqual(defaultWorkspace.issues, initial.find(v => v.batch.batch_id === defaultWorkspace.batch.batch_id).issues);
    assert.deepEqual(targetedWorkspace.issues, targetedBatch.issues);
    await route(b, '#/validation', 'Validation');
    await text(b, 'Export eligibility');
    const selectFilter = async (label, value) => b.eval(`(() => {const label=[...document.querySelectorAll('label')].find(e=>e.textContent===${js(label)});const e=document.getElementById(label.htmlFor);e.value=${js(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    for (const severity of ['blocking','error','warning','info']) {
      const count = initial.flatMap(v => v.issues).filter(i => i.status === 'open' && i.severity === severity).length;
      await text(b, `Open ${severity}: ${count}`);
    }
    await text(b, '1 eligible · 1 blocked transactions');
    await selectFilter('Batch', targetedBatch.batch.batch_id);
    await selectFilter('Rule', 'LOW_CONFIDENCE');
    assert.equal(await b.eval(`document.querySelectorAll('[aria-label="Validation issues"] tbody tr').length`), 1);
    const issueLink = await b.eval(`document.querySelector('[aria-label="Validation issues"] tbody a')?.getAttribute('href')`);
    assert.ok(issueLink.includes(encodeURIComponent(targetedBatch.batch.batch_id)));
    await click(b, 'Waive');
    await field(b, 'Waiver reason', 'short');
    assert.equal(await buttonDisabled(b, 'Save waiver'), true);
    await field(b, 'Waiver reason', 'Verified original source in validation E2E'); await click(b, 'Save waiver');
    await b.wait(`!document.querySelector('[role=dialog]')`, 'waiver persisted');
    let saved = (await batches(b)).find(v => v.batch.batch_id === targetedBatch.batch.batch_id);
    const waived = saved.issues.find(i => i.issue_id === low.issue_id);
    assert.equal(waived.status, 'waived');
    assert.ok(saved.reviews.some(r => r.review_id === waived.waiver_review_id && r.action === 'waive'));
    assert.equal(saved.reviews.at(-1).reason, 'Verified original source in validation E2E');
    await click(b, 'Revalidate all'); await text(b, 'integrity errors');
    await b.wait(`![...document.querySelectorAll('button')].find(e=>e.textContent==='Revalidate all')?.disabled`, 'all batches revalidated');
    saved = (await batches(b)).find(v => v.batch.batch_id === targetedBatch.batch.batch_id);
    assert.equal(saved.issues.find(i => i.issue_id === low.issue_id).status, 'waived');
    await selectFilter('Status', 'waived'); await click(b, 'Reopen');
    await field(b, 'Waiver reason', 'Reopen after additional source inspection'); await click(b, 'Save reopen');
    await b.wait(`!document.querySelector('[role=dialog]')`, 'reopen persisted');
    await selectFilter('Status', 'open'); await selectFilter('Rule', 'MISSING_REQUIRED');
    await text(b, 'Cannot waive mandatory integrity or extraction rules');
    assert.equal(await b.eval(`[...document.querySelectorAll('[aria-label=\"Validation issues\"] button')].some(e=>e.textContent==='Waive')`), false);
    await click(b, 'Revalidate all'); await text(b, 'integrity errors');
    await b.wait(`![...document.querySelectorAll('button')].find(e=>e.textContent==='Revalidate all')?.disabled`, 'reopened batch revalidated');
    saved = (await batches(b)).find(v => v.batch.batch_id === targetedBatch.batch.batch_id);
    assert.equal(saved.issues.find(i => i.issue_id === low.issue_id).status, 'open');
    assert.equal(saved.reviews.at(-1).action, 'reject');
    assert.equal(saved.issues.find(i => i.issue_id === low.issue_id).waiver_review_id, null);
    await click(b, 'Rule catalog');
    await field(b, 'Search rules', 'TOTALS_MISMATCH');
    await click(b, 'TOTALS_MISMATCH');
    await text(b, 'authorized reconciliation exception');
    await overflow(b);
    await setProfile(b, 'phone'); await settled(b); await overflow(b);
    await b.eval(`document.documentElement.dataset.theme='dark'`);
    await overflow(b);
    await setProfile(b, 'desktop'); await settled(b); await overflow(b);
  } },
  { name: 'json-explorer', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    await route(b, '#/json-explorer', 'JSON Explorer');
    await b.wait('!!document.querySelector(\'[role="tree"] [role="treeitem"]\')', 'JSON tree rendered');
    assert.equal(await b.eval(`document.querySelector('[data-pointer="/batch"]').getAttribute('aria-expanded')`), 'true', 'Top-level batch metadata starts expanded');
    assert.equal(await b.eval(`document.querySelector('[data-pointer="/transactions"]').getAttribute('aria-expanded')`), 'true', 'Top-level transactions start expanded');
    for (const pointer of ['/transactions/0','/transactions/0/data']) {
      await b.eval(`document.querySelector('[data-pointer="${pointer}"]').click()`);
    }
    assert.equal(await b.eval(`document.querySelector('[data-pointer="/transactions/0/data"]').getAttribute('aria-expanded')`), 'true');
    await field(b, 'Search JSON', 'INV-E2E-001');
    await b.wait(`!![...document.querySelectorAll('[role="status"]')].find(e=>/\\d+ matches/.test(e.textContent)&&!e.textContent.startsWith('0 '))`, 'invoice search completed');
    await click(b, 'Next match');
    assert.match(await b.eval(`document.querySelector('.ds-json-pointer').textContent`), /invoice_no|value/);
    const firstMatch = await b.eval(`document.querySelector('.ds-json-pointer').textContent`);
    await click(b, 'Previous match');
    assert.notEqual(await b.eval(`document.querySelector('.ds-json-pointer').textContent`), firstMatch, 'Previous wraps to another invoice match');
    await click(b, 'Next match');
    assert.equal(await b.eval(`document.querySelector('.ds-json-pointer').textContent`), firstMatch, 'Next returns to the first match');
    await b.send('Browser.grantPermissions', { origin: await b.eval('location.origin'), permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    await click(b, 'Copy pointer');
    await text(b, 'Pointer copied.');
    await b.send('Browser.resetPermissions');
    assert.ok(await b.eval(`[...document.querySelectorAll('.ds-badge')].some(e=>e.textContent==='Valid')`), 'Batch validator reports valid');
    await overflow(b);
    await home(b); mocks.setVariant('windowed');
    await drop(b, 'explorer-30.pdf', makePDF(30).toString('base64'));
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'explorer-30.pdf');
    assert.equal(batch.pages.length, 30);
    const started = Date.now();
    await route(b, '#/json-explorer', 'JSON Explorer');
    await b.eval(`(() => {const e=[...document.querySelectorAll('main select')].find(e=>[...e.options].some(o=>o.value===${js(batch.batch.batch_id)}));e.value=${js(batch.batch.batch_id)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await click(b, 'Evidence');
    await b.wait(`!!document.querySelector('[role="tab"][aria-selected="true"]')&&[...document.querySelectorAll('[role="tab"]')].some(e=>e.textContent==='Evidence'&&e.getAttribute('aria-selected')==='true')`, 'large batch click responsive', 2000);
    assert.ok(Date.now() - started < 2000, '30-page Explorer opens and handles a click within 2 seconds');
  } },
  { name: 'ai-agents', async run({b,mocks}) {
    await route(b, '#/ai-agents', 'Extraction history');
    await click(b, 'Advanced extraction settings');
    await field(b, 'Maximum model turns', '3');
    await b.eval(`(() => { const label = [...document.querySelectorAll('label')].find(e => e.textContent === 'Zoom into small print'); label.querySelector('input').click(); })()`);
    await click(b, 'Save agent configuration');
    await text(b, 'Agent configuration saved.');
    mocks.setVariant('agent-tools');
    await home(b); await drop(b, 'agents-history.png'); await text(b, 'INV-E2E-001');
    assert.ok(posts(mocks).every(r => !JSON.parse(r.body).tools.some(t => t.name === 'crop_zoom')));
    await route(b, '#/ai-agents', 'Extraction history');
    await b.wait(`[...document.querySelectorAll('button')].some(e => e.textContent.startsWith('agents-history.png ·'))`, 'saved run');
    await b.eval(`[...document.querySelectorAll('button')].find(e => e.textContent.startsWith('agents-history.png ·')).click()`);
    await b.wait(`!!document.querySelector('ol[aria-label="Step timeline"]')`, 'step timeline');
    assert.ok(await b.eval('document.querySelectorAll("ol[aria-label=\\"Step timeline\\"] li").length > 0'));
    await text(b,'Context & paging'); await text(b,'Peak tokens per call · 200 /');
    const outcome = await b.eval(`document.querySelector('[aria-label="Run details"] p').textContent.split(' · ')[0]`);
    await b.eval(`(() => { const e = document.querySelector('main select'); e.value = 'cancelled'; e.dispatchEvent(new Event('change', {bubbles:true})); })()`);
    await text(b, 'No runs');
    await b.eval(`(() => { const e = document.querySelector('main select'); e.value = ${js(outcome)}; e.dispatchEvent(new Event('change', {bubbles:true})); })()`);
    await text(b, 'agents-history.png');
    await click(b, 'Advanced extraction settings');
    await click(b, 'Reset to defaults');
    assert.equal(await b.eval('Number(document.querySelector("main input[type=number]").value)'), 8);
    assert.equal(await b.eval(`JSON.parse(localStorage.getItem('idp-studio.agent-config.v1')).tools.crop_zoom`), true);
    await settings(b); await click(b, 'Data & app'); await click(b, 'Data & storage'); await click(b, 'Clear all local data'); await click(b, 'Delete all local data');
    await route(b, '#/ai-agents', 'Extraction history'); await text(b, 'No runs');
    await overflow(b);
  } },
  { name: 'targeted-mode', async run({b,mocks}) {
    mocks.setVariant('targeted');
    await click(b, 'Extraction options · Auto'); await radio(b, 'Extraction mode', 'targeted');
    await b.eval(`(() => { const e = document.querySelector('main select'); e.value = 'doc-info-rows'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await drop(b, 'targeted.png'); await text(b, 'DOC-TARGET-001');
    for (const name of ['document_no','transaction_date','remarks','row_no','stock_code','stock_description','quantity','uom','unit_price','line_subtotal']) assert.ok(posts(mocks).some(r => r.body.includes(name)), `Prompt includes ${name}`);
    for (const label of ['Document number','Transaction date','Remarks','Row number','Stock code','Stock description','Quantity','UOM','Unit price','Line subtotal']) await text(b, label);
    assert.equal(await b.eval('document.querySelectorAll("table tbody tr").length'), 2);
    await b.eval(`document.querySelector('button[aria-label="Edit Stock code row 1"]').click()`);
    await field(b, 'Edit Stock code', 'SKU-EDIT'); await click(b, 'Save correction'); await text(b, 'SKU-EDIT');
    await click(b, 'Add row column'); await field(b, 'Column name', 'Warehouse'); await click(b, 'Add row column');
    await b.wait(`!!document.querySelector('button[aria-label="Edit Warehouse row 1"]')`, 'new column appears');
    await b.eval(`document.querySelector('button[aria-label="Edit Warehouse row 1"]').click()`);
    await field(b, 'Edit Warehouse', 'West'); await click(b, 'Save correction'); await reload(b);
    await b.wait(`!!document.querySelector('button[aria-label="Edit Warehouse row 1"]')`, 'new column persists after reload');
    await click(b, 'JSON');
    const output = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.deepEqual(Object.keys(output).sort(), ['document_no','transaction_date','remarks','line_items'].sort());
    assert.equal(output.line_items[0].stock_code, 'SKU-EDIT');
    assert.equal(output.line_items[0].warehouse, 'West');
    assert.deepEqual(Object.keys(output.line_items[0]).sort(), ['row_no','stock_code','stock_description','quantity','uom','unit_price','line_subtotal','warehouse'].sort());
  } },
  { name: 'batch-concurrency-default', async run({b,mocks}) {
    await route(b,'#/playground','Developer Playground');
    await radio(b,'Test mode','batch');
    const filenames=Array.from({length:8},(_,i)=>`worker-${i+1}.pdf`);
    await b.eval(`(() => {
      const input=document.querySelector('input[type=file][multiple][accept*="json"]');
      const data=new DataTransfer();
      const bytes=Uint8Array.from(atob(${js(makePDF(1).toString('base64'))}), c=>c.charCodeAt(0));
      for (const name of ${js(filenames)}) {
        data.items.add(new File([bytes],name,{type:'application/pdf'}));
        data.items.add(new File([JSON.stringify({invoice_no:'INV-E2E-001'})],name.replace('.pdf','.json'),{type:'application/json'}));
      }
      input.files=data.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await text(b,'Up to 6 files run at a time.');
    const held=[];
    mocks.setExtractionGate(()=>new Promise(resolve=>held.push(resolve)));
    try {
      await click(b,'Run batch · 8');
      await until(()=>held.length>=6,'initial batch request slots');
      await settled(b);
      assert.equal(posts(mocks).length,6,'six calls in flight before the first result');
      held[5]();
      await until(()=>held.length===7,'next request after one slot opens');
      await settled(b);
      assert.equal(posts(mocks).length,7);
      mocks.setExtractionGate();
      for (const release of held) release();
      await text(b,'Accuracy report 8/8');
      await text(b,'8/8 · 100.0%');
      await b.eval(`window.__batchDownload=URL.createObjectURL;
        URL.createObjectURL=blob=>{window.__batchReport=blob;return window.__batchDownload(blob)};`);
      await click(b,'Download report · JSON');
      const downloaded=await b.eval('window.__batchReport.text().then(JSON.parse)');
      assert.deepEqual(downloaded.results.map(row=>row.name),filenames,'results remain in selection order');
      assert.deepEqual([downloaded.partial,downloaded.summary.correct,downloaded.summary.failed],[false,8,0]);
      assert.equal(posts(mocks).length,8);

      held.length=0;
      mocks.setExtractionGate(()=>new Promise(resolve=>held.push(resolve)));
      await click(b,'Run batch · 8');
      await until(()=>held.length>=6,'initial slots before cancellation');
      held[0]();
      await until(()=>held.length===7,'replacement request before cancellation');
      await text(b,'Accuracy report 1/8');
      await click(b,'Cancel');
      await text(b,'Batch stopped. Completed results are available.');
      for (const release of held) release(false);
      await text(b,'Accuracy report 1/8');
      assert.equal(posts(mocks).length,15,'cancellation stops scheduling new files');

      held.length=0;
      await field(b,'Batch budget (USD)','1');
      await text(b,'Files run one at a time under a batch budget.');
      await click(b,'Run batch · 8');
      await until(()=>held.length>=1,'first capped request');
      await settled(b);
      assert.equal(posts(mocks).length,16,'a shared budget admits one file at a time');
      held[0]();
      await until(()=>held.length===2,'second capped request');
      mocks.setExtractionGate();
      held[1]();
      await text(b,'Accuracy report 8/8');
      await text(b,'8/8 · 100.0%');
      assert.equal(posts(mocks).length,23);
    } finally {
      mocks.setExtractionGate();
      for (const release of held) release();
    }
  } },
  { name: 'invoice-missing-lines', async run({b,mocks}) {
    const fixtures = new URL('../../../public/playground/stress/', import.meta.url);
    const [{answers}] = JSON.parse(await readFile(new URL('suite.json', fixtures))).filter(item=>item.name==='pi-70107');
    const pdf = (await readFile(new URL('pi-70107.pdf', fixtures))).toString('base64');
    const {document_type, line_items, ...header} = answers[0];
    const fields = Object.entries({...header, currency:'MYR', subtotal_amount:'3713.23', tax_amount:'297.06',
      shipping_fee:'15.00', discount_amount:'-10.00', total_amount:'4015.29'})
      .map(([key,value])=>({key,value,page:1,bbox:[100,100,200,500],confidence:0.99}));
    assert.equal(line_items.length,28);
    for (const [filename, first, retry] of [
      ['pi-70107-complete.pdf',28,28], ['pi-70107.pdf',18,28], ['pi-70107-incomplete.pdf',18,18],
    ]) {
      const before=posts(mocks).length;
      mocks.setVariant(({prompt,replies})=>{
        if (replies>1) assert.match(prompt,/expected at least 28 from the PDF text \(page 1: 19, page 2: 9\), found 18/);
        return {document_type,fields:structuredClone(fields),line_items:line_items.slice(0,replies===1?first:retry)};
      });
      await home(b);
      await drop(b,filename,pdf);
      const batch = (await batches(b)).find(row=>row.source_files[0].filename===filename);
      checkEnvelope(batch);
      assert.equal(posts(mocks).length-before,first===28?2:3);
      if (retry===28) {
        assert.equal(batch.transactions[0].data.line_items.length,28);
        assert.deepEqual(batch.transactions[0].data.line_items.map(row=>row.stock_code),line_items.map(row=>row.stock_code));
        assert.equal(batch.pages.filter(page=>page.status==='classified').length,2);
      } else {
        await text(b,'Missing invoice lines: expected at least 28');
        await text(b,'Retry extraction');
        assert.equal(batch.transactions.length,0);
        assert.deepEqual(batch.validation.export_eligible_transaction_ids,[]);
        assert.ok(batch.issues.some(issue=>issue.rule_code==='EXTRACTION_FAILED'&&issue.severity==='blocking'));
      }
    }
  } },
  { name: 'playground', async run({b,mocks}) {
    await route(b,'#/playground','Developer Playground');
    const opts = {expectProcessed:false, zoneLabel:'Choose a test document'};
    await radio(b,'Test mode','dashboard');await text(b,'241/241 checks');await text(b,'10.83 s');
    await radio(b,'Dashboard source','stress');await text(b,'6721/6721 checks');await text(b,'100 files');await overflow(b);
    await radio(b,'Dashboard source','history');await text(b,'No matching runs');await overflow(b);
    await radio(b,'Test mode','workflow');await text(b,'Workflow Builder');
    await click(b,'Next · Validate');await click(b,'Require line items on every transaction','label');
    await click(b,'Next · Transform');await click(b,'Open workflow canvas');
    await click(b,'Add condition');await text(b,'Validated → n0');
    await click(b,'Yes → Raw');
    await b.eval(`(() => {
      const select=document.querySelector('select[aria-label="Connection destination"]');
      select.value='hold';select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await text(b,'Yes → Hold');await overflow(b);
    await click(b,'No → Grouped');await click(b,'Disconnect output');
    await text(b,'Connect every condition');await click(b,'No → ?');await click(b,'→ Raw transaction data');
    await text(b,'No → Raw');await click(b,'Next · Output');
    await text(b,'Run extraction in step 1');await overflow(b);
    await radio(b,'Test mode','batch');await click(b,'Load ImageGen samples');
    await text(b,'Run batch · 4'); await click(b,'Selected files'); await text(b,'packet.pdf');await text(b,'chinese.jpg');await text(b,'42 checks');
    await click(b,'Load complex forms'); await text(b,'Run batch · 3'); await click(b,'Selected files'); await text(b,'printform.pdf');await text(b,'156 checks');
    await text(b,'warehouse.jpg');await text(b,'dispatch.jpg');
    await click(b,'Load 100 stress tests'); await b.wait(`document.body.innerText.includes('Run batch · 100')`, '100-file suite loaded', 60000); await click(b,'Selected files');
    await text(b,'pi-70100.pdf');await text(b,'violet-quote.jpg');await overflow(b);
    await radio(b,'Test mode','single');
    await click(b,'Try sample with answers');await text(b,'Reference values');
    await click(b,'Build from sample');await text(b,'Template name');await click(b,'Preview JSON structure');
    await text(b,'"invoice_no": "code"');await text(b,'"line_items"');
    await click(b,'Remove file');
    await b.eval('document.querySelector(".pg-controls select").value=""; document.querySelector(".pg-controls select").dispatchEvent(new Event("change",{bubbles:true}))');
    await click(b,'Build a schema');await click(b,'Choose fields');
    await field(b,'Search fields','document_no');
    await b.eval('document.querySelector(".pg-library input").click()');
    await click(b,'Add selected · 1');
    await radio(b,'Field group','rows');await click(b,'Choose fields');
    await field(b,'Search fields','stock_code');await b.eval('document.querySelector(".pg-library input").click()');
    await click(b,'Add selected · 1');await click(b,'Preview JSON structure');
    await text(b,'"stock_code": "code"');await text(b,'"document_no": "code"');
    assert.equal(posts(mocks).length,0);
    await b.eval('document.querySelector(".pg-controls select").value=""; document.querySelector(".pg-controls select").dispatchEvent(new Event("change",{bubbles:true}))');
    await click(b,'API Explorer');await text(b,'Code endpoint');
    await b.eval(`(() => {
      const select=[...document.querySelectorAll('label')].find(l=>l.textContent.startsWith('Code endpoint')).control;
      select.value='health';select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await text(b,'GET http://127.0.0.1:8787/v1/health');
    await click(b,'Back to setup');await click(b,'Edit invoice example');
    await click(b,'Move down invoice_no');
    assert.equal(await b.eval('document.querySelector(".pg-field code").textContent'),'invoice_date');
    await click(b,'Add field');
    await field(b,'Label','Branch name');
    await field(b,'Custom type hint','Branch code');
    await click(b,'Apply field'); await text(b,'branch_name');
    await click(b,'Save a copy'); await text(b,'Saved in Templates');
    await field(b,'Template name','Revision 2');
    await click(b,'Save new version'); await text(b,'Version saved');
    await b.eval(`(()=>{const version=document.querySelectorAll(".pg-controls select")[1];version.value="1";version.dispatchEvent(new Event("change",{bubbles:true}));})()`);
    await click(b,'Restore as new version');
    await b.wait('document.querySelectorAll(".pg-controls select")[1].value==="3"','template v3');
    await radio(b,'Test mode','batch'); await click(b,'Load 3 sample PDFs');
    await text(b,'Run batch · 3'); await click(b,'Selected files');
    await text(b,'two-invoices.pdf'); await text(b,'24 checks');
    await click(b,'two-invoices.pdf');await text(b,'Manual split');
    await click(b,'Manual split','label'); await click(b,'Next page');
    await click(b,'Start a new document here','label');await text(b,'Planned documents · 2');
    await click(b,'charges.pdf');await text(b,'Automatic grouping');
    await click(b,'Manual split','label');await click(b,'Split this page');await text(b,'1.1 | 1.2');
    await b.wait('!!document.querySelector(".pg-split .pg-cut-y")','batch divider');
    await click(b,'two-invoices.pdf');await text(b,'Planned documents · 2');
    await text(b,'Document 2 · p2');assert.equal(posts(mocks).length,0);
    await radio(b,'Test mode','single');
    await setProfile(b,'phone'); await settled(b); await overflow(b);
    await drop(b,'sample.png',undefined,opts);
    await b.wait('!!document.querySelector(".pg-paper img")','image preview');
    assert.equal(posts(mocks).length,0);
    await b.eval('const box=document.querySelector(".pg-original select");box.value="invoice_no";box.dispatchEvent(new Event("change",{bubbles:true}))');
    await b.wait('!!document.querySelector(".pg-draw")','ready to draw');
    const rect=await b.eval(`(()=>{
      const el=document.querySelector(".pg-paper img");
      el.scrollIntoView({block:"center"});
      const r=el.getBoundingClientRect();
      return {x:r.x+r.width*.25,y:r.y+r.height*.35,dx:r.width*.45,dy:r.height*.2};
    })()`);
    for (const type of ['mousePressed','mouseMoved','mouseReleased']) {
      const start=type==='mousePressed';
      await b.send('Input.dispatchMouseEvent',{type,x:rect.x+(start?0:rect.dx),y:rect.y+(start?0:rect.dy),
        button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    }
    await b.wait('!!document.querySelector(".pg-box")','field drawn');
    await click(b,'Code'); await text(b,'Download profile.json');
    await text(b,'POST http://127.0.0.1:8787/v1/extract'); await text(b,'invoice.png');
    await radio(b,'Language','Python'); await text(b,'http.client'); await overflow(b);
    await click(b,'Fields');
    await b.eval('document.querySelector(".pg-controls select").value=""; document.querySelector(".pg-controls select").dispatchEvent(new Event("change",{bubbles:true}))');
    await click(b,'Run extraction'); await text(b,'INV-E2E-001');
    await overflow(b);
    await radio(b,'Test mode','workflow');await text(b,'n0 + → Hold for review');
    await text(b,'placed this file on hold');
    await b.eval('document.querySelectorAll(".pg-flow li button")[2].click()');
    await click(b,'Discard canvas and return to rules');await click(b,'Next · Output');
    await text(b,'INV-E2E-001');await overflow(b);
    const callsBeforeFlow=posts(mocks).length;
    await b.eval('document.querySelector(".pg-flow li button").click()');
    await click(b,'Run workflow');await text(b,'Ready for download');
    await click(b,'Next · Transform');
    await b.eval('const shape=document.querySelector(".pg-flow select");shape.value="mapped";shape.dispatchEvent(new Event("change",{bubbles:true}))');
    await text(b,'ERP destination');await overflow(b);
    await click(b,'Add branch');await click(b,'Add branch');
    await b.eval(`(()=>{
      const rules=document.querySelectorAll('.pg-branch');
      const set=(node,v)=>{node.value=v;node.dispatchEvent(new Event('change',{bubbles:true}));};
      set(rules[0].querySelectorAll('select')[1],'hold');
      set(rules[1].querySelector('select'),'with_rows');
    })()`);
    await text(b,'placed this file on hold');await overflow(b);
    await b.eval(`(()=>{
      const rules=document.querySelectorAll('.pg-branch'),dataTransfer=new DataTransfer();
      for(const [i,type] of [[1,'dragstart'],[0,'dragover'],[0,'drop'],[1,'dragend']])
        rules[i].dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer}));
    })()`);
    await text(b,'Ready for download');
    await click(b,'Move branch down 1');await text(b,'placed this file on hold');
    await click(b,'Move branch up 2');await text(b,'Ready for download');
    await b.eval(`(()=>{const select=document.querySelectorAll('.pg-branch select')[1];select.value='mapped';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await click(b,'Next · Output');await text(b,'"external_id"');await text(b,'INV-E2E-001');
    assert.equal(posts(mocks).length,callsBeforeFlow+1);
    await radio(b,'Test mode','single');
    await radio(b,'Results','records'); await text(b,'E2E service'); await overflow(b);
    await click(b,'API · 1'); await text(b,'Raw AI output'); await text(b,'INV-E2E-001');
    await radio(b,'API','request'); await text(b,'[image]');
    assert.equal(await b.eval('document.body.innerText.includes('+js(TEST_KEY)+')'),false);
    await radio(b,'API','response'); await text(b,'stopReason');
    await click(b,'Text / OCR'); await click(b,'Run OCR for this page'); await text(b,'API · 2');
    await click(b,'Remove file'); await text(b,'Choose a test document');
    assert.equal(await b.eval('document.body.innerText.includes("INV-E2E-001")'),false);
    await radio(b,'Test mode','batch');
    await b.eval(`(()=>{
      const input=document.querySelector('input[type=file][multiple][accept*="json"]');
      const data=new DataTransfer();
      for (const name of ['one.pdf','two.pdf']) data.items.add(new File([Uint8Array.from(atob('${makePDF(1).toString('base64')}'),c=>c.charCodeAt(0))],name,{type:'application/pdf'}));
      data.items.add(new File([JSON.stringify({invoice_no:'INV-E2E-001',total_amount:11})],'one.json',{type:'application/json'}));
      input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await text(b,'Run batch · 2');
    const beforeBudget=posts(mocks).length;
    await field(b,'Batch budget (USD)','0.001');await click(b,'Run batch · 2');
    await text(b,'Batch budget cannot cover the next call');assert.equal(posts(mocks).length,beforeBudget);
    await field(b,'Batch budget (USD)','0.03');await click(b,'Run batch · 2');
    await text(b,'Files scored 1/2'); await text(b,'1/2 · 50.0%'); await text(b,'[1].total_amount'); await overflow(b);
    await radio(b,'Test mode','dashboard');await text(b,'Reference accuracy');await text(b,'Mean time per file');await overflow(b);
    await radio(b,'Test mode','history'); await text(b,'Test history'); await text(b,'Files scored 1/2');
    assert.equal(await b.eval('localStorage.getItem("idp-studio.playground-history.v1").includes("one.pdf")'),false);
    await reload(b); await radio(b,'Test mode','history'); await text(b,'Files scored 1/2'); await overflow(b);
    await radio(b,'Test mode','single');
    await setProfile(b,'desktop');
    await drop(b,'bundle.pdf',makePDF(3).toString('base64'),opts);
    await b.wait('!!document.querySelector(".pg-paper img")','PDF preview');
    await click(b,'Manual split','label');
    await click(b,'Next page'); await click(b,'Start a new document here','label');
    await click(b,'Split this page'); await text(b,'2.1');
    await click(b,'Code'); await text(b,'Download layout.json'); await radio(b,'Language','REST'); await text(b,'contents of layout.json');
    mocks.setVariant('windowed');
    await click(b,'Run extraction'); await text(b,'Transactions 3');
    assert.deepEqual(mocks.extractionPages.slice(-3),[1,2,3]);
    assert.deepEqual(await batches(b),[]);
    await overflow(b);
  } },
  { name: 'developer-invoice', async run({b,mocks}) {
    const cell = value => ({ value, page: 1, bbox: [80, 120, 110, 260], confidence: 1 });
    mocks.setVariant(() => ({
      document_type: 'purchase_invoice',
      fields: Object.entries({ invoice_no:'TEST-310', invoice_date:'2026-12-01', due_date:'2026-12-31', supplier_name:'Synthetic supplier',
        currency:'MYR', bill_to:'Buyer', ship_to:'Warehouse', address:'Office', subtotal_amount:'100.00', tax_amount:'8.00',
        shipping_fee:'3.00', discount_amount:'-10.00', total_amount:'101.00' }).map(([key,v]) => ({ key, ...cell(v) })),
      line_items: [Object.fromEntries(Object.entries({ row_no:'1', stock_code:'A-01', description:'Desk lamp', quantity:'2', uom:'EA',
        unit_price:'50', amount:'100', tax_rate:'8', line_tax_amount:'8', gross_amount:'108' }).map(([k,v]) => [k,cell(v)]))],
    }));
    await route(b, '#/templates','Templates');
    await click(b, 'Use invoice example'); await text(b,'Extraction options · Targeted');
    await click(b,'Extraction options · Targeted');
    assert.equal(await b.eval('document.querySelector("main select").value'), 'developer-invoice');
    await drop(b); await text(b,'TEST-310'); await text(b,'Calculated total');
    await click(b,'Line checks · 1 row'); await text(b,'Qty × price');
    assert.equal(await b.eval('document.querySelectorAll(".invoice-lines [data-state=checked]").length'), 3);
    assert.equal(await b.eval('document.querySelector(".invoice-ledger [data-kind=balanced] dd").textContent'), '0.00');
    await setProfile(b, 'phone'); await settled(b); await overflow(b);
    await click(b, 'JSON'); await radio(b, 'JSON format', 'grouped');
    const grouped = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.deepEqual(Object.keys(grouped), ['document','rows','footer']);
    assert.deepEqual([grouped.document.due_date,grouped.document.bill_to,grouped.document.ship_to],['2026-12-31','Buyer','Warehouse']);
    assert.deepEqual([grouped.rows[0].stock_code,grouped.rows[0].line_tax_amount,grouped.footer.total_amount],['A-01','8','101.00']);
  } },
  { name: 'invoice-line-checks', async run({b,mocks}) {
    mocks.setVariant(() => {
      const doc = invoice();
      Object.assign(doc.line_items[0], { stock_code: 'X-1', unit_price: '4.00' });
      return doc;
    });
    await drop(b); await text(b, 'Row 1 · Line amount 4.00, printed 10.00');
    assert.equal(await buttonDisabled(b,'Approve'),true);
    await click(b,'Correct Unit price row 1');
    await field(b,'Edit Unit price row 1','10.00'); await field(b,'Correction reason','Read from original');
    await click(b,'Save correction'); await text(b,'Ready for export');
    assert.equal(await buttonDisabled(b,'Approve'),false);
    const [batch] = await batches(b);
    assert.equal(batch.issues.find(i=>i.rule_code==='INVOICE_PRICE').status,'resolved');
  } },
  { name: 'invoice-adjustments', async run({b,mocks}) {
    mocks.setVariant(() => {
      const doc = invoice();
      doc.fields.find(f => f.key === 'total_amount').value = '101.00';
      doc.fields.push(...['subtotal_amount', 'tax_amount'].map((key, i) => ({
        key, value: i ? '8.00' : '100.00', page: 1, bbox: [110, 100, 140, 300], confidence: 1,
      })));
      doc.line_items = [{ description: 'Sample', quantity: '2', unit_price: '50.00', amount: '100.00' }];
      return doc;
    });
    await drop(b); await text(b, '7.00 above the printed total');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    const requests = posts(mocks).length;
    await click(b, '中文'); await text(b, '比票面总额多 7.00');
    await click(b, '补录运费或折扣', '.ds-review-panel button');
    await field(b, '运费', '3.00'); await field(b, '折扣', 'invalid');
    assert.equal(await buttonDisabled(b, '保存并重新核对'), true);
    await setProfile(b, 'phone'); await settled(b); await overflow(b);
    await field(b, '折扣', '(10.00)'); await click(b, '保存并重新核对');
    await b.wait("document.querySelector('[aria-label=\"Totals check\"]')?.textContent.includes('按明细计算 101.00')", 'updated footer');
    await reload(b); await b.wait("document.querySelector('.invoice-ledger')?.textContent.includes('按明细计算 101.00')", 'persisted total');
    await overflow(b);
    const [batch] = await batches(b);
    const data = batch.transactions[0].data;
    assert.deepEqual([data.shipping_fee, data.discount_amount, data.total_amount], ['3.00','-10.00','101.00']);
    assert.equal(batch.reviews.filter(r => r.action === 'correct').length, 2);
    assert.ok(!batch.issues.some(i => i.rule_code === 'TOTALS_MISMATCH' && i.status === 'open'));
    assert.equal(posts(mocks).length, requests);
  } },
  { name: 'sections', async run({b}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const sections = () => b.eval(`[...document.querySelectorAll('main section[aria-label]')].filter(s => ['Document info','Row data','Footer'].includes(s.getAttribute('aria-label'))).map(s => ({ name: s.getAttribute('aria-label'), text: s.innerText.replace(/\\s+/g,' ') }))`);
    let blocks = await sections();
    assert.deepEqual(blocks.map(s => s.name), ['Document info', 'Row data', 'Footer'], 'document info, then rows, then footer');
    const [info, rows, footer] = blocks;
    assert.ok(info.text.includes('Supplier name') && info.text.includes('Invoice no') && !info.text.includes('Total amount'));
    assert.ok(footer.text.includes('Total amount') && !footer.text.includes('Supplier name'));
    assert.ok(rows.text.includes('E2E service'));
    assert.ok(footer.text.includes('Rows add up to 10.00') && footer.text.includes('Matches'), 'the footer checks the rows against the grand total');
    // A footer line is edited like any field, and the check follows it.
    await correct(b, 'total_amount', '99.00');
    await b.wait(`[...document.querySelectorAll('main section[aria-label="Footer"]')].some(s => s.innerText.includes('Does not match'))`, 'mismatch shown in the footer');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    await correct(b, 'total_amount', '10.00');
    await b.wait(`[...document.querySelectorAll('main section[aria-label="Footer"]')].some(s => s.innerText.includes('Matches'))`, 'match shown again');
    // The same data grouped, next to the flat JSON.
    await click(b, 'JSON'); await radio(b, 'JSON format', 'grouped');
    const grouped = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.deepEqual(Object.keys(grouped), ['document_type', 'document', 'rows', 'footer']);
    assert.equal(grouped.document.supplier_name, 'E2E Supplier'); assert.deepEqual(Object.keys(grouped.footer), ['total_amount']); assert.equal(grouped.footer.total_amount, '10.00');
    assert.equal(grouped.rows.length, 1); assert.equal(grouped.rows[0].description, 'E2E service');
    await radio(b, 'JSON format', 'clean');
    const flat = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.deepEqual(flat.line_items, grouped.rows); assert.equal(flat.total_amount, grouped.footer.total_amount); // the flat contract is unchanged
    // A template can put a field in the footer; the choice is saved and survives a reload.
    await route(b, '#/templates', 'Templates');
    await click(b, 'Create template'); await field(b, 'Template name', 'Sectioned');
    await click(b, 'Add field'); await field(b, 'Header fields 1 label', 'Admin fee');
    await click(b, 'Add field'); await field(b, 'Header fields 2 label', 'Shipping Fee');
    const sectionValue = label => b.eval(`[...document.querySelectorAll('label')].find(e => e.textContent === ${js(label)}).control.value`);
    assert.equal(await sectionValue('Header fields 1 section'), 'info', 'no name says footer, so it starts in the info');
    assert.equal(await sectionValue('Header fields 2 section'), 'footer', 'a charge by name starts in the footer');
    await b.eval(`(() => { const s = [...document.querySelectorAll('label')].find(e => e.textContent === 'Header fields 1 section').control; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'footer'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click(b, 'Save template'); await b.wait('!document.querySelector(\'[role="dialog"]\')', 'profile saved');
    await reload(b); await route(b, '#/templates', 'Templates');
    const stored = await b.eval(`JSON.parse(localStorage.getItem('idp-studio.profiles.v1')).find(p => p.name === 'Sectioned').fields.map(f => [f.key, f.section ?? null])`);
    assert.deepEqual(stored, [['admin_fee', 'footer'], ['shipping_fee', null]]);
    assert.equal(await b.eval(`[...document.querySelectorAll('main li')].filter(li => li.innerText.includes('Footer')).length`) >= 2, true, 'both footer fields are marked in the list');
  } },
  { name: 'add-row', async run({b}) {
    await drop(b); await text(b, 'INV-E2E-001');
    await click(b, 'Add row'); await text(b, 'Add row 2 by hand');
    await field(b, 'Amount', 'abc'); await click(b, 'Save row'); await text(b, 'Amount: enter a number'); // refused at the door, nothing stored
    assert.equal((await batches(b)).find(v => v.source_files[0].filename === 'invoice.png').transactions[0].data.line_items.length, 1);
    for (const [label, value] of [['Description', 'Extra item'], ['Quantity', '1'], ['Unit price', '5.00'], ['Amount', '5.00'], ['Reason for adding this row', 'Missing from the scan']]) await field(b, label, value);
    await click(b, 'Save row'); await text(b, 'Entered by hand');
    // The extra 5.00 no longer adds up to the 10.00 total: the checks ran again and approval is blocked until a person resolves it.
    let batch = (await batches(b)).find(v => v.source_files[0].filename === 'invoice.png');
    assert.equal(batch.transactions[0].data.line_items.length, 2);
    assert.ok(batch.issues.some(i => i.rule_code === 'TOTALS_MISMATCH' && i.status === 'open'), 'totals rule ran again');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    assert.equal(batch.reviews.length, 1); assert.match(batch.reviews[0].reason, /^Row added by hand: row 2\. Missing from the scan$/);
    await correct(b, 'total_amount', '15.00');
    await b.wait(`[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Approve'&&!e.disabled)`, 'approval enabled once the total matches');
    await reload(b); await text(b, 'Entered by hand'); // the marker is stored with the batch, not only on screen
    assert.equal(await b.eval(`document.querySelectorAll('table tbody tr').length`), 2);
    await click(b, 'Approve'); await text(b, 'Approved'); await click(b, 'JSON');
    const clean = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.equal(clean.line_items.length, 2); assert.equal(clean.line_items[1].description, 'Extra item'); assert.equal(clean.line_items[1].amount, '5.00');
    batch = await fullJSON(b); checkEnvelope(batch);
    assert.deepEqual(batch.reviews.map(r => r.action), ['correct', 'correct', 'approve']);
    assert.ok(batch.evidence.every(e => !e.field_pointer.startsWith('/line_items/1/')), 'a row typed by hand has no page evidence to claim');
    // Adding a row to an approved document withdraws the approval.
    await click(b, 'Fields'); await click(b, 'Add row'); await text(b, 'withdraws that approval');
    await field(b, 'Description', 'Late item'); await field(b, 'Amount', '0'); await click(b, 'Save row');
    await b.wait(`document.querySelectorAll('table tbody tr').length === 3`, 'third row shown');
    assert.notEqual((await batches(b)).find(v => v.source_files[0].filename === 'invoice.png').transactions[0].status, 'approved');
  } },
  { name: 'template-library', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    await click(b, 'Save as template');
    await text(b, 'It will be suggested for the next purchase invoice from E2E Supplier.');
    const saved = await b.eval(`JSON.parse(localStorage.getItem('idp-studio.profiles.v1')).map(p => ({ id: p.id, name: p.name, match: p.match }))`);
    assert.equal(saved.length, 1); assert.equal(saved[0].name, 'E2E Supplier purchase invoice');
    assert.deepEqual(saved[0].match, { party: 'E2E Supplier', documentType: 'purchase_invoice' });
    // The next document from the same supplier is read without a template (Auto) and gets the saved one suggested.
    await home(b); await drop(b, 'invoice2.png'); await text(b, 'You have a template for documents from E2E Supplier');
    const before = (await batches(b)).find(v => v.source_files[0].filename === 'invoice2.png');
    assert.equal(await b.eval(`[...document.querySelectorAll('button')].some(e => e.textContent.trim() === 'Read again with “E2E Supplier purchase invoice”')`), true);
    // Nothing is read or replaced until the question is answered.
    const requestsBefore = posts(mocks).length;
    await click(b, 'Read again with “E2E Supplier purchase invoice”'); await text(b, 'Extract this document again?');
    assert.equal(posts(mocks).length, requestsBefore, 'asking sends nothing to the AI');
    mocks.setVariant('saved-template'); await click(b, 'Extract again');
    await b.wait(`location.hash.startsWith('#/doc/') && !location.hash.includes(${js(before.batch.batch_id)})`, 'moved to the result read with the template');
    await text(b, 'INV-E2E-001');
    const after = (await batches(b)).filter(v => v.source_files[0].filename === 'invoice2.png');
    assert.equal(after.length, 1, 'replaced, not duplicated'); assert.notEqual(after[0].batch.batch_id, before.batch.batch_id);
    const snapshot = await b.eval(`JSON.parse(localStorage.getItem('idp-studio.batch-modes.v1'))[${js(after[0].batch.batch_id)}].mode`);
    assert.deepEqual(snapshot, { kind: 'targeted', profileId: saved[0].id }, 'read with the saved template itself');
    assert.equal(await b.eval(`[...document.querySelectorAll('button')].some(e => e.textContent.trim() === 'Save as template')`), false, 'a document read with a template is not offered to be saved again');
    // The template says who it is for, and the Templates page shows it.
    await route(b, '#/templates', 'Templates');
    await text(b, 'Suggested for documents from E2E Supplier, purchase invoice.');
  } },
  { name: 'footer-lines', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const original = (await batches(b)).find(v => v.source_files[0].filename === 'invoice.png');
    await click(b, 'Customize fields'); await click(b, 'Add field'); await field(b, 'Header fields 6 label', 'Shipping Fee');
    await click(b, 'Add field'); await field(b, 'Header fields 7 label', 'Discount');
    await click(b, 'Save and extract again'); await text(b, 'Extract this document again?');
    mocks.setVariant('footer-lines'); await click(b, 'Extract again');
    await b.wait(`location.hash.startsWith('#/doc/') && !location.hash.includes(${js(original.batch.batch_id)})`, 'moved to the result read with the template');
    const footerText = () => b.eval(`document.querySelector('main section[aria-label="Footer"] [role="group"][aria-label="Totals check"]')?.textContent ?? ''`);
    await b.wait(`(document.querySelector('main section[aria-label="Footer"]')?.textContent || '').includes('shipping fee 15.00')`, 'footer lines listed');
    let text_ = await footerText();
    assert.ok(text_.includes('Rows add up to 10.00') && text_.includes('shipping fee 15.00') && text_.includes('discount -5.00') && text_.includes('grand total 20.00') && text_.includes('Matches'), `footer check: ${text_}`);
    // The total adds up only because the footer lines are counted: no mismatch is raised, and the document can be approved.
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'invoice.png');
    assert.equal(batch.transactions[0].data.shipping_fee, '15.00'); assert.equal(batch.transactions[0].data.discount, '5.00');
    assert.ok(!batch.issues.some(i => i.rule_code === 'TOTALS_MISMATCH' && i.status === 'open'), 'no totals mismatch');
    assert.equal(await buttonDisabled(b, 'Approve'), false, 'approval available');
    // A wrong total is still caught.
    await correct(b, 'total_amount', '21.00');
    await b.wait(`(document.querySelector('main section[aria-label="Footer"]')?.textContent || '').includes('Does not match')`, 'mismatch shown');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    await correct(b, 'total_amount', '20.00');
    await b.wait(`(document.querySelector('main section[aria-label="Footer"]')?.textContent || '').includes('Matches')`, 'match shown again');
  } },
  { name: 'customize-fields', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const original = (await batches(b)).find(v => v.source_files[0].filename === 'invoice.png');
    await correct(b, 'supplier_name', 'Corrected Supplier'); // a review action that reading the file again would replace
    const customize = async () => { await click(b, 'Customize fields'); await click(b, 'Add field'); await field(b, 'Header fields 6 label', 'Batch No'); await click(b, 'Save and extract again'); await text(b, 'Extract this document again?'); };
    // A failed run must cost the user nothing: the earlier result, with its correction, is still there and nothing is left over.
    await customize(); await text(b, '1 review action');
    mocks.setVariant('network-error'); await click(b, 'Extract again');
    await text(b, 'Your earlier result was kept unchanged');
    let rows = (await batches(b)).filter(v => v.source_files[0].filename === 'invoice.png');
    assert.equal(rows.length, 1, 'no leftover batch from the failed run');
    assert.equal(rows[0].batch.batch_id, original.batch.batch_id); assert.equal(rows[0].transactions[0].data.supplier_name, 'Corrected Supplier'); assert.equal(rows[0].reviews.length, 1);
    assert.ok(await b.eval(`location.hash.includes(${js(original.batch.batch_id)})`), 'still on the earlier result');
    // A complete run replaces it, carries the new field, and the template stays on the Templates page.
    mocks.setVariant('customized'); await customize(); await click(b, 'Extract again');
    await b.wait(`location.hash.startsWith('#/doc/') && !location.hash.includes(${js(original.batch.batch_id)})`, 'moved to the new result');
    await text(b, 'BATCH-77');
    rows = (await batches(b)).filter(v => v.source_files[0].filename === 'invoice.png');
    assert.equal(rows.length, 1, 'the earlier result was replaced, not duplicated'); assert.notEqual(rows[0].batch.batch_id, original.batch.batch_id);
    assert.equal(rows[0].transactions[0].data.batch_no, 'BATCH-77'); assert.equal(rows[0].transactions[0].data.supplier_name, 'E2E Supplier');
    assert.equal(rows[0].source_files[0].file_id, original.source_files[0].file_id, 'same stored original, nothing re-uploaded');
    checkEnvelope(rows[0]); await click(b, 'JSON');
    const clean = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    assert.equal(clean.batch_no, 'BATCH-77'); assert.equal(clean.line_items[0].description, 'E2E service');
    await route(b, '#/templates', 'Templates'); await text(b, 'My template');
  } },
  { name: 'shell', async run({b}) { await shell(b); } },
  { name: 'agent-tools', async run({b,mocks}) {
    mocks.setVariant('agent-tools');
    await drop(b, 'agent-tools.png'); await text(b, 'INV-E2E-001');
    const requests = posts(mocks).map(r => JSON.parse(r.body));
    assert.equal(requests.length, 2);
    assert.ok(requests[0].tools.some(t => t.name === 'crop_zoom'));
    const output = requests[1].input.find(item => item.type === 'function_call_output');
    assert.ok(output, 'Tool result is sent to the next model turn');
    assert.ok(Array.isArray(output.output) && output.output.some(part => part.type === 'input_image'), 'Tool result forwards the re-rendered image');
    const batch = (await batches(b)).find(v => v.source_files[0].filename === 'agent-tools.png');
    checkEnvelope(batch);
    assert.equal(batch.transactions[0].data.invoice_no, 'INV-E2E-001');
    assert.notEqual(batch.transactions[0].status, 'approved');
  } },
  { name: 'upload-single-image', async run({b,mocks}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const requests = posts(mocks); assert.equal(requests.length, 1);
    const r = requests[0]; assert.ok(r.body.includes('input_image')); assert.ok(Object.entries(r.headers).some(([k,v])=>k.toLowerCase()==='authorization' && String(v) === `Bearer ${TEST_KEY}`));
    assert.equal(new URL(r.url).pathname, '/v1/responses');
    assert.ok(!r.url.includes(TEST_KEY) && !r.body.includes(TEST_KEY), 'The key travels only in the Authorization header');
    await home(b); await text(b, 'invoice.png');
    const stats = await b.eval(`[...document.querySelectorAll('dl')].map(e=>[e.querySelector('dt').textContent,e.querySelector('dd').textContent])`);
    assert.deepEqual(stats, [['Pages processed','1'],['Documents detected','1'],['Transactions extracted','1']]);
    await b.eval(`document.querySelector('tbody tr').click()`); await text(b, 'INV-E2E-001');
  } },
  { name: 'split-match', async run({b,mocks}) {
    const common = { po_no: 'PO-44', customer_name: 'Test buyer', supplier_name: 'Test vendor' };
    const date = '2026-12-14';
    for (const [number, document_type, fields, quantity] of [
      ['PO-44', 'purchase_order', { po_date: date }, 3],
      ['DO-1', 'delivery_order', { do_no: 'DO-1', delivery_date: date }, 1],
      ['DO-2', 'delivery_order', { do_no: 'DO-2', delivery_date: date }, 2],
      ['INV-1', 'purchase_invoice', { invoice_no: 'INV-1', invoice_date: date }, 2],
      ['INV-2', 'purchase_invoice', { invoice_no: 'INV-2', invoice_date: date }, 1],
    ]) {
      await home(b);
      mocks.setVariant(() => {
        const amount = (quantity * 10).toFixed(2);
        const prices = document_type === 'delivery_order' ? {} : { unit_price: '10.00', amount };
        const totals = document_type === 'delivery_order' ? {} : { currency: 'SGD', total_amount: amount };
        return { document_type, fields: Object.entries({ ...common, ...fields, ...totals }).map(([key, value]) =>
          ({ key, value, page: 1, bbox: [100,100,200,500], confidence: 1 })),
          line_items: [{ description: 'Test item', quantity: String(quantity), ...prices }] };
      });
      await drop(b, number + '.png');
    }
    const before = await batches(b);
    await route(b, '#/match', 'Three-way match');
    for (const kind of ['Delivery order','Invoice']) {
      await b.eval(`(() => { const el=document.querySelector('select[aria-label="${kind}"]'); el.selectedIndex=1; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    }
    await b.wait('!!document.querySelector(".compare-line[data-difference]")','partial delivery needs review');
    await b.eval('document.querySelectorAll(".match-extra input").forEach(el => el.click())');
    await text(b, 'Compared values match');
    assert.equal(await b.eval('document.querySelectorAll(".match-files a").length'), 5);
    await setProfile(b,'phone'); await settled(b); await overflow(b);
    await b.eval('document.querySelector(".match-extra input").click()');
    await b.wait('!!document.querySelector(".compare-line[data-difference]")','removing one delivery must show the shortage');
    assert.deepEqual(await batches(b), before);
  } },
  { name: 'server-parity', async run({b,mocks}) {
    execFileSync('npm', ['run', 'server:build']);
    const { extract, resultFor } = await import('../../../server/runner.mjs');
    const { fakeStream } = await import('../../../server/.build/engine.mjs');
    const bytes = await readFile(new URL('../../../src/ui/demo/INV-1048.pdf', import.meta.url));
    for (const bad of [false, true]) {
      mocks.setVariant(bad ? 'bad' : 'valid');
      const filename = bad ? 'blocked.pdf' : 'valid.pdf';
      const serverBatch = await extract({
        bytes, filename, type: 'application/pdf', id: crypto.randomUUID(),
        settings: { provider: 'openai', keys: { openai: TEST_KEY }, models: {}, maxPages: 100 },
        streamFn: fakeStream([JSON.stringify(invoice(bad))]), signal: new AbortController().signal, progress() {},
      });
      await home(b);
      await drop(b, filename, bytes.toString('base64'));
      const stored = (await batches(b)).find(batch => batch.source_files[0].filename === filename);
      const summary = batch => ({
        records: batch.transactions.map(tx => tx.data),
        issues: batch.issues.map(issue => issue.rule_code).sort(),
        eligible: resultFor(batch).eligible_transaction_ids,
      });
      assert.deepEqual(summary(stored), summary(serverBatch));
      assert.equal(summary(stored).eligible.length, bad ? 0 : 1);
    }
  } },
  { name: 'tools-zh', profile: 'phone', async run({b,mocks}) {
    const requests = posts(mocks).length;
    await click(b, '中文');
    for (const [path,heading] of [['tools','更多工具'], ['jobs','后台任务'], ['templates','提取模板'], ['label-studio','页面标注'],
      ['evaluation','提取评估'], ['validation','数据校验'], ['json-explorer','JSON 查看器'], ['settings','设置']]) {
      await route(b, '#/' + path, heading);
      await settled(b); await overflow(b);
    }
    await click(b,'外观'); await text(b,'主题色'); await overflow(b);
    await click(b,'数据与应用'); await text(b,'关于与更新'); await overflow(b);
    await click(b,'提取服务','[role=tab]'); await text(b,'保存提取设置');
    assert.equal(posts(mocks).length, requests);
  } },
  { name: 'split-demo', async run({b,mocks}) {
    const count = posts(mocks).length;
    const initial = await batches(b);
    await route(b, '#/demo/split', 'Split deliveries and invoices');
    await proceed(b); await text(b, 'Six lamps are missing'); await overflow(b);
    await click(b, 'Include DO-32 · 6 lamps', 'label'); await text(b, 'All ten arrived');
    await click(b, 'Include INV-52 · 5 × SGD 40.00', 'label');
    await text(b, 'Compared values match');
    await click(b, 'Simulate a price error'); await text(b, 'extra charge is SGD 10');
    assert.equal(await b.eval("document.querySelectorAll('.compare-line[data-difference]').length"), 3);
    await setProfile(b, 'phone'); await settled(b); await overflow(b);
    await click(b, 'Restore agreed price'); await text(b, 'Compared values match');
    await click(b, 'Start over'); await text(b, 'Six lamps are missing');
    await click(b, '中文'); await text(b, '分批送货与开票'); await overflow(b);
    assert.equal(posts(mocks).length, count);
    assert.deepEqual(await batches(b), initial);
  } },
  { name: 'guided-workspace', async run({b,mocks}) {
    await text(b,'Explore sample workspace');
    const requests = mocks.requests.length;
    await click(b, '中文');
    await text(b, '把单据变成可用的数据');
    await click(b, '切换深色');
    await route(b, '#/settings', '设置');
    await click(b, '外观'); await radio(b, '主题色', 'teal');
    await reload(b);
    await text(b, '提取设置');
    assert.deepEqual(await b.eval('[document.documentElement.lang,document.documentElement.dataset.theme,document.documentElement.dataset.accent]'), ['zh-Hans','dark','teal']);
    await route(b, '#/', '把单据变成可用的数据');
    await click(b,'体验演示工作区','a'); await text(b,'选择示例 PDF');
    await proceed(b,'开始核对'); await text(b,'核对发票日期');
    await route(b, '#/demo/workspace', '演示工作区');
    await route(b, '#/demo/documents', '文件库');
    assert.equal(await b.eval('document.querySelectorAll(".sample-library a").length'), 3);
    await route(b, '#/demo/match', '三单匹配');
    await text(b, '5 项需核对');
    await click(b,'EN');
    for (const [href, title, first, second, remaining] of [
      ['#/demo', 'INV-1048.pdf', '2026-10-26', '100.00', 2],
      ['#/demo/purchase-order', 'PO-2084.pdf', 'SGD', '40.00', 1],
      ['#/demo/delivery-order', 'DO-3092.pdf', 'Rivermark Co.', '2', 0],
    ]) {
      await route(b,href);
      if (href !== '#/demo') { await text(b, 'Choose a sample PDF'); await proceed(b); }
      await text(b,title);
      for (const value of [first,second]) {
        await text(b,'Use ' + value);
        await click(b,'Use ' + value + ' and save');
      }
      await text(b,'Ready for export'); await click(b,'Approve');
      await route(b,'#/demo/review','Review Queue');
      assert.equal(await b.eval('document.querySelectorAll(".sample-library a").length'),remaining);
    }
    await route(b, '#/demo/match', 'Three-way match'); await text(b, 'Compared values match');
    assert.equal(await b.eval('document.querySelectorAll(".compare-line[data-difference]").length'),0);
    await setProfile(b,'phone'); await overflow(b);
    await click(b,'Exit demo','a'); await text(b,'Turn invoices into data');
    await route(b, '#/demo/match', 'Three-way match'); await text(b,'Compared values match');
    await reload(b); await text(b,'Choose a sample PDF'); await proceed(b); await text(b,'5 to check');
    assert.deepEqual(await batches(b),[]);
    assert.equal(mocks.requests.length,requests);
  } },
  { name: 'benchmarks', async run({b,mocks}) {
    const requests = mocks.requests.length;
    await text(b,'8 suites · 119 sample files');
    await b.eval('document.querySelector("main .benchmark-link").click()');
    await text(b,'24-document PWA comparison');
    await text(b,'Peak of 6 concurrent requests');
    const study = JSON.parse(await readFile(new URL('../../../docs/qa/2026-12-17/benchmark-concurrency-rounds/pwa-alternating-measurements.json', import.meta.url)));
    const models = [['GPT-6 Luna', 'openai'], ['Claude Haiku 5.5', 'anthropic']];
    const median = (values) => {
      const ordered = values.toSorted((a, b) => a - b);
      return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
    };
    const seconds = ms => `${(ms/1000).toFixed(2)} s`;
    const usd = amounts => amounts.every(amount => amount != null) ? `$${median(amounts).toFixed(6)}` : '—';
    const sum = (rows, field) => rows.reduce((n, row) => n + row[field], 0);
    const expected = models.map(([name, provider]) => {
      const runs = study.runs.filter(run => run.provider === provider);
      return [name, `${sum(runs,'correct')}/${sum(runs,'total')}`, `${sum(runs,'exactSplits')}/${sum(runs,'splitFiles')}`,
        String(sum(runs,'failed')), seconds(median(runs.map(run => run.wallMs))), seconds(median(runs.map(run => run.p95Ms))),
        usd(runs.map(run => run.usd))];
    });
    const readCards = section => b.eval(`Array.from(document.querySelectorAll('[aria-labelledby="${section}"] > .pg-metrics > .pg-panel-comparison'),
      card => [card.querySelector('h3,h4').textContent, ...Array.from(card.querySelectorAll('dd'), item => item.textContent)])`);
    assert.deepEqual(await readCards('panel-comparison'), expected);
    const fileOptions = () => b.eval("Array.from(document.querySelectorAll('select[name=comparison-file] option'), item=>item.value)");
    const choose = (name, value) => b.eval(`(() => {
      const select=document.querySelector('select[name='+${js(name)}+']');
      select.value=${js(value)}; select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    const choices = await fileOptions();
    assert.deepEqual(choices,study.runs[0].results.map(file=>file.name));
    assert.equal(choices.length,24);
    const mismatch = study.runs.flatMap(run => run.results).find(file => file.missed.length);
    const target = mismatch?.name ?? 'po-70139.pdf';
    for (const [,provider] of models) {
      const files = study.runs.filter(run=>run.provider===provider).map(run=>run.results);
      const times = choices.map((name,i)=>[name, median(files.map(rows=>rows[i].ms))]);
      await choose('comparison-order',provider);
      assert.deepEqual(await fileOptions(), times.toSorted(([a,am],[b,bm])=>bm-am||a.localeCompare(b)).map(([name])=>name));
    }
    await choose('comparison-order','panel');
    await click(b,'Differences only','label');
    assert.deepEqual(await fileOptions(), choices.filter((_, i)=>study.runs.some(run=>{
      const row=run.results[i];
      return row.correct!==row.total||!row.exactPageGroups||row.failed||row.transactions!==1;
    })));
    if (mismatch) assert.equal(await b.eval("document.querySelector('select[name=comparison-file]').selectedOptions[0].textContent"),`${target} · differences`);
    await click(b,'Differences only','label');
    assert.deepEqual(await fileOptions(),choices);
    await choose('comparison-file',target);
    const attempts = models.map(([,provider]) => study.runs.filter(run => run.provider === provider)
      .map(run => ({round:run.round, file:run.results.find(row => row.name === target)})));
    const expectedFiles = models.map(([name], i) => {
      const files = attempts[i].map(attempt => attempt.file);
      return [name, `${sum(files,'correct')}/${sum(files,'total')}`, `${files.filter(file=>file.exactPageGroups).length}/${files.length}`,
        String(files.filter(file=>file.failed).length), seconds(median(files.map(file=>file.ms))), usd(files.map(file=>file.usd))];
    });
    assert.deepEqual(await readCards('panel-file-comparison'),expectedFiles);
    await b.eval("document.querySelectorAll('[aria-labelledby=panel-file-comparison] button[aria-expanded=false]').forEach(button=>button.click())");
    const rounds = await b.eval("Array.from(document.querySelectorAll('.pg-panel-rounds'), list=>Array.from(list.querySelectorAll('li > strong'), row=>row.textContent))");
    assert.deepEqual(rounds,attempts.map(items=>items.map(({round,file})=>`Round ${round} · ${file.correct}/${file.total} · ${seconds(file.ms)}`)));
    await b.eval("document.querySelectorAll('.pg-panel-rounds button[aria-expanded=false]').forEach(button=>button.click())");
    for (const {file} of attempts.flat()) {
      for (const key of file.missed) await text(b,key);
    }
    await text(b,'Latest live run');
    await text(b,'119 files');
    await b.eval(`(() => {
      const select = document.querySelector('.pg-dashboard select');
      select.value = 'splits'; select.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await text(b,'122/122 checks');
    await text(b,'Exact page groups 3/3');
    await radio(b,'Dashboard source','stress');
    await text(b,'6721/6721 checks'); await text(b,'Lowest estimated cost'); await text(b,'Fastest');
    await text(b,'8.77 s'); await text(b,'6.66 s'); await text(b,'$0.001273'); await overflow(b);
    await b.eval(`(()=>{const select=document.querySelector('.pg-dashboard select');select.value='blue-delivery';select.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await text(b,'25/25 checks');
    await radio(b,'Dashboard source','sample'); await text(b,'241/241 checks');
    const suites = [
      ['Load 3 sample PDFs', 'Invoice essentials', 3, 'two-invoices.pdf'],
      ['Load split tests', 'Multiple transactions', 3, 'sandwich.pdf'],
      ['Load scan, blurred photo and bilingual invoice', 'Scans and phone photos', 3, 'blur.jpg'],
      ['Load 3 supplier layouts', 'Supplier layouts', 3, 'orchid.jpg'],
      ['Load ImageGen samples', 'Mixed document types', 4, 'packet.pdf'],
      ['Load complex forms', 'Complex forms', 3, 'printform.pdf'],
      ['Load the 24-document benchmark', '24-document concurrency benchmark', 24, 'po-70139.pdf'],
    ];
    assert.equal(await b.eval('document.querySelectorAll(".pg-suite-grid a").length'), suites.length + 1);
    await setProfile(b, 'phone');
    await click(b, '中文');
    await text(b, '24 份单据 PWA 对比');
    await text(b, '峰值 6 个并发请求');
    await text(b,'逐文件对比');
    assert.deepEqual(await readCards('panel-comparison'), expected);
    assert.deepEqual(await readCards('panel-file-comparison'), expectedFiles);
    assert.equal(await b.eval(`(() => {
      const cards = document.querySelectorAll('.pg-panel-comparison');
      return cards[0].getBoundingClientRect().bottom <= cards[1].getBoundingClientRect().top;
    })()`), true);
    await overflow(b);
    await click(b, 'EN');
    for (const [action, title, count, file] of suites) {
      await route(b, '#/benchmarks', 'Benchmarks');
      await click(b, action, 'a');
      await text(b, title);
      await text(b, `Run batch · ${count}`);
      assert.deepEqual(await b.eval(`[document.querySelector('.pg-split select').options.length, [...document.querySelector('.pg-split select').options].some(item=>item.textContent===${js(file)})]`), [count, true]);
      if (file === 'sandwich.pdf') {
        await field(b, 'Batch budget (USD)', '0.25');
        await settings(b);
        await click(b, 'Return to test', 'a');
        await text(b, 'Multiple transactions');
        assert.equal(await b.eval("location.hash"), '#/batch-tests/splits');
        assert.equal(await b.eval("document.querySelector('input[inputmode=decimal]').value"), '0.25');
      }
      await overflow(b);
    }
    await route(b, '#/benchmarks', 'Benchmarks');
    await click(b,'Try these 100 documents','a'); await b.wait(`document.body.innerText.includes('100 documents selected')`, '100-file suite loaded', 60000);
    await field(b,'Batch budget (USD)','1.25');
    await settings(b); await click(b,'Return to test','a');
    await text(b,'Run batch · 100');
    assert.equal(await b.eval(`document.querySelector('input[inputmode=decimal]').value`),'1.25');
    await overflow(b);
    assert.equal(mocks.requests.length,requests);
  } },
  { name: 'saved-review-revision', async run({b,mocks}) {
    await drop(b,'review-revision.png');
    await text(b, 'Ready for export');
    await click(b, 'Approve'); await text(b, 'Approved · Ready for export');
    await click(b, 'Edit Invoice date');
    await field(b, 'Edit Invoice date', '2026-10-27');
    const ready = await batches(b);
    await click(b, 'Export'); await click(b, 'Grouped JSON');
    await text(b, 'Keep your changes?');
    await click(b, 'Keep editing');
    await click(b, 'Edit Supplier name');
    await text(b, 'Keep your changes?');
    await click(b, 'Keep editing');
    await b.eval(`window.__put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(...args) {
        if (this.name === 'batches') throw new Error('Simulated write failure');
        return window.__put.apply(this, args);
      };
      window.__download = URL.createObjectURL;
      URL.createObjectURL = blob => { window.__lastExport = blob; return window.__download(blob); };`);
    try {
      await click(b, 'Export'); await click(b, 'Clean JSON'); await click(b, 'Save and continue');
      await text(b, 'Could not save the change');
      assert.equal(await b.eval('!!window.__lastExport'), false, 'failed save does not download stale data');
      assert.deepEqual(await batches(b), ready);
      await b.eval('IDBObjectStore.prototype.put = window.__put');
      await click(b, 'Save and continue');
      await b.wait('!!window.__lastExport', 'saved revision exported');
      assert.equal(await b.eval('window.__lastExport.text().then(JSON.parse).then(value=>value.invoice_date)'), '2026-10-27');
      const result = (await batches(b))[0];
      assert.equal(result.transactions[0].data.invoice_date, '2026-10-27');
      assert.ok(result.batch.revision > ready[0].batch.revision);
      assert.equal(posts(mocks).length, 1);
    } finally {
      await b.eval('IDBObjectStore.prototype.put = window.__put; URL.createObjectURL = window.__download;');
    }
  } },
  { name: 'sample-preview', async run({b,mocks}) {
    const requests = mocks.requests.length;
    await route(b, '#/demo', 'Choose a sample PDF');
    for (const [name, id] of [['invoice','INV-1048'],['purchase order','PO-2084'],['delivery order','DO-3092']]) {
      await click(b, 'Try demo ' + name, 'a');
      await b.wait(`document.querySelector('figure[aria-label="${id}.pdf"] img')?.naturalWidth > 0`, 'unmarked PDF');
      assert.equal(await b.eval(`!!document.querySelector('.ds-review-panel, aside .ds-badge, [data-testid="bbox"], [role="alert"]')`),false);
      assert.doesNotMatch(await b.eval('document.body.innerText'), /issues? left|Approve|Simulated|Check invoice/i);
      await overflow(b);
    }
    await reload(b); await text(b, 'Choose a sample PDF');
    await proceed(b); await text(b, 'Issue 1 of 2'); await text(b,'DO-3092.pdf');
    assert.equal(mocks.requests.length,requests);
  } },
  { name: 'demo-invoice', async run({b,mocks}) {
    await drop(b, 'existing.png');
    const existing = await batches(b);
    const calls = mocks.requests.length;
    await settings(b);
    await field(b, 'OpenAI API key', '');
    await saveConnection(b);
    await home(b);
    await text(b, 'Open settings');
    await click(b, 'Try a demo', 'a'); await text(b,'Choose a sample PDF');
    await click(b, 'Try demo invoice', 'a'); await proceed(b);
    await text(b, 'Issue 1 of 2');
    await b.wait(`!!document.querySelector('.ds-evidence-page [data-testid="bbox"]')`, 'sample PDF rendered with date highlighted');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    await click(b, 'Edit manually');
    await field(b, 'Edit Invoice date', '2026-02-30');
    await field(b, 'Correction reason', 'Checked original');
    await click(b, 'Save correction'); await text(b, 'Enter a valid date');
    await click(b, 'Cancel'); await click(b, 'Discard changes');
    await text(b, 'Issue 1 of 2');
    await click(b, 'Use 2026-10-26 and save');
    await text(b, 'Issue 1 of 1');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    await text(b, 'This exercise includes deliberate errors');
    await text(b, 'Practice · Check invoice total');
    await text(b, 'Simulated total 120.00');
    assert.equal(await b.eval("document.querySelectorAll('.ds-issue-nav button').length"), 0);
    await click(b, 'Edit manually');
    await field(b, 'Edit Total amount', '100.00');
    assert.equal(await buttonDisabled(b, 'Save correction'), true);
    await field(b, 'Correction reason', 'Confirmed the printed amount');
    await click(b, 'Save correction');
    await text(b, 'Ready for export');
    await b.wait(`document.activeElement.classList.contains('workspace-ready')`, 'last correction returns to completion');
    await click(b, 'Approve'); await text(b, 'Sample approved');
    await click(b, 'JSON');
    const clean = await b.eval(`JSON.parse(document.querySelector('pre').textContent)`);
    assert.equal(clean.invoice_date, '2026-10-26');
    assert.equal(clean.total_amount, '100.00');
    await click(b, 'Export'); await overflow(b);
    // downloadJSON clicks a detached anchor and immediately revokes its object URL.
    await b.eval(`window.__demoClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download) return window.__demoClick.call(this);
        window.__demoFile = { name: this.download, data: fetch(this.href).then(r => r.json()) };
      };`);
    try {
      await click(b, 'Clean JSON');
      assert.equal(await b.eval('window.__demoFile.name'), 'demo-INV-1048.json');
      assert.deepEqual(await b.eval('window.__demoFile.data'), clean);
    } finally {
      await b.eval('HTMLAnchorElement.prototype.click = window.__demoClick; delete window.__demoClick; delete window.__demoFile;');
    }
    const result = await fullJSON(b); checkEnvelope(result);
    assert.deepEqual(result.reviews.map(r => r.action), ['correct','correct','approve']);
    await click(b, 'Reset demo'); await click(b, 'Reset sample'); await text(b, 'Issue 1 of 2');
    await click(b, 'Add row'); await text(b, 'Add row 3 by hand');
    for (const [label,value] of [['Description','Practice'],['Quantity','1'],['Unit price','3.00'],['Amount','3.00'],['Reason for adding this row','Demo row']]) await field(b,label,value);
    await click(b, 'Save row'); await text(b, 'Entered by hand');
    await click(b, 'Exit demo', 'a'); await text(b, 'Workspace');
    await setProfile(b, 'phone');
    await route(b, '#/demo', 'INV-1048.pdf');
    await click(b, 'Reset demo'); await click(b, 'Reset sample'); await text(b, 'Issue 1 of 2');
    await b.wait(`document.querySelector('.ds-excerpt img')?.naturalWidth > 0`, 'phone starts with original excerpt');
    assert.equal(await b.eval(`document.querySelectorAll('tbody tr').length`), 2);
    assert.equal(await b.eval(`document.querySelector('.ds-viewer-bar button').getAttribute('aria-expanded')`), 'false');
    await click(b, 'Next issue'); await click(b, 'Use 100.00 and save'); await overflow(b); await text(b, 'Issue 1 of 1');
    await reload(b); await text(b, 'Choose a sample PDF'); await proceed(b); await text(b, 'Issue 1 of 2');
    assert.deepEqual(await batches(b), existing, 'no demo writes to the library');
    assert.equal(mocks.requests.length, calls, 'no provider request during the demo');
  } },
  { name: 'demo-orders', async run({b,mocks}) {
    const calls = mocks.requests.length;
    const switchTo = async (href, title) => {
      await b.eval(`(() => {
        const select = document.querySelector('select[aria-label="Demo document"]');
        select.value = ${js(href)};
        select.dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      await b.wait(`[${js(title)}, 'Choose a sample PDF'].includes(document.querySelector('main h1')?.textContent)`, title);
      if (await b.eval("document.querySelector('main h1')?.textContent === 'Choose a sample PDF'")) await proceed(b);
      await b.wait(`document.querySelector('main h1')?.textContent === ${js(title)}`, title);
    };
    const correct = async value => {
      await click(b, 'Use ' + value + ' and save');
    };
    await text(b, 'Explore sample workspace');
    await click(b, 'Try demo purchase order', 'a'); await text(b, 'Choose a sample PDF'); await proceed(b);
    await text(b, 'Issue 1 of 2');
    await correct('SGD');
    await text(b, 'Issue 1 of 1');
    assert.equal(await buttonDisabled(b, 'Approve'), true);
    await b.wait(`document.querySelector('[data-testid="bbox"]')?.ariaLabel.includes('Unit price row 1')`, 'original highlights row price');
    await switchTo('#/demo/delivery-order', 'DO-3092.pdf');
    await text(b, 'Issue 1 of 2');
    await correct('Rivermark Co.');
    await text(b, 'Issue 1 of 1');
    await b.wait(`document.querySelector('[data-testid="bbox"]')?.ariaLabel.includes('Quantity row 1')`, 'original highlights quantity');
    await correct('2');
    await text(b, 'Ready for export');
    await click(b, 'Approve'); await text(b, 'Sample approved');
    const delivery = await fullJSON(b);
    checkEnvelope(delivery);
    assert.equal(delivery.documents[0].document_type, 'delivery_order');
    assert.equal(delivery.transactions[0].data.customer_name, 'Rivermark Co.');
    assert.equal(delivery.transactions[0].data.line_items[0].quantity, '2');
    assert.equal(delivery.transactions[0].status, 'approved');
    await switchTo('#/demo/purchase-order', 'PO-2084.pdf');
    await text(b, 'Issue 1 of 1');
    await correct('40.00');
    await text(b, 'Ready for export');
    await click(b, 'Approve'); await text(b, 'Sample approved');
    await click(b, 'JSON');
    const po = await b.eval(`JSON.parse(document.querySelector('pre').textContent)`);
    assert.equal(po.currency, 'SGD');
    assert.equal(po.line_items[0].unit_price, '40.00');
    assert.equal(po.total_amount, '100.00');
    await click(b, 'Reset demo'); await click(b, 'Reset sample'); await text(b, 'Issue 1 of 2');
    await switchTo('#/demo/delivery-order', 'DO-3092.pdf');
    await text(b, 'Sample approved');
    await switchTo('#/demo', 'INV-1048.pdf'); await text(b, 'Issue 1 of 2');
    await click(b, 'Exit demo', 'a'); await text(b, 'Explore sample workspace');
    await setProfile(b, 'phone');
    await route(b, '#/demo/delivery-order', 'DO-3092.pdf');
    await click(b, 'Reset demo'); await click(b, 'Reset sample'); await text(b, 'Issue 1 of 2');
    await click(b, 'Next issue');
    await b.wait(`document.querySelector('.ds-excerpt img[alt*="Quantity row 1"]')?.naturalWidth > 0`, 'phone row excerpt');
    await overflow(b);
    await click(b, 'Use 2 and save'); await text(b, 'Issue 1 of 1');
    await overflow(b);
    assert.deepEqual(await batches(b), []);
    assert.equal(mocks.requests.length, calls);
  } },
  { name: 'workspace-desktop', async run({b,mocks}) {
    mocks.setVariant('bad');
    await drop(b, 'Invoice-with-a-very-long-client-reference-' + '202612'.repeat(12) + '.png');
    await text(b, 'Issue 1 of 2');
    await b.wait(`!!document.querySelector('.ds-evidence-page .ds-evidence-selected')`, 'original evidence loaded');
    await settled(b);
    assert.equal(await b.eval(`!!document.querySelector('aside.ds-collapsed') && !localStorage.getItem('idp-studio.sidebar')`), true);
    assert.equal(await b.eval(`(() => {
      const details = document.querySelector('.workspace-details');
      const row = details.querySelector('tbody tr');
      const value = row.querySelector('td[data-numeric]');
      return row.getBoundingClientRect().bottom <= innerHeight && getComputedStyle(value).textAlign === 'right'
        && !details.querySelector('.ds-excerpt').getClientRects().length;
    })()`), true, 'the first row is visible with numeric cells aligned and no duplicate excerpt');
    await overflow(b);
    const detailsWidth = () => b.eval(`document.querySelector('.workspace-details').clientWidth`);
    const initial = await detailsWidth();
    await click(b, 'Hide document viewer');
    assert.ok(await detailsWidth() > initial, 'hiding the viewer gives the fields more room');
    assert.equal(await b.eval(`document.querySelector('.ds-excerpt').getBoundingClientRect().height > 0`), true);
    await click(b, 'Show document viewer');
    assert.equal(await detailsWidth(), initial);
    await click(b, 'Zoom in'); await text(b, '125%');
    await click(b, 'Fit width'); await text(b, '100%');
    await click(b, 'Correct Invoice date');
    assert.equal(await b.eval(`document.querySelector('.ds-review-panel form .ds-excerpt').getBoundingClientRect().height > 0`), true);
    await click(b, 'Cancel');
    await click(b, 'Expand sidebar');
    await b.send('Emulation.setDeviceMetricsOverride', {width:1024,height:768,deviceScaleFactor:1,mobile:false});
    await settled(b); await overflow(b);
    await home(b);
    assert.equal(await b.eval(`!!document.querySelector('aside:not(.ds-collapsed)')`), true);
  } },
  { name: 'workspace-divider', async run({b}) {
    await drop(b); await text(b, 'INV-E2E-001');
    const divider = `document.querySelector('[role="separator"][aria-label="Resize document viewer"]')`;
    await b.wait(`${divider} && getComputedStyle(${divider}).display!=='none'`, 'desktop divider is available');
    assert.equal(await b.eval(`${divider}.getAttribute('aria-valuenow')`), '50');
    await b.eval(`${divider}.focus()`); await key(b, 'ArrowRight');
    assert.equal(await b.eval(`${divider}.getAttribute('aria-valuenow')`), '52');
    await key(b, 'End'); assert.equal(await b.eval(`${divider}.getAttribute('aria-valuenow')`), '70'); await overflow(b);
    await key(b, 'Home'); assert.equal(await b.eval(`${divider}.getAttribute('aria-valuenow')`), '30'); await overflow(b);
    const point = await b.eval(`(()=>{const d=${divider}.getBoundingClientRect(),p=document.querySelector('.workspace-split').getBoundingClientRect(); return {x:d.left+d.width/2,y:d.top+Math.min(d.height/2,100),target:p.left+p.width*0.6}})()`);
    await b.send('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',buttons:1,clickCount:1});
    await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.target,y:point.y,button:'left',buttons:1});
    await b.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.target,y:point.y,button:'left',buttons:0,clickCount:1});
    await b.wait(`Number(${divider}.getAttribute('aria-valuenow'))>=58 && Number(${divider}.getAttribute('aria-valuenow'))<=62`, 'pointer drag changes the split');
    assert.equal(await b.eval(`document.querySelector('.workspace-split > section').getBoundingClientRect().width > 0 && document.querySelector('#workspace-issues').getBoundingClientRect().width > 0`), true);
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
    await b.wait('innerWidth===1024', 'desktop breakpoint'); await b.eval(`${divider}.focus()`);
    await key(b, 'Home'); await overflow(b); await key(b, 'End'); await overflow(b);
    await setProfile(b, 'phone'); await b.wait(`getComputedStyle(${divider}).display==='none'`, 'divider hidden on phone'); await overflow(b);
    await setProfile(b, 'desktop'); await b.wait(`getComputedStyle(${divider}).display!=='none'`, 'divider returns on desktop');
    assert.equal(await b.eval(`${divider}.getAttribute('aria-valuenow')`), '70', 'split survives viewport changes');
  } },
  { name: 'review-navigation', profile: 'phone', async run({b,mocks}) {
    mocks.setVariant('bad');
    await drop(b, 'long-supplier-name-multiple-issues-purchase-invoice.png');
    await text(b, 'Issue 1 of 2');
    for (const [hash, heading] of [['#/', 'Workspace'], ['#/documents', 'Documents'], ['#/review', 'Review Queue']]) {
      await route(b, hash, heading); await settled(b); await overflow(b);
      assert.equal(await b.eval(`(() => {
        const region = document.querySelector('.ds-table-container');
        return !!region?.querySelector('tbody tr') && region.scrollWidth <= region.clientWidth + 1;
      })()`), true, `${heading} records fit the phone`);
    }
    await fill(b, 'input[type="search"]', 'E2E Supplier'); await click(b, 'Review'); await text(b, 'Issue 1 of 2');
    for (const collapsed of [false, true]) {
      if (collapsed) await click(b, 'Hide document viewer');
      await b.eval(`document.querySelector('a[href="#workspace-issues"]').focus()`);
      await key(b, 'Enter');
      await b.wait(`document.activeElement.id === 'workspace-issues'`, 'focus moved to review');
      await settled(b);
      assert.equal(await b.eval(`(() => {
        const y = document.activeElement.getBoundingClientRect().top;
        return y >= document.querySelector('.ds-topbar').getBoundingClientRect().bottom && y < innerHeight / 2;
      })()`), true, 'the active issue is visible below the header');
      await overflow(b);
    }
    await b.wait(`document.querySelector('.ds-review-panel .ds-excerpt img')?.naturalWidth > 0`, 'issue shows original with viewer collapsed');
    await click(b, 'View source for Invoice date');
    await b.wait(`document.activeElement.dataset.testid === 'bbox'`, 'explicit source opens the viewer');
    await click(b, 'Next issue'); await text(b, 'Issue 2 of 2');
    await click(b, 'Previous issue'); await text(b, 'Issue 1 of 2');
    await click(b, 'Hide document viewer');
    await click(b, 'Correct Invoice date');
    await b.wait(`document.querySelector('.ds-review-panel form .ds-excerpt img')?.naturalWidth > 0`, 'edit shows original with viewer collapsed');
    assert.equal(await b.eval(`document.querySelector('.ds-review-panel form .ds-excerpt img').alt`), 'Original Invoice date area on page 1');
    await settled(b);
    assert.equal(await b.eval(`(() => {
      const form = document.querySelector('.ds-review-panel form');
      const rect = form.getBoundingClientRect();
      return form.contains(document.activeElement) && rect.top >= 0 && rect.bottom <= innerHeight;
    })()`), true, 'the source and save action are visible together');
    await overflow(b);
    assert.equal(await buttonDisabled(b, 'Save correction'), true, 'issue correction requires a reason');
    await field(b, 'Edit Invoice date', '2026-10-26'); await field(b, 'Correction reason', 'Read from invoice');
    await click(b, 'Save correction'); await text(b, 'Issue 1 of 1');
    await b.wait(`document.activeElement.id === 'workspace-issues'`, 'returned to the remaining blocker');
    await click(b, 'Waive'); await field(b, 'Waiver reason', 'short');
    assert.equal(await buttonDisabled(b, 'Save waiver'), true);
    await field(b, 'Waiver reason', 'Printed fee checked on original'); await click(b, 'Save waiver');
    await text(b, 'Ready for export');
    assert.equal((await batches(b))[0].reviews.at(-1).action, 'waive');
    await click(b, 'Approve'); await text(b, 'Approved · Ready for export');
    assert.equal(await b.eval(`!!document.querySelector('a[href="#workspace-issues"]')`), false);
    await correct(b, 'total_amount', '10.00');
    assert.notEqual((await batches(b))[0].transactions[0].status, 'approved');
    await click(b, 'Return to queue', 'a'); await text(b, 'Transactions with the most');
    assert.equal(await b.eval(`document.querySelector('main input[type="search"]').value`), 'E2E Supplier');
  } },
  { name: 'review-flow', async run({b,mocks}) {
    mocks.setVariant('bad'); await drop(b); assert.equal(await buttonDisabled(b,'Approve'), true); await text(b, 'blocking issues before approval');
    await b.eval(`[...document.querySelectorAll('[role="tab"]')].find(e=>e.textContent.startsWith('Issues')).click()`);
    await b.wait(`!![...document.querySelectorAll('main h2')].find(e=>/date/i.test(e.textContent))`, 'readable date issue title');
    await click(b, 'Fields'); await correct(b, 'invoice_date', '2026-10-26');
    let batch = (await batches(b))[0]; assert.ok(batch.issues.some(i=>i.rule_code==='STANDARDS_ISO8601' && i.status==='resolved'));
    // The bad fixture deliberately has TWO blockers. Fixing the date must not hide the totals blocker.
    assert.equal(await buttonDisabled(b,'Approve'), true); await correct(b, 'total_amount', '10.00');
    await b.wait(`[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Approve'&&!e.disabled)`, 'approval enabled');
    await click(b, 'Details for Invoice date'); await click(b, 'View source for Invoice date');
    await b.wait(`!!document.querySelector('[role="img"][aria-label="Invoice date (selected) — read-only evidence"]')`, 'selected evidence box');
    assert.equal(await b.eval(`document.querySelector('.ds-evidence-viewer img[alt="Page 1"]')!==null`), true);
    assert.equal(await b.eval(`[...document.querySelectorAll('.ds-evidence-viewer button, .ds-evidence-viewer input, .ds-evidence-viewer [draggable="true"]')].some(e=>/draw|move|resize|edit.*box/i.test(e.textContent+' '+e.getAttribute('aria-label')))`), false, 'No box editing controls');
    await click(b, 'Approve'); await text(b, 'Approved'); await click(b, 'JSON');
    const clean = await b.eval('JSON.parse(document.querySelector("pre").textContent)');
    batch = await fullJSON(b); checkEnvelope(batch); assert.notDeepEqual(clean,batch); assert.equal(clean.invoice_date,'2026-10-26');
    assert.equal(batch.transactions[0].status,'approved'); assert.deepEqual(batch.reviews.map(r=>r.action),['correct','correct','approve']);
    assert.ok(batch.reviews.every(r=>r.reason && r.new_revision===r.prior_revision+1));
  } },
  { name: 'repair-turn', async run({b,mocks}) {
    mocks.setVariant('repair'); await drop(b,'repaired.png'); await text(b,'INV-E2E-001'); assert.equal(posts(mocks).length,2); assert.ok(posts(mocks)[1].body.includes('Your reply was invalid'));
    mocks.setVariant('invalid'); await home(b); const before=posts(mocks).length; await drop(b,'invalid.png'); await text(b,'Model output was not valid');
    assert.equal(posts(mocks).length-before,2); const failed=(await batches(b)).find(v=>v.source_files[0].filename==='invalid.png');
    assert.equal(failed.batch.status,'failed'); assert.equal(failed.transactions.length,0); assert.ok(failed.issues.some(i=>i.rule_code==='EXTRACTION_FAILED'));
    assert.ok(await b.eval(`!!document.querySelector('main [role="alert"], main .ds-notice')`), 'Visible error notice');
  } },
  { name: 'model-discovery', async run({b,mocks}) {
    await settings(b);
    await field(b,'OpenAI API key',TEST_KEY+'-new');
    await text(b,'Lowest estimate among priced vision models');
    assert.equal(await b.eval('document.querySelector(".settings-provider select").value'),'gpt-6-luna');
    await b.eval(`(() => { const el=document.querySelector('.settings-provider select'); el.value='gpt-4o'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await click(b,'Refresh models'); await saveConnection(b);
    assert.equal(await b.eval("JSON.parse(localStorage.getItem('idp-studio.settings.v1')).models.openai"),'gpt-4o');
    mocks.setVariant('invalid-key');
    await field(b,'OpenAI API key',TEST_KEY+'-bad'); await text(b,'Check the key or model list permissions');
    mocks.setVariant('valid');
    await radio(b,'AI provider','lmstudio'); await text(b,'Loaded context');
    await field(b,'Context budget','12000'); await click(b,'Test connection'); await text(b,'Model available');
    await saveConnection(b); await home(b); await drop(b,'local.png'); await text(b,'INV-E2E-001');
    const calls = mocks.requests.filter(r => r.method === 'POST');
    assert.equal(calls.length,1); assert.equal(calls[0].url,'http://127.0.0.1:1234/v1/chat/completions');
    const body = JSON.parse(calls[0].body);
    assert.equal(body.model,'vision-local'); assert.equal(body.max_tokens,4000);
    assert.ok(!JSON.stringify(mocks.requests.filter(r => r.url.includes('127.0.0.1'))).includes(TEST_KEY));
  } },
  { name: 'byok', async run({b,mocks}) {
    await settings(b); await radio(b,'AI provider','openai'); await field(b,'OpenAI API key',TEST_KEY); await saveConnection(b);
    await home(b); await drop(b,'byok.png'); await text(b,'INV-E2E-001');
    const r=posts(mocks)[0]; assert.equal(new URL(r.url).hostname,'api.openai.com');
    assert.ok(Object.entries(r.headers).some(([k,v])=>k.toLowerCase()==='authorization'&&v===`Bearer ${TEST_KEY}`));
    for(const q of mocks.requests) { assert.ok(!q.url.includes(TEST_KEY)); assert.ok(!q.body.includes(TEST_KEY)); for(const [k,v] of Object.entries(q.headers)) if(String(v).includes(TEST_KEY)) assert.ok(new URL(q.url).hostname==='api.openai.com'&&k.toLowerCase()==='authorization'); }
    await reload(b);
    const stored=await b.eval(`(async()=>{const names=await indexedDB.databases();const values=[];for(const {name} of names){await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const d=r.result;const stores=[...d.objectStoreNames];if(!stores.length){d.close();resolve();return}const t=d.transaction(stores,'readonly');for(const s of stores){const q=t.objectStore(s).getAll();q.onsuccess=()=>values.push(q.result)}t.oncomplete=()=>{d.close();resolve()};t.onerror=()=>reject(t.error)}})}return JSON.stringify(values)})()`);
    assert.ok(!stored.includes(TEST_KEY),'Key absent from all IndexedDB stores');
    await settings(b); await field(b,'OpenAI API key',''); await saveConnection(b); await home(b); const count=mocks.requests.length;
    await text(b,'Connect a provider before extraction.');
    await drop(b,'missing-key.png',undefined,{expectProcessed:false});
    await text(b,'key in Settings first');
    await text(b,'Waiting for extraction'); await text(b,'missing-key.png');
    assert.equal(await buttonDisabled(b,'Start extraction'),true);
    assert.equal(mocks.requests.length,count,'Missing key sends no request');
    assert.ok(!(await batches(b)).some(v=>v.source_files[0].filename==='missing-key.png'),'Missing configuration creates no failed batch');
    await click(b,'Open settings','a'); await text(b,'Save extraction settings');
    await field(b,'OpenAI API key',TEST_KEY); await saveConnection(b);
    await click(b,'Return to upload','a'); await text(b,'missing-key.png');
    assert.ok(mocks.requests.slice(count).every(r => ['OPTIONS','GET'].includes(r.method) && new URL(r.url).pathname === '/v1/models' && !r.body),'Only model discovery is allowed before confirming extraction');
    await click(b,'Start extraction'); await text(b,'INV-E2E-001');
    assert.ok((await batches(b)).some(v=>v.source_files[0].filename==='missing-key.png'),'Pending file processed after confirmation');
    // Exercise the second provider's HTTP failure without spending or synthetic successful data.
    await settings(b); await radio(b,'AI provider','openrouter'); await field(b,'OpenRouter API key','sk-e2e-openrouter-not-real'); await saveConnection(b); mocks.setVariant('rate-limit'); await home(b); await drop(b,'rate-limited.png'); await text(b,'E2E rate limit');
    assert.ok(mocks.requests.some(r=>r.method==='POST'&&new URL(r.url).hostname==='openrouter.ai'));
    assert.equal((await batches(b)).find(v=>v.source_files[0].filename==='rate-limited.png').batch.status,'failed');
  } },
  { name: 'evaluation', async run({b,mocks}) {
    await settings(b); await radio(b,'AI provider','openai'); await field(b,'OpenAI API key',TEST_KEY); await saveConnection(b);
    await route(b,'#/evaluation','Evaluation');
    await b.wait(`[...document.querySelectorAll('button')].some(x=>/Start run \\(\\d+ cases\\)/.test(x.textContent)&&!x.disabled)`,'start button ready');
    await field(b,'Only the first N cases','2'); await click(b,'Start run (2 cases)');
    await b.wait(`document.body.innerText.includes('Field accuracy')&&document.body.innerText.includes('complete')`,'run complete');
    const runs=await b.eval(`(async()=>await new Promise((res,rej)=>{const r=indexedDB.open('idp-studio');r.onerror=()=>rej(r.error);r.onsuccess=()=>{const q=r.result.transaction('evalRuns').objectStore('evalRuns').getAll();q.onsuccess=()=>{r.result.close();res(q.result)}}}))()`);
    assert.equal(runs.length,1); const run=runs[0];
    assert.equal(run.status,'complete'); assert.equal(run.results.length,2); assert.deepEqual(run.testset.id,'idp-synth'); assert.equal(run.testset.version,1);
    assert.equal(run.model.provider,'openai'); assert.ok(run.results.every(r=>r.usage.requests>=1&&r.usage.input>0),'tokens are recorded for every case');
    assert.ok(mocks.requests.some(r=>r.method==='POST'&&new URL(r.url).hostname==='api.openai.com'));
    assert.ok(!JSON.stringify(run).includes(TEST_KEY),'the key never reaches the stored run');
    await text(b,'Scores by tag'); await text(b,'Documents found'); await text(b,'Export Excel'); await text(b,'Export HTML'); await text(b,'Export CSV');
    await reload(b); await route(b,'#/evaluation','Evaluation'); await text(b,'openai · ');
    await click(b,'Delete'); await text(b,'No runs yet.');
  } },
  { name: 'evaluation-leaderboard', async run({b}) {
    await settings(b); await radio(b,'AI provider','openai'); await field(b,'OpenAI API key',TEST_KEY); await saveConnection(b);
    await route(b,'#/evaluation','Evaluation');
    await b.wait(`[...document.querySelectorAll('button')].some(x=>/Start run \\(\\d+ cases\\)/.test(x.textContent)&&!x.disabled)`,'start button ready');
    await field(b,'Only the first N cases','1');
    // The model is chosen on this page, not in Settings; a provider without a saved key cannot be started.
    await b.eval(`(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='anthropic'));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'anthropic');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await text(b,'No anthropic key is saved');
    assert.equal(await b.eval(`[...document.querySelectorAll('button')].find(x=>/Start run/.test(x.textContent)).disabled`),true);
    await b.eval(`(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='anthropic'));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'openai');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await field(b,'Model','gpt-6-luna'); await click(b,'Start run (1 cases)');
    await b.wait(`document.body.innerText.includes('complete')`,'first run complete');
    await field(b,'Model','gpt-other'); await click(b,'Start run (1 cases)');
    await b.wait(`(document.body.innerText.match(/complete/g)||[]).length>=2`,'second run complete');
    await text(b,'Model comparison'); await text(b,'openai · gpt-6-luna'); await text(b,'openai · gpt-other'); await text(b,'★');
    await text(b,'$0.00'); // gpt-6-luna has a built-in price recorded with the run (mock tokens are tiny), so a dollar cost is shown; gpt-other has none and shows a dash
  } },
  { name: 'evaluation-own-documents', async run({b,mocks}) {
    await settings(b); await radio(b,'AI provider','openai'); await field(b,'OpenAI API key',TEST_KEY); await saveConnection(b);
    await home(b); await drop(b,'mine.png'); await text(b,'INV-E2E-001');
    await route(b,'#/evaluation','Evaluation'); await text(b,'My documents');
    // Not approved yet: the document is listed but cannot be picked, and the page says why.
    await text(b,'not approved');
    assert.equal(await b.eval(`[...document.querySelectorAll('label')].find(l=>l.textContent.includes('mine.png')).querySelector('input').disabled`), true);
    await b.eval(`location.hash='#/documents'`); await text(b,'mine.png'); await b.eval(`[...document.querySelectorAll('a,button,tr')].find(e=>e.textContent.includes('mine.png')).click()`);
    await click(b,'Approve'); await text(b,'Approved');
    await route(b,'#/evaluation','Evaluation');
    await b.eval(`[...document.querySelectorAll('label')].find(l=>l.textContent.includes('mine.png')).querySelector('input').click()`);
    await click(b,'Create test set (1)'); await text(b,'with 1 document');
    await b.eval(`(()=>{const s=[...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.textContent.includes('(mine)')));const o=[...s.options].find(o=>o.textContent.includes('(mine)'));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,o.value);s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await b.wait(`[...document.querySelectorAll('button')].some(x=>/Start run \\(1 cases\\)/.test(x.textContent)&&!x.disabled)`,'start enabled for the private set');
    await click(b,'Start run (1 cases)');
    await b.wait(`[...document.querySelectorAll('td,span')].some(e=>e.textContent==='complete')`,'private run complete');
    const runs=await b.eval(`(async()=>await new Promise((res,rej)=>{const r=indexedDB.open('idp-studio');r.onerror=()=>rej(r.error);r.onsuccess=()=>{const q=r.result.transaction('evalRuns').objectStore('evalRuns').getAll();q.onsuccess=()=>{r.result.close();res(q.result)}}}))()`);
    assert.equal(runs.length,1); assert.ok(runs[0].testset.id.startsWith('mine_')); assert.equal(runs[0].results[0].status,'done'); assert.equal(runs[0].results[0].matched,1);
    const t=runs[0].results[0].docs[0].score; assert.equal(t.fields.ok,t.fields.total,'the approved values score the same model output as perfect');
  } },
  { name: 'network-failure-retry', async run({b,mocks}) {
    mocks.setVariant('network-error');
    await drop(b,'IMG_0454.png',undefined,{expectProcessed:false});
    await b.wait('location.hash.startsWith("#/doc/")','workspace route'); await text(b,'Could not reach the AI service');
    const page=await b.eval('document.body.innerText'); assert.ok(!page.includes('Page limit'),'no misleading page-limit message'); assert.ok(!page.includes('Upload the original again'),'no re-upload instruction');
    const failed=(await batches(b)).find(v=>v.source_files[0].filename==='IMG_0454.png'); assert.equal(failed.batch.status,'failed'); assert.ok(!failed.issues.some(i=>i.rule_code==='PAGE_LIMIT_EXCEEDED'));
    mocks.setVariant('valid'); await click(b,'Retry extraction'); await text(b,'INV-E2E-001');
    const ok=(await batches(b)).find(v=>v.source_files[0].filename==='IMG_0454.png'); assert.equal(ok.batch.status==='failed',false); assert.equal(ok.batch.batch_id,failed.batch.batch_id);
    assert.equal((await batches(b)).filter(v=>v.source_files[0].filename==='IMG_0454.png').length,1,'retry reuses the stored original, no duplicate');
  } },
  { name: 'page-limit', async run({b}) {
    await settings(b); await click(b, 'Extraction options'); await field(b,'Maximum pages per extraction','12'); await saveConnection(b); await home(b);
    await drop(b,'limited.pdf',makePDF(25).toString('base64'));
    const batch=(await batches(b)).find(v=>v.source_files[0].filename==='limited.pdf');
    checkEnvelope(batch);
    assert.equal(batch.pages.filter(p=>p.status==='classified').length,12);
    assert.equal(await b.eval(`(()=>{const strip=document.querySelector('.ds-page-strip'); const buttons=[...strip.querySelectorAll('button')]; return strip.scrollWidth>strip.clientWidth && buttons.every(button=>Math.abs(button.getBoundingClientRect().top-buttons[0].getBoundingClientRect().top)<1)})()`),true,'Page thumbnails stay on one horizontal strip');
    assert.deepEqual(batch.pages.filter(p=>p.status==='pending').map(p=>p.page_number),Array.from({length:13},(_,i)=>i+13));
    assert.ok(batch.issues.some(i=>i.rule_code==='PAGE_LIMIT_EXCEEDED'&&i.severity==='blocking'&&i.status==='open'));
    assert.equal(await buttonDisabled(b,'Approve'),true);
    await click(b,'JSON'); assert.equal(await buttonDisabled(b,'Download JSON'),true);
    await settings(b); await click(b, 'Extraction options'); await field(b,'Maximum pages per extraction','25'); await saveConnection(b);
    await route(b,`#/doc/${batch.batch.batch_id}`,'limited.pdf'); await click(b,'Retry extraction');
    const next=await until(async()=>{const v=(await batches(b)).find(x=>x.batch.batch_id===batch.batch.batch_id);return v&&v.pages.filter(p=>p.status==='classified').length===25&&v;},'retry completed',120000);
    assert.equal(next.pages.filter(p=>p.status==='classified').length,25);
    assert.ok(!next.issues.some(i=>i.rule_code==='PAGE_LIMIT_EXCEEDED'&&i.status==='open'));
  } },
  { name: 'windowed-multi-doc', async run({b,mocks}) {
    mocks.setVariant('windowed');
    await drop(b,'multi.pdf',makePDF(30).toString('base64'));
    let batch=(await batches(b)).find(v=>v.source_files[0].filename==='multi.pdf');
    checkEnvelope(batch);
    assert.equal(batch.documents.length,5);
    assert.deepEqual(batch.pages.filter(p=>p.status==='error').map(p=>p.page_number),[16,17,18,19,20]);
    assert.ok(batch.issues.some(i=>i.rule_code==='BOUNDARY_UNCERTAIN'&&i.status==='open'));
    const before=posts(mocks).length;
    const extracted=mocks.extractionPages.length;
    await reload(b); await text(b,'multi.pdf'); await click(b,'Retry extraction');
    const id=batch.batch.batch_id;
    batch=await until(async()=>{const v=(await batches(b)).find(x=>x.batch.batch_id===id);return v&&v.pages.every(p=>p.status==='classified')&&v;},'segment retry completed',120000);
    checkEnvelope(batch);
    assert.equal(batch.documents.length,6);
    assert.deepEqual(batch.documents.flatMap(d=>d.page_refs.map(p=>p.page_number)),Array.from({length:30},(_,i)=>i+1));
    assert.ok(batch.pages.every(p=>p.status==='classified'));
    assert.equal(posts(mocks).length-before,1,'Only the failed document is retried, as one chunk');
    assert.deepEqual(mocks.extractionPages.slice(extracted),[16]);
    assert.deepEqual([...new Set(batch.evidence.flatMap(e=>e.sources.map(s=>s.page_number)))],[1,6,11,16,21,26]);
    const uncertain=batch.documents.find(d=>d.boundary_status==='needs_review');
    assert.ok(uncertain);
    await route(b,`#/doc/${batch.batch.batch_id}/${uncertain.transaction_ids[0]}`,'multi.pdf');
    assert.equal(await buttonDisabled(b,'Approve'),true);
    await click(b,'JSON'); assert.equal(await buttonDisabled(b,'Download JSON'),true);
    await route(b,`#/doc/${batch.batch.batch_id}/${batch.transactions[0].transaction_id}`,'multi.pdf');
    await b.wait(`[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Approve'&&!e.disabled)`,'unaffected document approval');
    await click(b,'Approve'); await text(b,'Approved · Ready for export'); await click(b,'JSON');
    assert.equal(await buttonDisabled(b,'Download JSON'),false,'Boundary blocker belongs only to the uncertain document');
  } },
  { name: 'six-page-document', async run({b,mocks}) {
    mocks.setVariant('six-page');
    await drop(b,'six-pages.pdf',makePDF(6).toString('base64'));
    const batch=(await batches(b)).find(v=>v.source_files[0].filename==='six-pages.pdf');
    checkEnvelope(batch);
    assert.equal(batch.documents.length,1);
    assert.deepEqual(batch.documents[0].page_refs.map(p=>p.page_number),[1,2,3,4,5,6]);
    assert.equal(batch.transactions[0].data.reference,'SIX-PAGES');
    assert.deepEqual(batch.transactions[0].data.line_items.map(row=>row.description),['Pages 1-2']);
    assert.deepEqual(mocks.extractionPages,[1]);
    assert.equal(posts(mocks).length,2,'One segmentation window and one extraction request');
    await mocks.assertSafe();
  } },
  { name: 'migration', beforeLoad: true, async run({b,url}) {
    // A same-origin empty resource allows seeding BEFORE any application JavaScript executes.
    await b.navigate(new URL('manifest.webmanifest',url).href);
    const output=invoice(); const extraction=Object.fromEntries(output.fields.map(f=>[f.key,f.value])); extraction.line_items=output.line_items;
    await b.eval(`(async()=>{const c=document.createElement('canvas');c.width=200;c.height=200;const blob=await new Promise(r=>c.toBlob(r,'image/png'));await new Promise((resolve,reject)=>{const r=indexedDB.open('idp-studio',1);r.onupgradeneeded=()=>{r.result.createObjectStore('documents',{keyPath:'id'});r.result.createObjectStore('files')};r.onerror=()=>reject(r.error);r.onsuccess=()=>{const d=r.result;const t=d.transaction(['documents','files'],'readwrite');t.objectStore('documents').put({id:'old-e2e',name:'legacy.png',mime:'image/png',size:blob.size,createdAt:1792972800000,pageCount:1,envelope:{schema_version:'1.0',document_id:'old-e2e',document_type:'purchase_invoice',status:'ready',extraction:${js(extraction)},evidence:{},validation:{schema_valid:true,totals_match:true,missing_required:[],low_confidence:[],standards_issues:[],needs_review:false},model:null,audit:[]}});t.objectStore('files').put(blob,'old-e2e');t.oncomplete=()=>{d.close();resolve()};t.onerror=()=>reject(t.error)}})})()`);
    await b.navigate(url); await text(b,'legacy.png'); let rows=await batches(b); assert.equal(rows.length,1); assert.equal(rows[0].batch.batch_id,'legacy_old-e2e');
    await reload(b); await text(b,'legacy.png'); rows=await batches(b); assert.equal(rows.length,1);
    assert.deepEqual(await b.eval(`new Promise((resolve,reject)=>{const r=indexedDB.open('idp-studio');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const d=r.result;const t=d.transaction(['documents','files'],'readonly');const a=t.objectStore('documents').get('old-e2e'),f=t.objectStore('files').get('old-e2e');t.oncomplete=()=>{d.close();resolve([!!a.result, f.result instanceof Blob])}}})`),[true,true]);
  } },
  { name: 'theme-sidebar', async run({b}) {
    assert.equal(await b.eval('document.documentElement.dataset.theme'),'light'); await settings(b); await click(b,'Display');
    assert.equal(await b.eval(`['Theme','Default sidebar layout'].every(t=>[...document.querySelectorAll('.settings-appearance h3')].some(e=>e.textContent===t))`),true,'Appearance group headings');
    assert.equal(await b.eval(`document.querySelector('#theme-help').textContent.includes('immediately') && document.querySelector('#sidebar-help').textContent.includes('next app load')`),true,'Appearance timing descriptions');
    await radio(b,'Sidebar default','collapsed');
    assert.equal(await b.eval(`!!document.querySelector('aside:not(.ds-collapsed)') && localStorage.getItem('idp-studio.sidebar')==='collapsed'`),true,'Sidebar preference does not change current layout');
    await reload(b); await b.wait(`!!document.querySelector('aside.ds-collapsed')`,'Sidebar preference applies on reload');
    await click(b,'Display'); await radio(b,'Sidebar default','expanded'); await reload(b); await b.wait(`!!document.querySelector('aside:not(.ds-collapsed)')`,'Expanded preference applies on reload');
    await click(b,'Display'); await radio(b,'Theme','dark'); await b.wait('document.documentElement.dataset.theme==="dark"','dark theme'); await reload(b); assert.equal(await b.eval('document.documentElement.dataset.theme'),'dark');
    await click(b,'Display'); await radio(b,'Theme','system'); for(const value of ['light','dark','light']) { await b.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value}]}); await b.wait(`document.documentElement.dataset.theme===${js(value)}`,'system theme '+value); }
    await click(b,'Collapse sidebar'); await reload(b); assert.equal(await b.eval('!!document.querySelector("aside.ds-collapsed")'),true);
    await b.eval(`document.querySelector('aside nav a[aria-label="Home"]').focus()`); await b.wait(`!![...document.querySelectorAll('[role="tooltip"]')].find(e=>e.textContent==='Home')`,'rail focus tooltip');
    await b.eval(`document.querySelector('aside nav a[aria-label="Home"]').blur()`);
    await b.wait(`![...document.querySelectorAll('[role="tooltip"]')].some(e=>e.textContent==='Home')`,'rail focus tooltip dismissed');
    const point=await b.eval(`(()=>{const r=document.querySelector('aside nav a[aria-label="Home"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await b.wait(`!![...document.querySelectorAll('[role="tooltip"]')].find(e=>e.textContent==='Home')`,'rail hover tooltip');
  } },
  { name: 'sidebar-layout', async run({b}) {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await b.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      if (width < 760) {
        await b.wait(`!!document.querySelector('[aria-label="Toggle navigation"]')`,'mobile menu');
        await click(b,'Toggle navigation');
        await b.wait('!!document.querySelector("aside[role=dialog]")','mobile drawer');
        assert.equal(await b.eval(`(()=>{const s=document.querySelector('aside');return s.getBoundingClientRect().right<=innerWidth && [...s.querySelectorAll('nav a')].every(a=>a.getBoundingClientRect().width>=40)})()`),true,`Drawer at ${width}`);
        await click(b,'Close navigation');
      } else {
        await b.wait(`!!document.querySelector('[aria-label="Collapse sidebar"]')`,'desktop sidebar');
        const expandedY=await b.eval(`document.querySelector('.ds-sidebar-header button').getBoundingClientRect().y`);
        await click(b,'Collapse sidebar');
        assert.equal(await b.eval(`(()=>{const s=document.querySelector('aside'),h=s.querySelector('.ds-sidebar-header'),n=s.querySelector('nav'),a=n.querySelector('a'),r=s.getBoundingClientRect(),i=a.querySelector('svg').getBoundingClientRect();return r.width>=64 && r.width<=72 && n.getBoundingClientRect().top-h.getBoundingClientRect().bottom>=8 && Math.abs((i.left+i.right)/2-(r.left+r.right)/2)<2 && !!s.querySelector('footer button[aria-label^="Check for updates · Version "]') && document.documentElement.scrollWidth<=innerWidth})()`),true,`Collapsed alignment at ${width}`);
        assert.equal(await b.eval(`document.querySelector('.ds-sidebar-header button').getBoundingClientRect().y`),expandedY,'Toggle position stays stable');
        await b.eval(`document.querySelector('footer button[aria-label^="Check for updates · Version "]').focus()`);
        await b.wait(`!!document.querySelector('footer [role="tooltip"]')`,'version focus tooltip');
        await click(b,'Expand sidebar');
      }
    }
  } },
  { name: 'mobile', profile: 'phone', async run({b}) {
    await drop(b); const hash=await b.eval('location.hash');
    for(const [hashValue,heading] of [['#/','Workspace'],['#/documents','Documents'],['#/review','Review Queue'],[hash,'invoice.png'],['#/settings','Settings'],['#/design','Design system']]) { await route(b,hashValue,heading); await settled(b); await overflow(b); }
    await home(b); await click(b,'Toggle navigation'); await b.wait('!!document.querySelector("aside[role=dialog]")','drawer open');
    await b.eval(`(()=>{const d=document.querySelector('aside[role=dialog]');const e=[...d.querySelectorAll('button:not(:disabled),a[href],[tabindex="0"]')];e.at(-1).focus()})()`); await key(b,'Tab');
    assert.equal(await b.eval(`document.activeElement===document.querySelector('aside[role="dialog"] button')`),true,'Tab wraps to first drawer control'); await key(b,'Tab',8);
    assert.equal(await b.eval(`document.activeElement===[...document.querySelectorAll('aside[role="dialog"] button:not(:disabled),aside[role="dialog"] a[href],aside[role="dialog"] [tabindex="0"]')].at(-1)`),true,'Shift Tab wraps');
    await key(b,'Escape'); await b.wait('!document.querySelector("aside[role=dialog]")','drawer closed'); assert.equal(await b.eval('document.activeElement?.getAttribute("aria-label")'),'Toggle navigation');
  } },
  { name: 'offline', async run({b,mocks}) {
    await drop(b,'stored.png'); const hash=await b.eval('location.hash'); await pwa(b); await reload(b); await home(b);
    await b.wait('!!navigator.serviceWorker.controller','controlled page'); await b.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await reload(b); await text(b,'Workspace'); await text(b,'Offline'); await route(b,hash,'stored.png'); await text(b,'INV-E2E-001'); await home(b);
    const before=mocks.requests.length; const batchCount=(await batches(b)).length;
    await drop(b,'offline.png',undefined,{expectProcessed:false});
    await b.wait(`/offline|no internet|network unavailable/i.test(document.querySelector('main').innerText)`,'offline upload explanation');
    assert.equal(mocks.requests.length,before,'Offline upload must not contact provider');
    assert.equal((await batches(b)).length,batchCount,'Offline upload must not create a batch');
    await b.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:0,uploadThroughput:0});
    await text(b,'Online'); await drop(b,'offline.png'); await text(b,'INV-E2E-001');
    const recovered=await batches(b);
    assert.equal(recovered.length,batchCount+1,'Online upload creates one batch');
    await home(b);
    await b.wait(`![...document.querySelectorAll('main .ds-notice, main [role="alert"]')].some(e=>/offline|no internet|network unavailable/i.test(e.innerText))`,'offline Notice cleared');
  } },
  { name: 'sw-update', async run({b,server,buildApp,buildB}) {
    await pwa(b); await reload(b); await b.wait('!!navigator.serviceWorker.controller','controlled build A'); await text(b,'Build e2e-1');
    await buildApp('e2e-2',buildB); server.setRoot(buildB); const initial=b.navigations;
    await b.eval('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)'); await text(b,'A newer version is available'); assert.equal(b.navigations,initial,'No automatic update reload'); await text(b,'Build e2e-1');
    await text(b,'A newer version is available · v0.');
    await b.wait('document.querySelector("aside footer button").innerText.includes("Update now · v")','sidebar update version');
    const promptQuietUntil=Date.now()+3000;
    await until(()=>{assert.equal(b.navigations,initial,'No automatic update reload while prompt waits');return Date.now()>=promptQuietUntil},'update prompt navigation stability',6000);
    await b.send('Page.addScriptToEvaluateOnNewDocument',{source:`sessionStorage.setItem('e2eReloads',String(Number(sessionStorage.getItem('e2eReloads')||0)+1))`});
    await b.eval(`(()=>{const o=new MutationObserver(()=>{const loader=[...document.querySelectorAll('[role="status"]')].find(e=>e.textContent.includes('Updating IDP Studio'));const modal=loader?.closest('.update-loader[aria-modal=true]');if(modal&&modal.offsetWidth>=innerWidth&&modal.offsetHeight>=innerHeight&&modal.querySelector('.update-placeholder')&&getComputedStyle(loader).visibility!=='hidden')sessionStorage.setItem('e2eOverlay','seen')});o.observe(document.body,{subtree:true,childList:true,characterData:true})})()`);
    await b.eval('document.querySelector("aside footer button").click()'); await text(b,'Build e2e-2'); assert.equal(await b.eval('sessionStorage.getItem("e2eOverlay")'),'seen','Updating loader observed before navigation');
    await b.wait('navigator.serviceWorker.getRegistration().then(r=>!!r?.active&&!r.waiting&&!r.installing)','updated worker settled'); await settled(b);
    const quietUntil=Date.now()+2000;
    await until(()=>{assert.equal(b.navigations-initial,1,'No update reload loop');return Date.now()>=quietUntil},'post-update navigation stability',5000);
    assert.equal(b.navigations-initial,1,'Exactly one navigation'); assert.equal(await b.eval('sessionStorage.getItem("e2eReloads")'),'1'); assert.equal(await b.eval('document.body.innerText.includes("A newer version is available")'),false);
  } },
  { name: 'settings-updates', async run({b,server,buildApp,buildB}) {
    await pwa(b); await reload(b); await b.wait('!!navigator.serviceWorker.controller','controlled build A'); await settings(b);
    await b.eval('document.querySelector("aside footer button").click()');
    await text(b,'Up to date · Check again');
    await click(b,'Data & app'); await text(b,'Version 0.'); await text(b,'Build e2e-1'); await click(b,'Check for updates');
    await b.wait(`document.querySelector('[data-update-phase]')?.dataset.updatePhase==='ready'&&document.querySelector('[data-update-phase]').innerText.includes('latest version')`,'up-to-date status after check');
    assert.equal(await b.eval(`[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Update now')`),false,'No Update now when already current');
    await buildApp('e2e-2',buildB); server.setRoot(buildB); const initial=b.navigations;
    await click(b,'Check for updates');
    await b.wait(`document.querySelector('[data-update-phase]')?.dataset.updatePhase==='available'`,'update found by manual check');
    assert.equal(b.navigations,initial,'Check must not reload'); assert.equal(await b.eval(`document.querySelectorAll('main button').length>0&&[...document.querySelectorAll('main button')].some(e=>e.textContent.trim()==='Update now')`),true,'Update now inside Settings');
    await b.eval(`[...document.querySelectorAll('main button')].find(e=>e.textContent.trim()==='Update now').click()`);
    await text(b,'Build e2e-2'); await b.wait('navigator.serviceWorker.getRegistration().then(r=>!!r?.active&&!r.waiting&&!r.installing)','updated worker settled');
    assert.equal(b.navigations-initial,1,'Exactly one navigation');
  } },
  ...['desktop', 'phone'].map(profile => ({ name: profile === 'desktop' ? 'top-bar-scroll' : 'top-bar-scroll-mobile', profile, async run({b}) {
    await route(b, '#/design', 'Design system');
    await b.eval('document.activeElement?.blur();window.scrollTo(0,0)');
    await b.wait('window.scrollY===0', 'page starts at top');
    assert.equal(await b.eval('!!document.querySelector(\'[aria-label="Scroll to top"]\')'), false);
    const pinned = `getComputedStyle(document.querySelector('.ds-topbar')).transform==='none'&&Math.abs(document.querySelector('.ds-topbar').getBoundingClientRect().top)<=1`;
    await b.eval('window.scrollTo(0,window.innerHeight+300)');
    await b.wait(`window.scrollY>window.innerHeight&&${pinned}`, 'topbar stays pinned on downward scroll');
    if (profile === 'desktop') await b.wait(`Math.abs(document.querySelector('.ds-sidebar').getBoundingClientRect().top - document.querySelector('.ds-topbar').getBoundingClientRect().bottom) <= 1 && document.querySelector('.ds-sidebar').getBoundingClientRect().bottom >= innerHeight - 1`, 'sidebar fills viewport below pinned header');
    if (profile === 'desktop') {
      await b.eval(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);
      await b.wait(`document.querySelector('.ds-sidebar.ds-collapsed') && Math.abs(document.querySelector('.ds-sidebar').getBoundingClientRect().top - document.querySelector('.ds-topbar').getBoundingClientRect().bottom) <= 1 && document.querySelector('.ds-sidebar').getBoundingClientRect().bottom >= innerHeight - 1`, 'collapsed sidebar fills viewport below pinned header');
    }
    await b.wait('!!document.querySelector(\'[aria-label="Scroll to top"]\')', 'scroll-to-top is available');
    await b.eval(`[...document.querySelectorAll('button')].find(e=>e.textContent==='Show toast').click()`);
    await b.wait(`document.querySelector('.ds-scroll-top').getBoundingClientRect().bottom<document.querySelector('.ds-toast').getBoundingClientRect().top`, 'scroll-to-top clears the toast');
    await b.eval(`document.querySelector('[aria-label="Dismiss notification"]').click()`);
    await b.eval('window.scrollBy(0,-80)');
    await b.wait(`getComputedStyle(document.querySelector('.ds-topbar')).transform==='none'`, 'topbar reveals after upward scrolling');
    if (profile === 'desktop') await b.wait(`Math.abs(document.querySelector('.ds-sidebar').getBoundingClientRect().top - document.querySelector('.ds-topbar').getBoundingClientRect().bottom) <= 1`, 'sidebar sits below visible header');
    await b.eval('window.scrollTo(0,32)');
    await b.wait(`getComputedStyle(document.querySelector('.ds-topbar')).transform==='none'`, 'near-top header remains visible');
    await b.eval('window.scrollTo(0,window.innerHeight+300)');
    await b.wait('!!document.querySelector(\'[aria-label="Scroll to top"]\')', 'scroll-to-top returns');
    await b.eval('document.querySelector(\'[aria-label="Scroll to top"]\').click()');
    await b.wait('window.scrollY===0&&!document.querySelector(\'[aria-label="Scroll to top"]\')', 'scroll-to-top returns to top');
    await b.wait(`getComputedStyle(document.querySelector('.ds-topbar')).transform==='none'`, 'header visible at top');
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await b.wait(`getComputedStyle(document.querySelector('.ds-topbar')).transitionDuration==='0s'`, 'reduced motion disables header transition');
    await b.eval('window.scrollTo(0,window.innerHeight+300)');
    await b.wait(`window.scrollY>window.innerHeight&&${pinned} && !!document.querySelector('.ds-scroll-top')`, 'reduced-motion scroll keeps header pinned and shows shortcut');
    await b.eval('document.querySelector(\'[aria-label="Scroll to top"]\').click()');
    assert.equal(await b.eval('window.scrollY'), 0, 'Reduced-motion scroll-to-top is immediate');
  } })),
  { name: 'top-bar-boundaries', profile: 'phone', async run({b}) {
    await route(b, '#/design', 'Design system');
    await b.eval(`document.querySelector('[aria-label="Toggle navigation"]').focus(); document.querySelector('[aria-label="Toggle navigation"]').click()`);
    await b.wait(`document.querySelector('aside[role="dialog"]') && document.activeElement?.getAttribute('aria-label')==='Close navigation'`, 'drawer opens and takes focus');
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
    await b.wait(`!document.querySelector('aside[role="dialog"]') && document.body.style.overflow!=='hidden'`, 'desktop releases drawer lock');
    await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await b.wait(`document.querySelector('[aria-label="Toggle navigation"]')?.getAttribute('aria-expanded')==='false' && document.querySelector('aside').hidden`, 'drawer stays closed on return to phone');
    await b.eval(`document.querySelector('[aria-label="Toggle navigation"]').focus(); document.querySelector('[aria-label="Toggle navigation"]').click()`);
    await b.wait(`!!document.querySelector('aside[role="dialog"]')`, 'drawer reopens');
    await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await b.wait(`document.activeElement?.getAttribute('aria-label')==='Toggle navigation' && document.querySelector('aside').hidden`, 'Escape restores trigger focus');
    for (const label of ['Open dialog', 'Actions', 'More actions']) {
      await b.eval(`document.activeElement?.blur();window.scrollTo(0,0)`);
      await b.wait('window.scrollY===0', 'start at top');
      await b.eval(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      await b.eval(`window.scrollTo(0,window.innerHeight+300)`);
      await b.wait(`window.scrollY>window.innerHeight && document.querySelector('.ds-topbar').getBoundingClientRect().top===0`, `header stays pinned before ${label}`);
      await b.eval(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${js(label)}).click()`);
      await b.wait(`!!document.querySelector('[role="dialog"], [role="menu"]') && getComputedStyle(document.querySelector('.ds-topbar')).transform==='none'`, `${label} reveals header`);
      await b.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      if (label !== 'Open dialog') await b.eval(`document.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await b.wait(`!document.querySelector('[role="dialog"], [role="menu"]')`, `${label} closes`);
      await b.eval(`document.activeElement?.blur();window.scrollTo(0,0)`);
      await b.wait('window.scrollY===0', 'reset scroll');
    }
  } },
  { name: 'unknown-route-update', async run({b,server,buildApp,buildB}) {
    await pwa(b); await reload(b); await b.wait('!!navigator.serviceWorker.controller', 'controlled build A');
    await route(b, '#/missing', 'Page not found');
    await b.wait('navigator.serviceWorker.getRegistration().then(r=>!r.waiting&&!r.installing)', 'no update for current build');
    assert.equal(await b.eval('!![...document.querySelectorAll("button")].find(e=>e.textContent==="Update now")'), false);
    await click(b, 'Go to Home'); await text(b, 'Turn invoices into data');
    await buildApp('e2e-2', buildB); server.setRoot(buildB);
    const initial = b.navigations;
    await route(b, '#/missing-again', 'Page not found');
    await text(b, 'A newer version is available');
    assert.equal(b.navigations, initial, 'Unknown route does not activate the waiting worker');
    await click(b, 'Update now'); await text(b, 'Build e2e-2');
    await b.wait('navigator.serviceWorker.getRegistration().then(r=>!r.waiting&&!r.installing)', 'new worker settled');
    assert.equal(b.navigations - initial, 1, 'Exactly one update navigation');
    await text(b, 'Page not found'); await click(b, 'Documents');
    await b.wait('location.hash==="#/documents"&&document.querySelector("main h1")?.textContent==="Documents"', 'Documents recovery route');
  } },
  { name: 'install-integrity', async run({b,server,buildApp,buildB}) {
    await pwa(b); await reload(b); await b.wait('!!navigator.serviceWorker.controller', 'controlled build A');
    const originalCaches = await b.eval('caches.keys()');
    await buildApp('e2e-2', buildB);
    await writeFile(join(buildB, 'build-info.json'), JSON.stringify({ build: 'wrong-build' }));
    server.setRoot(buildB);
    await b.eval(`navigator.serviceWorker.getRegistration().then(async r=>{await r.update();window.integrityCandidate=r.installing;return true}).catch(()=>true)`);
    await b.wait('!window.integrityCandidate||window.integrityCandidate.state==="redundant"', 'mixed build rejected');
    assert.equal(await b.eval('navigator.serviceWorker.getRegistration().then(r=>!!r.waiting)'), false);
    assert.deepEqual(await b.eval('caches.keys()'), originalCaches, 'Only the failed candidate cache is removed');
    await reload(b); await text(b, 'Build e2e-1');
    assert.equal(await b.eval('document.body.innerText.includes("A newer version is available")'), false);
    await writeFile(join(buildB, 'build-info.json'), JSON.stringify({ build: 'e2e-2' }));
    await b.eval('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)');
    await text(b, 'A newer version is available');
    await text(b, 'Build e2e-1');
    const keys = await b.eval('caches.keys().then(names=>Promise.all(names.map(name=>caches.open(name).then(c=>c.keys().then(keys=>keys.map(k=>k.url))))))');
    assert.ok(keys.flat().every(url => !new URL(url).search), 'Canonical precache keys have no query');
  } },
  { name: 'search-docs', async run({b}) {
    await drop(b,'alpha.png'); await home(b); await drop(b,'zulu.png'); await home(b);
    for(const hash of ['#/','#/documents']) {
      await route(b,hash,hash==='#/'?'Workspace':'Documents'); await fill(b,'input[type="search"]','alpha'); await b.wait('document.querySelector("tbody")?.innerText.includes("alpha.png")&&!document.querySelector("tbody")?.innerText.includes("zulu.png")','filtered documents');
      await fill(b,'input[type="search"]',''); await b.wait('document.querySelector("tbody")?.innerText.includes("zulu.png")','cleared search');
    }
    await click(b,'File name'); assert.equal(await b.eval(`document.querySelector('th[aria-sort="ascending"]')?.textContent.trim()`),'File name ↑');
    assert.deepEqual(await b.eval(`[...document.querySelectorAll('tbody tr')].map(e=>e.querySelector('td').textContent)`),['alpha.png','zulu.png']);
    await click(b,'File name'); assert.equal(await b.eval(`document.querySelector('th[aria-sort="descending"]')?.textContent.trim()`),'File name ↓');
    assert.deepEqual(await b.eval(`[...document.querySelectorAll('tbody tr')].map(e=>e.querySelector('td').textContent)`),['zulu.png','alpha.png']);
    await click(b,'Actions for alpha.png'); await click(b,'Delete'); await text(b,'Delete upload?'); assert.equal((await batches(b)).length,2);
    await click(b,'Cancel'); assert.equal((await batches(b)).length,2); await click(b,'Actions for alpha.png'); await click(b,'Delete'); await b.wait('!!document.querySelector("[role=dialog]")','delete confirmation');
    await click(b,'Delete','[role="dialog"] button');
    await b.wait('!document.querySelector("[role=dialog]")','delete completed'); const left=await batches(b); assert.deepEqual(left.map(v=>v.source_files[0].filename),['zulu.png']); await text(b,'zulu.png');
  } },
];
export const liveScenarios = [{ name:'live-read-only', async run({b}) {
  await shell(b,true); await pwa(b);
  const manifest=await b.eval(`fetch(document.querySelector('link[rel="manifest"]').href).then(r=>{if(!r.ok)throw new Error('Manifest fetch failed');return r.json()})`); assert.ok(manifest.name); assert.ok(manifest.start_url);
  for(const profile of ['phone','tablet','desktop']) { await setProfile(b,profile); await settled(b); await overflow(b); }
  await route(b,'#/design','Design system'); await b.wait('document.querySelector("main").innerText.includes("Buttons")','design component sheet'); for(const profile of ['phone','desktop']) { await setProfile(b,profile); await settled(b); await overflow(b); }
} }];
