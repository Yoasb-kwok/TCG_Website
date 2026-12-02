"use client";

import { useState } from "react";
import { PosShell } from "@/components/pos/pos-nav";
import { posBlackBtn, posTitle } from "@/components/pos/pos-ui";

async function readApi(res: Response): Promise<{ ok: boolean; status: number; body: string }> {
  const body = await res.text();
  return { ok: res.ok, status: res.status, body: body.slice(0, 500) };
}

export function PosSpecialOrders({ demo = false }: { demo?: boolean }) {
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [depositHkd, setDepositHkd] = useState("");
  const [variantId, setVariantId] = useState("");
  const [outboundQty, setOutboundQty] = useState("1");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const createOrder = async () => {
    setMessage(null);
    setError(null);
    if (!customerName.trim() || !itemName.trim()) {
      setError("請填客人姓名和貨品名稱。");
      return;
    }
    const deposit = depositHkd.trim();
    const price = Number(unitPrice);
    const qty = Number(quantity);
    if (!deposit) {
      setError("這張單要填訂金金額。沒有預設訂金比率；0 代表這張單不收訂金。");
      return;
    }
    const res = await fetch("/api/pos/special-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: customerName.trim(),
        customerPhone: phone.trim(),
        depositHkd: Number(deposit),
        items: [
          {
            name: itemName.trim(),
            quantity: qty,
            unitPrice: price,
            ...(variantId.trim() ? { variantId: variantId.trim() } : {}),
          },
        ],
      }),
    });
    const data = await readApi(res);
    if (res.status === 404 || data.body.includes("MIGRATION_REQUIRED")) {
      setError("落訂 API 尚未在這條分支。畫面已照合約送出 depositHkd，沒有假設訂金百分比。");
      return;
    }
    if (!data.ok) {
      setError(data.body || `未能建立落訂單（${data.status}）`);
      return;
    }
    setMessage("落訂單已建立。");
  };

  const outbound = async () => {
    setMessage(null);
    setError(null);
    if (!variantId.trim()) {
      setError("出庫要填規格 id。");
      return;
    }
    const res = await fetch("/api/pos/inventory/outbound", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variantId: variantId.trim(),
        quantity: Number(outboundQty),
        reason: "ADJUSTMENT",
        allowUntracked: false,
      }),
    });
    const data = await readApi(res);
    if (res.status === 404 || data.body.includes("MIGRATION_REQUIRED")) {
      setError("出庫 FIFO API 尚未在這條分支。這次沒有扣庫存，也沒有假批次。");
      return;
    }
    if (!data.ok) {
      setError(data.body || `未能出庫（${data.status}）`);
      return;
    }
    setMessage("已按最舊批次出庫。");
  };

  return (
    <PosShell current="special-orders" demo={demo}>
      <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto px-4 py-4 lg:px-10">
        <div>
          <h1 className={posTitle}>訂貨（落訂）</h1>
          <p className="mt-1 max-w-3xl text-sm text-[#706c68]">
            這是門市落訂，不是網店預購。沒有預設訂金比率。訂金留空不能送出；填 0 代表這張單不收訂金。結清前不扣庫存。
          </p>
        </div>
        <form
          className="grid max-w-3xl gap-3 rounded-[16px] border border-[#ded6cb] bg-white p-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void createOrder();
          }}
        >
          <label className="text-sm font-bold">
            客人姓名 *
            <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold">
            電話
            <input value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold">
            貨品名稱 *
            <input value={itemName} onChange={(event) => setItemName(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold">
            規格 id（可留空）
            <input value={variantId} onChange={(event) => setVariantId(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold">
            數量
            <input value={quantity} onChange={(event) => setQuantity(event.target.value)} inputMode="numeric" className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold">
            單價（HKD）
            <input value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} inputMode="decimal" placeholder="未填" className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3" />
          </label>
          <label className="text-sm font-bold sm:col-span-2">
            訂金（HKD）
            <input
              value={depositHkd}
              onChange={(event) => setDepositHkd(event.target.value)}
              inputMode="decimal"
              placeholder="未設定，沒有預設比率"
              aria-label="訂金"
              className="mt-1 h-10 w-full rounded-[10px] border border-[#ded6cb] px-3"
            />
          </label>
          <button type="submit" className={posBlackBtn}>
            建立落訂單
          </button>
        </form>
        <section className="max-w-3xl space-y-3 rounded-[16px] border border-[#ded6cb] bg-white p-4">
          <h2 className="text-lg font-bold">出庫 FIFO</h2>
          <p className="text-sm text-[#706c68]">最舊入庫批次先扣。這裡不假設成本或訂金，也不會在 API 未上線時扣庫存。</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-bold">
              出庫數量
              <input value={outboundQty} onChange={(event) => setOutboundQty(event.target.value)} inputMode="numeric" className="mt-1 h-10 w-28 rounded-[10px] border border-[#ded6cb] px-3" />
            </label>
            <button type="button" className={posBlackBtn} onClick={() => void outbound()}>
              嚴格出庫
            </button>
          </div>
        </section>
        {error ? <p className="max-w-3xl text-sm text-red-600">{error}</p> : null}
        {message ? <p className="max-w-3xl text-sm text-emerald-700">{message}</p> : null}
      </div>
    </PosShell>
  );
}
