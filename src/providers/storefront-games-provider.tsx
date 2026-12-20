"use client";

import { createContext, useContext } from "react";
import { defaultStorefrontGames, type StorefrontGameTheme } from "@/lib/storefront-games";

const StorefrontGamesContext = createContext<StorefrontGameTheme[]>(defaultStorefrontGames());

export function StorefrontGamesProvider({
  games,
  children,
}: {
  games: StorefrontGameTheme[];
  children: React.ReactNode;
}) {
  return <StorefrontGamesContext.Provider value={games}>{children}</StorefrontGamesContext.Provider>;
}

export function useStorefrontGames(): StorefrontGameTheme[] {
  return useContext(StorefrontGamesContext);
}
