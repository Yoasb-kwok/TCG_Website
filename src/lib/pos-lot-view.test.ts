import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatLotCost,
  lotDetail,
  lotHktInputToIso,
  lotHktInputValue,
  lotReceivedDate,
  lotReceivedDateTime,
  lotStockDeltaLabel,
  sortLotsNewestFirst,
} from "./pos-lot-view";

describe("pos lot view", () => {
  it("formats cost in HKD and keeps cents", () => {
    assert.match(formatLotCost(12.5), /12\.5/);
    assert.match(formatLotCost(30), /HK\$|\$/);
    assert.equal(formatLotCost(null), "未記成本");
  });

  it("shows the received date in Hong Kong time", () => {
    assert.equal(lotReceivedDate("2026-12-18T17:00:00.000Z"), "2026-12-19");
    assert.equal(lotReceivedDate("bad"), "日期不明");
  });

  it("joins source, tag and note", () => {
    assert.equal(lotDetail({ source: "RECEIPT", lotCode: "LOT-7", note: " 批發商A " }), "進貨 · LOT-7 · 批發商A");
    assert.equal(lotDetail({ source: "BUYBACK", lotCode: null, note: "" }), "收卡");
  });

  it("puts the newest lot first", () => {
    const lots = [
      { id: "a", receivedAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
      { id: "b", receivedAt: "2026-03-01T00:00:00Z", createdAt: "2026-03-01T00:00:00Z" },
    ];
    assert.deepEqual(sortLotsNewestFirst(lots).map((lot) => lot.id), ["b", "a"]);
  });

  it("round-trips the edit form time in Hong Kong time", () => {
    assert.equal(lotHktInputValue("2026-12-18T17:05:00.000Z"), "2026-12-19T01:05");
    assert.equal(lotHktInputToIso("2026-12-19T01:05"), "2026-12-18T17:05:00.000Z");
    assert.equal(lotHktInputToIso(""), null);
    assert.equal(lotHktInputValue("bad"), "");
    assert.equal(lotReceivedDateTime("2026-12-18T17:05:00.000Z"), "2026-12-19 01:05");
  });

  it("labels the stock change", () => {
    assert.equal(lotStockDeltaLabel(2), "現有庫存將同步調整 +2");
    assert.equal(lotStockDeltaLabel(-3), "現有庫存將同步調整 -3");
    assert.equal(lotStockDeltaLabel(0), "現有庫存不變");
  });
});
