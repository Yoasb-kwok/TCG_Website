"use client";

import Image from "next/image";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { usePublicTaxonomy } from "@/hooks/use-public-taxonomy";
import {
  buildStorefrontFilterOptions,
  defaultOpenFilterSections,
  selectStorefrontSetCode,
} from "@/lib/storefront-filters";
import {
  isInStockFilterHidden,
  STOREFRONT_MAX_PRICE,
  visibleStorefrontSortOptions,
  type FilterState,
} from "@/lib/storefront-query";
import type { ProductSort, ProductsResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

export type { FilterState };

interface FilterPanelProps {
  filters: FilterState;
  onChange: (filters: FilterState) => void;
  availableFilters: ProductsResponse["filters"];
  maxPrice?: number;
  showSort?: boolean;
  /** Keeps the desktop column and the mobile sheet from sharing checkbox ids. */
  idPrefix?: string;
  className?: string;
}

function FrameTrigger({ children }: { children: React.ReactNode }) {
  return (
    <AccordionTrigger className="rounded-none py-0 text-[14px] font-medium leading-[1.45] text-trtcg-ink hover:no-underline [&_[data-slot=accordion-trigger-icon]]:hidden">
      {children}
      <Image
        src="/brand/home/icon-chevron.svg"
        alt=""
        width={16}
        height={16}
        unoptimized
        className="transition-transform group-aria-expanded/accordion-trigger:rotate-180"
      />
    </AccordionTrigger>
  );
}

function FilterCheck({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: () => void;
}) {
  return (
    <div className="flex w-full items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="shrink-0"
      />
      <Label htmlFor={id} className="min-h-8 flex-1 cursor-pointer py-1 text-sm leading-snug text-trtcg-ink">
        {label}
      </Label>
    </div>
  );
}

export function FilterPanel({
  filters,
  onChange,
  availableFilters,
  maxPrice = STOREFRONT_MAX_PRICE,
  showSort = true,
  idPrefix = "filter",
  className,
}: FilterPanelProps) {
  const fieldId = (name: string) => `${idPrefix}-${name}`;
  const { grouped } = usePublicTaxonomy();
  const sortOptions = visibleStorefrontSortOptions(grouped.SORT);
  const showInStock = !isInStockFilterHidden(grouped.IN_STOCK);
  const options = buildStorefrontFilterOptions(availableFilters, {
    productTypes: grouped.PRODUCT_TYPE,
    setCodes: grouped.SET_CODE,
    rarities: grouped.RARITY,
    pokemonAttributes: grouped.POKEMON_ATTRIBUTE,
    languages: grouped.LANGUAGE,
  });

  const toggleArray = (
    key: keyof Pick<
      FilterState,
      "types" | "rarities" | "cardSets" | "pokemonTypes" | "rarityTiers" | "languages"
    >,
    value: string,
  ) => {
    const current = filters[key];
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    onChange({ ...filters, [key]: next });
  };

  const openByDefault = defaultOpenFilterSections(options);

  return (
    <aside className={cn("flex w-full flex-col gap-6 rounded-[16px] bg-white p-6 xl:w-[248px]", className)}>
      {showSort && sortOptions.length > 0 ? (
        <label className="flex flex-col gap-2 text-[14px] font-medium leading-[1.45] text-trtcg-ink">
          排序
          <select
            aria-label="排序"
            value={filters.sort}
            onChange={(event) =>
              onChange({ ...filters, sort: event.target.value as ProductSort })
            }
            className="h-10 w-full rounded-[10px] border border-trtcg-header bg-trtcg-surface px-3 text-[14px] font-medium text-trtcg-ink"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {showInStock ? (
        <label className="flex w-full cursor-pointer items-center gap-2 py-1 text-[13px] leading-[1.6] text-trtcg-ink">
          <input
            id={fieldId("in-stock")}
            type="checkbox"
            checked={filters.inStock}
            onChange={(event) => onChange({ ...filters, inStock: event.target.checked })}
            className="size-3.5 shrink-0 accent-[#080808]"
          />
          有現貨
        </label>
      ) : null}

      <Accordion multiple defaultValue={openByDefault} className="gap-6">
        {options.types.length > 0 ? (
          <AccordionItem value="format" className="border-t border-trtcg-gold/55 pt-6">
            <FrameTrigger>分類</FrameTrigger>
            <AccordionContent className="space-y-3">
              {options.types.map((option) => (
                <div key={option.value} className="space-y-2">
                  <FilterCheck
                    id={fieldId(`type-${option.value}`)}
                    label={option.label}
                    checked={filters.types.includes(option.value)}
                    onCheckedChange={() => toggleArray("types", option.value)}
                  />
                  {option.value === "SINGLE" && options.setCodes.length > 0 ? (
                    <div
                      className={`ml-6 flex flex-col gap-2 border-l border-trtcg-line pl-3 ${
                        options.setCodes.length > 8 ? "max-h-52 overflow-y-auto" : ""
                      }`}
                    >
                      {options.setCodes.map((set) => (
                        <FilterCheck
                          key={set.value}
                          id={fieldId(`setCode-${set.value}`)}
                          label={set.label}
                          checked={filters.setCodes.includes(set.value)}
                          onCheckedChange={() =>
                            onChange({
                              ...filters,
                              ...selectStorefrontSetCode(filters, set.value),
                            })
                          }
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </AccordionContent>
          </AccordionItem>
        ) : null}

        {options.rarityTiers.length > 0 ? (
          <AccordionItem value="rarityTier" className="border-t border-trtcg-gold/55 pt-6">
            <FrameTrigger>稀有度分類</FrameTrigger>
            <AccordionContent className="max-h-56 space-y-2 overflow-y-auto">
              {options.rarityTiers.map((option) => (
                <FilterCheck
                  key={option.value}
                  id={fieldId(`tier-${option.value}`)}
                  label={option.label}
                  checked={filters.rarityTiers.includes(option.value)}
                  onCheckedChange={() => toggleArray("rarityTiers", option.value)}
                />
              ))}
            </AccordionContent>
          </AccordionItem>
        ) : null}

        <AccordionItem value="price" className="border-t border-trtcg-gold/55 pt-6">
          <FrameTrigger>價格 (HKD)</FrameTrigger>
          <AccordionContent>
            <Slider
              min={0}
              max={maxPrice}
              step={10}
              value={filters.priceRange}
              onValueChange={(value) =>
                onChange({ ...filters, priceRange: value as [number, number] })
              }
              className="mt-2"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              {filters.priceRange[0]} – {filters.priceRange[1]} HKD
            </p>
          </AccordionContent>
        </AccordionItem>

        {options.pokemonTypes.length > 0 ? (
          <AccordionItem value="ptype" className="border-t border-trtcg-gold/55 pt-6">
            <FrameTrigger>屬性</FrameTrigger>
            <AccordionContent className="space-y-2">
              {options.pokemonTypes.map((option) => (
                <FilterCheck
                  key={option.value}
                  id={fieldId(`pt-${option.value}`)}
                  label={option.label}
                  checked={filters.pokemonTypes.includes(option.value)}
                  onCheckedChange={() => toggleArray("pokemonTypes", option.value)}
                />
              ))}
            </AccordionContent>
          </AccordionItem>
        ) : null}

        {options.languages.length > 0 ? (
          <AccordionItem value="language" className="border-t border-trtcg-gold/55 pt-6">
            <FrameTrigger>語言</FrameTrigger>
            <AccordionContent className="space-y-2">
              {options.languages.map((option) => (
                <FilterCheck
                  key={option.value}
                  id={fieldId(`lang-${option.value}`)}
                  label={option.label}
                  checked={filters.languages.includes(option.value)}
                  onCheckedChange={() => toggleArray("languages", option.value)}
                />
              ))}
            </AccordionContent>
          </AccordionItem>
        ) : null}
      </Accordion>
    </aside>
  );
}
