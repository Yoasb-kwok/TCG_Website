import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HEADER_NAV, headerNavItemCurrent, visibleHeaderNav } from "./header-nav";

describe("storefront header nav", () => {
  it("lists the agreed columns and no invented pages", () => {
    assert.deepEqual(
      HEADER_NAV.map((item) => item.label),
      ["寶可夢", "符文戰場", "商品", "最新預訂", "會員計劃", "活動消息", "卡牌服務"],
    );
    assert.equal(HEADER_NAV.find((item) => item.id === "events")?.href, "/events");
    assert.equal(HEADER_NAV.find((item) => item.id === "events")?.children, undefined);
    assert.equal(HEADER_NAV.find((item) => item.id === "pokemon")?.href, "/products?game=pokemon");
    assert.deepEqual(
      HEADER_NAV.find((item) => item.id === "pokemon")?.children?.map((child) => child.label),
      ["單卡", "封盒", "補充包", "禮盒", "配件"],
    );
    assert.equal(HEADER_NAV.find((item) => item.id === "riftbound")?.href, "/products?game=league");
    assert.equal(HEADER_NAV.find((item) => item.id === "riftbound")?.comingSoon, true);
    assert.equal(HEADER_NAV.find((item) => item.id === "products")?.href, "/products");
    assert.equal(HEADER_NAV.find((item) => item.id === "latest")?.href, "/products?listing=latest");
    assert.equal(HEADER_NAV.find((item) => item.id === "membership")?.href, "/membership");
    assert.deepEqual(
      HEADER_NAV.find((item) => item.id === "services")?.children?.map((child) => [child.label, child.href]),
      [
        ["單卡回收", "/recycle"],
        ["關於我們", "/about"],
        ["送貨方式", "/shipping"],
        ["付款方式", "/payment"],
      ],
    );
    const labels = HEADER_NAV.map((item) => item.label);
    assert.equal(labels.includes("Beyblade"), false);
    assert.equal(labels.includes("店賽"), false);
    assert.equal(labels.includes("攻略與消息"), false);
    assert.equal(labels.includes("寄賣卡牌"), false);
    assert.equal(labels.includes("社群看板"), false);
  });

  it("highlights 活動消息 only on the public events page", () => {
    const events = HEADER_NAV.find((item) => item.id === "events");
    assert.ok(events);
    assert.equal(headerNavItemCurrent(events, { pathname: "/events", game: "", latest: false }), true);
    assert.equal(headerNavItemCurrent(events, { pathname: "/products", game: "", latest: false }), false);
  });

  it("hides a header game or product type only after that row is inactive", () => {
    assert.deepEqual(
      visibleHeaderNav().map((item) => item.label),
      HEADER_NAV.map((item) => item.label),
    );
    assert.deepEqual(
      visibleHeaderNav().find((item) => item.id === "pokemon")?.children?.map((child) => child.label),
      ["單卡", "封盒", "補充包", "禮盒", "配件"],
    );

    const withoutPokemon = visibleHeaderNav({ games: [{ value: "pokemon", active: false }] });
    assert.equal(
      withoutPokemon.some((item) => item.id === "pokemon"),
      false,
    );
    assert.equal(
      withoutPokemon.some((item) => item.id === "riftbound"),
      true,
    );
    assert.equal(
      withoutPokemon.some((item) => item.label === "卡牌服務"),
      true,
    );

    const withoutRift = visibleHeaderNav({ games: [{ value: "league", active: false }] });
    assert.equal(
      withoutRift.some((item) => item.id === "riftbound"),
      false,
    );
    assert.deepEqual(
      visibleHeaderNav({ productTypes: [{ value: "GIFT_BOX", active: false }] })
        .find((item) => item.id === "pokemon")
        ?.children?.map((child) => child.label),
      ["單卡", "封盒", "補充包", "配件"],
    );
  });

  it("marks the live section without treating 符文戰場 as a product shelf", () => {
    const rift = HEADER_NAV.find((item) => item.id === "riftbound");
    assert.ok(rift);
    assert.equal(rift.children, undefined);
    assert.equal(
      headerNavItemCurrent(rift, { pathname: "/products", game: "league", latest: false }),
      true,
    );
    const products = HEADER_NAV.find((item) => item.id === "products");
    assert.ok(products);
    assert.equal(
      headerNavItemCurrent(products, { pathname: "/products", game: "", latest: false }),
      true,
    );
    assert.equal(
      headerNavItemCurrent(products, { pathname: "/products", game: "pokemon", latest: false }),
      false,
    );
  });
});
