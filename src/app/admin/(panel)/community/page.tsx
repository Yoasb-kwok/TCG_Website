import type { Metadata } from "next";
import { CommunityBoardEditor } from "@/components/admin/community-board-editor";
import { requireAdmin } from "@/lib/auth-server";
import { listStaffCommunityPosts, type CommunityPostView } from "@/lib/community-board";
import { EVENT_NEWS_HREF, EVENT_NEWS_LABEL } from "@/lib/event-news";

export const metadata: Metadata = { title: EVENT_NEWS_LABEL };

export default async function AdminCommunityPage() {
  const authCheck = await requireAdmin();
  let posts: CommunityPostView[] = [];
  let error = "";
  let ready = true;
  if (!authCheck.ok) {
    error = "請先登入";
    ready = false;
  } else {
    try {
      const result = await listStaffCommunityPosts();
      if (result.ok) posts = result.posts;
      else {
        error = result.error;
        ready = false;
      }
    } catch {
      error = "未能讀取活動消息";
    }
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">{EVENT_NEWS_LABEL}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        上傳店賽得獎、店內活動等照片並加上說明。發布後會即時顯示在網站頂部導覽列的「{EVENT_NEWS_LABEL}」頁（
        {EVENT_NEWS_HREF}），顯示次序與照片和這裡一致。訪客只能觀看，不能留言。
      </p>
      <CommunityBoardEditor initialPosts={posts} initialError={error} initialReady={ready} />
    </div>
  );
}
