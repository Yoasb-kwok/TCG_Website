import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import {
  createCommunityPost,
  deleteCommunityPost,
  listStaffCommunityPosts,
  updateCommunityPost,
} from "@/lib/community-board";
import { EVENT_NEWS_HREF, EVENT_NEWS_REQUEST_MAX_BYTES, EVENT_NEWS_TOO_LARGE_ERROR } from "@/lib/event-news";

type DraftBody = { caption?: unknown; photoUrls?: unknown };

async function readDraft(request: NextRequest): Promise<{ ok: true; body: DraftBody } | { ok: false; response: NextResponse }> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > EVENT_NEWS_REQUEST_MAX_BYTES) {
    return { ok: false, response: NextResponse.json({ error: EVENT_NEWS_TOO_LARGE_ERROR }, { status: 413 }) };
  }
  const text = await request.text().catch(() => "");
  if (new TextEncoder().encode(text).byteLength > EVENT_NEWS_REQUEST_MAX_BYTES) {
    return { ok: false, response: NextResponse.json({ error: EVENT_NEWS_TOO_LARGE_ERROR }, { status: 413 }) };
  }
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (body && typeof body === "object") return { ok: true, body: body as DraftBody };
  return { ok: false, response: NextResponse.json({ error: "資料格式不正確，請重新整理後再試" }, { status: 400 }) };
}

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  try {
    const result = await listStaffCommunityPosts();
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ posts: result.posts });
  } catch (error) {
    console.error("GET /api/admin/community failed", error);
    return NextResponse.json({ error: "未能讀取活動消息" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const draft = await readDraft(request);
  if (!draft.ok) return draft.response;
  const body = draft.body;
  try {
    const result = await createCommunityPost({
      caption: body.caption,
      photoUrls: body.photoUrls,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    revalidatePath(EVENT_NEWS_HREF);
    return NextResponse.json({ post: result.post }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/community failed", error);
    return NextResponse.json({ error: "未能發布" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const draft = await readDraft(request);
  if (!draft.ok) return draft.response;
  const body = draft.body;
  try {
    const result = await updateCommunityPost(id, {
      caption: body.caption,
      photoUrls: body.photoUrls,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    revalidatePath(EVENT_NEWS_HREF);
    return NextResponse.json({ post: result.post });
  } catch (error) {
    console.error("PATCH /api/admin/community failed", error);
    return NextResponse.json({ error: "未能儲存" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  try {
    const result = await deleteCommunityPost(id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    revalidatePath(EVENT_NEWS_HREF);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/community failed", error);
    return NextResponse.json({ error: "未能刪除" }, { status: 500 });
  }
}
