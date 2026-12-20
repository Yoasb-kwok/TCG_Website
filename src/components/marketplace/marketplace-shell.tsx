"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CatalogHitStrip } from "@/components/catalog/catalog-hit-strip";
import { ComingSoonGame } from "@/components/marketplace/coming-soon-game";
import { FilterPanel } from "@/components/marketplace/filter-panel";
import { GameLineNav } from "@/components/marketplace/game-line-nav";
import { ProductsLoading } from "@/components/marketplace/products-loading";
import { CatalogProductCard, CatalogProductRow } from "@/components/marketplace/catalog-product-card";
import { SingleGroupList } from "@/components/marketplace/single-group-list";
import { CatalogViewToggle, CategorySearch } from "@/components/marketplace/catalog-toolbar";
import { homeContainer } from "@/components/home/home-layout";
import type { ProductSort } from "@/lib/types";
import { catalogGame, isSupportedCatalogGame, type CatalogGame } from "@/lib/games";
import { findGameTheme } from "@/lib/storefront-games";
import { useStorefrontGames } from "@/providers/storefront-games-provider";
import { productIsOutOfStock } from "@/lib/phase2/storefront-copy";
import { groupStorefrontSingles, isSinglesListing } from "@/lib/single-groups";
import { describeProductCategoryQuery } from "@/lib/storefront-categories";
import {
  STOREFRONT_SORT_OPTIONS,
  applyCategoryFilters,
  catalogForRequest,
  categoryFilterKey,
  classifyRouterFilterEcho,
  filtersFromSearchParams,
  sameQueryString,
  searchParamsWithFilters,
  storefrontProductsHref,
  storefrontRequestParams,
  type FilterQuerySync,
  type FilterState,
} from "@/lib/storefront-query";
import type { ProductsResponse } from "@/lib/types";

function withoutInStock(key: string) {
  const params = new URLSearchParams(key);
  params.delete("inStock");
  return params.toString();
}

const EMPTY_FILTER_SYNC: FilterQuerySync = {
  latestQuery: null,
  baseQuery: null,
  confirmed: false,
  publishedQueries: [],
};

function withPublishedQuery(current: FilterQuerySync, query: string, routerQuery: string): FilterQuerySync {
  const starting = current.latestQuery === null;
  return {
    latestQuery: query,
    baseQuery: starting ? routerQuery : current.baseQuery,
    confirmed: starting ? false : current.confirmed && sameQueryString(routerQuery, query),
    publishedQueries: starting ? [query] : [...current.publishedQueries, query],
  };
}

/** The address bar is updated before Next's router, so a fast second tap must read it. */
function browserProductsQuery(fallback: string): string {
  if (typeof window === "undefined" || window.location.pathname !== "/products") return fallback;
  return window.location.search.replace(/^\?/, "");
}

/** The products page swaps the generic demo for CATALOG_FRAME_PRODUCTS. Those ids stay on the first paint only. */
function isFrameOverlay(data: ProductsResponse) {
  return data.products.some((product) => product.id.startsWith("frame-"));
}

export function MarketplaceShell({
  initialData,
  initialKey,
}: {
  initialData: ProductsResponse;
  initialKey: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const gameThemes = useStorefrontGames();
  const sortOptions = STOREFRONT_SORT_OPTIONS;
  const categoryKey = categoryFilterKey(searchParams);
  const routerQuery = searchParams.toString();
  const [filters, setFilters] = useState<FilterState>(() => filtersFromSearchParams(searchParams));
  const [page, setPage] = useState(1);
  const [trackedUrl, setTrackedUrl] = useState(routerQuery);
  const [trackedCategory, setTrackedCategory] = useState(categoryKey);
  const [sync, setSync] = useState<FilterQuerySync>(EMPTY_FILTER_SYNC);
  const repairCountRef = useRef(0);
  const repairKeyRef = useRef<string | null>(null);
  const echo = classifyRouterFilterEcho(sync, routerQuery);
  const categoryChanged = trackedCategory !== categoryKey;
  const adoptingExternal = echo === "external" && (categoryChanged || sync.latestQuery !== null);
  let adoptedFilters = filters;
  let visibleSync = sync;
  if (echo === "caught-up") {
    if (!sync.confirmed) {
      visibleSync = { ...sync, confirmed: true };
      setSync(visibleSync);
    }
    if (categoryChanged) {
      setTrackedCategory(categoryKey);
      setPage(1);
    }
  } else if (adoptingExternal) {
    adoptedFilters = categoryChanged ? applyCategoryFilters(filters, searchParams) : filters;
    const query = searchParamsWithFilters(routerQuery, adoptedFilters).toString();
    if (categoryChanged) {
      setTrackedCategory(categoryKey);
      setFilters(adoptedFilters);
      setPage(1);
    }
    visibleSync = sameQueryString(query, routerQuery)
      ? EMPTY_FILTER_SYNC
      : {
          latestQuery: query,
          baseQuery: routerQuery,
          confirmed: false,
          publishedQueries: [query],
        };
    setSync(visibleSync);
  }
  const [result, setResult] = useState<{ key: string; data: ProductsResponse }>({
    key: initialKey,
    data: initialData,
  });

  const urlChanged = trackedUrl !== routerQuery;
  if (urlChanged && echo !== "ignore-stale") {
    setTrackedUrl(routerQuery);
    setPage(1);
  }

  const currentPage = (adoptingExternal && categoryChanged) || (urlChanged && echo !== "ignore-stale") ? 1 : page;
  const activeFilters = adoptingExternal && categoryChanged ? adoptedFilters : filters;
  const visibleQuery = visibleSync.latestQuery ?? routerQuery;
  const visibleParams = new URLSearchParams(visibleQuery);
  const activeKey = storefrontRequestParams(visibleParams, activeFilters, currentPage).toString();
  const frameInStock =
    isFrameOverlay(initialData) &&
    activeFilters.inStock &&
    withoutInStock(activeKey) === withoutInStock(initialKey)
      ? initialData.products.filter((product) => !productIsOutOfStock(product.variants))
      : null;
  const frameShown: ProductsResponse | null = frameInStock
    ? { ...initialData, products: frameInStock, total: frameInStock.length, totalPages: 1 }
    : null;
  const serverMatch = activeKey === initialKey ? { key: initialKey, data: initialData } : null;
  const shown = frameShown ?? catalogForRequest(serverMatch ?? result, activeKey);
  const catalogReady = shown !== null;
  const theme = findGameTheme(gameThemes, visibleParams.get("game"));
  const game: CatalogGame | null = theme
    ? {
        slug: theme.slug,
        label: theme.label,
        supported: isSupportedCatalogGame(theme.slug),
        ...(theme.subtitle ? { secondary: theme.subtitle } : {}),
      }
    : catalogGame(visibleParams.get("game"));
  const comingSoon = Boolean(game && !game.supported);

  useLayoutEffect(() => {
    const latest = sync.latestQuery;
    if (repairKeyRef.current !== latest) {
      repairKeyRef.current = latest;
      repairCountRef.current = 0;
    }
    if (latest === null || window.location.pathname !== "/products") return;
    const currentQuery = window.location.search.replace(/^\?/, "");
    if (sameQueryString(currentQuery, latest)) return;
    const stalePublish = sync.publishedQueries.some(
      (query) => sameQueryString(query, currentQuery) && !sameQueryString(query, latest),
    );
    const unconfirmedBase =
      !sync.confirmed && sync.baseQuery !== null && sameQueryString(currentQuery, sync.baseQuery);
    if ((!stalePublish && !unconfirmedBase) || repairCountRef.current >= 4) return;
    repairCountRef.current += 1;
    window.history.replaceState(null, "", storefrontProductsHref(latest));
  }, [sync]);

  useEffect(() => {
    if (catalogReady || comingSoon) return;
    const controller = new AbortController();
    let cancelled = false;
    const key = activeKey;
    const run = async () => {
      try {
        const res = await fetch(`/api/products?${key}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) return;
        const json = (await res.json()) as ProductsResponse;
        if (!cancelled) setResult({ key, data: json });
      } catch (error) {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
      }
    };
    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeKey, catalogReady, comingSoon]);

  const publishQuery = (query: string) => {
    setSync((current) => withPublishedQuery(current, query, routerQuery));
    const currentQuery = window.location.search.replace(/^\?/, "");
    if (window.location.pathname === "/products" && sameQueryString(currentQuery, query)) return;
    window.history.replaceState(null, "", storefrontProductsHref(query));
  };

  // router.replace waits for a new products payload. A second tap in that gap
  // still saw the old query, and the late navigation copied it back onto the checkbox.
  const changeFilters = (next: FilterState) => {
    setFilters(next);
    setPage(1);
    publishQuery(searchParamsWithFilters(browserProductsQuery(routerQuery), next).toString());
  };

  const searchQuery = visibleParams.get("search")?.trim() ?? "";
  const filterSource = shown ?? result.data;
  const listedProducts = shown
    ? activeFilters.inStock
      ? shown.products.filter((product) => !productIsOutOfStock(product.variants))
      : shown.products
    : [];
  const categoryCaption = describeProductCategoryQuery({
    type: activeFilters.types[0] ?? null,
    language: activeFilters.languages[0] ?? null,
    cardSet: activeFilters.cardSets[0] ?? null,
    setCodes: activeFilters.setCodes,
  });
  const latestListing = visibleParams.get("listing") === "latest";
  const catalogView = visibleParams.get("view") === "list" ? "list" : "grid";
  const hasCategory = Boolean(categoryCaption || game || latestListing);
  const singleGroups =
    shown && isSinglesListing({ types: activeFilters.types })
      ? groupStorefrontSingles(listedProducts, shown.seriesNames)
      : null;

  const setCatalogView = (next: "grid" | "list") => {
    const params = new URLSearchParams(browserProductsQuery(routerQuery));
    if (next === "list") params.set("view", "list");
    else params.delete("view");
    publishQuery(params.toString());
  };

  const submitSearch = (query: string) => {
    const params = new URLSearchParams(browserProductsQuery(routerQuery));
    const trimmed = query.trim();
    if (trimmed) params.set("search", trimmed);
    else params.delete("search");
    params.delete("page");
    const next = params.toString();
    setSync((current) => withPublishedQuery(current, next, routerQuery));
    router.push(storefrontProductsHref(next));
  };

  return (
    <div className={`${homeContainer} flex flex-col gap-8 pt-16 pb-8 text-trtcg-ink`}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <h1 className="text-[40px] font-medium leading-[1.3] text-trtcg-ink">
            {searchQuery && !hasCategory
              ? `搜尋「${searchQuery}」`
              : latestListing
                ? "最新預訂"
                : game
                  ? game.label
                  : "商品"}
          </h1>
          {latestListing && !searchQuery ? (
            <p className="text-[16px] leading-[1.65] text-trtcg-muted">最新上架及預購商品，不限封盒。</p>
          ) : null}
          {game?.secondary && !searchQuery && !latestListing ? (
            <p className="text-[16px] leading-[1.65] text-trtcg-muted">{game.secondary}</p>
          ) : null}
          {categoryCaption && !latestListing && !comingSoon && (
            <p className="text-[16px] leading-[1.65] text-trtcg-muted">分類：{categoryCaption}</p>
          )}
          {shown && !comingSoon && (
            <p className="text-[16px] leading-[1.65] text-trtcg-muted">
              {searchQuery && !hasCategory
                ? `找到 ${
                    activeFilters.inStock && shown.totalPages <= 1 ? listedProducts.length : shown.total
                  } 件相關商品${
                    shown.catalog && shown.catalog.total > 0 ? `，卡表 ${shown.catalog.total} 張` : ""
                  }`
                : `共 ${
                    activeFilters.inStock && shown.totalPages <= 1 ? listedProducts.length : shown.total
                  } 件商品`}
            </p>
          )}
        </div>
        {!comingSoon ? <CategorySearch query={searchQuery} onSubmit={submitSearch} /> : null}
      </div>

      <div className="flex flex-col items-start gap-8 xl:flex-row">
        <div className="flex w-full min-w-0 shrink-0 flex-col gap-6 xl:sticky xl:top-[172px] xl:max-h-[calc(100vh-172px-1rem)] xl:w-[248px] xl:overflow-x-hidden xl:overflow-y-auto">
          <GameLineNav idPrefix="desk" listClassName="max-h-80 overflow-y-auto xl:max-h-none xl:overflow-visible" />
        </div>

        <div className="flex w-full min-w-0 flex-1 flex-col gap-6" data-product-list={comingSoon ? "coming-soon" : shown ? "ready" : "pending"}>
          {comingSoon && game ? (
            <ComingSoonGame game={game} />
          ) : (
          <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Sheet>
              <SheetTrigger
                render={
                  <Button variant="outline" className="border-[#080808] bg-white text-[#0a0a09]">
                    <Filter className="mr-2 h-4 w-4" />
                    篩選
                  </Button>
                }
              />
              <SheetContent
                side="left"
                panelWidth="left-third"
                closeClassName="text-trtcg-ink hover:bg-trtcg-paper"
                className="gap-0 border-0 bg-trtcg-surface text-trtcg-ink shadow-none"
              >
                <SheetHeader className="shrink-0 bg-trtcg-surface pr-14">
                  <SheetTitle className="text-trtcg-ink">篩選</SheetTitle>
                </SheetHeader>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-trtcg-surface">
                  {filterSource && (
                    <FilterPanel
                      filters={activeFilters}
                      onChange={changeFilters}
                      availableFilters={filterSource.filters}
                      idPrefix="sheet"
                      className="min-h-full w-full max-w-none rounded-none bg-trtcg-surface xl:w-full"
                    />
                  )}
                </div>
              </SheetContent>
            </Sheet>
            <div className="ml-auto hidden items-center gap-2 xl:flex">
              <CatalogViewToggle value={catalogView} onChange={setCatalogView} />
              {sortOptions.length > 0 ? (
                <label className="flex items-center gap-2 text-[14px] font-medium leading-[1.45] text-trtcg-ink">
                  <span>排序</span>
                  <select
                    aria-label="排序"
                    value={activeFilters.sort}
                    onChange={(event) =>
                      changeFilters({ ...activeFilters, sort: event.target.value as ProductSort })
                    }
                    className="h-[48px] w-[200px] rounded-[10px] border border-trtcg-header bg-trtcg-surface px-3 text-[14px] font-bold text-trtcg-header"
                  >
                    {sortOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>
          {shown ? (
            <>
              {searchQuery && !hasCategory && shown.catalog && (
                <CatalogHitStrip
                  cards={shown.catalog.cards}
                  total={shown.catalog.total}
                  hint="官方卡名對照。未上架的卡沒有售價，也不會加入購物車。"
                />
              )}
              {listedProducts.length === 0 ? (
                <p className="py-24 text-center text-muted-foreground">
                  {shown.catalog && shown.catalog.total > 0
                    ? "沒有上架商品。上面是卡表對照。"
                    : "沒有符合條件的商品"}
                </p>
              ) : (
                <>
                  {singleGroups ? (
                    <SingleGroupList groups={singleGroups} view={catalogView} />
                  ) : catalogView === "list" ? (
                    <div className="flex flex-col gap-2">
                      {listedProducts.map((product) => (
                        <CatalogProductRow key={product.id} product={product} />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                      {listedProducts.map((product) => (
                        <CatalogProductCard key={product.id} product={product} />
                      ))}
                    </div>
                  )}

                  {shown.totalPages > 1 && (
                    <div className="mt-8 flex items-center justify-center gap-2">
                      <Button
                        variant="outline"
                        className="border-border text-foreground"
                        disabled={currentPage <= 1}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        上一頁
                      </Button>
                      <span className="text-sm text-muted-foreground">
                        {currentPage} / {shown.totalPages}
                      </span>
                      <Button
                        variant="outline"
                        className="border-border text-foreground"
                        disabled={currentPage >= shown.totalPages}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        下一頁
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <ProductsLoading />
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
}
