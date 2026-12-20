import assert from "node:assert/strict";
import test from "node:test";
import { isComingSoonGame, isSupportedCatalogGame } from "./games";
import {
  ALL_PRODUCTS_HREF,
  ALL_PRODUCTS_LABEL,
  COMING_SOON_LABEL,
  POKEMON_TYPE_LINKS,
  gameTypeLinks,
  visiblePokemonTypeLinks,
} from "./storefront-game-lines";

test("menu constants stay as agreed", () => {
  assert.equal(ALL_PRODUCTS_LABEL, "全部商品");
  assert.equal(ALL_PRODUCTS_HREF, "/products");
  assert.equal(COMING_SOON_LABEL, "敬請期待");
});

test("built-in non-Pokémon lines stay coming soon and do not open a catalog", () => {
  for (const slug of ["one-piece", "league", "lorcana", "cyberpunk"]) {
    assert.equal(isSupportedCatalogGame(slug), false);
    assert.equal(isComingSoonGame(slug), true);
  }
  assert.equal(isSupportedCatalogGame("pokemon"), true);
  assert.equal(isSupportedCatalogGame(null), true);
  assert.equal(isComingSoonGame("pokemon"), false);
  assert.equal(isComingSoonGame(null), false);
  assert.equal(isComingSoonGame("not-a-game"), false);
});

test("admin can hide one Pokémon shelf without hiding the rest", () => {
  assert.deepEqual(
    visiblePokemonTypeLinks(undefined).map((link) => link.label),
    POKEMON_TYPE_LINKS.map((link) => link.label),
  );
  assert.deepEqual(
    visiblePokemonTypeLinks([{ value: "ACCESSORY", active: false }]).map((link) => link.label),
    ["單卡", "封盒", "補充包", "禮盒"],
  );
});

test("any game theme can carry the product-type shelves", () => {
  assert.deepEqual(
    gameTypeLinks("one-piece").map((link) => link.href),
    [
      "/products?game=one-piece&type=SINGLE",
      "/products?game=one-piece&type=SEALED_BOX",
      "/products?game=one-piece&type=BOOSTER_PACK",
      "/products?game=one-piece&type=GIFT_BOX",
      "/products?game=one-piece&type=ACCESSORY",
    ],
  );
});

test("Pokémon accessories stay a shoppable type; snacks stay off the menu", () => {
  const accessory = POKEMON_TYPE_LINKS.find((link) => link.label === "配件");
  assert.equal(accessory?.type, "ACCESSORY");
  assert.equal(accessory?.href, "/products?game=pokemon&type=ACCESSORY");
  assert.deepEqual(
    POKEMON_TYPE_LINKS.map((link) => link.label),
    ["單卡", "封盒", "補充包", "禮盒", "配件"],
  );
  assert.equal(
    POKEMON_TYPE_LINKS.some((link) => link.type === "FOOD_BEVERAGE" || link.label.includes("零食")),
    false,
  );
});
