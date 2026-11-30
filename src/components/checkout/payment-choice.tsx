"use client";

import { TRANSFER_RULES_COPY, type CheckoutPaymentChoice } from "@/lib/phase2/storefront-copy";

const OPTIONS: { value: CheckoutPaymentChoice; label: string }[] = [
  { value: "STRIPE", label: "Stripe（信用卡及 Apple Pay）" },
  { value: "TRANSFER", label: "FPS 轉數快／銀行轉帳" },
];

export function PaymentChoice({
  name,
  value,
  onChange,
}: {
  name: string;
  value: CheckoutPaymentChoice;
  onChange: (value: CheckoutPaymentChoice) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-[14px] font-medium">付款方式</legend>
      {OPTIONS.map((option) => (
        <label key={option.value} className="flex items-center gap-3 text-[16px]">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="size-4 accent-trtcg-header"
          />
          {option.label}
        </label>
      ))}
      <ul className="flex flex-col gap-1 text-[13px] leading-[1.6] text-trtcg-muted">
        {TRANSFER_RULES_COPY.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </fieldset>
  );
}
