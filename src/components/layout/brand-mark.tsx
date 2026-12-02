"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export function BrandMark({
  name,
  logoUrl,
  size = "header",
}: {
  name: string;
  logoUrl: string;
  size?: "header" | "footer" | "pos";
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(logoUrl) && !failed;
  const circle =
    size === "pos"
      ? "size-12 text-[13px] font-bold"
      : size === "footer"
        ? "size-9 text-[12px]"
        : "size-10 text-[13px]";
  const label =
    size === "pos"
      ? "text-[22px] font-bold tracking-tight"
      : size === "footer"
        ? "text-[28px] font-medium leading-[1.4]"
        : "max-w-[12rem] truncate text-[20px] font-medium leading-[1.45]";

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {showImage ? (
        // Staff logos can be a data URL or any https host.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className={cn("shrink-0 rounded-full object-cover", circle)}
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-trtcg-gold leading-[1.6] text-trtcg-header",
            circle,
          )}
        >
          TCG
        </span>
      )}
      <span className={cn("text-white", label)}>{name}</span>
    </span>
  );
}
