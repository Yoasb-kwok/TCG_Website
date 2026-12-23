import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inventoryNeedsFullList,
  labelStockedChoices,
  parsePosShelfPageSize,
  POS_SHELF_DEFAULT_PAGE_SIZE,
  POS_SHELF_PAGE_SIZES,
  posShelfNeedsFullList,
  posShelfPageSizeLabel,
  stockedFacets,
} from "./pos-catalog-filter";
import { compareRarityLabels } from "./rarity-order";

describe("pos shelf filters", () => {
  it("pages the shelf, including a series or rarity, and loads every match only for a search", () => {
    assert.equal(posShelfNeedsFullList({ search: "", type: "", setCode: "", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SINGLE", setCode: "", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SINGLE", setCode: "M3", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "", setCode: "", rarityTier: "RR" }), false);
    assert.equal(posShelfNeedsFullList({ search: "噴火龍", type: "", setCode: "", rarityTier: "" }), true);
    assert.equal(posShelfNeedsFullList({ search: "  ", type: "SINGLE", setCode: "M1L", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SEALED_BOX", setCode: "", rarityTier: "" }), false);
  });

  it("offers 50 or 100 cards per page and labels the pill", () => {
    assert.deepEqual([...POS_SHELF_PAGE_SIZES], [50, 100]);
    assert.equal(POS_SHELF_DEFAULT_PAGE_SIZE, 50);
    assert.equal(parsePosShelfPageSize("50"), 50);
    assert.equal(parsePosShelfPageSize(100), 100);
    assert.equal(parsePosShelfPageSize("100"), 100);
    assert.equal(parsePosShelfPageSize("48"), 50);
    assert.equal(parsePosShelfPageSize("24"), 50);
    assert.equal(parsePosShelfPageSize(""), 50);
    assert.equal(parsePosShelfPageSize(null), 50);
    assert.equal(posShelfPageSizeLabel(50), "每頁 50 個");
    assert.equal(posShelfPageSizeLabel(100), "每頁 100 個");
  });
});

describe("stocked POS choices", () => {
  const seriesTaxonomy = [
    { value: "M1LF", label: "M1LF", sortIndex: 0 },
    { value: "超級勇氣", label: "超級勇氣", sortIndex: 1 },
    { value: "M1L", label: "M1L", sortIndex: 2 },
    { value: "M3", label: "M3", sortIndex: 3 },
  ];
  const rarityTaxonomy = [
    { value: "Common", label: "Common", sortIndex: 0 },
    { value: "Special Illustration Rare", label: "Special Illustration Rare", sortIndex: 1 },
    { value: "C", label: "C", sortIndex: 4 },
    { value: "MUR", label: "MUR", sortIndex: 2 },
    { value: "FUR", label: "FUR", sortIndex: 3 },
  ];

  it("keeps only series and rarities stored on products", () => {
    const facets = stockedFacets([
      { setCode: "M1L", rarityTier: "C" },
      { setCode: " M3 ", rarityTier: "MUR" },
      { setCode: "", rarityTier: "FUR" },
      { setCode: null, rarityTier: null },
      { setCode: "M1L", rarityTier: "C" },
    ]);
    assert.deepEqual(
      labelStockedChoices(facets.setCodes, seriesTaxonomy).map((option) => option.value),
      ["M1L", "M3"],
    );
    assert.deepEqual(
      labelStockedChoices(facets.rarityTiers, rarityTaxonomy, compareRarityLabels).map(
        (option) => option.value,
      ),
      ["MUR", "FUR", "C"],
    );
  });

  it("orders stocked rarities as MUR, FUR, SAR, SR, AR, RR, R, C, then unnamed", () => {
    const taxonomy = [
      { value: "ACE", label: "ACE", sortIndex: 0 },
      { value: "MUR", label: "MUR", sortIndex: 99 },
      { value: "C", label: "C", sortIndex: 1 },
    ];
    assert.deepEqual(
      labelStockedChoices(
        ["U", "C", "ACE", "MUR", "SAR", "R", "FUR", "MA", "SR", "AR", "RR"],
        taxonomy,
        compareRarityLabels,
      ).map((option) => option.value),
      ["MUR", "FUR", "SAR", "SR", "AR", "RR", "R", "C", "ACE", "MA", "U"],
    );
  });

  it("does not turn a taxonomy-only name into a filter value", () => {
    const series = labelStockedChoices(["M1L", "svM"], seriesTaxonomy);
    assert.equal(series.some((option) => option.value === "M1LF"), false);
    assert.equal(series.some((option) => option.value === "超級勇氣"), false);
    assert.deepEqual(series.map((option) => option.value), ["M1L", "svM"]);
    assert.equal(series.find((option) => option.value === "svM")?.label, "svM");
  });
});

describe("inventory list", () => {
  it("pages the whole catalog with no filter, and loads every row for search or stock status", () => {
    assert.equal(inventoryNeedsFullList({ search: "", stock: "all" }), false);
    assert.equal(inventoryNeedsFullList({ search: "  ", stock: "all" }), false);
    assert.equal(inventoryNeedsFullList({ search: "", stock: "out" }), true);
    assert.equal(inventoryNeedsFullList({ search: "083", stock: "all" }), true);
  });
});
