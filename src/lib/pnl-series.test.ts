import assert from "node:assert/strict";
import test from "node:test";
import {
  formatMoneyTick,
  niceScale,
  pnlBreakdown,
  pnlBuckets,
  pnlGranularity,
  pnlSeries,
  pnlSeriesIsEmpty,
  pnlSeriesTotals,
} from "./pnl-series";
import { periodRange, summarizePnl } from "./pos-ledger";
import type { Expense, ExpenseCategory, Ledger, Sale } from "./pos-shared";

/** Labels are checked in the test clock's own zone so they line up with the local Date constructors below. */
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

function sale(at: Date, items: [price: number, cost: number, qty?: number][], extra: Partial<Sale> = {}): Sale {
  return {
    id: crypto.randomUUID(),
    createdAt: at.toISOString(),
    paymentMethod: "CASH",
    discount: 0,
    note: "",
    voided: false,
    items: items.map(([unitPrice, unitCost, quantity = 1]) => ({
      id: crypto.randomUUID(),
      name: "Booster",
      sku: null,
      quantity,
      unitPrice,
      unitCost,
    })),
    ...extra,
  };
}

function expense(at: Date, category: ExpenseCategory, amount: number): Expense {
  return { id: crypto.randomUUID(), createdAt: at.toISOString(), category, amount, note: "" };
}

function ledger(sales: Sale[], expenses: Expense[]): Ledger {
  return { sales, expenses, receipts: [], buybacks: [] };
}

test("pnlGranularity picks hours for a day, days for a month, months for a year", () => {
  const now = new Date(2026, 11, 19, 15);
  assert.equal(pnlGranularity(periodRange("today", now).from, periodRange("today", now).to), "hour");
  assert.equal(pnlGranularity(periodRange("week", now).from, periodRange("week", now).to), "day");
  assert.equal(pnlGranularity(periodRange("month", now).from, periodRange("month", now).to), "day");
  assert.equal(pnlGranularity(periodRange("year", now).from, periodRange("year", now).to), "month");
});

test("pnlBuckets covers the range without gaps or overlap", () => {
  const { from, to } = periodRange("week", new Date(2026, 11, 19, 15));
  const buckets = pnlBuckets(from, to, "day");
  assert.equal(buckets.length, 6, "Monday 14 Dec to Saturday 19 Dec");
  assert.equal(buckets[0].start.getTime(), from.getTime());
  assert.equal(buckets.at(-1)?.end.getTime(), to.getTime());
  for (let index = 1; index < buckets.length; index += 1) {
    assert.equal(buckets[index].start.getTime(), buckets[index - 1].end.getTime() + 1);
  }
  assert.deepEqual(pnlBuckets(to, from, "day"), []);
});

test("pnlBuckets splits a year into calendar months up to today", () => {
  const { from, to } = periodRange("year", new Date(2026, 4, 10, 9));
  const buckets = pnlBuckets(from, to, "month");
  assert.equal(buckets.length, 5);
  assert.equal(buckets[1].start.getMonth(), 1);
  assert.equal(buckets[1].start.getDate(), 1);
});

test("pnlSeries buckets add up to summarizePnl for the same range", () => {
  const now = new Date(2026, 11, 19, 18);
  const { from, to } = periodRange("month", now);
  const data = ledger(
    [
      sale(new Date(2026, 11, 2, 14), [[55, 32, 2]]),
      sale(new Date(2026, 11, 2, 16), [[120, 80]], { discount: 10, paymentMethod: "PAYME" }),
      sale(new Date(2026, 11, 9, 13), [[33.3, 20.1, 3]]),
      sale(new Date(2026, 11, 9, 13), [[999, 500]], { voided: true }),
      sale(new Date(2026, 10, 30, 13), [[400, 100]]),
      sale(new Date(2026, 11, 19, 17), [[88, 40]], { paymentMethod: "FPS" }),
    ],
    [
      expense(new Date(2026, 11, 1, 10), "RENT", 8000),
      expense(new Date(2026, 11, 9, 12), "GOODS", 350.5),
      expense(new Date(2026, 11, 12, 20), "WAGES", 1200),
      expense(new Date(2026, 10, 28, 12), "OTHER", 77),
    ],
  );
  const summary = summarizePnl(data, from, to);
  const series = pnlSeries(data, from, to, { timeZone: localZone });
  assert.equal(series.granularity, "day");
  assert.equal(series.points.length, 19);

  const totals = pnlSeriesTotals(series.points);
  assert.equal(totals.revenue, summary.revenue);
  assert.equal(totals.outflow, Math.round((summary.cogs + summary.expenses) * 100) / 100);
  assert.equal(totals.netProfit, summary.netProfit);
  assert.equal(
    series.points.reduce((sum, point) => sum + point.saleCount, 0),
    summary.saleCount,
  );

  const second = series.points[1];
  assert.equal(second.key, "2026-12-02");
  assert.equal(second.label, "2日");
  assert.equal(second.saleCount, 2);
  assert.equal(second.revenue, 220);
  assert.equal(second.cogs, 144);
  assert.equal(second.netProfit, 76);

  const first = series.points[0];
  assert.equal(first.label, "12月1日");
  assert.equal(first.caption, "12月1日（二）");
  assert.equal(first.revenue, 0);
  assert.equal(first.outflow, 8000);
  assert.equal(first.netProfit, -8000);
});

test("pnlSeries keeps shop hours on a quiet day and widens for late activity", () => {
  const now = new Date(2026, 11, 19, 23);
  const { from, to } = periodRange("today", now);
  const quiet = pnlSeries(ledger([], []), from, to, { timeZone: localZone });
  assert.equal(quiet.granularity, "hour");
  assert.deepEqual(
    quiet.points.map((point) => point.label),
    ["12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00"],
  );
  assert.equal(pnlSeriesIsEmpty(quiet), true);
  assert.equal(pnlSeriesIsEmpty(null), true);

  const busy = pnlSeries(
    ledger([sale(new Date(2026, 11, 19, 23, 30), [[50, 20]])], [expense(new Date(2026, 11, 19, 9, 5), "SUPPLIES", 30)]),
    from,
    to,
    { timeZone: localZone },
  );
  assert.equal(busy.points[0].label, "09:00");
  assert.equal(busy.points[0].expenses, 30);
  assert.equal(busy.points.at(-1)?.label, "23:00");
  assert.equal(busy.points.at(-1)?.revenue, 50);
  assert.equal(busy.points.at(-1)?.caption, "12月19日 23:00–00:00");
  assert.equal(pnlSeriesIsEmpty(busy), false);
});

test("pnlSeries labels months and honours an explicit granularity", () => {
  const { from, to } = periodRange("year", new Date(2026, 2, 5, 12));
  const monthly = pnlSeries(ledger([sale(new Date(2026, 1, 14, 15), [[100, 60]])], []), from, to, {
    timeZone: localZone,
  });
  assert.deepEqual(
    monthly.points.map((point) => point.label),
    ["2026年1月", "2月", "3月"],
  );
  assert.equal(monthly.points[1].revenue, 100);

  const daily = pnlSeries(ledger([], []), from, to, { granularity: "day", timeZone: localZone });
  assert.equal(daily.granularity, "day");
  assert.equal(daily.points.length, 31 + 28 + 5);
  assert.equal(daily.points[31].label, "2月1日");
});

test("pnlBreakdown lists real payment methods and outflow categories with shares", () => {
  const breakdown = pnlBreakdown({
    cogs: 300,
    byPayment: [
      { method: "CASH", label: "現金", amount: 250 },
      { method: "PAYME", label: "PayMe", amount: 750 },
    ],
    byExpense: [
      { category: "GOODS", label: "進貨", amount: 500 },
      { category: "RENT", label: "租金", amount: 200 },
    ],
  });
  assert.equal(breakdown.income.total, 1000);
  assert.deepEqual(
    breakdown.income.rows.map((row) => [row.label, row.share]),
    [
      ["PayMe", 0.75],
      ["現金", 0.25],
    ],
  );
  assert.equal(breakdown.outflow.total, 1000);
  assert.deepEqual(
    breakdown.outflow.rows.map((row) => row.label),
    ["收購（進貨／收卡）", "銷貨成本", "租金"],
  );

  const empty = pnlBreakdown({ cogs: 0, byPayment: [], byExpense: [] });
  assert.deepEqual(empty, { income: { total: 0, rows: [] }, outflow: { total: 0, rows: [] } });
});

test("niceScale always includes zero and rounds to readable ticks", () => {
  assert.deepEqual(niceScale(0, 0), { min: 0, max: 1, ticks: [0, 1] });
  const positive = niceScale(0, 1830);
  assert.equal(positive.min, 0);
  assert.equal(positive.max, 2000);
  assert.deepEqual(positive.ticks, [0, 500, 1000, 1500, 2000]);
  const mixed = niceScale(-8000, 1200);
  assert.ok(mixed.min <= -8000);
  assert.ok(mixed.max >= 1200);
  assert.ok(mixed.ticks.includes(0));
  assert.equal(niceScale(Number.NaN, 50).min, 0);
});

test("formatMoneyTick compacts large HKD amounts", () => {
  assert.equal(formatMoneyTick(0), "0");
  assert.equal(formatMoneyTick(2500), "2,500");
  assert.equal(formatMoneyTick(20000), "2萬");
  assert.equal(formatMoneyTick(-15000), "-1.5萬");
});
