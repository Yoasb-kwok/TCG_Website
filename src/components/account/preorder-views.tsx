"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { TransferInstructions } from "@/components/checkout/transfer-instructions";
import { FoundationButton } from "@/components/foundations/button";
import { homeContainer } from "@/components/home/home-layout";
import { formatDate, formatStaffMoney } from "@/lib/format";
import {
  PREORDER_RULES_COPY,
  parseTransferCheckout,
  phaseLabel,
  type CheckoutPaymentChoice,
  type TransferCheckoutView,
} from "@/lib/phase2/storefront-copy";
import { CUSTOMER_SERVICE_EMAIL_PLACEHOLDER, STORE_WHATSAPP_DISPLAY } from "@/lib/phase2/preorder";

type PreorderPayment = {
  id: string;
  purpose: string;
  method: string;
  status: string;
  amount: number;
  proofFilename: string | null;
  proofSubmittedAt: string | null;
  paidAt: string | null;
};

export type PreorderOrder = {
  id: string;
  email: string;
  status: string;
  kind: string;
  paymentMethod: string;
  totalAmount: number;
  shippingFee: number;
  proxyFee: number;
  depositAmount: number;
  balanceAmount: number;
  preorderPhase: string | null;
  depositPaidAt: string | null;
  balancePaidAt: string | null;
  allocatedAt: string | null;
  arrivalNoticeAt: string | null;
  balanceDueAt: string | null;
  forfeitDueAt: string | null;
  lastContactAt: string | null;
  forfeitedAt: string | null;
  createdAt: string;
  items: { id: string; variantId: string; quantity: number; unitPrice: number; designatedSale: boolean }[];
  payments: PreorderPayment[];
};

const PURPOSE_LABEL: Record<string, string> = {
  STANDARD: "全額",
  DEPOSIT: "訂金",
  BALANCE: "尾款",
};

export function PreorderList() {
  const { status } = useSession();
  const [orders, setOrders] = useState<PreorderOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    void fetch("/api/preorders")
      .then(async (res) => {
        const data = (await res.json()) as { orders?: PreorderOrder[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "無法讀取預購");
        if (!cancelled) setOrders(data.orders ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "無法讀取預購");
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <h1 className="text-[40px] font-medium leading-[1.3]">我的預購</h1>
      <ul className="flex max-w-3xl flex-col gap-2 text-[14px] leading-[1.65] text-trtcg-muted">
        {PREORDER_RULES_COPY.map((line) => (
          <li key={line}>{line}</li>
        ))}
        <li>
          到貨請用 WhatsApp {STORE_WHATSAPP_DISPLAY} 聯絡門市。客服電郵未設定時是{CUSTOMER_SERVICE_EMAIL_PLACEHOLDER}。
        </li>
      </ul>
      {status !== "authenticated" ? (
        <FoundationButton variant="primary" className="w-[180px]" nativeButton={false} render={<Link href="/login?callbackUrl=%2Faccount%2Fpreorders" />}>
          登入查看
        </FoundationButton>
      ) : error ? (
        <p className="text-[14px] text-red-600">{error}</p>
      ) : !orders ? (
        <p className="text-[14px] text-trtcg-muted">讀取預購…</p>
      ) : orders.length === 0 ? (
        <p className="rounded-[24px] bg-trtcg-surface p-8 text-[16px]">未有預購訂單。</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/account/preorders/${order.id}`}
                className="flex flex-col gap-2 rounded-[24px] bg-trtcg-surface p-6 transition hover:bg-white"
              >
                <span className="text-[18px] font-medium">{phaseLabel(order.preorderPhase)}</span>
                <span className="text-[13px] text-trtcg-muted">
                  {order.id} · {formatDate(order.createdAt)}
                </span>
                <span className="text-[14px]">
                  訂金 {formatStaffMoney(order.depositAmount)} · 尾款 {formatStaffMoney(order.balanceAmount)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PreorderDetail({ orderId }: { orderId: string }) {
  const { status } = useSession();
  const [order, setOrder] = useState<PreorderOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentChoice>("STRIPE");
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<TransferCheckoutView | null>(null);

  const load = useCallback(() => {
    void fetch(`/api/preorders/${orderId}`)
      .then(async (res) => {
        const data = (await res.json()) as { order?: PreorderOrder; error?: string };
        if (!res.ok || !data.order) throw new Error(data.error ?? "無法讀取預購");
        setOrder(data.order);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "無法讀取預購"));
  }, [orderId]);

  useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  const payBalance = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/preorders/${orderId}/balance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? "未能建立尾款付款");
      if (paymentMethod === "STRIPE") {
        if (!data.url) throw new Error("無法取得 Stripe 結帳連結");
        window.location.href = data.url;
        return;
      }
      const view = parseTransferCheckout(data, orderId);
      if (!view) throw new Error("轉帳資料不完整，未顯示收款戶口。");
      setTransfer(view);
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能建立尾款付款");
    } finally {
      setBusy(false);
    }
  };

  const registerContact = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/preorders/${orderId}/contact`, { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "未能登記聯絡");
      setNotice("已登記聯絡。已沒收的訂單不會因為事後聯絡而恢復。");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能登記聯絡");
    } finally {
      setBusy(false);
    }
  };

  const canPay = order?.preorderPhase === "ARRIVED" && !order.balancePaidAt;
  const canContact = order?.preorderPhase === "ARRIVED" || order?.preorderPhase === "BALANCE_OVERDUE";

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <FoundationButton variant="quiet" className="w-[160px]" nativeButton={false} render={<Link href="/account/preorders" />}>
        ← 我的預購
      </FoundationButton>
      <h1 className="text-[40px] font-medium leading-[1.3]">預購訂單</h1>
      {status !== "authenticated" ? (
        <FoundationButton
          variant="primary"
          className="w-[180px]"
          nativeButton={false}
          render={<Link href={`/login?callbackUrl=${encodeURIComponent(`/account/preorders/${orderId}`)}`} />}
        >
          登入查看
        </FoundationButton>
      ) : error && !order ? (
        <p className="text-[14px] text-red-600">{error}</p>
      ) : !order ? (
        <p className="text-[14px] text-trtcg-muted">讀取預購…</p>
      ) : (
        <div className="flex flex-col gap-6 rounded-[24px] bg-trtcg-surface p-6 sm:p-8">
          <p className="text-[24px] font-medium">{phaseLabel(order.preorderPhase)}</p>
          <dl className="grid gap-2 text-[14px] leading-[1.65] sm:grid-cols-2">
            <div>訂單 {order.id}</div>
            <div>訂金 {formatStaffMoney(order.depositAmount)}</div>
            <div>尾款 {formatStaffMoney(order.balanceAmount)}</div>
            <div>運費 {formatStaffMoney(order.shippingFee)} · 代購手續費 {formatStaffMoney(order.proxyFee)}</div>
            <div>訂金付款 {order.depositPaidAt ? formatDate(order.depositPaidAt) : "未付"}</div>
            <div>尾款付款 {order.balancePaidAt ? formatDate(order.balancePaidAt) : "未付"}</div>
            <div>到貨通知 {order.arrivalNoticeAt ? formatDate(order.arrivalNoticeAt) : "未發"}</div>
            <div>尾款期限 {order.balanceDueAt ? formatDate(order.balanceDueAt) : "—"}</div>
            <div>沒收期限 {order.forfeitDueAt ? formatDate(order.forfeitDueAt) : "—"}</div>
            <div>最後聯絡 {order.lastContactAt ? formatDate(order.lastContactAt) : "未有"}</div>
          </dl>
          <p className="text-[14px] leading-[1.65]">
            到貨後請用 WhatsApp{" "}
            <a href="https://wa.me/85266094893" className="underline underline-offset-4">
              {STORE_WHATSAPP_DISPLAY}
            </a>{" "}
            聯絡門市。客服電郵以到貨通知為準；未設定時是{CUSTOMER_SERVICE_EMAIL_PLACEHOLDER}。
          </p>
          {order.preorderPhase === "FORFEITED" ? (
            <p className="text-[14px]">訂金已沒收，事後聯絡不會自動恢復這張訂單。</p>
          ) : null}
          <ul className="flex flex-col gap-2 text-[14px]">
            {order.payments.map((payment) => (
              <li key={payment.id} className="rounded-[12px] border border-trtcg-line bg-white px-4 py-3">
                {PURPOSE_LABEL[payment.purpose] ?? payment.purpose} · {payment.method === "TRANSFER" ? "轉帳" : "Stripe"} ·{" "}
                {payment.status} · {formatStaffMoney(payment.amount)}
                {payment.proofSubmittedAt ? " · 已上傳憑證" : ""}
                {payment.proofFilename && payment.method === "TRANSFER" ? (
                  <>
                    {" "}
                    <a
                      className="underline underline-offset-4"
                      href={`/api/admin/orders/${order.id}/transfer-proof?paymentId=${encodeURIComponent(payment.id)}`}
                    >
                      下載憑證
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          {canPay ? (
            <div className="flex flex-col gap-3">
              <p className="text-[14px] font-medium">支付尾款</p>
              <label className="flex items-center gap-2 text-[14px]">
                <input type="radio" name="balance-pay" checked={paymentMethod === "STRIPE"} onChange={() => setPaymentMethod("STRIPE")} />
                Stripe
              </label>
              <label className="flex items-center gap-2 text-[14px]">
                <input
                  type="radio"
                  name="balance-pay"
                  checked={paymentMethod === "TRANSFER"}
                  onChange={() => setPaymentMethod("TRANSFER")}
                />
                FPS／銀行轉帳
              </label>
              <FoundationButton type="button" variant={busy ? "disabled" : "primary"} className="w-[220px]" onClick={() => void payBalance()}>
                {busy ? "處理中…" : "支付尾款"}
              </FoundationButton>
            </div>
          ) : null}
          {canContact ? (
            <FoundationButton type="button" variant={busy ? "disabled" : "secondary"} className="w-[220px]" onClick={() => void registerContact()}>
              登記已聯絡門市
            </FoundationButton>
          ) : null}
          {notice ? <p className="text-[14px]">{notice}</p> : null}
          {error ? <p className="text-[14px] text-red-600">{error}</p> : null}
          {transfer ? <TransferInstructions view={transfer} /> : null}
        </div>
      )}
    </section>
  );
}
