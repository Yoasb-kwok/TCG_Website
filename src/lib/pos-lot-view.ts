import type { LotSource, LotView } from "@/lib/inventory/store";

const SOURCE_LABELS: Record<LotSource, string> = {
  RECEIPT: "進貨",
  BUYBACK: "收卡",
  ADJUSTMENT: "調整",
  OPENING: "期初",
};

export function lotSourceLabel(source: LotSource): string {
  return SOURCE_LABELS[source] ?? source;
}

export function lotReceivedDate(receivedAt: string): string {
  const date = new Date(receivedAt);
  if (Number.isNaN(date.getTime())) return "日期不明";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

const HKT_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 給 datetime-local 用的香港時間，例如 2026-12-19T09:30。香港沒有夏令時間，固定 +08:00。 */
export function lotHktInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + HKT_OFFSET_MS).toISOString().slice(0, 16);
}

/** 把 datetime-local 的香港時間轉回 ISO。格式不對時回傳 null。 */
export function lotHktInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(`${value.length === 16 ? `${value}:00` : value}+08:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** 收貨日期時間（香港時間），例如 2026-12-19 09:30。 */
export function lotReceivedDateTime(receivedAt: string): string {
  const value = lotHktInputValue(receivedAt);
  return value ? value.replace("T", " ") : "日期不明";
}

/** 現有庫存同步調整的提示，例如 +2 或 -3。 */
export function lotStockDeltaLabel(delta: number): string {
  if (!Number.isFinite(delta) || delta === 0) return "現有庫存不變";
  return `現有庫存將同步調整 ${delta > 0 ? "+" : "-"}${Math.abs(delta)}`;
}

/** 批次成本可以有角，售價格式會四捨五入，所以另外格式化。 */
export function formatLotCost(unitCost: number | null): string {
  if (unitCost == null || !Number.isFinite(unitCost)) return "未記成本";
  return new Intl.NumberFormat("zh-HK", {
    style: "currency",
    currency: "HKD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(unitCost);
}

export function lotDetail(lot: Pick<LotView, "source" | "lotCode" | "note">): string {
  return [lotSourceLabel(lot.source), lot.lotCode ?? "", lot.note.trim()].filter(Boolean).join(" · ");
}

/** 新的批次放最前，方便剛入庫後即時看到。 */
export function sortLotsNewestFirst<T extends Pick<LotView, "receivedAt" | "createdAt">>(lots: T[]): T[] {
  return [...lots].sort(
    (a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.createdAt.localeCompare(a.createdAt),
  );
}
