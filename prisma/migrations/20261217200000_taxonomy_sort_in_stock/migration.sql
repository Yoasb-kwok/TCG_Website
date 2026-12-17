-- 排序選項與「有現貨」可在標籤管理停用。
-- 只新增列舉值。不修改既有標籤，也不把任何選項設為停用。
-- 列由應用程式在首次讀取標籤時補上，active 預設 true。

ALTER TYPE "TaxonomyKind" ADD VALUE IF NOT EXISTS 'SORT';
ALTER TYPE "TaxonomyKind" ADD VALUE IF NOT EXISTS 'IN_STOCK';
