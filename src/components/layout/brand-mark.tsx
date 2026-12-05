"use client";

import Image from "next/image";
import { useState } from "react";
import { OFFICIAL_LOGO_SRC, SITE_BRAND } from "@/lib/constants";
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
  const custom = Boolean(logoUrl) && !failed;
  const showName = custom || name.trim() !== SITE_BRAND;
  const circle =
    size === "pos"
      ? "size-12"
      : size === "footer"
        ? "size-9"
        : "size-10";
  const wordmark =
    size === "pos"
      ? "h-12 w-auto"
      : size === "footer"
        ? "h-9 w-auto"
        : "h-[60px] w-auto max-w-[46vw] sm:h-[76px] sm:max-w-none";
  const label =
    size === "pos"
      ? "text-[22px] font-bold tracking-tight"
      : size === "footer"
        ? "text-[28px] font-medium leading-[1.4]"
        : "max-w-[12rem] truncate text-[20px] font-medium leading-[1.45]";

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {custom ? (
        // Staff logos can be a data URL or any https host.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className={cn("shrink-0 rounded-full object-cover", circle)}
          onError={() => setFailed(true)}
        />
      ) : (
        <Image
          src={OFFICIAL_LOGO_SRC}
          alt={showName ? "" : name}
          width={521}
          height={307}
          priority={size === "header"}
          unoptimized
          style={{ width: "auto", height: "auto" }}
          className={cn("shrink-0 object-contain", wordmark)}
        />
      )}
      {showName ? <span className={cn("text-white", label)}>{name}</span> : null}
    </span>
  );
}
