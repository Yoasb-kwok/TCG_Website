"use client";

import Image from "next/image";
import { useState } from "react";
import { HEADER_LOGO_MAX_CSS_HEIGHT, OFFICIAL_LOGO_SRC, SITE_BRAND } from "@/lib/constants";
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
  const wordmark = size === "footer" ? "h-9 w-auto" : "h-12 w-auto";
  // next/image 會把 style 原樣寫進 img。只寫 height:auto 會蓋過 Tailwind，
  // 標誌就按 521×307 溢出頁首。max-height 才是生效的高度上限，窄螢幕再靠 max-width 縮小。
  const officialStyle =
    size === "header"
      ? {
          width: "auto",
          height: "auto",
          maxHeight: HEADER_LOGO_MAX_CSS_HEIGHT,
          maxWidth: "100%",
        }
      : size === "footer"
        ? { width: "auto", height: "2.25rem" }
        : { width: "auto", height: "3rem" };
  const label =
    size === "pos"
      ? "text-[22px] font-bold tracking-tight"
      : size === "footer"
        ? "text-[28px] font-medium leading-[1.4]"
        : "max-w-[12rem] truncate text-[20px] font-medium leading-[1.45]";

  return (
    <span
      className={cn(
        "min-w-0 max-w-full",
        showName ? "flex items-center gap-2.5" : "block",
      )}
    >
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
          style={officialStyle}
          className={cn(
            "object-contain",
            size === "header" ? "block h-auto max-h-[147px] w-auto max-w-full" : cn("shrink-0", wordmark),
          )}
        />
      )}
      {showName ? <span className={cn("text-white", label)}>{name}</span> : null}
    </span>
  );
}
