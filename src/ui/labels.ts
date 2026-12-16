import { readable } from './nav';
import { issueTitle } from './issues';

const fields: Record<string, string> = {
  address:'地址', payment_terms:'付款条款', supplier_invoice_no:'供应商发票号码', gst_amount:'GST 税额',
  invoice_no: '发票号码', invoice_date: '发票日期', supplier_name: '供应商', customer_name: '客户名称', currency: '币种',
  sku: 'SKU', line_tax_amount: '行税额', line_discount: '行折扣', tax_rate: '税率', due_date: '到期日', bill_to: '账单地址', ship_to: '送货地址',
  gross_amount: '含税金额', subtotal_amount: '小计', tax_amount: '税额', shipping_fee: '运费', shipping_amount: '运费', discount_amount: '折扣',
  discount: '折扣', rounding: '舍入调整', freight_charge: '运费', handling_charge: '手续费',
  total_amount: '总额', po_no: '采购单号', po_date: '采购日期', do_no: '送货单号', delivery_date: '送货日期', item_code: '商品编号',
  description: '商品描述', quantity: '数量', unit_price: '单价', amount: '金额', purchase_order: '采购单', delivery_order: '送货单',
  quotation: '报价单', purchase_invoice: '采购发票', sales_invoice: '销售发票', sales_order: '销售单', credit_note: '贷项通知单', bank_receipt: '银行收据',
  payment_document: '付款单', packing_list: '装箱单', bill_of_lading: '提单', statement: '银行对账单', bank_statement: '银行对账单', unknown: '未分类',
  open: '待处理', confirmed: '已确认', needs_review: '待审核', classified: '已分类', blank: '空白', unassigned: '未分配',
  transaction: '交易', document: '单据', evidence: '原始依据', page: '页面', file: '文件', batch: '批次',
  lot_no:'批号', ordered_quantity:'订购数量', document_no:'单据号码', transaction_date:'交易日期', remarks:'备注', row_no:'行号', stock_code:'商品编号',
  stock_description:'商品描述', uom:'单位', line_subtotal:'行小计', order_no:'订单号', order_date:'订单日期',
  all: '全部', processing: '处理中', validated: '已校验', review_required: '待审核', approved: '已批准', partially_approved: '部分批准',
  failed: '失败', draft: '草稿', resolved: '已解决', waived: '已豁免', blocking: '阻止批准', error: '错误', warning: '警告', info: '提示',
};
const rules: Record<string, string> = {
  STANDARDS_ISO8601: '日期格式错误', STANDARDS_ISO4217: '请核对币种', INVALID_DECIMAL: '请核对金额或数量',
  INVOICE_SKU: '核对商品编号', INVOICE_PRICE: '核对单价与行金额', INVOICE_TAX: '核对行税额', INVOICE_TAX_SUM: '行税额合计与整单税额不符',
  TOTALS_MISMATCH: '明细与总额不符', MISSING_REQUIRED: '缺少必填字段', LOW_CONFIDENCE: '请核对识别结果',
  PAGE_LIMIT_EXCEEDED:'部分页面尚未处理', INVALID_INTEGER:'该字段需要整数', FIELD_WITHOUT_EVIDENCE:'缺少原件依据',
  EXTRACTION_FAILED:'单据提取失败', LEGACY_TYPE_UNMAPPED:'旧版单据需要分类', LEGACY_DIMENSIONS_FALLBACK:'原件尺寸不可用',
  DUPLICATE_BUSINESS_KEY_CANDIDATE:'可能有重复交易',
  BOUNDARY_UNCERTAIN: '请确认单据分组', PAGES_FAILED: '部分页面未处理',
};
export const displayName = (key: string, zh: boolean) => zh && Object.hasOwn(fields, key) ? fields[key] : readable(key);
export const ruleName = (code: string, zh: boolean) => zh && Object.hasOwn(rules, code) ? rules[code] : issueTitle(code);

export const ruleGuidance: Record<string, string> = {
  PAGE_LIMIT_EXCEEDED:'提高页数上限并重新处理剩余页面。', PAGES_FAILED:'重新提取失败的页面。', BOUNDARY_UNCERTAIN:'打开页面标注，核对每份单据包含的页面。',
  MISSING_REQUIRED:'对照原件补全工作区中的必填字段。', INVALID_DECIMAL:'将金额或数量改为有效的十进制数。', INVALID_INTEGER:'请填写有效范围内的整数。',
  STANDARDS_ISO8601:'核对原件并将日期改为 YYYY-MM-DD 格式。', STANDARDS_ISO4217:'使用三个大写字母组成的标准币种代码。',
  INVOICE_SKU:'核对原件上的 SKU 与采购单。', INVOICE_PRICE:'核对数量、单价、行折扣与行金额。',
  INVOICE_TAX:'核对行税额、税率与含税金额。', INVOICE_TAX_SUM:'核对各行税额和额外收费的税额。',
  TOTALS_MISMATCH:'核对明细和合计。若获准接受差异，请记录原因。', FIELD_WITHOUT_EVIDENCE:'核对原件，记录无法定位该字段的原因。',
  LOW_CONFIDENCE:'对照原件核对字段，更正或填写审核原因。', EXTRACTION_FAILED:'检查原件，再重新提取。',
  LEGACY_TYPE_UNMAPPED:'为迁移的单据选择类型。', LEGACY_DIMENSIONS_FALLBACK:'重新导入原件以恢复页面尺寸。',
  DUPLICATE_BUSINESS_KEY_CANDIDATE:'比对相关单据，确认它们是否属于不同的业务交易。',
};
