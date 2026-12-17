import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inventoryListReady,
  inventoryNeedsFullList,
  labelStockedChoices,
  posShelfNeedsFullList,
  stockedFacets,
} from "./pos-catalog-filter";

describe("pos shelf filters", () => {
  it("pages 單卡 until a series, rarity, search, or other type narrows it", () => {
    assert.equal(posShelfNeedsFullList({ search: "", type: "", setCode: "", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SINGLE", setCode: "", rarityTier: "" }), false);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SINGLE", setCode: "M3", rarityTier: "" }), true);
    assert.equal(posShelfNeedsFullList({ search: "", type: "", setCode: "", rarityTier: "RR" }), true);
    assert.equal(posShelfNeedsFullList({ search: "噴火龍", type: "", setCode: "", rarityTier: "" }), true);
    assert.equal(posShelfNeedsFullList({ search: "", type: "SEALED_BOX", setCode: "", rarityTier: "" }), true);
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
      labelStockedChoices(facets.rarityTiers, rarityTaxonomy).map((option) => option.value),
      ["MUR", "FUR", "C"],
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
  it("does not open the catalog until a narrowing filter is set", () => {
    const idle = { search: "", type: "", setCode: "", rarityTier: "" };
    assert.equal(inventoryListReady(idle), false);
    assert.equal(inventoryNeedsFullList({ ...idle, stock: "out" }), false);
    assert.equal(inventoryListReady({ ...idle, setCode: "SV8" }), true);
    assert.equal(inventoryNeedsFullList({ ...idle, setCode: "SV8", stock: "all" }), false);
    assert.equal(inventoryNeedsFullList({ ...idle, setCode: "SV8", stock: "out" }), true);
    assert.equal(inventoryNeedsFullList({ ...idle, search: "083", stock: "all" }), true);
  });
});
