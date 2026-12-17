"use client";

import styles from "@/components/pos/pos-sell.module.css";
import { posChip, posKindLabel, posSelectClass } from "@/components/pos/pos-ui";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import { PRODUCT_TYPES } from "@/lib/constants";
import { fallbackTaxonomyGroups } from "@/lib/taxonomy-fallback";
import { cn } from "@/lib/utils";

const KINDS = [{ value: "", label: "全部" }, ...PRODUCT_TYPES] as const;

function choice(item: { value: string; label: string }) {
  return { value: item.value, label: item.label };
}

/** Live taxonomy when it has loaded. Otherwise the existing product-seed series and rarities. */
export function usePosTaxonomyChoices() {
  const { options } = usePublicTaxonomy();
  const series = options("SET_CODE").filter((item) => item.active);
  const rarities = options("RARITY").filter((item) => item.active);
  const seeded = series.length === 0 || rarities.length === 0 ? fallbackTaxonomyGroups() : null;
  return {
    series: (series.length > 0 ? series : (seeded?.SET_CODE ?? [])).map(choice),
    rarities: (rarities.length > 0 ? rarities : (seeded?.RARITY ?? [])).map(choice),
  };
}

export function PosShelfFilters({
  kind,
  setCode,
  rarityTier,
  onKind,
  onSetCode,
  onRarityTier,
}: {
  kind: string;
  setCode: string;
  rarityTier: string;
  onKind: (value: string) => void;
  onSetCode: (value: string) => void;
  onRarityTier: (value: string) => void;
}) {
  const { series, rarities } = usePosTaxonomyChoices();

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {KINDS.map((item) => (
          <button
            key={item.value || "all"}
            type="button"
            onClick={() => onKind(item.value)}
            className={cn(styles.chip, posChip(kind === item.value), kind === item.value && styles.on)}
          >
            {posKindLabel(item.value, item.label)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="系列編號"
          value={setCode}
          onChange={(event) => onSetCode(event.target.value)}
          className={posSelectClass()}
        >
          <option value="">全部系列編號</option>
          {series.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        <select
          aria-label="稀有度"
          value={rarityTier}
          onChange={(event) => onRarityTier(event.target.value)}
          className={posSelectClass()}
        >
          <option value="">全部稀有度</option>
          {rarities.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
