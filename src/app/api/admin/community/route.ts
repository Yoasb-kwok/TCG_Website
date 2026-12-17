import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { createCommunityPost, deleteCommunityPost, listStaffCommunityPosts } from "@/lib/community-board";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  try {
    const result = await listStaffCommunityPosts();
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ posts: result.posts });
  } catch (error) {
    console.error("GET /api/admin/community failed", error);
    return NextResponse.json({ error: "未能讀取社群看板" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const body = (await request.json().catch(() => null)) as {
    caption?: unknown;
    photoUrls?: unknown;
  } | null;
  try {
    const result = await createCommunityPost({
      caption: body?.caption,
      photoUrls: body?.photoUrls,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ post: result.post }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/community failed", error);
    return NextResponse.json({ error: "未能發布" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  try {
    const result = await deleteCommunityPost(id);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/admin/community failed", error);
    return NextResponse.json({ error: "未能刪除" }, { status: 500 });
  }
}
