import assert from "node:assert/strict";
import test from "node:test";
import { isComingSoonGame, isSupportedCatalogGame } from "./games";
import {
  ALL_PRODUCTS_HREF,
  ALL_PRODUCTS_LABEL,
  COMING_SOON_LABEL,
  POKEMON_TYPE_LINKS,
  STOREFRONT_GAME_LINES,
  visiblePokemonTypeLinks,
  visibleStorefrontGameLines,
} from "./storefront-game-lines";

const COMING_SOON_LABELS = [
  "海賊王 ONE PIECE",
  "龍珠 Dragon Ball",
  "英雄聯盟",
  "高達卡牌遊戲 Gundam Card Game",
  "Disney Lorcana TCG",
  "Hololive OCG",
  "UNION ARENA",
  "Weiß Schwarz",
  "Ultraman Card Game",
  "數碼暴龍 DIGIMON",
  "五等分の花嫁 GYC",
  "Cyberpunk",
] as const;

test("the menu lists Pokémon first, then Boss's coming-soon lines", () => {
  assert.deepEqual(
    STOREFRONT_GAME_LINES.map((line) => line.label),
    ["Pokémon TCG", ...COMING_SOON_LABELS],
  );
  assert.equal(STOREFRONT_GAME_LINES[0]?.status, "live");
  assert.equal(STOREFRONT_GAME_LINES[0]?.href, "/products?game=pokemon");
  assert.equal(ALL_PRODUCTS_LABEL, "全部商品");
  assert.equal(ALL_PRODUCTS_HREF, "/products");
  assert.equal(COMING_SOON_LABEL, "敬請期待");
});

test("coming-soon lines are navigation only and do not open a catalog", () => {
  const soon = STOREFRONT_GAME_LINES.filter((line) => line.status === "soon");
  assert.equal(soon.length, COMING_SOON_LABELS.length);
  for (const line of soon) {
    assert.equal(line.href, `/products?game=${line.slug}`);
    assert.equal(isSupportedCatalogGame(line.slug), false);
    assert.equal(isComingSoonGame(line.slug), true);
  }
  assert.equal(isSupportedCatalogGame("pokemon"), true);
  assert.equal(isSupportedCatalogGame(null), true);
  assert.equal(isComingSoonGame("pokemon"), false);
  assert.equal(isComingSoonGame(null), false);
  assert.equal(isComingSoonGame("not-a-game"), false);
});

test("英雄聯盟 stays coming soon and names 符文戰場 as secondary text", () => {
  const league = STOREFRONT_GAME_LINES.find((line) => line.label === "英雄聯盟");
  assert.ok(league);
  assert.equal(league.status, "soon");
  assert.equal(league.slug, "league");
  assert.equal(league.secondary, "符文戰場 Riftbound");
  assert.equal(isSupportedCatalogGame("league"), false);
});

test("admin can hide one game line or Pokémon shelf without hiding the rest", () => {
  assert.deepEqual(
    visibleStorefrontGameLines(undefined).map((line) => line.slug),
    STOREFRONT_GAME_LINES.map((line) => line.slug),
  );
  assert.deepEqual(
    visibleStorefrontGameLines([{ value: "cyberpunk", active: true }]).map((line) => line.slug),
    STOREFRONT_GAME_LINES.map((line) => line.slug),
  );
  const hiddenGame = visibleStorefrontGameLines([{ value: "Cyberpunk", active: false }]);
  assert.equal(
    hiddenGame.some((line) => line.slug === "cyberpunk"),
    false,
  );
  assert.equal(hiddenGame[0]?.slug, "pokemon");
  assert.equal(hiddenGame.length, STOREFRONT_GAME_LINES.length - 1);

  assert.deepEqual(
    visiblePokemonTypeLinks(undefined).map((link) => link.label),
    POKEMON_TYPE_LINKS.map((link) => link.label),
  );
  assert.deepEqual(
    visiblePokemonTypeLinks([{ value: "ACCESSORY", active: false }]).map((link) => link.label),
    ["單卡", "封盒", "補充包", "禮盒"],
  );
});

test("Pokémon accessories stay a shoppable type, not a coming-soon line", () => {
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
  assert.equal(
    STOREFRONT_GAME_LINES.some((line) => line.status === "soon" && /配件|Dragon Shield|卡套/.test(line.label)),
    false,
  );
});
