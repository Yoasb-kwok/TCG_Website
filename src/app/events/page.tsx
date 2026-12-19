import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { homeContainer } from "@/components/home/home-layout";
import { CommunityBoard } from "@/components/community/community-board";
import { listPublicCommunityPosts } from "@/lib/community-board";
import { EVENT_NEWS_LABEL } from "@/lib/event-news";

export const metadata: Metadata = {
  title: EVENT_NEWS_LABEL,
  description: "門市活動消息：店賽得獎紀錄、店內活動照片和說明。",
};

export default async function EventNewsPage() {
  const posts = await listPublicCommunityPosts();

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[40px] font-medium leading-[1.3]">{EVENT_NEWS_LABEL}</h1>
        <p className="max-w-[640px] text-[16px] leading-[1.65] text-trtcg-muted">
          店賽得獎紀錄和店內活動的照片，由門市發布。
        </p>
      </div>
      {posts.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[24px] bg-trtcg-surface px-6 py-14 text-center shadow-trtcg-card">
          <CalendarDays className="h-10 w-10 text-trtcg-muted" aria-hidden="true" />
          <p className="text-[18px] font-medium">暫時未有活動消息</p>
          <p className="max-w-[420px] text-[14px] leading-[1.6] text-trtcg-muted">
            店賽結果和店內活動會在這裡公佈，歡迎稍後再來看看。
          </p>
        </div>
      ) : (
        <CommunityBoard posts={posts} />
      )}
    </section>
  );
}
