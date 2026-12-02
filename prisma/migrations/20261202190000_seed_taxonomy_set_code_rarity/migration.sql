-- 資料種子（先不要套用到 Production 或 Preview）。
-- 來源：2026-12-02 正式環境唯讀檢查 Product.setCode 與 Product.rarityTier。
-- 36 個系列編號與 6 個稀有度都出現在 type = SINGLE 的商品列。
-- 只插入 36 筆 SET_CODE 與 6 筆 RARITY。故意不建立 CARD_CATEGORY（類型），也不建立 CARD_NUMBER 或 POKEMON_ATTRIBUTE。
-- value 與 label 都是商品已儲存的原值，保留大小寫。parentValue 為 NULL，與既有 PRODUCT_TYPE 種子相同。
-- sortIndex 依 value 的字元順序由 0 起算（UTF-16 碼元，大寫在小寫之前），不是稀有度排名。
-- 幂等：略過已存在的 kind + value + parentValue（NULL）列。不修改 Prisma schema。

INSERT INTO "TaxonomyOption" ("id", "kind", "value", "label", "sortIndex", "parentValue", "active", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'SET_CODE'::"TaxonomyKind", v, v, i, NULL, true, NOW(), NOW()
FROM (VALUES
  ('M1LF', 0),
  ('M1SF', 1),
  ('M2F', 2),
  ('M2a', 3),
  ('M2aF', 4),
  ('M3', 5),
  ('M3F', 6),
  ('M4F', 7),
  ('M5F', 8),
  ('M6', 9),
  ('M6F', 10),
  ('M6a', 11),
  ('M6aF', 12),
  ('MTL', 13),
  ('S8aF', 14),
  ('SV10F', 15),
  ('SV11BF', 16),
  ('SV11WF', 17),
  ('SV1VF', 18),
  ('SV5KF', 19),
  ('SV5MF', 20),
  ('SV5aF', 21),
  ('SV6F', 22),
  ('SV6aF', 23),
  ('SV7F', 24),
  ('SV7aF', 25),
  ('SV8F', 26),
  ('SV8aF', 27),
  ('SV9F', 28),
  ('SV9aF', 29),
  ('SVKF', 30),
  ('s1f', 31),
  ('s8b', 32),
  ('sv5a', 33),
  ('sv8a', 34),
  ('svM', 35)
) AS t(v, i)
WHERE NOT EXISTS (
  SELECT 1 FROM "TaxonomyOption" o
  WHERE o."kind" = 'SET_CODE' AND o."value" = t.v AND o."parentValue" IS NULL
);

INSERT INTO "TaxonomyOption" ("id", "kind", "value", "label", "sortIndex", "parentValue", "active", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'RARITY'::"TaxonomyKind", v, v, i, NULL, true, NOW(), NOW()
FROM (VALUES
  ('ACE', 0),
  ('AR', 1),
  ('RR', 2),
  ('SAR', 3),
  ('SR', 4),
  ('UR', 5)
) AS t(v, i)
WHERE NOT EXISTS (
  SELECT 1 FROM "TaxonomyOption" o
  WHERE o."kind" = 'RARITY' AND o."value" = t.v AND o."parentValue" IS NULL
);
