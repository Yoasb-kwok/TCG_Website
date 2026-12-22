import assert from "node:assert/strict";
import test from "node:test";
import {
  describeSitePath,
  findLinkDestination,
  linkDestinationGroups,
  linkDestinationLabel,
  sitePathKey,
} from "./link-destinations";
import { defaultStorefrontGames } from "./storefront-games";

const games = defaultStorefrontGames();

test("the dropdown lists the storefront pages merchants link to", () => {
  const groups = linkDestinationGroups(games);
  const hrefs = groups.flatMap((group) => group.options.map((option) => option.href));
  for (const href of [
    "/",
    "/products",
    "/products?listing=latest",
    "/products?type=SINGLE",
    "/products?type=SEALED_BOX",
    "/products?type=BOOSTER_PACK",
    "/products?type=GIFT_BOX",
    "/products?type=ACCESSORY",
    "/products?game=pokemon",
    "/products?game=pokemon&type=ACCESSORY",
    "/recycle",
    "/tournaments",
    "/events",
    "/membership",
    "/about",
    "/shipping",
    "/payment",
  ]) {
    assert.ok(hrefs.includes(href), href);
  }
  assert.ok(!hrefs.some((href) => href.includes("FOOD_BEVERAGE")));
  assert.ok(!hrefs.includes("/products?game=one-piece"), "hidden games are not offered");
});

test("saved links match a choice regardless of query order or trailing slash", () => {
  const groups = linkDestinationGroups(games);
  assert.equal(sitePathKey("/products/?type=SINGLE&game=pokemon"), "/products?game=pokemon&type=SINGLE");
  assert.equal(findLinkDestination("/products?type=ACCESSORY&game=pokemon", groups)?.label, "寶可夢 · 配件");
  assert.equal(findLinkDestination("/about/", groups)?.label, "關於我們");
  assert.equal(findLinkDestination("https://example.com", groups), null);
  assert.equal(findLinkDestination("/products?search=x", groups), null);
});

test("links outside the dropdown keep a readable name", () => {
  assert.equal(describeSitePath("/products?game=one-piece&type=SINGLE", games), "海賊王 ONE PIECE · 單卡");
  assert.equal(describeSitePath("/products?search=x", games), null);
  assert.equal(linkDestinationLabel("", games), "不設連結");
  assert.equal(linkDestinationLabel("/products?listing=latest", games), "最新預訂");
  assert.equal(linkDestinationLabel("https://shop.example.com/a", games), "外部網址：shop.example.com");
  assert.equal(linkDestinationLabel("/products?search=ONE+PIECE", games), "自訂連結：/products?search=ONE+PIECE");
});
