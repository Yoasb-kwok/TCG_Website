"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, formatStaffMoney } from "@/lib/format";
import { phaseLabel } from "@/lib/phase2/storefront-copy";
import type { PreorderOrder } from "@/components/account/preorder-views";

type PaymentRow = {
  id: string;
  purpose: string;
  method: string;
  status: string;
  amount: number;
  proofFilename: string | null;
  proofSubmittedAt: string | null;
};

type DeskOrder = {
  id: string;
  email: string;
  status: string;
  kind: string;
  paymentMethod: string;
  totalAmount: number;
  depositAmount?: number;
  balanceAmount?: number;
  preorderPhase?: string | null;
  lastContactAt?: string | null;
  forfeitDueAt?: string | null;
  balanceDueAt?: string | null;
  allocatedAt?: string | null;
  arrivalNoticeAt?: string | null;
  createdAt: string;
  payments?: PaymentRow[];
};

type AllocatePreview = {
  allocatedIds: string[];
  unallocated: { id: string; refundHkd: number }[];
  remainingQuantity: number;
};

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

function errorText(status: number, data: Record<string, unknown>, fallback: string): string {
  const message = typeof data.error === "string" ? data.error : fallback;
  return `${status}：${message}`;
}

export function PreorderDesk() {
  const [variantId, setVariantId] = useState("");
  const [isPreorder, setIsPreorder] = useState(false);
  const [designatedSale, setDesignatedSale] = useState(false);
  const [quantity, setQuantity] = useState("0");
  const [preview, setPreview] = useState<AllocatePreview | null>(null);
  const [preorders, setPreorders] = useState<DeskOrder[]>([]);
  const [transfers, setTransfers] = useState<DeskOrder[]>([]);
  const [detail, setDetail] = useState<PreorderOrder | null>(null);
  const [arrivalBody, setArrivalBody] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [lookupId, setLookupId] = useState("");
  const [busy, setBusy] = useState(false);

  const loadLists = useCallback(async () => {
    const [preorderRes, transferRes] = await Promise.all([
      fetch("/api/admin/orders?kind=PREORDER"),
      fetch("/api/admin/orders?paymentMethod=TRANSFER"),
    ]);
    const preorderData = await readJson(preorderRes);
    const transferData = await readJson(transferRes);
    if (!preorderRes.ok || !transferRes.ok) {
      setListError(
        errorText(
          preorderRes.ok ? transferRes.status : preorderRes.status,
          preorderRes.ok ? transferData : preorderData,
          "無法讀取訂單。若資料庫尚未套用 Phase 2 migration，列表會失敗。",
        ),
      );
      setPreorders([]);
      setTransfers([]);
      return;
    }
    setPreorders((preorderData.orders as DeskOrder[] | undefined) ?? []);
    setTransfers((transferData.orders as DeskOrder[] | undefined) ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetch("/api/admin/orders?kind=PREORDER"), fetch("/api/admin/orders?paymentMethod=TRANSFER")])
      .then(async ([preorderRes, transferRes]) => {
        const preorderData = await readJson(preorderRes);
        const transferData = await readJson(transferRes);
        if (cancelled) return;
        if (!preorderRes.ok || !transferRes.ok) {
          setListError(
            errorText(
              preorderRes.ok ? transferRes.status : preorderRes.status,
              preorderRes.ok ? transferData : preorderData,
              "無法讀取訂單。若資料庫尚未套用 Phase 2 migration，列表會失敗。",
            ),
          );
          setPreorders([]);
          setTransfers([]);
          return;
        }
        setPreorders((preorderData.orders as DeskOrder[] | undefined) ?? []);
        setTransfers((transferData.orders as DeskOrder[] | undefined) ?? []);
      })
      .catch(() => {
        if (!cancelled) setListError("無法讀取訂單。");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveFlags = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/variants/${encodeURIComponent(variantId.trim())}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPreorder, designatedSale }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(errorText(res.status, data, "未能更新規格"));
      setMessage("已更新規格旗標。");
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能更新規格");
    } finally {
      setBusy(false);
    }
  };

  const allocate = async (confirmRefunds: boolean) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    if (!confirmRefunds) setPreview(null);
    try {
      const res = await fetch("/api/admin/preorders/allocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variantId: variantId.trim(),
          quantity: Number(quantity),
          confirmRefunds,
        }),
      });
      const data = await readJson(res);
      if (res.status === 409 && data.preview && typeof data.preview === "object") {
        setPreview(data.preview as AllocatePreview);
        setError(errorText(res.status, data, "需要確認退款"));
        return;
      }
      if (!res.ok) throw new Error(errorText(res.status, data, "分配失敗"));
      setPreview(null);
      setMessage("已寫入分配。退款只記帳，沒有呼叫 Stripe。");
      await loadLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "分配失敗");
    } finally {
      setBusy(false);
    }
  };

  const openPreorder = async (id: string) => {
    setLookupId(id);
    setArrivalBody(null);
    setError(null);
    const res = await fetch(`/api/preorders/${id}`);
    const data = await readJson(res);
    if (!res.ok) {
      setDetail(null);
      setError(errorText(res.status, data, "找不到預購"));
      return;
    }
    setDetail((data.order as PreorderOrder | undefined) ?? null);
  };

  const sendArrival = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/preorders/${id}/arrival`, { method: "POST" });
      const data = await readJson(res);
      if (!res.ok) throw new Error(errorText(res.status, data, "未能發到貨通知"));
      setArrivalBody(typeof data.body === "string" ? data.body : JSON.stringify(data, null, 2));
      setMessage("已發到貨通知。下面內文沿用 API，包括 WhatsApp 與客服電郵。");
      await openPreorder(id);
      await loadLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能發到貨通知");
    } finally {
      setBusy(false);
    }
  };

  const confirmTransfer = async (orderId: string, paymentId?: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/confirm-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentId ? { paymentId } : {}),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(errorText(res.status, data, "未能確認入帳"));
      setMessage("已確認轉帳入帳。沒有呼叫 Stripe。");
      await loadLists();
      if (detail?.id === orderId) await openPreorder(orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能確認入帳");
    } finally {
      setBusy(false);
    }
  };

  const markCompleted = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(errorText(res.status, data, "未能標記完成"));
      setMessage("已標記完成。積分只會在原本已付款或已寄出的訂單入帳。");
      await loadLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : "未能標記完成");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="text-2xl font-bold">預購及轉帳</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          標記預購或指定特價、cut-單、到貨通知、確認轉帳及查看憑證。確認入帳與分配都不會呼叫 Stripe。沒有憑證會回 400，超過 24 小時的標準單或訂金會回 409，會產生退款的 cut-單要先看預覽。
        </p>
      </div>

      {listError ? <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{listError}</p> : null}
      {error ? <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {message ? <p className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}

      <section className="grid gap-6 rounded-xl border border-border bg-card p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">規格旗標</h2>
          <Label htmlFor="variant-id">規格 ID</Label>
          <Input id="variant-id" value={variantId} onChange={(event) => setVariantId(event.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPreorder} onChange={(event) => setIsPreorder(event.target.checked)} />
            預購 isPreorder
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={designatedSale} onChange={(event) => setDesignatedSale(event.target.checked)} />
            指定特價 designatedSale
          </label>
          <Button type="button" disabled={busy || !variantId.trim()} onClick={() => void saveFlags()}>
            儲存旗標
          </Button>
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Cut-單分配</h2>
          <p className="text-sm text-muted-foreground">
            只排已付訂金、尚未分配的訂單，按付款時間由早到晚。數量 0 會把整個排隊退訂。若今次會退款而尚未確認，介面只顯示預覽。
          </p>
          <Label htmlFor="cut-qty">可分配數量</Label>
          <Input id="cut-qty" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          <Button type="button" disabled={busy || !variantId.trim()} onClick={() => void allocate(false)}>
            預覽分配
          </Button>
          {preview ? (
            <div className="space-y-2 text-sm">
              <p>可分配 {preview.allocatedIds.length} 張，未分配 {preview.unallocated.length} 張，餘 {preview.remainingQuantity}。</p>
              <ul className="space-y-1">
                {preview.unallocated.map((item) => (
                  <li key={item.id}>
                    {item.id} 退回 {formatStaffMoney(item.refundHkd)}
                  </li>
                ))}
              </ul>
              <Button type="button" disabled={busy} onClick={() => void allocate(true)}>
                確認退款並寫入
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">預購</h2>
        <div className="flex flex-wrap gap-2">
          <Input
            value={lookupId}
            onChange={(event) => setLookupId(event.target.value)}
            placeholder="訂單 ID"
            className="max-w-md"
          />
          <Button type="button" variant="outline" disabled={!lookupId.trim()} onClick={() => void openPreorder(lookupId.trim())}>
            查看
          </Button>
        </div>
        <OrderTable orders={preorders} onOpen={(id) => void openPreorder(id)} />
        {detail ? (
          <article className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
            <p className="text-base font-semibold">{phaseLabel(detail.preorderPhase)}</p>
            <p>訂單 {detail.id}</p>
            <p>聯絡 {detail.lastContactAt ? formatDate(detail.lastContactAt) : "未有"} · 尾款期限 {detail.balanceDueAt ? formatDate(detail.balanceDueAt) : "—"} · 沒收期限 {detail.forfeitDueAt ? formatDate(detail.forfeitDueAt) : "—"}</p>
            <p>分配 {detail.allocatedAt ? formatDate(detail.allocatedAt) : "未分配"} · 到貨 {detail.arrivalNoticeAt ? formatDate(detail.arrivalNoticeAt) : "未發"} · 沒收 {detail.forfeitedAt ? formatDate(detail.forfeitedAt) : "未有"}</p>
            <p>訂金 {formatStaffMoney(detail.depositAmount)} · 尾款 {formatStaffMoney(detail.balanceAmount)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} onClick={() => void sendArrival(detail.id)}>
                發到貨通知
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => void markCompleted(detail.id)}>
                標記完成
              </Button>
            </div>
            <PaymentList orderId={detail.id} payments={detail.payments} busy={busy} onConfirm={confirmTransfer} />
          </article>
        ) : null}
        {arrivalBody ? (
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-border bg-card p-4 text-sm">{arrivalBody}</pre>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">轉帳訂單</h2>
        <p className="text-sm text-muted-foreground">標準單與訂金超過 24 小時不能再入帳。尾款不套這 24 小時。憑證下載沒有公開網址。</p>
        <OrderTable orders={transfers} onOpen={(id) => void openPreorder(id)} />
        <ul className="space-y-3">
          {transfers.map((order) => (
            <li key={order.id} className="rounded-xl border border-border bg-card p-4">
              <p className="text-sm font-medium">
                {order.id} · {order.kind === "PREORDER" ? phaseLabel(order.preorderPhase) : order.status} · {order.email}
              </p>
              <PaymentList orderId={order.id} payments={order.payments ?? []} busy={busy} onConfirm={confirmTransfer} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function OrderTable({ orders, onOpen }: { orders: DeskOrder[]; onOpen: (id: string) => void }) {
  if (orders.length === 0) return <p className="text-sm text-muted-foreground">沒有訂單。</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60">
          <tr>
            <th className="p-3">訂單</th>
            <th className="p-3">狀態</th>
            <th className="p-3">金額</th>
            <th className="p-3">時間</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="border-t border-border">
              <td className="p-3">
                <button type="button" className="text-left underline" onClick={() => onOpen(order.id)}>
                  {order.id}
                </button>
                <div className="text-muted-foreground">{order.email}</div>
              </td>
              <td className="p-3">{order.kind === "PREORDER" ? phaseLabel(order.preorderPhase) : order.status}</td>
              <td className="p-3">{formatStaffMoney(order.totalAmount)}</td>
              <td className="p-3">{formatDate(order.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentList({
  orderId,
  payments,
  busy,
  onConfirm,
}: {
  orderId: string;
  payments: PaymentRow[];
  busy: boolean;
  onConfirm: (orderId: string, paymentId?: string) => void;
}) {
  if (payments.length === 0) return <p className="mt-2 text-sm text-muted-foreground">沒有付款紀錄。</p>;
  return (
    <ul className="mt-2 space-y-2">
      {payments.map((payment) => (
        <li key={payment.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            {payment.purpose} · {payment.method} · {payment.status} · {formatStaffMoney(payment.amount)}
            {payment.proofSubmittedAt ? " · 已有憑證" : " · 未有憑證"}
          </span>
          {payment.method === "TRANSFER" && payment.proofSubmittedAt ? (
            <a
              className="underline"
              href={`/api/admin/orders/${orderId}/transfer-proof?paymentId=${encodeURIComponent(payment.id)}`}
            >
              下載憑證
            </a>
          ) : null}
          {payment.method === "TRANSFER" && payment.status === "PENDING" ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onConfirm(orderId, payment.id)}>
              確認入帳
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
