import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import {
  createCommunityPost,
  deleteCommunityPost,
  listStaffCommunityPosts,
  updateCommunityPost,
} from "@/lib/community-board";
import { EVENT_NEWS_HREF } from "@/lib/event-news";

type DraftBody = { caption?: unknown; photoUrls?: unknown } | null;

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
  const body = (await request.json().catch(() => null)) as DraftBody;
  try {
    const result = await createCommunityPost({
      caption: body?.caption,
      photoUrls: body?.photoUrls,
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
  const body = (await request.json().catch(() => null)) as DraftBody;
  try {
    const result = await updateCommunityPost(id, {
      caption: body?.caption,
      photoUrls: body?.photoUrls,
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
