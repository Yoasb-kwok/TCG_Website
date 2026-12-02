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

export function SeriesFilterMenu({
  options,
  selected,
  onToggle,
}: {
  options: { value: string; label: string }[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  const picked = options.filter((option) => selected.includes(option.value));
  const summary = picked.length > 0 ? picked.map((option) => option.label).join("、") : "系列";

  return (
    <details className="group relative">
      <summary
        aria-label="系列"
        className="flex h-12 max-w-[220px] min-w-[120px] cursor-pointer list-none items-center truncate rounded-[10px] border border-trtcg-header bg-trtcg-surface px-3 text-left text-[14px] font-bold text-trtcg-header [&::-webkit-details-marker]:hidden"
      >
        {summary}
      </summary>
      <div
        role="group"
        aria-label="系列"
        className="absolute right-0 z-30 mt-2 max-h-72 w-56 overflow-y-auto rounded-[12px] border border-trtcg-line bg-white p-3 shadow-trtcg-card"
      >
          {options.length === 0 ? (
            <p className="text-[13px] text-trtcg-muted">這個分類沒有系列</p>
          ) : (
            options.map((option) => (
              <label key={option.value} className="flex items-start gap-2 py-1.5 text-[14px] text-trtcg-ink">
                <input
                  type="checkbox"
                  className="mt-1 size-3.5 accent-[#080808]"
                  checked={selected.includes(option.value)}
                  onChange={() => onToggle(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))
          )}
      </div>
    </details>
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
