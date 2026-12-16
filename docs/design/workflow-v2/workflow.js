'use strict';
const $ = (s) => document.querySelector(s);
const app = $('#app'),
  dialog = $('#dialog'),
  picker = $('#picker');
const plusIcons = {
  chart: '<path d="M3 3v18h18M8 16v-4m5 4V6m5 10V9"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  moon: '<path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
  rail: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 4v16"/>',
};
const icon = (k) =>
  k
    ? `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k] || plusIcons[k]}</svg>`
    : '';
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const btn = (action, text, cls = '', symbol = '', after = '') =>
  `<button class="${cls}" data-action="${action}">${icon(symbol)}${text}${icon(after)}</button>`;
const tool = (action, label, symbol, cls = '') =>
  `<button class="icon ${cls}" title="${label}" aria-label="${label}" data-action="${action}">${icon(symbol)}</button>`;
let en = false,
  dark = false,
  mini = false,
  route = '',
  pending = '',
  edit = null,
  toastTimer,
  file = null,
  url = '',
  provider = '',
  mode = 'auto',
  budget = '1.00',
  suite = false,
  simulated = false;
const t = (zh, eng) => (en ? eng : zh);
const docTypes = () => [
  t('采购发票', 'Purchase invoice'),
  t('采购订单', 'Purchase order'),
  t('送货单', 'Delivery order'),
];
const files = ['INV-1048', 'PO-2084', 'DO-3092'];
const docIcons = ['invoice', 'purchase-order', 'delivery-order'];
const steps = () => [t('查看原件', 'Preview'), t('核对数据', 'Review'), t('导出', 'Export')];
const docs = files.map(() => ({ started: false, approved: false, rev: 1, downloaded: false }));
const fields = () => [
  [
    [
      'invoice_date',
      t('发票日期', 'Invoice date'),
      '26/10/2026',
      '2026-10-26',
      [78.9, 24.2, 15.5, 3.1],
      '26 Oct 2026',
    ],
    ['total_amount', t('总额', 'Total'), '120.00', '100.00', [73.8, 59.4, 20.4, 4.1], 'SGD 100.00'],
  ],
  [
    ['currency', t('币种', 'Currency'), 'S$', 'SGD', [87.6, 28.4, 7, 3]],
    ['unit_price', t('第 1 行单价', 'Row 1 unit price'), '4O.00', '40.00', [61.2, 43.9, 8, 3]],
  ],
  [
    ['customer_name', t('收货方', 'Recipient'), '', 'Rivermark Co.', [5.5, 23.2, 25, 3]],
    ['quantity', t('第 1 行数量', 'Row 1 quantity'), '2x', '2', [87.8, 43.9, 5, 3]],
  ],
];
docs.forEach((d, i) => (d.values = fields()[i].map((f) => f[2])));
const issue = (i) => fields()[i].findIndex((f, j) => docs[i].values[j] !== f[3]);
const id = () => Number(route.split('/')[1] || 0);
const section = () => route.split('/')[0];
const start = (i) => (docs[i].approved ? 'export/' + i : docs[i].started ? 'review/' + i : 'preview/' + i);
function toast(msg) {
  clearTimeout(toastTimer);
  $('#toast').textContent = msg;
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3000);
}
function nav() {
  const active = ['review', 'export', 'preview'].includes(section())
    ? 'samples'
    : section() === 'batch'
      ? 'bench'
      : section();
  const item = (key, k, label, info = '') =>
    `<button class="navbtn ${active === key ? 'active' : ''}" data-action="go:${key}" title="${label}" ${active === key ? 'aria-current="page"' : ''}>${icon(k)}<span>${label}</span>${info}</button>`;
  return `<div class="cap">${t('工作空间', 'Workspace')}</div>${item('home', 'home', t('首页', 'Home'))}${item('library', 'collection', t('我的文件', 'My files'), file ? '<span class="pill right">1</span>' : '')}${item('samples', 'document', t('示例练习', 'Samples'))}<div class="divider"></div><div class="cap">${t('开发工具', 'Developer')}</div>${item('bench', 'chart', t('基准测试', 'Benchmark'))}${item('setup', 'sliders', t('提取设置', 'Extraction'))}<div class="bottom"></div><div class="divider"></div>${item('prefs', 'settings', t('设置', 'Settings'))}${tool('mini', mini ? t('展开侧栏', 'Expand sidebar') : t('收起侧栏', 'Collapse sidebar'), 'rail', 'desktop')}`;
}
function shell(content) {
  document.documentElement.lang = en ? 'en' : 'zh-Hans';
  document.documentElement.className = (dark ? 'dark ' : '') + (mini ? 'mini' : '');
  document.title = 'IDP Studio · ' + t('交互原型', 'Interactive prototype');
  app.innerHTML = `<header>${tool('menu', t('菜单', 'Menu'), 'menu', 'mobile')}
 <button class="logo" data-action="go:home"><svg aria-hidden="true" viewBox="0 0 36 36"><rect width="34" height="34" x="1" y="1" rx="10" fill="#2458e7"/><path d="M10 10h11l5 5v11H10Z" fill="white"/><path d="M20 10v6h6" fill="#95bfff"/><path d="M14 19h8m-8 3h6" stroke="#2458e7" stroke-width="1.7"/></svg>IDP Studio</button>
 <span class="pill">${t('交互原型', 'Prototype')}</span><div class="right row tight">${btn('lang', en ? '中文' : 'EN', 'icon')}${tool('theme', dark ? t('浅色模式', 'Light mode') : t('深色模式', 'Dark mode'), dark ? 'sun' : 'moon')}</div></header>
 <aside>${nav()}</aside><main><div class="wrap">${content}</div></main>`;
}
const upload = () => btn('pick', t('选择自己的文件', 'Choose my file'), 'outline', 'upload');
const heading = (title, desc = '', action = '') =>
  `<div class="intro"><div class="grow"><h1 tabindex="-1">${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${action}</div>`;
function cards() {
  return `<div class="grid">${docs.map((d, i) => `<button data-action="go:${start(i)}" class="sample"><span class="tile tone${i}">${icon(docIcons[i])}</span><span class="grow"><b>${docTypes()[i]}</b><small>${d.approved ? t('已核准 · 导出', 'Approved · Export') : d.started ? t('继续核对', 'Resume review') : files[i] + '.pdf'}</small></span><span class="chev">${icon('chevron-right')}</span></button>`).join('')}</div>`;
}
function home() {
  return `<section class="hero"><div class="copy"><div class="eyebrow">${t('约 1 分钟 · 无需 API 密钥', '1 minute · No API key')}</div>
 <h1>${t('把单据变成可用的数据', 'Turn invoices into data')}</h1>
 <p>${t('核对示例发票的日期和金额，下载 JSON 或 CSV。', 'Check the date and total on a sample invoice, then download the data as JSON or CSV.')}</p>
 <div class="actions">${btn('go:' + start(0), docs[0].approved ? t('导出示例发票', 'Export sample') : docs[0].started ? t('继续核对发票', 'Resume invoice') : t('试用示例发票', 'Try an invoice'), 'primary', '', 'arrow')}${upload()}</div></div>
 <div class="art" aria-hidden="true"><div class="sheet"><img src="INV-1048.png" alt=""><div class="scan"></div></div>
 <div class="tag number">${icon('invoice')}<div><small>${t('发票号码', 'Invoice number')}</small><b>INV-1048</b></div></div>
 <div class="tag amount">${icon('check')}<div><small>${t('发票总额', 'Invoice total')}</small><b>SGD 100.00</b></div></div></div></section>
 ${file ? `<section class="section">${pendingFile()}</section>` : ''}
 <section class="section"><div class="between"><h2>${t('示例单据', 'Sample documents')}</h2><small>${t('仅在此标签页练习', 'Practice in this tab only')}</small></div>${cards()}</section>
 <section class="between banner"><div class="row">${icon('chart')}<div class="grow"><h3>${t('基准测试', 'Benchmark')}</h3><p>${t('比较两个模型在 100 份单据上的准确度、耗时和费用。', 'Compare accuracy, time and cost across 100 documents and two models.')}</p></div></div>${btn('go:bench', t('查看测试结果', 'View results'), 'link', '', 'arrow')}</section>`;
}
function samples() {
  return (
    heading(
      t('示例练习', 'Sample workspace'),
      t(
        '练习进度只保留到本页刷新，不会加入我的文件。',
        'Practice stays separate from My files until reload.',
      ),
    ) +
    `<div class="panel"><div class="between"><h2>${t('已核准', 'Approved')} ${docs.filter((d) => d.approved).length} / 3</h2>${btn('reset', t('重新练习', 'Restart samples'), 'link', 'refresh')}</div>${cards()}</div>`
  );
}
function viewer(i, box) {
  return `<div class="viewer"><div class="between"><b>${files[i]}.pdf</b><a class="btn link" href="../../../src/ui/demo/${files[i]}.pdf" download>${icon('download')}${t('原件', 'Original')}</a></div>
 <div class="page"><img src="${files[i]}.png" alt="${docTypes()[i]} ${files[i]}">${box ? `<i style="left:${box[0]}%;top:${box[1]}%;width:${box[2]}%;height:${box[3]}%"></i>` : ''}</div></div>`;
}
function trail(i, n) {
  return `<div class="intro"><div class="row"><span class="pill">${t('示例', 'Sample')}</span><h1>${docTypes()[i]}</h1></div>${btn('go:samples', t('返回示例练习', 'Back to samples'), 'link', 'chevron-left')}</div>
 <div class="step" style="margin-bottom:18px">${steps()
   .map((s, j) =>
     j === n ? `<strong aria-current="step">${j + 1} · ${s}</strong>` : `<span>${j + 1} · ${s}</span>`,
   )
   .join(icon('chevron-right'))}</div>`;
}
function preview(i) {
  return (
    trail(i, 0) +
    `<div class="split previewSplit"><div class="panel stack"><h2>${t('先看看原件', 'Check the original')}</h2><p>${t('接下来，跟着提示对照原件，确认两个字段。完成后可以下载这张单据的数据。', 'Compare two fields with the original, then download this document’s data.')}</p><div class="note">${files[i]}.pdf · ${t('1 页 · 使用预设结果，不会调用模型', '1 page · Preset results, no model call')}</div>${btn('proceed', t('开始核对', 'Start review'), 'primary', '', 'arrow')}</div>${viewer(i)}</div>`
  );
}
function output(i) {
  const [a, b] = docs[i].values;
  const info = [
    { invoice_no: files[0], invoice_date: a, currency: 'SGD', total_amount: b },
    { po_no: files[1], po_date: '2026-10-22', currency: a, total_amount: '100.00' },
    { do_no: files[2], delivery_date: '2026-10-28', customer_name: a },
  ][i];
  return {
    sample: true,
    revision: docs[i].rev,
    approved: docs[i].approved,
    document: {
      ...(i !== 2 ? { supplier_name: 'Northline Supply', customer_name: 'Rivermark Co.' } : {}),
      po_no: 'PO-2084',
      ...info,
    },
    line_items: ['Desk lamp', 'Cable tray'].map((description, j) => ({
      description,
      quantity: j ? '1' : i === 2 ? b : '2',
      ...(i === 2
        ? { item_code: j ? 'CT-020' : 'DL-100' }
        : { unit_price: j ? '20.00' : i === 1 ? b : '40.00', amount: j ? '20.00' : '80.00' }),
    })),
  };
}
function review(i) {
  const d = docs[i],
    fs = fields()[i],
    j = edit ? edit.index : issue(i),
    f = fs[j],
    remaining = fs.filter((f, k) => f[3] !== d.values[k]).length;
  const guidance = [
    [
      t('把原件日期转换为年-月-日。', 'Use year-month-day for the printed date.'),
      t('两行合计为 100.00，请核对原件上的总额。', 'The rows add up to 100.00. Check the printed total.'),
    ],
    [
      t('请确认三位货币代码。', 'Check the three-letter currency code.'),
      t('字母 O 容易与数字 0 混淆。', 'Check the letter O against the digit 0.'),
    ],
    [
      t('请补上原件中的收货方。', 'Use the recipient under Deliver to.'),
      t('数量只保留数字。', 'Use digits only for the quantity.'),
    ],
  ];
  return (
    trail(i, 1) +
    `<div class="split review">${viewer(i, f?.[4])}<div class="stack"><div class="panel stack">
 ${
   j < 0
     ? `<div class="eyebrow">${t('2 项均已核对', 'Both fields checked')}</div><h2>${t('可以核准这张单据了', 'Ready for approval')}</h2><p>${t('核准仅针对这份示例。下一步选择下载格式。', 'Approval applies to this sample only. Next, choose a file format.')}</p>${btn('approve', t('核准并选择格式', 'Approve and choose format'), 'primary', 'check')}`
     : `<div class="between"><h2>${t('核对', 'Check ')}${f[1]}</h2><span class="pill warning">${t('剩余 ' + remaining + ' 项', remaining + ' left')}</span></div><div>${guidance[i][j]}</div>
 <div class="crop" aria-hidden="true" style="background-image:url('${files[i]}.png');background-position:${Math.max(0, Math.min(100, (f[4][0] + f[4][2] / 2 - 25) * 2))}% ${((f[4][1] + f[4][3] / 2 - 5) * 100) / 90}%"></div><div class="compare"><div class="note warning">${t('提取值', 'Extracted')}<b>${esc(d.values[j] || '—')}</b></div><div class="note">${t('原件', 'Original')}<b>${f[5] || f[3]}</b></div></div>
 ${edit ? `<label>${f[1]}<input id="draft" autocomplete="off" value="${esc(edit.value)}" aria-describedby="error"></label><label>${t('备注（选填）', 'Reason (optional)')}<input id="reason" value="${esc(edit.reason)}"></label><div id="error" role="alert" class="warning"></div><div class="actions">${btn('save', t('保存更正', 'Save correction'), 'primary')}${btn('cancelEdit', t('取消', 'Cancel'), 'outline')}</div>` : `<div class="actions">${btn('use', t('采用 ', 'Use ') + f[3] + t(' 并保存', ' and save'), 'primary', 'check')}${btn('edit:' + j, t('手动修改', 'Edit manually'), 'outline', 'edit')}</div>`}`
 }
 </div><div class="panel"><div class="between"><h3>${t('核对记录', 'Review history')}</h3><small id="version">${revision(i)}</small></div>
 ${fs.map((f, k) => `<div class="field"><span>${f[1]}</span><div class="row"><b>${esc(d.values[k] || '—')}</b>${tool('edit:' + k, t('修改', 'Edit ') + f[1], 'edit')}</div></div>`).join('')}
 ${btn('go:export/' + i, t('查看或导出当前版本', 'Preview or export revision'), 'link', 'download')}</div></div></div>`
  );
}
function dirty() {
  return edit && (edit.value !== docs[id()].values[edit.index] || edit.reason !== edit.before);
}
const revision = (i) =>
  dirty() ? t('有未保存的修改', 'Unsaved edits') : t('已保存 · v', 'Saved · v') + docs[i].rev;
function exportPage(i) {
  const d = docs[i];
  return (
    trail(i, 2) +
    `<div class="pair"><div class="panel stack"><div><span class="pill ${d.approved ? 'good' : ''}">${d.approved ? t('本单已核准', 'Approved') : t('未核准 · 草稿', 'Unapproved draft')}</span></div>
 <h2>${files[i]} · v${d.rev}</h2><p>${t('JSON 包含单据信息和全部明细。CSV 每行一条明细，附单据信息。', 'JSON includes document fields and items. CSV repeats document fields on each item row.')}</p>
 <div class="actions">${btn('json', t('下载 JSON', 'Download JSON'), 'primary', 'download')}${btn('csv', t('下载 CSV', 'Download CSV'), 'outline', 'download')}</div>
 <div role="status" id="done"></div>${btn(d.approved ? 'go:samples' : 'go:review/' + i, d.approved ? t('返回练习 · 已核准 ', 'Samples · Approved ') + docs.filter((d) => d.approved).length + '/3' : t('返回核对', 'Return to review'), 'outline', 'chevron-left')}</div>
 <div class="panel stack"><h3>${t('下载内容预览', 'File preview')} · JSON</h3><pre class="note">${esc(JSON.stringify(output(i), null, 2))}</pre></div></div>`
  );
}
const options = [
  ['document_no', '单据号码', 'Document number'],
  ['date', '交易日期', 'Transaction date'],
  ['due', '到期日', 'Due date'],
  ['address', '地址', 'Address'],
  ['bill', '账单地址', 'Bill to'],
  ['ship', '送货地址', 'Ship to'],
  ['row', '行号', 'Row number'],
  ['sku', '商品编号', 'Stock code'],
  ['description', '商品描述', 'Description'],
  ['quantity', '数量', 'Quantity'],
  ['uom', '单位', 'Unit'],
  ['price', '单价', 'Unit price'],
  ['amount', '行金额', 'Line amount'],
  ['subtotal', '小计', 'Subtotal'],
  ['tax', '税额', 'GST'],
  ['discount', '折扣', 'Discount'],
  ['shipping', '运费', 'Shipping'],
  ['total', '总额', 'Grand total'],
];
const chosen = new Set(['document_no', 'date', 'description', 'quantity', 'price', 'amount', 'total']);
const dataGroups = () => [t('单据信息', 'Document info'), t('明细行', 'Line items'), t('合计', 'Totals')];
function pendingFile() {
  return `<button class="file wide" data-action="go:setup">${icon('document')}<span class="grow"><b>${esc(file.name)}</b><small>${t('待处理 · 仅在本标签页', 'Pending · Only in this tab')}</small></span><span class="blue">${t('继续', 'Resume')} ${icon('chevron-right')}</span></button>`;
}
function library() {
  return (
    heading(
      t('我的文件', 'My files'),
      t(
        '与示例练习分开。原型只在本标签页预览文件，刷新后清空。',
        'Separate from samples. Local previews clear on reload.',
      ),
    ) +
    (file
      ? `<div class="stack">${pendingFile()}<div class="actions">${upload()}${btn('remove', t('移除文件', 'Remove file'), 'link', 'delete')}</div></div>`
      : `<div class="panel drop">${icon('upload')}<h2>${t('选择一份 PDF 或照片', 'Choose a PDF or photo')}</h2><p>${t('支持多页 PDF、JPG 和 PNG。文件留在本机。', 'Multipage PDF, JPG or PNG. Files stay on this device.')}</p><div class="space">${upload()}</div></div>`)
  );
}
function setup() {
  const groups = [options.slice(0, 6), options.slice(6, 13), options.slice(13)];
  return (
    heading(
      t('提取设置', 'Extraction setup'),
      t(
        '只演示配置和文件预览，不会上传文件或执行识别。',
        'Preview files and plan extraction locally. No uploads or recognition.',
      ),
    ) +
    `<div class="split"><div class="stack">
 <div class="panel stack">${file ? `<h3 class="grow">${esc(file.name)}</h3>${file.type === 'application/pdf' || /\.pdf$/i.test(file.name) ? `<object class="preview" type="application/pdf" data="${url}"><p>${t('浏览器无法内嵌 PDF，可打开原件。', 'PDF preview unsupported. Open the original.')}</p></object><a target="_blank" rel="noopener" class="btn outline" href="${url}">${t('打开原件', 'Open original')}</a>` : `<img class="preview" alt="${t('本机原件', 'Local original')}" src="${url}">`}` : `<h2>${t('从文件开始', 'Start with a file')}</h2>${upload()}`}
 <label>${t('如何拆分多页文件？', 'How should pages be grouped?')}<select id="mode">${[t('按交易自动分组', 'Group by transaction'), t('整份作为一笔交易', 'One transaction per file'), t('每页一笔交易', 'One transaction per page')].map((label, i) => `<option value="${['auto', 'all', 'each'][i]}" ${mode === ['auto', 'all', 'each'][i] ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${connection(false)}</div></div>
 <div class="panel stack"><div class="between"><h2>${t('要提取哪些数据？', 'What do you need?')}</h2><span id="count" class="pill">${chosen.size} / ${options.length}</span></div>
 ${groups.map((g, i) => `<fieldset><legend>${dataGroups()[i]}</legend><div class="checks">${g.map(([key, zh, eng]) => `<label class="choice"><input type="checkbox" name="keys" value="${key}" ${chosen.has(key) ? 'checked' : ''}>${t(zh, eng)}</label>`).join('')}</div></fieldset>`).join('')}
 <div class="note">${t('字段选择会保留在当前标签页。可下载配置，供开发时参考。', 'Field choices stay in this tab. Download a configuration example for development.')}</div>${btn('config', t('下载字段配置', 'Download field selection'), 'outline', 'download')}</div></div>`
  );
}
function connection(batch) {
  return `<div class="note stack"><div><b>${provider ? t('模拟连接 · ', 'Simulated · ') + provider : t('尚未选择模型', 'No model selected')}</b><p>${t('使用模拟连接试走流程，无需密钥，不产生费用。', 'Try a simulated connection without keys or charges.')}</p></div>
 ${btn('connect', provider ? t('更换模拟连接', 'Change connection') : t('选择模拟连接', 'Choose a simulated connection'), provider ? 'outline' : 'primary', 'settings')}
 ${batch ? `<button class="primary" data-action="simulate" ${!provider ? 'disabled' : ''}>${t('模拟运行 100 份', 'Simulate 100 files')}</button>` : ''}</div>`;
}
const pwa = location.protocol === 'file:'
  ? 'https://yapweijun1996.github.io/PWA-IDP-Studio/'
  : new URL('../../../', location.href).href;
let benchmarkCatalog = undefined;

function benchmarkLibrary() {
  const all = `<a class="btn outline" href="${pwa}#/benchmarks">${t('在正式 PWA 查看全部测试集', 'Open all suites in the PWA')} ${icon('arrow')}</a>`;
  const suites = benchmarkCatalog && Object.entries(benchmarkCatalog);
  return `<section class="stack"><div class="between"><h2>${t('测试集', 'Test suites')}</h2>${all}</div>
    ${suites ? `<div class="suite-grid">${suites.map(([id, suite]) => {
      const route = id === 'stress' ? '#/stress-tests' : '#/batch-tests/' + id;
      return `<article class="panel stack">
        <div class="between"><h3>${esc(t(suite.title[1], suite.title[0]))}</h3><span class="pill">${t(suite.files + ' 份文件', suite.files + ' files')}</span></div>
        <p>${esc(t(suite.description[1], suite.description[0]))}</p>
        <a class="btn outline" href="${pwa + route}">${esc(t(suite.load[1], suite.load[0]))} ${icon('arrow')}</a>
      </article>`;
    }).join('')}</div>` : ''}</section>`;
}

function benchmarks() {
  return (
    heading(
      t('基准测试', 'Benchmark'),
      t(
        '选择有标准答案的测试集，再用自己的模型运行。',
        'Choose a suite with reference answers to run with your model.',
      ),
    ) +
    benchmarkLibrary() +
    `<section class="stack section"><div class="between"><h2>${t('历史结果', 'Recorded results')}</h2>${btn('go:batch', t('模拟批量流程', 'Simulate a batch'), 'primary', '', 'arrow')}</div><div class="pair">
 ${['GPT-6 Luna', 'Claude Haiku 5.5'].map((model, i) => `<div class="panel"><div class="between"><h2>${model}</h2><span class="pill good">${i ? t('更快', 'Faster') : t('费用更低', 'Lower cost')}</span></div><div class="space"><small>${t('与参考答案一致的检查项', 'Matching reference checks')}</small><div class="metric">6,721 / 6,721</div><div class="meter"><div style="width:100%"></div></div></div><div class="field">${t('平均每份耗时', 'Mean per file')}<b>${i ? '6.66' : '8.77'} s</b></div><div class="field">${t('100 份总费用估算', 'Estimated cost for 100')}<b>USD ${i ? '0.171538' : '0.127334'}</b></div><div class="field">${t('页面分组完全正确', 'Exact page groups')}<b>100 / 100</b></div></div>`).join('')}</div>
 <p>${t('数据来自项目内置测试记录，仅代表这组样本。本页没有发送模型请求。', 'These results apply to the recorded sample set only. No live requests were sent.')}</p></section>`
  );
}
function batch() {
  return (
    heading(
      t('批量测试', 'Batch test'),
      t('已选 100 份合成单据 · 仅模拟', '100 synthetic documents selected · Simulation only'),
      btn('go:bench', t('查看历史结果', 'Recorded results'), 'link'),
    ) +
    `<div class="panel stack" style="max-width:620px"><label>${t('预算上限（USD）', 'Budget limit (USD)')}<input id="budget" type="number" min="0.01" step="0.01" value="${esc(budget)}"></label>${connection(true)}
 ${simulated ? `<div role="status" class="note good">${t('模拟完成 · 100 / 100。未执行推理，没有生成新的分数。', 'Simulation complete · 100 / 100. No inference or new scores.')}</div>` : ''}</div>`
  );
}
function prefs() {
  return (
    heading(t('设置', 'Settings')) +
    `<div class="panel"><div class="field">${t('显示语言', 'Language')}${btn('lang', en ? '简体中文' : 'English', 'outline')}</div><div class="field">${t('外观', 'Appearance')}${btn('theme', dark ? t('切换浅色', 'Use light') : t('切换深色', 'Use dark'), 'outline', dark ? 'sun' : 'moon')}</div><div class="field">${t('模拟连接', 'Simulated model')}${btn('connect', provider || t('选择模型', 'Select model'), 'outline')}</div><p>${t('所有设置仅用于本次预览。不会变更正式应用的设置。', 'Changes apply to this preview only.')}</p></div>`
  );
}
function show(title, body, actions = '') {
  dialog.innerHTML = `<div class="between"><h2 id="dialogTitle">${title}</h2>${tool('close', t('关闭', 'Close'), 'close')}</div>${body}${actions ? `<div class="actions">${actions}</div>` : ''}`;
  if (!dialog.open) dialog.showModal();
}
function render(top = false) {
  const pages = {
    home,
    library,
    samples,
    setup,
    bench: benchmarks,
    batch,
    preview,
    review,
    export: exportPage,
    prefs,
  };
  shell(pages[section()](id()));
  if (top) {
    scrollTo(0, 0);
    $('h1')?.setAttribute('tabindex', '-1');
    $('h1')?.focus({ preventScroll: true });
  }
}
function go(dest, fromHistory = false) {
  if (!/^(home|library|samples|bench|batch|setup|prefs|(preview|review|export)\/[012])$/.test(dest))
    dest = 'home';
  const [key, index] = dest.split('/');
  if (['review', 'export'].includes(key) && !docs[index].started) dest = 'preview/' + index;
  if (key === 'review' && docs[index].approved) dest = 'export/' + index;
  if (!fromHistory && route !== dest) history.pushState(null, '', '#' + dest);
  route = dest;
  edit = null;
  render(true);
}
function save() {
  const i = id(),
    j = edit.index,
    f = fields()[i][j],
    value = edit.value.trim();
  if (value !== f[3]) {
    const badDate =
      f[0] === 'invoice_date' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value);
    const msg = badDate
      ? t('日期无效，请用 YYYY-MM-DD 输入有效日期。', 'Enter a valid date as YYYY-MM-DD.')
      : t('与示例原件不符，请输入 ', 'Check the sample. Enter ') + f[3];
    const error = dialog.open ? $('#modalError') : $('#error');
    error.textContent = msg;
    $('#draft').setAttribute('aria-invalid', 'true');
    return false;
  }
  const d = docs[i];
  d.values[j] = value;
  d.rev++;
  d.reasons ??= {};
  d.reasons[j] = edit.reason;
  edit = null;
  return true;
}
function download(type) {
  const config = type === 'config';
  if (config && !chosen.size) return toast(t('至少选择一个字段', 'Select at least one field'));
  const i = id(),
    d = docs[i],
    data = config ? { prototype: true, grouping: mode, fields: Array.from(chosen) } : output(i);
  let text = JSON.stringify(data, null, 2);
  if (type === 'csv') {
    const rows = data.line_items.map((row) => ({
      sample: true,
      revision: d.rev,
      approved: d.approved,
      ...data.document,
      ...row,
    }));
    text = [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))]
      .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type === 'csv' ? 'text/csv' : 'application/json' }));
  a.download = config
    ? 'prototype-fields.json'
    : files[i] + '-v' + d.rev + (d.approved ? '-approved.' : '-draft.') + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  if (!config) $('#done').textContent = t('已请求下载 ', 'Download requested for ') + a.download;
}
function clearFile() {
  if (url) URL.revokeObjectURL(url);
  file = null;
  url = '';
}
function act(action) {
  const [key, arg] = action.split(':');
  if (key === 'close') {
    dialog.close();
    return;
  }
  if (key === 'guardSave' || key === 'discard') {
    if (key === 'guardSave' && !save()) return;
    edit = null;
    dialog.close();
    render();
    return act(pending);
  }
  if (dialog.open) dialog.close();
  if (dirty() && ['go', 'edit', 'cancelEdit'].includes(key)) {
    pending = action;
    return show(
      t('要保留这次修改吗？', 'Keep your changes?'),
      `<p>${t('继续前请决定如何处理未保存的值和备注。', 'Choose what to do with the unsaved value and reason.')}</p><div id="modalError" role="alert" class="warning"></div>`,
      btn('guardSave', t('保存并继续', 'Save and continue'), 'primary') +
        btn('discard', t('放弃修改', 'Discard'), 'outline') +
        btn('close', t('继续编辑', 'Keep editing'), 'link'),
    );
  }
  const i = id(),
    d = docs[i];
  switch (key) {
    case 'go':
      return go(arg);
    case 'lang':
      en = !en;
      break;
    case 'theme':
      dark = !dark;
      break;
    case 'mini':
      mini = !mini;
      break;
    case 'menu':
      return show(t('导航', 'Navigation'), nav());
    case 'proceed':
      d.started = true;
      return go('review/' + i);
    case 'use': {
      const j = issue(i);
      d.values[j] = fields()[i][j][3];
      d.rev++;
      break;
    }
    case 'edit': {
      const reason = d.reasons?.[arg] || '';
      edit = { index: +arg, value: d.values[arg], reason, before: reason };
      render();
      $('#draft').select();
      return;
    }
    case 'cancelEdit':
      edit = null;
      break;
    case 'save':
      if (!save()) return;
      break;
    case 'approve':
      if (issue(i) < 0) {
        d.approved = true;
        d.rev++;
        return go('export/' + i);
      }
      return;
    case 'json':
    case 'csv':
    case 'config':
      return download(key);
    case 'reset':
      return show(
        t('重新练习？', 'Restart practice?'),
        `<p>${t('将清除三份示例的更正和核准记录。', 'Clear corrections and approvals on all three samples.')}</p>`,
        btn('resetAll', t('清除并重来', 'Reset samples'), 'primary') +
          btn('close', t('取消', 'Cancel'), 'outline'),
      );
    case 'resetAll':
      docs.forEach((d, k) =>
        Object.assign(d, {
          started: false,
          approved: false,
          rev: 1,
          reasons: {},
          values: fields()[k].map((f) => f[2]),
        }),
      );
      break;
    case 'pick':
      if (file)
        return show(
          t('替换待处理文件？', 'Replace pending file?'),
          `<p>${t('仅在选中新文件后替换当前文件。', 'Your current file stays until another is selected.')}</p>`,
          btn('choose', t('选择新文件', 'Select new file'), 'primary') +
            btn('close', t('取消', 'Cancel'), 'outline'),
        );
    case 'choose':
      return picker.click();
    case 'remove':
      return show(
        t('从预览移除？', 'Remove from preview?'),
        `<p>${esc(file.name)}</p>`,
        btn('clear', t('移除', 'Remove'), 'primary') + btn('close', t('取消', 'Cancel'), 'outline'),
      );
    case 'clear':
      clearFile();
      break;
    case 'connect':
      return show(
        t('选择模拟连接', 'Simulated connection'),
        `<p>${t('不会读取密钥或联系服务。关闭后保留文件和字段选择。', 'No credentials or service requests. Your file and selections stay here.')}</p><div class="stack space">${['OpenAI · GPT-6 Luna', 'Anthropic · Claude Haiku 5.5', 'LM Studio · Local vision'].map((name) => btn('provider:' + name, name, 'outline')).join('')}</div>`,
      );
    case 'provider':
      provider = arg;
      simulated = false;
      break;
    case 'simulate':
      if (!$('#budget').checkValidity() || !budget)
        return toast(t('请输入有效预算，最低 0.01', 'Enter a valid budget of 0.01 or more'));
      simulated = true;
      break;
  }
  render();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el) act(el.dataset.action);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'draft' || el.id === 'reason') {
    edit[el.id === 'draft' ? 'value' : 'reason'] = el.value;
    $('#version').textContent = revision(id());
    $('#error').textContent = '';
    $('#draft').removeAttribute('aria-invalid');
  }
  if (el.id === 'mode') mode = el.value;
  if (el.id === 'budget') {
    budget = el.value;
    simulated = false;
    $('.note.good')?.remove();
  }
  if (el.name === 'keys') {
    if (el.checked) chosen.add(el.value);
    else chosen.delete(el.value);
    $('#count').textContent = chosen.size + ' / ' + options.length;
  }
});
picker.onchange = () => {
  const next = picker.files[0];
  picker.value = '';
  if (!next) return;
  if (
    !/\.(pdf|jpe?g|png)$/i.test(next.name) ||
    !['', 'application/pdf', 'image/jpeg', 'image/png'].includes(next.type) ||
    !next.size
  )
    return toast(t('请选择有效的 PDF、JPG 或 PNG 文件', 'Choose a valid PDF, JPG or PNG file'));
  clearFile();
  file = next;
  url = URL.createObjectURL(file);
  go('setup');
};
window.onpopstate = () => {
  const dest = location.hash.slice(1) || 'home';
  if (dirty()) {
    history.pushState(null, '', '#' + route);
    act('go:' + dest);
  } else {
    dialog.close();
    go(dest, true);
  }
};
window.onbeforeunload = (e) => {
  if (dirty()) {
    e.preventDefault();
    e.returnValue = '';
  }
};
go(location.hash.slice(1) || 'home', true);
$('h1')?.blur();

if (location.protocol !== 'file:') {
  fetch(new URL('../../../src/lib/benchmarkSuites.json', location.href))
    .then(response => response.ok ? response.json() : undefined)
    .then(catalog => {
      benchmarkCatalog = catalog;
      if (catalog && section() === 'bench') render();
    })
    .catch(() => { /* The library link is available while viewing the prototype offline. */ });
}
