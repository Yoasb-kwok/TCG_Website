import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { headerNavItemCurrent, visibleHeaderNav } from "./header-nav";
import { defaultStorefrontGames, type StorefrontGameTheme } from "./storefront-games";

function theme(slug: string, label: string, patch: Partial<StorefrontGameTheme> = {}): StorefrontGameTheme {
  return { slug, label, subtitle: "", href: "", visible: true, pinned: false, showTypeLinks: false, ...patch };
}

describe("storefront header nav", () => {
  it("starts with 寶可夢 as the only pinned game and no invented pages", () => {
    const items = visibleHeaderNav();
    assert.deepEqual(
      items.map((item) => item.label),
      ["寶可夢", "商品", "最新預訂", "會員計劃", "活動消息", "店鋪服務"],
    );
    const pokemon = items.find((item) => item.game === "pokemon");
    assert.equal(pokemon?.href, "/products?game=pokemon");
    assert.equal(pokemon?.comingSoon, undefined);
    assert.deepEqual(
      pokemon?.children?.map((child) => child.label),
      ["單卡", "封盒", "補充包", "禮盒", "配件"],
    );
    const products = items.find((item) => item.id === "products");
    assert.equal(products?.href, "/products");
    assert.equal(products?.children, undefined);
    assert.equal(items.find((item) => item.id === "events")?.href, "/events");
    assert.equal(items.find((item) => item.id === "events")?.children, undefined);
    assert.equal(items.find((item) => item.id === "latest")?.href, "/products?listing=latest");
    assert.equal(items.find((item) => item.id === "membership")?.href, "/membership");
    assert.deepEqual(
      items.find((item) => item.id === "services")?.children?.map((child) => [child.label, child.href]),
      [
        ["單卡回收", "/recycle"],
        ["店賽報名", "/tournaments"],
        ["關於我們", "/about"],
        ["送貨方式", "/shipping"],
        ["付款方式", "/payment"],
      ],
    );
    const labels = items.map((item) => item.label);
    for (const absent of ["符文戰場", "Beyblade", "店賽", "攻略與消息", "寄賣卡牌", "社群看板"]) {
      assert.equal(labels.includes(absent), false);
    }
  });

  it("pins up to three games and lists the other visible games under 商品", () => {
    const items = visibleHeaderNav({
      games: [
        theme("pokemon", "寶可夢", { pinned: true, showTypeLinks: true }),
        theme("one-piece", "海賊王", { pinned: true }),
        theme("digimon", "數碼暴龍"),
        theme("lorcana", "Lorcana", { visible: false }),
        theme("custom", "自訂", { href: "/products?search=custom" }),
      ],
    });
    assert.deepEqual(
      items.map((item) => item.label),
      ["寶可夢", "海賊王", "商品", "最新預訂", "會員計劃", "活動消息", "店鋪服務"],
    );
    assert.equal(items[1]?.comingSoon, true);
    assert.equal(items[1]?.children, undefined);
    assert.deepEqual(
      items.find((item) => item.id === "products")?.children,
      [
        { label: "全部商品", href: "/products" },
        { label: "數碼暴龍", href: "/products?game=digimon" },
        { label: "自訂", href: "/products?search=custom" },
      ],
    );
  });

  it("shows only 商品 when no game is pinned or visible", () => {
    const hidden = defaultStorefrontGames().map((game) => ({ ...game, visible: false, pinned: false }));
    assert.deepEqual(
      visibleHeaderNav({ games: hidden }).map((item) => item.label),
      ["商品", "最新預訂", "會員計劃", "活動消息", "店鋪服務"],
    );
    assert.deepEqual(
      visibleHeaderNav({ games: [] }).map((item) => item.label),
      ["商品", "最新預訂", "會員計劃", "活動消息", "店鋪服務"],
    );
  });

  it("hides one Pokémon product type after that row is inactive", () => {
    assert.deepEqual(
      visibleHeaderNav({ productTypes: [{ value: "GIFT_BOX", active: false }] })
        .find((item) => item.game === "pokemon")
        ?.children?.map((child) => child.label),
      ["單卡", "封盒", "補充包", "配件"],
    );
  });

  it("highlights 活動消息 only on the public events page", () => {
    const events = visibleHeaderNav().find((item) => item.id === "events");
    assert.ok(events);
    assert.equal(headerNavItemCurrent(events, { pathname: "/events", game: "", latest: false }), true);
    assert.equal(headerNavItemCurrent(events, { pathname: "/products", game: "", latest: false }), false);
  });

  it("highlights 店鋪服務 on the public tournaments page", () => {
    const services = visibleHeaderNav().find((item) => item.id === "services");
    assert.ok(services);
    assert.equal(headerNavItemCurrent(services, { pathname: "/tournaments", game: "", latest: false }), true);
  });

  it("marks a pinned game, or 商品 for a game in its dropdown", () => {
    const items = visibleHeaderNav({
      games: [theme("pokemon", "寶可夢", { pinned: true }), theme("digimon", "數碼暴龍")],
    });
    const pokemon = items.find((item) => item.game === "pokemon");
    const products = items.find((item) => item.id === "products");
    assert.ok(pokemon && products);
    const at = (game: string) => ({ pathname: "/products", game, latest: false });
    assert.equal(headerNavItemCurrent(pokemon, at("pokemon")), true);
    assert.equal(headerNavItemCurrent(products, at("pokemon")), false);
    assert.equal(headerNavItemCurrent(products, at("")), true);
    assert.equal(headerNavItemCurrent(products, at("digimon")), true);
    assert.equal(headerNavItemCurrent(products, { pathname: "/products", game: "", latest: true }), false);
  });
});
