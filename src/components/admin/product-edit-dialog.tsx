"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { BuybackOfferFields } from "@/components/admin/buyback-offer-fields";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FORM_FIELD_INPUT_CLASS,
  SEARCH_BAR_SELECT_CLASS,
} from "@/lib/search-bar-styles";
import {
  filterSealedProductTypeOptions,
  getProductTypeDisplayLabel,
  isAccessoryProductType,
  isCardPackProductType,
  isSingleProductType,
} from "@/lib/product-type-display";
import { catalogBuybackPayload } from "@/lib/buyback-catalog";
import { readUploadResponse } from "@/lib/image-upload";
import { cn } from "@/lib/utils";
import { useTaxonomy } from "@/providers/taxonomy-provider";
import type { AdminProduct } from "@/components/admin/products-table";

interface ProductEditDialogProps {
  product: AdminProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

function withCurrentOption<T extends { id: string; value: string; label: string }>(
  options: T[],
  value: string,
): T[] {
  if (!value || options.some((option) => option.value === value)) return options;
  return [{ id: `current-${value}`, value, label: value } as T, ...options];
}

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await readUploadResponse(res);
  if ("error" in data) throw new Error(data.error);
  return data.url;
}

export function ProductEditDialog({
  product,
  open,
  onOpenChange,
  onSaved,
}: ProductEditDialogProps) {
  const { optionsFor, labelFor, grouped } = useTaxonomy();
  const fileRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [setCode, setSetCode] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [rarityTier, setRarityTier] = useState("");
  const [cardCategory, setCardCategory] = useState("");
  const [pokemonType, setPokemonType] = useState("");
  const [sealedType, setSealedType] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [buybackPrice, setBuybackPrice] = useState("");
  const [targetBuybackQty, setTargetBuybackQty] = useState("");
  const [needsBuyback, setNeedsBuyback] = useState(false);
  const [description, setDescription] = useState("");
  const [barcode, setBarcode] = useState("");
  const [isFoil, setIsFoil] = useState(false);
  const [isPreorder, setIsPreorder] = useState(false);
  const [designatedSale, setDesignatedSale] = useState(false);
  const [needsRecycle, setNeedsRecycle] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sealedTypeOptions = filterSealedProductTypeOptions(grouped.PRODUCT_TYPE);
  const setOptions = withCurrentOption(optionsFor("SET_CODE"), setCode);
  const rarityOptions = withCurrentOption(optionsFor("RARITY"), rarityTier);
  const categoryOptions = withCurrentOption(optionsFor("CARD_CATEGORY"), cardCategory);
  const attributeOptions = withCurrentOption(optionsFor("POKEMON_ATTRIBUTE"), pokemonType);
  const accessoryTypeOptions = withCurrentOption(
    [
      ...grouped.PRODUCT_TYPE.filter((option) => option.active !== false && option.value === "ACCESSORY"),
      ...sealedTypeOptions,
    ],
    sealedType,
  );
  const cardNumberOptions = withCurrentOption(optionsFor("CARD_NUMBER", setCode || null), cardNumber);

  useEffect(() => {
    if (!product || !open) return;
    const v = product.variants[0];
    setName(product.name);
    setSetCode(product.setCode ?? product.cardSet ?? "");
    setCardNumber(product.cardNumber ?? "");
    setRarityTier(product.rarityTier ?? "");
    setCardCategory(product.cardCategory ?? "");
    setPokemonType(product.pokemonType ?? "");
    if (isCardPackProductType(product.type) || product.type === "ACCESSORY") {
      setSealedType(product.type);
    } else {
      setSealedType("");
    }
    setPrice(v ? String(v.price) : "");
    setStock(v ? String(v.stock) : "");
    setBuybackPrice(typeof v?.buybackPrice === "number" ? String(v.buybackPrice) : "");
    setTargetBuybackQty(typeof v?.targetBuybackQty === "number" ? String(v.targetBuybackQty) : "");
    setNeedsBuyback(v?.needsBuyback === true);
    setDescription(product.description ?? "");
    setBarcode(v?.barcode ?? "");
    setIsFoil(v?.isFoil ?? false);
    setIsPreorder(Boolean(v?.isPreorder));
    setDesignatedSale(Boolean(v?.designatedSale));
    setNeedsRecycle(false);
    void fetch(`/api/admin/products/${product.id}/recycle-flag`)
      .then((res) => res.json())
      .then((data: { needsRecycle?: boolean }) => {
        if (typeof data.needsRecycle === "boolean") setNeedsRecycle(data.needsRecycle);
      })
      .catch(() => undefined);
    setImagePreview(product.images[0]?.url ?? null);
    setImageFile(null);
    setError(null);
    if (fileRef.current) fileRef.current.value = "";
  }, [product, open]);

  const onPickImage = (file: File | null) => {
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleSubmit = async () => {
    if (!product?.variants[0]) return;
    const v = product.variants[0];

    if (!name.trim()) {
      setError("請填寫名稱");
      return;
    }

    const offer = catalogBuybackPayload(buybackPrice, targetBuybackQty, needsBuyback);
    if (!offer.ok) {
      setError(offer.error);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let imageUrl: string | undefined;
      if (imageFile) {
        imageUrl = await uploadImage(imageFile);
      }

      const base = {
        variantId: v.id,
        name: name.trim(),
        price: Number(price),
        stock: Number(stock),
        buybackPrice: offer.buybackPrice,
        targetBuybackQty: offer.targetBuybackQty,
        needsBuyback: offer.needsBuyback,
        description: description.trim() || undefined,
        barcode: barcode.trim() || null,
        ...(imageUrl ? { imageUrl } : {}),
      };

      let body: Record<string, unknown>;

      if (isSingleProductType(product.type)) {
        if (!setCode || !rarityTier || !cardCategory) {
          setError("請填寫系列、稀有度與類型");
          setLoading(false);
          return;
        }
        body = {
          ...base,
          setCode,
          cardNumber: cardNumber.trim() || undefined,
          rarityTier,
          cardCategory,
          pokemonType: pokemonType || undefined,
          isFoil,
        };
      } else if (isCardPackProductType(product.type) || isAccessoryProductType(product.type)) {
        if (!sealedType) {
          setError("請選擇商品類型");
          setLoading(false);
          return;
        }
        body = {
          ...base,
          type: sealedType,
          setCode: setCode || undefined,
        };
      } else {
        body = base;
      }

      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "更新失敗");

      const flags = await fetch(`/api/admin/variants/${v.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPreorder, designatedSale }),
      });
      const flagData = (await flags.json()) as { error?: string };
      if (!flags.ok) throw new Error(flagData.error ?? "未能更新預購或特價旗標");

      const recycle = await fetch(`/api/admin/products/${product.id}/recycle-flag`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ needsRecycle }),
      });
      const recycleData = (await recycle.json()) as { error?: string };
      if (!recycle.ok) throw new Error(recycleData.error ?? "未能儲存是否需回收");

      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失敗");
    } finally {
      setLoading(false);
    }
  };

  const typeLabel = product?.type
    ? getProductTypeDisplayLabel(product.type, labelFor)
    : "";

  const showAttribute = cardCategory === "POKEMON";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>編輯商品</DialogTitle>
          <DialogDescription>
            {typeLabel}
            {product?.name ? ` · ${product.name}` : ""}
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <div>
            <Label>名稱 *</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={cn("mt-1", FORM_FIELD_INPUT_CLASS)}
            />
          </div>

          {product && isSingleProductType(product.type) && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>系列編號 *</Label>
                  <select
                    value={setCode}
                    onChange={(e) => {
                      setSetCode(e.target.value);
                      setCardNumber("");
                    }}
                    className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                  >
                    <option value="">請選擇</option>
                    {setOptions.map((s) => (
                      <option key={s.id} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>卡號（選填）</Label>
                  {cardNumberOptions.length > 0 ? (
                    <select
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                    >
                      <option value="">—</option>
                      {cardNumberOptions.map((n) => (
                        <option key={n.id} value={n.value}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="此系列尚無卡號，可自行填寫"
                      className={cn("mt-1", FORM_FIELD_INPUT_CLASS)}
                    />
                  )}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>稀有度 *</Label>
                  <select
                    value={rarityTier}
                    onChange={(e) => setRarityTier(e.target.value)}
                    className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                  >
                    <option value="">請選擇</option>
                    {rarityOptions.map((r) => (
                      <option key={r.id} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>類型 *</Label>
                  <select
                    value={cardCategory}
                    onChange={(e) => setCardCategory(e.target.value)}
                    className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                  >
                    <option value="">請選擇</option>
                    {categoryOptions.map((c) => (
                      <option key={c.id} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {showAttribute && (
                <div>
                  <Label>屬性</Label>
                  <select
                    value={pokemonType}
                    onChange={(e) => setPokemonType(e.target.value)}
                    className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                  >
                    <option value="">—</option>
                    {attributeOptions.map((a) => (
                      <option key={a.id} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={isFoil}
                  onChange={(e) => setIsFoil(e.target.checked)}
                  className="rounded"
                />
                閃卡 / 逆閃
              </label>
            </>
          )}

          {product && (isCardPackProductType(product.type) || isAccessoryProductType(product.type)) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>商品類型</Label>
                <select
                  value={sealedType}
                  onChange={(e) => setSealedType(e.target.value)}
                  className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                >
                  {(isAccessoryProductType(product.type) ? accessoryTypeOptions : sealedTypeOptions).map((t) => (
                    <option key={t.id} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>系列編號（選填）</Label>
                <select
                  value={setCode}
                  onChange={(e) => setSetCode(e.target.value)}
                  className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
                >
                  <option value="">—</option>
                  {setOptions.map((s) => (
                    <option key={s.id} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <Label>條碼（選填）</Label>
            <div className="mt-1 flex gap-2">
              <Input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="掃碼或輸入，留空代表未設定"
                className={cn("min-w-0 flex-1", FORM_FIELD_INPUT_CLASS)}
              />
              <BarcodeScanButton onDetect={setBarcode} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              寫入規格 {product?.variants[0]?.sku ?? "（未有 SKU）"}。收銀掃碼會加入這件貨。不可同其他商品重複。
            </p>
          </div>

          <p className="text-sm text-muted-foreground">售價和數量在「倉存」點算，入庫用「進貨」。</p>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={isPreorder} onChange={(e) => setIsPreorder(e.target.checked)} />
            預購規格（不扣現貨庫存）
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={designatedSale} onChange={(e) => setDesignatedSale(e.target.checked)} />
            指定特價（不計積分）
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={needsRecycle} onChange={(e) => setNeedsRecycle(e.target.checked)} />
            是否需回收
          </label>
          <p className="text-xs text-muted-foreground">這兩個旗標寫入規格，不會改動目錄匯入或示範商品。</p>

          <BuybackOfferFields
            buybackPrice={buybackPrice}
            targetBuybackQty={targetBuybackQty}
            needsBuyback={needsBuyback}
            onBuybackPriceChange={setBuybackPrice}
            onTargetBuybackQtyChange={setTargetBuybackQty}
            onNeedsBuybackChange={setNeedsBuyback}
          />

          <div>
            <Label>備註（選填）</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={cn("mt-1", FORM_FIELD_INPUT_CLASS)}
            />
          </div>

          <div>
            <Label>商品圖片</Label>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="mt-2 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-pink-500/20 file:px-3 file:py-2 file:text-sm file:text-foreground"
              onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
            />
            {imagePreview && (
              <div className="relative mt-3 mx-auto aspect-[3/4] w-28">
                <Image
                  src={imagePreview}
                  alt="預覽"
                  fill
                  className="object-contain"
                  unoptimized
                />
              </div>
            )}
            <p className="mt-1 text-[10px] text-muted-foreground">
              不上傳則保留原圖
            </p>
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  儲存中…
                </>
              ) : (
                "儲存"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
