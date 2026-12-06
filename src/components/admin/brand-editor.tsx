"use client";

import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readUploadResponse } from "@/lib/image-upload";
import { SITE_BRAND } from "@/lib/constants";

export function BrandEditor() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(SITE_BRAND);
  const [logoUrl, setLogoUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    void (async () => {
      try {
        const res = await fetch("/api/admin/content/brand", { signal: controller.signal });
        const data = (await res.json()) as { brand?: { name?: string; logoUrl?: string }; error?: string };
        if (!res.ok) throw new Error(data.error ?? "未能讀取品牌");
        if (!cancelled) {
          setName(data.brand?.name || SITE_BRAND);
          setLogoUrl(data.brand?.logoUrl ?? "");
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "未能讀取品牌");
      } finally {
        clearTimeout(timer);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  const upload = async (file: File) => {
    const body = new FormData();
    body.append("file", file);
    body.append("folder", "brand");
    const res = await fetch("/api/admin/upload", { method: "POST", body });
    const data = await readUploadResponse(res);
    if ("error" in data) throw new Error(data.error);
    setLogoUrl(data.url);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/content/brand", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, logoUrl }),
      });
      const data = (await res.json()) as { brand?: { name?: string; logoUrl?: string }; error?: string };
      if (!res.ok) throw new Error(data.error ?? "未能儲存品牌");
      setName(data.brand?.name || SITE_BRAND);
      setLogoUrl(data.brand?.logoUrl ?? "");
      setMessage("頁首標誌與公司名稱已更新");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能儲存品牌");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-sm text-muted-foreground">載入品牌設定…</p>;

  return (
    <div className="max-w-xl space-y-4 rounded-lg border border-border p-4">
      <div>
        <h2 className="text-base font-medium">頁首標誌與公司名稱</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          留空公司名稱會顯示 {SITE_BRAND}。清除標誌會回到天睿卡遊官方標誌。自訂公司名稱仍會顯示在標誌旁。儲存後頁首與頁尾會一起更換。
        </p>
      </div>
      <div className="storefront-bar rounded-xl px-4 py-3">
        <BrandMark name={name.trim() || SITE_BRAND} logoUrl={logoUrl} />
      </div>
      <label className="block text-sm">
        公司名稱
        <Input value={name} onChange={(event) => setName(event.target.value)} className="mt-1" maxLength={40} />
      </label>
      <label className="block text-sm">
        標誌網址
        <Input
          value={logoUrl}
          onChange={(event) => setLogoUrl(event.target.value)}
          placeholder="留空使用天睿卡遊官方標誌"
          className="mt-1"
        />
      </label>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          setError(null);
          try {
            await upload(file);
          } catch (err) {
            setError(err instanceof Error ? err.message : "上傳失敗");
          }
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
          <Upload className="mr-1 h-4 w-4" />
          上傳標誌
        </Button>
        <Button type="button" variant="outline" onClick={() => setLogoUrl("")}>
          清除標誌
        </Button>
        <Button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? "儲存中…" : "儲存品牌"}
        </Button>
      </div>
      {error ? <p className="rounded-md border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p> : null}
      {message ? (
        <p className="rounded-md border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-400">{message}</p>
      ) : null}
    </div>
  );
}
