"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  describeSitePath,
  findLinkDestination,
  isExternalHref,
  linkDestinationGroups,
} from "@/lib/link-destinations";
import { defaultStorefrontGames, type StorefrontGameTheme } from "@/lib/storefront-games";
import { cn } from "@/lib/utils";

const EMPTY = "__empty__";
const EXTERNAL = "__external__";
const CUSTOM = "__custom__";
const NO_GAMES: readonly string[] = [];

export const DESTINATION_SELECT_CLASS =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

/** Game themes for the picker's 遊戲商品頁 group; the built-in list until the admin API answers. */
export function useStorefrontGameOptions(): StorefrontGameTheme[] {
  const [games, setGames] = useState<StorefrontGameTheme[]>(() => defaultStorefrontGames());
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/storefront-games", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { games?: StorefrontGameTheme[] };
        if (!cancelled && Array.isArray(data.games)) setGames(data.games);
      } catch {
        // Keep the built-in list; the picker still offers every fixed page.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return games;
}

export interface DestinationPickerProps {
  value: string;
  onChange: (href: string) => void;
  games: readonly StorefrontGameTheme[];
  label?: string;
  /** Offer an option that saves an empty link, e.g. 「不設連結」 or 「預設（…）」. */
  emptyLabel?: string;
  /** Offer 外部網址 with an https:// field (only where the save accepts http(s) URLs). */
  allowExternal?: boolean;
  /** Game theme slugs to leave out, e.g. the theme being edited. */
  excludeGames?: readonly string[];
  hint?: string;
  className?: string;
}

export function DestinationPicker({
  value,
  onChange,
  games,
  label = "點擊後前往",
  emptyLabel,
  allowExternal = false,
  excludeGames = NO_GAMES,
  hint,
  className,
}: DestinationPickerProps) {
  const id = useId();
  const href = value.trim();
  const groups = useMemo(
    () => linkDestinationGroups(games.filter((game) => !excludeGames.includes(game.slug))),
    [games, excludeGames],
  );
  const preset = findLinkDestination(href, groups);
  const savedExternal = allowExternal && isExternalHref(href);
  const isCustom = Boolean(href) && !preset && !savedExternal;

  const [externalMode, setExternalMode] = useState(false);
  const [customHref, setCustomHref] = useState(isCustom ? href : "");
  if (isCustom && href !== customHref) setCustomHref(href);

  const selected = externalMode || savedExternal
    ? EXTERNAL
    : preset
      ? preset.href
      : isCustom
        ? CUSTOM
        : emptyLabel !== undefined
          ? EMPTY
          : "";
  const customName = customHref ? describeSitePath(customHref, games) : null;

  const choose = (next: string) => {
    setExternalMode(next === EXTERNAL);
    if (next === EXTERNAL) {
      if (!savedExternal) onChange("");
    } else if (next === CUSTOM) {
      onChange(customHref);
    } else if (next === EMPTY) {
      onChange("");
    } else {
      onChange(next);
    }
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={selected}
        onChange={(event) => choose(event.target.value)}
        className={DESTINATION_SELECT_CLASS}
        data-testid="destination-picker"
      >
        {selected === "" ? (
          <option value="" disabled>
            請選擇頁面
          </option>
        ) : null}
        {emptyLabel !== undefined ? <option value={EMPTY}>{emptyLabel}</option> : null}
        {customHref ? (
          <option value={CUSTOM}>目前自訂連結：{customName ?? customHref}</option>
        ) : null}
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option.href} value={option.href}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))}
        {allowExternal ? (
          <optgroup label="其他">
            <option value={EXTERNAL}>外部網址（其他網站）</option>
          </optgroup>
        ) : null}
      </select>

      {selected === EXTERNAL ? (
        <div className="relative">
          <ExternalLink className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="url"
            inputMode="url"
            value={href}
            onValueChange={(next) => onChange(next)}
            placeholder="https://"
            aria-label={`${label}：外部網址`}
            className="pl-8"
          />
        </div>
      ) : null}

      {selected === EXTERNAL ? (
        <p className="text-xs text-muted-foreground">貼上完整網址，例如 https://www.instagram.com/你的店舖</p>
      ) : selected === CUSTOM ? (
        <p className="text-xs text-muted-foreground">
          沿用之前設定的連結{customName ? `（${customHref}）` : ""}，不用改動也可照常使用。
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
