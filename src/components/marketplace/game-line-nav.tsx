"use client";

import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import {
  ALL_PRODUCTS_HREF,
  ALL_PRODUCTS_LABEL,
  gameTypeLinks,
} from "@/lib/storefront-game-lines";
import { gameThemeHref, visibleGameThemes } from "@/lib/storefront-games";
import { useStorefrontGames } from "@/providers/storefront-games-provider";
import { cn } from "@/lib/utils";

export function GameLineNav({
  linkId,
  idPrefix = "game-line",
  onNavigate,
  showHeading = true,
  listClassName,
}: {
  linkId?: string;
  idPrefix?: string;
  onNavigate?: () => void;
  showHeading?: boolean;
  listClassName?: string;
}) {
  const searchParams = useSearchParams();
  const { grouped } = usePublicTaxonomy();
  const gameLines = visibleGameThemes(useStorefrontGames());
  const game = searchParams.get("game")?.trim().toLowerCase() ?? "";
  const type = searchParams.get("type")?.trim() ?? "";
  const narrowed =
    Boolean(game) ||
    Boolean(type) ||
    Boolean(searchParams.get("language")?.trim()) ||
    Boolean(searchParams.get("cardSet")?.trim()) ||
    searchParams.getAll("setCode").some((value) => value.trim());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  return (
    <nav aria-label="遊戲" className={cn(showHeading && "rounded-[16px] bg-white p-4")}>
      {showHeading ? (
        <h2 className="mb-2 px-3 text-[20px] font-medium leading-[1.45] text-trtcg-ink">遊戲</h2>
      ) : null}
      <ul className={cn("divide-y divide-trtcg-line/80", listClassName)}>
        <li>
          <GameLineLink
            id={linkId}
            href={ALL_PRODUCTS_HREF}
            label={ALL_PRODUCTS_LABEL}
            current={!narrowed}
            onNavigate={onNavigate}
          />
        </li>
        {gameLines.map((line) => {
          const href = gameThemeHref(line);
          const typeLinks = line.showTypeLinks ? gameTypeLinks(line.slug, grouped.PRODUCT_TYPE) : [];
          if (typeLinks.length === 0) {
            return (
              <li key={line.slug}>
                <GameLineLink
                  href={href}
                  label={line.label}
                  secondary={line.subtitle || undefined}
                  current={game === line.slug}
                  onNavigate={onNavigate}
                />
              </li>
            );
          }

          const current = game === line.slug && !type;
          const expanded = !collapsed.has(line.slug);
          const typesId = `${idPrefix}-${line.slug}-types`;
          const toggle = () =>
            setCollapsed((previous) => {
              const next = new Set(previous);
              if (next.has(line.slug)) next.delete(line.slug);
              else next.add(line.slug);
              return next;
            });
          return (
            <li key={line.slug}>
              <div
                className={cn(
                  "flex items-stretch",
                  current && "bg-trtcg-gold/25",
                )}
              >
                <GameLineLink
                  href={href}
                  label={line.label}
                  secondary={line.subtitle || undefined}
                  current={current}
                  onNavigate={onNavigate}
                  className="flex-1"
                  bare
                />
                <button
                  type="button"
                  className="px-3 text-trtcg-muted hover:text-trtcg-ink"
                  aria-expanded={expanded}
                  aria-controls={typesId}
                  aria-label={expanded ? `收合 ${line.label} 分類` : `展開 ${line.label} 分類`}
                  onClick={toggle}
                >
                  <ChevronRight
                    className={cn("h-4 w-4 transition-transform", expanded && "rotate-90")}
                    aria-hidden="true"
                  />
                </button>
              </div>
              {expanded ? (
                <ul id={typesId} className="border-l border-trtcg-line/80 py-1 pl-3">
                  {typeLinks.map((link) => (
                    <li key={link.type}>
                      <GameLineLink
                        href={link.href}
                        label={link.label}
                        current={game === line.slug && type === link.type}
                        onNavigate={onNavigate}
                        nested
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function GameLineLink({
  id,
  href,
  label,
  secondary,
  current,
  nested = false,
  bare = false,
  className,
  onNavigate,
}: {
  id?: string;
  href: string;
  label: string;
  secondary?: string;
  current: boolean;
  nested?: boolean;
  bare?: boolean;
  className?: string;
  onNavigate?: () => void;
}) {
  return (
    <Link
      id={id}
      href={href}
      aria-current={current ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "relative block px-3 text-trtcg-ink transition hover:bg-trtcg-paper",
        nested ? "py-1.5 text-[13px] leading-[1.6]" : "py-2.5 text-[14px] leading-snug",
        current && !bare && "bg-trtcg-gold/25 font-medium",
        current &&
          "before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:bg-trtcg-header",
        className,
      )}
    >
      <span className="block">{label}</span>
      {secondary ? (
        <span className="mt-0.5 block text-[12px] leading-[1.45] font-normal text-trtcg-muted">
          {secondary}
        </span>
      ) : null}
    </Link>
  );
}
