# 目錄管理契約：是否需回收、商品類型、系列編號

這份說明給 Web 接管理端商品 API。Migration `20261202143000_variant_needs_buyback` 只在版本庫，**尚未**對 production 或 preview 執行。部署前要先套用它；未套用時，讀寫 `ProductVariant` 會因為缺少 `needsBuyback` 失敗。

不要套用 `20261128140000_boss_review_cms`。那份 migration 建立的是前台回收列表與首頁服務卡，跟這裡的旗標無關。

## 是否需回收

欄位：`ProductVariant.needsBuyback`（布林，預設 `false`）。

它跟既有的兩欄分開：

| 欄位 | 意思 | 空值 |
| --- | --- | --- |
| `needsBuyback` | 是否需回收 | 沒有空值。預設否 |
| `buybackPrice` | 回收價（HKD，選填） | `null` 代表未設定 |
| `targetBuybackQty` | 希望回收數量（選填） | `null` 代表未設定 |

勾選或取消 `needsBuyback` 不會改回收價或希望回收數量。那兩欄有沒有數字，也不會改這個旗標。希望回收數量仍然只供顯示，不會阻止收卡。

### 讀

`GET /api/admin/products` 與 `GET /api/admin/products/:id` 回傳完整商品。每個 `variants[]` 都帶 `needsBuyback`、`buybackPrice`、`targetBuybackQty`。商品本身帶 `type` 與 `setCode`。

### 寫

`POST /api/admin/products`（`kind` 為 `single`、`sealed` 或 `accessory`）接受：

```json
{ "needsBuyback": true, "buybackPrice": 12.5, "targetBuybackQty": 4 }
```

`needsBuyback` 省略、`null` 或 `""` 會存成 `false`。只接受布林值。`"true"`、`1` 回 `400`，錯誤文字是「是否需回收必須是布林值」。

`PATCH /api/admin/products/:id` 沿用回收欄位的省略規則：請求沒有那個鍵就保留原值，所以舊客戶端不會清掉已存的回收價。有送 `needsBuyback` 就改旗標；`null` 或 `""` 存成 `false`。只送 `needsBuyback` 不會改 `buybackPrice` 或 `targetBuybackQty`。

不要把 `needsBuyback` 送到 `PATCH /api/admin/variants/:id`。那個端點只處理預購與指定特價。

管理端既有的回收價欄位元件已加上「是否需回收」核取方塊，建立與編輯都會把布林值跟價錢、數量一起送出。

## 商品類型與系列編號

欄位本來就在 `Product.type` 與 `Product.setCode`（`cardSet` 會跟著系列編號一起寫，`setSortIndex` 用標籤排序，沒有對應排序時是 999）。這次沒有加新的商品欄。

`GET` 對所有商品類型都會回這兩個欄位。配件以前讀得到，但建立與更新把它們丟掉，所以畫面上即使補了下拉，也存不進去。現在補上寫入。

### 哪些類型可以寫

非單卡都可以寫商品類型與系列編號：

- `ACCESSORY`
- `FOOD_BEVERAGE`
- `SEALED_BOX`
- `BOOSTER_PACK`
- `GIFT_BOX`
- 標籤管理 `PRODUCT_TYPE` 裡的其他代碼（原樣保存，不會改大小寫）

`SINGLE` 仍然走單卡上架。對配件或卡盒端點送 `type: "SINGLE"` 會 `400`：「單卡請用單卡上架，不能寫入配件或卡盒的商品類型」。

### `POST kind: "accessory"`

```json
{
  "kind": "accessory",
  "name": "火箭兵團 皮長卡盒(日)",
  "barcode": "4521329431758",
  "type": "ACCESSORY",
  "setCode": "M6a",
  "needsBuyback": true,
  "buybackPrice": 12.5,
  "targetBuybackQty": 4,
  "price": 0,
  "stock": 0
}
```

- `type` 省略或空白時存成 `ACCESSORY`。
- `setCode` 省略、空白或 `null` 時存成 `null`。
- 也可以在這個 `kind` 直接建立 `FOOD_BEVERAGE` 或其他非單卡類型。

`POST kind: "sealed"` 本來就可以寫 `type` 與 `setCode`（飲品／零食走這條）。這次沒有改它的規則，並同樣接受 `needsBuyback`。

### `PATCH /api/admin/products/:id`（目前類型是 `ACCESSORY`）

只有請求裡真的有 `type` 或 `setCode` 這兩個鍵才會改它們。省略則保留。這是為了現有配件編輯表單：它還沒送這兩個欄位，不能在 Web 加上控制項之前把已寫入的系列編號清掉。

要清除系列編號，送 `setCode: null` 或 `setCode: ""`。

目前類型不是 `SINGLE` 也不是 `ACCESSORY` 時（封盒、補充包、禮盒、飲品／零食等），仍走原來的卡盒更新：`type` 省略則保留現有類型，`setCode` 省略會清成 `null`。這是既有行為。

### 畫面上還沒有的控制項

配件**建立**表單與配件**編輯**對話框目前仍然沒有商品類型、系列編號下拉。飲品／零食因為走卡盒表單，所以已經有這兩個欄位。這是畫面缺口，不是缺欄。Web 加上控制項後，用上面的 JSON 即可讀寫。這份 PR 沒有新增系列編號的 `TaxonomyOption` 種子；生產環境若只有 `PRODUCT_TYPE` 列，下拉仍會是空的，那是另一項資料問題。

CSV 匯入亦會把配件列的 `setCode` 寫進 `Product.setCode`，規則與其他非單卡相同。沒有系列編號就留空，不會改成 `OTHER`。
