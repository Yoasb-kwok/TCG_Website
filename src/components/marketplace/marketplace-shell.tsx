"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import { FoundationButton } from "@/components/foundations/button";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CatalogHitStrip } from "@/components/catalog/catalog-hit-strip";
import { FilterPanel } from "@/components/marketplace/filter-panel";
import { ProductsLoading } from "@/components/marketplace/products-loading";
import { CatalogProductCard } from "@/components/marketplace/catalog-product-card";
import { homeContainer } from "@/components/home/home-layout";
import type { ProductSort } from "@/lib/types";
import { catalogGame } from "@/lib/games";
import { describeProductCategoryQuery } from "@/lib/storefront-categories";
import {
  STOREFRONT_SORT_OPTIONS,
  applyCategoryFilters,
  catalogForRequest,
  categoryFilterKey,
  filtersFromSearchParams,
  searchParamsWithFilters,
  storefrontRequestParams,
  type FilterState,
} from "@/lib/storefront-query";
import type { ProductsResponse } from "@/lib/types";

export function MarketplaceShell({
  initialData,
  initialKey,
}: {
  initialData: ProductsResponse;
  initialKey: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const categoryKey = categoryFilterKey(searchParams);
  const [filters, setFilters] = useState<FilterState>(() => filtersFromSearchParams(searchParams));
  const [page, setPage] = useState(1);
  const urlKey = searchParams.toString();
  const [trackedUrl, setTrackedUrl] = useState(urlKey);
  const [trackedCategory, setTrackedCategory] = useState(categoryKey);
  const categoryChanged = trackedCategory !== categoryKey;
  if (categoryChanged) {
    setTrackedCategory(categoryKey);
    setFilters(applyCategoryFilters(filters, searchParams));
    setPage(1);
  }
  const [result, setResult] = useState<{ key: string; data: ProductsResponse }>({
    key: initialKey,
    data: initialData,
  });

  const urlChanged = trackedUrl !== urlKey;
  if (urlChanged) {
    setTrackedUrl(urlKey);
    setPage(1);
  }

  const currentPage = urlChanged || categoryChanged ? 1 : page;
  const activeFilters = categoryChanged ? applyCategoryFilters(filters, searchParams) : filters;
  const activeKey = storefrontRequestParams(searchParams, activeFilters, currentPage).toString();
  const serverMatch = activeKey === initialKey ? { key: initialKey, data: initialData } : null;
  const shown = catalogForRequest(serverMatch ?? result, activeKey);
  const catalogReady = shown !== null;

  useEffect(() => {
    if (catalogReady) return;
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
  }, [activeKey, catalogReady]);

  const changeFilters = (next: FilterState) => {
    setFilters(next);
    setPage(1);
    const params = searchParamsWithFilters(searchParams, next);
    const query = params.toString();
    if (query !== searchParams.toString()) {
      router.replace(query ? `/products?${query}` : "/products", { scroll: false });
    }
  };

  const searchQuery = searchParams.get("search")?.trim() ?? "";
  const game = catalogGame(searchParams.get("game"));
  const unsupportedGame = Boolean(game && !game.supported);
  const filterSource = shown ?? result.data;
  const categoryCaption = describeProductCategoryQuery({
    type: searchParams.get("type"),
    language: searchParams.get("language"),
    cardSet: searchParams.get("cardSet"),
    setCodes: searchParams.getAll("setCode"),
  });
  const preorderListing =
    searchParams.get("type") === "SEALED_BOX" &&
    !searchQuery &&
    !searchParams.get("game") &&
    !searchParams.get("language") &&
    !searchParams.get("cardSet") &&
    searchParams.getAll("setCode").length === 0;

  const submitSearch = (query: string) => {
    const params = new URLSearchParams(searchParams.toString());
    const trimmed = query.trim();
    if (trimmed) params.set("search", trimmed);
    else params.delete("search");
    params.delete("page");
    const next = params.toString();
    router.push(next ? `/products?${next}` : "/products");
  };

  return (
    <div className={`${homeContainer} flex flex-col gap-8 pt-16 pb-8 text-trtcg-ink`}>
      {searchQuery ? (
        <form
          className="flex flex-col items-stretch gap-4 rounded-[16px] bg-trtcg-surface p-6 shadow-trtcg-card sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            submitSearch(String(data.get("search") ?? ""));
          }}
        >
          <label className="flex min-w-0 flex-1 flex-col gap-2 text-[14px] font-medium">
            搜尋
            <input
              name="search"
              defaultValue={searchQuery}
              key={searchQuery}
              placeholder="搜尋商品、卡名或卡號…"
              className="h-[48px] rounded-[12px] border border-trtcg-input-border bg-trtcg-surface px-4 text-[16px] font-normal text-trtcg-ink outline-none focus:border-trtcg-gold"
            />
          </label>
          <FoundationButton type="submit" variant="primary" className="shrink-0">
            搜尋
          </FoundationButton>
        </form>
      ) : null}
      <div className="flex flex-col gap-3">
        <h1 className="text-[40px] font-medium leading-[1.3] text-trtcg-ink">
          {searchQuery ? `搜尋「${searchQuery}」` : game ? game.label : "商品"}
        </h1>
        {categoryCaption && !preorderListing && (
          <p className="text-[16px] leading-[1.65] text-trtcg-muted">分類：{categoryCaption}</p>
        )}
        {shown && (
          <p className="text-[16px] leading-[1.65] text-trtcg-muted">
            {unsupportedGame
              ? "此遊戲尚未上架，暫時只提供 Pokémon TCG。"
              : searchQuery
                ? `找到 ${shown.total} 件相關商品${
                    shown.catalog && shown.catalog.total > 0 ? `，卡表 ${shown.catalog.total} 張` : ""
                  }`
                : `共 ${shown.total} 件商品`}
          </p>
        )}
      </div>

      <div className="flex flex-col items-start gap-8 xl:flex-row">
        <div className="hidden shrink-0 xl:block">
          {filterSource && (
            <FilterPanel
              filters={activeFilters}
              onChange={changeFilters}
              availableFilters={filterSource.filters}
              idPrefix="desk"
            />
          )}
        </div>

        <div className="flex w-full min-w-0 flex-1 flex-col gap-6" data-product-list={shown ? "ready" : "pending"}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Sheet>
              <SheetTrigger
                render={
                  <Button variant="outline" className="border-[#080808] bg-white text-[#0a0a09] xl:hidden">
                    <Filter className="mr-2 h-4 w-4" />
                    篩選
                  </Button>
                }
              />
              <SheetContent side="left" className="w-80 border-[#e7e1d6] bg-[#f7f5ef] text-[#0a0a09]">
                <SheetHeader>
                  <SheetTitle>篩選</SheetTitle>
                </SheetHeader>
                {filterSource && (
                  <FilterPanel
                    filters={activeFilters}
                    onChange={changeFilters}
                    availableFilters={filterSource.filters}
                    idPrefix="sheet"
                  />
                )}
              </SheetContent>
            </Sheet>
            <p className="hidden text-[14px] font-medium leading-[1.45] text-trtcg-ink xl:block">篩選</p>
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
                {STOREFRONT_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {shown ? (
            <>
              {searchQuery && shown.catalog && (
                <CatalogHitStrip
                  cards={shown.catalog.cards}
                  total={shown.catalog.total}
                  hint="官方卡名對照。未上架的卡沒有售價，也不會加入購物車。"
                />
              )}
              {shown.products.length === 0 ? (
                <p className="py-24 text-center text-muted-foreground">
                  {unsupportedGame
                    ? "此遊戲尚未上架"
                    : shown.catalog && shown.catalog.total > 0
                      ? "沒有上架商品。上面是卡表對照。"
                      : "沒有符合條件的商品"}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {shown.products.map((product) => (
                      <CatalogProductCard key={product.id} product={product} />
                    ))}
                  </div>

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
        </div>
      </div>
    </div>
  );
}
