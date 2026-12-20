"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { cn } from "@/lib/utils";

interface FeaturedProduct {
  id: string;
  name: string;
  type: string;
  typeLabel: string;
  setCode: string | null;
  cardNumber: string | null;
  imageUrl: string | null;
  stock: number;
  price: number | null;
}

interface PreviewProduct extends FeaturedProduct {
  source: "manual" | "auto";
  purchaseCount: number;
}

const DEFAULT_LIMIT = 4;

function ProductThumb({ product }: { product: FeaturedProduct }) {
  return (
    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded border border-border bg-muted">
      {product.imageUrl && (
        <Image src={product.imageUrl} alt={product.name} fill className="object-contain" unoptimized />
      )}
    </div>
  );
}

function ProductMeta({ product }: { product: FeaturedProduct }) {
  const code = [product.setCode, product.cardNumber].filter(Boolean).join(" ");
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium">{product.name}</p>
      <p className="text-xs text-muted-foreground">
        {product.typeLabel}
        {code ? ` · ${code}` : ""}
        {product.price != null ? ` · HK$${product.price}` : ""}
        {" · "}
        <span className={product.stock > 0 ? undefined : "text-red-500"}>
          {product.stock > 0 ? `庫存 ${product.stock}` : "缺貨（前台暫不顯示）"}
        </span>
      </p>
    </div>
  );
}

export function HomeFeaturedEditor() {
  const [picks, setPicks] = useState<FeaturedProduct[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewProduct[]>([]);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<FeaturedProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/content/featured");
    const data = (await res.json()) as {
      picks?: FeaturedProduct[];
      preview?: PreviewProduct[];
      limit?: number;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error ?? "讀取熱門商品失敗");
    setPicks(data.picks ?? []);
    setSavedIds((data.picks ?? []).map((product) => product.id));
    setPreview(data.preview ?? []);
    setLimit(data.limit ?? DEFAULT_LIMIT);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : "讀取熱門商品失敗");
      } finally {
        setLoading(false);
      }
    })();
  }, [load]);

  useEffect(() => {
    const keyword = search.trim();
    if (!keyword) return;
    const timer = setTimeout(() => {
      setSearching(true);
      void fetch(`/api/admin/content/featured?${new URLSearchParams({ search: keyword })}`)
        .then((res) => res.json())
        .then((data: { products?: FeaturedProduct[] }) => setResults(data.products ?? []))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const visibleResults = search.trim() ? results : [];

  const full = picks.length >= limit;
  const dirty = picks.map((product) => product.id).join(",") !== savedIds.join(",");

  const move = (index: number, direction: -1 | 1) => {
    setPicks((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/content/featured", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: picks.map((product) => product.id) }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "儲存熱門商品失敗");
      setMessage(picks.length ? "熱門商品已更新，首頁即時套用" : "已清除手動名單，首頁改回按銷量自動排列");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存熱門商品失敗");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground">載入熱門商品...</p>;

  return (
    <div className="space-y-5" data-testid="home-featured-editor">
      <div className="rounded-md border border-blue-400/30 bg-blue-500/10 p-3 text-sm text-foreground">
        <p>
          首頁「熱門商品」最多顯示 {limit} 件。可手動搜尋並揀選單卡、封盒、補充包、禮盒、配件等商品（飲品／零食除外），按儲存後首頁即時按你排的次序顯示。
        </p>
        <p className="mt-1 text-muted-foreground">
          揀少過 {limit} 件時，餘下位置會自動以有貨商品按已完成購買件數（已付款、已出貨或已完成訂單）補上，不會重複；缺貨的手動商品亦會暫時由自動商品補位。按「清除全部」再儲存，即全部改回按銷量自動排列。
        </p>
      </div>

      {error && <p className="rounded-md border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {message && (
        <p className="rounded-md border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-400">{message}</p>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium">
            手動名單（{picks.length}/{limit}）
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={picks.length === 0}
            onClick={() => setPicks([])}
          >
            <Trash2 className="mr-1 h-4 w-4" /> 清除全部
          </Button>
        </div>
        {picks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            未有手動揀選，首頁全部按銷量自動排列。
          </p>
        ) : (
          <ol className="space-y-2" data-testid="featured-picks">
            {picks.map((product, index) => (
              <li key={product.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <span className="w-5 text-sm text-muted-foreground">{index + 1}</span>
                <ProductThumb product={product} />
                <ProductMeta product={product} />
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`上移 ${product.name}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`下移 ${product.name}`}
                    disabled={index === picks.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`移除 ${product.name}`}
                    onClick={() => setPicks((prev) => prev.filter((item) => item.id !== product.id))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="flex items-center gap-3">
          <Button type="button" onClick={() => void save()} disabled={saving || !dirty}>
            {saving ? "儲存中..." : "儲存熱門商品"}
          </Button>
          {dirty && <span className="text-xs text-amber-600">有未儲存的變更</span>}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">搜尋商品</h3>
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="搜尋商品名稱、卡號、系列或條碼（不含飲品／零食）"
          className="max-w-md"
        />
        {full && <p className="text-xs text-muted-foreground">已揀滿 {limit} 件，請先移除一件再加入。</p>}
        {search.trim() && !searching && visibleResults.length === 0 && (
          <p className="text-sm text-muted-foreground">找不到可揀選的商品。</p>
        )}
        <div className="grid gap-2 md:grid-cols-2" data-testid="featured-results">
          {visibleResults.map((product) => {
            const added = picks.some((item) => item.id === product.id);
            return (
              <div key={product.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <ProductThumb product={product} />
                <ProductMeta product={product} />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={added || full}
                  onClick={() => setPicks((prev) => [...prev, product])}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  {added ? "已加入" : "加入"}
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">首頁目前顯示（已儲存）</h3>
        {preview.length === 0 ? (
          <p className="text-sm text-muted-foreground">目前沒有可顯示的有貨商品。</p>
        ) : (
          <ol className="space-y-2" data-testid="featured-preview">
            {preview.map((product, index) => (
              <li key={product.id} className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm">
                <span className="w-5 text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate">{product.name}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs",
                    product.source === "manual"
                      ? "bg-pink-500/15 text-pink-600"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {product.source === "manual" ? "手動" : `自動 · 已完成購買 ${product.purchaseCount} 件`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
