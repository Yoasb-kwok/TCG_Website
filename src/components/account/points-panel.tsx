"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { FoundationButton } from "@/components/foundations/button";
import { homeContainer } from "@/components/home/home-layout";
import { formatDate } from "@/lib/format";
import {
  EARN_RULE_COPY,
  formatExpiryDate,
  ledgerTypeLabel,
} from "@/lib/phase2/storefront-copy";

type PointsSnapshot = {
  balance: number;
  expiringPoints: number;
  expiresOn: string;
  timezone: string;
  earnRule: { pointsPerBlock: number; eligibleHkdPerBlock: number; rounding: string };
  redemptionEnabled: boolean;
  tier: string;
  recent: { id: string; type: string; delta: number; orderId: string | null; note: string | null; createdAt: string }[];
};

export function PointsPanel() {
  const { data: session, status } = useSession();
  const [snapshot, setSnapshot] = useState<PointsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void fetch("/api/account/points")
      .then(async (res) => {
        const data = (await res.json()) as PointsSnapshot & { error?: string };
        if (!res.ok) throw new Error(data.error ?? "無法讀取積分");
        if (!cancelled) setSnapshot(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "無法讀取積分");
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const signedIn = status === "authenticated" && Boolean(session?.user);

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[40px] font-medium leading-[1.3]">會員積分</h1>
        <p className="max-w-3xl text-[16px] leading-[1.65] text-trtcg-muted">
          只顯示已登入會員自己的積分。訪客不會看到餘額。
        </p>
      </div>

      {!signedIn ? (
        <div className="flex flex-col items-start gap-4 rounded-[24px] bg-trtcg-surface p-8">
          <p className="text-[16px] leading-[1.65]">請先登入才可以查看餘額。訪客結帳不會累積積分。</p>
          <FoundationButton variant="primary" className="w-[180px]" nativeButton={false} render={<Link href="/login?callbackUrl=%2Faccount%2Fpoints" />}>
            登入
          </FoundationButton>
        </div>
      ) : error ? (
        <p className="rounded-[16px] border border-red-200 bg-white px-4 py-3 text-[14px] text-red-700">{error}</p>
      ) : !snapshot ? (
        <p className="text-[14px] text-trtcg-muted">讀取積分…</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-[24px] bg-trtcg-surface p-6">
            <p className="text-[13px] text-trtcg-muted">餘額</p>
            <p className="mt-2 text-[40px] font-medium leading-none">{snapshot.balance}</p>
          </article>
          <article className="rounded-[24px] bg-trtcg-surface p-6">
            <p className="text-[13px] text-trtcg-muted">即將到期</p>
            <p className="mt-2 text-[40px] font-medium leading-none">{snapshot.expiringPoints}</p>
            <p className="mt-2 text-[13px] leading-[1.6] text-trtcg-muted">
              {formatExpiryDate(snapshot.expiresOn)}（{snapshot.timezone === "Asia/Hong_Kong" ? "香港時間" : snapshot.timezone}）
            </p>
          </article>
          <article className="rounded-[24px] bg-trtcg-surface p-6">
            <p className="text-[13px] text-trtcg-muted">會員</p>
            <p className="mt-2 text-[24px] font-medium">{snapshot.tier === "single" ? "單一會員" : snapshot.tier}</p>
            <p className="mt-2 text-[13px] leading-[1.6] text-trtcg-muted">
              {snapshot.redemptionEnabled
                ? "抵扣已開放。兌換比率以店主公佈為準，本頁不另訂。"
                : "抵扣尚未開放。店主尚未訂立多少積分等於港幣 1 元。"}
            </p>
          </article>
        </div>
      )}

      <div className="rounded-[24px] bg-trtcg-surface p-6 sm:p-8">
        <h2 className="text-[20px] font-medium">怎樣賺取</h2>
        <p className="mt-3 text-[14px] leading-[1.65]">
          每 {snapshot?.earnRule.eligibleHkdPerBlock ?? 10} 港元可計金額 {snapshot?.earnRule.pointsPerBlock ?? 1} 分，
          {snapshot?.earnRule.rounding === "floor" ? "向下取整" : snapshot?.earnRule.rounding ?? "向下取整"}。
        </p>
        <ul className="mt-4 flex flex-col gap-2 text-[14px] leading-[1.65] text-trtcg-ink">
          {EARN_RULE_COPY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] leading-[1.6] text-trtcg-muted">
          條例全文見
          <Link href="/membership" className="mx-1 underline underline-offset-4">
            會員制度及積分
          </Link>
          。
        </p>
      </div>

      {signedIn && snapshot ? (
        <div className="rounded-[24px] bg-trtcg-surface p-6 sm:p-8">
          <h2 className="text-[20px] font-medium">最近紀錄</h2>
          {snapshot.recent.length === 0 ? (
            <p className="mt-3 text-[14px] text-trtcg-muted">未有紀錄。</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {snapshot.recent.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-trtcg-line pb-3 text-[14px]">
                  <span>
                    {ledgerTypeLabel(entry.type)}
                    {entry.note ? <span className="ml-2 text-trtcg-muted">{entry.note}</span> : null}
                  </span>
                  <span className="font-medium">
                    {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                    <span className="ml-3 font-normal text-trtcg-muted">{formatDate(entry.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
