# POS 訂貨（落訂）與出庫 FIFO

這份是給 Web Engineer 實作 POS 的合約。後端只提供 API、schema 同測試，沒有 POS 畫面。

**先不要合併。** 這份改動沒有對 production、preview 或任何線上資料庫執行 migration，也沒有改 `DATABASE_URL`、`DATABASE_URL_UNPOOLED`、`CRON_SECRET` 或任何 Vercel 環境變數。Boss 接受之前，不要執行 `npm run db:migrate`，也不要部署這份程式到會讀到新欄位的環境。

Migration：`prisma/migrations/20261202120000_pos_special_order_fifo/migration.sql`。它只加表，不改網店 `Order`，也不會把現有 `ProductVariant.stock` 自動拆成批次。

測試不會建立 Stripe Checkout，也不會收款或退款。

## 這不是網店預購

網店預購維持 `docs/phase2-api.md`：`Order.kind = PREORDER`、暫時 50% 訂金（`PREORDER_DEPOSIT_RATE`）、按 `depositPaidAt` cut-單、到貨 14 日尾款、30 日沒收、Stripe 或轉帳。這份合約**不讀** `PREORDER_DEPOSIT_RATE`，也不會在落訂套用 50%。

| | 網店預購 | POS 訂貨（落訂） |
| --- | --- | --- |
| 資料 | `Order` + `PreorderPhase` | `PosSpecialOrder` |
| 識別 | `kind: "PREORDER"` | `kind: "POS_SPECIAL_ORDER"` |
| 誰建立 | 已登入會員經 `POST /api/checkout` | 職員經 POS API |
| 訂金 | 商品金額的暫時 50%，可用環境變數覆寫 | 沒有預設比率。見下一節 |
| 付款 | Stripe Checkout 或轉帳憑證 | 只記帳。付款方式是現有收銀的 `CASH`、`PAYME`、`FPS`、`CARD` |
| 庫存 | 預購不扣現貨 | 建立、收訂金、標記可取都不扣。結清時預設也不扣 |
| 積分 | 尾款付清並完成訂單才入帳 | 不入積分 |

`FPS` 在這裡只是收銀付款方式的名稱，與網店轉帳那組收款資料無關。回應不會帶 FPS ID、銀行名稱或戶口號碼。

落訂可以掛已有的 `ProductVariant`，也可以只寫貨品名稱（尚未有 SKU）。它不使用 `ProductVariant.isPreorder`。

## 訂金：沒有預設比率

Boss 尚未指定落訂訂金百分比。API 不會假設一個百分比，包括不會假設 50%。

建立落訂單時，三擇一：

1. 職員在這張單填 `depositHkd`（可以是 0）。`depositRate` 會是 `null`。
2. 職員在這張單填 `depositRate`（大於 0、小於或等於 1 的小數）。訂金 = `round(貨品金額仙數 × rate)`，尾款是餘額。
3. 兩者都省略時，才讀環境變數 `SPECIAL_ORDER_DEPOSIT_RATE`。未設定、空白、`0`、或不是上述小數，都當作**未設定**，回 `400 DEPOSIT_UNSET`。這份 PR 不設定該變數。

兩者都填時，金額必須和比率算出的訂金差在 1 仙以內，否則 `400 RATE_AMOUNT_MISMATCH`。

`depositHkd` 若有填，就以金額為準，不會改用環境變數。所以 explicit `0` 代表這張單不收訂金，即使日後環境變數有值也一樣。

金額用與 Phase 2 相同的仙數：`Math.round(hkd * 100)`。下面 JSON 裡的金額只是請求形狀的例子，**不是**店方的訂金比率或收費政策。

貨品金額是各行的 `round(單價) × 數量` 再相加。訂金不可以高於貨品金額。沒有運費、手續費或訂金以外的費用欄位；這份合約不新增任何費用百分比。

## 認證

職員端點要 Auth.js session，而且 `role` 是 `ADMIN`。未登入 `401 UNAUTHENTICATED`，已登入但不是管理員 `403 FORBIDDEN`。`/pos` 頁面本身已有 middleware，但 API 仍會再檢查。

客人端點要已登入。只返回 `userId` 等於本人的落訂單。查別人的 `userId` 回 `403 FORBIDDEN`。單張不屬於本人，或這張單沒有掛會員，回 `404 NOT_FOUND`（不透露是否存在）。

客人不能建立、改單、收訂金或結清。門市若沒有把 `userId` 填上，客人在帳戶裡看不到這張單；職員仍可用電話或姓名搜尋。

會員搜尋沿用現有 `GET /api/admin/users?search=`（管理員）。這份合約不新增會員折扣或積分兌換。

## 落訂狀態

| 狀態 | 意思 | 庫存 |
| --- | --- | --- |
| `OPEN` | 已開單，尚未記下訂金 | 不扣、不留貨 |
| `DEPOSIT_HELD` | 已記下訂金（金額可以是 0） | 不扣、不留貨 |
| `READY` | 職員標記可取。可跳過，直接結清 | 不扣、不留貨 |
| `SETTLED` | 已記下尾款。終態 | 只有 `allocateStock: true` 才扣現貨 |
| `CANCELLED` | 已取消。終態 | 不扣。取消不會把庫存加回，因為之前沒有扣 |

允許的轉移：

- `OPEN` → `DEPOSIT_HELD`（`POST .../deposit`）
- `DEPOSIT_HELD` → `READY`（`POST .../ready`）
- `DEPOSIT_HELD` 或 `READY` → `SETTLED`（`POST .../settle`）
- `OPEN`、`DEPOSIT_HELD` 或 `READY` → `CANCELLED`（`POST .../cancel`）

`OPEN` 可以改客人、貨品和訂金。收了訂金之後只可以改客人資料和備註。`SETTLED` 和 `CANCELLED` 不能再改。

`outstandingHkd` 是衍生值，不入庫：未結清時是未收訂金加未收尾款；結清或取消後是 0。取消時的 `depositRefundHkd` 是另一個欄位，不算進 `outstandingHkd`。

`stockEffect` 是 `NONE` 或 `ALLOCATED`。`ALLOCATED` 只出現在已結清而且當次結清要求扣庫存。

## 職員：落訂單

### `POST /api/pos/special-orders`

`201`

```json
{
  "customerName": "陳大文",
  "customerPhone": "91234567",
  "pokemonId": "",
  "email": "",
  "userId": null,
  "note": "要日版",
  "depositHkd": 80,
  "items": [
    { "variantId": "variant-id", "name": "特典盒", "sku": "BOX-1", "quantity": 1, "unitPrice": 200 }
  ]
}
```

`variantId` 可省略或 `null`。`userId` 若有值，必須是現有 `User.id`，否則 `404 USER_NOT_FOUND`。規格不存在是 `404 VARIANT_NOT_FOUND`。客人姓名必填。電話、Pokémon ID、電郵、會員可以空。數量是 1 到 9999 的整數。JSON 數字不要傳字串。

成功：

```json
{
  "order": {
    "id": "...",
    "kind": "POS_SPECIAL_ORDER",
    "status": "OPEN",
    "customer": { "userId": null, "name": "陳大文", "phone": "91234567", "pokemonId": "", "email": "" },
    "items": [
      { "id": "...", "variantId": "variant-id", "name": "特典盒", "sku": "BOX-1", "quantity": 1, "unitPrice": 200, "lineTotalHkd": 200 }
    ],
    "merchandiseHkd": 200,
    "depositRate": null,
    "depositHkd": 80,
    "balanceHkd": 120,
    "depositPaidHkd": 0,
    "balancePaidHkd": 0,
    "depositRefundHkd": null,
    "outstandingHkd": 200,
    "depositMethod": null,
    "balanceMethod": null,
    "depositPaidAt": null,
    "readyAt": null,
    "settledAt": null,
    "cancelledAt": null,
    "allocateStock": false,
    "stockEffect": "NONE",
    "note": "要日版",
    "payments": [],
    "createdAt": "2026-12-02T06:00:00.000Z",
    "updatedAt": "2026-12-02T06:00:00.000Z"
  }
}
```

上面的 80 和 200 只說明欄位怎樣減，不是建議收費。

### `GET /api/pos/special-orders`

Query：`status`、`phone`（電話包含）、`q`（姓名、電話、Pokémon ID、電郵）、`page`（預設 1）、`limit`（預設 50，最大 100）。

```json
{ "orders": [], "page": 1, "limit": 50, "total": 0 }
```

### `GET /api/pos/special-orders/:id`

`{ "order": { } }`。找不到是 `404 NOT_FOUND`。

### `PATCH /api/pos/special-orders/:id`

欄位都可選，形狀與建立相同。只可在 `OPEN` 改 `items`、`depositHkd`、`depositRate`。`depositRate: null` 表示改回「只記金額」。已收訂金之後改貨品或訂金是 `409 INVALID_STATUS`。

### `POST /api/pos/special-orders/:id/deposit`

只接受 `OPEN`。`amountHkd` 必須等於單上的 `depositHkd`，否則 `409 AMOUNT_MISMATCH`。不呼叫 Stripe，不扣庫存。

```json
{ "amountHkd": 80, "method": "CASH", "note": "" }
```

`method` 是 `CASH`、`PAYME`、`FPS`、`CARD`。成功後 `status` 為 `DEPOSIT_HELD`，`payments` 多一筆 `purpose: "DEPOSIT"`。

### `POST /api/pos/special-orders/:id/ready`

只接受 `DEPOSIT_HELD`。body 可以是 `{}` 或 `{ "note": "已到貨" }`。`note` 會覆寫職員備註。

### `POST /api/pos/special-orders/:id/settle`

接受 `DEPOSIT_HELD` 或 `READY`。`amountHkd` 必須等於 `balanceHkd`。

```json
{ "amountHkd": 120, "method": "PAYME", "allocateStock": false, "allowUntracked": false, "note": "" }
```

`allocateStock` 省略等於 `false`。`false` 時不改 `ProductVariant.stock`，也不寫出庫批次。這張單不會變成 `PosSale`，也不會變成網店 `Order`，不入損益、不入積分。

`allocateStock: true` 時，每一行都必須有 `variantId`，否則 `400 STOCK_VARIANT_REQUIRED`，狀態不變。扣庫存的規則與下面的嚴格出庫相同，而且和改狀態在同一個 transaction：批次不夠或庫存不夠會整張回滾。`allowUntracked` 省略等於 `false`。

成功：

```json
{
  "order": { "status": "SETTLED", "stockEffect": "NONE", "outstandingHkd": 0 },
  "inventory": { "allocated": false, "lines": [] }
}
```

有扣庫存時 `stockEffect` 是 `ALLOCATED`，`inventory.allocated` 是 `true`，`lines` 每一行有 `variantId`、`quantity`、`takes`（`{ lotId, quantity }`，最舊批次在前）、`untrackedQuantity`、`stock`、`trackedRemaining`、`untracked`。

### `POST /api/pos/special-orders/:id/cancel`

```json
{ "depositRefundHkd": 0, "note": "" }
```

- 尚未收訂金：`depositRefundHkd` 可省略，或必須是 0。記下的退訂金額是 0。
- 已收訂金：`depositRefundHkd` 必填，0 到已收訂金之間（以仙比較）。API **不決定**全退、部分退或沒收，只記下職員申報的金額。不呼叫 Stripe，不寫收銀開支，也不動錢箱。

已結清不能取消。

## 客人

### `GET /api/account/special-orders`

### `GET /api/account/special-orders/:id`

形狀與職員相同，但沒有 `note`，付款物件也沒有 `note`。客人看得到狀態、貨品、訂金、尾款和付款方式。

Query 只接受 `status`、`page`、`limit`。`?userId=` 若不是本人，`403`。

## 出庫 FIFO

`ProductVariant.stock` 仍然是可賣數量，網店和收銀都讀它。批次是這個數量裡面「已知從哪一次入庫來」的部分。

不變式：FIFO 寫入之後，`trackedRemaining = sum(remaining)` 不會大於 `stock`。`untracked = stock - trackedRemaining`。`drift = max(0, trackedRemaining - stock)` 是「庫存已被別的路徑扣掉、但批次還沒記」的差額。

分配規則：

1. 只看 `remaining > 0` 的批次。
2. `receivedAt` 由早到晚，相同時間再比 `id` 字串。
3. 先把 `drift` 從最舊批次核銷掉。核銷寫 `reason: "ADJUSTMENT"`，**不**再減 `stock`。備註固定是「庫存少於批次剩餘，差額按最舊批次核銷（不改庫存數字）」。
4. 然後才扣這一次要出的數量，仍然是最舊優先。
5. `GET` 只查詢，不核銷。要核銷用 `POST /api/pos/inventory/reconcile`，或任何會寫出庫的請求（它們會先核銷再出庫）。

`unitCost` 只在來源本身已有成本時填：進貨用 `PosReceipt.unitCost`，收卡用 `PosBuyback.unitBuyPrice`。沒有成本就 `null`。這不是售價、會員價或批發價。出庫**不會**改 `PosSaleItem.unitCost`，損益表仍用收銀時職員輸入的成本。

Migration 不會替舊庫存編造入庫時間。那些數量保持 untracked，直到職員自己入批次。

### `GET /api/pos/inventory/lots?variantId=`

管理員。`includeEmpty=1` 才包含 `remaining = 0`。批次依 FIFO 次序。

```json
{
  "variantId": "...",
  "stock": 10,
  "trackedRemaining": 8,
  "untracked": 2,
  "drift": 0,
  "lots": [
    {
      "id": "...",
      "variantId": "...",
      "receivedAt": "2026-11-01T00:00:00.000Z",
      "quantity": 8,
      "remaining": 8,
      "unitCost": 32,
      "source": "RECEIPT",
      "sourceId": "...",
      "note": "",
      "createdAt": "2026-11-01T00:00:00.000Z"
    }
  ]
}
```

`source` 是 `RECEIPT`、`BUYBACK`、`ADJUSTMENT`、`OPENING`。

### `POST /api/pos/inventory/lots`

管理員。公開建立只接受 `ADJUSTMENT`（省略時的預設）或 `OPENING`。`RECEIPT` 和 `BUYBACK` 由下面的現有收銀流程寫入，手傳這兩個來源是 `400 SOURCE_RESERVED`。

```json
{
  "variantId": "...",
  "quantity": 4,
  "receivedAt": "2026-12-02T02:00:00.000Z",
  "unitCost": null,
  "source": "OPENING",
  "sourceId": null,
  "note": "",
  "adjustStock": false
}
```

- `adjustStock` 省略等於 `true`：批次 `remaining` 增加，同時 `stock` 增加同一數量。
- `adjustStock: false`：只補批次，不改 `stock`。用在舊庫存。補完之後批次剩餘不可以超過 `stock`，否則 `409 LOTS_EXCEED_STOCK`。
- `receivedAt` 省略等於伺服器現在時間。FIFO 用這個時間，不是 `createdAt`。
- 同一個 `source` + `sourceId` 再傳一次是 `409 DUPLICATE_LOT`。不傳 `sourceId` 就每次新開一批。

`201` 的回應有 `lot`、`stock`、`trackedRemaining`、`untracked`、`drift`、`idempotent: false`。

### `POST /api/pos/inventory/outbound`

管理員。嚴格出庫：`stock` 必須夠，否則 `409 INSUFFICIENT_STOCK`，庫存和批次都不變。批次不夠而且 `allowUntracked` 不是 `true` 時，`409 INSUFFICIENT_LOTS`，同樣不寫入。

```json
{
  "variantId": "...",
  "quantity": 2,
  "reason": "ADJUSTMENT",
  "allowUntracked": false,
  "posSaleId": null,
  "specialOrderId": null
}
```

`reason` 可是 `ADJUSTMENT`（預設）、`POS_SALE`、`SPECIAL_ORDER`。這個端點**會**減 `stock`。不要對同一件貨再呼叫 `POST /api/pos/sales`，否則庫存會減兩次。

成功：

```json
{
  "variantId": "...",
  "quantity": 2,
  "heal": [],
  "takes": [{ "lotId": "...", "quantity": 2 }],
  "untrackedQuantity": 0,
  "stock": 8,
  "trackedRemaining": 6,
  "untracked": 2
}
```

`takes` 是這次出庫，最舊在前。`heal` 是出庫前先核銷的差額。`untrackedQuantity` 是這次數量裡沒有批次、從 untracked 庫存扣的部分。

### `POST /api/pos/inventory/reconcile`

```json
{ "variantId": "..." }
```

只核銷 `drift`，不減 `stock`。沒有差額時 `healed: false`、`takes: []`。可以重複呼叫。

## 現有收銀怎樣接上 FIFO

這些路徑在 FIFO 資料表尚未建立時保持原本行為，不會因為新表不存在而失敗。

| 路徑 | 庫存 | 批次 |
| --- | --- | --- |
| `POST /api/pos/sales` | 與以前相同：有 SKU 就扣 `stock`，扣到 0 為止，不夠也不會讓收銀失敗 | 盡力扣最舊批次。表不在、或批次不夠，收銀仍然成功。回應多了 `inventory` |
| `DELETE /api/pos/sales?id=` | 與以前相同：把該行數量加回 `stock` | 只把這張單的 `POS_SALE` 分配加回原批次。核銷差額不會加回。回應多了 `inventory` |
| `POST /api/pos/receipts` | 與以前相同：`stock` 增加，並更新售價 | 盡力開 `RECEIPT` 批次，`unitCost` 用這筆進貨成本，不再加第二次 `stock`。失敗時 `lot` 是 `null`，進貨本身仍成功 |
| `DELETE /api/pos/receipts?id=` | 刪進貨並扣回 `stock` | 該批次若已有出庫，`409 LOT_ALREADY_ALLOCATED`，進貨和庫存都不改 |
| `POST /api/pos/buyback` | 與以前相同 | 盡力開 `BUYBACK` 批次，`unitCost` 是當次收購價。回應多了 `lot` |
| `DELETE /api/pos/buyback?id=` | 與以前相同 | 該批次若已有出庫，`409 LOT_ALREADY_ALLOCATED`，收卡不撤銷 |

`POST /api/pos/sales` 的 `inventory`：

```json
{
  "fifo": true,
  "lines": [
    {
      "sku": "BOX-1",
      "quantity": 1,
      "takes": [{ "lotId": "...", "quantity": 1 }],
      "heal": [],
      "untrackedQuantity": 0,
      "stockAfter": 4
    }
  ]
}
```

表未就緒時 `fifo` 是 `false`，`lines` 是 `[]`，但 `stock` 仍會按舊規則變更。沒有 SKU 的行與以前一樣不改庫存。

網店 `POST /api/checkout`、預購 cut-單、到貨、尾款、沒收**沒有**改，也不讀批次表。標準單扣 `stock` 之後，`drift` 可能大於 0。下一次 FIFO 寫入或 `reconcile` 會把差額算到最舊批次，不會再減一次 `stock`。預購仍然不扣現貨。

## 錯誤碼

成功以外的 JSON 是 `{ "error": "中文說明", "code": "..." }`。現有收銀端點若原本只有 `error`，只有新的拒絕情況才加上 `code`。

| HTTP | code | 何時 |
| --- | --- | --- |
| 401 | `UNAUTHENTICATED` | 未登入 |
| 403 | `FORBIDDEN` | 不是管理員，或客人查別人的落訂單 |
| 503 | `DATABASE_UNAVAILABLE` | 沒有 `DATABASE_URL` |
| 503 | `MIGRATION_REQUIRED` | 新表還沒建立 |
| 404 | `NOT_FOUND` | 沒有這張落訂單或進貨 |
| 404 | `USER_NOT_FOUND` | `userId` 不是現有會員 |
| 404 | `VARIANT_NOT_FOUND` | 沒有這個規格 |
| 400 | `VALIDATION` | 格式、付款方式、備註、布林欄 |
| 400 | `CUSTOMER_NAME_REQUIRED` | 沒有客人姓名 |
| 400 | `EMPTY_ITEMS` | 沒有貨品 |
| 400 | `ITEM_INVALID` | 貨品名稱、數量或單價不正確 |
| 400 | `DEPOSIT_UNSET` | 沒填訂金，而且沒有可用的 `SPECIAL_ORDER_DEPOSIT_RATE` |
| 400 | `DEPOSIT_EXCEEDS_TOTAL` | 訂金高於貨品金額 |
| 400 | `RATE_INVALID` | 比率不是大於 0 且小於或等於 1 |
| 400 | `RATE_AMOUNT_MISMATCH` | 金額和比率對不上 |
| 400 | `QUANTITY_INVALID` | 入庫或出庫數量不是正整數 |
| 400 | `SOURCE_RESERVED` | 手開批次用了 `RECEIPT` 或 `BUYBACK` |
| 400 | `REFUND_REQUIRED` | 已收訂金，取消時沒填 `depositRefundHkd` |
| 400 | `REFUND_EXCEEDS_DEPOSIT` | 退訂金額高於已收訂金，或未收訂金卻填了大於 0 |
| 400 | `STOCK_VARIANT_REQUIRED` | 要扣庫存，但有一行沒有規格 |
| 409 | `INVALID_STATUS` | 狀態不允許這個動作，或狀態剛被別人改了 |
| 409 | `AMOUNT_MISMATCH` | 實收訂金或尾款不等於單上的金額 |
| 409 | `INSUFFICIENT_STOCK` | 嚴格出庫時 `stock` 不夠 |
| 409 | `INSUFFICIENT_LOTS` | 嚴格出庫時批次不夠，而且不允許 untracked |
| 409 | `LOTS_EXCEED_STOCK` | 不增加庫存的入庫會使批次剩餘超過 `stock` |
| 409 | `DUPLICATE_LOT` | 同一個來源編號已經有批次 |
| 409 | `LOT_ALREADY_ALLOCATED` | 進貨或收卡的批次已經出過庫，不能刪或撤銷 |
| 500 | `INTERNAL` | 未預期的失敗 |

## 仍要 PM 或 Boss 接受的假設

1. 落訂與網店預購分開儲存。不共用 cut-單、14 日、30 日或 50% 訂金。
2. 店方還沒有落訂訂金比率。未設定 `SPECIAL_ORDER_DEPOSIT_RATE` 時，職員必須每張單填 `depositHkd`。`0` 代表這張單不收訂金。這份 PR 不填比率。
3. 落訂在結清之前不留貨、不扣庫存。貨若已在貨架上，應走正常收銀，而不是落訂。這個分界 Boss 尚未親口確認。
4. 結清預設不扣庫存。只有職員傳 `allocateStock: true` 才按 FIFO 扣現貨。結清不產生收銀單、網店訂單、積分或損益。
5. 取消時退多少由職員填寫。API 不訂全退或沒收，也不動錢箱。
6. 客人帳戶只看得到掛了自己 `userId` 的落訂單。客人回應不含 `note`。沒有另外的內部備註欄；職員寫在 `note` 的內容只出現在職員 API。
7. 舊庫存不會自動變成批次。要嘛用 `OPENING` 且 `adjustStock: false` 補，要嘛繼續當 untracked。
8. 網店標準單仍只改 `stock`。因此在有人補了批次之後，網店銷售會造成 `drift`，要等下一次 FIFO 寫入才核銷到最舊批次。
9. 收銀單在批次不夠時仍然成交，和現在「沒有庫存也可以入帳」一致。嚴格出庫端點則會拒絕。
10. 進貨或收卡一旦有出庫，就不能刪除或撤銷該筆入庫。
11. 沒有新增回收勾選、配件類型、會員折扣、積分兌換率、客服電郵或 FPS／銀行收款資料。`ProductVariant.buybackPrice` 與 `targetBuybackQty` 維持原意。

## 這份 PR 故意沒做的事

- 不合併，不在任何 live database 跑 migration，不改 Vercel env。
- 不改網店預購的訂金、cut-單、到貨、尾款或沒收。
- 不做 POS 三欄版面、掛單、取單、數字鍵或收款畫面。
- 不在測試裡向 Stripe 收款或退款。
- 不改 PR #47、#50、#1、draft #4、Soft #45、#46 的範圍。
