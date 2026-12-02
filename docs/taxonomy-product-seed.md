# 系列編號與稀有度標籤種子

這份變更先不要合併。遷移 `20261202190000_seed_taxonomy_set_code_rarity` 也先不要套用到 Production 或 Preview。

來源是 2026-12-02 對正式環境商品的唯讀檢查：`Product.setCode` 與 `Product.rarityTier`。36 個系列編號與 6 個稀有度都出現在 `type = SINGLE` 的商品列。

這份資料遷移只插入 `TaxonomyOption`：

- `SET_CODE`：36 列
- `RARITY`：6 列

故意不建立 `CARD_CATEGORY`（類型）。也不建立 `CARD_NUMBER` 或 `POKEMON_ATTRIBUTE`。

每一列的 `value` 與 `label` 都是商品上已儲存的原值，保留大小寫（例如 `s1f`、`s8b`、`sv5a`、`sv8a`、`svM`）。`parentValue` 為 NULL，與既有 `PRODUCT_TYPE` 種子相同。已存在的 `kind + value + parentValue` 列會略過。`sortIndex` 依 value 的字元順序由 0 起算（大寫在小寫之前），不是稀有度排名。

此變更不修改 Prisma schema，也不需要更新 `src/lib/prisma.ts` 的 `PRISMA_SCHEMA_VERSION`。
