import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import { ensureShopBoardTable } from "@/lib/shop-board";
import {
  defaultStorefrontGames,
  storedStorefrontGames,
  type StorefrontGameTheme,
} from "@/lib/storefront-games";

/**
 * ShopBoard is the shop's id → JSON table. The game themes live in their own
 * row there, so saving them needs no schema change.
 */
export const STOREFRONT_GAMES_ROW_ID = "storefront-games";

export interface StorefrontGamesState {
  games: StorefrontGameTheme[];
  /** False until an admin saves; the storefront then uses the starting list. */
  persisted: boolean;
}

export async function readStorefrontGames(): Promise<StorefrontGamesState> {
  if (!isDatabaseConfigured()) return { games: defaultStorefrontGames(), persisted: false };
  try {
    const prisma = getPrisma();
    await ensureShopBoardTable(prisma);
    const row = await prisma.shopBoard.findUnique({ where: { id: STOREFRONT_GAMES_ROW_ID } });
    if (!row) return { games: defaultStorefrontGames(), persisted: false };
    return { games: storedStorefrontGames(row.state), persisted: true };
  } catch (error) {
    console.error("storefront games read failed", error);
    return { games: defaultStorefrontGames(), persisted: false };
  }
}

/** One read per request for the layout, header and products page. */
export const getStorefrontGames = cache(async () => (await readStorefrontGames()).games);

export async function writeStorefrontGames(games: StorefrontGameTheme[]): Promise<StorefrontGameTheme[]> {
  const prisma = getPrisma();
  await ensureShopBoardTable(prisma);
  const state = { games } as unknown as Prisma.InputJsonValue;
  await prisma.shopBoard.upsert({
    where: { id: STOREFRONT_GAMES_ROW_ID },
    create: { id: STOREFRONT_GAMES_ROW_ID, state },
    update: { state },
  });
  return games;
}
