# Phase 2 API / schema contract

POS 訂貨（落訂）和出庫 FIFO 不是這份網店預購合約，見 `docs/pos-special-order-fifo.md`。網店預購仍然是暫時 50% 訂金、按 `depositPaidAt` cut-單、到貨／尾款／沒收。下面的行為不變。

Web Engineer 可以照這份實作商店前台。後端已接上現有 Order、User、ProductVariant、Stripe Checkout 與 Auth.js session。這份 PR **沒有**對 production、preview 或任何線上資料庫執行 migration，也沒有改 Vercel 環境變數。

部署順序：Boss 接受之後，先套用 migration，再部署這份程式。Prisma 會讀取新欄位；欄位未建立時，訂單列表會失敗。

## 積分

2026-12-02 客戶覆核已取代本節舊的「每 HK$10 1 分、單一會員、未定兌換率」。可寄給 PM 的短約在 `docs/points-2026-12-02.md`。本節與那份短約一致。沒有會員折扣，不填客服電郵或 FPS／銀行戶口。

### 預設關閉

環境變數 `MEMBERSHIP_POINTS_OPEN` **未設定，或不是恰好 `1`，就是關閉**。`true`、`yes`、`0`、空字串都是關閉。這份變更不寫入 Vercel。

關閉時：

- 顧客不能累積。訂單改成 `COMPLETED` 不會寫 `EARN`。
- 已登入的 `GET /api/account/points` 不回餘額、近期帳本、賺取規則或可抵扣金額。未登入仍是 `401`。查別人仍是 `403`。
- `pointsToRedeem` 大於 0 時，`POST /api/checkout` 回 `400`，不會建立 Stripe Session。
- 退款仍記 `OrderRefund`，但不追加扣回列，餘額凍結。
- 管理員仍可讀帳本與 `User.points`。不會刪除或改寫 `PointsLedgerEntry`。

之後要打開：在接受本約之後，把該變數設成 `1`。不需要再改賺取或抵扣公式。

### 賺取（只在打開之後）

`floor(eligible_hkd / 100)`。HK$99.99 是 0 分，HK$100 是 1 分，HK$250 是 2 分。分母用港幣金額，先以與 Stripe 相同的 `Math.round(hkd * 100)` 轉成仙，再 `floor(cents / 10000)`。

可計消費不包括：

- 運費 `shippingFee`
- 代購手續費 `proxyFee`（結帳沒傳就是 0）
- 指定特價品。`ProductVariant.designatedSale` 預設 `false`。下單時複製到 `OrderItem.designatedSale`，之後改商品旗標不會回寫舊單。

只在訂單**完成**（取貨或確認收貨，`Order.status = COMPLETED`）而且已經付款之後入帳。付款、結帳、`PAID`、`SHIPPED` 都不會入帳。訪客訂單（沒有 `userId`）不入帳。

預購要尾款已付，才會在標記完成時入帳。入帳金額是剩餘的可計商品金額，不是訂金。

### 帳本

`PointsLedgerEntry` 只追加：

| type | delta |
| --- | --- |
| `EARN` | 正 |
| `CLAWBACK` | 負 |
| `EXPIRE` | 負 |
| `ADJUST` | 後台調整，可正可負 |

`User.points` 是帳本餘額的快取。餘額 API 以帳本為準。Migration 會把現有非 0 的 `User.points` 寫成一筆 `ADJUST`（`opening:<userId>`），不會改原本的數字。

沒有欠債。扣回或負向調整都不會令餘額低於 0。扣不到的部分放在退款的 `pointsShortfall`，不是一筆待收債務。

### 退款扣回

積分打開之後，退款後這張訂單仍可保留的積分是 `floor(剩餘可計金額 / 該筆入帳所用的門檻)`，再跟當初賺到的積分取較小值。新入帳的門檻是 HK$100。2026-12-01 Phase 2 已經寫入、備註或金額對得上「每 HK$10 1 分」的列，扣回仍用 HK$10，**不會改那一列的 `delta`**。

積分關閉時不寫扣回。

實際扣回只會吃掉**這張訂單**仍未被過期或扣回的積分，不會拿去扣其他訂單後來賺到的分數。

| 情況 | 結果 |
| --- | --- |
| 完成前退款 | 不寫扣回。之後完成時按剩餘可計金額入帳。 |
| 部分退款（新規則） | 例如 HK$1000 賺 10。退 HK$400 後剩 HK$600，保留 6，扣 4。HK$250 賺 2，退 HK$100 後剩 HK$150，保留 1，扣 1。 |
| 舊列 | 已入帳 HK$100 得 10 分的列維持 10 分。退 HK$40 後仍按 HK$10 保留 6、扣 4。不會改成 `floor(100/100)=1`。 |
| 12 月 31 日已過期之後才退款 | 應扣的分數已經不在帳上。`applied = 0`，`pointsShortfall` 記下沒扣到的數量，餘額不變，不產生負數。 |
| 過期之後又有新積分 | 舊單的扣回不會拿走新單的分數。 |

`POST /api/admin/orders/:id/refunds` 只記帳，不呼叫 Stripe Refunds，測試也不會扣款。

### 每年 12 月 31 日清零

香港時間 12 月 31 日 23:59:59.999，未使用積分全部清零。因為是整戶清零，前台「即將於 12 月 31 日到期」的數量就是**目前餘額**。1 月 1 日之後新賺的分數，到期日是下一個 12 月 31 日。

重跑同一年是冪等的（`expire:<userId>:<year>`）。

### `GET /api/account/points`

要登入。不接受查別人。`?userId=` 若存在且不是本人，回 `403`。未登入 `401`。

關閉時，已登入回：

```json
{
  "open": false,
  "earnEnabled": false,
  "redemptionEnabled": false,
  "tier": null,
  "tiersApply": false
}
```

沒有 `balance`、`recent`、`earnRule`、`tierSpendHkd`。

打開之後才回餘額。`recent` 最多 10 筆，只屬於登入者。`tier` 在門檻未生效時是 `null`。

```json
{
  "open": true,
  "earnEnabled": true,
  "balance": 1,
  "expiringPoints": 1,
  "expiresOn": "2026-12-31",
  "timezone": "Asia/Hong_Kong",
  "earnRule": { "pointsPerBlock": 1, "eligibleHkdPerBlock": 100, "rounding": "floor" },
  "redemptionEnabled": true,
  "redemption": { "hkdPerPoint": 1, "enabled": true },
  "tier": null,
  "tiersApply": false,
  "tierSpendHkd": 100,
  "recent": [
    { "id": "...", "type": "EARN", "delta": 1, "orderId": "...", "note": "floor(100 / 100)", "createdAt": "..." }
  ]
}
```

### 抵扣

打開之後，1 分 = HK$1。`pointsToRedeem` 必須是 0 或以上的整數。抵扣不能超過餘額，也不能超過今次應付金額（標準單全額，或預購今次訂金）。應付金額先減去這個港幣數，再建立 Stripe Session 或轉帳應付額。商品列的可計金額不因抵扣而改寫，所以賺取公式不變。

關閉時任何正數都是 `400`：`會員積分暫停，暫時不能抵扣。` 不會呼叫 Stripe。

抵扣寫入一筆負向 `ADJUST`（`redeem:<orderId>`），不修改舊的 `EARN` 列。測試不向 Stripe 收款。

### 會員卡門檻

金卡、黑卡、鑽石卡按**消費額度**升級，不按積分。消費額度是已完成且已付款訂單的可計商品金額（同樣排除運費、代購手續費、指定特價；預購在完成時計剩餘可計商品，不計訂金；訪客為 0）。

三個門檻沒有預設港幣金額。未三個都設定，或只設定其中一部分，`tiersApply` 是 `false`，任何人的 `tier` 都是 `null`。三個都設定時必須嚴格遞增：金卡 < 黑卡 < 鑽石卡，否則 `400` 且不寫入。低於金卡門檻不發會員卡，沒有第四個等級。

`GET` 與 `PUT /api/admin/membership-tiers` 都要管理員。未登入 `401`，非管理員 `403`。

`PUT` 正文必須同時有三個鍵。未設定用 `null`，不能省略，也不能用 `0` 代表未設定。只接受 JSON number 或 `null`。金額要大於 0，最多兩位小數。

```json
{ "goldHkd": null, "blackHkd": null, "diamondHkd": null }
```

只設定金卡、其餘維持未設定（會保存，但不會套用任何卡）：

```json
{ "goldHkd": 1000, "blackHkd": null, "diamondHkd": null }
```

讀取與成功寫入的形狀：

```json
{
  "goldHkd": null,
  "blackHkd": null,
  "diamondHkd": null,
  "tiersApply": false,
  "partial": false,
  "basis": "eligible_completed_spend",
  "currency": "HKD",
  "tiers": ["金卡", "黑卡", "鑽石卡"],
  "storageReady": true,
  "persisted": false
}
```

`partial` 在只設定了一或兩個門檻時為 `true`。`storageReady: false` 表示門檻資料表尚未建立（這份 PR 沒有對 production 或 preview 執行 migration）；此時數值仍是 `null`，`tiersApply` 仍是 `false`。`PUT` 在資料表不存在或未設定 `DATABASE_URL` 時回 `503`，不會假裝已保存。

### 既有餘額

Phase 2 於 2026-12-01 上線時帳本是空的。2026-12-02 約 14:10（香港時間）的 production 唯讀檢查仍是 0 列 `PointsLedgerEntry`。合併前仍可能有人入帳，不能假設一直是空的。

建議，合併前要 PM／Boss 接受：

- 已入帳的列原樣留下，包括按每 HK$10 1 分入帳的列。
- 關閉期間凍結：不累積、不抵扣、不向顧客顯示餘額、退款不追加扣回。
- 打開之後不追溯換算。新單用每 HK$100 1 分。舊單若日後退款，仍用該單自己的 HK$10 門檻計算可保留積分。

不要為了換算而 `UPDATE` 或 `DELETE` 舊列。

公開條款頁 `/membership` 已改為暫停、每 HK$100 1 分、1 分可抵 HK$1，以及門檻未設定前不套用會員卡。預購訂金暫時仍是 50%。

## 結帳：Stripe 或轉帳

`POST /api/checkout`

```json
{
  "items": [{ "variantId": "...", "quantity": 1 }],
  "email": "member@example.com",
  "shippingMethod": "PREPAID",
  "paymentMethod": "STRIPE",
  "proxyFee": 0
}
```

`paymentMethod` 可省略，省略就是 `STRIPE`，跟現有購物車一樣。也接受 `TRANSFER`、`FPS`、`BANK`，後兩者會存成 `TRANSFER`。

`shippingMethod` 仍是 `PREPAID`、`PICKUP`、`COD`。舊的 `pickup: true` 仍可用。

Stripe 回應仍有 `url`。Session 一律 `managed_payments.enabled = false`（標準單、預購訂金、預購尾款都走 `storefrontCheckoutSessionParams`）。測試不會向 Stripe 扣款。

```json
{ "url": "https://checkout.stripe.com/...", "paymentMethod": "STRIPE", "kind": "STANDARD", "orderId": "...", "chargeNowHkd": 430, "balanceHkd": 0 }
```

轉帳必須已登入，而且要有資料庫。不會建立 Stripe Session。訂單是 `PENDING`。標準轉帳單會先扣庫存，24 小時未入帳就取消並把庫存加回。上傳憑證**不會**延長這 24 小時。

```json
{
  "paymentMethod": "TRANSFER",
  "kind": "STANDARD",
  "orderId": "...",
  "paymentId": "...",
  "status": "PENDING",
  "amountDue": 400,
  "currency": "hkd",
  "payee": {
    "fpsId": "（待 Boss 提供 FPS ID）",
    "fpsPayeeName": "（待 Boss 提供收款人名稱）",
    "bankAccountName": "（待 Boss 提供戶口名稱）",
    "bankName": "（待 Boss 提供銀行）",
    "bankAccountNumber": "（待 Boss 提供戶口號碼）",
    "placeholder": true
  },
  "proof": {
    "required": true,
    "uploadPath": "/api/checkout/transfer-proof",
    "contentTypes": ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    "maxBytes": 5242880
  },
  "expiresAt": "2026-12-01T00:00:00.000Z",
  "cancelIfUnpaidAfterHours": 24
}
```

環境變數未設定時，收款資料就是上面這些佔位字。程式不會發明 FPS ID 或銀行戶口。

| 變數 | 未設定時 |
| --- | --- |
| `FPS_ID` | `（待 Boss 提供 FPS ID）` |
| `FPS_PAYEE_NAME` | `（待 Boss 提供收款人名稱）` |
| `BANK_ACCOUNT_NAME` | `（待 Boss 提供戶口名稱）` |
| `BANK_NAME` | `（待 Boss 提供銀行）` |
| `BANK_ACCOUNT_NUMBER` | `（待 Boss 提供戶口號碼）` |

### 上傳憑證

`POST /api/checkout/transfer-proof`，`multipart/form-data`，要登入，而且付款必須屬於本人。

| 欄位 | 說明 |
| --- | --- |
| `paymentId` | 結帳或尾款回應的 id |
| `file` | JPG、PNG、WebP 或 PDF，最大 5MB。內容與 Content-Type 都要對得上。 |

憑證存在 `OrderPayment.proofData`，沒有公開網址，也不需要新的 production secret。下載要登入：

`GET /api/admin/orders/:orderId/transfer-proof?paymentId=...`

本人或管理員可以下載。回應是附件，不是 JSON。

### 職員確認入帳

`POST /api/admin/orders/:orderId/confirm-transfer`

```json
{ "paymentId": "可省略；若有多筆未完成轉帳則必填" }
```

沒有憑證會 `400`。超過 24 小時的標準單或訂金會 `409`，不能再入帳。確認不會呼叫 Stripe。

## 預購

`ProductVariant.isPreorder` 預設 `false`。設旗標：

`PATCH /api/admin/variants/:variantId`

```json
{ "designatedSale": false, "isPreorder": true }
```

預購必須登入。一張預購單只能有同一個規格，不能和現貨混在同一車。預購不檢查、不扣現貨庫存。

訂金暫時是商品金額的 **50%**（`TEMPORARY_PREORDER_DEPOSIT_RATE = 0.5`）。運費與代購手續費不計入訂金，留在尾款。`PREORDER_DEPOSIT_RATE` 可覆寫成 0 到 1 之間的小數；空值或無效值仍用 0.5。

例：商品 HK$200、預付運費 HK$30。今次收取訂金 HK$100，尾款 HK$130。

`Order.totalAmount` 是**這一筆結帳**要付的金額（標準單全額，預購則是訂金）。`depositAmount`、`balanceAmount`、`shippingFee`、`proxyFee` 分開存。

### 狀態 `preorderPhase`

| 狀態 | 意思 | `Order.status` |
| --- | --- | --- |
| `DEPOSIT_UNPAID` | 已下單，訂金未付 | `PENDING` |
| `DEPOSIT_PAID` | 訂金已付，等待 cut-單 | `PAID` |
| `UNALLOCATED_REFUNDED` | cut-單未分配，訂金 100% 記一筆退款 | `CANCELLED` |
| `ARRIVED` | 已發到貨通知，14 日內可付尾款 | `PAID` |
| `BALANCE_OVERDUE` | 過了 14 日仍未付尾款，尚未沒收 | `PAID` |
| `BALANCE_PAID` | 尾款已付 | `PAID` |
| `COMPLETED` | 已取貨或已寄出，這時才入積分 | `COMPLETED` |
| `FORFEITED` | 到貨後 30 日完全沒有聯絡，訂金沒收、不退 | 維持 `PAID`（訂金留下） |
| `CANCELLED` | 訂金 24 小時未付 | `CANCELLED` |

Stripe 訂金與尾款都走 Checkout Session，`managed_payments.enabled = false`。付款完成靠現有 webhook `checkout.session.completed`，以 session 找到 `OrderPayment`。標準 Stripe 單仍是付款後才扣庫存。

轉帳訂金沿用 24 小時未付取消。尾款轉帳**不會**套 24 小時，只套 14 日窗口。

### cut-單

`POST /api/admin/preorders/allocate`

```json
{ "variantId": "...", "quantity": 3, "confirmRefunds": false }
```

只排 `DEPOSIT_PAID`、尚未分配、訂金已付的訂單。順序是 `depositPaidAt` 由早到晚，相同時間再比 `id`。

嚴格排隊：第一張數量放不下的訂單，連同它後面的訂單，全部未分配。未分配的訂金 **100%** 退回（`refundHkd = depositAmount`）。若這次會產生退款而 `confirmRefunds` 不是 `true`，回 `409` 和 `preview`，不寫入。

退款只寫 `OrderRefund`（`kind: UNALLOCATED_DEPOSIT`），`settlement` 是 `RECORDED_NOT_SENT_TO_STRIPE`。沒有呼叫 Stripe Refunds。

`quantity: 0` 會把整個排隊退訂。先看 preview。

### 到貨、尾款、聯絡、沒收

`POST /api/admin/preorders/:orderId/arrival`

只有已分配且仍是 `DEPOSIT_PAID` 可以發。寫入 `arrivalNoticeAt`、`balanceDueAt`（+14 日）、`forfeitDueAt`（+30 日），狀態改 `ARRIVED`。

回應的 `body` 含門市 WhatsApp **852 6609 4893**（`https://wa.me/85266094893`，沿用 `STORE.whatsapp`；`WHATSAPP_NUMBER` 有設定時跟網站浮動按鈕一致）以及客服電郵。電郵未設定時是 `（待 Boss 提供客服電郵）`。變數名：`CUSTOMER_SERVICE_EMAIL`。

`POST /api/preorders/:orderId/balance`

```json
{ "paymentMethod": "STRIPE" }
```

須為訂單本人，而且 `now < balanceDueAt`。Stripe 回 `url`。轉帳回 `payee` 與 `paymentId`，再上傳憑證。已有未完成尾款時 `409`。

`POST /api/preorders/:orderId/contact`

本人或管理員。到貨之後登記 `lastContactAt`。付清尾款也算聯絡。已沒收的訂單不會因為事後聯絡而自動恢復。

14 日到了只會變成 `BALANCE_OVERDUE`，不會立刻沒收。30 日內完全沒有 `lastContactAt` 且尾款未付，才 `FORFEITED`，訂金不退。

`GET /api/preorders` 與 `GET /api/preorders/:id` 只回傳本人的預購（管理員可看單張）。付款物件不含憑證位元組。

### 標記完成

現有 `PATCH /api/admin/orders/:id` `{ "status": "COMPLETED" }` 仍可用。由 `PAID` 或 `SHIPPED` 改成 `COMPLETED` 才會入積分。由 `PENDING` 直接改完成會改狀態，但不會入帳。已取消的訂單不能改完成。

## 排程

`scripts/phase2-jobs.ts` 與 `GET` 或 `POST /api/cron/phase2` 做同一件事：

1. 取消建立超過 24 小時、仍未付款的轉帳標準單與轉帳訂金，並回補標準單庫存。
2. 到貨滿 14 日未付尾款 → `BALANCE_OVERDUE`。
3. 到貨滿 30 日仍無聯絡且未付尾款 → `FORFEITED`。
4. 若已過香港時間該年 12 月 31 日 23:59:59.999，清掉該年未使用積分。

Cron 路徑要 `Authorization: Bearer <CRON_SECRET>`。`CRON_SECRET` 未設定時回 `503`，不會碰資料庫。這份 PR 不設定該變數，也不把 cron 寫進 `vercel.json`。

建議在 Boss 接受並完成 migration 之後才排程：每小時 `0 * * * *`（UTC）。每年 12 月 31 日 15:59 UTC（`59 15 31 12 *`）是香港時間 23:59，但每小時那次在截止點之後也會清零，而且同一年只會清一次。

不要在 Boss 接受之前執行 `npx tsx scripts/phase2-jobs.ts`。

## 這份 PR 故意沒做的事

- 不合併。
- 不對任何 live database 執行 migration，不新增資料庫，不改 `DATABASE_URL` / `DATABASE_URL_UNPOOLED` / Vercel env。
- 不改 PR #47、#50、#1、draft #4。
- 不刪示範商品或示範賽事。
- 不加成本、批發價、會員價，不加會員折扣百分比。
- 預設不在結帳扣積分。`MEMBERSHIP_POINTS_OPEN=1` 之後才按 1 分 = HK$1 扣減今次應付金額。
- 不發明 FPS、銀行名稱或戶口號碼。
- 不在測試裡向 Stripe 收款或退款。
