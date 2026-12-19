import { formatStaffMoney } from "@/lib/format";
import { roundMoney } from "@/lib/pos-shared";
import { isSingleProductType } from "@/lib/product-type-display";

/** 回收（收卡）只適用於單卡。飲品／零食、卡盒、配件等一律不設回收。 */
export const BUYBACK_SINGLE_ONLY_ERROR = "回收只適用於單卡，其他貨品不可回收";

export function productTypeSupportsBuyback(type: string | null | undefined): boolean {
  return typeof type === "string" && isSingleProductType(type);
}

/** 非單卡寫入時一律用這組值，舊資料也會在下次儲存時清掉。 */
export const CLEARED_CATALOG_BUYBACK = {
  buybackPrice: null,
  targetBuybackQty: null,
  needsBuyback: false,
} as const;

/** Matches the one-off buyback unit-price cap. A catalog offer is not a transaction. */
export const CATALOG_BUYBACK_PRICE_MAX = 1_000_000;
export const CATALOG_TARGET_BUYBACK_QTY_MAX = 999_999;

export type CatalogBuybackWrite = {
  buybackPrice?: number | null;
  targetBuybackQty?: number | null;
  /** 是否需回收。與價錢、數量獨立。 */
  needsBuyback?: boolean;
};

export function parseCatalogBuybackPrice(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (isBlank(value)) return { ok: true, value: null };
  const amount = readNumber(value);
  if (amount == null || amount < 0 || amount > CATALOG_BUYBACK_PRICE_MAX) {
    return { ok: false, error: "回收價必須是 0 至 1,000,000 的金額" };
  }
  return { ok: true, value: roundMoney(amount) };
}

export function parseTargetBuybackQty(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (isBlank(value)) return { ok: true, value: null };
  const amount = readNumber(value);
  if (
    amount == null ||
    !Number.isInteger(amount) ||
    amount < 0 ||
    amount > CATALOG_TARGET_BUYBACK_QTY_MAX
  ) {
    return { ok: false, error: "希望回收數量必須是 0 至 999,999 的整數" };
  }
  return { ok: true, value: amount };
}

/**
 * 是否需回收。省略、空白或 null 在建立時存成否。
 * 只接受布林值，避免把字串 "false" 存成需要回收。
 */
export function parseNeedsBuyback(
  value: unknown,
): { ok: true; value: boolean } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, value: false };
  if (typeof value === "boolean") return { ok: true, value };
  return { ok: false, error: "是否需回收必須是布林值" };
}

/** Create path. A missing price or quantity is stored as unset. A missing flag is false. */
export function catalogBuybackPayload(
  buybackPrice: unknown,
  targetBuybackQty: unknown,
  needsBuyback?: unknown,
) {
  const price = parseCatalogBuybackPrice(buybackPrice);
  if (!price.ok) return price;
  const quantity = parseTargetBuybackQty(targetBuybackQty);
  if (!quantity.ok) return quantity;
  const flag = parseNeedsBuyback(needsBuyback);
  if (!flag.ok) return flag;
  return {
    ok: true as const,
    buybackPrice: price.value,
    targetBuybackQty: quantity.value,
    needsBuyback: flag.value,
  };
}

/**
 * Edit path. Keys that the client did not send stay unchanged,
 * so an older request cannot wipe a saved offer.
 */
export function catalogBuybackPatch(
  body: object,
): { ok: true; data: CatalogBuybackWrite } | { ok: false; error: string } {
  const data: CatalogBuybackWrite = {};
  if ("buybackPrice" in body) {
    const price = parseCatalogBuybackPrice(body.buybackPrice);
    if (!price.ok) return price;
    data.buybackPrice = price.value;
  }
  if ("targetBuybackQty" in body) {
    const quantity = parseTargetBuybackQty(body.targetBuybackQty);
    if (!quantity.ok) return quantity;
    data.targetBuybackQty = quantity.value;
  }
  if ("needsBuyback" in body) {
    const flag = parseNeedsBuyback(body.needsBuyback);
    if (!flag.ok) return flag;
    data.needsBuyback = flag.value;
  }
  return { ok: true, data };
}

export function catalogBuybackPriceLabel(price: number | null | undefined) {
  if (typeof price !== "number" || !Number.isFinite(price)) return "回收價 未設定";
  return `回收價 ${formatStaffMoney(price)}`;
}

export function catalogTargetBuybackQtyLabel(quantity: number | null | undefined) {
  if (typeof quantity !== "number" || !Number.isInteger(quantity)) return "希望回收數量 未設定";
  return `希望回收數量 ${quantity}`;
}

export function catalogNeedsBuybackLabel(needsBuyback: boolean | null | undefined) {
  return needsBuyback ? "是否需回收 是" : "是否需回收 否";
}

/** 商品名單的回收資料行。非單卡回傳 null，整行不顯示。 */
export function catalogBuybackSummary(
  type: string | null | undefined,
  variant: {
    buybackPrice?: number | null;
    targetBuybackQty?: number | null;
    needsBuyback?: boolean | null;
  },
): string | null {
  if (!productTypeSupportsBuyback(type)) return null;
  return [
    catalogBuybackPriceLabel(variant.buybackPrice),
    catalogTargetBuybackQtyLabel(variant.targetBuybackQty),
    catalogNeedsBuybackLabel(variant.needsBuyback),
  ].join(" · ");
}

function isBlank(value: unknown) {
  return value == null || (typeof value === "string" && value.trim() === "");
}

function readNumber(value: unknown) {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(amount)) return null;
  return amount;
}
