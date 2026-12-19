import { CLEARED_CATALOG_BUYBACK, productTypeSupportsBuyback } from "@/lib/buyback-catalog";
import { taxonomyFromCard } from "@/lib/card-taxonomy";
import { getSortIndexFromMap } from "@/lib/taxonomy-db";

/**
 * 非單卡商品的商品類型。
 * 建立時省略或空白會存成 ACCESSORY。
 * 更新時空白是錯誤；SINGLE 一律拒絕，單卡要走單卡上架。
 * 其餘文字原樣保存（ACCESSORY、FOOD_BEVERAGE、SEALED_BOX、BOOSTER_PACK、GIFT_BOX，以及標籤管理裡的其他 PRODUCT_TYPE）。
 */
export function normalizeNonSingleProductType(
  value: unknown,
  mode: "create" | "patch",
): { ok: true; value: string } | { ok: false; error: string } {
  if (value == null || (typeof value === "string" && value.trim() === "")) {
    if (mode === "create") return { ok: true, value: "ACCESSORY" };
    return { ok: false, error: "請選擇商品類型" };
  }
  if (typeof value !== "string") return { ok: false, error: "商品類型必須是文字" };
  const type = value.trim();
  if (type === "SINGLE") {
    return { ok: false, error: "單卡請用單卡上架，不能寫入配件或卡盒的商品類型" };
  }
  return { ok: true, value: type };
}

/** 系列編號。空白或 null 代表清除。不是文字則拒絕。 */
export function normalizeCatalogSetCode(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value == null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "系列編號必須是文字" };
  const trimmed = value.trim();
  return { ok: true, value: trimmed ? trimmed : null };
}

export function setCodeColumns(
  setCode: string | null,
  sortMap: Record<string, number>,
) {
  return {
    setCode,
    cardSet: setCode,
    setSortIndex: setCode ? getSortIndexFromMap(sortMap, setCode, 999) : 999,
  };
}

/**
 * 非單卡（含 ACCESSORY）若 CSV 或寫入有給系列編號，就保留該代碼。
 * 單卡另有必填規則，這裡不處理。沒有系列編號時回 null，呼叫端不要覆寫。
 */
export function nonSingleSetTaxonomy(
  type: string,
  setCode: string | undefined,
  name: string,
) {
  if (type === "SINGLE") return null;
  const trimmed = setCode?.trim();
  if (!trimmed) return null;
  return taxonomyFromCard({ setCode: trimmed, name });
}

/**
 * 配件 PATCH 只在請求真的帶了鍵時才改商品類型或系列編號。
 * 現有配件編輯表單還沒送這兩個欄位，省略必須保留資料庫裡的值。
 * 要清除系列編號，請送 `setCode: null` 或 `""`。
 */
export function accessoryTypeSetFromBody(body: object): { type?: unknown; setCode?: unknown } {
  const patch: { type?: unknown; setCode?: unknown } = {};
  if ("type" in body) patch.type = body.type;
  if ("setCode" in body) patch.setCode = body.setCode;
  return patch;
}

/** 管理端讀商品時，Web 會用到的類型、系列與回收旗標。非單卡一律沒有回收。 */
export function adminCatalogReadModel(product: {
  type: string;
  setCode?: string | null;
  variants: {
    needsBuyback?: boolean | null;
    buybackPrice?: number | null;
    targetBuybackQty?: number | null;
  }[];
}) {
  const variant = product.variants[0];
  if (!productTypeSupportsBuyback(product.type)) {
    return {
      type: product.type,
      setCode: product.setCode ?? null,
      ...CLEARED_CATALOG_BUYBACK,
    };
  }
  return {
    type: product.type,
    setCode: product.setCode ?? null,
    needsBuyback: variant?.needsBuyback === true,
    buybackPrice: variant?.buybackPrice ?? null,
    targetBuybackQty: variant?.targetBuybackQty ?? null,
  };
}
