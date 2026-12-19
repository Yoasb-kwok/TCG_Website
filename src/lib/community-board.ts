import { randomUUID } from "node:crypto";
import { EVENT_NEWS_PHOTO_ALT, EVENT_NEWS_PHOTO_MAX } from "@/lib/event-news";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export const COMMUNITY_CAPTION_MAX = 2000;
export const COMMUNITY_PHOTO_MAX = EVENT_NEWS_PHOTO_MAX;

export interface CommunityPhotoView {
  id: string;
  url: string;
  alt: string;
}

export interface CommunityPostView {
  id: string;
  caption: string;
  createdAt: string;
  photos: CommunityPhotoView[];
}

export function isMissingCommunityTable(error: unknown): boolean {
  const code =
    typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  if (code === "P2021" || code === "P2022") return true;
  const message = error instanceof Error ? error.message : "";
  return message.includes("CommunityPost") || message.includes("CommunityPhoto") || message.includes("does not exist");
}

function isAllowedPhotoUrl(url: string): boolean {
  if (url.startsWith("/uploads/")) return !url.includes("..") && !url.includes("\\");
  if (url.startsWith("data:image/")) return url.length <= 1_500_000;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function parseCommunityDraft(input: {
  caption?: unknown;
  photoUrls?: unknown;
}): { ok: true; caption: string; photoUrls: string[] } | { ok: false; error: string } {
  const caption = typeof input.caption === "string" ? input.caption.trim() : "";
  if (caption.length > COMMUNITY_CAPTION_MAX) {
    return { ok: false, error: "說明不可超過 2000 個字" };
  }
  if (!Array.isArray(input.photoUrls) || input.photoUrls.length < 1) {
    return { ok: false, error: "請至少上傳一張照片" };
  }
  if (input.photoUrls.length > COMMUNITY_PHOTO_MAX) {
    return { ok: false, error: `每則最多 ${COMMUNITY_PHOTO_MAX} 張照片` };
  }
  const photoUrls: string[] = [];
  for (const value of input.photoUrls) {
    if (typeof value !== "string") return { ok: false, error: "照片網址不正確" };
    const url = value.trim();
    if (!isAllowedPhotoUrl(url)) return { ok: false, error: "照片網址不正確" };
    photoUrls.push(url);
  }
  return { ok: true, caption, photoUrls };
}

function toView(row: {
  id: string;
  caption: string;
  createdAt: Date;
  photos: { id: string; url: string; alt: string; sortOrder: number }[];
}): CommunityPostView {
  return {
    id: row.id,
    caption: row.caption,
    createdAt: row.createdAt.toISOString(),
    photos: [...row.photos]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((photo) => ({ id: photo.id, url: photo.url, alt: photo.alt })),
  };
}

function photoRows(draft: { caption: string; photoUrls: string[] }) {
  return draft.photoUrls.map((url, index) => ({
    id: randomUUID(),
    url,
    alt: draft.caption ? draft.caption.slice(0, 80) : EVENT_NEWS_PHOTO_ALT,
    sortOrder: index,
  }));
}

const migrationRequired = {
  ok: false as const,
  status: 503,
  error: "活動消息資料表未就緒。Migration 已附在程式裡，但尚未套用到資料庫。",
};

export async function listPublicCommunityPosts(): Promise<CommunityPostView[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await getPrisma().communityPost.findMany({
      where: { published: true },
      orderBy: { createdAt: "desc" },
      include: { photos: { orderBy: { sortOrder: "asc" } } },
      take: 60,
    });
    return rows.map(toView);
  } catch (error) {
    if (isMissingCommunityTable(error)) return [];
    throw error;
  }
}

export async function listStaffCommunityPosts(): Promise<
  { ok: true; posts: CommunityPostView[] } | { ok: false; status: number; error: string }
> {
  if (!isDatabaseConfigured()) {
    return { ok: false, status: 503, error: "請先設定 DATABASE_URL" };
  }
  try {
    const rows = await getPrisma().communityPost.findMany({
      orderBy: { createdAt: "desc" },
      include: { photos: { orderBy: { sortOrder: "asc" } } },
      take: 60,
    });
    return { ok: true, posts: rows.map(toView) };
  } catch (error) {
    if (isMissingCommunityTable(error)) return migrationRequired;
    throw error;
  }
}

export async function createCommunityPost(input: {
  caption?: unknown;
  photoUrls?: unknown;
}): Promise<{ ok: true; post: CommunityPostView } | { ok: false; status: number; error: string }> {
  const draft = parseCommunityDraft(input);
  if (!draft.ok) return { ok: false, status: 400, error: draft.error };
  if (!isDatabaseConfigured()) {
    return { ok: false, status: 503, error: "請先設定 DATABASE_URL" };
  }
  try {
    const created = await getPrisma().communityPost.create({
      data: {
        id: randomUUID(),
        caption: draft.caption,
        published: true,
        photos: {
          create: photoRows(draft),
        },
      },
      include: { photos: { orderBy: { sortOrder: "asc" } } },
    });
    return { ok: true, post: toView(created) };
  } catch (error) {
    if (isMissingCommunityTable(error)) return migrationRequired;
    throw error;
  }
}

/** Replaces the caption and the whole photo list, so the order shown in admin is the public order. */
export async function updateCommunityPost(
  id: string,
  input: { caption?: unknown; photoUrls?: unknown },
): Promise<{ ok: true; post: CommunityPostView } | { ok: false; status: number; error: string }> {
  if (!id.trim()) return { ok: false, status: 400, error: "找不到這則消息" };
  const draft = parseCommunityDraft(input);
  if (!draft.ok) return { ok: false, status: 400, error: draft.error };
  if (!isDatabaseConfigured()) {
    return { ok: false, status: 503, error: "請先設定 DATABASE_URL" };
  }
  try {
    const prisma = getPrisma();
    const existing = await prisma.communityPost.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return { ok: false, status: 404, error: "找不到這則消息" };
    const [, updated] = await prisma.$transaction([
      prisma.communityPhoto.deleteMany({ where: { postId: id } }),
      prisma.communityPost.update({
        where: { id },
        data: { caption: draft.caption, photos: { create: photoRows(draft) } },
        include: { photos: { orderBy: { sortOrder: "asc" } } },
      }),
    ]);
    return { ok: true, post: toView(updated) };
  } catch (error) {
    if (isMissingCommunityTable(error)) return migrationRequired;
    throw error;
  }
}

export async function deleteCommunityPost(
  id: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!id.trim()) return { ok: false, status: 400, error: "找不到這則消息" };
  if (!isDatabaseConfigured()) {
    return { ok: false, status: 503, error: "請先設定 DATABASE_URL" };
  }
  try {
    const existing = await getPrisma().communityPost.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return { ok: false, status: 404, error: "找不到這則消息" };
    await getPrisma().communityPost.delete({ where: { id } });
    return { ok: true };
  } catch (error) {
    if (isMissingCommunityTable(error)) return migrationRequired;
    throw error;
  }
}
