import type { Metadata } from "next";
import { homeContainer } from "@/components/home/home-layout";
import { CommunityBoard } from "@/components/community/community-board";
import { listPublicCommunityPosts } from "@/lib/community-board";

export const metadata: Metadata = {
  title: "社群看板",
  description: "店員記錄客人到店對戰的照片和說明。",
};

export default async function CommunityPage() {
  const posts = await listPublicCommunityPosts();

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[40px] font-medium leading-[1.3]">社群看板</h1>
        <p className="max-w-[640px] text-[16px] leading-[1.65] text-trtcg-muted">
          客人到店對戰的照片和說明，由店員發布。這裡只供觀看。
        </p>
      </div>
      {posts.length === 0 ? (
        <p className="rounded-[24px] bg-trtcg-surface p-10 text-[16px] text-trtcg-muted shadow-trtcg-card">
          未有社群紀錄。
        </p>
      ) : (
        <CommunityBoard posts={posts} />
      )}
    </section>
  );
}
