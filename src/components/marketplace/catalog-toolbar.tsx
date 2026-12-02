"use client";

import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";

export function CategorySearch({
  query,
  onSubmit,
}: {
  query: string;
  onSubmit: (query: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  const [tracked, setTracked] = useState(query);
  if (tracked !== query) {
    setTracked(query);
    setDraft(query);
  }

  return (
    <form
      className="flex w-full items-center gap-2 lg:w-[min(100%,420px)] lg:shrink-0"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(draft);
      }}
    >
      <label className="sr-only" htmlFor="category-search">
        搜尋目前分類
      </label>
      <input
        id="category-search"
        name="categorySearch"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="搜尋目前分類"
        className="h-12 min-w-0 flex-1 rounded-[12px] border border-trtcg-input-border bg-trtcg-surface px-4 text-[16px] text-trtcg-ink outline-none focus:border-trtcg-gold"
      />
      <button
        type="submit"
        className="h-12 shrink-0 rounded-[10px] bg-trtcg-header px-4 text-[14px] font-bold text-white"
      >
        搜尋
      </button>
    </form>
  );
}

export function CatalogViewToggle({
  value,
  onChange,
}: {
  value: "grid" | "list";
  onChange: (value: "grid" | "list") => void;
}) {
  const choices = [
    { value: "grid" as const, label: "格狀", icon: LayoutGrid },
    { value: "list" as const, label: "卡表", icon: List },
  ];
  return (
    <div className="flex items-center gap-2" role="group" aria-label="目錄版面">
      {choices.map((choice) => {
        const Icon = choice.icon;
        const active = value === choice.value;
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={active}
            aria-label={choice.label}
            title={choice.label}
            onClick={() => onChange(choice.value)}
            className={cn(
              "group relative grid h-12 w-12 place-items-center rounded-[10px]",
              active
                ? "bg-trtcg-header text-white"
                : "border border-trtcg-header bg-trtcg-surface text-trtcg-header",
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
            <span
              role="tooltip"
              className="pointer-events-none absolute top-full left-1/2 z-20 mt-2 -translate-x-1/2 rounded-[8px] bg-trtcg-header px-2 py-1 text-[12px] font-medium whitespace-nowrap text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              {choice.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
