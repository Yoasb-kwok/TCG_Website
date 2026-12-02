"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function SafeProductImage({
  src,
  alt,
  className,
  width,
  height,
  fill = false,
  sizes,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  fill?: boolean;
  sizes?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        role="img"
        aria-label={`${alt}，暫無圖片`}
        className={cn(
          "flex items-center justify-center bg-trtcg-surface text-[13px] text-trtcg-muted",
          fill && "absolute inset-0",
          className,
        )}
      >
        暫無圖片
      </span>
    );
  }

  if (fill) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        unoptimized
        className={className}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={width ?? 222}
      height={height ?? 252}
      unoptimized
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
