# ImageGen benchmark prompts

Built-in ImageGen, one independent generation per prompt. The files in [the fixture directory](../public/playground/imagegen/) are fictional. Use the stored images for reproducible tests. New generations can change text and amounts.

## copier.jpg

```text
Create a portrait scan of a fictional grayscale photocopied PURCHASE INVOICE for OCR testing. Full white page slightly skewed, faint copier streaks, speckles and a fold, moderately worn ink. Large clear black type, two distinct item rows in a ruled table. Use exactly these lines and numbers, no extra content, logo, stamp or contact info.
PURCHASE INVOICE
Supplier: Cedar Sample Goods
Invoice No: PI-8452
Invoice Date: 2026-11-18
Currency: MYR
Description | Qty | Unit Price | Amount
Desk mat | 3 | 20.00 | 60.00
Pen holder | 2 | 15.00 | 30.00
Total MYR 90.00
SAMPLE ONLY
```

## soft.jpg

```text
Portrait realistic amateur phone photo looking down on one creased off-white DELIVERY ORDER sheet filling frame on a dark wood desk. Slight tilt perspective, shadow across one edge and noticeable mild out-of-focus camera blur throughout, but text readable. Large bold navy print, simple item table, no people, hands, other objects, logo or other text. Exact fictional text for OCR testing:
DELIVERY ORDER
Supplier: Dune Sample Depot
DO No: DO-7294
Delivery Date: 2026-11-20
PO No: PO-2056
Description | Qty | UOM
Binder | 12 | PCS
Folder | 25 | PCS
SAMPLE ONLY
```

## chinese.jpg

```text
A portrait flatbed scan of a fictional Chinese purchase order for OCR testing. White paper, dark green Chinese heading and thin green table borders, crisp large black simplified Chinese type, plenty of space, two item rows, faint paper texture. No other text, logos, contact details, seals or payment details. Print verbatim:
采购订单
订单编号：PO-9386
订单日期：2026-11-22
供应商：云杉示例文具
币种：CNY
商品名称 | 数量 | 单价 | 金额
笔记本 | 5 | 12.00 | 60.00
文件夹 | 8 | 5.00 | 40.00
合计：CNY 100.00
仅供测试
```

## Complex forms

The following two images belong to the [complex suite](../public/playground/complex/). The PrintForm PDF in that suite is generated separately.

### warehouse.jpg

```text
Photorealistic portrait smartphone photograph of one complex A4 procurement form on a warehouse packing desk for OCR evaluation, slight off-axis perspective and paper wrinkles, natural warm shadow at lower right. Page fills frame with all corners visible. Handsome teal header, charcoal text, structured small metadata boxes, ruled table with eight narrow columns and five rows. Large clear legible print. A pale blue "RECEIVED • SAMPLE" stamp in bottom margin away from text. No signatures, bank details, addresses beyond supplied text or added data. Fictional. Exact copy and amounts:
NORTH QUAY DEMO
PURCHASE INVOICE
Invoice No PI-5048     Invoice Date 2026-11-24
PO No PO-8092     Due Date 2026-12-24
Supplier: Alder Sample Parts
Bill To: North Quay Demo
Ship To: Receiving Bay 03
Currency MYR     Terms Net 30
No | SKU | Description | Qty | UOM | Unit Price | Tax | Amount excl tax
1 | AB-001 | Cable ties | 4 | BAG | 12.50 | 4.00 | 50.00
2 | AB-010 | Steel clips | 3 | BOX | 30.00 | 7.20 | 90.00
3 | BX-007 | Storage bin | 2 | PCS | 45.00 | 7.20 | 90.00
4 | MT-100 | Labels | 5 | ROLL | 8.00 | 3.20 | 40.00
5 | PT-060 | Tape | 6 | PCS | 5.00 | 2.40 | 30.00
Subtotal 300.00
Tax 8% 24.00
Shipping 12.50
Discount (15.00)
Grand Total MYR 321.50
Checked by __________   Approved by __________
Fictional training sample     Page 1 of 1
```

### dispatch.jpg

```text
Generate a realistic grayscale photocopy of a complex bilingual Chinese and English delivery order form. Portrait A4 filling the full frame, slight scan skew, authentic copier grit, a single subtle fold across the white space. Warehouse style black ruled lines, two-column information blocks, repeating stock codes, clear bold Chinese and English text, five rows. Each quantity must be exact, some items have short shipments. Fictional form without signature, barcode, contact details or extra figures. Print verbatim:
青竹示例物流
送货单 DELIVERY ORDER
单号 DO No: DO-3712       送货日期 Delivery Date: 2026-12-03
订单 PO No: PO-7160       车次 Trip: T-03
供应商 Supplier: 青竹示例物流
客户 Customer: 岩松测试商行
送至 Ship To: 2号仓库
序号 No | 货号 SKU | 品名 Description | 批号 Lot | 订购 Ordered | 实送 Delivered | 单位 UOM
1 | LK-009 | 螺母 | A18 | 100 | 90 | PCS
2 | LK-009 | 螺母 | B20 | 10 | 10 | PCS
3 | LK-120 | 螺丝 | C16 | 25 | 25 | BOX
4 | RP-022 | 胶带 | D32 | 18 | 16 | ROLL
5 | TR-406 | 工具箱 | E07 | 4 | 4 | PCS
备注 Notes: 分批交货
发货人 __________     收货人 __________
样本 SAMPLE ONLY      1 / 1
```

## Stress suite photographs

### copper-invoice.jpg

Create one distinct realistic portrait A4 business form for OCR stress testing. Entire page fills frame, all numbers clearly legible. This is fictional. No invented text, real logos, personal data, signatures, bank information or QR codes. Use exactly the supplied document text and numbers. Oblique phone photograph of a cream sheet on an industrial cutting mat with a warm window shadow, large burnt-orange letterhead, purchase invoice, shaded columns and narrow ruled footer. Text:
COPPER GROVE SAMPLE
PURCHASE INVOICE
Supplier: Copper Grove Sample
Invoice No: PI-9021     Invoice Date: 2026-11-20
PO No: PO-4180        Currency: MYR
SKU | Description | Qty | UOM | Unit price | Amount
CU-003 | Brass elbow | 4 | PCS | 12.50 | 50.00
CU-006 | Pipe clamp | 6 | PCS | 8.00 | 48.00
CU-055 | Seal kit | 3 | BOX | 24.00 | 72.00
Subtotal 170.00
Shipping 10.00
Discount (5.00)
Grand Total MYR 175.00
Received by __________   Checked by __________
SAMPLE ONLY

### teal-order.jpg

Create one distinct realistic portrait A4 business form for OCR stress testing. Entire page fills frame, all numbers clearly legible. This is fictional. No invented text, real logos, personal data, signatures, bank information or QR codes. Use exactly the supplied document text and numbers. Realistic grainy monochrome photocopy of a Chinese warehouse purchase order on a lightly creased sheet. Strong centered title, two-column data blocks, black rules and a faint grey rectangular sample stamp outside the table. Print Chinese verbatim:
青溪测试商行
采购订单
订单编号 PO-8230    订单日期 2026-11-12
供应商 蓝叶示例文具
币种 CNY
货号 SKU | 品名 | 数量 | 单价 | 金额
BL-004 | 记号笔 | 8 | 5.00 | 40.00
BL-007 | 笔记本 | 6 | 12.00 | 72.00
BL-061 | 资料夹 | 9 | 4.00 | 36.00
合计 CNY 148.00
采购员 __________    复核 __________
仅供测试

### blue-delivery.jpg

Create one distinct realistic portrait A4 business form for OCR stress testing. Entire page fills frame, all numbers clearly legible. This is fictional. No invented text, real logos, personal data, signatures, bank information or QR codes. Use exactly the supplied document text and numbers. Realistic photograph of a light blue carbon copy delivery docket on a brown clipboard tilted just two degrees, small punched holes on left edge, subtle blur. Monospaced blue ink, boxed totals area, three actual rows. Exact text:
DELIVERY ORDER
DO No DO-6627       Delivery Date 2026-12-05
Supplier: Delta Sample Works
Customer: Orbit Demo Depot
PO No PO-3016
SKU | Description | Lot | Ordered | Delivered | UOM
DL-19 | Filter | C01 | 30 | 25 | PCS
DL-19 | Filter | C02 | 5 | 5 | PCS
DL-21 | Gasket | F07 | 20 | 16 | BOX
Short delivery recorded
Receiver _____________    Date ___________
SAMPLE ONLY

### violet-quote.jpg

Create one distinct realistic portrait A4 business form for OCR stress testing. Entire page fills frame, all numbers clearly legible. This is fictional. No invented text, real logos, personal data, signatures, bank information or QR codes. Use exactly the supplied document text and numbers. Crisp realistic flatbed scan of an elegant white quotation with purple number block on upper right, letterhead on left, airy description-first table with fine horizontal rules, a wrinkled corner near the footer. Bold large clean black text:
LILAC DEMO DESIGN
QUOTATION
Supplier: Lilac Demo Design
Quotation No: QT-0163    Quotation Date: 2026-12-08
Currency: SGD    Valid for 30 days
Description | Qty | Unit Price | Amount
Wall graphic | 2 | 125.00 | 250.00
Floor sign | 6 | 35.00 | 210.00
Window film | 3 | 48.00 | 144.00
Subtotal SGD 604.00
GST 9% 54.36
Total SGD 658.36
Accepted by _____________
SAMPLE ONLY
