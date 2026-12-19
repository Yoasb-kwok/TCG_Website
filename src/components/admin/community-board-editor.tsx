"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeProductImage } from "@/components/catalog/safe-product-image";
import type { CommunityPostView } from "@/lib/community-board";
import {
  EVENT_NEWS_HREF,
  EVENT_NEWS_LABEL,
  EVENT_NEWS_PHOTO_ALT,
  EVENT_NEWS_PHOTO_MAX,
  EVENT_NEWS_REQUEST_MAX_BYTES,
  EVENT_NEWS_TOO_LARGE_ERROR,
} from "@/lib/event-news";
import { readUploadResponse } from "@/lib/image-upload";
import { shrinkImageForUpload } from "@/lib/shrink-image";

function when(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("zh-HK", { year: "numeric", month: "long", day: "numeric" });
}

function fileKeyOf(file: File): string {
  return `${file.name}-${file.lastModified}-${file.size}`;
}

export function CommunityBoardEditor({
  initialPosts,
  initialError = "",
  initialReady = true,
}: {
  initialPosts: CommunityPostView[];
  initialError?: string;
  initialReady?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [posts, setPosts] = useState(initialPosts);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [keptUrls, setKeptUrls] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(initialReady);

  const previews = useMemo(
    () => files.map((file) => ({ key: fileKeyOf(file), name: file.name, url: URL.createObjectURL(file) })),
    [files],
  );
  useEffect(() => () => previews.forEach((preview) => URL.revokeObjectURL(preview.url)), [previews]);

  const photoCount = keptUrls.length + files.length;
  const editing = editingId ? posts.find((post) => post.id === editingId) ?? null : null;

  const resetForm = () => {
    setEditingId(null);
    setCaption("");
    setKeptUrls([]);
    setFiles([]);
    setFileKey((current) => current + 1);
  };

  const load = async () => {
    const res = await fetch("/api/admin/community");
    const data = (await res.json()) as { posts?: CommunityPostView[]; error?: string };
    if (!res.ok) {
      setReady(res.status !== 503);
      setError(data.error ?? "未能讀取活動消息");
      setPosts([]);
      return;
    }
    setReady(true);
    setError("");
    setPosts(data.posts ?? []);
  };

  const startEdit = (post: CommunityPostView) => {
    setEditingId(post.id);
    setCaption(post.caption);
    setKeptUrls(post.photos.map((photo) => photo.url));
    setFiles([]);
    setFileKey((current) => current + 1);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submit = async () => {
    setError("");
    setNotice("");
    if (photoCount < 1) {
      setError("請至少上傳一張照片");
      return;
    }
    if (photoCount > EVENT_NEWS_PHOTO_MAX) {
      setError(`每則最多 ${EVENT_NEWS_PHOTO_MAX} 張照片`);
      return;
    }
    setPending(true);
    try {
      const photoUrls = [...keptUrls];
      for (const file of files) {
        const body = new FormData();
        body.set("file", await shrinkImageForUpload(file));
        body.set("folder", "community");
        const uploaded = await fetch("/api/admin/upload", { method: "POST", body });
        const result = await readUploadResponse(uploaded);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        photoUrls.push(result.url);
      }
      const payload = JSON.stringify({ caption, photoUrls });
      if (new Blob([payload]).size > EVENT_NEWS_REQUEST_MAX_BYTES) {
        setError(EVENT_NEWS_TOO_LARGE_ERROR);
        return;
      }
      const res = await fetch(
        editingId ? `/api/admin/community?id=${encodeURIComponent(editingId)}` : "/api/admin/community",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
        },
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(
          data.error ??
            (res.status === 413 ? EVENT_NEWS_TOO_LARGE_ERROR : editingId ? "未能儲存" : "未能發布"),
        );
        return;
      }
      setNotice(editingId ? "已儲存修改，公開頁已更新。" : "已發布到活動消息。");
      resetForm();
      await load();
    } catch {
      setError(editingId ? "未能儲存，請再試一次" : "未能發布，請再試一次");
    } finally {
      setPending(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("刪除這則活動消息？公開頁會一併移除。")) return;
    setNotice("");
    const res = await fetch(`/api/admin/community?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "未能刪除");
      return;
    }
    if (editingId === id) resetForm();
    setNotice("已刪除。");
    await load();
  };

  return (
    <div className="mt-6 flex flex-col gap-8">
      <form
        className="flex max-w-xl flex-col gap-4 rounded-xl border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">{editing ? "編輯活動消息" : "新增活動消息"}</h2>
          {editing ? (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={resetForm}>
              取消編輯
            </Button>
          ) : null}
        </div>
        <label className="text-sm font-medium">
          說明
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="例如：12 月店賽冠軍 Alex，恭喜！"
            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
        </label>
        <div>
          <p className="text-sm font-medium">
            照片（最多 {EVENT_NEWS_PHOTO_MAX} 張，第一張是封面）
          </p>
          {photoCount > 0 ? (
            <ul className="mt-2 grid grid-cols-4 gap-2" aria-label="已選照片">
              {keptUrls.map((url, index) => (
                <li key={url} className="relative aspect-square overflow-hidden rounded-md border border-border">
                  <SafeProductImage src={url} alt={`照片 ${index + 1}`} fill sizes="120px" className="object-cover" />
                  <button
                    type="button"
                    className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                    aria-label={`移除照片 ${index + 1}`}
                    disabled={pending}
                    onClick={() => setKeptUrls((current) => current.filter((value) => value !== url))}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
              {previews.map((preview, index) => (
                <li
                  key={preview.key}
                  className="relative aspect-square overflow-hidden rounded-md border border-dashed border-border"
                >
                  <SafeProductImage src={preview.url} alt={preview.name} fill sizes="120px" className="object-cover" />
                  <button
                    type="button"
                    className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                    aria-label={`移除 ${preview.name}`}
                    disabled={pending}
                    onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={fileRef}
            key={fileKey}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            aria-label="上傳圖片"
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []);
              setFiles((current) => {
                const seen = new Set(current.map(fileKeyOf));
                return [...current, ...picked.filter((file) => !seen.has(fileKeyOf(file)))];
              });
              setFileKey((current) => current + 1);
              if (picked.length > 0) {
                setError((current) => (current === "請至少上傳一張照片" ? "" : current));
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="mt-2 w-full"
            disabled={pending || !ready || photoCount >= EVENT_NEWS_PHOTO_MAX}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="mr-1 h-4 w-4" />
            上傳圖片
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {notice ? <p className="text-sm text-emerald-600">{notice}</p> : null}
        <Button type="submit" disabled={pending || !ready}>
          {pending ? (editing ? "儲存中…" : "發布中…") : editing ? "儲存修改" : `發布到${EVENT_NEWS_LABEL}`}
        </Button>
      </form>

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">已發布（{posts.length}）</h2>
          <a href={EVENT_NEWS_HREF} target="_blank" rel="noreferrer" className="text-sm text-primary underline">
            查看公開頁
          </a>
        </div>
        {posts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            未有活動消息。公開頁會顯示「暫時未有活動消息」。
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {posts.map((post) => (
              <li
                key={post.id}
                className={`flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start ${
                  post.id === editingId ? "border-primary" : "border-border"
                }`}
              >
                <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-md bg-muted sm:w-40">
                  <SafeProductImage
                    src={post.photos[0]?.url}
                    alt={post.photos[0]?.alt || EVENT_NEWS_PHOTO_ALT}
                    fill
                    sizes="160px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    {when(post.createdAt)} · {post.photos.length} 張照片
                  </p>
                  <p className="mt-1 line-clamp-3 text-sm whitespace-pre-line">
                    {post.caption || <span className="text-muted-foreground">（沒有說明）</span>}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="outline" disabled={pending} onClick={() => startEdit(post)}>
                    編輯
                  </Button>
                  <Button type="button" variant="outline" disabled={pending} onClick={() => void remove(post.id)}>
                    刪除
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
