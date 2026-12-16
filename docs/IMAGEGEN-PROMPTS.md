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
