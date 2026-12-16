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
