import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeLotCode, resolveReceiptSellingPrice } from "./lot-code";

describe("normalizeLotCode", () => {
  it("keeps a tag, drops blanks, and rejects control characters", () => {
    assert.equal(normalizeLotCode("  LOT-12  "), "LOT-12");
    assert.equal(normalizeLotCode(""), null);
    assert.equal(normalizeLotCode(null), null);
    assert.throws(() => normalizeLotCode("bad\ncode"), /批次標籤格式不正確/);
    assert.throws(() => normalizeLotCode("x".repeat(65)), /64/);
  });
});

describe("resolveReceiptSellingPrice", () => {
  it("keeps the existing selling price when a later receipt does not ask to change it", () => {
    const kept = resolveReceiptSellingPrice({
      currentPrice: 80,
      submittedPrice: 55,
      updateSellingPrice: false,
    });
    assert.deepEqual(kept, { ok: true, price: 80, writePrice: false });
  });

  it("writes a price only when staff ask, or when the variant is still unpriced", () => {
    assert.deepEqual(
      resolveReceiptSellingPrice({ currentPrice: 80, submittedPrice: 90, updateSellingPrice: true }),
      { ok: true, price: 90, writePrice: true },
    );
    assert.deepEqual(
      resolveReceiptSellingPrice({ currentPrice: 0, submittedPrice: 40, updateSellingPrice: false }),
      { ok: true, price: 40, writePrice: true },
    );
    const missing = resolveReceiptSellingPrice({
      currentPrice: 0,
      submittedPrice: null,
      updateSellingPrice: false,
    });
    assert.equal(missing.ok, false);
  });
});
