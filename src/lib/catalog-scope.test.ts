import assert from "node:assert/strict";
import test from "node:test";
import { getProductBySlug, getProducts } from "./products";

test("category search stays inside the selected type", async () => {
  const singles = await getProducts({
    type: "SINGLE",
    game: "pokemon",
    search: "補充包",
    page: 1,
    pageSize: 24,
  });
  assert.equal(singles.total, 0);
  assert.ok(singles.products.every((product) => product.type === "SINGLE"));

  const named = await getProducts({
    type: "SINGLE",
    game: "pokemon",
    search: "Pikachu",
    page: 1,
    pageSize: 24,
  });
  assert.deepEqual(
    named.products.map((product) => product.name),
    ["Pikachu"],
  );
  assert.equal(named.products[0]?.cardCategory, "道具");
});

test("series options are the current selection's set codes, not invented codes", async () => {
  const singles = await getProducts({
    type: "SINGLE",
    game: "pokemon",
    page: 1,
    pageSize: 24,
  });
  assert.deepEqual(singles.selectionSetCodes, ["OTHER"]);
  assert.equal(singles.selectionSetCodes.includes("M2a"), false);
  const narrowed = await getProducts({
    type: "SINGLE",
    game: "pokemon",
    setCodes: ["OTHER"],
    page: 1,
    pageSize: 24,
  });
  assert.deepEqual(narrowed.selectionSetCodes, ["OTHER"]);
  assert.ok(narrowed.products.length > 0);
});

test("an encoded slug still resolves a listed demo product", async () => {
  const encoded = encodeURIComponent("charizard-ex-151");
  const product = await getProductBySlug(encoded);
  assert.equal(product?.name, "Charizard ex");
  assert.equal(product?.cardCategory ?? null, null);
});
