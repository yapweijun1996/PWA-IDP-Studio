export const samples = [
  { id: 'invoice', zh: '发票', hintZh: '核对日期与总额', title: 'Invoice', href: '#/demo', hint: 'Check date and total' },
  { id: 'purchase-order', zh: '采购单', hintZh: '核对币种与单价', title: 'Purchase order', href: '#/demo/purchase-order', hint: 'Check currency and unit price' },
  { id: 'delivery-order', zh: '送货单', hintZh: '核对收货方与数量', title: 'Delivery order', href: '#/demo/delivery-order', hint: 'Check recipient and quantity' },
] as const;

export type Sample = typeof samples[number];

export interface SampleHint {
  value: string;
  title: string;
  instruction?: string;
  zh: string;
}
