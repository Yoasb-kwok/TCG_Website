"use client";

import { useEffect, useMemo, useState } from "react";
import type { TaxonomyKind, TaxonomyOptionDto } from "@/lib/taxonomy-types";

type GroupedTaxonomy = Record<TaxonomyKind, TaxonomyOptionDto[]>;

const EMPTY: GroupedTaxonomy = {
  SET_CODE: [],
  RARITY: [],
  CARD_NUMBER: [],
  CARD_CATEGORY: [],
  POKEMON_ATTRIBUTE: [],
  PRODUCT_TYPE: [],
  GAME: [],
  LANGUAGE: [],
  SORT: [],
  IN_STOCK: [],
};

let cachedTaxonomy: GroupedTaxonomy | null = null;
let taxonomyRequest: Promise<GroupedTaxonomy> | null = null;

function loadPublicTaxonomy(): Promise<GroupedTaxonomy> {
  if (cachedTaxonomy) return Promise.resolve(cachedTaxonomy);
  if (!taxonomyRequest) {
    taxonomyRequest = fetch("/api/taxonomy?grouped=1")
      .then((response) => response.json())
      .then((data: { grouped?: GroupedTaxonomy }) => {
        cachedTaxonomy = data.grouped ?? EMPTY;
        return cachedTaxonomy;
      })
      .catch(() => {
        taxonomyRequest = null;
        return EMPTY;
      });
  }
  return taxonomyRequest;
}

export function usePublicTaxonomy() {
  const [grouped, setGrouped] = useState<GroupedTaxonomy>(cachedTaxonomy ?? EMPTY);

  useEffect(() => {
    let active = true;
    loadPublicTaxonomy().then((next) => {
      if (active) setGrouped(next);
    });
    return () => {
      active = false;
    };
  }, []);

  return useMemo(
    () => ({
      grouped,
      labelFor(kind: TaxonomyKind, value?: string | null) {
        if (!value) return "—";
        return grouped[kind]?.find((o) => o.value === value)?.label ?? value;
      },
      options(kind: TaxonomyKind) {
        return grouped[kind] ?? [];
      },
    }),
    [grouped],
  );
}
