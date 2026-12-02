import type { Prisma } from "@/generated/prisma/client";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

/**
 * Product has no recycle boolean, and RecycleListing belongs to the unapplied
 * CMS migration. This uses the existing ShopBoard table under its own id so the
 * live scoreboard row ("shop") is left alone.
 */
export const RECYCLE_FLAG_BOARD_ID = "product-recycle-flags";

export function recycleFlagIds(state: unknown): string[] {
  if (!state || typeof state !== "object") return [];
  const ids = (state as { productIds?: unknown }).productIds;
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id.length > 0))];
}

export async function productNeedsRecycle(productId: string): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const row = await getPrisma().shopBoard.findUnique({ where: { id: RECYCLE_FLAG_BOARD_ID } });
  return recycleFlagIds(row?.state).includes(productId);
}

export async function setProductRecycleFlag(productId: string, needsRecycle: boolean): Promise<boolean> {
  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    const row = await tx.shopBoard.findUnique({ where: { id: RECYCLE_FLAG_BOARD_ID } });
    const ids = new Set(recycleFlagIds(row?.state));
    if (needsRecycle) ids.add(productId);
    else ids.delete(productId);
    const state = { productIds: [...ids] } as Prisma.InputJsonValue;
    if (row) {
      await tx.shopBoard.update({ where: { id: RECYCLE_FLAG_BOARD_ID }, data: { state } });
    } else {
      await tx.shopBoard.create({ data: { id: RECYCLE_FLAG_BOARD_ID, state } });
    }
  });
  return needsRecycle;
}
