"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FoundationButton } from "@/components/foundations/button";
import { TransferInstructions } from "@/components/checkout/transfer-instructions";
import { homeContainer } from "@/components/home/home-layout";
import {
  TRANSFER_SESSION_KEY,
  parseTransferCheckout,
  type TransferCheckoutView,
} from "@/lib/phase2/storefront-copy";
import { TRANSFER_PROOF_MAX_BYTES, TRANSFER_PROOF_TYPES, transferPayeeDetails } from "@/lib/phase2/transfer";

export default function TransferCheckoutPage() {
  const [view, setView] = useState<TransferCheckoutView | null>(null);
  const [demo, setDemo] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("demo") === "1") {
        setDemo(true);
        setView({
          orderId: null,
          paymentId: "demo",
          amountDue: 400,
          currency: "hkd",
          payee: transferPayeeDetails({}),
          proof: {
            uploadPath: "/api/checkout/transfer-proof",
            contentTypes: [...TRANSFER_PROOF_TYPES],
            maxBytes: TRANSFER_PROOF_MAX_BYTES,
          },
          expiresAt: null,
          cancelIfUnpaidAfterHours: 24,
        });
        setReady(true);
        return;
      }
      try {
        const stored = sessionStorage.getItem(TRANSFER_SESSION_KEY);
        setView(stored ? parseTransferCheckout(JSON.parse(stored) as unknown) : null);
      } catch {
        setView(null);
      }
      setReady(true);
    });
  }, []);

  return (
    <section className={`${homeContainer} flex flex-col gap-8 py-16 text-trtcg-ink`}>
      <h1 className="text-[40px] font-medium leading-[1.3]">轉帳付款</h1>
      {!ready ? null : view ? (
        <div className="rounded-[24px] bg-trtcg-surface p-6 shadow-trtcg-card sm:p-8">
          <TransferInstructions view={view} demo={demo} />
          <FoundationButton variant="quiet" className="mt-8 w-[180px]" nativeButton={false} render={<Link href="/account/preorders" />}>
            我的預購
          </FoundationButton>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-4 rounded-[24px] bg-trtcg-surface p-8">
          <p className="text-[16px] leading-[1.65]">找不到這次結帳的轉帳資料。請由購物車重新下單。</p>
          <FoundationButton variant="primary" className="w-[180px]" nativeButton={false} render={<Link href="/cart" />}>
            返回購物車
          </FoundationButton>
        </div>
      )}
    </section>
  );
}
