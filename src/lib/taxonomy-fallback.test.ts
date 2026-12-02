import assert from "node:assert/strict";
import test from "node:test";
import { LIVE_RARITIES, LIVE_SET_CODES } from "./taxonomy-product-seed";
import { fallbackTaxonomyGroups, supplementTaxonomyGroups } from "./taxonomy-fallback";
import type { TaxonomyOptionDto } from "./taxonomy-types";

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

test("product values are added and invented card types are dropped", () => {
  const grouped = supplementTaxonomyGroups(fallbackTaxonomyGroups(), {
    setCodes: [{ value: "SV9F", label: "SV9F" }, { value: "CUSTOM1", label: "CUSTOM1" }],
    rarities: [{ value: "SR", label: "SR" }],
    categories: [{ value: "POKEMON", label: "寶可夢" }],
    attributes: [],
    productTypes: [],
    cardNumbers: [],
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
