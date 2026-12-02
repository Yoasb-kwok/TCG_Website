import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationPath = path.join(
  repoRoot,
  "prisma/migrations/20261202190000_seed_taxonomy_set_code_rarity/migration.sql",
);
const docPath = path.join(repoRoot, "docs/taxonomy-product-seed.md");

/** 2026-12-02 正式環境 Product.setCode（type = SINGLE）。順序是字元順序，不是商品數。 */
const SET_CODES = [
  "M1LF",
  "M1SF",
  "M2F",
  "M2a",
  "M2aF",
  "M3",
  "M3F",
  "M4F",
  "M5F",
  "M6",
  "M6F",
  "M6a",
  "M6aF",
  "MTL",
  "S8aF",
  "SV10F",
  "SV11BF",
  "SV11WF",
  "SV1VF",
  "SV5KF",
  "SV5MF",
  "SV5aF",
  "SV6F",
  "SV6aF",
  "SV7F",
  "SV7aF",
  "SV8F",
  "SV8aF",
  "SV9F",
  "SV9aF",
  "SVKF",
  "s1f",
  "s8b",
  "sv5a",
  "sv8a",
  "svM",
] as const;

/** 2026-12-02 正式環境 Product.rarityTier（type = SINGLE）。順序是字元順序，不是稀有度排名。 */
const RARITIES = ["ACE", "AR", "RR", "SAR", "SR", "UR"] as const;

const SEEDED_KINDS = ["SET_CODE", "RARITY"] as const;

function compareCodePoint(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function parseSeedInserts(sql: string): Array<{
  kind: string;
  whereKind: string;
  rows: Array<{ value: string; sortIndex: number }>;
}> {
  const pattern =
    /INSERT INTO "TaxonomyOption" \("id", "kind", "value", "label", "sortIndex", "parentValue", "active", "createdAt", "updatedAt"\)\nSELECT gen_random_uuid\(\)::text, '([A-Z_]+)'::"TaxonomyKind", v, v, i, NULL, true, NOW\(\), NOW\(\)\nFROM \(VALUES\n([\s\S]*?)\) AS t\(v, i\)\nWHERE NOT EXISTS \(\n {2}SELECT 1 FROM "TaxonomyOption" o\n {2}WHERE o\."kind" = '([A-Z_]+)' AND o\."value" = t\.v AND o\."parentValue" IS NULL\n\);/g;
  const inserts: Array<{
    kind: string;
    whereKind: string;
    rows: Array<{ value: string; sortIndex: number }>;
  }> = [];
  for (const match of sql.matchAll(pattern)) {
    const rows = match[2]
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => {
      const row = line.match(/^ {2}\('([A-Za-z0-9]+)', (\d+)\),?$/);
      assert.ok(row, `無法解析種子列：${line}`);
      return { value: row[1], sortIndex: Number(row[2]) };
    });
    inserts.push({ kind: match[1], whereKind: match[3], rows });
  }
  return inserts;
}

test("production taxonomy seed is exactly 36 set codes and 6 rarities, with stored case", () => {
  assert.equal(SET_CODES.length, 36);
  assert.equal(new Set(SET_CODES).size, 36);
  assert.equal(RARITIES.length, 6);
  assert.equal(new Set(RARITIES).size, 6);
  assert.deepEqual(
    SET_CODES.filter((value) => value[0] === value[0]?.toLowerCase()),
    ["s1f", "s8b", "sv5a", "sv8a", "svM"],
  );
  assert.equal(SET_CODES.includes("S1F" as (typeof SET_CODES)[number]), false);
  assert.equal(SET_CODES.includes("SV5A" as (typeof SET_CODES)[number]), false);
  assert.equal(SET_CODES.includes("SVM" as (typeof SET_CODES)[number]), false);
  assert.deepEqual([...SET_CODES].sort(compareCodePoint), [...SET_CODES]);
  assert.deepEqual([...RARITIES].sort(compareCodePoint), [...RARITIES]);
});

test("seed migration inserts only SET_CODE and RARITY and skips existing null parents", () => {
  const sql = readFileSync(migrationPath, "utf8");
  const doc = readFileSync(docPath, "utf8");
  const inserts = parseSeedInserts(sql);

  assert.deepEqual(
    inserts.map((insert) => insert.kind),
    [...SEEDED_KINDS],
  );
  assert.deepEqual(
    inserts.map((insert) => insert.whereKind),
    [...SEEDED_KINDS],
  );
  assert.deepEqual(
    inserts[0]?.rows,
    SET_CODES.map((value, sortIndex) => ({ value, sortIndex })),
  );
  assert.deepEqual(
    inserts[1]?.rows,
    RARITIES.map((value, sortIndex) => ({ value, sortIndex })),
  );

  const seededKinds = new Set(inserts.map((insert) => insert.kind));
  assert.deepEqual([...seededKinds], ["SET_CODE", "RARITY"]);
  assert.equal(seededKinds.has("CARD_CATEGORY"), false);
  assert.equal(seededKinds.has("CARD_NUMBER"), false);
  assert.equal(seededKinds.has("POKEMON_ATTRIBUTE"), false);
  assert.equal(seededKinds.has("PRODUCT_TYPE"), false);
  assert.equal(sql.includes("'CARD_CATEGORY'"), false);
  assert.equal(sql.includes("'CARD_NUMBER'"), false);
  assert.equal(sql.includes("'POKEMON_ATTRIBUTE'"), false);
  assert.equal(sql.includes("'PRODUCT_TYPE'"), false);
  assert.equal((sql.match(/INSERT INTO/g) ?? []).length, 2);
  assert.equal((sql.match(/parentValue" IS NULL/g) ?? []).length, 2);
  assert.equal(sql.includes("''"), false);
  assert.equal(/\b(ALTER|DROP|CREATE|UPDATE|DELETE|TRUNCATE)\b/.test(sql), false);

  assert.match(sql, /2026-12-02/);
  assert.match(sql, /Product\.setCode/);
  assert.match(sql, /Product\.rarityTier/);
  assert.match(sql, /36 筆 SET_CODE/);
  assert.match(sql, /6 筆 RARITY/);
  assert.match(sql, /故意不建立 CARD_CATEGORY/);
  assert.match(doc, /2026-12-02/);
  assert.match(doc, /Product\.setCode/);
  assert.match(doc, /Product\.rarityTier/);
  assert.match(doc, /SET_CODE/);
  assert.match(doc, /36 列/);
  assert.match(doc, /RARITY/);
  assert.match(doc, /6 列/);
  assert.match(doc, /故意不建立 `CARD_CATEGORY`/);
  assert.match(doc, /先不要合併/);
  assert.match(doc, /先不要套用/);
});
