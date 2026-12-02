"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  FORM_FIELD_INPUT_CLASS,
  SEARCH_BAR_SELECT_CLASS,
} from "@/lib/search-bar-styles";
import { readUploadResponse } from "@/lib/image-upload";
import { catalogBuybackPayload } from "@/lib/buyback-catalog";
import { cn } from "@/lib/utils";
import { BuybackOfferFields } from "@/components/admin/buyback-offer-fields";
import { BarcodeScanButton } from "@/components/barcode-scan-button";
import { useTaxonomy } from "@/providers/taxonomy-provider";

interface ManualSingleFormProps {
  onCreated: () => void;
  embedded?: boolean;
}

async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await readUploadResponse(res);
  if ("error" in data) throw new Error(data.error);
  return data.url;
}

export function ManualSingleForm({ onCreated, embedded = false }: ManualSingleFormProps) {
  const { optionsFor, loading: taxonomyLoading } = useTaxonomy();
  const setOptions = optionsFor("SET_CODE");
  const rarityOptions = optionsFor("RARITY");
  const categoryOptions = optionsFor("CARD_CATEGORY");
  const attributeOptions = optionsFor("POKEMON_ATTRIBUTE");

  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [setCode, setSetCode] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [rarityTier, setRarityTier] = useState("");
  const [cardCategory, setCardCategory] = useState("");
  const [pokemonType, setPokemonType] = useState("");
  const [description, setDescription] = useState("");
  const [barcode, setBarcode] = useState("");
  const [buybackPrice, setBuybackPrice] = useState("");
  const [targetBuybackQty, setTargetBuybackQty] = useState("");
  const [needsBuyback, setNeedsBuyback] = useState(false);
  const [isFoil, setIsFoil] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const cardNumberOptions = optionsFor("CARD_NUMBER", setCode || null);

  useEffect(() => {
    if (taxonomyLoading) return;
    if (!setCode && setOptions[0]) setSetCode(setOptions[0].value);
    if (!rarityTier && rarityOptions[0]) setRarityTier(rarityOptions[0].value);
    if (!cardCategory && categoryOptions[0])
      setCardCategory(categoryOptions[0].value);
  }, [
    taxonomyLoading,
    setOptions,
    rarityOptions,
    categoryOptions,
    setCode,
    rarityTier,
    cardCategory,
  ]);

  useEffect(() => {
    setCardNumber("");
  }, [setCode]);

  const onPickImage = (file: File | null) => {
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const resetForm = () => {
    setName("");
    setCardNumber("");
    setDescription("");
    setBarcode("");
    setBuybackPrice("");
    setTargetBuybackQty("");
    setNeedsBuyback(false);
    setIsFoil(false);
    setImageFile(null);
    setImagePreview(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleSubmit = async () => {
    if (!name.trim() || !setCode || !rarityTier || !imageFile) {
      setError("請填寫卡牌名稱、系列、稀有度並上傳圖片");
      return;
    }

    const offer = catalogBuybackPayload(buybackPrice, targetBuybackQty, needsBuyback);
    if (!offer.ok) {
      setError(offer.error);
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const imageUrl = await uploadImage(imageFile);
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "single",
          name: name.trim(),
          setCode,
          cardNumber: cardNumber.trim() || undefined,
          rarityTier,
          cardCategory,
          pokemonType: pokemonType || undefined,
          price: 0,
          stock: 0,
          buybackPrice: offer.buybackPrice,
          targetBuybackQty: offer.targetBuybackQty,
          needsBuyback: offer.needsBuyback,
          description: description.trim() || undefined,
          imageUrl,
          isFoil,
          barcode: barcode.trim() || null,
        }),
      });
      const data = (await res.json()) as { error?: string; product?: { name: string } };
      if (!res.ok) throw new Error(data.error ?? "上架失敗");

      setSuccess(`已上架：${data.product?.name ?? name}`);
      resetForm();
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "上架失敗");
    } finally {
      setLoading(false);
    }
  };

  const showAttribute = cardCategory === "POKEMON";

  return (
    <form
      className={cn("space-y-4", !embedded && "rounded-xl border border-border bg-card p-6")}
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit();
      }}
    >
      <p className="text-xs text-muted-foreground">
        自行填寫卡牌資料並上傳圖片，無需連接外部 API。欄位內按 Enter 可提交上架。
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label>卡牌名稱 *</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：皮卡丘 ex"
            className={cn("mt-1", FORM_FIELD_INPUT_CLASS)}
          />
        </div>

        <div>
          <Label>系列編號 *</Label>
          <select
            value={setCode}
            onChange={(e) => setSetCode(e.target.value)}
            className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
          >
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
            <p className="mt-1 text-xs text-muted-foreground">
              此系列尚無卡號，請至「標籤管理」批次產生後再選擇
            </p>
          )}
        </div>

        <div>
          <Label>稀有度 *</Label>
          <select
            value={rarityTier}
            onChange={(e) => setRarityTier(e.target.value)}
            className={cn("mt-1 w-full", SEARCH_BAR_SELECT_CLASS)}
          >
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
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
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

        <div className="sm:col-span-2">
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
          <p className="mt-1 text-xs text-muted-foreground">收銀掃這個條碼就會加入購物車。不可同其他商品重複。</p>
        </div>

        <div className="sm:col-span-2">
          <BuybackOfferFields
            buybackPrice={buybackPrice}
            targetBuybackQty={targetBuybackQty}
            needsBuyback={needsBuyback}
            onBuybackPriceChange={setBuybackPrice}
            onTargetBuybackQtyChange={setTargetBuybackQty}
            onNeedsBuybackChange={setNeedsBuyback}
          />
        </div>

        <div className="sm:col-span-2">
          <Label>備註（選填）</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={cn("mt-1", FORM_FIELD_INPUT_CLASS)}
          />
        </div>

        <div className="flex items-end gap-2 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={isFoil}
              onChange={(e) => setIsFoil(e.target.checked)}
              className="rounded"
            />
            閃卡 / 逆閃
          </label>
        </div>
      </div>

      <div>
        <Label>卡牌圖片 *</Label>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="mt-2 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-pink-500/20 file:px-3 file:py-2 file:text-sm file:text-foreground"
          onChange={(e) => onPickImage(e.target.files?.[0] ?? null)}
        />
        {imagePreview && (
          <div className="relative mt-3 mx-auto aspect-[3/4] w-36">
            <Image
              src={imagePreview}
              alt="預覽"
              fill
              className="object-contain"
              unoptimized
            />
          </div>
        )}
        {!imagePreview && (
          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <ImagePlus className="h-4 w-4" />
            支援 JPG / PNG / WebP，最大 5MB
          </div>
        )}
      </div>

      <Button
        type="submit"
        disabled={loading}
        className="bg-primary text-primary-foreground hover:bg-primary/90"
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            上架中…
          </>
        ) : (
          "確認上架單卡"
        )}
      </Button>

      {error && <p className="text-sm text-red-400">{error}</p>}
      {success && <p className="text-sm text-green-400">{success}</p>}
    </form>
  );
}
