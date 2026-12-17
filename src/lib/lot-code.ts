import { normalizeBarcode } from "@/lib/pos-scan";

/** Same shape rules as a variant barcode, with lot-tag wording. Blank becomes null. */
export function normalizeLotCode(value: unknown): string | null {
  try {
    return normalizeBarcode(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("64")) throw new Error("批次標籤不可超過 64 個字");
    throw new Error("批次標籤格式不正確");
  }
}

/**
 * A later receipt keeps the current selling price unless staff explicitly
 * update it. Incoming cost is not a selling price. An unpriced variant still
 * needs an explicit price.
 */
export function resolveReceiptSellingPrice(input: {
  currentPrice: number;
  submittedPrice: number | null;
  updateSellingPrice: boolean;
}): { ok: true; price: number; writePrice: boolean } | { ok: false; error: string } {
  const current = Number.isFinite(input.currentPrice) ? input.currentPrice : 0;
  const hasPrice = current > 0;
  if (hasPrice && !input.updateSellingPrice) {
    return { ok: true, price: current, writePrice: false };
  }
  const submitted = input.submittedPrice;
  if (submitted == null || !Number.isFinite(submitted) || submitted < 0) {
    return { ok: false, error: "請填寫售價" };
  }
  return { ok: true, price: submitted, writePrice: true };
}
