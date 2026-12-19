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
