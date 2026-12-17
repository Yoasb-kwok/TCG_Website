import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inventoryListReady, inventoryNeedsFullList, posShelfNeedsFullList } from "./pos-catalog-filter";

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
