import assert from "node:assert/strict";
import test from "node:test";
import {
  featuredExcludedTypes,
  isFeaturedEligibleType,
  mergeFeaturedProducts,
  rankInStockProducts,
} from "./popular-products";

test("sold-out products are left out even when they sold the most", () => {
  const ranked = rankInStockProducts([
    {
      id: "sold-out",
      purchaseCount: 40,
      createdAt: "2026-11-01",
      variants: [{ stock: 0 }],
    },
    {
      id: "sleeves",
      purchaseCount: 3,
      createdAt: "2026-10-01",
      variants: [{ stock: 12 }],
    },
    {
      id: "etb",
      purchaseCount: 9,
      createdAt: "2026-09-01",
      variants: [{ stock: 2 }, { stock: 0 }],
    },
  ]);
  assert.deepEqual(
    ranked.map((product) => product.id),
    ["etb", "sleeves"],
  );
});

test("top four follow completed purchase quantity, then newer stock", () => {
  const ranked = rankInStockProducts(
    [
      { id: "a", purchaseCount: 1, createdAt: "2026-01-01", variants: [{ stock: 1 }] },
      { id: "b", purchaseCount: 5, createdAt: "2026-01-02", variants: [{ stock: 1 }] },
      { id: "c", purchaseCount: 5, createdAt: "2026-06-01", variants: [{ stock: 1 }] },
      { id: "d", purchaseCount: 0, createdAt: "2026-11-01", variants: [{ stock: 1 }] },
      { id: "e", purchaseCount: 2, createdAt: "2026-03-01", variants: [{ stock: 1 }] },
      { id: "f", purchaseCount: 8, createdAt: "2026-02-01", variants: [{ stock: 0 }] },
    ],
    4,
  );
  assert.deepEqual(
    ranked.map((product) => product.id),
    ["c", "b", "e", "a"],
  );
});

test("飲品／零食 are excluded, including taxonomy rows labelled that way", () => {
  const excluded = featuredExcludedTypes([
    { value: "SINGLE", label: "單卡" },
    { value: "SEALED_BOX", label: "封盒" },
    { value: "SNACK", label: "零食／飲品" },
  ]);
  assert.ok(excluded.includes("FOOD_BEVERAGE"));
  assert.ok(excluded.includes("SNACK"));
  for (const type of ["SINGLE", "SEALED_BOX", "BOOSTER_PACK", "GIFT_BOX", "ACCESSORY"]) {
    assert.equal(isFeaturedEligibleType(type, excluded), true, type);
  }
  assert.equal(isFeaturedEligibleType("FOOD_BEVERAGE", excluded), false);
});

test("manual picks keep their order and sales ranking fills the rest without repeats", () => {
  const stock = [{ stock: 1 }];
  const merged = mergeFeaturedProducts(
    [
      { id: "box", variants: stock },
      { id: "sold-out", variants: [{ stock: 0 }] },
      { id: "single", variants: stock },
    ],
    [
      { id: "single", variants: stock },
      { id: "pack", variants: stock },
      { id: "sleeves", variants: stock },
      { id: "binder", variants: stock },
    ],
  );
  assert.deepEqual(
    merged.map((row) => `${row.source}:${row.product.id}`),
    ["manual:box", "manual:single", "auto:pack", "auto:sleeves"],
  );
});

test("no manual picks means the sales ranking alone", () => {
  const stock = [{ stock: 1 }];
  const merged = mergeFeaturedProducts([], [{ id: "a", variants: stock }, { id: "b", variants: stock }]);
  assert.deepEqual(
    merged.map((row) => row.source),
    ["auto", "auto"],
  );
});
