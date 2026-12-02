import assert from "node:assert/strict";
import test from "node:test";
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

test("empty taxonomy still offers the code defaults and drink type", () => {
  const grouped = fallbackTaxonomyGroups();
  assert.ok(grouped.SET_CODE.some((option) => option.value === "M3"));
  assert.ok(grouped.RARITY.some((option) => option.value === "SR"));
  assert.ok(grouped.CARD_CATEGORY.some((option) => option.value === "POKEMON"));
  assert.ok(grouped.PRODUCT_TYPE.some((option) => option.value === "FOOD_BEVERAGE" && option.label === "飲品／零食"));
  assert.equal(grouped.CARD_NUMBER.length, 0);
});

test("catalog codes fill a kind that already has other rows", () => {
  const empty = fallbackTaxonomyGroups();
  const grouped = supplementTaxonomyGroups(
    {
      ...empty,
      SET_CODE: [row({ kind: "SET_CODE", value: "M3", label: "M3" })],
      PRODUCT_TYPE: [row({ kind: "PRODUCT_TYPE", value: "SINGLE", label: "單卡" })],
    },
    {
      setCodes: [{ value: "SV9F", label: "SV9F" }],
      rarities: [],
      categories: [],
      attributes: [],
      productTypes: [{ value: "ACCESSORY", label: "配件" }],
      cardNumbers: [{ parent: "SV9F", value: "033/100" }],
    },
  );
  assert.ok(grouped.SET_CODE.some((option) => option.value === "SV9F"));
  assert.equal(grouped.SET_CODE.filter((option) => option.value === "M3").length, 1);
  assert.ok(grouped.PRODUCT_TYPE.some((option) => option.value === "ACCESSORY"));
  assert.ok(grouped.PRODUCT_TYPE.some((option) => option.value === "FOOD_BEVERAGE"));
  assert.deepEqual(
    grouped.CARD_NUMBER.map((option) => [option.parentValue, option.value]),
    [["SV9F", "033/100"]],
  );
});
