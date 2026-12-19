"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { posBlackBtn, posGhostBtn, posInput } from "@/components/pos/pos-ui";
import type { LotView } from "@/lib/inventory/store";
import {
  formatLotCost,
  lotDetail,
  lotHktInputToIso,
  lotHktInputValue,
  lotReceivedDateTime,
  lotStockDeltaLabel,
} from "@/lib/pos-lot-view";
import { cn } from "@/lib/utils";

export type LotChange = {
  variantId: string;
  stock: number;
  stockDelta: number;
  receiptId: string | null;
};

const dialogClass = "gap-5 rounded-[20px] bg-white p-5 text-[#171514] sm:max-w-md";
const labelClass = "block text-[13px] font-bold";
const fieldClass = cn(posInput, "mt-1.5 h-11");

function errorText(data: unknown, fallback: string) {
  const message = typeof data === "object" && data && "error" in data ? (data as { error: unknown }).error : null;
  return typeof message === "string" && message ? message : fallback;
}

function wholeOrNull(value: string) {
  return /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
}

function LotSummary({ lot }: { lot: LotView }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-[12px] bg-[#faf8f3] px-3.5 py-3 text-[13px]">
      <dt className="text-[#706c68]">進貨日期</dt>
      <dd className="font-bold tabular-nums">{lotReceivedDateTime(lot.receivedAt)}（香港時間）</dd>
      <dt className="text-[#706c68]">來源</dt>
      <dd className="font-bold">{lotDetail(lot)}</dd>
      <dt className="text-[#706c68]">單件成本</dt>
      <dd className="font-bold tabular-nums">{formatLotCost(lot.unitCost)}</dd>
      <dt className="text-[#706c68]">剩餘 / 進貨</dt>
      <dd className="font-bold tabular-nums">
        {lot.remaining} / {lot.quantity}
      </dd>
    </dl>
  );
}

export function LotEditDialog({
  lot,
  productName,
  stock,
  onClose,
  onSaved,
}: {
  lot: LotView | null;
  productName: string;
  stock: number;
  onClose: () => void;
  onSaved: (change: LotChange) => void;
}) {
  return (
    <Dialog open={lot != null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={dialogClass}>
        {lot ? <LotEditForm key={lot.id} lot={lot} productName={productName} stock={stock} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LotEditForm({
  lot,
  productName,
  stock,
  onClose,
  onSaved,
}: {
  lot: LotView;
  productName: string;
  stock: number;
  onClose: () => void;
  onSaved: (change: LotChange) => void;
}) {
  const [qtyReceived, setQtyReceived] = useState(String(lot.quantity));
  const [qtyRemaining, setQtyRemaining] = useState(String(lot.remaining));
  const [unitCost, setUnitCost] = useState(lot.unitCost == null ? "" : String(lot.unitCost));
  const [receivedAt, setReceivedAt] = useState(lotHktInputValue(lot.receivedAt));
  const [note, setNote] = useState(lot.note);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const received = wholeOrNull(qtyReceived);
  const remaining = wholeOrNull(qtyRemaining);
  const cost = unitCost.trim() === "" ? null : Number(unitCost);
  const receivedIso = lotHktInputToIso(receivedAt);
  const delta = remaining == null ? 0 : remaining - lot.remaining;
  const buyback = lot.source === "BUYBACK";
  const receipt = lot.source === "RECEIPT";

  const problem =
    received == null
      ? "進貨數量必須是 0 或以上的整數"
      : remaining == null
        ? "剩餘數量必須是 0 或以上的整數"
        : remaining > received
          ? "剩餘數量不可多於進貨數量"
          : cost != null && (!Number.isFinite(cost) || cost < 0)
            ? "單件成本必須是 0 或以上的數字，或留空"
            : receipt && cost == null
              ? "進貨批次要有單件成本"
              : !receivedIso
                ? "請填寫進貨日期時間"
                : stock + delta < 0
                  ? `現有庫存只有 ${stock} 件，不能減少 ${-delta} 件`
                  : "";

  const save = async () => {
    if (problem || pending) return;
    setPending(true);
    setError("");
    try {
      const res = await fetch(`/api/pos/inventory/lots/${encodeURIComponent(lot.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qtyReceived: received, qtyRemaining: remaining, unitCost: cost, receivedAt: receivedIso, note }),
      });
      const data = (await res.json().catch(() => null)) as (LotChange & { ok?: boolean }) | null;
      if (!res.ok || !data?.ok) {
        setError(errorText(data, "未能更新進貨紀錄，請再試一次"));
        return;
      }
      onSaved({ variantId: data.variantId, stock: data.stock, stockDelta: data.stockDelta, receiptId: data.receiptId });
    } catch {
      setError("未能更新進貨紀錄，請再試一次");
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle className="text-[20px] font-bold">編輯進貨紀錄</DialogTitle>
        <DialogDescription className="text-[13px] text-[#706c68]">
          {productName} · {lotDetail(lot)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>
          進貨數量
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={qtyReceived}
            disabled={buyback}
            onChange={(event) => setQtyReceived(event.target.value)}
            className={cn(fieldClass, buyback && "bg-[#faf8f3] text-[#706c68]")}
          />
        </label>
        <label className={labelClass}>
          剩餘數量
          <input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={qtyRemaining}
            onChange={(event) => setQtyRemaining(event.target.value)}
            className={fieldClass}
          />
        </label>
      </div>
      {buyback ? <p className="-mt-2 text-[12px] text-[#706c68]">收卡批次的進貨數量跟收卡紀錄綁定，不能在這裡修改。</p> : null}
      <label className={labelClass}>
        單件成本 (HKD)
        <input
          inputMode="decimal"
          value={unitCost}
          onChange={(event) => setUnitCost(event.target.value)}
          placeholder={receipt ? "每件成本" : "可留空（例如期初庫存）"}
          className={fieldClass}
        />
      </label>
      <label className={labelClass}>
        進貨日期時間（香港時間）
        <input
          type="datetime-local"
          value={receivedAt}
          onChange={(event) => setReceivedAt(event.target.value)}
          className={fieldClass}
        />
      </label>
      <label className={labelClass}>
        備註
        <input value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="可留空" className={fieldClass} />
      </label>
      <div
        role="status"
        className={cn(
          "rounded-[12px] px-3.5 py-2.5 text-[13px]",
          delta === 0 ? "bg-[#faf8f3] text-[#706c68]" : "bg-[#e8dfff] text-[#171514]",
        )}
      >
        <p className="font-bold">{lotStockDeltaLabel(delta)}</p>
        <p className="mt-0.5 tabular-nums">
          現有庫存 {stock} → {stock + delta}
          {receipt ? " · 最近收貨紀錄會一併更新" : ""}
        </p>
      </div>
      {(error || problem) && (
        <p role="alert" className="text-[13px] font-bold text-[#9a3412]">
          {error || problem}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className={cn(posGhostBtn, "h-11")}>
          取消
        </button>
        <button type="submit" disabled={Boolean(problem) || pending} className={cn(posBlackBtn, "h-11")}>
          {pending ? "儲存中…" : "儲存"}
        </button>
      </div>
    </form>
  );
}

export function LotDeleteDialog({
  lot,
  productName,
  stock,
  onClose,
  onDeleted,
}: {
  lot: LotView | null;
  productName: string;
  stock: number;
  onClose: () => void;
  onDeleted: (change: LotChange) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const buyback = lot?.source === "BUYBACK";
  const after = lot ? Math.max(0, stock - lot.remaining) : stock;

  const close = () => {
    setError("");
    onClose();
  };

  const remove = async () => {
    if (!lot || pending || buyback) return;
    setPending(true);
    setError("");
    try {
      const res = await fetch(`/api/pos/inventory/lots/${encodeURIComponent(lot.id)}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as (LotChange & { ok?: boolean }) | null;
      if (!res.ok || !data?.ok) {
        setError(errorText(data, "未能刪除進貨紀錄，請再試一次"));
        return;
      }
      onDeleted({ variantId: data.variantId, stock: data.stock, stockDelta: data.stockDelta, receiptId: data.receiptId });
    } catch {
      setError("未能刪除進貨紀錄，請再試一次");
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={lot != null} onOpenChange={(open) => !open && close()}>
      <DialogContent className={dialogClass}>
        {lot ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle className="text-[20px] font-bold">刪除進貨紀錄？</DialogTitle>
              <DialogDescription className="text-[13px] text-[#706c68]">{productName}</DialogDescription>
            </DialogHeader>
            <LotSummary lot={lot} />
            {buyback ? (
              <p className="rounded-[12px] bg-amber-50 px-3.5 py-2.5 text-[13px] font-bold text-amber-900">
                收卡批次請到收卡頁撤銷該筆收卡，以免庫存和帳目重複扣減。
              </p>
            ) : (
              <p className="rounded-[12px] bg-red-50 px-3.5 py-2.5 text-[13px] text-[#9a3412]">
                <span className="font-bold">
                  {lot.remaining > 0 ? `現有庫存將減少 ${lot.remaining} 件` : "剩餘數量是 0，現有庫存不變"}
                </span>
                <span className="mt-0.5 block tabular-nums">
                  現有庫存 {stock} → {after}
                  {lot.source === "RECEIPT" ? " · 對應的收貨紀錄及進貨開支會一併刪除" : ""}
                </span>
              </p>
            )}
            {error && (
              <p role="alert" className="text-[13px] font-bold text-[#9a3412]">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className={cn(posGhostBtn, "h-11")}>
                取消
              </button>
              <button
                type="button"
                disabled={pending || buyback}
                onClick={() => void remove()}
                className={cn(posBlackBtn, "h-11 bg-[#9a3412]")}
              >
                {pending ? "刪除中…" : "確認刪除"}
              </button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
