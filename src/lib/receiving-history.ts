/** 收貨紀錄頁：篩選、香港時間範圍、CSV。不碰資料庫，方便測試。 */

export const RECEIVING_TIMEZONE = "Asia/Hong_Kong";
export const RECEIVING_PAGE_SIZE = 50;
export const RECEIVING_EXPORT_LIMIT = 5000;

/** cost = 收貨單位成本；price = 收貨時記下的售價。 */
export type ReceivingPriceBasis = "cost" | "price";

export const RECEIVING_PRICE_BASES: { value: ReceivingPriceBasis; label: string }[] = [
  { value: "cost", label: "單位成本" },
  { value: "price", label: "售價" },
];

export type ReceivingHistoryFilters = {
  /** YYYY-MM-DD，香港日期，包括當日。 */
  from: string;
  to: string;
  type: string;
  setCode: string;
  rarityTier: string;
  priceBasis: ReceivingPriceBasis;
  minPrice: number | null;
  maxPrice: number | null;
};

export const EMPTY_RECEIVING_FILTERS: ReceivingHistoryFilters = {
  from: "",
  to: "",
  type: "",
  setCode: "",
  rarityTier: "",
  priceBasis: "cost",
  minPrice: null,
  maxPrice: null,
};

export type ReceivingHistoryRow = {
  id: string;
  receivedAt: string;
  productId: string;
  variantId: string;
  name: string;
  sku: string | null;
  condition: string | null;
  type: string | null;
  setCode: string | null;
  rarityTier: string | null;
  quantity: number;
  /** 這批貨尚餘數量。沒有批次紀錄時為 null。 */
  remaining: number | null;
  unitCost: number;
  unitPrice: number;
  lotCode: string | null;
  note: string;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!DATE_PATTERN.test(trimmed)) return "";
  const date = new Date(`${trimmed}T00:00:00+08:00`);
  return Number.isNaN(date.getTime()) ? "" : trimmed;
}

function money(value: string | null | undefined): number | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return null;
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function parseReceivingHistoryFilters(params: URLSearchParams): ReceivingHistoryFilters {
  return {
    from: validDate(params.get("from")),
    to: validDate(params.get("to")),
    type: params.get("type")?.trim() ?? "",
    setCode: params.get("setCode")?.trim() ?? "",
    rarityTier: params.get("rarityTier")?.trim() ?? "",
    priceBasis: params.get("priceBasis") === "price" ? "price" : "cost",
    minPrice: money(params.get("minPrice")),
    maxPrice: money(params.get("maxPrice")),
  };
}

export function receivingHistoryParams(filters: ReceivingHistoryFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.type) params.set("type", filters.type);
  if (filters.setCode) params.set("setCode", filters.setCode);
  if (filters.rarityTier) params.set("rarityTier", filters.rarityTier);
  if (filters.minPrice != null || filters.maxPrice != null) params.set("priceBasis", filters.priceBasis);
  if (filters.minPrice != null) params.set("minPrice", String(filters.minPrice));
  if (filters.maxPrice != null) params.set("maxPrice", String(filters.maxPrice));
  return params;
}

export function hasReceivingFilters(filters: ReceivingHistoryFilters): boolean {
  return receivingHistoryParams(filters).toString() !== "";
}

/** 香港日期轉成 UTC 範圍：from 當日 00:00 起，到 to 翌日 00:00 前。 */
export function hktDayRange(from: string, to: string): { gte?: Date; lt?: Date } {
  const range: { gte?: Date; lt?: Date } = {};
  if (from) range.gte = new Date(`${from}T00:00:00+08:00`);
  if (to) range.lt = new Date(new Date(`${to}T00:00:00+08:00`).getTime() + 86_400_000);
  return range;
}

export function receivingPriceRange(filters: ReceivingHistoryFilters): { gte?: number; lte?: number } {
  const range: { gte?: number; lte?: number } = {};
  if (filters.minPrice != null) range.gte = filters.minPrice;
  if (filters.maxPrice != null) range.lte = filters.maxPrice;
  return range;
}

/** 檔案帳（未接資料庫）時在記憶體篩選。資料庫路徑用同一套條件組成查詢。 */
export function matchesReceivingFilters(row: ReceivingHistoryRow, filters: ReceivingHistoryFilters): boolean {
  const at = new Date(row.receivedAt).getTime();
  const days = hktDayRange(filters.from, filters.to);
  if (days.gte && at < days.gte.getTime()) return false;
  if (days.lt && at >= days.lt.getTime()) return false;
  if (filters.type && row.type !== filters.type) return false;
  if (filters.setCode && row.setCode !== filters.setCode) return false;
  if (filters.rarityTier && row.rarityTier !== filters.rarityTier) return false;
  const amount = filters.priceBasis === "price" ? row.unitPrice : row.unitCost;
  const prices = receivingPriceRange(filters);
  if (prices.gte != null && amount < prices.gte) return false;
  if (prices.lte != null && amount > prices.lte) return false;
  return true;
}

const hktParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: RECEIVING_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** 2026-12-19 15:52（香港時間） */
export function formatHktDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(hktParts.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export type ReceivingHistoryPage = {
  rows: ReceivingHistoryRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** 匯出時是否已包括全部符合的紀錄。 */
  complete: boolean;
};

export type ReceivingLabels = {
  type: (value: string) => string;
  setCode: (value: string) => string;
  rarityTier: (value: string) => string;
};

export function receivingHistoryCsv(rows: ReceivingHistoryRow[], labels: ReceivingLabels): string[][] {
  return [
    ["收貨時間（香港）", "商品", "SKU", "類型", "系列編號", "稀有度", "收貨數量", "尚餘數量", "單位成本 (HKD)", "售價 (HKD)", "批次標籤", "備註"],
    ...rows.map((row) => [
      formatHktDateTime(row.receivedAt),
      row.name,
      row.sku ?? "",
      row.type ? labels.type(row.type) : "",
      row.setCode ? labels.setCode(row.setCode) : "",
      row.rarityTier ? labels.rarityTier(row.rarityTier) : "",
      String(row.quantity),
      row.remaining == null ? "" : String(row.remaining),
      String(row.unitCost),
      String(row.unitPrice),
      row.lotCode ?? "",
      row.note,
    ]),
  ];
}
