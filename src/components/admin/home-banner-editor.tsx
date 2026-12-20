"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { BannerOverlay } from "@/components/home/home-hero";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { LATEST_LISTING_HREF } from "@/lib/constants";
import { parseHomeBannersInput } from "@/lib/home-banner-input";
import {
  BANNER_SLOT_LABELS,
  HERO_SLOT,
  TILE_SLOTS,
  bannerIsDesignedArtwork,
  defaultHomeBanners,
  defaultTileBanner,
  type BannerSlot,
  type HomeBannerItem,
  type TileSlot,
} from "@/lib/home-hero";
import { readUploadResponse } from "@/lib/image-upload";
import { cn } from "@/lib/utils";

interface BannerDraft {
  key: string;
  title: string;
  subtitle: string;
  image: string;
  href: string;
  showOverlay: boolean;
  active: boolean;
}

type TileDrafts = Record<TileSlot, BannerDraft>;

const LINK_PRESETS = [
  { label: "最新上架", href: LATEST_LISTING_HREF },
  { label: "全部商品", href: "/products" },
  { label: "單卡", href: "/products?game=pokemon&type=SINGLE" },
  { label: "週邊配件", href: "/products?game=pokemon&type=ACCESSORY" },
  { label: "單卡回收", href: "/recycle" },
  { label: "店賽", href: "/tournaments" },
  { label: "關於我們", href: "/about" },
] as const;

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

function toDraft(banner: HomeBannerItem): BannerDraft {
  return {
    key: newKey(),
    title: banner.title,
    subtitle: banner.subtitle,
    image: banner.image,
    href: banner.href,
    showOverlay: banner.showOverlay,
    active: banner.active !== false,
  };
}

function emptySlide(): BannerDraft {
  return { key: newKey(), title: "", subtitle: "", image: "", href: "", showOverlay: true, active: true };
}

function draftsFrom(banners: HomeBannerItem[]): { slides: BannerDraft[]; tiles: TileDrafts } {
  const heroes = banners.filter((banner) => banner.slot === HERO_SLOT);
  const slides = (heroes.length ? heroes : defaultHomeBanners().filter((b) => b.slot === HERO_SLOT)).map(toDraft);
  const tiles = Object.fromEntries(
    TILE_SLOTS.map((slot) => [slot, toDraft(banners.find((banner) => banner.slot === slot) ?? defaultTileBanner(slot))]),
  ) as TileDrafts;
  return { slides, tiles };
}

function previewItem(draft: BannerDraft, slot: BannerSlot): HomeBannerItem {
  return { id: draft.key, title: draft.title, subtitle: draft.subtitle, image: draft.image, href: draft.href, slot, showOverlay: draft.showOverlay };
}

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(res.ok ? "伺服器回應格式錯誤" : `請求失敗（${res.status}），請重新整理或稍後再試`);
  }
}

function BannerPreview({ draft, slot }: { draft: BannerDraft; slot: BannerSlot }) {
  const image = draft.image.trim();
  return (
    <div
      className={cn(
        "relative aspect-[1180/720] w-full max-w-[320px] overflow-hidden rounded-md border border-border bg-muted",
        !draft.active && "opacity-40",
      )}
      data-testid="banner-preview"
    >
      {image ? (
        // Uploads may be a data URL or any http(s) host.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <p className="absolute inset-0 grid place-items-center text-xs text-muted-foreground">尚未選擇圖片</p>
      )}
      {draft.showOverlay ? <BannerOverlay banner={previewItem(draft, slot)} size="tile" /> : null}
    </div>
  );
}

function LayoutGuide({ slides, tiles }: { slides: BannerDraft[]; tiles: TileDrafts }) {
  const firstSlide = slides.find((slide) => slide.active && slide.image.trim()) ?? slides[0];
  const activeSlides = slides.filter((slide) => slide.active).length;
  const box = "relative block overflow-hidden rounded border border-border bg-muted text-left";
  const thumb = (draft: BannerDraft | undefined) =>
    draft?.image.trim() && draft.active ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={draft.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" />
    ) : null;
  const caption = "absolute bottom-0 left-0 m-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-medium text-white";
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="mb-2 text-xs text-muted-foreground">前台版面（桌面）：左方大輪播，右方直排三格。點擊方格可跳到對應設定。</p>
      <div className="grid max-w-[460px] grid-cols-[3.13fr_1fr] gap-1.5" aria-label="首頁 Banner 版面示意">
        <a href="#banner-hero" className={cn(box, "aspect-[1180/720]")}>
          {thumb(firstSlide)}
          <span className={caption}>左側主輪播 · {activeSlides} 張</span>
        </a>
        <div className="flex flex-col gap-1.5">
          {TILE_SLOTS.map((slot, i) => (
            <a key={slot} href={`#banner-${slot}`} className={cn(box, "aspect-[1180/720]")}>
              {thumb(tiles[slot])}
              <span className={caption}>{`右 ${i + 1}`}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function BannerFields({
  draft,
  slot,
  onChange,
  onUpload,
  idPrefix,
}: {
  draft: BannerDraft;
  slot: BannerSlot;
  onChange: (patch: Partial<BannerDraft>) => void;
  onUpload: (file: File) => Promise<void>;
  idPrefix: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  return (
    <div className="grid gap-4 md:grid-cols-[320px_1fr]">
      <div className="space-y-2">
        <BannerPreview draft={draft} slot={slot} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            aria-label="上傳圖片檔案"
            data-testid={`${idPrefix}-file`}
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              setUploading(true);
              setUploadError(null);
              try {
                await onUpload(file);
              } catch (err) {
                setUploadError(err instanceof Error ? err.message : "上傳失敗");
              } finally {
                setUploading(false);
                input.value = "";
              }
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <Upload className="mr-1 h-4 w-4" />
            {uploading ? "上傳中…" : "上傳圖片"}
          </Button>
          <span className="text-xs text-muted-foreground">建議 1180×720（約 5:3）</span>
        </div>
        {uploadError ? <p className="text-xs text-red-500">{uploadError}</p> : null}
      </div>

      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">圖片網址</span>
          <Input
            value={draft.image.startsWith("data:") ? "" : draft.image}
            onValueChange={(value) => onChange({ image: value })}
            placeholder={draft.image.startsWith("data:") ? "已上傳圖片（貼上網址可取代）" : "/uploads/banners/… 或 https://…"}
            aria-label="圖片網址"
          />
        </label>

        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">跳轉連結</span>
          <Input
            value={draft.href}
            onValueChange={(value) => onChange({ href: value })}
            placeholder="/products?listing=latest 或 https://…（留空則不可點擊）"
            aria-label="跳轉連結"
          />
          <div className="flex flex-wrap gap-1 pt-1">
            {LINK_PRESETS.map((preset) => (
              <button
                key={preset.href}
                type="button"
                onClick={() => onChange({ href: preset.href })}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px] transition",
                  draft.href.trim() === preset.href
                    ? "border-pink-500 text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.showOverlay}
              onCheckedChange={(checked) => onChange({ showOverlay: Boolean(checked) })}
              aria-label="顯示疊加文字"
            />
            顯示疊加文字
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={draft.active}
              onCheckedChange={(checked) => onChange({ active: Boolean(checked) })}
              aria-label="啟用"
            />
            啟用
          </label>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              標題{draft.showOverlay ? "（必填）" : "（作圖片說明，不會顯示）"}
            </span>
            <Input value={draft.title} onValueChange={(value) => onChange({ title: value })} aria-label="標題" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">副標（選填）</span>
            <Input value={draft.subtitle} onValueChange={(value) => onChange({ subtitle: value })} aria-label="副標" />
          </label>
        </div>
        {!draft.showOverlay && bannerIsDesignedArtwork(draft.image) ? (
          <p className="text-xs text-muted-foreground">這張預設封面圖已印上文字，所以不另外疊加。</p>
        ) : null}
      </div>
    </div>
  );
}

export function HomeBannerEditor() {
  const [slides, setSlides] = useState<BannerDraft[]>([]);
  const [tiles, setTiles] = useState<TileDrafts | null>(null);
  const [usingDefaults, setUsingDefaults] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch("/api/admin/content/home");
      const data = await readJson<{ banners?: HomeBannerItem[]; bannersUsingDefaults?: boolean; fallback?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error ?? "讀取首頁 Banner 失敗");
      const drafts = draftsFrom(data.banners ?? []);
      setSlides(drafts.slides);
      setTiles(drafts.tiles);
      setUsingDefaults(Boolean(data.bannersUsingDefaults ?? data.fallback));
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入失敗");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, []);

  const uploadImage = async (file: File): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    form.append("folder", "banners");
    const res = await fetch("/api/admin/upload", { method: "POST", body: form });
    const data = await readUploadResponse(res);
    if ("error" in data) throw new Error(data.error);
    return data.url;
  };

  /** Shipped covers carry their own type; once replaced, the copy has to come from the overlay. */
  const replacedImage = (draft: BannerDraft, url: string): Partial<BannerDraft> => ({
    image: url,
    showOverlay: draft.showOverlay || bannerIsDesignedArtwork(draft.image),
  });

  const patchSlide = (key: string, patch: Partial<BannerDraft>) =>
    setSlides((prev) => prev.map((slide) => (slide.key === key ? { ...slide, ...patch } : slide)));
  const patchTile = (slot: TileSlot, patch: Partial<BannerDraft>) =>
    setTiles((prev) => (prev ? { ...prev, [slot]: { ...prev[slot], ...patch } } : prev));
  const moveSlide = (index: number, direction: -1 | 1) =>
    setSlides((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const save = async () => {
    if (!tiles) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const banners = [
        ...slides.map((draft) => ({ ...draft, slot: HERO_SLOT as BannerSlot })),
        ...TILE_SLOTS.map((slot) => ({ ...tiles[slot], slot: slot as BannerSlot })),
      ].map(({ title, subtitle, image, href, slot, showOverlay, active }) => ({
        title,
        subtitle,
        image,
        href,
        slot,
        showOverlay,
        active,
      }));
      const checked = parseHomeBannersInput(banners);
      if (!checked.ok) throw new Error(checked.error);
      const res = await fetch("/api/admin/content/home", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ banners: checked.banners }),
      });
      const data = await readJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error ?? "儲存首頁 Banner 失敗");
      setMessage("首頁 Banner 已更新，前台即時生效");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-sm text-muted-foreground">載入中...</div>;
  if (!tiles) return error ? <p className="text-sm text-red-400">{error}</p> : null;

  const saveBar = (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" onClick={() => void save()} disabled={saving}>
        {saving ? "儲存中…" : "儲存首頁 Banner"}
      </Button>
      {error ? <p className="text-sm text-red-400" role="alert">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-500" role="status">{message}</p> : null}
    </div>
  );

  return (
    <div className="space-y-6">
      {usingDefaults ? (
        <p className="rounded-md border border-amber-700/40 bg-amber-100 p-3 text-sm font-medium text-amber-950 dark:border-amber-300/40 dark:bg-amber-500/20 dark:text-amber-50">
          Banner 尚未儲存至資料庫，前台目前顯示預設內容。編輯後按「儲存首頁 Banner」即可同步。
        </p>
      ) : null}

      <LayoutGuide slides={slides} tiles={tiles} />

      <section id="banner-hero" className="space-y-3" aria-labelledby="banner-hero-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="banner-hero-heading" className="text-base font-semibold">左側主輪播（可增減／排序）</h3>
            <p className="text-xs text-muted-foreground">按順序自動輪播。新增或更換圖片只影響左方，右方三格保持不變。</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setSlides((prev) => [...prev, emptySlide()])}>
            <Plus className="mr-1 h-4 w-4" /> 新增輪播圖
          </Button>
        </div>
        {slides.map((slide, index) => (
          <div key={slide.key} className="rounded-lg border border-border p-4" data-testid="hero-slide-card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">
                輪播 #{index + 1}
                {!slide.active ? <span className="ml-2 text-xs text-muted-foreground">（已停用）</span> : null}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" disabled={index === 0} onClick={() => moveSlide(index, -1)} aria-label={`輪播 #${index + 1} 上移`}>
                  <ArrowUp className="mr-1 h-4 w-4" /> 上移
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={index === slides.length - 1} onClick={() => moveSlide(index, 1)} aria-label={`輪播 #${index + 1} 下移`}>
                  <ArrowDown className="mr-1 h-4 w-4" /> 下移
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={slides.length <= 1}
                  onClick={() => setSlides((prev) => prev.filter((item) => item.key !== slide.key))}
                  aria-label={`刪除輪播 #${index + 1}`}
                >
                  <Trash2 className="mr-1 h-4 w-4" /> 刪除
                </Button>
              </div>
            </div>
            <BannerFields
              draft={slide}
              slot={HERO_SLOT}
              idPrefix={`hero-${index + 1}`}
              onChange={(patch) => patchSlide(slide.key, patch)}
              onUpload={async (file) => {
                const url = await uploadImage(file);
                patchSlide(slide.key, replacedImage(slide, url));
              }}
            />
          </div>
        ))}
      </section>

      <section className="space-y-3" aria-labelledby="banner-tiles-heading">
        <div>
          <h3 id="banner-tiles-heading" className="text-base font-semibold">右側 3 格推廣位（上／中／下固定 3 格）</h3>
          <p className="text-xs text-muted-foreground">位置固定。停用的一格在前台不顯示；「還原預設」會換回原本的封面圖與連結。</p>
        </div>
        {TILE_SLOTS.map((slot) => {
          const tile = tiles[slot];
          return (
            <div key={slot} id={`banner-${slot}`} className="rounded-lg border border-border p-4" data-testid={`tile-card-${slot}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {BANNER_SLOT_LABELS[slot]}
                  {!tile.active ? <span className="ml-2 text-xs text-muted-foreground">（已停用）</span> : null}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTiles((prev) => (prev ? { ...prev, [slot]: toDraft(defaultTileBanner(slot)) } : prev))}
                >
                  <RotateCcw className="mr-1 h-4 w-4" /> 還原預設
                </Button>
              </div>
              <BannerFields
                draft={tile}
                slot={slot}
                idPrefix={slot}
                onChange={(patch) => patchTile(slot, patch)}
                onUpload={async (file) => {
                  const url = await uploadImage(file);
                  patchTile(slot, replacedImage(tile, url));
                }}
              />
            </div>
          );
        })}
      </section>

      {saveBar}
    </div>
  );
}
