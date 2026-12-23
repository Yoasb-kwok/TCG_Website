"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronLeft, Pencil, Trash2 } from "lucide-react";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { CatalogHitStrip } from "@/components/catalog/catalog-hit-strip";
import { SafeProductImage } from "@/components/catalog/safe-product-image";
import { LotDeleteDialog, LotEditDialog, type LotChange } from "@/components/pos/pos-lot-dialogs";
import { PosShell } from "@/components/pos/pos-nav";
import { usePosTaxonomyChoices } from "@/components/pos/pos-shelf-filters";
import {
  downloadCsv,
  posBlackBtn,
  posGhostBtn,
  posInput,
  posKindLabel,
  posSelectClass,
  posSub,
  posTitle,
  posWhen,
} from "@/components/pos/pos-ui";
import { PRODUCT_TYPES } from "@/lib/constants";
import { fetchCatalogProducts } from "@/lib/fetch-catalog-products";
import {
  inventoryNeedsFullList,
  parsePosShelfPageSize,
  POS_SHELF_DEFAULT_PAGE_SIZE,
  POS_SHELF_PAGE_SIZES,
  posShelfPageSizeLabel,
  type PosShelfPageSize,
} from "@/lib/pos-catalog-filter";
import { formatPrice } from "@/lib/format";
import type { LotView } from "@/lib/inventory/store";
import { formatLotCost, lotDetail, lotReceivedDate, sortLotsNewestFirst } from "@/lib/pos-lot-view";
import type { Receipt } from "@/lib/pos-shared";
import type { CatalogSearchHit, ProductSort, ProductWithVariants } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";

const KINDS = [{ value: "", label: "全部" }, ...PRODUCT_TYPES] as const;
const STOCK_FILTERS = [
  { value: "all", label: "全部" },
  { value: "out", label: "缺貨" },
  { value: "low", label: "低庫存" },
  { value: "unpriced", label: "未定價" },
  { value: "in", label: "有貨" },
] as const;

type StockFilter = (typeof STOCK_FILTERS)[number]["value"];

type LotState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; lots: LotView[]; untracked: number };

function stockTags(stock: number, price: number, foil: boolean) {
  const tags: { label: string; className: string }[] = [];
  if (stock <= 0) tags.push({ label: "缺貨", className: "bg-red-100 text-red-800" });
  else if (stock <= 2) tags.push({ label: "低庫存", className: "bg-amber-100 text-amber-900" });
  if (price <= 0) tags.push({ label: "未定價", className: "bg-muted text-muted-foreground" });
  if (foil) tags.push({ label: "閃", className: "bg-pink-100 text-pink-800" });
  return tags;
}

function matchesStock(stock: number, price: number, filter: StockFilter) {
  if (filter === "out") return stock <= 0;
  if (filter === "low") return stock > 0 && stock <= 2;
  if (filter === "unpriced") return price <= 0;
  if (filter === "in") return stock > 0;
  return true;
}

const fieldClass = posInput;

function stockStatus(stock: number, price: number) {
  if (price <= 0 && stock <= 0) return "缺貨";
  if (stock <= 0) return "缺貨";
  if (stock <= 2) return "低庫存";
  if (price <= 0) return "未定價";
  return "正常";
}

export function PosReceiving() {
  const { labelFor } = usePublicTaxonomy();
  const { series, rarities } = usePosTaxonomyChoices();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ProductSort>("newest");
  const [kind, setKind] = useState("");
  const [setCode, setSetCode] = useState("");
  const [rarityTier, setRarityTier] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [pageSize, setPageSize] = useState<PosShelfPageSize>(POS_SHELF_DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [complete, setComplete] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [products, setProducts] = useState<ProductWithVariants[]>([]);
  const [catalogCards, setCatalogCards] = useState<CatalogSearchHit[]>([]);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [updatePrice, setUpdatePrice] = useState(false);
  const [lotCode, setLotCode] = useState("");
  const [notice, setNotice] = useState("");
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [inboundOpen, setInboundOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [lotsByVariant, setLotsByVariant] = useState<Record<string, LotState>>({});
  const [lotAction, setLotAction] = useState<{ kind: "edit" | "delete"; lot: LotView; productName: string } | null>(null);
  const [lotNotice, setLotNotice] = useState<{ variantId: string; text: string } | null>(null);
  const quantityRef = useRef<HTMLInputElement>(null);

  const searching = query.trim().length > 0;
  const needsFullList = inventoryNeedsFullList({ search: query, stock: stockFilter });

  const narrow = (patch: { query?: string; kind?: string; setCode?: string; rarityTier?: string }) => {
    if (patch.query !== undefined) setQuery(patch.query);
    if (patch.kind !== undefined) setKind(patch.kind);
    if (patch.setCode !== undefined) setSetCode(patch.setCode);
    if (patch.rarityTier !== undefined) setRarityTier(patch.rarityTier);
    setPage(1);
  };

  const loadLots = async (variantId: string, quiet = false) => {
    if (!quiet) setLotsByVariant((current) => ({ ...current, [variantId]: { status: "loading" } }));
    try {
      const res = await fetch(`/api/pos/inventory/lots?variantId=${encodeURIComponent(variantId)}&includeEmpty=1`);
      const data = (await res.json().catch(() => ({}))) as {
        lots?: LotView[];
        untracked?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "未能讀取批次");
      setLotsByVariant((current) => ({
        ...current,
        [variantId]: { status: "ready", lots: sortLotsNewestFirst(data.lots ?? []), untracked: data.untracked ?? 0 },
      }));
    } catch (failure) {
      setLotsByVariant((current) => ({
        ...current,
        [variantId]: {
          status: "error",
          message: failure instanceof Error && failure.message ? failure.message : "未能讀取批次",
        },
      }));
    }
  };

  const toggleLots = (variantId: string) => {
    const opening = !expanded.has(variantId);
    setExpanded((current) => {
      const next = new Set(current);
      if (opening) next.add(variantId);
      else next.delete(variantId);
      return next;
    });
    const cached = lotsByVariant[variantId];
    if (opening && (!cached || cached.status === "error")) void loadLots(variantId);
  };

  /** 入庫或撤銷後，展開中的即時重讀，收起的清走快取，下次展開再讀。 */
  const refreshLots = (variantIds: string[]) => {
    setLotsByVariant((current) => {
      const next = { ...current };
      for (const id of variantIds) delete next[id];
      return next;
    });
    for (const id of variantIds) if (expanded.has(id)) void loadLots(id);
  };

  const loadReceipts = async () => {
    const res = await fetch("/api/pos/receipts");
    const data = (await res.json()) as { receipts: Receipt[] };
    setReceipts(data.receipts ?? []);
  };

  useEffect(() => {
    loadReceipts().catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      const run = async () => {
        const data = await fetchCatalogProducts(
          {
            search: query,
            type: kind || undefined,
            setCodes: setCode ? [setCode] : undefined,
            rarityTiers: rarityTier ? [rarityTier] : undefined,
            sort,
          },
          needsFullList ? { all: true } : { page, pageSize },
        );
        if (cancelled) return;
        setProducts((current) =>
          needsFullList || page === 1 ? data.products : [...current, ...data.products],
        );
        setCatalogCards(searching ? data.catalogCards : []);
        setCatalogTotal(searching ? data.catalogTotal : 0);
        setTotal(data.total);
        setComplete(needsFullList ? data.complete : page >= data.totalPages);
      };
      run().catch(() => {
        if (cancelled) return;
        setProducts([]);
        setCatalogCards([]);
        setCatalogTotal(0);
        setTotal(0);
        setComplete(true);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, searching, sort, kind, setCode, rarityTier, page, pageSize, needsFullList, refreshKey]);

  const selected =
    products.find((product) => product.variants.some((entry) => entry.id === selectedVariantId)) ?? null;
  const variant = selected?.variants.find((entry) => entry.id === selectedVariantId) ?? null;
  const qty = Math.max(0, Math.floor(Number(quantity) || 0));
  const cost = Number(unitCost);
  const totalCost = qty > 0 && Number.isFinite(cost) && cost >= 0 ? qty * cost : 0;

  const choose = (product: ProductWithVariants, nextId: string) => {
    const next = product.variants.find((entry) => entry.id === nextId);
    setSelectedVariantId(nextId);
    setQuantity("1");
    setUnitCost("");
    setUnitPrice(next && next.price > 0 ? String(next.price) : "");
    setUpdatePrice(false);
    setLotCode("");
    setError("");
    setNotice("");
  };

  const openInbound = () => {
    setInboundOpen(true);
    setError("");
    window.setTimeout(() => {
      document.getElementById("stock-inbound")?.scrollIntoView({ block: "nearest" });
      if (selectedVariantId) quantityRef.current?.focus();
    }, 0);
  };

  const receive = async () => {
    if (!selected || !variant) return;
    setError("");
    setNotice("");
    setPending(true);
    const keepPrice = variant.price > 0 && !updatePrice;
    try {
      const res = await fetch("/api/pos/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selected.id,
          variantId: variant.id,
          name: selected.name,
          sku: variant.sku,
          quantity: qty,
          unitCost: cost,
          unitPrice: keepPrice ? variant.price : Number(unitPrice),
          updateSellingPrice: variant.price > 0 ? updatePrice : true,
          lotCode: lotCode.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "未能入貨");
        return;
      }
      const tagged = lotCode.trim();
      const kept = variant.price > 0 && !updatePrice;
      setNotice(
        [
          "已入庫",
          tagged ? `批次標籤 ${tagged}` : "",
          kept ? `售價維持 ${formatPrice(variant.price)}` : "",
        ]
          .filter(Boolean)
          .join("。") + "。",
      );
      setQuantity("1");
      setUnitCost("");
      setLotCode("");
      setUpdatePrice(false);
      setPage(1);
      setRefreshKey((current) => current + 1);
      refreshLots([variant.id]);
      await loadReceipts();
    } catch {
      setError("未能入貨，請再試一次");
    } finally {
      setPending(false);
    }
  };

  const undo = async (id: string) => {
    if (!window.confirm("撤銷這筆進貨？庫存會扣回，進貨成本也不再計入損益。")) return;
    await fetch(`/api/pos/receipts?id=${id}`, { method: "DELETE" });
    const undone = receipts.find((receipt) => receipt.id === id);
    setPage(1);
    setRefreshKey((current) => current + 1);
    if (undone) refreshLots([undone.variantId]);
    await loadReceipts();
  };

  const applyLotChange = (change: LotChange, text: string) => {
    setLotAction(null);
    setProducts((current) =>
      current.map((product) =>
        product.variants.some((entry) => entry.id === change.variantId)
          ? {
              ...product,
              variants: product.variants.map((entry) =>
                entry.id === change.variantId ? { ...entry, stock: change.stock } : entry,
              ),
            }
          : product,
      ),
    );
    setLotNotice({ variantId: change.variantId, text });
    void loadLots(change.variantId, true);
    if (change.receiptId) loadReceipts().catch(() => undefined);
  };

  const stockOf = (variantId: string) =>
    products.flatMap((product) => product.variants).find((entry) => entry.id === variantId)?.stock ?? 0;

  const stockChangeText = (delta: number, stock: number) =>
    delta === 0 ? `庫存不變（${stock}）` : `庫存 ${delta > 0 ? "+" : "-"}${Math.abs(delta)}，現為 ${stock}`;

  const scanIntoReceiving = async (code: string) => {
    setQuery(code);
    setPage(1);
    try {
      const res = await fetch(`/api/pos/lookup?q=${encodeURIComponent(code)}`);
      const data = (await res.json()) as {
        match?: { product: ProductWithVariants; variantId: string } | null;
      };
      const match = data.match;
      if (!match) {
        setError("沒有完全相符嘅條碼、SKU 或批次標籤。卡表如果有這張，請先在後台上架，再入貨。");
        return;
      }
      setProducts((current) =>
        current.some((product) => product.id === match.product.id) ? current : [match.product, ...current],
      );
      choose(match.product, match.variantId);
      setInboundOpen(true);
    } catch {
      setError("搜尋失敗，請再試一次");
    }
  };

  const rows = products
    .flatMap((product) =>
      product.variants
        .filter((item) => matchesStock(item.stock, item.price, stockFilter))
        .map((item) => ({ product, item })),
    )
    .sort((a, b) => {
      if (sort === "priceAsc") return a.item.price - b.item.price;
      if (sort === "priceDesc") return b.item.price - a.item.price;
      return 0;
    });

  const exportRows = () => {
    downloadCsv("pos-inventory.csv", [
      ["商品", "系列 / 類型", "售價", "庫存", "狀態"],
      ...rows.map(({ product, item }) => [
        product.name,
        [product.setCode ? labelFor("SET_CODE", product.setCode) : "", posKindLabel(product.type, product.type)].filter(Boolean).join(" · "),
        item.price > 0 ? String(item.price) : "",
        String(item.stock),
        stockStatus(item.stock, item.price),
      ]),
    ]);
  };

  return (
    <PosShell current="receiving">
      <div className="flex h-full min-h-0 flex-col gap-6 overflow-auto px-4 py-6 lg:px-16 lg:py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className={posTitle}>倉存</h1>
            <p className={posSub}>列出全部貨品，可用類型、系列或稀有度收窄，再收貨入庫。</p>
          </div>
          <BarcodeScanButton label="開始掃描" className={cn(posBlackBtn, "w-[160px] border-0")} onDetect={(code) => void scanIntoReceiving(code)} />
        </div>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={query}
                onChange={(event) => narrow({ query: event.target.value })}
                placeholder="搜尋商品、卡號或條碼"
                aria-label="搜尋倉存"
                className={cn(fieldClass, "min-w-[240px] max-w-[480px] flex-1")}
              />
              <select
                value={sort}
                aria-label="排序"
                onChange={(event) => {
                  setSort(event.target.value as ProductSort);
                  setPage(1);
                }}
                className={posSelectClass()}
              >
                <option value="newest">最新上架</option>
                <option value="setCode">系列編號</option>
                <option value="rarityTier">稀有度</option>
                <option value="priceAsc">價格由低至高</option>
                <option value="priceDesc">價格由高至低</option>
              </select>
              <select
                value={kind}
                aria-label="類型"
                onChange={(event) => narrow({ kind: event.target.value })}
                className={posSelectClass()}
              >
                {KINDS.map((item) => (
                  <option key={item.value || "all-kind"} value={item.value}>
                    {item.value ? posKindLabel(item.value, item.label) : "全部類型"}
                  </option>
                ))}
              </select>
              <select
                aria-label="系列編號"
                value={setCode}
                onChange={(event) => narrow({ setCode: event.target.value })}
                className={posSelectClass()}
              >
                <option value="">全部系列編號</option>
                {series.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="稀有度"
                value={rarityTier}
                onChange={(event) => narrow({ rarityTier: event.target.value })}
                className={posSelectClass()}
              >
                <option value="">全部稀有度</option>
                {rarities.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="每頁數量"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(parsePosShelfPageSize(event.target.value));
                  setPage(1);
                }}
                className={posSelectClass()}
              >
                {POS_SHELF_PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {posShelfPageSizeLabel(size)}
                  </option>
                ))}
              </select>
              <select
                value={stockFilter}
                aria-label="狀態"
                onChange={(event) => {
                  setStockFilter(event.target.value as StockFilter);
                  setPage(1);
                }}
                className={posSelectClass()}
              >
                {STOCK_FILTERS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.value === "all" ? "全部狀態" : item.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={exportRows} className={posGhostBtn}>
                匯出倉存
              </button>
            </div>
            <p className="text-[13px] text-[#706c68]">
              {needsFullList ? `找到 ${rows.length} 件` : `顯示 ${products.length} / ${total}`}
              {!complete && needsFullList ? "（結果太多，請再縮小系列或關鍵字）" : ""}
            </p>
            {searching && (
              <CatalogHitStrip cards={catalogCards} total={catalogTotal} hint="只供對名。入貨要揀已上架的 SKU 或條碼。" />
            )}
            <div className="overflow-hidden rounded-[20px] border border-[rgba(222,214,203,0.7)] bg-white shadow-[0_10px_14px_rgba(74,44,22,0.1)]">
              <table className="w-full text-left text-[14px]">
                <thead className="bg-[#faf8f3] text-[13px] text-[#706c68]">
                  <tr>
                    <th className="px-4 py-3 font-bold">商品</th>
                    <th className="px-4 py-3 font-bold">系列 / 類型</th>
                    <th className="px-4 py-3 font-bold">售價</th>
                    <th className="px-4 py-3 font-bold">庫存</th>
                    <th className="px-4 py-3 font-bold">狀態</th>
                    <th className="w-12 px-2 py-3">
                      <span className="sr-only">批次</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ product, item }) => {
                    const active = item.id === selectedVariantId;
                    const seriesLabel = product.setCode ? labelFor("SET_CODE", product.setCode) : "";
                    const open = expanded.has(item.id);
                    const lotState = lotsByVariant[item.id];
                    return (
                      <Fragment key={item.id}>
                        <tr
                          className={cn("cursor-pointer border-t border-[#ded6cb]", active ? "bg-[#e8dfff]" : "hover:bg-[#faf8f3]")}
                          onClick={() => choose(product, item.id)}
                        >
                          <td className="px-4 py-3 font-bold text-[#171514]">
                            {product.name}
                            {product.variants.length > 1 ? ` · ${item.condition}` : ""}
                          </td>
                          <td className="px-4 py-3 text-[#706c68]">
                            {[seriesLabel, posKindLabel(product.type, product.type)].filter(Boolean).join(" · ")}
                          </td>
                          <td className="px-4 py-3 font-bold">{item.price > 0 ? formatPrice(item.price) : "未定價"}</td>
                          <td className="px-4 py-3">{item.stock}</td>
                          <td className="px-4 py-3">{stockStatus(item.stock, item.price)}</td>
                          <td className="px-2 py-3 text-right">
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-controls={`lots-${item.id}`}
                              aria-label={open ? `收起 ${product.name} 批次` : `查看 ${product.name} 批次`}
                              title={open ? "收起批次" : "查看批次"}
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleLots(item.id);
                              }}
                              className="inline-flex size-8 items-center justify-center rounded-full text-[#706c68] hover:bg-[#ece6dc] hover:text-[#171514] focus-visible:outline-2 focus-visible:outline-[#171514]"
                            >
                              <ChevronLeft
                                aria-hidden
                                className={cn("size-4 transition-transform duration-200", open && "-rotate-90")}
                              />
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr id={`lots-${item.id}`} className={active ? "bg-[#f3eeff]" : "bg-[#faf8f3]"}>
                            <td colSpan={6} className="px-4 pb-4 pt-1">
                              <LotPanel
                                state={lotState}
                                onRetry={() => void loadLots(item.id)}
                                notice={lotNotice?.variantId === item.id ? lotNotice.text : ""}
                                onEdit={(lot) => setLotAction({ kind: "edit", lot, productName: product.name })}
                                onDelete={(lot) => setLotAction({ kind: "delete", lot, productName: product.name })}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[#706c68]">
                        沒有符合條件的貨品
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {!needsFullList && !complete && (
              <button type="button" onClick={() => setPage((current) => current + 1)} className={posGhostBtn}>
                載入更多
              </button>
            )}
          </section>

          <aside className="flex flex-col gap-4">
            <div id="stock-inbound" data-open={inboundOpen ? "true" : "false"} className="flex flex-col gap-3 rounded-[20px] bg-[#e8dfff] p-5 text-[#171514]">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[20px] font-bold">收貨明細</p>
                  <p className="mt-1 text-[15px] font-bold">{selected ? selected.name : "揀一件商品"}</p>
                  <p className="text-[13px] text-[#706c68]">
                    {variant
                      ? `目前庫存 ${variant.stock} · 最近更新今天`
                      : "從左邊表格揀已上架貨品，再填數量同成本。已有售價的貨品不會因這次成本而改價。"}
                  </p>
                </div>
                {selected?.images[0] ? (
                  <span className="relative block h-[72px] w-[52px] shrink-0 overflow-hidden rounded-[10px] bg-white/70">
                    <SafeProductImage
                      src={selected.images[0].url}
                      alt={selected.name}
                      fill
                      className="object-contain p-0.5 whitespace-nowrap text-[10px]"
                      sizes="52px"
                    />
                  </span>
                ) : null}
              </div>
              {selected && variant ? (
                <>
                  <div className="flex flex-wrap gap-1">
                    {stockTags(variant.stock, variant.price, variant.isFoil).map((tag) => (
                      <span key={tag.label} className={cn("rounded-full bg-white/70 px-2 py-0.5 text-[12px] font-bold", tag.className)}>
                        {tag.label}
                      </span>
                    ))}
                  </div>
                  <label className="block text-[13px] font-bold">
                    收貨數量
                    <input
                      ref={quantityRef}
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(event) => setQuantity(event.target.value)}
                      className={cn(fieldClass, "mt-1.5")}
                    />
                  </label>
                  <label className="block text-[13px] font-bold">
                    單位成本
                    <input
                      inputMode="decimal"
                      value={unitCost}
                      onChange={(event) => setUnitCost(event.target.value)}
                      placeholder="每件成本"
                      className={cn(fieldClass, "mt-1.5")}
                    />
                  </label>
                  {variant.price > 0 && !updatePrice ? (
                    <div className="rounded-[12px] bg-white/70 px-3 py-2 text-[13px]">
                      <p className="font-bold">售價維持 {formatPrice(variant.price)}</p>
                      <p className="mt-1 text-[#706c68]">來貨成本可以不同，不會自動改這件貨的售價。</p>
                      <label className="mt-2 flex items-center gap-2 font-bold">
                        <input
                          type="checkbox"
                          checked={updatePrice}
                          onChange={(event) => {
                            setUpdatePrice(event.target.checked);
                            if (event.target.checked) setUnitPrice(String(variant.price));
                          }}
                        />
                        同時更新售價
                      </label>
                    </div>
                  ) : (
                    <label className="block text-[13px] font-bold">
                      售價
                      <input
                        inputMode="decimal"
                        value={unitPrice}
                        onChange={(event) => setUnitPrice(event.target.value)}
                        placeholder="上架售價"
                        className={cn(fieldClass, "mt-1.5")}
                      />
                      {variant.price > 0 ? (
                        <button
                          type="button"
                          className="mt-1 font-bold text-[#706c68]"
                          onClick={() => setUpdatePrice(false)}
                        >
                          取消改價
                        </button>
                      ) : null}
                    </label>
                  )}
                  <label className="block text-[13px] font-bold">
                    批次標籤（可留空）
                    <input
                      value={lotCode}
                      onChange={(event) => setLotCode(event.target.value)}
                      placeholder="這批來貨自己的標籤或代碼"
                      className={cn(fieldClass, "mt-1.5")}
                      autoComplete="off"
                    />
                  </label>
                  <div className="flex items-center justify-between text-[14px]">
                    <span>今次成本</span>
                    <span className="text-[18px] font-bold tabular-nums">{formatPrice(totalCost)}</span>
                  </div>
                  {notice && <p className="text-[14px] font-bold text-[#166534]">{notice}</p>}
                  {error && <p className="text-[14px] font-bold text-[#9a3412]">{error}</p>}
                  <button
                    type="button"
                    disabled={
                      pending ||
                      qty < 1 ||
                      unitCost.trim() === "" ||
                      !Number.isFinite(cost) ||
                      cost < 0 ||
                      ((variant.price <= 0 || updatePrice) &&
                        (unitPrice.trim() === "" ||
                          !Number.isFinite(Number(unitPrice)) ||
                          Number(unitPrice) < 0))
                    }
                    onClick={receive}
                    className={cn(posBlackBtn, "w-full")}
                  >
                    {pending ? "入貨中…" : "確認入庫"}
                  </button>
                </>
              ) : (
                <>
                  {error && <p className="text-[14px] font-bold text-[#9a3412]">{error}</p>}
                  <button type="button" onClick={openInbound} className={cn(posBlackBtn, "w-full")}>
                    確認入庫
                  </button>
                </>
              )}
            </div>

            <div className="rounded-[20px] border border-[rgba(222,214,203,0.7)] bg-white p-5 shadow-[0_10px_14px_rgba(74,44,22,0.1)]">
              <a
                href="/pos/receiving/history"
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-baseline justify-between gap-3"
              >
                <h3 className="text-[18px] font-bold group-hover:underline">最近收貨紀錄</h3>
                <span className="shrink-0 text-[13px] font-bold text-[#706c68] group-hover:text-[#171514]">查看全部 ↗</span>
              </a>
              <ul className="mt-3 divide-y divide-[#ded6cb]">
                {receipts.length === 0 && <li className="py-3 text-[14px] text-[#706c68]">未有進貨</li>}
                {receipts.map((receipt) => (
                  <li key={receipt.id} className="flex items-center justify-between gap-3 py-3 text-[14px]">
                    <span className="text-[#706c68]">{posWhen(receipt.createdAt)}</span>
                    <span className="min-w-0 flex-1 text-right font-bold">
                      {receipt.name} +{receipt.quantity}
                    </span>
                    <button type="button" className="shrink-0 font-bold text-[#9a3412]" onClick={() => undo(receipt.id)}>
                      撤銷
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
      <LotEditDialog
        lot={lotAction?.kind === "edit" ? lotAction.lot : null}
        productName={lotAction?.productName ?? ""}
        stock={lotAction ? stockOf(lotAction.lot.variantId) : 0}
        onClose={() => setLotAction(null)}
        onSaved={(change) => applyLotChange(change, `已更新進貨紀錄。${stockChangeText(change.stockDelta, change.stock)}。`)}
      />
      <LotDeleteDialog
        lot={lotAction?.kind === "delete" ? lotAction.lot : null}
        productName={lotAction?.productName ?? ""}
        stock={lotAction ? stockOf(lotAction.lot.variantId) : 0}
        onClose={() => setLotAction(null)}
        onDeleted={(change) => applyLotChange(change, `已刪除進貨紀錄。${stockChangeText(change.stockDelta, change.stock)}。`)}
      />
    </PosShell>
  );
}

const lotIconBtn =
  "inline-flex size-8 items-center justify-center rounded-full text-[#706c68] hover:bg-[#ece6dc] hover:text-[#171514] focus-visible:outline-2 focus-visible:outline-[#171514]";

function LotPanel({
  state,
  onRetry,
  notice,
  onEdit,
  onDelete,
}: {
  state: LotState | undefined;
  onRetry: () => void;
  notice: string;
  onEdit: (lot: LotView) => void;
  onDelete: (lot: LotView) => void;
}) {
  if (!state || state.status === "loading") {
    return <p className="py-2 text-[13px] text-[#706c68]" role="status">讀取批次中…</p>;
  }
  if (state.status === "error") {
    return (
      <div className="flex items-center gap-3 py-2 text-[13px]" role="alert">
        <span className="font-bold text-[#9a3412]">{state.message}</span>
        <button type="button" onClick={onRetry} className="font-bold text-[#171514] underline">
          再試一次
        </button>
      </div>
    );
  }
  const noticeLine = notice ? (
    <p role="status" className="px-3 py-2 text-[12px] font-bold text-[#166534]">
      {notice}
    </p>
  ) : null;
  if (state.lots.length === 0) {
    return (
      <>
        <p className="py-2 text-[13px] text-[#706c68]">
          暫無入庫批次紀錄{state.untracked > 0 ? `（有 ${state.untracked} 件庫存未分配批次）` : ""}
        </p>
        {noticeLine}
      </>
    );
  }
  return (
    <div className="overflow-hidden rounded-[12px] border border-[#ded6cb] bg-white">
      <table className="w-full text-left text-[13px]">
        <thead className="text-[12px] text-[#706c68]">
          <tr>
            <th className="px-3 py-2 font-bold">批次</th>
            <th className="px-3 py-2 font-bold">成本</th>
            <th className="px-3 py-2 font-bold">剩餘貨量</th>
            <th className="w-20 px-2 py-2">
              <span className="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {state.lots.map((lot) => (
            <tr key={lot.id} className={cn("border-t border-[#ede7dd]", lot.remaining <= 0 && "text-[#9b958f]")}>
              <td className="px-3 py-2">
                <span className="font-bold tabular-nums">{lotReceivedDate(lot.receivedAt)}</span>
                <span className="ml-2 text-[#706c68]">{lotDetail(lot)}</span>
              </td>
              <td className="px-3 py-2 font-bold tabular-nums">{formatLotCost(lot.unitCost)}</td>
              <td className="px-3 py-2 tabular-nums">
                <span className="font-bold">{lot.remaining}</span>
                <span className="text-[#706c68]"> / {lot.quantity}</span>
              </td>
              <td className="px-2 py-1.5 text-right whitespace-nowrap">
                <button
                  type="button"
                  aria-label="編輯進貨紀錄"
                  title="編輯進貨紀錄"
                  onClick={() => onEdit(lot)}
                  className={lotIconBtn}
                >
                  <Pencil aria-hidden className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="刪除進貨紀錄"
                  title="刪除進貨紀錄"
                  onClick={() => onDelete(lot)}
                  className={cn(lotIconBtn, "hover:bg-red-50 hover:text-[#9a3412]")}
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.untracked > 0 ? (
        <p className="border-t border-[#ede7dd] px-3 py-2 text-[12px] text-[#706c68]">另有 {state.untracked} 件庫存未分配批次</p>
      ) : null}
      {noticeLine ? <div className="border-t border-[#ede7dd]">{noticeLine}</div> : null}
    </div>
  );
}
