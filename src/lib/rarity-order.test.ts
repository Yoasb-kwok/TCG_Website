import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareCatalogRarity,
  compareRarityLabels,
  productRarityLabel,
  rankProductIdsByRarity,
} from "./rarity-order";

const LABELS = [
  "C",
  "UR",
  "MUR",
  "FUR",
  "AR",
  "ACE",
  "R閃",
  "U",
  "MA",
  "RR",
  "R",
  "SR",
  "SAR",
  "OTHER",
  "R_SHINY",
  "物品",
  "支援者",
  "場地",
  "其他",
  "Common",
  "Secret Rare",
  "Special Illustration Rare",
  "Ultra Rare",
  "Illustration Rare",
  "sar",
  "r",
  "c",
  "",
  "  ",
];

describe("rarity label order", () => {
  it("puts the named codes first and every other label after C", () => {
    const ordered = [...LABELS].sort(compareRarityLabels);
    assert.deepEqual(ordered, [
      "MUR",
      "FUR",
      "sar",
      "SAR",
      "SR",
      "AR",
      "RR",
      "r",
      "R",
      "c",
      "C",
      "支援者",
      "其他",
      "物品",
      "場地",
      "ACE",
      "Common",
      "Illustration Rare",
      "MA",
      "OTHER",
      "R_SHINY",
      "R閃",
      "Secret Rare",
      "Special Illustration Rare",
      "U",
      "Ultra Rare",
      "UR",
      "",
      "  ",
    ]);
  });

  it("does not treat a longer label as one of the named codes", () => {
    assert.ok(compareRarityLabels("C", "Common") < 0);
    assert.ok(compareRarityLabels("SR", "Secret Rare") < 0);
    assert.ok(compareRarityLabels("UR", "Ultra Rare") > 0);
    assert.ok(compareRarityLabels("R", "RR") > 0);
    assert.ok(compareRarityLabels("R", "R閃") < 0);
    assert.ok(compareRarityLabels("C", "ACE") < 0);
  });

  it("reads the stored rarity and ignores an inferred tier", () => {
    assert.equal(
      productRarityLabel({
        rarityTier: "SAR",
        rarity: "特別插畫",
        storedRarityTier: null,
        storedRarity: "FUR",
      }),
      "FUR",
    );
    assert.equal(productRarityLabel({ rarityTier: "AR", rarity: "FUR" }), "AR");
    assert.equal(productRarityLabel({ rarityTier: "  ", rarity: "C" }), "C");
    assert.equal(productRarityLabel({ rarityTier: null, rarity: null }), "");
  });
});

describe("catalog rarity ranking", () => {
  const at = new Date("2026-11-28T05:10:55.000Z");

  it("keeps a stale sort index from moving an unnamed rarity ahead of C", () => {
    const ranked = rankProductIdsByRarity([
      { id: "ar", rarityTier: "AR", createdAt: at },
      { id: "ur", rarityTier: "UR", createdAt: new Date(at.getTime() + 86_400_000) },
      { id: "mur", rarityTier: "MUR", createdAt: at },
      { id: "c", rarity: "C", rarityTier: null, createdAt: at },
      { id: "blank", rarity: "  ", rarityTier: null, createdAt: new Date(at.getTime() + 86_400_000) },
    ]);
    assert.deepEqual(ranked, ["mur", "ar", "c", "ur", "blank"]);
    assert.ok(
      compareCatalogRarity(
        { id: "zzz", rarityTier: "MUR", createdAt: at },
        { id: "aaa", rarityTier: "AR", createdAt: at },
      ) < 0,
    );
  });

  it("breaks ties by newest createdAt, then id, and pages without repeats", () => {
    const older = { id: "older", rarityTier: "SR", createdAt: at };
    const newer = { id: "newer", rarityTier: "SR", createdAt: new Date(at.getTime() + 1000) };
    assert.ok(compareCatalogRarity(newer, older) < 0);

    const products = Array.from({ length: 20 }, (_, index) => ({
      id: `row-${String(index).padStart(2, "0")}`,
      rarityTier: index % 2 === 0 ? "C" : "U",
      createdAt: at,
    }));
    const ranked = rankProductIdsByRarity(products);
    const seen = new Set<string>();
    for (let page = 0; page < 4; page += 1) {
      for (const id of ranked.slice(page * 5, page * 5 + 5)) {
        assert.equal(seen.has(id), false);
        seen.add(id);
      }
    }
    assert.equal(seen.size, 20);
    assert.equal(ranked[0]?.startsWith("row-"), true);
    assert.ok(ranked.slice(0, 10).every((id) => Number(id.slice(4)) % 2 === 0));
    assert.ok(ranked.slice(10).every((id) => Number(id.slice(4)) % 2 === 1));
  });
});
