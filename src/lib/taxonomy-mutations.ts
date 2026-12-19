import { parseFallbackTaxonomyId } from "@/lib/storefront-filter-taxonomy";
import { ALL_TAXONOMY_KINDS, type TaxonomyKind } from "@/lib/taxonomy-types";

/** A taxonomy failure whose message is safe to show in the admin UI. */
export class TaxonomyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "TaxonomyError";
  }
}

export const TAXONOMY_NOT_FOUND_MESSAGE = "找不到此標籤，可能已被刪除。請重新整理後再試。";
export const TAXONOMY_BUILT_IN_DELETE_MESSAGE =
  "此標籤是內建或由現有商品帶出，並未儲存在標籤表，無法刪除。如不想在前台顯示，請按眼睛圖示停用（隱藏）。";

export function isFallbackTaxonomyId(id: string): boolean {
  return id.startsWith("fallback:");
}

export function parseTaxonomyKind(raw: string | null | undefined): TaxonomyKind | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (!ALL_TAXONOMY_KINDS.includes(value as TaxonomyKind)) {
    throw new TaxonomyError("標籤類型不正確", 400);
  }
  return value as TaxonomyKind;
}

/**
 * Maps any taxonomy failure to a status and a message for the admin UI.
 * Raw Prisma errors carry the query invocation, so they are never passed through.
 */
export function taxonomyErrorResponse(
  error: unknown,
  fallbackMessage: string,
): { status: number; error: string } {
  if (error instanceof TaxonomyError) {
    return { status: error.status, error: error.message };
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "P2025") return { status: 404, error: TAXONOMY_NOT_FOUND_MESSAGE };
  if (code === "P2002") return { status: 409, error: "已有相同代碼的標籤" };
  console.error("taxonomy request failed", error);
  return { status: 500, error: fallbackMessage };
}

export interface TaxonomyDeleteStore {
  deleteMany(args: { where: { id: string; kind?: TaxonomyKind } }): Promise<{ count: number }>;
}

/**
 * Deletes exactly one stored row by id. When the caller names a kind, a row of
 * another kind is never touched. Built-in and product-derived rows have no id
 * in the table, so they can only be hidden.
 */
export async function deleteTaxonomyRow(
  store: TaxonomyDeleteStore,
  id: string,
  expectedKind?: TaxonomyKind,
): Promise<void> {
  const target = id.trim();
  if (!target) throw new TaxonomyError("缺少標籤 ID", 400);
  if (isFallbackTaxonomyId(target)) {
    if (!parseFallbackTaxonomyId(target)) throw new TaxonomyError(TAXONOMY_NOT_FOUND_MESSAGE, 404);
    throw new TaxonomyError(TAXONOMY_BUILT_IN_DELETE_MESSAGE, 400);
  }
  const { count } = await store.deleteMany({
    where: { id: target, ...(expectedKind ? { kind: expectedKind } : {}) },
  });
  if (count === 0) throw new TaxonomyError(TAXONOMY_NOT_FOUND_MESSAGE, 404);
}
