"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { storefrontIconButton } from "@/components/home/home-layout";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { cn } from "@/lib/utils";

interface SiteSearchToggleProps {
  expanded: boolean;
  onToggle: () => void;
  className?: string;
  appearance?: "default" | "ink";
}

export function SiteSearchToggle({
  expanded,
  onToggle,
  className,
  appearance = "default",
}: SiteSearchToggleProps) {
  return (
    <button
      type="button"
      className={cn(
        appearance === "ink"
          ? storefrontIconButton
          : "p-2 hover:text-foreground",
        expanded && appearance !== "ink" && "text-foreground",
        className,
      )}
      aria-label={expanded ? "關閉搜尋" : "搜尋商品"}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      {appearance === "ink" ? (
        <Image src="/brand/home/icon-search.svg" alt="" width={22} height={22} unoptimized />
      ) : (
        <Search className="h-5 w-5" />
      )}
    </button>
  );
}

interface SiteSearchInlineProps {
  onClose: () => void;
  className?: string;
}

export function SiteSearchInline({ onClose, className }: SiteSearchInlineProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const submit = () => {
    const q = query.trim();
    if (!q) return;
    onClose();
    router.push(`/products?search=${encodeURIComponent(q)}`);
  };

  return (
    <form
      role="search"
      className={cn("flex min-w-0 items-center gap-1.5", className)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <SearchInput
        ref={inputRef}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜尋商品、卡名或卡號…"
        aria-label="搜尋商品、卡名或卡號"
        enterKeyHint="search"
        className="h-8 min-w-0 flex-1"
      />
      <Button type="submit" aria-label="搜尋" className="h-8 shrink-0 px-2.5">
        <Search className="size-4 xl:hidden" aria-hidden="true" />
        <span className="hidden xl:inline">搜尋</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-8 shrink-0 border-border"
        aria-label="關閉搜尋"
        onClick={onClose}
      >
        <X className="h-4 w-4" />
      </Button>
    </form>
  );
}
