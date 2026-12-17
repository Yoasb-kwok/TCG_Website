"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CommunityPostView } from "@/lib/community-board";
import { readUploadResponse } from "@/lib/image-upload";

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
  const [caption, setCaption] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState(initialError);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(initialReady);

  const load = async () => {
    const res = await fetch("/api/admin/community");
    const data = (await res.json()) as { posts?: CommunityPostView[]; error?: string };
    if (!res.ok) {
      setReady(res.status !== 503);
      setError(data.error ?? "未能讀取社群看板");
      setPosts([]);
      return;
    }
    setReady(true);
    setError("");
    setPosts(data.posts ?? []);
  };

  const publish = async () => {
    setError("");
    if (files.length < 1) {
      setError("請至少選擇一張照片");
      return;
    }
    setPending(true);
    try {
      const photoUrls: string[] = [];
      for (const file of files) {
        const body = new FormData();
        body.set("file", file);
        body.set("folder", "community");
        const uploaded = await fetch("/api/admin/upload", { method: "POST", body });
        const result = await readUploadResponse(uploaded);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        photoUrls.push(result.url);
      }
      const res = await fetch("/api/admin/community", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption, photoUrls }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "未能發布");
        return;
      }
      setCaption("");
      setFiles([]);
      setFileKey((current) => current + 1);
      await load();
    } catch {
      setError("未能發布，請再試一次");
    } finally {
      setPending(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm("刪除這則貼文？公開看板會一併移除。")) return;
    const res = await fetch(`/api/admin/community?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "未能刪除");
      return;
    }
    await load();
  };

  return (
    <div className="mt-6 flex flex-col gap-8">
      <form
        className="flex max-w-xl flex-col gap-3 rounded-xl border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void publish();
        }}
      >
        <label className="text-sm font-medium">
          說明
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="例如：星期六到店對戰"
            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          />
        </label>
        <div>
          <p className="text-sm font-medium">照片（可多張）</p>
          <input
            ref={fileRef}
            key={fileKey}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            aria-label="上傳圖片"
            onChange={(event) => {
              const next = Array.from(event.target.files ?? []);
              setFiles(next);
              if (next.length > 0) {
                setError((current) => (current === "請至少選擇一張照片" ? "" : current));
              }
            }}
          />
          <Button
            type="button"
            className="mt-2 w-full"
            disabled={pending || !ready}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="mr-1 h-4 w-4" />
            上傳圖片
          </Button>
          {files.length > 0 ? (
            <div className="mt-2 text-sm text-muted-foreground">
              <p>已選 {files.length} 張</p>
              <ul className="mt-1 space-y-0.5">
                {files.map((file) => (
                  <li key={`${file.name}-${file.lastModified}-${file.size}`} className="truncate">
                    {file.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" disabled={pending || !ready}>
          {pending ? "發布中…" : "發布到看板"}
        </Button>
      </form>

      <section>
        <h2 className="text-lg font-semibold">已發布</h2>
        {posts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">未有貼文。公開頁會顯示空白狀態。</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {posts.map((post) => (
              <li key={post.id} className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm">{post.caption || "（沒有說明）"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{post.photos.length} 張照片</p>
                </div>
                <Button type="button" variant="outline" onClick={() => void remove(post.id)}>
                  刪除
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
