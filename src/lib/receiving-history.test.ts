import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EMPTY_RECEIVING_FILTERS,
  formatHktDateTime,
  hasReceivingFilters,
  hktDayRange,
  matchesReceivingFilters,
  parseReceivingHistoryFilters,
  receivingHistoryCsv,
  receivingHistoryParams,
  type ReceivingHistoryRow,
} from "./receiving-history";

const row: ReceivingHistoryRow = {
  id: "r1",
  receivedAt: "2026-12-18T16:30:00.000Z",
  productId: "p1",
  variantId: "v1",
  name: "噴火龍 ex",
  sku: "SV3-125",
  condition: "Near Mint (NM)",
  type: "SINGLE",
  setCode: "SV3",
  rarityTier: "SAR",
  quantity: 4,
  remaining: 3,
  unitCost: 80,
  unitPrice: 150,
  lotCode: "LOT-A",
  note: "供應商甲",
};

describe("receiving history filters", () => {
  it("parses query params and drops invalid dates and prices", () => {
    const filters = parseReceivingHistoryFilters(
      new URLSearchParams("from=2026-12-01&to=bad&type=SINGLE&setCode=SV3&rarityTier=SAR&priceBasis=price&minPrice=10&maxPrice=-5"),
    );
    assert.deepEqual(filters, {
      from: "2026-12-01",
      to: "",
      type: "SINGLE",
      setCode: "SV3",
      rarityTier: "SAR",
      priceBasis: "price",
      minPrice: 10,
      maxPrice: null,
    });
  });

  it("round-trips through query params and only sends priceBasis with a price bound", () => {
    assert.equal(receivingHistoryParams(EMPTY_RECEIVING_FILTERS).toString(), "");
    assert.equal(hasReceivingFilters(EMPTY_RECEIVING_FILTERS), false);
    const filters = { ...EMPTY_RECEIVING_FILTERS, setCode: "M3", minPrice: 0 };
    const params = receivingHistoryParams(filters);
    assert.equal(params.get("priceBasis"), "cost");
    assert.deepEqual(parseReceivingHistoryFilters(params), filters);
  });

  it("treats dates as whole Hong Kong days", () => {
    const range = hktDayRange("2026-12-19", "2026-12-19");
    assert.equal(range.gte?.toISOString(), "2026-12-18T16:00:00.000Z");
    assert.equal(range.lt?.toISOString(), "2026-12-19T16:00:00.000Z");
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, from: "2026-12-19", to: "2026-12-19" }), true);
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, to: "2026-12-18" }), false);
  });

  it("filters by type, series, rarity and the chosen price basis", () => {
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, type: "SEALED_BOX" }), false);
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, setCode: "SV3", rarityTier: "SAR" }), true);
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, rarityTier: "SR" }), false);
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, minPrice: 100 }), false);
    assert.equal(matchesReceivingFilters(row, { ...EMPTY_RECEIVING_FILTERS, priceBasis: "price", minPrice: 100, maxPrice: 150 }), true);
  });
});

describe("receiving history output", () => {
  it("formats timestamps in Hong Kong time", () => {
    assert.equal(formatHktDateTime(row.receivedAt), "2026-12-19 00:30");
    assert.equal(formatHktDateTime("nope"), "");
  });

  it("builds CSV rows with labels and blank remaining when untracked", () => {
    const csv = receivingHistoryCsv([row, { ...row, id: "r2", remaining: null, lotCode: null, note: "" }], {
      type: (value) => (value === "SINGLE" ? "單卡" : value),
      setCode: (value) => `${value} 系列`,
      rarityTier: (value) => value,
    });
    assert.equal(csv[0][0], "收貨時間（香港）");
    assert.deepEqual(csv[1], [
      "2026-12-19 00:30",
      "噴火龍 ex",
      "SV3-125",
      "單卡",
      "SV3 系列",
      "SAR",
      "4",
      "3",
      "80",
      "150",
      "LOT-A",
      "供應商甲",
    ]);
    assert.equal(csv[2][7], "");
    assert.equal(csv[2][10], "");
  });
});
