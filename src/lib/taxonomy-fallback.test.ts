import assert from "node:assert/strict";
import test from "node:test";
import {
  parseFallbackTaxonomyId,
  storefrontGameTaxonomyRows,
  storefrontInStockTaxonomyRows,
  storefrontLanguageTaxonomyRows,
  storefrontSortTaxonomyRows,
} from "./storefront-filter-taxonomy";
import { STOREFRONT_SORT_OPTIONS } from "./storefront-query";
import { LIVE_RARITIES, LIVE_SET_CODES } from "./taxonomy-product-seed";
import { fallbackTaxonomyGroups, supplementTaxonomyGroups } from "./taxonomy-fallback";
import {
  ADMIN_TAXONOMY_TABS,
  TAXONOMY_KIND_META,
  type TaxonomyOptionDto,
} from "./taxonomy-types";

function row(partial: Pick<TaxonomyOptionDto, "kind" | "value" | "label">): TaxonomyOptionDto {
  return {
    id: partial.value,
    kind: partial.kind,
    value: partial.value,
    label: partial.label,
    sortIndex: 0,
    parentValue: null,
    cardSuffix: null,
    active: true,
  };
}

test("series and rarity follow the live seed and leave card type empty", () => {
  const grouped = fallbackTaxonomyGroups();
  assert.equal(grouped.SET_CODE.length, LIVE_SET_CODES.length);
  assert.deepEqual(
    grouped.SET_CODE.map((option) => option.value),
    [...LIVE_SET_CODES],
  );
  assert.deepEqual(
    grouped.RARITY.map((option) => option.value),
    [...LIVE_RARITIES],
  );
  assert.equal(grouped.CARD_CATEGORY.length, 0);
  assert.equal(grouped.SET_CODE.some((option) => option.value === "M2A" || option.value === "OTHER"), false);
  assert.equal(grouped.RARITY.some((option) => option.value === "R_SHINY"), false);
  assert.ok(grouped.PRODUCT_TYPE.some((option) => option.value === "FOOD_BEVERAGE"));
});

test("game and language tags use the existing names and keep an inactive row", () => {
  const grouped = fallbackTaxonomyGroups();
  const games = storefrontGameTaxonomyRows();
  assert.deepEqual(
    grouped.GAME.map((option) => [option.value, option.label, option.active]),
    games.map((row) => [row.value, row.label, true]),
  );
  assert.equal(games.find((row) => row.value === "pokemon")?.label, "Pokémon TCG");
  assert.equal(games.find((row) => row.value === "league")?.label, "英雄聯盟 符文戰場 Riftbound");
  assert.equal(games.find((row) => row.value === "one-piece")?.label, "海賊王 ONE PIECE");
  assert.equal(games.some((row) => row.label === "Beyblade" || row.value === "yugioh"), false);
  assert.equal(grouped.LANGUAGE.find((option) => option.value === "zh-HK")?.label, "繁體中文版");
  assert.deepEqual(
    grouped.SORT.map((option) => [option.value, option.label, option.active]),
    storefrontSortTaxonomyRows().map((row) => [row.value, row.label, true]),
  );
  assert.deepEqual(
    storefrontSortTaxonomyRows().map((row) => [row.value, row.label]),
    STOREFRONT_SORT_OPTIONS.map((option) => [option.value, option.label]),
  );
  assert.deepEqual(storefrontInStockTaxonomyRows(), [{ value: "inStock", label: "有現貨", sortIndex: 0 }]);
  assert.equal(grouped.IN_STOCK[0]?.active, true);
  assert.deepEqual(
    storefrontLanguageTaxonomyRows(["ko", "EN"]).map((row) => row.value),
    ["zh-HK", "zh-TW", "zh", "en", "ja", "ko"],
  );

  const hidden = supplementTaxonomyGroups({
    ...grouped,
    GAME: grouped.GAME.map((option) =>
      option.value === "cyberpunk" ? { ...option, active: false } : option,
    ),
  });
  assert.equal(hidden.GAME.find((option) => option.value === "cyberpunk")?.active, false);
  assert.equal(hidden.GAME.filter((option) => option.value === "cyberpunk").length, 1);
  assert.equal(hidden.GAME.find((option) => option.value === "pokemon")?.active, true);

  assert.deepEqual(parseFallbackTaxonomyId("fallback:GAME::pokemon"), {
    kind: "GAME",
    parentValue: null,
    value: "pokemon",
  });
  assert.deepEqual(parseFallbackTaxonomyId("fallback:CARD_NUMBER:M3:001/063"), {
    kind: "CARD_NUMBER",
    parentValue: "M3",
    value: "001/063",
  });
  assert.equal(parseFallbackTaxonomyId("pokemon"), null);
});

test("product values are added and invented card types are dropped", () => {
  const grouped = supplementTaxonomyGroups(fallbackTaxonomyGroups(), {
    setCodes: [{ value: "SV9F", label: "SV9F" }, { value: "CUSTOM1", label: "CUSTOM1" }],
    rarities: [{ value: "SR", label: "SR" }],
    categories: [{ value: "POKEMON", label: "寶可夢" }],
    attributes: [],
    productTypes: [],
    cardNumbers: [],
    languages: [],
  });
  assert.ok(grouped.SET_CODE.some((option) => option.value === "CUSTOM1"));
  assert.equal(grouped.SET_CODE.filter((option) => option.value === "SV9F").length, 1);
  assert.equal(grouped.CARD_CATEGORY.length, 0);
  assert.equal(
    supplementTaxonomyGroups({
      ...fallbackTaxonomyGroups(),
      CARD_CATEGORY: [row({ kind: "CARD_CATEGORY", value: "POKEMON", label: "寶可夢" })],
    }).CARD_CATEGORY.length,
    0,
  );
});

test("標籤管理 shows only the five managed tabs; games live on 遊戲主題", () => {
  assert.deepEqual(
    ADMIN_TAXONOMY_TABS.map((kind) => TAXONOMY_KIND_META[kind].label),
    ["系列編號", "稀有度", "卡號", "屬性", "商品類型"],
  );
  for (const removed of ["CARD_CATEGORY", "LANGUAGE", "SORT", "IN_STOCK", "GAME"] as const) {
    assert.equal(ADMIN_TAXONOMY_TABS.includes(removed), false);
  }
});
