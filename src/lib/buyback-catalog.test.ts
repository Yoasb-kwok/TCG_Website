import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogBuybackOffer } from "@/components/pos/catalog-buyback-offer";
import { PRODUCT_TYPES } from "./constants";
import {
  BUYBACK_SINGLE_ONLY_ERROR,
  CLEARED_CATALOG_BUYBACK,
  catalogBuybackPatch,
  catalogBuybackPayload,
  catalogBuybackPriceLabel,
  catalogBuybackSummary,
  catalogNeedsBuybackLabel,
  catalogTargetBuybackQtyLabel,
  parseCatalogBuybackPrice,
  parseNeedsBuyback,
  parseTargetBuybackQty,
  productTypeSupportsBuyback,
} from "./buyback-catalog";
import { prepareBuyback } from "./pos-buyback";

describe("catalog buyback offer", () => {
  it("stores a blank offer as unset and rounds an HKD price", () => {
    const blank = catalogBuybackPayload("", "  ");
    assert.equal(blank.ok, true);
    if (!blank.ok) return;
    assert.equal(blank.buybackPrice, null);
    assert.equal(blank.targetBuybackQty, null);
    assert.equal(blank.needsBuyback, false);

    const priced = catalogBuybackPayload("12.555", 4);
    assert.equal(priced.ok, true);
    if (!priced.ok) return;
    assert.equal(priced.buybackPrice, 12.56);
    assert.equal(priced.targetBuybackQty, 4);
    const zero = parseCatalogBuybackPrice(0);
    assert.equal(zero.ok, true);
    if (!zero.ok) return;
    assert.equal(zero.value, 0);
  });

  it("rejects a price or quantity that is not a catalog number", () => {
    assert.equal(parseCatalogBuybackPrice(-1).ok, false);
    assert.equal(parseCatalogBuybackPrice("abc").ok, false);
    assert.equal(parseTargetBuybackQty(1.5).ok, false);
    assert.equal(parseTargetBuybackQty(-2).ok, false);
  });

  it("patches only the fields the editor sent", () => {
    const priceOnly = catalogBuybackPatch({ buybackPrice: 80 });
    assert.deepEqual(priceOnly, { ok: true, data: { buybackPrice: 80 } });

    const cleared = catalogBuybackPatch({ buybackPrice: null, targetBuybackQty: "" });
    assert.deepEqual(cleared, { ok: true, data: { buybackPrice: null, targetBuybackQty: null } });

    const flagOnly = catalogBuybackPatch({ needsBuyback: true });
    assert.deepEqual(flagOnly, { ok: true, data: { needsBuyback: true } });
    const flagOff = catalogBuybackPatch({ needsBuyback: null });
    assert.deepEqual(flagOff, { ok: true, data: { needsBuyback: false } });
  });

  it("stores 是否需回收 separately from price and quantity", () => {
    const flagged = catalogBuybackPayload("", "", true);
    assert.equal(flagged.ok, true);
    if (!flagged.ok) return;
    assert.equal(flagged.needsBuyback, true);
    assert.equal(flagged.buybackPrice, null);
    assert.equal(flagged.targetBuybackQty, null);

    assert.equal(parseNeedsBuyback(false).ok, true);
    assert.equal(parseNeedsBuyback("true").ok, false);
    assert.equal(parseNeedsBuyback(1).ok, false);
    assert.equal(catalogNeedsBuybackLabel(true), "是否需回收 是");
    assert.equal(catalogNeedsBuybackLabel(false), "是否需回收 否");
    assert.equal(catalogNeedsBuybackLabel(undefined), "是否需回收 否");
  });

  it("labels the standing offer for staff, including an unset offer", () => {
    assert.match(catalogBuybackPriceLabel(12.5), /回收價/);
    assert.match(catalogBuybackPriceLabel(12.5), /12\.50/);
    assert.equal(catalogBuybackPriceLabel(null), "回收價 未設定");
    assert.equal(catalogTargetBuybackQtyLabel(0), "希望回收數量 0");
    assert.equal(catalogTargetBuybackQtyLabel(undefined), "希望回收數量 未設定");

    const html = renderToStaticMarkup(
      createElement(CatalogBuybackOffer, { variant: "panel", buybackPrice: 12.5, targetBuybackQty: 1 }),
    );
    assert.match(html, /回收價/);
    assert.match(html, /12\.50/);
    assert.match(html, /希望回收數量 1/);
    assert.match(html, /仍可收卡/);
  });

  it("does not turn the target quantity into a buyback limit", () => {
    const offer = catalogBuybackPayload(8, 1);
    assert.equal(offer.ok, true);
    const result = prepareBuyback({ quantity: 5, unitBuyPrice: 8, variantId: "variant-1" });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.draft.quantity, 5);
    assert.equal(result.draft.unitBuyPrice, 8);
  });
});

describe("buyback is single-card only", () => {
  const offer = { buybackPrice: 12.5, targetBuybackQty: 3, needsBuyback: true };

  it("only SINGLE supports buyback", () => {
    assert.equal(productTypeSupportsBuyback("SINGLE"), true);
    for (const type of PRODUCT_TYPES.map((item) => item.value).filter((value) => value !== "SINGLE")) {
      assert.equal(productTypeSupportsBuyback(type), false, type);
    }
    assert.equal(productTypeSupportsBuyback("PLAYMAT"), false);
    assert.equal(productTypeSupportsBuyback("single"), false);
    assert.equal(productTypeSupportsBuyback(""), false);
    assert.equal(productTypeSupportsBuyback(null), false);
    assert.equal(productTypeSupportsBuyback(undefined), false);
  });

  it("product list shows the buyback line for 單卡 only", () => {
    const line = catalogBuybackSummary("SINGLE", offer);
    assert.ok(line);
    assert.match(line, /回收價/);
    assert.match(line, /希望回收數量 3/);
    assert.match(line, /是否需回收 是/);
    assert.equal(
      catalogBuybackSummary("SINGLE", {}),
      "回收價 未設定 · 希望回收數量 未設定 · 是否需回收 否",
    );
    for (const type of ["FOOD_BEVERAGE", "SEALED_BOX", "BOOSTER_PACK", "GIFT_BOX", "ACCESSORY"]) {
      assert.equal(catalogBuybackSummary(type, offer), null, type);
    }
  });

  it("clears every buyback column and explains the rule in Chinese", () => {
    assert.deepEqual(CLEARED_CATALOG_BUYBACK, {
      buybackPrice: null,
      targetBuybackQty: null,
      needsBuyback: false,
    });
    assert.match(BUYBACK_SINGLE_ONLY_ERROR, /單卡/);
  });
});
