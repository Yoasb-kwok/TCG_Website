import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NAV_ITEMS } from "./constants";
import { MERCHANT_SIDEBAR_LINKS, POS_TABS, STAFF_NAV_EXCLUDED } from "./staff-nav";

describe("merchant sidebar", () => {
  it("leaves 商品名單 and 倉存 to the cashier tabs, off the overview list", () => {
    const labels = MERCHANT_SIDEBAR_LINKS.map((link) => link.label) as string[];
    assert.equal(labels.includes("倉存"), false);
    assert.equal(labels.includes("商品名單"), false);
    assert.equal(labels[0], "總覽");
    assert.equal(MERCHANT_SIDEBAR_LINKS.some((link) => link.href === "/admin/products"), false);
    assert.equal(
      MERCHANT_SIDEBAR_LINKS.some((link) => link.href === "/admin/preorders" && link.label === "預購及轉帳"),
      true,
    );
    assert.equal(labels.includes("商品 CSV"), false);
    assert.equal(
      MERCHANT_SIDEBAR_LINKS.some((link) => (link.href as string) === "/admin/data"),
      false,
    );
    assert.equal(
      MERCHANT_SIDEBAR_LINKS.some((link) => link.href === "/admin/community" && link.label === "活動消息"),
      true,
    );
    assert.equal(labels.includes("社群看板"), false);
    for (const banned of STAFF_NAV_EXCLUDED) {
      assert.equal(labels.includes(banned), false, banned);
    }
    const posLabels = POS_TABS.map((tab) => tab.label) as string[];
    assert.equal(posLabels.includes("來貨"), false);
    assert.equal(posLabels.includes("倉存"), true);
  });
});

describe("pos tabs", () => {
  it("opens the stock screen as 倉存", () => {
    const stock = POS_TABS.find((tab) => tab.id === "receiving");
    assert.equal(stock?.label, "倉存");
    assert.equal(stock?.href, "/pos/receiving");
  });

  it("puts 商品名單 before 倉存 so the bar follows the stock workflow", () => {
    assert.deepEqual(
      POS_TABS.map((tab) => tab.label),
      ["收銀", "商品名單", "倉存", "收卡", "損益表", "交易紀錄", "訂貨"],
    );
    const products = POS_TABS.find((tab) => tab.id === "products");
    assert.equal(products?.href, "/pos/products");
  });
});

describe("storefront nav parity", () => {
  it("keeps the shop links the buyback desk reuses", () => {
    assert.deepEqual(
      NAV_ITEMS.map((item) => item.label),
      ["商品", "最新預訂", "關於我們", "送貨方式", "付款方式", "單卡回收"],
    );
    assert.deepEqual(
      NAV_ITEMS.map((item) => item.href),
      [
        "/products",
        "/products?listing=latest",
        "/about",
        "/shipping",
        "/payment",
        "/recycle",
      ],
    );
    const posIds = POS_TABS.map((tab) => tab.id) as string[];
    const posLabels = POS_TABS.map((tab) => tab.label) as string[];
    assert.equal(posIds.includes("scoreboard"), false);
    assert.equal(posLabels.includes("計分板"), false);
    assert.equal(posLabels.includes("訂貨"), true);
  });
});
