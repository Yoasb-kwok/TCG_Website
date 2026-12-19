"use client";

import { useEffect, useState } from "react";
import { SafeProductImage } from "@/components/catalog/safe-product-image";
import type { CommunityPostView } from "@/lib/community-board";
import { EVENT_NEWS_PHOTO_ALT } from "@/lib/event-news";

function when(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("zh-HK", { year: "numeric", month: "long", day: "numeric" });
}

export function CommunityBoard({ posts }: { posts: CommunityPostView[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const open = posts.find((post) => post.id === openId) ?? null;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {posts.map((post) => {
          const cover = post.photos[0];
          return (
            <li key={post.id} className="h-full">
              <button
                type="button"
                className="flex h-full w-full flex-col overflow-hidden rounded-[16px] border border-[rgba(111,89,199,0.4)] bg-white text-left shadow-trtcg-card transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trtcg-gold"
                onClick={() => {
                  setOpenId(post.id);
                  setPhotoIndex(0);
                }}
              >
                <span className="relative block aspect-[4/3] bg-trtcg-surface">
                  <SafeProductImage
                    src={cover?.url}
                    alt={cover?.alt || EVENT_NEWS_PHOTO_ALT}
                    fill
                    sizes="(max-width: 640px) 50vw, 320px"
                    className="object-cover"
                  />
                  {post.photos.length > 1 ? (
                    <span className="absolute right-2 bottom-2 rounded-full bg-trtcg-header/80 px-2 py-0.5 text-[12px] text-white">
                      {post.photos.length} 張
                    </span>
                  ) : null}
                </span>
                <span className="flex flex-col gap-1 p-3">
                  <time dateTime={post.createdAt} className="text-[12px] text-trtcg-muted">
                    {when(post.createdAt)}
                  </time>
                  {post.caption ? (
                    <span className="line-clamp-3 text-[14px] leading-[1.5] text-trtcg-ink">{post.caption}</span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onClick={() => setOpenId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="community-post-title"
            className="flex max-h-[90vh] w-full max-w-[880px] flex-col overflow-hidden rounded-[20px] bg-white text-trtcg-ink shadow-trtcg-card sm:flex-row"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="relative min-h-[280px] flex-1 bg-trtcg-surface">
              <SafeProductImage
                src={open.photos[photoIndex]?.url}
                alt={open.photos[photoIndex]?.alt || EVENT_NEWS_PHOTO_ALT}
                fill
                sizes="(max-width: 640px) 100vw, 520px"
                className="object-contain"
              />
            </div>
            <div className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:w-[320px]">
              <div className="flex items-start justify-between gap-3">
                <time id="community-post-title" dateTime={open.createdAt} className="text-[13px] text-trtcg-muted">
                  {when(open.createdAt)}
                </time>
                <button type="button" className="text-[14px] font-medium" onClick={() => setOpenId(null)}>
                  關閉
                </button>
              </div>
              {open.caption ? (
                <p className="whitespace-pre-line text-[16px] leading-[1.65]">{open.caption}</p>
              ) : null}
              {open.photos.length > 1 ? (
                <div className="flex gap-2 overflow-x-auto">
                  {open.photos.map((photo, index) => (
                    <button
                      key={photo.id}
                      type="button"
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-[8px] border ${
                        index === photoIndex ? "border-trtcg-header" : "border-transparent"
                      }`}
                      onClick={() => setPhotoIndex(index)}
                      aria-label={`查看第 ${index + 1} 張`}
                    >
                      <SafeProductImage src={photo.url} alt="" fill sizes="64px" className="object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
