"use client";

import { useEffect, useState } from "react";
import styles from "@/components/pos/pos-sell.module.css";
import { posChip, posKindLabel, posSelectClass } from "@/components/pos/pos-ui";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import { PRODUCT_TYPES } from "@/lib/constants";
import {
  labelStockedChoices,
  parsePosShelfPageSize,
  POS_SHELF_PAGE_SIZES,
  posShelfPageSizeLabel,
  type PosChoiceLabel,
  type PosShelfPageSize,
} from "@/lib/pos-catalog-filter";
import { compareRarityLabels } from "@/lib/rarity-order";
import { cn } from "@/lib/utils";

const KINDS = [{ value: "", label: "全部" }, ...PRODUCT_TYPES] as const;

type StockedValues = { setCodes: string[]; rarityTiers: string[] };

const EMPTY_STOCKED: StockedValues = { setCodes: [], rarityTiers: [] };

let cachedStocked: StockedValues | null = null;
let stockedRequest: Promise<StockedValues> | null = null;

function loadStockedChoices(): Promise<StockedValues> {
  if (cachedStocked) return Promise.resolve(cachedStocked);
  if (!stockedRequest) {
    stockedRequest = fetch("/api/products?page=1&pageSize=1&stocked=1")
      .then((response) => response.json())
      .then((data: { stocked?: StockedValues }) => {
        cachedStocked = {
          setCodes: data.stocked?.setCodes ?? [],
          rarityTiers: data.stocked?.rarityTiers ?? [],
        };
        return cachedStocked;
      })
      .catch(() => {
        stockedRequest = null;
        return EMPTY_STOCKED;
      });
  }
  return stockedRequest;
}

/** Series and rarity values stored on listed products. Taxonomy only supplies the label. */
export function usePosTaxonomyChoices() {
  const { options } = usePublicTaxonomy();
  const [stocked, setStocked] = useState<StockedValues>(cachedStocked ?? EMPTY_STOCKED);

  useEffect(() => {
    let active = true;
    loadStockedChoices().then((next) => {
      if (active) setStocked(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const seriesLabels: PosChoiceLabel[] = options("SET_CODE");
  const rarityLabels: PosChoiceLabel[] = options("RARITY");
  return {
    series: labelStockedChoices(stocked.setCodes, seriesLabels),
    rarities: labelStockedChoices(stocked.rarityTiers, rarityLabels, compareRarityLabels),
  };
}

export function PosShelfFilters({
  kind,
  setCode,
  rarityTier,
  pageSize,
  onKind,
  onSetCode,
  onRarityTier,
  onPageSize,
}: {
  kind: string;
  setCode: string;
  rarityTier: string;
  pageSize: PosShelfPageSize;
  /** Omit to lock the shelf to `kind` and hide the type chips. */
  onKind?: (value: string) => void;
  onSetCode: (value: string) => void;
  onRarityTier: (value: string) => void;
  onPageSize: (value: PosShelfPageSize) => void;
}) {
  const { series, rarities } = usePosTaxonomyChoices();

  return (
    <>
      {onKind && (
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
      )}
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
        <select
          aria-label="每頁數量"
          value={pageSize}
          onChange={(event) => onPageSize(parsePosShelfPageSize(event.target.value))}
          className={posSelectClass()}
        >
          {POS_SHELF_PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {posShelfPageSizeLabel(size)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
