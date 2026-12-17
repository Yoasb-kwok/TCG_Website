-- 前台遊戲列與語言篩選可在標籤管理停用。
-- 只新增列舉值。不修改既有標籤，也不把任何選項設為停用。
-- 遊戲與語言列由應用程式在首次讀取標籤時補上，active 預設 true。

ALTER TYPE "TaxonomyKind" ADD VALUE IF NOT EXISTS 'GAME';
ALTER TYPE "TaxonomyKind" ADD VALUE IF NOT EXISTS 'LANGUAGE';
