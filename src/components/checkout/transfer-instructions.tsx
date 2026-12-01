"use client";

import { useState } from "react";
import { FoundationButton } from "@/components/foundations/button";
import { formatStaffMoney } from "@/lib/format";
import {
  PAYEE_FIELDS,
  TRANSFER_RULES_COPY,
  type TransferCheckoutView,
} from "@/lib/phase2/storefront-copy";

export function TransferInstructions({
  view,
  demo = false,
}: {
  view: TransferCheckoutView;
  demo?: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const balance = view.cancelIfUnpaidAfterHours == null;

  const upload = async () => {
    if (!file || demo) return;
    if (file.size > view.proof.maxBytes) {
      setError("檔案超過 5MB。");
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("paymentId", view.paymentId);
      form.set("file", file);
      const res = await fetch(view.proof.uploadPath, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "上傳失敗");
      setMessage("已上傳憑證。職員確認入帳前，訂單仍是待付款。上傳不會延長 24 小時。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "上傳失敗");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {demo ? (
        <p className="rounded-[12px] border border-trtcg-gold bg-trtcg-quiet px-4 py-3 text-[13px] leading-[1.6]">
          示範畫面。收款資料是 API 未設定時的佔位字，不是真實戶口，也沒有連上訂單。
        </p>
      ) : null}
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-trtcg-muted">{balance ? "今次尾款" : "今次應付"}</p>
          <p className="text-[32px] font-medium leading-[1.2]">{formatStaffMoney(view.amountDue, "HKD")}</p>
        </div>
        <p className="text-[13px] text-trtcg-muted">{view.currency.toUpperCase()}</p>
      </div>
      {view.orderId ? (
        <p className="text-[14px] leading-[1.6]">
          訂單編號 <span className="font-medium">{view.orderId}</span>
        </p>
      ) : null}
      {view.payee.placeholder ? (
        <p className="rounded-[12px] border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] leading-[1.6] text-amber-950">
          收款資料仍是佔位字。請照下面原文顯示，不要改成其他戶口。
        </p>
      ) : null}
      <dl className="grid gap-3 rounded-[16px] border border-trtcg-line bg-white p-5">
        {PAYEE_FIELDS.map(([key, label]) => (
          <div key={key} className="grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
            <dt className="text-[13px] text-trtcg-muted">{label}</dt>
            <dd className="text-[16px] leading-[1.6] break-all">{view.payee[key]}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-col gap-1 text-[13px] leading-[1.6] text-trtcg-muted">
        {TRANSFER_RULES_COPY.map((line) => (
          <li key={line}>{line}</li>
        ))}
        {view.expiresAt && !balance ? (
          <li>這筆付款的 24 小時截止時間：{new Date(view.expiresAt).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" })}。</li>
        ) : null}
      </ul>
      <div className="flex flex-col gap-3">
        <p className="text-[14px] font-medium">上傳憑證</p>
        <p className="text-[13px] leading-[1.6] text-trtcg-muted">
          接受 JPG、PNG、WebP 或 PDF，最大 {Math.round(view.proof.maxBytes / (1024 * 1024))}MB。憑證沒有公開網址。
        </p>
        <input
          type="file"
          accept={view.proof.contentTypes.join(",")}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="text-[14px]"
          disabled={demo}
        />
        {error ? <p className="text-[14px] text-red-600">{error}</p> : null}
        {message ? <p className="text-[14px] text-trtcg-ink">{message}</p> : null}
        <FoundationButton
          type="button"
          variant={demo || loading || !file ? "disabled" : "primary"}
          onClick={() => void upload()}
          className="w-full sm:w-[220px]"
        >
          {loading ? "上傳中…" : "上傳憑證"}
        </FoundationButton>
      </div>
    </div>
  );
}
