import {
  EXPENSE_LABELS,
  roundMoney,
  saleCost,
  saleTotal,
  type Ledger,
  type PnlSummary,
} from "@/lib/pos-shared";

export const PNL_GRANULARITIES = ["hour", "day", "month"] as const;
export type PnlGranularity = (typeof PNL_GRANULARITIES)[number];

export const PNL_GRANULARITY_LABELS: Record<PnlGranularity, string> = {
  hour: "按小時",
  day: "按日",
  month: "按月",
};

/** Hours always drawn on a single-day chart, so a quiet morning still shows the trading day. */
export const PNL_SHOP_OPEN_HOUR = 12;
export const PNL_SHOP_CLOSE_HOUR = 21;

const DEFAULT_TIME_ZONE = "Asia/Hong_Kong";
const MAX_BUCKETS = 400;
const DAY_MS = 86_400_000;

export type PnlSeriesPoint = {
  key: string;
  label: string;
  caption: string;
  start: string;
  end: string;
  saleCount: number;
  revenue: number;
  cogs: number;
  expenses: number;
  /** 銷貨成本 + 開支, the same outflow summarizePnl subtracts from revenue. */
  outflow: number;
  netProfit: number;
};

export type PnlSeries = {
  granularity: PnlGranularity;
  from: string;
  to: string;
  points: PnlSeriesPoint[];
};

export function isPnlGranularity(value: unknown): value is PnlGranularity {
  return typeof value === "string" && (PNL_GRANULARITIES as readonly string[]).includes(value);
}

/** One day or less is hourly, up to about two months is daily, anything longer is monthly. */
export function pnlGranularity(from: Date, to: Date): PnlGranularity {
  const span = to.getTime() - from.getTime();
  if (span <= DAY_MS) return "hour";
  if (span <= 62 * DAY_MS) return "day";
  return "month";
}

function alignStart(date: Date, granularity: PnlGranularity) {
  const start = new Date(date);
  if (granularity === "hour") {
    start.setMinutes(0, 0, 0);
    return start;
  }
  start.setHours(0, 0, 0, 0);
  if (granularity === "month") start.setDate(1);
  return start;
}

function advance(date: Date, granularity: PnlGranularity) {
  const next = new Date(date);
  if (granularity === "hour") next.setHours(next.getHours() + 1);
  else if (granularity === "day") next.setDate(next.getDate() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

/** Bucket edges follow the server clock, the same way periodRange builds the report range. */
export function pnlBuckets(from: Date, to: Date, granularity: PnlGranularity) {
  const buckets: { start: Date; end: Date }[] = [];
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) return buckets;
  let cursor = alignStart(from, granularity);
  while (cursor <= to && buckets.length < MAX_BUCKETS) {
    const next = advance(cursor, granularity);
    const start = cursor < from ? new Date(from) : cursor;
    const end = new Date(Math.min(next.getTime() - 1, to.getTime()));
    buckets.push({ start, end });
    cursor = next;
  }
  return buckets;
}

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

type ClockParts = { year: number; month: number; day: number; hour: number; weekday: number };

function clockReader(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
    weekday: "short",
  });
  return (date: Date): ClockParts => {
    const parts = Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour: Number(parts.hour) % 24,
      weekday: WEEKDAY_INDEX[parts.weekday] ?? 0,
    };
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

function bucketText(granularity: PnlGranularity, current: ClockParts, previous: ClockParts | null) {
  const date = `${current.month}月${current.day}日`;
  if (granularity === "hour") {
    return {
      key: `${current.year}-${pad(current.month)}-${pad(current.day)}T${pad(current.hour)}`,
      label: `${pad(current.hour)}:00`,
      caption: `${date} ${pad(current.hour)}:00–${pad((current.hour + 1) % 24)}:00`,
    };
  }
  if (granularity === "day") {
    const showMonth = !previous || previous.month !== current.month;
    return {
      key: `${current.year}-${pad(current.month)}-${pad(current.day)}`,
      label: showMonth ? date : `${current.day}日`,
      caption: `${date}（${WEEKDAY[current.weekday]}）`,
    };
  }
  const showYear = !previous || previous.year !== current.year;
  return {
    key: `${current.year}-${pad(current.month)}`,
    label: showYear ? `${current.year}年${current.month}月` : `${current.month}月`,
    caption: `${current.year}年${current.month}月`,
  };
}

function findBucket(starts: number[], at: number) {
  let low = 0;
  let high = starts.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (starts[mid] <= at) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/**
 * Time-bucketed P&L for [from, to]. Uses the same rules as summarizePnl (voided sales
 * excluded, revenue after discount, net = revenue − 銷貨成本 − 開支), so the buckets add
 * up to the report totals.
 */
export function pnlSeries(
  ledger: Pick<Ledger, "sales" | "expenses">,
  from: Date,
  to: Date,
  options: { granularity?: PnlGranularity; timeZone?: string } = {},
): PnlSeries {
  const granularity = options.granularity ?? pnlGranularity(from, to);
  const buckets = pnlBuckets(from, to, granularity);
  const starts = buckets.map((bucket) => bucket.start.getTime());
  const totals = buckets.map(() => ({ saleCount: 0, revenue: 0, cogs: 0, expenses: 0 }));
  const fromMs = from.getTime();
  const toMs = to.getTime();
  const place = (iso: string) => {
    const at = new Date(iso).getTime();
    if (Number.isNaN(at) || at < fromMs || at > toMs) return null;
    const index = findBucket(starts, at);
    return index < 0 ? null : totals[index];
  };

  for (const sale of ledger.sales) {
    if (sale.voided) continue;
    const row = place(sale.createdAt);
    if (!row) continue;
    row.saleCount += 1;
    row.revenue += saleTotal(sale);
    row.cogs += saleCost(sale);
  }
  for (const expense of ledger.expenses) {
    const row = place(expense.createdAt);
    if (row) row.expenses += expense.amount;
  }

  const read = clockReader(options.timeZone ?? DEFAULT_TIME_ZONE);
  let previous: ClockParts | null = null;
  let points = buckets.map((bucket, index) => {
    const clock = read(bucket.start);
    const text = bucketText(granularity, clock, previous);
    previous = clock;
    const row = totals[index];
    const revenue = roundMoney(row.revenue);
    const cogs = roundMoney(row.cogs);
    const expenses = roundMoney(row.expenses);
    return {
      point: {
        ...text,
        start: bucket.start.toISOString(),
        end: bucket.end.toISOString(),
        saleCount: row.saleCount,
        revenue,
        cogs,
        expenses,
        outflow: roundMoney(cogs + expenses),
        netProfit: roundMoney(revenue - cogs - expenses),
      },
      hour: clock.hour,
      active: row.saleCount > 0 || row.expenses > 0,
    };
  });

  if (granularity === "hour") {
    const keep = points
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.active || (entry.hour >= PNL_SHOP_OPEN_HOUR && entry.hour <= PNL_SHOP_CLOSE_HOUR))
      .map(({ index }) => index);
    if (keep.length > 0) points = points.slice(keep[0], keep[keep.length - 1] + 1);
  }

  return {
    granularity,
    from: from.toISOString(),
    to: to.toISOString(),
    points: points.map((entry) => entry.point),
  };
}

export function pnlSeriesTotals(points: PnlSeriesPoint[]) {
  const sum = (pick: (point: PnlSeriesPoint) => number) => roundMoney(points.reduce((total, point) => total + pick(point), 0));
  return {
    revenue: sum((point) => point.revenue),
    outflow: sum((point) => point.outflow),
    netProfit: sum((point) => point.netProfit),
  };
}

export function pnlSeriesIsEmpty(series: Pick<PnlSeries, "points"> | null | undefined) {
  return !series || series.points.every((point) => point.saleCount === 0 && point.revenue === 0 && point.outflow === 0);
}

export type PnlBreakdownRow = { key: string; label: string; amount: number; share: number };
export type PnlBreakdownGroup = { total: number; rows: PnlBreakdownRow[] };

/** 收購 includes both 進貨 and 收卡: both are written as GOODS expenses. */
export const PNL_OUTFLOW_LABELS = {
  COGS: "銷貨成本",
  GOODS: "收購（進貨／收卡）",
} as const;

function group(rows: { key: string; label: string; amount: number }[]): PnlBreakdownGroup {
  const positive = rows.filter((row) => Number.isFinite(row.amount) && row.amount > 0);
  const total = roundMoney(positive.reduce((sum, row) => sum + row.amount, 0));
  return {
    total,
    rows: positive
      .map((row) => ({ ...row, share: total > 0 ? row.amount / total : 0 }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** Composition of the P&L summary: revenue by payment method, outflow by 銷貨成本 and expense category. */
export function pnlBreakdown(pnl: Pick<PnlSummary, "cogs" | "byPayment" | "byExpense">) {
  return {
    income: group(pnl.byPayment.map((row) => ({ key: row.method, label: row.label, amount: row.amount }))),
    outflow: group([
      { key: "COGS", label: PNL_OUTFLOW_LABELS.COGS, amount: pnl.cogs },
      ...pnl.byExpense.map((row) => ({
        key: row.category,
        label: row.category === "GOODS" ? PNL_OUTFLOW_LABELS.GOODS : (EXPENSE_LABELS[row.category] ?? row.label),
        amount: row.amount,
      })),
    ]),
  };
}

function niceStep(raw: number) {
  const exp = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / exp;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * exp;
}

/** Rounded axis covering [min, max] and always including zero, so negative net profit has room below the baseline. */
export function niceScale(min: number, max: number, tickCount = 4) {
  const low = Math.min(0, Number.isFinite(min) ? min : 0);
  const high = Math.max(0, Number.isFinite(max) ? max : 0);
  if (high - low <= 0) return { min: 0, max: 1, ticks: [0, 1] };
  const step = niceStep((high - low) / tickCount);
  const niceMin = Math.floor(low / step) * step;
  const niceMax = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = niceMin; value <= niceMax + step / 2; value += step) {
    ticks.push(Math.round(value * 100) / 100);
  }
  return { min: niceMin, max: niceMax, ticks };
}

export function formatMoneyTick(value: number) {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 10_000) {
    const wan = abs / 10_000;
    return `${sign}${Number.isInteger(wan) ? wan : wan.toFixed(1)}萬`;
  }
  return `${sign}${new Intl.NumberFormat("zh-HK", { maximumFractionDigits: 0 }).format(abs)}`;
}
