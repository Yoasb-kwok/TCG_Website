import { CommunityBoardEditor } from "@/components/admin/community-board-editor";
import { requireAdmin } from "@/lib/auth-server";
import { listStaffCommunityPosts, type CommunityPostView } from "@/lib/community-board";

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
      error = "未能讀取社群看板";
    }
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">社群看板</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        發布客人到店對戰的照片和說明。公開頁在 /community，訪客只能看，不能自行貼文或留言。
      </p>
      <CommunityBoardEditor initialPosts={posts} initialError={error} initialReady={ready} />
    </div>
  );
}
