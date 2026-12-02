"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { FoundationButton } from "@/components/foundations/button";
import { homeContainer } from "@/components/home/home-layout";
import { formatDate } from "@/lib/format";
import { POINTS_CLOSED_COPY, formatExpiryDate, ledgerTypeLabel } from "@/lib/phase2/storefront-copy";

type OpenPoints = {
  open: true;
  balance: number;
  expiringPoints: number;
  expiresOn: string;
  timezone: string;
  earnRule: { pointsPerBlock: number; eligibleHkdPerBlock: number; rounding: string };
  redemptionEnabled: boolean;
  redemption: { hkdPerPoint: number; enabled: boolean };
  tier: string | null;
  tiersApply: boolean;
  tierSpendHkd: number;
  recent: { id: string; type: string; delta: number; orderId: string | null; note: string | null; createdAt: string }[];
};

export function PointsPanel({ open }: { open: boolean }) {
  const { data: session, status } = useSession();
  const [snapshot, setSnapshot] = useState<OpenPoints | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || status !== "authenticated") return;
    let cancelled = false;
    void fetch("/api/account/points")
      .then(async (res) => {
        const data = (await res.json()) as OpenPoints & { error?: string; open?: boolean };
        if (!res.ok) throw new Error(data.error ?? "無法讀取積分");
        if (data.open !== true) {
          if (!cancelled) setSnapshot(null);
          return;
        }
        if (!cancelled) setSnapshot(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "無法讀取積分");
      });
    return () => {
      cancelled = true;
    };
  }, [open, status]);

  const signedIn = status === "authenticated" && Boolean(session?.user);

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <div className="flex flex-col gap-3">
        <h1 className="text-[40px] font-medium leading-[1.3]">會員積分</h1>
        <p className="max-w-3xl text-[16px] leading-[1.65] text-trtcg-muted">
          {open
            ? "只顯示已登入會員自己的積分。訪客不會看到餘額。"
            : "會員積分現時暫停。不會顯示餘額，亦不能累積或抵扣。"}
        </p>
      </div>

      {!open ? (
        <div className="rounded-[24px] bg-trtcg-surface p-6 sm:p-8">
          <ul className="flex flex-col gap-2 text-[14px] leading-[1.65]">
            {POINTS_CLOSED_COPY.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-4 text-[13px] leading-[1.6] text-trtcg-muted">
            重新開放後的規則見
            <Link href="/membership" className="mx-1 underline underline-offset-4">
              會員制度及積分
            </Link>
            。
          </p>
        </div>
      ) : !signedIn ? (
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
            <p className="text-[13px] text-trtcg-muted">會員卡</p>
            <p className="mt-2 text-[24px] font-medium">{snapshot.tiersApply && snapshot.tier ? snapshot.tier : "未套用"}</p>
            <p className="mt-2 text-[13px] leading-[1.6] text-trtcg-muted">
              {snapshot.redemption.enabled
                ? `1 分可抵港幣 ${snapshot.redemption.hkdPerPoint} 元。`
                : "抵扣尚未開放。"}
              {snapshot.tiersApply
                ? " 會員卡按消費額度劃分，不按積分。"
                : " 金卡、黑卡、鑽石卡的消費門檻尚未設定齊全，暫不套用會員卡。"}
            </p>
          </article>
        </div>
      )}

      {open && signedIn && snapshot ? (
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
