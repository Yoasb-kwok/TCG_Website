-- 是否需回收。與回收價、希望回收數量分開存放。
-- 預設否。不會改寫 buybackPrice 或 targetBuybackQty。
-- 這份 migration 只加入版本庫，本 PR 不對 production 或 preview 執行。
ALTER TABLE "ProductVariant" ADD COLUMN "needsBuyback" BOOLEAN NOT NULL DEFAULT false;
